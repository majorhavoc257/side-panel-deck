const fs = require('fs');
const path = require('path');
const { defaults, THEME, VISUAL, LOOK, UPDATE } = require('./defaults');

// Fills gaps and clamps values so a hand-edited file cannot break the deck.
function clean(c) {
  if (!c || !Array.isArray(c.pages) || !c.pages.length) throw new Error('No pages in the deck file');
  const int = (v, lo, hi, d) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d);
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const v = { ...VISUAL, ...c.visual }, k = { ...LOOK, ...c.look };
  const seen = new Set();
  return {
    version: 1,
    display: c.display ?? null,
    onTop: c.onTop !== false,
    link: c.link === true, // whether Claude may connect
    motion: ['full', 'light', 'off'].includes(c.motion) ? c.motion : 'full',
    theme: Object.fromEntries(Object.entries(THEME).map(([k, d]) => [k, hex(c.theme?.[k], d)])),
    visual: {
      style: pick(v.style, ['bars', 'mirror', 'wave', 'dots', 'ring', 'off'], VISUAL.style),
      place: pick(v.place, ['panel', 'page', 'all'], VISUAL.place),
      color: pick(v.color, ['album', 'rainbow', 'custom'], VISUAL.color),
      custom: hex(v.custom, VISUAL.custom),
      bars: int(v.bars, 12, 96, VISUAL.bars), boost: int(v.boost, 30, 250, VISUAL.boost),
      bright: int(v.bright, 20, 200, VISUAL.bright), smooth: int(v.smooth, 0, 95, VISUAL.smooth), peaks: v.peaks === true,
    },
    look: {
      skin: pick(k.skin, ['glass', 'midnight'], LOOK.skin), blur: int(k.blur, 10, 100, LOOK.blur), shade: int(k.shade, 0, 90, LOOK.shade), frost: int(k.frost, 0, 40, LOOK.frost),
      round: int(k.round, 0, 60, LOOK.round), glow: int(k.glow, 0, 150, LOOK.glow), albumTint: k.albumTint !== false, clock24: k.clock24 === true, findCovers: k.findCovers !== false,
    },
    update: { repo: typeof c.update?.repo === 'string' ? c.update.repo.trim() : UPDATE.repo, auto: c.update?.auto !== false },
    ha: { url: String(c.ha?.url || '') },
    pages: c.pages.map((p, i) => {
      let id = String(p.id || `page${i}`);
      while (seen.has(id)) id += '_';
      seen.add(id);
      const columns = int(p.columns, 2, 6, 3), rows = int(p.rows, 2, 9, 6);
      return {
        id, name: String(p.name || 'Page').slice(0, 24), icon: p.icon || 'layout-grid',
        header: ['media', 'clock', 'sim'].includes(p.header) ? p.header : 'clock', columns, rows,
        fader: p.fader?.type === 'light' && p.fader.entity ? { type: 'light', entity: p.fader.entity } : { type: 'volume' },
        ...(p.openWith ? { openWith: String(p.openWith).trim() } : {}),
        keys: Object.fromEntries(Object.entries(p.keys || {}).filter(([s, k]) => /^\d+$/.test(s) && k && typeof k === 'object')),
      };
    }),
  };
}

class Store {
  constructor(dir) { this.file = path.join(dir, 'deck.json'); }
  load() {
    this.fresh = !fs.existsSync(this.file);
    if (this.fresh) return clean(defaults());
    try { return clean(JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch (e) {
      console.warn('deck.json could not be read, starting over:', e.message);
      fs.renameSync(this.file, this.file.replace('.json', `.broken-${Date.now()}.json`));
      return clean(defaults());
    }
  }
  save(config) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(config, null, 2));
    fs.renameSync(this.file + '.tmp', this.file);
  }
}
module.exports = { Store, clean };
