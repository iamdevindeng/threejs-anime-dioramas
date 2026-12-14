import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  PALETTE, LAYOUT, TAU, clamp, lerp, smoothstep, mulberry32,
  toonVertexMaterial, makeCanvasTexture,
} from './core.js';

/* ============================================================================
 * 潮見港 · tide-life — seagulls, underwater fish schools & tender water drips
 * ----------------------------------------------------------------------------
 *  · 9 toon gulls, all layer 0 (opaque, so post outlines + reflects them):
 *      5 high-loop gliders + 1 skimmer that periodically drops low over the
 *      water (+ wake ripples) + 3 perched gulls on LAYOUT.perches.
 *      Instanced meshes: bodies / L wings / R wings / perched bodies /
 *      perched heads → only 5 draw calls for all nine birds.
 *  · 28 underwater fish in 3 schools (silver-teal sardines, coral, butter):
 *      instanced colour variants (6 draw calls total), forked wiggling tails,
 *      merged eyes/fins. Placed in the front & right cut-away windows so the
 *      front/right aqua glass at z≈11.012 / x≈11.012 reveals them (the water
 *      TOP is opaque, so the fish hug the cut-away glass).
 *  · 6 pooled drip emitters (lampA ring rim, boat A bow pulpit, boat C canopy
 *      corner, umbrella rim, waiting-room eave, warehouse eave): forming bead
 *      → falling elongated drop with gravity → tiny bounce + expanding ring.
 *  · 2 seabed bubble streams (instanced) near (7.4,9.6) & (5.4,9.5).
 *  · Transparent FX (drops, ripples, bubbles) are BasicMaterial + depthWrite
 *      false + userData.noOutline, renderOrder 11–13, layer 0.
 *  update(t, dt, env) is analytic in t (deterministic, seek-safe); env.gust
 *  modulates wing amplitude/flap power + ripple sparkle, env.rain gates very
 *  dry drip cycles & brightness, env.sun lifts glints.
 * ========================================================================== */

const C = (hex) => new THREE.Color(hex);
const ONE = new THREE.Vector3(1, 1, 1);
const mod = (a, n) => ((a % n) + n) % n;
const wrapAngle = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

/* ----------------------------------------------------------------------------
 *  DRIP EMITTERS — nudge coordinates here if world/boats/props shift.
 *  surface: 'deck' → splash ring at y≈0.038 on the deck; 'water' → y≈-0.588.
 *  position = point where the drop releases (and falls straight down).
 * -------------------------------------------------------------------------- */
export const DRIP_EMITTERS = [
  // lampA ring-shade lowest rim: ring centre ≈(-2.73, 3.72, 4.36), radius 0.28, tube 0.065
  { id: 'lampA',         pos: [-2.74, 3.36, 4.36],  surface: 'deck',  period: 4.2, offset: 0.25, pre: 0.66, size: 1.00, ringLife: 0.86 },
  // boat A port bow-pulpit top rail (boatwright final: world ≈ (0.85, 0.285, 8.75) → 4cm outboard of hull, open water)
  { id: 'boatA',         pos: [0.85, 0.285, 8.75],  surface: 'water', period: 3.4, offset: 1.35, pre: 0.58, size: 0.86, ringLife: 1.00 },
  // boat C canopy-frame top starboard-forward corner (boatwright ≈ (1.62, 1.88, 0.58)); nudge x outboard if hull covers the ring
  { id: 'boatC',         pos: [2.14, 1.88, 0.58],   surface: 'water', period: 4.6, offset: 2.55, pre: 0.62, size: 0.98, ringLife: 1.05 },
  // transparent umbrella rim by the steps (leaning) → wet deck beside the stair foot
  { id: 'umbrella',      pos: [-2.86, 1.03, 9.50],  surface: 'deck',  period: 5.2, offset: 0.55, pre: 0.56, size: 0.86, ringLife: 0.80 },
  // waiting-room eave → back-wharf deck
  { id: 'waitingEave',   pos: [1.65, 2.55, -7.35],  surface: 'deck',  period: 3.9, offset: 1.05, pre: 0.64, size: 0.92, ringLife: 0.86 },
  // warehouse eave corner → water just beyond the back-wharf edge
  { id: 'warehouseEave', pos: [-3.45, 2.62, -6.10], surface: 'deck', period: 5.0, offset: 2.70, pre: 0.60, size: 0.94, ringLife: 0.95 },
];

const GRAVITY = 7.2;
const DECK_Y = 0.0;
const WATER_Y = LAYOUT.waterY;             // -0.62
const RING_DECK_Y = 0.038;
const RING_WATER_Y = WATER_Y + 0.032;      // -0.588

/* ============================================================================
 *  small geometry helpers
 * ========================================================================== */

function tintGeo(geo, color) {
  const c = color instanceof THREE.Color ? color : new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function cleanGeo(geo) {
  for (const k of Object.keys(geo.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'color') geo.deleteAttribute(k);
  }
  return geo;
}

/** non-indexed, transformed, vertex-coloured copy of a geometry */
function coloredPart(geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(pos[0], pos[1], pos[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'XYZ')),
    new THREE.Vector3(scale[0] ?? scale, scale[1] ?? scale, scale[2] ?? scale),
  );
  g.applyMatrix4(m);
  tintGeo(g, color);
  return cleanGeo(g);
}

function ell(rx, ry, rz, color, pos, rot = [0, 0, 0], seg = 14, rings = 9) {
  return coloredPart(new THREE.SphereGeometry(1, seg, rings), color, pos, rot, [rx, ry, rz]);
}

function limb(a, b, rA, rB, color, seg = 7) {
  const A = new THREE.Vector3(a[0], a[1], a[2]);
  const B = new THREE.Vector3(b[0], b[1], b[2]);
  const dir = B.clone().sub(A);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(rB, rA, len, seg, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, ONE);
  g.applyMatrix4(m);
  tintGeo(g, color);
  return cleanGeo(g.index ? g.toNonIndexed() : g);
}

function mergeParts(parts) {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('life: geometry merge failed');
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/* ============================================================================
 *  SEAGULL GEOMETRY
 *  local frame: +Z forward, +Y up. Flying gulls are centred on the body;
 *  perched gulls stand with feet at y = 0.
 * ========================================================================== */

const GULL_COL = {
  cream: '#fff8ea',
  creamLight: '#fffcf3',
  creamWarm: '#fbf1dc',
  mantle: '#e2e9e4',
  mantleShade: '#cdd9d6',
  beak: '#f8b24a',
  beakLow: '#ea8e42',
  spot: '#e35d4b',
  eye: '#1c3038',
  shine: '#fffdf5',
  foot: '#ef9c4a',
  footDeep: '#e88d40',
  tailTip: '#a4bcc5',
  wingRoot: '#c8dae0',
  wingMid: '#a9c6d2',
  wingTip: '#375665',
  wingEdge: '#f6f3e8',
  wingUnder: '#f8f4e9',
  wingUnderMid: '#e7e4d8',
  wingUnderTip: '#9db3ba',
};

function buildFlyingBodyGeo() {
  const G = GULL_COL;
  const P = [];
  // body + breast + soft mantle on the back
  P.push(ell(0.155, 0.150, 0.295, G.cream, [0, 0, 0.0], [0, 0, 0], 18, 12));
  P.push(ell(0.132, 0.135, 0.175, G.creamLight, [0, -0.022, 0.12], [0.05, 0, 0], 14, 9));
  P.push(ell(0.148, 0.108, 0.245, G.mantle, [0, 0.062, -0.04], [-0.04, 0, 0], 16, 10));
  // neck + head
  P.push(ell(0.108, 0.114, 0.145, G.cream, [0, 0.062, 0.195], [0, 0, 0], 14, 9));
  P.push(ell(0.107, 0.105, 0.108, G.creamLight, [0, 0.108, 0.305], [0, 0, 0], 16, 11));
  // little forehead cap to give the head a gentle toon shape
  P.push(ell(0.085, 0.048, 0.088, '#f6f4ea', [0, 0.176, 0.295], [0.12, 0, 0], 12, 7));
  // beak (upper + lower + coral spot)
  P.push(coloredPart(new THREE.ConeGeometry(0.046, 0.158, 9), G.beak, [0, 0.088, 0.447], [Math.PI / 2 + 0.13, 0, 0]));
  P.push(coloredPart(new THREE.ConeGeometry(0.031, 0.10, 8), G.beakLow, [0, 0.058, 0.428], [Math.PI / 2 + 0.25, 0, 0]));
  P.push(ell(0.016, 0.012, 0.020, G.spot, [0, 0.056, 0.492], [0, 0, 0], 8, 6));
  // eyes + glints
  for (const s of [1, -1]) {
    P.push(ell(0.023, 0.025, 0.023, G.eye, [s * 0.079, 0.131, 0.372], [0, 0, 0], 10, 8));
    P.push(ell(0.008, 0.008, 0.008, G.shine, [s * 0.086, 0.139, 0.389], [0, 0, 0], 8, 6));
  }
  // tail fan: creamy feathers with soft grey-blue tips
  P.push(ell(0.118, 0.022, 0.185, '#fdf9ef', [0, 0.028, -0.36], [0.07, 0, 0], 12, 8));
  P.push(ell(0.082, 0.018, 0.155, '#f8f4e9', [0.06, 0.024, -0.355], [0.06, 0.28, 0], 10, 7));
  P.push(ell(0.082, 0.018, 0.155, '#f8f4e9', [-0.06, 0.024, -0.355], [0.06, -0.28, 0], 10, 7));
  P.push(ell(0.052, 0.016, 0.066, G.tailTip, [0, 0.052, -0.518], [0.09, 0, 0], 10, 7));
  P.push(ell(0.040, 0.014, 0.055, G.tailTip, [0.08, 0.038, -0.49], [0.09, 0.26, 0], 9, 6));
  P.push(ell(0.040, 0.014, 0.055, G.tailTip, [-0.08, 0.038, -0.49], [0.09, -0.26, 0], 9, 6));
  // tucked orange feet under the tail
  P.push(ell(0.024, 0.026, 0.078, G.foot, [0.044, -0.048, -0.26], [0.16, 0, 0], 8, 6));
  P.push(ell(0.024, 0.026, 0.078, G.foot, [-0.044, -0.048, -0.26], [0.16, 0, 0], 8, 6));
  return mergeParts(P);
}

/**
 * One-piece gull wing in shoulder-local coords.
 * side = +1 → right wing (+X), side = -1 → left wing (−X).
 * x: 0..0.61 out from shoulder (root tucked −0.05 into the body), z: chord,
 * y: thickness + gentle baked tip droop.
 */
function buildWingGeo(side) {
  const N = 12, M = 4;
  const cRoot = C(GULL_COL.wingRoot), cMid = C(GULL_COL.wingMid), cTip = C(GULL_COL.wingTip), cEdge = C(GULL_COL.wingEdge);
  const uRoot = C(GULL_COL.wingUnder), uMid = C(GULL_COL.wingUnderMid), uTip = C(GULL_COL.wingUnderTip);
  const positions = [], colors = [];
  const idx = [];
  const topCount = (N + 1) * (M + 1);
  const tmp = new THREE.Color();

  function makePoint(u, v, top) {
    const zLe = 0.115 - 0.02 * u - 0.19 * u * u;
    const zTe = -0.145 + 0.045 * u - 0.095 * u * u;
    const chord = zLe - zTe;
    const thick = 0.034 * (1 - 0.55 * u);
    const shape = Math.pow(Math.max(0, Math.sin(Math.PI * clamp(v, 0, 1))), 0.62);
    const baseY = 0.035 * Math.sin(Math.PI * Math.min(1, u * 1.06)) - 0.085 * u * u;
    const x = side * ((u * 0.66) - 0.05);
    const z = zLe - chord * v;
    const y = baseY + (top ? 1 : -1) * thick * shape + 0.004 * (1 - v);

    if (top) {
      tmp.copy(cRoot).lerp(cMid, smoothstep(0.05, 0.55, u));
      const tipBlend = smoothstep(0.60, 0.83, u + 0.11 * (1 - v));
      tmp.lerp(cTip, tipBlend);
      const edge = smoothstep(0.78, 0.96, v) * (1 - 0.82 * tipBlend) * 0.7;
      tmp.lerp(cEdge, edge);
    } else {
      tmp.copy(uRoot).lerp(uMid, smoothstep(0.10, 0.70, u));
      const tipBlend = smoothstep(0.66, 0.9, u + 0.08 * (1 - v));
      tmp.lerp(uTip, tipBlend * 0.85);
    }
    positions.push(x, y, z);
    colors.push(tmp.r, tmp.g, tmp.b);
  }

  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) makePoint(i / N, j / M, true);
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) makePoint(i / N, j / M, false);

  const vI = (i, j, top) => (top ? 0 : topCount) + i * (M + 1) + j;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < M; j++) {
      const a = vI(i, j, true), b = vI(i + 1, j, true), c = vI(i + 1, j + 1, true), d = vI(i, j + 1, true);
      const a2 = vI(i, j, false), b2 = vI(i + 1, j, false), c2 = vI(i + 1, j + 1, false), d2 = vI(i, j + 1, false);
      if (side > 0) {
        idx.push(a, b, c, a, c, d);         // top faces +Y
        idx.push(a2, c2, b2, a2, d2, c2);   // bottom faces −Y
      } else {
        idx.push(a, c, b, a, d, c);
        idx.push(a2, b2, c2, a2, c2, d2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function buildPerchedBodyGeo() {
  const G = GULL_COL;
  const P = [];
  // legs + little webbed feet (feet on y = 0)
  for (const s of [1, -1]) {
    P.push(limb([s * 0.058, 0.014, -0.018], [s * 0.062, 0.19, 0.016], 0.015, 0.017, G.foot));
    P.push(ell(0.017, 0.012, 0.052, G.foot, [s * 0.062, 0.015, 0.052], [0, 0, 0], 8, 6));
    P.push(ell(0.013, 0.011, 0.044, G.footDeep, [s * 0.062 + 0.03, 0.014, 0.032], [0, 0.56, 0], 8, 6));
    P.push(ell(0.013, 0.011, 0.042, G.footDeep, [s * 0.062 - 0.028, 0.014, 0.03], [0, -0.56, 0], 8, 6));
    P.push(ell(0.022, 0.013, 0.024, G.foot, [s * 0.06, 0.016, 0.005], [0, 0, 0], 8, 6));
  }
  // tail fan, pointing back & slightly down
  P.push(ell(0.105, 0.024, 0.19, '#fbf7ec', [0, 0.20, -0.35], [0.30, 0, 0], 12, 8));
  P.push(ell(0.072, 0.020, 0.16, '#f6f2e6', [0.066, 0.185, -0.335], [0.27, 0.26, 0.05], 10, 7));
  P.push(ell(0.072, 0.020, 0.16, '#f6f2e6', [-0.066, 0.185, -0.335], [0.27, -0.26, -0.05], 10, 7));
  P.push(ell(0.062, 0.020, 0.075, G.tailTip, [0.055, 0.135, -0.50], [0.30, 0.20, 0], 10, 7));
  P.push(ell(0.062, 0.020, 0.075, G.tailTip, [-0.055, 0.135, -0.50], [0.30, -0.20, 0], 10, 7));
  // body (slightly upright), breast, pale back mantle
  P.push(ell(0.158, 0.168, 0.285, G.cream, [0, 0.30, -0.025], [-0.30, 0, 0], 18, 12));
  P.push(ell(0.132, 0.148, 0.165, G.creamLight, [0, 0.315, 0.085], [-0.34, 0, 0], 14, 9));
  P.push(ell(0.122, 0.112, 0.185, G.mantle, [0, 0.345, -0.105], [-0.32, 0, 0], 14, 8));
  P.push(ell(0.098, 0.105, 0.12, G.cream, [0, 0.40, 0.12], [-0.25, 0, 0], 12, 8));       // neck base
  // folded wings: layered wing slab + pale coverts + dark primaries crossing over the tail + white edge
  for (const s of [1, -1]) {
    P.push(ell(0.052, 0.132, 0.285, '#a9c3cf', [s * 0.126, 0.30, -0.075], [-0.28, 0.10 * s, 0.09 * s], 14, 9));
    P.push(ell(0.036, 0.088, 0.20, '#c5d9df', [s * 0.143, 0.345, -0.025], [-0.34, 0.06 * s, 0.12 * s], 12, 8));
    P.push(ell(0.038, 0.080, 0.095, '#d8e5e6', [s * 0.122, 0.385, 0.065], [-0.42, 0.02 * s, 0.14 * s], 10, 7));
    P.push(ell(0.033, 0.064, 0.145, '#3f5d6b', [s * 0.102, 0.245, -0.255], [-0.26, 0.10 * s, 0.06 * s], 12, 8));
    P.push(ell(0.028, 0.052, 0.11, '#33505e', [s * 0.082, 0.20, -0.35], [-0.22, 0.10 * s, 0.04 * s], 10, 7));
    P.push(ell(0.030, 0.056, 0.135, '#f4f1e5', [s * 0.11, 0.218, -0.185], [-0.30, 0.08 * s, 0.08 * s], 10, 7));
  }
  return mergeParts(P);
}

/** head of a perched gull, pivot at the neck base (origin), forward +Z. */
function buildPerchedHeadGeo() {
  const G = GULL_COL;
  const P = [];
  // neck plug so head turning never opens a gap
  P.push(ell(0.088, 0.09, 0.085, '#fbf6e9', [0, 0.005, 0.012], [0, 0, 0], 12, 8));
  // head + cheek fluff
  P.push(ell(0.105, 0.103, 0.105, G.creamLight, [0, 0.068, 0.078], [0, 0, 0], 16, 11));
  P.push(ell(0.082, 0.066, 0.082, '#fffdf6', [0, 0.036, 0.108], [0.10, 0, 0], 12, 8));
  P.push(ell(0.082, 0.046, 0.085, '#f5f3e9', [0, 0.132, 0.068], [0.16, 0, 0], 12, 7));
  // beak
  P.push(coloredPart(new THREE.ConeGeometry(0.045, 0.155, 9), G.beak, [0, 0.052, 0.213], [Math.PI / 2 + 0.16, 0, 0]));
  P.push(coloredPart(new THREE.ConeGeometry(0.030, 0.095, 8), G.beakLow, [0, 0.026, 0.196], [Math.PI / 2 + 0.28, 0, 0]));
  P.push(ell(0.016, 0.012, 0.020, G.spot, [0, 0.022, 0.262], [0, 0, 0], 8, 6));
  // eyes + glints
  for (const s of [1, -1]) {
    P.push(ell(0.023, 0.025, 0.023, G.eye, [s * 0.077, 0.092, 0.141], [0, 0, 0], 10, 8));
    P.push(ell(0.008, 0.008, 0.008, G.shine, [s * 0.085, 0.100, 0.157], [0, 0, 0], 8, 6));
  }
  return mergeParts(P);
}

const GULL_GEO = {
  body: buildFlyingBodyGeo(),
  wingR: buildWingGeo(1),
  wingL: buildWingGeo(-1),
  perchBody: buildPerchedBodyGeo(),
  perchHead: buildPerchedHeadGeo(),
};

/* ============================================================================
 *  GULL FLIGHT CONFIG  (5 high loops + 1 skimmer; all six circle above the basin)
 *  heights ~6.0–10.1, loop radii 3.2–7.2, centres (-0.6,0.2)..(1.6,1.4).
 *  Everything stays well inside x∈[-8.3, 7.0], z∈[-6.2, 8.5], y∈[0.2, 10.1].
 * ========================================================================== */
const FLIERS = [
  { id: 'gull-0', type: 'orbit', cx: -0.6, cz: 0.2, rx: 7.2, rz: 5.8, cy: 9.0, ay: 0.52, period: 26.0, dir: 1, phase: 0.35, wob: 0.26, wobP: 0.5, yP: 0.4, scale: 1.04,
    flap: { period: 6.6, burst: 1.7, freq: 2.45, off: 0.4, ph: 0.2 } },
  { id: 'gull-1', type: 'orbit', cx: 0.3, cz: 0.4, rx: 5.4, rz: 4.6, cy: 7.8, ay: 0.42, period: 20.0, dir: -1, phase: 2.0, wob: 0.22, wobP: 2.1, yP: 1.25, scale: 0.94,
    flap: { period: 7.4, burst: 1.5, freq: 2.7, off: 2.1, ph: 1.7 } },
  { id: 'gull-2', type: 'orbit', cx: 1.2, cz: 1.2, rx: 4.0, rz: 3.8, cy: 6.8, ay: 0.38, period: 15.5, dir: 1, phase: 4.1, wob: 0.20, wobP: 4.0, yP: 2.6, scale: 1.08,
    flap: { period: 5.6, burst: 1.9, freq: 2.55, off: 4.2, ph: 2.9 } },
  { id: 'gull-3', type: 'orbit', cx: 0.6, cz: 0.2, rx: 3.5, rz: 3.2, cy: 9.7, ay: 0.34, period: 13.5, dir: -1, phase: 1.3, wob: 0.16, wobP: 1.2, yP: 0.8, scale: 0.86,
    flap: { period: 8.0, burst: 1.3, freq: 2.9, off: 1.0, ph: 0.6 } },
  { id: 'gull-4', type: 'orbit', cx: 1.6, cz: 1.4, rx: 4.3, rz: 3.6, cy: 6.35, ay: 0.34, period: 17.5, dir: 1, phase: 5.4, wob: 0.18, wobP: 3.3, yP: 3.5, scale: 1.0,
    flap: { period: 5.1, burst: 1.6, freq: 2.65, off: 3.3, ph: 4.4 } },
  // the skimmer: circles high, then breaks away to glide low over the water at x 4.5–6.4, z 6.6–8.45 (body y≈0.64, wingtips ≈0.2)
  { id: 'gull-skim', type: 'skim', scale: 1.08, phase: 0.0,
    flap: { period: 6.2, burst: 1.5, freq: 2.5, off: 0.7, ph: 1.1 } },
];

/* skimmer closed loop; low pass sits around (5.0..6.4, 0.64..0.9, 7.6..8.45) */
const SKIM_POINTS = [
  [5.2, 7.7, 0.9],
  [5.0, 4.8, 4.7],
  [4.55, 2.2, 6.85],
  [4.95, 0.95, 8.12],
  [5.72, 0.62, 8.42],
  [6.35, 0.80, 7.66],
  [5.95, 1.85, 6.60],
  [4.45, 4.15, 5.00],
  [2.2, 6.4, 5.4],
  [-1.0, 7.6, 4.8],
  [-4.0, 8.0, 2.6],
  [-4.9, 8.05, -0.4],
  [-3.6, 7.9, -2.8],
  [-1.0, 7.7, -3.4],
  [2.4, 7.6, -2.6],
  [4.9, 7.7, -0.6],
];
const SKIM_CURVE = new THREE.CatmullRomCurve3(SKIM_POINTS.map((p) => new THREE.Vector3(p[0], p[1], p[2])), true, 'catmullrom', 0.5);
const SKIM_LENGTH = SKIM_CURVE.getLength();
const SKIM_PERIOD = SKIM_LENGTH / 2.35;

function findSkimLowRange() {
  const N = 900;
  let first = -1, last = -1;
  for (let i = 0; i < N; i++) {
    const u = i / N;
    const p = SKIM_CURVE.getPointAt(u);
    if (p.y < 1.32) { if (first < 0) first = u; last = u; }
  }
  if (first < 0 || last - first > 0.55) return [0.2, 0.34];
  return [first, last];
}
const SKIM_LOW = findSkimLowRange();
const SKIM_RING_COUNT = 7;
const SKIM_RING_LIFE = 2.35;

/* perched gulls: all three LAYOUT.perches are used (bollard b1, bollard b6, boat A roof-rail) */
const PERCHES = [
  { ...LAYOUT.perches[0], scale: 1.12, phase: 0.4, bias: 0.10, tag: 'bollard-b1' },
  { ...LAYOUT.perches[1], scale: 1.05, phase: 2.3, bias: 0.14, tag: 'bollard-b6' },
  { ...LAYOUT.perches[2], scale: 1.07, phase: 4.1, bias: 0.06, tag: 'boatA-roof-rail' },
];

/* ============================================================================
 *  FISH — 3 schools hugging the translucent cut-away glass.
 *  Front window: cut glass z=11.012 → fish centres z 10.07..10.50 (y low enough
 *  that the opaque water-top edge doesn't hide them). Right window: cut glass
 *  x=11.012 → coral school centres x 10.68..10.90, z 2.2..8.3.
 * ========================================================================== */
const FISH_PALETTES = {
  silver: {
    stops: [[-1.0, '#fffbe8'], [-0.55, '#dff4ee'], [-0.08, '#9ed7d7'], [0.42, '#4d9eb3'], [1.0, '#1f6484']],
    dorsal: '#2d738e', pectoral: '#7cc0c7', eye: '#142a34', shine: '#fffef2',
    tailRoot: '#6db6c0', tailTip: '#1d5c79',
  },
  coral: {
    stops: [[-1.0, '#fff6da'], [-0.55, '#ffd9a2'], [-0.08, '#ff9d65'], [0.42, '#f2743e'], [1.0, '#d94a2e']],
    dorsal: '#d9502c', pectoral: '#f7905d', eye: '#2a2024', shine: '#fffdf2',
    tailRoot: '#f68c59', tailTip: '#c74227',
  },
  butter: {
    stops: [[-1.0, '#fffce8'], [-0.55, '#fff1b8'], [-0.08, '#ffe07a'], [0.42, '#f7c84a'], [1.0, '#d9a02e']],
    dorsal: '#e3ac36', pectoral: '#f8db84', eye: '#2a2a2a', shine: '#fffef4',
    tailRoot: '#f6d06c', tailTip: '#c98e23',
  },
};

function gradColor(stops, h) {
  if (h <= stops[0][0]) return C(stops[0][1]);
  for (let i = 1; i < stops.length; i++) {
    if (h <= stops[i][0]) {
      const t = (h - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
      return C(stops[i - 1][1]).lerp(C(stops[i][1]), t);
    }
  }
  return C(stops[stops.length - 1][1]);
}

function makeFishBodyGeo(pal) {
  const P = [];
  // body ellipsoid, gently tapered toward the tail, vertex-coloured top→belly
  const body = new THREE.SphereGeometry(1, 16, 12);
  const pos = body.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i), uy = pos.getY(i), uz = pos.getZ(i);
    const h = uy;
    const k = 1 - 0.34 * Math.pow(Math.max(0, -uz), 1.7) - 0.12 * Math.pow(Math.max(0, uz), 2.4);
    pos.setXYZ(i, ux * k * 0.056, uy * k * 0.092, uz * 0.208);
    const c = gradColor(pal.stops, h);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  body.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  body.computeVertexNormals();
  P.push(cleanGeo(body.index ? body.toNonIndexed() : body));
  // dorsal fin + pectoral fins
  P.push(ell(0.012, 0.060, 0.080, pal.dorsal, [0, 0.100, -0.015], [-0.44, 0, 0], 10, 7));
  P.push(ell(0.009, 0.034, 0.064, pal.pectoral, [0.050, -0.016, 0.052], [-0.10, 0.72, -0.44], 8, 6));
  P.push(ell(0.009, 0.034, 0.064, pal.pectoral, [-0.050, -0.016, 0.052], [-0.10, -0.72, 0.44], 8, 6));
  // eyes + glints
  for (const s of [1, -1]) {
    P.push(ell(0.022, 0.025, 0.022, pal.eye, [s * 0.041, 0.028, 0.112], [0, 0, 0], 10, 8));
    P.push(ell(0.0085, 0.0085, 0.0085, pal.shine, [s * 0.051, 0.036, 0.123], [0, 0, 0], 8, 6));
  }
  return mergeParts(P);
}

/** forked caudal fin as a thin double-sided fan in the YZ plane, root at origin, extends −Z */
function makeFishTailGeo(pal) {
  const pts = [
    [-0.012, 0.030], [-0.060, 0.066], [-0.125, 0.104], [-0.188, 0.128], [-0.236, 0.124],
    [-0.202, 0.078], [-0.152, 0.036], [-0.102, 0.010], [-0.078, 0.000],
    [-0.102, -0.010], [-0.152, -0.036], [-0.202, -0.078], [-0.236, -0.124],
    [-0.188, -0.128], [-0.125, -0.104], [-0.060, -0.066], [-0.012, -0.030],
  ];
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cRoot = C(pal.tailRoot), cTip = C(pal.tailTip), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const sx = pos.getX(i), sy = pos.getY(i);
    pos.setXYZ(i, 0, sy, sx);                       // XY shape → YZ fin (thin in x)
    const t = smoothstep(0.04, 0.225, -sx);
    c.copy(cRoot).lerp(cTip, t);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

const FISH_GEO = {
  silver: { body: makeFishBodyGeo(FISH_PALETTES.silver), tail: makeFishTailGeo(FISH_PALETTES.silver) },
  coral: { body: makeFishBodyGeo(FISH_PALETTES.coral), tail: makeFishTailGeo(FISH_PALETTES.coral) },
  butter: { body: makeFishBodyGeo(FISH_PALETTES.butter), tail: makeFishTailGeo(FISH_PALETTES.butter) },
};

/* school paths (x,z); y is added analytically. Ordered loops, arc-length uniform. */
const SCHOOL_DEFS = [
  {
    // silver-teal sardines — front window, gliding just behind the cut glass
    id: 'sardines', variant: 'silver', accentVariant: 'coral', accentIdx: [2, 6], count: 9,
    pts: [[4.25, 10.34], [4.42, 10.47], [4.75, 10.54], [5.18, 10.55], [5.62, 10.52], [6.05, 10.52], [6.44, 10.48], [6.7, 10.36], [6.72, 10.24], [6.53, 10.16], [6.14, 10.16], [5.7, 10.2], [5.2, 10.23], [4.72, 10.24], [4.4, 10.26]],
    cy: -1.68, ay: 0.10, yPhase: -0.2, speed: 0.62, size: 1.46, spreadLat: 0.055, spreadY: 0.085, spreadAlong: 0.11, seed: 7101,
  },
  {
    // coral / orange fish — right cut-away window, weaving along the glass beside kelp
    id: 'coral', variant: 'coral', accentVariant: 'butter', accentIdx: [3], count: 7,
    pts: [[10.02, 2.65], [10.26, 3.15], [10.4, 3.9], [10.43, 4.9], [10.38, 5.9], [10.24, 6.8], [10.02, 7.5], [9.76, 7.86], [9.58, 7.76], [9.64, 7.16], [9.76, 6.2], [9.82, 5.2], [9.84, 4.2], [9.87, 3.3], [9.93, 2.8]],
    cy: -1.62, ay: 0.10, yPhase: -0.2, speed: 0.64, size: 1.52, spreadLat: 0.04, spreadY: 0.075, spreadAlong: 0.07, seed: 7202,
  },
  {
    // butter-yellow fish — front window, right side near the tetrapod pile
    id: 'butter', variant: 'butter', accentVariant: 'coral', accentIdx: [2, 6], count: 8,
    pts: [[7.38, 10.28], [7.54, 10.43], [7.84, 10.5], [8.14, 10.5], [8.4, 10.45], [8.56, 10.34], [8.56, 10.24], [8.4, 10.17], [8.12, 10.15], [7.8, 10.16], [7.52, 10.2], [7.38, 10.24]],
    cy: -1.48, ay: 0.07, yPhase: -0.2, speed: 0.58, size: 1.44, spreadLat: 0.036, spreadY: 0.06, spreadAlong: 0.065, seed: 7303,
  },
  {
    // little coral school — front-left cutaway, around the old anchor & kelp
    id: 'coralFront', variant: 'coral', accentVariant: 'butter', accentIdx: [1, 5], count: 7,
    pts: [[2.86, 10.46], [3.02, 10.6], [3.3, 10.68], [3.62, 10.66], [3.9, 10.57], [4.04, 10.45], [3.94, 10.35], [3.66, 10.31], [3.34, 10.35], [3.04, 10.42]],
    cy: -1.84, ay: 0.08, yPhase: -0.2, speed: 0.52, size: 1.38, spreadLat: 0.04, spreadY: 0.065, spreadAlong: 0.07, seed: 7404,
  },
];
const SCHOOLS = [];
const FISH_BY_VARIANT = { silver: [], coral: [], butter: [] };
(function buildSchools() {
  for (const def of SCHOOL_DEFS) {
    const curve = new THREE.CatmullRomCurve3(def.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'catmullrom', 0.5);
    const length = curve.getLength();
    const period = length / def.speed;
    const school = { id: def.id, def, curve, length, period, fish: [] };
    const rng = mulberry32(def.seed);
    for (let i = 0; i < def.count; i++) {
      const isAccent = def.accentIdx.includes(i);
      const variant = isAccent ? def.accentVariant : def.variant;
      const f = {
        school, index: i, variant, accent: isAccent,
        u0: (i + 0.3 * (rng() - 0.5)) / def.count,
        spd: 0.94 + rng() * 0.12,
        offLat: (rng() * 2 - 1) * def.spreadLat,
        offY: (rng() * 2 - 1) * def.spreadY,
        offAlong: (rng() * 2 - 1) * def.spreadAlong,
        size: def.size * (0.92 + rng() * 0.14) * (isAccent ? 0.95 : 1),
        wigFreq: 9.0 + rng() * 3.4,
        wigPhase: rng() * TAU,
        tint: 0.92 + rng() * 0.13,
      };
      f.slot = FISH_BY_VARIANT[variant].length;
      FISH_BY_VARIANT[variant].push(f);
      school.fish.push(f);
    }
    SCHOOLS.push(school);
  }
})();
const FISH_ALL = [...FISH_BY_VARIANT.silver, ...FISH_BY_VARIANT.coral, ...FISH_BY_VARIANT.butter];

/* ----------------------------------------------------------------------------
 *  BUBBLES — two seabed vent columns rising near the front cut-away glass.
 * -------------------------------------------------------------------------- */
const VENT_DEFS = [
  { x: 7.40, z: 9.58, driftZ: 0.46, y0: -2.76, y1: -0.82, count: 19, seed: 51 },
  { x: 5.40, z: 9.52, driftZ: 0.52, y0: -2.76, y1: -0.84, count: 17, seed: 52 },
];
const BUBBLES = (() => {
  const list = [];
  for (const v of VENT_DEFS) {
    const rng = mulberry32(v.seed);
    for (let i = 0; i < v.count; i++) {
      list.push({
        vent: v,
        offset: (i + rng() * 0.7) / v.count,
        speed: 0.15 + rng() * 0.10,
        radius: 0.028 + rng() * 0.040,
        wobAmp: 0.035 + rng() * 0.05,
        wobFreq: 1.2 + rng() * 1.2,
        wobPhase: rng() * TAU,
        wobPhase2: rng() * TAU,
        drift: 0.6 + rng() * 0.8,
        tint: rng(),
      });
    }
  }
  return list;
})();

/* ============================================================================
 *  runtime helpers (module-level temporaries, no per-frame allocation)
 * ========================================================================== */
const _v0 = new THREE.Vector3(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q0 = new THREE.Quaternion(), _e0 = new THREE.Euler();
const _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const _s0 = new THREE.Vector3();

function orbitPoint(cfg, t, out) {
  const th = cfg.phase + cfg.dir * TAU * t / cfg.period;
  const x = cfg.cx + cfg.rx * Math.cos(th) + cfg.wob * Math.sin(2 * th + cfg.wobP);
  const z = cfg.cz + cfg.rz * Math.sin(th) + cfg.wob * 0.7 * Math.cos(2 * th + cfg.wobP);
  const y = cfg.cy + cfg.ay * Math.sin(2 * th + cfg.yP) + 0.10 * Math.sin(3 * th + cfg.yP * 1.7);
  return out.set(x, y, z);
}
function flightPos(cfg, t, out) {
  if (cfg.type === 'skim') {
    const u = mod(t / SKIM_PERIOD, 1);
    return SKIM_CURVE.getPointAt(u, out);
  }
  return orbitPoint(cfg, t, out);
}

/** fills fs: pos, yaw, pitch, roll, low, env, flap, sweep for a flier at time t */
function computeFlight(cfg, t, gust, fs) {
  const h = 0.04;
  flightPos(cfg, t - h, _v0);
  flightPos(cfg, t, _v1);
  flightPos(cfg, t + h, _v2);
  _v3.copy(_v2).sub(_v0).multiplyScalar(1 / (2 * h));
  const vx = _v3.x, vy = _v3.y, vz = _v3.z;
  const hs = Math.hypot(vx, vz);
  fs.pos.copy(_v1);
  fs.yaw = Math.atan2(vx, vz);
  fs.pitch = clamp(-Math.atan2(vy, Math.max(hs, 0.35)) * 0.8, -0.44, 0.40) + 0.022 * Math.sin(t * 1.07 + cfg.phase);
  // lateral acceleration → stylised bank into the turn
  const ax = (_v2.x - 2 * _v1.x + _v0.x) / (h * h);
  const az = (_v2.z - 2 * _v1.z + _v0.z) / (h * h);
  const aLat = -ax * Math.cos(fs.yaw) + az * Math.sin(fs.yaw);
  fs.roll = clamp(Math.atan2(aLat * 4.7, 9.8) + 0.055 * Math.sin(t * 0.62 + cfg.phase * 1.7), -0.68, 0.68);
  fs.low = cfg.type === 'skim' ? 1 - smoothstep(1.15, 2.8, _v1.y) : 0;
  // wing-flap bursts with long glides
  const f = cfg.flap;
  const cyc = mod(t + f.off, f.period);
  let env = smoothstep(0, 0.24, cyc) * (1 - smoothstep(f.burst - 0.42, f.burst, cyc));
  env *= 1 - 0.96 * fs.low;
  fs.env = env;
  const w = TAU * f.freq;
  const glide = 0.13 + 0.05 * Math.sin(t * 0.72 + f.ph * 1.9) + 0.035 * (gust - 0.95);
  const base = lerp(glide, -0.66 - 0.04 * Math.max(0, gust - 1), fs.low);
  const amp = (0.46 + 0.09 * gust) * (1 - 0.5 * fs.low);
  fs.flap = base + env * (0.02 + amp * Math.sin(w * t + f.ph));
  fs.sweep = 0.11 + env * 0.07 * Math.sin(w * t + f.ph + 0.9);
  return fs;
}

function composePose(out, pos, yaw, pitch, roll, scale) {
  _e0.set(pitch, yaw, roll, 'YXZ');
  _q0.setFromEuler(_e0);
  _s0.set(scale, scale, scale);
  out.compose(pos, _q0, _s0);
  return out;
}

/* ---- fish kinematics ---- */
const _fp = new THREE.Vector3(), _fA = new THREE.Vector3(), _fB = new THREE.Vector3(), _fC = new THREE.Vector3(), _fD = new THREE.Vector3();

/** fills outBody / outTail instance matrices for fish f at time t. Returns world centre via outCenter. */
function poseFish(f, t, outBody, outTail, outCenter) {
  const sc = f.school;
  const du = 0.012;
  const u = mod(f.u0 + t * f.spd / sc.period, 1);
  const wu = (v) => ((v % 1) + 1) % 1;
  sc.curve.getPointAt(u, _fp);
  sc.curve.getPointAt(wu(u + du), _fA);
  sc.curve.getPointAt(wu(u - du), _fB);
  sc.curve.getPointAt(wu(u + 2 * du), _fC);
  sc.curve.getPointAt(wu(u - 2 * du), _fD);
  let tx = _fA.x - _fB.x, tz = _fA.z - _fB.z;
  const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
  const nx = -tz, nz = tx;
  const px = _fp.x + nx * f.offLat + tx * f.offAlong;
  const pz = _fp.z + nz * f.offLat + tz * f.offAlong;
  const wave = TAU * (2 * u + sc.def.yPhase);
  const py = sc.def.cy + sc.def.ay * Math.sin(wave) + f.offY;
  const wig = f.wigFreq * t + f.wigPhase;
  const yaw = Math.atan2(tx, tz) + 0.06 * Math.sin(wig + 0.85);
  const dydu = sc.def.ay * TAU * 2 * Math.cos(wave);
  const pitch = clamp(-Math.atan2(dydu / sc.length, 1) * 0.55, -0.3, 0.3);
  // bank from turning rate
  const yawP = Math.atan2(_fC.x - _fA.x, _fC.z - _fA.z);
  const yawM = Math.atan2(_fB.x - _fD.x, _fB.z - _fD.z);
  const psiDot = wrapAngle(yawP - yawM) / (3 * du * sc.period);
  const speed = sc.length / sc.period;
  const roll = clamp(-speed * psiDot * 0.36, -0.5, 0.5) + 0.055 * Math.sin(wig + 0.3);
  _e0.set(pitch, yaw, roll, 'YXZ');
  _q0.setFromEuler(_e0);
  _v0.set(px, py, pz);
  _s0.set(f.size, f.size, f.size);
  outBody.compose(_v0, _q0, _s0);
  if (outCenter) outCenter.set(px, py, pz);
  if (outTail) {
    const tailYaw = 0.46 * Math.sin(wig) + 0.08 * Math.sin(wig * 0.5 + 1.1) + 0.06;
    _e0.set(0, tailYaw, 0, 'YXZ');
    _q0.setFromEuler(_e0);
    _v1.set(0, 0, -0.185);
    _m1.makeRotationFromQuaternion(_q0);
    _m1.setPosition(_v1);
    outTail.copy(outBody).multiply(_m1);
  }
}

/* ---- tiny ripple / plip textures ---- */
function drawRipple(ctx, w, h, doubleRing) {
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  const stops = doubleRing
    ? [
        [0.00, 0.0], [0.26, 0.0], [0.33, 0.10], [0.40, 0.42], [0.45, 0.52], [0.51, 0.16], [0.57, 0.0],
        [0.68, 0.0], [0.74, 0.24], [0.80, 0.72], [0.845, 0.98], [0.88, 0.80], [0.925, 0.38], [0.97, 0.10], [1.0, 0.0],
      ]
    : [
        [0.00, 0.0], [0.48, 0.0], [0.60, 0.08], [0.70, 0.38], [0.78, 0.86], [0.83, 1.0], [0.875, 0.72], [0.93, 0.30], [0.98, 0.06], [1.0, 0.0],
      ];
  for (const [p, a] of stops) g.addColorStop(p, 'rgba(255,255,255,' + a + ')');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function buildDropGeo() {
  const prof = [
    [0.0001, -0.085], [0.020, -0.080], [0.036, -0.062], [0.044, -0.034], [0.042, -0.006],
    [0.032, 0.022], [0.018, 0.050], [0.007, 0.078], [0.0001, 0.092],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(prof, 9);
  const pos = g.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cA = C('#ffe2a0'), cB = C('#fff8e8'), cC = C('#ffffff'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = clamp((pos.getY(i) + 0.085) / 0.177, 0, 1);
    if (t < 0.45) c.copy(cA).lerp(cB, t / 0.45); else c.copy(cB).lerp(cC, (t - 0.45) / 0.55);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeBoundingSphere();
  return g;
}

/* computed emitter timelines (release → impact) */
const EMITTER_TIMELINE = DRIP_EMITTERS.map((em) => {
  const surfaceY = em.surface === 'water' ? WATER_Y : DECK_Y;
  const endY = surfaceY + 0.085;
  const dist = Math.max(0.12, em.pos[1] - endY);
  const tFall = Math.sqrt(2 * dist / GRAVITY);
  const impactAt = em.pre + tFall;
  const cycleEnd = impactAt + em.ringLife;
  return { ...em, surfaceY, endY, tFall, impactAt, cycleEnd, ringY: surfaceY === WATER_Y ? RING_WATER_Y : RING_DECK_Y };
});

/* ============================================================================
 *  createLife
 * ========================================================================== */
export function createLife(ctx = {}) {
  const group = new THREE.Group();
  group.name = 'life';

  const fxGroup = new THREE.Group();
  fxGroup.name = 'life-fx';
  group.add(fxGroup);

  /* ---------------- materials ---------------- */
  const gullMat = toonVertexMaterial();
  const fishMat = toonVertexMaterial({ side: THREE.DoubleSide, emissive: new THREE.Color('#2b4b50'), emissiveIntensity: 0.38 });

  /* ---------------- gulls: instanced meshes ---------------- */
  const FLIER_COUNT = FLIERS.length;
  const PERCH_COUNT = PERCHES.length;
  function inst(geo, mat, count, name, castShadow, receiveShadow) {
    const m = new THREE.InstancedMesh(geo, mat, count);
    m.name = name;
    m.frustumCulled = false;
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) m.setMatrixAt(i, _m0.identity());
    group.add(m);
    return m;
  }
  const gullBodies = inst(GULL_GEO.body, gullMat, FLIER_COUNT, 'life-gull-bodies', true, true);
  const gullWingL = inst(GULL_GEO.wingL, gullMat, FLIER_COUNT, 'life-gull-wings-l', true, false);
  const gullWingR = inst(GULL_GEO.wingR, gullMat, FLIER_COUNT, 'life-gull-wings-r', true, false);
  const perchedBodies = inst(GULL_GEO.perchBody, gullMat, PERCH_COUNT, 'life-gull-perched-bodies', true, true);
  const perchedHeads = inst(GULL_GEO.perchHead, gullMat, PERCH_COUNT, 'life-gull-perched-heads', true, false);

  // subtle per-bird tint (creamy / cool variation), applied to body + both wings
  {
    const tints = [[1.0, 0.995, 0.98], [0.985, 0.992, 1.0], [1.0, 0.985, 0.965], [0.975, 0.985, 1.0], [1.0, 1.0, 0.99], [1.02, 1.0, 0.97]];
    const tc = new THREE.Color();
    for (let i = 0; i < FLIER_COUNT; i++) {
      const tt = tints[i % tints.length];
      tc.setRGB(tt[0], tt[1], tt[2]);
      gullBodies.setColorAt(i, tc);
      gullWingL.setColorAt(i, tc);
      gullWingR.setColorAt(i, tc);
    }
    gullBodies.instanceColor.needsUpdate = true;
    gullWingL.instanceColor.needsUpdate = true;
    gullWingR.instanceColor.needsUpdate = true;
    const pt = [[1.0, 0.99, 0.975], [0.985, 0.995, 1.0], [1.0, 0.985, 0.97]];
    for (let i = 0; i < PERCH_COUNT; i++) {
      tc.setRGB(pt[i][0], pt[i][1], pt[i][2]);
      perchedBodies.setColorAt(i, tc);
      perchedHeads.setColorAt(i, tc);
    }
    perchedBodies.instanceColor.needsUpdate = true;
    perchedHeads.instanceColor.needsUpdate = true;
  }

  /* ---------------- fish: instanced meshes per colour variant ---------------- */
  const variantOrder = ['silver', 'coral', 'butter'];
  const fishMeshes = {};
  {
    const tc = new THREE.Color();
    for (const v of variantOrder) {
      const list = FISH_BY_VARIANT[v];
      const count = list.length;
      const bodyMesh = new THREE.InstancedMesh(FISH_GEO[v].body, fishMat, count);
      const tailMesh = new THREE.InstancedMesh(FISH_GEO[v].tail, fishMat, count);
      bodyMesh.name = 'life-fish-' + v + '-body';
      tailMesh.name = 'life-fish-' + v + '-tail';
      for (const m of [bodyMesh, tailMesh]) {
        m.frustumCulled = false;
        m.castShadow = false;
        m.receiveShadow = false;
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        group.add(m);
      }
      for (let i = 0; i < count; i++) {
        const f = list[i];
        const tint = f.tint;
        // slight warm / cool shift per fish around neutral brightness
        if (v === 'silver') tc.setRGB(tint * 0.985, tint, tint * 1.015);
        else if (v === 'coral') tc.setRGB(tint * 1.01, tint * 0.985, tint * 0.95);
        else tc.setRGB(tint * 1.0, tint * 0.99, tint * 0.94);
        bodyMesh.setColorAt(i, tc);
        tailMesh.setColorAt(i, tc);
      }
      bodyMesh.instanceColor.needsUpdate = true;
      tailMesh.instanceColor.needsUpdate = true;
      fishMeshes[v] = { body: bodyMesh, tail: tailMesh };
    }
  }

  /* ---------------- bubbles: one instanced mesh ---------------- */
  const bubbleMat = new THREE.MeshBasicMaterial({
    color: '#ffffff', transparent: true, opacity: 0.62, depthWrite: false,
    toneMapped: false, blending: THREE.NormalBlending,
  });
  const bubbleMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 7), bubbleMat, BUBBLES.length);
  bubbleMesh.name = 'life-bubbles';
  bubbleMesh.frustumCulled = false;
  bubbleMesh.castShadow = false;
  bubbleMesh.receiveShadow = false;
  bubbleMesh.renderOrder = 11;
  bubbleMesh.userData.noOutline = true;
  bubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  {
    const tc = new THREE.Color();
    for (let i = 0; i < BUBBLES.length; i++) {
      const b = BUBBLES[i];
      // pale aqua → warm-white bubble tints
      tc.setRGB(lerp(0.86, 1.0, b.tint), lerp(0.98, 0.99, b.tint), lerp(1.0, 0.88, b.tint));
      bubbleMesh.setColorAt(i, tc);
    }
    bubbleMesh.instanceColor.needsUpdate = true;
  }
  fxGroup.add(bubbleMesh);

  /* ---------------- transparent FX: ripple / drop textures ---------------- */
  const rippleTex = makeCanvasTexture(128, 128, (c, w, h) => drawRipple(c, w, h, true), { wrap: false, anisotropy: 4 });
  const plipTex = makeCanvasTexture(128, 128, (c, w, h) => drawRipple(c, w, h, false), { wrap: false, anisotropy: 4 });
  const ringGeo = new THREE.PlaneGeometry(1, 1);
  ringGeo.rotateX(-Math.PI / 2);

  function makeRingMesh(tex, color, name) {
    const mat = new THREE.MeshBasicMaterial({
      map: tex, color: new THREE.Color(color), transparent: true, opacity: 0,
      depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    const m = new THREE.Mesh(ringGeo, mat);
    m.name = name;
    m.visible = false;
    m.renderOrder = 12;
    m.frustumCulled = false;
    m.userData.noOutline = true;
    m.userData.noReflection = true;
    fxGroup.add(m);
    return m;
  }

  /* ---------------- skimmer wake ripples (deterministic schedule) ---------------- */
  const skimmerRings = [];
  {
    const [u0, u1] = SKIM_LOW;
    for (let j = 0; j < SKIM_RING_COUNT; j++) {
      const u = lerp(u0, u1, j / (SKIM_RING_COUNT - 1));
      const p = SKIM_CURVE.getPointAt(u);
      const tan = SKIM_CURVE.getTangentAt(u);
      const mesh = makeRingMesh(rippleTex, '#eafff9', 'life-skim-ripple-' + j);
      skimmerRings.push({
        mesh,
        spawnT: u * SKIM_PERIOD,
        x: p.x, z: p.z,
        yaw: Math.atan2(tan.x, tan.z),
        life: SKIM_RING_LIFE,
        seed: j * 1.37,
      });
    }
  }

  /* ---------------- drip emitters: droplet + splash ring ---------------- */
  const dropMat = new THREE.MeshBasicMaterial({
    color: '#ffffff', vertexColors: true, transparent: true, opacity: 0.96,
    depthWrite: false, toneMapped: false,
  });
  const dropGeo = buildDropGeo();
  const emitters = EMITTER_TIMELINE.map((em, i) => {
    const drop = new THREE.Mesh(dropGeo, dropMat);
    drop.name = 'life-drop-' + em.id;
    drop.visible = false;
    drop.renderOrder = 13;
    drop.frustumCulled = false;
    drop.userData.noOutline = true;
    drop.userData.noReflection = true;
    fxGroup.add(drop);
    const ring = makeRingMesh(em.surface === 'water' ? rippleTex : plipTex, em.surface === 'water' ? '#f2fffb' : '#fff6de', 'life-splash-' + em.id);
    ring.position.set(em.pos[0], em.ringY, em.pos[2]);
    return { ...em, index: i, drop, ring };
  });

  /* ============================================================================
   *  update
   * ========================================================================== */
  const fs = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, low: 0, env: 0, flap: 0, sweep: 0 };
  const fishBodyM = new THREE.Matrix4(), fishTailM = new THREE.Matrix4();
  const _bc = new THREE.Vector3();

  function update(t, dt, env) {
    const e = env || {};
    const gust = clamp(e.gust === undefined ? 0.95 : e.gust, 0.45, 1.6);
    const rain = clamp(e.rain === undefined ? 0.75 : e.rain, 0, 1);
    const sun = clamp(e.sun === undefined ? 1.0 : e.sun, 0.6, 1.35);

    /* ---------- gulls: fliers ---------- */
    for (let i = 0; i < FLIER_COUNT; i++) {
      const cfg = FLIERS[i];
      computeFlight(cfg, t, gust, fs);
      composePose(_m0, fs.pos, fs.yaw, fs.pitch, fs.roll, cfg.scale);
      gullBodies.setMatrixAt(i, _m0);
      // right wing (+X, +flap) and left wing (−X, −flap)
      _e0.set(0, fs.sweep, fs.flap, 'YXZ'); _q0.setFromEuler(_e0);
      _v0.set(0.10, 0.058, 0.065);
      _m1.compose(_v0, _q0, ONE);
      _m2.copy(_m0).multiply(_m1);
      gullWingR.setMatrixAt(i, _m2);
      _e0.set(0, -fs.sweep, -fs.flap, 'YXZ'); _q0.setFromEuler(_e0);
      _v0.set(-0.10, 0.058, 0.065);
      _m1.compose(_v0, _q0, ONE);
      _m2.copy(_m0).multiply(_m1);
      gullWingL.setMatrixAt(i, _m2);
    }
    gullBodies.instanceMatrix.needsUpdate = true;
    gullWingL.instanceMatrix.needsUpdate = true;
    gullWingR.instanceMatrix.needsUpdate = true;

    /* ---------- gulls: perched (subtle body + head turns) ---------- */
    for (let i = 0; i < PERCH_COUNT; i++) {
      const pc = PERCHES[i];
      const ph = pc.phase;
      const turn = 0.07 * Math.sin(t * 0.36 + ph) + 0.032 * Math.sin(t * 0.83 + ph * 2.0);
      _e0.set(0, pc.ry + turn, 0.0, 'YXZ'); _q0.setFromEuler(_e0);
      _s0.set(pc.scale, pc.scale, pc.scale);
      _v0.set(pc.x, pc.y, pc.z);
      _m0.compose(_v0, _q0, _s0);
      perchedBodies.setMatrixAt(i, _m0);
      // head: look around, tiny nod; slightly biased toward the camera side
      const hy = 0.52 * Math.sin(t * 0.43 + ph * 1.3) + 0.24 * Math.sin(t * 0.97 + ph * 2.1) + pc.bias;
      const hp = -0.05 + 0.075 * Math.sin(t * 0.66 + ph * 1.7) + 0.03 * Math.sin(t * 1.9 + ph);
      _e0.set(hp, hy, 0.0, 'YXZ'); _q0.setFromEuler(_e0);
      _v1.set(0, 0.43, 0.165);
      _m1.compose(_v1, _q0, ONE);
      _m2.copy(_m0).multiply(_m1);
      perchedHeads.setMatrixAt(i, _m2);
    }
    perchedBodies.instanceMatrix.needsUpdate = true;
    perchedHeads.instanceMatrix.needsUpdate = true;

    /* ---------- fish ---------- */
    for (let i = 0; i < FISH_ALL.length; i++) {
      const f = FISH_ALL[i];
      poseFish(f, t, fishBodyM, fishTailM, null);
      const v = fishMeshes[f.variant];
      v.body.setMatrixAt(f.slot, fishBodyM);
      v.tail.setMatrixAt(f.slot, fishTailM);
    }
    for (const v of variantOrder) {
      fishMeshes[v].body.instanceMatrix.needsUpdate = true;
      fishMeshes[v].tail.instanceMatrix.needsUpdate = true;
    }

    /* ---------- bubbles (rising & spiralling from the two seabed vents) ---------- */
    for (let i = 0; i < BUBBLES.length; i++) {
      const b = BUBBLES[i];
      const v = b.vent;
      const ph = mod(t * b.speed + b.offset, 1);
      const y = lerp(v.y0, v.y1, ph);
      // gentle fade-in at the vent, pop out near the surface
      const grow = smoothstep(0.0, 0.07, ph) * (1 - smoothstep(0.9, 1.0, ph));
      const wob = 0.32 + ph * 0.9;
      const bx = v.x + Math.sin(ph * TAU * b.wobFreq + b.wobPhase) * b.wobAmp * wob + 0.02 * Math.sin(t * 1.3 + b.wobPhase2);
      const bz = v.z + v.driftZ * b.drift * smoothstep(0.02, 1.0, ph) + Math.cos(ph * TAU * b.wobFreq * 0.8 + b.wobPhase2) * b.wobAmp * 0.7 * wob;
      const r = b.radius * (0.58 + 0.55 * ph) * grow;
      _e0.set(0.18 * Math.sin(t * 1.1 + b.wobPhase), 0, 0.18 * Math.cos(t * 0.9 + b.wobPhase2), 'YXZ');
      _q0.setFromEuler(_e0);
      _v0.set(bx, y, bz);
      _s0.set(r, r * 0.92, r);
      _m0.compose(_v0, _q0, _s0);
      bubbleMesh.setMatrixAt(i, _m0);
    }
    bubbleMesh.instanceMatrix.needsUpdate = true;
    bubbleMat.opacity = 0.46 + 0.18 * rain + 0.06 * (sun - 1);

    /* ---------- skimmer wake ripples ---------- */
    for (let j = 0; j < skimmerRings.length; j++) {
      const R = skimmerRings[j];
      const age = mod(t - R.spawnT, SKIM_PERIOD);
      const m = R.mesh;
      if (age >= R.life) { m.visible = false; continue; }
      const k = age / R.life;
      const grow = 1 - Math.pow(1 - k, 2.2);
      const dia = lerp(0.46, 2.65, grow);
      const fadeIn = smoothstep(0, 0.10, age);
      const fadeOut = Math.pow(1 - k, 1.45);
      const op = (0.60 + 0.10 * sun) * fadeIn * fadeOut * (0.85 + 0.18 * Math.min(1.4, gust));
      m.visible = true;
      m.position.set(R.x, RING_WATER_Y + 0.002 + j * 0.0007, R.z);
      m.rotation.y = R.yaw;
      m.scale.set(dia * 0.78, 1, dia * 1.28);
      m.material.opacity = clamp(op, 0, 0.9);
    }

    /* ---------- drips: bead → fall → plip + expanding ring ---------- */
    const drySkip = rain < 0.34;
    dropMat.opacity = clamp(0.82 + 0.14 * sun, 0.8, 1.0);
    for (let i = 0; i < emitters.length; i++) {
      const em = emitters[i];
      const cyc = Math.floor((t + em.offset) / em.period);
      const p = mod(t + em.offset, em.period);
      const skipped = drySkip && (mod(cyc, 2) === 1);
      const drop = em.drop, ring = em.ring;
      let dropVis = false;
      let ringVis = false;
      if (!skipped) {
        const size = em.size * (0.9 + 0.18 * rain);
        if (p < em.pre) {
          // bead swells on the rim
          const k = p / em.pre;
          const sc = 0.52 + 0.42 * k;
          const wob = 1 + 0.05 * Math.sin(t * 7.3 + i * 1.7) * (1 - k);
          const sy = lerp(0.62, 0.84, k);
          drop.position.set(em.pos[0] + 0.006 * Math.sin(t * 2.1 + i), em.pos[1] - 0.092 * sy * size, em.pos[2]);
          drop.scale.set(sc * size * wob, sy * size, sc * size * wob);
          drop.rotation.set(0, 0, 0);
          dropVis = true;
        } else if (p < em.impactAt) {
          // falling with gravity; stretches as it speeds up
          const tau = p - em.pre;
          const fallDist = 0.5 * GRAVITY * tau * tau;
          const k = tau / em.tFall;
          const sy = lerp(1.15, 2.05, k);
          const sxz = lerp(0.82, 0.64, k) * size;
          const sway = 0.012 * Math.sin(tau * 5.0 + i * 2.1) * k;
          drop.position.set(em.pos[0] + sway, em.pos[1] - fallDist - 0.03 * k, em.pos[2] + sway * 0.4);
          drop.scale.set(sxz, sy * size, sxz);
          drop.rotation.set(0, 0.4 * Math.sin(tau * 3.0 + i), 0);
          dropVis = true;
        } else {
          // tiny plip bounce, then the ring takes over
          const age = p - em.impactAt;
          if (age < 0.20) {
            const bk = age / 0.20;
            const lift = Math.sin(Math.PI * bk) * 0.055;
            const sc = 0.62 * (1 - 0.6 * bk) * size;
            drop.position.set(em.pos[0], em.surfaceY + 0.045 + lift, em.pos[2]);
            drop.scale.set(sc * 1.35, sc * 0.9, sc * 1.35);
            drop.rotation.set(0, 0, 0);
            dropVis = true;
          }
          if (age < em.ringLife) {
            const k = age / em.ringLife;
            const grow = 1 - Math.pow(1 - k, 2.0);
            const dia = lerp(0.16, em.surface === 'water' ? 0.94 : 0.60, grow) * (0.9 + 0.2 * size);
            const fadeIn = smoothstep(0, 0.09, age);
            const fadeOut = Math.pow(1 - k, 1.5);
            const op = (em.surface === 'water' ? 0.82 : 0.74) * fadeIn * fadeOut * (0.78 + 0.26 * rain + 0.08 * (sun - 1));
            ring.visible = true;
            ring.position.set(em.pos[0], em.ringY + 0.001 + i * 0.0005, em.pos[2]);
            ring.rotation.y = i * 0.7;
            ring.scale.set(dia, 1, dia);
            ring.material.opacity = clamp(op, 0, 0.9);
            ringVis = true;
          }
        }
      }
      drop.visible = dropVis;
      if (!ringVis) ring.visible = false;
    }
  }

  /* ============================================================================
   *  sample(t) — deterministic debug snapshot for bounds / visibility / shots
   * ========================================================================== */
  function sample(t) {
    update(t, 0.016, { gust: 0.95, rain: 0.75, sun: 1.0 });
    const out = {
      t,
      gulls: [],
      perches: [],
      fish: { count: 0, minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity, schools: {} },
      bubbles: { count: BUBBLES.length },
      skim: { lowRange: SKIM_LOW.slice(), period: SKIM_PERIOD, rings: [] },
      dripActive: [],
    };
    // gulls (recompute flight pose so we can report wingtips)
    for (let i = 0; i < FLIER_COUNT; i++) {
      const cfg = FLIERS[i];
      computeFlight(cfg, t, 0.95, fs);
      composePose(_m0, fs.pos, fs.yaw, fs.pitch, fs.roll, cfg.scale);
      const tips = [];
      for (const side of [1, -1]) {
        _e0.set(0, side * fs.sweep, side * fs.flap, 'YXZ'); _q0.setFromEuler(_e0);
        _v0.set(side * 0.10, 0.058, 0.065);
        _m1.compose(_v0, _q0, ONE);
        _m2.copy(_m0).multiply(_m1);
        _v1.set(side * 0.61, -0.092, -0.14).applyMatrix4(_m2);
        tips.push(+_v1.y.toFixed(3));
      }
      out.gulls.push({
        id: cfg.id, x: +fs.pos.x.toFixed(2), y: +fs.pos.y.toFixed(2), z: +fs.pos.z.toFixed(2),
        low: +fs.low.toFixed(2), env: +fs.env.toFixed(2), tipY: Math.min(...tips), tips,
      });
    }
    for (let i = 0; i < PERCH_COUNT; i++) {
      const pc = PERCHES[i];
      out.perches.push({ tag: pc.tag, x: pc.x, y: pc.y, z: pc.z, ry: pc.ry, scale: pc.scale, topY: +(pc.y + 0.62 * pc.scale).toFixed(2) });
    }
    // fish centres from instanced matrices
    const fm = new THREE.Matrix4();
    for (const v of variantOrder) {
      const mesh = fishMeshes[v].body;
      for (let i = 0; i < FISH_BY_VARIANT[v].length; i++) {
        mesh.getMatrixAt(i, fm);
        const x = fm.elements[12], y = fm.elements[13], z = fm.elements[14];
        const f = FISH_BY_VARIANT[v][i];
        const sc = f.school.id;
        const b = out.fish.schools[sc] || (out.fish.schools[sc] = { count: 0, minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity });
        b.count++; b.minX = Math.min(b.minX, x); b.maxX = Math.max(b.maxX, x); b.minY = Math.min(b.minY, y); b.maxY = Math.max(b.maxY, y); b.minZ = Math.min(b.minZ, z); b.maxZ = Math.max(b.maxZ, z);
        out.fish.count++;
        out.fish.minX = Math.min(out.fish.minX, x); out.fish.maxX = Math.max(out.fish.maxX, x);
        out.fish.minY = Math.min(out.fish.minY, y); out.fish.maxY = Math.max(out.fish.maxY, y);
        out.fish.minZ = Math.min(out.fish.minZ, z); out.fish.maxZ = Math.max(out.fish.maxZ, z);
      }
    }
    for (const k in out.fish.schools) {
      const b = out.fish.schools[k];
      for (const key of ['minX', 'maxX', 'minY', 'maxY', 'minZ', 'maxZ']) b[key] = +b[key].toFixed(2);
    }
    for (const key of ['minX', 'maxX', 'minY', 'maxY', 'minZ', 'maxZ']) out.fish[key] = +out.fish[key].toFixed(2);
    // drips active state (bead / falling / splash)
    for (const em of emitters) {
      const cyc = Math.floor((t + em.offset) / em.period);
      const p = mod(t + em.offset, em.period);
      const skipped = (0.75 < 0.34) && (mod(cyc, 2) === 1);
      let state = 'idle';
      if (!skipped) {
        if (p < em.pre) state = 'bead';
        else if (p < em.impactAt) state = 'falling';
        else if (p < em.impactAt + 0.2) state = 'plip';
        else if (p < em.cycleEnd) state = 'splash';
      }
      out.dripActive.push({ id: em.id, state, phase: +p.toFixed(2), pre: +em.pre.toFixed(2), impactAt: +em.impactAt.toFixed(2), period: em.period, offset: em.offset });
    }
    // wake ripples currently alive
    for (const R of skimmerRings) {
      const age = mod(t - R.spawnT, SKIM_PERIOD);
      if (age < R.life) out.skim.rings.push({ j: +age.toFixed(2), x: +R.x.toFixed(2), z: +R.z.toFixed(2) });
    }
    return out;
  }

  /* initial pose so the first rendered frame is already alive */
  update(0, 0.016, { gust: 0.95, rain: 0.75, sun: 1.0 });

  return { group, update, sample, info: { fliers: FLIERS, perches: PERCHES, schools: SCHOOLS, emitters: EMITTER_TIMELINE, skim: { period: SKIM_PERIOD, lowRange: SKIM_LOW, points: SKIM_POINTS }, fish: { variants: FISH_BY_VARIANT, schools: SCHOOLS } } };
}

export default { createLife };
