const { EventEmitter } = require('events');

const DOMAINS = ['light', 'switch', 'scene', 'script', 'fan', 'input_boolean', 'media_player', 'cover', 'automation'];
const slim = (s) => ({ name: s.attributes?.friendly_name || s.entity_id, state: s.state, brightness: s.attributes?.brightness ?? null, color: s.attributes?.rgb_color ?? null });

// Live connection to Home Assistant. Emits 'status' (text state) and 'entities' (changed entities).
class HomeAssistant extends EventEmitter {
  constructor(WebSocketImpl = globalThis.WebSocket) {
    super();
    this.WebSocket = WebSocketImpl;
    this.entities = {};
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
      this.emit('entities', { [id]: next });
    }
  }

  async start() {
    // Subscribe first so nothing changes unseen between the two requests.
    await this.request({ type: 'subscribe_events', event_type: 'state_changed' });
    const states = await this.request({ type: 'get_states' });
    this.entities = {};
    for (const s of states) if (DOMAINS.includes(s.entity_id.split('.')[0])) this.entities[s.entity_id] = slim(s);
    this.delay = 3000;
    this.setStatus('connected');
    this.emit('entities', this.entities);
    this.beat = setInterval(() => this.request({ type: 'ping' }).catch(() => this.lost()), 30000);
  }

  call(entity, service, data = {}) {
    const [domain] = entity.split('.');
    let target = domain;
    if (domain === 'scene' || domain === 'script') service = 'turn_on';
    else if (['toggle', 'turn_on', 'turn_off'].includes(service) && !Object.keys(data).length) target = 'homeassistant';
    return this.request({ type: 'call_service', domain: target, service, service_data: data, target: { entity_id: entity } });
  }
}
module.exports = { HomeAssistant };
