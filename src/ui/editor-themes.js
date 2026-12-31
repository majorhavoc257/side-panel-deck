// The theme maker: your own colors, background, buttons and lettering. The preview and the deck follow along while you change things.

const MY_BACKS = [['plain', 'Plain'], ['fade', 'Fade'], ['glow', 'Soft glow'], ['grid', 'Grid'], ['dots', 'Dots'], ['stripes', 'Stripes']];
const MY_KEYS = [['flat', 'Flat'], ['glass', 'Glass'], ['outline', 'Outline'], ['raised', 'Raised'], ['glowing', 'Glowing edge']];
const MY_FONTS = [['Figtree', 'Figtree, friendly'], ['Inter', 'Inter, plain'], ['Outfit', 'Outfit, round'], ['Hanken Grotesk', 'Hanken Grotesk, light'], ['Albert Sans', 'Albert Sans, clear'], ['Barlow', 'Barlow, technical'], ['Barlow Condensed', 'Barlow Condensed, narrow'], ['Saira Condensed', 'Saira Condensed, sporty'], ['Rajdhani', 'Rajdhani, digital'], ['Oxanium', 'Oxanium, science fiction'], ['Teko', 'Teko, tall'], ['Antonio', 'Antonio, bold'], ['Jost', 'Jost, classic'], ['Fredoka', 'Fredoka, playful'], ['Bricolage Grotesque', 'Bricolage, quirky'], ['Literata', 'Literata, book'], ['Architects Daughter', 'Architects Daughter, handwritten'], ['Jersey 10', 'Jersey 10, pixels'], ['B612', 'B612, cockpit']];
const COLOR_SETS = [['Night drive', '#0d1024', '#3a1a5e', '#23264a', '#ffffff', '#ff5fa2', '#ffc46b', '#61e0ff'], ['Forest', '#0e1a14', '#1f4a35', '#1d3328', '#f1f7ec', '#8be08a', '#ffd479', '#8be08a'], ['Desert', '#f4e3cc', '#eab98c', '#fff6ea', '#3f2a1d', '#d9572b', '#e39a1c', '#2f7f78'], ['Ice', '#e8f1f8', '#b8d4ee', '#ffffff', '#17324a', '#1b7fd1', '#f0a020', '#0f8a7a'], ['Cherry', '#1a0a10', '#5c1230', '#34141f', '#ffeef2', '#ff4d6d', '#ffb86b', '#ff9fb2'], ['Mint', '#0b1f1f', '#0f5a55', '#143636', '#eafff8', '#4be3bd', '#ffe08a', '#4be3bd'], ['Lavender', '#ece7fb', '#cbb9f5', '#ffffff', '#2c2350', '#7a4fe0', '#f29b38', '#1a8f7a'], ['Graphite', '#141517', '#2c2f34', '#26282c', '#f4f5f6', '#ffd23f', '#ffd23f', '#7fd4ff']];

const mineCard = (s) => h('i', { style: `background:${s.back === 'plain' ? s.bg : `linear-gradient(160deg, ${s.bg}, ${s.bg2})`}` }, ...[s.tile, s.active, s.tile].map((c, i) => h('b', { style: `background:${s.keys === 'outline' && i !== 1 ? 'none' : c};border-radius:${Math.min(13, s.corner / 4)}px${s.keys === 'outline' ? `;box-shadow:inset 0 0 0 2px ${c}` : ''}` })));
const blend = (a, b, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;
function fromHue(hue, sat, light) { const f = (n) => { const k = (n + hue / 30) % 12, a = sat * Math.min(light, 1 - light); return Math.round((light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0'); }; return `#${f(0)}${f(8)}${f(4)}`; }
const oneOf = (list) => list[Math.floor(Math.random() * list.length)];
// Text and the color of lit buttons are moved until they can be read.
function legible(t) {
  const tone = t.keys === 'outline' ? t.bg : t.keys === 'glass' ? blend(t.bg, t.tile, 0.6) : t.tile, worst = () => Math.min(contrast(t.text, tone), contrast(t.text, t.bg), t.back === 'plain' ? 99 : contrast(t.text, t.bg2) + 1.5);
  return { ok: worst() >= 4.5, worst: worst(), tone };
}
function fixText(t) { const pick = ['#ffffff', '#14181f'].map((c) => [legible({ ...t, text: c }).worst, c]).sort((a, b) => b[0] - a[0])[0]; t.text = pick[1]; for (let i = 0; i < 12 && !legible(t).ok; i++) for (const k of ['bg', 'bg2', 'tile']) t[k] = blend(t[k], t.text === '#ffffff' ? '#000000' : '#ffffff', 0.14); }
function surprise(t) {
  const hue = Math.random() * 360, other = (hue + oneOf([25, -30, 40, 150, 180, 210])) % 360, pop = (hue + oneOf([0, 30, 120, 160, 180, 200])) % 360, day = Math.random() < 0.3, at = (x) => (x + 360) % 360;
  Object.assign(t, day ? { bg: fromHue(at(hue), 0.5, 0.92), bg2: fromHue(at(other), 0.6, 0.82), tile: fromHue(at(hue), 0.3, 0.985), text: fromHue(at(hue), 0.4, 0.13), active: fromHue(at(pop), 0.72, 0.45) } : { bg: fromHue(at(hue), 0.45, 0.07), bg2: fromHue(at(other), 0.6, 0.23), tile: fromHue(at(hue), 0.3, 0.17), text: fromHue(at(hue), 0.5, 0.97), active: fromHue(at(pop), 0.9, 0.66) },
    { light: fromHue(oneOf([32, 42, 22]), 0.95, day ? 0.5 : 0.68), back: oneOf(MY_BACKS)[0], keys: oneOf(MY_KEYS)[0], font: oneOf(MY_FONTS)[0], corner: oneOf([0, 8, 16, 24, 36, 50]) });
  t.sim = t.active; if (!legible(t).ok) fixText(t);
}
function newTheme() {
  const s = skinOf(config), c = (k) => themeColor(config, k), id = `my-${Math.random().toString(36).slice(2, 10).padEnd(6, '0')}`, day = !!s.fg, names = config.themes.map((t) => t.name);
  let name = 'My theme'; for (let i = 2; names.includes(name); i++) name = `My theme ${i}`;
  const t = s.mine ? { ...config.themes.find((x) => x.id === s.id), id, name: `${s.name.slice(0, 24)} copy` } : { id, name, bg: c('bg'), bg2: blend(c('bg'), c('active'), 0.35), tile: blend(c('bg'), day ? '#ffffff' : c('active'), day ? 0.7 : 0.16), text: s.fg || '#ffffff', active: c('active'), light: c('light'), sim: c('sim'), back: 'glow', keys: 'glass', font: 'Figtree', corner: 24 };
  if (config.themes.length >= 40) { toast('You have 40 themes already. Delete one first.'); return; }
  if (!legible(t).ok) fixText(t);
  config.themes.push(t); config.look.skin = id; takeMine(config.themes); changed(true);
  requestAnimationFrame(() => document.querySelector('#maker')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
}
function themeMaker(t) {
  const redo = () => { takeMine(config.themes); changed(true); }, warn = h('div', { class: 'row' });
  const check_ = () => { warn.replaceChildren(...(legible(t).ok ? [] : [say('The text is hard to read on these colors.', 'bad'), btn('Fix it', () => { fixText(t); redo(); })])); };
  const live = (k) => (v) => { t[k] = v; takeMine(config.themes); check_(); document.querySelector(`.theme[aria-pressed=true] > i`)?.replaceWith(mineCard(SKINS[t.id])); };
  const color = (name, k) => block(name, colorBox(t[k], live(k), name)), choice = (name, list, k) => block(name, h('div', { class: 'pills' }, ...list.map(([v, label]) => h('button', { type: 'button', class: 'b', 'aria-pressed': t[k] === v, onclick: () => { t[k] = v; redo(); } }, label))));
  check_();
  const name = h('input', { value: t.name, maxLength: 30, 'aria-label': 'Name of the theme', oninput: (e) => { t.name = e.target.value.trim() || 'My theme'; takeMine(config.themes); changed(); document.querySelector('.theme[aria-pressed=true]').lastChild.textContent = t.name; } });
  const el = section('Your theme', h('div', { class: 'join' }, name, btn('Surprise me', () => { surprise(t); redo(); }, '', 'dices'), btn('Copy', newTheme, '', 'copy'), btn('Delete', () => { config.themes = config.themes.filter((x) => x !== t); config.look.skin = config.themes.at(-1)?.id || 'glass'; redo(); toast(`Deleted ${t.name}`, true); }, '', 'trash')),
    block('Start from a set of colors', h('div', { class: 'sets' }, ...COLOR_SETS.map(([label, ...c]) => h('button', { type: 'button', title: label, 'aria-label': label, onclick: () => { ['bg', 'bg2', 'tile', 'text', 'active', 'light', 'sim'].forEach((k, i) => { t[k] = c[i]; }); redo(); } }, ...[c[0], c[1], c[4], c[5]].map((x) => h('i', { style: `background:${x}` })), h('span', {}, label))))),
    h('div', { class: 'colors' }, color('Background', 'bg'), t.back === 'plain' ? null : color('Background 2', 'bg2'), color('Buttons', 'tile'), color('Text', 'text'), color('When on', 'active'), color('Lights', 'light'), color('Flight', 'sim')), warn,
    choice('Background style', MY_BACKS, 'back'), choice('Button style', MY_KEYS, 'keys'),
    h('div', { class: 'two' }, field('Lettering', select(MY_FONTS, t.font, live('font'))), slider('Rounded corners', t, 'corner', 0, 60)));
  el.id = 'maker';
  el.querySelector('input[type=range]').addEventListener('input', () => { takeMine(config.themes); sendConfig(); });
  return el;
}
