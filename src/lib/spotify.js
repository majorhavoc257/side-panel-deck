// Asks Spotify which playlist is playing and what comes next. It can only look: the permissions below change nothing.
// Signing in happens in the browser and uses PKCE, so there is no client secret anywhere.
const { EventEmitter } = require('events');
const crypto = require('crypto');
const http = require('http');

const API = 'https://api.spotify.com/v1', ACCOUNTS = 'https://accounts.spotify.com';
const PORT = 4390; // the address people register; Spotify accepts any port when signing in this way
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = 'user-read-playback-state playlist-read-private playlist-read-collaborative';
const MOST = 20;
const isClientId = (s) => /^[0-9a-f]{32}$/i.test(s);
const page = (title, text) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:18px system-ui;background:#0d1116;color:#fff;display:grid;place-content:center;height:90vh;text-align:center"><h1>${title}</h1><p>${text}</p>`;

function song(t) {
  if (!t?.name) return null;
  const images = (t.album || t.show || t).images || [];
  const cover = [...images].sort((a, b) => (a.width || 0) - (b.width || 0)).find((i) => (i.width || 64) >= 64) || images[0];
  return { title: t.name, artist: (t.artists || []).map((a) => a.name).join(', ') || t.show?.name || '', uri: t.uri, cover: cover?.url || '' };
}
// At the end of a list Spotify fills the queue with the current song over and over.
function upcoming(now, list) {
  const songs = (list || []).map(song).filter(Boolean).slice(0, MOST);
  return songs.length > 1 && songs.every((s) => s.uri === songs[0].uri) && songs[0].uri === now?.uri ? [] : songs;
}

// status: off (no Client ID), signin, ready or error. Emits 'change' and 'tokens' when they should be saved or forgotten.
class Spotify extends EventEmitter {
  constructor({ fetchImpl = (...a) => fetch(...a), port = PORT } = {}) {
    super();
    Object.assign(this, { fetch: fetchImpl, port, state: { status: 'off', message: '' }, clientId: '', tokens: null, names: new Map(), quiet: 0 });
  }
  set(status, message = '') {
    if (this.state.status === status && this.state.message === message) return;
    this.state = { status, message }; this.emit('change', this.state);
  }
  configure(clientId, tokens = null) {
    this.stop();
    this.clientId = isClientId(clientId) ? clientId : ''; this.tokens = tokens; this.quiet = 0;
    this.set(!this.clientId ? 'off' : tokens ? 'ready' : 'signin');
  }
  keep(tokens) { this.tokens = tokens; this.emit('tokens', tokens); }
  forget() { this.stop(); this.names.clear(); this.keep(null); this.set(this.clientId ? 'signin' : 'off'); }
  stop() { this.cancel?.(new Error('The sign-in was cancelled')); }

  /* ---- Signing in ---- */

  // open shows a web address in the person's browser, where Spotify asks them.
  async login(open) {
    if (!this.clientId) throw new Error('Paste the Client ID first.');
    this.stop();
    const verifier = crypto.randomBytes(48).toString('base64url'), state = crypto.randomBytes(16).toString('hex');
    const server = http.createServer();
    const listen = (port) => new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => { server.removeListener('error', no); ok(); }); });
    await listen(this.port).catch(() => listen(0)); // something else may be using that port
    const redirect = `http://127.0.0.1:${server.address().port}/callback`, client = this.clientId;
    let timer;
    try {
      const code = await new Promise((ok, no) => {
        this.cancel = no;
        timer = setTimeout(() => no(new Error('Nobody answered in the browser. Try again.')), 300000);
        server.on('request', (req, res) => {
          const u = new URL(req.url, redirect), got = u.searchParams.get('code'), said = u.searchParams.get('error');
          if (u.pathname !== '/callback' || u.searchParams.get('state') !== state) { res.writeHead(404).end(); return; }
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' });
          res.end(got ? page('Spotify is connected', 'You can close this tab and look at the deck.') : page('Not connected', 'Spotify did not allow it. You can close this tab.'));
          if (got) ok(got); else no(new Error(said === 'access_denied' ? 'The request was declined in the browser.' : `Spotify said: ${said || 'no answer'}`));
        });
        const ask = new URLSearchParams({ client_id: client, response_type: 'code', redirect_uri: redirect, state, scope: SCOPES, code_challenge_method: 'S256', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url') });
        Promise.resolve(open(`${ACCOUNTS}/authorize?${ask}`)).catch(no);
      });
      await this.token({ grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: client, code_verifier: verifier });
    } finally { clearTimeout(timer); this.cancel = null; server.close(); }
    this.quiet = 0;
    this.set('ready');
  }
  async token(body) {
    const r = await this.fetch(`${ACCOUNTS}/api/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString(), signal: AbortSignal.timeout(15000) });
    const t = await r.json().catch(() => ({}));
    if (!r.ok || !t.access_token) throw Object.assign(new Error(t.error === 'invalid_client' ? 'Spotify does not know that Client ID.' : t.error_description || `Spotify answered ${r.status}`), { ended: t.error === 'invalid_grant' });
    this.keep({ access: t.access_token, refresh: t.refresh_token || this.tokens?.refresh, until: Date.now() + (t.expires_in || 3600) * 1000 });
  }
  // One at a time, because a used refresh token may stop working.
  refresh() {
    return this.renewing ||= this.token({ grant_type: 'refresh_token', refresh_token: this.tokens.refresh, client_id: this.clientId }).catch((e) => {
      if (e.ended) { this.forget(); this.set('signin', 'Your Spotify sign-in ran out. Sign in again.'); }
      throw e;
    }).finally(() => { this.renewing = null; });
  }

  /* ---- Looking ---- */

  async get(path, again = true) {
    if (this.tokens.until < Date.now() + 60000) await this.refresh();
    const r = await this.fetch(API + path, { headers: { authorization: `Bearer ${this.tokens.access}` }, signal: AbortSignal.timeout(15000) });
    if (r.status === 204) return null;
    if (r.status === 401 && again) { await this.refresh(); return this.get(path, false); }
    if (r.ok) return r.json();
    const { error = {} } = await r.json().catch(() => ({}));
    if (r.status === 429) {
      const wait = Math.max(5, Number(r.headers.get('retry-after')) || 60);
      this.quiet = Date.now() + wait * 1000;
      throw Object.assign(new Error(`Spotify asked the deck to wait ${wait > 90 ? `${Math.round(wait / 60)} minutes` : `${wait} seconds`}.`), { code: 429 });
    }
    throw Object.assign(new Error(r.status === 403 && /premium/i.test(error.message) ? 'Spotify only allows this with Premium.' : error.message || `Spotify answered ${r.status}`), { code: r.status });
  }
  // What the music comes from: { kind, name }. Spotify keeps the names of its own mixes to itself.
  async source(context, item) {
    if (!context) return { kind: '', name: '' };
    const { type, uri = '' } = context, id = uri.split(':').pop();
    if (type === 'collection') return { kind: 'playlist', name: 'Liked Songs' };
    if (type === 'album' && item?.album) return { kind: 'album', name: item.album.name };
    if (type === 'show' && item?.show) return { kind: 'show', name: item.show.name };
    if (!['playlist', 'artist'].includes(type) || !/^\w+$/.test(id)) return { kind: '', name: '' };
    if (!this.names.has(uri)) {
      try { this.names.set(uri, (await this.get(type === 'playlist' ? `/playlists/${id}?fields=name` : `/artists/${id}`))?.name || ''); } catch (e) {
        if (![400, 403, 404].includes(e.code)) throw e;
        this.names.set(uri, '');
      }
    }
    return { kind: type, name: this.names.get(uri) || (type === 'playlist' ? 'A Spotify mix' : '') };
  }
  // null when nothing plays or the deck may not ask yet.
  async read() {
    if (!this.tokens || Date.now() < this.quiet) return null;
    try {
      const [now, line] = await Promise.all([this.get('/me/player'), this.get('/me/player/queue')]);
      const item = now?.item || line?.currently_playing;
      const found = item ? { song: item.name, ...(await this.source(now?.context, item)), next: upcoming(item, line?.queue) } : null;
      this.set('ready');
      return found;
    } catch (e) {
      if (this.tokens) this.set('error', e.name === 'TimeoutError' || e instanceof TypeError ? 'Spotify can\'t be reached right now.' : e.message);
      throw e;
    }
  }
}
module.exports = { Spotify, isClientId, upcoming, REDIRECT };
