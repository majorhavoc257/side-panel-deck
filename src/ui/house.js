// The front door, cameras, the day ahead and packages.

/* ---- Cameras ---- */

const Live = { peers: new Map() }; // stream id -> what to do with its news
Live.early = new Map(); // news that came before its stream was ready to hear it
api.onStream(({ id, ...news }) => { const hear = Live.peers.get(id); if (hear) hear(news); else Live.early.set(id, [...(Live.early.get(id) || []), news]); });

// Shows a camera in a box. Pictures come first; video takes over when Home Assistant can stream this camera.
function watchCamera(box, entity, { every = 0, video = true } = {}) {
  const canvas = h('canvas'), says = h('span', { class: 'wait' }, 'Asking the camera…');
  box.replaceChildren(canvas, says);
  let over = false, timer = 0, peer = null, id = null, failed = 0;
  async function picture() {
    if (over) return;
    const began = performance.now(), r = await api.house('snap', entity).catch(() => null);
    if (over) return;
    if (r?.data) {
      try {
        const image = await createImageBitmap(new Blob([r.data]));
        if (!over) { canvas.width = image.width; canvas.height = image.height; canvas.getContext('2d').drawImage(image, 0, 0); box.classList.toggle('tall', image.height > image.width); says.hidden = true; failed = 0; }
        image.close();
      } catch { failed++; }
    } else failed++;
    if (failed > 2) { says.hidden = false; put(says, r?.error || 'This camera is not answering.'); }
    if (!over) timer = setTimeout(picture, failed ? 3000 : Math.max(every || 350, every ? 0 : 450 - (performance.now() - began)));
  }
  async function stream() {
    const r = await api.house('stream', entity).catch(() => null); // how to connect, when it can
    if (over || !r?.config) return;
    peer = new RTCPeerConnection(r.config);
    peer.addTransceiver('video', { direction: 'recvonly' });
    if (r.channel) peer.createDataChannel(r.channel);
    const film = h('video', { autoplay: true, muted: true, playsInline: true }), early = [];
    peer.ontrack = (e) => { film.srcObject = e.streams[0] || new MediaStream([e.track]); };
    film.onplaying = () => { if (over) return; clearTimeout(timer); timer = -1; box.classList.toggle('tall', film.videoHeight > film.videoWidth); canvas.hidden = true; says.hidden = true; film.hidden = false; };
    film.hidden = true; box.append(film);
    const giveUp = () => { if (over) return; peer.close(); film.remove(); canvas.hidden = false; if (timer === -1) picture(); };
    peer.onconnectionstatechange = () => { if (['failed', 'disconnected'].includes(peer.connectionState)) giveUp(); };
    let session = null;
    const tell = (c) => api.house('candidate', { entity, session, candidate: c });
    peer.onicecandidate = (e) => { if (!e.candidate?.candidate) return; const c = e.candidate.toJSON(); if (session) tell(c); else early.push(c); };
    try {
      await peer.setLocalDescription(await peer.createOffer());
      const got = await api.house('offer', { entity, sdp: peer.localDescription.sdp });
      if (!got?.id) throw new Error(got?.error || 'refused');
      id = got.id;
      if (over) { api.house('hang', id); return; }
      const waiting = []; let answered = false;
      const hear = async (n) => {
        if (n.type === 'session') { session = n.session_id; early.splice(0).forEach(tell); }
        else if (n.type === 'answer') { await peer.setRemoteDescription({ type: 'answer', sdp: n.answer }); answered = true; for (const c of waiting.splice(0)) await peer.addIceCandidate(c); }
        else if (n.type === 'candidate') { const c = { ...n.candidate, sdpMLineIndex: n.candidate.sdpMLineIndex ?? 0 }; if (answered) await peer.addIceCandidate(c); else waiting.push(c); }
        else if (n.type === 'error') giveUp();
      };
      let line = Promise.resolve();
      const queue = (n) => { line = line.then(() => (over ? null : hear(n))).catch((e) => { console.warn('camera stream:', e.message); }); };
      Live.peers.set(id, queue); (Live.early.get(id) || []).forEach(queue); Live.early.clear();
    } catch (e) { console.warn('camera stream:', e.message); giveUp(); }
  }
  picture(); if (video) stream();
  return () => { over = true; clearTimeout(timer); peer?.close(); if (id !== null) { Live.peers.delete(id); api.house('hang', id); } };
}

/* The camera wall: every camera, a new picture every couple of seconds. */
function openWall() { closeSheet(); const p = config.pages.find((x) => x.header === 'cameras'); if (p) show(p.id); else notice('Add a Camera wall page in the editor first.'); }
function buildWall(page) {
  const el = document.createElement('section'); el.className = 'page mixer-page wall-page'; el.dataset.id = page.id;
  const grid = h('div', { class: 'wall' }), note = h('small'), list = scroller(grid), back = h('button', { class: 'back', 'aria-label': 'Back' }); back.innerHTML = svg('chevron-left'); back.hidden = !page.hidden;
  el.append(h('div', { class: 'boardhead' }, back, h('div', { class: 'callhead' }, h('b', {}, page.name), note)), list);
  el.insertAdjacentHTML('beforeend', editButton());
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) list.addEventListener(t, (e) => e.stopPropagation());
  let cameras = null, asked = 0, shown = '', running = false;
  const idle = () => saving() || !!sheet;
  // One camera after another, so a house full of them does not swamp Home Assistant.
  async function round(tiles) {
    for (const tile of tiles) {
      while (el.isConnected && idle()) await new Promise((r) => setTimeout(r, 500));
      if (!el.isConnected || !tile.isConnected) return;
      const r = await api.house('snap', tile.dataset.id).catch(() => null);
      let ok = false;
      if (r?.data) try { const im = await createImageBitmap(new Blob([r.data]), { resizeWidth: 720, resizeQuality: 'medium' }), c = tile.querySelector('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); im.close(); ok = true; } catch { /* not a picture */ }
      tile.classList.toggle('seen', ok || (tile.classList.contains('seen') && (tile.missed = (tile.missed || 0) + 1) < 4)); if (ok) tile.missed = 0;
    }
  }
  async function run() {
    if (running) return; running = true;
    while (el.isConnected || !shown) {
      const tiles = [...grid.children], began = performance.now(); if (!tiles.length) break;
      await Promise.all([round(tiles.filter((_, i) => i % 2 === 0)), round(tiles.filter((_, i) => i % 2))]);
      await new Promise((r) => setTimeout(r, Math.max(300, (calm() ? 10000 : 2000) - (performance.now() - began))));
    }
    running = false;
  }
  function paint() {
    if (window.PREVIEW) { put(note, 'Your cameras show up here on the deck'); return; }
    if (status.ha.status !== 'connected') { put(note, 'Waiting for Home Assistant'); return; }
    if (Date.now() - asked > 60000) { asked = Date.now(); api.house('sources').then((r) => { cameras = r?.cameras || []; paint(); }, () => {}); }
    if (!cameras) return;
    const all = cameras.filter((c) => !c.gone && !config.cameras.skip.includes(c.id));
    put(note, all.length ? `${all.length} camera${all.length > 1 ? 's' : ''}` : 'No cameras to show');
    const key = JSON.stringify(all.map((c) => [c.id, c.name]));
    if (key === shown) return; shown = key;
    grid.classList.toggle('two', all.length > 4);
    grid.replaceChildren(...all.map((c) => { const b = h('button', { class: 'cam', 'data-id': c.id, onclick: () => openCamera(c.id) }, h('canvas'), h('i'), h('span', {}, c.name)); b.querySelector('i').innerHTML = svg('video'); return b; }));
    run();
  }
  el.wall = { paint };
  return el;
}

let doorTold = 0, sideways = false; // sideways: the picture is turned to use the whole height
async function openCamera(entity, { title = '', why = '' } = {}) {
  const r = await api.house('sources'), all = (r?.cameras || []).filter((c) => !c.gone);
  let now = entity || config.door.camera || all[0]?.id;
  if (!now) return notice(status.ha.status === 'connected' ? 'Home Assistant has no cameras.' : 'Connect Home Assistant in Settings to see your cameras.');
  const box = h('div', { class: `film${sideways ? ' side' : ''}` }), picks = h('div', { class: 'picks' }); let stop = null;
  const look = (id) => {
    stop?.(); now = id; stop = watchCamera(box, id);
    if (!title) put(sheetEl.querySelector('.top b'), all.find((c) => c.id === id)?.name || 'Camera');
    for (const b of picks.children) b.classList.toggle('on', b.dataset.id === id);
  };
  // The chosen one and its neighbours come first, so the package camera sits next to the doorbell.
  const root = (now.match(/^camera\.[a-z0-9]+/) || [''])[0], list = [...all].sort((a, b) => (b.id === now) - (a.id === now) || b.id.startsWith(root) - a.id.startsWith(root) || a.name.localeCompare(b.name));
  picks.append(...list.map((c) => h('button', { class: 'chip', 'data-id': c.id, onclick: () => { title = ''; look(c.id); } }, c.name)));
  const wide = (name, text, run) => { const b = h('button', { class: 'chip with', onclick: run }); b.innerHTML = svg(name); b.append(h('span', {}, text)); return b; };
  const more = h('div', { class: 'picks' }, wide('rotate-cw-square', 'Turn sideways', () => { sideways = !sideways; box.classList.toggle('side', sideways); }), wide('cctv', 'All cameras', () => { closeSheet(); openWall(); }));
  openSheet('camera', title || 'Camera', [box, more, scroller(picks)], { closeAfter: why ? 60000 : 0 });
  sheet.end = () => stop?.();
  look(now);
}
function onDoor({ camera, why }) {
  if (sheet?.kind === 'camera' && Date.now() - doorTold < 60000 && why !== 'ring') return;
  doorTold = Date.now();
  wake(); closeCard();
  if (why === 'ring' && config.door.sound) tone([[1319, 0, 0.7], [1047, 0.45, 1.1]], 0.12 + (config.sounds.volume / 100) * 0.4);
  openCamera(camera, { title: why === 'ring' ? 'Someone rang the bell' : why === 'test' ? 'This is how it pops up' : 'Someone is at the door', why });
}

/* ---- Packages ---- */

const dayOf = (ms) => new Date(ms).toDateString();
const dueText = (due) => {
  if (!due) return 'No date yet';
  const at = new Date(`${due}T00:00:00`), days = Math.round((at - new Date(new Date().toDateString())) / 864e5);
  return days < -1 ? `Was due ${at.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}` : days === -1 ? 'Was due yesterday' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : at.toLocaleDateString([], days < 7 ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' });
};
const byDue = () => [...config.packages].sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
const atTime = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hourCycle: config.look.clock24 ? 'h23' : 'h12' });
const seenText = () => { const at = status.day.dropped; return !at || Date.now() - at > 2 * 864e5 ? '' : `The doorbell saw a package ${dayOf(at) === dayOf(Date.now()) ? 'today' : dayOf(at) === dayOf(Date.now() - 864e5) ? 'yesterday' : 'on ' + new Date(at).toLocaleDateString([], { weekday: 'long' })} at ${atTime(at)}`; };
function packageRows(short) {
  const mark = (name) => { const i = h('i'); i.innerHTML = svg(name); return i; }, seen = seenText(), out = [];
  if (seen) out.push(h('button', { class: 'row', onclick: () => openCamera() }, mark('video'), h('span', {}, seen, h('small', {}, 'Tap to look at the door'))));
  for (const s of status.day.sensors) out.push(h('div', { class: 'row' }, mark('package'), h('span', {}, s.name), h('b', {}, s.value)));
  for (const p of byDue().slice(0, short ? 4 : 40)) {
    const got = h('button', { class: 'tick', 'aria-label': `${p.name} has arrived`, onclick: () => api.house('got', p.id) }); got.innerHTML = svg('check');
    out.push(h('div', { class: 'row' }, h('button', { class: 'open', onclick: async () => { const r = await api.house('track', p.id); notice(r?.error || 'Tracking opened on your main screen.'); } }, mark('package'), h('span', {}, p.name || 'Package', h('small', {}, [p.carrier, dueText(p.due)].filter(Boolean).join(', ')))), got));
  }
  return out;
}
function openPackages() {
  const box = h('div', { class: 'list' }); let shown = '';
  openSheet('day packages', 'Packages', [scroller(box), h('button', { class: 'go quietly', onclick: () => { closeSheet(); api.edit(null, null, 'today'); } }, 'Add a package')]);
  sheet.tick = () => { const key = JSON.stringify([config.packages, status.day]); if (key === shown) return; shown = key; const rows = packageRows(); box.replaceChildren(...(rows.length ? rows : [h('p', {}, 'Nothing on its way. Add a tracking number on the PC and it shows up here.')])); };
  sheet.tick();
}

/* ---- The day ahead ---- */

const hello = () => { const t = new Date().getHours(); return t < 4 ? 'Good night' : t < 12 ? 'Good morning' : t < 18 ? 'Good afternoon' : 'Good evening'; };
function eventText(e) {
  if (e.allDay) return e.from > Date.now() ? 'Tomorrow, all day' : 'All day';
  const later = dayOf(e.from) !== dayOf(Date.now()), left = Math.round((e.from - Date.now()) / 60000);
  return `${later && e.from > Date.now() ? 'Tomorrow ' : ''}${left <= 0 ? `Now, until ${atTime(e.to)}` : atTime(e.from)}${left > 0 && left < 100 && !later ? `, in ${left} min` : ''}`;
}
function openDay(auto) {
  const box = h('div', { class: 'today' }); let shown = '';
  openSheet('day', hello(), [scroller(box)], { closeAfter: auto ? 180000 : 0 });
  api.house('refresh');
  const part = (title, rows, none) => h('section', {}, h('h2', {}, title), ...(rows.length ? rows : [h('p', {}, none)]));
  sheet.tick = () => {
    const d = status.day, w = status.weather, key = JSON.stringify([d, config.packages, config.today, w?.temp, w?.daily?.[0], Math.floor(Date.now() / 60000)]);
    if (key === shown) return; shown = key;
    const t = w?.daily?.[0], sun = h('i'), rain = Math.max(0, ...(w?.hourly || []).filter((x) => dayOf(Date.parse(x.at)) === dayOf(Date.now())).map((x) => x.rain || 0)); if (w) sun.innerHTML = svg(sky(t?.sky || w.sky)[0]);
    box.replaceChildren(...[
      w ? h('button', { class: 'sun', onclick: openForecast }, sun, h('b', {}, degrees(w.temp)), h('span', {}, sky(t?.sky || w.sky)[1], h('small', {}, [t && `High ${degrees(t.temp)}, low ${degrees(t.low)}`, rain >= 20 && `${rain}% chance of rain`].filter(Boolean).join('. ')))) : null,
      part('Calendar', d.events.map((e) => h('div', { class: `row${!e.allDay && e.from <= Date.now() ? ' on' : ''}` }, h('span', {}, e.title, h('small', {}, [eventText(e), e.where].filter(Boolean).join(', '))))), d.calendars ? 'Nothing planned today or tomorrow.' : 'Add your calendar to Home Assistant and it shows up here.'),
      part('To do', d.todos.map((x) => { const b = h('button', { class: 'row todo', onclick: () => { b.classList.add('gone'); api.house('done', x.uid).then((r) => { if (r?.error) { b.classList.remove('gone'); notice(r.error); } }); } }, h('i'), h('span', {}, x.title, x.due ? h('small', {}, dueText(x.due.slice(0, 10))) : null)); b.querySelector('i').innerHTML = svg('check'); return b; }),
        config.today.todo ? 'All done.' : 'Pick your to-do list in Settings, under Today.'),
      config.packages.length || status.day.sensors.length || seenText() ? part('Packages', packageRows(true), '') : null,
    ].filter(Boolean));
  };
  sheet.tick();
}

/* ---- Tiles ---- */

const tileIcon = (name) => `<i class="sky">${svg(name)}</i><b></b><small></small>`;
WIDGETS.today = {
  build(el) { el.innerHTML = tileIcon('calendar'); },
  paint(el, key, status) {
    const next = status.day.events.find((e) => !e.allDay) || status.day.events[0], n = status.day.todos.length;
    put(el.querySelector('b'), next?.title || (status.day.calendars ? 'Nothing planned' : 'Today')); put(el.querySelector('small'), next ? eventText(next) : n ? `${n} to do` : '');
  },
};
WIDGETS.packages = {
  build(el) { el.innerHTML = tileIcon('package'); },
  paint(el) { const [next] = byDue(), n = config.packages.length; put(el.querySelector('b'), next ? next.name || 'Package' : 'No packages'); put(el.querySelector('small'), next ? `${dueText(next.due)}${n > 1 ? `, ${n - 1} more` : ''}` : ''); },
};
const doorPictures = new Map(); // tile -> { at, entity }
WIDGETS.camera = {
  build(el, key) { el.innerHTML = `<canvas></canvas><i class="sky">${svg('video')}</i><span class="label"></span>`; put(el.querySelector('.label'), key.label || ''); },
  async paint(el, key) {
    const entity = key.show.entity || config.door.camera, was = doorPictures.get(el);
    if (window.PREVIEW || !entity || status.ha.status !== 'connected' || saving() || (was && Date.now() - was.at < (calm() ? 60000 : 12000))) return;
    for (const old of doorPictures.keys()) if (!old.isConnected && old !== el) doorPictures.delete(old);
    doorPictures.set(el, { at: Date.now() });
    const r = await api.house('snap', entity).catch(() => null);
    if (!r?.data) return;
    try { const im = await createImageBitmap(new Blob([r.data]), { resizeWidth: 480, resizeQuality: 'medium' }), c = el.querySelector('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); im.close(); el.classList.add('seen'); } catch { /* not a picture */ }
  },
};
