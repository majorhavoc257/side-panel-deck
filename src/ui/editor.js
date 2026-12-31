// The editor: the steps along the top, a live preview with handles on top, and undo.
const $ = (s, r = document) => r.querySelector(s);
const panel = $('#panel'), spotsBox = $('#spots');
let config, status, info, pageId, slot = 0, view = 'page'; // view: a step (page, new, button, does, look) or settings
let apps = null, sensors = null, programs = null; // read from the PC when needed
const page = () => config.pages.find((p) => p.id === pageId);
const newId = () => `p${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/* ---- Saving and undo ---- */

const past = { list: [], at: -1, when: 0 };
let timer;
const saveNow = () => { clearTimeout(timer); timer = null; return api.save(config); };
function remember() {
  const text = JSON.stringify(config);
  if (text === past.list[past.at]?.text) return;
  const joined = Date.now() - past.when < 700 && past.at > 0 && past.at === past.list.length - 1; // typing and dragging count as one step
  past.list.length = past.at + 1;
  if (joined) past.list.pop();
  past.list.push({ text, pageId, slot });
  if (past.list.length > 80) past.list.shift();
  past.at = past.list.length - 1; past.when = Date.now();
}
// A copied plugin button becomes one of its own: it starts with the same settings and keeps them separately from then on.
function ownButtons() {
  const seen = new Set();
  const each = (a) => {
    for (const s of a?.type === 'multi' ? a.steps : []) each(s);
    if (a?.type !== 'plugin') return;
    if (a.id && seen.has(a.id)) { a.from = a.id; delete a.id; }
    a.id ||= `b${[...crypto.getRandomValues(new Uint8Array(6))].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
    seen.add(a.id);
  };
  for (const p of config.pages) for (const k of Object.values(p.keys)) { each(k.action); each(k.hold); }
}
// Call after every edit. all: draw the form again too.
function changed(all = false) {
  ownButtons();
  hideToast(); // its Undo was for the edit before
  remember();
  clearTimeout(timer); timer = setTimeout(saveNow, 250);
  sendConfig(); drawBar();
  if (all) return draw();
  drawSpots(); drawFlow();
  if (view === 'look' && key()) $('.who .face')?.replaceWith(buildFace(key()));
}
function step(by) {
  const to = past.list[past.at + by];
  if (!to) return;
  past.at += by; past.when = 0;
  const keep = config.ha.url;
  config = JSON.parse(to.text); config.ha.url = keep;
  pageId = to.pageId; slot = to.slot;
  clearTimeout(timer); timer = setTimeout(saveNow, 100);
  sendConfig(); draw(); showPage(); hideToast();
}
// Another layout came from outside: a backup, a file or Claude.
function take(c) { clearTimeout(timer); config = c; past.when = 0; remember(); if (!page()) pageId = c.pages[0].id; sendConfig(); draw(); showPage(); }

let toastTimer;
function toast(text, undoable = false) {
  $('#toast span').textContent = text; $('#toast button').hidden = !undoable;
  $('#toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 6000);
}
const hideToast = () => $('#toast').classList.remove('show');
$('#toast button').onclick = () => step(-1);

/* ---- The live preview ---- */

const screenFrame = $('#screen');
let ready = false, spots = [], tabSpots = [], scale = 1;
const post = (what, data) => { if (ready) screenFrame.contentWindow.postMessage({ what, data: structuredClone(data) }, '*'); };
const sendConfig = () => post('onConfig', config);
addEventListener('message', (e) => {
  if (e.source !== screenFrame.contentWindow) return;
  if (e.data.what === 'ready') { ready = true; startPreview(); }
  if (e.data.what === 'spots') { spots = e.data.spots; tabSpots = e.data.tabs; drawSpots(); }
});
function startPreview() { if (!ready || !config) return; post('load', { ...info, config, status: { ...status, page: pageId } }); setTimeout(() => post('onPage', pageId), 60); }
function fit() {
  const size = info?.size || { width: 720, height: 1920 }, box = $('#table').getBoundingClientRect();
  scale = Math.min((box.width - 48) / size.width, (box.height - 74) / size.height);
  Object.assign(screenFrame.style, { width: `${size.width}px`, height: `${size.height}px`, transform: `scale(${scale})` });
  Object.assign($('#device').style, { width: `${size.width * scale}px`, height: `${size.height * scale}px` });
  drawSpots();
}
addEventListener('resize', fit);

/* ---- Handles on top of the preview ---- */

let drag = null; // { from: slot } or { make } while something is being dragged
function drawSpots() {
  if (!config || !page()) return;
  const p = page(), live = READY_MADE[p.header] ? [] : spots;
  const kids = live.map((s) => {
    const k = p.keys[s.slot], on = EDITING.includes(view) && s.slot === slot;
    const el = h('div', { class: `spot${on ? ' on' : ''}${k ? '' : ' free'}`, draggable: !!k, style: `left:${s.x * scale}px;top:${s.y * scale}px;width:${s.w * scale}px;height:${s.h * scale}px`, title: k ? k.label || '' : 'Empty slot' });
    el.dataset.slot = s.slot;
    if (on && k) el.append(h('u', { title: 'Drag to resize', onpointerdown: (e) => startResize(e, s) }));
    return el;
  });
  const tabs = tabSpots.map((t) => h('div', { class: 'spot tab', title: 'Open this page', style: `left:${t.x * scale}px;top:${t.y * scale}px;width:${t.w * scale}px;height:${t.h * scale}px`, onclick: (e) => { e.stopPropagation(); openPage(t.id); } }));
  spotsBox.replaceChildren(...kids, ...tabs);
}
const EDITING = ['does', 'look'];
const spotAt = (e) => { const el = e.target.closest?.('.spot:not(.tab)'); return el ? Number(el.dataset.slot) : null; };
spotsBox.onclick = (e) => { const n = spotAt(e); if (n !== null) pick(n); };
spotsBox.ondragstart = (e) => {
  const n = spotAt(e);
  if (n === null || resizing) return e.preventDefault();
  drag = { from: n }; e.dataTransfer.setData('text/plain', 'button'); e.dataTransfer.effectAllowed = 'copyMove'; document.body.classList.add('dragging');
};
function endDrag() { drag = null; document.body.classList.remove('dragging'); over(null); }
addEventListener('dragend', endDrag);
const over = (el) => { for (const x of document.querySelectorAll('.over')) if (x !== el) x.classList.remove('over'); el?.classList.add('over'); };
spotsBox.ondragover = (e) => { if (!drag) return; const el = e.target.closest?.('.spot:not(.tab)'); over(el); if (el) { e.preventDefault(); e.dataTransfer.dropEffect = drag.make || e.ctrlKey ? 'copy' : 'move'; } };
spotsBox.ondragleave = () => over(null);
spotsBox.ondrop = (e) => {
  e.preventDefault();
  const n = spotAt(e), d = drag, { keys } = page();
  endDrag(); // a redraw removes the dragged element, and then no dragend arrives
  if (n === null || !d) return;
  if (d.make) return drop(d, n);
  if (d.from === n) return;
  const k = keys[d.from], other = keys[n];
  if (e.ctrlKey) keys[n] = structuredClone(k);
  else { keys[n] = k; if (other) keys[d.from] = other; else delete keys[d.from]; }
  slot = n; if (view !== 'button') { view = 'does'; choosing = false; } changed(true);
};
// Puts a chosen thing in a slot. A button that was there keeps its place, size, color and any name typed by hand.
async function drop(d, n) {
  const k = d.make(), target = page(), old = target.keys[n];
  if (old) { for (const x of ['w', 'h', 'color']) if (old[x]) k[x] = old[x]; if (old.label && !old.auto && !old.show && !k.show) { k.label = old.label; delete k.auto; } }
  target.keys[n] = k; slot = n; choosing = false; kind = null; words = ''; view = asks(k) ? 'does' : 'look'; panel.scrollTop = 0; changed(true);
  if (old) toast('Button changed', true);
  if (d.app) { const image = await api.appIcon(d.app); if (image) { k.image = image; past.when = Date.now(); changed(true); } }
}
let resizing = false;
function startResize(e, s) {
  e.preventDefault(); e.stopPropagation(); resizing = true;
  const p = page(), k = p.keys[s.slot], now = layoutOf(p).find((x) => x.slot === s.slot), cell = [s.w / now.w * scale, s.h / now.h * scale], from = [e.clientX, e.clientY];
  const move = (m) => {
    const w = Math.max(1, Math.min(p.columns - now.col, Math.round(now.w + (m.clientX - from[0]) / cell[0]))), tall = Math.max(1, Math.min(p.rows - now.row, Math.round(now.h + (m.clientY - from[1]) / cell[1])));
    if ((k.w || 1) === w && (k.h || 1) === tall) return;
    if (w > 1) k.w = w; else delete k.w;
    if (tall > 1) k.h = tall; else delete k.h;
    changed();
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); resizing = false; draw(); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
function pick(n) { slot = n; folded.clear(); choosing = false; kind = null; words = ''; if (!(view === 'look' && page().keys[n])) view = 'does'; panel.scrollTop = 0; draw(); }

/* ---- Copy, paste, clear ---- */

let clip = null;
const free = (p, from = 0) => { const open = layoutOf(p).filter((s) => !p.keys[s.slot]).map((s) => s.slot); return open.find((s) => s >= from) ?? open[0]; };
function copy() { const k = page().keys[slot]; if (k) { clip = structuredClone(k); toast(`${k.label || 'Button'} copied`); } }
function paste() { if (!clip || READY_MADE[page().header]) return; page().keys[slot] = structuredClone(clip); view = 'look'; changed(true); }
function duplicate() {
  const p = page(), k = p.keys[slot], n = free(p, slot);
  if (!k) return;
  if (n === undefined) return toast('This page is full. Add a row first.');
  p.keys[n] = structuredClone(k); slot = n; changed(true);
}
function clearSlot() { const k = page().keys[slot]; if (!k) return; delete page().keys[slot]; view = 'button'; changed(true); toast(`${k.label || 'Button'} removed`, true); }
function moveToPage(id) {
  const at = drag?.from ?? slot, to = config.pages.find((p) => p.id === id), from = page(), k = from.keys[at], n = to && free(to);
  if (!k || !to || to === from || READY_MADE[to.header]) return;
  if (n === undefined) return toast(`${to.name} is full. Add a row there first.`);
  to.keys[n] = k; delete from.keys[at]; endDrag(); pageId = id; slot = n; view = 'look'; changed(true); showPage(); toast(`Moved to ${to.name}`, true);
}
function deletePage(id) {
  const i = config.pages.findIndex((p) => p.id === id), [gone] = config.pages.splice(i, 1);
  pageId = config.pages[Math.max(0, i - 1)].id; slot = 0; view = 'page'; changed(true); showPage(); toast(`${gone.name} deleted`, true);
}

const menu = $('#menu');
function openMenu(x, y, items) {
  menu.replaceChildren(...items.filter(Boolean).map(([name, run, keys, off]) => h('button', { type: 'button', role: 'menuitem', disabled: !!off, onclick: () => { menu.hidden = true; run(); } }, name, keys ? h('small', {}, keys) : null)));
  menu.hidden = false;
  menu.style.left = `${Math.min(x, innerWidth - menu.offsetWidth - 8)}px`; menu.style.top = `${Math.min(y, innerHeight - menu.offsetHeight - 8)}px`;
  menu.firstChild.focus();
}
addEventListener('pointerdown', (e) => { if (!menu.contains(e.target)) menu.hidden = true; });
spotsBox.oncontextmenu = (e) => {
  const n = spotAt(e); if (n === null) return;
  e.preventDefault(); pick(n);
  const k = page().keys[n];
  openMenu(e.clientX, e.clientY, [['Copy', copy, 'Ctrl+C', !k], ['Paste', paste, 'Ctrl+V', !clip], ['Duplicate', duplicate, 'Ctrl+D', !k], ['Remove', clearSlot, 'Delete', !k],
    ...(k ? config.pages.filter((p) => p.id !== pageId && !READY_MADE[p.header]).slice(0, 10).map((p) => [`Move to ${p.name}`, () => { drag = null; moveToPage(p.id); }]) : [])]);
};

addEventListener('keydown', (e) => {
  const typing = e.target.matches?.('input, textarea, select'), ctrl = e.ctrlKey || e.metaKey, code = e.key.toLowerCase();
  if (e.key === 'Escape') { if (!menu.hidden) menu.hidden = true; else if (EDITING.includes(view)) go('button'); return; }
  if (ctrl && code === 'f') { const box = $('#names input') || $('#seek') || $('#panel input[type=search]'); if (box) { e.preventDefault(); box.focus(); box.select(); } return; }
  if (!config || (typing && !(e.target.type === 'checkbox' || e.target.type === 'range'))) return;
  if (ctrl && (code === 'y' || (code === 'z' && e.shiftKey))) { e.preventDefault(); return step(1); }
  if (ctrl && code === 'z') { e.preventDefault(); return step(-1); }
  if (!(EDITING.includes(view) || view === 'button') || READY_MADE[page().header]) return;
  const run = !EDITING.includes(view) ? null : ctrl ? { c: copy, x: () => { copy(); clearSlot(); }, v: paste, d: duplicate }[code] : { delete: clearSlot, backspace: clearSlot }[code];
  if (run) { e.preventDefault(); return run(); }
  const by = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[code];
  if (!by || ctrl || typing || !menu.hidden) return;
  const all = layoutOf(page()), at = all.find((s) => s.slot === slot) || all[0], col = by[0] > 0 ? at.col + at.w : at.col + by[0], row = by[1] > 0 ? at.row + at.h : at.row + by[1];
  const to = all.find((s) => col >= s.col && col < s.col + s.w && row >= s.row && row < s.row + s.h);
  if (to) { e.preventDefault(); pick(to.slot); }
});

/* ---- Moving between the steps ---- */

const showPage = () => post('onPage', pageId);
function openPage(id) { if (id === '~back') return go('page'); if (!config.pages.some((p) => p.id === id)) return; pageId = id; slot = layoutOf(page())[0]?.slot ?? 0; view = 'button'; folded.clear(); panel.scrollTop = 0; draw(); showPage(); }
function go(to) { view = to; choosing = false; kind = null; words = ''; panel.scrollTop = 0; draw(); }

const STEPS = { page: pageStep, new: newPageStep, button: buttonStep, does: doesStep, look: lookStep, settings: settingsPanel };
function drawBar() {
  const mode = (name, ic, on, run) => h('button', { type: 'button', 'aria-pressed': on, onclick: run }, icon(ic), name);
  $('#modes').replaceChildren(mode('Pages and buttons', 'layout-grid', view !== 'settings', () => { if (view === 'settings') go('page'); }), mode('Settings', 'settings', view === 'settings', () => openSettings(settingsTab)));
  $('#history').replaceChildren(h('small', {}, 'Changes save by themselves'), iconButton('undo-2', 'Undo (Ctrl+Z)', () => step(-1), { disabled: past.at < 1 }), iconButton('redo-2', 'Redo (Ctrl+Y)', () => step(1), { disabled: past.at >= past.list.length - 1 }));
}
// The strip that shows where you are: each step, what was chosen there, and a way back to it.
function drawFlow() {
  const p = page(), k = p.keys[slot], order = ['page', 'button', 'does', 'look'], at = Math.max(0, order.indexOf(view)), on = at > 1, made = READY_MADE[p.header];
  const node = (i, name, value, ic, off) => h('button', { type: 'button', class: `node${i === at ? ' on' : ''}${i < at ? ' done' : ''}`, disabled: off, 'aria-current': i === at ? 'step' : null, onclick: () => go(order[i]) }, icon(ic), h('span', {}, h('small', {}, name), h('b', {}, value)));
  $('#flow').replaceChildren(node(0, 'Page', view === 'new' ? 'New page' : p.name, view === 'new' ? 'plus' : p.icon, false), node(1, 'Button', made ? 'Fills itself' : on ? (k ? k.label || tells(k)[0] : 'Empty slot') : 'Pick one', on && k ? k.icon : 'layout-grid', view === 'new'),
    node(2, 'What it does', on && k ? tells(k)[2] || tells(k)[0] : 'Pick one', on && k ? tells(k)[1] : 'wand-sparkles', !on), node(3, 'How it looks', on && k ? 'Name, icon, size' : 'Name, icon, size', 'palette', !on || !k));
}
function draw() {
  if (!page()) { pageId = config.pages[0].id; showPage(); }
  if (EDITING.includes(view) && READY_MADE[page().header]) view = 'button';
  if (view === 'look' && !key()) view = 'does';
  const set = view === 'settings';
  document.body.dataset.view = set ? 'settings' : 'flow';
  $('#flow').hidden = set; $('#names').hidden = !set;
  drawBar(); drawSpots(); if (set) drawSettingsList(); else drawFlow();
  $('#hint').textContent = set || READY_MADE[page().header] ? '' : EDITING.includes(view) ? (key() ? 'Pull the blue corner to make it bigger.' : '') : view === 'button' ? 'Click a button here.' : '';
  const top = panel.scrollTop;
  panel.replaceChildren(...STEPS[view]().filter(Boolean));
  panel.scrollTop = top;
  haState();
  $('#wash').style.backgroundImage = status.media?.art ? `url("${status.media.art}")` : '';
}
panel.onsubmit = (e) => e.preventDefault();

/* ---- News from the app ---- */

const readSensors = () => api.sensors().then((s) => { sensors = s; if (view === 'settings' || page()?.keys[slot]?.show?.type === 'sensor') draw(); });
api.onStatus((patch) => {
  if (!status) return;
  const was = status.discord.status, wasSpotify = JSON.stringify(status.spotify);
  applyStatus(status, patch); post('onStatus', patch);
  if (patch.plugins && (view === 'settings' ? ['plugins', 'look'].includes(settingsTab) : !document.activeElement?.closest?.('.form'))) draw();
  if (patch.update && view === 'settings') $('#update')?.replaceChildren(...updateRow(patch.update));
  if (patch.discord && patch.discord.status !== was) { servers = null; if (view === 'settings' && settingsTab === 'discord') draw(); }
  if (patch.spotify && JSON.stringify(patch.spotify) !== wasSpotify && view === 'settings' && settingsTab === 'spotify') draw();
  if (patch.tablet && view === 'settings' && settingsTab === 'tablet') draw();
  if (patch.ha) { home = null; haState(); if (patch.ha.status === 'connected') readSensors(); }
  if (patch.media !== undefined) $('#wash').style.backgroundImage = status.media?.art ? `url("${status.media.art}")` : '';
});
// Claude or the deck changed the layout: show it, or this window would save the old one over it.
api.onChanged(take);
api.onSelect((s) => {
  if (config.pages.some((p) => p.id === s.page)) pageId = s.page;
  if (s.settings) openSettings(s.settings); else if (s.slot !== null && s.slot !== undefined) pick(s.slot); else go('button');
  showPage();
});
api.load().then((s) => {
  info = s; ({ config, status } = s);
  takeThemes(status.plugins || []);
  pageId = config.pages.some((p) => p.id === status.page) ? status.page : config.pages[0].id;
  slot = layoutOf(page())[0]?.slot ?? 0;
  remember(); fit(); startPreview(); draw();
  api.apps().then((l) => { apps = l; if (view === 'does') draw(); }, () => { apps = []; });
  readSensors();
});
