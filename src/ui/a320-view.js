// The A320 and 737 pages on the deck: keeps the drawing in step with the aircraft and turns touches into cockpit actions.
// For each aircraft: its boards, where its values are, how to send to it, the knob that sets the night glow, and where the pilot left off.
// ticks: checklist items ticked by hand
const CRAFT = {
  a320: { board: A320, link: (status) => status.fenix, send: (a) => api.fenix(a), glow: (S) => S('A_OH_LIGHTING_OVD'), sub: 'ap', list: 0, ticks: new Set() },
  b737: { board: B737, link: (status) => status.b737, send: (a) => api.b737(a), glow: (S) => S('LTS_OvereadPanelKnob') / 150, sub: 'ap', list: 0, ticks: new Set() },
};

function buildCockpit(page, status) {
  const craft = CRAFT[page.header], { board: Boards, ticks } = craft;
  const el = document.createElement('section');
  el.className = `page cockpit-page ${page.header}`;
  el.dataset.id = page.id;
  const box = '<svg viewBox="0 0 720 1920" preserveAspectRatio="xMidYMid meet"></svg>';
  el.innerHTML = box + box + '<div class="hold"></div>';
  const [still, live] = el.querySelectorAll('svg'), ring = el.querySelector('.hold');
  let board, shown = '', parts = [], last = [], test = false, dragged = null;

  const S = () => {
    const read = Boards.reader(craft.link(status), test, status.ecam, ticks);
    read.at = Reading.craft === craft && Reading.list === craft.list ? Reading.item : -1;
    if (!dragged) return read;
    return Object.assign((name) => (name === dragged.name ? dragged.value : read(name)), read); // a control being dragged follows the finger
  };
  const tabs = () => tabList().map((t) => ({ ...t, icon: ICONS[t.icon] || ICONS['circle-dot'] }));

  function paint() {
    const read = S();
    const glow = Math.round(Math.min(1, Math.max(0, craft.glow(read))) * 12) / 12;
    const { setup } = craft.link(status), key = JSON.stringify([craft.sub, glow, tabs(), craft.sub === 'chk' && craft.list, setup]);
    if (key !== shown) {
      shown = key;
      board = Boards.board(craft.sub, glow, { tabs: tabs(), version, list: craft.list, setup });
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
  const { send } = craft;
  const inside = (h, p) => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h;
  const KNOB_CLICK = 13; // drag distance for one click

  function flash(h) {
    const f = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    for (const [k, v] of Object.entries({ x: h.x, y: h.y, width: h.w, height: h.h, rx: 8, fill: '#fff', opacity: 0.16 })) f.setAttribute(k, v);
    live.append(f); setTimeout(() => f.remove(), 130);
  }
  function hold(t, p, done) {
    const k = still.getBoundingClientRect(), o = el.getBoundingClientRect(), s = Math.min(k.width / 720, k.height / 1920);
    ring.style.left = `${k.left - o.left + (k.width - 720 * s) / 2 + p.x * s}px`; ring.style.top = `${k.top - o.top + (k.height - 1920 * s) / 2 + p.y * s}px`;
    ring.classList.add('on');
    t.timer = setTimeout(() => { ring.classList.remove('on'); t.done = true; flash(t.h); done(); }, 800);
  }
  const act = (h) => { const { x, y, w, h: _, hold: _h, momentary, latch, ...action } = h; send(action); };
  // Which way a switch moves for a touch at this point.
  function choose(h, p) {
    const at = Boards.nearest(h.values, S()(h.name));
    const next = at + (p[h.axis] < h.mid ? -1 : 1);
    return next < 0 || next >= h.values.length ? null : h.values[next];
  }
  const leverAt = (h, p) => h.stops[Boards.nearest(h.stops.map((s) => s[0]), p.y)][1];

  el.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (e.button) return;
    const p = spot(e), h = board.hits.findLast((x) => inside(x, p)), t = { h, from: p, sent: 0 };
    fingers.set(e.pointerId, t);
    el.setPointerCapture(e.pointerId);
    if (!h) return;
    if (h.hold) {
      if (h.do === 'lever') { const v = leverAt(h, p); if (v !== h.stops[Boards.nearest(h.stops.map((s) => s[1]), S()(h.name))][1]) hold(t, p, () => send({ do: 'set', name: h.name, value: v })); } else if (h.do === 'select') { // a covered switch moves to the side that was held; at the end of its travel it goes back
        const at = Boards.nearest(h.values, S()(h.name)), v = choose(h, p) ?? h.values[at ? at - 1 : 1];
        hold(t, p, () => send({ do: 'set', name: h.name, value: v }));
      } else hold(t, p, () => act(h));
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
      const clicks = Math.trunc((h.wheel ? dy : dx - dy) / KNOB_CLICK), by = clicks - t.sent; // right or up is more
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
      const dx = p.x - t.from.x, i = Boards.SUBS.findIndex(([id]) => id === craft.sub) + (dx < 0 ? 1 : -1);
      if (h?.do === 'lever' && !h.hold) return send({ do: 'set', name: h.name, value: leverAt(h, p) });
      if (Math.abs(dx) > 110 && Math.abs(dx) > 1.6 * Math.abs(p.y - t.from.y) && Boards.SUBS[i]) go(Boards.SUBS[i][0]);
      return;
    }
    if (!h) return;
    if (h.hold) { notice('Press and hold to move this one.'); return; }
    flash(h);
    if (h.do === 'sub') go(h.sub);
    else if (h.do === 'list') { craft.list = h.list; paint(); }
    else if (h.do === 'tick') { if (!ticks.delete(h.id)) ticks.add(h.id); paint(); }
    else if (h.do === 'untick') { for (const id of [...ticks]) if (id.startsWith(`${craft.list}:`)) ticks.delete(id); paint(); }
    else if (h.do === 'page') show(tabPage(h.page));
    else if (h.do === 'edit') api.edit(page.id, null);
    else if (h.do === 'turn') send({ do: 'step', name: h.name, by: (h.wheel ? p.y > h.y + h.h / 2 : p.x >= h.x + h.w / 2) ? 1 : -1 });
    else if (h.do === 'read') readAloud(craft, () => { if (el.isConnected) paint(); });
    else if (h.do === 'none' && Reading.craft === craft && Reading.item === h.id) Reading.skip = true;
    else if (h.do === 'none') notice('This one ticks itself from the aircraft.');
    else if (h.do === 'dial') { if (h.latch) send({ do: 'flip', name: h.latch }); }
    else if (h.do === 'select') { const value = choose(h, p); if (value !== null) send({ do: 'set', name: h.name, value }); }
    else if (h.do === 'lever') send({ do: 'set', name: h.name, value: leverAt(h, p) });
    else act(h);
  }
  el.addEventListener('pointerup', (e) => lift(e, false));
  el.addEventListener('pointercancel', (e) => lift(e, true));

  function go(sub) {
    if (sub === craft.sub) return;
    craft.sub = sub; paint(); watch(); el.turned?.();
    if (motion() !== 'off') live.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 160 });
  }
  // The ECAM feed is only read while its page is on screen, so keep saying that it is.
  function watch() { if (page.header === 'a320') api.ecam(craft.sub === 'ecam' && (el.isConnected || !beat) && !document.hidden); }
  let beat = null;
  watch();
  beat = setInterval(() => { if (!el.isConnected) return clearInterval(beat); if (craft.sub === 'ecam') watch(); }, 2500);

  // Let go of anything still held when the page leaves the screen.
  function release() {
    for (const t of fingers.values()) { clearTimeout(t.timer); if (t.down) send(t.h.do === 'spring' ? { do: 'set', name: t.h.name, value: t.h.rest } : { do: 'up', name: t.h.name }); }
    fingers.clear(); ring.classList.remove('on');
  }
  el.cockpit = { paint, lightTest, release, go, still, hits: () => board.hits, shape: () => JSON.stringify([craft.sub, craft.sub === 'chk' && craft.list, craft.link(status).setup]) };
  return el;
}
