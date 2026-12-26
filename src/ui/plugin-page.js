// Loaded by a plugin's page as <script src="deck.js"></script>. Gives it `deck`: send, on and theme.
(() => {
  const ears = { message: [], theme: [] };
  const paint = (theme) => { deck.theme = theme; for (const [k, v] of Object.entries(theme)) document.documentElement.style.setProperty(`--${k}`, v); };
  window.deck = {
    theme: {},
    send: (data) => parent.postMessage({ plugin: 'send', data }, '*'),
    on: (what, fn) => { ears[what]?.push(fn); if (what === 'theme' && deck.theme.background) fn(deck.theme); },
  };
  addEventListener('message', (e) => {
    if (e.source !== parent) return;
    if (e.data?.theme) { paint(e.data.theme); for (const f of ears.theme) f(deck.theme); }
    if ('message' in (e.data || {})) for (const f of ears.message) f(e.data.message);
  });
  let last = 0;
  addEventListener('pointerdown', () => { if (Date.now() - last > 1000) { last = Date.now(); parent.postMessage({ plugin: 'touch' }, '*'); } }, true);
  addEventListener('contextmenu', (e) => e.preventDefault());
  parent.postMessage({ plugin: 'hello' }, '*');
})();
