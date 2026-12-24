// The mixer page: where sound goes, and a slider for every program that makes some.
function buildMixer(page) {
  const el = document.createElement('section');
  el.className = 'page mixer-page'; el.dataset.id = page.id;
  const outs = h('div', { class: 'outs' }), rows = h('div', { class: 'rows' }), empty = h('p', { class: 'none' }, 'Programs show up here once they play sound.');
  const list = scroller(rows, empty);
  el.append(h('div', { class: 'mixhead' }, h('span', {}, 'Play sound on')), outs, list);
  el.insertAdjacentHTML('beforeend', editButton());
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) for (const box of [outs, list]) box.addEventListener(t, (e) => e.stopPropagation()); // the page swipe belongs to the rest
  const strips = new Map();

  function strip(app) {
    const row = h('div', { class: 'strip' }, h('i', { class: 'fill' }), h('i', { class: 'meter' }), h('i', { class: 'face' }, app.name.slice(0, 1).toUpperCase()), h('span', { class: 'name' }, app.name), h('b'), h('button', { class: 'quiet', 'aria-label': `Mute ${app.name}` }));
    const s = { row, app, drag: null, hold: 0, value: app.level };
    const set = (v) => { s.value = v; row.querySelector('.fill').style.transform = `scaleX(${v / 100})`; put(row.querySelector('b'), String(Math.round(v))); };
    s.show = (a) => {
      s.app = a;
      if (!s.drag && Date.now() > s.hold) set(a.level);
      row.classList.toggle('muted', a.muted); row.classList.toggle('idle', !a.playing);
      const q = row.querySelector('.quiet'), icon = a.muted ? 'volume-x' : 'volume-2';
      if (q.dataset.icon !== icon) { q.dataset.icon = icon; q.innerHTML = svg(icon); }
    };
    api.programIcon(app.id).then((src) => { if (src?.startsWith('data:image/')) { const f = row.querySelector('.face'); f.textContent = ''; f.style.backgroundImage = `url("${src}")`; } }).catch(() => {});
    row.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.quiet')) return;
      s.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: s.value, on: false };
    });
    row.addEventListener('pointermove', (e) => {
      const d = s.drag;
      if (d?.id !== e.pointerId) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.on) { // up and down scrolls the list, sideways moves the volume
        if (Math.hypot(dx, dy) < 10) return;
        if (Math.abs(dy) > Math.abs(dx)) { s.drag = null; return; }
        d.on = true; d.x = e.clientX; row.setPointerCapture(e.pointerId); return;
      }
      e.stopPropagation();
      const v = Math.min(100, Math.max(0, d.from + ((e.clientX - d.x) / row.clientWidth) * 100));
      if (Math.round(v) === Math.round(s.value)) return;
      set(v);
      clearTimeout(s.wait); const go = () => { s.sent = Date.now(); api.mixer({ id: s.app.id, level: Math.round(s.value) }); }, left = 90 - (Date.now() - (s.sent || 0));
      if (left > 0) s.wait = setTimeout(go, left); else go();
    });
    // A finger starts out captured by whatever it landed on. Handing it to the row makes that part report a lost capture, which is not the end of the drag.
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) row.addEventListener(t, (e) => { if (t === 'lostpointercapture' && e.target !== row) return; if (s.drag?.on) s.hold = Date.now() + 1200; s.drag = null; });
    row.querySelector('.quiet').onclick = () => { const a = { ...s.app, muted: !s.app.muted }; s.show(a); api.mixer({ id: a.id, mute: a.muted }); };
    return s;
  }

  let shownOuts = '';
  function paint() {
    const { apps, outputs } = status.pc;
    const key = JSON.stringify(outputs);
    if (key !== shownOuts) {
      shownOuts = key;
      // "Speakers (Realtek Audio)" reads better on two lines.
      outs.replaceChildren(...outputs.map((o) => { const m = /^(.*?) \((.*)\)$/.exec(o.name) || [0, o.name, '']; return h('button', { class: o.on ? 'on' : '', onclick: () => api.mixer({ output: o.id }) }, h('b', {}, m[1]), h('small', {}, m[2])); }));
    }
    for (const id of strips.keys()) if (!apps.some((a) => a.id === id)) { strips.get(id).row.remove(); strips.delete(id); }
    // Programs playing now come first. Rows keep their place while the page is open, so none slides away from a finger.
    const rank = (a) => (a.id === 'system' ? 2 : a.playing ? 0 : 1);
    for (const a of [...apps].sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name))) {
      if (!strips.has(a.id)) { const s = strip(a); strips.set(a.id, s); rows.append(s.row); }
      strips.get(a.id).show(a);
    }
    empty.hidden = apps.length > 0;
  }
  function meters(peaks) { for (const [id, s] of strips) s.row.querySelector('.meter').style.transform = `scaleX(${Math.min(1, (peaks[id] || 0))})`; }
  el.mixer = { paint, meters };
  return el;
}
