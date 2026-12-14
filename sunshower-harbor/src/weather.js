/* ------------------------------------------------------------------ *
 *  潮見港 · weather.js  —  sun-shower atmosphere (skyweaver)
 *
 *  Everything in this module lives on layer 2 (set recursively on the
 *  whole group) so the lead's main camera sees it in the beauty pass
 *  while the planar reflections (layers.set(0)) and the ink-outline
 *  normal pass (camera.layers.set(0)) ignore it.
 *
 *  The beauty pass renders into a linear HalfFloat target with
 *  NoToneMapping, and the lead's composite does the filmic/pastel
 *  curve + sRGB itself.  Every custom shader here therefore outputs
 *  RAW LINEAR HDR (no tonemapping / colorspace chunks).
 *
 *  Sections
 *    1. sky dome (world-space gradient + warm-gold halo + watercolour wisps)
 *    2. painterly cloud clusters  (instanced billboards, wrapped drift)
 *    3. golden rain               (instanced view-space ribbons, 1320 drops)
 *    4. light shafts + dust motes (billboarded additive ribbons, -SUN_DIR)
 *    5. low mist                  (instanced billboards over far/right water)
 *    6. watercolour rainbow       (camera-facing arc, env.event.rainbow)
 *    7. lighthouse beam + halo    (env.event.lighthouse)
 * ------------------------------------------------------------------ */
import * as THREE from 'three';
import { SUN_POS, SUN_DIR, LAYOUT, mulberry32, clamp, lerp, smoothstep } from './core.js';

const LAYER = 2;
const TAU = Math.PI * 2;
const SUN = new THREE.Vector3(...SUN_POS).normalize();
const NEG_SUN = SUN.clone().negate();          // beam / rain travel direction (down, +X, -Z)
const WORLD_UP = new THREE.Vector3(0, 1, 0);

/* ------------------------------ tiny helpers ------------------------------ */

function setLayer2(root) {
  root.layers.set(LAYER);
  root.traverse((o) => {
    o.layers.set(LAYER);
    o.userData.noOutline = true;
    o.userData.noReflection = true;
  });
  return root;
}

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (v) => clamp(v, 0, 1);
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** a gentle deterministic 0..1 "passing cloud" envelope used to pulse the shafts */
function slowCloudNoise(t) {
  return 0.5 + 0.26 * Math.sin(t * 0.29 + 0.7) + 0.15 * Math.sin(t * 0.53 + 2.1) + 0.09 * Math.sin(t * 0.13 + 4.0);
}

/* ------------------------------- GLSL shares ------------------------------ */

const GLSL_NOISE = `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm2(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      s += a * vnoise(p);
      p = p * 2.03 + vec2(13.7, 7.1);
      a *= 0.5;
    }
    return s;
  }
`;

/* ========================================================================== *
 *  1 · SKY DOME
 *  A camera-following back-side sphere.  Shader colours are hand-tuned in
 *  linear HDR for the lead's composite (1-exp(-c*1.26) curve + pastel grade):
 *  the top of the default frame reads pale aqua-cyan, the band under it melts
 *  to a luminous milky-warm horizon, and a warm-gold halo warms the upper-left.
 * ========================================================================== */

const SKY_VERT = `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const SKY_FRAG = `
  precision highp float;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uGlowDir;
  uniform vec3 cAqua, cZenith, cHorizon, cWarm, cGoldSky, cGold, cPeach, cMist, cLilac;
  varying vec3 vDir;
  ${GLSL_NOISE}
  void main() {
    vec3 d = normalize(vDir);
    float e = d.y;
    float az = atan(d.z, d.x);

    // ---- luminous gradient: warm low glow -> milky horizon -> aqua -> cyan zenith
    vec3 col = mix(cWarm, cHorizon, smoothstep(-0.78, -0.44, e));
    float tA = smoothstep(-0.44, -0.075, e);
    col = mix(col, cAqua, tA);
    col = mix(col, cZenith, smoothstep(0.14, 0.80, e));

    // ---- slow watercolour cloud washes (azimuth / elevation flow)
    vec2 q = vec2(az * 2.05, e * 7.6);
    q.x += uTime * 0.0062;
    vec2 w = vec2(fbm2(q * 0.82 + vec2(0.0, 3.2)), fbm2(q * 0.82 + vec2(7.4, 1.1) + uTime * 0.0026));
    float wisp = fbm2(q * 1.12 + w * 1.32 + vec2(uTime * 0.011, 0.0));
    float wispMask = smoothstep(0.42, 0.78, wisp);
    float fine = fbm2(q * 2.55 + w * 1.7 + vec2(uTime * 0.018, 1.3));
    float fineMask = smoothstep(0.50, 0.82, fine);
    vec3 washTint = mix(cMist, cLilac, smoothstep(-0.24, -0.52, e) * 0.55);
    col = mix(col, washTint, wispMask * 0.24 + fineMask * 0.075);

    // ---- warm-gold halo: the upper-left sky tints toward a golden cream (mix keeps it
    //      from blowing out in the lead's high-key curve), plus a small additive gold lift.
    float sd = dot(d, uSunDir);
    float wrapSun = pow(clamp(sd * 0.5 + 0.5, 0.0, 1.0), 2.15);
    float gd = max(dot(d, uGlowDir), 0.0);
    float haloWide = pow(gd, 7.0);
    float haloCore = pow(gd, 26.0);
    float goldMask = clamp(haloWide * 0.62 + haloCore * 0.42 + wrapSun * 0.14, 0.0, 1.0);
    col = mix(col, cGoldSky, goldMask * 0.86);
    col += cGold * (wrapSun * 0.045 + haloWide * 0.09 + haloCore * 0.10);

    // true sun halo (only visible when the camera orbits up-left toward the sun)
    col += cPeach * (pow(max(sd, 0.0), 6.0) * 0.40 + pow(max(sd, 0.0), 40.0) * 0.9);

    // ---- thin luminous milky band hugging the horizon + soft peach low wash
    float band = exp(-pow((e + 0.35) / 0.11, 2.0));
    col += cMist * band * 0.07;
    float lowAz = pow(clamp(dot(normalize(d.xz + vec2(1e-5)), normalize(uSunDir.xz + vec2(1e-5))) * 0.5 + 0.5, 0.0, 1.0), 3.0);
    col += cPeach * lowAz * smoothstep(-0.10, -0.42, e) * 0.07;

    // ---- fine paper tooth so the big gradient never bands
    float tooth = hash21(floor(gl_FragCoord.xy * 0.71));
    col *= 0.992 + 0.016 * tooth;
    col += (hash21(gl_FragCoord.xy * 1.37 + 3.1) - 0.5) * 0.006;

    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

const SKY_COLORS = {
  // Linear HDR values tuned against the lead's composite (bloom + 1-exp(-c*1.26)
  // + pastel grade + sun wash): the top band resolves to a pale aqua-cyan
  // (~#c9edf0) on the centre/right and a warm golden cream in the upper-left
  // halo; below it the sky melts into a luminous milky-warm horizon (~#f8f3e4).
  cAqua:    [0.58, 1.22, 1.44],
  cZenith:  [0.50, 1.20, 1.56],
  cHorizon: [1.10, 1.02, 0.88],
  cWarm:    [1.18, 0.94, 0.68],
  cGoldSky: [1.22, 0.86, 0.46],
  cGold:    [1.00, 0.70, 0.34],
  cPeach:   [1.00, 0.58, 0.30],
  cMist:    [1.46, 1.40, 1.20],
  cLilac:   [0.98, 1.02, 1.30],
};

function glowDirForCamera(camera) {
  const f = new THREE.Vector3();
  if (camera && camera.isCamera) {
    camera.updateMatrixWorld(true);
    camera.getWorldDirection(f);
    const r = new THREE.Vector3().crossVectors(f, WORLD_UP).normalize();
    const u = new THREE.Vector3().crossVectors(r, f).normalize();
    // direction of a point in the upper-left of the frame, pulled slightly toward the true sun
    const tl = new THREE.Vector3().copy(f).addScaledVector(r, -0.28).addScaledVector(u, 0.26).normalize();
    return tl.multiplyScalar(0.80).addScaledVector(f, 0.20).addScaledVector(SUN, 0.08).normalize();
  }
  return new THREE.Vector3(-0.756, -0.14, -0.64).normalize();
}

/* ========================================================================== *
 *  2 · PAINTERLY CLOUD ATLAS + MIST ATLAS  (generated canvas textures)
 * ========================================================================== */

function paintPuff(g, x, y, rx, ry, rgb, a, mid = 0.5) {
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  gr.addColorStop(0.0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')');
  gr.addColorStop(mid, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (a * 0.74) + ')');
  gr.addColorStop(0.82, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (a * 0.2) + ')');
  gr.addColorStop(1.0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, 1, 0, TAU);
  g.fill();
  g.restore();
}

/** Soft watercolour grain pass: mild alpha + value tooth on already-painted pixels. */
function toothPixels(g, w, h, strength = 1) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = d[i + 3];
      if (a < 2) continue;
      const h1 = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const h2 = Math.sin(x * 0.37 + y * 0.71 + 4.2) * 15731.743;
      const n = h1 - Math.floor(h1);
      const m = h2 - Math.floor(h2);
      const k = 1 + strength * ((n * 0.6 + m * 0.4 - 0.5) * 0.34);
      d[i + 3] = Math.max(0, Math.min(255, a * k));
      const v = 1 + strength * ((n - 0.5) * 0.05);
      d[i] = Math.min(255, d[i] * v);
      d[i + 1] = Math.min(255, d[i + 1] * v);
      d[i + 2] = Math.min(255, d[i + 2] * v);
    }
  }
  g.putImageData(img, 0, 0);
}

function makeCloudAtlas() {
  const W = 1024, H = 512, CW = W / 2, CH = H / 2;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, W, H);

  // Four painterly cumulus shapes.  Each cell is built bottom-up as:
  //   lilac-blue underbody → soft cream mass → low cream belly → bright crown lobes
  //   → warm peach-white sunlit rims → cool shadow breaths → trailing watercolour wisps.
  const params = [
    { seed: 1103, spread: 0.62, lobes: 11, dome: 0.22, wisp: 7 },  // 0 broad cumulus bank
    { seed: 2219, spread: 0.68, lobes: 9, dome: 0.16, wisp: 9 },   // 1 long, low, wispy
    { seed: 3307, spread: 0.50, lobes: 8, dome: 0.27, wisp: 5 },   // 2 tall two-lobed cloud
    { seed: 4409, spread: 0.64, lobes: 10, dome: 0.19, wisp: 8 },  // 3 scattered soft cluster
  ];
  const cream = [255, 251, 240];
  const creamBright = [255, 253, 246];
  const creamShadow = [226, 228, 240];
  const lilac = [156, 174, 218];
  const lilacDeep = [178, 192, 228];
  const sunlit = [255, 240, 212];

  for (let ci = 0; ci < 4; ci++) {
    const P = params[ci];
    const rng = mulberry32(P.seed);
    const ox = (ci % 2) * CW, oy = Math.floor(ci / 2) * CH;
    const cx = ox + CW * 0.5, baseY = oy + CH * 0.64, cw = CW, ch = CH;

    // (a) lilac-blue underbody: flat soft puffs sitting low and wide
    for (let i = 0; i < 8; i++) {
      const t = (i / 7 - 0.5) * 2;
      const x = cx + t * cw * P.spread * 0.40 + (rng() - 0.5) * cw * 0.04;
      const y = baseY + ch * (0.045 + rng() * 0.035) + t * t * ch * 0.04;
      const rx = cw * (0.10 + rng() * 0.07) * (1 - Math.abs(t) * 0.30);
      const ry = ch * (0.085 + rng() * 0.04);
      paintPuff(g, x, y, rx, ry, i % 3 === 0 ? lilacDeep : lilac, 0.58);
    }
    // (b) soft cream mass: big overlapping lobes on a dome
    for (let i = 0; i < P.lobes; i++) {
      const t = i / (P.lobes - 1) * 2 - 1;
      const dome = Math.pow(Math.max(0, 1 - t * t), 0.65);
      const x = cx + t * cw * P.spread * 0.40 + (rng() - 0.5) * cw * 0.03;
      const r = cw * (0.085 + 0.050 * dome + rng() * 0.022);
      const y = baseY - r * 0.30 - dome * ch * P.dome * (0.75 + rng() * 0.35);
      paintPuff(g, x, y, r * 1.05, r * (0.80 + rng() * 0.12), cream, 0.94, 0.52);
    }
    // (c) low cream belly puffs: cover the top of the lilac so only the bottom fringe stays blue
    for (let i = 0; i < 7; i++) {
      const t = (i / 6 - 0.5) * 2;
      const x = cx + t * cw * P.spread * 0.38 + (rng() - 0.5) * cw * 0.05;
      const y = baseY - ch * (0.012 + rng() * 0.022);
      const rx = cw * (0.085 + rng() * 0.045) * (1 - Math.abs(t) * 0.22);
      const ry = ch * (0.055 + rng() * 0.03);
      paintPuff(g, x, y, rx, ry, i % 4 === 0 ? creamShadow : cream, i % 4 === 0 ? 0.5 : 0.86, 0.52);
    }
    // (d) bright crown lobes (purest cream), clustered toward the tallest part
    for (let i = 0; i < 9; i++) {
      const t = (rng() - 0.5) * 0.95;
      const x = cx + t * cw * P.spread * 0.70;
      const dome = Math.pow(Math.max(0, 1 - t * t), 0.6);
      const y = baseY - ch * (0.13 + dome * P.dome * (0.7 + rng() * 0.35));
      const r = cw * (0.038 + rng() * 0.036) * (0.7 + dome * 0.55);
      paintPuff(g, x, y, r * 1.15, r * 0.86, creamBright, 0.78, 0.5);
    }
    // (e) warm peach-white sunlit rims on the upper-left of the lobes
    for (let i = 0; i < 8; i++) {
      const t = (rng() - 0.72) * 0.95;
      const x = cx + t * cw * P.spread * 0.65;
      const dome = Math.pow(Math.max(0, 1 - t * t), 0.6);
      const y = baseY - ch * (0.16 + dome * P.dome * (0.75 + rng() * 0.25));
      const r = cw * (0.038 + rng() * 0.038) * (0.7 + dome * 0.5);
      paintPuff(g, x, y, r * 1.2, r * 0.72, sunlit, 0.52, 0.5);
    }
    // (f) soft cool shadow breaths in the lower-right of the body
    for (let i = 0; i < 5; i++) {
      const x = cx + cw * (0.06 + rng() * 0.26);
      const y = baseY - ch * (0.04 + rng() * 0.07);
      paintPuff(g, x, y, cw * (0.07 + rng() * 0.05), ch * (0.04 + rng() * 0.03), [196, 202, 232], 0.24);
    }
    // (g) trailing watercolour wisps: feathery tails at both ends
    for (let i = 0; i < P.wisp; i++) {
      const side = rng() < 0.65 ? 1 : -1;
      const x = cx + side * cw * (0.20 + rng() * 0.20);
      const y = baseY - ch * (0.025 + rng() * 0.17);
      const rx = cw * (0.075 + rng() * 0.11);
      const ry = ch * (0.020 + rng() * 0.036);
      paintPuff(g, x, y, rx, ry, [255, 249, 238], 0.30, 0.5);
    }
  }
  toothPixels(g, W, H, 1.0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeMistAtlas() {
  const W = 512, H = 256, CW = W / 2, CH = H / 2;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, W, H);
  const seeds = [5101, 6229, 7331, 8447];
  for (let ci = 0; ci < 4; ci++) {
    const rng = mulberry32(seeds[ci]);
    const ox = (ci % 2) * CW, oy = Math.floor(ci / 2) * CH;
    const cx = ox + CW * 0.5, cy = oy + CH * 0.52;
    for (let i = 0; i < 9; i++) {
      const t = (rng() - 0.5) * 2;
      const x = cx + t * CW * 0.26;
      const y = cy + (rng() - 0.5) * CH * 0.26 + t * t * CH * 0.05;
      const rx = CW * (0.16 + rng() * 0.14) * (1 - Math.abs(t) * 0.30);
      const ry = CH * (0.10 + rng() * 0.075);
      const rgb = rng() < 0.3 ? [232, 236, 244] : [255, 247, 232];
      paintPuff(g, x, y, rx, ry, rgb, 0.34 + rng() * 0.14, 0.46);
    }
    for (let i = 0; i < 4; i++) {
      const x = cx + (rng() - 0.5) * CW * 0.42;
      const y = cy - CH * (0.10 + rng() * 0.08);
      paintPuff(g, x, y, CW * (0.13 + rng() * 0.10), CH * (0.035 + rng() * 0.03), [255, 250, 238], 0.26);
    }
  }
  toothPixels(g, W, H, 0.8);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------- instanced billboard field (clouds & mist) ------------ */

const BB_VERT = `
  attribute vec3 aPos;
  attribute vec2 aSize;
  attribute vec4 aData;   // cell, flipX, driftSpeed, phase
  attribute vec4 aTint;   // opacity, warm, bobAmp, roll
  uniform float uTime, uWrapMin, uWrapMax, uEdgeFade;
  varying vec2 vUv;
  varying vec4 vTint;
  varying vec4 vData;
  varying float vFade;
  void main() {
    vUv = uv;
    vTint = aTint;
    vData = aData;
    float range = uWrapMax - uWrapMin;
    float x = mod(aPos.x - uWrapMin + aData.z * uTime, range) + uWrapMin;
    float edge = 1.0;
    if (uEdgeFade > 0.001) {
      float dxw = min(x - uWrapMin, uWrapMax - x);
      edge = smoothstep(0.0, uEdgeFade, dxw);
    }
    vFade = edge;
    float y = aPos.y + sin(uTime * 0.085 + aData.w * 6.2831) * aTint.z;
    float c = cos(aTint.w), s = sin(aTint.w);
    vec2 cr = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
    vec4 mv = viewMatrix * vec4(x, y, aPos.z, 1.0);
    mv.xy += cr * aSize;
    gl_Position = projectionMatrix * mv;
  }
`;

const BB_FRAG = `
  precision highp float;
  uniform sampler2D uAtlas;
  uniform float uTime, uBrightness, uWarm, uOpacity, uEdgeInset;
  uniform vec3 uWarmTint;
  uniform vec2 uGrid;
  varying vec2 vUv;
  varying vec4 vTint;
  varying vec4 vData;
  varying float vFade;
  void main() {
    float cell = vData.x;
    vec2 cid = vec2(mod(cell, uGrid.x), floor(cell / uGrid.x));
    vec2 luv = vUv;
    if (vData.y > 0.5) luv.x = 1.0 - luv.x;
    vec2 auv = (cid + clamp(luv, 0.012, 0.988)) / uGrid;
    vec4 t = texture2D(uAtlas, auv);
    float inset = uEdgeInset;
    float edge = smoothstep(0.0, inset, vUv.x) * smoothstep(1.0, 1.0 - inset, vUv.x)
               * smoothstep(0.0, inset * 1.4, vUv.y) * smoothstep(1.0, 1.0 - inset * 1.4, vUv.y);
    float a = t.a * vTint.x * uOpacity * vFade * edge;
    if (a < 0.003) discard;
    // slow interior breathing so the painted clusters feel alive
    float breathe = 0.95 + 0.05 * sin(uTime * 0.19 + cell * 2.1 + luv.x * 2.0);
    vec3 col = t.rgb * uBrightness * breathe;
    // warm peach wash on the sun-facing clusters / upper-left rims
    col = mix(col, col * uWarmTint, clamp(vTint.y, 0.0, 1.0) * uWarm);
    gl_FragColor = vec4(col, a);
  }
`;

function makeBillboardField({ atlas, items, grid = [2, 2], wrapMin, wrapMax, edgeFade = 0, brightness = 1, warm = 0.6, opacity = 1, warmTint = [1.08, 0.985, 0.86], edgeInset = 0.05, renderOrder = 10 }) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  const n = items.length;
  const aPos = new Float32Array(n * 3);
  const aSize = new Float32Array(n * 2);
  const aData = new Float32Array(n * 4);
  const aTint = new Float32Array(n * 4);
  items.forEach((it, i) => {
    aPos.set([it.x, it.y, it.z], i * 3);
    aSize.set([it.w, it.h], i * 2);
    aData.set([it.cell ?? 0, it.flip ? 1 : 0, it.speed ?? 0.1, it.phase ?? ((i * 0.6180339) % 1)], i * 4);
    aTint.set([it.opacity ?? 1, it.warm ?? 0.4, it.bob ?? 0.2, it.roll ?? 0], i * 4);
  });
  geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 3));
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(aSize, 2));
  geo.setAttribute('aData', new THREE.InstancedBufferAttribute(aData, 4));
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(aTint, 4));
  geo.instanceCount = n;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: atlas },
      uTime: { value: 0 },
      uWrapMin: { value: wrapMin },
      uWrapMax: { value: wrapMax },
      uEdgeFade: { value: edgeFade },
      uGrid: { value: new THREE.Vector2(grid[0], grid[1]) },
      uBrightness: { value: brightness },
      uWarm: { value: warm },
      uOpacity: { value: opacity },
      uWarmTint: { value: new THREE.Vector3(...warmTint) },
      uEdgeInset: { value: edgeInset },
    },
    vertexShader: BB_VERT,
    fragmentShader: BB_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'billboard-field';
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  mesh.userData.noOutline = true;
  mesh.userData.noReflection = true;
  return { mesh, mat };
}

/* ========================================================================== *
 *  3 · GOLDEN RAIN  (instanced view-space ribbons)
 *  Drops live in x,z∈[-13,13], y∈[0,13]; they fall along the sun-shaft slant
 *  (+X, -Z, down) and wrap.  Density follows env.rain through a per-drop
 *  threshold so the lull thins the rain seamlessly.  Normal blending keeps
 *  the warm-gold dashes readable against both the milky sky and the roofs;
 *  a small dedicated set of bigger drops sits in the near field for depth.
 * ========================================================================== */

const RAIN_VERT = `
  attribute vec3 aOrigin;
  attribute vec4 aMotion;   // fallSpeed, length, width, densityThreshold
  attribute vec4 aLook;     // slantFactor, alphaMul, hue(0 gold..1 warm white), phase
  uniform float uTime, uRain, uGust, uAlpha, uWrapHalf, uTop;
  varying vec2 vCorner;
  varying float vVis;
  varying float vHue;
  varying float vTwinkle;
  void main() {
    vCorner = position.xy;
    float gustK = mix(0.74, 1.24, clamp((uGust - 0.55) / 0.70, 0.0, 1.0));
    vec2 slant = vec2(0.50, -0.33) * aLook.x * gustK;
    float fall = uTime * aMotion.x;
    float y = mod(aOrigin.y - fall, uTop);
    float x = mod(aOrigin.x + slant.x * fall + uWrapHalf, 2.0 * uWrapHalf) - uWrapHalf;
    float z = mod(aOrigin.z + slant.y * fall + uWrapHalf, 2.0 * uWrapHalf) - uWrapHalf;

    // smooth fade boundaries: never pop at the ground / top / volume edges
    float fadeY = smoothstep(0.05, 1.25, y) * (1.0 - smoothstep(uTop - 2.2, uTop - 0.2, y));
    float fadeX = 1.0 - smoothstep(uWrapHalf - 2.2, uWrapHalf - 0.25, abs(x));
    float fadeZ = 1.0 - smoothstep(uWrapHalf - 2.2, uWrapHalf - 0.25, abs(z));
    // per-drop density threshold: env.rain 1 = all drops, 0.15 ≈ the lushest 15 %
    float vis = smoothstep(aMotion.w - 0.11, aMotion.w + 0.02, uRain);
    vVis = vis * fadeY * fadeX * fadeZ * aLook.y * uAlpha * (0.72 + 0.28 * uRain);
    vHue = aLook.z;
    vTwinkle = 0.80 + 0.20 * sin(uTime * (0.9 + aLook.w * 1.1) + aLook.w * 21.0);

    // billboard ribbon aligned with the projected fall direction (view space)
    vec4 vc = viewMatrix * vec4(x, y, z, 1.0);
    vec3 vel = vec3(slant.x * aMotion.x, -aMotion.x, slant.y * aMotion.x);
    vec3 vv = (viewMatrix * vec4(vel, 0.0)).xyz;
    vec2 dir = normalize(vv.xy + vec2(1e-4, -1e-4));
    vec2 perp = vec2(-dir.y, dir.x);
    vec2 offs = perp * position.x * aMotion.z * 0.5 + dir * position.y * aMotion.y * 0.5;
    vc.xy += offs;
    gl_Position = projectionMatrix * vc;
  }
`;

const RAIN_FRAG = `
  precision highp float;
  uniform vec3 uGold, uWhite;
  varying vec2 vCorner;
  varying float vVis;
  varying float vHue;
  varying float vTwinkle;
  void main() {
    float u = vCorner.x;      // -1..1 across the ribbon
    float v = vCorner.y;      // -1 tail .. +1 head (towards the fall direction)
    float core = exp(-u * u * 4.2);
    float halo = exp(-u * u * 1.15) * 0.34;
    float along = smoothstep(-1.0, 0.25, v) * (1.0 - smoothstep(0.62, 1.0, v));
    float a = vVis * vTwinkle * along * (core * 0.94 + halo);
    if (a < 0.004) discard;
    vec3 col = mix(uGold, uWhite, clamp(vHue, 0.0, 1.0));
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  }
`;

const RAIN_COLORS = {
  gold:  [1.60, 1.02, 0.48],    // linear HDR warm gold
  white: [1.78, 1.60, 1.24],    // warm white glare
};

/* ========================================================================== *
 *  4 · LIGHT SHAFTS  (billboarded additive ribbons along -SUN_DIR)
 * ========================================================================== */

const BEAM_VERT = `
  varying vec2 vUv;
  varying float vCamDist;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vCamDist = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const BEAM_FRAG = `
  precision highp float;
  uniform vec3 uColor;
  uniform float uTime, uSeed, uIntensity, uTaper, uFadeIn, uFadeOut, uCore, uBreakup, uStream, uWide;
  varying vec2 vUv;
  varying float vCamDist;
  ${GLSL_NOISE}
  void main() {
    float s = vUv.x * 2.0 - 1.0;
    float v = vUv.y;                       // 0 at the source, 1 at the far end
    float wScale = mix(uTaper, 1.0, smoothstep(0.0, 1.0, v));
    float sc = s / max(wScale, 0.02);
    float halo = exp(-sc * sc * uWide);
    float core = exp(-sc * sc * (uWide * 4.4));
    float edge = smoothstep(1.0, 0.62, abs(s));
    float envA = smoothstep(0.0, uFadeIn, v);
    float envB = 1.0 - smoothstep(uFadeOut, 1.0, v);
    float env = envA * envB;
    // slow drifting "passing cloud" breakup along the beam (never flickers fast)
    float n1 = vnoise(vec2(v * 4.2 - uTime * 0.055 * uStream + uSeed, sc * 0.7 + uSeed * 1.7));
    float n2 = vnoise(vec2(v * 9.5 - uTime * 0.10 * uStream + uSeed *2.3, sc * 1.6 + 4.0));
    float n = n1 * 0.62 + n2 * 0.38;
    float streak = 1.0 - uBreakup * (0.6 - 0.6 * smoothstep(0.28, 0.78, n));
    float profile = (halo * (1.0 - uCore) + core * uCore) * edge * env * streak;
    profile *= mix(0.62, 1.0, wScale);
    // soft near-camera fade: if the viewer flies into a shaft it melts away instead of becoming a bright bar
    profile *= smoothstep(3.0, 10.5, vCamDist);
    gl_FragColor = vec4(uColor * profile * uIntensity, 1.0);
  }
`;

/* ------------------------------ beam definitions ------------------------------ */

function buildBeams() {
  const mk = (o) => {
    const start = o.start.clone();
    const end = o.end ? o.end.clone() : start.clone().addScaledVector(NEG_SUN, o.len);
    return {
      name: o.name || 'beam',
      start, end,
      width: o.width,
      color: new THREE.Color().setRGB(...o.color),
      intensity: o.intensity,
      taper: o.taper ?? 1.0,
      fadeIn: o.fadeIn ?? 0.12,
      fadeOut: o.fadeOut ?? 0.58,
      core: o.core ?? 0.42,
      wide: o.wide ?? 2.6,
      breakup: o.breakup ?? 0.28,
      stream: o.stream ?? 1.0,
      seed: o.seed ?? 1.0,
      order: o.order ?? 16,
      kind: o.kind || 'sky',
    };
  };
  const skyGold = [1.0, 0.86, 0.62];
  const warmGold = [1.0, 0.83, 0.54];
  const boatGold = [1.0, 0.89, 0.66];
  const list = [];

  /* (a) three big, very soft sky shafts crossing the basin (all parallel to -SUN_DIR) */
  list.push(mk({ name: 'sky-A', start: V3(-10.5, 18.5, 6.0), len: 24.4, width: 7.6, color: skyGold, intensity: 0.34, core: 0.25, fadeIn: 0.10, fadeOut: 0.58, breakup: 0.38, seed: 1.3 }));
  list.push(mk({ name: 'sky-B', start: V3(-4.0, 16.5, 13.0), len: 21.6, width: 6.8, color: skyGold, intensity: 0.25, core: 0.22, fadeIn: 0.12, fadeOut: 0.56, breakup: 0.40, seed: 2.7 }));
  list.push(mk({ name: 'sky-C', start: V3(-2.0, 17.5, 0.5), len: 22.8, width: 7.0, color: skyGold, intensity: 0.31, core: 0.26, fadeIn: 0.10, fadeOut: 0.58, breakup: 0.36, seed: 4.1 }));

  /* (b1) warehouse +Z high window x[-7.00,-6.30], y[1.68,2.34] and the open side hatch x[-6.20,-4.25], y[0.86,2.46] */
  list.push(mk({ name: 'wh-sheet', start: V3(-5.48, 2.02, -5.40), len: 2.95, width: 3.0, color: warmGold, intensity: 0.34, core: 0.22, fadeIn: 0.10, fadeOut: 0.48, breakup: 0.20, seed: 5.2, kind: 'interior' }));
  list.push(mk({ name: 'wh-1', start: V3(-6.65, 2.01, -5.40), len: 2.95, width: 0.80, color: warmGold, intensity: 1.45, core: 0.58, fadeIn: 0.08, fadeOut: 0.46, breakup: 0.20, seed: 6.1, kind: 'interior' }));
  list.push(mk({ name: 'wh-2', start: V3(-5.42, 1.95, -5.40), len: 3.0, width: 1.72, color: warmGold, intensity: 0.62, core: 0.50, fadeIn: 0.08, fadeOut: 0.46, breakup: 0.22, seed: 6.7, kind: 'interior' }));
  list.push(mk({ name: 'wh-3', start: V3(-4.68, 1.64, -5.40), len: 2.55, width: 0.95, color: warmGold, intensity: 1.18, core: 0.56, fadeIn: 0.08, fadeOut: 0.46, breakup: 0.20, seed: 7.3, kind: 'interior' }));

  /* (b2) waiting room front glass (+Z at z ≈ -7.5): one wide soft beam + a slim core */
  list.push(mk({ name: 'wait-wide', start: V3(-0.82, 2.02, -7.44), len: 2.60, width: 2.45, color: warmGold, intensity: 0.62, core: 0.30, fadeIn: 0.08, fadeOut: 0.46, breakup: 0.18, seed: 8.4, kind: 'interior' }));
  list.push(mk({ name: 'wait-core', start: V3(-0.45, 1.88, -7.42), len: 2.25, width: 0.85, color: warmGold, intensity: 1.08, core: 0.58, fadeIn: 0.08, fadeOut: 0.46, breakup: 0.18, seed: 8.9, kind: 'interior' }));

  /* (c) soft shafts around boat A (0.2, 7.2) and boat C (0.92, -0.35), down to their decks */
  list.push(mk({ name: 'boatA-wide', start: V3(-0.35, 3.55, 8.10), len: 3.45, width: 2.25, color: boatGold, intensity: 0.42, core: 0.34, fadeIn: 0.14, fadeOut: 0.55, breakup: 0.34, seed: 9.4, kind: 'boat' }));
  list.push(mk({ name: 'boatA-core', start: V3(0.18, 3.15, 7.75), len: 2.70, width: 0.85, color: boatGold, intensity: 0.62, core: 0.50, fadeIn: 0.14, fadeOut: 0.55, breakup: 0.32, seed: 9.9, kind: 'boat' }));
  list.push(mk({ name: 'boatC-wide', start: V3(0.10, 4.50, 0.70), len: 4.45, width: 2.35, color: boatGold, intensity: 0.40, core: 0.34, fadeIn: 0.14, fadeOut: 0.55, breakup: 0.34, seed: 10.3, kind: 'boat' }));
  list.push(mk({ name: 'boatC-core', start: V3(0.68, 4.15, 0.30), len: 3.60, width: 0.9, color: boatGold, intensity: 0.58, core: 0.50, fadeIn: 0.14, fadeOut: 0.55, breakup: 0.32, seed: 10.8, kind: 'boat' }));

  return list;
}

const _side = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _toCam = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _xAxis = new THREE.Vector3();
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();

function makeBeamMesh(b) {
  const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: b.color.clone() },
      uTime: { value: 0 },
      uSeed: { value: b.seed },
      uIntensity: { value: b.intensity },
      uTaper: { value: b.taper },
      uFadeIn: { value: b.fadeIn },
      uFadeOut: { value: b.fadeOut },
      uCore: { value: b.core },
      uBreakup: { value: b.breakup },
      uStream: { value: b.stream },
      uWide: { value: b.wide },
    },
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = b.name;
  mesh.frustumCulled = false;
  mesh.renderOrder = b.order;
  mesh.matrixAutoUpdate = true;
  mesh.userData.noOutline = true;
  mesh.userData.noReflection = true;
  return { mesh, mat, data: b };
}

function orientBeam(mesh, start, end, width, camPos) {
  _axis.copy(end).sub(start);
  const len = _axis.length();
  if (len < 1e-4) return;
  _axis.multiplyScalar(1 / len);
  _mid.copy(start).add(end).multiplyScalar(0.5);
  _toCam.copy(camPos).sub(_mid);
  // side = axis × toCam  → ribbon faces the camera while keeping the beam axis
  _side.crossVectors(_axis, _toCam);
  if (_side.lengthSq() < 1e-6) {
    _side.crossVectors(_axis, WORLD_UP);
    if (_side.lengthSq() < 1e-6) _side.set(1, 0, 0);
  }
  _side.normalize();
  _normal.crossVectors(_side, _axis).normalize();
  _xAxis.copy(_side);
  _yAxis.copy(_axis);
  _zAxis.copy(_normal);
  _basis.makeBasis(_xAxis, _yAxis, _zAxis);
  mesh.position.copy(_mid);
  mesh.quaternion.setFromRotationMatrix(_basis);
  mesh.scale.set(width, len, 1);
}

/* ========================================================================== *
 *  5 · DUST MOTES inside the beams (one Points draw call, additive sprites)
 * ========================================================================== */

const MOTE_VERT = `
  attribute vec4 aData;   // size(world), phase, warmth, amp
  uniform float uTime, uPointScale, uAmt;
  varying float vTwinkle;
  varying float vWarm;
  void main() {
    vec3 p = position;
    float ph = aData.y * 6.2831;
    p.x += sin(uTime * 0.21 + ph) * 0.34 * aData.w;
    p.y += sin(uTime * 0.17 + ph * 1.7) * 0.26 * aData.w;
    p.z += cos(uTime * 0.19 + ph * 0.6) * 0.30 * aData.w;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aData.x * uPointScale / max(-mv.z, 0.6), 1.0, 12.0);
    float tw = 0.50 + 0.50 * sin(uTime * (0.55 + aData.y * 0.75) + aData.y * 17.0);
    vTwinkle = tw * uAmt;
    vWarm = aData.z;
  }
`;

const MOTE_FRAG = `
  precision highp float;
  uniform vec3 uColA, uColB;
  varying float vTwinkle;
  varying float vWarm;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    float a = smoothstep(1.0, 0.0, d);
    a *= a;
    if (a < 0.01) discard;
    vec3 col = mix(uColA, uColB, vWarm);
    gl_FragColor = vec4(col * a * (0.35 + 0.65 * vTwinkle), 1.0);
  }
`;

/** scatter motes in the volume around each beam that should carry dust */
function buildMotes(beams, rng) {
  const base = [];
  const data = [];
  const per = { 'sky-A': 48, 'sky-B': 36, 'sky-C': 42, 'wh-sheet': 14, 'wh-1': 10, 'wh-2': 10, 'wh-3': 9, 'wait-wide': 16, 'wait-core': 8, 'boatA-wide': 9, 'boatC-wide': 11 };
  for (const b of beams) {
    const n = per[b.name] || 0;
    if (!n) continue;
    const axis = b.end.clone().sub(b.start);
    const len = axis.length();
    axis.multiplyScalar(1 / len);
    const side = new THREE.Vector3().crossVectors(axis, WORLD_UP);
    if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
    side.normalize();
    const perp = new THREE.Vector3().crossVectors(axis, side).normalize();
    const isInterior = b.kind === 'interior';
    const lateral = isInterior ? b.width * 0.42 : b.width * 0.34;
    for (let i = 0; i < n; i++) {
      const s = (isInterior ? 0.10 : 0.06) + rng() * (isInterior ? 0.82 : 0.86);
      const u = (rng() + rng() - 1) * lateral;
      const w = (rng() + rng() - 1) * lateral * 0.8;
      const p = b.start.clone().addScaledVector(axis, s * len).addScaledVector(side, u).addScaledVector(perp, w);
      base.push(p.x, p.y, p.z);
      data.push(
        0.026 + rng() * 0.046,              // world size (≈1–3 px on screen)
        rng(),                              // phase
        rng(),                              // warmth
        0.6 + rng() * 0.8                   // drift amplitude
      );
    }
  }
  return { base: new Float32Array(base), data: new Float32Array(data), count: base.length / 3 };
}

/* ========================================================================== *
 *  6 · RAINBOW  (camera-facing watercolour arc, env.event.rainbow)
 * ========================================================================== */

const RAINBOW_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RAINBOW_FRAG = `
  precision highp float;
  uniform float uTime, uAmt, uExtent;
  uniform vec3 uCols[6];
  varying vec2 vUv;
  ${GLSL_NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    if (p.y < -0.02) discard;
    float rr = length(p) * uExtent;          // in units of the arc radius
    float ang = atan(p.y, p.x);
    // watercolour wobble on the radius + torn edges
    float nLow = fbm2(vec2(p.x * 2.4 + 2.1, p.y * 2.9 + uTime * 0.015));
    float nMid = vnoise(vec2(ang * 6.0 + 1.3, rr * 7.0 + uTime * 0.03));
    float nEdge = fbm2(vec2(p.x * 7.0 - 3.0, p.y * 8.5 + 4.0));
    float q = (rr + (nLow - 0.5) * 0.085 + (nEdge - 0.5) * 0.035 - 0.845) / 0.215;
    // soft band profile + ghostly outer haze
    float band = smoothstep(0.0, 0.16, q) * smoothstep(1.0, 0.80, q);
    float haze = smoothstep(-0.24, 0.22, q) * smoothstep(1.28, 0.78, q) * 0.22;
    if (band < 0.002 && haze < 0.002) discard;
    // colour across the arc: inner periwinkle -> aqua -> mint -> butter -> peach -> coral outer
    vec3 col = uCols[0];
    col = mix(col, uCols[1], smoothstep(0.10, 0.25, q));
    col = mix(col, uCols[2], smoothstep(0.27, 0.41, q));
    col = mix(col, uCols[3], smoothstep(0.43, 0.57, q));
    col = mix(col, uCols[4], smoothstep(0.59, 0.73, q));
    col = mix(col, uCols[5], smoothstep(0.75, 0.89, q));
    // watercolour pigment variation + a little cream lift in the brightest wash
    col *= 0.86 + 0.28 * nMid;
    col = mix(col, vec3(1.55, 1.50, 1.36), smoothstep(0.55, 0.95, nMid) * 0.16);
    // fade at the feet and a torn, uneven alpha along the arc
    float foot = smoothstep(0.015, 0.18, p.y);
    float tears = 0.62 + 0.38 * smoothstep(0.22, 0.78, fbm2(vec2(ang * 3.4 + 0.6, rr * 3.0 + uTime * 0.02)));
    float shimmer = 0.88 + 0.12 * sin(uTime * 0.55 + ang * 2.0);
    float a = (band * 0.60 + haze * 0.55) * foot * tears * shimmer * uAmt;
    if (a < 0.003) discard;
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  }
`;

/* ========================================================================== *
 *  main factory  ·  createWeather(ctx) -> { group, update(t, dt, env) }
 * ========================================================================== */

export function createWeather(ctx = {}) {
  const camera = ctx.camera || null;
  const renderer = ctx.renderer || null;
  const group = new THREE.Group();
  group.name = 'weather';
  group.layers.set(LAYER);

  const rng = mulberry32(20261214);
  const state = { t: 0, rain: 1, sun: 1, gust: 1, rainbow: 0, lighthouse: 0, cloudNoise: 0.5 };

  /* ------------------------------ 1 · sky ------------------------------ */
  const glowDir = glowDirForCamera(camera);
  let glowDirLocked = !!camera;
  const skyUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: SUN.clone() },
    uGlowDir: { value: glowDir.clone() },
    cAqua: { value: new THREE.Color().setRGB(...SKY_COLORS.cAqua) },
    cZenith: { value: new THREE.Color().setRGB(...SKY_COLORS.cZenith) },
    cHorizon: { value: new THREE.Color().setRGB(...SKY_COLORS.cHorizon) },
    cWarm: { value: new THREE.Color().setRGB(...SKY_COLORS.cWarm) },
    cGoldSky: { value: new THREE.Color().setRGB(...SKY_COLORS.cGoldSky) },
    cGold: { value: new THREE.Color().setRGB(...SKY_COLORS.cGold) },
    cPeach: { value: new THREE.Color().setRGB(...SKY_COLORS.cPeach) },
    cMist: { value: new THREE.Color().setRGB(...SKY_COLORS.cMist) },
    cLilac: { value: new THREE.Color().setRGB(...SKY_COLORS.cLilac) },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(80, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      transparent: false,
      toneMapped: false,
    })
  );
  sky.name = 'weather-sky';
  sky.frustumCulled = false;
  sky.renderOrder = -1000;   // first in the opaque list; depthTest off so nothing can cover it wrongly
  group.add(sky);

  /* --------------------------- 2 · clouds --------------------------- */
  // NOTE ON HEIGHTS: the final camera sits at ~(18.6, 15.8, 28) looking down at
  // (-0.3, 1.2, 0.2); the top edge of frame is ≈ -7.5° elevation.  So the
  // clusters that read in the default frame are the "low sky" banks far behind
  // the base (z -13..-21, y 4.6..9).  Three extra high clusters at y 12–14
  // exist for raised / orbit views.  All drift along +X and wrap far outside
  // the frame (x -55 → +35), so the wrap never pops in view.
  const CLOUD_WRAP_MIN = -55, CLOUD_WRAP_MAX = 35;
  const cloudItems = [
    // --- back sky banks that read in the default frame (top band + upper-left)
    { x: -13.0, y: 7.1, z: -17.5, w: 14.0, h: 4.8, cell: 0, speed: 0.17, opacity: 0.96, warm: 0.72, bob: 0.26, roll: -0.035 },
    { x: -6.2, y: 6.1, z: -15.2, w: 9.6, h: 3.2, cell: 1, speed: 0.22, opacity: 0.90, warm: 0.54, bob: 0.22, roll: 0.02 },
    { x: -1.0, y: 6.8, z: -16.2, w: 10.6, h: 3.8, cell: 2, speed: 0.15, opacity: 0.95, warm: 0.40, bob: 0.30, roll: 0.03 },
    { x: 4.6, y: 7.3, z: -17.6, w: 12.6, h: 4.4, cell: 3, speed: 0.19, opacity: 0.92, warm: 0.32, bob: 0.28, roll: -0.02 },
    { x: 10.2, y: 7.0, z: -18.2, w: 11.4, h: 4.0, cell: 0, speed: 0.13, opacity: 0.92, warm: 0.22, bob: 0.24, roll: 0.025 },
    { x: 16.8, y: 7.9, z: -20.2, w: 14.5, h: 5.0, cell: 1, speed: 0.16, opacity: 0.92, warm: 0.15, bob: 0.30, roll: -0.02 },
    { x: -21.0, y: 7.5, z: -21.0, w: 15.5, h: 5.2, cell: 2, speed: 0.20, opacity: 0.95, warm: 0.80, bob: 0.28, roll: 0.03 },
    // --- low wisps hovering just behind the back-right water / lighthouse
    { x: -7.6, y: 4.9, z: -13.6, w: 9.6, h: 2.2, cell: 3, speed: 0.12, opacity: 0.58, warm: 0.62, bob: 0.14, roll: -0.02 },
    { x: 7.8, y: 4.7, z: -13.2, w: 10.0, h: 2.1, cell: 1, speed: 0.10, opacity: 0.52, warm: 0.28, bob: 0.14, roll: 0.025 },
    // --- high cloud deck for raised / orbit views (out of the default frame)
    { x: -5.0, y: 12.6, z: -19.0, w: 18.0, h: 5.8, cell: 2, speed: 0.14, opacity: 0.92, warm: 0.60, bob: 0.32, roll: 0.03 },
    { x: 7.0, y: 13.6, z: -21.0, w: 19.0, h: 6.0, cell: 0, speed: 0.18, opacity: 0.92, warm: 0.30, bob: 0.34, roll: -0.03 },
    { x: -16.0, y: 12.2, z: -24.0, w: 19.0, h: 5.6, cell: 3, speed: 0.16, opacity: 0.88, warm: 0.72, bob: 0.30, roll: 0.02 },
  ];
  const cloudAtlas = makeCloudAtlas();
  const cloudField = makeBillboardField({
    atlas: cloudAtlas, items: cloudItems, grid: [2, 2],
    wrapMin: CLOUD_WRAP_MIN, wrapMax: CLOUD_WRAP_MAX, edgeFade: 0,
    brightness: 1.72, warm: 0.55, opacity: 0.94,
    warmTint: [1.10, 0.985, 0.83],
    edgeInset: 0.06, renderOrder: 10,
  });
  cloudField.mesh.name = 'weather-clouds';
  group.add(cloudField.mesh);

  /* ----------------------------- 3 · rain ----------------------------- */
  const RAIN_NORMAL = 1500;
  const RAIN_NEAR = 38;
  const RAIN_COUNT = RAIN_NORMAL + RAIN_NEAR;
  const rainGeo = new THREE.InstancedBufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  rainGeo.setIndex([0, 1, 2, 2, 1, 3]);
  {
    const rngR = mulberry32(0x5eed51);
    const aOrigin = new Float32Array(RAIN_COUNT * 3);
    const aMotion = new Float32Array(RAIN_COUNT * 4);
    const aLook = new Float32Array(RAIN_COUNT * 4);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const near = i >= RAIN_NORMAL;
      let x, z, y0, speed, length, width, alphaMul, hue, thresh, slant;
      if (!near) {
        // base volume x,z∈[-13,13], y 0..13
        x = (rngR() * 2 - 1) * 13.0;
        z = (rngR() * 2 - 1) * 13.0;
        y0 = rngR() * 13.0;
        speed = 6.2 + rngR() * 4.6;
        length = 0.46 + rngR() * 0.68;
        width = 0.044 + rngR() * 0.046;
        alphaMul = 0.70 + rngR() * 0.36;
        hue = rngR() * 0.55;
        thresh = rngR();
        slant = 0.72 + rngR() * 0.5;
      } else {
        // a handful of brighter, longer near-camera streaks in the right foreground
        x = 1.2 + rngR() * 10.2;
        z = 5.2 + rngR() * 7.6;
        y0 = 1.0 + rngR() * 9.8;
        speed = 7.4 + rngR() * 3.0;
        length = 1.05 + rngR() * 0.85;
        width = 0.085 + rngR() * 0.062;
        alphaMul = 0.95 + rngR() * 0.22;
        hue = 0.35 + rngR() * 0.6;
        thresh = rngR() * 0.92;
        slant = 0.78 + rngR() * 0.32;
      }
      aOrigin.set([x, y0, z], i * 3);
      aMotion.set([speed, length, width, thresh], i * 4);
      aLook.set([slant, alphaMul, hue, rngR()], i * 4);
    }
    rainGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(aOrigin, 3));
    rainGeo.setAttribute('aMotion', new THREE.InstancedBufferAttribute(aMotion, 4));
    rainGeo.setAttribute('aLook', new THREE.InstancedBufferAttribute(aLook, 4));
    rainGeo.instanceCount = RAIN_COUNT;
  }
  const rainUniforms = {
    uTime: { value: 0 },
    uRain: { value: 1 },
    uGust: { value: 1 },
    uAlpha: { value: 0.98 },
    uWrapHalf: { value: 13.0 },
    uTop: { value: 13.0 },
    uGold: { value: new THREE.Color().setRGB(...RAIN_COLORS.gold) },
    uWhite: { value: new THREE.Color().setRGB(...RAIN_COLORS.white) },
  };
  const rain = new THREE.Mesh(rainGeo, new THREE.ShaderMaterial({
    uniforms: rainUniforms,
    vertexShader: RAIN_VERT,
    fragmentShader: RAIN_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  }));
  rain.name = 'weather-rain';
  rain.frustumCulled = false;
  rain.renderOrder = 24;
  rain.userData.noOutline = true;
  rain.userData.noReflection = true;
  group.add(rain);

  /* ------------------------- 4 · shafts + motes ------------------------- */
  const beamDefs = buildBeams();
  const beamMeshes = [];
  for (const b of beamDefs) {
    const built = makeBeamMesh(b);
    built.baseIntensity = b.intensity;
    beamMeshes.push(built);
    group.add(built.mesh);
  }

  const moteField = buildMotes(beamDefs, mulberry32(0xd057));
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(moteField.base, 3));
  moteGeo.setAttribute('aData', new THREE.BufferAttribute(moteField.data, 4));
  const moteUniforms = {
    uTime: { value: 0 },
    uPointScale: { value: 1744 },
    uAmt: { value: 0.8 },
    uColA: { value: new THREE.Color().setRGB(1.0, 0.83, 0.55) },
    uColB: { value: new THREE.Color().setRGB(1.0, 0.95, 0.82) },
  };
  const motes = new THREE.Points(moteGeo, new THREE.ShaderMaterial({
    uniforms: moteUniforms,
    vertexShader: MOTE_VERT,
    fragmentShader: MOTE_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }));
  motes.name = 'weather-dust-motes';
  motes.frustumCulled = false;
  motes.renderOrder = 18;
  motes.userData.noOutline = true;
  motes.userData.noReflection = true;
  group.add(motes);

  /* ------------------------------ 5 · mist ------------------------------ */
  const MIST_WRAP_MIN = 3.0, MIST_WRAP_MAX = 13.2;
  const mistItems = [
    { x: 5.9, y: 0.06, z: -8.9, w: 4.8, h: 1.55, cell: 0, speed: 0.046, opacity: 0.82, warm: 0.35, bob: 0.05, roll: 0.012 },
    { x: 7.9, y: 0.20, z: -9.8, w: 5.3, h: 1.65, cell: 1, speed: 0.060, opacity: 0.88, warm: 0.28, bob: 0.05, roll: -0.010 },
    { x: 9.4, y: 0.05, z: -8.1, w: 4.3, h: 1.30, cell: 2, speed: 0.050, opacity: 0.76, warm: 0.24, bob: 0.04, roll: 0.014 },
    { x: 9.7, y: 0.34, z: -6.2, w: 4.1, h: 1.35, cell: 3, speed: 0.040, opacity: 0.66, warm: 0.22, bob: 0.045, roll: -0.012 },
    { x: 8.4, y: -0.02, z: -5.6, w: 3.9, h: 1.12, cell: 0, speed: 0.035, opacity: 0.56, warm: 0.20, bob: 0.035, roll: 0.010 },
    { x: 6.3, y: -0.06, z: -6.6, w: 3.7, h: 1.02, cell: 2, speed: 0.040, opacity: 0.46, warm: 0.20, bob: 0.035, roll: -0.012 },
    { x: 10.2, y: 0.14, z: -9.4, w: 4.9, h: 1.55, cell: 1, speed: 0.055, opacity: 0.76, warm: 0.26, bob: 0.05, roll: 0.010 },
    { x: 4.7, y: 0.10, z: -10.0, w: 4.2, h: 1.25, cell: 3, speed: 0.050, opacity: 0.62, warm: 0.34, bob: 0.045, roll: -0.012 },
  ];
  const mistAtlas = makeMistAtlas();
  const mistField = makeBillboardField({
    atlas: mistAtlas, items: mistItems, grid: [2, 2],
    wrapMin: MIST_WRAP_MIN, wrapMax: MIST_WRAP_MAX, edgeFade: 1.5,
    brightness: 1.42, warm: 0.5, opacity: 0.92,
    warmTint: [1.08, 0.99, 0.88],
    edgeInset: 0.10, renderOrder: 14,
  });
  mistField.mesh.name = 'weather-mist';
  group.add(mistField.mesh);

  /* ----------------------------- 6 · rainbow ----------------------------- */
  // Camera-facing arc sitting behind the base (z ≈ -12.6): its left foot hides
  // behind the waiting room, it climbs over the lighthouse and comes down at
  // the right edge of the frame.  Radius 6.2 world units around (6.6, 1.15, -12.6).
  const RAINBOW = { x: 6.6, y: 1.15, z: -12.6, radius: 6.2, extent: 1.12 };
  const rainbowUniforms = {
    uTime: { value: 0 },
    uAmt: { value: 0 },
    uExtent: { value: RAINBOW.extent },
    uCols: { value: [
      new THREE.Color().setRGB(0.90, 0.92, 1.62),   // periwinkle (inner)
      new THREE.Color().setRGB(0.72, 1.34, 1.52),   // aqua
      new THREE.Color().setRGB(0.86, 1.48, 1.14),   // mint
      new THREE.Color().setRGB(1.62, 1.44, 0.80),   // butter
      new THREE.Color().setRGB(1.64, 1.02, 0.64),   // peach
      new THREE.Color().setRGB(1.58, 0.74, 0.60),   // coral (outer)
    ] },
  };
  const rainbow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1, 1, 1),
    new THREE.ShaderMaterial({
      uniforms: rainbowUniforms,
      vertexShader: RAINBOW_VERT,
      fragmentShader: RAINBOW_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
  );
  rainbow.name = 'weather-rainbow';
  rainbow.frustumCulled = false;
  rainbow.renderOrder = 12;
  rainbow.userData.noOutline = true;
  rainbow.userData.noReflection = true;
  rainbow.position.set(RAINBOW.x, RAINBOW.y, RAINBOW.z);
  const rainbowHalf = RAINBOW.radius * RAINBOW.extent;
  rainbow.scale.set(rainbowHalf * 2, rainbowHalf * 2, 1);
  group.add(rainbow);

  /* ----------------------- 7 · lighthouse beam + halo ----------------------- */
  // lantern centre ≈ (7.32, 3.65, -6.10), tower top ≈ 4.66 → event origin at the lantern glass.
  const LANT = { x: LAYOUT.lighthouse.x, y: 3.69, z: LAYOUT.lighthouse.z };
  const lhGlowMat = new THREE.ShaderMaterial({
    uniforms: {
      uAmt: { value: 0 },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color().setRGB(1.22, 0.90, 0.52) },
      uColorCore: { value: new THREE.Color().setRGB(1.50, 1.24, 0.80) },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      precision highp float;
      uniform float uAmt, uTime;
      uniform vec3 uColor, uColorCore;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float core = exp(-r * r * 26.0);
        float halo = exp(-r * r * 4.2) * 0.42;
        float ring = exp(-pow((r - 0.34) / 0.16, 2.0)) * 0.12;
        float col = core * 1.45 + halo + ring;
        vec3 c = mix(uColor, uColorCore, clamp(core * 1.4, 0.0, 1.0));
        gl_FragColor = vec4(c * col * uAmt, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const lhGlow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lhGlowMat);
  lhGlow.name = 'weather-lighthouse-glow';
  lhGlow.position.set(LANT.x + 0.10, LANT.y + 0.02, LANT.z + 0.28);
  lhGlow.scale.set(3.0, 3.0, 1);
  lhGlow.frustumCulled = false;
  lhGlow.renderOrder = 22;
  lhGlow.userData.noOutline = true;
  lhGlow.userData.noReflection = true;
  group.add(lhGlow);

  // dynamic lighthouse arm: a long, tapered, additive ribbon sweeping over the right/front water
  const lhBeamData = {
    name: 'lighthouse-beam',
    start: V3(LANT.x + 0.04, LANT.y + 0.02, LANT.z + 0.02),
    end: V3(LANT.x + 10, 1.1, LANT.z + 4),
    width: 2.9, color: new THREE.Color().setRGB(1.0, 0.87, 0.58), intensity: 1.08,
    taper: 0.06, fadeIn: 0.03, fadeOut: 0.68, core: 0.5, wide: 2.4,
    breakup: 0.30, stream: 1.6, seed: 11.6, order: 20, kind: 'lighthouse',
  };
  const lhBeam = makeBeamMesh(lhBeamData);
  lhBeam.baseIntensity = lhBeamData.intensity;
  lhBeam.mesh.name = 'weather-lighthouse-beam';
  group.add(lhBeam.mesh);
  beamMeshes.push(lhBeam); // IMPORTANT: let the update loop orient + drive the lighthouse arm

  /* ---- every object in the weather group now lives on layer 2 ---- */
  setLayer2(group);

  /* ------------------------------ update ------------------------------ */
  const _camPos = new THREE.Vector3(18.6, 15.8, 28.0);
  const _sizeTmp = new THREE.Vector2();

  function update(t, dt, env) {
    t = num(t, 0);
    env = env || {};
    const e = env.event || {};
    const rainAmt = clamp01(num(env.rain, 1));
    const sun = clamp(num(env.sun, 1), 0.5, 1.5);
    const gust = clamp(num(env.gust, 1), 0.2, 2.0);
    const rainbowAmt = clamp01(num(e.rainbow, 0));
    const lighthouseAmt = clamp01(num(e.lighthouse, 0));
    const cloudNoise = clamp01(slowCloudNoise(t));
    state.t = t; state.rain = rainAmt; state.sun = sun; state.gust = gust;
    state.rainbow = rainbowAmt; state.lighthouse = lighthouseAmt; state.cloudNoise = cloudNoise;

    if (camera) {
      camera.getWorldPosition(_camPos);
      if (!glowDirLocked) {
        glowDir.copy(glowDirForCamera(camera));
        skyUniforms.uGlowDir.value.copy(glowDir);
        glowDirLocked = true;
      }
      // path-follow the camera so the dome always surrounds the viewer
      sky.position.copy(_camPos);
    }

    // ---- sky
    skyUniforms.uTime.value = t;

    // ---- clouds & mist (drift is evaluated in the vertex shader from uTime)
    cloudField.mat.uniforms.uTime.value = t;
    mistField.mat.uniforms.uTime.value = t;

    // ---- rain
    rainUniforms.uTime.value = t;
    rainUniforms.uRain.value = rainAmt;
    rainUniforms.uGust.value = gust;

    // ---- shafts: intensity = env.sun × slow passing-cloud pulse × per-beam tuning
    const pulse = 0.74 + 0.26 * cloudNoise;
    for (const bm of beamMeshes) {
      bm.mat.uniforms.uTime.value = t;
      const extra = bm.data.kind === 'sky' ? (0.92 + 0.08 * Math.sin(t * 0.21 + bm.data.seed)) : 1.0;
      bm.mat.uniforms.uIntensity.value = bm.baseIntensity * sun * pulse * extra;
    }
    // motes follow the same light envelope
    moteUniforms.uTime.value = t;
    moteUniforms.uAmt.value = clamp(0.55 + 0.45 * cloudNoise, 0, 1) * clamp(sun, 0.6, 1.15) * 0.95;
    if (camera && renderer) {
      // gl_PointSize is in framebuffer pixels: worldSize * (H / (2 tan(fov/2))) / viewZ
      let h = 0;
      if (typeof renderer.getDrawingBufferSize === 'function') h = renderer.getDrawingBufferSize(_sizeTmp).y;
      else if (renderer.domElement) h = renderer.domElement.height;
      if (h) moteUniforms.uPointScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov || 32) * 0.5));
    }

    // ---- billboard the beams & the lighthouse glow toward the camera
    for (const bm of beamMeshes) {
      if (bm.data.kind === 'lighthouse') {
        // sweeping yaw: ≈ -32°..+41° from +X toward +Z, tilted gently down over the water
        const yaw = 0.06 + 0.58 * Math.sin(t * 0.31 + 0.55) + 0.06 * Math.sin(t * 0.74 + 1.3);
        const len = 8.2;
        lhBeamData.end.set(
          LANT.x + 0.04 + len * Math.cos(yaw),
          0.95 + 0.12 * Math.sin(t * 0.23),
          LANT.z + 0.02 + len * Math.sin(yaw)
        );
        orientBeam(bm.mesh, lhBeamData.start, lhBeamData.end, lhBeamData.width, _camPos);
        const lhPulse = 0.86 + 0.14 * Math.sin(t * 1.1 + 0.4);
        bm.mat.uniforms.uIntensity.value = bm.baseIntensity * lighthouseAmt * lhPulse;
        continue;
      }
      orientBeam(bm.mesh, bm.data.start, bm.data.end, bm.data.width, _camPos);
    }
    // lighthouse halo (camera-facing plane just in front of the lantern)
    lhGlow.position.set(LANT.x + 0.12, LANT.y + 0.02, LANT.z + 0.34);
    if (camera) lhGlow.quaternion.copy(camera.quaternion);
    lhGlowMat.uniforms.uTime.value = t;
    lhGlowMat.uniforms.uAmt.value = lighthouseAmt * (0.80 + 0.20 * Math.sin(t * 1.15 + 0.5));

    // ---- rainbow: keep the arc plane facing the camera; alpha from env.event.rainbow
    rainbow.position.set(RAINBOW.x, RAINBOW.y, RAINBOW.z);
    if (camera) {
      const yaw = Math.atan2(_camPos.x - RAINBOW.x, _camPos.z - RAINBOW.z);
      rainbow.rotation.set(0, yaw, 0);
    }
    rainbowUniforms.uTime.value = t;
    rainbowUniforms.uAmt.value = rainbowAmt;
    rainbow.visible = rainbowAmt > 0.002;
  }

  update(0, 0.016, {});

  return {
    group,
    update,
    // read-only diagnostics / hooks for integration & previews
    debug: {
      state,
      layer: LAYER,
      LANT, RAINBOW,
      sky, cloudField, mistField, rain, motes, rainbow, lhGlow, lhBeam, beamMeshes,
      uniforms: { sky: skyUniforms, rain: rainUniforms, rainbow: rainbowUniforms, motes: moteUniforms },
    },
  };
}

export default { createWeather };
