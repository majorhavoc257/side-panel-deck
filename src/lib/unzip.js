// Reads a zip file: enough for plugin files, and careful with ones made to do harm.
const zlib = require('zlib');
const path = require('path');
const { promisify } = require('util');
const inflate = promisify(zlib.inflateRaw);

const MOST_FILES = 20000, MOST_BYTES = 800e6;

// A name that stays inside the folder it is unpacked into, or null.
function safeName(name) {
  const parts = name.replaceAll('\\', '/').split('/').filter((p) => p && p !== '.');
  if (/^([/\\]|[a-z]:)/i.test(name) || !parts.length || parts.some((p) => p === '..' || /[<>:"|?*\0-\x1f]/.test(p))) return null;
  return parts.join(path.sep);
}

// Gives [{ name, data }] for every file in the zip.
async function unzip(buffer) {
  let end = buffer.length - 22;
  const stop = Math.max(0, end - 65535);
  while (end >= stop && buffer.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < stop || buffer.length < 22) throw new Error('This file is damaged or is not a plugin file.');
  const files = [], big = (o) => Number(buffer.readBigUInt64LE(o));
  let count = buffer.readUInt16LE(end + 10), at = buffer.readUInt32LE(end + 16), total = 0;
  if (end >= 20 && buffer.readUInt32LE(end - 20) === 0x07064b50) { // the newer kind of ending, which Elgato's own tool writes
    const far = big(end - 12);
    if (far + 56 > buffer.length || buffer.readUInt32LE(far) !== 0x06064b50) throw new Error('This plugin file is damaged.');
    count = big(far + 32); at = big(far + 48);
  }
  if (count > MOST_FILES) throw new Error('This plugin file is too big.');
  for (let i = 0; i < count; i++) {
    if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== 0x02014b50) throw new Error('This plugin file is damaged.');
    const flags = buffer.readUInt16LE(at + 8), method = buffer.readUInt16LE(at + 10);
    let packed = buffer.readUInt32LE(at + 20), size = buffer.readUInt32LE(at + 24);
    const n = buffer.readUInt16LE(at + 28), extra = buffer.readUInt16LE(at + 30), note = buffer.readUInt16LE(at + 32), mode = buffer.readUInt32LE(at + 38) >>> 16, name = buffer.toString('utf8', at + 46, at + 46 + n);
    let head = buffer.readUInt32LE(at + 42);
    for (let x = at + 46 + n, last = x + extra; x + 4 <= last; x += 4 + buffer.readUInt16LE(x + 2)) { // sizes that did not fit in their usual place
      if (buffer.readUInt16LE(x) !== 1) continue;
      let y = x + 4;
      if (size === 0xffffffff) { size = big(y); y += 8; }
      if (packed === 0xffffffff) { packed = big(y); y += 8; }
      if (head === 0xffffffff) head = big(y);
    }
    at += 46 + n + extra + note;
    if (/[/\\]$/.test(name)) continue;
    const safe = safeName(name);
    if (!safe || (mode & 0xf000) === 0xa000) throw new Error('This plugin file tries to write outside its own folder, so it was not opened.');
    if (flags & 1) throw new Error('This plugin file has a password.');
    if ((total += size) > MOST_BYTES) throw new Error('This plugin file is too big.');
    const from = head + 30 + buffer.readUInt16LE(head + 26) + buffer.readUInt16LE(head + 28), raw = buffer.subarray(from, from + packed);
    if (method !== 0 && method !== 8) throw new Error('This plugin file is packed in a way the deck cannot read.');
    const data = method === 0 ? raw : size ? await inflate(raw, { maxOutputLength: size }) : Buffer.alloc(0);
    if (data.length !== size) throw new Error('This plugin file is damaged.');
    files.push({ name: safe, data });
  }
  return files;
}
module.exports = { unzip, safeName };
