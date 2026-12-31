const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { Store } = require('../src/lib/store');
const read = (f) => fs.readFileSync(path.join(__dirname, '../src/ui', f), 'utf8');
const ui = () => new Function(`const h = () => ({}), h2 = 0; let config = { look: { skin: 'glass' }, theme: {}, themes: [] };\n${read('shared.js').replace(/^function h\(/m, 'function h_(')}\n${read('editor-themes.js')}\nreturn { SKINS, takeMine, deskOf, themeColor, contrast, legible, fixText, surprise, COLOR_SETS, MY_FONTS, MY_KEYS, MY_BACKS, STOCK };`)();

test('Your own themes are kept, and broken ones cannot get in', () => {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'deck-'))), c = store.load(), { MY_FONTS, MY_KEYS, MY_BACKS } = ui();
  assert.deepStrictEqual(c.themes, []);
  const good = { id: 'my-abcd12', name: 'Beach', bg: '#112233', bg2: '#223344', tile: '#334455', text: '#ffffff', active: '#ff8800', light: '#ffcc00', sim: '#00ffcc', back: 'dots', keys: 'raised', font: 'Teko', corner: 10 };
  c.themes = [good, good, { id: 'glass' }, null, { id: 'my-evil01', name: 'x'.repeat(99), bg: 'red; } body { display: none', font: "x'; }", back: 'zzz', corner: 999 }]; c.look.skin = 'my-abcd12'; store.save(c);
  const n = store.load(); assert.strictEqual(n.look.skin, 'my-abcd12'); assert.strictEqual(n.themes.length, 2); assert.deepStrictEqual(n.themes[0], good);
  assert.ok(/^#[0-9a-f]{6}$/.test(n.themes[1].bg) && n.themes[1].font === 'Figtree' && n.themes[1].back === 'glow' && n.themes[1].corner <= 60 && n.themes[1].name.length <= 30);
  for (const [k, list] of [['font', MY_FONTS], ['keys', MY_KEYS], ['back', MY_BACKS]]) for (const [v] of list) { n.themes[0][k] = v; store.save(n); assert.strictEqual(store.load().themes[0][k], v); }
  n.themes = []; store.save(n); assert.strictEqual(store.load().look.skin, 'glass');
});
test('Color sets and surprises can always be read, and every lettering is there', () => {
  const u = ui(), css = ['base', 'skins', 'skins-more', 'skins-fun', 'skins-clean'].map((f) => read(`${f}.css`)).join('');
  for (const [name, bg, bg2, tile, text, active] of u.COLOR_SETS) for (const [keys] of u.MY_KEYS) assert.ok(u.legible({ bg, bg2, tile, text, active, keys, back: 'fade' }).ok, `${name} ${keys}`);
  for (let i = 0; i < 400; i++) { const t = { id: 'my-test01', name: 'x', bg: '#000000', bg2: '#000000', tile: '#000000', text: '#ffffff' }; u.surprise(t); assert.ok(u.legible(t).ok, JSON.stringify(t)); assert.ok(Object.values(t).every((v) => typeof v !== 'string' || !v.includes('NaN'))); }
  for (const [font] of u.MY_FONTS) assert.ok(css.includes(`font-family: ${font};`) || css.includes(`font-family: '${font}';`), font);
  u.takeMine([{ id: 'my-test01', name: 'x', bg: '#ffffff', bg2: '#ffffff', tile: '#ffffff', text: '#101010', active: '#0000ff', light: '#ff0000', sim: '#00ff00', font: 'Teko' }]);
  assert.strictEqual(u.deskOf({ skin: 'my-test01', desk: 'auto' }), 'cupertino'); assert.strictEqual(u.themeColor({ look: { skin: 'my-test01' }, theme: { active: '#123456' } }, 'active'), '#0000ff');
  u.takeMine([]); assert.ok(!u.SKINS['my-test01']);
});
