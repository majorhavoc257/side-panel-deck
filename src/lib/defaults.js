// The deck as it looks on first run: one empty page. Everything here can be changed in the editor.

const key = (label, icon, action, extra = {}) => ({ label, icon, action, ...extra });
const lay = (list) => Object.fromEntries(list.map((k, i) => [i, k]).filter(([, k]) => k));

const THEME = { bg: '#06080b', active: '#38a8ff', sim: '#35e08a', light: '#ffb224' };
// Music visualizer and general look.
const VISUAL = { style: 'bars', place: 'panel', color: 'album', custom: '#ff4fa3', bars: 40, boost: 100, bright: 100, smooth: 60, peaks: false, sim: true };
const LOOK = { skin: 'glass', desk: 'auto', blur: 60, shade: 45, frost: 11, round: 18, glow: 100, albumTint: true, clock24: false, findCovers: true, lyrics: true, queue: true };
// What the deck shows when nobody has touched it for a while. after: minutes, 0 is never.
const SAVER = { after: 15, style: 'cover', water: 60, forecast: true, seconds: true, events: true, lava: 'deck' }; // water: how many drops stay on the glass of the weather style
// The room follows the flight. Off until someone picks their lights.
const MOOD = { on: false, lights: [], level: 80, flash: true };
const SOUNDS = { taps: false, volume: 40 };
// The soundboard. dir is a folder with the person's own clips; discord lets a call hear them, which needs a virtual cable.
const BOARD = { dir: '', starters: true, discord: true, level: 70, call: 70 };
// Pop up a camera when the doorbell rings. ring and person are Home Assistant entities.
const DOOR = { on: false, camera: '', ring: '', person: '', sound: true };
// The morning screen. todo is a list in Home Assistant, skip holds calendars that stay out of it.
const TODAY = { on: true, todo: '', skip: [] };
// The cabin crew and the copilot. v1 and vr are typed in on the deck, for aircraft that don't tell. The voices are ids at ElevenLabs or names in Windows.
const CREW = { cabin: true, music: true, songs: [], shuffle: false, copilot: true, level: 70, tune: 35, v1: 0, vr: 0, engine: 'windows', model: 'eleven_flash_v2_5', voices: { cabin: '', pilot: '', winCabin: '', winPilot: '' } };
const UPDATE = { repo: require('../../package.json').updateFrom || '', auto: true };

// Pages and tiles that a deck would otherwise be given by itself. A blank one waits until the person adds them.
const LATER = ['a320', 'map', 'mixer', 'home', 'pc', 'board', 'cameras', 'fly', 'pet', 'today', 'flight-tab', 'b737', 'chase', 'crew', 'airport', 'lava'];

function defaults() {
  return {
    version: 1,
    display: null,
    onTop: true,
    keepMouseOut: false,
    startup: 'quiet',
    liveWeather: true,
    gestures: true, // two fingers for volume, songs and mute
    motion: 'full',
    theme: { ...THEME },
    visual: { ...VISUAL },
    look: { ...LOOK },
    themes: [],
    saver: { ...SAVER },
    sounds: { ...SOUNDS },
    board: { ...BOARD },
    update: { ...UPDATE },
    ha: { url: '' },
    tablet: { on: false }, // the flight bag, a web page for an iPad
    groups: [],
    added: [...LATER],
    pages: [
      { id: 'start', name: 'Home', icon: 'house', header: 'clock', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} },
    ],
  };
}
// The Fenix A320 and PMDG 737 pages draw themselves, so there are no buttons to lay out.
const A320_PAGE = { id: 'a320', name: 'A320', icon: 'plane', header: 'a320', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} };
const B737_PAGE = { id: 'b737', name: '737', icon: 'plane', header: 'b737', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} };


const system = (label, icon, act) => key(label, icon, { type: 'system', act });
const show = (label, icon, type, extra = {}, more = {}) => ({ label, icon, action: null, show: { type, ...extra }, ...more });
const HOME_PAGE = { id: 'home', name: 'Home', icon: 'house', header: 'home', columns: 3, rows: 5, fader: { type: 'volume' }, keys: lay([
  show('Now playing', 'eighth-notes', 'song', {}, { w: 3 }), null, null,
  show('CPU', 'cpu', 'cpu'), show('GPU', 'gpu', 'gpu'), show('Memory', 'memory-stick', 'ram'),
  show('Network', 'activity', 'net', {}, { w: 2 }), null, show('Timer', 'hourglass', 'timer', { minutes: 5 }),
  show('Zulu', 'globe', 'clock', { zone: 'UTC' }), show('Stopwatch', 'timer', 'stopwatch'), key('PC', 'folder', { type: 'page', page: 'pc' }),
  key('Screenshot', 'scissors', { type: 'hotkey', keys: ['MetaLeft', 'ShiftLeft', 'KeyS'] }), system('Lock PC', 'lock', 'lock'), system('Screens off', 'monitor-off', 'screens'),
]) };
const MIXER_PAGE = { id: 'mixer', name: 'Mixer', icon: 'sliders-vertical', header: 'mixer', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} };
const MAP_PAGE = { id: 'map', name: 'Map', icon: 'map', header: 'map', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} };
const CREW_PAGE = { id: 'crew', name: 'Crew', icon: 'users', header: 'crew', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} };
const AIRPORT_PAGE = { id: 'airport', name: 'Airport', icon: 'tower-control', header: 'airport', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} };
const CHASE_PAGE = { id: 'chase', name: 'Views', icon: 'video', header: 'chase', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} };
// Opened from the Discord and Mixer pages, so it takes no tab.
const CAMERAS_PAGE = { id: 'cameras', name: 'Cameras', icon: 'cctv', header: 'cameras', hidden: true, columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} };
const LAVA_PAGE = { id: 'lava', name: 'Lava lamp', icon: 'lamp', header: 'lava', hidden: true, columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} };
const BOARD_PAGE = { id: 'board', name: 'Sounds', icon: 'megaphone', header: 'board', hidden: true, columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} };
// Joins the deck once Discord is connected.
const DISCORD_PAGE = { id: 'discord', name: 'Discord', icon: 'headset', header: 'discord', columns: 3, rows: 6, fader: { type: 'volume' }, keys: {} };
const PC_PAGE = { id: 'pc', name: 'PC', icon: 'monitor', header: 'clock', hidden: true, columns: 3, rows: 5, fader: { type: 'volume' }, keys: lay([
  key('Desktop', 'monitor', { type: 'hotkey', keys: ['MetaLeft', 'KeyD'] }), key('Task view', 'layers', { type: 'hotkey', keys: ['MetaLeft', 'Tab'] }), system('Task Manager', 'activity', 'tasks'),
  key('Copy', 'copy', { type: 'hotkey', keys: ['ControlLeft', 'KeyC'] }), key('Paste', 'clipboard-paste', { type: 'hotkey', keys: ['ControlLeft', 'KeyV'] }), key('Clipboard', 'clipboard', { type: 'hotkey', keys: ['MetaLeft', 'KeyV'] }),
  key('Record', 'video', { type: 'hotkey', keys: ['MetaLeft', 'AltLeft', 'KeyR'] }), key('Emoji', 'face-grinning', { type: 'hotkey', keys: ['MetaLeft', 'Period'] }), key('Settings', 'settings', { type: 'open', target: 'ms-settings:' }),
  system('Lock', 'lock', 'lock'), system('Screens off', 'monitor-off', 'screens'), system('Sleep', 'moon', 'sleep'),
  system('Restart', 'refresh-cw', 'restart'), system('Shut down', 'power', 'shutdown'), key('Back', 'corner-up-left', { type: 'page', page: '~back' }),
]) };

module.exports = { A320_PAGE, B737_PAGE, HOME_PAGE, MIXER_PAGE, MAP_PAGE, DISCORD_PAGE, BOARD_PAGE, CAMERAS_PAGE, CHASE_PAGE, CREW_PAGE, AIRPORT_PAGE, LAVA_PAGE, PC_PAGE, defaults, MOOD, BOARD, DOOR, TODAY, CREW, THEME, VISUAL, LOOK, SAVER, SOUNDS, UPDATE };
