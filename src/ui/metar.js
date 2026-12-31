// Reads an airport weather report (METAR) and works out which runway suits the wind.
const Metar = (() => {
  const RAD = Math.PI / 180, KT = { KT: 1, MPS: 1.94384, KMH: 0.539957 };
  const temp = (t) => (/^M?\d\d$/.test(t) ? (t[0] === 'M' ? -Number(t.slice(1)) : Number(t)) : null);
  const COVER = { FEW: 'A few clouds', SCT: 'Scattered clouds', BKN: 'Broken clouds', OVC: 'Overcast', VV: 'Sky hidden, up to' };
  const KIND = { DZ: 'drizzle', RA: 'rain', SN: 'snow', SG: 'snow grains', PL: 'ice pellets', GR: 'hail', GS: 'small hail', UP: 'precipitation', BR: 'mist', FG: 'fog', FU: 'smoke', VA: 'volcanic ash', DU: 'dust', SA: 'sand', HZ: 'haze', PO: 'dust whirls', SQ: 'squalls', FC: 'funnel cloud', SS: 'sandstorm', DS: 'dust storm', IC: 'ice crystals' };
  const HOW = { MI: 'shallow', PR: 'partial', BC: 'patchy', DR: 'drifting', BL: 'blowing', SH: '', TS: '', FZ: 'freezing' };
  const WX = /^(\+|-|VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)?((?:DZ|RA|SN|SG|PL|GR|GS|UP|IC|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)*)$/;
  function weather(t) {
    const m = WX.exec(t);
    if (!t || !m || (!m[2] && !m[3])) return null;
    const kinds = (m[3].match(/../g) || []).map((k) => KIND[k]);
    let text = [m[1] === '+' ? 'heavy' : m[1] === '-' ? 'light' : '', HOW[m[2]] || '', kinds.join(' and ')].filter(Boolean).join(' ');
    if (m[2] === 'SH') text = text && kinds.length ? `${text} showers` : 'showers';
    if (m[2] === 'TS') text = kinds.length ? `thunderstorm with ${text}` : 'thunderstorm';
    return m[1] === 'VC' ? `${text} nearby` : text;
  }
  function read(raw, now = Date.now()) {
    const m = /^(?:METAR |SPECI )?(?:COR )?([A-Z][A-Z0-9]{3}) (\d\d)(\d\d)(\d\d)Z (.*)$/s.exec(String(raw || '').trim().replace(/\s+/g, ' '));
    if (!m) return null;
    const d = new Date(now), at = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), Number(m[2]), Number(m[3]), Number(m[4])));
    if (at - now > 36e5 * 24) at.setTime(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, Number(m[2]), Number(m[3]), Number(m[4]))); // last month's final day
    const out = { id: m[1], at: at.getTime(), raw: String(raw).trim(), wind: null, miles: null, clouds: [], sky: '', weather: [], temp: null, dew: null, inches: null, hpa: null, ceiling: null };
    const words = m[5].replace(/=$/, '').split(' ');
    for (let i = 0; i < words.length; i++) {
      const t = words[i]; let x;
      if (/^(RMK|TEMPO|BECMG|NOSIG)$/.test(t)) break;
      if ((x = /^(\d{3}|VRB)P?(\d{2,3})(?:GP?(\d{2,3}))?(KT|MPS|KMH)$/.exec(t))) { const k = KT[x[4]]; out.wind = { from: x[1] === 'VRB' ? null : Number(x[1]) % 360, speed: Math.round(x[2] * k), gust: x[3] ? Math.round(x[3] * k) : null }; }
      else if ((x = /^(\d{3})V(\d{3})$/.exec(t)) && out.wind) out.wind.swings = [Number(x[1]), Number(x[2])];
      else if (t === 'CAVOK') { out.miles = 10; out.more = true; out.sky = 'No cloud below 5,000 ft'; }
      else if ((x = /^([MP])?(?:(\d+)\/(\d+)|(\d+))SM$/.exec(t))) { const whole = x[2] && /^\d$/.test(words[i - 1] || '') ? Number(words[i - 1]) : 0; out.miles = whole + (x[2] ? x[2] / x[3] : Number(x[4])); out.more = x[1] === 'P' || out.miles >= 10; out.less = x[1] === 'M'; }
      else if ((x = /^(\d{4})(?:NDV)?$/.exec(t)) && out.miles === null) { out.metres = Number(x[1]); out.miles = out.metres === 9999 ? 10 : out.metres / 1609.34; out.more = out.metres === 9999; }
      else if ((x = /^(FEW|SCT|BKN|OVC|VV)(\d{3})(CB|TCU)?/.exec(t))) { const c = { cover: x[1], feet: x[2] * 100, storm: x[3] || '' }; out.clouds.push(c); if (/BKN|OVC|VV/.test(x[1]) && (out.ceiling === null || c.feet < out.ceiling)) out.ceiling = c.feet; }
      else if (/^(SKC|CLR|NSC|NCD)$/.test(t)) out.sky = 'Clear sky';
      else if ((x = /^(M?\d\d)\/(M?\d\d|\/\/)?$/.exec(t))) { out.temp = temp(x[1]); out.dew = temp(x[2] || ''); }
      else if ((x = /^A(\d{4})$/.exec(t))) { out.inches = x[1] / 100; out.hpa = Math.round(out.inches * 33.8639); }
      else if ((x = /^Q(\d{4})$/.exec(t))) { out.hpa = Number(x[1]); out.inches ??= Math.round(out.hpa / 0.338639) / 100; }
      else if (!t.startsWith('RE') && weather(t)) out.weather.push(weather(t));
    }
    const c = out.ceiling ?? Infinity, v = out.miles ?? Infinity;
    out.category = out.miles === null && !out.clouds.length && !out.sky ? null : c < 500 || v < 1 ? 'LIFR' : c < 1000 || v < 3 ? 'IFR' : c <= 3000 || v <= 5 ? 'MVFR' : 'VFR';
    return out;
  }
  // An airport's runway ends from the map's data: name, true heading and length in feet.
  function ends(airport) {
    const k = Math.cos(airport[4] * RAD);
    return (airport[8] || []).flatMap(([a, b, y1, x1, y2, x2], strip) => {
      const dx = (x2 - x1) * k, dy = y2 - y1, feet = Math.round(Math.hypot(dx, dy) * 36.48), to = (Math.atan2(dx, dy) / RAD + 360) % 360;
      return feet > 500 ? [{ name: a, heading: to, feet, strip }, { name: b, heading: (to + 180) % 360, feet, strip }] : [];
    });
  }
  const against = (wind, heading) => {
    if (!wind || wind.from === null) return null;
    const a = (wind.from - heading) * RAD, top = wind.gust || wind.speed;
    return { head: Math.round(wind.speed * Math.cos(a)), cross: Math.round(Math.abs(top * Math.sin(a))), side: Math.sin(a) > 0 ? 'right' : 'left' };
  };
  // Into the wind first. Between runways that are about as good, the longer one.
  function best(list, wind) {
    if (!list.length) return null;
    const longest = Math.max(...list.map((e) => e.feet)), free = !wind || wind.from === null || wind.speed < 4;
    const score = (e) => { const w = against(wind, e.heading), short = (1 - e.feet / longest) * 14; return (w ? w.head - 0.35 * w.cross : 0) * (free ? 0.05 : 1) - short; };
    return { ...list.reduce((a, b) => (score(b) > score(a) + 1e-9 ? b : a)), free };
  }
  return { read, ends, against, best, COVER };
})();
if (typeof module !== 'undefined') module.exports = Metar;
