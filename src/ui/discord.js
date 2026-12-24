// The Discord page: the call you are in, who is talking, and how loud each person is here.
const VOICE_HELP = {
  off: ['Connect Discord', 'Set it up once in Settings, under Discord.'], signin: ['Sign in to Discord', 'Open Settings, then Discord, and click Sign in.'],
  closed: ['Discord is closed', 'This page wakes up when Discord is open.'], connecting: ['Connecting to Discord', ''], error: ['Discord did not connect', ''],
};
function buildDiscord(page) {
  const el = document.createElement('section');
  el.className = 'page mixer-page discord-page'; el.dataset.id = page.id;
  const title = h('b'), note = h('small'), act = (what) => () => api.act({ type: 'discord', act: what });
  const big = (name, icon, what) => { const b = h('button', { class: `do ${what}`, onclick: act(what) }); b.innerHTML = svg(icon); b.append(h('span', {}, name)); return b; };
  const mute = big('Mute', 'mic', 'mute'), deaf = big('Deafen', 'headphones', 'deafen'), leave = big('Leave', 'log-out', 'leave');
  const doing = h('div', { class: 'doing' }, mute, deaf, leave), rows = h('div', { class: 'rows' }), list = scroller(rows);
  el.append(h('div', { class: 'callhead' }, title, note), doing, list);
  el.insertAdjacentHTML('beforeend', editButton());
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) for (const box of [doing, list]) box.addEventListener(t, (e) => e.stopPropagation());
  const strips = new Map();
  let shown = '';

  function strip(p, me) {
    const s = volumeStrip(p.name, { max: 200, level: (level) => api.person({ id: p.id, level }), mute: (quiet) => api.person({ id: p.id, quiet }) });
    if (p.id === me) { s.row.classList.add('me'); s.row.querySelector('.name').textContent = `${p.name} (you)`; }
    s.row.querySelector('.name').after(h('i', { class: 'mark' }));
    api.face({ id: p.id, avatar: p.avatar }).then(s.picture).catch(() => {});
    return s;
  }
  function clear(kind) { if (shown === kind) return; shown = kind; strips.clear(); rows.replaceChildren(); }
  function paint() {
    const d = status.discord, ready = d.status === 'ready', help = VOICE_HELP[d.status];
    put(title, ready ? d.channel?.name || 'Not in a call' : help[0]);
    put(note, !ready ? help[1] || d.message : d.channel ? [`${d.people.length} ${d.people.length === 1 ? 'person' : 'people'}`, d.ping && `${d.ping} ms`].filter(Boolean).join(', ') : status.rooms.length ? 'Tap a channel to join it again.' : 'Channels you join show up here.');
    doing.hidden = !ready; leave.disabled = !d.channel;
    for (const [b, on, icon] of [[mute, d.mute || d.deaf, d.mute || d.deaf ? 'mic-off' : 'mic'], [deaf, d.deaf, d.deaf ? 'volume-x' : 'headphones']]) {
      b.classList.toggle('on', on);
      if (b.dataset.icon !== icon) { b.dataset.icon = icon; b.querySelector('svg').outerHTML = svg(icon); }
    }
    put(mute.querySelector('span'), d.mute || d.deaf ? 'Muted' : 'Mute'); put(deaf.querySelector('span'), d.deaf ? 'Deafened' : 'Deafen');
    if (!ready) {
      clear(d.status);
      if (!rows.children.length && ['off', 'signin', 'error'].includes(d.status)) rows.append(h('button', { class: 'room', onclick: () => api.edit(page.id, null, 'discord') }, 'Open Discord settings'));
      return;
    }
    if (!d.channel) {
      clear(`rooms ${JSON.stringify(status.rooms)}`);
      if (!rows.children.length) rows.append(...status.rooms.map((r) => { const b = h('button', { class: 'room', onclick: () => api.act({ type: 'discord', act: 'join', channel: r.id }) }); b.innerHTML = svg('volume-2'); b.append(h('span', {}, r.name)); return b; }));
      return;
    }
    clear('people');
    for (const [id, s] of strips) if (!d.people.some((p) => p.id === id)) { s.row.remove(); strips.delete(id); }
    for (const p of d.people) {
      if (!strips.has(p.id)) { const s = strip(p, d.me); strips.set(p.id, s); if (p.id === d.me) rows.prepend(s.row); else rows.append(s.row); }
      const s = strips.get(p.id), mark = s.row.querySelector('.mark'), icon = p.deaf ? 'volume-x' : p.muted ? 'mic-off' : '';
      s.show({ level: p.level, muted: p.quiet }); s.row.classList.toggle('talking', p.speaking);
      if (mark.dataset.icon !== icon) { mark.dataset.icon = icon; mark.innerHTML = icon ? svg(icon) : ''; }
    }
  }
  el.discord = { paint };
  return el;
}
