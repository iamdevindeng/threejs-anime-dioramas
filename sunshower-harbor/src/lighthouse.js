import * as THREE from 'three';
import {
  PALETTE, LAYOUT, Batch, GRADIENT_SOFT, toonVertexMaterial, basicVertexMaterial,
  makeCanvasTexture, mulberry32, TAU, lerp, clamp, noOutline,
} from './core.js';
import { makeSoftHaloTexture } from './textures.js';

/* ------------------------------------------------------------------ *
 *  Short breakwater, red-and-white lighthouse, far misty breakwater
 *  and the concrete tetrapods piled at the water corners.
 * ------------------------------------------------------------------ */

const { Vector3 } = THREE;

function addTetrapod(batch, x, y, z, s, yaw, rng, tint = 1) {
  const dirs = [
    [1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1],
  ].map(d => new Vector3(...d).normalize());
  const ca = Math.cos(yaw), sa = Math.sin(yaw);
  const colVariants = ['#dbddd2', '#ced5cb', '#e4e4d7', '#c4cfc7'];
  const pts = dirs.map(d => {
    const rx = d.x * ca - d.z * sa, rz = d.x * sa + d.z * ca;
    return new Vector3(rx, d.y, rz);
  });
  // central knob
  batch.sphere(0.215 * s, colVariants[Math.floor(rng() * colVariants.length)], x, y, z, { seg: 10, tint });
  pts.forEach((d, i) => {
    const a = new Vector3(x + d.x * 0.06 * s, y + d.y * 0.06 * s, z + d.z * 0.06 * s);
    const b = new Vector3(x + d.x * 0.58 * s, y + d.y * 0.58 * s, z + d.z * 0.58 * s);
    // shade lower legs slightly cooler, upper legs lighter
    const base = i === 0 ? '#e3e3d5' : (d.y < 0 ? '#b8c8c2' : '#d3d8cd');
    batch.cylBetween(a.toArray(), b.toArray(), 0.235 * s, 0.115 * s, base, { seg: 9, tint });
    // flattened, chipped foot
    batch.sphere(0.115 * s, base, b.x, b.y, b.z, { seg: 7, scale: [1.15, 0.62, 1.15], tint });
    // little water-worn highlight cap
    const hx = x + d.x * 0.32 * s, hy = y + d.y * 0.32 * s, hz = z + d.z * 0.32 * s;
    if (d.y > 0.1) batch.sphere(0.09 * s, '#f3f1e2', hx, hy + 0.08 * s, hz + 0.02, { seg: 7, scale: [1.1, 0.42, 1.15], tint });
  });
}

function buildTetrapods(batch, group, rng) {
  const add = (x, y, z, s, yaw, tint) => addTetrapod(batch, x, y, z, s, yaw, rng, tint);
  // ---------- front-right corner pile (visible above water & through the cutaway) ----------
  add(9.58, -2.22, 9.52, 1.06, 0.3); add(8.86, -2.28, 9.9, 0.98, 1.2); add(10.04, -2.24, 8.7, 1.0, 2.1); add(9.12, -2.34, 8.62, 0.92, 0.8);
  add(9.32, -1.2, 9.72, 1.0, 0.9); add(9.98, -1.16, 9.04, 0.96, 2.4); add(8.96, -1.26, 8.96, 0.9, 0.2);
  add(9.6, -0.28, 9.46, 1.02, 0.55); add(10.02, -0.26, 8.72, 0.94, 1.8); add(9.02, -0.42, 9.14, 0.86, 2.7);
  add(9.78, -0.4, 9.86, 0.82, 1.1);
  // dark boulder shelf under the pile, seen faintly through the water glass
  batch.sphere(1, '#7d9c96', 9.5, -2.66, 9.35, { seg: 10, scale: [1.15, 0.45, 1.1] });
  batch.sphere(1, '#648d8a', 8.9, -2.55, 9.96, { seg: 9, scale: [0.7, 0.34, 0.7] });
  batch.sphere(1, '#8aa59b', 10.05, -2.6, 8.6, { seg: 9, scale: [0.72, 0.32, 0.74] });
  // ---------- far back-right corner pile ----------
  add(9.62, -1.05, -10.08, 0.92, 0.4); add(9.0, -1.25, -9.74, 0.86, 1.5);
  add(9.55, -0.24, -10.02, 0.98, 0.8); add(10.02, -0.36, -9.42, 0.86, 2.3); add(9.02, -0.4, -9.62, 0.82, 0.1);
  batch.sphere(1, '#7b9b97', 9.5, -2.6, -9.85, { seg: 10, scale: [1.1, 0.45, 0.9] });
  // ---------- breakwater seaside armour ----------
  add(5.62, -0.36, -9.42, 0.84, 0.6); add(5.96, -0.56, -9.12, 0.8, 1.9);
  add(6.82, -0.34, -8.66, 0.88, 0.2); add(7.02, -1.25, -8.7, 0.86, 1.3);
  add(7.72, -0.32, -7.82, 0.86, 2.4); add(7.84, -0.42, -7.14, 0.92, 0.9); add(8.02, -0.5, -6.3, 0.82, 1.7);
  add(7.2, -0.5, -5.34, 0.82, 2.9); add(8.16, -0.68, -5.72, 0.8, 0.3);
  // a low rock reef along the outer side of the breakwater
  for (const [x, z, r] of [[5.42, -9.42, 0.42], [6.3, -8.95, 0.38], [7.2, -8.45, 0.4], [7.82, -7.6, 0.42], [7.9, -6.8, 0.4], [7.9, -6.05, 0.36]]) {
    batch.sphere(1, '#839f98', x, -0.68, z, { seg: 8, scale: [r, r * 0.5, r * 0.9] });
    batch.sphere(1, '#6b8b88', x + 0.2, -0.86, z + 0.16, { seg: 8, scale: [r * 0.72, r * 0.42, r * 0.72] });
  }
  // ---------- far breakwater tiny tetrapods ----------
  add(8.7, -0.22, -10.28, 0.7, 0.5); add(9.84, -0.2, -9.44, 0.72, 1.7); add(10.28, -0.22, -8.4, 0.68, 2.6);
}

/* ------------------------------ breakwater bodies ------------------------- */

function ribbonBoxes(batch, pts, opts) {
  const { width = 1.0, topY = 0.32, baseY = -2.92, sideColor = '#b7c2b9', topColor = '#deddd0', wetColor = '#6d908c', seamColor = '#738a86', seg = 24, yOff = 0 } = opts;
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.4);
  const samples = curve.getPoints(seg);
  const rng = mulberry32(1234 + seg);
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i], b = samples[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz) + 0.14;
    const yaw = Math.atan2(dx, dz);
    const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
    const H = topY - baseY;
    batch.box(width * 0.95, H, len, sideColor, cx, (topY + baseY) / 2 + yOff, cz, yaw);
    // wet, algae-dark lower band that laps above the waterline
    batch.box(width * 1.03, 1.28, len, wetColor, cx, -0.68 + topY * 0.25 + yOff, cz, yaw, 0, 0, { tint: 0.94 + rng() * 0.1 });
    // pale salt & barnacle band
    batch.box(width * 1.045, 0.07, len, '#c8d4c9', cx, topY - 0.65 + yOff, cz, yaw);
    // top deck slab
    batch.box(width * 1.04, 0.075, len, topColor, cx, topY + 0.03 + yOff, cz, yaw, 0, 0, { tint: 0.95 + rng() * 0.09 });
    // paving joints / cracks
    if (i % 2 === 0) batch.box(width * 1.0, 0.012, 0.035, seamColor, cx, topY + 0.073 + yOff, cz, yaw);
    // chipped darker kerb on the outer side
    const side = i % 2 ? 1 : -1;
    batch.box(0.12, 0.08, len * 0.82, '#b3c0b6', cx + Math.cos(yaw) * (width * 0.49) * side, topY + 0.075 + yOff, cz - Math.sin(yaw) * (width * 0.49) * side, yaw);
    // moss dabs near the waterline
    if (rng() < 0.6) batch.sphere(0.14 + rng() * 0.1, rng() < 0.5 ? '#6f9476' : '#83a17a', cx + (rng() - 0.5) * 0.5, topY - 0.58 + yOff, cz + (rng() - 0.5) * 0.35, { seg: 6, scale: [1.4, 0.45, 1.0] });
  }
  return samples;
}

function buildLighthouse(group, rng) {
  const baseY = 0.34;
  const toon = toonVertexMaterial();
  const b = new Batch(toon, { castShadow: true, receiveShadow: true, name: 'lighthouse-body' });
  const glow = new Batch(basicVertexMaterial(), { castShadow: false, receiveShadow: false, name: 'lighthouse-glow' });
  const white = '#f6f0df', red = '#df5d4c', redDeep = '#c94d40', trim = '#2e525b', brass = '#d6ab5c', stone = '#c9ccbe';

  // stepped stone plinth
  b.cyl(0.66, 0.74, 0.16, '#b9c1b5', 0, baseY + 0.08, 0, { seg: 18 });
  b.cyl(0.58, 0.63, 0.16, stone, 0, baseY + 0.24, 0, { seg: 18 });
  b.cyl(0.52, 0.56, 0.14, '#d6d5c6', 0, baseY + 0.38, 0, { seg: 18 });
  const y0 = baseY + 0.44;

  // horizontal bands of the slightly tapered tower
  const bands = [
    [0.0, 0.74, 0.44, 0.40, white],       // white
    [0.74, 1.12, 0.405, 0.375, red],      // red
    [1.12, 1.72, 0.375, 0.33, white],     // white
    [1.72, 2.06, 0.33, 0.30, red],        // red
    [2.06, 2.28, 0.305, 0.295, white],    // collar
    [2.28, 2.50, 0.30, 0.30, white],      // lantern base
  ];
  for (const [a, c, rA, rC, colr] of bands) {
    b.cyl(rC, rA, c - a, colr, 0, y0 + (a + c) / 2, 0, { seg: 20 });
  }
  // seams & rust-patina collars
  for (const [yy, rr] of [[y0 + 0.74, 0.407], [y0 + 1.12, 0.377], [y0 + 1.72, 0.332], [y0 + 2.06, 0.306], [y0 + 2.28, 0.30]]) {
    b.torus(rr, 0.018, '#c8b8a0', 0, yy, 0, { rot: [Math.PI / 2, 0, 0], radialSeg: 22, tubularSeg: 5 });
  }
  // little weathering dabs on the tower (pale coral rain streaks)
  for (let i = 0; i < 6; i++) {
    const a = rng() * TAU, y = y0 + 0.28 + rng() * 0.55;
    const rr = 0.445 - (y - y0) * 0.04;
    b.box(0.045, 0.18 + rng() * 0.18, 0.018, '#d8b7a6', Math.sin(a) * rr, y, Math.cos(a) * rr, a);
  }

  // door facing the viewer (+X,+Z)
  const doorAng = 0.62;
  const dx = Math.sin(doorAng) * 0.45, dz = Math.cos(doorAng) * 0.45;
  const doorGroup = new THREE.Group();
  const db = new Batch(toon, { castShadow: false, receiveShadow: false });
  db.rbox(0.28, 0.52, 0.1, 0.07, '#31535b', 0, 0, 0, 0, 0, 0);
  db.box(0.2, 0.42, 0.11, '#3d646c', 0, 0.02, 0.01);
  db.box(0.2, 0.25, 0.02, '#8fb6b4', 0, 0.1, 0.075);
  db.box(0.04, 0.04, 0.03, '#e5c477', 0.07, -0.06, 0.085);
  db.box(0.36, 0.06, 0.16, '#cbd0c1', 0, -0.3, 0.02);
  const dm = db.into(doorGroup);
  doorGroup.position.set(dx, y0 + 0.38, dz);
  doorGroup.rotation.y = doorAng;
  // note: add to our group via a temporary holder
  const doorHolder = new THREE.Group();
  doorHolder.add(doorGroup);

  // small windows
  for (const [yy, ang, ww, hh] of [[y0 + 0.82, 0.55, 0.16, 0.24], [y0 + 1.38, 0.95, 0.13, 0.19], [y0 + 1.88, 0.2, 0.11, 0.16]]) {
    const rr = 0.405 - (yy - y0) * 0.052;
    const wb = new Batch(toon, { castShadow: false, receiveShadow: false });
    const wg = new Batch(basicVertexMaterial(), { castShadow: false, receiveShadow: false });
    wb.rbox(ww + 0.07, hh + 0.07, 0.08, 0.045, trim, 0, 0, 0);
    wg.rbox(ww, hh, 0.085, 0.03, yy < y0 + 1.05 ? '#ffe9b0' : '#a9d4d3', 0, 0, 0.006);
    wb.box(0.022, hh, 0.03, trim, 0, 0, 0.06); wb.box(ww, 0.022, 0.03, trim, 0, 0, 0.06);
    const holder = new THREE.Group();
    wb.into(holder); wg.into(holder);
    holder.position.set(Math.sin(ang) * rr, yy, Math.cos(ang) * rr);
    holder.rotation.y = ang;
    group.add(holder);
  }

  // gallery deck, railing & lantern room
  const gy = y0 + 2.50;
  b.cyl(0.43, 0.38, 0.09, trim, 0, gy + 0.045, 0, { seg: 20 });
  b.cyl(0.45, 0.45, 0.035, '#d9c28e', 0, gy + 0.1, 0, { seg: 20 });
  // railing posts & rings
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * TAU;
    b.cyl(0.022, 0.026, 0.38, trim, Math.cos(a) * 0.4, gy + 0.29, Math.sin(a) * 0.4, { seg: 6 });
    b.sphere(0.035, brass, Math.cos(a) * 0.4, gy + 0.49, Math.sin(a) * 0.4, { seg: 6 });
  }
  b.torus(0.4, 0.022, trim, 0, gy + 0.46, 0, { rot: [Math.PI / 2, 0, 0], radialSeg: 24, tubularSeg: 6 });
  b.torus(0.4, 0.016, '#d6c18c', 0, gy + 0.27, 0, { rot: [Math.PI / 2, 0, 0], radialSeg: 24, tubularSeg: 5 });
  // lantern base ring and 8 slim mullions
  b.cyl(0.275, 0.27, 0.07, trim, 0, gy + 0.16, 0, { seg: 16 });
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU + 0.2;
    b.box(0.035, 0.38, 0.035, trim, Math.cos(a) * 0.225, gy + 0.36, Math.sin(a) * 0.225, -a);
  }
  b.torus(0.235, 0.028, trim, 0, gy + 0.2, 0, { rot: [Math.PI / 2, 0, 0], radialSeg: 18, tubularSeg: 6 });
  b.torus(0.235, 0.024, trim, 0, gy + 0.54, 0, { rot: [Math.PI / 2, 0, 0], radialSeg: 18, tubularSeg: 6 });
  // little dark balcony rail above lantern
  b.cyl(0.26, 0.24, 0.06, trim, 0, gy + 0.58, 0, { seg: 16 });
  // coral-red cap roof
  b.cyl(0.07, 0.34, 0.34, red, 0, gy + 0.78, 0, { seg: 18 });
  b.cyl(0.03, 0.08, 0.14, redDeep, 0, gy + 1.0, 0, { seg: 12 });
  b.sphere(0.07, brass, 0, gy + 1.1, 0, { seg: 10 });
  b.cyl(0.013, 0.02, 0.26, brass, 0, gy + 1.24, 0, { seg: 6 });
  b.sphere(0.04, '#f2d68c', 0, gy + 1.38, 0, { seg: 8 });

  // name plaque above the door
  const plateMat = new THREE.MeshBasicMaterial({
    map: (() => makeCanvasTexture(256, 64, (ctx, W, H) => {
      ctx.fillStyle = '#efe9d6'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#3e5c60'; ctx.lineWidth = 5; ctx.strokeRect(5, 5, W - 10, H - 10);
      ctx.fillStyle = '#2f5058'; ctx.font = '700 34px "Hiragino Mincho ProN", "Yu Mincho", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('潮 見 灯 台', W / 2, H / 2 + 2);
    }))(),
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.11), plateMat);
  plate.position.set(Math.sin(doorAng) * 0.475, y0 + 0.70, Math.cos(doorAng) * 0.475);
  plate.rotation.y = doorAng;
  group.add(plate);

  // lantern glass glow core (material changes on rare event)
  const lanternMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe4a3'), toneMapped: false });
  const lanternGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.34, 16, 1, true), lanternMat);
  lanternGlow.position.set(0, gy + 0.37, 0);
  lanternGlow.userData.noOutline = true;
  group.add(lanternGlow);
  // faint pale glass skin over lantern
  const skinMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#c9ece8'), transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const skin = new THREE.Mesh(new THREE.CylinderGeometry(0.232, 0.232, 0.37, 16, 1, true), skinMat);
  skin.position.set(0, gy + 0.37, 0); skin.userData.noOutline = true;
  group.add(skin);

  // soft halo sprite for the event (and a faint daytime glint)
  const haloMat = new THREE.SpriteMaterial({ map: makeSoftHaloTexture('rgba(255,241,194,0.95)', 'rgba(255,221,150,0)'), color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, gy + 0.37, 0);
  halo.scale.set(1.35, 1.35, 1);
  halo.layers.set(2);
  halo.userData.noOutline = true;
  group.add(halo);

  const bodyMesh = b.into(group);
  glow.into(group);
  group.add(doorHolder);

  return {
    lanternMat, haloMat, halo,
    lanternLocal: new THREE.Vector3(0, gy + 0.37, 0),
    update(t, env) {
      const ev = env && env.event ? env.event.lighthouse : 0;
      const pulse = 0.82 + 0.18 * Math.sin(t * 2.4);
      const base = new THREE.Color('#ffe4a3');
      const hot = new THREE.Color('#fff8dc');
      lanternMat.color.copy(base).lerp(hot, clamp(ev * 1.1, 0, 1)).multiplyScalar(0.94 + ev * 0.9 * pulse);
      haloMat.opacity = 0.16 + 0.12 * Math.sin(t * 1.1) * 0.3 + ev * 0.78;
      const s = 1.2 + ev * 1.15 + 0.04 * Math.sin(t * 1.7);
      halo.scale.set(s, s, 1);
    },
  };
}

export function createLighthouse() {
  const group = new THREE.Group(); group.name = 'breakwaters-lighthouse';
  const rng = mulberry32(603);
  const toon = toonVertexMaterial();
  const b = new Batch(toon, { castShadow: true, receiveShadow: true, name: 'breakwater-tetrapods' });

  // short hooked breakwater connecting to the back wharf
  const shortPts = LAYOUT.shortBreakwater;
  ribbonBoxes(b, shortPts, { width: 1.0, topY: 0.32, baseY: -2.94, sideColor: '#b8c2b8', topColor: '#e2e0d2', wetColor: '#6e908b', seamColor: '#7b948f', seg: 24 });
  // round lighthouse head
  const lh = LAYOUT.lighthouse;
  b.cyl(0.82, 0.9, 3.26, '#b7c3b9', lh.x, (0.34 - 2.94) / 2, lh.z, { seg: 24 });
  b.cyl(0.86, 0.9, 1.25, '#6c908c', lh.x, -0.66, lh.z, { seg: 24 });
  b.cyl(0.84, 0.86, 0.09, '#e4e1d3', lh.x, 0.375, lh.z, { seg: 24 });
  b.torus(0.85, 0.035, '#8fa7a2', lh.x, 0.37, lh.z, { rot: [Math.PI / 2, 0, 0], radialSeg: 26, tubularSeg: 5 });
  // connection steps to wharf
  b.box(1.0, 0.32, 0.32, '#d4d5c6', 4.78, 0.15, -9.3, 0.1);
  b.box(1.0, 0.16, 0.28, '#e3e1d2', 4.62, 0.08, -9.24, 0.1);
  // low rusty chain posts along seaside
  const railPts = [];
  for (let i = 0; i <= 4; i++) {
    const a = i / 4;
    const x = 5.4 + a * 1.55, z = -9.15 + a * 0.55;
    b.cyl(0.035, 0.045, 0.46, '#476269', x, 0.32 + 0.23, z, { seg: 7 });
    b.sphere(0.055, '#c8a561', x, 0.32 + 0.48, z, { seg: 7 });
    railPts.push([x, 0.32 + 0.42, z]);
  }
  for (let i = 0; i < railPts.length - 1; i++) {
    const a = railPts[i], c = railPts[i + 1];
    const mid = [(a[0] + c[0]) / 2, a[1] - 0.12, (a[2] + c[2]) / 2];
    b.tube([new Vector3(...a), new Vector3(...mid), new Vector3(...c)], 0.016, '#516b70', { segments: 8, radial: 4 });
  }
  // two slim mooring posts on the head
  for (const [px, pz] of [[6.72, -6.25], [7.74, -5.58]]) {
    b.cyl(0.06, 0.085, 0.34, '#3c585f', px, 0.32 + 0.17, pz, { seg: 8 });
    b.sphere(0.085, '#426067', px, 0.32 + 0.35, pz, { seg: 8, scale: [1, 0.65, 1] });
    b.torus(0.085, 0.024, '#e4a45e', px, 0.32 + 0.22, pz, { rot: [Math.PI / 2, 0, 0], radialSeg: 10, tubularSeg: 5 });
  }

  // ---- far breakwater: low, longer, hazy silhouette with a tiny beacon ----
  const farPts = LAYOUT.farBreakwater;
  ribbonBoxes(b, farPts, { width: 0.62, topY: 0.18, baseY: -2.94, sideColor: '#9eb5b4', topColor: '#c2d1c9', wetColor: '#739795', seamColor: '#89a3a0', seg: 18 });
  const farEnd = farPts[farPts.length - 1];
  b.cyl(0.11, 0.15, 0.42, '#aebfba', farEnd[0], 0.36, farEnd[1], { seg: 8 });
  b.cyl(0.05, 0.07, 1.05, '#7e9c9c', farEnd[0], 0.18 + 0.65, farEnd[1], { seg: 8 });
  b.box(0.24, 0.1, 0.24, '#5c7d82', farEnd[0], 1.28, farEnd[1]);
  const farGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe6a6'), toneMapped: false });
  const farLamp = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), farGlowMat);
  farLamp.position.set(farEnd[0], 1.4, farEnd[1]);
  farLamp.userData.noOutline = true;
  group.add(farLamp);
  // low little far-wharf hut silhouette / navigation marker
  b.cyl(0.035, 0.045, 0.65, '#e05f4d', 8.95, 0.18 + 0.32, -10.22, { seg: 6 });
  b.cyl(0.035, 0.045, 0.65, '#f4efdf', 8.5, 0.18 + 0.32, -10.42, { seg: 6 });
  b.torus(0.08, 0.022, '#e6a270', 8.72, 0.68, -10.3, { rot: [Math.PI / 2, 0, 0], radialSeg: 10, tubularSeg: 5 });

  // tetrapods
  buildTetrapods(b, group, rng);

  const bm = b.into(group);

  // lighthouse proper, in local coords
  const lhGroup = new THREE.Group(); lhGroup.name = 'lighthouse';
  lhGroup.position.set(lh.x, 0, lh.z);
  group.add(lhGroup);
  const lighthouse = buildLighthouse(lhGroup, mulberry32(808));

  function update(t, dt, env) {
    lighthouse.update(t, env);
    farGlowMat.color.set('#ffe6a6').multiplyScalar(0.86 + 0.14 * Math.sin(t * 1.3));
  }

  return { group, update };
}

export default { createLighthouse };
