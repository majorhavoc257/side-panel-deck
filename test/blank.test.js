const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store } = require('../src/lib/store');
const root = path.join(__dirname, '..');

test('a new deck is one empty page with nothing connected, and it stays that way', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-')), store = new Store(dir);
  const c = store.load();
  assert.ok(store.fresh);
  store.save(c);
  for (const deck of [c, store.load()]) { // a page that joins by itself has to be named in LATER, in defaults.js
    assert.deepStrictEqual(deck.pages.map((p) => [p.name, p.header, Object.keys(p.keys).length, p.openWith]), [['Home', 'clock', 0, undefined]]);
    assert.deepStrictEqual([deck.ha.url, deck.ha.weather, deck.discord.id, deck.spotify.id, deck.flight.simbrief, deck.update.repo, deck.today.todo, deck.door.camera, deck.board.dir], Array(9).fill(''));
    assert.deepStrictEqual([deck.groups, deck.themes, deck.packages, deck.crew.songs, deck.mood.lights], [[], [], [], [], []]);
    assert.deepStrictEqual([deck.link, deck.tablet.on, deck.display], [false, false, null]);
  }
});

test('nothing that ships names the first owner or points at their releases', () => {
  const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(path.join(d, f.name)) : [path.join(d, f.name)]));
  for (const f of [...files(path.join(root, 'src')).filter((x) => !x.endsWith('map-data.js')), /* airport names */ ...files(path.join(root, 'docs')), ...files(path.join(root, 'mcp')).filter((x) => !x.includes('node_modules')), path.join(root, 'README.md'), path.join(root, 'package.json')]) {
    assert.ok(!/daniel|majorhavoc|ironbadger/i.test(fs.readFileSync(f, 'latin1')), f);
  }
});
