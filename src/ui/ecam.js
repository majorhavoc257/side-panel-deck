// The two ECAM screens as drawings: the upper one with the engines and messages, the lower one with the system pages.
// Each is drawn on 676×574 from the Fenix's live display data (src/lib/ecam.js). A value that is not sent is not drawn.
(function (root) {
  const G = '#3dff5c', W = '#f1f4f2', C = '#3fd6ff', A = '#ff9d2e', R = '#ff4438', M = '#ff7cf0', Y = '#ffe95a', D = '#8b9290';
  const CODES = { w: W, g: G, c: C, a: A, m: M, y: Y, r: R };
  const DEG = Math.PI / 180;
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const f1 = (v) => v.toFixed(1);
  const val = (v, places = 0, amber = false) => (v === null || v === undefined ? ['XX', A] : [Object.is(Number(v.toFixed(places)), -0) ? (0).toFixed(places) : v.toFixed(places), amber ? A : G]);
  const fin = (v) => (Number.isFinite(v) ? v : 0);

  /* ---- Text the aircraft sends: letters for color and style are mixed into it ---- */

  function runs(raw) {
    const out = [];
    let color = W, under = false, box = false, flash = false, small = false;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (c < 'a' || c > 'z') out.push({ c: c === '\u2800' ? ' ' : c, color, under, box, flash, small });
      else if (CODES[c]) color = CODES[c];
      else if (c === 'u') under = !under; else if (c === 'b') box = !box; else if (c === 'f') flash = !flash;
      else if (c === 's') small = true; else if (c === 'l') small = false;
      else if (c === 'd') out.push({ c: ' ', color, under: false, box: false, flash: false, small });
      else if (c === 'x' && raw[i + 1] === '1') i++;
    }
    return out;
  }
  const plain = (raw) => runs(raw).map((r) => r.c).join('').trim();

  function coded(raw, x, y, z = 24, { cell = z * 0.645, anchor = 'start', max = 60 } = {}) {
    let list = runs(raw);
    if (anchor !== 'start') { while (list[0]?.c === ' ') list.shift(); while (list.at(-1)?.c === ' ') list.pop(); }
    list = list.slice(0, max);
    const at = x - (anchor === 'middle' ? (list.length * cell) / 2 : anchor === 'end' ? list.length * cell : 0);
    let s = '';
    for (let i = 0; i < list.length;) { // neighbours that look alike are one piece
      const r = list[i]; let j = i;
      while (j < list.length && ['color', 'under', 'box', 'flash', 'small'].every((k) => list[j][k] === r[k])) j++;
      const x1 = at + i * cell, x2 = at + j * cell;
      let piece = list.slice(i, j).map((c, k) => (c.c === ' ' ? '' : `<text x="${f1(x1 + (k + 0.5) * cell)}" y="${y}" font-size="${r.small ? z * 0.82 : z}" fill="${r.color}">${esc(c.c)}</text>`)).join('');
      if (r.under) piece += `<path d="M${f1(x1)} ${y + 4}H${f1(x2)}" stroke="${r.color}" stroke-width="2"/>`;
      if (r.box) piece += `<rect x="${f1(x1 - 2)}" y="${f1(y - z * 0.88)}" width="${f1(x2 - x1 + 4)}" height="${f1(z * 1.12)}" fill="none" stroke="${r.color}" stroke-width="2"/>`;
      s += r.flash ? `<g class="flash">${piece}</g>` : piece;
      i = j;
    }
    return s;
  }

  /* ---- Drawing ---- */

  const t = (x, y, s, c = W, z = 20, anchor = 'middle') => `<text x="${f1(x)}" y="${f1(y)}" font-size="${z}" fill="${c}" style="text-anchor:${anchor}">${esc(String(s))}</text>`;
  const n = (x, y, pair, z = 24, anchor = 'middle') => t(x, y, pair[0], pair[1], z, anchor);
  const line = (d, c = W, w = 2.4) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
  const frame = (x, y, w, h, c = W) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${c}" stroke-width="2.2"/>`;
  // A part that moves: drawn around 0,0 and put in place, so the view can glide it from its last place to this one.
  const moving = (x, y, turn, s) => `<g class="mv" data-at="${f1(x)} ${f1(y)} ${turn.toFixed(2)}" style="transform:translate(${f1(x)}px,${f1(y)}px) rotate(${turn.toFixed(2)}deg)">${s}</g>`;
  const pulse = (on, s) => (on ? `<g class="flash">${s}</g>` : s);
  const title = (s, c = W) => t(12, 30, s, c, 26, 'start') + line(`M12 36h${s.length * 16.8}`, c, 2.4);
  // Valve: a circle with a bar, in line with the pipe when open. 0 open, 1 closed, 2 moving, 3 stuck open, 4 stuck closed, 5 unknown.
  function valve(x, y, state, { flat = false, r = 14, amber = false } = {}) {
    if (state === 5) return `<circle cx="${x}" cy="${y}" r="${r}" fill="#000" stroke="${A}" stroke-width="2.4"/>${t(x, y + 6, 'XX', A, 15)}`;
    const c = amber || state === 3 || state === 4 || state === 2 ? A : G, turn = state === 2 ? 45 : (state === 0 || state === 3) === flat ? 90 : 0;
    return `<g transform="rotate(${turn} ${x} ${y})"><circle cx="${x}" cy="${y}" r="${r}" fill="#000" stroke="${c}" stroke-width="2.4"/><path d="M${x} ${y - r}V${y + r}" stroke="${c}" stroke-width="2.8"/></g>`;
  }
  // Pump: a square with a bar along the pipe when running, across it when off, LO when it runs without pressure.
  function pump(x, y, on, ok, s = 32, amber = false) {
    const c = on && ok && !amber ? G : A, h = s / 2;
    return `<rect x="${x - h}" y="${y - h}" width="${s}" height="${s}" fill="#000" stroke="${c}" stroke-width="2.4"/>${!on ? line(`M${x - h + 5} ${y}h${s - 10}`, c, 3) : ok ? line(`M${x} ${y - h}v${s}`, c, 3) : t(x, y + 7, 'LO', A, 18)}`;
  }
  // Round gauge from 0 to `top`, sweeping clockwise from lower left.
  function gauge(cx, cy, r, v, top, { red, amber, scale = [], places = 0, box = false, note = '' } = {}) {
    const a0 = -125, sweep = 215, ang = (x) => a0 + sweep * Math.min(1.02, Math.max(0, x / top)), pt = (a, k) => `${f1(cx + Math.sin(a * DEG) * k)} ${f1(cy - Math.cos(a * DEG) * k)}`;
    const arc = (from, to, k, c, w) => line(`M${pt(ang(from), k)}A${k} ${k} 0 ${ang(to) - ang(from) > 180 ? 1 : 0} 1 ${pt(ang(to), k)}`, c, w);
    const over = red && v > red, high = amber && v > amber, c = v === null ? A : over ? R : high ? A : G;
    let s = v === null ? arc(0, top, r, A, 2.6) : arc(0, red ? Math.min(red, top) : top, r, W, 2.6) + (red && red < top ? arc(red, top, r, R, 5) : '');
    if (v !== null) {
      for (const [at, label] of scale) s += line(`M${pt(ang(at), r)}L${pt(ang(at), r - 8)}`, W, 2.2) + (label ? t(cx + Math.sin(ang(at) * DEG) * (r - 19), cy - Math.cos(ang(at) * DEG) * (r - 19) + 6, label, W, 16) : '');
      if (amber && amber < top) s += line(`M${pt(ang(amber), r - 2)}L${pt(ang(amber), r + 9)}`, A, 4);
      s += moving(cx, cy, ang(v), line(`M0 ${f1(-r * 0.34)}V${-r - 5}`, c, 4));
    }
    const text = v === null ? 'XX' : v.toFixed(places);
    return s + (box ? frame(cx - 8, cy + 6, 78, 30, D) : '') + t(cx + 64, cy + 30, text, c, 25, 'end') + note;
  }

  /* ---- Upper screen ---- */

  function upper(d, iae) {
    const [a, b] = d.engines, x1 = 104, x2 = 348, mid = 226, unit = d.kg ? 'KG/H' : 'LBS/H';
    const lean = (y) => line(`M${mid - 50} ${y + 7}l18 -7M${mid + 50} ${y + 7}l-18 -7`, W, 2);
    const both = (y, label, u, get, places) => t(mid, y - 9, label, W, 19) + (u ? t(mid, y + 11, u, C, 17) : '') + lean(y - 8) + n(x1 + 18, y + 6, val(get(a), places), 25) + n(x2 - 18, y + 6, val(get(b), places), 25);
    const extras = (e, cx) => (e.rev ? `${`<rect x="${cx - 32}" y="16" width="64" height="26" fill="#000" stroke="${D}" stroke-width="2"/>`}${t(cx, 37, 'REV', e.revAmber ? A : G, 22)}` : '') + (e.avail ? `<g class="flash">${frame(cx - 44, 48, 88, 28, D)}${t(cx, 70, 'AVAIL', G, 22)}</g>` : '');
    let s = '';
    if (iae) {
      const epr = (e, cx) => gauge(cx, 82, 62, e.epr === null ? null : e.epr - 0.8, 1, { scale: [[0.2, '1'], [0.4, ''], [0.6, '1.4'], [0.8, '']] }).replace(/>[^<]*<\/text>$/, `>${e.epr === null ? 'XX' : e.epr.toFixed(3)}</text>`);
      s += epr(a, x1) + epr(b, x2) + t(mid, 90, 'EPR', W, 21) + lean(92);
    } else {
      const n1 = (e, cx) => gauge(cx, 82, 62, e.n1, 110, { red: 104, places: 1, box: true, scale: [[50, '5'], [60, ''], [70, ''], [80, ''], [90, ''], [100, '10']] });
      s += n1(a, x1) + n1(b, x2) + t(mid, 88, 'N1', W, 21) + t(mid, 110, '%', C, 19) + lean(92);
    }
    const egt = (e, cx) => gauge(cx, 208, 52, e.egt, 1200, { red: e.redEgt || 0, amber: e.maxEgt || 0, box: true });
    s += egt(a, x1) + egt(b, x2) + t(mid, 212, 'EGT', W, 21) + t(mid, 234, '°C', C, 19) + lean(216);
    if (iae) s += both(278, 'N1', '%', (e) => e.n1, 1) + both(318, 'N2', '%', (e) => e.n2, 1);
    else s += both(290, 'N2', '%', (e) => e.n2, 1);
    s += extras(a, x1) + extras(b, x2);
    if (plain(d.idle)) s += coded(d.idle, mid, 40, 24, { anchor: 'middle' });
    // Right side: thrust limit, fuel flow, flaps, fuel on board
    s += (d.limit || []).map((l, i) => coded(l, 568, 36 + i * 30, 27, { anchor: 'middle' })).join('');
    s += t(568, 132, 'FF', W, 20) + t(568, 154, unit, C, 18) + n(488, 146, val(a.ff), 25) + n(648, 146, val(b.ff), 25);
    if (plain(d.flaps)) s += `<path d="M534 232l34 -22h52l22 12z" fill="none" stroke="${D}" stroke-width="2.4"/>${t(500, 224, 'S', W, 19)}${t(664, 246, 'F', W, 19)}${t(584, 254, 'FLAP', C, 19)}${coded(d.flaps, 584, 284, 26, { anchor: 'middle' })}`;
    if (plain(d.fob)) s += coded(d.fob, 668, 330, 24, { anchor: 'end' });
    // Messages
    s += line('M10 346H424M444 346H666', W, 3) + line('M434 356V566', W, 3);
    s += (d.left || []).slice(0, 7).map((l, i) => coded(l, 8, 378 + i * 30, 24, { max: 27 })).join('') + (d.right || []).slice(0, 7).map((l, i) => coded(l, 446, 378 + i * 30, 24, { max: 15 })).join('');
    return s;
  }

  /* ---- Lower screen ---- */

  const deg = (v, neg, pos) => (v === null ? '' : Math.abs(v) < 0.05 ? '' : v < 0 ? neg : pos);
  const eng = (d, i) => d.engines[i];
  // A row with a value for each engine and its name between them.
  const row = (y, label, unit, one, two) => t(338, y - 3, label, W, 20) + (unit ? t(338, y + 17, unit, C, 17) : '') + n(170, y + 7, one, 26) + n(506, y + 7, two, 26);
  const cabinRows = (p, x, y) => {
    const v = (yy, label, unit, pair) => t(x, yy, label, W, 20, 'start') + n(x + 196, yy, pair, 25, 'end') + t(x + 204, yy, unit, C, 17, 'start');
    return v(y, 'ΔP', 'PSI', val(p.dp, 1, p.dpAmber)) + v(y + 38, 'CAB V/S', 'FT/MIN', val(p.vs, 0, p.vsAmber)) + v(y + 76, 'CAB ALT', 'FT', p.altRed ? [val(p.alt)[0], R] : val(p.alt));
  };
  const landing = (p, x, y) => t(x, y, 'LDG ELEV', W, 20, 'start') + t(x + 116, y, p.ldgMan ? 'MAN' : 'AUTO', G, 20, 'start') + n(x + 262, y, val(p.ldg), 25, 'end') + t(x + 270, y, 'FT', C, 17, 'start');
  const source = (x, y, w, h, name, live, lines) => frame(x, y, w, h, live ? W : D) + name.map((s, i) => t(x + w / 2, y + 22 + i * 20, s, live === false ? A : W, 19)).join('') + lines.map(([p, u], i) => n(x + w / 2 - (u ? 4 : 0), y + 22 + (name.length + i) * 24, p, 22, u ? 'end' : 'middle') + t(x + w / 2 + 6, y + 22 + (name.length + i) * 24, u, C, 17, 'start')).join('');

  const PAGES = {
    1(d, p) { // APU
      let s = title('APU', p.amber ? A : W);
      if (p.avail) s += t(338, 40, 'AVAIL', G, 26);
      s += source(110, 70, 150, 118, ['APU GEN'], p.master ? !p.off : null, p.master && !p.off ? [[val(p.load), '%'], [val(p.volts), 'V'], [val(p.hz), 'HZ']] : p.master ? [[['OFF', W], '']] : []);
      s += t(488, 96, 'BLEED', W, 20) + frame(420, 106, 136, 40) + n(494, 134, val(p.psi), 24, 'end') + t(502, 134, 'PSI', C, 17, 'start') + line('M488 146v14M488 188v16') + valve(488, 174, p.valve);
      s += gauge(180, 290, 58, p.n, 120, { red: 107, scale: [[0, '0'], [50, ''], [100, '10']] }) + t(290, 288, 'N', W, 22) + t(290, 312, '%', C, 19) + gauge(180, 432, 58, p.egt, 1000, { scale: [[300, '3'], [700, '7']] }) + t(290, 430, 'EGT', W, 22) + t(290, 454, '°C', C, 19);
      if (p.flapOpen) s += t(488, 300, 'FLAP OPEN', G, 24);
      if (p.fuelLow) s += t(488, 350, 'FUEL LO PR', A, 24);
      if (p.oilLow) s += t(488, 400, 'LOW OIL LEVEL', A, 24);
      return s;
    },
    2(d, p) { // BLEED
      const v = p.valves;
      let s = title('BLEED') + line('M150 96H526', G) + line('M338 96V74', v[10] === 0 ? G : D) + valve(338, 60, v[10]) + t(338, 38, 'RAM AIR', W, 17);
      for (const [i, x] of [[0, 150], [1, 526]]) {
        const k = p.packs[i], side = i ? 1 : -1;
        s += line(`M${x} 96v16`, G) + frame(x - 62, 112, 124, 92) + n(x + 8, 142, val(k.out), 24, 'end') + t(x + 16, 142, '°C', C, 17, 'start') + n(x + 8, 190, val(k.comp), 24, 'end') + t(x + 16, 190, '°C', C, 17, 'start') + t(x, 166, `PACK ${i + 1}`, W, 17);
        s += line(`M${x} 204v14M${x} 246v40`, G) + valve(x, 232, v[8 + i]) + frame(x - 62, 324, 124, 72) + line(`M${x} 286v38`, G) + n(x + 8, 352, val(p.psi[i], 0, p.psiAmber[i]), 24, 'end') + t(x + 16, 352, 'PSI', C, 17, 'start') + n(x + 8, 384, val(p.temp[i], 0, p.tempAmber[i]), 24, 'end') + t(x + 16, 384, '°C', C, 17, 'start');
        s += line(`M${x} 396v16M${x} 440v32`, G) + valve(x, 426, v[i * 2]) + t(x - side * 0, 494, String(i + 1), W, 26) + line(`M${x} 460H${x - side * 74}v14`, G) + valve(x - side * 74, 488 - 40, v[i * 2 + 1], {}) + t(x - side * 74, 494, 'HP', W, 17) + t(x + side * 32, 494, 'IP', W, 17);
        if (p.wai) s += line(`M${x} 286H${x + side * 80}`, G) + valve(x + side * 94, 286, v[6 + i], { flat: true, amber: p.waiAmber[i] }) + t(x + side * 94, 262, 'A.ICE', W, 16);
      }
      s += line(`M150 286H${v[5] === 0 ? 526 : 250}M426 286H526`, G) + valve(338, 286, v[5], { flat: true }) + line('M338 330v30M338 388v28', v[4] === 0 ? G : D) + valve(338, 374, v[4]) + t(338, 436, 'APU', W, 19);
      return s;
    },
    3(d, p) { // CAB PRESS
      const dial = (x, label, unit, pair, v, top) => t(x, 104, label, W, 20) + t(x, 126, unit, C, 17) + gauge(x - 8, 196, 56, v, top).replace(/>[^<]*<\/text>$/, ` style="text-anchor:end">${pair[0]}</text>`).replace(/fill="[^"]*"( style="text-anchor:end">[^<]*<\/text>)$/, `fill="${pair[1]}"$1`);
      let s = title('CAB PRESS') + landing(p, 344, 34);
      s += dial(118, 'ΔP', 'PSI', val(p.dp, 1, p.dpAmber), p.dp, 9) + dial(338, 'V/S', 'FT/MIN', val(p.vs, 0, p.vsAmber), p.vs === null ? null : p.vs + 2000, 4000) + dial(558, 'CAB ALT', 'FT', p.altRed ? [val(p.alt)[0], R] : val(p.alt), p.alt, 11000);
      p.sys.forEach((on, i) => { if (on || p.sysAmber[i]) s += t(i ? 250 : 130, 294, `SYS ${i + 1}`, p.sysAmber[i] ? A : G, 22); });
      if (p.man) s += t(370, 294, 'MAN', G, 22);
      s += frame(40, 320, 596, 96) + t(124, 350, 'INLET', p.inletAmber ? A : W, 18) + valve(124, 416, p.inlet, { amber: p.inletAmber }) + t(296, 350, 'EXTRACT', p.extractAmber ? A : W, 18) + valve(296, 416, p.extract, { amber: p.extractAmber }) + t(210, 376, 'VENT', p.ventAmber ? A : W, 18);
      s += t(452, 350, 'OUTFLOW', W, 18) + n(456, 382, val(p.outflow === null ? null : p.outflow * 100, 0, p.outflowAmber), 24, 'end') + t(464, 382, '%', C, 17, 'start') + t(580, 350, 'SAFETY', p.safety ? W : A, 18) + valve(580, 416, p.safety, { amber: p.safety === 0 });
      p.packs.forEach((v, i) => { const x = i ? 556 : 120, c = v === 0 && !p.packAmber[i] ? G : A; s += `<path d="M${x} 452l13 24h-26z" fill="none" stroke="${c}" stroke-width="2.6"/>` + t(x, 502, `PACK ${i + 1}`, c === A ? A : W, 20); });
      return s;
    },
    4(d, p) { // COND
      let s = title('COND') + t(470, 30, 'TEMP', W, 20) + t(512, 30, '°C', C, 19, 'start');
      const zone = (x, y, name, temp, duct, trim) => t(x, y, name, W, 20) + n(x, y + 32, val(temp), 26) + n(x, y + 62, val(duct), 22) + needle(x, y + 104, trim);
      const needle = (x, y, v) => `<path d="M${x - 24} ${y}a30 30 0 0 1 48 0" fill="none" stroke="${W}" stroke-width="2.4"/>${t(x - 36, y + 6, 'C', W, 15)}${t(x + 36, y + 6, 'H', W, 15)}${v === null ? '' : moving(x, y + 20, -45 + 90 * Math.min(1, Math.max(0, v)), line('M0 0V-36', G, 3))}`;
      ['CKPT', 'FWD', 'AFT'].forEach((name, i) => { const x = 130 + i * 178; s += zone(x, 84, name, p.temp[i], p.duct[i], p.trim[i]) + line(`M${x} 214v38`, G); });
      s += line('M130 252H560', G) + valve(588 - 14, 252, p.hot === null ? 5 : [0, 1, 2].includes(p.hot) ? p.hot : 5, { flat: true }) + t(626, 246, 'HOT', W, 18) + t(626, 268, 'AIR', W, 18);
      if (p.hasFwd) s += zone(210, 320, 'FWD CARGO', p.cargoTemp[0], p.cargoDuct[0], p.cargoTrim[0]);
      if (p.hasAft) s += zone(430, 320, 'AFT CARGO', p.cargoTemp[1], p.cargoDuct[1], p.cargoTrim[1]);
      if (p.fan1Off) s += t(220, 30, 'FAN', A, 22);
      if (p.fan2Off) s += t(320, 30, 'FAN', A, 22);
      if (p.altn) s += t(338, 56, 'ALTN MODE', G, 22);
      return s;
    },
    5(d, p) { // CRUISE
      const a = eng(d, 0), b = eng(d, 1);
      let s = t(12, 30, 'ENG', W, 24, 'start') + line('M12 36h46') + t(338, 40, 'F.USED', W, 20) + t(338, 60, d.kg ? 'KG' : 'LBS', C, 17) + n(170, 50, val(p.used[0]), 26) + n(506, 50, val(p.used[1]), 26) + n(338, 90, val(p.used[2]), 26);
      s += t(338, 126, 'OIL', W, 20) + t(338, 146, 'QT', C, 17) + pulse(a.oilQtPulse, n(170, 138, val(a.oilQt, 1), 26)) + pulse(b.oilQtPulse, n(506, 138, val(b.oilQt, 1), 26)) + row(184, 'VIB  N1', '', val(a.vib1, 1), val(b.vib1, 1)) + row(222, 'VIB  N2', '', val(a.vib2, 1), val(b.vib2, 1));
      s += line('M12 250H664') + t(12, 282, 'AIR', W, 24, 'start') + line('M12 288h46') + landing(p, 340, 282) + cabinRows(p, 340, 330);
      ['CKPT', 'FWD', 'AFT'].forEach((name, i) => { s += t(62 + i * 96, 372, name, W, 19) + n(62 + i * 96, 404, val(p.temp[i]), 26); });
      return s + t(300, 404, '°C', C, 18);
    },
    6(d, p) { // DOOR
      let s = title('DOOR/OXY') + t(500, 30, 'OXY', W, 20) + n(590, 30, p.oxygen === null ? ['XX', A] : val(p.oxygen), 25, 'end') + t(598, 30, 'PSI', C, 17, 'start');
      s += `<path d="M338 44c-46 22-62 60-62 104v286c0 28 10 52 24 72h76c14-20 24-44 24-72V148c0-44-16-82-62-104z" fill="none" stroke="${D}" stroke-width="2.6"/>`;
      const door = (x, y, w, h, closed, name, side) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${closed ? '#000' : A}" stroke="${closed ? G : A}" stroke-width="2.6"/>${closed ? '' : side < 0 ? t(x - 12, y + h / 2 + 7, `${name} - -`, A, 19, 'end') : t(x + w + 12, y + h / 2 + 7, `- - ${name}`, A, 19, 'start')}`;
      const slide = (x, y, on, side) => (on ? t(x, y, 'SLIDE', W, 18, side < 0 ? 'end' : 'start') : '');
      const c = p.closed, long = d.type === 4;
      s += door(270, 146, 14, 34, c[3], 'CABIN', -1) + door(392, 146, 14, 34, c[4], 'CABIN', 1) + door(270, 446, 14, 34, c[13], 'CABIN', -1) + door(392, 446, 14, 34, c[14], 'CABIN', 1);
      if (c[3]) s += slide(256, 169, p.slides[0], -1); if (c[4]) s += slide(420, 169, p.slides[1], 1);
      if (c[13]) s += slide(256, 469, p.slides[4], -1); if (c[14]) s += slide(420, 469, p.slides[5], 1);
      const exit = long ? 'CABIN' : 'EMER EXIT', four = long || p.fourExits;
      s += door(270, 280, 14, 24, c[7], exit, -1) + door(392, 280, 14, 24, c[9], exit, 1); if (four) s += door(270, 326, 14, 24, c[8], exit, -1) + door(392, 326, 14, 24, c[10], exit, 1);
      s += door(364, 214, 40, 34, c[6], 'CARGO', 1) + door(364, 372, 40, 34, c[11], 'CARGO', 1); if (p.bulk) s += door(372, 416, 26, 20, c[12], 'BULK', 1);
      [[0, 300, 92, -1], [1, 326, 92, -1], [2, 350, 92, 1], [5, 338, 122, 1]].forEach(([i, x, y, side]) => { s += door(x - 8, y, 16, 16, c[i], '', side); if (!c[i]) s += t(side < 0 ? 252 : 424, y + 14, 'AVIONIC', A, 19, side < 0 ? 'end' : 'start'); });
      return s;
    },
    7(d, p) { // ELEC
      const F = p.flags, B = p.buses;
      const bus = (x, y, w, name, on) => `<rect x="${x - w / 2}" y="${y - 16}" width="${w}" height="32" fill="#2b302e"/>${t(x, y + 8, name, on ? G : A, 22)}`;
      const box = (x, y, name, v, extra) => frame(x - 62, y, 124, 82) + t(x, y + 22, name, W, 19) + n(x + 10, y + 48, val(v[0]), 23, 'end') + t(x + 20, y + 48, 'V', C, 17, 'start') + n(x + 10, y + 74, val(v[1]), 23, 'end') + t(x + 20, y + 74, 'A', C, 17, 'start') + (extra || '');
      let s = title('ELEC') + box(196, 10, 'BAT 1', p.bat[0]) + box(480, 10, 'BAT 2', p.bat[1]) + bus(338, 50, 92, 'DC BAT', B[5]);
      if (F[1]) s += line('M290 50h-28M272 43l-9 7l9 7', G); if (F[2]) s += line('M386 50h28M404 43l9 7l-9 7', G);
      s += bus(96, 132, 130, 'DC 1', B[0]) + bus(338, 132, 150, 'DC ESS', B[2]) + bus(580, 132, 130, 'DC 2', B[1]);
      s += box(96, 162, 'TR 1', p.tr[0]) + box(338, 162, 'ESS TR', p.ess) + box(580, 162, 'TR 2', p.tr[1]) + line('M96 148v14M338 148v14M580 148v14M96 244v16M338 244v16M580 244v16', G);
      s += bus(96, 276, 130, 'AC 1', B[3]) + bus(338, 276, 150, 'AC ESS', B[6]) + bus(580, 276, 130, 'AC 2', B[4]);
      const gen = (x, name, g, on) => source(x - 66, 322, 132, 104, [name], on, on ? [[val(g.load), '%'], [val(g.volts), 'V'], [val(g.hz), 'HZ']] : on === false ? [[['OFF', W], '']] : []) + (on ? line(`M${x} 292v30`, G) : '');
      s += gen(80, 'GEN 1', p.gen[0], p.gen[0].on) + gen(596, 'GEN 2', p.gen[1], p.gen[1].on);
      const apu = p.apu; s += source(196, 322, 130, 104, ['APU GEN'], apu.master ? !apu.off : null, apu.master && !apu.off ? [[val(apu.load), '%'], [val(apu.volts), 'V'], [val(apu.hz), 'HZ']] : apu.master ? [[['OFF', W], '']] : []);
      if (B[7]) s += source(352, 336, 130, 80, ['EXT PWR'], true, [[val(p.ext[0]), 'V'], [val(p.ext[1]), 'HZ']]);
      [[80, 1, 0], [596, 2, 1]].forEach(([x, k, i]) => { s += t(x - 14, 456, `IDG ${k}`, F[3 + i] || F[5 + i] ? A : W, 20) + n(x + 4, 484, val(p.gen[i].temp), 23, 'end') + t(x + 12, 484, '°C', C, 17, 'start') + (F[3 + i] ? t(x, 508, 'DISC', A, 19) : F[5 + i] ? t(x, 508, 'LO PR', A, 19) : ''); });
      return s + (F[0] ? t(338, 470, 'GALLEY SHED', W, 20) : '');
    },
    8(d, p) { // ENGINE
      const a = eng(d, 0), b = eng(d, 1);
      let s = title('ENGINE') + row(74, 'F.USED', d.kg ? 'KG' : 'LBS', val(p.used[0]), val(p.used[1]));
      const oil = (e, x) => pulse(e.oilQtPulse, gauge(x, 160, 50, e.oilQt, 25, { places: 1 })) + pulse(e.oilPsiPulse, gauge(x, 270, 50, e.oilPsi, 100));
      s += oil(a, 160) + oil(b, 496) + t(338, 146, 'OIL', W, 20) + t(338, 168, 'QT', C, 17) + t(338, 276, 'PSI', C, 17) + row(340, '', '°C', val(a.oilTemp, 0, a.oilTempAmber), val(b.oilTemp, 0, b.oilTempAmber));
      s += row(384, 'VIB  N1', '', val(a.vib1, 1), val(b.vib1, 1)) + row(418, 'VIB  N2', '', val(a.vib2, 1), val(b.vib2, 1));
      if (d.starting) {
        const ign = (e) => `${e.ignA ? 'A' : ''}${e.ignB ? 'B' : ''}`;
        s += t(338, 456, 'IGN', W, 19) + t(170, 456, ign(a), G, 24) + t(506, 456, ign(b), G, 24) + valve(120, 484, a.startValve) + valve(556, 484, b.startValve) + n(206, 492, val(a.startPsi), 24) + n(470, 492, val(b.startPsi), 24) + t(338, 492, 'PSI', C, 17);
      } else if (d.nacelle) s += row(464, 'NAC', '°C', val(a.nac), val(b.nac));
      return s;
    },
    9(d, p) { // FLIGHT CONTROLS
      const ok = p.known, X = (x, y) => t(x, y, 'XX', A, 22), up = (v) => (v === null ? 0 : v);
      let s = title('F/CTL') + t(338, 118, 'SPD BRK', W, 20);
      const spoiler = (x, q, k) => { if (!ok) return X(x, 78); const c = q.fault ? A : G, out = Math.abs(up(q.at)) > 2.5; return line(`M${x - 13} 84h26`, c, 3) + (out ? `<path d="M${x} 84V62" stroke="${c}" stroke-width="3"/><path d="M${x} 44l9 18h-18z" fill="none" stroke="${c}" stroke-width="2.6"/>` : q.fault ? t(x, 76, String(k), A, 20) : ''); };
      p.left.forEach((q, i) => { s += spoiler(296 - i * 48, q, i + 1); }); p.right.forEach((q, i) => { s += spoiler(380 + i * 48, q, i + 1); });
      // A pointer that moves along a scale; up is negative.
      const scale = (x, y, h, q, side, range) => line(`M${x} ${y - h}V${y + h}M${x - 6} ${y - h}h12M${x - 9} ${y}h18M${x - 6} ${y + h}h12`) + (ok ? moving(x + side * 8, y + h * Math.max(-1, Math.min(1, up(q.at) / range)), 0, line(`M0 0l${side * 18} -9v18z`, q.fault ? A : G, 2.8)) : X(x + side * 26, y + 7));
      s += t(56, 158, 'L', W, 19) + t(56, 178, 'AIL', W, 19) + scale(98, 206, 52, p.ail[0], 1, 25) + t(620, 158, 'R', W, 19) + t(620, 178, 'AIL', W, 19) + scale(578, 206, 52, p.ail[1], -1, 25);
      const comp = (x, y, name, on) => frame(x - 24, y - 20, 48, 28, on ? D : A) + t(x, y, name, on ? G : A, 20);
      s += t(204, 168, 'ELAC', W, 19) + comp(180, 200, '1', p.computers[0]) + comp(234, 200, '2', p.computers[1]) + t(442, 168, 'SEC', W, 19) + comp(388, 200, '1', p.computers[2]) + comp(442, 200, '2', p.computers[3]) + comp(496, 200, '3', p.computers[4]);
      const th = p.ths.at; s += t(338, 274, 'PITCH TRIM', W, 20) + (ok ? n(334, 306, val(th === null ? null : Math.abs(th), 1, p.ths.fault), 26, 'end') + t(342, 306, '°', C, 22, 'start') + t(366, 306, deg(th, 'UP', 'DN'), G, 22, 'start') : X(338, 306));
      s += t(56, 356, 'L', W, 19) + t(56, 376, 'ELEV', W, 19) + scale(110, 392, 56, p.elev[0], 1, 30) + t(620, 356, 'R', W, 19) + t(620, 376, 'ELEV', W, 19) + scale(566, 392, 56, p.elev[1], -1, 30);
      s += t(338, 354, 'RUD', W, 20) + line('M248 440a130 130 0 0 0 180 0M248 440v-10M428 440v-10M338 477v-10');
      const r = p.rudder.at; s += ok && r !== null ? moving(338, 366, -Math.max(-32, Math.min(32, r)) * 1.3, line('M0 0v76l-10 22h20l-10 -22', p.rudder.fault ? A : G, 3)) : X(338, 420);
      const tr = p.rudTrim; return s + t(338, 504, `TRIM ${tr === null ? 'XX' : `${deg(tr, 'L', 'R')} ${Math.abs(tr).toFixed(1)}`}`, tr === null ? A : C, 19);
    },
    10(d, p) { // FUEL
      const unit = d.kg ? 'KG' : 'LBS', v = p.valves, k = p.tanks, long = d.type === 4;
      let s = title('FUEL') + t(300, 34, 'F.USED 1+2', W, 20) + n(338, 64, val(p.used[2]), 26, 'end') + t(346, 64, unit, C, 18, 'start');
      [[126, 0], [550, 1]].forEach(([x, i]) => { s += t(x, 34, String(i + 1), v[i] === 0 ? W : A, 24) + n(x, 66, val(p.used[i]), 24) + line(`M${x} 76v12M${x} 116v64`, v[i] === 0 ? G : A) + valve(x, 102, v[i], { amber: p.lpAmber[i] }); });
      s += t(284, 106, 'APU', W, 19) + valve(338, 100, v[2], { flat: true }) + line('M126 160H550', v[3] === 0 ? G : D) + valve(338, 160, v[3], { flat: true }) + t(338, 139, 'X FEED', W, 17);
      const pumps = [[104, 0], [148, 1], [528, 4], [572, 5]].concat(long ? [] : [[316, 2], [360, 3]]);
      pumps.forEach(([x, i]) => { const q = p.pumps[i]; s += line(`M${x} 180v18M${x} 230v34`, q.on && !q.low ? G : D) + pump(x, 214, q.on, !q.low, 32, q.amber); });
      s += line('M104 180H148M528 180H572', G) + (long ? '' : line('M316 230v34M360 230v34', D));
      s += `<path d="M20 272H656V384H20z" fill="none" stroke="${W}" stroke-width="2.4"/>` + line('M250 272V384M426 272V384');
      s += n(338, 340, val(k[2]), 27);
      if (long) { s += n(135, 340, val(k[1]), 27) + n(541, 340, val(k[3]), 27); if (k[6] || k[7]) s += t(338, 408, `ACT ${[k[6], k[7]].filter((x) => x !== null).map((x) => x.toFixed(0)).join('  ')}`, G, 20); }
      else { s += line('M96 272V384M580 272V384') + n(58, 340, val(k[0]), 24) + n(176, 340, val(k[1]), 27) + n(500, 340, val(k[3]), 27) + n(618, 340, val(k[4]), 24); [[96, 300, 4], [96, 356, 5], [580, 300, 6], [580, 356, 7]].forEach(([x, y, i]) => { s += valve(x, y, v[i], { flat: true, r: 11 }); }); }
      const temp = long ? [[135, 1], [541, 2]] : [[58, 0], [176, 1], [500, 2], [618, 3]];
      temp.forEach(([x, i]) => { s += n(x, 416, val(p.temp[i]), 23, 'end') + t(x + 6, 416, '°C', C, 16, 'start'); });
      return s + frame(200, 440, 276, 44) + t(214, 470, 'FOB', W, 21, 'start') + n(404, 471, val(k[5]), 28, 'end') + t(414, 470, unit, C, 19, 'start');
    },
    11(d, p) { // HYD
      let s = title('HYD');
      const col = (x, name, q, on) => { const low = q.psi === null || q.psi < 1450, c = low ? A : G; return `<path d="M${x} 66l13 22h-26z" fill="none" stroke="${c}" stroke-width="2.6"/>` + frame(x - 62, 88, 124, 32, D) + t(x, 112, name, low ? A : W, 21) + n(x, 150, val(q.psi, 0, low), 26) + line(`M${x} 160v${on ? 74 : 60}`, c) + line(`M${x} 290V366`, G); };
      s += col(118, 'GREEN', p.green) + col(338, 'BLUE', p.blue) + col(558, 'YELLOW', p.yellow) + t(232, 150, 'PSI', C, 18) + t(444, 150, 'PSI', C, 18);
      const ptu = { '-1': A, 0: G, 1: G, 2: G }[p.ptu] || A;
      s += line('M118 190H268M408 190H558', ptu) + line('M268 190a70 22 0 0 1 140 0', ptu) + t(512, 180, 'PTU', p.ptu === -1 ? A : W, 20) + (p.ptu === 1 ? line('M196 182l-12 8l12 8M480 182l-12 8l12 8', G, 3) : p.ptu === 2 ? line('M184 182l12 8l-12 8M468 182l12 8l-12 8', G, 3) : '');
      s += pump(118, 262, p.eng1[0], p.eng1[1], 44) + t(70, 270, '1', W, 24) + pump(338, 262, p.blueElec[0], p.blueElec[1], 44) + t(288, 268, 'ELEC', p.blueElec[2] ? A : W, 18) + pump(558, 262, p.eng2[0], p.eng2[1], 44) + t(610, 270, '2', W, 24);
      s += line(`M${p.yellowElec[0] ? 490 : 500} 230H558`, p.yellowElec[0] && p.yellowElec[1] ? G : D) + `<path d="M486 230l-20 -10v20z" fill="none" stroke="${p.yellowElec[0] ? (p.yellowElec[1] ? G : A) : W}" stroke-width="2.6"/>` + t(440, 236, 'ELEC', W, 18);
      s += `<path d="M260 230l-20 -10v20z" fill="none" stroke="${p.rat ? G : W}" stroke-width="2.6"/>` + line('M262 230H338', p.rat ? G : D) + t(214, 236, 'RAT', W, 18);
      s += valve(118, 326, p.fire[0] ? 0 : 1) + valve(558, 326, p.fire[1] ? 0 : 1);
      [[118, p.green], [338, p.blue], [558, p.yellow]].forEach(([x, q]) => { s += frame(x - 40, 366, 80, 84) + n(x, 418, val(q.qty, 1), 26) + (q.airLow ? t(x, 476, 'LO AIR PRESS', A, 18) : '') + (q.hot ? t(x, 498, 'OVHT', A, 18) : ''); });
      return s + t(228, 416, 'QTY', D, 17);
    },
    12(d, p) { // WHEEL
      const F = (i) => p.flags[i - 1];
      let s = title('WHEEL');
      const gear = (x, y, q, name) => { const c = (v) => (v === 0 ? G : v === 1 ? R : null); let o = q[0] === 2 && q[1] === 2 ? t(x, y + 20, 'UP', W, 19) : ''; q.forEach((v, i) => { if (c(v)) o += `<path d="M${x + (i ? 3 : -3)} ${y}h${i ? 22 : -22}L${x + (i ? 3 : -3)} ${y + 32}z" fill="none" stroke="${c(v)}" stroke-width="2.8"/>`; else if (v !== 2) o += t(x + (i ? 14 : -14), y + 22, 'XX', A, 18); }); return o; };
      const door = (x, y, v) => (v === null ? '' : line(v === 1 ? `M${x - 44} ${y}h88` : v === 2 ? `M${x - 44} ${y}v24M${x + 44} ${y}v24` : `M${x - 44} ${y}l22 22M${x + 44} ${y}l-22 22`, v === 1 || v === 2 ? G : A, 3.4));
      s += door(338, 66, p.door[0]) + gear(338, 78, p.gear[0]) + door(130, 158, p.door[1]) + gear(130, 170, p.gear[1]) + door(546, 158, p.door[2]) + gear(546, 170, p.gear[2]);
      if (F(12)) s += t(338, 48, 'L/G CTL', A, 22);
      const words = [];
      if (F(9)) words.push(['N/W STEERING', A]);
      if (F(17)) words.push(['ANTI SKID', A]); else if (F(16)) words.push(['ANTI SKID', G]);
      if (F(10)) words.push(['BSCU 1', A]); if (F(11)) words.push(['BSCU 2', A]);
      if (F(8)) words.push(['NORM BRK', A]); else if (F(7)) words.push(['NORM BRK', G]);
      if (F(15)) words.push(['ALTN BRK', A]); else if (F(2)) words.push(['ALTN BRK', G]);
      if (F(18)) words.push(['ACCU ONLY', G]);
      const auto = F(4) ? 'LO' : F(5) ? 'MED' : F(6) ? 'MAX' : '';
      if (auto || F(13)) words.push([`AUTO BRK ${auto}`.trim(), F(13) ? A : G]);
      words.forEach(([w, c], i) => { s += t(338, 156 + i * 28, w, c, 22); });
      const hottest = Math.max(...p.temp.map(fin));
      [[84, 0], [176, 1], [500, 2], [592, 3]].forEach(([x, i]) => {
        s += `<path d="M${x - 34} 330q34 -26 68 0M${x - 34} 442q34 26 68 0" fill="none" stroke="${W}" stroke-width="2.6"/>` + n(x, 366, val(p.temp[i], 0, p.amber[i]), 26) + t(x, 432, String(i + 1), W, 21) + (fin(p.temp[i]) === hottest && hottest > 100 ? line(`M${x - 34} 322q34 -26 68 0`, p.amber[i] ? A : G, 4) : '');
        if (F(19)) s += n(x, 402, val(p.tyre[i + 2]), 22);
        if (p.released[i]) s += t(x, 484, 'REL', W, 18);
      });
      s += t(338, 366, '°C', C, 19) + (F(19) ? t(338, 402, 'PSI', C, 18) + n(290, 116, val(p.tyre[0]), 20, 'end') + n(386, 116, val(p.tyre[1]), 20, 'start') : '');
      return s;
    },
    14(d, p) { // STATUS
      const list = (rows, x, max) => rows.slice(0, 15).map((l, i) => coded(l, x, 72 + i * 30, 23, { max })).join('');
      return title('STATUS') + list(p.left, 8, 28) + line('M440 52V500', W, 2.6) + list(p.right, 452, 15);
    },
  };

  function lower(d) {
    const page = PAGES[d.page];
    let s = page && d.sd ? page(d, d.sd) : t(338, 260, `PAGE ${d.page} IS NOT DRAWN YET`, D, 22);
    const b = d.bottom || [];
    s += line('M8 518H668M226 518V570M438 518V570', W, 2.4);
    if (b.length === 9) {
      s += t(12, 542, 'TAT', W, 19, 'start') + coded(b[0], 146, 542, 22, { anchor: 'end' }) + t(154, 542, '°C', C, 17, 'start') + t(12, 566, 'SAT', W, 19, 'start') + coded(b[1], 146, 566, 22, { anchor: 'end' }) + t(154, 566, '°C', C, 17, 'start');
      s += coded(b[4], 318, 552, 25, { anchor: 'end' }) + t(332, 552, 'H', C, 19) + coded(b[5], 346, 552, 25);
      s += t(450, 552, 'GW', W, 20, 'start') + coded(b[6], 598, 552, 24, { anchor: 'end' }) + t(608, 552, d.kg ? 'KG' : 'LBS', C, 18, 'start');
    }
    return s;
  }

  // What a screen says when there is nothing to draw.
  function message(ecam, ready) {
    if (!ready) return ['OPEN THE FENIX A320'];
    if (!ecam || ecam.state === 'off' || (ecam.state === 'waiting' && !ecam.reason)) return ['WAITING FOR THE ECAM'];
    return [ecam.state === 'refused' ? 'THE ECAM IS NOT AVAILABLE' : 'NO ECAM PICTURE', ecam.reason.toUpperCase()];
  }

  // which is 'upper' or 'lower'. ecam is { state, reason, data }.
  function screen(which, ecam, { ready = true, type = 3, iae = false } = {}) {
    const d = ecam?.state === 'live' ? ecam.data : null;
    if (!d) return message(ecam, ready).map((s, i) => t(338, 270 + i * 30, s.slice(0, 64), D, i ? 15 : 22)).join('');
    if (!d[which]) return ''; // the aircraft has this screen switched off or without power
    return `${which === 'upper' ? upper(d, iae) : lower({ ...d, type })}${d.unchecked && which === 'lower' ? t(664, 512, `NOT CHECKED WITH FENIX ${d.unchecked}`, D, 13, 'end') : ''}`;
  }

  const Ecam = { screen, runs, PAGES: Object.keys(PAGES).map(Number) };
  if (typeof module !== 'undefined' && module.exports) module.exports = Ecam; else root.Ecam = Ecam;
})(typeof window === 'undefined' ? globalThis : window);
