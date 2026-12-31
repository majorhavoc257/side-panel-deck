const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { EventEmitter } = require('events');
const B737 = require('../src/ui/b737');
const { Pmdg737, CONTROLS, KNOBS, STOCK, STOCK_PRESS, LAYOUT, events, cduScreen, turnOn, shares } = require('../src/lib/pmdg737');
const sc = require('node-simconnect');

// A stand-in for the aircraft: it holds PMDG's data block and answers clicks the way the notes describe.
function aircraft(respond, start = {}) {
  const handle = new EventEmitter(), sent = [], names = new Map(), block = Buffer.alloc(LAYOUT.size), field = new Map(LAYOUT.fields.map((f) => [f.name, f]));
  let packet = 0;
  const put = (name, v) => { const { type, at, length } = field.get(name); if (type === 's') block.write(String(v).padEnd(length, '\0'), at, length, 'latin1'); else if (type === 'f') block.writeFloatLE(v, at); else if (type === 'H') block.writeUInt16LE(v, at); else if (type === 'h') block.writeInt16LE(v, at); else if (type === 'I') block.writeUInt32LE(v, at); else if (type === 'i') block.writeInt32LE(v, at); else block[at] = v; };
  const get = (name) => { const { type, at } = field.get(name); return type === 'f' ? block.readFloatLE(at) : type === 'H' ? block.readUInt16LE(at) : type === 'I' ? block.readUInt32LE(at) : block[at]; };
  const push = () => handle.emit('clientData', { requestID: 9000, data: { readBytes: () => Buffer.from(block) } });
  const byId = new Map([...events].map(([name, id]) => [id, name]));
  const did = (way, name, value) => { sent.push([way, name, value]); respond?.({ way, name, value, put, get }); setImmediate(push); };
  for (const m of ['addToDataDefinition', 'requestDataOnSimObject', 'mapClientDataNameToID', 'addToClientDataDefinition', 'subscribeToSystemEvent', 'requestSystemState']) handle[m] = () => ++packet;
  handle.requestClientData = (id, req) => { if (req === 9005 && start !== null) setImmediate(() => handle.emit('clientData', { requestID: 9005, data: { readBytes: () => Buffer.from(block) } })); return ++packet; };
  handle.setClientData = (_a, _b, _c, _d, _e, b) => { did('area', byId.get(b.readUInt32LE(0)), b.readUInt32LE(4)); return ++packet; };
  handle.mapClientEventToSimEvent = (id, name) => { names.set(id, name[0] === '#' ? byId.get(Number(name.slice(1))) : name); return ++packet; };
  handle.transmitClientEvent = (_o, id, value) => { did('click', names.get(id), value); return ++packet; };
  put('AircraftModel', 5);
  for (const [k, v] of Object.entries(start || {})) put(k, v);
  return { handle, sent, put, get, push, title: (t) => handle.emit('simObjectData', { requestID: 9010, data: { readString256: () => t } }), stock: (name, v) => handle.emit('simObjectData', { requestID: 9011 + STOCK.findIndex((s) => s[0] === name), data: { readFloat64: () => v } }) };
}
async function fly(respond, start) {
  const plane = aircraft(respond, start), link = new Pmdg737({ sc, pause: 0.02, folders: () => [] });
  link.attach(plane.handle); plane.title('PMDG 737-800 House');
  if (!link.ready && start !== null) await new Promise((r) => link.once('values', r));
  return { plane, link };
}
const LEFT = 0x20000000, RIGHT = 0x80000000;

test('every value and control on the 737 pages is one the aircraft has', () => {
  const { reads, writes } = B737.names(), have = new Set([...LAYOUT.fields.map((f) => f.name), ...STOCK.map((s) => s[0]), ...Object.keys(CONTROLS), 'PARKING_BRAKE']);
  assert.deepStrictEqual(reads.filter((r) => !have.has(r)), []);
  for (const w of writes) { const [kind, name] = w.split(':'); assert.ok(kind === 'set' ? CONTROLS[name] : kind === 'step' ? KNOBS[name] : STOCK_PRESS[name] || events.has(name), w); }
  for (const c of [...Object.values(CONTROLS), ...Object.values(KNOBS)]) if (c.event) assert.ok(events.has(c.event), c.event);
  assert.ok(writes.size > 300);
});

test('the 737 pages draw at any value, day and night, and nothing sits outside the screen', () => {
  for (const [sub] of B737.SUBS) for (const glow of [0, 0.5, 1]) for (const v of [-1, 0, 1, 2, 3, 77, 40000]) {
    const b = B737.board(sub, glow, { tabs: [{ id: 'a', name: 'Media', icon: '' }], version: '1', list: 1 });
    const S = Object.assign(() => v, { text: () => '<x>', ready: v > 0, test: v === 2, cdu: { on: true, rows: Array(14).fill(['<A&'.padEnd(24), 'w'.repeat(24), '2'.repeat(24)]) } });
    const all = b.still + b.live.map((f) => f(S)).join('');
    assert.ok(!/NaN|undefined|Infinity/.test(all), `${sub} at ${v}`);
    for (const h of b.hits) assert.ok(h.x >= -10 && h.x + h.w <= 732 && h.y >= -30 && h.y + h.h <= 1925 && h.w > 30 && h.h > 30, `${sub} ${h.do} ${h.name} ${h.x} ${h.y} ${h.w} ${h.h}`);
  }
});

test('the 737 is recognized by name, read, and let go', async () => {
  const { plane, link } = await fly(null, { MCP_Heading: 281, IRS_DisplayLeft: 'N47266', ELEC_BusPowered_3: 1, FUEL_annunENG_VALVE_CLOSED_0: 0, FUEL_annunENG_VALVE_CLOSED_1: 1, COMM_ReceiverSwitches_0: 0x21, FIRE_HandlePos_0: 1, FIRE_HandlePos_2: 2, MAIN_TEFlapsNeedle_0: 5 });
  assert.ok(link.loaded && link.ready);
  const v = link.values;
  assert.deepStrictEqual([v.MCP_Heading, v.IRS_DisplayLeft, v.ENG_StartLever_0, v.ENG_StartLever_1, v.REC_VHF1, v.REC_VHF2, v.REC_FLT, v.FIRE_1, v.FIRE_2, v.FLAPS], [281, 'N47266', 1, 0, 1, 0, 1, 0, 1, 5]);
  const levers = (a, b, power = 1) => { plane.put('FUEL_annunENG_VALVE_CLOSED_0', a); plane.put('FUEL_annunENG_VALVE_CLOSED_1', b); plane.put('ELEC_BusPowered_3', power); plane.push(); return [link.values.ENG_StartLever_0, link.values.ENG_StartLever_1]; };
  assert.deepStrictEqual([levers(2, 2), levers(1, 0), levers(0, 0, 0)], [[0, 1], [0, 1], [0, 1]]);
  plane.title('FenixA320 CFM'); assert.ok(!link.loaded && !link.ready && !Object.keys(link.values).length);
  link.detach();
  const other = await fly(null, null); assert.ok(other.link.loaded && !other.link.ready);
  await assert.rejects(other.link.act({ do: 'press', name: 'MCP_LNAV_SWITCH' }), /not sharing/); other.link.detach();
});

test('a PMDG whose title does not say PMDG is recognized by its file or its data, and other 737s are not', async () => {
  const later = () => new Promise((r) => setTimeout(r, 15)), start = () => { const plane = aircraft(null, {}), link = new Pmdg737({ sc, pause: 0.02, folders: () => [] }); link.attach(plane.handle); return { plane, link }; };
  const answer = (p, s) => p.handle.emit('systemState', { requestID: 9101, dataString: s }), event = (p, s) => p.handle.emit('eventFilename', { clientEventId: 9100, fileName: s });
  const PMDG = 'SimObjects\\Airplanes\\PMDG 737-800\\config\\aircraft.cfg', MAX = 'SimObjects\\Airplanes\\Other 737 MAX\\aircraft.cfg';
  const { plane, link } = start();
  plane.title('737-800 PAX SSW SC'); assert.ok(!link.loaded);
  answer(plane, PMDG); assert.ok(link.loaded); await later(); assert.ok(link.ready); assert.strictEqual(link.values.AircraftModel, 5);
  plane.title('737 MAX 8'); answer(plane, MAX); await later(); assert.ok(!link.loaded && !link.ready, 'what the PMDG left behind does not count');
  plane.title('737-800 BW'); event(plane, PMDG); await later(); assert.ok(link.ready, 'the event is enough too');
  plane.title('FenixA320 CFM'); assert.ok(!link.loaded && !link.trying); link.detach();
  const b = start(); // no file name at all: moving data settles it
  b.plane.title('737-800 PAX SSW SC'); await later(); assert.ok(!b.link.loaded && b.link.trying);
  b.plane.put('MCP_Heading', 90); b.plane.push(); await later(); assert.ok(b.link.loaded && b.link.ready); assert.strictEqual(b.link.values.MCP_Heading, 90);
  b.link.detach();
});

test('switches move the way PMDG wants it, and correct themselves', async () => {
  const { plane, link } = await fly(({ way, name, value, put, get }) => {
    if (way === 'area' && name === 'OH_FUEL_PUMP_1_AFT') put('FUEL_PumpAftSw_0', value);
    const step = value === LEFT ? 1 : value === RIGHT ? -1 : 0;
    if (way === 'click' && name === 'OH_BLEED_PACK_L_SWITCH') put('AIR_PackSwitch_0', Math.max(0, Math.min(2, get('AIR_PackSwitch_0') + step)));
    if (way === 'click' && name === 'OH_DOME_SWITCH') put('LTS_DomeWhiteSw', Math.max(0, Math.min(2, get('LTS_DomeWhiteSw') - step))); // turns the other way
    if (way === 'click' && name === 'OH_LIGHTS_POS_STROBE' && value < 3) put('LTS_PositionSw', 2 - value);
    if (way === 'area' && name === 'MCP_AT_ARM_SWITCH') put('MCP_ATArmSw', 1 - get('MCP_ATArmSw'));
  });
  const set = (name, value) => link.act({ do: 'set', name, value });
  await set('FUEL_PumpAftSw_0', 1); assert.strictEqual(plane.get('FUEL_PumpAftSw_0'), 1);
  await set('AIR_PackSwitch_0', 2); assert.strictEqual(plane.get('AIR_PackSwitch_0'), 2); await set('AIR_PackSwitch_0', 1); assert.strictEqual(plane.get('AIR_PackSwitch_0'), 1);
  await set('LTS_DomeWhiteSw', 2); assert.strictEqual(plane.get('LTS_DomeWhiteSw'), 2);
  await set('LTS_PositionSw', 2); assert.deepStrictEqual(plane.sent.at(-1), ['click', 'OH_LIGHTS_POS_STROBE', 0]);
  const n = plane.sent.length; await set('MCP_ATArmSw', 1); await set('MCP_ATArmSw', 1); assert.strictEqual(plane.sent.length, n + 1);
  await assert.rejects(set('ICE_WingAntiIceSw', 1), /did not move/); assert.ok(link.report().missed.ICE_WingAntiIceSw);
  await assert.rejects(set('XPDR_ModeSel', 0), /in the cockpit/); await assert.rejects(set('MAIN_GearLever', 1), /OFF/);
  await assert.rejects(link.act({ do: 'press', name: 'OH_NO_SUCH_BUTTON' }), /Unknown/); await assert.rejects(set('nope', 1), /Unknown/);
  link.detach();
});

test('knobs, buttons, flaps and radios', async () => {
  const { plane, link } = await fly(({ name, value, put }) => { if (name === 'MCP_HDG_SET') put('MCP_Heading', value); }, { MCP_Heading: 359, MCP_IASMach: 0.78, MCP_VertSpeed: 0, MCP_Altitude: 5000 });
  const last = () => plane.sent.at(-1), step = (name, by) => link.act({ do: 'step', name, by });
  await Promise.all([step('MCP_Heading', 1), step('MCP_Heading', 1)]); assert.strictEqual(plane.get('MCP_Heading'), 1);
  await step('MCP_IASMach', 1); assert.deepStrictEqual(last(), ['area', 'MCP_MACH_SET', 79]);
  await step('MCP_Altitude', -3); assert.deepStrictEqual(last(), ['area', 'MCP_ALT_SET', 4700]);
  await step('MCP_VertSpeed', -2); assert.deepStrictEqual(last(), ['area', 'MCP_VS_SET', 9900]);
  await step('BARO', 2); assert.deepStrictEqual(plane.sent.slice(-2), [['click', 'EFIS_CPT_BARO', RIGHT], ['click', 'EFIS_CPT_BARO', RIGHT]]);
  await link.act({ do: 'press', name: 'MCP_LNAV_SWITCH' }); assert.deepStrictEqual(plane.sent.slice(-2), [['click', 'MCP_LNAV_SWITCH', LEFT], ['click', 'MCP_LNAV_SWITCH', 0x20000]]);
  await link.act({ do: 'set', name: 'FLAPS', value: 15 }); assert.deepStrictEqual(last(), ['area', 'CONTROL_STAND_FLAPS_LEVER_15', LEFT]); assert.strictEqual(link.values.FLAPS, 15);
  for (const [name, from, by, to] of [['COM1_KHZ', 119.905, 1, 119910], ['COM1_KHZ', 119.915, 1, 119925], ['COM1_KHZ', 119.99, 1, 119000], ['COM1_KHZ', 119, -1, 119990], ['COM1_MHZ', 136.5, 1, 118500], ['COM1_MHZ', 118.025, -1, 136025], ['NAV1_KHZ', 110.95, 1, 110000], ['NAV1_MHZ', 117.3, 1, 108300]]) {
    plane.stock(name.replace(/_.*/, '_STBY'), from); await step(name, by); assert.strictEqual(last()[2], to * 1000, `${name} ${from}`);
  }
  await link.act({ do: 'press', name: 'COM1_SWAP' }); assert.strictEqual(last()[1], 'COM_STBY_RADIO_SWAP');
  link.detach();
});

test('the CDU screen comes out in rows', () => {
  const b = Buffer.alloc(1009, 32); for (let i = 0; i < 336; i++) { b[i * 3 + 1] = 0; b[i * 3 + 2] = 0; }
  const cell = (x, y, c, color, flags) => { const at = (x * 14 + y) * 3; b[at] = c; b[at + 1] = color; b[at + 2] = flags; };
  cell(0, 13, 65, 3, 1); cell(1, 13, 0xea, 0, 0); b[1008] = 1;
  const s = cduScreen(b); assert.strictEqual(s.rows[13][0].slice(0, 3), 'A☐ '); assert.strictEqual(s.rows[13][1][0] + s.rows[13][2][0], 'm1');
  b[1008] = 0; assert.deepStrictEqual(cduScreen(b), { on: false, rows: [] });
});

test('data sharing is added to the options file without touching the rest, with a copy kept', () => {
  assert.ok(!shares('')); assert.ok(shares(turnOn('')));
  const old = '[Display]\r\nA=1\r\n\r\n[SDK]\r\nEnableDataBroadcast=0\r\nOther=2\r\n[Next]\r\nB=2\r\n', now = turnOn(old);
  assert.strictEqual(now, '[Display]\r\nA=1\r\n\r\n[SDK]\r\nEnableDataBroadcast=1\r\nEnableCDUBroadcast.0=1\r\nEnableCDUBroadcast.1=1\r\nOther=2\r\n[Next]\r\nB=2\r\n');
  assert.ok(shares(now)); assert.strictEqual(turnOn(now), now); assert.ok(shares(turnOn('[A]\nx=1\n')));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b737-')), file = path.join(dir, '737_Options.ini'); fs.writeFileSync(file, old);
  const link = new Pmdg737({ sc, folders: () => [file] });
  assert.strictEqual(link.share(), 1); assert.ok(link.sharing()[0].on); assert.strictEqual(fs.readFileSync(`${file}.before-deck`, 'latin1'), old); assert.strictEqual(link.share(), 0);
  assert.throws(() => new Pmdg737({ sc, folders: () => [] }).share(), /No PMDG/);
});

test('the 737 checklists tick themselves from the aircraft', () => {
  const S = B737.reader({ ready: true, values: { FLAPS: 5, MAIN_annunLE_FLAPS_EXT: 1, XPDR_ModeSel: 4 } }, false, null, new Set(['3:1']));
  const at = B737.CHECKLISTS.findIndex(([n]) => n === 'Before takeoff'); assert.strictEqual(at, 3);
  assert.deepStrictEqual(B737.checked(3, S).slice(0, 4), ['auto', 'hand', 'auto', '']);
});

test('every 737 board has a gap to split it at, and no control hides another', () => {
  for (const [sub] of B737.SUBS) {
    const { hits } = B737.board(sub, 0, { tabs: [], version: '1', list: 0 });
    assert.ok(Array.from({ length: 201 }, (_, i) => 850 + i).some((y) => !hits.some((h) => h.y < y && h.y + h.h > y)), `${sub} has no gap between 850 and 1050`);
    hits.forEach((h, i) => {
      let free = 0;
      for (let a = 0.5; a < 12; a++) for (let b = 0.5; b < 12; b++) { const x = h.x + (h.w * a) / 12, y = h.y + (h.h * b) / 12; if (!hits.slice(i + 1).some((o) => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h)) free++; }
      assert.ok(free > 72, `${sub}: ${h.name || h.do} is ${Math.round((1 - free / 144) * 100)}% covered`);
    });
  }
});

test('in a normal flight every cover is shut and the gauges read in their own units', () => {
  const flight = { ELEC_BatSelector: 1, ELEC_IDGDisconnectSw_0: 1, ELEC_IDGDisconnectSw_1: 1, ELEC_StandbyPowerSelector: 2, ELEC_BusTransSw_AUTO: 1, FCTL_FltControl_Sw_0: 2, FCTL_FltControl_Sw_1: 2, FCTL_Spoiler_Sw_0: 1, FCTL_Spoiler_Sw_1: 1, OXY_SwNormal: 1, LTS_EmerExitSelector: 1, MAIN_NoseWheelSteeringSwNORM: 1, TRIM_StabTrimMainElecSw_NORMAL: 1, TRIM_StabTrimAutoPilotSw_NORMAL: 1, AIR_CabinAltNeedle: 434, AIR_CabinVSNeedle: -17, AIR_TemperatureNeedle: 86 };
  const draw = (values) => ['o1', 'o2', 'o3', 'fwd', 'ped'].map((sub) => B737.board(sub, 0, { tabs: [], version: '1' }).live.map((f) => f(Object.assign((n) => values[n] ?? 0, { text: () => '', ready: true, test: false, cdu: null }))).join(''));
  const covers = (s) => (s.match(/class="open"/g) || []).length;
  assert.strictEqual(covers(draw(flight).join('')), 0);
  assert.strictEqual(covers(draw({ ...flight, ELEC_BatSelector: 0, GPWS_FlapInhibitSw_NORM: 1 }).join('')), 2);
  const angle = (values, at) => Number(draw(values)[1].match(new RegExp(`data-at="${at} ([-0-9.]+)"`))[1]);
  assert.ok(angle(flight, '138 129') !== undefined);
  assert.ok(Math.abs(angle(flight, '84 88') - (-135 + 252 * 0.3)) < 1, '86 °F is 30 °C');
  assert.ok(Math.abs(angle(flight, '140 322') - 270) < 14, 'a cabin that hardly sinks sits by 0');
});
