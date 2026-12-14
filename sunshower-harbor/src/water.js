import * as THREE from 'three';
import { LAYOUT, TAU, mulberry32, noOutline } from './core.js';

/* ------------------------------------------------------------------ *
 *  Harbor water: stylized, posterized planar-reflection shader with
 *  blocky shards, drifting aqua bands, gold glints, rain rings & foam.
 *  Rain puddles reuse the same planar reflection idea on the deck.
 * ------------------------------------------------------------------ */

function V3(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const WATER_VERT = /* glsl */`
  uniform mat4 uTextureMatrix;
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec4 vReflUv;
  varying float vFogDepth;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float h = sin(wp.x * 0.82 + uTime * 0.72) * 0.018
            + sin(wp.z * 1.17 - uTime * 0.9 + wp.x * 0.4) * 0.012
            + sin((wp.x + wp.z) * 0.48 + uTime * 0.38) * 0.009;
    wp.y += h;
    vWorldPos = wp.xyz;
    vReflUv = uTextureMatrix * vec4(wp.x, -0.62, wp.z, 1.0);
    vec4 mv = viewMatrix * wp;
    vFogDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const WATER_FRAG = /* glsl */`
  precision highp float;
  uniform sampler2D uReflection;
  uniform float uTime;
  uniform float uRain;
  uniform vec3 uFog;
  uniform float uFogNear, uFogFar;
  uniform vec3 cSeaDeep;
  uniform vec3 cSeaMid;
  uniform vec3 cSeaLight;
  uniform vec3 cSeaPale;
  uniform vec3 cSeaHot;
  uniform vec3 cDeep;
  uniform vec3 cMid;
  uniform vec3 cLight;
  uniform vec3 cPale;
  uniform vec3 cWarm;
  uniform vec3 cCoral;
  uniform vec3 cFoam;
  varying vec3 vWorldPos;
  varying vec4 vReflUv;
  varying float vFogDepth;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  // smooth, wobbling distance to the concrete water's edge (quay, landing, steps)
  float edgeDist(vec2 p) {
    float d = 100.0;
    if (p.y > -6.7) d = min(d, p.x + 2.5);
    if (p.x < 4.9) d = min(d, p.y + 6.7);
    // landing platform: x [-2.5,-0.95], z [4.6,7.15]
    vec2 q = abs(p - vec2(-1.725, 5.875)) - vec2(0.775, 1.275);
    float db = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    if (p.y > 4.2 && p.y < 7.55) d = min(d, db + 0.04);
    // steps x [-2.5,-1.12], z [7.35,9.15]
    vec2 q2 = abs(p - vec2(-1.81, 8.25)) - vec2(0.69, 0.90);
    float db2 = length(max(q2, 0.0)) + min(max(q2.x, q2.y), 0.0);
    if (p.y > 6.9 && p.y < 9.6) d = min(d, db2 + 0.04);
    return d;
  }

  float rippleLayer(vec2 p, float t, float scale, float seed) {
    vec2 q = p * scale + vec2(seed * 1.37, seed * 2.11);
    vec2 id = floor(q);
    vec2 f = fract(q) - 0.5;
    float h = hash21(id + seed);
    vec2 off = vec2(hash21(id + seed + 3.7), hash21(id + seed + 8.1)) - 0.5;
    vec2 d = f - off * 0.46;
    float r = length(d);
    float age = fract(t * (0.34 + 0.24 * h) + h * 7.0);
    float R = 0.055 + age * 0.27;
    float ring = smoothstep(0.030, 0.006, abs(r - R)) * (1.0 - age) * smoothstep(0.0, 0.12, age);
    float R2 = R * 0.62;
    ring += smoothstep(0.026, 0.006, abs(r - R2)) * (1.0 - age) * 0.5 * smoothstep(0.08, 0.2, age);
    return ring * step(0.32, h);
  }

  float foamRing(vec2 p, vec2 c, float rad, float seed, float t) {
    float d = length(p - c);
    float wob = 0.07 * sin(t * 1.25 + seed * 6.0) + 0.035 * sin(p.x * 9.0 + p.y * 7.0 + t * 2.1 + seed);
    float ring = smoothstep(0.17, 0.0, abs(d - (rad + wob)));
    float inner = smoothstep(rad, rad - 0.25, d) * 0.35;
    return (ring + inner) * (0.55 + 0.45 * sin(t * 1.45 + seed * 5.0));
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float t = uTime;
    float edge = edgeDist(p);

    // ---------------- water body: broad posterized sea-glass bands ----------------
    float w1 = sin(p.x * 0.48 + t * 0.34 + sin(p.y * 0.40 - t * 0.22) * 1.4);
    float w2 = sin(p.y * 0.72 + p.x * 0.35 - t * 0.27);
    float w3 = sin((p.x + p.y) * 1.25 + t * 0.55 + sin(p.x * 0.8) * 0.7);
    float wv = 0.5 + 0.27 * w1 + 0.17 * w2 + 0.07 * w3;
    float b1 = step(0.32, wv), b2 = step(0.50, wv), b3 = step(0.68, wv);
    vec3 base = mix(cSeaDeep, cSeaMid, b1);
    base = mix(base, cSeaLight, b2);
    base = mix(base, cSeaPale, b3 * 0.82);
    // a little sunlit turquoise in the middle distance
    base = mix(base, cSeaHot, smoothstep(0.60, 0.9, wv + 0.08 * w3) * 0.22);

    // ---------------- blocky, shattering planar reflection ----------------
    vec2 ruv = vReflUv.xy / max(vReflUv.w, 0.0001);
    // mosaic cells: each takes a small offset, so reflected boats fragment into crisp tiles
    vec2 cellSize = vec2(0.64, 0.35);
    vec2 gc = p / cellSize + vec2(t * 0.055, t * 0.032);
    vec2 gid = floor(gc);
    vec2 jit = (vec2(hash21(gid + 1.7), hash21(gid + 9.2)) - 0.5) * vec2(0.007, 0.013);
    float wA = sin(p.x * 1.35 + t * 0.9 + sin(p.y * 0.8 - t * 0.4) * 1.1);
    float wB = sin(p.y * 2.1 - t * 0.75 + p.x * 0.6);
    ruv += vec2(wA * 0.0052 + wB * 0.0022, wB * 0.0078) + jit;
    vec4 rf = texture2D(uReflection, clamp(ruv, 0.002, 0.998));
    float cover = smoothstep(0.26, 0.66, rf.a);
    float waveBand = 0.5 + 0.5 * sin(p.y * 2.25 + p.x * 0.75 + t * 0.68 + sin(p.x * 1.1 + t * 0.3) * 0.8);
    float cellCut = 0.5 + 0.5 * sin(t * 0.42 + hash21(gid + 4.3) * 6.2831);
    float breakup = smoothstep(0.17, 0.52, waveBand + 0.36 * (cellCut - 0.5));
    cover *= mix(0.5, 1.0, breakup);

    vec3 obj = pow(max(rf.rgb, 0.0), vec3(1.0 / 2.2));
    float ol = dot(obj, vec3(0.299, 0.587, 0.114));
    float owarm = clamp((obj.r - obj.b) * 2.5, 0.0, 1.0);
    float q1 = step(0.30, ol), q2 = step(0.52, ol), q3 = step(0.74, ol);
    vec3 rc = mix(cDeep, cMid, q1);
    rc = mix(rc, cLight, q2);
    rc = mix(rc, cPale, q3);
    // warm reflected objects: life rings, rust, red lighthouse, vending glow
    rc = mix(rc, cWarm, smoothstep(0.16, 0.42, owarm) * (0.42 + 0.46 * q3) * 0.85);
    rc = mix(rc, cCoral, smoothstep(0.24, 0.58, owarm) * (1.0 - q2) * 0.6);
    // reflected foliage & deep shade: slightly greener deep teal
    rc = mix(rc, cDeep * vec3(0.86, 1.06, 0.95), (1.0 - q1) * 0.35);

    vec3 col = mix(base, rc, cover * 0.96);

    // ---------------- soft foam & dark waterline near concrete ----------------
    float ao = smoothstep(0.0, 1.35, edge);
    col = mix(col * vec3(0.76, 0.87, 0.9), col, ao);
    float fn = 0.5 + 0.5 * sin(p.x * 5.3 + p.y * 4.1 + t * 1.25 + sin(p.x * 3.0 + t * 0.5) * 2.0);
    float edgeFoam = smoothstep(0.42, 0.02, edge) * (0.35 + 0.65 * smoothstep(0.25, 0.8, fn));
    col = mix(col, cFoam, clamp(edgeFoam * 0.88 + smoothstep(0.075, 0.0, edge) * 0.66, 0.0, 0.94));

    // foam lapping around the concrete tetrapods
    float rings = 0.0;
    rings += foamRing(p, vec2(9.55, 9.50), 1.04, 0.2, t);
    rings += foamRing(p, vec2(8.78, 9.92), 0.78, 0.7, t);
    rings += foamRing(p, vec2(10.02, 8.62), 0.82, 1.4, t);
    rings += foamRing(p, vec2(9.15, 8.68), 0.72, 2.1, t);
    rings += foamRing(p, vec2(9.6, 9.35), 1.34, 3.1, t) * 0.5;
    rings += foamRing(p, vec2(9.62, -9.98), 0.74, 3.3, t);
    rings += foamRing(p, vec2(6.85, -8.75), 0.56, 4.0, t);
    rings += foamRing(p, vec2(7.75, -7.72), 0.5, 4.7, t);
    col = mix(col, cFoam, clamp(rings * 0.82, 0.0, 0.9));

    // ---------------- rain rings, two scales ----------------
    float rainAmt = 0.35 + 0.65 * uRain;
    float rip = rippleLayer(p, t, 1.25, 1.0) + rippleLayer(p, t, 2.05, 7.0) * 0.8 + rippleLayer(p, t, 3.1, 13.0) * 0.55;
    col = mix(col, cFoam, clamp(rip * rainAmt * 0.72, 0.0, 0.68));

    // ---------------- golden glints / sparkle cells ----------------
    vec2 sg = p * vec2(3.6, 3.0) + vec2(t * 0.17, t * 0.09);
    vec2 sid = floor(sg);
    vec2 sf = fract(sg) - 0.5;
    float sh = hash21(sid + 2.7);
    float tw = pow(0.5 + 0.5 * sin(t * 2.7 + sh * 6.2831), 3.0);
    float star = smoothstep(0.075, 0.0, length(sf * vec2(1.0, 2.2)));
    float glint = step(0.80, sh) * tw * star;
    // elongated sun dashes on wave crests
    vec2 dg = p * vec2(1.1, 4.0) + vec2(t * 0.21, t * 0.33);
    float dh = hash21(floor(dg) + 4.9);
    vec2 df = fract(dg) - 0.5;
    float dash = step(0.86, dh) * smoothstep(0.09, 0.0, abs(df.y)) * smoothstep(0.34, 0.05, abs(df.x) + 0.12 * sin(t * 2.0 + dh * 20.0));
    float sunSide = 0.45 + 0.55 * smoothstep(9.5, 0.5, p.x + p.y * 0.25);
    col = mix(col, vec3(1.0, 0.97, 0.86), clamp(glint * 0.95 + dash * 0.55, 0.0, 0.95));
    col += cWarm * (glint * 0.22 + dash * 0.18) * sunSide;

    // very soft warm patina from the sun path
    float sunPath = exp(-pow((p.x - 1.6 - (p.y - 3.0) * 0.1) / 4.6, 2.0)) * smoothstep(-6.4, 2.0, p.y) * smoothstep(11.0, 6.0, p.y) * 0.11;
    col = mix(col, cSeaPale, sunPath);

    // aerial mist toward the far corner
    float fogF = smoothstep(uFogNear, uFogFar, vFogDepth);
    col = mix(col, uFog, fogF * 0.34);

    gl_FragColor = vec4(pow(max(col, 0.0), vec3(2.2)), 1.0);
  }
`;

const CUT_VERT = /* glsl */`
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const CUT_FRAG = /* glsl */`
  precision highp float;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  void main() {
    // vUv: x across panel, y 0 bottom -> 1 top
    vec3 top = vec3(0.38, 0.86, 0.84);
    vec3 bot = vec3(0.07, 0.44, 0.54);
    vec3 c = mix(bot, top, smoothstep(0.0, 1.0, vUv.y));
    // slow caustic ribbons, like light wandering through the tank
    float cx = vWorldPos.x + vWorldPos.z;
    float caust = sin(vUv.y * 16.0 + cx * 1.6 + uTime * 0.55) * 0.5 + 0.5;
    caust = pow(caust, 5.0) * smoothstep(0.1, 0.9, vUv.y);
    c += vec3(0.32, 0.42, 0.34) * caust * 0.35;
    // bright waterline lip at the top
    float lip = smoothstep(0.975, 1.0, vUv.y);
    c = mix(c, vec3(0.94, 1.0, 0.97), lip * 0.8);
    float alpha = mix(0.55, 0.25, vUv.y);
    alpha += caust * 0.04 + lip * 0.35;
    // subtle vertical streaks
    float streak = smoothstep(0.72, 1.0, hash21(vec2(floor(cx * 2.2), 3.0))) * 0.03;
    alpha += streak;
    gl_FragColor = vec4(pow(max(c, 0.0), vec3(2.2)), clamp(alpha, 0.0, 0.8));
  }
`;

const PUDDLE_VERT = /* glsl */`
  uniform mat4 uDeckMatrix;
  varying vec3 vWorldPos;
  varying vec4 vReflUv;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vReflUv = uDeckMatrix * vec4(wp.x, 0.028, wp.z, 1.0);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const PUDDLE_FRAG = /* glsl */`
  precision highp float;
  uniform sampler2D uDeckReflection;
  uniform float uTime;
  uniform float uRain;
  varying vec3 vWorldPos;
  varying vec4 vReflUv;

  float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

  float sdfEll(vec2 p, vec2 c, vec2 r, float ang, float seed) {
    vec2 d = p - c;
    float ca = cos(ang), sa = sin(ang);
    d = vec2(ca * d.x + sa * d.y, -sa * d.x + ca * d.y);
    float w = 0.10 * sin(d.x * 3.2 + seed * 4.0) * sin(d.y * 4.1 + seed * 2.0) + 0.045 * sin((d.x + d.y) * 6.8 + seed);
    return length(d / r) + w;
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float t = uTime;
    float f = 100.0;
    // six rain puddles: by the cases, under the harbor sign, by the lamp & landing,
    // near the vending corner, by the warehouse wall, on the back wharf.
    f = min(f, sdfEll(p, vec2(-6.65, 8.18), vec2(1.92, 0.74), 0.10, 0.4));
    f = min(f, sdfEll(p, vec2(-8.35, 6.05), vec2(1.18, 0.62), -0.22, 1.9));
    f = min(f, sdfEll(p, vec2(-3.92, 4.85), vec2(0.92, 0.50), 0.28, 3.1));
    f = min(f, sdfEll(p, vec2(-9.05, -0.95), vec2(0.95, 0.70), 0.12, 4.3));
    f = min(f, sdfEll(p, vec2(-5.15, -4.35), vec2(1.25, 0.55), 0.12, 5.7));
    f = min(f, sdfEll(p, vec2(2.92, -7.62), vec2(0.96, 0.44), -0.08, 7.2));
    if (f > 1.42) discard;

    float inside = smoothstep(1.02, 0.88, f);
    float halo = smoothstep(1.42, 0.98, f) * (1.0 - inside);
    float rim = smoothstep(0.10, 0.0, abs(f - 0.97));

    // sky color reflected in the puddle: pale milky aqua with soft cloud tints
    float skyBand = 0.5 + 0.5 * sin(p.x * 1.8 + p.y * 2.3 + t * 0.25);
    vec3 sky = mix(vec3(0.69, 0.89, 0.90), vec3(0.90, 0.975, 0.955), skyBand);
    sky = mix(sky, vec3(0.98, 0.97, 0.88), smoothstep(0.7, 1.0, skyBand) * 0.35);

    // reflected objects from the deck planar reflection
    vec2 ruv = vReflUv.xy / max(vReflUv.w, 0.0001);
    ruv += vec2(sin(p.x * 3.1 + t * 1.25), sin(p.y * 2.7 - t * 1.1)) * 0.0032;
    vec4 rf = texture2D(uDeckReflection, clamp(ruv, 0.002, 0.998));
    float cover = smoothstep(0.22, 0.62, rf.a);
    vec3 obj = pow(max(rf.rgb, 0.0), vec3(1.0 / 2.2));
    float ol = dot(obj, vec3(0.299, 0.587, 0.114));
    float owarm = clamp((obj.r - obj.b) * 2.4, 0.0, 1.0);
    float q1 = step(0.36, ol), q2 = step(0.6, ol), q3 = step(0.8, ol);
    vec3 rc = mix(vec3(0.16, 0.36, 0.43), vec3(0.26, 0.56, 0.61), q1);
    rc = mix(rc, vec3(0.58, 0.82, 0.82), q2);
    rc = mix(rc, vec3(0.95, 0.98, 0.93), q3);
    rc = mix(rc, vec3(1.0, 0.9, 0.67), smoothstep(0.15, 0.42, owarm) * 0.75);
    vec3 col = mix(sky, rc, cover * 0.86);

    // bright little cloud bands drifting in the puddle
    float band = sin((p.x * 0.9 + p.y * 0.7) + t * 0.22 + sin(p.y * 1.6) * 1.2);
    col = mix(col, vec3(0.97, 1.0, 0.98), smoothstep(0.72, 0.95, band) * 0.28);

    // expanding raindrop rings
    vec2 q = p * 2.25 + vec2(1.3, 4.7);
    vec2 id = floor(q);
    vec2 fr = fract(q) - 0.5;
    float h = hash21(id + 2.2);
    vec2 off = vec2(hash21(id + 5.7), hash21(id + 9.1)) - 0.5;
    vec2 d = fr - off * 0.42;
    float r = length(d);
    float age = fract(t * (0.36 + 0.2 * h) + h * 5.0);
    float R = 0.05 + age * 0.28;
    float ring = smoothstep(0.028, 0.006, abs(r - R)) * (1.0 - age) * smoothstep(0.0, 0.1, age) * step(0.35, h);
    ring += smoothstep(0.024, 0.005, abs(r - R * 0.6)) * (1.0 - age) * 0.5 * step(0.1, age) * step(0.35, h);
    col = mix(col, vec3(0.97, 1.0, 0.98), clamp(ring * (0.45 + 0.55 * uRain) * 0.9, 0.0, 0.8));

    // tiny glints
    vec2 sg = p * vec2(4.0, 3.4) + vec2(t * 0.3, 0.0);
    vec2 sid = floor(sg);
    vec2 sf = fract(sg) - 0.5;
    float sh = hash21(sid + 8.2);
    float tw = pow(0.5 + 0.5 * sin(t * 2.6 + sh * 6.2831), 4.0);
    float glint = step(0.76, sh) * tw * smoothstep(0.075, 0.0, length(sf * vec2(1.0, 2.0)));
    col = mix(col, vec3(1.0, 0.98, 0.9), clamp(glint * 0.9, 0.0, 0.9));

    // wet dark rim around the puddle
    col = mix(col, vec3(0.28, 0.42, 0.44), rim * 0.5);
    col = mix(col, vec3(0.46, 0.58, 0.58), halo * 0.75);

    float alpha = inside * 0.86 + halo * 0.28 + rim * 0.12;
    alpha *= smoothstep(1.42, 1.12, f);
    gl_FragColor = vec4(pow(max(col, 0.0), vec3(2.2)), clamp(alpha, 0.0, 0.92));
  }
`;

function makeFoamTexture(seed) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  const rng = mulberry32(seed);
  x.clearRect(0, 0, 256, 256);
  // soft ring + frothy patches
  for (let i = 0; i < 46; i++) {
    const a = rng() * TAU, rr = 42 + rng() * 66;
    const px = 128 + Math.cos(a) * rr, py = 128 + Math.sin(a) * rr * 0.85;
    const rad = 10 + rng() * 22;
    const g = x.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, 'rgba(255,255,248,0.92)');
    g.addColorStop(0.5, 'rgba(245,255,250,0.55)');
    g.addColorStop(1, 'rgba(240,255,250,0)');
    x.fillStyle = g;
    x.beginPath(); x.arc(px, py, rad, 0, TAU); x.fill();
  }
  // lacy holes
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 18; i++) {
    const a = rng() * TAU, rr = 25 + rng() * 70;
    const px = 128 + Math.cos(a) * rr, py = 128 + Math.sin(a) * rr;
    const rad = 7 + rng() * 15;
    const g = x.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, 'rgba(0,0,0,0.7)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.beginPath(); x.arc(px, py, rad, 0, TAU); x.fill();
  }
  x.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWater(ctx) {
  const group = new THREE.Group();
  group.name = 'water';

  const col = (hex) => V3(hex);
  const shared = {
    uTime: { value: 0 },
    uRain: { value: 0.85 },
    uTextureMatrix: { value: new THREE.Matrix4() },
    uReflection: { value: null },
  };

  const waterUniforms = {
    ...shared,
    uFog: { value: col('#dcefee') },
    uFogNear: { value: 36.0 },
    uFogFar: { value: 93.0 },
    cSeaDeep: { value: col('#17748e') },
    cSeaMid: { value: col('#229cac') },
    cSeaLight: { value: col('#57c8c4') },
    cSeaPale: { value: col('#a9e9df') },
    cSeaHot: { value: col('#2fb9c0') },
    cDeep: { value: col('#0f4b69') },
    cMid: { value: col('#1f7d97') },
    cLight: { value: col('#62c3cb') },
    cPale: { value: col('#f5fffa') },
    cWarm: { value: col('#ffe0a0') },
    cCoral: { value: col('#f58f6d') },
    cFoam: { value: col('#fffdf2') },
  };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: false, depthWrite: true, depthTest: true,
  });

  function waterPlane(w, d, cx, cz, segX, segZ) {
    const g = new THREE.PlaneGeometry(w, d, segX, segZ);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, waterMat);
    m.position.set(cx, LAYOUT.waterY, cz);
    m.receiveShadow = false; m.castShadow = false;
    m.userData.noOutline = true;
    m.userData.noReflection = true;
    m.frustumCulled = false;
    return m;
  }
  // main basin + back-right bay
  const basin = waterPlane(13.58, 17.74, 4.24, 2.16, 86, 86);
  const bay = waterPlane(6.16, 4.34, 7.95, -8.86, 34, 30);
  group.add(basin, bay);

  // ---------- deck puddle field ----------
  const puddleUniforms = {
    uTime: shared.uTime,
    uRain: shared.uRain,
    uDeckMatrix: { value: new THREE.Matrix4() },
    uDeckReflection: { value: null },
  };
  const puddleMat = new THREE.ShaderMaterial({
    uniforms: puddleUniforms,
    vertexShader: PUDDLE_VERT,
    fragmentShader: PUDDLE_FRAG,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.NormalBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const pGeo = new THREE.PlaneGeometry(22, 22, 1, 1);
  pGeo.rotateX(-Math.PI / 2);
  const puddleMesh = new THREE.Mesh(pGeo, puddleMat);
  puddleMesh.position.set(0, 0.028, 0);
  puddleMesh.renderOrder = 2;
  puddleMesh.userData.noOutline = true;
  puddleMesh.userData.noReflection = true;
  puddleMesh.frustumCulled = false;
  group.add(puddleMesh);

  // ---------- water cross-section glass (front z=+11, right x=+11, back z=-11) ----------
  const cutGroup = new THREE.Group();
  cutGroup.name = 'aqua-cutaway';
  const cutUniforms = { uTime: shared.uTime };
  const cutMat = new THREE.ShaderMaterial({
    uniforms: cutUniforms, vertexShader: CUT_VERT, fragmentShader: CUT_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const cutTop = 0.0; // alias
  const waterTopY = LAYOUT.waterY;
  const bottomY = LAYOUT.baseBottom;
  const h = waterTopY - bottomY;
  function cutPanel(w, h, pos, roty) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 1, 1), cutMat);
    m.position.set(...pos);
    m.rotation.y = roty;
    m.renderOrder = 4;
    m.userData.noOutline = true;
    m.userData.noReflection = true;
    cutGroup.add(m);
    return m;
  }
  // front (x -2.5..11) faces +Z
  cutPanel(13.5, h, [4.25, (waterTopY + bottomY) / 2, 11.012], 0);
  // right (z -11..11) faces +X
  cutPanel(22.0, h, [11.012, (waterTopY + bottomY) / 2, 0], Math.PI / 2);
  // back water strip (x 4.9..11) faces -Z
  cutPanel(6.1, h, [7.95, (waterTopY + bottomY) / 2, -11.012], Math.PI);

  // crisp aqua rim along the top edge + front corner of the cut-away water volume
  const rimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#d9fff7'), toneMapped: false });
  function rim(w, hh, d, pos) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), rimMat);
    m.position.set(...pos);
    m.userData.noOutline = true; m.userData.noReflection = true;
    cutGroup.add(m);
    return m;
  }
  const rimY = LAYOUT.waterY + 0.012;
  // front top edge
  rim(13.56, 0.045, 0.055, [4.24, rimY, 11.02]);
  // right top edge
  rim(0.055, 0.045, 22.06, [11.02, rimY, 0]);
  // corner post and left-front seam
  rim(0.07, 2.80, 0.07, [11.03, (waterTopY + bottomY) / 2, 11.03]);
  rim(0.05, 2.80, 0.05, [-2.5, (waterTopY + bottomY) / 2, 11.02]);
  // bottom soft teal rim
  rim(13.56, 0.05, 0.06, [4.24, bottomY + 0.035, 11.02]);
  rim(0.06, 0.05, 22.06, [11.02, bottomY + 0.035, 0]);
  // small bright ticks where the waterline hits the cut
  rim(0.10, 0.08, 0.08, [-2.45, rimY, 11.03]);
  rim(0.08, 0.20, 0.08, [11.03, rimY - 0.02, -11.03]);
  group.add(cutGroup);

  // ---------- foam patches around tetrapods, breakwater & slipway ----------
  const foamLayer = new THREE.Group();
  foamLayer.name = 'foam';
  const foamSpecs = [
    [9.5, 9.55, 2.6, 0.0, 2.4, 0.68], [8.72, 9.88, 1.8, 1.4, 2.9, 0.56], [10.02, 8.62, 1.85, 2.3, 2.1, 0.58],
    [9.2, 8.72, 1.4, 3.1, 2.6, 0.4], [9.55, -9.98, 1.9, 4.2, 2.8, 0.44], [6.78, -8.8, 1.55, 5.1, 2.2, 0.42],
    [7.65, -7.72, 1.35, 0.8, 2.5, 0.38], [7.3, -6.1, 1.6, 2.0, 2.3, 0.4], [5.2, -4.55, 1.5, 3.7, 2.7, 0.38],
    [10.05, -10.05, 1.8, 4.9, 2.2, 0.38], [10.55, -8.4, 1.25, 1.9, 2.8, 0.3], [-1.96, 10.55, 1.2, 0.6, 2.4, 0.42],
    [-1.02, 3.95, 1.15, 2.9, 2.2, 0.36], [4.88, -5.5, 1.3, 4.1, 2.6, 0.4],
  ];
  const foamMats = [];
  for (let i = 0; i < foamSpecs.length; i++) {
    const [x, z, sc, ph, sp, op] = foamSpecs[i];
    const tex = makeFoamTexture(100 + i * 17);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: op, depthWrite: false, color: new THREE.Color('#fbfffa'), toneMapped: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = i * 1.73;
    m.position.set(x, LAYOUT.waterY + 0.035, z);
    m.scale.set(sc, sc, 1);
    m.renderOrder = 3;
    m.layers.set(2);
    m.userData.noOutline = true;
    foamLayer.add(m);
    foamMats.push({ m, sc, ph, sp, op, baseRot: i * 1.73 });
  }
  group.add(foamLayer);

  // a few soft foam "puffs" (toon cel bubbles) between the tetrapods
  const puffGroup = new THREE.Group();
  const puffMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#f7fff8'), transparent: true, opacity: 0.86, depthWrite: false, toneMapped: false });
  const puffSpecs = [[9.38, 9.46, 0.3, 0.14], [9.82, 9.18, 0.24, 0.11], [8.98, 9.72, 0.22, 0.1], [9.81, -9.86, 0.24, 0.11], [6.68, -8.68, 0.2, 0.1], [7.46, -6.56, 0.2, 0.1], [10.0, 8.46, 0.22, 0.1]];
  const puffs = [];
  for (const [x, z, r, ph] of puffSpecs) {
    const g = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(r * (0.55 + k * 0.2), 10, 7), puffMat);
      s.position.set((k - 1) * r * 0.7, 0, (k % 2) * r * 0.28);
      s.scale.y = 0.62;
      g.add(s);
    }
    g.position.set(x, LAYOUT.waterY + 0.03, z);
    g.layers.set(2);
    g.userData.noOutline = true;
    puffGroup.add(g);
    puffs.push({ g, ph, r });
  }
  group.add(puffGroup);

  function update(t, dt, env) {
    const rain = env && env.rain !== undefined ? env.rain : 0.85;
    shared.uTime.value = t;
    shared.uRain.value = rain;
    for (const f of foamMats) {
      const s = f.sc * (1 + 0.055 * Math.sin(t * 1.15 + f.ph) + 0.02 * Math.sin(t * 2.2 + f.ph * 2.0));
      f.m.scale.set(s, s, 1);
      f.m.rotation.z = f.baseRot + 0.07 * Math.sin(t * 0.43 + f.ph);
      f.m.material.opacity = f.op * (0.78 + 0.22 * Math.sin(t * 0.9 + f.ph * 1.7));
    }
    for (const p of puffs) {
      const k = 1 + 0.22 * Math.sin(t * 1.7 + p.ph * 3.0);
      p.g.scale.set(k, 0.8 + 0.25 * Math.sin(t * 2.1 + p.ph), k);
      p.g.position.y = LAYOUT.waterY + 0.02 + 0.025 * Math.sin(t * 1.4 + p.ph);
    }
  }

  return {
    group, update,
    waterMesh: basin, // hidden as a whole object: basin + bay share material; hide both explicitly below
    surfaceMeshes: [basin, bay],
    puddleMesh,
    cutGroup, cutMesh: cutGroup,
    cutMat, cutUniforms,
    foamLayer, sparkleLayer: puffGroup,
    waterUniforms, puddleUniforms,
    waterMat, puddleMat,
  };
}

export default { createWater };
