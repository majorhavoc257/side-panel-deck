const { EventEmitter } = require('events');

const DOMAINS = ['light', 'switch', 'scene', 'script', 'fan', 'input_boolean', 'media_player', 'cover', 'automation'];
const slim = (s) => ({ name: s.attributes?.friendly_name || s.entity_id, state: s.state, brightness: s.attributes?.brightness ?? null, color: s.attributes?.rgb_color ?? null });

// Live connection to Home Assistant. Emits 'status' (text state) and 'entities' (changed entities).
class HomeAssistant extends EventEmitter {
  constructor(WebSocketImpl = globalThis.WebSocket) {
    super();
    this.WebSocket = WebSocketImpl;
    this.entities = {};
    this.mainOf = {}; // WLED segment -> its device's main light
    this.partsOf = {}; // WLED main light -> its segments
    this.status = 'off';
    this.pending = new Map();
    this.nextId = 1;
    this.delay = 3000;
  }

  setStatus(status, message = '') {
    this.status = status;
    this.message = message;
    this.emit('status', { status, message });
  }

  configure(url, token) {
    this.disconnect();
    this.url = url; this.token = token;
    if (!url || !token) { this.setStatus('off'); return; }
    this.connect();
  }

  disconnect() {
    clearTimeout(this.retry); clearInterval(this.beat);
    const ws = this.ws; this.ws = null;
    if (ws) ws.close();
    for (const { reject } of this.pending.values()) reject(new Error('Home Assistant is not connected'));
    this.pending.clear();
  }

  connect() {
    this.setStatus('connecting');
    let ws;
    try {
      const base = new URL(this.url);
      ws = new this.WebSocket(`${base.protocol === 'https:' ? 'wss' : 'ws'}://${base.host}/api/websocket`);
    } catch { this.setStatus('error', 'That address is not valid. It should look like http://192.168.0.10:8123'); return; }
    this.ws = ws;
    ws.onmessage = (e) => { if (ws === this.ws) this.receive(JSON.parse(e.data)); };
    ws.onclose = () => { if (ws === this.ws) this.lost(); };
    ws.onerror = () => {};
  }

  lost() {
    this.disconnect();
    if (this.status === 'denied') return;
    this.setStatus('error', `Can't reach ${this.url}. Trying again.`);
    this.retry = setTimeout(() => this.connect(), this.delay);
    this.delay = Math.min(this.delay * 2, 60000);
  }

  request(msg) {
    if (!this.ws || this.status === 'denied') return Promise.reject(new Error('Home Assistant is not connected'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('Home Assistant did not answer')); }, 10000);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.ws.send(JSON.stringify({ id, ...msg }));
    });
  }

  receive(msg) {
    if (msg.type === 'auth_required') this.ws.send(JSON.stringify({ type: 'auth', access_token: this.token }));
    else if (msg.type === 'auth_invalid') this.setStatus('denied', 'Home Assistant rejected the token. Create a new one and paste it in.');
    else if (msg.type === 'auth_ok') this.start().catch(() => this.lost());
    else if (msg.type === 'result' || msg.type === 'pong') {
      const p = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (p) msg.success === false ? p.reject(new Error(msg.error?.message || 'Home Assistant refused')) : p.resolve(msg.result);
    } else if (msg.type === 'event') {
      const { entity_id: id, new_state: state } = msg.event.data;
      if (!DOMAINS.includes(id.split('.')[0])) return;
      const next = state ? slim(state) : null;
      if (JSON.stringify(next) === JSON.stringify(this.entities[id] ?? null)) return;
      if (next) this.entities[id] = next; else delete this.entities[id];
      const touched = [id, this.mainOf[id], ...(this.partsOf[id] || [])].filter(Boolean);
      this.emit('entities', Object.fromEntries(touched.map((e) => [e, this.view(e)])));
    }
  }

  // A WLED light with several segments has a main switch over all of them. Home Assistant reports a
  // segment as on even while the main switch is off, so what is really lit has to be worked out here.
  linkSegments(list) {
    this.mainOf = {}; this.partsOf = {};
    const wled = (list || []).filter((e) => e.pl === 'wled' && e.ei.startsWith('light.') && this.entities[e.ei]);
    for (const main of wled.filter((e) => e.tk === 'main')) {
      const parts = wled.filter((e) => e.di === main.di && e.tk === 'segment' && this.entities[e.ei].state !== 'unavailable').map((e) => e.ei);
      if (parts.length < 2 || this.entities[main.ei].state === 'unavailable') continue;
      this.partsOf[main.ei] = parts;
      for (const p of parts) this.mainOf[p] = main.ei;
    }
  }

  view(id) {
    const e = this.entities[id];
    if (!e) return null;
    const off = { ...e, state: 'off', brightness: null };
    if (this.mainOf[id]) return this.entities[this.mainOf[id]]?.state === 'off' ? off : e;
    if (this.partsOf[id] && e.state === 'on') {
      const lit = this.partsOf[id].find((p) => this.entities[p]?.state === 'on');
      return lit ? { ...e, color: this.entities[lit].color } : off;
    }
    return e;
  }

  async start() {
    // Subscribe first so nothing changes unseen between the two requests.
    await this.request({ type: 'subscribe_events', event_type: 'state_changed' });
    const states = await this.request({ type: 'get_states' });
    this.entities = {};
    for (const s of states) if (DOMAINS.includes(s.entity_id.split('.')[0])) this.entities[s.entity_id] = slim(s);
    try { this.linkSegments((await this.request({ type: 'config/entity_registry/list_for_display' }))?.entities); } catch (e) { console.warn('WLED segments:', e.message); }
    this.delay = 3000;
    this.setStatus('connected');
    this.emit('entities', Object.fromEntries(Object.keys(this.entities).map((id) => [id, this.view(id)])));
    this.beat = setInterval(() => this.request({ type: 'ping' }).catch(() => this.lost()), 30000);
  }

  async call(entity, service, data = {}) {
    const main = this.mainOf[entity], parts = this.partsOf[entity];
    if (main || parts) {
      const lit = this.view(entity).state === 'on';
      if (service === 'toggle') service = lit ? 'turn_off' : 'turn_on';
      if (service === 'turn_on' && !lit) {
        // The whole light: every segment comes on. One segment: only that one, whatever was on before.
        if (parts) await this.send(parts, 'turn_on');
        else if (this.entities[main].state === 'off') {
          await this.send(this.partsOf[main].filter((p) => p !== entity), 'turn_off');
          await this.send(entity, 'turn_on', data);
          return this.send(main, 'turn_on');
        }
      }
    }
    return this.send(entity, service, data);
  }

  send(entity, service, data = {}) {
    const [domain] = [entity].flat()[0].split('.');
    let target = domain;
    if (domain === 'scene' || domain === 'script') service = 'turn_on';
    else if (['toggle', 'turn_on', 'turn_off'].includes(service) && !Object.keys(data).length) target = 'homeassistant';
    return this.request({ type: 'call_service', domain: target, service, service_data: data, target: { entity_id: entity } });
  }
}
module.exports = { HomeAssistant };
