const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { Crew, script, place, clock, spoken, early } = require('../src/lib/crew');
const { Voice } = require('../src/lib/voice');

function fly(craft = null, config = {}) {
  let t = 1e9; const heard = [], music = [];
  const crew = new Crew({ now: () => t, craft: () => craft, sc: {} });
  crew.configure({ v1: 0, vr: 0, ...config });
  crew.on('say', (l) => heard.push(l.id)); crew.on('music', (on) => music.push(on));
  const s = { eng1: 0, eng2: 0, belts: 1, beacon: 0, strobe: 0, local: 36000, temp: 15, gear: 1, flaps: 0, msl: 100 }, f = { here: true, ground: true, agl: 0, gs: 0, vs: 0, phase: 'ground', left: null, eta: null };
  const go = (seconds, now = {}, flight = {}) => { Object.assign(s, now); Object.assign(f, flight); crew.flight = { ...f }; for (let i = 0; i < seconds; i++) { t += 1000; crew.slow({ ...s }); } };
  const roll = (...speeds) => { for (const [ias, more] of speeds.map((x) => [x].flat())) crew.fast({ ground: 1, ias, vs: 0, agl: 0, ...more }); };
  const new_ = () => heard.splice(0);
  return { crew, go, roll, new: new_, music };
}

test('The cabin crew speaks once at each part of a whole flight', () => {
  const x = fly();
  x.go(3); assert.deepStrictEqual(x.music, []);
  x.go(60); assert.deepStrictEqual([x.new(), x.music], [['welcome'], [true]]);
  x.go(10, { beacon: 1 }); assert.deepStrictEqual([x.new(), x.music], [['doors'], [true, false]]);
  x.go(40, { eng1: 1, eng2: 1 }, { gs: 12 }); assert.deepStrictEqual(x.new(), ['safety']);
  x.go(10, { strobe: 1 }); assert.deepStrictEqual(x.new(), ['takeoff']);
  x.go(60, { msl: 5000, gear: 0 }, { ground: false, agl: 5000, gs: 240, vs: 2500, phase: 'climb' }); assert.deepStrictEqual(x.new(), ['call-gear-up']);
  x.go(10, { belts: 0 }, { agl: 9000 }); assert.deepStrictEqual(x.new(), ['belts-off']);
  x.go(5, { msl: 10500 }); assert.deepStrictEqual(x.new(), ['climb', 'call-ten']);
  x.go(200, { msl: 36000 }, { agl: 36000, vs: 0, phase: 'cruise', eta: 5400 }); assert.deepStrictEqual(x.new(), ['cruise']);
  x.go(5, { belts: 1 }); assert.deepStrictEqual(x.new(), ['bumpy']);
  x.go(20, { msl: 30000 }, { vs: -1800, phase: 'descent', eta: 1500 }); assert.deepStrictEqual(x.new(), ['descent']);
  x.go(5, { msl: 9900 }); assert.deepStrictEqual(x.new(), ['prepare']);
  x.go(20, { msl: 2400, gear: 1 }, { agl: 2300, vs: -700, phase: 'approach' }); assert.deepStrictEqual(x.new(), ['call-gear-down', 'landing']);
  x.go(20, { msl: 100 }, { ground: true, agl: 0, vs: 0, gs: 20, phase: 'ground' }); assert.deepStrictEqual(x.new(), ['landed']);
  x.go(60, { eng1: 0, eng2: 0, belts: 0 }, { gs: 0 }); assert.deepStrictEqual([x.new(), x.music.at(-1)], [['sign', 'goodbye'], true]);
  x.go(520, { beacon: 0 }); assert.ok(x.new().includes('welcome'), 'the next passengers board'); 
});

test('Joining in the middle of a flight does not catch up on what was missed', () => {
  const x = fly();
  x.go(120, { eng1: 1, eng2: 1, msl: 35000, belts: 0 }, { ground: false, agl: 35000, gs: 450, phase: 'cruise', eta: 3000 });
  assert.deepStrictEqual(x.new(), ['cruise']);
  const y = fly();
  y.go(30, { eng1: 1, eng2: 1 }, { gs: 10 }); assert.deepStrictEqual([y.new(), y.music], [[], []]);
  const off = fly(null, { cabin: false }); off.go(90); off.go(10, { beacon: 1 }); assert.deepStrictEqual([off.new(), off.music], [[], [true, false]], 'the boarding music has its own switch');
});

test('Music that was started or stopped by hand stays that way', () => {
  const x = fly(); x.go(60); x.crew.stop(); x.go(60); assert.strictEqual(x.crew.playing, false);
  x.crew.start(); x.go(30); assert.strictEqual(x.crew.playing, true); x.go(10, { beacon: 1 }); assert.strictEqual(x.crew.playing, false, 'leaving the gate ends it');
  x.go(20, { eng1: 1 }); x.crew.start(); x.go(60); assert.strictEqual(x.crew.playing, true, 'with the engines on it plays when asked');
  assert.ok(x.crew.done.doors); x.crew.stop(); x.go(20); assert.strictEqual(x.crew.playing, false);
  const y = fly(null, { cabin: false }); y.go(10, { eng1: 1 }); y.crew.start(); y.go(60); assert.strictEqual(y.crew.playing, true);
});

test('The copilot calls the takeoff speeds once and stays quiet after a rejected takeoff and while slowing down', () => {
  const x = fly({ v1: 141, vr: 145, airbus: false }); x.go(5, { eng1: 1 }); x.new();
  x.roll(0, 30, 79, 81, 120, 142, 146, 150); assert.deepStrictEqual(x.new(), ['call-80', 'call-v1', 'call-rotate']);
  x.roll([155, { ground: 0, agl: 10, vs: 900 }], [160, { ground: 0, agl: 60, vs: 1500 }], [165, { ground: 0, agl: 200, vs: 1500 }]); assert.deepStrictEqual(x.new(), ['call-climb']);
  x.crew.flown = true;
  x.roll([140, { ground: 0, agl: 5, vs: -300 }], 138, 100, 70, 59, 40, 30); assert.deepStrictEqual(x.new(), ['call-60']);
  x.crew.flown = false;
  x.roll(0, 50, 85, 70, 60, 90, 145, 150); assert.deepStrictEqual(x.new(), ['call-80'], 'rejected');
  const a = fly({ airbus: true, v1: 0, vr: 0 }, { v1: 130, vr: 132 }); a.go(5, { eng1: 1 }); a.new();
  a.roll(0, 10, 82, 101, 131, 133); assert.deepStrictEqual(a.new(), ['call-100', 'call-v1', 'call-rotate']);
  assert.strictEqual(a.crew.speeds().from, 'you');
});

test('Flaps are called once the lever rests', () => {
  const craft = { flaps: 0 }, x = fly(craft); x.go(3, { eng1: 1 }); x.new();
  craft.flaps = 1; x.go(1); craft.flaps = 5; x.go(3); assert.deepStrictEqual(x.new(), ['call-flaps-5']);
});

test('Announcements read naturally', () => {
  assert.strictEqual(place({ name: 'LOS ANGELES INTL' }), 'Los Angeles International'); assert.strictEqual(place({ name: 'London Heathrow Airport' }), 'London Heathrow Airport');
  assert.deepStrictEqual([clock(0), clock(45000), clock(-60)], ['12:00 AM', '12:30 PM', '11:59 PM']);
  assert.deepStrictEqual([spoken(3), spoken(62), spoken(125)], ['5 minutes', '1 hour', '2 hours and 5 minutes']);
  for (const id of ['welcome', 'landed', 'cruise', 'descent', 'goodbye']) assert.ok(!/undefined|NaN|null/.test(script(id, {}, null)), id);
  assert.ok(early(true).every(Boolean) && early(false).every(Boolean));
});

test('Lines are made once, ElevenLabs falls back to Windows, and the key stays out of errors', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-')), asked = [], made = [];
  let answer = () => new Response(Buffer.from('mp3'));
  const v = new Voice({ dir, warn: () => {}, fetchImpl: async (url, o) => { asked.push([url, o]); return answer(); }, windows: async (job) => { for (const l of job.lines) { made.push(l.text); fs.writeFileSync(l.file, 'wav'); } } });
  await v.prepare('pilot', ['One.', 'Two.']); assert.strictEqual(String(await v.say('pilot', 'One.')), 'wav'); assert.deepStrictEqual(made, ['One.', 'Two.']);
  v.setKey('sk_secret'); v.configure({ engine: 'eleven', pilot: 'abcdefghij0123456789' });
  assert.strictEqual(String((await Promise.all([v.say('pilot', 'One.'), v.say('pilot', 'One.')]))[0]), 'mp3'); assert.strictEqual(asked.length, 1);
  assert.strictEqual(asked[0][1].headers['xi-api-key'], 'sk_secret'); assert.ok(!asked[0][0].includes('sk_secret'));
  assert.strictEqual(String(await v.say('cabin', 'Hello.')), 'wav', 'no voice picked for the cabin');
  answer = () => new Response(JSON.stringify({ detail: { status: 'quota_exceeded' } }), { status: 401 });
  assert.strictEqual(String(await v.say('pilot', 'Three.')), 'wav'); assert.match(v.problem, /credits are used up/); assert.ok(!v.problem.includes('sk_'));
});

test('Windows itself can speak', { skip: process.platform !== 'win32' }, async (t) => {
  const v = new Voice({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'voice-')) }), all = await v.windowsVoices();
  t.diagnostic(`voices: ${all.map((x) => `${x.name} ${x.gender} ${x.language}`).join(' | ')}`);
  assert.ok(all.length);
  const started = Date.now(); await v.prepare('pilot', early(false)); t.diagnostic(`all calls made in ${Date.now() - started} ms`);
  for (const [who, text] of [['pilot', early(false)[1]], ['cabin', script('safety')]]) {
    const wav = await v.say(who, text); t.diagnostic(`${who}: ${wav.length} bytes`);
    assert.strictEqual(wav.toString('latin1', 0, 4), 'RIFF'); assert.ok(wav.length > 8000);
  }
});

test('A flight that is still loading is not a flight in the air', () => {
  const x = fly();
  x.go(90, {}, { ground: false, agl: 900, gs: 0, phase: 'cruise' }); assert.deepStrictEqual([x.new(), x.music], [[], []]);
  x.go(60, {}, { ground: true, agl: 0, phase: 'ground' }); assert.deepStrictEqual(x.new(), ['welcome']); assert.deepStrictEqual(x.music, [true]);
  const y = fly(); y.go(90, { eng1: 1, msl: 30000 }, { ground: false, agl: 30000, gs: 450, phase: 'cruise' }); assert.deepStrictEqual(y.new(), ['cruise']);
  y.crew.moved(); y.go(60, { eng1: 0, msl: 100 }, { ground: true, agl: 0, gs: 0, phase: 'ground' }); assert.deepStrictEqual(y.new(), ['welcome']); // the next flight, loaded from the menu
});
test('Your own boarding songs are copied, checked and cleared out', async () => {
  const { Tunes, cleanSongs } = require('../src/lib/tunes'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-')), put = (n, text = 'x') => { const f = path.join(dir, n); fs.writeFileSync(f, text); return f; };
  const t = new Tunes(dir), r = await t.add([put('My Song.MP3', 'music'), put('list.txt'), put('empty.ogg', ''), path.join(dir, 'gone.wav')]);
  assert.strictEqual(r.songs.length, 1); assert.strictEqual(r.songs[0].name, 'My Song'); assert.strictEqual(r.problems.length, 3); assert.ok(!r.problems.join().includes(dir));
  fs.rmSync(path.join(dir, 'My Song.MP3')); assert.strictEqual(String(await t.read(r.songs[0].id)), 'music');
  await assert.rejects(async () => t.read('../deck.json'), /gone/);
  assert.strictEqual((await t.add([put('b.mp3')], 100)).songs.length, 0);
  assert.deepStrictEqual(cleanSongs([...r.songs, ...r.songs, { id: '../x.mp3', name: 'x' }, null]), r.songs);
  t.tidy(r.songs); await t.read(r.songs[0].id); t.tidy([]); await assert.rejects(() => t.read(r.songs[0].id), /gone/);
});
