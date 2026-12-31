// Live pictures of the simulator's own windows for a tablet: the displays that are popped out of the cockpit, and the main view.
// A hidden window does the capturing and sends each one straight to the tablet as video. It only exists while a tablet is watching.
const path = require('path');
const os = require('./win32');

const SIM = /^flightsimulator(2024)?\.exe$/i;
const MAIN = /^Microsoft Flight Simulator/i;

// The simulator's windows: popped-out displays first, from left to right, then the main view.
function simWindows(all = os.windowsOf(SIM)) {
  const out = all.filter((w) => w.w >= 80 && w.h >= 80).map((w) => ({ id: `window:${w.hwnd}:0`, name: w.title, main: MAIN.test(w.title), w: w.inside?.[0] || w.w, h: w.inside?.[1] || w.h, x: w.x, y: w.y }));
  // If no title says which one is the main view, it is the biggest.
  if (out.length && !out.some((w) => w.main)) out.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a)).main = true;
  out.sort((a, b) => a.main - b.main || a.x - b.x || a.y - b.y);
  return out.map(({ x, y, ...w }) => w);
}

class Cast {
  constructor({ electron, send, list = simWindows }) { Object.assign(this, { ...electron, send, list, watchers: new Map(), next: null, sources: [] }); }

  windows() { try { this.sources = this.list(); } catch (e) { console.warn('live screens:', e.message); this.sources = []; } return this.sources; }

  window() {
    if (this.win) return this.ready;
    const session = this.session.fromPartition('cast'); // a session of its own, because the deck's one always answers with the whole screen
    session.setDisplayMediaRequestHandler((_req, reply) => { const id = this.next; this.next = null; if (id) reply({ video: { id, name: 'screen' } }); else reply({}); });
    const win = this.win = new this.BrowserWindow({ show: false, width: 320, height: 240, webPreferences: { session, preload: path.join(__dirname, '../cast-preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.on('render-process-gone', () => this.close());
    win.webContents.ipc.handle('cast-want', (_e, id) => { this.next = this.sources.some((w) => w.id === id) ? id : null; });
    win.webContents.ipc.on('cast-out', (_e, key, news) => { const w = this.watchers.get(key); if (w) this.send(w.client, { ...news, id: w.id }); });
    this.ready = win.loadFile(path.join(__dirname, '../ui/cast.html'));
    return this.ready;
  }
  // `as`: 'video', or 'stills' for a tablet that cannot play the video.
  async open(client, id, as) {
    if (!this.sources.some((w) => w.id === id) && !this.windows().some((w) => w.id === id)) throw new Error('That screen is gone.');
    const key = `${client.id}/${id}`;
    this.shut(client, id, true);
    this.watchers.set(key, { client, id });
    clearTimeout(this.idle);
    await this.window();
    if (!this.watchers.has(key) || !this.win) return;
    // Counts as a click, which the browser wants before it captures anything.
    await this.win.webContents.executeJavaScript(`start(${JSON.stringify(key)}, ${JSON.stringify(id)}, ${as === 'stills'})`, true);
  }
  reply(client, id, sdp) { const key = `${client.id}/${id}`; if (this.watchers.has(key)) this.win?.webContents.send('cast-in', { key, answer: String(sdp) }); }
  shut(client, id, again = false) {
    const key = `${client.id}/${id}`;
    if (!this.watchers.delete(key)) return;
    this.win?.webContents.send('cast-in', { key, stop: true });
    if (!again && !this.watchers.size) { clearTimeout(this.idle); this.idle = setTimeout(() => this.close(), 8000); }
  }
  leave(client) { for (const w of [...this.watchers.values()]) if (w.client === client) this.shut(client, w.id); }
  close() { clearTimeout(this.idle); this.watchers.clear(); const w = this.win; this.win = null; if (w && !w.isDestroyed()) w.destroy(); }
}
module.exports = { Cast, simWindows };
