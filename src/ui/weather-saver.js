// The Weather screensaver on the deck: puts the clock and the forecast behind the glass and keeps the picture moving.
const saverGlass = (() => {
  const FONT = "'Hanken Grotesk', 'Segoe UI', sans-serif", pictures = new Map();
  const page = document.createElement('canvas');
  let glass = null, shown = '', last = 0, ticking = 0, trial = '', broken = false, slow = 0;
  // On a normal screen the picture always keeps at least the screen's own resolution. If that is too much for this PC, it gives up frames first and then a little of the sky's detail.
  const big = document.documentElement.classList.contains('wall'); let ease = 0, seen = 0, since = 0;

  // An icon as a picture, for drawing. Null until it has loaded.
  function picture(name) {
    if (!pictures.has(name)) {
      const img = new Image(); pictures.set(name, null);
      img.onload = () => { pictures.set(name, img); shown = ''; words(); };
      img.src = `data:image/svg+xml,${encodeURIComponent(svg(name).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" ').replace('currentColor', '#ffffff').replace(/currentColor/g, '#ffffff'))}`;
    }
    return pictures.get(name);
  }
  let shift = 0; // New Year's Eve can be tried out early, on a clock that is ahead
  const clockNow = () => new Date(Date.now() + shift);
  const daylight = () => (['clear-night', 'meteors'].includes(trial) ? new Date(new Date().setHours(23, 30)) : trial === 'sunny' && !skyAt(new Date()).sun ? new Date(new Date().setHours(10, 0)) : clockNow());

  function words() {
    if (!glass) return;
    const w = status.weather, m = status.media?.playing ? status.media : null, at = daylight(), tint = skyAt(at), events = config.saver.events || ['meteors', 'newyear'].includes(trial), party = events && SkyEvents.newYear(clockNow()), rain = trial === 'meteors' ? { name: 'Perseids', rate: 110, peak: true } : events && !trial && !tint.sun ? SkyEvents.shower(at) : null;
    const moon = events ? SkyEvents.moonAt(at) : { x: tint.x, y: tint.y, angle: 160, up: true }, now = (trial === 'meteors' ? 'clear-night' : trial === 'newyear' ? '' : trial) || w?.sky || (tint.sun ? 'sunny' : 'clear-night');
    const real = now === 'sunny' && !tint.sun ? 'clear-night' : now === 'clear-night' && tint.sun ? 'sunny' : now; // the look follows the sun, not the wording
    glass.set({ sky: real, tint, wind: WeatherGlass.windShare(w?.wind, w?.windUnit), water: config.saver.water / 100, moon: trial === 'clear-night' ? { ...moon, up: true, x: 42, y: 12 } : moon, meteors: rain ? rain.rate : 0, fireworks: party && !party.left ? 1 : 0 });
    const today = w?.daily?.[0], wide = glass.width > glass.height, // a normal screen: a bigger clock, and room for every hour
      hours = config.saver.forecast && w ? (w.hourly.length ? w.hourly.filter((f) => Date.parse(f.at) > Date.now() - 1800000).filter((_f, i) => wide || i % 2 === 0) : w.daily).slice(0, wide ? 10 : 6) : [];
    const model = {
      time: party && party.left && party.left <= 10 ? String(party.left) : clockText(undefined, undefined, config.saver.seconds, clockNow()), day: clockNow().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }), event: party ? '' : rain ? `${rain.name} meteor shower${rain.peak ? ' peaks' : ''} tonight` : !tint.sun && events && ['sunny', 'clear-night', 'partlycloudy'].includes(real) ? SkyEvents.moonName(moon.angle) : '', party: party && !party.left ? `Happy New Year ${party.year}` : '', line: w || trial ? [w && degrees(w.temp), sky(real)[1]].filter(Boolean).join('  ') : '',
      range: today && today.low !== null ? `High ${degrees(today.temp)}   Low ${degrees(today.low)}` : '', song: m ? [m.title, (m.artist || '').split(' — ')[0]].filter(Boolean).join('  ·  ') : '',
      hours: hours.map((f) => ({ name: w.hourly.length ? new Date(f.at).toLocaleTimeString([], { hour: 'numeric', hourCycle: config.look.clock24 ? 'h23' : 'h12' }) : new Date(f.at).toLocaleDateString([], { weekday: 'short' }), icon: sky(f.sky)[0], rain: f.rain >= 20 ? `${Math.round(f.rain)}%` : '', temp: degrees(f.temp) })),
    };
    const key = JSON.stringify([model, model.hours.map((f) => !!picture(f.icon))]);
    if (key === shown) return;
    shown = key;
    const { width: W, height: H, unit: u } = glass, c = Object.assign(page, { width: W, height: H }), g = c.getContext('2d');
    // Only pure white is solid to the snow and the rain, so everything but the clock is a little see-through.
    const write = (text, x, y, size, { weight = 400, alpha = 0.92, color = '255,255,255', wide = W - 80 * u } = {}) => { g.font = `${weight} ${size * u}px ${FONT}`; g.fillStyle = `rgba(${color},${alpha})`; g.fillText(text, x, y, wide); };
    // With seconds, every digit keeps its own place, so the clock doesn't shake as they change.
    const clock = (text, y) => {
      if (text.length < 3) { write(text, W / 2, y + 60 * u, 340, { alpha: 1 }); return; } // the last ten seconds of the year
      if (!config.saver.seconds) { write(text, W / 2, y, wide ? 330 : 216, { alpha: 1 }); return; }
      const size = wide ? 310 : 162; g.font = `400 ${size * u}px ${FONT}`;
      const digit = Math.max(...[...'0123456789'].map((d) => g.measureText(d).width)), widths = [...text].map((c) => (/\d/.test(c) ? digit : g.measureText(c).width * 1.1)), all = widths.reduce((a, b) => a + b, 0), k = Math.min(1, (W - 64 * u) / all);
      let x = (W - all * k) / 2; [...text].forEach((c, i) => { write(c, x + widths[i] * k / 2, y - 14 * u, size * k, { alpha: 1 }); x += widths[i] * k; });
    };
    g.textAlign = 'center'; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 26 * u;
    const top = H * (wide ? 0.13 : 0.17), low = wide ? 104 : 0; // low: how much further down the lines under the big clock sit
    const counting = model.time.length < 3; if (!counting) write(model.day, W / 2, top, 34); clock(model.time, top + (196 + low) * u); if (counting) { /* only the number */ } else if (model.party) write(model.party, W / 2, top + (284 + low) * u, 58, { alpha: 1 }); else { write(model.line, W / 2, top + (278 + low) * u, 50); write(model.range, W / 2, top + (330 + low) * u, 29, { alpha: 0.86 }); write(model.event, W / 2, top + ((model.range ? 376 : 330) + low) * u, 29, { alpha: 0.86 }); }
    let box = null;
    if (model.hours.length) {
      const bw = Math.min(W - 84 * u, 1180 * u), bh = 236 * u, x0 = (W - bw) / 2, y0 = H - bh - (wide ? 84 : 112) * u, step = (bw - 28 * u) / model.hours.length; box = [x0, y0, bw, bh]; g.shadowBlur = 12 * u;
      model.hours.forEach((f, i) => {
        const x = x0 + 14 * u + step * (i + 0.5), img = pictures.get(f.icon);
        write(f.name, x, y0 + 52 * u, 25, { alpha: 0.86, wide: step }); if (img) { g.globalAlpha = 0.92; g.drawImage(img, x - 26 * u, y0 + 74 * u, 52 * u, 52 * u); g.globalAlpha = 1; }
        if (f.rain) write(f.rain, x, y0 + 156 * u, 22, { weight: 700, color: '166,220,255' }); write(f.temp, x, y0 + 204 * u, 34, { weight: 700 });
      });
    }
    if (model.song) write(model.song, W / 2, (box ? box[1] : H - 110 * u) - 42 * u, 27, { alpha: 0.86 });
    glass.say(c, box);
    if (motion() === 'off') glass.frame(0);
  }

  function tick(now) {
    ticking = 0;
    if (!glass) return;
    const gap = now - last;
    if (gap < (motion() === 'light' ? 38 : ease ? 30 : 12)) { // a fast screen doesn't need every one of its frames
      ticking = requestAnimationFrame(tick); return; }
    last = now;
    if (!glass.frame(gap / 1000)) { broken = true; stop(); paintSaver(); return; } // the graphics card took the picture away
    // Too much for this PC: draw it smaller and let the screen stretch it.
    slow = gap > 45 && gap < 1000 ? slow + 1 : Math.max(0, slow - 1); seen++;
    if (big) { if (slow > 90 && ease < 2) { slow = 0; ease++; if (ease === 2) { const el = saverEl.querySelector('canvas'), next = el.cloneNode(); stop(); el.replaceWith(next); start(next, trial); return; } } }
    else     if (slow > 90 && glass.width > 400) { const el = saverEl.querySelector('canvas'), size = glass.width / el.clientWidth * 0.7; stop(); slow = 0; const next = el.cloneNode(); el.replaceWith(next); start(next, trial, size); return; }
    if (motion() !== 'off') ticking = requestAnimationFrame(tick);
  }
  function start(canvas, kind = '', size = devicePixelRatio) {
    stop(); trial = kind; shown = ''; if (kind !== 'newyear') shift = 0; else if (!shift) { const eve = new Date(); eve.setMonth(11, 31); eve.setHours(23, 59, 46, 0); shift = eve - Date.now(); }
    if (big && ease < 2) size = Math.max(size, 2560 / canvas.clientWidth); // at least 2560 wide, also on a smaller screen
    canvas.width = Math.round(canvas.clientWidth * size); canvas.height = Math.round(canvas.clientHeight * size);
    try { glass = WeatherGlass.create(canvas, { fine: big, light: ease > 1 }); } catch (e) { console.warn('The weather screensaver could not be drawn:', e.message); }
    if (!glass) { broken = true; return false; }
    words(); glass.age(30); last = performance.now(); glass.frame(0.016);
    document.fonts.load(`400 40px 'Hanken Grotesk'`).then(() => document.fonts.load(`700 40px 'Hanken Grotesk'`)).then(() => { shown = ''; words(); });
    if (motion() !== 'off') ticking = requestAnimationFrame(tick);
    return true;
  }
  function stop() { cancelAnimationFrame(ticking); ticking = 0; glass?.end(); glass = null; }
  const wipe = (...points) => { const k = glass.width / innerWidth; glass.wipe(...points.map((n) => n * k)); };
  // How it is going, for the deck's status: since the last time this was asked.
  const report = () => { const now = performance.now(), r = glass && { width: glass.width, height: glass.height, sky: glass.skyWidth, fps: Math.round(seen / (now - since) * 1000), eased: ease, gpu: glass.gpu }; seen = 0; since = now; return r; };
  return { report, wipe, wet: () => !!glass?.wet, party: () => !!glass && !!SkyEvents.newYear(clockNow()), rest: () => { shift = 0; }, start, stop, paint: words, on: () => !!glass, retry: () => { broken = false; }, get broken() { return broken; } };
})();
