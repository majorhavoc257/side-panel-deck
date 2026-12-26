const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { WebSocket } = require('ws');
const { Plugins, asImage } = require('../src/lib/plugins');
const { unzip } = require('../src/lib/unzip');
const { clean } = require('../src/lib/store');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'plug-'));
const until = async (ok, what = 'it') => { for (let i = 0; i < 200; i++) { const v = await ok(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error(`Waited too long for ${what}`); };
// A small zip writer, enough to test the reader.
function zip(files) {
  const parts = [], dir = [];
  let at = 0;
  for (const [name, body] of Object.entries(files)) {
    const raw = Buffer.from(body), data = zlib.deflateRawSync(raw), n = Buffer.from(name), head = Buffer.alloc(30), c = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(head, n, data); dir.push(c, n); at += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(d.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, end]);
}
const deckWith = (...actions) => clean({ pages: [{ id: 'one', columns: 3, rows: 4, keys: Object.fromEntries(actions.map((a, i) => [i, { label: a.name || '', auto: true, action: a }])) }, { id: 'two', keys: {} }] });

// A plugin that writes down everything it hears. It speaks the protocol with Node's own WebSocket, like a real one does.
const LISTENER = `const fs = require('fs'), a = process.argv, get = (n) => a[a.indexOf(n) + 1];
const ws = new WebSocket('ws://127.0.0.1:' + get('-port')), heard = [];
ws.onopen = () => ws.send(JSON.stringify({ event: get('-registerEvent'), uuid: get('-pluginUUID') }));
ws.onmessage = (e) => { const m = JSON.parse(e.data); heard.push(m); fs.writeFileSync('heard.json', JSON.stringify(heard));
  const say = (event, payload) => ws.send(JSON.stringify({ event, context: m.context, payload }));
  if (m.event === 'willAppear') { say('setTitle', { title: 'Hello' }); say('setImage', { image: 'data:image/svg+xml;charset=utf8,<svg xmlns="http://www.w3.org/2000/svg" fill="#fff"/>' }); ws.send(JSON.stringify({ event: 'getGlobalSettings', context: get('-pluginUUID') })); }
  if (m.event === 'keyDown') { say('setSettings', { presses: (m.payload.settings.presses || 0) + 1 }); say('showOk'); ws.send(JSON.stringify({ event: 'openUrl', payload: { url: 'file:///C:/Windows' } })); ws.send(JSON.stringify({ event: 'openUrl', payload: { url: 'https://example.com/' } })); } };`;
const MANIFEST = { Name: 'Listener', Version: '1.0', Author: 'Test', CodePath: 'plugin.js', Nodejs: { Version: '20' }, ApplicationsToMonitor: { windows: ['Notepad.exe'] }, Actions: [{ UUID: 'com.test.listener.go', Name: 'Go', States: [{ Image: 'x' }, { Image: 'x' }] }, { UUID: 'com.test.listener.dial', Name: 'Dial', Controllers: ['Encoder'], States: [{}] }] };
const heardBy = (p) => { try { return JSON.parse(fs.readFileSync(path.join(p.root, 'com.test.listener.sdPlugin/heard.json'), 'utf8')); } catch { return []; } };

test('an Elgato plugin installs, shows its button, hears presses and keeps settings', async (t) => {
  const dir = temp(), links = [], p = new Plugins({ dir, link: (u) => links.push(u) }), faces = {};
  t.after(() => p.close());
  p.on('faces', (f) => Object.assign(faces, f));
  const file = path.join(dir, 'x.streamDeckPlugin');
  fs.writeFileSync(file, zip({ 'com.test.listener.sdPlugin/manifest.json': `\uFEFF${JSON.stringify(MANIFEST)}`, 'com.test.listener.sdPlugin/plugin.js': LISTENER }));
  assert.strictEqual(await p.install(file), 'Listener');
  assert.deepStrictEqual(p.list()[0].actions.map((a) => a.name), ['Go'], 'a dial is not a button');
  assert.strictEqual(p.list()[0].state, 'idle', 'nothing runs before a button needs it');

  const action = { type: 'plugin', plugin: 'com.test.listener', action: 'com.test.listener.go', id: 'key-1', name: 'Go' };
  p.setButtons(deckWith(action).pages); p.setPage('one');
  await until(() => faces['key-1']?.title === 'Hello' && faces['key-1'].image, 'the first picture');
  assert.match(Buffer.from(faces['key-1'].image.split(',')[1], 'base64').toString(), /fill="#fff"/);
  assert.deepStrictEqual(heardBy(p).slice(0, 2).map((m) => m.event), ['deviceDidConnect', 'willAppear']);

  await p.press(action);
  await until(() => heardBy(p).some((m) => m.event === 'keyUp'), 'the press');
  await until(() => p.settings('key-1').presses === 1, 'the settings');
  await until(() => faces['key-1'].state === 1 && faces['key-1'].flash?.kind === 'ok', 'the second state');
  assert.deepStrictEqual(links, ['https://example.com/'], 'only web addresses open');
  p.setPrograms(new Set(['notepad.exe']));
  await until(() => heardBy(p).some((m) => m.event === 'applicationDidLaunch'), 'the watched program');
  p.setPage('two');
  await until(() => heardBy(p).some((m) => m.event === 'willDisappear'), 'leaving the page');
  await p.press(action); // from another page, as one step of a longer button does
  await until(() => p.settings('key-1').presses === 2, 'a press while hidden');

  await p.turn('com.test.listener', false);
  assert.strictEqual(p.running.size, 0);
  await assert.rejects(p.press(action), /turned off/);
  p.flush();
  assert.strictEqual(new Plugins({ dir }).settings('key-1').presses, 2, 'settings are there next time');
  await p.turn('com.test.listener', true);
  await until(() => p.ready('com.test.listener'), 'starting again');
  p.setButtons(deckWith().pages);
  await until(() => p.running.size === 0, 'stopping when unused');
  await p.remove('com.test.listener');
  assert.deepStrictEqual(p.list(), []);
});

// A small real program, built on the spot, because many plugins are .exe files.
const csc = path.join(process.env.WINDIR || '', 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
test('a plugin that is a Windows program runs', { skip: !fs.existsSync(csc) }, async (t) => {
  const dir = temp(), at = path.join(dir, 'plugins/com.test.program.sdPlugin'), faces = {}; fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'p.cs'), `using System; using System.Net.WebSockets; using System.Text; using System.Threading; using System.Text.RegularExpressions;
class P { static void Main(string[] a) { Func<string, string> get = n => a[Array.IndexOf(a, n) + 1];
  if (!get("-info").StartsWith("{\\"application\\":{\\"font\\"")) { Console.Error.WriteLine(get("-info")); Environment.Exit(3); }
  var ws = new ClientWebSocket(); ws.ConnectAsync(new Uri("ws://127.0.0.1:" + get("-port")), CancellationToken.None).Wait();
  Action<string> say = s => ws.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(s)), WebSocketMessageType.Text, true, CancellationToken.None).Wait();
  say("{\\"event\\":\\"" + get("-registerEvent") + "\\",\\"uuid\\":\\"" + get("-pluginUUID") + "\\"}");
  var b = new byte[65536];
  while (true) { var r = ws.ReceiveAsync(new ArraySegment<byte>(b), CancellationToken.None).Result; if (r.MessageType == WebSocketMessageType.Close) return; var m = Encoding.UTF8.GetString(b, 0, r.Count);
    foreach (var e in new[] { "willAppear", "keyDown" }) if (m.Contains("\\"event\\":\\"" + e)) say("{\\"event\\":\\"setTitle\\",\\"context\\":\\"" + Regex.Match(m, "context\\":\\"([^\\"]+)").Groups[1].Value + "\\",\\"payload\\":{\\"title\\":\\"" + e + "\\"}}"); } } }`);
  require('child_process').execFileSync(csc, ['/nologo', '/out:p.exe', 'p.cs'], { cwd: at, stdio: 'inherit' });
  fs.writeFileSync(path.join(at, 'manifest.json'), JSON.stringify({ Name: 'Program', CodePathWin: 'p.exe', Actions: [{ UUID: 'com.test.program.x', Name: 'X', States: [{}] }] }));
  const p = new Plugins({ dir }), action = { type: 'plugin', plugin: 'com.test.program', action: 'com.test.program.x', id: 'exe-1' }; t.after(() => p.close());
  p.on('faces', (f) => Object.assign(faces, f));
  p.setButtons(deckWith(action).pages); p.setPage('one');
  await until(() => faces['exe-1']?.title === 'willAppear', 'the program');
  await p.press(action);
  await until(() => faces['exe-1'].title === 'keyDown', 'the press');
  await p.remove('com.test.program'); // Windows only lets go of the folder once the program is gone
  assert.ok(!fs.existsSync(at));
});

test('strangers cannot connect, and a plugin only reaches its own buttons', async (t) => {
  const p = new Plugins({ dir: temp() }); t.after(() => p.close());
  const port = await p.listen(), ws = new WebSocket(`ws://127.0.0.1:${port}`);
  ws.on('open', () => ws.send(JSON.stringify({ event: 'registerPlugin', uuid: 'guess' })));
  await new Promise((r) => ws.on('close', r));
  p.all.set('a', { id: 'a', dir: '/x', actions: [], watch: [] });
  p.keys.set('k', { id: 'k', plugin: 'b', action: 'x' });
  p.fromPlugin({}, p.all.get('a'), { event: 'setTitle', context: 'k', payload: { title: 'mine now' } });
  p.fromPlugin({}, p.all.get('a'), { event: 'setSettings', context: 'k', payload: { stolen: true } });
  assert.deepStrictEqual([p.faces.size, p.data.keys.k], [0, undefined]);
});

test('locked, damaged and harmful plugin files are refused with a reason', async () => {
  const dir = temp(), p = new Plugins({ dir }), put = (files) => { const f = path.join(dir, 'x.zip'); fs.writeFileSync(f, Buffer.isBuffer(files) ? files : zip(files)); return p.install(f); };
  await assert.rejects(put({ 'com.a.b.sdPlugin/manifest.json': Buffer.from([1, 2, 3, 0, 9]) }), /locked by Elgato/);
  await assert.rejects(put({ '../evil.sdPlugin/manifest.json': '{}' }), /outside its own folder/);
  await assert.rejects(put({ 'com.a.b.sdPlugin/../../evil.txt': 'x' }), /outside its own folder/);
  await assert.rejects(put({ 'readme.txt': 'hello' }), /no plugin in this file/);
  await assert.rejects(put(Buffer.from('not a zip at all, really not')), /damaged/);
  await assert.rejects(put({ 'plugin.json': '{"id":"../up"}' }), /name the deck cannot use/);
  assert.deepStrictEqual(fs.readdirSync(p.root), [], 'nothing is left behind');
  const whole = zip({ 'a/b.txt': 'hello' });
  assert.strictEqual((await unzip(whole))[0].data.toString(), 'hello');
  assert.strictEqual(asImage('/tmp/x', '../../etc/passwd'), null);
});

test('the example plugin works: buttons, page, theme', async (t) => {
  const p = new Plugins({ dir: temp() }), faces = {}, pages = []; t.after(() => p.close());
  p.on('faces', (f) => Object.assign(faces, f)); p.on('page', (m) => pages.push(m.data));
  await p.copy(path.join(__dirname, '../src/example/starter.deckPlugin'));
  const [it] = p.list();
  assert.deepStrictEqual([it.actions.length, it.pages[0].id, it.themes[0].id], [2, 'scores', 'p-starter-mint']);
  const counter = { type: 'plugin', plugin: 'starter', action: 'counter', id: 'cnt-1' };
  p.save('cnt-1', { step: 5 });
  p.setButtons(deckWith(counter).pages); p.setPage('one');
  await until(() => faces['cnt-1']?.value === '0', 'the counter');
  await p.press(counter); await p.press(counter);
  await until(() => faces['cnt-1'].value === '10' && faces['cnt-1'].on, 'counting');
  assert.strictEqual(p.settings('cnt-1').count, 10);
  p.showPage('starter', 'scores');
  p.toPage('starter', 'scores', { add: 1 });
  await until(() => pages.at(-1)?.scores[1] === 1, 'the score');
  assert.ok(p.asset('starter', '/scores.html').endsWith('scores.html'));
  assert.strictEqual(p.asset('starter', '/../../plugin-data.json'), null);
});

test('a plugin that keeps crashing is stopped with a reason', async (t) => {
  const dir = temp(), at = path.join(dir, 'plugins/broken.deckPlugin'); fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'plugin.json'), JSON.stringify({ name: 'Broken', main: 'main.js', buttons: [{ id: 'x' }] }));
  fs.writeFileSync(path.join(at, 'main.js'), 'module.exports = () => { throw new Error("no luck"); };');
  const p = new Plugins({ dir }); t.after(() => p.close());
  p.setButtons(deckWith({ type: 'plugin', plugin: 'broken', action: 'x', id: 'brk-1' }).pages); p.setPage('one');
  await until(() => p.list()[0].state === 'error');
  assert.match(p.list()[0].note, /no luck/);
});

test('plugin buttons, pages and themes survive the layout check', () => {
  const a = { type: 'plugin', plugin: 'x', action: 'y', id: 'same-id' };
  const c = clean({ look: { skin: 'p-starter-mint' }, pages: [{ id: 'a', keys: { 0: { action: a }, 1: { action: { ...a } }, 2: { action: { type: 'multi', steps: [{ ...a }] } } } }, { id: 'b', header: 'plugin', plugin: 'starter/scores' }, { id: 'c', header: 'plugin', plugin: '../x' }] });
  assert.deepStrictEqual(c.pages.map((p) => p.id), ['a', 'b']);
  const ids = [c.pages[0].keys[0].action, c.pages[0].keys[1].action, c.pages[0].keys[2].action.steps[0]];
  assert.strictEqual(new Set(ids.map((x) => x.id)).size, 3);
  assert.strictEqual(ids[1].from, 'same-id');
  assert.strictEqual(c.look.skin, 'p-starter-mint');
  assert.deepStrictEqual(clean(c).pages, c.pages, 'a second check changes nothing');
});
