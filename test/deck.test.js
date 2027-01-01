const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { downEvents, upEvents, textEvents } = require('../src/lib/keys');
const { clean, Store } = require('../src/lib/store');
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

test('light groups act as one light, WLED parts included', async () => {
  const ha = new HomeAssistant(class {}), sent = [];
  ha.send = async (id, service, data = {}) => { sent.push([id, service, data]); };
  const light = (state, extra = {}) => ({ state, attributes: { supported_color_modes: ['rgb'], ...extra } });
  const put = (id, s) => { ha.raw[id] = s; ha.entities[id] = { name: id, state: s.state, brightness: s.attributes.brightness ?? null, color: null }; };
  put('light.tv_main', light('off', { supported_color_modes: ['brightness'] }));
  put('light.tv', light('on', { effect_list: ['Solid', 'Rainbow', 'RSVD'], effect: 'Solid', brightness: 100 })); put('light.tv_1', light('on', { effect_list: ['Solid', 'Rainbow'] })); put('light.lamp', light('off'));
  ha.raw['select.p0'] = { state: 'Default', attributes: { options: ['Default', 'Ocean'] } }; ha.raw['number.s1'] = { state: '128' };
  ha.linkSegments([['light.tv_main', 'main'], ['light.tv', 'segment'], ['light.tv_1', 'segment']].map(([ei, tk]) => ({ ei, tk, di: 'd', pl: 'wled' })));
  ha.linkTuners({ 'light.tv_main': { unique_id: 'aa' }, 'light.tv': { unique_id: 'aa_0' }, 'light.tv_1': { unique_id: 'aa_1' }, 'select.p0': { unique_id: 'aa_palette_0' }, 'number.s1': { unique_id: 'aa_speed_1' } });
  ha.setGroups([{ id: 'light.~g', name: 'Mine', members: ['light.tv_1', 'light.lamp'] }]);
  assert.strictEqual(ha.view('light.~g').state, 'off');

  await ha.call('light.~g', 'toggle'); // the lamp and one half of a dark TV light
  assert.deepStrictEqual(sent.splice(0).map(([id, s]) => `${id} ${s}`).sort(), ['light.lamp turn_on', 'light.tv turn_off', 'light.tv_1 turn_on', 'light.tv_main turn_on']);
  ha.entities['light.tv_main'].state = 'on';
  assert.strictEqual(ha.view('light.~g').state, 'on');
  await ha.adjust('light.~g', { brightness: 30 }); // the lamp is off and stays off
  assert.deepStrictEqual(sent.splice(0), [['light.tv_1', 'turn_on', { brightness_pct: 30 }]]);
  await ha.adjust('light.~g', { effect: 'Rainbow' }); // the lamp has no effects
  assert.deepStrictEqual(sent.splice(0), [['light.tv_1', 'turn_on', { effect: 'Rainbow' }]]);
  await ha.adjust('light.tv_main', { rgb: [1, 2, 999] }); // the main light has no color of its own
  await ha.adjust('light.tv_main', { brightness: 50 });
  await ha.adjust('light.tv_main', { palette: 'Ocean' }); await ha.adjust('light.tv_main', { palette: 'nope' }); await ha.adjust('light.tv_main', { speed: 300 });
  assert.deepStrictEqual(sent.splice(0), [[['light.tv', 'light.tv_1'], 'turn_on', { rgb_color: [1, 2, 255] }], ['light.tv_main', 'turn_on', { brightness_pct: 50 }],
    [['select.p0'], 'select_option', { option: 'Ocean' }], [['number.s1'], 'set_value', { value: 255 }]]);
  const card = ha.card('light.tv');
  assert.deepStrictEqual([card.whole, card.parts, card.effects, card.palette, card.colors], ['light.tv_main', ['light.tv', 'light.tv_1'], ['Rainbow', 'Solid'], 'Default', true]);
  assert.strictEqual(ha.card('light.~gone'), null);
});
test('a deleted light group takes its buttons with it', () => {
  const button = (entity) => ({ action: { type: 'ha', entity } });
  const c = clean({ groups: [{ id: 'light.~a', members: ['light.x', 'light.~b', 'switch.y'] }, { id: 'light.~b', members: [] }, { id: 'light.real', members: ['light.x'] }],
    pages: [{ id: 'p', fader: { type: 'light', entity: 'light.~b' }, keys: { 0: button('light.~a'), 1: button('light.~b'), 2: button('light.x') } }] });
  assert.deepStrictEqual(c.groups, [{ id: 'light.~a', name: 'Group', members: ['light.x'] }]);
  assert.deepStrictEqual(Object.keys(c.pages[0].keys), ['0', '2']);
  assert.strictEqual(c.pages[0].fader.type, 'volume');
});

/* ---- Fenix A320 ---- */

function fakeSim() {
  let packet = 0;
  const handle = Object.assign(new EventEmitter(), {
    vars: {}, ids: {}, writes: [],
    addToDataDefinition(id, name) { this.ids[id] = name.slice(2); return ++packet; },
    requestDataOnSimObject(id) { this.tell(id); return ++packet; },
    setDataOnSimObject(id, _o, { buffer }) { const v = buffer.getBuffer().readDoubleLE(0); this.vars[this.ids[id]] = v; this.writes.push([this.ids[id], v]); setImmediate(() => this.tell(id)); return ++packet; },
    tell(id) { const v = this.vars[this.ids[id]] ?? 0; this.emit('simObjectData', { requestID: id, data: { readFloat64: () => v } }); },
    set(name, v) { this.vars[name] = v; const id = Object.keys(this.ids).find((k) => this.ids[k] === name); if (id) this.tell(Number(id)); },
  });
  return handle;
}
const { Fenix } = require('../src/lib/fenix');
const A320 = require('../src/ui/a320');

test('Fenix: found by its type, reads follow, and switches, buttons and knobs each move their own way', async () => {
  const handle = fakeSim(), f = new Fenix({ WebSocketImpl: null });
  const seen = []; f.on('ready', (r) => seen.push(r));
  f.attach(handle);
  assert.strictEqual(Object.keys(handle.ids).length, 1); // nothing else is asked for in other aircraft
  await assert.rejects(f.act({ do: 'flip', name: 'S_OH_ELEC_BAT1' }), /not loaded/);
  handle.set('N_CONFIG_AIRCRAFT_TYPE', 3);
  assert.deepStrictEqual(seen, [true]);
  assert.strictEqual(Object.keys(handle.ids).length, f.reads.length);
  await f.act({ do: 'flip', name: 'S_OH_ELEC_BAT1' }); await f.act({ do: 'flip', name: 'S_OH_ELEC_BAT1' });
  handle.set('S_FCU_AP1', 4);
  await Promise.all([f.act({ do: 'press', name: 'S_FCU_AP1' }), f.act({ do: 'press', name: 'S_FCU_AP1' })]);
  handle.set('E_FCU_SPEED', 40);
  await Promise.all([1, 1, 3].map((by) => f.act({ do: 'step', name: 'E_FCU_SPEED', by })));
  await f.act({ do: 'step', name: 'E_FCU_SPEED', by: -500 });
  const of = (n) => handle.writes.filter(([k]) => k === n).map(([, v]) => v);
  assert.deepStrictEqual(of('S_OH_ELEC_BAT1'), [1, 0]);
  assert.deepStrictEqual(of('S_FCU_AP1'), [5, 6, 7, 8]);
  assert.deepStrictEqual(of('E_FCU_SPEED'), [41, 42, 45, 25]);
  handle.writes.length = 0;
  await f.act({ do: 'press', name: 'S_ECAM_EMER_CANCEL', cover: true });
  assert.deepStrictEqual(handle.writes, [['S_ECAM_EMER_CANCEL_Cover', 1], ['S_ECAM_EMER_CANCEL', 1], ['S_ECAM_EMER_CANCEL', 2], ['S_ECAM_EMER_CANCEL_Cover', 0]]);
  await assert.rejects(f.act({ do: 'set', name: 'N_FCU_SPEED', value: 1 }), /Unknown/);
  await assert.rejects(f.act({ do: 'set', name: 'S_FC_FLAPS', value: 'x' }), /usable/);
  handle.set('N_CONFIG_AIRCRAFT_TYPE', 0);
  assert.deepStrictEqual(seen, [true, false]);
  f.detach();
});
test('Fenix: the MCDU screen arrives and keys are pressed and released', async () => {
  const sent = [], posts = [];
  class Socket { constructor(url, protocol) { Socket.last = this; Object.assign(this, { url, protocol }); } send(m) { sent.push(JSON.parse(m)); } close() {} }
  const f = new Fenix({ WebSocketImpl: Socket, fetchImpl: async (url, o) => { posts.push([url, JSON.parse(o.body).variables]); return { ok: true, status: 200, json: async () => ({}) }; } });
  const handle = fakeSim(); f.attach(handle); handle.set('N_CONFIG_AIRCRAFT_TYPE', 3);
  const say = (m) => Socket.last.onmessage({ data: JSON.stringify(m) });
  Socket.last.onopen(); say({ type: 'connection_ack' }); say({ type: 'ping' });
  assert.deepStrictEqual(sent.map((m) => m.type), ['connection_init', 'subscribe', 'pong']);
  say({ type: 'next', payload: { data: { dataRefs: [{ name: 'aircraft.mcdu1.display', value: '<root><title>gINIT</title><line>sFROM/TO</line><line>clEGLL/&amp;gOK</line><scratchpad>wABC</scratchpad></root>' }] } } });
  assert.deepStrictEqual(f.report().mcdu, { connected: true, screen: ['INIT', 'FROM/TO', 'EGLL/ΔOK', 'ABC'] });
  await f.act({ do: 'mcdu', name: 'S_CDU1_KEY_A' });
  assert.deepStrictEqual(posts.map(([u, v]) => [u, v.name, v.value]), [1, 0].map((v) => ['http://127.0.0.1:8083/graphql', 'system.switches.S_CDU1_KEY_A', v]));
  await assert.rejects(f.act({ do: 'mcdu', name: 'S_OTHER' }), /Unknown/);
  f.detach();
});
const { Ecam, decode } = require('../src/lib/ecam');
const EcamScreen = require('../src/ui/ecam');
const feed = require('./helpers/ecam-feed');
const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(f(), 'did not happen in time'); };

test('ECAM: every page is read and drawn, and missing values never turn into numbers', () => {
  const shown = (s) => s.replace(/<\/text>/g, ' ').replace(/<[^>]*>/g, '');
  for (const page of EcamScreen.PAGES) for (const fields of [feed.flight(page), { 10: page, 12: { 1: [true, true], 2: [4, 5] } }]) {
    const data = decode(feed.encode({ 1: fields }));
    for (const which of ['upper', 'lower']) for (const type of [3, 4]) for (const iae of [false, true]) {
      const s = EcamScreen.screen(which, { state: 'live', data }, { type, iae });
      assert.ok(s.length > 200 && !/NaN|undefined|null|NOT DRAWN/.test(s), `page ${page} ${which}`);
    }
  }
  const data = decode(feed.encode({ 1: feed.flight(11) })), up = shown(EcamScreen.screen('upper', { state: 'live', data }));
  assert.match(up, /XX/); assert.match(up, /21\.5/); assert.strictEqual(data.sd.green.psi, 3000); assert.strictEqual(data.sd.ptu, 1);
  assert.strictEqual(decode(feed.encode({ 1: { 132: -1, 10: 11, 12: { 1: [true], 2: [5] } } })).sd.ptu, -1);
  assert.strictEqual(EcamScreen.screen('upper', { state: 'live', data: decode(feed.encode({ 1: { 10: 1 } })) }), ''); // no power, dark
  assert.throws(() => decode(Buffer.from([0x0a, 0x7f, 1])), /cut-off/);
  assert.strictEqual(decode(feed.encode({ 2: 1 })), null);
  assert.match(EcamScreen.screen('upper', { state: 'waiting', reason: '<b>' }), /&lt;B&gt;/);
});
test('ECAM: the feed is read only while wanted, with one call, and a refusal is final', async () => {
  const calls = [], states = [];
  const server = await feed.serve(0, (stream, h) => { calls.push(h[':path']); stream.respond({ ':status': 200, 'content-type': 'application/grpc' }); const p = feed.push(feed.flight(8)); stream.write(p.subarray(0, 700)); setTimeout(() => stream.destroyed || stream.write(p.subarray(700)), 20); });
  const e = new Ecam({ url: `http://127.0.0.1:${server.port}`, gap: 5, fetchImpl: async () => ({ json: async () => ({ data: { settings: { softwareVersion: '9.9' } } }) }) });
  e.on('change', (s) => states.push(s.state));
  assert.strictEqual(calls.length, 0);
  e.watch(true); e.watch(true);
  await until(() => e.state === 'live');
  assert.strictEqual(e.data.page, 8); assert.strictEqual(e.data.unchecked, '9.9');
  e.watch(false);
  assert.strictEqual(e.state, 'off'); assert.strictEqual(e.data, null);
  await until(() => server.sessions.size === 0);
  assert.deepStrictEqual(calls, ['/ProsimRemoting.GrpcAircraftDataSource/Subscribe']);
  server.close();
  let asked = 0;
  const strict = await feed.serve(0, (stream) => { asked++; stream.respond({ ':status': 200, 'grpc-status': '7' }, { endStream: true }); });
  const no = new Ecam({ url: `http://127.0.0.1:${strict.port}`, fetchImpl: async () => { throw new Error('off'); } });
  no.watch(true); await until(() => no.state === 'refused'); no.watch(false); no.watch(true);
  assert.strictEqual(no.state, 'refused'); assert.strictEqual(asked, 1);
  no.watch(false); strict.close();
});
test('A320 pages: draw at any value, and every touch area is on the board and big enough', () => {
  for (const [sub] of A320.SUBS) {
    for (const glow of [0, 0.5, 1]) {
      const b = A320.board(sub, glow, { tabs: [{ id: 'a', name: 'A&B', icon: '', on: true }], version: '1' });
      for (const v of [0, 1, -800, 0.5, 124350]) { const S = A320.reader({ ready: true, values: new Proxy({}, { get: () => v }), mcdu: null }); assert.ok(!/NaN|undefined/.test(b.still + b.live.map((d) => d(S)).join('')), `${sub} at ${v}`); }
      for (const h of b.hits) assert.ok(h.x > -20 && h.y > -20 && h.x + h.w < 740 && h.y + h.h <= 1921 && h.w >= 58 && h.h >= 44, `${sub} ${h.name} ${h.w}x${h.h}`);
    }
  }
});
test('An existing deck gets each new page once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-')), store = new Store(dir);
  const old = require('../src/lib/defaults').defaults();
  fs.writeFileSync(store.file, JSON.stringify(old));
  const c = store.load();
  assert.deepStrictEqual(c.pages.map((p) => p.id), ['home', 'media', 'mixer', 'lights', 'flight', 'map', 'airport', 'a320', 'b737', 'crew', 'chase', 'pc', 'board', 'cameras', 'lava']);
  assert.strictEqual(Object.keys(c.pages[4].keys).length, Object.keys(old.pages[2].keys).length);
  assert.deepStrictEqual(store.list().map((b) => b.why), ['before-update']);
  c.pages = c.pages.filter((p) => !['a320', 'home'].includes(p.id)); store.save(c);
  assert.deepStrictEqual(store.load().pages.map((p) => p.id), ['media', 'mixer', 'lights', 'flight', 'map', 'airport', 'b737', 'crew', 'chase', 'pc', 'board', 'cameras', 'lava']);
});
test('The mixer desk follows the theme unless one is picked', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/ui/shared.js'), 'utf8'), css = ['desks.css', 'desks-more.css', 'desks-fun.css', 'desks-clean.css'].map((f) => fs.readFileSync(path.join(__dirname, '../src/ui', f), 'utf8')).join('');
  const { DESKS, SKINS, deskOf } = new Function(`${src}\nreturn { DESKS, SKINS, deskOf };`)();
  assert.strictEqual(deskOf({ skin: 'glass', desk: 'auto' }), 'metal');
  assert.strictEqual(deskOf({ skin: 'neon', desk: 'auto' }), 'neon');
  assert.strictEqual(deskOf({ skin: 'neon', desk: 'airbus' }), 'airbus');
  for (const s of Object.keys(SKINS)) assert.ok(css.includes(`[data-desk=${s}]`), s);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-')), store = new Store(dir), c = store.load();
  assert.strictEqual(c.look.desk, 'auto');
  for (const d of Object.keys(DESKS)) { c.look.desk = d; store.save(c); assert.strictEqual(store.load().look.desk, d); }
  c.look.desk = 'velvet'; store.save(c); assert.strictEqual(store.load().look.desk, 'auto');
});
test('Every theme is known everywhere, and its fonts are there', () => {
  const ui = path.join(__dirname, '../src/ui'), read = (f) => fs.readFileSync(path.join(ui, f), 'utf8');
  const { SKINS } = new Function(`${read('shared.js')}\nreturn { SKINS };`)(), store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'deck-'))), c = store.load();
  const desks = read('desks.css') + read('desks-more.css') + read('desks-fun.css') + read('desks-clean.css'), looks = read('base.css') + read('skins.css') + read('skins-more.css') + read('skins-fun.css') + read('skins-clean.css') + read('skins-mine.css') + read('editor.css');
  for (const id of Object.keys(SKINS)) {
    c.look.skin = id; store.save(c); assert.strictEqual(store.load().look.skin, id);
    assert.ok(desks.includes(`[data-desk=${id}]`), `${id} has no desk`); assert.ok(id === 'midnight' || looks.includes(`.${id} {`), `${id} has no look`); assert.ok(looks.includes(`.t-${id} i`), `${id} has no picture in Settings`);
  }
  for (const [, file] of (looks + desks + read('deck.css') + read('desk.css')).matchAll(/url\((fonts\/[^)]+)\)/g)) assert.ok(fs.existsSync(path.join(ui, file)), file);
});

test('the sky follows the clock', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/ui/shared.js'), 'utf8');
  const skyAt = new Function(`${src.slice(src.indexOf('function skyAt'), src.indexOf('function paintSky'))}; return skyAt;`)();
  for (let month = 0; month < 12; month++) {
    for (let min = 0; min < 1440; min += 7) {
      const s = skyAt(new Date(2026, month, 15, 0, min));
      assert.ok(s.colors.every((c) => /^rgb\(\d+ \d+ \d+\)$/.test(c)) && s.x >= 8 && s.x <= 92 && s.y >= 7 && s.y <= 53, `${month} ${min}`);
    }
    assert.ok(skyAt(new Date(2026, month, 15, 12)).sun && !skyAt(new Date(2026, month, 15, 1)).sun);
  }
});

test('the weather screensaver knows every kind of weather and keeps its settings in range', () => {
  const glass = require('../src/ui/weather-glass.js');
  for (const sky of ['clear-night', 'cloudy', 'fog', 'hail', 'lightning', 'lightning-rainy', 'partlycloudy', 'pouring', 'rainy', 'snowy', 'snowy-rainy', 'sunny', 'windy', 'windy-variant', 'exceptional']) assert.ok(glass.LOOKS[sky], sky);
  for (const look of ['rainy', 'pouring', 'lightning-rainy'].map(glass.lookOf)) assert.ok(look.rain > 0 && look.drops > 0 && look.mist > 0);
  assert.strictEqual(glass.lookOf('sunny').drops, 0);
  assert.deepStrictEqual(glass.lookOf('something new'), glass.lookOf('cloudy'));
  assert.ok(Math.abs(glass.windShare(20, 'mph') - glass.windShare(32.2, 'km/h')) < 0.01);
  assert.strictEqual(glass.windShare(500, 'mph'), 1); assert.strictEqual(glass.windShare(null), 0);
});

test('the sky knows the moon, the meteor showers and New Year\'s Eve', () => {
  const S = require('../src/ui/sky-events.js'), near = (iso, angle) => { const d = Math.abs(S.moonAngle(new Date(iso)) - angle); assert.ok(Math.min(d, 360 - d) < 1.5, iso); };
  near('2024-04-08T18:21Z', 0); near('2025-03-14T06:55Z', 180); near('2026-08-12T17:37Z', 0); near('2026-12-24T01:28Z', 180); // two eclipses each way
  assert.ok(S.lit(180) > 0.99 && S.lit(0) < 0.01);
  assert.strictEqual(S.shower(new Date(2027, 7, 13, 2)).name, 'Perseids'); assert.ok(S.shower(new Date(2027, 7, 12, 23)).peak); // the night of the 12th runs into the 13th
  assert.strictEqual(S.shower(new Date(2027, 2, 10, 22)), null);
  assert.deepStrictEqual(S.newYear(new Date(2026, 11, 31, 23, 59, 50)), { left: 10, year: 2027 });
  assert.strictEqual(S.newYear(new Date(2027, 0, 1, 0, 3)).left, 0); assert.strictEqual(S.newYear(new Date(2027, 0, 1, 0, 15)), null); assert.strictEqual(S.newYear(new Date(2026, 11, 31, 23, 58, 59)), null);
});
test('No two screen scripts use the same name, which would stop one of them', () => {
  const fs = require('fs'), path = require('path'), ui = path.join(__dirname, '../src/ui');
  for (const page of ['deck.html', 'editor.html', 'wall.html']) {
    const files = [...fs.readFileSync(path.join(ui, page), 'utf8').matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
    assert.doesNotThrow(() => new (require('vm').Script)(files.map((f) => fs.readFileSync(path.join(ui, f), 'utf8')).join('\n;\n')), page);
  }
});
