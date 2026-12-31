const { EventEmitter } = require('events');

// Follows a flight and decides what the cabin crew and the copilot say, and when.
// Emits 'say' { id, who, text, chime, urgent }, 'music' true or false, and 'state' when the page has something new to show.
const WATCH = 8020, QUICK = 8021; // SimConnect ids, clear of flight.js and landings.js
const SLOW = [
  ['eng1', 'GENERAL ENG COMBUSTION:1', 'Bool'], ['eng2', 'GENERAL ENG COMBUSTION:2', 'Bool'], ['belts', 'CABIN SEATBELTS ALERT SWITCH', 'Bool'], ['beacon', 'LIGHT BEACON', 'Bool'],
  ['strobe', 'LIGHT STROBE', 'Bool'], ['local', 'LOCAL TIME', 'seconds'], ['temp', 'AMBIENT TEMPERATURE', 'celsius'], ['gear', 'GEAR HANDLE POSITION', 'Bool'], ['flaps', 'FLAPS HANDLE INDEX', 'number'], ['msl', 'INDICATED ALTITUDE', 'feet'],
];
const FAST = [['ground', 'SIM ON GROUND', 'Bool'], ['ias', 'AIRSPEED INDICATED', 'knots'], ['vs', 'VERTICAL SPEED', 'feet/minute'], ['agl', 'PLANE ALT ABOVE GROUND', 'feet']];
const STEPS = [
  ['welcome', 'Welcome on board'], ['doors', 'Doors closed'], ['safety', 'Safety briefing'], ['takeoff', 'Seats for takeoff'], ['climb', 'Passing 10,000 ft'], ['cruise', 'Cruise and service'],
  ['descent', 'Starting down'], ['prepare', 'Prepare for landing'], ['landing', 'Seats for landing'], ['landed', 'Welcome to the destination'], ['goodbye', 'Goodbye'],
];
const ORDER = STEPS.map(([id]) => id);
const EXTRA = [['belts-on', 'Seat belts on'], ['belts-off', 'Seat belts off'], ['bumpy', 'Turbulence']];
const MUSIC = 15 * 60e3, FAREWELL = 6 * 60e3;

/* ---- Words ---- */

const SHORT = { INTL: 'International', INT: 'International', RGNL: 'Regional', MUNI: 'Municipal', FLD: 'Field', CO: 'County', ST: 'Saint', MT: 'Mount' };
const place = (p) => {
  if (!p) return '';
  const words = String(p.name || '').split(/[\s/]+/).filter(Boolean).map((w) => SHORT[w.toUpperCase()] || (w === w.toUpperCase() && w.length > 1 ? w[0] + w.slice(1).toLowerCase() : w));
  return words.join(' ');
};
const spoken = (min) => {
  const m = Math.max(5, Math.round(min / 5) * 5), h = Math.floor(m / 60), r = m % 60;
  return [h && `${h} hour${h > 1 ? 's' : ''}`, r && `${r} minutes`].filter(Boolean).join(' and ');
};
const clock = (sec) => { const m = Math.floor((((sec % 86400) + 86400) % 86400) / 60), h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const warmth = (c, icao) => (/^[KP]/.test(icao || '') ? `${Math.round(c * 1.8 + 32)} degrees Fahrenheit` : `${Math.round(c)} degrees Celsius`);

// What the cabin crew says. s holds the readings, route the plan, or null.
function script(id, s = {}, route = null, turn = 0) {
  const to = place(route?.points.at(-1)), icao = route?.points.at(-1)?.id, left = s.eta ? s.eta / 60 : 0, one = (...list) => list[turn % list.length];
  switch (id) {
    case 'welcome': return one(
      `Good ${s.local < 43200 ? 'morning' : s.local < 64800 ? 'afternoon' : 'evening'}, ladies and gentlemen, and welcome on board${to ? ` our flight to ${to}` : ''}. Please place your larger bags in the overhead bins and smaller items under the seat in front of you. We will be on our way shortly.`,
      `Hello everyone, and welcome aboard${to ? ` this flight to ${to}` : ''}. As you find your seat, please step out of the aisle so others can pass. If you need any help, just ask one of our crew.`);
    case 'doors': return 'Ladies and gentlemen, boarding is complete. Cabin crew, arm doors and cross check, please.';
    case 'safety': return 'Ladies and gentlemen, your attention please for a short safety briefing. Fasten your seat belt low and tight across your hips. If the cabin loses pressure, oxygen masks will drop from above. Pull one toward you, place it over your nose and mouth, and put on your own mask before helping others. Your life vest is under your seat. Inflate it only once you are outside. Please take a moment to find your nearest exit, which may be behind you. Thank you for listening, and enjoy the flight.';
    case 'takeoff': return 'Cabin crew, please be seated for takeoff.';
    case 'climb': return 'Ladies and gentlemen, you may now use larger electronic devices. Please keep your seat belt fastened while you are seated, even when the sign is off.';
    case 'cruise': return `Ladies and gentlemen, we have reached our cruising altitude.${left > 12 ? ` We expect to land${to ? ` in ${to}` : ''} in about ${spoken(left)}.` : ''} ${one('We will be coming through the cabin shortly with drinks and snacks.', 'Our crew will be with you in a few minutes with something to eat and drink.')} Until then, sit back and relax.`;
    case 'descent': return `Ladies and gentlemen, we have started our descent${to ? ` into ${to}` : ''}.${left > 7 ? ` We should be on the ground in about ${spoken(left)}.` : ''} Please return to your seat, and make sure your belt is fastened.`;
    case 'prepare': return 'Cabin crew, please prepare the cabin for landing. Ladies and gentlemen, please put your seat back upright, stow your tray table and open your window shade.';
    case 'landing': return 'Cabin crew, please be seated for landing.';
    case 'landed': return `Ladies and gentlemen, welcome${to ? ` to ${to}` : ' to our destination'}. The local time is ${clock(s.local || 0)}${Number.isFinite(s.temp) ? `, and it is ${warmth(s.temp, icao)} outside` : ''}. ${s.fpm > 400 ? 'Yes, we felt that one too. ' : s.fpm && s.fpm < 120 ? 'If you did not notice the landing, neither did we. ' : ''}Please stay in your seat with your belt fastened until the sign has been turned off.`;
    case 'goodbye': return `Cabin crew, disarm doors and cross check. Ladies and gentlemen, thank you for flying with us today. Please take care when opening the overhead bins. ${one('We hope to see you again soon.', 'Have a wonderful day.')}`;
    case 'belts-on': return 'Ladies and gentlemen, the captain has turned on the seat belt sign. Please return to your seat and fasten your belt.';
    case 'belts-off': return 'Ladies and gentlemen, the captain has turned off the seat belt sign. You are free to move around the cabin. While seated, please keep your belt fastened.';
    case 'bumpy': return 'Ladies and gentlemen, we expect some bumps ahead. Please return to your seat and fasten your seat belt. We are pausing our service until it is smoother.';
    default: return '';
  }
}
const CHIMES = { welcome: 'single', takeoff: 'double', climb: 'single', prepare: 'double', landing: 'double', cruise: 'single', descent: 'single', landed: 'single', 'belts-on': 'single', 'belts-off': 'single', bumpy: 'single' };

const NUMBER = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 10: 'ten', 15: 'fifteen', 25: 'twenty five', 30: 'thirty', 40: 'forty' };
const CALLS = {
  80: '80 knots.', 100: '100 knots.', v1: 'V 1.', rotate: 'Rotate.', climb: 'Positive climb.', 'gear-up': 'Gear up.', 'gear-down': 'Gear down.', 60: '60 knots.', ten: 'Passing 10,000.',
  ...Object.fromEntries(Object.entries(NUMBER).map(([k, n]) => [`flaps-${k}`, `Flaps ${n}.`])), 'flaps-0': 'Flaps up.', 'flaps-full': 'Flaps full.',
};

/* ---- The flight ---- */

class Crew extends EventEmitter {
  constructor({ sc = require('node-simconnect'), now = Date.now, craft = () => null } = {}) {
    super();
    Object.assign(this, { sc, now, craft, config: { cabin: true, music: true, copilot: true, v1: 0, vr: 0 }, turn: Math.floor(now() / 86400000) });
    this.reset();
  }
  reset() { this.handle = null; this.s = {}; this.quick = null; this.flight = null; this.route = null; this.done = {}; this.fresh(); this.playing = false; }
  // A new flight: everything can be said again.
  fresh() { this.done = {}; this.begun = false; this.flown = false; this.parked = 0; this.since = {}; this.belts = null; this.roll = null; this.lever = null; this.fpm = 0; this.dark = false; this.boarding = 0; this.airborne = 0; this.hand = false; }

  configure(config) { this.config = { ...this.config, ...config }; if (!this.config.music) this.music(false); this.tell(); }

  attach(handle) {
    this.reset(); this.handle = handle;
    const { SimConnectDataType: T, SimConnectPeriod: P, SimConnectConstants: C, DataRequestFlag: F } = this.sc;
    for (const [id, list] of [[WATCH, SLOW], [QUICK, FAST]]) for (const [, name, unit] of list) handle.addToDataDefinition(id, name, unit, T.FLOAT64);
    handle.on('simObjectData', (d) => {
      if (this.handle !== handle) return;
      const list = d.requestID === WATCH ? SLOW : d.requestID === QUICK ? FAST : null;
      if (!list) return;
      const values = Object.fromEntries(list.map(([id]) => [id, d.data.readFloat64()]));
      if (list === SLOW) this.slow(values); else this.fast(values);
    });
    handle.requestDataOnSimObject(WATCH, WATCH, C.OBJECT_ID_USER, P.SECOND);
    handle.requestDataOnSimObject(QUICK, QUICK, C.OBJECT_ID_USER, P.SIM_FRAME, F?.DATA_REQUEST_FLAG_CHANGED ?? 0, 0, 3);
  }
  detach() { const was = this.begun || this.playing; this.music(false); this.reset(); if (was) this.tell(); }

  // Another flight was loaded without leaving the sim.
  moved() { if (!this.begun) return; this.music(false); this.fresh(); this.last = undefined; this.tell(); }
  setRoute(route) { this.route = route; }
  landed(l) { this.fpm = l.fpm; if (this.config.cabin && l.fpm < 120 && !l.bounces) this.emit('clap'); }

  /* What the aircraft says. Add-on aircraft have their own switches, which are more reliable than the sim's. */
  read(s) {
    const c = this.craft(), out = { ...s, eng: s.eng1 > 0.5 || s.eng2 > 0.5, belts: s.belts > 0.5, beacon: s.beacon > 0.5, strobe: s.strobe > 0.5, gear: s.gear > 0.5 };
    return c ? { ...out, ...Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) } : out;
  }
  // True once something has been so for a while, so a flicker says nothing.
  lasts(what, is, ms) { if (!is) { delete this.since[what]; return false; } this.since[what] ??= this.now(); return this.now() - this.since[what] >= ms; }

  slow(raw) {
    const f = this.flight;
    if (!f?.here) return;
    const s = this.s = this.read(raw), now = this.now(), ground = f.ground, still = f.gs < 1;
    if (!this.begun && !ground && f.gs < 40) return; // still loading
    if (!this.begun) { // the deck can join at any point of a flight, and what is already behind it stays unsaid
      this.begun = true; this.belts = s.belts;
      const skip = !ground ? ORDER.indexOf(f.phase === 'cruise' ? 'cruise' : ['descent', 'approach'].includes(f.phase) ? 'descent' : s.msl > 10000 ? 'cruise' : 'climb') : s.eng ? ORDER.indexOf('takeoff') : 0;
      for (const id of ORDER.slice(0, skip)) this.done[id] = 'skipped';
      if (!ground) { this.flown = true; this.airborne = now; }
      this.tell();
    }
    if (!ground && (this.flown || f.gs >= 40)) { if (!this.airborne) this.airborne = now; if (now - this.airborne > 20000 && !this.flown) { this.flown = true; this.hand = false; } } else if (!this.flown) this.airborne = 0;
    this.levers(s, ground);
    this.dark ||= !s.beacon; // some aircraft are parked with the beacon on, which then says nothing about leaving
    const beacon = s.beacon && this.dark;

    if (!this.flown) {
      const waiting = ground && still && !s.eng && !beacon;
      if (waiting && !this.done.doors) { this.boarding ||= now; if (now - this.boarding > 4000) this.auto(now - this.boarding < MUSIC); if (now - this.boarding > 45000) this.play('welcome'); }
      if (ground && this.lasts('leaving', s.eng || beacon || f.gs > 1, 4000) && !this.done.doors) { this.hand = false; this.auto(false); this.pass('welcome'); this.play('doors'); }
      if (this.done.doors && ground && this.lasts('taxi', s.eng, 25000)) this.play('safety');
      if (ground && s.eng && this.lasts('lined', s.strobe && f.gs < 60, 3000)) { this.pass('welcome', 'doors', 'safety'); this.play('takeoff'); }
    } else if (!ground) {
      this.pass('welcome', 'doors', 'safety', 'takeoff');
      if (this.last < 10000 && s.msl >= 10000 && f.vs > 200) { this.play('climb'); this.call('ten'); }
      if (this.last > 10000 && s.msl <= 10000 && f.vs < -200) { this.pass('climb', 'cruise', 'descent'); this.play('prepare'); }
      if (f.phase === 'cruise') { this.pass('climb'); if (this.lasts('level', true, 60000)) this.play('cruise'); } else delete this.since.level;
      if (f.phase === 'descent' && s.msl > 11000 && (f.left === null || f.left === undefined || f.left < 250)) { this.pass('climb', 'cruise'); this.play('descent'); }
      if (f.agl < 2600 && f.vs < -200 && s.gear && now - this.airborne > 180000) { this.pass('climb', 'cruise', 'descent', 'prepare'); this.play('landing'); }
      this.last = s.msl;
    } else {
      if (this.lasts('slow', f.gs < 35, 4000)) { this.pass(...ORDER.slice(0, ORDER.indexOf('landed'))); this.play('landed'); }
      if (this.done.landed && this.lasts('parked', still && !s.eng, 5000)) {
        this.parked ||= now; this.play('goodbye');
        this.auto(now - this.parked > 15000 && now - this.parked < FAREWELL);
        if (now - this.parked > FAREWELL + 60000) this.fresh(); // the next passengers
      } else if (this.parked && s.eng) this.fresh();
    }
    this.sign(s, f);
    const word = JSON.stringify([s.eng, s.belts, this.speeds()]);
    if (word !== this.word) { this.word = word; this.tell(); }
  }
  sign(s, f) {
    if (this.belts === s.belts || !this.lasts('belts', true, 1500)) { if (this.belts === s.belts) delete this.since.belts; return; }
    delete this.since.belts; this.belts = s.belts;
    if (!this.config.cabin) return;
    if (f.ground || f.agl < 5000 || !this.flown) return this.emit('say', { id: 'sign', who: 'cabin', text: '', chime: 'single' });
    this.play(!s.belts ? 'belts-off' : f.phase === 'cruise' ? 'bumpy' : 'belts-on', true);
  }

  pcTime() { const d = new Date(this.now()); return d.getHours() * 3600 + d.getMinutes() * 60; }
  pass(...ids) { for (const id of ids) if (!this.done[id]) this.done[id] = 'skipped'; }
  // Says an announcement once a flight. again: also when it has been heard before.
  play(id, again = false) {
    if (!again && this.done[id]) return;
    if (ORDER.includes(id)) this.done[id] = this.config.cabin || again ? 'said' : 'skipped';
    if (this.config.cabin || again) this.emit('say', { id, who: 'cabin', text: script(id, { ...this.s, local: this.s.local ?? this.pcTime(), eta: this.flight?.eta, fpm: this.fpm }, this.route, this.turn), chime: CHIMES[id] || null });
    this.tell();
  }
  // By itself the music comes and goes with the flight. Once someone starts or stops it, it stays that way until the next part of the flight.
  auto(on) { if (!this.hand) this.music(on); }
  music(on) { on = !!on && this.config.music; if (this.playing === on) return; this.playing = on; this.emit('music', on); this.tell(); }

  /* ---- The copilot ---- */

  // V1 and VR from the aircraft's own computer, or the ones typed in on the deck.
  speeds() {
    const c = this.craft(), ok = (v) => (v > 60 && v < 220 ? Math.round(v) : 0);
    if (ok(c?.v1) && ok(c?.vr)) return { v1: ok(c.v1), vr: ok(c.vr), from: 'plane' };
    return { v1: ok(this.config.v1), vr: ok(this.config.vr), from: this.config.v1 || this.config.vr ? 'you' : '' };
  }
  call(id) { if (this.config.copilot && CALLS[id]) this.emit('say', { id: `call-${id}`, who: 'pilot', text: CALLS[id], chime: null, urgent: true }); }
  fast(q) {
    const was = this.quick; this.quick = q;
    if (!was || !this.flight?.here) return;
    const ground = q.ground > 0.5, up = (v) => v && was.ias < v && q.ias >= v;
    if (ground) {
      if (was.ground < 0.5) { this.roll = { down: true, top: q.ias }; return; } // touched down: only the slowing down matters now
      if (q.ias < 35 && (!this.roll || this.roll.down)) this.roll = { top: 0 };
      if (!this.roll) this.roll = { down: true, top: q.ias }; // joined in the middle of a roll
      if (this.roll.down) { if (was.ias > 60 && q.ias <= 60 && this.flown) this.call('60'); return; }
      this.roll.top = Math.max(this.roll.top, q.ias);
      if (this.roll.top > 50 && q.ias < this.roll.top - 12) { this.roll = { down: true, top: 0 }; return; } // a rejected takeoff
      const { v1, vr } = this.speeds(), first = this.craft()?.airbus ? 100 : 80, slow = v1 && v1 <= first + 5;
      if (up(first) && !slow) this.call(String(first));
      if (up(v1)) this.call('v1');
      if (up(vr)) this.call('rotate');
      return;
    }
    if (this.roll && !this.roll.down && q.agl > 20 && q.vs > 250) { this.roll = null; this.call('climb'); }
  }
  levers(s, ground) {
    const c = this.craft(), flaps = c?.flaps === undefined ? null : c.flaps, was = this.lever;
    this.lever = { gear: s.gear, flaps, said: was ? was.said : flaps };
    if (!was) return;
    if (!ground && was.gear !== s.gear) this.call(s.gear ? 'gear-down' : 'gear-up');
    // The lever passes other positions on its way, so it is named once it rests.
    if (flaps !== null && flaps === was.flaps && flaps !== this.lever.said) { this.lever.said = flaps; if (s.eng) this.call(`flaps-${flaps}`); }
  }

  /* ---- For the page ---- */

  start() {
    const f = this.flight, s = this.s, gate = f?.here && f.ground && f.gs < 1 && !s.eng && !this.lasting('leaving') && (!this.flown || this.parked);
    if (gate) { this.fresh(); this.begun = true; this.belts = s.belts ?? null; this.boarding = this.now() - 5000; } // boarding starts over
    this.music(true); this.hand = true; this.tell();
  }
  stop() { this.music(false); this.hand = true; }
  lasting(what) { return this.since[what] !== undefined; }
  state() { return { here: !!this.flight?.here, music: this.playing, done: { ...this.done }, belts: this.belts, speeds: this.speeds(), airbus: !!this.craft()?.airbus }; }
  tell() { this.emit('state', this.state()); }
}
// Lines the copilot needs at once, so they are made before the takeoff.
const early = (airbus) => [airbus ? '100' : '80', 'v1', 'rotate', 'climb', 'gear-up', 'gear-down', 'ten', '60', ...(airbus ? [1, 2, 3, 'full', 0] : [1, 5, 10, 15, 25, 30, 40, 0]).map((f) => `flaps-${f}`)].map((id) => CALLS[id]);

module.exports = { Crew, STEPS, EXTRA, script, place, clock, spoken, early };
