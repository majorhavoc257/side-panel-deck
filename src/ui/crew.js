// The cabin crew and the copilot. The main process decides what is said and when; here it becomes sound, and a page to follow and steer it.
const CREW_STEPS = [
  ['welcome', 'Welcome on board'], ['doors', 'Doors closed'], ['safety', 'Safety briefing'], ['takeoff', 'Seats for takeoff'], ['climb', 'Passing 10,000 ft'], ['cruise', 'Cruise and service'],
  ['descent', 'Starting down'], ['prepare', 'Prepare for landing'], ['landing', 'Seats for landing'], ['landed', 'Welcome to the destination'], ['goodbye', 'Goodbye'],
];
const CREW_EXTRA = [['belts-on', 'Seat belts on'], ['belts-off', 'Seat belts off'], ['bumpy', 'Turbulence']];

/* ---- Sound ---- */

const Cabin = { ready: new Map(), lines: { cabin: Promise.resolve(), pilot: Promise.resolve() }, talking: 0, music: null, wanted: false, round: 0, told: '' };
// Everything goes through a small loudspeaker in the ceiling (cabin) or a headset (pilot).
function cabinOut(who) {
  ears ||= new AudioContext();
  Cabin[who] ||= (() => {
    const low = ears.createBiquadFilter(), high = ears.createBiquadFilter(), press = ears.createDynamicsCompressor(), out = ears.createGain();
    low.type = 'highpass'; low.frequency.value = who === 'pilot' ? 320 : 260; high.type = 'lowpass'; high.frequency.value = who === 'pilot' ? 4200 : 5200;
    press.threshold.value = -26; press.ratio.value = 5;
    low.connect(high).connect(press).connect(out);
    if (who === 'cabin') { // the sound of a long, soft room
      const n = ears.sampleRate * 0.5, ir = ears.createBuffer(2, n, ears.sampleRate), room = ears.createConvolver(), wet = ears.createGain();
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / n * 7); }
      room.buffer = ir; wet.gain.value = 0.16; press.connect(room).connect(wet).connect(out);
    }
    out.connect(ears.destination);
    return { in: low, out };
  })();
  Cabin[who].out.gain.value = (config.crew.level / 100) * 1.5;
  return Cabin[who];
}
// The two-tone and one-tone chimes. Returns how long to wait before speaking.
function cabinChime(kind) {
  const { in: to } = cabinOut('cabin'), notes = kind === 'double' ? [[988, 0], [784, 0.42]] : [[784, 0]];
  for (const [f, at] of notes) for (const [k, loud] of [[1, 0.34], [2, 0.1], [3.01, 0.04]]) {
    const o = ears.createOscillator(), g = ears.createGain(), t = ears.currentTime + 0.02 + at;
    o.frequency.value = f * k; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.5 / k);
    o.connect(g).connect(to); o.start(t); o.stop(t + 1.6);
  }
  return kind === 'double' ? 1500 : 1100;
}
async function crewSound(who, text) {
  const known = `${who} ${text}`;
  if (Cabin.ready.has(known)) return Cabin.ready.get(known);
  const r = await api.crew('sound', { who, text });
  if (r?.problem && r.problem !== Cabin.told) { Cabin.told = r.problem; notice(r.problem); }
  if (!r?.data) throw new Error(r?.error || 'No sound');
  ears ||= new AudioContext();
  const sound = await ears.decodeAudioData(new Uint8Array(r.data).buffer);
  if (who === 'pilot' && text.length < 40) Cabin.ready.set(known, sound);
  return sound;
}
const pauseFor = (ms) => new Promise((r) => setTimeout(r, ms));
function playVoice(who, sound) {
  return new Promise((done) => {
    const s = ears.createBufferSource(); s.buffer = sound; s.connect(cabinOut(who).in); s.onended = done; s.start();
    setTimeout(done, sound.duration * 1000 + 1500); // even if the sound device disappears
  });
}
// Says one line after whatever that person is still saying. A call that would come too late is dropped.
function crewSay({ who = 'cabin', text = '', chime: bell = null, urgent = false }) {
  const asked = performance.now(), round = Cabin.round, wait = text ? crewSound(who, text) : null;
  wait?.catch(() => {});
  const turn = Cabin.lines[who].then(async () => {
    if (round !== Cabin.round) return;
    Cabin.talking++; duck();
    try {
      if (bell) await pauseFor(cabinChime(bell));
      if (!wait) return;
      const sound = await wait;
      if (round === Cabin.round && !(urgent && performance.now() - asked > 3500)) await playVoice(who, sound);
    } catch (e) { console.warn('crew:', e.message); } finally { Cabin.talking--; duck(); }
  });
  Cabin.lines[who] = turn;
  return turn;
}
// The music steps back while someone speaks.
const duck = () => { const m = Cabin.music; if (m) m.gain.gain.setTargetAtTime(Cabin.wanted ? (config.crew.tune / 100) * (Cabin.talking ? 0.22 : 1) : 0, ears.currentTime, Cabin.wanted && !Cabin.talking ? 0.8 : 0.35); };
async function boardingMusic(on) {
  Cabin.wanted = on;
  if (on && !Cabin.music) {
    ears ||= new AudioContext();
    const a = new Audio(), gain = ears.createGain(), soft = ears.createBiquadFilter();
    gain.gain.value = 0; soft.type = 'lowpass';
    ears.createMediaElementSource(a).connect(soft).connect(gain).connect(ears.destination);
    Cabin.music = { a, gain, soft, song: null, at: -1, bad: new Set(), turn: 0 };
    a.onended = () => nextTune();
    a.onerror = () => { if (Cabin.music.song) { Cabin.music.bad.add(Cabin.music.song.id); nextTune(); } };
  }
  const m = Cabin.music; if (!m) return;
  if (on) { m.bad.clear(); if (!m.a.src || !tuneFits()) await nextTune(); else m.a.play().catch((e) => console.warn('crew:', e.message)); }
  duck();
  if (!on) setTimeout(() => { if (!Cabin.wanted) m.a.pause(); }, 2500);
}
// Whether what is loaded is still on the list: one of your songs, or the deck's own music when there are none.
const tuneFits = () => { const { song } = Cabin.music, mine = config.crew.songs; return song ? mine.some((s) => s.id === song.id) : !mine.length; };
// The next of your songs. One that cannot be played is passed over, and without any that work the deck's own music plays.
async function nextTune() {
  const m = Cabin.music, turn = ++m.turn, list = config.crew.songs.filter((s) => !m.bad.has(s.id)), old = m.url;
  const load = (src, song, wide) => { if (turn !== m.turn) return; m.song = song; m.url = song ? src : null; m.a.loop = !song; m.soft.frequency.value = wide ? 14000 : 6500; m.a.src = src; if (old) URL.revokeObjectURL(old); if (Cabin.wanted) m.a.play().catch((e) => { if (e.name !== 'AbortError' && e.name !== 'NotSupportedError') console.warn('crew:', e.message); }); duck(); view?.crew?.paint(); };
  if (!list.length) { if (config.crew.songs.length) notice('None of your boarding songs could be played'); return load('cabin/boarding.ogg', null, false); }
  const at = m.song ? list.findIndex((s) => s.id === m.song.id) : -1, others = list.filter((s) => s.id !== m.song?.id);
  const song = config.crew.shuffle ? (others.length ? others[Math.floor(Math.random() * others.length)] : list[0]) : at >= 0 ? list[(at + 1) % list.length] : list.find((s) => config.crew.songs.indexOf(s) > m.at) || list[0];
  m.at = config.crew.songs.findIndex((s) => s.id === song.id);
  const r = await api.crew('song', song.id).catch(() => null);
  if (turn !== m.turn) return;
  if (!r?.data) { m.bad.add(song.id); return nextTune(); }
  load(URL.createObjectURL(new Blob([r.data])), song, true);
}
// After the list was changed in Settings.
function tunesChanged() { if (Cabin.music && !tuneFits()) { if (Cabin.wanted) nextTune(); else { Cabin.music.a.removeAttribute('src'); Cabin.music.song = null; } } }
async function hearCrew({ say, music, asked, ready, clap }) {
  if (window.PREVIEW) return;
  if (say) crewSay(say);
  if (music !== undefined) boardingMusic(music && (asked || !status.media?.playing)); // nobody wants two songs at once
  if (clap) api.board('clip', 'deck/Applause.ogg').then(async (r) => { if (!r?.data) return; ears ||= new AudioContext(); playVoice('cabin', await ears.decodeAudioData(new Uint8Array(r.data).buffer)); }).catch(() => {});
  if (ready) { Cabin.ready.clear(); for (const text of ready) await crewSound('pilot', text).catch(() => {}); }
}

/* ---- Checklists read aloud ---- */

const Reading = { craft: null, list: 0, item: -1, skip: false };
const LETTERS = /^(APU|QNH|MCP|CDU|FMC|IRS|RTO|GPWS|ILS|EFB)$/, SPOKEN = { ADIRS: 'adders', MCDU: 'M C D U', TCAS: 'tee-cas', ECAM: 'e-cam', STBY: 'standby', NORM: 'normal', AVAIL: 'available', STD: 'standard', CONT: 'continuous', LO: 'low', MED: 'medium', TO: 'takeoff', 'T.O': 'takeoff', VREF: 'V ref', NAV: 'nav', 'TA/RA': 'T A, R A' };
// Panel lettering turned into something a voice can read.
const readable = (text) => text.replace(/&amp;|\+/g, ' and ').split(/\s+/).map((w) => { const [, core, end] = w.match(/^(.*?)([,.]?)$/); return (LETTERS.test(core) ? core.split('').join(' ') : SPOKEN[core] || core.toLowerCase()) + end; }).join(' ').trim();
async function readAloud(craft, repaint) {
  if (Reading.craft) { const same = Reading.craft === craft; Reading.craft = null; Cabin.round++; repaint(); if (same) return; }
  const list = craft.list, [title, items] = craft.board.CHECKLISTS[list], mine = {}, on = () => Reading.craft === craft && Reading.mine === mine && craft.list === list;
  Object.assign(Reading, { craft, list, item: -1, skip: false, mine });
  const say = (text) => crewSay({ who: 'pilot', text });
  const done = (i) => craft.board.checked(list, craft.board.reader(craft.link(status), false, status.ecam, craft.ticks))[i];
  await say(`${title} checklist.`);
  for (let i = 0; i < items.length && on(); i++) {
    Object.assign(Reading, { item: i, skip: false }); repaint();
    const [what, want] = items[i];
    await say(`${readable(what)}?`);
    while (on() && !done(i) && !Reading.skip) await pauseFor(150);
    if (!on()) break;
    if (done(i)) await say(`${readable(want)}.`);
    await pauseFor(150);
  }
  if (on()) await say(`${title} checklist complete.`);
  if (Reading.mine === mine) { Reading.craft = null; Reading.item = -1; repaint(); }
}

/* ---- The page ---- */

function buildCrew(page) {
  const el = h('section', { class: 'page mixer-page crew-page' }); el.dataset.id = page.id;
  const name = h('b', {}, page.name), note = h('small'), icon = (n) => { const i = h('i'); i.innerHTML = svg(n); return i; };
  const set = (some) => api.crew('set', some), play_ = (id) => { api.crew('play', id).then((r) => { if (r?.error) notice(r.error); }); };
  const toggles = [['cabin', 'Cabin crew', 'megaphone'], ['music', 'Boarding music', 'eighth-notes'], ['copilot', 'Copilot', 'headset']].map(([id, label, ic]) => h('button', { class: 'do', 'data-is': id, onclick: () => set({ [id]: !config.crew[id] }) }, icon(ic), h('span', {}, label), h('small')));
  const speed = (id, label) => {
    const v = h('b'), step = (by) => () => { const now = status.crew.speeds[id] || config.crew[id] || (id === 'v1' ? 135 : 140); set({ [id]: Math.min(220, Math.max(60, config.crew[id] || status.crew.speeds[id] ? now + by : now)) }); };
    const less = h('button', { 'aria-label': `${label} lower`, onclick: step(-1) }), more = h('button', { 'aria-label': `${label} higher`, onclick: step(1) }); less.innerHTML = svg('minus'); more.innerHTML = svg('plus');
    return { v, el: h('div', { class: 'vspeed' }, h('span', {}, label), less, v, more), buttons: [less, more] };
  };
  const v1 = speed('v1', 'V1'), vr = speed('vr', 'VR'), from = h('p', { class: 'cap' });
  const rows = CREW_STEPS.map(([id, label]) => h('button', { class: 'cue', 'data-step': id, onclick: () => play_(id) }, h('i'), h('span', {}, label), icon('volume-2')));
  const extra = h('div', { class: 'picks' }, ...CREW_EXTRA.map(([id, label]) => h('button', { class: 'chip', onclick: () => play_(id) }, label)), h('button', { class: 'chip tune', onclick: () => api.crew('board') }), h('button', { class: 'chip', onclick: () => nextTune() }, 'Next song'), h('button', { class: 'chip', onclick: () => api.crew('setup') }, 'Your own music'));
  const [tune, skip] = [extra.children[CREW_EXTRA.length], extra.children[CREW_EXTRA.length + 1]];
  const list = scroller(h('p', { class: 'cap' }, 'Tap one to hear it now'), h('div', { class: 'cues' }, ...rows), extra), top = h('div', { class: 'doing' }, ...toggles), speeds = h('div', { class: 'speeds' }, from, v1.el, vr.el);
  const back = h('button', { class: 'back', 'aria-label': 'Back' }); back.innerHTML = svg('chevron-left'); back.hidden = !page.hidden;
  el.append(h('div', { class: 'boardhead' }, back, h('div', { class: 'callhead' }, name, note)), top, speeds, list);
  el.insertAdjacentHTML('beforeend', editButton());
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) for (const box of [list, top, speeds]) box.addEventListener(t, (e) => e.stopPropagation());
  function paint() {
    const c = status.crew, on = config.crew, last = CREW_STEPS.findLastIndex(([id]) => c.done[id]), next = c.here ? CREW_STEPS[last + 1] : null;
    put(note, !status.sim.connected ? 'Speaks up by itself once you fly' : !c.here ? 'Waiting for a flight' : next ? `Next: ${next[1].toLowerCase()}` : 'Thank you for flying');
    for (const b of toggles) { const is = on[b.dataset.is]; b.classList.toggle('on', is); b.setAttribute('aria-pressed', is); put(b.lastChild, is ? 'On' : 'Off'); }
    for (const b of rows) { const id = b.dataset.step; b.classList.toggle('done', !!c.done[id]); b.classList.toggle('next', next?.[0] === id); const mark = c.done[id] === 'said' ? 'check' : ''; if (b.dataset.mark !== mark) { b.dataset.mark = mark; b.firstChild.innerHTML = mark ? svg(mark) : ''; } }
    speeds.hidden = !on.copilot;
    const s = c.speeds, plane = s.from === 'plane';
    put(from, plane ? 'Takeoff speeds, from the aircraft' : 'Takeoff speeds, set them before you go'); put(v1.v, s.v1 ? String(s.v1) : 'Off'); put(vr.v, s.vr ? String(s.vr) : 'Off');
    for (const b of [...v1.buttons, ...vr.buttons]) b.hidden = plane;
    put(tune, c.music ? 'Stop the music' : 'Play boarding music'); skip.hidden = !c.music || !Cabin.music || config.crew.songs.length < 2;
    if (c.music && Cabin.music?.song) put(toggles[1].lastChild, Cabin.music.song.name);
  }
  el.crew = { paint };
  return el;
}
