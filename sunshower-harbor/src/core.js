import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export { THREE };

/* ------------------------------------------------------------------ *
 *  潮見港 · shared palette, layout and low-level art helpers
 *  (All modules import from here so the little harbor stays coherent.)
 * ------------------------------------------------------------------ */

export const PALETTE = {
  ink: '#173f4a',
  inkDeep: '#102f3a',
  inkSoft: '#2f5c67',
  line: '#1b4a55',
  // concrete
  concrete: '#d7d8cf',
  concreteLight: '#ecece3',
  concreteMid: '#bcc8c2',
  concreteCool: '#a9bfbd',
  concreteDark: '#7f9b9e',
  concreteWet: '#93aaa7',
  // sea-glass & water
  seaGlass: '#9fe3d8',
  seaGlassLight: '#c8f2e8',
  aqua: '#64cfcd',
  aquaDeep: '#3b9db4',
  teal: '#2d8a9c',
  seaDeep: '#1f667d',
  navy: '#1d4e68',
  foam: '#f5fffb',
  // accents
  sun: '#ffe6a6',
  sunGold: '#f5c15b',
  brass: '#d6a653',
  brassLight: '#f3d48d',
  yellow: '#f4c646',
  yellowSoft: '#ffe48a',
  coral: '#f07a55',
  coralDeep: '#cf5c43',
  orange: '#f18a4f',
  red: '#e35d4b',
  redDeep: '#b8423a',
  brown: '#8b6444',
  wood: '#b98a5d',
  woodLight: '#d8b88d',
  woodDark: '#72503a',
  woodWet: '#5d4334',
  rust: '#b5653f',
  rustDark: '#844a33',
  white: '#f8f5eb',
  cream: '#f1e8d2',
  paper: '#f4ecd9',
  inkBlack: '#2c3b3f',
  hillGreen: '#8bbd7e',
  hillDeep: '#5c9368',
  hillLight: '#b5d89a',
  foliage: '#6fa97b',
  foliageDeep: '#427566',
  roofBlue: '#68889a',
  roofBlueDeep: '#4d6c80',
  roofRed: '#d78a6c',
  glass: '#d9f4f2',
  blueCrate: '#3d8fc4',
  blueCrateDeep: '#2e6f9e',
  foamCream: '#fff7e6',
};

export const LAYOUT = {
  half: 11,
  deckY: 0,
  waterY: -0.62,
  seabedY: -2.92,
  baseBottom: -3.38,
  plinthBottom: -3.78,
  quayX: -2.5,          // land is x < quayX on the main (left) quay
  backZ: -6.7,          // back wharf occupies z < backZ for x in [quayX, backQuayX]
  backQuayX: 4.9,
  backQuayZ0: -11,
  steps: { z0: 7.35, z1: 9.15, xOuter: -1.12, count: 3 },
  landing: { x0: -2.5, x1: -0.95, z0: 4.6, z1: 7.15, y: -0.30 },
  hill: { cx: -9.25, cz: -8.85, rx: 1.95, rz: 2.35, height: 4.1 },
  warehouse: { x0: -7.25, x1: -3.55, z0: -9.55, z1: -5.45, h: 2.75, ridge: 3.65 },
  waiting: { x0: -2.1, x1: 1.9, z0: -10.4, z1: -7.5, h: 2.6, ridge: 3.2 },
  vending: { x: -10.15, z: -1.25, ry: Math.PI / 2, w: 1.0, d: 0.8, h: 1.9 },
  slipway: { x0: 3.62, x1: 4.92, zTop: -6.72, zBottom: -4.95, yBottom: -0.56 },
  shortBreakwater: [[4.9, -9.25], [5.6, -9.0], [6.35, -8.65], [7.0, -8.05], [7.35, -7.3], [7.3, -6.55]],
  lighthouse: { x: 7.32, z: -6.1, baseY: 0.22, height: 3.9 },
  farBreakwater: [[8.2, -10.65], [9.45, -10.15], [10.35, -9.35]],
  bollards: [
    { id: 'b1', x: -2.88, z: 10.15, kind: 'quay' },
    { id: 'b2', x: -2.88, z: 7.0, kind: 'quay' },
    { id: 'b3', x: -2.88, z: 2.55, kind: 'quay' },
    { id: 'b4', x: -2.88, z: -2.7, kind: 'quay' },
    { id: 'b5', x: 0.25, z: -6.95, kind: 'back' },
    { id: 'b6', x: 3.35, z: -6.95, kind: 'back' },
    { id: 'b7', x: 5.15, z: -9.05, kind: 'breakwater' },
  ],
  boats: [
    { id: 'A', x: 0.2, z: 7.2, ry: 0.1, length: 4.15, beam: 1.62, style: 'fishing', name: '潮見丸', ropeAnchors: ['b1', 'b2'] },
    { id: 'B', x: 0.28, z: 3.45, ry: Math.PI + 0.07, length: 4.35, beam: 1.78, style: 'trawler', name: '第八潮見丸', ropeAnchors: ['b3', 'b2'] },
    { id: 'C', x: 0.92, z: -0.35, ry: Math.PI - 0.07, length: 4.9, beam: 2.0, style: 'charter', name: '汐風', ropeAnchors: ['b4', 'b3'] },
    { id: 'D', x: 8.0, z: -3.05, ry: -Math.PI / 2 + 0.04, length: 3.45, beam: 1.34, style: 'skiff', name: '白波', ropeAnchors: ['b6', 'buoy'] },
  ],
  lamps: [
    { id: 'lampA', x: -3.05, z: 4.15, h: 3.95, shade: 'ring' },
    { id: 'lampB', x: -9.2, z: -4.9, h: 3.85, shade: 'ring' },
    { id: 'lampC', x: 2.05, z: -6.95, h: 3.7, shade: 'ring' },
    { id: 'poleD', x: -7.95, z: -10.15, h: 5.1, shade: 'pole' },
  ],
  docks: {
    cases: [ { x: -6.55, z: 9.25, ry: 0.26 }, { x: -5.38, z: 9.36, ry: -0.16 } ],
    umbrella: { x: -2.88, z: 9.48 },
    harborSign: { x: -8.9, z: 5.55, ry: 0.58 },
    warningSign: { x: -4.05, z: 9.9, ry: 0.22 },
    netRack: { x: -8.75, z: 1.5 },
  },
  // approximate perch spots for seagulls (bollards top / boat rail)
  perches: [
    { x: -2.88, y: 1.02, z: 10.15, ry: 0.5, kind: 'bollard' },
    { x: 3.35, y: 1.02, z: -6.95, ry: -0.7, kind: 'bollard' },
    { x: 0.62, y: 2.2, z: 7.6, ry: 0.3, kind: 'boat' },
  ],
};

// Sun sits front-left and high so every facade facing the camera keeps a soft
// bright side, long blue shadows fall back-right, and beams slant across the basin.
export const SUN_POS = [-12.5, 18.5, 10.5];
export const SUN_DIR = new THREE.Vector3(...SUN_POS).normalize();

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashString(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/* ----------------------------- toon shading ----------------------------- */

export function makeGradientMap(steps = [0.54, 0.74, 0.9, 1.0]) {
  const n = 32;
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    let idx = Math.floor(x * steps.length);
    idx = Math.min(steps.length - 1, idx);
    // tiny soft transition at each band boundary so silhouette shading isn't aliased
    const local = x * steps.length - idx;
    const v = steps[idx];
    const v2 = steps[Math.min(steps.length - 1, idx + 1)];
    const f = smoothstep(0.82, 1.0, local);
    const c = Math.round(lerp(v, v2, f) * 255);
    data[i * 4] = c; data[i * 4 + 1] = c; data[i * 4 + 2] = c; data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter; tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export const GRADIENT_SOFT = makeGradientMap([0.58, 0.77, 0.92, 1.0]);
export const GRADIENT_ROUND = makeGradientMap([0.52, 0.7, 0.86, 1.0]);

export function toonVertexMaterial(opts = {}) {
  return new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: GRADIENT_SOFT,
    ...opts,
  });
}
export function toonTextureMaterial(map, opts = {}) {
  return new THREE.MeshToonMaterial({
    color: 0xffffff,
    map,
    gradientMap: GRADIENT_SOFT,
    ...opts,
  });
}
export function basicVertexMaterial(opts = {}) {
  return new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, ...opts });
}
export function glassVertexMaterial(opacity = 0.16, tint = '#e6fbfa') {
  return new THREE.MeshBasicMaterial({
    color: tint, vertexColors: true, transparent: true, opacity, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.NormalBlending,
  });
}
export function noOutline(obj) { obj.userData.noOutline = true; return obj; }

/* ----------------------------- colour helpers ----------------------------- */

const _c = new THREE.Color();
export function linColor(c) {
  if (c instanceof THREE.Color) return c;
  return new THREE.Color(c);
}
export function mixColor(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

/* ------------------------------- Batch class ------------------------------ */

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();

export class Batch {
  /**
   * Collects geometry, bakes world-space transforms and vertex colours, then
   * merges into a single draw call. A dynamic group can own its own Batch.
   */
  constructor(material, opts = {}) {
    this.material = material;
    this.parts = [];
    this.keepUv = !!opts.keepUv;
    this.opts = { castShadow: true, receiveShadow: true, ...opts };
    this.name = opts.name || 'batch';
  }

  /** Low-level: add geometry already positioned in local space. */
  addRaw(geometry, color = '#ffffff', matrix = null, tint = 1) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.position) throw new Error('geometry has no position');
    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count;
    const col = linColor(color);
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = col.r * tint; arr[i * 3 + 1] = col.g * tint; arr[i * 3 + 2] = col.b * tint;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    // keep only attributes required by our materials
    const keep = this.keepUv ? ['position', 'normal', 'color', 'uv'] : ['position', 'normal', 'color'];
    if (this.keepUv && !g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (!keep.includes(key)) g.deleteAttribute(key);
    }
    this.parts.push(g);
    return this;
  }

  add(geometry, color = '#ffffff', t = {}) {
    const pos = t.pos ? (Array.isArray(t.pos) ? new THREE.Vector3(...t.pos) : t.pos) : new THREE.Vector3();
    const rot = t.rot || [0, 0, 0];
    const scl = t.scale === undefined ? [1, 1, 1] : (typeof t.scale === 'number' ? [t.scale, t.scale, t.scale] : t.scale);
    _e.set(rot[0] || 0, rot[1] || 0, rot[2] || 0, t.order || 'XYZ');
    _q.setFromEuler(_e);
    _m.compose(pos, _q, new THREE.Vector3(...scl));
    return this.addRaw(geometry, color, _m, t.tint === undefined ? 1 : t.tint);
  }

  box(w, h, d, color, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, t = {}) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, { pos: [x, y, z], rot: [rx, ry, rz], tint: t.tint, scale: t.scale });
  }

  rbox(w, h, d, radius, color, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, t = {}) {
    const r = Math.min(radius, Math.min(w, h, d) * 0.49);
    const g = new RoundedBoxGeometry(w, h, d, t.seg || 2, r);
    return this.add(g, color, { pos: [x, y, z], rot: [rx, ry, rz], tint: t.tint, scale: t.scale });
  }

  cyl(rTop, rBot, h, color, x = 0, y = 0, z = 0, t = {}) {
    const seg = t.seg || 12;
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, !!t.open);
    return this.add(g, color, { pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], tint: t.tint, scale: t.scale });
  }

  /** Cylinder between two world-space points. */
  cylBetween(a, b, rTop, rBot, color, t = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const dir = B.clone().sub(A);
    const len = dir.length();
    if (len < 1e-5) return this;
    const mid = A.clone().add(B).multiplyScalar(0.5);
    const g = new THREE.CylinderGeometry(rTop, rBot, len, t.seg || 8, 1, !!t.open);
    _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    _m.compose(mid, _q, new THREE.Vector3(1, 1, 1));
    return this.addRaw(g, color, _m, t.tint === undefined ? 1 : t.tint);
  }

  sphere(r, color, x = 0, y = 0, z = 0, t = {}) {
    const g = new THREE.SphereGeometry(r, t.seg || 14, t.rings || Math.max(8, Math.floor((t.seg || 14) * 0.65)));
    const sc = t.scale || [1, 1, 1];
    return this.add(g, color, { pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], scale: sc, tint: t.tint });
  }

  hemisphere(r, color, x = 0, y = 0, z = 0, t = {}) {
    const g = new THREE.SphereGeometry(r, t.seg || 16, t.rings || 8, 0, TAU, 0, Math.PI / 2);
    return this.add(g, color, { pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], scale: t.scale || [1, 1, 1], tint: t.tint });
  }

  cone(r, h, color, x = 0, y = 0, z = 0, t = {}) {
    const g = new THREE.ConeGeometry(r, h, t.seg || 10, 1, !!t.open);
    return this.add(g, color, { pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], scale: t.scale, tint: t.tint });
  }

  torus(R, r, color, x = 0, y = 0, z = 0, t = {}) {
    const g = new THREE.TorusGeometry(R, r, t.tubularSeg || 7, t.radialSeg || 24, t.arc || TAU);
    return this.add(g, color, { pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], tint: t.tint, scale: t.scale });
  }

  plane(w, h, color, x = 0, y = 0, z = 0, t = {}) {
    const g = new THREE.PlaneGeometry(w, h, t.wSeg || 1, t.hSeg || 1);
    return this.add(g, color, { pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], tint: t.tint, scale: t.scale });
  }

  lathe(profile, color, x = 0, y = 0, z = 0, t = {}) {
    const pts = profile.map(p => new THREE.Vector2(p[0], p[1]));
    const g = new THREE.LatheGeometry(pts, t.seg || 16);
    return this.add(g, color, { pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], scale: t.scale, tint: t.tint });
  }

  tube(points, radius, color, t = {}) {
    const curve = points.isCurve ? points : new THREE.CatmullRomCurve3(points.map(p => p.isVector3 ? p : new THREE.Vector3(...p)), false, 'catmullrom', t.tension === undefined ? 0.45 : t.tension);
    const g = new THREE.TubeGeometry(curve, t.segments || Math.max(8, points.length * 8), radius, t.radial || 5, false);
    return this.addRaw(g, color, null, t.tint === undefined ? 1 : t.tint);
  }

  /** Extruded 2D shape, facing +Z before rotation. */
  extrude(shape, depth, color, x = 0, y = 0, z = 0, t = {}) {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: !!t.bevel, bevelSize: t.bevel || 0, bevelThickness: t.bevel || 0, bevelSegments: 1, curveSegments: t.curveSegments || 10, steps: 1 });
    if (t.center) { g.translate(0, 0, -depth / 2); }
    return this.add(g, color, { pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], tint: t.tint, scale: t.scale });
  }

  get count() { return this.parts.length; }

  build() {
    if (!this.parts.length) return new THREE.Group();
    let geo;
    if (this.parts.length === 1) geo = this.parts[0];
    else geo = mergeGeometries(this.parts, false);
    if (!geo) throw new Error('Batch merge failed: ' + this.name);
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.name = this.name;
    mesh.castShadow = this.opts.castShadow;
    mesh.receiveShadow = this.opts.receiveShadow;
    if (this.opts.noOutline) mesh.userData.noOutline = true;
    if (this.opts.renderOrder !== undefined) mesh.renderOrder = this.opts.renderOrder;
    return mesh;
  }

  /** Build and add to a parent group; returns the mesh. */
  into(parent) {
    const m = this.build();
    parent.add(m);
    return m;
  }
}

/* --------------------------- canvas texture helpers ------------------------ */

export const FONTS = {
  serif: '"Hiragino Mincho ProN", "Yu Mincho", "Songti SC", "STSong", "Noto Serif CJK JP", serif',
  sans: '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "PingFang SC", "Yu Gothic", sans-serif',
  round: '"Hiragino Maru Gothic ProN", "M PLUS Rounded 1c", "PingFang SC", "Hiragino Sans", sans-serif',
  hand: '"Klee", "Hannotate SC", "Hiragino Maru Gothic ProN", "Comic Sans MS", cursive',
  mono: '"Menlo", "Courier New", monospace',
};

export function makeCanvasTexture(w, h, draw, opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = opts.wrap === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  tex.anisotropy = opts.anisotropy || 8;
  tex.minFilter = opts.minFilter || THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = opts.mipmaps !== false;
  tex.needsUpdate = true;
  return tex;
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function speckle(ctx, w, h, rng, colors, count = 400, rMin = 1, rMax = 4, alpha = 0.12) {
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = alpha * (0.35 + rng() * 0.65);
    ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
    const r = rMin + rng() * (rMax - rMin);
    ctx.beginPath();
    ctx.ellipse(rng() * w, rng() * h, r, r * (0.45 + rng() * 0.8), rng() * Math.PI, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function watercolorBlotches(ctx, w, h, rng, colors, count = 20, alpha = 0.07) {
  for (let i = 0; i < count; i++) {
    const x = rng() * w, y = rng() * h, r = (0.08 + rng() * 0.22) * Math.max(w, h);
    const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
    const c = colors[Math.floor(rng() * colors.length)];
    g.addColorStop(0, c); g.addColorStop(0.6, c); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = alpha * (0.6 + rng() * 0.8);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;
}

export function spacedText(ctx, text, x, y, spacing = 0) {
  let total = 0;
  for (const ch of text) total += ctx.measureText(ch).width + spacing;
  total -= spacing;
  let cur = x - total / 2;
  for (const ch of text) {
    ctx.fillText(ch, cur + ctx.measureText(ch).width / 2, y);
    cur += ctx.measureText(ch).width + spacing;
  }
}

/** Soft hand-drawn-looking outline for canvas shapes. */
export function wobblyLine(ctx, pts, rng, jitter = 1.2, color = 'rgba(180,95,60,0.35)', width = 1.2) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    const jx = x + (rng() - 0.5) * jitter, jy = y + (rng() - 0.5) * jitter;
    if (i === 0) ctx.moveTo(jx, jy); else ctx.lineTo(jx, jy);
  });
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------- misc geometry ----------------------------- */

export function makeRopeGeometry(points, radius = 0.03, tubularSegments = 24, radialSegments = 5) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
}

/** Shared helper to make a simple textured quad facing +Z (for signs/posters). */
export function signPlane(tex, w, h, opts = {}) {
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: !!opts.transparent, side: opts.doubleSide === false ? THREE.FrontSide : THREE.DoubleSide, toneMapped: false, depthWrite: opts.depthWrite !== false, ...opts.matOpts });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.castShadow = false; mesh.receiveShadow = false;
  if (opts.pos) mesh.position.set(...opts.pos);
  if (opts.rot) mesh.rotation.set(...opts.rot);
  if (opts.renderOrder !== undefined) mesh.renderOrder = opts.renderOrder;
  return mesh;
}

export function simpleBoxGeo(w, h, d) { return new THREE.BoxGeometry(w, h, d); }

/** Catmull-Rom sample helper. */
export function sampleCurve(points, n = 24) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => p.isVector3 ? p : new THREE.Vector3(...p)));
  return curve.getPoints(n);
}

/** Deterministic random number generator helper bound to a seed. */
export function rngFor(seed) { return mulberry32(seed); }

/** A small reusable four-step palette texture for maps if needed. */
export function drawWatercolorPaper(ctx, w, h, rng, base = '#f7f4ea') {
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * 10;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

export default { THREE, PALETTE, LAYOUT, Batch };
