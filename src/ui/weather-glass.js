// The Weather screensaver: the sky outside, seen through a pane of glass. Drawn with WebGL.
// The sky, the falling rain and the text sit behind the glass. Drops land on it, join up, run down and wipe a clear path.
const WeatherGlass = (() => {
  // How each kind of weather looks. All values run from 0 to 1, except wind, which adds to the real one, and fall, the speed of snow or hail.
  const CLEAR = { cloud: 0.12, dark: 0, rain: 0, drops: 0, snow: 0, fall: 1, fog: 0, mist: 0, bolt: 0, wind: 0, frost: 0 };
  const LOOKS = {
    sunny: {}, 'clear-night': { cloud: 0.06 }, partlycloudy: { cloud: 0.46 }, cloudy: { cloud: 0.86, dark: 0.22 }, fog: { cloud: 0.7, dark: 0.12, fog: 1, mist: 0.55, drops: 0.05 },
    rainy: { cloud: 0.95, dark: 0.45, rain: 0.5, drops: 0.55, fog: 0.18, mist: 0.9 }, pouring: { cloud: 1, dark: 0.68, rain: 1, drops: 1, fog: 0.3, mist: 0.95, wind: 0.25 },
    lightning: { cloud: 0.95, dark: 0.82, bolt: 1, wind: 0.2 }, 'lightning-rainy': { cloud: 1, dark: 0.85, rain: 0.9, drops: 0.9, fog: 0.15, mist: 0.85, bolt: 1, wind: 0.35 },
    snowy: { cloud: 0.9, dark: 0.12, snow: 1, drops: 0.04, fog: 0.25, frost: 1 }, 'snowy-rainy': { cloud: 0.95, dark: 0.35, rain: 0.4, snow: 0.55, fall: 2.2, drops: 0.4, fog: 0.2, mist: 0.5, frost: 0.4 },
    hail: { cloud: 1, dark: 0.6, rain: 0.35, snow: 0.6, fall: 9, drops: 0.35, mist: 0.4 }, windy: { cloud: 0.5, wind: 0.8 }, exceptional: { cloud: 1, dark: 0.75, rain: 0.6, drops: 0.6, mist: 0.5, bolt: 0.6, wind: 0.8 },
  };
  LOOKS['windy-variant'] = { ...LOOKS.windy, cloud: 0.85, dark: 0.2 };
  const lookOf = (sky) => ({ ...CLEAR, ...(LOOKS[sky] || LOOKS.cloudy) });
  // Wind as a share of a gale, whatever unit Home Assistant uses.
  const windShare = (speed, unit = '') => Math.min(1, ((speed || 0) * ({ 'km/h': 0.278, 'm/s': 1, kn: 0.514, 'ft/s': 0.305 }[unit] || 0.447)) / 18);

  const HEAD = `#version 300 es
precision highp float; precision highp int;
float hash(vec2 p) { uvec2 q = uvec2(ivec2(floor(p)) + 40000); q = q * 1664525u + 1013904223u; q.x += q.y * 1664525u; q.y += q.x * 1664525u; q ^= q >> 16u; q.x += q.y * 1664525u; return float(q.x ^ (q.x >> 16u)) / 4294967295.; }
float noise(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < OCTAVES; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; } return v; }
`;
  const FULL = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0, 1); }`;

  const SKY = `${HEAD}
uniform vec2 res; uniform float t, day, cloud, dark, fog, snow, drift, flash; uniform vec3 c1, c2, c3, bolt; uniform vec2 sun; uniform vec4 moonAt; uniform float gap; uniform vec3 blast; out vec4 o;
float ridge(float x, float s) { return noise(vec2(x * 2.2 + s, s)) * .06 + noise(vec2(x * 6. + s, s)) * .02 + noise(vec2(x * 19. + s, s)) * .005; }
#ifdef FINE
// A line of treetops on each hill, and woods and fields below it
float crowns(float x, float seed) { float c = floor(x), v = 0.; for (float j = -1.; j < 2.; j++) { vec2 id = vec2(c + j, seed); float h = .35 + .65 * hash(id), d = abs(x - c - j - .5 - .7 * (hash(id + 4.) - .5)); v = max(v, h * (hash(id + 8.) > .4 ? max(0., 1. - d * 2.1) : sqrt(max(0., 1. - d * d * 2.6)) * .72)); } return v; }
float trees(float x, float i) { float k = 130. - i * 34., w = smoothstep(.40, .60, noise(vec2(x * 7., i + 3.)) * .7 + noise(vec2(x * 31., i + 9.)) * .3); return w * (.0040 + .0026 * i) * max(crowns(x * k, i), crowns(x * k * 1.63 + 7., i + 20.) * .8); }
float ground(vec2 q, float i) { float d = fbm(vec2(q.x * 26., q.y * 190.) * (1. - i * .18) + i * 9.), w = smoothstep(.40, .60, fbm(vec2(q.x * 5., q.y * 26.) + i * 17.)); return mix(1.14, .70, w) * (.66 + .68 * d) * (.94 + .12 * noise(vec2(q.x * 420., q.y * 900.))); }
#else
float trees(float x, float i) { return 0.; }
float ground(vec2 q, float i) { return 1.; }
#endif
void main() {
  vec2 uv = gl_FragCoord.xy / res; float asp = res.x / res.y; vec2 p = vec2(uv.x * asp, uv.y);
  vec3 col = uv.y > .5 ? mix(c2, c1, (uv.y - .5) * 2.) : mix(c3, c2, uv.y * 2.);
  vec3 grayTop = mix(vec3(.075, .09, .135), vec3(.31, .39, .48), day), grayLow = mix(vec3(.21, .20, .23), vec3(.55, .61, .67), day);
  vec3 gray = mix(grayLow, grayTop, smoothstep(.05, .95, uv.y)) * (1. - dark * .62);
  col = mix(col, gray, smoothstep(.45, .95, cloud));
  float open = 1. - smoothstep(.5, .95, cloud);
  // Stars, sun and moon
#ifdef FINE
  // Pinpricks of a pixel or two, with a few bright ones, and the haze of the Milky Way
  float far_ = (1. - day) * open * smoothstep(.1, .4, uv.y), band = exp(-pow((uv.y - .62 - (p.x - asp * .5) * .34) * 4.2, 2.)), milk = band * smoothstep(.34, .78, fbm(p * 3.4 + 40.));
  col += far_ * milk * vec3(.085, .092, .130);
  for (int l = 0; l < 2; l++) { float cell = res.y / (l == 0 ? 190. : 64.); vec2 g = gl_FragCoord.xy / cell + float(l) * 71.; float s = hash(g), b = hash(g + 9.); vec2 at = (vec2(hash(g + 2.), hash(g + 5.)) - .5) * .7; float r = length(fract(g) - .5 - at) * cell * 1440. / res.y;
    float glow = l == 0 ? exp(-r * r * 1.1) * (.45 + .9 * b * b) : exp(-r * r * .6) * 2. + .22 * exp(-r * .55);
    col += far_ * step(l == 0 ? .90 - .10 * band : .955, s) * glow * (.72 + .28 * sin(t * (1. + 2. * hash(g + 4.)) + s * 900.)) * mix(vec3(1., .86, .72), vec3(.74, .84, 1.), hash(g + 13.)); }
#else
  vec2 g = uv * res / (res.x / 90.); float s = hash(g); vec2 f = fract(g) - .5;
  col += (1. - day) * open * step(.972, s) * smoothstep(.42, .0, length(f)) * (.35 + .65 * hash(g + 9.)) * (.7 + .3 * sin(t * (1. + 2. * hash(g + 4.)) + s * 900.)) * smoothstep(.12, .4, uv.y) * 1.3;
#endif
  vec2 sp = vec2(sun.x * asp, sun.y), dv = p - sp; float d = length(dv);
  vec3 warm = mix(vec3(1., .62, .34), vec3(1., .93, .78), smoothstep(.45, .8, sun.y));
  float rays = .75 + .25 * noise(vec2(atan(dv.y, dv.x) * 5., t * .12));
  col += day * open * warm * (smoothstep(.026, .017, d) * 1.7 + .5 * exp(-d * 9.) * rays + .28 * exp(-d * 3.));
  dv = p - vec2(moonAt.x * asp, moonAt.y); d = length(dv); float up = moonAt.w, full = (1. - cos(moonAt.z)) * .5; vec2 b = dv / .0248; float bz = sqrt(max(0., 1. - dot(b, b)));
  float shine = smoothstep(-.06, .16, dot(vec3(b.x * .94 + b.y * .34, b.y * .94 - b.x * .34, bz), vec3(sin(moonAt.z), 0., -cos(moonAt.z)))) * .97 + .03;
  float moon = up * smoothstep(.0255, .0240, d), sea = .56 + .42 * smoothstep(.3, .62, fbm(dv * 62. + 3.));
  col = mix(col, vec3(.93, .95, 1.) * sea * shine, (1. - day) * open * moon); col += up * full * (1. - day) * open * vec3(.50, .62, .95) * (.20 * exp(-d * 16.) + .08 * exp(-d * 4.));
  // A shooting star now and then
  for (int i = 0; i < 3; i++) { // in a shower they all come from one point, high on the right
    if (i > 0 && gap > 12.) break; float g1 = gap * (1. + float(i) * .37), tt = t + float(i) * 5.3, n = floor(tt / g1), k = fract(tt / g1) * g1 / (.7 + .5 * hash(vec2(n, 8 + i))); if (k > 1.) continue;
    vec2 a = vec2(asp * (.05 + .9 * hash(vec2(n, 3 + i * 20))), .40 + .55 * hash(vec2(n, 5 + i * 20))), dir = normalize(a - vec2(asp * 1.05, 1.12)), rel = p - a - dir * k * .34; float al = dot(rel, dir), big = .6 + .7 * hash(vec2(n, 7 + i));
    col += (1. - day) * open * sin(k * 3.14) * big * mix(vec3(.75, .88, 1.), vec3(.8, 1., .85), step(.7, hash(vec2(n, 9)))) * 1.4 * smoothstep(.0021 * big, 0., length(rel - dir * clamp(al, -.17, 0.))) * smoothstep(-.17, 0., al);
  }
  // Clouds: two layers, lit from the sun's side
  vec3 lit = mix(vec3(.20, .23, .32), mix(vec3(1.), warm, .35 * (1. - smoothstep(.45, .8, sun.y))), day), shade = mix(vec3(.05, .06, .10), vec3(.47, .54, .64), day);
  lit *= 1. - dark * .62; shade *= 1. - dark * .72; vec2 to = (sp - p) / (length(sp - p) + .25) * .055;
  for (int i = 0; i < 2; i++) {
    float z = i == 0 ? 2.1 : 3.6; vec2 q = vec2(p.x * z * .8 + drift * (i == 0 ? .5 : 1.) + float(i) * 13., p.y * z * 1.7 - t * .004);
    q += .5 * vec2(noise(q * 1.3 + 5.), noise(q * 1.3 + 11.)); float n1 = fbm(q), n2 = fbm(q + to * z); PUFFS float th = mix(.74, .16, cloud);
    float body = smoothstep(th, th + EDGE, n1) * smoothstep(-.1, .35, uv.y) * mix(.75, 1., cloud);
    vec3 c = mix(shade, lit, clamp(.55 + (n1 - n2) * 3.2 - (n1 - th) * .7 * cloud + .2 * (1. - cloud), 0., 1.));
    c += flash * vec3(.62, .70, 1.) * exp(-3.5 * distance(p, vec2(bolt.x * asp, .72))) * (.4 + n1) * 1.5;
    col = mix(col, c, body * (i == 0 ? .85 : .9));
  }
  col += flash * vec3(.10, .12, .18) + min(blast, vec3(1.6)) * (.012 + .030 * smoothstep(.9, .2, uv.y)) * (.5 + .7 * cloud);
  // Lightning
  float bx = bolt.x * asp, by = uv.y, wob = (noise(vec2(by * 9., bolt.y)) - .5) * .16 + (noise(vec2(by * 34., bolt.y)) - .5) * .045 + (noise(vec2(by * 110., bolt.y)) - .5) * .012;
  float bd = abs(p.x - bx - wob * smoothstep(.86, .6, by)), br = abs(p.x - bx - wob - (.5 - by) * .45 - (noise(vec2(by * 50., bolt.y + 7.)) - .5) * .05);
  float on = bolt.z * smoothstep(.13, .17, by) * smoothstep(.88, .78, by);
  col += on * vec3(.75, .82, 1.) * (smoothstep(.0035, .0008, bd) * 2.4 + .0035 / (bd + .006)); col += on * vec3(.75, .82, 1.) * step(by, .5) * smoothstep(.27, .34, by) * smoothstep(.0022, .0005, br) * 1.3;
  // Hills, with lit windows at night
  vec3 air = mix(mix(c3, gray, smoothstep(.45, .95, cloud)), gray, .3);
  for (int i = 0; i < 3; i++) {
    float fi = float(i), top = .135 - fi * .04 + ridge(p.x + fi * 3.7, 4. + fi * 5.), base = top; top += trees(p.x + fi * 1.9, fi); float in_ = smoothstep(top + .0012, top - .0012, uv.y);
    vec3 land = mix(mix(vec3(.018, .026, .042), mix(vec3(.12, .20, .19), vec3(.20, .36, .20), open), day) * (1. - dark * .4) * ground(vec2(p.x, base - uv.y), fi), air, .62 - fi * .24 + fog * .3); land = mix(land, mix(vec3(.16, .19, .27), vec3(.86, .90, .95), day), snow * (.5 + .2 * fi));
    col = mix(col, land, in_);
    vec2 w = vec2(p.x, uv.y) * (LAMPS - fi * LAMPS * .2) + fi * 31., wf = fract(w) - .5; float h = hash(w + 60.); SCATTER
    vec3 lamp = h > .985 ? vec3(1., .35, .28) : h > .965 ? vec3(.62, .82, 1.) : vec3(1., .68, .32);
    col += (1. - day) * in_ * step(.89 + fi * .012, h) * smoothstep(.32, .1, length(wf)) * lamp * (.5 + 2.6 * pow(hash(w + 77.), 2.)) * smoothstep(0., .012, top - uv.y) * (1. - fog * .6) * (.85 + .15 * sin(t * 2. + h * 700.));
  }
  // Fog drifts in banks, thickest near the ground
  float bank = fbm(vec2(p.x * 2.4 + drift * .7 + t * .012, uv.y * 5.)) * .8 + fbm(vec2(p.x * 1.1 - t * .009, uv.y * 3. + 9.)) * .6;
  col = mix(col, mix(vec3(.15, .17, .22), vec3(.60, .65, .69), day) * (1. - dark * .5), clamp(fog * (bank * 1.1 - .1) * mix(1.15, .5, smoothstep(.1, .95, uv.y)), 0., .96));
  o = vec4(col, 1);
}`;

  // One quad per drop, written as a direction (rg), a size (b) and a height (a). Where heights add up, drops melt together.
  const DROP_V = `#version 300 es
layout(location = 0) in vec4 box; layout(location = 1) in vec3 more; uniform vec2 res; out vec2 p; out vec3 m; out float size;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; p = q; m = more; size = box.z; vec2 at = (box.xy + q * box.zw / .69) / res * 2. - 1.; gl_Position = vec4(at.x, -at.y, 0, 1); }`;
  const DROP_F = `#version 300 es
precision highp float; in vec2 p; in vec3 m; in float size; uniform float soft; out vec4 o;
void main() {
  vec2 q = p; q.x *= 1. + m.y * .55 * smoothstep(.3, -1., q.y); float an = atan(q.y, q.x), r = length(q) / (1. + .07 * sin(an * 2. + m.x) + .05 * sin(an * 3. + m.x * 2.7));
  float a = clamp((1. - r) * 1.6, 0., 1.); if (soft > .5) { a = smoothstep(0., .6, 1. - r) * m.z; o = vec4(a); return; }
  o = vec4((p * vec2(.5, -.5) + .5) * a, clamp(size / 40., 0., 1.) * a, a);
}`;

  // Fireworks are soft points of light, added to the sky before the glass bends and blurs it.
  const FIRE_F = `#version 300 es
precision highp float; in vec2 p; in vec3 m; in float size; uniform float soft; out vec4 o; void main() { float r = dot(p, p); o = vec4(m * (exp(-r * 7.) + .8 * exp(-r * 60.)) * smoothstep(1., .7, r), 0.); }`;

  const GLASS = `${HEAD}
uniform sampler2D sky, drops, beads, haze, words; uniform vec2 res, shift, slide; uniform vec4 card; uniform float t, unit, day, rain, snow, fall, mist, frost, slant, pile, flash; out vec4 o;
float streaks(vec2 px, float w, float l, float speed, float seed, float many) {
  px.x += px.y * slant; float c = floor(px.x / w), y = px.y / l + t * speed * (.85 + .3 * hash(vec2(c, seed))) + hash(vec2(c, seed + 3.)) * 40.; vec2 id = vec2(c, floor(y) + seed * 57.);
  float f = fract(y), dx = abs(fract(px.x / w) - .2 - .6 * hash(id + 5.)) * w; return step(hash(id), many) * smoothstep(1.3 * unit, .1 * unit, dx) * smoothstep(0., .04, f) * smoothstep(.62, .05, f) * (.5 + .5 * hash(id + 8.));
}
float flakes(vec2 px, float c, float r, float speed, float seed, float soft) {
  px.y += t * speed * unit; px.x += px.y * slant * .8 + t * slant * 60. * unit + sin(t * .5 + seed * 2. + px.y / (c * 2.4)) * c * .22; vec2 id = floor(px / c), f = fract(px / c) - .5; id += seed * 91.;
  vec2 at = (vec2(hash(id), hash(id + 7.)) - .5) * .5; float rr = r * (.5 + .7 * hash(id + 3.)); return step(hash(id + 11.), .30 + .45 * snow) * smoothstep(rr, rr * soft, length(f - at) * c);
}
#ifdef FINE
// More, softer samples, so the mist is smooth instead of grainy
vec3 blurred(vec2 uv, float lod, float wide) { vec3 c = vec3(0); float a = hash(gl_FragCoord.xy) * .5, l = log2(wide * .36); for (int i = 0; i < 26; i++) { a += 2.39996; c += min(textureLod(sky, uv + vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / 26.) * wide / res, l).rgb, 1.); } return c / 26.; }
#else
vec3 blurred(vec2 uv, float lod, float wide) { vec3 c = textureLod(sky, uv, lod).rgb * .8; float a = hash(gl_FragCoord.xy) * 6.28; for (int i = 0; i < 14; i++) { a += 2.4; c += min(textureLod(sky, uv + vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / 14.) * wide / res, lod).rgb, 1.); } return c / 14.8; }
#endif
// City lights, out of focus where the glass is misted over
vec3 bokeh(vec2 px, float hz) {
  vec3 c = vec3(0); for (int l = 0; l < 2; l++) { float cell = (l == 0 ? 58. : 92.) * unit; vec2 id = floor(px / cell); for (int i = 0; i < 9; i++) { vec2 g = id + vec2(i % 3 - 1, i / 3 - 1); float h = hash(g + float(l) * 50.), y = g.y * cell / unit; if (h < .34 + y * .0022) continue; vec2 at = (g + .5 + .8 * (vec2(hash(g + 3.), hash(g + 5.)) - .5)) * cell; float r = (l == 0 ? 15. : 24.) * unit * (.6 + .6 * hash(g + 8.)), d = distance(px, at), k = hash(g + 21.); vec3 lamp = k > .88 ? vec3(1., .30, .24) : k > .72 ? vec3(.55, .76, 1.) : k > .66 ? vec3(.35, 1., .7) : vec3(1., .62, .27); c += lamp * smoothstep(r, r - 3. * unit, d) * (.55 + .45 * smoothstep(r * .5, r, d)) * (.16 + .40 * hash(g + 13.)) * smoothstep(400., 120., y); } }
  return c * hz * (1. - day);
}
float solid(vec2 px) { vec2 u = px / res; vec4 w = texture(words, vec2(u.x, 1. - u.y) - slide); vec2 q = px - vec2(slide.x, -slide.y) * res; bool in_ = card.z > 0. && q.x > card.x && q.x < card.x + card.z && q.y < res.y - card.y && q.y > res.y - card.y - card.w; return max(smoothstep(.955, .995, w.r), in_ ? 1. : 0.); }
void main() {
  vec2 px = gl_FragCoord.xy, uv = px / res; vec4 D = texture(drops, uv), B = texture(beads, uv);
  float ad = smoothstep(.40, .52, D.a), ab = smoothstep(.40, .56, B.a), wet = max(ad, ab); vec4 W = ad > .02 ? D : B; vec2 n = wet > 0. ? (W.rg / max(W.a, .01) * 2. - 1.) / .69 : vec2(0); float size = W.b / max(W.a, .01) * 40.;
  float dull = texture(haze, uv).r, hz = dull * mist;
  // Behind the glass: sky and falling rain, blurred where the glass is misted over
  vec3 clear = textureLod(sky, uv, 0.).rgb, bg = hz > .01 ? mix(clear, blurred(uv, 1.6, 40. * unit) * mix(.95, .80, day) + mix(vec3(.030, .034, .042), vec3(.17, .18, .19), day), hz) : clear;
  if (day < .99 && hz > .01 && px.y < 420. * unit) bg += bokeh(px, hz);
  if (rain > .01) { float r = streaks(px, 13. * unit, 330. * unit, 3.4, 1., .10 + .34 * rain) * .30 + streaks(px + 71., 24. * unit, 520. * unit, 3.1, 2., .06 + .30 * rain) * .42 + streaks(px + 37., 47. * unit, 860. * unit, 2.7, 3., .03 + .24 * rain) * .5; bg += r * mix(vec3(.42, .47, .58), vec3(.62, .67, .72), day) * (1. - hz * .45) * (.55 + .6 * rain + flash); }
  vec3 white = mix(vec3(.74, .80, .92), vec3(1), day);
  if (snow > .01) bg = mix(bg, white, min(1., flakes(px, 30. * unit, 2.6 * unit, 42. * fall, 1., .2) * .55 + flakes(px, 52. * unit, 4.2 * unit, 66. * fall, 2., .25) * .75 + flakes(px, 84. * unit, 6.5 * unit, 92. * fall, 3., .3) * .9) * min(1., snow * 1.6));
  // The forecast card is a second, frosted pane
  vec2 q = vec2(px.x, res.y - px.y) - vec2(slide.x, slide.y) * res; if (card.z > 0.) { vec2 h = card.zw * .5, e = abs(q - card.xy - h) - h + 26. * unit; float edge = length(max(e, 0.)) + min(max(e.x, e.y), 0.) - 26. * unit; float in_ = smoothstep(.8, -.8, edge); bg = mix(bg, blurred(uv, 2., 56. * unit) * mix(.86, .60, day) + mix(.03, .02, day), in_ * .86); bg += in_ * smoothstep(-2.2 * unit, 0., edge) * .16; }
  // A drop is a small lens: it shows the scene upside down, bends the words and has a dark rim
  vec2 bend = -n * wet; vec3 lens = wet > .01 ? textureLod(sky, clamp(uv - n * vec2(.17, .13), .002, .998), LENS).rgb : bg; float len = length(n);
  lens *= mix(.62, 1.3, smoothstep(-.75, .8, -n.y)) * (1. - .62 * smoothstep(.62, 1.02, len)); lens = min(lens, 1.6); lens += mix(.05, .10, day) * smoothstep(.2, .9, -n.y) * (1. - smoothstep(.8, 1., len));
  lens += (1. - day) * (1. - smoothstep(.75, 1., len)) * wet * (vec3(1., .60, .30) * .20 * smoothstep(.15, .75, n.y) + vec3(.35, .45, .65) * .22 * smoothstep(.1, .8, -n.y));
  float shadow = smoothstep(.35, .6, texture(drops, uv + vec2(0, 3.2 * unit) / res).a) * (1. - wet); bg *= 1. - .28 * shadow;
  vec3 col = mix(bg, lens, wet);
  vec4 w = texture(words, vec2(uv.x, 1. - uv.y) - slide + vec2(bend.x, -bend.y) * size * unit * 1.5 / res); col = col * (1. - w.a) + w.rgb * mix(1., .86 + .3 * smoothstep(-.7, .7, -n.y), wet);
  col += wet * smoothstep(.34, .05, distance(n, vec2(-.38, .46))) * mix(.45, .75, day) * smoothstep(1.5, 5., size);
  // Snow settles on the words and the card; rain bounces off them
  if (pile > .01) { float c = px.x / unit, top = pile * (3. + 9. * noise(vec2(c * .045, 2.)) + 3. * noise(vec2(c * .21, 5.))) * unit, m = solid(px), cap = 0.; for (int i = 1; i <= 8; i++) cap = max(cap, solid(px - vec2(0, top * float(i) / 8.)) * (1. - m)); float lip = 0.; for (int i = 1; i <= 3; i++) lip = max(lip, m * (1. - solid(px + vec2(0, top * .5 * float(i) / 3.)))); cap = max(cap, lip); col = mix(col, white * (.90 + .1 * noise(px * .6)), cap); }
  if (rain > .01 && card.z > 0.) { vec2 k = vec2(q.x, card.y - q.y); float c = 11. * unit; for (int i = -1; i <= 1; i++) for (int l = 0; l < 2; l++) { float id = floor(k.x / c) + float(i) + float(l) * 300., tt = t * (1.5 + hash(vec2(id, 1.))) + hash(vec2(id, 2.)) * 9., ph = fract(tt), r1 = hash(vec2(id, floor(tt))), r2 = hash(vec2(id + 77., floor(tt))); vec2 at = vec2((id - float(l) * 300. + .5 + (r1 - .5) * ph * 3.) * c, (ph - ph * ph) * (14. + 46. * r2) * unit); if (at.x > card.x + 20. * unit && at.x < card.x + card.z - 20. * unit) col += step(r2, .2 + .75 * rain) * smoothstep(1.9 * unit, .5 * unit, distance(k, at)) * (1. - ph) * .6 * white; } }
  if (snow > .01) col = mix(col, white, min(1., flakes(px, 170. * unit, 11. * unit, 128. * fall, 4., .15) * .55 + flakes(px, 330. * unit, 26. * unit, 175. * fall, 5., 0.) * .32) * snow);
  // Frost creeps in from the edges
  if (frost > .01) { vec2 e = min(px, res - px) / unit; float d = min(e.x, e.y * .8) + 12., v = 0., am = 1.; vec2 k = px / unit * .022; for (int i = 0; i < ICE; i++) { v += am * (1. - abs(noise(k + vec2(noise(k * 1.7), noise(k * 1.7 + 4.)) * 1.3) * 2. - 1.)); k = mat2(1.5, 1.3, -1.3, 1.5) * k; am *= .6; } float ice = smoothstep(.0, .9, frost * (.30 + v * .62) - d / 74.); col = mix(col, white * (.72 + .22 * v), ice * .82 * smoothstep(.05, .5, dull)); }
  vec2 vv = uv - .5; col *= 1. - dot(vv, vv) * .34; col += (hash(px + fract(t) * 61.) - .5) / 200.; o = vec4(col, 1);
}`;

  // fine: for a big screen. The sky gets every pixel and more detail; the deck's small screen does without.
  function create(canvas, { fine = false, light = false } = {}) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'default' });
    if (!gl) return null;
    const half = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    const program = (v, f) => {
      const p = gl.createProgram();
      for (const [type, text] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(type); gl.shaderSource(s, text.replace('#version 300 es', `#version 300 es\n${fine ? '#define FINE\n' : ''}#define OCTAVES ${fine ? 8 : 5}\n#define EDGE ${fine ? '.24' : '.30'}\n#define LAMPS ${fine ? '290.' : '170.'}\n#define LENS ${fine ? '3.' : '2.'}\n#define ICE ${fine ? 6 : 4}\n#define PUFFS ${fine ? 'vec2 e = q * vec2(3.1, 2.6) + 21.; n1 += (1. - abs(noise(e) * 2. - 1.) - .5) * .085 + (1. - abs(noise(e * 2.3) * 2. - 1.) - .5) * .05 + (fbm(e * 3.7) - .5) * .09;' : ''}\n#define SCATTER ${fine ? 'wf += (vec2(hash(w + 17.), hash(w + 23.)) - .5) * .5;' : ''}`)); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const at = {}; return { p, u: (name) => (at[name] ??= gl.getUniformLocation(p, name)) };
    };
    const skyP = program(FULL, SKY), dropP = program(DROP_V, DROP_F), fireP = program(DROP_V, FIRE_F), glassP = program(FULL, GLASS);
    const W = canvas.width, H = canvas.height, unit = Math.min(W / 720, H / 1280);
    const target = (w, h, fine, mips) => {
      const tex = gl.createTexture(), fb = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, fine && half ? gl.RGBA16F : gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      return { tex, fb, w, h };
    };
    const part = fine && !light ? 1 : 2, sky = target(Math.ceil(W / part), Math.ceil(H / part), true, true), drops = target(W, H, true), beads = target(W, H, true), haze = target(Math.ceil(W / 2), Math.ceil(H / 2));
    const words = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, words);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    const empty = gl.createVertexArray(), quads = gl.createVertexArray(), buffer = gl.createBuffer(), MAX = 1600, data = new Float32Array(MAX * 7);
    gl.bindVertexArray(quads); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (const [i, n, off] of [[0, 4, 0], [1, 3, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 28, off); gl.vertexAttribDivisor(i, 1); }

    // What is drawn now moves toward what is asked for, so a change in the weather comes gradually.
    let want = lookOf('sunny'), now = null, tint = { colors: ['#164f9c', '#2b6fba', '#4f8fca'], sun: true, x: 50, y: 20 }, wind = 0, amount = 0.6, day = 1;
    let moon = { x: 50, y: 20, angle: 180, up: true }, gapNow = 17, wiped = [];
    let ridge = 0, time = 40, drift = 0, pile = 0, hazeDebt = 0, skyDue = 0, bolt = { x: 0.5, seed: 1, at: -9, next: 0 }, card = [0, 0, 0, 0], list = [], due = 0, dew = 0;
    const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
    const rgb = (c) => (c[0] === '#' ? [1, 3, 5].map((n) => parseInt(c.slice(n, n + 2), 16) / 255) : c.match(/[\d.]+/g).slice(0, 3).map((n) => n / 255));

    function stamp(to, items, { soft = 0, erase = false, p = dropP } = {}) {
      if (!items.length) return;
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb); gl.viewport(0, 0, to.w, to.h); gl.useProgram(p.p); gl.uniform2f(p.u('res'), W, H); gl.uniform1f(p.u('soft'), soft); gl.bindVertexArray(quads); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enable(gl.BLEND); gl.blendFunc(erase ? gl.ZERO : gl.ONE, p === fireP ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      for (let from = 0; from < items.length; from += MAX) { const part = items.slice(from, from + MAX); part.forEach((d, i) => data.set(d, i * 7)); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, part.length * 7)); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, part.length); }
      gl.disable(gl.BLEND);
    }
    const quad = (d) => { const run = Math.min(1, d.v / (420 * unit)); return [d.x, d.y - d.r * run * 0.5, d.r * (1 - run * 0.12), d.r * (1.06 + run * 0.75), d.seed, run, 1]; };
    const add = (x, y, r, v = 0) => { if (list.length < 1100) list.push({ x, y, r, v, seed: rnd(6.28), grip: rnd(7.5, 12.5) * unit, lean: rnd(-1, 1), next: y + rnd(10, 40) * unit, calm: 0 }); };

    // The water on the glass. Sizes are in pixels.
    function water(dt) {
      const wetness = now.drops * amount * 1.6, wipes = [], fresh = [], gone = [];
      dew += dt * wetness * 420 * (W * H) / (720 * 1920);
      for (; dew > 1; dew--) fresh.push([rnd(W), rnd(H), rnd(0.9, 2.6) * unit, rnd(0.9, 2.6) * unit, rnd(6.28), 0, 1]);
      for (let i = 0, n = dt * 26 + (Math.random() < 0.5 ? 1 : 0); i < n; i++) { const r = rnd(5, 13) * unit; gone.push([rnd(W), rnd(H), r, r, 0, 0, 0.8]); } // the fine drops dry up here and there
      due += dt * wetness * 30 * (W * H) / (720 * 1920);
      for (; due > 1; due--) {
        const k = Math.random(), r = (k < 0.7 ? rnd(2.2, 5) : k < 0.91 ? rnd(5, 9) : rnd(9, 15)) * unit, x = rnd(W), y = rnd(-0.02, 1) * H, hit = list.find((d) => Math.hypot(d.x - x, d.y - y) < d.r + r * 0.6);
        if (hit) { hit.r = Math.cbrt(hit.r ** 3 + r ** 3); hit.calm = 0; } else { add(x, y, r); gone.push([x, y, r * 1.5, r * 1.5, 0, 0, 1]); }
      }
      for (const d of list) {
        d.calm += dt;
        if (d.r > d.grip) { d.v += ((d.r - d.grip * 0.82) * 62 - d.v) * Math.min(1, dt * 3.2); } else { d.v *= Math.exp(-dt * 5); if (d.v < 2) d.v = 0; if (d.calm > 6) d.r -= dt * unit * (wetness > 0.05 ? 0.05 : 0.22); }
        if (d.v && Math.random() < dt * 1.5) d.grip = rnd(7, 14) * unit; // it sticks and lets go
        if (!d.v) continue;
        const before = d.y; d.y += d.v * dt; if (Math.random() < dt * 5) d.lean = rnd(-1, 1); d.x += (d.lean * 0.13 + now.slant * 0.35) * d.v * dt;
        wipes.push([d.x, (before + d.y) / 2, d.r * 1.12, d.r * 1.2 + (d.y - before) / 2, 0, 0, 0.4]);
        if (d.y > d.next) { const r = d.r * rnd(0.16, 0.36); add(d.x + rnd(-0.25, 0.25) * d.r, d.y - d.r * 1.7, r); d.r = Math.cbrt(Math.max(0, d.r ** 3 - r ** 3 * 1.7)); d.next = d.y + d.r * rnd(1.6, 6); }
        for (const e of list) if (e !== d && e.r && e.y > d.y - d.r && Math.abs(e.x - d.x) < d.r + e.r * 0.55 && Math.abs(e.y - d.y) < d.r * 1.1 + e.r * 0.5 && e.r <= d.r) { d.r = Math.min(26 * unit, Math.cbrt(d.r ** 3 + e.r ** 3)); e.r = 0; }
      }
      const cleared = [];
      for (const [x0, y0, x1, y1] of wiped) {
        const far = Math.hypot(x1 - x0, y1 - y0), R = 36 * unit, n = Math.ceil(far / (R * 0.3)) || 1, ux = far ? (x1 - x0) / far : 0, uy = far ? (y1 - y0) / far : 0; let mass = 0;
        for (let i = 0; i <= n; i++) cleared.push([x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, R * 1.1, R * 1.1, 0, 0, 1]);
        for (const d of list) { const t = far ? Math.min(far, Math.max(0, (d.x - x0) * ux + (d.y - y0) * uy)) : 0; if (Math.hypot(d.x - x0 - ux * t, d.y - y0 - uy * t) < R + d.r * 0.3) { mass += d.r ** 3; d.r = 0; } }
        // What was swept up gathers along the lower edge of the stroke, and now and then it is enough to run.
        mass += far * R * unit * 0.55 * now.drops; ridge += mass;
        while (ridge > (8 * unit) ** 3 && far) { const r = Math.min(rnd(5, 13) * unit, Math.cbrt(ridge)), side = ux >= 0 ? 1 : -1; ridge -= r ** 3 * 1.3; const k = Math.random(); add(x0 + (x1 - x0) * k - uy * side * R * 1.02, y0 + (y1 - y0) * k + Math.abs(ux) * R * 1.02 + r * 0.5, r); }
      }
      wiped = [];
      if (cleared.length) { stamp(beads, cleared, { soft: 1, erase: true }); stamp(haze, cleared, { soft: 1, erase: true }); }
      list = list.filter((d) => d.r > 1.2 * unit && d.y < H + d.r * 3 && d.x > -40 && d.x < W + 40);
      stamp(beads, gone, { soft: 1, erase: true }); stamp(beads, wipes, { soft: 1, erase: true }); stamp(beads, fresh); stamp(haze, wipes, { soft: 1, erase: true });
      // A wiped path slowly mists over again
      hazeDebt += dt / 0.12; if (hazeDebt >= 1) { const n = Math.min(255, Math.floor(hazeDebt)); hazeDebt -= n; gl.bindFramebuffer(gl.FRAMEBUFFER, haze.fb); gl.viewport(0, 0, haze.w, haze.h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); stampAll(n / 255); gl.disable(gl.BLEND); }
    }
    const fillP = program(FULL, `#version 300 es
precision mediump float; uniform float v; out vec4 o; void main() { o = vec4(v); }`);
    function stampAll(v) { gl.useProgram(fillP.p); gl.uniform1f(fillP.u('v'), v); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }

    /* Fireworks: rockets climb from the hills and burst. Every spark follows a formula, so its tail is the same formula a moment earlier. */
    let shells = [], nextShell = 0, party = 0, began = 0, blast = [0, 0, 0];
    const HUES = [[1, 0.28, 0.2], [1, 0.72, 0.25], [0.35, 1, 0.45], [0.3, 0.62, 1], [0.85, 0.4, 1], [1, 0.45, 0.75], [1, 0.95, 0.85]];
    function launch(big = false) {
      const x = rnd(0.14, 0.86) * W, y = rnd(0.10, 0.52) * H, kind = big ? 'willow' : ['peony', 'peony', 'double', 'ring', 'willow', 'crackle', 'palm'][Math.floor(rnd(7))], hue = kind === 'willow' ? HUES[1] : HUES[Math.floor(rnd(7))], other = HUES[Math.floor(rnd(7))];
      const reach = rnd(150, 250) * unit * (big ? 1.35 : 1), sparks = [], count = { peony: 90, double: 110, ring: 46, willow: 80, crackle: 80, palm: 22 }[kind], turn = rnd(6.28), flat = rnd(0.35, 0.9);
      for (let i = 0; i < count; i++) {
        let a = rnd(6.28), z = rnd(-1, 1), r = Math.sqrt(1 - z * z), vx = Math.cos(a) * r, vy = z;
        if (kind === 'ring') { a = (i / count) * 6.283; const cx = Math.cos(a), cy = Math.sin(a) * flat; vx = cx * Math.cos(turn) - cy * Math.sin(turn); vy = cx * Math.sin(turn) + cy * Math.cos(turn); }
        const inner = kind === 'double' && i % 3 === 0, s = reach * (inner ? 0.5 : 1) * (kind === 'ring' ? 1 : rnd(0.88, 1.06));
        sparks.push([vx * s, vy * s, inner ? other : hue, rnd(0.8, 1.15)]);
      }
      shells.push({ x, y, x0: x + rnd(-60, 60) * unit, at: time + rnd(0.9, 1.3), up: 0, kind, hue, sparks, life: { willow: 3.4, palm: 2.6, ring: 1.7 }[kind] || 2.1 }); shells.at(-1).up = shells.at(-1).at - time;
    }
    function fire(dt) {
      if (party && !began) began = time; if (!party) began = 0;
      const since = time - began, busy = party * (since < 25 ? 3.2 : since > 600 ? 0.5 : 1.3 + 0.9 * Math.sin(since * 0.21));
      if (party) for (nextShell -= dt * busy; nextShell < 0; nextShell += rnd(0.6, 1.4)) { launch(since < 1 || Math.random() < 0.12); if (shells.length > 14) break; }
      shells = shells.filter((s) => time - s.at < s.life);
    }
    function sparkle() {
      const out = []; blast = [0, 0, 0];
      const point = (x, y, r, c, k) => out.push([x, y, r, r, c[0] * k, c[1] * k, c[2] * k]);
      for (const s of shells) {
        const a = time - s.at;
        if (a < 0) { const k = 1 + a / s.up; for (let i = 0; i < 7; i++) { const q = Math.max(0, k - i * 0.018), e = 1 - (1 - q) ** 2; point(s.x0 + (s.x - s.x0) * e + Math.sin(q * 30 + i) * unit, H * 0.88 + (s.y - H * 0.88) * e, (4.2 - i * 0.4) * unit, [1, 0.75, 0.45], (1 - i / 7) * 0.9 * (1.15 - k)); } continue; }
        const glow = Math.exp(-a * 4.5); for (let i = 0; i < 3; i++) blast[i] += s.hue[i] * glow * 1.1; if (glow > 0.02) { point(s.x, s.y, 190 * unit, s.hue, glow * 0.26); point(s.x, s.y, 60 * unit, [1, 1, 1], glow * glow * 0.9); }
        const drag = s.kind === 'willow' ? 1.5 : 2.3, fall = (s.kind === 'willow' || s.kind === 'palm' ? 62 : 40) * unit, tail = s.kind === 'willow' ? 9 : s.kind === 'palm' ? 8 : 5, gapT = s.kind === 'willow' ? 0.075 : 0.045;
        for (const [vx, vy, hue, long] of s.sparks) {
          const k = a / (s.life * long * 0.92); if (k >= 1) continue;
          const fade = (1 - k) ** 1.4 * (s.kind === 'crackle' && k > 0.45 ? (Math.random() < 0.35 ? 2.6 : 0.15) : 1), white = Math.max(0, 1 - a * 3.2);
          for (let i = 0; i < tail; i++) { const q = a - i * gapT * (0.4 + k); if (q < 0) break; const e = 1 - Math.exp(-drag * q); point(s.x + vx * e, s.y + vy * e + fall * q * q * 0.5, (i ? 3 - i * 0.18 : 4.4) * unit * (s.kind === 'palm' ? 1.4 : 1), [hue[0] + white, hue[1] + white, hue[2] + white], fade * (i ? 0.46 * (1 - i / tail) : 1.6)); }
        }
      }
      return out;
    }

    function settle(dt) {
      const k = now ? 1 - Math.exp(-dt / 2.5) : 1; now ||= {};
      for (const [name, v] of Object.entries(want)) now[name] = (now[name] ?? v) + (v - (now[name] ?? v)) * k;
      day += ((tint.sun ? 1 : 0) - day) * k;
      const w = Math.min(1, wind + now.wind); now.slant = 0.05 + w * 0.42; drift += dt * (0.008 + w * 0.11);
      pile += ((now.snow > 0.3 && now.fall < 3 ? 1 : 0) - pile) * (1 - Math.exp(-dt / 45)); time += dt;
      if (now.bolt > 0.3 && time > bolt.next) bolt = { x: rnd(0.2, 0.8), seed: rnd(90), at: time, next: time + rnd(4, 13) / now.bolt };
    }
    function flashNow() { const a = time - bolt.at; return a > 1.1 || a < 0 ? 0 : Math.max(0, Math.exp(-a * 9) + 0.8 * Math.exp(-Math.abs(a - 0.22) * 14) + 0.35 * Math.exp(-Math.abs(a - 0.45) * 12)) * now.bolt; }

    // The sun crosses the clock quickly, so the time stays easy to read.
    const heightOf = (low) => { const k = Math.min(1, Math.max(0, (low - 0.18) / 0.27)); return 0.94 - 0.44 * k * k * (3 - 2 * k) - 0.3 * Math.max(0, (low - 0.45) / 0.55); };
    function draw() {
      const flash = flashNow(), full = (p, to, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, w, h); gl.useProgram(p.p); gl.bindVertexArray(empty); };
      if (flash || shells.length || time >= skyDue) { // the sky moves slowly, so half the frames can reuse it
        skyDue = time + 0.03; const sparks = sparkle(); full(skyP, sky.fb, sky.w, sky.h); const u = skyP.u, [a, b, c] = tint.colors.map(rgb);
        gl.uniform2f(u('res'), sky.w, sky.h); for (const [k, v] of [['t', time], ['day', day], ['cloud', now.cloud], ['dark', now.dark], ['fog', now.fog], ['snow', now.snow * (now.fall < 3 ? 1 : 0)], ['drift', drift], ['flash', flash]]) gl.uniform1f(u(k), v);
        gl.uniform3f(u('c1'), ...a); gl.uniform3f(u('c2'), ...b); gl.uniform3f(u('c3'), ...c); gl.uniform3f(u('bolt'), bolt.x, bolt.seed, time - bolt.at < 0.34 ? flash : 0); gl.uniform2f(u('sun'), tint.x / 100, heightOf((tint.y - 8) / 44)); gl.uniform4f(u('moonAt'), moon.x / 100, heightOf((moon.y - 8) / 44), moon.angle * Math.PI / 180, moon.up ? 1 : 0); gl.uniform1f(u('gap'), gapNow); gl.uniform3f(u('blast'), ...blast);
        gl.drawArrays(gl.TRIANGLES, 0, 3); stamp(sky, sparks, { p: fireP }); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sky.tex); gl.generateMipmap(gl.TEXTURE_2D);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, drops.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); stamp(drops, list.map(quad));
      full(glassP, null, W, H); const u = glassP.u;
      [['sky', sky.tex], ['drops', drops.tex], ['beads', beads.tex], ['haze', haze.tex], ['words', words]].forEach(([k, tex], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u(k), i); }); gl.activeTexture(gl.TEXTURE0);
      // The words wander slowly, so nothing burns into the screen.
      const m = Date.now() / 60000; gl.uniform2f(u('slide'), Math.round(Math.sin(m * 0.7) * 0.012 * W) / W, Math.round(Math.cos(m * 0.45) * 0.03 * H) / H); // whole pixels, or the letters turn soft
      gl.uniform2f(u('res'), W, H); gl.uniform4f(u('card'), ...card); for (const [k, v] of [['t', time % 3600], ['unit', unit], ['day', day], ['rain', now.rain], ['snow', now.snow], ['fall', now.fall], ['mist', now.mist * Math.min(1, amount * 2)], ['frost', now.frost], ['slant', now.slant], ['pile', pile], ['flash', flash]]) gl.uniform1f(u(k), v);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const step = (dt) => { settle(dt); fire(dt); water(dt); };
    return {
      width: W, height: H, unit, gpu: (() => { const x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : ''; })(), skyWidth: sky.w,
      // sky: Home Assistant's word for the weather. tint: skyAt()'s colors. water: how much of it stays on the glass, 0 to 1.
      // moon: moonAt()'s answer. meteors: how many an hour in tonight's shower. fireworks: 0 or 1.
      set({ sky: s, tint: c, wind: w = 0, water: a = 0.6, moon: m, meteors = 0, fireworks = 0 }) { want = lookOf(s); if (fireworks) want = { ...want, cloud: Math.min(want.cloud, 0.7), dark: Math.min(want.dark, 0.4), mist: Math.min(want.mist, 0.55), fog: want.fog * 0.3, bolt: 0 }; party = fireworks; if (m) moon = m; gapNow = meteors ? Math.max(1.6, 220 / meteors) : 17; tint = c; wind = w; amount = a; if (!now) { day = c.sun ? 1 : 0; settle(0); } },
      say(source, box) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, words); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); card = box || [0, 0, 0, 0]; },
      // Starts with a pane that has been in this weather for a while.
      age(seconds) { stampHaze(); for (let i = 0; i < seconds * 20; i++) step(0.05); if (want.snow > 0.3 && want.fall < 3) pile = Math.max(pile, 0.6); },
      frame(dt) { if (gl.isContextLost()) return false; step(Math.min(0.05, dt)); draw(); return true; },
      // A finger on the glass, from one point to the next. It clears the mist and the frost and pushes the water along.
      wipe(x0, y0, x1, y1) { wiped.push([x0, y0, x1, y1]); },
      // Is there anything on the glass to wipe away?
      get wet() { return !!now && (now.mist > 0.05 || now.drops > 0.02 || now.frost > 0.05); },
      strike() { bolt.next = 0; },
      drops: () => list.length, shells: () => shells.length,
      end() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    };
    function stampHaze() { gl.bindFramebuffer(gl.FRAMEBUFFER, haze.fb); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
  }
  return { create, lookOf, windShare, LOOKS };
})();
if (typeof module !== 'undefined') module.exports = WeatherGlass;
