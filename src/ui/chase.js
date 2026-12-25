// ChasePlane's cameras on a plan of the aircraft seen from above. Tapping one asks ChasePlane for it directly, so no keyboard shortcut is involved.
const CHASE_TABS = [['cockpit', 'Cockpit'], ['plane', 'Plane'], ['world', 'World']];
const CHASE_GRID = { columns: 3, row: 13.5, edge: 1.5 }; // vw
let chaseMoving = false; // kept outside the page, because saving a spot builds the page again

// Where a view belongs when ChasePlane gives no position, by the words in its name. Fractions of the plan, nose up.
const SPOTS = {
  cockpit: [[/over ?head|ovhd|breaker/i, .5, .1], [/efb|tablet|ipad|flight ?bag/i, .1, .6], [/mcp|fcu|auto ?pilot|glare|efis/i, .5, .34], [/fms|mcdu|cdu|fmc/i, .4, .58], [/pedestal|throttle|thrust|radio|quadrant|trim|flap/i, .5, .7], [/ecam|eicas|upper|lower|engine|gear/i, .5, .46], [/pfd|\bnd\b|instrument|panel|display|gauge/i, .26, .46],
    [/co-?pilot|first officer|\bfo\b/i, .78, .74], [/pilot|captain|\bcapt|\bcpt/i, .22, .74], [/jump|observer/i, .5, .94], [/window|outside/i, .15, .24]],
  plane: [[/cockpit|nose|front|pushback/i, .5, .06], [/engine|nacelle/i, .3, .42], [/winglet|wing ?tip/i, .07, .55], [/wing|flap/i, .2, .5], [/tail|rudder|stabili/i, .5, .93], [/gear|wheel/i, .42, .53], [/chase|behind|rear/i, .5, .98], [/cabin|seat|galley/i, .5, .5]],
};
const SHIFT = { left: [-1, 0], right: [1, 0], front: [0, -1], middle: [0, 0], back: [0, 1] };

// Which plan a view goes on, and where. `span` is the wingspan in metres.
function chasePlace(v, all, span) {
  if (v.mode === 2) return { on: 'world' };
  span ||= 34;
  const liner = span >= 20, long = span * (liner ? 1.05 : 0.8);
  // Inside positions are measured from the pilot's eyes, so the middle of the aircraft is half way to the other seat.
  const other = all.find((o) => o.mode === 0 && o.pos && /co-?pilot|first officer|\bfo\b/i.test(o.name)), middle = other && Math.abs(other.pos[0]) > 0.2 ? other.pos[0] / 2 : liner ? 0.53 : 0.25;
  if (v.mode === 0) {
    const far = v.pos && (v.pos[1] < -3 || Math.abs(v.pos[0] - middle) > 2.2);
    if (!far && !/CABIN/.test(v.theme)) {
      const named = SPOTS.cockpit.some(([re]) => re.test(v.name));
      if (named || !v.pos) return { on: 'cockpit', ...chaseGuess('cockpit', v) };
      const x = Math.min(.85, Math.max(.15, 0.5 + (v.pos[0] - middle) / (Math.abs(middle) * 4))), up = v.pos[3]; // where it looks says more than where it stands
      return { on: 'cockpit', x, y: up > 25 ? .1 : up < -35 ? .62 : .74 - Math.min(.3, Math.max(-.2, v.pos[1] * .4)) };
    }
    if (v.pos) return { on: 'plane', x: 0.5 + (v.pos[0] - middle) / span, y: (liner ? 0.08 : 0.3) - v.pos[1] / long, yaw: v.pos[2] };
  } else if (v.pos && Math.hypot(v.pos[0], v.pos[1]) > 0.5) return { on: 'plane', x: 0.5 + v.pos[0] / span, y: 0.48 - v.pos[1] / long, yaw: v.pos[2] };
  return { on: 'plane', ...chaseGuess('plane', v) };
}
function chaseGuess(on, v) {
  const hit = SPOTS[on].find(([re]) => re.test(v.name)); let [x, y] = hit ? hit.slice(1) : [.5, .7];
  // Two views with one name, such as a left and a right tablet, are told apart by their side.
  for (const s of v.sides) { const [dx, dy] = SHIFT[s]; if (dx) x = 0.5 + dx * Math.max(0.2, Math.abs(x - 0.5)); y += dy * 0.1; }
  return { x, y, yaw: null };
}
// Gives every view its own place in a grid, as near as possible to where it belongs, so labels never cover each other.
function chaseSlots(items, rows, taken = []) {
  const free = [], out = new Map(), near = (i, s) => Math.hypot(i.x - (s.c + .5) / CHASE_GRID.columns, (i.y - (s.r + .5) / rows) * 1.6);
  for (let r = 0; r < rows; r++) for (let c = 0; c < CHASE_GRID.columns; c++) if (!taken.some((s) => s.r === r && s.c === c)) free.push({ r, c });
  const best = (i) => free.reduce((a, s) => (near(i, s) < near(i, a) ? s : a), free[0]);
  for (const i of [...items].sort((a, b) => !!b.moved - !!a.moved || near(a, best(a)) - near(b, best(b)))) { const s = best(i); out.set(i.v.id, s); free.splice(free.indexOf(s), 1); }
  return out;
}

const both = (d) => `<path d="${d}"/><path d="${d}" transform="matrix(-1 0 0 1 100 0)"/>`;
// The drawings, 100 wide and `t` tall, nose up.
function planeArt(t, liner) {
  const y = (f) => (t * f).toFixed(1);
  if (!liner) return `${both(`M44 ${y(.36)} L4 ${y(.39)} Q2 ${y(.46)} 5 ${y(.48)} L44 ${y(.51)}Z`)}${both(`M47 ${y(.86)} L28 ${y(.88)} Q27 ${y(.93)} 30 ${y(.935)} L48 ${y(.94)}Z`)}<path d="M50 ${y(.1)} C56 ${y(.11)} 57.5 ${y(.2)} 57.5 ${y(.34)} C57.5 ${y(.55)} 53 ${y(.8)} 51.5 ${y(.95)} L48.5 ${y(.95)} C47 ${y(.8)} 42.5 ${y(.55)} 42.5 ${y(.34)} C42.5 ${y(.2)} 44 ${y(.11)} 50 ${y(.1)}Z"/><path class="glass" d="M44.5 ${y(.3)} Q50 ${y(.26)} 55.5 ${y(.3)} L54.5 ${y(.36)} H45.5Z"/><path class="fine" d="M34 ${y(.095)} H66"/>`;
  const windows = []; for (let f = .19; f < .82; f += .016) windows.push(`M44.6 ${y(f)}v.9M55.4 ${y(f)}v.9`);
  return `${both(`M43 ${y(.37)} L6 ${y(.55)} Q4 ${y(.57)} 4.5 ${y(.59)} L30 ${y(.545)} L43 ${y(.56)}Z`)}${both(`M27 ${y(.4)} Q31 ${y(.385)} 35 ${y(.4)} L34.5 ${y(.47)} H27.5Z`)}${both(`M46 ${y(.865)} L29 ${y(.925)} Q28 ${y(.945)} 29.5 ${y(.95)} L48 ${y(.935)}Z`)}
  <path d="M50 ${y(.02)} C55 ${y(.03)} 57 ${y(.09)} 57 ${y(.15)} V${y(.72)} C57 ${y(.83)} 53 ${y(.93)} 50.8 ${y(.98)} H49.2 C47 ${y(.93)} 43 ${y(.83)} 43 ${y(.72)} V${y(.15)} C43 ${y(.09)} 45 ${y(.03)} 50 ${y(.02)}Z"/><path class="glass" d="M45.3 ${y(.066)} Q50 ${y(.045)} 54.7 ${y(.066)} L55.6 ${y(.083)} Q50 ${y(.066)} 44.4 ${y(.083)}Z"/><path class="fine" d="${windows.join('')}M50 ${y(.8)}V${y(.97)}"/>`;
}
// The cockpit is laid out flat: the overhead panel first, then the windows, the panels below them and the seats.
function cockpitArt(t) {
  const y = (f) => (t * f).toFixed(1), k = (f) => (t * f).toFixed(1), box = (x, f, w, high, r = 2) => `<rect x="${x}" y="${y(f)}" width="${w}" height="${k(high)}" rx="${r}"/>`, word = (x, f, label) => `<text x="${x}" y="${y(f)}">${label}</text>`;
  const seat = (x) => box(x - 10, .7, 20, .13, 4) + box(x - 11, .825, 22, .035, 2.5), screens = [6, 24, 58, 76].map((x) => `<rect class="glass" x="${x}" y="${y(.415)}" width="16" height="${k(.09)}" rx="1.5"/>`).join('');
  return `${box(24, .015, 52, .175, 3)}<path class="fine" d="M41 ${y(.025)}V${y(.18)}M59 ${y(.025)}V${y(.18)}M27 ${y(.07)}H73M27 ${y(.125)}H73"/>
  <path class="glass" d="M49 ${y(.215)} H24 L4 ${y(.295)} H49ZM51 ${y(.215)} H76 L96 ${y(.295)} H51Z"/>${box(20, .312, 60, .055, 2)}<path class="fine" d="M35 ${y(.32)}V${y(.36)}M50 ${y(.32)}V${y(.36)}M65 ${y(.32)}V${y(.36)}"/>
  ${box(2, .4, 96, .12, 3)}${screens}<rect class="glass" x="42" y="${y(.415)}" width="14" height="${k(.09)}" rx="1.5"/>${box(37, .535, 26, .33, 3)}<path class="fine" d="M40 ${y(.61)}H60M46 ${y(.63)}V${y(.7)}M54 ${y(.63)}V${y(.7)}M40 ${y(.72)}H60M40 ${y(.79)}H60"/>
  ${seat(20)}${seat(80)}${box(1, .555, 16, .085)}${box(83, .555, 16, .085)}${box(41, .905, 18, .06, 4)}
  ${word(50, .055, 'Overhead')}${word(50, .346, 'Autopilot')}${word(9, .604, 'EFB')}${word(91, .604, 'EFB')}${word(50, .7, 'Pedestal')}`;
}

function buildChase(page) {
  const el = h('section', { class: 'page mixer-page chase-page' }); el.dataset.id = page.id;
  const name = h('b'), note = h('small'), plan = h('div', { class: 'plan' }), list = scroller(plan);
  const move = h('button', { class: 'mover', 'aria-label': 'Move the views', onclick: () => { chaseMoving = !chaseMoving; paint(); } }); move.innerHTML = svg('move');
  const act = (what, more) => api.act({ type: 'chase', act: what, ...more });
  const tile = (what, label, ic) => { const b = h('button', { class: 'do', onclick: () => act(what) }); b.innerHTML = svg(ic); b.append(h('span', {}, label)); return b; };
  let tab = 'cockpit', was, drawn = '', places = new Map();
  const tabs_ = CHASE_TABS.map(([id, label]) => h('button', { onclick: () => { tab = id; list.scrollTop = 0; paint(); } }, label));
  const last = tile('back', 'Previous', 'skip-back'), next = tile('next', 'Next', 'skip-forward'), film = tile('cinematic', 'Cinematic', 'clapperboard'), torch = tile('torch', 'Flashlight', 'flashlight');
  const kinds = h('div', { class: 'modes' }, ...tabs_), foot = h('div', { class: 'doing' }, last, next, film, torch);
  el.append(h('div', { class: 'boardhead' }, h('div', { class: 'callhead' }, name, note), move), kinds, list, foot);
  el.insertAdjacentHTML('beforeend', editButton());
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) for (const box of [list, kinds, foot, move]) box.addEventListener(t, (e) => e.stopPropagation()); // the page swipe belongs to the rest

  // In moving mode a view follows the finger and stays where it is dropped.
  function drag(b, v, e) {
    e.preventDefault(); e.stopPropagation();
    const box = plan.getBoundingClientRect(), r = b.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; let at = null;
    b.setPointerCapture(e.pointerId); b.classList.add('held');
    const go = (m) => { m.stopPropagation(); const x = m.clientX - dx - box.left, y = m.clientY - dy - box.top; b.style.left = `${x}px`; b.style.top = `${y}px`; at = [(x + r.width / 2) / box.width, (y + r.height / 2) / box.height].map((n) => Math.min(1, Math.max(0, n))); };
    const end = (m) => { m.stopPropagation(); b.removeEventListener('pointermove', go); b.removeEventListener('pointerup', end); b.removeEventListener('pointercancel', end); b.classList.remove('held'); drawn = ''; if (at && m.type === 'pointerup') api.chaseSpot({ aircraft: status.chase.aircraft, id: v.id, at }); else paint(); };
    b.addEventListener('pointermove', go); b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
  }
  function draw(c, saved) {
    const mine = c.views.filter((v) => places.get(v.id).on === tab), wide = list.clientWidth || innerWidth * .92, vw = innerWidth / 100;
    if (tab === 'world' || !c.ready) {
      plan.className = 'views'; plan.style.height = '';
      if (!c.ready) return plan.replaceChildren(h('p', { class: 'none' }, 'Your ChasePlane views show up here once the sim and ChasePlane are running.'));
      const near = [['tower', 'Tower'], ['runway', 'Runway'], ['parking', 'Parking'], ['spotting', 'Spotting']];
      return plan.replaceChildren(h('p', { class: 'cap' }, 'Nearest'), ...near.map(([id, label]) => h('button', { class: 'view', onclick: () => act(id) }, label)), ...(mine.length ? [h('p', { class: 'cap' }, 'Views')] : []),
        ...mine.map((v) => h('button', { class: 'view', 'data-id': v.id, onclick: () => act('view', { view: v.id, name: v.name, mode: v.mode }) }, v.name)));
    }
    const tall = Math.max(list.clientHeight || 600, Math.ceil(mine.length / CHASE_GRID.columns + 1) * CHASE_GRID.row * vw), rows = Math.floor(tall / (CHASE_GRID.row * vw)), t = tall / wide * 100;
    const items = mine.map((v) => { const p = places.get(v.id), own = saved[v.id]; return { v, yaw: p.yaw, x: Math.min(.97, Math.max(.03, own ? own[0] : p.x)), y: Math.min(.98, Math.max(.02, own ? own[1] : p.y)), moved: !!own }; });
    const slots = chaseSlots(items, rows, tab === 'plane' ? [{ r: 0, c: 1 }] : []), w = wide / CHASE_GRID.columns, hgt = tall / rows, gap = CHASE_GRID.edge * vw / 2, marks = [], dots = [], chips = [];
    for (const i of items) {
      const s = slots.get(i.v.id), cx = (s.c + .5) * 100 / CHASE_GRID.columns, cy = (s.r + .5) * t / rows, x = i.x * 100, y = i.y * t;
      if (!i.moved && tab === 'plane') (dots.push(i.v.id), marks).push(`<g class="dot"><path class="lead" d="M${x} ${y}L${cx} ${cy}"/>${Number.isFinite(i.yaw) ? `<path class="aim" transform="translate(${x} ${y}) rotate(${i.yaw})" d="M0 0L-3.4 -8H3.4Z"/>` : ''}<circle cx="${x}" cy="${y}" r="1.5"/></g>`);
      const b = h('button', { class: 'pin', 'data-id': i.v.id }, h('span', {}, i.v.name));
      b.style.cssText = `left:${s.c * w + gap}px;top:${s.r * hgt + gap}px;width:${w - gap * 2}px;height:${hgt - gap * 2}px`;
      b.addEventListener('pointerdown', (e) => { if (chaseMoving) drag(b, i.v, e); });
      b.addEventListener('click', () => { if (!chaseMoving) act('view', { view: i.v.id, name: i.v.name, mode: i.v.mode }); });
      chips.push(b);
    }
    plan.className = 'plan'; plan.style.height = `${tall}px`;
    plan.innerHTML = `<svg viewBox="0 0 100 ${t.toFixed(1)}"><g class="art">${tab === 'cockpit' ? cockpitArt(t) : planeArt(t, !(status.flight.span && status.flight.span < 20))}</g>${marks.join('')}</svg>`;
    plan.querySelectorAll('.dot').forEach((g, n) => { g.dataset.dot = dots[n]; });
    if (tab === 'plane') { // the nose leads into the cockpit
      const b = h('button', { class: 'pin into', onclick: () => { tab = 'cockpit'; paint(); if (status.chase.mode !== 0) act('inside'); } }); b.innerHTML = svg('armchair'); b.append(h('span', {}, 'Cockpit'));
      b.style.cssText = `left:${w + gap}px;top:${gap}px;width:${w - gap * 2}px;height:${hgt - gap * 2}px`; chips.push(b);
    }
    plan.append(...chips);
    if (!mine.length) plan.append(h('p', { class: 'none over' }, 'No views here yet. Save one in ChasePlane and it shows up by itself.'));
    if (chaseMoving && Object.keys(saved).length) plan.append(h('button', { class: 'chip reset', onclick: () => api.chaseSpot({ aircraft: c.aircraft }) }, 'Put all back'));
  }
  function paint() {
    const c = status.chase, now = c.views.find((v) => v.id === c.view), saved = config.chase?.spots?.[c.aircraft] || {};
    places = new Map(c.views.map((v) => [v.id, chasePlace(v, c.views, status.flight.span)]));
    const on = !c.ready ? null : now ? places.get(now.id).on : ['cockpit', 'plane', 'world'][c.mode] || null;
    if (`${c.mode} ${c.view}` !== was) { was = `${c.mode} ${c.view}`; if (on && !chaseMoving) tab = on; } // follows the camera when it is changed elsewhere
    if (tab === 'world' || !c.ready) chaseMoving = false;
    put(name, chaseMoving ? 'Drag the views' : c.ready ? now?.name || CHASE_TABS[c.mode]?.[1] || page.name : page.name);
    put(note, chaseMoving ? 'Tap the arrows when done' : c.ready ? c.aircraft || 'ChasePlane' : status.sim.connected ? 'Waiting for ChasePlane' : 'Waiting for Flight Simulator');
    tabs_.forEach((b, i) => { const id = CHASE_TABS[i][0]; b.classList.toggle('on', id === tab); b.classList.toggle('live', id === on); });
    move.hidden = !c.ready || tab === 'world'; move.classList.toggle('on', chaseMoving); plan.classList.toggle('moving', chaseMoving);
    const key = JSON.stringify([c.ready, tab, c.views, status.flight.span, saved, chaseMoving, list.clientHeight]);
    if (key !== drawn && !plan.querySelector('.held')) { drawn = key; draw(c, saved); plan.classList.toggle('moving', chaseMoving); }
    for (const b of plan.querySelectorAll('[data-id]')) b.classList.toggle('on', b.dataset.id === c.view);
    for (const g of plan.querySelectorAll('[data-dot]')) g.classList.toggle('on', g.dataset.dot === c.view);
    film.classList.toggle('on', c.cinematic); torch.classList.toggle('on', c.torch);
    for (const b of [last, next, film, torch]) b.disabled = !c.ready;
  }
  el.chase = { paint };
  requestAnimationFrame(() => { if (el.isConnected) paint(); }); // the plan is drawn to the room it gets
  return el;
}
