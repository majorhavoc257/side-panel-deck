// The Boeing 737 pages, for the PMDG 737: what they look like and which value or control each part uses.
// Shared with the app, which only accepts the controls that are used here. How each one is moved is in lib/pmdg737.js.
// Drawn on a 720×1920 board like the A320 pages. `glow` runs from 0 (daylight) to 1 (night, panel lights at full).
(function (root) {
  const DEG = Math.PI / 180;
  const SUBS = [['ap', 'MCP|EFIS'], ['o1', 'OVHD|LEFT'], ['o2', 'OVHD|RIGHT'], ['o3', 'OVHD|MID, AFT'], ['fwd', 'MAIN|PANEL'], ['ped', 'PEDESTAL'], ['rad', 'RADIO'], ['cdu', 'CDU'], ['chk', 'CHECK|LISTS']];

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

  // How wide the capitals are, in hundredths of their size, for the black labels on the light panels.
  const WIDE = { A: 72, B: 63, C: 71, D: 73, E: 60, F: 55, G: 82, H: 77, I: 30, J: 31, K: 66, L: 51, M: 88, N: 81, O: 83, P: 61, Q: 85, R: 62, S: 61, T: 53, U: 69, V: 72, W: 105, X: 65, Y: 63, Z: 60, ' ': 27, '/': 57, '.': 32, '-': 40 };
  const span = (s, z, k = 0.88) => [...String(s).replace(/&amp;/g, '&')].reduce((a, c) => a + (WIDE[c] || 62), 0) * z * k / 100;

  function board(sub, n, extra = {}) {
    const C = {
      panelA: mix('#66717a', '#15181a', n), panelB: mix('#525c65', '#0c0e10', n), plateA: mix('#6b767f', '#1a1d20', n), plateB: mix('#58626b', '#101315', n), edge: mix('#98a3ab', '#2a2e32', n), shade: mix('#252b30', '#020202', n), gap: mix('#171b1e', '#000000', n),
      cream: mix('#eae9e2', '#26241f', n), creamB: mix('#d6d5cc', '#191713', n), black: mix('#15181c', '#050505', n),
      leg: mix('#f6f7f4', '#fff0cc', n), line: mix('#f0f1ee', '#ffe6b0', n), dim: mix('#a7b0b6', '#84765a', n), key: mix('#26292c', '#0a0a0a', n), key2: mix('#3b4044', '#161616', n), ghost: mix('#6d7175', '#3a3b3c', n),
      metalA: mix('#fbf8f0', '#81745f', n), metalB: mix('#8d8b86', '#231f1a', n), knobA: mix('#f4f3ec', '#4a463c', n), knobB: mix('#b9b7ab', '#1b1915', n), cap: mix('#fffef8', '#5a5548', n), pointer: mix('#ffffff', '#fff0cc', n), ink: mix('#1b2530', '#050505', n),
      amber: '#ffb02e', green: '#4dea6d', blue: '#58b4ff', red: '#ff4338', white: '#fdfdf5', digit: '#fff3d8', gauge: '#121416',
    };
    const base = [], legend = [], live = [], hits = [];
    const add = (s) => base.push(s), dyn = (fn) => live.push(fn), hit = (x, y, w, h, o) => hits.push({ x, y, w, h, ...o });
    const glow = (color, s) => `<g class="an" style="--c:${color}">${s}</g>`, f1 = (v) => +v.toFixed(1);

    // Lettering: the narrow geometric capitals of the real panels. Long words are squeezed a little more.
    const word = (x, y, s, z, fill = '', k = 0.88, more = '') => `<text transform="translate(${x} ${y}) scale(${k} 1)" font-size="${z}"${fill && ` fill="${fill}"`}${more}>${s}</text>`;
    const T = (x, y, s, z = 17, k) => String(s).split('|').forEach((t, i) => legend.push(word(x, y + i * z * 1.06, t, z, '', k)));
    // The light panels carry their words on black labels.
    const K = (x, y, s, z = 12) => String(s).split('|').forEach((t, i) => { const w = span(t, z) + 7, by = y + i * (z + 3.5); add(`<rect x="${f1(x - w / 2)}" y="${f1(by - z * 0.86)}" width="${f1(w)}" height="${f1(z * 1.12)}" rx="2" fill="${C.black}"/>`); legend.push(word(x, by, t, z)); });
    const Vert = (x, y, s, z = 12, step = z * 1.08) => [...s].forEach((c, i) => T(x, f1(y + i * step), c, z));
    const ln = (d, w = 2.2) => legend.push(`<path d="${d}" fill="none" stroke="${C.line}" stroke-width="${w}"/>`);
    // Flow lines between the switches of the light panels: dark with a light core.
    const flow = (d) => { add(`<path d="${d}" fill="none" stroke="${C.ink}" stroke-width="9"/>`); legend.push(`<path d="${d}" fill="none" stroke="${mix('#eae9e2', '#ffe6b0', n)}" stroke-width="3"/>`); };
    const screw = (x, y, a = 20) => `<circle cx="${x}" cy="${y}" r="6.4" fill="${C.shade}"/><circle cx="${x}" cy="${y}" r="5.4" fill="url(#scr)"/><path d="M${x - 3.4} ${y}h6.8M${x} ${y - 3.4}v6.8" stroke="${C.shade}" stroke-width="1.7" transform="rotate(${a} ${x} ${y})"/>`;
    // One panel in its frame, held by a quarter-turn fastener in each corner.
    function panel(y, h, title, x = 6, w = 708, more = '') {
      const d = `M${x + 5} ${y}H${x + w - 5}q5 0 5 5V${y + h - 5}q0 5-5 5H${x + 5}q-5 0-5-5V${y + 5}q0-5 5-5z`;
      add(`<path d="${d}" fill="url(#pan)"/>${more}<path d="${d}" fill="url(#noise)" opacity="${0.95 - 0.55 * n}"/><path d="M${x + 1.2} ${y + h - 5}V${y + 5}q0-3.8 3.8-3.8H${x + w - 5}" fill="none" stroke="${C.edge}" stroke-width="1.6"/><path d="M${x + 5} ${y + h - 1}H${x + w - 1}V${y + 5}" fill="none" stroke="${C.shade}" stroke-width="2.4"/>`);
      const c = 13; for (const [sx, sy, a] of [[x + c, y + c, 40], [x + w - c, y + c, -30], [x + c, y + h - c, 75], [x + w - c, y + h - c, 12]]) add(`<circle cx="${sx}" cy="${sy}" r="10.5" fill="${C.shade}" opacity=".55"/><circle cx="${sx}" cy="${sy}" r="7.6" fill="url(#scr)" stroke="${C.shade}"/><rect x="${sx - 6}" y="${sy - 1.4}" width="12" height="2.8" rx="1" fill="${C.shade}" transform="rotate(${a} ${sx} ${sy})"/>`);
      if (title) head(y + 22, title, x, w);
    }
    const head = (y, s, x = 6, w = 708, z = 17) => { const m = x + w / 2, t = span(s, z) / 2 + 9; T(m, y + z * 0.36, s, z); ln(`M${x + 32} ${y}H${f1(m - t)}M${f1(m + t)} ${y}H${x + w - 32}`, 2.6); };
    // A raised lighting plate on a panel. light: one of the cream plates that show how the system flows.
    function plate(x, y, w, h, { light = false, screws = true, d } = {}) {
      const p = d || `M${x + 5} ${y}h${w - 10}q5 0 5 5v${h - 10}q0 5-5 5h${10 - w}q-5 0-5-5v${10 - h}q0-5 5-5z`;
      add(`<path d="${p}" transform="translate(0 2.5)" fill="${C.shade}" opacity=".6"/><path d="${p}" fill="url(#${light ? 'crm' : 'plt'})"/><path d="${p}" fill="url(#noise)" opacity="${light ? 0.3 : 0.9 - 0.55 * n}"/><path d="${p}" fill="none" stroke="${light ? mix('#fffef8', '#3a362d', n) : C.edge}" stroke-width="1.2" opacity=".8"/>`);
      if (screws) for (const [sx, sy, a] of [[x + 11, y + 11, 10], [x + w - 11, y + 11, 50], [x + 11, y + h - 11, 70], [x + w - 11, y + h - 11, 30]]) add(screw(sx, sy, a));
    }

    // Annunciator: a black lamp in a raised frame. The words can just be read when it is out. `on` is a value name or a test.
    const lit = (on) => (S) => S.test || (typeof on === 'function' ? on(S) : S(on) > 0);
    function lamp(x, y, w, h, text, color, on, act) {
      const lines = text.split('|'), widest = Math.max(...lines.map((l) => span(l, 1, 0.86))), z = Math.min(h / lines.length / 1.2, (w - 9) / widest, 20);
      const face = (c) => lines.map((l, i) => word(x, (y + z * 0.36 + (i - (lines.length - 1) / 2) * z * 1.03).toFixed(1), l, z.toFixed(1), c, 0.86, ' font-weight="700"')).join('');
      const l = x - w / 2, t = y - h / 2;
      add(`<rect x="${l - 1}" y="${t + 1.5}" width="${w + 2}" height="${h + 1.5}" rx="3" fill="${C.shade}" opacity=".8"/><rect x="${l}" y="${t}" width="${w}" height="${h}" rx="2.5" fill="url(#bez)"/><rect x="${l + 3}" y="${t + 3}" width="${w - 6}" height="${h - 6}" rx="1" fill="${mix('#26272a', '#101011', n)}" stroke="#0a0a0b"/>${face(C.ghost)}`);
      dyn((S) => { const v = lit(on)(S), c = typeof color === 'function' ? color(S) : color; return v ? glow(c, `<rect x="${l + 3}" y="${t + 3}" width="${w - 6}" height="${h - 6}" rx="1" fill="#0d0d0e"/><rect x="${l + 3}" y="${t + 3}" width="${w - 6}" height="${h - 6}" rx="1" fill="${c}" opacity="${v === 'dim' ? 0.12 : 0.26}"/><g opacity="${v === 'dim' ? 0.7 : 1}">${face(c)}</g>`) : ''; });
      if (act) hit(l - 6, t - 8, w + 12, h + 16, act);
    }
    // Valve lights are bright while the valve moves and dim once it is where it should be: 1 is dim, 2 is bright.
    const valve = (name) => (S) => (S(name) > 1 ? true : S(name) > 0 ? 'dim' : false);
    const push = (name, o = {}) => ({ do: 'press', name, ...o }), set = (name, value, o = {}) => ({ do: 'set', name, value, ...o }), flip = (name, o = {}) => ({ do: 'flip', name, ...o });

    // A chrome bat switch, leaning over to one side: dx and dy run from -1 to 1.
    const nut = (x, y, r, ring = true) => `${ring ? `<circle cx="${x}" cy="${y}" r="${r + 3}" fill="${mix('#f4f4ef', '#8d7f62', n)}"/>` : ''}<circle cx="${x}" cy="${y}" r="${r}" fill="url(#nut)" stroke="${C.shade}" stroke-width="1"/><circle cx="${x}" cy="${y}" r="${f1(r * 0.52)}" fill="#15130f"/>`;
    function bat(x, y, r, dx, dy) {
      if (!dx && !dy) return `<circle cx="${x + 1}" cy="${y + 2}" r="${f1(r * 0.62)}" fill="#0007"/><circle cx="${x}" cy="${y}" r="${f1(r * 0.6)}" fill="url(#ball)" stroke="${C.shade}" stroke-width=".8"/>`;
      const L = r * 1.95, a = f1(r * 0.24), b = f1(r * 0.46), deg = dy > 0 ? 0 : dy < 0 ? 180 : dx > 0 ? -90 : 90;
      return `<ellipse cx="${x + 3}" cy="${y + 5 + dy * r}" rx="${f1(r * 0.7)}" ry="${f1(r * 0.9)}" fill="#0005"/><g transform="translate(${x} ${y}) rotate(${deg})"><path d="M${-a} 0L${-b} ${f1(L * 0.72)}a${b} ${b} 0 0 0 ${2 * b} 0L${a} 0z" fill="url(#lev)" stroke="${C.shade}" stroke-width="1"/><ellipse cy="${f1(L * 0.74)}" rx="${f1(b * 0.62)}" ry="${f1(b * 0.72)}" fill="url(#ball)" opacity=".9"/></g>`;
    }
    const lean = (values, v) => { const i = nearest(values, v); return values.length === 2 ? i * 2 - 1 : i - 1; };
    // Bat switch. values lists the positions from top to bottom, or from left to right when it lies across.
    function sw(x, y, name, values, { r = 13, across = false, wide = 62, high = 40, hold = false, ring = true } = {}) {
      add(nut(x, y, r, ring)); dyn((S) => { const d = lean(values, S(name)); return bat(x, y, r, across ? d : 0, across ? 0 : d); });
      if (across) hit(x - high, y - wide / 2, 2 * high, wide, { do: 'select', name, values, axis: 'x', mid: x, hold }); else hit(x - wide / 2, y - high, wide, 2 * high, { do: 'select', name, values, axis: 'y', mid: y, hold });
    }
    // A switch under a hinged cover. The cover is shut while the switch is where it belongs, and stands open otherwise.
    function guard(x, y, name, values, shut, { red = false, across = false, w = 40, h = 96, wide = w + 14 } = {}) {
      const tint = red ? ['#ff5a4c', '#c91f1a', '#7d0f0d'] : ['#5b5e61', '#1b1c1e', '#060606'], [a, b, c] = tint.map((t) => mix(t, red ? '#2a0605' : '#050505', n * 0.72));
      const turn = across ? `rotate(-90 ${x} ${y})` : '', l = x - w / 2, t = y - h / 2;
      add(`<g transform="${turn}"><rect x="${l - 3}" y="${t - 3}" width="${w + 6}" height="${h + 6}" rx="6" fill="${C.shade}"/><rect x="${l - 1}" y="${t - 1}" width="${w + 2}" height="${h + 2}" rx="5" fill="${mix('#363c41', '#0a0b0c', n)}"/></g>${nut(x, y, 12, false)}`);
      const lid = (hh, open) => `<path d="M${l + 1} ${t + 8}q0-7 7-7h${w - 16}q7 0 7 7V${t + hh - 7}q0 7-7 7H${l + 8}q-7 0-7-7z" fill="${b}" stroke="${c}" stroke-width="1.6"/><path d="M${l + 5} ${t + 14}H${l + w * 0.36}V${t + hh - 9}H${l + 7}q-2 0-2-3z" fill="${a}" opacity="${red ? 0.75 : 0.55}"/><path d="M${l + w * 0.24} ${t + 1.5}a${w * 0.26} ${w * 0.24} 0 0 0 ${w * 0.52} 0z" fill="${C.shade}"/><path d="M${l + 3} ${t + hh - 9}h${w - 6}" stroke="${open ? c : a}" stroke-width="2" opacity=".8"/>`;
      dyn((S) => { const v = values[nearest(values, S(name))], open = v !== shut, d = lean(values, v); return `${open ? `${bat(x, y + (across ? 0 : 8), 11, across ? d : 0, across ? 0 : d)}<g class="open" transform="${turn}">${lid(h * 0.3, true)}</g>` : `<g transform="${turn}">${lid(h, false)}</g>`}`; });
      const [hw, hh] = across ? [h + 12, wide] : [wide, h + 12];
      hit(x - hw / 2, y - hh / 2, hw, hh, { do: 'select', name, values, axis: across ? 'x' : 'y', mid: across ? x : y, hold: true });
    }
    // The generator switches spring back to the middle: up is off, down is on.
    function springy(x, y, name) { add(nut(x, y, 13)); add(bat(x, y, 13, 0, 0)); hit(x - 32, y - 48, 64, 47, set(name, 0)); hit(x - 32, y + 1, 64, 47, set(name, 1)); }
    // The switch with its words around it, for the pages where there is more room.
    function toggle(x, y, name, values, { labels = [], label, r = 20, guard: cover, wide = 92, side = 1, hold = !!cover, z = 14, high = 34, shut = values.at(-1) } = {}) {
      const reach = cover ? 44 : r + 21; r = Math.min(r, 19);
      if (label) label.split('|').forEach((t, i, a) => T(x, y - reach - 6 - (labels.length ? 14 : 0) - (a.length - 1 - i) * 16, t, 16));
      const count = values.length;
      labels.forEach((t, i) => { const d = count === 2 ? i * 2 - 1 : i - 1; if (!t) return; if (d) T(x, y + d * reach + (d > 0 ? 9 : 1), t, z); else T(f1(x + side * ((cover ? 27 : r + 9) + span(t, z) / 2)), y + 5, t, z); });
      if (cover) guard(x, y, name, values, shut, { red: cover === 'red', w: 38, h: 76, wide: Math.min(wide, 92) }); else sw(x, y, name, values, { r: r * 0.8, wide, high: r + high, hold });
    }

    // Cream pointer knob with the dark and light line along its back.
    const pointer = (x, y, r, a) => `<circle cx="${x + 2}" cy="${y + 4}" r="${r}" fill="#0006"/><circle cx="${x}" cy="${y}" r="${r}" fill="url(#knob)" stroke="${C.shade}" stroke-width="1"/><g transform="rotate(${a} ${x} ${y})"><path d="M${f1(x - r * 0.42)} ${f1(y + r * 0.86)}q${f1(r * 0.42)} ${f1(r * 0.3)} ${f1(r * 0.84)} 0L${f1(x + r * 0.5)} ${f1(y - r * 0.42)}L${f1(x + r * 0.13)} ${f1(y - r * 1.02)}h${f1(-r * 0.26)}L${f1(x - r * 0.5)} ${f1(y - r * 0.42)}z" fill="url(#cap)" stroke="${mix('#8f8d82', '#0d0c0a', n)}" stroke-width="1.1"/><path d="M${x} ${f1(y - r)}V${f1(y + r * 0.3)}" stroke="${C.ink}" stroke-width="${f1(r * 0.23)}"/><path d="M${x} ${f1(y - r)}V${f1(y + r * 0.3)}" stroke="${C.pointer}" stroke-width="${f1(r * 0.09)}"/></g>`;
    function rotary(x, y, r, name, stops, { R = r + 22, z = 14, hold = false, label, low = r } = {}) {
      if (label) T(x, y - R - 16, label, 16);
      stops.forEach(([t, d]) => {
        const s = Math.sin(d * DEG), c = Math.cos(d * DEG), lines = String(t).split('|');
        ln(`M${f1(x + s * (r + 2))} ${f1(y - c * (r + 2))}L${f1(x + s * (r + 10))} ${f1(y - c * (r + 10))}`, 2);
        const wide = Math.max(...lines.map((l) => span(l, z))) / 2, tall = lines.length * z * 0.5; // sits just outside its mark
        T(f1(x + s * (r + 13 + wide)), f1(y - c * (r + 12 + tall) + z * 0.36 - (lines.length - 1) * z * 0.53), t, z);
      });
      const values = stops.map((s) => s[2]);
      dyn((S) => pointer(x, y, r, stops[nearest(values, S(name))][1]));
      hit(x - R - 8, y - R, 2 * R + 16, R + low + 8, { do: 'select', name, values, axis: 'x', mid: x, hold });
    }
    // Ribbed knob that turns without end
    const knurl = (x, y, r, a = 0) => { let p = ''; for (let i = 0; i < 48; i++) { const t = (i / 48) * 2 * Math.PI, R = i % 2 ? r : r - r * 0.09; p += `${i ? 'L' : 'M'}${(x + Math.cos(t) * R).toFixed(1)} ${(y + Math.sin(t) * R).toFixed(1)}`; } return `<g transform="rotate(${a} ${x} ${y})"><path d="${p}z" fill="url(#knob)" stroke="${C.shade}" stroke-width="1"/></g><circle cx="${x}" cy="${y}" r="${r * 0.72}" fill="url(#cap)" stroke="${mix('#aaa89c', '#0d0c0a', n)}" stroke-width="1"/>`; };
    function knob(x, y, r, name, { read, per = 15, label, pad = 14 } = {}) {
      add(`<circle cx="${x + 2}" cy="${y + 4}" r="${r + 2}" fill="#0007"/>`);
      if (label) T(x, y + r + 22, label, 14);
      if (read) dyn((S) => { const a = (Number(S(read)) * per) % 360; return `${knurl(x, y, r, a)}<path d="M${x} ${y - r * 0.68}V${y - r * 0.3}" stroke="${C.ink}" stroke-width="3" transform="rotate(${a} ${x} ${y})"/>`; }); else add(knurl(x, y, r));
      hit(x - r - pad, y - r - pad, 2 * (r + pad), 2 * (r + pad), { do: 'turn', name });
    }
    // Panel light knob: a pointer over an arrow from OFF round to BRIGHT.
    function dimmer(x, y, r, name, z = 13) {
      const at = (d, R) => `${f1(x + Math.sin(d * DEG) * R)} ${f1(y - Math.cos(d * DEG) * R)}`;
      ln(`M${at(-118, r + 12)}A${r + 12} ${r + 12} 0 0 1 ${at(-34, r + 12)}M${at(34, r + 12)}A${r + 12} ${r + 12} 0 0 1 ${at(118, r + 12)}l5-9m-5 9l-9-4`, 2.4); T(x, f1(y - r - 8), 'BRIGHT', z); T(f1(x - r - 4), f1(y + r + 6), 'OFF', z);
      dyn((S) => pointer(x, y, r, -150 + 270 * Math.min(1, Math.max(0, S(name) / 150)))); hit(x - r - 24, y - r - 14, 2 * r + 48, 2 * r + 28, { do: 'turn', name });
    }
    // Small round push button in a steel collar.
    function dot(x, y, act, { color = '#17181a', nutted = false, w = 60, h = 54 } = {}) { add(nutted ? `<path d="${Array.from({ length: 6 }, (_, i) => `${i ? 'L' : 'M'}${f1(x + Math.cos(i * 60 * DEG) * 16)} ${f1(y + Math.sin(i * 60 * DEG) * 16)}`).join('')}z" fill="url(#nut)" stroke="${C.shade}"/>` : `<circle cx="${x}" cy="${y}" r="13" fill="${mix('#aab1b5', '#24231f', n)}" stroke="${C.shade}"/>`); add(`<circle cx="${x}" cy="${y}" r="9.5" fill="${color}" stroke="#000"/><ellipse cx="${x - 2}" cy="${y - 3}" rx="4.5" ry="3" fill="#fff" opacity=".22"/>`); hit(x - w / 2, y - h / 2, w, h, act); }
    // Push button. bar: the green light strip of the autopilot panel.
    function btn(x, y, w, h, text, act, { bar, z = 17, fill, color = C.green, ink } = {}) {
      add(`<rect x="${x - w / 2 - 2.5}" y="${y - 2}" width="${w + 5}" height="${h + 6}" rx="5" fill="${C.shade}"/><rect x="${x - w / 2}" y="${y}" width="${w}" height="${h}" rx="4" fill="${fill || 'url(#key)'}" stroke="${mix('#6d757a', '#2a2a28', n)}" stroke-width="1"/><path d="M${x - w / 2 + 4} ${y + 2}h${w - 8}" stroke="#fff" stroke-width="1.6" opacity="${0.3 - 0.2 * n}"/>`);
      const lines = String(text).split('|'), off = bar ? -h * 0.12 : 0;
      lines.forEach((v, i) => (ink ? add(word(x, y + h / 2 + z * 0.36 + off + (i - (lines.length - 1) / 2) * z * 1.04, v, z, ink)) : T(x, y + h / 2 + z * 0.36 + off + (i - (lines.length - 1) / 2) * z * 1.04, v, z)));
      if (bar) { const b = (c) => `<rect x="${x - w * 0.27}" y="${y + h * 0.74}" width="${w * 0.54}" height="${h * 0.1}" rx="1.5" fill="${c}"/>`; add(b('#0c0d0e')); dyn((S) => (lit(bar)(S) ? glow(color, b(color)) : '')); }
      if (act) hit(x - w / 2 - 5, y - 5, w + 10, h + 10, act);
    }
    const win = (x, y, w, h) => add(`<rect x="${x - w / 2 - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" rx="4" fill="${mix('#2f363b', '#0c0d0e', n)}" stroke="${C.shade}" stroke-width="2"/><rect x="${x - w / 2}" y="${y}" width="${w}" height="${h}" rx="2" fill="#060606"/>`);
    // Readout in segments. read(S) returns the text, or '' for a dark window.
    function digits(x, y, w, h, read, { color = C.digit, z = h * 0.68, ghost } = {}) {
      win(x, y, w, h);
      if (ghost) add(`<text x="${x}" y="${y + h / 2 + z * 0.5}" font-size="${z}" fill="#17171a" class="seg">${ghost}</text>`);
      dyn((S) => { const s = read(S); return s ? glow(color, `<text x="${x}" y="${y + h / 2 + z * 0.5}" font-size="${z}" fill="${color}" class="seg">${esc(s)}</text>`) : ''; });
    }
    // Round gauge. marks: [label, value], from: first angle, sweep: degrees for the whole scale. pos turns a mark into 0..1, of turns what the aircraft says into the units of the marks.
    // band: [from, to, color] arcs. inner: the scale sits this far in. bare: no case, for a second scale inside another.
    const dial = (x, y, r) => add(`<circle cx="${x}" cy="${y + 2}" r="${r + 7}" fill="${C.shade}"/><circle cx="${x}" cy="${y}" r="${r + 5}" fill="${mix('#59626a', '#17191b', n)}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${C.gauge}" stroke="#000" stroke-width="1.5"/>`);
    function gauge(x, y, r, name, marks, { from = -135, sweep = 270, lo = marks[0][1], hi = marks.at(-1)[1], title, at = [0, 0.42], z = 14, tz, needles = [name], hands, minor = 0, pos, of = (v) => v, band = [], bare = false, out = 0.68, letters } = {}) {
      const part = pos || ((v) => (v - lo) / (hi - lo)), ang = (v) => from + sweep * Math.min(1, Math.max(0, part(v)));
      if (!bare) dial(x, y, r);
      const P = (a, R) => `${f1(x + Math.sin(a * DEG) * R)} ${f1(y - Math.cos(a * DEG) * R)}`;
      for (const [a, b, c] of band) add(`<path d="M${P(ang(a), r * 0.9)}A${r * 0.9} ${r * 0.9} 0 ${ang(b) - ang(a) > 180 ? 1 : 0} 1 ${P(ang(b), r * 0.9)}" fill="none" stroke="${c}" stroke-width="${f1(r * 0.1)}"/>`);
      const tick = (a, len, w) => ln(`M${P(a, r - 3)}L${P(a, r - 3 - len)}`, w);
      marks.forEach(([t, v], i) => { const a = ang(v); tick(a, r * 0.15, 2.4); if (t !== '') T(f1(x + Math.sin(a * DEG) * r * out), f1(y - Math.cos(a * DEG) * r * out + z * 0.36), t, z); if (minor && marks[i + 1]) for (let k = 1; k < minor; k++) tick(a + ((ang(marks[i + 1][1]) - a) * k) / minor, r * 0.09, 1.4); });
      if (title) title.split('|').forEach((t, i) => T(f1(x + r * at[0]), f1(y + r * at[1] + i * (tz || r * 0.2) * 1.05), t, tz || Math.max(9.5, r * 0.18)));
      dyn((S) => needles.map((k, i) => { const L = hands ? hands[i] : 0.86, a = ang(of(S(k))), b = L < 0.6 ? 0.15 : 0.09; return `<g class="mv" data-at="${x} ${y} ${a.toFixed(1)}" transform="translate(${x} ${y}) rotate(${a.toFixed(1)})"><path d="M${f1(-r * 0.045)} 0L${f1(-r * b)} ${f1(-r * L * 0.62)}L0 ${f1(-r * L)}L${f1(r * b)} ${f1(-r * L * 0.62)}L${f1(r * 0.045)} 0z" fill="${C.white}"/>${letters ? `<text transform="translate(0 ${f1(-r * L * 0.44)})" font-size="${f1(r * 0.2)}" fill="#111">${letters[i]}</text>` : ''}</g>`; }).join('') + `<circle cx="${x}" cy="${y}" r="${f1(r * 0.13)}" fill="#1c1e20" stroke="#000"/><path d="M${f1(x - r * 0.62)} ${f1(y - r * 0.62)}A${f1(r * 0.88)} ${f1(r * 0.88)} 0 0 1 ${f1(x + r * 0.3)} ${f1(y - r * 0.82)}" stroke="#fff" stroke-width="${f1(r * 0.05)}" opacity="${0.1 - 0.07 * n}" fill="none"/>`);
    }
    // Draws one panel at its own place on the page: everything made inside fn moves along.
    function block(ox, oy, fn) {
      const b = base.length, l = legend.length, d = live.length, h = hits.length, wrap = (s) => `<g transform="translate(${ox} ${oy})">${s}</g>`;
      fn();
      for (const [list, from] of [[base, b], [legend, l]]) { const s = list.splice(from).join(''); if (s) list.push(wrap(s)); }
      for (let i = d; i < live.length; i++) { const draw = live[i]; live[i] = (S) => { const s = draw(S); return s ? wrap(s) : ''; }; }
      for (const t of hits.slice(h)) { t.x += ox; t.y += oy; if (t.axis) t.mid += t.axis === 'x' ? ox : oy; if (t.stops) t.stops = t.stops.map(([y, v]) => [y + oy, v]); }
    }
    // The catch at the edge of the overhead, with its black label.
    function lock(x, y, h = 96) { add(`<rect x="${x + 3}" y="${y + 3}" width="36" height="${h - 6}" rx="3" fill="${C.black}"/>${screw(x + 11, y + h / 2, 0)}`); const z = Math.min(13, (h - 10) / 5); add(`<g transform="translate(${x + 27} ${y + h / 2}) rotate(-90)">${word(0, 0, 'TO LOCK', z, C.leg)}${word(0, z, 'INDEX', z, C.leg)}</g>`); }
    // Lever in a slot: stops are [label, y, value] from top to bottom.
    function lever(x, name, stops, { w = 96, hold = false, slide = false, face, side = 1 } = {}) {
      const y1 = stops[0][1], y2 = stops.at(-1)[1];
      add(`<rect x="${x - 11}" y="${y1 - 12}" width="22" height="${y2 - y1 + 24}" rx="11" fill="#050505" stroke="${C.shade}" stroke-width="4"/>`);
      stops.forEach(([s, y]) => { ln(`M${x + side * 20} ${y}H${x + side * (w / 2 + 8)}`); const at = s.split('|'), far = Math.max(...at.map((v) => span(v, 17))) / 2; T(x + side * (w / 2 + 14 + far), y + 6 - (at.length - 1) * 9, s, 17); });
      const where = (v) => {
        if (!slide) return stops[nearest(stops.map((s) => s[2]), v)][1];
        for (let i = 1; i < stops.length; i++) if (v <= stops[i][2]) { const [, a, p] = stops[i - 1], [, b, q] = stops[i]; return a + (b - a) * Math.max(0, (v - p) / (q - p)); }
        return y2;
      };
      dyn((S) => { const y = where(S(name)); return face ? face(x, y, S) : `<rect x="${x - w / 2}" y="${y - 19}" width="${w}" height="38" rx="9" fill="url(#lvh)" stroke="${C.shade}" stroke-width="2"/><path d="M${x - w / 2 + 12} ${y - 6}h${w - 24}M${x - w / 2 + 12} ${y + 6}h${w - 24}" stroke="${C.shade}" stroke-width="2" opacity=".5"/>`; });
      hit(x - w / 2 - 12, y1 - 34, w + 24 + 60, y2 - y1 + 68, { do: 'lever', name, stops: stops.map(([, y, v]) => [y, v]), hold });
    }

    const on = (S) => S.test || S('MCP_indication_powered') > 0, num = (v, w) => String(Math.abs(Math.round(v))).padStart(w, '0');
    const fuel = (S, k) => (S.test ? '88888' : S(k) > 0 ? String(Math.round(S(k) / 10) * 10) : '0');
    const freq = (k, places) => (S) => (S.test ? '888.888' : S(k) > 0 ? S(k).toFixed(places) : '');

    const PAGES = {
      // The autopilot panel is one long strip in the aircraft. Here its left half sits above its right half, each in its real order.
      ap() {
        const mcp = (x, y, t, ev, bar) => btn(x, y, 78, 78, t, push(ev), { bar, z: 17 }), y0 = 6, y1 = 502;
        const fd = (x, y, i) => { lamp(x, y + 246, 56, 28, 'MA', C.green, `MCP_annunFD_${i}`); T(x, y + 292, 'F/D', 15); T(x, y + 316, 'ON', 14); sw(x, y + 356, `MCP_FDSw_${i}`, [1, 0], { wide: 90, high: 54, r: 16 }); T(x, y + 412, 'OFF', 14); };
        const seps = (y, list) => list.forEach((x) => add(`<path d="M${x} ${y + 10}V${y + 464}" stroke="${C.shade}" stroke-width="2"/><path d="M${x + 2} ${y + 10}V${y + 464}" stroke="${C.edge}" stroke-width="1" opacity=".6"/>`));
        panel(y0, 488, ''); seps(y0, [122]);
        T(64, y0 + 30, 'COURSE', 15); digits(64, y0 + 42, 96, 52, (S) => (S.test ? '888' : on(S) ? num(S('MCP_Course_0'), 3) : ''), { ghost: '888' }); knob(64, y0 + 168, 34, 'MCP_Course_0', { read: 'MCP_Course_0' }); fd(64, y0, 0);
        T(172, y0 + 142, 'A/T', 15); T(172, y0 + 166, 'ARM', 14); sw(172, y0 + 208, 'MCP_ATArmSw', [1, 0], { wide: 84, high: 54, r: 16 }); T(172, y0 + 264, 'OFF', 14); add(`<circle cx="172" cy="${y0 + 112}" r="10" fill="#0b0c0d" stroke="${C.shade}" stroke-width="3"/>`); dyn((S) => (lit('MCP_annunATArm')(S) ? glow(C.green, `<circle cx="172" cy="${y0 + 112}" r="8" fill="${C.green}"/>`) : '')); mcp(172, y0 + 388, 'N1', 'MCP_N1_SWITCH', 'MCP_annunN1');
        T(290, y0 + 30, 'IAS/MACH', 15); digits(290, y0 + 42, 124, 52, (S) => { if (S.test) return '888'; if (!on(S) || S('MCP_IASBlank') > 0) return ''; const v = S('MCP_IASMach'); return `${S('MCP_IASOverspeedFlash') > 0 ? '8' : S('MCP_IASUnderspeedFlash') > 0 ? 'A' : ''}${v < 10 ? v.toFixed(2).replace(/^0/, '') : num(v, 3)}`; }, { ghost: '8888', z: 34 });
        T(243, y0 + 132, 'C/O', 13); dot(243, y0 + 156, push('MCP_CO_SWITCH'), { w: 54, h: 80 }); knob(318, y0 + 168, 34, 'MCP_IASMach', { read: 'MCP_IASMach', pad: 11 }); T(318, y0 + 226, 'SEL', 13); T(290, y0 + 276, 'SPD INTV', 13); dot(290, y0 + 302, push('MCP_SPD_INTV_SWITCH'), { w: 90, h: 70 });
        mcp(272, y0 + 388, 'SPEED', 'MCP_SPEED_SWITCH', 'MCP_annunSPEED'); mcp(408, y0 + 116, 'VNAV', 'MCP_VNAV_SWITCH', 'MCP_annunVNAV'); mcp(376, y0 + 388, 'LVL CHG', 'MCP_LVL_CHG_SWITCH', 'MCP_annunLVL_CHG');
        T(526, y0 + 30, 'HEADING', 15); digits(526, y0 + 42, 104, 52, (S) => (S.test ? '888' : on(S) ? num(S('MCP_Heading'), 3) : ''), { ghost: '888' });
        const bank = [[-72, '10'], [-36, '15'], [0, '20'], [36, '25'], [72, '30']]; bank.forEach(([a, t]) => { const s = Math.sin(a * DEG), c = Math.cos(a * DEG); ln(`M${f1(526 + s * 50)} ${f1(y0 + 206 - c * 50)}L${f1(526 + s * 58)} ${f1(y0 + 206 - c * 58)}`, 2); T(f1(526 + s * 72), f1(y0 + 211 - c * 71), t, 14); });
        add(`<circle cx="526" cy="${y0 + 206}" r="46" fill="${C.shade}"/><circle cx="526" cy="${y0 + 206}" r="44" fill="url(#bez)"/>`); dyn((S) => `<path d="M526 ${y0 + 162}v12" stroke="${C.pointer}" stroke-width="5" transform="rotate(${bank[Math.min(4, Math.max(0, Math.round(S('MCP_BankLimitSel'))))][0]} 526 ${y0 + 206})"/>`); knob(526, y0 + 206, 31, 'MCP_Heading', { read: 'MCP_Heading', pad: 14 }); hit(436, y0 + 108, 180, 52, { do: 'select', name: 'MCP_BankLimitSel', values: [0, 1, 2, 3, 4], axis: 'x', mid: 526 }); T(526, y0 + 274, 'BANK LIMIT', 12);
        mcp(526, y0 + 388, 'HDG|SEL', 'MCP_HDG_SEL_SWITCH', 'MCP_annunHDG_SEL'); mcp(656, y0 + 60, 'LNAV', 'MCP_LNAV_SWITCH', 'MCP_annunLNAV'); mcp(656, y0 + 224, 'VOR|LOC', 'MCP_VOR_LOC_SWITCH', 'MCP_annunVOR_LOC'); mcp(656, y0 + 388, 'APP', 'MCP_APP_SWITCH', 'MCP_annunAPP');

        panel(y1, 474, ''); seps(y1, [594]);
        T(112, y1 + 30, 'ALTITUDE', 15); digits(112, y1 + 42, 166, 52, (S) => (S.test ? '88888' : on(S) ? String(Math.round(S('MCP_Altitude'))) : ''), { ghost: '88888' }); knob(92, y1 + 178, 36, 'MCP_Altitude', { read: 'MCP_Altitude', per: 0.15 }); T(182, y1 + 158, 'ALT INTV', 13); dot(182, y1 + 184, push('MCP_ALT_INTV_SWITCH'), { w: 70, h: 76 }); mcp(92, y1 + 380, 'ALT|HLD', 'MCP_ALT_HOLD_SWITCH', 'MCP_annunALT_HOLD');
        T(302, y1 + 30, 'VERT SPEED', 15); digits(302, y1 + 42, 166, 52, (S) => { if (S.test) return '+8888'; if (!on(S) || S('MCP_VertSpeedBlank') > 0) return ''; const v = S('MCP_VertSpeed'); return v ? `${v > 0 ? '+' : '-'}${num(v, 4)}` : '0000'; }, { ghost: '88888' });
        add(`<rect x="272" y="${y1 + 118}" width="60" height="140" rx="8" fill="${C.shade}"/><rect x="278" y="${y1 + 122}" width="48" height="132" rx="6" fill="url(#wheel)"/>${Array.from({ length: 15 }, (_, i) => `<path d="M279 ${y1 + 127 + i * 8.6}h46" stroke="#050505" stroke-width="2.4"/>`).join('')}`); T(358, y1 + 142, 'DN', 15); T(358, y1 + 246, 'UP', 15); ln(`M358 ${y1 + 150}v24l-5-9M358 ${y1 + 174}l5-9M358 ${y1 + 228}v-24l-5 9M358 ${y1 + 204}l5 9`); hit(262, y1 + 108, 120, 160, { do: 'turn', name: 'MCP_VertSpeed', wheel: true }); mcp(302, y1 + 380, 'V/S', 'MCP_VS_SWITCH', 'MCP_annunVS');
        T(492, y1 + 30, 'A/P ENGAGE', 16); T(446, y1 + 54, 'A', 16); T(540, y1 + 54, 'B', 16); mcp(446, y1 + 64, 'CMD', 'MCP_CMD_A_SWITCH', 'MCP_annunCMD_A'); mcp(540, y1 + 64, 'CMD', 'MCP_CMD_B_SWITCH', 'MCP_annunCMD_B'); mcp(446, y1 + 162, 'CWS', 'MCP_CWS_A_SWITCH', 'MCP_annunCWS_A'); mcp(540, y1 + 162, 'CWS', 'MCP_CWS_B_SWITCH', 'MCP_annunCWS_B');
        dyn((S) => { const down = S('MCP_DisengageBar') > 0; return `<rect x="396" y="${y1 + 270}" width="192" height="104" rx="6" fill="#0a0a0b" stroke="${C.shade}" stroke-width="3"/>${down ? Array.from({ length: 8 }, (_, i) => `<path d="M${402 + i * 24} ${y1 + 310}l18-34h10l-18 34z" fill="${C.amber}"/>`).join('') : ''}<rect x="396" y="${y1 + (down ? 312 : 274)}" width="192" height="58" rx="6" fill="url(#bez)" stroke="${C.edge}" stroke-width="1"/>${word(492, y1 + (down ? 350 : 312), 'DISENGAGE', 20, C.leg)}`; }); hit(392, y1 + 266, 200, 112, flip('MCP_DisengageBar', { hold: true }));
        T(656, y1 + 30, 'COURSE', 15); digits(656, y1 + 42, 96, 52, (S) => (S.test ? '888' : on(S) ? num(S('MCP_Course_1'), 3) : ''), { ghost: '888' }); knob(656, y1 + 168, 34, 'MCP_Course_1', { read: 'MCP_Course_1' }); fd(656, y1, 1);

        const y2 = 984; panel(y2, 486, ''); // the captain's EFIS control panel
        T(120, y2 + 34, 'MINS', 17); toggle(54, y2 + 118, 'EFIS_MinsSelBARO_0', [0, 1], { labels: ['RADIO', 'BARO'], wide: 84 }); knob(150, y2 + 108, 36, 'MINS'); btn(150, y2 + 164, 74, 42, 'RST', push('EFIS_CPT_MINIMUMS_RST'), { z: 16 });
        btn(268, y2 + 66, 74, 60, 'FPV', push('EFIS_CPT_FPV')); btn(268, y2 + 144, 74, 60, 'MTRS', push('EFIS_CPT_MTRS'));
        T(516, y2 + 34, 'BARO', 17); digits(390, y2 + 62, 118, 44, (S) => { if (S.test) return '88.88'; const v = S('BARO'); return !v ? '' : S('EFIS_BaroSelHPA_0') > 0 ? String(Math.round(v * 33.8639)) : v.toFixed(2); }, { z: 28, color: C.green }); btn(390, y2 + 144, 96, 60, 'STD', push('EFIS_CPT_BARO_STD'), { z: 18 }); knob(516, y2 + 118, 42, 'BARO', { read: 'BARO', per: 1500 }); toggle(646, y2 + 118, 'EFIS_BaroSelHPA_0', [0, 1], { labels: ['IN', 'HPA'], wide: 90 });
        ln(`M30 ${y2 + 222}H690`, 1.6);
        toggle(62, y2 + 312, 'EFIS_VORADFSel1_0', [0, 1, 2], { labels: ['VOR 1', 'OFF', 'ADF 1'], r: 23 }); toggle(658, y2 + 312, 'EFIS_VORADFSel2_0', [0, 1, 2], { labels: ['VOR 2', 'OFF', 'ADF 2'], r: 23, side: -1 });
        rotary(232, y2 + 316, 38, 'EFIS_ModeSel_0', [['APP', -66, 0], ['VOR', -22, 1], ['MAP', 22, 2], ['PLN', 66, 3]], { z: 16, R: 68 }); btn(232, y2 + 364, 70, 36, 'CTR', push('EFIS_CPT_MODE_CTR'), { z: 15 });
        rotary(466, y2 + 316, 38, 'EFIS_RangeSel_0', [['5', -112, 0], ['10', -80, 1], ['20', -48, 2], ['40', -16, 3], ['80', 16, 4], ['160', 48, 5], ['320', 80, 6], ['640', 112, 7]], { z: 16, R: 66 }); btn(466, y2 + 364, 70, 36, 'TFC', push('EFIS_CPT_RANGE_TFC'), { z: 15 });
        ['WXR', 'STA', 'WPT', 'ARPT', 'DATA', 'POS', 'TERR'].forEach((t, i) => btn(66 + i * 98, y2 + 416, 82, 50, t, push(`EFIS_CPT_${t}`), { z: 16 }));

        const y3 = 1478; panel(y3, 242, ''); // glareshield warning lights
        lamp(190, y3 + 50, 156, 74, 'FIRE WARN|BELL CUTOUT', C.red, 'WARN_annunFIRE_WARN_0', push('FIRE_WARN_LIGHT_LEFT')); lamp(530, y3 + 50, 156, 74, 'MASTER|CAUTION|PUSH TO RESET', C.amber, 'WARN_annunMASTER_CAUTION_0', push('MASTER_CAUTION_LIGHT_LEFT'));
        [[190, 'LEFT', ['FLT_CONT', 'IRS', 'FUEL', 'ELEC', 'APU', 'OVHT_DET']], [530, 'RIGHT', ['ANTI_ICE', 'HYD', 'DOORS', 'ENG', 'OVERHEAD', 'AIR_COND']]].forEach(([x, side, list]) => {
          add(`<rect x="${x - 160}" y="${y3 + 102}" width="320" height="124" rx="6" fill="${C.shade}"/>`);
          list.forEach((k, i) => lamp(x - 78 + Math.floor(i / 3) * 156, y3 + 125 + (i % 3) * 39, 154, 38, { FLT_CONT: 'FLT CONT', OVHT_DET: 'OVHT/DET', ANTI_ICE: 'ANTI-ICE', AIR_COND: 'AIR COND' }[k] || k, C.amber, `WARN_annun${k}`));
          hit(x - 160, y3 + 100, 320, 126, push(`SYSTEM_ANNUNCIATOR_PANEL_${side}`));
        });
      },

      // The left side of the forward overhead: two columns of panels, then the light and engine start strips below them.
      // PMDG's own notes have some of these backwards. Seen in a normal flight: the drives read 1, and the recorder, the three inhibits and the trim override read 0.
      o1() {
        block(6, 6, () => {
          panel(0, 502, '', 0, 352);
          T(115, 26, 'FLT CONTROL', 15); T(76, 45, 'A', 15); T(154, 45, 'B', 15);
          guard(76, 112, 'FCTL_FltControl_Sw_0', [0, 1, 2], 2, { h: 108, w: 42 }); guard(154, 112, 'FCTL_FltControl_Sw_1', [0, 1, 2], 2, { h: 108, w: 42 });
          for (const [x, t] of [[29, 'A ON'], [201, 'B ON']]) { T(x, 66, 'STBY|RUD', 12.5); T(x, 112, 'OFF', 12.5); T(x, 153, t, 12.5); }
          T(279, 25, 'STANDBY|HYD', 15); [['LOW|QUANTITY', 'LOW_QUANTITY'], ['LOW|PRESSURE', 'LOW_PRESSURE'], ['STBY|RUD ON', 'LOW_STBY_RUD_ON']].forEach(([t, k], i) => lamp(279, 67 + i * 32, 82, 31, t, C.amber, `FCTL_annun${k}`));
          [0, 1].forEach((i) => lamp(76 + i * 78, 192, 76, 31, 'LOW|PRESSURE', C.amber, `FCTL_annunFC_LOW_PRESSURE_${i}`));
          T(266, 170, 'ALTERNATE FLAPS', 14); guard(228, 238, 'FCTL_AltnFlaps_Sw_ARM', [0, 1], 0, { red: true, h: 110, w: 42 }); T(270, 200, 'OFF', 12); T(272, 288, 'ARM', 12);
          sw(306, 240, 'FCTL_AltnFlaps_Control_Sw', [0, 1, 2], { hold: true, wide: 66 }); T(306, 212, 'UP', 12); T(336, 244, 'OFF', 12); T(306, 276, 'DOWN', 12);
          T(115, 231, 'SPOILER', 15); T(88, 250, 'A', 15); T(142, 250, 'B', 15); guard(88, 314, 'FCTL_Spoiler_Sw_0', [0, 1], 1, { h: 106, w: 40, wide: 54 }); guard(142, 314, 'FCTL_Spoiler_Sw_1', [0, 1], 1, { h: 106, w: 40, wide: 54 });
          for (const x of [40, 190]) { T(x, 294, 'OFF', 12.5); T(x, 344, 'ON', 12.5); }
          T(115, 391, 'YAW DAMPER', 14); lamp(115, 414, 78, 31, 'YAW|DAMPER', C.amber, 'FCTL_annunYAW_DAMPER'); sw(115, 460, 'FCTL_YawDamper_Sw', [0, 1], { wide: 90, high: 34 }); T(76, 454, 'OFF', 12.5); T(76, 484, 'ON', 12.5);
          [['FEEL|DIFF PRESS', 'FEEL_DIFF_PRESS'], ['SPEED TRIM|FAIL', 'SPEED_TRIM_FAIL'], ['MACH TRIM|FAIL', 'MACH_TRIM_FAIL'], ['AUTO SLAT|FAIL', 'AUTO_SLAT_FAIL']].forEach(([t, k], i) => lamp(280, 342 + i * 33, 90, 32, t, C.amber, `FCTL_annun${k}`));
          add(screw(38, 206) + screw(310, 312) + screw(38, 470) + screw(310, 474));
        });
        block(6, 514, () => {
          panel(0, 362, '', 0, 352); head(19, 'NAVIGATION', 0, 352, 15);
          const src = (x, y, t, k, a, b) => { T(x, y - 40, t, 14); sw(x, y, k, [0, 1, 2], { across: true, wide: 66, high: 58 }); T(x - 46, y - 3, a, 12.5); T(x + 46, y - 3, b, 12.5); T(x, y + 38, 'NORMAL', 12.5); };
          src(88, 86, 'VHF NAV', 'NAVDIS_VHFNavSelector', 'BOTH|ON 1', 'BOTH|ON 2'); src(264, 86, 'IRS', 'NAVDIS_IRSSelector', 'BOTH|ON L', 'BOTH|ON R'); src(264, 192, 'FMC', 'NAVDIS_FMCSelector', 'BOTH|ON L', 'BOTH|ON R');
          head(248, 'DISPLAYS', 0, 352, 15); T(88, 266, 'SOURCE', 14); rotary(88, 330, 22, 'NAVDIS_SourceSelector', [['ALL|ON 1', -52, 0], ['AUTO', 0, 1], ['ALL|ON 2', 52, 2]], { R: 40, z: 11.5 }); src(264, 313, 'CONTROL PANEL', 'NAVDIS_ControlPaneSelector', 'BOTH|ON 1', 'BOTH|ON 2');
        });
        block(6, 884, () => { // fuel
          panel(0, 554, '', 0, 352);
          for (const e of [0, 1]) { const x = e ? 299 : 53; lamp(x, 30, 78, 31, 'ENG VALVE|CLOSED', C.blue, valve(`FUEL_annunENG_VALVE_CLOSED_${e}`)); lamp(x, 63, 78, 31, 'SPAR VALVE|CLOSED', C.blue, valve(`FUEL_annunSPAR_VALVE_CLOSED_${e}`)); lamp(e ? 284 : 68, 166, 76, 31, 'FILTER|BYPASS', C.amber, `FUEL_annunFILTER_BYPASS_${e}`); }
          gauge(176, 74, 58, 'FUEL_FuelTempNeedle', [['', -60], ['-40', -40], ['-20', -20], ['0', 0], ['20', 20], ['40', 40], ['', 60]], { from: -146, sweep: 292, z: 11, minor: 10, title: 'FUEL|TEMP', at: [0, 0.42], tz: 10.5 }); T(176, 124, '°C', 10);
          lamp(176, 166, 76, 31, 'VALVE|OPEN', C.blue, valve('FUEL_annunXFEED_VALVE_OPEN'));
          plate(2, 190, 348, 362, { light: true }); for (const y of [280]) for (const x of [2, 350]) add(`<circle cx="${x}" cy="${y}" r="17" fill="${C.panelB}"/>${screw(x < 9 ? 10 : 342, y)}`);
          flow('M61 206V424M291 206V424M61 238H140M212 238H291M130 238V282M222 238V282M61 400H128V424M291 400H224V424');
          K(98, 214, 'CROSS', 12.5); K(253, 214, 'FEED', 12.5);
          add(`<circle cx="176" cy="238" r="37" fill="${C.shade}" opacity=".3"/>`); dyn((S) => `<circle cx="178" cy="242" r="34" fill="#0006"/><circle cx="176" cy="238" r="34" fill="url(#knob)" stroke="${C.shade}"/><g transform="rotate(${S('FUEL_CrossFeedSw') > 0 ? 90 : 0} 176 238)"><rect x="165" y="204" width="22" height="68" fill="${C.ink}"/><rect x="170" y="204" width="12" height="68" fill="${C.cap}"/><path d="M176 204v68" stroke="${C.ink}" stroke-width="3"/></g>`); hit(134, 194, 84, 86, flip('FUEL_CrossFeedSw'));
          [['L', 142, 0], ['R', 210, 1]].forEach(([t, x, i]) => { lamp(x, 298, 67, 31, 'LOW|PRESSURE', C.amber, `FUEL_annunLOWPRESS_Ctr_${i}`); sw(x, 354, `FUEL_PumpCtrSw_${i}`, [0, 1], { wide: 60, high: 36 }); K(x + (i ? 30 : -30), 358, t, 12); }); K(176, 326, 'FUEL PUMPS', 11.5); K(176, 344, 'OFF', 11); K(176, 372, 'ON', 11); K(176, 394, 'CTR', 12);
          [['AFT', 47, 'Aft', 0], ['FWD', 119, 'Fwd', 0], ['FWD', 233, 'Fwd', 1], ['AFT', 305, 'Aft', 1]].forEach(([t, x, k, i]) => { lamp(x, 438, 70, 31, 'LOW|PRESSURE', C.amber, `FUEL_annunLOWPRESS_${k}_${i}`); sw(x, 498, `FUEL_Pump${k}Sw_${i}`, [0, 1], { wide: 66, high: 38 }); K(x, 469, t, 11.5); });
          K(176, 474, 'FUEL|PUMPS', 11.5); for (const x of [83, 269]) { K(x, 490, 'OFF', 11); K(x, 516, 'ON', 11); } K(83, 540, '1', 12.5); K(269, 540, '2', 12.5);
        });

        block(362, 6, () => { // meters and battery
          panel(0, 530, '', 0, 352);
          T(82, 27, 'DC AMPS', 13.5); T(270, 27, 'CPS FREQ', 13.5); win(176, 38, 252, 96);
          dyn((S) => { const row = (s, y, at) => at.map(([a, b, x]) => { const t = s.slice(a, b).trim(); return t ? `<text x="${x}" y="${y}" font-size="31" fill="${C.green}" class="seg">${esc(t)}</text>` : ''; }).join(''); const a = S.test ? '88888888' : S.text('ELEC_MeterDisplayTop').padEnd(12), b = S.test ? '8888888888888' : S.text('ELEC_MeterDisplayBottom').padEnd(12), s = row(a, 78, [[0, 4, 92], [4, 12, 262]]) + row(b, 123, [[0, 4, 92], [4, 8, 176], [8, 13, 262]]); return s ? glow(C.green, s) : ''; });
          T(82, 156, 'DC VOLTS', 13.5); T(176, 156, 'AC AMPS', 13.5); T(270, 156, 'AC VOLTS', 13.5);
          ['BAT_DISCHARGE', 'TR_UNIT', 'ELEC'].forEach((k, i) => lamp(64 + i * 78, 184, 77, 32, { BAT_DISCHARGE: 'BAT|DISCHARGE', TR_UNIT: 'TR UNIT' }[k] || k, C.amber, `ELEC_annun${k}`)); dot(300, 180, push('OH_ELEC_MAINT_SWITCH')); T(300, 209, 'MAINT', 11);
          ln('M32 217H320M176 226V494', 2.6);
          rotary(88, 300, 27, 'ELEC_DCMeterSelector', [['STBY|PWR', -135, 0], ['BAT|BUS', -90, 1], ['BAT', -45, 2], ['AUX BAT', 0, 3], ['TR1', 45, 4], ['TR2', 90, 5], ['TR3', 135, 6], ['TEST', 180, 7]], { R: 56, z: 12.5, low: 48 });
          rotary(266, 300, 27, 'ELEC_ACMeterSelector', [['STBY|PWR', -135, 0], ['GRD|PWR', -90, 1], ['GEN1', -45, 2], ['APU GEN', 0, 3], ['GEN2', 45, 4], ['INV', 90, 5], ['TEST', 135, 6]], { R: 56, z: 12.5, low: 42 });
          guard(76, 440, 'ELEC_BatSelector', [0, 1], 1, { h: 112, w: 42 }); T(118, 408, 'OFF', 13); T(132, 445, 'BAT', 15); T(118, 482, 'ON', 13);
          T(222, 396, 'CAB/|UTIL', 13); T(302, 396, 'IFE/PASS|SEAT', 13); sw(222, 456, 'ELEC_CabUtilSw', [0, 1], { wide: 70 }); sw(302, 456, 'ELEC_IFEPassSeatSw', [0, 1], { wide: 70 }); T(262, 446, 'OFF', 12.5); T(262, 480, 'ON', 12.5);
          T(98, 513, 'DC', 13); T(266, 513, 'AC', 13); ln('M32 508H80M116 508H168M184 508H248M284 508H320', 2.6);
        });
        block(362, 544, () => { // drives and standby power
          panel(0, 332, '', 0, 352); T(70, 31, '1', 16); T(282, 31, '2', 16); lamp(70, 54, 70, 32, 'DRIVE', C.amber, 'ELEC_annunDRIVE_0'); lamp(282, 54, 70, 32, 'DRIVE', C.amber, 'ELEC_annunDRIVE_1'); lamp(176, 42, 92, 34, 'STANDBY|PWR OFF', C.amber, 'ELEC_annunSTANDBY_POWER_OFF');
          T(176, 87, 'STANDBY POWER', 15.5); guard(176, 122, 'ELEC_StandbyPowerSelector', [0, 1, 2], 2, { across: true, h: 118, w: 44 }); T(114, 169, 'BAT', 14); T(176, 169, 'OFF', 14); T(240, 169, 'AUTO', 14);
          T(58, 130, 'DISCONNECT', 12.5); T(294, 130, 'DISCONNECT', 12.5); guard(62, 220, 'ELEC_IDGDisconnectSw_0', [1, 0], 1, { red: true, h: 142, w: 48 }); guard(290, 220, 'ELEC_IDGDisconnectSw_1', [1, 0], 1, { red: true, h: 142, w: 48 }); add(screw(176, 306));
        });
        block(362, 884, () => { // ground power, buses, generators, APU
          panel(0, 554, '', 0, 352); lamp(176, 26, 92, 32, 'GRD POWER|AVAILABLE', C.blue, 'ELEC_annunGRD_POWER_AVAILABLE');
          plate(2, 110, 348, 252, { light: true, d: 'M7 110H92q8 0 10 8q14 42 74 42t74-42q2-8 10-8H345q5 0 5 5V357q0 5-5 5H7q-5 0-5-5V115q0-5 5-5z' });
          add(`<rect x="148" y="46" width="56" height="98" rx="4" fill="${C.black}"/>`); T(176, 60, 'GRD PWR', 12.5); T(176, 78, 'OFF', 12); springy(176, 100, 'GRD_PWR'); T(176, 137, 'ON', 12);
          K(176, 174, 'BUS TRANSFER', 12.5); guard(176, 202, 'ELEC_BusTransSw_AUTO', [0, 1], 1, { across: true, h: 104, w: 38, wide: 48 }); const box = (x, s) => { add(`<rect x="${x - 8}" y="176" width="16" height="${s.length * 13 + 6}" rx="2" fill="${C.black}"/>`); Vert(x, 190, s, 12, 13); }; box(106, 'OFF'); box(247, 'AUTO');
          [[50, 0], [302, 1]].forEach(([x, i]) => { lamp(x, 170, 80, 31, 'TRANSFER|BUS OFF', C.amber, `ELEC_annunTRANSFER_BUS_OFF_${i}`); lamp(x, 202, 80, 31, 'SOURCE|OFF', C.amber, `ELEC_annunSOURCE_OFF_${i}`); lamp(x, 234, 80, 31, 'GEN OFF|BUS', C.blue, `ELEC_annunGEN_BUS_OFF_${i}`); });
          flow('M92 242H176V252M260 242H176M50 252V282M302 252V282M158 274V304H142M194 274V304H210'); lamp(176, 262, 80, 31, 'APU GEN|OFF BUS', C.blue, 'ELEC_annunAPU_GEN_OFF_BUS');
          [['GEN1', 50], ['APU_GEN1', 126], ['APU_GEN2', 226], ['GEN2', 302]].forEach(([k, x]) => springy(x, 304, k)); for (const x of [88, 264]) { K(x, 290, 'OFF', 11); K(x, 326, 'ON', 11); } K(50, 346, 'GEN 1', 12); K(176, 338, 'APU GEN', 12); K(302, 346, 'GEN 2', 12);
          [['MAINT', 'MAINT', C.blue], ['LOW OIL|PRESSURE', 'LOW_OIL_PRESSURE', C.amber], ['FAULT', 'FAULT', C.amber], ['OVER|SPEED', 'OVERSPEED', C.amber]].forEach(([t, k, c], i) => lamp(56 + i * 80, 385, 79, 32, t, c, `APU_annun${k}`));
          gauge(96, 477, 62, 'APU_EGTNeedle', [['0', 0], ['2', 200], ['4', 400], ['6', 600], ['8', 800], ['10', 1000]], { from: 100, sweep: 245, title: 'EGT', at: [0, -0.24], tz: 13, z: 13, minor: 4 }); T(100, 506, '°C x 100', 9.5);
          plate(178, 408, 164, 138); T(264, 427, 'L WIPER', 13.5); rotary(250, 494, 27, 'OH_WiperLSelector', [['PARK', 0, 0], ['INT', 42, 1], ['LOW', 84, 2], ['HIGH', 126, 3]], { R: 50, z: 12.5, low: 38 });
        });

        block(6, 1446, () => { // landing lights and the APU switch
          panel(0, 132, '', 0, 708); lock(0, 0); const y = 74, two = (a, b, k) => { sw(a, y, `${k}_0`, [0, 1], { wide: 60, high: 40 }); sw(b, y, `${k}_1`, [0, 1], { wide: 60, high: 40 }); T((a + b) / 2, y - 14, 'OFF', 12); T((a + b) / 2, y + 24, 'ON', 12); T(a, y + 47, 'L', 12.5); T(b, y + 47, 'R', 12.5); };
          T(230, 22, 'LANDING', 14); ln('M88 27v-9H188M272 18H372v9', 2.2); T(134, 40, 'RETRACTABLE', 11.5); T(326, 40, 'FIXED', 11.5);
          [82, 186].forEach((x, i) => { sw(x, y, `LTS_LandingLtRetractableSw_${i}`, [0, 1, 2], { wide: 74, high: 40 }); T(x, y + 47, 'LR'[i], 12.5); }); T(134, y - 14, 'RETRACT', 11.5); T(134, y + 5, 'EXTEND', 11.5); T(134, y + 24, 'ON', 11.5);
          two(292, 360, 'LTS_LandingLtFixedSw'); T(462, 22, 'RUNWAY|TURNOFF', 13); two(428, 496, 'LTS_RunwayTurnoffSw'); T(566, 30, 'TAXI', 14); sw(566, y, 'LTS_TaxiSw', [0, 1], { wide: 64, high: 40 }); T(594, y - 14, 'OFF', 12); T(594, y + 24, 'ON', 12);
          ln('M614 14V118', 2.6); T(646, 30, 'APU', 14); sw(646, y, 'APU_Selector', [0, 1, 2], { wide: 62, high: 42 }); T(680, y - 12, 'OFF', 12); T(680, y + 6, 'ON', 12); T(680, y + 28, 'START', 12);
        });
        block(6, 1586, () => {
          panel(0, 134, '', 0, 708); ln('M36 16V118M672 16V118', 2.6); T(354, 26, 'ENGINE START', 17);
          [[116, 0], [592, 1]].forEach(([x, i]) => { rotary(x, 76, 29, `ENG_StartSelector_${i}`, [['GRD', -66, 0], ['OFF', -22, 1], ['CONT', 24, 2], ['FLT', 66, 3]], { R: 58, z: 14 }); T(x, 126, i + 1, 15); lamp(i ? 484 : 224, 108, 92, 32, 'START VALVE|OPEN', C.amber, `ENG_StartValve_${i}`); });
          sw(354, 82, 'ENG_IgnitionSelector', [0, 1, 2], { across: true, wide: 80, high: 80, r: 15 }); T(354, 56, 'BOTH', 13.5); T(298, 78, 'IGN|L', 13.5); T(410, 78, 'IGN|R', 13.5); add(screw(354, 118));
        });
      },

      // The right side of the forward overhead
      o2() {
        block(6, 6, () => { // doors
          panel(0, 150, '', 0, 352);
          [['FWD|ENTRY', 'FWD_ENTRY', 1, 0], ['FWD|SERVICE', 'FWD_SERVICE', 2, 0], ['AIRSTAIR', 'AIRSTAIR', 0, 1], ['LEFT FWD|OVERWING', 'LEFT_FWD_OVERWING', 1, 1], ['RIGHT FWD|OVERWING', 'RIGHT_FWD_OVERWING', 2, 1], ['FWD|CARGO', 'FWD_CARGO', 3, 1], ['EQUIP', 'EQUIP', 0, 2], ['LEFT AFT|OVERWING', 'LEFT_AFT_OVERWING', 1, 2], ['RIGHT AFT|OVERWING', 'RIGHT_AFT_OVERWING', 2, 2], ['AFT|CARGO', 'AFT_CARGO', 3, 2], ['AFT|ENTRY', 'AFT_ENTRY', 1, 3], ['AFT|SERVICE', 'AFT_SERVICE', 2, 3]].forEach(([t, k, c, r]) => lamp(60 + c * 77.5, 26 + r * 33, 76, 32, t, C.amber, `DOOR_annun${k}`));
        });
        block(6, 164, () => { // window and probe heat
          panel(0, 440, '', 0, 352); const X = [50, 128, 224, 302];
          X.forEach((x, i) => { lamp(x, 36, 77, 31, 'OVERHEAT', C.amber, `ICE_annunOVERHEAT_${i}`); lamp(x, 70, 77, 31, 'ON', C.green, `ICE_annunON_${i}`); });
          plate(2, 92, 348, 344, { d: 'M7 92H345q5 0 5 5V205q0 5-5 5H266q-5 0-5 5V431q0 5-5 5H96q-5 0-5-5V215q0-5-5-5H7q-5 0-5-5V97q0-5 5-5z', screws: false }); add(screw(12, 104) + screw(340, 104) + screw(102, 422) + screw(250, 422));
          T(77, 112, 'L', 15); T(176, 112, 'WINDOW HEAT', 14); T(275, 112, 'R', 15); ['SIDE', 'FWD', 'FWD', 'SIDE'].forEach((t, i) => { const x = [38, 116, 236, 314][i]; T(x, 134, t, 13); sw(x, 163, `ICE_WindowHeatSw_${i}`, [0, 1], { wide: 60, high: 40 }); }); for (const x of [77, 275]) { T(x, 153, 'OFF', 12.5); T(x, 189, 'ON', 12.5); }
          T(176, 129, 'OVHT', 12); sw(176, 158, 'ICE_WindowHeatTestSw', [0, 1, 2], { wide: 58, high: 40 }); T(176, 194, 'PWR TEST', 12); ln('M100 205H252', 2.6);
          [['CAPT|PITOT', 'CAPT_PITOT', 'F/O|PITOT', 'FO_PITOT'], ['L ELEV|PITOT', 'L_ELEV_PITOT', 'R ELEV|PITOT', 'R_ELEV_PITOT'], ['L ALPHA|VANE', 'L_ALPHA_VANE', 'R ALPHA|VANE', 'R_ALPHA_VANE'], ['TEMP|PROBE', 'L_TEMP_PROBE', 'AUX|PITOT', 'AUX_PITOT']].forEach(([a, b, c, d], i) => { lamp(46, 246 + i * 35, 76, 33, a, C.amber, `ICE_annun${b}`); lamp(306, 246 + i * 35, 76, 33, c, C.amber, `ICE_annun${d}`); });
          T(176, 227, 'PROBE', 15); T(138, 250, 'A', 15); T(214, 250, 'B', 15); sw(138, 280, 'ICE_ProbeHeatSw_0', [0, 1], { wide: 64 }); sw(214, 280, 'ICE_ProbeHeatSw_1', [0, 1], { wide: 64 }); T(176, 270, 'AUTO', 12.5); T(176, 306, 'ON', 12.5); T(176, 330, 'HEAT', 15); T(176, 374, 'TAT TEST', 14); dot(176, 402, push('OH_ICE_TAT_TEST', { momentary: true }), { w: 90 });
        });
        block(6, 612, () => { // anti-ice
          panel(0, 264, '', 0, 352); lamp(58, 82, 78, 32, 'L VALVE|OPEN', C.blue, valve('ICE_annunVALVE_OPEN_0')); lamp(137, 82, 78, 32, 'R VALVE|OPEN', C.blue, valve('ICE_annunVALVE_OPEN_1'));
          [0, 1].forEach((i) => { const x = i ? 298 : 219; lamp(x, 47, 78, 32, 'COWL|ANTI-ICE', C.amber, `ICE_annunCOWL_ANTI_ICE_${i}`); lamp(x, 82, 78, 32, 'COWL VALVE|OPEN', C.blue, valve(`ICE_annunCOWL_VALVE_OPEN_${i}`)); });
          plate(22, 108, 308, 148); T(98, 132, 'WING ANTI-ICE', 14); T(256, 130, 'ENG|ANTI-ICE', 14); ln('M176 116V248', 2.6); sw(98, 182, 'ICE_WingAntiIceSw', [0, 1], { wide: 100 }); T(130, 172, 'OFF', 13); T(130, 208, 'ON', 13);
          [0, 1].forEach((i) => { const x = i ? 296 : 220; sw(x, 186, `ICE_EngAntiIceSw_${i}`, [0, 1], { wide: 70 }); T(x, 236, i + 1, 14); }); T(258, 176, 'OFF', 13); T(258, 212, 'ON', 13);
        });
        block(362, 6, () => { // temperature
          panel(0, 426, '', 0, 352); gauge(84, 88, 62, 'AIR_TemperatureNeedle', [['0', 0], ['20', 20], ['40', 40], ['60', 60], ['80', 80], ['100', 100]], { from: -135, sweep: 252, z: 12, minor: 4, of: (v) => (v - 32) / 1.8, title: 'TEMP', at: [0, -0.24], tz: 12 }); T(74, 134, '°C', 10);
          T(204, 28, 'AIR TEMP', 13); T(312, 28, 'PASS|CAB', 13); Vert(176, 56, 'SUPPLY', 11.5, 13.5); Vert(190, 70, 'DUCT', 11.5, 13.5); Vert(338, 108, 'PACK', 11.5, 13.5);
          rotary(262, 112, 26, 'AIR_TempSourceSelector', [['CONT|CAB', -140, 0], ['FWD', -92, 1], ['AFT', -48, 2], ['FWD', -10, 3], ['AFT', 34, 4], ['R', 92, 5], ['L', 138, 6]], { R: 58, z: 11.5, low: 44 }); ln('M212 164l-6-6q-22-46 6-92l6 5M252 60v-7q24-7 46 10l-4 7M318 104l8-1q3 32-14 56l-7-4', 2);
          T(150, 210, 'TRIM AIR', 14); sw(150, 242, 'AIR_TrimAirSwitch', [0, 1], { wide: 100 }); T(184, 232, 'OFF', 13); T(184, 270, 'ON', 13);
          [['CONT CAB', 'TEMP_CONT', 0], ['FWD CAB', 'TEMP_FWD', 1], ['AFT CAB', 'TEMP_AFT', 2]].forEach(([t, k, i]) => { const x = 68 + i * 108; lamp(x, 300, 80, 32, 'ZONE TEMP', C.amber, `AIR_annunZoneTemp_${i}`); T(x, 332, t, 13); T(x, 349, 'AUTO', 11.5); ln(`M${x - 40} 372q-6 12 -2 26M${x + 40} 372q6 12 2 26M${x} 353v5`, 2.2); knob(x, 384, 25, k, { pad: 14 }); T(x - 34, 414, 'C', 12.5); T(x + 34, 414, 'W', 12.5); });
        });
        block(362, 440, () => { // cabin altitude
          panel(0, 436, '', 0, 352); plate(266, 6, 80, 424, { screws: false }); T(306, 44, 'ALT|HORN|CUTOUT', 13); dot(306, 106, push('OH_CAB_ALT_HORN_CUTOUT_BUTTON'), { w: 76, h: 70 });
          add(`<path d="M52 10H224L258 44V214L224 248H52L18 214V44z" fill="${C.plateB}" stroke="${C.edge}" stroke-width="1.4"/>${[[60, 20], [216, 20], [248, 54], [248, 204], [216, 238], [60, 238], [28, 204], [28, 54]].map(([a, b], i) => screw(a, b, i * 25)).join('')}`);
          const r = 106; dial(138, 129, r); gauge(138, 129, r, 'AIR_CabinDPNeedle', [['0', 0], ['1', 1], ['2', 2], ['3', 3], ['4', 4], ['5', 5], ['6', 6], ['7', 7], ['8', 8], ['9', 9], ['10', 10]], { from: 0, sweep: 330, z: 12.5, minor: 5, bare: true, out: 0.76, band: [[8.65, 9.1, '#e0701f'], [9.1, 9.25, '#d3241c']], hands: [0.62] });
          gauge(138, 129, 62, 'AIR_CabinAltNeedle', [['', 0], ['5', 5], ['10', 10], ['15', 15], ['20', 20], ['25', 25], ['30', 30], ['35', 35], ['40', 40], ['50', 50]], { from: 0, sweep: 320, z: 9, bare: true, out: 0.7, hands: [0.46], of: (v) => v / 1000, pos: (v) => { const k = v, a = [[0, 0], [5, 72], [10, 124], [15, 163], [20, 197], [25, 226], [30, 252], [35, 274], [40, 293], [50, 320]]; for (let i = 1; i < a.length; i++) if (k <= a[i][0]) return (a[i - 1][1] + ((k - a[i - 1][0]) * (a[i][1] - a[i - 1][1])) / (a[i][0] - a[i - 1][0])) / 320; return 1; } });
          T(138, 105, 'CABIN|ALT', 10.5); T(138, 160, 'X 1000 FEET', 7.5); T(117, 47, 'PSI', 8.5); T(103, 36, 'DIFF PRESS', 7.5);
          gauge(140, 322, 63, 'AIR_CabinVSNeedle', [['4', -4], ['3', -3], ['2', -2], ['1', -1], ['.5', -0.5], ['0', 0], ['.5', 0.5], ['1', 1], ['2', 2], ['3', 3], ['4', 4]], { from: 96, sweep: 348, z: 12, out: 0.74, of: (v) => v / 1000, pos: (v) => { const k = v; return 0.5 + (Math.sign(k) * Math.pow(Math.min(4, Math.abs(k)) / 4, 0.55)) / 2; } });
          T(150, 300, 'CABIN CLIMB', 8.5); T(144, 352, '1000 FT PER MIN', 6.5); T(101, 306, 'UP', 9); T(101, 345, 'DN', 9);
          add(`<rect x="4" y="394" width="258" height="34" rx="3" fill="${C.black}"/>`); T(133, 408, 'PRESS DIFF LIMIT:|TAKEOFF &amp; LDG  .125 PSI', 11.5);
        });

        block(6, 884, () => { // hydraulics
          panel(0, 262, '', 0, 352); const X = [48, 126, 226, 304];
          [['eng', 0], ['elec', 0], ['elec', 1], ['eng', 1]].forEach(([k, i], j) => { if (k === 'elec') lamp(X[j], 52, 77, 32, 'OVERHEAT', C.amber, `HYD_annunOVERHEAT_elec_${i}`); lamp(X[j], 88, 77, 32, 'LOW|PRESSURE', C.amber, `HYD_annunLOW_PRESS_${k}_${i}`); });
          plate(2, 114, 348, 146, { light: true }); ln('', 0); add(`<path d="M176 122V214" stroke="${mix('#bfc9d2', '#4a4335', n)}" stroke-width="3"/>`);
          ['ENG 1', 'ELEC 2', 'ELEC 1', 'ENG 2'].forEach((t, j) => { K(X[j], 137, t, 13); sw(X[j], 178, `HYD_PumpSw_${j % 3 ? 'elec' : 'eng'}_${j > 1 ? 1 : 0}`, [0, 1], { wide: 68, high: 42 }); }); for (const x of [87, 265]) { K(x, 168, 'OFF', 12); K(x, 202, 'ON', 12); } K(87, 240, 'A', 14); K(176, 240, 'HYD PUMPS', 14); K(265, 240, 'B', 14);
        });
        block(6, 1154, () => { // pressurization
          panel(0, 392, '', 0, 352); [['AUTO|FAIL', 'AUTO_FAIL', C.amber], ['OFF SCHED|DESCENT', 'OFFSCHED_DESCENT', C.amber], ['ALTN', 'ALTN', C.green], ['MANUAL', 'MANUAL', C.green]].forEach(([t, k, c], i) => lamp(57 + i * 79.4, 32, 78, 33, t, c, `AIR_annun${k}`));
          plate(2, 56, 348, 332, { screws: false }); ln('M196 66V380M204 214H340', 2.6); T(100, 80, 'AUTO', 15); T(276, 80, 'MANUAL', 15);
          const alt = (k) => (S) => (S.test ? '88888' : S.text(k).trim());
          digits(100, 94, 124, 42, alt('AIR_DisplayFltAlt'), { z: 29, ghost: '88888' }); T(100, 158, 'FLT ALT', 14); knob(100, 190, 24, 'AIR_DisplayFltAlt'); digits(100, 238, 124, 42, alt('AIR_DisplayLandAlt'), { z: 29, ghost: '88888' }); T(100, 302, 'LAND ALT', 14); knob(100, 336, 26, 'AIR_DisplayLandAlt');
          dial(266, 124, 32); add(`<path d="M235 130a31 31 0 0 0 62 0z" fill="${C.plateB}"/>`); [-60, -30, 0, 30, 60].forEach((a) => ln(`M${f1(266 + Math.sin(a * DEG) * 28)} ${f1(130 - Math.cos(a * DEG) * 28)}L${f1(266 + Math.sin(a * DEG) * 22)} ${f1(130 - Math.cos(a * DEG) * 22)}`, 1.8));
          dyn((S) => { const v = S('AIR_CabinValveNeedle'), a = -62 + 124 * Math.min(1, Math.max(0, v / 100)); return `<path d="M-1.6 0L0-25L1.6 0z" fill="#fff" class="mv" data-at="266 130 ${a.toFixed(1)}" transform="translate(266 130) rotate(${a.toFixed(1)})"/>`; });
          Vert(336, 98, 'VALVE', 12.5); add(nut(268, 184, 14)); add(bat(268, 184, 14, 0, 0)); for (const [v, x] of [[0, 212], [2, 269]]) hit(x, 158, 56, 54, { do: 'spring', name: 'AIR_OutflowValveSwitch', value: v, rest: 1 }); T(228, 182, 'CLO|SE', 12); T(309, 182, 'OP|EN', 12);
          rotary(268, 316, 32, 'AIR_PressurizationModeSelector', [['AUTO', -48, 0], ['ALTN', 0, 1], ['MAN', 48, 2]], { R: 58, z: 13.5 }); add(screw(338, 374) + screw(18, 374));
        });
        block(362, 884, () => { // bleed air
          panel(0, 608, '', 0, 352); lamp(62, 28, 80, 32, 'DUAL|BLEED', C.amber, 'AIR_annunDualBleed'); lamp(143, 28, 80, 32, 'RAM DOOR|FULL OPEN', C.blue, 'AIR_annunRamDoorL'); lamp(290, 28, 80, 32, 'RAM DOOR|FULL OPEN', C.blue, 'AIR_annunRamDoorR');
          plate(2, 52, 348, 552, { light: true }); for (const x of [2, 350]) add(`<circle cx="${x}" cy="318" r="16" fill="${C.panelB}"/>${screw(x < 9 ? 10 : 342, 318)}`);
          K(74, 78, 'L RECIRC FAN', 12.5); K(278, 78, 'R RECIRC FAN', 12.5); [[52, 0, 1], [300, 1, -1]].forEach(([x, i, s]) => {
            sw(x, 118, `AIR_RecircFanSwitch_${i}`, [0, 1], { wide: 76 }); K(x + s * 37, 108, 'OFF', 11.5); K(x + s * 37, 140, 'AUTO', 11.5);
            K(x, 236, `${'LR'[i]} PACK`, 12.5); sw(x, 272, `AIR_PackSwitch_${i}`, [0, 1, 2], { wide: 80, high: 38 }); K(x + s * 38, 258, 'OFF', 11.5); K(x + s * 39, 276, 'AUTO', 11.5); K(x + s * 39, 294, 'HIGH', 11.5);
          });
          flow('M52 314V526M300 314V526M52 330H140M212 330H300M52 480H142V526M27 344V366H52M325 344V366H300');
          add(`<path d="M96 162L132 122M96 162L132 204" stroke="none"/>`); gauge(176, 164, 62, 'AIR_DuctPress_0', [['0', 0], ['20', 20], ['40', 40], ['60', 60], ['80', 80]], { from: 145, sweep: 255, z: 12.5, minor: 4, title: 'DUCT|PRESS', at: [0.55, -0.06], tz: 10, needles: ['AIR_DuctPress_0', 'AIR_DuctPress_1'], hands: [0.8, 0.8], letters: ['L', 'R'], out: 0.62 });
          K(300, 160, 'OVHT', 11.5); dot(300, 182, push('OH_WING_BODY_OVERHEAT_TEST_PUSH', { momentary: true })); K(300, 213, 'TEST', 11.5);
          K(176, 256, 'ISOLATION|VALVE', 12.5); K(176, 293, 'CLOSE', 11.5); sw(176, 324, 'AIR_IsolationValveSwitch', [0, 1, 2], { wide: 84, high: 34 }); K(218, 319, 'AUTO', 11.5); K(176, 365, 'OPEN', 11.5);
          K(27, 390, 'WNG|ANTI|ICE', 11); K(325, 390, 'WNG|ANTI|ICE', 11);
          [['PACK', 'PackTripOff'], ['WING-BODY|OVERHEAT', 'WingBodyOverheat'], ['BLEED|TRIP OFF', 'BleedTripOff']].forEach(([t, k], r) => [0, 1].forEach((i) => lamp(i ? 246 : 106, 392 + r * 33, 78, 32, t, C.amber, `AIR_annun${k}_${i}`)));
          K(176, 400, 'TRIP', 11.5); dot(176, 424, push('OH_BLEED_TRIP_RESET_BUTTON')); K(176, 456, 'RESET', 11.5);
          sw(52, 534, 'AIR_BleedAirSwitch_0', [0, 1], { wide: 76 }); sw(142, 534, 'AIR_APUBleedAirSwitch', [0, 1], { wide: 76 }); sw(300, 534, 'AIR_BleedAirSwitch_1', [0, 1], { wide: 80 }); K(97, 522, 'OFF', 11.5); K(97, 558, 'ON', 11.5); K(262, 522, 'OFF', 11.5); K(262, 558, 'ON', 11.5); K(52, 586, '1', 13); K(142, 586, 'APU', 13); K(300, 586, '2', 13); K(222, 591, 'BLEED', 13);
        });
        block(362, 1500, () => { panel(0, 46, '', 0, 352); add(`<rect x="24" y="4" width="304" height="38" fill="${C.black}"/>`); ln('M28 23H326M88 6V40M154 6V22M197 6V22M240 6V22M283 6V22', 1.6); T(56, 18, 'CAB ALT', 11); T(56, 37, 'FLT ALT', 11); ['LAND ALT', '2000', '4000', '6000', '8000'].forEach((t, i) => T([121, 175, 218, 261, 305][i], 18, t, 11)); ['&lt;FL160', 'FL220', 'FL260', 'FL320', 'FL410'].forEach((t, i) => T([130, 175, 218, 261, 304][i], 37, t, 10.5)); });

        block(6, 1554, () => { // exterior lights
          panel(0, 166, '', 0, 708); lock(666, 0); const y = 98;
          [['LOGO', 'LTS_LogoSw', 74], ['ANTI|COLLISION', 'LTS_AntiCollisionSw', 330], ['WING', 'LTS_WingSw', 452], ['WHEEL|WELL', 'LTS_WheelWellSw', 574]].forEach(([t, k, x]) => { const two = t.includes('|'); T(x, two ? 26 : 34, t, 15); T(x, y - 34, 'OFF', 13.5); sw(x, y, k, [0, 1], { wide: 112, high: 50, r: 15 }); T(x, y + 53, 'ON', 13.5); });
          T(200, 26, 'POSITION', 15); T(200, 46, 'STROBE &amp;|STEADY', 13); sw(200, y, 'LTS_PositionSw', [2, 1, 0], { wide: 124, high: 50, r: 15 }); T(240, y + 5, 'OFF', 13.5); T(200, y + 53, 'STEADY', 13.5);
        });
      },

      // The middle column of the forward overhead and the aft overhead above it
      o3() {
        block(6, 6, () => { // IRS display
          panel(0, 370, '', 0, 352); T(176, 25, 'IRS DISPLAY', 15); win(176, 40, 300, 48);
          dyn((S) => { const a = S.test ? '888888' : S.text('IRS_DisplayLeft').trim(), b = S.test ? '8888888' : S.text('IRS_DisplayRight').trim(); return a || b ? glow(C.digit, `<text x="104" y="74" font-size="25" fill="${C.digit}" class="seg">${esc(a)}</text><text x="250" y="74" font-size="25" fill="${C.digit}" class="seg">${esc(b)}</text>`) : ''; });
          plate(2, 102, 172, 266, { screws: false }); plate(178, 102, 172, 266, { screws: false }); add(screw(162, 114) + screw(190, 114) + screw(162, 356) + screw(190, 356) + screw(14, 114) + screw(338, 356));
          T(88, 126, 'DSPL SEL', 13); ln('M32 131v-9H54M122 122H144v9', 2); rotary(80, 204, 25, 'IRS_DisplaySelector', [['TEST', -86, 0], ['TK/GS', -50, 1], ['PPOS', -14, 2], ['WIND', 22, 3], ['HDG/STS', 58, 4]], { R: 56, z: 11.5 }); T(88, 262, 'SYS DSPL', 13); ln('M32 267v-9H54M122 258H144v9', 2); rotary(84, 328, 22, 'IRS_SysDisplay_R', [['L', -18, 0], ['R', 18, 1]], { R: 46, z: 13 });
          ['1', 'N|2', '3', 'W|4', 'H|5', 'E|6', '7', 'S|8', '9', 'ENT', '0', 'CLR'].forEach((t, i) => btn(214 + (i % 3) * 50, 124 + Math.floor(i / 3) * 56, 43, 46, t, push(`ISDU_KBD_${t.split('|').at(-1)}`), { z: t.length > 1 ? 15 : 18, fill: mix('#1d1f21', '#080808', n) }));
        });
        block(6, 384, () => { // IRS mode
          panel(0, 280, '', 0, 352); lamp(176, 32, 76, 31, 'GPS', C.amber, 'IRS_annunGPS'); [0, 1].forEach((i) => ['ALIGN', 'ON_DC', 'FAULT', 'DC_FAIL'].forEach((k, j) => lamp(56 + i * 162 + (j % 2) * 78, 84 + Math.floor(j / 2) * 33, 77, 32, k.replace('_', ' '), k === 'ALIGN' ? C.white : C.amber, `IRS_annun${k}_${i}`)));
          plate(20, 142, 312, 132, { screws: false }); add(screw(32, 226) + screw(320, 226)); [[96, 0], [256, 1]].forEach(([x, i]) => rotary(x, 218, 30, `IRS_ModeSelector_${i}`, [['OFF', -64, 0], ['ALIGN', -21, 1], ['NAV', 21, 2], ['ATT', 64, 3]], { R: 60, z: 13.5, hold: true })); T(142, 266, 'L', 14); T(176, 266, 'IRS', 14); T(210, 266, 'R', 14);
        });
        block(6, 672, () => { // service interphone and dome light
          panel(0, 204, '', 0, 352); add(`<rect x="3" y="3" width="172" height="198" rx="4" fill="${C.black}"/>`); T(89, 38, 'SERVICE|INTERPHONE', 14); T(89, 80, 'OFF', 13.5); sw(89, 114, 'COMM_ServiceInterphoneSw', [0, 1], { wide: 120, high: 50, r: 14 }); T(89, 166, 'ON', 13.5);
          plate(180, 6, 166, 192); T(263, 38, 'DOME WHITE', 14); T(263, 80, 'DIM', 13.5); sw(263, 114, 'LTS_DomeWhiteSw', [0, 1, 2], { wide: 120, high: 50, r: 14 }); T(302, 119, 'OFF', 13.5); T(263, 166, 'BRIGHT', 13.5);
        });
        block(362, 6, () => { // engine and oxygen
          panel(0, 380, '', 0, 352); T(176, 26, 'ENGINE', 15); T(80, 26, '1', 14); T(272, 26, '2', 14); lamp(80, 50, 82, 32, 'REVERSER', C.amber, 'ENG_annunREVERSER_0'); lamp(272, 50, 82, 32, 'REVERSER', C.amber, 'ENG_annunREVERSER_1');
          T(138, 88, 'EEC', 14); T(214, 88, 'EEC', 14); lamp(56, 126, 80, 34, 'ENGINE|CONTROL', C.amber, 'ENG_annunENGINE_CONTROL_0'); lamp(296, 126, 80, 34, 'ENGINE|CONTROL', C.amber, 'ENG_annunENGINE_CONTROL_1');
          [138, 214].forEach((x, i) => { add(`<rect x="${x - 33}" y="96" width="66" height="66" rx="4" fill="url(#bez)" stroke="${C.shade}" stroke-width="2"/><rect x="${x - 27}" y="102" width="54" height="54" rx="2" fill="${mix('#26272a', '#101011', n)}" stroke="#0a0a0b"/>${word(x, 124, 'ON', 14, C.ghost)}${word(x, 148, 'ALTN', 14, C.ghost)}`); dyn((S) => { let s = ''; if (S.test || S(`ENG_EECSwitch_${i}`) > 0) s += glow(C.white, word(x, 124, 'ON', 14, C.white)); if (lit(`ENG_annunALTN_${i}`)(S)) s += glow(C.amber, word(x, 148, 'ALTN', 14, C.amber)); return s; }); hit(x - 36, 90, 72, 78, { do: 'select', name: `ENG_EECSwitch_${i}`, values: [0, 1], axis: 'y', mid: 129, hold: true }); });
          plate(2, 176, 172, 202, { screws: false }); plate(178, 176, 172, 202, { screws: false }); T(88, 200, 'CREW OXYGEN', 13.5); gauge(88, 290, 68, 'OXY_Needle', [['0', 0], ['5', 60], ['10', 120], ['15', 180], ['20', 240]], { from: -128, sweep: 256, z: 14, minor: 5, title: 'OXY PRESS|PSI X 100', at: [0, 0.56], tz: 10 });
          T(264, 200, 'PASS OXYGEN', 13.5); guard(310, 274, 'OXY_SwNormal', [1, 0], 1, { h: 110, w: 44 }); T(245, 244, 'NORMAL', 13.5); T(268, 310, 'ON', 13.5); lamp(254, 352, 90, 33, 'PASS OXY|ON', C.amber, 'OXY_annunPASS_OXY_ON');
        });
        block(362, 394, () => { // recorder and warning tests
          panel(0, 290, '', 0, 352); add(`<rect x="28" y="4" width="296" height="80" rx="3" fill="${C.black}"/>`); T(116, 34, 'FLIGHT RECORDER', 13); T(62, 76, 'TEST', 13); T(130, 76, 'NORMAL', 13); ln('M212 10V78', 2.6); T(270, 22, 'MACH AIRSPEED|WARNING TEST', 12); T(242, 76, 'NO. 1', 12.5); T(300, 76, 'NO. 2', 12.5);
          guard(92, 116, 'FLTREC_SwNormal', [1, 0], 0, { across: true, h: 116, w: 44 }); lamp(185, 116, 58, 33, 'OFF', C.amber, 'FLTREC_annunOFF'); dot(244, 118, push('OH_WARNING_TEST_MACH_IAS_1_PUSH', { momentary: true }), { nutted: true, w: 54, h: 66 }); dot(302, 118, push('OH_WARNING_TEST_MACH_IAS_2_PUSH', { momentary: true }), { nutted: true, w: 54, h: 66 });
          ln('M6 160H346', 1.2); add(`<rect x="52" y="178" width="248" height="46" rx="5" fill="${C.black}"/>`); T(176, 197, 'STALL WARNING TEST', 14); T(108, 216, 'NO. 1', 12.5); T(244, 216, 'NO. 2', 12.5); dot(108, 250, push('OH_WARNING_TEST_STALL_1_PUSH', { momentary: true }), { nutted: true, w: 100 }); dot(244, 250, push('OH_WARNING_TEST_STALL_2_PUSH', { momentary: true }), { nutted: true, w: 100 });
        });
        block(362, 692, () => { // voice recorder
          panel(0, 184, '', 0, 352); T(176, 30, 'COCKPIT VOICE RECORDER|MICROPHONE MONITOR', 12.5);
          add(`<circle cx="72" cy="98" r="32" fill="#0c0d0e" stroke="${C.shade}" stroke-width="2"/><circle cx="72" cy="98" r="25" fill="url(#scr)"/>${[[0, 0], [12, 0], [-12, 0], [6, 11], [-6, 11], [6, -11], [-6, -11]].map(([a, b]) => `<circle cx="${72 + a}" cy="${98 + b}" r="4" fill="#1b1d1f"/>`).join('')}<circle cx="72" cy="146" r="6" fill="#0c140d" stroke="${C.shade}" stroke-width="2"/>`); dyn((S) => (lit('CVR_annunTEST')(S) ? glow(C.green, `<circle cx="72" cy="146" r="5" fill="${C.green}"/>`) : '')); T(72, 170, 'STATUS', 12.5);
          T(158, 82, 'ERASE', 12.5); dot(158, 108, push('OH_CVR_ERASE', { hold: true }), { color: '#d3261d', w: 68 }); T(228, 82, 'TEST', 12.5); dot(228, 108, push('OH_CVR_TEST', { momentary: true }), { w: 68 }); add(`${nut(298, 108, 12)}`); ln('M298 124V150', 2); T(286, 166, 'HEADPHONE', 12.5);
        });

        block(6, 884, () => { // the pedestal-side column: panel lights and cooling
          panel(0, 760, '', 0, 352); T(176, 34, 'CIRCUIT BREAKER', 15); dimmer(176, 118, 38, 'LTS_CircuitBreakerKnob', 14); head(204, 'PANEL', 0, 352, 15); dimmer(176, 296, 38, 'LTS_OvereadPanelKnob', 14); head(394, 'EQUIP COOLING', 0, 352, 15);
          [['SUPPLY', 'Supply', 92], ['EXHAUST', 'Exhaust', 260]].forEach(([t, k, x]) => { T(x, 434, t, 14.5); sw(x, 484, `AIR_EquipCooling${k}NORM`, [1, 0], { wide: 120, high: 50, r: 15 }); lamp(x, 564, 104, 36, 'OFF', C.amber, `AIR_annunEquipCooling${k}OFF`); }); T(176, 472, 'NORM', 14); T(176, 514, 'ALTN', 14);
          ln('M32 604H320', 2.6); T(176, 632, 'R WIPER', 15); rotary(166, 700, 30, 'OH_WiperRSelector', [['PARK', 0, 0], ['INT', 42, 1], ['LOW', 84, 2], ['HIGH', 126, 3]], { R: 56, z: 13.5, low: 42 });
        });
        block(362, 884, () => { // signs and calls
          panel(0, 760, '', 0, 352); T(176, 36, 'EMER EXIT LIGHTS', 15); lamp(92, 122, 94, 42, 'NOT|ARMED', C.amber, 'LTS_annunEmerNOT_ARMED'); guard(196, 122, 'LTS_EmerExitSelector', [0, 1, 2], 1, { h: 126, w: 50 }); T(246, 82, 'OFF', 14); T(258, 127, 'ARMED', 14); T(242, 176, 'ON', 14);
          ln('M32 236H320', 2.6); T(92, 282, 'NO|SMOKING', 14.5); T(260, 282, 'FASTEN|BELTS', 14.5); sw(92, 370, 'COMM_NoSmokingSelector', [0, 1], { wide: 120, high: 54, r: 15 }); sw(260, 370, 'COMM_FastenBeltsSelector', [0, 1, 2], { wide: 120, high: 54, r: 15 }); T(176, 350, 'OFF', 14); T(176, 375, 'AUTO', 14); T(176, 400, 'ON', 14);
          ln('M32 474H320', 2.6); T(92, 536, 'ATTEND', 14.5); T(260, 520, 'GRD|CALL', 14.5); dot(92, 578, push('OH_ATTND_CALL_SWITCH'), { w: 130, h: 80 }); dot(260, 578, push('OH_GRND_CALL_SWITCH'), { w: 130, h: 80 }); lamp(92, 668, 104, 38, 'CALL', C.blue, 'COMM_annunCALL'); lamp(260, 668, 104, 38, 'PA IN USE', C.white, 'COMM_annunPA_IN_USE');
          
        });
        block(6, 1652, () => { panel(0, 68, '', 0, 708); lock(0, 0, 68); lock(666, 0, 68); lamp(240, 34, 92, 36, 'PSEU', C.amber, 'WARN_annunPSEU'); [['LEFT|GEAR', 'LEFT'], ['NOSE|GEAR', 'NOSE'], ['RIGHT|GEAR', 'RIGHT']].forEach(([t, k], i) => lamp(410 + i * 94, 34, 92, 40, t, C.green, `GEAR_annunOvhd${k}`)); });
      },

      fwd() {
        panel(6, 200, '');
        [['A/P', 'AP', 'DSP_CPT_AP_RESET_SWITCH'], ['A/T', 'AT', 'DSP_CPT_AT_RESET_SWITCH']].forEach(([t, k, ev], i) => lamp(80 + i * 112, 58, 108, 62, `${t}|P/RST`, (S) => (S(`MAIN_annun${k}_0`) > 0 || S.test ? C.red : C.amber), (S) => S(`MAIN_annun${k}_0`) + S(`MAIN_annun${k}_Amber_0`) > 0, push(ev)));
        lamp(304, 58, 108, 62, 'FMC|P/RST', C.amber, 'MAIN_annunFMC_0', push('DSP_CPT_FMC_RESET_SWITCH')); lamp(432, 58, 136, 62, 'BELOW G/S|P-INHIBIT', C.amber, 'MAIN_annunBELOW_GS_0', push('DSP_CPT_BELOW_GS_INHIBIT_SWITCH')); lamp(604, 42, 156, 38, 'CABIN ALTITUDE', C.red, 'MAIN_annunCABIN_ALTITUDE'); lamp(604, 82, 156, 38, 'TAKEOFF CONFIG', C.red, 'MAIN_annunTAKEOFF_CONFIG');
        lamp(108, 142, 164, 42, 'SPEED BRAKE|ARMED', C.green, 'MAIN_annunSPEEDBRAKE_ARMED'); lamp(276, 142, 164, 42, 'SPEED BRAKE|DO NOT ARM', C.amber, 'MAIN_annunSPEEDBRAKE_DO_NOT_ARM'); lamp(444, 142, 164, 42, 'SPEEDBRAKES|EXTENDED', C.amber, 'MAIN_annunSPEEDBRAKE_EXTENDED'); lamp(612, 142, 164, 42, 'STAB OUT|OF TRIM', C.amber, 'MAIN_annunSTAB_OUT_OF_TRIM');

        block(6, 214, () => { // flaps and landing gear
          panel(0, 650, '', 0, 708); plate(12, 30, 312, 420, { screws: false }); add(screw(28, 46) + screw(308, 46) + screw(28, 434) + screw(308, 434));
          gauge(168, 178, 126, 'MAIN_TEFlapsNeedle_0', [['UP', 0], ['1', 1], ['2', 2], ['5', 5], ['10', 10], ['15', 15], ['25', 25], ['30', 30], ['40', 40]], { from: -90, sweep: 270, title: 'FLAPS', at: [-0.36, 0.46], tz: 22, z: 23, needles: ['MAIN_TEFlapsNeedle_1', 'MAIN_TEFlapsNeedle_0'], letters: ['R', 'L'], out: 0.66, pos: (v) => { const f = [0, 1, 2, 5, 10, 15, 25, 30, 40]; for (let i = 1; i < f.length; i++) if (v <= f[i]) return (i - 1 + (v - f[i - 1]) / (f[i] - f[i - 1])) / 8; return 1; } });
          lamp(168, 344, 190, 44, 'LE FLAPS|TRANSIT', C.amber, 'MAIN_annunLE_FLAPS_TRANSIT'); lamp(168, 392, 190, 44, 'LE FLAPS|EXT', C.green, 'MAIN_annunLE_FLAPS_EXT');
          // placard
          add(`<rect x="22" y="462" width="292" height="172" rx="4" fill="${C.black}" stroke="${C.edge}" stroke-width="1"/>`); T(168, 486, 'FLAPS LIMIT (IAS)', 16); ln('M34 494H302M168 500V606', 1.6); [['1', '250K'], ['2', '250K'], ['5', '250K'], ['10', '210K'], ['15', '200K'], ['25', '190K'], ['30', '175K'], ['40', '162K']].forEach(([a, b], i) => { const x = i < 4 ? 66 : 200, y = 517 + (i % 4) * 25; T(x, y, a, 17); T(x + 62, y, b, 17); }); T(168, 628, 'ALT FLAP EXT  230K', 14);
          [['NOSE', 1, 512, 0], ['LEFT', 0, 424, 92], ['RIGHT', 2, 600, 92]].forEach(([p, i, x, dy]) => { lamp(x, 40 + dy, 150, 42, `${p}|GEAR`, C.red, `MAIN_annunGEAR_transit_${i}`); lamp(x, 84 + dy, 150, 42, `${p}|GEAR`, C.green, `MAIN_annunGEAR_locked_${i}`); });
          add(`<rect x="346" y="216" width="350" height="420" rx="5" fill="${C.shade}" opacity=".32"/>`); T(430, 246, 'LANDING GEAR', 16);
          lever(430, 'MAIN_GearLever', [['UP', 306, 0], ['OFF', 426, 1], ['DN', 546, 2]], { w: 84, face: (x, y) => `<rect x="${x - 9}" y="${y}" width="18" height="${556 - y}" fill="url(#lev)" opacity=".9"/><circle cx="${x + 2}" cy="${y + 5}" r="42" fill="#0007"/><circle cx="${x}" cy="${y}" r="42" fill="${mix('#efeee6', '#4d4438', n)}" stroke="${C.shade}" stroke-width="3"/><circle cx="${x}" cy="${y}" r="31" fill="none" stroke="${mix('#23272a', '#0c0b0a', n)}" stroke-width="13"/><circle cx="${x}" cy="${y}" r="13" fill="url(#ball)"/><path d="M${x - 25} ${y - 18}a31 31 0 0 1 24 -13" stroke="#fff" stroke-width="3" opacity="${0.4 - 0.3 * n}" fill="none"/>` });
          add(`<rect x="546" y="262" width="142" height="248" rx="4" fill="${C.black}" stroke="${C.edge}" stroke-width="1"/>`); T(617, 288, 'LANDING GEAR|LIMIT (IAS)', 13.5); ln('M556 312H678M556 442H678', 1.6); [['OPERATING', 334, 13.5], ['EXTEND', 358, 13], ['270K - .82M', 376, 15], ['RETRACT', 402, 13], ['235K', 422, 15], ['EXTENDED', 470, 13.5], ['320K - .82M', 492, 15]].forEach(([t, y, z]) => T(617, y, t, z));
        });

        const a = 884; block(6, a, () => { // the panel between the displays
          panel(0, 336, '', 0, 708); const sep = (d) => ln(d, 2);
          T(96, 28, 'N1 SET', 15); rotary(96, 104, 30, 'MAIN_N1SetSelector', [['2', -100, 0], ['1', -40, 1], ['AUTO', 36, 2], ['BOTH', 96, 3]], { R: 58, z: 14.5 }); T(286, 28, 'SPD REF', 15); rotary(286, 104, 30, 'MAIN_SpdRefSelector', [['SET', -120, 0], ['AUTO', -80, 1], ['V1', -40, 2], ['VR', 0, 3], ['WT', 40, 4], ['VREF', 80, 5], ['BUG', 120, 6]], { R: 60, z: 13.5 });
          T(440, 28, 'FUEL FLOW', 15); T(440, 58, 'RESET', 13.5); sw(440, 96, 'MAIN_FuelFlowSelector', [0, 1, 2], { wide: 110, high: 54, r: 16 }); T(480, 101, 'RATE', 13.5); T(440, 154, 'USED', 13.5);
          T(608, 28, 'MFD', 15); [['ENG', 'ENG'], ['SYS', 'SYS'], ['C/R', 'C_R']].forEach(([t, k], i) => btn(608, 40 + i * 46, 118, 36, t, push(`MPM_MFD_${k}_BUTTON`), { z: 16 })); sep('M24 180H684');
          T(286, 204, 'AUTO BRAKE', 15); rotary(286, 278, 32, 'MAIN_AutobrakeSelector', [['RTO', -100, 0], ['OFF', -60, 1], ['1', -20, 2], ['2', 20, 3], ['3', 60, 4], ['MAX', 100, 5]], { R: 60, z: 15 }); lamp(96, 222, 150, 42, 'AUTO BRAKE|DISARM', C.amber, 'MAIN_annunAUTO_BRAKE_DISARM'); lamp(96, 270, 150, 42, 'ANTISKID|INOP', C.amber, 'MAIN_annunANTI_SKID_INOP');
          gauge(440, 262, 58, 'MAIN_BrakePressNeedle', [['0', 0], ['1', 1], ['2', 2], ['3', 3], ['4', 4]], { from: -120, sweep: 240, title: 'BRAKE|PRESS', at: [0, 0.4], tz: 9.5, z: 14, minor: 5, band: [[0, 1, '#c98a1c'], [1, 2.8, '#d9d9d2'], [2.8, 3.5, '#3aa04c'], [3.5, 4, '#c9281f']], pos: (v) => (v > 10 ? v / 4000 : v / 4) }); T(440, 306, 'PSI X 1000', 7);
          // the fuel totals from the engine display
          add(`<rect x="526" y="194" width="164" height="128" rx="6" fill="${C.shade}"/><rect x="532" y="200" width="152" height="116" rx="3" fill="#050607"/>`); dyn((S) => { const row = (y, t, k) => `<text x="560" y="${y}" font-size="15" fill="#5fd3ff">${t}</text><text x="672" y="${y + 1}" font-size="21" fill="#f2f4f2" style="text-anchor:end">${fuel(S, k)}</text>`; return `<text x="608" y="217" font-size="13" fill="#5fd3ff">FUEL LB</text>${row(243, 'CTR', 'FUEL_QtyCenter')}${row(268, '1', 'FUEL_QtyLeft')}${row(293, '2', 'FUEL_QtyRight')}`; });
        });

        const g = 1228; block(6, g, () => {
          panel(0, 156, '', 0, 708); T(198, 24, 'GROUND PROXIMITY', 14.5); ln('M32 28v-9H112M284 19H364v9', 2.2);
          [['FLAP', 'Flap'], ['GEAR', 'Gear'], ['TERR', 'Terr']].forEach(([t, k], i) => { const x = 64 + i * 92; T(x, 42, `${t} INHIBIT`, 11.5); guard(x, 90, `GPWS_${k}InhibitSw_NORM`, [1, 0], 0, { w: 38, h: 78, wide: 78 }); T(x, 146, 'NORM', 11.5); }); lamp(332, 52, 78, 30, 'INOP', C.amber, 'GPWS_annunINOP'); T(332, 88, 'SYS TEST', 12.5); dot(332, 114, push('GPWS_SYS_TEST_BTN', { momentary: true }), { w: 80 });
          ln('M392 14V142M556 14V142', 2.2); T(474, 24, 'NOSE WHEEL|STEERING', 13); T(436, 72, 'ALT', 13); guard(474, 96, 'MAIN_NoseWheelSteeringSwNORM', [0, 1], 1, { w: 40, h: 84, wide: 90 }); T(518, 134, 'NORM', 12.5);
          T(628, 26, 'LIGHTS', 14.5); T(628, 46, 'TEST', 12.5); sw(628, 84, 'MAIN_LightsSelector', [0, 1, 2], { wide: 120, high: 50, r: 15 }); T(664, 89, 'BRT', 12.5); T(628, 138, 'DIM', 12.5);
        });
        block(6, 1392, () => {
          panel(0, 166, '', 0, 708); T(144, 26, 'MAIN PANEL DUs', 14.5); rotary(144, 114, 32, 'MAIN_MainPanelDUSel_0', [['OUTBD|PFD', -88, 0], ['NORM', -44, 1], ['INBD|ENG PRI', 0, 2], ['INBD|PFD', 50, 3], ['INBD|MFD', 90, 4]], { R: 66, z: 12.5 }); T(384, 26, 'LOWER DU', 14.5); rotary(384, 114, 32, 'MAIN_LowerDUSel_0', [['ENG PRI', -55, 0], ['NORM', 0, 1], ['ND', 55, 2]], { R: 62, z: 14 });
          ln('M500 14V152', 2.2); T(604, 26, 'DISENGAGE|LIGHT TEST', 13); T(604, 66, '1', 14); sw(604, 102, 'MAIN_DisengageTestSelector_0', [0, 1, 2], { wide: 130, high: 48, r: 15 }); T(604, 154, '2', 14);
        });
        block(6, 1566, () => { panel(0, 154, '', 0, 708); [['MAIN PANEL', 'LTS_MainPanelKnob_0', 130], ['OVERHEAD PANEL', 'LTS_OvereadPanelKnob', 354], ['PEDESTAL PANEL', 'LTS_PedPanelKnob', 578]].forEach(([t, v, x]) => { dimmer(x, 92, 34, v, 13); T(x, 26, t, 14.5); }); });
      },

      ped() {
        const y0 = 6; panel(y0, 560, ''); T(150, 44, 'SPEED BRAKE', 18); T(586, 44, 'FLAP', 18);
        lever(116, 'SPEEDBRAKE', [['DOWN', 96, 0], ['ARMED', 200, 100], ['50%', 316, 250], ['FLIGHT|DETENT', 424, 337], ['UP', 520, 400]], { slide: true, w: 92 });
        lever(560, 'FLAPS', [['UP', 88, 0], ['1', 142, 1], ['2', 196, 2], ['5', 250, 5], ['10', 304, 10], ['15', 358, 15], ['25', 412, 25], ['30', 466, 30], ['40', 520, 40]], { w: 92 });
        [['1', 0, 306], ['2', 1, 424]].forEach(([t, i, x]) => { add(`<rect x="${x - 34}" y="330" width="68" height="178" rx="8" fill="#060606" stroke="${C.shade}" stroke-width="5"/>`); dyn((S) => { const y = S(`ENG_StartLever_${i}`) > 0 ? 346 : 442; return `<rect x="${x - 26}" y="${y}" width="52" height="52" rx="12" fill="url(#lvh)" stroke="${C.shade}" stroke-width="2"/><circle cx="${x}" cy="${y + 26}" r="13" fill="url(#ball)"/>`; }); T(x, 320, `ENG ${t}`, 16); hit(x - 52, 318, 104, 204, flip(`ENG_StartLever_${i}`, { hold: true })); });
        T(365, 372, 'IDLE', 14); T(365, 474, 'CUT-|OFF', 14); T(365, 540, 'ENGINE START LEVERS', 13);
        btn(306, 72, 100, 66, 'TO/GA', push('CONTROL_STAND_TOGA1_SWITCH'), { z: 19 }); btn(424, 72, 100, 66, 'A/T|DISENG', push('CONTROL_STAND_AT1_DISENGAGE_SWITCH'), { z: 14 }); btn(365, 156, 218, 48, 'HORN CUTOUT', push('CONTROL_STAND_HORN_CUTOUT_SWITCH'), { z: 16 });
        add(`<circle cx="306" cy="256" r="13" fill="#0b0c0d" stroke="${C.shade}" stroke-width="4"/>`); dyn((S) => (lit('PARKING_BRAKE')(S) ? glow(C.red, `<circle cx="306" cy="256" r="10" fill="${C.red}"/>`) : '')); T(306, 292, 'PARKING BRAKE', 14); btn(424, 228, 100, 58, 'PARKING|BRAKE|PULL', flip('PARKING_BRAKE'), { z: 13 });

        const f = 574; panel(f, 520, 'OVERHEAT / FIRE PROTECTION');
        [[0, 78], [1, 642]].forEach(([i, x]) => { lamp(x, f + 62, 112, 36, `ENG ${i + 1}|OVERHEAT`, C.amber, `FIRE_annunENG_OVERHEAT_${i}`); toggle(x, f + 160, `FIRE_OvhtDetSw_${i}`, [0, 1, 2], { labels: ['A', 'NORMAL', 'B'], r: 19, side: i ? -1 : 1, z: 12 }); T(x, f + 98, 'OVHT DET', 13); });
        [['WHEEL|WELL', 'WHEEL_WELL', C.red], ['FAULT', 'FAULT', C.amber], ['APU DET|INOP', 'APU_DET_INOP', C.amber]].forEach(([t, k, c], i) => lamp(214, f + 62 + i * 46, 108, 38, t, c, `FIRE_annun${k}`));
        [['APU BOTTLE|DISCHARGE', 'APU_BOTTLE_DISCHARGE'], ['L BOTTLE|DISCHARGE', 'BOTTLE_DISCHARGE_0'], ['R BOTTLE|DISCHARGE', 'BOTTLE_DISCHARGE_1']].forEach(([t, k], i) => lamp(506, f + 62 + i * 46, 108, 38, t, C.amber, `FIRE_annun${k}`));
        btn(360, f + 46, 130, 52, 'BELL CUTOUT', push('FIRE_BELL_CUTOUT_SWITCH'), { z: 17 }); T(360, f + 118, 'TEST', 15); [['FAULT|INOP', 0], ['OVHT|FIRE', 2]].forEach(([t, v], i) => btn(322 + i * 76, f + 128, 66, 52, t, { do: 'spring', name: 'FIRE_DetTestSw', value: v, rest: 1 }, { z: 13 }));
        [['FIRE_1', 'ENGINE_1', 0, 130, '1'], ['FIRE_APU', 'APU', 1, 360, 'APU'], ['FIRE_2', 'ENGINE_2', 2, 590, '2']].forEach(([name, ev, i, x, t]) => {
          const y = f + 226;
          add(`<rect x="${x - 88}" y="${y - 10}" width="176" height="108" rx="6" fill="url(#bez)" stroke="${C.shade}" stroke-width="3"/>${screw(x - 78, y)}${screw(x + 78, y)}${screw(x - 78, y + 88)}${screw(x + 78, y + 88)}`);
          dyn((S) => { const out = S(name) > 0, hot = S(`FIRE_HandleIlluminated_${i}`) > 0 || S.test, s = `<g transform="translate(${x} ${y + 44}) scale(${out ? 1.07 : 1})"><rect x="-66" y="-34" width="138" height="78" rx="20" fill="#000a"/><rect x="-68" y="-38" width="136" height="76" rx="20" fill="${hot ? '#ff3b2f' : mix('#b3241d', '#4c0f0b', n)}" stroke="#3a0705" stroke-width="3"/><path d="M-60-14q4-18 22-18H38q18 0 22 18" fill="#fff" opacity="${0.2 - 0.14 * n}"/><path d="M-56 16v10M-50 18v12M-44 19v13M56 16v10M50 18v12M44 19v13" stroke="#3a0705" stroke-width="3"/><text y="16" font-size="44" font-weight="700" fill="${hot ? '#fff' : mix('#fff3ee', '#ff9f92', n)}">${t}</text></g>`; return hot ? glow(C.red, s) : s; });
          hit(x - 88, y - 10, 176, 108, flip(name, { hold: true }));
          if (i === 1) btn(x, y + 112, 166, 50, 'DISCHARGE', push(`FIRE_HANDLE_${ev}_BOTTOM`, { hold: true }), { z: 15 }); else [['L', false, -44], ['R', true, 44]].forEach(([d, right, dx]) => btn(x + dx, y + 112, 78, 50, `DISCH|${d}`, push(`FIRE_HANDLE_${ev}_BOTTOM`, { hold: true, right }), { z: 14 }));
        });
        ln(`M30 ${f + 412}H690`, 2);
        T(110, f + 458, 'EXT|TEST', 16); [['1', 0], ['2', 2]].forEach(([t, v], i) => btn(214 + i * 82, f + 436, 72, 56, t, { do: 'spring', name: 'FIRE_ExtinguisherTestSw', value: v, rest: 1 }, { z: 20 })); ['L', 'R', 'APU'].forEach((t, i) => lamp(400 + i * 104, f + 464, 92, 44, t, C.green, `FIRE_annunExtinguisherTest_${i}`));

        const c = 1102; panel(c, 262, 'CARGO FIRE');
        [['FWD', 0, 'FWD'], ['AFT', 1, 'AFT']].forEach(([t, i, k]) => { const x = 84 + i * 116; lamp(x, c + 62, 104, 38, t, C.red, `CARGO_annun${t}`); toggle(x, c + 166, `CARGO_DetSelect_${i}`, [0, 1, 2], { labels: ['A', 'NORM', 'B'], label: i ? '' : '', r: 18 }); lamp(x, c + 236, 90, 30, 'EXT', C.green, `CARGO_annunExtTest_${i}`); });
        T(142, c + 100, 'DET SELECT', 14); [['FWD', 0], ['AFT', 1]].forEach(([t, i]) => { const x = 316 + i * 112; dyn((S) => { const o = S(`CARGO_ArmedSw_${i}`) > 0; return `<rect x="${x - 48}" y="${c + 60}" width="96" height="64" rx="6" fill="#0b0c0d" stroke="${C.shade}" stroke-width="4"/>${word(x, c + 98, 'ARMED', 18, o ? C.white : C.ghost, 0.88, ' font-weight="700"')}`; }); T(x, c + 148, `${t} ARM`, 15); hit(x - 54, c + 52, 108, 106, flip(`CARGO_ArmedSw_${i}`, { hold: true })); });
        lamp(378, c + 176, 188, 38, 'DETECTOR FAULT', C.amber, 'CARGO_annunDETECTOR_FAULT'); lamp(378, c + 220, 188, 38, 'DISCH', C.amber, 'CARGO_annunDISCH'); btn(584, c + 58, 170, 62, 'TEST', push('CARGO_FIRE_TEST_SWITCH', { momentary: true }), { z: 19 }); btn(584, c + 142, 170, 88, 'DISCH', push('CARGO_FIRE_DISC_SWITCH', { hold: true }), { z: 18, fill: mix('#8e1f18', '#2c0705', n) });

        const t0 = 1372, spring = (x, y, w, h, t, name, by) => btn(x, y, w, h, t, { do: 'step', name, by }, { z: 15 }); panel(t0, 348, '');
        for (const x of [240, 508]) ln(`M${x} ${t0 + 20}V${t0 + 328}`, 2);
        T(124, t0 + 34, 'STAB TRIM', 16); [['MAIN|ELECT', 'TRIM_StabTrimMainElecSw_NORMAL', 74], ['AUTO|PILOT', 'TRIM_StabTrimAutoPilotSw_NORMAL', 174]].forEach(([t, k, x]) => { T(x, t0 + 62, t, 13); guard(x, t0 + 146, k, [1, 0], 1, { w: 42, h: 92, wide: 84 }); T(x, t0 + 94, 'NORMAL', 11.5); T(x, t0 + 212, 'CUTOUT', 12); });
        ln(`M24 ${t0 + 228}H224`, 1.6); T(124, t0 + 250, 'STAB TRIM', 13); guard(124, t0 + 292, 'TRIM_StabTrimSw_NORMAL', [1, 0], 0, { w: 38, h: 66, wide: 110 }); T(58, t0 + 282, 'OVERRIDE', 12); T(190, t0 + 312, 'NORMAL', 12);
        T(374, t0 + 34, 'AILERON', 16); spring(316, t0 + 48, 104, 78, 'LEFT|WING|DOWN', 'AILERON_TRIM', -1); spring(432, t0 + 48, 104, 78, 'RIGHT|WING|DOWN', 'AILERON_TRIM', 1); ln(`M258 ${t0 + 146}H492`, 1.6); T(374, t0 + 172, 'RUDDER', 16); knob(374, t0 + 238, 44, 'RUDDER_TRIM', { pad: 14 }); ln(`M322 ${t0 + 212}q8-24 28-33M426 ${t0 + 212}q-8-24-28-33`, 2); T(284, t0 + 300, 'NOSE|LEFT', 14); T(464, t0 + 300, 'NOSE|RIGHT', 14);
        T(608, t0 + 34, 'FLT DK DOOR', 16); lamp(560, t0 + 60, 92, 32, 'LOCK FAIL', C.amber, 'PED_annunLOCK_FAIL'); lamp(656, t0 + 60, 92, 32, 'AUTO UNLK', C.amber, 'PED_annunAUTO_UNLK'); rotary(608, t0 + 156, 32, 'PED_FltDkDoorSel', [['UNLKD', -60, 0], ['AUTO', 0, 2], ['DENY', 60, 3]], { R: 58, z: 14 });
        ln(`M526 ${t0 + 206}H690`, 1.6); T(560, t0 + 230, 'FLOOD', 14); dimmer(560, t0 + 286, 25, 'LTS_PedFloodKnob', 10); T(656, t0 + 230, 'PANEL', 14); dimmer(656, t0 + 286, 25, 'LTS_PedPanelKnob', 10);
      },

      rad() {
        const radio = (y, k, name, z) => {
          panel(y, 232, ''); T(360, y + 32, name === 'VHF' ? `VHF COMM ${k}` : `NAV ${k}`, 17);
          T(150, y + 34, 'ACTIVE', 15); digits(150, y + 44, 230, 72, freq(`${name === 'VHF' ? 'COM' : 'NAV'}${k}_ACT`, name === 'VHF' ? 3 : 2), { z: 42 }); T(570, y + 34, 'STANDBY', 15); digits(570, y + 44, 230, 72, freq(`${name === 'VHF' ? 'COM' : 'NAV'}${k}_STBY`, name === 'VHF' ? 3 : 2), { z: 42 });
          const id = `${name === 'VHF' ? 'COM' : 'NAV'}${k}`; btn(360, y + 46, 124, 70, '', push(`${id}_SWAP`)); ln(`M328 ${y + 68}h64l-10-9M392 ${y + 84}h-64l10 9`, 3.4); T(360, y + 112, 'TFR', 11);
          [['MHZ', 470], ['KHZ', 622]].forEach(([t, x]) => { knob(x, y + 174, 40, `${id}_${t}`, { read: `${id}_STBY`, per: t === 'MHZ' ? 20 : 720, pad: 16 }); T(x - 70, y + 180, t, 15); });
          btn(150, y + 140, 110, 60, 'TEST', push(`${id}_TEST_SWICTH`, { momentary: true }), { z: 17 });
        };
        radio(6, 1, 'VHF'); radio(246, 2, 'VHF'); radio(486, 1, 'NAV'); radio(726, 2, 'NAV');
        const a = 966; panel(a, 372, 'AUDIO CONTROL PANEL'); T(360, a + 56, 'MIC SELECTOR', 14);
        ['VHF1', 'VHF2', 'VHF3', 'HF1', 'HF2', 'FLT', 'SVC', 'PA'].forEach((t, i) => btn(56 + i * 87, a + 64, 76, 62, t.replace(/(\D)(\d)/, '$1 $2'), set('COMM_SelectedMic_0', i), { bar: (S) => S.ready && S('COMM_SelectedMic_0') === i, z: 16, color: C.white }));
        ['VHF1', 'VHF2', 'VHF3', 'HF1', 'HF2', 'FLT', 'SVC', 'PA', 'NAV1', 'NAV2', 'ADF1', 'ADF2', 'MKR', 'SPKR'].forEach((t, i) => { const x = 62 + (i % 7) * 99.4, y = a + 192 + Math.floor(i / 7) * 96; add(`<circle cx="${x}" cy="${y + 2}" r="31" fill="${C.shade}"/>`); dyn((S) => { const o = S(`REC_${t}`) > 0, s = `<circle cx="${x}" cy="${y}" r="${o ? 28 : 25}" fill="url(#${o ? 'cap' : 'knob'})" stroke="${C.shade}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="9" fill="${o ? C.green : '#141516'}"/>`; return o ? glow('#4dea6d88', s) : s; }); T(x, y + 50, t.replace(/(\D)(\d)/, '$1 $2'), 14); hit(x - 46, y - 40, 92, 94, flip(`REC_${t}`)); });
        const x0 = 1346; panel(x0, 374, 'TRANSPONDER / TCAS');
        digits(150, x0 + 56, 220, 84, (S) => (S.test ? '8888' : on(S) || S.ready ? num(S('SQUAWK'), 4) : ''), { z: 54 }); T(150, x0 + 164, 'ATC CODE', 15);
        [1, 2, 3, 4].forEach((k) => { const x = 58 + (k - 1) * 62; btn(x, x0 + 178, 54, 62, '', { do: 'step', name: `SQUAWK_${k}`, by: 1 }); btn(x, x0 + 290, 54, 62, '', { do: 'step', name: `SQUAWK_${k}`, by: -1 }); ln(`M${x - 12} ${x0 + 215}l12-14l12 14M${x - 12} ${x0 + 314}l12 14l12-14`, 4); dyn((S) => word(x, x0 + 274, S.test ? 8 : num(S('SQUAWK'), 4)[k - 1], 26, C.leg)); });
        rotary(446, x0 + 158, 46, 'XPDR_ModeSel', [['STBY', -100, 0], ['ALT RPTG|OFF', -50, 1], ['XPNDR', 0, 2], ['TA', 50, 3], ['TA/RA', 100, 4]], { R: 78, z: 16 });
        btn(640, x0 + 62, 108, 70, 'IDENT', push('TCAS_IDENT'), { z: 19 }); lamp(640, x0 + 168, 108, 34, 'ATC FAIL', C.amber, 'XPDR_annunFAIL'); btn(640, x0 + 208, 108, 48, 'TEST', push('TCAS_TEST', { momentary: true }), { z: 16 });
        toggle(376, x0 + 312, 'XPDR_XpndrSelector_2', [0, 1], { labels: ['1', '2'], label: 'XPNDR', r: 18 }); toggle(516, x0 + 312, 'XPDR_AltSourceSel_2', [0, 1], { labels: ['1', '2'], label: 'ALT SOURCE', r: 18 });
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
        panel(276, 1444, ''); add(`<rect x="18" y="301" width="684" height="1320" rx="8" fill="${C.black}" stroke="${C.edge}" stroke-width="1.2"/>`); T(360, 325, `${title.toUpperCase()} CHECKLIST`, 20); ln('M36 334H684', 1.6);
        const step = Math.min(116, 1220 / items.length);
        items.forEach(([what, say, test], i) => {
          const y = 390 + i * step;
          dyn((S) => { const c = checked(now, S)[i], col = c ? C.green : todo; const s = `<rect x="36" y="${y - 20}" width="40" height="40" rx="4" fill="#0b0c0d" stroke="${col}" stroke-width="2.4"/>${c ? `<path d="M45 ${y}l9 10l16-20" fill="none" stroke="${col}" stroke-width="5"/>` : ''}<g style="text-anchor:start">${word(96, y + 8, what, 24, col, 0.88, ' style="text-anchor:start"')}</g>${word(684, y + 8, say, 24, col, 0.88, ' style="text-anchor:end"')}`; return s; });
          add(`<path d="M96 ${y + step / 2}H684" stroke="${C.edge}" stroke-width="1" opacity=".5"/>`); if (test) T(56, y + 34, 'AUTO', 10);
          hit(20, y - step / 2, 680, step, test ? { do: 'none', id: i } : { do: 'tick', id: `${now}:${i}` });
        });
        dyn((S) => (S.at >= 0 ? `<rect x="22" y="${390 + S.at * step - step / 2 + 3}" width="676" height="${step - 6}" rx="6" fill="none" stroke="${C.amber || '#ffb000'}" stroke-width="4"/>` : ''));
        btn(126, 1640, 200, 62, 'CLEAR MY TICKS', { do: 'untick' }, { z: 17 }); btn(336, 1640, 190, 62, 'READ TO ME', { do: 'read' }, { z: 17, bar: (S) => S.at >= 0 }); btn(574, 1640, 256, 62, now + 1 < CHECKLISTS.length ? `NEXT: ${CHECKLISTS[now + 1][0].toUpperCase()}` : 'BACK TO THE FIRST', { do: 'list', list: (now + 1) % CHECKLISTS.length }, { z: 17 });
      },
    };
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
      if (tabs.length > 4) (is ? legend : base).push(`<g transform="translate(${x - 17} 1838) scale(1.4)" fill="none" stroke="${c}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${icon}</g>${word(x, 1897, esc(name.toUpperCase()), f1(Math.min(18, (w - 8) / (name.length * 0.6))), c)}`); // many tabs: the name goes under its picture
      else (is ? legend : base).push(`<g transform="translate(${x - half} 1850) scale(1.5)" fill="none" stroke="${c}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${icon}</g>${word(x - half + 44, 1876, esc(name.toUpperCase()), z, c, 0.88, ' style="text-anchor:start"')}`);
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
<linearGradient id="pan" x2=".2" y2="1"><stop stop-color="${C.panelA}"/><stop offset="1" stop-color="${C.panelB}"/></linearGradient><linearGradient id="plt" x2=".2" y2="1"><stop stop-color="${C.plateA}"/><stop offset="1" stop-color="${C.plateB}"/></linearGradient><linearGradient id="crm" x2=".2" y2="1"><stop stop-color="${C.cream}"/><stop offset="1" stop-color="${C.creamB}"/></linearGradient><linearGradient id="bez" x2=".4" y2="1"><stop stop-color="${mix('#4a4d50', '#1d1d1e', n)}"/><stop offset=".25" stop-color="${mix('#2a2c2e', '#121213', n)}"/><stop offset="1" stop-color="#0c0c0d"/></linearGradient><linearGradient id="key" x2="0" y2="1"><stop stop-color="${C.key2}"/><stop offset="1" stop-color="${C.key}"/></linearGradient>
<linearGradient id="scr" x2="1" y2="1"><stop stop-color="${mix('#c6cbce', '#2a2a2a', n)}"/><stop offset="1" stop-color="${mix('#6b7276', '#0c0c0c', n)}"/></linearGradient><radialGradient id="nut" cx=".4" cy=".3"><stop stop-color="${mix('#f0e9dc', '#4a4336', n)}"/><stop offset=".6" stop-color="${mix('#a39d90', '#26221b', n)}"/><stop offset="1" stop-color="${mix('#5e5a52', '#0c0b0a', n)}"/></radialGradient>
<linearGradient id="lev" x2="1" y2="0"><stop stop-color="${C.metalB}"/><stop offset=".4" stop-color="${C.metalA}"/><stop offset="1" stop-color="${mix('#5d5648', '#12100d', n)}"/></linearGradient><linearGradient id="lvh" x2="0" y2="1"><stop stop-color="${mix('#d9dcda', '#4f473b', n)}"/><stop offset="1" stop-color="${C.metalB}"/></linearGradient>
<radialGradient id="ball" cx=".35" cy=".3"><stop stop-color="${mix('#ffffff', '#8c7f6a', n)}"/><stop offset="1" stop-color="${mix('#757c80', '#191612', n)}"/></radialGradient><linearGradient id="knob" x2="1" y2="1"><stop stop-color="${C.knobA}"/><stop offset="1" stop-color="${C.knobB}"/></linearGradient>
<linearGradient id="cap" x2=".6" y2="1"><stop stop-color="${C.cap}"/><stop offset="1" stop-color="${mix('#5f666a', '#171613', n)}"/></linearGradient><linearGradient id="wheel" x2="0" y2="1"><stop stop-color="#0a0a0a"/><stop offset=".5" stop-color="${mix('#8b9296', '#3a362e', n)}"/><stop offset="1" stop-color="#0a0a0a"/></linearGradient>
<filter id="nf"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="7" result="t"/><feDiffuseLighting in="t" surfaceScale="1.5" diffuseConstant="1" lighting-color="#fff" result="l"><feDistantLight azimuth="235" elevation="52"/></feDiffuseLighting><feColorMatrix in="l" values="1.6 0 0 0 -.76 0 1.6 0 0 -.76 0 0 1.6 0 -.76 0 0 0 0 .2"/></filter><pattern id="noise" width="180" height="180" patternUnits="userSpaceOnUse"><rect width="180" height="180" filter="url(#nf)"/></pattern></defs>`;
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
