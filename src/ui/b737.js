// The Boeing 737 pages, for the PMDG 737: what they look like and which value or control each part uses.
// Shared with the app, which only accepts the controls that are used here. How each one is moved is in lib/pmdg737.js.
// Drawn on a 720×1920 board like the A320 pages. `glow` runs from 0 (daylight) to 1 (night, panel lights at full).
(function (root) {
  const DEG = Math.PI / 180;
  const SUBS = [['ap', 'MCP|EFIS'], ['o1', 'OVHD 1|POWER'], ['o2', 'OVHD 2|AIR'], ['o3', 'OVHD 3|LIGHTS'], ['fwd', 'MAIN|PANEL'], ['ped', 'PEDESTAL'], ['rad', 'RADIO'], ['cdu', 'CDU'], ['chk', 'CHECK|LISTS']];

  /* ---- Checklists ---- */

  // For simulator use. Each item: what to check, what it should say, and how to tell from the aircraft. Items without a test are ticked by hand.
  const at = (name, ...ok) => (S) => ok.includes(Math.round(S(name)));
  const all = (...tests) => (S) => tests.map((t) => t(S)).every(Boolean); // runs every test, so names() finds each reading
  const pair = (name, v) => all(at(`${name}_0`, v), at(`${name}_1`, v));
  const dark = (...lamps) => all(...lamps.map((l) => at(l, 0))), gearDown = all(at('MAIN_GearLever', 2), ...[0, 1, 2].map((i) => at(`MAIN_annunGEAR_locked_${i}`, 1)));
  const flaps = (...ok) => at('FLAPS', ...ok), brake = at('PARKING_BRAKE', 1), belts = at('COMM_FastenBeltsSelector', 1, 2), pumps = all(pair('FUEL_PumpFwdSw', 1), pair('FUEL_PumpAftSw', 1));
  const CHECKLISTS = [
    ['Preflight', [
      ['OXYGEN', 'TESTED, 100%'], ['NAVIGATION DISPLAY SWITCHES', 'NORMAL', all(at('NAVDIS_VHFNavSelector', 1), at('NAVDIS_IRSSelector', 1), at('NAVDIS_FMCSelector', 1), at('NAVDIS_SourceSelector', 1), at('NAVDIS_ControlPaneSelector', 1))], ['WINDOW HEAT', 'ON', all(...[0, 1, 2, 3].map((i) => at(`ICE_WindowHeatSw_${i}`, 1)))],
      ['PRESSURIZATION', 'AUTO', at('AIR_PressurizationModeSelector', 0)], ['IRS MODE SELECTORS', 'NAV', pair('IRS_ModeSelector', 2)], ['FLIGHT INSTRUMENTS', 'SET'], ['PARKING BRAKE', 'SET', brake], ['ENGINE START LEVERS', 'CUTOFF', pair('ENG_StartLever', 0)], ['GEAR PINS', 'REMOVED'],
    ]],
    ['Before start', [
      ['FLIGHT DECK DOOR', 'LOCKED'], ['FUEL', 'PUMPS ON', pumps], ['PASSENGER SIGNS', 'ON', belts], ['WINDOWS', 'LOCKED'], ['MCP', 'SET'], ['TAKEOFF SPEEDS', 'SET'], ['CDU PREFLIGHT', 'COMPLETED', at('FMC_PerfInputComplete', 1)], ['RUDDER AND AILERON TRIM', 'FREE, ZERO'], ['TAXI AND TAKEOFF BRIEFING', 'COMPLETED'], ['ANTI COLLISION LIGHT', 'ON', at('LTS_AntiCollisionSw', 1)],
    ]],
    ['Before taxi', [
      ['GENERATORS', 'ON', dark('ELEC_annunGEN_BUS_OFF_0', 'ELEC_annunGEN_BUS_OFF_1')], ['PROBE HEAT', 'ON', pair('ICE_ProbeHeatSw', 1)], ['ANTI-ICE', 'AS NEEDED'], ['ISOLATION VALVE', 'AUTO', at('AIR_IsolationValveSwitch', 1)], ['ENGINE START SWITCHES', 'CONT', pair('ENG_StartSelector', 2)], ['RECALL', 'CHECKED'], ['AUTOBRAKE', 'RTO', at('MAIN_AutobrakeSelector', 0)], ['ENGINE START LEVERS', 'IDLE', pair('ENG_StartLever', 1)], ['FLIGHT CONTROLS', 'CHECKED'], ['GROUND EQUIPMENT', 'CLEAR'],
    ]],
    ['Before takeoff', [['FLAPS', 'TAKEOFF, GREEN', all(flaps(1, 2, 5, 10, 15, 25), at('MAIN_annunLE_FLAPS_EXT', 1))], ['STABILIZER TRIM', 'SET'], ['TRANSPONDER', 'TA/RA', at('XPDR_ModeSel', 4)], ['STROBE LIGHTS', 'ON', at('LTS_PositionSw', 2)], ['LANDING LIGHTS', 'ON', pair('LTS_LandingLtFixedSw', 1)], ['CABIN', 'READY']]],
    ['After takeoff', [['ENGINE BLEEDS', 'ON', pair('AIR_BleedAirSwitch', 1)], ['PACKS', 'AUTO', pair('AIR_PackSwitch', 1)], ['LANDING GEAR', 'UP AND OFF', at('MAIN_GearLever', 0, 1)], ['FLAPS', 'UP, NO LIGHTS', all(flaps(0), dark('MAIN_annunLE_FLAPS_TRANSIT', 'MAIN_annunLE_FLAPS_EXT'))], ['ALTIMETERS', 'SET']]],
    ['Descent', [['PRESSURIZATION', 'LAND ALT SET'], ['RECALL', 'CHECKED'], ['AUTOBRAKE', 'SET', at('MAIN_AutobrakeSelector', 2, 3, 4, 5)], ['LANDING DATA', 'VREF, MINIMUMS'], ['APPROACH BRIEFING', 'COMPLETED']]],
    ['Approach', [['ALTIMETERS', 'SET'], ['PASSENGER SIGNS', 'ON', belts], ['LANDING LIGHTS', 'ON', pair('LTS_LandingLtFixedSw', 1)]]],
    ['Landing', [['ENGINE START SWITCHES', 'CONT', pair('ENG_StartSelector', 2)], ['SPEEDBRAKE', 'ARMED', at('MAIN_annunSPEEDBRAKE_ARMED', 1)], ['LANDING GEAR', 'DOWN, 3 GREEN', gearDown], ['FLAPS', '30 OR 40, GREEN', all(flaps(15, 30, 40), at('MAIN_annunLE_FLAPS_EXT', 1))], ['CABIN', 'READY']]],
    ['Shutdown', [['FUEL PUMPS', 'OFF', all(pair('FUEL_PumpFwdSw', 0), pair('FUEL_PumpAftSw', 0), pair('FUEL_PumpCtrSw', 0))], ['PROBE HEAT', 'AUTO OR OFF', pair('ICE_ProbeHeatSw', 0)], ['HYDRAULIC PANEL', 'SET'], ['FLAPS', 'UP', flaps(0)], ['PARKING BRAKE', 'AS NEEDED'], ['ENGINE START LEVERS', 'CUTOFF', pair('ENG_StartLever', 0)], ['WEATHER RADAR', 'OFF'], ['ANTI COLLISION LIGHT', 'OFF', at('LTS_AntiCollisionSw', 0)]]],
    ['Secure', [['IRS MODE SELECTORS', 'OFF', pair('IRS_ModeSelector', 0)], ['EMERGENCY EXIT LIGHTS', 'OFF', at('LTS_EmerExitSelector', 0)], ['WINDOW HEAT', 'OFF', all(...[0, 1, 2, 3].map((i) => at(`ICE_WindowHeatSw_${i}`, 0)))], ['PACKS', 'OFF', pair('AIR_PackSwitch', 0)], ['BATTERY', 'OFF', at('ELEC_BatSelector', 0)]]],
  ];
  const checked = (list, S) => CHECKLISTS[list][1].map(([, , test], i) => (test ? (S.ready && test(S) ? 'auto' : '') : S.ticks?.has(`${list}:${i}`) ? 'hand' : ''));

  function mix(a, b, t) {
    const h = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), A = h(a), B = h(b);
    return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
  }
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function nearest(values, v) { let best = 0; values.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(values[best] - v)) best = i; }); return best; }
  const CDU_COLOR = { w: '#f2f4f2', c: '#5fd3ff', g: '#5cf06a', m: '#ff7ce5', a: '#ffb03a', r: '#ff5a4a' };

  function board(sub, n, extra = {}) {
    const C = {
      panelA: mix('#6f777c', '#141516', n), panelB: mix('#5b6367', '#0c0d0e', n), edge: mix('#949ca0', '#25272a', n), shade: mix('#2b2f32', '#020202', n), gap: mix('#1b1d1f', '#000000', n),
      leg: mix('#f4f4ee', '#fff0cc', n), line: mix('#eeeee8', '#ffe6b0', n), dim: mix('#a7adb0', '#84765a', n), key: mix('#33373a', '#0a0a0a', n), key2: mix('#474c50', '#141414', n), ghost: '#33353a',
      metalA: mix('#f1f2f0', '#6d6355', n), metalB: mix('#80868a', '#1a1714', n), knobA: mix('#8f969a', '#34332f', n), knobB: mix('#4b5155', '#0d0d0c', n), cap: mix('#a3aaae', '#3c3a35', n), pointer: mix('#ffffff', '#fff0cc', n),
      amber: '#ffb02e', green: '#4dea6d', blue: '#62b8ff', red: '#ff4338', white: '#fdfdf5', digit: '#fff3d8', gauge: '#0a0b0c',
    };
    const base = [], legend = [], live = [], hits = [];
    const add = (s) => base.push(s), dyn = (fn) => live.push(fn), hit = (x, y, w, h, o) => hits.push({ x, y, w, h, ...o });
    const glow = (color, s) => `<g class="an" style="--c:${color}">${s}</g>`;

    // Lettering: the narrow geometric capitals of the real panels. Long words are squeezed a little more.
    const word = (x, y, s, z, fill = '', k = 0.88, more = '') => `<text transform="translate(${x} ${y}) scale(${k} 1)" font-size="${z}"${fill && ` fill="${fill}"`}${more}>${s}</text>`;
    const T = (x, y, s, z = 17, k) => String(s).split('|').forEach((t, i) => legend.push(word(x, y + i * z * 1.06, t, z, '', k)));
    const ln = (d, w = 2.2) => legend.push(`<path d="${d}" fill="none" stroke="${C.line}" stroke-width="${w}"/>`);
    function panel(y, h, title, x = 6, w = 708) {
      add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="url(#pan)"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="url(#noise)" opacity="${0.5 - 0.3 * n}"/><path d="M${x + 1.5} ${y + h - 5}V${y + 5}q0-3.5 3.5-3.5H${x + w - 5}" fill="none" stroke="${C.edge}" stroke-width="1.6"/><path d="M${x + 5} ${y + h - 1}H${x + w - 1}V${y + 5}" fill="none" stroke="${C.shade}" stroke-width="2.4"/>`);
      // quarter-turn fasteners
      for (const [sx, sy, a] of [[x + 16, y + 16, 40], [x + w - 16, y + 16, -30], [x + 16, y + h - 16, 75], [x + w - 16, y + h - 16, 12]]) add(`<g transform="translate(${sx} ${sy})"><circle r="10.5" fill="${C.shade}"/><circle r="8.5" fill="url(#scr)"/><rect x="-6.5" y="-1.5" width="13" height="3" rx="1" fill="${C.shade}" transform="rotate(${a})"/></g>`);
      if (title) head(y + 22, title, x, w);
    }
    const head = (y, s, x = 6, w = 708) => { const m = x + w / 2, t = s.length * 6.4 + 14; T(m, y + 7, s, 20); ln(`M${x + 34} ${y + 8}v-8H${m - t}M${m + t} ${y}H${x + w - 34}v8`); };

    // Annunciator: a black lamp that shows its words only when it is lit. `on` is a value name or a test.
    const lit = (on) => (S) => S.test || (typeof on === 'function' ? on(S) : S(on) > 0);
    function lamp(x, y, w, h, text, color, on, act) {
      const lines = text.split('|'), widest = Math.max(...lines.map((l) => l.length)), z = Math.min(h / lines.length / 1.14, (w - 6) / (widest * 0.56), 21);
      const face = (c) => lines.map((l, i) => word(x, (y + z * 0.36 + (i - (lines.length - 1) / 2) * z * 1.03).toFixed(1), l, z.toFixed(1), c, 0.86, ' font-weight="700"')).join('');
      add(`<rect x="${x - w / 2 - 2.5}" y="${y - h / 2 - 2.5}" width="${w + 5}" height="${h + 5}" rx="3" fill="${C.shade}"/><rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="2" fill="#0b0c0d" stroke="#26282b"/>${face(C.ghost)}`);
      dyn((S) => { const v = lit(on)(S), c = typeof color === 'function' ? color(S) : color; return v ? glow(c, `<rect x="${x - w / 2 + 1}" y="${y - h / 2 + 1}" width="${w - 2}" height="${h - 2}" rx="2" fill="${c}" opacity="${v === 'dim' ? 0.08 : 0.2}"/><g opacity="${v === 'dim' ? 0.6 : 1}">${face(c)}</g>`) : ''; });
      if (act) hit(x - w / 2 - 6, y - h / 2 - 8, w + 12, h + 16, act);
    }
    // Valve lights are bright while the valve moves and dim once it is where it should be: 1 is dim, 2 is bright.
    const valve = (name) => (S) => (S(name) > 1 ? true : S(name) > 0 ? 'dim' : false);
    const push = (name, o = {}) => ({ do: 'press', name, ...o }), set = (name, value, o = {}) => ({ do: 'set', name, value, ...o }), flip = (name, o = {}) => ({ do: 'flip', name, ...o });

    // Bat toggle switch. values lists the positions from top to bottom, labels stand beside it in the same order.
    function toggle(x, y, name, values, { labels = [], label, r = 20, guard, wide = 92, side = 1, hold = !!guard, z = 14, high = 34 } = {}) {
      if (label) label.split('|').forEach((t, i, a) => T(x, y - r - (guard ? 38 : 30) - (labels.length ? 12 : 0) - (a.length - 1 - i) * 16, t, 16));
      const count = values.length;
      labels.forEach((t, i) => { const d = count === 2 ? i * 2 - 1 : i - 1; if (!t) return; if (d) T(x, y + d * (r + 19) + 5, t, z); else T(x + side * (r + 11 + t.length * z * 0.27), y + 5, t, z); });
      if (guard) add(`<rect x="${x - r - 9}" y="${y - r - 10}" width="${2 * r + 18}" height="${2 * r + 20}" rx="5" fill="${guard === 'red' ? mix('#a62720', '#3a0907', n) : mix('#1a1b1d', '#050505', n)}" stroke="${C.shade}" stroke-width="2"/><path d="M${x - r - 9} ${y - r - 2}h${2 * r + 18}" stroke="${guard === 'red' ? '#ff867d' : C.dim}" stroke-width="1.6" opacity=".6"/>`);
      add(`<path d="${Array.from({ length: 6 }, (_, i) => `${i ? 'L' : 'M'}${(x + Math.cos(i * 60 * DEG) * r).toFixed(1)} ${(y + Math.sin(i * 60 * DEG) * r).toFixed(1)}`).join('')}z" fill="url(#nut)" stroke="${C.shade}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="${r * 0.58}" fill="#070707"/>`);
      dyn((S) => {
        const i = nearest(values, S(name)), d = count === 2 ? i * 2 - 1 : i - 1, len = d * r * 1.12;
        if (!d) return `<circle cx="${x}" cy="${y + 1}" r="10.5" fill="${C.shade}"/><circle cx="${x}" cy="${y}" r="10" fill="url(#ball)"/>`;
        return `<path d="M${x - 5} ${y}L${x - 9} ${y + len}h18L${x + 5} ${y}z" fill="url(#lev)" stroke="${C.shade}"/><ellipse cx="${x}" cy="${y + len}" rx="9.5" ry="6.5" fill="url(#ball)" stroke="${C.shade}"/>`;
      });
      hit(x - wide / 2, y - r - high, wide, 2 * (r + high), { do: 'select', name, values, axis: 'y', mid: y, hold });
    }
    // Grey pointer knob. stops: [label, angle, value]
    const pointer = (x, y, r, a) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#knob)" stroke="${C.shade}" stroke-width="2"/><g transform="rotate(${a} ${x} ${y})"><path d="M${x - r * 0.3} ${y + r * 0.92}L${x - r * 0.36} ${y - r * 0.5}L${x} ${y - r * 1.08}L${x + r * 0.36} ${y - r * 0.5}L${x + r * 0.3} ${y + r * 0.92}z" fill="url(#cap)" stroke="${C.shade}" stroke-width="1.4"/><path d="M${x} ${y - r}V${y - r * 0.15}" stroke="${C.pointer}" stroke-width="3.6"/></g>`;
    function rotary(x, y, r, name, stops, { R = r + 24, z = 14, hold = false, label } = {}) {
      if (label) T(x, y - R - 16, label, 16);
      stops.forEach(([t, d]) => { const s = Math.sin(d * DEG), c = Math.cos(d * DEG), lines = String(t).split('|'); ln(`M${(x + s * (r + 3)).toFixed(1)} ${(y - c * (r + 3)).toFixed(1)}L${(x + s * (r + 10)).toFixed(1)} ${(y - c * (r + 10)).toFixed(1)}`, 2); const wide = Math.max(...lines.map((l) => l.length)) * z * 0.27; T((x + s * (R + wide * Math.abs(s) * 0.9)).toFixed(1), +(y - c * R + 5 - (lines.length - 1) * z * 0.53).toFixed(1), t, z); });
      const values = stops.map((s) => s[2]);
      dyn((S) => pointer(x, y, r, stops[nearest(values, S(name))][1]));
      hit(x - R - 16, y - R - 8, 2 * R + 32, R + r + 22, { do: 'select', name, values, axis: 'x', mid: x, hold });
    }
    // Knurled knob that turns without end
    const knurl = (x, y, r, a = 0) => { let p = ''; for (let i = 0; i < 60; i++) { const t = (i / 60) * 2 * Math.PI, R = i % 2 ? r : r - 2.4; p += `${i ? 'L' : 'M'}${(x + Math.cos(t) * R).toFixed(1)} ${(y + Math.sin(t) * R).toFixed(1)}`; } return `<g transform="rotate(${a} ${x} ${y})"><path d="${p}z" fill="url(#knob)" stroke="${C.shade}" stroke-width="1.5"/></g><circle cx="${x}" cy="${y}" r="${r * 0.7}" fill="url(#cap)" stroke="${C.shade}" stroke-width="1.2"/>`; };
    function knob(x, y, r, name, { read, per = 15, label, pad = 14 } = {}) {
      add(`<circle cx="${x}" cy="${y + 3}" r="${r + 5}" fill="${C.shade}" opacity=".7"/>`);
      if (label) T(x, y + r + 22, label, 14);
      if (read) dyn((S) => { const a = (Number(S(read)) * per) % 360; return `${knurl(x, y, r, a)}<path d="M${x} ${y - r * 0.64}V${y - r * 0.3}" stroke="${C.pointer}" stroke-width="3.2" transform="rotate(${a} ${x} ${y})"/>`; }); else add(knurl(x, y, r));
      hit(x - r - pad, y - r - pad, 2 * (r + pad), 2 * (r + pad), { do: 'turn', name });
    }
    // Push button. bar: the green light strip of the autopilot panel.
    function btn(x, y, w, h, text, act, { bar, z = 17, fill, color = C.green, ink } = {}) {
      add(`<rect x="${x - w / 2 - 3}" y="${y - 3}" width="${w + 6}" height="${h + 6}" rx="5" fill="${C.shade}"/><rect x="${x - w / 2}" y="${y}" width="${w}" height="${h}" rx="4" fill="${fill || 'url(#key)'}" stroke="${C.edge}" stroke-width=".8"/>`);
      const lines = String(text).split('|'), off = bar ? -h * 0.12 : 0;
      lines.forEach((v, i) => (ink ? add(word(x, y + h / 2 + z * 0.36 + off + (i - (lines.length - 1) / 2) * z * 1.04, v, z, ink)) : T(x, y + h / 2 + z * 0.36 + off + (i - (lines.length - 1) / 2) * z * 1.04, v, z)));
      if (bar) { const b = (c) => `<rect x="${x - w * 0.27}" y="${y + h * 0.74}" width="${w * 0.54}" height="${h * 0.1}" rx="1.5" fill="${c}"/>`; add(b('#101112')); dyn((S) => (lit(bar)(S) ? glow(color, b(color)) : '')); }
      if (act) hit(x - w / 2 - 5, y - 5, w + 10, h + 10, act);
    }
    const win = (x, y, w, h) => add(`<rect x="${x - w / 2 - 3}" y="${y - 3}" width="${w + 6}" height="${h + 6}" rx="4" fill="${C.shade}"/><rect x="${x - w / 2}" y="${y}" width="${w}" height="${h}" rx="2" fill="#060606"/>`);
    // Readout in segments. read(S) returns the text, or '' for a dark window.
    function digits(x, y, w, h, read, { color = C.digit, z = h * 0.68, ghost } = {}) {
      win(x, y, w, h);
      if (ghost) add(`<text x="${x}" y="${y + h / 2 + z * 0.5}" font-size="${z}" fill="#17171a" class="seg">${ghost}</text>`);
      dyn((S) => { const s = read(S); return s ? glow(color, `<text x="${x}" y="${y + h / 2 + z * 0.5}" font-size="${z}" fill="${color}" class="seg">${esc(s)}</text>`) : ''; });
    }
    // Round gauge. marks: [label, value], from: first angle, sweep: degrees for the whole scale. pos turns a value into 0..1.
    function gauge(x, y, r, name, marks, { from = -135, sweep = 270, lo = marks[0][1], hi = marks.at(-1)[1], title, z = 14, needles = [name], minor = 0, pos } = {}) {
      const part = pos || ((v) => (v - lo) / (hi - lo)), ang = (v) => from + sweep * Math.min(1, Math.max(0, part(v)));
      add(`<circle cx="${x}" cy="${y}" r="${r + 6}" fill="${C.shade}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${C.gauge}" stroke="${mix('#8a9094', '#2c2a26', n)}" stroke-width="2.5"/>`);
      const tick = (a, len, w) => { const s = Math.sin(a * DEG), c = -Math.cos(a * DEG); ln(`M${(x + s * (r - 4)).toFixed(1)} ${(y + c * (r - 4)).toFixed(1)}L${(x + s * (r - 4 - len)).toFixed(1)} ${(y + c * (r - 4 - len)).toFixed(1)}`, w); };
      marks.forEach(([t, v], i) => { const a = ang(v); tick(a, r * 0.13, 2.6); if (t !== '') T((x + Math.sin(a * DEG) * r * 0.68).toFixed(1), +(y - Math.cos(a * DEG) * r * 0.68 + z * 0.36).toFixed(1), t, z); if (minor && marks[i + 1]) for (let k = 1; k < minor; k++) tick(a + ((ang(marks[i + 1][1]) - a) * k) / minor, r * 0.07, 1.5); });
      if (title) title.split('|').forEach((t, i, l) => T(x, +(y + r * 0.42 + i * r * 0.2 - (l.length - 1) * r * 0.05).toFixed(1), t, Math.max(10, r * 0.17)));
      dyn((S) => needles.map((k, i) => `<g class="mv" data-at="${x} ${y} ${ang(S(k)).toFixed(1)}" transform="translate(${x} ${y}) rotate(${ang(S(k)).toFixed(1)})"><path d="M-3.4 ${r * 0.18}L-2.2 ${-r * 0.8}L0 ${-r * 0.88}L2.2 ${-r * 0.8}L3.4 ${r * 0.18}z" fill="${i ? C.amber : C.white}"/></g>`).join('') + `<circle cx="${x}" cy="${y}" r="${r * 0.1}" fill="#26282a"/>`);
    }
    // Lever in a slot: stops are [label, y, value] from top to bottom.
    function lever(x, name, stops, { w = 96, hold = false, slide = false, face, side = 1 } = {}) {
      const y1 = stops[0][1], y2 = stops.at(-1)[1];
      add(`<rect x="${x - 11}" y="${y1 - 12}" width="22" height="${y2 - y1 + 24}" rx="11" fill="#050505" stroke="${C.shade}" stroke-width="4"/>`);
      stops.forEach(([s, y]) => { ln(`M${x + side * 20} ${y}H${x + side * (w / 2 + 8)}`); T(x + side * (w / 2 + 16 + s.length * 4.6), y + 6, s, 17); });
      const where = (v) => {
        if (!slide) return stops[nearest(stops.map((s) => s[2]), v)][1];
        for (let i = 1; i < stops.length; i++) if (v <= stops[i][2]) { const [, a, p] = stops[i - 1], [, b, q] = stops[i]; return a + (b - a) * Math.max(0, (v - p) / (q - p)); }
        return y2;
      };
      dyn((S) => { const y = where(S(name)); return face ? face(x, y, S) : `<rect x="${x - w / 2}" y="${y - 19}" width="${w}" height="38" rx="9" fill="url(#lvh)" stroke="${C.shade}" stroke-width="2"/><path d="M${x - w / 2 + 12} ${y - 6}h${w - 24}M${x - w / 2 + 12} ${y + 6}h${w - 24}" stroke="${C.shade}" stroke-width="2" opacity=".5"/>`; });
      hit(x - w / 2 - 12, y1 - 34, w + 24 + 60, y2 - y1 + 68, { do: 'lever', name, stops: stops.map(([, y, v]) => [y, v]), hold });
    }
    const guardKey = (x, y, w, h, text, act, o) => btn(x, y, w, h, text, { ...act, hold: true }, { fill: mix('#26282a', '#070707', n), ...o });

    const on = (S) => S.test || S('MCP_indication_powered') > 0, num = (v, w) => String(Math.abs(Math.round(v))).padStart(w, '0');
    const fuel = (S, k) => (S.test ? '88888' : S(k) > 0 ? String(Math.round(S(k) / 10) * 10) : '0');
    const freq = (k, places) => (S) => (S.test ? '888.888' : S(k) > 0 ? S(k).toFixed(places) : '');

    const PAGES = {
      ap() {
        const mcp = (x, y, t, ev, bar) => btn(x, y, 84, 84, t, push(ev), { bar, z: 18 });
        panel(6, 488, ''); const y0 = 6;
        T(92, y0 + 34, 'COURSE', 17); digits(92, y0 + 44, 112, 58, (S) => (S.test ? '888' : on(S) ? num(S('MCP_Course_0'), 3) : ''), { ghost: '888' }); knob(92, y0 + 166, 36, 'MCP_Course_0', { read: 'MCP_Course_0' });
        T(268, y0 + 34, 'IAS/MACH', 17);
        digits(268, y0 + 44, 134, 58, (S) => { if (S.test) return '888'; if (!on(S) || S('MCP_IASBlank') > 0) return ''; const v = S('MCP_IASMach'); return `${S('MCP_IASOverspeedFlash') > 0 ? '8' : S('MCP_IASUnderspeedFlash') > 0 ? 'A' : ''}${v < 10 ? v.toFixed(2).replace(/^0/, '') : num(v, 3)}`; }, { ghost: '8888', z: 36 }); knob(268, y0 + 166, 36, 'MCP_IASMach', { read: 'MCP_IASMach' });
        T(446, y0 + 34, 'HEADING', 17); digits(446, y0 + 44, 112, 58, (S) => (S.test ? '888' : on(S) ? num(S('MCP_Heading'), 3) : ''), { ghost: '888' }); knob(446, y0 + 166, 36, 'MCP_Heading', { read: 'MCP_Heading' });
        T(618, y0 + 34, 'BANK LIMIT', 17); rotary(618, y0 + 140, 32, 'MCP_BankLimitSel', [['10', -80, 0], ['15', -40, 1], ['20', 0, 2], ['25', 40, 3], ['30', 80, 4]], { R: 56, z: 17 });
        lamp(70, y0 + 256, 62, 30, 'MA', C.green, 'MCP_annunFD_0'); toggle(70, y0 + 362, 'MCP_FDSw_0', [1, 0], { labels: ['ON', 'OFF'], label: 'F/D', r: 25, high: 40 });
        add(`<circle cx="176" cy="${y0 + 256}" r="9" fill="#0b0c0d" stroke="${C.shade}" stroke-width="3"/>`); dyn((S) => (lit('MCP_annunATArm')(S) ? glow(C.green, `<circle cx="176" cy="${y0 + 256}" r="7" fill="${C.green}"/>`) : '')); toggle(176, y0 + 362, 'MCP_ATArmSw', [1, 0], { labels: ['ARM', 'OFF'], label: 'A/T', r: 25, high: 40 });
        [['N1', 'MCP_N1_SWITCH', 'MCP_annunN1'], ['SPEED', 'MCP_SPEED_SWITCH', 'MCP_annunSPEED'], ['VNAV', 'MCP_VNAV_SWITCH', 'MCP_annunVNAV'], ['LVL CHG', 'MCP_LVL_CHG_SWITCH', 'MCP_annunLVL_CHG'], ['HDG|SEL', 'MCP_HDG_SEL_SWITCH', 'MCP_annunHDG_SEL'], ['LNAV', 'MCP_LNAV_SWITCH', 'MCP_annunLNAV'], ['VOR|LOC', 'MCP_VOR_LOC_SWITCH', 'MCP_annunVOR_LOC'], ['APP', 'MCP_APP_SWITCH', 'MCP_annunAPP']].forEach(([t, ev, bar], i) => mcp(372 + (i % 4) * 95, y0 + (i < 4 ? 248 : 366), t, ev, bar));
        btn(270, y0 + 250, 74, 68, 'C/O', push('MCP_CO_SWITCH'), { z: 18 }); btn(270, y0 + 370, 74, 74, 'SPD|INTV', push('MCP_SPD_INTV_SWITCH'), { z: 16 });

        panel(502, 474, ''); const y1 = 502;
        T(140, y1 + 34, 'ALTITUDE', 17); digits(140, y1 + 44, 180, 58, (S) => (S.test ? '88888' : on(S) ? String(Math.round(S('MCP_Altitude'))) : ''), { ghost: '88888' }); knob(140, y1 + 166, 36, 'MCP_Altitude', { read: 'MCP_Altitude', per: 0.15 });
        T(370, y1 + 34, 'VERT SPEED', 17); digits(370, y1 + 44, 180, 58, (S) => { if (S.test) return '+8888'; if (!on(S) || S('MCP_VertSpeedBlank') > 0) return ''; const v = S('MCP_VertSpeed'); return v ? `${v > 0 ? '+' : '-'}${num(v, 4)}` : '0000'; }, { z: 38, ghost: '88888' });
        add(`<rect x="342" y="${y1 + 118}" width="56" height="104" rx="8" fill="${C.shade}"/><rect x="348" y="${y1 + 122}" width="44" height="96" rx="6" fill="url(#wheel)"/>${Array.from({ length: 11 }, (_, i) => `<path d="M349 ${y1 + 127 + i * 8.6}h42" stroke="#050505" stroke-width="2.4"/>`).join('')}`); T(300, y1 + 134, 'DN', 15); T(300, y1 + 216, 'UP', 15); ln(`M300 ${y1 + 142}v18l-5-8M300 ${y1 + 160}l5-8M300 ${y1 + 200}v-18l-5 8M300 ${y1 + 182}l5 8`); hit(310, y1 + 108, 120, 124, { do: 'turn', name: 'MCP_VertSpeed', wheel: true });
        T(606, y1 + 34, 'COURSE', 17); digits(606, y1 + 44, 112, 58, (S) => (S.test ? '888' : on(S) ? num(S('MCP_Course_1'), 3) : ''), { ghost: '888' }); knob(606, y1 + 166, 36, 'MCP_Course_1', { read: 'MCP_Course_1' });
        mcp(66, y1 + 246, 'ALT|HLD', 'MCP_ALT_HOLD_SWITCH', 'MCP_annunALT_HOLD'); mcp(163, y1 + 246, 'V/S', 'MCP_VS_SWITCH', 'MCP_annunVS'); btn(260, y1 + 250, 78, 76, 'ALT|INTV', push('MCP_ALT_INTV_SWITCH'), { z: 16 });
        T(410, y1 + 262, 'A/P ENGAGE', 15); T(338, y1 + 304, 'CMD', 16); T(338, y1 + 400, 'CWS', 16); mcp(414, y1 + 270, 'A', 'MCP_CMD_A_SWITCH', 'MCP_annunCMD_A'); mcp(511, y1 + 270, 'B', 'MCP_CMD_B_SWITCH', 'MCP_annunCMD_B'); mcp(414, y1 + 370, 'A', 'MCP_CWS_A_SWITCH', 'MCP_annunCWS_A'); mcp(511, y1 + 370, 'B', 'MCP_CWS_B_SWITCH', 'MCP_annunCWS_B');
        dyn((S) => { const down = S('MCP_DisengageBar') > 0; return `<rect x="46" y="${y1 + 366}" width="236" height="66" rx="8" fill="${down ? C.amber : '#0a0a0b'}" stroke="${C.shade}" stroke-width="3"/><rect x="46" y="${y1 + (down ? 398 : 366)}" width="236" height="34" rx="8" fill="url(#lvh)" stroke="${C.shade}" stroke-width="2"/>`; }); T(164, y1 + 456, 'DISENGAGE (HOLD)', 15); hit(40, y1 + 358, 250, 104, flip('MCP_DisengageBar', { hold: true }));
        lamp(640, y1 + 262, 62, 30, 'MA', C.green, 'MCP_annunFD_1'); toggle(640, y1 + 366, 'MCP_FDSw_1', [1, 0], { labels: ['ON', 'OFF'], label: 'F/D', r: 25, high: 40 });

        const y2 = 984; panel(y2, 486, 'EFIS CONTROL');
        T(108, y2 + 62, 'MINS', 17); toggle(56, y2 + 136, 'EFIS_MinsSelBARO_0', [0, 1], { labels: ['RADIO', 'BARO'], wide: 76 }); knob(150, y2 + 124, 32, 'MINS'); btn(150, y2 + 178, 76, 42, 'RST', push('EFIS_CPT_MINIMUMS_RST'), { z: 16 });
        btn(268, y2 + 92, 74, 58, 'FPV', push('EFIS_CPT_FPV')); btn(268, y2 + 164, 74, 58, 'MTRS', push('EFIS_CPT_MTRS'));
        digits(390, y2 + 74, 120, 44, (S) => { if (S.test) return '88.88'; const v = S('BARO'); return !v ? '' : S('EFIS_BaroSelHPA_0') > 0 ? String(Math.round(v * 33.8639)) : v.toFixed(2); }, { z: 28 }); T(390, y2 + 62, 'BARO', 17); btn(390, y2 + 164, 96, 58, 'STD', push('EFIS_CPT_BARO_STD'), { z: 18 }); knob(516, y2 + 130, 40, 'BARO', { read: 'BARO', per: 1500 }); toggle(646, y2 + 136, 'EFIS_BaroSelHPA_0', [0, 1], { labels: ['IN', 'HPA'], wide: 90 });
        toggle(62, y2 + 312, 'EFIS_VORADFSel1_0', [0, 1, 2], { labels: ['VOR 1', 'OFF', 'ADF 1'], r: 23 }); toggle(650, y2 + 312, 'EFIS_VORADFSel2_0', [0, 1, 2], { labels: ['VOR 2', 'OFF', 'ADF 2'], r: 23, side: -1 });
        rotary(224, y2 + 324, 38, 'EFIS_ModeSel_0', [['APP', -66, 0], ['VOR', -22, 1], ['MAP', 22, 2], ['PLN', 66, 3]], { z: 16, R: 64 }); btn(224, y2 + 368, 66, 34, 'CTR', push('EFIS_CPT_MODE_CTR'), { z: 15 });
        rotary(462, y2 + 324, 38, 'EFIS_RangeSel_0', [['5', -112, 0], ['10', -80, 1], ['20', -48, 2], ['40', -16, 3], ['80', 16, 4], ['160', 48, 5], ['320', 80, 6], ['640', 112, 7]], { z: 16, R: 62 }); btn(462, y2 + 368, 66, 34, 'TFC', push('EFIS_CPT_RANGE_TFC'), { z: 15 });
        ['WXR', 'STA', 'WPT', 'ARPT', 'DATA', 'POS', 'TERR'].forEach((t, i) => btn(66 + i * 98, y2 + 414, 82, 50, t, push(`EFIS_CPT_${t}`), { z: 16 }));

        const y3 = 1478; panel(y3, 242, '');
        lamp(190, y3 + 54, 136, 64, 'FIRE WARN|BELL CUTOUT', C.red, 'WARN_annunFIRE_WARN_0', push('FIRE_WARN_LIGHT_LEFT')); lamp(530, y3 + 54, 136, 64, 'MASTER|CAUTION', C.amber, 'WARN_annunMASTER_CAUTION_0', push('MASTER_CAUTION_LIGHT_LEFT'));
        [[190, 'LEFT', ['FLT_CONT', 'IRS', 'FUEL', 'ELEC', 'APU', 'OVHT_DET']], [530, 'RIGHT', ['ANTI_ICE', 'HYD', 'DOORS', 'ENG', 'OVERHEAD', 'AIR_COND']]].forEach(([x, side, list]) => {
          add(`<rect x="${x - 158}" y="${y3 + 102}" width="316" height="122" rx="6" fill="${C.shade}"/>`);
          list.forEach((k, i) => lamp(x - 78 + Math.floor(i / 3) * 156, y3 + 125 + (i % 3) * 38, 148, 33, { FLT_CONT: 'FLT CONT', OVHT_DET: 'OVHT/DET', ANTI_ICE: 'ANTI-ICE', AIR_COND: 'AIR COND' }[k] || k, C.amber, `WARN_annun${k}`));
          hit(x - 160, y3 + 100, 320, 126, push(`SYSTEM_ANNUNCIATOR_PANEL_${side}`));
        });
      },

      o1() {
        panel(6, 484, 'FUEL');
        [['ENG VALVE|CLOSED', 'ENG_VALVE_CLOSED', C.blue], ['SPAR VALVE|CLOSED', 'SPAR_VALVE_CLOSED', C.blue], ['FILTER|BYPASS', 'FILTER_BYPASS', C.amber]].forEach(([t, k, c], i) => { for (const e of [0, 1]) lamp(e ? 654 - i * 0 : 66, 66 + i * 46, 98, 38, t, c, k[0] === 'F' ? `FUEL_annun${k}_${e}` : valve(`FUEL_annun${k}_${e}`)); });
        [['1', 'Left', 194], ['CTR', 'Center', 360], ['2', 'Right', 526]].forEach(([t, k, x]) => { T(x, 58, t === 'CTR' ? 'CENTER' : `TANK ${t}`, 16); digits(x, 66, 124, 46, (S) => fuel(S, `FUEL_Qty${k}`), { z: 28, color: C.white }); });
        T(360, 134, 'QUANTITY', 13); gauge(192, 168, 40, 'FUEL_FuelTempNeedle', [['-40', -40], ['0', 0], ['40', 40]], { lo: -50, hi: 50, z: 11, minor: 4 }); T(192, 228, 'FUEL TEMP', 13);
        lamp(360, 158, 98, 34, 'VALVE OPEN', C.blue, valve('FUEL_annunXFEED_VALVE_OPEN')); T(360, 204, 'CROSS FEED', 15);
        add(`<circle cx="360" cy="246" r="35" fill="${C.shade}"/>`); dyn((S) => { const a = S('FUEL_CrossFeedSw') > 0 ? 90 : 0; return `<circle cx="360" cy="246" r="30" fill="url(#knob)"/><g transform="rotate(${a} 360 246)"><rect x="350" y="214" width="20" height="64" rx="7" fill="url(#cap)" stroke="${C.shade}"/><path d="M360 218v56" stroke="${C.pointer}" stroke-width="3.6"/></g>`; }); hit(310, 192, 100, 100, flip('FUEL_CrossFeedSw'));
        ln('M84 308V246H322M398 246H636V308M250 246V276H194V308M470 246V276H526V308M302 308V292H418V308', 2.6);
        [['L', 302, 'Ctr', 0], ['R', 418, 'Ctr', 1]].forEach(([t, x, k, i]) => { lamp(x, 330, 86, 34, 'LOW|PRESSURE', C.amber, `FUEL_annunLOWPRESS_${k}_${i}`); toggle(x, 412, `FUEL_Pump${k}Sw_${i}`, [0, 1], { labels: ['OFF', 'ON'], r: 20 }); }); T(360, 416, 'CTR', 16);
        [['AFT', 84, 'Aft', 0], ['FWD', 194, 'Fwd', 0], ['FWD', 526, 'Fwd', 1], ['AFT', 636, 'Aft', 1]].forEach(([t, x, k, i]) => { lamp(x, 330, 86, 34, 'LOW|PRESSURE', C.amber, `FUEL_annunLOWPRESS_${k}_${i}`); toggle(x, 412, `FUEL_Pump${k}Sw_${i}`, [0, 1], { labels: ['OFF', 'ON'], r: 20 }); T(x, 474, t, 16); });
        T(360, 474, 'FUEL PUMPS', 16);

        const y = 498; panel(y, 716, 'ELECTRICAL');
        digits(360, y + 52, 210, 78, () => '', { z: 1 }); // the two rows of the meter
        dyn((S) => ['Top', 'Bottom'].map((k, i) => { const s = S.test ? '88888888' : S.text(`ELEC_MeterDisplay${k}`); return s.trim() ? glow(C.green, `<g class="mono"><text x="360" y="${y + 84 + i * 34}" font-size="25" fill="${C.green}" xml:space="preserve">${esc(s)}</text></g>`) : ''; }).join(''));
        T(360, y + 150, 'DC AMPS   CPS FREQ', 13); T(360, y + 168, 'DC VOLTS   AC AMPS   AC VOLTS', 13);
        rotary(136, y + 140, 32, 'ELEC_DCMeterSelector', [['STBY|PWR', -126, 0], ['BAT|BUS', -84, 1], ['BAT', -46, 2], ['AUX|BAT', -14, 3], ['TR1', 22, 4], ['TR2', 56, 5], ['TR3', 90, 6], ['TEST', 126, 7]], { R: 58, z: 13, label: 'DC' });
        rotary(584, y + 140, 32, 'ELEC_ACMeterSelector', [['STBY|PWR', -120, 0], ['GRD|PWR', -78, 1], ['GEN1', -38, 2], ['APU|GEN', 0, 3], ['GEN2', 38, 4], ['INV', 78, 5], ['TEST', 120, 6]], { R: 58, z: 13, label: 'AC' });
        ['BAT_DISCHARGE', 'TR_UNIT', 'ELEC'].forEach((k, i) => lamp(268 + i * 92, y + 200, 84, 36, { BAT_DISCHARGE: 'BAT|DISCHARGE', TR_UNIT: 'TR UNIT' }[k] || k, C.amber, `ELEC_annun${k}`));
        toggle(136, y + 312, 'ELEC_BatSelector', [0, 1], { labels: ['OFF', 'ON'], label: 'BAT', guard: 'black' }); toggle(270, y + 312, 'ELEC_CabUtilSw', [0, 1], { labels: ['OFF', 'ON'], label: 'CAB/UTIL' }); toggle(408, y + 312, 'ELEC_IFEPassSeatSw', [0, 1], { labels: ['OFF', 'ON'], label: 'IFE/PASS SEAT' });
        toggle(584, y + 312, 'ELEC_StandbyPowerSelector', [0, 1, 2], { labels: ['BAT', 'OFF', 'AUTO'], label: 'STANDBY POWER', guard: 'black' }); lamp(496, y + 372, 92, 34, 'STANDBY|PWR OFF', C.amber, 'ELEC_annunSTANDBY_POWER_OFF');
        [[76, 0], [644, 1]].forEach(([x, i]) => { lamp(x, y + 402, 84, 34, 'DRIVE', C.amber, `ELEC_annunDRIVE_${i}`); toggle(x, y + 474, `ELEC_IDGDisconnectSw_${i}`, [0, 1], { guard: 'red', r: 16 }); T(x, y + 520, `DISCONNECT ${i + 1}`, 13); });
        lamp(242, y + 402, 130, 34, 'GRD POWER|AVAILABLE', C.blue, 'ELEC_annunGRD_POWER_AVAILABLE'); push2(242, y + 474, 'GRD_PWR', 'GRD PWR'); toggle(408, y + 480, 'ELEC_BusTransSw_AUTO', [0, 1], { labels: ['OFF', 'AUTO'], label: 'BUS TRANS', guard: 'black', r: 17 });
        [[96, 0], [624, 1]].forEach(([x, i]) => { lamp(x, y + 548, 104, 32, 'TRANSFER|BUS OFF', C.amber, `ELEC_annunTRANSFER_BUS_OFF_${i}`); lamp(x + (i ? -114 : 114), y + 548, 104, 32, 'SOURCE|OFF', C.amber, `ELEC_annunSOURCE_OFF_${i}`); lamp(x, y + 586, 104, 32, 'GEN OFF|BUS', C.blue, `ELEC_annunGEN_BUS_OFF_${i}`); });
        lamp(360, y + 586, 120, 32, 'APU GEN|OFF BUS', C.blue, 'ELEC_annunAPU_GEN_OFF_BUS');
        [['GEN1', 'GEN 1', 96], ['APU_GEN1', 'APU GEN 1', 278], ['APU_GEN2', 'APU GEN 2', 442], ['GEN2', 'GEN 2', 624]].forEach(([k, t, x]) => push2(x, y + 644, k, t));

        const a = 1222; panel(a, 172, 'APU');
        gauge(110, a + 94, 56, 'APU_EGTNeedle', [['0', 0], ['2', 200], ['4', 400], ['6', 600], ['8', 800], ['10', 1000]], { title: 'EGT', z: 13, minor: 4 });
        [['MAINT', 'MAINT', C.blue], ['LOW OIL|PRESSURE', 'LOW_OIL_PRESSURE', C.amber], ['FAULT', 'FAULT', C.amber], ['OVER|SPEED', 'OVERSPEED', C.amber]].forEach(([t, k, c], i) => lamp(262 + (i % 2) * 122, a + 72 + Math.floor(i / 2) * 50, 112, 40, t, c, `APU_annun${k}`));
        toggle(568, a + 98, 'APU_Selector', [0, 1, 2], { labels: ['OFF', 'ON', 'START'], r: 26, wide: 150, z: 17, high: 44 }); T(486, a + 104, 'APU', 20);

        const e = 1402; panel(e, 318, 'ENGINE START');
        [[160, 0], [560, 1]].forEach(([x, i]) => { rotary(x, e + 176, 48, `ENG_StartSelector_${i}`, [['GRD', -76, 0], ['OFF', -26, 1], ['CONT', 26, 2], ['FLT', 76, 3]], { R: 80, z: 18 }); T(x, e + 66, `${i + 1}`, 22); lamp(x, e + 262, 124, 36, 'START VALVE|OPEN', C.amber, `ENG_StartValve_${i}`); });
        toggle(360, e + 168, 'ENG_IgnitionSelector', [0, 1, 2], { labels: ['IGN L', 'BOTH', 'IGN R'], r: 26, wide: 120, z: 17, high: 44 }); T(360, e + 268, 'START LEVERS ARE ON|THE PEDESTAL PAGE', 13);
      },

      o2() {
        panel(6, 392, 'FLIGHT CONTROL');
        [[78, 0, 'A'], [190, 1, 'B']].forEach(([x, i, t]) => { toggle(x, 124, `FCTL_FltControl_Sw_${i}`, [0, 1, 2], { labels: [i ? 'STBY RUD' : 'STBY RUD', 'OFF', `${t} ON`], guard: 'black', r: 18, z: 13 }); lamp(x, 196, 90, 34, 'LOW|PRESSURE', C.amber, `FCTL_annunFC_LOW_PRESSURE_${i}`); toggle(x, 318, `FCTL_Spoiler_Sw_${i}`, [0, 1], { labels: ['OFF', 'ON'], label: `SPOILER ${t}`, guard: 'black', r: 17 }); });
        T(134, 60, 'FLT CONTROL', 15);
        lamp(320, 78, 92, 36, 'YAW|DAMPER', C.amber, 'FCTL_annunYAW_DAMPER'); toggle(320, 158, 'FCTL_YawDamper_Sw', [0, 1], { labels: ['OFF', 'ON'] });
        toggle(320, 318, 'FCTL_AltnFlaps_Sw_ARM', [0, 1], { labels: ['OFF', 'ARM'], label: 'ALTERNATE FLAPS', guard: 'red', r: 17 }); toggle(436, 318, 'FCTL_AltnFlaps_Control_Sw', [0, 1, 2], { labels: ['UP', 'OFF', 'DOWN'], hold: true });
        [['LOW|QUANTITY', 'LOW_QUANTITY'], ['LOW|PRESSURE', 'LOW_PRESSURE'], ['STBY|RUD ON', 'LOW_STBY_RUD_ON'], ['FEEL DIFF|PRESS', 'FEEL_DIFF_PRESS'], ['SPEED TRIM|FAIL', 'SPEED_TRIM_FAIL'], ['MACH TRIM|FAIL', 'MACH_TRIM_FAIL'], ['AUTO SLAT|FAIL', 'AUTO_SLAT_FAIL']].forEach(([t, k], i) => lamp(i < 3 ? 446 : 634, (i < 3 ? 94 : 94) + (i < 3 ? i : i - 3) * 50, 116, 40, t, C.amber, `FCTL_annun${k}`)); T(446, 62, 'STANDBY HYD', 14);

        const w = 406; panel(w, 214, 'WINDOW / PITOT HEAT');
        [['SIDE', 0], ['FWD', 1], ['FWD', 2], ['SIDE', 3]].forEach(([t, i]) => { const x = 58 + i * 84; lamp(x, w + 56, 74, 26, 'OVERHEAT', C.amber, `ICE_annunOVERHEAT_${i}`); lamp(x, w + 88, 74, 26, 'ON', C.green, `ICE_annunON_${i}`); toggle(x, w + 154, `ICE_WindowHeatSw_${i}`, [0, 1], { labels: ['OFF', 'ON'], r: 18, wide: 80 }); T(x, w + 207, `${i < 2 ? 'L' : 'R'} ${t}`, 12); });
        [['CAPT|PITOT', 'CAPT_PITOT'], ['L ELEV|PITOT', 'L_ELEV_PITOT'], ['L ALPHA|VANE', 'L_ALPHA_VANE'], ['TEMP|PROBE', 'L_TEMP_PROBE'], ['F/O|PITOT', 'FO_PITOT'], ['R ELEV|PITOT', 'R_ELEV_PITOT'], ['R ALPHA|VANE', 'R_ALPHA_VANE'], ['AUX|PITOT', 'AUX_PITOT']].forEach(([t, k], i) => lamp(406 + (i % 4) * 86, w + 58 + Math.floor(i / 4) * 40, 80, 34, t, C.amber, `ICE_annun${k}`));
        toggle(466, w + 162, 'ICE_ProbeHeatSw_0', [0, 1], { labels: ['AUTO', 'ON'], r: 18 }); toggle(620, w + 162, 'ICE_ProbeHeatSw_1', [0, 1], { labels: ['AUTO', 'ON'], r: 18 }); T(543, w + 158, 'PROBE|HEAT', 14); T(420, w + 166, 'A', 16); T(666, w + 166, 'B', 16);

        const i0 = 628; panel(i0, 206, 'ANTI-ICE', 6, 348); panel(i0, 206, 'HYDRAULIC PUMPS', 362, 352);
        [0, 1].forEach((i) => { const x = i ? 122 : 54; lamp(x, i0 + 56, 62, 34, 'VALVE|OPEN', C.blue, valve(`ICE_annunVALVE_OPEN_${i}`)); const c = i ? 304 : 226; lamp(c, i0 + 52, 72, 32, 'COWL|ANTI-ICE', C.amber, `ICE_annunCOWL_ANTI_ICE_${i}`); lamp(c, i0 + 88, 72, 32, 'COWL VALVE|OPEN', C.blue, valve(`ICE_annunCOWL_VALVE_OPEN_${i}`)); toggle(c, i0 + 146, `ICE_EngAntiIceSw_${i}`, [0, 1], { labels: ['OFF', 'ON'], r: 18, wide: 74 }); T(c + (i ? 30 : -30), i0 + 150, i + 1, 15); });
        toggle(88, i0 + 146, 'ICE_WingAntiIceSw', [0, 1], { labels: ['OFF', 'ON'], r: 18 }); T(88, i0 + 95, 'WING', 14); T(265, i0 + 200, 'ENG', 14, 0.8);
        [['ENG 1', 'eng', 0, 408], ['ELEC 2', 'elec', 0, 493], ['ELEC 1', 'elec', 1, 578], ['ENG 2', 'eng', 1, 664]].forEach(([t, k, i, x]) => { if (k === 'elec') lamp(x, i0 + 52, 78, 26, 'OVERHEAT', C.amber, `HYD_annunOVERHEAT_elec_${i}`); lamp(x, i0 + 86, 78, 34, 'LOW|PRESSURE', C.amber, `HYD_annunLOW_PRESS_${k}_${i}`); toggle(x, i0 + 146, `HYD_PumpSw_${k}_${i}`, [0, 1], { labels: ['OFF', 'ON'], r: 18, wide: 80 }); T(x + (x < 500 && k === 'eng' ? 0 : 0), i0 + 201, t, 13); });

        const b = 842; panel(b, 548, 'AIR CONDITIONING / BLEED');
        [['CONT CAB', 'TEMP_CONT', 0], ['FWD CAB', 'TEMP_FWD', 1], ['AFT CAB', 'TEMP_AFT', 2]].forEach(([t, k, i]) => { const x = 70 + i * 104; lamp(x, b + 62, 88, 32, 'ZONE TEMP', C.amber, `AIR_annunZoneTemp_${i}`); knob(x, b + 132, 28, k, { pad: 12 }); T(x, b + 184, t, 14); T(x - 38, b + 168, 'C', 14); T(x + 38, b + 168, 'W', 14); });
        gauge(422, b + 112, 54, 'AIR_TemperatureNeedle', [['0', 0], ['20', 20], ['40', 40], ['60', 60], ['80', 80], ['100', 100]], { title: 'TEMP|°C', z: 12, minor: 2 }); toggle(526, b + 128, 'AIR_TrimAirSwitch', [0, 1], { labels: ['OFF', 'ON'], label: 'TRIM AIR', r: 18 });
        rotary(630, b + 132, 24, 'AIR_TempSourceSelector', [['CONT', -120, 2], ['PASS', -72, 1], ['DUCT', -24, 0], ['RAM', 24, 5], ['PACK R', 72, 4], ['PACK L', 120, 3]], { R: 40, z: 10, label: 'AIR TEMP' });
        ln(`M30 ${b + 200}H690`, 1.4);
        lamp(66, b + 232, 92, 36, 'DUAL|BLEED', C.amber, 'AIR_annunDualBleed'); lamp(174, b + 232, 92, 36, 'RAM DOOR|FULL OPEN', C.blue, 'AIR_annunRamDoorL'); lamp(654, b + 232, 92, 36, 'RAM DOOR|FULL OPEN', C.blue, 'AIR_annunRamDoorR');
        toggle(66, b + 340, 'AIR_RecircFanSwitch_0', [0, 1], { labels: ['OFF', 'AUTO'], label: 'L RECIRC FAN', r: 18 }); toggle(654, b + 340, 'AIR_RecircFanSwitch_1', [0, 1], { labels: ['OFF', 'AUTO'], label: 'R RECIRC FAN', r: 18 });
        gauge(360, b + 274, 58, 'AIR_DuctPress_0', [['0', 0], ['20', 20], ['40', 40], ['60', 60], ['80', 80]], { title: 'DUCT|PRESS', z: 13, minor: 4, needles: ['AIR_DuctPress_0', 'AIR_DuctPress_1'] });
        toggle(204, b + 338, 'AIR_PackSwitch_0', [0, 1, 2], { labels: ['OFF', 'AUTO', 'HIGH'], label: 'L PACK', r: 20 }); toggle(516, b + 338, 'AIR_PackSwitch_1', [0, 1, 2], { labels: ['OFF', 'AUTO', 'HIGH'], label: 'R PACK', r: 20, side: -1 }); T(360, b + 364, 'ISOLATION VALVE', 14); toggle(360, b + 412, 'AIR_IsolationValveSwitch', [0, 1, 2], { labels: ['CLOSE', 'AUTO', 'OPEN'], r: 18, high: 26 });
        [['PACK', 'PackTripOff'], ['WING-BODY|OVERHEAT', 'WingBodyOverheat'], ['BLEED|TRIP OFF', 'BleedTripOff']].forEach(([t, k], r) => [0, 1].forEach((i) => lamp(i ? 516 : 204, b + 412 + r * 40, 100, 34, t, C.amber, `AIR_annun${k}_${i}`)));
        toggle(76, b + 458, 'AIR_BleedAirSwitch_0', [0, 1], { labels: ['OFF', 'ON'], label: 'BLEED 1', r: 20 }); toggle(644, b + 458, 'AIR_BleedAirSwitch_1', [0, 1], { labels: ['OFF', 'ON'], label: 'BLEED 2', r: 20 }); toggle(300, b + 498, 'AIR_APUBleedAirSwitch', [0, 1], { labels: ['', ''], r: 18, high: 24, wide: 80 }); T(300, b + 470, 'OFF', 13); T(300, b + 538, 'ON', 13); T(348, b + 502, 'APU', 14);
        btn(424, b + 482, 72, 44, 'TRIP|RESET', push('OH_BLEED_TRIP_RESET_BUTTON'), { z: 14 }); btn(424, b + 432, 72, 40, 'OVHT|TEST', push('OH_WING_BODY_OVERHEAT_TEST_PUSH', { momentary: true }), { z: 13 });

        const p = 1398; panel(p, 322, 'CABIN PRESSURIZATION');
        [['AUTO FAIL', 'AUTO_FAIL', C.amber], ['OFF SCHED|DESCENT', 'OFFSCHED_DESCENT', C.amber], ['ALTN', 'ALTN', C.green], ['MANUAL', 'MANUAL', C.green]].forEach(([t, k, c], i) => lamp(76 + i * 122, p + 62, 112, 36, t, c, `AIR_annun${k}`));
        const alt = (k) => (S) => (S.test ? '88888' : S.text(k).trim());
        T(110, p + 106, 'FLT ALT', 15); digits(110, p + 114, 140, 50, alt('AIR_DisplayFltAlt'), { z: 30 }); knob(226, p + 140, 28, 'AIR_DisplayFltAlt'); T(110, p + 194, 'LAND ALT', 15); digits(110, p + 202, 140, 50, alt('AIR_DisplayLandAlt'), { z: 30 }); knob(226, p + 228, 28, 'AIR_DisplayLandAlt');
        rotary(352, p + 222, 34, 'AIR_PressurizationModeSelector', [['AUTO', -55, 0], ['ALTN', 0, 1], ['MAN', 55, 2]], { R: 60, z: 16 }); T(352, p + 278, 'MODE', 14);
        [['CLOSE', 0], ['OPEN', 2]].forEach(([t, v], i) => btn(480, p + 128 + i * 82, 92, 66, t, { do: 'spring', name: 'AIR_OutflowValveSwitch', value: v, rest: 1 }, { z: 17 })); T(480, p + 298, 'OUTFLOW VALVE|HOLD TO MOVE', 12);
        gauge(630, p + 104, 54, 'AIR_CabinAltNeedle', [['0', 0], ['5', 5], ['10', 10], ['20', 20], ['30', 30], ['40', 40]], { title: 'CAB ALT', z: 12, needles: ['AIR_CabinAltNeedle', 'AIR_CabinDPNeedle'], pos: (v) => { const k = v > 60 ? v / 1000 : v; return k <= 10 ? k / 20 : 0.5 + (k - 10) / 60; } });
        gauge(630, p + 236, 54, 'AIR_CabinVSNeedle', [['4', -4], ['2', -2], ['1', -1], ['0', 0], ['1', 1], ['2', 2], ['4', 4]], { from: 112, sweep: 316, title: '', z: 12, pos: (v) => { const k = Math.abs(v) > 6 ? v / 1000 : v; return 0.5 + (Math.sign(k) * Math.sqrt(Math.min(4, Math.abs(k)) / 4)) / 2; } });
        T(630, p + 310, 'CABIN CLIMB', 12); T(168, p + 300, 'CABIN ALTITUDE HORN', 13); btn(296, p + 284, 100, 28, 'CUTOUT', push('OH_CAB_ALT_HORN_CUTOUT_BUTTON'), { z: 13 });
      },

      o3() {
        panel(6, 420, 'EXTERIOR LIGHTS');
        const L = (x, y, name, label, o = {}) => toggle(x, y, name, [0, 1], { labels: ['OFF', 'ON'], label, r: 23, wide: 104, high: 44, ...o });
        T(134, 66, 'LANDING RETRACTABLE', 14); toggle(76, 140, 'LTS_LandingLtRetractableSw_0', [0, 1, 2], { labels: ['RETRACT', 'EXT', 'ON'], r: 22 }); toggle(192, 140, 'LTS_LandingLtRetractableSw_1', [0, 1, 2], { labels: ['RETRACT', 'EXT', 'ON'], r: 22 });
        T(362, 66, 'LANDING FIXED', 14); L(308, 140, 'LTS_LandingLtFixedSw_0'); L(416, 140, 'LTS_LandingLtFixedSw_1'); T(588, 66, 'RUNWAY TURNOFF', 14); L(534, 140, 'LTS_RunwayTurnoffSw_0'); L(642, 140, 'LTS_RunwayTurnoffSw_1'); [76, 192, 308, 416, 534, 642].forEach((x, i) => T(x - 34, 146, i % 2 ? 'R' : 'L', 16));
        L(66, 322, 'LTS_TaxiSw', 'TAXI', { wide: 96 }); L(172, 322, 'LTS_LogoSw', 'LOGO', { wide: 96 }); toggle(300, 322, 'LTS_PositionSw', [2, 1, 0], { labels: ['STROBE &amp; STEADY', 'OFF', 'STEADY'], label: 'POSITION', r: 23, wide: 120, high: 44 }); L(432, 322, 'LTS_AntiCollisionSw', 'ANTI|COLLISION', { wide: 96 }); L(540, 322, 'LTS_WingSw', 'WING', { wide: 96 }); L(646, 322, 'LTS_WheelWellSw', 'WHEEL|WELL', { wide: 96 });

        const s = 434; panel(s, 336, 'CABIN AND COCKPIT');
        lamp(84, s + 54, 108, 28, 'NOT ARMED', C.amber, 'LTS_annunEmerNOT_ARMED'); toggle(84, s + 160, 'LTS_EmerExitSelector', [0, 1, 2], { labels: ['OFF', 'ARMED', 'ON'], label: 'EMER EXIT LIGHTS', guard: 'black', r: 19 }); toggle(226, s + 150, 'COMM_NoSmokingSelector', [0, 1], { labels: ['OFF', 'AUTO'], label: 'CHIME', r: 21 }); toggle(352, s + 150, 'COMM_FastenBeltsSelector', [0, 1, 2], { labels: ['OFF', 'AUTO', 'ON'], label: 'FASTEN BELTS', r: 21 });
        T(525, s + 54, 'EQUIP COOLING', 15); [['SUPPLY', 'Supply', 470], ['EXHAUST', 'Exhaust', 580]].forEach(([t, k, x]) => { toggle(x, s + 138, `AIR_EquipCooling${k}NORM`, [1, 0], { labels: ['NORM', 'ALTN'], label: t, r: 19 }); lamp(x, s + 204, 72, 28, 'OFF', C.amber, `AIR_annunEquipCooling${k}OFF`); });
        toggle(666, s + 138, 'LTS_DomeWhiteSw', [0, 1, 2], { labels: ['DIM', 'OFF', 'BRIGHT'], label: 'DOME', r: 19, side: -1, wide: 84 });
        rotary(96, s + 278, 26, 'OH_WiperLSelector', [['PARK', -72, 0], ['INT', -24, 1], ['LOW', 24, 2], ['HIGH', 72, 3]], { R: 46, z: 13 }); T(96, s + 326, 'L WIPER', 14); rotary(252, s + 278, 26, 'OH_WiperRSelector', [['PARK', -72, 0], ['INT', -24, 1], ['LOW', 24, 2], ['HIGH', 72, 3]], { R: 46, z: 13 }); T(252, s + 326, 'R WIPER', 14);
        btn(390, s + 256, 100, 58, 'ATTEND', push('OH_ATTND_CALL_SWITCH'), { z: 17 }); btn(502, s + 256, 100, 58, 'GRD CALL', push('OH_GRND_CALL_SWITCH'), { z: 17 }); lamp(628, s + 268, 110, 30, 'CALL', C.blue, 'COMM_annunCALL'); lamp(628, s + 304, 110, 30, 'PA IN USE', C.white, 'COMM_annunPA_IN_USE');

        const r = 778; panel(r, 392, 'IRS');
        win(232, r + 48, 350, 58); dyn((S) => { const a = S.test ? '888888' : S.text('IRS_DisplayLeft').trim(), b = S.test ? '8888888' : S.text('IRS_DisplayRight').trim(); return a || b ? glow(C.digit, `<text x="146" y="${r + 90}" font-size="28" fill="${C.digit}" class="seg">${esc(a)}</text><text x="318" y="${r + 90}" font-size="28" fill="${C.digit}" class="seg">${esc(b)}</text>`) : ''; });
        rotary(130, r + 208, 32, 'IRS_DisplaySelector', [['TEST', -80, 0], ['TK/GS', -40, 1], ['PPOS', 0, 2], ['WIND', 40, 3], ['HDG/STS', 80, 4]], { R: 56, z: 13 }); T(130, r + 262, 'DSPL SEL', 14); toggle(300, r + 200, 'IRS_SysDisplay_R', [0, 1], { labels: ['L', 'R'], label: 'SYS DSPL', r: 20, wide: 90 });
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'ENT', '0', 'CLR'].forEach((k, i) => btn(478 + (i % 3) * 86, r + 46 + Math.floor(i / 3) * 58, 76, 48, { 2: '2 N', 4: '4 W', 6: '6 E', 8: '8 S' }[k] || k, push(`ISDU_KBD_${k}`), { z: 18 }));
        [[100, 0, 'L'], [270, 1, 'R']].forEach(([x, i, t]) => { rotary(x, r + 332, 26, `IRS_ModeSelector_${i}`, [['OFF', -72, 0], ['ALIGN', -26, 1], ['NAV', 26, 2], ['ATT', 72, 3]], { R: 46, z: 13, hold: true }); T(x, r + 380, `${t} (HOLD)`, 13); });
        [0, 1].forEach((i) => ['ALIGN', 'ON_DC', 'FAULT', 'DC_FAIL'].forEach((k, j) => lamp(396 + j * 86, r + 306 + i * 44, 80, 34, k.replace('_', ' '), k === 'ALIGN' ? C.white : C.amber, `IRS_annun${k}_${i}`)));

        const d = 1178; panel(d, 190, 'DISPLAY SOURCES');
        [['VHF NAV', 'NAVDIS_VHFNavSelector', 'BOTH|ON 1', 'BOTH|ON 2'], ['IRS', 'NAVDIS_IRSSelector', 'BOTH|ON L', 'BOTH|ON R'], ['FMC', 'NAVDIS_FMCSelector', 'BOTH|ON L', 'BOTH|ON R'], ['SOURCE', 'NAVDIS_SourceSelector', 'ALL|ON 1', 'ALL|ON 2'], ['CONTROL PNL', 'NAVDIS_ControlPaneSelector', 'BOTH|ON 1', 'BOTH|ON 2']].forEach(([t, k, a, b], i) => { const x = 80 + i * 140; rotary(x, d + 122, 27, k, [[a, -52, 0], [k.includes('Source') ? 'AUTO' : 'NORMAL', 0, 1], [b, 52, 2]], { R: 46, z: 11 }); T(x, d + 172, t, 15); });

        const o = 1376; panel(o, 156, 'DOORS');
        [['FWD|ENTRY', 'FWD_ENTRY'], ['LEFT FWD|OVERWING', 'LEFT_FWD_OVERWING'], ['LEFT AFT|OVERWING', 'LEFT_AFT_OVERWING'], ['AFT|ENTRY', 'AFT_ENTRY'], ['AIRSTAIR', 'AIRSTAIR'], ['EQUIP', 'EQUIP'], ['FWD|SERVICE', 'FWD_SERVICE'], ['RIGHT FWD|OVERWING', 'RIGHT_FWD_OVERWING'], ['RIGHT AFT|OVERWING', 'RIGHT_AFT_OVERWING'], ['AFT|SERVICE', 'AFT_SERVICE'], ['FWD|CARGO', 'FWD_CARGO'], ['AFT|CARGO', 'AFT_CARGO']].forEach(([t, k], i) => lamp(72 + (i % 6) * 115.2, o + 66 + Math.floor(i / 6) * 48, 104, 40, t, C.amber, `DOOR_annun${k}`));

        const f = 1540; panel(f, 180, 'AFT OVERHEAD');
        [['MACH 1', 'OH_WARNING_TEST_MACH_IAS_1_PUSH'], ['MACH 2', 'OH_WARNING_TEST_MACH_IAS_2_PUSH'], ['STALL 1', 'OH_WARNING_TEST_STALL_1_PUSH'], ['STALL 2', 'OH_WARNING_TEST_STALL_2_PUSH'], ['CVR', 'OH_CVR_TEST'], ['TAT', 'OH_ICE_TAT_TEST']].forEach(([t, k], i) => btn(64 + (i % 3) * 92, f + 42 + Math.floor(i / 3) * 60, 82, 50, t, push(k, { momentary: true }), { z: 16 })); T(156, f + 174, 'HOLD TO TEST', 12);
        [[344, 0], [430, 1]].forEach(([x, i]) => { lamp(x, f + 56, 76, 30, 'ALTN', C.amber, `ENG_annunALTN_${i}`); toggle(x, f + 128, `ENG_EECSwitch_${i}`, [0, 1], { guard: 'black', r: 16, wide: 80, high: 26 }); T(x, f + 174, `EEC ${i + 1}`, 13); });
        lamp(530, f + 56, 92, 30, 'PASS OXY ON', C.amber, 'OXY_annunPASS_OXY_ON'); toggle(530, f + 128, 'OXY_SwNormal', [1, 0], { guard: 'red', r: 16, high: 26 }); T(530, f + 174, 'PASS OXYGEN', 13); lamp(640, f + 56, 92, 30, 'OFF', C.amber, 'FLTREC_annunOFF'); toggle(640, f + 128, 'FLTREC_SwNormal', [0, 1], { guard: 'black', r: 16, high: 26 }); T(640, f + 174, 'FLT RECORDER', 13);
      },

      fwd() {
        panel(6, 210, '');
        [['A/P', 'AP', 'DSP_CPT_AP_RESET_SWITCH'], ['A/T', 'AT', 'DSP_CPT_AT_RESET_SWITCH']].forEach(([t, k, ev], i) => lamp(76 + i * 116, 62, 104, 58, `${t}|P/RST`, (S) => (S(`MAIN_annun${k}_0`) > 0 || S.test ? C.red : C.amber), (S) => S(`MAIN_annun${k}_0`) + S(`MAIN_annun${k}_Amber_0`) > 0, push(ev)));
        lamp(308, 62, 104, 58, 'FMC|P/RST', C.amber, 'MAIN_annunFMC_0', push('DSP_CPT_FMC_RESET_SWITCH')); lamp(440, 62, 128, 58, 'BELOW G/S|P-INHIBIT', C.amber, 'MAIN_annunBELOW_GS_0', push('DSP_CPT_BELOW_GS_INHIBIT_SWITCH')); lamp(604, 62, 152, 58, 'CABIN|ALTITUDE', C.red, 'MAIN_annunCABIN_ALTITUDE');
        lamp(108, 144, 168, 44, 'SPEED BRAKE|ARMED', C.green, 'MAIN_annunSPEEDBRAKE_ARMED'); lamp(288, 144, 168, 44, 'SPEED BRAKE|DO NOT ARM', C.amber, 'MAIN_annunSPEEDBRAKE_DO_NOT_ARM'); lamp(456, 144, 144, 44, 'STAB OUT|OF TRIM', C.amber, 'MAIN_annunSTAB_OUT_OF_TRIM'); lamp(614, 144, 144, 44, 'TAKEOFF|CONFIG', C.red, 'MAIN_annunTAKEOFF_CONFIG');
        T(170, 198, 'TAP A LIGHT TO RESET IT', 12); lamp(456, 186, 144, 28, 'SPEEDBRAKES EXTENDED', C.amber, 'MAIN_annunSPEEDBRAKE_EXTENDED');

        const a = 224; panel(a, 356, 'ENGINE DISPLAY AND AUTOBRAKE');
        rotary(110, a + 148, 34, 'MAIN_N1SetSelector', [['2', -100, 0], ['1', -34, 1], ['AUTO', 34, 2], ['BOTH', 100, 3]], { R: 60, z: 17, label: 'N1 SET' });
        rotary(306, a + 148, 34, 'MAIN_SpdRefSelector', [['SET', -120, 0], ['AUTO', -80, 1], ['V1', -40, 2], ['VR', 0, 3], ['WT', 40, 4], ['VREF', 80, 5], ['BUG', 120, 6]], { R: 58, z: 14, label: 'SPD REF' });
        toggle(464, a + 148, 'MAIN_FuelFlowSelector', [0, 1, 2], { labels: ['RESET', 'RATE', 'USED'], label: 'FUEL FLOW', r: 21, wide: 100 });
        btn(604, a + 50, 126, 42, 'ENG', push('MPM_MFD_ENG_BUTTON'), { z: 18 }); btn(604, a + 102, 126, 42, 'SYS', push('MPM_MFD_SYS_BUTTON'), { z: 18 }); btn(604, a + 154, 126, 42, 'C/R', push('MPM_MFD_C_R_BUTTON'), { z: 18 }); T(604, a + 214, 'MFD', 14);
        rotary(306, a + 298, 34, 'MAIN_AutobrakeSelector', [['RTO', -100, 0], ['OFF', -60, 1], ['1', -20, 2], ['2', 20, 3], ['3', 60, 4], ['MAX', 100, 5]], { R: 58, z: 17 }); T(306, a + 350, 'AUTO BRAKE', 14); lamp(108, a + 278, 150, 44, 'AUTO BRAKE|DISARM', C.amber, 'MAIN_annunAUTO_BRAKE_DISARM'); lamp(108, a + 328, 150, 34, 'ANTISKID INOP', C.amber, 'MAIN_annunANTI_SKID_INOP');
        gauge(464, a + 292, 48, 'MAIN_BrakePressNeedle', [['0', 0], ['1', 1], ['2', 2], ['3', 3], ['4', 4]], { title: 'BRAKE|PRESS', z: 13, minor: 2, pos: (v) => (v > 10 ? v / 4000 : v / 4) });
        toggle(604, a + 304, 'MAIN_NoseWheelSteeringSwNORM', [0, 1], { labels: ['ALT', 'NORM'], label: 'NOSE WHEEL STEERING', guard: 'black', r: 16 });

        const g0 = 588; panel(g0, 580, '');
        gauge(170, g0 + 164, 118, 'MAIN_TEFlapsNeedle_0', [['UP', 0], ['1', 1], ['2', 2], ['5', 5], ['10', 10], ['15', 15], ['25', 25], ['30', 30], ['40', 40]], { from: -90, sweep: 270, title: 'FLAPS', z: 21, needles: ['MAIN_TEFlapsNeedle_0', 'MAIN_TEFlapsNeedle_1'], pos: (v) => { const f = [0, 1, 2, 5, 10, 15, 25, 30, 40]; for (let i = 1; i < f.length; i++) if (v <= f[i]) return (i - 1 + (v - f[i - 1]) / (f[i] - f[i - 1])) / 8; return 1; } });
        lamp(170, g0 + 326, 180, 42, 'LE FLAPS|TRANSIT', C.amber, 'MAIN_annunLE_FLAPS_TRANSIT'); lamp(170, g0 + 376, 180, 42, 'LE FLAPS|EXT', C.green, 'MAIN_annunLE_FLAPS_EXT');
        T(170, g0 + 432, 'GROUND PROXIMITY', 15); [['FLAP', 'Flap'], ['GEAR', 'Gear'], ['TERR', 'Terr']].forEach(([t, k], i) => { const x = 58 + i * 82; toggle(x, g0 + 494, `GPWS_${k}InhibitSw_NORM`, [0, 1], { guard: 'black', r: 15, wide: 78, high: 26 }); T(x, g0 + 456, t, 13); T(x, g0 + 534, 'NORM', 12); }); btn(314, g0 + 474, 74, 56, 'SYS|TEST', push('GPWS_SYS_TEST_BTN', { momentary: true }), { z: 14 }); lamp(314, g0 + 448, 74, 26, 'INOP', C.amber, 'GPWS_annunINOP'); T(170, g0 + 562, 'HOLD A SWITCH TO INHIBIT ITS WARNING', 12);
        [['NOSE', 'GEAR', 1, 512, 0], ['LEFT', 'GEAR', 0, 430, 100], ['RIGHT', 'GEAR', 2, 594, 100]].forEach(([p, q, i, x, dy]) => { lamp(x, g0 + 54 + dy, 140, 42, `${p}|${q}`, C.red, `MAIN_annunGEAR_transit_${i}`); lamp(x, g0 + 100 + dy, 140, 42, `${p}|${q}`, C.green, `MAIN_annunGEAR_locked_${i}`); });
        lever(512, 'MAIN_GearLever', [['UP', g0 + 262, 0], ['OFF', g0 + 366, 1], ['DN', g0 + 470, 2]], { w: 104, face: (x, y) => `<rect x="${x - 9}" y="${y}" width="18" height="${g0 + 500 - y}" fill="url(#lev)" opacity=".9"/><circle cx="${x}" cy="${y}" r="44" fill="${mix('#e9e9e4', '#4d4438', n)}" stroke="${C.shade}" stroke-width="4"/><circle cx="${x}" cy="${y}" r="30" fill="none" stroke="${mix('#a4a8a8', '#241f19', n)}" stroke-width="6"/><circle cx="${x}" cy="${y}" r="10" fill="url(#ball)"/>` });
        T(512, g0 + 552, 'LANDING GEAR', 17);

        const d = 1176; panel(d, 280, 'CAPTAIN DISPLAYS AND LIGHTS');
        rotary(134, d + 146, 36, 'MAIN_MainPanelDUSel_0', [['OUTBD|PFD', -88, 0], ['NORM', -40, 1], ['INBD|ENG PRI', 0, 2], ['INBD|PFD', 44, 3], ['INBD|MFD', 90, 4]], { R: 62, z: 13 }); T(134, d + 206, 'MAIN PANEL DUs', 15);
        rotary(362, d + 146, 36, 'MAIN_LowerDUSel_0', [['ENG|PRI', -55, 0], ['NORM', 0, 1], ['ND', 55, 2]], { R: 62, z: 15 }); T(362, d + 206, 'LOWER DU', 15);
        toggle(500, d + 146, 'MAIN_LightsSelector', [0, 1, 2], { labels: ['TEST', 'BRT', 'DIM'], label: 'LIGHTS', r: 23 }); toggle(630, d + 146, 'MAIN_DisengageTestSelector_0', [0, 1, 2], { labels: ['1', '', '2'], label: 'DISENGAGE|LIGHT TEST', r: 23 });
        T(200, d + 244, 'THE LIGHTS SWITCH IN TEST LIGHTS EVERY LAMP', 12);
        const k = 1464; panel(k, 256, 'PANEL LIGHTS');
        [['OVERHEAD', 'LTS_OvereadPanelKnob'], ['MAIN PANEL', 'LTS_MainPanelKnob_0'], ['PEDESTAL', 'LTS_PedPanelKnob']].forEach(([t, v], i) => { const x = 130 + i * 230; add(`<circle cx="${x}" cy="${k + 129}" r="58" fill="${C.shade}" opacity=".7"/>`); dyn((S) => pointer(x, k + 126, 50, -140 + 280 * Math.min(1, S(v) / 150))); hit(x - 80, k + 50, 160, 160, { do: 'turn', name: v }); T(x - 62, k + 192, 'OFF', 14); T(x + 62, k + 192, 'BRT', 14); T(x, k + 220, t, 17); });
      },

      ped() {
        const y0 = 6; panel(y0, 560, ''); T(150, 44, 'SPEED BRAKE', 18); T(586, 44, 'FLAP', 18);
        lever(116, 'SPEEDBRAKE', [['DOWN', 96, 0], ['ARMED', 200, 100], ['50%', 316, 250], ['FLT DET', 424, 337], ['UP', 520, 400]], { slide: true, w: 92 });
        lever(560, 'FLAPS', [['UP', 88, 0], ['1', 142, 1], ['2', 196, 2], ['5', 250, 5], ['10', 304, 10], ['15', 358, 15], ['25', 412, 25], ['30', 466, 30], ['40', 520, 40]], { w: 92 });
        [['1', 0, 306], ['2', 1, 424]].forEach(([t, i, x]) => { add(`<rect x="${x - 34}" y="330" width="68" height="178" rx="8" fill="#060606" stroke="${C.shade}" stroke-width="5"/>`); dyn((S) => { const y = S(`ENG_StartLever_${i}`) > 0 ? 346 : 442; return `<rect x="${x - 26}" y="${y}" width="52" height="52" rx="12" fill="url(#lvh)" stroke="${C.shade}" stroke-width="2"/><circle cx="${x}" cy="${y + 26}" r="13" fill="url(#ball)"/>`; }); T(x, 320, `ENG ${t}`, 16); hit(x - 52, 318, 104, 204, flip(`ENG_StartLever_${i}`, { hold: true })); });
        T(365, 372, 'IDLE', 14); T(365, 474, 'CUT|OFF', 14); T(365, 534, 'START LEVERS (HOLD)', 14);
        btn(306, 72, 100, 66, 'TO/GA', push('CONTROL_STAND_TOGA1_SWITCH'), { z: 19 }); btn(424, 72, 100, 66, 'A/T|DISENGAGE', push('CONTROL_STAND_AT1_DISENGAGE_SWITCH'), { z: 14 }); btn(365, 156, 218, 48, 'GEAR HORN CUTOUT', push('CONTROL_STAND_HORN_CUTOUT_SWITCH'), { z: 16 });
        add(`<circle cx="306" cy="256" r="13" fill="#0b0c0d" stroke="${C.shade}" stroke-width="4"/>`); dyn((S) => (lit('PARKING_BRAKE')(S) ? glow(C.red, `<circle cx="306" cy="256" r="10" fill="${C.red}"/>`) : '')); T(306, 292, 'PARKING BRAKE', 14); guardKey(424, 228, 100, 58, 'SET /|RELEASE', flip('PARKING_BRAKE'), { z: 14 });

        const f = 574; panel(f, 520, 'OVERHEAT / FIRE PROTECTION');
        [[0, 78], [1, 642]].forEach(([i, x]) => { lamp(x, f + 62, 112, 36, `ENG ${i + 1}|OVERHEAT`, C.amber, `FIRE_annunENG_OVERHEAT_${i}`); toggle(x, f + 156, `FIRE_OvhtDetSw_${i}`, [0, 1, 2], { labels: ['A', 'NORMAL', 'B'], label: 'OVHT DET', r: 19, side: i ? -1 : 1, z: 13 }); });
        [['WHEEL|WELL', 'WHEEL_WELL', C.red], ['FAULT', 'FAULT', C.amber], ['APU DET|INOP', 'APU_DET_INOP', C.amber]].forEach(([t, k, c], i) => lamp(214, f + 62 + i * 46, 108, 38, t, c, `FIRE_annun${k}`));
        [['APU BOTTLE|DISCHARGE', 'APU_BOTTLE_DISCHARGE'], ['L BOTTLE|DISCHARGE', 'BOTTLE_DISCHARGE_0'], ['R BOTTLE|DISCHARGE', 'BOTTLE_DISCHARGE_1']].forEach(([t, k], i) => lamp(506, f + 62 + i * 46, 108, 38, t, C.amber, `FIRE_annun${k}`));
        btn(360, f + 46, 130, 52, 'BELL CUTOUT', push('FIRE_BELL_CUTOUT_SWITCH'), { z: 17 }); T(360, f + 118, 'TEST', 15); [['FAULT|INOP', 0], ['OVHT|FIRE', 2]].forEach(([t, v], i) => btn(322 + i * 76, f + 128, 66, 52, t, { do: 'spring', name: 'FIRE_DetTestSw', value: v, rest: 1 }, { z: 13 }));
        [['FIRE_1', 'ENGINE_1', 0, 130, '1'], ['FIRE_APU', 'APU', 1, 360, 'APU'], ['FIRE_2', 'ENGINE_2', 2, 590, '2']].forEach(([name, ev, i, x, t]) => {
          const y = f + 226;
          add(`<rect x="${x - 86}" y="${y - 8}" width="172" height="104" rx="8" fill="#0a0a0a" stroke="${C.shade}" stroke-width="4"/>`);
          dyn((S) => { const out = S(name) > 0, hot = S(`FIRE_HandleIlluminated_${i}`) > 0 || S.test, s = `<g transform="translate(${x} ${y + 44}) scale(${out ? 1.07 : 1})"><rect x="-76" y="-40" width="152" height="80" rx="16" fill="${hot ? '#ff3b2f' : mix('#c0322a', '#5a120e', n)}" stroke="${C.shade}" stroke-width="3"/><text y="16" font-size="44" font-weight="700" fill="${hot ? '#fff' : mix('#fff3ee', '#ff9f92', n)}">${t}</text></g>`; return hot ? glow(C.red, s) : s; });
          hit(x - 88, y - 10, 176, 108, flip(name, { hold: true }));
          if (i === 1) btn(x, y + 112, 166, 50, 'DISCHARGE', push(`FIRE_HANDLE_${ev}_BOTTOM`, { hold: true }), { z: 15 }); else [['L', false, -44], ['R', true, 44]].forEach(([d, right, dx]) => btn(x + dx, y + 112, 78, 50, `DISCH ${d}`, push(`FIRE_HANDLE_${ev}_BOTTOM`, { hold: true, right }), { z: 14 }));
        });
        T(360, f + 412, 'HOLD A HANDLE TO PULL IT OR PUSH IT BACK. DISCHARGE WORKS ONCE IT IS OUT.', 13);
        T(110, f + 462, 'EXTINGUISHER|TEST', 15); [['1', 0], ['2', 2]].forEach(([t, v], i) => btn(214 + i * 82, f + 436, 72, 56, t, { do: 'spring', name: 'FIRE_ExtinguisherTestSw', value: v, rest: 1 }, { z: 20 })); ['L', 'R', 'APU'].forEach((t, i) => lamp(400 + i * 104, f + 464, 92, 44, t, C.green, `FIRE_annunExtinguisherTest_${i}`));

        const c = 1102; panel(c, 262, 'CARGO FIRE');
        [['FWD', 0, 'FWD'], ['AFT', 1, 'AFT']].forEach(([t, i, k]) => { const x = 84 + i * 116; lamp(x, c + 62, 104, 38, t, C.red, `CARGO_annun${t}`); toggle(x, c + 160, `CARGO_DetSelect_${i}`, [0, 1, 2], { labels: ['A', 'NORM', 'B'], label: i ? '' : '', r: 18 }); lamp(x, c + 222, 90, 30, 'EXT', C.green, `CARGO_annunExtTest_${i}`); });
        T(142, c + 100, 'DET SELECT', 14); [['FWD', 0], ['AFT', 1]].forEach(([t, i]) => { const x = 316 + i * 112; dyn((S) => { const o = S(`CARGO_ArmedSw_${i}`) > 0; return `<rect x="${x - 48}" y="${c + 60}" width="96" height="64" rx="6" fill="#0b0c0d" stroke="${C.shade}" stroke-width="4"/>${word(x, c + 98, 'ARMED', 18, o ? C.white : C.ghost, 0.88, ' font-weight="700"')}`; }); T(x, c + 148, `${t} ARM`, 15); hit(x - 54, c + 52, 108, 106, flip(`CARGO_ArmedSw_${i}`, { hold: true })); });
        lamp(372, c + 192, 196, 38, 'DETECTOR FAULT', C.amber, 'CARGO_annunDETECTOR_FAULT'); btn(584, c + 58, 170, 62, 'TEST', push('CARGO_FIRE_TEST_SWITCH', { momentary: true }), { z: 19 }); btn(584, c + 142, 170, 80, 'DISCH|(HOLD)', push('CARGO_FIRE_DISC_SWITCH', { hold: true }), { z: 18, fill: mix('#8e1f18', '#2c0705', n) });

        const t0 = 1372; panel(t0, 348, 'TRIM, DOOR AND CUTOUTS');
        T(140, t0 + 62, 'STAB TRIM CUTOUT', 15); [['MAIN ELECT', 'TRIM_StabTrimMainElecSw_NORMAL', 80], ['AUTO PILOT', 'TRIM_StabTrimAutoPilotSw_NORMAL', 200]].forEach(([t, k, x]) => { toggle(x, t0 + 144, k, [1, 0], { labels: ['NORMAL', 'CUTOUT'], guard: 'black', r: 19 }); T(x, t0 + 214, t, 14); });
        T(140, t0 + 246, 'STAB TRIM', 14); toggle(140, t0 + 286, 'TRIM_StabTrimSw_NORMAL', [0, 1], { guard: 'black', r: 15, high: 24, wide: 120 }); T(72, t0 + 280, 'OVERRIDE', 13); T(212, t0 + 300, 'NORMAL', 13);
        const spring = (x, y, w, h, t, name, by) => btn(x, y, w, h, t, { do: 'step', name, by }, { z: 18 });
        T(374, t0 + 62, 'AILERON', 15); spring(328, t0 + 74, 82, 74, 'LEFT', 'AILERON_TRIM', -1); spring(420, t0 + 74, 82, 74, 'RIGHT', 'AILERON_TRIM', 1); T(374, t0 + 184, 'RUDDER', 15); knob(374, t0 + 246, 46, 'RUDDER_TRIM'); T(312, t0 + 300, 'NOSE L', 14); T(436, t0 + 300, 'NOSE R', 14);
        rotary(592, t0 + 158, 44, 'PED_FltDkDoorSel', [['UNLKD', -60, 0], ['AUTO', 0, 2], ['DENY', 60, 3]], { R: 74, z: 17 }); T(592, t0 + 62, 'FLT DK DOOR', 16);
        btn(592, t0 + 238, 180, 64, 'STALL WARNING|TEST 1', push('OH_WARNING_TEST_STALL_1_PUSH', { momentary: true }), { z: 15 });
      },

      rad() {
        const radio = (y, k, name, z) => {
          panel(y, 232, ''); T(360, y + 28, `${name} ${k}`, 19);
          T(150, y + 34, 'ACTIVE', 15); digits(150, y + 44, 230, 72, freq(`${name === 'VHF' ? 'COM' : 'NAV'}${k}_ACT`, name === 'VHF' ? 3 : 2), { z: 42 }); T(570, y + 34, 'STANDBY', 15); digits(570, y + 44, 230, 72, freq(`${name === 'VHF' ? 'COM' : 'NAV'}${k}_STBY`, name === 'VHF' ? 3 : 2), { z: 42 });
          const id = `${name === 'VHF' ? 'COM' : 'NAV'}${k}`; btn(360, y + 46, 124, 70, '', push(`${id}_SWAP`)); ln(`M326 ${y + 72}h66l-12-10M394 ${y + 90}h-66l12 10`, 4); T(150, y + 158, 'TURN OR TAP|THE SIDES', 13);
          [['MHZ', 470], ['KHZ', 622]].forEach(([t, x]) => { knob(x, y + 174, 40, `${id}_${t}`, { read: `${id}_STBY`, per: t === 'MHZ' ? 20 : 720, pad: 16 }); T(x - 70, y + 180, t, 15); });
          btn(270, y + 140, 92, 64, 'TEST', push(`${id}_TEST_SWICTH`, { momentary: true }), { z: 17 });
        };
        radio(6, 1, 'VHF'); radio(246, 2, 'VHF'); radio(486, 1, 'NAV'); radio(726, 2, 'NAV');
        const a = 966; panel(a, 372, 'AUDIO CONTROL PANEL'); T(360, a + 56, 'MIC SELECTOR', 14);
        ['VHF1', 'VHF2', 'VHF3', 'HF1', 'HF2', 'FLT', 'SVC', 'PA'].forEach((t, i) => btn(56 + i * 87, a + 64, 76, 62, t.replace(/(\D)(\d)/, '$1 $2'), set('COMM_SelectedMic_0', i), { bar: (S) => S.ready && S('COMM_SelectedMic_0') === i, z: 16, color: C.white })); T(360, a + 150, 'LISTEN', 14);
        ['VHF1', 'VHF2', 'VHF3', 'HF1', 'HF2', 'FLT', 'SVC', 'PA', 'NAV1', 'NAV2', 'ADF1', 'ADF2', 'MKR', 'SPKR'].forEach((t, i) => { const x = 62 + (i % 7) * 99.4, y = a + 192 + Math.floor(i / 7) * 96; add(`<circle cx="${x}" cy="${y + 2}" r="31" fill="${C.shade}"/>`); dyn((S) => { const o = S(`REC_${t}`) > 0, s = `<circle cx="${x}" cy="${y}" r="${o ? 28 : 25}" fill="url(#${o ? 'cap' : 'knob'})" stroke="${C.shade}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="9" fill="${o ? C.green : '#141516'}"/>`; return o ? glow('#4dea6d88', s) : s; }); T(x, y + 50, t.replace(/(\D)(\d)/, '$1 $2'), 14); hit(x - 46, y - 40, 92, 94, flip(`REC_${t}`)); });
        const x0 = 1346; panel(x0, 374, 'TRANSPONDER / TCAS');
        digits(150, x0 + 56, 220, 84, (S) => (S.test ? '8888' : on(S) || S.ready ? num(S('SQUAWK'), 4) : ''), { z: 54 }); T(150, x0 + 164, 'ATC CODE', 15);
        [1, 2, 3, 4].forEach((k) => { const x = 58 + (k - 1) * 62; btn(x, x0 + 178, 54, 62, '', { do: 'step', name: `SQUAWK_${k}`, by: 1 }); btn(x, x0 + 290, 54, 62, '', { do: 'step', name: `SQUAWK_${k}`, by: -1 }); ln(`M${x - 12} ${x0 + 215}l12-14l12 14M${x - 12} ${x0 + 314}l12 14l12-14`, 4); dyn((S) => word(x, x0 + 274, S.test ? 8 : num(S('SQUAWK'), 4)[k - 1], 26, C.leg)); });
        rotary(446, x0 + 158, 46, 'XPDR_ModeSel', [['STBY', -100, 0], ['ALT RPTG|OFF', -50, 1], ['XPNDR', 0, 2], ['TA', 50, 3], ['TA/RA', 100, 4]], { R: 78, z: 16 }); T(446, x0 + 228, 'STBY CAN ONLY BE SET IN THE COCKPIT', 11);
        btn(640, x0 + 62, 108, 70, 'IDENT', push('TCAS_IDENT'), { z: 19 }); lamp(640, x0 + 168, 108, 34, 'ATC FAIL', C.amber, 'XPDR_annunFAIL'); btn(640, x0 + 200, 108, 40, 'TEST', push('TCAS_TEST', { momentary: true }), { z: 16 });
        toggle(384, x0 + 312, 'XPDR_XpndrSelector_2', [0, 1], { labels: ['1', '2'], label: 'XPNDR', r: 18 }); toggle(560, x0 + 312, 'XPDR_AltSourceSel_2', [0, 1], { labels: ['1', '2'], label: 'ALT SOURCE', r: 18 });
      },

      cdu() {
        const k = (name) => push(`CDU_L_${name}`); panel(6, 1714, '');
        add(`<rect x="82" y="36" width="556" height="600" rx="16" fill="#030404" stroke="${C.shade}" stroke-width="8"/>`);
        dyn((S) => {
          const s = S.cdu; if (S.test) return ''; if (!s?.on) return `<text x="360" y="330" font-size="22" fill="#8a8f8c">${S.ready ? 'THE CDU HAS NO POWER' : 'WAITING FOR THE PMDG 737'}</text>`;
          const cell = 22.2, left = 94, h = 41.4;
          return `<g class="mono">${s.rows.map(([text, paint, style], r) => [...text].map((c, i) => {
            if (c === ' ' && !(style[i] & 2)) return '';
            const x = left + i * cell, y = 74 + r * h, col = CDU_COLOR[paint[i]], small = style[i] & 1;
            return `${style[i] & 2 ? `<rect x="${x.toFixed(1)}" y="${y - 27}" width="${cell + 0.4}" height="34" fill="${col}"/>` : ''}<text x="${(x + cell / 2).toFixed(1)}" y="${y}" font-size="${small ? 24 : 31}" fill="${style[i] & 2 ? '#030404' : col}"${style[i] & 4 ? ' opacity=".5"' : ''}>${esc(c)}</text>`;
          }).join('')).join('')}</g>`;
        });
        for (let i = 0; i < 6; i++) for (const [x, side] of [[42, 'L'], [678, 'R']]) { const y = 132 + i * 82.8; btn(x, y, 54, 50, '', k(`${side}${i + 1}`)); ln(`M${x - 14} ${y + 25}h28`, 4); }
        // Newer CDU keyboards have other words on some of the keys, so those follow the aircraft.
        const both = (x, y, w, h, name, a, b, z) => { btn(x, y, w, h, '', k(name)); const at = (t) => t.split('|').map((v, i, l) => word(x, y + h / 2 + z * 0.36 + (i - (l.length - 1) / 2) * z * 1.04, v, z, C.leg)).join(''); dyn((S) => at(S('CDU_KEYS') > 0 && b ? b : a)); };
        const X = [76, 183, 290, 397, 504], y1 = 664, h1 = 72;
        [['INIT_REF', 'INIT|REF'], ['RTE', 'RTE'], ['CLB', 'CLB', 'DEP|ARR'], ['CRZ', 'CRZ', 'ATC'], ['DES', 'DES', 'VNAV']].forEach(([n_, a, b], i) => both(X[i], y1, 96, h1, n_, a, b, 20));
        [['MENU', 'MENU', 'FIX'], ['LEGS', 'LEGS'], ['DEP_ARR', 'DEP|ARR', 'HOLD'], ['HOLD', 'HOLD', 'FMC|COMM'], ['PROG', 'PROG']].forEach(([n_, a, b], i) => both(X[i], y1 + 86, 96, h1, n_, a, b, 20));
        both(642, y1 + 86, 112, h1, 'EXEC', 'EXEC', '', 22); { const b = (c) => `<rect x="602" y="${y1 + 62}" width="80" height="10" rx="3" fill="${c}"/>`; add(b('#101112')); dyn((S) => (lit('CDU_annunEXEC_0')(S) ? glow(C.white, b(C.white)) : '')); }
        btn(642, y1, 112, 44, 'BRT', k('BRITENESS'), { z: 17 });
        [['N1_LIMIT', 'N1|LIMIT', 'MENU'], ['FIX', 'FIX', 'N1|LIMIT'], ['PREV_PAGE', 'PREV|PAGE'], ['NEXT_PAGE', 'NEXT|PAGE']].forEach(([n_, a, b], i) => both(X[i] - (i > 1 ? 0 : 0), y1 + 172, 96, h1, n_, a, b, 19));
        [['CALL', 'CALL', C.white], ['FAIL', 'FAIL', C.amber], ['MSG', 'MSG', C.white], ['OFST', 'OFST', C.white]].forEach(([t, v, c], i) => lamp(i % 2 ? 654 : 550, y1 + 190 + Math.floor(i / 2) * 36, 92, 30, t, c, `CDU_annun${v}_0`));
        [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => [c, c]).concat([['SP', 'SPACE'], ['DEL', 'DEL'], ['/', 'SLASH'], ['CLR', 'CLR']]).forEach(([t, v], i) => btn(73 + (i % 6) * 114.8, 924 + Math.floor(i / 6) * 96, 102, 84, t, k(v), { z: t.length > 1 ? 23 : 34 }));
        ln('M30 1412H690', 1.6);
        [...'1234567890'].map((c) => [c, c]).concat([['.', 'DOT'], ['+/-', 'PLUS_MINUS']]).forEach(([t, v], i) => { const x = 73 + (i % 6) * 114.8, y = 1428 + Math.floor(i / 6) * 104; add(`<circle cx="${x}" cy="${y + 44}" r="48" fill="${C.shade}"/><circle cx="${x}" cy="${y + 42}" r="44" fill="url(#key)" stroke="${C.edge}" stroke-width=".8"/>`); T(x, y + 55, t, t.length > 1 ? 26 : 36); hit(x - 54, y - 8, 108, 102, k(v)); });
        T(360, 1672, 'CAPTAIN’S CDU', 15);
      },

      chk() {
        const now = Math.min(extra.list || 0, CHECKLISTS.length - 1), [title, items] = CHECKLISTS[now], todo = C.leg;
        panel(6, 262, '');
        CHECKLISTS.forEach(([name], i) => {
          const w = 134, x = 26 + w / 2 + (i % 5) * 133.4, y = 26 + Math.floor(i / 5) * 116, is = i === now;
          add(`<rect x="${x - w / 2 + 3}" y="${y}" width="${w - 6}" height="104" rx="5" fill="${is ? mix('#f0f0ea', '#3b3222', n) : 'url(#key)'}" stroke="${is ? C.leg : C.shade}" stroke-width="${is ? 3 : 4}"/>`);
          name.toUpperCase().split(' ').forEach((t, j, l) => (is && n < 0.5 ? add(word(x, y + 50 + (j - (l.length - 1) / 2) * 22, t, 19, '#1b1d1f')) : T(x, y + 50 + (j - (l.length - 1) / 2) * 22, t, 19)));
          dyn((S) => { const c = checked(i, S), k = c.filter(Boolean).length; return word(x, y + 92, k === c.length ? 'COMPLETE' : `${k} / ${c.length}`, 14, k === c.length ? (is && n < 0.5 ? '#0d7a2a' : C.green) : is && n < 0.5 ? '#4b5155' : C.dim); });
          hit(x - w / 2, y - 6, w, 112, { do: 'list', list: i });
        });
        panel(276, 1444, `${title.toUpperCase()} CHECKLIST`);
        const step = Math.min(116, 1230 / items.length);
        items.forEach(([what, say, test], i) => {
          const y = 366 + i * step;
          dyn((S) => { const c = checked(now, S)[i], col = c ? C.green : todo; const s = `<rect x="36" y="${y - 20}" width="40" height="40" rx="4" fill="#0b0c0d" stroke="${col}" stroke-width="2.4"/>${c ? `<path d="M45 ${y}l9 10l16-20" fill="none" stroke="${col}" stroke-width="5"/>` : ''}<g style="text-anchor:start">${word(96, y + 8, what, 24, col, 0.88, ' style="text-anchor:start"')}</g>${word(684, y + 8, say, 24, col, 0.88, ' style="text-anchor:end"')}`; return s; });
          add(`<path d="M96 ${y + step / 2}H684" stroke="${C.edge}" stroke-width="1" opacity=".5"/>`); if (test) T(56, y + 34, 'AUTO', 10);
          hit(20, y - step / 2, 680, step, test ? { do: 'none', id: i } : { do: 'tick', id: `${now}:${i}` });
        });
        dyn((S) => (S.at >= 0 ? `<rect x="22" y="${366 + S.at * step - step / 2 + 3}" width="676" height="${step - 6}" rx="6" fill="none" stroke="${C.amber || '#ffb000'}" stroke-width="4"/>` : ''));
        btn(126, 1640, 200, 62, 'CLEAR MY TICKS', { do: 'untick' }, { z: 17 }); btn(336, 1640, 190, 62, 'READ TO ME', { do: 'read' }, { z: 17, bar: (S) => S.at >= 0 }); btn(574, 1640, 256, 62, now + 1 < CHECKLISTS.length ? `NEXT: ${CHECKLISTS[now + 1][0].toUpperCase()}` : 'BACK TO THE FIRST', { do: 'list', list: (now + 1) % CHECKLISTS.length }, { z: 17 });
      },
    };
    // Springs up again after a moment: up is off, down is on.
    function push2(x, y, name, label) {
      T(x, y - 24, label, 15); btn(x - 38, y - 14, 68, 50, 'OFF', set(name, 0), { z: 16 }); btn(x + 38, y - 14, 68, 50, 'ON', set(name, 1), { z: 16 });
    }
    PAGES[sub]();

    // Page strip and the deck's own tabs
    add(`<rect y="1726" width="720" height="194" fill="${mix('#24272a', '#050505', n)}"/>`);
    SUBS.forEach(([id, t], i) => {
      const step = 720 / SUBS.length, x = step * (i + 0.5), is = id === sub, c = is ? C.leg : C.dim, z = t.includes('PEDESTAL') ? 14 : 15;
      (is ? legend : base).push(`<rect x="${x - step / 2 + 3}" y="1734" width="${step - 6}" height="82" rx="4" fill="${is ? mix('#6f777c', '#1d1b17', n) : mix('#33373a', '#0b0b0b', n)}" stroke="${is ? C.leg : mix('#4b5155', '#201d18', n)}" stroke-width="${is ? 2.4 : 1.4}"/>${t.split('|').map((v, j, l) => word(x, 1780 + (j - (l.length - 1) / 2) * 21, v, z, c)).join('')}`);
      hit(x - step / 2, 1726, step, 95, { do: 'sub', sub: id });
    });
    const tabs = extra.tabs || [], w = 632 / Math.max(1, tabs.length);
    tabs.forEach(({ id, name, icon, on: is }, i) => {
      const x = 8 + w * (i + 0.5), c = is ? C.leg : C.dim, z = Math.min(24, (w - 58) / (Math.max(1, name.length) * 0.6)), half = (name.length * z * 0.56 + 44) / 2;
      (is ? legend : base).push(`<g transform="translate(${x - half} 1850) scale(1.5)" fill="none" stroke="${c}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${icon}</g>${word(x - half + 44, 1876, esc(name.toUpperCase()), z, c, 0.88, ' style="text-anchor:start"')}`);
      hit(8 + w * i, 1822, w, 98, { do: 'page', page: id });
    });
    add(`<g transform="translate(680 1862)">${Array.from({ length: 8 }, (_, i) => `<rect x="-3" y="-17" width="6" height="7" rx="1" fill="${C.dim}" transform="rotate(${i * 45})"/>`).join('')}<circle r="9.5" fill="none" stroke="${C.dim}" stroke-width="4"/></g>${word(680, 1902, extra.version || '', 15, C.dim)}`);
    hit(644, 1822, 76, 98, { do: 'edit' });

    // While PMDG keeps its data to itself, a notice covers the page and offers to change that.
    if (extra.setup) {
      hits.splice(0, hits.length, ...hits.filter((h) => h.y >= 1720));
      const say = (y, s, z = 25, c = '#f4f4ee') => word(360, y, s, z, c, 0.94);
      live.length = 0;
      live.push(() => `<rect width="720" height="1722" fill="#0b0c0dd9"/><rect x="40" y="520" width="640" height="${extra.setup.files ? 560 : 420}" rx="14" fill="#23272a" stroke="#8d959a" stroke-width="2"/>${say(586, extra.setup.done ? 'ALMOST THERE' : 'ONE THING TO TURN ON', 34)}${(extra.setup.done ? ['Data sharing is now on in PMDG’s options file.', 'Close Flight Simulator completely and start it', 'again. Then these pages come alive.'] : extra.setup.files ? ['PMDG does not share the 737’s switches with', 'other apps until you allow it in its options file.', '', 'The deck can add those three lines for you.', 'It keeps a copy of the old file next to it.'] : ['PMDG has not made its options file yet.', 'Leave the 737 loaded for a minute, then close', 'and start Flight Simulator again.']).map((s, i) => say(650 + i * 36, s)).join('')}${extra.setup.files && !extra.setup.done ? `<rect x="150" y="860" width="420" height="96" rx="10" fill="#e9ece8"/>${say(918, 'HOLD TO TURN IT ON', 28, '#15181a')}${say(1010, 'Then restart Flight Simulator.', 23, '#b9c0c3')}` : ''}`);
      if (extra.setup.files && !extra.setup.done) hit(150, 860, 420, 96, { do: 'share', hold: true });
    }

    const soft = n > 0.04 ? `filter:drop-shadow(0 0 ${1.4 * n}px #ffe2a4cc) drop-shadow(0 0 ${7 * n}px #ffb84a77)` : 'filter:drop-shadow(0 1px 0 #0005)';
    const defs = `<defs>
<linearGradient id="pan" x2=".2" y2="1"><stop stop-color="${C.panelA}"/><stop offset="1" stop-color="${C.panelB}"/></linearGradient><linearGradient id="key" x2="0" y2="1"><stop stop-color="${C.key2}"/><stop offset="1" stop-color="${C.key}"/></linearGradient>
<linearGradient id="scr" x2="1" y2="1"><stop stop-color="${mix('#c6cbce', '#2a2a2a', n)}"/><stop offset="1" stop-color="${mix('#6b7276', '#0c0c0c', n)}"/></linearGradient><radialGradient id="nut" cx=".4" cy=".3"><stop stop-color="${mix('#c3c8ca', '#39352e', n)}"/><stop offset="1" stop-color="${mix('#5a6064', '#0c0b0a', n)}"/></radialGradient>
<linearGradient id="lev" x2="1" y2="0"><stop stop-color="${C.metalB}"/><stop offset=".4" stop-color="${C.metalA}"/><stop offset="1" stop-color="${mix('#5b6165', '#12100d', n)}"/></linearGradient><linearGradient id="lvh" x2="0" y2="1"><stop stop-color="${mix('#d9dcda', '#4f473b', n)}"/><stop offset="1" stop-color="${C.metalB}"/></linearGradient>
<radialGradient id="ball" cx=".35" cy=".3"><stop stop-color="${mix('#ffffff', '#8c7f6a', n)}"/><stop offset="1" stop-color="${mix('#757c80', '#191612', n)}"/></radialGradient><linearGradient id="knob" x2="1" y2="1"><stop stop-color="${C.knobA}"/><stop offset="1" stop-color="${C.knobB}"/></linearGradient>
<linearGradient id="cap" x2=".6" y2="1"><stop stop-color="${C.cap}"/><stop offset="1" stop-color="${mix('#5f666a', '#171613', n)}"/></linearGradient><linearGradient id="wheel" x2="0" y2="1"><stop stop-color="#0a0a0a"/><stop offset=".5" stop-color="${mix('#8b9296', '#3a362e', n)}"/><stop offset="1" stop-color="#0a0a0a"/></linearGradient>
<filter id="nf"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2"/><feColorMatrix values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 .22 0"/></filter><pattern id="noise" width="180" height="180" patternUnits="userSpaceOnUse"><rect width="180" height="180" filter="url(#nf)"/></pattern></defs>`;
    return { still: `${defs}<rect width="720" height="1920" fill="${C.gap}"/>${base.join('')}<g fill="${C.leg}" style="${soft}">${legend.join('')}</g>`, gap: C.gap, live, hits };
  }

  // What the drawing code reads: S(name) is a number, S.text(name) the words of a small display.
  function reader(link, test = false, _ecam = null, ticks = null) {
    const S = (name) => { const v = link.values[name]; return Number.isFinite(v) ? v : 0; };
    S.text = (name) => String(link.values[name] ?? '');
    S.test = test; S.ready = link.ready; S.cdu = link.cdu; S.ticks = ticks;
    return S;
  }

  // Every value the pages read, and what they may move, as kind:name. Found by drawing the pages, so the lists cannot drift from them.
  const KIND = { select: 'set', lever: 'set', flip: 'set', set: 'set', spring: 'set', turn: 'step', step: 'step', press: 'press' };
  function names() {
    const reads = new Set(), writes = new Set();
    for (const [sub, list] of SUBS.flatMap(([id]) => (id === 'chk' ? CHECKLISTS.map((_, i) => [id, i]) : [[id, 0]]))) {
      const b = board(sub, 0, { list });
      for (const value of [0, 1, 2]) {
        const S = (name) => { reads.add(name); return value; };
        S.text = (name) => { reads.add(name); return ''; }; S.ready = true;
        for (const fn of b.live) fn(S);
      }
      for (const h of b.hits) if (KIND[h.do]) { writes.add(`${KIND[h.do]}:${h.name}`); if (KIND[h.do] === 'set') reads.add(h.name); }
    }
    return { reads: [...reads], writes };
  }

  const B737 = { SUBS, CHECKLISTS, checked, board, reader, names, nearest };
  if (typeof module !== 'undefined' && module.exports) module.exports = B737; else root.B737 = B737;
})(typeof window === 'undefined' ? globalThis : window);
