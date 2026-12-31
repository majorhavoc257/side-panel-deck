const { EventEmitter } = require('events');
const fs = require('fs'), path = require('path');
const { layout, events } = require('./pmdg737-data');

// SimConnect ids, clear of sim.js, fenix.js, landings.js and flight.js
const DATA = 9000, CONTROL = 9001, CDU = 9002, STOCK_ID = 9010, LOADED_EVENT = 9100, FILE_ID = 9101, FIRST_EVENT_ID = 9200;
// How PMDG's events are told what the mouse did.
const LEFT = 0x20000000, RIGHT = 0x80000000, LEFT_UP = 0x20000, RIGHT_UP = 0x80000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LAYOUT = layout();

// Values that come from the sim itself, not from PMDG.
const STOCK = [
  ['COM1_ACT', 'COM ACTIVE FREQUENCY:1', 'MHz'], ['COM1_STBY', 'COM STANDBY FREQUENCY:1', 'MHz'], ['COM2_ACT', 'COM ACTIVE FREQUENCY:2', 'MHz'], ['COM2_STBY', 'COM STANDBY FREQUENCY:2', 'MHz'],
  ['NAV1_ACT', 'NAV ACTIVE FREQUENCY:1', 'MHz'], ['NAV1_STBY', 'NAV STANDBY FREQUENCY:1', 'MHz'], ['NAV2_ACT', 'NAV ACTIVE FREQUENCY:2', 'MHz'], ['NAV2_STBY', 'NAV STANDBY FREQUENCY:2', 'MHz'],
  ['SQUAWK', 'TRANSPONDER CODE:1', 'Number'], ['BARO', 'KOHLSMAN SETTING HG:1', 'inHg'], ['SPEEDBRAKE', 'L:switch_679_73X', 'Number'], ['CDU_KEYS', 'L:cduOptions', 'Number'],
];

/* ---- How each control is moved ---- */

// pos: the new position goes in directly. abs: the same, sent as a click. walk: one click for each step. once: like pos, but it springs back by itself.
// The others are described where they are used.
const CONTROLS = {};
const put = (how, list, more = {}) => { for (const [name, event, extra] of list) CONTROLS[name] = { how, event, ...more, ...extra }; };
const two = (name, a, b) => [[`${name}_0`, a], [`${name}_1`, b]];
put('pos', [
  ['IRS_SysDisplay_R', 'ISDU_SYS_DSPL'], ['COMM_ServiceInterphoneSw', 'OH_SERVICE_INTERPHONE_SWITCH'], ['FCTL_YawDamper_Sw', 'OH_YAW_DAMPER'], ['FUEL_CrossFeedSw', 'OH_FUEL_CROSSFEED'],
  ...two('FUEL_PumpFwdSw', 'OH_FUEL_PUMP_1_FORWARD', 'OH_FUEL_PUMP_2_FORWARD'), ...two('FUEL_PumpAftSw', 'OH_FUEL_PUMP_1_AFT', 'OH_FUEL_PUMP_2_AFT'), ...two('FUEL_PumpCtrSw', 'OH_FUEL_PUMP_L_CENTER', 'OH_FUEL_PUMP_R_CENTER'),
  ['ELEC_CabUtilSw', 'OH_ELEC_CAB_UTIL'], ['ELEC_IFEPassSeatSw', 'OH_ELEC_IFE'], ['AIR_EquipCoolingSupplyNORM', 'OH_EC_SUPPLY_SWITCH'], ['AIR_EquipCoolingExhaustNORM', 'OH_EC_EXHAUST_SWITCH'], ['COMM_NoSmokingSelector', 'OH_NO_SMOKING_LIGHT_SWITCH'],
  ['ICE_WindowHeatSw_0', 'OH_ICE_WINDOW_HEAT_1'], ['ICE_WindowHeatSw_1', 'OH_ICE_WINDOW_HEAT_2'], ['ICE_WindowHeatSw_2', 'OH_ICE_WINDOW_HEAT_3'], ['ICE_WindowHeatSw_3', 'OH_ICE_WINDOW_HEAT_4'],
  ...two('ICE_ProbeHeatSw', 'OH_ICE_PROBE_HEAT_1', 'OH_ICE_PROBE_HEAT_2'), ['ICE_WingAntiIceSw', 'OH_ICE_WING_ANTIICE'], ...two('ICE_EngAntiIceSw', 'OH_ICE_ENGINE_ANTIICE_1', 'OH_ICE_ENGINE_ANTIICE_2'),
  ...two('HYD_PumpSw_eng', 'OH_HYD_ENG1', 'OH_HYD_ENG2'), ...two('HYD_PumpSw_elec', 'OH_HYD_ELEC2', 'OH_HYD_ELEC1'), // the aircraft lists electric pump 2 first
  ['AIR_TrimAirSwitch', 'OH_AIRCOND_TRIM_AIR_SWITCH_800'], ...two('AIR_RecircFanSwitch', 'OH_BLEED_RECIRC_FAN_L_SWITCH', 'OH_BLEED_RECIRC_FAN_R_SWITCH'), ...two('AIR_BleedAirSwitch', 'OH_BLEED_ENG_1_SWITCH', 'OH_BLEED_ENG_2_SWITCH'), ['AIR_APUBleedAirSwitch', 'OH_BLEED_APU_SWITCH'],
  ...two('LTS_LandingLtFixedSw', 'OH_LIGHTS_L_FIXED', 'OH_LIGHTS_R_FIXED'), ...two('LTS_RunwayTurnoffSw', 'OH_LIGHTS_L_TURNOFF', 'OH_LIGHTS_R_TURNOFF'), ['LTS_TaxiSw', 'OH_LIGHTS_TAXI'], ['LTS_LogoSw', 'OH_LIGHTS_LOGO'], ['LTS_AntiCollisionSw', 'OH_LIGHTS_ANT_COL'], ['LTS_WingSw', 'OH_LIGHTS_WING'], ['LTS_WheelWellSw', 'OH_LIGHTS_WHEEL_WELL'],
  ['EFIS_MinsSelBARO_0', 'EFIS_CPT_MINIMUMS_RADIO_BARO'], ['EFIS_BaroSelHPA_0', 'EFIS_CPT_BARO_IN_HPA'], ['MCP_DisengageBar', 'MCP_DISENGAGE_BAR'], ['TRIM_StabTrimMainElecSw_NORMAL', 'CONTROL_STAND_STABTRIM_ELEC_SWITCH'], ['TRIM_StabTrimAutoPilotSw_NORMAL', 'CONTROL_STAND_STABTRIM_AP_SWITCH'],
  ['XPDR_XpndrSelector_2', 'TCAS_XPNDR'], ['XPDR_AltSourceSel_2', 'TCAS_ALTSOURCE'], ...two('CARGO_ArmedSw', 'CARGO_FIRE_ARM_SWITCH_FWD', 'CARGO_FIRE_ARM_SWITCH_AFT'),
]);
put('walk', [
  ['LTS_DomeWhiteSw', 'OH_DOME_SWITCH'], ['ELEC_BatSelector', 'OH_ELEC_BATTERY_SWITCH'], ['ELEC_BusTransSw_AUTO', 'OH_ELEC_BUS_TRANSFER_SWITCH'], ...two('ELEC_IDGDisconnectSw', 'OH_ELEC_DISCONNECT_1_SWITCH', 'OH_ELEC_DISCONNECT_2_SWITCH'),
  ['ELEC_StandbyPowerSelector', 'OH_ELEC_STBY_PWR_SWITCH', { guard: 'OH_ELEC_STBY_PWR_GUARD', up: RIGHT }], ...two('FCTL_FltControl_Sw', 'OH_FCTL_A_SWITCH', 'OH_FCTL_B_SWITCH'), ...two('FCTL_Spoiler_Sw', 'OH_SPOILER_A_SWITCH', 'OH_SPOILER_B_SWITCH'), ['FCTL_AltnFlaps_Sw_ARM', 'OH_ALT_FLAPS_MASTER_SWITCH'], ['FCTL_AltnFlaps_Control_Sw', 'OH_ALT_FLAPS_POS_SWITCH'],
  ...two('ENG_EECSwitch', 'OH_EEC_L_SWITCH', 'OH_EEC_R_SWITCH'), ['OXY_SwNormal', 'OH_OXY_PASS_SWITCH'], ['FLTREC_SwNormal', 'OH_FLTREC_SWITCH'], ['LTS_EmerExitSelector', 'OH_EMER_EXIT_LIGHT_SWITCH'], ['COMM_FastenBeltsSelector', 'OH_FASTEN_BELTS_LIGHT_SWITCH'], ['ICE_WindowHeatTestSw', 'OH_ICE_WINDOW_HEAT_TEST'],
  ...two('AIR_PackSwitch', 'OH_BLEED_PACK_L_SWITCH', 'OH_BLEED_PACK_R_SWITCH'), ['AIR_IsolationValveSwitch', 'OH_BLEED_ISOLATION_VALVE_SWITCH'], ...two('LTS_LandingLtRetractableSw', 'OH_LIGHTS_L_RETRACT', 'OH_LIGHTS_R_RETRACT'),
  ['EFIS_VORADFSel1_0', 'EFIS_CPT_VOR_ADF_SELECTOR_L'], ['EFIS_VORADFSel2_0', 'EFIS_CPT_VOR_ADF_SELECTOR_R'], ['MAIN_LightsSelector', 'DSP_CPT_MASTER_LIGHTS_SWITCH'], ['GPWS_FlapInhibitSw_NORM', 'GPWS_FLAP_INHIBIT_SWITCH'], ['GPWS_GearInhibitSw_NORM', 'GPWS_GEAR_INHIBIT_SWITCH'], ['GPWS_TerrInhibitSw_NORM', 'GPWS_TERR_INHIBIT_SWITCH'],
  ['MAIN_FuelFlowSelector', 'MPM_FUEL_FLOW_SWITCH'], ['MAIN_DisengageTestSelector_0', 'DSP_CPT_DISENGAGE_TEST_SWITCH'], ['AIR_TempSourceSelector', 'OH_AIRCOND_TEMP_SOURCE_SELECTOR_800'],
  ['MAIN_NoseWheelSteeringSwNORM', 'NOSE_WHEEL_STEERING_SWITCH'], ['TRIM_StabTrimSw_NORMAL', 'STAB_TRIM_OVRD_SWITCH'], ['XPDR_ModeSel', 'TCAS_MODE', { up: RIGHT, lowest: 1 }], // STBY can't be reached from outside the aircraft
]);
put('abs', [
  ...two('FIRE_OvhtDetSw', 'FIRE_OVHT_DET_SWITCH_1', 'FIRE_OVHT_DET_SWITCH_2'), ...two('CARGO_DetSelect', 'CARGO_FIRE_DET_SEL_SWITCH_FWD', 'CARGO_FIRE_DET_SEL_SWITCH_AFT'), ['MAIN_MainPanelDUSel_0', 'DSP_CPT_MAIN_DU_SELECTOR'], ['MAIN_LowerDUSel_0', 'DSP_CPT_LOWER_DU_SELECTOR'],
  ['NAVDIS_VHFNavSelector', 'OH_NAVDSP_VHF_NAV_SEL'], ['NAVDIS_IRSSelector', 'OH_NAVDSP_IRS_SEL'], ['NAVDIS_FMCSelector', 'OH_NAVDSP_FMC_SEL'], ['NAVDIS_SourceSelector', 'OH_NAVDSP_DISPLAYS_SOURCE_SEL'], ['NAVDIS_ControlPaneSelector', 'OH_NAVDSP_CONTROL_PANEL_SEL'],
  ['MCP_BankLimitSel', 'MCP_BANK_ANGLE_SELECTOR'], ['EFIS_ModeSel_0', 'EFIS_CPT_MODE'], ['EFIS_RangeSel_0', 'EFIS_CPT_RANGE'], ['OH_WiperLSelector', 'OH_WIPER_LEFT_CONTROL'], ['OH_WiperRSelector', 'OH_WIPER_RIGHT_CONTROL'], ['AIR_PressurizationModeSelector', 'OH_PRESS_SELECTOR'],
  ['MAIN_N1SetSelector', 'MPM_N1SET_SELECTOR'], ['MAIN_SpdRefSelector', 'MPM_SPEED_REFERENCE_SELECTOR'], ['ELEC_DCMeterSelector', 'OH_ELEC_DC_METER'], ['ELEC_ACMeterSelector', 'OH_ELEC_AC_METER'], ['LTS_PositionSw', 'OH_LIGHTS_POS_STROBE', { last: 2 }], // counted from the other end
  ['MAIN_AutobrakeSelector', 'MPM_AUTOBRAKE_SELECTOR'], ...two('ENG_StartSelector', 'OH_LIGHTS_L_ENGINE_START', 'OH_LIGHTS_R_ENGINE_START'), ['ENG_IgnitionSelector', 'OH_LIGHTS_IGN_SEL'], ['AIR_OutflowValveSwitch', 'OH_PRESS_VALVE_SWITCH', { spring: true }],
]);
put('once', [['APU_Selector', 'OH_LIGHTS_APU_START'], ['FIRE_DetTestSw', 'FIRE_DETECTION_TEST_SWITCH'], ['FIRE_ExtinguisherTestSw', 'FIRE_EXTINGUISHER_TEST_SWITCH'], ...two('IRS_ModeSelector', 'IRU_MSU_LEFT', 'IRU_MSU_RIGHT'), ['IRS_DisplaySelector', 'ISDU_DSPL_SEL'], ['PED_FltDkDoorSel', 'FLT_DK_DOOR_KNOB']]);
put('click', [...two('MCP_FDSw', 'MCP_FD_SWITCH_L', 'MCP_FD_SWITCH_R'), ['MCP_ATArmSw', 'MCP_AT_ARM_SWITCH']]); // every click changes it over
put('pushpull', [['GRD_PWR', 'OH_ELEC_GRD_PWR_SWITCH'], ['GEN1', 'OH_ELEC_GEN1_SWITCH'], ['GEN2', 'OH_ELEC_GEN2_SWITCH'], ['APU_GEN1', 'OH_ELEC_APU_GEN1_SWITCH'], ['APU_GEN2', 'OH_ELEC_APU_GEN2_SWITCH']]); // 1 on, 0 off, then back to the middle
put('lever', [['ENG_StartLever_0', 'CONTROL_STAND_ENG1_START_LEVER'], ['ENG_StartLever_1', 'CONTROL_STAND_ENG2_START_LEVER']]);
const MICS = ['VHF1', 'VHF2', 'VHF3', 'HF1', 'HF2', 'FLT', 'SVC', 'PA'], RECEIVERS = [...MICS, 'NAV1', 'NAV2', 'ADF1', 'ADF2', 'MKR', 'SPKR'];
RECEIVERS.forEach((r, bit) => { CONTROLS[`REC_${r}`] = { how: 'receiver', event: `ACP_CAPT_REC_${r}`, bit }; });
CONTROLS.COMM_SelectedMic_0 = { how: 'mic' }; CONTROLS.FLAPS = { how: 'flaps' }; CONTROLS.SPEEDBRAKE = { how: 'speedbrake' }; CONTROLS.MAIN_GearLever = { how: 'gear' }; CONTROLS.PARKING_BRAKE = { how: 'brake' };
const FIRE = { FIRE_1: ['ENGINE_1', 0], FIRE_APU: ['APU', 1], FIRE_2: ['ENGINE_2', 2] };
for (const name of Object.keys(FIRE)) CONTROLS[name] = { how: 'handle' };
const FLAPS = [0, 1, 2, 5, 10, 15, 25, 30, 40], BRAKES = [[0, 'DOWN'], [100, 'ARM'], [250, '50PCT'], [337, 'FLT_DET'], [400, 'UP']];

// Knobs. Those with a readout get the new number, the rest get clicks.
const within = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), circle = (v) => ((Math.round(v) - 1 + 3600) % 360) + 1;
const course = (i, k) => ({ read: `MCP_Course_${i}`, next: (v, by) => (Math.round(v) + by + 3600) % 360, send: (v) => [`MCP_CRS_${k}_SET`, v] });
const airband = (v, by) => { // 8.33 kHz channels: x.x20, x.x45, x.x70 and x.x95 do not exist
  let khz = Math.round(v * 1000);
  for (let i = Math.abs(by); i > 0; i--) do { khz += Math.sign(by) * 5; } while ([20, 45, 70, 95].includes(((khz % 100) + 100) % 100));
  const mhz = Math.floor(Math.round(v * 1000) / 1000) * 1000; // stay on the same MHz
  return (mhz + (((khz - mhz) % 1000) + 1000) % 1000) / 1000;
};
const KNOBS = {
  MCP_Course_0: course(0, 'L'), MCP_Course_1: course(1, 'R'),
  MCP_Heading: { read: 'MCP_Heading', next: (v, by) => circle(v + by), send: (v) => ['MCP_HDG_SET', v] },
  MCP_Altitude: { read: 'MCP_Altitude', next: (v, by) => within((Math.round(v / 100) + by) * 100, 0, 50000), send: (v) => ['MCP_ALT_SET', v] },
  MCP_IASMach: { read: 'MCP_IASMach', blank: 'MCP_IASBlank', next: (v, by) => (v < 10 ? within(Math.round(v * 100) + by, 40, 95) / 100 : within(Math.round(v) + by, 100, 399)), send: (v) => (v < 10 ? ['MCP_MACH_SET', Math.round(v * 100)] : ['MCP_IAS_SET', v]) },
  MCP_VertSpeed: { read: 'MCP_VertSpeed', blank: 'MCP_VertSpeedBlank', next: (v, by) => { for (let i = Math.abs(by), s = Math.sign(by); i > 0; i--) v += s * (Math.abs(v + s) > 1000 ? 100 : 50); return within(v, -7900, 6000); }, send: (v) => ['MCP_VS_SET', v + 10000] },
  AIR_DisplayFltAlt: { read: 'AIR_DisplayFltAlt', next: (v, by) => within((Math.round(v / 500) + by) * 500, 0, 42000), send: (v) => ['OH_PRESS_FLT_ALT_SET', v] },
  AIR_DisplayLandAlt: { read: 'AIR_DisplayLandAlt', next: (v, by) => within((Math.round(v / 50) + by) * 50, 0, 14000), send: (v) => ['OH_PRESS_LAND_ALT_SET', v] },
};
for (const k of [1, 2]) {
  const com = (next) => ({ read: `COM${k}_STBY`, next, stock: (v) => [k === 1 ? 'COM_STBY_RADIO_SET_HZ' : 'COM2_STBY_RADIO_SET_HZ', Math.round(v * 1000) * 1000] }), nav = (next) => ({ read: `NAV${k}_STBY`, next, stock: (v) => [`NAV${k}_STBY_SET_HZ`, Math.round(v * 1000) * 1000] });
  const ring = (lo, n) => (v, by) => { const mhz = Math.floor(v + 1e-6); return lo + (((mhz - lo + by) % n) + n) % n + (v - mhz); };
  KNOBS[`COM${k}_MHZ`] = com(ring(118, 19)); KNOBS[`COM${k}_KHZ`] = com(airband);
  KNOBS[`NAV${k}_MHZ`] = nav(ring(108, 10)); KNOBS[`NAV${k}_KHZ`] = nav((v, by) => { const mhz = Math.floor(v + 1e-6); return mhz + ((((Math.round((v - mhz) * 20) + by) % 20) + 20) % 20) / 20; });
}
const CLICKED = {
  BARO: 'EFIS_CPT_BARO', MINS: 'EFIS_CPT_MINIMUMS', LTS_OvereadPanelKnob: 'OH_PANEL_LIGHT_CONTROL', LTS_CircuitBreakerKnob: 'OH_CB_LIGHT_CONTROL', LTS_PedFloodKnob: 'PED_FLOOD_CONTROL', LTS_MainPanelKnob_0: 'LWRMAIN_CAPT_MAIN_PANEL_BRT', LTS_PedPanelKnob: 'PED_PANEL_CONTROL', RUDDER_TRIM: 'FCTL_RUDDER_TRIM', AILERON_TRIM: 'FCTL_AILERON_TRIM',
  TEMP_CONT: 'OH_AIRCOND_TEMP_SELECTOR_CONT_800', TEMP_FWD: 'OH_AIRCOND_TEMP_SELECTOR_FWD_800', TEMP_AFT: 'OH_AIRCOND_TEMP_SELECTOR_AFT_800', SQUAWK_1: 'TCAS_KNOB1', SQUAWK_2: 'TCAS_KNOB2', SQUAWK_3: 'TCAS_KNOB3', SQUAWK_4: 'TCAS_KNOB4',
};
for (const [name, event] of Object.entries(CLICKED)) KNOBS[name] = { event };
const STOCK_PRESS = { COM1_SWAP: 'COM_STBY_RADIO_SWAP', COM2_SWAP: 'COM2_RADIO_SWAP', NAV1_SWAP: 'NAV1_RADIO_SWAP', NAV2_SWAP: 'NAV2_RADIO_SWAP' };

/* ---- The link ---- */

const GLYPHS = { 0xa1: '←', 0xa2: '→', 0xa3: '↑', 0xa4: '↓', 0xea: '☐', 0xb0: '°' };
const PAINT = 'wcgmar'; // white, cyan, green, magenta, amber, red
// The CDU screen: 24 columns of 14 rows, a letter, a color and a style for each.
function cduScreen(b) {
  if (!b[24 * 14 * 3]) return { on: false, rows: [] };
  return { on: true, rows: Array.from({ length: 14 }, (_, y) => {
    let text = '', paint = '', style = '';
    for (let x = 0; x < 24; x++) { const at = (x * 14 + y) * 3, c = b[at]; text += GLYPHS[c] || (c > 31 && c < 127 ? String.fromCharCode(c) : ' '); paint += PAINT[b[at + 1]] || 'w'; style += b[at + 2] & 7; }
    return [text, paint, style];
  }) };
}

const NG = /737/;
class Pmdg737 extends EventEmitter {
  constructor({ sc = require('node-simconnect'), pause = 1, folders = optionFolders } = {}) { super(); Object.assign(this, { sc, pause, folders }); this.reset(); }

  reset() {
    this.handle = null; this.values = {}; this.queues = new Map(); this.mapped = new Map(); this.packets = new Map(); this.rejected = []; this.missed = {}; this.waiting = new Set();
    this.title = ''; this.file = ''; this.trying = false; this.first = null; this.valves = [0, 0]; this.loaded = false; this.ready = false; this.cdu = null; this.raw = null; this.aimed = null;
    clearTimeout(this.flush); this.flush = null; this.batch = null; clearInterval(this.ask);
  }

  attach(handle) {
    this.reset();
    this.handle = handle;
    const { SimConnectDataType, SimConnectPeriod, SimConnectConstants, DataRequestFlag } = this.sc, mine = (fn) => (d) => { if (this.handle === handle) fn(d); };
    handle.on('simObjectData', mine((d) => {
      if (d.requestID === STOCK_ID) return this.setTitle(d.data.readString256());
      const s = STOCK[d.requestID - STOCK_ID - 1];
      if (s && this.loaded) this.take({ [s[0]]: d.data.readFloat64() });
    }));
    handle.on('clientData', mine((d) => {
      if (d.requestID === DATA) this.decode(d.data.readBytes(LAYOUT.size));
      else if (d.requestID === CDU) this.setCdu(cduScreen(d.data.readBytes(24 * 14 * 3 + 1)));
    }));
    handle.on('exception', mine((e) => { const what = this.packets.get(e.sendId); if (what && !this.rejected.includes(what)) this.rejected.push(what); }));
    handle.on('systemState', mine((d) => { if (d.requestID === FILE_ID) this.setFile(d.dataString); }));
    handle.on('eventFilename', mine((d) => { if (d.clientEventId === LOADED_EVENT) this.setFile(d.fileName); }));
    this.packets.set(handle.subscribeToSystemEvent(LOADED_EVENT, 'AircraftLoaded'), 'aircraft file');
    handle.addToDataDefinition(STOCK_ID, 'TITLE', null, SimConnectDataType.STRING256);
    handle.requestDataOnSimObject(STOCK_ID, STOCK_ID, SimConnectConstants.OBJECT_ID_USER, SimConnectPeriod.SECOND, DataRequestFlag.DATA_REQUEST_FLAG_CHANGED);
  }
  detach() { const was = this.loaded; this.reset(); if (was) this.emit('state'); }

  // Many liveries are just called "737-800 PAX SSW SC", so the aircraft's own file, which sits in a PMDG folder, counts as much as the title.
  setTitle(title) {
    if (title === this.title) return;
    this.title = title; this.file = ''; // the last aircraft's file says nothing about this one
    this.packets.set(this.handle.requestSystemState(FILE_ID, 'AircraftLoaded'), 'aircraft file');
    this.judge();
  }
  setFile(file) { if (file && file !== this.file) { this.file = file; this.judge(); } }

  judge() {
    const all = `${this.title} ${this.file}`, is = /pmdg/i.test(all) && NG.test(all), maybe = !is && NG.test(this.title);
    if (this.loaded && !is) { this.close(); this.loaded = this.ready = false; this.values = {}; this.cdu = null; this.raw = null; this.aimed = null; this.valves = [0, 0]; this.emit('state'); }
    if (this.trying && !maybe) { this.close(); this.trying = false; }
    if (is && !this.loaded) this.accept();
    else if (maybe && !this.trying) { this.trying = true; this.first = null; this.open(); } // some 737: listen whether PMDG's data is moving
  }
  accept() {
    if (this.trying) { this.close(); this.trying = false; }
    this.loaded = true; this.open(); this.emit('state');
  }

  open() {
    const h = this.handle, { SimConnectDataType, SimConnectPeriod, SimConnectConstants, DataRequestFlag, ClientDataPeriod } = this.sc, note = (id, what) => this.packets.set(id, what);
    if (!this.opened || this.opened !== h) {
      this.opened = h;
      note(h.mapClientDataNameToID('PMDG_NG3_Data', DATA), 'data'); note(h.mapClientDataNameToID('PMDG_NG3_Control', CONTROL), 'control'); note(h.mapClientDataNameToID('PMDG_NG3_CDU_0', CDU), 'cdu');
      note(h.addToClientDataDefinition(DATA, 0, LAYOUT.size), 'data layout'); note(h.addToClientDataDefinition(CONTROL, 0, 8), 'control layout'); note(h.addToClientDataDefinition(CDU, 0, 24 * 14 * 3 + 1), 'cdu layout');
      STOCK.forEach(([name, sim, unit], i) => note(h.addToDataDefinition(STOCK_ID + 1 + i, sim, unit, SimConnectDataType.FLOAT64), name));
    }
    STOCK.forEach(([name], i) => note(h.requestDataOnSimObject(STOCK_ID + 1 + i, STOCK_ID + 1 + i, SimConnectConstants.OBJECT_ID_USER, SimConnectPeriod.SIM_FRAME, DataRequestFlag.DATA_REQUEST_FLAG_CHANGED, 0, 5), name));
    for (const id of [DATA, CDU]) note(h.requestClientData(id, id, id, ClientDataPeriod.ON_SET, 1), 'updates');
    // Until the first answer, and now and then after it, ask outright. That also catches anything that was missed.
    const poll = () => { if (this.handle !== h || !(this.loaded || this.trying)) return; for (const id of [DATA, CDU]) h.requestClientData(id, id + 5, id, ClientDataPeriod.ONCE, 0); };
    h.on('clientData', this.poller ??= (d) => { if (d.requestID === DATA + 5) this.decode(d.data.readBytes(LAYOUT.size)); else if (d.requestID === CDU + 5) this.setCdu(cduScreen(d.data.readBytes(24 * 14 * 3 + 1))); });
    poll(); this.ask = setInterval(poll, 2000); this.ask.unref?.();
  }
  close() {
    clearInterval(this.ask);
    const h = this.handle, { SimConnectPeriod, SimConnectConstants, ClientDataPeriod } = this.sc;
    if (this.poller) h.off('clientData', this.poller);
    for (const id of [DATA, CDU]) h.requestClientData(id, id, id, ClientDataPeriod.NEVER, 0);
    STOCK.forEach((_, i) => h.requestDataOnSimObject(STOCK_ID + 1 + i, STOCK_ID + 1 + i, SimConnectConstants.OBJECT_ID_USER, SimConnectPeriod.NEVER));
  }

  decode(b) {
    // An earlier PMDG can leave its last data behind, so for an unnamed 737 only data that changes counts.
    if (this.trying) { if (!this.first) this.first = Buffer.from(b); else if (!this.first.equals(b)) this.accept(); }
    if (!this.loaded || (this.raw && this.raw.equals(b))) return;
    const model = b.readUInt16LE(LAYOUT.fields.find((f) => f.name === 'AircraftModel').at);
    if (!model) return; // the area is there but the aircraft has not filled it yet
    this.raw = Buffer.from(b);
    const out = {};
    for (const { name, type, at, length } of LAYOUT.fields) {
      out[name] = type === 's' ? b.toString('latin1', at, at + length).split('\0')[0] : type === 'H' ? b.readUInt16LE(at) : type === 'h' ? b.readInt16LE(at) : type === 'I' ? b.readUInt32LE(at) : type === 'i' ? b.readInt32LE(at) : type === 'f' ? b.readFloatLE(at) : b[at];
      if (type === 'f') out[name] = Number.isFinite(out[name]) ? Math.round(out[name] * (Math.abs(out[name]) < 100 ? 100 : 1)) / (Math.abs(out[name]) < 100 ? 100 : 1) : 0;
    }
    out.ELEC_BatSelector = Math.min(1, out.ELEC_BatSelector); // some releases call ON 1, the SDK calls it 2
    // The lever itself is not sent, only the light that says its valve is closed: 1 closed, 0 open, 2 on its way from one to the other. Without power the light is out, which then says nothing.
    const power = Object.keys(out).some((k) => k.startsWith('ELEC_BusPowered_') && out[k]);
    for (const i of [0, 1]) {
      const lit = power ? out[`FUEL_annunENG_VALVE_CLOSED_${i}`] : null, was = this.valves[i];
      if (lit === 0 || lit === 1) this.valves[i] = lit === 0 ? 1 : 0;
      out[`ENG_StartLever_${i}`] = lit === 2 ? 1 - was : this.valves[i];
    }
    out.PARKING_BRAKE = out.PED_annunParkingBrake;
    RECEIVERS.forEach((r, bit) => { out[`REC_${r}`] = (out.COMM_ReceiverSwitches_0 >> bit) & 1; });
    for (const [name, [, i]] of Object.entries(FIRE)) out[name] = out[`FIRE_HandlePos_${i}`] > 1 ? 1 : 0; // 1 is locked in, 2 and up is out
    if (out.PED_FltDkDoorSel === 1) out.PED_FltDkDoorSel = 2; // AUTO, pushed in
    const needle = out.MAIN_TEFlapsNeedle_0, near = FLAPS.reduce((a, f) => (Math.abs(f - needle) < Math.abs(a - needle) ? f : a), 0);
    if (this.aimed !== null && (near === this.aimed || Date.now() > this.aimedUntil)) this.aimed = null;
    out.FLAPS = this.aimed ?? near;
    this.take(out);
    if (!this.ready) { this.ready = true; this.emit('state'); }
  }

  take(values) {
    for (const [name, v] of Object.entries(values)) {
      if (this.values[name] === v || (typeof v === 'number' && !Number.isFinite(v))) continue;
      this.values[name] = v; this.batch = { ...this.batch, [name]: v };
    }
    for (const w of [...this.waiting]) w();
    if (this.batch) this.flush ??= setTimeout(() => { const b = this.batch; this.batch = null; this.flush = null; if (b) this.emit('values', b); }, 30);
  }
  setCdu(cdu) { if (!this.loaded || JSON.stringify(cdu) === JSON.stringify(this.cdu)) return; this.cdu = cdu; this.emit('cdu', cdu); }

  /* ---- Moving controls ---- */

  number(event) { const id = events.get(event); if (!id) throw new Error(`Unknown 737 event ${event}`); return id; }
  // Two ways in: PMDG's control area, and a click on the event itself. Which one a control listens to differs.
  area(event, value) {
    const b = Buffer.alloc(8); b.writeUInt32LE(this.number(event)); b.writeUInt32LE(value >>> 0, 4);
    this.packets.set(this.handle.setClientData(CONTROL, CONTROL, 0, 0, 8, b), event);
  }
  click(event, value) { this.transmit(`#${this.number(event)}`, value, event); }
  transmit(name, value, what = name) {
    const { EventFlag, SimConnectConstants } = this.sc;
    if (!this.mapped.has(name)) { const id = FIRST_EVENT_ID + this.mapped.size; this.packets.set(this.handle.mapClientEventToSimEvent(id, name), what); this.mapped.set(name, id); }
    this.packets.set(this.handle.transmitClientEvent(SimConnectConstants.OBJECT_ID_USER, this.mapped.get(name), value >>> 0, 1, EventFlag.EVENT_FLAG_GROUPID_IS_PRIORITY), what);
  }
  rest(ms) { return wait(ms * this.pause); }
  // Waits until the test is true for the aircraft's own values, or the time is up.
  until(test, ms) {
    if (test()) return Promise.resolve(true);
    return new Promise((done) => {
      const check = () => { if (!test()) return; clearTimeout(timer); this.waiting.delete(check); done(true); };
      const timer = setTimeout(() => { this.waiting.delete(check); done(false); }, ms * this.pause);
      this.waiting.add(check);
    });
  }

  // Click, look where the control went, and click again until it is there. If it went the wrong way, turn round.
  async walk(name, { event, up = LEFT }, target) {
    let still = 0;
    for (let i = 0; i < 14 && still < 3; i++) {
      const from = this.values[name];
      if (from === target) return true;
      this.click(event, target > from ? up : up === LEFT ? RIGHT : LEFT);
      if (!await this.until(() => this.values[name] !== from, 900)) { still++; up = up === LEFT ? RIGHT : LEFT; continue; } // at its end stop: it may turn the other way round
      still = 0;
      if ((this.values[name] - from) * (target - from) < 0) up = up === LEFT ? RIGHT : LEFT;
      await this.rest(60);
    }
    return this.values[name] === target;
  }

  async set(name, value) {
    const c = CONTROLS[name], there = () => this.values[name] === value;
    switch (c.how) {
      case 'once': return this.area(c.event, value);
      case 'pushpull': return this.area(c.event, value ? LEFT : RIGHT);
      case 'lever': this.click(c.event, value ? LEFT : RIGHT); break;
      case 'click': if (!there()) this.area(c.event, LEFT); break;
      case 'receiver': this.area(c.event, value); break;
      case 'mic': this.area(`ACP_CAPT_MIC_${MICS[value]}`, 1); break;
      case 'pos': if (there()) return; this.area(c.event, value); if (!await this.until(there, 1000)) await this.walk(name, c, value); break;
      case 'abs': this.click(c.event, c.last ? c.last - value : value); if (!c.spring && !await this.until(there, 1000)) await this.walk(name, c, value); break;
      case 'walk': if (value < c.lowest) throw new Error('This position can only be set in the cockpit itself'); if (there()) return; if (c.guard) { this.click(c.guard, RIGHT); await this.rest(80); } await this.walk(name, c, value); break;
      case 'flaps': if (!FLAPS.includes(value)) throw new Error('Not a flap position'); this.aimed = value; this.aimedUntil = Date.now() + 45000; this.area(`CONTROL_STAND_FLAPS_LEVER_${value}`, LEFT); return this.take({ FLAPS: value });
      case 'speedbrake': { const b = BRAKES.find(([v]) => v === value); if (!b) throw new Error('Not a speed brake position'); return this.area(`CONTROL_STAND_SPEED_BRAKE_LEVER_${b[1]}`, LEFT); }
      case 'gear': if (value === 1) throw new Error('PMDG does not let other apps set the gear lever to OFF'); this.transmit(value ? 'GEAR_DOWN' : 'GEAR_UP', 0); break;
      case 'handle': { // in: pull it out. out: push it back.
        const [k] = FIRE[name];
        this.click(`FIRE_UNLOCK_SWITCH_${k}`, LEFT); await this.rest(150); return this.click(`FIRE_HANDLE_${k}_TOP`, LEFT);
      }
      case 'brake':
        this.click('CONTROL_STAND_PARK_BRAKE_LEVER', LEFT);
        if (!await this.until(there, 1200)) { this.transmit('PARKING_BRAKES', 0); if (!await this.until(there, 1200)) throw new Error('The parking brake did not move. Hold the toe brakes and try again'); }
        return;
      default: throw new Error(`Unknown kind ${c.how}`);
    }
    if (!c.spring && !await this.until(there, 1800)) { this.missed[name] = `asked for ${value}, is ${this.values[name]}`; throw new Error('The aircraft did not move it'); }
    delete this.missed[name];
  }

  async turn(name, by) {
    const k = KNOBS[name];
    by = Math.max(-20, Math.min(20, Math.round(by)));
    if (!by) return;
    if (k.event) { for (let i = Math.abs(by); i > 0; i--) { this.click(k.event, by > 0 ? RIGHT : LEFT); if (i > 1) await this.rest(35); } return; }
    if (k.blank && this.values[k.blank]) throw new Error('That window is blank. Press its button first');
    const from = Number(this.values[k.read]);
    if (!Number.isFinite(from)) throw new Error('No reading from the aircraft yet');
    const to = k.next(from, by), [event, value] = (k.stock || k.send)(to);
    if (k.stock) this.transmit(event, value); else this.area(event, value);
    this.take({ [k.read]: typeof this.values[k.read] === 'string' ? String(to) : to }); // so quick turns add up; the aircraft's own answer follows
  }

  // One thing at a time for each control.
  queue(name, job) { const run = (this.queues.get(name) || Promise.resolve()).catch(() => {}).then(job); this.queues.set(name, run); return run; }

  async act({ do: kind, name, value, by, a = 1, b = 0, right }) {
    if (!allowed().has(`${KIND[kind] || kind}:${name}`)) throw new Error(`Unknown 737 control ${name}`);
    if (!this.ready) throw new Error(this.loaded ? 'PMDG is not sharing its data yet' : 'The PMDG 737 is not loaded');
    if (kind === 'set' && !(Number.isInteger(value) && value >= 0 && value <= 400)) throw new Error('Not a usable value');
    return this.queue(name, async () => {
      if (kind === 'set') return this.set(name, value);
      if (kind === 'flip') return this.set(name, this.values[name] === a ? b : a);
      if (kind === 'step') return this.turn(name, Number(by) || 0);
      if (STOCK_PRESS[name]) { if (kind !== 'up') this.transmit(STOCK_PRESS[name], 0); return; }
      if (kind === 'down') { this.click(name, LEFT); return this.rest(120); }
      if (kind === 'up') return this.click(name, LEFT_UP);
      this.click(name, right ? RIGHT : LEFT); await this.rest(80); this.click(name, right ? RIGHT_UP : LEFT_UP);
    });
  }

  /* ---- PMDG's own switch for sharing its data ---- */

  sharing() { return this.folders().map((file) => ({ file, on: shares(read(file)) })); }
  // Turns it on in the options file of every PMDG 737 that is installed. The old file is kept beside it.
  share() {
    const files = this.sharing();
    if (!files.length) throw new Error('No PMDG 737 options file was found. Load the 737 once, close the sim and try again');
    for (const { file, on } of files) if (!on) { const old = read(file); fs.writeFileSync(`${file}.before-deck`, old); fs.writeFileSync(file, turnOn(old)); }
    return files.filter((f) => !f.on).length;
  }

  report() {
    return { title: this.title, file: this.file.replace(/^.*(?=SimObjects)/i, ''), listening: this.trying, loaded: this.loaded, ready: this.ready, model: this.values.AircraftModel, sharing: this.sharing().map((f) => [path.basename(path.dirname(path.dirname(f.file))), f.on]), rejected: this.rejected.slice(0, 40), missed: this.missed,
      values: Object.fromEntries(Object.entries(this.values).filter(([, v]) => v)), cdu: this.cdu?.rows.map((r) => r[0].trimEnd()) || null };
  }
}

/* ---- PMDG's options file ---- */

const read = (file) => { try { return fs.readFileSync(file, 'latin1'); } catch { return ''; } };
const LINES = ['EnableDataBroadcast', 'EnableCDUBroadcast.0', 'EnableCDUBroadcast.1'];
function section(text) { const lines = text.split(/\r?\n/), from = lines.findIndex((l) => /^\s*\[SDK\]\s*$/i.test(l)); let to = from < 0 ? -1 : lines.findIndex((l, i) => i > from && /^\s*\[/.test(l)); if (from >= 0 && to < 0) to = lines.length; return { lines, from, to }; }
const isLine = (key) => (l) => l.split('=')[0].trim().toLowerCase() === key.toLowerCase();
function shares(text) { const { lines, from, to } = section(text); return from >= 0 && LINES.every((k) => lines.slice(from, to).some((l) => isLine(k)(l) && l.split('=')[1]?.trim() === '1')); }
function turnOn(text) {
  const eol = /\r\n/.test(text) || !text ? '\r\n' : '\n', { lines, from, to } = section(text), want = LINES.map((k) => `${k}=1`);
  if (from < 0) { while (lines.length && !lines.at(-1).trim()) lines.pop(); return [...lines, ...(lines.length ? [''] : []), '[SDK]', ...want, ''].join(eol); }
  const body = lines.slice(from + 1, to).filter((l) => !LINES.some((k) => isLine(k)(l)));
  return [...lines.slice(0, from + 1), ...want, ...body, ...lines.slice(to)].join(eol);
}
function optionFolders() {
  const local = process.env.LOCALAPPDATA || '', roaming = process.env.APPDATA || '';
  if (!local || !roaming) return [];
  const roots = [[local, 'Packages', 'Microsoft.Limitless_8wekyb3d8bbwe', 'LocalState', 'WASM', 'MSFS2024'], [roaming, 'Microsoft Flight Simulator 2024', 'WASM', 'MSFS2024'], [local, 'Packages', 'Microsoft.FlightSimulator_8wekyb3d8bbwe', 'LocalState', 'packages'], [roaming, 'Microsoft Flight Simulator', 'Packages']].map((p) => path.join(...p));
  return roots.flatMap((root) => ['736', '737', '738', '739'].map((k) => path.join(root, `pmdg-aircraft-${k}`, 'work', '737_Options.ini'))).filter((f) => fs.existsSync(f));
}

// Only what a control on the pages can do is accepted.
const KIND = { flip: 'set', down: 'press', up: 'press' };
let list = null;
function allowed() { return list ??= require('../ui/b737').names().writes; }

module.exports = { Pmdg737, CONTROLS, KNOBS, STOCK_PRESS, STOCK, LAYOUT, events, cduScreen, turnOn, shares };
