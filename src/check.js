// Checks the parts that talk to Windows. Changes nothing except pressing F24, which no program uses.
// Run from the app folder: set ELECTRON_RUN_AS_NODE=1 && "Side Panel Deck.exe" resources\app\src\check.js
const win = require('./lib/win32');
const { watchNowPlaying } = require('./lib/now-playing');
const show = (name, value) => console.log(`${name}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
const attempt = (name, fn) => { try { show(name, fn()); } catch (e) { show(name, `FAILED ${e.message}`); } };
(async () => {
  attempt('running programs', () => `${win.runningPrograms().size} found`);
  attempt('key press', () => { win.press(['F24']); win.release(['F24']); return 'ok'; });
  attempt('sound', () => win.readEndpoint(win.OUTPUT));
  attempt('set volume to its current level', () => { win.setLevel(win.OUTPUT, win.readEndpoint(win.OUTPUT).level); return 'ok'; });
  attempt('microphone', () => win.readEndpoint(win.INPUT));
  let song = 'nothing reported in 8 seconds';
  const stop = watchNowPlaying((m) => { if (m) song = { ...m, art: m.art ? `${m.art.length} characters` : null }; });
  setTimeout(() => { show('now playing', song); stop.stop(); process.exit(0); }, 8000);
})();
