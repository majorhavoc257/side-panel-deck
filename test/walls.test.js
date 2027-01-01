const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const { Walls, reason, stirred } = require('../src/lib/walls');
const { clean } = require('../src/lib/store');
const { defaults } = require('../src/lib/defaults');
const os = require('../src/lib/win32');

function setup(busy = {}) {
  const made = [], pc = { idle: 0, needed: false, full: false, tick: 1, x: 5, y: 5, back: [] };
  const screen = Object.assign(new EventEmitter(), { getAllDisplays: () => [{ id: 1, bounds: { x: 0, y: 0, width: 2560, height: 1440 } }, { id: 2, bounds: { x: 2560, y: 0, width: 720, height: 1920 } }, { id: 3, bounds: { x: -1920, y: 0, width: 1920, height: 1080 } }], getCursorScreenPoint: () => ({ x: pc.x, y: pc.y }) });
  const powerMonitor = Object.assign(new EventEmitter(), { getSystemIdleTime: () => pc.idle });
  const open = (o) => { const w = Object.assign(new EventEmitter(), { o, webContents: new EventEmitter(), gone: false, setAlwaysOnTop() {}, loadFile() {}, setBounds() {}, showInactive() { w.seen = true; }, isVisible: () => !!w.seen, focus() { w.hot = true; }, isFocused: () => !!w.hot, setOpacity() {}, isDestroyed: () => w.gone, destroy() { w.gone = true; } }); made.push(w); return w; };
  const walls = new Walls({ electron: { screen, powerMonitor }, os: { lastInput: () => pc.tick, screenNeeded: () => pc.needed, fullScreen: () => pc.full, front: () => 77, bringBack: (h) => pc.back.push(h) }, open, busy: () => busy, skip: () => 2 });
  return { walls, made, pc, screen, powerMonitor, busy };
}

test('the normal screens get the screensaver after a while, and the deck does not', () => {
  const { walls, made, pc } = setup();
  pc.idle = 9999; walls.look(); assert.equal(walls.on, false, 'off until it is turned on');
  walls.configure({ after: 5, skip: [] }); pc.idle = 299; walls.look(); assert.equal(walls.on, false);
  pc.idle = 300; walls.look();
  assert.deepEqual(made.map((w) => w.o.width), [2560, 1920]);
  walls.show(made[0].webContents); walls.close();
  assert.ok(made.every((w) => w.gone)); assert.deepEqual(pc.back, [77], 'the program from before gets the keyboard back');
  walls.configure({ after: 5, skip: [3] }); walls.look(); assert.equal(made.length, 3); walls.close();
});

test('it stays away from flights, calls, videos and full screens, and from a locked PC', () => {
  const { walls, pc, busy, powerMonitor } = setup();
  walls.start(); walls.configure({ after: 2, skip: [] }); pc.idle = 1000;
  const held = (set, text) => { set(true); walls.look(); assert.equal(walls.on, false); assert.match(walls.why, text); set(false); };
  held((v) => { busy.sim = v; }, /Simulator/); held((v) => { busy.call = v; }, /call/); held((v) => { pc.needed = v; }, /video/); held((v) => { pc.full = v; }, /fills/);
  powerMonitor.emit('lock-screen'); walls.look(); assert.equal(walls.on, false); powerMonitor.emit('unlock-screen');
  walls.look(); assert.equal(walls.on, true);
  busy.sim = true; walls.look(); assert.equal(walls.on, false, 'a flight that starts sends it away');
  assert.equal(walls.open({ trying: true }), true); walls.look(); assert.equal(walls.on, true, 'a preview stays'); walls.stop();
  assert.equal(reason({}), null);
});

test('a bumped desk does not wake it, but a hand, a key or a touch does', () => {
  const a = { x: 100, y: 100, tick: 1 };
  assert.equal(stirred(a, a, a), false);
  assert.equal(stirred(a, a, { x: 103, y: 101, tick: 2 }), false);
  assert.equal(stirred(a, { x: 109, y: 100, tick: 3 }, { x: 115, y: 100, tick: 4 }), true);
  assert.equal(stirred(a, a, { ...a, tick: 2 }), true);
});

test('the setting is off by default and survives rubbish', () => {
  assert.deepEqual(defaults().saver.walls, { after: 0, skip: [] });
  const c = defaults(); c.saver.walls = { after: 'x', skip: [4, 'a', null] }; assert.deepEqual(clean(c).saver.walls, { after: 0, skip: [4] });
  delete c.saver.walls; assert.deepEqual(clean(c).saver.walls, { after: 0, skip: [] });
});

test('Windows answers the questions it is asked', { skip: !os.windows }, () => {
  assert.equal(typeof os.lastInput(), 'number'); assert.equal(typeof os.screenNeeded(), 'boolean'); assert.equal(typeof os.fullScreen(), 'boolean');
  const { koffi } = { koffi: require('koffi') }, keep = koffi.load('kernel32.dll').func('uint32_t __stdcall SetThreadExecutionState(uint32_t flags)');
  keep(0x80000002); assert.equal(os.screenNeeded(), true); keep(0x80000000);
  os.bringBack(os.front());
});
