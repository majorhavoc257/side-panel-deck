// The weather screensaver on the PC's normal screens: one window over each, put up when nobody has touched the PC for a while.
const { EventEmitter } = require('events');
const path = require('path');

const STIR = 12; // how many pixels the mouse has to travel, so a bumped desk wakes nothing

// Why the screens should be left alone right now, or null.
function reason({ sim, call, needed, full }) {
  if (sim) return 'Flight Simulator is open';
  if (call) return 'you are in a call';
  if (needed) return 'a program keeps the screen on, such as a video';
  return full ? 'a program fills the screen' : null;
}
// Did somebody come back? `first` is how things were when the screensaver came up, `last` a moment ago.
function stirred(first, last, now) {
  const far = Math.hypot(now.x - first.x, now.y - first.y), still = now.x === last.x && now.y === last.y;
  return far > STIR || (now.tick !== last.tick && still); // input without the mouse moving is a key, a click or a touch
}

// Emits 'change' when it comes up or goes away.
class Walls extends EventEmitter {
  constructor({ electron, os, open, busy, skip }) { super(); Object.assign(this, { ...electron, os, openWindow: open, busy, skip, windows: [], settings: { after: 0, skip: [] }, sky: '', why: null, problem: '', since: 0, locked: false }); }

  start() {
    this.timer = setInterval(() => this.look(), 1000);
    this.powerMonitor.on('lock-screen', () => { this.locked = true; this.close(); });
    this.powerMonitor.on('unlock-screen', () => { this.locked = false; });
    for (const e of ['suspend', 'resume', 'shutdown']) this.powerMonitor.on(e, () => this.close());
    for (const e of ['display-added', 'display-removed', 'display-metrics-changed']) this.screen.on(e, () => this.close());
  }
  configure(settings) { this.settings = settings; if (!settings.after && !this.trying) this.close(); }
  get on() { return this.windows.length > 0; }
  report() { return { on: this.on, screens: this.screens().length, after: this.settings.after, waitingFor: this.why, picture: this.picture || null, problem: this.problem }; }

  screens(all = false) { const deck = this.skip(); return this.screen.getAllDisplays().filter((d) => d.id !== deck && (all || !this.settings.skip.includes(d.id))); }
  now() { const { x, y } = this.screen.getCursorScreenPoint(); return { x, y, tick: this.os.lastInput() }; }

  look() {
    const { after } = this.settings;
    if (this.on) { if (!this.trying && this.busy().sim) this.close(); return; }
    if (!after || this.locked || this.powerMonitor.getSystemIdleTime() < after * 60) { this.why = null; return; }
    this.why = reason({ ...this.busy(), needed: this.os.screenNeeded(), full: this.os.fullScreen() });
    if (!this.why) this.open();
  }
  // `sky`: the weather to try out. `trying`: asked for from Settings, so nothing holds it back.
  open({ sky = '', trying = false } = {}) {
    this.close();
    const places = this.screens(); if (!places.length) return false;
    Object.assign(this, { sky, trying, problem: '', before: this.os.front(), ready: 0 });
    this.windows = places.map((d) => {
      const win = this.openWindow({ x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height, frame: false, thickFrame: false, roundedCorners: false, resizable: false, movable: false, minimizable: false, skipTaskbar: true, show: false, opacity: 0, backgroundColor: '#000000', title: 'Weather screensaver' });
      win.setAlwaysOnTop(true, 'screen-saver');
      win.on('closed', () => { if (this.windows.includes(win)) this.close(); });
      win.webContents.on('render-process-gone', () => this.close());
      win.loadFile(path.join(__dirname, '../ui/wall.html'));
      return Object.assign(win, { place: d.bounds });
    });
    this.emit('change', true);
    return true;
  }
  // A window has its first picture, so it can come up.
  show(contents) {
    const win = this.windows.find((w) => w.webContents === contents); if (!win || win.isVisible()) return;
    win.setBounds(win.place); win.showInactive(); win.setBounds(win.place); // again, because the first call can use another screen's scaling
    let level = 0; const fade = setInterval(() => { if (win.isDestroyed()) { clearInterval(fade); return; } level = Math.min(1, level + 0.05); win.setOpacity(level); if (level === 1) clearInterval(fade); }, 40);
    if (this.ready++) return;
    win.focus(); // a key pressed to come back then does nothing in the program behind it
    setTimeout(() => this.watch(win), 1200); // time to let go of the mouse
  }
  watch(win) {
    if (!this.windows.includes(win)) return;
    const first = this.now(); let last = first;
    clearInterval(this.watching);
    this.watching = setInterval(() => { const now = this.now(); if (stirred(first, last, now)) this.close(); last = now; }, 120);
  }
  // The graphics card cannot draw it: give up until the settings change or the deck restarts.
  fail(text) { this.problem = text; this.settings = { ...this.settings, after: 0 }; this.close(); }
  close() {
    clearInterval(this.watching);
    if (!this.on) return;
    const list = this.windows, had = list.some((w) => !w.isDestroyed() && w.isFocused()); this.windows = []; this.trying = false;
    if (had) this.os.bringBack(this.before);
    for (const w of list) if (!w.isDestroyed()) w.destroy();
    this.emit('change', false);
  }
  stop() { clearInterval(this.timer); this.close(); }
}
module.exports = { Walls, reason, stirred };
