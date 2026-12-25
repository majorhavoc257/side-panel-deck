// The soundboard's clips: a few that come with the deck, and every sound in a folder the person picked.
const fs = require('fs');
const path = require('path');

const OWN = path.join(__dirname, '../ui/sounds');
const SOUND = /\.(mp3|wav|ogg|m4a|flac|aac|opus|webm)$/i;
const MAX = 20e6;
const read = (dir, own) => { try { return fs.readdirSync(dir).filter((f) => SOUND.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((f) => ({ id: `${own ? 'own' : 'deck'}/${f}`, name: f.replace(SOUND, '').replace(/_/g, ' '), own })); } catch { return []; } };

function clips({ dir, starters }) { return [...(dir ? read(dir, true) : []).slice(0, 200), ...(starters ? read(OWN, false) : [])]; }
function clip(board, id) {
  if (!clips(board).some((c) => c.id === id)) throw new Error('That sound is gone');
  const file = path.join(id.startsWith('own/') ? board.dir : OWN, id.slice(id.indexOf('/') + 1));
  if (fs.statSync(file).size > MAX) throw new Error('That sound is over 20 MB, which is too big for the soundboard');
  return fs.readFileSync(file);
}
module.exports = { clips, clip };
