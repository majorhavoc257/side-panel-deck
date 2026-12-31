const { EventEmitter } = require('events');

const WATCH = 8010; // SimConnect id, clear of sim.js, fenix.js and landings.js
const VALUES = [
  ['lat', 'PLANE LATITUDE', 'degrees'], ['lon', 'PLANE LONGITUDE', 'degrees'], ['alt', 'PLANE ALTITUDE', 'feet'], ['agl', 'PLANE ALT ABOVE GROUND', 'feet'],
  ['gs', 'GROUND VELOCITY', 'knots'], ['track', 'GPS GROUND TRUE TRACK', 'degrees'], ['hdg', 'PLANE HEADING DEGREES TRUE', 'degrees'], ['vs', 'VERTICAL SPEED', 'feet/minute'],
  ['ground', 'SIM ON GROUND', 'Bool'], ['zulu', 'ZULU TIME', 'seconds'], ['day', 'ZULU DAY OF YEAR', 'number'], ['span', 'WING SPAN', 'meters'],
];
const RAD = Math.PI / 180, NM = 3440.065; // nautical miles in one earth radius
const KEEP = 4000; // points of the flown path

function distance(a, b) {
  const p = a.lat * RAD, q = b.lat * RAD, dl = (b.lon - a.lon) * RAD;
  return 2 * NM * Math.asin(Math.min(1, Math.sqrt(Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(dl / 2) ** 2)));
}
// How high the sun stands over a place, in degrees. Good to about half a degree, which is plenty for lighting.
function sunHeight(lat, lon, day, zulu) {
  const g = (2 * Math.PI / 365) * (day - 1 + (zulu / 3600 - 12) / 24);
  const tilt = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g);
  const shift = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const hour = ((zulu / 60 + shift + 4 * lon) / 4 - 180) * RAD;
  return Math.asin(Math.sin(lat * RAD) * Math.sin(tilt) + Math.cos(lat * RAD) * Math.cos(tilt) * Math.cos(hour)) / RAD;
}

// Distances from the start of the route to each of its points.
function measure(points) { const out = [0]; for (let i = 1; i < points.length; i++) out.push(out[i - 1] + distance(points[i - 1], points[i])); return out; }
// Where on the route the aircraft is: miles done, and how far off to the side.
function along(points, marks, me) {
  let best = { off: Infinity, done: 0, next: 1 };
  const k = Math.cos(me.lat * RAD), flat = (p) => { let dx = p.lon - me.lon; if (dx > 180) dx -= 360; if (dx < -180) dx += 360; return [dx * k * 60, (p.lat - me.lat) * 60]; };
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = flat(points[i - 1]), [bx, by] = flat(points[i]), dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len)) : 0, off = Math.hypot(ax + t * dx, ay + t * dy);
    if (off < best.off - 0.01) best = { off, done: marks[i - 1] + t * (marks[i] - marks[i - 1]), next: i };
  }
  return best;
}
// Seconds until landing. The last 40 miles are flown slower than the cruise.
function timeLeft(miles, gs) {
  if (gs < 60) return null;
  const slow = Math.min(40, miles), pace = Math.min(gs, Math.max(110, (gs + 150) / 2));
  return Math.round(((miles - slow) / gs + slow / pace) * 3600);
}

const number = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const word = (v, max = 40) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '');
const spot = (p) => { const lat = number(p?.pos_lat), lon = number(p?.pos_long); return lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180 ? null : { lat, lon }; };
// Turns SimBrief's answer into a route. Null when it holds no usable flight.
function readPlan(ofp) {
  const from = spot(ofp?.origin), to = spot(ofp?.destination);
  if (!from || !to) return null;
  const end = (a, p) => ({ id: word(a.icao_code, 4), name: word(a.name), ...p, alt: number(a.elevation) || 0 });
  const start = end(ofp.origin, from), stop = end(ofp.destination, to);
  const fixes = [ofp.navlog?.fix || []].flat().slice(0, 400).map((f) => { const p = spot(f); return p && { id: word(f.ident, 8), ...p, alt: number(f.altitude_feet) || 0 }; }).filter((f) => f && f.id !== stop.id && f.id !== start.id);
  return { source: 'simbrief', flight: word(ofp.atc?.callsign, 10) || `${word(ofp.general?.icao_airline, 3)}${word(ofp.general?.flight_number, 6)}`, cruise: number(ofp.general?.initial_altitude), points: [start, ...fixes, stop] };
}
async function fetchPlan(user, fetchImpl = globalThis.fetch) {
  const r = await fetchImpl(`https://www.simbrief.com/api/xml.fetcher.php?${/^\d+$/.test(user) ? 'userid' : 'username'}=${encodeURIComponent(user)}&json=1`, { signal: AbortSignal.timeout(20000) });
  if (r.status === 400) throw new Error('SimBrief has no flight plan for that name.');
  if (!r.ok) throw new Error(`SimBrief answered with error ${r.status}.`);
  const plan = readPlan(await r.json().catch(() => null));
  if (!plan) throw new Error('SimBrief sent a flight plan the deck cannot read.');
  return plan;
}

// Follows the flight: position, path, route progress and what part of the flight it is.
// Emits 'change' about once a second while an aircraft is loaded.
class Flight extends EventEmitter {
  constructor(sc = require('node-simconnect'), now = Date.now) { super(); this.sc = sc; this.now = now; this.route = null; this.reset(); }
  reset() { this.handle = null; this.state = { here: false }; this.trail = []; this.guess = null; this.away = 0; }

  attach(handle) {
    this.reset(); this.handle = handle;
    const { SimConnectDataType: T, SimConnectPeriod: P, SimConnectConstants: C } = this.sc;
    for (const [, name, unit] of VALUES) handle.addToDataDefinition(WATCH, name, unit, T.FLOAT64);
    handle.on('simObjectData', (d) => { if (this.handle === handle && d.requestID === WATCH) this.sample(Object.fromEntries(VALUES.map(([id]) => [id, d.data.readFloat64()]))); });
    handle.requestDataOnSimObject(WATCH, WATCH, C.OBJECT_ID_USER, P.SECOND);
  }
  detach() { this.reset(); this.setRoute(null); this.emit('change', this.state); }

  setRoute(route) {
    if (route) route.marks = measure(route.points);
    this.route = route; this.emit('route', route);
    if (this.state.here) this.emit('change', this.state = { ...this.state, ...this.progress(this.state) });
  }
  // A plan for another flight should not end up on the map.
  fits(route) { return !this.state.here || along(route.points, measure(route.points), this.state).off < 80; }

  sample(s) {
    const now = this.now();
    // In the menus the sim parks the aircraft at 0, 0.
    if (![s.lat, s.lon, s.alt].every(Number.isFinite) || (Math.abs(s.lat) < 0.05 && Math.abs(s.lon) < 0.05)) {
      this.away ||= now;
      if (this.state.here && now - this.away > 8000) { this.state = { here: false }; this.trail = []; this.emit('change', this.state); }
      return;
    }
    this.away = 0;
    const last = this.trail.at(-1);
    if (last && this.state.here && distance({ lat: last[0], lon: last[1] }, s) > 30) { this.trail = []; this.guess = null; this.state.phase = 'ground'; this.emit('moved'); } // moved to another place on the map
    const end = this.trail.at(-1);
    if (!end || distance({ lat: end[0], lon: end[1] }, s) > (s.agl > 5000 ? 0.6 : 0.08)) {
      this.trail.push([Math.round(s.lat * 1e5) / 1e5, Math.round(s.lon * 1e5) / 1e5, Math.round(s.alt)]);
      if (this.trail.length > KEEP) this.trail = this.trail.filter((_p, i) => i % 2 === 0 || i > KEEP - 500);
    }
    const round = (v, n) => Math.round(v * n) / n;
    const me = { here: true, lat: round(s.lat, 1e5), lon: round(s.lon, 1e5), alt: Math.round(s.alt), agl: Math.round(s.agl), gs: Math.round(s.gs), track: round(s.gs > 3 ? s.track : s.hdg, 10), hdg: round(s.hdg, 10), vs: Math.round(s.vs), ground: s.ground > 0.5 || (s.gs < 30 && s.agl < 60 && Math.abs(s.vs) < 200), // while a flight loads, the aircraft hangs just above the ground
     
      sun: round(sunHeight(s.lat, s.lon, s.day || 80, s.zulu || 0), 10), span: s.span > 3 && s.span < 120 ? round(s.span, 10) : null };
    const fresh = !this.state.here;
    me.phase = this.phase(me, now);
    this.state = { ...me, ...this.progress(me) };
    this.emit('change', this.state);
    if (fresh) this.emit('boarded');
  }
  progress(me) {
    if (!this.route) return { left: null, total: null, eta: null, next: null };
    const { points, marks } = this.route, total = marks.at(-1), p = along(points, marks, me), left = Math.max(0, total - p.done) + (p.off > 5 ? p.off : 0);
    return { left: Math.round(left * 10) / 10, total: Math.round(total * 10) / 10, done: Math.round(p.done * 10) / 10, eta: me.ground ? null : timeLeft(left, me.gs), next: p.next };
  }
  // A new part of the flight counts once it has lasted, so a bump or a step climb does not change the room.
  phase(me, now) {
    const was = this.state.phase || 'ground';
    const want = me.ground ? 'ground' : me.agl < 3000 && ['descent', 'approach'].includes(was) ? 'approach' : me.vs > 400 ? 'climb' : me.vs < -400 ? 'descent' : me.agl > 8000 ? 'cruise' : was === 'ground' ? 'climb' : was;
    if (want === was) { this.guess = null; return was; }
    if (this.guess?.want !== want) this.guess = { want, since: now };
    return now - this.guess.since >= ({ ground: 2000, cruise: 40000, descent: 25000 }[want] || 8000) ? want : was;
  }
}
module.exports = { Flight, fetchPlan, readPlan, sunHeight, distance, along, measure, timeLeft };
