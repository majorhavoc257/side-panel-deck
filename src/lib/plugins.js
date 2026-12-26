// Runs plugins: the ones made for Elgato's Stream Deck, and the deck's own kind (see docs/PLUGINS.md).
// An Elgato plugin is a separate program that talks over a WebSocket on this PC, the same way it does with Elgato's app.
const { EventEmitter } = require('events');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');
const { unzip } = require('./unzip');

const ID = /^[A-Za-z0-9][\w.-]{1,120}$/, OWN_ID = /^[a-z0-9][a-z0-9.-]{1,80}$/;
const DEVICE = 'side-panel-deck';
const SAYS = '7.1.0'; // the Stream Deck version plugins are told, because many refuse to start on an old one
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.svg': 'image/svg+xml' };
const LOCKED = 'This one is locked by Elgato\'s store, so it only runs in the Stream Deck app.';
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v, max = 80) => (typeof v === 'string' ? v.slice(0, max) : '');
const token = () => crypto.randomBytes(16).toString('hex').toUpperCase();

// A file of the plugin, or null when the path leads out of its folder.
function inside(root, file) {
  if (typeof file !== 'string' || !file) return null;
  const full = path.resolve(root, file.replaceAll('\\', '/').replace(/^\/+/, ''));
  return full.startsWith(root + path.sep) ? full : null;
}
// Pictures are named without an ending, and may have a sharper copy.
function picture(root, name, max = 1.5e6) {
  const base = inside(root, name);
  if (!base) return null;
  const tries = path.extname(base).toLowerCase() in MIME ? [base] : ['.svg', '@2x.png', '.png', '@2x.jpg', '.jpg', '@2x.gif', '.gif', '.webp'].map((x) => base + x);
  for (const f of tries) {
    try { if (fs.statSync(f).size <= max) return `data:${MIME[path.extname(f).toLowerCase()]};base64,${fs.readFileSync(f).toString('base64')}`; } catch { /* the next one */ }
  }
  return null;
}
// What a plugin sends as a picture: a data address, plain SVG in one, or the name of its own file.
function asImage(root, v) {
  if (typeof v !== 'string' || !v) return null;
  const m = /^data:(image\/[\w.+-]+)((?:;[^,;]+)*),/i.exec(v);
  if (!m) return v.startsWith('<svg') ? `data:image/svg+xml;base64,${Buffer.from(v).toString('base64')}` : picture(root, v);
  if (/;base64/i.test(m[2])) return v.length < 8e6 ? v : null;
  let body = v.slice(m[0].length);
  try { body = decodeURIComponent(body); } catch { /* it was not encoded */ }
  return `data:${m[1]};base64,${Buffer.from(body).toString('base64')}`;
}
function readJson(file) {
  const raw = fs.readFileSync(file);
  if (raw.length > 5e6) throw new Error('This plugin\'s description is too big.');
  return JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, ''));
}

/* ---- Reading what a plugin offers ---- */

function readElgato(dir) {
  let m;
  try { m = readJson(path.join(dir, 'manifest.json')); } catch { throw new Error(LOCKED); }
  if (!isObject(m) || !Array.isArray(m.Actions)) throw new Error(LOCKED);
  const code = (process.platform === 'win32' ? m.CodePathWin : null) || m.CodePath || m.CodePathWin;
  const entry = inside(dir, code);
  if (!entry || !fs.existsSync(entry)) throw new Error(m.CodePathMac ? 'This plugin was made for a Mac.' : 'This plugin\'s program is missing.');
  const kind = /\.(m|c)?js$/i.test(entry) ? 'node' : /\.html?$/i.test(entry) ? 'page' : 'program';
  if (kind !== 'program') { const fd = fs.openSync(entry, 'r'), b = Buffer.alloc(512), n = fs.readSync(fd, b, 0, 512, 0); fs.closeSync(fd); if (b.subarray(0, n).includes(0)) throw new Error(LOCKED); }
  return {
    kind, entry, name: text(m.Name) || path.basename(dir), version: text(m.Version, 30), author: text(m.Author), about: text(m.Description, 300), icon: picture(dir, m.Icon) || picture(dir, m.CategoryIcon),
    watch: (m.ApplicationsToMonitor?.windows || []).filter((x) => typeof x === 'string'),
    actions: m.Actions.filter((a) => typeof a?.UUID === 'string' && (!Array.isArray(a.Controllers) || a.Controllers.includes('Keypad'))).slice(0, 300).map((a) => ({
      id: a.UUID, name: text(a.Name) || 'Button', about: text(a.Tooltip, 200), icon: picture(dir, a.Icon), listed: a.VisibleInActionsList !== false, inspector: inside(dir, a.PropertyInspectorPath || m.PropertyInspectorPath),
      flips: Array.isArray(a.States) && a.States.length === 2 && a.DisableAutomaticStates !== true, titled: a.UserTitleEnabled !== false,
      states: (Array.isArray(a.States) ? a.States : []).slice(0, 20).map((s) => ({ image: picture(dir, s?.Image), title: s?.ShowTitle === false ? '' : text(s?.Title, 200), align: ['top', 'middle', 'bottom'].includes(s?.TitleAlignment) ? s.TitleAlignment : 'bottom', ink: /^#[0-9a-f]{6}$/i.test(s?.TitleColor) ? s.TitleColor : null })),
    })),
    pages: [], themes: [],
  };
}

const FIELDS = ['text', 'number', 'slider', 'choice', 'switch', 'color'];
function readOwn(dir) {
  let m;
  try { m = readJson(path.join(dir, 'plugin.json')); } catch (e) { throw new Error(`plugin.json could not be read: ${e.message}`); }
  if (!isObject(m)) throw new Error('plugin.json could not be read.');
  const list = (v) => (Array.isArray(v) ? v : []).filter((x) => /^[a-z0-9-]{1,40}$/.test(x?.id)), icon = (v, d) => (/^[a-z0-9-]{1,40}$/.test(v) ? v : d);
  const entry = m.main ? inside(dir, m.main) : null, hex = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v : undefined);
  if (m.main && !(entry && fs.existsSync(entry))) throw new Error(`The file ${text(m.main)} is missing.`);
  return {
    kind: 'own', entry, name: text(m.name) || path.basename(dir), version: text(m.version, 30), author: text(m.author), about: text(m.about, 300), icon: picture(dir, m.picture), glyph: icon(m.icon, 'puzzle'), watch: [],
    actions: list(m.buttons).slice(0, 100).map((b) => ({
      id: b.id, name: text(b.name) || b.id, about: text(b.about, 200), icon: null, glyph: icon(b.icon, 'puzzle'), listed: true, inspector: null, flips: false, titled: true, states: [],
      form: (Array.isArray(b.settings) ? b.settings : []).filter((f) => /^\w{1,40}$/.test(f?.key) && f.key !== '__proto__' && FIELDS.includes(f.type)).slice(0, 40).map((f) => ({ key: f.key, type: f.type, name: text(f.name) || f.key, hint: text(f.hint, 200), value: ['string', 'number', 'boolean'].includes(typeof f.value) ? f.value : null,
        ...(Number.isFinite(f.min) ? { min: f.min } : {}), ...(Number.isFinite(f.max) ? { max: f.max } : {}), options: (Array.isArray(f.options) ? f.options : []).slice(0, 200).map((o) => (Array.isArray(o) ? [String(o[0]), String(o[1] ?? o[0])] : [String(o), String(o)])) })),
    })),
    pages: list(m.pages).slice(0, 30).map((p) => ({ id: p.id, name: text(p.name, 24) || p.id, icon: icon(p.icon, 'puzzle'), about: text(p.about, 200), file: text(p.file, 200) || `${p.id}.html` })),
    themes: list(m.themes).slice(0, 30).map((t) => {
      const file = t.css ? inside(dir, t.css) : null, c = isObject(t.colors) ? t.colors : {};
      let css = '';
      if (file) { try { css = fs.readFileSync(file, 'utf8').slice(0, 300000); } catch { throw new Error(`The file ${text(t.css)} is missing.`); } }
      return { id: `p-${path.basename(dir).replace(/\.deckPlugin$/i, '').replaceAll('.', '-')}-${t.id}`, name: text(t.name, 40) || t.id, bg: hex(c.background) || '#06080b', active: hex(c.active) || '#38a8ff', sim: hex(c.flight) || hex(c.active) || '#35e08a', light: hex(c.lights) || '#ffb224', fg: hex(c.text), desk: text(t.desk, 20), css };
    }),
  };
}
// Reads a plugin folder. Throws with a reason a person can read.
function readPlugin(dir) {
  const base = path.basename(dir), own = /\.deckPlugin$/i.test(base), id = base.replace(/\.(sdPlugin|deckPlugin)$/i, '');
  if (!(own ? OWN_ID : ID).test(id)) throw new Error('This plugin has a name the deck cannot use.');
  return { id, dir, ...(own ? readOwn(dir) : readElgato(dir)) };
}

/* ---- The host ---- */

class Plugins extends EventEmitter {
  // open: windows for plugins made of web pages. link: opens a web address. version: the deck's.
  constructor({ dir, windows = null, link = () => {}, version = '0', node = process.execPath, language = 'en' }) {
    super();
    Object.assign(this, { root: path.join(dir, 'plugins'), file: path.join(dir, 'plugin-data.json'), logs: path.join(dir, 'plugin-logs'), windows, link, version, node, language });
    this.all = new Map(); this.running = new Map(); this.keys = new Map(); this.faces = new Map(); this.inspectors = new Map(); this.programs = new Set(); this.page = null;
    this.data = { off: [], keys: {}, global: {} };
    try { const d = JSON.parse(fs.readFileSync(this.file, 'utf8')); this.data = { off: Array.isArray(d.off) ? d.off : [], keys: isObject(d.keys) ? d.keys : {}, global: isObject(d.global) ? d.global : {} }; } catch { /* nothing saved yet */ }
    this.scan();
  }

  /* What is installed */
  scan() {
    this.rev = (this.rev || 0) + 1;
    this.all.clear();
    let names = [];
    try { names = fs.readdirSync(this.root); } catch { /* none yet */ }
    for (const name of names.filter((n) => /\.(sdPlugin|deckPlugin)$/i.test(n)).sort()) {
      const dir = path.join(this.root, name), id = name.replace(/\.(sdPlugin|deckPlugin)$/i, '');
      try { if (!this.all.has(id)) this.all.set(id, readPlugin(dir)); } catch (e) { this.all.set(id, { id, dir, broken: e.message, name: id, version: '', author: '', about: '', icon: null, watch: [], actions: [], pages: [], themes: [] }); }
    }
  }
  isOn(id) { return this.all.has(id) && !this.all.get(id).broken && !this.data.off.includes(id); }
  // What the deck and the editor get to see.
  list() {
    return [...this.all.values()].map((p) => {
      const run = this.running.get(p.id);
      return { id: p.id, own: p.kind === 'own', rev: this.rev, name: p.name, version: p.version, author: p.author, about: p.about, icon: p.icon, glyph: p.glyph, on: this.isOn(p.id), state: p.broken ? 'broken' : !this.isOn(p.id) ? 'off' : run?.state || (p.entry ? 'idle' : 'running'), note: p.broken || run?.note || '',
        actions: p.actions.map(({ inspector, ...a }) => ({ ...a, inspector: !!inspector })), pages: p.pages, themes: this.isOn(p.id) ? p.themes : [] };
    });
  }
  changed() { this.emit('list', this.list()); }
  write() {
    clearTimeout(this.saving);
    this.saving = setTimeout(() => this.flush(), 300);
  }
  flush() {
    clearTimeout(this.saving); this.saving = null;
    try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data)); fs.renameSync(`${this.file}.tmp`, this.file); } catch (e) { console.warn('plugins: settings were not saved:', e.message); }
  }

  /* Adding and removing */
  async install(file) {
    if (fs.statSync(file).size > 400e6) throw new Error('This plugin file is too big.');
    const files = await unzip(await fs.promises.readFile(file));
    const tops = [...new Set(files.map((f) => f.name.split(path.sep)[0]))].filter((n) => /\.(sdPlugin|deckPlugin)$/i.test(n));
    let top = tops[0], strip = true;
    if (!top) { // our own kind may be zipped without its folder
      const own = files.find((f) => f.name === 'plugin.json');
      if (!own) throw new Error('There is no plugin in this file.');
      let id; try { id = JSON.parse(own.data.toString('utf8')).id; } catch { throw new Error('plugin.json could not be read.'); }
      top = `${id}.deckPlugin`; strip = false;
    }
    if (!(/\.deckPlugin$/i.test(top) ? OWN_ID : ID).test(top.replace(/\.(sdPlugin|deckPlugin)$/i, ''))) throw new Error('This plugin has a name the deck cannot use.');
    return this.put(top, async (to) => {
      for (const f of files) {
        if (strip && !f.name.startsWith(top + path.sep)) continue;
        const at = path.join(to, strip ? f.name.slice(top.length + 1) : f.name);
        await fs.promises.mkdir(path.dirname(at), { recursive: true });
        await fs.promises.writeFile(at, f.data);
      }
    });
  }
  // Copies a plugin folder, from the example or from Elgato's app.
  copy(from) { return this.put(path.basename(from), (to) => fs.promises.cp(from, to, { recursive: true, filter: (f) => !fs.lstatSync(f).isSymbolicLink() })); }
  async put(name, fill) {
    const id = name.replace(/\.(sdPlugin|deckPlugin)$/i, ''), work = path.join(this.root, `.new-${token().slice(0, 8)}`), fresh = path.join(work, name);
    try {
      await fs.promises.mkdir(fresh, { recursive: true });
      await fill(fresh);
      readPlugin(fresh); // it has to be readable before it replaces anything
      await this.stop(id);
      const old = this.all.get(id)?.dir, to = path.join(this.root, name);
      if (old) await fs.promises.rm(old, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
      await fs.promises.rename(fresh, to);
    } finally { await fs.promises.rm(work, { recursive: true, force: true, maxRetries: 4 }).catch(() => {}); }
    this.data.off = this.data.off.filter((x) => x !== id); this.write();
    this.scan(); this.changed(); this.sync();
    return this.all.get(id)?.name;
  }
  async remove(id) {
    const p = this.all.get(id);
    if (!p) return;
    await this.stop(id);
    await fs.promises.rm(p.dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
    delete this.data.global[id]; this.data.off = this.data.off.filter((x) => x !== id); this.write();
    this.scan(); this.changed(); this.sync();
  }
  async turn(id, on) {
    if (!this.all.has(id)) return;
    this.data.off = this.data.off.filter((x) => x !== id);
    if (!on) { this.data.off.push(id); await this.stop(id); }
    this.write(); this.changed(); this.sync();
  }
  async reload() { await Promise.all([...this.running.keys()].map((id) => this.stop(id))); this.scan(); this.changed(); this.sync(); }

  /* Which buttons there are, and which are on screen */
  setButtons(pages) {
    const next = new Map();
    for (const page of pages) {
      for (const [slot, key] of Object.entries(page.keys)) {
        const add = (a, multi) => {
          if (a?.type === 'plugin' && a.id) next.set(a.id, { id: a.id, from: a.from, plugin: a.plugin, action: a.action, page: page.id, column: slot % page.columns, row: Math.floor(slot / page.columns), multi, title: key.auto ? '' : key.label || '' });
          if (a?.type === 'multi') for (const s of a.steps || []) add(s, true);
        };
        add(key.action, false); add(key.hold, true);
      }
    }
    for (const [id, k] of this.keys) { const n = next.get(id); if (!n || n.plugin !== k.plugin || n.action !== k.action) { this.hide(k); this.faces.delete(id); this.emit('faces', { [id]: null }); } }
    for (const [id, k] of next) {
      const old = this.keys.get(id);
      if (old && old.plugin === k.plugin && old.action === k.action) {
        k.shown = old.shown;
        if (k.shown && (old.column !== k.column || old.row !== k.row)) { this.hide(k); } // it is told about its new place below
        if (k.shown && old.title !== k.title) { this.keys.set(id, k); this.tellTitle(k); }
      } else if (k.from && !this.data.keys[id] && this.data.keys[k.from]) { this.data.keys[id] = structuredClone(this.data.keys[k.from]); this.write(); } // a copy starts with the same settings
    }
    this.keys = next;
    this.sync();
  }
  setPage(page) { this.page = page; this.sync(); }
  // Starts what is needed, stops what is not, and tells plugins which of their buttons can be seen.
  sync() {
    if (this.closed) return;
    const used = new Set([...this.keys.values()].map((k) => k.plugin));
    for (const i of this.inspectors.values()) used.add(i.key.plugin);
    if (this.openPage) used.add(this.openPage.plugin);
    for (const id of used) if (this.isOn(id) && this.all.get(id).entry && !this.running.has(id)) this.start(id);
    for (const [id, r] of this.running) if (!used.has(id) && r.state !== 'error') this.stop(id);
    for (const k of this.keys.values()) {
      const seen = this.ready(k.plugin) && (k.page === this.page || k.busy || [...this.inspectors.values()].some((i) => i.key.id === k.id));
      if (seen && !k.shown) this.appear(k); else if (!seen && k.shown) this.hide(k);
    }
  }
  ready(id) { return this.running.get(id)?.state === 'running'; }
  kept(id) { return this.data.keys[id] ||= { settings: {} }; }
  actionOf(k) { return this.all.get(k.plugin)?.actions.find((a) => a.id === k.action); }
  payload(k, more) {
    const { settings, state = 0 } = this.kept(k.id);
    return { settings, coordinates: { column: k.column, row: k.row }, controller: 'Keypad', state, isInMultiAction: k.multi, resources: {}, ...more };
  }
  event(k, event, payload) { this.send(k.plugin, { event, action: k.action, context: k.id, device: DEVICE, ...(payload ? { payload } : {}) }); }
  appear(k) {
    if (!this.actionOf(k)) return;
    k.shown = true;
    if (this.all.get(k.plugin).kind === 'own') { this.event(k, 'show', this.payload(k)); return; }
    this.event(k, 'willAppear', this.payload(k));
    this.tellTitle(k);
  }
  hide(k) {
    if (!k.shown) return;
    k.shown = false;
    this.event(k, this.all.get(k.plugin)?.kind === 'own' ? 'hide' : 'willDisappear', this.payload(k));
  }
  tellTitle(k) {
    if (this.all.get(k.plugin)?.kind === 'own') return;
    const s = this.actionOf(k)?.states[this.kept(k.id).state || 0];
    this.event(k, 'titleParametersDidChange', this.payload(k, { title: k.title, titleParameters: { fontFamily: '', fontSize: 12, fontStyle: '', fontUnderline: false, showTitle: true, titleAlignment: s?.align || 'bottom', titleColor: s?.ink || '#ffffff' } }));
  }

  /* Pressing */
  async press({ id, plugin, action }, phase = 'tap') {
    const p = this.all.get(plugin), k = this.keys.get(id);
    if (!p) throw new Error('The plugin for this button is not installed.');
    if (!this.isOn(plugin)) throw new Error(p.broken || `${p.name} is turned off in Settings, under Plugins.`);
    if (!k || k.action !== action) throw new Error('This button is not set up yet.');
    if (!this.actionOf(k)) throw new Error(`${p.name} no longer has this button.`);
    if (!p.entry) return;
    if (this.running.get(plugin)?.state === 'error') await this.stop(plugin); // a press is a good reason to try again
    clearTimeout(k.busy); k.busy = setTimeout(() => { k.busy = null; this.sync(); }, 5000); k.busy.unref?.();
    this.sync();
    for (let i = 0; !this.ready(plugin) && i < 100; i++) { if (this.running.get(plugin)?.state === 'error') break; await new Promise((r) => setTimeout(r, 100)); }
    if (!this.ready(plugin)) throw new Error(this.running.get(plugin)?.note || `${p.name} did not start.`);
    this.sync();
    const own = p.kind === 'own', want = own ? {} : k.multi ? { userDesiredState: this.kept(k.id).state || 0 } : {};
    if (own) { this.event(k, phase, this.payload(k)); return; }
    if (phase !== 'up') this.event(k, 'keyDown', this.payload(k, want));
    if (phase === 'tap') await new Promise((r) => setTimeout(r, 50));
    if (phase !== 'down') {
      const kept = this.kept(k.id), before = kept.state || 0, a = this.actionOf(k);
      if (a.flips && !k.multi) { kept.state = before ? 0 : 1; this.write(); this.face(k); }
      this.event(k, 'keyUp', this.payload(k, want));
    }
  }

  /* What a button looks like */
  face(k, change) {
    const f = this.faces.get(k.id) || { images: {}, titles: {} };
    this.faces.set(k.id, f);
    if (change) change(f);
    this.fresh ||= new Set();
    this.fresh.add(k.id);
    this.painting ||= setTimeout(() => {
      this.painting = null;
      const ids = [...this.fresh]; this.fresh.clear();
      this.emit('faces', Object.fromEntries(ids.map((id) => [id, this.faceOf(id)])));
    }, 40);
  }
  faceOf(id) {
    const f = this.faces.get(id), state = this.data.keys[id]?.state || 0;
    if (!f) return state ? { state } : null;
    const { images, titles, flash, ...own } = f;
    return { ...own, state, image: images[state] ?? null, title: titles[state] ?? null, flash: flash || null };
  }
  allFaces() { return Object.fromEntries([...new Set([...this.faces.keys(), ...this.keys.keys()])].map((id) => [id, this.faceOf(id)]).filter(([, f]) => f)); }

  /* Settings of one button */
  settings(id) { return structuredClone(this.kept(id).settings); }
  save(id, settings, tell = true) {
    if (!isObject(settings) || JSON.stringify(settings).length > 2e6) return;
    this.kept(id).settings = settings; this.write();
    const k = this.keys.get(id);
    if (tell && k && this.ready(k.plugin)) this.event(k, this.all.get(k.plugin).kind === 'own' ? 'settings' : 'didReceiveSettings', this.payload(k));
  }

  /* Starting and stopping */
  log(id, line) {
    try {
      fs.mkdirSync(this.logs, { recursive: true });
      const f = path.join(this.logs, `${id}.log`);
      if (fs.existsSync(f) && fs.statSync(f).size > 500000) fs.renameSync(f, `${f}.old`);
      fs.appendFileSync(f, `${new Date().toISOString()} ${String(line).trimEnd().slice(0, 4000)}\n`);
    } catch { /* a log is not worth stopping for */ }
  }
  listen() {
    return this.server ||= new Promise((done, fail) => {
      const wss = new WebSocketServer({ host: '127.0.0.1', port: 0, maxPayload: 32e6 });
      wss.once('listening', () => { this.wss = wss; done(wss.address().port); });
      wss.once('error', (e) => { this.server = null; fail(e); });
      wss.on('connection', (ws) => {
        const late = setTimeout(() => ws.close(), 10000); late.unref?.();
        ws.on('error', () => {});
        ws.once('message', (raw) => { // the first message has to say who it is, with a name only that plugin was given
          clearTimeout(late);
          let m; try { m = JSON.parse(raw); } catch { /* not one of ours */ }
          const run = m?.event === 'registerPlugin' && [...this.running.values()].find((r) => r.uuid === m.uuid), ins = m?.event === 'registerPropertyInspector' && this.inspectors.get(m.uuid);
          if (run) this.joined(run, ws); else if (ins) this.inspecting(ins, ws); else ws.close();
        });
      });
    });
  }
  info(p) {
    return { application: { font: 'Segoe UI', language: this.language, platform: 'windows', platformVersion: os.release(), version: SAYS },
      colors: { buttonPressedBackgroundColor: '#303030FF', buttonPressedBorderColor: '#646464FF', buttonPressedTextColor: '#969696FF', buttonMouseOverBackgroundColor: '#464646FF', disabledColor: '#F7821B59', highlightColor: '#F7821BFF', mouseDownColor: '#CF6304FF' },
      devicePixelRatio: 2, devices: [{ id: DEVICE, name: 'Side Panel Deck', size: { columns: 6, rows: 9 }, type: 0 }], plugin: { uuid: p.id, version: p.version } };
  }
  async start(id) {
    const p = this.all.get(id), run = { id, uuid: token(), state: 'starting', note: '', since: Date.now(), falls: this.falls?.[id] || 0 };
    this.running.set(id, run); this.changed();
    const failed = (note) => { if (this.running.get(id) !== run) return; run.state = 'error'; run.note = note; console.warn(`plugin ${id}: ${note}`); this.changed(); };
    try {
      run.late = setTimeout(() => { if (run.state === 'starting') { failed(`${p.name} started but never answered.`); run.child?.kill(); run.window?.close(); } }, 30000); run.late.unref?.();
      if (p.kind === 'own') return this.watchOver(run, p, spawn(this.node, [path.join(__dirname, 'plugin-runner.js'), p.entry], { cwd: p.dir, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true }), failed);
      const port = await this.listen();
      if (this.running.get(id) !== run) return;
      const info = JSON.stringify(this.info(p));
      if (p.kind === 'page') {
        if (!this.windows) throw new Error('This plugin needs a window.');
        run.window = await this.windows.plugin(p, `connectElgatoStreamDeckSocket(${JSON.stringify(String(port))}, ${JSON.stringify(run.uuid)}, "registerPlugin", ${JSON.stringify(info)})`, (line) => this.log(id, line));
        if (this.running.get(id) !== run) run.window.close();
      } else {
        if (p.kind === 'program' && process.platform !== 'win32') throw new Error('This plugin only runs on Windows.');
        const args = ['-port', String(port), '-pluginUUID', run.uuid, '-registerEvent', 'registerPlugin', '-info', info];
        this.watchOver(run, p, spawn(p.kind === 'node' ? this.node : p.entry, p.kind === 'node' ? [p.entry, ...args] : args, { cwd: p.dir, env: { ...process.env, ...(p.kind === 'node' ? { ELECTRON_RUN_AS_NODE: '1' } : {}) }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }), failed);
      }
    } catch (e) { failed(e.message); }
  }
  watchOver(run, p, child, failed) {
    run.child = child;
    run.gone = new Promise((r) => { child.once('exit', r); child.once('error', r); });
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => this.log(p.id, d));
    child.on('error', (e) => failed(`${p.name} could not start: ${e.message}`));
    if (p.kind === 'own') child.on('message', (m) => this.fromOwn(run, p, m));
    child.on('exit', (code) => {
      clearTimeout(run.late);
      if (this.running.get(p.id) !== run || run.state === 'error') return;
      this.forget(p.id);
      if (Date.now() - run.since > 120000) run.falls = 0; // it had been fine for a while
      if (run.falls >= 2) return failed(`${p.name} keeps closing by itself${code ? ` (code ${code})` : ''}. Its log is in the plugin-logs folder.`);
      (this.falls ||= {})[p.id] = run.falls + 1;
      run.state = 'starting'; run.note = '';
      const again = setTimeout(() => { if (this.running.get(p.id) === run) { this.running.delete(p.id); this.sync(); } }, 1500 * (run.falls + 1)); again.unref?.();
    });
  }
  forget(id) { for (const k of this.keys.values()) if (k.plugin === id) k.shown = false; }
  joined(run, ws) {
    clearTimeout(run.late);
    run.ws?.close();
    run.ws = ws; run.state = 'running'; run.note = '';
    const p = this.all.get(run.id);
    ws.on('message', (raw) => { let m; try { m = JSON.parse(raw); } catch { return; } if (isObject(m) && this.running.get(run.id) === run) this.fromPlugin(run, p, m); });
    ws.on('close', () => { if (run.ws !== ws) return; run.ws = null; this.forget(run.id); if (this.running.get(run.id) === run && run.state === 'running') { run.state = 'starting'; this.changed(); } });
    this.send(run.id, { event: 'deviceDidConnect', device: DEVICE, deviceInfo: (({ id, ...d }) => d)(this.info(p).devices[0]) });
    for (const exe of p.watch) if (this.programs.has(exe.toLowerCase())) this.send(run.id, { event: 'applicationDidLaunch', payload: { application: exe } });
    this.changed(); this.sync();
  }
  async stop(id) {
    const run = this.running.get(id);
    if (!run) return;
    for (const [uuid, i] of this.inspectors) if (i.key.plugin === id) { this.inspectors.delete(uuid); i.window?.close(); }
    for (const k of this.keys.values()) if (k.plugin === id) this.hide(k);
    clearTimeout(run.late);
    this.running.delete(id);
    if (this.falls) delete this.falls[id];
    const ids = [...this.keys.values()].filter((k) => k.plugin === id).map((k) => k.id);
    for (const x of ids) this.faces.delete(x);
    if (ids.length) this.emit('faces', Object.fromEntries(ids.map((x) => [x, this.faceOf(x)])));
    run.ws?.close(); run.window?.close();
    if (run.child && run.child.exitCode === null && run.child.signalCode === null) {
      run.child.kill();
      await Promise.race([run.gone, new Promise((r) => setTimeout(r, 3000))]);
      if (run.child.exitCode === null && run.child.signalCode === null) run.child.kill('SIGKILL');
    }
    this.changed();
  }
  close() {
    this.closed = true;
    if (this.saving) this.flush();
    for (const run of this.running.values()) { run.child?.kill(); run.window?.close(); }
    this.running.clear(); this.inspectors.clear();
    this.wss?.close(); for (const c of this.wss?.clients || []) c.terminate();
  }

  /* Messages */
  send(id, m) {
    const run = this.running.get(id);
    if (run?.ws?.readyState === 1) run.ws.send(JSON.stringify(m));
    else if (run?.child?.connected && this.all.get(id)?.kind === 'own') run.child.send(m, () => {});
  }
  setPrograms(names) {
    const was = this.programs;
    this.programs = names;
    for (const id of this.running.keys()) {
      for (const exe of this.all.get(id)?.watch || []) {
        const x = exe.toLowerCase();
        if (names.has(x) !== was.has(x)) this.send(id, { event: names.has(x) ? 'applicationDidLaunch' : 'applicationDidTerminate', payload: { application: exe } });
      }
    }
  }
  woke() { for (const id of this.running.keys()) this.send(id, { event: 'systemDidWakeUp' }); }
  global(id) { return this.data.global[id] ||= {}; }
  fromPlugin(run, p, m) {
    const k = this.keys.get(m.context), mine = k?.plugin === p.id ? k : null, v = isObject(m.payload) ? m.payload : {}, { id } = m;
    const each = (state) => (Number.isInteger(state) ? [state] : [...Array(Math.max(2, this.actionOf(mine)?.states.length || 0)).keys()]);
    const inspectors = [...this.inspectors.values()].filter((i) => i.key.plugin === p.id);
    switch (m.event) {
      case 'setSettings':
        if (mine) { this.save(mine.id, v, false); for (const i of inspectors) if (i.key.id === mine.id) i.send({ event: 'didReceiveSettings', action: mine.action, context: mine.id, device: DEVICE, payload: this.payload(mine) }); }
        break;
      case 'getSettings': if (mine) this.send(p.id, { event: 'didReceiveSettings', action: mine.action, context: mine.id, device: DEVICE, id, payload: this.payload(mine) }); break;
      case 'setGlobalSettings': this.data.global[p.id] = v; this.write(); for (const i of inspectors) i.send({ event: 'didReceiveGlobalSettings', payload: { settings: v } }); break;
      case 'getGlobalSettings': this.send(p.id, { event: 'didReceiveGlobalSettings', id, payload: { settings: this.global(p.id) } }); break;
      case 'getResources': if (mine) this.send(p.id, { event: 'didReceiveResources', action: mine.action, context: mine.id, device: DEVICE, id, payload: this.payload(mine) }); break;
      case 'setTitle': if (mine && v.target !== 1) this.face(mine, (f) => { for (const s of each(v.state)) f.titles[s] = v.title === undefined || v.title === null ? null : String(v.title).slice(0, 300); }); break;
      case 'setImage': if (mine && v.target !== 1) { const image = asImage(p.dir, v.image); this.face(mine, (f) => { for (const s of each(v.state)) f.images[s] = image; }); } break;
      case 'setState': if (mine && Number.isInteger(v.state) && v.state >= 0 && v.state < 20) { this.kept(mine.id).state = v.state; this.write(); this.face(mine); } break;
      case 'showOk': case 'showAlert': if (mine) this.flash(mine, m.event === 'showOk' ? 'ok' : 'alert'); break;
      case 'openUrl': if (/^https?:\/\//i.test(v.url)) this.link(v.url); break;
      case 'logMessage': this.log(p.id, v.message); break;
      case 'sendToPropertyInspector': for (const i of inspectors) if (!m.context || i.key.id === m.context) i.send({ event: 'sendToPropertyInspector', action: i.key.action, context: i.key.id, payload: m.payload }); break;
      default: // dials and profiles have no place here
    }
  }
  flash(k, kind) { this.face(k, (f) => { f.flash = { kind, at: Date.now() }; }); }

  /* A plugin's own settings window for one button */
  async inspect(id) {
    const k = this.keys.get(id), p = this.all.get(k?.plugin), a = k && this.actionOf(k);
    if (!a?.inspector || !fs.existsSync(a.inspector)) throw new Error('This button has no settings of its own.');
    if (!this.isOn(p.id)) throw new Error(`${p.name} is turned off.`);
    if (!this.windows) throw new Error('Settings open only in the app.');
    for (const i of this.inspectors.values()) if (i.key.id === id) { i.window?.focus(); return; }
    for (const i of this.inspectors.values()) i.window?.close(); // one at a time, like in Elgato's app
    const port = await this.listen(), uuid = token(), ins = { uuid, key: k, send: (m) => { if (ins.ws?.readyState === 1) ins.ws.send(JSON.stringify(m)); } };
    this.inspectors.set(uuid, ins);
    this.sync();
    const about = JSON.stringify({ action: k.action, context: k.id, device: DEVICE, payload: this.payload(k) });
    const args = [String(port), uuid, 'registerPropertyInspector', JSON.stringify(this.info(p)), about].map((x) => JSON.stringify(x)).join(', ');
    ins.window = await this.windows.inspector(p, a, `connectElgatoStreamDeckSocket(${args})`, (line) => this.log(p.id, line), () => {
      if (!this.inspectors.delete(uuid)) return;
      this.event(this.keys.get(id) || k, 'propertyInspectorDidDisappear');
      this.sync();
    });
  }
  inspecting(ins, ws) {
    ins.ws = ws;
    const now = () => this.keys.get(ins.key.id) || ins.key, p = this.all.get(ins.key.plugin);
    this.sync();
    this.event(now(), 'propertyInspectorDidAppear');
    ws.on('message', (raw) => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!isObject(m) || this.inspectors.get(ins.uuid) !== ins) return;
      const k = now(), v = m.payload, { id } = m;
      switch (m.event) {
        case 'setSettings': this.save(k.id, isObject(v) ? v : {}); break;
        case 'getSettings': ins.send({ event: 'didReceiveSettings', action: k.action, context: k.id, device: DEVICE, id, payload: this.payload(k) }); break;
        case 'setGlobalSettings': this.data.global[p.id] = isObject(v) ? v : {}; this.write(); this.send(p.id, { event: 'didReceiveGlobalSettings', payload: { settings: this.global(p.id) } }); break;
        case 'getGlobalSettings': ins.send({ event: 'didReceiveGlobalSettings', id, payload: { settings: this.global(p.id) } }); break;
        case 'getResources': ins.send({ event: 'didReceiveResources', action: k.action, context: k.id, device: DEVICE, id, payload: this.payload(k) }); break;
        case 'sendToPlugin': this.event(k, 'sendToPlugin', v ?? {}); break;
        case 'openUrl': if (/^https?:\/\//i.test(v?.url)) this.link(v.url); break;
        case 'logMessage': this.log(p.id, v?.message); break;
        default:
      }
    });
  }

  /* The deck's own kind. It talks over a private pipe, so there is no server in between. */
  fromOwn(run, p, m) {
    if (!isObject(m) || this.running.get(p.id) !== run) return;
    const k = this.keys.get(m.id), mine = k?.plugin === p.id ? k : null;
    switch (m.do) {
      case 'hello': run.child.send({ event: 'hello', store: this.global(p.id), version: this.version }); break;
      case 'ready': clearTimeout(run.late); run.state = 'running'; run.note = ''; this.changed(); this.sync(); break;
      case 'failed': run.state = 'error'; run.note = text(m.text, 300); console.warn(`plugin ${p.id}: ${run.note}`); run.child.kill(); this.changed(); break;
      case 'face': if (mine && isObject(m.face)) this.face(mine, (f) => {
        const { title, image, icon, on, color, value } = m.face;
        if (title !== undefined) f.titles[0] = title === null ? null : String(title).slice(0, 300);
        if (image !== undefined) f.images[0] = image ? asImage(p.dir, image) : null;
        if (icon !== undefined) f.icon = /^[a-z0-9-]{1,40}$/.test(icon) ? icon : null;
        if (on !== undefined) f.on = on === true;
        if (color !== undefined) f.color = /^#[0-9a-f]{6}$/i.test(color) ? color : null;
        if (value !== undefined) f.value = value === null ? null : String(value).slice(0, 30);
      }); break;
      case 'flash': if (mine) this.flash(mine, m.kind === 'ok' ? 'ok' : 'alert'); break;
      case 'save': if (mine) this.save(mine.id, m.settings, false); break;
      case 'store': if (isObject(m.value) && JSON.stringify(m.value).length < 5e6) { this.data.global[p.id] = m.value; this.write(); } break;
      case 'open': if (/^https?:\/\//i.test(m.url)) this.link(m.url); break;
      case 'notice': this.emit('notice', text(m.text, 200)); break;
      case 'page': this.emit('page', { plugin: p.id, page: String(m.page), data: m.data }); break;
      default:
    }
  }
  // A page of a plugin came on screen, or went.
  showPage(plugin, page) {
    const was = this.openPage;
    if (was?.plugin === plugin && was?.page === page) return;
    if (was) this.send(was.plugin, { event: 'page-hide', page: was.page });
    this.openPage = plugin ? { plugin, page } : null;
    this.sync();
  }
  toPage(plugin, page, data) { if (this.isOn(plugin)) this.send(plugin, { event: 'page', page, data }); }
  // A file for one of a plugin's pages.
  asset(plugin, name) { const p = this.all.get(plugin); return this.isOn(plugin) && p.kind === 'own' ? inside(p.dir, name) : null; }
}

module.exports = { Plugins, readPlugin, asImage, inside, LOCKED };
