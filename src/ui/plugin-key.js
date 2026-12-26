// Buttons whose face comes from a plugin. The picture and text are the plugin's own; a name typed by hand wins over its text.
const pluginAction = (a, status) => { const p = (status.plugins || []).find((x) => x.id === a?.plugin); return { p, about: p?.actions.find((x) => x.id === a.action) }; };

function buildPluginKey(el, key) {
  el.classList.add('plug');
  el.append(h('img', { class: 'face', alt: '', draggable: false, hidden: true }), h('i', { class: 'glyph' }), h('span', { class: 'read', hidden: true }), h('span', { class: 'label' }), h('i', { class: 'flash' }));
  if (key.hold) el.classList.add('more');
  return el;
}
function paintPluginKey(el, key, status) {
  const { p, about } = pluginAction(key.action, status), f = status.faces?.[key.action.id] || {}, state = about?.states[f.state || 0] || about?.states[0];
  const own = p?.own, picture = key.image || f.image || (own ? null : state?.image || about?.icon), at = (s) => el.querySelector(s);
  el.classList.toggle('drawn', !own && !key.image); el.classList.toggle('gone', !p || !about || ['off', 'broken', 'error'].includes(p.state));
  el.classList.toggle('lit', !!own && f.on === true);
  el.style.setProperty('--c', f.color || key.color || 'var(--active)'); el.style.setProperty('--level', 1);
  if (own && f.on) el.style.setProperty('--ink', inkOn(f.color || key.color || 'var(--active)'));
  const img = at('.face'), glyph = at('.glyph'), name = f.icon || (key.auto === undefined || !own ? key.icon : about?.glyph) || 'puzzle';
  if (img.dataset.of !== String(picture?.length) + picture?.slice(-40)) { img.dataset.of = String(picture?.length) + picture?.slice(-40); if (picture) img.src = picture; }
  img.hidden = !picture; glyph.hidden = !!picture;
  if (!picture && glyph.dataset.of !== name) { glyph.dataset.of = name; glyph.innerHTML = svg(name); }
  // A plugin that draws its own picture has its text in there already, so the name is left out.
  const label = at('.label'), said = !key.auto && key.label ? key.label : f.title ?? (state?.title || (f.image && !own ? '' : key.label || about?.name || ''));
  put(label, said); label.hidden = !said;
  label.dataset.at = (!key.auto && key.label) || !(f.title || state?.title) ? 'bottom' : state?.align || 'bottom'; label.style.color = !own && state?.ink ? state.ink : '';
  const read = at('.read'); put(read, f.value ?? ''); read.hidden = f.value === undefined || f.value === null;
  const flash = f.flash;
  if (flash && String(flash.at) !== el.dataset.flash && Date.now() - flash.at < 1500) {
    el.dataset.flash = flash.at;
    const mark = at('.flash'); mark.innerHTML = svg(flash.kind === 'ok' ? 'check' : 'triangle-exclamation-point'); mark.className = `flash ${flash.kind}`;
    mark.animate([{ opacity: 0 }, { opacity: 1, offset: .15 }, { opacity: 1, offset: .75 }, { opacity: 0 }], 1300);
  }
}
