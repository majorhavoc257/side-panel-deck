const test = require('node:test');
const assert = require('node:assert');
const M = require('../src/ui/metar');
const { Reports } = require('../src/lib/reports');
const NOW = Date.UTC(2026, 11, 31, 6, 0);

test('Airport reports are read the way they are written around the world', () => {
  let m = M.read('METAR KLAX 310553Z 25012G20KT 10SM FEW015 BKN035CB OVC250 18/M02 A2992 RMK AO2 SLP132 T01830022', NOW);
  assert.deepStrictEqual([m.id, m.wind, m.miles, m.more, m.ceiling, m.temp, m.dew, m.inches, m.hpa, m.category], ['KLAX', { from: 250, speed: 12, gust: 20 }, 10, true, 3500, 18, -2, 29.92, 1013, 'VFR']);
  assert.strictEqual(m.at, Date.UTC(2026, 11, 31, 5, 53));
  m = M.read('KSFO 310556Z VRB03KT 1 1/2SM -RA BR OVC004 12/11 A2975', NOW);
  assert.deepStrictEqual([m.wind.from, m.miles, m.weather, m.category], [null, 1.5, ['light rain', 'mist'], 'LIFR']);
  m = M.read('EGLL 310550Z AUTO 27008MPS 240V300 3500 +SHRA VCTS SCT012 BKN020 07/05 Q0998 TEMPO 1500 TSRA=', NOW);
  assert.deepStrictEqual([m.wind.speed, m.wind.swings, m.metres, m.weather, m.hpa, m.category], [16, [240, 300], 3500, ['heavy rain showers', 'thunderstorm nearby'], 998, 'IFR']);
  m = M.read('LFPG 310530Z 00000KT CAVOK M03/M05 Q1030 NOSIG', NOW);
  assert.deepStrictEqual([m.wind.speed, m.more, m.temp, m.category], [0, true, -3, 'VFR']);
  assert.strictEqual(M.read('KDEN 010553Z 36010KT 1/4SM FZFG VV002 M04/M04 A3010', Date.UTC(2027, 0, 1, 6)).weather[0], 'freezing fog');
  assert.strictEqual(M.read('KDEN 312353Z 36010KT 10SM CLR 01/M04 A3010', Date.UTC(2027, 0, 1, 1)).at, Date.UTC(2026, 11, 31, 23, 53));
  for (const bad of ['', null, 'nonsense', 'KLAX', '<html>', 'KLAX 310553Z', 'KLAX 310553Z /////KT //// // ////// ///// Q////']) assert.doesNotThrow(() => M.read(bad, NOW));
  assert.strictEqual(M.read('KLAX 310553Z /////KT //// // ////// ///// Q////', NOW).category, null);
});
test('The best runway is into the wind, and the longer of two equals', () => {
  // two parallel east-west runways and a shorter north-south one, in the map's own units
  const airport = ['TEST', '', '', '', 0, 0, 0, 0, [['07L', '25R', 0, -180, 0, 180], ['07R', '25L', -20, -120, -20, 120], ['18', '36', 80, 0, -80, 0]]], ends = M.ends(airport), at = (from, speed, gust) => M.best(ends, { from, speed, gust });
  assert.strictEqual(ends.length, 6); assert.ok(Math.abs(ends[0].heading - 90) < 0.01 && Math.abs(ends[0].feet - 13133) < 60);
  assert.strictEqual(at(260, 12).name, '25R'); assert.strictEqual(at(100, 12).name, '07L'); assert.strictEqual(at(350, 25).name, '36'); assert.strictEqual(at(180, 25).name, '18');
  assert.ok(at(260, 0).free && at(null, 3).free && ['07L', '25R'].includes(at(null, 3).name));
  assert.deepStrictEqual(M.against({ from: 300, speed: 20, gust: 30 }, 270), { head: 17, cross: 15, side: 'right' });
  assert.strictEqual(M.against({ from: 240, speed: 20 }, 270).side, 'left'); assert.ok(M.against({ from: 90, speed: 20 }, 270).head === -20);
  assert.strictEqual(M.best([], null), null);
});
test('Reports are asked for once, kept a while and survive a lost connection', async () => {
  const asked = []; let now = 1e12, mode = 'ok';
  const r = new Reports({ now: () => now, fetchImpl: async (u) => {
    asked.push(u); if (mode === 'down') throw new Error('x'); if (mode === 'busy') return { status: 429, ok: false };
    if (u.includes('/data/')) return { status: 404, ok: false };
    return { status: 200, ok: true, text: async () => 'METAR KLAX 310553Z 25012KT 10SM CLR 18/02 A2992\nKLAX 310453Z 01001KT 10SM CLR 18/02 A2992\n' };
  } });
  const a = await Promise.all([r.get(['KLAX', 'KSMO']), r.get(['KSMO', 'KLAX', 'x&y=1', null])]);
  assert.strictEqual(asked.length, 2); assert.ok(asked[1].endsWith('/api/site/metar?ids=KLAX,KSMO&format=raw')); assert.deepStrictEqual(Object.keys(a[1].reports), ['KLAX']); assert.ok(a[0].reports.KLAX.includes('310553Z'));
  await r.get(['KLAX']); assert.strictEqual(asked.length, 2);
  now += 6 * 60000; mode = 'down'; const old = await r.get(['KLAX']); assert.ok(old.reports.KLAX && old.problem);
  await assert.rejects(r.get(['KJFK']), /reached/); mode = 'busy'; await assert.rejects(r.get(['KJFK']), /wait/);
  assert.deepStrictEqual((await r.get('KLAX')).reports, {});
});
