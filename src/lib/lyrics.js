// Song lyrics from LRCLIB, a free public lyrics library. Only asked when someone opens the lyrics view.
const API = 'https://lrclib.net/api';
const memory = new Map();

// "[01:02.50] words" becomes { at: 62.5, text: 'words' }
function parse(lrc) {
  const out = [];
  for (const line of String(lrc || '').split(/\r?\n/)) {
    const times = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!times.length) continue;
    const text = line.replace(/\[[^\]]*\]/g, '').trim();
    for (const [, m, s] of times) out.push({ at: Number(m) * 60 + Number(s), text });
  }
  return out.sort((a, b) => a.at - b.at);
}
const bare = (s) => String(s || '').replace(/\s*[([](feat|with|remaster|live|explicit|deluxe)[^)\]]*[)\]]/gi, '').replace(/\s+-\s+(remaster|\d{4} remaster|single|live).*$/i, '').trim();
// Apple Music puts the album behind the artist, after a long dash.
const artistOf = (s) => String(s || '').split(' — ')[0].trim();

async function find({ title, artist, length }, fetchImpl = fetch) {
  const song = bare(title), who = artistOf(artist), key = `${who}|${song}`.toLowerCase();
  if (!song || !who) return null;
  if (memory.has(key)) return memory.get(key);
  const r = await fetchImpl(`${API}/search?${new URLSearchParams({ track_name: song, artist_name: who })}`, { signal: AbortSignal.timeout(12000), headers: { 'User-Agent': 'side-panel-deck' } });
  if (!r.ok) throw new Error(`The lyrics library answered ${r.status}`);
  const list = await r.json();
  const off = (x) => (length && x.duration ? Math.abs(x.duration - length) : 5);
  const best = (Array.isArray(list) ? list : []).filter((x) => x && off(x) < 12).sort((a, b) => !!b.syncedLyrics - !!a.syncedLyrics || off(a) - off(b))[0];
  const found = best && { lines: parse(best.syncedLyrics).slice(0, 400), plain: best.syncedLyrics ? '' : String(best.plainLyrics || '').slice(0, 12000), instrumental: best.instrumental === true };
  const result = found && (found.lines.length || found.plain || found.instrumental) ? found : null;
  memory.set(key, result);
  if (memory.size > 40) memory.delete(memory.keys().next().value);
  return result;
}
module.exports = { find, parse, bare, artistOf };
