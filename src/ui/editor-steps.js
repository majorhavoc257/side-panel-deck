// The four steps of the editor: pick a page, pick a button, choose what it does, choose how it looks.
const READY = (p) => READY_MADE[p.header];
const key = () => page().keys[slot];
const title = (name, text, back) => h('div', { class: 'title' }, back || null, h('div', {}, h('h1', {}, name), text ? say(text) : null));
const next = (...kids) => h('div', { class: 'next' }, ...kids);
const fold = (name, value, open, ...kids) => { const box = h('details', { class: 'fold', open: folded.has(name) ? folded.get(name) : open }, h('summary', {}, h('span', {}, name), h('small', {}, value), icon('chevron-down')), h('div', { class: 'in' }, ...kids)); box.ontoggle = () => folded.set(name, box.open); return box; };
const folded = new Map();

// One line about what a button is, for the step at the top and the card.
function tells(k) {
  if (!k) return ['Nothing yet', 'plus'];
  if (k.show) { const s = SHOW_TYPES.find(([t]) => t === k.show.type); return [`${s?.[1] || 'Live tile'}`, s?.[2] || 'activity']; }
  const a = k.action, of = (rows, v) => rows.find((r) => r[0] === v)?.[1];
  const what = !a ? '' : a.type === 'app' ? a.name : a.type === 'ha' ? status.entities[a.entity]?.name || a.entity : a.type === 'page' ? (a.page === '~back' ? 'Back' : config.pages.find((p) => p.id === a.page)?.name) : a.type === 'sim' ? SIM.byEvent[a.event]?.label || a.event
    : a.type === 'hotkey' ? comboName(a.keys) : a.type === 'media' ? of(MEDIA, a.key) : a.type === 'system' ? of(SYSTEM, a.act) : a.type === 'discord' ? of(DISCORD, a.act) : a.type === 'chase' ? (a.act === 'view' ? a.name : of(CHASE, a.act)) : a.type === 'plugin' ? a.name : a.type === 'mute' ? of(MUTES, a.target) : a.type === 'open' ? a.target : a.type === 'multi' ? `${a.steps.length} ${a.steps.length === 1 ? 'step' : 'steps'}` : '';
  return [what || of(TYPES, a?.type) || 'Nothing yet', k.icon, what ? of(TYPES, a.type) : ''];
}
// Whether a new button still needs an answer before it can do anything.
function asks(k) {
  if (k.show) return ['clock', 'sensor', 'timer', 'camera'].includes(k.show.type);
  const a = k.action;
  return (a.type === 'app' && !a.id) || (a.type === 'open' && !a.target) || (a.type === 'hotkey' && !a.keys.length) || (a.type === 'page' && !a.page) || (a.type === 'sound' && !a.file) || ['text', 'music', 'multi', 'output'].includes(a.type) || (a.type === 'plugin' && hasSettings(a)) || (a.type === 'discord' && a.act === 'join');
}

/* ---- Step 1: the page ---- */

let pageDrag = null;
function pageStep() {
  const card = (p) => {
    const i = config.pages.indexOf(p);
    const el = h('button', { type: 'button', class: `card${p.id === pageId ? ' on' : ''}`, draggable: true, onclick: () => openPage(p.id) }, icon(p.icon), h('span', {}, p.name));
    el.ondragstart = (e) => { pageDrag = i; e.dataTransfer.setData('text/plain', 'page'); e.dataTransfer.effectAllowed = 'move'; };
    el.ondragend = () => { pageDrag = null; };
    el.ondragover = (e) => { if (pageDrag !== null || drag?.from !== undefined) { e.preventDefault(); over(el); } };
    el.ondragleave = () => over(null);
    el.ondrop = (e) => { e.preventDefault(); over(null); if (pageDrag !== null) { config.pages.splice(i, 0, ...config.pages.splice(pageDrag, 1)); pageDrag = null; changed(true); } else if (drag?.from !== undefined) moveToPage(p.id); };
    el.oncontextmenu = (e) => { e.preventDefault(); const move = (d) => { config.pages.splice(i + d, 0, ...config.pages.splice(i, 1)); changed(true); }; openMenu(e.clientX, e.clientY, [['Move earlier', () => move(-1), '', i === 0], ['Move later', () => move(1), '', i === config.pages.length - 1], ['Delete page', () => deletePage(p.id), '', config.pages.length < 2]]); };
    return el;
  };
  const pages = config.pages.filter((p) => !p.hidden && !p.group), groups = [...new Set(config.pages.filter((p) => !p.hidden && p.group).map((p) => p.group))], hidden = config.pages.filter((p) => p.hidden);
  const shelf = (name, list, last) => (list.length || last ? h('section', {}, h('h2', {}, name), h('div', { class: 'cards' }, ...list.map(card), last || null)) : null);
  const add = h('button', { type: 'button', class: 'card add', onclick: () => go('new') }, icon('plus'), h('span', {}, 'Add a page'));
  return [title('Which page?', 'Click a page to change it, or click a tab in the picture. Drag pages to reorder them.'),
    shelf('Pages with their own tab', pages, add), ...groups.map((g) => shelf(`Behind the ${g} tab`, config.pages.filter((p) => !p.hidden && p.group === g))), shelf('Folders, opened by a button', hidden)];
}
function newPageStep() {
  return [title('What kind of page?', '', iconButton('arrow-left', 'Back to your pages', () => go('page'))),
    h('div', { class: 'rows' }, ...[...PAGE_KINDS, ...pluginPages(status)].map(([name, ic, make, about]) => {
      const made = READY_MADE[make().header] && config.pages.some((p) => p.header === make().header && p.plugin === make().plugin);
      return h('button', { type: 'button', class: 'pick', disabled: made, onclick: () => { const p = { id: newId(), fader: { type: 'volume' }, ...make() }; config.pages.push(p); pageId = p.id; slot = 0; view = 'button'; folded.clear(); folded.set('Name and icon', true); changed(true); showPage(); } }, icon(ic), h('span', {}, name, h('small', {}, made ? 'You already have this one' : about)));
    }))];
}

/* ---- Step 2: the button, and the page's own options ---- */

function buttonStep() {
  const p = page(), i = config.pages.indexOf(p), ready = READY(p), place = p.hidden ? 'folder' : p.group ? 'group' : 'tab';
  const size = (name, prop, lo, hi) => field(name, select(Array.from({ length: hi - lo + 1 }, (_, n) => [lo + n, lo + n]), p[prop], (v) => resize(p, prop, Number(v))));
  const lights = Object.entries(status.entities).filter(([id]) => id.startsWith('light.')).map(([id, e]) => [id, `Brightness: ${e.name}`]).sort((a, b) => a[1].localeCompare(b[1]));
  if (p.fader.type === 'light' && !lights.some(([id]) => id === p.fader.entity)) lights.unshift([p.fader.entity, `Brightness: ${p.fader.entity}`]);
  const program = (name, prop) => field(name, input(p[prop], (v) => { if (v.trim()) p[prop] = v.trim(); else delete p[prop]; }, { list: 'programs', placeholder: 'program.exe' }));
  if (!programs) api.programs().then((l) => { programs = l; $('#programs')?.replaceChildren(...l.map((x) => h('option', { value: x }))); });
  const plugged = pluginPages(status).find((x) => x[2]().plugin === p.plugin);
  const heads = [...(p.header === 'plugin' ? [['plugin', `${plugged?.[0] || 'From a plugin'} (whole page)`]] : []), ['home', 'Big clock and weather'], ['clock', 'Clock'], ['media', 'Now playing'], ['sim', 'Flight data'], ['discord', 'Discord call'], ['board', 'Soundboard (whole page)'], ['mixer', 'Mixer (whole page)'], ['map', 'Flight map (whole page)'], ['cameras', 'Camera wall (whole page)'], ['a320', 'Fenix A320 cockpit (whole page)'], ['b737', 'PMDG 737 cockpit (whole page)'], ['chase', 'ChasePlane cameras (whole page)'], ['crew', 'Cabin crew and copilot (whole page)'], ['airport', 'Airport weather (whole page)'], ['lava', 'Lava lamp (whole page)']];
  const groups = [...new Set(config.pages.map((x) => x.group).filter(Boolean))];
  return [
    ready ? title(p.name, ready) : title('Which button?', `Click one on the ${p.name} page in the picture. Drag buttons there to move them.`),
    ready ? null : next(btn('Add a button', () => { const n = free(p); if (n === undefined) toast('This page is full. Add a row under Size and layout.'); else pick(n); }, 'main', 'plus')),
    h('section', {}, h('h2', {}, `Options for the ${p.name} page`),
      h('div', { class: 'folds' },
        fold('Name and icon', p.name, false, field('Page name', input(p.name, (v) => { p.name = v; drawFlow(); }, { maxLength: 24 })), iconPicker(p, false)),
        fold('Size and layout', ready ? heads.find(([v]) => v === p.header)?.[1].replace(' (whole page)', '') || '' : `${p.columns} across, ${p.rows} down`, false,
          ready ? null : h('div', { class: 'two' }, size('Buttons across', 'columns', 2, 6), size('Buttons down', 'rows', 2, 9)),
          h('div', { class: 'two' }, field('Top of the page', select(heads, p.header, (v) => { p.header = v; })),
            COCKPITS.includes(p.header) ? null : field('Slider at the bottom', select([['volume', 'Volume'], ...lights], p.fader.type === 'light' ? p.fader.entity : 'volume', (v) => { p.fader = v === 'volume' ? { type: 'volume' } : { type: 'light', entity: v }; })))),
        fold('Where to find it', { tab: 'Its own tab', group: `Behind the ${p.group} tab`, folder: 'Opened by a button' }[place], false,
          field('On the deck, this page', select([['tab', 'has its own tab'], ['group', 'shares a tab with other pages'], ['folder', 'has no tab and opens from a button']], place, (v) => { delete p.hidden; delete p.group; if (v === 'folder') p.hidden = true; if (v === 'group') p.group = groups[0] || 'More'; })),
          place === 'group' ? field('Name of the shared tab', input(p.group, (v) => { if (v.trim()) p.group = v; drawFlow(); }, { list: 'tab-groups', maxLength: 16 })) : null, h('datalist', { id: 'tab-groups' }, ...groups.map((g) => h('option', { value: g }))),
          place === 'group' ? say('Pages with the same name here sit behind one tab.') : place === 'folder' ? say('To open it, add a button to another page and choose “Go to a page”.') : null),
        fold('Open by itself', p.openWith || p.follow || 'Off', false, program('When this program starts', 'openWith'), program('While this program is in front', 'follow'), h('datalist', { id: 'programs' }, ...(programs || []).map((x) => h('option', { value: x }))), say('Start typing to pick from the programs that are running now.')),
        fold('Copy, save or delete', '', false, h('div', { class: 'row' }, btn('Duplicate page', () => { const n = structuredClone(p); n.id = newId(); n.name = `${p.name} 2`.slice(0, 24); delete n.openWith; delete n.follow; config.pages.splice(i + 1, 0, n); pageId = n.id; changed(true); showPage(); }, '', 'copy'),
          btn('Save page as a file', async () => { await saveNow(); const f = await api.exportLayout(p.id); if (f) toast(`Saved to ${f}`); }, '', 'download'), config.pages.length > 1 ? btn('Delete page', () => deletePage(p.id), 'warn', 'trash') : null)))),
  ];
}
// Keeps every button in its row and column when the grid changes shape.
function resize(p, prop, v) {
  const before = { ...p.keys }, old = p.columns;
  p[prop] = v;
  if (prop !== 'columns') return;
  const next = {}, spill = [];
  for (const [s, k] of Object.entries(before)) { const c = s % old, r = Math.floor(s / old); if (c < v) next[r * v + c] = k; else spill.push(k); }
  for (const k of spill) { let n = 0; while (next[n]) n++; next[n] = k; }
  p.rows = Math.min(9, Math.max(p.rows, Math.ceil((Math.max(-1, ...Object.keys(next).map(Number)) + 1) / v)));
  p.keys = next;
}

/* ---- Step 3: what it does ---- */

let choosing = false, kind = null, words = '';
function doesStep() {
  const k = key();
  return !k || choosing ? chooser(k) : detail(k);
}
function chooser(k) {
  const all = shelves({ config, status, apps }), group = KINDS.find((x) => x.id === kind), box = h('div', { class: 'found' });
  const row = (i) => {
    const el = h('button', { type: 'button', class: 'pick', draggable: true, onclick: () => drop(i, slot) }, i.picture ? h('img', { class: 'ic', src: i.picture, alt: '' }) : icon(i.icon), h('span', {}, i.name, i.note ? h('small', {}, i.note) : null));
    el.ondragstart = (e) => { drag = i; e.dataTransfer.setData('text/plain', 'new'); e.dataTransfer.effectAllowed = 'copy'; document.body.classList.add('dragging'); };
    return el;
  };
  const fill = () => {
    const find = words.toLowerCase().split(/\s+/).filter(Boolean);
    if (!group && !find.length) {
      return box.replaceChildren(h('div', { class: 'kinds' }, ...KINDS.map((x) => h('button', { type: 'button', class: 'kind', onclick: () => { kind = x.id; words = ''; panel.scrollTop = 0; draw(); $('#seek')?.focus(); } }, icon(x.icon), h('span', {}, x.name, h('small', {}, x.about))))));
    }
    const out = [];
    for (const [name, items, none] of all.filter(([name]) => !group || group.has.includes(name))) {
      const hits = items.filter((i) => find.every((w) => `${i.name} ${i.note} ${name}`.toLowerCase().includes(w)));
      if (hits.length || (!find.length && none)) out.push(h('section', {}, !group || group.has.length > 1 ? h('h2', {}, name) : null, hits.length ? h('div', { class: 'rows' }, ...hits.slice(0, 120).map(row)) : say(none)));
    }
    box.replaceChildren(...(out.length ? out : [say('Nothing matches. Try another word.')]));
  };
  fill();
  const back = group ? () => { kind = null; words = ''; draw(); } : k ? () => { choosing = false; draw(); } : null;
  return [title(group ? group.name : k ? 'What should it do instead?' : 'What should this button do?', '', back ? iconButton('arrow-left', 'Back', back) : null),
    h('input', { id: 'seek', type: 'search', value: words, placeholder: group ? `Search ${group.name.toLowerCase()}` : 'Search apps, lights, songs and everything else', 'aria-label': 'Search', oninput: (e) => { words = e.target.value; fill(); } }), box];
}
function detail(k) {
  const [name, , type] = tells(k), form = (k.show ? showForm(k) : actionForm(k.action, k)).filter(Boolean);
  const canPress = !k.hold && ['hotkey', 'media', 'sim', 'ha', 'plugin'].includes(k.action?.type), press = [['tap', 'Once per tap'], ['repeat', 'Again and again while held']];
  if (k.action?.type === 'hotkey') press.push(['hold', 'Keep the keys down while held (push to talk)']);
  if (k.action?.type === 'plugin') press.push(['hold', 'Pass the whole press on, for plugins that know a long press']);
  const extra = !k.show && !(k.press && k.press !== 'tap'), light = k.action?.type === 'ha' && k.action.entity.startsWith('light.');
  return [
    title('What it does'),
    h('div', { class: 'now' }, buildFace(k), h('div', {}, h('b', {}, name), h('small', {}, k.show ? 'Shows something live' : type || '')), btn('Change', () => { choosing = true; kind = null; words = ''; panel.scrollTop = 0; draw(); }, '', 'refresh-cw')),
    form.length ? h('section', { class: 'form' }, ...form) : null,
    canPress || extra ? h('div', { class: 'folds' },
      canPress ? fold('When pressed', press.find(([v]) => v === (k.press || 'tap'))[1], false, select(press, k.press || 'tap', (v) => { if (v === 'tap') delete k.press; else k.press = v; }, { 'aria-label': 'When pressed' })) : null,
      extra ? fold('Press and hold', k.hold ? TYPES.find(([t]) => t === k.hold.type)?.[1] || '' : light ? 'Open the light card' : 'Nothing extra', false, say('A second thing this button does when you hold it.'), select([['', light ? 'Open the light card' : 'Nothing extra'], ...TYPES], k.hold?.type || '', (t) => { if (t) k.hold = act(t); else delete k.hold; }, { 'aria-label': 'Press and hold' }), ...(k.hold ? actionForm(k.hold, null) : [])) : null) : null,
    next(btn('Next: how it looks', () => go('look'), 'main'), k.action ? btn('Try it', async () => { await saveNow(); const err = await api.test(k.action); note(err || 'Sent.', !err); }, '', 'play') : null, btn('Remove button', () => clearSlot(), 'warn', 'trash')),
    h('p', { class: 'msg', id: 'note' }),
  ];
}

/* ---- Step 4: how it looks ---- */

function lookStep() {
  const p = page(), k = key(), spot = layoutOf(p).find((s) => s.slot === slot);
  const size = (prop, max, one, many) => select(Array.from({ length: max }, (_, i) => [i + 1, `${i + 1} ${i ? many : one}`]), Math.min(k[prop] || 1, max), (v) => { if (Number(v) > 1) k[prop] = Number(v); else delete k[prop]; });
  const others = config.pages.filter((x) => x !== p && !READY(x));
  return [
    title('How it looks'),
    h('div', { class: 'who' }, buildFace(k), field('Name', input(k.label, (v) => { k.label = v; delete k.auto; }, { placeholder: k.show ? 'Automatic' : 'No name' }))),
    h('div', { class: 'three' }, field('Width', size('w', p.columns - spot.col, 'button', 'buttons')), field('Height', size('h', p.rows - spot.row, 'button', 'buttons')),
      block('Color when lit', h('div', { class: 'row' }, colorBox(k.color || themeColor(config, 'active'), (v) => { k.color = v; }, 'Button color'), k.color ? btn('Reset', () => { delete k.color; changed(true); }) : null))),
    (k.w > spot.w || k.h > spot.h) ? say('Another button is in the way, so this one is drawn smaller.') : null,
    k.show && k.show.type !== 'sensor' ? null : iconPicker(k),
    others.length ? h('div', { class: 'folds' }, fold('Copy or move', '', false, h('div', { class: 'row' }, btn('Duplicate', () => duplicate(), '', 'copy')), field('Move to another page', select([['', 'Choose a page'], ...others.map((x) => [x.id, x.name])], '', () => {}, { onchange: (e) => { drag = null; if (e.target.value) moveToPage(e.target.value); } })))) : null,
    next(btn('Done', () => go('button'), 'main', 'check'), btn('Back', () => go('does')), btn('Remove button', () => clearSlot(), 'warn', 'trash')),
    h('p', { class: 'msg', id: 'note' }),
  ];
}
