// Everything the editor can put on a button.
const START = {
  app: { id: '', name: '' }, open: { target: '' }, hotkey: { keys: [] }, media: { key: 'MediaPlay' }, discord: { act: 'mute' }, mute: { target: 'input' }, output: { id: '' }, system: { act: 'lock' }, sound: { file: '', volume: 100 },
  ha: { entity: '', service: 'toggle' }, sim: { event: 'AP_MASTER' }, text: { text: '' }, music: { link: '' }, page: { page: '' }, multi: { steps: [] }, wait: { ms: 500 },
};
const TYPES = [['app', 'Open an app'], ['open', 'Open a file or website'], ['page', 'Go to a page'], ['media', 'Control music'], ['music', 'Start a playlist'], ['mute', 'Mute sound or mic'], ['output', 'Switch sound device'], ['sound', 'Play a sound'],
  ['discord', 'Control Discord'], ['ha', 'Control a light or device'], ['sim', 'Control Flight Simulator'], ['hotkey', 'Press a key combination'], ['text', 'Type text'], ['system', 'Control this PC'], ['multi', 'Do several things']];
const SHOW_TYPES = [['clock', 'Clock', 'clock'], ['weather', 'Weather', 'cloud-sun'], ['song', 'Now playing', 'eighth-notes'], ['cpu', 'CPU', 'cpu'], ['gpu', 'GPU', 'gpu'], ['ram', 'Memory', 'memory-stick'], ['net', 'Network', 'activity'],
  ['sensor', 'Sensor', 'thermometer'], ['timer', 'Timer', 'hourglass'], ['stopwatch', 'Stopwatch', 'timer'], ['landing', 'Last landing', 'plane-landing'], ['voice', 'Discord call', 'headphones'], ['pet', 'Deck pet', 'bird'], ['today', 'The day ahead', 'calendar'], ['packages', 'Packages', 'package'], ['camera', 'Camera', 'video']];
const MEDIA = [['MediaPlay', 'Play', 'play'], ['MediaPrev', 'Previous', 'skip-back'], ['MediaNext', 'Next', 'skip-forward'], ['MediaStop', 'Stop', 'square'], ['Shuffle', 'Shuffle', 'shuffle'], ['Repeat', 'Repeat', 'repeat'],
  ['Back10', 'Back 10 s', 'rewind'], ['Forward10', 'Forward 10 s', 'fast-forward'], ['VolumeDown', 'Volume down', 'volume-1'], ['VolumeUp', 'Volume up', 'volume-2']];
const SYSTEM = [['lock', 'Lock PC', 'lock'], ['screens', 'Screens off', 'monitor-off'], ['tasks', 'Task Manager', 'activity'], ['sleep', 'Sleep', 'moon'], ['restart', 'Restart', 'refresh-cw'], ['shutdown', 'Shut down', 'power']];
const DISCORD = [['mute', 'Mute me', 'mic-off'], ['deafen', 'Deafen me', 'headphones'], ['leave', 'Leave call', 'log-out'], ['join', 'Join a channel', 'phone']];
const MUTES = [['output', 'Mute sound', 'volume-x'], ['input', 'Mute mic', 'mic-off']];
const SHORTCUTS = [['Copy', 'copy', 'ControlLeft', 'KeyC'], ['Paste', 'clipboard-paste', 'ControlLeft', 'KeyV'], ['Undo', 'undo-2', 'ControlLeft', 'KeyZ'], ['Screenshot', 'scissors', 'MetaLeft', 'ShiftLeft', 'KeyS'], ['Show desktop', 'monitor', 'MetaLeft', 'KeyD'], ['Task view', 'layers', 'MetaLeft', 'Tab'],
  ['Clipboard', 'clipboard', 'MetaLeft', 'KeyV'], ['Emoji', 'face-grinning', 'MetaLeft', 'Period'], ['Record', 'video', 'MetaLeft', 'AltLeft', 'KeyR'], ['Full screen', 'maximize', 'F11']];
const MODS = [['ControlLeft', 'Ctrl'], ['ShiftLeft', 'Shift'], ['AltLeft', 'Alt'], ['MetaLeft', 'Win']];
const KEY_NAMES = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => ['Key' + c, c]).concat([...'1234567890'].map((c) => ['Digit' + c, c]),
  Array.from({ length: 24 }, (_, i) => ['F' + (i + 1), 'F' + (i + 1)]),
  [['Space', 'Space'], ['Enter', 'Enter'], ['Escape', 'Esc'], ['Tab', 'Tab'], ['Backspace', 'Backspace'], ['Delete', 'Delete'], ['Insert', 'Insert'], ['Home', 'Home'], ['End', 'End'],
    ['PageUp', 'Page up'], ['PageDown', 'Page down'], ['ArrowUp', 'Up'], ['ArrowDown', 'Down'], ['ArrowLeft', 'Left'], ['ArrowRight', 'Right'], ['PrintScreen', 'Print screen'],
    ['Pause', 'Pause'], ['ScrollLock', 'Scroll lock'], ['CapsLock', 'Caps lock'], ['Minus', '-'], ['Equal', '='], ['BracketLeft', '['], ['BracketRight', ']'], ['Semicolon', ';'], ['Quote', "'"],
    ['Backquote', '`'], ['Backslash', '\\'], ['Comma', ','], ['Period', '.'], ['Slash', '/']],
  [...'0123456789'].map((c) => ['Numpad' + c, 'Num ' + c]),
  [['NumpadAdd', 'Num +'], ['NumpadSubtract', 'Num -'], ['NumpadMultiply', 'Num *'], ['NumpadDivide', 'Num /'], ['NumpadDecimal', 'Num .'], ['NumpadEnter', 'Num Enter']]);
const comboName = (keys) => keys.map((c) => (MODS.find(([m]) => m === c) || KEY_NAMES.find(([m]) => m === c) || [c, c])[1]).join(' + ');
const entityIcon = (id) => ({ light: 'lightbulb', scene: 'palette', script: 'terminal', fan: 'fan', media_player: 'speaker', switch: 'power', lock: 'lock', cover: 'arrow-up-down', climate: 'thermometer' }[id.split('.')[0]] || 'house');

const act = (type, more) => ({ type, ...structuredClone(START[type]), ...more });
// A button as it starts out. `auto` means its name and icon may still change with what it does.
const plainKey = (label, icon, action, more = {}) => ({ label, icon, auto: true, action, ...more });
const liveKey = ([type, name, icon]) => ({ label: ['weather', 'song', 'landing', 'sensor', 'voice', 'pet', 'today', 'packages', 'camera'].includes(type) ? '' : name, icon, action: null, show: { type, ...(type === 'timer' ? { minutes: 5 } : {}) }, ...(['song', 'net', 'pet'].includes(type) ? { w: 2 } : {}) });
const simKey = (e) => plainKey(e.label, e.icon, { type: 'sim', event: e.event }, e.repeat ? { press: 'repeat' } : {});

// The shelf: [section, open at first, items]. An item is { name, note, icon, make }.
function shelves({ config, status, apps }) {
  const item = (name, icon, make, note = '') => ({ name, icon, note, make });
  const rows = Object.entries(status.entities).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const home = (test) => rows.filter(([id]) => test(id)).map(([id, e]) => item(e.name, entityIcon(id), () => plainKey(e.name, entityIcon(id), act('ha', { entity: id })), id.startsWith('light.~') ? 'Light group' : id));
  return [
    ['Live tiles', true, SHOW_TYPES.map((s) => item(s[1], s[2], () => liveKey(s)))],
    ['Open something', true, [
      item('App', 'app-window', () => plainKey('App', 'app-window', act('app'))), item('Website or file', 'globe', () => plainKey('Website', 'globe', act('open'))),
      item('Page or folder', 'folder', () => plainKey('Page', 'folder', act('page'))), item('Back', 'corner-up-left', () => plainKey('Back', 'corner-up-left', act('page', { page: '~back' }))),
    ]],
    ['Music and sound', false, [item('Playlist', 'list-music', () => plainKey('Playlist', 'list-music', act('music'))), ...MEDIA.map(([k, name, icon]) => item(name, icon, () => plainKey(name, icon, act('media', { key: k }), /^Volume/.test(k) ? { press: 'repeat' } : {}))),
      ...MUTES.map(([target, name, icon]) => item(name, icon, () => plainKey(name, icon, act('mute', { target })))),
      item('Switch sound device', 'headphones', () => plainKey('Sound device', 'headphones', act('output'))), item('Play a sound', 'bell', () => plainKey('Sound', 'bell', act('sound')))]],
    ['Discord', false, DISCORD.map(([what, name, icon]) => item(name, icon, () => plainKey(name, icon, act('discord', { act: what }))))],
    ['Keys and automation', false, [item('Key combination', 'keyboard', () => plainKey('Keys', 'keyboard', act('hotkey'))), item('Type text', 'type', () => plainKey('Text', 'type', act('text'))), item('Scene', 'wand-sparkles', () => plainKey('Scene', 'wand-sparkles', act('multi', { scene: true })), 'Several things, with progress on screen'), item('Several steps', 'list-checks', () => plainKey('Steps', 'list-checks', act('multi'))),
      ...SHORTCUTS.map(([name, icon, ...keys]) => item(name, icon, () => plainKey(name, icon, { type: 'hotkey', keys }), comboName(keys)))]],
    ['This PC', false, SYSTEM.map(([what, name, icon]) => item(name, icon, () => plainKey(name, icon, act('system', { act: what }))))],
    ['Lights and groups', false, home((id) => id.startsWith('light.')), 'Connect Home Assistant in Settings to see your lights here.'],
    ['Scenes and scripts', false, home((id) => /^(scene|script)\./.test(id)), 'No scenes found.'],
    ['Other home devices', false, home((id) => !/^(light|scene|script)\./.test(id)), 'No other devices found.'],
    ['Flight Simulator', false, SIM.EVENTS.map((e) => item(e.label, e.icon, () => simKey(e)))],
    ['Your pages', false, config.pages.map((p) => item(p.name, p.icon, () => plainKey(p.name, p.icon, act('page', { page: p.id }))))],
    ['Installed apps', false, (apps || []).map((a) => ({ ...item(a.name, 'app-window', () => plainKey(a.name, 'app-window', { type: 'app', id: a.id, name: a.name })), app: a.name })), apps ? 'No apps found.' : 'Reading the Start menu…'],
  ];
}

const PAGE_KINDS = [
  ['Blank page', 'layout-grid', () => ({ name: 'New page', icon: 'layout-grid', header: 'clock', columns: 3, rows: 6, keys: {} })],
  ['Folder', 'folder', () => ({ name: 'Folder', icon: 'folder', header: 'clock', hidden: true, columns: 3, rows: 5, keys: { 14: { label: 'Back', icon: 'corner-up-left', action: { type: 'page', page: '~back' } } } })],
  ['Home page', 'house', () => ({ name: 'Home', icon: 'house', header: 'home', columns: 3, rows: 5, keys: {} })],
  ['Music page', 'headphones', () => ({ name: 'Music', icon: 'headphones', header: 'media', columns: 3, rows: 4, keys: Object.fromEntries(['MediaPrev', 'MediaPlay', 'MediaNext', 'Shuffle', 'Repeat', 'MediaStop'].map((k, i) => { const [, label, icon] = MEDIA.find((m) => m[0] === k); return [i, { label, icon, action: { type: 'media', key: k } }]; })) })],
  ['Flight page', 'plane', () => ({ name: 'Flight', icon: 'plane', header: 'sim', columns: 4, rows: 6, keys: {} })],
  ['Flight map', 'map', () => ({ name: 'Map', icon: 'map', header: 'map', columns: 3, rows: 6, keys: {} })],
  ['Mixer', 'sliders-vertical', () => ({ name: 'Mixer', icon: 'sliders-vertical', header: 'mixer', columns: 3, rows: 6, keys: {} })],
  ['Discord', 'headset', () => ({ name: 'Discord', icon: 'headset', header: 'discord', columns: 3, rows: 6, keys: {} })],
  ['Soundboard', 'megaphone', () => ({ name: 'Sounds', icon: 'megaphone', header: 'board', columns: 3, rows: 6, keys: {} })],
  ['Camera wall', 'cctv', () => ({ name: 'Cameras', icon: 'cctv', header: 'cameras', columns: 3, rows: 6, keys: {} })],
  ['Fenix A320', 'plane', () => ({ name: 'A320', icon: 'plane', header: 'a320', columns: 3, rows: 6, keys: {} })],
];
const READY_MADE = { cameras: 'The camera wall fills itself with the cameras in Home Assistant, so there are no buttons to edit. Choose which ones it shows in Settings, under Today.', board: 'The soundboard fills itself with the clips in your folder, so there are no buttons to edit. Pick the folder in Settings, under Soundboard.', map: 'The map draws itself while Flight Simulator is open, so there are no buttons to edit. Add your SimBrief name in Settings, under Flight, to see your route.', a320: 'The Fenix A320 pages are ready made, so there are no buttons to edit. The deck opens them when the Fenix is loaded.', mixer: 'The mixer fills itself with the apps that are playing sound, so there are no buttons to edit.', discord: 'The Discord page fills itself with the call you are in, so there are no buttons to edit. Connect Discord in Settings.' };
