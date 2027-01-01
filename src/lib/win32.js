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
    NextWindow: user32.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, void *cls, void *title)'),
    WindowProcess: user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hwnd, void *pid)'),
    WindowText: user32.func('int __stdcall GetWindowTextW(intptr_t hwnd, void *text, int size)'),
    WindowInside: user32.func('int __stdcall GetClientRect(intptr_t hwnd, void *rect)'),
    WindowRect: user32.func('int __stdcall GetWindowRect(intptr_t hwnd, void *rect)'),
    WindowVisible: user32.func('int __stdcall IsWindowVisible(intptr_t hwnd)'),
    WindowMinimized: user32.func('int __stdcall IsIconic(intptr_t hwnd)'),
    LastInput: user32.func('int __stdcall GetLastInputInfo(void *info)'),
    Front: user32.func('intptr_t __stdcall GetForegroundWindow()'),
    SetFront: user32.func('int __stdcall SetForegroundWindow(intptr_t hwnd)'),
    WindowClass: user32.func('int __stdcall GetClassNameW(intptr_t hwnd, void *text, int size)'),
    WindowMonitor: user32.func('intptr_t __stdcall MonitorFromWindow(intptr_t hwnd, uint32_t flags)'),
    MonitorInfo: user32.func('int __stdcall GetMonitorInfoW(intptr_t monitor, void *info)'),
    PowerInfo: koffi.load('powrprof.dll').func('int32_t __stdcall CallNtPowerInformation(int level, void *input, uint32_t inputSize, void *output, uint32_t outputSize)'),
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

// Goes through every running program: its number and the name of its file.
function eachProgram(use) {
  const a = load();
  const snap = a.Snapshot(2, 0);
  const entry = Buffer.alloc(568); // PROCESSENTRY32W
  entry.writeUInt32LE(568, 0);
  for (let ok = a.First(snap, entry); ok; ok = a.Next(snap, entry)) use(entry.readUInt32LE(8), entry.toString('utf16le', 44, 564).split('\0')[0].toLowerCase());
  a.CloseHandle(snap);
}
function runningPrograms() {
  const names = new Set();
  if (windows) eachProgram((_pid, name) => names.add(name));
  return names;
}
// The windows a program has on screen, in screen pixels. Minimized ones are left out, because nothing is drawn in them.
function windowsOf(exe) {
  if (!windows) return [];
  const a = load(), pids = new Set(), out = [];
  eachProgram((pid, name) => { if (exe.test(name)) pids.add(pid); });
  if (!pids.size) return out;
  const id = Buffer.alloc(4), text = Buffer.alloc(512), box = Buffer.alloc(16), inside = Buffer.alloc(16);
  for (let hwnd = a.NextWindow(0, 0, null, null), n = 0; hwnd && n < 5000; hwnd = a.NextWindow(0, hwnd, null, null), n++) {
    a.WindowProcess(hwnd, id);
    if (!pids.has(id.readUInt32LE(0)) || !a.WindowVisible(hwnd) || a.WindowMinimized(hwnd) || !a.WindowRect(hwnd, box)) continue;
    const [x, y, right, bottom] = [0, 4, 8, 12].map((i) => box.readInt32LE(i));
    out.push({ hwnd: String(hwnd), title: text.toString('utf16le', 0, 2 * a.WindowText(hwnd, text, 256)), x, y, w: right - x, h: bottom - y, inside: a.WindowInside(hwnd, inside) ? [inside.readInt32LE(8), inside.readInt32LE(12)] : null });
  }
  return out;
}

/* ---- Is somebody there, and is the screen in use? ---- */

// Changes with every key, click, touch and mouse movement.
function lastInput() { if (!windows) return 0; const b = Buffer.alloc(8); b.writeUInt32LE(8, 0); load().LastInput(b); return b.readUInt32LE(4); }
// A program asked Windows to keep the screen on, as video players and video calls do. Windows' own screensaver goes by this too.
function screenNeeded() { if (!windows) return false; const b = Buffer.alloc(4); return load().PowerInfo(16, null, 0, b, 4) === 0 && (b.readUInt32LE(0) & 2) !== 0; }
const front = () => (windows ? load().Front() : 0);
const bringBack = (hwnd) => { if (windows && hwnd) load().SetFront(hwnd); };
// The program in front covers its whole screen, taskbar included.
function fullScreen(hwnd = front()) {
  if (!windows || !hwnd) return false;
  const a = load(), name = Buffer.alloc(256), box = Buffer.alloc(16), info = Buffer.alloc(40); info.writeUInt32LE(40, 0);
  if (/^(Progman|WorkerW)$/.test(name.toString('utf16le', 0, 2 * a.WindowClass(hwnd, name, 128)))) return false; // the desktop itself
  if (!a.WindowRect(hwnd, box) || !a.MonitorInfo(a.WindowMonitor(hwnd, 2), info)) return false;
  const at = (b, i) => b.readInt32LE(i), [l, t, r, d] = [4, 8, 12, 16].map((i) => at(info, i));
  return at(box, 0) <= l && at(box, 4) <= t && at(box, 8) >= r && at(box, 12) >= d;
}

// Switches the screens off until the mouse or keyboard is used.
function screensOff() {
  if (!windows) throw new Error('This only works on Windows');
  load().PostMessage(0xffff, 0x112, 0xf170, 2); // to every window: WM_SYSCOMMAND, SC_MONITORPOWER, off
}

module.exports = { windows, screensOff, press, release, tap, type, pause, OUTPUT, INPUT, readEndpoint, setLevel, setMute, runningPrograms, windowsOf, lastInput, screenNeeded, fullScreen, front, bringBack };
