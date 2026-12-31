const cp = require('child_process'), real = cp.execFile;
cp.execFile = (f, a, o, cb) => real(f, a, o, (e, out, err) => { console.log('LINK lookup ->', JSON.stringify(out), e ? String(e.message).slice(0, 400) : 'ok'); cb(e, out, err); });
const { play, openable } = require('../src/lib/music');
play('https://music.apple.com/us/playlist/x/pl.1', { open: async (x) => console.log('LINK open', x), press: async () => 'played', pressPlay() {} }).then(() => console.log('LINK done'), (e) => console.log('LINK', e.message));
openable(['nothing-here://x', 'windowsdefender://x', 'ms-settings://x'], 'SecHealth|Settings|Security|immersive').then((r) => console.log('LINK store app ->', r));
