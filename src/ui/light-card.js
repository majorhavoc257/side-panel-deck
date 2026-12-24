// The card that opens when a light's button is held: brightness, colors, effects, palettes and groups.
const cardEl = document.querySelector('#card');
let card = null, cardTab = 'color', picking = null, busyUntil = 0, cardShape = '';

const SWATCHES = [[255, 0, 0], [255, 90, 0], [255, 170, 0], [255, 230, 0], [0, 255, 0], [0, 255, 170], [0, 200, 255], [0, 60, 255], [130, 0, 255], [255, 0, 200], [255, 60, 120]];
const WHITES = [[2200, 'Candle', '#ffb45e'], [2700, 'Warm', '#ffd09a'], [4000, 'Neutral', '#fff0dc'], [6500, 'Cool', '#e6f0ff']];
const POPULAR = ['Solid', 'Rainbow', 'Colorloop', 'Breathe', 'Aurora', 'Pacifica', 'Fire 2012', 'Candle', 'Twinklefox', 'Meteor', 'Plasma', 'Chase'];

// What the deck calls a light, else its name in Home Assistant.
function lightName(id) {
  for (const p of config.pages) for (const k of Object.values(p.keys)) if (k.action?.type === 'ha' && k.action.entity === id && k.label) return k.label;
  return status.entities[id]?.name || id;
}
const hsv = ([r, g, b]) => {
  const hi = Math.max(r, g, b), d = hi - Math.min(r, g, b);
  const hue = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hue * 60, hi ? d / hi : 0];
};
const fromHsv = (hue, s) => [5, 3, 1].map((n) => { const k = (n + hue / 60) % 6; return Math.round(255 * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))); });

async function openCard(id, tab = 'color') {
  cardTab = tab; cardShape = '';
  drawCard(await api.light(id));
}
function closeCard() {
  if (!card) return;
  card = null; picking = null; cardEl.hidden = true;
  api.light(null);
}

/* ---- Sending. Drags are thinned out, but the last position always goes through. ---- */

let sendTimer, repaintTimer, sentAt = 0, sent = '';
function send(change, now = true) {
  busyUntil = Date.now() + 1200; // the light's own echo must not fight the finger
  clearTimeout(sendTimer); clearTimeout(repaintTimer);
  repaintTimer = setTimeout(() => paintCard(), 1300);
  const id = card.id, wait = 160 - (Date.now() - sentAt);
  const go = () => { sentAt = Date.now(); sent = JSON.stringify(change); api.adjust(id, change); };
  if (now && picking === null && JSON.stringify(change) === sent && Date.now() - sentAt < 400) return; // a drag's last position is often its latest one
  if (now || wait <= 0) go(); else sendTimer = setTimeout(go, wait);
}
// Follows one finger from touch to release. move(event, done) gets every position.
function dragging(el, move) {
  const end = (e) => { if (picking !== el) return; picking = null; if (e.type === 'pointerup') move(e, true); };
  el.addEventListener('pointerdown', (e) => { picking = el; el.setPointerCapture(e.pointerId); move(e, false); });
  el.addEventListener('pointermove', (e) => { if (picking === el) move(e, false); });
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}

/* ---- Parts ---- */

function bar(name, prop, max) {
  const el = h('div', { class: 'bar' }, h('i'), h('span', {}, name), h('b'));
  el.show = (v) => { el.firstChild.style.transform = `scaleX(${v / max})`; el.lastChild.textContent = `${Math.round((v / max) * 100)}`; };
  dragging(el, (e, done) => {
    const r = el.getBoundingClientRect(), v = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * max);
    el.show(v); send({ [prop]: v }, done);
  });
  el.dataset.prop = prop;
  return el;
}

function wheel() {
  const dot = h('i'), el = h('div', { class: 'wheel' }, dot);
  el.show = (color) => {
    dot.hidden = !color;
    if (!color) return;
    const [hue, s] = hsv(color), a = (hue * Math.PI) / 180;
    dot.style.left = `${50 + Math.sin(a) * s * 50}%`; dot.style.top = `${50 - Math.cos(a) * s * 50}%`; dot.style.background = rgb(color);
  };
  dragging(el, (e, done) => {
    const r = el.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
    const color = fromHsv(((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360, Math.min(1, Math.hypot(x, y) / (r.width / 2)));
    el.show(color); send({ rgb: color }, done);
  });
  return el;
}

const chip = (name, on, onclick, props = {}) => h('button', { class: `chip ${on ? 'on' : ''}`, onclick, ...props }, name);
const choices = (names, prop) => h('div', { class: 'two' }, ...names.map((n) => chip(n, false, () => { card[prop] = n; paintCard(); send({ [prop]: n }); }, { 'data-pick': prop, 'data-value': n })));
// A list that scrolls under the finger and glides on after a flick. Done by hand, so it also works
// where Windows sends touches as mouse moves.
function scroller(...kids) {
  const el = h('div', { class: 'scroll' }, ...kids);
  let from = null, moved = false, speed = 0, last = null, glide = 0;
  el.addEventListener('pointerdown', (e) => { cancelAnimationFrame(glide); moved = false; speed = 0; from = { id: e.pointerId, y: e.clientY, top: el.scrollTop }; last = { y: e.clientY, at: e.timeStamp }; });
  el.addEventListener('pointermove', (e) => {
    if (from?.id !== e.pointerId) return;
    if (Math.abs(e.clientY - from.y) > 12) moved = true;
    if (!moved) return;
    el.scrollTop = from.top + from.y - e.clientY;
    const dt = e.timeStamp - last.at;
    if (dt > 0) { speed = speed * 0.5 + ((last.y - e.clientY) / dt) * 0.5; last = { y: e.clientY, at: e.timeStamp }; }
  });
  const stop = (e) => {
    if (from?.id !== e.pointerId) return;
    from = null;
    if (e.timeStamp - last.at > 80 || motion() === 'off') return;
    let at = performance.now(), top = el.scrollTop;
    const step = (now) => { const dt = Math.min(40, now - at); at = now; top += speed * dt; el.scrollTop = top; speed *= Math.exp(-dt / 320); if (Math.abs(speed) > 0.03) glide = requestAnimationFrame(step); };
    glide = requestAnimationFrame(step);
  };
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(t, stop);
  el.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); moved = false; } }, true);
  return el;
}

const plainEffect = () => ['Solid', 'off', 'None'].find((e) => card.effects.includes(e));
const TABS = {
  color: { name: 'Color', has: () => card.colors || card.whites, draw: () => [
    h('div', { class: 'running' }, h('span'), h('button', { class: 'chip', onclick: () => send({ effect: plainEffect() }) }, 'Stop effect')),
    card.colors ? wheel() : null,
    card.colors ? h('div', { class: 'dots' }, ...SWATCHES.map((c) => h('button', { style: `background:${rgb(c)}`, 'aria-label': rgb(c), onclick: () => { card.rgb = c; card.kelvin = null; paintCard(); send({ rgb: c }); } }))) : null,
    card.whites ? h('div', { class: 'whites' }, ...WHITES.map(([k, name, c]) => h('button', { style: `background:${c}`, onclick: () => send({ kelvin: k }) }, name))) : null,
  ] },
  effect: { name: 'Effects', has: () => card.effects.length > 0, draw: () => {
    const top = POPULAR.filter((e) => card.effects.includes(e));
    return [card.speed !== null ? bar('Speed', 'speed', 255) : null, card.intensity !== null ? bar('Intensity', 'intensity', 255) : null,
      card.someEffects ? h('p', {}, 'Some lights in this group have no effects, so they stay as they are.') : null,
      scroller(top.length > 3 ? choices(top, 'effect') : null, top.length > 3 ? h('p', {}, 'All effects') : null, choices(card.effects, 'effect'))];
  } },
  palette: { name: 'Palettes', has: () => card.palettes.length > 0, draw: () => [h('p', {}, 'A palette sets the colors that an effect uses. You won\'t see it while the effect is Solid.'), scroller(choices(card.palettes, 'palette'))] },
  group: { name: 'Group', has: () => true, draw: drawGroup },
};

let chosen = new Set();
function drawGroup() {
  const old = card.group;
  chosen = new Set(old || [card.whole || card.id]);
  const onDeck = new Set(config.pages.flatMap((p) => Object.values(p.keys)).map((k) => k.action?.entity));
  const all = Object.keys(status.entities).filter((id) => /^light\.\w/.test(id) && (status.entities[id].state !== 'unavailable' || chosen.has(id)))
    .map((id) => ({ id, name: lightName(id), rank: (chosen.has(id) ? 0 : 2) + (onDeck.has(id) ? 0 : 1) })).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  const make = old ? h('button', { class: 'wide warn', onclick: async () => { const { id } = card; closeCard(); await api.group({ id, remove: true }); } }, 'Delete group')
    : h('button', { class: 'wide', onclick: async () => { const id = await api.group({ members: [...chosen], page: current }); openCard(id, 'group'); } }, 'Make group');
  const ready = () => { if (!old) make.disabled = chosen.size < 2; };
  const pick = ({ id, name }) => {
    const b = chip(name, chosen.has(id), () => {
      if (old && chosen.has(id) && chosen.size === 1) return notice('A group needs at least one light. Use Delete group to remove it.');
      if (!chosen.delete(id)) chosen.add(id);
      b.classList.toggle('on', chosen.has(id)); ready();
      if (old) api.group({ id: card.id, members: [...chosen] });
    });
    return b;
  };
  ready();
  return [h('p', {}, old ? 'Tap lights to add or remove them. You can rename the group in the editor.' : 'Pick the lights to control together. The group gets its own button on this page.'), scroller(h('div', { class: 'two' }, ...all.map(pick))), make];
}

/* ---- Drawing ---- */

function drawCard(next) {
  if (!next) { closeCard(); return; }
  card = next;
  cardEl.hidden = false;
  // Rebuild only when the light offers something else than before. Otherwise lists keep their scroll position.
  const shape = JSON.stringify([card.id, cardTab, card.gone, card.colors, card.whites, card.dims, card.parts, card.effects.length, card.palettes.length, card.speed === null, !!card.group]);
  if (shape !== cardShape) {
    cardShape = shape; picking = null;
    if (!TABS[cardTab].has()) cardTab = Object.keys(TABS).find((t) => TABS[t].has());
    const part = (id, name) => chip(name, card.id === id, () => openCard(id, cardTab));
    cardEl.replaceChildren(h('div', { class: 'sheet' },
      h('div', { class: 'top' }, h('b', {}, card.group ? card.name : lightName(card.id)), h('button', { class: 'power', 'aria-label': 'On or off', onclick: () => { const on = card.state !== 'on'; card.state = on ? 'on' : 'off'; paintCard(); send({ on }); } }),
        h('button', { class: 'shut', 'aria-label': 'Close', onclick: closeCard })),
      card.parts.length ? h('div', { class: 'parts' }, part(card.whole, 'All'), ...card.parts.map((p, i) => part(p, card.parts.length < 4 && lightName(p) !== status.entities[p]?.name ? lightName(p) : `Part ${i + 1}`))) : null,
      ...(card.gone ? [h('p', {}, 'Home Assistant can\'t reach this light right now.')] : [card.dims ? bar('Brightness', 'brightness', 100) : null]),
      h('div', { class: 'pick' }, ...Object.entries(TABS).filter(([, t]) => t.has()).map(([id, t]) => chip(t.name, id === cardTab, () => { cardTab = id; drawCard(card); }))),
      h('div', { class: 'body' }, ...TABS[cardTab].draw().filter(Boolean))));
    cardEl.querySelector('.power').innerHTML = svg('power'); cardEl.querySelector('.shut').innerHTML = svg('x');
    paintCard(true);
  } else if (!picking && Date.now() > busyUntil) paintCard();
}

function paintCard(first) {
  if (!card || (picking && !first)) return;
  const on = card.state === 'on', color = card.rgb && Math.max(...card.rgb) ? card.rgb : null;
  cardEl.style.setProperty('--c', color ? rgb(color) : 'var(--light)');
  cardEl.querySelector('.sheet').classList.toggle('lit', on);
  for (const b of cardEl.querySelectorAll('.bar')) b.show(b.dataset.prop === 'brightness' ? (on ? Math.round(((card.brightness ?? 255) / 255) * 100) : 0) : card[b.dataset.prop] ?? 0);
  cardEl.querySelector('.wheel')?.show(color);
  for (const c of cardEl.querySelectorAll('[data-pick]')) c.classList.toggle('on', card[c.dataset.pick] === c.dataset.value);
  const running = cardEl.querySelector('.running'), plain = plainEffect();
  if (running) { running.hidden = !on || !card.effect || !plain || card.effect === plain; running.firstChild.textContent = `Running: ${card.effect}`; }
}

api.onLight((next) => { if (card && (!next || next.id === card.id)) drawCard(next); });
cardEl.addEventListener('pointerdown', (e) => { if (e.target === cardEl) closeCard(); });
