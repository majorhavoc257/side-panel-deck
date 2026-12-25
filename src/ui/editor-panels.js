// The right side of the editor: one form for the selected button, page, groups, settings and backups.

/* ---- Small builders ---- */

const icon = (name) => { const i = document.createElement('i'); i.className = 'ic'; i.innerHTML = svg(name); return i; };
const field = (name, ...kids) => h('label', { class: 'f' }, h('span', {}, name), ...kids);
const block = (name, ...kids) => h('div', { class: 'f' }, name ? h('span', {}, name) : null, ...kids);
const say = (text, cls = '') => h('p', { class: `msg ${cls}` }, text);
const btn = (name, onclick, cls = '', ic) => h('button', { type: 'button', class: `b ${cls}`, onclick }, ic ? icon(ic) : null, name);
const input = (value, set, props = {}) => h('input', { value: value ?? '', oninput: (e) => { set(e.target.value); changed(); }, ...props });
const option = ([v, name]) => h('option', { value: v }, name);
const select = (options, value, set, props = {}) => {
  const el = h('select', { onchange: (e) => { set(e.target.value); changed(true); }, ...props }, ...options.map((o) => (Array.isArray(o) ? option(o) : h('optgroup', { label: o.group }, ...o.items.map(option)))));
  el.value = value ?? '';
  return el;
};
const check = (name, on, set, redraw) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!on, onchange: (e) => { set(e.target.checked); changed(redraw); } }), name);
const slider = (name, target, prop, min, max, unit = '') => {
  const out = h('output', {}, `${target[prop]}${unit}`);
  return h('label', { class: 'f' }, h('span', { class: 'ends' }, name, out), h('input', { type: 'range', min, max, value: target[prop], oninput: (e) => { target[prop] = Number(e.target.value); out.textContent = e.target.value + unit; changed(); } }));
};
const colorBox = (value, set, name) => h('input', { type: 'color', value, 'aria-label': name, oninput: (e) => { set(e.target.value); changed(); } });
const section = (title, ...kids) => h('section', {}, h('h2', {}, title), ...kids);

// A list with a search box. rows: [value, name, detail]
function picker(rows, value, pick, placeholder) {
  const list = h('div', { class: 'list' });
  const fill = (q = '') => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = rows.filter((r) => words.every((w) => `${r[1]} ${r[2] || ''}`.toLowerCase().includes(w)));
    hits.sort((a, b) => (b[0] === value) - (a[0] === value)); // the chosen one stays in sight
    list.replaceChildren(...hits.slice(0, 200).map((r) => h('button', { type: 'button', class: r[0] === value ? 'on' : '', onclick: () => pick(r) }, r[1], r[2] ? h('small', {}, r[2]) : null)));
    if (!hits.length) list.append(say('No matches.'));
  };
  fill();
  return h('div', { class: 'f' }, h('input', { type: 'search', placeholder, 'aria-label': placeholder, oninput: (e) => fill(e.target.value) }), list);
}

// Gives a new button a sensible name and icon, but never replaces ones already chosen.
function suggest(k, label, name, image) {
  if (!k || (k.label && !k.auto)) return;
  Object.assign(k, { label, icon: name, auto: true });
  if (image) k.image = image; else delete k.image;
}

/* ---- Actions ---- */

function hotkeyForm(a, put) {
  const main = a.keys.find((c) => !MODS.some(([m]) => m === c)) || '', mods = a.keys.filter((c) => MODS.some(([m]) => m === c));
  const set = (m, c) => put([...m, ...(c ? [c] : [])]);
  return [h('input', { readOnly: true, class: 'combo', value: comboName(a.keys), placeholder: 'Click here, then press the keys', 'aria-label': 'Key combination',
    onkeydown: (e) => {
      if (e.code === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) return; // Tab still leaves the box
      e.preventDefault(); e.stopPropagation();
      if (/^(Control|Shift|Alt|Meta)/.test(e.code)) return;
      if (KEY_NAMES.some(([c]) => c === e.code)) set([e.ctrlKey && 'ControlLeft', e.shiftKey && 'ShiftLeft', e.altKey && 'AltLeft', e.metaKey && 'MetaLeft'].filter(Boolean), e.code);
    } }),
  h('div', { class: 'row' }, ...MODS.map(([m, name]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: mods.includes(m), onchange: (e) => set(e.target.checked ? [...mods, m] : mods.filter((x) => x !== m), main) }), name)),
    h('select', { 'aria-label': 'Key', class: 'short', onchange: (e) => set(mods, e.target.value) }, h('option', { value: '' }, 'No key'), ...KEY_NAMES.map(([v, n]) => h('option', { value: v, selected: v === main }, n))))];
}

// The form for one action. k is the button when its name and icon may follow the action.
function actionForm(a, k) {
  const change = (patch) => { Object.assign(a, patch); changed(true); };
  const choice = (rows, prop) => select(rows, a[prop], (v) => { a[prop] = v; const r = rows.find((x) => x[0] === v); suggest(k, r[1], r[2]); }, { 'aria-label': 'Which one' });
  switch (a.type) {
    case 'app':
      if (!apps) return [say('Reading the Start menu…')];
      return [picker(apps.map((x) => [x.id, x.name]), a.id, async (r) => {
        const own = k?.label && !k.auto && k.label !== a.name; // a label typed by hand stays
        change({ id: r[0], name: r[1] });
        const image = await api.appIcon(r[1]);
        if (own) { if (image) k.image = image; else delete k.image; } else if (k) k.auto = true;
        suggest(k, r[1], 'app-window', image); changed(true);
      }, 'Search apps')];
    case 'open': return [h('div', { class: 'join' }, input(a.target, (v) => { a.target = v; }, { placeholder: 'https://example.com or C:\\folder\\file.txt', 'aria-label': 'File or website' }),
      btn('Browse', async () => { const f = await api.pickFile(); if (f) { suggest(k, f.path.split(/[\\/]/).pop().replace(/\.\w+$/, ''), 'file', f.icon); change({ target: f.path }); } }))];
    case 'hotkey': return hotkeyForm(a, (keys) => { suggest(k, comboName(keys), 'keyboard'); change({ keys }); });
    case 'media': return [choice(MEDIA, 'key')];
    case 'music': return [input(a.link, (v) => { a.link = v.trim(); suggest(k, 'Playlist', 'list-music'); }, { placeholder: 'https://open.spotify.com/playlist/…', 'aria-label': 'Playlist link' }),
      say('In Spotify or Apple Music, open the playlist\'s Share menu, copy its link and paste it here. The deck opens it and presses Play. Leave this empty to start whatever you played last.')];
    case 'mute': return [choice(MUTES, 'target')];
    case 'discord': return [choice(DISCORD, 'act'), ...(a.act === 'join' ? roomForm(a, k) : []), status.discord.status === 'ready' ? null : say('Connect Discord in Settings to use this.')];
    case 'system': return [choice(SYSTEM, 'act'), ['sleep', 'restart', 'shutdown'].includes(a.act) ? say('On the deck you press and hold this one, so a stray tap does nothing.') : null];
    case 'output': return [select([['', 'Next device each time'], ...status.pc.outputs.map((o) => [o.id, o.name]), ...(a.id && !status.pc.outputs.some((o) => o.id === a.id) ? [[a.id, `${a.name || 'A device'} (not connected)`]] : [])], a.id, (v) => {
      a.id = v; const o = status.pc.outputs.find((x) => x.id === v); a.name = o?.name || ''; suggest(k, o ? o.name.replace(/ \(.*/, '') : 'Sound device', 'headphones');
    }, { 'aria-label': 'Sound device' })];
    case 'sound': return [h('div', { class: 'join' }, h('input', { readOnly: true, value: a.file.split(/[\\/]/).pop(), placeholder: 'No sound yet', 'aria-label': 'Sound file' }),
      btn('Browse', async () => { const f = await api.pickFile('sound'); if (f) { suggest(k, f.path.split(/[\\/]/).pop().replace(/\.\w+$/, ''), 'bell'); change({ file: f.path }); } })), slider('Loudness', a, 'volume', 0, 100, '%'), say('Tap once to play it and again to stop it.')];
    case 'ha': {
      const rows = Object.entries(status.entities).map(([id, e]) => [id, e.name, id]).sort((x, y) => x[1].localeCompare(y[1])), once = /^(scene|script)\./.test(a.entity);
      return [rows.length ? picker(rows, a.entity, (r) => { suggest(k, r[1], entityIcon(r[0])); change({ entity: r[0] }); }, 'Search lights, scenes and devices')
        : h('div', { class: 'f' }, say('Connect Home Assistant in Settings to pick from your devices.'), input(a.entity, (v) => { a.entity = v; }, { placeholder: 'light.desk', 'aria-label': 'Entity' })),
      once ? null : select([['toggle', 'Switch on or off'], ['turn_on', 'Turn on'], ['turn_off', 'Turn off']], a.service, (v) => { a.service = v; if (v !== 'turn_on') delete a.level; }, { 'aria-label': 'What to do' }),
      a.service === 'turn_on' && a.entity.startsWith('light.') ? field('Brightness', select([['', 'As it was last time'], ...[...new Set([5, 10, 20, 35, 50, 75, 100, ...(a.level ? [a.level] : [])])].sort((x, y) => x - y).map((n) => [n, `${n}%`])], a.level || '', (v) => { if (v) a.level = Number(v); else delete a.level; })) : null];
    }
    case 'sim': return [picker(SIM.EVENTS.map((e) => [e.event, e.label, e.event]), a.event, (r) => {
      const e = SIM.byEvent[r[0]];
      suggest(k, e.label, e.icon);
      if (k) { if (e.repeat) k.press = 'repeat'; else delete k.press; }
      change({ event: r[0] });
    }, 'Search sim controls'), field('Or type any SimConnect event name', input(a.event, (v) => { a.event = v.trim().toUpperCase(); }))];
    case 'text': return [h('textarea', { rows: 4, value: a.text, 'aria-label': 'Text to type', oninput: (e) => { a.text = e.target.value; changed(); } }), say('Saved as plain text on this PC, so do not use it for passwords.')];
    case 'page': return [select([['', 'Choose a page'], ...config.pages.map((p) => [p.id, p.hidden ? `${p.name} (folder)` : p.name]), ['~back', 'Back to the page before']], a.page, (v) => {
      a.page = v; const p = config.pages.find((x) => x.id === v); if (p) suggest(k, p.name, p.icon); else if (v) suggest(k, 'Back', 'corner-up-left');
    }, { 'aria-label': 'Page' })];
    case 'wait': return [field('Milliseconds', input(a.ms, (v) => { a.ms = Math.max(0, parseInt(v, 10) || 0); }, { type: 'number', min: 0, step: 100 }))];
    case 'multi': return [check('Show the steps on screen and carry on if one fails', a.scene, (on) => { if (on) a.scene = true; else delete a.scene; }), ...a.steps.map((s, i) => h('div', { class: 'step' },
      h('div', { class: 'join' }, select([['wait', 'Wait'], ...TYPES.filter(([t]) => t !== 'multi')], s.type, (t) => { a.steps[i] = act(t); }, { 'aria-label': `Step ${i + 1}` }),
        i ? iconButton('arrow-up', 'Move step up', () => { a.steps.splice(i - 1, 0, ...a.steps.splice(i, 1)); changed(true); }) : null, iconButton('trash', 'Remove step', () => { a.steps.splice(i, 1); changed(true); })),
      ...actionForm(s, null))), h('div', { class: 'row' }, btn('Add a step', () => { a.steps.push(act('hotkey')); changed(true); }, '', 'plus'))];
  }
  return [say('This button does something this version does not know.')];
}
// Servers and their voice channels, read from Discord when someone needs them.
let servers = null, rooms = [], roomServer = '';
function roomForm(a, k) {
  if (status.discord.status !== 'ready') return [];
  if (!servers) { servers = []; api.discord('servers').then((r) => { servers = r.list || []; draw(); }); }
  const known = [...status.rooms, ...rooms].filter((r, i, all) => all.findIndex((x) => x.id === r.id) === i);
  return [field('Server', select([['', 'Channels you were in lately'], ...servers.map((g) => [g.id, g.name])], roomServer, async (v) => { roomServer = v; rooms = v ? (await api.discord('rooms', v)).list || [] : []; draw(); })),
    picker((roomServer ? rooms : known).map((r) => [r.id, r.name]), a.channel, (r) => { a.channel = r[0]; suggest(k, r[1], 'phone'); changed(true); }, 'Search voice channels')];
}
const iconButton = (name, title, onclick, props = {}) => h('button', { type: 'button', class: 'ib', title, 'aria-label': title, onclick, ...props }, icon(name));

function showForm(k) {
  const s = k.show;
  switch (s.type) {
    case 'clock': {
      const zones = ['UTC', ...Intl.supportedValuesOf('timeZone')];
      return [field('Time zone', input(s.zone || '', (v) => { const z = zones.find((x) => x.toLowerCase() === v.trim().toLowerCase().replace(/ /g, '_')); if (z) s.zone = z; else delete s.zone; }, { list: 'zones', placeholder: 'This PC' })), h('datalist', { id: 'zones' }, ...zones.map((z) => h('option', { value: z })))];
    }
    case 'timer': return [field('Minutes', input(s.minutes, (v) => { s.minutes = Math.max(0.25, Number(v) || 5); }, { type: 'number', min: 0.25, max: 1440, step: 'any' })), say('Tap to start or pause. Press and hold to start over.')];
    case 'stopwatch': return [say('Tap to start or pause. Press and hold to start over.')];
    case 'sensor': {
      if (!sensors) return [say('Reading your sensors…')];
      if (!sensors.sensors.length) return [say('Connect Home Assistant in Settings to pick a sensor.')];
      return [picker(sensors.sensors.map((x) => [x.id, x.name, `${x.state} ${x.unit}`.trim()]).sort((x, y) => x[1].localeCompare(y[1])), s.entity, (r) => { s.entity = r[0]; changed(true); }, 'Search sensors')];
    }
    case 'camera': {
      if (!home) { readHome(); return [say('Reading your cameras…')]; }
      if (!home.cameras.length) return [say('Connect Home Assistant in Settings to pick a camera.')];
      return [picker([['', 'The one at my front door'], ...home.cameras.map((c) => [c.id, c.name])], s.entity || '', (r) => { if (r[0]) s.entity = r[0]; else delete s.entity; changed(true); }, 'Search cameras'), say('The picture refreshes every few seconds. Tap it on the deck to watch live, or hold it for all your cameras.')];
    }
    case 'today': return [say('Shows your next event. Tap it for the whole day: weather, calendar, to-dos and packages. Set it up in Settings, under Today.')];
    case 'packages': return [say('Tap it for the full list. Add packages in Settings, under Today.')];
    case 'weather': return [say('Tap it on the deck for the full forecast. Choose where the weather comes from in Settings, under Home.')];
    case 'song': return [say('Shows the cover and title. Tap it to play or pause.')];
    case 'voice': return [say('Shows your Discord call and who is talking. Tap it to open the Discord page.')];
    case 'landing': return [say('Shows how firm your last landing was. Tap it for the full report.')];
    default: return [say('Updates every couple of seconds while its page is open.')];
  }
}

/* ---- Button ---- */

const EVERYTHING = [{ group: 'Do something', items: TYPES }, { group: 'Show something live', items: SHOW_TYPES.map(([t, name]) => [`show:${t}`, name]) }];
// Changes what a button is, keeping its place, size and any name chosen by hand.
function become(k, what) {
  for (const x of ['press', 'show', 'action']) delete k[x];
  if (k.auto) delete k.image;
  if (what.startsWith('show:')) { const live = liveKey(SHOW_TYPES.find(([t]) => t === what.slice(5))); if (k.label && !k.auto) delete live.label; Object.assign(k, live); delete k.auto; delete k.hold; if (k.w === 1) delete k.w; } else {
    k.action = act(what);
    if (!k.label) k.auto = true;
  }
}

function buttonPanel() {
  const p = page();
  if (READY_MADE[p.header]) return [say(READY_MADE[p.header])];
  const k = p.keys[slot];
  if (!k) return [h('h1', {}, 'Empty slot'), say('Drag something here from the list on the left, or choose what a button here should do.'), select([['', 'Choose…'], ...EVERYTHING], '', (t) => { if (!t) return; const n = p.keys[slot] = { label: '', icon: 'circle-dot', auto: true }; become(n, t); })];
  const canPress = !k.hold && ['hotkey', 'media', 'sim', 'ha'].includes(k.action?.type);
  const press = [['tap', 'Once per tap'], ['repeat', 'Repeat while held']];
  if (k.action?.type === 'hotkey') press.push(['hold', 'Keep the keys down while held (push to talk)']);
  const spot = layoutOf(p).find((s) => s.slot === slot), size = (prop, max) => select(Array.from({ length: max }, (_, i) => [i + 1, i + 1]), Math.min(k[prop] || 1, max), (v) => { if (Number(v) > 1) k[prop] = Number(v); else delete k[prop]; });
  const face = buildFace(k);
  return [
    h('div', { class: 'who' }, face, h('div', { class: 'f' }, h('span', {}, 'Name'), input(k.label, (v) => { k.label = v; delete k.auto; }, { placeholder: k.show ? 'Automatic' : 'No name', 'aria-label': 'Name' }))),
    section(k.show ? 'What it shows' : 'What it does', select(EVERYTHING, k.show ? `show:${k.show.type}` : k.action?.type, (t) => become(k, t), { 'aria-label': 'What it does' }), ...(k.show ? showForm(k) : k.action ? actionForm(k.action, k) : [])),
    canPress ? field('When pressed', select(press, k.press || 'tap', (v) => { if (v === 'tap') delete k.press; else k.press = v; })) : null,
    k.show || (k.press && k.press !== 'tap') ? null : section('Press and hold', select([['', k.action?.type === 'ha' && k.action.entity.startsWith('light.') ? 'Open the light card' : 'Nothing extra'], ...TYPES], k.hold?.type || '', (t) => { if (t) k.hold = act(t); else delete k.hold; }, { 'aria-label': 'Press and hold' }), ...(k.hold ? actionForm(k.hold, null) : [])),
    section('Look',
      h('div', { class: 'three' }, field('Width', size('w', p.columns - spot.col)), field('Height', size('h', p.rows - spot.row)),
        block('Color', h('div', { class: 'row' }, colorBox(k.color || themeColor(config, 'active'), (v) => { k.color = v; }, 'Button color'), k.color ? btn('Reset', () => { delete k.color; changed(true); }) : null))),
      (k.w > spot.w || k.h > spot.h) ? say('Another button is in the way, so this one is drawn smaller.') : null,
      k.show && k.show.type !== 'sensor' ? null : iconPicker(k)),
    h('div', { class: 'row foot' }, k.action ? btn('Try it', async () => { await saveNow(); const err = await api.test(k.action); note(err || 'Sent.', !err); }, 'main') : null, btn('Duplicate', () => duplicate(), '', 'copy'), btn('Clear', () => clearSlot(), 'warn', 'trash')),
    h('p', { class: 'msg', id: 'note' }),
  ];
}
function buildFace(k) { const f = h('div', { class: 'face' }); if (k.image?.startsWith('data:image/')) f.append(h('img', { src: k.image, alt: '' })); else f.append(icon(k.icon)); return f; }
function note(text, good) { const n = $('#note'); if (n) { n.textContent = text; n.className = `msg ${good ? 'good' : 'bad'}`; } }

let iconSearch = '';
function iconPicker(k, picture = true) {
  const grid = h('div', { class: 'icons' });
  const fill = () => grid.replaceChildren(...Object.keys(ICONS).filter((n) => n.replaceAll('-', ' ').includes(iconSearch.toLowerCase().trim())).map((n) => h('button', { type: 'button', title: n.replaceAll('-', ' '), 'aria-label': n.replaceAll('-', ' '), class: !k.image && k.icon === n ? 'on' : '', onclick: () => { k.icon = n; delete k.image; delete k.auto; changed(true); } }, icon(n))));
  fill();
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => useImage(k, e.target.files[0]) });
  return block('Icon', h('div', { class: 'join' }, h('input', { type: 'search', value: iconSearch, placeholder: 'Search icons', 'aria-label': 'Search icons', oninput: (e) => { iconSearch = e.target.value; fill(); } }),
    picture ? btn('Use a picture', () => file.click(), '', 'image') : null, picture && k.image ? btn('Remove', () => { delete k.image; changed(true); }) : null), grid, file);
}
function useImage(k, file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'), s = Math.min(192 / img.width, 192 / img.height); c.width = c.height = 192;
      c.getContext('2d').drawImage(img, (192 - img.width * s) / 2, (192 - img.height * s) / 2, img.width * s, img.height * s);
      k.image = c.toDataURL(); changed(true);
    };
    img.onerror = () => note('That file is not a picture this app can read.');
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

/* ---- Page ---- */

function pagePanel() {
  const p = page(), i = config.pages.indexOf(p), ready = READY_MADE[p.header];
  const size = (name, prop, lo, hi) => field(name, select(Array.from({ length: hi - lo + 1 }, (_, n) => [lo + n, lo + n]), p[prop], (v) => resize(p, prop, Number(v))));
  const lights = Object.entries(status.entities).filter(([id]) => id.startsWith('light.')).map(([id, e]) => [id, `Brightness: ${e.name}`]).sort((a, b) => a[1].localeCompare(b[1]));
  if (p.fader.type === 'light' && !lights.some(([id]) => id === p.fader.entity)) lights.unshift([p.fader.entity, `Brightness: ${p.fader.entity}`]);
  const program = (name, prop) => field(name, input(p[prop], (v) => { if (v.trim()) p[prop] = v.trim(); else delete p[prop]; }, { list: 'programs', placeholder: 'program.exe' }));
  if (!programs) api.programs().then((l) => { programs = l; $('#programs')?.replaceChildren(...l.map((x) => h('option', { value: x }))); });
  return [
    h('div', { class: 'who' }, buildFace(p), field('Page name', input(p.name, (v) => { p.name = v; drawPages(); }, { maxLength: 24 }))),
    ready ? say(ready) : null,
    section('Layout', field('Top of the page', select([['home', 'Big clock and weather'], ['clock', 'Clock'], ['media', 'Now playing'], ['sim', 'Flight data'], ['discord', 'Discord call'], ['mixer', 'Mixer (whole page)'], ['map', 'Flight map (whole page)'], ['cameras', 'Camera wall (whole page)'], ['a320', 'Fenix A320 cockpit (whole page)']], p.header, (v) => { p.header = v; })),
      ready ? null : h('div', { class: 'two' }, size('Columns', 'columns', 2, 6), size('Rows', 'rows', 2, 9)),
      p.header === 'a320' ? null : field('Slider', select([['volume', 'Volume'], ...lights], p.fader.type === 'light' ? p.fader.entity : 'volume', (v) => { p.fader = v === 'volume' ? { type: 'volume' } : { type: 'light', entity: v }; })),
      check('This is a folder: keep it out of the tabs', p.hidden, (on) => { if (on) p.hidden = true; else delete p.hidden; }, true),
      p.hidden ? null : field('Share one tab with other pages', input(p.group, (v) => { if (v.trim()) p.group = v; else delete p.group; drawPages(); }, { list: 'tab-groups', placeholder: 'Name of the shared tab, such as Flight', maxLength: 16 })),
      h('datalist', { id: 'tab-groups' }, ...[...new Set(config.pages.map((x) => x.group).filter(Boolean))].map((g) => h('option', { value: g }))),
      p.hidden || !p.group ? null : say('Pages with the same name here sit behind one tab. Tapping it shows them along the bottom.'),
      p.hidden ? say('Open it with a button that goes to this page. You can drag one from “Your pages”.') : null),
    section('Open by itself', program('While this program is in front', 'follow'), program('When this program starts', 'openWith'), h('datalist', { id: 'programs' }, ...(programs || []).map((x) => h('option', { value: x }))), say('Start typing to pick from the programs that are running now.')),
    section('Tab icon', iconPicker(p, false)),
    h('div', { class: 'row foot' }, btn('Duplicate page', () => { const n = structuredClone(p); n.id = newId(); n.name = `${p.name} 2`.slice(0, 24); delete n.openWith; delete n.follow; config.pages.splice(i + 1, 0, n); pageId = n.id; changed(true); }, '', 'copy'),
      btn('Save page as a file', async () => { await saveNow(); const f = await api.exportLayout(p.id); if (f) toast(`Saved to ${f}`); }, '', 'download'), config.pages.length > 1 ? btn('Delete page', () => deletePage(p.id), 'warn', 'trash') : null),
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

/* ---- Light groups ---- */

function groupsPanel() {
  const all = Object.entries(status.entities).filter(([id]) => /^light\.\w/.test(id)).map(([id, e]) => [id, e.name]).sort((a, b) => a[1].localeCompare(b[1]));
  if (!all.length) return [h('h1', {}, 'Light groups'), say('Connect Home Assistant in Settings to group your lights.')];
  return [
    h('h1', {}, 'Light groups'), say('A group switches, dims and colors several lights together. Drag it onto a page from “Lights and groups”.'),
    ...config.groups.map((g) => h('section', {},
      field('Name', input(g.name, (v) => {
        for (const p of config.pages) for (const k of Object.values(p.keys)) if (k.action?.entity === g.id && k.label === g.name) k.label = v; // its buttons follow, unless they were named by hand
        g.name = v;
      })),
      lightList(g, all),
      h('div', { class: 'row' }, btn('Delete group', () => { config.groups = config.groups.filter((x) => x !== g); changed(true); toast(`${g.name} deleted`, true); }, 'warn', 'trash')))),
    h('div', { class: 'row' }, btn('New group', () => { config.groups.push({ id: `light.~${Date.now().toString(36)}`, name: `Group ${config.groups.length + 1}`, members: [] }); changed(true); }, 'main', 'plus')),
  ];
}
function lightList(g, all, none = 'Pick at least one light. An empty group is not kept.') {
  const list = h('div', { class: 'list' }), count = h('span'), tell = () => { count.textContent = g.members.length ? `${g.members.length} light${g.members.length > 1 ? 's' : ''}` : none; };
  const fill = (q = '') => {
    const rows = all.filter(([id, name]) => `${name} ${id}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => g.members.includes(b[0]) - g.members.includes(a[0]));
    list.replaceChildren(...rows.map(([id, name]) => check(name, g.members.includes(id), (on) => { g.members = on ? [...g.members, id] : g.members.filter((m) => m !== id); tell(); })));
  };
  fill(); tell();
  return h('div', { class: 'f' }, count, h('input', { type: 'search', placeholder: 'Search lights', 'aria-label': 'Search lights', oninput: (e) => fill(e.target.value) }), list);
}

/* ---- Settings ---- */

const SETTINGS = { look: ['Look', lookSettings], music: ['Music', musicSettings], idle: ['Idle and sounds', idleSettings], board: ['Soundboard', boardSettings], home: ['Home', homeSettings], today: ['Today', todaySettings], flight: ['Flight', flightSettings], discord: ['Discord', discordSettings], app: ['App', appSettings] };
let settingsTab = 'look';
const settingsPanel = () => [h('div', { class: 'seg', role: 'tablist' }, ...Object.entries(SETTINGS).map(([id, [name]]) => h('button', { type: 'button', role: 'tab', 'aria-selected': id === settingsTab, onclick: () => { settingsTab = id; panel.scrollTop = 0; draw(); } }, name))), ...SETTINGS[settingsTab][1]()];

function lookSettings() {
  const { look } = config, color = (name, k) => block(name, colorBox(themeColor(config, k), (v) => { config.theme[k] = v; }, name));
  return [
    section('Theme', h('div', { class: 'themes' }, ...Object.entries(SKINS).map(([id, s]) => h('button', { type: 'button', class: `theme t-${id}`, 'aria-pressed': look.skin === id, onclick: () => { look.skin = id; changed(true); } }, h('i', {}, h('b'), h('b'), h('b')), s.name))),
      h('div', { class: 'row wide' }, color('Background', 'bg'), color('Active', 'active'), color('Lights', 'light'), color('Flight', 'sim'), btn('Theme colors', () => { Object.assign(config.theme, STOCK); changed(true); }))),
    look.skin === 'glass' ? section('Glass', h('div', { class: 'two' }, slider('Background blur', look, 'blur', 10, 100), slider('Background darkness', look, 'shade', 0, 90)), slider('Button frost', look, 'frost', 0, 40, '%')) : null,
    section('Details', h('div', { class: 'two' }, slider('Rounded corners', look, 'round', 0, 60), slider('Button glow', look, 'glow', 0, 150)),
      field('Animations', select([['full', 'Full'], ['light', 'Light'], ['off', 'Off']], config.motion, (v) => { config.motion = v; })),
      look.skin === 'glass' ? null : check('Tint the Media page with the album color', look.albumTint, (v) => { look.albumTint = v; }), check('24-hour clock', look.clock24, (v) => { look.clock24 = v; })),
  ];
}
function musicSettings() {
  const v = config.visual, off = v.style === 'off';
  return [
    section('Visualizer', field('Style', select([['bars', 'Bars'], ['mirror', 'Mirrored bars'], ['wave', 'Wave'], ['dots', 'Dots'], ['ring', 'Ring'], ['off', 'Off']], v.style, (x) => { v.style = x; })),
      ...(off ? [] : [
        field('Where', select([['panel', 'Behind the song'], ['page', 'Behind the whole Media page'], ['all', 'Behind every page']], v.place, (x) => { v.place = x; })),
        h('div', { class: 'two' }, field('Color', select([['album', 'Match the album'], ['rainbow', 'Rainbow'], ['custom', 'My own color']], v.color, (x) => { v.color = x; })), v.color === 'custom' ? block('My color', colorBox(v.custom, (x) => { v.custom = x; }, 'My color')) : null),
        h('div', { class: 'two' }, slider('Number of bars', v, 'bars', 12, 96), slider('Sensitivity', v, 'boost', 30, 250, '%')), h('div', { class: 'two' }, slider('Brightness', v, 'bright', 20, 200, '%'), slider('Smoothness', v, 'smooth', 0, 95, '%')),
        ['bars', 'mirror'].includes(v.style) ? check('Show peak markers', v.peaks, (x) => { v.peaks = x; }) : null,
        check('Keep it running while Flight Simulator is open', v.sim, (x) => { v.sim = x; }),
        say(config.motion !== 'full' ? 'The visualizer only runs when Animations is set to Full.' : 'It moves on the deck itself, not in the preview here.'),
      ])),
    section('Songs', check('Look up lyrics when you open them', config.look.lyrics, (v2) => { config.look.lyrics = v2; }), say('Tap the cover on the Media page for lyrics. The song title and artist are sent to LRCLIB, a free lyrics library, only when you open them.'),
      check('Find Apple Music covers online when the app sends a blank one', config.look.findCovers, (x) => { config.look.findCovers = x; })),
  ];
}
function idleSettings() {
  return [
    section('Screensaver', field('Start after', select([[0, 'Never'], [2, '2 minutes'], [5, '5 minutes'], [10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], ...([0, 2, 5, 10, 15, 30, 60].includes(config.saver.after) ? [] : [[config.saver.after, `${config.saver.after} minutes`]])], config.saver.after, (v) => { config.saver.after = Number(v); })),
      field('Style', select([['cover', 'Album cover and clock'], ['clock', 'Clock'], ['visualizer', 'Clock and visualizer']], config.saver.style, (v) => { config.saver.style = v; })), say('Touch the screen to wake it. It stays off while Flight Simulator is open.'),
      h('div', { class: 'row' }, btn('Preview on the deck', async () => { await saveNow(); api.previewSaver(); }, '', 'eye'))),
    section('Gestures', check('Use two-finger gestures', config.gestures, (v) => { config.gestures = v; }), say('With two fingers on a button page: slide up or down for volume, swipe left or right to change the song, and hold still to mute or unmute.')),
    section('Tap sounds', check('Click when a button is touched', config.sounds.taps, (v) => { config.sounds.taps = v; }), slider('Loudness', config.sounds, 'volume', 0, 100, '%')),
  ];
}
function boardSettings() {
  const b = config.board, cable = h('p', { class: 'msg' }, 'Looking for the virtual cable…');
  const step = (n, text, button) => h('div', { class: 'todo' }, h('b', {}, String(n)), h('div', {}, text, button || ''));
  navigator.mediaDevices.enumerateDevices().then((all) => { const found = all.some((d) => d.kind === 'audiooutput' && /cable input/i.test(d.label)); cable.textContent = found ? 'The virtual cable is installed. Join a call and tap a sound.' : 'No virtual cable found on this PC yet.'; cable.className = `msg ${found ? 'good' : ''}`; }).catch(() => {});
  return [
    section('Your sounds', say('Open the soundboard from the Discord or Mixer page. Put your clips in one folder and pick it here. Each one gets a pad named after its file. MP3, WAV, OGG, M4A, FLAC, AAC, OPUS and WEBM work.'),
      h('div', { class: 'join' }, h('input', { readOnly: true, value: b.dir, placeholder: 'No folder yet', 'aria-label': 'Folder with sounds' }), btn('Pick a folder', async () => { const r = await api.board('folder'); if (r?.dir) { b.dir = r.dir; changed(true); await saveNow(); note(r.count ? `Found ${r.count} ${r.count === 1 ? 'sound' : 'sounds'}.` : 'There are no sounds in that folder yet.', r.count > 0); } })),
      check('Show the sounds that came with the deck', b.starters, (on) => { b.starters = on; }), slider('Loudness on this PC', b, 'level', 0, 100, '%'), h('p', { class: 'msg', id: 'note' })),
    section('In a Discord call', check('Let the call hear my sounds', b.discord, (on) => { b.discord = on; }, true), ...(!b.discord ? [] : [
      say('Discord only listens to microphones, so this needs a free virtual cable from VB-Audio. While a sound plays, the deck switches Discord to the cable, sends your voice and the sound through it, and then switches your microphone back.'),
      step(1, 'Download VB-CABLE, run its setup as administrator and restart the PC.', h('div', { class: 'row' }, btn('Open the page', () => api.board('cable'), '', 'globe'))),
      step(2, 'Windows may switch your speakers or microphone to the cable afterwards. If so, set them back in Windows Settings, under Sound.'),
      step(3, 'Connect Discord under the Discord tab here, if you have not yet.'), cable, slider('Loudness in the call', b, 'call', 0, 100, '%')])),
  ];
}
function homeSettings() {
  const token = h('input', { type: 'password', placeholder: info.hasToken ? 'Saved. Paste a new one to replace it' : 'Paste the token here', autocomplete: 'off' });
  const url = h('input', { value: config.ha.url, placeholder: 'http://192.168.0.10:8123' });
  return [
    section('Home Assistant', field('Address', url), field('Long-lived access token', token),
      say('In Home Assistant, open your profile (bottom left), then Security, then create a long-lived access token. It is stored encrypted for your Windows account.'),
      h('div', { class: 'row' }, btn('Connect', async () => { await saveNow(); const err = await api.setToken(url.value, token.value); config.ha.url = url.value.trim(); if (token.value) info.hasToken = !err; token.value = ''; if (err) haNote(err, 'bad'); }, 'main')),
      h('p', { id: 'ha', class: 'msg' })),
    section('Weather', sensors?.weathers.length ? field('Comes from', select([['', 'First one found'], ...sensors.weathers.map((w) => [w.id, w.name])], config.ha.weather, (v) => { config.ha.weather = v; })) : say('Weather comes from Home Assistant. Once it is connected, you can choose the source here.')),
  ];
}
// Cameras, doorbells, calendars and lists in Home Assistant, read when first needed.
let home = null, homeAsked = false;
function readHome() { if (homeAsked) return; homeAsked = true; api.house('sources').then((r) => { homeAsked = false; home = r?.cameras ? r : { cameras: [], bells: [], people: [], calendars: [], todos: [] }; draw(); }); }
function todaySettings() {
  if (!home) { readHome(); return [say('Reading Home Assistant…')]; }
  const { door, today } = config, linked = status.ha.status === 'connected', of = (list, none) => [['', none], ...list.map((e) => [e.id, e.name])];
  const row = (p) => {
    const redraw = () => { changed(); }, number = input(p.number, (v) => { p.number = v; }, { placeholder: 'Tracking number', 'aria-label': 'Tracking number', autocomplete: 'off' });
    return h('div', { class: 'parcel' }, input(p.name, (v) => { p.name = v; }, { placeholder: 'What is it?', 'aria-label': 'Name' }), number, input(p.due, (v) => { p.due = v; redraw(); }, { type: 'date', 'aria-label': 'Expected on' }),
      btn('Remove', () => { config.packages = config.packages.filter((x) => x !== p); changed(true); }, 'warn', 'trash'));
  };
  return [
    section('Packages', ...config.packages.map(row), h('div', { class: 'row' }, btn('Add a package', () => { config.packages.push({ id: Date.now().toString(36), name: '', number: '', due: '' }); changed(true); }, 'main', 'plus')),
      say('Type in the date you expect it, because the deck does not check delivery progress itself. Tapping a package on the deck opens its tracking page. If Home Assistant tracks packages for you, with 17TRACK or Mail and Packages, its counts show up too.')),
    section('Morning screen', check('Show my day when I first sit down in the morning', today.on, (v) => { today.on = v; }), say('It opens once a day between 4 AM and 3 PM, after the PC has been left alone for two hours. It stays away while Flight Simulator is open.'),
      ...(!linked ? [say('Connect Home Assistant under Home to add your calendar and to-dos.')] : [
        home.todos.length ? field('To-do list', select(of(home.todos, 'None'), today.todo, (v) => { today.todo = v; })) : say('Home Assistant has no to-do lists yet.'),
        ...(home.calendars.length ? [h('p', {}, 'Calendars'), ...home.calendars.map((c) => check(c.name, !today.skip.includes(c.id), (on) => { today.skip = on ? today.skip.filter((x) => x !== c.id) : [...today.skip, c.id]; }))] : [say('Home Assistant has no calendars yet.')]),
        say('To add yours, open Settings, then Devices & services in Home Assistant, and add Google Calendar, or Remote Calendar with an iCal link.')]),
      h('div', { class: 'row' }, btn('Show it on the deck', async () => { await saveNow(); api.house('morning'); }, '', 'sunrise'))),
    section('Front door', ...(!linked || !home.cameras.length ? [say('Connect Home Assistant under Home. Its cameras show up here.')] : [
      check('Show the camera when someone rings', door.on, (v) => { door.on = v; }, true),
      field('Camera', select(of(home.cameras, 'None'), door.camera, (v) => { door.camera = v; })),
      ...(!door.on ? [] : [field('Doorbell', select(of(home.bells, 'None'), door.ring, (v) => { door.ring = v; })), field('Also when this sees someone', select(of(home.people, 'Off'), door.person, (v) => { door.person = v; })), check('Ring on the deck too', door.sound, (v) => { door.sound = v; })]),
      h('div', { class: 'row' }, btn('Try it on the deck', async () => { await saveNow(); const r = await api.house('ring'); note(r?.error || 'It is on the deck now.', !r?.error); }, 'main', 'play')), h('p', { class: 'msg', id: 'note' }),
      say('Video is smooth when Home Assistant can stream the camera. Otherwise you see about two pictures a second.')])),
    linked && home.cameras.length ? section('Camera wall', say('Hold the camera tile on Home, or tap All cameras while watching one.'),
      ...home.cameras.map((c) => check(c.name, !config.cameras.skip.includes(c.id), (on) => { config.cameras.skip = on ? config.cameras.skip.filter((x) => x !== c.id) : [...config.cameras.skip, c.id]; }))) : null,
  ];
}
function flightSettings() {
  const m = config.mood, all = Object.entries(status.entities).filter(([id]) => id.startsWith('light.')).map(([id, e]) => [id, e.name]).sort((a, b) => a[1].localeCompare(b[1]));
  const box = { get members() { return m.lights; }, set members(v) { m.lights = v; } };
  return [
    section('Map', field('SimBrief name or Pilot ID', input(config.flight.simbrief, (v) => { config.flight.simbrief = v.trim(); }, { placeholder: 'Your SimBrief username', autocomplete: 'off' })),
      say('When a flight starts, the deck gets your latest plan from SimBrief and draws it on the Map page. It sends only this name. Without SimBrief you can pick a destination on the map.')),
    section('Room lights', check('Let my lights follow the flight', m.on, (on) => { m.on = on; if (on && !m.lights.length) m.lights = [...new Set(config.pages.map((p) => p.fader).filter((f) => f.type === 'light').map((f) => f.entity))]; }, true),
      say('They dim at dusk, glow amber in the cruise and go back to how they were when you close the sim. A light you switch or change yourself during a flight is left alone.'),
      ...(!m.on ? [] : !all.length ? [say('Connect Home Assistant in Settings, under Home, to pick your lights.')] : [
        slider('Brightest', m, 'level', 10, 100, '%'), check('Pulse the lights when I land', m.flash, (on) => { m.flash = on; }), say('Three slow pulses, about one a second.'),
        lightList(box, all, 'Pick at least one light.'),
        h('div', { class: 'row' }, btn('Try it now', async () => { await saveNow(); note('Day, sunset, night, cruise, then a landing. About 20 seconds.', true); const r = await api.flight('demo'); note(r?.error || 'Done. Your lights are back to how they were.', !r?.error); }, 'main', 'play')), h('p', { class: 'msg', id: 'note' })])),
  ];
}
function discordSettings() {
  const d = status.discord, id = h('input', { value: config.discord.id, placeholder: '18 or 19 digits', inputMode: 'numeric' });
  const step = (n, text, button) => h('div', { class: 'todo' }, h('b', {}, String(n)), h('div', {}, text, button || ''));
  return [
    section('Connect Discord', say('Discord only lets you control your own account through an application you create yourself. It is free, takes about two minutes, and is needed once.'),
      step(1, 'Open Discord\'s developer page, sign in, click New Application and give it any name.', h('div', { class: 'row' }, btn('Open the page', () => api.discord('portal'), '', 'globe'))),
      step(2, 'Open OAuth2 in the menu there. Turn on Public Client, add the redirect http://localhost, and save.'),
      step(3, 'Copy the Client ID from that same page and paste it here.', h('div', { class: 'join' }, id, btn('Use this ID', async () => { await saveNow(); const r = await api.discord('id', id.value); if (r.error) discordNote(r.error, 'bad'); else config.discord.id = id.value.trim(); }))),
      step(4, 'Sign in. Discord asks whether the application may control it. Choose Authorize.', h('div', { class: 'row' }, btn('Sign in', async () => { discordNote('Look at the Discord window to approve it…', ''); const r = await api.discord('login'); if (r.error) discordNote(r.error, 'bad'); }, 'main'), config.discord.id ? btn('Disconnect', () => api.discord('forget')) : null)),
      h('p', { id: 'discord', class: `msg ${d.status === 'ready' ? 'good' : d.status === 'error' ? 'bad' : ''}` }, discordLine())),
    section('Messages', check('Show Discord notifications on the deck', config.discord.notes, async (on) => {
      config.discord.notes = false;
      if (!on) { api.discord('notes', false); return; }
      await saveNow(); noteNote('Look at the Discord window to approve it…', '');
      const r = await api.discord('notes', true); config.discord.notes = !r.error; draw(); noteNote(r.error || 'On. The next notification slides in at the top of the deck.', r.error ? 'bad' : 'good');
    }), config.discord.notes ? check('Show what the message says', config.discord.words, (on) => { config.discord.words = on; }) : null,
      config.discord.notes && d.status === 'ready' && !d.notes ? say('Discord is connected, but it did not allow notifications for this application.', 'bad') : null,
      say('It shows what Discord would notify you about, and nothing is saved. Discord asks you once more before it allows this, and it may refuse for applications you made yourself. Everything else keeps working if it does.'), h('p', { class: 'msg', id: 'notes' })),
    say('The deck talks to the Discord app on this PC. It can see who is in your voice channel. It sees messages only if you turn on notifications here. Your sign-in is stored encrypted for your Windows account.'),
  ];
}
function noteNote(text, cls) { const n = $('#notes'); if (n) { n.textContent = text; n.className = `msg ${cls}`; } }
const discordLine = () => ({ ready: 'Connected.', off: 'Not set up yet.', connecting: 'Connecting…' })[status.discord.status] || status.discord.message;
function discordNote(text, cls) { const n = $('#discord'); if (n) { n.textContent = text; n.className = `msg ${cls}`; } }
function appSettings() {
  return [
    section('Updates', say(`This is version ${info.version}.`), check('Install updates automatically', config.update.auto, (v) => { config.update.auto = v; }), h('div', { class: 'row', id: 'update' }, ...updateRow(status.update)),
      field('GitHub repository', input(config.update.repo, (v) => { config.update.repo = v.trim(); }, { placeholder: 'owner/name' }))),
    section('Display', field('Show the deck on', select([['', 'Portrait touch screen (automatic)'], ...info.displays.map((d) => [d.id, d.label])], config.display ?? '', (v) => { config.display = v ? Number(v) : null; })),
      check('Keep the deck above other windows', config.onTop, (v) => { config.onTop = v; }), check('Keep the mouse off the deck screen', config.keepMouseOut, (v) => { config.keepMouseOut = v; }), say('The mouse stops at the edge of the touch screen. Touch still works. It needs the deck on a screen of its own.'), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: info.startup, onchange: (e) => { info.startup = e.target.checked; api.setStartup(info.startup); } }), 'Start with Windows')),
    section('Claude', check('Let Claude connect to this deck', config.link, (v) => { config.link = v; }),
      say('Needs the Side Panel Deck extension in the Claude desktop app. Claude can then see the deck, read its log, change buttons, and press media, light, flight and app buttons. It works only on this PC and never shares your Home Assistant token.')),
  ];
}
function updateRow(u) {
  return [u.status === 'ready' ? btn('Restart and update', () => api.update('install'), 'main') : u.status === 'manual' ? btn('Open download page', () => api.updatePage(), 'main') : btn('Check now', async () => { await saveNow(); api.update('check'); }),
    say(u.message || '', u.status === 'error' ? 'bad' : ['ready', 'current'].includes(u.status) ? 'good' : '')];
}
function haNote(text, cls) { const n = $('#ha'); if (n) { n.textContent = text; n.className = `msg ${cls}`; } }
function haState() {
  const s = status.ha;
  haNote(s.status === 'connected' ? `Connected, ${Object.keys(status.entities).length} devices and scenes.` : s.status === 'connecting' ? 'Connecting…' : s.message || 'Not connected yet.', s.status === 'connected' ? 'good' : ['error', 'denied'].includes(s.status) ? 'bad' : '');
}

/* ---- Backups ---- */

const WHY = { auto: 'Saved by itself', manual: 'Saved by you', 'before-update': 'Before an update', 'before-restore': 'Before a restore', 'before-import': 'Before opening a file' };
function backupsPanel() {
  const list = h('div', { class: 'list tall' }, say('Reading…'));
  const fill = (rows) => list.replaceChildren(...(rows.length ? rows.map((b) => h('div', { class: 'back' }, h('div', {}, new Date(b.at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), h('small', {}, WHY[b.why] || b.why)),
    btn('Restore', async () => { await saveNow(); try { take(await api.restore(b.name)); toast('Backup restored', true); api.backups().then(fill); } catch { toast('That backup could not be read'); } }))) : [say('No backups yet. One is made by itself every 12 hours when you change something.')]));
  api.backups().then(fill);
  return [
    h('h1', {}, 'Backups'), say('The last 20 copies of your pages, buttons and settings. Restoring one keeps your Home Assistant connection.'),
    h('div', { class: 'row' }, btn('Back up now', async () => { await saveNow(); fill(await api.backups(true)); }, 'main', 'archive')), list,
    section('Files', say('Save your layout as a file to keep it somewhere safe or use it on another PC. It holds everything on your buttons, including any text they type.'),
      h('div', { class: 'row' }, btn('Save layout as a file', async () => { await saveNow(); const f = await api.exportLayout(); if (f) toast(`Saved to ${f}`); }, '', 'download'),
        btn('Open a layout or page file', async () => {
          await saveNow();
          const r = await api.importLayout();
          if (r?.error) toast(r.error);
          if (r?.config) { take(r.config); toast('Layout opened', true); }
          if (r?.page) { r.page.id = newId(); config.pages.push(r.page); pageId = r.page.id; changed(true); toast(`${r.page.name} added`, true); }
        }, '', 'upload'))),
  ];
}
