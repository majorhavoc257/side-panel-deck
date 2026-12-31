// The flight bag: a small web server that shows the deck on an iPad or another tablet in the house.
// Off until it is switched on in Settings. A tablet gets nothing until someone taps Allow on the deck, and only devices on the home network are answered.
const { EventEmitter } = require('events');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const osInfo = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = 8737;
const UI = path.join(__dirname, '../ui');
const COOKIE = 'deck';
const YEAR = 365 * 24 * 3600;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg' };
const hash = (text) => crypto.createHash('sha256').update(String(text)).digest('hex');
const plainIp = (ip = '') => ip.replace(/^::ffff:/, '');

// Home network addresses only, so a router that forwards the port by mistake still gets nobody in.
function atHome(ip) {
  ip = plainIp(ip);
  if (!net.isIPv4(ip)) return ip === '::1';
  const [a, b] = ip.split('.').map(Number);
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}
// The address to type on the tablet. Real network cards come before the ones made by virtual machines and VPNs.
function addresses(cards = osInfo.networkInterfaces()) {
  const odd = /virtual|vethernet|vmware|vbox|wsl|docker|tailscale|zerotier|loopback|tap|tun|bluetooth|hamachi|vpn/i;
  return Object.entries(cards).flatMap(([name, list]) => (list || []).filter((c) => c.family === 'IPv4' && !c.internal && atHome(c.address) && !c.address.startsWith('169.254.')).map((c) => [odd.test(name) ? 1 : 0, c.address.startsWith('192.168.') ? 0 : 1, c.address]))
    .sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((x) => x[2]);
}

function deviceName(agent = '') {
  if (/iPad/.test(agent)) return 'iPad';
  if (/iPhone/.test(agent)) return 'iPhone';
  if (/Android/.test(agent)) return /Mobile/.test(agent) ? 'Android phone' : 'Android tablet';
  if (/Macintosh/.test(agent)) return 'iPad or Mac'; // an iPad asks for desktop pages by default
  return /Windows/.test(agent) ? 'Windows PC' : 'Browser';
}

// The deck's own page, changed to run in a browser. The tablet's page also gets a unit of its own in place of "vw", because its window is far wider than the deck.
function page(kind, host) {
  const tablet = kind === 'tablet';
  const policy = `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob: mediastream:; connect-src 'self' ws://${host}; frame-src 'self' http://${host.replace(/:\d+$/, '')}:8083; manifest-src 'self'; base-uri 'none'; form-action 'none'`;
  let html = fs.readFileSync(path.join(UI, 'deck.html'), 'utf8').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">\n<meta name="apple-mobile-web-app-title" content="Flight bag">\n<link rel="manifest" href="flightbag.json">\n<link rel="apple-touch-icon" href="icon.png">\n<link rel="icon" href="icon.png">');
  html = html.replace('<title>Side Panel Deck</title>', '<title>Flight bag</title>').replace('<script src="preview.js"></script>', `<script src="tablet-link.js" data-kind="${kind}"></script>\n<script src="preload.js"></script>\n<script src="preview.js"></script>`);
  if (tablet) html = html.replace(/href="([\w-]+\.css)"/g, 'href="$1?units"').replace('<div id="cover">', '<link rel="stylesheet" href="tablet.css">\n<div id="cover">').replace('</html>', '<script src="tablet.js"></script>\n</html>');
  else html = html.replace('<div id="cover">', '<link rel="stylesheet" href="tablet-column.css">\n<div id="cover">');
  return { html, policy };
}
const MANIFEST = JSON.stringify({ name: 'Flight bag', short_name: 'Flight bag', display: 'standalone', start_url: './', background_color: '#06080b', theme_color: '#06080b', icons: [{ src: 'icon.png', sizes: '256x256', type: 'image/png' }] });

// Pictures and sounds travel as text.
const pack = (v) => {
  const d = v?.data;
  return d instanceof Uint8Array || d instanceof ArrayBuffer ? { ...v, data: undefined, bytes: Buffer.from(d).toString('base64') } : v;
};

// Emits 'change' (the state for Settings), 'ask' (a tablet wants in: { id, name, code }, or null once that is over),
// 'in' and 'out' (a client came or went), and 'call' via the `answer` function: answer(client, channel, value).
class Tablet extends EventEmitter {
  constructor({ dir, port = PORT, answer, bind = '0.0.0.0' }) {
    super();
    Object.assign(this, { file: path.join(dir, 'tablets.json'), wantedPort: port, answer, bind, clients: new Set(), asking: null, quiet: new Map(), error: '' });
    try { this.devices = JSON.parse(fs.readFileSync(this.file, 'utf8')).filter((d) => /^[0-9a-f]{64}$/.test(d.hash)); } catch { this.devices = []; }
  }
  save() { fs.writeFileSync(this.file, JSON.stringify(this.devices, null, 1), { mode: 0o600 }); }
  get port() { return this.server?.address()?.port; }
  state() {
    const online = new Set([...this.clients].map((c) => c.device.id));
    return { on: !!this.server, error: this.error, urls: this.port ? addresses().map((a) => `http://${a}:${this.port}`) : [], devices: this.devices.map(({ id, name, added }) => ({ id, name, added, online: online.has(id) })) };
  }
  changed() { this.emit('change', this.state()); }

  set(on) { if (on && !this.server) this.start(); else if (!on && this.server) this.stop(); }
  start() {
    this.error = '';
    const server = this.server = http.createServer((req, res) => this.serve(req, res).catch((e) => { console.warn('flight bag:', e.message); if (!res.headersSent) res.writeHead(500); res.end(); }));
    server.on('error', (e) => { if (this.server !== server) return; this.server = null; this.error = e.code === 'EADDRINUSE' ? `Another program on this PC already uses port ${this.wantedPort}.` : e.message; this.changed(); });
    this.sockets = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024, perMessageDeflate: false });
    server.on('upgrade', (req, socket, head) => {
      const device = this.allowed(req) && this.sameSite(req) && this.known(req);
      if (!device) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
      this.sockets.handleUpgrade(req, socket, head, (ws) => this.join(ws, device, new URL(req.url, 'http://deck').searchParams.get('page')));
    });
    server.listen(this.wantedPort, this.bind, () => this.changed());
    this.beat = setInterval(() => { for (const c of this.clients) { if (!c.alive) { c.ws.terminate(); continue; } c.alive = false; c.ws.ping(); } }, 10000);
  }
  stop() {
    clearInterval(this.beat); this.settle(false);
    const s = this.server; this.server = null;
    for (const c of this.clients) c.ws.terminate();
    s?.close(); s?.closeAllConnections(); this.sockets?.close();
    this.changed();
  }

  /* ---- Who may come in ---- */

  // The name in the address bar has to be this PC, so a web page elsewhere cannot point its own name here.
  allowed(req) {
    if (!atHome(req.socket.remoteAddress)) return false;
    const name = String(req.headers.host || '').replace(/:\d+$/, '').toLowerCase(), own = osInfo.hostname().toLowerCase();
    return net.isIPv4(name) || ['localhost', own, `${own}.local`].includes(name);
  }
  sameSite(req) { return req.headers.origin === `http://${req.headers.host}`; }
  known(req) {
    const token = /(?:^|;\s*)deck=([0-9a-f]{64})/.exec(req.headers.cookie || '')?.[1];
    return (token && this.devices.find((d) => d.hash === hash(token))) || null;
  }
  // The tablet asks and shows a number. The deck shows the same number with Allow and No. One tablet at a time, and a No counts for ten minutes.
  ask(req) {
    const ip = plainIp(req.socket.remoteAddress), now = Date.now();
    if ((this.quiet.get(ip) || 0) > now) return { error: 'The deck said no. Try again in a few minutes.' };
    if (this.asking && this.asking.ip !== ip) return { error: 'Another device is asking right now. Try again in a minute.' };
    this.settle(false, true);
    const ask = this.asking = { ip, id: crypto.randomBytes(16).toString('hex'), code: String(crypto.randomInt(100, 1000)), name: deviceName(req.headers['user-agent']), state: 'waiting' };
    ask.timer = setTimeout(() => { if (this.asking === ask) this.settle(false, true); }, 120000);
    this.emit('ask', { id: ask.id, name: ask.name, code: ask.code });
    return { id: ask.id, code: ask.code };
  }
  settle(yes, silently = false, id = this.asking?.id) {
    const a = this.asking;
    if (!a || a.id !== id || a.state !== 'waiting') return;
    clearTimeout(a.timer);
    if (yes) { a.state = 'yes'; setTimeout(() => { if (this.asking === a) this.asking = null; }, 30000); } else { this.asking = null; if (!silently) this.quiet.set(a.ip, Date.now() + 600000); }
    this.emit('ask', null);
  }
  // Given out once, to the tablet that asked.
  collect(req, res, id) {
    const a = this.asking;
    if (!a || a.id !== id || a.ip !== plainIp(req.socket.remoteAddress)) return { state: 'no' };
    if (a.state !== 'yes') return { state: 'waiting' };
    this.asking = null;
    const token = crypto.randomBytes(32).toString('hex');
    this.devices.push({ id: crypto.randomBytes(6).toString('hex'), name: a.name, added: Date.now(), hash: hash(token) });
    this.devices = this.devices.slice(-12);
    this.save(); this.changed();
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; Max-Age=${YEAR}; Path=/; HttpOnly; SameSite=Strict`);
    return { state: 'yes' };
  }
  forget(id) {
    this.devices = this.devices.filter((d) => d.id !== id); this.save();
    for (const c of this.clients) if (c.device.id === id) c.ws.terminate();
    this.changed();
  }

  /* ---- Pages and files ---- */

  async serve(req, res) {
    const send = (code, type, body, more = {}) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'SAMEORIGIN', ...more }); res.end(req.method === 'HEAD' ? undefined : body); };
    if (!this.allowed(req)) return send(403, 'text/plain', 'Only for this home network.');
    const { pathname, search } = new URL(req.url, 'http://deck'), name = decodeURIComponent(pathname).slice(1);
    const json = (v) => send(200, 'application/json', JSON.stringify(v));
    if (req.method === 'POST') {
      if (!this.sameSite(req)) return send(403, 'text/plain', '');
      req.resume();
      if (name === 'ask') return json(this.ask(req));
      if (/^ask\/[0-9a-f]{32}$/.test(name)) return json(this.collect(req, res, name.slice(4)));
      return send(404, 'text/plain', '');
    }
    if (!['GET', 'HEAD'].includes(req.method)) return send(405, 'text/plain', '');
    const guest = !this.known(req);
    if (name === '' || name === 'column') {
      const asks = { 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'" };
      if (guest) return send(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(UI, 'tablet-ask.html')), asks);
      const { html, policy } = page(name || 'tablet', req.headers.host);
      return send(200, 'text/html; charset=utf-8', html, { 'Content-Security-Policy': policy });
    }
    if (name === 'flightbag.json') return send(200, 'application/manifest+json', MANIFEST);
    // Before it is let in, a tablet can only fetch what the asking page needs.
    if (guest && !['tablet-ask.js', 'tablet-ask.css', 'icon.png', 'fonts/figtree-latin-500-normal.woff2', 'fonts/figtree-latin-700-normal.woff2'].includes(name)) return send(403, 'text/plain', '');
    if (name === 'preload.js') return send(200, TYPES['.js'], `(() => { const require = () => deckLink;\n${fs.readFileSync(path.join(__dirname, '../preload.js'), 'utf8')}\n})();`);
    const file = path.resolve(UI, name), type = TYPES[path.extname(file).toLowerCase()];
    if (!type || !file.startsWith(UI + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(404, 'text/plain', '');
    if (search === '?units' && type === 'text/css') return send(200, type, fs.readFileSync(file, 'utf8').replace(/(?<![\w.#-])(-?(?:\d+\.?\d*|\.\d+))vw\b/g, 'calc($1 * var(--w))'));
    return send(200, type, fs.readFileSync(file));
  }

  /* ---- The open line ---- */

  join(ws, device, first = null) {
    const client = { ws, device, id: crypto.randomBytes(6).toString('hex'), alive: true, page: first || null, held: new Map(), down: new Map(), send: (channel, data) => { if (ws.readyState === 1 && ws.bufferedAmount < 8e6) ws.send(JSON.stringify([channel, data])); } };
    this.clients.add(client);
    ws.on('pong', () => { client.alive = true; });
    ws.on('error', () => {});
    ws.on('close', () => { this.clients.delete(client); this.emit('out', client); this.changed(); });
    ws.on('message', async (text) => {
      client.alive = true;
      let m; try { m = JSON.parse(text); } catch { return; }
      if (!Array.isArray(m) || typeof m[0] !== 'string') return;
      const [channel, value, number] = m;
      try {
        const out = await this.answer(client, channel, value);
        if (number) client.send('~', { number, value: pack(out) ?? null });
      } catch (e) { if (number) client.send('~', { number, error: e.message }); else console.warn(`flight bag, ${channel}: ${e.message}`); }
    });
    this.changed();
  }
  // The same news for every tablet, turned into text once.
  tell(channel, data) {
    if (!this.clients.size) return;
    const text = JSON.stringify([channel, data]);
    for (const c of this.clients) if (c.ws.readyState === 1 && c.ws.bufferedAmount < 8e6) c.ws.send(text);
  }
}
module.exports = { Tablet, PORT, atHome, addresses, deviceName, page };
