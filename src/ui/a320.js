// The Fenix A320 pages: what they look like and which cockpit variables each control reads and writes.
// Shared with the app, which only accepts writes to variables that a control here uses.
// Everything is drawn on a 720×1920 board. `glow` runs from 0 (daylight) to 1 (night, panel lights at full).
(function (root) {
  const DEG = Math.PI / 180;
  const Ecam = typeof module !== 'undefined' && module.exports ? require('./ecam') : root.Ecam;
  const SUBS = [['ap', 'AUTO|PILOT'], ['o1', 'OVHD 1|SYSTEMS'], ['o2', 'OVHD 2|LIGHTS'], ['rad', 'RADIO'], ['ecam', 'ECAM'], ['ped', 'PEDESTAL'], ['mcdu', 'MCDU'], ['chk', 'CHECK|LISTS']];

  /* ---- Checklists ---- */

  // Each item: what to check, what it should say, and how to tell from the aircraft. Items without a test are ticked by hand.
  // For simulator use. The lights say more than the switches here: an OFF light that is dark, with power on, means on.
  const powered = (S) => S('B_FCU_POWER') > 0;
  const offLight = (...names) => (S) => powered(S) && names.every((n) => !S.lamp(`I_${n}_L`)); // on, because OFF is dark
  const onLight = (...names) => (S) => names.every((n) => S.lamp(`I_${n}_L`));
  const isOffLight = (...names) => (S) => powered(S) && names.every((n) => S.lamp(`I_${n}_L`));
  const at = (name, ...ok) => (S) => ok.includes(Math.round(S(name)));
  const all = (...tests) => (S) => tests.map((t) => t(S)).every(Boolean); // runs every test, so names() finds each reading
  const pumps = ['LEFT_1', 'LEFT_2', 'CENTER_1', 'CENTER_2', 'RIGHT_1', 'RIGHT_2'].map((k) => `OH_FUEL_${k}`);
  const adirs = (v) => all(...[1, 2, 3].map((k) => at(`S_OH_NAV_IR${k}_MODE`, v)));
  const armed = (S) => powered(S) && S('A_FC_SPEEDBRAKE') < 0.5, stowed = (S) => Math.abs(S('A_FC_SPEEDBRAKE') - 1) < 0.2;
  const CHECKLISTS = [
    ['Cockpit prep', [
      ['BATTERIES 1 + 2', 'ON', offLight('OH_ELEC_BAT1', 'OH_ELEC_BAT2')], ['ADIRS 1, 2, 3', 'NAV', adirs(1)], ['CREW OXYGEN', 'ON', offLight('OH_OXYGEN_CREW_OXYGEN')], ['NAV &amp; LOGO LIGHTS', 'ON', at('S_OH_EXT_LT_NAV_LOGO', 1, 2)],
      ['NO SMOKING SIGNS', 'AUTO', at('S_OH_SIGNS_SMOKING', 1)], ['PARKING BRAKE', 'ON', at('S_MIP_PARKING_BRAKE', 1)], ['LANDING GEAR LEVER', 'DOWN', at('S_MIP_GEAR', 1)], ['FLAPS', 'UP', at('S_FC_FLAPS', 0)], ['FUEL QUANTITY', 'CHECKED'], ['MCDU', 'PROGRAMMED'], ['BRIEFING', 'DONE'],
    ]],
    ['Before start', [
      ['PARKING BRAKE', 'ON', at('S_MIP_PARKING_BRAKE', 1)], ['SEAT BELT SIGNS', 'ON', at('S_OH_SIGNS', 1)], ['ADIRS', 'NAV', adirs(1)], ['FUEL PUMPS', 'ON', offLight(...pumps)], ['APU BLEED', 'ON', onLight('OH_PNEUMATIC_APU_BLEED')],
      ['BEACON', 'ON', at('S_OH_EXT_LT_BEACON', 1)], ['ALTIMETER', 'QNH SET'], ['TAKEOFF DATA', 'SET'], ['WINDOWS AND DOORS', 'CLOSED'],
    ]],
    ['After start', [
      ['ENGINES 1 + 2', 'RUNNING', all(at('S_ENG_MASTER_1', 1), at('S_ENG_MASTER_2', 1))], ['ENGINE MODE', 'NORM', at('S_ENG_MODE', 1)], ['APU BLEED', 'OFF', (S) => powered(S) && !S.lamp('I_OH_PNEUMATIC_APU_BLEED_L')], ['APU MASTER', 'OFF', (S) => powered(S) && !S.lamp('I_OH_ELEC_APU_MASTER_L')],
      ['GROUND SPOILERS', 'ARMED', armed], ['FLAPS', 'TAKEOFF', at('S_FC_FLAPS', 1, 2, 3)], ['ANTI ICE', 'AS NEEDED'], ['RUDDER TRIM', 'ZERO', (S) => powered(S) && Math.abs(S('N_FC_RUDDER_TRIM_DECIMAL')) < 0.35], ['PITCH TRIM', 'SET'], ['ECAM STATUS', 'CHECKED'],
    ]],
    ['Before takeoff', [
      ['FLIGHT CONTROLS', 'CHECKED'], ['FLAPS', 'TAKEOFF', at('S_FC_FLAPS', 1, 2, 3)], ['GROUND SPOILERS', 'ARMED', armed], ['AUTOBRAKE', 'MAX', onLight('MIP_AUTOBRAKE_MAX')], ['TCAS', 'TA/RA', at('S_XPDR_MODE', 2)], ['TRANSPONDER', 'AUTO OR ON', at('S_XPDR_OPERATION', 1, 2)],
      ['PREDICTIVE WINDSHEAR', 'AUTO', (S) => S('S_WR_PRED_WS') > 0], ['STROBE', 'ON', at('S_OH_EXT_LT_STROBE', 1, 2)], ['LANDING LIGHTS', 'ON', all(at('S_OH_EXT_LT_LANDING_L', 2), at('S_OH_EXT_LT_LANDING_R', 2))], ['NOSE LIGHT', 'TO', at('S_OH_EXT_LT_NOSE', 2)], ['T.O CONFIG', 'NO BLUE'], ['CABIN', 'READY'],
    ]],
    ['After takeoff', [
      ['LANDING GEAR', 'UP', at('S_MIP_GEAR', 0)], ['FLAPS', 'ZERO', at('S_FC_FLAPS', 0)], ['GROUND SPOILERS', 'DISARMED', stowed], ['PACKS 1 + 2', 'ON', offLight('OH_PNEUMATIC_PACK_1', 'OH_PNEUMATIC_PACK_2')], ['ALTIMETER', 'STD', (S) => powered(S) && !(S('I_FCU_EFIS1_QNH') > 0)],
      ['LANDING LIGHTS', 'OFF', all(at('S_OH_EXT_LT_LANDING_L', 0, 1), at('S_OH_EXT_LT_LANDING_R', 0, 1))], ['NOSE LIGHT', 'OFF', at('S_OH_EXT_LT_NOSE', 0)], ['SEAT BELT SIGNS', 'AS NEEDED'],
    ]],
    ['Approach', [
      ['BRIEFING', 'DONE'], ['ECAM STATUS', 'CHECKED'], ['SEAT BELT SIGNS', 'ON', at('S_OH_SIGNS', 1)], ['ALTIMETER', 'QNH', (S) => S('I_FCU_EFIS1_QNH') > 0], ['MINIMUMS', 'SET'], ['LANDING LIGHTS', 'ON', all(at('S_OH_EXT_LT_LANDING_L', 2), at('S_OH_EXT_LT_LANDING_R', 2))],
      ['AUTOBRAKE', 'LO OR MED', (S) => [S.lamp('I_MIP_AUTOBRAKE_LO_L'), S.lamp('I_MIP_AUTOBRAKE_MED_L')].some(Boolean)], ['ENGINE MODE', 'AS NEEDED'],
    ]],
    ['Landing', [
      ['LANDING GEAR', '3 GREENS', (S) => [1, 2, 3].map((k) => S.lamp(`I_MIP_GEAR_${k}_L`)).every(Boolean)], ['FLAPS', '3 OR FULL', at('S_FC_FLAPS', 3, 4)], ['GROUND SPOILERS', 'ARMED', armed], ['AUTOTHRUST', 'ON', (S) => S.lamp('I_FCU_ATHR')], ['GO-AROUND ALTITUDE', 'SET'], ['CABIN', 'READY'], ['ECAM MEMO', 'NO BLUE'],
    ]],
    ['After landing', [
      ['GROUND SPOILERS', 'DISARMED', stowed], ['FLAPS', 'UP', at('S_FC_FLAPS', 0)], ['LANDING LIGHTS', 'OFF', all(at('S_OH_EXT_LT_LANDING_L', 0, 1), at('S_OH_EXT_LT_LANDING_R', 0, 1))], ['NOSE LIGHT', 'TAXI', at('S_OH_EXT_LT_NOSE', 1)], ['STROBE', 'AUTO', at('S_OH_EXT_LT_STROBE', 1)],
      ['TCAS', 'STBY', at('S_XPDR_MODE', 0)], ['PREDICTIVE WINDSHEAR', 'OFF', (S) => powered(S) && !(S('S_WR_PRED_WS') > 0)], ['APU', 'AVAIL', (S) => S.lamp('I_OH_ELEC_APU_START_U')],
    ]],
    ['Parking', [
      ['PARKING BRAKE', 'ON', at('S_MIP_PARKING_BRAKE', 1)], ['ENGINES 1 + 2', 'OFF', (S) => [S('S_ENG_MASTER_1'), S('S_ENG_MASTER_2')].every((v) => v < 0.5)], ['APU BLEED', 'ON', onLight('OH_PNEUMATIC_APU_BLEED')], ['SEAT BELT SIGNS', 'OFF', at('S_OH_SIGNS', 0)], ['BEACON', 'OFF', at('S_OH_EXT_LT_BEACON', 0)], ['FUEL PUMPS', 'OFF', isOffLight(...pumps)], ['NOSE LIGHT', 'OFF', at('S_OH_EXT_LT_NOSE', 0)],
    ]],
    ['Securing', [
      ['ADIRS 1, 2, 3', 'OFF', adirs(0)], ['CREW OXYGEN', 'OFF', isOffLight('OH_OXYGEN_CREW_OXYGEN')], ['APU BLEED', 'OFF', (S) => !S.lamp('I_OH_PNEUMATIC_APU_BLEED_L')], ['EXTERIOR LIGHTS', 'OFF', all(at('S_OH_EXT_LT_NAV_LOGO', 0), at('S_OH_EXT_LT_STROBE', 0), at('S_OH_EXT_LT_BEACON', 0))], ['SIGNS', 'OFF', all(at('S_OH_SIGNS', 0), at('S_OH_SIGNS_SMOKING', 0))],
      ['APU MASTER', 'OFF', (S) => !S.lamp('I_OH_ELEC_APU_MASTER_L')], ['BATTERIES', 'OFF'],
    ]],
  ];
  // What is done in one list: 'auto' from the aircraft, 'hand' ticked by a person, or ''.
  const checked = (list, S) => CHECKLISTS[list][1].map(([, , test], i) => (test ? (S.ready && test(S) ? 'auto' : '') : S.ticks?.has(`${list}:${i}`) ? 'hand' : ''));

  function mix(a, b, t) {
    const h = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), A = h(a), B = h(b);
    return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
  }
  const pad = (v, n) => String(Math.abs(Math.round(v))).padStart(n, '0');
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  /* ---- MCDU screen ---- */

  // The Fenix sends each row as text with letters for color (a c g m w y) and size (s l) mixed in.
  const MCDU_COLOR = { a: '#ffb03a', c: '#4fc8ff', g: '#5cf06a', m: '#ff7ce5', w: '#f2f4f2', y: '#ffe95a' };
  const MCDU_GLYPH = { '#': '☐', '&': 'Δ', '¤': '↑', '¥': '↓', '¢': '→', '£': '←' };
  const unescape_ = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&amp;/g, '&');
  function mcduRow(text) {
    const out = [];
    let color = 'w', large = true;
    for (const c of text) {
      if (MCDU_COLOR[c]) color = c; else if (c === 's' || c === 'l') large = c === 'l';
      else out.push({ c: MCDU_GLYPH[c] || c, color, large });
    }
    return out.slice(0, 24);
  }
  function mcduScreen(xml) {
    const one = (tag) => unescape_(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1] || '');
    const lines = [...xml.matchAll(/<line(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/line>)/g)].map((m) => mcduRow(unescape_(m[1] || '')));
    return { title: mcduRow(one('title')), lines: lines.slice(0, 12), scratch: mcduRow(one('scratchpad')) };
  }

  /* ---- Drawing ---- */

  // Returns the parts that only change with the lighting (base), the parts that follow the aircraft (live), and the touch areas (hits).
  function board(sub, n, extra = {}) {
    const C = {
      panelA: mix('#647c8a', '#0b0e16', n), panelB: mix('#526976', '#070910', n), edge: mix('#8fa5b0', '#141a26', n), shade: mix('#2f3f49', '#020306', n), gap: mix('#1a2127', '#000000', n),
      leg: mix('#f3f4ee', '#ffb765', n), line: mix('#eef0ea', '#ff9c48', n), green: mix('#7fe08c', '#a9e23f', n), frame: mix('#d9c9b8', '#ffc27a', n), key: mix('#1c1f21', '#050505', n), key2: mix('#2b2f31', '#0a0808', n),
      ghost: mix('#4c5154', '#17110d', n), metalA: mix('#f4f4f2', '#7a4d33', n), metalB: mix('#8d9191', '#1c1210', n), knobA: mix('#f3f3ef', '#3c312d', n), knobB: mix('#a9adac', '#0e0c0d', n),
      blue: mix('#59c8ff', '#3fbcff', n), amber: '#ffab33', red: '#ff4b3e', green2: '#7dff7a', white: '#ffffff', lit: mix('#ff9a4a', '#ff8a3a', n), dim: mix('#a9b5bd', '#8a5e38', n),
    };
    const base = [], legend = [], lines = [], live = [], hits = [];
    const add = (s) => base.push(s), dyn = (fn) => live.push(fn);
    const hit = (x, y, w, h, o) => hits.push({ x, y, w, h, ...o });

    const T = (x, y, s, z = 19) => legend.push(`<text x="${x}" y="${y}" font-size="${z}">${s}</text>`);
    const V = (x, y, s, z = 22, g = 1.12) => [...s].forEach((c, i) => T(x, y + i * z * g, c, z));
    const ln = (x1, y1, x2, y2, w = 2.2) => legend.push(`<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${C.line}" stroke-width="${w}"/>`);
    const g = (d) => lines.push(`<path d="${d}" fill="none" stroke="${C.green}" stroke-width="4.5"/>`);
    const ar = (x, y, r) => lines.push(`<path d="M-8 -7L8 0L-8 7z" fill="${C.green}" transform="translate(${x} ${y}) rotate(${r})"/>`);
    const glow = (color, s) => `<g class="an" style="--c:${color}">${s}</g>`;
    const screw = (x, y, a, r = 10) => add(`<g transform="translate(${x} ${y})"><circle r="${r + 2.5}" fill="${C.shade}"/><circle r="${r}" fill="url(#scr)"/><rect x="${-r}" y="-1.7" width="${2 * r}" height="3.4" fill="${C.shade}" transform="rotate(${a})"/></g>`);
    function panel(x, y, w, h, sc = [25, -40, 70, 10]) {
      add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="url(#pan)"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="url(#noise)" opacity="${0.5 - 0.32 * n}"/><path d="M${x + 2} ${y + h - 4}V${y + 4}q0-2 2-2H${x + w - 4}" fill="none" stroke="${C.edge}" stroke-width="1.6"/><path d="M${x + 4} ${y + h - 1.5}H${x + w - 1.5}V${y + 4}" fill="none" stroke="${C.shade}" stroke-width="2.4"/>`);
      screw(x + 17, y + 17, sc[0]); screw(x + w - 17, y + 17, sc[1]);
      if (sc.length > 2) { screw(x + 17, y + h - 17, sc[2]); screw(x + w - 17, y + h - 17, sc[3]); }
    }
    const head = (y, s, x1 = 40, x2 = 680) => { const w = s.length * 8.2 + 16, m = (x1 + x2) / 2; T(m, y + 8, s, 24); ln(x1, y, m - w, y); ln(m + w, y, x2, y); };
    const win = (x, y, w, h) => add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#060505" stroke="${C.shade}" stroke-width="5"/>`);
    // A readout in the orange segment font. read(S) returns the text, or '' for a dark window.
    const digits = (x, y, z, read) => dyn((S) => { const s = read(S); return s ? glow(C.lit, `<text x="${x}" y="${y}" font-size="${z}" fill="${C.lit}" class="seg">${s}</text>`) : ''; });
    const small = (x, y, s, z, on) => dyn((S) => (on(S) ? `<text x="${x}" y="${y}" font-size="${z}" fill="${C.lit}">${s}</text>` : ''));
    const isOn = (lamp) => (S) => (typeof lamp === 'function' ? !!lamp(S) : !!lamp && S.lamp(lamp));

    // Square push button with two annunciators: [text, color, lamp]
    function key(cx, y, s, a, b, act, { boxB = true } = {}) {
      const x = cx - s / 2, z = s * 0.205;
      add(`<rect x="${x - 5}" y="${y - 5}" width="${s + 10}" height="${s + 10}" rx="3" fill="${C.shade}"/><rect x="${x}" y="${y}" width="${s}" height="${s}" rx="2" fill="url(#key)"/><rect x="${x + 7}" y="${y + 7}" width="${s - 14}" height="${s - 14}" fill="${C.key}" stroke="${C.ghost}" stroke-width="1"/>`);
      legend.push(`<rect x="${x - 3}" y="${y - 3}" width="${s + 6}" height="${s + 6}" rx="2.5" fill="none" stroke="${C.frame}" stroke-width="${1.8 + n * 1.2}"/>`);
      const put = (t, yy, boxed) => {
        if (!t) return;
        const [txt, color, lamp] = t;
        const face = (c) => `<text x="${cx}" y="${yy}" font-size="${txt.length > 5 ? z * 0.8 : z}" fill="${c}" letter-spacing=".5">${txt}</text>${boxed ? `<rect x="${x + 13}" y="${yy - z * 1.02}" width="${s - 26}" height="${z * 1.36}" fill="none" stroke="${c}" stroke-width="2"/>` : ''}`;
        add(face(C.ghost));
        dyn((S) => (isOn(lamp)(S) ? glow(color, face(color)) : ''));
      };
      put(a, y + s * 0.4, false); put(b, y + s * 0.76, boxB);
      if (act) hit(x - 6, y - 22, s + 12, s + 30, act);
    }
    const lk = (x, y, label, a, b, act, s = 84, z = 17) => { label.split('|').forEach((t, i, r) => T(x, y - 14 - (r.length - 1 - i) * 18, t, z)); key(x, y, s, a, b, act); };
    const U = (name, text = 'FAULT', color = C.amber) => [text, color, `I_${name}_U`];
    const OFF = (name) => ['OFF', C.white, `I_${name}_L`];
    const ON = (name) => ['ON', C.blue, `I_${name}_L`];
    const flip = (name, o = {}) => ({ do: 'flip', name, ...o });
    const push = (name, o = {}) => ({ do: 'press', name, ...o });
    const none = ['', C.white, null];

    function fcu(cx, y, w, h, text, name, lamp) {
      add(`<rect x="${cx - w / 2 - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" rx="4" fill="${C.shade}"/><rect x="${cx - w / 2}" y="${y}" width="${w}" height="${h}" rx="3" fill="url(#key)"/>`);
      const bars = (c) => [0, 1, 2].map((i) => `<rect x="${cx - 19}" y="${y + 12 + i * 9}" width="38" height="4.6" rx="1" fill="${c}"/>`).join('');
      add(bars(C.ghost)); dyn((S) => (S.lamp(lamp) ? glow('#4dff5a', bars('#6dff6a')) : ''));
      T(cx, y + h - 13, text);
      hit(cx - w / 2 - 6, y - 6, w + 12, h + 12, push(name));
    }
    // Plain push button with an engraved label and an optional light bar.
    function btn(cx, y, w, h, text, act, { lamp, z = 17, color = '#6dff6a' } = {}) {
      add(`<rect x="${cx - w / 2 - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" rx="4" fill="${C.shade}"/><rect x="${cx - w / 2}" y="${y}" width="${w}" height="${h}" rx="3" fill="url(#key)"/>`);
      if (lamp) {
        const bar = (c) => `<rect x="${cx - w * 0.24}" y="${y + 10}" width="${w * 0.48}" height="5" rx="1" fill="${c}"/>`;
        add(bar(C.ghost)); dyn((S) => (isOn(lamp)(S) ? glow(color, bar(color)) : ''));
      }
      const ls = text.split('|');
      ls.forEach((v, i) => T(cx, y + h / 2 + z * 0.36 + (lamp ? 6 : 0) + (i - (ls.length - 1) / 2) * z * 1.08, v, z));
      hit(cx - w / 2 - 5, y - 5, w + 10, h + 10, act);
    }
    // Toggle switch. values lists the positions from top to bottom.
    function toggle(x, y, name, values, { r = 33, flat = false, white = false, wide = 104, hold = false } = {}) {
      add(`<circle cx="${x}" cy="${y}" r="${r + 3}" fill="${C.shade}"/><circle cx="${x}" cy="${y}" r="${r}" fill="url(#nut)"/><circle cx="${x}" cy="${y}" r="${r * 0.62}" fill="#050505" stroke="${mix('#5b5f61', '#1a120e', n)}" stroke-width="2"/>`);
      legend.push(`<path d="M${x - r - 1} ${y - 4}A${r + 1} ${r + 1} 0 1 0 ${x + r + 1} ${y - 4}" fill="none" stroke="${C.frame}" stroke-width="${1.6 + n * 2.6}" opacity="${0.5 + 0.5 * n}"/>`);
      dyn((S) => {
        const at = nearest(values, S(name)), d = values.length === 2 ? at * 2 - 1 : at - 1, len = d * r * 0.8;
        if (white) return `<path d="M${x - 7} ${y}L${x - 15} ${y + len}h30L${x + 7} ${y}z" fill="url(#lev)"/><rect x="${x - 27}" y="${y + len - 10}" width="54" height="20" rx="9" fill="${mix('#f6f5ef', '#4a3326', n)}" stroke="${C.shade}" stroke-width="1.5"/>${[-14, 0, 14].map((k) => `<circle cx="${x + k}" cy="${y + len}" r="3.6" fill="${mix('#d5d4cc', '#2c1d15', n)}"/>`).join('')}`;
        if (!d) return `<rect x="${x - 24}" y="${y - 8}" width="42" height="16" rx="3" fill="url(#lev)" stroke="${C.shade}" stroke-width="1.2"/>`;
        return `<path d="M${x - 6} ${y}L${x - (flat ? 17 : 8)} ${y + len}h${flat ? 34 : 16}L${x + 6} ${y}z" fill="url(#lev)" stroke="${C.shade}"/>${flat ? `<rect x="${x - 17}" y="${y + len - 6}" width="34" height="12" rx="2" fill="${C.metalA}" stroke="${C.shade}"/>` : `<circle cx="${x}" cy="${y + len}" r="9.5" fill="url(#ball)" stroke="${C.shade}"/>`}`;
      });
      hit(x - wide / 2, y - r - 44, wide, 2 * r + 88, { do: 'select', name, values, axis: 'y', mid: y, hold });
    }
    const knobFace = (x, y, r, a, bar) => {
      let p = '';
      for (let i = 0; i < 72; i++) { const t = (i / 72) * 2 * Math.PI, R = i % 2 ? r : r - 2.6; p += `${i ? 'L' : 'M'}${(x + Math.cos(t) * R).toFixed(1)} ${(y + Math.sin(t) * R).toFixed(1)}`; }
      return `<path d="${p}z" fill="url(#knob)"/><circle cx="${x}" cy="${y}" r="${r * 0.74}" fill="url(#cap)" stroke="${mix('#9a9d9b', '#15100e', n)}"/>${bar
        ? `<g transform="rotate(${a} ${x} ${y})"><rect x="${x - 9}" y="${y - r - 6}" width="18" height="${2 * r + 10}" rx="8" fill="url(#cap)" stroke="${mix('#8c908e', '#120d0b', n)}"/><path d="M${x} ${y - r}V${y - 4}" stroke="${mix('#15181a', '#ffb765', n)}" stroke-width="4"/></g>`
        : `<path d="M${x} ${y - r * 0.68}V${y - r * 0.36}" stroke="${mix('#5a5f60', '#ffb765', n)}" stroke-width="3.5" transform="rotate(${a} ${x} ${y})"/>`}`;
    };
    const well = (x, y, r) => { add(`<circle cx="${x}" cy="${y + 3}" r="${r + 7}" fill="${C.shade}"/>`); legend.push(`<circle cx="${x}" cy="${y}" r="${r + 5}" fill="none" stroke="${C.frame}" stroke-width="${1.8 + 2.4 * n}" opacity="${0.55 + 0.45 * n}"/>`); };
    // Endless knob: every click adds to the aircraft's own counter.
    function encoder(x, y, r, name) { well(x, y, r); dyn((S) => knobFace(x, y, r, (S(name) * 15) % 360)); hit(x - r - 14, y - r - 14, 2 * r + 28, 2 * r + 28, { do: 'turn', name }); }
    // Volume, brightness and temperature knobs, 0 to 1.
    function dial(x, y, r, name, { bar = false, latch } = {}) { well(x, y, r); dyn((S) => knobFace(x, y, r, -135 + 270 * Math.min(1, Math.max(0, S(name))), bar)); hit(x - r - 12, y - r - 12, 2 * r + 24, 2 * r + 24, { do: 'dial', name, latch }); }
    // Rotary selector: stops are [label, angle, value], anticlockwise first.
    function rotary(x, y, r, name, stops, R = r + 27, z = 15) {
      stops.forEach(([t, d]) => { const s = Math.sin(d * DEG); T((x + s * R * (1 + Math.abs(s) * 0.12)).toFixed(1), (y - Math.cos(d * DEG) * R + 5).toFixed(1), t, z); });
      well(x, y, r);
      const values = stops.map((s) => s[2]);
      dyn((S) => knobFace(x, y, r, stops[nearest(values, S(name))][1], true));
      hit(x - R - 14, y - R - 12, 2 * R + 28, R + r + 26, { do: 'select', name, values, axis: 'x', mid: x });
    }
    // Lever in a slot: stops are [label, y, value] from top to bottom.
    function lever(x, name, stops, { w = 116, hold = false, slide = false } = {}) {
      const y1 = stops[0][1], y2 = stops.at(-1)[1];
      add(`<rect x="${x - 13}" y="${y1 - 14}" width="26" height="${y2 - y1 + 28}" rx="13" fill="#040404" stroke="${C.shade}" stroke-width="5"/>`);
      stops.forEach(([s, y]) => { ln(x + 24, y, x + w / 2 + 8, y); T(x + w / 2 + (s.length > 2 ? 36 : 24), y + 7, s, 20); });
      const at = (v) => {
        if (!slide) return stops[nearest(stops.map((s) => s[2]), v)][1];
        for (let i = 1; i < stops.length; i++) if (v <= stops[i][2]) { const [, a, p] = stops[i - 1], [, b, q] = stops[i]; return a + (b - a) * Math.max(0, (v - p) / (q - p)); }
        return y2;
      };
      dyn((S) => { const y = at(S(name)); return `<rect x="${x - w / 2}" y="${y - 22}" width="${w}" height="44" rx="9" fill="url(#lvh)" stroke="${C.shade}" stroke-width="2"/><path d="M${x - w / 2 + 12} ${y - 7}h${w - 24}M${x - w / 2 + 12} ${y + 7}h${w - 24}" stroke="${C.shade}" stroke-width="2" opacity=".55"/>`; });
      hit(x - w / 2 - 8, y1 - 40, w + 80, y2 - y1 + 80, { do: 'lever', name, stops: stops.map(([, y, v]) => [y, v]), hold });
    }
    const box = (x, y, s, w) => { legend.push(`<rect x="${x - w / 2}" y="${y - 19}" width="${w}" height="26" fill="${mix('#5b7280', '#090b12', n)}" stroke="${C.leg}" stroke-width="2.2"/>`); T(x, y, s, 18); };

    const power = (S) => S.test || S('B_FCU_POWER') > 0;
    const dashed = (S, v, name, dashes, show) => (S.test ? dashes.replace(/-/g, '8') : !power(S) ? '' : S(name) > 0 ? dashes : show(S(v)));
    const dot = (x, y, lamp) => dyn((S) => (S.lamp(lamp) ? glow(C.lit, `<circle cx="${x}" cy="${y}" r="7.5" fill="${C.lit}"/>`) : ''));

    // The ECAM control panel, on its own page under the screens and on the pedestal.
    const ecamPanel = (y0) => {
      panel(6, y0 + 6, 708, 520); head(y0 + 32, 'ECAM'); btn(112, y0 + 62, 170, 82, 'T.O CONFIG', push('S_ECAM_TO', { momentary: true }), { z: 20 });
      add(`<rect x="522" y="${y0 + 58}" width="172" height="90" rx="4" fill="${mix('#8e1712', '#2a0504', n)}"/>`); btn(608, y0 + 68, 152, 70, 'EMER CANC', push('S_ECAM_EMER_CANCEL', { cover: true }), { z: 20 });
      [['UPPER', 290, 'U'], ['LOWER', 430, 'L']].forEach(([t, x, k]) => { dial(x, y0 + 98, 30, `A_DISPLAY_BRIGHTNESS_ECAM_${k}`, { bar: true }); T(x, y0 + 158, `${t} DISPLAY`, 14); });
      [['ENG', 'ENGINE'], ['BLEED'], ['PRESS', 'CAB_PRESS'], ['ELEC'], ['HYD'], ['FUEL'], ['APU'], ['COND'], ['DOOR'], ['WHEEL'], ['F/CTL', 'FCTL'], ['ALL']].forEach(([t, k = t], i) => btn(68 + (i % 6) * 116.8, y0 + 178 + Math.floor(i / 6) * 104, 104, 92, t, push(`S_ECAM_${k}`), { lamp: `I_ECAM_${k}`, z: 20 }));
      [['CLR', 112, 'CLR_LEFT'], ['STS', 278, 'STATUS'], ['RCL', 444, 'RCL'], ['CLR', 610, 'CLR_RIGHT']].forEach(([t, x, k]) => btn(x, y0 + 398, 152, 100, t, push(`S_ECAM_${k}`), { lamp: `I_ECAM_${k}`, z: 22 }));
    };

    const PAGES = {
      chk() {
        const now = extra.list || 0, [title, items] = CHECKLISTS[now], [done, todo] = ['#6dff6a', mix('#dfe6e2', '#ffb765', n)];
        panel(6, 6, 708, 262, [25, -40]);
        CHECKLISTS.forEach(([name], i) => {
          const w = 134, x = 26 + w / 2 + (i % 5) * 133.4, y = 26 + Math.floor(i / 5) * 116, on = i === now, words = name.toUpperCase().split(' ');
          add(`<rect x="${x - w / 2 + 3}" y="${y}" width="${w - 6}" height="104" rx="4" fill="${on ? mix('#e8ece8', '#3a2412', n) : 'url(#key)'}" stroke="${on ? C.leg : C.shade}" stroke-width="${on ? 3 : 4}"/>`);
          const lines_ = words.length > 1 ? [words[0], words.slice(1).join(' ')] : words;
          lines_.forEach((t, j) => legend.push(`<text x="${x}" y="${y + (lines_.length > 1 ? 40 : 52) + j * 25}" font-size="19" fill="${on ? mix('#1a2127', '#ffd9a8', n) : C.leg}">${t}</text>`));
          dyn((S) => { const c = checked(i, S), k = c.filter(Boolean).length; return `<rect x="${x - 48}" y="${y + 86}" width="96" height="6" rx="2" fill="${mix('#4c5154', '#17110d', n)}"/>${k ? `<rect x="${x - 48}" y="${y + 86}" width="${(96 * k) / c.length}" height="6" rx="2" fill="${k === c.length ? done : C.amber}"/>` : ''}`; });
          hit(x - w / 2, y - 3, w, 112, { do: 'list', list: i });
        });
        panel(6, 276, 708, 1446);
        T(360, 330, title.toUpperCase(), 36); ln(40, 356, 680, 356);
        const step = Math.min(104, 1140 / items.length);
        items.forEach(([what, want, test], i) => {
          const y = 366 + i * step, mid = y + step / 2;
          dyn((S) => {
            const how = checked(now, S)[i], c = how ? done : todo, z = Math.min(27, step * 0.29);
            const dots = `<path d="M${74 + what.replace('&amp;', '&').length * z * 0.62} ${mid + 4}H${666 - want.length * z * 0.62}" stroke="${c}" stroke-width="2.4" stroke-dasharray="2 9" opacity=".55"/>`;
            const box = test ? `<circle cx="44" cy="${mid}" r="15" fill="none" stroke="${c}" stroke-width="2.6"/>` : `<rect x="29" y="${mid - 15}" width="30" height="30" rx="3" fill="none" stroke="${c}" stroke-width="2.6"/>`;
            const tick = how ? `<path d="M36 ${mid}l6 7l11 -14" fill="none" stroke="${c}" stroke-width="4"/>` : '';
            return `<g fill="${c}">${box}${tick}<text x="74" y="${mid + z * 0.35}" font-size="${z}" style="text-anchor:start">${what}</text>${dots}<text x="680" y="${mid + z * 0.35}" font-size="${z}" style="text-anchor:end">${want}</text></g>`;
          });
          hit(16, y, 688, step, test ? { do: 'none', id: i } : { do: 'tick', id: `${now}:${i}` });
        });
        ln(40, 1520, 680, 1520);
        dyn((S) => { const c = checked(now, S), left = c.filter((x) => !x).length; return left ? `<text x="360" y="1562" font-size="24" fill="${todo}">${left} ITEM${left > 1 ? 'S' : ''} LEFT</text>` : glow(done, `<text x="360" y="1564" font-size="30" fill="${done}">${title.toUpperCase()} CHECKLIST COMPLETE</text>`); });
        dyn((S) => (S.at >= 0 ? `<rect x="18" y="${368 + S.at * step}" width="684" height="${step - 4}" rx="6" fill="none" stroke="${C.amber}" stroke-width="4"/>` : ''));
        btn(110, 1596, 170, 84, 'START OVER', { do: 'untick' }, { z: 18 });
        btn(294, 1596, 180, 84, 'READ TO ME', { do: 'read' }, { z: 18, lamp: (S) => S.at >= 0 });
        btn(546, 1596, 308, 84, now < CHECKLISTS.length - 1 ? `NEXT: ${CHECKLISTS[now + 1][0].toUpperCase()}` : 'BACK TO THE FIRST LIST', { do: 'list', list: (now + 1) % CHECKLISTS.length }, { z: 18, lamp: (S) => checked(now, S).every(Boolean) });
        T(360, 1708, 'ROUND ITEMS TICK THEMSELVES. TAP THE SQUARE ONES. FOR SIMULATOR USE ONLY', 14);
      },
      ap() {
        panel(6, 6, 708, 420);
        for (const [y, name, second, color] of [[34, 'WARNING', 'WARN', C.red], [152, 'CAUTION', 'CAUT', C.amber]]) { const lamp = `I_MIP_MASTER_${name}_CAPT`; key(88, y, 100, ['MASTER', color, lamp], [second, color, lamp], push(`S_MIP_MASTER_${name}_CAPT`), { boxB: false }); }
        ln(162, 24, 162, 268);
        T(290, 40, 'QNH', 18); win(208, 54, 164, 66);
        digits(290, 107, 40, (S) => {
          if (S.test) return '8888';
          if (!power(S)) return '';
          if (!(S('I_FCU_EFIS1_QNH') > 0)) return 'Std';
          if (S('S_FCU_EFIS1_BARO_MODE') > 0) return pad(S('N_FCU_EFIS1_BARO_HPA'), 4);
          const v = S('N_FCU_EFIS1_BARO_INCH'); return (v > 100 ? v / 100 : v).toFixed(2);
        });
        encoder(290, 188, 42, 'E_FCU_EFIS1_BARO');
        const unit = (v) => ({ do: 'set', name: 'S_FCU_EFIS1_BARO_MODE', value: v });
        btn(205, 138, 64, 46, 'IN HG', unit(0), { z: 13.5, lamp: (S) => power(S) && !(S('S_FCU_EFIS1_BARO_MODE') > 0) }); btn(375, 138, 64, 46, 'HPA', unit(1), { z: 14, lamp: (S) => power(S) && S('S_FCU_EFIS1_BARO_MODE') > 0 });
        btn(205, 208, 64, 58, 'PUSH|QNH', { do: 'step', name: 'S_FCU_EFIS1_BARO_STD', by: -1 }, { z: 15 }); btn(375, 208, 64, 58, 'PULL|STD', { do: 'step', name: 'S_FCU_EFIS1_BARO_STD', by: 1 }, { z: 15 });
        ln(418, 24, 418, 268);
        rotary(486, 180, 32, 'S_FCU_EFIS1_ND_MODE', [['LS', -90, 0], ['VOR', -48, 1], ['NAV', 0, 2], ['ARC', 45, 3], ['PLAN', 90, 4]], 47, 13);
        rotary(640, 180, 32, 'S_FCU_EFIS1_ND_ZOOM', [['10', -90, 0], ['20', -54, 1], ['40', -18, 2], ['80', 18, 3], ['160', 54, 4], ['320', 90, 5]], 47, 13); T(486, 256, 'ND MODE', 16); T(640, 256, 'ND RANGE', 16);
        [['FD', 'FD'], ['LS', 'LS'], ['CSTR', 'CSTR'], ['WPT', 'WPT'], ['VOR.D', 'VORD'], ['NDB', 'NDB'], ['ARPT', 'ARPT']].forEach(([t, k], i) => fcu(62 + i * 99.4, 300, 82, 96, t, `S_FCU_EFIS1_${k}`, `I_FCU_EFIS1_${k}`));
        // Flight control unit
        panel(6, 434, 708, 700); win(34, 462, 652, 112);
        const fpa = (S) => S('I_FCU_TRACK_FPA_MODE') > 0, mach = (S) => S('I_FCU_MACH_MODE') > 0;
        small(106, 488, 'SPD', 19, (S) => power(S) && !mach(S)); small(106, 488, 'MACH', 19, (S) => power(S) && mach(S));
        small(236, 488, 'HDG', 19, (S) => power(S) && !fpa(S)); small(236, 488, 'TRK', 19, (S) => power(S) && fpa(S));
        small(300, 488, 'LAT', 19, power); small(430, 488, 'ALT', 19, power); small(520, 488, 'LVL/CH', 19, power);
        small(622, 488, 'V/S', 19, (S) => power(S) && !fpa(S)); small(622, 488, 'FPA', 19, (S) => power(S) && fpa(S));
        digits(104, 556, 40, (S) => dashed(S, 'N_FCU_SPEED', 'B_FCU_SPEED_DASHED', '---', (v) => (mach(S) ? (v > 1 ? v / 100 : v).toFixed(2) : pad(v, 3))));
        digits(252, 556, 40, (S) => dashed(S, 'N_FCU_HEADING', 'B_FCU_HEADING_DASHED', '---', (v) => pad(v, 3)));
        digits(426, 556, 40, (S) => (S.test ? '88888' : power(S) ? pad(S('N_FCU_ALTITUDE'), 5) : ''));
        digits(602, 556, 40, (S) => dashed(S, 'N_FCU_VS', 'B_FCU_VERTICALSPEED_DASHED', '-----', (v) => (fpa(S) && Math.abs(v) < 10 ? `${v < 0 ? '-' : ' '}${Math.abs(v).toFixed(1)}` : `${v < 0 ? '-' : ''}${pad(v, 4)}`)));
        dot(166, 536, 'I_FCU_SPEED_MANAGED'); dot(318, 536, 'I_FCU_HEADING_MANAGED'); dot(514, 536, 'I_FCU_ALTITUDE_MANAGED');
        btn(100, 598, 132, 54, 'SPD MACH', push('S_FCU_SPD_MACH')); btn(270, 598, 132, 54, 'HDG TRK', push('S_FCU_HDGVS_TRKFPA')); btn(440, 598, 132, 54, 'METRIC ALT', push('S_FCU_METRIC_ALT'));
        btn(610, 598, 132, 54, 'ALT BY 1000', flip('S_FCU_ALTITUDE_SCALE'), { z: 16, lamp: (S) => S('S_FCU_ALTITUDE_SCALE') > 0 });
        [['SPEED', 100, 'SPD'], ['HEADING', 270, 'HDG'], ['ALTITUDE', 440, 'ALT'], ['VS', 610, 'V/S']].forEach(([k, x, t]) => {
          const s = `S_FCU_${k === 'VS' ? 'VERTICAL_SPEED' : k}`;
          T(x, 692, t, 21); encoder(x, 768, 56, `E_FCU_${k}`);
          btn(x - 35, 850, 62, 60, 'PUSH', { do: 'step', name: s, by: -1 }, { z: 16 }); btn(x + 35, 850, 62, 60, 'PULL', { do: 'step', name: s, by: 1 }, { z: 16 });
        });
        [['LOC', 'LOC'], ['AP1', 'AP1'], ['AP2', 'AP2'], ['A/THR', 'ATHR'], ['EXPED', 'EXPED'], ['APPR', 'APPR']].forEach(([t, k], i) => fcu(126 + (i % 3) * 234, 936 + Math.floor(i / 3) * 96, 206, 82, t, `S_FCU_${k}`, `I_FCU_${k}`));
        // Main panel
        panel(6, 1142, 708, 580); T(152, 1178, 'LDG GEAR', 23);
        [76, 152, 228].forEach((x, i) => {
          add(`<rect x="${x - 35}" y="1200" width="70" height="76" rx="3" fill="url(#key)" stroke="${C.shade}" stroke-width="4"/>`); legend.push(`<rect x="${x - 36}" y="1199" width="72" height="78" rx="3" fill="none" stroke="${C.frame}" stroke-width="${1.6 + n}"/>`);
          const down = (c) => `<path d="M${x - 15} 1242h30l-15 25z" fill="none" stroke="${c}" stroke-width="4.4"/>`, unlock = (c) => `<text x="${x}" y="1228" font-size="15" fill="${c}">UNLK</text>`;
          const leg = [2, 1, 3][i];
          add(down(C.ghost) + unlock(C.ghost)); dyn((S) => (S.lamp(`I_MIP_GEAR_${leg}_L`) ? glow('#4dff5a', down('#6dff6a')) : '') + (S.lamp(`I_MIP_GEAR_${leg}_U`) ? glow(C.red, unlock(C.red)) : ''));
        });
        lever(152, 'S_MIP_GEAR', [['UP', 1366, 0], ['DOWN', 1624, 1]], { w: 120, hold: true }); T(152, 1698, 'HOLD TO MOVE', 15);
        ln(300, 1166, 300, 1700); T(506, 1178, 'AUTO BRK', 23);
        ['LO', 'MED', 'MAX'].forEach((t, i) => lk(384 + i * 122, 1222, t, U(`MIP_AUTOBRAKE_${t}`, 'DECEL', C.green2), ON(`MIP_AUTOBRAKE_${t}`), push(`S_MIP_AUTOBRAKE_${t}`), 96, 19));
        ln(324, 1348, 690, 1348);
        lk(384, 1400, 'BRK FAN', U('MIP_BRAKE_FAN', 'HOT'), ON('MIP_BRAKE_FAN'), flip('S_MIP_BRAKE_FAN'), 96); lk(506, 1400, 'TERR ON ND', none, ON('MIP_GPWS_TERRAIN_ON_ND_CAPT'), push('S_MIP_GPWS_TERRAIN_ON_ND_CAPT'), 96);
        lk(628, 1400, 'GPWS G/S', U('MIP_GPWS_VISUAL_ALERT_CAPT', 'GPWS', C.red), ['G/S', C.amber, 'I_MIP_GPWS_VISUAL_ALERT_CAPT_L'], push('S_MIP_GPWS_VISUAL_ALERT_CAPT'), 96);
        ln(324, 1526, 690, 1526);
        T(384, 1566, 'CHRONO', 17); btn(384, 1580, 96, 96, 'CHR', push('S_MIP_CHRONO_CAPT'), { z: 22 }); lk(506, 1580, 'ATC MSG', U('MIP_ATC_MSG_CAPT', 'ATC', C.blue), ['MSG', C.blue, 'I_MIP_ATC_MSG_CAPT_L'], push('S_MIP_ATC_MSG_CAPT'), 96);
        lk(628, 1580, 'PRED W/S', none, ['AUTO', C.white, (S) => S('S_WR_PRED_WS') > 0], flip('S_WR_PRED_WS'), 96);
      },
      o1() {
        panel(6, 6, 708, 210); head(30, 'ADIRS');
        [['1', 130], ['3', 360], ['2', 590]].forEach(([k, x]) => { T(x, 72, `IR ${k}`, 20); rotary(x, 144, 36, `S_OH_NAV_IR${k}_MODE`, [['OFF', -62, 0], ['NAV', 0, 1], ['ATT', 62, 2]], 60, 17); });
        panel(6, 224, 708, 408); V(38, 378, 'ELEC', 23); V(684, 378, 'ELEC', 23);
        [['1', 134], ['2', 586]].forEach(([k, x]) => {
          T(x, 264, `BAT ${k}`, 18); win(x - 58, 274, 116, 56);
          digits(x - 8, 318, 34, (S) => { const v = S(`N_ELECT_VOLT_BAT_${k}`) || S(`N_ELEC_VOLT_BAT_${k}`); return S.test ? '88.8' : v > 1 ? v.toFixed(1) : ''; }); small(x + 44, 318, 'V', 18, (S) => S(`N_ELECT_VOLT_BAT_${k}`) > 1 || S(`N_ELEC_VOLT_BAT_${k}`) > 1);
        });
        T(360, 264, 'BAT', 18); [['1', 306, 298], ['2', 414, 422]].forEach(([k, x, tx]) => { T(tx, 264, k, 18); key(x, 278, 82, U(`OH_ELEC_BAT${k}`), OFF(`OH_ELEC_BAT${k}`), flip(`S_OH_ELEC_BAT${k}`)); });
        g('M150 408H570'); g('M150 408V490'); g('M570 408V490'); g('M286 408V490'); g('M434 408V490'); ar(228, 408, 0); ar(492, 408, 180); ar(150, 438, -90); ar(570, 438, -90);
        box(150, 414, 'AC BUS 1', 104); box(360, 414, 'AC ESS BUS', 130); box(570, 414, 'AC BUS 2', 104);
        [['GEN 1', 150, 'GEN1'], ['APU GEN', 286, 'APU_GENERATOR'], ['EXT PWR', 434, 'EXT_PWR'], ['GEN 2', 570, 'GEN2']].forEach(([t, x, k], i) => {
          const name = `OH_ELEC_${k}`; box(x, 502, t, i % 3 ? 100 : 80);
          if (i === 2) key(x, 520, 88, U(name, 'AVAIL', C.green2), ON(name), push(`S_${name}`)); else key(x, 520, 88, U(name), OFF(name), flip(`S_${name}`));
        });
        panel(6, 640, 708, 236); head(664, 'FUEL');
        [['L TK 1', 62, 'LEFT_1'], ['L TK 2', 160, 'LEFT_2'], ['CTR 1', 262, 'CENTER_1'], ['CTR 2', 458, 'CENTER_2'], ['R TK 1', 560, 'RIGHT_1'], ['R TK 2', 658, 'RIGHT_2']].forEach(([t, x, k]) => lk(x, 718, t, U(`OH_FUEL_${k}`), OFF(`OH_FUEL_${k}`), flip(`S_OH_FUEL_${k}`), 80));
        lk(360, 718, 'X FEED', U('OH_FUEL_XFEED', 'OPEN', C.green2), ON('OH_FUEL_XFEED'), flip('S_OH_FUEL_XFEED'), 74);
        T(262, 848, 'MODE SEL', 17); btn(396, 816, 150, 48, 'MAN', flip('S_OH_FUEL_MODE_SEL'), { lamp: 'I_OH_FUEL_MODE_SEL_L', z: 16, color: C.white });
        panel(6, 884, 708, 186); head(908, 'HYD');
        [['ENG 1 PUMP', 90, 'ENG_1_PUMP'], ['BLUE ELEC', 240, 'BLUE_ELEC_PUMP'], ['PTU', 366, 'PTU'], ['YELLOW ELEC', 494, 'YELLOW_ELEC_PUMP'], ['ENG 2 PUMP', 630, 'ENG_2_PUMP']].forEach(([t, x, k], i) => lk(x, 966, t, U(`OH_HYD_${k}`), i === 3 ? ON(`OH_HYD_${k}`) : OFF(`OH_HYD_${k}`), i === 3 ? push(`S_OH_HYD_${k}`) : flip(`S_OH_HYD_${k}`, { cover: i === 1 }), 86, 15.5));
        g('M134 1010H196'); g('M284 1010H322'); g('M410 1010H450');
        panel(6, 1078, 708, 430); head(1102, 'AIR COND');
        [['PACK 1', 90, 'PACK_1'], ['ENG 1 BLEED', 226, 'ENG1_BLEED'], ['APU BLEED', 360, 'APU_BLEED'], ['ENG 2 BLEED', 494, 'ENG2_BLEED'], ['PACK 2', 630, 'PACK_2']].forEach(([t, x, k], i) => lk(x, 1162, t, U(`OH_PNEUMATIC_${k}`), i === 2 ? ON(`OH_PNEUMATIC_${k}`) : OFF(`OH_PNEUMATIC_${k}`), flip(`S_OH_PNEUMATIC_${k}`), 88, 15.5));
        g('M90 1254V1282H630V1254'); g('M226 1254V1282'); g('M494 1254V1282'); g('M360 1254V1282');
        T(92, 1332, 'PACK FLOW', 16); rotary(88, 1410, 35, 'S_OH_PNEUMATIC_PACK_FLOW', [['LO', -55, 0], ['NORM', 0, 1], ['HI', 55, 2]], 57);
        T(242, 1332, 'X BLEED', 16); rotary(242, 1410, 35, 'S_OH_PNEUMATIC_XBLEED_SELECTOR', [['SHUT', -58, 0], ['AUTO', 0, 1], ['OPEN', 58, 2]], 60);
        [['COCKPIT', 378, 'COCKPIT'], ['FWD CAB', 500, 'FWD'], ['AFT CAB', 622, 'AFT']].forEach(([t, x, k]) => { T(x, 1332, t, 16); dial(x, 1404, 36, `A_OH_PNEUMATIC_${k}_TEMP`, { bar: true }); T(x - 40, 1468, 'COLD', 14); T(x + 40, 1468, 'HOT', 14); });
        panel(6, 1516, 708, 206); T(134, 1548, 'APU', 24); lk(82, 1602, 'MASTER SW', U('OH_ELEC_APU_MASTER'), ON('OH_ELEC_APU_MASTER'), flip('S_OH_ELEC_APU_MASTER'), 92, 16); lk(192, 1602, 'START', U('OH_ELEC_APU_START', 'AVAIL', C.green2), ON('OH_ELEC_APU_START'), push('S_OH_ELEC_APU_START'), 92, 16);
        ln(262, 1534, 262, 1702); T(482, 1548, 'AIR / CABIN PRESS', 24); lk(340, 1602, 'HOT AIR', U('OH_PNEUMATIC_HOT_AIR'), OFF('OH_PNEUMATIC_HOT_AIR'), flip('S_OH_PNEUMATIC_HOT_AIR'), 92, 16);
        lk(482, 1602, 'PRESS MODE', U('OH_PNEUMATIC_PRESS_MODE'), ['MAN', C.white, 'I_OH_PNEUMATIC_PRESS_MODE_L'], flip('S_OH_PNEUMATIC_PRESS_MODE'), 92, 16); lk(624, 1602, 'HOLD: DITCH', none, ON('OH_PNEUMATIC_DITCHING'), flip('S_OH_PNEUMATIC_DITCHING', { cover: true, hold: true }), 92, 16);
      },
      o2() {
        panel(6, 6, 708, 206); head(30, 'FIRE');
        [['ENG 1', 120, 'ENG1'], ['APU', 360, 'APU'], ['ENG 2', 600, 'ENG2']].forEach(([t, x, k]) => {
          add(`<rect x="${x - 62}" y="54" width="124" height="92" rx="5" fill="${mix('#8e1712', '#2a0504', n)}" stroke="${C.shade}" stroke-width="5"/><rect x="${x - 50}" y="66" width="100" height="68" rx="3" fill="${mix('#c22a20', '#430806', n)}"/>`); T(x, 96, t, 20); T(x, 122, 'FIRE', 20);
          legend.push(`<rect x="${x - 65}" y="51" width="130" height="98" rx="6" fill="none" stroke="${C.frame}" stroke-width="${1.6 + n}"/>`);
          dyn((S) => (S.lamp(`I_OH_FIRE_${k}_BUTTON`) ? glow(C.red, `<rect x="${x - 50}" y="66" width="100" height="68" rx="3" fill="#ff3a28"/><text x="${x}" y="96" font-size="20" fill="#fff">${t}</text><text x="${x}" y="122" font-size="20" fill="#fff">FIRE</text>`) : ''));
          hit(x - 62, 54, 124, 92, push(`S_OH_FIRE_${k}_BUTTON`, { cover: true, hold: true }));
        });
        [[218, 'ENG1', 'TEST 1'], [446, 'APU', 'TEST APU'], [502, 'ENG2', 'TEST 2']].forEach(([x, k, t]) => { if (k !== 'APU') btn(k === 'ENG1' ? 240 : 480, 76, 76, 48, t, push(`S_OH_FIRE_${k}_TEST`, { momentary: true }), { z: 15 }); });
        [[86, 'ENG1_AGENT1', 'AGENT 1'], [154, 'ENG1_AGENT2', 'AGENT 2'], [360, 'APU_AGENT', 'AGENT'], [566, 'ENG2_AGENT1', 'AGENT 1'], [634, 'ENG2_AGENT2', 'AGENT 2']].forEach(([x, k, t]) => btn(x, 160, k === 'APU_AGENT' ? 108 : 60, 40, t, push(`S_OH_FIRE_${k}`, { hold: true }), { z: 12.5, lamp: (S) => S.lamp(`I_OH_FIRE_${k}_U`) || S.lamp(`I_OH_FIRE_${k}_L`), color: C.white }));
        btn(276, 160, 48, 40, 'TEST', push('S_OH_FIRE_APU_TEST', { momentary: true }), { z: 12.5 });
        panel(6, 220, 708, 176, [25, -40]); head(244, 'FLT CTL');
        ['ELAC 1', 'SEC 1', 'FAC 1', 'ELAC 2', 'SEC 2', 'SEC 3', 'FAC 2'].forEach((t, i) => { const k = `OH_FLT_CTL_${t.replace(' ', '_')}`; lk(60 + i * 100, 298, t, U(k), OFF(k), flip(`S_${k}`), 80); });
        panel(6, 404, 708, 176, [25, -40]); T(230, 436, 'GPWS', 24);
        [['TERR', 'TERR'], ['SYS', 'SYS'], ['G/S MODE', 'GS_MODE'], ['FLAP MODE', 'FLAP_MODE'], ['LDG FLAP 3', 'LDG_FLAP3']].forEach(([t, k], i) => lk(60 + i * 96, 482, t, i < 2 ? U(`OH_GPWS_${k}`) : none, i === 4 ? ON(`OH_GPWS_${k}`) : OFF(`OH_GPWS_${k}`), flip(`S_OH_GPWS_${k}`), 80, 15));
        ln(502, 420, 502, 566); T(608, 436, 'EVAC', 24); lk(560, 482, 'HOLD: CMD', U('OH_EVAC_COMMAND', 'EVAC', C.red), ON('OH_EVAC_COMMAND'), flip('S_OH_EVAC_COMMAND', { cover: true, hold: true }), 80, 15); T(656, 468, 'HORN', 15); btn(656, 482, 80, 80, 'SHUT|OFF', push('S_OH_EVAC_HORN_SHUTOFF'), { z: 17 });
        // Exterior lights
        const E = 'S_OH_EXT_LT_';
        panel(6, 588, 708, 382); T(360, 618, 'EXT LT', 25); ln(40, 612, 300, 612); ln(420, 612, 680, 612);
        [['STROBE', 94, [2, 1, 0], 'ON', 'STROBE'], ['BEACON', 262, [1, 0], 'ON', 'BEACON'], ['WING', 430, [1, 0], 'ON', 'WING'], ['NAV &amp; LOGO', 604, [2, 1, 0], '2', 'NAV_LOGO']].forEach(([t, x, v, a, k]) => { T(x, 648, t, 20); T(x, 669, a, 18); toggle(x, 718, E + k, v, { flat: x !== 430 }); T(x, 782, 'OFF', 18); });
        V(146, 700, 'AUTO', 14); T(654, 724, '1', 18);
        T(94, 810, 'RWY TURN OFF', 19); T(94, 831, 'ON', 18); toggle(94, 882, `${E}RWY_TURNOFF`, [1, 0]); T(94, 946, 'OFF', 18);
        T(346, 810, 'LAND', 20); legend.push(`<path d="M262 822v-18h46M384 804h46v18" fill="none" stroke="${C.line}" stroke-width="2.2"/>`); T(262, 842, 'L', 18); T(430, 842, 'R', 18);
        toggle(262, 892, `${E}LANDING_L`, [2, 1, 0], { white: true }); toggle(430, 892, `${E}LANDING_R`, [2, 1, 0], { white: true });
        T(346, 860, 'ON', 18); T(346, 894, 'OFF', 18); T(346, 928, 'RETRACT', 17); T(596, 810, 'NOSE', 20); toggle(596, 880, `${E}NOSE`, [2, 1, 0]); T(664, 852, 'TO', 18); T(664, 886, 'TAXI', 18); T(664, 920, 'OFF', 18);
        // Interior lights and signs
        panel(6, 978, 708, 196); T(190, 1008, 'INT LT', 25); T(530, 1008, 'SIGNS', 25); ln(352, 994, 352, 1160);
        T(98, 1036, 'OVHD INTEG LT', 17); dial(98, 1094, 36, 'A_OH_LIGHTING_OVD'); T(46, 1148, 'OFF', 16); T(150, 1148, 'BRT', 16);
        T(266, 1036, 'DOME', 18); T(318, 1064, 'BRT', 16); T(318, 1098, 'DIM', 16); T(318, 1132, 'OFF', 16); toggle(266, 1092, 'S_OH_INT_LT_DOME', [2, 1, 0], { r: 31, flat: true });
        T(442, 1036, 'SEAT BELTS', 18); T(442, 1055, 'ON', 16); toggle(442, 1100, 'S_OH_SIGNS', [1, 0], { r: 28 }); T(442, 1160, 'OFF', 16);
        T(616, 1036, 'NO SMOKING', 18); T(616, 1055, 'ON', 16); toggle(616, 1100, 'S_OH_SIGNS_SMOKING', [2, 1, 0], { r: 28, flat: true }); T(616, 1160, 'OFF', 16); V(664, 1080, 'AUTO', 14);
        panel(6, 1182, 708, 176, [25, -40]); T(178, 1214, 'ANTI ICE', 24); T(422, 1214, 'HEAT', 24); T(600, 1214, 'WIPER', 24); ln(346, 1198, 346, 1344); ln(500, 1198, 500, 1344);
        [['WING', 72, 'WING'], ['ENG 1', 178, 'ENG1'], ['ENG 2', 284, 'ENG2']].forEach(([t, x, k]) => lk(x, 1258, t, U(`OH_PNEUMATIC_${k}_ANTI_ICE`), ON(`OH_PNEUMATIC_${k}_ANTI_ICE`), flip(`S_OH_PNEUMATIC_${k}_ANTI_ICE`)));
        lk(422, 1258, 'PROBE/WINDOW', none, ON('OH_PROBE_HEAT'), flip('S_OH_PROBE_HEAT'), 84, 15.5); rotary(600, 1298, 32, 'S_MISC_WIPER_CAPT', [['OFF', -58, 0], ['SLOW', 0, 1], ['FAST', 58, 2]], 54);
        panel(6, 1366, 708, 176); head(1390, 'CALLS');
        ['MECH', 'ALL', 'FWD', 'AFT'].forEach((t, i) => { T(84 + i * 138, 1436, t, 18); btn(84 + i * 138, 1450, 96, 72, 'CALL', push(`S_OH_CALLS_${t}`), { z: 19 }); });
        T(636, 1436, 'HOLD: EMER', 16); key(636, 1448, 80, U('OH_CALLS_EMER', 'CALL'), ON('OH_CALLS_EMER'), flip('S_OH_CALLS_EMER', { cover: true, hold: true }));
        panel(6, 1550, 708, 172); T(170, 1582, 'OXYGEN', 24); T(530, 1582, 'VENTILATION', 24); ln(332, 1566, 332, 1706);
        lk(100, 1626, 'CREW SUPPLY', none, OFF('OH_OXYGEN_CREW_OXYGEN'), flip('S_OH_OXYGEN_CREW_OXYGEN'), 84, 15.5); lk(236, 1626, 'HOLD: MASKS', ['SYS ON', C.white, 'I_OH_OXYGEN_PASSENGER_U'], none, flip('S_OH_OXYGEN_MASK_MAN_ON', { cover: true, hold: true }), 84, 15.5);
        [['BLOWER', 416], ['EXTRACT', 530], ['CAB FANS', 644]].forEach(([t, x]) => { const k = `OH_PNEUMATIC_${t.replace(' ', '_')}`; lk(x, 1626, t, U(k), [t === 'CAB FANS' ? 'OFF' : 'OVRD', C.white, `I_${k}_L`], flip(`S_${k}`), 80, 15); });
      },
      rad() {
        const R = 'PED_RMP1_', khz = (name) => (S) => (S.test ? '888.888' : S(name) > 1000 ? (S(name) / 1000).toFixed(3) : '');
        panel(6, 6, 708, 700); head(32, 'RADIO 1'); T(180, 78, 'ACTIVE', 21); T(540, 78, 'STBY/CRS', 21); win(38, 94, 284, 108); win(398, 94, 284, 108);
        digits(180, 170, 54, khz('N_PED_RMP1_ACTIVE')); digits(540, 170, 54, khz('N_PED_RMP1_STDBY'));
        btn(360, 226, 150, 82, '', push(`S_${R}XFER`)); legend.push(`<path d="M318 254h72l-12-10M402 278h-72l12 10" fill="none" stroke="${C.leg}" stroke-width="4"/>`); T(360, 334, 'TAP TO SWAP', 15);
        const sel = (t, k, x, y, w, h, o = {}) => btn(x, y, w, h, t, push(`S_${R}${k}`, o), { lamp: `I_${R}${k}`, z: 19 });
        [1, 2, 3].forEach((k) => sel(`VHF ${k}`, `VHF${k}`, 98 + (k - 1) * 104, 370, 92, 86)); sel('HF 1', 'HF1', 98, 470, 92, 76); sel('AM', 'AM', 202, 470, 92, 76); sel('HF 2', 'HF2', 306, 470, 92, 76);
        // Double knob: outer ring MHz, centre kHz
        add(`<circle cx="540" cy="462" r="112" fill="${C.shade}"/><circle cx="540" cy="460" r="102" fill="url(#knob)"/><circle cx="540" cy="460" r="98" fill="none" stroke="${C.shade}" stroke-width="7" stroke-dasharray="3 6" opacity=".6"/>`); legend.push(`<circle cx="540" cy="460" r="110" fill="none" stroke="${C.frame}" stroke-width="${1.8 + 2.4 * n}"/>`);
        T(540, 342, 'MHZ (OUTER RING)', 16);
        dyn((S) => `<path d="M540 372v20" stroke="${mix('#5a5f60', '#ffb765', n)}" stroke-width="5" transform="rotate(${(S(`E_${R}OUTER`) * 15) % 360} 540 460)"/><circle cx="540" cy="460" r="62" fill="url(#cap)" stroke="${C.shade}" stroke-width="4"/><path d="M540 404v14" stroke="${mix('#5a5f60', '#ffb765', n)}" stroke-width="4" transform="rotate(${(S(`E_${R}INNER`) * 15) % 360} 540 460)"/><text x="540" y="467" font-size="19" fill="${mix('#3b4245', '#ffb765', n)}">KHZ</text>`);
        hit(424, 344, 232, 232, { do: 'turn', name: `E_${R}OUTER` }); hit(474, 394, 132, 132, { do: 'turn', name: `E_${R}INNER` });
        ln(40, 580, 252, 580); ln(468, 580, 680, 580); T(360, 587, 'NAV BACKUP (HOLD NAV)', 16);
        ['NAV', 'VOR', 'ILS', 'MLS', 'ADF', 'BFO'].forEach((t, i) => sel(t, t, 62 + i * 98, 606, 84, 68, t === 'NAV' ? { cover: true, hold: true } : {}));
        T(652, 614, 'ON', 15); toggle(652, 646, `S_${R}POWER`, [1, 0], { r: 26, flat: true, wide: 90 }); T(652, 694, 'OFF', 15);
        panel(6, 714, 708, 452); head(740, 'AUDIO');
        [['VHF 1', 'VHF_1'], ['VHF 2', 'VHF_2'], ['VHF 3', 'VHF_3'], ['HF 1', 'HF_1'], ['INT', 'INT'], ['CAB', 'CAB'], ['PA', 'PA']].forEach(([t, k], i) => {
          const x = 62 + i * 99.4; T(x, 782, t, 18); btn(x, 796, 82, 82, 'MIC', push(`S_ASP_${k}_SEND`), { lamp: `I_ASP_${k}_SEND`, z: 17 }); T(x, 908, 'VOL', 14);
          if (k !== 'PA') dyn((S) => (S.lamp(`I_ASP_${k}_CALL`) ? glow(C.amber, `<text x="${x}" y="870" font-size="14" fill="${C.amber}">CALL</text>`) : ''));
          dial(x, 956, 33, `A_ASP_${k}_VOLUME`, { latch: `S_ASP_${k}_REC_LATCH` });
          add(`<circle cx="${x}" cy="1012" r="5.5" fill="${C.ghost}"/>`); dyn((S) => (S(`S_ASP_${k}_REC_LATCH`) > 0 ? glow(C.lit, `<circle cx="${x}" cy="1012" r="5.5" fill="${C.lit}"/>`) : ''));
        });
        T(360, 1044, 'TAP A KNOB TO LISTEN, DRAG FOR VOLUME', 14);
        [['VOR 1', 'VOR_1'], ['VOR 2', 'VOR_2'], ['MKR', 'MARKER'], ['ILS', 'ILS'], ['ADF 1', 'ADF_1']].forEach(([t, k], i) => btn(62 + i * 99.4, 1062, 82, 74, t, flip(`S_ASP_${k}_REC_LATCH`), { lamp: (S) => S(`S_ASP_${k}_REC_LATCH`) > 0 }));
        btn(559, 1062, 82, 74, 'VOICE|ONLY', push('S_ASP_VOICE'), { lamp: 'I_ASP_VOICE', z: 14 }); btn(658, 1062, 82, 74, 'RESET', push('S_ASP_RESET'), { z: 16 });
        panel(6, 1174, 708, 548); head(1200, 'ATC / TCAS'); win(38, 1226, 284, 104);
        digits(180, 1302, 60, (S) => { if (S.test) return '8888'; const typed = Math.round(S('N_PED_XPDR_CHAR_DISPLAYED')); if (typed > 0 && typed < 4) return pad(S('N_FREQ_STANDBY_XPDR_SELECTED'), typed).slice(0, typed).padEnd(4, '-'); return power(S) ? pad(S('N_FREQ_XPDR_SELECTED'), 4) : ''; }); T(180, 1362, 'SQUAWK', 18);
        ['1', '2', '3', '4', '5', '6', '7', '0', 'CLR'].forEach((t, i) => btn(84 + (i % 3) * 96, 1384 + Math.floor(i / 3) * 106, 84, 92, t, push(`S_PED_ATC_${t}`), { z: t === 'CLR' ? 20 : 30 }));
        ln(346, 1226, 346, 1696); btn(464, 1232, 120, 88, 'IDENT', push('S_XPDR_IDENT'), { z: 22 }); T(622, 1262, 'ATC', 18);
        add(`<text x="622" y="1296" font-size="24" fill="${C.ghost}">FAIL</text>`); dyn((S) => (S.lamp('I_XPDR_FAIL') ? glow(C.amber, `<text x="622" y="1296" font-size="24" fill="${C.amber}">FAIL</text>`) : ''));
        T(464, 1376, 'XPDR', 18); rotary(464, 1452, 38, 'S_XPDR_OPERATION', [['STBY', -52, 0], ['AUTO', 0, 1], ['ON', 52, 2]], 62, 17); T(622, 1376, 'TCAS MODE', 18); rotary(622, 1452, 38, 'S_XPDR_MODE', [['STBY', -52, 0], ['TA', 0, 1], ['TA/RA', 56, 2]], 68, 15);
        T(464, 1562, 'TRAFFIC', 18); rotary(464, 1638, 38, 'S_TCAS_RANGE', [['THRT', -90, 0], ['ALL', -30, 1], ['ABV', 30, 2], ['BLW', 90, 3]], 62, 15); T(630, 1562, 'ALT RPTG', 18); T(630, 1588, 'ON', 16); toggle(630, 1636, 'S_XPDR_ALTREPORTING', [1, 0], { flat: true, wide: 90 }); T(630, 1698, 'OFF', 16);
      },
      ecam() {
        for (const [which, y, k] of [['upper', 6, 'U'], ['lower', 602, 'L']]) {
          panel(6, y, 708, 590, [25, -40]); add(`<rect x="16" y="${y + 6}" width="688" height="578" rx="10" fill="#020303" stroke="${C.shade}" stroke-width="7"/>`);
          dyn((S) => {
            const level = S(`A_DISPLAY_BRIGHTNESS_ECAM_${k}`), iae = S('N_CONFIG_ENGINETYPE') === 1, live = S.ecam?.state === 'live';
            return `<g class="mono" transform="translate(22 ${y + 8})" opacity="${live ? (0.12 + 0.88 * Math.min(1, Math.max(0, level))).toFixed(2) : 1}">${Ecam.screen(which, S.ecam, { ready: S.ready, type: S('N_CONFIG_AIRCRAFT_TYPE'), iae })}</g>`;
          });
        }
        ecamPanel(1196);
      },
      ped() {
        ecamPanel(0);
        panel(6, 534, 708, 372); head(560, 'ENG');
        [['1', 122], ['2', 598]].forEach(([k, x]) => {
          T(x, 602, `MASTER ${k}`, 20); add(`<rect x="${x - 42}" y="620" width="84" height="216" rx="8" fill="#050505" stroke="${C.shade}" stroke-width="6"/>`); T(x + 66, 664, 'ON', 18); T(x + 68, 812, 'OFF', 18); T(x, 874, 'HOLD TO SWITCH', 14);
          dyn((S) => { const y = S(`S_ENG_MASTER_${k}`) > 0 ? 640 : 766; return `<rect x="${x - 30}" y="${y}" width="60" height="56" rx="6" fill="url(#lvh)" stroke="${C.shade}" stroke-width="2"/><path d="M${x - 20} ${y + 19}h40M${x - 20} ${y + 28}h40M${x - 20} ${y + 37}h40" stroke="${C.shade}" stroke-width="2.5" opacity=".6"/>`; });
          hit(x - 60, 610, 150, 240, flip(`S_ENG_MASTER_${k}`, { hold: true }));
          const lx = k === '1' ? 300 : 420;
          for (const [t, y, color] of [['FIRE', 852, C.red], ['FAULT', 876, C.amber]]) { const f = (c) => `<text x="${lx}" y="${y}" font-size="18" fill="${c}">${t}</text>`; add(f(C.ghost)); dyn((S) => (S.lamp(`I_ENG_${t}_${k}`) ? glow(color, f(color)) : '')); }
        });
        T(360, 594, 'MODE', 20); rotary(360, 740, 58, 'S_ENG_MODE', [['CRANK', -62, 0], ['NORM', 0, 1], ['IGN/START', 62, 2]], 106, 17);
        panel(6, 914, 708, 540); T(180, 950, 'SPEED BRAKE', 23); T(540, 950, 'FLAPS', 23); ln(376, 934, 376, 1436);
        lever(124, 'A_FC_SPEEDBRAKE', [['RET', 1024, 1], ['1/2', 1204, 2], ['FULL', 1378, 3]], { slide: true }); btn(310, 1100, 84, 80, 'ARM', { do: 'flip', name: 'A_FC_SPEEDBRAKE', a: 0, b: 1 }, { lamp: (S) => S.ready && S('A_FC_SPEEDBRAKE') < 0.5, z: 19 });
        lever(500, 'S_FC_FLAPS', [['0', 1024, 0], ['1', 1112, 1], ['2', 1201, 2], ['3', 1290, 3], ['FULL', 1378, 4]]);
        panel(6, 1462, 708, 260); T(130, 1498, 'RUD TRIM', 21); win(62, 1514, 136, 46); digits(130, 1549, 28, (S) => (S.test ? '88.8' : power(S) ? Math.abs(S('N_FC_RUDDER_TRIM_DECIMAL')).toFixed(1) : ''));
        btn(82, 1578, 84, 84, 'L', { do: 'spring', name: 'S_FC_RUDDER_TRIM', value: 0, rest: 1 }, { z: 28 }); btn(180, 1578, 84, 84, 'R', { do: 'spring', name: 'S_FC_RUDDER_TRIM', value: 2, rest: 1 }, { z: 28 }); btn(131, 1678, 182, 34, 'RESET', push('S_FC_RUDDER_TRIM_RESET'), { z: 16 });
        ln(250, 1478, 250, 1706); T(360, 1498, 'PARK BRK', 21); T(360, 1530, 'ON', 17); toggle(360, 1600, 'S_MIP_PARKING_BRAKE', [1, 0], { r: 44, flat: true, wide: 180 }); T(360, 1674, 'OFF', 17); ln(470, 1478, 470, 1706);
        T(592, 1498, 'COCKPIT DOOR', 21); T(592, 1530, 'UNLOCK', 16); toggle(592, 1600, 'S_PED_COCKPIT_DOOR', [0, 1, 2], { r: 44, wide: 180 }); T(592, 1674, 'LOCK', 16); T(664, 1606, 'NORM', 16);
      },
      mcdu() {
        const K = 'S_CDU1_KEY_', k = (name) => ({ do: 'mcdu', name: K + name });
        panel(6, 6, 708, 1716); add(`<rect x="86" y="40" width="548" height="560" rx="14" fill="#030404" stroke="${C.shade}" stroke-width="8"/>`);
        dyn((S) => {
          if (!S.mcdu) return `<text x="360" y="310" font-size="24" fill="#8a8f8c">${S.ready ? 'WAITING FOR THE MCDU SCREEN' : 'OPEN THE FENIX A320'}</text>`;
          const screen = mcduScreen(S.mcdu), cell = 21.4, left = 103;
          const row = (chars, y, small_) => chars.map((c, i) => (c.c === ' ' ? '' : `<text x="${(left + (i + 0.5) * cell).toFixed(1)}" y="${y}" font-size="${c.large && !small_ ? 29 : 23}" fill="${MCDU_COLOR[c.color]}">${esc(c.c)}</text>`)).join('');
          return `<g class="mono">${row(screen.title, 78)}${screen.lines.map((l, i) => row(l, (i % 2 ? 151 : 117) + Math.floor(i / 2) * 74)).join('')}${row(screen.scratch, 586)}</g>`;
        });
        for (let i = 0; i < 6; i++) for (const [x, side] of [[44, 'L'], [676, 'R']]) { const y = 132 + i * 74; btn(x, y - 6, 54, 50, '', k(`LSK${i + 1}${side}`)); legend.push(`<path d="M${x - 15} ${y + 19}h30" stroke="${C.leg}" stroke-width="4"/>`); }
        const row = (list, y, z, h = 78) => list.forEach((e, i) => { if (e) btn(79 + i * 112.4, y, 100, h, e[0], k(e[1]), { z: e[2] || z }); });
        row([['DIR', 'DIR'], ['PROG', 'PROG'], ['PERF', 'PERF'], ['INIT', 'INIT'], ['DATA', 'DATA'], ['BRT', 'BRIGHTNESS_UP']], 630, 20); row([['F-PLN', 'FPLN'], ['RAD|NAV', 'RAD_NAV'], ['FUEL|PRED', 'FUEL_PRED'], ['SEC|F-PLN', 'SEC_FPLN'], ['ATC|COMM', 'ATC_COM'], ['DIM', 'BRIGHTNESS_DOWN']], 722, 19); row([['AIR|PORT', 'AIRPORT'], ['MCDU|MENU', 'MENU']], 814, 19);
        ['LEFT', 'UP', 'RIGHT', 'DOWN'].forEach((t, i) => { const x = 304 + i * 112.4; btn(x, 814, 100, 78, '', k(`ARROW_${t}`)); legend.push(`<path d="M0 -20L18 12H-18z" fill="${C.leg}" transform="translate(${x} 855) rotate(${[-90, 0, 90, 180][i]})"/>`); });
        ln(30, 914, 690, 914);
        [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => [c, c]).concat([['/', 'SLASH'], ['SP', 'SPACE'], ['OVFY', 'OVFLY'], ['CLR', 'CLEAR']]).forEach(([t, v], i) => btn(79 + (i % 6) * 112.4, 934 + Math.floor(i / 6) * 96, 100, 84, t, k(v), { z: t.length > 1 ? 21 : 32 }));
        ln(30, 1424, 690, 1424);
        [...'1234567890'].map((c) => [c, c]).concat([['.', 'DOT'], ['+/-', 'MINUS']]).forEach(([t, v], i) => btn(79 + (i % 6) * 112.4, 1444 + Math.floor(i / 6) * 96, 100, 84, t, k(v), { z: t.length > 1 ? 25 : 34 }));
        [['FAIL', C.amber, 'FAIL'], ['MCDU MENU', C.white, 'MCDU_MENU'], ['FM', C.amber, 'FM'], ['IND', C.amber, 'IND'], ['RDY', '#6dff6a', 'RDY']].forEach(([t, c, lamp], i) => { const x = 94 + i * 134, f = (v) => `<text x="${x}" y="1676" font-size="16" fill="${v}">${t}</text>`; add(`<rect x="${x - 58}" y="1650" width="116" height="40" rx="3" fill="${C.key}" stroke="${C.shade}" stroke-width="4"/>${f(C.ghost)}`); dyn((S) => (S.lamp(`I_CDU1_${lamp}`) ? glow(c, f(c)) : '')); });
      },
    };
    PAGES[sub]();

    // Page strip and the deck's own tabs
    add(`<rect y="1726" width="720" height="194" fill="${mix('#20282e', '#030406', n)}"/>`);
    const bright = [];
    SUBS.forEach(([id, t], i) => {
      const step = 720 / SUBS.length, x = step * (i + 0.5), on = id === sub, c = on ? C.leg : C.dim;
      const s = `<rect x="${x - step / 2 + 4}" y="1734" width="${step - 8}" height="82" rx="4" fill="${on ? mix('#5b7280', '#1a120b', n) : mix('#2c363d', '#07080b', n)}" stroke="${on ? C.leg : mix('#46535c', '#20170f', n)}" stroke-width="${on ? 2.4 : 1.4}"/>${t.split('|').map((v, j, r) => `<text x="${x}" y="${1782 + (j - (r.length - 1) / 2) * 22}" font-size="16" fill="${c}">${v}</text>`).join('')}`;
      if (on) bright.push(s); else add(s);
      hit(x - step / 2, 1726, step, 95, { do: 'sub', sub: id });
    });
    const tabs = extra.tabs || [], w = 632 / Math.max(1, tabs.length);
    tabs.forEach(({ id, name, icon, on }, i) => {
      const x = 8 + w * (i + 0.5), c = on ? C.leg : C.dim, z = Math.min(25, (w - 58) / (Math.max(1, name.length) * 0.62)), half = (name.length * z * 0.56 + 44) / 2;
      const s = tabs.length > 4 ? `<g transform="translate(${x - 17} 1838) scale(1.4)" fill="none" stroke="${c}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${icon}</g><text x="${x}" y="1897" font-size="${Math.min(17, (w - 8) / (name.length * 0.66)).toFixed(1)}" fill="${c}">${esc(name.toUpperCase())}</text>` : `<g transform="translate(${x - half} 1850) scale(1.5)" fill="none" stroke="${c}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${icon}</g><text x="${x - half + 44}" y="1876" font-size="${z}" fill="${c}" style="text-anchor:start">${esc(name.toUpperCase())}</text>`;
      if (on) bright.push(s); else add(s);
      hit(8 + w * i, 1822, w, 98, { do: 'page', page: id });
    });
    let teeth = '';
    for (let i = 0; i < 8; i++) teeth += `<rect x="-3" y="-17" width="6" height="7" rx="1" fill="${C.dim}" transform="rotate(${i * 45})"/>`;
    add(`<g transform="translate(680 1862)">${teeth}<circle r="9.5" fill="none" stroke="${C.dim}" stroke-width="4"/></g><text x="680" y="1902" font-size="15" fill="${C.dim}">${extra.version || ''}</text>`);
    hit(644, 1822, 76, 98, { do: 'edit' });

    const soft = (a, b, s) => (n > 0.04 ? `filter:drop-shadow(0 0 ${1.6 * n}px ${a}) drop-shadow(0 0 ${s * n}px ${b})` : 'filter:drop-shadow(0 1px 0 #0005)');
    const defs = `<defs>
<linearGradient id="pan" x2=".25" y2="1"><stop stop-color="${C.panelA}"/><stop offset="1" stop-color="${C.panelB}"/></linearGradient><linearGradient id="key" y2="1" x2="0"><stop stop-color="${C.key2}"/><stop offset="1" stop-color="${C.key}"/></linearGradient>
<linearGradient id="scr" x2="1" y2="1"><stop stop-color="${mix('#dfe3e3', '#1d1d22', n)}"/><stop offset="1" stop-color="${mix('#7b8488', '#0a0a0d', n)}"/></linearGradient><radialGradient id="nut" cx=".5" cy=".3"><stop stop-color="${mix('#3c4246', '#1b1310', n)}"/><stop offset="1" stop-color="#08090a"/></radialGradient>
<linearGradient id="lev" x2="1" y2="0"><stop stop-color="${C.metalB}"/><stop offset=".4" stop-color="${C.metalA}"/><stop offset="1" stop-color="${mix('#5d6263', '#120b09', n)}"/></linearGradient><linearGradient id="lvh" x2="0" y2="1"><stop stop-color="${C.metalA}"/><stop offset="1" stop-color="${C.metalB}"/></linearGradient>
<radialGradient id="ball" cx=".35" cy=".3"><stop stop-color="${mix('#ffffff', '#a56a45', n)}"/><stop offset="1" stop-color="${mix('#7d8283', '#1a100c', n)}"/></radialGradient><linearGradient id="knob" x2="1" y2="1"><stop stop-color="${C.knobA}"/><stop offset="1" stop-color="${C.knobB}"/></linearGradient>
<radialGradient id="cap" cx=".38" cy=".3" r=".85"><stop stop-color="${mix('#ffffff', '#40322c', n)}"/><stop offset="1" stop-color="${mix('#c3c6c3', '#100d0d', n)}"/></radialGradient>
<filter id="nf"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2"/><feColorMatrix values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 .22 0"/></filter><pattern id="noise" width="180" height="180" patternUnits="userSpaceOnUse"><rect width="180" height="180" filter="url(#nf)"/></pattern></defs>`;
    return {
      still: `${defs}<rect width="720" height="1920" fill="${C.gap}"/>${base.join('')}<g style="${soft('#9be22fcc', '#6fc40088', 9)}">${lines.join('')}</g><g fill="${C.leg}" style="${soft('#ff8a2acc', '#ff6a0099', 9)}">${legend.join('')}${bright.join('')}</g>`,
      gap: C.gap, live, hits,
    };
  }

  function nearest(values, v) { let best = 0; values.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(values[best] - v)) best = i; }); return best; }

  // What the drawing code reads: S(name) is a number, S.lamp(name) says whether a light is lit.
  function reader(fenix, test = false, ecam = null, ticks = null) {
    const S = (name) => { const v = fenix.values[name]; return Number.isFinite(v) && Math.abs(v) > 1e-9 ? v : 0; };
    S.lamp = (name) => test || S(name) > 0;
    S.test = test; S.ready = fenix.ready; S.mcdu = fenix.mcdu; S.ecam = ecam; S.ticks = ticks;
    return S;
  }

  // Every variable the pages read, and the ones they may write. Found by drawing each page with stand-in values, so the lists cannot drift from the pages.
  function names() {
    const reads = new Set(['N_CONFIG_AIRCRAFT_TYPE']), writes = new Set(), mcduKeys = new Set();
    for (const [sub, list] of SUBS.flatMap(([id]) => (id === 'chk' ? CHECKLISTS.map((_, i) => [id, i]) : [[id, 0]]))) {
      const b = board(sub, 0, { list });
      for (const value of [0, 1, 2, 5000]) {
        const S = (name) => { reads.add(name); return value; };
        S.lamp = (name) => { reads.add(name); return value > 0; };
        S.ready = true;
        for (const fn of b.live) fn(S);
      }
      // One value differs from the rest, so readouts behind another reading are found too.
      for (const odd of [...reads]) { const S = (name) => { reads.add(name); return name === odd ? 0 : 1; }; S.lamp = (name) => { reads.add(name); return false; }; S.ready = true; for (const fn of b.live) fn(S); }
      for (const h of b.hits) {
        if (h.do === 'mcdu') { mcduKeys.add(h.name); continue; }
        if (!h.name) continue;
        for (const name of [h.name, h.latch, h.cover && `${h.name}_Cover`]) if (name) { writes.add(name); reads.add(name); }
      }
    }
    return { reads: [...reads], writes, mcduKeys };
  }

  const A320 = { SUBS, CHECKLISTS, checked, board, reader, names, nearest, mcduScreen };
  if (typeof module !== 'undefined' && module.exports) module.exports = A320; else root.A320 = A320;
})(typeof window === 'undefined' ? globalThis : window);
