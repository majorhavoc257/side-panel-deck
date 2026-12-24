const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { downEvents, upEvents, textEvents } = require('../src/lib/keys');
const { clean } = require('../src/lib/store');
const { defaults } = require('../src/lib/defaults');
const { HomeAssistant } = require('../src/lib/homeassistant');
const { Sim } = require('../src/lib/sim');

const parts = (b) => ({ vk: b.readUInt16LE(8), scan: b.readUInt16LE(10), flags: b.readUInt32LE(12) });

test('modifiers go down first and come up last', () => {
  assert.deepStrictEqual(downEvents(['KeyC', 'ControlLeft']).map((b) => parts(b).scan), [0x1d, 0x2e]);
  assert.deepStrictEqual(upEvents(['KeyC', 'ControlLeft']).map((b) => parts(b).scan), [0x2e, 0x1d]);
});
test('extended and media keys carry the right flags', () => {
  assert.deepStrictEqual(parts(downEvents(['ArrowUp'])[0]), { vk: 0, scan: 0x48, flags: 0x9 });
  assert.deepStrictEqual(parts(downEvents(['MediaPlay'])[0]), { vk: 0xb3, scan: 0, flags: 0x1 });
});
test('text covers emoji and new lines', () => {
  assert.strictEqual(textEvents('a😀\n').length, 8);
});
test('the default deck is valid and fits its grids', () => {
  for (const p of clean(defaults()).pages) for (const s of Object.keys(p.keys)) assert.ok(s < p.columns * p.rows);
});
test('a broken deck file is refused or repaired', () => {
  assert.throws(() => clean({}));
  const c = clean({ pages: [{ id: 'a', columns: 99, rows: 'x', keys: { 0: { label: 'x' }, bad: 1 } }, { id: 'a' }], theme: { bg: 'red' } });
  assert.strictEqual(c.pages[0].columns, 6);
  assert.deepStrictEqual(Object.keys(c.pages[0].keys), ['0']);
  assert.notStrictEqual(c.pages[1].id, 'a');
  assert.strictEqual(c.theme.bg, '#06080b');
});
test('Home Assistant: signs in, loads states, follows changes, sends calls', async () => {
  const sent = [];
  class Socket {
    constructor(url) { this.url = url; Socket.last = this; setImmediate(() => this.say({ type: 'auth_required' })); }
    say(m) { this.onmessage({ data: JSON.stringify(m) }); }
    close() {}
    send(raw) {
      const m = JSON.parse(raw); sent.push(m);
      setImmediate(() => {
        if (m.type === 'auth') this.say({ type: 'auth_ok' });
        else this.say({ id: m.id, type: 'result', success: true, result: m.type === 'get_states' ? [{ entity_id: 'light.a', state: 'off', attributes: { friendly_name: 'A' } }, { entity_id: 'sensor.x', state: '1' }] : null });
      });
    }
  }
  const ha = new HomeAssistant(Socket);
  ha.configure('http://ha.local:8123', 'secret');
  await new Promise((r) => ha.on('entities', r));
  assert.strictEqual(Socket.last.url, 'ws://ha.local:8123/api/websocket');
  assert.deepStrictEqual(Object.keys(ha.entities), ['light.a']);
  Socket.last.say({ type: 'event', event: { data: { entity_id: 'light.a', new_state: { entity_id: 'light.a', state: 'on', attributes: { brightness: 128 } } } } });
  assert.strictEqual(ha.entities['light.a'].brightness, 128);
  await ha.call('light.a', 'toggle');
  await ha.call('light.a', 'turn_on', { brightness_pct: 40 });
  await ha.call('scene.b', 'toggle');
  assert.deepStrictEqual(sent.slice(-3).map((m) => `${m.domain}.${m.service}`), ['homeassistant.toggle', 'light.turn_on', 'scene.turn_on']);
  ha.disconnect();
});
test('Flight Simulator: values arrive, events map once, quitting disconnects', () => {
  const sc = require('node-simconnect');
  const handle = Object.assign(new EventEmitter(), { mapped: [], sent: [], defs: [], addToDataDefinition(...a) { this.defs.push(a); }, requestDataOnSimObject() {},
    mapClientEventToSimEvent(...a) { this.mapped.push(a); }, transmitClientEvent(...a) { this.sent.push(a); } });
  const sim = new Sim(sc), seen = [];
  sim.on('value', (v) => seen.push(v)); sim.on('connected', (c) => seen.push(c));
  assert.throws(() => sim.send('GEAR_TOGGLE'), /not running/);
  sim.attach(handle);
  handle.emit('simObjectData', { requestID: 0, data: { readFloat64: () => 1 } });
  sim.send('GEAR_TOGGLE'); sim.send('GEAR_TOGGLE');
  assert.strictEqual(handle.mapped.length, 1);
  assert.strictEqual(handle.sent.length, 2);
  handle.emit('quit'); handle.emit('close');
  assert.deepStrictEqual(seen, [true, { ap: 1 }, false]);
});

test('WLED segments follow the main switch, and switch without surprises', async () => {
  const ha = new HomeAssistant(class {}), sent = [];
  ha.send = async (id, service) => { sent.push([id, service]); };
  const light = (state, color = null) => ({ name: '', state, brightness: 255, color });
  ha.entities = { 'light.tv_main': light('off'), 'light.tv': light('on', [0, 0, 255]), 'light.tv_1': light('on'), 'light.strip': light('on') };
  ha.linkSegments([['light.tv_main', 'main', 'd1'], ['light.tv', 'segment', 'd1'], ['light.tv_1', 'segment', 'd1'], ['light.strip', 'segment', 'd2']].map(([ei, tk, di]) => ({ ei, tk, di, pl: 'wled' })));
  assert.deepStrictEqual(['light.tv_main', 'light.tv', 'light.tv_1', 'light.strip'].map((i) => ha.view(i).state), ['off', 'off', 'off', 'on']);

  await ha.call('light.tv_1', 'toggle'); // all dark: only this half comes on
  assert.deepStrictEqual(sent.splice(0), [[['light.tv'], 'turn_off'], ['light.tv_1', 'turn_on'], ['light.tv_main', 'turn_on']]);
  await ha.call('light.tv_main', 'toggle'); // all dark: everything comes on
  assert.deepStrictEqual(sent.splice(0), [[['light.tv', 'light.tv_1'], 'turn_on'], ['light.tv_main', 'turn_on']]);

  const seen = []; ha.on('entities', (e) => seen.push(e));
  ha.receive({ type: 'event', event: { data: { entity_id: 'light.tv_main', new_state: { entity_id: 'light.tv_main', state: 'on', attributes: { brightness: 200 } } } } });
  assert.deepStrictEqual(Object.values(seen[0]).map((e) => e.state), ['on', 'on', 'on']);
  assert.deepStrictEqual(ha.view('light.tv_main').color, [0, 0, 255]);
  await ha.call('light.tv', 'toggle'); // lit: only this half goes off
  await ha.call('light.tv_main', 'toggle'); // partly lit still counts as on
  assert.deepStrictEqual(sent.splice(0), [['light.tv', 'turn_off'], ['light.tv_main', 'turn_off']]);
  ha.entities['light.tv'].state = 'off'; ha.entities['light.tv_1'].state = 'off';
  assert.strictEqual(ha.view('light.tv_main').state, 'off');
});
