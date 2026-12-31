// Things that come up over a page: lyrics, the landing report, the screensaver and sounds.

/* ---- A sheet over the page ---- */

const sheetEl = document.querySelector('#sheet');
let sheet = null; // { kind, tick, timer, end }
function openSheet(kind, title, body, { tick, closeAfter } = {}) {
  closeSheet();
  sheet = { kind, tick };
  const shut = h('button', { class: 'shut', 'aria-label': 'Close', onclick: closeSheet });
  shut.innerHTML = svg('x');
  sheetEl.className = kind;
  sheetEl.replaceChildren(h('div', { class: 'top' }, h('b', {}, title), shut), ...body);
  sheetEl.hidden = false;
  if (motion() !== 'off') sheetEl.animate([{ opacity: 0, transform: 'translateY(6vw)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, 1, .3, 1)' });
  if (closeAfter) sheet.timer = setTimeout(closeSheet, closeAfter);
}
function closeSheet() { if (!sheet) return; clearTimeout(sheet.timer); const { end } = sheet; sheet = null; end?.(); sheetEl.hidden = true; sheetEl.replaceChildren(); }
sheetEl.addEventListener('pointerdown', () => { if (sheet) clearTimeout(sheet.timer); }); // someone is reading it

/* ---- Lyrics ---- */

async function openLyrics() {
  const song = status.media;
  if (!song) return;
  if (!config.look.lyrics) return notice('Lyrics are turned off in Settings.');
  const box = scroller(h('p', {}, 'Looking for the lyrics…'));
  openSheet('lyrics', song.title, [box, h('p', { class: 'from' }, 'Lyrics from LRCLIB')]);
  const mine = sheet, found = await api.lyrics();
  if (sheet !== mine) return;
  if (found.error || found.instrumental) {
    box.replaceChildren(h('p', {}, found.instrumental ? 'This one is instrumental.' : found.error === 'offline' ? 'The lyrics library can\'t be reached right now.' : 'No lyrics found for this song.'));
    return;
  }
  if (!found.lines.length) { box.replaceChildren(h('pre', {}, found.plain)); return; }
  let now = -1, touched = 0;
  box.addEventListener('pointerdown', () => { touched = Date.now(); });
  const rows = found.lines.map((l) => h('button', { class: 'line', onclick: () => { if (song.canSeek) { touched = 0; seekTo(l.at); } } }, l.text || '♪'));
  box.replaceChildren(...rows);
  mine.tick = () => {
    if (!status.media || status.media.title !== song.title) { openLyrics(); return; } // the next song has its own
    const at = songAt(status.media) + 0.25, i = found.lines.findLastIndex((l) => l.at <= at);
    if (i === now) return;
    rows[now]?.classList.remove('on'); rows[i]?.classList.add('on'); now = i;
    if (Date.now() - touched < 4000) return; // let a person scroll in peace
    const top = i < 0 ? 0 : rows[i].offsetTop - box.clientHeight * 0.38;
    box.scrollTo({ top, behavior: motion() === 'off' ? 'instant' : 'smooth' });
  };
}

/* ---- A tablet that wants to open the flight bag ---- */

function askGuest(guest) {
  if (!guest) { if (sheet?.kind === 'guest') closeSheet(); return; }
  wake();
  const tell = (yes) => { sheet.end = null; api.tablet('allow', { id: guest.id, yes }); closeSheet(); };
  openSheet('guest', `${guest.name} wants to connect`, [h('p', {}, 'It will be able to use this deck, your lights and the cockpit. Allow it only if it shows this number:'), h('b', { class: 'code' }, guest.code),
    h('div', { class: 'two' }, h('button', { class: 'go quietly', onclick: () => tell(false) }, 'No'), h('button', { class: 'go', onclick: () => tell(true) }, 'Allow'))]);
  sheet.end = () => api.tablet('allow', { id: guest.id, yes: false });
}

/* ---- A scene, step by step ---- */

function showScene({ title, steps }) {
  if (sheet?.kind !== 'scene') { openSheet('scene', title, [h('div', { class: 'steps' })]); wake(); }
  const mark = { done: 'check', failed: 'x' };
  sheetEl.querySelector('.steps').replaceChildren(...steps.map((s) => { const i = h('i'); if (mark[s.state]) i.innerHTML = svg(mark[s.state]); return h('div', { class: s.state }, i, h('span', {}, s.name, s.note ? h('small', {}, s.note) : null)); }));
  clearTimeout(sheet.timer);
  if (steps.every((s) => ['done', 'failed'].includes(s.state))) sheet.timer = setTimeout(closeSheet, steps.some((s) => s.state === 'failed') ? 12000 : 2500);
}

/* ---- Messages ---- */

const noteEl = document.querySelector('#note');
let noteTimer, noteAt = null;
window.hideNote = () => { clearTimeout(noteTimer); noteEl.hidden = true; noteEl.replaceChildren(); };
function showNote({ title, body, channel, picture }) {
  const pic = h('i'); if (picture?.startsWith('data:image/')) pic.style.backgroundImage = `url("${picture}")`; else pic.innerHTML = svg('message-circle');
  noteEl.replaceChildren(pic, h('span', {}, h('b', {}, title), h('span', {}, body)));
  noteEl.dataset.channel = channel || ''; noteEl.style.transform = ''; noteEl.hidden = false;
  if (motion() !== 'off') noteEl.animate([{ transform: 'translateY(-130%)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2, 1.2, .4, 1)' });
  clearTimeout(noteTimer); noteTimer = setTimeout(putAway, 7000);
}
function putAway(x = 0) {
  clearTimeout(noteTimer);
  if (motion() === 'off') { window.hideNote(); return; }
  noteEl.animate([{ transform: noteEl.style.transform || 'none', opacity: 1 }, { transform: x ? `translateX(${Math.sign(x) * 110}%)` : 'translateY(-130%)', opacity: 0.6 }], { duration: 220, easing: 'ease-in' }).onfinish = window.hideNote;
}
// Swipe it away, or tap it to read the channel in Discord.
noteEl.addEventListener('pointerdown', (e) => { clearTimeout(noteTimer); noteAt = [e.clientX, e.clientY]; noteEl.setPointerCapture(e.pointerId); });
noteEl.addEventListener('pointermove', (e) => { if (noteAt) noteEl.style.transform = `translate(${e.clientX - noteAt[0]}px, ${Math.min(0, e.clientY - noteAt[1])}px)`; });
noteEl.addEventListener('pointercancel', () => { noteAt = null; putAway(); });
noteEl.addEventListener('pointerup', (e) => {
  if (!noteAt) return;
  const dx = e.clientX - noteAt[0], dy = e.clientY - noteAt[1]; noteAt = null;
  if (Math.hypot(dx, dy) < innerWidth * 0.03 && noteEl.dataset.channel) api.discord('read', noteEl.dataset.channel).then((r) => { if (r?.error) notice(r.error); });
  putAway(Math.abs(dx) > Math.abs(dy) ? dx : 0);
});

/* ---- Landing report ---- */

const wind = (l) => { const a = Math.abs(l.head), c = Math.abs(l.cross); return a < 1 && c < 1 ? 'Calm' : [a >= 1 && `${a} kt ${l.head > 0 ? 'headwind' : 'tailwind'}`, c >= 1 && `${c} kt from the ${l.cross > 0 ? 'right' : 'left'}`].filter(Boolean).join(', '); };
async function openLandings(fresh) {
  const list = await api.landings(), l = fresh || list[0];
  if (!l) return notice('Your landings are recorded here. Fly one first.');
  const row = (name, value) => h('div', {}, h('span', {}, name), h('b', {}, value));
  const past = list.slice(0, 24).reverse(), top = Math.max(400, ...past.map((x) => x.fpm));
  openSheet('landing', fresh ? 'Welcome down' : 'Landings', [
    h('div', { class: `rate ${l.fpm > 400 ? 'firm' : l.fpm > 240 ? 'fair' : 'good'}` }, h('b', {}, String(l.fpm)), h('span', {}, 'ft/min')), h('p', { class: 'grade' }, l.grade),
    h('div', { class: 'facts' }, row('G force', `${l.g.toFixed(2)} g`), row('Speed', `${l.ias} kt`), row('Pitch', `${l.pitch.toFixed(1)}°`), row('Bank', `${l.bank.toFixed(1)}°`), row('Bounces', l.bounces ? String(l.bounces) : 'None'), row('Wind', wind(l))),
    past.length > 1 ? h('div', { class: 'history' }, h('p', {}, `Last ${past.length} landings`), h('div', { class: 'bars' }, ...past.map((x) => h('i', { class: x.at === l.at ? 'on' : '', style: `height:${Math.max(4, (x.fpm / top) * 100)}%` }))),
      h('p', {}, `Average ${Math.round(past.reduce((a, x) => a + x.fpm, 0) / past.length)} ft/min, best ${Math.min(...past.map((x) => x.fpm))}`)) : null,
  ].filter(Boolean), { closeAfter: fresh ? 45000 : 0 });
}

/* ---- Forecast ---- */

function openForecast() {
  const w = status.weather;
  if (!w?.daily.length && !w?.hourly.length) return;
  const icon = (f) => { const i = h('i'); i.innerHTML = svg(sky(f.sky)[0]); return i; };
  const lows = w.daily.map((d) => d.low ?? d.temp), highs = w.daily.map((d) => d.temp), lo = Math.min(...lows), hi = Math.max(...highs), at = (v) => ((v - lo) / (hi - lo || 1)) * 100;
  openSheet('forecast', w.name || 'Weather', [scroller(
    h('div', { class: 'nowline' }, icon(w), h('b', {}, degrees(w.temp)), h('span', {}, [sky(w.sky)[1], w.humidity !== null && `${Math.round(w.humidity)}% humidity`, w.wind !== null && `wind ${Math.round(w.wind)} ${w.windUnit}`].filter(Boolean).join(', '), w.seen ? h('small', {}, `Rain radar at ${new Date(w.seen).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hourCycle: config.look.clock24 ? 'h23' : 'h12' })}`) : null)),
    w.hourly.length ? h('div', { class: 'hours' }, ...w.hourly.slice(0, 12).map((f) => h('div', {}, h('span', {}, new Date(f.at).toLocaleTimeString([], { hour: 'numeric', hourCycle: config.look.clock24 ? 'h23' : 'h12' })), icon(f), h('b', {}, degrees(f.temp)), h('small', {}, f.rain ? `${f.rain}%` : '')))) : null,
    h('div', { class: 'days' }, ...w.daily.slice(0, 7).map((f) => h('div', {}, h('span', {}, new Date(f.at).toLocaleDateString([], { weekday: 'short' })), icon(f), h('small', {}, f.rain ? `${f.rain}%` : ''), h('em', {}, degrees(f.low)), h('u', {}, h('i', { style: `left:${at(f.low ?? f.temp)}%;right:${100 - at(f.temp)}%` })), h('em', {}, degrees(f.temp))))))]);
}

/* ---- Sounds ---- */

const playing = new Map(); // file -> Audio
let ears;
function playSound({ file, data, volume }) {
  const old = playing.get(file);
  if (old) { old.pause(); old.onended(); return; } // a second tap stops it
  const url = URL.createObjectURL(new Blob([data])), a = new Audio(url);
  a.volume = volume / 100;
  a.onended = () => { playing.delete(file); URL.revokeObjectURL(url); paint(); };
  playing.set(file, a); paint();
  a.play().catch((e) => { a.onended(); notice(`That sound could not be played (${e.message}).`); });
}
function tone(list, volume) { // [frequency, start, length] in seconds
  ears ||= new AudioContext();
  for (const [f, at, length] of list) {
    const o = ears.createOscillator(), g = ears.createGain(), t = ears.currentTime + at;
    o.frequency.value = f; o.type = 'sine'; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(volume, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(ears.destination); o.start(t); o.stop(t + length + 0.02);
  }
}
const tick = () => { if (config.sounds.taps) tone([[1900, 0, 0.022], [900, 0.004, 0.03]], (config.sounds.volume / 100) * 0.25); };
const chime = () => tone([0, 0.9, 1.8].flatMap((t) => [[880, t, 0.35], [1175, t + 0.16, 0.35], [1568, t + 0.32, 0.6]]), 0.05 + (config.sounds.volume / 100) * 0.3);

/* ---- Screensaver ---- */

let saverLamp = null, lampBroken = false;
const saverEl = document.querySelector('#saver');
let lastTouch = Date.now(), saverStyle = '', wokeUp = false, trying = false, saverSky = '', fingers = new Map(); // saverSky: the weather being tried out; trying: shown from Settings, so it also runs with the sim open
const saving = () => !saverEl.hidden;
function wake() { lastTouch = Date.now(); if (!saving()) return false; saverEl.hidden = true; saverStyle = ''; saverSky = ''; saverLamp?.stop(); saverLamp = null; saverGlass.stop(); saverGlass.retry(); saverGlass.rest(); fingers.clear(); trying = false; document.body.classList.remove('saving'); schedule(); return true; }
// With seconds, every digit gets a box of the same width, so the clock doesn't shake as they change. It is made to fit the screen once per look.
function paintSaverClock(el) {
  const text = clockText(undefined, undefined, config.saver.seconds);
  if (!config.saver.seconds) { put(el, text); el.style.fontSize = ''; el.dataset.fit = ''; return; }
  const fit = [text.length, saverStyle, skinId(config.look), innerWidth, document.fonts.status].join();
  if (el.dataset.fit !== fit) {
    el.dataset.fit = fit; el.style.fontSize = '';
    const s = getComputedStyle(el), g = document.createElement('canvas').getContext('2d'); g.font = `${s.fontStyle} ${s.fontWeight} 100px ${s.fontFamily}`;
    el.style.setProperty('--digit', `${(Math.max(...[...'0123456789'].map((d) => g.measureText(d).width)) / 100 + Math.min(0, parseFloat(s.letterSpacing) / parseFloat(s.fontSize) || 0)).toFixed(3)}em`);
    el.replaceChildren(...[...text].map((c) => h('i', { class: /\d/.test(c) ? 'digit' : '' }, c)));
    el.style.fontSize = `${parseFloat(s.fontSize) * Math.min(1, (innerWidth * 0.86) / el.offsetWidth)}px`;
  }
  [...text].forEach((c, i) => put(el.children[i], c));
}
let secondDue = 0;
function followSeconds() { if (!secondDue && saving() && (config.saver.seconds || saverGlass.party() || newYear())) secondDue = setTimeout(() => { secondDue = 0; paintSaver(); }, 1004 - (Date.now() % 1000)); }
// At midnight on New Year's Eve the fireworks take over whatever the screensaver shows. They also start by themselves once nobody has touched the deck for two minutes.
const newYear = () => config.saver.after > 0 && config.saver.events && SkyEvents.newYear(new Date());
function maybeSave(force) {
  const { style } = config.saver, after = newYear() ? Math.min(2, config.saver.after) : config.saver.after;
  if (!force && (!after || saving() || calm() || sheet || card || [...TIMERS.values()].some((t) => t.end || t.rang) || Date.now() - lastTouch < after * 60000)) return;
  saverEl.hidden = false; document.body.classList.add('saving');
  paintSaver(style); schedule();
}
function paintSaver(style = config.saver.style) {
  if (saverSky || newYear()) style = 'weather';
  if (!saving()) return;
  if (calm() && !trying) { wake(); return; }
  followSeconds();
  const m = status.media?.playing ? status.media : null, kind = (style === 'cover' && !m?.art) || (style === 'weather' && saverGlass.broken) || (style === 'lava' && lampBroken) ? 'clock' : style;
  if (kind !== saverStyle) {
    saverStyle = kind; saverEl.className = kind;
    saverEl.innerHTML = '<canvas></canvas><div class="float"><i class="pic"></i><b class="time"></b><span class="day"></span><span class="title"></span><span class="artist"></span></div>';
    saverGlass.stop(); saverLamp?.stop(); saverLamp = null;
    if (kind === 'lava') { saverLamp = new LavaLamp(saverEl.querySelector('canvas')); if (saverLamp.broken) { lampBroken = true; return paintSaver(style); } }
    if (kind === 'weather' && !saverGlass.start(saverEl.querySelector('canvas'), saverSky)) return paintSaver(style);
  }
  if (kind === 'weather') { saverGlass.paint(); return; }
  const pic = saverEl.querySelector('.pic'), art = kind === 'cover' ? m?.art || '' : '';
  if (pic.dataset.art !== art) { pic.dataset.art = art; pic.style.backgroundImage = art ? `url("${art}")` : ''; }
  paintSaverClock(saverEl.querySelector('.time'));
  const w = status.weather;
  put(saverEl.querySelector('.day'), [new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }), w && `${degrees(w.temp)} ${sky(w.sky)[1].toLowerCase()}`].filter(Boolean).join(', '));
  put(saverEl.querySelector('.title'), m?.title || ''); put(saverEl.querySelector('.artist'), (m?.artist || '').split(' — ')[0]);
  // It wanders slowly, so nothing burns into the screen.
  const t = Date.now() / 60000;
  saverEl.querySelector('.float').style.transform = `translate(${Math.sin(t * 0.7) * 5}vw, ${Math.cos(t * 0.45) * 16}vw)`;
}
function previewSaver(kind) { wake(); closeSheet(); closeCard(); trying = true; saverSky = kind || ''; maybeSave(true); }
// The touch that wakes the deck does nothing else. On wet glass a finger can wipe first, and in the lava lamp it can stir: only a tap wakes it then.
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click']) addEventListener(type, (e) => {
  if (noteEl.contains(e.target)) { wokeUp = false; return; } // a message can be read without waking the rest
  if (type === 'pointerdown') { if (saving() && (saverLamp || saverGlass.wet())) { fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, far: 0 }); wokeUp = true; } else wokeUp = wake(); }
  const f = fingers.get(e.pointerId);
  if (f && type === 'pointermove') {
    for (const p of e.getCoalescedEvents?.() || [e]) { const d = Math.hypot(p.clientX - f.x, p.clientY - f.y); f.far += d; if (f.far > innerWidth / 50 && saving()) { if (saverLamp) saverLamp.stir(f.x, f.y, p.clientX, p.clientY, p.timeStamp - (f.at || 0)); else saverGlass.wipe(f.x, f.y, p.clientX, p.clientY); } f.at = p.timeStamp; f.x = p.clientX; f.y = p.clientY; }
  } else if (f && type !== 'pointerdown' && type !== 'click') { fingers.delete(e.pointerId); if (type === 'pointerup' && f.far <= innerWidth / 50) wake(); }
  if (wokeUp) { e.stopPropagation(); e.preventDefault(); if (type === 'click') wokeUp = false; }
}, true);
