// The deck calls this once, when a button or page of this plugin is needed.
module.exports = (deck) => {
  const draw = (b) => { const n = b.settings.count || 0; b.set({ value: n, on: n >= 10, color: b.settings.color || '#3ddc84' }); };
  deck.button('counter', {
    show: draw,      // it came on screen
    settings: draw,  // its settings changed in the editor
    down(b) { b.data.since = Date.now(); }, // only sent when the button passes on the whole press
    up(b) { b.save({ count: Date.now() - b.data.since > 600 ? 0 : (b.settings.count || 0) + (b.settings.step ?? 1) }); draw(b); },
    tap(b) { b.save({ count: (b.settings.count || 0) + (b.settings.step ?? 1) }); draw(b); },
  });

  deck.button('dice', {
    async tap(b) {
      const roll = () => 1 + Math.floor(Math.random() * Number(b.settings.sides || 6));
      for (let i = 0; i < 8; i++) { b.set({ value: roll() }); await new Promise((r) => setTimeout(r, 70)); }
    },
  });

  // The page sends what was tapped. The scores are kept here, so they are still there tomorrow.
  const page = deck.page('scores', (m) => {
    const scores = deck.store.scores || [0, 0];
    if (m.add !== undefined) scores[m.add]++;
    if (m.reset) scores.fill(0);
    deck.save({ scores });
    page.send({ scores });
  });
};
