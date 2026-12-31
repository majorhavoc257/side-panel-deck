const test = require('node:test');
const assert = require('node:assert');
const { WindowWeather, judge, spot, strength } = require('../src/lib/window-weather');
const NOW = Date.UTC(2026, 11, 31, 5, 45), PLACE = { lat: 40.7128, lon: -74.006 };
const tile = (paint = {}) => { const data = new Uint8Array(256 * 256 * 4); for (const [k, c] of Object.entries(paint)) { const [x, y] = k.split(',').map(Number); data.set(c, (y * 256 + x) * 4); } return { width: 256, height: 256, data }; };
function make({ paint = {}, code = 3, temp = 8, wind = 5, age = 6, radar = 200, meteo = 200, host = 'https://tilecache.rainviewer.com' } = {}) {
  const asked = [], set = { paint, code, temp, wind, age, radar, meteo, host };
  const w = new WindowWeather({ now: () => set.now || NOW, decode: () => tile(set.paint), fetchImpl: async (url) => {
    asked.push(url); const ok = (body, status = 200) => ({ ok: status === 200, status, json: async () => body, arrayBuffer: async () => new ArrayBuffer(8) });
    if (url.endsWith('weather-maps.json')) return ok({ host: set.host, radar: { past: [{ time: 1, path: '/v2/radar/old' }, { time: (set.now || NOW) / 1000 - set.age * 60, path: '/v2/radar/abc123' }] } }, set.radar);
    if (url.includes('open-meteo')) return ok({ current: { weather_code: set.code, temperature_2m: set.temp, wind_speed_10m: set.wind, is_day: 0 } }, set.meteo);
    return ok(null);
  } });
  return { w, asked, set };
}
const settle = (w) => new Promise((r) => { const t = setInterval(() => { if (w.at) { clearInterval(t); r(); } }, 2); });
const s = spot(PLACE.lat, PLACE.lon), here = `${s.px},${s.py}`, BLUE = [0, 163, 224, 255], ORANGE = [255, 170, 0, 255];

test('Places land on the right map tile', () => {
  assert.deepStrictEqual([s.tx, s.ty], [37, 48]);
  assert.deepStrictEqual([spot(51.5, -0.12).tx, spot(51.5, -0.12).ty], [63, 42]);
  assert.deepStrictEqual([strength(0, 0, 0, 0), strength(136, 221, 238, 255), strength(255, 68, 0, 255), strength(0, 85, 136, 255)], [0, 15, 45, 30]);
});
test('Radar and forecast together say what is outside', () => {
  const dry = { here: 0, near: 0, working: true }, blind = { here: 0, near: 0, working: false }, wet = { here: 20, near: 25, working: true }, now = (code, x) => ({ code, temp: 9, wind: 3, day: false, ...x });
  for (const [a, b, want] of [[now(3), wet, 'rainy'], [now(3), { ...wet, here: 45 }, 'pouring'], [now(3, { temp: -2 }), wet, 'snowy'], [now(95), wet, 'lightning-rainy'], [now(61), dry, 'cloudy'], [now(61), blind, 'rainy'], [now(61), null, 'rainy'], [now(53), dry, 'rainy'], [now(0), dry, 'clear-night'], [now(1, { day: true }), dry, 'sunny'], [now(2), dry, 'partlycloudy'], [now(45), dry, 'fog'], [now(3, { wind: 60 }), dry, 'windy-variant'], [now(73), dry, 'snowy'], [now(3), { here: 10, near: 10, working: true }, 'cloudy'], [now(51), { here: 10, near: 10, working: true }, 'rainy'], [null, wet, 'rainy'], [null, dry, ''], [null, null, '']]) assert.strictEqual(judge(a, b), want, JSON.stringify([a, b]));
});
test('The deck changes with the radar, and only a rough place leaves the PC', async () => {
  const { w, asked, set } = make({ paint: { [here]: BLUE } }), ha = { sky: 'cloudy', temp: 50 };
  assert.strictEqual(w.sharpen(ha), ha);
  w.configure(true, PLACE); await settle(w);
  assert.strictEqual(w.sharpen(ha).sky, 'rainy'); assert.strictEqual(w.sharpen(ha).temp, 50); assert.strictEqual(w.sharpen(null), null);
  assert.ok(asked.some((u) => u.endsWith('/v2/radar/abc123/256/7/37/48/2/0_0.png')) && asked.some((u) => u.includes('latitude=40.7&longitude=-74.0&')));
  for (const text of [asked.join(), JSON.stringify(w.report())]) assert.ok(!/40\.71|74\.00/.test(text));
  set.now = NOW + 600000; set.paint = {}; await w.check(); assert.strictEqual(w.sharpen(ha).sky, 'cloudy');
  set.paint = { [here]: ORANGE }; set.now += 600000; await w.check(); assert.strictEqual(w.sharpen(ha).sky, 'pouring');
  w.configure(false, PLACE); assert.strictEqual(w.sharpen(ha), ha); assert.strictEqual(w.timer, null);
});
test('Without an answer Home Assistant stays in charge', async () => {
  const { w, set } = make({ radar: 503, meteo: 500 }), said = [], ha = { sky: 'rainy' }; w.on('problem', (p) => said.push(p));
  w.configure(true, PLACE); await settle(w); assert.strictEqual(w.sharpen(ha), ha); await w.check(); assert.deepStrictEqual(said, ['The rain radar gave error 503. Open-Meteo gave error 500.']);
  set.radar = 200; set.meteo = 200; await w.check(); assert.strictEqual(w.sharpen(ha).sky, 'cloudy'); assert.strictEqual(w.problem, '');
  set.now = NOW + 40 * 60000; assert.strictEqual(w.sharpen(ha), ha); w.configure(false);
  const odd = make({ host: 'https://evil.example' }); odd.w.configure(true, PLACE); await settle(odd.w); assert.ok(odd.asked.every((u) => !u.includes('evil'))); assert.match(odd.w.problem, /radar/); odd.w.configure(false);
  const old = make({ age: 90, paint: { [here]: BLUE } }); old.w.configure(true, PLACE); await settle(old.w); assert.strictEqual(old.w.sky, 'cloudy'); old.w.configure(false);
});
