// The person's own boarding music. The files are copied into the deck's own data folder, so they stay when the deck updates or the originals move.
const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');

const SOUND = /\.(mp3|wav|ogg|m4a|flac|aac|opus|webm)$/i, MAX = 200e6, MOST = 100;
const ID = /^[0-9a-f]{12}\.(mp3|wav|ogg|m4a|flac|aac|opus|webm)$/;

class Tunes {
  constructor(dir) { this.dir = path.join(dir, 'boarding'); }
  file(id) { if (!ID.test(id)) throw new Error('That song is gone'); return path.join(this.dir, id); }
  // Copies the picked files. Gives back the new songs, and why others were left out.
  async add(files, have = 0) {
    const songs = [], problems = [];
    for (const from of files) {
      const name = path.basename(from).replace(SOUND, '').slice(0, 80);
      try {
        if (!SOUND.test(from)) throw new Error('is not a sound file the deck can play');
        if (have + songs.length >= MOST) throw new Error(`does not fit, ${MOST} songs is the most`);
        const { size } = await fs.promises.stat(from);
        if (!size) throw new Error('is empty'); if (size > MAX) throw new Error('is over 200 MB, which is too big');
        const id = randomBytes(6).toString('hex') + path.extname(from).toLowerCase();
        await fs.promises.mkdir(this.dir, { recursive: true }); await fs.promises.copyFile(from, this.file(id));
        songs.push({ id, name });
      } catch (e) { problems.push(`${name} ${e.code ? 'could not be copied' : e.message}.`); }
    }
    return { songs, problems };
  }
  read(id) { return fs.promises.readFile(this.file(id)).catch(() => { throw new Error('That song is gone'); }); }
  // Clears out copies that no list uses any more. Done at the start, so Undo still works until then.
  tidy(songs) {
    let all = []; try { all = fs.readdirSync(this.dir); } catch { return; }
    for (const f of all) if (ID.test(f) && !songs.some((s) => s.id === f)) try { fs.rmSync(path.join(this.dir, f)); } catch { /* next time */ }
  }
}
const cleanSongs = (list) => (Array.isArray(list) ? list : []).filter((s, i, all) => ID.test(s?.id) && all.findIndex((o) => o?.id === s.id) === i).slice(0, MOST).map((s) => ({ id: s.id, name: (typeof s.name === 'string' && s.name.trim().slice(0, 80)) || 'Song' }));
module.exports = { Tunes, cleanSongs, SOUND };
