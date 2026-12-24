// Apple Music for Windows often gives Windows a plain colored square instead of the album cover.
// This spots those squares and finds the real cover in Apple's public catalog, by song and artist.
const plain = (s) => String(s || '').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[([](feat|ft|with)\.? [^)\]]*[)\]]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const isApple = (app) => /apple|itunes/i.test(app || '');

// pixels: raw 4-byte pixels. True when every channel is nearly constant.
function isFlat(pixels) {
  if (pixels.length < 4) return false;
  for (let c = 0; c < 3; c++) {
    let lo = 255, hi = 0;
    for (let i = c; i < pixels.length; i += 4) { lo = Math.min(lo, pixels[i]); hi = Math.max(hi, pixels[i]); }
    if (hi - lo > 6) return false;
  }
  return true;
}

// Apple Music puts "Artist — Album" in the artist field.
function split(artist) {
  const [name, ...album] = String(artist || '').split(' — ');
  return { artist: name.trim(), album: album.join(' — ').trim() };
}

// The result for this song and artist, from the same album if there is one. Never a different song.
function choose(results, title, artist, album) {
  const t = plain(title), a = plain(artist), b = plain(album);
  let best = null, top = 0;
  for (const r of results || []) {
    if (!r.artworkUrl100 || plain(r.trackName) !== t) continue;
    const who = plain(r.artistName);
    if (!who || !a || !(` ${who} `.includes(` ${a} `) || ` ${a} `.includes(` ${who} `))) continue;
    const on = plain(r.collectionName);
    const score = b && on === b ? 3 : b && on && (on.startsWith(b) || b.startsWith(on)) ? 2 : 1;
    if (score > top) { best = r; top = score; }
  }
  return best;
}

const found = new Map(); // the last few songs, so skipping back does not ask again
async function findCover({ title, artist: line }, fetch = globalThis.fetch) {
  const { artist, album } = split(line), id = `${title}|${line}`;
  if (!title || !artist) return null;
  if (found.has(id)) return found.get(id);
  const get = async (url) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`the catalog answered ${r.status}`);
    return r;
  };
  const query = new URLSearchParams({ term: `${title} ${artist}`, media: 'music', entity: 'song', limit: '50' });
  const { results } = await (await get(`https://itunes.apple.com/search?${query}`)).json();
  const hit = choose(results, title, artist, album);
  let art = null;
  if (hit) {
    const url = new URL(hit.artworkUrl100.replace(/\/100x100bb\./, '/600x600bb.'));
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.mzstatic.com')) throw new Error('unexpected picture address');
    const r = await get(url), type = (r.headers.get('content-type') || '').split(';')[0];
    if (!/^image\/(jpeg|png|webp)$/.test(type)) throw new Error('that was not a picture');
    art = `data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
  }
  found.set(id, art);
  if (found.size > 20) found.delete(found.keys().next().value);
  return art;
}
module.exports = { isApple, isFlat, split, choose, findCover };
