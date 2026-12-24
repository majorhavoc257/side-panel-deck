// Thin layer over the Windows API: sending keys, system volume, microphone mute, running programs.
const { INPUT_SIZE, downEvents, upEvents, textEvents } = require('./keys');

const windows = process.platform === 'win32';
let api = null;

function load() {
  if (api || !windows) return api;
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const kernel32 = koffi.load('kernel32.dll');
  const ole32 = koffi.load('ole32.dll');
  const method = (name, ret, args) => koffi.proto(`${ret} __stdcall ${name}(${['void *self', ...args].join(', ')})`);
  api = {
    koffi,
    SendInput: user32.func('uint32_t __stdcall SendInput(uint32_t n, void *inputs, int size)'),
    PostMessage: user32.func('int __stdcall PostMessageW(intptr_t hwnd, uint32_t msg, uintptr_t w, intptr_t l)'),
    Snapshot: kernel32.func('intptr_t __stdcall CreateToolhelp32Snapshot(uint32_t flags, uint32_t pid)'),
    First: kernel32.func('int __stdcall Process32FirstW(intptr_t snap, void *entry)'),
    Next: kernel32.func('int __stdcall Process32NextW(intptr_t snap, void *entry)'),
    CloseHandle: kernel32.func('int __stdcall CloseHandle(intptr_t h)'),
    CoInitializeEx: ole32.func('int32_t __stdcall CoInitializeEx(void *r, uint32_t mode)'),
    CoCreateInstance: ole32.func('int32_t __stdcall CoCreateInstance(void *clsid, void *outer, uint32_t ctx, void *iid, _Out_ void **out)'),
    methods: {
      Release: method('Release', 'uint32_t', []),
      GetDefaultEndpoint: method('GetDefaultEndpoint', 'int32_t', ['int flow', 'int role', '_Out_ void **out']),
      Activate: method('Activate', 'int32_t', ['void *iid', 'uint32_t ctx', 'void *params', '_Out_ void **out']),
      SetScalar: method('SetScalar', 'int32_t', ['float level', 'void *ctx']),
      GetScalar: method('GetScalar', 'int32_t', ['_Out_ float *level']),
      SetMute: method('SetMute', 'int32_t', ['int mute', 'void *ctx']),
      GetMute: method('GetMute', 'int32_t', ['_Out_ int *mute']),
    },
  };
  api.CoInitializeEx(null, 2);
  return api;
}

function send(events) {
  if (!events.length) return;
  if (!windows) { console.log(`[keys] ${events.length} events (not sent: not Windows)`); return; }
  const sent = load().SendInput(events.length, Buffer.concat(events), INPUT_SIZE);
  if (sent !== events.length) throw new Error('Windows blocked the key press. The app in front may be running as administrator.');
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const press = (codes) => send(downEvents(codes));
const release = (codes) => send(upEvents(codes));
async function tap(codes) {
  press(codes);
  await pause(35); // games poll the keyboard, so an instant down and up can be missed
  release(codes);
}
const type = (text) => send(textEvents(text));

/* ---- Audio endpoints (Core Audio, called through COM vtables) ---- */

function guid(s) {
  const h = s.replace(/-/g, '');
  const b = Buffer.from(h, 'hex');
  b.subarray(0, 4).reverse(); b.subarray(4, 6).reverse(); b.subarray(6, 8).reverse();
  return b;
}
const CLSID_ENUMERATOR = guid('BCDE0395-E52F-467C-8E3D-C4579291692E');
const IID_ENUMERATOR = guid('A95664D2-9614-4F35-A746-DE8DB63617E6');
const IID_VOLUME = guid('5CDF2C82-841E-4546-9722-0CF74078229A');

function comCall(self, slot, name, ...args) {
  const { koffi, methods } = load();
  const vtable = koffi.decode(self, 'void *');
  const address = koffi.decode(vtable, slot * 8, 'void *');
  return koffi.call(address, methods[name], self, ...args);
}

// Opens the default device each time so a switch to headphones is followed.
function withEndpoint(flow, use) {
  const a = load();
  const open = [];
  const check = (hr, what) => { if (hr < 0) throw new Error(`${what} failed (0x${(hr >>> 0).toString(16)})`); };
  try {
    const out = [null];
    check(a.CoCreateInstance(CLSID_ENUMERATOR, null, 23, IID_ENUMERATOR, out), 'Audio device list');
    const enumerator = out[0]; open.push(enumerator);
    check(comCall(enumerator, 4, 'GetDefaultEndpoint', flow, 1, out), 'Default audio device');
    const device = out[0]; open.push(device);
    check(comCall(device, 3, 'Activate', IID_VOLUME, 23, null, out), 'Volume control');
    const volume = out[0]; open.push(volume);
    return use(volume);
  } finally {
    for (const p of open.reverse()) comCall(p, 2, 'Release');
  }
}
const OUTPUT = 0, INPUT = 1;
function readEndpoint(flow) {
  return withEndpoint(flow, (v) => {
    const level = [0], mute = [0];
    comCall(v, 9, 'GetScalar', level);
    comCall(v, 15, 'GetMute', mute);
    return { level: Math.round(level[0] * 100), muted: !!mute[0] };
  });
}
const setLevel = (flow, pct) => withEndpoint(flow, (v) => comCall(v, 7, 'SetScalar', Math.min(100, Math.max(0, pct)) / 100, null));
const setMute = (flow, on) => withEndpoint(flow, (v) => comCall(v, 14, 'SetMute', on ? 1 : 0, null));

/* ---- Programs currently running ---- */

function runningPrograms() {
  if (!windows) return new Set();
  const a = load();
  const names = new Set();
  const snap = a.Snapshot(2, 0);
  const entry = Buffer.alloc(568); // PROCESSENTRY32W
  entry.writeUInt32LE(568, 0);
  for (let ok = a.First(snap, entry); ok; ok = a.Next(snap, entry)) {
    names.add(entry.toString('utf16le', 44, 564).split('\0')[0].toLowerCase());
  }
  a.CloseHandle(snap);
  return names;
}

// Switches the screens off until the mouse or keyboard is used.
function screensOff() {
  if (!windows) throw new Error('This only works on Windows');
  load().PostMessage(0xffff, 0x112, 0xf170, 2); // to every window: WM_SYSCOMMAND, SC_MONITORPOWER, off
}

module.exports = { windows, screensOff, press, release, tap, type, pause, OUTPUT, INPUT, readEndpoint, setLevel, setMute, runningPrograms };
