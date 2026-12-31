const { EventEmitter } = require('events');

const DOMAINS = ['light', 'switch', 'scene', 'script', 'fan', 'input_boolean', 'media_player', 'cover', 'automation'];
const slim = (s) => ({ name: s.attributes?.friendly_name || s.entity_id, state: s.state, brightness: s.attributes?.brightness ?? null, color: s.attributes?.rgb_color ?? null });
const EXTRAS = /^(sensor|binary_sensor|weather|climate|person|counter|input_number|number|sun|event|calendar|camera|todo)\./; // things a button can show but not switch
const COLOR_MODES = ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'];
const SLOT = 15 * 60000, SLOTS = 48; // sensor history: a value per quarter hour, for 12 hours
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));

// Live connection to Home Assistant. Emits 'status' (text state) and 'entities' (changed entities).
class HomeAssistant extends EventEmitter {
  constructor(WebSocketImpl = globalThis.WebSocket) {
    super();
    this.WebSocket = WebSocketImpl;
    this.entities = {};
    this.mainOf = {}; // WLED segment -> its device's main light
    this.partsOf = {}; // WLED main light -> its segments
    this.groups = {}; // light groups made in this app: light.~id -> { name, members }
    this.raw = {}; // full state of lights, and of the numbers and lists that tune them
    this.tuners = {}; // WLED light -> { palette, speed, intensity } entities
    this.extras = {}; // full state of sensors and weather
    this.wanted = { sensors: [], weather: '' }; // what the deck shows of them
    this.feeds = new Map(); // subscription id -> what to do with its events
    this.forecasts = new Set(); // the feeds that belong to the weather
    this.status = 'off';
    this.pending = new Map();
    this.nextId = 1;
    this.delay = 3000;
  }

  setStatus(status, message = '') {
    this.status = status;
    this.message = message;
    this.emit('status', { status, message });
  }

  configure(url, token) {
    this.disconnect();
    this.url = url; this.token = token;
    if (!url || !token) { this.setStatus('off'); return; }
    this.connect();
  }

  disconnect() {
    clearTimeout(this.retry); clearInterval(this.beat);
    const ws = this.ws; this.ws = null;
    if (ws) ws.close();
    for (const { reject } of this.pending.values()) reject(new Error('Home Assistant is not connected'));
    this.pending.clear(); this.feeds.clear(); this.forecasts.clear(); this.followed = '';
  }

  connect() {
    this.setStatus('connecting');
    let ws;
    try {
      const base = new URL(this.url);
      ws = new this.WebSocket(`${base.protocol === 'https:' ? 'wss' : 'ws'}://${base.host}/api/websocket`);
    } catch { this.setStatus('error', 'That address is not valid. It should look like http://192.168.0.10:8123'); return; }
    this.ws = ws;
    ws.onmessage = (e) => { if (ws === this.ws) this.receive(JSON.parse(e.data)); };
    ws.onclose = () => { if (ws === this.ws) this.lost(); };
    ws.onerror = () => {};
  }

  lost() {
    this.disconnect();
    if (this.status === 'denied') return;
    this.setStatus('error', `Can't reach ${this.url}. Trying again.`);
    this.retry = setTimeout(() => this.connect(), this.delay);
    this.delay = Math.min(this.delay * 2, 60000);
  }

  request(msg, onId) {
    if (!this.ws || this.status === 'denied') return Promise.reject(new Error('Home Assistant is not connected'));
    const id = this.nextId++;
    onId?.(id);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('Home Assistant did not answer')); }, 10000);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.ws.send(JSON.stringify({ id, ...msg }));
    });
  }

  receive(msg) {
    if (msg.type === 'auth_required') this.ws.send(JSON.stringify({ type: 'auth', access_token: this.token }));
    else if (msg.type === 'auth_invalid') this.setStatus('denied', 'Home Assistant rejected the token. Create a new one and paste it in.');
    else if (msg.type === 'auth_ok') this.start().catch(() => this.lost());
    else if (msg.type === 'result' || msg.type === 'pong') {
      const p = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (p) msg.success === false ? p.reject(new Error(msg.error?.message || 'Home Assistant refused')) : p.resolve(msg.result);
    } else if (msg.type === 'event' && this.feeds.has(msg.id)) this.feeds.get(msg.id)(msg.event);
    else if (msg.type === 'event') {
      const { entity_id: id, new_state: state, old_state: old } = msg.event.data;
      if (/^(light|number|select)\./.test(id)) { if (state) this.raw[id] = state; else delete this.raw[id]; this.emit('light', id); }
      if (EXTRAS.test(id)) { if (state) this.extras[id] = state; else delete this.extras[id]; this.extraChanged(id); this.emit('extra', id, state, old); }
      if (!DOMAINS.includes(id.split('.')[0])) return;
      const next = state ? slim(state) : null;
      if (JSON.stringify(next) === JSON.stringify(this.entities[id] ?? null)) return;
      if (next) this.entities[id] = next; else delete this.entities[id];
      const touched = [id, this.mainOf[id], ...(this.partsOf[id] || [])].filter(Boolean);
      for (const [g, { members }] of Object.entries(this.groups)) if (members.some((m) => touched.includes(m))) touched.push(g);
      this.emit('entities', Object.fromEntries(touched.map((e) => [e, this.view(e)])));
    }
  }

  // A WLED light with several segments has a main switch over all of them. Home Assistant reports a
  // segment as on even while the main switch is off, so what is really lit has to be worked out here.
  linkSegments(list) {
    this.mainOf = {}; this.partsOf = {};
    const wled = (list || []).filter((e) => e.pl === 'wled' && e.ei.startsWith('light.') && this.entities[e.ei]);
    for (const main of wled.filter((e) => e.tk === 'main')) {
      const parts = wled.filter((e) => e.di === main.di && e.tk === 'segment' && this.entities[e.ei].state !== 'unavailable').map((e) => e.ei);
      if (parts.length < 2 || this.entities[main.ei].state === 'unavailable') continue;
      this.partsOf[main.ei] = parts;
      for (const p of parts) this.mainOf[p] = main.ei;
    }
  }

  setGroups(groups) {
    const gone = Object.keys(this.groups).filter((id) => !groups.some((g) => g.id === id));
    this.groups = Object.fromEntries(groups.map((g) => [g.id, g]));
    this.emit('entities', Object.fromEntries([...gone.map((id) => [id, null]), ...groups.map((g) => [g.id, this.view(g.id)])]));
    this.emit('light');
  }

  // A group is on while any of its lights is, and shows their average brightness.
  viewGroup({ name, members }) {
    const all = members.map((m) => this.view(m)).filter((e) => e && e.state !== 'unavailable');
    const lit = all.filter((e) => e.state === 'on'), bright = lit.map((e) => e.brightness).filter((b) => b !== null);
    return {
      name, state: !all.length ? 'unavailable' : lit.length ? 'on' : 'off',
      brightness: bright.length ? Math.round(bright.reduce((a, b) => a + b, 0) / bright.length) : null,
      color: lit.find((e) => e.color)?.color ?? null,
    };
  }

  view(id) {
    if (this.groups[id]) return this.viewGroup(this.groups[id]);
    const e = this.entities[id];
    if (!e) return null;
    const off = { ...e, state: 'off', brightness: null };
    if (this.mainOf[id]) return this.entities[this.mainOf[id]]?.state === 'off' ? off : e;
    if (this.partsOf[id] && e.state === 'on') {
      const lit = this.partsOf[id].find((p) => this.entities[p]?.state === 'on');
      return lit ? { ...e, color: this.entities[lit].color } : off;
    }
    return e;
  }

  async start() {
    // Subscribe first so nothing changes unseen between the two requests.
    await this.request({ type: 'subscribe_events', event_type: 'state_changed' });
    const states = await this.request({ type: 'get_states' });
    this.entities = {}; this.raw = {}; this.tuners = {}; this.extras = {};
    for (const s of states) if (EXTRAS.test(s.entity_id)) this.extras[s.entity_id] = s;
    for (const s of states) if (/^(light|number|select)\./.test(s.entity_id)) this.raw[s.entity_id] = s;
    for (const s of states) if (DOMAINS.includes(s.entity_id.split('.')[0])) this.entities[s.entity_id] = slim(s);
    try {
      const list = (await this.request({ type: 'config/entity_registry/list_for_display' }))?.entities || [];
      this.linkSegments(list);
      const wled = list.filter((e) => e.pl === 'wled' && /^(light|number|select)\./.test(e.ei)).map((e) => e.ei);
      if (wled.length) this.linkTuners(await this.request({ type: 'config/entity_registry/get_entries', entity_ids: wled }));
    } catch (e) { console.warn('WLED segments:', e.message); }
    this.delay = 3000;
    this.setStatus('connected');
    this.emit('entities', Object.fromEntries([...Object.keys(this.entities), ...Object.keys(this.groups)].map((id) => [id, this.view(id)])));
    this.watch(this.wanted);
    this.request({ type: 'get_config' }).then((c) => this.emit('place', { lat: c?.latitude, lon: c?.longitude }), () => {});
    this.beat = setInterval(() => this.request({ type: 'ping' }).catch(() => this.lost()), 30000);
  }

  /* ---- Weather and sensors, only the ones the deck shows ---- */

  // Everything a sensor button could show, for the editor.
  sensors() {
    return Object.values(this.extras).filter((s) => !/^(weather|sun|event|calendar|camera|todo)\./.test(s.entity_id))
      .map((s) => ({ id: s.entity_id, name: s.attributes?.friendly_name || s.entity_id, state: s.state, unit: s.attributes?.unit_of_measurement || '' }));
  }
  weathers() { return Object.values(this.extras).filter((s) => s.entity_id.startsWith('weather.')).map((s) => ({ id: s.entity_id, name: s.attributes?.friendly_name || s.entity_id })); }

  watch({ sensors = [], weather = '' }) {
    this.wanted = { sensors, weather };
    if (this.status !== 'connected') return;
    for (const id of sensors) if (!this.past?.[id]) this.loadPast(id);
    for (const id of sensors) this.emit('reading', { [id]: this.reading(id) });
    const id = this.extras[weather] ? weather : Object.keys(this.extras).filter((e) => e.startsWith('weather.')).sort()[0] || '';
    if (this.followed === id) return;
    this.followed = id; this.forecast = {};
    for (const sub of this.forecasts) this.unfollow(sub);
    this.forecasts.clear();
    this.emit('weather', this.weather());
    if (!id) return;
    for (const kind of ['daily', 'hourly']) { // a provider without one of them refuses it, which is fine
      let sub;
      this.request({ type: 'weather/subscribe_forecast', entity_id: id, forecast_type: kind }, (n) => { sub = n; this.forecasts.add(n); this.feeds.set(n, (e) => { this.forecast[kind] = (e.forecast || []).slice(0, 12); this.emit('weather', this.weather()); }); })
        .catch(() => { this.feeds.delete(sub); this.forecasts.delete(sub); });
    }
  }
  // Asks for something that keeps sending news. Gives back its number, for unfollow().
  async follow(msg, hear) {
    let sub;
    try { await this.request(msg, (n) => { sub = n; this.feeds.set(n, hear); }); return sub; } catch (e) { this.feeds.delete(sub); throw e; }
  }
  unfollow(sub) {
    if (this.feeds.delete(sub)) this.request({ type: 'unsubscribe_events', subscription: sub }).catch(() => {});
  }

  /* ---- Cameras, calendars and lists ---- */

  // Entities of the given kinds, by name.
  list(...kinds) {
    return Object.values(this.extras).filter((s) => kinds.includes(s.entity_id.split('.')[0]))
      .map((s) => ({ id: s.entity_id, name: s.attributes?.friendly_name || s.entity_id, state: s.state, kind: s.attributes?.device_class || '', gone: s.state === 'unavailable' })).sort((a, b) => a.name.localeCompare(b.name));
  }
  // One picture. The token goes only to the address the person entered.
  async snapshot(camera) {
    if (this.status !== 'connected') throw new Error('Home Assistant is not connected');
    if (!this.extras[camera]) throw new Error('That camera is gone from Home Assistant');
    const r = await fetch(new URL(`/api/camera_proxy/${camera}`, this.url), { headers: { authorization: `Bearer ${this.token}` }, redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('This camera is not sending pictures right now');
    const data = Buffer.from(await r.arrayBuffer());
    if (!data.length || data.length > 20e6) throw new Error('This camera is not sending pictures right now');
    return data;
  }
  async events(calendar, from, to) {
    const r = await this.request({ type: 'call_service', domain: 'calendar', service: 'get_events', service_data: { start_date_time: from.toISOString(), end_date_time: to.toISOString() }, target: { entity_id: calendar }, return_response: true });
    return r?.response || {};
  }
  extraChanged(id) {
    if (id === this.followed) this.emit('weather', this.weather());
    if (!this.wanted.sensors.includes(id)) return;
    const v = Number(this.extras[id]?.state), past = (this.past ||= {})[id];
    if (past && Number.isFinite(v)) { const last = past.at(-1), at = Date.now(); if (last && at - last[0] < SLOT) last[1] = v; else past.push([at, v]); while (past.length > SLOTS) past.shift(); }
    this.emit('reading', { [id]: this.reading(id) });
  }
  reading(id) {
    const s = this.extras[id];
    if (!s) return null;
    return { name: s.attributes?.friendly_name || id, state: s.state, unit: s.attributes?.unit_of_measurement || '', kind: s.attributes?.device_class || '', past: (this.past?.[id] || []).map((p) => p[1]) };
  }
  // The last 12 hours, thinned out to one value per quarter of an hour.
  async loadPast(id) {
    (this.past ||= {})[id] = [];
    if (!Number.isFinite(Number(this.extras[id]?.state))) return;
    try {
      const start = Date.now() - SLOT * SLOTS;
      const r = await this.request({ type: 'history/history_during_period', start_time: new Date(start).toISOString(), entity_ids: [id], minimal_response: true, no_attributes: true });
      const slots = [];
      for (const e of r?.[id] || []) { const v = Number(e.s), at = (e.lu ?? e.lc) * 1000; if (Number.isFinite(v) && e.s !== '') slots[Math.min(SLOTS - 1, Math.max(0, Math.floor((at - start) / SLOT)))] = v; }
      const out = []; let last = null;
      for (let i = 0; i < SLOTS; i++) { last = slots[i] ?? last; if (last !== null) out.push([start + (i + 1) * SLOT, last]); }
      this.past[id] = out;
      this.emit('reading', { [id]: this.reading(id) });
    } catch (e) { console.warn(`History of ${id}:`, e.message); }
  }
  weather() {
    const s = this.extras[this.followed];
    if (!s) return null;
    const a = s.attributes || {}, slimmed = (f) => ({ at: f.datetime, sky: f.condition, temp: f.temperature ?? null, low: f.templow ?? null, rain: f.precipitation_probability ?? null });
    return { id: this.followed, name: a.friendly_name || '', sky: s.state, temp: a.temperature ?? null, unit: a.temperature_unit || '°', humidity: a.humidity ?? null, wind: a.wind_speed ?? null, windUnit: a.wind_speed_unit || '',
      daily: (this.forecast?.daily || []).map(slimmed), hourly: (this.forecast?.hourly || []).map(slimmed) };
  }

  // WLED keeps palette, speed and intensity in entities of their own. Their unique ids end in the segment
  // number, like the light's: <mac>_1 goes with <mac>_palette_1, <mac>_speed_1 and <mac>_intensity_1.
  linkTuners(entries) {
    const lights = {};
    const known = Object.entries(entries || {}).filter(([, e]) => e?.unique_id);
    for (const [id, e] of known) { const m = /^([^_]+)_(\d+)$/.exec(e.unique_id); if (m && id.startsWith('light.')) lights[`${m[1]}_${m[2]}`] = id; }
    this.tuners = {};
    for (const [id, e] of known) {
      const m = /^([^_]+)_(palette|speed|intensity)_(\d+)$/.exec(e.unique_id), light = m && lights[`${m[1]}_${m[3]}`];
      if (light) (this.tuners[light] ||= {})[m[2]] = id;
    }
  }

  // The lights that really take a color: a group's members, a WLED light's segments, or the light itself.
  leaves(id) {
    return [...new Set((this.groups[id]?.members || [id]).flatMap((m) => this.partsOf[m] || [m]))].filter((l) => this.raw[l] && this.raw[l].state !== 'unavailable');
  }

  // Everything the light card shows. Null once the light is gone.
  card(id) {
    const now = this.view(id);
    if (!now) return null;
    const leaves = this.leaves(id), attr = (l) => this.raw[l].attributes || {}, modes = (l) => attr(l).supported_color_modes || [];
    const lead = leaves.find((l) => this.view(l)?.state === 'on') || leaves[0], a = lead ? attr(lead) : {}, tune = this.tuners[lead] || {};
    const value = (e) => (e && this.raw[e] && !Number.isNaN(Number(this.raw[e].state)) ? Number(this.raw[e].state) : null);
    const main = this.partsOf[id] ? id : this.mainOf[id];
    const fx = [...new Set(leaves.flatMap((l) => attr(l).effect_list || []))].filter((e) => e !== 'RSVD').sort((x, y) => x.localeCompare(y));
    const palettes = tune.palette ? this.raw[tune.palette]?.attributes?.options || [] : [];
    return {
      id, ...now, gone: !leaves.length, group: this.groups[id]?.members || null, whole: main || null, parts: main ? this.partsOf[main] : [],
      colors: leaves.some((l) => modes(l).some((m) => COLOR_MODES.includes(m))), whites: leaves.some((l) => modes(l).some((m) => m === 'color_temp' || COLOR_MODES.includes(m))),
      dims: leaves.some((l) => modes(l).some((m) => m !== 'onoff')),
      rgb: a.rgb_color || null, kelvin: a.color_mode === 'color_temp' ? a.color_temp_kelvin : null,
      effects: fx, effect: a.effect || null, someEffects: fx.length > 0 && leaves.some((l) => !attr(l).effect_list?.length),
      palettes: [...palettes].sort((x, y) => x.localeCompare(y)), palette: tune.palette ? this.raw[tune.palette]?.state : null,
      speed: value(tune.speed), intensity: value(tune.intensity),
    };
  }

  // One change from the light card.
  async adjust(id, { on, brightness, rgb, kelvin, effect, palette, speed, intensity }) {
    if (on !== undefined) return this.call(id, on ? 'turn_on' : 'turn_off');
    if (brightness !== undefined) { const v = clamp(brightness, 0, 100); return v ? this.call(id, 'turn_on', { brightness_pct: v }) : this.call(id, 'turn_off'); }
    if (Array.isArray(rgb) && rgb.length === 3) return this.call(id, 'turn_on', { rgb_color: rgb.map((v) => clamp(v, 0, 255)) });
    if (kelvin !== undefined) return this.call(id, 'turn_on', { color_temp_kelvin: clamp(kelvin, 2000, 6500) });
    if (typeof effect === 'string') return this.call(id, 'turn_on', { effect });
    const tune = (what) => this.leaves(id).map((l) => this.tuners[l]?.[what]).filter(Boolean);
    if (typeof palette === 'string') { const to = tune('palette').filter((e) => this.raw[e]?.attributes?.options?.includes(palette)); if (to.length) return this.send(to, 'select_option', { option: palette }); }
    for (const [what, v] of Object.entries({ speed, intensity })) if (v !== undefined) { const to = tune(what); if (to.length) return this.send(to, 'set_value', { value: clamp(v, 0, 255) }); }
  }

  async call(entity, service, data = {}) {
    if (!entity) throw new Error('This button has no device yet. Tap the gear to pick one in the editor.');
    const group = this.groups[entity];
    if (!group && !this.mainOf[entity] && !this.partsOf[entity]) return this.send(entity, service, data);
    const isOn = (id) => this.view(id)?.state === 'on';
    if (service === 'toggle') service = isOn(entity) ? 'turn_off' : 'turn_on';
    let members = group ? group.members.filter((m) => this.entities[m]) : [entity];
    if (group && !members.length) throw new Error(`None of the lights in ${group.name} can be found in Home Assistant`);
    if (group && data.brightness_pct !== undefined && isOn(entity)) members = members.filter(isOn); // dimming a group leaves its dark lights dark
    const plain = [], wled = new Map();
    for (const id of members) {
      const main = this.partsOf[id] ? id : this.mainOf[id];
      if (main) wled.set(main, [...new Set([...(wled.get(main) || []), ...(this.partsOf[id] || [id])])]);
      else if (!data.effect || this.raw[id]?.attributes?.effect_list?.includes(data.effect)) plain.push(id);
    }
    const jobs = [...wled].map(([main, parts]) => this.callWled(main, parts, service, data));
    if (plain.length) jobs.push(this.send(plain, service, data));
    const failed = (await Promise.allSettled(jobs)).find((r) => r.status === 'rejected'); // one lost light must not stop the others
    if (failed) throw failed.reason;
  }

  // Switches some or all segments of one WLED light.
  async callWled(main, parts, service, data) {
    const one = (list) => (list.length === 1 ? list[0] : list), isOn = (id) => this.view(id)?.state === 'on';
    const whole = parts.length === this.partsOf[main].length, dark = this.entities[main].state === 'off';
    if (service === 'turn_off') return this.send(whole ? main : one(parts), 'turn_off');
    if (!whole) {
      // Only the chosen segments come on, whatever was on before the light went dark.
      if (dark) await this.send(this.partsOf[main].filter((p) => !parts.includes(p)), 'turn_off');
      await this.send(one(parts), 'turn_on', data);
      return dark ? this.send(main, 'turn_on') : undefined;
    }
    const { brightness_pct: level, ...rest } = data, lit = parts.filter(isOn).length;
    if (Object.keys(rest).length || !lit || (level === undefined && lit < parts.length)) await this.send(parts, 'turn_on', rest);
    if (dark || level !== undefined) return this.send(main, 'turn_on', level === undefined ? {} : { brightness_pct: level });
  }

  send(entity, service, data = {}) {
    const [domain] = [entity].flat()[0].split('.');
    let target = domain;
    if (domain === 'scene' || domain === 'script') service = 'turn_on';
    else if (['toggle', 'turn_on', 'turn_off'].includes(service) && !Object.keys(data).length) target = 'homeassistant';
    return this.request({ type: 'call_service', domain: target, service, service_data: data, target: { entity_id: entity } });
  }
}
module.exports = { HomeAssistant };
