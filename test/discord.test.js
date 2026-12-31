const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const { Discord } = require('../src/lib/discord');
const { FakeDiscord, voice } = require('./helpers/fake-discord');
const { clean, withDiscord } = require('../src/lib/store');
const { defaults } = require('./helpers/filled-deck');

const APP = '200000000000000001';
const pipe = () => { const id = crypto.randomBytes(6).toString('hex'); return process.platform === 'win32' ? `\\\\.\\pipe\\fake-discord-${id}` : path.join(os.tmpdir(), `fake-discord-${id}`); };
const until = async (check) => { for (let i = 0; i < 300; i++) { if (check()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail(`never happened: ${check}`); };
const answer = (body, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => body });
async function setup(t, { tokens = null, fetchImpl } = {}) {
  const app = new FakeDiscord(pipe()), forms = [], saved = [];
  await app.start();
  const deck = new Discord({ paths: () => [app.pipe], retry: 30, fetchImpl: async (url, o) => { const form = Object.fromEntries(o.body); forms.push(form); return fetchImpl ? fetchImpl(form, app) : answer({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 1000000 }); } });
  deck.on('tokens', (x) => saved.push(x));
  deck.configure(APP, tokens);
  t.after(async () => { deck.stop(); await app.stop(); });
  return { app, deck, forms, saved };
}
const signedIn = { access: 'access-1', refresh: 'refresh-1', until: Date.now() + 9e8 };

test('signing in uses a one-time proof instead of a client secret', async (t) => {
  const { app, deck, forms, saved } = await setup(t);
  await until(() => deck.state.status === 'signin');
  await deck.login();
  assert.strictEqual(deck.state.status, 'ready');
  const ask = app.asked.find((m) => m.cmd === 'AUTHORIZE').args;
  assert.strictEqual(crypto.createHash('sha256').update(forms[0].code_verifier).digest('base64url'), ask.code_challenge);
  assert.strictEqual(forms[0].code, 'the-code');
  assert.ok(!('client_secret' in forms[0]));
  assert.strictEqual(saved.at(-1).access, 'access-1');
});
test('the call shows people, talking, mutes and leaving', async (t) => {
  const { app, deck } = await setup(t, { tokens: signedIn });
  await until(() => app.asked.some((m) => m.evt === 'SPEAKING_STOP'));
  assert.strictEqual(deck.state.channel.name, 'Flight deck');
  assert.strictEqual(deck.state.people[1].level, 80);
  app.tell('SPEAKING_START', { user_id: '100000000000000002' });
  await until(() => deck.state.people[1].speaking);
  app.tell('VOICE_STATE_UPDATE', voice('100000000000000002', 'Copilot', { voice_state: { self_mute: true } }));
  await until(() => deck.state.people[1].muted);
  assert.ok(deck.state.people[1].speaking); // an update says nothing about talking
  app.tell('VOICE_STATE_DELETE', voice('100000000000000003', 'Tower'));
  await until(() => deck.state.people.length === 2);
  await deck.act({ act: 'mute' }); await until(() => deck.state.mute);
  await deck.act({ act: 'deafen' }); await until(() => deck.state.deaf);
  await deck.act({ act: 'mute' }); await until(() => !deck.state.deaf && !deck.state.mute); // unmuting while deafened does both
  await deck.tune('100000000000000002', { level: 900 });
  assert.deepStrictEqual(app.asked.at(-1).args, { user_id: '100000000000000002', volume: 200 });
  await deck.act({ act: 'leave' }); await until(() => !deck.state.channel);
  assert.deepStrictEqual(deck.state.people, []);
  assert.deepStrictEqual(await deck.rooms('300000000000000009'), [{ id: '300000000000000003', name: 'Lounge', people: [] }, { id: '300000000000000001', name: 'Flight deck', people: ['Pilot', 'Copilot', 'Tower'].map((name, i) => ({ id: `10000000000000000${i + 1}`, name, avatar: null, muted: false, deaf: false })) }]);
  assert.strictEqual((await deck.inside([{ id: '300000000000000001', name: 'Flight deck' }]))[0].people.length, 3); // in Discord's order, without text channels
  assert.deepStrictEqual(await deck.servers(), [{ id: '300000000000000009', name: 'Hangar' }]);
  assert.strictEqual(await deck.serverIcon('300000000000000009'), null);
});
test('an old sign-in is renewed, and a withdrawn one asks again', async (t) => {
  const a = await setup(t, { tokens: { ...signedIn, access: 'old', until: 0 }, fetchImpl: (form, app) => { app.good = 'access-2'; return answer({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 1000000 }); } });
  await until(() => a.deck.state.status === 'ready');
  assert.deepStrictEqual([a.forms[0].grant_type, a.forms[0].refresh_token, a.saved.at(-1).refresh], ['refresh_token', 'refresh-1', 'refresh-2']);
  const b = await setup(t, { tokens: { ...signedIn, access: 'old' }, fetchImpl: () => answer({ error: 'invalid_grant' }, false) });
  await until(() => b.deck.state.status === 'signin');
  assert.strictEqual(b.saved.at(-1), null);
});
test('Discord closing and opening again reconnects', async (t) => {
  const { app, deck } = await setup(t, { tokens: signedIn });
  await until(() => deck.state.status === 'ready');
  await app.stop();
  await until(() => deck.state.status === 'closed');
  await assert.rejects(deck.act({ act: 'mute' }), /not running/);
  await app.start();
  await until(() => deck.state.status === 'ready' && deck.state.channel);
});
test('the Discord page joins once and stays deleted', () => {
  const c = withDiscord(clean(defaults()));
  assert.strictEqual(c.pages.filter((p) => p.header === 'discord').length, 1);
  c.pages = c.pages.filter((p) => p.header !== 'discord');
  assert.ok(!withDiscord(c).pages.some((p) => p.header === 'discord'));
  assert.strictEqual(clean({ ...defaults(), discord: { id: 'x' } }).discord.id, '');
});
