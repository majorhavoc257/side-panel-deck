const log = require('./lib/log');
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, dialog, safeStorage, nativeImage, session, desktopCapturer, powerMonitor, protocol, net } = require('electron');
const path = require('path');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('./lib/win32');
const { Store, clean, withDiscord, withDoor, PRIVATE } = require('./lib/store');
const { APP_PICKS, MAP_PAGE, A320_PAGE, B737_PAGE } = require('./lib/defaults');
const { clips, clip } = require('./lib/board');
const { isCamera, carrier } = require('./lib/house');
const { House } = require('./lib/house-link');
const { HomeAssistant } = require('./lib/homeassistant');
const { Sim } = require('./lib/sim');
const { Fenix } = require('./lib/fenix');
const { Pmdg737 } = require('./lib/pmdg737');
const { Ecam } = require('./lib/ecam');
const { Landings } = require('./lib/landings');
const { Flight, fetchPlan } = require('./lib/flight');
const { Tunes } = require('./lib/tunes');
const { WindowWeather } = require('./lib/window-weather');
const { Reports } = require('./lib/reports');
const { ChasePlane } = require('./lib/chaseplane');
const { Crew, early } = require('./lib/crew');
const { Voice } = require('./lib/voice');
const { Mood } = require('./lib/mood');
const { play } = require('./lib/music');
const { Pc } = require('./lib/pc');
const { Spotify, isClientId } = require('./lib/spotify');
const { AppleQueue } = require('./lib/apple-queue');
const { UpNext } = require('./lib/up-next');
const { Discord, face, isId, notePicture } = require('./lib/discord');
const system = require('./lib/system');
const lyrics = require('./lib/lyrics');
const { watchNowPlaying } = require('./lib/now-playing');
const covers = require('./lib/covers');
const apps = require('./lib/apps');
const { Link, PRESSABLE } = require('./lib/link');
const { Updater } = require('./lib/updater');
const { Plugins, readPlugin } = require('./lib/plugins');
const { pluginWindows } = require('./lib/plugin-windows');
const pluginPages = require('./lib/plugin-pages');
const { Tablet } = require('./lib/tablet');
const { Cast } = require('./lib/cast');
const { Walls } = require('./lib/walls');
const { drawQr } = require('./lib/qr');

const { version } = require('../package.json'); // the running copy's, which can be newer than the exe's
if (!takeOver()) app.exit(0);
app.setAppUserModelId('local.sidepaneldeck');
// Media keys: the deck's own sounds are not a player for Windows, or for the Media page. The other one lets a tablet find this PC for its live screens.
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,WebRtcHideLocalIpsWithMdns');
protocol.registerSchemesAsPrivileged([pluginPages.SCHEME]);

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
const discordFile = path.join(app.getPath('userData'), 'discord-token.bin');
const roomsFile = path.join(app.getPath('userData'), 'discord-rooms.json');
const discord = new Discord();
const spotifyFile = path.join(app.getPath('userData'), 'spotify-token.bin');
const spotify = new Spotify(), appleQueue = new AppleQueue();
const upNext = new UpNext({ spotify, apple: appleQueue, skip: () => music.say('next') });
const ha = new HomeAssistant();
const sim = new Sim();
const fenix = new Fenix();
const pmdg = new Pmdg737();
const ecam = new Ecam();
const pc = new Pc();
const landings = new Landings(app.getPath('userData'));
const flight = new Flight();
const chase = new ChasePlane();
const mood = new Mood(ha);
const voiceFile = path.join(app.getPath('userData'), 'elevenlabs-key.bin');
const tunes = new Tunes(app.getPath('userData'));
const voice = new Voice({ dir: app.getPath('userData') });
const crew = new Crew({ craft: flown });
const house = new House(ha, app.getPath('userData'));
let config, deck, editor, tray, music, quitting = false;
const updater = new Updater({ dir: app.getPath('userData'), version, electron: process.versions.electron });
let lastTouch = Date.now();
const plugins = new Plugins({ dir: app.getPath('userData'), version, link: (url) => apps.open(url).catch((e) => fail('plugin link', e)), windows: pluginWindows({ root: path.join(app.getPath('userData'), 'plugins'), open: (url) => apps.open(url).catch(() => {}), over: () => editor }) });
const status = { update: updater.state, audio: null, mic: null, media: null, queue: null, spotify: spotify.state, ha: { status: 'off', message: '' }, entities: {}, sim: { connected: false, values: {} }, fenix: { ready: false, values: {}, mcdu: null }, b737: { loaded: false, ready: false, values: {}, cdu: null, setup: null }, ecam: null, page: null,
  pc: { apps: [], outputs: [], stats: null, gpu: null, front: null }, discord: discord.state, rooms: [], weather: null, readings: {}, landing: landings.list.at(-1) || null, flight: flight.state, route: null, crew: crew.state(), chase: chase.state, day: house.day, plugins: plugins.list(), faces: {} };

/* ---- Windows ---- */

const web = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false };
const lockDown = (win) => {
  win.webContents.on('console-message', (e) => { if (e.level !== 'debug') log.add(win === deck ? 'deck window' : win === editor ? 'editor window' : 'screensaver window', [e.message]); });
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
  fenceDeck();
}
// Only on a screen of its own. On the main one the mouse would have nowhere to go.
function fenceDeck() {
  const display = deckDisplay(), alone = display && display.id !== screen.getPrimaryDisplay().id;
  pc.fence(os.windows && config.keepMouseOut && alone && deck.isVisible() ? screen.dipToScreenRect(null, display.bounds) : null);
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
  for (const e of ['show', 'hide']) deck.on(e, fenceDeck);
  deck.on('close', (e) => { if (!quitting) { e.preventDefault(); deck.hide(); } });
}

function openEditor(select) {
  if (!editor) {
    editor = new BrowserWindow({ width: 1480, height: 940, minWidth: 1120, minHeight: 680, title: 'Side Panel Deck editor', backgroundColor: '#0d1116', autoHideMenuBar: true, webPreferences: web });
    editor.removeMenu();
    lockDown(editor);
    editor.loadFile(path.join(__dirname, 'ui/editor.html'));
    const { workArea } = screen.getPrimaryDisplay();
    editor.setPosition(workArea.x + Math.max(0, (workArea.width - 1480) >> 1), workArea.y + Math.max(0, (workArea.height - 940) >> 1));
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

const broadcast = (channel, data) => {
  for (const w of [deck, editor, ...walls.windows]) if (w && !w.isDestroyed()) w.webContents.send(channel, data);
  if (channel === 'config') tablet.tell('config', tabletConfig()); else if (channel === 'status') { const patch = tabletStatus(data); if (patch) tablet.tell('status', patch); }
};
const both = (channel, data) => { deck?.webContents.send(channel, data); tablet.tell(channel, data); }; // the deck and every tablet
const fail = (what, e) => { console.warn(`${what}: ${e.message}`); notice(e.message); };
const notice = (text) => both('notice', text);
function push(patch) { Object.assign(status, patch); broadcast('status', patch); }

let audioWarned = false;
function pollAudio() {
  if (!os.windows) return;
  const read = (flow) => { try { return os.readEndpoint(flow); } catch (e) { if (!audioWarned) { audioWarned = true; console.warn('audio:', e.message); } return null; } };
  const next = { audio: read(os.OUTPUT), mic: read(os.INPUT) };
  if (JSON.stringify(next) !== JSON.stringify({ audio: status.audio, mic: status.mic })) push(next);
}

let running = new Set(), returnTo = null, beforeCockpit = null;
function pollPrograms() {
  const names = os.runningPrograms();
  for (const p of config.pages) {
    const exe = p.openWith?.toLowerCase();
    if (!exe) continue;
    if (names.has(exe) && !running.has(exe)) { returnTo = { from: p.id, to: status.page }; goTo(p.id); }
    if (!names.has(exe) && running.has(exe) && returnTo?.from === p.id) { if (status.page === p.id) goTo(returnTo.to); returnTo = null; }
  }
  running = names;
  plugins.setPrograms(names);
}
// A cockpit page opens when its aircraft is loaded and makes way again when it is gone.
function openCockpit(header, on) {
  const page = config.pages.find((p) => p.header === header);
  if (!page) return;
  if (on) { if (status.page !== page.id) beforeCockpit = status.page; goTo(page.id); } else if (status.page === page.id && beforeCockpit) goTo(beforeCockpit);
}
function onFenix(ready) {
  push({ fenix: { ready, values: { ...fenix.values }, mcdu: fenix.mcdu } });
  openCockpit('a320', ready);
}
// The PMDG 737 only talks once its options file allows it. If it is loaded but stays silent, the page says how to change that.
let sharedNow = false, silent = [];
function on737() {
  const { loaded, ready } = pmdg, was = status.b737.loaded;
  push({ b737: { loaded, ready, values: { ...pmdg.values }, cdu: pmdg.cdu, setup: loaded && !ready ? status.b737.setup : null } });
  if (loaded !== was) {
    openCockpit('b737', loaded);
    silent.forEach(clearTimeout); silent = [];
    if (loaded) silent = [15000, 90000].map((ms) => setTimeout(() => check737(ms > 20000), ms));
  }
}
function check737(late) {
  if (!pmdg.loaded || pmdg.ready) return;
  const files = pmdg.sharing(), off = files.some((f) => !f.on);
  if (off || sharedNow || (late && !files.length)) push({ b737: { ...status.b737, setup: { files: files.length, done: sharedNow && !off } } });
}
function share737() {
  try { pmdg.share(); sharedNow = true; console.log('Turned on data sharing in the PMDG 737 options file'); check737(true); } catch (e) { fail('PMDG 737 options file', e); }
}
// A page can belong to a program: it shows while that program is in front, then the deck goes back.
let followed = null;
function onFront(exe) {
  const front = String(exe || '').toLowerCase();
  status.pc.front = front || null;
  if (!front || front === path.basename(process.execPath).toLowerCase()) return; // our own editor changes nothing
  const page = config.pages.find((p) => p.follow && p.follow.toLowerCase() === front);
  if (page) {
    if (status.page === page.id) return;
    followed = { page: page.id, from: followed?.page === status.page ? followed.from : status.page };
    goTo(page.id);
  } else if (followed) {
    const { page: id, from } = followed; followed = null;
    if (status.page === id) goTo(from);
  }
}
function goTo(id) {
  if (id === '~back') { deck?.webContents.send('page', id); return; } // only the deck knows where it came from
  if (!config.pages.some((p) => p.id === id)) return;
  setPage(id);
  deck?.webContents.send('page', id);
}

// Load, meters, sensors and weather are read only as far as something on the deck shows them.
function setPage(id) {
  status.page = id; watchPc();
  watchChase();
  watchQueue();
  showPlugins(id);
}
const inSight = () => { const ids = new Set([status.page, ...[...tablet.clients].map((c) => c.page)]); return config.pages.filter((p) => ids.has(p.id)); }; // on the deck or on a tablet
function watchChase() { const here = inSight().some((p) => p.header === 'chase'); chase.want('page', here); if (here) chase.load(); }
function watchQueue() { upNext.see({ media: status.media, enabled: config.look.queue, shown: inSight().some((p) => p.header === 'media') }); }
function showPlugins(id) {
  const p = config.pages.find((x) => x.id === id), [plugin, page] = p?.header === 'plugin' ? p.plugin.split('/') : [];
  plugins.setPage(id); plugins.showPage(plugin, page);
}
function watchPc() {
  const pages = inSight(), shows = pages.flatMap((p) => Object.values(p.keys)).map((k) => k.show?.type);
  pc.watch({ mixer: pages.some((p) => p.header === 'mixer'), stats: shows.some((s) => ['cpu', 'gpu', 'ram', 'net'].includes(s)) });
}
function watchHome() {
  const shows = config.pages.flatMap((p) => Object.values(p.keys)).map((k) => k.show).filter(Boolean);
  const sensors = [...new Set(shows.filter((s) => s.type === 'sensor' && s.entity).map((s) => s.entity))];
  for (const id of Object.keys(status.readings)) if (!sensors.includes(id)) delete status.readings[id];
  ha.watch({ sensors, weather: config.ha.weather });
}

/* ---- The front door, the day ahead and packages ---- */

function startHouse() {
  house.on('day', (day) => push({ day }));
  house.on('door', (news) => { showDeck(); deck.webContents.send('door', news); });
  house.on('found', (door) => { if (config.added.includes('door')) return; saveConfig(withDoor(config, door)); editor?.webContents.send('changed', config); });
  house.on('stream', (news) => deck.webContents.send('stream', news));
  house.configure(config.door, config.today);
  setInterval(() => { if (config.today.on && !status.sim.connected && house.morning(powerMonitor.getSystemIdleTime())) deck.webContents.send('morning'); }, 10000);
}
// What the deck and the editor may ask for.
const atHome = {
  sources: () => house.sources(),
  snap: async (id) => ({ data: await ha.snapshot(isCamera(id) ? id : '') }),
  stream: (id) => house.streaming(id),
  offer: (o) => house.offer(o),
  candidate: (c) => house.candidate(c),
  hang: (id) => house.hang(id),
  refresh: () => { house.refresh(); },
  done: (uid) => { lastTouch = Date.now(); return house.done(uid); },
  got: (id) => { lastTouch = Date.now(); saveConfig({ ...config, packages: config.packages.filter((p) => p.id !== id) }); editor?.webContents.send('changed', config); },
  track: (id) => {
    lastTouch = Date.now();
    const p = config.packages.find((x) => x.id === id), { url } = carrier(p?.number);
    if (!url) throw new Error('This package has no tracking number.');
    return apps.open(url).then(() => ({}));
  },
  ring: () => { if (!config.door.camera) throw new Error('Pick a camera first.'); showDeck(); deck.webContents.send('door', { camera: config.door.camera, why: 'test' }); },
  morning: () => { showDeck(); deck.webContents.send('morning'); },
};

/* ---- What buttons do ---- */

const SONG = { Shuffle: () => music.say('shuffle'), Repeat: () => music.say('repeat'), Back10: () => skip(-10), Forward10: () => skip(10) };
function skip(by) {
  const m = status.media;
  if (!m?.canSeek) throw new Error('The player does not let other apps move through this song');
  const at = m.position + (m.playing ? (Date.now() - m.at) / 1000 : 0) + by;
  music.say(`seek ${Math.max(0, Math.min(m.length - 1, at)).toFixed(1)}`);
}
function playSound({ file, volume = 100 }) {
  if (!file) throw new Error('This button has no sound yet. Pick one in the editor.');
  if (!/\.(mp3|wav|ogg|m4a|flac|aac|opus|webm)$/i.test(file)) throw new Error('That is not a sound file');
  if (fs.statSync(file).size > 40e6) throw new Error('That sound is over 40 MB, which is too big for a button');
  deck.webContents.send('sound', { file, data: fs.readFileSync(file), volume: Math.min(100, Math.max(0, Number(volume) || 0)) });
}
// Switches sound to another device. Without a device it takes the next one in the list.
function switchOutput({ id }) {
  const list = status.pc.outputs, on = list.findIndex((o) => o.on);
  const next = id ? list.find((o) => o.id === id) : list[(on + 1) % list.length];
  if (!next) throw new Error('That sound device is not connected');
  pc.setOutput(next.id);
  if (!id) notice(`Sound: ${next.name}`);
}


// The names of a scene's steps, as its sheet on the deck lists them.
const stepName = (s) => ({
  app: () => `Open ${s.name || 'an app'}`, open: () => `Open ${String(s.target || '').split(/[\\/]/).filter(Boolean).pop() || 'a file'}`, music: () => (s.link ? 'Start the playlist' : 'Start the music'), page: () => `Go to ${config.pages.find((p) => p.id === s.page)?.name || 'a page'}`,
  ha: () => status.entities[s.entity]?.name || s.entity, plugin: () => s.name || 'Plugin button', sound: () => 'Play a sound', output: () => `Sound to ${s.name || 'the next device'}`, wait: () => `Wait ${Math.round((s.ms || 0) / 100) / 10} s`, media: () => 'Music control', discord: () => 'Discord', chase: () => s.name || 'Change the camera', hotkey: () => 'Press keys', text: () => 'Type text', system: () => 'Control the PC', mute: () => 'Mute', sim: () => 'Sim control',
}[s.type] || (() => 'Step'))();
const opensSim = (s) => /rungameid\/2537590|FlightSimulator/i.test(`${s.id || ''} ${s.target || ''}`) || /^(Microsoft )?Flight Simulator 2024/i.test(s.name || '');
let onStage = null; // the scene that is running
// Runs every step and shows how each one went. A step that fails does not stop the rest.
async function runScene({ steps = [] }, title) {
  if (onStage) return;
  onStage = { title: title || 'Scene', steps: steps.filter((s) => s.type !== 'multi').map((s) => ({ name: stepName(s), state: 'waiting', note: '' })) };
  const show = () => both('scene', onStage);
  try {
    show();
    for (const [i, step] of steps.filter((s) => s.type !== 'multi').entries()) {
      const row = onStage.steps[i];
      row.state = 'running'; show();
      try {
        if (opensSim(step) && status.sim.connected) row.note = 'Already open';
        else if (step.type === 'wait') await os.pause(Math.min(step.ms || 0, 60000)); else await perform(step);
        row.state = 'done';
      } catch (e) { row.state = 'failed'; row.note = e.message; console.warn(`${onStage.title}, ${row.name}: ${e.message}`); }
      show();
    }
  } finally { onStage = null; }
}
const pressPlay = () => { if (!status.media?.playing) os.tap(['MediaPlay']); };

async function perform(action, phase = 'tap', label = '') {
  if (!action) return;
  switch (action.type) {
    case 'hotkey':
      if (!action.keys?.length) return;
      if (phase === 'down') return os.press(action.keys);
      if (phase === 'up') return os.release(action.keys);
      return os.tap(action.keys);
    case 'media': return SONG[action.key] ? SONG[action.key]() : os.tap([action.key]);
    case 'mute': {
      const flow = action.target === 'input' ? os.INPUT : os.OUTPUT;
      os.setMute(flow, !os.readEndpoint(flow).muted);
      return pollAudio();
    }
    case 'app': return apps.launch(action.id);
    case 'open': return apps.open(action.target);
    case 'text': return os.type(action.text || '');
    case 'ha':
      mood.touched(action.entity);
      return ha.call(action.entity, action.service || 'toggle', action.service === 'turn_on' && action.level ? { brightness_pct: Math.min(100, Math.max(1, action.level)) } : {});
    case 'music': return action.link ? play(action.link, { open: apps.open, pressPlay }) : pressPlay();
    case 'sim': return sim.send(action.event, action.value || 0);
    case 'page': return goTo(action.page);
    case 'system': return system.act(action.act);
    case 'discord': return discord.act(action);
    case 'chase': return chase.act(action);
    case 'sound': return playSound(action);
    case 'output': return switchOutput(action);
    case 'plugin': return plugins.press(action, phase);
    case 'multi':
      if (action.scene) return runScene(action, label);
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
function on737Touch(action) {
  lastTouch = Date.now();
  if (!action || typeof action !== 'object') return;
  if (action.do === 'share') return share737();
  pmdg.act(action).catch((e) => fail(`737 ${action.name}`, e));
}

const held = new Map();
// phase: tap, down, up, or 'second' for what a button does when it is held.
function onKey({ page, slot, phase }) {
  lastTouch = Date.now();
  const key = config.pages.find((p) => p.id === page)?.keys[slot];
  if (!key) return;
  const id = `${page}/${slot}`;
  if (phase === 'down') held.set(id, key.action);
  // Release what was pressed, even if the button was edited in between.
  const action = phase === 'up' ? held.get(id) : phase === 'second' ? key.hold : key.action;
  if (phase === 'up') held.delete(id);
  perform(action, phase === 'second' ? 'tap' : phase, key.label).catch((e) => fail(`${key.label || id}`, e));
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
    mood.touched(fader.entity);
    (v ? ha.call(fader.entity, 'turn_on', { brightness_pct: v }) : ha.call(fader.entity, 'turn_off')).catch((e) => notice(e.message));
  } else setVolume(v);
}
function setVolume(v) {
  try { os.setLevel(os.OUTPUT, v); if (v && status.audio?.muted) os.setMute(os.OUTPUT, false); pollAudio(); } catch (e) { notice(e.message); }
}

/* ---- Light card and groups ---- */

let openLight = null, lightTimer = null; // the light whose card is open on the deck; a tablet keeps its own
function showLight() {
  if (lightTimer) return;
  lightTimer = setTimeout(() => { lightTimer = null; if (openLight) deck.webContents.send('light', ha.card(openLight)); for (const c of tablet.clients) if (c.light) c.send('light', ha.card(c.light)); }, 60);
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

/* ---- The flight ---- */

const spotOn = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
const reports = new Reports();
// The sky as it is now, from the rain radar. The place comes from Home Assistant and is never logged or shown.
const outside = new WindowWeather({ decode: (png) => { const img = nativeImage.createFromBuffer(png), { width, height } = img.getSize(), data = img.toBitmap(); for (let i = 0; i < data.length; i += 4) { const b = data[i]; data[i] = data[i + 2]; data[i + 2] = b; } return { width, height, data }; } });
let homeWeather = null, homePlace = null;
const showWeather = () => push({ weather: outside.sharpen(homeWeather) }), useWeather = () => outside.configure(config.liveWeather, homePlace);
const flightMap = {
  weather: (ids) => reports.get(ids),
  trail: () => ({ trail: flight.trail }),
  // The latest plan from SimBrief. One for another flight is left out when nobody asked for it.
  plan: async (quiet) => {
    if (!config.flight.simbrief) throw new Error('Add your SimBrief name in Settings, under Flight.');
    const plan = await fetchPlan(config.flight.simbrief);
    if (quiet === true && !flight.fits(plan)) { console.warn('flight: the latest SimBrief plan is for another flight'); return; }
    flight.setRoute(plan);
  },
  // Straight to an airport picked on the deck, from here or from where the flight began.
  to: (to) => {
    if (!spotOn(to)) { flight.setRoute(null); return; }
    const start = flight.trail[0], s = flight.state;
    if (!s.here) throw new Error('Start a flight first, then pick where you are going.');
    const text = (v) => String(v || '').slice(0, 40);
    flight.setRoute({ source: 'direct', flight: '', cruise: null, points: [{ id: '', name: '', lat: start[0], lon: start[1], alt: start[2] }, { id: text(to.id), name: text(to.name), lat: to.lat, lon: to.lon, alt: Number(to.alt) || 0 }] });
  },
  demo: async () => { await mood.demo(structuredClone(config.mood)); },
};
function startFlight() {
  flight.on('change', (state) => { push({ flight: state }); mood.update(state).catch((e) => console.warn('flight lights:', e.message)); });
  flight.on('route', (route) => push({ route: route && { ...route, marks: undefined } }));
  flight.on('boarded', () => { if (config.flight.simbrief && !flight.route) flightMap.plan(true).catch((e) => console.warn('flight:', e.message)); });
}

/* ---- The cabin crew and the copilot ---- */

// What the Fenix and PMDG aircraft say about their own switches. Undefined where the sim's own reading has to do.
function flown() {
  if (fenix.ready) {
    const v = fenix.values, at = (n) => Number(v[n]) || 0, flaps = Math.round(at('S_FC_FLAPS'));
    return { airbus: true, eng: at('S_ENG_MASTER_1') > 0.5 || at('S_ENG_MASTER_2') > 0.5, belts: at('S_OH_SIGNS') > 0.5, beacon: at('S_OH_EXT_LT_BEACON') > 0.5, strobe: at('S_OH_EXT_LT_STROBE') > 1.5 || at('S_OH_EXT_LT_LANDING_L') > 1.5, gear: at('S_MIP_GEAR') > 0.5, flaps: flaps === 4 ? 'full' : flaps, v1: at('N_MISC_PERF_TO_V1'), vr: at('N_MISC_PERF_TO_VR') };
  }
  if (pmdg.ready) {
    const v = pmdg.values, at = (n) => Number(v[n]) || 0, belts = at('COMM_FastenBeltsSelector');
    return { airbus: false, eng: at('ENG_StartLever_0') > 0.5 || at('ENG_StartLever_1') > 0.5, belts: belts === 1 ? undefined : belts > 1, beacon: at('LTS_AntiCollisionSw') > 0.5, strobe: at('LTS_PositionSw') > 1.5, gear: at('MAIN_GearLever') > 1.5, flaps: at('FLAPS'), v1: at('FMC_V1'), vr: at('FMC_VR') };
  }
  return null;
}
const crewLines = { ready: '' };
// The copilot's calls are made before the takeoff, so none of them comes late.
async function rehearse() {
  if (!config.crew.copilot || !flight.state.here) return;
  const lines = early(!!flown()?.airbus), key = JSON.stringify([lines, config.crew.engine, config.crew.model, config.crew.voices]);
  if (key === crewLines.ready) return;
  crewLines.ready = key;
  try { await voice.prepare('pilot', lines); deck.webContents.send('crew', { ready: lines }); } catch (e) { crewLines.ready = ''; console.warn('voice:', e.message); }
}
function useCrew() {
  crew.configure(config.crew);
  voice.configure({ engine: config.crew.engine, model: config.crew.model, ...config.crew.voices });
  rehearse();
}
function startCrew() {
  try { voice.setKey(safeStorage.decryptString(fs.readFileSync(voiceFile))); } catch { /* no key saved */ }
  crew.on('say', (line) => deck.webContents.send('crew', { say: line }));
  crew.on('music', (on) => deck.webContents.send('crew', { music: on }));
  crew.on('clap', () => deck.webContents.send('crew', { clap: true }));
  crew.on('state', (state) => push({ crew: state }));
  flight.on('change', (state) => { crew.flight = state; if (state.here && !crew.met) { crew.met = true; setTimeout(rehearse, 8000); } if (!state.here) crew.met = false; });
  flight.on('route', (route) => crew.setRoute(route)); flight.on('moved', () => crew.moved());
  fenix.on('ready', () => rehearse()); pmdg.on('state', () => rehearse());
  useCrew(); voice.tidy(); tunes.tidy(config.crew.songs);
}
const crewSetup = {
  sound: async ({ who, text }) => ({ data: await voice.say(who, text), problem: voice.problem }),
  play: (id) => { lastTouch = Date.now(); crew.play(String(id), true); },
  board: () => { lastTouch = Date.now(); if (crew.playing) crew.stop(); else { crew.start(); deck.webContents.send('crew', { music: true, asked: true }); } },
  set: (some) => { lastTouch = Date.now(); saveConfig({ ...config, crew: { ...config.crew, ...some } }); editor?.webContents.send('changed', config); },
  voices: async () => {
    const out = { windows: [], eleven: [], key: !!voice.key, error: '' };
    if (os.windows) out.windows = await voice.windowsVoices().catch((e) => { console.warn('voice:', e.message); return []; });
    if (voice.key) try { out.eleven = await voice.elevenVoices(); } catch (e) { out.error = e.message; }
    return out;
  },
  // The key is tried before it is kept. It never goes back to a window.
  key: async (key) => {
    key = String(key || '').trim();
    if (!/^[\w-]{20,200}$/.test(key)) throw new Error('That does not look like an ElevenLabs key.');
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows cannot store the key safely right now.');
    await voice.elevenVoices(key);
    voice.setKey(key); fs.writeFileSync(voiceFile, safeStorage.encryptString(key));
  },
  forget: () => { voice.setKey(''); fs.rmSync(voiceFile, { force: true }); saveConfig({ ...config, crew: { ...config.crew, engine: 'windows' } }); },
  song: async (id) => ({ data: await tunes.read(String(id)) }),
  'add-songs': async () => {
    const r = await dialog.showOpenDialog(editor, { title: 'Pick your boarding music', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Music', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus', 'webm'] }] });
    return r.canceled ? { songs: [], problems: [] } : tunes.add(r.filePaths, config.crew.songs.length);
  },
  setup: () => openEditor({ page: null, slot: null, settings: 'crew' }),
  portal: () => apps.open('https://elevenlabs.io/app/settings/api-keys'),
};

/* ---- Plugins ---- */

const elgatoDir = path.join(app.getPath('appData'), 'Elgato', 'StreamDeck', 'Plugins');
function startPlugins() {
  plugins.on('list', (list) => push({ plugins: list }));
  plugins.on('faces', (faces) => { for (const [id, f] of Object.entries(faces)) if (f) status.faces[id] = f; else delete status.faces[id]; broadcast('status', { facesChanged: faces }); });
  plugins.on('page', (news) => deck.webContents.send('plugin-page', news));
  plugins.on('notice', notice);
  protocol.handle('deck-plugin', pluginPages.serve(plugins, net));
  powerMonitor.on('resume', () => plugins.woke());
  plugins.setButtons(config.pages);
  Object.assign(status.faces, plugins.allFaces());
  showPlugins(status.page);
}
// What the editor and the deck may ask for.
const pluginDesk = {
  install: async () => {
    const r = await dialog.showOpenDialog(editor, { properties: ['openFile'], filters: [{ name: 'Plugins', extensions: ['streamDeckPlugin', 'deckPlugin', 'zip'] }] });
    return r.canceled ? {} : { name: await plugins.install(r.filePaths[0]) };
  },
  // Plugins that Elgato's app has on this PC.
  found: () => {
    let names = [];
    try { names = fs.readdirSync(elgatoDir).filter((n) => /\.sdPlugin$/i.test(n)); } catch { /* the app is not installed */ }
    return { found: names.map((n) => { const id = n.replace(/\.sdPlugin$/i, ''); try { const p = readPlugin(path.join(elgatoDir, n)); return { id, name: p.name, version: p.version, icon: p.icon, have: plugins.all.get(id)?.version === p.version && !!p.version }; } catch (e) { return { id, name: id, note: e.message }; } }) };
  },
  bring: async (id) => {
    const name = fs.readdirSync(elgatoDir).find((n) => n.replace(/\.sdPlugin$/i, '') === id && /\.sdPlugin$/i.test(n));
    if (!name) throw new Error('That plugin is gone.');
    return { name: await plugins.copy(path.join(elgatoDir, name)) };
  },
  example: async () => ({ name: await plugins.copy(path.join(__dirname, 'example/starter.deckPlugin')) }),
  folder: async () => { fs.mkdirSync(plugins.root, { recursive: true }); await apps.open(plugins.root); },
  guide: () => apps.open('https://github.com/majorhavoc257/side-panel-deck/blob/main/docs/PLUGINS.md'),
  reload: () => plugins.reload(),
  turn: ({ id, on }) => plugins.turn(id, on === true),
  remove: (id) => plugins.remove(id),
  settings: (id) => ({ settings: plugins.settings(String(id)) }),
  save: ({ id, settings }) => plugins.save(String(id), settings),
  inspect: (id) => plugins.inspect(id),
  page: ({ plugin, page, data }) => { lastTouch = Date.now(); plugins.toPage(plugin, page, data); },
  touch: () => { lastTouch = Date.now(); },
};

/* ---- Settings ---- */

const own = () => Object.fromEntries(PRIVATE.map((k) => [k, config[k]]));
// Puts another layout in place, but keeps what belongs to this PC.
function takeLayout(next) {
  undo.length = 0;
  saveConfig({ ...next, ...own(), added: [...new Set([...config.added, ...next.added])] });
  return config;
}
/* ---- Discord ---- */

function startDiscord() {
  try { status.rooms = JSON.parse(fs.readFileSync(roomsFile, 'utf8')).filter((r) => isId(r?.id)).slice(0, 8); } catch { /* none yet */ }
  discord.on('change', (state) => {
    push({ discord: state });
    if (state.status === 'ready' && !config.added.includes('discord')) { saveConfig(withDiscord(config)); editor?.webContents.send('changed', config); }
  });
  discord.on('note', async ({ icon, ...note }) => {
    if (!config.discord.notes) return;
    if (!config.discord.words) note.body = 'New message';
    deck.webContents.send('note', { ...note, picture: await notePicture(icon) });
  });
  discord.on('tokens', (tokens) => {
    if (!tokens) { fs.rmSync(discordFile, { force: true }); return; }
    if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(discordFile, safeStorage.encryptString(JSON.stringify(tokens)));
  });
  discord.on('channel', (room) => {
    push({ rooms: [room, ...status.rooms.filter((r) => r.id !== room.id)].slice(0, 8) });
    fs.writeFile(roomsFile, JSON.stringify(status.rooms), () => {});
  });
  let tokens = null;
  try { tokens = JSON.parse(safeStorage.decryptString(fs.readFileSync(discordFile))); } catch { /* not signed in */ }
  discord.wantNotes = config.discord.notes;
  discord.configure(config.discord.id, tokens);
}
const discordSetup = {
  portal: () => apps.open('https://discord.com/developers/applications'),
  id: (id) => {
    id = String(id).trim();
    if (!isId(id)) throw new Error('That is not a Client ID. It is a number with 18 or 19 digits.');
    if (id === config.discord.id && discord.tokens) return;
    discord.forget();
    config.discord.id = id; saveConfig(config);
    discord.configure(id);
  },
  login: () => discord.login(),
  notes: async (on) => {
    if (on) await discord.allowNotes(); else discord.wantNotes = false;
    config.discord.notes = on === true; saveConfig(config);
  },
  read: (channel) => discord.read(channel),
  lend: (seconds) => discord.lend(Math.min(90, Number(seconds) || 0)),
  forget: () => { discord.forget(); discord.configure(config.discord.id); },
  servers: () => discord.servers(),
  rooms: (server) => discord.rooms(server),
  lately: () => discord.inside(status.rooms.slice(0, 3)),
  icon: (server) => discord.serverIcon(server),
};
/* ---- Spotify: which playlist, and what comes next ---- */

function startSpotify() {
  upNext.on('change', (queue) => push({ queue }));
  spotify.on('change', (state) => push({ spotify: state }));
  spotify.on('tokens', (tokens) => {
    if (!tokens) { fs.rmSync(spotifyFile, { force: true }); return; }
    if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(spotifyFile, safeStorage.encryptString(JSON.stringify(tokens)));
  });
  let tokens = null;
  try { tokens = JSON.parse(safeStorage.decryptString(fs.readFileSync(spotifyFile))); } catch { /* not signed in */ }
  spotify.configure(config.spotify.id, tokens);
}
const spotifySetup = {
  portal: () => apps.open('https://developer.spotify.com/dashboard'),
  id: (id) => {
    id = String(id).trim();
    if (!isClientId(id)) throw new Error('That is not a Client ID. It has 32 letters and numbers.');
    if (id === config.spotify.id && spotify.tokens) return;
    spotify.forget();
    config.spotify.id = id; saveConfig(config);
    spotify.configure(id);
  },
  login: () => spotify.login(apps.open),
  forget: () => spotify.forget(),
};
function readToken() {
  try { return safeStorage.decryptString(fs.readFileSync(tokenFile)); } catch { return ''; }
}
function saveConfig(next) {
  config = clean(next);
  store.save(config);
  link.set(config.link); tablet.set(config.tablet.on); walls.configure(config.saver.walls);
  ha.setGroups(config.groups);
  mood.configure(config.mood); useCrew();
  house.configure(config.door, config.today);
  watchHome(); watchPc(); watchQueue(); useWeather();
  plugins.setButtons(config.pages); showPlugins(status.page);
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
  const { display, keepMouseOut, ...rest } = own();
  Object.assign(next, rest); // not Claude's to change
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
    discord: { status: status.discord.status, message: status.discord.message, inCall: !!status.discord.channel, people: status.discord.people.length }, // no names
    pc: { ...status.pc, watching: pc.watching }, weather: status.weather && { name: status.weather.name, sky: status.weather.sky, temp: status.weather.temp, days: status.weather.daily.length, hours: status.weather.hourly.length }, outside: outside.report(), sensors: Object.keys(status.readings).length, landings: landings.list.length, backups: store.list().length,
    upNext: upNext.report(),
    plugins: status.plugins.map((p) => ({ id: p.id, version: p.version, state: p.state, note: p.note, buttons: p.actions.length })),
    crew: { ...status.crew, voice: config.crew.engine, keySaved: fs.existsSync(voiceFile), problem: voice.problem },
    normalScreens: walls.report(),
    flightBag: { on: !!tablet.server, port: tablet.port, error: tablet.error, allowed: tablet.devices.length, open: [...tablet.clients].map((c) => ({ device: c.device.name, page: c.page })), screens: cast.windows() },
    update: status.update, sim: status.sim, chaseplane: { ...status.chase, views: status.chase.views.map((v) => [v.name, v.mode, v.theme, v.pos]) }, flight: { ...status.flight, lat: undefined, lon: undefined, route: status.route && { from: status.route.points[0].id, to: status.route.points.at(-1).id, source: status.route.source, points: status.route.points.length } }, flightLights: { on: config.mood.on, lights: config.mood.lights.length, running: mood.running }, fenix: fenix.report(), b737: { ...pmdg.report(), setup: status.b737.setup }, ecam: ecam.report(), startsWithWindows: app.getLoginItemSettings().openAtLogin,
    settings: { motion: config.motion, theme: config.theme, visual: config.visual, look: config.look, saver: config.saver, sounds: config.sounds, onTop: config.onTop, keepMouseOut: config.keepMouseOut, display: config.display },
  }),
  logs: ({ count = 100 }) => log.lines.slice(-Math.min(400, count)),
  screenshot: async ({ window = 'deck' }) => {
    const win = window === 'editor' ? editor : deck;
    if (!win) throw new Error('The editor is not open');
    // Messages from other people are not for Claude.
    if (win === deck) await win.webContents.executeJavaScript('window.hideNote && window.hideNote()').catch(() => {});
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
    if (!PRESSABLE.includes(key.action?.type)) throw new Error(`"${key.label}" presses keys, types, opens files, controls Discord or runs several steps. Ask the person to tap it on the screen.`);
    try { await perform(key.action); } catch (e) { fail(key.label, e); throw e; }
    return { pressed: key.label };
  },
  set_button: ({ page, slot, button }) => change((c) => {
    const p = c.pages.find((x) => x.id === findPage(page).id);
    if (slot >= p.columns * p.rows) throw new Error(`${p.name} has slots 0 to ${p.columns * p.rows - 1}`);
    if (!button) { delete p.keys[slot]; return { cleared: slot }; }
    const { image, ...rest } = button;
    p.keys[slot] = { icon: 'circle-dot', ...p.keys[slot], ...rest };
    if (rest.action && !rest.show) delete p.keys[slot].show; // a button either does something or shows something
    if (rest.show) p.keys[slot].action = null;
    return { slot, button: p.keys[slot].label };
  }),
  update_page: ({ page, changes }) => change((c) => {
    const p = c.pages.find((x) => x.id === findPage(page).id);
    for (const k of ['name', 'icon', 'header', 'columns', 'rows', 'fader', 'openWith', 'follow', 'hidden', 'group']) if (k in changes) p[k] = changes[k];
    return plain(p);
  }),
  update_settings: ({ changes }) => change((c) => {
    for (const k of ['motion', 'onTop', 'display', 'saver', 'sounds']) if (k in changes) c[k] = changes[k] && typeof changes[k] === 'object' ? { ...c[k], ...changes[k] } : changes[k];
    if (changes.theme) Object.assign(c.theme, changes.theme);
  }),
  undo: () => {
    const last = undo.pop();
    if (!last) throw new Error('Nothing to undo');
    const { display, keepMouseOut, ...rest } = own();
    saveConfig({ ...last, ...rest });
    editor?.webContents.send('changed', config);
  },
};
const link = new Link(app.getPath('userData'), linkMethods);

/* ---- Now playing ---- */

const sameSong = (a, b) => a?.title === b?.title && a?.artist === b?.artist;
function onSong(m) {
  if (m?.app === 'local.sidepaneldeck') m = null;
  if (!m) { push({ media: null }); watchQueue(); return; }
  const had = sameSong(m, status.media) ? status.media : null;
  let { art } = m, artFrom = art ? 'player' : null, blank = false;
  if (art === undefined) ({ art = null, artFrom = null } = had || {});
  else if (art && covers.isApple(m.app)) {
    const img = nativeImage.createFromDataURL(art);
    blank = !img.isEmpty() && covers.isFlat(img.resize({ width: 24, height: 24 }).toBitmap());
    if (blank) ({ art = null, artFrom = null } = had || {});
  }
  push({ media: { ...m, art, artFrom } });
  watchQueue();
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
  if (status.discord.channel) return; // Discord may undo a mute made here when the deck restarts
  if (status.sim.connected || editor || held.size || Date.now() - lastTouch < 60000) return;
  applyUpdate();
}

// Everything a window can ask for. Kept by name too, so a tablet can use the ones it is allowed.
const doors = {};
const serve = (channel, fn) => { doors[channel] = fn; ipcMain.handle(channel, fn); };
serve.quietly = (channel, fn) => { doors[channel] = fn; ipcMain.on(channel, fn); };
function wire() {
  serve('load', () => ({
    wallSky: walls.sky,
    config, status, version, hasToken: fs.existsSync(tokenFile), startup: app.getLoginItemSettings().openAtLogin,
    size: (({ width, height }) => ({ width, height }))(deck.getBounds()),
    displays: screen.getAllDisplays().map((d, i) => ({ id: d.id, deck: d.id === deckDisplay()?.id, label: `${d.label || `Display ${i + 1}`} (${Math.round(d.size.width * d.scaleFactor)}×${Math.round(d.size.height * d.scaleFactor)})` })),
  }));
  serve('save', (_e, next) => { undo.length = 0; saveConfig(next); }); // hand edits must not be undone by Claude
  serve('test', (_e, action) => perform(action).then(() => null, (e) => e.message));
  serve('apps', () => apps.listApps());
  serve('app-icon', (_e, name) => apps.appIcon(name));
  serve('pick-file', async (_e, kind) => {
    const r = await dialog.showOpenDialog(editor, { properties: ['openFile'], ...(kind === 'sound' ? { filters: [{ name: 'Sounds', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus', 'webm'] }] } : {}) });
    return r.canceled ? null : { path: r.filePaths[0], icon: await apps.fileIcon(r.filePaths[0]) };
  });
  serve('ha-token', (_e, { url, token }) => {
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
  serve('startup', (_e, on) => app.setLoginItemSettings({ openAtLogin: !!on }));
  serve.quietly('key', (_e, k) => onKey(k));
  serve.quietly('fenix', (_e, a) => onFenixTouch(a));
  serve.quietly('b737', (_e, a) => on737Touch(a));
  serve.quietly('ecam', (_e, on) => wantEcam('deck', on === true));
  serve.quietly('fader', (_e, f) => onFader(f));
  serve.quietly('volume', (_e, v) => { lastTouch = Date.now(); if (Number.isFinite(v)) setVolume(Math.round(Math.min(100, Math.max(0, v)))); });
  serve('light', (_e, id) => { openLight = id || null; return id ? ha.card(id) : null; });
  serve.quietly('adjust', (_e, { id, change: c }) => { lastTouch = Date.now(); mood.touched(id); if (c && typeof c === 'object') ha.adjust(id, c).catch((e) => fail('light', e)); });
  serve('group', (_e, g) => saveGroup(g));
  serve.quietly('page', (_e, id) => { releaseAll(); setPage(id); });
  serve.quietly('mixer', (_e, { id, level, mute, output }) => {
    lastTouch = Date.now();
    try { if (output) pc.setOutput(output); else if (level !== undefined) pc.setLevel(id, level); else pc.setMute(id, mute === true); } catch (e) { fail('mixer', e); }
  });
  serve('discord', async (_e, { what, value }) => {
    if (!Object.hasOwn(discordSetup, what)) return {};
    try { return { list: await discordSetup[what](value) }; } catch (e) { console.warn('discord:', e.message); return { error: e.message }; }
  });
  serve('spotify', async (_e, { what, value }) => {
    if (!Object.hasOwn(spotifySetup, what)) return {};
    try { await spotifySetup[what](value); return {}; } catch (e) { console.warn('spotify:', e.message); return { error: e.message }; }
  });
  serve('crew', async (_e, { what, value }) => {
    if (!Object.hasOwn(crewSetup, what)) return {};
    try { return (await crewSetup[what](value)) || {}; } catch (e) { console.warn('crew:', e.message); return { error: e.message }; }
  });
  serve.quietly('open-queue', () => appleQueue.open());
  serve('play-queued', (_e, { index, title }) => { lastTouch = Date.now(); return upNext.play(Number(index), String(title)); });
  serve('board', async (_e, { what, value }) => {
    try {
      if (what === 'list') return { clips: clips(config.board) };
      if (what === 'clip') { lastTouch = Date.now(); return { data: clip(config.board, String(value)) }; }
      if (what === 'cable') { apps.open('https://vb-audio.com/Cable/'); return {}; }
      if (what === 'folder') { const r = await dialog.showOpenDialog(editor, { properties: ['openDirectory'] }); return r.canceled ? {} : { dir: r.filePaths[0], count: clips({ dir: r.filePaths[0] }).length }; }
      return {};
    } catch (e) { console.warn('soundboard:', e.message); return { error: e.message }; }
  });
  // A view dragged to another place on the plan. Without an id the aircraft goes back to the automatic places.
  serve.quietly('chase-spot', (_e, { aircraft, id, at } = {}) => {
    lastTouch = Date.now();
    if (typeof aircraft !== 'string' || aircraft === '__proto__') return;
    const next = structuredClone(config), spots = next.chase.spots;
    if (id) spots[aircraft] = { ...spots[aircraft], [String(id)]: at }; else delete spots[aircraft];
    saveConfig(next);
  });
  serve.quietly('lava', (_e, id) => { lastTouch = Date.now(); const next = structuredClone(config); next.saver.lava = String(id); saveConfig(next); });
  serve('flight', async (_e, { what, value }) => {
    lastTouch = Date.now();
    if (!Object.hasOwn(flightMap, what)) return {};
    try { return (await flightMap[what](value)) || {}; } catch (e) { console.warn('flight:', e.message); return { error: e.message }; }
  });
  serve('plugins', async (_e, { what, value }) => {
    if (!Object.hasOwn(pluginDesk, what)) return {};
    try { return (await pluginDesk[what](value)) || {}; } catch (e) { console.warn('plugins:', e.message); return { error: e.message }; }
  });
  serve('house', async (_e, { what, value }) => {
    if (!Object.hasOwn(atHome, what)) return {};
    try { return (await atHome[what](value)) || {}; } catch (e) { if (what !== 'snap') console.warn('home:', e.message); return { error: e.message }; }
  });
  serve.quietly('person', (_e, { id, ...how }) => { lastTouch = Date.now(); discord.tune(id, how).catch((e) => fail('discord', e)); });
  serve('face', (_e, who) => face(who || {}));
  serve.quietly('preview-startup', () => { showDeck(); deck.webContents.send('startup'); });
  serve('preview-walls', (_e, sky) => walls.open({ sky: String(sky || ''), trying: true }));
  serve.quietly('wall', (e, what) => { if (what && typeof what === 'object') walls.picture = what; else if (what === 'ready') walls.show(e.sender); else if (what === 'broken') { walls.fail('This PC could not draw it.'); notice('The weather screensaver could not be drawn on your other screens.'); } else if (walls.ready) walls.close(); });
  serve.quietly('preview-saver', (_e, sky) => { showDeck(); deck.webContents.send('saver', String(sky || '')); });
  serve.quietly('seek', (_e, s) => { lastTouch = Date.now(); if (Number.isFinite(s) && s >= 0) music.say(`seek ${s.toFixed(1)}`); });
  serve.quietly('do', (_e, action) => { lastTouch = Date.now(); perform(action).catch((e) => fail('button', e)); });
  serve('lyrics', async () => {
    if (!config.look.lyrics || !status.media) return { error: 'off' };
    try { return (await lyrics.find(status.media)) || { error: 'none' }; } catch (e) { console.warn('lyrics:', e.message); return { error: 'offline' }; }
  });
  serve('program-icon', (_e, id) => { const a = status.pc.apps.find((x) => x.id === id); return a?.path ? apps.fileIcon(a.path) : null; });
  serve('landings', () => landings.list.slice(-60).reverse());
  serve('sensors', () => ({ sensors: ha.sensors(), weathers: ha.weathers() }));
  serve('programs', () => [...os.runningPrograms()].sort());
  serve('backups', (_e, make) => { if (make) store.backup('manual'); return store.list(); });
  serve('restore', (_e, name) => { const next = store.read(name); store.backup('before-restore'); return takeLayout(next); });
  serve('export', async (_e, pageId) => {
    const page = pageId && config.pages.find((p) => p.id === pageId);
    const r = await dialog.showSaveDialog(editor, { defaultPath: `${page ? page.name : 'Side Panel Deck'}.deck.json`, filters: [{ name: 'Deck layout', extensions: ['json'] }] });
    if (r.canceled) return null;
    const rest = Object.fromEntries(Object.entries(config).filter(([k]) => k !== 'added' && !PRIVATE.includes(k))); // addresses and permissions stay on this PC
    fs.writeFileSync(r.filePath, JSON.stringify(page ? { deckPage: page } : { deck: rest }, null, 2));
    return r.filePath;
  });
  serve('import', async () => {
    const r = await dialog.showOpenDialog(editor, { properties: ['openFile'], filters: [{ name: 'Deck layout', extensions: ['json'] }] });
    if (r.canceled) return null;
    try {
      if (fs.statSync(r.filePaths[0]).size > 60e6) throw new Error('too big');
      const file = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
      if (file.deckPage) return { page: clean({ pages: [file.deckPage] }).pages[0] };
      store.backup('before-import');
      return { config: takeLayout(clean(file.deck || file)) };
    } catch { return { error: 'That file is not a deck layout.' }; }
  });
  serve('update', (_e, what) => (what === 'install' ? applyUpdate() : updater.check(config.update.repo)));
  serve('update-page', () => { if (status.update.page) return apps.open(status.update.page); });
  serve('tablet', async (_e, { what, value }) => {
    if (what === 'state') return { ...tablet.state(), codes: tablet.state().urls.map(drawQr) };
    if (what === 'allow') { tablet.settle(value?.yes === true, false, value?.id); return {}; }
    if (what === 'forget') tablet.forget(String(value));
    return {};
  });
  serve.quietly('edit', (_e, s) => openEditor(s));
  serve.quietly('show-deck', showDeck);
}

/* ---- The weather screensaver on the normal screens ---- */

const walls = new Walls({
  electron: { screen, powerMonitor }, os, skip: () => deckDisplay()?.id,
  open: (options) => { const win = new BrowserWindow({ ...options, webPreferences: web }); lockDown(win); return win; },
  busy: () => ({ sim: status.sim.connected, call: !!status.discord.channel }),
});

/* ---- The flight bag: the deck on a tablet ---- */

// These pages belong to the deck itself: a plugin's page runs in Electron, and the soundboard and the lamp change what the deck does.
const NOT_ON_TABLETS = ['plugin', 'board', 'lava'];
// What a tablet may do. Settings, files, sign-ins and the editor stay on the PC. `true` allows all of it, a list names the parts.
const TABLET_MAY = {
  key: true, fader: true, volume: true, fenix: true, b737: true, mixer: true, adjust: true, group: true, person: true, face: true, seek: true, lyrics: true, landings: true, 'program-icon': true, 'open-queue': true, 'play-queued': true,
  do: ['media', 'mute', 'discord', 'chase', 'output'], discord: ['read', 'servers', 'rooms', 'lately', 'icon'], crew: ['sound', 'play', 'board'], flight: ['weather', 'trail', 'plan', 'to'], house: ['sources', 'snap', 'refresh', 'done', 'got'],
};
// What a button types stays on the PC: it may be a password, and the tablet only sends which button was touched.
const untyped = (pages) => JSON.parse(JSON.stringify(pages, (_k, v) => (v?.type === 'text' && 'text' in v ? { ...v, text: '' } : v)));
const tabletConfig = () => ({
  ...config, pages: untyped([...config.pages.filter((p) => !NOT_ON_TABLETS.includes(p.header)), ...[MAP_PAGE, A320_PAGE, B737_PAGE].filter((p) => !config.pages.some((x) => x.header === p.header)).map((p) => ({ ...p, hidden: true }))]), startup: 'off', saver: { ...config.saver, after: 0 },
  ha: { ...config.ha, url: config.ha.url ? 'set' : '' }, discord: { ...config.discord, id: config.discord.id ? 'set' : '' }, spotify: { id: config.spotify.id ? 'set' : '' }, flight: { simbrief: config.flight.simbrief ? 'set' : '' }, board: { ...config.board, dir: '' },
});
// Left out: updates, which are the PC's own business, and where programs are on its disk.
function tabletStatus({ update, ...rest }) { return Object.keys(rest).length ? { ...rest, ...(rest.pc ? { pc: { ...rest.pc, apps: rest.pc.apps.map(({ path: file, ...a }) => a) } } : {}) } : null; }

const ecamFor = new Set(); // who has the ECAM on screen
function wantEcam(who, on) { if (on) ecamFor.add(who); else ecamFor.delete(who); ecam.watch(ecamFor.size > 0 && fenix.ready); }

async function fromTablet(client, channel, value) {
  switch (channel) {
    case 'ping': return true;
    case 'log': if ((client.said = (client.said || 0) + 1) < 60) log.add(client.device.name, [String(value).slice(0, 300)]); return;
    case 'load': return { config: tabletConfig(), status: { ...tabletStatus(status), page: client.page || status.page, update: { status: 'current', message: '' } }, version };
    case 'page': client.page = String(value); watchPc(); watchQueue(); watchChase(); return;
    case 'light': client.light = value || null; return value ? ha.card(value) : null;
    case 'ecam': wantEcam(client.id, value === true); return;
    case 'edit': client.send('notice', 'Change buttons and settings in the editor on the PC.'); return;
    case 'screens': return cast.windows();
    case 'cast': if (value?.stop) cast.shut(client, String(value.id)); else if (value?.answer) cast.reply(client, String(value.id), value.answer); else await cast.open(client, String(value?.id), value?.as); return;
  }
  const may = Object.hasOwn(TABLET_MAY, channel) && TABLET_MAY[channel];
  if (!may || (Array.isArray(may) && !may.includes(channel === 'do' ? value?.type : value?.what))) { if (channel === 'house' && value?.what === 'stream') return {}; throw new Error('Only the deck itself can do that.'); }
  if (channel === 'key') {
    const key = config.pages.find((p) => p.id === value?.page)?.keys[value?.slot], action = value?.phase === 'second' ? key?.hold : key?.action;
    if (action?.type === 'page') { if (value.phase !== 'up') client.send('page', action.page); return; } // turns this tablet's page, not the deck's
    const id = `${value?.page}/${value?.slot}`;
    if (value?.phase === 'down') client.held.set(id, value); else if (value?.phase === 'up') client.held.delete(id);
  }
  if (channel === 'fenix' || channel === 'b737') { if (value?.do === 'down') client.down.set(`${channel} ${value.name}`, [channel, value.name]); else if (value?.do === 'up') client.down.delete(`${channel} ${value.name}`); }
  return doors[channel](null, value);
}
// A tablet that drops out lets go of everything it was holding.
function tabletGone(client) {
  for (const k of client.held.values()) onKey({ ...k, phase: 'up' });
  for (const [channel, name] of client.down.values()) doors[channel](null, { do: 'up', name });
  wantEcam(client.id, false); cast.leave(client);
  watchPc(); watchQueue(); watchChase();
}
const cast = new Cast({ electron: { BrowserWindow, session }, send: (client, news) => client.send('cast', news) });
const tablet = new Tablet({ dir: app.getPath('userData'), answer: fromTablet });
tablet.on('out', tabletGone);
tablet.on('ask', (ask) => { if (ask) showDeck(); deck.webContents.send('guest', ask); });
tablet.on('change', () => editor?.webContents.send('status', { tablet: Date.now() }));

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
  link.set(config.link); tablet.set(config.tablet.on);
  walls.configure(config.saver.walls); walls.start();
  buildTray();
  for (const e of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(e, () => setTimeout(placeDeck, 500));

  ha.on('status', (s) => push({ ha: s }));
  ha.on('entities', (changed) => {
    for (const [id, s] of Object.entries(changed)) if (s) status.entities[id] = s; else delete status.entities[id];
    broadcast('status', { changed });
  });
  ha.on('light', showLight);
  ha.on('weather', (w) => { homeWeather = w; showWeather(); });
  ha.on('place', (p) => { homePlace = p; useWeather(); });
  outside.on('change', showWeather); outside.on('problem', (p) => log.add('weather', [p]));
  powerMonitor.on('resume', () => setTimeout(() => outside.check(), 15000));
  ha.on('reading', (readings) => { Object.assign(status.readings, readings); broadcast('status', { readings: status.readings }); });
  ha.setGroups(config.groups);
  mood.configure(config.mood);
  startHouse();
  watchHome();
  ha.configure(config.ha.url, readToken());

  startDiscord();
  startSpotify();
  startPlugins();

  startFlight(); startCrew();
  sim.on('attached', (handle) => { fenix.attach(handle); pmdg.attach(handle); landings.attach(handle); flight.attach(handle); crew.attach(handle); });
  landings.on('landing', (landing) => { push({ landing }); both('landed', landing); mood.landed().catch(() => {}); crew.landed(landing); });
  fenix.on('ready', onFenix);
  pmdg.on('state', on737);
  pmdg.on('values', (v) => { Object.assign(status.b737.values, v); broadcast('status', { b737Values: v }); });
  pmdg.on('cdu', (cdu) => push({ b737: { ...status.b737, cdu } }));
  fenix.on('values', (v) => { Object.assign(status.fenix.values, v); broadcast('status', { fenixValues: v }); });
  fenix.on('ready', (ready) => { if (!ready) { ecamFor.clear(); ecam.watch(false); } });
  ecam.on('change', (now) => push({ ecam: now }));
  fenix.on('mcdu', (mcdu) => push({ fenix: { ...status.fenix, mcdu } }));
  chase.on('change', (state) => push({ chase: state }));
  sim.on('connected', (connected) => {
    chase.want('sim', connected);
    if (!connected) { fenix.detach(); pmdg.detach(); landings.detach(); flight.detach(); crew.detach(); } push({ sim: { connected, values: {} } }); if (connected) deck.webContents.send('power-up'); });
  sim.on('value', (v) => { Object.assign(status.sim.values, v); broadcast('status', { simValues: v }); });
  sim.start();

  updater.on('state', (update) => push({ update }));
  setTimeout(() => updater.confirm(), 20000);
  const look = () => { if (config.update.auto) updater.check(config.update.repo); };
  setTimeout(look, 15000); setInterval(look, 30 * 60000); setInterval(maybeUpdate, 15000);

  for (const kind of ['apps', 'outputs', 'stats', 'gpu']) pc.on(kind, (data) => push({ pc: { ...status.pc, [kind]: data } }));
  pc.on('peaks', (peaks) => both('peaks', peaks));
  pc.on('front', onFront);
  pc.start(); watchPc();
  music = watchNowPlaying(onSong);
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
let restored = false;
app.on('before-quit', (e) => {
  if (mood.running && !restored) { // the room goes back to how it was first
    e.preventDefault(); restored = true;
    Promise.race([mood.stop(), new Promise((r) => setTimeout(r, 3000))]).catch(() => {}).then(() => app.quit());
    return;
  }
  quitting = true; plugins.close(); house.stop(); releaseAll(); music?.stop(); pc.stop(); upNext.stop(); discord.stop(); chase.close(); ha.disconnect(); fenix.detach(); pmdg.detach(); ecam.watch(false); sim.stop(); link.stop(); cast.close(); tablet.set(false); walls.stop();
});
