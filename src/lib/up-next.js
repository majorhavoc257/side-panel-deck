// Decides what the Media page shows as playlist and queue, and when to ask for it.
const { EventEmitter } = require('events');
const { isApple } = require('./covers');

const isSpotify = (app) => /spotify/i.test(app || '');
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const NEAR = 3; // songs this close are reached by skipping, further ones in one jump when Spotify allows it
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const COVERS = /^https:\/\/([a-z0-9-]+\.)*(scdn\.co|spotifycdn\.com)\//;

// Emits 'change' with null (nothing to show) or { from, kind, name, next: [{ title, artist, art }], ask }.
// ask says what a person can do when there is no list: 'spotify' (sign in) or 'apple' (open the queue there).
class UpNext extends EventEmitter {
  // skip tells the player to go to its next song.
  constructor({ spotify, apple, skip = () => {}, patience = 4000, fetchImpl = (...a) => fetch(...a), every = 45000, settle = 1500 }) {
    super();
    Object.assign(this, { spotify, apple, skip, patience, going: null, fetch: fetchImpl, every, settle, art: new Map(), now: null, media: null, shown: false, enabled: true, asked: 0 });
    spotify.on('change', ({ status }) => { if (status === 'ready' && !this.busy) this.plan(0); this.look(); });
    apple.on('change', () => this.look());
  }
  say(next) { if (JSON.stringify(next) === JSON.stringify(this.now)) return; this.now = next; this.emit('change', next); }
  get from() { return !this.enabled || !this.media ? '' : isSpotify(this.media.app) ? 'spotify' : isApple(this.media.app) ? 'apple' : ''; }

  // Tell it whenever the song, the page or the setting changes.
  see({ media = this.media, shown = this.shown, enabled = this.enabled }) {
    const was = this.from, old = this.media, before = this.shown;
    Object.assign(this, { media, shown, enabled });
    if (this.from !== was) { this.found = null; this.asked = 0; clearTimeout(this.timer); this.say(null); }
    this.apple.watch(shown && this.from === 'apple');
    const changed = !same(old?.title, media?.title) || old?.shuffle !== media?.shuffle;
    const resumed = !old?.playing && media?.playing;
    if (changed && this.found) { // the first one moved up; do not wait for the answer to show that
      const at = this.found.next.slice(0, this.going ? undefined : 1).findIndex((s) => same(s.title, media?.title));
      if (at >= 0) this.found = { ...this.found, next: this.found.next.slice(at + 1) };
    }
    if (this.from === 'spotify') {
      if (changed) this.asked = 0;
      if (shown && (changed || resumed || !before || was !== this.from)) this.plan(changed && was === this.from ? this.settle : Math.max(0, this.asked + 15000 - Date.now()));
      if (!shown) clearTimeout(this.timer);
    }
    this.look();
  }
  plan(wait) { clearTimeout(this.timer); if (this.shown && this.from === 'spotify' && this.spotify.tokens) this.timer = setTimeout(() => this.ask(), wait); }
  async ask(again = true) {
    if (this.busy || this.from !== 'spotify') return;
    this.busy = true; let wait = this.every;
    try {
      const found = await this.spotify.read();
      this.asked = Date.now();
      if (found && this.from === 'spotify') {
        // Spotify can be a moment behind the app. An old answer is not worth showing.
        if (!same(found.song, this.media?.title)) { if (again) { this.busy = false; this.timer = setTimeout(() => this.ask(false), this.settle * 2); return; } }
        else {
          this.found = { ...found, next: found.next.map((s) => ({ ...s, art: this.art.get(s.cover) || '' })) }; this.look();
          await this.covers(found.next); if (this.found) this.found = { ...this.found, next: this.found.next.map((s) => ({ ...s, art: this.art.get(s.cover) || '' })) }; this.look();
        }
      } else if (!found && Date.now() >= this.spotify.quiet) { this.found = null; this.look(); }
    } catch (e) { console.warn('spotify:', e.message); wait = Math.max(this.every * 2, this.spotify.quiet - Date.now()); }
    this.busy = false;
    if (this.media?.playing || wait > this.every) this.plan(wait);
  }
  // Plays a song from the list. Skipping works in every player and keeps the order; each skip waits for the player.
  async play(index, title) {
    const { found, from } = this, list = found?.next || [], at = same(list[index]?.title, title) ? index : list.findIndex((s) => same(s.title, title));
    if (at < 0 || !this.media) return false;
    const song = list[at], going = this.going = {}, first = this.media.title;
    const mine = () => this.going === going && this.from === from;
    const there = () => same(this.media?.title, song.title);
    const until = async (ok) => { for (const end = Date.now() + this.patience; mine() && Date.now() < end; await wait(40)) if (ok()) return true; return false; };
    try {
      if (at >= NEAR && from === 'spotify' && this.spotify.canJump && /^spotify:(playlist|album):/.test(found.context) && !this.media.shuffle) {
        try { await this.spotify.jump(found.context, song.uri); if (await until(there)) return true; } catch (e) { console.warn('spotify jump:', e.message); }
        if (!same(this.media?.title, first)) return there();
      }
      for (let i = 0; i <= at && mine(); i++) {
        const was = this.media.title;
        this.skip();
        if (!await until(() => this.media && !same(this.media.title, was))) return false;
        if (there()) return true;
      }
      return mine();
    } finally { if (this.going === going) this.going = null; }
  }
  async covers(songs) {
    const need = [...new Set(songs.map((s) => s.cover))].filter((u) => COVERS.test(u) && !this.art.has(u));
    await Promise.all(need.map(async (u) => {
      try {
        const r = await this.fetch(u, { signal: AbortSignal.timeout(8000) }), type = r.headers.get('content-type') || '';
        const data = Buffer.from(await r.arrayBuffer());
        if (r.ok && /^image\/(jpeg|png|webp)$/.test(type) && data.length < 300000) this.art.set(u, `data:${type};base64,${data.toString('base64')}`);
      } catch { /* the row shows a note instead */ }
    }));
    for (const u of this.art.keys()) { if (this.art.size <= 80) break; this.art.delete(u); }
  }
  look() {
    const from = this.from;
    if (!from) { this.say(null); return; }
    const make = (f) => ({ from, kind: f.kind || '', name: f.name || '', next: f.next.map(({ title, artist, art = '' }) => ({ title, artist, art })), ask: '' });
    if (from === 'spotify') {
      const { status, message } = this.spotify.state;
      this.say(this.spotify.tokens && this.found ? make(this.found) : status === 'off' || status === 'signin' || status === 'error' ? { from, kind: '', name: '', next: [], ask: 'spotify', note: message } : null);
      return;
    }
    const seen = this.apple.seen;
    if (seen?.state === 'open') { this.found = { ...seen, next: same(seen.next[0]?.title, this.media.title) ? seen.next.slice(1) : seen.next }; this.say(make(this.found)); return; }
    this.say(this.found?.next.length ? make(this.found) : seen?.state === 'shut' && seen.button ? { from, kind: '', name: '', next: [], ask: 'apple' } : null);
  }
  stop() { clearTimeout(this.timer); this.apple.stop(); this.spotify.stop(); }
  report() { return { from: this.from, watching: this.shown, spotify: this.spotify.state, songs: this.now?.next.length ?? null, named: !!this.now?.name, ask: this.now?.ask || '', apple: this.apple.report() }; }
}
module.exports = { UpNext };
