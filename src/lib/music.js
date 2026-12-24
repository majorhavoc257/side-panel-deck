// Opens a playlist, album or song in Spotify or Apple Music and starts it.
const { execFile } = require('child_process');
const path = require('path');

// Turns a shared link into what the app itself opens. Null for links to anything else.
function readLink(text) {
  text = String(text || '').trim();
  let m = /^spotify:(playlist|album|artist|track|show|episode):(\w{10,40})$/.exec(text) || /^https:\/\/open\.spotify\.com\/(?:intl-[\w-]+\/)?(playlist|album|artist|track|show|episode)\/(\w{10,40})(?:[?#]|$)/.exec(text);
  if (m) return { app: 'spotify', program: 'Spotify', open: [`spotify:${m[1]}:${m[2]}`] };
  m = /^(?:https|musics?|itmss?):\/\/((?:geo\.)?music\.apple\.com\/[\w\-./%?=&]+)$/.exec(text);
  if (m) return { app: 'apple', program: 'AppleMusic', open: ['musics', 'music', 'itmss'].map((s) => `${s}://${m[1]}`) };
  return null;
}
const powershell = (args, env = {}) => new Promise((done, fail) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', ...args],
  { windowsHide: true, timeout: 30000, encoding: 'utf8', env: { ...process.env, ...env } }, (e, out) => (e ? fail(e) : done(out.trim()))));
// The first address some program on this PC says it opens.
async function openable(list, match = 'Apple ?Music|iTunes') { // asks for the app id, its name and its program: Store apps have only the first two
  if (list.length === 1) return list[0];
  const names = list.map((l) => l.split(':')[0]);
  const found = await powershell(['-Command', `Add-Type -Name N -Namespace D -MemberDefinition '[System.Runtime.InteropServices.DllImport("shlwapi.dll", CharSet=System.Runtime.InteropServices.CharSet.Unicode)] public static extern int AssocQueryStringW(int f, int s, string a, string e, System.Text.StringBuilder o, ref int n);'; foreach ($s in '${names.join("','")}') { foreach ($k in 21, 4, 2) { $n = 600; $o = New-Object Text.StringBuilder 600; if ([D.N]::AssocQueryStringW(0x1000, $k, $s, $null, $o, [ref]$n) -eq 0 -and $o.ToString() -match '${match}') { $s; exit } } }`]).catch(() => '');
  return list[names.indexOf(found)] || null;
}
async function play(link, { open, pressPlay, find = openable, press = (program) => powershell(['-File', path.join(__dirname, 'play.ps1')], { DECK_PROCESS: program }) }) {
  const to = readLink(link);
  if (!to) throw new Error('That is not a Spotify or Apple Music link');
  const target = await find(to.open);
  if (!target) throw new Error('Apple Music is not set up to open links on this PC');
  await open(target);
  const how = await press(to.program).catch((e) => { console.warn('playlist:', e.message.slice(0, 200)); return 'none'; });
  if (how === 'none') { console.warn('playlist: no Play button found, using the Play key'); await pressPlay(); }
}
module.exports = { play, readLink, openable };
