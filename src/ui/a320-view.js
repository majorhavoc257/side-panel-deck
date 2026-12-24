// The A320 page on the deck: keeps the drawing in step with the aircraft and turns touches into cockpit actions.
let cockpitSub = 'ap', checkList = 0;
const ticks = new Set(); // checklist items ticked by hand

function buildCockpit(page, status) {
  const el = document.createElement('section');
  el.className = 'page cockpit-page';
  el.dataset.id = page.id;
  const box = '<svg viewBox="0 0 720 1920" preserveAspectRatio="xMidYMid meet"></svg>';
  el.innerHTML = box + box + '<div class="hold"></div>';
  const [still, live] = el.querySelectorAll('svg'), ring = el.querySelector('.hold');
  let board, shown = '', parts = [], last = [], test = false, dragged = null;

  const S = () => {
    const read = A320.reader(status.fenix, test, status.ecam, ticks);
    if (!dragged) return read;
    return Object.assign((name) => (name === dragged.name ? dragged.value : read(name)), read); // a control being dragged follows the finger
  };
  const tabs = () => config.pages.filter((p) => !p.hidden).map((p) => ({ id: p.id, name: p.name, icon: ICONS[p.icon] || ICONS['circle-dot'], on: p.id === page.id }));

  function paint() {
    const read = S();
    const glow = Math.round(Math.min(1, Math.max(0, read('A_OH_LIGHTING_OVD'))) * 12) / 12;
    const key = JSON.stringify([cockpitSub, glow, tabs(), cockpitSub === 'chk' && checkList]);
    if (key !== shown) {
      shown = key;
      board = A320.board(cockpitSub, glow, { tabs: tabs(), version, list: checkList });
      still.innerHTML = board.still;
      live.innerHTML = board.live.map(() => '<g></g>').join('');
      parts = [...live.children]; last = []; places.clear();
      el.style.background = board.gap;
    }
    board.live.forEach((draw, i) => { const s = draw(read); if (s !== last[i]) { last[i] = s; parts[i].innerHTML = s; settle(parts[i], i); } });
  }

  // Needles glide from where they were to where they are now, which fills the gaps between updates.
  const GLIDE = 100, places = new Map();
  function settle(part, i) {
    const now = performance.now(), smooth = motion() !== 'off';
    for (const f of part.querySelectorAll('.flash')) f.style.animationDelay = `${-Math.round(Date.now() % 1000)}ms`; // redrawing must not restart the blinking
    const seen = new Set();
    part.querySelectorAll('.mv').forEach((m, n) => {
      const to = m.dataset.at.split(' ').map(Number), was = places.get(`${i}:${n}`), key = `${i}:${n}`;
      let from = to;
      if (smooth && was) { const k = Math.min(1, (now - was.time) / GLIDE); from = was.to.map((v, j) => was.from[j] + (v - was.from[j]) * k); }
      if (Math.hypot(from[0] - to[0], from[1] - to[1]) > 130) from = to; // another gauge, after a page change
      seen.add(key); places.set(key, { from, to, time: now });
      const put = ([x, y, a]) => ({ transform: `translate(${x}px,${y}px) rotate(${a}deg)` });
      if (from.some((v, j) => Math.abs(v - to[j]) > 0.02)) m.animate([put(from), put(to)], { duration: GLIDE });
    });
    for (const key of places.keys()) if (key.startsWith(`${i}:`) && !seen.has(key)) places.delete(key);
  }

  // Annunciator light test: every light on, then back to what the aircraft says.
  function lightTest() { test = true; paint(); setTimeout(() => { test = false; paint(); }, 1600); }

  /* ---- Touch ---- */

  const fingers = new Map();
  const spot = (e) => { const r = still.getBoundingClientRect(), k = Math.min(r.width / 720, r.height / 1920); return { x: (e.clientX - r.left - (r.width - 720 * k) / 2) / k, y: (e.clientY - r.top - (r.height - 1920 * k) / 2) / k }; };
  const send = (action) => api.fenix(action);
  const inside = (h, p) => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h;
  const KNOB_CLICK = 13; // drag distance for one click

  function flash(h) {
    const f = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    for (const [k, v] of Object.entries({ x: h.x, y: h.y, width: h.w, height: h.h, rx: 8, fill: '#fff', opacity: 0.16 })) f.setAttribute(k, v);
    live.append(f); setTimeout(() => f.remove(), 130);
  }
  function hold(t, p, done) {
    const k = still.getBoundingClientRect(), s = Math.min(k.width / 720, k.height / 1920);
    ring.style.left = `${k.left + (k.width - 720 * s) / 2 + p.x * s}px`; ring.style.top = `${k.top + (k.height - 1920 * s) / 2 + p.y * s}px`;
    ring.classList.add('on');
    t.timer = setTimeout(() => { ring.classList.remove('on'); t.done = true; flash(t.h); done(); }, 800);
  }
  const act = (h) => { const { x, y, w, h: _, hold: _h, momentary, latch, ...action } = h; send(action); };
  // Which way a switch moves for a touch at this point.
  function choose(h, p) {
    const at = A320.nearest(h.values, S()(h.name));
    const next = at + (p[h.axis] < h.mid ? -1 : 1);
    return next < 0 || next >= h.values.length ? null : h.values[next];
  }
  const leverAt = (h, p) => h.stops[A320.nearest(h.stops.map((s) => s[0]), p.y)][1];

  el.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (e.button) return;
    const p = spot(e), h = board.hits.findLast((x) => inside(x, p)), t = { h, from: p, sent: 0 };
    fingers.set(e.pointerId, t);
    el.setPointerCapture(e.pointerId);
    if (!h) return;
    if (h.hold) {
      if (h.do === 'lever') { const v = leverAt(h, p); if (v !== h.stops[A320.nearest(h.stops.map((s) => s[1]), S()(h.name))][1]) hold(t, p, () => send({ do: 'set', name: h.name, value: v })); } else hold(t, p, () => act(h));
    } else if (h.momentary) { t.down = true; flash(h); send({ do: 'down', name: h.name }); }
    else if (h.do === 'spring') { t.down = true; flash(h); send({ do: 'set', name: h.name, value: h.value }); }
    else if (h.do === 'dial') t.start = S()(h.name);
  });

  el.addEventListener('pointermove', (e) => {
    e.stopPropagation();
    const t = fingers.get(e.pointerId);
    if (!t) return;
    const p = spot(e), dx = p.x - t.from.x, dy = p.y - t.from.y, h = t.h;
    if (Math.hypot(dx, dy) > 26) { t.moved = true; if (t.timer && !t.done) { clearTimeout(t.timer); ring.classList.remove('on'); t.done = true; } }
    if (h?.do === 'turn') {
      const clicks = Math.trunc((dx - dy) / KNOB_CLICK), by = clicks - t.sent; // right or up is more
      if (by) { t.sent = clicks; t.turned = true; send({ do: 'step', name: h.name, by }); }
    }
    if (h?.do === 'dial' && (t.turned || Math.hypot(dx, dy) > 10)) {
      t.turned = true;
      const value = Math.round(Math.min(1, Math.max(0, t.start + (dx - dy) / 260)) * 50) / 50;
      if (dragged?.value !== value) { dragged = { name: h.name, value }; send({ do: 'set', name: h.name, value }); paint(); }
    }
  });

  function lift(e, cancelled) {
    e.stopPropagation();
    const t = fingers.get(e.pointerId);
    if (!t) return;
    fingers.delete(e.pointerId);
    clearTimeout(t.timer); ring.classList.remove('on');
    const h = t.h, p = spot(e);
    if (t.down) { send(h.do === 'spring' ? { do: 'set', name: h.name, value: h.rest } : { do: 'up', name: h.name }); return; }
    if (dragged && h?.name === dragged.name) { const d = dragged; setTimeout(() => { if (dragged === d) { dragged = null; paint(); } }, 600); }
    if (cancelled || t.done || t.turned) return;
    if (t.moved) { // a sideways swipe turns the page
      const dx = p.x - t.from.x, i = A320.SUBS.findIndex(([id]) => id === cockpitSub) + (dx < 0 ? 1 : -1);
      if (h?.do === 'lever' && !h.hold) return send({ do: 'set', name: h.name, value: leverAt(h, p) });
      if (Math.abs(dx) > 110 && Math.abs(dx) > 1.6 * Math.abs(p.y - t.from.y) && A320.SUBS[i]) go(A320.SUBS[i][0]);
      return;
    }
    if (!h) return;
    if (h.hold) { notice('Press and hold to move this one.'); return; }
    flash(h);
    if (h.do === 'sub') go(h.sub);
    else if (h.do === 'list') { checkList = h.list; paint(); }
    else if (h.do === 'tick') { if (!ticks.delete(h.id)) ticks.add(h.id); paint(); }
    else if (h.do === 'untick') { for (const id of [...ticks]) if (id.startsWith(`${checkList}:`)) ticks.delete(id); paint(); }
    else if (h.do === 'page') show(h.page);
    else if (h.do === 'edit') api.edit(page.id, null);
    else if (h.do === 'turn') send({ do: 'step', name: h.name, by: p.x < h.x + h.w / 2 ? -1 : 1 });
    else if (h.do === 'dial') { if (h.latch) send({ do: 'flip', name: h.latch }); }
    else if (h.do === 'select') { const value = choose(h, p); if (value !== null) send({ do: 'set', name: h.name, value }); }
    else if (h.do === 'lever') send({ do: 'set', name: h.name, value: leverAt(h, p) });
    else act(h);
  }
  el.addEventListener('pointerup', (e) => lift(e, false));
  el.addEventListener('pointercancel', (e) => lift(e, true));

  function go(sub) {
    if (sub === cockpitSub) return;
    cockpitSub = sub; paint(); watch();
    if (motion() !== 'off') live.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 160 });
  }
  // The ECAM feed is only read while its page is on screen, so keep saying that it is.
  function watch() { api.ecam(cockpitSub === 'ecam' && (el.isConnected || !beat) && !document.hidden); }
  let beat = null;
  watch();
  beat = setInterval(() => { if (!el.isConnected) return clearInterval(beat); if (cockpitSub === 'ecam') watch(); }, 2500);

  // Let go of anything still held when the page leaves the screen.
  function release() {
    for (const t of fingers.values()) { clearTimeout(t.timer); if (t.down) send(t.h.do === 'spring' ? { do: 'set', name: t.h.name, value: t.h.rest } : { do: 'up', name: t.h.name }); }
    fingers.clear(); ring.classList.remove('on');
  }
  el.cockpit = { paint, lightTest, release, go };
  return el;
}
