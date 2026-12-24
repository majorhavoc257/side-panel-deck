// Things the PC itself can do. Sleep, restart and shut down need a press and hold on the deck.
const { spawn } = require('child_process');
const path = require('path');
const os = require('./win32');

const root = process.env.SystemRoot || 'C:\\Windows';
const run = (exe, args) => new Promise((done, fail) => {
  if (!os.windows) return fail(new Error('This only works on Windows'));
  const child = spawn(path.join(root, 'System32', exe), args, { detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', fail); child.on('spawn', done); child.unref();
});
const ACTS = {
  lock: () => run('rundll32.exe', ['user32.dll,LockWorkStation']),
  screens: () => os.screensOff(),
  tasks: () => run('cmd.exe', ['/c', 'start', '', 'taskmgr.exe']),
  sleep: () => run('WindowsPowerShell\\v1.0\\powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)"]),
  restart: () => run('shutdown.exe', ['/r', '/t', '3']),
  shutdown: () => run('shutdown.exe', ['/s', '/t', '3']),
};
const act = (what) => { if (!Object.hasOwn(ACTS, what)) throw new Error(`Unknown PC action ${what}`); return ACTS[what](); };
module.exports = { act };
