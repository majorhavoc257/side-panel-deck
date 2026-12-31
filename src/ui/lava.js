// The lava lamp: warm wax that rises, cools and sinks. A finger pushes it around, and a tap splits a blob in two.

// The wax itself, without any drawing. The lamp is 1 wide and `tall` high, with 0 at the bottom.
class Wax {
  constructor(tall, random = Math.random) {
    this.tall = tall; this.random = random; this.blobs = [];
    for (let i = 0; i < 11; i++) this.blobs.push({ x: 0.2 + random() * 0.6, y: 0.1 + (i / 11) * tall * 0.85, r: 0.065 + random() * 0.085, vx: 0, vy: 0, heat: 0.3 + random() * 0.4, age: random() * 9 });
  }
  step(dt) {
    const { blobs, tall } = this;
    for (const b of blobs) {
      const up = b.y / tall, ends = up < 0.13 || up > 0.87, room = ends ? (up < 0.5 ? 1 : 0) : b.heat > 0.5 ? 0.85 : 0.15; // on the way it keeps going, so nothing gets stuck halfway
      b.heat += (room - b.heat) * dt * (ends ? 0.13 : 0.1) * (0.12 / b.r); b.age += dt;
      b.vy += ((b.heat - 0.5) * 0.36) * dt; b.vx += Math.sin(b.age * 0.37 + b.r * 90) * 0.012 * dt;
      for (const o of blobs) {
        if (o === b) continue;
        const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy) || 1e-3, gap = (b.r + o.r) * 0.8;
        if (d < gap) { const k = ((gap - d) / gap) * 0.55 * dt * (o.r / b.r); b.vx += (dx / d) * k; b.vy += (dy / d) * k; }
      }
      const drag = Math.exp(-dt * 1.15); b.vx *= drag; b.vy *= drag;
      const fast = Math.hypot(b.vx, b.vy); if (fast > 2.4) { b.vx *= 2.4 / fast; b.vy *= 2.4 / fast; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      const side = b.r * 0.72; if (b.x < side) { b.x = side; b.vx = Math.abs(b.vx) * 0.4; } if (b.x > 1 - side) { b.x = 1 - side; b.vx = -Math.abs(b.vx) * 0.4; }
      if (b.y < b.r * 0.3) { b.y = b.r * 0.3; b.vy = Math.abs(b.vy) * 0.2; } if (b.y > tall - b.r * 0.3) { b.y = tall - b.r * 0.3; b.vy = -Math.abs(b.vy) * 0.2; }
    }
    // Small ones that have rested against each other for a while become one again.
    for (let i = 0; i < blobs.length; i++) for (let j = blobs.length - 1; j > i; j--) {
      const a = blobs[i], b = blobs[j], size = Math.hypot(a.r, b.r);
      if (size > (blobs.length > 12 ? 0.19 : 0.13) || a.age < 6 || b.age < 6 || Math.hypot(a.x - b.x, a.y - b.y) > (a.r + b.r) * 0.85) continue;
      const m = a.r * a.r, n = b.r * b.r; for (const k of ['x', 'y', 'vx', 'vy', 'heat']) a[k] = (a[k] * m + b[k] * n) / (m + n);
      a.r = size; blobs.splice(j, 1);
    }
  }
  // A finger moving through the lamp takes the wax along.
  push(x, y, vx, vy) { for (const b of this.blobs) { const d = Math.hypot(b.x - x, b.y - y), k = Math.max(0, 1 - d / (b.r + 0.13)); if (k) { b.vx += (vx - b.vx) * k * 0.4; b.vy += (vy - b.vy) * k * 0.4; b.heat = Math.min(1, b.heat + k * 0.01); } } }
  // A poke pushes everything away, and splits the blob under the finger.
  poke(x, y) {
    const hit = this.blobs.filter((b) => Math.hypot(b.x - x, b.y - y) < b.r).sort((a, b) => b.r - a.r)[0];
    for (const b of this.blobs) { const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy) || 1e-3, k = Math.max(0, 1 - d / 0.42) * 0.75; if (b !== hit) { b.vx += (dx / d) * k; b.vy += (dy / d) * k; } }
    if (!hit) return false;
    if (hit.r < 0.07 || this.blobs.length >= Wax.MOST) { const a = this.random() * 6.3; hit.vx += Math.cos(a) * 0.7; hit.vy += Math.sin(a) * 0.7; return false; }
    const a = this.random() * Math.PI, r = hit.r * Math.SQRT1_2, c = Math.cos(a), s = Math.sin(a), twin = { ...hit, r, x: hit.x + c * r * 0.6, y: hit.y + s * r * 0.6, vx: hit.vx + c * 0.6, vy: hit.vy + s * 0.6, age: 0 };
    Object.assign(hit, { r, x: hit.x - c * r * 0.6, y: hit.y - s * r * 0.6, vx: hit.vx - c * 0.6, vy: hit.vy - s * 0.6, age: 0 }); this.blobs.push(twin);
    return true;
  }
}
Wax.MOST = 22;

// Wax, the glow on its edges, and the liquid at the bottom and the top.
const LAVA_COLORS = { deck: ['Match the deck'], ember: ['Red and orange', '#ff3d12', '#ffb52e', '#5c0a12', '#14040a'], violet: ['Violet and pink', '#ff3fa8', '#ffb0e4', '#38107a', '#0b0422'], ocean: ['Blue and mint', '#17d3c4', '#c4fff0', '#08347f', '#030a22'], lime: ['Green and yellow', '#8fe31a', '#f6ff9a', '#0b4a3c', '#02140f'], gold: ['Gold on blue', '#ffb21e', '#fff0b0', '#123a9c', '#050b2c'] };
function lavaColors(id) {
  if (LAVA_COLORS[id]?.[1]) return LAVA_COLORS[id].slice(1);
  const art = getComputedStyle(document.documentElement).getPropertyValue('--art').trim(), own = config.look.skin === 'glass' && /^(#|rgb)/.test(art) ? hexColor(art) : themeColor(config, 'active'), mix = (a, b, t) => hexColor(mixColor(a, b, t));
  const main = lightness(own) > 0.65 || lightness(own) < 0.02 ? themeColor(config, 'light') : own, bg = themeColor(config, 'bg');
  return [main, mix(main, '#ffffff', 0.62), mix('#04060c', mix(main, bg, 0.45), 0.42), '#03050a'];
}
const hexColor = (c) => { if (c[0] === '#') return c.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : c.slice(0, 7); const n = c.match(/[\d.]+/g).slice(0, 3); return `#${n.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`; };

class LavaLamp {
  constructor(canvas) {
    this.canvas = canvas; this.alive = true; this.last = 0; this.colors = null;
    const gl = this.gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) { this.broken = true; return; }
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.alive = false; });
    const make = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.warn('lava:', gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, make(gl.VERTEX_SHADER, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }')); gl.attachShader(p, make(gl.FRAGMENT_SHADER, LavaLamp.PICTURE)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { this.broken = true; return; }
    gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);  const spot = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(spot); gl.vertexAttribPointer(spot, 2, gl.FLOAT, false, 0, 0);
    this.at = (n) => gl.getUniformLocation(p, n); this.size();
    this.frame = this.frame.bind(this); requestAnimationFrame(this.frame);
  }
  size() {
    const w = Math.max(2, Math.round(this.canvas.clientWidth * 0.6)), hgt = Math.max(2, Math.round(this.canvas.clientHeight * 0.6));
    if (this.canvas.width === w && this.canvas.height === hgt && this.wax) return;
    this.canvas.width = w; this.canvas.height = hgt; this.gl.viewport(0, 0, w, hgt); this.tall = hgt / w; this.wax ||= new Wax(this.tall); this.wax.tall = this.tall;
  }
  frame(now) {
    if (!this.alive || !this.canvas.isConnected) { this.stop(); return; }
    requestAnimationFrame(this.frame);
    if (now - this.last < (calm() ? 48 : 30)) return; // leaves the graphics card to the sim
    const dt = Math.min(0.06, (now - this.last) / 1000 || 0.03); this.last = now; this.size();
    if (motion() !== 'off') this.wax.step(dt);
    this.draw(now / 1000);
  }
  draw(t) {
    const { gl, at, wax } = this, b = new Float32Array(Wax.MOST * 3); wax.blobs.forEach((o, i) => b.set([o.x, o.y, o.r], i * 3));
    const id = config.saver.lava, key = [id, config.look.skin, JSON.stringify(config.theme), document.documentElement.style.getPropertyValue('--art')].join();
    if (this.key !== key) { this.key = key; this.colors = lavaColors(id).map((c) => [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2)); }
    gl.uniform3fv(at('blobs'), b); gl.uniform1i(at('count'), wax.blobs.length); gl.uniform2f(at('size'), this.canvas.width, this.tall); gl.uniform1f(at('t'), t % 1000);
    ['wax', 'edge', 'low', 'high'].forEach((n, i) => gl.uniform3fv(at(n), this.colors[i])); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  spot(x, y) { const r = this.canvas.getBoundingClientRect(); return [(x - r.left) / r.width, (1 - (y - r.top) / r.height) * this.tall]; }
  poke(x, y) { if (this.wax) this.wax.poke(...this.spot(x, y)); }
  stir(x0, y0, x1, y1, ms = 16) { if (!this.wax) return; const [a, b] = this.spot(x0, y0), [c, d] = this.spot(x1, y1), s = 1000 / Math.max(6, ms); this.wax.push(c, d, Math.max(-2, Math.min(2, (c - a) * s)), Math.max(-2, Math.min(2, (d - b) * s))); }
  stop() { if (!this.alive && this.gone) return; this.alive = false; this.gone = true; this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
}
LavaLamp.PICTURE = `precision highp float;
uniform vec3 blobs[${Wax.MOST}]; uniform int count; uniform vec2 size; uniform float t; uniform vec3 wax, edge, low, high;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 p = gl_FragCoord.xy / size.x; float up = p.y / size.y, f = 0.; vec2 g = vec2(0.);
  p.x += .006 * sin(p.y * 9. + t * .5);
  for (int i = 0; i < ${Wax.MOST}; i++) { if (i >= count) break; vec3 b = blobs[i]; vec2 d = p - b.xy; float q = dot(d, d) + 1e-5, k = b.z * b.z / q; k *= k; f += k; g -= 4. * k * d / q; }
  // Wax that never quite leaves the bottom, and a little that gathers at the top.
  float pool = exp(-(p.y - .035 - .012 * sin(p.x * 7. + t * .3)) * 26.), roof = exp(-(size.y - p.y - .012 - .008 * sin(p.x * 6. - t * .25)) * 34.);
  f += pool + roof; g.y += -26. * pool + 34. * roof;
  float glow = exp(-up * 2.6);
  vec3 c = mix(low, high, smoothstep(0., 1., up * 1.05)); c += low * glow * 1.5 + wax * glow * .16;
  c += wax * .24 * smoothstep(.12, 1., f) * (1. - smoothstep(1., 1.05, f)); // light through the liquid around the wax
  float inside = smoothstep(.97, 1.06, f);
  float h = clamp(1. - 1. / max(f, 1.), 0., 1.), depth = sqrt(h); vec3 n = normalize(vec3(-g / (length(g) + 1e-4) * (1. - depth), .28 + depth));
  float under = clamp(.5 - n.y * .75, 0., 1.), rim = pow(1. - n.z, 2.);
  vec3 w = wax * (.34 + .5 * depth) + edge * under * (.18 + .75 * glow) + wax * glow * .5 + edge * rim * .22;
  w += vec3(1.) * pow(max(dot(n, normalize(vec3(-.45, .55, .72))), 0.), 42.) * .3;
  c = mix(c, w, inside);
  float x = p.x * 2. - 1.; c *= 1. - .42 * pow(abs(x), 3.5); c += vec3(1.) * .022 * smoothstep(.05, 0., abs(p.x - .075)) * smoothstep(0., .3, up) * smoothstep(1., .7, up);
  gl_FragColor = vec4(pow(c / (1. + .28 * c), vec3(.4545)) + (hash(gl_FragCoord.xy) - .5) / 160., 1.);
}`;

/* ---- The page ---- */

function buildLava(page) {
  const el = h('section', { class: 'page lava-page' }), canvas = h('canvas'); el.dataset.id = page.id;
  const back = h('button', { class: 'back', 'aria-label': 'Back' }); back.innerHTML = svg('chevron-left'); back.hidden = !page.hidden;
  const dots = Object.entries(LAVA_COLORS).map(([id, [name]]) => h('button', { 'data-is': id, 'aria-label': name, onclick: () => api.lava(id) }, h('i')));
  const bar = h('div', { class: 'lavabar' }, back, h('div', { class: 'dots' }, ...dots)), hint = h('p', { class: 'lavahint' }, 'Tap a blob to split it, or drag to stir');
  el.append(canvas, bar, hint); el.insertAdjacentHTML('beforeend', editButton());
  let lamp = null; const held = new Map();
  canvas.addEventListener('pointerdown', (e) => { e.stopPropagation(); canvas.setPointerCapture(e.pointerId); held.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp]); lamp?.poke(e.clientX, e.clientY); hint.classList.add('gone'); });
  canvas.addEventListener('pointermove', (e) => { e.stopPropagation(); const o = held.get(e.pointerId); if (!o) return; lamp?.stir(o[0], o[1], e.clientX, e.clientY, e.timeStamp - o[2]); held.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp]); });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { e.stopPropagation(); held.delete(e.pointerId); });
  function paint() {
    if (el.isConnected && !lamp && canvas.clientWidth) { lamp = new LavaLamp(canvas); if (lamp.broken) put(hint, 'The lava lamp needs 3D graphics, and this PC has them turned off.'); }
    for (const b of dots) { const id = b.dataset.is, c = lavaColors(id); b.classList.toggle('on', id === config.saver.lava); b.firstChild.style.background = `linear-gradient(${c[1]}, ${c[0]} 45%, ${c[2]})`; }
  }
  el.lava = { paint, lamp: () => lamp };
  return el;
}
if (typeof module !== 'undefined') module.exports = { Wax };
