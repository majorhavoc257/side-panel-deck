const test = require('node:test');
const assert = require('node:assert');
const { isFlat, choose, findCover, split } = require('../src/lib/covers');

const song = (trackName, artistName, collectionName, n) => ({ trackName, artistName, collectionName, artworkUrl100: `https://is1-ssl.mzstatic.com/${n}/100x100bb.jpg` });
const list = [
  song('Bad at Love (Remix)', 'Halsey', 'Remixes', 1), song('Bad at Love', 'Karaoke Stars', 'Hits', 2),
  song('Bad At Love', 'Halsey', 'Now 99', 3), song('Bad at Love', 'Halsey', 'hopeless fountain kingdom (Deluxe)', 4),
];
test('flat squares are told apart from covers', () => {
  assert.ok(isFlat(Buffer.from([80, 90, 200, 255, 82, 91, 203, 255])));
  assert.ok(!isFlat(Buffer.from([80, 90, 200, 255, 10, 91, 203, 255])));
});
test('the right song, artist and album are chosen, and never another song', () => {
  assert.deepStrictEqual(split('Halsey — hopeless fountain kingdom (Deluxe)'), { artist: 'Halsey', album: 'hopeless fountain kingdom (Deluxe)' });
  assert.strictEqual(choose(list, 'Bad at Love', 'Halsey', 'hopeless fountain kingdom (Deluxe)'), list[3]);
  assert.strictEqual(choose(list, 'Bad at Love', 'Halsey', ''), list[2]);
  assert.strictEqual(choose(list, 'Something Else', 'Halsey', ''), null);
  assert.strictEqual(choose(list, 'Bad at Love', 'Adele', ''), null);
});
test('the cover is fetched once and other picture hosts are refused', async () => {
  const seen = [];
  const fetch = async (u) => { seen.push(String(u)); return String(u).includes('/search?') ? new Response(JSON.stringify({ results: list })) : new Response('x', { headers: { 'content-type': 'image/jpeg' } }); };
  const m = { title: 'Bad at Love', artist: 'Halsey — hopeless fountain kingdom (Deluxe)' };
  assert.strictEqual(await findCover(m, fetch), 'data:image/jpeg;base64,eA==');
  assert.strictEqual(seen[1], 'https://is1-ssl.mzstatic.com/4/600x600bb.jpg');
  await findCover(m, fetch); assert.strictEqual(seen.length, 2);
  await assert.rejects(findCover({ title: 'A', artist: 'B' }, async () => new Response(JSON.stringify({ results: [{ ...song('A', 'B', 'C', 1), artworkUrl100: 'https://evil.example/100x100bb.jpg' }] }))));
});
