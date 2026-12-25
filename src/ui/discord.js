// The Discord page: your servers and their voice channels, and once you are in one, who is talking and how loud each person is here.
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
  const servers = h('button', { class: 'do servers', onclick: () => { browsing = !browsing; server = null; load(); paint(); } }); servers.innerHTML = svg('layout-grid'); servers.append(h('span', {}, 'Servers'));
  const sounds = h('button', { class: 'do', onclick: openBoard }); sounds.innerHTML = svg('megaphone'); sounds.append(h('span', {}, 'Sounds'));
  const doing = h('div', { class: 'doing' }, mute, deaf, leave, servers, sounds), rows = h('div', { class: 'rows' }), list_ = scroller(rows);
  el.append(h('div', { class: 'callhead' }, title, note), doing, list_);
  el.insertAdjacentHTML('beforeend', editButton());
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) for (const box of [doing, list_]) box.addEventListener(t, (e) => e.stopPropagation());
  const strips = new Map();
  let shown = '';
  // Looking around the servers. It is what the page shows outside a call, and one tap away during one.
  let browsing = false, server = null, lists = {}, joining = null, room = status.discord.channel?.id || null, lately = null, loaded = 0, listed = 0;
  const known = new Map(); // pictures already fetched, so a redraw does not flash
  async function load() {
    if (status.discord.status !== 'ready') return;
    loaded = Date.now();
    const id = server?.id || '';
    if (server || !lists[''] || Date.now() - listed > 120000) {
      if (!server) listed = Date.now();
      const r = await api.discord(server ? 'rooms' : 'servers', id);
      lists[id] = r?.list || lists[id] || [];
    }
    if (!id && status.rooms.length) lately = (await api.discord('lately'))?.list || lately;
    paint();
  }
  function enter(id) {
    if (id === status.discord.channel?.id) { browsing = false; server = null; paint(); return; }
    joining = { id, until: Date.now() + 15000 }; api.act({ type: 'discord', act: 'join', channel: id }); paint();
  }
  const heading = (t) => h('p', { class: 'heading' }, t);
  function line(icon, name, onclick, more = '', cls = '') {
    const b = h('button', { class: `room ${cls}`, onclick }), pic = h('i', { class: 'face' }); pic.innerHTML = svg(icon);
    b.append(pic, h('span', {}, name, more ? h('small', {}, more) : null)); return b;
  }
  function people(list) {
    return h('div', { class: 'inside' }, ...list.map((p) => {
      const pic = h('i', { class: 'face' }, [...p.name][0]?.toUpperCase() || '?'), show = (src) => { if (!src?.startsWith('data:image/')) return; known.set(p.id, src); pic.textContent = ''; pic.style.backgroundImage = `url("${src}")`; };
      if (known.has(p.id)) show(known.get(p.id)); else api.face({ id: p.id, avatar: p.avatar }).then(show).catch(() => {});
      const one = h('span', { class: 'one' }, pic, h('span', {}, p.name));
      if (p.muted || p.deaf) { const mark = h('i', { class: 'mark' }); mark.innerHTML = svg(p.deaf ? 'volume-x' : 'mic-off'); one.append(mark); }
      return one;
    }));
  }
  function browse(d) {
    const id = server?.id || '', list = lists[id];
    if (!loaded || Date.now() - loaded > 4500) load();
    if (joining && Date.now() > joining.until) joining = null;
    const kind = `browse ${JSON.stringify([id, list, joining?.id, d.channel?.id, server ? 0 : [status.rooms, lately]])}`;
    if (shown === kind) return;
    const same = shown.startsWith(`browse ["${id}"`), top = same ? list_.scrollTop : 0;
    clear(kind);
    const roomLine = (r) => { const b = plainLine(r); if (r.people?.length) { b.classList.add('busy'); b.append(people(r.people)); } return b; };
    const plainLine = (r) => line('volume-2', r.name, () => enter(r.id), r.id === joining?.id ? 'Joining…' : r.id === d.channel?.id ? 'You are here' : '', r.id === d.channel?.id ? 'here' : '');
    if (server) rows.append(line('chevron-left', 'All servers', () => { server = null; paint(); }, '', 'up'));
    else if (status.rooms.length) rows.append(heading('Lately'), ...status.rooms.slice(0, 3).map((r) => roomLine(lately?.find((x) => x.id === r.id) || r)), heading('Servers'));
    if (!list) rows.append(heading('Asking Discord…'));
    else if (!list.length) rows.append(heading(server ? 'This server has no voice channels you can see.' : 'No servers found.'));
    else if (server) rows.append(...list.map(roomLine));
    else {
      const grid = h('div', { class: 'guilds' });
      for (const g of list) {
        const pic = h('i', { class: 'face' }, [...g.name][0]?.toUpperCase() || '?');
        grid.append(h('button', { class: 'guild', onclick: () => { server = g; load(); paint(); list_.scrollTop = 0; } }, pic, h('span', {}, g.name)));
        api.discord('icon', g.id).then((r) => { if (r?.list?.startsWith?.('data:image/')) { pic.textContent = ''; pic.style.backgroundImage = `url("${r.list}")`; } }).catch(() => {});
      }
      rows.append(grid);
    }
    list_.scrollTop = top;
  }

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
    if ((d.channel?.id || null) !== room) { room = d.channel?.id || null; browsing = false; server = null; joining = null; } // joined, moved or left
    const looking = ready && (browsing || !d.channel);
    put(title, !ready ? help[0] : looking && server ? server.name : looking && d.channel ? 'Your servers' : d.channel?.name || 'Not in a call');
    put(note, !ready ? help[1] || d.message : looking && d.channel ? `Still in ${d.channel.name}` : looking ? (server ? 'Tap a channel to join it.' : 'Pick a server to see its voice channels.') : d.channel ? [`${d.people.length} ${d.people.length === 1 ? 'person' : 'people'}`, d.ping && `${d.ping} ms`].filter(Boolean).join(', ') : '');
    doing.hidden = !ready; leave.hidden = servers.hidden = !d.channel;
    put(servers.querySelector('span'), browsing ? 'Call' : 'Servers'); servers.classList.toggle('open', browsing);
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
    if (looking) { browse(d); return; }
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
