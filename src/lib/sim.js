const { EventEmitter } = require('events');
const { VARS } = require('../ui/sim-catalog');

const PRIORITY_HIGHEST = 1; // SIMCONNECT_GROUP_PRIORITY_HIGHEST

// Talks to Flight Simulator over SimConnect. Works while the sim window is not in front.
class Sim extends EventEmitter {
  constructor(sc = require('node-simconnect')) {
    super();
    this.sc = sc; this.handle = null; this.values = {}; this.events = new Map(); this.busy = false;
  }

  start() { this.tryConnect(); this.timer = setInterval(() => this.tryConnect(), 5000); }
  stop() { clearInterval(this.timer); if (this.handle) this.handle.close(); }

  async tryConnect() {
    if (this.handle || this.busy) return;
    this.busy = true;
    try {
      const { handle } = await this.sc.open('Side Panel Deck', this.sc.Protocol.KittyHawk);
      this.attach(handle);
    } catch { /* sim is not running */ } finally { this.busy = false; }
  }

  attach(handle) {
    const { SimConnectDataType, SimConnectPeriod, DataRequestFlag, SimConnectConstants } = this.sc;
    this.handle = handle; this.values = {}; this.events.clear();
    const lost = () => {
      if (this.handle !== handle) return;
      this.handle = null; this.values = {};
      this.emit('connected', false);
    };
    handle.on('quit', lost); handle.on('close', lost); handle.on('error', lost);
    handle.on('exception', (e) => console.warn('SimConnect exception', e.exception, 'packet', e.sendId));
    const ids = Object.keys(VARS);
    handle.on('simObjectData', (d) => {
      const id = ids[d.requestID];
      if (!id) return;
      this.values[id] = d.data.readFloat64();
      this.emit('value', { [id]: this.values[id] });
    });
    // One definition per value, so one the sim rejects cannot shift the others.
    ids.forEach((id, i) => {
      handle.addToDataDefinition(i, VARS[id].sim, VARS[id].unit, SimConnectDataType.FLOAT64);
      handle.requestDataOnSimObject(i, i, SimConnectConstants.OBJECT_ID_USER, SimConnectPeriod.SIM_FRAME,
        DataRequestFlag.DATA_REQUEST_FLAG_CHANGED, 0, 5);
    });
    this.emit('attached', handle);
    this.emit('connected', true);
  }

  send(name, value = 0) {
    if (!this.handle) throw new Error('Flight Simulator is not running');
    const { EventFlag, SimConnectConstants } = this.sc;
    if (!this.events.has(name)) {
      const id = this.events.size + 1;
      this.handle.mapClientEventToSimEvent(id, name);
      this.events.set(name, id);
    }
    this.handle.transmitClientEvent(SimConnectConstants.OBJECT_ID_USER, this.events.get(name), value,
      PRIORITY_HIGHEST, EventFlag.EVENT_FLAG_GROUPID_IS_PRIORITY);
  }
}
module.exports = { Sim };
