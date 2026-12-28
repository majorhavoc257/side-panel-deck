const { EventEmitter } = require('events');
const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');

const length = /^-?\d+:\d\d(:\d\d)?$/;
// The texts of one row: title, then "Artist — Album" and perhaps a length.
function row(texts) {
  const [title, who = ''] = texts.filter((t) => !length.test(t));
  return title ? { title, artist: who.split(' — ')[0].trim(), cover: '' } : null;
}
// A heading can say where the songs come from after its own name.
const from = (heads) => { for (const h of heads) { const name = /next|continue/i.test(h[0]) && h.slice(1).find((t) => /^from:? ./i.test(t)); if (name) return name.replace(/^from:? /i, ''); } return ''; };

// Follows the queue in the Apple Music window while someone looks at it. Emits 'change' with { state, next, name }:
// closed (no window), shut (the queue is not open there) or open.
class AppleQueue extends EventEmitter {
  constructor({ spawnImpl = spawn, on = process.platform === 'win32' } = {}) { super(); Object.assign(this, { spawn: spawnImpl, able: on, seen: null, raw: null }); }
  watch(on) { if (on) this.start(); else this.stop(); }
  start() {
    if (!this.able || this.child || this.again) return;
    const child = this.child = this.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'apple-queue.ps1'), '-ParentId', String(process.pid)], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    readline.createInterface({ input: child.stdout }).on('line', (l) => { let m; try { m = JSON.parse(l); } catch { return; } if (this.child === child) this.hear(m); });
    child.stdin.on('error', () => {});
    child.stderr.on('data', (d) => console.warn('apple music queue:', String(d).trim().slice(0, 300)));
    child.on('error', (e) => console.warn('apple music queue:', e.message));
    child.on('close', () => { if (this.child !== child) return; this.child = null; this.again = setTimeout(() => { this.again = null; this.start(); }, 30000); });
  }
  stop() { clearTimeout(this.again); this.again = null; const child = this.child; this.child = null; child?.kill(); }
  hear(m) {
    this.raw = m;
    this.seen = { state: m.state, button: m.button === true, next: (m.rows || []).map(row).filter(Boolean), name: from(m.heads || []) };
    this.emit('change', this.seen);
  }
  open() { if (this.child?.stdin.writable) this.child.stdin.write('open\n'); }
  // For finding out what an Apple Music update changed. No song titles.
  report() { return this.raw && { state: this.raw.state, rows: this.raw.rows?.length, heads: this.raw.heads, lists: this.raw.lists, button: this.raw.button, minimized: this.raw.small, texts: this.raw.rows?.[0]?.length }; }
}
module.exports = { AppleQueue, row, from };
