// Lets Claude's MCP extension on this PC talk to the running deck. Off unless switched on in Settings.
// Local named pipe only (no network port), and every request needs the token from link.json.
const net = require('net');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Actions Claude may trigger. Keys, typed text, files and multi-step buttons need a finger on the screen.
const PRESSABLE = ['media', 'mute', 'ha', 'sim', 'page', 'app'];
const MAX_REQUEST = 256 * 1024;

function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

class Link {
  constructor(dir, methods) { this.file = path.join(dir, 'link.json'); this.dir = dir; this.methods = methods; }

  set(on) { if (on && !this.server) this.start(); if (!on) this.stop(); }

  start() {
    const token = crypto.randomBytes(32).toString('hex'), id = crypto.randomBytes(8).toString('hex');
    const pipe = process.platform === 'win32' ? `\\\\.\\pipe\\side-panel-deck-${id}` : path.join(this.dir, 'link.sock');
    if (process.platform !== 'win32') fs.rmSync(pipe, { force: true });
    const sockets = this.sockets = new Set();
    this.server = net.createServer((socket) => {
      sockets.add(socket); socket.on('close', () => sockets.delete(socket)); socket.on('error', () => {});
      socket.setTimeout(20000, () => socket.destroy());
      let text = '';
      socket.setEncoding('utf8');
      socket.on('data', async (chunk) => {
        text += chunk;
        if (text.length > MAX_REQUEST) return socket.destroy();
        const end = text.indexOf('\n');
        if (end < 0) return;
        socket.removeAllListeners('data');
        socket.end(JSON.stringify(await this.answer(text.slice(0, end), token)) + '\n');
      });
    });
    this.server.on('error', (e) => console.warn('Claude connection:', e.message));
    this.server.listen(pipe, () => {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify({ pipe, token }), { mode: 0o600 });
    });
  }

  async answer(line, token) {
    try {
      const { token: given, method, params } = JSON.parse(line);
      if (!same(given, token)) return { error: 'Wrong token' };
      if (!Object.hasOwn(this.methods, method)) return { error: `Unknown request: ${method}` };
      return { result: (await this.methods[method](params || {})) ?? null };
    } catch (e) { return { error: e.message }; }
  }

  stop() {
    if (!this.server) return;
    this.server.close(); this.server = null;
    for (const s of this.sockets) s.destroy();
    fs.rmSync(this.file, { force: true });
  }
}
module.exports = { Link, PRESSABLE };
