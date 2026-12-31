const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { FakeDiscord } = require('./helpers/fake-discord');
const { play, readLink } = require('../src/lib/music');
const { clean, addFly, PRIVATE } = require('../src/lib/store');
const { defaults } = require('./helpers/filled-deck');
const { Discord } = require('../src/lib/discord');

test('playlist links open in the right app, and nothing else is opened', async () => {
  assert.deepStrictEqual(readLink('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc').open, ['spotify:playlist:37i9dQZF1DXcBWIGoYBM5M']);
  assert.strictEqual(readLink('https://open.spotify.com/intl-de/album/37i9dQZF1DXcBWIGoYBM5M').open[0], 'spotify:album:37i9dQZF1DXcBWIGoYBM5M');
  assert.strictEqual(readLink('https://music.apple.com/us/playlist/chill/pl.u-abc123?l=en').open[0], 'musics://music.apple.com/us/playlist/chill/pl.u-abc123?l=en');
  for (const bad of ['', undefined, 'https://evil.example/open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', 'https://music.apple.com.evil.example/x', 'https://music.apple.com/x" & calc', 'file:///c:/x', 'spotify:playlist:x']) assert.strictEqual(readLink(bad), null);
  const did = [], run = (how) => play('spotify:album:37i9dQZF1DXcBWIGoYBM5M', { open: async (x) => did.push(x), press: async () => how, pressPlay: () => did.push('key') });
  await run('played'); await run('none');
  assert.deepStrictEqual(did, ['spotify:album:37i9dQZF1DXcBWIGoYBM5M', 'spotify:album:37i9dQZF1DXcBWIGoYBM5M', 'key']);
});
test('the Fly button is made once, from what the deck already has', () => {
  const c = clean(defaults()); c.pages.unshift({ id: 'home', name: 'Home', header: 'home', columns: 3, rows: 5, fader: { type: 'volume' }, keys: {} });
  const bare = structuredClone(c); addFly(bare); assert.strictEqual(bare.pages[0].rows, 5);
  c.pages[1].keys[9] = { label: 'Sim', icon: 'plane', action: { type: 'app', id: 'steam://rungameid/2537590', name: 'MSFS' } }; c.pages[2].fader = { type: 'light', entity: 'light.room' };
  addFly(c); addFly(c);
  const k = clean(c).pages[0].keys[15];
  assert.strictEqual(c.pages[0].rows, 6); assert.strictEqual(k.w, 3); assert.deepStrictEqual(k.action.steps.map((s) => s.type), ['app', 'ha', 'music', 'page']); assert.ok(k.action.scene);
});
test('flight settings are checked and stay private', () => {
  const c = clean({ ...defaults(), flight: { simbrief: ' pilot_1 ' }, mood: { on: true, lights: ['light.a', 'light.a', 'lock.door', 'light.~gone'], level: 900 } });
  assert.strictEqual(c.flight.simbrief, 'pilot_1'); assert.deepStrictEqual(c.mood, { on: true, lights: ['light.a'], level: 100, flash: true });
  assert.strictEqual(clean(defaults()).flight.simbrief, ''); assert.strictEqual(clean({ ...defaults(), flight: { simbrief: '<x>' } }).flight.simbrief, '');
  for (const k of ['flight', 'mood', 'ha', 'discord', 'link']) assert.ok(PRIVATE.includes(k));
});
test('Discord notifications need their own yes, and a no keeps the sign-in', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dn-')), pipe = process.platform === 'win32' ? `\\\\.\\pipe\\dn-${process.pid}` : path.join(dir, 's'), app = new FakeDiscord(pipe); await app.start();
  const d = new Discord({ paths: () => [pipe], retry: 50, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ access_token: app.good, refresh_token: 'r', expires_in: 9e5 }) }) });
  t.after(async () => { d.stop(); await app.stop(); });
  const ready = (want) => new Promise((r) => { const look = (s) => { if (s.status === 'ready' && s.notes === want) { d.off('change', look); r(); } }; d.on('change', look); });
  let up = ready(false); d.configure('200000000000000001', { access: app.good, refresh: 'r', until: Date.now() + 9e8 }); await up;
  assert.ok(!app.asked.some((m) => m.evt === 'NOTIFICATION_CREATE'));
  app.refuseNotes = true; await assert.rejects(d.allowNotes(), /does not allow notifications/); assert.strictEqual(d.state.status, 'ready'); assert.ok(!d.tokens.notes);
  app.refuseNotes = false; up = ready(true); await d.allowNotes(); await up;
  const got = new Promise((r) => { d.once('note', r); });
  app.tell('NOTIFICATION_CREATE', { channel_id: '300000000000000002', title: 'Copilot', body: 'x'.repeat(900), icon_url: null, message: { content: 'x' } });
  const n = await got; assert.strictEqual(n.title, 'Copilot'); assert.strictEqual(n.body.length, 300); assert.strictEqual(n.channel, '300000000000000002');
});
