const $ = (s, r = document) => r.querySelector(s);
const panel = $('#panel');
let config, status, info, pageId, slot = 0, tab = 'button', appList = null;
const page = () => config.pages.find((p) => p.id === pageId);
const key = () => page().keys[slot];

/* ---- Small builders ---- */

const field = (name, input) => h('label', { class: 'f' }, h('span', {}, name), input);
const btn = (name, onclick, cls = '') => h('button', { type: 'button', class: `b ${cls}`, onclick }, name);
const input = (value, set, props = {}) => h('input', { value: value ?? '', oninput: (e) => { set(e.target.value); save(); }, ...props });
const select = (options, value, set) => {
  const el = h('select', { onchange: (e) => { set(e.target.value); save(); draw(); } }, ...options.map(([v, name]) => h('option', { value: v }, name)));
  el.value = value ?? '';
  return el;
};
const check = (name, on, set) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: on, onchange: (e) => { set(e.target.checked); save(); } }), name);

/* ---- Saving and undo ---- */

let timer;
function save() { drawPreview(); clearTimeout(timer); timer = setTimeout(() => api.save(config), 250); }
let undoTo, toastTimer;
function withUndo(message, change) {
  undoTo = { config: JSON.stringify(config), pageId, slot };
  change(); save(); draw();
  $('#toast span').textContent = message;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 7000);
}
$('#toast button').onclick = () => {
  config = JSON.parse(undoTo.config); ({ pageId, slot } = undoTo);
  $('#toast').classList.remove('show'); save(); draw();
};

/* ---- Actions ---- */

const TYPES = [['', 'Nothing'], ['app', 'Open an app'], ['open', 'Open a file or website'], ['hotkey', 'Press a key combination'], ['media', 'Media control'],
  ['mute', 'Mute sound or mic'], ['ha', 'Home Assistant'], ['sim', 'Flight Simulator'], ['text', 'Type text'], ['page', 'Go to a page'], ['multi', 'Several steps']];
const START = {
  app: { id: '', name: '' }, open: { target: '' }, hotkey: { keys: [] }, media: { key: 'MediaPlay' }, mute: { target: 'input' },
  ha: { entity: '', service: 'toggle' }, sim: { event: 'AP_MASTER' }, text: { text: '' }, page: { page: '' }, multi: { steps: [] }, wait: { ms: 500 },
};
const MEDIA = [['MediaPlay', 'Play or pause'], ['MediaNext', 'Next'], ['MediaPrev', 'Previous'], ['MediaStop', 'Stop'], ['VolumeUp', 'Volume up'], ['VolumeDown', 'Volume down']];
const MODS = [['ControlLeft', 'Ctrl'], ['ShiftLeft', 'Shift'], ['AltLeft', 'Alt'], ['MetaLeft', 'Win']];
const KEY_NAMES = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => ['Key' + c, c]).concat([...'1234567890'].map((c) => ['Digit' + c, c]),
  Array.from({ length: 24 }, (_, i) => ['F' + (i + 1), 'F' + (i + 1)]),
  [['Space', 'Space'], ['Enter', 'Enter'], ['Escape', 'Esc'], ['Tab', 'Tab'], ['Backspace', 'Backspace'], ['Delete', 'Delete'], ['Insert', 'Insert'], ['Home', 'Home'], ['End', 'End'],
    ['PageUp', 'Page up'], ['PageDown', 'Page down'], ['ArrowUp', 'Up'], ['ArrowDown', 'Down'], ['ArrowLeft', 'Left'], ['ArrowRight', 'Right'], ['PrintScreen', 'Print screen'],
    ['Pause', 'Pause'], ['ScrollLock', 'Scroll lock'], ['CapsLock', 'Caps lock'], ['Minus', '-'], ['Equal', '='], ['BracketLeft', '['], ['BracketRight', ']'], ['Semicolon', ';'], ['Quote', "'"],
    ['Backquote', '`'], ['Backslash', '\\'], ['Comma', ','], ['Period', '.'], ['Slash', '/']],
  [...'0123456789'].map((c) => ['Numpad' + c, 'Num ' + c]),
  [['NumpadAdd', 'Num +'], ['NumpadSubtract', 'Num -'], ['NumpadMultiply', 'Num *'], ['NumpadDivide', 'Num /'], ['NumpadDecimal', 'Num .'], ['NumpadEnter', 'Num Enter']]);

// A list with a search box. rows: [value, name, detail]
function picker(rows, value, pick, placeholder) {
  const list = h('div', { class: 'list' });
  const fill = (q = '') => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = rows.filter((r) => words.every((w) => `${r[1]} ${r[2] || ''}`.toLowerCase().includes(w))).slice(0, 200);
    list.replaceChildren(...hits.map((r) => h('button', { type: 'button', class: r[0] === value ? 'on' : '', onclick: () => pick(r) }, r[1], r[2] ? h('small', {}, r[2]) : null)));
    if (!hits.length) list.append(h('p', { class: 'msg', style: 'padding:12px' }, 'No matches.'));
  };
  fill();
  return h('div', { class: 'f' }, h('input', { placeholder, 'aria-label': placeholder, oninput: (e) => fill(e.target.value) }), list);
}

// Gives a new button a sensible name and icon, but never replaces ones already chosen.
function suggest(k, label, icon, image) {
  if (!k || (k.label && !k.auto)) return;
  Object.assign(k, { label, icon, auto: true });
  if (image) k.image = image; else delete k.image;
}

function actionForm(a, set, k) {
  const nested = !k;
  const types = nested ? [['wait', 'Wait'], ...TYPES.filter(([t]) => t !== 'multi' && t !== '')] : TYPES;
  const out = [select(types, a?.type, (t) => { set(t ? { type: t, ...structuredClone(START[t]) } : null); if (k) { delete k.press; if (k.auto) delete k.image; } })];
  if (!a) return out;
  const change = (patch) => { Object.assign(a, patch); save(); draw(); };
  switch (a.type) {
    case 'app':
      if (!appList) { api.apps().then((l) => { appList = l; draw(); }); out.push(h('p', { class: 'msg' }, 'Reading the Start menu…')); break; }
      out.push(picker(appList.map((x) => [x.id, x.name]), a.id, async (r) => {
        const own = k?.label && !k.auto && k.label !== a.name; // a label typed by hand stays
        change({ id: r[0], name: r[1] });
        const image = await api.appIcon(r[1]);
        if (own) { if (image) k.image = image; else delete k.image; } else if (k) k.auto = true;
        suggest(k, r[1], 'app-window', image); save(); draw();
      }, 'Search apps'));
      break;
    case 'open':
      out.push(h('div', { class: 'row', style: 'flex-wrap:nowrap' }, input(a.target, (v) => { a.target = v; }, { placeholder: 'https://example.com or C:\\folder\\file.txt', 'aria-label': 'File or website' }),
        btn('Browse', async () => { const f = await api.pickFile(); if (f) { suggest(k, f.path.split(/[\\/]/).pop().replace(/\.\w+$/, ''), 'file', f.icon); change({ target: f.path }); } })));
      break;
    case 'hotkey': {
      const main = a.keys.find((c) => !MODS.some(([m]) => m === c)) || '';
      const mods = a.keys.filter((c) => MODS.some(([m]) => m === c));
      const put = (m, c) => { const keys = [...m, ...(c ? [c] : [])]; if (k) suggest(k, comboName(keys), 'keyboard'); change({ keys }); };
      const cap = h('input', { readOnly: true, value: comboName(a.keys), placeholder: 'Click here, then press the keys', 'aria-label': 'Key combination',
        onkeydown: (e) => {
          e.preventDefault();
          const m = [e.ctrlKey && 'ControlLeft', e.shiftKey && 'ShiftLeft', e.altKey && 'AltLeft', e.metaKey && 'MetaLeft'].filter(Boolean);
          if (/^(Control|Shift|Alt|Meta)/.test(e.code)) return;
          if (KEY_NAMES.some(([c]) => c === e.code)) put(m, e.code);
        } });
      out.push(cap, h('div', { class: 'row' }, ...MODS.map(([m, name]) => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: mods.includes(m), onchange: (e) => put(e.target.checked ? [...mods, m] : mods.filter((x) => x !== m), main) }), name)),
      h('select', { 'aria-label': 'Key', style: 'width:150px', onchange: (e) => put(mods, e.target.value) }, h('option', { value: '' }, 'No key'), ...KEY_NAMES.map(([v, n]) => h('option', { value: v, selected: v === main }, n)))));
      break;
    }
    case 'media': out.push(select(MEDIA, a.key, (v) => { a.key = v; suggest(k, MEDIA.find(([m]) => m === v)[1], { MediaPlay: 'play', MediaNext: 'skip-forward', MediaPrev: 'skip-back', MediaStop: 'square', VolumeUp: 'volume-2', VolumeDown: 'volume-1' }[v]); })); break;
    case 'mute': out.push(select([['input', 'Microphone'], ['output', 'Sound']], a.target, (v) => { a.target = v; suggest(k, v === 'input' ? 'Mute mic' : 'Mute sound', v === 'input' ? 'mic-off' : 'volume-x'); })); break;
    case 'ha': {
      const rows = Object.entries(status.entities).map(([id, e]) => [id, e.name, id]).sort((x, y) => x[1].localeCompare(y[1]));
      if (!rows.length) out.push(h('p', { class: 'msg' }, 'Connect Home Assistant under Settings to pick from your devices.'), input(a.entity, (v) => { a.entity = v; }, { placeholder: 'light.desk', 'aria-label': 'Entity' }));
      else out.push(picker(rows, a.entity, (r) => {
        const [domain] = r[0].split('.');
        suggest(k, r[1], { light: 'lightbulb', scene: 'palette', fan: 'fan', media_player: 'speaker', switch: 'power' }[domain] || 'house');
        change({ entity: r[0] });
      }, 'Search devices and scenes'));
      if (!/^(scene|script)\./.test(a.entity)) out.push(select([['toggle', 'Switch on or off'], ['turn_on', 'Turn on'], ['turn_off', 'Turn off']], a.service, (v) => { a.service = v; }));
      break;
    }
    case 'sim': out.push(picker(SIM.EVENTS.map((e) => [e.event, e.label, e.event]), a.event, (r) => {
      const e = SIM.byEvent[r[0]];
      suggest(k, e.label, e.icon);
      if (k) { if (e.repeat) k.press = 'repeat'; else delete k.press; }
      change({ event: r[0] });
    }, 'Search sim controls'),
    field('Or type any SimConnect event name', input(a.event, (v) => { a.event = v.trim().toUpperCase(); })));
      break;
    case 'text': out.push(h('textarea', { rows: 4, value: a.text, 'aria-label': 'Text to type', oninput: (e) => { a.text = e.target.value; save(); } }), h('p', { class: 'msg' }, 'Saved as plain text on this PC, so do not use it for passwords.')); break;
    case 'page': out.push(select([['', 'Choose a page'], ...config.pages.map((p) => [p.id, p.name])], a.page, (v) => { a.page = v; const p = config.pages.find((x) => x.id === v); if (p) suggest(k, p.name, p.icon); })); break;
    case 'wait': out.push(field('Milliseconds', input(a.ms, (v) => { a.ms = Math.max(0, parseInt(v, 10) || 0); }, { type: 'number', min: 0, step: 100 }))); break;
    case 'multi':
      a.steps.forEach((s, i) => out.push(h('div', { class: 'step' }, ...actionForm(s, (n) => { a.steps[i] = n; }, null),
        h('div', { class: 'row' }, i ? btn('Move up', () => { a.steps.splice(i - 1, 0, ...a.steps.splice(i, 1)); save(); draw(); }) : null, btn('Remove step', () => { a.steps.splice(i, 1); save(); draw(); }, 'warn')))));
      out.push(h('div', { class: 'row' }, btn('Add step', () => { a.steps.push({ type: 'hotkey', keys: [] }); save(); draw(); })));
  }
  return out;
}
const comboName = (keys) => keys.map((c) => (MODS.find(([m]) => m === c) || KEY_NAMES.find(([m]) => m === c) || [c, c])[1]).join(' + ');

/* ---- Panels ---- */

function buttonPanel() {
  if (page().header === 'a320') return [h('p', { class: 'msg' }, 'The Fenix A320 pages are ready made, so there are no buttons to edit here. The deck opens them when the Fenix is loaded. Under Page you can rename, move or delete them.')];
  let k = key();
  if (!k) {
    return [h('p', { class: 'msg' }, 'This slot is empty. Choose what a button here should do.'),
      select(TYPES, '', (t) => { if (t) page().keys[slot] = { label: '', icon: 'circle-dot', auto: true, action: { type: t, ...structuredClone(START[t]) } }; })];
  }
  const canHold = ['hotkey', 'media', 'sim', 'ha'].includes(k.action?.type);
  const press = [['tap', 'Once per tap'], ['repeat', 'Repeat while held']];
  if (k.action?.type === 'hotkey') press.push(['hold', 'Keep the keys down while held (push to talk)']);
  const fileInput = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => useImage(k, e.target.files[0]) });
  return [
    field('Name', input(k.label, (v) => { k.label = v; delete k.auto; })),
    h('div', { class: 'f' }, h('span', {}, 'What it does'), ...actionForm(k.action, (a) => { k.action = a; }, k)),
    canHold ? field('When pressed', select(press, k.press || 'tap', (v) => { k.press = v; })) : null,
    h('div', { class: 'f' }, h('span', {}, 'Icon'), h('div', { class: 'icons' }, ...Object.keys(ICONS).map((n) => {
      const b = h('button', { type: 'button', title: n.replaceAll('-', ' '), 'aria-label': n.replaceAll('-', ' '), class: !k.image && k.icon === n ? 'on' : '', onclick: () => { k.icon = n; delete k.image; delete k.auto; save(); draw(); } });
      b.innerHTML = svg(n);
      return b;
    })), h('div', { class: 'row' }, btn('Use a picture', () => fileInput.click()), k.image ? btn('Remove picture', () => { delete k.image; save(); draw(); }) : null, fileInput)),
    h('div', { class: 'row' }, check('Own color', !!k.color, (on) => { if (on) k.color = '#ff5fa2'; else delete k.color; draw(); }),
      k.color ? h('input', { type: 'color', value: k.color, 'aria-label': 'Button color', oninput: (e) => { k.color = e.target.value; save(); } }) : null),
    h('div', { class: 'row' }, btn('Try it', async () => { clearTimeout(timer); await api.save(config); const err = await api.test(k.action); note(err || 'Sent.', !err); }, 'main'),
      btn('Clear button', () => withUndo('Button cleared', () => { delete page().keys[slot]; }), 'warn')),
    h('p', { class: 'msg', id: 'note' }),
  ];
}
function note(text, good) { const n = $('#note'); if (n) { n.textContent = text; n.className = `msg ${good ? 'good' : 'bad'}`; } }

function useImage(k, file) {
  if (!file) return;
  const url = new FileReader();
  url.onload = () => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = 192;
      const s = Math.min(192 / img.width, 192 / img.height);
      c.getContext('2d').drawImage(img, (192 - img.width * s) / 2, (192 - img.height * s) / 2, img.width * s, img.height * s);
      k.image = c.toDataURL(); save(); draw();
    };
    img.onerror = () => note('That file is not a picture this app can read.');
    img.src = url.result;
  };
  url.readAsDataURL(file);
}

function pagePanel() {
  const p = page(), i = config.pages.indexOf(p);
  const size = (name, prop, lo, hi) => field(name, select(Array.from({ length: hi - lo + 1 }, (_, n) => [lo + n, lo + n]), p[prop], (v) => resize(p, prop, Number(v))));
  const lights = Object.entries(status.entities).filter(([id]) => id.startsWith('light.')).map(([id, e]) => [id, `Brightness: ${e.name}`]).sort((a, b) => a[1].localeCompare(b[1]));
  if (p.fader.type === 'light' && !lights.some(([id]) => id === p.fader.entity)) lights.unshift([p.fader.entity, `Brightness: ${p.fader.entity}`]);
  const move = (d) => { config.pages.splice(i + d, 0, ...config.pages.splice(i, 1)); save(); draw(); };
  return [
    field('Name', input(p.name, (v) => { p.name = v; drawPages(); })),
    p.header === 'a320' ? null : h('div', { class: 'two' }, size('Columns', 'columns', 2, 6), size('Rows', 'rows', 2, 9)),
    field('Top of the page', select([['clock', 'Clock'], ['media', 'Now playing'], ['sim', 'Flight data'], ['a320', 'Fenix A320 cockpit (whole page)']], p.header, (v) => { p.header = v; })),
    p.header === 'a320' ? null : field('Slider', select([['volume', 'Volume'], ...lights], p.fader.type === 'light' ? p.fader.entity : 'volume', (v) => { p.fader = v === 'volume' ? { type: 'volume' } : { type: 'light', entity: v }; })),
    field('Switch to this page when a program starts', input(p.openWith, (v) => { if (v.trim()) p.openWith = v; else delete p.openWith; }, { placeholder: 'FlightSimulator2024.exe' })),
    h('div', { class: 'row' }, i > 0 ? btn('Move left', () => move(-1)) : null, i < config.pages.length - 1 ? btn('Move right', () => move(1)) : null,
      config.pages.length > 1 ? btn('Delete page', () => withUndo(`${p.name} deleted`, () => { config.pages.splice(i, 1); pageId = config.pages[Math.max(0, i - 1)].id; }), 'warn') : null),
  ];
}
// Keeps every button in its row and column when the grid changes shape.
function resize(p, prop, v) {
  const before = { ...p.keys }, old = p.columns;
  p[prop] = v;
  if (prop !== 'columns') return;
  const next = {}, spill = [];
  for (const [s, k] of Object.entries(before)) { const c = s % old, r = Math.floor(s / old); if (c < v) next[r * v + c] = k; else spill.push(k); }
  for (const k of spill) { let n = 0; while (next[n]) n++; next[n] = k; }
  p.rows = Math.min(9, Math.max(p.rows, Math.ceil((Math.max(-1, ...Object.keys(next).map(Number)) + 1) / v)));
  p.keys = next;
}

function groupsPanel() {
  const all = Object.entries(status.entities).filter(([id]) => /^light\.\w/.test(id)).map(([id, e]) => [id, e.name]).sort((a, b) => a[1].localeCompare(b[1]));
  if (!all.length) return [h('p', { class: 'msg' }, 'Connect Home Assistant under Settings to group your lights.')];
  return [
    h('p', { class: 'msg' }, 'A group switches, dims and colors several lights together. To put one on a page, select a slot, choose Home Assistant and pick the group.'),
    ...config.groups.map((g) => h('div', { class: 'step' },
      field('Name', input(g.name, (v) => {
        for (const p of config.pages) for (const k of Object.values(p.keys)) if (k.action?.entity === g.id && k.label === g.name) k.label = v; // its buttons follow, unless they were named by hand
        g.name = v;
      })),
      lightList(g, all),
      h('div', { class: 'row' }, btn('Delete group', () => withUndo(`${g.name} deleted`, () => { config.groups = config.groups.filter((x) => x !== g); }), 'warn')))),
    h('div', { class: 'row' }, btn('New group', () => { config.groups.push({ id: `light.~${Date.now().toString(36)}`, name: `Group ${config.groups.length + 1}`, members: [] }); save(); draw(); }, 'main')),
  ];
}
function lightList(g, all) {
  const list = h('div', { class: 'list' }), count = h('span');
  const fill = (q = '') => {
    count.textContent = g.members.length ? `${g.members.length} light${g.members.length > 1 ? 's' : ''}` : 'Pick at least one light. An empty group is not kept.';
    const rows = all.filter(([id, name]) => `${name} ${id}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => g.members.includes(b[0]) - g.members.includes(a[0]));
    list.replaceChildren(...rows.map(([id, name]) => h('label', { class: 'check', style: 'padding:9px 12px' }, h('input', { type: 'checkbox', checked: g.members.includes(id), onchange: (e) => {
      g.members = e.target.checked ? [...g.members, id] : g.members.filter((m) => m !== id); save(); count.textContent = `${g.members.length} light${g.members.length === 1 ? '' : 's'}`;
    } }), name)));
  };
  fill();
  return h('div', { class: 'f' }, count, h('input', { placeholder: 'Search lights', 'aria-label': 'Search lights', oninput: (e) => fill(e.target.value) }), list);
}

function settingsPanel() {
  const token = h('input', { type: 'password', placeholder: info.hasToken ? 'Saved. Paste a new one to replace it' : 'Paste the token here', autocomplete: 'off' });
  const url = h('input', { value: config.ha.url, placeholder: 'http://192.168.0.10:8123' });
  const s = status.ha, count = Object.keys(status.entities).length;
  const color = (name, k) => h('label', { class: 'f' }, h('span', {}, name), h('input', { type: 'color', value: themeColor(config, k), oninput: (e) => { config.theme[k] = e.target.value; applyLook(config); save(); } }));
  const look = config.look;
  return [
    h('h2', {}, 'Updates'),
    h('p', { class: 'msg' }, `This is version ${info.version}.`),
    field('GitHub repository', input(config.update.repo, (v) => { config.update.repo = v.trim(); }, { placeholder: 'owner/name' })),
    check('Install updates automatically', config.update.auto, (v) => { config.update.auto = v; }),
    h('div', { class: 'row', id: 'update' }, ...updateRow(status.update)),
    h('h2', {}, 'Home Assistant'),
    field('Address', url),
    field('Long-lived access token', token),
    h('p', { class: 'msg' }, 'In Home Assistant, open your profile (bottom left), then Security, then create a long-lived access token. It is stored encrypted for your Windows account.'),
    h('div', { class: 'row' }, btn('Connect', async () => { const err = await api.setToken(url.value, token.value); config.ha.url = url.value.trim(); if (token.value) info.hasToken = !err; token.value = ''; if (err) haNote(err, 'bad'); }, 'main')),
    h('p', { id: 'ha', class: `msg ${s.status === 'connected' ? 'good' : ['error', 'denied'].includes(s.status) ? 'bad' : ''}` },
      s.status === 'connected' ? `Connected, ${count} devices and scenes.` : s.status === 'connecting' ? 'Connecting…' : s.message || 'Not connected yet.'),
    h('h2', {}, 'Display'),
    field('Show the deck on', select([['', 'Portrait touch screen (automatic)'], ...info.displays.map((d) => [d.id, d.label])], config.display ?? '', (v) => { config.display = v ? Number(v) : null; })),
    check('Keep the deck above other windows', config.onTop, (v) => { config.onTop = v; }),
    check('Start with Windows', info.startup, (v) => { info.startup = v; api.setStartup(v); }),
    h('h2', {}, 'Claude'),
    check('Let Claude connect to this deck', config.link, (v) => { config.link = v; }),
    h('p', { class: 'msg' }, 'Needs the Side Panel Deck extension in the Claude desktop app. Claude can then see the deck, read its log, change buttons, and press media, light, flight and app buttons. It works only on this PC and never shares your Home Assistant token.'),
    h('h2', {}, 'Music visualizer'),
    ...visualizerForm(),
    h('h2', {}, 'Look'),
    field('Theme', select([['glass', 'Album glass'], ['midnight', 'Midnight']], look.skin, (v) => { look.skin = v; applyLook(config); })),
    ...(look.skin === 'glass' ? [
      h('div', { class: 'two' }, slider('Background blur', look, 'blur', 10, 100), slider('Background darkness', look, 'shade', 0, 90)),
      slider('Button frost', look, 'frost', 0, 40),
    ] : []),
    field('Animations', select([['full', 'Full'], ['light', 'Light'], ['off', 'Off']], config.motion, (v) => { config.motion = v; })),
    h('div', { class: 'row', style: 'gap:22px' }, color('Background', 'bg'), color('Active', 'active'), color('Lights', 'light'), color('Flight', 'sim')),
    slider('Rounded corners', look, 'round', 0, 60),
    slider('Button glow', look, 'glow', 0, 150),
    check('Find Apple Music covers online when the app sends a blank one', look.findCovers, (v) => { look.findCovers = v; }),
    look.skin === 'glass' ? null : check('Tint the Media page with the album color', look.albumTint, (v) => { look.albumTint = v; }),
    check('24-hour clock', look.clock24, (v) => { look.clock24 = v; }),
  ];
}
function slider(name, target, prop, min, max) {
  const out = h('output', {}, String(target[prop]));
  return h('label', { class: 'f' }, h('span', {}, name, ' ', out), h('input', { type: 'range', min, max, value: target[prop], oninput: (e) => { target[prop] = Number(e.target.value); out.textContent = e.target.value; applyLook(config); save(); } }));
}
function visualizerForm() {
  const v = config.visual;
  const style = field('Style', select([['bars', 'Bars'], ['mirror', 'Mirrored bars'], ['wave', 'Wave'], ['dots', 'Dots'], ['ring', 'Ring'], ['off', 'Off']], v.style, (x) => { v.style = x; }));
  if (v.style === 'off') return [style];
  return [
    h('div', { class: 'two' }, style, field('Where', select([['panel', 'Behind the song'], ['page', 'Behind the whole Media page'], ['all', 'Behind every page']], v.place, (x) => { v.place = x; }))),
    h('div', { class: 'two' }, field('Color', select([['album', 'Match the album'], ['rainbow', 'Rainbow'], ['custom', 'My own color']], v.color, (x) => { v.color = x; })),
      v.color === 'custom' ? h('label', { class: 'f' }, h('span', {}, 'My color'), h('input', { type: 'color', value: v.custom, oninput: (e) => { v.custom = e.target.value; save(); } })) : null),
    h('div', { class: 'two' }, slider('Number of bars', v, 'bars', 12, 96), slider('Sensitivity', v, 'boost', 30, 250)),
    h('div', { class: 'two' }, slider('Brightness', v, 'bright', 20, 200), slider('Smoothness', v, 'smooth', 0, 95)),
    ['bars', 'mirror'].includes(v.style) ? check('Show peak markers', v.peaks, (x) => { v.peaks = x; }) : null,
    config.motion !== 'full' ? h('p', { class: 'msg' }, 'The visualizer only runs when Animations is set to Full.') : h('p', { class: 'msg' }, 'If Flight Simulator needs every bit of your graphics card, turn it off for the sim.'),
    check('Keep it running while Flight Simulator is open', v.sim, (x) => { v.sim = x; }),
  ].filter(Boolean);
}
function updateRow(u) {
  const go = async () => { clearTimeout(timer); await api.save(config); api.update('check'); };
  return [u.status === 'ready' ? btn('Restart and update', () => api.update('install'), 'main') : u.status === 'manual' ? btn('Open download page', () => api.updatePage(), 'main') : btn('Check now', go),
    h('p', { class: `msg ${u.status === 'error' ? 'bad' : ['ready', 'current'].includes(u.status) ? 'good' : ''}` }, u.message)];
}
function haNote(text, cls) { const n = $('#ha'); if (n) { n.textContent = text; n.className = `msg ${cls}`; } }

/* ---- Drawing ---- */

function drawPages() {
  $('#pages').replaceChildren(...config.pages.map((p) => h('button', { type: 'button', role: 'tab', class: p.id === pageId ? 'on' : '', onclick: () => { pageId = p.id; slot = 0; draw(); } }, p.name)),
    h('button', { type: 'button', onclick: () => {
      const id = `p${Date.now().toString(36)}`;
      config.pages.push({ id, name: 'New page', icon: 'layout-grid', header: 'clock', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} });
      pageId = id; slot = 0; tab = 'page'; save(); draw();
    } }, '+ Add page'));
}

function drawPreview() {
  if (page().header === 'a320') { $('#preview').replaceChildren(h('p', { class: 'msg', style: 'padding:24px' }, 'Fenix A320 cockpit')); return; }
  const grid = buildGrid(page(), status);
  for (const el of grid.children) {
    const n = Number(el.dataset.slot);
    el.type = 'button';
    el.classList.toggle('sel', n === slot);
    el.onclick = () => { slot = n; tab = 'button'; draw(); };
    el.draggable = !!page().keys[n];
    el.ondragstart = (e) => { e.dataTransfer.setData('text/plain', String(n)); e.dataTransfer.effectAllowed = 'move'; };
    el.ondragover = (e) => { e.preventDefault(); el.classList.add('over'); };
    el.ondragleave = () => el.classList.remove('over');
    el.ondrop = (e) => {
      e.preventDefault();
      const from = Number(e.dataTransfer.getData('text/plain')), keys = page().keys;
      if (!keys[from] || from === n) return el.classList.remove('over');
      const other = keys[n];
      keys[n] = keys[from];
      if (other) keys[from] = other; else delete keys[from];
      slot = n; save(); draw();
    };
  }
  $('#preview').replaceChildren(grid);
}

function draw() {
  if (!page()) pageId = config.pages[0].id;
  drawPages(); drawPreview();
  for (const b of document.querySelectorAll('#right nav button')) b.classList.toggle('on', b.dataset.tab === tab);
  const top = panel.scrollTop;
  panel.replaceChildren(...{ button: buttonPanel, page: pagePanel, groups: groupsPanel, settings: settingsPanel }[tab]().filter(Boolean));
  panel.scrollTop = top;
}
for (const b of document.querySelectorAll('#right nav button')) b.onclick = () => { tab = b.dataset.tab; panel.scrollTop = 0; draw(); };
panel.onsubmit = (e) => e.preventDefault();

api.onStatus((patch) => {
  applyStatus(status, patch);
  for (const el of document.querySelectorAll('#preview .key')) paintKey(el, page().keys[el.dataset.slot], status);
  if (patch.update && tab === 'settings') $('#update')?.replaceChildren(...updateRow(patch.update));
  if (patch.ha && tab === 'settings') {
    const s = patch.ha;
    haNote(s.status === 'connected' ? 'Connected.' : s.status === 'connecting' ? 'Connecting…' : s.message || 'Not connected yet.', s.status === 'connected' ? 'good' : ['error', 'denied'].includes(s.status) ? 'bad' : '');
  }
});
// Claude changed the layout: show it, or this window would save the old one over it.
api.onChanged((c) => { clearTimeout(timer); config = c; applyLook(c); draw(); });
api.onSelect((s) => { if (config.pages.some((p) => p.id === s.page)) pageId = s.page; if (s.slot !== null) { slot = s.slot; tab = 'button'; } else if (status.ha.status === 'off') tab = 'settings'; draw(); });
api.load().then((s) => {
  info = s; ({ config, status } = s);
  applyLook(config);
  pageId = config.pages.some((p) => p.id === status.page) ? status.page : config.pages[0].id;
  draw();
});
