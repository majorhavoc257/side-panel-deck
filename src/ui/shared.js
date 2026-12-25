// Drawing a key and deciding whether it is lit. Used by the deck and the editor.
const svg = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ICONS['circle-dot']}</svg>`;
// Builds an element. Text goes in as text, so names from outside cannot turn into markup.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v; else if (k in el) el[k] = v; else el.setAttribute(k, v);
  }
  el.append(...kids.filter((k) => k !== null && k !== undefined));
  return el;
}
const rgb = (c) => `rgb(${c.join(' ')})`;

function applyStatus(status, patch) {
  const { changed, simValues, fenixValues, ...rest } = patch;
  Object.assign(status, rest);
  if (changed) for (const [id, s] of Object.entries(changed)) { if (s) status.entities[id] = s; else delete status.entities[id]; }
  if (simValues) Object.assign(status.sim.values, simValues);
  if (fenixValues) Object.assign(status.fenix.values, fenixValues);
}
// Each theme has its own colors. fg is there for the ones that write dark on light. They stand in for any color still at its default.
const STOCK = { bg: '#06080b', active: '#38a8ff', sim: '#35e08a', light: '#ffb224' };
const SKINS = {
  glass: { name: 'Album glass', bg: '#0a1216', active: '#ffffff', sim: '#ffffff', light: '#ffcf7a' },
  midnight: { name: 'Midnight', ...STOCK },
  neon: { name: 'Neon sunset', bg: '#0d0524', active: '#ff3fb4', sim: '#2ff3e0', light: '#ff9d3c' },
  imperial: { name: 'Imperial console', bg: '#1a1b1c', active: '#e9eef0', sim: '#e9eef0', light: '#ff2a1f' },
  airbus: { name: 'Airbus cockpit', bg: '#4d6471', active: '#4fd8ff', sim: '#7dff9a', light: '#ffc24d' },
  lightgrid: { name: 'Light grid', bg: '#010304', active: '#35d6f5', sim: '#35d6f5', light: '#ff4a1c' },
  hifi: { name: 'Vintage hi-fi', bg: '#1a100a', active: '#ffb04a', sim: '#ffd08a', light: '#ffb04a' },
  race: { name: 'Race car', bg: '#131415', active: '#ffd400', sim: '#ffd400', light: '#ff9d1c' },
  blueprint: { name: 'Blueprint', bg: '#12408f', active: '#ffffff', sim: '#ffffff', light: '#ffe27a' },
  pocket: { name: 'Pocket game', bg: '#9bbc0f', active: '#0f380f', sim: '#0f380f', light: '#306230', fg: '#0f380f' },
  paper: { name: 'Ink on paper', bg: '#f5f6f4', active: '#ff5f8f', sim: '#20277f', light: '#ffb627', fg: '#20277f' },
  starship: { name: 'Starship', bg: '#000000', active: '#ffb066', sim: '#8fb2ff', light: '#ffcf70' },
  departures: { name: 'Departures board', bg: '#0b0c0d', active: '#ffc800', sim: '#ffc800', light: '#ffc800' },
  magma: { name: 'Magma', bg: '#0c0706', active: '#ff5a14', sim: '#ffb22e', light: '#ff9a1f' },
  comic: { name: 'Comic book', bg: '#ffd83d', active: '#ff3b30', sim: '#1160d0', light: '#ffe14a', fg: '#111111' },
  bricks: { name: 'Toy bricks', bg: '#1d6fd1', active: '#e3262e', sim: '#ffd93b', light: '#ffd93b' },
};
// The mixer has a desk for each theme. Album glass comes with the dark metal one; the frosted one can be picked.
const DESKS = { auto: 'Match the theme', metal: 'Dark metal', ...Object.fromEntries(Object.entries(SKINS).map(([id, s]) => [id, s.name])), glass: 'Frosted glass' };
const deskOf = ({ skin, desk }) => (desk !== 'auto' ? desk : skin === 'glass' ? 'metal' : skin);
const themeColor = (config, k) => (config.theme[k].toLowerCase() === STOCK[k] ? SKINS[config.look.skin][k] : config.theme[k]);

function applyLook(config) {
  const root = document.documentElement, { look } = config, set = (k, v) => root.style.setProperty(k, v);
  for (const s of Object.keys(SKINS)) root.classList.toggle(s, look.skin === s);
  root.dataset.desk = deskOf(look);
  for (const k of Object.keys(STOCK)) set(`--${k}`, themeColor(config, k));
  set('--round', look.round / 10); set('--glow', look.glow / 100);
  set('--blur', look.blur / 100); set('--shade', look.shade / 100); set('--frost', `${look.frost}%`);
}

// Dark or white, whichever reads better on this color.
function inkOn(color) {
  const name = /^var\((--\w+)\)$/.exec(color)?.[1];
  const c = name ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : color;
  const [r, g, b] = c[0] === '#' ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : (c.match(/[\d.]+/g) || [255, 255, 255]).map(Number);
  return r * 0.3 + g * 0.59 + b * 0.11 > 125 ? '#10181c' : '#fff';
}

function keyState(key, status) {
  const a = key.action || {};
  const s = { color: 'var(--active)', lit: false, gone: false, level: 1, read: null };
  if (a.type === 'mute') s.lit = !!(a.target === 'input' ? status.mic : status.audio)?.muted;
  if (a.type === 'media') s.lit = !!({ MediaPlay: status.media?.playing, Shuffle: status.media?.shuffle, Repeat: /^(track|list)$/i.test(status.media?.repeat) }[a.key]);
  if (a.type === 'output' && a.id) { const o = status.pc.outputs.find((x) => x.id === a.id); s.lit = !!o?.on; s.gone = !o && status.pc.outputs.length > 0; }
  if (a.type === 'discord') {
    const d = status.discord;
    s.gone = d.status !== 'ready' || (a.act === 'leave' && !d.channel);
    s.lit = !s.gone && !!{ mute: d.mute || d.deaf, deafen: d.deaf, join: !!d.channel && d.channel.id === a.channel }[a.act];
    if (a.act !== 'join') s.color = '#ff6b5e';
  }
  if (a.type === 'chase') {
    const c = status.chase;
    s.color = 'var(--sim)'; s.gone = !c.ready;
    s.lit = c.ready && !!{ view: a.view === c.view || (!!a.name && c.views.find((v) => v.id === c.view)?.name === a.name && a.mode === c.mode), inside: c.mode === 0, outside: c.mode === 1, world: c.mode === 2, cinematic: c.cinematic, torch: c.torch }[a.act];
  }
  if (a.type === 'sound') s.lit = !!status.sounding?.has(a.file);
  if (a.type === 'ha') {
    const e = status.entities[a.entity];
    s.color = 'var(--light)';
    s.gone = !e || e.state === 'unavailable';
    if (e && !/^(scene|script)\./.test(a.entity)) {
      s.lit = ['on', 'playing', 'open'].includes(e.state);
      if (e.color && Math.max(...e.color) - Math.min(...e.color) > 40) s.color = rgb(e.color);
      if (e.brightness !== null) s.level = 0.35 + 0.65 * (e.brightness / 255);
    }
  }
  if (a.type === 'sim') {
    const c = SIM.byEvent[a.event] || {};
    s.color = c.caution ? 'var(--light)' : 'var(--sim)';
    s.gone = !status.sim.connected;
    s.lit = status.sim.connected && !!status.sim.values[c.on];
    if (c.show) s.read = SIM.format(c.show, status.sim.values[c.show]);
  }
  if (key.color) s.color = key.color;
  return s;
}

function buildKey(key) {
  const el = document.createElement('button');
  el.className = key ? 'key' : 'key empty';
  if (key?.show) { el.classList.add('widget', `w-${key.show.type}`); WIDGETS[key.show.type].build(el, key); return el; }
  if (!key) { el.innerHTML = svg('plus'); el.setAttribute('aria-label', 'Empty slot'); return el; }
  if (key.image?.startsWith('data:image/')) { const i = new Image(); i.src = key.image; i.alt = ''; i.draggable = false; el.append(i); }
  else el.innerHTML = svg(key.icon);
  const read = document.createElement('span'); read.className = 'read'; read.hidden = true;
  const label = document.createElement('span'); label.className = 'label'; label.textContent = key.label || '';
  label.hidden = !key.label;
  el.append(read, label);
  if (key.hold) el.classList.add('more');
  return el;
}

function paintKey(el, key, status) {
  if (!key) return;
  if (key.show) {
    el.style.setProperty('--c', key.color || 'var(--active)');
    if (key.color) el.style.setProperty('--ink', inkOn(key.color));
    WIDGETS[key.show.type].paint(el, key, status);
    return;
  }
  const s = keyState(key, status);
  el.style.setProperty('--c', s.color);
  el.style.setProperty('--level', s.level);
  if (s.lit) el.style.setProperty('--ink', inkOn(s.color));
  el.classList.toggle('lit', s.lit);
  el.classList.toggle('gone', s.gone);
  // The standard Play button turns into Pause while something plays. A custom icon or label is left alone.
  if (key.action?.key === 'MediaPlay' && key.icon === 'play' && !key.image && el.dataset.playing !== String(s.lit)) {
    el.dataset.playing = s.lit;
    el.querySelector('svg').outerHTML = svg(s.lit ? 'pause' : 'play');
    if (key.label === 'Play') el.querySelector('.label').textContent = s.lit ? 'Pause' : 'Play';
  }
  const read = el.querySelector('.read');
  read.hidden = s.read === null;
  if (s.read !== null && read.textContent !== s.read) read.textContent = s.read;
}

// Where every button goes. Wide and tall buttons cover empty slots, but never another button.
function layoutOf(page) {
  const { columns, rows, keys } = page, taken = new Set(), out = [];
  for (let slot = 0; slot < columns * rows; slot++) {
    if (taken.has(slot)) continue;
    const key = keys[slot], col = slot % columns, row = Math.floor(slot / columns);
    const free = (s) => !keys[s] && !taken.has(s);
    let w = 1, h = 1;
    if (key) {
      while (w < Math.min(key.w || 1, columns - col) && free(slot + w)) w++;
      const clear = (r) => Array.from({ length: w }, (_, i) => slot + r * columns + i).every(free);
      while (h < Math.min(key.h || 1, rows - row) && clear(h)) h++;
      for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) taken.add(slot + r * columns + c);
    }
    out.push({ slot, col, row, w, h });
  }
  return out;
}

function buildGrid(page, status) {
  const grid = document.createElement('div');
  grid.className = `grid ${page.columns > 3 ? 'cols4' : ''}`;
  grid.style.setProperty('--cols', page.columns); grid.style.setProperty('--rows', page.rows);
  for (const { slot, col, row, w, h: tall } of layoutOf(page)) {
    const el = buildKey(page.keys[slot]);
    el.dataset.slot = slot;
    el.style.gridArea = `${row + 1} / ${col + 1} / span ${tall} / span ${w}`;
    if (w > 1) el.classList.add('wide');
    if (tall > 1) el.classList.add('tall');
    grid.append(el);
  }
  return grid;
}
