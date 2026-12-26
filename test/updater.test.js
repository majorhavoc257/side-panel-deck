const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { Updater } = require('../src/lib/updater');
const { newer } = require('../src/lib/versions');

const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
function release({ version = '2.0.0', inside = version, electron = '45', damage = false } = {}) {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-src-'));
  fs.mkdirSync(path.join(src, 'src'));
  fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({ version: inside }));
  fs.writeFileSync(path.join(src, 'src/main.js'), '');
  execFileSync(tar, ['-czf', 'app.tgz', 'package.json', 'src'], { cwd: src });
  const data = fs.readFileSync(path.join(src, 'app.tgz'));
  const sha256 = crypto.createHash('sha256').update(data).digest('hex');
  if (damage) data[30] ^= 1;
  const files = { 'u/update.json': JSON.stringify({ version, electron, file: 'app.tgz', sha256 }), 'u/app.tgz': data };
  return async (url) => {
    if (url.endsWith('/releases/latest')) return new Response(JSON.stringify({ tag_name: `v${version}`, assets: ['update.json', 'app.tgz'].map((name) => ({ name, size: 100, browser_download_url: `u/${name}` })) }));
    return files[url] ? new Response(files[url]) : new Response('', { status: 404 });
  };
}
const make = (fetch, version = '1.0.0') => new Updater({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'deck-')), version, electron: '45', fetch });

test('versions compare as numbers', () => {
  assert.ok(newer('1.10.0', '1.9.9')); assert.ok(!newer('1.2.0', '1.2.0')); assert.ok(!newer('1.1.9', '1.2.0'));
});
test('a new release is downloaded, checked and made ready', async () => {
  const u = make(release());
  assert.strictEqual((await u.check('a/b')).status, 'ready');
  assert.ok(fs.existsSync(path.join(u.dir, '2.0.0/src/main.js')));
  assert.deepStrictEqual(fs.readdirSync(u.dir).sort(), ['2.0.0', 'state.json']);
  const after = make(null, '2.0.0'); after.dir = u.dir; after.stateFile = u.stateFile; after.confirm();
  assert.strictEqual(after.saved().good, true);
});
test('damaged, mismatched, old, skipped and Electron-changing releases are not installed', async () => {
  for (const [opts, status, version] of [[{ damage: true }, 'error'], [{ inside: '9.9.9' }, 'error'], [{}, 'current', '2.0.0'], [{ electron: '46' }, 'manual']]) {
    const u = make(release(opts), version);
    assert.strictEqual((await u.check('a/b')).status, status);
    assert.deepStrictEqual(u.saved(), {});
  }
  const u = make(release()); fs.mkdirSync(u.dir, { recursive: true }); fs.writeFileSync(u.stateFile, '{"bad":["2.0.0"]}');
  assert.strictEqual((await u.check('a/b')).status, 'error');
  assert.strictEqual((await make(release()).check('../evil')).status, 'off');
});
test('a waiting update gives way to a newer one, and stays when the next check fails', async () => {
  const u = make(release());
  await u.check('a/b');
  u.fetch = async () => new Response('', { status: 403 });
  assert.strictEqual((await u.check('a/b')).version, '2.0.0');
  u.fetch = release({ version: '2.1.0' });
  const s = await u.check('a/b');
  assert.deepStrictEqual([s.status, s.version], ['ready', '2.1.0']);
});
