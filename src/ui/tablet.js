// The flight bag. It runs on top of deck.js, which draws the map and the cockpit pages, and adds the rail, the split boards, the live screens and the columns.
(() => {
const wire = deckLink.ipcRenderer, LARGE = ['map', 'a320', 'b737'];
const kept = (() => { try { return JSON.parse(localStorage.bag || '{}'); } catch { return {}; } })();
const keep = (some) => { Object.assign(kept, some); try { localStorage.bag = JSON.stringify(kept); } catch { /* private browsing */ } };
const bag = h('div', { id: 'bag', hidden: true }), rail = h('nav', { id: 'rail' }), lostEl = h('div', { id: 'lost', hidden: true }, h('b', {}, 'Looking for the PC'), h('span', {}, 'The flight bag comes back by itself once the deck answers.'));
document.body.prepend(rail); stage.after(bag); document.body.append(lostEl);
window.deckLost = (yes) => { setTimeout(() => { lostEl.hidden = false; }, yes ? 1500 : 0); };

/* ---- Where to go ---- */

const PLACES = { map: ['Map', 'map'], cockpit: ['Cockpit', 'sliders-vertical'], screens: ['Screens', 'monitor'], deck: ['Deck', 'layout-grid'], fenix: ['Fenix EFB', 'clipboard'] };
let place = null, leave = null;
const flying = () => (status.fenix.ready ? 'a320' : status.b737.loaded ? 'b737' : null);
const pageFor = (header) => config.pages.find((p) => p.header === header);
function go(to) {
  if (to === 'fenix' && !status.fenix.ready) to = 'map';
  if (to === place) return;
  leave?.(); leave = null; closeSheet();
  place = to; keep({ place: to });
  const large = to === 'map' || to === 'cockpit';
  stage.hidden = !large; bag.hidden = large; bag.replaceChildren();
  if (to === 'map') turn(pageFor('map').id);
  else if (to === 'cockpit') turn(pageFor(flying() || kept.craft || 'b737').id);
  else leave = { screens: openScreens, deck: openColumns, fenix: openFenix }[to]();
  paintRail(); paint(); view?.fitBoards?.();
}
const zulu = h('div', { class: 'zulu' }, h('b'), 'UTC');
function paintRail() {
  const list = Object.keys(PLACES).filter((id) => id !== 'fenix' || status.fenix.ready);
  if (rail.dataset.key !== list.join()) {
    rail.dataset.key = list.join();
    rail.replaceChildren(...list.map((id) => { const b = h('button', { onclick: () => go(id) }); b.dataset.id = id; b.innerHTML = svg(PLACES[id][1]); b.append(h('span', {}, PLACES[id][0])); return b; }), zulu);
  }
  for (const b of rail.querySelectorAll('button')) { b.classList.toggle('on', b.dataset.id === place); b.setAttribute('aria-current', b.dataset.id === place); }
  put(zulu.firstChild, new Date().toISOString().slice(11, 16));
}
// Only the map and the cockpits are drawn here. Any other page belongs in a column.
const turn = show;
show = (id, how) => { const p = pageOf(id); if (p && !LARGE.includes(p.header)) { go('deck'); return; } turn(id, how); };
for (const type of ['pointermove', 'pointerup']) stage.addEventListener(type, (e) => { if (e.target === stage) e.stopImmediatePropagation(); }, true); // no swiping to the deck's next page

/* ---- A cockpit board in two halves ---- */

const END = 1722; // below this a board has only its own tabs, which the row on top replaces
const oneBoard = buildCockpit;
buildCockpit = (page, status_) => {
  const Boards = CRAFT[page.header].board, el = h('section', { class: 'page halves' }), subs = h('div', { class: 'subs' }), halves = [oneBoard(page, status_), oneBoard(page, status_)], boxes = halves.map((x) => h('div', {}, x)), boards = h('div', { class: 'boards' }, ...boxes);
  el.dataset.id = page.id; el.append(subs, boards);
  const craft = CRAFT[page.header];
  subs.append(h('div', { class: 'craft' }, ...[['a320', 'A320'], ['b737', '737']].map(([id, name]) => h('button', { class: id === page.header ? 'on' : '', onclick: () => { keep({ craft: id }); if (id !== page.header) turn(pageFor(id).id); } }, name))),
    ...Boards.SUBS.map(([id, name]) => { const b = h('button', { onclick: () => halves[0].cockpit.go(id) }, name.replace('|', ' ')); b.dataset.sub = id; return b; }));

  // The cut goes where it touches no control and, if it can, no lettering and no panel.
  let shape = '', cut = 860;
  function findCut() {
    const now = halves[0].cockpit.shape();
    if (now === shape) return;
    shape = now;
    const hits = halves[0].cockpit.hits().filter((x) => x.y < END), still = halves[0].cockpit.still, top = still.getBoundingClientRect(), k = top.width / 720;
    const boxesOf = (what) => [...still.querySelectorAll(what)].map((x) => { const r = x.getBoundingClientRect(); return { y: (r.top - top.top) / k, h: r.height / k, w: r.width / k }; });
    const panels = boxesOf('rect, path').filter((r) => r.w >= 300 && r.h >= 40 && r.h < 1800), words = boxesOf('text');
    const through = (list, y) => list.filter((r) => r.y < y && r.y + r.h > y).length;
    let best = Infinity;
    for (let y = 520; y <= 1200; y += 2) { const cost = through(hits, y) * 100 + through(words, y) * 20 + through(panels, y) * 10 + Math.abs(y - 861) / 40; if (cost < best) { best = cost; cut = y; } }
  }
  let fitted = '';
  function fitBoards() {
    const W = boards.clientWidth, H = boards.clientHeight;
    if (!W || !H) return;
    if (!fitted) Object.assign(halves[0].style, { width: '720px', height: '1920px' }); // a size to measure at
    findCut();
    const key = [W, H, cut].join();
    if (key === fitted) return;
    fitted = key;
    const one = Math.min(W / 720, H / END), two = Math.min((W - 6) / 1440, H / Math.max(cut, END - cut)), split = two > one, k = Math.max(one, two);
    [[0, split ? cut : END], [cut, END]].forEach(([from, to], i) => {
      boxes[i].hidden = i === 1 && !split;
      Object.assign(boxes[i].style, { width: `${720 * k}px`, height: `${(to - from) * k}px`, display: i === 1 && !split ? 'none' : '' });
      Object.assign(halves[i].style, { width: `${720 * k}px`, height: `${1920 * k}px`, top: `${-from * k}px` });
    });
  }
  function paintBoards() {
    if (stage.hidden) return;
    for (const x of halves) x.cockpit.paint();
    for (const b of subs.querySelectorAll('[data-sub]')) b.classList.toggle('on', b.dataset.sub === craft.sub);
    fitBoards();
  }
  for (const x of halves) x.turned = paintBoards;
  el.fitBoards = () => { fitted = ''; fitBoards(); };
  el.cockpit = { paint: paintBoards, lightTest: () => halves.forEach((x) => x.cockpit.lightTest()), release: () => halves.forEach((x) => x.cockpit.release()), go: (sub) => halves[0].cockpit.go(sub) };
  return el;
};
new ResizeObserver(() => view?.fitBoards?.()).observe(stage);

/* ---- Live screens ---- */

// The displays the deck can read by itself, cut out of their cockpit pages.
const READ = {
  b737: [{ sub: 'cdu', name: 'CDU', box: [66, 20, 588, 640], on: () => status.b737.ready }],
  a320: [{ sub: 'mcdu', name: 'MCDU', box: [66, 30, 588, 580], on: () => status.fenix.ready }, { sub: 'ecam', name: 'ECAM', box: [0, 0, 720, 1190], on: () => status.fenix.ready }],
};
function openScreens() {
  const box = h('div', { class: 'screens' }), tiles = new Map(), help = h('div', { class: 'howto' });
  let over = false, single = null, windows = null;
  bag.append(box);
  const add = (id, w, hgt, tile) => { tile.shape = w / hgt; tiles.set(id, tile); box.append(tile); };

  function readTile({ sub, name, box: [x, y, w, hgt] }, header) {
    const craft = CRAFT[header], el = h('button', { class: 'screen', 'aria-label': `Open the ${name}`, onclick: () => { craft.sub = sub; go('cockpit'); } });
    el.innerHTML = `<svg class="crop cockpit-page ${header}" viewBox="${x} ${y} ${w} ${hgt}" preserveAspectRatio="xMidYMid meet" style="position:absolute"><g></g><g></g></svg>`;
    const [still, live] = el.querySelectorAll('g'); let shown = '', last = [], parts = [], board = null;
    el.paint = () => {
      const read = craft.board.reader(craft.link(status), false, status.ecam, craft.ticks), glow = Math.round(Math.min(1, Math.max(0, craft.glow(read))) * 12) / 12;
      if (shown !== String(glow)) { shown = String(glow); board = craft.board.board(sub, glow, { tabs: [], version, list: 0 }); still.innerHTML = board.still; live.innerHTML = board.live.map(() => '<g></g>').join(''); parts = [...live.children]; last = []; }
      board.live.forEach((draw, i) => { const s = draw(read); if (s !== last[i]) { last[i] = s; parts[i].innerHTML = s; for (const m of parts[i].querySelectorAll('.mv')) { const [mx, my, a] = m.dataset.at.split(' '); m.style.transform = `translate(${mx}px,${my}px) rotate(${a}deg)`; } } });
    };
    return el;
  }

  // A window of the simulator, as video. If no picture comes in eight seconds, plain pictures take over.
  function windowTile(w) {
    const says = h('span', { class: 'says' }), film = h('video', { autoplay: true, muted: true, playsInline: true }), still = h('img', { alt: '', hidden: true });
    film.setAttribute('playsinline', ''); film.setAttribute('muted', '');
    const el = h('button', { class: 'screen', 'aria-label': w.name || 'Cockpit screen', onclick: () => { if (!el.going) { el.begin(); return; } single = single === w.id ? null : w.id; fitTiles(); } }, film, still, says);
    let peer = null, timer = 0, stills = false;
    el.sized = (now) => { w = now; const shape = w.w / w.h; if (el.going && Math.abs(el.shape - shape) > 0.005) { el.shape = shape; fitTiles(); } }; // the part inside the window's frame
    const tell = (text, icon) => { says.hidden = !text; says.innerHTML = icon ? svg(icon) : ''; if (text) says.append(h('span', {}, text)); };
    const ask = () => wire.invoke('cast', { id: w.id, as: stills ? 'stills' : 'video' }).catch((e) => tell(e.message));
    const fallBack = () => { if (over || stills || !el.going) return; stills = true; peer?.close(); peer = null; film.hidden = true; wire.send('log', 'live screen: no video, using pictures'); ask(); };
    el.begin = () => { if (el.going) return; el.going = true; tell('Starting…'); timer = setTimeout(fallBack, 8000); ask(); };
    el.end = () => { clearTimeout(timer); peer?.close(); peer = null; if (el.going) wire.send('cast', { id: w.id, stop: true }); el.going = false; };
    film.onresize = film.onloadedmetadata = () => { if (film.videoWidth) el.sized(w); };
    film.onplaying = () => { clearTimeout(timer); tell(''); };
    el.hear = async (n) => {
      if (n.offer) {
        peer?.close(); const p = peer = new RTCPeerConnection();
        p.ontrack = (e) => { film.srcObject = e.streams[0] || new MediaStream([e.track]); film.play().catch(() => {}); };
        p.onconnectionstatechange = () => { if (p.connectionState === 'failed') fallBack(); };
        try {
          await p.setRemoteDescription({ type: 'offer', sdp: n.offer }); await p.setLocalDescription(await p.createAnswer());
          if (p.iceGatheringState !== 'complete') await new Promise((done) => { setTimeout(done, 1500); p.addEventListener('icegatheringstatechange', () => { if (p.iceGatheringState === 'complete') done(); }); });
          if (peer === p) wire.send('cast', { id: w.id, answer: p.localDescription.sdp });
        } catch (e) { wire.send('log', `live screen: ${e.message}`); fallBack(); }
      } else if (n.still) { clearTimeout(timer); still.hidden = false; still.src = n.still; tell(''); el.sized(w); }
      else if (n.error) { if (stills) tell(`This screen could not be shown: ${n.error}`); else fallBack(); }
      else if (n.ended) { el.end(); look(); }
    };
    if (w.main) tell('Tap to watch the sim itself', 'play'); else el.begin();
    return el;
  }

  // Every tile as big as they all can be: rows of equal height, as many as give the most picture.
  function fitTiles() {
    const W = box.clientWidth, H = box.clientHeight, list = [...tiles.entries()].filter(([id]) => single === null || !tiles.has(single) || id === single).map(([, t]) => t), GAP = 12;
    for (const t of tiles.values()) t.hidden = !list.includes(t);
    if (!W || !H) return;
    const all = help.isConnected && single === null ? [...list, Object.assign(help, { shape: 1.25 })] : list;
    let best = null;
    for (let rows = 1; rows <= all.length; rows++) {
      const total = all.reduce((a, t) => a + t.shape, 0), lines = [[]]; let sum = 0;
      for (const t of all) { if (sum + t.shape / 2 > (total / rows) * lines.length && lines.at(-1).length && lines.length < rows) lines.push([]); lines.at(-1).push(t); sum += t.shape; }
      const tall = Math.min((H - GAP * (lines.length - 1)) / lines.length, ...lines.map((l) => (W - GAP * (l.length - 1)) / l.reduce((a, t) => a + t.shape, 0)));
      if (!best || tall > best.tall) best = { tall, lines };
    }
    help.hidden = single !== null;
    for (const t of all) { t.style.height = `${Math.floor(best.tall)}px`; t.style.width = `${Math.floor(best.tall * t.shape)}px`; }
  }

  async function look() {
    const found = await wire.invoke('screens').catch(() => null);
    if (over || !found) return;
    windows = found;
    const craft = flying(), want = new Set();
    for (const r of READ[craft] || []) if (r.on()) { const id = `${craft}:${r.sub}`; want.add(id); if (!tiles.has(id)) add(id, r.box[2], r.box[3], readTile(r, craft)); }
    for (const w of windows) { want.add(w.id); if (!tiles.has(w.id)) add(w.id, w.main ? 1 : w.w, w.main ? 1 : w.h, windowTile(w)); else tiles.get(w.id).sized(w); }
    for (const [id, t] of tiles) if (!want.has(id)) { t.end?.(); t.remove(); tiles.delete(id); }
    // The sim's own view comes last, after the displays.
    for (const w of windows.filter((x) => x.main)) if (box.lastElementChild !== tiles.get(w.id)) box.append(tiles.get(w.id));
    const text = !status.sim.connected && !windows.length ? ['No flight yet', 'The screens show up here once Flight Simulator is running.'] : !windows.some((w) => !w.main) ? ['Add the main displays', 'In the sim, hold Right Alt and click a display such as the PFD. It opens in its own window on the PC, and shows up here within a few seconds.'] : null;
    if (text) { help.replaceChildren(h('b', {}, text[0]), h('span', {}, text[1])); if (!help.isConnected || help.nextSibling) box.append(help); } else help.remove();
    fitTiles(); draw();
  }
  const draw = () => { for (const t of tiles.values()) t.paint?.(); };
  const heard = (_e, n) => { if (!over) tiles.get(n.id)?.hear?.(n); };
  castEars.add(heard); screenPaint = draw;
  const size = new ResizeObserver(fitTiles); size.observe(box);
  look();
  const watch = () => { if (flying() === 'a320' && !document.hidden) api.ecam(true); };
  watch();
  const timer = setInterval(() => { if (!document.hidden) { watch(); look(); } }, 3000);
  return () => { over = true; clearInterval(timer); size.disconnect(); castEars.delete(heard); screenPaint = null; api.ecam(false); for (const t of tiles.values()) t.end?.(); };
}
const castEars = new Set(); let screenPaint = null;
wire.on('cast', (e, n) => { for (const f of castEars) f(e, n); });

/* ---- Deck pages next to each other ---- */

function openColumns() {
  const box = h('div', { class: 'columns' }), frames = [];
  bag.append(box);
  const usual = ['media', 'lights', 'airport', 'home'].filter((id) => pageOf(id)), rest = config.pages.filter((p) => !p.hidden && !LARGE.includes(p.header)).map((p) => p.id);
  const first = (i) => (pageOf(kept.columns?.[i]) ? kept.columns[i] : [...new Set([...usual, ...rest])][i] || config.pages[0].id);
  function fill() {
    const n = Math.max(1, Math.min(4, Math.round(box.clientWidth / Math.max(300, box.clientHeight * 0.44))));
    while (frames.length > n) frames.pop().remove();
    while (frames.length < n) { const f = h('iframe', { title: 'Deck page', src: `column?page=${encodeURIComponent(first(frames.length))}` }); frames.push(f); box.append(f); }
  }
  window.columnTurned = (frame, id) => { const i = frames.indexOf(frame); if (i < 0) return; const list = frames.map((_, n) => kept.columns?.[n] || first(n)); list[i] = id; keep({ columns: list }); };
  const size = new ResizeObserver(() => { if (box.clientWidth) fill(); }); size.observe(box);
  return () => { size.disconnect(); };
}

// The Fenix app serves its own tablet to the home network.
function openFenix() { bag.append(h('iframe', { class: 'fenix-tablet', title: 'Fenix EFB', src: `http://${location.hostname}:8083/` })); return null; }

/* ---- Start ---- */

let craftSeen = null;
function settle() {
  const now = flying();
  if (now !== craftSeen) { craftSeen = now; if (now) { keep({ craft: now }); if (place === 'cockpit') turn(pageFor(now).id); } if (place === 'fenix' && now !== 'a320') go('map'); }
  paintRail(); screenPaint?.();
}
api.load().then(() => { // deck.js has its own answer by now
  craftSeen = flying();
  go(Object.hasOwn(PLACES, kept.place) ? kept.place : 'map');
  let drawn = 0;
  api.onStatus(() => { drawn ||= requestAnimationFrame(() => { drawn = 0; settle(); }); });
  setInterval(paintRail, 5000);
});
})();
