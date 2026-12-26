// Runs inside a plugin of the deck's own kind and gives it the `deck` object that docs/PLUGINS.md describes.
const path = require('path');
const { pathToFileURL } = require('url');

const file = path.resolve(process.argv[2]);
const say = (what, more) => { if (process.connected) process.send({ do: what, ...more }); };
const kinds = new Map(), shown = new Map(), pages = new Map();
let store = {};

class Button {
  constructor(id, kind, settings) { this.id = id; this.kind = kind; this.settings = settings; this.data = {}; }
  // title, image, icon, on, color, value: only what is given changes.
  set(face) { say('face', { id: this.id, face }); return this; }
  ok() { say('flash', { id: this.id, kind: 'ok' }); }
  alert() { say('flash', { id: this.id, kind: 'alert' }); }
  save(change) { Object.assign(this.settings, change); say('save', { id: this.id, settings: this.settings }); }
}
const deck = {
  version: '',
  button(kind, does) { kinds.set(kind, does); },
  // Every button of this kind that is on screen now.
  buttons: (kind) => [...shown.values()].filter((b) => !kind || b.kind === kind),
  page(name, hear) { pages.set(name, hear); return { send: (data) => say('page', { page: name, data }) }; },
  get store() { return store; },
  save(change) { Object.assign(store, change); say('store', { value: store }); },
  open: (url) => say('open', { url }),
  notice: (text) => say('notice', { text }),
};
const run = async (what, b) => {
  const does = kinds.get(b.kind);
  try { await does?.[what]?.(b); } catch (e) { console.error(`${b.kind} ${what}:`, e); if (what !== 'show' && what !== 'hide') b.alert(); }
};
process.on('message', async (m) => {
  if (m.event === 'hello') { store = m.store; deck.version = m.version; return begin(); }
  if (m.event === 'page') { try { await pages.get(m.page)?.(m.data); } catch (e) { console.error(`page ${m.page}:`, e); } return; }
  if (!m.context) return;
  let b = shown.get(m.context);
  if (!b) shown.set(m.context, b = new Button(m.context, m.action, m.payload.settings));
  if (m.event === 'show' || m.event === 'settings') b.settings = m.payload.settings; // a press must not undo a save that is still on its way
  if (m.event === 'hide') shown.delete(m.context);
  await run(m.event, b); // show, hide, tap, down, up or settings
});
process.on('disconnect', () => process.exit());
process.on('unhandledRejection', (e) => console.error(e));

async function begin() {
  try {
    const mod = await import(pathToFileURL(file));
    const main = [mod.default, mod.default?.default, mod].find((x) => typeof x === 'function');
    if (!main) throw new Error('its main file has to export a function');
    await main(deck);
    say('ready');
  } catch (e) { console.error(e); say('failed', { text: `It could not start: ${e.message}` }); }
}
say('hello');
