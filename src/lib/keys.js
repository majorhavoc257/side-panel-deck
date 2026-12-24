// Physical key name (KeyboardEvent.code) -> PC scan code. 0xE0xx marks extended keys.
const SCAN = { Escape: 0x01, Minus: 0x0c, Equal: 0x0d, Backspace: 0x0e, Tab: 0x0f, BracketLeft: 0x1a, BracketRight: 0x1b,
  Enter: 0x1c, ControlLeft: 0x1d, Semicolon: 0x27, Quote: 0x28, Backquote: 0x29, ShiftLeft: 0x2a, Backslash: 0x2b,
  Comma: 0x33, Period: 0x34, Slash: 0x35, ShiftRight: 0x36, NumpadMultiply: 0x37, AltLeft: 0x38, Space: 0x39, CapsLock: 0x3a,
  NumLock: 0x45, ScrollLock: 0x46, Numpad7: 0x47, Numpad8: 0x48, Numpad9: 0x49, NumpadSubtract: 0x4a, Numpad4: 0x4b,
  Numpad5: 0x4c, Numpad6: 0x4d, NumpadAdd: 0x4e, Numpad1: 0x4f, Numpad2: 0x50, Numpad3: 0x51, Numpad0: 0x52,
  NumpadDecimal: 0x53, IntlBackslash: 0x56, F11: 0x57, F12: 0x58, F24: 0x76,
  NumpadEnter: 0xe01c, ControlRight: 0xe01d, NumpadDivide: 0xe035, PrintScreen: 0xe037, AltRight: 0xe038, Home: 0xe047,
  ArrowUp: 0xe048, PageUp: 0xe049, ArrowLeft: 0xe04b, ArrowRight: 0xe04d, End: 0xe04f, ArrowDown: 0xe050, PageDown: 0xe051,
  Insert: 0xe052, Delete: 0xe053, MetaLeft: 0xe05b, MetaRight: 0xe05c, ContextMenu: 0xe05d };
[...'1234567890'].forEach((c, i) => { SCAN['Digit' + c] = 0x02 + i; });
[...'QWERTYUIOP'].forEach((c, i) => { SCAN['Key' + c] = 0x10 + i; });
[...'ASDFGHJKL'].forEach((c, i) => { SCAN['Key' + c] = 0x1e + i; });
[...'ZXCVBNM'].forEach((c, i) => { SCAN['Key' + c] = 0x2c + i; });
for (let n = 1; n <= 10; n++) SCAN['F' + n] = 0x3a + n;
for (let n = 13; n <= 23; n++) SCAN['F' + n] = 0x64 + n - 13;

// Keys that only make sense as virtual keys.
const VK = { Pause: 0x13, MediaMute: 0xad, VolumeDown: 0xae, VolumeUp: 0xaf, MediaNext: 0xb0, MediaPrev: 0xb1, MediaStop: 0xb2, MediaPlay: 0xb3 };
const MODIFIERS = ['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'];

const KEYUP = 0x2, EXTENDED = 0x1, UNICODE = 0x4, SCANCODE = 0x8;
const INPUT_SIZE = 40; // sizeof(INPUT) on 64-bit Windows

function record({ vk = 0, scan = 0, flags = 0 }) {
  const b = Buffer.alloc(INPUT_SIZE);
  b.writeUInt32LE(1, 0); // INPUT_KEYBOARD
  b.writeUInt16LE(vk, 8);
  b.writeUInt16LE(scan, 10);
  b.writeUInt32LE(flags, 12);
  return b;
}

function keyEvent(code, up) {
  const release = up ? KEYUP : 0;
  if (VK[code]) return record({ vk: VK[code], flags: EXTENDED | release });
  const scan = SCAN[code];
  if (!scan) throw new Error(`Unknown key: ${code}`);
  return record({ scan: scan & 0xff, flags: SCANCODE | (scan > 0xff ? EXTENDED : 0) | release });
}

// Modifiers go down first so "KeyC, ControlLeft" still means Ctrl+C.
const ordered = (codes) => [...codes].sort((a, b) => MODIFIERS.includes(b) - MODIFIERS.includes(a));
const downEvents = (codes) => ordered(codes).map((c) => keyEvent(c, false));
const upEvents = (codes) => ordered(codes).reverse().map((c) => keyEvent(c, true));

function textEvents(text) {
  const out = [];
  for (const unit of text.replace(/\r\n?/g, '\n').split('')) {
    if (unit === '\n') { out.push(keyEvent('Enter', false), keyEvent('Enter', true)); continue; }
    const scan = unit.charCodeAt(0);
    out.push(record({ scan, flags: UNICODE }), record({ scan, flags: UNICODE | KEYUP }));
  }
  return out;
}

module.exports = { SCAN, VK, INPUT_SIZE, keyEvent, downEvents, upEvents, textEvents };
