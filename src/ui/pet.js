// The deck pet: a small bird in flying goggles. It dances to the music, flies when you fly, naps when nobody is around, and likes to be tapped.
const PET = `<g class="b"><path class="tail" d="M-20-22-40-30-36-14Z"/><g class="legs"><path d="M-8-6V0M-8 0h-6M-8 0h5M8-6V0M8 0H3M8 0h6"/></g>
  <g class="body"><ellipse class="skin" cx="0" cy="-32" rx="27" ry="27"/><ellipse class="belly" cx="5" cy="-24" rx="18" ry="17"/>
    <path class="scarf" d="M-21-19C-9-10 12-10 23-19L24-12C12-3-10-3-22-12Z"/><path class="scarf end" d="M-20-16-38-8-34 1-16-9Z"/>
    <path class="wing" d="M-9-34C-26-34-31-18-24-10-13-10-5-20-9-34Z"/>
    <path class="strap" d="M-26-41C-14-52 14-54 26-42"/><g class="eyes"><circle class="glass" cx="3" cy="-40" r="10"/><circle class="glass" cx="21" cy="-40" r="8.5"/><g class="look"><circle class="eye" cx="5" cy="-39" r="4.6"/><circle class="eye" cx="21" cy="-39" r="4.2"/><circle class="shine" cx="6.6" cy="-41" r="1.5"/><circle class="shine" cx="22.4" cy="-41" r="1.4"/></g><path class="lids" d="M-1-39Q4-35 10-39M16-39Q20-36 25-39"/></g>
    <path class="beak" d="M24-33 38-28 24-24Z"/><g class="cans"><path d="M-10-50C-6-66 14-66 18-52"/><rect x="-15" y="-51" width="9" height="15" rx="4"/></g></g></g>`;
const bird = { x: 60, dir: 1, goal: 60, rest: 0, hop: 0, love: 0, look: 0, blink: 0, beat: 0, mood: '', low: 0, bits: [], t: 0 };
let petFrame = 0, petLast = 0, petBins = null;

// How hard the bass hits right now, 0 to 1. Without sound access it keeps a steady beat.
function bass(now) {
  if (!analyser) return Math.max(0, Math.sin(now / 260)) ** 3;
  petBins ||= new Uint8Array(analyser.frequencyBinCount); analyser.getByteFrequencyData(petBins);
  let v = 0; for (let i = 1; i < 7; i++) v += petBins[i] / 6; v /= 255;
  bird.low += (v - bird.low) * 0.03;
  return Math.min(1, Math.max(0, (v - bird.low) * 7));
}
function petMood() {
  const f = status.flight;
  if (bird.love > 0) return 'happy';
  if (f?.here && !f.ground) return 'fly';
  if (status.media?.playing && !saving()) return 'dance';
  return Date.now() - lastTouch > 5 * 60000 || saving() ? 'sleep' : 'idle';
}
const petDoes = () => ({ happy: 'Happy', fly: 'Flying with you', dance: 'Dancing', sleep: 'Asleep', idle: status.discord.channel ? 'Listening in' : 'Hanging out' }[petMood()]);
function petPuff(kind) { if (bird.bits.length < 8) bird.bits.push({ kind, x: bird.x + (Math.random() - 0.5) * 30, y: -62, t: 0, drift: (Math.random() - 0.5) * 16 }); }
function petTap() { bird.love = 2.2; bird.hop = 1; for (let i = 0; i < 3; i++) setTimeout(() => petPuff('heart'), i * 160); if (config.sounds.taps) tone([[1500, 0, 0.09], [2100, 0.09, 0.12], [1800, 0.24, 0.1]], (config.sounds.volume / 100) * 0.2); petRun(); }

function petRun() { if (!petFrame && document.querySelector('.pet')) petFrame = requestAnimationFrame(petStep); }
function petStep(now) {
  petFrame = 0;
  const all = document.querySelectorAll('.pet');
  if (!all.length) return;
  if (now - petLast < (calm() || motion() === 'light' ? 95 : 30)) { petRun(); return; }
  const dt = Math.min(0.12, (now - petLast) / 1000); petLast = now; bird.t += dt;
  if (petMood() !== bird.mood) { bird.mood = petMood(); document.querySelectorAll('.w-pet').forEach(petSays); }
  const mood = bird.mood, still = motion() === 'off', b = bird, wide = Math.max(...[...all].map((s) => s.viewBox.baseVal.width)), edge = 46;
  const beat = mood === 'dance' ? bass(now) : 0; b.beat = Math.max(beat, b.beat - dt * 4.5);
  b.love = Math.max(0, b.love - dt); b.hop = Math.max(0, b.hop - dt * 2.4); b.blink = b.blink > 0 ? b.blink - dt : Math.random() < dt / 3.5 ? 0.14 : 0;
  if (Math.random() < dt / 2.5) b.look = (Math.random() - 0.5) * 5;
  // Now and then it wanders to another spot.
  if (['idle', 'dance'].includes(mood) && (b.rest -= dt) < 0) { b.rest = 3 + Math.random() * 7; b.goal = edge + Math.random() * Math.max(1, wide - edge * 2); }
  if (mood === 'fly') b.goal = wide / 2;
  b.goal = Math.min(Math.max(edge, wide - edge), Math.max(edge, b.goal));
  const gap = b.goal - b.x, walking = mood !== 'sleep' && Math.abs(gap) > 2; if (walking) { b.x += Math.sign(gap) * Math.min(Math.abs(gap), dt * 34); if (Math.abs(gap) > 4) b.dir = Math.sign(gap); }
  const s = Math.sin, step = walking ? Math.abs(s(b.t * 11)) : 0, fly = mood === 'fly';
  const up = fly ? 20 + s(b.t * 1.7) * 5 : step * 4 + b.beat * 13 + s(Math.PI * Math.min(1, b.hop)) * 20, flat = mood === 'sleep' ? 0.9 + s(b.t * 1.5) * 0.02 : 1 - b.beat * 0.05 + s(b.t * 2.2) * 0.012;
  const lean = fly ? Math.max(-18, Math.min(18, (status.flight.vs || 0) / -110)) + s(b.t) * 2 : mood === 'dance' ? s(b.t * 3.6) * 9 : walking ? s(b.t * 11) * 5 : mood === 'sleep' ? 6 : 0;
  const wing = fly ? s(b.t * 9) * 26 + 40 : mood === 'happy' ? s(b.t * 26) * 28 + 30 : b.beat * 44;
  if (mood === 'sleep' && Math.random() < dt / 1.4) petPuff('z'); if (mood === 'dance' && b.beat > 0.75 && Math.random() < dt * 2.2) petPuff('note');
  b.bits = b.bits.filter((p) => (p.t += dt) < 1.8);
  const cans = mood === 'dance' || !!status.discord.channel, shut = mood === 'sleep' || b.blink > 0 || mood === 'happy';
  for (const el of all) {
    if (still) { b.x = el.viewBox.baseVal.width / 2; }
    el.querySelector('.b').setAttribute('transform', `translate(${b.x.toFixed(1)} ${(92 - (still ? 0 : up)).toFixed(1)}) scale(${b.dir} 1) rotate(${(still ? 0 : lean).toFixed(1)} 0 -30) scale(${(2 - flat).toFixed(3)} ${flat.toFixed(3)})`);
    el.querySelector('.wing').setAttribute('transform', `rotate(${wing.toFixed(0)} -9 -33)`); el.querySelector('.scarf.end').setAttribute('transform', `rotate(${(fly ? 22 + s(b.t * 12) * 9 : s(b.t * 2) * 5).toFixed(0)} -19 -14)`);
    el.querySelector('.look').setAttribute('transform', `translate(${b.look.toFixed(1)} ${mood === 'idle' ? (b.look / 4).toFixed(1) : 0})`);
    el.querySelector('.shade').setAttribute('transform', `translate(${b.x.toFixed(1)} 93) scale(${(1 - up / 60).toFixed(2)} 1)`);
    el.classList.toggle('shut', shut); el.classList.toggle('music', cans); el.classList.toggle('up', fly);
    el.querySelector('.bits').innerHTML = b.bits.map((p) => `<text x="${(p.x + p.drift * p.t).toFixed(1)}" y="${(92 + p.y - p.t * 20).toFixed(1)}" font-size="${(9 + p.t * 5).toFixed(1)}" opacity="${Math.min(1, 1.8 - p.t).toFixed(2)}" class="${p.kind}">${{ heart: '♥', z: 'z', note: '♪' }[p.kind]}</text>`).join('');
  }
  if (!still) petRun();
}
const petSvg = () => `<svg class="pet" viewBox="0 0 120 100"><ellipse class="shade" rx="24" ry="3.4"/>${PET}<g class="bits"></g></svg>`;
function petFit(el) { const s = el.querySelector('.pet'), r = s.getBoundingClientRect(); if (r.height) s.setAttribute('viewBox', `0 0 ${Math.max(92, Math.round((r.width / r.height) * 100))} 100`); }
const petSays = (el) => put(el.querySelector('small'), el.dataset.name ? `${el.dataset.name} is ${petDoes().toLowerCase()}` : petDoes());
WIDGETS.pet = {
  build(el, key) { el.innerHTML = `${petSvg()}<small></small>`; el.dataset.name = key.label || ''; },
  paint(el) { petFit(el); petSays(el); petRun(); },
};
