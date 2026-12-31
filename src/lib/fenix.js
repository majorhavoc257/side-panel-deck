const { EventEmitter } = require('events');
const { names, mcduScreen } = require('../ui/a320');

const FIRST_ID = 5000; // clear of the ids sim.js uses
const TYPE = 'N_CONFIG_AIRCRAFT_TYPE'; // 1 A318, 2 A319, 3 A320, 4 A321, 0 when no Fenix is loaded
const GATEWAY = '127.0.0.1:8083'; // the Fenix app's own data service on this PC
const SPEEDS = ['N_MISC_PERF_TO_V1', 'N_MISC_PERF_TO_VR']; // the takeoff speeds from the MCDU, for the copilot
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Reads and moves the Fenix A320's cockpit controls. Each one is a sim variable ("L:" name).
//  - switches hold a position, so the new position is written
//  - push buttons count: one up for the press, one up for the release
//  - knobs count clicks, so steps are added to the aircraft's own count
class Fenix extends EventEmitter {
  constructor({ sc = require('node-simconnect'), WebSocketImpl = globalThis.WebSocket, fetchImpl = globalThis.fetch } = {}) {
    super();
    Object.assign(this, { sc, WebSocket: WebSocketImpl, fetch: fetchImpl }, names());
    this.reads = [TYPE, ...new Set([...this.reads, ...SPEEDS])].filter((n, i) => !i || n !== TYPE);
    this.ids = new Map(this.reads.map((n, i) => [n, FIRST_ID + i]));
    this.reset();
  }

  reset() {
    this.handle = null; this.values = {}; this.pending = new Map(); this.queues = new Map(); this.packets = new Map(); this.rejected = [];
    this.ready = false; this.type = 0; this.subscribed = false; this.mcdu = null;
    clearTimeout(this.retry); clearTimeout(this.flush); this.flush = null; this.batch = null;
    const s = this.socket; this.socket = null; this.linked = false; this.delay = 3000;
    if (s) s.close();
  }

  attach(handle) {
    this.reset();
    this.handle = handle;
    handle.on('simObjectData', (d) => { const name = this.reads[d.requestID - FIRST_ID]; if (name && this.handle === handle) this.read(name, d.data.readFloat64()); });
    handle.on('exception', (e) => { const name = this.packets.get(e.sendId); if (name && !this.rejected.includes(name)) this.rejected.push(name); });
    this.subscribe([TYPE]);
  }
  detach() { const was = this.ready; this.reset(); if (was) this.emit('ready', false); }

  // Changes are read about ten times a second and only sent when they change.
  subscribe(list) {
    const { SimConnectDataType, SimConnectPeriod, DataRequestFlag, SimConnectConstants } = this.sc;
    for (const name of list) {
      const id = this.ids.get(name);
      this.packets.set(this.handle.addToDataDefinition(id, `L:${name}`, 'Number', SimConnectDataType.FLOAT64), name);
      this.packets.set(this.handle.requestDataOnSimObject(id, id, SimConnectConstants.OBJECT_ID_USER, SimConnectPeriod.SIM_FRAME, DataRequestFlag.DATA_REQUEST_FLAG_CHANGED, 0, 3), name);
    }
  }

  read(name, raw) {
    const value = Math.abs(raw) > 1e-9 ? raw : 0; // an unset variable can read as a tiny leftover number
    if (this.values[name] === value) return;
    this.values[name] = value;
    if (name === TYPE) this.setType(value);
    this.batch = { ...this.batch, [name]: value };
    this.flush ??= setTimeout(() => { const b = this.batch; this.batch = null; this.flush = null; this.emit('values', b); }, 30);
  }

  setType(type) {
    this.type = type;
    const ready = type >= 1 && type <= 4;
    if (ready && !this.subscribed) { this.subscribed = true; this.subscribe(this.reads.slice(1)); }
    if (ready === this.ready) return;
    this.ready = ready;
    if (ready) this.openMcdu(); else { clearTimeout(this.retry); const s = this.socket; this.socket = null; this.linked = false; s?.close(); this.setMcdu(null); }
    this.emit('ready', ready);
  }

  /* ---- Moving controls ---- */

  // The last value written counts until the aircraft reports back, so quick taps are not lost.
  now(name) { const p = this.pending.get(name); return p && p.until > Date.now() ? p.value : this.values[name] || 0; }
  write(name, value) {
    if (!this.handle || !this.ready) throw new Error('The Fenix A320 is not loaded');
    const buffer = Buffer.alloc(8); buffer.writeDoubleLE(value);
    this.pending.set(name, { value, until: Date.now() + 700 });
    this.packets.set(this.handle.setDataOnSimObject(this.ids.get(name), this.sc.SimConnectConstants.OBJECT_ID_USER, { buffer: { getBuffer: () => buffer }, arrayCount: 0, tagged: false }), name);
  }
  // One thing at a time per control.
  queue(name, job) {
    const run = (this.queues.get(name) || Promise.resolve()).catch(() => {}).then(job);
    this.queues.set(name, run);
    return run;
  }

  async act({ do: kind, name, value, by, a = 1, b = 0, cover }) {
    if (kind === 'mcdu') {
      if (!this.mcduKeys.has(name)) throw new Error(`Unknown MCDU key ${name}`);
      return this.queue(name, () => this.mcduKey(name));
    }
    if (!this.writes.has(name)) throw new Error(`Unknown A320 control ${name}`);
    if (!this.ready) throw new Error('The Fenix A320 is not loaded');
    const number = (v) => { if (!Number.isFinite(v) || Math.abs(v) > 1000) throw new Error('Not a usable value'); return v; };
    return this.queue(name, async () => {
      const lid = cover && this.writes.has(`${name}_Cover`) ? `${name}_Cover` : null;
      if (lid) { this.write(lid, 1); await wait(350); }
      switch (kind) {
        case 'set': this.write(name, number(value)); break;
        case 'flip': this.write(name, Math.abs(this.now(name) - number(a)) < 0.5 ? number(b) : number(a)); break;
        case 'step': this.write(name, this.now(name) + Math.max(-20, Math.min(20, Math.round(number(by))))); break;
        case 'press': {
          const from = this.now(name), held = Math.abs(from) % 2 === 1;
          this.write(name, from + 1);
          if (!held) { await wait(200); this.write(name, from + 2); }
          break;
        }
        case 'down': if (this.now(name) % 2 === 0) this.write(name, this.now(name) + 1); await wait(200); break; // held for at least this long
        case 'up': if (this.now(name) % 2 !== 0) this.write(name, this.now(name) + 1); break;
        default: throw new Error(`Unknown action ${kind}`);
      }
      if (lid) { await wait(600); this.write(lid, 0); }
    });
  }

  /* ---- MCDU ---- */

  async mcduKey(name) {
    if (!this.ready) throw new Error('The Fenix A320 is not loaded');
    const send = async (value) => {
      const r = await this.fetch(`http://${GATEWAY}/graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(3000),
        body: JSON.stringify({ query: 'mutation ($name: String!, $value: Int!) { dataRef { writeInt(name: $name, value: $value) } }', variables: { name: `system.switches.${name}`, value } }) });
      const answer = await r.json().catch(() => ({}));
      if (!r.ok || answer.errors) throw new Error(answer.errors?.[0]?.message || `HTTP ${r.status}`);
    };
    try { await send(1); await wait(60); } catch (e) { throw new Error(`The Fenix app did not take that MCDU key (${e.message})`); } finally { await send(0).catch(() => {}); }
  }

  setMcdu(xml) { if (xml !== this.mcdu) { this.mcdu = xml; this.emit('mcdu', xml); } }

  openMcdu() {
    if (!this.ready || this.socket || !this.WebSocket) return;
    const ws = this.socket = new this.WebSocket(`ws://${GATEWAY}/graphql`, 'graphql-transport-ws');
    const say = (m) => ws.send(JSON.stringify(m));
    ws.onopen = () => say({ type: 'connection_init' });
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (this.socket !== ws) return;
      if (m.type === 'connection_ack') { this.linked = true; this.delay = 3000; say({ id: '1', type: 'subscribe', payload: { query: 'subscription ($names: [String!]!) { dataRefs(names: $names) { name value } }', variables: { names: ['aircraft.mcdu1.display'] } } }); }
      else if (m.type === 'ping') say({ type: 'pong' });
      else if (m.type === 'next') { for (const d of [m.payload?.data?.dataRefs].flat()) if (d?.name === 'aircraft.mcdu1.display' && typeof d.value === 'string') this.setMcdu(d.value.slice(0, 20000)); }
      else if (m.type === 'error') console.warn('Fenix MCDU:', JSON.stringify(m.payload).slice(0, 300));
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      if (this.socket !== ws) return;
      this.socket = null; this.linked = false; this.setMcdu(null);
      this.retry = setTimeout(() => this.openMcdu(), this.delay);
      this.delay = Math.min(30000, this.delay * 2);
    };
  }

  // For finding problems on a real PC.
  report() {
    const text = (row) => row.map((c) => c.c).join('').trimEnd();
    const screen = this.mcdu && mcduScreen(this.mcdu);
    // Everything that is not zero, so a control that does not respond can be looked up.
    const wanted = Object.entries(this.values).filter(([, v]) => v);
    return { ready: this.ready, type: this.type, asked: this.subscribed ? this.reads.length : 1, answered: Object.keys(this.values).length, rejected: this.rejected.slice(0, 40), values: Object.fromEntries(wanted),
      mcdu: { connected: this.linked, screen: screen ? [text(screen.title), ...screen.lines.map(text), text(screen.scratch)] : null } };
  }
}
module.exports = { Fenix, FIRST_ID };
