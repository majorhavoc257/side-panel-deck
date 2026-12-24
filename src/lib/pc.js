const { EventEmitter } = require('events');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const readline = require('readline');

const windows = process.platform === 'win32';
const onDisk = (file) => path.join(__dirname, file).replace('app.asar', 'app.asar.unpacked');
// Bars and new lines separate the parts of a command.
const word = (s) => { if (typeof s !== 'string' || !s || s.length > 400 || /[|\r\n]/.test(s)) throw new Error('Not a usable name'); return s; };

// What this PC is doing. Emits 'apps' (volume per program), 'peaks', 'outputs', 'front' (program in front) and 'stats'.
class Pc extends EventEmitter {
  constructor({ spawnImpl = spawn, on = windows } = {}) { super(); this.spawn = spawnImpl; this.on_ = on; this.watching = ''; this.fenced = ''; }

  start() {
    if (!this.on_ || this.child) return;
    this.stopped = false;
    const child = this.child = this.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', onDisk('pc.ps1'), '-ParentId', String(process.pid)],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    readline.createInterface({ input: child.stdout }).on('line', (l) => { try { for (const [kind, data] of Object.entries(JSON.parse(l))) this.emit(kind, data); } catch { /* not ours */ } });
    child.stdin.on('error', () => {});
    child.stderr.on('data', (d) => console.warn('pc watcher:', String(d).trim().slice(0, 400)));
    child.on('error', (e) => console.warn('pc watcher:', e.message));
    child.on('close', () => { if (this.child !== child) return; this.child = null; if (!this.stopped) this.again = setTimeout(() => this.start(), 30000); });
    if (this.watching) this.say(`watch|${this.watching}`);
    if (this.fenced) this.say(`fence|${this.fenced}`);
  }
  stop() { this.stopped = true; clearTimeout(this.again); this.child?.kill(); this.child = null; this.gpu?.kill(); this.gpu = null; }
  say(line) { if (this.child?.stdin.writable) this.child.stdin.write(`${line}\n`); }

  // Meters and load cost a little, so they are only read while something on the deck shows them.
  watch({ mixer = false, stats = false }) {
    const next = [mixer && 'mixer', stats && 'stats'].filter(Boolean).join(',');
    if (next === this.watching) return;
    this.watching = next;
    this.say(`watch|${next}`);
    if (stats) this.startGpu(); else { this.gpu?.kill(); this.gpu = null; }
  }

  // NVIDIA's own tool also knows the temperature and memory. Other cards use the counter in pc.cs.
  startGpu() {
    const tool = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'nvidia-smi.exe');
    if (this.gpu || !this.on_ || !fs.existsSync(tool)) return;
    const child = this.gpu = this.spawn(tool, ['--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total', '--format=csv,noheader,nounits', '-l', '2'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    readline.createInterface({ input: child.stdout }).on('line', (l) => {
      const [load, heat, used, total] = l.split(',').map(Number);
      if (Number.isFinite(load)) this.emit('gpu', { load, heat: Number.isFinite(heat) ? heat : null, used: used || null, total: total || null });
    });
    child.on('error', () => {});
    child.on('close', () => { if (this.gpu === child) this.gpu = null; });
  }

  // Keeps the mouse out of a part of the desktop, given in real pixels. Touch still works there. null lets it in again.
  fence(r) {
    const next = r ? [r.x, r.y, r.x + r.width, r.y + r.height].map(Math.round).join(',') : '';
    if (next === this.fenced) return;
    this.fenced = next; this.say(`fence|${next}`);
  }

  setLevel(id, level) { this.say(`level|${word(id)}|${Math.min(100, Math.max(0, Math.round(Number(level) || 0)))}`); }
  setMute(id, on) { this.say(`mute|${word(id)}|${on ? 1 : 0}`); }
  setOutput(id) { this.say(`output|${word(id)}`); }
}
module.exports = { Pc };
