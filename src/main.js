const log = require('./lib/log');
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, dialog, safeStorage, nativeImage, session, desktopCapturer } = require('electron');
const path = require('path');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('./lib/win32');
const { Store, clean } = require('./lib/store');
const { APP_PICKS } = require('./lib/defaults');
const { HomeAssistant } = require('./lib/homeassistant');
const { Sim } = require('./lib/sim');
const { Fenix } = require('./lib/fenix');
const { Ecam } = require('./lib/ecam');
const { watchNowPlaying } = require('./lib/now-playing');
const covers = require('./lib/covers');
const apps = require('./lib/apps');
const { Link, PRESSABLE } = require('./lib/link');
const { Updater } = require('./lib/updater');

const { version } = require('../package.json'); // the running copy's, which can be newer than the exe's
if (!takeOver()) app.exit(0);
app.setAppUserModelId('local.sidepaneldeck');

// Only one deck runs at a time. A copy opened from another folder replaces the one that is running.
function takeOver() {
  const me = { exe: process.execPath, version };
  if (app.requestSingleInstanceLock(me)) return true;
  if (!os.windows || !app.isPackaged) return false;
  try {
    const found = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "$old = @(Get-Process -Name 'Side Panel Deck' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path -ne $env:DECK_EXE }); $old | Stop-Process -Force; $old.Count"],
    { env: { ...process.env, DECK_EXE: process.execPath }, windowsHide: true, timeout: 15000, encoding: 'utf8' });
    if (!Number(found)) return false; // the same copy was opened twice
  } catch (e) { console.warn('Could not close the older deck:', e.message); }
  for (let i = 0; i < 20; i++) {
    if (app.requestSingleInstanceLock(me)) return true;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
  }
  dialog.showErrorBox('Side Panel Deck', 'An older copy of the deck is still open. Quit it from its tray icon by the clock, then open this one again.');
  return false;
}

const store = new Store(app.getPath('userData'));
const tokenFile = path.join(app.getPath('userData'), 'ha-token.bin');
const ha = new HomeAssistant();
const sim = new Sim();
const fenix = new Fenix();
const ecam = new Ecam();
let config, deck, editor, tray, stopMusic, quitting = false;
const updater = new Updater({ dir: app.getPath('userData'), version, electron: process.versions.electron });
let lastTouch = Date.now();
const status = { update: updater.state, audio: null, mic: null, media: null, ha: { status: 'off', message: '' }, entities: {}, sim: { connected: false, values: {} }, fenix: { ready: false, values: {}, mcdu: null }, ecam: null, page: null };

/* ---- Windows ---- */

const web = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false };
const lockDown = (win) => {
  win.webContents.on('console-message', (e) => { if (e.level !== 'debug') log.add(win === deck ? 'deck window' : 'editor window', [e.message]); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
};

// The chosen display if it is plugged in, otherwise the best portrait touch screen.
function deckDisplay() {
  const all = screen.getAllDisplays();
  const chosen = config.display && all.find((d) => d.id === config.display);
  if (chosen) return chosen;
  const primary = screen.getPrimaryDisplay().id;
  const portrait = all.filter((d) => d.bounds.height > d.bounds.width);
  return portrait.find((d) => d.touchSupport === 'available') || portrait.find((d) => d.id !== primary) || portrait[0] || null;
}

function placeDeck() {
  if (!deck) return;
  const display = deckDisplay();
  if (display) {
    deck.setBounds(display.bounds);
    deck.setBounds(display.bounds); // twice: the first call can use the old display's scaling
  } else {
    const { workArea } = screen.getPrimaryDisplay();
    const height = Math.min(960, workArea.height - 40);
    deck.setBounds({ x: workArea.x + 20, y: workArea.y + 20, width: Math.round(height * 0.5625), height });
  }
  deck.setAlwaysOnTop(config.onTop);
}

function createDeck() {
  deck = new BrowserWindow({
    ...(deckDisplay()?.bounds || { width: 540, height: 960 }),
    title: 'Side Panel Deck', frame: false, resizable: false, thickFrame: false, roundedCorners: false, show: false,
    focusable: false, // taps must not take the keyboard away from the app in use
    skipTaskbar: true, backgroundColor: config.theme.bg, webPreferences: web,
  });
  lockDown(deck);
  deck.loadFile(path.join(__dirname, 'ui/deck.html'));
  deck.once('ready-to-show', () => { deck.showInactive(); placeDeck(); });
  deck.webContents.on('did-finish-load', () => {
    // Runs as a user gesture, which Chromium wants before it hands over system audio.
    if (os.windows) deck.webContents.executeJavaScript('window.listen && window.listen()', true).catch(() => {});
  });
  deck.on('close', (e) => { if (!quitting) { e.preventDefault(); deck.hide(); } });
}

function openEditor(select) {
  if (!editor) {
    editor = new BrowserWindow({ width: 1180, height: 860, minWidth: 940, minHeight: 640, title: 'Side Panel Deck editor', backgroundColor: '#0d1116', autoHideMenuBar: true, webPreferences: web });
    editor.removeMenu();
    lockDown(editor);
    editor.loadFile(path.join(__dirname, 'ui/editor.html'));
    const { workArea } = screen.getPrimaryDisplay();
    editor.setPosition(workArea.x + Math.max(0, (workArea.width - 1180) >> 1), workArea.y + Math.max(0, (workArea.height - 860) >> 1));
    editor.on('closed', () => { editor = null; });
    if (select) editor.webContents.once('did-finish-load', () => editor.webContents.send('select', select));
  } else {
    if (editor.isMinimized()) editor.restore();
    editor.focus();
    if (select) editor.webContents.send('select', select);
  }
}

function showDeck() { if (!deck.isVisible()) deck.showInactive(); placeDeck(); }

function buildTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'ui/icon.png')).resize({ width: 32, height: 32 }));
  tray.setToolTip(`Side Panel Deck ${version}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `Version ${version}`, enabled: false },
    { label: 'Edit buttons', click: () => openEditor() },
    { label: 'Show deck', click: showDeck },
    { label: 'Hide deck', click: () => deck.hide() },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]));
  tray.on('click', () => openEditor());
}

/* ---- Status sent to the windows ---- */

const broadcast = (channel, data) => { for (const w of [deck, editor]) if (w && !w.isDestroyed()) w.webContents.send(channel, data); };
const fail = (what, e) => { console.warn(`${what}: ${e.message}`); notice(e.message); };
const notice = (text) => deck?.webContents.send('notice', text);
function push(patch) { Object.assign(status, patch); broadcast('status', patch); }

let audioWarned = false;
function pollAudio() {
  if (!os.windows) return;
  const read = (flow) => { try { return os.readEndpoint(flow); } catch (e) { if (!audioWarned) { audioWarned = true; console.warn('audio:', e.message); } return null; } };
  const next = { audio: read(os.OUTPUT), mic: read(os.INPUT) };
  if (JSON.stringify(next) !== JSON.stringify({ audio: status.audio, mic: status.mic })) push(next);
}

let running = new Set(), returnTo = null, beforeFenix = null;
function pollPrograms() {
  const names = os.runningPrograms();
  for (const p of config.pages) {
    const exe = p.openWith?.toLowerCase();
    if (!exe) continue;
    if (names.has(exe) && !running.has(exe)) { returnTo = { from: p.id, to: status.page }; goTo(p.id); }
    if (!names.has(exe) && running.has(exe) && returnTo?.from === p.id) { if (status.page === p.id) goTo(returnTo.to); returnTo = null; }
  }
  running = names;
}
// The A320 page opens when the Fenix is loaded and makes way again when it is gone.
function onFenix(ready) {
  push({ fenix: { ready, values: { ...fenix.values }, mcdu: fenix.mcdu } });
  const page = config.pages.find((p) => p.header === 'a320');
  if (!page) return;
  if (ready) { if (status.page !== page.id) beforeFenix = status.page; goTo(page.id); } else if (status.page === page.id && beforeFenix) goTo(beforeFenix);
}
function goTo(id) {
  if (!config.pages.some((p) => p.id === id)) return;
  status.page = id;
  deck?.webContents.send('page', id);
}

/* ---- What buttons do ---- */

async function perform(action, phase = 'tap') {
  if (!action) return;
  switch (action.type) {
    case 'hotkey':
      if (!action.keys?.length) return;
      if (phase === 'down') return os.press(action.keys);
      if (phase === 'up') return os.release(action.keys);
      return os.tap(action.keys);
    case 'media': return os.tap([action.key]);
    case 'mute': {
      const flow = action.target === 'input' ? os.INPUT : os.OUTPUT;
      os.setMute(flow, !os.readEndpoint(flow).muted);
      return pollAudio();
    }
    case 'app': return apps.launch(action.id);
    case 'open': return apps.open(action.target);
    case 'text': return os.type(action.text || '');
    case 'ha': return ha.call(action.entity, action.service || 'toggle');
    case 'sim': return sim.send(action.event, action.value || 0);
    case 'page': return goTo(action.page);
    case 'multi':
      for (const step of action.steps || []) {
        if (step.type === 'wait') await os.pause(Math.min(step.ms || 0, 60000));
        else if (step.type !== 'multi') await perform(step);
      }
  }
}

function onFenixTouch(action) {
  lastTouch = Date.now();
  if (!action || typeof action !== 'object') return;
  fenix.act(action).catch((e) => fail(`A320 ${action.name}`, e));
}

const held = new Map();
function onKey({ page, slot, phase }) {
  lastTouch = Date.now();
  const key = config.pages.find((p) => p.id === page)?.keys[slot];
  if (!key) return;
  const id = `${page}/${slot}`;
  if (phase === 'down') held.set(id, key.action);
  // Release what was pressed, even if the button was edited in between.
  const action = phase === 'up' ? held.get(id) : key.action;
  if (phase === 'up') held.delete(id);
  perform(action, phase).catch((e) => fail(`${key.label || id}`, e));
}
function releaseAll() {
  for (const action of held.values()) perform(action, 'up').catch(() => {});
  held.clear();
}

function onFader({ page, value }) {
  lastTouch = Date.now();
  const fader = config.pages.find((p) => p.id === page)?.fader;
  const v = Math.round(Math.min(100, Math.max(0, Number(value) || 0)));
  if (fader?.type === 'light') {
    (v ? ha.call(fader.entity, 'turn_on', { brightness_pct: v }) : ha.call(fader.entity, 'turn_off')).catch((e) => notice(e.message));
  } else {
    try { os.setLevel(os.OUTPUT, v); if (v && status.audio?.muted) os.setMute(os.OUTPUT, false); pollAudio(); } catch (e) { notice(e.message); }
  }
}

/* ---- Light card and groups ---- */

let openLight = null, lightTimer = null; // the light whose card is open
function showLight() {
  if (!openLight || lightTimer) return;
  lightTimer = setTimeout(() => { lightTimer = null; if (openLight) deck.webContents.send('light', ha.card(openLight)); }, 60);
}

// Creates a group with a button on the page, changes its lights, or deletes it. Returns its id.
function saveGroup({ id, members = [], page, remove }) {
  lastTouch = Date.now();
  const next = structuredClone(config), old = next.groups.find((g) => g.id === id);
  if (remove) next.groups = next.groups.filter((g) => g.id !== id);
  else if (old) old.members = members;
  else {
    let n = 1;
    while (next.groups.some((g) => g.name === `Group ${n}`)) n++;
    id = `light.~${Date.now().toString(36)}`;
    next.groups.push({ id, name: `Group ${n}`, members });
    const p = next.pages.find((x) => x.id === page);
    let slot = 0;
    while (p.keys[slot]) slot++;
    if (slot >= p.columns * p.rows && p.rows < 9) p.rows++;
    if (slot < p.columns * p.rows) p.keys[slot] = { label: `Group ${n}`, icon: 'lightbulb', action: { type: 'ha', entity: id, service: 'toggle' } };
    else notice(`${p.name} is full, so the group has no button yet. You can add one in the editor.`);
  }
  undo.length = 0;
  saveConfig(next);
  editor?.webContents.send('changed', config);
  return remove ? null : id;
}

/* ---- Settings ---- */

function readToken() {
  try { return safeStorage.decryptString(fs.readFileSync(tokenFile)); } catch { return ''; }
}
function saveConfig(next) {
  config = clean(next);
  store.save(config);
  link.set(config.link);
  ha.setGroups(config.groups);
  placeDeck();
  broadcast('config', config);
}
async function addInstalledApps() {
  const list = await apps.listApps();
  const page = config.pages.find((p) => p.id === 'media');
  const free = Array.from({ length: page.columns * page.rows }, (_, i) => i).filter((i) => !page.keys[i]);
  for (const name of APP_PICKS) {
    const hit = list.find((a) => a.name.toLowerCase() === name.toLowerCase());
    if (!hit || !free.length) continue;
    const label = name.replace('Microsoft Flight Simulator 2024', 'MSFS 2024').replace('Google ', '');
    page.keys[free.shift()] = { label, icon: 'app-window', image: await apps.appIcon(hit.name), action: { type: 'app', id: hit.id, name: hit.name } };
  }
  saveConfig(config);
}

/* ---- Claude's connection ---- */

const undo = [];
const findPage = (id) => {
  const p = config.pages.find((x) => x.id === id || x.name.toLowerCase() === String(id).toLowerCase());
  if (!p) throw new Error(`No page "${id}". Pages: ${config.pages.map((x) => x.id).join(', ')}`);
  return p;
};
const plain = (page) => ({ ...page, keys: Object.fromEntries(Object.entries(page.keys).map(([s, k]) => [s, { ...k, ...(k.image ? { image: '(picture)' } : {}) }])) });
function change(edit) {
  const next = structuredClone(config);
  const result = edit(next);
  next.link = config.link; next.ha = config.ha; next.update = config.update; // not Claude's to change
  undo.push(structuredClone(config));
  if (undo.length > 20) undo.shift();
  saveConfig(next);
  editor?.webContents.send('changed', config);
  return result;
}
const linkMethods = {
  status: () => ({
    version, windows: process.getSystemVersion(), page: status.page,
    deck: { bounds: deck.getBounds(), visible: deck.isVisible(), focusable: deck.isFocusable() },
    displays: screen.getAllDisplays().map((d) => ({ id: d.id, label: d.label, bounds: d.bounds, scale: d.scaleFactor, touch: d.touchSupport, chosen: d.id === deckDisplay()?.id })),
    sound: status.audio, microphone: status.mic, playing: status.media && { ...status.media, art: !!status.media.art },
    homeAssistant: { ...status.ha, entities: Object.keys(status.entities).length, tokenSaved: fs.existsSync(tokenFile) },
    update: status.update, sim: status.sim, fenix: fenix.report(), ecam: ecam.report(), startsWithWindows: app.getLoginItemSettings().openAtLogin,
    settings: { motion: config.motion, theme: config.theme, visual: config.visual, look: config.look, onTop: config.onTop, display: config.display },
  }),
  logs: ({ count = 100 }) => log.lines.slice(-Math.min(400, count)),
  screenshot: async ({ window = 'deck' }) => {
    const win = window === 'editor' ? editor : deck;
    if (!win) throw new Error('The editor is not open');
    const image = await win.webContents.capturePage();
    if (image.isEmpty()) throw new Error('The window could not be captured. It may be hidden.');
    return { png: (image.getSize().width > 720 ? image.resize({ width: 720 }) : image).toPNG().toString('base64') };
  },
  layout: ({ page }) => (page ? plain(findPage(page)) : config.pages.map(plain)),
  entities: ({ search = '' }) => Object.entries(status.entities).filter(([id, e]) => `${id} ${e.name}`.toLowerCase().includes(search.toLowerCase())).slice(0, 200).map(([id, e]) => ({ id, ...e })),
  show_page: ({ page }) => { goTo(findPage(page).id); },
  press: async ({ page, slot }) => {
    const key = findPage(page).keys[slot];
    if (!key) throw new Error('That slot is empty');
    if (!PRESSABLE.includes(key.action?.type)) throw new Error(`"${key.label}" presses keys, types, opens files or runs several steps. Ask the person to tap it on the screen.`);
    try { await perform(key.action); } catch (e) { fail(key.label, e); throw e; }
    return { pressed: key.label };
  },
  set_button: ({ page, slot, button }) => change((c) => {
    const p = c.pages.find((x) => x.id === findPage(page).id);
    if (slot >= p.columns * p.rows) throw new Error(`${p.name} has slots 0 to ${p.columns * p.rows - 1}`);
    if (!button) { delete p.keys[slot]; return { cleared: slot }; }
    const { image, ...rest } = button;
    p.keys[slot] = { icon: 'circle-dot', ...p.keys[slot], ...rest };
    return { slot, button: p.keys[slot].label };
  }),
  update_page: ({ page, changes }) => change((c) => {
    const p = c.pages.find((x) => x.id === findPage(page).id);
    for (const k of ['name', 'icon', 'header', 'columns', 'rows', 'fader', 'openWith']) if (k in changes) p[k] = changes[k];
    return plain(p);
  }),
  update_settings: ({ changes }) => change((c) => {
    for (const k of ['motion', 'onTop', 'display']) if (k in changes) c[k] = changes[k];
    if (changes.theme) Object.assign(c.theme, changes.theme);
  }),
  undo: () => {
    const last = undo.pop();
    if (!last) throw new Error('Nothing to undo');
    last.link = config.link; last.ha = config.ha; last.update = config.update;
    saveConfig(last);
    editor?.webContents.send('changed', config);
  },
};
const link = new Link(app.getPath('userData'), linkMethods);

/* ---- Now playing ---- */

const sameSong = (a, b) => a?.title === b?.title && a?.artist === b?.artist;
function onSong(m) {
  if (!m) return push({ media: null });
  const had = sameSong(m, status.media) ? status.media : null;
  let { art } = m, artFrom = art ? 'player' : null, blank = false;
  if (art === undefined) ({ art = null, artFrom = null } = had || {});
  else if (art && covers.isApple(m.app)) {
    const img = nativeImage.createFromDataURL(art);
    blank = !img.isEmpty() && covers.isFlat(img.resize({ width: 24, height: 24 }).toBitmap());
    if (blank) ({ art = null, artFrom = null } = had || {});
  }
  push({ media: { ...m, art, artFrom } });
  if (blank && !art) findCover(m);
}
async function findCover(m) {
  if (!config.look.findCovers) return;
  try {
    const art = await covers.findCover(m);
    if (!art) console.warn(`album art: Apple's catalog has no match for "${m.title}" by ${m.artist}`);
    else if (sameSong(m, status.media) && !status.media.art) push({ media: { ...status.media, art, artFrom: 'catalog' } });
  } catch (e) { console.warn('album art lookup:', e.message); }
}

/* ---- Updates ---- */

function applyUpdate() {
  if (status.update.status !== 'ready') return;
  app.relaunch(); // boot.js picks the new copy
  app.quit();
}
// Automatic installs wait until nobody is using the deck and the sim is closed.
function maybeUpdate() {
  if (!config.update.auto || status.update.status !== 'ready') return;
  if (status.sim.connected || editor || held.size || Date.now() - lastTouch < 60000) return;
  applyUpdate();
}

function wire() {
  ipcMain.handle('load', () => ({
    config, status, version, hasToken: fs.existsSync(tokenFile), startup: app.getLoginItemSettings().openAtLogin,
    displays: screen.getAllDisplays().map((d, i) => ({ id: d.id, label: `${d.label || `Display ${i + 1}`} (${Math.round(d.size.width * d.scaleFactor)}×${Math.round(d.size.height * d.scaleFactor)})` })),
  }));
  ipcMain.handle('save', (_e, next) => { undo.length = 0; saveConfig(next); }); // hand edits must not be undone by Claude
  ipcMain.handle('test', (_e, action) => perform(action).then(() => null, (e) => e.message));
  ipcMain.handle('apps', () => apps.listApps());
  ipcMain.handle('app-icon', (_e, name) => apps.appIcon(name));
  ipcMain.handle('pick-file', async () => {
    const r = await dialog.showOpenDialog(editor, { properties: ['openFile'] });
    return r.canceled ? null : { path: r.filePaths[0], icon: await apps.fileIcon(r.filePaths[0]) };
  });
  ipcMain.handle('ha-token', (_e, { url, token }) => {
    if (token) {
      if (!safeStorage.isEncryptionAvailable()) return 'Windows cannot encrypt the token, so it was not saved.';
      fs.mkdirSync(path.dirname(tokenFile), { recursive: true });
      fs.writeFileSync(tokenFile, safeStorage.encryptString(token.trim()));
    }
    config.ha.url = url.trim();
    saveConfig(config);
    ha.configure(config.ha.url, readToken());
    return null;
  });
  ipcMain.handle('startup', (_e, on) => app.setLoginItemSettings({ openAtLogin: !!on }));
  ipcMain.on('key', (_e, k) => onKey(k));
  ipcMain.on('fenix', (_e, a) => onFenixTouch(a));
  ipcMain.on('ecam', (_e, on) => ecam.watch(on === true && fenix.ready));
  ipcMain.on('fader', (_e, f) => onFader(f));
  ipcMain.handle('light', (_e, id) => { openLight = id || null; return id ? ha.card(id) : null; });
  ipcMain.on('adjust', (_e, { id, change: c }) => { lastTouch = Date.now(); if (c && typeof c === 'object') ha.adjust(id, c).catch((e) => fail('light', e)); });
  ipcMain.handle('group', (_e, g) => saveGroup(g));
  ipcMain.on('page', (_e, id) => { releaseAll(); status.page = id; });
  ipcMain.handle('update', (_e, what) => (what === 'install' ? applyUpdate() : updater.check(config.update.repo)));
  ipcMain.handle('update-page', () => { if (status.update.page) return apps.open(status.update.page); });
  ipcMain.on('edit', (_e, s) => openEditor(s));
  ipcMain.on('show-deck', showDeck);
}

app.whenReady().then(() => {
  config = store.load();
  status.page = config.pages[0].id;
  // System audio for the visualizer. Only the sound level is used, inside the deck window.
  session.defaultSession.setDisplayMediaRequestHandler((_req, reply) => {
    desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      .then(([source]) => (source ? reply({ video: source, audio: 'loopback' }) : reply({})), () => reply({}));
  });
  wire();
  createDeck();
  link.set(config.link);
  buildTray();
  for (const e of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(e, () => setTimeout(placeDeck, 500));

  ha.on('status', (s) => push({ ha: s }));
  ha.on('entities', (changed) => {
    for (const [id, s] of Object.entries(changed)) if (s) status.entities[id] = s; else delete status.entities[id];
    broadcast('status', { changed });
  });
  ha.on('light', showLight);
  ha.setGroups(config.groups);
  ha.configure(config.ha.url, readToken());

  sim.on('attached', (handle) => fenix.attach(handle));
  fenix.on('ready', onFenix);
  fenix.on('values', (v) => { Object.assign(status.fenix.values, v); broadcast('status', { fenixValues: v }); });
  fenix.on('ready', (ready) => { if (!ready) ecam.watch(false); });
  ecam.on('change', (now) => push({ ecam: now }));
  fenix.on('mcdu', (mcdu) => push({ fenix: { ...status.fenix, mcdu } }));
  sim.on('connected', (connected) => { if (!connected) fenix.detach(); push({ sim: { connected, values: {} } }); if (connected) deck.webContents.send('power-up'); });
  sim.on('value', (v) => { Object.assign(status.sim.values, v); broadcast('status', { simValues: v }); });
  sim.start();

  updater.on('state', (update) => push({ update }));
  setTimeout(() => updater.confirm(), 20000);
  const look = () => { if (config.update.auto) updater.check(config.update.repo); };
  setTimeout(look, 15000); setInterval(look, 30 * 60000); setInterval(maybeUpdate, 15000);

  stopMusic = watchNowPlaying(onSong);
  pollAudio(); setInterval(pollAudio, 700);
  pollPrograms(); setInterval(pollPrograms, 3000);
  if (store.fresh) addInstalledApps();
  if (process.argv.includes('--edit')) openEditor();
});

app.on('second-instance', (_e, _argv, _cwd, other) => {
  if (other?.version && other.version !== version) return; // it is about to replace this one
  showDeck(); openEditor();
});
app.on('window-all-closed', () => {});
app.on('before-quit', () => { quitting = true; releaseAll(); stopMusic?.(); ha.disconnect(); fenix.detach(); ecam.watch(false); sim.stop(); link.stop(); });
