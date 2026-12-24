const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');

const WATCH = 8000, DETAIL = 8001; // SimConnect ids, clear of the ones in sim.js and fenix.js
const LOW = 250; // feet above ground under which every frame is read
const SETTLE = 5000; // a bounce counts when it comes within this time
const KEEP = 200;
const DETAILS = [
  ['ground', 'SIM ON GROUND', 'Bool'], ['agl', 'PLANE ALT ABOVE GROUND', 'feet'], ['touch', 'PLANE TOUCHDOWN NORMAL VELOCITY', 'feet per minute'], ['vs', 'VERTICAL SPEED', 'feet/minute'],
  ['g', 'G FORCE', 'GForce'], ['ias', 'AIRSPEED INDICATED', 'knots'], ['pitch', 'PLANE PITCH DEGREES', 'degrees'], ['bank', 'PLANE BANK DEGREES', 'degrees'],
  ['wind', 'AMBIENT WIND VELOCITY', 'knots'], ['windDir', 'AMBIENT WIND DIRECTION', 'degrees'], ['heading', 'PLANE HEADING DEGREES TRUE', 'degrees'],
];

function grade(fpm, bounces) {
  if (bounces > 1 || fpm > 600) return 'Hard landing';
  if (fpm > 400) return 'Firm';
  if (fpm > 240) return 'Positive';
  if (fpm > 120) return 'Smooth';
  return bounces ? 'Smooth, with a bounce' : 'Butter';
}

// Watches for touchdowns and works out how each landing went. Emits 'landing'.
class Landings extends EventEmitter {
  constructor(dir, sc = require('node-simconnect'), now = Date.now) {
    super();
    this.file = path.join(dir, 'landings.json'); this.sc = sc; this.now = now;
    try { this.list = JSON.parse(fs.readFileSync(this.file, 'utf8')).filter((l) => Number.isFinite(l?.fpm)); } catch { this.list = []; }
    this.reset();
  }
  reset() { this.handle = null; this.close = false; this.flying = null; this.down = null; this.last = null; }

  attach(handle) {
    this.reset(); this.handle = handle;
    const { SimConnectDataType: T, SimConnectPeriod: P, SimConnectConstants: C } = this.sc;
    handle.addToDataDefinition(WATCH, 'PLANE ALT ABOVE GROUND', 'feet', T.FLOAT64);
    for (const [, name, unit] of DETAILS) handle.addToDataDefinition(DETAIL, name, unit, T.FLOAT64);
    handle.on('simObjectData', (d) => {
      if (this.handle !== handle) return;
      if (d.requestID === WATCH) this.follow(d.data.readFloat64());
      if (d.requestID === DETAIL) this.sample(Object.fromEntries(DETAILS.map(([id]) => [id, d.data.readFloat64()])));
    });
    handle.requestDataOnSimObject(WATCH, WATCH, C.OBJECT_ID_USER, P.SECOND);
  }
  detach() { this.reset(); }

  // Every frame only counts close to the ground. The rest of the flight costs one reading a second.
  follow(agl) {
    const close = agl < LOW;
    if (close === this.close) return;
    this.close = close;
    if (!close) { this.flying ??= this.now(); this.down = null; }
    const { SimConnectPeriod: P, SimConnectConstants: C } = this.sc;
    this.handle.requestDataOnSimObject(DETAIL, DETAIL, C.OBJECT_ID_USER, close ? P.SIM_FRAME : P.NEVER);
  }

  sample(s) {
    const now = this.now(), was = this.last;
    this.last = s;
    if (!s.ground) {
      this.flying ??= now;
      if (this.down && !this.down.up) this.down.up = now; // back in the air: a bounce, or a go-around
      if (this.down && now - this.down.up > SETTLE) { this.down = null; this.flying = now - 60000; }
      return;
    }
    if (was && !was.ground) {
      const sink = Math.abs(was.vs);
      if (this.down) { this.down.bounces++; this.down.up = 0; this.down.fpm = Math.max(this.down.fpm, sink); this.down.at = now; }
      else if (this.flying && now - this.flying > 20000 && s.ias > 25) { // not a spawn, a reload or a taxi bump
        const angle = ((s.windDir - s.heading) * Math.PI) / 180;
        this.down = { at: now, first: now, fpm: sink, g: s.g, bounces: 0, up: 0, ias: s.ias, pitch: -s.pitch, bank: Math.abs(s.bank), head: Math.cos(angle) * s.wind, cross: Math.sin(angle) * s.wind };
      } else this.flying = null;
    }
    const d = this.down;
    if (!d) { this.flying = null; return; }
    d.g = Math.max(d.g, s.g);
    // The sim's own touchdown rate arrives a moment after the wheels do, and is the better number.
    if (!d.bounces && now - d.first > 200 && now - d.first < 1500 && Math.abs(s.touch) > 1) d.fpm = Math.abs(s.touch);
    if (now - d.at < SETTLE) return;
    this.down = null; this.flying = null;
    const r = Math.round, fpm = r(d.fpm);
    const landing = { at: d.first, fpm, g: r(d.g * 100) / 100, ias: r(d.ias), pitch: r(d.pitch * 10) / 10, bank: r(d.bank * 10) / 10, head: r(d.head), cross: r(d.cross), bounces: d.bounces, grade: grade(fpm, d.bounces) };
    this.list.push(landing); this.list = this.list.slice(-KEEP);
    try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file, JSON.stringify(this.list)); } catch (e) { console.warn('Landing log:', e.message); }
    this.emit('landing', landing);
  }
}
module.exports = { Landings, grade };
