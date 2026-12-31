// The Airport page: the weather at an airport right now, drawn over its runways, with the runway that suits the wind.

const SKY_RULES = { VFR: ['Good visual weather', '#3fcf7f'], MVFR: ['Marginal visual weather', '#4ea3ff'], IFR: ['Instrument weather', '#ff5b5b'], LIFR: ['Very low clouds or visibility', '#e066ff'] };
const feetLong = (n) => `${thousands(n)} ft`;
const PORTS = { picked: (() => { try { return JSON.parse(localStorage.airport || '[]').filter((x) => typeof x === 'string').slice(0, 2); } catch { return []; } })() };

// A list of airports to pick from, with its own keys: the deck never takes the keyboard.
function airportFinder(pick) {
  const typed = h('b', { class: 'typed' }), hits = h('div', { class: 'hits' }), note = h('p');
  let text = '';
  const find = () => {
    put(typed, text || 'Airport code, name or city');
    typed.classList.toggle('hint', !text);
    const q = text.toLowerCase(), score = (a) => (a[0].toLowerCase() === q || a[1].toLowerCase() === q ? 0 : a[0].toLowerCase().startsWith(q) ? 1 : a[3].toLowerCase().startsWith(q) ? 2 : a[2].toLowerCase().includes(q) ? 3 : 9);
    const list = q.length < 2 ? [] : World.data.airports.map((a) => [score(a), a]).filter(([s]) => s < 9).sort((x, y) => x[0] - y[0] || x[1][6] - y[1][6]).slice(0, 5);
    hits.replaceChildren(...list.map(([, a]) => h('button', { onclick: () => pick(a, note) }, h('b', {}, a[0]), h('span', {}, a[2], h('small', {}, a[3])))));
    if (q.length > 1 && !list.length) hits.append(h('p', {}, 'No airport like that.'));
  };
  const type = (k) => { text = k === '⌫' ? text.slice(0, -1) : (text + k).slice(0, 24); put(note, ''); find(); };
  const keys = h('div', { class: 'keys' }, ...['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM⌫'].map((row) => h('div', {}, ...[...row].map((k) => { const b = h('button', { class: k === '⌫' ? 'back2' : '', 'aria-label': k === '⌫' ? 'Delete' : k, onclick: () => type(k) }); if (k === '⌫') b.innerHTML = svg('corner-up-left'); else b.textContent = k; return b; }))), h('div', {}, h('button', { class: 'space', onclick: () => type(' ') }, 'Space')));
  find();
  return { note, parts: [note, typed, hits, keys] };
}

function buildAirport(page) {
  const el = h('section', { class: 'page mixer-page airport-page' }); el.dataset.id = page.id;
  const name = h('b', {}, page.name), about = h('small'), chips = h('div', { class: 'ports' });
  const canvas = h('canvas'), wind = h('div', { class: 'breeze' }), blow = h('i'), rose = h('div', { class: 'field' }, wind, canvas); wind.append(blow);
  const flag = h('p', { class: 'flag' }), arrow = h('i', { class: 'vane' }), windText = h('p', { class: 'windsay' }, arrow, h('span')); arrow.innerHTML = svg('arrow-up'); rose.append(flag, windText);
  const title = h('small'), big = h('b'), why = h('span'), side = h('span', { class: 'len' }), card = h('div', { class: 'bestway' }, h('div', {}, title, big), h('div', {}, why, side));
  const others = h('div', { class: 'ends2' }), facts = h('div', { class: 'airfacts' }), raw = h('p', { class: 'rawtext' }), credit = h('p', { class: 'cap' });
  const rest = scroller(facts, others, raw, credit);
  const back = h('button', { class: 'back', 'aria-label': 'Back' }); back.innerHTML = svg('chevron-left'); back.hidden = !page.hidden;
  el.append(h('div', { class: 'boardhead' }, back, h('div', { class: 'callhead' }, name, about)), chips, rose, card, rest);
  el.insertAdjacentHTML('beforeend', editButton());
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) for (const box of [rest, chips]) box.addEventListener(t, (e) => e.stopPropagation());

  let chosen = null, asked = '', askedAt = 0, answer = {}, trouble = '', waiting = false, runway = null, drawn = '';
  const near = (lat, lon, n, big_ = 1) => World.data.airports.filter((a) => a[6] <= big_ && a[8]?.length).map((a) => [milesBetween({ lat, lon }, { lat: a[4], lon: a[5] }), a]).sort((a, b) => a[0] - b[0]).slice(0, n);
  function places() {
    const r = status.route, f = status.flight, list = [], add = (id, label) => { if (id && World.byId.has(id) && !list.some((x) => x.id === id)) list.push({ id, label }); };
    add(r?.points[0].id, 'From'); add(r?.points.at(-1).id, 'To');
    if (f?.here) add(near(f.lat, f.lon, 1)[0]?.[1][0], 'Nearest');
    for (const id of PORTS.picked) add(id, '');
    return list;
  }
  // Before takeoff the airport you leave, after that the one you fly to.
  const usual = (list) => (list.find((p) => p.label === (status.flight?.here && !status.flight.ground ? 'To' : 'From')) || list[0])?.id;
  const pickPlace = () => { const f = airportFinder((a) => { PORTS.picked = [a[0], ...PORTS.picked.filter((x) => x !== a[0])].slice(0, 2); try { localStorage.airport = JSON.stringify(PORTS.picked); } catch {} chosen = a[0]; runway = null; closeSheet(); paint(); }); openSheet('route', 'Which airport?', f.parts); };
  async function ask(a) {
    const ids = [a[0], ...near(a[4], a[5], 6).map(([, x]) => x[0])].filter((id) => /^[A-Z][A-Z0-9]{3}$/.test(id)), key = ids.join();
    if (waiting || (key === asked && Date.now() - askedAt < (trouble ? 20000 : 60000))) return;
    waiting = true; if (key !== asked) { answer = {}; trouble = ''; } asked = key; askedAt = Date.now();
    const r = await api.flight('weather', ids).catch(() => ({ error: 'The weather service could not be reached.' }));
    waiting = false; trouble = r.error || r.problem || ''; if (r.reports) answer = r.reports; paint();
  }
  function draw(a, list, way, w) {
    const g = fit(canvas), ratio = devicePixelRatio, W = canvas.width / ratio, H = canvas.height / ratio; g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, W, H);
    const fg = skinOf(config).fg || '#ffffff', active = themeColor(config, 'active'), k = Math.cos((a[4] * Math.PI) / 180), R = Math.min(W, H) / 2 - W * 0.055, font = getComputedStyle(el).fontFamily;
    g.translate(W / 2, H / 2); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let d = 0; d < 360; d += 10) { g.save(); g.rotate((d * Math.PI) / 180); g.globalAlpha = d % 30 ? 0.25 : 0.55; g.strokeStyle = fg; g.lineWidth = W * 0.003; g.beginPath(); g.moveTo(0, -R); g.lineTo(0, -R + W * (d % 30 ? 0.013 : 0.025)); g.stroke(); if (!(d % 90)) { g.globalAlpha = 0.9; g.fillStyle = fg; g.font = `600 ${W * 0.042}px ${font}`; g.translate(0, -R - W * 0.028); g.rotate((-d * Math.PI) / 180); g.fillText('NESW'[d / 90], 0, 0); } g.restore(); }
    const strips = (a[8] || []).filter((s) => list.some((e) => e.name === s[0])).map((s) => [s[3] * k, -s[2], s[5] * k, -s[4], s[0], s[1]]);
    if (!strips.length) return;
    const xs = strips.flatMap((s) => [s[0], s[2]]), ys = strips.flatMap((s) => [s[1], s[3]]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const far = Math.max(...strips.flatMap((s) => [Math.hypot(s[0] - cx, s[1] - cy), Math.hypot(s[2] - cx, s[3] - cy)])), z = (R - W * 0.165) / far;
    for (const s of [...strips].sort((p, q) => [p[4], p[5]].includes(way?.name) - [q[4], q[5]].includes(way?.name))) {
      const [x1, y1, x2, y2] = [(s[0] - cx) * z, (s[1] - cy) * z, (s[2] - cx) * z, (s[3] - cy) * z], turn = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1), on = way && [s[4], s[5]].includes(way.name), thick = W * 0.02;
      g.save(); g.translate(x1, y1); g.rotate(turn);
      g.globalAlpha = on ? 1 : 0.5; g.fillStyle = on ? active : fg; g.fillRect(0, -thick / 2, len, thick);
      g.strokeStyle = themeColor(config, 'bg'); g.globalAlpha = 0.8; g.lineWidth = W * 0.003; g.setLineDash([W * 0.018, W * 0.014]); g.beginPath(); g.moveTo(thick, 0); g.lineTo(len - thick, 0); g.stroke(); g.setLineDash([]);
      if (on) { // the way you would roll
        const back_ = s[5] === way.name; g.save(); if (back_) { g.translate(len, 0); g.rotate(Math.PI); } g.globalAlpha = 1; g.strokeStyle = active; g.lineWidth = W * 0.009; g.lineCap = g.lineJoin = 'round';
        for (let i = 0; i < 3; i++) { const x = -W * (0.095 + i * 0.026); g.globalAlpha = 1 - i * 0.28; g.beginPath(); g.moveTo(x - W * 0.012, -W * 0.017); g.lineTo(x, 0); g.lineTo(x - W * 0.012, W * 0.017); g.stroke(); } g.restore();
      }
      for (const [text, x] of [[s[4], -W * 0.045], [s[5], len + W * 0.045]]) { const flip = Math.abs(turn) > Math.PI / 2; g.save(); g.translate(x, 0); if (flip) g.rotate(Math.PI); g.globalAlpha = 1; g.fillStyle = on && text === way.name ? active : fg; g.font = `${on && text === way.name ? 700 : 600} ${W * (on && text === way.name ? 0.043 : 0.034)}px ${font}`; g.fillText(text, 0, 0); g.restore(); }
      g.restore();
    }
  }
  // Streaks that drift with the wind. The browser moves them, so they cost next to nothing.
  function streaks(w) {
    wind.hidden = !w || w.from === null || w.speed < 1; if (wind.hidden) return;
    const T = 240, c = document.createElement('canvas'); c.width = c.height = T; const g = c.getContext('2d'); g.strokeStyle = skinOf(config).fg || '#ffffff'; g.lineCap = 'round';
    const n = Math.min(16, 5 + Math.round(w.speed / 2.5)); for (let i = 0; i < n; i++) { const x = ((i * 0.7549) % 1) * (T - 6) + 3, y = ((i * 0.5698 + 0.2) % 1) * T, l = 26 + Math.min(70, w.speed * 2) * (0.6 + ((i * 37) % 10) / 16); g.globalAlpha = 0.16 + ((i * 13) % 5) * 0.05; g.lineWidth = 2; for (const o of [0, -T]) { g.beginPath(); g.moveTo(x, y + o); g.lineTo(x, y + o + l); g.stroke(); } }
    wind.style.transform = `rotate(${w.from}deg)`; blow.style.backgroundImage = `url(${c.toDataURL()})`;
    const s = Math.max(0.9, 26 / (w.speed + 2)); blow.style.animation = motion() === 'off' ? 'none' : `breeze ${s}s steps(${Math.round(s * 24)}) infinite`;
  }
  const fact = (label, value, more) => h('div', {}, h('small', {}, label), h('b', {}, value), more ? h('span', {}, more) : null);
  function paint() {
    if (!World.data) { World.load().then(paint); return; }
    const list = places(), id = chosen && World.byId.has(chosen) ? chosen : usual(list), a = id && World.byId.get(id);
    const key = JSON.stringify([list, id, answer, trouble, waiting, runway, config.look.skin, config.theme, motion(), canvas.clientWidth, Math.floor(Date.now() / 60000)]);
    if (a && el.isConnected) ask(a);
    if (key === drawn) return; drawn = key;
    chips.replaceChildren(...list.map((p) => h('button', { class: `chip${p.id === id ? ' on' : ''}`, onclick: () => { chosen = p.id; runway = null; paint(); } }, p.label ? h('small', {}, p.label) : null, p.id)), h('button', { class: 'chip other', onclick: pickPlace }, list.length ? 'Other' : 'Pick an airport'));
    el.classList.toggle('empty', !a);
    if (!a) { put(name, page.name); put(about, 'The weather and the best runway, anywhere'); return; }
    put(name, a[0]); put(about, [a[2], a[3]].filter(Boolean).join(', '));
    // Small airports have no report of their own, so the closest one speaks for them.
    const nearby = near(a[4], a[5], 6), from = answer[a[0]] ? a[0] : nearby.find(([, x]) => answer[x[0]])?.[1][0], m = from ? Metar.read(answer[from]) : null, w = m?.wind;
    const ends = Metar.ends(a), top = m && w ? Metar.best(ends, w) : null, way = ends.find((e) => e.name === runway) || top, how = way && Metar.against(w, way.heading);
    const cat = m?.category && SKY_RULES[m.category]; flag.hidden = !cat; if (cat) { flag.style.setProperty('--cat', cat[1]); flag.replaceChildren(h('b', {}, m.category), h('span', {}, cat[0])); }
    windText.hidden = !m; arrow.hidden = !w || w.from === null || !w.speed; if (w?.from !== null && w) arrow.style.transform = `rotate(${w.from + 180}deg)`;
    put(windText.lastChild, !w ? 'No wind reported' : !w.speed ? 'Calm' : `${w.from === null ? 'Changing direction' : `From ${String(w.from || 360).padStart(3, '0')}°`}, ${w.speed}\u00a0kt${w.gust ? `, gusts\u00a0${w.gust}` : ''}`);
    card.classList.toggle('mine', !!runway && runway !== top?.name);
    put(title, !m ? (waiting ? 'Getting the weather' : trouble ? 'No weather' : 'No report') : !ends.length ? 'Runways' : !top ? 'Best runway' : way.name !== top.name ? `Best is ${top.name}` : 'Best runway'); put(big, way?.name || '–');
    const bits = !how ? '' : [how.head >= 0 ? `Headwind ${how.head}\u00a0kt` : `Tailwind ${-how.head}\u00a0kt`, how.cross ? `crosswind ${how.cross}\u00a0kt from the ${how.side}` : 'no crosswind'].join(', ');
    put(why, !m ? (waiting ? 'One moment' : trouble || 'No airport close by has a report right now.') : !ends.length ? 'The deck does not know the runways here.' : !w ? 'No wind reported, so any runway may be in use.' : top.free && way.name === top.name ? 'Hardly any wind, so this is simply the longest. Both ways work.' : bits || 'The wind keeps changing direction.');
    put(side, way ? feetLong(Math.round(way.feet / 100) * 100) + ' long' : ''); card.dataset.tail = how && how.head < -5 ? 'yes' : '';
    others.replaceChildren(...(m && ends.length > 1 ? ends.slice().sort((p, q) => parseInt(p.name, 10) - parseInt(q.name, 10) || p.name.localeCompare(q.name)).map((e) => { const x = Metar.against(w, e.heading); return h('button', { class: `${e.name === way?.name ? 'on' : ''}${e.name === top?.name ? ' top' : ''}`, onclick: () => { runway = e.name === top?.name ? null : e.name; paint(); } }, h('b', {}, e.name), h('small', {}, x ? (x.head >= 0 ? `${x.head} head` : `${-x.head} tail`) : ''), h('small', {}, x ? `${x.cross} cross` : '')); }) : []));
    const cloud = m?.clouds.length ? m.clouds.map((c) => `${Metar.COVER[c.cover]} ${feetLong(c.feet)}${c.storm ? ', storm cloud' : ''}`) : [m?.sky || 'Not reported'], cap = (s) => s[0].toUpperCase() + s.slice(1), fa = (t) => `${Math.round(t * 1.8 + 32)}°F`;
    const vis = (v) => (v >= 3 || Number.isInteger(v) ? String(Math.round(v * 10) / 10) : `${v < 1 ? '' : Math.floor(v)}${['', '¼', '½', '¾'][Math.round((v % 1) * 4)] ?? ''}` || String(Math.round(v * 100) / 100));
    facts.replaceChildren(...(m ? [
      fact('Visibility', m.miles === null ? 'Not reported' : m.metres && !m.more ? `${thousands(m.metres)} m` : `${m.less ? 'Under ' : ''}${vis(m.miles)}${m.more ? '+' : ''} mi`, m.weather.length ? cap(m.weather.join(', ')) : ''),
      fact('Altimeter', m.inches ? m.inches.toFixed(2) : m.hpa ? String(m.hpa) : 'Not reported', m.hpa ? `${m.hpa} hPa` : ''),
      fact('Temperature', m.temp === null ? 'Not reported' : `${m.temp}°C`, m.temp === null ? '' : `${fa(m.temp)}${m.dew === null ? '' : `, dew point ${m.dew}°C`}`),
      fact('Clouds', cloud[0], cloud.slice(1).join(', ')),
    ] : []));
    put(raw, m?.raw || '');
    const age = m ? Math.max(0, Math.round((Date.now() - m.at) / 60000)) : 0, off = from && from !== a[0] ? nearby.find(([, x]) => x[0] === from)?.[0] : 0;
    put(credit, m ? `${off ? `${a[0]} has no report. This one is from ${from}, ${Math.round(off)} miles away. ` : ''}Reported ${age < 2 ? 'just now' : age < 120 ? `${age} minutes ago` : `${Math.round(age / 60)} hours ago`}. Real weather from aviationweather.gov. The tower may use another runway.` : '');
    if (canvas.clientWidth) { draw(a, ends, way, w); streaks(w); } else drawn = '';
  }
  el.airport = { paint, pick: (id) => { chosen = id; runway = null; paint(); } };
  return el;
}
