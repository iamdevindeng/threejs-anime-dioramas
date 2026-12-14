import * as THREE from 'three';
import {
  PALETTE, LAYOUT, SUN_POS, Batch, GRADIENT_SOFT, toonVertexMaterial, toonTextureMaterial,
  basicVertexMaterial, makeCanvasTexture, roundRect, speckle, mulberry32, TAU, clamp, lerp, smoothstep, noOutline,
} from './core.js';
import {
  makeConcreteTopTexture, makeMasonryTexture, makeHarborStencilTexture, makeTideGaugeTexture,
  makeHazardTexture, makePlaqueTexture, makeSoftHaloTexture, makeManholeTexture,
} from './textures.js';
import { createHill, hillHeight } from './hill.js';
import { createLighthouse } from './lighthouse.js';
import { createSeabed } from './seabed.js';

/* ------------------------------------------------------------------ *
 *  The harbor itself: square diorama base, concrete quay & cut faces,
 *  steps + landing, cleats & bollards, ring lamp posts, sagging wires,
 *  tide-stained walls, ladders, rings, barnacles, seaweed & plaque.
 * ------------------------------------------------------------------ */

const { Vector3 } = THREE;

function deckQuad(x0, x1, z0, z1, y) {
  const g = new THREE.BufferGeometry();
  const uv = (x, z) => [(x + 11) / 22, 1 - (z + 11) / 22];
  const p = [[x0, y, z0], [x1, y, z0], [x0, y, z1], [x1, y, z1]];
  const pos = [], uvs = [], nor = [], ind = [];
  p.forEach(([x, yy, z]) => { pos.push(x, yy, z); const [u, v] = uv(x, z); uvs.push(u, v); nor.push(0, 1, 0); });
  ind.push(0, 2, 1, 1, 2, 3);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(ind);
  return g;
}

/** Quad with world-space hazard UVs. kind: 'top' | '+x' | '+z' | '-x' | '-z'. */
function hazardQuad(x0, x1, y0, y1, z0, z1, kind, unit = 0.44) {
  // For top: x0,x1,z0,z1 and y0==y1 is surface. For vertical faces pass a zero-thickness axis range.
  let pos, uv;
  if (kind === 'top') {
    const y = y0;
    pos = [x0, y, z0, x1, y, z0, x0, y, z1, x1, y, z1];
    uv = [x0 / unit, z0 / unit, x1 / unit, z0 / unit, x0 / unit, z1 / unit, x1 / unit, z1 / unit];
  } else if (kind === '+x') {
    const x = x1;
    pos = [x, y0, z0, x, y0, z1, x, y1, z0, x, y1, z1];
    uv = [z0 / unit, y0 / unit, z1 / unit, y0 / unit, z0 / unit, y1 / unit, z1 / unit, y1 / unit];
  } else if (kind === '+z') {
    const z = z1;
    pos = [x0, y0, z, x1, y0, z, x0, y1, z, x1, y1, z];
    uv = [x0 / unit, y0 / unit, x1 / unit, y0 / unit, x0 / unit, y1 / unit, x1 / unit, y1 / unit];
  } else if (kind === '-x') {
    const x = x0;
    pos = [x, y0, z1, x, y0, z0, x, y1, z1, x, y1, z0];
    uv = [z1 / unit, y0 / unit, z0 / unit, y0 / unit, z1 / unit, y1 / unit, z0 / unit, y1 / unit];
  } else {
    const z = z0;
    pos = [x1, y0, z, x0, y0, z, x1, y1, z, x0, y1, z];
    uv = [x1 / unit, y0 / unit, x0 / unit, y0 / unit, x1 / unit, y1 / unit, x0 / unit, y1 / unit];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const n = kind === 'top' ? [0, 1, 0] : kind === '+x' ? [1, 0, 0] : kind === '+z' ? [0, 0, 1] : kind === '-x' ? [-1, 0, 0] : [0, 0, -1];
  g.setAttribute('normal', new THREE.Float32BufferAttribute([...n, ...n, ...n, ...n], 3));
  g.setIndex([0, 2, 1, 1, 2, 3]);
  return g;
}

function catenary(a, b, sag, n = 22) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = new Vector3().lerpVectors(a, b, t);
    p.y -= sag * Math.sin(Math.PI * t);
    pts.push(p);
  }
  return pts;
}

function makeBollard(batch, b, x, z, baseY = 0, rope = true) {
  const y0 = baseY;
  // octagonal footing
  batch.cyl(0.19, 0.215, 0.07, '#35565d', x, y0 + 0.035, z, { seg: 8 });
  batch.cyl(0.15, 0.18, 0.06, '#43656b', x, y0 + 0.095, z, { seg: 12 });
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * TAU + 0.4;
    batch.sphere(0.028, '#93a6a0', x + Math.cos(a) * 0.155, y0 + 0.075, z + Math.sin(a) * 0.155, { seg: 6 });
  }
  // classic cast-iron mooring bollard profile
  const prof = [
    [0.13, 0.0], [0.13, 0.05], [0.105, 0.09], [0.09, 0.16], [0.078, 0.36], [0.076, 0.55],
    [0.086, 0.65], [0.12, 0.72], [0.145, 0.78], [0.15, 0.84], [0.13, 0.89], [0.085, 0.93], [0.045, 0.95], [0.0, 0.96],
  ];
  batch.lathe(prof, '#2c4a51', x, y0 + 0.11, z, { seg: 14 });
  // worn warm rim & rope polish lines
  batch.torus(0.148, 0.018, '#55777b', x, y0 + 0.94, z, { rot: [Math.PI / 2, 0, 0], radialSeg: 18, tubularSeg: 5 });
  batch.torus(0.081, 0.017, '#c69a5e', x, y0 + 0.66, z, { rot: [Math.PI / 2, 0, 0], radialSeg: 16, tubularSeg: 5 });
  batch.torus(0.079, 0.012, '#5c7a7b', x, y0 + 0.53, z, { rot: [Math.PI / 2, 0, 0], radialSeg: 16, tubularSeg: 4 });
  // highlight strip on the sun-facing shoulder
  batch.box(0.018, 0.26, 0.022, '#6a8b8c', x + 0.075, y0 + 0.32, z + 0.03, 0.4);
  if (rope) {
    // coiled orange-cream mooring rope around the waist
    const ropeCols = ['#e9a26a', '#f5e7c8', '#e9a26a'];
    for (let k = 0; k < 3; k++) {
      batch.torus(0.088 + k * 0.007, 0.023, ropeCols[k], x + (k - 1) * 0.004, y0 + 0.56 - k * 0.047, z, { rot: [Math.PI / 2 + 0.08 * (k - 1), 0, 0.06 * k], radialSeg: 18, tubularSeg: 5 });
    }
    // a trailing end sliding down the bollard
    batch.tube([
      new Vector3(x - 0.08, y0 + 0.52, z + 0.045),
      new Vector3(x - 0.12, y0 + 0.4, z + 0.075),
      new Vector3(x - 0.105, y0 + 0.26, z + 0.105),
      new Vector3(x - 0.07, y0 + 0.17, z + 0.1),
    ], 0.022, '#eeb07c', { segments: 10, radial: 5 });
  }
}

function buildLamp(lamp, batch, glowBatch, softBatch, haloGroup) {
  const { x, z, h } = lamp;
  const baseY = 0;
  const iron = '#2c4b53', ironHi = '#4e6e73', brass = '#d3a95d';
  // footing
  batch.cyl(0.22, 0.27, 0.1, '#c5cabd', x, 0.05, z, { seg: 10 });
  batch.cyl(0.17, 0.2, 0.16, iron, x, 0.17, z, { seg: 12 });
  batch.torus(0.16, 0.025, brass, x, 0.27, z, { rot: [Math.PI / 2, 0, 0], radialSeg: 16, tubularSeg: 5 });
  // fluted slim shaft
  const shaftH = h - 0.45;
  batch.cyl(0.052, 0.078, shaftH, iron, x, 0.28 + shaftH / 2, z, { seg: 10 });
  // fluting highlight fins
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * TAU + 0.4;
    batch.cyl(0.012, 0.014, shaftH * 0.88, ironHi, x + Math.cos(a) * 0.068, 0.28 + shaftH * 0.48, z + Math.sin(a) * 0.068, { seg: 5, tint: 0.95 });
  }
  batch.torus(0.085, 0.024, brass, x, 0.95, z, { rot: [Math.PI / 2, 0, 0], radialSeg: 16, tubularSeg: 5 });
  batch.torus(0.075, 0.02, ironHi, x, 2.45, z, { rot: [Math.PI / 2, 0, 0], radialSeg: 16, tubularSeg: 5 });
  // top cap / wire anchor
  batch.cyl(0.035, 0.06, 0.16, iron, x, 0.28 + shaftH + 0.06, z, { seg: 8 });
  batch.sphere(0.07, brass, x, 0.28 + shaftH + 0.17, z, { seg: 9 });
  batch.cyl(0.012, 0.024, 0.15, iron, x, 0.28 + shaftH + 0.24, z, { seg: 6 });
  // curved arm toward the camera-side, holding the luminous ring
  const armPts = [
    new Vector3(x, 0.28 + shaftH - 0.24, z),
    new Vector3(x + 0.06, 0.28 + shaftH - 0.02, z + 0.035),
    new Vector3(x + 0.19, 3.6, z + 0.11),
    new Vector3(x + 0.31, 3.62, z + 0.18),
  ];
  softBatch.tube(armPts, 0.032, iron, { segments: 16, radial: 7 });
  // little scroll under the arm
  softBatch.torus(0.1, 0.024, iron, x + 0.11, 3.45, z + 0.06, { rot: [0.1, 0.55, 0.35], radialSeg: 16, tubularSeg: 6 });
  // ring lamp centre (also used by drips: lowest rim ≈ y 3.31)
  const rx = x + 0.31, ry = 3.64, rz = z + 0.18;
  const ringRot = [0.06, 0.62, -0.06];
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...ringRot));
  const zAxis = new Vector3(0, 0, 1).applyQuaternion(q);
  const ring = (R, tube, col, glow, off = 0) => {
    const cx = rx + zAxis.x * off, cy = ry + zAxis.y * off, cz = rz + zAxis.z * off;
    if (glow) glowBatch.torus(R, tube, col, cx, cy, cz, { rot: ringRot, radialSeg: 28, tubularSeg: 9 });
    else softBatch.torus(R, tube, col, cx, cy, cz, { rot: ringRot, radialSeg: 26, tubularSeg: 7 });
  };
  // dark back plate + brass rim + soft glowing halo ring
  ring(0.33, 0.038, '#294850', false, -0.045);
  ring(0.328, 0.023, brass, false, 0.01);
  ring(0.278, 0.06, '#fff0c4', true, 0.025);
  ring(0.205, 0.022, '#2d4d55', false, 0.055);
  ring(0.20, 0.02, '#f8df9a', false, 0.03);
  // spokes and warm bulb at centre
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * TAU + 0.3;
    const ex = rx + Math.cos(a) * 0.2 * Math.cos(0.62), ez = rz - Math.cos(a) * 0.2 * Math.sin(0.62), ey = ry + Math.sin(a) * 0.2;
    softBatch.cylBetween([rx, ry, rz], [ex, ey, ez], 0.012, 0.012, brass, { seg: 5 });
  }
  glowBatch.sphere(0.062, '#fff4cd', rx, ry, rz, { seg: 10 });
  // tiny hanging brass ornament below the ring
  softBatch.cyl(0.022, 0.028, 0.09, brass, rx, ry - 0.37, rz, { seg: 6 });
  softBatch.sphere(0.036, '#f2d38c', rx, ry - 0.43, rz, { seg: 7 });

  // warm halo sprite (layer 2 → excluded from outline/reflection)
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeSoftHaloTexture('rgba(255,243,201,0.85)', 'rgba(255,226,161,0)'),
    color: 0xffffff, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  halo.position.set(rx, ry, rz);
  halo.scale.set(1.15, 1.15, 1);
  halo.layers.set(2);
  halo.userData.noOutline = true;
  haloGroup.add(halo);
  return { halo, ringCenter: [rx, ry, rz], top: [x, 0.28 + shaftH + 0.32, z] };
}

function buildUtilityPole(lamp, batch, softBatch, haloGroup) {
  const { x, z, h } = lamp;
  const baseY = hillHeight(x, z) - 0.04;
  const wood = '#6c5c4a', woodHi = '#947d61', iron = '#354f55';
  batch.cyl(0.105, 0.14, h, wood, x, baseY + h / 2, z, { seg: 9 });
  for (let k = 0; k < 4; k++) {
    const yy = baseY + 0.6 + k * 1.05;
    batch.torus(0.106 - k * 0.004, 0.016, '#4e5147', x, yy, z, { rot: [Math.PI / 2, 0, 0], radialSeg: 12, tubularSeg: 4 });
  }
  // vertical highlight weather streaks
  softBatch.box(0.026, h * 0.86, 0.02, woodHi, x + 0.075, baseY + h * 0.48, z + 0.055, 0.55);
  // crossarms at top
  for (const [yy, ww] of [[baseY + h - 0.34, 1.28], [baseY + h - 0.74, 1.05]]) {
    batch.box(ww, 0.085, 0.1, wood, x, yy, z, 0.35);
    batch.box(ww * 0.9, 0.035, 0.11, '#927a5c', x, yy + 0.045, z + 0.015, 0.35);
    for (const sx of [-0.44, 0, 0.44]) {
      const ix = x + sx * Math.cos(0.35), iz = z - sx * Math.sin(0.35);
      batch.cyl(0.035, 0.05, 0.12, '#f0e8d3', ix, yy + 0.12, iz, { seg: 8 });
      batch.sphere(0.043, '#f7f0de', ix, yy + 0.19, iz, { seg: 8, scale: [1, 0.8, 1] });
      batch.torus(0.045, 0.014, '#8a9b96', ix, yy + 0.1, iz, { rot: [Math.PI / 2, 0, 0], radialSeg: 10, tubularSeg: 4 });
    }
  }
  // rusty transformer can + cable coil
  batch.cyl(0.15, 0.16, 0.36, '#8a9b93', x + 0.11, baseY + h - 1.55, z + 0.14, { seg: 12 });
  batch.cyl(0.12, 0.15, 0.06, '#5d7475', x + 0.11, baseY + h - 1.34, z + 0.14, { seg: 12 });
  softBatch.cylBetween([x + 0.03, baseY + 1.3, z + 0.1], [x + 0.07, baseY + h - 1.7, z + 0.12], 0.022, 0.022, '#334b50', { seg: 5 });
  // little hazard plate
  batch.box(0.28, 0.42, 0.02, '#e8c451', x + 0.065, baseY + 1.25, z + 0.11, 0.6);
  batch.box(0.22, 0.05, 0.022, '#3a5056', x + 0.065, baseY + 1.32, z + 0.115, 0.6);
  batch.box(0.22, 0.05, 0.022, '#3a5056', x + 0.065, baseY + 1.18, z + 0.115, 0.6);
  return { baseY, h };
}

/* ------------------------- wall barnacles & shells ------------------------- */

function addBarnacleCluster(batch, cx, cy, cz, n, face, size = 1) {
  const rng = mulberry32(Math.floor(cx * 137 + cy * 97 + cz * 31 + n));
  const cols = ['#e2dac4', '#d3cdb8', '#c8c8b6', '#eee5cd', '#b9c2b5'];
  for (let i = 0; i < n; i++) {
    const rx = (rng() - 0.5) * 0.62 * size, ry = (rng() - 0.5) * 0.46 * size;
    const r = (0.035 + rng() * 0.038) * size;
    const c = cols[Math.floor(rng() * cols.length)];
    const tx = cx + (face === 'z' ? rx : 0), ty = cy + ry, tz = cz + (face === 'x' ? rx : 0);
    const rot = face === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, -Math.PI / 2];
    // cone shell with a dark aperture
    batch.add(new THREE.CylinderGeometry(r * 0.5, r, r * 1.05, 6, 1, false), c, { pos: [tx, ty, tz + (face === 'z' ? r * 0.2 : 0)], rot });
    if (face === 'x') { batch.parts[batch.parts.length - 1].translate(r * 0.2, 0, 0); }
    batch.add(new THREE.CylinderGeometry(r * 0.26, r * 0.33, 0.012, 6), '#415b5a', { pos: [tx + (face === 'x' ? r * 0.72 : 0), ty, tz + (face === 'z' ? r * 0.72 : 0)], rot });
  }
}

function addOyster(batch, x, y, z, size, face, rng) {
  const cols = ['#c9c5b3', '#d9d1bc', '#b6baad', '#e2dac7', '#bfc3b9'];
  const c = cols[Math.floor(rng() * cols.length)];
  const g1 = new THREE.SphereGeometry(1, 9, 6);
  if (face === 'z') batch.add(g1, c, { pos: [x, y, z], rot: [0, 0, (rng() - 0.5) * 1.4], scale: [0.15 * size, 0.115 * size * (0.7 + rng() * 0.5), 0.04 * size] });
  else batch.add(g1, c, { pos: [x, y, z], rot: [0, 0, (rng() - 0.5) * 1.4], scale: [0.04 * size, 0.115 * size * (0.7 + rng() * 0.5), 0.15 * size] });
  const g2 = new THREE.SphereGeometry(1, 8, 5);
  if (face === 'z') batch.add(g2, '#ebe3d1', { pos: [x - 0.025 * size, y + 0.03 * size, z + 0.03 * size], rot: [0, 0, rng() * 1.6], scale: [0.11 * size, 0.07 * size, 0.035 * size] });
  else batch.add(g2, '#ebe3d1', { pos: [x + 0.03 * size, y + 0.03 * size, z - 0.025 * size], rot: [0, 0, rng() * 1.6], scale: [0.035 * size, 0.07 * size, 0.11 * size] });
}

/* ----------------------- hanging wall seaweed (dynamic) ------------------- */

function makeWallWeeds(specs) {
  // specs: [{x,y,z,len,face:'z'|'x',seed}]
  const SEG = 8;
  const rng = mulberry32(9917);
  const blades = [];
  for (const s of specs) {
    const n = s.blades || 3;
    for (let k = 0; k < n; k++) {
      blades.push({
        x: s.x + (s.face === 'z' ? (rng() - 0.5) * 0.28 : 0),
        y: s.y + (rng() - 0.5) * 0.04,
        z: s.z + (s.face === 'x' ? (rng() - 0.5) * 0.28 : 0) + (s.face === 'z' ? k * 0.008 : 0),
        len: s.len * (0.6 + rng() * 0.72),
        face: s.face,
        phase: rng() * TAU,
        w: 0.035 + rng() * 0.03,
        drift: 0.025 + rng() * 0.04,
      });
    }
  }
  const B = blades.length;
  const pos = new Float32Array(B * (SEG + 1) * 2 * 3);
  const col = new Float32Array(B * (SEG + 1) * 2 * 3);
  const idx = [];
  const pal = ['#2f5e4d', '#3d7055', '#5e8657', '#829b60', '#a6b576'].map(c => new THREE.Color(c));
  for (let bi = 0; bi < B; bi++) {
    const base = bi * (SEG + 1) * 2;
    for (let s = 0; s <= SEG; s++) {
      const tf = s / SEG;
      const f = tf * (pal.length - 1);
      const i = Math.floor(f), fr = f - i;
      const c = pal[Math.min(i, pal.length - 1)].clone().lerp(pal[Math.min(i + 1, pal.length - 1)], fr);
      for (let k = 0; k < 2; k++) {
        const ci = base + s * 2 + k;
        col[ci * 3] = c.r * (k ? 0.76 : 1); col[ci * 3 + 1] = c.g * (k ? 0.8 : 1); col[ci * 3 + 2] = c.b * (k ? 0.82 : 1);
      }
      if (s < SEG) {
        const a0 = base + s * 2;
        idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }));
  mesh.frustumCulled = false; mesh.name = 'wall-seaweed';
  function update(t) {
    const p = geo.attributes.position.array;
    for (let bi = 0; bi < B; bi++) {
      const b = blades[bi];
      const base = bi * (SEG + 1) * 2;
      for (let s = 0; s <= SEG; s++) {
        const tf = s / SEG;
        const arc = Math.pow(tf, 1.45);
        const sway = Math.sin(t * 0.96 + b.phase + tf * 2.2) * 0.075 * arc + Math.sin(t * 0.57 + b.phase * 2 + tf * 1.1) * 0.04 * arc;
        const lift = Math.sin(t * 0.8 + b.phase * 1.7) * 0.035 * arc;
        const cx = b.x + (b.face === 'z' ? sway + b.drift * Math.sin(tf * 3 + b.phase) : 0.02 + lift * 0.5);
        const cy = b.y - b.len * tf + (b.face === 'x' ? 0 : -0.03 * Math.sin(tf * 2.4 + b.phase));
        const cz = b.z + (b.face === 'x' ? sway + b.drift * Math.sin(tf * 3 + b.phase) : 0.03 + lift);
        const hw = b.w * (0.42 + 0.68 * Math.sin(Math.min(1, tf * 1.18 + 0.08) * Math.PI * 0.8)) * (0.6 + 0.4 * tf);
        let ox, oz;
        if (b.face === 'z') { ox = hw; oz = 0; } else { ox = 0; oz = hw; }
        const i0 = (base + s * 2) * 3, i1 = i0 + 3;
        p[i0] = cx - ox; p[i0 + 1] = cy; p[i0 + 2] = cz - oz;
        p[i1] = cx + ox; p[i1 + 1] = cy - 0.012; p[i1 + 2] = cz + oz;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  }
  update(0);
  return { mesh, update };
}

/* -------------------------------- main world ------------------------------ */

export function createWorld(ctx = {}) {
  const group = new THREE.Group(); group.name = 'world';
  const rng = mulberry32(4242);

  const toonMat = toonVertexMaterial();
  const structB = new Batch(toonMat, { castShadow: true, receiveShadow: true, name: 'world-struct' });
  const softB = new Batch(toonMat, { castShadow: false, receiveShadow: false, name: 'world-soft' });
  const glowB = new Batch(basicVertexMaterial(), { castShadow: false, receiveShadow: false, name: 'world-glow' });
  const hazardTex = makeHazardTexture();
  const hazardMat = toonTextureMaterial(hazardTex, { side: THREE.DoubleSide });
  const hazardB = new Batch(hazardMat, { keepUv: true, castShadow: false, receiveShadow: true, name: 'hazard-stripes' });

  // ============================== 1. base / ground ==============================
  // concrete deck top
  const deckGeo = deckQuad(-11, -2.5, -11, 11, 0);
  const backGeo = deckQuad(-2.5, 4.9, -11, -6.7, 0);
  const deckMat = toonTextureMaterial(makeConcreteTopTexture());
  const deckA = new THREE.Mesh(deckGeo, deckMat); deckA.receiveShadow = true; deckA.name = 'quay-deck-left';
  const deckB = new THREE.Mesh(backGeo, deckMat); deckB.receiveShadow = true; deckB.name = 'quay-deck-back';
  group.add(deckA, deckB);

  // masonry cut faces
  const cutFrontTex = makeMasonryTexture({ wUnits: 8.5, hUnits: 3.38, pxW: 2048, pxH: 820, seed: 11, tide: true, caps: true, waterY: -0.62 });
  const cutFront = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 3.38), toonTextureMaterial(cutFrontTex));
  cutFront.position.set(-6.75, -1.69, 11.012); cutFront.receiveShadow = true; cutFront.name = 'cut-face-front';
  group.add(cutFront);
  const cutLeftTex = makeMasonryTexture({ wUnits: 22, hUnits: 3.38, pxW: 2048, pxH: 480, seed: 12, tide: true, caps: true, waterY: -0.9 });
  const cutLeft = new THREE.Mesh(new THREE.PlaneGeometry(22, 3.38), toonTextureMaterial(cutLeftTex));
  cutLeft.position.set(-11.012, -1.69, 0); cutLeft.rotation.y = -Math.PI / 2; cutLeft.receiveShadow = true; cutLeft.name = 'cut-face-left';
  group.add(cutLeft);
  const cutBackTex = makeMasonryTexture({ wUnits: 15.9, hUnits: 3.38, pxW: 2048, pxH: 500, seed: 13, tide: true, caps: true, waterY: -0.62 });
  const cutBack = new THREE.Mesh(new THREE.PlaneGeometry(15.9, 3.38), toonTextureMaterial(cutBackTex));
  cutBack.position.set(-3.05, -1.69, -11.012); cutBack.rotation.y = Math.PI; cutBack.receiveShadow = true; cutBack.name = 'cut-face-back';
  group.add(cutBack);
  // pale deck-edge cap along the land cuts
  structB.box(8.56, 0.095, 0.13, '#e8e6da', -6.75, -0.018, 11.018);
  structB.box(0.13, 0.095, 22.06, '#e8e6da', -11.018, -0.018, 0);
  structB.box(15.96, 0.095, 0.13, '#e8e6da', -3.05, -0.018, -11.018);
  structB.box(0.13, 0.095, 4.36, '#e8e6da', 4.918, -0.018, -8.84);
  structB.box(4.94, 0.09, 0.06, '#e8e6da', -0.02, -0.02, -6.675);
  // brass corner protectors on the visible front corner
  softB.box(0.18, 0.12, 0.18, '#d2aa5e', -10.96, -0.035, 10.97, 0.78);
  softB.box(0.012, 0.4, 0.08, '#cba258', -10.96, -0.26, 10.96, 0.78);

  // plinth: lacquered deep-teal wood base with brass inlay and a little plaque
  const plinthTex = makeCanvasTexture(512, 128, (c, W, H) => {
    const r = mulberry32(71);
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#2d5964'); g.addColorStop(0.5, '#224a56'); g.addColorStop(1, '#183d49');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) {
      c.strokeStyle = r() < 0.5 ? 'rgba(180,215,210,0.08)' : 'rgba(8,30,38,0.22)'; c.lineWidth = 1 + r() * 2;
      const y = r() * H; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(W * 0.3, y + (r() - 0.5) * 8, W * 0.7, y + (r() - 0.5) * 8, W, y + (r() - 0.5) * 5); c.stroke();
    }
  }, { wrap: true });
  plinthTex.repeat.set(7, 1);
  const plinthMat = new THREE.MeshToonMaterial({ map: plinthTex, color: 0xffffff, gradientMap: GRADIENT_SOFT });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(22.86, 0.44, 22.86, 1, 1, 1), plinthMat);
  plinth.position.set(0, -3.61, 0); plinth.receiveShadow = true; plinth.castShadow = true; plinth.name = 'plinth';
  group.add(plinth);
  // bevelled top and bottom lips (warm dark teal)
  softB.box(22.96, 0.06, 22.96, '#2e5b66', 0, -3.40, 0);
  softB.box(23.02, 0.07, 23.02, '#163742', 0, -3.82, 0);
  // brass inlay strips
  softB.box(22.96, 0.028, 0.026, '#d8b26a', 0, -3.425, 11.43);
  softB.box(22.96, 0.028, 0.026, '#d8b26a', 0, -3.425, -11.43);
  softB.box(0.026, 0.028, 22.9, '#d8b26a', 11.43, -3.425, 0);
  softB.box(0.026, 0.028, 22.9, '#d8b26a', -11.43, -3.425, 0);
  // tiny brass corner caps
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) softB.box(0.14, 0.12, 0.14, '#d1aa60', sx * 11.38, -3.61, sz * 11.38);
  // plaque
  softB.box(3.48, 0.54, 0.05, '#6e512d', 0.25, -3.6, 11.425);
  const plaqueTex = makePlaqueTexture();
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(3.36, 0.49), new THREE.MeshBasicMaterial({ map: plaqueTex, toneMapped: false }));
  plaque.position.set(0.25, -3.6, 11.455);
  plaque.userData.noOutline = true;
  group.add(plaque);

  // ============================ 2. quay walls (inner) ============================
  const wallLeftTex = makeMasonryTexture({ wUnits: 17.7, hUnits: 3.38, pxW: 2048, pxH: 520, seed: 21, tide: true, caps: false, waterY: -0.62 });
  const wallLeft = new THREE.Mesh(new THREE.PlaneGeometry(17.7, 3.38), toonTextureMaterial(wallLeftTex));
  wallLeft.position.set(-2.492, -1.69, 2.15); wallLeft.rotation.y = Math.PI / 2; wallLeft.receiveShadow = true; wallLeft.name = 'quay-wall-left';
  const wallBackTex = makeMasonryTexture({ wUnits: 7.4, hUnits: 3.38, pxW: 1024, pxH: 560, seed: 22, tide: true, caps: false, waterY: -0.62 });
  const wallBack = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 3.38), toonTextureMaterial(wallBackTex));
  wallBack.position.set(1.2, -1.69, -6.692); wallBack.receiveShadow = true; wallBack.name = 'quay-wall-back';
  group.add(wallLeft, wallBack);
  // a darker wet strip just above the waterline (softens the wall/deck seam)
  const wetStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#284b50'), transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false });
  // (kept subtle; the masonry already carries a painted tide line)
  // green algae tufts & wet line at quay foot
  for (let i = 0; i < 16; i++) {
    const z = -6.2 + rng() * 16.5;
    const yy = -0.42 - rng() * 0.1;
    softB.sphere(1, rng() < 0.5 ? '#588165' : '#75966d', -2.465, yy, z, { seg: 7, scale: [0.035, 0.13 + rng() * 0.12, 0.22 + rng() * 0.3] });
  }
  for (let i = 0; i < 5; i++) {
    const x = -1.7 + rng() * 5.9;
    softB.sphere(1, rng() < 0.5 ? '#588165' : '#75966d', x, -0.46, -6.665, { seg: 7, scale: [0.25 + rng() * 0.3, 0.12, 0.035] });
  }

  // ============================ 3. hazard curbs & steps ==========================
  function hazardStripOnEdge(x0, x1, z0, z1, y, { outerX = null, outerZ = null, thickness = 0.075 } = {}) {
    // concrete curb body underneath
    structB.box(x1 - x0, thickness, z1 - z0, '#dbd9cc', (x0 + x1) / 2, y - thickness / 2, (z0 + z1) / 2);
    // top painted face
    hazardB.addRaw(hazardQuad(x0, x1, y + 0.003, y + 0.003, z0, z1, 'top'), '#ffffff');
    if (outerX === 'max') hazardB.addRaw(hazardQuad(x0, x1, y - thickness, y + 0.003, z0, z1, '+x'), '#ffffff');
    if (outerZ === 'max') hazardB.addRaw(hazardQuad(x0, x1, y - thickness, y + 0.003, z0, z1, '+z'), '#ffffff');
  }
  // main quay edge (left) — segments skipping the steps and the landing
  hazardStripOnEdge(-2.77, -2.47, -6.7, 4.6, 0.07, { outerX: 'max' });
  hazardStripOnEdge(-2.77, -2.47, 9.15, 11.0, 0.07, { outerX: 'max' });
  hazardStripOnEdge(-2.77, -2.47, 7.15, 7.36, 0.065, { outerX: 'max' });
  // back wharf edge — leaving the slipway clear
  hazardStripOnEdge(-2.47, 3.55, -6.92, -6.66, 0.07, { outerZ: 'max' });
  hazardStripOnEdge(4.93, 4.9, -6.9, -6.7, 0.06, {});

  // steps descending to the water (x runs outward, z is stair width)
  const st = LAYOUT.steps;
  const stepDefs = [
    { x0: -2.5, x1: -2.02, top: -0.16 },
    { x0: -2.02, x1: -1.54, top: -0.32 },
    { x0: -1.54, x1: -1.08, top: -0.48 },
  ];
  stepDefs.forEach((s, i) => {
    const bottom = -1.45;
    structB.box(s.x1 - s.x0, s.top - bottom, st.z1 - st.z0, i % 2 ? '#c9cec3' : '#d3d6ca', (s.x0 + s.x1) / 2, (s.top + bottom) / 2, (st.z0 + st.z1) / 2);
    // bright slightly overhanging tread slab
    structB.box(s.x1 - s.x0 + 0.04, 0.055, st.z1 - st.z0 + 0.02, '#e8e5d7', (s.x0 + s.x1) / 2 + 0.01, s.top - 0.028, (st.z0 + st.z1) / 2);
    // worn yellow-black nosing on the step edge
    const nx0 = s.x1 - 0.14, nx1 = s.x1 + 0.012, ny = s.top + 0.006;
    hazardB.addRaw(hazardQuad(nx0, nx1, ny, ny, st.z0 + 0.04, st.z1 - 0.04, 'top'), '#ffffff');
    hazardB.addRaw(hazardQuad(nx0, nx1, s.top - 0.062, ny, st.z0 + 0.04, st.z1 - 0.04, '+x'), '#ffffff');
    // wet shadow line on the riser
    structB.box(0.025, 0.07, st.z1 - st.z0, '#93a9a2', s.x0 + 0.012, s.top - 0.11, (st.z0 + st.z1) / 2);
    // side cheek blocks facing the camera (z = z1 side)
    if (i < 2) structB.box(s.x1 - s.x0, 0.2, 0.06, '#b5c2b9', (s.x0 + s.x1) / 2, s.top - 0.13, st.z1 + 0.025);
  });
  // side wall of the stair flight facing +Z
  structB.box(1.42, 0.49, 0.07, '#bdc8be', -1.79, -0.24, st.z1 + 0.028);
  // little drain notch / shadow at stair base
  structB.box(0.24, 0.02, 0.3, '#3e585b', -1.2, -0.44, st.z1 - 0.3);

  // lower boat landing platform beside the steps
  const la = LAYOUT.landing;
  structB.box(la.x1 - la.x0, 0.19, la.z1 - la.z0, '#cbd0c5', (la.x0 + la.x1) / 2, la.y - 0.095, (la.z0 + la.z1) / 2);
  structB.box(la.x1 - la.x0 + 0.04, 0.055, la.z1 - la.z0 + 0.04, '#e7e4d5', (la.x0 + la.x1) / 2, la.y - 0.028, (la.z0 + la.z1) / 2);
  // platform support piles (down to the seabed, visible through foam & top water a little)
  for (const [px, pz] of [[-1.28, 5.05], [-1.28, 6.7], [-2.1, 5.05], [-2.1, 6.7]]) {
    structB.cyl(0.105, 0.13, 2.55, '#879e99', px, la.y - 0.12 - 1.25, pz, { seg: 10 });
    softB.torus(0.125, 0.03, '#5b7e77', px, -0.4, pz, { rot: [Math.PI / 2, 0, 0], radialSeg: 10, tubularSeg: 4 });
  }
  // hazard painted outer rim of landing (x=max edge and both ends)
  hazardB.addRaw(hazardQuad(la.x1 - 0.2, la.x1, la.y + 0.006, la.y + 0.006, la.z0 + 0.08, la.z1 - 0.08, 'top'), '#ffffff');
  hazardB.addRaw(hazardQuad(la.x1 - 0.2, la.x1, la.y - 0.17, la.y + 0.006, la.z0 + 0.08, la.z1 - 0.08, '+x'), '#ffffff');
  hazardB.addRaw(hazardQuad(-2.42, la.x1 - 0.24, la.y + 0.006, la.y + 0.006, la.z0, la.z0 + 0.17, 'top'), '#ffffff');
  hazardB.addRaw(hazardQuad(-2.42, la.x1 - 0.24, la.y + 0.006, la.y + 0.006, la.z1 - 0.17, la.z1, 'top'), '#ffffff');
  // rubber fenders on the landing outer face
  for (const fz of [4.95, 5.85, 6.75]) {
    structB.rbox(0.1, 0.17, 0.52, 0.04, '#344b50', la.x1 + 0.045, la.y - 0.1, fz, 0, 0, 0, { seg: 1 });
    softB.box(0.02, 0.05, 0.42, '#537176', la.x1 + 0.1, la.y - 0.05, fz);
  }
  // little iron cleats on the landing corners
  function cleat(x, y, z, ry = 0) {
    softB.box(0.1, 0.035, 0.34, '#36545b', x, y + 0.025, z, ry);
    softB.cyl(0.028, 0.036, 0.11, '#3d5c63', x, y + 0.06, z - 0.11 * Math.cos(ry), { seg: 7 });
    softB.cyl(0.028, 0.036, 0.11, '#3d5c63', x, y + 0.06, z + 0.11 * Math.cos(ry), { seg: 7 });
    softB.sphere(0.042, '#d0a55d', x, y + 0.12, z, { seg: 6 });
  }
  cleat(-1.13, la.y + 0.005, 4.82, 0.3);
  cleat(-1.13, la.y + 0.005, 6.92, -0.2);

  // ================================ 4. bollards ==================================
  for (const b of LAYOUT.bollards) {
    const baseY = b.kind === 'breakwater' ? 0.32 : 0;
    makeBollard(structB, b, b.x, b.z, baseY, b.id !== 'b7');
  }

  // ============================== 5. lamp posts & wires ==========================
  const haloGroup = new THREE.Group(); haloGroup.name = 'lamp-halos';
  const halos = [];
  const wireAnchors = {};
  for (const lamp of LAYOUT.lamps) {
    if (lamp.shade === 'pole') {
      const info = buildUtilityPole(lamp, structB, softB, haloGroup);
      wireAnchors.poleD = info;
    } else {
      const info = buildLamp(lamp, structB, glowB, softB, haloGroup);
      halos.push(info);
      wireAnchors[lamp.id] = { top: info.top, ringCenter: info.ringCenter };
    }
  }
  // delicate sagging wires crossing the sky
  const topA = new Vector3(...wireAnchors.lampA.top);
  const topB = new Vector3(...wireAnchors.lampB.top);
  const topC = new Vector3(...wireAnchors.lampC.top);
  const poleDBase = wireAnchors.poleD.baseY, poleDH = wireAnchors.poleD.h;
  const pd1 = new Vector3(LAYOUT.lamps[3].x - 0.44 * Math.cos(0.35), poleDBase + poleDH - 0.2, LAYOUT.lamps[3].z + 0.44 * Math.sin(0.35));
  const pd2 = new Vector3(LAYOUT.lamps[3].x + 0.44 * Math.cos(0.35), poleDBase + poleDH - 0.2, LAYOUT.lamps[3].z - 0.44 * Math.sin(0.35));
  const wireSpecs = [
    [topA, topC, 0.82, 0.015], [topA, topB, 0.66, 0.015],
    [topC, pd2, 0.5, 0.013], [topB, pd1, 0.42, 0.013],
    [new Vector3(LAYOUT.lamps[3].x + 0.1, poleDBase + poleDH - 0.78, LAYOUT.lamps[3].z), new Vector3(-9.15, 3.6, -7.95), 0.3, 0.011],
  ];
  for (const [a, b, sag, rad] of wireSpecs) {
    softB.tube(catenary(a, b, sag, 24), rad, '#28474e', { segments: 26, radial: 4, tension: 0.4 });
    // tiny ceramic insulators near endpoints
    softB.sphere(rad * 2.8, '#efe7d2', a.x, a.y - 0.02, a.z, { seg: 6 });
    softB.sphere(rad * 2.8, '#efe7d2', b.x, b.y - 0.02, b.z, { seg: 6 });
  }
  group.add(haloGroup);

  // ============================ 6. wall stories & cutaway decor ==================
  // orange life ring mounted on the left foreground parapet rail (later)
  // ----- front cut face: faded harbor stencil, tide gauge, rings, ladder -----
  const stencil = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 1.03), new THREE.MeshBasicMaterial({ map: makeHarborStencilTexture(), transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
  stencil.position.set(-8.72, -1.52, 11.043); stencil.rotation.z = 0.012; stencil.userData.noOutline = true; stencil.renderOrder = 1;
  group.add(stencil);
  const gauge = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.95), new THREE.MeshBasicMaterial({ map: makeTideGaugeTexture(), transparent: true, toneMapped: false, depthWrite: false }));
  gauge.position.set(-5.32, -0.86, 11.05); gauge.userData.noOutline = true; gauge.renderOrder = 1;
  group.add(gauge);
  // painted depth ticks next to the gauge
  for (let k = 0; k < 6; k++) {
    softB.box(0.1, 0.012, 0.012, '#e8e7d6', -5.12, -0.42 - k * 0.16, 11.042);
  }

  // rusty iron ladder on the front cut face (left of the water window)
  function frontLadder(x, z, yTop, yBot, width = 0.44) {
    const rust = '#a76645', rustD = '#75513f', rustH = '#d19363';
    for (const sx of [-1, 1]) {
      const rx = x + sx * width / 2;
      structB.cylBetween([rx, yBot, z], [rx, yTop, z], 0.028, 0.032, rust, { seg: 7 });
      structB.cylBetween([rx + 0.012, yBot + 0.1, z + 0.005], [rx + 0.012, yTop - 0.05, z + 0.005], 0.012, 0.012, rustH, { seg: 5 });
      // curved hooks over the deck edge
      structB.tube([new Vector3(rx, yTop, z), new Vector3(rx, yTop + 0.1, z), new Vector3(rx, yTop + 0.17, z - 0.09), new Vector3(rx, yTop + 0.13, z - 0.2)], 0.03, rustD, { segments: 9, radial: 6 });
      // wall stand-offs
      for (const yy of [yTop - 0.25, yBot + 0.2]) structB.cylBetween([rx, yy, z - 0.03], [rx, yy, z - 0.12], 0.023, 0.023, rustD, { seg: 5 });
    }
    const rungs = Math.max(4, Math.round((yTop - yBot) / 0.24));
    for (let k = 0; k < rungs; k++) {
      const yy = yBot + 0.12 + k * ((yTop - yBot - 0.24) / (rungs - 1));
      structB.cylBetween([x - width / 2, yy, z + 0.012], [x + width / 2, yy, z + 0.012], 0.024, 0.024, k % 3 === 1 ? rustH : rust, { seg: 7 });
    }
    // rust bleed streaks underneath
    for (let k = 0; k < 4; k++) {
      const yy = yBot + 0.2 + k * 0.26;
      softB.box(width * (0.7 + rng() * 0.6), 0.06 + rng() * 0.13, 0.012, '#96664c', x + (rng() - 0.5) * 0.16, yy - 0.15, z - 0.01, 0, 0, 0, { tint: 0.9 });
    }
  }
  frontLadder(-3.36, 11.075, 0.2, -1.5, 0.46);

  // rusty ladder hanging down the inner quay wall next to the steps
  function wallLadder(z, x, yTop, yBot, width = 0.44) {
    const rust = '#a76645', rustD = '#75513f', rustH = '#d19363';
    for (const sz of [-1, 1]) {
      const rz = z + sz * width / 2;
      structB.cylBetween([x, yBot, rz], [x, yTop, rz], 0.027, 0.032, rust, { seg: 7 });
      structB.cylBetween([x + 0.005, yBot + 0.08, rz], [x + 0.005, yTop - 0.05, rz], 0.011, 0.011, rustH, { seg: 5 });
      structB.tube([new Vector3(x, yTop, rz), new Vector3(x, yTop + 0.1, rz), new Vector3(x - 0.08, yTop + 0.16, rz), new Vector3(x - 0.18, yTop + 0.12, rz)], 0.03, rustD, { segments: 9, radial: 6 });
    }
    const rungs = Math.max(4, Math.round((yTop - yBot) / 0.24));
    for (let k = 0; k < rungs; k++) {
      const yy = yBot + 0.12 + k * ((yTop - yBot - 0.24) / (rungs - 1));
      structB.cylBetween([x + 0.015, yy, z - width / 2], [x + 0.015, yy, z + width / 2], 0.024, 0.024, k % 3 === 1 ? rustH : rust, { seg: 7 });
    }
    for (let k = 0; k < 4; k++) {
      softB.box(0.012, 0.07 + rng() * 0.12, width * (0.65 + rng() * 0.5), '#96664c', x - 0.005, yTop - 0.3 - k * 0.24, z + (rng() - 0.5) * 0.15, 0, 0, 0, { tint: 0.9 });
    }
  }
  wallLadder(10.56, -2.43, 0.19, -1.46, 0.46);

  // mooring rings (iron plates + hanging loops)
  function ringMooring(x, y, z, face = 'z', s = 1) {
    const iron = '#39565c', rusty = '#a76547', hi = '#d5a06f';
    if (face === 'z') {
      softB.box(0.27 * s, 0.3 * s, 0.055, iron, x, y, z);
      softB.box(0.19 * s, 0.21 * s, 0.062, '#4d6c70', x, y, z + 0.004);
      softB.sphere(0.035 * s, hi, x - 0.085 * s, y + 0.09 * s, z + 0.04, { seg: 6 });
      softB.sphere(0.035 * s, hi, x + 0.085 * s, y + 0.09 * s, z + 0.04, { seg: 6 });
      softB.torus(0.105 * s, 0.032 * s, rusty, x, y - 0.18 * s, z + 0.065, { rot: [0.12, 0.12, 0.1], radialSeg: 18, tubularSeg: 7 });
      softB.torus(0.102 * s, 0.011 * s, hi, x - 0.01, y - 0.18 * s, z + 0.085, { rot: [0.12, 0.12, 0.1], radialSeg: 16, tubularSeg: 5 });
    } else {
      softB.box(0.055, 0.3 * s, 0.27 * s, iron, x, y, z);
      softB.box(0.062, 0.21 * s, 0.19 * s, '#4d6c70', x + 0.004, y, z);
      softB.sphere(0.035 * s, hi, x + 0.04, y + 0.09 * s, z - 0.085 * s, { seg: 6 });
      softB.sphere(0.035 * s, hi, x + 0.04, y + 0.09 * s, z + 0.085 * s, { seg: 6 });
      softB.torus(0.105 * s, 0.032 * s, rusty, x + 0.065, y - 0.18 * s, z, { rot: [0.12, 1.2, 0.1], radialSeg: 18, tubularSeg: 7 });
    }
  }
  ringMooring(-6.62, -0.16, 11.03, 'z', 0.95);
  ringMooring(-2.44, -0.13, 9.58, 'x', 0.9);
  ringMooring(-2.44, -0.15, 3.1, 'x', 0.9);
  ringMooring(-2.44, -0.13, -4.1, 'x', 0.9);
  ringMooring(1.35, -0.16, -6.68, 'z', 0.85);

  // hanging old tyre fenders on the quay wall
  for (const [z, yy] of [[3.42, -0.08], [-3.9, -0.09], [-5.7, -0.07]]) {
    softB.torus(0.21, 0.085, '#314c52', -2.38, yy, z, { rot: [0.05, Math.PI / 2, 0.08], radialSeg: 20, tubularSeg: 8 });
    softB.torus(0.21, 0.028, '#547174', -2.36, yy, z, { rot: [0.05, Math.PI / 2, 0.08], radialSeg: 18, tubularSeg: 5 });
    softB.tube([new Vector3(-2.47, 0.0, z - 0.12), new Vector3(-2.42, -0.1, z - 0.11), new Vector3(-2.4, yy + 0.19, z - 0.02)], 0.02, '#d0a274', { segments: 8, radial: 5 });
    softB.tube([new Vector3(-2.47, 0.0, z + 0.12), new Vector3(-2.42, -0.1, z + 0.11), new Vector3(-2.4, yy + 0.19, z + 0.02)], 0.02, '#d0a274', { segments: 8, radial: 5 });
  }

  // barnacles and oyster shells on the front cut face
  addBarnacleCluster(softB, -9.62, -2.2, 11.04, 12, 'z', 1.1);
  addBarnacleCluster(softB, -9.25, -1.46, 11.04, 9, 'z', 0.9);
  addBarnacleCluster(softB, -7.86, -2.45, 11.04, 10, 'z', 0.85);
  addBarnacleCluster(softB, -7.2, -1.8, 11.04, 8, 'z', 0.8);
  addBarnacleCluster(softB, -5.86, -2.35, 11.04, 11, 'z', 1.0);
  addBarnacleCluster(softB, -5.62, -1.35, 11.04, 7, 'z', 0.75);
  addBarnacleCluster(softB, -4.38, -2.15, 11.04, 10, 'z', 0.9);
  addBarnacleCluster(softB, -4.0, -1.1, 11.04, 7, 'z', 0.72);
  addBarnacleCluster(softB, -3.0, -2.42, 11.04, 9, 'z', 0.85);
  // inner quay wall barnacles around the waterline
  addBarnacleCluster(softB, -2.455, -0.25, 10.1, 9, 'x', 0.85);
  addBarnacleCluster(softB, -2.455, -0.35, 6.92, 7, 'x', 0.8);
  addBarnacleCluster(softB, -2.455, -0.28, 3.62, 8, 'x', 0.85);
  addBarnacleCluster(softB, -2.455, -0.34, 0.35, 8, 'x', 0.8);
  addBarnacleCluster(softB, -2.455, -0.3, -1.95, 7, 'x', 0.8);
  addBarnacleCluster(softB, -1.2, -0.3, -6.655, 8, 'z', 0.8);
  addBarnacleCluster(softB, 2.9, -0.35, -6.655, 7, 'z', 0.8);

  const oRng = mulberry32(5519);
  const oysterSpots = [
    [-9.72, -1.14, 1.15], [-9.48, -0.97, 0.95], [-9.99, -1.72, 0.86], [-8.15, -1.06, 1.0], [-7.92, -1.2, 0.86],
    [-6.03, -1.1, 0.95], [-5.76, -0.92, 1.1], [-5.52, -1.6, 0.8], [-4.62, -0.8, 0.95], [-4.36, -0.72, 0.8],
    [-3.42, -1.32, 0.92], [-3.08, -0.92, 0.85], [-10.28, -0.88, 0.9],
  ];
  for (const [ox, oy, os] of oysterSpots) addOyster(softB, ox, oy, 11.052, os, 'z', oRng);
  for (const [oz, oy, os] of [[10.25, -0.18, 0.8], [10.02, -0.25, 0.7], [6.84, -0.22, 0.75], [3.52, -0.2, 0.7], [0.5, -0.24, 0.72], [-1.86, -0.2, 0.7]]) {
    addOyster(softB, -2.446, oy, oz, os, 'x', oRng);
  }

  // ----- dynamic hanging seaweed on the wall + cut face -----
  const weedFront = makeWallWeeds([
    { x: -10.25, y: -0.25, z: 11.085, len: 0.78, face: 'z', blades: 4 },
    { x: -9.95, y: -0.1, z: 11.06, len: 0.52, face: 'z', blades: 3 },
    { x: -7.22, y: -0.34, z: 11.09, len: 0.92, face: 'z', blades: 4 },
    { x: -6.32, y: -0.18, z: 11.07, len: 0.6, face: 'z', blades: 3 },
    { x: -4.9, y: -0.36, z: 11.09, len: 0.78, face: 'z', blades: 4 },
    { x: -4.06, y: -0.12, z: 11.07, len: 0.5, face: 'z', blades: 3 },
    { x: -2.92, y: -0.34, z: 11.09, len: 0.95, face: 'z', blades: 4 },
    { x: -7.64, y: -2.12, z: 11.075, len: 0.72, face: 'z', blades: 3 },
    { x: -6.18, y: -1.84, z: 11.075, len: 0.58, face: 'z', blades: 3 },
    { x: -10.16, y: -1.7, z: 11.075, len: 0.64, face: 'z', blades: 3 },
  ]);
  const weedWall = makeWallWeeds([
    { x: -2.43, y: -0.2, z: 10.82, len: 0.86, face: 'x', blades: 4 },
    { x: -2.43, y: -0.26, z: 9.96, len: 0.58, face: 'x', blades: 3 },
    { x: -2.43, y: -0.24, z: 3.22, len: 0.74, face: 'x', blades: 4 },
    { x: -2.43, y: -0.28, z: 2.62, len: 0.52, face: 'x', blades: 3 },
    { x: -2.43, y: -0.26, z: -4.24, len: 0.7, face: 'x', blades: 4 },
    { x: -2.43, y: -0.22, z: -5.9, len: 0.55, face: 'x', blades: 3 },
    { x: -1.42, y: -0.22, z: -6.658, len: 0.5, face: 'z', blades: 3 },
    { x: 3.06, y: -0.22, z: -6.658, len: 0.56, face: 'z', blades: 3 },
  ]);
  group.add(weedFront.mesh, weedWall.mesh);

  // ============================ 7. street dressing & details =====================
  // manhole & drain grates
  const manhole = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.82), new THREE.MeshBasicMaterial({ map: makeManholeTexture(), transparent: true, depthWrite: false, toneMapped: false }));
  manhole.rotation.x = -Math.PI / 2; manhole.rotation.z = 0.25; manhole.position.set(-8.7, 0.015, 7.85); manhole.userData.noOutline = true; manhole.renderOrder = 1;
  group.add(manhole);
  function drainGrate(x, z, ry = 0) {
    softB.box(0.72, 0.03, 0.34, '#4d676a', x, 0.017, z, ry);
    softB.box(0.76, 0.022, 0.38, '#a8b5ae', x, 0.009, z, ry);
    for (let k = 0; k < 6; k++) {
      const off = -0.26 + k * 0.105;
      softB.box(0.05, 0.035, 0.28, '#243e43', x + Math.cos(ry) * off, 0.022, z - Math.sin(ry) * off, ry);
    }
  }
  drainGrate(-4.2, 5.34, 0.06);
  drainGrate(-3.25, 6.9, 0.0);
  drainGrate(-8.4, 2.9, 0.1);

  // low promenade parapet & slim pipe rail along the left foreground edge
  softB.box(0.24, 0.36, 10.0, '#d6d5c8', -10.86, 0.18, 5.88);
  softB.box(0.30, 0.07, 10.06, '#e9e6d8', -10.86, 0.39, 5.88);
  for (let k = 0; k < 5; k++) {
    const z = 1.05 + k * 2.42;
    structB.cyl(0.035, 0.042, 0.48, '#36545b', -10.86, 0.64, z, { seg: 8 });
    structB.sphere(0.05, '#d2aa60', -10.86, 0.9, z, { seg: 7 });
  }
  softB.tube([new Vector3(-10.86, 0.86, 0.95), new Vector3(-10.86, 0.84, 5.8), new Vector3(-10.86, 0.86, 10.85)], 0.028, '#36545b', { segments: 22, radial: 6 });
  // orange life ring on the parapet, a warm accent on the left
  {
    const lx = -10.69, ly = 0.57, lz = 9.72;
    const rot = [0, Math.PI / 2, 0.08];
    softB.torus(0.205, 0.062, '#f1ece0', lx, ly, lz, { rot, radialSeg: 22, tubularSeg: 8 });
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * TAU + 0.4;
      softB.torus(0.205, 0.066, '#e9784d', lx, ly + Math.sin(a) * 0.205, lz + Math.cos(a) * 0.205, { rot: [rot[0] + a, rot[1], rot[2]], radialSeg: 22, tubularSeg: 8, arc: 0.62, tint: 1 });
    }
    softB.torus(0.3, 0.014, '#d7b98a', lx, ly + 0.05, lz, { rot: [Math.PI / 2, 0, 0], radialSeg: 16, tubularSeg: 4 });
    softB.cyl(0.022, 0.022, 0.26, '#e8d7b5', lx - 0.02, ly + 0.34, lz, { seg: 5 });
  }

  // old utility wall / kiosk backing for the vending machine & a little tiled cap
  structB.box(0.34, 2.08, 3.0, '#d4d7c7', -10.82, 1.04, -1.2);
  structB.box(0.42, 0.14, 3.14, '#c1c9bf', -10.8, 2.13, -1.2);
  structB.box(0.38, 0.2, 3.06, '#91a7a2', -10.82, 0.1, -1.2);
  // sloping tiled coping & small gutter
  structB.box(0.62, 0.07, 3.22, '#607f8e', -10.66, 2.26, -1.2, 0, 0, -0.2);
  for (let k = 0; k < 8; k++) softB.cyl(0.035, 0.035, 0.62, '#4d6c7c', -10.66, 2.31, -2.6 + k * 0.4, { seg: 6, rot: [0, 0, Math.PI / 2 + 0.2] });
  structB.cyl(0.04, 0.04, 2.0, '#7f9995', -10.62, 1.05, -2.68, { seg: 7 });
  // rust streak on wall
  softB.box(0.012, 0.9, 0.13, '#a87454', -10.645, 1.35, -2.45, 0, 0, 0.02, { tint: 0.92 });
  softB.box(0.012, 0.55, 0.09, '#b4815e', -10.645, 1.24, -2.2, 0, 0, 0.01, { tint: 0.86 });
  // small weathered enamel plate on the wall
  const wallPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.34), new THREE.MeshBasicMaterial({
    map: makeCanvasTexture(256, 176, (c, W, H) => {
      c.fillStyle = '#e7e1cb'; c.fillRect(0, 0, W, H);
      c.strokeStyle = '#3a5c63'; c.lineWidth = 8; c.strokeRect(6, 6, W - 12, H - 12);
      c.fillStyle = '#2f545c'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '700 44px "Hiragino Mincho ProN", "Yu Mincho", serif'; c.fillText('海 の 安 全', W / 2, 68);
      c.font = '600 24px "Hiragino Sans", sans-serif'; c.fillText('潮見漁港', W / 2, 122);
      c.fillStyle = '#c97752'; c.beginPath(); c.arc(W - 42, 42, 16, 0, TAU); c.fill();
    }), toneMapped: false,
  }));
  wallPlate.position.set(-10.64, 1.36, -2.44); wallPlate.rotation.y = Math.PI / 2; wallPlate.rotation.z = -0.03;
  wallPlate.userData.noOutline = true;
  group.add(wallPlate);

  // weathered pine post / rope bollard near the slips? (small, left foreground)
  // (kept clear for the harbor sign, cases & umbrella props)

  // ============================ 8. compose sub-modules ===========================
  const hill = createHill();
  group.add(hill.group);
  const lighthouse = createLighthouse();
  group.add(lighthouse.group);
  const seabed = createSeabed();
  group.add(seabed.group);

  // flush batches
  const meshStruct = structB.into(group);
  const meshSoft = softB.into(group);
  glowB.into(group);
  hazardB.into(group);

  // warm glows on the stone lantern & house windows are inside hill group; halos here
  // Add a soft point-ish light inside lamp rings? No, keep daytime airy; sprites + bloom suffice.

  // update loop
  function update(t, dt, env = {}) {
    for (const h of halos) {
      const k = 0.36 + 0.07 * Math.sin(t * 1.3 + h.ringCenter[0]) + 0.04 * Math.sin(t * 2.1);
      h.halo.material.opacity = k;
      const s = 1.12 + 0.06 * Math.sin(t * 1.1 + h.ringCenter[2]);
      h.halo.scale.set(s, s, 1);
    }
    weedFront.update(t);
    weedWall.update(t);
    lighthouse.update(t, dt, env);
    seabed.update(t, dt, env);
  }

  return { group, update, hill, lighthouse, seabed, wireAnchors };
}

export default { createWorld };
