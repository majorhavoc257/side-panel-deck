// The flight map: the world, your route, where you have been and how long until you land. It draws from map-data.js, so it needs no internet.

/* ---- The world ---- */

const World = {
  data: null, tiles: new Map(),
  load() { // two megabytes, so only once the page is opened
    this.loading ||= new Promise((done) => { const s = document.createElement('script'); s.src = 'map-data.js'; s.onload = () => { this.data = window.MAP_DATA; this.byId = new Map(this.data.airports.map((a) => [a[0], a])); done(); }; s.onerror = () => console.warn('The map could not be read'); document.head.append(s); });
    return this.loading;
  },
  y: (lat) => (Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360)) * 180) / Math.PI,
  lat: (y) => (Math.atan(Math.exp((y * Math.PI) / 180)) * 360) / Math.PI - 90,
  // Shapes are kept as steps between points, a few letters each.
  unpack(text, scale) {
    const out = []; let n = 0, shift = 0, x = 0, y = 0, first = true;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i), v = c < 48 ? 62 : c < 58 ? c - 48 : c === 95 ? 63 : c < 91 ? c - 65 + 36 : c - 97 + 10;
      n |= (v & 31) << shift;
      if (v & 32) { shift += 5; continue; }
      const step = n & 1 ? ~(n >> 1) : n >> 1; n = shift = 0;
      if (first) { x += step; first = false; } else { y += step; first = true; out.push([x / scale, this.y(y / scale)]); }
    }
    return out;
  },
  paths(list = [], scale, edge) {
    const fill = new Path2D(), line = new Path2D();
    for (const text of list) {
      const p = this.unpack(text, scale);
      p.forEach(([x, y], i) => {
        fill[i ? 'lineTo' : 'moveTo'](x, y);
        // The cut along a tile's border is not a coast.
        const q = p[i - 1], cut = !q || (edge && ((x === q[0] && x % 10 === 0) || (y === q[1] && edge.has(y))));
        line[cut ? 'moveTo' : 'lineTo'](x, y);
      });
    }
    return { fill, line };
  },
  tile(id) {
    if (!this.tiles.has(id)) {
      const ty = Number(id.split(',')[1]), edge = new Set([this.y(ty * 10), this.y(ty * 10 + 10)]), d = this.data, get = (k, e) => (d[k][id] ? this.paths(d[k][id], 500, e) : null);
      if (this.tiles.size > 160) this.tiles.clear();
      this.tiles.set(id, { land: get('land', edge), lakes: get('lakes', edge), borders: get('borders'), states: get('states') });
    }
    return this.tiles.get(id);
  },
  far() { return (this.farPaths ||= { land: this.paths(this.data.far, 50), lakes: this.paths(this.data.farLakes, 50) }); },
};

const mixColor = (a, b, t) => { const n = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), x = n(a), y = n(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(' ')})`; };
const hoursText = (s) => { const m = Math.max(0, Math.round(s / 60)), hrs = Math.floor(m / 60); return hrs ? `${hrs}h ${String(m % 60).padStart(2, '0')}m` : `${m} min`; };
const thousands = (n) => Math.round(n).toLocaleString('en-US');
const nearLon = (lon, to) => lon + Math.round((to - lon) / 360) * 360;
const milesBetween = (a, b) => { const r = Math.PI / 180, p = a.lat * r, q = b.lat * r; return 6880.13 * Math.asin(Math.min(1, Math.sqrt(Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2))); };

/* ---- The page ---- */

const mapView = { lon: -30, y: 38, scale: 2.4, follow: true, track: false }; // kept while other pages are open. scale: pixels per degree
function buildMap(page) {
  const el = document.createElement('section');
  el.className = 'page map-page'; el.dataset.id = page.id;
  const canvas = h('canvas'), from = h('b'), to = h('b'), names = h('small'), big = h('b'), under = h('span'), bar = h('i'), dot = h('em'), profile = h('canvas', { class: 'profile' });
  dot.innerHTML = svg('plane');
  const round = (icon, name, onclick) => { const b = h('button', { class: 'round', 'aria-label': name, onclick }); b.innerHTML = svg(icon); return b; };
  const follow = round('locate-fixed', 'Follow the aircraft', () => { mapView.follow = true; whole = false; if (mapView.scale < 40) mapView.scale = 90; draw(); });
  const north = round('compass', 'Turn the map with the aircraft', () => { mapView.track = !mapView.track; mapView.follow = true; draw(); });
  const all = round('route', 'Show the whole route', () => { whole = true; mapView.follow = false; mapView.track = false; fitRoute(); draw(); });
  const tools = h('div', { class: 'tools' }, round('plus', 'Zoom in', () => zoom(1.8)), round('minus', 'Zoom out', () => zoom(1 / 1.8)), follow, north, all);
  const fact = (name) => { const v = h('b'); return { v, el: h('div', {}, v, h('span', {}, name)) }; };
  const alt = fact('Altitude, ft'), speed = fact('Ground speed, kt'), left = fact('Miles to go'), sun = fact('Climb, ft/min');
  const ask = h('button', { class: 'go', onclick: () => openRoute() });
  const card = h('div', { class: 'panel' }, h('button', { class: 'ends', onclick: () => openRoute(), 'aria-label': 'Change the route' }, h('span', {}, from, h('i', { class: 'way' }, bar, dot), to), names),
    h('div', { class: 'eta' }, big, under), profile, h('div', { class: 'nums' }, alt.el, speed.el, sun.el, left.el), ask);
  const box = h('div', { class: 'chart' }, canvas, tools, h('p', { class: 'credit' }, 'Natural Earth, OurAirports'));
  el.append(box, card);
  el.insertAdjacentHTML('beforeend', editButton());
  let met = false, trail = [], whole = false, seen = '', size = [0, 0];

  const plane = () => status.flight?.here && status.flight;
  function project(lon, y, w, h_, turn) {
    const dx = (nearLon(lon, mapView.lon) - mapView.lon) * mapView.scale, dy = (mapView.y - y) * mapView.scale;
    return [w / 2 + dx * Math.cos(turn) - dy * Math.sin(turn), h_ * pivot() + dx * Math.sin(turn) + dy * Math.cos(turn)];
  }
  const pivot = () => (mapView.track && mapView.follow ? 0.68 : 0.5); // looking ahead when the map turns with the aircraft
  function limits() { mapView.scale = Math.min(12000, Math.max(box.clientWidth / 360, mapView.scale)); mapView.y = Math.max(-150, Math.min(150, mapView.y)); mapView.lon = ((mapView.lon + 540) % 360) - 180; }
  function zoom(by, at) {
    const r = canvas.getBoundingClientRect(), x = at ? at[0] - r.left - r.width / 2 : 0, y = at ? at[1] - r.top - r.height / 2 : 0, before = mapView.scale;
    mapView.scale *= by; limits();
    if (!mapView.follow) { const k = 1 / before - 1 / mapView.scale; mapView.lon += x * k; mapView.y -= y * k; }
    whole = false; draw();
  }
  function fitRoute() {
    const r = status.route; if (!r) return;
    const lon0 = r.points[0].lon, xs = r.points.map((p) => nearLon(p.lon, lon0)), ys = r.points.map((p) => World.y(p.lat)), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    mapView.lon = (x0 + x1) / 2; mapView.y = (y0 + y1) / 2;
    mapView.scale = 0.78 * Math.min(box.clientWidth / Math.max(0.3, x1 - x0), box.clientHeight / Math.max(0.3, y1 - y0)); limits();
  }

  function draw() {
    if (!canvas.clientWidth || !World.data || !el.isConnected) return;
    const g = fit(canvas), { width: w, height: hgt } = canvas, ratio = devicePixelRatio, me = plane(), v = mapView;
    if (me && !met) { met = true; if (v.follow && v.scale < 40) v.scale = 90; }
    if (me && v.follow) { v.lon = me.lon; v.y = World.y(me.lat); }
    limits();
    const W = w / ratio, H = hgt / ratio, turn = v.track && me && v.follow ? (-me.track * Math.PI) / 180 : 0, at = (lon, lat) => project(lon, World.y(lat), W, H, turn);
    const ink = (k) => themeColor(config, k), bg = ink('bg'), glass = config.look.skin === 'glass', accent = glass ? '#7fd4ff' : ink('active');
    const white = SKINS[config.look.skin].fg || '#ffffff', dark = white !== '#ffffff';
    const water = mixColor(bg, '#3c86b8', 0.2), land = mixColor(bg, dark ? white : '#c9e0cf', dark ? 0.1 : 0.19), coast = mixColor(bg, dark ? white : '#dfeef2', 0.45), edge = mixColor(bg, white, 0.34), faint = mixColor(bg, white, 0.25);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.fillStyle = water; g.fillRect(0, 0, W, H);
    // The part of the world in sight, with some to spare for a turned map.
    const reach = Math.hypot(W, H) / v.scale / (turn || pivot() !== 0.5 ? 1 : 2) + 0.2, xr = turn ? reach : W / 2 / v.scale, near = v.scale > 14;
    const world = (shift, paint) => { g.save(); g.translate(W / 2, H * pivot()); g.rotate(turn); g.scale(v.scale, -v.scale); g.translate(shift - v.lon, -v.y); g.lineJoin = 'round'; paint(1 / v.scale); g.restore(); };
    if (near) {
      const lat0 = World.lat(v.y - reach), lat1 = World.lat(v.y + reach), list = [];
      for (let tx = Math.floor((v.lon - xr) / 10); tx <= Math.floor((v.lon + xr) / 10); tx++) for (let ty = Math.floor(lat0 / 10); ty <= Math.floor(lat1 / 10); ty++) {
        const wrap = ((tx + 18 + 3600) % 36) - 18; list.push([World.tile(`${wrap},${ty}`), (tx - wrap) * 10]);
      }
      const each = (k, paint) => { for (const [t, shift] of list) if (t[k]) world(shift, (px) => paint(t[k], px)); };
      each('land', (p, px) => { g.fillStyle = g.strokeStyle = land; g.lineWidth = px; g.fill(p.fill, 'evenodd'); g.stroke(p.fill); });
      each('lakes', (p, px) => { g.fillStyle = water; g.fill(p.fill, 'evenodd'); g.strokeStyle = coast; g.lineWidth = px * 0.8; g.stroke(p.line); });
      each('states', (p, px) => { g.strokeStyle = faint; g.lineWidth = px; g.setLineDash([px * 5, px * 5]); g.stroke(p.line); });
      each('borders', (p, px) => { g.strokeStyle = edge; g.lineWidth = px * 1.6; g.setLineDash([]); g.stroke(p.line); });
      each('land', (p, px) => { g.strokeStyle = coast; g.lineWidth = px * 1.1; g.stroke(p.line); });
    } else for (const shift of [-360, 0, 360]) world(shift, (px) => {
      const f = World.far(); g.fillStyle = land; g.fill(f.land.fill, 'evenodd'); g.strokeStyle = coast; g.lineWidth = px; g.stroke(f.land.line); g.fillStyle = water; g.fill(f.lakes.fill, 'evenodd');
    });

    // Names never cover each other. The route's own come first.
    // The buttons on the map keep their corner clear too.
    const rim = canvas.getBoundingClientRect(), taken = [tools, el.querySelector('.edit')].map((b) => b.getBoundingClientRect()).map((b) => [b.left - rim.left, b.top - rim.top, b.width, b.height]), inSight = ([x, y], m = 20) => x > -m && x < W + m && y > -m && y < H + m;
    const room = (x, y, ww, hh) => { if (taken.some((t) => x < t[0] + t[2] && x + ww > t[0] && y < t[1] + t[3] && y + hh > t[1])) return false; taken.push([x, y, ww, hh]); return true; };
    const family = getComputedStyle(document.body).fontFamily;
    const name = (text, x, y, px, color, dx = 9, bold = false, must = false) => {
      g.font = `${bold ? 700 : 400} ${px}px ${family}`; g.textAlign = 'left'; g.textBaseline = 'middle';
      const ww = g.measureText(text).width, x0 = x + dx + ww > W - 6 ? x - dx - ww : x + dx;
      if (!room(x0 - 3, y - px * 0.7, ww + 6, px * 1.4) && !must) return;
      g.lineWidth = 4; g.strokeStyle = land; g.lineJoin = 'round'; g.globalAlpha = 0.85; g.strokeText(text, x0, y); g.globalAlpha = 1; g.fillStyle = color; g.fillText(text, x0, y);
    };
    if (me) { const p = at(me.lon, me.lat); taken.push([p[0] - 24, p[1] - 24, 48, 48]); }
    const track = (points, color, width, dash = []) => {
      g.beginPath(); let last = null;
      for (const [lon, lat] of points) { const p = at(lon, lat); if (!last || Math.abs(p[0] - last[0]) > v.scale * 180) g.moveTo(...p); else g.lineTo(...p); last = p; }
      g.strokeStyle = color; g.lineWidth = width; g.lineCap = g.lineJoin = 'round'; g.setLineDash(dash); g.stroke(); g.setLineDash([]);
    };
    const r = status.route, ends = r ? [r.points[0].id, r.points.at(-1).id] : [];
    // Runways, once they are more than a dot.
    if (v.scale > 500) for (const a of World.data.airports) {
      if (!a[8].length || !inSight(at(a[5], a[4]), 400)) continue;
      for (const [one, two, lat0, lon0, lat1, lon1] of a[8]) {
        const p = at(a[5] + lon0 / 1e4, a[4] + lat0 / 1e4), q = at(a[5] + lon1 / 1e4, a[4] + lat1 / 1e4);
        g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.lineCap = 'butt'; g.strokeStyle = mixColor(bg, white, 0.72); g.lineWidth = Math.max(2, v.scale / 1600); g.stroke();
        if (v.scale > 2200) { name(one, p[0], p[1], 15, white); name(two, q[0], q[1], 15, white); }
      }
    }
    if (r) {
      const curve = r.points.length === 2 ? greatCircle(r.points[0], r.points[1]) : r.points.map((p) => [p.lon, p.lat]);
      track(curve, `${accent}40`, 9); track(curve, accent, 3);
    }
    if (trail.length > 1) track([...trail.map(([lat, lon]) => [lon, lat]), ...(me ? [[me.lon, me.lat]] : [])], ink('light'), 3.5);
    if (r) {
      r.points.forEach((p, i) => { const s = at(p.lon, p.lat), end = i === 0 || i === r.points.length - 1; if (!p.id || !inSight(s)) return; g.beginPath(); g.arc(...s, end ? 7 : 3.5, 0, 7); g.fillStyle = end ? white : accent; g.fill(); if (end) name(p.id, ...s, 24, '#fff', 13, true, true); });
      if (v.scale > 60) r.points.slice(1, -1).forEach((p) => { const s = at(p.lon, p.lat); if (p.id && inSight(s)) name(p.id, ...s, 16, accent); });
    }
    const show = v.scale > 420 ? 2 : v.scale > 75 ? 1 : v.scale > 26 ? 0 : -1;
    for (const a of World.data.airports) {
      if (a[6] > show) break; // sorted by size
      if (ends.includes(a[0])) continue;
      const s = at(a[5], a[4]); if (!inSight(s)) continue;
      if (v.scale <= 500 || !a[8].length) { g.beginPath(); g.arc(...s, a[6] ? 3 : 4, 0, 7); g.strokeStyle = mixColor(bg, white, 0.7); g.lineWidth = 1.6; g.stroke(); }
      name(a[0], ...s, a[6] === 0 ? 17 : 15, mixColor(bg, white, 0.82));
    }
    const rank = v.scale < 5 ? 0 : v.scale < 12 ? 1 : v.scale < 30 ? 2 : v.scale < 60 ? 3 : v.scale < 150 ? 5 : 7;
    for (const c of World.data.cities) { if (c[3] > rank) break; const s = at(c[2], c[1]); if (!inSight(s)) continue; g.fillStyle = mixColor(bg, white, 0.5); g.fillRect(s[0] - 1.5, s[1] - 1.5, 3, 3); name(c[0], ...s, 17, mixColor(bg, white, 0.6)); }
    if (me) {
      const [x, y] = at(me.lon, me.lat);
      g.save(); g.translate(x, y); g.rotate(turn + (me.hdg * Math.PI) / 180);
      g.shadowColor = '#000a'; g.shadowBlur = 10; g.fillStyle = white; g.strokeStyle = bg; g.lineWidth = 1.5;
      g.fill(PLANE); g.shadowBlur = 0; g.stroke(PLANE); g.restore();
    }
    north.querySelector('svg').style.transform = `rotate(${(turn * 180) / Math.PI - 45}deg)`; // the needle in the icon leans to the right
    follow.classList.toggle('on', v.follow && !!me); north.classList.toggle('on', v.track); all.hidden = !r;
  }

  // The planned climb and descent, with the aircraft on it.
  function drawProfile(r, me) {
    const planned = r?.source === 'simbrief' && r.points.some((p) => p.alt > 5000);
    profile.hidden = !planned;
    if (!planned || !profile.clientWidth) return;
    const g = fit(profile), { width: w, height: hgt } = profile, top = Math.max(r.cruise || 0, ...r.points.map((p) => p.alt), me?.alt || 0) * 1.12;
    let sum = 0; const xs = r.points.map((p, i) => (sum += i ? milesBetween(r.points[i - 1], p) : 0)), X = (d) => (d / sum) * w, Y = (a) => hgt - 3 - (Math.max(0, a) / top) * (hgt - 8);
    const line = () => { g.beginPath(); r.points.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(xs[i]), Y(p.alt))); };
    const color = config.look.skin === 'glass' ? '#7fd4ff' : themeColor(config, 'active'), done = me && me.done !== undefined ? X(me.done) : 0;
    g.clearRect(0, 0, w, hgt);
    line(); g.lineTo(w, hgt); g.lineTo(0, hgt); g.closePath(); g.globalAlpha = 0.16; g.fillStyle = color; g.fill();
    g.save(); g.beginPath(); g.rect(0, 0, done, hgt); g.clip(); line(); g.lineTo(w, hgt); g.lineTo(0, hgt); g.closePath(); g.globalAlpha = 0.34; g.fill(); g.restore();
    g.globalAlpha = 1; line(); g.strokeStyle = color; g.lineWidth = 2.5; g.stroke();
    if (me) { g.beginPath(); g.arc(Math.min(w - 8, Math.max(8, done)), Math.min(hgt - 8, Y(me.alt)), 7, 0, 7); g.fillStyle = SKINS[config.look.skin].fg || '#fff'; g.fill(); }
  }

  function paint() {
    const f = status.flight || {}, me = plane(), r = status.route, last = trail.at(-1);
    if (me && (!last || last[0] !== me.lat || last[1] !== me.lon)) { if (last && milesBetween({ lat: last[0], lon: last[1] }, me) > 30) trail = []; trail.push([me.lat, me.lon, me.alt]); if (trail.length > 6000) trail = trail.filter((_p, i) => i % 2); }
    if (!me && trail.length) trail = [];
    const a = r?.points[0], b = r?.points.at(-1);
    el.classList.toggle('empty', !r);
    put(from, a?.id || 'Here'); put(to, b?.id || ''); put(names, r ? [r.flight, a.name && b.name ? `${a.name} to ${b.name}` : b.name].filter(Boolean).join(', ') : '');
    const share = r && f.total ? Math.min(1, Math.max(0, f.done / f.total)) : 0;
    bar.style.transform = `scaleX(${share})`; dot.style.left = `calc(3vw + ${share} * (100% - 6vw))`;
    const landed = me?.ground && f.total && f.left < 6 && f.done > 10;
    put(big, !me ? 'Not flying' : landed ? 'You made it' : f.eta !== null && f.eta !== undefined ? hoursText(f.eta) : { ground: 'On the ground', climb: 'Climbing', cruise: 'Cruising', descent: 'Descending', approach: 'Landing' }[f.phase] || '');
    big.classList.toggle('words', !me || f.eta === null || f.eta === undefined);
    const lands = f.eta ? new Date(Date.now() + f.eta * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hourCycle: config.look.clock24 ? 'h23' : 'h12' }) : '';
    put(under, !me ? 'The map comes alive when Flight Simulator is open.' : lands ? `to landing, at ${lands}` : r && me.ground && !landed ? `${thousands(f.total)} miles to ${b.id}` : '');
    const go = r ? '' : config.flight.simbrief ? 'Get my SimBrief route' : 'Pick a destination'; put(ask, go); ask.hidden = !!r;
    put(alt.v, me ? thousands(me.alt) : '–'); put(speed.v, me ? String(me.gs) : '–'); put(sun.v, me ? thousands(Math.round(me.vs / 50) * 50) : '–'); put(left.v, me && r ? thousands(f.left) : '–');
    const key = JSON.stringify([f, r?.points.length, r?.flight, b?.id, config.look, config.theme, canvas.clientWidth, canvas.clientHeight, !!World.data, trail.length]);
    if (key === seen) return;
    seen = key;
    if (whole || (!me && r && size[2] !== r)) { fitRoute(); size[2] = r; if (!me) mapView.follow = false; }
    draw(); drawProfile(r, me);
  }

  // One finger moves the map, two zoom it.
  const fingers = new Map();
  canvas.addEventListener('pointerdown', (e) => { fingers.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    const old = fingers.get(e.pointerId); if (!old) return;
    const now = [e.clientX, e.clientY], other = [...fingers.entries()].find(([id]) => id !== e.pointerId)?.[1];
    fingers.set(e.pointerId, now);
    if (other) { const d = (a) => Math.hypot(a[0] - other[0], a[1] - other[1]); if (d(old) > 20) zoom(d(now) / d(old), [(now[0] + other[0]) / 2, (now[1] + other[1]) / 2]); }
    const share = other ? 2 : 1, dx = (now[0] - old[0]) / share, dy = (now[1] - old[1]) / share, me = plane(), turn = mapView.track && me && mapView.follow ? (me.track * Math.PI) / 180 : 0;
    if (mapView.follow && me && Math.hypot(dx, dy) < 1.5) return;
    if (mapView.follow) { mapView.follow = false; mapView.track = false; }
    whole = false;
    mapView.lon -= (dx * Math.cos(turn) - dy * Math.sin(turn)) / mapView.scale; mapView.y += (dx * Math.sin(turn) + dy * Math.cos(turn)) / mapView.scale;
    limits(); queued ||= requestAnimationFrame(() => { queued = 0; draw(); });
  });
  let queued = 0;
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => fingers.delete(e.pointerId));
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) for (const part of [canvas, tools, ask, card.querySelector('.ends')]) part.addEventListener(t, (e) => e.stopPropagation()); // the page swipe belongs to the rest

  World.load().then(() => { seen = ''; paint(); document.fonts.ready.then(draw); });
  api.flight('trail').then((r) => { if (r?.trail?.length) { trail = [...r.trail]; seen = ''; paint(); } });
  el.map = { paint, draw, zoom };
  return el;
}
const PLANE = new Path2D('M0-20C2-20 3-17 3-13L3-6 20 5 20 9 3 4 2.4 13 7 17 7 20 0 18-7 20-7 17-2.4 13-3 4-20 9-20 5-3-6-3-13C-3-17-2-20 0-20Z');

// The shortest way between two places bends on a flat map.
function greatCircle(a, b) {
  const r = Math.PI / 180, xyz = (p) => [Math.cos(p.lat * r) * Math.cos(p.lon * r), Math.cos(p.lat * r) * Math.sin(p.lon * r), Math.sin(p.lat * r)], u = xyz(a), w = xyz(b), angle = Math.acos(Math.min(1, Math.max(-1, u[0] * w[0] + u[1] * w[1] + u[2] * w[2])));
  if (angle < 1e-6) return [[a.lon, a.lat], [b.lon, b.lat]];
  return Array.from({ length: 49 }, (_, i) => { const t = i / 48, k = Math.sin((1 - t) * angle) / Math.sin(angle), m = Math.sin(t * angle) / Math.sin(angle), [x, y, z] = u.map((v, j) => v * k + w[j] * m); return [Math.atan2(y, x) / r, Math.atan2(z, Math.hypot(x, y)) / r]; });
}

/* ---- Where to ---- */

async function openRoute() {
  await World.load();
  const typed = h('b', { class: 'typed' }), hits = h('div', { class: 'hits' }), note = h('p');
  let text = '';
  const pick = async (a) => { const r = await api.flight('to', { id: a[0], name: a[2], lat: a[4], lon: a[5], alt: a[7] }); if (r?.error) put(note, r.error); else closeSheet(); };
  const find = () => {
    put(typed, text || 'Airport code, name or city');
    typed.classList.toggle('hint', !text);
    const q = text.toLowerCase(), score = (a) => (a[0].toLowerCase() === q || a[1].toLowerCase() === q ? 0 : a[0].toLowerCase().startsWith(q) ? 1 : a[3].toLowerCase().startsWith(q) ? 2 : a[2].toLowerCase().includes(q) ? 3 : 9);
    const list = q.length < 2 ? [] : World.data.airports.map((a) => [score(a), a]).filter(([s]) => s < 9).sort((x, y) => x[0] - y[0] || x[1][6] - y[1][6]).slice(0, 5);
    hits.replaceChildren(...list.map(([, a]) => h('button', { onclick: () => pick(a) }, h('b', {}, a[0]), h('span', {}, a[2], h('small', {}, a[3])))));
    if (q.length > 1 && !list.length) hits.append(h('p', {}, 'No airport like that.'));
  };
  const type = (k) => { text = k === '⌫' ? text.slice(0, -1) : (text + k).slice(0, 24); put(note, ''); find(); };
  const keys = h('div', { class: 'keys' }, ...['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM⌫'].map((row) => h('div', {}, ...[...row].map((k) => { const b = h('button', { class: k === '⌫' ? 'back2' : '', 'aria-label': k === '⌫' ? 'Delete' : k, onclick: () => type(k) }); if (k === '⌫') b.innerHTML = svg('corner-up-left'); else b.textContent = k; return b; }))), h('div', {}, h('button', { class: 'space', onclick: () => type(' ') }, 'Space')));
  const plan = h('button', { class: 'go', onclick: async () => {
    if (!config.flight.simbrief) { closeSheet(); api.edit(current, null, 'flight'); return; }
    put(note, 'Asking SimBrief…'); const r = await api.flight('plan'); if (r?.error) put(note, r.error); else closeSheet();
  } }, config.flight.simbrief ? 'Get my latest SimBrief route' : 'Set up SimBrief routes');
  openSheet('route', 'Where to?', [plan, status.route ? h('button', { class: 'go quietly', onclick: () => { api.flight('to', null); closeSheet(); } }, 'Clear the route') : null, note, typed, hits, keys].filter(Boolean));
  find();
}
