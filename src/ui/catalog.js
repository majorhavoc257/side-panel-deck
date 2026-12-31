// Everything the editor can put on a button.
const START = {
  app: { id: '', name: '' }, open: { target: '' }, hotkey: { keys: [] }, media: { key: 'MediaPlay' }, discord: { act: 'mute' }, mute: { target: 'input' }, output: { id: '' }, system: { act: 'lock' }, sound: { file: '', volume: 100 },
  ha: { entity: '', service: 'toggle' }, sim: { event: 'AP_MASTER' }, chase: { act: 'next' }, text: { text: '' }, plugin: { plugin: '', action: '', name: '' }, music: { link: '' }, page: { page: '' }, multi: { steps: [] }, wait: { ms: 500 },
};
const TYPES = [['app', 'Open an app'], ['open', 'Open a file or website'], ['page', 'Go to a page'], ['media', 'Control music'], ['music', 'Start a playlist'], ['mute', 'Mute sound or mic'], ['output', 'Switch sound device'], ['sound', 'Play a sound'],
  ['discord', 'Control Discord'], ['ha', 'Control a light or device'], ['sim', 'Control Flight Simulator'], ['chase', 'Change the ChasePlane camera'], ['hotkey', 'Press a key combination'], ['text', 'Type text'], ['system', 'Control this PC'], ['plugin', 'Use a plugin'], ['multi', 'Do several things']];
const SHOW_TYPES = [['clock', 'Clock', 'clock'], ['weather', 'Weather', 'cloud-sun'], ['song', 'Now playing', 'eighth-notes'], ['cpu', 'CPU', 'cpu'], ['gpu', 'GPU', 'gpu'], ['ram', 'Memory', 'memory-stick'], ['net', 'Network', 'activity'],
  ['sensor', 'Sensor', 'thermometer'], ['timer', 'Timer', 'hourglass'], ['stopwatch', 'Stopwatch', 'timer'], ['landing', 'Last landing', 'plane-landing'], ['voice', 'Discord call', 'headphones'], ['pet', 'Deck pet', 'bird'], ['today', 'The day ahead', 'calendar'], ['packages', 'Packages', 'package'], ['camera', 'Camera', 'video']];
const MEDIA = [['MediaPlay', 'Play', 'play'], ['MediaPrev', 'Previous', 'skip-back'], ['MediaNext', 'Next', 'skip-forward'], ['MediaStop', 'Stop', 'square'], ['Shuffle', 'Shuffle', 'shuffle'], ['Repeat', 'Repeat', 'repeat'],
  ['Back10', 'Back 10 s', 'rewind'], ['Forward10', 'Forward 10 s', 'fast-forward'], ['VolumeDown', 'Volume down', 'volume-1'], ['VolumeUp', 'Volume up', 'volume-2']];
const SYSTEM = [['lock', 'Lock PC', 'lock'], ['screens', 'Screens off', 'monitor-off'], ['tasks', 'Task Manager', 'activity'], ['sleep', 'Sleep', 'moon'], ['restart', 'Restart', 'refresh-cw'], ['shutdown', 'Shut down', 'power']];
const DISCORD = [['mute', 'Mute me', 'mic-off'], ['deafen', 'Deafen me', 'headphones'], ['leave', 'Leave call', 'log-out'], ['join', 'Join a channel', 'phone']];
const CHASE = [['next', 'Next view', 'skip-forward'], ['back', 'Previous view', 'skip-back'], ['inside', 'Cockpit', 'armchair'], ['outside', 'Outside', 'plane'], ['world', 'World', 'globe'], ['cinematic', 'Cinematic', 'clapperboard'], ['shot', 'Next shot', 'film'], ['torch', 'Flashlight', 'flashlight'],
  ['tower', 'Nearest tower', 'tower-control'], ['runway', 'Nearest runway', 'plane-landing'], ['parking', 'Nearest parking', 'map-pin'], ['spotting', 'Nearest spotting place', 'eye']];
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
const pluginKey = (p, a) => plainKey(a.name, a.glyph || p.glyph || 'puzzle', { type: 'plugin', plugin: p.id, action: a.id, name: a.name });
const simKey = (e) => plainKey(e.label, e.icon, { type: 'sim', event: e.event }, e.repeat ? { press: 'repeat' } : {});

// Everything there is to choose from: [section, items, text when empty]. An item is { name, note, icon, make }.
function shelves({ config, status, apps }) {
  const item = (name, icon, make, note = '') => ({ name, icon, note, make });
  const rows = Object.entries(status.entities).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const home = (test) => rows.filter(([id]) => test(id)).map(([id, e]) => item(e.name, entityIcon(id), () => plainKey(e.name, entityIcon(id), act('ha', { entity: id })), id.startsWith('light.~') ? 'Light group' : id));
  return [
    ['Live tiles', SHOW_TYPES.map((s) => item(s[1], s[2], () => liveKey(s)))],
    ['Websites and files', [
      item('Website or file', 'globe', () => plainKey('Website', 'globe', act('open'))),
    ]],
    ['Music and sound', [item('Playlist', 'list-music', () => plainKey('Playlist', 'list-music', act('music'))), ...MEDIA.map(([k, name, icon]) => item(name, icon, () => plainKey(name, icon, act('media', { key: k }), /^Volume/.test(k) ? { press: 'repeat' } : {}))),
      ...MUTES.map(([target, name, icon]) => item(name, icon, () => plainKey(name, icon, act('mute', { target })))),
      item('Switch sound device', 'headphones', () => plainKey('Sound device', 'headphones', act('output'))), item('Play a sound', 'bell', () => plainKey('Sound', 'bell', act('sound')))]],
    ['Discord', DISCORD.map(([what, name, icon]) => item(name, icon, () => plainKey(name, icon, act('discord', { act: what }))))],
    ['Keys and automation', [item('Key combination', 'keyboard', () => plainKey('Keys', 'keyboard', act('hotkey'))), item('Type text', 'type', () => plainKey('Text', 'type', act('text'))), item('Scene', 'wand-sparkles', () => plainKey('Scene', 'wand-sparkles', act('multi', { scene: true })), 'Several things, with progress on screen'), item('Several steps', 'list-checks', () => plainKey('Steps', 'list-checks', act('multi'))),
      ...SHORTCUTS.map(([name, icon, ...keys]) => item(name, icon, () => plainKey(name, icon, { type: 'hotkey', keys }), comboName(keys)))]],
    ['This PC', SYSTEM.map(([what, name, icon]) => item(name, icon, () => plainKey(name, icon, act('system', { act: what }))))],
    ['Lights and groups', home((id) => id.startsWith('light.')), 'Connect Home Assistant in Settings to see your lights here.'],
    ['Scenes and scripts', home((id) => /^(scene|script)\./.test(id)), 'No scenes found.'],
    ['Other home devices', home((id) => !/^(light|scene|script)\./.test(id)), 'No other devices found.'],
    ['Flight Simulator', SIM.EVENTS.map((e) => item(e.label, e.icon, () => simKey(e)))],
    ['ChasePlane cameras', [...CHASE.map(([what, name, icon]) => item(name, icon, () => plainKey(name, icon, act('chase', { act: what })))), ...(status.chase?.views || []).map((v) => item(v.name, 'video', () => plainKey(v.name, 'video', { type: 'chase', act: 'view', view: v.id, name: v.name, mode: v.mode }), ['Cockpit view', 'Outside view', 'World view'][v.mode]))]],
    ['Plugins', (status.plugins || []).filter((p) => p.on).flatMap((p) => p.actions.filter((a) => a.listed).map((a) => ({ ...item(a.name, a.glyph || p.glyph || 'puzzle', () => pluginKey(p, a), p.name), picture: a.icon || a.states[0]?.image || p.icon }))), 'No plugin buttons yet. Add plugins in Settings, under Plugins.'],
    ['Your pages', [...config.pages.map((p) => item(p.name, p.icon, () => plainKey(p.name, p.icon, act('page', { page: p.id })))), item('Back to the page before', 'corner-up-left', () => plainKey('Back', 'corner-up-left', act('page', { page: '~back' })))]],
    ['Installed apps', (apps || []).map((a) => ({ ...item(a.name, 'app-window', () => plainKey(a.name, 'app-window', { type: 'app', id: a.id, name: a.name })), app: a.name })), apps ? 'No apps found.' : 'Reading the Start menu…'],
  ];
}

// The first choice in step 3. `has` names the sections above.
const KINDS = [
  { id: 'open', name: 'Open something', icon: 'app-window', about: 'An app, a website or a file', has: ['Websites and files', 'Installed apps'] },
  { id: 'music', name: 'Music and sound', icon: 'eighth-notes', about: 'Play, playlists, mute, sound device', has: ['Music and sound'] },
  { id: 'home', name: 'Lights and home', icon: 'lightbulb', about: 'Lights, groups, scenes, devices', has: ['Lights and groups', 'Scenes and scripts', 'Other home devices'] },
  { id: 'live', name: 'Show something live', icon: 'activity', about: 'Clock, weather, PC stats, camera', has: ['Live tiles'] },
  { id: 'page', name: 'Go to a page', icon: 'folder', about: 'Another page or a folder', has: ['Your pages'] },
  { id: 'discord', name: 'Discord', icon: 'headset', about: 'Mute, deafen, join or leave a call', has: ['Discord'] },
  { id: 'keys', name: 'Keys and automation', icon: 'keyboard', about: 'Shortcuts, typed text, several steps', has: ['Keys and automation'] },
  { id: 'plugins', name: 'Plugins', icon: 'puzzle', about: 'Buttons from your plugins', has: ['Plugins'] },
  { id: 'pc', name: 'This PC', icon: 'monitor', about: 'Lock, sleep, screens off', has: ['This PC'] },
  { id: 'sim', name: 'Flight Simulator', icon: 'plane', about: 'Autopilot, gear, lights, cameras', has: ['Flight Simulator', 'ChasePlane cameras'] },
];

const PAGE_KINDS = [
  ['Blank page', 'layout-grid', () => ({ name: 'New page', icon: 'layout-grid', header: 'clock', columns: 3, rows: 6, keys: {} }), 'Empty, with room for your own buttons'],
  ['Folder', 'folder', () => ({ name: 'Folder', icon: 'folder', header: 'clock', hidden: true, columns: 3, rows: 5, keys: { 14: { label: 'Back', icon: 'corner-up-left', action: { type: 'page', page: '~back' } } } }), 'Opens from a button and has no tab'],
  ['Home page', 'house', () => ({ name: 'Home', icon: 'house', header: 'home', columns: 3, rows: 5, keys: {} }), 'Big clock and weather, with buttons below'],
  ['Music page', 'headphones', () => ({ name: 'Music', icon: 'headphones', header: 'media', columns: 3, rows: 4, keys: Object.fromEntries(['MediaPrev', 'MediaPlay', 'MediaNext', 'Shuffle', 'Repeat', 'MediaStop'].map((k, i) => { const [, label, icon] = MEDIA.find((m) => m[0] === k); return [i, { label, icon, action: { type: 'media', key: k } }]; })) }), 'The song that is playing, with music buttons'],
  ['Flight page', 'plane', () => ({ name: 'Flight', icon: 'plane', header: 'sim', columns: 4, rows: 6, openWith: 'FlightSimulator2024.exe', keys: {} }), 'Flight data, with buttons below'],
  ['Flight map', 'map', () => ({ name: 'Map', icon: 'map', header: 'map', columns: 3, rows: 6, keys: {} }), 'Your route on a moving map'],
  ['Airport weather', 'tower-control', () => ({ name: 'Airport', icon: 'tower-control', header: 'airport', columns: 3, rows: 6, keys: {} }), 'Real weather and the best runway'],
  ['ChasePlane cameras', 'video', () => ({ name: 'Views', icon: 'video', header: 'chase', columns: 3, rows: 6, keys: {} }), 'Every saved view, one tap away'],
  ['Crew', 'users', () => ({ name: 'Crew', icon: 'users', header: 'crew', columns: 3, rows: 6, keys: {} }), 'Cabin announcements and copilot calls'],
  ['Lava lamp', 'lamp', () => ({ name: 'Lava lamp', icon: 'lamp', header: 'lava', columns: 3, rows: 6, keys: {} }), 'Wax you can poke and stir'],
  ['Mixer', 'sliders-vertical', () => ({ name: 'Mixer', icon: 'sliders-vertical', header: 'mixer', columns: 3, rows: 6, keys: {} }), 'Volume for each app'],
  ['Discord', 'headset', () => ({ name: 'Discord', icon: 'headset', header: 'discord', columns: 3, rows: 6, keys: {} }), 'Your servers, calls and who is talking'],
  ['Soundboard', 'megaphone', () => ({ name: 'Sounds', icon: 'megaphone', header: 'board', columns: 3, rows: 6, keys: {} }), 'Your own sound clips'],
  ['Camera wall', 'cctv', () => ({ name: 'Cameras', icon: 'cctv', header: 'cameras', columns: 3, rows: 6, keys: {} }), 'All your cameras at once'],
  ['Fenix A320', 'plane', () => ({ name: 'A320', icon: 'plane', header: 'a320', columns: 3, rows: 6, keys: {} }), 'The cockpit panels'],
  ['PMDG 737', 'plane', () => ({ name: '737', icon: 'plane', header: 'b737', columns: 3, rows: 6, keys: {} }), 'The cockpit panels'],
];
// Pages that came with plugins, in the same shape.
const pluginPages = (status) => (status.plugins || []).filter((p) => p.on).flatMap((p) => p.pages.map((g) => [g.name, g.icon, () => ({ name: g.name, icon: g.icon, header: 'plugin', plugin: `${p.id}/${g.id}`, columns: 3, rows: 6, keys: {} }), g.about || `From ${p.name}`]));
const READY_MADE = { lava: 'This page is one big lava lamp, so there are no buttons to edit. Pick its colors on the page itself.', airport: 'This page shows the real weather at your airports, so there are no buttons to edit.', crew: 'This page belongs to the cabin crew and the copilot, so there are no buttons to edit. Their voices are in Settings, under Crew and copilot.', plugin: 'This page comes from a plugin, so there are no buttons to edit.', chase: 'This page fills itself with your ChasePlane views while the sim is open, so there are no buttons to edit. To put one view on another page, add a button there and choose Flight Simulator.', cameras: 'The camera wall fills itself with the cameras in Home Assistant, so there are no buttons to edit. Choose which ones it shows in Settings, under Cameras and doorbell.', board: 'The soundboard fills itself with the clips in your folder, so there are no buttons to edit. Pick the folder in Settings, under Soundboard.', map: 'The map draws itself while Flight Simulator is open, so there are no buttons to edit. Add your SimBrief name in Settings, under Flight, to see your route.', b737: 'The PMDG 737 pages are ready made, so there are no buttons to edit. The deck opens them when a PMDG 737 is loaded.', a320: 'The Fenix A320 pages are ready made, so there are no buttons to edit. The deck opens them when the Fenix is loaded.', mixer: 'The mixer fills itself with the apps that are playing sound, so there are no buttons to edit.', discord: 'The Discord page fills itself with the call you are in, so there are no buttons to edit. Connect Discord in Settings, under Discord.' };
