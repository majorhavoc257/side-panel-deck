const { EventEmitter } = require('events');

// ChasePlane's own remote control talks to this address on the same PC. It is not documented by its makers, so everything read here is checked.
const URL_ = 'ws://localhost:8652';
const MODES = ['Cockpit', 'Outside', 'World'];
const SIDES = [['has_left_suffix', 'left'], ['has_right_suffix', 'right'], ['has_fwd_suffix', 'front'], ['has_mid_suffix', 'middle'], ['has_aft_suffix', 'back']];
const NEAR = ['tower', 'runway', 'parking', 'spotting'];
const text = (v, max = 60) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function readViews(list) {
  return (Array.isArray(list) ? list : []).filter((v) => v && text(v.guid) && MODES[v.mode]).map((v, i) => {
    const sides = SIDES.filter(([k]) => v[k]).map(([, name]) => name);
    const p = v.position, seen = p && [p.x, p.z, p.yaw, p.pitch].every(Number.isFinite) ? [p.x, p.z, p.yaw, p.pitch].map((n) => Math.round(n * 100) / 100) : null;
    return { id: text(v.guid), name: (text(v.name).split('|').map((s) => s.trim()).filter(Boolean).join(' ') || 'View') + (sides.length ? `, ${sides.join(' ')}` : ''), mode: v.mode, sides, theme: text(v.profile_theme, 30), pos: v.mode === 2 ? null : seen, skip: v.skip_cycle === true, at: Number.isFinite(v.index) ? v.index : i };
  }).sort((a, b) => a.mode - b.mode || a.at - b.at).slice(0, 300).map(({ at, ...v }) => v);
}

// Follows ChasePlane's cameras while someone wants them. Emits 'change' with the whole state.
class ChasePlane extends EventEmitter {
  constructor({ url = URL_, WebSocketImpl = globalThis.WebSocket, retry = 4000, patience = 6000 } = {}) {
    super();
    Object.assign(this, { url, WebSocket: WebSocketImpl, retry, patience });
    this.reasons = new Set(); this.waiting = new Map(); this.count = 0;
    this.state = this.blank();
  }
  blank() { return { ready: false, aircraft: '', views: [], mode: null, view: null, cinematic: false, torch: false }; }
  set(patch) {
    const next = { ...this.state, ...patch };
    if (JSON.stringify(next) === JSON.stringify(this.state)) return;
    this.state = next; this.emit('change', next);
  }

  want(reason, on) {
    if (on) this.reasons.add(reason); else this.reasons.delete(reason);
    if (this.reasons.size) this.open(); else this.close();
  }
  close() { clearTimeout(this.again); this.again = null; const s = this.socket; this.socket = null; s?.close(); this.lost(); }
  lost() {
    for (const w of this.waiting.values()) { clearTimeout(w.timer); w.no(new Error('ChasePlane closed')); }
    this.waiting.clear();
    this.set(this.blank());
  }
  open() {
    if (this.socket || this.again || !this.WebSocket) return;
    const s = this.socket = new this.WebSocket(this.url);
    s.onopen = () => s.send(JSON.stringify({ message: 'api_connect', payload: { client_name: 'Side Panel Deck' } }));
    s.onmessage = (e) => { if (s !== this.socket) return; let m; try { m = JSON.parse(e.data); } catch { return; } if (m && typeof m === 'object') this.hear(m); }; // it also sends plain-text pings
    s.onerror = () => {};
    s.onclose = () => {
      if (s !== this.socket) return;
      this.socket = null; this.lost();
      this.again = setTimeout(() => { this.again = null; if (this.reasons.size) this.open(); }, this.retry);
    };
  }

  hear({ message, payload: p, request_id: id, status, error }) {
    if (message === 'initialized') { this.set({ ready: true }); this.load(); }
    else if (message === 'api_reply') {
      const w = this.waiting.get(id); if (!w) return;
      this.waiting.delete(id); clearTimeout(w.timer);
      if (status !== 200) { w.no(new Error(`ChasePlane said: ${text(error, 120) || 'no'}`)); return; }
      for (let i = 0; i < 4 && p && typeof p === 'object' && 'payload' in p && 'message' in p; i++) p = p.payload;
      w.yes(p);
    } else if (message === 'cam_mode_set' && p) {
      this.set({ mode: MODES[p.mode] ? p.mode : null, view: text(p.preset_guid) || null, cinematic: p.cinematic_enabled === true });
      if (p.views_loaded === true && !this.state.views.length) this.load();
    } else if (message === 'sim_state' && typeof p?.flashlight_enabled === 'boolean') this.set({ torch: p.flashlight_enabled });
    else if (/^view_(created|modified|deleted)$/.test(message)) { clearTimeout(this.soon); this.soon = setTimeout(() => this.load(), 200); }
  }
  ask(command, payload = {}) {
    if (!this.state.ready || !this.socket) return Promise.reject(new Error('ChasePlane is not running'));
    const id = `${command}_${Date.now()}_${++this.count}`;
    return new Promise((yes, no) => {
      this.waiting.set(id, { yes, no, timer: setTimeout(() => { this.waiting.delete(id); no(new Error('ChasePlane did not answer')); }, this.patience) });
      this.socket.send(JSON.stringify({ message: 'api_request', request_id: id, command, payload }));
    });
  }
  // The list, which ChasePlane does not announce again after it is put in another order.
  async load() {
    if (!this.state.ready || this.loading) return;
    this.loading = true;
    try { const r = await this.ask('get_views'); this.set({ views: readViews(r?.views), aircraft: text(r?.metadata?.aircraft_readable) }); } catch (e) { if (this.state.ready) console.warn('chaseplane:', e.message); } finally { this.loading = false; }
  }

  // Built-in world views get a new id now and then, so a button also remembers the name.
  find({ view, name, mode }) { const { views } = this.state; return views.find((v) => v.id === view) || views.find((v) => v.name === name && v.mode === mode); }
  async act(a) {
    if (!this.state.ready) throw new Error('ChasePlane is not running');
    switch (a.act) {
      case 'view': { const v = this.find(a); if (!v) throw new Error(`This aircraft has no view called ${a.name || 'that'}`); return this.ask('set_view_by_guid', { guid: v.id }); }
      case 'next': case 'back': {
        const list = this.state.views.filter((v) => v.mode === (this.state.mode ?? 0) && (!v.skip || v.id === this.state.view)), at = list.findIndex((v) => v.id === this.state.view), by = a.act === 'next' ? 1 : -1;
        const to = at < 0 ? list[0] : list[(at + by + list.length) % list.length];
        if (!to) throw new Error('There are no views to switch to');
        return this.ask('set_view_by_guid', { guid: to.id });
      }
      case 'inside': return this.ask('set_camera_mode', { mode: 0 });
      case 'outside': return this.ask('set_camera_mode', { mode: 1 });
      case 'world': return this.ask('set_camera_mode', { mode: 2 });
      case 'cinematic': return this.ask('cam_cinematic_toggle');
      case 'shot': return this.ask('cam_cinematic_next');
      case 'torch': return this.ask('cam_flashlight_toggle');
      default: if (NEAR.includes(a.act)) return this.ask('cam_go_to_nearest', { kind: a.act });
    }
    throw new Error('This version does not know that camera button');
  }
}

module.exports = { ChasePlane, readViews };
