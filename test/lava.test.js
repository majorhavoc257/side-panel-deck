const test = require('node:test');
const assert = require('node:assert');
const { Wax } = require('../src/ui/lava');
let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const volume = (w) => w.blobs.reduce((a, b) => a + b.r * b.r, 0);

test('The wax keeps rising and sinking, stays in the lamp and keeps its amount', () => {
  const w = new Wax(2.67, random), all = volume(w), highest = [], paths = new Map();
  for (let i = 0; i < 30 * 60 * 10; i++) { // ten minutes
    w.step(1 / 30); if (i % 200 === 0) w.poke(random(), random() * 2.67); if (i % 50 < 5) w.push(random(), random() * 2.67, 2, -2);
    for (const b of w.blobs) assert.ok(Number.isFinite(b.x + b.y + b.vx + b.vy + b.heat) && b.x > 0 && b.x < 1 && b.y > 0 && b.y < 2.67);
    if (i % 900 === 0) highest.push(Math.max(...w.blobs.map((b) => b.y)));
  }
  assert.ok(Math.abs(volume(w) - all) < 1e-9); assert.ok(w.blobs.length >= 3 && w.blobs.length <= Wax.MOST);
  const calm = new Wax(2.67, random), low = new Set(), high = new Set(); calm.blobs.forEach((b, i) => { b.name = i; });
  for (let i = 0; i < 30 * 60 * 6; i++) { calm.step(1 / 30); for (const b of calm.blobs) { if (b.y < 0.6) low.add(b.name); if (b.y > 1.7) high.add(b.name); } }
  assert.ok([...low].filter((n) => high.has(n)).length >= 3, 'blobs travel from the bottom to the top');
});
test('A poke splits the blob under the finger, until there are enough', () => {
  const w = new Wax(2.67, random), b = w.blobs[4], n = w.blobs.length, all = volume(w);
  assert.ok(w.poke(b.x, b.y)); assert.strictEqual(w.blobs.length, n + 1); assert.ok(Math.abs(volume(w) - all) < 1e-9);
  for (let i = 0; i < 200; i++) { const t = w.blobs[i % w.blobs.length]; w.poke(t.x, t.y); } assert.ok(w.blobs.length <= Wax.MOST);
});
