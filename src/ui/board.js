// The soundboard. Clips play on the usual speakers and, during a Discord call, into the call too.
// For the call the deck lends Discord a virtual cable that carries the microphone and the clip together, and gives the real microphone back afterwards.

const Board = { playing: new Map(), clips: [], cable: null, busy: 0 };
const boardChanged = () => { if (view?.board) view.board.paint(); };
async function findCable() {
  try { Board.cable = (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'audiooutput' && /cable input/i.test(d.label) && !['default', 'communications'].includes(d.deviceId)) || null; } catch { Board.cable = null; }
  return Board.cable;
}
const heardInCall = () => config.board.discord && !!Board.cable && status.discord.status === 'ready' && !!status.discord.channel;

// Opens the line into the call. Null when the clip should only play here.
async function openLine(seconds) {
  if (!heardInCall()) return null;
  const r = await api.discord('lend', seconds + 6), lent = r?.list;
  if (!lent) { if (r?.error) notice(r.error); return null; }
  try {
    const ctx = new AudioContext({ sinkId: Board.cable.deviceId }), line = { ctx, mic: null };
    if (lent.mic) { // empty when Discord already listens to the cable, because then the person mixes their voice in themselves
      const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'), found = all.find((d) => d.label && lent.mic !== 'default' && d.label.includes(lent.mic));
      line.mic = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: found ? { exact: found.deviceId } : undefined, noiseSuppression: true, echoCancellation: false, autoGainControl: false } });
      ctx.createMediaStreamSource(line.mic).connect(ctx.destination);
    }
    return line;
  } catch (e) { api.discord('lend', 0); notice(`The call can't hear this one (${e.message}).`); return null; }
}
let line = null, opening = null, closing = null;
function closeLine() {
  clearTimeout(closing);
  closing = setTimeout(() => { if (Board.playing.size || Board.busy || !line) return; const old = line; line = null; old.mic?.getTracks().forEach((t) => t.stop()); old.ctx.close(); api.discord('lend', 0); }, 350);
}

async function playClip(id) {
  const old = Board.playing.get(id);
  if (old) { old.stop(); return; }
  Board.busy++;
  try {
    const r = await api.board('clip', id);
    if (r?.error || !r?.data) { notice(r?.error || 'That sound could not be read.'); return; }
    ears ||= new AudioContext();
    let sound; try { sound = await ears.decodeAudioData(new Uint8Array(r.data).buffer); } catch { notice('That sound could not be played.'); return; }
    if (sound.duration > 60 && heardInCall()) notice('The call hears the first minute of this one.');
    clearTimeout(closing);
    const length = Math.min(60, sound.duration);
    if (line) await api.discord('lend', length + 6); else { opening ||= openLine(length).finally(() => { opening = null; }); line = await opening; }
    const parts = [ears, line?.ctx].filter(Boolean).map((ctx, i) => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = sound; g.gain.value = (i ? config.board.call : config.board.level) / 100; s.connect(g).connect(ctx.destination); s.start(0, 0, i ? 60 : undefined); return s; });
    const now = { at: performance.now(), length: sound.duration * 1000, stop: () => { for (const p of parts) try { p.stop(); } catch { /* already over */ } } };
    parts[0].onended = () => { Board.playing.delete(id); boardChanged(); closeLine(); };
    Board.playing.set(id, now);
  } finally { Board.busy--; if (!Board.playing.size) closeLine(); boardChanged(); }
}

function openBoard() { const p = config.pages.find((x) => x.header === 'board'); if (p) show(p.id); else notice('Add a Soundboard page in the editor first.'); }
function buildBoard(page) {
  const el = document.createElement('section');
  el.className = 'page mixer-page board-page'; el.dataset.id = page.id;
  const title = h('b', {}, page.name), note = h('small'), pads = h('div', { class: 'pads' }), list = scroller(pads);
  const back = h('button', { class: 'back', 'aria-label': 'Back' }); back.innerHTML = svg('chevron-left'); back.hidden = !page.hidden;
  const stop = h('button', { class: 'go quietly', onclick: () => { for (const p of [...Board.playing.values()]) p.stop(); } }, 'Stop'), set = h('button', { class: 'go quietly', onclick: () => api.edit(page.id, null, 'board') }, 'Add your own');
  el.append(h('div', { class: 'boardhead' }, back, h('div', { class: 'callhead' }, title, note)), list, h('div', { class: 'boardfoot' }, stop, set));
  el.insertAdjacentHTML('beforeend', editButton());
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) for (const box of [list, stop, set]) box.addEventListener(t, (e) => e.stopPropagation());
  let shown = '', frame_ = 0;
  function tickPads() { // the bar that runs along a playing pad
    frame_ = 0;
    for (const [id, p] of Board.playing) { const bar = pads.querySelector(`[data-id="${CSS.escape(id)}"] u`); if (bar) bar.style.transform = `scaleX(${Math.min(1, (performance.now() - p.at) / p.length)})`; }
    if (Board.playing.size && el.isConnected) frame_ = requestAnimationFrame(tickPads);
  }
  function paint() {
    const key = JSON.stringify(Board.clips);
    if (key !== shown) {
      shown = key;
      pads.replaceChildren(...Board.clips.map((c, i) => h('button', { class: 'pad', 'data-id': c.id, style: `--pad:hsl(${(i * 47 + 12) % 360} 88% 66%)`, onclick: () => playClip(c.id) }, h('u'), h('span', {}, c.name))));
      if (!Board.clips.length) pads.append(h('p', { class: 'none' }, 'No sounds yet.'));
    }
    for (const p of pads.querySelectorAll('.pad')) p.classList.toggle('on', Board.playing.has(p.dataset.id));
    stop.disabled = !Board.playing.size;
    const d = status.discord;
    put(note, heardInCall() ? (d.mute || d.deaf ? 'You are muted, so the call hears nothing' : `${d.channel.name} can hear these`) : d.channel && config.board.discord && !Board.cable ? 'Only you hear these. Set up Discord under Add your own.' : 'Plays on your speakers');
    if (Board.playing.size && !frame_) tickPads();
  }
  api.board('list').then((r) => { Board.clips = r?.clips || []; paint(); });
  if (!window.PREVIEW) findCable().then(paint);
  el.board = { paint };
  return el;
}
