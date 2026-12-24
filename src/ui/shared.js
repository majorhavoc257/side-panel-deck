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
// Album glass looks best with its own colors, so they stand in for any color still at its default.
const STOCK = { bg: '#06080b', active: '#38a8ff', sim: '#35e08a', light: '#ffb224' };
const GLASS = { bg: '#0a1216', active: '#ffffff', sim: '#ffffff', light: '#ffcf7a' };
const themeColor = (config, k) => (config.look.skin === 'glass' && config.theme[k].toLowerCase() === STOCK[k] ? GLASS[k] : config.theme[k]);

function applyLook(config) {
  const root = document.documentElement, { look } = config, set = (k, v) => root.style.setProperty(k, v);
  root.classList.toggle('glass', look.skin === 'glass');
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
  if (a.type === 'media' && a.key === 'MediaPlay') s.lit = !!status.media?.playing;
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
  if (!key) { el.innerHTML = svg('plus'); el.setAttribute('aria-label', 'Empty slot'); return el; }
  if (key.image?.startsWith('data:image/')) { const i = new Image(); i.src = key.image; i.alt = ''; i.draggable = false; el.append(i); }
  else el.innerHTML = svg(key.icon);
  const read = document.createElement('span'); read.className = 'read'; read.hidden = true;
  const label = document.createElement('span'); label.className = 'label'; label.textContent = key.label || '';
  label.hidden = !key.label;
  el.append(read, label);
  return el;
}

function paintKey(el, key, status) {
  if (!key) return;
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

function buildGrid(page, status) {
  const grid = document.createElement('div');
  grid.className = `grid ${page.columns > 3 ? 'cols4' : ''}`;
  grid.style.setProperty('--cols', page.columns); grid.style.setProperty('--rows', page.rows);
  for (let i = 0; i < page.columns * page.rows; i++) {
    const el = buildKey(page.keys[i]);
    el.dataset.slot = i;
    paintKey(el, page.keys[i], status);
    grid.append(el);
  }
  return grid;
}
