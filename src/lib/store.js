const { cleanSongs } = require('./tunes');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { defaults, THEME, VISUAL, LOOK, SAVER, SOUNDS, UPDATE, CREW, MOOD, BOARD, DOOR, TODAY, A320_PAGE, B737_PAGE, HOME_PAGE, MIXER_PAGE, MAP_PAGE, DISCORD_PAGE, BOARD_PAGE, CAMERAS_PAGE, CHASE_PAGE, AIRPORT_PAGE, LAVA_PAGE, CREW_PAGE, PC_PAGE } = require('./defaults');
const { cleanPackages, isCamera } = require('./house');

const HEADERS = ['home', 'media', 'clock', 'sim', 'a320', 'b737', 'mixer', 'discord', 'map', 'board', 'cameras', 'chase', 'crew', 'airport', 'lava', 'plugin'];
// Settings that belong to this PC or this person. They stay out of layout files, and neither those nor Claude can change them.
const PRIVATE = ['link', 'tablet', 'ha', 'discord', 'spotify', 'update', 'flight', 'mood', 'board', 'door', 'today', 'packages', 'cameras', 'crew', 'keepMouseOut', 'display', 'liveWeather'];
const SKINS = ['glass', 'midnight', 'neon', 'imperial', 'airbus', 'lightgrid', 'hifi', 'race', 'blueprint', 'pocket', 'paper',
  'starship', 'departures', 'magma', 'comic', 'bricks',
  'cupertino', 'redmond', 'ereader', 'porcelain', 'skylight', 'ecar', 'launch'];
const DESKS = ['auto', 'metal', ...SKINS];
const SHOWS = ['clock', 'weather', 'cpu', 'gpu', 'ram', 'net', 'sensor', 'timer', 'stopwatch', 'song', 'landing', 'voice', 'pet', 'today', 'packages', 'camera'];
const FONTS = ['Figtree', 'Inter', 'Outfit', 'Hanken Grotesk', 'Albert Sans', 'Barlow', 'Barlow Condensed', 'Saira Condensed', 'Rajdhani', 'Oxanium', 'Teko', 'Antonio', 'Jost', 'Fredoka', 'Bricolage Grotesque', 'Literata', 'Architects Daughter', 'Jersey 10', 'B612'];
const MY_SKIN = /^my-[a-z0-9]{4,16}$/; // one made in the editor
const PLUGIN_SKIN = /^p-[a-z0-9-]{3,140}$/; // a theme from a plugin
const isAction = (a) => !!a && typeof a === 'object' && typeof a.type === 'string';

function cleanKey(k) {
  const { w, h, show, hold, ...rest } = k, out = rest;
  if (Number.isInteger(w) && w > 1) out.w = Math.min(6, w);
  if (Number.isInteger(h) && h > 1) out.h = Math.min(9, h);
  if (SHOWS.includes(show?.type)) {
    out.show = { type: show.type };
    if (typeof show.entity === 'string') out.show.entity = show.entity;
    if (typeof show.zone === 'string') out.show.zone = show.zone;
    if (show.type === 'timer') out.show.minutes = Math.min(1440, Math.max(0.25, Number(show.minutes) || 5));
  }
  if (isAction(hold)) out.hold = hold;
  return out;
}

// Every plugin button has an id of its own, because its plugin keeps settings by it.
function ownIds(pages) {
  const seen = new Set();
  const each = (a) => {
    if (a?.type === 'multi' && Array.isArray(a.steps)) return { ...a, steps: a.steps.map(each) };
    if (a?.type !== 'plugin') return a;
    let id = /^[\w-]{4,60}$/.test(a.id) ? a.id : `b${crypto.randomBytes(6).toString('hex')}`;
    const from = seen.has(id) ? id : a.from;
    while (seen.has(id)) id = `${id.slice(0, 50)}-2`;
    seen.add(id);
    return { type: 'plugin', plugin: String(a.plugin || ''), action: String(a.action || ''), name: String(a.name || '').slice(0, 80), id, ...(typeof from === 'string' ? { from } : {}) };
  };
  return pages.map((p) => ({ ...p, keys: Object.fromEntries(Object.entries(p.keys || {}).map(([s, k]) => [s, k && typeof k === 'object' ? { ...k, ...(k.action ? { action: each(k.action) } : {}), ...(k.hold ? { hold: each(k.hold) } : {}) } : k])) }));
}
// Fills gaps and clamps values so a hand-edited file cannot break the deck.
function clean(c) {
  if (!c || !Array.isArray(c.pages) || !c.pages.length) throw new Error('No pages in the deck file');
  const int = (v, lo, hi, d) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d);
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const v = { ...VISUAL, ...c.visual }, k = { ...LOOK, ...c.look }, saver = { ...SAVER, ...c.saver }, sounds = { ...SOUNDS, ...c.sounds }, board = { ...BOARD, ...c.board };
  const door = { ...DOOR, ...c.door }, today = { ...TODAY, ...c.today }, entity = (v, kinds) => (typeof v === 'string' && new RegExp(`^(${kinds})\\.\\w+$`).test(v) ? v : '');
  const seen = new Set();
  // Light groups. Their ids look like light.~x, which Home Assistant itself can never use.
  const groups = (Array.isArray(c.groups) ? c.groups : []).filter((g) => /^light\.~\w+$/.test(g?.id) && Array.isArray(g.members))
    .map((g) => ({ id: g.id, name: String(g.name || 'Group').slice(0, 40), members: [...new Set(g.members.filter((m) => /^light\.\w+$/.test(m)))] })).filter((g) => g.members.length);
  const lost = (entity) => String(entity).startsWith('light.~') && !groups.some((g) => g.id === entity); // of a deleted group
  const pages = c.pages.filter((p) => p?.header !== 'plugin' || /^[a-z0-9][a-z0-9.-]*\/[a-z0-9-]+$/.test(p.plugin));
  if (!pages.length) throw new Error('No pages in the deck file');
  const themes = (Array.isArray(c.themes) ? c.themes : []).filter((t, i, all) => MY_SKIN.test(t?.id) && all.findIndex((o) => o?.id === t.id) === i).slice(0, 40).map((t) => ({
    id: t.id, name: (typeof t.name === 'string' && t.name.trim().slice(0, 30)) || 'My theme', bg: hex(t.bg, '#10131f'), bg2: hex(t.bg2, '#2b2f5c'), tile: hex(t.tile, '#262a44'), text: hex(t.text, '#ffffff'), active: hex(t.active, '#7c8cff'), light: hex(t.light, '#ffc46b'), sim: hex(t.sim, '#6fe3c1'),
    back: pick(t.back, ['plain', 'fade', 'glow', 'grid', 'dots', 'stripes'], 'glow'), keys: pick(t.keys, ['flat', 'glass', 'outline', 'raised', 'glowing'], 'glass'), font: pick(t.font, FONTS, 'Figtree'), corner: int(t.corner, 0, 60, 24),
  }));
  return {
    version: 1,
    added: [...new Set((Array.isArray(c.added) ? c.added : []).filter((x) => typeof x === 'string'))], // pages a release brought in, so a deleted one stays deleted
    display: c.display ?? null,
    onTop: c.onTop !== false,
    keepMouseOut: c.keepMouseOut === true,
    liveWeather: c.liveWeather !== false,
    startup: pick(c.startup, ['quiet', 'sound', 'off'], 'quiet'),
    gestures: c.gestures !== false,
    link: c.link === true, // whether Claude may connect
    motion: ['full', 'light', 'off'].includes(c.motion) ? c.motion : 'full',
    theme: Object.fromEntries(Object.entries(THEME).map(([k, d]) => [k, hex(c.theme?.[k], d)])),
    visual: {
      style: pick(v.style, ['bars', 'mirror', 'wave', 'dots', 'ring', 'off'], VISUAL.style),
      place: pick(v.place, ['panel', 'page', 'all'], VISUAL.place),
      color: pick(v.color, ['album', 'rainbow', 'custom'], VISUAL.color),
      custom: hex(v.custom, VISUAL.custom),
      bars: int(v.bars, 12, 96, VISUAL.bars), boost: int(v.boost, 30, 250, VISUAL.boost),
      bright: int(v.bright, 20, 200, VISUAL.bright), smooth: int(v.smooth, 0, 95, VISUAL.smooth), peaks: v.peaks === true, sim: v.sim !== false,
    },
    themes,
    look: {
      skin: PLUGIN_SKIN.test(k.skin) || (MY_SKIN.test(k.skin) && themes.some((t) => t.id === k.skin)) ? k.skin : pick(k.skin, SKINS, LOOK.skin), desk: pick(k.desk, DESKS, LOOK.desk), blur: int(k.blur, 10, 100, LOOK.blur), shade: int(k.shade, 0, 90, LOOK.shade), frost: int(k.frost, 0, 40, LOOK.frost),
      round: int(k.round, 0, 60, LOOK.round), glow: int(k.glow, 0, 150, LOOK.glow), albumTint: k.albumTint !== false, clock24: k.clock24 === true, findCovers: k.findCovers !== false, lyrics: k.lyrics !== false, queue: k.queue !== false,
    },
    saver: { after: int(saver.after, 0, 240, SAVER.after), style: pick(saver.style, ['cover', 'clock', 'visualizer', 'weather', 'lava'], SAVER.style), lava: pick(saver.lava, ['deck', 'ember', 'violet', 'ocean', 'lime', 'gold'], SAVER.lava), water: int(saver.water, 0, 100, SAVER.water), forecast: saver.forecast !== false, seconds: saver.seconds !== false, events: saver.events !== false,
      walls: { after: int(saver.walls?.after, 0, 240, 0), skip: Array.isArray(saver.walls?.skip) ? saver.walls.skip.filter(Number.isFinite).slice(0, 12) : [] } },
    sounds: { taps: sounds.taps === true, volume: int(sounds.volume, 0, 100, SOUNDS.volume) },
    board: { dir: typeof board.dir === 'string' ? board.dir : '', starters: board.starters !== false, discord: board.discord !== false, level: int(board.level, 0, 100, BOARD.level), call: int(board.call, 0, 100, BOARD.call) },
    update: { repo: typeof c.update?.repo === 'string' ? c.update.repo.trim() : UPDATE.repo, auto: c.update?.auto !== false },
    tablet: { on: c.tablet?.on === true },
    ha: { url: String(c.ha?.url || ''), weather: /^weather\.\w+$/.test(c.ha?.weather) ? c.ha.weather : '' },
    discord: { id: /^\d{15,22}$/.test(c.discord?.id) ? c.discord.id : '', notes: c.discord?.notes === true, words: c.discord?.words !== false },
    spotify: { id: /^[0-9a-f]{32}$/i.test(c.spotify?.id) ? c.spotify.id : '' },
    chase: { spots: chaseSpots(c.chase?.spots) },
    crew: cleanCrew(c.crew),
    flight: { simbrief: typeof c.flight?.simbrief === 'string' && /^[\w.@ -]{1,60}$/.test(c.flight.simbrief.trim()) ? c.flight.simbrief.trim() : '' },
    mood: { on: c.mood?.on === true, lights: [...new Set((Array.isArray(c.mood?.lights) ? c.mood.lights : []).filter((l) => /^light\.~?\w+$/.test(l) && !lost(l)))], level: int(c.mood?.level, 10, 100, MOOD.level), flash: c.mood?.flash !== false },
    door: { on: door.on === true, camera: isCamera(door.camera) ? door.camera : '', ring: entity(door.ring, 'event|binary_sensor'), person: entity(door.person, 'binary_sensor'), sound: door.sound !== false },
    today: { on: today.on !== false, todo: entity(today.todo, 'todo'), skip: (Array.isArray(today.skip) ? today.skip : []).filter((x) => entity(x, 'calendar')) },
    packages: cleanPackages(c.packages),
    cameras: { skip: (Array.isArray(c.cameras?.skip) ? c.cameras.skip : []).filter(isCamera) }, // the ones that stay off the camera wall
    groups,
    pages: ownIds(pages).map((p, i) => {
      let id = String(p.id || `page${i}`);
      while (seen.has(id)) id += '_';
      seen.add(id);
      const columns = int(p.columns, 2, 6, 3), rows = int(p.rows, 2, 9, 6);
      return {
        id, name: String(p.name || 'Page').slice(0, 24), icon: p.icon || 'layout-grid',
        header: pick(p.header, HEADERS, 'clock'), ...(p.header === 'plugin' ? { plugin: p.plugin } : {}), columns, rows,
        fader: p.fader?.type === 'light' && p.fader.entity && !lost(p.fader.entity) ? { type: 'light', entity: p.fader.entity } : { type: 'volume' },
        ...(p.openWith ? { openWith: String(p.openWith).trim() } : {}), ...(p.follow ? { follow: String(p.follow).trim() } : {}), ...(p.hidden === true ? { hidden: true } : {}), ...(typeof p.group === 'string' && p.group.trim() ? { group: p.group.trim().slice(0, 16) } : {}),
        keys: Object.fromEntries(Object.entries(p.keys || {}).filter(([s, k]) => /^\d+$/.test(s) && k && typeof k === 'object' && !lost(k.action?.entity)).map(([s, k]) => [s, cleanKey(k)])),
      };
    }),
  };
}

// A page joins an existing deck once, so a deleted one stays deleted.
function join(c, page, at) {
  if (c.added.includes(page.id)) return;
  c.added.push(page.id);
  // A page of the same kind means the person already made one.
  if (page.header !== 'clock' && c.pages.some((p) => p.header === page.header)) return;
  if (c.pages.some((p) => p.id === page.id)) return;
  c.pages.splice(at, 0, structuredClone(page));
}
const after = (c, header) => { const i = c.pages.findIndex((p) => p.header === header); return i < 0 ? c.pages.length : i + 1; };
// For Discord, which gets its page when it is first connected.
function withDiscord(c) { const next = structuredClone(c); join(next, DISCORD_PAGE, after(next, next.pages.some((p) => p.header === 'mixer') ? 'mixer' : 'media')); return next; }
// One button that gets everything ready to fly, made from what this deck already has.
function addFly(c) {
  if (c.added.includes('fly')) return;
  c.added.push('fly');
  const home = c.pages.find((p) => p.header === 'home'), all = c.pages.flatMap((p) => Object.values(p.keys)).map((k) => k.action).filter(Boolean);
  const sim = all.find((a) => (a.type === 'app' && (/rungameid\/2537590/.test(a.id) || /^(Microsoft )?Flight Simulator 2024/i.test(a.name))) || (a.type === 'open' && /rungameid\/2537590/.test(a.target)));
  if (!home || !sim || home.rows >= 9) return;
  const plane = all.find((a) => a.type === 'app' && /fenix/i.test(a.name)), lights = [...new Set(c.pages.map((p) => p.fader).filter((f) => f?.type === 'light').map((f) => f.entity))].slice(0, 2);
  const steps = [sim, plane, ...lights.map((entity) => ({ type: 'ha', entity, service: 'turn_on', level: 35 })), { type: 'music', link: '' }, { type: 'page', page: 'map' }].filter(Boolean).map((s) => structuredClone(s));
  home.rows++;
  home.keys[(home.rows - 1) * home.columns] = { label: 'Fly', icon: 'plane-takeoff', w: home.columns, action: { type: 'multi', scene: true, steps } };
}
// The deck pet moves in on Home: next to a Fly button that has the row to itself, or in a row of its own.
function addPet(c) {
  if (c.added.includes('pet')) return;
  c.added.push('pet');
  const home = c.pages.find((p) => p.header === 'home');
  if (!home || c.pages.some((p) => Object.values(p.keys).some((k) => k.show?.type === 'pet'))) return;
  const pet = (w) => ({ label: '', icon: 'bird', action: null, show: { type: 'pet' }, ...(w > 1 ? { w } : {}) });
  const fly = Object.entries(home.keys).find(([slot, k]) => k.label === 'Fly' && k.action?.scene && k.w === home.columns && slot % home.columns === 0 && !k.h);
  if (fly && home.columns > 2) { delete fly[1].w; home.keys[Number(fly[0]) + 1] = pet(home.columns - 1); return; }
  if (home.rows >= 7) return;
  home.rows++;
  home.keys[(home.rows - 1) * home.columns] = pet(home.columns);
}
// The lava lamp takes no tab. A button on the PC page opens it.
function addLava(c) {
  if (c.added.includes('lava')) return;
  join(c, LAVA_PAGE, c.pages.length);
  const pc = c.pages.find((p) => p.id === 'pc' && p.rows < 7), lamp = c.pages.at(-1);
  if (!pc || lamp.header !== 'lava') return;
  pc.rows++;
  pc.keys[(pc.rows - 1) * pc.columns] = { label: 'Lava lamp', icon: 'lamp', action: { type: 'page', page: lamp.id }, w: pc.columns };
}
// A row on Home for the day ahead and packages. The place beside them is kept for the front door, once one is found.
function addToday(c) {
  if (c.added.includes('today')) return;
  c.added.push('today');
  const home = c.pages.find((p) => p.header === 'home');
  if (!home || home.rows >= 8 || c.pages.some((p) => Object.values(p.keys).some((k) => ['today', 'packages'].includes(k.show?.type)))) return;
  const first = home.rows++ * home.columns;
  home.keys[first] = { label: '', icon: 'calendar', action: null, show: { type: 'today' } };
  home.keys[first + 1] = { label: '', icon: 'package', action: null, show: { type: 'packages' } };
}
// The doorbell that Home Assistant turned out to have. Done once, so a person's own choice stays.
function withDoor(c, found) {
  const next = structuredClone(c);
  next.added.push('door');
  if (next.door.camera || next.door.ring) return next;
  next.door = { ...next.door, ...found, on: true };
  for (const p of next.pages) {
    const at = Number(Object.keys(p.keys).find((s) => p.keys[s].show?.type === 'packages')) + 1;
    if (at && at % p.columns && !p.keys[at]) { p.keys[at] = { label: 'Front door', icon: 'video', action: null, show: { type: 'camera' } }; break; }
  }
  return next;
}
function cleanCrew(c) {
  const v = { ...CREW, ...(c && typeof c === 'object' ? c : {}) }, int = (x, lo, hi, d) => (Number.isInteger(x) ? Math.min(hi, Math.max(lo, x)) : d), speed = (x) => (Number.isInteger(x) && x >= 60 && x <= 220 ? x : 0);
  const id = (x) => (/^[A-Za-z0-9]{10,40}$/.test(x) ? x : ''), name = (x) => (typeof x === 'string' ? x.slice(0, 80) : '');
  return { cabin: v.cabin !== false, music: v.music !== false, songs: cleanSongs(v.songs), shuffle: v.shuffle === true, copilot: v.copilot !== false, level: int(v.level, 0, 100, CREW.level), tune: int(v.tune, 0, 100, CREW.tune), v1: speed(v.v1), vr: speed(v.vr),
    engine: v.engine === 'eleven' ? 'eleven' : 'windows', model: v.model === 'eleven_multilingual_v2' ? v.model : CREW.model, voices: { cabin: id(v.voices?.cabin), pilot: id(v.voices?.pilot), winCabin: name(v.voices?.winCabin), winPilot: name(v.voices?.winPilot) } };
}
const FLYING = ['sim', 'map', 'a320', 'b737'];
// The flight pages share one tab, so the row at the bottom stays roomy.
function groupFlight(c) {
  if (c.added.includes('flight-tab')) return;
  c.added.push('flight-tab');
  const flying = c.pages.filter((p) => FLYING.includes(p.header) && !p.hidden && !p.group);
  if (flying.length > 1) for (const p of flying) p.group = 'Flight';
}
// Where views were dragged to on the plan, for each aircraft.
function chaseSpots(all) {
  const out = {};
  for (const [plane, spots] of Object.entries(all && typeof all === 'object' ? all : {}).slice(-40)) {
    const good = Object.entries(spots && typeof spots === 'object' ? spots : {}).filter(([id, at]) => id !== '__proto__' && Array.isArray(at) && at.length === 2 && at.every((n) => n >= 0 && n <= 1)).slice(0, 300);
    if (good.length && plane !== '__proto__') out[plane.slice(0, 60)] = Object.fromEntries(good.map(([id, at]) => [id.slice(0, 60), at.map((n) => Math.round(n * 1000) / 1000)]));
  }
  return out;
}
// Later flight pages go in with the ones that are there. ChasePlane's page comes last.
function addFlying(c, page, behind = FLYING) {
  const flying = c.pages.filter((p) => FLYING.includes(p.header) && !p.hidden), group = flying.find((p) => p.group)?.group, last = flying.filter((p) => behind.includes(p.header)).at(-1) || flying.at(-1);
  join(c, { ...page, ...(group ? { group } : {}) }, last ? c.pages.indexOf(last) + 1 : c.pages.length);
}
// Pages that came with a later release.
function addNewPages(c) {
  const before = c.added.length;
  join(c, A320_PAGE, after(c, 'sim'));
  join(c, MAP_PAGE, after(c, 'sim'));
  join(c, MIXER_PAGE, after(c, 'media'));
  join(c, HOME_PAGE, 0);
  join(c, PC_PAGE, c.pages.length);
  join(c, BOARD_PAGE, c.pages.length);
  join(c, CAMERAS_PAGE, c.pages.length);
  addFly(c);
  addPet(c);
  addToday(c);
  groupFlight(c);
  addFlying(c, B737_PAGE, ['a320']);
  addFlying(c, CHASE_PAGE);
  addFlying(c, CREW_PAGE);
  addFlying(c, AIRPORT_PAGE, ['map']);
  addLava(c);
  return c.added.length === before ? c : clean(c);
}

const KEEP = 20; // backups
class Store {
  constructor(dir) { this.dir = dir; this.file = path.join(dir, 'deck.json'); this.backups = path.join(dir, 'backups'); }
  load() {
    this.fresh = !fs.existsSync(this.file);
    if (this.fresh) return addNewPages(clean(defaults()));
    try {
      const saved = clean(JSON.parse(fs.readFileSync(this.file, 'utf8'))), had = saved.added.length;
      const next = addNewPages(saved);
      if (next.added.length !== had) this.backup('before-update'); // a release is about to add pages
      return next;
    } catch (e) {
      console.warn('deck.json could not be read, starting over:', e.message);
      fs.renameSync(this.file, this.file.replace('.json', `.broken-${Date.now()}.json`));
      return addNewPages(clean(defaults()));
    }
  }
  save(config) {
    fs.mkdirSync(this.dir, { recursive: true });
    const [latest] = this.list();
    if (!latest || Date.now() - latest.at > 12 * 3600e3) this.backup('auto'); // the layout as it was before this change
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(config, null, 2));
    fs.renameSync(this.file + '.tmp', this.file);
  }

  /* Backups are plain copies of deck.json, named <time>-<why>.json. */
  backup(why = 'manual') {
    try {
      if (!fs.existsSync(this.file)) return null;
      fs.mkdirSync(this.backups, { recursive: true });
      const name = `${Date.now()}-${why}.json`;
      fs.copyFileSync(this.file, path.join(this.backups, name));
      for (const old of this.list().slice(KEEP)) fs.rmSync(path.join(this.backups, old.name), { force: true });
      return name;
    } catch (e) { console.warn('Backup failed:', e.message); return null; }
  }
  list() {
    let names = [];
    try { names = fs.readdirSync(this.backups); } catch { return []; }
    return names.map((name) => { const m = /^(\d{13})-([\w-]+)\.json$/.exec(name); return m && { name, at: Number(m[1]), why: m[2] }; }).filter(Boolean).sort((a, b) => b.at - a.at);
  }
  read(name) {
    if (!this.list().some((b) => b.name === name)) throw new Error('That backup is gone');
    return clean(JSON.parse(fs.readFileSync(path.join(this.backups, name), 'utf8')));
  }
}
module.exports = { Store, clean, withDiscord, withDoor, addFly, addPet, addToday, groupFlight, PRIVATE };
