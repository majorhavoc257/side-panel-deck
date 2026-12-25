// Two fingers on a button page: up and down for volume, left and right for the song, holding still to mute.
// Windows keeps three and four fingers for itself, so those are left alone.
(() => {
  if (window.PREVIEW) return;
  const PAGES = ['home', 'media', 'clock', 'sim']; // the other pages have sliders, a map or a cockpit of their own
  const fingers = new Map(); // pointer id -> { x, y, sx, sy, at }
  const hud = h('div', { id: 'hud' }, h('i'), h('b'), h('u')); document.body.append(hud);
  let duo = null, hide = 0, sent = 0, later = 0; // duo: { ids, kind, hold, level }
  function tell(icon, text, level = null) {
    hud.querySelector('i').innerHTML = svg(icon); put(hud.querySelector('b'), text);
    const bar = hud.querySelector('u'); bar.hidden = level === null; if (level !== null) bar.style.setProperty('--v', level / 100);
    hud.classList.add('on'); clearTimeout(hide); hide = setTimeout(() => hud.classList.remove('on'), 900);
  }
  function setVolume(v) {
    clearTimeout(later);
    const wait = 60 - (Date.now() - sent);
    if (wait > 0) { later = setTimeout(() => setVolume(v), wait); return; }
    sent = Date.now(); api.volume(v);
  }
  function begin(kind) { duo.kind = kind; clearTimeout(duo.hold); letGo(); } // the buttons under the fingers no longer count

  stage.addEventListener('pointerdown', (e) => { // after the page's own listener, which has noted the touch by now
    if (e.button) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, at: e.timeStamp });
    if (duo || fingers.size !== 2 || !config.gestures || !PAGES.includes(pageOf(current)?.header)) return;
    const ids = [...fingers.keys()], both = ids.map((id) => touches.get(id));
    if (both.some((t) => !t || t.dead || t.swipe || t.seek || t.mode === 'hold' || t.repeated) || e.timeStamp - fingers.get(ids[0]).at > 300) return;
    both.forEach(stopRepeat); ringEl.classList.remove('on'); // no long press while two fingers are down
    duo = { ids, kind: '', level: status.audio?.level ?? 0 };
    duo.hold = setTimeout(() => {
      begin('mute');
      const off = !status.audio?.muted;
      api.act({ type: 'mute', target: 'output' }); tell(off ? 'volume-x' : 'volume-2', off ? 'Muted' : 'Sound on');
    }, 600);
  });
  stage.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    f.x = e.clientX; f.y = e.clientY;
    if (!duo?.ids.includes(e.pointerId)) return;
    e.stopImmediatePropagation(); // one of these fingers must not drag the page
    const [a, b] = duo.ids.map((id) => fingers.get(id)), dx = [a.x - a.sx, b.x - b.sx], dy = [a.y - a.sy, b.y - b.sy], mean = ([p, q]) => (p + q) / 2, step = innerWidth * 0.03;
    const together = ([p, q]) => Math.sign(p) === Math.sign(q) && Math.min(Math.abs(p), Math.abs(q)) > step;
    if (!duo.kind) {
      if (together(dy) && Math.abs(mean(dy)) > Math.abs(mean(dx))) { begin('volume'); duo.from = mean(dy); } else if (together(dx) && Math.abs(mean(dx)) > Math.abs(mean(dy)) * 1.3) begin('song');
      else if (Math.max(...dx.map(Math.abs), ...dy.map(Math.abs)) > innerWidth * 0.05) clearTimeout(duo.hold); // not holding still
    }
    if (duo.kind === 'volume') {
      const v = Math.round(Math.min(100, Math.max(0, duo.level - ((mean(dy) - duo.from) / (innerHeight * 0.5)) * 100)));
      if (v !== duo.now) { duo.now = v; setVolume(v); }
      tell(v ? 'volume-2' : 'volume-x', `${v}`, v);
    }
    if (duo.kind === 'song') { duo.dx = mean(dx); if (Math.abs(duo.dx) > innerWidth * 0.12) tell(duo.dx < 0 ? 'skip-forward' : 'skip-back', duo.dx < 0 ? 'Next song' : 'Previous song'); else hud.classList.remove('on'); }
  }, true);
  for (const type of ['pointerup', 'pointercancel']) stage.addEventListener(type, (e) => {
    fingers.delete(e.pointerId);
    if (!duo?.ids.includes(e.pointerId)) return;
    clearTimeout(duo.hold);
    if (duo.kind === 'song' && type === 'pointerup' && Math.abs(duo.dx) > innerWidth * 0.12) api.act({ type: 'media', key: duo.dx < 0 ? 'MediaNext' : 'MediaPrev' });
    duo = null; // without a gesture the two touches stay ordinary taps
  }, true);
})();
