const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ChasePlane, readViews } = require('../src/lib/chaseplane');
const { clean } = require('../src/lib/store');
const { fake, VIEWS } = require('./helpers/fake-chaseplane');
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test('ChasePlane: connects while wanted, jumps to views and follows the camera', async () => {
  const f = fake(), c = new ChasePlane({ WebSocketImpl: f.Socket, retry: 20 });
  await assert.rejects(c.act({ act: 'next' }), /not running/);
  c.want('sim', true); await wait();
  assert.strictEqual(c.state.ready, true); assert.strictEqual(c.state.views.length, VIEWS.length); assert.strictEqual(c.state.aircraft, 'FNX320');
  await c.act({ act: 'view', view: 'c3' }); await wait(); assert.strictEqual(c.state.view, 'c3');
  await c.act({ act: 'view', view: 'gone', name: 'Tower', mode: 2 }); await wait(); assert.strictEqual(c.state.view, 'w1');
  await assert.rejects(c.act({ act: 'view', view: 'gone', name: 'Nope', mode: 0 }), /no view called Nope/);
  await c.act({ act: 'view', view: 'c11' }); await wait(); await c.act({ act: 'next' }); await wait(); assert.strictEqual(c.state.view, 's1', 'skipped views are passed over');
  await c.act({ act: 'back' }); await wait(); assert.strictEqual(c.state.view, 'c11');
  await c.act({ act: 'cinematic' }); await c.act({ act: 'torch' }); await wait(); assert.ok(c.state.cinematic && c.state.torch);
  await assert.rejects(c.act({ act: 'shot' }), /Unsupported/); await assert.rejects(c.act({ act: 'bogus' }), /does not know/);
  f.views = VIEWS.slice(0, 3); f.push({ message: 'view_deleted', payload: {} }); await wait(260); assert.strictEqual(c.state.views.length, 3);
  f.open = false; for (const s of f.sockets) s.close(); await wait(); assert.strictEqual(c.state.ready, false);
  f.open = true; await wait(80); assert.strictEqual(c.state.ready, true, 'comes back by itself');
  c.want('sim', false); await wait(); assert.strictEqual(f.sockets.size, 0);
});

test('ChasePlane: odd lists are read safely and spots are kept clean', () => {
  assert.deepStrictEqual(readViews(null), []);
  assert.deepStrictEqual(readViews([null, { guid: 5 }, { guid: 'a', mode: 9 }, { guid: 'b', mode: 0, name: 'Over|head', position: { x: 'no' } }]).map((v) => [v.id, v.name, v.pos]), [['b', 'Over head', null]]);
  const c = clean({ pages: [{ id: 'p', name: 'P', columns: 3, rows: 4, keys: {} }], chase: { spots: { A: { v: [.12345, 1], bad: [2, 0], worse: 'x' }, B: null } } });
  assert.deepStrictEqual(c.chase.spots, { A: { v: [.123, 1] } });
});

test('ChasePlane: views land on the right part of the drawings and never on each other', () => {
  const ctx = vm.createContext({ console }); vm.runInContext(`${fs.readFileSync(path.join(__dirname, '../src/ui/chase.js'), 'utf8')};this.x = { chasePlace, chaseSlots };`, ctx);
  const views = readViews(VIEWS), at = (id) => ctx.x.chasePlace(views.find((v) => v.id === id), views, 34);
  for (const id of ['c1', 'c3', 'c8', 'c12']) assert.strictEqual(at(id).on, 'cockpit', id);
  for (const id of ['s1', 'o1', 'o6']) assert.strictEqual(at(id).on, 'plane', id);
  assert.strictEqual(at('w1').on, 'world');
  assert.ok(at('c3').y < at('c5').y && at('c5').y < at('c10').y && at('c10').y < at('c6').y, 'overhead, autopilot, screens, pedestal');
  assert.ok(at('c7').x < .3 && at('c8').x > .7 && at('c1').x < .5 && at('c2').x > .5);
  assert.ok(at('o1').x < .3 && at('o2').x > .7 && at('o3').y < at('o4').y && at('s1').y < at('s2').y);
  const items = views.map((v) => ({ v, x: .5, y: .5 })), slots = ctx.x.chaseSlots(items, 9, [{ r: 0, c: 1 }]);
  assert.strictEqual(new Set([...slots.values()].map((s) => `${s.r},${s.c}`)).size, views.length);
});
