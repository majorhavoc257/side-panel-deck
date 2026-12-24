const { execFile, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { nativeImage, shell, app } = require('electron');

const windows = process.platform === 'win32';
let cache = null;

// Every app in the Start menu, Store apps included.
function listApps() {
  if (cache) return cache;
  cache = new Promise((resolve) => {
    if (!windows) return resolve([]);
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress'],
    { windowsHide: true, maxBuffer: 8e6, encoding: 'utf8' }, (err, out) => {
      try {
        const list = [].concat(JSON.parse(out)).map((a) => ({ name: a.Name, id: a.AppID }));
        resolve(list.sort((a, b) => a.name.localeCompare(b.name)));
      } catch { console.warn('Start menu list failed', err?.message); cache = null; resolve([]); }
    });
  });
  return cache;
}

function findShortcut(name) {
  const roots = [process.env.ProgramData, process.env.APPDATA].filter(Boolean).map((r) => path.join(r, 'Microsoft/Windows/Start Menu/Programs'));
  const want = [`${name}.lnk`.toLowerCase(), `${name}.url`.toLowerCase()];
  const walk = (dir, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
    const hit = entries.find((e) => e.isFile() && want.includes(e.name.toLowerCase()));
    if (hit) return path.join(dir, hit.name);
    if (depth) for (const e of entries) if (e.isDirectory()) { const r = walk(path.join(dir, e.name), depth - 1); if (r) return r; }
    return null;
  };
  for (const r of roots) { const hit = walk(r, 3); if (hit) return hit; }
  return null;
}

async function fileIcon(file) {
  try {
    const big = await nativeImage.createThumbnailFromPath(file, { width: 192, height: 192 });
    if (!big.isEmpty()) return big.toDataURL();
  } catch { /* fall through to the small icon */ }
  try { return (await app.getFileIcon(file, { size: 'large' })).toDataURL(); } catch { return null; }
}

async function appIcon(name) {
  const link = findShortcut(name);
  if (!link) return null;
  if (link.toLowerCase().endsWith('.url')) {
    const ico = /^IconFile=(.+)$/mi.exec(fs.readFileSync(link, 'utf8'))?.[1].trim();
    const img = ico ? nativeImage.createFromPath(ico) : null;
    return img && !img.isEmpty() ? img.toDataURL() : null;
  }
  let target = link;
  try { target = shell.readShortcutLink(link).target || link; } catch { /* use the shortcut itself */ }
  return fileIcon(fs.existsSync(target) ? target : link);
}

async function open(target) {
  if (/^[a-z][a-z0-9+.-]+:/i.test(target) && !/^[a-z]:[\\/]/i.test(target)) return shell.openExternal(target);
  const err = await shell.openPath(target);
  if (err) throw new Error(`Could not open ${target}`);
}
function launch(id) {
  if (/^[a-z][a-z0-9+.-]+:\/\//i.test(id)) return shell.openExternal(id);
  if (!windows) throw new Error('Apps can only be opened on Windows');
  spawn('explorer.exe', [`shell:AppsFolder\\${id}`], { detached: true, stdio: 'ignore' }).unref();
}
module.exports = { listApps, appIcon, fileIcon, open, launch };
