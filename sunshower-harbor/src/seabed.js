import * as THREE from 'three';
import {
  PALETTE, LAYOUT, Batch, toonVertexMaterial, makeCanvasTexture, mulberry32, TAU, lerp, clamp, smoothstep,
} from './core.js';
import { makeSeabedTopTexture, makeStrataTexture } from './textures.js';

/* ------------------------------------------------------------------ *
 *  The aquarium-like underwater cutaway: pebble seabed, old tire,
 *  sunken anchor + chain, rock clusters, starfish and swaying kelp.
 *  Everything here sits below y≈-2.6 so it reads through the aqua glass.
 * ------------------------------------------------------------------ */

function seabedQuad(x0, x1, z0, z1, y, mat, uScale, vScale) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array([x0, y, z0, x1, y, z0, x0, y, z1, x1, y, z1]);
  const uv = new Float32Array([0, 0, uScale, 0, 0, vScale, uScale, vScale]);
  const nor = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex([0, 2, 1, 1, 2, 3]);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = false; m.receiveShadow = false;
  return m;
}

function makeTire(rng, opts = {}) {
  const { x, z, y, rot = [-Math.PI / 2 + 0.12, 0.35, 0.08], scale = 1 } = opts;
  const g = new THREE.Group();
  const b = new Batch(toonVertexMaterial(), { castShadow: false, receiveShadow: false, name: 'tire' });
  const rubber = '#314b50', rubberDark = '#263f47', highlight = '#566f6e';
  // main tyre body
  b.torus(0.34, 0.15, rubber, 0, 0, 0, { radialSeg: 28, tubularSeg: 10 });
  // raised shoulder rings on both sidewalls
  b.torus(0.34, 0.045, highlight, 0, 0, 0.125, { radialSeg: 26, tubularSeg: 6, tint: 0.94 });
  b.torus(0.34, 0.04, rubberDark, 0, 0, -0.11, { radialSeg: 26, tubularSeg: 6 });
  b.torus(0.235, 0.035, '#8f9d8e', 0, 0, 0.14, { radialSeg: 22, tubularSeg: 5 });
  // chunky tread blocks
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU;
    b.box(0.105, 0.085, 0.23, i % 2 ? '#3c5659' : '#446063', Math.cos(a) * 0.505, Math.sin(a) * 0.505, 0, 0, 0, a + Math.PI / 2, { tint: 0.95 + rng() * 0.12 });
  }
  // little sea-growth patches
  for (let i = 0; i < 7; i++) {
    const a = rng() * TAU;
    b.sphere(0.075 + rng() * 0.045, rng() < 0.5 ? '#6d9979' : '#8fa77d', Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0.1, { seg: 6, scale: [1.3, 0.8, 0.45] });
  }
  const m = b.into(g);
  g.position.set(x, y, z); g.rotation.set(...rot); g.scale.setScalar(scale);
  return g;
}

function makeAnchor() {
  const g = new THREE.Group();
  const b = new Batch(toonVertexMaterial(), { castShadow: false, receiveShadow: false, name: 'anchor' });
  const rust = '#976049', rustLight = '#c68761', rustDark = '#68443b', patina = '#5e7a72';
  // ring at the top of the shank
  b.torus(0.105, 0.032, rust, 0, 0.5, 0, { radialSeg: 16, tubularSeg: 6 });
  // shank
  b.box(0.075, 0.62, 0.065, rustDark, 0, 0.13, 0);
  b.box(0.048, 0.52, 0.075, rust, -0.012, 0.12, 0.012);
  // stock (crossbar)
  b.cyl(0.04, 0.05, 0.52, rust, 0, 0.34, 0, { seg: 8, rot: [0, 0, Math.PI / 2] });
  b.sphere(0.065, rustLight, 0.27, 0.34, 0, { seg: 8 });
  b.sphere(0.065, rustLight, -0.27, 0.34, 0, { seg: 8 });
  // crown & curved arms
  b.sphere(0.095, rustDark, 0, -0.29, 0, { seg: 9 });
  for (const sx of [-1, 1]) {
    // arm: sweeping half curve up and out
    const pts = [
      new THREE.Vector3(0, -0.32, 0),
      new THREE.Vector3(sx * 0.17, -0.4, 0),
      new THREE.Vector3(sx * 0.33, -0.3, 0),
      new THREE.Vector3(sx * 0.39, -0.1, 0),
    ];
    b.tube(pts, 0.048, rust, { segments: 10, radial: 6 });
    b.tube(pts.map(p => new THREE.Vector3(p.x - 0.012, p.y + 0.02, 0.035)), 0.022, rustLight, { segments: 10, radial: 4 });
    // fluke (arrow-shaped plate)
    b.add(new THREE.ConeGeometry(0.135, 0.27, 4), rust, { pos: [sx * 0.42, 0.005, 0], rot: [0, 0, sx * -0.28], scale: [1, 1, 0.42] });
    b.sphere(0.055, patina, sx * 0.36, -0.25, 0.03, { seg: 6, scale: [1.1, 0.8, 0.5] });
  }
  b.into(g);
  g.position.set(4.86, -2.76, 9.72);
  g.rotation.set(-Math.PI / 2 + 0.12, 0.48, 0.14);
  g.scale.setScalar(0.96);
  return g;
}

/* --------------------------- swaying kelp ribbons ------------------------- */

function makeKelpClump(opts) {
  const { x, z, baseY = -2.86, blades = 6, hMin = 1.2, hMax = 1.8, seed = 1, lean = 0.22, depth = 0.35 } = opts;
  const rng = mulberry32(seed);
  const SEG = 8;
  const bladeData = [];
  const verts = blades * (SEG + 1) * 2;
  const pos = new Float32Array(verts * 3);
  const col = new Float32Array(verts * 3);
  const idx = [];
  const palette = ['#275f55', '#32705a', '#438560', '#5f9c66', '#84b66d', '#b4cf80', '#d6e294'].map(c => new THREE.Color(c));
  function paletteAt(tf) {
    const f = clamp(tf, 0, 1) * (palette.length - 1);
    const i = Math.floor(f), fr = f - i;
    return palette[Math.min(palette.length - 1, i)].clone().lerp(palette[Math.min(palette.length - 1, i + 1)], fr);
  }
  for (let bi = 0; bi < blades; bi++) {
    const a = rng() * TAU;
    const rootR = 0.06 + rng() * 0.24;
    const rx = Math.cos(a) * rootR, rz = Math.sin(a) * rootR * 0.7;
    const ang = rng() * TAU;
    const height = lerp(hMin, hMax, rng());
    const w0 = 0.075 + rng() * 0.06;
    const phase = rng() * TAU;
    const leanX = Math.cos(ang) * lean * (0.4 + rng() * 0.8) + (x - 6) * 0.022;
    const leanZ = Math.sin(ang) * lean * (0.35 + rng() * 0.6) - 0.06;
    bladeData.push({ rx, rz, ang, height, w0, phase, leanX, leanZ, sideX: Math.cos(ang + 1.1), sideZ: Math.sin(ang + 1.1) });
    const baseIndex = bi * (SEG + 1) * 2;
    for (let s = 0; s <= SEG; s++) {
      const tf = s / SEG;
      const c = paletteAt(tf * 0.9 + (bi % 3) * 0.04);
      // slight darker edge vertex for flat cel ribbon depth
      for (let k = 0; k < 2; k++) {
        const ci = baseIndex + s * 2 + k;
        col[ci * 3] = c.r * (k === 1 ? 0.78 : 1);
        col[ci * 3 + 1] = c.g * (k === 1 ? 0.82 : 1);
        col[ci * 3 + 2] = c.b * (k === 1 ? 0.84 : 1);
      }
      if (s < SEG) {
        const a0 = baseIndex + s * 2;
        idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.name = 'kelp-clump';
  function update(t) {
    const p = geo.attributes.position.array;
    for (let bi = 0; bi < blades; bi++) {
      const bd = bladeData[bi];
      const baseIndex = bi * (SEG + 1) * 2;
      for (let s = 0; s <= SEG; s++) {
        const tf = s / SEG;
        const u = Math.pow(tf, 1.15);
        // slow current sway, tips travel further
        const sway = Math.sin(t * 0.9 + bd.phase + tf * 2.4) * 0.16 * Math.pow(tf, 1.5)
                   + Math.sin(t * 0.52 + bd.phase * 2.1 + tf * 1.3) * 0.075 * Math.pow(tf, 1.3);
        const swayZ = Math.cos(t * 0.74 + bd.phase * 1.4 + tf * 1.9) * 0.1 * Math.pow(tf, 1.6);
        const cx = x + bd.rx + bd.leanX * u * bd.height + sway;
        const cz = z + bd.rz + bd.leanZ * u * bd.height + swayZ;
        const cy = baseY + bd.height * tf - 0.05 * Math.pow(tf, 2);
        const hw = bd.w0 * (0.52 + 0.75 * Math.sin(Math.min(1, tf * 1.15) * Math.PI * 0.82)) * 0.5;
        const wx = bd.sideX * hw, wz = bd.sideZ * hw;
        const i0 = (baseIndex + s * 2) * 3, i1 = i0 + 3;
        p[i0] = cx - wx; p[i0 + 1] = cy; p[i0 + 2] = cz - wz;
        p[i1] = cx + wx; p[i1 + 1] = cy - 0.01; p[i1 + 2] = cz + wz;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  }
  update(0);
  return { mesh, update };
}

export function createSeabed() {
  const group = new THREE.Group(); group.name = 'seabed-cutaway';
  const rng = mulberry32(1887);

  // ---------------- pebble sea floor ----------------
  const seabedTex = makeSeabedTopTexture();
  const seabedMat = new THREE.MeshBasicMaterial({ map: seabedTex, color: new THREE.Color('#d9e4d3'), toneMapped: false });
  const floorA = seabedQuad(-2.56, 11.03, -6.74, 11.03, LAYOUT.seabedY, seabedMat, 2.7, 3.5);
  const floorB = seabedQuad(4.86, 11.03, -11.03, -6.68, LAYOUT.seabedY, seabedMat, 1.25, 0.9);
  group.add(floorA, floorB);

  // ---------------- sediment strata visible on the cut faces ----------------
  const strataMat = new THREE.MeshBasicMaterial({ map: makeStrataTexture(3), toneMapped: false });
  const stripH = 0.58;
  const frontStrip = new THREE.Mesh(new THREE.PlaneGeometry(13.54, stripH), strataMat);
  frontStrip.position.set(4.25, LAYOUT.baseBottom + stripH / 2, 11.018);
  frontStrip.userData.noOutline = true;
  const rightStrip = new THREE.Mesh(new THREE.PlaneGeometry(22.02, stripH), strataMat);
  rightStrip.position.set(11.018, LAYOUT.baseBottom + stripH / 2, 0);
  rightStrip.rotation.y = Math.PI / 2;
  rightStrip.userData.noOutline = true;
  const backStrip = new THREE.Mesh(new THREE.PlaneGeometry(6.12, stripH), strataMat);
  backStrip.position.set(7.95, LAYOUT.baseBottom + stripH / 2, -11.018);
  backStrip.rotation.y = Math.PI;
  backStrip.userData.noOutline = true;
  group.add(frontStrip, rightStrip, backStrip);
  // pale sand lip along the top of the cut strata
  const lipMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#cfd5bb'), toneMapped: false });
  const lipF = new THREE.Mesh(new THREE.BoxGeometry(13.54, 0.045, 0.06), lipMat); lipF.position.set(4.25, LAYOUT.seabedY + 0.01, 11.01); lipF.userData.noOutline = true;
  const lipR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 22.02), lipMat); lipR.position.set(11.01, LAYOUT.seabedY + 0.01, 0); lipR.userData.noOutline = true;
  group.add(lipF, lipR);

  // ---------------- underwater rocks, pebbles & starfish (toon batch, no shadows) ----------------
  const b = new Batch(toonVertexMaterial(), { castShadow: false, receiveShadow: false, name: 'seabed-details' });
  const rockCols = ['#7d9994', '#93a79d', '#6f8f8b', '#a9b4a4', '#5e807f'];
  function pebble(x, z, r, col = null, y = LAYOUT.seabedY + 0.02) {
    b.sphere(1, col || rockCols[Math.floor(rng() * rockCols.length)], x, y + r * 0.22, z, { seg: 7, scale: [r * (1 + rng() * 0.5), r * 0.42, r * (0.8 + rng() * 0.4)], rot: [0, rng() * TAU, 0] });
  }
  // clusters around front & right cut-away edges
  for (let i = 0; i < 46; i++) {
    const x = 0.2 + rng() * 10.4;
    pebble(x, 9.3 + rng() * 1.35, 0.06 + rng() * 0.12, null, LAYOUT.seabedY + 0.015);
  }
  for (let i = 0; i < 32; i++) {
    pebble(9.35 + rng() * 1.2, 1.0 + rng() * 9.5, 0.06 + rng() * 0.13, null, LAYOUT.seabedY + 0.015);
  }
  // larger boulders / rock shelf
  const boulders = [
    [3.2, 9.9, 0.46, '#7f9c95'], [3.9, 10.3, 0.28, '#95a99d'], [8.2, 10.45, 0.4, '#6e908c'],
    [10.2, 7.7, 0.42, '#839e96'], [10.28, 2.85, 0.44, '#6f908e'], [4.35, 10.5, 0.32, '#9caa9e'],
    [7.45, 10.35, 0.34, '#779690'], [10.42, 8.35, 0.36, '#8ba49a'], [2.55, 10.22, 0.3, '#95a99b'],
    [9.82, 9.62, 0.52, '#728f8c'], [6.25, 6.2, 0.26, '#6e8f8e'], [10.15, 5.6, 0.34, '#85a096'],
  ];
  for (const [x, z, r, c] of boulders) {
    b.sphere(1, c, x, LAYOUT.seabedY + r * 0.3, z, { seg: 9, scale: [r * 1.25, r * 0.62, r], rot: [0, rng() * TAU, 0.12] });
    b.sphere(1, '#9eb3a4', x - r * 0.2, LAYOUT.seabedY + r * 0.56, z + r * 0.14, { seg: 7, scale: [r * 0.7, r * 0.32, r * 0.62] });
    // a dab of algae
    b.sphere(1, rng() < 0.5 ? '#6a987c' : '#7ca47e', x + r * 0.32, LAYOUT.seabedY + r * 0.5, z - r * 0.1, { seg: 6, scale: [r * 0.42, r * 0.2, r * 0.5] });
  }
  // starfish: five soft arms in warm coral
  function starfish(x, z, r, col, rot) {
    for (let k = 0; k < 5; k++) {
      const a = rot + k / 5 * TAU;
      b.sphere(1, k % 2 ? col : '#f1a477', x + Math.cos(a) * r * 0.58, LAYOUT.seabedY + 0.055, z + Math.sin(a) * r * 0.58, { seg: 7, scale: [r * 0.62, r * 0.18, r * 0.24], rot: [0, -a, 0] });
    }
    b.sphere(1, col, x, LAYOUT.seabedY + 0.065, z, { seg: 7, scale: [r * 0.34, r * 0.2, r * 0.34] });
    for (let k = 0; k < 5; k++) { const a = rot + k / 5 * TAU + 0.3; b.sphere(0.025, '#ffe6c4', x + Math.cos(a) * r * 0.7, LAYOUT.seabedY + 0.11, z + Math.sin(a) * r * 0.7, { seg: 5 }); }
  }
  starfish(4.05, 10.28, 0.24, '#ec8c63', 0.4);
  starfish(8.28, 10.55, 0.2, '#f0a16f', 1.7);
  starfish(10.42, 5.92, 0.23, '#e98767', 2.5);
  starfish(9.92, 9.62, 0.18, '#f2b077', 0.9);
  // tiny scallop shells
  for (const [x, z, c] of [[5.3, 10.58, '#e7d5bd'], [7.55, 10.62, '#efc7b7'], [9.55, 8.85, '#e6d8c5'], [10.4, 4.1, '#e9d2c1'], [3.25, 10.42, '#f1d5c5']]) {
    b.sphere(1, c, x, LAYOUT.seabedY + 0.05, z, { seg: 7, scale: [0.085, 0.03, 0.075], rot: [0, rng() * 3, 0] });
    b.sphere(1, '#fff2df', x - 0.015, LAYOUT.seabedY + 0.065, z + 0.01, { seg: 6, scale: [0.045, 0.02, 0.04] });
  }
  // dark sea urchins & a little empty crab shell
  for (const [x, z] of [[6.25, 10.5], [8.55, 8.85]]) {
    b.sphere(0.07, '#4d5e6b', x, LAYOUT.seabedY + 0.07, z, { seg: 8, scale: [1, 0.7, 1] });
    for (let k = 0; k < 9; k++) {
      const a = k / 9 * TAU;
      b.cyl(0.007, 0.017, 0.16, '#425364', x + Math.cos(a) * 0.075, LAYOUT.seabedY + 0.12, z + Math.sin(a) * 0.075, { seg: 4, rot: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9] });
    }
  }
  const bm = b.into(group);

  // ---------------- old tires & anchor chain ----------------
  const tire1 = makeTire(rng, { x: 6.92, z: 9.96, y: -2.58, rot: [-Math.PI / 2 + 0.16, 0.38, 0.1], scale: 1.0 });
  const tire2 = makeTire(rng, { x: 10.26, z: 4.86, y: -2.58, rot: [0.26, Math.PI / 2 - 0.18, 0.2], scale: 0.9 });
  group.add(tire1, tire2);
  // sand drifts half-burying the tyres
  const drifts = new Batch(toonVertexMaterial(), { castShadow: false, receiveShadow: false, name: 'sand-drifts' });
  drifts.sphere(1, '#b1b9a4', 6.9, -2.93, 9.92, { seg: 10, scale: [0.65, 0.18, 0.56] });
  drifts.sphere(1, '#aab4a0', 10.24, -2.97, 4.88, { seg: 9, scale: [0.34, 0.18, 0.55] });
  drifts.into(group);

  const anchorGroup = makeAnchor();
  group.add(anchorGroup);

  // anchor chain, snaking from the ring across the sand toward the tyre
  const chainBatch = new Batch(toonVertexMaterial(), { castShadow: false, receiveShadow: false, name: 'anchor-chain' });
  const chainPts = [
    [5.42, 9.42], [5.55, 9.58], [5.72, 9.78], [5.95, 9.93], [6.2, 10.02], [6.45, 10.1], [6.68, 10.25], [6.86, 10.42],
  ];
  const chainCurve = new THREE.CatmullRomCurve3(chainPts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const cSamples = chainCurve.getPoints(22);
  for (let i = 0; i < cSamples.length - 1; i++) {
    const a = cSamples[i], c = cSamples[i + 1];
    const yaw = Math.atan2(c.x - a.x, c.z - a.z);
    const isFlat = i % 2 === 0;
    const y = -2.825 + (i % 3 === 0 ? 0.025 : 0.0);
    chainBatch.torus(0.067, 0.024, i % 3 === 0 ? '#98745b' : '#7a6457', a.x, y, a.z, {
      rot: isFlat ? [Math.PI / 2 + 0.15, yaw + Math.PI / 2, 0.1] : [0.32, yaw + Math.PI / 2, 0.16],
      radialSeg: 12, tubularSeg: 5, scale: isFlat ? [1.55, 1.0, 1.0] : [1.5, 1.0, 1.0],
    });
  }
  // a second short chain end disappearing under the tyre
  for (let i = 0; i < 5; i++) {
    const x = 5.1 + i * 0.11, z = 9.95 - i * 0.07;
    chainBatch.torus(0.06, 0.023, '#8a6c58', x, -2.84, z, { rot: [i % 2 ? 0.4 : Math.PI / 2 + 0.1, 0.55, 0.1], radialSeg: 10, tubularSeg: 5, scale: [1.45, 1, 1] });
  }
  chainBatch.into(group);

  // ---------------- kelp forest (dynamic ribbons) ----------------
  const kelpDefs = [
    { x: 2.82, z: 9.12, blades: 6, hMin: 1.2, hMax: 1.75, seed: 11, lean: 0.24 },
    { x: 8.66, z: 9.76, blades: 7, hMin: 1.35, hMax: 1.95, seed: 22, lean: 0.2 },
    { x: 9.98, z: 6.78, blades: 6, hMin: 1.2, hMax: 1.75, seed: 33, lean: 0.22 },
    { x: 10.2, z: 3.62, blades: 5, hMin: 1.05, hMax: 1.55, seed: 44, lean: 0.2 },
    { x: 6.0, z: 10.55, blades: 5, hMin: 0.6, hMax: 0.95, seed: 55, lean: 0.14 },
    { x: 3.38, z: 10.46, blades: 4, hMin: 0.55, hMax: 0.9, seed: 66, lean: 0.14 },
    { x: 10.42, z: 8.05, blades: 4, hMin: 0.85, hMax: 1.25, seed: 77, lean: 0.16 },
  ];
  const kelps = [];
  for (const kd of kelpDefs) {
    const k = makeKelpClump(kd);
    group.add(k.mesh);
    kelps.push(k);
  }

  // little pale bubbles / drifting motes under the glass, for depth sparkle (static-ish)
  const bubbleMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8fff8'), transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false });
  const bubbles = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.025 + rng() * 0.025, 7, 5), bubbleMat);
    m.position.set(3.0 + rng() * 7.0, -2.45 + rng() * 1.3, 9.7 + rng() * 0.65);
    m.userData.noOutline = true;
    m.layers.set(2);
    group.add(m);
    bubbles.push({ m, y0: m.position.y, ph: rng() * TAU, sp: 0.15 + rng() * 0.15, x0: m.position.x });
  }

  function update(t, dt, env) {
    for (const k of kelps) k.update(t);
    for (const bub of bubbles) {
      bub.m.position.y = bub.y0 + 0.16 * Math.sin(t * bub.sp * 2.3 + bub.ph);
      bub.m.position.x = bub.x0 + 0.07 * Math.sin(t * bub.sp + bub.ph);
    }
  }

  return { group, update, tire1, tire2 };
}

export default { createSeabed };
