import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  PALETTE, LAYOUT, Batch, toonVertexMaterial, basicVertexMaterial, glassVertexMaterial,
  makeCanvasTexture, roundRect, speckle, watercolorBlotches, spacedText,
  FONTS, rngFor, mulberry32, noOutline, lerp, clamp, TAU,
} from './core.js';

/* ------------------------------------------------------------------ *
 *  潮見港 · props  —  foreground story props & harbor clutter
 *  prop-master module.  createProps(ctx) -> { group, update(t, dt, env) }
 *
 *  Everything here is procedural: toon-batched opaque geometry (1 mesh),
 *  a small self-lit batch, one canvas decal atlas, a handful of sign
 *  planes, shader-animated cloth (pennants + windsock), shader-swayed
 *  fishing nets, and four gently bobbing numbered mooring buoys.
 *  Lights: exactly one small warm PointLight in front of the vending
 *  machine (the rest is emissive texture / basic material).
 * ------------------------------------------------------------------ */

const GROUND_Y = 0;
const WATER_Y = LAYOUT.waterY;

const C = {
  ...PALETTE,
  // metal / shells
  silver: '#aebdc0', silverLight: '#cbd6d6', silverDark: '#84979c', silverDeep: '#5c747a',
  steel: '#b9c6c6', steelDark: '#5e747a', chrome: '#e6ece8',
  // wood & paint
  paintCream: '#efe6cf', paintSea: '#86b7a6', paintSeaDeep: '#5d948a', paintAqua: '#a9d8cf',
  paintTeal: '#5c8d92', paintRust: '#b8673f',
  // foam / ice / fish
  foamWhite: '#f5f4ec', foamShade: '#d5dfda', icePale: '#e3f6f4', iceBlue: '#bfe6e8',
  fishBack: '#6f9eab', fishMid: '#c2d7da', fishBelly: '#f1f5ef', fishFin: '#557f8e',
  // rust
  rustL: '#d18a5c', rust: '#b5653f', rustD: '#894b35', rustDD: '#6e3c2e',
  // fabric
  clothCream: '#f2e8cf', clothAqua: '#bfe5df', vinyl: '#e9f8f4',
  ropeCream: '#e8d7b2', ropeCoral: '#eb8968', ropeTeal: '#4b8f97',
};

/* ------------------------------ math / frames ------------------------------ */

const _m4 = new THREE.Matrix4();
function composeM(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const e = new THREE.Euler(rx, ry, rz, 'YXZ');
  const q = new THREE.Quaternion().setFromEuler(e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
}

/** A tiny local-coordinate wrapper around Batch: lets hero props be authored in
 *  their own metres, then baked into the shared static toon batch. */
class F {
  constructor(batch, base = null, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    this.batch = batch;
    const local = composeM(x, y, z, ry, rx, rz);
    this.base = base ? base.clone().multiply(local) : local;
  }
  static of(batch, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) { return new F(batch, null, x, y, z, ry, rx, rz); }
  child(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) { return new F(this.batch, this.base, x, y, z, ry, rx, rz); }
  matrix(pos = [0, 0, 0], rot = [0, 0, 0], scale = 1) {
    const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
    const local = composeM(pos[0], pos[1], pos[2], rot[1] || 0, rot[0] || 0, rot[2] || 0, s[0], s[1], s[2]);
    return this.base.clone().multiply(local);
  }
  world(x = 0, y = 0, z = 0) { return new THREE.Vector3(x, y, z).applyMatrix4(this.base); }
  dir(x = 0, y = 0, z = 0) { return new THREE.Vector3(x, y, z).transformDirection(this.base); }
  add(geo, color, t = {}) {
    this.batch.addRaw(geo, color, this.matrix(t.pos || [0, 0, 0], t.rot || [0, 0, 0], t.scale === undefined ? 1 : t.scale), t.tint === undefined ? 1 : t.tint);
    return this;
  }
  box(w, h, d, color, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, t = {}) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, { pos: [x, y, z], rot: [rx, ry, rz], tint: t.tint, scale: t.scale });
  }
  rbox(w, h, d, radius, color, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, t = {}) {
    const r = Math.min(radius, Math.min(w, h, d) * 0.49);
    return this.add(new RoundedBoxGeometry(w, h, d, t.seg || 2, r), color, { pos: [x, y, z], rot: [rx, ry, rz], tint: t.tint, scale: t.scale });
  }
  cyl(rTop, rBot, h, color, x = 0, y = 0, z = 0, t = {}) {
    return this.add(new THREE.CylinderGeometry(rTop, rBot, h, t.seg || 12, 1, !!t.open), color, {
      pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], tint: t.tint, scale: t.scale,
    });
  }
  sphere(r, color, x = 0, y = 0, z = 0, t = {}) {
    return this.add(new THREE.SphereGeometry(r, t.seg || 12, t.rings || Math.max(7, Math.floor((t.seg || 12) * 0.65))), color, {
      pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], scale: t.scale || [1, 1, 1], tint: t.tint,
    });
  }
  hemi(r, color, x = 0, y = 0, z = 0, t = {}) {
    return this.add(new THREE.SphereGeometry(r, t.seg || 14, t.rings || 7, 0, TAU, 0, Math.PI / 2), color, {
      pos: [x, y, z], rot: t.rot || [0, 0, 0], scale: t.scale || [1, 1, 1], tint: t.tint,
    });
  }
  cone(r, h, color, x = 0, y = 0, z = 0, t = {}) {
    return this.add(new THREE.ConeGeometry(r, h, t.seg || 10, 1, !!t.open), color, {
      pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], scale: t.scale, tint: t.tint,
    });
  }
  torus(R, r, color, x = 0, y = 0, z = 0, t = {}) {
    return this.add(new THREE.TorusGeometry(R, r, t.tubularSeg || 6, t.radialSeg || 18, t.arc || TAU), color, {
      pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], scale: t.scale || [1, 1, 1], tint: t.tint,
    });
  }
  plane(w, h, color, x = 0, y = 0, z = 0, t = {}) {
    return this.add(new THREE.PlaneGeometry(w, h, t.wSeg || 1, t.hSeg || 1), color, {
      pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], tint: t.tint, scale: t.scale,
    });
  }
  lathe(profile, color, x = 0, y = 0, z = 0, t = {}) {
    const pts = profile.map(p => new THREE.Vector2(p[0], p[1]));
    return this.add(new THREE.LatheGeometry(pts, t.seg || 14), color, {
      pos: [x, y, z], rot: t.rot || [t.rx || 0, t.ry || 0, t.rz || 0], scale: t.scale, tint: t.tint,
    });
  }
  tube(points, radius, color, t = {}) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => p.isVector3 ? p : new THREE.Vector3(...p)), false, 'catmullrom', t.tension === undefined ? 0.45 : t.tension);
    const g = new THREE.TubeGeometry(curve, t.segments || Math.max(8, points.length * 6), radius, t.radial || 5, false);
    return this.add(g, color, t);
  }
  /** Cylinder between two local points. */
  rod(a, b, rTop, rBot, color, t = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const d = B.clone().sub(A), len = d.length();
    if (len < 1e-5) return this;
    const mid = A.clone().add(B).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    const M = this.base.clone().multiply(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
    this.batch.addRaw(new THREE.CylinderGeometry(rTop, rBot, len, t.seg || 8, 1, !!t.open), color, M, t.tint === undefined ? 1 : t.tint);
    return this;
  }
  /** Alias matching Batch.cylBetween (newer appended builders use this name). */
  cylBetween(a, b, rTop, rBot, color, t = {}) { return this.rod(a, b, rTop, rBot, color, t); }
  /** Extruded 2D shape (XY), facing +Z, extruded along Z. Optional auto-centering. */
  extrude(shape, depth, color, x = 0, y = 0, z = 0, t = {}) {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth, bevelEnabled: !!t.bevel, bevelSize: t.bevel || 0, bevelThickness: t.bevel || 0, bevelSegments: 2,
      curveSegments: t.curveSegments || 10, steps: 1,
    });
    if (t.center !== false) g.translate(0, 0, -depth / 2);
    return this.add(g, color, { pos: [x, y, z], rot: t.rot || [0, 0, 0], tint: t.tint, scale: t.scale });
  }
}

/** Vertex-coloured quad/list builder for textured decals and cloth-like strips.
 *  (positions + uvs only; meant for MeshBasicMaterial / custom shaders.) */
class QuadBatch {
  constructor(material, opts = {}) {
    this.mat = material;
    this.pos = [];
    this.uv = [];
    this.col = opts.vertexColors ? [] : null;
    this.renderOrder = opts.renderOrder === undefined ? 4 : opts.renderOrder;
    this.noReflection = !!opts.noReflection;
  }
  /** uv = [u0,v0,u1,v1] with v0=bottom, v1=top. M = world matrix for a centre-origin XY quad facing +Z. */
  add(w, h, uv, M, color = null) {
    const hw = w / 2, hh = h / 2;
    const cs = [[-hw, -hh, 0, 0], [hw, -hh, 1, 0], [hw, hh, 1, 1], [-hw, hh, 0, 1]];
    const P = cs.map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(M));
    const order = [0, 1, 2, 0, 2, 3];
    for (const k of order) {
      this.pos.push(P[k].x, P[k].y, P[k].z);
      this.uv.push(lerp(uv[0], uv[2], cs[k][2]), lerp(uv[1], uv[3], cs[k][3]));
      if (this.col) this.col.push(color[0], color[1], color[2], color[3] === undefined ? 1 : color[3]);
    }
    return this;
  }
  build(name = 'decals') {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.mat);
    m.name = name; m.renderOrder = this.renderOrder;
    m.userData.noOutline = true;
    if (this.noReflection) m.userData.noReflection = true;
    m.frustumCulled = false;
    return m;
  }
}

const _u = (a, b, c, d, e, f) => [a, b, c, d, e, f];

/* ------------------------------ canvas text helpers ------------------------------ */

const SANS = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "PingFang SC", "Yu Gothic", "Noto Sans CJK JP", sans-serif';
const SERIF = '"Hiragino Mincho ProN", "Yu Mincho", "Songti SC", "STSong", "Noto Serif CJK JP", serif';
const ROUND = '"Hiragino Maru Gothic ProN", "M PLUS Rounded 1c", "PingFang SC", "Hiragino Sans", sans-serif';
const HAND = '"Klee", "Hannotate SC", "Hiragino Maru Gothic ProN", "PingFang SC", cursive';

function leftTracked(c, text, x, y, spacing) {
  let cx = x;
  for (const ch of text) { c.fillText(ch, cx, y); cx += c.measureText(ch).width + spacing; }
  return cx;
}
function centerTracked(c, text, cx, y, spacing) {
  let w = 0; for (const ch of text) w += c.measureText(ch).width + spacing;
  w -= spacing;
  c.textAlign = 'left'; leftTracked(c, text, cx - w / 2, y, spacing);
}
function fitTracked(c, text, x, y, maxW, px, weight, color, spacing, font = SANS) {
  let size = px;
  c.fillStyle = color; c.textAlign = 'left'; c.textBaseline = 'middle';
  for (; size > 8; size -= 2) {
    c.font = weight + ' ' + size + 'px ' + font;
    let w = 0; for (const ch of text) w += c.measureText(ch).width + spacing;
    if (w - spacing <= maxW) break;
  }
  leftTracked(c, text, x, y, spacing);
  return size;
}
function label(c, text, x, y, font, color, align = 'center', baseline = 'middle') {
  c.font = font; c.fillStyle = color; c.textAlign = align; c.textBaseline = baseline; c.fillText(text, x, y);
}
/** Rough worn-paint chips: erase little alpha speckles inside a region. */
function chips(c, w, h, rng, n = 40, alpha = 0.5, rMin = 2, rMax = 9) {
  c.save(); c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < n; i++) {
    c.globalAlpha = alpha * (0.4 + rng() * 0.6);
    c.beginPath(); c.ellipse(rng() * w, rng() * h, rMin + rng() * (rMax - rMin), rMin * 0.5 + rng() * (rMax - rMin) * 0.5, rng() * 3, 0, TAU); c.fill();
  }
  c.restore();
}
function rustDrip(c, x, y0, len, width, rng, alpha = 0.5) {
  const g = c.createLinearGradient(0, y0, 0, y0 + len);
  g.addColorStop(0, 'rgba(176,96,58,' + alpha + ')'); g.addColorStop(0.6, 'rgba(190,112,66,' + (alpha * 0.55) + ')'); g.addColorStop(1, 'rgba(196,124,76,0)');
  c.fillStyle = g;
  const steps = 10; let xx = x;
  for (let i = 0; i < steps; i++) {
    const t = i / steps, ww = width * (1 - t * 0.65) * (0.8 + rng() * 0.4);
    c.beginPath(); c.ellipse(xx, y0 + len * t, ww, len / steps * 0.85, 0, 0, TAU); c.fill();
    xx += (rng() - 0.5) * width * 0.7;
  }
}
function drawFishIcon(c, cx, cy, s, col = '#2b86a8', belly = '#9bdfe0', accent = '#e8704e') {
  c.save(); c.translate(cx, cy); c.scale(s, s);
  // tail
  c.fillStyle = col; c.beginPath(); c.moveTo(40, 0); c.quadraticCurveTo(62, -26, 78, -28); c.quadraticCurveTo(70, -8, 74, 0); c.quadraticCurveTo(70, 8, 78, 28); c.quadraticCurveTo(62, 26, 40, 0); c.fill();
  // dorsal fin
  c.fillStyle = accent; c.beginPath(); c.moveTo(-8, -24); c.quadraticCurveTo(8, -48, 34, -24); c.closePath(); c.fill();
  // belly fin
  c.fillStyle = accent; c.beginPath(); c.moveTo(0, 22); c.quadraticCurveTo(6, 40, 26, 22); c.closePath(); c.fill();
  // body
  c.fillStyle = col; c.beginPath(); c.ellipse(0, 0, 48, 27, 0, 0, TAU); c.fill();
  c.fillStyle = belly; c.beginPath(); c.ellipse(-4, 9, 34, 13, 0, 0, TAU); c.fill();
  // stripe
  c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 5; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-14, -12); c.quadraticCurveTo(6, -22, 28, -10); c.stroke();
  // eye + gill
  c.fillStyle = '#fdfbf2'; c.beginPath(); c.arc(-28, -5, 7.5, 0, TAU); c.fill();
  c.fillStyle = '#1d3e4a'; c.beginPath(); c.arc(-29, -5, 4, 0, TAU); c.fill();
  c.strokeStyle = 'rgba(35,90,110,0.55)'; c.lineWidth = 3.5; c.beginPath(); c.arc(-14, 0, 13, -1.0, 1.0); c.stroke();
  c.restore();
}

/* ============================================================================
 *  DECAL ATLAS  (2048 x 2048, sRGB canvas, transparent cut-outs)
 * ============================================================================ */
const ATLAS = 2048;
const REG = {
  fishA: [0, 0, 640, 256],
  fishB: [640, 0, 640, 256],
  crateLabel: [1280, 0, 320, 256],
  binLabel: [1600, 0, 300, 220],
  nameTag: [0, 272, 448, 192],
  seaBreeze: [460, 272, 240, 240],
  sunMusic: [712, 272, 200, 200],
  fragile: [924, 272, 260, 160],
  fishBadge: [1196, 272, 200, 200],
  coldTag: [1410, 272, 300, 240],
  hotTag: [1720, 272, 220, 160],
  blob: [0, 528, 320, 320],
  foam: [330, 528, 420, 260],
  skid: [760, 528, 300, 340],
  slipMark: [1080, 528, 420, 260],
  winchPlate: [1520, 528, 300, 180],
  pickupLabel: [1520, 720, 260, 100],
  coinLabel: [1520, 836, 260, 110],
  program: [0, 936, 320, 220],
};
function uvOf(name) {
  const [x, y, w, h] = REG[name];
  return [x / ATLAS, 1 - (y + h) / ATLAS, (x + w) / ATLAS, 1 - y / ATLAS];
}
function region(c, name, fn) {
  const [x, y, w, h] = REG[name];
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); fn(c, w, h); c.restore();
}

function buildDecalAtlas() {
  const tex = makeCanvasTexture(ATLAS, ATLAS, (c) => {
    c.clearRect(0, 0, ATLAS, ATLAS);
    const rng = mulberry32(9421);

    /* ---------- fish-box print A: 潮見港 + fish emblem + 鮮魚 stamp ---------- */
    region(c, 'fishA', (g, w, h) => {
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.strokeStyle = '#4aa9b8'; g.lineWidth = 7;
      for (let i = 0; i < 2; i++) {
        g.beginPath(); g.moveTo(22, 208 + i * 21); g.bezierCurveTo(64, 188 + i * 21, 96, 228 + i * 21, 142, 208 + i * 21); g.bezierCurveTo(184, 190 + i * 21, 214, 226 + i * 21, 258, 208 + i * 21); g.stroke();
      }
      label(g, '潮見港', 20, 112, '900 116px ' + SANS, '#2b7a9f', 'left', 'alphabetic');
      g.font = '800 28px ' + SANS; g.fillStyle = '#3a8da6'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
      leftTracked(g, 'SHIOMI PORT', 28, 160, 5.5);
      g.font = '800 23px ' + SANS; g.fillStyle = '#d8674a'; leftTracked(g, 'FRESH FISH · 直送', 28, 198, 2.5);
      drawFishIcon(g, 552, 78, 1.12, '#2b86a8', '#9bdfe0', '#e8704e');
      // 鮮魚 stamp
      g.fillStyle = '#e86c4c'; roundRect(g, 492, 138, 122, 94, 15); g.fill();
      g.strokeStyle = 'rgba(255,244,222,0.9)'; g.lineWidth = 5; roundRect(g, 500, 146, 106, 78, 10); g.stroke();
      label(g, '鮮魚', 553, 188, '900 52px ' + SANS, '#fff4e0', 'center', 'middle');
    });

    /* ---------- fish-box print B: big 鮮魚 + sun/wave + jumping fish ---------- */
    region(c, 'fishB', (g, w, h) => {
      g.lineJoin = 'round'; g.lineCap = 'round';
      label(g, '鮮魚', 18, 150, '900 162px ' + SANS, '#2b7a9f', 'left', 'alphabetic');
      g.font = '900 46px ' + SANS; g.fillStyle = '#d8674a'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      leftTracked(g, '潮見港直送', 26, 222, 6);
      // sun
      g.fillStyle = '#f6c56b'; g.beginPath(); g.arc(528, 92, 48, 0, TAU); g.fill();
      g.strokeStyle = '#f0ad55'; g.lineWidth = 7;
      for (let i = 0; i < 9; i++) { const a = -1.25 + i * 0.31; g.beginPath(); g.moveTo(528 + Math.cos(a) * 58, 92 + Math.sin(a) * 58); g.lineTo(528 + Math.cos(a) * 76, 92 + Math.sin(a) * 76); g.stroke(); }
      // waves
      g.strokeStyle = '#3b9db4'; g.lineWidth = 8;
      for (let i = 0; i < 2; i++) {
        g.beginPath(); g.moveTo(372, 196 + i * 22); g.bezierCurveTo(408, 176 + i * 22, 436, 216 + i * 22, 476, 196 + i * 22); g.bezierCurveTo(516, 176 + i * 22, 548, 216 + i * 22, 590, 196 + i * 22); g.bezierCurveTo(606, 186 + i * 22, 618, 190 + i * 22, 628, 196 + i * 22); g.stroke();
      }
      drawFishIcon(g, 486, 130, 1.28, '#2b86a8', '#9bdfe0', '#e8704e');
      label(g, 'SEA FRESH', 520, 238, '800 22px ' + SANS, '#4d99a8', 'center', 'alphabetic');
    });

    /* ---------- blue turnover basket label ---------- */
    region(c, 'crateLabel', (g, w, h) => {
      g.fillStyle = '#f7f1dc'; roundRect(g, 6, 6, w - 12, h - 12, 22); g.fill();
      g.strokeStyle = '#2f88b0'; g.lineWidth = 9; roundRect(g, 14, 14, w - 28, h - 28, 16); g.stroke();
      g.strokeStyle = '#9edbd8'; g.lineWidth = 3; roundRect(g, 25, 25, w - 50, h - 50, 10); g.stroke();
      label(g, '潮見港', w / 2, 92, '900 62px ' + SANS, '#2a789e', 'center', 'middle');
      // little basket icon + 空きかご
      g.fillStyle = '#e8704e'; g.beginPath(); g.moveTo(38, 142); g.lineTo(88, 142); g.lineTo(80, 186); g.lineTo(46, 186); g.closePath(); g.fill();
      g.strokeStyle = '#fdf3dd'; g.lineWidth = 4;
      for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(46 + i * 11, 148); g.lineTo(50 + i * 8, 182); g.stroke(); }
      g.beginPath(); g.moveTo(42, 160); g.lineTo(84, 160); g.stroke();
      label(g, '空きかご', 152, 164, '900 40px ' + SANS, '#2a789e', 'left', 'middle');
      label(g, 'RETURNABLE · 回収可', w / 2, 222, '800 20px ' + SANS, '#4d99a8', 'center', 'middle');
      chips(g, w, h, rng, 14, 0.35, 1, 4);
    });

    /* ---------- recycling bin label ---------- */
    region(c, 'binLabel', (g, w, h) => {
      g.fillStyle = '#f6f0da'; roundRect(g, 5, 5, w - 10, h - 10, 18); g.fill();
      g.strokeStyle = '#3b93ad'; g.lineWidth = 7; roundRect(g, 12, 12, w - 24, h - 24, 13); g.stroke();
      label(g, 'かん・びん', w / 2, 68, '900 50px ' + SANS, '#286f8b', 'center', 'middle');
      // recycle triangle arrows
      g.strokeStyle = '#e8704e'; g.lineWidth = 10; g.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a0 = -Math.PI / 2 + i * TAU / 3 + 0.25, a1 = a0 + TAU / 3 - 0.55;
        g.beginPath(); g.arc(w / 2, 138, 34, a0, a1); g.stroke();
      }
      g.fillStyle = '#e8704e';
      for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * TAU / 3 + 0.25 + TAU / 3 - 0.55; g.beginPath(); g.arc(w / 2 + Math.cos(a) * 34, 138 + Math.sin(a) * 34, 8, 0, TAU); g.fill(); }
      label(g, 'RECYCLE', w / 2, 196, '900 26px ' + SANS, '#2f88a8', 'center', 'middle');
    });

    /* ---------- handwritten name tag (masking tape) ---------- */
    region(c, 'nameTag', (g, w, h) => {
      g.save();
      g.beginPath();
      g.moveTo(10, 24); g.lineTo(w - 18, 18); g.lineTo(w - 8, 58); g.lineTo(w - 16, 168); g.lineTo(16, 174); g.lineTo(6, 134); g.closePath();
      g.fillStyle = 'rgba(250,243,219,0.97)'; g.fill();
      g.clip();
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, 30, w, 16);
      g.strokeStyle = 'rgba(80,120,130,0.28)'; g.lineWidth = 2; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(22, 84); g.lineTo(w - 24, 80); g.stroke(); g.setLineDash([]);
      label(g, '潮見高校 吹奏楽部', 224, 68, '700 46px ' + HAND, '#2b4852', 'center', 'middle');
      label(g, '2年A組　水野 葵', 214, 128, '700 30px ' + HAND, '#48666d', 'center', 'middle');
      label(g, '♪', w - 44, 130, '700 38px ' + HAND, '#e0704f', 'center', 'middle');
      g.restore();
      g.strokeStyle = 'rgba(130,110,80,0.35)'; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(12, 25); g.lineTo(w - 18, 19); g.lineTo(w - 9, 58); g.stroke();
    });

    /* ---------- round SEA BREEZE sticker ---------- */
    region(c, 'seaBreeze', (g, w, h) => {
      g.save(); g.beginPath(); g.arc(120, 120, 110, 0, TAU); g.clip();
      const gr = g.createLinearGradient(0, 0, 0, 240); gr.addColorStop(0, '#8fdedd'); gr.addColorStop(0.58, '#55b7c6'); gr.addColorStop(1, '#2f8fae');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffd58a'; g.beginPath(); g.arc(170, 74, 34, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,245,215,0.9)'; g.lineWidth = 7; g.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        g.beginPath(); g.moveTo(22, 160 + i * 22); g.bezierCurveTo(52, 144 + i * 22, 76, 176 + i * 22, 108, 160 + i * 22); g.bezierCurveTo(140, 144 + i * 22, 164, 176 + i * 22, 198, 160 + i * 22); g.stroke();
      }
      label(g, 'SEA', 112, 108, '900 58px ' + ROUND, '#fffaf0', 'center', 'middle');
      label(g, 'BREEZE', 120, 152, '900 46px ' + ROUND, '#fffaf0', 'center', 'middle');
      label(g, '潮見港', 120, 196, '800 24px ' + SANS, '#fff2cf', 'center', 'middle');
      g.restore();
      g.strokeStyle = '#fbf6e6'; g.lineWidth = 9; g.beginPath(); g.arc(120, 120, 109, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(47,120,140,0.6)'; g.lineWidth = 2.5; g.beginPath(); g.arc(120, 120, 101, 0, TAU); g.stroke();
    });

    /* ---------- round sun + music-note sticker ---------- */
    region(c, 'sunMusic', (g, w, h) => {
      g.fillStyle = '#fbe9ae'; g.beginPath(); g.arc(100, 100, 94, 0, TAU); g.fill();
      g.strokeStyle = '#e98a55'; g.lineWidth = 8; g.beginPath(); g.arc(100, 100, 90, 0, TAU); g.stroke();
      g.fillStyle = '#f4b64d'; g.beginPath(); g.arc(100, 100, 48, 0, TAU); g.fill();
      g.strokeStyle = '#f0a63e'; g.lineWidth = 7; g.lineCap = 'round';
      for (let i = 0; i < 12; i++) { const a = i * TAU / 12; g.beginPath(); g.moveTo(100 + Math.cos(a) * 56, 100 + Math.sin(a) * 56); g.lineTo(100 + Math.cos(a) * 70, 100 + Math.sin(a) * 70); g.stroke(); }
      label(g, '♪', 101, 104, '900 64px ' + ROUND, '#fffdf3', 'center', 'middle');
      label(g, 'HAPPY DAY', 100, 172, '900 19px ' + SANS, '#c96b45', 'center', 'middle');
    });

    /* ---------- FRAGILE label ---------- */
    region(c, 'fragile', (g, w, h) => {
      g.fillStyle = '#fbf4df'; roundRect(g, 5, 5, w - 10, h - 10, 10); g.fill();
      g.strokeStyle = '#d95f43'; g.lineWidth = 7; roundRect(g, 11, 11, w - 22, h - 22, 7); g.stroke();
      label(g, 'FRAGILE', w / 2, 54, '900 48px ' + SANS, '#c94e37', 'center', 'middle');
      label(g, '取扱注意', w / 2, 102, '900 31px ' + SANS, '#35565e', 'center', 'middle');
      // up arrows
      g.fillStyle = '#d95f43';
      for (const ax of [44, 70]) { g.beginPath(); g.moveTo(ax, 118); g.lineTo(ax + 11, 132); g.lineTo(ax + 4, 132); g.lineTo(ax + 4, 148); g.lineTo(ax - 4, 148); g.lineTo(ax - 4, 132); g.lineTo(ax - 11, 132); g.closePath(); g.fill(); }
      // wine glass
      g.strokeStyle = '#35565e'; g.lineWidth = 5; g.beginPath(); g.moveTo(202, 118); g.quadraticCurveTo(200, 136, 214, 136); g.quadraticCurveTo(228, 136, 226, 118); g.stroke();
      g.beginPath(); g.moveTo(214, 136); g.lineTo(214, 148); g.moveTo(203, 148); g.lineTo(225, 148); g.stroke();
    });

    /* ---------- little round fish badge sticker ---------- */
    region(c, 'fishBadge', (g, w, h) => {
      g.fillStyle = '#fbf6e8'; g.beginPath(); g.arc(100, 100, 94, 0, TAU); g.fill();
      g.fillStyle = '#3a97b3'; g.beginPath(); g.arc(100, 100, 82, 0, TAU); g.fill();
      g.setLineDash([7, 9]); g.strokeStyle = 'rgba(255,248,228,0.8)'; g.lineWidth = 4; g.beginPath(); g.arc(100, 100, 72, 0, TAU); g.stroke(); g.setLineDash([]);
      drawFishIcon(g, 100, 84, 0.92, '#fff6dd', '#ffd9a0', '#f2905f');
      label(g, '潮見港', 100, 148, '900 32px ' + SANS, '#fff6df', 'center', 'middle');
    });

    /* ---------- hanging "つめた〜い" tag under the awning ---------- */
    region(c, 'coldTag', (g, w, h) => {
      g.fillStyle = '#fff8e3'; roundRect(g, 16, 26, 268, 196, 92); g.fill();
      g.strokeStyle = '#e3603f'; g.lineWidth = 12; roundRect(g, 23, 33, 254, 182, 86); g.stroke();
      g.strokeStyle = '#8dd3d4'; g.lineWidth = 4; roundRect(g, 37, 47, 226, 154, 72); g.stroke();
      label(g, 'つめた〜い', 150, 112, '900 54px ' + ROUND, '#d94f36', 'center', 'middle');
      label(g, 'ICE COLD · 潮風サイダー', 150, 166, '800 22px ' + SANS, '#2f7e94', 'center', 'middle');
      // snow dots
      g.fillStyle = '#7ecdd2';
      for (const [dx, dy] of [[58, 62], [242, 64], [82, 190], [220, 186]]) { g.beginPath(); g.arc(dx, dy, 6, 0, TAU); g.fill(); }
      g.fillStyle = '#e6d7b6'; g.beginPath(); g.arc(150, 34, 11, 0, TAU); g.fill();
      g.fillStyle = '#7a6a50'; g.beginPath(); g.arc(150, 34, 6, 0, TAU); g.fill();
      chips(g, w, h, rng, 12, 0.3, 1, 4);
    });

    /* ---------- 100円 round badge ---------- */
    region(c, 'hotTag', (g, w, h) => {
      g.fillStyle = '#f6c64b'; g.beginPath(); g.arc(110, 80, 74, 0, TAU); g.fill();
      g.strokeStyle = '#e3603f'; g.lineWidth = 9; g.beginPath(); g.arc(110, 80, 70, 0, TAU); g.stroke();
      g.strokeStyle = '#fff6dc'; g.lineWidth = 4; g.beginPath(); g.arc(110, 80, 58, 0, TAU); g.stroke();
      label(g, '100', 100, 76, '900 52px ' + ROUND, '#a8432c', 'center', 'middle');
      label(g, '円', 150, 88, '900 32px ' + SANS, '#a8432c', 'center', 'middle');
      label(g, 'SODA', 110, 120, '900 20px ' + SANS, '#a8432c', 'center', 'middle');
    });

    /* ---------- soft contact blob (dark teal, additive-free) ---------- */
    region(c, 'blob', (g, w, h) => {
      const gr = g.createRadialGradient(160, 160, 6, 160, 160, 154);
      gr.addColorStop(0, 'rgba(16,46,54,0.62)'); gr.addColorStop(0.35, 'rgba(18,52,60,0.52)'); gr.addColorStop(0.68, 'rgba(22,58,66,0.24)'); gr.addColorStop(1, 'rgba(28,64,72,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });

    /* ---------- soft foam / spray ---------- */
    region(c, 'foam', (g, w, h) => {
      const rr = mulberry32(33);
      for (let i = 0; i < 34; i++) {
        const t = i / 34, a = t * TAU + rr() * 0.5, rad = 68 + rr() * 38;
        const px = 210 + Math.cos(a) * rad * 1.45, py = 130 + Math.sin(a) * rad * 0.72;
        const r = 12 + rr() * 22;
        const gr = g.createRadialGradient(px, py, 0, px, py, r);
        gr.addColorStop(0, 'rgba(255,254,244,0.85)'); gr.addColorStop(0.55, 'rgba(244,255,250,0.4)'); gr.addColorStop(1, 'rgba(240,255,250,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill();
      }
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 10; i++) { const px = 80 + rr() * 260, py = 70 + rr() * 120, r = 8 + rr() * 14; const gr = g.createRadialGradient(px, py, 0, px, py, r); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill(); }
      g.globalCompositeOperation = 'source-over';
    });

    /* ---------- wet skid / drag streaks for the slipway ---------- */
    region(c, 'skid', (g, w, h) => {
      const rr = mulberry32(51);
      g.lineCap = 'round';
      for (let lane = 0; lane < 2; lane++) {
        const baseX = 88 + lane * 118;
        for (let k = 0; k < 7; k++) {
          g.strokeStyle = 'rgba(38,72,76,' + (0.13 + rr() * 0.13) + ')';
          g.lineWidth = 14 + rr() * 16;
          g.beginPath();
          let xx = baseX + (rr() - 0.5) * 22;
          g.moveTo(xx, 12);
          for (let y = 40; y <= 330; y += 34) { xx += (rr() - 0.5) * 20 + Math.sin(y * 0.03 + lane) * 5; g.lineTo(xx, y); }
          g.stroke();
        }
        // pale wet highlight glints
        for (let k = 0; k < 5; k++) {
          g.strokeStyle = 'rgba(232,250,246,' + (0.2 + rr() * 0.2) + ')';
          g.lineWidth = 3 + rr() * 4;
          const gx = baseX + (rr() - 0.5) * 30, gy = 30 + rr() * 250;
          g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + (rr() - 0.5) * 20, gy + 34 + rr() * 26); g.stroke();
        }
      }
    });

    /* ---------- worn stencil "SLIP 2 / 潮見港" for the ramp ---------- */
    region(c, 'slipMark', (g, w, h) => {
      g.save();
      g.fillStyle = 'rgba(248,244,228,0.9)';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 120px ' + SANS; g.fillText('SLIP 2', 210, 110);
      g.font = '900 40px ' + SANS; g.fillText('潮見港 スリップ', 210, 206);
      g.strokeStyle = 'rgba(248,244,228,0.85)'; g.lineWidth = 8; g.beginPath(); g.moveTo(40, 158); g.lineTo(380, 158); g.stroke();
      g.restore();
      const rr = mulberry32(88);
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 240; i++) { g.globalAlpha = 0.35 + rr() * 0.6; g.beginPath(); g.ellipse(rr() * w, rr() * h, 1 + rr() * 7, 1 + rr() * 3, rr() * 3, 0, TAU); g.fill(); }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    });

    /* ---------- brass winch plate ---------- */
    region(c, 'winchPlate', (g, w, h) => {
      g.fillStyle = '#ecd9aa'; roundRect(g, 4, 4, w - 8, h - 8, 16); g.fill();
      g.strokeStyle = '#9a7c48'; g.lineWidth = 6; roundRect(g, 11, 11, w - 22, h - 22, 11); g.stroke();
      g.fillStyle = '#7c6236';
      for (const [x, y] of [[28, 28], [w - 28, 28], [28, h - 28], [w - 28, h - 28]]) { g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill(); }
      label(g, '巻上 0.5t', w / 2, 72, '900 46px ' + SANS, '#5a4428', 'center', 'middle');
      label(g, 'HAND WINCH · 潮見港', w / 2, 128, '800 22px ' + SANS, '#7c6236', 'center', 'middle');
      chips(g, w, h, rng, 22, 0.45, 1, 5);
    });

    /* ---------- pickup flap + coin labels ---------- */
    region(c, 'pickupLabel', (g, w, h) => {
      g.fillStyle = 'rgba(240,235,214,0.92)'; roundRect(g, 4, 18, w - 8, h - 36, 14); g.fill();
      label(g, '取出口', 84, 50, '900 34px ' + SANS, '#2c5862', 'center', 'middle');
      label(g, 'PUSH', w - 72, 51, '900 30px ' + SANS, '#d9603f', 'center', 'middle');
    });
    region(c, 'coinLabel', (g, w, h) => {
      g.fillStyle = 'rgba(28,58,64,0.9)'; roundRect(g, 26, 26, w - 52, h - 52, 10); g.fill();
      label(g, '¥120', w / 2, h / 2 + 2, '900 46px ' + '"Courier New", monospace', '#ffd27a', 'center', 'middle');
      label(g, 'COIN', 34, 54, '800 16px ' + SANS, '#9fe1d8', 'left', 'middle');
    });

    /* ---------- dropped concert programme (micro-story by the cases) ---------- */
    region(c, 'program', (g, w, h) => {
      g.fillStyle = '#fbf4e2'; roundRect(g, 4, 4, w - 8, h - 8, 8); g.fill();
      g.strokeStyle = '#e7c67c'; g.lineWidth = 4; g.strokeRect(14, 14, w - 28, h - 28);
      g.fillStyle = '#e8704f'; g.beginPath(); g.arc(66, 66, 34, 0, TAU); g.fill();
      g.fillStyle = '#ffd58a'; g.beginPath(); g.arc(66, 66, 22, 0, TAU); g.fill();
      label(g, '♪', 66, 68, '900 32px ' + ROUND, '#fff8e8', 'center', 'middle');
      label(g, '第12回 定期演奏会', 190, 62, '900 26px ' + SERIF, '#2a4e58', 'center', 'middle');
      label(g, '潮見高校 吹奏楽部', 190, 98, '700 24px ' + SANS, '#3c6d78', 'center', 'middle');
      g.strokeStyle = '#3c8998'; g.lineWidth = 5; g.lineCap = 'round';
      for (let i = 0; i < 2; i++) { g.beginPath(); g.moveTo(34, 148 + i * 20); g.bezierCurveTo(54, 136 + i * 20, 72, 160 + i * 20, 94, 148 + i * 20); g.bezierCurveTo(116, 136 + i * 20, 134, 160 + i * 20, 156, 148 + i * 20); g.stroke(); }
      label(g, '雨の日も、音は晴れる。', 234, 150, '700 19px ' + HAND, '#d0603f', 'center', 'middle');
      label(g, '潮見港 特設会場  ·  14:00', 224, 184, '800 16px ' + SANS, '#54727a', 'center', 'middle');
    });
  }, { wrap: false });
  return tex;
}

/* ============================================================================
 *  DEDICATED TEXTURES  (signs, vending, buoy band, nets)
 * ============================================================================ */

function makeSoftTex(size, cx, cy, r, stops) { /* unused helper kept minimal */ }

function buildHarborSignTexture() {
  return makeCanvasTexture(1024, 512, (c, w, h) => {
    const rng = mulberry32(5501);
    // aged cream board with plank seams & water stains
    c.fillStyle = '#efe3c7'; c.fillRect(0, 0, w, h);
    for (let p = 0; p < 4; p++) {
      const y = p * 128;
      c.fillStyle = p % 2 ? 'rgba(255,250,232,0.22)' : 'rgba(176,150,104,0.08)'; c.fillRect(0, y, w, 128);
      c.strokeStyle = 'rgba(112,86,58,0.36)'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, y + 0.5); c.lineTo(w, y + 0.5); c.stroke();
      c.strokeStyle = 'rgba(255,250,235,0.35)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, y + 4); c.lineTo(w, y + 4); c.stroke();
      // wood grain
      for (let k = 0; k < 9; k++) {
        c.strokeStyle = 'rgba(140,108,72,' + (0.05 + rng() * 0.08) + ')'; c.lineWidth = 1.5 + rng() * 2;
        c.beginPath(); const yy = y + 14 + rng() * 100;
        c.moveTo(0, yy); c.bezierCurveTo(280, yy + (rng() - 0.5) * 16, 680, yy + (rng() - 0.5) * 18, w, yy + (rng() - 0.5) * 10); c.stroke();
      }
    }
    // dark teal painted frame
    c.strokeStyle = '#3e6c72'; c.lineWidth = 26; c.strokeRect(0, 0, w, h);
    c.strokeStyle = '#2c5158'; c.lineWidth = 5; c.strokeRect(15, 15, w - 30, h - 30);
    c.strokeStyle = 'rgba(240,227,198,0.65)'; c.lineWidth = 3; c.strokeRect(28, 28, w - 56, h - 56);
    // flaking on frame
    c.save(); for (let i = 0; i < 90; i++) {
      const edge = Math.floor(rng() * 4);
      let x = 0, y = 0;
      if (edge === 0) { x = 8 + rng() * (w - 16); y = 4 + rng() * 20; } else if (edge === 1) { x = 8 + rng() * (w - 16); y = h - 24 + rng() * 20; }
      else if (edge === 2) { x = 4 + rng() * 20; y = 8 + rng() * (h - 16); } else { x = w - 24 + rng() * 20; y = 8 + rng() * (h - 16); }
      c.fillStyle = rng() > 0.5 ? 'rgba(239,227,199,0.75)' : 'rgba(140,100,68,0.65)';
      c.beginPath(); c.ellipse(x, y, 2 + rng() * 9, 1 + rng() * 5, rng() * 3, 0, TAU); c.fill();
    } c.restore();

    // soft watercolour aging
    c.save();
    watercolorBlotches(c, 80, 60, 900, 430, rng, ['#c7b78f', '#d7c7a2', '#9bb6a8', '#b9cbb8'], 26, 0.075);
    c.restore();

    // ---- emblem: rising sun over three waves ----
    const ex = 122, ey = 204;
    c.save();
    c.fillStyle = 'rgba(233,126,82,0.92)'; c.beginPath(); c.arc(ex, ey, 56, 0, TAU); c.fill();
    c.fillStyle = '#f5c769'; c.beginPath(); c.arc(ex, ey, 42, 0, TAU); c.fill();
    c.fillStyle = '#ef8a5f'; c.beginPath(); c.arc(ex, ey, 30, 0, TAU); c.fill();
    c.strokeStyle = '#d8704c'; c.lineWidth = 8; c.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + i * Math.PI / 8;
      c.beginPath(); c.moveTo(ex + Math.cos(a) * 68, ey + Math.sin(a) * 68); c.lineTo(ex + Math.cos(a) * 88, ey + Math.sin(a) * 88); c.stroke();
    }
    // waves blocking lower sun
    c.fillStyle = '#efe3c7'; c.beginPath(); c.arc(ex, ey + 46, 68, 0, TAU); c.fill();
    c.strokeStyle = '#2f7f94'; c.lineWidth = 11;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      const yy = 244 + i * 25;
      c.moveTo(34, yy);
      c.bezierCurveTo(62, yy - 20, 86, yy + 18, 116, yy);
      c.bezierCurveTo(144, yy - 18, 166, yy + 16, 194, yy);
      c.bezierCurveTo(206, yy - 8, 214, yy - 4, 220, yy);
      c.stroke();
    }
    c.restore();

    // ---- main kanji 潮見港 ----
    c.save();
    c.textBaseline = 'alphabetic';
    c.font = '700 200px ' + SERIF;
    const glyphs = ['潮', '見', '港'];
    const gx = [318, 548, 778];
    // carved shadow
    c.fillStyle = 'rgba(214,194,154,0.9)';
    for (let i = 0; i < 3; i++) c.fillText(glyphs[i], gx[i] - 4 + 4, 268 + 5);
    c.fillStyle = '#234b55';
    for (let i = 0; i < 3; i++) c.fillText(glyphs[i], gx[i] - 4, 268);
    // subtle paint highlights
    c.strokeStyle = 'rgba(255,250,230,0.28)'; c.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) c.strokeText(glyphs[i], gx[i] - 4, 268);
    c.restore();

    // double rule + roman
    c.strokeStyle = '#3d6d73'; c.lineWidth = 5; c.beginPath(); c.moveTo(306, 310); c.lineTo(950, 310); c.stroke();
    c.strokeStyle = 'rgba(61,109,115,0.55)'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(306, 320); c.lineTo(950, 320); c.stroke();

    c.fillStyle = '#2f5b63'; c.font = '800 62px ' + SANS; c.textBaseline = 'middle'; c.textAlign = 'left';
    leftTracked(c, 'SHIOMI PORT', 308, 372, 13);
    c.fillStyle = '#c26345'; c.font = '800 27px ' + SANS;
    leftTracked(c, '潮見町漁業協同組合  ·  EST. 1952', 310, 428, 3.2);
    c.fillStyle = 'rgba(47,91,99,0.8)'; c.font = '700 22px ' + SANS;
    leftTracked(c, 'SHIOMI FISHING HARBOR', 310, 462, 4);

    // small red hanko seal, bottom-right
    c.save(); c.translate(940, 415); c.rotate(-0.06);
    c.fillStyle = '#c95a42'; roundRect(c, -34, -34, 68, 68, 9); c.fill();
    c.strokeStyle = 'rgba(255,244,224,0.85)'; c.lineWidth = 3; roundRect(c, -27, -27, 54, 54, 6); c.stroke();
    c.fillStyle = '#fff3df'; c.font = '900 25px ' + SERIF; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('潮', 0, -12); c.fillText('見', 0, 14);
    c.restore();

    // weather wear: scuffs, salt bloom, paint chips, moss + rust
    c.save();
    for (let i = 0; i < 150; i++) {
      const x = 20 + rng() * (w - 40), y = 20 + rng() * (h - 40);
      c.fillStyle = rng() > 0.45 ? 'rgba(246,239,220,' + (0.12 + rng() * 0.3) + ')' : 'rgba(144,112,78,' + (0.1 + rng() * 0.24) + ')';
      c.beginPath(); c.ellipse(x, y, 1 + rng() * 9, 1 + rng() * 4, rng() * 3, 0, TAU); c.fill();
    }
    // flakes near bottom
    for (let i = 0; i < 26; i++) {
      const x = 30 + rng() * (w - 60), y = h - 24 - rng() * 30;
      c.fillStyle = 'rgba(160,128,90,' + (0.25 + rng() * 0.3) + ')';
      c.beginPath(); c.ellipse(x, y, 3 + rng() * 12, 2 + rng() * 5, rng() * 3, 0, TAU); c.fill();
    }
    // green algae bloom in bottom-left & right corners
    for (const [bx, by, br] of [[64, 468, 74], [952, 456, 60], [300, 488, 50]]) {
      const gr = c.createRadialGradient(bx, by, 4, bx, by, br);
      gr.addColorStop(0, 'rgba(104,146,116,0.42)'); gr.addColorStop(0.6, 'rgba(128,164,132,0.24)'); gr.addColorStop(1, 'rgba(140,170,140,0)');
      c.fillStyle = gr; c.fillRect(bx - br, by - br, br * 2, br * 2);
    }
    c.restore();
    // rust drips from the top rail
    rustDrip(c, 200, 26, 90, 7, rng, 0.5); rustDrip(c, 690, 26, 120, 8, rng, 0.46); rustDrip(c, 890, 26, 70, 6, rng, 0.42);
    rustDrip(c, 68, 60, 130, 7, rng, 0.42); rustDrip(c, 968, 100, 150, 8, rng, 0.45);
    // nail heads
    for (const [nx, ny] of [[40, 40], [w - 40, 40], [40, h - 40], [w - 40, h - 40], [40, 250], [w - 40, 250]]) {
      c.fillStyle = '#7a5a3e'; c.beginPath(); c.arc(nx, ny, 7, 0, TAU); c.fill();
      c.fillStyle = '#c08a5a'; c.beginPath(); c.arc(nx - 1.5, ny - 1.5, 3, 0, TAU); c.fill();
    }
  }, { wrap: false, anisotropy: 12 });
}

function buildWarningSignTexture() {
  return makeCanvasTexture(800, 1024, (c, w, h) => {
    const rng = mulberry32(7702);
    // faded safety yellow / cream ground
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#f3d98e'); bg.addColorStop(0.55, '#efd489'); bg.addColorStop(1, '#e9cb7c');
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    watercolorBlotches(c, w, h, rng, ['#f7e3a8', '#d8bd77', '#f0d28d', '#c9b277'], 22, 0.09);
    speckle(c, w, h, rng, ['#9d8656', '#b89b5f', '#fff3c9'], 280, 0.6, 2.6, 0.1);

    // vermilion border
    c.strokeStyle = '#d4553c'; c.lineWidth = 34; c.strokeRect(17, 17, w - 34, h - 34);
    c.strokeStyle = '#f6edcb'; c.lineWidth = 9; c.strokeRect(48, 48, w - 96, h - 96);
    c.strokeStyle = 'rgba(160,64,44,0.7)'; c.lineWidth = 3; c.strokeRect(58, 58, w - 116, h - 116);

    // top micro row: 潮見港 + emblem
    c.fillStyle = '#2b5660'; c.font = '900 34px ' + SANS; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText('潮見港', 78, 96);
    c.font = '800 22px ' + SANS; c.fillStyle = '#a14a36'; leftTracked(c, 'SHIOMI PORT SAFETY', 196, 99, 3.5);
    // little wave emblem top-right
    c.strokeStyle = '#2f8398'; c.lineWidth = 6; c.lineCap = 'round';
    for (let i = 0; i < 2; i++) { c.beginPath(); c.moveTo(624, 88 + i * 14); c.bezierCurveTo(642, 76 + i * 14, 656, 98 + i * 14, 674, 88 + i * 14); c.bezierCurveTo(692, 78 + i * 14, 706, 98 + i * 14, 726, 88 + i * 14); c.stroke(); }
    c.fillStyle = '#e8704e'; c.beginPath(); c.arc(636, 68, 14, 0, TAU); c.fill();

    // giant 注意 (vermilion) and 落水 (ink)
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = 'rgba(255,244,214,0.85)';
    c.font = '900 240px ' + SANS;
    c.fillText('注', 222 + 5, 240 + 8); c.fillText('意', 578 + 5, 240 + 8);
    c.fillStyle = '#c9432e';
    c.fillText('注', 222, 240); c.fillText('意', 578, 240);
    c.fillStyle = 'rgba(20,48,56,0.22)';
    c.fillText('落', 222 + 5, 474 + 8); c.fillText('水', 578 + 5, 474 + 8);
    c.fillStyle = '#203f49';
    c.fillText('落', 222, 474); c.fillText('水', 578, 474);
    // separation rule
    c.strokeStyle = 'rgba(41,80,88,0.6)'; c.lineWidth = 5; c.beginPath(); c.moveTo(80, 604); c.lineTo(720, 604); c.stroke();
    c.strokeStyle = 'rgba(41,80,88,0.32)'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(80, 614); c.lineTo(720, 614); c.stroke();

    // pictogram: person falling off a quay edge into waves (left)
    c.save(); c.translate(60, 640); c.scale(0.86, 0.86);
    // quay block
    c.fillStyle = '#2b515c'; c.beginPath(); c.moveTo(0, 96); c.lineTo(116, 96); c.lineTo(130, 76); c.lineTo(14, 76); c.closePath(); c.fill();
    c.fillStyle = '#3c6b74'; c.fillRect(10, 96, 104, 34);
    c.fillStyle = '#e8704e'; c.fillRect(12, 126, 100, 9);
    // falling figure (tilted)
    c.save(); c.translate(164, 50); c.rotate(0.62);
    c.fillStyle = '#203f49';
    c.beginPath(); c.arc(0, -34, 16, 0, TAU); c.fill(); // head
    c.lineCap = 'round'; c.strokeStyle = '#203f49'; c.lineWidth = 17;
    c.beginPath(); c.moveTo(0, -16); c.lineTo(0, 28); c.stroke(); // torso
    c.beginPath(); c.moveTo(0, -6); c.lineTo(-34, -34); c.stroke(); // arm up
    c.beginPath(); c.moveTo(0, -6); c.lineTo(36, -40); c.stroke(); // arm up
    c.beginPath(); c.moveTo(0, 28); c.lineTo(-26, 60); c.stroke();
    c.beginPath(); c.moveTo(0, 28); c.lineTo(30, 62); c.stroke();
    c.restore();
    // splash lines / waves
    c.strokeStyle = '#2f8398'; c.lineWidth = 11; c.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      c.beginPath(); c.moveTo(108, 128 + i * 28);
      c.bezierCurveTo(140, 104 + i * 28, 168, 150 + i * 28, 202, 126 + i * 28);
      c.bezierCurveTo(234, 104 + i * 28, 264, 150 + i * 28, 302, 126 + i * 28); c.stroke();
    }
    // little "!" burst
    c.fillStyle = '#d4553c'; c.font = '900 62px ' + SANS; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', 300, 22);
    c.restore();

    // DANGER / DEEP WATER (auto-fit so nothing clips against the border)
    c.textAlign = 'left'; c.textBaseline = 'middle';
    fitTracked(c, 'DANGER', 330, 690, 404, 108, 900, '#c53f2b', 2.5);
    fitTracked(c, 'DEEP WATER', 332, 766, 404, 80, 900, '#203f49', 2.5);
    c.fillStyle = '#3d6770'; c.font = '800 23px ' + SANS;
    leftTracked(c, 'TIDE · SLIPPERY EDGE', 334, 808, 2.6);

    // bottom safety band
    c.fillStyle = '#d4553c'; roundRect(c, 66, 856, w - 132, 88, 12); c.fill();
    c.fillStyle = '#fff2d6'; c.font = '900 38px ' + SANS; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('潮見港漁業協同組合  ·  足元注意', w / 2, 892);
    c.font = '800 21px ' + SANS; c.fillStyle = 'rgba(255,242,214,0.9)';
    c.textAlign = 'left';
    { const tw = 366; leftTracked(c, 'KEEP CLEAR OF THE QUAY EDGE', (w - tw) / 2, 925, 3.4); }

    // age: scuffs, sun fade, rust from bolts in corners & lower rim
    c.save();
    for (let i = 0; i < 110; i++) {
      c.fillStyle = rng() > 0.5 ? 'rgba(255,247,220,' + (0.1 + rng() * 0.25) + ')' : 'rgba(120,100,64,' + (0.08 + rng() * 0.18) + ')';
      c.beginPath(); c.ellipse(rng() * w, rng() * h, 1 + rng() * 10, 1 + rng() * 4, rng() * 3, 0, TAU); c.fill();
    }
    c.restore();
    rustDrip(c, 52, 30, 170, 10, rng, 0.55); rustDrip(c, 748, 44, 210, 11, rng, 0.5); rustDrip(c, 700, 30, 100, 8, rng, 0.42);
    rustDrip(c, 30, 600, 150, 9, rng, 0.48); rustDrip(c, 770, 620, 120, 9, rng, 0.46);
    for (const [bx, by] of [[34, 34], [w - 34, 34], [34, h - 34], [w - 34, h - 34]]) {
      c.fillStyle = '#8b5a3c'; c.beginPath(); c.arc(bx, by, 13, 0, TAU); c.fill();
      c.fillStyle = '#d3955e'; c.beginPath(); c.arc(bx - 2, by - 2, 6, 0, TAU); c.fill();
      // rust bloom around bolt
      const gr = c.createRadialGradient(bx, by, 4, bx, by, 62); gr.addColorStop(0, 'rgba(176,100,60,0.5)'); gr.addColorStop(1, 'rgba(180,110,70,0)');
      c.fillStyle = gr; c.fillRect(bx - 62, by - 62, 124, 124);
    }
    // corner bent/dirty tint
    const cg = c.createLinearGradient(0, h - 170, 0, h); cg.addColorStop(0, 'rgba(140,104,62,0)'); cg.addColorStop(1, 'rgba(110,84,52,0.34)'); c.fillStyle = cg; c.fillRect(0, h - 170, w, 170);
  }, { wrap: false, anisotropy: 12 });
}
/* ------------------------------ vending textures ------------------------------ */

function buildVendingHeaderTexture() {
  return makeCanvasTexture(1024, 256, (c, w, h) => {
    // warm glowing lightbox
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#fff6d4'); bg.addColorStop(0.5, '#fff1c2'); bg.addColorStop(1, '#ffe6a8');
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    const glow = c.createRadialGradient(430, 126, 10, 430, 126, 480);
    glow.addColorStop(0, 'rgba(255,255,238,0.9)'); glow.addColorStop(0.55, 'rgba(255,248,214,0.35)'); glow.addColorStop(1, 'rgba(255,240,190,0)');
    c.fillStyle = glow; c.fillRect(0, 0, w, h);
    // retro stripes at bottom
    c.fillStyle = 'rgba(102,206,200,0.45)'; c.fillRect(0, 214, w, 10);
    c.fillStyle = 'rgba(240,122,85,0.55)'; c.fillRect(0, 228, w, 7);
    // frame
    c.strokeStyle = '#e56646'; c.lineWidth = 12; roundRect(c, 10, 10, w - 20, h - 20, 26); c.stroke();
    c.strokeStyle = '#2c7d8b'; c.lineWidth = 4; roundRect(c, 24, 24, w - 48, h - 48, 18); c.stroke();
    // title 潮風サイダー
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.font = '900 118px ' + ROUND;
    c.fillStyle = 'rgba(232,138,82,0.9)';
    c.fillText('潮風サイダー', 54, 120);
    c.fillStyle = '#1f5c6c';
    c.fillText('潮風サイダー', 46, 110);
    c.fillStyle = 'rgba(255,255,255,0.25)';
    c.font = '900 118px ' + ROUND;
    c.fillText('潮風サイダー', 46, 108);
    // subline
    c.font = '900 26px ' + SANS; c.fillStyle = '#2f7e8f'; c.textAlign = 'left'; c.textBaseline = 'middle';
    leftTracked(c, 'SHIOMI SODA', 56, 192, 4.5);
    c.fillStyle = '#e56646'; c.font = '800 22px ' + SANS; leftTracked(c, '· 潮見港の炭酸水 · SINCE 1964', 304, 193, 2.2);
    // DRINK badge
    c.save(); c.translate(908, 126); c.rotate(-0.12);
    c.fillStyle = '#e56646'; c.beginPath(); c.arc(0, 0, 84, 0, TAU); c.fill();
    c.strokeStyle = '#fff4d4'; c.lineWidth = 7; c.beginPath(); c.arc(0, 0, 73, 0, TAU); c.stroke();
    c.fillStyle = '#fff6dc'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 45px ' + SANS; c.fillText('DRINK', 0, 2);
    c.font = '800 19px ' + SANS; c.fillText('つめた〜い', 0, 40);
    // little bubbles
    c.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [bx, by, br] of [[860, 48, 9], [876, 34, 6], [962, 190, 10], [840, 190, 6]]) { c.beginPath(); c.arc(bx, by, br, 0, TAU); c.fill(); }
    c.restore();
    // faint glass sheen streaks
    c.save(); c.globalAlpha = 0.18; c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(120, 0); c.lineTo(200, 0); c.lineTo(120, 256); c.lineTo(40, 256); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(260, 0); c.lineTo(290, 0); c.lineTo(210, 256); c.lineTo(180, 256); c.closePath(); c.fill();
    c.restore();
    // aged edge dust
    const rng = mulberry32(66); speckle(c, w, h, rng, ['#a8814f', '#c49a62', '#fffbe8'], 60, 0.6, 2.5, 0.1);
  }, { wrap: false, anisotropy: 8 });
}

function buildVendingBackTexture() {
  // display back panel: warm lit interior, shelves, price tags, tiny drink silhouettes
  return makeCanvasTexture(768, 704, (c, w, h) => {
    const rng = mulberry32(320);
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#fff8dd'); bg.addColorStop(0.45, '#ffefc4'); bg.addColorStop(1, '#f7dfae');
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    // warm central glow
    const gl = c.createRadialGradient(384, 300, 20, 384, 300, 470);
    gl.addColorStop(0, 'rgba(255,252,226,0.85)'); gl.addColorStop(0.6, 'rgba(255,244,206,0.28)'); gl.addColorStop(1, 'rgba(255,238,190,0)');
    c.fillStyle = gl; c.fillRect(0, 0, w, h);
    // header strip inside window
    c.fillStyle = 'rgba(47,126,145,0.9)'; roundRect(c, 22, 16, w - 44, 46, 12); c.fill();
    c.fillStyle = '#fff5d6'; c.font = '900 29px ' + SANS; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('潮風サイダー  ·  よく冷えてます', w / 2, 40);
    // soft decorative sun & waves
    c.fillStyle = 'rgba(246,197,107,0.4)'; c.beginPath(); c.arc(670, 120, 46, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(84,165,190,0.32)'; c.lineWidth = 7; c.lineCap = 'round';
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(40, 128 + i * 20); c.bezierCurveTo(70, 112 + i * 20, 92, 144 + i * 20, 122, 128 + i * 20); c.bezierCurveTo(152, 112 + i * 20, 174, 144 + i * 20, 204, 128 + i * 20); c.stroke(); }

    // shelves: [priceline y, tag label colors, prices]
    const shelves = [
      { y: 250, prices: ['¥120', '¥120', '¥140', '¥120', '¥120'] },
      { y: 448, prices: ['¥140', '¥130', '¥140', '¥150', '¥130'] },
      { y: 646, prices: ['¥120', '¥150', '¥120', '¥120', '¥140'] },
    ];
    const xs = [84, 234, 384, 534, 684];
    // shelf backing bands
    for (const s of shelves) {
      c.fillStyle = 'rgba(90,150,160,0.28)'; c.fillRect(0, s.y - 30, w, 8);
      c.fillStyle = '#f7f0dc'; c.fillRect(0, s.y - 22, w, 44);
      c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(0, s.y - 22, w, 6);
      c.fillStyle = 'rgba(70,105,110,0.35)'; c.fillRect(0, s.y + 18, w, 6);
      for (let i = 0; i < 5; i++) {
        const px = xs[i], price = s.prices[i];
        c.fillStyle = i === 2 ? '#e56646' : '#2f7e8f';
        roundRect(c, px - 44, s.y - 16, 88, 34, 9); c.fill();
        c.fillStyle = i === 2 ? '#fff7e2' : '#fff7e2';
        c.font = '900 25px "Courier New", monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(price, px, s.y + 2);
        if (i === 2) { c.fillStyle = '#f6c64b'; c.font = '900 15px ' + SANS; c.fillText('おすすめ', px, s.y + 30 - 52); }
      }
    }
    // big vertical "つめた〜い" stamp on the right edge
    c.save(); c.translate(730, 380); c.rotate(Math.PI / 2);
    c.fillStyle = 'rgba(47,126,145,0.5)'; c.font = '900 40px ' + ROUND; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('つめた〜い', 0, 0);
    c.restore();
    // background row of pale bottles silhouettes behind the 3D stock
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 8; i++) {
        const px = 40 + i * 98 + (r % 2) * 22, baseY = 652 - r * 198;
        c.fillStyle = ['rgba(84,170,180,0.22)', 'rgba(232,126,88,0.2)', 'rgba(244,200,110,0.26)'][r];
        roundRect(c, px - 18, baseY - 88, 36, 88, 10); c.fill();
        c.fillRect(px - 7, baseY - 108, 14, 26);
      }
    }
    // glass sheen
    c.save(); c.globalAlpha = 0.13; c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(60, 0); c.lineTo(150, 0); c.lineTo(40, h); c.lineTo(-50, h); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(210, 0); c.lineTo(244, 0); c.lineTo(134, h); c.lineTo(100, h); c.closePath(); c.fill();
    c.restore();
    // corner vignette & small rust at bottom corners
    const vg = c.createLinearGradient(0, h - 120, 0, h); vg.addColorStop(0, 'rgba(130,92,54,0)'); vg.addColorStop(1, 'rgba(130,92,54,0.3)'); c.fillStyle = vg; c.fillRect(0, h - 120, w, 120);
    speckle(c, w, h, rng, ['#8e6a44', '#b78e5a'], 50, 0.6, 2.4, 0.12);
  }, { wrap: false, anisotropy: 8 });
}

function buildVendingSideTexture() {
  return makeCanvasTexture(512, 896, (c, w, h) => {
    const rng = mulberry32(414);
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#f3f0d9'); bg.addColorStop(0.35, '#e6efe0'); bg.addColorStop(0.75, '#cfe9e0'); bg.addColorStop(1, '#b7ded8');
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    // panel border + seam
    c.strokeStyle = '#467f88'; c.lineWidth = 14; roundRect(c, 12, 12, w - 24, h - 24, 26); c.stroke();
    c.strokeStyle = 'rgba(255,250,230,0.6)'; c.lineWidth = 4; roundRect(c, 26, 26, w - 52, h - 52, 18); c.stroke();
    // faded retro wave bands
    c.save(); c.beginPath(); c.rect(30, 30, w - 60, h - 60); c.clip();
    for (let i = 0; i < 5; i++) {
      c.fillStyle = i % 2 ? 'rgba(102,203,201,0.45)' : 'rgba(246,232,190,0.55)';
      c.beginPath(); c.moveTo(0, 640 + i * 46);
      c.bezierCurveTo(140, 600 + i * 46, 300, 690 + i * 46, 512, 634 + i * 46);
      c.lineTo(512, 896); c.lineTo(0, 896); c.closePath(); c.fill();
    }
    c.restore();
    // sun
    c.fillStyle = 'rgba(243,176,86,0.9)'; c.beginPath(); c.arc(392, 128, 62, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,224,150,0.9)'; c.beginPath(); c.arc(392, 128, 42, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(232,140,80,0.85)'; c.lineWidth = 7; c.lineCap = 'round';
    for (let i = 0; i < 8; i++) { const a = -2.4 + i * 0.42; c.beginPath(); c.moveTo(392 + Math.cos(a) * 74, 128 + Math.sin(a) * 74); c.lineTo(392 + Math.cos(a) * 94, 128 + Math.sin(a) * 94); c.stroke(); }
    // vertical title 潮風サイダー
    c.save(); c.translate(112, 250); c.textAlign = 'center'; c.textBaseline = 'middle';
    const chars = ['潮', '風', 'サ', 'イ', 'ダ', 'ー'];
    for (let i = 0; i < chars.length; i++) {
      c.font = '900 78px ' + ROUND;
      c.fillStyle = 'rgba(240,150,90,0.85)'; c.fillText(chars[i], 4, i * 82 + 4);
      c.fillStyle = '#1f5c6c'; c.fillText(chars[i], 0, i * 82);
    }
    c.restore();
    // big soda bottle illustration
    c.save(); c.translate(354, 430);
    // bottle body (aqua glass)
    const bodyG = c.createLinearGradient(-60, 0, 70, 0);
    bodyG.addColorStop(0, '#a8e5df'); bodyG.addColorStop(0.45, '#7fd4d2'); bodyG.addColorStop(1, '#4aaab7');
    c.fillStyle = bodyG;
    c.beginPath(); c.moveTo(-30, -170); c.lineTo(30, -170); c.lineTo(32, -104); c.quadraticCurveTo(78, -70, 74, -8); c.lineTo(74, 132); c.quadraticCurveTo(74, 170, 40, 174); c.lineTo(-40, 174); c.quadraticCurveTo(-74, 170, -74, 132); c.lineTo(-74, -8); c.quadraticCurveTo(-78, -70, -32, -104); c.closePath(); c.fill();
    c.strokeStyle = '#2f7f8e'; c.lineWidth = 7; c.stroke();
    // cap
    c.fillStyle = '#e56646'; roundRect(c, -32, -204, 64, 40, 10); c.fill();
    c.strokeStyle = '#b4492e'; c.lineWidth = 4; roundRect(c, -32, -204, 64, 40, 10); c.stroke();
    for (let i = 0; i < 4; i++) { c.strokeStyle = 'rgba(180,70,45,0.6)'; c.lineWidth = 3; c.beginPath(); c.moveTo(-20 + i * 12, -200); c.lineTo(-20 + i * 12, -168); c.stroke(); }
    // bubbles
    c.fillStyle = 'rgba(255,255,255,0.75)';
    for (const [bx, by, br] of [[-42, 60, 9], [28, 96, 7], [-20, 130, 6], [44, 30, 8], [-50, -30, 6], [20, -88, 5]]) { c.beginPath(); c.arc(bx, by, br, 0, TAU); c.fill(); }
    // cream label
    c.fillStyle = '#fbf2d9'; roundRect(c, -70, 10, 140, 104, 12); c.fill();
    c.strokeStyle = '#e56646'; c.lineWidth = 5; roundRect(c, -62, 18, 124, 88, 8); c.stroke();
    c.fillStyle = '#1f5c6c'; c.font = '900 40px ' + ROUND; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('潮風', 0, 46); c.font = '900 25px ' + SANS; c.fillStyle = '#e56646'; c.fillText('SODA', 0, 82);
    // highlight streak
    c.fillStyle = 'rgba(255,255,255,0.55)'; roundRect(c, -56, -60, 14, 150, 7); c.fill();
    // splash drops
    c.fillStyle = 'rgba(160,230,225,0.9)';
    for (const [dx, dy, dr] of [[-100, 128, 9], [-112, 156, 6], [94, 140, 7], [106, 112, 5]]) { c.beginPath(); c.arc(dx, dy, dr, 0, TAU); c.fill(); }
    c.restore();

    // captions
    c.textBaseline = 'middle';
    c.fillStyle = '#235c68'; c.font = '900 38px ' + SANS; centerTracked(c, 'SHIOMI SODA', 256, 692, 7);
    c.fillStyle = '#d9603f'; c.font = '800 25px ' + SANS; centerTracked(c, '潮見港の炭酸水  ·  SINCE 1964', 256, 736, 2.4);

    // age & rust
    watercolorBlotches(c, w, h, rng, ['#b6935d', '#d3b07a', '#8fae9e'], 14, 0.08);
    speckle(c, w, h, rng, ['#87623f', '#a98158', '#fff5dc'], 120, 0.6, 2.6, 0.12);
    rustDrip(c, 44, 26, 200, 9, rng, 0.5); rustDrip(c, 474, 34, 150, 8, rng, 0.46);
    // heavy rust along the bottom
    for (let i = 0; i < 26; i++) {
      const x = 14 + rng() * (w - 28), y = h - 10 - rng() * 46, r = 8 + rng() * 26;
      const gr = c.createRadialGradient(x, y, 1, x, y, r);
      gr.addColorStop(0, 'rgba(150,84,50,0.8)'); gr.addColorStop(0.6, 'rgba(176,102,62,0.45)'); gr.addColorStop(1, 'rgba(180,110,70,0)');
      c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    rustDrip(c, 70, h - 96, 80, 11, rng, 0.5); rustDrip(c, 430, h - 110, 90, 12, rng, 0.48);
    // bolts at corners
    for (const [bx, by] of [[32, 32], [w - 32, 32], [32, h - 32], [w - 32, h - 32]]) {
      c.fillStyle = '#7c6242'; c.beginPath(); c.arc(bx, by, 9, 0, TAU); c.fill();
      c.fillStyle = '#d8c79c'; c.beginPath(); c.arc(bx - 2, by - 2, 4, 0, TAU); c.fill();
    }
    // worn scuffs
    for (let i = 0; i < 18; i++) { c.strokeStyle = 'rgba(255,250,235,' + (0.08 + rng() * 0.14) + ')'; c.lineWidth = 1.5 + rng() * 3; c.beginPath(); const x = 30 + rng() * 420, y = 60 + rng() * 790; c.moveTo(x, y); c.lineTo(x + 20 + rng() * 40, y + (rng() - 0.5) * 26); c.stroke(); }
  }, { wrap: false, anisotropy: 8 });
}

/* ------------------------------ buoy number bands ------------------------------ */

const BUOY_BANDS = [
  { key: '07', name: '潮見 07', base: '#ec7a54', base2: '#d9633f', ink: '#fff4de', label: '07' },
  { key: '12', name: '潮見 12', base: '#96dad4', base2: '#6fc5c5', ink: '#1e5566', label: '12' },
  { key: '03', name: '潮見 03', base: '#f0c25e', base2: '#dfa93f', ink: '#4f3c22', label: '03' },
  { key: '09', name: '潮見 09', base: '#8fd3b6', base2: '#6dbfa2', ink: '#1f5450', label: '09' },
];
function buildBuoyTexture() {
  return makeCanvasTexture(1024, 128, (c, w, h) => {
    for (let i = 0; i < 4; i++) {
      const b = BUOY_BANDS[i], ox = i * 256;
      c.save(); c.beginPath(); c.rect(ox, 0, 256, 128); c.clip(); c.translate(ox, 0);
      const g = c.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, b.base); g.addColorStop(0.72, b.base); g.addColorStop(1, b.base2);
      c.fillStyle = g; c.fillRect(0, 0, 256, 128);
      // weathered patches
      const rr = mulberry32(100 + i * 13);
      for (let k = 0; k < 16; k++) { c.fillStyle = 'rgba(255,248,228,' + (0.05 + rr() * 0.1) + ')'; c.beginPath(); c.ellipse(rr() * 256, rr() * 90, 6 + rr() * 24, 3 + rr() * 9, rr() * 3, 0, TAU); c.fill(); }
      // cream reflective band at bottom
      c.fillStyle = '#f8f0db'; c.fillRect(0, 92, 256, 36);
      c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(0, 99, 256, 5); c.fillRect(0, 114, 256, 5);
      c.fillStyle = 'rgba(60,92,96,0.3)'; c.fillRect(0, 92, 256, 3);
      // top edge trim
      c.fillStyle = 'rgba(255,247,228,0.75)'; c.fillRect(0, 0, 256, 6);
      // number twice around the band
      for (const cx of [64, 192]) {
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = '900 26px ' + SANS; c.fillStyle = b.ink; c.globalAlpha = 0.92;
        c.fillText('潮見', cx, 22);
        c.font = '900 52px ' + SANS; c.fillStyle = b.ink;
        c.fillText(b.label, cx, 64);
        c.globalAlpha = 1;
      }
      // rust-ish grime near bottom corners of the band
      for (const gx of [0, 256]) { const gr = c.createLinearGradient(gx === 0 ? 0 : 256, 0, gx === 0 ? 34 : 222, 0); gr.addColorStop(0, 'rgba(92,58,40,0.42)'); gr.addColorStop(1, 'rgba(92,58,40,0)'); c.fillStyle = gr; c.fillRect(gx === 0 ? 0 : 222, 0, 34, 128); }
      c.restore();
    }
  }, { wrap: false, anisotropy: 8 });
}

/* ------------------------------ net alpha texture ------------------------------ */

function buildNetTexture() {
  return makeCanvasTexture(512, 512, (c, w, h) => {
    const rng = mulberry32(881);
    c.clearRect(0, 0, w, h);
    c.lineCap = 'round';
    // diamond mesh, slightly irregular hand-knotted
    const step = 30;
    function diamond(dir) {
      for (let k = -h; k < w + h; k += step) {
        let prev = null;
        for (let t = 0; t <= 1.0001; t += 0.035) {
          const x = dir > 0 ? k + t * h : k + h - t * h;
          const y = t * h;
          const jx = x + (rng() - 0.5) * 3.2, jy = y + (rng() - 0.5) * 3.2;
          if (prev) {
            const clay = rng() < 0.14;
            c.strokeStyle = clay ? 'rgba(176,132,94,0.72)' : 'rgba(62,124,126,0.76)';
            c.lineWidth = 2.6 + rng() * 1.2;
            c.beginPath(); c.moveTo(prev[0], prev[1]); c.lineTo(jx, jy); c.stroke();
            // soft highlight thread
            c.strokeStyle = 'rgba(200,238,226,0.24)'; c.lineWidth = 1.1;
            c.beginPath(); c.moveTo(prev[0] - 1, prev[1] - 1); c.lineTo(jx - 1, jy - 1); c.stroke();
          }
          prev = [jx, jy];
        }
      }
    }
    diamond(1); diamond(-1);
    // knots
    for (let gy = 20; gy < h; gy += step) {
      for (let gx = 20; gx < w; gx += step) {
        const ox = (Math.round(gy / step) % 2) * (step / 2) + (rng() - 0.5) * 4;
        const x = gx + ox, y = gy + (rng() - 0.5) * 4;
        c.fillStyle = 'rgba(48,102,108,0.85)'; c.beginPath(); c.arc(x, y, 3.4 + rng() * 1.4, 0, TAU); c.fill();
        c.fillStyle = 'rgba(214,240,228,0.45)'; c.beginPath(); c.arc(x - 1, y - 1, 1.4, 0, TAU); c.fill();
      }
    }
    // thicker selvedge rope along the top
    c.strokeStyle = 'rgba(50,104,106,0.92)'; c.lineWidth = 9; c.beginPath(); c.moveTo(0, 8); c.lineTo(w, 8); c.stroke();
    c.strokeStyle = 'rgba(210,236,222,0.5)'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(0, 5); c.lineTo(w, 5); c.stroke();
    for (let x = 8; x < w; x += 15) { c.strokeStyle = 'rgba(30,80,86,0.5)'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x, 2); c.lineTo(x + 5, 15); c.stroke(); }
    // small floats / cork bits tied along top and side
    for (let i = 0; i < 5; i++) {
      const x = 40 + i * 100 + rng() * 20, y = 16 + rng() * 8;
      c.fillStyle = ['#ef8a63', '#f4c75d', '#9be0d4', '#f4ecd8'][i % 4];
      c.beginPath(); c.ellipse(x, y, 11, 8, 0.2, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(40,80,86,0.6)'; c.lineWidth = 2; c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.65)'; c.beginPath(); c.ellipse(x - 3, y - 2.5, 3.5, 2, 0.2, 0, TAU); c.fill();
    }
    // dried seaweed / twigs caught in the mesh
    for (let i = 0; i < 8; i++) {
      const x = 30 + rng() * 440, y = 60 + rng() * 360;
      c.strokeStyle = rng() > 0.5 ? 'rgba(150,136,86,0.8)' : 'rgba(94,128,96,0.75)'; c.lineWidth = 2.4 + rng() * 2;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 10 + rng() * 16, y + 8 + rng() * 10, x + 12 + rng() * 20, y + 22 + rng() * 16); c.stroke();
    }
    // torn holes
    c.globalCompositeOperation = 'destination-out';
    for (const [hx, hy, hr] of [[120, 190, 29], [338, 132, 20], [246, 330, 34], [430, 300, 24], [64, 360, 20], [300, 440, 26]]) {
      for (let k = 0; k < 12; k++) {
        const a = rng() * TAU, rr = rng() * hr * 0.75;
        const px = hx + Math.cos(a) * rr, py = hy + Math.sin(a) * rr;
        const g = c.createRadialGradient(px, py, 1, px, py, hr * (0.4 + rng() * 0.5));
        g.addColorStop(0, 'rgba(0,0,0,0.88)'); g.addColorStop(0.7, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.beginPath(); c.arc(px, py, hr, 0, TAU); c.fill();
      }
    }
    // fray the bottom & a ragged right edge: erase with noisy bites
    for (let x = 0; x < w; x += 7) {
      const bite = 26 + rng() * 56 + Math.sin(x * 0.05) * 12;
      c.fillStyle = 'rgba(0,0,0,1)';
      c.beginPath(); c.ellipse(x, h - 4 + rng() * 10, 11 + rng() * 9, bite * 0.45, 0, 0, TAU); c.fill();
    }
    for (let y = 0; y < h; y += 9) {
      const bite = 12 + rng() * 34;
      c.fillStyle = 'rgba(0,0,0,1)';
      c.beginPath(); c.ellipse(w - 2 + rng() * 8, y, bite * 0.5, 8 + rng() * 6, 0, 0, TAU); c.fill();
    }
    c.globalCompositeOperation = 'source-over';
    // loose frayed threads at the bottom edge
    for (let i = 0; i < 34; i++) {
      const x = 10 + rng() * (w - 20), y = h - 40 - rng() * 34;
      c.strokeStyle = rng() > 0.4 ? 'rgba(70,132,132,0.8)' : 'rgba(180,136,96,0.8)'; c.lineWidth = 2 + rng() * 1.4;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + (rng() - 0.5) * 24, y + 16 + rng() * 14, x + (rng() - 0.5) * 34, y + 34 + rng() * 24); c.stroke();
    }
    for (let i = 0; i < 14; i++) {
      const y = 20 + rng() * (h - 40), x = w - 20 - rng() * 34;
      c.strokeStyle = 'rgba(70,132,132,0.75)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 10 + rng() * 14, y + (rng() - 0.5) * 12, x + 22 + rng() * 18, y + (rng() - 0.5) * 20); c.stroke();
    }
  }, { wrap: false, anisotropy: 8 });
}

/* ------------------------------ shader materials ------------------------------ */

const CLOTH_VERT = /* glsl */`
  attribute vec3 aColor;
  attribute float aSway;
  attribute float aPhase;
  attribute float aKind;
  uniform float uTime;
  uniform float uGust;
  varying vec3 vColor;
  varying vec2 vUv;
  varying float vShade;
  void main() {
    vec3 p = position;
    float g = 0.55 + 0.45 * uGust;
    float along = uv.x;
    if (aKind < 0.5) {
      // pennant: free corner flutters, line edge stays tied
      float sway = aSway * g;
      p.x += (sin(uTime * 3.7 + aPhase + p.z * 2.4) * 0.080 + sin(uTime * 6.1 + aPhase * 1.7) * 0.030) * sway;
      p.z += (cos(uTime * 2.9 + aPhase + p.y * 3.2) * 0.095 + 0.045) * sway;
      p.y += sin(uTime * 4.6 + aPhase + p.x * 3.0) * 0.042 * sway;
    } else {
      // windsock: travelling ripple down the tube + slow sway
      float sway = aSway * g;
      float wave = sin(uTime * 4.1 - along * 6.5 + aPhase) * 0.070 + sin(uTime * 2.3 - along * 3.4 + aPhase * 0.7) * 0.058 + sin(uTime * 5.6 - along * 10.0) * 0.022;
      p.y += wave * sway;
      p.z += cos(uTime * 3.3 - along * 5.2 + aPhase * 0.5) * 0.060 * sway;
      p.x += sin(uTime * 1.8 + aPhase) * 0.030 * sway;
    }
    vColor = aColor;
    vUv = uv;
    vShade = 0.80 + 0.22 * (0.5 + 0.5 * sin(uTime * 2.6 + aPhase + uv.x * 5.5 + uv.y * 2.0));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const CLOTH_FRAG = /* glsl */`
  precision highp float;
  varying vec3 vColor;
  varying vec2 vUv;
  varying float vShade;
  uniform float uTime;
  void main() {
    vec3 col = vColor * vShade;
    if (!gl_FrontFacing) col *= 0.86;
    // soft warm sunlight kiss on the cloth folds
    col += vec3(0.06, 0.045, 0.02) * smoothstep(0.55, 1.0, vShade);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const NET_VERT = /* glsl */`
  attribute float aSway;
  attribute float aPhase;
  uniform float uTime;
  uniform float uGust;
  varying vec2 vUv;
  varying float vGust;
  void main() {
    vec3 p = position;
    float g = 0.55 + 0.45 * uGust;
    float s = sin(uTime * 1.25 + aPhase + position.x * 2.1 + position.y * 1.5) * 0.62
            + sin(uTime * 2.05 + aPhase * 1.9 + position.z * 2.3 + position.y * 1.1) * 0.38;
    p.x += s * 0.060 * aSway * g;
    p.z += cos(uTime * 1.05 + aPhase * 0.8 + position.y * 2.0 + position.x * 1.2) * 0.042 * aSway * g;
    p.y += sin(uTime * 1.7 + aPhase * 1.3 + position.z * 1.8) * 0.020 * aSway * g;
    vUv = uv;
    vGust = g;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const NET_FRAG = /* glsl */`
  precision highp float;
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform vec3 uTint;
  varying vec2 vUv;
  varying float vGust;
  void main() {
    vec4 t = texture2D(uMap, vUv);
    if (t.a < 0.02) discard;
    vec3 col = t.rgb * uTint;
    // a little backlit translucency: lifted teal, warm rim where sparse
    col = mix(col, col * 1.18 + vec3(0.02, 0.03, 0.025), 0.35);
    gl_FragColor = vec4(col, t.a * uOpacity);
    #include <colorspace_fragment>
  }
`;

/* ============================================================================
 *  SMALL SHARED HELPERS for hero-object builders
 * ============================================================================ */

function addSignPlane(group, tex, w, h, frame, lx, ly, lz, ry = 0, rx = 0, rz = 0, opts = {}) {
  const mat = new THREE.MeshBasicMaterial({
    map: tex, toneMapped: false, transparent: !!opts.transparent,
    opacity: opts.opacity === undefined ? 1 : opts.opacity,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: opts.depthWrite === undefined ? true : opts.depthWrite,
    alphaTest: opts.alphaTest || 0,
    ...(opts.matOpts || {}),
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  frame.matrix([lx, ly, lz], [rx, ry, rz]).decompose(m.position, m.quaternion, m.scale);
  m.userData.noOutline = true;
  if (opts.renderOrder !== undefined) m.renderOrder = opts.renderOrder;
  group.add(m);
  return m;
}

/** small glossy rain bead / water drip in the translucent "shine" batch */
function bead(batch, base, pos, r, color = '#e8fbff', squash = 0.72, stretch = null) {
  const f = new F(batch, base, pos[0], pos[1], pos[2]);
  f.sphere(r, color, 0, 0, 0, { seg: 8, rings: 6, scale: stretch || [1, squash, 1] });
}

/** little coil of rope: stacked tori with alternating highlights */
function ropeCoil(b, x, z, r = 0.16, y0 = 0.03, color = C.ropeCream, color2 = '#d9c39b', turns = 4, ry = 0) {
  const f = F.of(b, x, y0, z, ry);
  for (let i = 0; i < turns; i++) {
    const rr = r * (1 - i * 0.075), yy = 0.024 + i * 0.043;
    f.torus(rr, 0.027, i % 2 ? color2 : color, Math.sin(i * 1.7) * 0.012, yy, Math.cos(i * 2.1) * 0.012, { rot: [Math.PI / 2 + (i % 2 ? 0.06 : -0.04), 0, i * 0.6], tubularSeg: 8, radialSeg: 22 });
  }
  // loose tail
  f.tube([[r * 0.9, 0.05, 0.04], [r * 1.18, 0.035, 0.16], [r * 1.42, 0.03, 0.12], [r * 1.55, 0.03, 0.22]], 0.024, color, { segments: 12, radial: 6 });
}

/* ============================================================================
 *  A · two silver-grey instrument hard cases, set down and walked away from
 * ============================================================================ */

function buildCases(A) {
  const { toon: b, shine, decals } = A;
  const [s0, s1] = LAYOUT.docks.cases;

  /* ---------------- long rectangular case (trumpet / flute) ---------------- */
  {
    const f = F.of(b, s0.x, 0, s0.z, s0.ry);
    const sf = new F(shine, f.base);
    const d = decals;

    // rubber feet
    for (const [fx, fz] of [[-0.45, 0.15], [0.45, 0.15], [-0.45, -0.15], [0.45, -0.15]]) f.rbox(0.15, 0.04, 0.09, 0.016, '#4c6066', fx, 0.022, fz, 0, 0, 0, { seg: 1 });

    // shells: lower + dark gasket + lid
    f.rbox(1.16, 0.16, 0.46, 0.07, '#9fb0b5', 0, 0.125, 0, 0, 0, 0, { seg: 3 });
    f.rbox(1.174, 0.034, 0.474, 0.012, '#566e75', 0, 0.21, 0, 0, 0, 0, { seg: 1 });
    f.rbox(1.16, 0.17, 0.46, 0.075, '#c2ced0', 0, 0.30, 0, 0, 0, 0, { seg: 3 });
    // raised lid panel + brass nameplate
    f.rbox(0.84, 0.036, 0.33, 0.03, '#e4eae5', 0, 0.395, 0, 0, 0, 0, { seg: 2 });
    f.rbox(0.26, 0.014, 0.085, 0.02, '#e3cf9c', 0.02, 0.418, -0.08, 0, 0, 0, { seg: 2 });
    f.sphere(0.012, '#8b7445', -0.075, 0.426, -0.08); f.sphere(0.012, '#8b7445', 0.115, 0.426, -0.08);

    // soft cel highlights + shade bands
    f.rbox(1.02, 0.022, 0.026, 0.009, '#fdfffb', 0, 0.357, 0.221, 0, 0, 0, { seg: 1 });
    f.rbox(0.84, 0.04, 0.014, 0.007, '#f0f5f1', -0.05, 0.315, 0.231, 0, 0, 0, { seg: 1 });
    f.rbox(1.0, 0.03, 0.012, 0.006, '#7e9296', 0, 0.073, 0.229, 0, 0, 0, { seg: 1 });
    f.rbox(0.016, 0.125, 0.3, 0.008, '#f8fbf7', 0.578, 0.30, -0.02, 0, 0, 0, { seg: 1 });
    f.rbox(0.03, 0.115, 0.31, 0.014, '#a9b8ba', 0.576, 0.125, 0, 0, 0, 0, { seg: 2 });
    f.rbox(0.03, 0.05, 0.2, 0.012, '#8a9c9f', 0.576, 0.26, 0, 0, 0, 0, { seg: 1 });

    // ball corner guards (all 8 corners) + rivets
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      f.sphere(0.078, '#bcc8c8', sx * 0.535, 0.073, sz * 0.203, { scale: [1.1, 0.95, 0.95], seg: 12, rings: 8 });
      f.sphere(0.078, '#d3dbd8', sx * 0.535, 0.354, sz * 0.203, { scale: [1.1, 0.95, 0.95], seg: 12, rings: 8 });
      if (sz > 0) {
        f.sphere(0.016, '#6f8387', sx * 0.458, 0.362, 0.232); f.sphere(0.016, '#6f8387', sx * 0.458, 0.064, 0.232);
        sf.sphere(0.011, '#f4ffff', sx * 0.528, 0.388, 0.262, { seg: 6, rings: 4 });
      }
    }

    // latches on the hero (+Z) face
    for (const sx of [-1, 1]) {
      f.rbox(0.108, 0.1, 0.03, 0.012, '#a9b8b9', sx * 0.30, 0.214, 0.236, 0, 0, 0, { seg: 2 });
      f.rbox(0.076, 0.078, 0.034, 0.013, '#f1f3ed', sx * 0.30, 0.206, 0.248, 0, -0.14, 0, { seg: 2 });
      f.rbox(0.038, 0.012, 0.01, 0.004, '#ffffff', sx * 0.30, 0.236, 0.267, 0, 0, 0, { seg: 1 });
      f.sphere(0.014, '#53686d', sx * 0.30, 0.182, 0.266);
      f.rod([sx * 0.30 - 0.062, 0.262, 0.243], [sx * 0.30 + 0.062, 0.262, 0.243], 0.011, 0.011, '#7f9396', { seg: 8 });
    }
    // hinges on the back
    for (const hx of [-0.33, 0, 0.33]) f.rbox(0.15, 0.062, 0.03, 0.012, '#b3c0c0', hx, 0.213, -0.236, 0, 0, 0, { seg: 2 });

    // carry handle: steel core, cloth-wrapped grip, wrap rings, knotted tails
    for (const sx of [-1, 1]) {
      f.rbox(0.06, 0.052, 0.09, 0.018, '#a9b8b9', sx * 0.25, 0.413, 0, 0, 0, 0, { seg: 2 });
      f.rod([sx * 0.25, 0.42, 0], [sx * 0.25, 0.472, 0], 0.02, 0.022, '#aebcbd', { seg: 8 });
    }
    const bar = [[-0.25, 0.462, 0], [-0.243, 0.503, 0], [-0.165, 0.532, 0], [-0.06, 0.545, 0], [0.06, 0.545, 0], [0.165, 0.532, 0], [0.243, 0.503, 0], [0.25, 0.462, 0]];
    f.tube(bar, 0.021, '#a6b5b6', { segments: 22, radial: 6 });
    const wrap = [[-0.238, 0.5, 0], [-0.165, 0.534, 0], [-0.06, 0.548, 0], [0.06, 0.548, 0], [0.165, 0.534, 0], [0.238, 0.5, 0]];
    f.tube(wrap, 0.035, C.clothCream, { segments: 22, radial: 8 });
    for (const wx of [-0.18, -0.09, 0.0, 0.09, 0.18]) {
      const wy = 0.532 - 0.03 * Math.pow(wx / 0.238, 2);
      f.torus(0.0365, 0.0075, '#e3d2ae', wx, wy + 0.005, 0, { rot: [0, 0, Math.PI / 2], tubularSeg: 6, radialSeg: 14 });
    }
    // knot + dangling cloth tails on the near end
    f.sphere(0.043, C.clothCream, -0.215, 0.512, 0.025, { scale: [1, 0.85, 1], seg: 10 });
    f.torus(0.03, 0.009, '#e7b26a', -0.215, 0.512, 0.025, { rot: [0.4, 0, 1.1], tubularSeg: 6, radialSeg: 12 });
    f.tube([[-0.22, 0.5, 0.04], [-0.252, 0.45, 0.085], [-0.272, 0.39, 0.115], [-0.29, 0.345, 0.14]], 0.019, C.clothCream, { segments: 14, radial: 6 });
    f.tube([[-0.21, 0.505, 0.055], [-0.225, 0.455, 0.11], [-0.2, 0.40, 0.15], [-0.212, 0.355, 0.17]], 0.017, '#e8dcc2', { segments: 14, radial: 6 });

    // stickers & tape (front face at z=0.231, lid face y 0.215..0.385)
    const zf = 0.234;
    d.add(0.40, 0.172, uvOf('nameTag'), f.matrix([0.085, 0.30, zf], [0, 0, -0.025]));
    d.add(0.175, 0.108, uvOf('fragile'), f.matrix([-0.42, 0.31, zf], [0, 0, 0.06]));
    d.add(0.165, 0.165, uvOf('seaBreeze'), f.matrix([-0.315, 0.122, zf], [0, 0, 0.16]));
    d.add(0.12, 0.12, uvOf('fishBadge'), f.matrix([0.145, 0.118, zf], [0, 0, -0.09]));
    d.add(0.09, 0.09, uvOf('sunMusic'), f.matrix([0.425, 0.312, zf], [0, 0, 0.12]));
    d.add(0.13, 0.13, uvOf('seaBreeze'), f.matrix([-0.3, 0.418, 0.05], [-Math.PI / 2, 0.35, 0]));
    d.add(0.115, 0.115, uvOf('fishBadge'), f.matrix([0.3, 0.418, 0.045], [-Math.PI / 2, -0.3, 0]));

    // rain beads & runnels
    const beads = [
      [-0.43, 0.413, 0.11, 0.021], [-0.16, 0.416, -0.05, 0.016], [0.34, 0.415, 0.1, 0.024], [0.48, 0.39, 0.17, 0.014],
      [-0.52, 0.372, 0.2, 0.015], [0.5, 0.372, 0.205, 0.012],
      [-0.47, 0.14, 0.232, 0.016], [0.02, 0.175, 0.234, 0.012], [0.47, 0.33, 0.232, 0.014],
      [0.55, 0.2, 0.125, 0.015], [-0.39, 0.32, 0.234, 0.013],
    ];
    for (const [bx, by, bz, br] of beads) { const p = f.world(bx, by, bz); shine.sphere(br, '#e6fbff', p.x, p.y, p.z, { seg: 7, rings: 5, scale: [1, 0.72, 1] }); }
    // two little runnels sliding down the front
    for (const [bx, by0, len] of [[-0.12, 0.03, 0.055], [0.52, 0.05, 0.07]]) {
      const p = f.world(bx, by0, 0.236);
      shine.sphere(0.013, '#d3f2f6', p.x, p.y, p.z, { seg: 6, rings: 4, scale: [0.72, len / 0.012, 0.5] });
    }

    // flyer dropped between the cases + a little pencil (world space, ground)
    d.add(0.34, 0.234, uvOf('program'), composeM(-5.94, 0.047, 9.74, 0.42, -Math.PI / 2, 0.03));
    const pf = F.of(b, -5.66, 0.028, 9.82, 0.78);
    pf.rod([-0.085, 0, 0], [0.075, 0, 0], 0.012, 0.012, '#f6c94a', { seg: 6 });
    pf.cone(0.012, 0.034, '#ecd9b2', 0.094, 0, 0, { rz: -Math.PI / 2, seg: 6 });
    pf.sphere(0.007, '#3f4f52', 0.113, 0, 0, { seg: 6 });
    pf.rod([-0.105, 0, 0], [-0.086, 0, 0], 0.013, 0.013, '#ee8368', { seg: 7 });

    // soft contact shadow
    A.shadow(s0.x - 0.01, s0.z + 0.02, 1.5, 0.86, 0.26);
    A.shadow(s0.x - 0.01, s0.z + 0.01, 1.22, 0.64, 0.26);
  }

  /* ---------------- shorter contoured case (clarinet / oboe) ---------------- */
  {
    const f = F.of(b, s1.x, 0, s1.z, -0.16);
    const sf = new F(shine, f.base);
    const d = decals;

    // contoured silhouette: a soft superellipse with a top hump and gently tapered ends
    const a = 0.5, bh = 0.168, pts = [];
    for (let i = 0; i < 72; i++) {
      const t = i / 72 * TAU, ct = Math.cos(t), st = Math.sin(t);
      let x = a * Math.sign(ct) * Math.pow(Math.abs(ct), 2 / 3.7);
      let y = bh * Math.sign(st) * Math.pow(Math.abs(st), 2 / 3.7);
      if (y > 0) y += 0.02 * Math.exp(-Math.pow(x / 0.28, 2));
      x *= 1 - 0.04 * Math.pow(Math.abs(y) / (bh + 0.02), 2);
      pts.push(new THREE.Vector2(x, y));
    }
    const shape = new THREE.Shape(pts);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.36, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, steps: 1, curveSegments: 6 });
    geo.translate(0, 0, -0.18);
    f.add(geo, '#a8b7bb', { pos: [0, 0.238, 0] });
    // lighter top slab to suggest a lid over a darker lower shell
    f.rbox(0.82, 0.035, 0.36, 0.028, '#c6d1d1', 0, 0.408, 0, 0, 0, 0, { seg: 2 });

    // bottom bumper + rubber feet
    for (const [fx, fz] of [[-0.31, 0.145], [0.31, 0.145], [-0.31, -0.145], [0.31, -0.145]]) f.rbox(0.14, 0.04, 0.085, 0.016, '#4c6066', fx, 0.024, fz, 0, 0, 0, { seg: 1 });
    f.rbox(0.76, 0.06, 0.43, 0.028, '#98a8aa', 0, 0.082, 0, 0, 0, 0, { seg: 2 });

    // shell seam (gasket) front + ends, clamshell highlight above
    f.rbox(0.66, 0.03, 0.018, 0.009, '#687f84', 0, 0.19, 0.184, 0, 0, 0, { seg: 1 });
    for (const sx of [-1, 1]) f.rbox(0.016, 0.03, 0.285, 0.008, '#687f84', sx * 0.445, 0.19, 0, 0, 0, 0, { seg: 1 });
    f.rbox(0.56, 0.032, 0.012, 0.006, '#eef4f0', -0.02, 0.318, 0.186, 0, 0, 0, { seg: 1 });
    f.rbox(0.58, 0.028, 0.012, 0.006, '#7f9397', 0, 0.078, 0.19, 0, 0, 0, { seg: 1 });

    // ball corner guards at the four visible contour shoulders (front) + back
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      f.sphere(0.068, '#d0d9d6', sx * 0.425, 0.372, sz * 0.19, { scale: [1.05, 0.95, 0.95], seg: 12, rings: 8 });
      f.sphere(0.068, '#b8c5c6', sx * 0.435, 0.104, sz * 0.19, { scale: [1.05, 0.95, 0.95], seg: 12, rings: 8 });
      if (sz > 0) { f.sphere(0.014, '#5d7176', sx * 0.36, 0.352, 0.216); f.sphere(0.014, '#5d7176', sx * 0.365, 0.108, 0.216); }
    }

    // latches + small brass combination lock hanging off the right one
    for (const sx of [-1, 1]) {
      f.rbox(0.10, 0.09, 0.03, 0.012, '#a9b8b9', sx * 0.245, 0.196, 0.192, 0, 0, 0, { seg: 2 });
      f.rbox(0.068, 0.07, 0.03, 0.012, '#f1f3ed', sx * 0.245, 0.19, 0.207, 0, -0.12, 0, { seg: 2 });
      f.rbox(0.034, 0.011, 0.01, 0.004, '#ffffff', sx * 0.245, 0.214, 0.226, 0, 0, 0, { seg: 1 });
      f.sphere(0.013, '#53686d', sx * 0.245, 0.168, 0.224);
    }
    // brass padlock
    f.torus(0.03, 0.0085, '#dfe4dc', 0.285, 0.142, 0.218, { rot: [0, 0, 0.1], tubularSeg: 7, radialSeg: 14 });
    f.rbox(0.07, 0.085, 0.036, 0.014, '#e2bb6b', 0.287, 0.092, 0.216, 0, 0, 0.08, { seg: 2 });
    for (const dx of [-0.018, 0.002, 0.022]) f.cyl(0.0095, 0.0095, 0.04, '#8a6f3a', 0.287 + dx, 0.088, 0.235, { rx: Math.PI / 2, seg: 8 });
    f.rbox(0.036, 0.014, 0.012, 0.004, '#f6ebc4', 0.287, 0.118, 0.236, 0, 0, 0, { seg: 1 });

    // top medallion + brass plate + handle
    f.rbox(0.42, 0.034, 0.21, 0.03, '#f5f7f0', 0.02, 0.438, 0, 0, 0, 0, { seg: 2 });
    f.rbox(0.21, 0.014, 0.062, 0.015, '#e3cf9c', 0.02, 0.461, 0.045, 0, 0, 0, { seg: 2 });
    f.sphere(0.011, '#8b7445', -0.06, 0.469, 0.045); f.sphere(0.011, '#8b7445', 0.1, 0.469, 0.045);
    for (const sx of [-1, 1]) {
      f.rbox(0.055, 0.05, 0.085, 0.016, '#a9b8b9', sx * 0.175, 0.458, 0, 0, 0, 0, { seg: 2 });
      f.rod([sx * 0.175, 0.465, 0], [sx * 0.175, 0.512, 0], 0.019, 0.021, '#aebcbd', { seg: 8 });
    }
    const bar = [[-0.175, 0.502, 0], [-0.17, 0.545, 0], [-0.1, 0.575, 0.005], [0, 0.588, 0.012], [0.1, 0.575, 0.005], [0.17, 0.545, 0], [0.175, 0.502, 0]];
    f.tube(bar, 0.02, '#a6b5b6', { segments: 20, radial: 6 });
    const wrap = [[-0.168, 0.52, 0], [-0.1, 0.578, 0.005], [0, 0.591, 0.012], [0.1, 0.578, 0.005], [0.168, 0.52, 0]];
    f.tube(wrap, 0.034, C.clothAqua, { segments: 20, radial: 8 });
    for (const wx of [-0.125, -0.042, 0.042, 0.125]) {
      const wy = 0.578 - 0.036 * Math.pow(wx / 0.168, 2) + 0.013;
      f.torus(0.0355, 0.007, '#f1ead6', wx, wy, 0.006, { rot: [0, 0, Math.PI / 2], tubularSeg: 6, radialSeg: 14 });
    }
    f.sphere(0.04, C.clothAqua, -0.145, 0.545, 0.03, { scale: [1, 0.85, 1], seg: 10 });
    f.torus(0.028, 0.008, '#e7b26a', -0.145, 0.545, 0.03, { rot: [0.4, 0, 1.1], tubularSeg: 6, radialSeg: 12 });
    f.tube([[-0.15, 0.532, 0.045], [-0.175, 0.48, 0.09], [-0.19, 0.42, 0.115], [-0.165, 0.365, 0.14]], 0.018, C.clothAqua, { segments: 14, radial: 6 });
    f.tube([[-0.14, 0.536, 0.06], [-0.12, 0.485, 0.11], [-0.095, 0.45, 0.15], [-0.105, 0.405, 0.17]], 0.016, '#b6ded8', { segments: 14, radial: 6 });

    // stickers: big SEA BREEZE, tape name, FRAGILE, round badges
    const zf = 0.186;
    d.add(0.175, 0.175, uvOf('seaBreeze'), f.matrix([-0.26, 0.305, zf], [0, 0, -0.12]));
    d.add(0.34, 0.146, uvOf('nameTag'), f.matrix([-0.045, 0.152, zf], [0, 0, -0.025]));
    d.add(0.165, 0.102, uvOf('fragile'), f.matrix([0.205, 0.308, zf], [0, 0, 0.06]));
    d.add(0.095, 0.095, uvOf('fishBadge'), f.matrix([0.325, 0.152, zf], [0, 0, 0.1]));
    d.add(0.105, 0.105, uvOf('sunMusic'), f.matrix([-0.29, 0.447, 0.035], [-Math.PI / 2, 0.25, 0]));
    d.add(0.125, 0.125, uvOf('seaBreeze'), f.matrix([0.29, 0.447, -0.035], [-Math.PI / 2, -0.5, 0]));

    // rain beads
    const beads = [
      [-0.38, 0.41, 0.1, 0.02], [-0.05, 0.462, -0.07, 0.016], [0.36, 0.4, 0.12, 0.019], [0.43, 0.36, 0.18, 0.014],
      [-0.44, 0.2, 0.2, 0.014], [0.155, 0.12, 0.19, 0.012], [-0.11, 0.33, 0.19, 0.015], [0.4, 0.14, 0.17, 0.013],
      [0.47, 0.3, 0.055, 0.013], [-0.07, 0.192, 0.19, 0.011],
    ];
    for (const [bx, by, bz, br] of beads) { const p = f.world(bx, by, bz); shine.sphere(br, '#e8fcff', p.x, p.y, p.z, { seg: 7, rings: 5, scale: [1, 0.72, 1] }); }

    // soft contact shadow
    A.shadow(s1.x, s1.z + 0.02, 1.26, 0.84, -0.16);
    A.shadow(s1.x, s1.z + 0.01, 1.02, 0.62, -0.16);
  }
}

/* ============================================================================
 *  B · transparent vinyl umbrella, leaning tip-down near the steps
 * ============================================================================ */

function buildUmbrella(A) {
  const { toon: b, shine, canopy: cvB, decals } = A;
  const U = LAYOUT.docks.umbrella;
  const tilt = 0.44, yaw = 0.34;
  const tipX = U.x - 0.17, tipZ = U.z - 0.1;
  const f = F.of(b, tipX, 0.016, tipZ, yaw, 0, -tilt);
  const sf = new F(shine, f.base);
  const cf = new F(cvB, f.base);

  // shaft & ferrule
  f.cyl(0.02, 0.014, 0.09, '#446169', 0, 0.05, 0, { seg: 10 });
  f.cone(0.018, 0.06, '#446169', 0, 0.012, 0, { rx: Math.PI, seg: 10 });
  f.rod([0, 0.07, 0], [0, 1.56, 0], 0.0095, 0.0135, '#eef1e7', { seg: 10 });
  // ferrule rings
  f.cyl(0.022, 0.022, 0.028, '#c9d2cc', 0, 0.31, 0, { seg: 10 });
  f.cyl(0.021, 0.021, 0.03, '#c9d2cc', 0, 1.07, 0, { seg: 10 });

  // canopy geometry parameters
  const R = 0.61, H = 0.40, TH = 1.10, APEX = 1.14, RIMY = APEX - H;
  const rimR = R * Math.sin(TH);
  const NG = 8, SEG = 16, RINGS = 9;
  function pt(imuth, ring, inside = 0) {
    const th = (ring / RINGS) * TH;
    const gore = Math.round(imuth / (TAU / SEG));
    const scallop = (gore % 2 !== 0) ? 0.958 : 1.0;
    const r = R * Math.sin(th) * scallop * (1 - inside);
    const lift = (gore % 2 !== 0) ? 0.028 * Math.pow(ring / RINGS, 2) : 0;
    return [Math.cos(imuth) * r, APEX - H * (1 - Math.cos(th)) / (1 - Math.cos(TH)) + lift - inside * 0.1, Math.sin(imuth) * r];
  }

  // 8 vinyl gores, alternating pale aqua / milky white
  for (let g = 0; g < NG; g++) {
    const a0 = g * TAU / NG, a1 = a0 + TAU / NG, am = (a0 + a1) / 2;
    const pos = [];
    const pushTri = (p, q, r) => { pos.push(...p, ...q, ...r); };
    for (let i = 0; i < RINGS; i++) {
      const p00 = pt(a0, i), p01 = pt(am, i), p02 = pt(a1, i);
      const p10 = pt(a0, i + 1), p11 = pt(am, i + 1), p12 = pt(a1, i + 1);
      pushTri(p00, p10, p11); pushTri(p00, p11, p01);
      pushTri(p01, p11, p12); pushTri(p01, p12, p02);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    // gore colours: sea-glass, milky white, pale blue, with the camera-facing gores a touch brighter
    const cols = ['#a9deea', '#e9fbfa', '#8fd4e4', '#d3f3f6'];
    cvB.addRaw(geo, cols[g % cols.length], cf.base, 1);
  }
  // apex cap of the canopy
  f.hemi(0.07, '#f4faf4', 0, APEX - 0.01, 0, { seg: 12, rings: 6 });
  f.cone(0.03, 0.07, '#e8eee4', 0, APEX + 0.05, 0, { seg: 10 });

  // ribs (white / pale silver) under the canopy + rib tips
  for (let k = 0; k < NG; k++) {
    const a = k * TAU / NG;
    const pts = [];
    for (let i = 0; i <= 7; i++) {
      const th = (i / 7) * TH * 0.995 + 0.02;
      const r = R * Math.sin(th) * 0.985;
      pts.push([Math.cos(a) * r, APEX - H * (1 - Math.cos(th)) / (1 - Math.cos(TH)) - 0.014, Math.sin(a) * r]);
    }
    f.tube(pts, 0.011, '#fbfdf7', { segments: 16, radial: 6 });
    // stretcher to mid-rib
    const sp = pts[3];
    f.rod([Math.cos(a) * 0.11, 0.80, Math.sin(a) * 0.11], [sp[0] * 0.98, sp[1] - 0.012, sp[2] * 0.98], 0.005, 0.006, '#dfe9e2', { seg: 5 });
    // rib tip / runner
    const rimP = [Math.cos(a) * rimR * 1.03, RIMY + 0.004, Math.sin(a) * rimR * 1.03];
    f.sphere(0.019, '#f7f3e2', rimP[0], rimP[1], rimP[2], { seg: 8, rings: 6 });
    sf.sphere(0.024, '#d3f2f6', rimP[0], rimP[1] + 0.02, rimP[2], { seg: 7, rings: 5, scale: [1, 0.8, 1] });
  }

  // clear vinyl rim binding (hoop), bright cel arc and wet glints
  sf.torus(rimR * 0.985, 0.011, '#c9eef1', 0, RIMY + 0.022, 0, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 44 });
  {
    const arcPts = [];
    for (let i = 0; i <= 14; i++) {
      const a = -0.45 + (i / 14) * 2.5;
      arcPts.push([Math.cos(a) * rimR * 0.985, RIMY + 0.038, Math.sin(a) * rimR * 0.985]);
    }
    sf.tube(arcPts, 0.013, '#ffffff', { segments: 24, radial: 5 });
  }
  // scalloped clear-vinyl rim binding (a ribbon all the way round, bright enough to read)
  {
    const pos = [];
    for (let s = 0; s < SEG; s++) {
      const a0 = s * TAU / SEG, a1 = (s + 1) * TAU / SEG;
      const f0 = (s % 2 === 0) ? 1.0 : 0.958, f1 = ((s + 1) % 2 === 0) ? 1.0 : 0.958;
      const lift0 = (s % 2 === 0) ? 0 : 0.028, lift1 = ((s + 1) % 2 === 0) ? 0 : 0.028;
      const pA = [Math.cos(a0) * rimR * f0, RIMY + lift0 + 0.012, Math.sin(a0) * rimR * f0];
      const pB = [Math.cos(a1) * rimR * f1, RIMY + lift1 + 0.012, Math.sin(a1) * rimR * f1];
      const qA = [pA[0] * 0.918, pA[1] + 0.032, pA[2] * 0.918];
      const qB = [pB[0] * 0.918, pB[1] + 0.032, pB[2] * 0.918];
      pos.push(...pA, ...pB, ...qB, ...pA, ...qB, ...qA);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    sf.batch.addRaw(geo, '#e8fdff', sf.base, 1);
  }
  // glossy slivers along a few gores (cel highlights that make the clear vinyl read)
  for (const [a, th0, th1, rad] of [[0.18, 0.34, 0.86, 0.016], [0.92, 0.28, 0.72, 0.012], [1.62, 0.42, 0.9, 0.014], [2.45, 0.3, 0.68, 0.011], [2.95, 0.48, 0.88, 0.014], [3.85, 0.34, 0.8, 0.012], [4.9, 0.4, 0.84, 0.013], [5.65, 0.32, 0.74, 0.011]]) {
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const th = lerp(th0, th1, i / 6);
      const r = R * Math.sin(th) * 1.012;
      pts.push([Math.cos(a) * r, APEX - H * (1 - Math.cos(th)) / (1 - Math.cos(TH)) + 0.012, Math.sin(a) * r]);
    }
    sf.tube(pts, rad * 1.3, '#ffffff', { segments: 12, radial: 5 });
  }
  // water beads strung along ribs + a couple hanging at the low rim
  const drops = [
    [0.18, 0.62, 0.023], [0.92, 0.7, 0.02], [1.62, 0.56, 0.018], [2.45, 0.76, 0.021], [2.95, 0.66, 0.024],
    [3.85, 0.62, 0.018], [0.6, 0.84, 0.019], [1.3, 0.86, 0.016], [2.2, 0.9, 0.02], [3.14, 0.88, 0.018], [0.92, 0.42, 0.013],
  ];
  for (const [a, th, r] of drops) {
    const rr = R * Math.sin(th) * 1.02;
    const p = [Math.cos(a) * rr, APEX - H * (1 - Math.cos(th)) / (1 - Math.cos(TH)) + 0.02, Math.sin(a) * rr];
    sf.sphere(r, '#dff9ff', p[0], p[1], p[2], { seg: 8, rings: 6, scale: [1, 0.82, 1] });
  }
  // hanging drips at the lowest rim points
  for (let k = 0; k < 3; k++) {
    const a = 0.28 + k * 0.5;
    const px = Math.cos(a) * rimR * 0.985, pz = Math.sin(a) * rimR * 0.985;
    sf.sphere(0.018, '#c9f0f5', px, RIMY - 0.005, pz, { seg: 7, rings: 5, scale: [0.8, 2.8, 0.8] });
    sf.sphere(0.026, '#e6fdff', px, RIMY - 0.06, pz, { seg: 8, rings: 6, scale: [0.85, 1.25, 0.85] });
  }

  // long pale J-handle
  const handlePts = [[0, 1.5, 0], [0, 1.61, 0], [0.008, 1.7, 0.004], [0.05, 1.78, 0.008], [0.13, 1.815, 0.012], [0.205, 1.78, 0.016], [0.238, 1.7, 0.018], [0.236, 1.6, 0.018], [0.228, 1.53, 0.018]];
  f.tube(handlePts, 0.03, '#f4eedb', { segments: 26, radial: 8 });
  // grip wraps on the J hook
  for (const hy of [1.6, 1.645, 1.69]) f.torus(0.0265, 0.0075, '#dcd2b8', 0.237, hy, 0.018, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 14 });
  // little pale-blue ribbon tied below the handle
  f.torus(0.028, 0.009, '#e8b26d', 0, 1.49, 0, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 14 });
  f.tube([[0.0, 1.47, 0.03], [0.025, 1.38, 0.075], [0.015, 1.28, 0.1], [0.04, 1.18, 0.13]], 0.012, C.clothAqua, { segments: 14, radial: 5 });
  f.tube([[-0.02, 1.47, 0.035], [-0.06, 1.39, 0.07], [-0.07, 1.31, 0.115], [-0.1, 1.24, 0.135]], 0.011, '#a9d9d3', { segments: 14, radial: 5 });
  // wet beads on the handle
  const hb = f.world(0.04, 1.79, 0.03);
  shine.sphere(0.017, '#e9fbff', hb.x, hb.y, hb.z, { seg: 7, rings: 5, scale: [1, 0.8, 1] });
  const hb2 = f.world(0.238, 1.66, 0.045);
  shine.sphere(0.014, '#e9fbff', hb2.x, hb2.y, hb2.z, { seg: 7, rings: 5 });

  // contact shadows: a soft pool beneath the canopy + a tight one at the tip
  A.shadow(U.x - 0.08, U.z - 0.2, 1.36, 1.05, 0.32);
  A.shadow(tipX, tipZ + 0.02, 0.4, 0.34, 0.0);
}

/* ============================================================================
 *  C · faded harbor signboard + quayside warning sign
 * ============================================================================ */

function buildSigns(A) {
  const { toon: b, glow, shine, tex, group } = A;

  /* ---------------- 潮見港 harbor signboard ---------------- */
  {
    const S = LAYOUT.docks.harborSign;
    const f = F.of(b, S.x, 0, S.z, S.ry);

    // concrete footings + weathered posts (slightly splayed)
    for (const sx of [-1, 1]) {
      f.rbox(0.3, 0.13, 0.3, 0.05, '#c3c9c1', sx * 0.92, 0.065, 0, 0, 0, 0, { seg: 2 });
      f.rbox(0.34, 0.035, 0.34, 0.02, '#a9b3ac', sx * 0.92, 0.018, 0, 0, 0, 0, { seg: 1 });
      // post
      f.rbox(0.125, 2.42, 0.125, 0.022, '#7c5c43', sx * 0.92, 1.24, -0.02, 0, 0, sx * 0.012, { seg: 2 });
      // wood grain streaks + pale weathered edge
      f.rbox(0.022, 2.1, 0.012, 0.006, '#5e4532', sx * 0.92 - 0.028, 1.24, 0.043, 0, 0, sx * 0.012, { seg: 1 });
      f.rbox(0.016, 1.8, 0.01, 0.005, '#a07e5c', sx * 0.92 + 0.03, 1.3, 0.044, 0, 0, sx * 0.012, { seg: 1 });
      // rusted steel bands
      for (const by of [0.3, 1.17, 2.02]) f.rbox(0.142, 0.06, 0.142, 0.016, '#a35f3e', sx * 0.92, by, -0.02, 0, 0, sx * 0.012, { seg: 1 });
      for (const by of [0.3, 2.02]) f.sphere(0.02, '#6b4a36', sx * 0.92 + 0.045, by, 0.062);
      // moss on the footing
      f.sphere(0.075, '#8fb08f', sx * 0.92 - 0.08, 0.07, 0.11, { scale: [1.4, 0.5, 1], seg: 8 });
    }
    // back rails + cross brace
    for (const ry of [1.16, 2.02]) f.rbox(2.06, 0.1, 0.07, 0.02, '#6d5140', 0, ry, -0.09, 0, 0, 0, { seg: 2 });
    f.rbox(0.09, 1.02, 0.06, 0.02, '#6d5140', 0, 1.6, -0.095, 0, 0, 0, { seg: 2 });

    // board slab
    f.rbox(2.36, 1.23, 0.08, 0.025, '#d8c8a6', 0, 1.74, 0.0, 0, 0, 0, { seg: 2 });
    // painted frame rails
    f.rbox(2.5, 0.1, 0.12, 0.025, '#3d686e', 0, 2.385, 0.02, 0, 0, 0, { seg: 2 });
    f.rbox(2.5, 0.1, 0.12, 0.025, '#3d686e', 0, 1.095, 0.02, 0, 0, 0, { seg: 2 });
    for (const sx of [-1, 1]) f.rbox(0.1, 1.22, 0.12, 0.025, '#3d686e', sx * 1.2, 1.74, 0.02, 0, 0, 0, { seg: 2 });
    // chipped paint on rails
    for (const [px, py, pw, ph, pc] of [[-0.86, 2.39, 0.18, 0.045, '#d9cdb2'], [0.52, 2.39, 0.12, 0.04, '#a96645'], [0.86, 1.1, 0.2, 0.04, '#c9bda0'], [-0.48, 1.1, 0.13, 0.04, '#a96645'], [-1.2, 1.42, 0.035, 0.16, '#d9cdb2'], [1.2, 2.02, 0.035, 0.2, '#a96645'], [-1.2, 2.1, 0.035, 0.12, '#a96645']]) {
      f.rbox(pw, ph, 0.03, 0.008, pc, px, py, 0.082, 0, 0, 0, { seg: 1 });
    }
    // corner bolts + rust brackets
    for (const sx of [-1, 1]) for (const sy of [1.12, 2.36]) {
      f.sphere(0.028, '#7e5c3e', sx * 1.12, sy, 0.088, { seg: 8 });
      f.sphere(0.013, '#c79562', sx * 1.12 - 0.006, sy + 0.006, 0.108, { seg: 6 });
    }

    // roof cap: two sloped slabs, ridge, finials, brackets, highlight lip
    const roofC = '#4a7a80';
    f.add(new THREE.BoxGeometry(2.76, 0.055, 0.42), roofC, { pos: [0, 2.55, 0.2], rot: [0.57, 0, 0] });
    f.add(new THREE.BoxGeometry(2.76, 0.055, 0.42), roofC, { pos: [0, 2.55, -0.16], rot: [-0.57, 0, 0] });
    f.rbox(2.82, 0.075, 0.1, 0.03, '#3a6268', 0, 2.668, 0.02, 0, 0, 0, { seg: 2 });
    // cel highlight along front lip
    f.rbox(2.7, 0.035, 0.045, 0.014, '#e9e2c8', 0, 2.435, 0.385, 0, 0.06, 0, { seg: 1 });
    // rust patches on the roof sheets
    for (const [rx, rz, rw, rc] of [[-0.82, 0.22, 0.28, '#b8673f'], [0.18, 0.31, 0.2, '#9e5638'], [1.02, 0.12, 0.26, '#c07a4c'], [0.55, 0.3, 0.14, '#d18a5c'], [-0.28, 0.36, 0.18, '#a35a3c'], [0.86, -0.16, 0.3, '#9e5638']]) {
      f.rbox(rw, 0.02, 0.11, 0.008, rc, rx, 2.6 + (rz - 0.2) * 0.6, rz, 0, 0.02, 0, { seg: 1 });
    }
    // finials at ridge ends
    for (const sx of [-1, 1]) {
      f.cyl(0.045, 0.055, 0.1, '#3a6268', sx * 1.38, 2.74, 0.02, { seg: 10 });
      f.sphere(0.065, '#436e74', sx * 1.38, 2.83, 0.02, { seg: 10 });
      f.cone(0.035, 0.09, '#e9d8a8', sx * 1.38, 2.92, 0.02, { seg: 8 });
    }
    // eave brackets
    for (const sx of [-1, 1]) for (const bx of [0.36, 0.82]) {
      f.rbox(0.07, 0.16, 0.2, 0.02, '#5b4535', sx * bx, 2.37, 0.06, 0, 0.3, 0, { seg: 1 });
      f.rbox(0.07, 0.1, 0.12, 0.02, '#e8d2a2', sx * (bx + 0.035), 2.44, 0.12, 0, 0.5, 0, { seg: 1 });
    }

    // the sign face itself
    addSignPlane(group, tex.harbor, 2.28, 1.14, f, 0, 1.74, 0.064, 0, 0, 0);
    // tiny shadow slab behind the plane edge for depth in reflections
    f.rbox(2.32, 1.18, 0.02, 0.01, '#cbbd9f', 0, 1.74, 0.045, 0, 0, 0, { seg: 1 });

    // lantern hanging under the roof's right eave (warm glow)
    f.rod([1.12, 2.45, 0.25], [1.12, 2.26, 0.25], 0.008, 0.008, '#6a5540', { seg: 5 });
    f.cyl(0.04, 0.05, 0.035, '#4f3e2f', 1.12, 2.245, 0.25, { seg: 8 });
    f.cyl(0.04, 0.05, 0.035, '#4f3e2f', 1.12, 2.075, 0.25, { seg: 8 });
    glow.addRaw(new THREE.SphereGeometry(0.078, 12, 8), '#ffe8b0', f.matrix([1.12, 2.16, 0.25], [0, 0, 0], [0.92, 1.12, 0.92]), 1);
    f.cyl(0.012, 0.012, 0.08, '#c9b283', 1.12, 2.03, 0.25, { seg: 5 });
    f.sphere(0.028, '#e05e45', 1.12, 1.985, 0.25, { seg: 8 });
    const sf = new F(shine, f.base);
    sf.sphere(0.018, '#fffbe6', 1.09, 2.19, 0.29, { seg: 6, rings: 4 });

    // glass float on a rope loop on the right post, and coiled rope on the left post
    f.tube([[0.93, 1.02, 0.075], [0.92, 0.92, 0.11], [0.88, 0.86, 0.13]], 0.012, C.ropeCream, { segments: 8, radial: 5 });
    f.sphere(0.105, '#a6dcd6', 0.88, 0.78, 0.145, { seg: 14, rings: 10 });
    f.sphere(0.06, '#c9efe6', 0.88, 0.8, 0.19, { seg: 10, rings: 7, scale: [1.0, 1.0, 0.4] });
    for (const rr of [0.088, 0.062]) f.torus(rr, 0.008, '#8a6a4a', 0.88, 0.78, 0.145, { rot: [Math.PI / 2, 0.2, 0], tubularSeg: 5, radialSeg: 12 });
    f.cyl(0.03, 0.035, 0.04, '#b7855a', 0.88, 0.875, 0.145, { seg: 8 });
    sf.sphere(0.025, '#f2fffb', 0.84, 0.82, 0.225, { seg: 7, rings: 5 });
    // rope wraps on the left post
    for (let i = 0; i < 4; i++) f.torus(0.082, 0.022, i % 2 ? C.ropeCream : '#dcc79e', -0.92, 0.86 + i * 0.042, -0.02, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 14 });
    f.tube([[-0.97, 0.84, 0.03], [-1.0, 0.76, 0.08], [-0.96, 0.68, 0.12], [-0.99, 0.6, 0.14]], 0.022, C.ropeCream, { segments: 10, radial: 6 });

    // rain beads along roof lip & sign frame
    for (const [bx, by, bz, br] of [[-1.12, 2.46, 0.39, 0.018], [-0.35, 2.45, 0.4, 0.014], [0.62, 2.44, 0.4, 0.017], [1.26, 2.43, 0.39, 0.02], [-0.55, 2.44, 0.405, 0.014], [0.22, 2.43, 0.41, 0.02]]) {
      const p = f.world(bx, by, bz); shine.sphere(br, '#e6fbff', p.x, p.y, p.z, { seg: 7, rings: 5, scale: [1, 0.7, 1] });
    }

    A.shadow(S.x + 0.06, S.z + 0.06, 2.95, 1.05, S.ry + 0.02);
    A.shadow(S.x - 0.75, S.z - 0.5, 0.6, 0.55, 0);
    A.shadow(S.x + 0.78, S.z + 0.55, 0.6, 0.55, 0);
  }

  /* ---------------- 注意落水 warning sign (short post, near quay edge) ---------------- */
  {
    const W = LAYOUT.docks.warningSign;
    const f = F.of(b, W.x, 0, W.z, W.ry);
    const sf = new F(shine, f.base);

    // concrete footing, pebbles, moss
    f.rbox(0.34, 0.13, 0.34, 0.055, '#c6cbc2', 0, 0.065, 0, 0, 0, 0, { seg: 2 });
    f.rbox(0.4, 0.035, 0.4, 0.02, '#a9b3ac', 0, 0.018, 0, 0, 0, 0, { seg: 1 });
    f.sphere(0.07, '#8db08f', -0.13, 0.075, 0.1, { scale: [1.5, 0.5, 1], seg: 8 });
    f.sphere(0.05, '#9db994', 0.14, 0.06, -0.13, { scale: [1.4, 0.5, 1], seg: 8 });
    for (const [px, pz, pr] of [[0.2, 0.17, 0.035], [-0.19, 0.16, 0.028], [0.22, -0.12, 0.03]]) f.sphere(pr, '#b8c0b6', px, pr * 0.7, pz, { scale: [1.2, 0.7, 1], seg: 7 });

    // short post with old teal paint, leaning very slightly
    const pf = f.child(0, 0, -0.055, 0, 0, 0.012);
    pf.rbox(0.12, 2.36, 0.12, 0.024, '#8d6b4e', 0, 1.24, 0, 0, 0, 0, { seg: 2 });
    for (const [py, ph, pc] of [[0.42, 0.3, '#5e918f'], [1.02, 0.22, '#6a9a94'], [2.12, 0.28, '#5e918f']]) pf.rbox(0.126, ph, 0.126, 0.02, pc, 0, py, 0, 0, 0, 0, { seg: 1 });
    pf.rbox(0.02, 1.9, 0.012, 0.006, '#5a4332', 0.036, 1.24, 0.06, 0, 0, 0, { seg: 1 });
    for (const by of [0.36, 1.42, 2.24]) pf.rbox(0.138, 0.055, 0.138, 0.016, '#a15e3e', 0, by, 0, 0, 0, 0, { seg: 1 });
    pf.sphere(0.02, '#6b4a36', 0.03, 2.24, 0.073);

    // board (tilted a hair for age) — sized to stay readable from the default camera
    const bf = f.child(0.015, 0, 0.02, 0, 0, 0.018);
    const BCY = 1.62, BW = 1.28, BH = 1.62;
    // backing slab + rusty steel rim
    bf.rbox(BW, BH, 0.075, 0.03, '#d8c48c', 0, BCY, -0.01, 0, 0, 0, { seg: 2 });
    bf.rbox(BW + 0.05, 0.06, 0.1, 0.022, '#b46a44', 0, BCY + BH / 2 - 0.01, 0.0, 0, 0, 0, { seg: 2 });
    bf.rbox(BW + 0.05, 0.06, 0.1, 0.022, '#b46a44', 0, BCY - BH / 2 + 0.01, 0.0, 0, 0, 0, { seg: 2 });
    for (const sx of [-1, 1]) bf.rbox(0.06, BH, 0.1, 0.022, '#b46a44', sx * (BW / 2 - 0.01), BCY, 0.0, 0, 0, 0, { seg: 2 });
    // frame rust chips + bolts
    for (const [px, py, pw, ph, pc] of [[-0.38, BCY + BH / 2 - 0.01, 0.22, 0.035, '#d18a5c'], [0.34, BCY + BH / 2 - 0.01, 0.16, 0.03, '#8a4a33'], [-(BW / 2 - 0.01), BCY - 0.3, 0.022, 0.26, '#d18a5c'], [BW / 2 - 0.01, BCY + 0.42, 0.024, 0.22, '#8a4a33'], [0.14, BCY - BH / 2 + 0.01, 0.2, 0.03, '#d18a5c'], [0.55, BCY - BH / 2 + 0.01, 0.14, 0.03, '#8a4a33']]) {
      bf.rbox(pw, ph, 0.03, 0.008, pc, px, py, 0.054, 0, 0, 0, { seg: 1 });
    }
    for (const sx of [-1, 1]) for (const sy of [BCY - BH / 2 + 0.07, BCY + BH / 2 - 0.07]) {
      bf.sphere(0.027, '#7e5c3e', sx * (BW / 2 - 0.05), sy, 0.058, { seg: 8 });
      bf.sphere(0.012, '#c79562', sx * (BW / 2 - 0.05) - 0.005, sy + 0.005, 0.076, { seg: 6 });
    }
    // bracket behind board to post
    f.rbox(0.09, 0.1, 0.13, 0.02, '#6d5140', 0, 1.18, -0.07, 0, 0, 0, { seg: 1 });
    f.rbox(0.07, 0.5, 0.07, 0.018, '#6d5140', 0.0, 0.98, -0.075, 0, 0.55, 0, { seg: 1 });

    // the warning face
    addSignPlane(group, tex.warning, BW - 0.11, (BW - 0.11) * 1024 / 800, bf, 0, BCY, 0.028, 0, 0, 0);

    // rain beads on the top rim + drip at the lower corner
    for (const [bx, by, bz, br] of [[-0.46, BCY + BH / 2 + 0.012, 0.03, 0.02], [0.08, BCY + BH / 2 + 0.012, 0.03, 0.015], [0.52, BCY + BH / 2 + 0.01, 0.03, 0.018], [-0.615, BCY - 0.2, 0.04, 0.014]]) {
      const p = bf.world(bx, by, bz); shine.sphere(br, '#e8fcff', p.x, p.y, p.z, { seg: 7, rings: 5, scale: [1, 0.72, 1] });
    }
    const dp = bf.world(-0.56, BCY - BH / 2 + 0.04, 0.035);
    shine.sphere(0.015, '#d3f2f6', dp.x, dp.y, dp.z, { seg: 6, rings: 4, scale: [0.7, 2.8, 0.5] });

    A.shadow(W.x + 0.04, W.z - 0.05, 1.35, 0.68, W.ry);
    A.shadow(W.x, W.z, 0.44, 0.34, 0);
  }
}

/* ============================================================================
 *  createProps
 * ============================================================================ */

export function createProps(ctx = {}) {
  const group = new THREE.Group();
  group.name = 'props';
  const rng = mulberry32(0x5a0a7);

  const toon = new Batch(toonVertexMaterial(), { name: 'props-static' });
  const glow = new Batch(basicVertexMaterial({ toneMapped: false }), { name: 'props-glow', castShadow: false, receiveShadow: false });
  const shine = new Batch(glassVertexMaterial(0.66, '#f4fffd'), { name: 'props-shine', castShadow: false, receiveShadow: false, noOutline: true });
  const glass = new Batch(glassVertexMaterial(0.14, '#e7fbfa'), { name: 'props-glass', castShadow: false, receiveShadow: false, noOutline: true });
  const canopy = new Batch(glassVertexMaterial(0.72, '#b9edf0'), { name: 'props-vinyl', castShadow: false, receiveShadow: false, noOutline: true });

  const atlasTex = buildDecalAtlas();
  const decalMat = new THREE.MeshBasicMaterial({ map: atlasTex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, alphaTest: 0.012 });
  const decals = new QuadBatch(decalMat, { renderOrder: 4 });

  const tex = {
    harbor: buildHarborSignTexture(),
    warning: buildWarningSignTexture(),
    vendingHeader: buildVendingHeaderTexture(),
    vendingBack: buildVendingBackTexture(),
    vendingSide: buildVendingSideTexture(),
    buoy: buildBuoyTexture(),
    net: buildNetTexture(),
  };

  const netU = { uTime: { value: 0 }, uGust: { value: 1 }, uMap: { value: tex.net }, uOpacity: { value: 0.95 }, uTint: { value: new THREE.Color('#f4fffb') } };
  const clothU = { uTime: { value: 0 }, uGust: { value: 1 } };
  const A = {
    group, toon, glow, shine, glass, canopy, decals, atlasTex, tex, rng,
    toonMaterial: toon.material,
    netGeo: new NetGeo(), clothGeo: new ClothGeo(), netU, clothU,
    buoys: [], light: null, updateFns: [],
  };
  A.shadow = (x, z, w, d, ry = 0, y = 0.041) => { decals.add(w, d, uvOf('blob'), composeM(x, y, z, ry, -Math.PI / 2, 0)); };

  // hero props & harbor clutter (all world-space, baked into the shared batches)
  buildCases(A);
  buildUmbrella(A);
  buildSigns(A);
  buildVending(A);
  buildCrates(A);
  buildNetRack(A);
  buildWinch(A);
  buildSlipwaySkiff(A);
  buildBuoys(A);
  buildClutter(A);
  buildFlags(A);

  // ---- shader-animated meshes: nets (transparent) + cloth (pennants / windsock) ----
  const netMat = new THREE.ShaderMaterial({
    uniforms: netU, vertexShader: NET_VERT, fragmentShader: NET_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
  });
  const netMesh = A.netGeo.build(netMat, 'props-nets');
  netMesh.renderOrder = 5;
  group.add(netMesh);
  const clothMat = new THREE.ShaderMaterial({
    uniforms: clothU, vertexShader: CLOTH_VERT, fragmentShader: CLOTH_FRAG,
    side: THREE.DoubleSide, transparent: false, depthWrite: true,
  });
  const clothMesh = A.clothGeo.build(clothMat, 'props-cloth');
  clothMesh.renderOrder = 1;
  group.add(clothMesh);

  // ---- bake merged meshes ----
  const toonMesh = toon.build(); toonMesh.name = 'props-static'; group.add(toonMesh);
  if (glow.count) { const m = glow.build(); m.name = 'props-glow'; group.add(m); }
  const decalMesh = decals.build('props-decals'); group.add(decalMesh);

  if (shine.count) { const m = shine.build(); m.name = 'props-shine'; m.renderOrder = 7; group.add(m); }
  if (glass.count) { const m = glass.build(); m.name = 'props-glass'; m.renderOrder = 6; group.add(m); }
  if (canopy.count) { const m = canopy.build(); m.name = 'props-vinyl'; m.renderOrder = 6; group.add(m); }

  // ---- update: shader clocks, buoy bob/rock, tiny lamp flicker ----
  function update(t, dt, env) {
    const gust = env && env.gust !== undefined ? env.gust : 1.0;
    netU.uTime.value = t; netU.uGust.value = gust;
    clothU.uTime.value = t; clothU.uGust.value = gust;
    const gAmp = 0.82 + 0.24 * clamp(gust, 0.5, 1.4);
    for (let i = 0; i < A.buoys.length; i++) {
      const b = A.buoys[i], ph = b.phase;
      b.group.position.y = b.baseY + (Math.sin(t * 0.95 + ph) * 0.042 + Math.sin(t * 1.67 + ph * 2.1) * 0.016) * gAmp;
      b.group.rotation.z = Math.sin(t * 0.82 + ph * 1.3) * 0.075 * gAmp + 0.02;
      b.group.rotation.x = Math.sin(t * 1.08 + ph * 0.7) * 0.058 * gAmp;
      b.group.rotation.y = ph * 0.7 + Math.sin(t * 0.33 + ph) * 0.06;
      if (b.bandPivot) b.bandPivot.rotation.y = Math.sin(t * 0.5 + ph) * 0.04;
    }
    if (A.light) A.light.intensity = 3.2 + Math.sin(t * 2.3) * 0.12;
    for (const fn of A.updateFns) fn(t, dt, gust, env || {});
  }

  return { group, update, _A: A };
}

/* ============================================================================
 *  D · rusty vending machine "潮風サイダー" + corrugated awning + bin + bottle crate
 * ============================================================================ */

function buildVending(A) {
  const { toon: b, glow, glass, shine, decals: d, tex, group } = A;
  const V = LAYOUT.vending;
  const f = F.of(b, V.x, 0, V.z, 0);       // local +X = front, +Z = camera-visible side
  const gf = new F(glow, f.base);
  const glf = new F(glass, f.base);
  const sf = new F(shine, f.base);

  /* ---------- feet, rusty plinth, main cabinet ---------- */
  for (const [fx, fz] of [[-0.34, -0.44], [0.34, -0.44], [-0.34, 0.44], [0.34, 0.44]]) f.rbox(0.11, 0.08, 0.13, 0.02, '#3d555b', fx, 0.04, fz, 0, 0, 0, { seg: 1 });
  f.rbox(0.9, 0.14, 1.1, 0.03, '#4b6b71', -0.02, 0.11, 0, 0, 0, 0, { seg: 2 });
  for (const [rx, rz, rw, rd] of [[-0.42, -0.5, 0.13, 0.12], [0.42, 0.48, 0.14, 0.14], [-0.4, 0.42, 0.1, 0.2], [0.4, -0.45, 0.11, 0.16]]) f.rbox(rw, 0.05, rd, 0.012, '#a5603e', rx, 0.055, rz, 0, 0, 0, { seg: 1 });
  // main cabinet: warm cream enamel. Rear shell + front frame blocks leave a real recessed display cavity.
  f.rbox(0.66, 1.8, 1.12, 0.07, '#efe9d3', -0.12, 1.0, 0, 0, 0, 0, { seg: 3 });
  f.rbox(0.245, 0.67, 1.12, 0.05, '#efe9d3', 0.303, 0.417, 0, 0, 0, 0, { seg: 2 });       // lower front block
  f.rbox(0.245, 0.37, 1.12, 0.05, '#efe9d3', 0.303, 1.745, 0, 0, 0, 0, { seg: 2 });         // header block
  for (const sz of [-1, 1]) f.rbox(0.245, 0.84, 0.08, 0.03, '#efe9d3', 0.303, 1.155, sz * 0.521, 0, 0, 0, { seg: 2 }); // side pillars
  // cavity lining: warm lit inner walls, ceiling and floor
  for (const sz of [-1, 1]) f.rbox(0.215, 0.80, 0.024, 0.008, '#f6e7c0', 0.32, 1.15, sz * 0.471, 0, 0, 0, { seg: 1 });
  f.rbox(0.215, 0.024, 0.93, 0.008, '#f6e7c0', 0.32, 1.548, 0, 0, 0, 0, { seg: 1 });
  f.rbox(0.215, 0.024, 0.93, 0.008, '#f6e7c0', 0.32, 0.752, 0, 0, 0, 0, { seg: 1 });
  // side shade + top highlight strips
  f.rbox(0.02, 1.62, 0.02, 0.008, '#d8d2bc', 0.416, 1.02, -0.55, 0, 0, 0, { seg: 1 });
  f.rbox(0.84, 0.03, 0.025, 0.01, '#fbfbf2', -0.01, 1.866, 0.552, 0, 0, 0, { seg: 1 });

  /* ---------- header lightbox (潮風サイダー / DRINK) ---------- */
  f.rbox(0.05, 0.31, 1.05, 0.02, '#fff2c8', 0.42, 1.755, 0, 0, 0, 0, { seg: 2 });
  addSignPlane(group, tex.vendingHeader, 0.985, 0.246, f, 0.454, 1.755, 0, Math.PI / 2, 0, 0);
  // coral frame around the lightbox
  f.rbox(0.065, 0.04, 1.06, 0.015, '#d96848', 0.442, 1.915, 0, 0, 0, 0, { seg: 1 });
  f.rbox(0.065, 0.032, 1.06, 0.015, '#d96848', 0.442, 1.598, 0, 0, 0, 0, { seg: 1 });
  for (const sz of [-1, 1]) f.rbox(0.065, 0.34, 0.04, 0.016, '#d96848', 0.442, 1.757, sz * 0.515, 0, 0, 0, { seg: 2 });
  f.rbox(0.02, 0.016, 0.86, 0.008, '#ffe9ac', 0.475, 1.618, 0, 0, 0, 0, { seg: 1 });
  // top cap / little rain ledge, rust & cel highlight
  f.rbox(0.92, 0.09, 1.18, 0.035, '#cfe4d8', -0.01, 1.955, 0, 0, 0, 0, { seg: 2 });
  f.rbox(0.95, 0.036, 1.2, 0.015, '#df8a68', 0.0, 1.925, 0, 0, 0, 0, { seg: 1 });
  f.rbox(0.84, 0.022, 1.08, 0.012, '#f2f8ef', -0.02, 2.002, 0, 0, 0, 0, { seg: 1 });
  for (const [rx, rz, rw, rd] of [[-0.26, 0.3, 0.2, 0.16], [0.2, -0.3, 0.22, 0.18], [-0.1, 0.42, 0.16, 0.1], [0.28, 0.36, 0.14, 0.12]]) f.rbox(rw, 0.014, rd, 0.006, rngPick(A.rng, ['#b5653f', '#9e5738', '#c07a4c']), rx, 2.016, rz, 0, 0, 0, { seg: 1 });
  // vent box & little bent exhaust on the roof
  f.rbox(0.24, 0.14, 0.34, 0.03, '#b9b7a0', -0.26, 2.06, -0.3, 0, 0, 0, { seg: 2 });
  for (let i = 0; i < 4; i++) f.rbox(0.16, 0.014, 0.022, 0.005, '#6f7770', -0.26, 2.02 + i * 0.03, -0.472, 0, 0, 0, { seg: 1 });
  f.rbox(0.26, 0.03, 0.36, 0.012, '#a66240', -0.26, 2.132, -0.3, 0, 0, 0, { seg: 1 });
  f.rod([-0.24, 2.13, -0.36], [-0.24, 2.25, -0.36], 0.032, 0.034, '#8d9188', { seg: 10 });
  f.torus(0.038, 0.014, '#7c5741', -0.24, 2.26, -0.36, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 14 });

  /* ---------- display window: backlit interior, shelves, cans & bottles, glass ---------- */
  addSignPlane(group, tex.vendingBack, 0.92, 0.80, f, 0.218, 1.15, 0, Math.PI / 2, 0, 0);
  for (const sy of [0.82, 1.04, 1.27]) {
    f.rbox(0.22, 0.026, 0.92, 0.008, '#f2ecd8', 0.325, sy, 0, 0, 0, 0, { seg: 1 });
    f.rbox(0.014, 0.022, 0.92, 0.006, '#fff9e6', 0.43, sy + 0.012, 0, 0, 0, 0, { seg: 1 });
  }
  const zs = [-0.36, -0.18, 0, 0.18, 0.36];
  // row 1 (bottom): aqua soda cans with cream wave
  const row1 = [['#7bd2ce', '#fff0cc', '#ee8a5e'], ['#7bd2ce', '#fff0cc', '#f4c459'], ['#f3b25d', '#fff0cc', '#ee8a5e'], ['#7bd2ce', '#fff0cc', '#ee8a5e'], ['#e98a63', '#fff0cc', '#7bd2ce']];
  row1.forEach((c, i) => addCan(gf, 0.345, 0.82, zs[i], c[0], c[1], c[2]));
  // row 2 (middle): sunset orange / coral cans
  const row2 = [['#f08a5f', '#fff2d2', '#f6c75d'], ['#f3b45a', '#fff2d2', '#f08a5f'], ['#e9795b', '#fff3d6', '#ffd782'], ['#f4c45f', '#fff4dc', '#e9795b'], ['#ee8c60', '#fff2d2', '#8bd7d0']];
  row2.forEach((c, i) => addCan(gf, 0.345, 1.04, zs[i], c[0], c[1], c[2]));
  // row 3 (top): ramune-style glass bottles
  const row3 = [['#a6e0d9', '#e86e4c'], ['#bfe8d8', '#f1c253'], ['#a6e0d9', '#e86e4c'], ['#f6d68f', '#e86e4c'], ['#a6e0d9', '#6bb3b9']];
  row3.forEach((c, i) => addBottle(gf, 0.345, 1.27, zs[i], c[0], c[1]));

  // chrome frame around glass
  f.rbox(0.07, 0.07, 1.03, 0.02, '#7ebbb8', 0.455, 1.588, 0, 0, 0, 0, { seg: 2 });
  f.rbox(0.07, 0.06, 1.03, 0.02, '#7ebbb8', 0.455, 0.713, 0, 0, 0, 0, { seg: 2 });
  for (const sz of [-1, 1]) f.rbox(0.07, 0.94, 0.075, 0.02, '#7ebbb8', 0.455, 1.15, sz * 0.495, 0, 0, 0, { seg: 2 });
  f.rbox(0.016, 0.02, 0.98, 0.008, '#d8f0eb', 0.493, 1.61, 0, 0, 0, 0, { seg: 1 });
  f.rbox(0.016, 0.02, 0.9, 0.008, '#d8f0eb', 0.493, 0.7, 0, 0, 0, 0, { seg: 1 });
  // glass pane + sheen streaks
  glf.plane(0.895, 0.80, '#e4f9f7', 0.445, 1.15, 0, { rot: [0, Math.PI / 2, 0] });
  sf.plane(0.05, 0.68, '#ffffff', 0.45, 1.17, -0.15, { rot: [0, Math.PI / 2, 0.42] });
  sf.plane(0.024, 0.62, '#ffffff', 0.45, 1.16, -0.08, { rot: [0, Math.PI / 2, 0.42] });
  sf.plane(0.032, 0.16, '#ffffff', 0.45, 1.48, 0.28, { rot: [0, Math.PI / 2, 0.42] });
  // warm glow strip at the top of the cavity
  gf.box(0.03, 0.022, 0.86, '#fff3c8', 0.305, 1.53, 0);
  gf.box(0.03, 0.02, 0.86, '#fff0be', 0.305, 0.77, 0);

  /* ---------- lower front: buttons, coin panel, pickup flap, kick plate ---------- */
  f.rbox(0.035, 0.085, 0.55, 0.02, '#4e7980', 0.43, 0.672, -0.15, 0, 0, 0, { seg: 2 });
  const btnCols = ['#ef8a63', '#f4c75d', '#8fd7d0', '#ef8a63', '#f4c75d', '#8fd7d0'];
  for (let i = 0; i < 6; i++) {
    const z = -0.37 + i * 0.088;
    f.rbox(0.034, 0.052, 0.062, 0.015, btnCols[i], 0.452, 0.672, z, 0, 0, 0, { seg: 2 });
    f.rbox(0.012, 0.014, 0.022, 0.005, '#fff8e8', 0.471, 0.69, z, 0, 0, 0, { seg: 1 });
  }
  // coin / control plate
  f.rbox(0.04, 0.31, 0.26, 0.02, '#a9c7c2', 0.432, 0.55, 0.33, 0, 0, 0, { seg: 2 });
  f.rbox(0.02, 0.28, 0.23, 0.015, '#dbe9e2', 0.448, 0.55, 0.33, 0, 0, 0, { seg: 1 });
  d.add(0.17, 0.072, uvOf('coinLabel'), f.matrix([0.461, 0.655, 0.33], [0, Math.PI / 2, 0]));
  f.rbox(0.012, 0.094, 0.046, 0.01, '#e4e8df', 0.457, 0.575, 0.39, 0, 0, 0, { seg: 1 });
  f.rbox(0.014, 0.066, 0.02, 0.006, '#20363c', 0.466, 0.575, 0.39, 0, 0, 0, { seg: 1 });
  f.rbox(0.03, 0.036, 0.05, 0.012, '#e2694a', 0.466, 0.568, 0.30, 0, 0, 0, { seg: 2 });
  f.rbox(0.014, 0.028, 0.086, 0.008, '#20363c', 0.462, 0.492, 0.35, 0, 0, 0, { seg: 1 });
  f.rbox(0.02, 0.014, 0.11, 0.006, '#f2f0e4', 0.464, 0.512, 0.35, 0, 0, 0, { seg: 1 });
  f.rbox(0.036, 0.072, 0.098, 0.016, '#35555c', 0.444, 0.425, 0.35, 0, 0, 0, { seg: 2 });
  f.rbox(0.02, 0.06, 0.076, 0.01, '#8bb5b0', 0.462, 0.425, 0.35, 0, 0.08, 0, { seg: 1 });
  // pickup flap
  f.rbox(0.03, 0.255, 0.64, 0.025, '#263f45', 0.43, 0.335, -0.13, 0, 0, 0, { seg: 2 });
  f.rbox(0.032, 0.208, 0.58, 0.02, '#9bc9c2', 0.448, 0.325, -0.13, 0, 0.06, 0, { seg: 2 });
  f.rbox(0.012, 0.036, 0.5, 0.008, '#e3f4ef', 0.468, 0.405, -0.13, 0, 0, 0, { seg: 1 });
  f.rbox(0.016, 0.034, 0.26, 0.012, '#3e6066', 0.469, 0.36, -0.13, 0, 0, 0, { seg: 2 });
  d.add(0.29, 0.112, uvOf('pickupLabel'), f.matrix([0.445, 0.512, -0.13], [0, Math.PI / 2, 0]));
  for (const [rz, rw] of [[-0.38, 0.07], [-0.13, 0.09], [0.12, 0.06]]) f.rbox(0.014, 0.05, rw, 0.006, '#a9613e', 0.463, 0.238, rz, 0, 0, 0, { seg: 1 });
  // kick plate + rising rust
  f.rbox(0.04, 0.088, 1.06, 0.02, '#496d74', 0.428, 0.176, 0, 0, 0, 0, { seg: 2 });
  for (const [rx, rw] of [[-0.44, 0.13], [-0.1, 0.16], [0.3, 0.12], [0.48, 0.08]]) f.rbox(0.015, 0.05, rw, 0.007, rngPick(A.rng, ['#b5653f', '#9e5738']), 0.45, 0.19, rx, 0, 0, 0, { seg: 1 });
  for (const [rz, rh, rt] of [[-0.5, 0.24, 0.045], [-0.47, 0.14, 0.03], [0.49, 0.3, 0.05], [0.455, 0.16, 0.03], [0.2, 0.1, 0.03]]) f.rbox(0.014, rh, rt, 0.006, '#b5673f', 0.448, 0.34 + rh / 2 - 0.1, rz, 0, 0, 0, { seg: 1, tint: 0.95 });
  // rust corner patches
  for (const [rx, ry, rz, rw, rh] of [[0.432, 0.16, -0.48, 0.13, 0.12], [0.432, 0.15, 0.45, 0.1, 0.14], [-0.43, 0.2, 0.55, 0.1, 0.16], [0.43, 0.3, 0.54, 0.07, 0.12]]) f.rbox(0.02, rh, rw, 0.008, rngPick(A.rng, ['#b5653f', '#a35d3c']), rx, ry, rz, 0, 0, 0, { seg: 1 });

  /* ---------- painted side panel (+Z) ---------- */
  addSignPlane(group, tex.vendingSide, 0.74, 1.34, f, -0.02, 1.0, 0.563, 0, 0, 0);
  f.rbox(0.82, 0.05, 0.035, 0.014, '#8ac3c0', -0.01, 1.80, 0.564, 0, 0, 0, { seg: 1 });
  f.rbox(0.82, 0.06, 0.035, 0.014, '#8ac3c0', -0.01, 0.26, 0.564, 0, 0, 0, { seg: 1 });
  for (const sx of [-0.43, 0.41]) f.rbox(0.035, 1.44, 0.035, 0.014, '#8ac3c0', sx, 1.02, 0.564, 0, 0, 0, { seg: 1 });
  d.add(0.115, 0.084, uvOf('hotTag'), f.matrix([-0.33, 0.375, 0.572], [0, 0, -0.08]));
  d.add(0.115, 0.084, uvOf('hotTag'), f.matrix([0.44, 0.63, 0.03], [0, Math.PI / 2, 0.06]));

  /* ---------- bottle crate beside the machine ---------- */
  {
    const cf = F.of(b, -10.42, 0, -0.15, 0.16);
    cf.rbox(0.3, 0.03, 0.36, 0.012, '#3d88b4', 0, 0.03, 0, 0, 0, 0, { seg: 1 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cf.rbox(0.038, 0.25, 0.038, 0.012, '#4a9cc8', sx * 0.132, 0.14, sz * 0.16, 0, 0, 0, { seg: 1 });
    for (const sy of [0.115, 0.235]) {
      for (const sz of [-1, 1]) cf.rbox(0.32, 0.036, 0.034, 0.01, sy > 0.2 ? '#5aabd6' : '#3f8bb8', 0, sy, sz * 0.163, 0, 0, 0, { seg: 1 });
      for (const sx of [-1, 1]) cf.rbox(0.034, 0.036, 0.3, 0.01, sy > 0.2 ? '#5aabd6' : '#3f8bb8', sx * 0.136, sy, 0, 0, 0, 0, { seg: 1 });
    }
    for (const vx of [-0.075, 0.075]) for (const vz of [-0.1, 0, 0.1]) {
      cf.cyl(0.037, 0.04, 0.17, '#a9dcd6', vx, 0.12, vz, { seg: 10 });
      cf.cyl(0.0385, 0.0385, 0.06, '#fbf2db', vx, 0.135, vz, { seg: 10 });
      cf.cyl(0.039, 0.039, 0.014, '#e98a63', vx, 0.135, vz, { seg: 10 });
      cf.cyl(0.019, 0.036, 0.055, '#a9dcd6', vx, 0.232, vz, { seg: 10 });
      cf.cyl(0.017, 0.017, 0.045, '#a9dcd6', vx, 0.282, vz, { seg: 8 });
      cf.cyl(0.023, 0.023, 0.024, '#e56a4a', vx, 0.315, vz, { seg: 10 });
      const hb = cf.world(vx + 0.03, 0.16, vz + 0.025); shine.sphere(0.012, '#f4ffff', hb.x, hb.y, hb.z, { seg: 6, rings: 4 });
    }
    A.shadow(-10.42, -0.15, 0.56, 0.6, 0.16);
  }

  /* ---------- recycling bin on the far side ---------- */
  {
    const bf = F.of(b, -10.37, 0, -2.27, 0.1);
    for (const [sx, sz] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) bf.rbox(0.07, 0.05, 0.07, 0.015, '#3f5a60', sx, 0.025, sz, 0, 0, 0, { seg: 1 });
    bf.rbox(0.42, 0.56, 0.42, 0.06, '#8bcfc8', 0, 0.34, 0, 0, 0, 0, { seg: 3 });
    bf.rbox(0.46, 0.075, 0.46, 0.035, '#f0ecd8', 0, 0.64, 0, 0, 0, 0, { seg: 2 });
    bf.rbox(0.28, 0.028, 0.11, 0.012, '#34525a', 0, 0.675, 0.02, 0, 0, 0, { seg: 2 });
    bf.rbox(0.16, 0.018, 0.2, 0.008, '#6aa9a7', 0, 0.685, -0.09, 0, 0, 0, { seg: 1 });
    bf.rbox(0.44, 0.035, 0.44, 0.015, '#8a563a', 0, 0.075, 0, 0, 0, 0, { seg: 1 });
    for (const [sx, sw] of [[-0.14, 0.1], [0.12, 0.12]]) bf.rbox(sw, 0.05, 0.02, 0.008, '#b5653f', sx, 0.12, 0.212, 0, 0, 0, { seg: 1 });
    d.add(0.30, 0.22, uvOf('binLabel'), bf.matrix([0, 0.38, 0.216], [0, 0, 0]));
    d.add(0.30, 0.22, uvOf('binLabel'), bf.matrix([0.216, 0.38, 0], [0, Math.PI / 2, 0]));
    A.shadow(-10.37, -2.27, 0.68, 0.64, 0.1);
  }

  /* ---------- rusty corrugated awning on teal posts ---------- */
  const yAw = (x) => 2.665 - (x + 0.78) * 0.1667;
  for (const pz of [-0.96, 0.96]) {
    f.rbox(0.17, 0.055, 0.17, 0.02, '#876146', -0.64, 0.028, pz, 0, 0, 0, { seg: 2 });
    f.cyl(0.04, 0.048, 1.2, '#5a858a', -0.64, 0.63, pz, { seg: 10 });
    f.cyl(0.037, 0.041, 0.55, '#b06743', -0.64, 1.51, pz, { seg: 10 });
    f.cyl(0.034, 0.038, 0.6, '#5a858a', -0.64, 2.08, pz, { seg: 10 });
    for (const cy of [0.34, 1.24, 1.79]) f.cyl(0.056, 0.056, 0.055, '#8a5a3f', -0.64, cy, pz, { seg: 10 });
    f.rod([-0.64, 2.0, pz], [-0.14, 2.42, pz], 0.024, 0.032, '#577f86', { seg: 8 });
    f.rod([-0.64, 1.62, pz], [-0.3, 1.98, pz], 0.02, 0.024, '#9b5a3c', { seg: 8 });
    f.sphere(0.052, '#3f666c', -0.64, 2.42, pz, { seg: 8, rings: 6 });
    A.shadow(V.x - 0.64, V.z + pz, 0.42, 0.42, 0);
  }
  const awCols = ['#b4d2c7', '#d9d4b9', '#c4d8cb', '#e3dcc4'];
  for (let i = 0; i < 15; i++) {
    const z = -1.05 + i * 0.15;
    const xsA = [-0.78, -0.3, 0.24, 0.78];
    for (let k = 0; k < 3; k++) {
      let c = awCols[Math.floor(A.rng() * awCols.length)];
      if (k === 2 && A.rng() < 0.36) c = A.rng() < 0.5 ? '#b5653f' : '#9e5738';
      else if (k === 0 && A.rng() < 0.24) c = '#a36140';
      else if (k === 1 && A.rng() < 0.14) c = '#c07a4c';
      const x0 = xsA[k], x1 = xsA[k + 1];
      f.rod([x0, yAw(x0), z], [x1, yAw(x1), z], 0.053, 0.053, c, { seg: 8 });
    }
    f.sphere(0.054, A.rng() < 0.4 ? '#a5633f' : awCols[i % 4], 0.79, yAw(0.78), z, { seg: 8, rings: 5 });
    f.sphere(0.054, A.rng() < 0.4 ? '#a5633f' : awCols[(i + 2) % 4], -0.79, yAw(-0.78), z, { seg: 8, rings: 5 });
  }
  for (const px of [-0.56, 0.0, 0.56]) {
    f.rbox(0.055, 0.055, 2.16, 0.015, '#486f75', px, yAw(px) - 0.078, 0, 0, 0, 0, { seg: 2 });
    f.rbox(0.1, 0.022, 0.16, 0.008, '#a3603e', px, yAw(px) - 0.105, 0.42 + px * 0.6, 0, 0, 0, { seg: 1 });
  }
  f.rbox(0.05, 0.105, 2.14, 0.02, '#b2633f', 0.79, 2.34, 0, 0, 0, 0, { seg: 2 });
  f.rbox(0.022, 0.024, 2.1, 0.008, '#e8b58a', 0.815, 2.315, 0, 0, 0, 0, { seg: 1 });
  for (const rz of [-0.8, -0.2, 0.45, 0.9]) f.rbox(0.02, 0.09, 0.13, 0.006, rngPick(A.rng, ['#8c4f35', '#6e3c2e']), 0.815, 2.34, rz, 0, 0, 0, { seg: 1 });
  // side fascia bars
  for (const sz of [-1, 1]) f.rod([-0.78, yAw(-0.78) - 0.01, sz * 1.085], [0.79, yAw(0.78) - 0.01, sz * 1.085], 0.035, 0.035, '#557d82', { seg: 8 });
  // hanging つめた〜い tag + its strings
  d.add(0.34, 0.272, uvOf('coldTag'), f.matrix([0.88, 2.15, 0.28], [0, 1.14, 0.05]));
  f.rod([0.79, 2.37, 0.17], [0.84, 2.285, 0.2], 0.007, 0.007, '#d8c8a4', { seg: 5 });
  f.rod([0.79, 2.37, 0.39], [0.88, 2.285, 0.36], 0.007, 0.007, '#d8c8a4', { seg: 5 });

  /* ---------- one small warm PointLight for the glow spill ---------- */
  const pl = new THREE.PointLight('#ffd8a2', 3.2, 4.2, 2.0);
  pl.position.set(V.x + 0.72, 1.45, V.z + 0.05);
  pl.name = 'vending-warm-glow';
  group.add(pl);
  A.light = pl;
  A.shadow(V.x - 0.08, V.z, 1.95, 1.72, 0);
  A.shadow(V.x - 0.08, V.z, 1.5, 1.3, 0);
}

function rngPick(rng, arr) { return arr[Math.floor(rng() * arr.length) % arr.length]; }

/** self-lit soda can inside the vending display */
function addCan(gf, x, shelfY, z, body, band, accent) {
  const cf = gf.child(x, shelfY, z);
  cf.cyl(0.044, 0.044, 0.19, body, 0, 0.102, 0, { seg: 12 });
  cf.cyl(0.0455, 0.0455, 0.072, band, 0, 0.103, 0, { seg: 12 });
  cf.cyl(0.0458, 0.0458, 0.014, accent, 0, 0.103, 0, { seg: 12 });
  cf.cyl(0.046, 0.046, 0.018, '#eef3ea', 0, 0.197, 0, { seg: 12 });
  cf.cyl(0.046, 0.046, 0.014, '#d7e0d8', 0, 0.01, 0, { seg: 12 });
  cf.cyl(0.02, 0.024, 0.008, '#f4f8f0', 0, 0.208, 0, { seg: 10 });
  cf.box(0.008, 0.13, 0.014, '#ffffff', 0.041, 0.1, 0.012, 0, 0, 0, { tint: 0.95 });
  // little fruit / wave dot
  cf.sphere(0.018, '#fff8e8', 0.02, 0.103, 0.043, { seg: 7, rings: 5, scale: [1, 1, 0.4] });
}

/** ramune-style glass bottle inside the vending display */
function addBottle(gf, x, shelfY, z, glass, cap) {
  const cf = gf.child(x, shelfY, z);
  cf.cyl(0.043, 0.046, 0.15, glass, 0, 0.086, 0, { seg: 12 });
  cf.cyl(0.048, 0.048, 0.075, '#fff4dc', 0, 0.086, 0, { seg: 12 });
  cf.cyl(0.0488, 0.0488, 0.016, cap, 0, 0.086, 0, { seg: 12 });
  cf.cyl(0.018, 0.043, 0.056, glass, 0, 0.188, 0, { seg: 12 });
  cf.cyl(0.016, 0.018, 0.048, glass, 0, 0.238, 0, { seg: 10 });
  cf.cyl(0.023, 0.023, 0.026, cap, 0, 0.272, 0, { seg: 10 });
  cf.box(0.008, 0.1, 0.014, '#ffffff', 0.042, 0.09, 0.01, 0, 0, 0, { tint: 0.95 });
  cf.sphere(0.014, '#ffffff', 0.03, 0.17, 0.03, { seg: 6, rings: 4 });
}

/* ============================================================================
 *  E · wet styrofoam fish boxes, blue turnover baskets, open fish + ice box
 * ============================================================================ */

const BOX = { w: 0.68, h: 0.24, d: 0.42 };

/** closed styrofoam fish box, origin at bottom centre */
function fishBoxAt(A, g, labelName = 'fishA') {
  const { toon: b, shine } = A;
  const { w, h, d } = BOX;
  const sf = new F(shine, g.base);
  g.rbox(w, h * 0.72, d, 0.036, '#e9ece3', 0, h * 0.36, 0, 0, 0, 0, { seg: 2 });
  g.rbox(w * 1.015, h * 0.36, d * 1.015, 0.032, '#f7f6ef', 0, h * 0.83, 0, 0, 0, 0, { seg: 2 });
  g.rbox(w * 1.02, 0.016, d * 1.02, 0.007, '#aabfbd', 0, h * 0.69, 0, 0, 0, 0, { seg: 1 });
  g.rbox(w * 0.97, 0.03, d * 0.97, 0.01, '#c2d1ce', 0, 0.026, 0, 0, 0, 0, { seg: 1 });
  // packing tape bands
  for (const sx of [-0.3, 0.31]) g.rbox(0.065, h * 0.32, d * 1.03, 0.006, '#c6e2df', sx * w, h * 0.84, 0, 0, 0, 0, { seg: 1 });
  // highlight lip
  g.rbox(w * 0.74, 0.012, 0.02, 0.005, '#ffffff', 0, h * 0.925, d * 0.505, 0, 0, 0, { seg: 1 });
  g.rbox(w * 0.6, 0.012, 0.016, 0.005, '#eef6f2', 0.02, h * 0.925, d * 0.508, 0, 0, 0, { seg: 1 });
  // printed 潮見港 / 鮮魚 labels (front + visible end)
  A.decals.add(0.54, 0.20, uvOf(labelName), g.matrix([0, h * 0.42, d * 0.5 + 0.008], [0, 0, 0.018]));
  A.decals.add(0.27, 0.15, uvOf(labelName === 'fishA' ? 'fishB' : 'fishA'), g.matrix([w * 0.5 + 0.008, h * 0.43, 0], [0, Math.PI / 2, 0]));
  // wet beads on the lid
  for (const [bx, by, bz, br] of [[-0.24, h * 0.93, 0.1, 0.018], [0.16, h * 0.94, -0.08, 0.014], [0.27, h * 0.9, 0.14, 0.016], [-0.05, h * 0.94, 0.13, 0.012]]) {
    const p = g.world(bx, by, bz); shine.sphere(br, '#e9fcff', p.x, p.y, p.z, { seg: 7, rings: 5, scale: [1, 0.68, 1] });
  }
  // a wet runnel on the front
  const rp = g.world(-0.12, h * 0.22, d * 0.5 + 0.006);
  shine.sphere(0.012, '#d3f0f3', rp.x, rp.y, rp.z, { seg: 6, rings: 4, scale: [0.8, 2.4, 0.5] });
}

/** little silver fish lying on ice; local +X = head, y up */
function addFish(A, g, color = {}) {
  const main = color.main || '#d6e4e5', stripe = color.stripe || '#6e9dab', fin = color.fin || '#7fa7b2';
  g.sphere(1, main, 0, 0, 0, { scale: [0.15, 0.04, 0.055], seg: 12, rings: 8 });
  g.sphere(1, '#f5faf5', 0.012, -0.027, 0, { scale: [0.105, 0.02, 0.038], seg: 10, rings: 6 });
  g.sphere(1, stripe, 0, 0.021, 0, { scale: [0.125, 0.023, 0.04], seg: 10, rings: 6 });
  g.sphere(1, '#eefafa', 0.018, 0.034, 0, { scale: [0.062, 0.008, 0.02], seg: 8, rings: 5 });
  // forked tail + fins
  for (const tz of [-1, 1]) g.sphere(1, fin, -0.178, 0.008, tz * 0.03, { scale: [0.06, 0.015, 0.022], rot: [0, tz * 0.55, 0.08], seg: 8, rings: 5 });
  g.sphere(1, fin, -0.01, 0.046, 0, { scale: [0.052, 0.025, 0.012], seg: 8, rings: 5 });
  g.sphere(1, fin, 0.055, -0.018, 0.05, { scale: [0.036, 0.013, 0.016], rot: [0.35, 0.2, 0.4], seg: 7, rings: 4 });
  // eyes
  for (const tz of [-1, 1]) {
    g.sphere(0.0125, '#fff9e8', 0.106, 0.006, tz * 0.045, { seg: 7, rings: 5 });
    g.sphere(0.008, '#1e3c46', 0.109, 0.007, tz * 0.054, { seg: 6, rings: 4 });
  }
  // gill hint
  g.sphere(0.012, '#8fb4bd', 0.074, 0.0, 0.045, { scale: [0.3, 1.2, 0.4], seg: 6, rings: 4 });
}

/** open fish box with crushed ice + silvery fish, origin at bottom centre */
function openFishBoxAt(A, g) {
  const { w, h, d } = BOX;
  const { shine } = A;
  const sf = new F(shine, g.base);
  g.rbox(w, 0.05, d, 0.02, '#e4e9e1', 0, 0.025, 0, 0, 0, 0, { seg: 1 });
  for (const sz of [-1, 1]) g.rbox(w, 0.2, 0.045, 0.02, '#f4f5ee', 0, 0.125, sz * (d / 2 - 0.022), 0, 0, 0, { seg: 2 });
  for (const sx of [-1, 1]) g.rbox(0.045, 0.2, d - 0.045, 0.02, '#f4f5ee', sx * (w / 2 - 0.022), 0.125, 0, 0, 0, 0, { seg: 2 });
  // thick lip
  g.rbox(w + 0.006, 0.026, 0.052, 0.01, '#fbfbf5', 0, 0.218, d / 2 - 0.022, 0, 0, 0, { seg: 1 });
  g.rbox(w + 0.006, 0.026, 0.052, 0.01, '#f2f4ec', 0, 0.218, -(d / 2 - 0.022), 0, 0, 0, { seg: 1 });
  // prints
  A.decals.add(0.5, 0.136, uvOf('fishA'), g.matrix([0, 0.118, d / 2 + 0.008], [0, 0, 0.018]));
  A.decals.add(0.25, 0.14, uvOf('fishB'), g.matrix([w / 2 + 0.008, 0.12, 0], [0, Math.PI / 2, 0]));
  // crushed ice bed + chips
  g.rbox(w - 0.11, 0.045, d - 0.11, 0.018, '#cfeceb', 0, 0.135, 0, 0, 0, 0, { seg: 2 });
  g.rbox(w - 0.2, 0.04, d - 0.2, 0.018, '#e6f8f6', 0, 0.155, 0.01, 0, 0, 0, { seg: 2 });
  const iceCols = ['#f7ffff', '#d5f1f2', '#bfe6e9', '#eafbfa', '#a9dce3'];
  for (let i = 0; i < 16; i++) {
    const ix = (A.rng() - 0.5) * (w - 0.16), iz = (A.rng() - 0.5) * (d - 0.16);
    const s = 0.045 + A.rng() * 0.05;
    g.rbox(s, s * 0.55, s * 0.8, 0.012, rngPick(A.rng, iceCols), ix, 0.17 + A.rng() * 0.022, iz, A.rng() * 3, A.rng() * 0.5, A.rng() * 0.5, { seg: 1 });
  }
  // fish (heads poking out over the rim at the camera side)
  const fishDefs = [
    { x: -0.2, z: 0.03, y: 0.205, ry: 0.16, roll: 0.06, tint: { main: '#d9e6e6', stripe: '#6a99a8' } },
    { x: 0.08, z: -0.06, y: 0.218, ry: -0.1, roll: -0.08, tint: { main: '#e2ecea', stripe: '#79a4ad' } },
    { x: 0.15, z: 0.1, y: 0.212, ry: 0.42, roll: 0.1, tint: { main: '#cfdfe2', stripe: '#638f9f' } },
    { x: -0.1, z: -0.09, y: 0.2, ry: -0.34, roll: -0.04, tint: { main: '#d3e2e4', stripe: '#6f9ba8' } },
  ];
  for (const fd of fishDefs) {
    const ff = g.child(fd.x, fd.y, fd.z, fd.ry, 0, fd.roll);
    addFish(A, ff, fd.tint);
  }
  // a lemon wedge + green shiso leaf for colour
  const lf = g.child(0.25, 0.225, -0.09, 0.4);
  lf.sphere(0.048, '#f7da69', 0, 0, 0, { scale: [1, 0.45, 0.72], seg: 10, rings: 6 });
  lf.sphere(0.03, '#fff6c8', 0, 0.017, 0, { scale: [1, 0.32, 0.7], seg: 8, rings: 5 });
  const leaf = g.child(-0.26, 0.215, -0.12, 0.6, -0.1, 0.08);
  leaf.sphere(0.06, '#6fa77a', 0, 0, 0, { scale: [1, 0.14, 0.62], seg: 9, rings: 5 });
  leaf.sphere(0.04, '#94c796', 0, 0.012, 0, { scale: [1, 0.1, 0.5], seg: 8, rings: 4 });
  // wet glints
  for (const [bx, by, bz, br] of [[-0.24, 0.228, 0.15, 0.018], [0.2, 0.23, 0.16, 0.015], [-0.02, 0.235, -0.15, 0.014], [0.29, 0.22, 0.02, 0.013]]) {
    const p = g.world(bx, by, bz); shine.sphere(br, '#f2feff', p.x, p.y, p.z, { seg: 7, rings: 5, scale: [1, 0.7, 1] });
  }
}

/** blue perforated plastic turnover basket, origin at bottom centre */
function turnoverBasketAt(A, g, opts = {}) {
  const { w = 0.56, h = 0.3, d = 0.4, tank = false } = opts;
  const blue = '#3f8fc0', blueL = '#5aaad4', blueD = '#2f76a3', blueDeep = '#24597a';
  g.rbox(w * 0.96, 0.035, d * 0.96, 0.02, blueD, 0, 0.03, 0, 0, 0, 0, { seg: 1 });
  // corner posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.rbox(0.044, h, 0.044, 0.014, blueL, sx * (w / 2 - 0.03), h / 2 + 0.012, sz * (d / 2 - 0.03), 0, 0, 0, { seg: 1 });
  // horizontal bands
  for (const [by, bc] of [[h * 0.42, blue], [h * 0.7, blue]]) {
    for (const sz of [-1, 1]) g.rbox(w, 0.034, 0.026, 0.009, bc, 0, by, sz * (d / 2 - 0.013), 0, 0, 0, { seg: 1 });
    for (const sx of [-1, 1]) g.rbox(0.026, 0.034, d - 0.04, 0.009, bc, sx * (w / 2 - 0.013), by, 0, 0, 0, 0, { seg: 1 });
  }
  // top rim (brighter) + cel highlight
  for (const sz of [-1, 1]) {
    g.rbox(w + 0.03, 0.052, 0.042, 0.014, blueL, 0, h + 0.012, sz * (d / 2 - 0.01), 0, 0, 0, { seg: 2 });
    g.rbox(w * 0.86, 0.012, 0.02, 0.005, '#b3e0ef', 0, h + 0.042, sz * (d / 2 - 0.006), 0, 0, 0, { seg: 1 });
  }
  for (const sx of [-1, 1]) g.rbox(0.042, 0.052, d + 0.008, 0.014, blueL, sx * (w / 2 - 0.01), h + 0.012, 0, 0, 0, 0, { seg: 2 });
  // vertical ribs leaving perforations
  for (const sx of [-0.33, -0.11, 0.11, 0.33]) for (const sz of [-1, 1]) g.rbox(0.028, h - 0.045, 0.022, 0.008, '#3989b8', sx * w, h / 2 + 0.008, sz * (d / 2 - 0.011), 0, 0, 0, { seg: 1 });
  for (const sz of [-0.27, 0, 0.27]) for (const sx of [-1, 1]) g.rbox(0.022, h - 0.045, 0.028, 0.008, '#3989b8', sx * (w / 2 - 0.011), h / 2 + 0.008, sz * d, 0, 0, 0, { seg: 1 });
  // handle cut-outs
  for (const sx of [-1, 1]) g.rbox(0.02, 0.062, 0.15, 0.02, blueDeep, sx * (w / 2 + 0.004), h * 0.62, 0, 0, 0, 0, { seg: 2 });
  // label
  A.decals.add(0.22, 0.176, uvOf('crateLabel'), g.matrix([0, h * 0.52, d / 2 + 0.008], [0, 0, 0.02]));
  A.decals.add(0.22, 0.176, uvOf('crateLabel'), g.matrix([w / 2 + 0.008, h * 0.52, 0], [0, Math.PI / 2, 0]));
  if (tank) {
    // a dome lid? (kept simple: folded damp cloth over the rim)
    g.rbox(0.34, 0.028, 0.3, 0.012, '#c6e5df', 0.02, h + 0.045, 0.01, 0.1, 0, 0.04, { seg: 2 });
    g.rbox(0.3, 0.2, 0.028, 0.012, '#b3dcd7', 0.05, h - 0.055, d / 2 + 0.03, 0.06, 0, 0.02, { seg: 2 });
    g.rbox(0.24, 0.06, 0.03, 0.012, '#d4ece6', 0.04, h + 0.06, 0.06, 0.1, 0, 0, { seg: 2 });
  }
}

function buildCrates(A) {
  const { toon: b } = A;

  /* ---------- warehouse front wall: two clusters around (-6.4,-4.9) & (-5.2,-4.8) ---------- */
  {
    const f = F.of(b, -6.42, 0, -4.97, 0.05);
    fishBoxAt(A, f.child(-0.36, 0, 0.02, 0.05), 'fishA');
    fishBoxAt(A, f.child(0.36, 0, -0.01, -0.04), 'fishB');
    fishBoxAt(A, f.child(-0.37, 0.24, 0.0, -0.03), 'fishB');
    openFishBoxAt(A, f.child(0.35, 0.24, 0.01, 0.05));
    fishBoxAt(A, f.child(-0.36, 0.48, 0.02, 0.07), 'fishA');
    // small loose ice chip / label corner
    A.shadow(-6.4, -4.93, 1.56, 0.88, 0.05);
    A.shadow(-6.4, -4.93, 1.25, 0.68, 0.05);
  }
  {
    const f = F.of(b, -4.98, 0, -4.95, -0.05);
    turnoverBasketAt(A, f.child(-0.32, 0, 0.02, 0.05));
    turnoverBasketAt(A, f.child(-0.31, 0.30, 0.012, -0.06), { tank: true });
    fishBoxAt(A, f.child(0.31, 0, 0.0, 0.05), 'fishA');
    fishBoxAt(A, f.child(0.31, 0.24, 0.01, -0.04), 'fishB');
    openFishBoxAt(A, f.child(0.3, 0.48, 0.01, 0.03));
    A.shadow(-4.98, -4.92, 1.44, 0.86, -0.05);
    A.shadow(-5.02, -4.92, 1.1, 0.66, -0.05);
  }

  /* ---------- back wharf clusters around (2.5,-8.2), (3.4,-8.6), (2.9,-9.6) ---------- */
  {
    const f = F.of(b, 2.46, 0, -8.15, 0.1);
    fishBoxAt(A, f.child(-0.06, 0, 0.23, 0.04), 'fishA');
    fishBoxAt(A, f.child(-0.04, 0, -0.23, -0.05), 'fishB');
    fishBoxAt(A, f.child(-0.05, 0.24, 0.0, 0.04), 'fishB');
    openFishBoxAt(A, f.child(-0.04, 0.48, 0.0, -0.04));
    A.shadow(2.47, -8.12, 0.94, 1.15, 0.1);
    A.shadow(2.47, -8.12, 0.72, 0.92, 0.1);
  }
  {
    const f = F.of(b, 3.34, 0, -8.68, -0.06);
    turnoverBasketAt(A, f.child(-0.18, 0, 0.05, 0.05));
    turnoverBasketAt(A, f.child(-0.16, 0.30, 0.06, 0.12));
    fishBoxAt(A, f.child(0.32, 0, -0.02, -0.06), 'fishA');
    fishBoxAt(A, f.child(0.32, 0.24, 0.0, 0.05), 'fishB');
    fishBoxAt(A, f.child(0.31, 0.48, 0.0, -0.03), 'fishA');
    // a little fish tail poking from the top basket
    const tf = f.child(-0.14, 0.64, 0.08, 0.5, -0.5, 0.15);
    tf.sphere(1, '#8fb4bd', 0, 0, 0, { scale: [0.075, 0.018, 0.036], seg: 8, rings: 5 });
    tf.sphere(1, '#6e9dab', -0.08, 0.01, 0, { scale: [0.06, 0.014, 0.05], rot: [0, 0, 0.3], seg: 8, rings: 5 });
    A.shadow(3.34, -8.68, 1.24, 0.86, -0.06);
    A.shadow(3.36, -8.67, 0.94, 0.64, -0.06);
  }
  {
    const f = F.of(b, 2.93, 0, -9.62, -0.05);
    fishBoxAt(A, f.child(0.0, 0, 0.23, 0.03), 'fishA');
    fishBoxAt(A, f.child(0.02, 0, -0.23, -0.04), 'fishB');
    fishBoxAt(A, f.child(0.0, 0.24, -0.02, 0.05), 'fishB');
    turnoverBasketAt(A, f.child(0.02, 0.48, 0.0, 0.06), { tank: true });
    // bucket on top / beside
    const bf = f.child(0.42, 0.0, 0.36, 0.4);
    bucketAt(A, bf, { color: '#4a9fce', r: 0.14, h: 0.24 });
    A.shadow(2.93, -9.6, 0.98, 1.1, -0.05);
    A.shadow(2.93, -9.6, 0.72, 0.9, -0.05);
  }
}

/* ============================================================================
 *  Animated geometry builders: fishing-net mesh + cloth mesh (pennants/windsock)
 * ============================================================================ */

class NetGeo {
  constructor() { this.pos = []; this.uv = []; this.sway = []; this.phase = []; }
  _v(p, u, v, s, ph) { this.pos.push(p[0], p[1], p[2]); this.uv.push(u, v); this.sway.push(s); this.phase.push(ph); }
  tri(a, b, c, ua, ub, uc, sa, sb, sc, ph) { this._v(a, ua[0], ua[1], sa, ph); this._v(b, ub[0], ub[1], sb, ph); this._v(c, uc[0], uc[1], sc, ph); }
  quad(a, b, c, d, ua, ub, uc, ud, s, ph) {
    this.tri(a, b, c, ua, ub, uc, s[0], s[1], s[2], ph);
    this.tri(a, c, d, ua, uc, ud, s[0], s[2], s[3], ph);
  }
  build(material, name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1));
    g.setAttribute('aPhase', new THREE.Float32BufferAttribute(this.phase, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.name = name; m.frustumCulled = false;
    m.userData.noOutline = true;
    return m;
  }
}

const _colCache = new Map();
function col3(hex) {
  let c = _colCache.get(hex);
  if (!c) { const cc = new THREE.Color(hex); c = [cc.r, cc.g, cc.b]; _colCache.set(hex, c); }
  return c;
}

class ClothGeo {
  constructor() { this.pos = []; this.uv = []; this.col = []; this.sway = []; this.phase = []; this.kind = []; }
  _v(p, u, v, c, s, ph, k) {
    this.pos.push(p[0], p[1], p[2]); this.uv.push(u, v);
    this.col.push(c[0], c[1], c[2]); this.sway.push(s); this.phase.push(ph); this.kind.push(k);
  }
  tri(pa, pb, pc, ua, ub, uc, ca, cb, cc, sa, sb, sc, ph, k) {
    this._v(pa, ua[0], ua[1], ca, sa, ph, k); this._v(pb, ub[0], ub[1], cb, sb, ph, k); this._v(pc, uc[0], uc[1], cc, sc, ph, k);
  }
  build(material, name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1));
    g.setAttribute('aPhase', new THREE.Float32BufferAttribute(this.phase, 1));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.name = name; m.frustumCulled = false;
    m.userData.noOutline = true;
    return m;
  }
}

/* ============================================================================
 *  F · iron net-drying rack with draped nets, floats garland and big glass floats
 * ============================================================================ */

function buildNetRack(A) {
  const { toon: b, shine, netGeo: ng } = A;
  const RX = -8.75;
  const rng = A.rng;

  // end frames
  for (const fz of [0.76, 2.86]) {
    for (const sx of [-1, 1]) {
      const lx = RX + sx * 0.46;
      b.cylBetween([lx, 0.06, fz], [lx, 0.62, fz], 0.05, 0.056, '#a86542');
      b.cylBetween([lx, 0.6, fz], [lx, 1.55, fz], 0.046, 0.051, '#5d9297');
      b.cylBetween([lx, 1.52, fz], [lx, 2.3, fz], 0.043, 0.047, '#68999b');
      for (const cy of [0.16, 0.62, 1.54, 2.12]) b.cyl(0.063, 0.063, 0.065, '#a3603f', lx, cy, fz, { seg: 12 });
      b.rbox(0.19, 0.055, 0.19, 0.02, '#7f9697', lx, 0.03, fz, 0, 0, 0, { seg: 2 });
      b.rbox(0.17, 0.025, 0.17, 0.01, '#a3603f', lx, 0.012, fz, 0, 0, 0, { seg: 1 });
      b.sphere(0.058, '#5d9297', lx, 2.32, fz, { seg: 10, rings: 7 });
      // bolt heads
      for (const [bx, bz2] of [[sx * 0.06, 0.07], [sx * 0.06, -0.07]]) b.sphere(0.017, '#5c7e80', lx + bx, 0.06, fz + bz2, { seg: 7, rings: 5 });
    }
    b.cylBetween([RX - 0.47, 2.31, fz], [RX, 2.36, fz], 0.038, 0.041, '#5d9297');
    b.cylBetween([RX, 2.36, fz], [RX + 0.47, 2.31, fz], 0.038, 0.041, '#5d9297');
    // diagonal braces
    b.cylBetween([RX - 0.45, 0.5, fz], [RX - 0.05, 2.06, fz], 0.024, 0.028, '#8f5d43');
    b.cylBetween([RX + 0.45, 0.5, fz], [RX + 0.05, 2.06, fz], 0.024, 0.028, '#6a9797');
    b.sphere(0.052, '#8f5d43', RX - 0.05, 2.06, fz, { seg: 8, rings: 6 });
  }
  // long top bar (alternating teal / rust)
  b.cylBetween([RX, 2.36, 0.7], [RX, 2.36, 1.36], 0.042, 0.043, '#5d9297');
  b.cylBetween([RX, 2.36, 1.36], [RX, 2.36, 1.82], 0.041, 0.043, '#a66340');
  b.cylBetween([RX, 2.36, 1.82], [RX, 2.36, 2.92], 0.04, 0.042, '#659698');
  for (const cz of [1.36, 1.82]) b.cyl(0.053, 0.053, 0.075, '#8a5a3f', RX, 2.36, cz, { rot: [Math.PI / 2, 0, 0], seg: 10 });
  for (const fz of [0.74, 2.88]) b.cyl(0.054, 0.054, 0.08, '#8a5a3f', RX, 2.36, fz, { rot: [Math.PI / 2, 0, 0], seg: 10 });
  // lower front bar on the camera side for the second net
  b.cylBetween([RX + 0.46, 1.63, 1.74], [RX + 0.46, 1.63, 2.16], 0.032, 0.035, '#a66340');
  b.cylBetween([RX + 0.46, 1.63, 2.16], [RX + 0.46, 1.63, 2.94], 0.031, 0.034, '#5d9297');
  b.cylBetween([RX + 0.46, 1.63, 1.74], [RX + 0.36, 1.92, 1.74], 0.022, 0.025, '#5d9297');
  b.cylBetween([RX + 0.46, 1.63, 2.84], [RX + 0.46, 1.98, 2.84], 0.022, 0.025, '#5d9297');
  for (const cz of [1.74, 2.87]) b.cyl(0.045, 0.045, 0.065, '#a3603f', RX + 0.46, 1.63, cz, { rot: [Math.PI / 2, 0, 0], seg: 9 });

  /* ---------- draped net panels ---------- */
  // N1: big net draped over the top bar (front + back sides)
  {
    const z0 = 0.98, z1 = 2.28, nz = 16, ns = 24, thickX = 0.42, phase = 0.4, yTop = 2.385;
    const grid = [];
    for (let i = 0; i <= nz; i++) {
      const z = lerp(z0, z1, i / nz);
      const row = [];
      for (let j = 0; j <= ns; j++) {
        const s = j / ns;
        const t = Math.abs(s - 0.5) * 2;
        const side = s < 0.5 ? 1 : -1;
        const wob = Math.sin(z * 5.1 + phase) * 0.028 + Math.sin(z * 11.3 + phase * 2) * 0.012;
        const drop = (s < 0.5 ? 0.52 : 0.74) + Math.sin(z * 7.0 + phase * 1.3) * 0.075 + Math.sin(z * 14.0 + phase) * 0.035;
        const x = RX + side * thickX * Math.pow(t, 0.92) + wob * t;
        const y = yTop - (yTop - drop) * Math.pow(t, 1.08);
        row.push([x, y, z, t]);
      }
      grid.push(row);
    }
    for (let i = 0; i < nz; i++) for (let j = 0; j < ns; j++) {
      const a = grid[i][j], b2 = grid[i + 1][j], c = grid[i + 1][j + 1], d2 = grid[i][j + 1];
      const u0 = i / nz, u1 = (i + 1) / nz;
      const vA = 1 - a[3], vB = 1 - d2[3];
      const ph = phase + (a[2] + b2[2]) * 0.5;
      const sw = [a[3], b2[3], c[3], d2[3]].map(v => Math.pow(v, 1.35) * 0.95);
      ng.quad(a, b2, c, d2, [u0, vA], [u1, vA], [u1, vB], [u0, vB], sw, ph);
    }
    // floats tied along the front hem + a couple clipped mid-net
    const hemCols = ['#ef8460', '#f4c65a', '#9fe0d3', '#f3ead2', '#ee7d5c', '#8fd6cf', '#f4c65a'];
    for (let i = 0; i < 7; i++) {
      const z = z0 + 0.1 + i * (z1 - z0 - 0.2) / 6;
      const y = 0.52 + Math.sin(z * 7.0 + phase * 1.3) * 0.075 + Math.sin(z * 14.0 + phase) * 0.035;
      const r = 0.058 + (i % 2) * 0.012;
      b.sphere(r, hemCols[i], RX + 0.43, y + 0.02, z, { seg: 11, rings: 8, scale: [1, 0.9, 1] });
      b.sphere(r * 0.25, '#f2fffd', RX + 0.43 + r * 0.5, y + 0.02 + r * 0.45, z + r * 0.55, { seg: 6, rings: 4 });
      b.cyl(0.014, 0.017, 0.05, '#b8c9c2', RX + 0.43, y + 0.075, z, { seg: 6 });
    }
    for (const [fz, fy, fc] of [[1.28, 1.48, '#f4c65a'], [1.72, 1.7, '#ef8460'], [2.08, 1.36, '#9fe0d3']]) {
      const x = RX + thickX * Math.pow((yTop - fy) / (yTop - 0.6), 1 / 1.08) + 0.035;
      b.sphere(0.062, fc, x, fy, fz, { seg: 11, rings: 8 });
      b.sphere(0.017, '#f4fffd', x + 0.03, fy + 0.03, fz + 0.035, { seg: 6, rings: 4 });
    }
  }
  // N2: shorter bunched net on the right end
  {
    const z0 = 2.34, z1 = 2.93, nz = 7, ns = 20, thickX = 0.38, phase = 2.1, yTop = 2.385;
    const grid = [];
    for (let i = 0; i <= nz; i++) {
      const z = lerp(z0, z1, i / nz);
      const row = [];
      for (let j = 0; j <= ns; j++) {
        const s = j / ns, t = Math.abs(s - 0.5) * 2, side = s < 0.5 ? 1 : -1;
        const drop = (s < 0.5 ? 1.04 : 1.18) + Math.sin(z * 9 + phase) * 0.06;
        const x = RX + side * thickX * (0.72 + 0.28 * t) * Math.pow(t, 0.9) + Math.sin(z * 8 + phase) * 0.02 * t;
        const y = yTop - (yTop - drop) * Math.pow(t, 1.05);
        row.push([x, y, z, t]);
      }
      grid.push(row);
    }
    for (let i = 0; i < nz; i++) for (let j = 0; j < ns; j++) {
      const a = grid[i][j], b2 = grid[i + 1][j], c = grid[i + 1][j + 1], d2 = grid[i][j + 1];
      const u0 = 0.02 + 0.96 * i / nz, u1 = 0.02 + 0.96 * (i + 1) / nz;
      const vA = 1 - a[3], vB = 1 - d2[3];
      const sw = [a[3], b2[3], c[3], d2[3]].map(v => Math.pow(v, 1.3) * 0.8);
      ng.quad(a, b2, c, d2, [u0, vA], [u1, vA], [u1, vB], [u0, vB], sw, phase + (a[2] + b2[2]) * 0.5);
    }
    // hem float
    b.sphere(0.06, '#f3ead2', RX + 0.36, 1.06, 2.62, { seg: 10, rings: 7 });
    b.sphere(0.018, '#ffffff', RX + 0.39, 1.09, 2.65, { seg: 6, rings: 4 });
  }
  // N3: small net slung on the lower front bar (camera side)
  {
    const z0 = 1.78, z1 = 2.9, nz = 10, ns = 10, xb = RX + 0.46, yb = 1.64, phase = 3.4;
    const grid = [];
    for (let i = 0; i <= nz; i++) {
      const z = lerp(z0, z1, i / nz);
      const row = [];
      for (let j = 0; j <= ns; j++) {
        const s = j / ns;
        const drop = 0.66 + Math.sin(z * 6.5 + phase) * 0.06 + Math.sin(z * 13 + phase) * 0.03;
        const x = xb + Math.sin(s * 2.4 + z * 2.0) * 0.035 + s * 0.045;
        const y = yb - (yb - drop) * Math.pow(s, 1.08);
        row.push([x, y, z, s]);
      }
      grid.push(row);
    }
    for (let i = 0; i < nz; i++) for (let j = 0; j < ns; j++) {
      const a = grid[i][j], b2 = grid[i + 1][j], c = grid[i + 1][j + 1], d2 = grid[i][j + 1];
      const u0 = 0.02 + 0.96 * i / nz, u1 = 0.02 + 0.96 * (i + 1) / nz;
      const vA = 1 - a[3] * 0.85, vB = 1 - d2[3] * 0.85;
      const sw = [a[3], b2[3], c[3], d2[3]].map(v => Math.pow(v, 1.3) * 0.75);
      ng.quad(a, b2, c, d2, [u0, vA], [u1, vA], [u1, vB], [u0, vB], sw, phase + (a[2] + b2[2]) * 0.5);
    }
  }

  /* ---------- string of round glass / plastic floats swagging across the front ---------- */
  {
    const gpts = [[RX + 0.47, 1.72, 0.76], [RX + 0.51, 1.34, 1.12], [RX + 0.53, 1.08, 1.52], [RX + 0.53, 0.97, 1.95], [RX + 0.51, 1.16, 2.4], [RX + 0.47, 1.72, 2.86]];
    b.tube(gpts, 0.017, C.ropeCream, { segments: 28, radial: 5 });
    const curve = new THREE.CatmullRomCurve3(gpts.map(p => new THREE.Vector3(...p)));
    const fcols = ['#ef8460', '#f4c65a', '#9fe0d3', '#f3ead2', '#ef8460', '#8fd6cf', '#f4c65a', '#e97b5a', '#9fe0d3'];
    for (let i = 0; i < 9; i++) {
      const t = 0.075 + i * 0.106;
      const p = curve.getPoint(t);
      const r = 0.066 + (i % 3) * 0.013;
      const yc = p.y - r * 0.82;
      b.sphere(r, fcols[i], p.x, yc, p.z, { seg: 12, rings: 9, scale: [1, 1, 0.92] });
      b.sphere(r * 0.26, '#f4ffff', p.x + r * 0.42, yc + r * 0.45, p.z + r * 0.58, { seg: 7, rings: 5 });
      b.cyl(0.02, 0.024, 0.055, '#b88a5e', p.x, p.y - 0.005, p.z, { seg: 8 });
      b.torus(0.026, 0.008, '#e9d9b8', p.x, p.y - 0.03, p.z, { rot: [Math.PI / 2, 0, 0], tubularSeg: 5, radialSeg: 10 });
    }
  }
  // big glass floats hanging on the posts (sea-glass with rope net + cork neck)
  for (const [fx, fy, fz, fr] of [[RX + 0.54, 1.9, 2.86, 0.135], [RX + 0.54, 1.02, 0.76, 0.12]]) {
    b.tube([[RX + 0.46, fy + 0.42, fz], [RX + 0.5, fy + 0.3, fz + 0.02], [fx, fy + fr * 0.95, fz]], 0.014, C.ropeCream, { segments: 8, radial: 5 });
    b.sphere(fr, '#a3dcd5', fx, fy, fz, { seg: 16, rings: 11 });
    b.sphere(fr * 0.62, '#c9f0e7', fx + fr * 0.22, fy + fr * 0.2, fz + fr * 0.78, { seg: 12, rings: 8, scale: [0.9, 0.9, 0.32] });
    for (const rr of [0.72, 0.42]) b.torus(fr * rr, 0.008, '#94714f', fx, fy, fz, { rot: [Math.PI / 2, 0.2, 0], tubularSeg: 5, radialSeg: 14 });
    b.torus(fr, 0.007, '#94714f', fx, fy, fz, { rot: [0, 0, 0.35], tubularSeg: 5, radialSeg: 16 });
    b.cyl(0.036, 0.042, 0.05, '#b98a5d', fx, fy + fr + 0.01, fz, { seg: 9 });
    b.sphere(0.024, '#fff8e8', fx - fr * 0.38, fy + fr * 0.38, fz + fr * 0.55, { seg: 7, rings: 5 });
  }

  // soft shadows on the deck: the rack's footprint + the draped nets
  A.shadow(-8.72, 1.8, 1.45, 2.7, 0);
  A.shadow(-8.72, 1.8, 1.0, 2.35, 0);
  A.shadow(-8.35, 1.6, 0.7, 1.5, 0);
}

/* ============================================================================
 *  G · rusty hand winch + small davit with cable, sheave, hook over the water
 * ============================================================================ */

function buildWinch(A) {
  const { toon: b, shine, decals: d } = A;
  const w = F.of(b, 4.34, 0, -9.08, -0.14);
  const sf = new F(shine, w.base);
  const rng = A.rng;

  /* ---------- timber skid + steel straps ---------- */
  for (const sx of [-1, 1]) w.rbox(0.105, 0.105, 0.99, 0.025, '#7d5d45', sx * 0.225, 0.052, 0, 0, 0, 0, { seg: 2 });
  for (const sz of [-0.36, 0.02, 0.38]) w.rbox(0.62, 0.075, 0.125, 0.022, '#8f6c4d', 0, 0.075, sz, 0, 0, 0, { seg: 2 });
  for (const sx of [-1, 1]) for (const sz of [-0.4, 0.4]) {
    w.rbox(0.125, 0.115, 0.07, 0.02, '#8a5c40', sx * 0.225, 0.056, sz, 0, 0, 0, { seg: 2 });
    w.sphere(0.02, '#d7c3a0', sx * 0.225, 0.115, sz, { seg: 7, rings: 5 });
  }
  for (const sz of [-0.36, 0.06, 0.38]) w.rbox(0.06, 0.03, 0.14, 0.01, '#b5653f', [0.02, -0.2, 0.16][sz === -0.36 ? 0 : sz === 0.06 ? 1 : 2] + 0.1, 0.118, sz, 0, 0, 0, { seg: 1 });

  /* ---------- davit post (weathered teal steel with rust sections) ---------- */
  const PX = 0.06, PZ = 0.24;
  w.rbox(0.3, 0.075, 0.3, 0.03, '#4b747b', PX, 0.1, PZ, 0, 0, 0, { seg: 2 });
  for (const [bx, bz] of [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]]) w.sphere(0.024, '#b78c5c', PX + bx, 0.145, PZ + bz, { seg: 7, rings: 5 });
  w.rod([PX, 0.13, PZ], [PX, 0.74, PZ], 0.068, 0.076, '#a5623f');
  w.rod([PX, 0.72, PZ], [PX, 1.72, PZ], 0.058, 0.068, '#4e878e');
  w.rod([PX, 1.7, PZ], [PX, 2.06, PZ], 0.055, 0.058, '#a5623f');
  w.rod([PX, 2.04, PZ], [PX, 2.9, PZ], 0.048, 0.055, '#4e878e');
  for (const cy of [0.42, 0.74, 1.24, 1.72, 2.06, 2.62]) w.cyl(0.078, 0.078, 0.07, cy === 0.42 || cy === 1.24 || cy === 2.62 ? '#8f5a3c' : '#3f6f76', PX, cy, PZ, { seg: 12 });
  w.sphere(0.066, '#4e878e', PX, 2.92, PZ, { seg: 10, rings: 7 });
  // gussets + support struts back to the skid
  w.rbox(0.042, 0.32, 0.18, 0.02, '#456e75', PX, 0.26, PZ - 0.06, 0, 0, 0, { seg: 2 });
  w.rod([PX - 0.24, 0.12, 0.08], [PX - 0.035, 1.38, PZ - 0.02], 0.028, 0.034, '#5d8c91');
  w.rod([PX + 0.27, 0.12, 0.36], [PX + 0.035, 1.38, PZ + 0.025], 0.028, 0.034, '#a5623f');
  for (const [cx, cz] of [[-0.24, 0.08], [0.27, 0.36]]) w.rbox(0.13, 0.05, 0.13, 0.02, '#4b747b', PX + cx, 0.12, cz, 0, 0, 0, { seg: 1 });

  /* ---------- boom ---------- */
  w.rod([PX, 2.68, PZ], [PX + 0.46, 2.62, PZ + 0.05], 0.048, 0.056, '#4e878e');
  w.rod([PX + 0.44, 2.62, PZ + 0.05], [PX + 0.95, 2.55, PZ + 0.11], 0.04, 0.048, '#a5623f');
  w.rod([PX + 0.93, 2.55, PZ + 0.11], [PX + 1.42, 2.46, PZ + 0.17], 0.032, 0.04, '#4e878e');
  // truss rod above
  w.rod([PX, 2.86, PZ], [PX + 0.62, 2.76, PZ + 0.07], 0.018, 0.022, '#5d8c91');
  w.rod([PX + 0.6, 2.76, PZ + 0.07], [PX + 1.24, 2.58, PZ + 0.15], 0.016, 0.02, '#5d8c91');
  for (const [bx, by] of [[0.46, 2.64], [0.98, 2.55], [1.3, 2.5]]) w.rod([PX + bx, by, PZ + 0.07 + bx * 0.06], [PX + bx, by + 0.14, PZ + 0.07 + bx * 0.06], 0.016, 0.018, '#8a5a3f');
  // hinge collar at post top
  w.cyl(0.075, 0.075, 0.12, '#3f6f76', PX, 2.72, PZ, { rot: [Math.PI / 2, 0, 0], seg: 12 });
  w.sphere(0.04, '#d6b46e', PX, 2.72, PZ + 0.09, { seg: 9, rings: 6 });
  // tip bracket + sheave wheel
  const TX = PX + 1.42, TY = 2.46, TZ = PZ + 0.17;
  w.rbox(0.2, 0.2, 0.11, 0.025, '#557f86', TX, TY - 0.03, TZ, 0, 0, 0, { seg: 2 });
  w.rbox(0.16, 0.05, 0.14, 0.02, '#a5623f', TX, TY + 0.1, TZ, 0, 0, 0, { seg: 1 });
  for (const sz of [-0.038, 0.038]) w.cyl(0.105, 0.105, 0.03, '#4e878e', TX + 0.02, TY - 0.1, TZ + sz + 0.04, { rx: Math.PI / 2, seg: 18 });
  w.cyl(0.092, 0.092, 0.06, '#d9b66d', TX + 0.02, TY - 0.1, TZ + 0.04, { rx: Math.PI / 2, seg: 18 });
  w.torus(0.075, 0.017, '#b59854', TX + 0.02, TY - 0.1, TZ + 0.04, { tubularSeg: 6, radialSeg: 18 });
  w.sphere(0.032, '#6b7e7f', TX + 0.02, TY - 0.1, TZ + 0.085, { seg: 8, rings: 6 });

  /* ---------- hand winch ---------- */
  const DX = -0.04, DY = 0.58;
  const DZ = -0.25;
  // side cheeks
  for (const cz of [-0.46, -0.04]) {
    w.rbox(0.34, 0.52, 0.07, 0.035, '#4a7d84', DX, 0.37, cz, 0, 0, 0, { seg: 2 });
    w.cyl(0.13, 0.13, 0.07, '#4a7d84', DX, DY, cz, { rx: Math.PI / 2, seg: 16 });
    w.rbox(0.26, 0.07, 0.09, 0.02, '#3f6f76', DX, 0.11, cz, 0, 0, 0, { seg: 1 });
    for (const [bx, by] of [[-0.11, 0.17], [0.11, 0.17], [-0.11, 0.38], [0.11, 0.38]]) w.sphere(0.022, '#c2a170', DX + bx, by, cz + Math.sign(cz) * 0.045, { seg: 7, rings: 5 });
    // rust blooms
    w.rbox(0.15, 0.06, 0.03, 0.01, '#a5623f', DX - 0.06, 0.16, cz + 0.035, 0, 0, 0.1, { seg: 1 });
    w.rbox(0.09, 0.1, 0.03, 0.01, '#b5653f', DX + 0.09, 0.43, cz + 0.035, 0, 0, -0.15, { seg: 1 });
  }
  // drum core + wound cable rings
  w.cyl(0.132, 0.132, 0.36, '#6e7e80', DX, DY, DZ, { rx: Math.PI / 2, seg: 18 });
  for (let i = 0; i < 9; i++) {
    const z = DZ - 0.155 + i * 0.038;
    const rr = 0.162 + (i % 2) * 0.006 + Math.sin(i * 1.7) * 0.004;
    w.torus(rr, 0.021, i % 2 ? '#96a3a1' : '#7e8d8f', DX, DY, z, { tubularSeg: 7, radialSeg: 20 });
    w.torus(rr + 0.013, 0.006, '#c9d2cc', DX, DY, z + 0.009, { tubularSeg: 5, radialSeg: 16, arc: 1.5, rot: [0, 0, 0.5] });
  }
  // drum flanges
  for (const cz of [-0.435, -0.065]) {
    w.cyl(0.24, 0.24, 0.045, '#3f7a82', DX, DY, cz, { rx: Math.PI / 2, seg: 22 });
    w.torus(0.238, 0.022, '#a5623f', DX, DY, cz, { tubularSeg: 6, radialSeg: 24 });
    w.torus(0.19, 0.011, '#6fa2a2', DX, DY, cz + 0.028, { tubularSeg: 5, radialSeg: 22 });
    for (let k = 0; k < 6; k++) { const a = k * TAU / 6 + 0.3; w.sphere(0.02, '#caa87a', DX + Math.cos(a) * 0.2, DY + Math.sin(a) * 0.2, cz + 0.03, { seg: 7, rings: 5 }); }
  }
  // shaft, ratchet gear + pawl
  w.cyl(0.04, 0.04, 0.24, '#b9c4c2', DX, DY, 0.04, { rx: Math.PI / 2, seg: 12 });
  w.cyl(0.108, 0.108, 0.04, '#d9b66d', DX, DY, -0.01, { rx: Math.PI / 2, seg: 18 });
  for (let k = 0; k < 12; k++) { const a = k * TAU / 12; w.rbox(0.03, 0.036, 0.036, 0.008, '#c7a25a', DX + Math.cos(a) * 0.115, DY + Math.sin(a) * 0.115, -0.01, 0, 0, a, { seg: 1 }); }
  w.rod([DX + 0.12, DY + 0.12, 0.0], [DX + 0.3, DY + 0.21, 0.015], 0.018, 0.024, '#4a7d84');
  w.sphere(0.03, '#e27a55', DX + 0.3, DY + 0.21, 0.015, { seg: 9, rings: 6 });
  // crank arm + wooden handle
  w.rbox(0.055, 0.36, 0.044, 0.018, '#e27a55', DX - 0.075, DY - 0.13, 0.095, 0, 0, 0.52, { seg: 2 });
  w.rbox(0.03, 0.12, 0.02, 0.008, '#f4b291', DX - 0.085, DY - 0.115, 0.12, 0, 0, 0.52, { seg: 1 });
  w.cyl(0.078, 0.078, 0.05, '#d9b66d', DX, DY, 0.095, { rx: Math.PI / 2, seg: 14 });
  const HX = DX - 0.17, HY = DY - 0.27;
  w.rod([HX, HY, 0.075], [HX, HY, 0.24], 0.041, 0.041, '#ead2a4', { seg: 12 });
  w.rod([HX, HY, 0.24], [HX, HY, 0.268], 0.043, 0.043, '#e27a55', { seg: 12 });
  w.rod([HX, HY, 0.052], [HX, HY, 0.078], 0.043, 0.043, '#e27a55', { seg: 12 });
  for (const hz of [0.105, 0.14, 0.175, 0.21]) w.torus(0.043, 0.007, '#c9ae7e', HX, HY, hz, { tubularSeg: 5, radialSeg: 12 });

  /* ---------- cables & hanging hook ---------- */
  w.tube([[DX, DY + 0.175, DZ - 0.08], [DX + 0.02, 0.94, -0.1], [PX, 1.3, PZ - 0.03], [PX + 0.01, 1.8, PZ - 0.015], [PX + 0.005, 2.42, PZ], [PX + 0.2, 2.68, PZ + 0.03], [PX + 0.62, 2.7, PZ + 0.08], [PX + 1.0, 2.61, PZ + 0.12], [TX + 0.02, TY + 0.04, TZ + 0.04]], 0.017, '#d6c39a', { segments: 40, radial: 6 });
  w.tube([[TX + 0.02, TY - 0.19, TZ + 0.04], [TX + 0.03, 2.0, TZ + 0.05], [TX + 0.04, 1.5, TZ + 0.06], [TX + 0.05, 1.1, TZ + 0.075], [TX + 0.055, 0.93, TZ + 0.08]], 0.018, '#cfbb90', { segments: 22, radial: 6 });
  // rope wrap toggle / float on the hanging line
  w.rbox(0.19, 0.052, 0.055, 0.02, '#c59a68', TX + 0.04, 1.46, TZ + 0.06, 0, 0, 0.08, { seg: 2 });
  w.sphere(0.062, '#ef8460', TX + 0.045, 1.86, TZ + 0.07, { seg: 11, rings: 8 });
  w.sphere(0.018, '#fff6e0', TX + 0.07, 1.885, TZ + 0.11, { seg: 6, rings: 4 });
  // iron hook
  {
    const hk = w.child(TX + 0.055, 0.93, TZ + 0.08);
    hk.torus(0.05, 0.015, '#8a5a3f', 0, 0.02, 0, { tubularSeg: 6, radialSeg: 14 });
    hk.tube([[0, 0.0, 0], [0, -0.08, 0], [-0.02, -0.16, 0.01], [0.02, -0.23, 0.02], [0.09, -0.24, 0.025], [0.135, -0.17, 0.025], [0.115, -0.1, 0.025]], 0.022, '#9c5a3c', { segments: 16, radial: 6 });
    hk.tube([[0.03, -0.02, 0.022], [0.02, -0.14, 0.03], [0.05, -0.21, 0.04]], 0.008, '#d6a077', { segments: 8, radial: 4 });
  }
  // a ragged end of rope tied off at the post cleat
  w.torus(0.055, 0.014, '#c8b48e', PX, 1.48, PZ + 0.05, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 14 });
  w.tube([[PX + 0.03, 1.48, PZ + 0.09], [PX + 0.1, 1.36, PZ + 0.13], [PX + 0.11, 1.24, PZ + 0.1], [PX + 0.16, 1.15, PZ + 0.14]], 0.02, C.ropeCream, { segments: 10, radial: 6 });

  // data plate on the post ("巻上 0.5t")
  w.rbox(0.25, 0.16, 0.024, 0.01, '#6e5b45', PX, 1.3, PZ + 0.076, 0.1, 0, 0, { seg: 1 });
  d.add(0.225, 0.135, uvOf('winchPlate'), w.matrix([PX, 1.3, PZ + 0.094], [0, 0.1, 0]));
  // a small oil can by the winch
  w.cyl(0.055, 0.065, 0.13, '#e3b456', 0.3, 0.2, -0.28, { seg: 12 });
  w.cyl(0.03, 0.05, 0.05, '#d6a345', 0.3, 0.29, -0.28, { seg: 10 });
  w.rod([0.3, 0.31, -0.28], [0.2, 0.42, -0.24], 0.012, 0.016, '#c59a45', { seg: 7 });
  w.cyl(0.064, 0.064, 0.03, '#b5653f', 0.3, 0.15, -0.28, { seg: 12 });
  sf.sphere(0.018, '#fff6dc', 0.27, 0.3, -0.23, { seg: 6, rings: 4 });

  // soft shadows (skid + post + hanging rig on the water side)
  A.shadow(4.32, -9.05, 1.06, 1.35, -0.14);
  A.shadow(4.38, -8.95, 0.8, 1.05, -0.14);
}

/* ============================================================================
 *  H · concrete slipway ramp + overturned clinker-built skiff, oar, rope
 * ============================================================================ */

function buildSlipwaySkiff(A) {
  const { toon: b, shine, decals: d, rng } = A;
  const m = 0.56 / 1.77, ang = Math.atan(m);
  const rf = F.of(b, 4.27, 0.0, -6.72, 0, ang, 0);      // ramp-local: +Z downhill, +Y = ramp normal
  const RAMP_LEN = 2.44;

  /* ---------- ramp slab, curbs, grooves, wet zone ---------- */
  rf.box(1.30, 0.17, RAMP_LEN, '#c7ccc0', 0, -0.085, 1.20);
  for (const sx of [-1, 1]) {
    rf.box(0.078, 0.135, RAMP_LEN, '#aebdb6', sx * 0.611, -0.045, 1.20);
    rf.box(0.086, 0.024, RAMP_LEN - 0.04, '#d9dcd1', sx * 0.611, 0.032, 1.20);
    rf.box(0.088, 0.03, 0.82, '#8ea99b', sx * 0.611, 0.036, 1.82);
    rf.box(0.088, 0.032, 0.4, '#7f9c90', sx * 0.611, 0.038, 2.18);
    // rust / chipped corner at the top of each curb
    rf.rbox(0.09, 0.04, 0.12, 0.012, '#b8c4bb', sx * 0.611, 0.03, 0.12, 0, 0, 0, { seg: 1 });
  }
  for (let i = 0; i < 9; i++) {
    const z = 0.26 + i * 0.235;
    rf.box(1.08, 0.012, 0.05, '#a2b2ab', 0, 0.006, z);
    rf.box(1.08, 0.008, 0.036, '#dbddd1', 0, 0.007, z + 0.064);
  }
  // wet, darker band near the waterline + algae blooms
  rf.box(1.1, 0.012, 0.62, '#a6b8ac', 0, 0.008, 1.98);
  rf.box(0.96, 0.012, 0.34, '#98afa2', 0.02, 0.009, 2.16);
  rf.rbox(0.38, 0.014, 0.3, 0.04, '#8fa89a', -0.24, 0.012, 1.76, 0, 0, 0.2, { seg: 1 });
  rf.rbox(0.3, 0.014, 0.26, 0.04, '#90a89c', 0.28, 0.012, 2.02, 0, 0, 0.1, { seg: 1 });
  // top wooden threshold beam, iron straps, bolts
  rf.rbox(1.56, 0.07, 0.135, 0.022, '#7c5c45', 0, 0.016, 0.015, 0, 0, 0, { seg: 2 });
  rf.rbox(1.46, 0.018, 0.035, 0.009, '#b48f68', 0, 0.056, -0.015, 0, 0, 0, { seg: 1 });
  for (const sx of [-0.48, -0.16, 0.2, 0.5]) {
    rf.rbox(0.055, 0.078, 0.146, 0.012, '#a15e3f', sx, 0.016, 0.015, 0, 0, 0, { seg: 1 });
    rf.sphere(0.016, '#6b4a36', sx, 0.045, 0.052, { seg: 7, rings: 5 });
  }
  // iron ring on the right curb
  rf.rbox(0.1, 0.035, 0.13, 0.012, '#8a5a3f', 0.611, 0.046, 0.46, 0, 0, 0, { seg: 1 });
  rf.torus(0.048, 0.014, '#a15e3f', 0.611, 0.095, 0.46, { rot: [0, 0.3, 0], tubularSeg: 6, radialSeg: 14 });

  // painted mark + wet skid streaks + contact shadows
  d.add(0.74, 0.458, uvOf('slipMark'), rf.matrix([0.0, 0.019, 0.43], [-Math.PI / 2, 0, 0]));
  d.add(0.64, 0.74, uvOf('skid'), rf.matrix([0.0, 0.016, 1.66], [-Math.PI / 2, 0, 0.03]));
  d.add(1.12, 1.98, uvOf('blob'), rf.matrix([-0.02, 0.019, 1.24], [-Math.PI / 2, 0, 0.08]));
  d.add(0.72, 1.4, uvOf('blob'), rf.matrix([-0.02, 0.02, 1.26], [-Math.PI / 2, 0, 0.08]));

  /* ---------- overturned clinker skiff ---------- */
  const sk = rf.child(-0.01, 0.017, 1.23, 0.11, 0, 0.2);
  const skf = new F(shine, sk.base);
  const LH = 0.86;
  const W_TAB = [[0, 0.07], [0.08, 0.3], [0.2, 0.52], [0.36, 0.69], [0.52, 0.75], [0.68, 0.74], [0.84, 0.68], [0.94, 0.64], [1, 0.6]];
  const H_TAB = [[0, 0.12], [0.06, 0.25], [0.2, 0.34], [0.42, 0.385], [0.62, 0.375], [0.82, 0.35], [0.94, 0.335], [1, 0.32]];
  const tab = (T, t) => { for (let i = 0; i < T.length - 1; i++) { if (t <= T[i + 1][0]) { const u = (t - T[i][0]) / Math.max(1e-6, T[i + 1][0] - T[i][0]); return T[i][1] + (T[i + 1][1] - T[i][1]) * clamp(u, 0, 1); } } return T[T.length - 1][1]; };
  const hullW = (t) => tab(W_TAB, t) * 0.5;
  const hullH = (t) => tab(H_TAB, t);
  const hullPt = (t, phi, off = 0) => {
    const w = hullW(t) + off * 0.55, H = hullH(t) + off;
    return [Math.cos(phi) * w, H * Math.pow(Math.max(0, Math.sin(phi)), 0.72), lerp(-LH, LH, t)];
  };

  const nStr = 6, nz = 16;
  const strakeBase = ['#e9dec3', '#7aab9a', '#f0e8d1', '#e2d7bb', '#8fb9a8', '#b58c62'];
  const patchCols = ['#b58c62', '#8f6c4e', '#c9a478', '#e7ddc2', '#93bfac', '#d8cdb0'];
  const colFor = [];
  for (let k = 0; k < nStr; k++) {
    colFor.push([]);
    for (let i = 0; i < nz; i++) { let c = strakeBase[k]; if (rng() < 0.3) c = rngPick(rng, patchCols.filter(x => x !== c)); colFor[k].push(c); }
  }
  const hullMap = new Map();
  function addQ(map, col, a, b2, c, d2) { let arr = map.get(col); if (!arr) { arr = []; map.set(col, arr); } arr.push(...a, ...b2, ...c, ...a, ...c, ...d2); }
  // outer shell with clinker laps
  for (let k = 0; k < nStr; k++) {
    const p0 = k * Math.PI / 6, p1 = (k + 1) * Math.PI / 6;
    for (let i = 0; i < nz; i++) {
      if (k === 2 && i >= 5 && i <= 8) continue;      // torn-away strake section: interior & ribs show
      const t0 = i / nz, t1 = (i + 1) / nz, off = 0.011 + k * 0.009;
      addQ(hullMap, colFor[k][i], hullPt(t0, p0, off), hullPt(t0, p1, off), hullPt(t1, p1, off), hullPt(t1, p0, off));
    }
  }
  // raised lap edges (light paint catch-lights along each strake boundary)
  for (let k = 1; k < nStr; k++) {
    const pb = k * Math.PI / 6;
    for (let i = 0; i < nz; i++) {
      const t0 = i / nz, t1 = (i + 1) / nz, off = 0.014 + k * 0.009;
      addQ(hullMap, '#f6f1df', hullPt(t0, pb, off), hullPt(t0, pb + 0.05, off), hullPt(t1, pb + 0.05, off), hullPt(t1, pb, off));
    }
  }
  // inner hull lining (reverse winding) so the hole and the open stern read dark & hollow
  for (let k = 0; k < nStr; k++) {
    const p0 = k * Math.PI / 6, p1 = (k + 1) * Math.PI / 6;
    for (let i = 3; i < 12; i++) {
      const t0 = i / nz, t1 = (i + 1) / nz, off = -0.03 - (k % 2) * 0.004;
      addQ(hullMap, (k + i) % 2 ? '#3e3a30' : '#4d4638', hullPt(t0, p0, off), hullPt(t0, p1, off), hullPt(t1, p1, off), hullPt(t1, p0, off));
    }
  }
  for (const [col, arr] of hullMap) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    geo.computeVertexNormals();
    b.addRaw(geo, col, sk.base, 1);
  }
  // inner ribs (visible through the missing strake + open ends)
  for (const zt of [0.16, 0.3, 0.44, 0.56, 0.68, 0.8, 0.92]) {
    const pts = [];
    for (let q = 0; q <= 10; q++) { const phi = 0.04 * Math.PI + (q / 10) * 0.92 * Math.PI; pts.push(hullPt(zt, phi, -0.048)); }
    sk.tube(pts, 0.021, zt === 0.44 || zt === 0.68 ? '#d0a878' : '#c29a6c', { segments: 18, radial: 5 });
  }
  // keel + highlight
  {
    const pts = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push([0, hullH(t) + 0.03, lerp(-LH, LH, t)]); }
    sk.tube(pts, 0.033, '#77593f', { segments: 22, radial: 7 });
    sk.tube(pts.map(p => [0.018, p[1] + 0.02, p[2]]), 0.009, '#d2b189', { segments: 22, radial: 4 });
  }
  // stem post at the bow
  sk.tube([[0, hullH(0.02) + 0.03, -LH - 0.005], [0, 0.17, -LH - 0.03], [0, 0.035, -LH - 0.048], [0, -0.01, -LH - 0.02]], 0.032, '#6e5340', { segments: 10, radial: 7 });
  sk.sphere(0.035, '#d9b66d', 0, 0.17, -LH - 0.03, { seg: 8, rings: 6 });
  // gunwales (rub rails) + pale highlight
  for (const sx of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push([sx * (hullW(t) + 0.028), 0.026, lerp(-LH, LH, t)]); }
    sk.tube(pts, 0.029, '#d9c9a6', { segments: 26, radial: 7 });
    sk.tube(pts.map(p => [p[0], p[1] + 0.024, p[2]]), 0.008, '#f8f2df', { segments: 26, radial: 4 });
    // brass oarlock pad + ring
    const oz = lerp(-LH, LH, 0.43);
    sk.sphere(0.04, '#d9b66d', sx * (hullW(0.43) + 0.032), 0.045, oz, { seg: 8, rings: 6, scale: [0.7, 1, 1.35] });
    sk.torus(0.032, 0.0085, '#c7a25a', sx * (hullW(0.43) + 0.032), 0.086, oz, { rot: [0, Math.PI / 2, 0], tubularSeg: 5, radialSeg: 12 });
  }
  // transom at the stern (in the water)
  {
    const tz = LH - 0.008, tw = hullW(0.985) * 2;
    sk.rbox(tw, 0.3, 0.05, 0.02, '#7fae9e', 0, 0.155, tz, 0, 0, 0, { seg: 2 });
    sk.rbox(tw * 0.97, 0.062, 0.058, 0.014, '#eadfc4', 0, 0.262, tz, 0, 0, 0, { seg: 1 });
    sk.rbox(tw * 0.97, 0.055, 0.058, 0.014, '#e4d8bc', 0, 0.052, tz, 0, 0, 0, { seg: 1 });
    sk.rbox(tw * 0.2, 0.13, 0.06, 0.014, '#b58c62', -0.05, 0.15, tz + 0.006, 0, 0, 0.03, { seg: 1 });
    for (const sx of [-1, 1]) sk.sphere(0.019, '#7e6248', sx * tw * 0.38, 0.262, tz + 0.032, { seg: 7, rings: 5 });
    sk.rbox(tw * 0.16, 0.07, 0.064, 0.012, '#93bfac', 0.16, 0.11, tz + 0.008, 0, 0, 0.05, { seg: 1 });
    // rope loop handle
    sk.torus(0.062, 0.017, '#e98a67', 0.12, 0.2, tz + 0.06, { rot: [0.12, 0, 0.25], arc: Math.PI * 1.1, tubularSeg: 6, radialSeg: 12 });
  }
  // mooring rope around the aft hull + trailing to an iron stake on the right curb
  {
    const tt = 0.745, pts = [];
    for (let q = 0; q <= 18; q++) { const phi = 0.02 + (q / 18) * (Math.PI - 0.04); pts.push(hullPt(tt, phi, 0.04)); }
    sk.tube(pts, 0.023, '#e98a67', { segments: 26, radial: 6 });
    const kp = hullPt(tt, 0.07, 0.062);
    sk.sphere(0.052, '#e98a67', kp[0], kp[1], kp[2], { seg: 9, rings: 6, scale: [1, 0.82, 1.1] });
    sk.torus(0.04, 0.012, '#f6f0df', kp[0], kp[1] + 0.004, kp[2], { rot: [0.3, 0, 1.2], tubularSeg: 5, radialSeg: 12 });
    // iron stake
    rf.rbox(0.14, 0.05, 0.14, 0.02, '#7c9691', 0.51, 0.02, 1.9, 0, 0, 0, { seg: 1 });
    rf.cyl(0.026, 0.04, 0.22, '#8b5a3e', 0.51, 0.12, 1.9, { rz: 0.1, seg: 9 });
    rf.torus(0.048, 0.014, '#a3603f', 0.535, 0.2, 1.9, { rot: [0, 0.35, 0], tubularSeg: 6, radialSeg: 14 });
    const pK = sk.world(kp[0], kp[1], kp[2]);
    const pMidA = rf.world(0.53, 0.03, 1.68);
    const pMidB = rf.world(0.535, 0.035, 1.8);
    const pS = rf.world(0.535, 0.195, 1.9);
    b.tube([pK, pK.clone().lerp(pMidA, 0.5).add(new THREE.Vector3(0.02, -0.01, 0.06)), pMidA, pMidB, pS], 0.022, '#e98a67', { segments: 20, radial: 6 });
    shine.sphere(0.018, '#fff3e2', pMidA.x, pMidA.y + 0.03, pMidA.z + 0.02, { seg: 6, rings: 4 });
  }
  // wet glints on the upturned hull
  for (const [tt, phi, br] of [[0.32, 1.35, 0.022], [0.58, 2.3, 0.026], [0.78, 0.9, 0.02], [0.2, 1.0, 0.016], [0.67, 1.72, 0.018]]) {
    const p = hullPt(tt, phi, 0.034); const w = sk.world(p[0], p[1], p[2]);
    shine.sphere(br, '#e9fcff', w.x, w.y, w.z, { seg: 7, rings: 5, scale: [1, 0.7, 1] });
  }
  // small drip under the stern transom
  {
    const p = sk.world(0.18, 0.06, LH + 0.03);
    shine.sphere(0.017, '#d5f2f6', p.x, p.y - 0.04, p.z, { seg: 6, rings: 4, scale: [0.8, 2.4, 0.8] });
  }

  /* ---------- oar resting along the right curb ---------- */
  {
    const of = rf.child(0.565, 0.066, 0.2, 0.035);
    of.rod([0, 0, 0], [0, 0, 0.74], 0.023, 0.026, '#d6b587', { seg: 10 });
    of.cyl(0.028, 0.027, 0.17, '#c9a271', 0, 0, 0.075, { rot: [Math.PI / 2, 0, 0], seg: 10 });
    of.torus(0.029, 0.0085, '#e08a63', 0, 0, 0.17, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 12 });
    of.rbox(0.14, 0.028, 0.46, 0.014, '#e0c49a', 0, -0.004, 0.96, 0, 0, 0, { seg: 2 });
    of.sphere(1, '#e0c49a', 0, -0.004, 1.19, { scale: [0.07, 0.014, 0.045], seg: 10, rings: 5 });
    of.rbox(0.144, 0.031, 0.075, 0.013, '#6aa49c', 0, -0.003, 1.03, 0, 0, 0, { seg: 1 });
    of.rbox(0.05, 0.034, 0.13, 0.012, '#83b5a9', 0, -0.002, 1.13, 0, 0, 0, { seg: 1 });
    const wb = of.world(0.04, 0.025, 0.9); shine.sphere(0.018, '#f2feff', wb.x, wb.y, wb.z, { seg: 6, rings: 4 });
  }

  /* ---------- foam at the stern on the water surface ---------- */
  d.add(0.98, 0.44, uvOf('foam'), composeM(4.28, -0.582, -4.6, 0.1, -Math.PI / 2, 0));
  d.add(0.5, 0.3, uvOf('foam'), composeM(3.95, -0.583, -4.68, -0.3, -Math.PI / 2, 0));
}

/* ============================================================================
 *  I · faded numbered mooring buoys, gently bobbing in the basin
 * ============================================================================ */

function buoyBandGeometry(index, rTop, rBottom, h) {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, h, 30, 1, true);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (index + uv.getX(i)) * 0.25);
  return geo;
}

function buildBuoys(A) {
  const { toonMaterial, tex, group } = A;
  const defs = [
    { key: '07', idx: 0, x: 8.4, z: 8.2, scale: 1.1, phase: 0.4, base: '#e97652', cap: '#f5e7c8' },
    { key: '12', idx: 1, x: 8.0, z: 4.4, scale: 1.0, phase: 2.3, base: '#8bd6d0', cap: '#f7efd9' },
    { key: '03', idx: 2, x: 3.2, z: 9.5, scale: 0.92, phase: 4.1, base: '#eebf5c', cap: '#f8efd6' },
    { key: '09', idx: 3, x: 5.42, z: -5.5, scale: 0.9, phase: 5.3, base: '#89ceb0', cap: '#f7efd9' },
  ];
  const bandMat = new THREE.MeshBasicMaterial({ map: tex.buoy, toneMapped: false });
  A.buoys = [];
  // soft foam halos where each buoy sits in the water
  for (const def of defs) A.decals.add(0.95, 0.74, uvOf('foam'), composeM(def.x, -0.585, def.z, def.phase, -Math.PI / 2, 0));
  for (const def of defs) A.decals.add(0.56, 0.46, uvOf('foam'), composeM(def.x, -0.582, def.z, def.phase * 2.1, -Math.PI / 2, 0));
  for (const def of defs) {
    const g = new THREE.Group();
    g.name = 'buoy-' + def.key;
    // local geometry around waterline y = 0
    const batch = new Batch(toonMaterial, { name: 'buoy-body-' + def.key, castShadow: true, receiveShadow: true });
    const f = F.of(batch, 0, 0, 0, 0.4, 0, 0);
    // body lathe
    f.lathe([[0.001, -0.26], [0.12, -0.25], [0.22, -0.21], [0.285, -0.13], [0.315, -0.02], [0.315, 0.1], [0.29, 0.2], [0.235, 0.29], [0.15, 0.36], [0.09, 0.41], [0.07, 0.45], [0.001, 0.46]], def.base, 0, 0, 0, { seg: 22 });
    // worn cream top cap + neck collar + ring
    f.cyl(0.075, 0.1, 0.055, def.cap, 0, 0.462, 0, { seg: 14 });
    f.torus(0.052, 0.016, '#6d7f7d', 0, 0.545, 0, { rot: [0, 0.3, 0], tubularSeg: 7, radialSeg: 16 });
    // moulded rub ribs near the top & bottom
    f.torus(0.302, 0.016, def.base, 0, 0.22, 0, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 26 });
    f.torus(0.24, 0.015, def.base, 0, -0.17, 0, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 22 });
    // weathered salt scuffs & rust streak
    f.rbox(0.06, 0.16, 0.02, 0.01, '#f5ead0', 0.04, 0.27, 0.27, 0, 0.15, 0.05, { seg: 1, tint: 0.96 });
    f.rbox(0.035, 0.12, 0.02, 0.008, '#b5653f', 0.07, -0.13, 0.29, 0, 0.1, 0.08, { seg: 1 });
    // rope from the ring trailing into the water to a small weight
    f.tube([[0.02, 0.55, 0.02], [0.14, 0.42, 0.08], [0.24, 0.14, 0.13], [0.28, -0.25, 0.16], [0.34, -0.85, 0.2]], 0.022, '#e5d5b2', { segments: 16, radial: 6 });
    f.cyl(0.075, 0.095, 0.14, '#6d7f7d', 0.35, -0.98, 0.205, { seg: 10 });
    f.torus(0.055, 0.018, '#8b6a4d', 0.35, -0.9, 0.205, { rot: [Math.PI / 2, 0, 0], tubularSeg: 5, radialSeg: 12 });
    const bodyMesh = batch.build();
    bodyMesh.name = 'buoy-body-' + def.key;
    const bodyScale = def.scale;
    bodyMesh.scale.setScalar(bodyScale);
    bodyMesh.castShadow = true; bodyMesh.receiveShadow = true;
    g.add(bodyMesh);
    // numbered band (slightly conical so it hugs the barrel)
    const bandPivot = new THREE.Group();
    const bandGeo = buoyBandGeometry(def.idx, 0.3, 0.324, 0.225);
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = 0.062;
    band.scale.setScalar(bodyScale);
    band.userData.noOutline = true;
    bandPivot.add(band);
    g.add(bandPivot);
    // starting placement; bob is applied in update
    g.position.set(def.x, WATER_Y + 0.055 * bodyScale, def.z);
    g.rotation.y = def.phase * 0.7;
    group.add(g);
    A.buoys.push({ ...def, group: g, bandPivot, baseY: WATER_Y + 0.055 * bodyScale });
  }
}

/* ============================================================================
 *  J · clutter: long-handled dip net, buckets, rope coils, anchor, crab pot
 * ============================================================================ */

/** plastic / galvanised bucket, origin at ground centre of the given frame */
function bucketAt(A, g, opts = {}) {
  const { color = '#4a9fce', r = 0.16, h = 0.28, steel = false, fish = false, tilt = 0 } = opts;
  const cf = g.child(0, 0, 0, 0, 0, tilt);
  cf.cyl(r, r * 0.74, h, color, 0, h / 2 + 0.01, 0, { seg: 16 });
  cf.cyl(r * 0.78, r * 0.7, 0.018, steel ? '#788b8c' : '#2c678c', 0, 0.012, 0, { seg: 14 });
  cf.torus(r, r * 0.085, steel ? '#dbe2de' : '#8bcbe8', 0, h + 0.01, 0, { rot: [Math.PI / 2, 0, 0], tubularSeg: 7, radialSeg: 22 });
  cf.cyl(r * 0.9, r * 0.9, 0.014, steel ? '#6d8081' : '#2c678c', 0, h - 0.008, 0, { seg: 16 });
  // water glint inside
  cf.cyl(r * 0.62, r * 0.62, 0.008, '#bfe9ee', r * 0.06, h - 0.02, r * 0.03, { seg: 12 });
  // highlight + rim catch-light
  cf.rbox(0.032, h * 0.7, 0.022, 0.01, steel ? '#f0f4ee' : '#b7e0f2', -r * 0.58, h * 0.48, r * 0.64, 0, 0, 0, { seg: 1 });
  cf.rbox(r * 0.55, 0.02, 0.026, 0.008, '#ffffff', 0, h + 0.022, r * 0.82, 0, 0, 0, { seg: 1 });
  // bail handle + wooden grip (folded to one side)
  cf.torus(r * 0.94, 0.012, steel ? '#aab6b6' : '#d0ddd8', 0, h + 0.02, 0, { rot: [0.32, 0.45, 0], arc: Math.PI * 1.08, tubularSeg: 7, radialSeg: 22 });
  cf.cyl(0.02, 0.02, 0.14, '#e9d9b8', 0, h + 0.005, r * 0.65, { rot: [0.2, 0, Math.PI / 2], seg: 8 });
  if (steel) {
    cf.rbox(r * 1.5, 0.036, r * 1.5, 0.02, '#8a563a', 0, 0.03, 0, 0, 0, 0, { seg: 1 });
    cf.rbox(0.13, 0.05, 0.02, 0.008, '#b5653f', r * 0.5, 0.1, r * 0.72, 0.3, 0, 0, { seg: 1 });
    cf.rbox(0.06, 0.08, 0.02, 0.008, '#a15e3f', -r * 0.3, 0.2, r * 0.82, 0.1, 0, 0, { seg: 1 });
  }
  if (fish) {
    const ff = cf.child(0.02, h + 0.05, -0.02, 0.4, 0.25, 0.3);
    ff.sphere(1, '#8fb4bd', 0, 0, 0, { scale: [0.075, 0.02, 0.036], seg: 8, rings: 5 });
    ff.sphere(1, '#6e9dab', -0.075, 0.01, 0, { scale: [0.06, 0.016, 0.05], rot: [0, 0, 0.35], seg: 8, rings: 5 });
    ff.sphere(1, '#6e9dab', 0.0, 0.03, 0.0, { scale: [0.05, 0.018, 0.012], seg: 7, rings: 4 });
  }
  return cf;
}

function buildClutter(A) {
  const { toon: b, shine, decals: d, netGeo: ng, rng } = A;

  /* ---------- long-handled dip net + buckets leaning at the waiting-room corner / back wharf ---------- */
  {
    const f = F.of(b, 2.2, 0, -7.12, -0.4);        // leans on the waiting-room front-right gutter downpipe
    const C = new THREE.Vector3(-0.12, 1.53, -0.02);
    const n = new THREE.Vector3(0.74, 0.3, 0.62).normalize();
    const e1 = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize();
    const e2 = new THREE.Vector3().crossVectors(n, e1).normalize();
    const R = 0.2;
    const foot = new THREE.Vector3(0.11, 0.035, 0.24);
    const hb = C.clone().addScaledVector(e2, -R);
    // bamboo-ish pole with coral grip sleeve & brass ferrule
    f.rod(foot.toArray(), hb.toArray(), 0.022, 0.018, '#d9b982', { seg: 10 });
    f.rod(foot.clone().lerp(hb, 0.05).toArray(), foot.clone().lerp(hb, 0.14).toArray(), 0.027, 0.026, '#e98a63', { seg: 10 });
    f.rod(foot.clone().lerp(hb, 0.15).toArray(), foot.clone().lerp(hb, 0.18).toArray(), 0.025, 0.025, '#f5e7c8', { seg: 10 });
    f.rod(hb.clone().addScaledVector(e2, -0.05).toArray(), hb.clone().addScaledVector(e2, 0.02).toArray(), 0.03, 0.026, '#c9ad72', { seg: 10 });
    // hoops (teal enamel, with a pale catch-light)
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    const mk = (rad, tube, col, off = 0) => {
      const m = new THREE.Matrix4().compose(C.clone().addScaledVector(n, off), quat, new THREE.Vector3(1, 1, 1));
      b.addRaw(new THREE.TorusGeometry(rad, tube, 6, 26), col, f.base.clone().multiply(m), 1);
    };
    mk(R, 0.017, '#5f9e99');
    mk(R - 0.006, 0.007, '#d6f0e8', 0.014);
    // net bag hanging from the hoop (alpha mesh, sways very slightly)
    {
      const NS = 9, NA = 14;
      const P = (s, a) => {
        const shrink = 1 - 0.7 * Math.pow(s, 1.15);
        const lp = C.clone().addScaledVector(e1, Math.cos(a) * R * 0.97 * shrink).addScaledVector(e2, Math.sin(a) * R * 0.97 * shrink);
        lp.x += 0.02 + 0.035 * s; lp.y -= 0.44 * s - 0.03 * Math.sin(a) * s; lp.z += 0.035 * s;
        return f.world(lp.x, lp.y, lp.z).toArray();
      };
      const w = (s) => 0.12 + 0.42 * s;
      for (let i = 0; i < NA; i++) for (let j = 0; j < NS; j++) {
        const a0 = i / NA * TAU, a1 = (i + 1) / NA * TAU, s0 = j / NS, s1 = (j + 1) / NS;
        const u0 = i / NA, u1 = (i + 1) / NA, v0 = 1 - 0.9 * s0, v1 = 1 - 0.9 * s1;
        ng.quad(P(s0, a0), P(s0, a1), P(s1, a1), P(s1, a0), [u0, v0], [u1, v0], [u1, v1], [u0, v1], [w(s0), w(s0), w(s1), w(s1)], 2.2 + s0 * 1.1);
      }
      const bp = f.world(C.x + 0.05, C.y - 0.48, C.z + 0.05);
      const sf = new F(shine, f.base);
      shine.sphere(0.022, '#d5f3f7', bp.x, bp.y, bp.z, { seg: 7, rings: 5, scale: [0.9, 1.5, 0.9] });
      shine.sphere(0.03, '#eafcff', bp.x - 0.03, bp.y - 0.07, bp.z + 0.01, { seg: 8, rings: 5, scale: [0.8, 2.5, 0.8] });
    }
    // blue bucket (with a fish tail) + galvanised bucket + rope coil + small rusty anchor
    bucketAt(A, F.of(b, 2.43, 0, -6.91, 0.5), { color: '#4a9fce', r: 0.155, h: 0.29, fish: true });
    bucketAt(A, F.of(b, 2.63, 0, -7.03, -0.3), { steel: true, r: 0.145, h: 0.26, color: '#b9c6c4' });
    ropeCoil(b, 2.68, -7.27, 0.1, 0.034, C.ropeCream, '#d8c49c', 4, 0.5);
    // little anchor lying flat
    {
      const af = F.of(b, 2.31, 0.032, -7.31, 0.6);
      af.rod([-0.2, 0, 0], [0.23, 0, 0], 0.024, 0.02, '#7d5843', { seg: 8 });
      af.rod([0.14, 0, -0.13], [0.14, 0, 0.13], 0.02, 0.02, '#8a5a3f', { seg: 8 });
      af.torus(0.048, 0.014, '#7d5843', -0.245, 0.005, 0, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 14 });
      af.sphere(0.04, '#8a5a3f', 0.235, 0.004, 0, { seg: 9, rings: 6 });
      for (const sz of [-1, 1]) {
        af.tube([[0.22, 0.008, sz * 0.02], [0.28, 0.012, sz * 0.07], [0.31, 0.012, sz * 0.14], [0.3, 0.012, sz * 0.19]], 0.021, '#8a5a3f', { segments: 10, radial: 6 });
        af.sphere(1, '#a6603f', 0.3, 0.014, sz * 0.205, { scale: [0.078, 0.018, 0.052], rot: [0, sz * 0.4, 0], seg: 9, rings: 5 });
        af.sphere(0.018, '#d1a077', 0.3, 0.034, sz * 0.16, { seg: 6, rings: 4 });
      }
      af.sphere(0.016, '#c99566', 0.04, 0.022, 0, { seg: 6, rings: 4 });
      A.shadow(2.31, -7.31, 0.62, 0.34, 0.6, 0.038);
    }
    A.shadow(2.4, -7.08, 1.05, 0.92, 0.12);
    A.shadow(2.43, -6.92, 0.48, 0.46, 0);
    A.shadow(2.63, -7.04, 0.44, 0.44, 0);
    A.shadow(2.66, -7.27, 0.4, 0.36, 0);
  }

  /* ---------- back wharf: bucket + rope coil by the waiting room, crab pot by the winch, coil at ramp top ---------- */
  {
    bucketAt(A, F.of(b, 2.16, 0, -9.26, 0.5), { color: '#4a9fce', r: 0.14, h: 0.25 });
    ropeCoil(b, 2.27, -9.64, 0.105, 0.034, C.ropeCream, '#d8c49c', 3, 0.9);
    A.shadow(2.2, -9.42, 0.62, 0.86, 0.1);
    A.shadow(2.16, -9.26, 0.42, 0.42, 0);
    // rope coil at the top-left of the slipway
    ropeCoil(b, 3.76, -6.94, 0.13, 0.036, C.ropeCream, '#d6c096', 4, 0.4);
    A.shadow(3.76, -6.94, 0.48, 0.48, 0.4);

    // crab pot
    const cf = F.of(b, 4.28, 0, -8.22, 0.42);
    const cr = '#7b5a48', ct = '#57878a';
    // bottom frame
    for (const sz of [-0.16, 0.16]) cf.rod([-0.22, 0.03, sz], [0.22, 0.03, sz], 0.022, 0.022, cr, { seg: 8 });
    for (const sx of [-0.22, 0.22]) cf.rod([sx, 0.03, -0.16], [sx, 0.03, 0.16], 0.022, 0.022, cr, { seg: 8 });
    // uprights
    for (const sx of [-0.22, 0.22]) for (const sz of [-0.16, 0.16]) cf.rod([sx, 0.03, sz], [sx, 0.27, sz], 0.018, 0.02, ct, { seg: 8 });
    // arched hoops
    for (const hz of [-0.16, 0, 0.16]) {
      const pts = [];
      for (let i = 0; i <= 8; i++) { const a = Math.PI - (i / 8) * Math.PI; pts.push([Math.cos(a) * 0.22, 0.27 + Math.sin(a) * 0.2, hz]); }
      cf.tube(pts, 0.016, hz === 0 ? '#5f8f91' : cr, { segments: 14, radial: 5 });
    }
    // top spine + a couple of cross ties
    cf.rod([0, 0.47, -0.17], [0, 0.47, 0.17], 0.017, 0.017, '#a5623f', { seg: 7 });
    for (const hz of [-0.08, 0.08]) cf.rod([-0.22, 0.27, hz], [0.22, 0.27, hz], 0.014, 0.014, '#5f8f91', { seg: 6 });
    // a little net / mesh impression inside: dark slats
    for (let i = 0; i < 4; i++) cf.rbox(0.36, 0.014, 0.016, 0.004, '#456e70', 0, 0.12 + i * 0.05, -0.1 + i * 0.055, 0.2, 0, 0.06, { seg: 1 });
    // floats + bait bag + rope tail
    cf.sphere(0.062, '#ef8460', -0.08, 0.44, 0.03, { seg: 11, rings: 8 });
    cf.sphere(0.05, '#f4c65a', 0.11, 0.42, -0.04, { seg: 10, rings: 7 });
    cf.sphere(0.018, '#fff6e2', -0.06, 0.48, 0.07, { seg: 6, rings: 4 });
    cf.rbox(0.16, 0.03, 0.1, 0.012, '#e9d9b8', 0, 0.445, 0.0, 0, 0, 0, { seg: 1 });
    cf.tube([[-0.2, 0.06, 0.17], [-0.32, 0.04, 0.24], [-0.4, 0.035, 0.16], [-0.44, 0.035, 0.05]], 0.018, C.ropeCream, { segments: 10, radial: 6 });
    A.shadow(4.26, -8.2, 0.7, 0.62, 0.42);
    A.shadow(4.26, -8.2, 0.48, 0.42, 0.42);
  }
}

/* ============================================================================
 *  K · striped windsock on the slipway pole + bunting cord from the waiting-room eave
 * ============================================================================ */

function buildFlags(A) {
  const { toon: b, shine, clothGeo: cg } = A;
  const PX = 4.72, PZ = -7.2;
  const f = F.of(b, PX, 0, PZ, 0.12);

  /* ---------- pole + footing ---------- */
  f.rbox(0.34, 0.14, 0.34, 0.055, '#c4c9c0', 0, 0.07, 0, 0, 0, 0, { seg: 2 });
  f.rbox(0.4, 0.035, 0.4, 0.02, '#a9b3ac', 0, 0.018, 0, 0, 0, 0, { seg: 1 });
  f.sphere(0.07, '#8db08f', -0.13, 0.075, 0.08, { scale: [1.4, 0.5, 1], seg: 8 });
  f.sphere(0.045, '#b8c0b6', 0.16, 0.04, 0.15, { scale: [1.2, 0.7, 1], seg: 7 });
  for (const [y0, y1, c] of [[0.1, 0.62, '#a86542'], [0.62, 1.42, '#5c8c92'], [1.42, 2.02, '#b06743'], [2.02, 3.12, '#57868c']]) f.rod([0, y0, 0], [0, y1, 0], 0.038, 0.046, c, { seg: 12 });
  for (const cy of [0.62, 1.02, 1.42, 1.82, 2.02, 2.55, 2.95]) f.cyl(0.055, 0.055, 0.056, cy === 1.02 ? '#e6d9b8' : '#8a5a3f', 0, cy, 0, { seg: 12 });
  f.sphere(0.058, '#d9b66d', 0, 3.15, 0, { seg: 12, rings: 8 });
  f.cyl(0.026, 0.034, 0.09, '#d9b66d', 0, 3.22, 0, { seg: 8 });
  f.rbox(0.045, 0.045, 0.15, 0.015, '#6d7f7d', 0.05, 1.06, 0, 0, 0, 0, { seg: 1 });
  f.tube([[0.075, 1.02, 0.03], [0.13, 0.85, 0.08], [0.1, 0.5, 0.13], [0.16, 0.2, 0.16], [0.22, 0.07, 0.1]], 0.017, C.ropeCream, { segments: 14, radial: 5 });

  /* ---------- windsock mouth ring + striped cloth (shader ripples) ---------- */
  const mouth = new THREE.Vector3(PX + 0.2, 3.04, PZ + 0.09);
  const axis = new THREE.Vector3(1, -0.14, 0.36).normalize();
  const qMouth = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
  b.addRaw(new THREE.TorusGeometry(0.205, 0.022, 7, 24), '#eddfc0', new THREE.Matrix4().compose(mouth, qMouth, new THREE.Vector3(1, 1, 1)), 1);
  b.addRaw(new THREE.TorusGeometry(0.205, 0.008, 5, 22), '#c58a5f', new THREE.Matrix4().compose(mouth.clone().addScaledVector(axis, 0.018), qMouth, new THREE.Vector3(1, 1, 1)), 1);
  b.cylBetween([PX, 3.04, PZ], [mouth.x - 0.02, mouth.y, mouth.z - 0.02], 0.022, 0.03, '#5c8c92', { seg: 8 });
  b.sphere(0.04, '#d9b66d', PX, 3.04, PZ, { seg: 8, rings: 6 });

  const e1 = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 1, 0)).normalize();
  const e2 = new THREE.Vector3().crossVectors(axis, e1).normalize();
  const sockCols = ['#ef7a55', '#f7efd7', '#ef7a55', '#f7efd7', '#ef7a55', '#f7efd7'];
  const NL = 20, NA = 12, LEN = 1.06, R0 = 0.2, R1 = 0.072, PH = 0.8;
  const sockPt = (t, a) => {
    const r = lerp(R0, R1, Math.pow(t, 0.85)) * (1 - 0.05 * Math.sin(t * 9 + a * 2) * t);
    const c = mouth.clone().addScaledVector(axis, t * LEN);
    c.y -= 0.17 * t * t;
    return c.addScaledVector(e1, Math.cos(a) * r).addScaledVector(e2, Math.sin(a) * r).toArray();
  };
  for (let i = 0; i < NL; i++) {
    const t0 = i / NL, t1 = (i + 1) / NL;
    const tc = (t0 + t1) * 0.5;
    const c = col3(sockCols[Math.min(5, Math.floor(tc * 6))]);
    const sw0 = Math.pow(t0, 1.15) * 1.0, sw1 = Math.pow(t1, 1.15) * 1.0;
    for (let j = 0; j < NA; j++) {
      const a0 = j / NA * TAU, a1 = (j + 1) / NA * TAU;
      const p00 = sockPt(t0, a0), p10 = sockPt(t1, a0), p11 = sockPt(t1, a1), p01 = sockPt(t0, a1);
      cg.tri(p00, p10, p11, [t0, j / NA], [t1, j / NA], [t1, (j + 1) / NA], c, c, c, sw0, sw1, sw1, PH, 1);
      cg.tri(p00, p11, p01, [t0, j / NA], [t1, (j + 1) / NA], [t0, (j + 1) / NA], c, c, c, sw0, sw1, sw0, PH, 1);
    }
  }
  // little ribbon tails at the end of the sock
  for (const a of [0.3, 2.5]) {
    const pE = sockPt(1, a);
    const c = col3('#f7efd7');
    cg.tri(pE, [pE[0] + 0.16, pE[1] - 0.02, pE[2] + 0.03], [pE[0] + 0.11, pE[1] - 0.065, pE[2] + 0.02], [1, 0], [1, 0], [1, 0], c, c, c, 1.0, 1.25, 1.1, PH + 1.4, 1);
  }

  /* ---------- bunting: cord from waiting-room eave to pole top + 9 pennants ---------- */
  const A0 = new THREE.Vector3(2.06, 2.42, -7.07);       // waiting-room front eave / gutter corner
  const B0 = new THREE.Vector3(PX - 0.03, 3.02, PZ - 0.02);
  const cordPt = (t) => { const p = A0.clone().lerp(B0, t); p.y -= 0.36 * 4 * t * (1 - t); return p; };
  const cordPts = []; for (let i = 0; i <= 26; i++) cordPts.push(cordPt(i / 26).toArray());
  b.tube(cordPts, 0.011, '#e7d7b4', { segments: 32, radial: 5 });
  // small eave eyelet bracket at the waiting-room end
  b.rbox(0.075, 0.11, 0.075, 0.018, '#4f767c', A0.x, A0.y + 0.03, A0.z, 0.25, 0, 0.05, { seg: 2 });
  b.torus(0.034, 0.011, '#d9b66d', A0.x, A0.y + 0.02, A0.z, { rot: [0, 0.5, 0], tubularSeg: 6, radialSeg: 12 });
  b.torus(0.03, 0.009, '#d9b66d', B0.x, B0.y - 0.01, B0.z, { rot: [0, 0.3, 0], tubularSeg: 6, radialSeg: 12 });
  const fcols = ['#ee7c59', '#f6edd3', '#8dd7d2', '#f3c459', '#ee7c59', '#8dd7d2', '#f6edd3', '#f3c459', '#ee7c59'];
  for (let i = 0; i < 9; i++) {
    const tc = 0.075 + i * 0.095;
    const hw = 0.056;
    const pL = cordPt(tc - hw), pR = cordPt(tc + hw), pM = cordPt(tc);
    const tip = pM.clone().add(new THREE.Vector3(0.06 + Math.sin(i * 1.3) * 0.015, -0.29 - (i % 2) * 0.03, 0.04 + Math.sin(i * 1.7) * 0.03));
    const c = col3(fcols[i]);
    const ph = 0.4 + i * 0.63;
    cg.tri([pL.x, pL.y, pL.z], [pM.x, pM.y, pM.z], tip.toArray(), [0, 1], [0.5, 1], [1, 0.05], c, c, c, 0.02, 0.22, 1.0, ph, 0);
    cg.tri([pM.x, pM.y, pM.z], [pR.x, pR.y, pR.z], tip.toArray(), [0.5, 1], [1, 1], [1, 0.05], c, c, c, 0.22, 0.02, 1.0, ph, 0);
    b.sphere(0.021, '#e9d9b8', pM.x, pM.y - 0.004, pM.z, { seg: 7, rings: 5 });
  }

  A.shadow(PX, PZ, 0.56, 0.56, 0);
  A.shadow(2.04, -7.1, 0.34, 0.3, 0.1);
}

