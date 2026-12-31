// The deck powering on: a core spins up behind two hatches, the systems report in, then the hatches slide open and the buttons light up one by one.

const BOOT_LENGTH = 3900, bootEl = document.querySelector('#boot');
let booting = null;
const ramp = (t, from, to) => Math.max(0, Math.min(1, (t - from) / (to - from))), outward = (x) => 1 - (1 - x) ** 3, inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
// Only what is set up, and it only lights when it is really there.
const bootSystems = () => [
  ['Sound', !!status.audio], config.ha.url && ['Home Assistant', status.ha.status === 'connected'], status.discord?.status && status.discord.status !== 'off' && ['Discord', status.discord.status === 'ready'],
  ['Weather', !!status.weather], ['Flight Simulator', status.sim.connected],
].filter(Boolean);

function bootSound() {
  try {
    const ac = new AudioContext(), out = ac.createGain(), level = 0.03 + (config.sounds.volume / 100) * 0.16, t = ac.currentTime + 0.05; out.connect(ac.destination);
    out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(level, t + 1.6); out.gain.setValueAtTime(level, t + 2.5); out.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    const soft = ac.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.setValueAtTime(160, t); soft.frequency.exponentialRampToValueAtTime(2600, t + 2.4); soft.frequency.exponentialRampToValueAtTime(300, t + 3.7); soft.connect(out);
    for (const [from, to, kind] of [[42, 110, 'sawtooth'], [42.6, 110.9, 'sawtooth'], [63, 165, 'triangle'], [126, 440, 'sine']]) { const o = ac.createOscillator(), g = ac.createGain(); o.type = kind; g.gain.value = 0.28; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + 2.3); o.connect(g).connect(soft); o.start(t); o.stop(t + 3.9); }
    for (const [f, at] of [[660, 2.45], [990, 2.55], [1320, 2.65]]) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(level * 0.5, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 1); o.connect(g).connect(ac.destination); o.start(t + at); o.stop(t + at + 1.1); }
    setTimeout(() => ac.close().catch(() => {}), 4600);
    return () => { out.gain.cancelScheduledValues(0); out.gain.setTargetAtTime(0, ac.currentTime, 0.05); setTimeout(() => ac.close().catch(() => {}), 300); };
  } catch { return () => {}; }
}

function endStartup() { if (!booting) return; cancelAnimationFrame(booting.frame); clearTimeout(booting.guard); booting = null; bootEl.hidden = true; document.body.classList.remove('hatched', 'lighting'); for (const k of document.querySelectorAll('[style*="--turn"]')) k.style.removeProperty('--turn'); }

// `asked`: played from Settings, so it also runs with the sim open.
function playStartup(asked = false) {
  endStartup();
  if (motion() !== 'full' || (!asked && (config.startup === 'off' || status.sim.connected))) return false;
  const g = bootEl.getContext('2d'), W = bootEl.width = Math.min(1080, innerWidth), H = bootEl.height = Math.round(W * innerHeight / innerWidth), u = W / 100, cx = W / 2, cy = H / 2;
  const bg = themeColor(config, 'bg'), ink = getComputedStyle(document.documentElement).getPropertyValue('--fg').trim() || '#fff', hot = themeColor(config, 'active'), warm = themeColor(config, 'light'), font = getComputedStyle(document.body).fontFamily;
  const day = lightness(bg) > 0.4, plate = `color-mix(in srgb, ${bg} ${day ? 94 : 88}%, ${day ? '#000' : '#fff'})`, seam = `color-mix(in srgb, ${bg} 60%, ${day ? '#fff' : '#000'})`;
  bootEl.hidden = false; document.body.classList.add('hatched');
  const start = performance.now(), hush = config.startup === 'sound' ? bootSound() : () => {}, me = booting = { frame: 0, hush, guard: setTimeout(endStartup, BOOT_LENGTH + 1500) }; // the guard also ends it when nothing is drawn
  const arc = (r, from, to, width, color, alpha = 1) => { g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = width; g.beginPath(); g.arc(cx, cy, Math.max(0.1, r), from, to); g.stroke(); g.globalAlpha = 1; };
  const word = (s, x, y, size, color, alpha, align = 'center', weight = 600) => { g.globalAlpha = alpha; g.fillStyle = color; g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); g.globalAlpha = 1; };
  const hello = ((n) => (n < 5 ? 'Good night' : n < 12 ? 'Good morning' : n < 18 ? 'Good afternoon' : 'Good evening'))(new Date().getHours());
  let lit = false;
  const draw = () => {
    if (booting !== me) return;
    const t = (performance.now() - start) / 1000, open = inOut(ramp(t, 2.75, 3.75)), shift = open * (H / 2 + 8 * u), power = outward(ramp(t, 0.35, 2.3)), gone = ramp(t, 2.45, 2.75), here = ramp(t, 0.2, 0.6) * (1 - gone);
    if (t * 1000 >= BOOT_LENGTH) { endStartup(); return; }
    if (t > 2.8 && !lit) { lit = true; const box = view?.getBoundingClientRect(); for (const k of document.querySelectorAll('#stage .page:last-child .key, #tabs button')) { const r = k.getBoundingClientRect(); k.style.setProperty('--turn', `${Math.round(Math.abs(r.y + r.height / 2 - innerHeight / 2) / innerHeight * 900 + (r.x - (box?.x || 0)) / innerWidth * 160)}ms`); } document.body.classList.remove('hatched'); document.body.classList.add('lighting'); }
    g.clearRect(0, 0, W, H);
    for (const side of [-1, 1]) { // the hatches
      g.save(); g.translate(0, side * shift); g.beginPath(); g.rect(0, side < 0 ? -H : cy, W, side < 0 ? H + cy : H); g.clip(); g.fillStyle = plate; g.fillRect(0, side < 0 ? 0 : cy, W, H / 2 + 1);
      g.strokeStyle = seam; g.lineWidth = 0.5 * u; g.beginPath(); for (const y of [20, 44, 66]) { const at = cy + side * y * u; g.moveTo(0, at); g.lineTo(24 * u, at); g.lineTo(30 * u, at + side * 5 * u); g.lineTo(70 * u, at + side * 5 * u); g.lineTo(76 * u, at); g.lineTo(W, at); } g.stroke();
      g.fillStyle = seam; for (const y of [14, 38, 60, 82]) for (const x of [5, 95]) { g.beginPath(); g.arc(x * u, cy + side * y * u, 0.8 * u, 0, 7); g.fill(); }
      const glow = g.createRadialGradient(cx, cy, 0, cx, cy, 62 * u); glow.addColorStop(0, hot); glow.addColorStop(1, 'transparent'); g.globalAlpha = (day ? 0.16 : 0.22) * power * (1 - open); g.fillStyle = glow; g.fillRect(0, cy - 70 * u, W, 140 * u); g.globalAlpha = 1;
      const edge = cx * outward(ramp(t, 0, 0.45)); g.fillStyle = hot; g.shadowColor = hot; g.shadowBlur = 3 * u; g.globalAlpha = Math.max(1 - ramp(t, 0.5, 1), ramp(t, 2.6, 2.75)); g.fillRect(cx - edge, side < 0 ? cy - 0.5 * u : cy, edge * 2, 0.5 * u); g.shadowBlur = 0; g.globalAlpha = 1; g.restore();
    }
    if (here > 0) { // the core
      const pull = 1 - 0.75 * gone ** 2, spin = t * 1.2 + power * 7;
      for (let i = 0; i < 72; i++) { const a = -Math.PI / 2 + i / 72 * Math.PI * 2, on = i / 72 < power, r1 = 33 * u * pull, r2 = (on ? 37 : 35) * u * pull; g.globalAlpha = here * (on ? 1 : 0.25); g.strokeStyle = on ? hot : ink; g.lineWidth = 0.6 * u; g.beginPath(); g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); g.stroke(); }
      arc(28 * u * pull, spin, spin + 1.2 + power * 3, 1.1 * u, ink, here * 0.85); arc(24.5 * u * pull, -spin * 1.4, -spin * 1.4 + 0.8 + power * 1.6, 1.1 * u, warm, here); arc(24.5 * u * pull, Math.PI - spin * 1.4, Math.PI - spin * 1.4 + 0.8 + power * 1.6, 1.1 * u, warm, here); arc(20.5 * u * pull, 0, 7, 0.35 * u, ink, here * 0.3);
      word(`${Math.round(power * 100)}`, cx, cy, 15 * u * pull, ink, here, 'center', 700);
      word(hello, cx, cy - 50 * u, 7 * u, ink, here * ramp(t, 0.5, 0.9));
      const list = bootSystems(); list.forEach(([name, on], i) => { const a = here * ramp(t, 0.6 + i * 0.22, 0.85 + i * 0.22), y = cy + (48 + i * 6) * u; g.globalAlpha = a; g.fillStyle = on ? hot : 'transparent'; g.strokeStyle = on ? hot : ink; g.lineWidth = 0.35 * u; g.beginPath(); g.arc(cx - 21 * u, y, 1.2 * u, 0, 7); g.fill(); g.stroke(); word(name, cx - 16 * u, y, 4.2 * u, ink, a * (on ? 1 : 0.6), 'left', 500); });
    }
    me.frame = requestAnimationFrame(draw);
  };
  draw();
  return true;
}
// A touch skips it, and does nothing else.
bootEl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); booting?.hush(); endStartup(); });
