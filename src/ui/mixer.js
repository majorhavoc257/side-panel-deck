// A row that is its own slider: drag sideways for the volume, tap the speaker to mute. Used for programs and for people in a call.
function volumeStrip(name, { level: sendLevel, mute: sendMute, max = 100 }) {
  const row = h('div', { class: 'strip' }, h('i', { class: 'fill' }), h('i', { class: 'meter' }), h('i', { class: 'face' }, [...name][0]?.toUpperCase() || '?'), h('span', { class: 'name' }, name), h('b'), h('button', { class: 'quiet', 'aria-label': `Mute ${name}` }));
  const s = { row, drag: null, hold: 0, value: 0, muted: false };
  const set = (v) => { s.value = v; row.querySelector('.fill').style.transform = `scaleX(${v / max})`; put(row.querySelector('b'), String(Math.round(v))); };
  s.show = ({ level, muted }) => {
    if (!s.drag && Date.now() > s.hold) set(level);
    s.muted = muted; row.classList.toggle('muted', muted);
    const q = row.querySelector('.quiet'), icon = muted ? 'volume-x' : 'volume-2';
    if (q.dataset.icon !== icon) { q.dataset.icon = icon; q.innerHTML = svg(icon); }
  };
  s.picture = (src) => { if (src?.startsWith('data:image/')) { const f = row.querySelector('.face'); f.textContent = ''; f.style.backgroundImage = `url("${src}")`; } };
  row.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.quiet') || row.classList.contains('me')) return;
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
    const v = Math.min(max, Math.max(0, d.from + ((e.clientX - d.x) / row.clientWidth) * max));
    if (Math.round(v) === Math.round(s.value)) return;
    set(v);
    clearTimeout(s.wait); const go = () => { s.sent = Date.now(); sendLevel(Math.round(s.value)); }, left = 90 - (Date.now() - (s.sent || 0));
    if (left > 0) s.wait = setTimeout(go, left); else go();
  });
  // A finger starts out captured by whatever it landed on. Handing it to the row makes that part report a lost capture, which is not the end of the drag.
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) row.addEventListener(t, (e) => { if (t === 'lostpointercapture' && e.target !== row) return; if (s.drag?.on) s.hold = Date.now() + 1200; s.drag = null; });
  row.querySelector('.quiet').onclick = () => { const muted = !s.muted; s.show({ level: s.value, muted }); sendMute(muted); };
  return s;
}
