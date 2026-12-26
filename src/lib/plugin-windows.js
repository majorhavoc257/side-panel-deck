// Windows for the parts of Elgato plugins that are web pages. They have no access to the deck or to this app.
const { BrowserWindow, session } = require('electron');
const path = require('path');
const { fileURLToPath } = require('url');

function pluginWindows({ root, open, over = () => null }) {
  let ses;
  // These pages may only read files of installed plugins.
  const box = () => {
    if (ses) return ses;
    ses = session.fromPartition('persist:plugins');
    ses.webRequest.onBeforeRequest({ urls: ['file://*/*'] }, (d, reply) => {
      let ok = false;
      try { ok = path.resolve(fileURLToPath(d.url.split(/[?#]/)[0])).startsWith(root + path.sep); } catch { /* not a file of ours */ }
      reply({ cancel: !ok });
    });
    ses.setPermissionRequestHandler((_w, _what, reply) => reply(false));
    return ses;
  };
  // webSecurity is off because these plugins expect to reach other addresses from a file, as they can in Elgato's app.
  const web = () => ({ session: box(), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: false, backgroundThrottling: false });
  const guard = (win, log) => {
    const { webContents: w } = win;
    w.on('console-message', (e) => { if (['warning', 'error'].includes(e.level)) log(e.message); });
    w.setWindowOpenHandler(({ url }) => {
      if (/^https?:/i.test(url)) { open(url); return { action: 'deny' }; }
      if (!/^(file:|about:blank)/i.test(url)) return { action: 'deny' };
      return { action: 'allow', overrideBrowserWindowOptions: { width: 560, height: 640, autoHideMenuBar: true, backgroundColor: '#2d2d2d', webPreferences: web() } };
    });
    w.on('did-create-window', (child) => { child.removeMenu(); guard(child, log); });
    w.on('will-navigate', (e) => { if (/^https?:/i.test(e.url)) { e.preventDefault(); open(e.url); } });
  };
  // The page loads first, then it is told where to connect, which is what these pages wait for.
  const load = async (win, file, start, log) => {
    guard(win, log);
    await win.loadFile(file);
    await win.webContents.executeJavaScript(`typeof connectElgatoStreamDeckSocket === 'function' ? (${start}, true) : false`).then((ok) => { if (!ok) log('This page does not take a connection.'); });
  };
  return {
    async plugin(p, start, log) {
      const win = new BrowserWindow({ show: false, webPreferences: web() });
      await load(win, p.entry, start, log);
      return { close: () => { if (!win.isDestroyed()) win.destroy(); } };
    },
    async inspector(p, a, start, log, closed) {
      const parent = over();
      const win = new BrowserWindow({ width: 460, height: 640, title: `${p.name}: ${a.name}`, backgroundColor: '#2d2d2d', autoHideMenuBar: true, minimizable: false, maximizable: false, ...(parent ? { parent } : {}), webPreferences: web() });
      win.removeMenu();
      win.on('page-title-updated', (e) => e.preventDefault());
      win.on('closed', closed);
      if (parent) { const b = parent.getBounds(); win.setPosition(b.x + Math.min(620, b.width - 480), b.y + 120); }
      await load(win, a.inspector, start, log).catch((e) => log(e.message));
      return { close: () => { if (!win.isDestroyed()) win.close(); }, focus: () => { if (!win.isDestroyed()) win.focus(); } };
    },
  };
}
module.exports = { pluginWindows };
