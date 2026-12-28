// The playlist and the next songs, on the Media page and as a whole list.
const QUEUE_ROWS = 3;
function queueRow(s, tag = 'span', props = {}) {
  const cover = h('i'); if (s.art) cover.style.backgroundImage = `url("${s.art}")`; else cover.innerHTML = svg('eighth-notes');
  return h(tag, { class: 'song-row', ...props }, cover, h('b', {}, s.title), h('small', {}, s.artist));
}
const queueAsk = (q) => (q.ask === 'apple' ? 'Tap to open Playing Next in Apple Music' : status.spotify.status === 'error' ? status.spotify.message : status.spotify.status === 'signin' ? 'Sign in to Spotify to see what\'s next' : 'Connect Spotify to see what\'s next');
function buildQueue() { return h('button', { class: 'upnext', hidden: true }); }
function paintQueue(el) {
  const box = $('.upnext', el), q = status.queue, text = JSON.stringify([q, q?.ask && status.spotify]);
  if (!box || box.dataset.now === text) return;
  box.dataset.now = text;
  box.hidden = !q || (!q.ask && !q.name && !q.next.length);
  el.classList.toggle('queued', !box.hidden && !q.ask);
  if (box.hidden) return;
  const icon = h('i'); icon.innerHTML = svg(q.kind === 'album' ? 'disc-3' : 'list-music');
  box.replaceChildren(h('span', { class: 'from' }, icon, h('b', {}, q.ask ? queueAsk(q) : q.name || 'Up next')), ...(q.ask ? [] : q.next.length ? q.next.slice(0, QUEUE_ROWS).map((s) => queueRow(s)) : [h('span', { class: 'end' }, 'Nothing after this song')]));
  window.afterPaint?.();
}
function tapQueue() {
  const q = status.queue;
  if (q?.ask === 'spotify') { api.edit(null, null, 'spotify'); return; }
  if (q?.ask === 'apple') { api.openQueue(); return; }
  if (q) openQueue();
}
function openQueue() {
  const box = scroller(); let shown = '', going = null;
  const pick = async (s, i) => {
    const mine = going = s.title; fill();
    const ok = await api.playQueued(i, s.title);
    if (going !== mine) return; // another song was tapped meanwhile
    going = null; fill();
    if (!ok) notice(`Could not get to ${s.title}`);
  };
  const fill = () => {
    const q = status.queue, text = JSON.stringify([q, going]);
    if (text === shown) return;
    shown = text;
    sheetEl.querySelector('.top b').textContent = q?.name || 'Up next';
    box.replaceChildren(...(q?.next.length ? q.next.map((s, i) => queueRow(s, 'button', { class: `song-row ${s.title === going ? 'going' : ''}`, onclick: () => pick(s, i) })) : [h('p', {}, 'Nothing after this song.')]));
  };
  openSheet('songs', 'Up next', [box], { tick: fill });
  fill();
}
