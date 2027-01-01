// The weather screensaver over one of the PC's normal screens. weather-saver.js draws it, the same as on the deck.
let config, status;
const saverEl = document.querySelector('#saver');
const motion = () => config.motion;
// weather-saver.js asks for this when the picture is lost.
function paintSaver() { if (saverGlass.broken) api.wall('broken'); else saverGlass.paint(); }
function everySecond() { paintSaver(); setTimeout(everySecond, 1004 - (Date.now() % 1000)); }

api.onStatus((patch) => { if (status) { applyStatus(status, patch); if ('weather' in patch || 'media' in patch) paintSaver(); } });
api.onConfig((c) => { if (config) { config = c; paintSaver(); } });
for (const type of ['pointerdown', 'keydown', 'wheel']) addEventListener(type, (e) => { e.preventDefault(); api.wall('wake'); }, { passive: false });
api.load().then((first) => {
  ({ config, status } = first);
  saverGlass.start(saverEl.querySelector('canvas'), first.wallSky);
  if (!saverGlass.broken) requestAnimationFrame(() => api.wall('ready'));
  everySecond(); saverGlass.report(); setInterval(() => api.wall(saverGlass.report()), 5000);
});
