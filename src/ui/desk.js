// The mixer page, drawn as a mixing desk: a fader and a level meter for each program, and a knob for the whole PC.
const DESK = { bank: 8, across: 4, segments: 30, near: 24, over: 28, from: -135, sweep: 270 };
const polar = (a, r) => { const t = ((a - 90) * Math.PI) / 180; return [70 + r * Math.cos(t), 70 + r * Math.sin(t)]; };
const arcTo = (a, r = 62) => { const [x, y] = polar(DESK.from, r), [u, v] = polar(a, r); return a - DESK.from < 0.5 ? 'M0 0' : `M${x} ${y}A${r} ${r} 0 ${a - DESK.from > 180 ? 1 : 0} 1 ${u} ${v}`; };
const decibels = (p) => (p < 0.005 ? '−∞ dB' : `${Math.round(20 * Math.log10(Math.min(1, p))) || 0} dB`.replace('-', '−'));

// Keeps a control under the finger: shows a move at once, sends it on at most every 90 ms, and ignores older news from the PC for a moment.
function deskValue(show, send) {
  const v = { at: 0, held: false, until: 0, wait: 0, sent: 0 };
  v.news = (n) => { if (!v.held && Date.now() > v.until && n !== v.at) { v.at = n; show(n); } };
  v.move = (n) => {
    n = Math.min(100, Math.max(0, n)); const step = Math.round(n) !== Math.round(v.at); v.at = n; show(n);
    if (!step) return;
    clearTimeout(v.wait); const go = () => { v.sent = Date.now(); send(Math.round(v.at)); }, left = 90 - (Date.now() - v.sent);
    if (left > 0) v.wait = setTimeout(go, left); else go();
  };
  v.drop = () => { v.held = false; v.until = Date.now() + 1200; };
  return v;
}
// `start` returns what turns a pointer position into a value.
function deskDrag(el, value, start) {
  let id = null, read = null;
  el.addEventListener('pointerdown', (e) => { if (id !== null) return; id = e.pointerId; read = start(e); value.held = true; el.classList.add('held'); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) value.move(read(e)); });
  for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, (e) => { if (e.pointerId !== id) return; id = null; value.drop(); el.classList.remove('held'); });
}

function deskChannel(app) {
  const ticks = Array.from({ length: 9 }, (_, i) => `<i class="tick${i % 4 ? '' : ' major'}" style="bottom:${i * 12.5}%">${i % 4 ? '' : `<span>${i * 12.5}</span>`}</i>`).join('');
  const el = h('div', { class: 'channel' });
  el.innerHTML = `<div class="who"><i class="face"></i><span class="cap-text"></span></div><div class="well"><div class="ticks">${ticks}</div><div class="track"><i class="fill"></i></div><div class="led"><i class="lit"></i><i class="top"></i></div><div class="cap"><i class="ring"></i></div></div><b></b><button class="hush"><span></span></button>`;
  const $$ = (s) => el.querySelector(s), well = $$('.well'), cap = $$('.cap'), fill = $$('.fill'), lit = $$('.lit'), top = $$('.top'), hush = $$('.hush');
  $$('.cap-text').textContent = app.name; const face = $$('.face'); face.textContent = [...app.name][0]?.toUpperCase() || '?';
  api.programIcon(app.id).then((src) => { if (src?.startsWith('data:image/')) { face.textContent = ''; face.style.backgroundImage = `url("${src}")`; } }).catch(() => {});
  const c = { el, app, muted: false, high: 0, seen: 0 };
  c.value = deskValue((v) => { cap.style.bottom = `${v}%`; fill.style.height = `${v}%`; put($$('b'), `${Math.round(v)}%`); }, (level) => api.mixer({ id: app.id, level }));
  deskDrag(well, c.value, (e) => { const y = e.clientY, from = c.value.at, tall = $$('.track').clientHeight; return (m) => from + ((y - m.clientY) / tall) * 100; });
  const say = () => { el.classList.toggle('muted', c.muted); put(hush.firstChild, c.muted ? 'Muted' : 'Mute'); hush.setAttribute('aria-label', `${c.muted ? 'Unmute' : 'Mute'} ${app.name}`); };
  hush.onclick = () => { c.muted = !c.muted; c.until = Date.now() + 1200; say(); api.mixer({ id: app.id, mute: c.muted }); };
  c.show = (a) => { c.app = a; c.value.news(a.level); if (Date.now() > (c.until || 0)) c.muted = a.muted; el.classList.toggle('idle', !a.playing); say(); };
  // Whole segments light up, and the highest one stays a moment before it falls.
  c.meter = (p) => {
    const n = Math.round(Math.min(1, p) * DESK.segments), now = Date.now();
    if (n >= c.high) { c.high = n; c.seen = now; } else if (now - c.seen > 900) c.high = Math.max(n, c.high - 1);
    if (n !== c.n) { c.n = n; lit.style.clipPath = `inset(${100 - (n / DESK.segments) * 100}% -2vw 0 -2vw)`; }
    if (c.high !== c.drawn) { c.drawn = c.high; top.style.bottom = `${((c.high - 1) / DESK.segments) * 100}%`; top.className = `top ${c.high < 1 ? 'none' : c.high > DESK.over ? 'over' : c.high > DESK.near ? 'near' : ''}`; }
  };
  c.value.at = -1; c.show(app); c.meter(0);
  return c;
}

function openOutputs() {
  const { outputs } = status.pc;
  openSheet('outputs', 'Play sound on', [scroller(...outputs.map((o) => { const [name, note] = outputName(o); return h('button', { class: `row${o.on ? ' on' : ''}`, onclick: () => { api.mixer({ output: o.id }); closeSheet(); } }, h('span', {}, name, h('small', {}, note)), h('b', {}, o.on ? 'On' : '')); }))]);
}
// "Speakers (Realtek Audio)" reads better in two parts.
const outputName = (o) => (/^(.*?) \((.*)\)$/.exec(o?.name || '') || [0, o?.name || 'No sound device', '']).slice(1);

function buildMixer(page) {
  const el = h('section', { class: 'page desk-page' }); el.dataset.id = page.id;
  const detents = [0, 25, 50, 75, 100].map((v) => { const [x, y] = polar(DESK.from + v * 2.7, 83); return `<i class="detent" data-at="${v}" style="left:${x / 1.4}%;top:${y / 1.4}%">${v}</i>`; }).join('');
  el.innerHTML = `<div class="desk"><div class="desk-top"><button class="where"><span class="cap-text">Playing on</span><b></b></button><div class="sum"><span class="cap-text">Now playing</span><b></b></div></div><div class="split"></div>
    <div class="channels"></div><p class="nobody">Programs show up here once they play sound.</p><div class="banks" hidden></div>
    <div class="master"><div class="knob"><svg viewBox="0 0 140 140"><path class="arc-track" d="${arcTo(135)}"/><path class="arc-on"/></svg><div class="grip"></div><div class="lid"></div><div class="pointer"></div>${detents}</div>
    <div class="side"><span class="cap-text">Master volume</span><b class="big"></b><div class="line cap-text">Channels<b></b></div><div class="line cap-text">Loudest<b></b></div><div class="line cap-text">Peak<b></b></div><div class="pads"><button class="all cap-text"></button><button class="sounds cap-text">Sounds</button></div></div></div></div>`;
  el.insertAdjacentHTML('beforeend', editButton());
  const $$ = (s) => el.querySelector(s), box = $$('.channels'), split = $$('.split'), banks = $$('.banks'), knob = $$('.knob'), [count, loud, peak] = el.querySelectorAll('.line b'), channels = new Map();
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) $$('.desk').addEventListener(t, (e) => { if (!e.target.closest('.desk-top')) e.stopPropagation(); }); // the page swipe starts on the top of the desk
  $$('.where').onclick = openOutputs; $$('.sounds').onclick = openBoard;
  $$('.all').onclick = () => api.act({ type: 'mute', target: 'output' });

  const master = deskValue((v) => {
    const a = DESK.from + (v / 100) * DESK.sweep;
    $$('.pointer').style.transform = $$('.grip').style.transform = `rotate(${a}deg)`;
    $$('.arc-on').setAttribute('d', arcTo(a)); put($$('.big'), `${Math.round(v)}%`);
    for (const d of el.querySelectorAll('.detent')) d.style.opacity = 0.35 + 0.65 * Math.max(0, 1 - Math.abs(v - d.dataset.at) / 25);
  }, (v) => api.volume(v));
  master.at = -1;
  // The knob follows the finger round its middle.
  deskDrag(knob, master, (e) => {
    const r = knob.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, angle = (p) => (Math.atan2(p.clientY - y, p.clientX - x) * 180) / Math.PI;
    let last = angle(e), turned = master.at;
    return (m) => { const now = angle(m); turned = Math.min(100, Math.max(0, turned + (((now - last + 540) % 360) - 180) / 2.7)); last = now; return turned; };
  });

  let bank = 0, order = [], drawn = '', highest = 0, since = 0;
  const deal = () => {
    const pages = Math.ceil(order.length / DESK.bank); bank = Math.min(bank, Math.max(0, pages - 1));
    const mine = order.slice(bank * DESK.bank, (bank + 1) * DESK.bank), key = JSON.stringify([mine, pages, bank]);
    if (key === drawn) return;
    drawn = key; box.replaceChildren(...mine.map((id) => channels.get(id).el)); box.classList.toggle('tall', mine.length <= DESK.across);
    banks.hidden = pages < 2;
    banks.replaceChildren(...Array.from({ length: pages }, (_, i) => h('button', { class: `cap-text${i === bank ? ' on' : ''}`, onclick: () => { bank = i; deal(); } }, `${i * DESK.bank + 1} to ${Math.min(order.length, (i + 1) * DESK.bank)}`)));
  };
  function paint() {
    const { apps, outputs } = status.pc, playing = apps.filter((a) => a.playing);
    // Programs playing now come first. They keep their place while the page is open, so none slides away from a finger.
    const rank = (a) => (a.id === 'system' ? 2 : a.playing ? 0 : 1);
    order = order.filter((id) => apps.some((a) => a.id === id));
    for (const id of channels.keys()) if (!order.includes(id)) channels.delete(id);
    for (const a of [...apps].sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name))) {
      if (!channels.has(a.id)) { channels.set(a.id, deskChannel(a)); order.push(a.id); }
      channels.get(a.id).show(a);
    }
    deal();
    $$('.nobody').hidden = apps.length > 0;
    const [name, note] = outputName(outputs.find((o) => o.on)); put($$('.where b'), note || name);
    put($$('.sum b'), String(playing.length)); put(count, String(apps.length));
    master.news(status.audio?.level ?? 0);
    const muted = !!status.audio?.muted; el.classList.toggle('silent', muted); put($$('.all'), muted ? 'Muted' : 'Mute all');
  }
  const bars = new Map();
  function meters(peaks) {
    let top = 0, who = '';
    const heard = [];
    for (const [id, c] of channels) {
      const p = c.muted ? 0 : Math.min(1, peaks[id] || 0); c.meter(p);
      if (p > top) { top = p; who = c.app.name; }
      if (p > 0.005) heard.push([id, p]);
    }
    // The bar across the top shows who makes up the sound right now.
    for (const [id, b] of bars) if (!channels.has(id)) { b.remove(); bars.delete(id); }
    for (const id of order) { if (!bars.has(id)) { const b = h('i'); bars.set(id, b); split.append(b); } const p = heard.find(([x]) => x === id)?.[1] || 0; bars.get(id).style.flexGrow = p.toFixed(2); bars.get(id).classList.toggle('none', !p); }
    split.classList.toggle('quiet', !heard.length);
    const now = Date.now(); if (top >= highest || now - since > 1500) { highest = top; since = now; put(loud, who || '—'); put(peak, decibels(top)); peak.classList.toggle('over', top * DESK.segments > DESK.over); }
  }
  meters({}); el.mixer = { paint, meters };
  return el;
}
