const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { FakeDiscord } = require('./helpers/fake-discord');
const { Discord } = require('../src/lib/discord');
const { clips, clip } = require('../src/lib/board');
const { clean, addFly, addPet, PRIVATE } = require('../src/lib/store');
const { defaults } = require('./helpers/filled-deck');

test('the soundboard lists sounds only, and reads nothing outside its folders', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-'));
  for (const f of ['B 10.mp3', 'B 2.WAV', 'notes.txt']) fs.writeFileSync(path.join(dir, f), f);
  assert.deepStrictEqual(clips({ dir, starters: false }).map((c) => c.name), ['B 2', 'B 10']);
  assert.strictEqual(String(clip({ dir }, 'own/B 10.mp3')), 'B 10.mp3');
  for (const bad of ['own/notes.txt', 'own/../secret.mp3', 'deck/../../main.js', '', 'own/']) assert.throws(() => clip({ dir, starters: true }, bad));
  const ours = clips({ dir: path.join(dir, 'gone'), starters: true });
  assert.ok(ours.length >= 10 && ours.every((c) => clip({ dir: '', starters: true }, c.id).length > 2000));
  assert.ok(PRIVATE.includes('board'));
});

const call = async () => {
  const pipe = process.platform === 'win32' ? `\\\\?\\pipe\\deck-board-${process.pid}-${Math.random()}` : path.join(os.tmpdir(), `deck-board-${process.pid}-${Math.random()}`);
  const app = new FakeDiscord(pipe); await app.start();
  const d = new Discord({ paths: () => [pipe] });
  const up = new Promise((r) => d.on('change', (s) => { if (s.status === 'ready') r(); }));
  d.configure('200000000000000001', { access: app.good, refresh: 'r', until: Date.now() + 9e8 }); await up;
  return { app, d, input: () => app.settings.input.device_id, end: async () => { d.stop(); await app.stop(); } };
};
test('a call borrows the cable and gets its microphone and filters back', async () => {
  const { app, d, input, end } = await call();
  const both = await Promise.all([d.lend(5), d.lend(5)]);
  assert.deepStrictEqual(both, [{ mic: 'Microphone (Desk Mic)' }, { mic: 'Microphone (Desk Mic)' }]);
  assert.strictEqual(input(), 'cable-1'); assert.strictEqual(app.settings.noise_suppression, false);
  await d.lend(0);
  assert.strictEqual(input(), 'mic-1'); assert.strictEqual(app.settings.noise_suppression, true); assert.strictEqual(app.settings.echo_cancellation, true);
  await d.lend(0.05); assert.strictEqual(input(), 'cable-1');
  await new Promise((r) => setTimeout(r, 250)); assert.strictEqual(input(), 'mic-1', 'the timer gives it back');
  await end();
});
test('no cable is an error, and a microphone already on the cable is left alone', async () => {
  const { app, d, input, end } = await call();
  app.settings.input.device_id = 'cable-1';
  assert.deepStrictEqual(await d.lend(5), { mic: '' }); await d.lend(0); assert.strictEqual(input(), 'cable-1');
  app.settings.input.available_devices.pop(); app.settings.input.device_id = 'mic-1';
  await assert.rejects(d.lend(5), /virtual cable/); assert.strictEqual(input(), 'mic-1');
  await end();
});
test('the pet moves in once, beside the Fly button when that has room', () => {
  const home = () => ({ id: 'home', name: 'Home', header: 'home', columns: 3, rows: 5, fader: { type: 'volume' }, keys: {} });
  const c = clean(defaults()); c.pages.unshift(home()); c.pages[1].keys[9] = { label: 'Sim', action: { type: 'app', id: 'steam://rungameid/2537590', name: 'Sim' } };
  addFly(c); addPet(c); addPet(c);
  assert.strictEqual(c.pages[0].rows, 6); assert.strictEqual(c.pages[0].keys[15].w, undefined); assert.deepStrictEqual([c.pages[0].keys[16].show.type, c.pages[0].keys[16].w], ['pet', 2]);
  const plain = clean(defaults()); plain.pages.unshift(home()); addPet(plain);
  assert.strictEqual(clean(plain).pages[0].keys[15].show.type, 'pet');
  const full = clean(defaults()); full.pages.unshift({ ...home(), rows: 7 }); addPet(full); assert.strictEqual(full.pages[0].rows, 7);
});
