// Makes the files a GitHub release needs, from the packaged app: update.json, app.tgz and the full zip.
// Usage: npm run package && npm run release
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { version, devDependencies } = require('../package.json');
const built = path.join(root, 'dist', 'Side Panel Deck Starter-win32-x64'), out = path.join(root, 'dist', 'release');
const named = path.join(root, 'dist', `Side Panel Deck Starter ${version}`);
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
execFileSync('tar', ['-czf', 'release/app.tgz', '-C', 'Side Panel Deck Starter-win32-x64/resources/app', 'package.json', 'src', 'node_modules'], { cwd: path.join(root, 'dist') });
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(out, 'app.tgz'))).digest('hex');
fs.writeFileSync(path.join(out, 'update.json'), JSON.stringify({ version, electron: devDependencies.electron, file: 'app.tgz', sha256 }));
fs.writeFileSync(path.join(built, 'README.txt'), fs.readFileSync(path.join(root, 'README.md'), 'utf8').replace(/\r?\n/g, '\r\n'));
if (fs.existsSync(path.join(built, 'LICENSE'))) fs.renameSync(path.join(built, 'LICENSE'), path.join(built, 'LICENSE.electron.txt'));
fs.rmSync(named, { recursive: true, force: true }); fs.renameSync(built, named);
const zip = `Side.Panel.Deck.Starter.${version}.zip`;
if (process.platform === 'win32') execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', `release/${zip}`, path.basename(named)], { cwd: path.join(root, 'dist') });
else execFileSync('zip', ['-qr', '-3', `release/${zip}`, path.basename(named)], { cwd: path.join(root, 'dist') });
console.log(fs.readdirSync(out).join('\n'));
