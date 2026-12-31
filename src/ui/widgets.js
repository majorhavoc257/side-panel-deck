// Buttons that show something live: clocks, weather, PC load, sensors, timers, the song and the last landing.
// build(el, key) draws the fixed parts once, paint(el, key, status) keeps them current.
const SKY = {
  'clear-night': ['moon-star', 'Clear'], cloudy: ['cloud', 'Cloudy'], fog: ['cloud-fog', 'Fog'], hail: ['cloud-hail', 'Hail'], lightning: ['cloud-lightning', 'Thunder'], 'lightning-rainy': ['cloud-lightning', 'Storms'],
  partlycloudy: ['cloud-sun', 'Partly cloudy'], pouring: ['cloud-rain', 'Heavy rain'], rainy: ['cloud-rain', 'Rain'], snowy: ['cloud-snow', 'Snow'], 'snowy-rainy': ['cloud-snow', 'Sleet'], sunny: ['sun', 'Sunny'],
  windy: ['wind', 'Windy'], 'windy-variant': ['wind', 'Windy'], exceptional: ['triangle-exclamation-point', 'Severe weather'],
};
const sky = (c) => SKY[c] || ['cloud', c ? c.replace(/-/g, ' ') : ''];
const degrees = (v) => (v === null || v === undefined ? '–' : `${Math.round(v)}°`);

function put(el, value) { if (el && el.textContent !== value) el.textContent = value; }
function clockText(zone, h24 = config.look.clock24, seconds = false, at = new Date()) {
  const o = { hour: h24 ? '2-digit' : 'numeric', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hourCycle: h24 ? 'h23' : 'h12', ...(zone ? { timeZone: zone } : {}) };
  try { return at.toLocaleTimeString([], o).replace(/\s?[AP]M$/i, ''); } catch { return '--:--'; } // a zone this PC does not know
}
const minutesText = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), hrs = Math.floor(s / 3600), p = (n) => String(n).padStart(2, '0'); return hrs ? `${hrs}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`; };
const songText = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
// Where the song is now. The player only reports its position now and then.
function songAt(m) { return !m?.length ? 0 : Math.min(m.length, m.position + (m.playing ? (Date.now() - m.at) / 1000 : 0)); }
const speedText = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB/s` : `${Math.round((b || 0) / 1e3)} kB/s`);

const RING = 2 * Math.PI * 42;
const ring = () => `<svg class="ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="42"/><circle class="part" cx="50" cy="50" r="42" stroke-dasharray="${RING}" stroke-dashoffset="${RING}"/></svg>`;
function setRing(el, share) { el.querySelector('.part').style.strokeDashoffset = RING * (1 - Math.min(1, Math.max(0, share || 0))); }
// A line through the values, stretched over a 100 by 30 box.
function sparkPath(values, lo = Math.min(...values), hi = Math.max(...values)) {
  if (values.length < 2) return '';
  const span = hi - lo || 1;
  return values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * 100).toFixed(1)} ${(28 - ((v - lo) / span) * 25).toFixed(1)}`).join('');
}
const spark = (cls = '') => `<svg class="spark ${cls}" viewBox="0 0 100 30" preserveAspectRatio="none"><path/></svg>`;

const gauge = (read) => ({
  build(el, key) { el.innerHTML = `<div class="dial">${ring()}<b></b></div><span class="label"></span><small></small>`; put(el.querySelector('.label'), key.label || ''); },
  paint(el, key, status) {
    const { value, note } = read(status.pc);
    el.classList.toggle('hot', value >= 90);
    setRing(el, value / 100); put(el.querySelector('b'), value === null || value === undefined ? '–' : `${Math.round(value)}%`); put(el.querySelector('small'), note || '');
  },
});
const traffic = { down: [], up: [], last: null };
const TIMERS = new Map(); // page/slot -> { left, end } or { total, from }
const timerId = (el) => `${el.closest('.page')?.dataset.id}/${el.dataset.slot}`;

const WIDGETS = {
  clock: {
    build(el, key) { el.innerHTML = '<b class="big"></b><span class="label"></span><small></small>'; put(el.querySelector('.label'), key.label || ''); },
    paint(el, key) {
      const zone = key.show.zone;
      put(el.querySelector('b'), clockText(zone, config.look.clock24 || zone === 'UTC'));
      try { put(el.querySelector('small'), new Date().toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...(zone ? { timeZone: zone } : {}) })); } catch { /* unknown zone */ }
    },
  },
  weather: {
    build(el) { el.innerHTML = '<i class="sky"></i><b class="big"></b><span class="label"></span><small></small>'; },
    paint(el, key, status) {
      const w = status.weather, [icon, text] = sky(w?.sky), today = w?.daily?.[0], box = el.querySelector('.sky');
      if (box.dataset.icon !== icon) { box.dataset.icon = icon; box.innerHTML = svg(icon); }
      put(el.querySelector('b'), degrees(w?.temp)); put(el.querySelector('.label'), w ? text : 'No weather yet');
      put(el.querySelector('small'), today && today.low !== null ? `${degrees(today.temp)} / ${degrees(today.low)}` : '');
    },
  },
  cpu: gauge(({ stats }) => ({ value: stats?.cpu })),
  ram: gauge(({ stats }) => ({ value: stats?.ram, note: stats ? `${(stats.ramUsed / 1073741824).toFixed(1)} of ${Math.round(stats.ramTotal / 1073741824)} GB` : '' })),
  gpu: gauge(({ stats, gpu }) => ({ value: gpu?.load ?? stats?.gpu, note: gpu ? [gpu.heat !== null && `${gpu.heat}°C`, gpu.used && `${(gpu.used / 1024).toFixed(1)} GB`].filter(Boolean).join('  ') : '' })),
  net: {
    build(el, key) { el.innerHTML = `${spark('down')}${spark('up')}<div class="nets"><span>${svg('arrow-down')}<b></b></span><span>${svg('arrow-up')}<b></b></span></div><span class="label"></span>`; put(el.querySelector('.label'), key.label || ''); },
    paint(el, key, status) {
      const s = status.pc.stats;
      if (s && s !== traffic.last) { traffic.last = s; for (const k of ['down', 'up']) { traffic[k].push(s[k]); if (traffic[k].length > 60) traffic[k].shift(); } }
      const [d, u] = el.querySelectorAll('b'); put(d, speedText(s?.down)); put(u, speedText(s?.up));
      const top = Math.max(50000, ...traffic.down, ...traffic.up);
      for (const k of ['down', 'up']) el.querySelector(`.${k} path`).setAttribute('d', sparkPath(traffic[k], 0, top));
    },
  },
  sensor: {
    build(el, key) { el.innerHTML = `${spark()}<i class="sky">${svg(key.icon)}</i><b class="big"></b><span class="label"></span>`; },
    paint(el, key, status) {
      const r = status.readings[key.show.entity], n = Number(r?.state), numeric = r && r.state !== '' && Number.isFinite(n);
      el.classList.toggle('gone', !r || r.state === 'unavailable');
      const names = { on: ['door', 'window', 'opening', 'garage_door'].includes(r?.kind) ? 'Open' : ['motion', 'occupancy', 'presence'].includes(r?.kind) ? 'Detected' : 'On', off: ['door', 'window', 'opening', 'garage_door'].includes(r?.kind) ? 'Closed' : ['motion', 'occupancy', 'presence'].includes(r?.kind) ? 'Clear' : 'Off' };
      const value = !r ? '–' : numeric ? `${Math.abs(n) >= 1000 ? Math.round(n).toLocaleString() : Number(n.toFixed(Math.abs(n) < 10 ? 2 : 1))}${r.unit ? (/^[°%]/.test(r.unit) ? r.unit.replace(/^°[CF]$/, '°') : ` ${r.unit}`) : ''}` : names[r.state] || r.state.replace(/_/g, ' ');
      put(el.querySelector('b'), value); el.classList.toggle('long', value.length > 7);
      put(el.querySelector('.label'), key.label || r?.name || 'Choose a sensor');
      el.querySelector('.spark path').setAttribute('d', r?.past?.length > 1 ? sparkPath(r.past) : '');
    },
  },
  timer: {
    build(el, key) { el.innerHTML = `<div class="dial">${ring()}<b></b></div><span class="label"></span><small></small>`; put(el.querySelector('.label'), key.label || ''); },
    paint(el, key) {
      const t = TIMERS.get(timerId(el)), full = key.show.minutes * 60000, left = t ? (t.end ? t.end - Date.now() : t.left) : full;
      el.classList.toggle('lit', !!t?.rang); setRing(el, left / full); put(el.querySelector('b'), minutesText(left));
      put(el.querySelector('small'), t?.rang ? 'Tap to stop' : t?.end ? 'Running' : t ? 'Paused' : '');
    },
  },
  stopwatch: {
    build(el, key) { el.innerHTML = '<b class="big"></b><span class="label"></span><small></small>'; put(el.querySelector('.label'), key.label || ''); },
    paint(el) {
      const t = TIMERS.get(timerId(el)), ms = t ? t.total + (t.from ? Date.now() - t.from : 0) : 0;
      put(el.querySelector('b'), minutesText(Math.floor(ms / 1000) * 1000)); put(el.querySelector('small'), t?.from ? 'Running' : t ? 'Paused' : 'Tap to start');
    },
  },
  song: {
    build(el) { el.innerHTML = `<i class="pic">${svg('disc-3')}</i><div class="words"><b></b><small></small></div><i class="state"></i><u></u>`; },
    paint(el, key, status) {
      const m = status.media, pic = el.querySelector('.pic'), state = m?.playing ? 'pause' : 'play', box = el.querySelector('.state');
      put(el.querySelector('b'), m?.title || 'Nothing playing'); put(el.querySelector('small'), (m?.artist || '').split(' — ')[0]);
      if (pic.dataset.art !== (m?.art || '')) { pic.dataset.art = m?.art || ''; pic.style.backgroundImage = m?.art ? `url("${m.art}")` : ''; pic.classList.toggle('has', !!m?.art); }
      if (box.dataset.icon !== state) { box.dataset.icon = state; box.innerHTML = svg(state); }
      el.querySelector('u').style.transform = `scaleX(${m?.length ? songAt(m) / m.length : 0})`;
    },
  },
  voice: {
    build(el) { el.innerHTML = '<i class="sky"></i><b></b><small></small>'; },
    paint(el, key, status) {
      const d = status.discord, talking = d.people.filter((p) => p.speaking).map((p) => p.name), box = el.querySelector('.sky'), icon = d.deaf ? 'volume-x' : d.mute ? 'mic-off' : 'headphones';
      if (box.dataset.icon !== icon) { box.dataset.icon = icon; box.innerHTML = svg(icon); }
      el.classList.toggle('gone', d.status !== 'ready');
      put(el.querySelector('b'), d.channel?.name || (d.status === 'ready' ? 'No call' : 'Discord'));
      put(el.querySelector('small'), talking.join(', ') || (d.channel ? `${d.people.length} in the call` : d.status === 'ready' ? '' : 'Not connected'));
    },
  },
  landing: {
    build(el) { el.innerHTML = `<i class="sky">${svg('plane-landing')}</i><b class="big"></b><span class="label"></span><small></small>`; },
    paint(el, key, status) { const l = status.landing; put(el.querySelector('b'), l ? `${l.fpm}` : '–'); put(el.querySelector('.label'), l ? 'ft/min' : 'No landings yet'); put(el.querySelector('small'), l ? l.grade : ''); },
  },
};

/* ---- Timers ---- */

function tapTimer(id, key) {
  const t = TIMERS.get(id), now = Date.now();
  if (key.show.type === 'stopwatch') { if (t?.from) { t.total += now - t.from; t.from = 0; } else TIMERS.set(id, { total: t?.total || 0, from: now }); return; }
  if (t?.rang) { TIMERS.delete(id); return; }
  if (t?.end) { t.left = t.end - now; t.end = 0; } else TIMERS.set(id, { left: t?.left ?? key.show.minutes * 60000, end: now + (t?.left ?? key.show.minutes * 60000), name: key.label || 'Timer' });
}
// Called every second. Returns the timers that just ran out.
function ringing() {
  const done = [];
  for (const t of TIMERS.values()) if (t.end && t.end <= Date.now()) { t.end = 0; t.left = 0; t.rang = true; done.push(t); }
  return done;
}
