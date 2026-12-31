const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { findDoor, atDoor, readEvents, readTodos, Morning, carrier } = require('../src/lib/house');
const { House } = require('../src/lib/house-link');
const { HomeAssistant } = require('../src/lib/homeassistant');
const { clean, addToday, groupFlight, withDoor, PRIVATE } = require('../src/lib/store');
const { defaults } = require('./helpers/filled-deck');

test('one doorbell with a camera is recognised, anything unclear is left to the person', () => {
  const all = [{ id: 'camera.gate_package_camera' }, { id: 'camera.gate_high' }, { id: 'camera.garden' }, { id: 'event.gate_doorbell', kind: 'doorbell' }, { id: 'event.gate_package' }];
  assert.deepStrictEqual(findDoor(all), { camera: 'camera.gate_high', ring: 'event.gate_doorbell' });
  assert.strictEqual(findDoor([...all, { id: 'camera.back' }, { id: 'event.back_doorbell' }]), null);
  assert.strictEqual(findDoor([{ id: 'event.gate_doorbell', kind: 'doorbell' }]), null);
});

test('the door pops up for a fresh ring only', () => {
  const door = { on: true, camera: 'camera.a', ring: 'event.a_doorbell', person: 'binary_sensor.p' }, at = (s = 0) => ({ state: new Date(Date.now() - s * 1000).toISOString() });
  assert.strictEqual(atDoor(door, door.ring, at(), at(500)), 'ring');
  assert.strictEqual(atDoor(door, door.ring, at(), { state: 'unknown' }), 'ring'); // the first ring ever
  assert.strictEqual(atDoor(door, door.ring, at(600), { state: 'unavailable' }), null); // Home Assistant came back
  assert.strictEqual(atDoor(door, door.ring, { state: 'unavailable' }, at()), null);
  assert.strictEqual(atDoor(door, door.person, { state: 'on' }, { state: 'off' }), 'person');
  assert.strictEqual(atDoor(door, door.person, { state: 'off' }, { state: 'on' }), null);
  assert.strictEqual(atDoor({ ...door, on: false }, door.ring, at(), at(500)), null);
  assert.strictEqual(atDoor({ ...door, person: '' }, 'binary_sensor.p', { state: 'on' }, { state: 'off' }), null);
});

test('events and to-dos come out in order, without what is over', () => {
  const now = new Date(2030, 4, 6, 9).getTime(), iso = (h) => new Date(2030, 4, 6, h).toISOString();
  const list = readEvents({ 'calendar.a': { events: [{ summary: 'Lunch', start: iso(12), end: iso(13) }, { summary: 'Early', start: iso(7), end: iso(8) }, { summary: 'Now', start: iso(8), end: iso(10) }] }, 'calendar.b': { events: [{ summary: 'Holiday', start: '2030-05-06', end: '2030-05-07' }] } }, now);
  assert.deepStrictEqual(list.map((e) => e.title), ['Holiday', 'Now', 'Lunch']);
  assert.strictEqual(list[0].from, new Date(2030, 4, 6).getTime());
  assert.deepStrictEqual(readTodos([{ uid: '1', summary: 'A', status: 'needs_action' }, { uid: '2', summary: 'B', status: 'completed' }]).map((t) => t.title), ['A']);
});

test('the morning screen comes once a day, after the PC was left alone', () => {
  const at = (h, m = 0, d = 6) => new Date(2030, 4, d, h, m), steps = (m, ...list) => list.map(([idle, when]) => m.look(idle, when));
  const m = new Morning(); m.last = at(1).getTime();
  assert.deepStrictEqual(steps(m, [9000, at(6)], [5, at(8)], [5, at(8, 1)], [0, at(12)]), [false, true, false, false]);
  assert.strictEqual(m.look(0, at(9, 0, 7)), true); // the PC slept through the night
  const late = new Morning(); assert.deepStrictEqual(steps(late, [5, at(20)], [5, at(20, 1)]), [false, false]);
  const again = new Morning(at(8).toDateString()); assert.strictEqual(again.look(5, at(9)), false); // restarted the same day
});

test('tracking numbers lead to the right carrier, and nothing odd gets into an address', () => {
  assert.strictEqual(carrier('1Z 999 AA1 01 2345 6784').name, 'UPS');
  assert.strictEqual(carrier('9400 1000 0000 0000 0000 00').name, 'USPS');
  assert.strictEqual(carrier('123456789012').name, 'FedEx');
  assert.strictEqual(carrier('TBA123456789012').name, 'Amazon');
  assert.match(carrier('LX123456789CN').url, /^https:\/\/t\.17track\.net\/en#nums=LX123456789CN$/);
  for (const bad of ['', 'x', 'abc&calc.exe', 'http://a.b/c']) assert.strictEqual(carrier(bad).url, '');
});

test('the new tiles join Home once, and the door takes the place kept for it', () => {
  const home = () => ({ id: 'home', name: 'Home', icon: 'house', header: 'home', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} });
  const c = clean(defaults()); c.pages.unshift(home()); addToday(c); addToday(c);
  assert.strictEqual(c.pages[0].rows, 7);
  const found = { camera: 'camera.a', ring: 'event.a_doorbell' }, next = clean(withDoor(c, found));
  assert.deepStrictEqual([18, 19, 20].map((s) => next.pages[0].keys[s].show.type), ['today', 'packages', 'camera']);
  assert.deepStrictEqual(next.door, { ...found, on: true, person: '', sound: true });
  const own = clean({ ...c, door: { camera: 'camera.mine' } }); assert.strictEqual(withDoor(own, found).door.camera, 'camera.mine');
  assert.deepStrictEqual(clean({ ...c, door: { camera: 'camera.a/../b', ring: 'light.x' }, today: { todo: 'x', skip: [1, 'calendar.a'] }, packages: [{ id: 'a', number: '1z 5' }, { id: '../' }, null] }).packages, [{ id: 'a', name: '', number: '1Z5', due: '', carrier: '' }]);
  for (const k of ['door', 'today', 'packages']) assert.ok(PRIVATE.includes(k));
});

test('the day is gathered from Home Assistant, and a to-do can be ticked', async () => {
  const sent = []; let ws; const soon = new Date(Date.now() + 60000).toISOString(), later = new Date(Date.now() + 120000).toISOString();
  class Fake { constructor() { ws = this; setTimeout(() => this.say({ type: 'auth_required' })); } say(m) { this.onmessage({ data: JSON.stringify(m) }); } close() {}
    send(t) { const m = JSON.parse(t); sent.push(m); if (m.type === 'auth') return setTimeout(() => this.say({ type: 'auth_ok' }));
      const states = [['calendar.a', 'off'], ['calendar.b', 'off'], ['todo.mine', '1'], ['sensor.mail_usps_delivering', '2'], ['sensor.mail_ups_delivering', '0'], ['event.gate_package', new Date().toISOString()], ['event.gate_doorbell', 'unknown'], ['camera.gate', 'idle']];
      const result = m.type === 'get_states' ? states.map(([entity_id, state]) => ({ entity_id, state, attributes: {} })) : m.service === 'get_events' ? { response: { [m.target.entity_id]: { events: [{ summary: m.target.entity_id, start: soon, end: later }] } } } : null;
      setTimeout(() => { this.say({ id: m.id, type: 'result', success: true, result }); if (m.type === 'todo/item/subscribe') this.say({ id: m.id, type: 'event', event: { items: [{ uid: 'u', summary: 'Buy milk', status: 'needs_action' }] } }); }); } }
  const ha = new HomeAssistant(Fake), house = new House(ha, fs.mkdtempSync(path.join(os.tmpdir(), 'house-'))), rings = []; let found;
  house.on('found', (f) => { found = f; }); house.on('door', (d) => rings.push(d.why));
  house.configure({ on: true, camera: 'camera.gate', ring: 'event.gate_doorbell', person: '' }, { on: true, todo: 'todo.mine', skip: ['calendar.b'] });
  ha.configure('http://ha.local:8123', 'secret'); await new Promise((r) => setTimeout(r, 150));
  assert.deepStrictEqual(found, { camera: 'camera.gate', ring: 'event.gate_doorbell' });
  assert.deepStrictEqual(house.day.events.map((e) => e.title), ['calendar.a']);
  assert.deepStrictEqual([house.day.todos[0].title, house.day.sensors.map((s) => s.value), house.day.dropped > 0], ['Buy milk', ['2'], true]);
  await house.done('u'); assert.deepStrictEqual(sent.at(-1).service_data, { item: 'u', status: 'completed' }); assert.strictEqual(sent.at(-1).domain, 'todo');
  ws.say({ type: 'event', event: { data: { entity_id: 'event.gate_doorbell', new_state: { entity_id: 'event.gate_doorbell', state: new Date().toISOString(), attributes: {} }, old_state: { state: 'unknown' } } } });
  assert.deepStrictEqual(rings, ['ring']);
  await assert.rejects(ha.snapshot('camera.other'), /gone/);
  house.stop(); ha.disconnect();
});

test('the flight pages share one tab, once, and only when there are several', () => {
  const page = (id, header, more) => ({ id, name: id, header, columns: 3, rows: 6, keys: {}, ...more });
  const c = clean({ pages: [page('m', 'media'), page('f', 'sim'), page('map', 'map', { hidden: true }), page('a', 'a320')] });
  groupFlight(c); assert.deepStrictEqual(clean(c).pages.map((p) => p.group), [undefined, 'Flight', undefined, 'Flight']);
  delete c.pages[1].group; groupFlight(c); assert.strictEqual(c.pages[1].group, undefined);
  const one = clean({ pages: [page('m', 'media'), page('f', 'sim', { group: '  ' })] }); groupFlight(one); assert.strictEqual(one.pages[1].group, undefined);
});

test('cameras with one name are told apart, and hidden ones stay valid ids', () => {
  const ha = Object.assign(new EventEmitter(), { list: (...k) => (k[0] === 'camera' ? [{ id: 'camera.a', name: 'Yard High resolution channel' }, { id: 'camera.b', name: 'Yard High resolution channel' }] : []) });
  const house = new House(ha, os.tmpdir()); house.stop();
  assert.deepStrictEqual(house.sources().cameras.map((c) => c.name), ['Yard', 'Yard 2']);
  const c = clean({ ...defaults(), cameras: { skip: ['camera.a', 'x', 5] }, gestures: false });
  assert.deepStrictEqual(c.cameras, { skip: ['camera.a'] }); assert.strictEqual(c.gestures, false); assert.strictEqual(clean(defaults()).gestures, true); assert.ok(PRIVATE.includes('cameras'));
});
