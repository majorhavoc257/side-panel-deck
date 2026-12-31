const test = require('node:test');
const assert = require('node:assert');
const { Flight, readPlan, sunHeight, distance, timeLeft } = require('../src/lib/flight');
const { Mood, look } = require('../src/lib/mood');

const ofp = { origin: { icao_code: 'KSEA', name: 'Seattle', pos_lat: '47.449', pos_long: '-122.309', elevation: '433' }, destination: { icao_code: 'KSFO', name: 'San Francisco', pos_lat: '37.619', pos_long: '-122.375', elevation: '13' },
  general: { initial_altitude: '36000', icao_airline: 'ABC', flight_number: '12' }, navlog: { fix: [{ ident: 'BTG', pos_lat: '45.748', pos_long: '-122.591', altitude_feet: '24000' }, { ident: 'KSFO', pos_lat: '37.619', pos_long: '-122.375', altitude_feet: '13' }] } };
const sky = (o) => ({ lat: 47.4, lon: -122.3, alt: 430, agl: 0, gs: 0, track: 0, hdg: 0, vs: 0, ground: 1, zulu: 72000, day: 172, ...o });

test('the sun stands where it should', () => {
  assert.ok(Math.abs(sunHeight(0, 0, 80, 43200) - 90) < 3);
  assert.ok(Math.abs(sunHeight(47.45, -122.3, 172, 20.2 * 3600) - 66) < 1.5);
  assert.ok(sunHeight(47.45, -122.3, 355, 8 * 3600) < -50);
});
test('reads a SimBrief plan, also with one fix or none', () => {
  const r = readPlan(ofp);
  assert.deepStrictEqual(r.points.map((p) => p.id), ['KSEA', 'BTG', 'KSFO']);
  assert.strictEqual(r.flight, 'ABC12');
  assert.strictEqual(readPlan({ ...ofp, navlog: { fix: ofp.navlog.fix[0] } }).points.length, 3);
  assert.strictEqual(readPlan({ ...ofp, navlog: {} }).points.length, 2);
  for (const bad of [null, {}, { origin: {}, destination: {} }, { ...ofp, origin: { pos_lat: 'x', pos_long: '1' } }]) assert.strictEqual(readPlan(bad), null);
});
test('follows a flight from the gate to the runway', () => {
  let now = 0; const f = new Flight({}, () => now), seen = [];
  f.on('boarded', () => seen.push('boarded'));
  const go = (o, s = 60) => { for (let i = 0; i < s; i++) { now += 1000; f.sample(sky(o)); } return f.state; };
  f.sample(sky({ lat: 0, lon: 0 })); assert.strictEqual(f.state.here, false);
  assert.strictEqual(go({}, 3).phase, 'ground'); assert.deepStrictEqual(seen, ['boarded']);
  f.setRoute(readPlan(ofp));
  assert.strictEqual(f.state.eta, null); assert.ok(Math.abs(f.state.total - distance({ lat: 47.449, lon: -122.309 }, { lat: 37.619, lon: -122.375 })) < 12);
  assert.strictEqual(go({ ground: 0, agl: 2000, alt: 2400, vs: 2500, gs: 180 }).phase, 'climb');
  const c = go({ lat: 42, lon: -122.45, ground: 0, agl: 32000, alt: 36000, gs: 450 });
  assert.strictEqual(c.phase, 'cruise'); assert.ok(c.left > 255 && c.left < 270); assert.ok(c.eta > 2000 && c.eta < 2700); assert.strictEqual(c.next, 2);
  assert.strictEqual(f.trail.length, 1); // moved on the map, so the old path went away
  assert.strictEqual(go({ lat: 38.6, lon: -122.4, ground: 0, agl: 15000, vs: -1500, gs: 320 }).phase, 'descent');
  assert.strictEqual(go({ lat: 37.7, lon: -122.37, ground: 0, agl: 1200, vs: -700, gs: 140 }).phase, 'approach');
  assert.strictEqual(go({ lat: 37.62, lon: -122.37, gs: 90 }, 4).phase, 'ground');
  go({ lat: 0, lon: 0 }, 12); assert.strictEqual(f.state.here, false);
  assert.strictEqual(timeLeft(100, 20), null);
});

function room() {
  const calls = [], raw = { 'light.a': { state: 'on', attributes: { brightness: 90, color_mode: 'color_temp', color_temp_kelvin: 3000, rgb_color: [1, 2, 3], effect_list: ['Solid', 'Rain'], effect: 'Rain' } }, 'light.b': { state: 'off', attributes: {} }, 'light.room': { state: 'on', attributes: { entity_id: ['light.a', 'light.b'] } } };
  const ha = { status: 'connected', groups: {}, partsOf: {}, mainOf: {}, raw, view: (id) => raw[id] && { state: raw[id].state },
    call: async (id, s, d) => { calls.push([id, s, d]); raw[id].state = s === 'turn_on' ? 'on' : 'off'; }, send: async (id, s, d) => { calls.push(['back', id, s, d]); } };
  return { ha, calls, raw };
}
test('lights follow the flight, leave used ones alone and are put back', async () => {
  let now = 0; const { ha, calls, raw } = room(), m = new Mood(ha, { now: () => now, wait: async () => {} });
  const day = { here: true, sun: 40, phase: 'climb' };
  await m.update(day); assert.strictEqual(calls.length, 0); // off unless asked for
  m.configure({ on: true, lights: ['light.room'], level: 80, flash: true });
  await m.update(day);
  assert.deepStrictEqual(calls.map((c) => c[0]), ['light.a', 'light.b', 'light.a']); assert.strictEqual(calls[2][2].brightness_pct, 80);
  now = 7000; calls.length = 0; await m.update(day); assert.strictEqual(calls.length, 0); // nothing changed, nothing sent
  await m.landed(); assert.strictEqual(calls.length, 14);
  now = 30000; m.touched('light.a'); raw['light.b'].state = 'off'; calls.length = 0;
  await m.update({ here: true, sun: -20, phase: 'cruise' }); assert.strictEqual(calls.length, 0);
  await m.update({ here: false }); assert.strictEqual(calls.length, 0); assert.ok(!m.running);
  await m.update(day); calls.length = 0; await m.update({ here: false });
  assert.deepStrictEqual(calls, [['back', 'light.a', 'turn_on', { effect: 'Rain', color_temp_kelvin: 3000, brightness: 90, transition: 2 }], ['back', 'light.b', 'turn_off', {}]]);
});
test('night is dimmer than day and the cruise is amber', () => {
  assert.ok(look({ sun: -20 }).level < look({ sun: 2 }).level && look({ sun: 2 }).level < look({ sun: 40 }).level);
  const c = look({ sun: 40, phase: 'cruise' }).color; assert.ok(c[0] > 240 && c[2] < 80);
});
test('An aircraft that hangs just above its stand while loading is on the ground', () => {
  const { Flight } = require('../src/lib/flight'); let t = 1e9; const f = new Flight({}, () => t), moved = []; f.on('moved', () => moved.push(1));
  const go = (s, n = 60) => { for (let i = 0; i < n; i++) { t += 1000; f.sample({ lat: 37.6, lon: -122.4, alt: 130, agl: 10, gs: 0, vs: 0, hdg: 0, track: 0, ground: 0, zulu: 0, day: 1, span: 34, ...s }); } return f.state; };
  assert.deepStrictEqual([go({}).ground, f.state.phase], [true, 'ground']);
  assert.strictEqual(go({ alt: 30000, agl: 30000, gs: 450 }, 120).phase, 'cruise'); assert.strictEqual(moved.length, 0);
  assert.strictEqual(go({ lat: 47.4, lon: -122.3 }).phase, 'ground'); assert.strictEqual(moved.length, 1);
});
