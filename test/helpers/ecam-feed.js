// A stand-in for the Fenix display feed: builds its messages and serves them over HTTP/2.
const http2 = require('http2');

const varint = (n) => { let v = BigInt.asUintN(64, BigInt(n)); const out = []; do { out.push(Number(v & 127n) | (v > 127n ? 128 : 0)); v >>= 7n; } while (v); return Buffer.from(out); };
const tag = (n, type) => varint((n << 3) | type);
const D = (v) => ({ double: v }); // a decimal number; plain numbers and booleans are whole
// { field: value }: text, nested message, D(number), whole number, or a list of any of these.
function encode(fields) {
  const out = [];
  for (const [key, value] of Object.entries(fields)) for (const v of Array.isArray(value) ? value : [value]) {
    const n = Number(key);
    if (typeof v === 'number' || typeof v === 'boolean') out.push(tag(n, 0), varint(Number(v)));
    else if (v && 'double' in Object(v)) { const b = Buffer.alloc(8); b.writeDoubleLE(v.double); out.push(tag(n, 1), b); }
    else { const b = typeof v === 'string' ? Buffer.from(v) : encode(v); out.push(tag(n, 2), varint(b.length), b); }
  }
  return Buffer.concat(out);
}
const texts = (...rows) => rows.map((s) => ({ 1: s }));
const list = (...v) => Object.fromEntries(v.map((x, i) => [i + 1, x]));
const doubles = (...v) => list(...v.map(D));

const engine = (o) => ({ 1: doubles(890, 950), 2: D(o.n1), 3: D(o.n2), 4: D(o.ff), 5: D(1.009), 6: D(o.egt), 9: D(32), 11: D(0.4), 12: D(0.3), 17: true, 23: D(17.4), 24: D(o.oil ?? 58), 25: D(84), ...o.more });
// A parked A320 with both engines at idle. `page` picks the lower screen.
function flight(page, more = {}) {
  const gen = (on) => ({ 1: D(24), 2: D(115), 3: D(400), 4: on, 5: D(88) });
  return { 10: page, 12: { 1: [true, true, true, true, true, true], 2: [0, 2, 3, 1, 4, 5] },
    16: list(false, true), 17: list(true, true, true, true, true, true, true, false), 18: gen(true), 19: gen(false), 20: doubles(28, 62), 21: doubles(28, 48), 22: doubles(0, 0), 23: doubles(0, 0), 25: doubles(28, 4), 26: doubles(28, 0),
    24: { 1: D(12), 2: D(115), 3: D(400), 4: D(100), 5: D(395), 8: true, 10: true, 12: true },
    129: { 1: engine({ n1: 21.567, n2: 58.1, ff: 340, egt: 412 }), 2: engine({ n1: NaN, n2: 57.8, ff: 335, egt: 905, oil: 11 }), 6: true, 8: texts('cTOGA', 'g95.4c%') }, 132: 1,
    133: { 1: { 1: D(2998), 2: D(13.2) }, 2: { 1: D(3010), 2: D(5.8) }, 3: { 1: D(620), 2: D(11.9), 6: true }, 4: true, 5: true, 6: true, 8: { 1: true, 2: true }, 10: true, 11: true },
    134: { 2: { 1: true }, 3: { 1: true, 3: true }, 4: {}, 5: {}, 6: { 1: true }, 7: { 1: true }, 11: { 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 2 }, 12: doubles(690, 2410, 0, 2420, 700, 6220), 13: doubles(120, 118, 238), 14: doubles(14, 16, 16, 15) },
    137: { 5: true, 7: true, 9: true, 16: true, 19: true }, 138: doubles(95, 140, 320, 110), 139: doubles(180, 181, 200, 201, 199, 200), 140: { 3: true }, 141: { 1: true }, 143: { 1: {}, 2: {}, 3: doubles(1, 0) }, 144: doubles(1, 2, 0),
    145: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, { 1: D([-6, 20, 20, 20, 20, 0, 4, 20, 20, 20, 0, 0, -9, -9, -1.8, 5][i]), ...(i === 5 ? { 2: true } : {}) }])), 146: { 2: D(0.3) }, 147: { 3: true }, 148: list(true, true, true, false, true),
    151: { 1: { 2: 1, 4: 1, 5: 1, 6: 1, 7: 1, 11: 1 }, 2: doubles(38, 37, 0), 3: doubles(182, 260), 4: { 1: true, 12: true }, 5: { 3: D(120), 4: D(14) }, 6: { 3: D(130), 4: D(16) }, 7: { ...doubles(22, 23, 24, 18, 20, 30, 0.4, 0.5, 0.7), 11: D(18), 12: D(19) }, 8: { 6: true }, 9: { 14: true, 10: true }, 10: { 1: D(5.8), 2: D(-350), 3: D(4200), 6: D(0.24), 7: D(550), 9: 1 } },
    152: 'c1+F', 153: 'wFOB:   g6220 cs KG', 154: true, 173: texts('uaNAVu aGPWS TERR DET FAULT', 'c -GPWS TERR..........OFF', 'guT.Ou AUTO BRKc.....MAX', 'g    SIGNS ON'), 174: texts('ruLAND ASAPu', 'gPARK BRK', 'mT.O INHIBIT', 'uaENG 1u afSHUT DOWNf'),
    175: texts('cAPPR SPD.........VREF+10', 'gCAT 3 SINGLE ONLY'), 176: texts('wINOP SYS', 'aGPWS TERR'), 178: texts('g+15', 'g+12', '', '', 'g15', 'g06', 'g63400', '', ''), 179: { ...list(true, true, false, true, false, true, true, true, true, true, true, false, true, true, true), 16: true, 20: true, 21: true, 27: true }, 180: { 2: true, 5: D(1810) }, ...more };
}
const push = (fields) => { const m = encode({ 1: fields }); const head = Buffer.alloc(5); head.writeUInt32BE(m.length, 1); return Buffer.concat([head, m]); };

function serve(port, onCall) {
  const server = http2.createServer(), sessions = new Set();
  server.on('session', (s) => { sessions.add(s); s.on('close', () => sessions.delete(s)); });
  server.on('stream', (stream, headers) => { stream.on('error', () => {}); onCall(stream, headers); });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r({ port: server.address().port, sessions, close: () => { sessions.forEach((s) => s.destroy()); server.close(); } })));
}
module.exports = { encode, flight, push, serve, texts, D };
