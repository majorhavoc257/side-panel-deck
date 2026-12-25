// The editor: pages, the shelf of things to add, a live preview with handles on top, and undo.
const $ = (s, r = document) => r.querySelector(s);
const panel = $('#panel'), spotsBox = $('#spots');
let config, status, info, pageId, slot = 0, view = 'button';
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
// Call after every edit. all: draw the form again too.
function changed(all = false) {
  hideToast(); // its Undo was for the edit before
  remember();
  clearTimeout(timer); timer = setTimeout(saveNow, 250);
  sendConfig(); drawBar();
  if (all) draw(); else { drawSpots(); if (view === 'button') $('.who .face')?.replaceWith(buildFace(page().keys[slot] || { icon: 'plus' })); }
}
function step(by) {
  const to = past.list[past.at + by];
  if (!to) return;
  past.at += by; past.when = 0;
  const keep = config.ha.url;
  config = JSON.parse(to.text); config.ha.url = keep;
  pageId = to.pageId; slot = to.slot;
  clearTimeout(timer); timer = setTimeout(saveNow, 100);
  sendConfig(); draw(); hideToast();
}
// Another layout came from outside: a backup, a file or Claude.
function take(c) { clearTimeout(timer); config = c; past.when = 0; remember(); if (!page()) pageId = c.pages[0].id; sendConfig(); draw(); }

let toastTimer;
function toast(text, undoable = false) {
  $('#toast span').textContent = text; $('#toast button').hidden = !undoable;
  $('#toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 6000);
}
const hideToast = () => $('#toast').classList.remove('show');
$('#toast button').onclick = () => step(-1);

/* ---- The live preview ---- */

const screenFrame = $('#screen');
let ready = false, spots = [], scale = 1;
const post = (what, data) => { if (ready) screenFrame.contentWindow.postMessage({ what, data: structuredClone(data) }, '*'); };
const sendConfig = () => post('onConfig', config);
addEventListener('message', (e) => {
  if (e.source !== screenFrame.contentWindow) return;
  if (e.data.what === 'ready') { ready = true; startPreview(); }
  if (e.data.what === 'spots') { spots = e.data.spots; drawSpots(); }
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
    const k = p.keys[s.slot], on = view === 'button' && s.slot === slot;
    const el = h('div', { class: `spot${on ? ' on' : ''}${k ? '' : ' free'}`, draggable: !!k, style: `left:${s.x * scale}px;top:${s.y * scale}px;width:${s.w * scale}px;height:${s.h * scale}px`, title: k ? k.label || '' : 'Empty slot' });
    el.dataset.slot = s.slot;
    if (on && k) el.append(h('u', { title: 'Drag to resize', onpointerdown: (e) => startResize(e, s) }));
    return el;
  });
  spotsBox.replaceChildren(...kids);
}
const spotAt = (e) => { const el = e.target.closest?.('.spot'); return el ? Number(el.dataset.slot) : null; };
spotsBox.onclick = (e) => { const n = spotAt(e); if (n !== null) pick(n); };
spotsBox.ondragstart = (e) => {
  const n = spotAt(e);
  if (n === null || resizing) return e.preventDefault();
  drag = { from: n }; e.dataTransfer.setData('text/plain', 'button'); e.dataTransfer.effectAllowed = 'copyMove'; document.body.classList.add('dragging');
};
function endDrag() { drag = null; document.body.classList.remove('dragging'); over(null); }
addEventListener('dragend', endDrag);
const over = (el) => { for (const x of document.querySelectorAll('.over')) if (x !== el) x.classList.remove('over'); el?.classList.add('over'); };
spotsBox.ondragover = (e) => { if (!drag) return; const el = e.target.closest?.('.spot'); over(el); if (el) { e.preventDefault(); e.dataTransfer.dropEffect = drag.make || e.ctrlKey ? 'copy' : 'move'; } };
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
  slot = n; view = 'button'; changed(true);
};
// Puts something from the shelf in a slot.
async function drop(d, n) {
  const k = d.make(), target = page(), before = target.keys[n];
  target.keys[n] = k; slot = n; view = 'button'; changed(true);
  if (before) toast('Button replaced', true);
  if (d.app) { const image = await api.appIcon(d.app); if (image && k.auto) { k.image = image; past.when = Date.now(); changed(true); } }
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
function pick(n) { slot = n; view = 'button'; panel.scrollTop = 0; draw(); }

/* ---- Copy, paste, clear ---- */

let clip = null;
const free = (p, from = 0) => { const open = layoutOf(p).filter((s) => !p.keys[s.slot]).map((s) => s.slot); return open.find((s) => s >= from) ?? open[0]; };
function copy() { const k = page().keys[slot]; if (k) { clip = structuredClone(k); toast(`${k.label || 'Button'} copied`); } }
function paste() { if (!clip || READY_MADE[page().header]) return; page().keys[slot] = structuredClone(clip); view = 'button'; changed(true); }
function duplicate() {
  const p = page(), k = p.keys[slot], n = free(p, slot);
  if (!k) return;
  if (n === undefined) return toast('This page is full. Add a row first.');
  p.keys[n] = structuredClone(k); slot = n; changed(true);
}
function clearSlot() { const k = page().keys[slot]; if (!k) return; delete page().keys[slot]; changed(true); toast(`${k.label || 'Button'} cleared`, true); }
function moveToPage(id) {
  const at = drag?.from ?? slot, to = config.pages.find((p) => p.id === id), from = page(), k = from.keys[at], n = to && free(to);
  if (!k || !to || to === from || READY_MADE[to.header]) return;
  if (n === undefined) return toast(`${to.name} is full. Add a row there first.`);
  to.keys[n] = k; delete from.keys[at]; endDrag(); pageId = id; slot = n; view = 'button'; openPage(); changed(true); toast(`Moved to ${to.name}`, true);
}
function deletePage(id) {
  const i = config.pages.findIndex((p) => p.id === id), [gone] = config.pages.splice(i, 1);
  pageId = config.pages[Math.max(0, i - 1)].id; slot = 0; changed(true); openPage(); toast(`${gone.name} deleted`, true);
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
  openMenu(e.clientX, e.clientY, [['Copy', copy, 'Ctrl+C', !k], ['Paste', paste, 'Ctrl+V', !clip], ['Duplicate', duplicate, 'Ctrl+D', !k], ['Clear', clearSlot, 'Delete', !k],
    ...(k ? config.pages.filter((p) => p.id !== pageId && !READY_MADE[p.header]).slice(0, 10).map((p) => [`Move to ${p.name}`, () => { drag = null; moveToPage(p.id); }]) : [])]);
};

addEventListener('keydown', (e) => {
  const typing = e.target.matches?.('input, textarea, select'), ctrl = e.ctrlKey || e.metaKey, code = e.key.toLowerCase();
  if (e.key === 'Escape') { menu.hidden = true; if (e.target === $('#find')) { e.target.value = ''; drawShelf(); } return; }
  if (ctrl && code === 'f') { e.preventDefault(); $('#find').focus(); $('#find').select(); return; }
  if (!config || (typing && !(e.target.type === 'checkbox' || e.target.type === 'range'))) return;
  if (ctrl && (code === 'y' || (code === 'z' && e.shiftKey))) { e.preventDefault(); return step(1); }
  if (ctrl && code === 'z') { e.preventDefault(); return step(-1); }
  if (view !== 'button') return;
  const run = ctrl ? { c: copy, x: () => { copy(); clearSlot(); }, v: paste, d: duplicate }[code] : { delete: clearSlot, backspace: clearSlot }[code];
  if (run) { e.preventDefault(); return run(); }
  const by = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[code];
  if (!by || ctrl || typing || !menu.hidden) return;
  const all = layoutOf(page()), at = all.find((s) => s.slot === slot) || all[0], col = by[0] > 0 ? at.col + at.w : at.col + by[0], row = by[1] > 0 ? at.row + at.h : at.row + by[1];
  const to = all.find((s) => col >= s.col && col < s.col + s.w && row >= s.row && row < s.row + s.h);
  if (to) { e.preventDefault(); pick(to.slot); }
});

/* ---- Pages ---- */

function openPage() { post('onPage', pageId); }
let pageDrag = null;
function drawPages() {
  $('#pages').replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'Pages'), iconButton('plus', 'Add a page', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    openMenu(r.left, r.bottom + 4, PAGE_KINDS.filter(([, , make]) => !(READY_MADE[make().header] && config.pages.some((p) => p.header === make().header))).map(([name, , make]) => [name, () => {
      const p = { id: newId(), fader: { type: 'volume' }, ...make() };
      config.pages.push(p); pageId = p.id; slot = 0; view = 'page'; changed(true); openPage();
    }]));
  })), ...config.pages.map((p, i) => {
    const el = h('button', { type: 'button', class: `page-row${p.id === pageId ? ' on' : ''}`, draggable: true, 'aria-current': p.id === pageId, onclick: () => { pageId = p.id; slot = layoutOf(p)[0]?.slot ?? 0; if (view !== 'button' && view !== 'page') view = 'page'; if (READY_MADE[p.header]) view = 'page'; draw(); openPage(); } },
      icon(p.icon), h('span', {}, p.name), p.hidden || p.group ? h('small', {}, p.hidden ? 'Folder' : p.group) : null);
    el.ondragstart = (e) => { e.stopPropagation(); pageDrag = i; e.dataTransfer.setData('text/plain', 'page'); e.dataTransfer.effectAllowed = 'move'; };
    el.ondragend = () => { pageDrag = null; };
    el.ondragover = (e) => { if (pageDrag !== null || drag?.from !== undefined) { e.preventDefault(); over(el); } };
    el.ondragleave = () => over(null);
    el.ondrop = (e) => {
      e.preventDefault(); over(null);
      if (pageDrag !== null) { config.pages.splice(i, 0, ...config.pages.splice(pageDrag, 1)); pageDrag = null; changed(true); } else if (drag?.from !== undefined) moveToPage(p.id);
    };
    el.oncontextmenu = (e) => { e.preventDefault(); const move = (d) => { config.pages.splice(i + d, 0, ...config.pages.splice(i, 1)); changed(true); }; openMenu(e.clientX, e.clientY, [['Move up', () => move(-1), '', i === 0], ['Move down', () => move(1), '', i === config.pages.length - 1], ['Delete page', () => deletePage(p.id), '', config.pages.length < 2]]); };
    return el;
  }), h('p', { class: 'msg' }, 'Drag pages to reorder them. Drop a button on a page to move it there.'));
}

/* ---- The shelf ---- */

const opened = new Map();
function drawShelf() {
  const words = $('#find').value.toLowerCase().split(/\s+/).filter(Boolean), out = [];
  for (const [name, open, items, none] of shelves({ config, status, apps })) {
    const hits = words.length ? items.filter((i) => words.every((w) => `${i.name} ${i.note} ${name}`.toLowerCase().includes(w))) : items;
    if (words.length && !hits.length) continue;
    const isOpen = words.length > 0 || (opened.get(name) ?? open);
    const box = h('details', { open: isOpen }, h('summary', {}, icon('chevron-down'), name, h('small', {}, String(hits.length))));
    const fill = () => { if (box.childElementCount === 1) box.append(...(hits.length ? [h('div', { class: 'items' }, ...hits.slice(0, 150).map(shelfItem))] : [say(none || 'Nothing here yet.')])); };
    if (isOpen) fill();
    box.ontoggle = () => { if (!words.length) opened.set(name, box.open); if (box.open) fill(); };
    out.push(box);
  }
  $('#shelf').replaceChildren(...(out.length ? out : [say('Nothing matches that search.')]));
}
function shelfItem(i) {
  const el = h('button', { type: 'button', class: 'item', draggable: true, title: `${i.name}${i.note ? `, ${i.note}` : ''}`, onclick: () => {
    if (READY_MADE[page().header]) return toast('This page fills itself. Open another page to add buttons.');
    const p = page(), n = view === 'button' && !p.keys[slot] ? slot : free(p); // an empty slot that is selected, or else the next free one
    if (n === undefined) toast('This page is full. Add a row, or drag this onto the button to replace.'); else drop(i, n);
  } }, icon(i.icon), h('span', {}, i.name));
  el.ondragstart = (e) => { drag = i; e.dataTransfer.setData('text/plain', 'new'); e.dataTransfer.effectAllowed = 'copy'; document.body.classList.add('dragging'); };
  return el;
}
$('#find').oninput = drawShelf;

/* ---- Drawing ---- */

const VIEWS = { button: ['Button', buttonPanel], page: ['Page', pagePanel], groups: ['Light groups', groupsPanel], settings: ['Settings', settingsPanel], backups: ['Backups', backupsPanel] };
function drawBar() {
  $('#history').replaceChildren(iconButton('undo-2', 'Undo (Ctrl+Z)', () => step(-1), { disabled: past.at < 1 }), iconButton('redo-2', 'Redo (Ctrl+Y)', () => step(1), { disabled: past.at >= past.list.length - 1 }));
  $('#views').replaceChildren(...Object.entries(VIEWS).map(([id, [name]]) => h('button', { type: 'button', 'aria-pressed': view === id, onclick: () => { view = id; panel.scrollTop = 0; draw(); } }, name)));
}
let drawn = '';
function draw() {
  if (!page()) { pageId = config.pages[0].id; openPage(); }
  drawBar(); drawPages(); drawSpots();
  const shelf = JSON.stringify([config.pages.map((p) => [p.id, p.name, p.icon]), config.groups.map((g) => g.name), Object.keys(status.entities).length, !!apps]);
  if (shelf !== drawn) { drawn = shelf; drawShelf(); }
  $('#hint').textContent = READY_MADE[page().header] ? '' : 'Click a button to edit it. Drag to move it, or hold Ctrl to copy it.';
  const top = panel.scrollTop;
  panel.replaceChildren(...VIEWS[view][1]().filter(Boolean));
  panel.scrollTop = top;
  haState();
  $('#wash').style.backgroundImage = status.media?.art ? `url("${status.media.art}")` : '';
}
panel.onsubmit = (e) => e.preventDefault();

/* ---- News from the app ---- */

const readSensors = () => api.sensors().then((s) => { sensors = s; if (view === 'settings' || page()?.keys[slot]?.show?.type === 'sensor') draw(); });
api.onStatus((patch) => {
  const was = status.discord.status;
  applyStatus(status, patch); post('onStatus', patch);
  if (patch.update && view === 'settings') $('#update')?.replaceChildren(...updateRow(patch.update));
  if (patch.discord && patch.discord.status !== was) { servers = null; if (view === 'settings' && settingsTab === 'discord') draw(); }
  if (patch.ha) { home = null; haState(); if (patch.ha.status === 'connected') { readSensors(); drawShelf(); } }
  if (patch.media !== undefined) $('#wash').style.backgroundImage = status.media?.art ? `url("${status.media.art}")` : '';
});
// Claude or the deck changed the layout: show it, or this window would save the old one over it.
api.onChanged(take);
api.onSelect((s) => {
  if (config.pages.some((p) => p.id === s.page)) pageId = s.page;
  if (s.settings) { view = 'settings'; settingsTab = s.settings; } else if (s.slot !== null && s.slot !== undefined) { slot = s.slot; view = 'button'; } else if (status.ha.status === 'off') { view = 'settings'; settingsTab = 'home'; } else view = 'page';
  draw(); openPage();
});
api.load().then((s) => {
  info = s; ({ config, status } = s);
  pageId = config.pages.some((p) => p.id === status.page) ? status.page : config.pages[0].id;
  if (READY_MADE[page().header]) view = 'page';
  slot = layoutOf(page())[0]?.slot ?? 0;
  remember(); fit(); startPreview(); draw();
  api.apps().then((l) => { apps = l; draw(); }, () => { apps = []; draw(); });
  readSensors();
});
