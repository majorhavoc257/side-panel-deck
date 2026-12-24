// Makes the room follow the flight: daylight by the sim's sun, amber in the cruise, a flash at touchdown.
// Every light goes back to how it was afterwards. A light someone switches or changes during the flight is left to them.
const SKY = [ // sun height, color, share of the chosen brightness
  [-12, [84, 70, 190], 0.16], [-5, [190, 80, 150], 0.28], [0, [255, 112, 58], 0.5], [8, [255, 190, 120], 0.8], [25, [255, 236, 214], 1],
];
const AMBER = [255, 148, 40], WHITE = [255, 250, 242];
const EXACT = { color_temp: 'color_temp_kelvin', xy: 'xy_color', hs: 'hs_color', rgb: 'rgb_color', rgbw: 'rgbw_color', rgbww: 'rgbww_color' };
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function look({ sun, phase }) {
  const i = SKY.findIndex(([h]) => sun < h);
  let color, level;
  if (i <= 0) [, color, level] = SKY[i < 0 ? SKY.length - 1 : 0];
  else { const [h0, c0, l0] = SKY[i - 1], [h1, c1, l1] = SKY[i], t = (sun - h0) / (h1 - h0); color = mix(c0, c1, t); level = l0 + (l1 - l0) * t; }
  if (phase === 'cruise') { color = mix(color, AMBER, 0.85); level = 0.2 + level * 0.4; }
  return { color, level };
}

class Mood {
  constructor(ha, { now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) { Object.assign(this, { ha, now, wait, set: { on: false, lights: [], level: 80, flash: true } }); this.clear(); }
  clear() { this.before = null; this.free = new Set(); this.shown = null; this.sentAt = 0; this.startedAt = 0; this.busy = false; }
  get running() { return !!this.before; }

  // Puts new settings in place. Taking lights out, or turning it off, gives the room back first.
  configure(set) {
    const changed = JSON.stringify(set.lights) !== JSON.stringify(this.set.lights);
    if (this.running && !this.trying && (!set.on || changed)) this.stop();
    this.set = set;
  }

  // Single lights: groups are taken apart, and a WLED light stands for all of its segments.
  lights(ids = this.set.lights) {
    const out = new Set(), { ha } = this;
    const add = (id, depth = 0) => {
      const inside = ha.groups[id]?.members || (depth < 3 && !ha.partsOf[id] ? [ha.raw[id]?.attributes?.entity_id || []].flat() : []);
      if (inside.length) for (const m of inside) add(m, depth + 1); else out.add(ha.mainOf[id] || id);
    };
    for (const id of ids) add(id);
    return [...out].filter((id) => ha.view(id) && ha.view(id).state !== 'unavailable');
  }
  // Someone used one of the lights themselves.
  touched(id) { if (this.running) for (const l of this.lights([id])) this.free.add(l); }

  start() {
    const copy = (id) => { const s = this.ha.raw[id]; return s && { id, state: s.state, attributes: { ...s.attributes } }; };
    this.clear();
    this.before = this.lights().map((id) => ({ ...copy(id), id, parts: (this.ha.partsOf[id] || []).map(copy).filter(Boolean) }));
    this.startedAt = this.now();
  }
  async stop() {
    const { before, free } = this;
    this.clear();
    if (before) await Promise.allSettled(before.filter((s) => !free.has(s.id)).map((s) => this.putBack(s)));
  }
  async putBack({ id, state, attributes: a = {}, parts }) {
    const { ha } = this;
    const again = (x) => { const how = EXACT[x.color_mode]; return { ...(x.effect && x.effect !== 'off' ? { effect: x.effect } : {}), ...(how && x[how] ? { [how]: x[how] } : x.rgb_color ? { rgb_color: x.rgb_color } : {}), ...(x.brightness ? { brightness: x.brightness } : {}), transition: 2 }; };
    if (parts.length) {
      for (const p of parts) await ha.send(p.id, p.state === 'on' ? 'turn_on' : 'turn_off', p.state === 'on' ? again(p.attributes) : {});
      return ha.send(id, state === 'on' ? 'turn_on' : 'turn_off', state === 'on' && a.brightness ? { brightness: a.brightness } : {});
    }
    return ha.send(id, state === 'on' ? 'turn_on' : 'turn_off', state === 'on' ? again(a) : {});
  }

  async show({ color, level }, transition) {
    const settled = this.now() - this.startedAt > 12000, first = !this.shown;
    this.shown = { color, level }; this.sentAt = this.now();
    const pct = Math.max(2, Math.round(level * this.set.level));
    await Promise.allSettled(this.lights().filter((id) => !this.free.has(id)).map(async (id) => {
      if (settled && this.ha.view(id)?.state !== 'on') { this.free.add(id); return; } // switched off by someone, so it stays off
      if (first && this.ha.raw[id]?.attributes?.effect_list?.includes('Solid')) await this.ha.call(id, 'turn_on', { effect: 'Solid' });
      await this.ha.call(id, 'turn_on', { rgb_color: color, brightness_pct: pct, transition });
    }));
  }

  async update(flight) {
    if (this.trying) return;
    if (!flight.here) { if (this.running) await this.stop(); return; }
    if (!this.set.on || !this.set.lights.length || this.ha.status !== 'connected' || this.busy) return;
    if (!this.running) this.start();
    const next = look(flight), was = this.shown, since = this.now() - this.sentAt;
    if (was && (since < 6000 || (Math.abs(next.level - was.level) < 0.04 && next.color.every((v, i) => Math.abs(v - was.color[i]) < 14)))) return;
    this.busy = true;
    try { await this.show(next, was ? 5 : 2); } finally { this.busy = false; }
  }
  // Three slow pulses. Well under three flashes a second, so it is safe for people who are sensitive to flashing.
  async landed() {
    if (!this.running || !this.set.flash || this.flashing) return;
    this.flashing = this.busy = true;
    const back = this.shown || { color: WHITE, level: 0.8 };
    try { for (let i = 0; i < 3 && this.running; i++) { await this.show({ color: WHITE, level: 1 }, 0.3); await this.wait(700); await this.show({ color: AMBER, level: 0.15 }, 0.3); await this.wait(600); } if (this.running) await this.show(back, 2); } finally { this.flashing = this.busy = false; }
  }
  // A short flight for the Settings page.
  async demo(set) {
    if (this.running) throw new Error('The lights are already following a flight.');
    if (this.ha.status !== 'connected') throw new Error('Home Assistant is not connected.');
    const keep = this.set;
    this.set = { ...set, on: true };
    if (!this.lights().length) { this.set = keep; throw new Error('Pick at least one light first.'); }
    this.trying = true;
    try {
      this.start();
      for (const [flight, ms] of [[{ sun: 30 }, 3500], [{ sun: 1 }, 3500], [{ sun: -12 }, 3500], [{ sun: -12, phase: 'cruise' }, 3500]]) { await this.show(look(flight), 1.5); await this.wait(ms); }
      this.set.flash = true; await this.landed();
    } finally { await this.stop(); this.trying = false; this.set = keep; }
  }
}
module.exports = { Mood, look };
