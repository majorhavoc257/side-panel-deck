// What it is like outside right now. Home Assistant's own weather is often an hourly forecast, so this looks at the
// rain radar (RainViewer) and at a forecast for every quarter of an hour (Open-Meteo). Both are free and need no key.
// The radar only hears which map tile is wanted, an area about 300 km wide. The forecast gets the place to a tenth of a degree.
const { EventEmitter } = require('events');

const EVERY = 5 * 60000, OLD = 35 * 60000, ZOOM = 7, SIZE = 256;
// RainViewer's one color scale, by how strong the echo is (dBZ).
const SCALE = [[10, 206, 192, 135], [15, 136, 221, 238], [20, 0, 163, 224], [25, 0, 119, 170], [30, 0, 85, 136], [35, 255, 238, 0], [40, 255, 170, 0], [45, 255, 68, 0], [50, 193, 0, 0], [57, 255, 170, 255], [65, 255, 255, 255]];

function strength(r, g, b, a) {
  if (a < 60) return 0;
  let best = 0, near = Infinity;
  for (const [dbz, x, y, z] of SCALE) { const d = (r - x) ** 2 + (g - y) ** 2 + (b - z) ** 2; if (d < near) { near = d; best = dbz; } }
  return best;
}
// The tile a place is on, and where on that tile.
function spot(lat, lon) {
  const n = 2 ** ZOOM, s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180), x = ((lon + 180) / 360) * n, y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
  const tx = Math.min(n - 1, Math.floor(x)), ty = Math.min(n - 1, Math.floor(y));
  return { tx, ty, px: Math.min(SIZE - 1, Math.floor((x - tx) * SIZE)), py: Math.min(SIZE - 1, Math.floor((y - ty) * SIZE)) };
}
// `here`: the strongest echo within a pixel (about a kilometer); `near`: within a few; `working`: the radar sees rain somewhere on this tile.
function look({ width, height, data }, { px, py }) {
  const max = (r) => { let m = 0; for (let y = Math.max(0, py - r); y <= Math.min(height - 1, py + r); y++) for (let x = Math.max(0, px - r); x <= Math.min(width - 1, px + r); x++) { const i = (y * width + x) * 4; m = Math.max(m, strength(data[i], data[i + 1], data[i + 2], data[i + 3])); } return m; };
  let working = false;
  for (let i = 3; i < data.length && !working; i += 4) working = data[i] >= 60;
  return { here: max(1), near: max(4), working };
}
// Puts both together in Home Assistant's words.
function judge(now, radar) {
  if (!now && !radar) return '';
  const code = now?.code ?? null, cold = code !== null && ((code >= 71 && code <= 77) || code === 85 || code === 86 || now.temp <= 0.5), wetCode = code !== null && code >= 51;
  const falling = (hard) => (code >= 95 ? 'lightning-rainy' : cold ? 'snowy' : hard ? 'pouring' : 'rainy');
  if (radar && (radar.here >= 15 || (radar.here >= 10 && wetCode))) return falling(radar.here >= 40);
  if (!now) return ''; // the radar only knows about rain
  if (wetCode) {
    const drizzle = code <= 57; // often too fine for the radar
    if (radar?.working && !radar.near && !drizzle && !cold) return 'cloudy';
    return falling(code === 65 || code === 82);
  }
  if (code >= 45) return 'fog';
  if (now.wind >= 45) return code >= 2 ? 'windy-variant' : 'windy';
  return code >= 3 ? 'cloudy' : code === 2 ? 'partlycloudy' : now.day ? 'sunny' : 'clear-night';
}

class WindowWeather extends EventEmitter {
  constructor({ decode, fetchImpl = (...a) => fetch(...a), now = Date.now } = {}) { super(); Object.assign(this, { decode, fetch: fetchImpl, now }); this.place = null; this.on_ = false; this.timer = null; this.forget(); }
  forget() { this.sky = ''; this.at = 0; this.radar = null; this.forecast = null; this.problem = ''; }
  // The place comes from Home Assistant and stays in memory.
  configure(on, place) {
    const good = place && Number.isFinite(place.lat) && Number.isFinite(place.lon) && Math.abs(place.lat) <= 90 && Math.abs(place.lon) <= 180 && (place.lat || place.lon) ? { lat: place.lat, lon: place.lon } : null;
    const same = this.on_ === on && this.place?.lat === good?.lat && this.place?.lon === good?.lon;
    if (same) return;
    this.on_ = on; this.place = good; this.forget(); clearInterval(this.timer); this.timer = null; this.emit('change');
    if (on && good) { this.timer = setInterval(() => this.check(), EVERY); this.timer.unref?.(); this.check(); }
  }
  async ask(url) {
    const r = await this.fetch(url, { headers: { 'User-Agent': 'side-panel-deck' }, redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`error ${r.status}`);
    return r;
  }
  async seeRadar({ lat, lon }) {
    const maps = await (await this.ask('https://api.rainviewer.com/public/weather-maps.json')).json(), last = maps?.radar?.past?.at(-1), host = new URL(maps.host);
    if (host.protocol !== 'https:' || !/(^|\.)rainviewer\.com$/.test(host.hostname) || !/^\/v2\/radar\/[\w-]+$/.test(last?.path)) throw new Error('an answer it did not understand');
    const at = last.time * 1000; if (this.now() - at > OLD) throw new Error('an old picture');
    if (this.radar?.at === at && this.radar.path === last.path) return this.radar;
    const s = spot(lat, lon), png = Buffer.from(await (await this.ask(`${host.origin}${last.path}/${SIZE}/${ZOOM}/${s.tx}/${s.ty}/2/0_0.png`)).arrayBuffer());
    const picture = png.length < 2e6 ? this.decode(png) : null;
    if (picture?.width !== SIZE || picture.height !== SIZE) throw new Error('a picture it could not read');
    return { ...look(picture, s), at, path: last.path };
  }
  async seeForecast({ lat, lon }) {
    const c = (await (await this.ask(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}&current=weather_code,temperature_2m,wind_speed_10m,is_day&timeformat=unixtime`)).json())?.current;
    if (!Number.isInteger(c?.weather_code)) throw new Error('an answer it did not understand');
    return { code: c.weather_code, temp: Number(c.temperature_2m ?? 10), wind: Number(c.wind_speed_10m) || 0, day: c.is_day !== 0, at: this.now() };
  }
  async check() {
    const place = this.place; if (!place) return;
    const [radar, forecast] = await Promise.allSettled([this.seeRadar(place), this.seeForecast(place)]);
    if (place !== this.place || !this.on_) return;
    if (radar.status === 'fulfilled') this.radar = radar.value; if (forecast.status === 'fulfilled') this.forecast = forecast.value;
    const wrong = [[radar, 'The rain radar'], [forecast, 'Open-Meteo']].filter(([r]) => r.status === 'rejected').map(([r, who]) => `${who} gave ${/^(error|an? )/.test(r.reason?.message) ? r.reason.message : 'no answer'}.`).join(' ');
    if (wrong && wrong !== this.problem) this.emit('problem', wrong);
    this.problem = wrong;
    const fresh = (x) => (x && this.now() - x.at <= OLD ? x : null);
    this.sky = judge(fresh(this.forecast), fresh(this.radar)); this.at = this.now();
    this.emit('change');
  }
  // Home Assistant's weather with the sky as it is now. Without news it stays as it was.
  sharpen(w) { return w && this.sky && this.now() - this.at <= OLD ? { ...w, sky: this.sky, seen: this.radar && this.now() - this.radar.at <= OLD ? this.radar.at : 0 } : w; }
  report() { return { on: this.on_, place: !!this.place, sky: this.sky, checked: this.at ? new Date(this.at).toISOString() : null, radar: this.radar && { here: this.radar.here, near: this.radar.near, at: new Date(this.radar.at).toISOString() }, forecast: this.forecast && { code: this.forecast.code }, problem: this.problem }; }
}
module.exports = { WindowWeather, judge, spot, strength, look };
