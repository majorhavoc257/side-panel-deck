const $ = (s, r = document) => r.querySelector(s);
const stage = $('#stage'), tabs = $('#tabs'), faderEl = $('#fader');
let config, status, version, current, view; // view: the page element on screen

const inTabs = () => config.pages.filter((p) => !p.hidden);
let backTo = null; // where a folder was opened from
let outside = null; // the last page seen that is not in a tab group
const lastIn = {}; // tab group -> its last page seen
// The tabs as they are now. Pages that share a group sit behind one tab, and opening it swaps the row for the group's own pages.
function tabList() {
  const all = inTabs(), here = pageOf(current)?.hidden ? backTo : current;
  const members = (p) => { const list = p?.group && !p.hidden ? all.filter((x) => x.group === p.group) : []; return list.length > 1 && list.length < all.length ? list : null; };
  const tab = (p) => ({ id: p.id, name: p.name, icon: p.icon, on: p.id === here });
  const inside = members(pageOf(here));
  if (inside) return [{ id: '~out', name: 'Back', icon: 'chevron-left', on: false }, ...inside.map(tab)];
  return all.filter((p) => !members(p) || members(p)[0] === p).map((p) => (members(p) ? { ...tab(p), id: `~in:${p.group}`, name: p.group } : tab(p)));
}
// The page a tab leads to.
function tabPage(id) {
  if (id === '~out') return pageOf(outside) ? outside : tabsOutside()[0]?.id;
  if (!id.startsWith('~in:')) return id;
  const list = inTabs().filter((p) => p.group === id.slice(4));
  return (list.find((p) => p.id === lastIn[id.slice(4)]) || list[0])?.id;
}
const tabsOutside = () => inTabs().filter((p) => !p.group || inTabs().filter((x) => x.group === p.group).length < 2);
const pageOf = (id) => config.pages.find((p) => p.id === id);
const calm = () => status.sim.connected; // the sim needs the graphics card more than we do
const motion = () => (window.PREVIEW || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'off' : config.motion);

/* ---- Headers ---- */

const HEADERS = {
  clock: '<div class="time"></div><div class="side"><b class="day"></b><span class="info"></span></div>',
  home: '<div class="hi"><div class="time"></div><b class="day"></b></div><button class="now"><i class="sky"></i><b class="temp"></b><span class="cond"></span></button><button class="strip"></button>',
  media: `<canvas></canvas><span class="mini time"></span><button class="art" aria-label="Lyrics">${svg('disc-3')}</button><div class="song"><div class="title"></div><div class="artist"></div></div>
    <div class="prog"><button data-song="Shuffle" aria-label="Shuffle">${svg('shuffle')}</button><span class="at"></span><div class="track"><i></i></div><span class="all"></span><button data-song="Repeat" aria-label="Repeat">${svg('repeat')}</button></div>`,
  sim: `<div class="nums"><div>Speed<b data-v="ias"></b></div><div>Heading<b data-v="hdg"></b></div><div>Altitude<b data-v="alt"></b></div><div>Climb<b data-v="vs"></b></div></div>
    <canvas class="tape"></canvas><div class="off">${svg('plane')}<span>Waiting for Flight Simulator</span></div>`,
};

const editButton = () => `<button class="edit" aria-label="Edit buttons">${svg('settings')}<small>${version}</small></button>`;
function buildPage(page) {
  if (COCKPITS.includes(page.header)) { const cockpit = buildCockpit(page, status); cockpit.cockpit.paint(); return cockpit; }
  if (page.header === 'mixer') return buildMixer(page);
  if (page.header === 'discord') return buildDiscord(page);
  if (page.header === 'map') return buildMap(page);
  if (page.header === 'board') return buildBoard(page);
  if (page.header === 'cameras') return buildWall(page);
  if (page.header === 'chase') return buildChase(page);
  if (page.header === 'crew') return buildCrew(page);
  if (page.header === 'airport') return buildAirport(page);
  if (page.header === 'lava') return buildLava(page);
  if (page.header === 'plugin') return buildPluginPage(page);
  const el = document.createElement('section');
  el.className = 'page';
  el.dataset.id = page.id;
  const head = document.createElement('header');
  head.className = page.header;
  head.innerHTML = HEADERS[page.header] + editButton();
  if (page.hidden) { head.classList.add('folder'); head.insertAdjacentHTML('afterbegin', `<button class="back" aria-label="Back">${svg('chevron-left')}</button>`); }
  el.append(head, buildGrid(page, status));
  if (page.header === 'media') el.append(buildQueue());
  paintHeader(el, page);
  return el;
}

const text = put;

let lampTest = false;
function paintHeader(el, page) {
  text($('.time', el), clockText());
  if (page.header === 'home') paintHome(el);
  if (page.header === 'clock') {
    text($('.day', el), new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }));
    const lights = Object.values(page.keys).filter((k) => k.action?.type === 'ha' && /^light\.\w/.test(k.action.entity)); // groups would count twice
    const on = lights.filter((k) => status.entities[k.action.entity]?.state === 'on').length;
    text($('.info', el), !lights.length ? (Object.keys(page.keys).length ? '' : 'Tap an empty square to add a button') : status.ha.status === 'connected' ? (on ? `${on} light${on > 1 ? 's' : ''} on` : 'All lights off')
      : status.ha.status === 'connecting' ? 'Connecting to Home Assistant' : status.ha.status === 'off' ? 'Tap the gear to connect Home Assistant' : 'Home Assistant is offline');
  }
  if (page.header === 'media') {
    const m = status.media;
    paintProgress(el); paintQueue(el);
    text($('.title', el), m?.title || 'Nothing playing');
    text($('.artist', el), (m?.artist || '').split(' — ')[0]); // Apple Music adds the album after a dash
    const art = $('.art', el);
    if (art.dataset.art !== (m?.art || '')) {
      art.dataset.art = m?.art || '';
      art.classList.remove('has');
      art.style.backgroundImage = '';
      if (m?.art) {
        const img = new Image(), src = m.art;
        img.onload = () => { if (art.dataset.art === src) { art.style.backgroundImage = `url("${src}")`; art.classList.add('has'); } };
        img.onerror = () => console.warn(`Album art did not load: ${src.slice(0, 60)} (${src.length} characters)`);
        img.src = src;
      }
    }
  }
  if (page.header === 'sim') {
    $('header', el).classList.toggle('live', status.sim.connected);
    if (status.sim.connected && !lampTest) {
      for (const b of el.querySelectorAll('[data-v]')) text(b, SIM.format(b.dataset.v, status.sim.values[b.dataset.v]));
      drawTape($('.tape', el), status.sim.values.hdg || 0);
    }
  }
}

function paintHome(el) {
  text($('.day', el), new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }));
  const w = status.weather, head = $('header', el);
  head.classList.toggle('plain', !w);
  if (!w) return;
  const key = JSON.stringify([w, config.look.clock24]);
  if (head.dataset.key === key) return;
  head.dataset.key = key;
  $('.sky', el).innerHTML = svg(sky(w.sky)[0]); text($('.temp', el), degrees(w.temp)); text($('.cond', el), sky(w.sky)[1]);
  const soon = w.hourly.length ? w.hourly.filter((f) => Date.parse(f.at) > Date.now() - 1800000).filter((_f, i) => i % 2 === 0).slice(0, 5) : w.daily.slice(0, 5);
  const name = (f) => (w.hourly.length ? new Date(f.at).toLocaleTimeString([], { hour: 'numeric', hourCycle: config.look.clock24 ? 'h23' : 'h12' }) : new Date(f.at).toLocaleDateString([], { weekday: 'short' }));
  $('.strip', el).replaceChildren(...soon.map((f) => { const i = h('i'); i.innerHTML = svg(sky(f.sky)[0]); return h('span', {}, h('small', {}, name(f)), i, h('b', {}, degrees(f.temp))); }));
}

/* ---- Song progress ---- */

let seeking = null; // seconds, while a finger is on the bar
function paintProgress(el = view) {
  const m = status.media, box = $('.prog', el);
  if (!box) return;
  box.classList.toggle('none', !m?.length);
  if (!m?.length) return;
  const at = seeking ?? songAt(m);
  $('.track i', box).style.transform = `scaleX(${at / m.length})`;
  text($('.at', box), songText(at)); text($('.all', box), songText(m.length));
  box.classList.toggle('fixed', !m.canSeek);
  for (const b of box.querySelectorAll('[data-song]')) { const v = m[b.dataset.song.toLowerCase()]; b.hidden = v === undefined; b.classList.toggle('on', v === true || /^(track|list)$/i.test(v)); }
}
function seekTo(s) { Object.assign(status.media, { position: s, at: Date.now() }); api.seek(s); paintProgress(); }
function seekFrom(e, done) {
  const r = $('.track', view).getBoundingClientRect(), m = status.media;
  if (!m?.length) return;
  seeking = Math.min(m.length - 1, Math.max(0, ((e.clientX - r.left) / r.width) * m.length));
  if (done) { seekTo(seeking); seeking = null; } else paintProgress();
}

function fit(canvas) {
  const w = Math.round(canvas.clientWidth * devicePixelRatio), h = Math.round(canvas.clientHeight * devicePixelRatio);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return canvas.getContext('2d');
}

function drawTape(canvas, hdg) {
  if (!canvas.clientWidth || canvas.dataset.hdg === hdg.toFixed(1)) return;
  canvas.dataset.hdg = hdg.toFixed(1);
  const g = fit(canvas), { width: w, height: h } = canvas, step = w / 60;
  const css = getComputedStyle(document.documentElement);
  g.clearRect(0, 0, w, h);
  g.textAlign = 'center'; g.font = `${h * 0.34}px B612`;
  for (let d = Math.floor(hdg - 32); d <= hdg + 32; d++) {
    if (d % 5) continue;
    const x = w / 2 + (d - hdg) * step, ten = d % 10 === 0, n = ((d % 360) + 360) % 360;
    g.fillStyle = ten ? css.getPropertyValue('--tape') || '#dfe6ec' : css.getPropertyValue('--tape2') || '#55616d';
    g.fillRect(x - 1, 0, 2, h * (ten ? 0.28 : 0.18));
    if (ten) g.fillText({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[n] || String(n / 10).padStart(2, '0'), x, h * 0.72);
  }
  g.fillStyle = css.getPropertyValue('--sim');
  g.beginPath(); g.moveTo(w / 2, h * 0.8); g.lineTo(w / 2 - h * 0.14, h); g.lineTo(w / 2 + h * 0.14, h); g.fill();
}

/* ---- Album colour and the visualizer ---- */

let artSeen;
function tint(src) {
  if (src === artSeen) return;
  artSeen = src;
  if (!src) { document.documentElement.style.setProperty('--art', 'var(--active)'); return; }
  const img = new Image();
  img.onerror = () => document.documentElement.style.setProperty('--art', 'var(--active)');
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = c.height = 20;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, 20, 20);
    const px = g.getImageData(0, 0, 20, 20).data;
    let r = 0, gr = 0, b = 0, sum = 0;
    for (let i = 0; i < px.length; i += 4) {
      const hi = Math.max(px[i], px[i + 1], px[i + 2]), lo = Math.min(px[i], px[i + 1], px[i + 2]);
      const weight = ((hi - lo) / 255) ** 2 * hi + 0.01; // favour vivid pixels
      r += px[i] * weight; gr += px[i + 1] * weight; b += px[i + 2] * weight; sum += weight;
    }
    const boost = 220 / Math.max(r / sum, gr / sum, b / sum, 1);
    document.documentElement.style.setProperty('--art', rgb([r, gr, b].map((v) => Math.min(255, Math.round((v / sum) * boost)))));
  };
  img.src = src;
}

// Album glass: the cover, blurred, fills the screen behind the buttons and cross-fades between songs.
let coverSeen;
function paintCover(src) {
  if (src === coverSeen) return;
  coverSeen = src;
  const box = $('#cover'), old = $('.on', box);
  if (!src) { old?.classList.remove('on'); return; }
  const img = new Image();
  img.onload = () => {
    if (coverSeen !== src) return;
    const c = document.createElement('canvas'); c.width = c.height = 64; // it gets blurred, so small is enough
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, 64, 64);
    const shot = g.getImageData(0, 0, 64, 64), px = shot.data;
    // Hold bright areas down, so the white text stays readable on any cover.
    for (let i = 0; i < px.length; i += 4) {
      const light = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255;
      if (light > 0.3) { const k = (0.3 + (light - 0.3) * 0.2) / light; px[i] *= k; px[i + 1] *= k; px[i + 2] *= k; }
    }
    g.putImageData(shot, 0, 0);
    const next = [...box.children].find((x) => !x.classList.contains('on'));
    next.style.backgroundImage = `url("${c.toDataURL()}")`;
    next.classList.add('on');
    old?.classList.remove('on');
  };
  img.src = src;
}

let analyser, bins, frame, levels = new Float32Array(40), peaks = new Float32Array(40), lastDraw = 0;
// Called once by the app at start-up. Sound is only measured, never stored.
window.listen = async () => {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    stream.getVideoTracks().forEach((t) => t.stop());
    if (!stream.getAudioTracks().length) return;
    const ctx = new AudioContext();
    analyser = ctx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.72;
    ctx.createMediaStreamSource(stream).connect(analyser);
    bins = new Uint8Array(analyser.frequencyBinCount);
    schedule();
  } catch (e) { console.warn('No system audio for the visualizer:', e.message); }
};

const spectrumCanvas = () => {
  const v = config.visual, header = pageOf(current)?.header;
  if (saving()) return !['clock', 'weather', 'lava'].includes(saverStyle) ? $('canvas', saverEl) : null;
  if (v.style === 'off' || COCKPITS.includes(header) || (v.place !== 'all' && header !== 'media')) return null;
  return v.place === 'panel' ? $('header.media canvas', view) : $('#backdrop');
};
const wantsSpectrum = () => analyser && motion() === 'full' && (!calm() || config.visual.sim) && spectrumCanvas();
function schedule() { if (!frame && wantsSpectrum()) frame = requestAnimationFrame(drawSpectrum); }
function clearCanvas(c) { if (c?.width) c.getContext('2d').clearRect(0, 0, c.width, c.height); }

function measure(n, v) {
  if (levels.length !== n) { levels = new Float32Array(n); peaks = new Float32Array(n); }
  analyser.smoothingTimeConstant = v.smooth / 100;
  analyser.getByteFrequencyData(bins);
  let top = 0;
  for (let i = 0; i < n; i++) {
    // Bars are spaced like pitch, from about 40 Hz to 12 kHz.
    const a = Math.floor(2 * Math.pow(260, i / n)), z = Math.max(a + 1, Math.floor(2 * Math.pow(260, (i + 1) / n)));
    let x = 0;
    for (let k = a; k < z; k++) x = Math.max(x, bins[k]);
    x = Math.min(1, (x / 255) * (v.boost / 100));
    levels[i] = x > levels[i] ? x : levels[i] * (0.7 + v.smooth * 0.0027);
    peaks[i] = Math.max(levels[i], peaks[i] - 0.012);
    top = Math.max(top, levels[i]);
  }
  return top;
}

// Each style draws the same levels (0 to 1) its own way. ink(i, level) sets color and strength.
const STYLES = {
  bars(g, w, h, n, ink, v) {
    const bw = w / n;
    for (let i = 0; i < n; i++) {
      const t = levels[i] * h * 0.92;
      ink(i, levels[i]); g.fillRect(i * bw + bw * 0.14, h - t, bw * 0.72, t);
      if (v.peaks) { ink(i, 1); g.fillRect(i * bw + bw * 0.14, h - peaks[i] * h * 0.92 - 4, bw * 0.72, 3); }
    }
  },
  mirror(g, w, h, n, ink, v) {
    const bw = w / n;
    for (let i = 0; i < n; i++) {
      const t = Math.max(2, levels[i] * h * 0.86);
      ink(i, levels[i]); g.fillRect(i * bw + bw * 0.14, (h - t) / 2, bw * 0.72, t);
      if (v.peaks) { const p = peaks[i] * h * 0.43 + 4; ink(i, 1); g.fillRect(i * bw + bw * 0.14, h / 2 - p, bw * 0.72, 3); g.fillRect(i * bw + bw * 0.14, h / 2 + p, bw * 0.72, 3); }
    }
  },
  wave(g, w, h, n, ink) {
    for (const [size, strength] of [[0.92, 0.25], [0.62, 0.7]]) {
      g.beginPath(); g.moveTo(0, h);
      let px = 0, py = h - levels[0] * h * size;
      g.lineTo(px, py);
      for (let i = 1; i < n; i++) {
        const x = (i / (n - 1)) * w, y = h - levels[i] * h * size;
        g.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2); px = x; py = y;
      }
      g.lineTo(w, py); g.lineTo(w, h); ink(n * 0.4, strength); g.fill();
    }
  },
  dots(g, w, h, n, ink) {
    const step = w / n, rows = Math.floor(h / step);
    for (let i = 0; i < n; i++) {
      const lit = Math.round(levels[i] * rows * 0.92);
      for (let r = 0; r < lit; r++) { ink(i, 0.25 + 0.75 * (r / rows)); g.beginPath(); g.arc((i + 0.5) * step, h - (r + 0.5) * step, step * 0.34, 0, 7); g.fill(); }
    }
  },
  ring(g, w, h, n, ink) {
    const r = Math.min(w, h) * 0.24, reach = Math.min(w, h) * 0.26;
    g.lineWidth = Math.max(2, (Math.PI * r) / n * 0.62); g.lineCap = 'round';
    for (let i = 0; i < n * 2; i++) {
      const k = i < n ? i : n * 2 - 1 - i, a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2, t = r + 2 + levels[k] * reach;
      ink(k, levels[k]); g.strokeStyle = g.fillStyle;
      g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); g.lineTo(w / 2 + Math.cos(a) * t, h / 2 + Math.sin(a) * t); g.stroke();
    }
  },
};

function drawSpectrum(now) {
  frame = 0;
  if (now - lastDraw < 30) return schedule(); // about 30 frames a second is plenty
  lastDraw = now;
  const canvas = wantsSpectrum();
  if (!canvas) return;
  const v = saving() ? { ...config.visual, style: saverStyle === 'visualizer' ? 'ring' : config.visual.style === 'off' ? 'wave' : config.visual.style } : config.visual;
  const n = v.bars, peak = measure(n, v);
  const g = fit(canvas), { width: w, height: h } = canvas;
  const color = v.color === 'custom' ? v.custom : getComputedStyle(document.documentElement).getPropertyValue('--art');
  const root = canvas.id === 'backdrop' ? 0.7 : 1; // calmer behind the buttons
  g.clearRect(0, 0, w, h);
  g.fillStyle = v.color === 'album' && color.includes('var') ? themeColor(config, 'active') : color;
  STYLES[v.style](g, w, h, n, (i, level) => {
    g.globalAlpha = Math.min(1, (0.18 + level * 0.5) * (v.bright / 100) * root);
    if (v.color === 'rainbow') g.fillStyle = `hsl(${(i / n) * 300} 90% 62%)`;
  }, v);
  g.globalAlpha = 1;
  // Silent: look again in a moment instead of drawing an empty picture at full rate.
  if (peak < 0.02) setTimeout(schedule, 400); else schedule();
}

/* ---- Painting ---- */

function paint() {
  const page = pageOf(current);
  if (!page || !view) return;
  document.body.dataset.header = page.header;
  document.body.classList.toggle('cockpit', COCKPITS.includes(page.header));
  paintSaver();
  if (view.cockpit) { view.cockpit.paint(); return; }
  document.body.classList.toggle('desked', !!view.mixer && pageOf(current).fader.type === 'volume'); // the desk's own knob takes the slider's place
  if (view.mixer) view.mixer.paint();
  if (view.discord) view.discord.paint();
  if (view.board) view.board.paint();
  if (view.wall) view.wall.paint();
  if (view.map) view.map.paint();
  if (view.chase) view.chase.paint();
  if (view.crew) view.crew.paint();
  if (view.airport) view.airport.paint();
  if (view.lava) view.lava.paint();
  if (view.plugin) view.plugin.paint();
  document.body.classList.toggle('playing', !!status.media?.playing);
  document.body.classList.toggle('tinted', config.look.albumTint);
  const canvas = spectrumCanvas(), live = !!wantsSpectrum();
  document.body.classList.toggle('see-through', live && canvas.id === 'backdrop');
  for (const c of [$('#backdrop'), $('header.media canvas', view)]) if (c && (c !== canvas || !live)) clearCanvas(c);
  document.body.classList.toggle('still', motion() === 'off');
  paintHeader(view, page);
  for (const el of view.querySelectorAll('.key')) paintKey(el, page.keys[el.dataset.slot], status);
  tint(status.media?.art || null);
  paintCover(config.look.skin === 'glass' ? status.media?.art || null : null);
  document.body.classList.toggle('drift', motion() === 'full' && !calm() && !!status.media?.playing);
  paintFader(page);
  schedule();
  window.afterPaint?.();
}

function paintTabs() {
  const list = tabList();
  tabs.innerHTML = '<i></i>'; tabs.dataset.key = JSON.stringify(list.map(({ on, ...t }) => t));
  tabs.classList.toggle('many', inTabs().length > 4); // the row keeps its height inside a group
  tabs.hidden = inTabs().length < 2 && !config.pages.some((p) => p.hidden);
  for (const p of list) {
    const b = document.createElement('button');
    b.innerHTML = svg(p.icon);
    b.append(h('span', {}, p.name));
    b.dataset.id = p.id;
    b.onpointerdown = () => show(tabPage(p.id));
    tabs.append(b);
  }
  markTab();
}
function markTab() {
  const list = tabList(), i = list.findIndex((p) => p.on);
  if (tabs.dataset.key !== JSON.stringify(list.map(({ on, ...t }) => t))) return paintTabs();
  const bar = $('i', tabs);
  bar.style.opacity = i < 0 ? 0 : 1;
  bar.style.width = `${100 / list.length}%`;
  bar.style.transform = `translateX(${i * 100}%)`;
  for (const b of tabs.querySelectorAll('button')) b.classList.toggle('on', b.dataset.id === list[i]?.id);
}

let sliding = [];
function show(id, { tell = true, from = 0 } = {}) {
  if (id === '~back') id = pageOf(backTo) ? backTo : inTabs()[0]?.id;
  const page = pageOf(id);
  if (!page) return;
  if (id === current && view) { if (from) view.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], { duration: 220, easing: 'ease-out' }); return; }
  letGo(); closeCard(); if (!['landing', 'scene'].includes(sheet?.kind)) closeSheet();
  if (page.hidden && !pageOf(current)?.hidden) backTo = current;
  const order = (x) => config.pages.findIndex((p) => p.id === x);
  const dir = order(id) > order(current) ? 1 : -1;
  for (const el of sliding) el.remove(); // a second change mid-slide starts clean
  sliding = [];
  const old = view;
  current = id;
  if (!page.hidden) { if (tabsOutside().includes(page)) outside = id; else lastIn[page.group] = id; }
  view = buildPage(page);
  stage.append(view);
  if (old) {
    const w = stage.clientWidth + 40;
    if (motion() === 'off') old.remove();
    else {
      const timing = { duration: 340, easing: 'cubic-bezier(.22, 1, .3, 1)' };
      sliding.push(old);
      old.animate([{ transform: `translateX(${from}px)`, opacity: 1 }, { transform: `translateX(${-dir * w}px)`, opacity: 0.4 }], { ...timing, fill: 'forwards' }).onfinish = () => old.remove();
      view.animate([{ transform: `translateX(${dir * w + from}px)` }, { transform: 'none' }], timing);
      if (motion() === 'full' && !calm()) {
        view.querySelectorAll('.key').forEach((k, i) => k.animate([{ transform: `translateX(${dir * 9}vw)` }, { transform: 'none' }],
          { duration: 380, delay: (dir > 0 ? i % page.columns : page.columns - 1 - (i % page.columns)) * 45, easing: 'cubic-bezier(.2, 1.3, .4, 1)', fill: 'backwards' }));
      }
    }
  }
  markTab();
  paint();
  if (tell) api.page(id);
}

/* ---- Touch effects ---- */

// Light runs outward from the finger across the neighbouring keys.
function shockwave(x, y, color) {
  if (motion() === 'off') return;
  const wide = motion() === 'full' && !calm();
  for (const el of view.querySelectorAll('.key')) {
    const r = el.getBoundingClientRect();
    const d = Math.hypot(x - (r.x + r.width / 2), y - (r.y + r.height / 2)) / innerWidth;
    const own = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    if (!own && (!wide || d > 0.8)) continue;
    const w = document.createElement('div');
    w.className = 'wave';
    w.style.setProperty('--w', color);
    w.style.setProperty('--x', `${x - r.left}px`); w.style.setProperty('--y', `${y - r.top}px`);
    el.prepend(w);
    w.animate([{ opacity: 0 }, { opacity: own ? 0.95 : 0.5 * (1 - d), offset: own ? 0.12 : 0.3 }, { opacity: 0 }],
      { duration: own ? 480 : 520, delay: own ? 0 : d * 420, easing: 'ease-out' }).onfinish = () => w.remove();
  }
}

// A cockpit lamp test: every light comes on, holds, then drops out to its real state.
function powerUp() {
  const page = pageOf(current);
  if (page?.header !== 'sim' || motion() === 'off') return paint();
  lampTest = true;
  paint();
  const el = view, nums = [...el.querySelectorAll('[data-v]')];
  const spin = setInterval(() => nums.forEach((b) => { b.textContent = '888'; }), 60);
  let turn = 0;
  const sweep = setInterval(() => drawTape($('.tape', el), (turn += 9) % 360), 33);
  const keys = [...el.querySelectorAll('.key')];
  keys.forEach((k, i) => {
    const lamp = document.createElement('div');
    lamp.className = 'lamp';
    k.prepend(lamp);
    const row = Math.floor(i / page.columns), col = i % page.columns;
    const on = (page.rows - row) * 85 + col * 25, off = 1250 + row * 110 + col * 25;
    lamp.animate([{ opacity: 0, offset: 0 }, { opacity: 0, offset: on / 2400 }, { opacity: 0.9, offset: (on + 60) / 2400 }, { opacity: 0.55, offset: (on + 110) / 2400 },
      { opacity: 0.85, offset: (on + 160) / 2400 }, { opacity: 0.85, offset: off / 2400 }, { opacity: 0, offset: (off + 180) / 2400 }, { opacity: 0, offset: 1 }],
    { duration: 2400 }).onfinish = () => lamp.remove();
  });
  setTimeout(() => { clearInterval(spin); clearInterval(sweep); lampTest = false; paint(); }, 1700);
}

/* ---- Touch ---- */

const ringEl = $('#ring');
const GUARDED = ['sleep', 'restart', 'shutdown']; // only with a press and hold
const guarded = (a) => a?.type === 'system' && GUARDED.includes(a.act);
function pressed(t, key) { // what a tap does
  const type = key.show?.type;
  if (type === 'timer' || type === 'stopwatch') { tapTimer(`${t.page}/${t.slot}`, key); paint(); return; }
  if (key.action) { api.key(t.page, t.slot, 'tap'); return; }
  if (type === 'song') api.act({ type: 'media', key: 'MediaPlay' });
  if (type === 'landing') openLandings();
  if (type === 'pet') petTap();
  if (type === 'today') openDay();
  if (type === 'packages') openPackages();
  if (type === 'camera') openCamera(key.show.entity);
  if (type === 'weather') openForecast();
  if (type === 'voice') { const p = config.pages.find((x) => x.header === 'discord'); if (p) show(p.id); else notice('Add a Discord page in the editor first.'); }
}
const touches = new Map(); // pointer id -> the press it started

function stopRepeat(t) { clearTimeout(t.wait); clearInterval(t.repeat); }
function finish(t) {
  stopRepeat(t);
  t.el?.classList.remove('down');
  ringEl.classList.remove('on');
  if (t.mode === 'hold' && t.sent) { api.key(t.page, t.slot, 'up'); t.sent = false; }
}
function letGo() { view?.cockpit?.release(); for (const t of touches.values()) { finish(t); t.dead = true; } }

stage.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  const t = { x: e.clientX, y: e.clientY, page: current };
  touches.set(e.pointerId, t);
  stage.setPointerCapture(e.pointerId);
  if (e.target.closest('.edit')) { t.edit = true; return; }
  if (e.target.closest('.track') && status.media?.canSeek) { t.seek = true; seekFrom(e); return; }
  t.go = e.target.closest('.back') ? () => show('~back') : e.target.closest('[data-song]') ? () => api.act({ type: 'media', key: e.target.closest('[data-song]').dataset.song })
    : e.target.closest('.upnext') ? tapQueue : e.target.closest('.art') ? openLyrics : e.target.closest('.now, .strip') ? openForecast : null;
  const el = e.target.closest('.key');
  if (!el) return;
  t.el = el; t.slot = el.dataset.slot;
  const key = pageOf(current).keys[t.slot];
  el.classList.add('down');
  if (!key) { t.mode = 'empty'; return; }
  t.mode = guarded(key.action) ? 'guard' : key.press || 'tap';
  tick();
  shockwave(e.clientX, e.clientY, getComputedStyle(el).getPropertyValue('--c'));
  if (t.mode === 'hold') { api.key(t.page, t.slot, 'down'); t.sent = true; }
  const second = key.hold ? () => api.key(t.page, t.slot, 'second') : key.show?.type === 'timer' || key.show?.type === 'stopwatch' ? () => { TIMERS.delete(`${t.page}/${t.slot}`); paint(); } : key.show?.type === 'camera' ? openWall : null;
  if (t.mode === 'guard' || (guarded(key.hold) && t.mode === 'tap')) {
    const r = el.getBoundingClientRect(), wait = t.mode === 'guard' ? 100 : 450;
    t.wait = setTimeout(() => {
      ringEl.style.left = `${r.left + r.width / 2}px`; ringEl.style.top = `${r.top + r.height / 2}px`; ringEl.classList.add('on');
      if (t.mode !== 'guard') t.repeated = true;
      t.wait = setTimeout(() => { ringEl.classList.remove('on'); t.repeated = true; shockwave(r.left + r.width / 2, r.top + r.height / 2, 'var(--light)'); api.key(t.page, t.slot, t.mode === 'guard' ? 'tap' : 'second'); }, 900);
    }, wait);
  } else if (t.mode === 'tap' && second) {
    t.wait = setTimeout(() => { t.repeated = true; el.classList.remove('down'); shockwave(e.clientX, e.clientY, 'var(--light)'); second(); }, 450);
  } else if (t.mode === 'tap' && key.action?.type === 'ha' && key.action.entity?.startsWith('light.')) {
    t.wait = setTimeout(() => { t.repeated = true; el.classList.remove('down'); openCard(key.action.entity); }, 450);
  }
  if (t.mode === 'repeat') {
    t.wait = setTimeout(() => { t.repeated = true; t.repeat = setInterval(() => api.key(t.page, t.slot, 'tap'), 90); }, 380);
  }
});

stage.addEventListener('pointermove', (e) => {
  const t = touches.get(e.pointerId);
  if (t?.seek) { seekFrom(e); return; }
  if (!t || t.dead || t.mode === 'hold' || t.repeated) return;
  const dx = e.clientX - t.x, dy = e.clientY - t.y;
  if (!t.swipe && Math.abs(dx) > innerWidth * 0.045 && Math.abs(dx) > Math.abs(dy) * 1.4) { finish(t); t.swipe = true; }
  if (t.swipe) { t.dx = dx; view.style.transform = `translateX(${dx}px)`; }
});

function end(e, cancelled) {
  const t = touches.get(e.pointerId);
  if (!t) return;
  touches.delete(e.pointerId);
  if (t.seek) { seekFrom(e, true); return; }
  const tapped = !cancelled && !t.dead && !t.swipe && Math.hypot(e.clientX - t.x, e.clientY - t.y) < innerWidth * 0.08;
  finish(t);
  if (t.swipe && !t.dead) {
    view.style.transform = '';
    const list = tabList(), i = list.findIndex((p) => p.on), to = list[i + (t.dx < 0 ? 1 : -1)];
    const next = pageOf(current).hidden ? pageOf(backTo) || inTabs()[0] : to && pageOf(tabPage(to.id));
    show(!cancelled && next && Math.abs(t.dx) > innerWidth * 0.14 ? next.id : current, { from: t.dx });
  } else if (tapped && t.edit) api.edit(t.page, null);
  else if (tapped && t.go) t.go();
  else if (tapped && t.mode === 'guard') { if (!t.repeated) notice('Press and hold for this one.'); }
  else if (tapped && t.mode === 'empty') api.edit(t.page, Number(t.slot));
  else if (tapped && t.el && t.mode !== 'hold' && !t.repeated) pressed(t, pageOf(t.page).keys[t.slot]);
}
stage.addEventListener('pointerup', (e) => end(e, false));
stage.addEventListener('pointercancel', (e) => end(e, true));
addEventListener('contextmenu', (e) => e.preventDefault());

/* ---- Fader ---- */

let drag = null, settle = 0, faderValue = 0;
function readFader(page) {
  if (page.fader.type === 'light') {
    const e = status.entities[page.fader.entity];
    return { value: e?.state === 'on' ? Math.round(((e.brightness ?? 255) / 255) * 100) : 0, name: e?.name || 'Light', icon: 'sun', color: 'var(--light)' };
  }
  return { value: status.audio ? status.audio.level : 0, name: status.audio?.muted ? 'Muted' : 'Volume', icon: status.audio?.muted ? 'volume-x' : 'volume-2', color: page.header === 'media' ? 'var(--art)' : 'var(--active)' };
}
function setFill(v) { faderValue = v; const fill = $('.fill', faderEl).style; fill.transform = `scaleX(${v / 100})`; fill.setProperty('--at', v / 100); text($('.value', faderEl), String(Math.round(v))); }
function paintFader(page) {
  const f = readFader(page);
  faderEl.style.setProperty('--c', f.color);
  const icon = $('.icon', faderEl);
  if (icon.dataset.icon !== f.icon) { icon.dataset.icon = f.icon; icon.innerHTML = svg(f.icon); }
  text($('.name', faderEl), f.name);
  if (!drag && Date.now() > settle) setFill(f.value);
}
let queued = null, lastSent = 0;
function sendFader(page, v) {
  const wait = 120 - (Date.now() - lastSent);
  clearTimeout(queued);
  if (wait > 0) { queued = setTimeout(() => sendFader(page, v), wait); return; }
  lastSent = Date.now();
  api.fader(page, v);
}
// Drags are relative, so a stray touch cannot jump the volume to full.
faderEl.addEventListener('pointerdown', (e) => { drag = { id: e.pointerId, x: e.clientX, start: faderValue, page: current }; faderEl.setPointerCapture(e.pointerId); faderEl.classList.add('drag'); });
faderEl.addEventListener('pointermove', (e) => {
  if (drag?.id !== e.pointerId) return;
  const v = Math.min(100, Math.max(0, drag.start + ((e.clientX - drag.x) / faderEl.clientWidth) * 100));
  if (Math.round(v) === Math.round(faderValue)) return;
  setFill(v); sendFader(drag.page, v);
});
for (const type of ['pointerup', 'pointercancel']) faderEl.addEventListener(type, () => { drag = null; settle = Date.now() + 1500; setTimeout(paint, 1600); faderEl.classList.remove('drag'); });

/* ---- Start ---- */

let noticeTimer;
function notice(m) { const n = $('#notice'); n.textContent = m; n.classList.add('show'); clearTimeout(noticeTimer); noticeTimer = setTimeout(() => n.classList.remove('show'), 4000); }
api.onNotice(notice);
let queuedPaint = 0, shownPages = '';
api.onStatus((patch) => {
  if (!status) return; // everything comes with the first load
  const boarded = (patch.fenix?.ready && !status.fenix.ready) || (patch.b737?.ready && !status.b737.ready);
  applyStatus(status, patch);
  if (patch.plugins) applyLook(config);
  if (boarded) setTimeout(() => { if (motion() !== 'off') view?.cockpit?.lightTest(); }, 700); // after the page has opened
  if (!queuedPaint) queuedPaint = requestAnimationFrame(() => { queuedPaint = 0; paint(); });
});
api.onPage((id) => show(id, { tell: id === '~back' }));
api.onPeaks((p) => view?.mixer?.meters(p));
api.onSound(playSound);
api.onSaver(previewSaver);
api.onStartup(() => { wake(); closeSheet(); closeCard(); playStartup(true); });
api.onNote(showNote);
api.onDoor(onDoor);
api.onPluginPage((m) => view?.plugin?.hear(m));
api.onMorning(() => { if (sheet && sheet.kind !== 'day') return; wake(); closeCard(); openDay(true); });
api.onScene(showScene);
api.onGuest(askGuest);
api.onCrew(hearCrew);
api.onLanded((l) => { if (sheet?.kind !== 'landing') openLandings(l); });
api.onPowerUp(powerUp);
api.onConfig((c) => {
  config = c;
  applyLook(c); tunesChanged(); duck();
  if (JSON.stringify(c.pages) === shownPages && view) { paint(); return; } // only the look changed
  shownPages = JSON.stringify(c.pages);
  letGo();
  if (!pageOf(current)) current = c.pages[0].id;
  stage.replaceChildren(view = buildPage(pageOf(current)));
  sliding = [];
  paintTabs(); paint();
  api.page(current);
});
api.load().then((s) => {
  ({ config, status, version } = s);
  status.sounding = playing;
  takeThemes(status.plugins || []);
  applyLook(config);
  current = pageOf(status.page) ? status.page : config.pages[0].id;
  stage.append(view = buildPage(pageOf(current)));
  paintTabs(); paint();
  if (!window.PREVIEW) document.fonts.ready.then(() => playStartup());
  document.fonts.ready.then(() => { const t = $('.tape', view); if (t) delete t.dataset.hdg; paint(); });
  setInterval(paint, 5000);
  setInterval(() => { if (FOLLOWS_SKY.includes(config.look.skin)) applyLook(config); }, 6e4);
  setInterval(() => { // only what moves by itself
    const done = ringing();
    if (done.length) { wake(); chime(); notice(`${done.map((t) => t.name).join(', ')}: time is up`); }
    else if ([...TIMERS.values()].some((t) => t.rang) && Math.floor(Date.now() / 1000) % 6 === 0) chime();
    for (const el of view?.querySelectorAll('.w-timer, .w-stopwatch, .w-song') || []) paintKey(el, pageOf(current).keys[el.dataset.slot], status);
    if (seeking === null && pageOf(current)?.header === 'media') paintProgress();
    sheet?.tick?.(); maybeSave();
  }, 500);
});
