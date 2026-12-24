const { EventEmitter } = require('events');
const http2 = require('http2');

// The two ECAM screens, read from the feed the Fenix draws its own displays from: a local gRPC stream on this PC.
// It is read only, and only while the ECAM page is open. The feed is not documented by Fenix. The field numbers below are
// facts published by the MSFS Blind Assist project, which checks them against each Fenix version listed here.
const FEED = 'http://127.0.0.1:18083';
const GATEWAY = 'http://127.0.0.1:8083/graphql'; // the Fenix data service, asked only for its version
const DISPLAYS = '/ProsimRemoting.GrpcAircraftDataSource/Subscribe'; // the one call this app makes
const CHECKED = ['3.0.0.7613', '3.0.0.7852', '3.0.0.8283', '3.0.0.8339', '3.0.0.8462'];
const MAX_MESSAGE = 4 * 1024 * 1024;
const SILENCE = 10000; // the feed sends about 17 times a second, so this long without a word means it is gone

/* ---- Protocol buffers, just enough to read ---- */

function varint(buf, at) {
  let value = 0n, shift = 0n;
  for (let i = at; i < buf.length && i < at + 10; i++) {
    value |= BigInt(buf[i] & 127) << shift; shift += 7n;
    if (buf[i] < 128) return [BigInt.asUintN(64, value), i + 1];
  }
  throw new Error('cut-off number');
}

// One message. A field left out reads as its default: 0, false, no text, no parts.
class Message {
  constructor(buf) {
    this.fields = new Map();
    for (let at = 0; at < buf.length;) {
      let tag, value;
      [tag, at] = varint(buf, at);
      const type = Number(tag & 7n), number = Number(tag >> 3n);
      if (type === 0) [value, at] = varint(buf, at);
      else if (type === 1 || type === 5 || type === 2) {
        let size = type === 1 ? 8 : 4;
        if (type === 2) { let n; [n, at] = varint(buf, at); size = Number(n); }
        if (at + size > buf.length) throw new Error('cut-off field');
        value = buf.subarray(at, at + size); at += size;
      } else throw new Error(`unknown field kind ${type}`);
      if (!this.fields.has(number)) this.fields.set(number, []);
      this.fields.get(number).push({ type, value });
    }
  }
  last(n, type) { const f = this.fields.get(n)?.at(-1); if (f && f.type !== type) throw new Error(`field ${n} has another kind`); return f?.value; }
  num(n, step = 0.1) { const v = this.last(n, 1); if (!v) return 0; const d = v.readDoubleLE(0); return Number.isFinite(d) ? Math.round(d / step) * step : null; } // null: the display draws crosses
  cut(n, places) { const v = this.last(n, 1); if (!v) return 0; const d = v.readDoubleLE(0); return Number.isFinite(d) ? Math.trunc(Number((d * 10 ** places).toPrecision(12))) / 10 ** places : null; } // cut off, not rounded, as the engine displays do
  int(n) { return Number(BigInt.asIntN(32, this.last(n, 0) ?? 0n)); }
  on(n) { return (this.last(n, 0) ?? 0n) !== 0n; }
  text(n) { return this.last(n, 2)?.toString('utf8') ?? ''; }
  part(n) { return new Message(this.last(n, 2) ?? Buffer.alloc(0)); }
  texts(n) { return (this.fields.get(n) || []).map((f) => { if (f.type !== 2) throw new Error(`field ${n} has another kind`); return new Message(f.value).text(1).slice(0, 200); }).slice(0, 60); }
  ints(n) { // a list of numbers, sent one by one or packed together
    return (this.fields.get(n) || []).flatMap(({ type, value }) => {
      if (type === 0) return [Number(value)];
      const out = []; for (let at = 0; at < value.length;) { let v; [v, at] = varint(value, at); out.push(Number(v)); } return out;
    });
  }
}

/* ---- What the screens show ---- */

const nums = (m, from, to, step) => Array.from({ length: to - from + 1 }, (_, i) => m.num(from + i, step));
const flags = (m, from, to) => Array.from({ length: to - from + 1 }, (_, i) => m.on(from + i));
const valves = (m, from, to) => Array.from({ length: to - from + 1 }, (_, i) => m.int(from + i));

function engine(m) {
  const limits = m.part(1);
  return { maxEgt: limits.num(1, 1), redEgt: limits.num(2, 1), n1: m.cut(2, 1), n2: m.cut(3, 1), ff: m.num(4, 1), epr: m.cut(5, 3), egt: m.num(6, 1), nac: m.num(7, 1), startValve: m.int(8), startPsi: m.num(9, 1),
    vib1: m.num(11), vib2: m.num(12), avail: m.on(16), ignA: m.on(17), ignB: m.on(18), rev: m.on(19), revAmber: m.on(20), oilQt: m.num(23), oilPsi: m.num(24, 1), oilTemp: m.num(25, 1), oilQtPulse: m.on(26), oilTempAmber: m.on(27) || m.on(28), oilPsiPulse: m.on(29) };
}

// Only the parts the page on show needs.
const PAGES = {
  1: (r) => { const a = r.part(24), p = r.part(151); return { load: a.num(1, 1), volts: a.num(2, 1), hz: a.num(3, 1), n: a.num(4, 1), egt: a.num(5, 1), avail: a.on(8), fuelLow: a.on(9), flapOpen: a.on(10), oilLow: a.on(11), master: a.on(12), amber: a.on(13), off: a.on(14), valve: p.part(1).int(5), psi: p.part(2).num(3, 1) }; },
  2: (r) => { const p = r.part(151), v = valves(p.part(1), 1, 11), f = p.part(4); return { valves: v, psi: nums(p.part(2), 1, 3, 1), temp: nums(p.part(3), 1, 2, 1), wai: f.on(1), waiAmber: flags(f, 2, 3), tempAmber: flags(f, 11, 12), psiAmber: flags(f, 13, 14), packs: [5, 6].map((n) => { const k = p.part(n); return { comp: k.num(3, 1), out: k.num(4, 1) }; }) }; },
  3: (r) => cabin(r),
  4: (r) => { const p = r.part(151), z = p.part(7), s = p.part(8); return { temp: nums(z, 1, 3, 1), duct: nums(z, 4, 6, 1), trim: nums(z, 7, 9, 0.02), hot: z.num(10, 1), cargo: s.on(5) || s.on(6), hasFwd: s.on(5), hasAft: s.on(6), cargoTemp: nums(z, 11, 12, 1), cargoDuct: nums(z, 13, 14, 1), cargoTrim: nums(z, 15, 16, 0.02), fan1Off: s.on(1), fan2Off: s.on(7), altn: s.on(2) }; },
  5: (r) => ({ ...cabin(r), used: nums(r.part(134).part(13), 1, 3, 1), temp: nums(r.part(151).part(7), 1, 3, 1) }),
  6: (r) => { const d = r.part(179), o = r.part(180); return { closed: flags(d, 1, 15), slides: flags(d, 16, 21), fourExits: d.on(26), bulk: d.on(27), oxygen: o.on(2) ? o.num(5, 10) : null }; },
  7: (r) => { const box = (n) => nums(r.part(n), 1, 2, 1), gen = (n) => { const g = r.part(n); return { load: g.num(1, 1), volts: g.num(2, 1), hz: g.num(3, 1), on: g.on(4), temp: g.num(5, 1) }; }, a = r.part(24); return { flags: flags(r.part(16), 1, 7), buses: flags(r.part(17), 1, 8), gen: [gen(18), gen(19)], tr: [box(20), box(21)], ess: box(22), ext: box(23), bat: [box(25), box(26)], apu: { load: a.num(1, 1), volts: a.num(2, 1), hz: a.num(3, 1), master: a.on(12), off: a.on(14) } }; },
  8: (r) => ({ used: nums(r.part(134).part(13), 1, 2, 1) }),
  9: (r) => { const s = r.part(145), one = (n) => { const x = s.part(n); return { at: x.num(1), fault: x.on(2) }; }; return { left: [2, 3, 4, 5, 6].map(one), right: [8, 9, 10, 11, 12].map(one), ail: [one(1), one(7)], elev: [one(13), one(14)], ths: one(15), rudder: one(16), rudTrim: r.part(146).num(2), known: r.part(147).on(3), computers: flags(r.part(148), 1, 5) }; },
  10: (r) => { const f = r.part(134), q = f.part(12), t = f.part(14); return { used: nums(f.part(13), 1, 3, 1), pumps: [2, 3, 4, 5, 6, 7].map((n) => { const p = f.part(n); return { on: p.on(1), amber: p.on(2), low: p.on(3) }; }), lpAmber: flags(f, 9, 10), valves: valves(f.part(11), 1, 8), tanks: nums(q, 1, 8, 1), temp: nums(t, 1, 4, 1) }; },
  11: (r) => { const h = r.part(133), sys = (n) => { const s = h.part(n); return { psi: s.num(1, 10), qty: s.num(2), airLow: s.on(6), hot: s.on(7) }; }, pump = (n) => flags(h.part(n), 1, 3); return { green: sys(1), blue: sys(2), yellow: sys(3), eng1: flags(h, 4, 5), eng2: flags(h, 6, 7), blueElec: pump(8), yellowElec: pump(9), fire: flags(h, 10, 11), rat: h.on(12), ptu: r.int(132) }; },
  12: (r) => { const g = r.part(143), d = r.part(144); return { flags: flags(r.part(137), 1, 19), temp: nums(r.part(138), 1, 4, 1), tyre: nums(r.part(139), 1, 6, 1), amber: flags(r.part(140), 1, 4), released: flags(r.part(141), 1, 4), gear: [1, 2, 3].map((n) => nums(g.part(n), 1, 2, 1)), door: nums(d, 1, 3, 1) }; },
  14: (r) => ({ left: r.texts(175), right: r.texts(176) }),
};
function cabin(r) {
  const p = r.part(151), f = p.part(9), d = p.part(10), v = p.part(1);
  return { dp: d.num(1), vs: d.num(2, 50), alt: d.num(3, 10), inlet: d.int(4), extract: d.int(5), outflow: d.num(6, 0.02), ldg: d.num(7, 10), safety: d.int(9), packs: [v.int(9), v.int(10)], packAmber: flags(f, 1, 2), ventAmber: f.on(3), inletAmber: f.on(4), extractAmber: f.on(5),
    altRed: f.on(6), dpAmber: f.on(8), vsAmber: f.on(10), man: f.on(13), sys: flags(f, 14, 15), ldgMan: f.on(16), sysAmber: flags(f, 19, 20), outflowAmber: f.on(22) };
}

// Turns one push of the feed into what the drawing needs, or null when it holds no display data.
function decode(buf) {
  const push = new Message(buf);
  if (!push.fields.has(1)) return null;
  const r = push.part(1), units = r.part(12), power = units.ints(1), shows = units.ints(2), lit = (what) => shows.some((s, i) => s === what && power[i]);
  const e = r.part(129), page = r.int(10), out = { upper: lit(4), lower: lit(5), page };
  const engines = [engine(e.part(1)), engine(e.part(2))];
  if (out.upper) Object.assign(out, { limit: e.texts(8), idle: e.text(5), fob: r.text(153), flaps: r.text(152), left: r.texts(173), right: r.texts(174) });
  if (out.lower) Object.assign(out, { sd: PAGES[page]?.(r) || null, bottom: r.texts(178), starting: e.on(6), nacelle: e.on(7) });
  if (out.upper || page === 8 || page === 5) out.engines = engines;
  out.kg = r.on(154);
  return out;
}

/* ---- The connection ---- */

// Emits 'change' with { state: 'off' | 'waiting' | 'live' | 'refused', reason, data }.
class Ecam extends EventEmitter {
  constructor({ url = FEED, connect = http2.connect, fetchImpl = globalThis.fetch, gap = 110 } = {}) {
    super();
    Object.assign(this, { url, connect, fetch: fetchImpl, gap, build: null, wanted: false, refused: null, state: 'off', reason: '', data: null, count: 0, delay: 3000 });
  }

  // The ECAM page asks again every few seconds while it is on screen. Nothing is read otherwise.
  watch(on) {
    clearTimeout(this.idle);
    if (on) this.idle = setTimeout(() => this.watch(false), 7000);
    if (on === this.wanted) return;
    this.wanted = on;
    if (on) { this.delay = 3000; this.open(); } else { this.close(); this.set('off'); }
  }

  // Fenix can renumber its feed in any update without a word, so a version nobody has checked gets a warning on the screen.
  async askBuild() {
    try {
      const r = await this.fetch(GATEWAY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(3000), body: JSON.stringify({ query: 'query { settings { softwareVersion } }' }) });
      const v = (await r.json()).data?.settings?.softwareVersion;
      if (typeof v === 'string') this.build = v.slice(0, 40);
    } catch { /* asked again with the next connection */ }
  }
  get checked() { return CHECKED.includes(this.build); }

  set(state, reason = '', data = null) {
    const was = this.sent; this.state = state; this.reason = reason; this.data = data;
    const now = JSON.stringify([state, reason, data]);
    if (now !== was) { this.sent = now; this.emit('change', { state, reason, data }); }
  }

  close() { clearTimeout(this.retry); clearTimeout(this.quiet); clearTimeout(this.later); this.later = null; const s = this.session; this.session = null; s?.destroy(); }

  // A refusal is Fenix's to make, so it is final until the deck restarts.
  refuse(why) { this.refused = why; this.close(); this.set('refused', why); }

  lost(session, why) {
    if (this.session !== session) return;
    this.close();
    if (!this.wanted) return;
    this.set('waiting', why);
    this.retry = setTimeout(() => this.open(), this.delay);
    this.delay = Math.min(30000, this.delay * 2);
  }

  open() {
    if (this.refused) return this.set('refused', this.refused);
    if (this.session) return;
    this.set('waiting');
    this.askBuild();
    const session = this.session = this.connect(this.url);
    const alive = () => { clearTimeout(this.quiet); this.quiet = setTimeout(() => this.lost(session, 'the display feed went quiet'), SILENCE); };
    session.on('error', (e) => this.lost(session, e.code === 'ECONNREFUSED' ? 'the Fenix display feed is not running' : e.message));
    session.on('close', () => this.lost(session, 'the display feed closed'));
    const stream = session.request({ ':method': 'POST', ':path': DISPLAYS, 'content-type': 'application/grpc', te: 'trailers', 'grpc-accept-encoding': 'identity' });
    alive();
    const status = (h) => {
      if (this.session !== session) return;
      const http = Number(h[':status'] ?? 200), grpc = Number(h['grpc-status'] ?? 0);
      if (http === 401 || http === 403 || grpc === 7 || grpc === 16) this.refuse(`Fenix refused it (${grpc || http})`);
      else if (http !== 200 || grpc) this.lost(session, `the display feed answered ${grpc ? `status ${grpc}` : `HTTP ${http}`}`);
    };
    stream.on('response', status); stream.on('trailers', status);
    stream.on('error', (e) => this.lost(session, e.message));
    stream.on('close', () => this.lost(session, 'the display feed closed'));
    let held = Buffer.alloc(0);
    stream.on('data', (chunk) => {
      if (this.session !== session) return;
      alive();
      held = held.length ? Buffer.concat([held, chunk]) : chunk;
      let latest = null;
      while (held.length >= 5) {
        const size = held.readUInt32BE(1);
        if (held[0] || size > MAX_MESSAGE) return this.lost(session, 'the display feed sent something unreadable');
        if (held.length < 5 + size) break;
        latest = held.subarray(5, 5 + size); held = held.subarray(5 + size);
      }
      if (latest) { this.count++; this.delay = 3000; this.take(latest); }
    });
    stream.end(Buffer.alloc(5)); // one empty request
  }

  // The screens are redrawn about nine times a second at most, always from the newest push.
  take(buf) {
    this.newest = buf;
    if (this.later) return;
    this.later = setTimeout(() => { this.later = null; this.show(); }, this.gap);
  }
  show() {
    if (!this.session) return;
    let data;
    try { data = decode(this.newest); } catch (e) { return this.set('waiting', `this Fenix version sends its displays differently (${e.message})`); }
    if (data) this.set('live', '', { ...data, unchecked: this.build && !this.checked ? this.build : null });
  }

  report() { const d = this.data; return { state: this.state, reason: this.reason, build: this.build, checked: this.checked, pushes: this.count, data: d }; }
}
module.exports = { Ecam, decode, Message, CHECKED };
