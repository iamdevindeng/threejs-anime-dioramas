// ─────────────────────────────────────────────────────────────────────────────
//  あまやどりマート — rain, wet ground & night atmosphere  (fx-artist)
//
//  buildFX(ctx) → { group, update(time, dt, camera) }
//
//  Everything here is procedural, deterministic (fixed mulberry32 seeds, no
//  Math.random) and animated on the GPU from a single uTime uniform; update()
//  only writes uniforms.  No lights, no textures, no post-processing, no network.
//
//  World layout (metres, y up) — see SCENE_SPEC.md `5, confirmed with lead:
//    • awning front lip / drip line : z ≈ 1.72, y ≈ 2.78, x ∈ [-4.35, 1.95]
//      (drips skip the doorway x ∈ [0.22, 1.36] so the entrance stays readable)
//    • gutter / downpipe overflow  : spills from the hopper lip ≈ (2.11, 2.70, 1.80), lands ≈ (2.15, 0.14, 1.91)
//    • corner street-lamp head     : (3.66, 4.32, 3.02)  → warm cone to sidewalk
//    • front fixed glass overlay   : z = 0.750, x ∈ [-4.22, -0.08], y ∈ [0.52, 2.54] (bars depth-mask it)
//    • side  wrap-around glass     : x = 1.870, z ∈ [-3.91, 0.39], y ∈ [0.52, 2.54] (mullions depth-mask it)
//    • doors slide → no droplet overlay on the door glass
//    • rain: 780 mid + 118 near (additive) + 260 faint veil; x,z ∈ ≈[-8.4, 8.6], top faded in from y≈7.6 / 8.6
//    • 8 puddles: road (-5.6,6.4) (1.0,4.9) (4.1,5.3) (5.9,-2.2) (5.5,-5.4) · sidewalk (-3.3,2.75) (2.9,-0.9) · alley (-5.7,0.1)
//    • ground: road puddles y ≈ 0.061–0.063 (above mirror 0.046 / zebra 0.052),
//      sidewalk puddles y ≈ 0.152, alley puddle y = 0.150
//
//  Transparent render order (lead's integration plan):
//    33 puddle water · 35 puddle sheen · 38 rain crowns · 39 eave / stream rings ·
//    44 front glass · 45 side glass · 46 falling eave beads · 47 gutter streams ·
//    48 mist & warm haze · 50 lamp cone · 51 motes · 54 far veil · 55 rain mid ·
//    56 near streaks.   All depthWrite=false, depthTest=true.
//  Draw calls ≈ 14, all static buffers; zero per-frame geometry / CPU animation.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { mulberry32 } from './lib.js';

// ── world config ─────────────────────────────────────────────────────────────
const CFG = {
  wind: [-0.215, 0.035], // horizontal drift per metre fallen → ≈ 12° left slant
  awning: { x0: -4.35, x1: 1.95, y: 2.765, z: 1.80 }, // real gutter lip (lead: gutter z 1.745, r .045)
  spout: { x: 2.085, z: 1.78, yTop: 2.70, ground: 0.14 }, // downpipe hopper front at x 2.085, z 1.74–1.78
  lamp: { x: 3.66, y: 4.32, z: 3.02, ground: 0.14, radius: 1.85 }, // street lamp head (per street artist)
  sidewalkY: 0.14,
  // 8 puddles (5 road + 2 sidewalk + 1 alley), placed clear of 止まれ, the zebra
  // centres and the doormat.  "strength" lets one faint puddle sit near the zebra edge.
  puddles: [
    { x: -5.6, z: 6.4, y: 0.065, sx: 0.96, sz: 0.50, rot: 0.22, seed: 4.3, strength: 1.0 },
    { x: 1.0, z: 4.9, y: 0.0655, sx: 1.02, sz: 0.52, rot: -0.22, seed: 1.7, strength: 1.0 },
    { x: 4.1, z: 5.3, y: 0.064, sx: 0.36, sz: 0.50, rot: 0.3, seed: 7.1, strength: 0.8 },
    { x: 5.9, z: -2.2, y: 0.065, sx: 0.55, sz: 1.05, rot: 0.08, seed: 2.9, strength: 1.0 },
    { x: 5.5, z: -5.4, y: 0.0645, sx: 0.60, sz: 0.85, rot: -0.25, seed: 9.6, strength: 1.0 },
    { x: -3.3, z: 2.75, y: 0.152, sx: 0.52, sz: 0.26, rot: -0.06, seed: 6.8, strength: 1.0 },
    { x: 2.9, z: -0.9, y: 0.1515, sx: 0.42, sz: 0.60, rot: 0.06, seed: 3.6, strength: 1.0 },
    { x: -5.7, z: 0.1, y: 0.150, sx: 0.62, sz: 0.38, rot: 0.25, seed: 8.4, strength: 1.0 },
  ],
};

// ── tiny shared helpers ──────────────────────────────────────────────────────
const QUAD01 = [[-1, 0], [1, 0], [1, 1], [-1, 1]]; // x across, y along (0 tail → 1 head)
const QUAD11 = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const TAU = Math.PI * 2;

const GLSL_END = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const GLSL_HASH = /* glsl */ `
  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }
  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float gauss2(vec2 p, vec2 c, vec2 s) {
    vec2 d = (p - c) / s;
    return exp(-dot(d, d));
  }
`;

/** ShaderMaterial with our shared transparent / depth conventions. */
function fxMat({ uniforms, vertexShader, fragmentShader, blending = THREE.NormalBlending, side = THREE.DoubleSide }) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending,
    side,
    toneMapped: true,
  });
}

/** Build one static BufferGeometry made of quads with custom per-quad attributes. */
function quadGeometry(quads, extraAttributes) {
  const n = quads.length;
  const pos = new Float32Array(n * 4 * 3);
  const corner = new Float32Array(n * 4 * 2);
  const idx = [];
  const extras = {};
  for (const [name, size] of Object.entries(extraAttributes)) extras[name] = new Float32Array(n * 4 * size);
  for (let q = 0; q < n; q++) {
    const Q = quads[q];
    for (let k = 0; k < 4; k++) {
      const i = q * 4 + k;
      const a = Q.anchors ? Q.anchors[k] : Q.anchor;
      pos[i * 3] = a[0]; pos[i * 3 + 1] = a[1]; pos[i * 3 + 2] = a[2];
      corner[i * 2] = Q.corners[k][0]; corner[i * 2 + 1] = Q.corners[k][1];
      for (const [name, size] of Object.entries(extraAttributes)) {
        const arr = extras[name];
        const vals = name === 'aCorner' ? Q.corners[k] : Q.attrs[name];
        for (let c = 0; c < size; c++) arr[i * size + c] = vals[c];
      }
    }
    const b = q * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
  for (const [name, arr] of Object.entries(extras)) {
    g.setAttribute(name, new THREE.BufferAttribute(arr, extraAttributes[name]));
  }
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 24);
  return g;
}

// ═════════════════════════════════════════════════════════════════════════════
//  1 · CONTINUOUS RAIN — three camera-facing ribbon layers in one draw call each
//    veil (far, soft, additive) · mid (1560 streaks, alpha-blended) · near (140 long)
// ═════════════════════════════════════════════════════════════════════════════
const RAIN_VERT = /* glsl */ `
  attribute vec3 aBase;   // base x, base z, phase
  attribute vec4 aShape;  // speed, length, width, alpha
  attribute vec2 aVar;    // slant scale, brightness variation
  attribute vec2 aCorner; // x across [-1,1], y along [0 tail → 1 head]
  uniform float uTime;
  uniform float uTop;
  uniform float uBottom;
  uniform vec2 uWind;
  uniform vec2 uFade;     // camera-distance fade window
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    float H = uTop - uBottom;
    float speed = aShape.x;
    float fallen = mod(aBase.z * H + uTime * speed, H);
    float wx = uWind.x * aVar.x;
    float wz = uWind.y;
    vec3 dir = normalize(vec3(wx, -1.0, wz));
    // head = leading (lowest) tip of the streak
    vec3 head = vec3(aBase.x + wx * fallen, uTop - fallen, aBase.y + wz * fallen);
    vec3 p = head - dir * ((1.0 - aCorner.y) * aShape.y); // tail trails above/behind
    vec3 toCam = cameraPosition - p;
    float camDist = length(toCam);
    vec3 side = normalize(cross(dir, toCam / max(camDist, 1e-4)));
    float nearFade = smoothstep(uFade.x, uFade.y, camDist);
    p += side * aCorner.x * aShape.z * (0.5 + 0.5 * nearFade) * (0.75 + 0.35 * aVar.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    vUv = aCorner;
    float fadeIn = smoothstep(0.0, 1.1, fallen); // streaks ease in from the top of the rain volume
    float fadeOut = 1.0 - smoothstep(H - 0.5, H, fallen);
    vAlpha = aShape.w * aVar.y * fadeIn * fadeOut * nearFade;
  }
`;

const RAIN_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    float along = pow(clamp(vUv.y, 0.0, 1.0), 1.5);          // soft motion-blur tail → bright head
    float across = exp(-vUv.x * vUv.x * 3.2);                // soft rounded ribbon edges
    float a = along * across * vAlpha * uOpacity;
    if (a < 0.0025) discard;
    gl_FragColor = vec4(uColor * (0.80 + 0.25 * along), a);
    ${GLSL_END}
  }
`;

function buildRain(timeUniforms) {
  const layers = [
    // far veil: a whisper of depth only (background must stay a clean dark gradient)
    { name: 'rain-veil', order: 54, seed: 0x51f0, count: 260, top: 9.4, bottom: 0.3,
      x: [-7.4, 9.4], z: [-9.0, 8.8], speed: [6.0, 9.0], len: [0.38, 0.78],
      width: [0.012, 0.024], alpha: [0.032, 0.068], color: 0x6a88d8, additive: true, fade: [3.0, 8.0] },
    // main rain: fine pale-blue streaks, concentrated in the lower 8 m
    { name: 'rain-mid', order: 55, seed: 0x2a11, count: 780, top: 7.6, bottom: 0.05,
      x: [-6.8, 9.2], z: [-8.3, 8.3], speed: [9.5, 14.0], len: [0.26, 0.50],
      width: [0.012, 0.024], alpha: [0.10, 0.22], color: 0xbcd6ff, additive: false, fade: [0.8, 2.6] },
    // near layer: fewer, slightly longer and additive; biased to the camera-facing arc
    { name: 'rain-near', order: 56, seed: 0x77c3, count: 118, top: 8.6, bottom: 0.05,
      x: [-6.6, 9.6], z: [-8.3, 8.3], arc: true, speed: [11.0, 15.5], len: [0.42, 0.80],
      width: [0.018, 0.034], alpha: [0.15, 0.32], color: 0xc8e0ff, additive: true, fade: [2.0, 6.0] },
  ];
  const meshes = [];
  for (const L of layers) {
    const rng = mulberry32(L.seed);
    const quads = [];
    let guard = 0;
    while (quads.length < L.count && guard < L.count * 60) {
      guard++;
      const x = L.x[0] + rng() * (L.x[1] - L.x[0]);
      const z = L.z[0] + rng() * (L.z[1] - L.z[0]);
      if (L.arc && !((x > -5.0 && z > -0.3) || (x > 2.5 && z > -6.5))) continue; // front / right arc toward the camera
      const sp = L.speed[0] + rng() * (L.speed[1] - L.speed[0]);
      const len = L.len[0] + Math.pow(rng(), 1.25) * (L.len[1] - L.len[0]);
      const w = L.width[0] + Math.pow(rng(), 1.5) * (L.width[1] - L.width[0]);
      const a = L.alpha[0] + rng() * (L.alpha[1] - L.alpha[0]);
      const phase = rng();
      const slant = 0.8 + rng() * 0.45;
      const brt = 0.75 + rng() * 0.5;
      quads.push({
        corners: QUAD01,
        anchor: [x, (L.top + L.bottom) * 0.5, z],
        attrs: { aBase: [x, z, phase], aShape: [sp, len, w, a], aVar: [slant, brt] },
      });
    }
    const n = quads.length;
    const base = new Float32Array(n * 4 * 3);
    const shape = new Float32Array(n * 4 * 4);
    const vr = new Float32Array(n * 4 * 2);
    const pos = new Float32Array(n * 4 * 3);
    const corner = new Float32Array(n * 4 * 2);
    const idx = [];
    for (let q = 0; q < n; q++) {
      const Q = quads[q];
      for (let k = 0; k < 4; k++) {
        const i = q * 4 + k;
        pos[i * 3] = Q.anchor[0]; pos[i * 3 + 1] = Q.anchor[1]; pos[i * 3 + 2] = Q.anchor[2];
        base[i * 3] = Q.attrs.aBase[0]; base[i * 3 + 1] = Q.attrs.aBase[1]; base[i * 3 + 2] = Q.attrs.aBase[2];
        shape[i * 4] = Q.attrs.aShape[0]; shape[i * 4 + 1] = Q.attrs.aShape[1]; shape[i * 4 + 2] = Q.attrs.aShape[2]; shape[i * 4 + 3] = Q.attrs.aShape[3];
        vr[i * 2] = Q.attrs.aVar[0]; vr[i * 2 + 1] = Q.attrs.aVar[1];
        corner[i * 2] = Q.corners[k][0]; corner[i * 2 + 1] = Q.corners[k][1];
      }
      const b = q * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aBase', new THREE.BufferAttribute(base, 3));
    g.setAttribute('aShape', new THREE.BufferAttribute(shape, 4));
    g.setAttribute('aVar', new THREE.BufferAttribute(vr, 2));
    g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5, 0), 24);

    const mat = fxMat({
      uniforms: {
        uTime: { value: 0 },
        uTop: { value: L.top },
        uBottom: { value: L.bottom },
        uWind: { value: new THREE.Vector2(CFG.wind[0], CFG.wind[1]) },
        uFade: { value: new THREE.Vector2(L.fade[0], L.fade[1]) },
        uColor: { value: new THREE.Color(L.color) },
        uOpacity: { value: 1 },
      },
      vertexShader: RAIN_VERT,
      fragmentShader: RAIN_FRAG,
      blending: L.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    timeUniforms.push(mat.uniforms.uTime);
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = L.name;
    mesh.frustumCulled = false;
    mesh.renderOrder = L.order;
    meshes.push(mesh);
  }
  return meshes;
}

// ═════════════════════════════════════════════════════════════════════════════
//  2 · RAIN CROWNS — tiny procedural splash rings landing on road / sidewalk
// ═════════════════════════════════════════════════════════════════════════════
const CROWN_VERT = /* glsl */ `
  attribute vec2 aCorner;
  attribute vec4 aSeed;   // phase, period, max radius, brightness
  uniform float uTime;
  varying vec2 vLocal;
  varying vec4 vSeed;
  varying vec3 vWorld;
  void main() {
    float cyc = fract(uTime / aSeed.y + aSeed.x);
    float halfSize = aSeed.z * 1.35;
    vec3 wp = position + vec3(aCorner.x, 0.0, aCorner.y) * halfSize;
    vLocal = aCorner * halfSize;
    vSeed = vec4(cyc, aSeed.z, aSeed.w, aSeed.x);
    vWorld = wp;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;

const CROWN_FRAG = /* glsl */ `
  uniform vec3 uCool;
  uniform vec3 uWarm;
  ${GLSL_HASH}
  varying vec2 vLocal;
  varying vec4 vSeed;
  varying vec3 vWorld;
  void main() {
    float t = vSeed.x;
    float d = length(vLocal);
    float r = vSeed.y * (0.08 + 0.92 * pow(t, 0.55));     // fast then settling expansion
    float w = mix(0.005, 0.015, t);
    float ring = smoothstep(w, 0.0, abs(d - r));
    float r2 = r * 0.5;
    float ring2 = smoothstep(w * 0.8, 0.0, abs(d - r2)) * 0.22;
    float flash = exp(-pow(d / (0.014 + 0.035 * t), 2.0)) * (1.0 - smoothstep(0.0, 0.30, t));
    float fade = smoothstep(0.0, 0.06, t) * pow(1.0 - t, 1.6);
    float warmAmt = gauss2(vWorld.xz, vec2(3.8, 3.1), vec2(2.1, 1.9)) * 0.85
                  + gauss2(vWorld.xz, vec2(-1.2, 2.7), vec2(2.8, 1.05)) * 0.55;
    vec3 col = mix(uCool, uWarm, clamp(warmAmt, 0.0, 0.85));
    float a = (ring + ring2 + flash * 0.75) * fade * vSeed.z;
    if (a < 0.003) discard;
    gl_FragColor = vec4(col * (0.85 + 0.35 * flash), a);
    ${GLSL_END}
  }
`;

function buildCrowns(timeUniforms) {
  const rng = mulberry32(0x51a5);
  const zones = [
    { x0: -4.8, x1: 3.5, z0: 3.6, z1: 6.1, y: 0.072, n: 11 },   // front road, near the shop / lamp light
    { x0: -7.0, x1: 6.9, z0: 3.7, z1: 7.05, y: 0.072, n: 8 },   // rest of the front road
    { x0: 4.15, x1: 7.05, z0: -2.4, z1: 3.0, y: 0.072, n: 6 },  // side road, near vending / lamp glow
    { x0: 4.15, x1: 7.05, z0: -7.0, z1: -2.4, y: 0.072, n: 3 }, // far side road
    { x0: -4.3, x1: 3.5, z0: 2.05, z1: 3.2, y: 0.160, n: 5 },   // front sidewalk
    { x0: 3.0, x1: 3.74, z0: -6.9, z1: 0.45, y: 0.160, n: 3 },  // right sidewalk
    { x0: -7.0, x1: -4.85, z0: -4.2, z1: 0.6, y: 0.153, n: 2 }, // alley
  ];
  const total = zones.reduce((s, z) => s + z.n, 0);
  const pos = new Float32Array(total * 4 * 3);
  const corner = new Float32Array(total * 4 * 2);
  const seed = new Float32Array(total * 4 * 4);
  const idx = [];
  let q = 0;
  for (const Z of zones) {
    let made = 0, guard = 0;
    while (made < Z.n && guard < Z.n * 40) {
      guard++;
      const x = Z.x0 + rng() * (Z.x1 - Z.x0);
      const z = Z.z0 + rng() * (Z.z1 - Z.z0);
      // keep crowns off the puddles (they have their own drop rings)
      let inPuddle = false;
      for (const p of CFG.puddles) {
        if (Math.abs(p.y - Z.y) > 0.03) continue;
        const dx = x - p.x, dz = z - p.z;
        const c = Math.cos(-p.rot), s = Math.sin(-p.rot);
        const u = (dx * c - dz * s) / p.sx, v = (dx * s + dz * c) / p.sz;
        if (u * u + v * v < 1.18) { inPuddle = true; break; }
      }
      if (inPuddle) continue;
      const y = Z.y + rng() * 0.003;
      const radius = 0.045 + rng() * 0.06;
      const period = 0.42 + rng() * 0.40;
      const phase = rng() * 7.0;
      const bright = 0.26 + rng() * 0.24;
      for (let k = 0; k < 4; k++) {
        const i = q * 4 + k;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        corner[i * 2] = QUAD11[k][0]; corner[i * 2 + 1] = QUAD11[k][1];
        seed[i * 4] = phase; seed[i * 4 + 1] = period; seed[i * 4 + 2] = radius; seed[i * 4 + 3] = bright;
      }
      const b = q * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      q++; made++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.1, 0), 16);
  const mat = fxMat({
    uniforms: {
      uTime: { value: 0 },
      uCool: { value: new THREE.Color(0xb8d6ff) },
      uWarm: { value: new THREE.Color(0xffd09a) },
    },
    vertexShader: CROWN_VERT,
    fragmentShader: CROWN_FRAG,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  timeUniforms.push(mat.uniforms.uTime);
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'rain-crowns';
  mesh.frustumCulled = false;
  mesh.renderOrder = 38;
  return mesh;
}

// ═════════════════════════════════════════════════════════════════════════════
//  3 · EAVE DRIPS + GUTTER STREAMS + IMPACT RINGS
// ═════════════════════════════════════════════════════════════════════════════
const GRAVITY = 9.8;

const DRIP_VERT = /* glsl */ `
  attribute vec4 aAnchor; // x, yTop (lip), zLip, yGround
  attribute vec4 aTiming; // period, phase, formDur, fallTime
  attribute vec4 aShape;  // bead radius, brightness, seed, unused
  attribute vec2 aCorner; // x across [-1,1], y along quad [0 bottom → 1 top]
  uniform float uTime;
  uniform float uGravity;
  varying vec2 vP;      // metres from bead centre (x across, y up)
  varying vec3 vInfo;   // radius, tailLen, alpha
  void main() {
    float P = aTiming.x;
    float local = mod(uTime + aTiming.y, P);
    float formDur = aTiming.z;
    float rad = aShape.x;
    float y, tailLen, scale, alpha;
    if (local < formDur) {
      // bead swells while hanging from the lip
      float t = local / formDur;
      float grow = smoothstep(0.0, 0.8, t);
      scale = 0.32 + 0.68 * grow;
      y = aAnchor.y - 0.020 - 0.036 * grow;
      tailLen = 0.0;
      alpha = smoothstep(0.0, 0.32, t) * (0.55 + 0.45 * grow);
    } else {
      // free fall: y = y0 - ½ g t², bead stretches into a small streak
      float tf = local - formDur;
      y = aAnchor.y - 0.036 - 0.5 * uGravity * tf * tf;
      float v = uGravity * tf;
      tailLen = clamp(0.06 + v * 0.044, 0.06, 0.50);
      scale = 1.0;
      alpha = 1.0;
    }
    float hit = step(y - rad * 1.1, aAnchor.w);
    alpha *= (1.0 - hit) * aShape.y;
    float r2 = rad * scale;
    float halfW = r2 * 2.9;
    float yLo = y - r2 * 1.6;
    float yHi = y + tailLen + r2 * 1.1;
    float yy = mix(yLo, yHi, aCorner.y);
    vec3 anchor3 = vec3(aAnchor.x, yy, aAnchor.z);
    vec3 toCam = cameraPosition - anchor3;
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam) + vec3(1e-5, 0.0, 0.0));
    vec3 p = anchor3 + right * (aCorner.x * halfW);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    vP = vec2(aCorner.x * halfW, yy - y);
    vInfo = vec3(r2, tailLen, alpha);
  }
`;

const DRIP_FRAG = /* glsl */ `
  varying vec2 vP;
  varying vec3 vInfo;
  void main() {
    float rad = max(vInfo.x, 1e-4);
    float alphaMul = vInfo.z;
    if (alphaMul < 0.004) discard;
    vec2 dp = vP / rad;
    // rounded bead, a hair taller than wide as it falls
    float dHead = length(dp * vec2(0.95, 0.84));
    float bead = 1.0 - smoothstep(0.6, 1.02, dHead);
    // thin tapering streak above the head while falling
    float tail = 0.0;
    if (vInfo.y > 0.001 && vP.y > 0.0) {
      float s = clamp(vP.y / vInfo.y, 0.0, 1.0);
      float xw = abs(vP.x) / (rad * 0.52 * (1.0 - 0.4 * s));
      float line = 1.0 - smoothstep(0.18, 1.0, xw);
      float along = smoothstep(0.0, 0.1, s) * (1.0 - smoothstep(0.45, 1.0, s));
      tail = line * along;
    }
    float body = max(bead, tail * 0.72);
    // specular glint, upper-left of the bead
    vec2 hp = dp - vec2(-0.30, 0.32);
    float hi = (1.0 - smoothstep(0.08, 0.46, length(hp))) * bead;
    float alpha = (body * 0.64 + hi * 0.42) * alphaMul;
    if (alpha < 0.003) discard;
    vec3 col = mix(vec3(0.58, 0.80, 1.0), vec3(1.0), hi);
    gl_FragColor = vec4(col * (0.86 + 0.3 * hi), alpha);
    ${GLSL_END}
  }
`;

const RING_VERT = /* glsl */ `
  attribute vec2 aCorner;
  attribute vec4 aTiming; // period, phase, startOffset, duration
  attribute vec4 aShape;  // halfSize (m), brightness, seed, unused
  uniform float uTime;
  varying vec2 vLocal;   // normalised quad coords [-1,1] (ring radius is in these units)
  varying vec3 vW;       // world centre
  varying vec4 vInfo;    // t (0..1), alive, brightness, seed
  void main() {
    float age = mod(uTime + aTiming.y - aTiming.z, aTiming.x);
    float alive = step(age, aTiming.w);
    float t = clamp(age / aTiming.w, 0.0, 1.0);
    vec3 wp = position + vec3(aCorner.x, 0.0, aCorner.y) * aShape.x;
    vLocal = aCorner;
    vW = position;
    vInfo = vec4(t, alive, aShape.y, aShape.z);
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;

const RING_FRAG = /* glsl */ `
  ${GLSL_HASH}
  varying vec2 vLocal;
  varying vec3 vW;
  varying vec4 vInfo;
  void main() {
    if (vInfo.y < 0.5) discard;
    float t = vInfo.x;
    float d = length(vLocal);
    float r = 0.10 + 0.82 * pow(t, 0.55);
    float w = mix(0.070, 0.150, t);
    float ring = smoothstep(w, 0.0, abs(d - r));
    float ring2 = smoothstep(w * 0.85, 0.0, abs(d - r * 0.56)) * 0.22;
    float flash = exp(-pow(d / (0.12 + 0.28 * t), 2.0)) * (1.0 - smoothstep(0.0, 0.45, t));
    float fade = (1.0 - t) * (1.0 - t);
    float a = (ring + ring2 + flash * 0.8) * fade * vInfo.z * vInfo.y;
    if (a < 0.003) discard;
    float warmAmt = gauss2(vW.xz, vec2(3.8, 3.1), vec2(2.1, 1.9)) * 0.85
                  + gauss2(vW.xz, vec2(-1.2, 2.6), vec2(2.8, 1.0)) * 0.5;
    vec3 col = mix(vec3(0.62, 0.82, 1.0), vec3(1.0, 0.80, 0.54), clamp(warmAmt, 0.0, 0.85));
    gl_FragColor = vec4(col * (0.85 + 0.35 * flash), a);
    ${GLSL_END}
  }
`;

const STREAM_VERT = /* glsl */ `
  attribute vec2 aCorner;  // x: side [-1,1], y: s along stream [0 top → 1 ground]
  attribute vec3 aDir;     // fall velocity direction at this point
  attribute vec4 aShape;   // width, brightness, seed, unused
  uniform float uTime;
  varying vec2 vQ;
  varying vec2 vInfo;
  void main() {
    vec3 dir = normalize(aDir);
    vec3 toCam = cameraPosition - position;
    vec3 side = normalize(cross(dir, toCam) + vec3(1e-5, 0.0, 0.0));
    float w = aShape.x * (0.72 + 0.5 * aCorner.y);
    vec3 p = position + side * aCorner.x * w;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    vQ = vec2(aCorner.x, aCorner.y);
    vInfo = vec2(aShape.z, aShape.y);
  }
`;

const STREAM_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vQ;
  varying vec2 vInfo;
  void main() {
    float across = exp(-vQ.x * vQ.x * 3.2);
    float flow = fract(vQ.y * 8.0 - uTime * 0.72 + vInfo.x * 5.0);
    float pulse = 0.20 + 0.80 * smoothstep(0.14, 0.86, flow) * (0.62 + 0.38 * sin(flow * 10.0 + vInfo.x * 23.0));
    float ends = smoothstep(0.0, 0.07, vQ.y) * (1.0 - smoothstep(0.9, 1.0, vQ.y));
    float a = across * ends * (0.42 + 0.52 * pulse) * vInfo.y;
    if (a < 0.003) discard;
    // normal blending (not additive): pale cyan water reads on both the dark pipe and the bright vending panel
    vec3 col = mix(vec3(0.20, 0.46, 0.82), vec3(0.80, 0.93, 1.0), smoothstep(0.25, 0.9, pulse));
    gl_FragColor = vec4(col, clamp(a, 0.0, 0.94));
    ${GLSL_END}
  }
`;

function buildEave(timeUniforms) {
  const rng = mulberry32(0x0e4a71);
  const A = CFG.awning;
  const groundY = CFG.sidewalkY;
  const emitters = [];

  // 34 stratified slots along the awning lip; ~6 fall in the doorway band and are skipped.
  const SLOTS = 34;
  const xA = A.x0 + 0.05, xB = A.x1 - 0.02;
  for (let i = 0; i < SLOTS; i++) {
    const x = xA + ((i + 0.5) / SLOTS) * (xB - xA) + (rng() - 0.5) * 0.11;
    const zG = A.z + 0.012 + rng() * 0.03;
    const formDur = 0.30 + rng() * 0.30;
    const yTop = A.y - 0.012;
    const pause = 0.72 + rng() * 1.15;
    const radius = 0.031 + rng() * 0.016;
    const brightness = 0.92 + rng() * 0.30;
    const seed = rng();
    const releaseY = yTop - 0.036;
    const fallTime = Math.sqrt((2 * (releaseY - groundY)) / GRAVITY);
    const period = formDur + fallTime + pause;
    const phase = rng() * period;
    if (x > 0.22 && x < 1.36) continue; // leave the doorway sightline clear
    emitters.push({ x, zLip: A.z, zGround: zG, yTop, yGround: groundY, formDur, fallTime, period, phase, radius, brightness, seed });
  }

  // ── falling beads (one draw call) ──────────────────────────────────────────
  const n = emitters.length;
  const pos = new Float32Array(n * 4 * 3);
  const corner = new Float32Array(n * 4 * 2);
  const anchor = new Float32Array(n * 4 * 4);
  const timing = new Float32Array(n * 4 * 4);
  const shape = new Float32Array(n * 4 * 4);
  const idx = [];
  for (let q = 0; q < n; q++) {
    const e = emitters[q];
    for (let k = 0; k < 4; k++) {
      const i = q * 4 + k;
      pos[i * 3] = e.x; pos[i * 3 + 1] = e.yTop; pos[i * 3 + 2] = e.zLip;
      corner[i * 2] = QUAD01[k][0]; corner[i * 2 + 1] = QUAD01[k][1];
      anchor[i * 4] = e.x; anchor[i * 4 + 1] = e.yTop; anchor[i * 4 + 2] = e.zLip; anchor[i * 4 + 3] = e.yGround;
      timing[i * 4] = e.period; timing[i * 4 + 1] = e.phase; timing[i * 4 + 2] = e.formDur; timing[i * 4 + 3] = e.fallTime;
      shape[i * 4] = e.radius; shape[i * 4 + 1] = e.brightness; shape[i * 4 + 2] = e.seed; shape[i * 4 + 3] = 0;
    }
    const b = q * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const beadGeo = new THREE.BufferGeometry();
  beadGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  beadGeo.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
  beadGeo.setAttribute('aAnchor', new THREE.BufferAttribute(anchor, 4));
  beadGeo.setAttribute('aTiming', new THREE.BufferAttribute(timing, 4));
  beadGeo.setAttribute('aShape', new THREE.BufferAttribute(shape, 4));
  beadGeo.setIndex(idx);
  beadGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-1, 1.6, 1.72), 6);
  const beadMat = fxMat({
    uniforms: { uTime: { value: 0 }, uGravity: { value: GRAVITY } },
    vertexShader: DRIP_VERT,
    fragmentShader: DRIP_FRAG,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  timeUniforms.push(beadMat.uniforms.uTime);
  const beadMesh = new THREE.Mesh(beadGeo, beadMat);
  beadMesh.name = 'eave-drips';
  beadMesh.frustumCulled = false;
  beadMesh.renderOrder = 46;

  // ── gutter overflow streams (one draw call, 3 thin ribbons) ────────────────
  const S = CFG.spout;
  // water spilling out of the hopper lip: three thin strands that arc slightly forward as they fall
  const streamDefs = [
    { x0: S.x + 0.022, z0: S.z + 0.020, y0: S.yTop, vx: 0.045, vz: 0.155, w: 0.040, b: 0.98, seed: 0.13 },
    { x0: S.x + 0.000, z0: S.z + 0.032, y0: S.yTop - 0.025, vx: 0.020, vz: 0.185, w: 0.028, b: 0.86, seed: 0.57 },
    { x0: S.x + 0.042, z0: S.z + 0.024, y0: S.yTop - 0.04, vx: 0.070, vz: 0.120, w: 0.020, b: 0.72, seed: 0.83 },
  ];
  const SEG = 10;
  const sPos = [], sCorner = [], sDir = [], sShape = [], sIdx = [];
  const streamBase = [];
  for (const st of streamDefs) {
    const T = Math.sqrt((2 * (st.y0 - groundY)) / GRAVITY);
    streamBase.push({ x: st.x0 + st.vx * T, z: st.z0 + st.vz * T, w: st.w, b: st.b, T });
    const baseIndex = sPos.length / 3;
    for (let k = 0; k <= SEG; k++) {
      const s = k / SEG;
      const tt = s * T;
      const x = st.x0 + st.vx * tt;
      const z = st.z0 + st.vz * tt;
      const y = Math.max(groundY - 0.01, st.y0 - 0.5 * GRAVITY * tt * tt);
      const dir = new THREE.Vector3(st.vx, -GRAVITY * tt, st.vz).normalize();
      for (const side of [-1, 1]) {
        sPos.push(x, y, z);
        sCorner.push(side, s);
        sDir.push(dir.x, dir.y, dir.z);
        sShape.push(st.w, st.b, st.seed, 0);
      }
      if (k < SEG) {
        const a = baseIndex + k * 2;
        sIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }
  const streamGeo = new THREE.BufferGeometry();
  streamGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
  streamGeo.setAttribute('aCorner', new THREE.Float32BufferAttribute(sCorner, 2));
  streamGeo.setAttribute('aDir', new THREE.Float32BufferAttribute(sDir, 3));
  streamGeo.setAttribute('aShape', new THREE.Float32BufferAttribute(sShape, 4));
  streamGeo.setIndex(sIdx);
  streamGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(2.1, 1.5, 1.7), 3);
  const streamMat = fxMat({
    uniforms: { uTime: { value: 0 } },
    vertexShader: STREAM_VERT,
    fragmentShader: STREAM_FRAG,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
  timeUniforms.push(streamMat.uniforms.uTime);
  const streamMesh = new THREE.Mesh(streamGeo, streamMat);
  streamMesh.name = 'gutter-streams';
  streamMesh.frustumCulled = false;
  streamMesh.renderOrder = 47;

  // ── impact rings on the sidewalk: one ring set per falling bead + 3 stream pools ──
  const ringQuads = [];
  const RING_Y = groundY + 0.016; // just above the sidewalk paver top (0.14)
  for (const e of emitters) {
    ringQuads.push({
      anchor: [e.x, RING_Y, e.zGround],
      attrs: {
        aTiming: [e.period, e.phase, e.formDur + e.fallTime, 0.66],
        aShape: [0.24 + 0.05 * e.seed, 0.72 + 0.24 * e.seed, e.seed * 17.3 + 0.4, 0],
      },
    });
  }
  for (let i = 0; i < streamBase.length; i++) {
    const sb = streamBase[i];
    const period = 0.34 + i * 0.055;
    ringQuads.push({
      anchor: [sb.x, RING_Y + 0.002 + i * 0.0015, sb.z],
      attrs: {
        aTiming: [period, i * 0.37 + 0.11, 0.0, period * 0.86],
        aShape: [0.16 + i * 0.026, 0.86, 3.1 + i * 2.3, 0],
      },
    });
  }
  const ringGeo = quadGeometry(
    ringQuads.map((Q) => ({ corners: QUAD11, anchor: Q.anchor, attrs: { aTiming: Q.attrs.aTiming, aShape: Q.attrs.aShape } })),
    { aTiming: 4, aShape: 4 }
  );
  const ringMat = fxMat({
    uniforms: { uTime: { value: 0 } },
    vertexShader: RING_VERT,
    fragmentShader: RING_FRAG,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  timeUniforms.push(ringMat.uniforms.uTime);
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.name = 'eave-impact-rings';
  ringMesh.frustumCulled = false;
  ringMesh.renderOrder = 39;

  return { beads: beadMesh, streams: streamMesh, rings: ringMesh, emitters, streamBase };
}

// ═════════════════════════════════════════════════════════════════════════════
//  4 · PUDDLES — 11 irregular smooth-edged water sheets (base + additive sheen)
// ═════════════════════════════════════════════════════════════════════════════
const PUDDLE_GLSL = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;
  varying vec2 vUV;     // puddle-local coordinates (normalised to the puddle half-extents)
  varying float vRad;   // 0 centre → 1 edge → 1.14 wet halo
  varying float vSeed;
  varying float vStr;   // per-puddle strength (one faint puddle by the zebra)

  ${GLSL_HASH}

  // Light pools that smear across the wet ground (linear-ish colours, matched to the scene layout).
  vec3 sheenTint(vec2 p) {
    vec3 amber = vec3(1.00, 0.58, 0.24);
    vec3 coral = vec3(1.00, 0.24, 0.16);
    vec3 rose  = vec3(1.00, 0.15, 0.28);
    vec3 mint  = vec3(0.28, 0.80, 0.64);
    vec3 teal  = vec3(0.10, 0.48, 0.64);
    vec3 cool  = vec3(0.32, 0.50, 1.00);
    vec3 c = vec3(0.0);
    c += amber * gauss2(p, vec2(-1.3, 3.0), vec2(3.0, 1.0)) * 0.78;                         // shopfront warm spill
    c += mix(amber, coral, 0.5) * gauss2(p, vec2(-1.8, 4.6), vec2(4.0, 1.5)) * 0.45;        // long smear out across the road
    c += amber * gauss2(p, vec2(2.45, -1.9), vec2(0.95, 1.7)) * 0.55;                       // side-window warm spill
    c += coral * gauss2(p, vec2(2.46, 2.05), vec2(0.62, 0.55)) * 0.85;                      // hot vending glow (front)
    c += mint * gauss2(p, vec2(3.24, 2.05), vec2(0.62, 0.55)) * 0.85;                       // cold vending glow (front)
    c += mix(coral, mint, 0.5) * gauss2(p, vec2(2.9, 3.15), vec2(1.0, 1.2)) * 0.40;         // vending pool reaching the road
    c += mix(teal, mint, 0.6) * gauss2(p, vec2(5.2, -2.0), vec2(1.2, 1.9)) * 0.50;          // cool smear on the side road
    c += rose * gauss2(p, vec2(4.9, 0.8), vec2(1.1, 1.0)) * 0.42;                           // rose neon hint at the corner
    c += vec3(1.0, 0.64, 0.26) * gauss2(p, vec2(3.9, 3.25), vec2(1.9, 1.6)) * 1.00;         // street-lamp gold pool
    c += mix(rose, coral, 0.4) * gauss2(p, vec2(5.3, -5.9), vec2(1.5, 1.3)) * 0.80;         // far traffic signal
    c += mix(amber, rose, 0.5) * gauss2(p, vec2(-5.9, 0.4), vec2(1.0, 0.8)) * 0.55;         // alley string lights
    c += cool * 0.028;                                                                       // night-sky ambience
    return c;
  }

  // Two sparse layers of thin, soft raindrop rings (≈2–4 alive per puddle); returns (rings, young-rings).
  vec2 rainRings(vec2 p, float seed, float time) {
    vec2 acc = vec2(0.0);
    for (int layer = 0; layer < 2; layer++) {
      float cs = layer == 0 ? 0.36 : 0.60;
      float rate = layer == 0 ? 1.45 : 1.0;
      float dens = layer == 0 ? 0.42 : 0.26;      // fraction of cells with an active ring
      float sd = seed + float(layer) * 13.7 + 1.0;
      vec2 g = p / cs + sd * 3.1;
      vec2 id0 = floor(g);
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec2 id = id0 + vec2(float(i), float(j));
          vec2 h = hash22(id + sd * 1.7);
          float on = step(1.0 - dens, hash21(id * 2.3 + sd * 4.1));
          float life = fract(time * rate * (0.7 + 0.6 * h.x) + h.y);
          vec2 ctr = id + 0.5 + (hash22(id + 7.3 + sd) - 0.5) * 0.5;
          float d = length(g - ctr) * cs;
          float rmax = cs * (0.22 + 0.12 * h.x);
          float r = rmax * pow(life, 0.62);
          float w = mix(0.008, 0.021, life);
          float ring = smoothstep(w, 0.0, abs(d - r)) * pow(1.0 - life, 1.4) * smoothstep(0.0, 0.08, life);
          acc.x += ring * on;
          acc.y += ring * on * (1.0 - smoothstep(0.0, 0.25, life));
        }
      }
    }
    return acc;
  }
`;

const PUDDLE_BASE_FRAG = /* glsl */ `
  ${PUDDLE_GLSL}
  void main() {
    float edge = 1.0 - smoothstep(0.80, 1.0, vRad);
    float halo = (1.0 - smoothstep(1.0, 1.14, vRad)) * (1.0 - edge);
    vec2 rings = rainRings(vUV, vSeed, uTime);
    float fres = pow(1.0 - clamp(normalize(cameraPosition - vWorld).y, 0.0, 1.0), 2.0);
    float n = vnoise(vUV * 3.1 + vSeed * 11.7);
    // dark translucent blue-violet water (alpha .25–.5) — the wet mirror underneath stays visible
    vec3 deep = mix(vec3(0.010, 0.011, 0.036), vec3(0.026, 0.038, 0.096), 0.25 + 0.35 * n + 0.34 * fres);
    vec3 tint = sheenTint(vWorld.xz);
    vec3 col = deep + tint * (0.008 + 0.012 * n);
    // soft, darker waterline rim (inkier, slightly more opaque) + a faint cool glint
    float rim = smoothstep(0.78, 0.97, vRad);
    col = mix(col, vec3(0.004, 0.008, 0.024), rim * 0.55);
    float glintRim = smoothstep(0.90, 0.955, vRad) * (1.0 - smoothstep(0.955, 0.998, vRad));
    col += vec3(0.17, 0.24, 0.42) * glintRim * 0.30;
    col += vec3(0.36, 0.54, 0.95) * rings.x * 0.055;
    float alpha = edge * 0.37 + halo * 0.13 + rim * 0.09 + glintRim * 0.035 + rings.x * 0.05;
    alpha = clamp(alpha * vStr, 0.0, 0.52);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
    ${GLSL_END}
  }
`;

const PUDDLE_GLOW_FRAG = /* glsl */ `
  ${PUDDLE_GLSL}
  void main() {
    float edge = 1.0 - smoothstep(0.72, 1.0, vRad);
    vec2 p = vWorld.xz;
    vec2 rings = rainRings(vUV, vSeed, uTime);
    vec3 tint = sheenTint(p);
    float n1 = vnoise(p * vec2(2.2, 1.3) + vec2(uTime * 0.10, -uTime * 0.06));
    // broken smear bands — neon caught in the ripples (kept low: a hint, not a fill)
    float band = 0.5 + 0.5 * sin(p.y * 7.6 + 2.4 * vnoise(p * vec2(1.9, 0.8)) + uTime * 0.28);
    float streak = 0.22 + 0.78 * pow(band, 2.6);
    vec3 col = tint * (0.058 + 0.044 * n1) * streak * edge;
    // expanding ring light (thin, soft)
    col += vec3(0.46, 0.68, 0.98) * rings.x * (0.18 + 0.12 * rings.y);
    // gentle sky sheen at grazing angles
    float fres = pow(1.0 - clamp(normalize(cameraPosition - vWorld).y, 0.0, 1.0), 2.5);
    col += vec3(0.13, 0.20, 0.38) * (0.028 + 0.065 * fres) * (0.40 + 0.60 * n1) * edge;
    // sparse tiny sparkle glints
    float glint = pow(vnoise(p * 23.0 + vec2(uTime * 0.7, -uTime * 0.5)), 14.0);
    col += vec3(0.68, 0.80, 1.0) * glint * 0.18 * edge;
    // faint cool glint on the waterline
    float glintRim = smoothstep(0.90, 0.955, vRad) * (1.0 - smoothstep(0.955, 0.998, vRad));
    col += vec3(0.24, 0.32, 0.55) * glintRim * 0.05;
    gl_FragColor = vec4(col * vStr, 1.0);
    ${GLSL_END}
  }
`;

const PUDDLE_VERT = /* glsl */ `
  attribute vec2 aUV;
  attribute float aRad;
  attribute float aSeed;
  attribute float aStr;
  varying vec3 vWorld;
  varying vec2 vUV;
  varying float vRad;
  varying float vSeed;
  varying float vStr;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vUV = aUV;
    vRad = aRad;
    vSeed = aSeed;
    vStr = aStr;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

function buildPuddles(timeUniforms) {
  const ANG = 44;
  const RINGS = [0.36, 0.62, 0.82, 0.93, 1.0, 1.14];
  const positions = [], uvs = [], rads = [], seeds = [], strs = [], indices = [];
  const puddleInfo = [];
  for (const p of CFG.puddles) {
    const ph = [p.seed * 2.1, p.seed * 3.7 + 1.1, p.seed * 5.3 + 2.2, p.seed * 7.9 + 0.4];
    const prof = (th) =>
      1 + 0.17 * Math.sin(2 * th + ph[0]) + 0.10 * Math.sin(3 * th + ph[1]) +
      0.055 * Math.sin(5 * th + ph[2]) + 0.028 * Math.sin(7 * th + ph[3]);
    const profs = [];
    let maxR = 0;
    for (let a = 0; a < ANG; a++) {
      const pr = prof((a / ANG) * TAU);
      profs.push(pr);
      if (pr > maxR) maxR = pr;
    }
    const cr = Math.cos(p.rot), sr = Math.sin(p.rot);
    const base = positions.length / 3;
    // centre vertex
    positions.push(p.x, p.y, p.z);
    uvs.push(0, 0); rads.push(0); seeds.push(p.seed); strs.push(p.strength);
    for (let r = 0; r < RINGS.length; r++) {
      const rr = RINGS[r];
      for (let a = 0; a < ANG; a++) {
        const th = (a / ANG) * TAU;
        const k = (profs[a] / maxR) * rr;
        const u = Math.cos(th) * k, v = Math.sin(th) * k;
        const lx = u * p.sx, lz = v * p.sz;
        positions.push(p.x + lx * cr - lz * sr, p.y, p.z + lx * sr + lz * cr);
        uvs.push(u, v); rads.push(rr); seeds.push(p.seed); strs.push(p.strength);
      }
    }
    // centre fan
    for (let a = 0; a < ANG; a++) {
      const a0 = base + 1 + a;
      const a1 = base + 1 + ((a + 1) % ANG);
      indices.push(base, a1, a0);
    }
    // ring quads
    for (let r = 0; r < RINGS.length - 1; r++) {
      const r0 = base + 1 + r * ANG;
      const r1 = base + 1 + (r + 1) * ANG;
      for (let a = 0; a < ANG; a++) {
        const a1 = (a + 1) % ANG;
        indices.push(r0 + a, r0 + a1, r1 + a1, r0 + a, r1 + a1, r1 + a);
      }
    }
    puddleInfo.push({ ...p, base });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('aUV', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aRad', new THREE.Float32BufferAttribute(rads, 1));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  g.setAttribute('aStr', new THREE.Float32BufferAttribute(strs, 1));
  g.setIndex(indices);
  g.computeBoundingSphere();

  const mk = (frag, blending, order, name) => {
    const mat = fxMat({
      uniforms: { uTime: { value: 0 } },
      vertexShader: PUDDLE_VERT,
      fragmentShader: frag,
      blending,
      side: THREE.DoubleSide,
    });
    timeUniforms.push(mat.uniforms.uTime);
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return mesh;
  };
  const baseMesh = mk(PUDDLE_BASE_FRAG, THREE.NormalBlending, 33, 'puddle-water');
  const glowMesh = mk(PUDDLE_GLOW_FRAG, THREE.AdditiveBlending, 35, 'puddle-sheen');
  return { baseMesh, glowMesh, puddleInfo };
}

// ═════════════════════════════════════════════════════════════════════════════
//  5 · RAIN ON GLASS — procedural beads + slow sliding drops on fixed windows
//       front: world x → uv.x, world y → uv.y     side: world z → uv.x, world y → uv.y
// ═════════════════════════════════════════════════════════════════════════════
const GLASS_VERT = /* glsl */ `
  attribute vec2 aP; // metres along window [0,W], metres up from window bottom [0,H]
  varying vec2 vP;
  void main() {
    vP = aP;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  }
`;

const GLASS_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uWidth;
  uniform float uHeight;
  uniform float uSeed;
  uniform float uDensity;   // per-window density trim (side glass is long → slightly sparser)

  ${GLSL_HASH}

  // Static beads in one jittered grid cell layer. Returns (body, darkRim, highlight).
  vec3 beadLayer(vec2 p, vec2 cell, float density, float rMin, float rMax, float seed, float hiGain) {
    vec2 g = p / cell;
    vec2 id = floor(g);
    vec2 f = fract(g);
    float on = step(1.0 - density, hash21(id * 1.31 + seed * 17.7));
    vec2 c = 0.5 + (hash22(id * 2.03 + seed * 5.1 + 3.7) - 0.5) * 0.62;
    float r = mix(rMin, rMax, pow(hash21(id * 3.77 + seed * 9.2 + 1.3), 2.2));
    vec2 d = (f - c) * cell;
    float dlen = length(d * vec2(1.0, 0.93));
    float body = 1.0 - smoothstep(r * 0.55, r, dlen);
    float rim = smoothstep(r * 1.15, r * 0.95, dlen) * (1.0 - smoothstep(r * 0.95, r * 0.62, dlen));
    // upper-left key glint + faint lower-right bounce
    float hi = 1.0 - smoothstep(r * 0.10, r * 0.42, length(d - vec2(-r * 0.34, r * 0.36)));
    hi += 0.3 * (1.0 - smoothstep(0.0, r * 0.2, length(d - vec2(r * 0.3, -r * 0.22))));
    return vec3(body, rim, hi * hiGain) * on;
  }

  // One layer of slow sliding drops with wobbling tails. Returns (body, darkRim, highlight).
  vec3 slideLayer(vec2 p, float colW, float seed) {
    float W = uWidth, H = uHeight;
    float col = floor(p.x / colW);
    vec2 hh = hash22(vec2(col * 1.37 + 3.1, seed * 7.3));
    float h1 = hh.x, h2 = hh.y;
    float colOn = step(0.72, hash11(col * 5.13 + seed * 11.0)); // ~28% of columns → 2–4 drops per window
    float cx = (col + 0.5 + (h1 - 0.5) * 0.55) * colW;
    float speed = mix(0.055, 0.14, hash11(col * 2.71 + seed * 3.3));
    float trailLen = mix(0.30, 0.80, hash11(col * 7.19 + seed * 5.7));
    float gap = 0.4;
    float cycle = H + trailLen + gap;
    float travel = mod(uTime * speed + h2 * cycle, cycle);
    float headY = H + 0.06 - travel;
    // wavy path; head follows the same path
    float wob = 0.011 * sin(p.y * 17.0 + h1 * 21.0) + 0.005 * sin(p.y * 37.0 + h2 * 13.0);
    float dx = p.x - (cx + wob);
    float dy = p.y - headY;
    float headR = mix(0.034, 0.054, hash11(col * 9.7 + seed * 1.9));
    float headWob = 0.011 * sin(headY * 17.0 + h1 * 21.0) + 0.005 * sin(headY * 37.0 + h2 * 13.0);
    vec2 dh = vec2(p.x - (cx + headWob), p.y - headY);
    float dlen = length(dh * vec2(1.0, 0.9));
    float headBody = 1.0 - smoothstep(headR * 0.55, headR, dlen);
    float headRim = smoothstep(headR * 1.17, headR * 0.96, dlen) * (1.0 - smoothstep(headR * 0.96, headR * 0.62, dlen));
    float headHi = 1.0 - smoothstep(headR * 0.12, headR * 0.44, length(dh - vec2(-headR * 0.32, headR * 0.36)));
    // trail: continuous wet hairline + scattered beadlets fading upward
    float trailMask = step(0.0, dy) * (1.0 - smoothstep(trailLen * 0.5, trailLen, dy));
    float sN = clamp(dy / trailLen, 0.0, 1.0);
    float thin = exp(-dx * dx / (0.0064 * 0.0064)) * 0.64;
    float bc = dy / 0.046;
    float bid = floor(bc);
    float bf = fract(bc) - 0.5;
    float bh = hash11(bid * 3.71 + col * 13.7 + seed * 7.0);
    float beadOn = step(0.28, bh);
    float br = mix(0.010, 0.022, bh) * (1.0 - 0.45 * sN);
    vec2 bd = vec2(dx - (bh - 0.5) * 0.020, bf * 0.046);
    float trailBead = (1.0 - smoothstep(br * 0.4, br, length(bd))) * beadOn;
    float trailHi = (1.0 - smoothstep(0.0, br * 0.5, length(bd - vec2(-br * 0.3, br * 0.32)))) * beadOn;
    float tBody = (thin + trailBead * 1.0) * trailMask;
    vec3 res = vec3(headBody + tBody * 0.8, headRim, headHi + trailHi * trailMask * (1.0 - 0.3 * sN));
    return res * colOn;
  }

  varying vec2 vP;
  void main() {
    vec2 p = vP;
    // keep droplets away from the frame edges so they never hang in mid-air
    float edge = smoothstep(0.0, 0.06, p.x) * smoothstep(uWidth, uWidth - 0.06, p.x)
               * smoothstep(0.0, 0.06, p.y) * smoothstep(uHeight, uHeight - 0.06, p.y);
    if (edge < 0.001) discard;

    vec3 acc = vec3(0.0);
    acc += beadLayer(p, vec2(0.085, 0.098), 0.17, 0.008, 0.020, uSeed + 1.0, 1.0) * vec3(0.9, 0.9, 0.8);
    acc += beadLayer(p, vec2(0.130, 0.150), 0.18, 0.014, 0.030, uSeed + 4.0, 1.0);
    acc += beadLayer(p, vec2(0.235, 0.265), 0.24, 0.024, 0.044, uSeed + 9.0, 1.0) * vec3(1.0, 1.0, 1.10);
    acc += slideLayer(p, 0.34, uSeed + 2.0);
    acc += slideLayer(p, 0.72, uSeed + 13.0) * 0.82;

    float dens = edge * uDensity;
    float body = clamp(acc.x, 0.0, 1.6) * dens;
    float rim = clamp(acc.y, 0.0, 1.6) * dens;
    float hi = clamp(acc.z, 0.0, 1.8) * dens;

    float aRim = clamp(rim * 0.28, 0.0, 0.48);
    float aBody = clamp(body * 0.17, 0.0, 0.56);
    float aHi = clamp(hi * 0.74, 0.0, 0.94);
    float alpha = clamp(aRim + aBody + aHi, 0.0, 0.92);
    if (alpha < 0.004) discard;
    vec3 cRim = vec3(0.030, 0.075, 0.16);
    vec3 cBody = vec3(0.56, 0.80, 1.0);
    vec3 cHi = vec3(1.0);
    vec3 col = (cRim * aRim + cBody * aBody + cHi * aHi) / max(aRim + aBody + aHi, 1e-4);
    gl_FragColor = vec4(col, alpha);
    ${GLSL_END}
  }
`;

function buildGlass(timeUniforms) {
  const meshes = [];
  const defs = [
    { name: 'glass-rain-front', order: 44, seed: 3.7,
      // quad in the XY plane facing +z, at z = 0.750
      verts: [[-4.22, 0.52, 0.750], [-0.08, 0.52, 0.750], [-0.08, 2.54, 0.750], [-4.22, 2.54, 0.750]],
      p: [[0, 0], [4.14, 0], [4.14, 2.02], [0, 2.02]], W: 4.14, H: 2.02 },
    { name: 'glass-rain-side', order: 45, seed: 8.3, density: 0.82,
      // wrap-around side glazing in lead's shell: x=1.862, plane 4.37 wide centred z=-1.765 → z ∈ [-3.95, 0.42];
      // mullions at z = -3.93, -2.50, -1.05, 0.40 (x 1.86–1.95) sit in front of this overlay and depth-mask the drops.
      verts: [[1.870, 0.52, -3.91], [1.870, 0.52, 0.39], [1.870, 2.54, 0.39], [1.870, 2.54, -3.91]],
      p: [[0, 0], [4.30, 0], [4.30, 2.02], [0, 2.02]], W: 4.30, H: 2.02 },
  ];
  for (const D of defs) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(D.verts.flat(), 3));
    g.setAttribute('aP', new THREE.Float32BufferAttribute(D.p.flat(), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeBoundingSphere();
    const mat = fxMat({
      uniforms: {
        uTime: { value: 0 },
        uWidth: { value: D.W },
        uHeight: { value: D.H },
        uSeed: { value: D.seed },
        uDensity: { value: D.density ?? 1.0 },
      },
      vertexShader: GLASS_VERT,
      fragmentShader: GLASS_FRAG,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    timeUniforms.push(mat.uniforms.uTime);
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = D.name;
    mesh.frustumCulled = false;
    mesh.renderOrder = D.order;
    meshes.push(mesh);
  }
  return meshes;
}

// ═════════════════════════════════════════════════════════════════════════════
//  6 · MIST (low ground haze + warm canopy haze), WARM LAMP CONE, FLOATING MOTES
// ═════════════════════════════════════════════════════════════════════════════
const MIST_VERT = /* glsl */ `
  attribute vec2 aCorner;
  attribute vec2 aSize;   // width, height (m)
  attribute vec4 aParams; // alpha, seed, drift, unused
  attribute vec3 aColor;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vColor;
  varying vec4 vParams;
  varying vec2 vWorldXZ;
  void main() {
    vec3 c = position;
    c.x += sin(uTime * 0.06 + aParams.y * 6.283) * aParams.z;
    c.z += cos(uTime * 0.045 + aParams.y * 4.0) * aParams.z * 0.55;
    vec3 toCam = cameraPosition - c;
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam) + vec3(1e-5, 0.0, 0.0));
    vec3 wp = c + right * aCorner.x * aSize.x * 0.5 + vec3(0.0, 1.0, 0.0) * aCorner.y * aSize.y * 0.5;
    vUv = aCorner;
    vColor = aColor;
    vParams = aParams;
    vWorldXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;

const MIST_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vColor;
  varying vec4 vParams;
  varying vec2 vWorldXZ;
  ${GLSL_HASH}
  void main() {
    vec2 q = vUv;
    vec2 qe = q * vec2(1.0, 0.82);
    float r2 = dot(qe, qe);
    if (r2 > 1.0) discard;
    float blob = pow(1.0 - r2, 1.9);
    float n1 = vnoise(vec2(q.x * 2.6 + vParams.y * 13.0 + uTime * 0.035 + vWorldXZ.x * 0.08, q.y * 1.5 - uTime * 0.02));
    float n2 = vnoise(vec2(q.x * 5.2 - uTime * 0.045 + vParams.y * 5.0, q.y * 2.8 + vParams.y * 7.0));
    float mask = blob * (0.42 + 0.58 * smoothstep(0.18, 0.82, n1)) * (0.68 + 0.32 * n2);
    float a = mask * vParams.x;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor, a);
    ${GLSL_END}
  }
`;

const CONE_VERT = /* glsl */ `
  attribute float aAlpha;
  varying vec3 vWorld;
  varying vec3 vN;
  varying float vA;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vA = aAlpha;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CONE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uGround;
  uniform float uLampY;
  varying vec3 vWorld;
  varying vec3 vN;
  varying float vA;
  ${GLSL_HASH}
  void main() {
    vec3 V = normalize(cameraPosition - vWorld);
    // brightest where the cone wall faces the camera; soft at silhouette
    float body = pow(abs(dot(normalize(vN), V)), 1.65);
    float h = clamp((vWorld.y - uGround) / max(uLampY - uGround, 0.01), 0.0, 1.0);
    float vert = mix(0.28, 1.0, smoothstep(0.0, 0.88, h));
    float n = 0.80 + 0.20 * vnoise(vec2(vWorld.x * 2.1 + vWorld.z * 1.7, vWorld.y * 1.7 - uTime * 0.10));
    float a = body * vert * n * vA;
    if (a < 0.002) discard;
    gl_FragColor = vec4(uColor, a);
    ${GLSL_END}
  }
`;

const MOTE_VERT = /* glsl */ `
  attribute vec4 aSeed; // phase, size (m), brightness, drift amplitude
  uniform float uTime;
  uniform float uPointScale;
  varying float vBright;
  void main() {
    float ph = aSeed.x * 6.2831;
    vec3 p = position;
    float amp = aSeed.w;
    p.x += sin(uTime * 0.23 + ph * 3.0) * amp + sin(uTime * 0.11 + ph) * amp * 0.6;
    p.y += sin(uTime * 0.17 + ph * 2.0) * amp * 0.7;
    p.z += cos(uTime * 0.19 + ph * 1.7) * amp * 0.8;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSeed.y * uPointScale / max(-mv.z, 0.6), 1.4, 7.0);
    vBright = aSeed.z * (0.5 + 0.5 * sin(uTime * (0.55 + aSeed.x * 0.9) + ph * 5.0));
  }
`;

const MOTE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vBright;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    float a = pow(max(0.0, 1.0 - d), 2.2) * vBright;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
    ${GLSL_END}
  }
`;

function buildMist(timeUniforms) {
  const cool = new THREE.Color(0x7f9ee0);
  const warm = new THREE.Color(0xffb56e);
  const teal = new THREE.Color(0x8fe0cf);
  const defs = [
    // low ground mist — a faint blue breath along the road edges, never greying the store
    { x: 0.2, y: 0.62, z: 7.1, w: 8.5, h: 1.8, a: 0.085, col: cool, drift: 0.7, seed: 0.11 },
    { x: -5.5, y: 0.52, z: 6.2, w: 4.6, h: 1.4, a: 0.065, col: cool, drift: 0.5, seed: 0.37 },
    { x: 6.4, y: 0.58, z: 4.6, w: 4.2, h: 1.6, a: 0.070, col: cool.clone().lerp(warm, 0.45), drift: 0.5, seed: 0.53 },
    { x: 6.6, y: 0.64, z: -1.6, w: 4.0, h: 1.8, a: 0.075, col: cool, drift: 0.6, seed: 0.71 },
    { x: 5.3, y: 0.62, z: -6.2, w: 4.6, h: 1.7, a: 0.060, col: cool, drift: 0.5, seed: 0.89 },
    { x: 2.9, y: 0.42, z: -0.6, w: 2.6, h: 1.0, a: 0.040, col: cool.clone().lerp(teal, 0.5), drift: 0.25, seed: 0.21 },
    { x: 0.4, y: 0.74, z: -7.0, w: 7.2, h: 1.9, a: 0.055, col: cool, drift: 0.7, seed: 0.43 },
    { x: -6.4, y: 0.50, z: -1.6, w: 3.2, h: 1.3, a: 0.045, col: cool, drift: 0.4, seed: 0.67 },
    // warm haze pooling around the street-lamp cone (lamp head at 3.66, 4.32, 3.02)
    { x: 3.95, y: 0.52, z: 3.25, w: 3.2, h: 1.15, a: 0.075, col: warm, drift: 0.3, seed: 0.59 },
    // gentle warm haze under the canopy downlights (kept faint; never fogs the interior)
    { x: -2.6, y: 2.47, z: 1.44, w: 4.0, h: 1.1, a: 0.036, col: warm, drift: 0.12, seed: 0.31 },
    { x: 0.9, y: 2.47, z: 1.44, w: 2.6, h: 1.0, a: 0.028, col: warm, drift: 0.12, seed: 0.73 },
  ];
  const n = defs.length;
  const pos = new Float32Array(n * 4 * 3);
  const corner = new Float32Array(n * 4 * 2);
  const size = new Float32Array(n * 4 * 2);
  const params = new Float32Array(n * 4 * 4);
  const col = new Float32Array(n * 4 * 3);
  const idx = [];
  defs.forEach((d, q) => {
    for (let k = 0; k < 4; k++) {
      const i = q * 4 + k;
      pos[i * 3] = d.x; pos[i * 3 + 1] = d.y; pos[i * 3 + 2] = d.z;
      corner[i * 2] = QUAD11[k][0]; corner[i * 2 + 1] = QUAD11[k][1];
      size[i * 2] = d.w; size[i * 2 + 1] = d.h;
      params[i * 4] = d.a; params[i * 4 + 1] = d.seed; params[i * 4 + 2] = d.drift; params[i * 4 + 3] = 0;
      col[i * 3] = d.col.r; col[i * 3 + 1] = d.col.g; col[i * 3 + 2] = d.col.b;
    }
    const b = q * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 2));
  g.setAttribute('aParams', new THREE.BufferAttribute(params, 4));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 22);
  const mat = fxMat({
    uniforms: { uTime: { value: 0 } },
    vertexShader: MIST_VERT,
    fragmentShader: MIST_FRAG,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  timeUniforms.push(mat.uniforms.uTime);
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'mist-haze';
  mesh.frustumCulled = false;
  mesh.renderOrder = 48;
  return mesh;
}

function buildLampCone(timeUniforms) {
  const L = CFG.lamp;
  const top = L.y + 0.02;
  const bottom = L.ground + 0.02;
  const defs = [
    { rTop: 0.09, rBottom: 1.50, alpha: 0.19 }, // inner warm shaft
    { rTop: 0.20, rBottom: 2.35, alpha: 0.060 }, // soft outer veil
  ];
  const pos = [], nrm = [], al = [];
  for (const d of defs) {
    const h = top - bottom;
    const cg = new THREE.CylinderGeometry(d.rTop, d.rBottom, h, 48, 8, true).toNonIndexed();
    cg.translate(L.x, (top + bottom) * 0.5, L.z);
    const p = cg.attributes.position.array, nn = cg.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      pos.push(p[i], p[i + 1], p[i + 2]);
      nrm.push(nn[i], nn[i + 1], nn[i + 2]);
      al.push(d.alpha);
    }
    cg.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aAlpha', new THREE.Float32BufferAttribute(al, 1));
  g.computeBoundingSphere();
  const mat = fxMat({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xffd39a) },
      uGround: { value: L.ground },
      uLampY: { value: L.y },
    },
    vertexShader: CONE_VERT,
    fragmentShader: CONE_FRAG,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  timeUniforms.push(mat.uniforms.uTime);
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'lamp-cone';
  mesh.frustumCulled = false;
  mesh.renderOrder = 50;
  return mesh;
}

function buildMotes(timeUniforms) {
  const rng = mulberry32(0x3f0a);
  const L = CFG.lamp;
  const list = [];
  // 34 motes drifting inside the warm lamp cone
  for (let i = 0; i < 34; i++) {
    const h = 0.35 + rng() * 3.6; // height above ground
    const tt = (L.y - h) / (L.y - L.ground); // 0 at lamp, 1 at ground
    const rr = Math.pow(rng(), 0.62) * (0.22 + 1.35 * tt) * 0.85;
    const ang = rng() * TAU;
    list.push({
      x: L.x + Math.cos(ang) * rr, y: L.ground + h, z: L.z + Math.sin(ang) * rr,
      phase: rng(), size: 0.020 + rng() * 0.026, bright: 0.28 + rng() * 0.42, amp: 0.12 + rng() * 0.26,
    });
  }
  // 6 motes drifting under the canopy — half left of the door, half right of it
  for (let i = 0; i < 6; i++) {
    const right = i >= 3;
    list.push({
      x: right ? 1.52 + rng() * 0.34 : -4.0 + rng() * 3.9,
      y: 0.5 + rng() * 2.1, z: 1.42 + rng() * 0.7,
      phase: rng(), size: 0.016 + rng() * 0.018, bright: 0.20 + rng() * 0.26, amp: 0.1 + rng() * 0.18,
    });
  }
  const n = list.length;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n * 4);
  list.forEach((m, i) => {
    pos[i * 3] = m.x; pos[i * 3 + 1] = m.y; pos[i * 3 + 2] = m.z;
    seed[i * 4] = m.phase; seed[i * 4 + 1] = m.size; seed[i * 4 + 2] = m.bright; seed[i * 4 + 3] = m.amp;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(3.4, 2.5, 2.8), 5);
  const mat = fxMat({
    uniforms: {
      uTime: { value: 0 },
      uPointScale: { value: 1600 },
      uColor: { value: new THREE.Color(0xffd9a6) },
    },
    vertexShader: MOTE_VERT,
    fragmentShader: MOTE_FRAG,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  timeUniforms.push(mat.uniforms.uTime);
  const pts = new THREE.Points(g, mat);
  pts.name = 'lamp-motes';
  pts.frustumCulled = false;
  pts.renderOrder = 51;
  return { pts, mat };
}

// ═════════════════════════════════════════════════════════════════════════════
//  buildFX — assemble everything
// ═════════════════════════════════════════════════════════════════════════════
export function buildFX(ctx = {}) {
  const group = new THREE.Group();
  group.name = 'fx-atmosphere';
  const timeUniforms = [];

  // 1 · rain layers
  for (const m of buildRain(timeUniforms)) group.add(m);
  // 2 · splash crowns
  group.add(buildCrowns(timeUniforms));
  // 3 · eave drips, gutter streams, impact ripples
  const eave = buildEave(timeUniforms);
  group.add(eave.beads, eave.streams, eave.rings);
  // 4 · puddles
  const puddles = buildPuddles(timeUniforms);
  group.add(puddles.glowMesh, puddles.baseMesh);
  // 5 · rain on glass
  for (const m of buildGlass(timeUniforms)) group.add(m);
  // 6 · haze, lamp cone, motes
  group.add(buildMist(timeUniforms));
  group.add(buildLampCone(timeUniforms));
  const motes = buildMotes(timeUniforms);
  group.add(motes.pts);

  const sizeTmp = new THREE.Vector2();
  const fallbackCamera = ctx.camera || null;

  function update(time = 0, dt = 0, camera = fallbackCamera) {
    const t = Number.isFinite(time) ? time : 0;
    for (let i = 0; i < timeUniforms.length; i++) timeUniforms[i].value = t;
    // metre → pixel scale for the additive motes (adapts to DPR, fov and resize)
    if (camera && ctx.renderer && ctx.renderer.getDrawingBufferSize) {
      ctx.renderer.getDrawingBufferSize(sizeTmp);
      const fov = THREE.MathUtils.degToRad(camera.fov || 34);
      motes.mat.uniforms.uPointScale.value = sizeTmp.y / (2 * Math.tan(fov * 0.5));
    }
  }

  return { group, update };
}
