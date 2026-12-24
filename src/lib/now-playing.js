const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');

// Follows what Windows says is playing (Spotify, browsers and so on).
function watchNowPlaying(onChange) {
  if (process.platform !== 'win32') return { stop() {}, say() {} };
  let child, stopped = false, timer;
  const run = () => {
    const script = path.join(__dirname, 'now-playing.ps1').replace('app.asar', 'app.asar.unpacked');
    child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-ParentId', String(process.pid)],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdin.on('error', () => {});
    readline.createInterface({ input: child.stdout }).on('line', (l) => { try { onChange(JSON.parse(l)); } catch { /* not ours */ } });
    child.stderr.on('data', (d) => console.warn('now playing:', String(d).trim().slice(0, 300)));
    child.on('error', (e) => console.warn('now playing:', e.message));
    child.on('close', () => { onChange(null); if (!stopped) timer = setTimeout(run, 30000); });
  };
  run();
  return {
    stop() { stopped = true; clearTimeout(timer); child?.kill(); },
    say(line) { if (child?.stdin.writable) child.stdin.write(`${line}\n`); }, // seek <seconds>, shuffle, repeat
  };
}
module.exports = { watchNowPlaying };
