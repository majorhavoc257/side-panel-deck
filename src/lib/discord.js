// Talks to the Discord app on this PC through its local pipe: mute, deafen, who is in the voice channel and how loud they are.
// Signing in uses Discord's own consent window and PKCE, so there is no client secret anywhere.
const { EventEmitter } = require('events');
const crypto = require('crypto');
const net = require('net');
const path = require('path');

const SCOPES = ['identify', 'rpc'], NOTES = 'rpc.notifications.read';
const REDIRECT = 'http://localhost';
const API = 'https://discord.com/api/oauth2/token';
const HANDSHAKE = 0, FRAME = 1, CLOSE = 2, PING = 3, PONG = 4;
const MAX_FRAME = 64e6;
const IN_CHANNEL = ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE', 'SPEAKING_START', 'SPEAKING_STOP'];
const isId = (s) => /^\d{15,22}$/.test(s);
const pipes = () => Array.from({ length: 10 }, (_, i) => (process.platform === 'win32' ? `\\\\?\\pipe\\discord-ipc-${i}` : path.join(process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || '/tmp', `discord-ipc-${i}`)));
const idle = (status, message = '') => ({ status, message, notes: false, me: null, mute: false, deaf: false, channel: null, people: [], ping: null });

function person({ user, nick, voice_state: v = {}, volume, mute }) {
  return { id: user.id, name: nick || user.global_name || user.username, avatar: user.avatar || null, muted: !!(v.self_mute || v.mute || v.suppress), deaf: !!(v.self_deaf || v.deaf), level: Math.round(volume ?? 100), quiet: !!mute, speaking: false };
}

// status: off (no application id), closed (Discord is not running), signin, connecting, ready or error.
// Emits 'change' with the state, 'tokens' when they should be saved or forgotten, 'channel' when one is joined and 'note' for a notification.
class Discord extends EventEmitter {
  constructor({ paths = pipes, fetchImpl = (...a) => fetch(...a), retry = 5000 } = {}) {
    super();
    Object.assign(this, { paths, fetch: fetchImpl, retry, waiting: new Map(), state: idle('off'), clientId: '', tokens: null, wantNotes: false });
  }

  set(patch) { this.state = { ...this.state, ...patch }; this.emit('change', this.state); }

  configure(clientId, tokens = null) {
    this.stop();
    this.clientId = isId(clientId) ? clientId : ''; this.tokens = tokens;
    if (!this.clientId) { this.set(idle('off')); return; }
    this.stopped = false;
    this.set(idle('connecting'));
    this.open();
  }
  stop() { this.stopped = true; clearTimeout(this.again); this.drop(new Error('Discord was disconnected')); }
  drop(error) {
    const socket = this.socket; this.socket = null; this.seat = null; this.lent = null; clearTimeout(this.lentTimer);
    for (const { fail } of this.waiting.values()) fail(error);
    this.waiting.clear();
    socket?.destroy();
  }

  /* ---- The pipe ---- */

  async open() {
    const run = this.run = {}; // a newer attempt makes this one stale
    for (const p of this.paths()) {
      const socket = await new Promise((done) => { const s = net.connect(p); s.once('connect', () => done(s)); s.once('error', () => done(null)); });
      if (this.stopped || this.run !== run) { socket?.destroy(); return; }
      if (socket) { this.use(socket); return; }
    }
    this.lost(idle('closed', 'Discord is not running.'));
  }
  lost(state) {
    if (this.stopped) return;
    this.set(state);
    clearTimeout(this.again); this.again = setTimeout(() => this.open(), this.retry);
  }
  use(socket) {
    this.socket = socket;
    let data = Buffer.alloc(0), why = '';
    socket.on('error', () => {});
    socket.on('data', (chunk) => {
      data = Buffer.concat([data, chunk]);
      while (data.length >= 8) {
        const op = data.readInt32LE(0), size = data.readInt32LE(4);
        if (size < 0 || size > MAX_FRAME) { socket.destroy(); return; }
        if (data.length < 8 + size) return;
        const body = data.subarray(8, 8 + size); data = data.subarray(8 + size);
        let m; try { m = JSON.parse(body); } catch { continue; }
        if (op === PING) this.write(PONG, m); else if (op === CLOSE) why = m.message || 'Discord closed the connection.'; else if (op === FRAME) this.hear(m);
      }
    });
    socket.on('close', () => {
      if (this.socket !== socket) return;
      this.drop(new Error(why || 'Discord closed the connection'));
      this.lost(why ? idle('error', /client id/i.test(why) ? 'Discord does not know that application ID.' : why) : idle('closed', 'Discord is not running.'));
    });
    this.write(HANDSHAKE, { v: 1, client_id: this.clientId });
  }
  write(op, data) {
    if (!this.socket) return;
    const body = Buffer.from(JSON.stringify(data)), head = Buffer.alloc(8);
    head.writeInt32LE(op, 0); head.writeInt32LE(body.length, 4);
    this.socket.write(Buffer.concat([head, body]));
  }
  ask(cmd, args = {}, { evt, wait = 10000 } = {}) {
    if (!this.socket) return Promise.reject(new Error('Discord is not connected'));
    return new Promise((ok, no) => {
      const nonce = crypto.randomUUID();
      const end = (fn) => (v) => { clearTimeout(timer); this.waiting.delete(nonce); fn(v); };
      const timer = setTimeout(() => this.waiting.get(nonce)?.fail(new Error('Discord did not answer')), wait);
      this.waiting.set(nonce, { done: end(ok), fail: end(no) });
      this.write(FRAME, { cmd, args, nonce, ...(evt ? { evt } : {}) });
    });
  }
  hear(m) {
    if (m.cmd === 'DISPATCH') { if (m.evt === 'READY') this.enter(); else this.event(m.evt, m.data || {}); return; }
    const w = this.waiting.get(m.nonce);
    if (!w) return;
    if (m.evt === 'ERROR') w.fail(Object.assign(new Error(m.data?.message || 'Discord refused'), { code: m.data?.code })); else w.done(m.data);
  }

  /* ---- Signing in ---- */

  async enter() {
    if (!this.tokens) { this.set(idle('signin', 'Sign in to use Discord on the deck.')); return; }
    const socket = this.socket;
    try {
      if (this.tokens.until < Date.now() + 3600e3) await this.refresh();
      let me;
      try { me = await this.ask('AUTHENTICATE', { access_token: this.tokens.access }); } catch (e) {
        if (e.code !== 4009) throw e; // the token was withdrawn or ran out early
        await this.refresh();
        me = await this.ask('AUTHENTICATE', { access_token: this.tokens.access });
      }
      await this.begin(me.user);
    } catch (e) {
      if (this.socket !== socket || !socket) return;
      if (e.denied || e.code === 4009) { this.forget(); this.set(idle('signin', 'Your Discord sign-in ran out. Sign in again.')); return; }
      this.drop(e); this.lost(idle('error', e.message));
    }
  }
  // Opens Discord's own window that asks whether this app may control voice.
  async login() {
    if (this.state.status === 'closed') throw new Error('Open Discord first, then try again.');
    if (this.state.status !== 'signin') throw new Error(this.state.status === 'ready' ? 'Discord is already connected.' : 'Discord is still connecting. Try again in a moment.');
    await this.consent(this.wantNotes);
    await this.begin((await this.ask('AUTHENTICATE', { access_token: this.tokens.access })).user);
  }
  // Asks for notifications on top of a sign-in that already works. If Discord says no, the old sign-in stays.
  async allowNotes() {
    this.need();
    if (!this.tokens.notes) await this.consent(true);
    this.wantNotes = true;
    this.configure(this.clientId, this.tokens);
  }
  async consent(notes) {
    const verifier = crypto.randomBytes(48).toString('base64url');
    let code;
    try {
      ({ code } = await this.ask('AUTHORIZE', { client_id: this.clientId, scopes: notes ? [...SCOPES, NOTES] : SCOPES, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' }, { wait: 180000 }));
    } catch (e) { throw e.code === 5000 && /denied|cancel/i.test(e.message) ? new Error('The request was declined in Discord.') : notes && /scope/i.test(e.message) ? new Error('Discord does not allow notifications for this application.') : e; }
    await this.token({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: REDIRECT }, notes);
  }
  refresh() { return this.token({ grant_type: 'refresh_token', refresh_token: this.tokens.refresh }); }
  async token(form, notes = !!this.tokens?.notes) {
    const r = await this.fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: this.clientId, ...form }), signal: AbortSignal.timeout(15000) });
    const t = await r.json().catch(() => ({}));
    if (!r.ok || !t.access_token) {
      const why = t.error === 'invalid_client' ? 'Turn on "Public Client" for your application on Discord\'s OAuth2 page.' : /redirect/i.test(t.error_description || '') ? `Add ${REDIRECT} as a redirect on Discord's OAuth2 page.` : t.error_description || t.error || `Discord answered with error ${r.status}.`;
      throw Object.assign(new Error(why), { denied: r.status === 400 || r.status === 401 });
    }
    this.tokens = { access: t.access_token, refresh: t.refresh_token || this.tokens?.refresh, until: Date.now() + (t.expires_in || 604800) * 1000, notes };
    this.emit('tokens', this.tokens);
  }
  forget() { this.tokens = null; this.emit('tokens', null); }

  /* ---- Voice ---- */

  async begin(user) {
    for (const evt of ['VOICE_SETTINGS_UPDATE', 'VOICE_CHANNEL_SELECT', 'VOICE_CONNECTION_STATUS']) await this.ask('SUBSCRIBE', {}, { evt });
    const s = await this.ask('GET_VOICE_SETTINGS');
    let notes = false;
    if (this.wantNotes && this.tokens.notes) await this.ask('SUBSCRIBE', {}, { evt: 'NOTIFICATION_CREATE' }).then(() => { notes = true; }, (e) => console.warn('discord notifications:', e.message));
    this.set({ ...idle('ready'), notes, me: user?.id || null, mute: !!s.mute, deaf: !!s.deaf });
    await this.sit();
  }
  // Follows the voice channel this person is in.
  async sit() {
    const seat = {}, old = this.seat; this.seat = seat;
    const channel = await this.ask('GET_SELECTED_VOICE_CHANNEL');
    if (this.seat !== seat) return;
    if (old?.id && old.id !== channel?.id) for (const evt of IN_CHANNEL) this.ask('UNSUBSCRIBE', { channel_id: old.id }, { evt }).catch(() => {});
    seat.id = channel?.id || null;
    if (!channel) { this.set({ channel: null, people: [], ping: null }); return; }
    const now = { id: channel.id, name: channel.name || 'Call' };
    this.set({ channel: now, people: (channel.voice_states || []).map(person) });
    if (channel.guild_id) this.emit('channel', now);
    if (old?.id !== channel.id) for (const evt of IN_CHANNEL) await this.ask('SUBSCRIBE', { channel_id: channel.id }, { evt });
  }
  event(evt, d) {
    const { people } = this.state;
    switch (evt) {
      case 'NOTIFICATION_CREATE': {
        const short = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
        if (d.title || d.body) this.emit('note', { title: short(d.title, 80), body: short(d.body, 300), channel: isId(d.channel_id) ? d.channel_id : null, icon: short(d.icon_url, 300) });
        break;
      }
      case 'VOICE_SETTINGS_UPDATE': this.set({ mute: !!d.mute, deaf: !!d.deaf }); break;
      case 'VOICE_CHANNEL_SELECT': this.sit().catch((e) => { if (this.socket) console.warn('discord:', e.message); }); break;
      case 'VOICE_CONNECTION_STATUS': { const ping = d.state === 'VOICE_CONNECTED' && d.last_ping ? Math.round(d.last_ping) : null; if (ping !== this.state.ping) this.set({ ping }); break; }
      case 'VOICE_STATE_CREATE': case 'VOICE_STATE_UPDATE': {
        if (!d.user) break;
        const p = person(d), i = people.findIndex((x) => x.id === p.id);
        this.set({ people: i < 0 ? [...people, p] : people.with(i, { ...p, speaking: people[i].speaking }) });
        break;
      }
      case 'VOICE_STATE_DELETE': this.set({ people: people.filter((p) => p.id !== d.user?.id) }); break;
      case 'SPEAKING_START': case 'SPEAKING_STOP': {
        const on = evt === 'SPEAKING_START';
        if (people.some((p) => p.id === d.user_id && p.speaking !== on)) this.set({ people: people.map((p) => (p.id === d.user_id ? { ...p, speaking: on } : p)) });
      }
    }
  }

  /* ---- What the deck can do ---- */

  need() { if (this.state.status !== 'ready') throw new Error(this.state.status === 'off' ? 'Set up Discord in Settings first.' : this.state.message || 'Discord is not connected.'); }
  async act({ act, channel }) {
    this.need();
    const { mute, deaf } = this.state;
    switch (act) {
      case 'mute': await this.ask('SET_VOICE_SETTINGS', deaf ? { deaf: false, mute: false } : { mute: !mute }); return;
      case 'deafen': await this.ask('SET_VOICE_SETTINGS', { deaf: !deaf }); return;
      case 'leave': await this.ask('SELECT_VOICE_CHANNEL', { channel_id: null }); return;
      case 'join':
        if (!isId(channel)) throw new Error('This button has no voice channel yet. Pick one in the editor.');
        if (this.state.channel?.id === channel) return;
        // The tap itself is the person's yes to being moved.
        await this.ask('SELECT_VOICE_CHANNEL', { channel_id: channel, force: true }, { wait: 20000 }); return;
      default: throw new Error('Discord cannot do that');
    }
  }
  // Lets a call hear the soundboard: Discord listens to the virtual cable for a while instead of the microphone, and the
  // deck plays both into it. Returns the microphone to mix in, which is empty when Discord was on the cable already.
  // 0 seconds gives the microphone back. So does the timer, and Discord itself when the deck goes away.
  lend(seconds) { return (this.lending = (this.lending || Promise.resolve()).catch(() => {}).then(() => this.lendNow(seconds))); }
  async lendNow(seconds) {
    clearTimeout(this.lentTimer);
    if (!(seconds > 0)) {
      const back = this.lent?.back; this.lent = null;
      if (back && this.socket) await this.ask('SET_VOICE_SETTINGS', back);
      return null;
    }
    this.need();
    if (!this.lent) {
      const s = await this.ask('GET_VOICE_SETTINGS'), all = s.input?.available_devices || [], cable = all.find((d) => /cable output/i.test(d.name)), now = s.input?.device_id;
      if (!cable) throw new Error('Discord does not see the virtual cable yet. Restart Discord and try again.');
      if (cable.id === now) this.lent = { mic: '' };
      else {
        // Noise suppression would take most clips for noise.
        const clean = { echo_cancellation: false, noise_suppression: false, automatic_gain_control: false };
        const back = { input: { device_id: now }, ...Object.fromEntries(Object.keys(clean).filter((k) => typeof s[k] === 'boolean').map((k) => [k, s[k]])) };
        await this.ask('SET_VOICE_SETTINGS', { input: { device_id: cable.id }, ...clean });
        this.lent = { mic: now === 'default' ? 'default' : all.find((d) => d.id === now)?.name || 'default', back };
      }
    }
    this.lentTimer = setTimeout(() => this.lend(0).catch((e) => console.warn('discord microphone:', e.message)), seconds * 1000);
    return { mic: this.lent.mic };
  }
  // Shows a text channel in the Discord window.
  async read(channel) { this.need(); if (isId(channel)) await this.ask('SELECT_TEXT_CHANNEL', { channel_id: channel }); }
  // How one person sounds here. Only for this PC: they do not notice.
  async tune(id, { level, quiet }) {
    this.need();
    if (!isId(id)) return;
    await this.ask('SET_USER_VOICE_SETTINGS', { user_id: id, ...(level !== undefined ? { volume: Math.min(200, Math.max(0, Math.round(Number(level) || 0))) } : {}), ...(quiet !== undefined ? { mute: quiet === true } : {}) });
  }
  async servers() {
    this.need();
    const list = (await this.ask('GET_GUILDS')).guilds || [];
    this.icons = new Map(list.map((g) => [g.id, g.icon_url]));
    return list.map((g) => ({ id: g.id, name: g.name }));
  }
  async serverIcon(id) {
    if (!this.icons?.has(id)) return null;
    if (this.icons.get(id) === undefined) this.icons.set(id, (await this.ask('GET_GUILD', { guild_id: id }).catch(() => null))?.icon_url || null);
    return serverPicture(this.icons.get(id));
  }
  async rooms(server) {
    this.need();
    if (!isId(server)) return [];
    const list = ((await this.ask('GET_CHANNELS', { guild_id: server })).channels || []).filter((c) => c.type === 2).map((c) => ({ id: c.id, name: c.name, people: [], place: 0 }));
    await this.fill(list);
    return list.sort((a, b) => a.place - b.place).map(({ place, ...c }) => c);
  }
  // Who is in channels this person was in before.
  async inside(rooms) { this.need(); const list = rooms.map(({ id, name }) => ({ id, name, people: [] })); await this.fill(list); return list.map(({ place, ...c }) => c); }
  // A list of channels has only names. Order and who is inside come one channel at a time.
  async fill(list) {
    const queue = [...list];
    await Promise.all(Array.from({ length: 5 }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        const more = await this.ask('GET_CHANNEL', { channel_id: c.id }, { wait: 4000 }).catch(() => null);
        if (more) { c.people = (more.voice_states || []).map(person).map(({ id, name, avatar, muted, deaf }) => ({ id, name, avatar, muted, deaf })); c.place = more.position ?? 0; }
      }
    }));
  }
}

// Pictures from Discord, as data because the deck window loads nothing from the internet itself.
const pictures = new Map();
function picture(url) {
  if (!pictures.has(url)) {
    if (pictures.size > 300) pictures.clear();
    pictures.set(url, fetch(url, { signal: AbortSignal.timeout(10000) }).then(async (r) => {
      const type = /^image\/(png|webp|jpeg|gif)/.exec(r.headers.get('content-type') || '')?.[0];
      if (!r.ok || !type) throw new Error(String(r.status));
      return `data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
    }).catch(() => { pictures.delete(url); return null; }));
  }
  return pictures.get(url);
}
async function face({ id, avatar }) { return isId(id) && /^(a_)?[0-9a-f]{32}$/.test(avatar || '') ? picture(`https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=128`) : null; }
// The picture that comes with a notification.
async function notePicture(url) {
  const m = /^https:\/\/cdn\.discordapp\.com\/(avatars|icons)\/(\d{15,22})\/((?:a_)?[0-9a-f]{32})\b/.exec(url || '');
  return m ? picture(`https://cdn.discordapp.com/${m[1]}/${m[2]}/${m[3]}.png?size=128`) : null;
}
async function serverPicture(url) {
  const m = /^https:\/\/cdn\.discordapp\.com\/icons\/(\d{15,22})\/((?:a_)?[0-9a-f]{32})\b/.exec(url || '');
  return m ? picture(`https://cdn.discordapp.com/icons/${m[1]}/${m[2]}.png?size=128`) : null;
}
module.exports = { Discord, face, isId, notePicture, REDIRECT };
