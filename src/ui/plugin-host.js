// A whole page that comes from a plugin. It runs in a sealed frame and can only pass messages.
function buildPluginPage(page) {
  const [plugin, id] = page.plugin.split('/'), el = h('section', { class: 'page mixer-page plugin-page' });
  el.dataset.id = page.id;
  const box = h('div', { class: 'sill' });
  const back = h('button', { class: 'back', 'aria-label': 'Back' }); back.innerHTML = svg('chevron-left'); back.hidden = !page.hidden;
  el.append(h('div', { class: 'boardhead' }, back, h('div', { class: 'callhead' }, h('b', {}, page.name))), box);
  el.insertAdjacentHTML('beforeend', editButton());
  let frame = null, made = '';
  const say = (m) => frame?.contentWindow?.postMessage(m, '*'); // the frame has no origin of its own to name
  const theme = () => { const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim(); return { background: v('--bg'), active: v('--active'), text: v('--fg'), dim: v('--dim'), panel: v('--panel'), lights: v('--light') }; };
  let painted = '';
  const onMessage = (e) => {
    if (!frame || e.source !== frame.contentWindow) return;
    const m = e.data || {};
    if (m.plugin === 'hello') { painted = ''; host.paint(); }
    if (m.plugin === 'touch') { wake(); api.plugins('touch'); }
    if (m.plugin === 'send') api.plugins('page', { plugin, page: id, data: m.data });
  };
  addEventListener('message', onMessage);
  const host = {
    hear: (m) => { if (m.plugin === plugin && m.page === id) say({ message: m.data }); },
    paint() {
      if (!el.isConnected && made) { removeEventListener('message', onMessage); return; }
      const p = status.plugins.find((x) => x.id === plugin), about = p?.pages.find((x) => x.id === id);
      const why = !p ? 'The plugin for this page is not installed.' : !p.on ? `${p.name} is turned off.` : p.state === 'error' ? p.note : !about ? `${p.name} no longer has this page.` : '';
      const want = why || `${plugin}/${about.file}/${p.rev}`;
      if (want !== made) {
        made = want; frame = null;
        if (why) box.replaceChildren(h('p', { class: 'none' }, why));
        else { frame = h('iframe', { sandbox: 'allow-scripts allow-forms', title: about.name, src: `deck-plugin://${plugin}/${about.file.split('/').map(encodeURIComponent).join('/')}` }); box.replaceChildren(frame); }
      }
      const look = theme(), text = JSON.stringify(look);
      if (frame && text !== painted) { painted = text; say({ theme: look }); }
    },
  };
  el.plugin = host;
  return el;
}
