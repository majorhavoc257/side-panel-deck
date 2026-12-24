const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { clean, Store } = require('../src/lib/store');
const { defaults } = require('../src/lib/defaults');
const { HomeAssistant } = require('../src/lib/homeassistant');
const { Landings, grade } = require('../src/lib/landings');
const { Pc } = require('../src/lib/pc');
const lyrics = require('../src/lib/lyrics');
const A320 = require('../src/ui/a320');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'deck-'));
const ui = (...files) => { const box = vm.createContext({ document: {}, structuredClone, window: {}, Map, Set }); box.window = box; for (const f of files) vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/ui', f), 'utf8'), box); return (code) => vm.runInContext(code, box); };

test('live tiles, sizes and hold actions survive a save, and nonsense does not', () => {
  const page = { id: 'x', keys: { 0: { show: { type: 'timer', minutes: 0 }, w: 99 }, 1: { show: { type: 'evil' }, w: 1, hold: 'no' }, 2: { action: { type: 'page', page: '~back' }, hold: { type: 'system', act: 'lock' }, h: 2 } } };
  const { keys } = clean({ pages: [page] }).pages[0];
  assert.deepStrictEqual(keys[0], { show: { type: 'timer', minutes: 5 }, w: 6 });
  assert.deepStrictEqual(keys[1], {});
  assert.deepStrictEqual(keys[2].hold, { type: 'system', act: 'lock' });
});
test('wide and tall buttons cover empty slots only', () => {
  const run = ui('shared.js');
  const at = (keys) => JSON.parse(run(`JSON.stringify(layoutOf({ columns: 3, rows: 2, keys: ${JSON.stringify(keys)} }).map((s) => [s.slot, s.w, s.h]))`));
  assert.deepStrictEqual(at({ 0: { w: 3 } }), [[0, 3, 1], [3, 1, 1], [4, 1, 1], [5, 1, 1]]);
  assert.deepStrictEqual(at({ 0: { w: 2, h: 2 }, 4: {} }), [[0, 2, 1], [2, 1, 1], [3, 1, 1], [4, 1, 1], [5, 1, 1]]);
  assert.deepStrictEqual(at({ 2: { w: 3, h: 9 } }), [[0, 1, 1], [1, 1, 1], [2, 1, 2], [3, 1, 1], [4, 1, 1]]);
});
test('everything on the shelf makes a button the deck accepts', () => {
  const run = ui('sim-catalog.js', 'catalog.js'), config = clean(defaults());
  const made = JSON.parse(run(`JSON.stringify(shelves({ config: ${JSON.stringify(config)}, status: { entities: { 'light.a': { name: 'A' }, 'scene.b': { name: 'B' } } }, apps: [{ id: 'x', name: 'X' }] }).flatMap(([, , items]) => items.map((i) => i.make())))`));
  assert.ok(made.length > 80);
  for (const k of made) { const [back] = Object.values(clean({ pages: [{ id: 'p', keys: { 0: k } }] }).pages[0].keys); assert.ok(back.show || back.action?.type, JSON.stringify(k)); assert.deepStrictEqual(back, k); }
  const icons = ui('icons.js')('Object.keys(ICONS).join()').split(',');
  for (const k of made) assert.ok(icons.includes(k.icon), k.icon);
});
test('backups are made, listed, restored by name and limited to 20', () => {
  const store = new Store(temp()), c = clean(defaults());
  store.save(c); assert.strictEqual(store.list().length, 0); // nothing to copy yet
  c.pages[0].name = 'Changed'; store.save(c);
  assert.deepStrictEqual(store.list().map((b) => b.why), ['auto']);
  store.save(c); assert.strictEqual(store.list().length, 1); // not on every save
  assert.strictEqual(store.read(store.list()[0].name).pages[0].name, 'Media');
  assert.throws(() => store.read('../deck.json'));
  for (let i = 0; i < 25; i++) fs.writeFileSync(path.join(store.backups, `${1e12 + i}-auto.json`), '{}');
  store.backup(); assert.strictEqual(store.list().length, 20);
  assert.strictEqual(store.list()[0].why, 'manual');
});

function flight(frames) {
  let now = 1e12;
  const l = new Landings(temp(), { SimConnectDataType: {}, SimConnectPeriod: {}, SimConnectConstants: {} }, () => now), out = [];
  l.handle = { requestDataOnSimObject() {} }; l.on('landing', (x) => out.push(x));
  const base = { ground: 0, agl: 100, touch: 0, vs: -150, g: 1, ias: 135, pitch: -4, bank: 1, wind: 10, windDir: 90, heading: 90 };
  for (const [ms, patch] of frames) { now += ms; l.sample({ ...base, ...patch }); }
  return out;
}
test('a landing is measured once, with its bounces', () => {
  const [one, ...more] = flight([[0, {}], [30000, {}], [50, { ground: 1, g: 1.3 }], [300, { ground: 1, touch: -180, g: 1.4 }], [6000, { ground: 1 }], [6000, { ground: 1 }]]);
  assert.strictEqual(more.length, 0);
  assert.deepStrictEqual([one.fpm, one.g, one.bounces, one.head, one.cross, one.grade], [180, 1.4, 0, 10, 0, 'Smooth']);
  const [b] = flight([[0, {}], [30000, {}], [50, { ground: 1 }], [400, { vs: -300 }], [900, { ground: 1 }], [6000, { ground: 1 }]]);
  assert.deepStrictEqual([b.bounces, b.fpm], [1, 300]);
});
test('go-arounds, spawning and taxiing are not landings', () => {
  assert.deepStrictEqual(flight([[0, {}], [30000, {}], [50, { ground: 1 }], [400, {}], [6000, {}], [30000, {}]]), []);
  assert.deepStrictEqual(flight([[0, {}], [500, { ground: 1 }], [6000, { ground: 1 }], [6000, { ground: 1 }]]), []);
  assert.strictEqual(grade(700, 0), 'Hard landing');
});

test('lyrics pick the timed version of the right length, and ask once', async () => {
  let asked = 0, url = '';
  const reply = [{ duration: 400, syncedLyrics: '[00:01.00] too long' }, { duration: 201, plainLyrics: 'plain' }, { duration: 204, syncedLyrics: '[ar:x]\n[00:02.50] two\n[00:01.00][01:00.00] one\n[00:05.00]' }];
  const get = async (u) => { asked++; url = String(u); return { ok: true, json: async () => reply }; };
  const song = { title: 'Some Song (feat. Guest) - Remastered 2011', artist: 'Band — Album', length: 200 };
  const r = await lyrics.find(song, get); await lyrics.find(song, get);
  assert.strictEqual(asked, 1); assert.ok(url.includes('artist_name=Band') && !url.includes('Album') && !url.includes('Guest'));
  assert.deepStrictEqual(r.lines, [{ at: 1, text: 'one' }, { at: 2.5, text: 'two' }, { at: 5, text: '' }, { at: 60, text: 'one' }]);
  assert.strictEqual(await lyrics.find({ title: 'x', artist: 'y', length: 10 }, async () => ({ ok: true, json: async () => [] })), null);
  await assert.rejects(lyrics.find({ title: 'x2', artist: 'y', length: 10 }, async () => ({ ok: false, status: 500 })));
});

test('the PC watcher runs only what is needed and refuses odd names', () => {
  const lines = [], spawned = [];
  const spawnImpl = (exe) => { const c = new EventEmitter(); c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.kill = () => {}; c.stdin.on('data', (d) => lines.push(...String(d).trim().split('\n'))); spawned.push(exe); return c; };
  const pc = new Pc({ spawnImpl, on: true });
  pc.start(); pc.watch({ mixer: true }); pc.watch({ mixer: true }); pc.setLevel('a.exe', 140); pc.setMute('a.exe', true);
  pc.fence({ x: 2560, y: 0, width: 720, height: 1920 }); pc.fence({ x: 2560, y: 0, width: 720, height: 1920 }); pc.fence(null);
  assert.throws(() => pc.setLevel('a|b', 3)); assert.throws(() => pc.setOutput('x\ny'));
  return new Promise((r) => setImmediate(r)).then(() => { pc.stop(); assert.deepStrictEqual(lines, ['watch|mixer', 'level|a.exe|100', 'mute|a.exe|1', 'fence|2560,0,3280,1920', 'fence|']); assert.strictEqual(spawned.length, 1); });
});

test('checklists read real aircraft values and tick only when they match', () => {
  const read = (values, ready = true, ticks = new Set()) => A320.reader({ ready, values, mcdu: null }, false, null, ticks);
  const list = (name) => A320.CHECKLISTS.findIndex(([n]) => n === name), done = (name, S) => A320.checked(list(name), S);
  const at = A320.CHECKLISTS[list('After start')][1].findIndex(([n]) => n === 'ENGINES 1 + 2');
  assert.strictEqual(done('After start', read({ S_ENG_MASTER_1: 1, S_ENG_MASTER_2: 0 }))[at], '');
  assert.strictEqual(done('After start', read({ S_ENG_MASTER_1: 1, S_ENG_MASTER_2: 1 }))[at], 'auto');
  assert.ok(done('Before start', read({}, false)).every((x) => x === '')); // no aircraft, no ticks
  const hand = A320.CHECKLISTS[0][1].findIndex(([, , t]) => !t);
  assert.strictEqual(A320.checked(0, read({}, true, new Set([`0:${hand}`])))[hand], 'hand');
});

test('sensors and weather follow what the deck shows', () => {
  const ha = new HomeAssistant(class {}), asked = [], seen = [];
  assert.deepStrictEqual(ha.sensors(), []);
  ha.extras = { 'sensor.t': { entity_id: 'sensor.t', state: '20', attributes: { friendly_name: 'T', unit_of_measurement: '°C' } }, 'weather.b': { entity_id: 'weather.b', state: 'sunny', attributes: {} }, 'weather.a': { entity_id: 'weather.a', state: 'rainy', attributes: {} } };
  assert.deepStrictEqual(ha.sensors(), [{ id: 'sensor.t', name: 'T', state: '20', unit: '°C' }]);
  assert.deepStrictEqual(ha.weathers().map((w) => w.id).sort(), ['weather.a', 'weather.b']);
  ha.status = 'connected'; ha.loadPast = (id) => asked.push(id); ha.request = async () => ({}); ha.on('reading', (r) => seen.push(r));
  ha.watch({ sensors: ['sensor.t'] });
  assert.deepStrictEqual(asked, ['sensor.t']); assert.strictEqual(seen[0]['sensor.t'].state, '20');
});
