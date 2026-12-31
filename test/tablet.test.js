// The flight bag: who gets in, what a guest can fetch, and which windows count as the simulator's.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');
const { Tablet, atHome, addresses, deviceName } = require('../src/lib/tablet');
const { simWindows } = require('../src/lib/cast');
const { drawQr } = require('../src/lib/qr');
const { defaults } = require('./helpers/filled-deck');
const { clean, PRIVATE } = require('../src/lib/store');

const until = (thing, event) => new Promise((r) => thing.once(event, r));
async function open(t, answer = async () => null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tablet-'));
  const bag = new Tablet({ dir, port: 0, bind: '127.0.0.1', answer });
  t.after(() => { bag.set(false); fs.rmSync(dir, { recursive: true, force: true }); });
  bag.set(true); await until(bag, 'change');
  const host = `127.0.0.1:${bag.port}`;
  const ask = (method, url, headers = {}) => new Promise((done, fail) => {
    const r = http.request({ host: '127.0.0.1', port: bag.port, method, path: url, headers: { host, ...headers } }, (res) => { let body = ''; res.on('data', (d) => { body += d; }).on('end', () => done({ code: res.statusCode, headers: res.headers, body })); });
    r.on('error', fail); r.end();
  });
  const post = (url, headers) => ask('POST', url, { origin: `http://${host}`, 'user-agent': 'Mozilla/5.0 (iPad; CPU OS 18_0)', ...headers });
  const pair = async () => {
    const { id } = JSON.parse((await post('/ask')).body);
    bag.settle(true, false, id);
    return (await post(`/ask/${id}`)).headers['set-cookie'][0];
  };
  const line = (headers) => new WebSocket(`ws://${host}/line?page=media`, { headers: { origin: `http://${host}`, ...headers } });
  return { bag, dir, host, ask, post, pair, line };
}

test('only home network addresses are answered', () => {
  for (const ip of ['192.168.1.20', '::ffff:192.168.1.20', '10.0.0.4', '172.16.0.1', '172.31.9.9', '127.0.0.1', '::1']) assert.ok(atHome(ip), ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '172.15.0.1', '193.168.1.1', '100.64.0.1', '2001:db8::1', '', undefined]) assert.ok(!atHome(ip), String(ip));
});
test('the address to type is the real network card', () => {
  const card = (address, more = {}) => [{ family: 'IPv4', internal: false, address, ...more }];
  assert.deepEqual(addresses({ 'vEthernet (WSL)': card('172.20.0.1'), Ethernet: card('192.168.1.5'), Loopback: card('127.0.0.1', { internal: true }), 'Wi-Fi': card('169.254.3.3'), Public: card('8.8.4.4') }), ['192.168.1.5', '172.20.0.1']);
});
test('devices get a name people know', () => {
  assert.equal(deviceName('Mozilla/5.0 (iPad; CPU OS 18_0)'), 'iPad');
  assert.equal(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'iPad or Mac');
  assert.equal(deviceName(), 'Browser');
});

test('a guest sees the asking page and none of the deck', async (t) => {
  const { ask, line } = await open(t);
  assert.match((await ask('GET', '/')).body, /tablet-ask\.js/);
  for (const f of ['/deck.js', '/preload.js', '/tablet.js', '/deck.html']) assert.equal((await ask('GET', f)).code, 403, f);
  assert.equal((await ask('GET', '/tablet-ask.js')).code, 200);
  const err = await until(line({}), 'error');
  assert.match(err.message, /403/);
});
test('another name in the address bar, and other web pages, are refused', async (t) => {
  const { ask, post, pair, line } = await open(t);
  assert.equal((await ask('GET', '/', { host: 'evil.example' })).code, 403);
  assert.equal((await post('/ask', { origin: 'http://evil.example' })).code, 403);
  const cookie = (await pair()).split(';')[0];
  assert.match((await until(line({ cookie, origin: 'http://evil.example' }), 'error')).message, /403/);
});
test('Allow lets one tablet in, and only a hash of its key is kept', async (t) => {
  const { bag, dir, ask, pair } = await open(t);
  const cookie = await pair(), key = /deck=([0-9a-f]{64})/.exec(cookie)[1];
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/);
  assert.ok(!fs.readFileSync(path.join(dir, 'tablets.json'), 'utf8').includes(key));
  const me = { cookie: `deck=${key}` };
  const shell = await ask('GET', '/', me);
  assert.match(shell.body, /tablet\.js/); assert.match(shell.headers['content-security-policy'], /script-src 'self'/);
  assert.equal((await ask('GET', '/deck.js', me)).code, 200);
  for (const f of ['/../main.js', '/..%2fmain.js', '/%2e%2e/%2e%2e/package.json', '/..%5cmain.js']) assert.notEqual((await ask('GET', f, me)).code, 200, f);
  assert.equal((await ask('GET', '/', { cookie: `deck=${'0'.repeat(64)}` })).body.includes('tablet-ask.js'), true);
  bag.forget(bag.devices[0].id);
  assert.equal((await ask('GET', '/deck.js', me)).code, 403);
});
test('No keeps that device quiet, and nothing can be collected', async (t) => {
  const { bag, post } = await open(t);
  const { id, code } = JSON.parse((await post('/ask')).body);
  assert.match(code, /^\d{3}$/);
  assert.equal(JSON.parse((await post(`/ask/${id}`)).body).state, 'waiting');
  bag.settle(false, false, id);
  assert.equal(JSON.parse((await post(`/ask/${id}`)).body).state, 'no');
  assert.ok(JSON.parse((await post('/ask')).body).error);
  assert.equal(bag.devices.length, 0);
});
test('an old Allow does not let a newer request in', async (t) => {
  const { bag, post } = await open(t);
  const first = JSON.parse((await post('/ask')).body), second = JSON.parse((await post('/ask')).body);
  bag.settle(true, false, first.id);
  assert.equal(JSON.parse((await post(`/ask/${second.id}`)).body).state, 'waiting');
});
test('the open line answers, passes errors on, and says when a tablet is gone', async (t) => {
  const { bag, pair, line } = await open(t, async (client, channel, value) => { if (channel === 'no') throw new Error('Not allowed'); return { page: client.page, value }; });
  const ws = line({ cookie: (await pair()).split(';')[0] });
  await until(ws, 'open');
  const say = async (m) => { ws.send(JSON.stringify(m)); return JSON.parse(await until(ws, 'message')); };
  assert.deepEqual(await say(['hi', 5, 1]), ['~', { number: 1, value: { page: 'media', value: 5 } }]);
  assert.deepEqual(await say(['no', 5, 2]), ['~', { number: 2, error: 'Not allowed' }]);
  const gone = until(bag, 'out');
  bag.forget(bag.devices[0].id);
  assert.equal((await gone).page, 'media');
});
test('the tablet page has its own unit in place of vw', async (t) => {
  const { ask, pair } = await open(t);
  const cookie = (await pair()).split(';')[0];
  assert.match((await ask('GET', '/deck.css', { cookie })).body, /\dvw/);
  const css = (await ask('GET', '/deck.css?units', { cookie })).body;
  assert.doesNotMatch(css, /\dvw/); assert.match(css, /var\(--w\)/);
});
test('it is off until switched on, and the setting never travels with a shared layout', () => {
  assert.equal(clean(defaults()).tablet.on, false);
  assert.equal(clean({ ...defaults(), tablet: { on: 'yes' } }).tablet.on, false);
  assert.equal(clean({ ...defaults(), tablet: { on: true } }).tablet.on, true);
  assert.ok(PRIVATE.includes('tablet'));
});
test('popped-out displays come first and the main view last', () => {
  const w = (hwnd, title, x, wide = 400, h = 400) => ({ hwnd, title, x, y: 0, w: wide, h });
  assert.deepEqual(simWindows([w('1', 'Microsoft Flight Simulator 2024 - 1.6', 0, 2560, 1440), w('2', '', 900), w('3', '', 100), w('4', '', 0, 10, 10)]).map((x) => [x.id, x.main]), [['window:3:0', false], ['window:2:0', false], ['window:1:0', true]]);
  assert.equal(simWindows([w('1', '', 0, 2560, 1440), w('2', '', 50)]).at(-1).id, 'window:1:0');
  assert.deepEqual(simWindows([]), []);
  const [framed] = simWindows([{ ...w('5', 'PFD', 0, 300, 330), inside: [286, 285] }]);
  assert.deepEqual([framed.w, framed.h], [286, 285]); // without the title bar
});
test('the QR code is a picture of the address', () => { assert.match(drawQr('http://192.168.1.5:8737'), /^<svg/); });
