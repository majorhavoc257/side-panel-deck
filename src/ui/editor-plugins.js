// Plugins in the editor: the list in Settings, and the settings of one plugin button.

const pluginOf = (a) => { const p = (status.plugins || []).find((x) => x.id === a?.plugin); return { p, about: p?.actions.find((x) => x.id === a.action) }; };
const hasSettings = (a) => { const { about } = pluginOf(a); return !a.action || !!about?.inspector || !!about?.form?.length; };
const themeCard = (id, s) => (s.mine ? mineCard(s) : id.startsWith('p-') ? h('i', { style: `background:${s.bg}` }, ...[.25, 1, .25].map((o) => h('b', { style: `background:${s.active};opacity:${o};border-radius:4px` }))) : h('i', {}, h('b'), h('b'), h('b')));

/* ---- One button ---- */

const kept = {}; // settings of the deck's own kind, by button
function pluginForm(a, k) {
  const { p, about } = pluginOf(a);
  if (!a.action || !p || !about) {
    const rows = (status.plugins || []).filter((x) => x.on).flatMap((x) => x.actions.filter((b) => b.listed).map((b) => [`${x.id}/${b.id}`, b.name, x.name]));
    return [a.action && !p ? say(`The plugin for “${a.name}” is not installed. Add it again in Settings, under Plugins, or pick another button.`, 'bad') : null,
      rows.length ? picker(rows, `${a.plugin}/${a.action}`, (r) => {
        const x = status.plugins.find((y) => r[0].startsWith(`${y.id}/`)), b = x.actions.find((y) => `${x.id}/${y.id}` === r[0]);
        Object.assign(a, { plugin: x.id, action: b.id, name: b.name }); suggest(k, b.name, b.glyph || x.glyph || 'puzzle'); changed(true);
      }, 'Search plugin buttons') : say('No plugins yet. Add some in Settings, under Plugins.'),
      h('div', { class: 'row' }, btn('Open plugin settings', () => openSettings('plugins'), '', 'puzzle'))];
  }
  const out = [say(`From ${p.name}.${about.about ? ` ${about.about}` : ''}`)];
  if (!p.on) out.push(say(`${p.name} is turned off. Turn it on in Settings, under Plugins.`, 'bad'));
  else if (p.state === 'error') out.push(say(p.note, 'bad'));
  if (about.inspector) {
    out.push(h('div', { class: 'row' }, btn('Open its settings', async () => { await saveNow(); const r = await api.plugins('inspect', a.id); if (r?.error) note(r.error); }, 'main', 'settings')), say('The plugin shows its own settings in a small window. What you choose there is saved at once.'));
  } else if (about.form?.length) out.push(...ownForm(a, about.form));
  return out;
}
function ownForm(a, fields) {
  if (!kept[a.id]) { kept[a.id] = {}; api.plugins('settings', a.id).then((r) => { kept[a.id] = r?.settings || {}; draw(); }); }
  const mine = kept[a.id];
  let wait;
  const put = (key, v, all) => { mine[key] = v; clearTimeout(wait); wait = setTimeout(async () => { if (timer) await saveNow(); api.plugins('save', { id: a.id, settings: mine }); }, 200); if (all) draw(); };
  return fields.map((f) => {
    const v = mine[f.key] ?? f.value, tip = f.hint ? say(f.hint) : null;
    const plain = (type, more) => h('input', { type, value: v ?? '', ...more, oninput: (e) => put(f.key, type === 'text' ? e.target.value : e.target.value === '' ? null : Number(e.target.value)) });
    const edge = { ...(f.min !== undefined ? { min: f.min } : {}), ...(f.max !== undefined ? { max: f.max } : {}) };
    if (f.type === 'switch') return h('div', {}, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: v === true, onchange: (e) => put(f.key, e.target.checked) }), f.name), tip);
    if (f.type === 'choice') { const el = h('select', { onchange: (e) => put(f.key, e.target.value) }, ...f.options.map(option)); el.value = v ?? f.options[0]?.[0] ?? ''; return h('div', {}, field(f.name, el), tip); }
    if (f.type === 'color') return h('div', {}, block(f.name, h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(v) ? v : '#38a8ff', 'aria-label': f.name, oninput: (e) => put(f.key, e.target.value) })), tip);
    if (f.type === 'slider') { const o = h('output', {}, String(v ?? f.min ?? 0)); return h('div', {}, h('label', { class: 'f' }, h('span', { class: 'ends' }, f.name, o), h('input', { type: 'range', ...edge, value: v ?? f.min ?? 0, oninput: (e) => { o.textContent = e.target.value; put(f.key, Number(e.target.value)); } })), tip); }
    return h('div', {}, field(f.name, plain(f.type === 'number' ? 'number' : 'text', { ...edge, ...(f.type === 'number' ? { step: 'any' } : {}) })), tip);
  });
}

/* ---- The list in Settings ---- */

let foundPlugins = null, pluginBusy = '';
async function plugDo(what, value, busy, done) {
  pluginBusy = busy || ''; if (busy) draw();
  await saveNow();
  const r = (await api.plugins(what, value)) || {};
  pluginBusy = '';
  if (view === 'settings') draw();
  pluginNote(r.error || (r.name && done ? done(r.name) : ''), r.error ? 'bad' : 'good');
  return r;
}
function pluginNote(text, cls) { const n = $('#plugnote'); if (n) { n.textContent = text; n.className = `msg ${cls}`; } }
const SAYS = { off: 'Turned off', idle: 'Ready. It starts when one of its buttons is on your deck.', starting: 'Starting…', running: 'Running' };
const face = (p) => (p.icon ? h('img', { class: 'ic', src: p.icon, alt: '' }) : icon(p.glyph || 'puzzle'));
function pluginSettings() {
  const list = status.plugins || [], used = (id) => config.pages.some((g) => g.plugin?.startsWith(`${id}/`) || Object.values(g.keys).some((k) => [k.action, k.hold, ...(k.action?.steps || [])].some((a) => a?.plugin === id)));
  const what = (p) => [[p.actions.filter((a) => a.listed).length, 'button'], [p.pages.length, 'page'], [p.themes.length, 'theme']].filter(([n]) => n).map(([n, w]) => `${n} ${w}${n > 1 ? 's' : ''}`).join(', ');
  const added = (name) => `${name} is in. Its buttons are under “Plugins” when you add a button.`;
  return [
    say('Plugins add new buttons, pages and themes. The deck runs plugins made for Elgato\'s Stream Deck and ones made for this deck.'),
    h('div', { class: 'row' }, btn('Add a plugin file', () => plugDo('install', null, 'Adding…', added), 'main', 'plus'), btn('Bring in from the Stream Deck app', async () => { foundPlugins = (await api.plugins('found'))?.found || []; draw(); }, '', 'download')),
    h('p', { class: 'msg', id: 'plugnote' }, pluginBusy),
    foundPlugins ? section('In the Stream Deck app', foundPlugins.length ? h('div', { class: 'plugs' }, ...foundPlugins.map((f) => h('div', { class: 'plugrow' }, face(f), h('div', {}, h('b', {}, f.name), h('small', {}, f.note || f.version || '')), f.note ? null : f.have ? h('small', {}, 'On your deck') : btn('Add', () => plugDo('bring', f.id, `Adding ${f.name}…`, added))))) : say('No plugins were found. The Stream Deck app keeps them only after you install some there.'),
      foundPlugins.length ? say('Accounts and options you set in the Stream Deck app do not come along. If both apps run the same plugin at once, some plugins get confused, so close one of them.') : null) : null,
    section('Your plugins', list.length ? h('div', { class: 'plugs' }, ...list.map((p) => h('div', { class: 'plugrow' }, face(p),
      h('div', {}, h('b', {}, p.name), h('small', {}, [p.version, p.author && `by ${p.author}`, what(p)].filter(Boolean).join(', ')), h('small', { class: ['error', 'broken'].includes(p.state) ? 'bad' : '' }, p.note || SAYS[p.state] || '')),
      p.state === 'broken' ? null : h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p.on, 'aria-label': `${p.name} on`, onchange: (e) => plugDo('turn', { id: p.id, on: e.target.checked }) }), 'On'),
      iconButton('trash', `Remove ${p.name}`, () => { if (sure === p.id) { sure = null; plugDo('remove', p.id); } else { sure = p.id; draw(); pluginNote(`${used(p.id) ? `Buttons or pages on your deck use ${p.name}. ` : ''}Click the bin again to remove it with its settings.`, 'bad'); } }, sure === p.id ? { class: 'ib sure' } : {})))) : say('None yet.')),
    say('A plugin is a small program and can do anything a program on this PC can. Add only plugins you trust. They never get your Home Assistant or Discord sign-in from the deck. Plugins from Elgato\'s store can be locked to their own app; the deck tells you when one is. Dials do not work here, because this deck has none.'),
    section('Make your own', say('A plugin for this deck is a folder with a small description file and some JavaScript. The example has two buttons, a page and a theme to start from.'),
      h('div', { class: 'row' }, btn('Add the example', () => plugDo('example', null, 'Adding…', added), '', 'package'), btn('Open the plugins folder', () => plugDo('folder'), '', 'folder-open'), btn('Load changes', () => plugDo('reload', null, 'Loading…'), '', 'refresh-cw'), btn('Read the guide', () => plugDo('guide'), '', 'book-open'))),
  ];
}
let sure = null;
