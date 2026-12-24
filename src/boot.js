// Starts the newest working copy of the deck: the one that shipped with the exe, or a downloaded update.
// Keep this file small. Updates cannot replace it, so a broken update can always be backed out.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { newer } = require('./lib/versions');

if (process.env.DECK_DATA) app.setPath('userData', process.env.DECK_DATA);
const dir = path.join(app.getPath('userData'), 'updates');
const stateFile = path.join(dir, 'state.json');
const shipped = require('../package.json').version;

function choose() {
  let state;
  try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return null; }
  const { version, electron, tries = 0, good } = state;
  const main = path.join(dir, String(version), 'src', 'main.js');
  if (!/^\d+\.\d+\.\d+$/.test(version) || !newer(version, shipped) || electron !== process.versions.electron || !fs.existsSync(main)) return null;
  if (!good && tries >= 2) { // it never ran long enough to be trusted
    fs.writeFileSync(stateFile, JSON.stringify({ bad: [...new Set([...(state.bad || []), version])] }));
    return null;
  }
  // main.js sets `good` once the update has run for a while.
  if (!good) fs.writeFileSync(stateFile, JSON.stringify({ ...state, tries: tries + 1 }));
  return main;
}

let main = null;
try { main = choose(); } catch (e) { console.warn('update skipped:', e.message); }
if (main) { try { require(main); } catch (e) { console.error('The update could not start:', e); app.relaunch(); app.exit(1); } } else require('./main.js');
