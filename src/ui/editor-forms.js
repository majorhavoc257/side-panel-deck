// The forms the editor is made of: one for each thing a button can do or show, and the icon picker.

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
    case 'chase': {
      const views = status.chase?.views || [], rows = [...CHASE.map(([v, n]) => [v, n, '']), ...views.map((v) => [`view:${v.id}`, v.name, ['Cockpit', 'Outside', 'World'][v.mode]])];
      if (a.act === 'view' && !views.some((v) => v.id === a.view)) rows.push([`view:${a.view}`, a.name, 'Not in this aircraft']);
      return [picker(rows, a.act === 'view' ? `view:${a.view}` : a.act, ([id, name]) => {
        const v = views.find((x) => `view:${x.id}` === id), c = CHASE.find(([x]) => x === id);
        for (const x of ['view', 'name', 'mode']) delete a[x];
        if (c || v) { suggest(k, name, v ? 'video' : c[2]); change(v ? { act: 'view', view: v.id, name: v.name, mode: v.mode } : { act: id }); }
      }, 'Search cameras'), views.length ? null : say('Your own views show up here while the sim and ChasePlane are running.')];
    }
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
    case 'plugin': return pluginForm(a, k);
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

/* ---- Name, icon and picture ---- */

function buildFace(k) {
  const { p, about } = k.action?.type === 'plugin' ? pluginOf(k.action) : {}, picture = k.image?.startsWith('data:image/') ? k.image : p?.own ? null : about?.states[0]?.image || about?.icon;
  return h('div', { class: 'face' }, picture ? h('img', { src: picture, alt: '' }) : icon(k.icon));
}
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
