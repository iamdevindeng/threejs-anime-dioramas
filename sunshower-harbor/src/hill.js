import * as THREE from 'three';
import {
  PALETTE, LAYOUT, Batch, GRADIENT_SOFT, toonVertexMaterial, basicVertexMaterial,
  makeCanvasTexture, mulberry32, TAU, lerp, clamp, smoothstep,
} from './core.js';
import { makeStoneWallTexture } from './textures.js';

/* ------------------------------------------------------------------ *
 *  The little green hillside in the far corner: tiled-roof houses,
 *  pines, a stone stairway, hydrangeas and a warm stone lantern.
 * ------------------------------------------------------------------ */

const HILL = { cx: -9.15, cz: -8.85, rx: 2.15, rz: 2.45, height: 2.65 };

export function hillHeight(x, z) {
  const dx = (x - HILL.cx) / HILL.rx, dz = (z - HILL.cz) / HILL.rz;
  const d2 = dx * dx + dz * dz;
  let h = HILL.height * Math.pow(Math.max(0, 1 - d2), 0.62);
  if (h > 0.01) {
    h += 0.13 * Math.sin(x * 2.7 + z * 1.9) * Math.sin(z * 3.1 - x * 1.2) * clamp(h / 1.2, 0, 1);
    h *= smoothstep(-0.02, 0.42, x + 11) * smoothstep(-0.02, 0.42, z + 11);
  }
  return Math.max(0, h);
}

function triPrism(base, height, depth) {
  const s = new THREE.Shape();
  s.moveTo(-base / 2, 0); s.lineTo(base / 2, 0); s.lineTo(0, height); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, steps: 1 });
  g.translate(0, 0, -depth / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

function makeHouse(opts) {
  const { w = 1.6, d = 1.4, wallH = 1.0, roofH = 0.65, wall = '#f2e8cd', roof = '#5f7f8d', trim = '#6e5442', roofTrim = '#486674', accent = '#d77a5e', warm = true, ry = 0, name = 'house' } = opts;
  const group = new THREE.Group(); group.name = name;
  const mat = toonVertexMaterial();
  const b = new Batch(mat, { castShadow: true, receiveShadow: true, name: name + '-toon' });
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe4a2'), vertexColors: true });
  const gb = new Batch(glowMat, { castShadow: false, receiveShadow: false, name: name + '-glow' });
  const sh = new THREE.Shape();

  const eaveY = 0.3 + wallH + 0.02;
  // weathered stone foundation (also hides the hill intersection)
  b.rbox(w + 0.18, 1.9, d + 0.18, 0.07, '#879b8d', 0, -0.64, 0, 0, 0, 0, { seg: 1 });
  b.box(w + 0.26, 0.16, d + 0.26, '#b8b9a6', 0, 0.3, 0, 0, 0, 0);
  b.box(w + 0.2, 0.2, d + 0.2, '#7d9186', 0, -0.05, 0, 0, 0, 0);
  // body
  b.box(w, wallH, d, wall, 0, 0.3 + wallH / 2, 0);
  // subtle plaster skirt + timber frame
  b.box(w + 0.02, 0.1, d + 0.02, trim, 0, 0.42, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box(0.08, wallH + 0.06, 0.08, trim, sx * (w / 2 - 0.035), 0.3 + wallH / 2, sz * (d / 2 - 0.035));
  }
  b.box(w + 0.03, 0.075, 0.075, trim, 0, 0.3 + wallH - 0.14, d / 2);
  b.box(w + 0.03, 0.075, 0.075, trim, 0, 0.3 + wallH - 0.14, -d / 2);
  // set of wooden sliding doors on the front (+Z)
  // warm window left, wooden door right
  const fz = d / 2 + 0.012;
  function shoji(cx, cy, ww, wh, face = 'front') {
    const gx = face === 'front' ? cx : w / 2 + 0.014;
    const gy = cy, gz = face === 'front' ? fz : cx;
    if (face === 'front') {
      gb.box(ww, wh, 0.02, '#ffe5a6', cx, cy, gz);
      // frame
      b.box(ww + 0.08, 0.055, 0.045, trim, cx, cy + wh / 2 + 0.02, gz + 0.01);
      b.box(ww + 0.08, 0.055, 0.045, trim, cx, cy - wh / 2 - 0.02, gz + 0.01);
      b.box(0.055, wh + 0.06, 0.045, trim, cx - ww / 2 - 0.02, cy, gz + 0.01);
      b.box(0.055, wh + 0.06, 0.045, trim, cx + ww / 2 + 0.02, cy, gz + 0.01);
      // shoji lattice
      b.box(0.026, wh, 0.035, trim, cx, cy, gz + 0.02);
      b.box(ww, 0.026, 0.035, trim, cx, cy, gz + 0.02);
      b.box(ww, 0.02, 0.035, '#b58d62', cx, cy + wh * 0.3, gz + 0.021);
    } else {
      gb.box(0.02, wh, ww, '#ffe5a6', gx, gy, gz);
      b.box(0.045, 0.055, ww + 0.08, trim, gx + 0.01, gy + wh / 2 + 0.02, gz);
      b.box(0.045, 0.055, ww + 0.08, trim, gx + 0.01, gy - wh / 2 - 0.02, gz);
      b.box(0.045, wh + 0.06, 0.055, trim, gx + 0.01, gy, gz - ww / 2 - 0.02);
      b.box(0.045, wh + 0.06, 0.055, trim, gx + 0.01, gy, gz + ww / 2 + 0.02);
      b.box(0.035, wh, 0.026, trim, gx + 0.02, gy, gz);
      b.box(0.035, 0.026, ww, trim, gx + 0.02, gy, gz);
    }
  }
  shoji(-w * 0.22, 0.3 + wallH * 0.56, Math.min(0.64, w * 0.4), 0.46, 'front');
  shoji(0.26, 0.3 + wallH * 0.53, Math.min(0.42, w * 0.28), 0.42, 'side');

  // sliding front door: pale wood + frosted pane, slightly ajar dark gap
  const doorX = w * 0.26;
  b.box(0.42, 0.82, 0.045, '#e6d5b1', doorX, 0.72, fz);
  b.box(0.045, 0.84, 0.06, trim, doorX - 0.22, 0.72, fz + 0.02);
  b.box(0.045, 0.84, 0.06, trim, doorX + 0.22, 0.72, fz + 0.02);
  b.box(0.46, 0.06, 0.06, trim, doorX, 1.16, fz + 0.02);
  b.box(0.22, 0.3, 0.035, '#5e7e83', doorX + 0.06, 0.94, fz + 0.035);
  b.box(0.036, 0.14, 0.05, '#c9a55a', doorX - 0.12, 0.64, fz + 0.05);
  b.box(0.32, 0.04, 0.36, '#9c8263', doorX, 0.38, d / 2 + 0.22); // engawa step
  b.box(0.6, 0.07, 0.32, '#b49569', doorX + 0.03, 0.33, d / 2 + 0.16);
  b.cyl(0.04, 0.045, 0.3, '#7a5d42', doorX - 0.22, 0.15, d / 2 + 0.3, { seg: 6 });
  b.cyl(0.04, 0.045, 0.3, '#7a5d42', doorX + 0.28, 0.15, d / 2 + 0.3, { seg: 6 });

  // tiny flowering pot on the veranda
  b.cyl(0.085, 0.065, 0.12, '#cf7b5c', doorX - 0.31, 0.42, d / 2 + 0.22, { seg: 8 });
  b.sphere(0.1, '#6e9d72', doorX - 0.31, 0.53, d / 2 + 0.22, { seg: 8, scale: [1, 0.7, 1] });
  for (let k = 0; k < 4; k++) b.sphere(0.035, k % 2 ? '#ffece3' : '#f4b7a6', doorX - 0.36 + k * 0.035, 0.59 + (k % 2) * 0.025, d / 2 + 0.22 + (k - 1.5) * 0.025, { seg: 6 });

  // roof: gable, ridge along X
  const eaveZ = d / 2 + 0.30;
  const drop = 0.12;
  const slopeAng = Math.atan2(roofH + drop, eaveZ);
  const slopeLen = Math.sqrt(eaveZ * eaveZ + (roofH + drop) * (roofH + drop));
  const eaveW = w + 0.46;
  // gable infill prism
  b.add(triPrism(d + 0.16, roofH - 0.02, w + 0.05), wall, { pos: [0, eaveY, 0] });
  // barge boards on both gables
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.065, 0.085, slopeLen * 0.94);
      b.add(g, trim, { pos: [sx * (w / 2 + 0.05), eaveY + roofH / 2 - 0.04, sz * eaveZ / 2], rot: [sz * slopeAng, 0, 0] });
    }
  }
  for (const sz of [-1, 1]) {
    const cy = eaveY + roofH / 2 - 0.05;
    // roof slab
    b.box(eaveW, 0.075, slopeLen + 0.08, roof, 0, cy, sz * eaveZ / 2, 0, sz * slopeAng, 0);
    // eave fascia & gutter
    b.box(eaveW + 0.02, 0.075, 0.07, roofTrim, 0, eaveY - 0.135, sz * (eaveZ + 0.015));
    b.cyl(0.038, 0.038, eaveW, '#7d928e', 0, eaveY - 0.19, sz * (eaveZ - 0.015), { seg: 8, rot: [0, 0, Math.PI / 2] });
    // tile ribs running down the slope
    for (let k = 0; k < 7; k++) {
      const rx = -eaveW / 2 + 0.12 + k * (eaveW - 0.24) / 6;
      b.box(0.052, 0.05, slopeLen - 0.12, roofTrim, rx, cy + 0.06, sz * eaveZ / 2, 0, sz * slopeAng, 0, { tint: 0.93 + (k % 2) * 0.06 });
    }
    // horizontal tile courses
    for (let k = 0; k < 4; k++) {
      const f = 0.2 + k * 0.22;
      const zz = sz * (eaveZ * 0.1 + f * eaveZ * 0.86);
      const yy = eaveY + roofH - f * (roofH + drop) + 0.055;
      b.box(eaveW - 0.04, 0.03, 0.045, roofTrim, 0, yy, zz, 0, sz * slopeAng, 0, { tint: 0.9 });
    }
  }
  // ridge cap + end ornaments
  b.cyl(0.075, 0.075, eaveW + 0.12, roofTrim, 0, eaveY + roofH + 0.045, 0, { seg: 10, rot: [0, 0, Math.PI / 2] });
  for (const sx of [-1, 1]) {
    b.sphere(0.1, roofTrim, sx * (eaveW / 2 + 0.06), eaveY + roofH + 0.045, 0, { seg: 10, scale: [0.8, 1.15, 1.0] });
    b.box(0.1, 0.18, 0.08, roofTrim, sx * (eaveW / 2 + 0.1), eaveY + roofH + 0.13, 0);
  }
  // downpipe + little brass chimney
  const px = w / 2 - 0.1;
  b.cyl(0.032, 0.032, eaveY - 0.1, '#7f908b', px, (eaveY - 0.1) / 2 + 0.3, d / 2 + 0.26, { seg: 7 });
  b.cyl(0.075, 0.085, 0.55, '#b4a585', -w * 0.27, eaveY + roofH * 0.62 + 0.18, -d * 0.16, { seg: 10 });
  b.cyl(0.12, 0.105, 0.07, '#7f8f8b', -w * 0.27, eaveY + roofH * 0.62 + 0.48, -d * 0.16, { seg: 10 });

  // a tiny nameplate & wall lamp by the door
  b.box(0.24, 0.1, 0.03, '#e9dfc1', doorX + 0.2, 1.32, fz + 0.035);
  b.box(0.26, 0.03, 0.035, '#71543f', doorX + 0.2, 1.385, fz + 0.04);
  // little rain chain / wind chime by eave
  b.cyl(0.018, 0.018, 0.22, '#c4a86c', -w * 0.42, eaveY - 0.26, d / 2 + 0.12, { seg: 5 });
  b.sphere(0.055, '#e8e2c9', -w * 0.42, eaveY - 0.4, d / 2 + 0.12, { seg: 7 });

  const m = b.into(group);
  const gm = gb.into(group);
  group.position.set(opts.x, opts.y, opts.z);
  group.rotation.y = ry;
  return group;
}

function makePine(b, x, z, baseY, height, seed, lean = 0.25) {
  const rng = mulberry32(seed);
  const topX = x + lean, topZ = z + (rng() - 0.5) * 0.3;
  const curve = [];
  for (let i = 0; i <= 5; i++) {
    const f = i / 5;
    curve.push(new THREE.Vector3(x + (topX - x) * f * f + Math.sin(f * 4 + seed) * 0.06, baseY + height * f * 0.82, z + (topZ - z) * f * f));
  }
  b.tube(curve, 0.095, '#8a6a4c', { segments: 12, radial: 6, tension: 0.4 });
  b.tube(curve.map(p => p.clone().add(new THREE.Vector3(0.025, 0, 0.02))), 0.035, '#b18a62', { segments: 12, radial: 4 });
  // cloud-pruned pine pads
  const pads = [
    [topX, baseY + height * 0.9, topZ, 0.56, 0.28, 0.52],
    [topX - 0.46, baseY + height * 0.75, topZ + 0.14, 0.46, 0.22, 0.42],
    [topX + 0.42, baseY + height * 0.68, topZ - 0.18, 0.44, 0.2, 0.38],
    [topX + 0.08, baseY + height * 0.56, topZ + 0.3, 0.36, 0.17, 0.34],
    [x + (topX - x) * 0.35 + 0.3, baseY + height * 0.5, z + 0.24, 0.34, 0.16, 0.3],
  ];
  pads.forEach(([px, py, pz, rx, ry, rz], i) => {
    const c = i % 2 ? '#5f946c' : '#6da778';
    b.sphere(1, c, px, py, pz, { seg: 12, scale: [rx, ry, rz] });
    b.sphere(1, '#8bbf8a', px - rx * 0.22, py + ry * 0.5, pz + rz * 0.22, { seg: 9, scale: [rx * 0.62, ry * 0.55, rz * 0.6] });
  });
}

function makeRoundTree(b, x, z, baseY, height, seed, tint = '#6ca77c') {
  const rng = mulberry32(seed);
  const topX = x + (rng() - 0.5) * 0.4, topZ = z + (rng() - 0.5) * 0.3;
  b.tube([new THREE.Vector3(x, baseY, z), new THREE.Vector3(x + (topX - x) * 0.4, baseY + height * 0.45, z + 0.05), new THREE.Vector3(topX, baseY + height * 0.72, topZ)], 0.07, '#8c6b4e', { segments: 8, radial: 5 });
  const blobs = [
    [topX, baseY + height * 0.82, topZ, 0.64, 0.54, 0.6, tint],
    [topX - 0.44, baseY + height * 0.69, topZ + 0.1, 0.45, 0.4, 0.44, '#5f9773'],
    [topX + 0.4, baseY + height * 0.7, topZ - 0.08, 0.42, 0.38, 0.42, '#7cb387'],
    [topX + 0.06, baseY + height * 0.96, topZ - 0.2, 0.38, 0.34, 0.38, '#9acb91'],
    [topX - 0.1, baseY + height * 0.72, topZ + 0.38, 0.38, 0.34, 0.38, '#7db489'],
  ];
  for (const [px, py, pz, sx, sy, sz, c] of blobs) {
    b.sphere(1, c, px, py, pz, { seg: 12, scale: [sx, sy, sz] });
    b.sphere(1, '#b5d99d', px - sx * 0.2, py + sy * 0.52, pz + sz * 0.2, { seg: 9, scale: [sx * 0.55, sy * 0.42, sz * 0.55] });
  }
}

function makeBush(b, x, z, baseY, r, seed, flowers = null) {
  const rng = mulberry32(seed);
  b.sphere(1, '#6ca278', x, baseY + r * 0.55, z, { seg: 12, scale: [r, r * 0.72, r * 0.86] });
  b.sphere(1, '#8fc18a', x - r * 0.34, baseY + r * 0.8, z + r * 0.25, { seg: 9, scale: [r * 0.6, r * 0.5, r * 0.58] });
  b.sphere(1, '#5a8f6d', x + r * 0.45, baseY + r * 0.55, z - r * 0.2, { seg: 9, scale: [r * 0.55, r * 0.48, r * 0.55] });
  if (flowers) {
    for (let k = 0; k < 14; k++) {
      const a = rng() * TAU, rr = rng() * r * 0.8;
      const fx = x + Math.cos(a) * rr, fz = z + Math.sin(a) * rr * 0.8, fy = baseY + r * 0.65 + rng() * r * 0.5;
      const c = flowers[Math.floor(rng() * flowers.length)];
      b.sphere(0.075 + rng() * 0.035, c, fx, fy, fz, { seg: 6, scale: [1, 0.8, 1] });
      b.sphere(0.03, '#fff4d8', fx + 0.02, fy + 0.035, fz + 0.02, { seg: 5 });
    }
  }
}

export function createHill() {
  const group = new THREE.Group(); group.name = 'hill';
  const rng = mulberry32(2025);
  const toonMat = toonVertexMaterial();

  // ---------------- heightfield hill with painterly vertex colours ----------------
  const x0 = -10.99, x1 = -6.9, z0 = -10.99, z1 = -6.3;
  const nx = 44, nz = 46;
  const cols = nx + 1, rows = nz + 1;
  const pos = new Float32Array(cols * rows * 3);
  const col = new Float32Array(cols * rows * 3);
  const idx = [];
  const cDeep = new THREE.Color('#3f7f63'), cMid = new THREE.Color('#6faa75'), cLight = new THREE.Color('#9dcd88'), cWarm = new THREE.Color('#c0d689');
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = lerp(x0, x1, i / nx), z = lerp(z0, z1, j / nz);
      const h = hillHeight(x, z);
      const k = (j * cols + i) * 3;
      pos[k] = x; pos[k + 1] = h - 0.015; pos[k + 2] = z;
      const n = 0.5 + 0.5 * Math.sin(x * 2.3 + z * 1.7 + Math.sin(z * 2.1) * 1.4);
      const t = clamp(0.25 + h / 3.4 * 0.55 + n * 0.22, 0, 1);
      const c = new THREE.Color().copy(cDeep).lerp(cMid, smoothstep(0.1, 0.55, t)).lerp(cLight, smoothstep(0.52, 0.92, t) * 0.8);
      c.lerp(cWarm, smoothstep(0.55, 0.8, n) * 0.3);
      // softer/browner in the steep hollows
      c.lerp(new THREE.Color('#4b7d66'), smoothstep(0.35, 0.8, 1 - t) * 0.35);
      col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
    }
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  hg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  hg.setIndex(idx);
  hg.computeVertexNormals();
  const hillMesh = new THREE.Mesh(hg, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT_SOFT }));
  hillMesh.castShadow = true; hillMesh.receiveShadow = true; hillMesh.name = 'hill-grass';
  group.add(hillMesh);

  // ---------------- rocks, stairway, stone lantern, vegetation ----------------
  const b = new Batch(toonMat, { castShadow: true, receiveShadow: true, name: 'hill-static' });
  const gb = new Batch(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe2a0'), vertexColors: true }), { castShadow: false, receiveShadow: false, name: 'hill-glow' });
  const stoneTex = makeStoneWallTexture();

  // boulders tucked around the foot of the hill
  const boulders = [
    [-10.42, -6.86, 0.34, '#a9b3a8'], [-9.94, -6.62, 0.25, '#b9bfb2'], [-9.4, -6.64, 0.3, '#98aaa3'],
    [-8.74, -6.7, 0.26, '#b1b8ab'], [-7.38, -6.72, 0.24, '#aab6ab'], [-10.62, -7.54, 0.32, '#9bafa8'],
    [-7.34, -7.08, 0.28, '#b6bfb3'], [-10.28, -9.02, 0.3, '#9fafa4'],
  ];
  for (const [x, z, r, c] of boulders) {
    const g = new THREE.DodecahedronGeometry(r, 0);
    b.add(g, c, { pos: [x, r * 0.52, z], rot: [rng() * 2, rng() * 3, rng() * 2], scale: [1.25, 0.72, 1.0] });
    b.sphere(r * 0.55, '#7da276', x + r * 0.25, r * 0.9, z + r * 0.2, { seg: 7, scale: [1.1, 0.4, 0.9] });
  }

  // stone stairway climbing from the promenade into the hillside
  const stairX = -8.12, stairW = 0.74;
  const stepCount = 8, run = 0.19, rise = 0.17;
  for (let i = 0; i < stepCount; i++) {
    const top = (i + 1) * rise;
    const zc = -6.08 - i * run;
    b.box(stairW, top + 0.22, 0.23, i % 2 ? '#c8c9b8' : '#d2d1c0', stairX, (top - 0.22) / 2, zc, 0, 0, 0);
    b.box(stairW + 0.03, 0.05, 0.26, '#e1dfcd', stairX, top + 0.005, zc - 0.005);
    // mossy edge
    b.box(0.06, 0.05, 0.19, '#7f9d7d', stairX - stairW / 2 + 0.04, top + 0.025, zc + 0.01);
  }
  // cheek walls following the slope
  for (let i = 0; i < 6; i++) {
    const zc = -6.08 - i * 0.28;
    const top = 0.42 + i * 0.22;
    for (const sx of [-1, 1]) {
      b.rbox(0.16, top, 0.34, 0.035, i % 2 ? '#b9c0b2' : '#c6cab9', stairX + sx * (stairW / 2 + 0.13), top / 2, zc, 0, 0, 0, { seg: 1 });
      if (i === 0 || i === 3 || i === 5) b.sphere(0.16, '#7ba47c', stairX + sx * (stairW / 2 + 0.14), top + 0.04, zc + 0.05, { seg: 7, scale: [1.2, 0.5, 1.1] });
    }
  }
  // top landing pads
  for (const [px, pz, pr] of [[-8.12, -7.7, 0.19], [-8.2, -7.96, 0.2], [-8.42, -8.2, 0.18]]) {
    b.cyl(pr, pr * 1.05, 0.09, '#c6c8b7', px, Math.max(0, hillHeight(px, pz)) + 0.02, pz, { seg: 7 });
  }
  // simple iron handrail on the right side
  const railMat = '#3f5b60';
  const railPts = [[-7.69, 0.82, -6.0], [-7.69, 1.5, -6.75], [-7.69, 2.02, -7.5]];
  b.tube(railPts, 0.032, railMat, { segments: 14, radial: 6 });
  for (const [px, py, pz] of [[-7.69, 0.8, -6.0], [-7.69, 1.55, -6.78], [-7.69, 2.0, -7.48]]) {
    b.cyl(0.032, 0.04, py, railMat, px, py / 2 + (pz < -7 ? hillHeight(px, pz) * 0.55 : 0), pz, { seg: 7 });
  }

  // stone lantern by the stairs (little warm eye)
  const lx = -7.72, lz = -5.76;
  b.cyl(0.21, 0.26, 0.12, '#aab4a8', lx, 0.06, lz, { seg: 8 });
  b.cyl(0.085, 0.11, 0.52, '#b8c0b2', lx, 0.38, lz, { seg: 8 });
  b.cyl(0.24, 0.16, 0.1, '#aab4a8', lx, 0.69, lz, { seg: 8 });
  b.box(0.26, 0.22, 0.26, '#c3c8b8', lx, 0.86, lz);
  gb.box(0.14, 0.12, 0.27, '#ffe9ae', lx, 0.86, lz);
  b.cone(0.3, 0.2, '#98a69e', lx, 1.08, lz, { seg: 8 });
  b.sphere(0.045, '#b9c1b1', lx, 1.2, lz, { seg: 6 });

  // ---------------- trees & bushes ----------------
  makePine(b, -10.48, -10.18, hillHeight(-10.48, -10.18), 3.2, 3, 0.3);
  makeRoundTree(b, -7.72, -9.68, hillHeight(-7.72, -9.68), 2.5, 11, '#64a078');
  makeRoundTree(b, -10.55, -8.12, hillHeight(-10.55, -8.12), 2.0, 22, '#70a97c');
  makeBush(b, -7.32, -7.64, hillHeight(-7.32, -7.64), 0.32, 31, ['#b8d2ec', '#d8e8f5', '#f4e6ee']);
  makeBush(b, -8.9, -6.86, hillHeight(-8.9, -6.86) * 0.62, 0.33, 33, ['#a9c9ee', '#e8dff0', '#f6ece8']);
  makeBush(b, -10.45, -6.95, hillHeight(-10.45, -6.95) * 0.55, 0.3, 35, ['#e7d7ec', '#c3d8f1', '#fff2de']);
  makeBush(b, -10.76, -9.5, hillHeight(-10.76, -9.5), 0.36, 37, null);
  makeBush(b, -7.28, -8.72, hillHeight(-7.28, -8.72), 0.3, 39, ['#f4e3d4', '#f0c0c8']);
  // hydrangeas along the stair foot
  for (let k = 0; k < 3; k++) {
    makeBush(b, -8.66 - k * 0.28, -6.58 + (k % 2) * 0.08, 0.02, 0.22, 50 + k, ['#a8c8ec', '#d7e6f5', '#ead9ee']);
  }
  // tiny wildflowers scattered on the grass
  for (let i = 0; i < 30; i++) {
    const fx = -10.6 + rng() * 2.6, fz = -10.6 + rng() * 3.3;
    const fy = hillHeight(fx, fz);
    if (fy < 0.2) continue;
    b.sphere(0.035 + rng() * 0.02, rng() < 0.5 ? '#fff6da' : '#f6d6dc', fx, fy + 0.08, fz, { seg: 5 });
    b.cyl(0.009, 0.011, 0.1, '#5f9066', fx, fy + 0.04, fz, { seg: 4 });
  }

  // little wooden fence along the top terrace edge
  for (let i = 0; i < 5; i++) {
    const fx = -8.6 - i * 0.32, fz = -10.42;
    const fy = hillHeight(fx, fz);
    b.cyl(0.035, 0.045, 0.5, '#86684b', fx, fy + 0.25, fz, { seg: 6 });
  }
  b.box(1.55, 0.05, 0.05, '#967655', -9.24, hillHeight(-9.24, -10.42) + 0.4, -10.42, 0, 0, 0.02);
  b.box(1.5, 0.045, 0.045, '#a58460', -9.24, hillHeight(-9.24, -10.42) + 0.22, -10.42);

  const bm = b.into(group);
  gb.into(group);

  // ---------------- houses on terraces ----------------
  const houses = [
    { name: 'house-top', x: -9.86, y: 2.02, z: -9.93, ry: 0.12, w: 1.56, d: 1.3, wallH: 0.94, roofH: 0.6, wall: '#f3e7ca', roof: '#5d7d8d', roofTrim: '#466373', warm: true },
    { name: 'house-mid', x: -8.27, y: 1.86, z: -8.86, ry: -0.22, w: 1.24, d: 1.08, wallH: 0.84, roofH: 0.52, wall: '#ecd9b0', roof: '#4b6b7e', roofTrim: '#3a5668', warm: true },
    { name: 'house-low', x: -9.46, y: 1.62, z: -7.34, ry: 0.26, w: 1.3, d: 1.02, wallH: 0.84, roofH: 0.52, wall: '#ebe9d2', roof: '#d18b6b', roofTrim: '#ae6c52', warm: true },
  ];
  for (const h of houses) {
    const g = makeHouse(h);
    group.add(g);
  }

  // puffs of chimney smoke? No — keep air crisp; only a soft little halo at the stone lantern.
  return { group, hillHeight, HILL };
}

export default { createHill };
