// Everything under Settings in the editor.

/* ---- Light groups ---- */

function groupsPanel() {
  const all = Object.entries(status.entities).filter(([id]) => /^light\.\w/.test(id)).map(([id, e]) => [id, e.name]).sort((a, b) => a[1].localeCompare(b[1]));
  if (!all.length) return [say('Connect Home Assistant first to group your lights.')];
  return [
    say('A group switches, dims and colors several lights together. To use one, add a button and choose “Lights and home”.'),
    ...config.groups.map((g) => h('section', {},
      field('Name', input(g.name, (v) => {
        for (const p of config.pages) for (const k of Object.values(p.keys)) if (k.action?.entity === g.id && k.label === g.name) k.label = v; // its buttons follow, unless they were named by hand
        g.name = v;
      })),
      lightList(g, all),
      h('div', { class: 'row' }, btn('Delete group', () => { config.groups = config.groups.filter((x) => x !== g); changed(true); toast(`${g.name} deleted`, true); }, 'warn', 'trash')))),
    h('div', { class: 'row' }, btn('New group', () => { config.groups.push({ id: `light.~${Date.now().toString(36)}`, name: `Group ${config.groups.length + 1}`, members: [] }); changed(true); }, 'main', 'plus')),
  ];
}
function lightList(g, all, none = 'Pick at least one light. An empty group is not kept.') {
  const list = h('div', { class: 'list' }), count = h('span'), tell = () => { count.textContent = g.members.length ? `${g.members.length} light${g.members.length > 1 ? 's' : ''}` : none; };
  const fill = (q = '') => {
    const rows = all.filter(([id, name]) => `${name} ${id}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => g.members.includes(b[0]) - g.members.includes(a[0]));
    list.replaceChildren(...rows.map(([id, name]) => check(name, g.members.includes(id), (on) => { g.members = on ? [...g.members, id] : g.members.filter((m) => m !== id); tell(); })));
  };
  fill(); tell();
  return h('div', { class: 'f' }, count, h('input', { type: 'search', placeholder: 'Search lights', 'aria-label': 'Search lights', oninput: (e) => fill(e.target.value) }), list);
}

/* ---- The list of settings ---- */

const SETTINGS = [
  ['Appearance', [['look', 'Theme', 'palette', lookSettings], ['music', 'Music', 'eighth-notes', musicSettings], ['idle', 'Screensaver and touch', 'moon', idleSettings]]],
  ['Connections', [['home', 'Home Assistant', 'house', homeSettings], ['spotify', 'Spotify', 'list-music', spotifySettings], ['discord', 'Discord', 'headset', discordSettings], ['tablet', 'iPad flight bag', 'plane', tabletSettings], ['claude', 'Claude', 'link', claudeSettings], ['plugins', 'Plugins', 'puzzle', pluginSettings]]],
  ['Features', [['groups', 'Light groups', 'lightbulb', groupsPanel], ['cameras', 'Cameras and doorbell', 'cctv', cameraSettings], ['today', 'Today', 'calendar', todaySettings], ['board', 'Soundboard', 'megaphone', boardSettings], ['flight', 'Flight', 'plane', flightSettings], ['crew', 'Crew and copilot', 'users', crewSettings]]],
  ['This app', [['screen', 'Screen and startup', 'monitor', screenSettings], ['app', 'Updates', 'refresh-cw', appSettings], ['backups', 'Backups', 'archive', backupsPanel]]],
];
let settingsTab = 'look', seek = '';
const everySetting = () => SETTINGS.flatMap(([, list]) => list);
const openSettings = (id) => { settingsTab = everySetting().some(([x]) => x === id) ? id : 'look'; seek = ''; view = 'settings'; panel.scrollTop = 0; draw(); };
function drawSettingsList() {
  const list = h('div', { class: 'names' });
  const fill = () => {
    const words = seek.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) { list.replaceChildren(...SETTINGS.flatMap(([name, rows]) => [h('h2', {}, name), ...rows.map(([id, n, ic]) => h('button', { type: 'button', class: `name${id === settingsTab ? ' on' : ''}`, 'aria-current': id === settingsTab, onclick: () => openSettings(id) }, icon(ic), n))])); return; }
    // Every label on every settings page can be found.
    const hits = everySetting().flatMap(([id, n, ic, make]) => { const at = h('div', {}, ...make().filter(Boolean)); return [n, ...new Set([...at.querySelectorAll('h2, .f > span:first-child, .check, .b')].map((x) => (x.firstChild?.nodeType === 3 && x.children.length ? x.firstChild.textContent : x.textContent).trim()))].filter((t) => t && words.every((w) => `${t} ${n}`.toLowerCase().includes(w))).map((t) => [id, n, ic, t]); });
    list.replaceChildren(...(hits.length ? hits.slice(0, 40).map(([id, n, ic, t]) => h('button', { type: 'button', class: 'name hit', onclick: () => { openSettings(id); flash(t); } }, icon(ic), h('span', {}, t, t === n ? null : h('small', {}, n)))) : [say('Nothing matches.')]));
  };
  fill();
  $('#names').replaceChildren(h('input', { type: 'search', value: seek, placeholder: 'Search settings', 'aria-label': 'Search settings', oninput: (e) => { seek = e.target.value; fill(); } }), list);
}
function flash(text) {
  const el = [...panel.querySelectorAll('h2, .f > span:first-child, .check, .b')].find((x) => x.textContent.trim().startsWith(text)), box = el?.closest('.f, .check, .b, section') || el;
  if (box) { box.scrollIntoView({ block: 'center' }); box.classList.add('flash'); setTimeout(() => box.classList.remove('flash'), 1600); }
}
const settingsPanel = () => { const [, name, , make] = everySetting().find(([id]) => id === settingsTab); return [title(name), ...make()]; };

function lookSettings() {
  takeMine(config.themes);
  const { look } = config, own = config.themes.find((t) => t.id === look.skin), color = (name, k) => block(name, colorBox(themeColor(config, k), (v) => { config.theme[k] = v; }, name));
  return [
    section('Theme', h('div', { class: 'themes' }, ...Object.entries(SKINS).map(([id, s]) => h('button', { type: 'button', class: `theme t-${id}`, 'aria-pressed': look.skin === id, onclick: () => { look.skin = id; changed(true); } }, themeCard(id, s), s.name)), h('button', { type: 'button', class: 'theme new', onclick: newTheme }, h('i', {}, icon('plus')), 'Make your own')),
      own ? null : h('div', { class: 'row wide' }, color('Background', 'bg'), color('Active', 'active'), color('Lights', 'light'), color('Flight', 'sim'), btn('Theme colors', () => { Object.assign(config.theme, STOCK); changed(true); }))),
    own ? themeMaker(own) : null,
    look.skin === 'glass' ? section('Glass', h('div', { class: 'two' }, slider('Background blur', look, 'blur', 10, 100), slider('Background darkness', look, 'shade', 0, 90)), slider('Button frost', look, 'frost', 0, 40, '%')) : null,
    section('Details', h('div', { class: 'two' }, own ? null : slider('Rounded corners', look, 'round', 0, 60), slider('Button glow', look, 'glow', 0, 150)),
      field('Animations', select([['full', 'Full'], ['light', 'Light'], ['off', 'Off']], config.motion, (v) => { config.motion = v; })),
      field('Mixer desk', select(Object.entries(DESKS), look.desk, (v) => { look.desk = v; })),
      look.skin === 'glass' ? null : check('Tint the Media page with the album color', look.albumTint, (v) => { look.albumTint = v; }), check('24-hour clock', look.clock24, (v) => { look.clock24 = v; })),
  ];
}
function musicSettings() {
  const v = config.visual, off = v.style === 'off';
  return [
    section('Visualizer', field('Style', select([['bars', 'Bars'], ['mirror', 'Mirrored bars'], ['wave', 'Wave'], ['dots', 'Dots'], ['ring', 'Ring'], ['off', 'Off']], v.style, (x) => { v.style = x; })),
      ...(off ? [] : [
        field('Where', select([['panel', 'Behind the song'], ['page', 'Behind the whole Media page'], ['all', 'Behind every page']], v.place, (x) => { v.place = x; })),
        h('div', { class: 'two' }, field('Color', select([['album', 'Match the album'], ['rainbow', 'Rainbow'], ['custom', 'My own color']], v.color, (x) => { v.color = x; })), v.color === 'custom' ? block('My color', colorBox(v.custom, (x) => { v.custom = x; }, 'My color')) : null),
        h('div', { class: 'two' }, slider('Number of bars', v, 'bars', 12, 96), slider('Sensitivity', v, 'boost', 30, 250, '%')), h('div', { class: 'two' }, slider('Brightness', v, 'bright', 20, 200, '%'), slider('Smoothness', v, 'smooth', 0, 95, '%')),
        ['bars', 'mirror'].includes(v.style) ? check('Show peak markers', v.peaks, (x) => { v.peaks = x; }) : null,
        check('Keep it running while Flight Simulator is open', v.sim, (x) => { v.sim = x; }),
        say(config.motion !== 'full' ? 'The visualizer only runs when Animations is set to Full.' : 'It moves on the deck itself, not in the preview here.'),
      ])),
    section('Playlist and queue', check('Show the playlist and what\'s up next on the Media page', config.look.queue, (x) => { config.look.queue = x; }), say('For Spotify, connect it once under Settings > Spotify. For Apple Music, the list can only be read while Playing Next is open in the Apple Music window.')),
    section('Songs', check('Look up lyrics when you open them', config.look.lyrics, (v2) => { config.look.lyrics = v2; }), say('Tap the cover on the Media page for lyrics. The song title and artist are sent to LRCLIB, a free lyrics library, only when you open them.'),
      check('Find Apple Music covers online when the app sends a blank one', config.look.findCovers, (x) => { config.look.findCovers = x; })),
  ];
}
let trySky = '';
function idleSettings() {
  const outside = config.saver.style === 'weather', { walls } = config.saver, others = info.displays.filter((d) => !d.deck);
  return [
    section('Screensaver', field('Start after', select([[0, 'Never'], [2, '2 minutes'], [5, '5 minutes'], [10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], ...([0, 2, 5, 10, 15, 30, 60].includes(config.saver.after) ? [] : [[config.saver.after, `${config.saver.after} minutes`]])], config.saver.after, (v) => { config.saver.after = Number(v); })),
      field('Style', select([['cover', 'Album cover and clock'], ['clock', 'Clock'], ['visualizer', 'Clock and visualizer'], ['weather', 'Weather behind glass'], ['lava', 'Lava lamp']], config.saver.style, (v) => { config.saver.style = v; })), check('Show seconds on the clock', config.saver.seconds, (v) => { config.saver.seconds = v; }), say('Touch the screen to wake it. It stays off while Flight Simulator is open.'),
      ...(outside ? [say('Follows the weather and the time of day outside. In the rain, drops stick to the glass and run down over the clock. Drag a finger over the wet glass to wipe it, and tap to wake the deck.'), slider('Water on the glass', config.saver, 'water', 0, 100, '%'), check('Show the hours ahead', config.saver.forecast, (v) => { config.saver.forecast = v; }), check('Show the real moon, meteor showers and New Year\'s fireworks', config.saver.events, (v) => { config.saver.events = v; }), field('Try out', select(SKIES_TO_TRY, trySky, (v) => { trySky = v; }))] : []),
      ...(config.saver.style === 'lava' ? [say('Drag a finger to stir the wax, and tap to wake the deck. The Lava lamp page on the deck lets you poke it too.'), field('Colors', select([['deck', 'Match the deck'], ['ember', 'Red and orange'], ['violet', 'Violet and pink'], ['ocean', 'Blue and mint'], ['lime', 'Green and yellow'], ['gold', 'Gold on blue']], config.saver.lava, (v) => { config.saver.lava = v; }))] : []),
      h('div', { class: 'row' }, btn('Preview on the deck', async () => { await saveNow(); api.previewSaver(outside ? trySky : ''); }, '', 'eye'))),
    section('On your normal screens', say('The weather behind glass can fill your other screens too. It follows the same weather settings as the one on the deck.'),
      field('Start after', select([[0, 'Never'], ...[2, 5, 10, 15, 30, 60].map((n) => [n, n === 60 ? '1 hour' : `${n} minutes`]), ...([0, 2, 5, 10, 15, 30, 60].includes(walls.after) ? [] : [[walls.after, `${walls.after} minutes`]])], walls.after, (v) => { walls.after = Number(v); })),
      ...(others.length > 1 ? others.map((d) => check(d.label, !walls.skip.includes(d.id), (on) => { walls.skip = on ? walls.skip.filter((id) => id !== d.id) : [...walls.skip, d.id]; })) : []),
      say('It starts when you have not used the mouse, the keyboard or the deck for that long. It stays away during a flight, a Discord call, a video, or a program that fills the screen. Move the mouse or press a key to come back. If Windows turns your screens off sooner than this, you will not see it.'),
      outside ? null : field('Try out', select(SKIES_TO_TRY, trySky, (v) => { trySky = v; })),
      h('div', { class: 'row' }, btn('Preview on your screens', async () => { await saveNow(); if (!await api.previewWalls(trySky)) note('There is no other screen to show it on.'); }, '', 'eye')), h('p', { class: 'msg', id: 'note' })),
    section('Gestures', check('Use two-finger gestures', config.gestures, (v) => { config.gestures = v; }), say('With two fingers on a button page: slide up or down for volume, swipe left or right to change the song, and hold still to mute or unmute.')),
    section('Tap sounds', check('Click when a button is touched', config.sounds.taps, (v) => { config.sounds.taps = v; }), slider('Loudness', config.sounds, 'volume', 0, 100, '%')),
  ];
}
function boardSettings() {
  const b = config.board, cable = h('p', { class: 'msg' }, 'Looking for the virtual cable…');
  const step = (n, text, button) => h('div', { class: 'todo' }, h('b', {}, String(n)), h('div', {}, text, button || ''));
  navigator.mediaDevices.enumerateDevices().then((all) => { const found = all.some((d) => d.kind === 'audiooutput' && /cable input/i.test(d.label)); cable.textContent = found ? 'The virtual cable is installed. Join a call and tap a sound.' : 'No virtual cable found on this PC yet.'; cable.className = `msg ${found ? 'good' : ''}`; }).catch(() => {});
  return [
    section('Your sounds', say('Open the soundboard from the Discord or Mixer page. Put your clips in one folder and pick it here. Each one gets a pad named after its file. MP3, WAV, OGG, M4A, FLAC, AAC, OPUS and WEBM work.'),
      h('div', { class: 'join' }, h('input', { readOnly: true, value: b.dir, placeholder: 'No folder yet', 'aria-label': 'Folder with sounds' }), btn('Pick a folder', async () => { const r = await api.board('folder'); if (r?.dir) { b.dir = r.dir; changed(true); await saveNow(); note(r.count ? `Found ${r.count} ${r.count === 1 ? 'sound' : 'sounds'}.` : 'There are no sounds in that folder yet.', r.count > 0); } })),
      check('Show the sounds that came with the deck', b.starters, (on) => { b.starters = on; }), slider('Loudness on this PC', b, 'level', 0, 100, '%'), h('p', { class: 'msg', id: 'note' })),
    section('In a Discord call', check('Let the call hear my sounds', b.discord, (on) => { b.discord = on; }, true), ...(!b.discord ? [] : [
      say('Discord only listens to microphones, so this needs a free virtual cable from VB-Audio. While a sound plays, the deck switches Discord to the cable, sends your voice and the sound through it, and then switches your microphone back.'),
      step(1, 'Download VB-CABLE, run its setup as administrator and restart the PC.', h('div', { class: 'row' }, btn('Open the page', () => api.board('cable'), '', 'globe'))),
      step(2, 'Windows may switch your speakers or microphone to the cable afterwards. If so, set them back in Windows Settings, under Sound.'),
      step(3, 'Connect Discord in Settings, under Discord, if you have not yet.'), cable, slider('Loudness in the call', b, 'call', 0, 100, '%')])),
  ];
}
function homeSettings() {
  const token = h('input', { type: 'password', placeholder: info.hasToken ? 'Saved. Paste a new one to replace it' : 'Paste the token here', autocomplete: 'off' });
  const url = h('input', { value: config.ha.url, placeholder: 'http://192.168.0.10:8123' });
  return [
    section('Home Assistant', field('Address', url), field('Long-lived access token', token),
      say('In Home Assistant, open your profile (bottom left), then Security, then create a long-lived access token. It is stored encrypted for your Windows account.'),
      h('div', { class: 'row' }, btn('Connect', async () => { await saveNow(); const err = await api.setToken(url.value, token.value); config.ha.url = url.value.trim(); if (token.value) info.hasToken = !err; token.value = ''; if (err) haNote(err, 'bad'); }, 'main')),
      h('p', { id: 'ha', class: 'msg' })),
    section('Weather', sensors?.weathers.length ? field('Comes from', select([['', 'First one found'], ...sensors.weathers.map((w) => [w.id, w.name])], config.ha.weather, (v) => { config.ha.weather = v; })) : say('Weather comes from Home Assistant. Once it is connected, you can choose the source here.'),
      check('Check for rain every 5 minutes', config.liveWeather, (v) => { config.liveWeather = v; }), say('Home Assistant often gets news only once an hour. This also looks at the rain radar from RainViewer and at Open-Meteo, so the deck and the weather screensaver follow what is outside. RainViewer only hears which map tile you are on. Open-Meteo gets your home\'s place from Home Assistant, rounded to about 10 km.')),
  ];
}
// Cameras, doorbells, calendars and lists in Home Assistant, read when first needed.
let home = null, homeAsked = false;
function readHome() { if (homeAsked) return; homeAsked = true; api.house('sources').then((r) => { homeAsked = false; home = r?.cameras ? r : { cameras: [], bells: [], people: [], calendars: [], todos: [] }; draw(); }); }
function todaySettings() {
  if (!home) { readHome(); return [say('Reading Home Assistant…')]; }
  const { today } = config, linked = status.ha.status === 'connected', of = (list, none) => [['', none], ...list.map((e) => [e.id, e.name])];
  const row = (p) => {
    const redraw = () => { changed(); }, number = input(p.number, (v) => { p.number = v; }, { placeholder: 'Tracking number', 'aria-label': 'Tracking number', autocomplete: 'off' });
    return h('div', { class: 'parcel' }, input(p.name, (v) => { p.name = v; }, { placeholder: 'What is it?', 'aria-label': 'Name' }), number, input(p.due, (v) => { p.due = v; redraw(); }, { type: 'date', 'aria-label': 'Expected on' }),
      btn('Remove', () => { config.packages = config.packages.filter((x) => x !== p); changed(true); }, 'warn', 'trash'));
  };
  return [
    section('Packages', ...config.packages.map(row), h('div', { class: 'row' }, btn('Add a package', () => { config.packages.push({ id: Date.now().toString(36), name: '', number: '', due: '' }); changed(true); }, 'main', 'plus')),
      say('Type in the date you expect it, because the deck does not check delivery progress itself. Tapping a package on the deck opens its tracking page. If Home Assistant tracks packages for you, with 17TRACK or Mail and Packages, its counts show up too.')),
    section('Morning screen', check('Show my day when I first sit down in the morning', today.on, (v) => { today.on = v; }), say('It opens once a day between 4 AM and 3 PM, after the PC has been left alone for two hours. It stays away while Flight Simulator is open.'),
      ...(!linked ? [say('Connect Home Assistant to add your calendar and to-dos.')] : [
        home.todos.length ? field('To-do list', select(of(home.todos, 'None'), today.todo, (v) => { today.todo = v; })) : say('Home Assistant has no to-do lists yet.'),
        ...(home.calendars.length ? [h('p', {}, 'Calendars'), ...home.calendars.map((c) => check(c.name, !today.skip.includes(c.id), (on) => { today.skip = on ? today.skip.filter((x) => x !== c.id) : [...today.skip, c.id]; }))] : [say('Home Assistant has no calendars yet.')]),
        say('To add yours, open Settings, then Devices & services in Home Assistant, and add Google Calendar, or Remote Calendar with an iCal link.')]),
      h('div', { class: 'row' }, btn('Show it on the deck', async () => { await saveNow(); api.house('morning'); }, '', 'sunrise'))),
  ];
}
function cameraSettings() {
  if (!home) { readHome(); return [say('Reading Home Assistant…')]; }
  const { door } = config, linked = status.ha.status === 'connected', of = (list, none) => [['', none], ...list.map((e) => [e.id, e.name])];
  return [
    section('Front door', ...(!linked || !home.cameras.length ? [say('Connect Home Assistant first. Its cameras show up here.')] : [
      check('Show the camera when someone rings', door.on, (v) => { door.on = v; }, true),
      field('Camera', select(of(home.cameras, 'None'), door.camera, (v) => { door.camera = v; })),
      ...(!door.on ? [] : [field('Doorbell', select(of(home.bells, 'None'), door.ring, (v) => { door.ring = v; })), field('Also when this sees someone', select(of(home.people, 'Off'), door.person, (v) => { door.person = v; })), check('Ring on the deck too', door.sound, (v) => { door.sound = v; })]),
      h('div', { class: 'row' }, btn('Try it on the deck', async () => { await saveNow(); const r = await api.house('ring'); note(r?.error || 'It is on the deck now.', !r?.error); }, 'main', 'play')), h('p', { class: 'msg', id: 'note' }),
      say('Video is smooth when Home Assistant can stream the camera. Otherwise you see about two pictures a second.')])),
    linked && home.cameras.length ? section('Camera wall', say('Hold the camera tile on Home, or tap All cameras while watching one.'),
      ...home.cameras.map((c) => check(c.name, !config.cameras.skip.includes(c.id), (on) => { config.cameras.skip = on ? config.cameras.skip.filter((x) => x !== c.id) : [...config.cameras.skip, c.id]; }))) : null,
  ];
}
function flightSettings() {
  const m = config.mood, all = Object.entries(status.entities).filter(([id]) => id.startsWith('light.')).map(([id, e]) => [id, e.name]).sort((a, b) => a[1].localeCompare(b[1]));
  const box = { get members() { return m.lights; }, set members(v) { m.lights = v; } };
  return [
    section('Map', field('SimBrief name or Pilot ID', input(config.flight.simbrief, (v) => { config.flight.simbrief = v.trim(); }, { placeholder: 'Your SimBrief username', autocomplete: 'off' })),
      say('When a flight starts, the deck gets your latest plan from SimBrief and draws it on the Map page. It sends only this name. Without SimBrief you can pick a destination on the map.')),
    section('Room lights', check('Let my lights follow the flight', m.on, (on) => { m.on = on; if (on && !m.lights.length) m.lights = [...new Set(config.pages.map((p) => p.fader).filter((f) => f.type === 'light').map((f) => f.entity))]; }, true),
      say('They dim at dusk, glow amber in the cruise and go back to how they were when you close the sim. A light you switch or change yourself during a flight is left alone.'),
      ...(!m.on ? [] : !all.length ? [say('Connect Home Assistant first to pick your lights.')] : [
        slider('Brightest', m, 'level', 10, 100, '%'), check('Pulse the lights when I land', m.flash, (on) => { m.flash = on; }), say('Three slow pulses, about one a second.'),
        lightList(box, all, 'Pick at least one light.'),
        h('div', { class: 'row' }, btn('Try it now', async () => { await saveNow(); note('Day, sunset, night, cruise, then a landing. About 20 seconds.', true); const r = await api.flight('demo'); note(r?.error || 'Done. Your lights are back to how they were.', !r?.error); }, 'main', 'play')), h('p', { class: 'msg', id: 'note' })])),
  ];
}
// The voices are read when the page is first opened, because Windows takes a second to list them.
let voices = null, voicesAsked = false;
function readVoices() { if (voicesAsked) return; voicesAsked = true; api.crew('voices').then((r) => { voicesAsked = false; voices = r?.windows ? r : { windows: [], eleven: [], key: false, error: '' }; if (settingsTab === 'crew') draw(); }); }
// Your own boarding music.
let trySong = null; // { id, a }
function stopSong() { if (!trySong) return; trySong.a.pause(); URL.revokeObjectURL(trySong.a.src); trySong = null; }
// Loads a song far enough to know that it can be played.
async function openSong(id) {
  const r = await api.crew('song', id); if (!r?.data) throw new Error(r?.error || 'That song is gone');
  const a = new Audio(URL.createObjectURL(new Blob([r.data])));
  await new Promise((ok, no) => { a.onloadedmetadata = ok; a.onerror = no; setTimeout(no, 15000); }).catch(() => { URL.revokeObjectURL(a.src); throw new Error('cannot be played'); });
  return a;
}
function boardingSettings(c) {
  const said = h('p', { class: 'msg', id: 'songs' }), tell = (text, good) => { const el = $('#songs'); if (el) { el.textContent = text; el.className = `msg ${good ? 'good' : 'bad'}`; } };
  const add = async () => {
    const r = await api.crew('add-songs'); if (!r || r.error) return tell(r?.error || 'That did not work.', false);
    if (!r.songs.length && !r.problems.length) return;
    tell('Checking the songs…', true);
    const good = []; for (const s of r.songs) try { const a = await openSong(s.id); URL.revokeObjectURL(a.src); good.push(s); } catch { r.problems.push(`${s.name} cannot be played. It may be copy-protected.`); }
    if (good.length) { config.crew.songs.push(...good); changed(true); await saveNow(); }
    tell([good.length ? `Added ${good.length} ${good.length === 1 ? 'song' : 'songs'}.` : '', ...r.problems].filter(Boolean).join(' '), !r.problems.length);
  };
  const row = (s, i) => {
    const on = trySong?.id === s.id, move = (by) => () => { c.songs.splice(i, 1); c.songs.splice(i + by, 0, s); changed(true); };
    return h('div', { class: 'song' }, h('span', { title: s.name }, s.name),
      h('button', { type: 'button', class: 'b', 'aria-label': `${on ? 'Stop' : 'Play'} ${s.name}`, onclick: async () => { stopSong(); if (!on) try { const a = await openSong(s.id); a.volume = Math.max(0.05, c.tune / 100); a.onended = () => { stopSong(); draw(); }; trySong = { id: s.id, a }; a.play(); } catch (e) { tell(`${s.name}: ${e.message}`, false); return; } draw(); } }, icon(on ? 'square' : 'play')),
      h('button', { type: 'button', class: 'b', 'aria-label': `Move ${s.name} up`, disabled: i === 0, onclick: move(-1) }, icon('arrow-up')), h('button', { type: 'button', class: 'b', 'aria-label': `Move ${s.name} down`, disabled: i === c.songs.length - 1, onclick: move(1) }, icon('arrow-down')),
      h('button', { type: 'button', class: 'b', 'aria-label': `Remove ${s.name}`, onclick: () => { if (on) stopSong(); c.songs.splice(i, 1); changed(true); toast(`Removed ${s.name}`, true); } }, icon('trash')));
  };
  return section('Boarding music', check('Play music at the gate and after landing', c.music, (on) => { c.music = on; }),
    c.songs.length ? h('div', { class: 'songs' }, ...c.songs.map(row)) : say('The deck plays its own music. Add yours to use that instead.'),
    h('div', { class: 'row' }, btn('Add songs', add, c.songs.length ? '' : 'main', 'plus')), said,
    c.songs.length > 1 ? check('Shuffle', c.shuffle, (on) => { c.shuffle = on; }) : null, slider('Loudness', c, 'tune', 0, 100, '%'),
    say('You can pick several files at once: MP3, WAV, OGG, M4A, FLAC, AAC, OPUS or WEBM. The deck keeps its own copy. It stays quiet while other music is playing.'));
}
function crewSettings() {
  if (!voices) readVoices();
  const c = config.crew, v = c.voices, all = voices || { windows: [], eleven: [], key: false, error: '' }, eleven = c.engine === 'eleven';
  const key = h('input', { type: 'password', autocomplete: 'off', placeholder: all.key ? 'Saved. Paste a new one to replace it' : 'Paste the key here' });
  const lines = { cabin: 'Ladies and gentlemen, welcome on board.', pilot: '80 knots.' };
  const hear = (who) => btn('Hear it', async () => { await saveNow(); note('One moment…', true); const r = await api.crew('sound', { who, text: lines[who] }); if (!r?.data) return note(r?.error || 'That voice did not work.', false); note(r.problem || 'Playing.', !r.problem); const url = URL.createObjectURL(new Blob([r.data])), a = new Audio(url); a.onended = () => URL.revokeObjectURL(url); a.volume = c.level / 100; a.play(); }, '', 'play');
  const pick = (label, who, slot, list, first) => field(label, h('div', { class: 'join' }, select([['', first], ...(v[slot] && !list.some((x) => x.id === v[slot]) ? [[v[slot], 'The one you picked']] : []), ...list.map((x) => [x.id, [x.name, x.gender, x.about].filter(Boolean).join(', ')])], v[slot], (id) => { v[slot] = id; }), hear(who)));
  return [
    section('Cabin crew', check('Make announcements during my flights', c.cabin, (on) => { c.cabin = on; }, true),
      say('They welcome your passengers, close the doors, brief them, react to the seat belt sign and say goodbye. With a route on the map they name your destination.')),
    boardingSettings(c),
    section('Copilot', check('Call out speeds, gear and flaps', c.copilot, (on) => { c.copilot = on; }), say('The Fenix A320 and PMDG 737 give the takeoff speeds by themselves once they are entered in the aircraft. For others, set V1 and VR on the Crew page. The copilot can also read the checklists: tap Read to me on a checklist page.')),
    section('Loudness', slider('Voices', c, 'level', 0, 100, '%'), null),
    section('Voices', field('Made by', select([['windows', 'Windows (free)'], ['eleven', 'ElevenLabs (your own account)']], c.engine, (x) => { c.engine = x; draw(); })),
      ...(!voices ? [say('Reading the voices…')] : !eleven ? [pick('Cabin crew', 'cabin', 'winCabin', all.windows, 'Automatic'), pick('Copilot', 'pilot', 'winPilot', all.windows, 'Automatic')] : [
        field('ElevenLabs API key', h('div', { class: 'join' }, key, btn(all.key ? 'Replace' : 'Connect', async () => { note('Checking the key…', true); const r = await api.crew('key', key.value); key.value = ''; if (r?.error) return note(r.error, false); voices = null; draw(); }, all.key ? '' : 'main'))),
        say('Create one on ElevenLabs\' website. It only needs access to Text to Speech, and Read access to Voices. It is stored encrypted for your Windows account and is only ever sent to ElevenLabs.'),
        h('div', { class: 'row' }, btn('Open the page', () => api.crew('portal'), '', 'globe'), all.key ? btn('Remove the key', async () => { await api.crew('forget'); c.engine = 'windows'; voices = null; draw(); }) : null),
        all.error ? say(all.error, 'bad') : null,
        ...(all.key && !all.error ? [pick('Cabin crew', 'cabin', 'cabin', all.eleven, 'Windows voice'), pick('Copilot', 'pilot', 'pilot', all.eleven, 'Windows voice'),
          field('Quality', select([['eleven_flash_v2_5', 'Quick, uses fewer credits'], ['eleven_multilingual_v2', 'Best sound, uses more credits']], c.model, (x) => { c.model = x; })),
          say('This uses your ElevenLabs credits. Every line is saved on this PC, so it is only paid for once. Lines that change with the flight, such as the destination and time, are made anew.')] : [])]),
      h('p', { class: 'msg', id: 'note' })),
  ];
}
function discordSettings() {
  const d = status.discord, id = h('input', { value: config.discord.id, placeholder: '18 or 19 digits', inputMode: 'numeric' });
  const step = (n, text, button) => h('div', { class: 'todo' }, h('b', {}, String(n)), h('div', {}, text, button || ''));
  return [
    section('Connect Discord', say('Discord only lets you control your own account through an application you create yourself. It is free, takes about two minutes, and is needed once.'),
      step(1, 'Open Discord\'s developer page, sign in, click New Application and give it any name.', h('div', { class: 'row' }, btn('Open the page', () => api.discord('portal'), '', 'globe'))),
      step(2, 'Open OAuth2 in the menu there. Turn on Public Client, add the redirect http://localhost, and save.'),
      step(3, 'Copy the Client ID from that same page and paste it here.', h('div', { class: 'join' }, id, btn('Use this ID', async () => { await saveNow(); const r = await api.discord('id', id.value); if (r.error) discordNote(r.error, 'bad'); else config.discord.id = id.value.trim(); }))),
      step(4, 'Sign in. Discord asks whether the application may control it. Choose Authorize.', h('div', { class: 'row' }, btn('Sign in', async () => { discordNote('Look at the Discord window to approve it…', ''); const r = await api.discord('login'); if (r.error) discordNote(r.error, 'bad'); }, 'main'), config.discord.id ? btn('Disconnect', () => api.discord('forget')) : null)),
      h('p', { id: 'discord', class: `msg ${d.status === 'ready' ? 'good' : d.status === 'error' ? 'bad' : ''}` }, discordLine())),
    section('Messages', check('Show Discord notifications on the deck', config.discord.notes, async (on) => {
      config.discord.notes = false;
      if (!on) { api.discord('notes', false); return; }
      await saveNow(); noteNote('Look at the Discord window to approve it…', '');
      const r = await api.discord('notes', true); config.discord.notes = !r.error; draw(); noteNote(r.error || 'On. The next notification slides in at the top of the deck.', r.error ? 'bad' : 'good');
    }), config.discord.notes ? check('Show what the message says', config.discord.words, (on) => { config.discord.words = on; }) : null,
      config.discord.notes && d.status === 'ready' && !d.notes ? say('Discord is connected, but it did not allow notifications for this application.', 'bad') : null,
      say('It shows what Discord would notify you about, and nothing is saved. Discord asks you once more before it allows this, and it may refuse for applications you made yourself. Everything else keeps working if it does.'), h('p', { class: 'msg', id: 'notes' })),
    say('The deck talks to the Discord app on this PC. It can see who is in your voice channel. It sees messages only if you turn on notifications here. Your sign-in is stored encrypted for your Windows account.'),
  ];
}
function spotifySettings() {
  const s = status.spotify, id = h('input', { value: config.spotify.id, placeholder: '32 letters and numbers', autocomplete: 'off', spellcheck: false });
  const step = (n, text, button) => h('div', { class: 'todo' }, h('b', {}, String(n)), h('div', {}, text, button || ''));
  return [
    section('Connect Spotify', say('This lets the Media page show which playlist is playing and what comes next. Spotify asks you to create your own free entry for it, once. You need Spotify Premium.'),
      step(1, 'Open Spotify\'s developer page, sign in and click Create app. Any name and description will do.', h('div', { class: 'row' }, btn('Open the page', () => api.spotify('portal'), '', 'globe'))),
      step(2, 'Under Redirect URIs add this address exactly, tick Web API if it asks which API you use, accept the terms and save.', h('div', { class: 'join' }, h('input', { value: 'http://127.0.0.1:4390/callback', readOnly: true, onfocus: (e) => e.target.select() }), btn('Copy', () => { navigator.clipboard.writeText('http://127.0.0.1:4390/callback').then(() => toast('Address copied'), () => {}); }))),
      step(3, 'Copy the Client ID from the page of your new app and paste it here. The Client secret is not needed.', h('div', { class: 'join' }, id, btn('Use this ID', async () => { await saveNow(); const r = await api.spotify('id', id.value); if (r.error) spotifyNote(r.error, 'bad'); else config.spotify.id = id.value.trim(); }))),
      step(4, 'Sign in. Your browser opens and Spotify asks whether the deck may see what you play and start songs. Choose Agree.', h('div', { class: 'row' }, btn('Sign in', async () => { spotifyNote('Look at your browser to approve it…', ''); const r = await api.spotify('login'); if (r.error) spotifyNote(r.error, 'bad'); }, 'main'), config.spotify.id ? btn('Disconnect', () => api.spotify('forget')) : null)),
      h('p', { id: 'spotify', class: `msg ${s.status === 'ready' ? 'good' : s.status === 'error' ? 'bad' : ''}` }, s.message || { ready: s.jump ? 'Connected.' : 'Connected. Sign in once more to let the deck jump straight to songs further down the list.', off: 'Not set up yet.', signin: 'Not signed in yet.' }[s.status])),
    say('The deck sees what you play and can start a song you tap in the list. It cannot change your playlists. Your sign-in is stored encrypted for your Windows account, and Spotify asks you to sign in again every six months.'),
  ];
}
function spotifyNote(text, cls) { const n = $('#spotify'); if (n) { n.textContent = text; n.className = `msg ${cls}`; } }
function noteNote(text, cls) { const n = $('#notes'); if (n) { n.textContent = text; n.className = `msg ${cls}`; } }
const discordLine = () => ({ ready: 'Connected.', off: 'Not set up yet.', connecting: 'Connecting…' })[status.discord.status] || status.discord.message;
function discordNote(text, cls) { const n = $('#discord'); if (n) { n.textContent = text; n.className = `msg ${cls}`; } }
function appSettings() {
  return [
    section('Updates', say(`This is version ${info.version}.`), check('Install updates automatically', config.update.auto, (v) => { config.update.auto = v; }), h('div', { class: 'row', id: 'update' }, ...updateRow(status.update)),
      field('GitHub repository', input(config.update.repo, (v) => { config.update.repo = v.trim(); }, { placeholder: 'owner/name' }))),
  ];
}
function screenSettings() {
  return [
    section('Display', field('Show the deck on', select([['', 'Portrait touch screen (automatic)'], ...info.displays.map((d) => [d.id, d.label])], config.display ?? '', (v) => { config.display = v ? Number(v) : null; })),
      check('Keep the deck above other windows', config.onTop, (v) => { config.onTop = v; }), check('Keep the mouse off the deck screen', config.keepMouseOut, (v) => { config.keepMouseOut = v; }), say('The mouse stops at the edge of the touch screen. Touch still works. It needs the deck on a screen of its own.'), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: info.startup, onchange: (e) => { info.startup = e.target.checked; api.setStartup(info.startup); } }), 'Start with Windows')),
    section('Startup animation', field('When the deck starts', select([['quiet', 'Power on, without sound'], ['sound', 'Power on, with sound'], ['off', 'Nothing']], config.startup, (v) => { config.startup = v; })),
      h('div', { class: 'row' }, btn('Play it on the deck', async () => { await saveNow(); api.previewStartup(); }, '', 'play')), say(config.motion !== 'full' ? 'It only plays when Animations is set to Full, under Settings > Theme.' : 'Touch the deck to skip it. It does not play while Flight Simulator is open.')),
  ];
}
let bag = null, bagSeen = -1; // the flight bag's address and devices, read again after every change
function tabletSettings() {
  const on = config.tablet.on;
  if (bagSeen !== (status.tablet || 0)) { bagSeen = status.tablet || 0; api.tablet('state').then((s) => { bag = s; if (view === 'settings' && settingsTab === 'tablet') draw(); }); }
  const ready = on && bag?.on && bag.urls.length;
  const code = h('div', { class: 'qr' }); if (ready) code.innerHTML = bag.codes[0];
  return [
    section('Connection', check('Let an iPad open the deck in its browser', on, async (v) => { config.tablet.on = v; await saveNow(); }, true),
      say('Shows the map, the cockpit pages, the live screens and your other deck pages on an iPad or another tablet. It works on your home Wi-Fi only, and a new device gets in only after you tap Allow on the deck.'),
      on && bag?.error ? say(bag.error, 'bad') : null,
      on && bag?.on && !bag.urls.length ? say('This PC is not on a home network right now.', 'bad') : null,
      ready ? h('div', { class: 'scan' }, code, h('div', {}, h('p', {}, 'Point the iPad\'s camera at this code, or type the address into Safari:'), ...bag.urls.slice(0, 3).map((u) => h('b', {}, u.replace('http://', ''))))) : null,
      ready ? say('The first time, Windows may ask if Side Panel Deck may use the network. Allow it for private networks. For a full screen on the iPad, use Share, then Add to Home Screen, and connect once more from there.') : null),
    bag?.devices.length ? section('Devices', ...bag.devices.map((d) => h('div', { class: 'device' }, h('span', {}, d.name, h('small', {}, d.online ? 'Connected now' : `Added ${new Date(d.added).toLocaleDateString()}`)), btn('Remove', () => api.tablet('forget', d.id), 'warn', 'trash')))) : null,
    section('Live cockpit screens', say('The CDU, MCDU and ECAM show up by themselves. For the main flight displays, hold Right Alt in the sim and click a display. It opens in a window of its own, and the flight bag shows that window. Leave the window open, and do not minimize it. It may sit behind the sim or on another monitor.')),
  ];
}
function claudeSettings() {
  return [
    section('Connection', check('Let Claude connect to this deck', config.link, (v) => { config.link = v; }),
      say('Needs the Side Panel Deck extension in the Claude desktop app. Claude can then see the deck, read its log, change buttons, and press media, light, flight and app buttons. It works only on this PC and never shares your Home Assistant token.')),
  ];
}
function updateRow(u) {
  return [u.status === 'ready' ? btn('Restart and update', () => api.update('install'), 'main') : u.status === 'manual' ? btn('Open download page', () => api.updatePage(), 'main') : btn('Check now', async () => { await saveNow(); api.update('check'); }),
    say(u.message || '', u.status === 'error' ? 'bad' : ['ready', 'current'].includes(u.status) ? 'good' : '')];
}
function haNote(text, cls) { const n = $('#ha'); if (n) { n.textContent = text; n.className = `msg ${cls}`; } }
function haState() {
  const s = status.ha;
  haNote(s.status === 'connected' ? `Connected, ${Object.keys(status.entities).length} devices and scenes.` : s.status === 'connecting' ? 'Connecting…' : s.message || 'Not connected yet.', s.status === 'connected' ? 'good' : ['error', 'denied'].includes(s.status) ? 'bad' : '');
}

/* ---- Backups ---- */

const WHY = { auto: 'Saved by itself', manual: 'Saved by you', 'before-update': 'Before an update', 'before-restore': 'Before a restore', 'before-import': 'Before opening a file' };
function backupsPanel() {
  const list = h('div', { class: 'list tall' }, say('Reading…'));
  const fill = (rows) => list.replaceChildren(...(rows.length ? rows.map((b) => h('div', { class: 'back' }, h('div', {}, new Date(b.at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), h('small', {}, WHY[b.why] || b.why)),
    btn('Restore', async () => { await saveNow(); try { take(await api.restore(b.name)); toast('Backup restored', true); api.backups().then(fill); } catch { toast('That backup could not be read'); } }))) : [say('No backups yet. One is made by itself every 12 hours when you change something.')]));
  api.backups().then(fill);
  return [
    say('The last 20 copies of your pages, buttons and settings. Restoring one keeps your Home Assistant connection.'),
    h('div', { class: 'row' }, btn('Back up now', async () => { await saveNow(); fill(await api.backups(true)); }, 'main', 'archive')), list,
    section('Files', say('Save your layout as a file to keep it somewhere safe or use it on another PC. It holds everything on your buttons, including any text they type.'),
      h('div', { class: 'row' }, btn('Save layout as a file', async () => { await saveNow(); const f = await api.exportLayout(); if (f) toast(`Saved to ${f}`); }, '', 'download'),
        btn('Open a layout or page file', async () => {
          await saveNow();
          const r = await api.importLayout();
          if (r?.error) toast(r.error);
          if (r?.config) { take(r.config); toast('Layout opened', true); }
          if (r?.page) { r.page.id = newId(); config.pages.push(r.page); pageId = r.page.id; changed(true); toast(`${r.page.name} added`, true); }
        }, '', 'upload'))),
  ];
}
