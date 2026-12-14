/* =====================================================================
 *  潮見港 · src/buildings.js  (architect)
 *  Fishery cooperative warehouse (+X hero face with half-raised shutter)
 *  + glass harbor waiting room.  Factory: createBuildings(ctx)
 * ===================================================================== */
import * as THREE from 'three';
import {
  PALETTE, LAYOUT, FONTS, Batch, toonVertexMaterial, basicVertexMaterial,
  glassVertexMaterial, makeCanvasTexture, signPlane, roundRect, spacedText,
  rngFor, TAU, clamp, lerp, smoothstep, speckle, watercolorBlotches,
} from './core.js';

const PI = Math.PI;
const SIN = Math.sin, COS = Math.cos;

/* =====================================================================
 *  small geometry / batching helpers
 * ===================================================================== */

/** Corrugated sheet in local XY facing +Z: w wide (centred), y 0..h, ribs along X. */
function corrugatedGeo(w, h, pitch = 0.1, amp = 0.022) {
  const n = Math.max(6, Math.round(w / (pitch / 6)));
  const pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + (i / n) * w;
    const z = amp * COS((x / pitch) * TAU);
    pos.push(x, 0, z, x, h, z);
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Corrugated panel on a +X wall (plane x, z0..z1, y0..y1). Ribs protrude ±amp in X. */
function corrX(batch, x, z0, z1, y0, y1, color, o = {}) {
  const g = corrugatedGeo(Math.abs(z1 - z0), y1 - y0, o.pitch || 0.1, o.amp === undefined ? 0.024 : o.amp);
  batch.add(g, color, { pos: [x, y0, (z0 + z1) / 2], rot: [0, PI / 2, 0], tint: o.tint === undefined ? 1 : o.tint });
}
/** Corrugated panel on a +Z wall (plane z, x0..x1, y0..y1). */
function corrZ(batch, z, x0, x1, y0, y1, color, o = {}) {
  const g = corrugatedGeo(Math.abs(x1 - x0), y1 - y0, o.pitch || 0.1, o.amp === undefined ? 0.024 : o.amp);
  batch.add(g, color, { pos: [(x0 + x1) / 2, y0, z], tint: o.tint === undefined ? 1 : o.tint });
}

/** Triangular gable prism on a +X wall. pts = [[z,y]...] in world, extruded thickness inward (-X). */
function gableX(batch, x, pts, thickness, color) {
  const shape = new THREE.Shape();
  pts.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)));
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, steps: 1, curveSegments: 1 });
  batch.add(geo, color, { pos: [x, 0, 0], rot: [0, -PI / 2, 0] });
}

/** Wavy radial glow sprite texture. */
function makeGlowTexture() {
  return makeCanvasTexture(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,240,200,0.95)');
    g.addColorStop(0.25, 'rgba(255,218,146,0.58)');
    g.addColorStop(0.58, 'rgba(255,196,112,0.18)');
    g.addColorStop(1, 'rgba(255,180,100,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }, { wrap: false });
}

function addGlowSprite(parent, tex, x, y, z, scale = 0.6, color = '#ffd796', opacity = 0.55) {
  const mat = new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const s = new THREE.Sprite(mat);
  s.position.set(x, y, z); s.scale.set(scale, scale, 1);
  s.userData.noOutline = true;
  parent.add(s);
  return s;
}

/** Textured plane helper (signs, posters, stickers). Facing +Z when ry=0, +X when ry=PI/2. */
function addTexPlane(group, tex, w, h, x, y, z, ry = 0, opts = {}) {
  const mesh = signPlane(tex, w, h, {
    pos: [x, y, z],
    rot: [opts.rx || 0, ry, opts.rz || 0],
    transparent: !!opts.alpha,
    depthWrite: !opts.alpha,
    renderOrder: opts.renderOrder,
    matOpts: { toneMapped: opts.toneMapped === undefined ? false : opts.toneMapped },
  });
  mesh.userData.noOutline = true;
  group.add(mesh);
  return mesh;
}

/* ------------------------------ decal atlas ------------------------------ */

function drawDecalAtlas(c, w, h) {
  c.clearRect(0, 0, w, h);
  // tile 0 (top-left): rust streaks dripping down
  {
    const r = rngFor(901);
    c.save(); c.beginPath(); c.rect(0, 0, 256, 256); c.clip();
    for (let i = 0; i < 16; i++) {
      const x = 10 + r() * 236, len = 70 + r() * 180, ww = 2 + r() * 9;
      const g = c.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, `rgba(176,94,52,${0.45 + r() * 0.35})`);
      g.addColorStop(0.55, 'rgba(176,94,52,0.26)');
      g.addColorStop(1, 'rgba(176,94,52,0)');
      c.fillStyle = g; c.fillRect(x, 0, ww, len);
    }
    for (let i = 0; i < 80; i++) { c.fillStyle = `rgba(150,80,45,${0.12 + r() * 0.42})`; c.beginPath(); c.arc(r() * 256, r() * 220, 1 + r() * 3.4, 0, TAU); c.fill(); }
    c.restore();
  }
  // tile 1 (top-right): damp grey-blue water stains
  {
    const r = rngFor(902);
    c.save(); c.beginPath(); c.rect(256, 0, 256, 256); c.clip(); c.translate(256, 0);
    for (let i = 0; i < 7; i++) {
      const x = 30 + r() * 196, y = 26 + r() * 110, rad = 42 + r() * 70;
      const g = c.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, 'rgba(86,116,122,0.42)'); g.addColorStop(0.65, 'rgba(94,124,130,0.2)'); g.addColorStop(1, 'rgba(100,130,135,0)');
      c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 11; i++) {
      const x = 24 + r() * 208, len = 70 + r() * 160;
      const g = c.createLinearGradient(0, 36, 0, 36 + len);
      g.addColorStop(0, 'rgba(84,112,118,0.34)'); g.addColorStop(1, 'rgba(84,112,118,0)');
      c.fillStyle = g; c.fillRect(x, 36, 3 + r() * 7, len);
    }
    c.restore();
  }
  // tile 2 (bottom-left): green algae / moss fringe
  {
    const r = rngFor(903);
    c.save(); c.beginPath(); c.rect(0, 256, 256, 256); c.clip(); c.translate(0, 256);
    for (let i = 0; i < 13; i++) {
      const x = 18 + r() * 220, y = 156 + r() * 86, rad = 22 + r() * 46;
      const g = c.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, 'rgba(78,132,88,0.5)'); g.addColorStop(0.6, 'rgba(96,146,100,0.25)'); g.addColorStop(1, 'rgba(96,146,100,0)');
      c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 130; i++) { c.fillStyle = `rgba(${66 + r() * 34},${116 + r() * 34},${66 + r() * 34},${0.15 + r() * 0.42})`; c.beginPath(); c.arc(r() * 256, 118 + r() * 138, 1 + r() * 3.2, 0, TAU); c.fill(); }
    c.restore();
  }
  // tile 3 (bottom-right): rust corrosion blotch
  {
    const r = rngFor(904);
    c.save(); c.beginPath(); c.rect(256, 256, 256, 256); c.clip(); c.translate(256, 256);
    for (let i = 0; i < 10; i++) {
      const x = 36 + r() * 184, y = 36 + r() * 184, rad = 22 + r() * 52;
      const g = c.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, 'rgba(160,82,42,0.72)'); g.addColorStop(0.5, 'rgba(188,108,56,0.42)'); g.addColorStop(1, 'rgba(190,110,58,0)');
      c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 100; i++) { c.fillStyle = `rgba(${116 + r() * 54},${56 + r() * 34},${28 + r() * 22},${0.18 + r() * 0.5})`; c.beginPath(); c.arc(r() * 256, r() * 256, 1 + r() * 4, 0, TAU); c.fill(); }
    c.restore();
  }
}

class Decals {
  constructor(tex) { this.tex = tex; this.pos = []; this.uv = []; }
  /** quad: centre, right & up unit vectors, w/h, tile 0..3, optional in-plane rotation */
  quad(cx, cy, cz, right, up, w, h, tile, rot = 0) {
    const r = right.clone(), u = up.clone();
    if (rot) {
      const c = COS(rot), s = SIN(rot);
      const r2 = r.clone().multiplyScalar(c).add(u.clone().multiplyScalar(s));
      const u2 = u.clone().multiplyScalar(c).add(r.clone().multiplyScalar(-s));
      r.copy(r2); u.copy(u2);
    }
    const c = new THREE.Vector3(cx, cy, cz);
    const hw = w / 2, hh = h / 2;
    const BL = c.clone().addScaledVector(r, -hw).addScaledVector(u, -hh);
    const BR = c.clone().addScaledVector(r, hw).addScaledVector(u, -hh);
    const TR = c.clone().addScaledVector(r, hw).addScaledVector(u, hh);
    const TL = c.clone().addScaledVector(r, -hw).addScaledVector(u, hh);
    const col = tile % 2, row = Math.floor(tile / 2), pad = 0.012;
    const u0 = col * 0.5 + pad, u1 = (col + 1) * 0.5 - pad;
    const vT = 1 - row * 0.5 - pad, vB = 1 - (row + 1) * 0.5 + pad;
    const P = [BL, BR, TR, TL], UV = [[u0, vB], [u1, vB], [u1, vT], [u0, vT]];
    for (const i of [0, 1, 2, 0, 2, 3]) { this.pos.push(P[i].x, P[i].y, P[i].z); this.uv.push(UV[i][0], UV[i][1]); }
  }
  wallX(x, y, z, w, h, tile, rot = 0) { this.quad(x, y, z, new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), w, h, tile, rot); }
  wallZ(z, x, y, w, h, tile, rot = 0) { this.quad(x, y, z, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), w, h, tile, rot); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'building-decals'; mesh.renderOrder = 2; mesh.frustumCulled = false;
    mesh.userData.noOutline = true;
    return mesh;
  }
}

/* =====================================================================
 *  canvas textures · warehouse
 * ===================================================================== */

function texWhMainSign() {
  return makeCanvasTexture(1536, 224, (c, w, h) => {
    const r = rngFor(1101);
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#f0e3c4'); g.addColorStop(0.55, '#e9d9b7'); g.addColorStop(1, '#dcc9a0');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      c.strokeStyle = `rgba(150,118,80,${0.05 + r() * 0.06})`; c.lineWidth = 1 + r() * 2;
      const y = r() * h; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 10, w * 0.6, y + (r() - 0.5) * 10, w, y + (r() - 0.5) * 6); c.stroke();
    }
    // painted frame
    c.strokeStyle = '#234f5b'; c.lineWidth = 8; c.strokeRect(12, 12, w - 24, h - 24);
    c.strokeStyle = 'rgba(44,91,102,0.5)'; c.lineWidth = 2; c.strokeRect(23, 23, w - 46, h - 46);
    // wave + sun emblem
    const ex = 88, ey = 112, er = 50;
    c.save(); c.beginPath(); c.arc(ex, ey, er, 0, TAU); c.fillStyle = '#2f7f8c'; c.fill(); c.clip();
    c.fillStyle = '#f3d48d'; c.beginPath(); c.arc(ex + 12, ey - 20, 17, 0, TAU); c.fill();
    c.strokeStyle = '#f7f1df'; c.lineWidth = 8; c.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      c.beginPath();
      for (let i = 0; i <= 20; i++) { const xx = ex - 48 + i * 5; const yy = ey + 12 + k * 14 + SIN(i * 0.7 + k * 1.2) * 5; i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); }
      c.stroke();
    }
    c.restore();
    c.strokeStyle = '#2c5b66'; c.lineWidth = 5; c.beginPath(); c.arc(ex, ey, er + 4, 0, TAU); c.stroke();
    // main lettering
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 116px ${FONTS.serif}`;
    c.fillStyle = 'rgba(255,250,235,0.6)'; spacedText(c, '潮見漁業協同組合', 862, 107, 12);
    c.fillStyle = '#173d49'; spacedText(c, '潮見漁業協同組合', 862, 102, 12);
    // paint wear specks over lettering
    for (let i = 0; i < 240; i++) {
      c.fillStyle = `rgba(236,224,198,${0.25 + r() * 0.5})`; c.beginPath();
      c.ellipse(230 + r() * 1280, 40 + r() * 120, 1 + r() * 3.4, 0.8 + r() * 2, r() * 3, 0, TAU); c.fill();
    }
    c.font = `700 22px ${FONTS.sans}`; c.fillStyle = 'rgba(23,61,73,0.9)';
    spacedText(c, 'SHIOMI FISHERIES COOPERATIVE  ·  EST. 1952', 862, 190, 5);
    for (const [x, y] of [[36, 36], [w - 36, 36], [36, h - 36], [w - 36, h - 36]]) {
      c.fillStyle = '#9b8a6c'; c.beginPath(); c.arc(x, y, 5, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,250,230,0.65)'; c.beginPath(); c.arc(x - 1.5, y - 1.5, 1.8, 0, TAU); c.fill();
    }
    for (let i = 0; i < 8; i++) {
      const x = 90 + r() * (w - 180), len = 46 + r() * 76;
      const gr = c.createLinearGradient(0, 14, 0, 14 + len);
      gr.addColorStop(0, 'rgba(160,86,48,0.42)'); gr.addColorStop(1, 'rgba(160,86,48,0)');
      c.fillStyle = gr; c.fillRect(x, 14, 3 + r() * 5, len);
    }
  }, { wrap: false });
}

function texWhSideSign() {
  return makeCanvasTexture(200, 800, (c, w, h) => {
    const r = rngFor(1102);
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#eadfc5'); g.addColorStop(0.5, '#f1e7cf'); g.addColorStop(1, '#dfd1b2');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) { c.strokeStyle = `rgba(140,110,76,${0.05 + r() * 0.07})`; c.lineWidth = 1 + r() * 2; const x = r() * w; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + (r() - 0.5) * 8, h); c.stroke(); }
    c.strokeStyle = '#2c5b66'; c.lineWidth = 7; c.strokeRect(10, 10, w - 20, h - 20);
    c.strokeStyle = 'rgba(44,91,102,0.45)'; c.lineWidth = 2; c.strokeRect(20, 20, w - 40, h - 40);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 122px ${FONTS.serif}`;
    const chars = ['漁', '協', '倉', '庫'];
    chars.forEach((ch, i) => {
      const y = 132 + i * 148;
      c.fillStyle = 'rgba(255,250,235,0.55)'; c.fillText(ch, 104, y + 4);
      c.fillStyle = '#204c58'; c.fillText(ch, 100, y);
    });
    // small red seal + wave
    c.fillStyle = '#c9583f'; roundRect(c, 70, 700, 60, 60, 8); c.fill();
    c.fillStyle = '#f7ecd5'; c.font = `700 34px ${FONTS.serif}`; c.fillText('潮', 100, 732);
    for (const [x, y] of [[28, 28], [w - 28, 28], [28, h - 28], [w - 28, h - 28]]) { c.fillStyle = '#9b8a6c'; c.beginPath(); c.arc(x, y, 5, 0, TAU); c.fill(); }
    for (let i = 0; i < 6; i++) { const x = 26 + r() * (w - 52), len = 30 + r() * 60; const gr = c.createLinearGradient(0, 14, 0, 14 + len); gr.addColorStop(0, 'rgba(158,88,50,0.4)'); gr.addColorStop(1, 'rgba(158,88,50,0)'); c.fillStyle = gr; c.fillRect(x, 14, 3 + r() * 4, len); }
  }, { wrap: false });
}

function texWhSafety() {
  return makeCanvasTexture(420, 560, (c, w, h) => {
    const r = rngFor(1103);
    c.fillStyle = '#f6f0dd'; c.fillRect(0, 0, w, h);
    // aged edges
    const eg = c.createLinearGradient(0, 0, 0, h); eg.addColorStop(0, 'rgba(210,190,150,0.25)'); eg.addColorStop(0.2, 'rgba(210,190,150,0)'); eg.addColorStop(0.82, 'rgba(196,172,126,0)'); eg.addColorStop(1, 'rgba(196,172,126,0.4)');
    c.fillStyle = eg; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#cf5c43'; c.lineWidth = 10; c.strokeRect(12, 12, w - 24, h - 24);
    // header band
    c.fillStyle = '#d9583f'; c.fillRect(26, 26, w - 52, 112);
    c.fillStyle = '#fbf5e6'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `800 84px ${FONTS.sans}`; spacedText(c, '安全第一', w / 2, 86, 12);
    // hard hat icon
    c.save(); c.translate(w / 2, 236);
    c.fillStyle = '#e7b63e'; c.beginPath(); c.arc(0, 16, 62, PI, 0); c.fill();
    c.fillStyle = '#f2c957'; roundRect(c, -86, 14, 172, 26, 12); c.fill();
    c.fillStyle = '#c9982f'; roundRect(c, -10, -44, 20, 42, 8); c.fill();
    c.fillStyle = '#805a28'; c.beginPath(); c.ellipse(-26, 6, 8, 5, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(26, 6, 8, 5, 0, 0, TAU); c.fill();
    c.restore();
    c.fillStyle = '#28525d'; c.font = `700 54px ${FONTS.sans}`; c.fillText('高所作業は', w / 2, 372); c.fillText('命綱を', w / 2, 436);
    c.fillStyle = '#b34a36'; c.font = `700 36px ${FONTS.sans}`; c.fillText('足元注意 ・ 転落注意', w / 2, 494);
    c.fillStyle = '#436b72'; c.font = `600 24px ${FONTS.sans}`; c.fillText('潮見漁業協同組合  安全衛生委員会', w / 2, 535);
    // tape pieces
    c.save(); c.globalAlpha = 0.72; c.fillStyle = '#e6d9a8'; c.translate(38, 20); c.rotate(-0.5); c.fillRect(-46, -14, 92, 28); c.restore();
    c.save(); c.globalAlpha = 0.72; c.fillStyle = '#e6d9a8'; c.translate(w - 36, 22); c.rotate(0.42); c.fillRect(-42, -13, 84, 26); c.restore();
    for (let i = 0; i < 120; i++) { c.fillStyle = `rgba(120,96,62,${0.04 + r() * 0.08})`; c.beginPath(); c.arc(r() * w, r() * h, 1 + r() * 4, 0, TAU); c.fill(); }
    // rain streak
    const gr = c.createLinearGradient(0, 0, 0, 170); gr.addColorStop(0, 'rgba(120,100,70,0.28)'); gr.addColorStop(1, 'rgba(120,100,70,0)'); c.fillStyle = gr; c.fillRect(300, 0, 16, 170);
  }, { wrap: false });
}

function texWhBoard() {
  return makeCanvasTexture(1024, 680, (c, w, h) => {
    const r = rngFor(1104);
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#1f4c55'); g.addColorStop(0.5, '#245661'); g.addColorStop(1, '#1c454e');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // eraser smears
    c.save();
    for (let i = 0; i < 9; i++) {
      c.strokeStyle = `rgba(124,168,170,${0.05 + r() * 0.09})`; c.lineWidth = 26 + r() * 30; c.lineCap = 'round';
      c.beginPath(); const x = r() * w, y = r() * h; c.moveTo(x, y); c.quadraticCurveTo(x + 80 + r() * 160, y + (r() - 0.5) * 90, x + 180 + r() * 240, y + (r() - 0.5) * 50); c.stroke();
    }
    c.restore();
    // faint chalk dust
    for (let i = 0; i < 520; i++) { c.fillStyle = `rgba(236,238,220,${0.02 + r() * 0.08})`; c.beginPath(); c.arc(r() * w, r() * h, 0.6 + r() * 2.4, 0, TAU); c.fill(); }
    const chalk = '#f4efd9', cream = '#efe6c8', yellow = '#f5d377', coral = '#f2a07a', sky = '#b7e1e1';

    c.textBaseline = 'middle';
    // header
    c.textAlign = 'left';
    c.font = `700 76px ${FONTS.serif}`;
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillText('本日のせり', 56, 86);
    c.fillStyle = chalk; c.fillText('本日のせり', 52, 82);
    // 潮見港 stamp-like header right
    c.font = `700 58px ${FONTS.serif}`; c.fillStyle = yellow; c.textAlign = 'right'; c.fillText('潮見港', 862, 62);
    c.font = `600 28px ${FONTS.sans}`; c.fillStyle = cream; c.fillText('12月14日 (土)  朝市', 862, 112);
    c.strokeStyle = 'rgba(245,211,119,0.8)'; c.lineWidth = 7; roundRect(c, 878, 30, 118, 64, 12); c.stroke();
    c.fillStyle = yellow; c.font = `700 34px ${FONTS.serif}`; c.textAlign = 'center'; c.fillText('卸売', 937, 64);
    // divider
    c.strokeStyle = 'rgba(244,239,217,0.7)'; c.lineWidth = 4; c.setLineDash([16, 12]); c.beginPath(); c.moveTo(44, 148); c.lineTo(986, 148); c.stroke(); c.setLineDash([]);

    const row = (x, y, name, price, accent = chalk) => {
      c.textAlign = 'left'; c.font = `700 72px ${FONTS.round}`; c.fillStyle = accent;
      c.fillText(name, x, y);
      c.font = `700 64px ${FONTS.round}`; c.fillStyle = chalk; c.textAlign = 'right';
      c.fillText(price, x + 420, y);
      c.font = `500 24px ${FONTS.sans}`; c.fillStyle = 'rgba(244,239,217,0.72)'; c.textAlign = 'left'; c.fillText('/kg', x + 302, y + 22);
      c.strokeStyle = 'rgba(244,239,217,0.28)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y + 46); c.lineTo(x + 416, y + 46); c.stroke();
    };
    row(58, 222, '鯵', '¥1,200');
    row(58, 322, '鰯', '¥680');
    row(58, 422, '鯖', '¥900');
    row(548, 222, '蛸', '¥1,800');
    row(548, 322, '海老', '¥2,400', yellow);
    row(548, 422, '烏賊', '¥1,500');
    // circle around 海老 price, up arrows
    c.strokeStyle = 'rgba(242,160,122,0.9)'; c.lineWidth = 6; c.beginPath(); c.ellipse(862, 322, 104, 40, -0.06, 0.2, TAU - 0.15); c.stroke();
    c.strokeStyle = sky; c.lineWidth = 5; c.lineCap = 'round';
    for (const [ax, ay] of [[500, 190], [520, 292], [502, 392]]) {
      c.beginPath(); c.moveTo(ax, ay + 16); c.lineTo(ax, ay - 12); c.moveTo(ax - 10, ay - 1); c.lineTo(ax, ay - 13); c.lineTo(ax + 10, ay - 1); c.stroke();
    }
    // little fish doodle bottom-right
    c.save(); c.translate(838, 560); c.rotate(-0.16); c.strokeStyle = 'rgba(244,239,217,0.85)'; c.lineWidth = 6; c.lineJoin = 'round';
    c.beginPath(); c.ellipse(0, 0, 62, 28, 0, 0, TAU); c.stroke();
    c.beginPath(); c.moveTo(60, 0); c.lineTo(100, -24); c.lineTo(94, 0); c.lineTo(100, 24); c.closePath(); c.stroke();
    c.fillStyle = chalk; c.beginPath(); c.arc(-30, -7, 5, 0, TAU); c.fill();
    c.beginPath(); c.arc(8, -4, 3, 0, TAU); c.fill(); c.beginPath(); c.arc(22, 4, 3, 0, TAU); c.fill();
    c.restore();
    // bottom notes
    c.textAlign = 'left'; c.fillStyle = 'rgba(244,239,217,0.82)'; c.font = `600 27px ${FONTS.round}`;
    c.fillText('※ 上記はキロ当たりの浜値（税込）', 56, 520);
    c.fillText('※ 入札は 6:30 より受付', 56, 560);
    c.fillStyle = 'rgba(245,211,119,0.9)'; c.font = `700 30px ${FONTS.serif}`; c.fillText('活〆 あります！', 58, 612);
    c.strokeStyle = 'rgba(245,211,119,0.8)'; c.lineWidth = 4; c.beginPath(); c.ellipse(188, 618, 150, 28, 0.02, 0, TAU); c.stroke();
    // pinned note slip
    c.save(); c.translate(690, 498); c.rotate(-0.05); c.fillStyle = '#f4ead1'; c.fillRect(-76, -34, 152, 68); c.shadowColor = 'rgba(0,0,0,0.3)'; c.fillStyle = '#31545c'; c.font = `700 28px ${FONTS.hand}`; c.textAlign = 'center'; c.fillText('大漁！ 御祝', 0, -8); c.font = `600 20px ${FONTS.hand}`; c.fillText('— 丸十水産', 0, 18); c.restore();
    c.fillStyle = '#d9583f'; c.beginPath(); c.arc(690, 466, 7, 0, TAU); c.fill();
    // chalk frame line
    c.strokeStyle = 'rgba(244,239,217,0.35)'; c.lineWidth = 3; c.strokeRect(22, 22, w - 44, h - 44);
  }, { wrap: false });
}

function texWhPlaque() {
  return makeCanvasTexture(384, 384, (c, w, h) => {
    const r = rngFor(1106);
    c.fillStyle = '#21515d'; c.fillRect(0, 0, w, h);
    c.beginPath(); c.arc(192, 192, 180, 0, TAU); c.fillStyle = '#efe4c6'; c.fill();
    c.lineWidth = 16; c.strokeStyle = '#2b6975'; c.beginPath(); c.arc(192, 192, 162, 0, TAU); c.stroke();
    c.lineWidth = 5; c.strokeStyle = '#c99a4a'; c.beginPath(); c.arc(192, 192, 142, 0, TAU); c.stroke();
    // wave emblem
    c.save(); c.beginPath(); c.arc(192, 158, 62, 0, TAU); c.fillStyle = '#2f7f8c'; c.fill(); c.clip();
    c.fillStyle = '#f3d48d'; c.beginPath(); c.arc(208, 136, 20, 0, TAU); c.fill();
    c.strokeStyle = '#f7f1df'; c.lineWidth = 9; c.lineCap = 'round';
    for (let k = 0; k < 3; k++) { c.beginPath(); for (let i = 0; i <= 18; i++) { const xx = 132 + i * 7; const yy = 172 + k * 16 + SIN(i * 0.75 + k * 1.1) * 6; i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); } c.stroke(); }
    c.restore();
    c.fillStyle = '#204c58'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 62px ${FONTS.serif}`; spacedText(c, '潮見漁協', 192, 276, 6);
    c.font = `600 22px ${FONTS.sans}`; c.fillStyle = '#3f6b72'; spacedText(c, 'SHIOMI FISHERY CO-OP', 192, 322, 3);
    // rust nibbles
    for (let i = 0; i < 24; i++) { c.fillStyle = `rgba(150,84,48,${0.15 + r() * 0.35})`; c.beginPath(); c.arc(r() * w, r() * h, 2 + r() * 9, 0, TAU); c.fill(); }
    for (let i = 0; i < 150; i++) { c.fillStyle = `rgba(240,235,215,${0.04 + r() * 0.1})`; c.beginPath(); c.arc(r() * w, r() * h, 1 + r() * 2, 0, TAU); c.fill(); }
  }, { wrap: false });
}

function texWhDial() {
  return makeCanvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#f4eedb'; c.beginPath(); c.arc(128, 128, 124, 0, TAU); c.fill();
    c.strokeStyle = '#375c65'; c.lineWidth = 12; c.beginPath(); c.arc(128, 128, 118, 0, TAU); c.stroke();
    c.strokeStyle = '#375c65'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU, r0 = i % 3 === 0 ? 84 : 94, r1 = 104;
      c.lineWidth = i % 3 === 0 ? 5 : 3;
      c.beginPath(); c.moveTo(128 + SIN(a) * r0, 128 - COS(a) * r0); c.lineTo(128 + SIN(a) * r1, 128 - COS(a) * r1); c.stroke();
    }
    c.fillStyle = '#2f5b64'; c.font = `700 28px ${FONTS.sans}`;
    c.fillText('0', 128, 58); c.fillText('2', 196, 128); c.fillText('4', 128, 198); c.fillText('6', 60, 128);
    c.font = `700 22px ${FONTS.sans}`; c.fillText('kg', 128, 164);
    // needle
    c.save(); c.translate(128, 128); c.rotate(0.9);
    c.fillStyle = '#cf5c43'; c.beginPath(); c.moveTo(-6, 12); c.lineTo(0, -84); c.lineTo(6, 12); c.closePath(); c.fill();
    c.restore();
    c.fillStyle = '#2f5b64'; c.beginPath(); c.arc(128, 128, 12, 0, TAU); c.fill();
    c.fillStyle = '#d6a653'; c.beginPath(); c.arc(128, 128, 6, 0, TAU); c.fill();
  }, { wrap: false });
}

function texWhSticker() {
  return makeCanvasTexture(256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.beginPath(); c.arc(128, 128, 116, 0, TAU); c.fillStyle = '#eef4ee'; c.fill();
    c.lineWidth = 12; c.strokeStyle = '#3b8fa0'; c.beginPath(); c.arc(128, 128, 108, 0, TAU); c.stroke();
    // snowflake + fish
    c.strokeStyle = '#3b8fa0'; c.lineWidth = 7; c.lineCap = 'round';
    for (let i = 0; i < 6; i++) { const a = i * PI / 3; c.beginPath(); c.moveTo(128 + COS(a) * 22, 128 + SIN(a) * 22); c.lineTo(128 + COS(a) * 64, 128 + SIN(a) * 64); c.stroke(); c.beginPath(); c.moveTo(128 + COS(a) * 42, 128 + SIN(a) * 42); c.lineTo(128 + COS(a + 0.5) * 58, 128 + SIN(a + 0.5) * 58); c.stroke(); c.beginPath(); c.moveTo(128 + COS(a) * 42, 128 + SIN(a) * 42); c.lineTo(128 + COS(a - 0.5) * 58, 128 + SIN(a - 0.5) * 58); c.stroke(); }
    c.fillStyle = '#2d7c8c'; c.font = `700 34px ${FONTS.round}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('鮮度保持', 128, 216);
    c.fillStyle = '#f5b04a'; c.beginPath(); c.arc(128, 128, 15, 0, TAU); c.fill();
  }, { wrap: false });
}

function texWhBoxLabel() {
  return makeCanvasTexture(320, 112, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(47,127,140,0.93)'; roundRect(c, 4, 8, 150, 96, 12); c.fill();
    // fish icon
    c.save(); c.translate(80, 56); c.fillStyle = '#f7f3e4';
    c.beginPath(); c.ellipse(-8, 0, 34, 17, 0, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(22, 0); c.lineTo(44, -17); c.lineTo(40, 0); c.lineTo(44, 17); c.closePath(); c.fill();
    c.fillStyle = '#2f7f8c'; c.beginPath(); c.arc(-24, -6, 5, 0, TAU); c.fill();
    c.restore();
    c.fillStyle = '#2f7f8c'; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.font = `700 48px ${FONTS.round}`; c.fillText('潮見港', 168, 42);
    c.font = `600 24px ${FONTS.sans}`; c.fillText('SHIOMI  ·  鮮魚', 170, 84);
  }, { wrap: false });
}

function texWhPuddle() {
  return makeCanvasTexture(512, 384, (c, w, h) => {
    const r = rngFor(1108);
    c.clearRect(0, 0, w, h);
    // irregular blob mask
    c.save();
    c.beginPath();
    const N = 26;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * TAU;
      const rad = 0.38 + 0.055 * SIN(a * 3 + 0.7) + 0.035 * SIN(a * 5 + 2.1);
      const x = 0.5 + COS(a) * rad * 0.94, y = 0.52 + SIN(a) * rad * 0.88;
      i ? c.lineTo(x * w, y * h) : c.moveTo(x * w, y * h);
    }
    c.closePath(); c.clip();
    // sky-reflecting water fill
    const g = c.createLinearGradient(0, h * 0.12, w * 0.9, h * 0.95);
    g.addColorStop(0, 'rgba(214,246,245,0.95)'); g.addColorStop(0.42, 'rgba(150,216,220,0.9)'); g.addColorStop(0.72, 'rgba(112,190,204,0.9)'); g.addColorStop(1, 'rgba(86,164,184,0.92)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // warm interior reflection streak
    const wg = c.createLinearGradient(w * 0.35, 0, w * 0.7, 0);
    wg.addColorStop(0, 'rgba(255,228,170,0)'); wg.addColorStop(0.45, 'rgba(255,226,160,0.7)'); wg.addColorStop(1, 'rgba(255,220,150,0)');
    c.fillStyle = wg; c.save(); c.translate(w * 0.52, h * 0.52); c.rotate(-0.35); c.fillRect(-170, -34, 340, 68); c.restore();
    // pale rim & curls
    c.strokeStyle = 'rgba(255,255,250,0.8)'; c.lineWidth = 7; c.lineCap = 'round';
    c.beginPath(); c.ellipse(w * 0.46, h * 0.46, 140, 76, -0.2, 0.2, 1.8); c.stroke();
    c.strokeStyle = 'rgba(255,255,250,0.55)'; c.lineWidth = 5;
    c.beginPath(); c.ellipse(w * 0.55, h * 0.6, 110, 48, -0.2, 2.9, 4.7); c.stroke();
    c.beginPath(); c.ellipse(w * 0.36, h * 0.55, 60, 24, 0.3, 0.4, 2.2); c.stroke();
    // ripples
    for (let i = 0; i < 5; i++) {
      c.strokeStyle = `rgba(255,255,250,${0.22 + r() * 0.22})`; c.lineWidth = 2.5 + r() * 2;
      const x = 150 + r() * 220, y = 130 + r() * 140, rr = 12 + r() * 34;
      c.beginPath(); c.ellipse(x, y, rr, rr * 0.42, r() * 0.6, 0, TAU * (0.5 + r() * 0.4)); c.stroke();
    }
    c.restore();
    // soft dark wet ring outside blob
    c.globalCompositeOperation = 'destination-over';
    c.fillStyle = 'rgba(52,86,96,0.38)';
    c.beginPath(); c.ellipse(w * 0.5, h * 0.52, w * 0.46, h * 0.46, 0, 0, TAU); c.fill();
    c.globalCompositeOperation = 'source-over';
  }, { wrap: false });
}

function texWhFrost() {
  return makeCanvasTexture(256, 256, (c, w, h) => {
    const r = rngFor(1109);
    c.clearRect(0, 0, w, h);
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, 'rgba(236,251,255,0.85)'); g.addColorStop(0.5, 'rgba(196,234,245,0.55)'); g.addColorStop(1, 'rgba(240,253,255,0.85)');
    c.fillStyle = g; roundRect(c, 6, 6, w - 12, h - 12, 16); c.fill();
    for (let i = 0; i < 44; i++) { c.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.5})`; c.beginPath(); c.arc(16 + r() * (w - 32), 16 + r() * (h - 32), 1 + r() * 4, 0, TAU); c.fill(); }
    c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 2.2; c.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const x = 24 + r() * (w - 48), y = 24 + r() * (h - 48), rr = 6 + r() * 12;
      for (let k = 0; k < 3; k++) { const a = r() * PI; c.beginPath(); c.moveTo(x + COS(a) * rr, y + SIN(a) * rr); c.lineTo(x - COS(a) * rr, y - SIN(a) * rr); c.stroke(); }
    }
    c.strokeStyle = 'rgba(94,158,180,0.45)'; c.lineWidth = 5; roundRect(c, 8, 8, w - 16, h - 16, 16); c.stroke();
  }, { wrap: false });
}

/* =====================================================================
 *  small prop helpers (fish boxes, crates, ice, fish, boots, bucket…)
 * ===================================================================== */

/** local→world transform helper for a prop rotated ry about Y at (x,z). */
function local(x, z, ry) {
  const c = COS(ry), s = SIN(ry);
  return (lx, ly, lz) => [x + lx * c + lz * s, ly, z - lx * s + lz * c];
}

/** White styrofoam fish box; y0 = bottom. Returns top y. */
function fishBox(batch, x, y0, z, ry = 0, o = {}) {
  const P = local(x, z, ry);
  const body = o.color || '#f2eee0';
  const rim = o.rim || '#fbf8ec';
  batch.rbox(0.60, 0.25, 0.42, 0.035, body, ...P(0, y0 + 0.125, 0), ry, 0, 0, { seg: 2 });
  batch.rbox(0.63, 0.048, 0.45, 0.02, rim, ...P(0, y0 + 0.266, 0), ry, 0, 0, { seg: 2 });
  // blue base band + handle recesses
  batch.rbox(0.612, 0.03, 0.432, 0.01, '#5f9fb2', ...P(0, y0 + 0.042, 0), ry);
  for (const sx of [-1, 1]) batch.box(0.02, 0.06, 0.13, '#7f9fa6', ...P(sx * 0.303, y0 + 0.17, 0), ry);
  for (const sz of [-1, 1]) batch.box(0.11, 0.05, 0.02, '#9ab3b8', ...P(0, y0 + 0.17, sz * 0.212), ry);
  return y0 + 0.292;
}

/** Blue turnover crate; y0 = bottom, top is open (dark interior). Returns top y. */
function blueCrate(batch, x, y0, z, ry = 0, o = {}) {
  const P = local(x, z, ry);
  const c1 = o.color || '#3d8fc4', c2 = o.color2 || '#5aa7d6', c3 = o.color3 || '#2c6f9e';
  // base + inner shadow
  batch.box(0.56, 0.035, 0.38, c3, ...P(0, y0 + 0.018, 0), ry);
  batch.box(0.50, 0.03, 0.32, '#1f5478', ...P(0, y0 + 0.045, 0), ry);
  // four walls (slightly tapered look via inset upper box)
  batch.box(0.58, 0.2, 0.045, c1, ...P(0, y0 + 0.125, 0.188), ry);
  batch.box(0.58, 0.2, 0.045, c1, ...P(0, y0 + 0.125, -0.188), ry);
  batch.box(0.045, 0.2, 0.40, c1, ...P(0.278, y0 + 0.125, 0), ry);
  batch.box(0.045, 0.2, 0.40, c1, ...P(-0.278, y0 + 0.125, 0), ry);
  // rim
  batch.box(0.64, 0.04, 0.055, c2, ...P(0, y0 + 0.235, 0.196), ry);
  batch.box(0.64, 0.04, 0.055, c2, ...P(0, y0 + 0.235, -0.196), ry);
  batch.box(0.06, 0.04, 0.44, c2, ...P(0.298, y0 + 0.235, 0), ry);
  batch.box(0.06, 0.04, 0.44, c2, ...P(-0.298, y0 + 0.235, 0), ry);
  // slat holes (dark bars) on the two camera-facing faces
  for (const sy of [0.09, 0.165]) {
    batch.box(0.012, 0.032, 0.16, '#255f88', ...P(0.303, y0 + sy, 0.06), ry);
    batch.box(0.012, 0.032, 0.11, '#255f88', ...P(0.303, y0 + sy, -0.11), ry);
  }
  for (const sx of [-0.18, 0.0, 0.18]) batch.box(0.075, 0.11, 0.012, '#255f88', ...P(sx, y0 + 0.13, 0.213), ry);
  return y0 + 0.255;
}

/** Small silver-blue fish lying along local X. (x,y,z)=centre. */
function addFish(batch, x, y, z, ry = 0, len = 0.22, color = '#a9c6d4', o = {}) {
  const P = local(x, z, ry);
  const dark = o.dark || '#547f95';
  batch.sphere(1, color, ...P(0, y, 0), { scale: [len * 0.5, len * 0.2, len * 0.14], rot: [0, ry, 0], seg: 10 });
  // back stripe + tail fin
  batch.sphere(1, dark, ...P(0, y + len * 0.11, 0), { scale: [len * 0.36, len * 0.07, len * 0.1], rot: [0, ry, 0], seg: 8 });
  batch.sphere(1, dark, ...P(-len * 0.56, y, 0), { scale: [len * 0.2, len * 0.17, len * 0.045], rot: [0, ry, 0.5], seg: 8 });
  batch.sphere(1, dark, ...P(-len * 0.56, y, 0), { scale: [len * 0.2, len * 0.17, len * 0.045], rot: [0, ry, -0.5], seg: 8 });
  // eyes
  batch.sphere(len * 0.036, '#223d48', ...P(len * 0.33, y + len * 0.045, len * 0.115), { rot: [0, ry, 0], seg: 6 });
  batch.sphere(len * 0.036, '#223d48', ...P(len * 0.33, y + len * 0.045, -len * 0.115), { rot: [0, ry, 0], seg: 6 });
  // belly glint
  batch.sphere(1, '#e4f0ef', ...P(len * 0.06, y - len * 0.09, 0), { scale: [len * 0.3, len * 0.06, len * 0.1], rot: [0, ry, 0], seg: 8 });
}

/** Ice cube into the translucent ice batch. */
function addIce(batch, x, y, z, s = 0.075, ry = 0, rx = 0, rz = 0, color = '#dff6fb') {
  batch.rbox(s, s * 0.82, s * 0.9, s * 0.15, color, x, y, z, ry, rx, rz, { seg: 1 });
  batch.box(s * 0.36, s * 0.1, s * 0.36, '#ffffff', x - s * 0.12, y + s * 0.39, z - s * 0.1, ry, rx, rz);
}

/** Hanging rubber boot on a wall peg (wall at xWall, facing +X). */
function hangBoot(batch, xWall, yTop, z, color, accent, sole = '#ece5d3') {
  // pull loop around peg
  batch.torus(0.026, 0.007, '#c9b386', xWall + 0.035, yTop - 0.005, z, { rot: [0, PI / 2, 0], tubularSeg: 5, radialSeg: 10 });
  // shaft
  batch.cyl(0.058, 0.052, 0.34, color, xWall + 0.1, yTop - 0.21, z, { seg: 12 });
  batch.cyl(0.064, 0.062, 0.05, accent, xWall + 0.1, yTop - 0.07, z, { seg: 12 });
  batch.cyl(0.058, 0.056, 0.026, accent, xWall + 0.1, yTop - 0.235, z, { seg: 12 });
  // foot (toe pointing +X, out from the wall)
  batch.rbox(0.235, 0.1, 0.108, 0.045, color, xWall + 0.185, yTop - 0.405, z, 0, 0, 0, { seg: 2 });
  batch.rbox(0.08, 0.09, 0.112, 0.036, accent, xWall + 0.27, yTop - 0.392, z, 0, 0, 0, { seg: 2 });
  batch.rbox(0.255, 0.03, 0.118, 0.012, sole, xWall + 0.19, yTop - 0.462, z, 0, 0, 0, { seg: 1 });
  batch.rbox(0.255, 0.014, 0.112, 0.008, '#a99f8a', xWall + 0.19, yTop - 0.482, z, 0, 0, 0, { seg: 1 });
}

function ropeCoil(batch, x, y, z, R = 0.11, color = '#d8c49a', rings = 3) {
  for (let i = 0; i < rings; i++) {
    batch.torus(R - i * 0.008, 0.023, i % 2 ? '#c9b07f' : color, x + (i % 2 ? 0.012 : -0.008), y + 0.02 + i * 0.034, z + (i % 2 ? -0.008 : 0.01), { rot: [PI / 2, 0, i * 0.3], tubularSeg: 6, radialSeg: 18 });
  }
  // loose end
  batch.tube([[x + R, y + 0.045, z + 0.02], [x + R + 0.08, y + 0.03, z + 0.07], [x + R + 0.13, y + 0.025, z + 0.02]], 0.019, color, { segments: 8, radial: 5 });
}

function bucket(batch, x, y, z, color = '#e8bc58', r = 0.11, h = 0.22, band = '#8fa9ad') {
  batch.cyl(r, r * 0.8, h, color, x, y + h / 2, z, { seg: 14 });
  batch.cyl(r * 0.88, r * 0.88, 0.012, '#3a5057', x, y + h + 0.002, z, { seg: 14 });
  batch.cyl(r * 1.01, r * 1.01, 0.022, band, x, y + h - 0.03, z, { seg: 14 });
  // wire handle
  batch.torus(r * 0.98, 0.011, '#55696e', x, y + h + 0.005, z, { rot: [0.25, 0.5, 0.15], arc: PI, tubularSeg: 5, radialSeg: 16 });
  batch.cyl(r * 0.22, r * 0.22, 0.035, band, x, y + h + 0.015, z, { seg: 10 });
}

/** Little round float with a stripe. */
function floatBall(batch, x, y, z, r, a, b, o = {}) {
  batch.sphere(r, a, x, y, z, { seg: 16, rings: 12 });
  batch.cyl(r * 1.01, r * 1.01, r * 0.42, b, x, y, z, { seg: 16, rot: [o.rx || 0, o.ry || 0, 0.35] });
  batch.cyl(r * 0.3, r * 0.24, r * 0.2, b, x, y + r * 0.98, z, { seg: 10 });
  batch.sphere(r * 0.22, '#ffffff', x - r * 0.34, y + r * 0.42, z + r * 0.64, { seg: 8 });
}

/* =====================================================================
 *  WAREHOUSE  ·  潮見漁業協同組合 漁協倉庫
 * ===================================================================== */
function buildWarehouse(group, kit) {
  const { decals, glowTex, state } = kit;
  const x0 = -7.25, x1 = -3.55, z0 = -9.55, z1 = -5.45;
  const H = 2.75, RY = 3.65, RZ = -7.5;
  const toon = new Batch(kit.toonMat, { name: 'wh-arch' });
  const inner = new Batch(kit.toonMat, { name: 'wh-interior' });
  const warmGlass = new Batch(kit.glassWarmMat, { name: 'wh-warm-glass', castShadow: false, receiveShadow: false, noOutline: true });
  const iceB = new Batch(kit.iceMat, { name: 'wh-ice', castShadow: false, receiveShadow: false, noOutline: true, renderOrder: 4 });
  const glowB = new Batch(kit.glowMat, { name: 'wh-glow', castShadow: false, receiveShadow: false, noOutline: true });
  const lightPositions = [];

  /* ---------- 1 · plinth, posts, walls ---------- */
  // concrete plinth
  toon.box(3.86, 0.12, 4.26, '#b6c4bf', -5.4, 0.06, -7.5);
  toon.box(3.82, 0.13, 4.22, '#cdd4cb', -5.4, 0.185, -7.5);
  // threshold slabs
  toon.box(0.34, 0.055, 2.14, '#aebdb8', -3.38, 0.028, -7.225);
  toon.box(0.22, 0.04, 1.98, '#c6cec8', -4.4, 0.02, -7.225);  // interior door threshold strip
  // corner posts (steel angle)
  for (const px of [x0 + 0.02, x1 - 0.01]) for (const pz of [z0 + 0.02, z1 - 0.01]) {
    const frontSide = pz > -6;
    toon.box(0.15, frontSide ? 2.42 : 2.62, 0.15, '#6f8b95', px, frontSide ? 1.4 : 1.5, pz);
    toon.box(0.17, 0.1, 0.17, '#54737d', px, 0.29, pz);
  }

  // -X wall (interior cream) & -Z wall
  toon.box(0.12, H, 4.1, '#eadcc1', x0 + 0.06, H / 2, -7.5);
  toon.box(3.7, H, 0.12, '#eadcc1', -5.4, H / 2, z0 + 0.06);
  // +X wall pieces
  toon.box(0.12, H, 1.25, '#eadcc1', x1 - 0.06, H / 2, -8.925);       // right pier
  toon.box(0.12, H, 0.70, '#eadcc1', x1 - 0.06, H / 2, -5.80);        // left pier
  toon.box(0.12, 0.76, 2.15, '#eadcc1', x1 - 0.06, 1.99 + 0.38, -7.225); // header above door
  // +Z wall pieces around window & hatch
  const zc = (z0 + z1) / 2, zt = 0.12;
  toon.box(0.25, 2.56, zt, '#eadcc1', -7.125, 1.28, z1 - 0.06);          // x -7.25..-7.0
  toon.box(0.10, 2.56, zt, '#eadcc1', -6.25, 1.28, z1 - 0.06);           // x -6.3..-6.2
  toon.box(0.70, 1.68, zt, '#eadcc1', -6.65, 0.84, z1 - 0.06);         // below window
  toon.box(0.70, 0.22, zt, '#eadcc1', -6.65, 2.34 + 0.11, z1 - 0.06); // above window
  toon.box(1.95, 0.86, zt, '#eadcc1', -5.225, 0.43, z1 - 0.06);        // below hatch
  toon.box(1.95, 0.10, zt, '#eadcc1', -5.225, 2.46 + 0.05, z1 - 0.06); // above hatch
  toon.box(0.70, 2.56, zt, '#eadcc1', -3.90, 1.28, z1 - 0.06);           // right pier

  // interior ceiling + joists (keeps the interior warm & shadowed)
  inner.box(3.7, 0.05, 4.1, '#d6c8ac', -5.4, 2.73, -7.5);
  for (const bz of [-6.35, -7.15, -7.95, -8.75]) inner.box(3.56, 0.11, 0.1, '#b89a70', -5.4, 2.64, bz);
  inner.box(0.1, 0.13, 3.9, '#a98c64', -5.4, 2.63, -7.5);

  // +X gable (cream plaster)
  gableX(toon, x1, [[z0, H], [z1, H], [RZ, RY]], 0.12, '#f0e6cc');
  // gable round louver
  toon.torus(0.16, 0.022, '#3d6f79', x1 + 0.015, 3.3, RZ, { rot: [0, PI / 2, 0], tubularSeg: 8, radialSeg: 20 });
  toon.cyl(0.15, 0.15, 0.035, '#2f5d67', x1 + 0.008, 3.3, RZ, { seg: 20, rot: [0, 0, PI / 2] });
  warmGlass.cyl(0.125, 0.125, 0.012, '#ffe9b8', x1 + 0.03, 3.3, RZ, { seg: 20, rot: [0, 0, PI / 2] });
  for (const sy of [-0.06, 0, 0.06]) toon.box(0.02, 0.018, 0.24, '#3d6f79', x1 + 0.04, 3.3 + sy, RZ);
  // gable base trim
  toon.box(0.06, 0.09, 4.12, '#caa676', x1 + 0.005, 2.77, -7.5);

  /* ---------- 2 · corrugated cladding ---------- */
  const CG = '#a4bfc4', CG2 = '#aec7cb', CR = '#eee4c9', CR2 = '#e8dcc0';
  // +X face
  corrX(toon, x1, -9.55, -8.3, 0.25, 1.99, CG);
  corrX(toon, x1, -9.55, -8.3, 1.99, 2.75, CR);
  corrX(toon, x1, -6.15, -5.45, 0.25, 1.99, CG2);
  corrX(toon, x1, -6.15, -5.45, 1.99, 2.75, CR2);
  // header pieces around the +X high window (window z -8.05..-6.42, y 2.2..2.48)
  corrX(toon, x1, -8.3, -8.05, 2.13, 2.75, CR);
  corrX(toon, x1, -6.42, -6.15, 2.13, 2.75, CR);
  corrX(toon, x1, -8.05, -6.42, 2.13, 2.2, CR);
  corrX(toon, x1, -8.05, -6.42, 2.48, 2.75, CR);
  // +Z face
  corrZ(toon, z1, -7.25, -7.0, 0.23, 1.99, CG);
  corrZ(toon, z1, -7.25, -7.0, 1.99, 2.56, CR);
  corrZ(toon, z1, -6.3, -6.2, 0.23, 2.56, CG);
  corrZ(toon, z1, -7.0, -6.3, 0.23, 1.68, CG2);
  corrZ(toon, z1, -7.0, -6.3, 2.34, 2.56, CR2);
  corrZ(toon, z1, -6.2, -4.25, 0.23, 0.86, CG);
  corrZ(toon, z1, -6.2, -4.25, 2.46, 2.56, CR);
  corrZ(toon, z1, -4.25, -3.55, 0.23, 1.99, CG2);
  corrZ(toon, z1, -4.25, -3.55, 1.99, 2.56, CR2);
  // belt rails at the wainscot line
  toon.box(0.07, 0.075, 1.25, '#426f79', x1 + 0.02, 1.99, -8.925);
  toon.box(0.07, 0.075, 0.70, '#426f79', x1 + 0.02, 1.99, -5.80);
  toon.box(0.70, 0.075, 0.07, '#426f79', -3.90, 1.99, z1 + 0.02);
  toon.box(0.74, 0.075, 0.07, '#426f79', -7.125, 1.99, z1 + 0.02);
  // base skirt trim
  toon.box(0.05, 0.09, 4.08, '#7f9ba3', x1 + 0.026, 0.285, -7.5);
  toon.box(3.68, 0.09, 0.05, '#7f9ba3', -5.4, 0.285, z1 + 0.026);
  // a replaced corrugated patch sheet on the +X right pier (with rivets)
  corrX(toon, x1 + 0.018, -9.46, -9.02, 0.34, 1.72, '#e3d8b8');
  for (const ry of [0.4, 1.66]) for (const rz of [-9.43, -9.05]) toon.sphere(0.018, '#8b8977', x1 + 0.05, ry, rz, { seg: 6 });
  // small vent grille low on the +X left pier? keep simple: a little drain pipe cap
  toon.cyl(0.045, 0.045, 0.05, '#55757e', x1 + 0.045, 0.48, -5.52, { seg: 10, rot: [0, 0, PI / 2] });

  /* ---------- 3 · roof (standing-seam metal; ridge along X, gable faces +X) ---------- */
  const eaveY = 2.7, ridgeZ = RZ, eaveZf = -5.31, eaveZb = -9.69;
  const dropR = RY - eaveY, runR = ridgeZ - eaveZf;      // 1.06, 2.38
  const rAng = Math.atan2(dropR, runR), rLen = Math.hypot(dropR, runR);
  const rCy = (RY + eaveY) / 2, rCzF = (ridgeZ + eaveZf) / 2, rCzB = (ridgeZ + eaveZb) / 2;
  const rnY = COS(rAng), rnZ = SIN(rAng);                // up/out normal of the +Z slope
  const roofX0 = -7.42, roofX1 = -3.54;
  // base sheets on the sunlit +Z slope (tinted strips) + the hidden -Z slope
  const rStrips = [[-7.42, -6.28, '#7694a1'], [-6.28, -4.86, '#84a1ab'], [-4.86, -3.54, '#708e9b']];
  for (const [xa, xb, col] of rStrips) toon.box(xb - xa, 0.075, rLen + 0.03, col, (xa + xb) / 2, rCy + rnY * 0.036, rCzF + rnZ * 0.036, 0, rAng, 0);
  toon.box(roofX1 - roofX0, 0.07, rLen + 0.03, '#6d8a97', (roofX0 + roofX1) / 2, rCy + rnY * 0.03, rCzB - rnZ * 0.03, 0, -rAng, 0);
  // standing seams running down the +Z slope
  let zi = 0;
  for (let x = -7.28; x < roofX1 - 0.05; x += 0.395, zi++) {
    toon.box(0.046, 0.03, rLen - 0.02, zi % 3 === 0 ? '#b4c8ca' : '#a5bcc0', x, rCy + rnY * 0.088, rCzF + rnZ * 0.088, 0, rAng, 0);
  }
  // patched sheets (slightly proud, tinted, rivets)
  const onSlope = (x, s, off) => { const z = ridgeZ + 0.9178 * s, y = RY - 0.398 * s; return [x, y + rnY * off, z + rnZ * off]; };
  {
    const p1 = onSlope(-4.4, 1.3, 0.105);
    toon.box(0.7, 0.022, 0.86, '#e7dcc0', p1[0], p1[1], p1[2], 0, rAng, 0);
    for (const dx of [-0.3, 0.3]) for (const ds of [-0.38, 0.38]) { const q = onSlope(-4.4 + dx, 1.3 + ds, 0.13); toon.sphere(0.02, '#8d8a76', q[0], q[1], q[2], { seg: 6 }); }
    const p2 = onSlope(-6.45, 1.5, 0.105);
    toon.box(0.78, 0.022, 0.76, '#6f96a0', p2[0], p2[1], p2[2], 0, rAng, 0);
    for (const dx of [-0.34, 0.34]) for (const ds of [-0.33, 0.33]) { const q = onSlope(-6.45 + dx, 1.5 + ds, 0.13); toon.sphere(0.02, '#cfd7d2', q[0], q[1], q[2], { seg: 6 }); }
  }
  // ridge cap, seam rings and the +X ridge-end ornament
  toon.cylBetween([roofX0 - 0.02, RY + 0.05, ridgeZ], [roofX1 + 0.01, RY + 0.05, ridgeZ], 0.082, 0.082, '#8ba6ae', { seg: 10 });
  for (const x of [-6.85, -5.9, -4.95, -4.0]) toon.cylBetween([x - 0.03, RY + 0.05, ridgeZ], [x + 0.03, RY + 0.05, ridgeZ], 0.09, 0.09, '#7795a1', { seg: 10 });
  toon.rbox(0.11, 0.19, 0.28, 0.035, '#73919d', roofX1 + 0.025, RY + 0.07, ridgeZ, 0, 0, 0, { seg: 2 });
  toon.rbox(0.085, 0.11, 0.2, 0.028, '#dcc49c', roofX1 + 0.075, RY + 0.085, ridgeZ, 0, 0, 0.28, { seg: 2 });
  // cream bargeboards along the two sloping gable edges on the +X face
  for (const side of [1, -1]) {
    const rz = side === 1 ? rCzF : rCzB;
    toon.box(0.055, 0.12, rLen - 0.02, '#d9c19a', roofX1 + 0.04, rCy - 0.045, rz, 0, side * rAng, 0);
    toon.box(0.06, 0.035, rLen - 0.02, '#b99a70', roofX1 + 0.045, rCy - 0.108, rz, 0, side * rAng, 0);
  }
  // little exposed rafter ends peeking under the +Z eave
  for (let x = -7.15; x < -3.6; x += 0.44) toon.box(0.065, 0.07, 0.22, '#c9a676', x, 2.68, -5.38);

  /* ---------- 4 · hero roller shutter ---------- */
  // guide rails
  for (const gz of [-8.33, -6.12]) {
    toon.box(0.1, 2.03, 0.085, '#5f7d86', -3.495, 1.03, gz);
    toon.box(0.012, 1.95, 0.024, '#2c434a', -3.44, 1.01, gz);
    toon.box(0.115, 0.09, 0.1, '#4d6b74', -3.49, 0.04, gz);
    for (const by of [0.35, 0.95, 1.6]) toon.sphere(0.017, '#aab8b6', -3.435, by, gz + 0.028, { seg: 6 });
  }
  // roller housing
  toon.box(0.17, 0.2, 2.46, '#a9bcc0', -3.47, 2.085, -7.225);
  toon.box(0.18, 0.03, 2.48, '#8da6ad', -3.47, 2.0, -7.225);
  for (const ez of [-8.44, -6.01]) toon.box(0.2, 0.24, 0.065, '#58757e', -3.468, 2.085, ez);
  toon.box(0.02, 0.03, 2.2, '#7b989f', -3.382, 2.16, -7.225);
  // little motor / control box on the left guide
  toon.rbox(0.085, 0.2, 0.14, 0.02, '#d7cfb6', -3.475, 1.46, -5.98, 0, 0, 0, { seg: 2 });
  toon.cyl(0.028, 0.028, 0.03, '#cf5c43', -3.425, 1.51, -5.98, { seg: 12, rot: [0, 0, PI / 2] });
  toon.cyl(0.028, 0.028, 0.03, '#6fa67a', -3.425, 1.42, -5.98, { seg: 12, rot: [0, 0, PI / 2] });
  // slats (bottom at 1.24 → top 1.99) — a couple slightly bent
  const slatCols = ['#cbd4cf', '#b9c7c5', '#cfd6cf', '#c2cfcb', '#b8a78f', '#c7d1cc', '#bccac8'];
  const slatTilt = [0, 0.018, -0.03, 0.012, 0.04, -0.016, 0.008];
  const slatDx = [0, 0.006, -0.012, 0.004, 0.02, -0.008, 0];
  for (let i = 0; i < 7; i++) {
    const sy = 1.24 + 0.052 + i * 0.1035;
    toon.box(0.046, 0.1, 2.11, slatCols[i], -3.588 + slatDx[i], sy, -7.225, 0, slatTilt[i], 0);
    // lower lip highlight per slat
    toon.box(0.012, 0.018, 2.08, '#e7ebe2', -3.559 + slatDx[i], sy - 0.036, -7.225, 0, slatTilt[i], 0);
  }
  for (let i = 0; i < 6; i++) {
    const gy = 1.24 + 0.102 + i * 0.1035;
    toon.box(0.014, 0.014, 2.1, '#61787e', -3.556, gy, -7.225);
  }
  // bottom rail (faded safety yellow) + rubber seal
  toon.box(0.065, 0.078, 2.135, '#d8b25c', -3.572, 1.203, -7.225, 0, 0.012, 0.004);
  toon.box(0.03, 0.03, 2.125, '#3d5359', -3.565, 1.158, -7.225);
  toon.box(0.012, 0.05, 2.12, '#e8d28f', -3.537, 1.21, -7.225);
  // handle + padlock
  toon.cylBetween([-3.535, 1.15, -7.44], [-3.535, 1.15, -7.02], 0.02, 0.02, '#3b5259', { seg: 8 });
  for (const hz of [-7.44, -7.02]) { toon.box(0.055, 0.05, 0.035, '#4b646b', -3.55, 1.16, hz); toon.cyl(0.024, 0.024, 0.03, '#4b646b', -3.51, 1.15, hz, { seg: 8, rot: [0, 0, PI / 2] }); }
  toon.rbox(0.07, 0.085, 0.036, 0.014, '#c9a558', -3.495, 1.085, -7.225, 0, 0, 0, { seg: 2 });
  toon.torus(0.032, 0.011, '#8e8f8a', -3.497, 1.14, -7.225, { rot: [0, PI / 2, 0], arc: PI, tubularSeg: 5, radialSeg: 12 });
  // pull chain (brass) hanging from the bottom rail on the screen-left side
  {
    let cy = 1.17;
    for (let i = 0; i < 8; i++) {
      toon.torus(0.022, 0.0065, i % 2 ? '#c9ae6a' : '#d8c07f', -3.51, cy, -6.44, { rot: [0, 0, i % 2 ? PI / 2 : 0], tubularSeg: 5, radialSeg: 10 });
      cy -= 0.038;
    }
    toon.rbox(0.05, 0.075, 0.035, 0.016, '#c9a558', -3.51, cy - 0.03, -6.44, 0, 0, 0, { seg: 2 });
  }
  // rust patches on shutter (atlas decals)
  decals.wallX(-3.548, 1.52, -8.12, 0.56, 0.7, 3, 0.2);
  decals.wallX(-3.548, 1.3, -6.36, 0.36, 0.5, 3, -0.3);
  decals.wallX(-3.548, 1.72, -6.85, 0.5, 0.5, 0, 0);

  /* ---------- 5 · high windows (warm, sun-side +Z and gable +X) ---------- */
  // +X high window: z -8.05..-6.42, y 2.2..2.48
  {
    const wy0 = 2.2, wy1 = 2.48, wz0 = -8.05, wz1 = -6.42;
    warmGlass.box(0.03, 0.28, 1.63, '#f7d896', x1 - 0.01, 2.34, -7.235);
    // subtle gradient: lighter top strip
    warmGlass.box(0.012, 0.11, 1.6, '#fff1c8', x1 + 0.008, 2.4, -7.235);
    // frame
    const fr = '#38646e';
    toon.box(0.07, 0.06, 1.73, fr, x1 + 0.02, wy0 - 0.01, -7.235);
    toon.box(0.07, 0.06, 1.73, fr, x1 + 0.02, wy1 + 0.01, -7.235);
    toon.box(0.07, 0.36, 0.07, fr, x1 + 0.02, 2.34, wz0 - 0.015);
    toon.box(0.07, 0.36, 0.07, fr, x1 + 0.02, 2.34, wz1 + 0.015);
    for (const mz of [-7.51, -6.97]) toon.box(0.05, 0.28, 0.045, fr, x1 + 0.03, 2.34, mz);
    toon.box(0.035, 0.022, 1.6, '#d9c7a2', x1 + 0.055, 2.3, -7.235, 0, 0.012, 0);
    toon.box(0.1, 0.045, 1.78, '#d9c7a2', x1 + 0.05, wy0 - 0.055, -7.235);
  }
  // +Z high window: x -7.0..-6.3, y 1.68..2.34
  {
    const wx0 = -7.0, wx1 = -6.3, wy0 = 1.68, wy1 = 2.34;
    warmGlass.box(0.70, 0.28, 0.03, '#f6d38d', -6.65, 1.96, z1 - 0.012);
    warmGlass.box(0.70, 0.12, 0.012, '#fff0c4', -6.65, 2.0, z1 + 0.012);
    const fr = '#38646e';
    toon.box(0.80, 0.06, 0.08, fr, -6.65, wy0 - 0.01, z1 + 0.02);
    toon.box(0.80, 0.06, 0.08, fr, -6.65, wy1 + 0.01, z1 + 0.02);
    toon.box(0.07, 0.74, 0.08, fr, wx0 - 0.02, 2.01, z1 + 0.02);
    toon.box(0.07, 0.74, 0.08, fr, wx1 + 0.02, 2.01, z1 + 0.02);
    for (const mx of [-6.77, -6.53]) toon.box(0.04, 0.62, 0.055, fr, mx, 2.01, z1 + 0.028);
    toon.box(0.66, 0.02, 0.035, '#d9c7a2', -6.65, 1.98, z1 + 0.05);
    // little sill + drip ledge
    toon.box(0.9, 0.055, 0.13, '#dcc9a4', -6.65, wy0 - 0.075, z1 + 0.06);
    toon.box(0.8, 0.045, 0.07, '#b99c70', -6.65, wy0 - 0.12, z1 + 0.045);
  }

  /* ---------- 6 · side hatch + counter + awning ---------- */
  {
    const hx0 = -6.2, hx1 = -4.25, hy0 = 0.86, hy1 = 2.46;
    const teal = '#3b6f7a', tealD = '#2c5761';
    // jambs & lintel
    toon.box(0.075, hy1 - hy0 + 0.04, 0.085, teal, hx0 - 0.028, (hy0 + hy1) / 2, z1 + 0.03);
    toon.box(0.075, hy1 - hy0 + 0.04, 0.085, teal, hx1 + 0.028, (hy0 + hy1) / 2, z1 + 0.03);
    toon.box(hx1 - hx0 + 0.2, 0.08, 0.11, tealD, (hx0 + hx1) / 2, hy1 + 0.04, z1 + 0.035);
    // inner reveal trim (bright cream/wood)
    toon.box(hx1 - hx0, 0.05, 0.1, '#e4d3ad', (hx0 + hx1) / 2, hy0 - 0.03, z1 - 0.02);
    // wooden counter
    toon.box(hx1 - hx0 + 0.36, 0.085, 0.42, '#c99e6a', (hx0 + hx1) / 2, 0.875, z1 + 0.03);
    toon.box(hx1 - hx0 + 0.4, 0.03, 0.46, '#e0bd8a', (hx0 + hx1) / 2, 0.928, z1 + 0.04);
    toon.box(hx1 - hx0 + 0.3, 0.05, 0.08, '#a67c4f', (hx0 + hx1) / 2, 0.812, z1 + 0.2);
    // corbels
    for (const bx of [hx0 + 0.22, hx1 - 0.22]) {
      toon.box(0.075, 0.26, 0.075, '#b48a5b', bx, 0.72, z1 + 0.19);
      toon.box(0.07, 0.075, 0.27, '#b48a5b', bx, 0.61, z1 + 0.075, 0);
      toon.box(0.07, 0.07, 0.28, '#a67c4f', bx, 0.68, z1 + 0.1, 0.0, 0.72, 0);
    }
    // counter props: clipboard, brass bell, two enamel mugs
    toon.rbox(0.26, 0.02, 0.34, 0.012, '#b98a5d', -6.02, 0.953, z1 + 0.03, 0.12, 0, 0, { seg: 1 });
    toon.box(0.22, 0.012, 0.29, '#f6f0dd', -6.02, 0.968, z1 + 0.03, 0.12);
    for (let i = 0; i < 4; i++) toon.box(0.14 - i * 0.015, 0.004, 0.012, '#7e979a', -6.03, 0.976, z1 + 0.03 + (i - 1.5) * 0.05, 0.12);
    toon.box(0.05, 0.03, 0.12, '#a9b3ae', -6.02, 0.972, z1 + 0.15, 0.12);
    // pencil
    toon.cylBetween([-5.84, 0.962, z1 + 0.02], [-5.72, 0.962, z1 + 0.08], 0.009, 0.009, '#e3b54d', { seg: 6 });
    // bell
    toon.hemisphere(0.055, '#d9b25c', -4.46, 0.955, z1 + 0.02, { seg: 12 });
    toon.cyl(0.062, 0.062, 0.018, '#b88e42', -4.46, 0.955, z1 + 0.02, { seg: 12 });
    toon.sphere(0.02, '#8d6a2c', -4.46, 1.02, z1 + 0.02, { seg: 8 });
    toon.box(0.11, 0.022, 0.14, '#a67c4f', -4.46, 0.948, z1 + 0.02);
    // mugs
    for (const [mx, mz, mc] of [[-4.7, z1 + 0.04, '#f7f1df'], [-4.62, z1 + 0.14, '#5b9aa4']]) {
      toon.cyl(0.052, 0.046, 0.095, mc, mx, 0.995, mz, { seg: 12 });
      toon.cyl(0.043, 0.043, 0.01, '#3a4b50', mx, 1.043, mz, { seg: 12 });
      toon.torus(0.034, 0.011, mc, mx + 0.055, 0.995, mz, { rot: [0, 0, 0.2], arc: PI, tubularSeg: 5, radialSeg: 10 });
    }
    // hatch trim in the wall reveal (jambs close the wall thickness)
    toon.box(0.06, hy1 - hy0, 0.115, '#3b6f7a', hx0 + 0.03, (hy0 + hy1) / 2, z1 - 0.06);
    toon.box(0.06, hy1 - hy0, 0.115, '#3b6f7a', hx1 - 0.03, (hy0 + hy1) / 2, z1 - 0.06);
    // faded painted '荷受' mark under the hatch (drawn into a tiny canvas decal later)
  }

  /* ---------- 7 · signboards, posters, plaque, life ring, lamp ---------- */
  // main gable sign
  {
    toon.box(0.075, 0.5, 2.88, '#8d6a4a', -3.475, 2.775, -7.22);
    toon.box(0.035, 0.085, 2.92, '#2f5d67', -3.452, 3.005, -7.22);
    toon.box(0.035, 0.085, 2.92, '#2f5d67', -3.452, 2.545, -7.22);
    for (const bz of [-8.42, -6.02]) toon.box(0.12, 0.07, 0.1, '#8d6a4a', -3.5, 2.9, bz);
    for (const bz of [-8.6, -5.84]) for (const by of [2.59, 2.96]) toon.sphere(0.022, '#d8b66b', -3.41, by, bz, { seg: 6 });
  }
  addTexPlane(group, kit.tex.whMainSign, 2.76, 0.4025, -3.424, 2.775, -7.22, PI / 2);

  // vertical '漁協倉庫' board on the right pier
  {
    toon.box(0.055, 1.14, 0.33, '#8d6a4a', -3.455, 1.74, -9.13);
    for (const by of [2.25, 1.22]) { toon.box(0.07, 0.045, 0.24, '#d8b66b', -3.43, by, -9.13); }
    toon.box(0.03, 0.035, 0.05, '#4c666d', -3.5, 2.34, -9.13);
  }
  addTexPlane(group, kit.tex.whSideSign, 0.27, 1.08, -3.418, 1.74, -9.13, PI / 2);

  // safety poster on the left (+X) pier
  {
    toon.box(0.03, 0.58, 0.44, '#b89a70', -3.505, 1.46, -5.82);
  }
  addTexPlane(group, kit.tex.whSafety, 0.4, 0.535, -3.487, 1.46, -5.82, PI / 2);
  // tape corners
  toon.box(0.012, 0.055, 0.13, '#e5d7ab', -3.482, 1.72, -5.98, 0, 0, 0.35);
  toon.box(0.012, 0.055, 0.13, '#e5d7ab', -3.482, 1.72, -5.66, 0, 0, -0.35);

  // round enamel plaque on the right pier
  {
    const tex = kit.tex.whPlaque;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.25, 36), mat);
    m.position.set(-3.5, 1.74, -8.68); m.rotation.y = PI / 2; m.renderOrder = 1; m.userData.noOutline = true;
    group.add(m);
    toon.torus(0.25, 0.018, '#2b5c68', -3.512, 1.74, -8.68, { rot: [0, PI / 2, 0], tubularSeg: 7, radialSeg: 28 });
  }

  // life ring on the +Z right pier (facing +Z)
  {
    const lx = -3.9, ly = 1.58, lz = z1 + 0.085;
    toon.torus(0.205, 0.062, '#f6efd9', lx, ly, lz, { tubularSeg: 10, radialSeg: 26 });
    for (let i = 0; i < 4; i++) {
      const a0 = i * PI / 2 + 0.16, arc = PI / 2 - 0.32;
      toon.torus(0.205, 0.064, i % 2 ? '#f0efe2' : '#ee7a4c', lx, ly, lz + 0.003, { tubularSeg: 10, radialSeg: 28, arc, rot: [0, 0, a0] });
    }
    // grab ropes
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 2 + PI / 4;
      toon.torus(0.278, 0.015, '#d9c9a0', lx + COS(a) * 0.27, ly + SIN(a) * 0.27, lz + 0.01, { tubularSeg: 6, radialSeg: 10, arc: PI * 0.6, rot: [0, 0, a - 0.9] });
    }
    toon.box(0.06, 0.1, 0.045, '#4e6a72', lx, ly + 0.31, z1 + 0.04);
    toon.cyl(0.016, 0.016, 0.09, '#4e6a72', lx, ly + 0.26, lz + 0.02, { seg: 8, rot: [0.35, 0, 0] });
  }

  // gooseneck wall lamp on the +X left pier
  {
    const lx = -3.27, ly = 2.34, lz = -5.82;
    toon.box(0.05, 0.15, 0.11, '#426a74', -3.535, 2.44, lz);
    toon.tube([[-3.53, 2.44, lz], [-3.44, 2.52, lz], [-3.32, 2.52, lz], [-3.26, 2.44, lz], [-3.26, 2.4, lz]], 0.022, '#426a74', { segments: 14, radial: 6 });
    toon.cyl(0.055, 0.135, 0.15, '#3f7c88', lx, 2.33, lz, { seg: 14, open: true });
    toon.cyl(0.138, 0.138, 0.02, '#e8d6a8', lx, 2.255, lz, { seg: 14 });
    glowB.cyl(0.12, 0.12, 0.012, '#ffe8b0', lx, 2.243, lz, { seg: 14 });
    glowB.sphere(0.045, '#fff4cf', lx, 2.22, lz, { seg: 10 });
    addGlowSprite(group, glowTex, lx + 0.02, 2.22, lz + 0.02, 0.68, '#ffd58a', 0.55);
  }

  /* ---------- 8 · rain gutter + downpipe ---------- */
  {
    toon.cylBetween([-7.36, 2.645, -5.24], [-3.48, 2.645, -5.24], 0.058, 0.058, '#92abb0', { seg: 10 });
    for (const gx of [-7.0, -6.1, -5.2, -4.3, -3.62]) {
      toon.box(0.05, 0.065, 0.12, '#5f7b83', gx, 2.70, -5.30);
      toon.box(0.045, 0.025, 0.12, '#5f7b83', gx, 2.70, -5.235);
    }
    toon.cyl(0.066, 0.066, 0.022, '#7a969d', -3.475, 2.645, -5.24, { seg: 10, rot: [0, 0, PI / 2] });
    toon.cyl(0.066, 0.066, 0.022, '#7a969d', -7.365, 2.645, -5.24, { seg: 10, rot: [0, 0, PI / 2] });
    // elbow from the gutter end into the vertical pipe at the corner
    toon.tube([[-3.47, 2.645, -5.24], [-3.44, 2.56, -5.28], [-3.4, 2.4, -5.31], [-3.4, 2.3, -5.31]], 0.05, '#9bb3b8', { segments: 12, radial: 8 });
    toon.cylBetween([-3.4, 2.34, -5.31], [-3.4, 0.24, -5.31], 0.05, 0.05, '#9bb3b8', { seg: 10 });
    for (const by of [1.98, 1.2, 0.46]) { toon.box(0.13, 0.05, 0.075, '#5f7b83', -3.46, by, -5.31); toon.cyl(0.058, 0.058, 0.03, '#658188', -3.4, by, -5.31, { seg: 10 }); }
    toon.cylBetween([-3.4, 0.24, -5.31], [-3.31, 0.12, -5.27], 0.052, 0.056, '#8ea8ae', { seg: 10 });
    toon.box(0.16, 0.05, 0.16, '#aab9b3', -3.24, 0.05, -5.23);
    for (const by of [1.62, 0.86]) toon.cyl(0.057, 0.057, 0.035, '#7f9ca3', -3.4, by, -5.31, { seg: 10 });
  }

  /* ---------- 9 · WAREHOUSE INTERIOR ---------- */
  // wet concrete floor
  inner.box(3.46, 0.06, 3.86, '#9db3b0', -5.4, 0.03, -7.5);
  inner.plane(3.4, 0.86, '#a9bfbb', -5.4, 0.066, -8.55, { rot: [-PI / 2, 0, 0] });
  inner.plane(3.4, 0.8, '#94aba9', -5.4, 0.067, -6.5, { rot: [-PI / 2, 0, 0] });
  for (const fx of [-5.35, -4.45, -6.3]) inner.box(0.014, 0.006, 3.8, '#849b99', fx, 0.064, -7.5);
  for (const fz of [-6.6, -7.9, -8.9]) inner.box(3.4, 0.006, 0.014, '#849b99', -5.4, 0.064, fz);

  // --- blackboard on the -X wall (z -8.1..-6.75, y 0.525..1.375)
  {
    const bx = -7.105, by = 0.95, bz = -7.425;
    toon.box(0.06, 0.95, 1.45, '#8a6544', -7.115, by, bz);
    toon.box(0.05, 0.07, 1.47, '#b08556', -7.085, by + 0.445, bz);
    toon.box(0.05, 0.07, 1.47, '#b08556', -7.085, by - 0.445, bz);
    toon.box(0.05, 0.97, 0.07, '#b08556', -7.085, by, bz - 0.71);
    toon.box(0.05, 0.97, 0.07, '#b08556', -7.085, by, bz + 0.71);
    // chalk tray
    toon.box(0.11, 0.035, 1.42, '#a67c4f', -7.055, 0.435, bz);
    toon.box(0.03, 0.05, 1.42, '#8a6544', -7.005, 0.458, bz);
    // eraser + chalk sticks
    toon.rbox(0.1, 0.04, 0.05, 0.012, '#5c6c6d', -7.05, 0.472, bz + 0.35, 0.1, 0, 0, { seg: 1 });
    toon.rbox(0.1, 0.018, 0.05, 0.008, '#e9e2cc', -7.05, 0.493, bz + 0.35, 0.1, 0, 0, { seg: 1 });
    for (const [cz2, col] of [[-0.22, '#f6f2e2'], [-0.3, '#f6f2e2'], [-0.38, '#f3d377']]) toon.cylBetween([-7.035, 0.462, bz + cz2], [-7.005, 0.462, bz + cz2 + 0.09], 0.012, 0.012, col, { seg: 6 });
    // tiny picture light above the board
    toon.tube([[-7.1, 1.62, bz - 0.25], [-7.05, 1.66, bz - 0.1], [-7.03, 1.62, bz]], 0.014, '#c9a558', { segments: 8, radial: 6 });
    toon.cyl(0.03, 0.06, 0.07, '#3f7c88', -7.02, 1.58, bz + 0.02, { seg: 10, rot: [0.5, 0, 0] });
    glowB.sphere(0.026, '#fff0c2', -7.0, 1.53, bz + 0.02, { seg: 8 });
  }
  addTexPlane(group, kit.tex.whBoard, 1.35, 0.85, -7.078, 0.95, -7.425, PI / 2, { toneMapped: true });

  // --- peg rail + hanging rubber boots + net bag (right of the board)
  {
    const px = -7.13;
    toon.box(0.055, 0.1, 0.74, '#a67c4f', px + 0.03, 1.22, -8.64);
    toon.box(0.065, 0.035, 0.78, '#c79d6a', px + 0.04, 1.265, -8.64);
    for (const pz of [-8.94, -8.78, -8.62, -8.46, -8.34]) {
      toon.cyl(0.035, 0.026, 0.085, '#c9a558', px + 0.085, 1.23, pz, { seg: 8, rot: [0, 0, PI / 2] });
      toon.sphere(0.02, '#8b6938', px + 0.13, 1.23, pz, { seg: 6 });
    }
    hangBoot(inner, px, 1.21, -8.47, '#2f6572', '#e9dfc6', '#eee8d8');
    hangBoot(inner, px, 1.21, -8.6, '#2f6572', '#e9dfc6', '#eee8d8');
    hangBoot(inner, px, 1.21, -8.79, '#dcae52', '#f4ead1', '#e5dece');
    hangBoot(inner, px, 1.21, -8.92, '#dcae52', '#f4ead1', '#e5dece');
  }

  // --- shelf at the back-left corner of the -X wall (z -9.44..-8.98)
  {
    const sx0 = -7.1, sx1 = -6.8, szA = -9.44, szB = -8.99;
    for (const sz of [szA + 0.025, szB - 0.025]) {
      toon.box(0.045, 1.08, 0.06, '#9b7650', (sx0 + sx1) / 2, 0.6, sz);
    }
    for (const sy of [0.3, 0.64, 0.99]) {
      toon.box(sx1 - sx0 + 0.04, 0.04, szB - szA, '#c79d6a', (sx0 + sx1) / 2 + 0.01, sy, (szA + szB) / 2);
      toon.box(0.03, 0.05, szB - szA, '#a67c4f', sx1 + 0.02, sy - 0.01, (szA + szB) / 2);
    }
    // shelf contents
    ropeCoil(inner, -6.93, 1.015, -9.22, 0.095, '#dcc79c', 3);
    inner.sphere(0.085, '#52b0b3', -6.93, 1.11, -9.1, { seg: 14, rings: 10 });
    inner.cyl(0.088, 0.088, 0.035, '#f2ead2', -6.93, 1.11, -9.1, { seg: 14, rot: [0.3, 0, 0.2] });
    inner.cyl(0.03, 0.03, 0.11, '#c9a558', -6.93, 1.22, -9.1, { seg: 8 });
    // middle shelf: glass floats + tin
    floatBall(inner, -6.94, 0.775, -9.3, 0.085, '#6fc2c2', '#e9f1dd');
    floatBall(inner, -6.95, 0.76, -9.11, 0.075, '#ef8b62', '#f7ecd2');
    inner.rbox(0.16, 0.17, 0.2, 0.02, '#cfd6cf', -6.93, 0.755, -9.0 + 0.11, 0, 0, 0, { seg: 1 });
    // bottom shelf: small basket + cloth
    inner.rbox(0.22, 0.14, 0.3, 0.03, '#c9a26c', -6.94, 0.4, -9.2, 0, 0, 0, { seg: 1 });
    inner.box(0.2, 0.04, 0.26, '#e7dcc0', -6.94, 0.48, -9.2);
    // buckets on the floor by the shelf
    bucket(inner, -6.74, 0.065, -8.93, '#d8b25c', 0.105, 0.22, '#9b8a62');
    bucket(inner, -6.9, 0.065, -9.33, '#6aa7b7', 0.1, 0.21, '#3f7c88');
    // a mop leaning into the corner
    inner.cylBetween([-6.66, 0.05, -9.4], [-6.84, 1.18, -9.36], 0.018, 0.018, '#c9a26c', { seg: 7 });
    inner.rbox(0.12, 0.1, 0.1, 0.03, '#e3d8bd', -6.655, 0.08, -9.4, 0.3, 0, 0.2, { seg: 1 });
  }

  // --- chest freezer (white/blue, frosted) front-left interior corner
  {
    const fx = -6.72, fz = -6.36;
    inner.rbox(0.72, 0.74, 0.6, 0.06, '#f3f1e7', fx, 0.45, fz, 0, 0, 0, { seg: 2 });
    inner.rbox(0.735, 0.14, 0.615, 0.035, '#6ba8c2', fx, 0.735, fz, 0, 0, 0, { seg: 2 });
    inner.rbox(0.76, 0.105, 0.64, 0.045, '#f7f6ee', fx, 0.875, fz, 0, 0, 0, { seg: 2 });
    inner.box(0.775, 0.02, 0.65, '#6ba8c2', fx, 0.845, fz);
    // handle + latch on +X face
    inner.cylBetween([-6.355, 0.775, fz - 0.13], [-6.355, 0.775, fz + 0.13], 0.022, 0.022, '#3c6d86', { seg: 8 });
    inner.rbox(0.05, 0.075, 0.11, 0.014, '#4f88a2', -6.35, 0.735, fz, 0, 0, 0, { seg: 1 });
    // little vent grille & feet
    for (let i = 0; i < 3; i++) inner.box(0.014, 0.024, 0.15, '#8fa9ae', -6.357, 0.25 + i * 0.04, fz + 0.02);
    for (const fx2 of [-0.29, 0.29]) for (const fz2 of [-0.23, 0.23]) inner.rbox(0.06, 0.08, 0.06, 0.012, '#5f7378', fx + fx2, 0.105, fz + fz2, 0, 0, 0, { seg: 1 });
    // frost top decal + brand sticker on the front
    addTexPlane(group, kit.tex.whFrost, 0.62, 0.5, fx + 0.005, 0.937, fz, 0, { rx: -PI / 2, alpha: true, renderOrder: 3 });
  }
  addTexPlane(group, kit.tex.whSticker, 0.2, 0.2, -6.352, 0.46, -6.48, PI / 2, { alpha: true, renderOrder: 3 });

  // --- low pallet with fish boxes under the blackboard (along -X wall)
  {
    inner.box(0.56, 0.07, 1.55, '#b48a5b', -6.82, 0.1, -7.58);
    for (const pz of [-8.25, -7.58, -6.92]) inner.box(0.58, 0.025, 0.07, '#9b7650', -6.82, 0.145, pz);
    // boxes on the pallet
    fishBox(inner, -6.82, 0.16, -8.05, 0.04);
    fishBox(inner, -6.82, 0.16, -7.62, -0.03, { color: '#eae5d4' });
    fishBox(inner, -6.82, 0.45, -7.84, 0.09, { color: '#f6f2e4' });
    blueCrate(inner, -6.82, 0.16, -7.2, 0.02);
    blueCrate(inner, -6.82, 0.445, -7.2, -0.06, { color: '#3788bd' });
    ropeCoil(inner, -6.82, 0.75, -7.05, 0.1, '#dcc79c', 2);
    addFish(inner, -6.82, 0.6, -7.2, 0.4, 0.2, '#a9c6d4');
  }

  // --- hanging glass-float garland (gently sways) → built around a pivot near the ceiling
  {
    const pivot = new THREE.Vector3(-5.55, 2.66, -7.5);
    const sb = new Batch(kit.toonMat, { name: 'wh-hanging-floats' });
    const floats = [
      { dz: 0.52, drop: 0.84, r: 0.095, a: '#3fa9ae', b: '#f2edd8' },
      { dz: 0.12, drop: 0.98, r: 0.105, a: '#e8d08f', b: '#d97d52' },
      { dz: -0.32, drop: 0.78, r: 0.088, a: '#e6744a', b: '#f6ecd4' },
    ];
    for (const f of floats) {
      const lx = 0.02 * f.dz, ly = -f.drop, lz = f.dz;
      sb.cylBetween([lx, 0, lz], [lx, ly + f.r, lz], 0.009, 0.009, '#6d7c72', { seg: 6 });
      sb.sphere(f.r, f.a, lx, ly, lz, { seg: 16, rings: 12 });
      sb.cyl(f.r * 1.01, f.r * 1.01, f.r * 0.62, f.b, lx, ly, lz, { seg: 16, rot: [0.2, 0, 0.4] });
      sb.cyl(f.r * 0.28, f.r * 0.22, f.r * 0.3, '#b98a5d', lx, ly + f.r * 1.02, lz, { seg: 8 });
      sb.sphere(f.r * 0.22, '#ffffff', lx - f.r * 0.36, ly + f.r * 0.42, lz + f.r * 0.62, { seg: 8 });
    }
    // rope swag from which the strings hang
    sb.tube([[0, 0.02, -0.62], [0, -0.16, -0.3], [0.02, -0.24, 0.1], [0, -0.2, 0.4], [0, 0.02, 0.68]], 0.014, '#b9a37a', { segments: 18, radial: 5 });
    const m = sb.into(group);
    m.position.copy(pivot);
    state.sway.push({ mesh: m, phase: 0.7, ax: 0.035, az: 0.045 });
    // add the strings' second benefit: they read as a hanging charm
  }

  // --- warm industrial pendant on a drop cord near the hatch (swings gently)
  {
    const pivot = new THREE.Vector3(-5.95, 2.65, -7.62);
    const pb = new Batch(kit.toonMat, { name: 'wh-pendant' });
    const drop = 0.93;
    pb.cylBetween([0, 0, 0], [0, -drop, 0], 0.014, 0.014, '#394e53', { seg: 6 });
    pb.cyl(0.045, 0.17, 0.2, '#3f7f8a', 0, -drop - 0.1, 0, { seg: 16, open: true });
    pb.cyl(0.175, 0.175, 0.025, '#2f5f69', 0, -drop - 0.01, 0, { seg: 16 });
    pb.cyl(0.055, 0.055, 0.055, '#3a5157', 0, -drop + 0.02, 0, { seg: 10 });
    const pm = pb.into(group); pm.position.copy(pivot);
    const gb = new Batch(kit.glassWarmMat, { name: 'wh-pendant-bulb', castShadow: false, receiveShadow: false, noOutline: true });
    gb.cyl(0.155, 0.155, 0.016, '#ffe9b6', 0, -drop - 0.195, 0, { seg: 16 });
    gb.sphere(0.058, '#fff6d8', 0, -drop - 0.22, 0, { seg: 12 });
    const gm = gb.into(pm);
    const sp = addGlowSprite(pm, glowTex, 0, -drop - 0.22, 0, 0.95, '#ffd08a', 0.6);
    state.sway.push({ mesh: pm, phase: 2.1, ax: 0.03, az: 0.035 });
    lightPositions.push({ x: pivot.x, y: pivot.y - drop - 0.22, z: pivot.z });
    state.whPendantGlow = sp;
  }

  // --- front-door still life: stacks, scale, open fish box, puddle, ice
  {
    // Stack A (tall, screen-left): 2 white boxes + blue crate with a fish tail
    const ax = -4.15, az = -6.68, ar = -0.1;
    fishBox(inner, ax, 0.06, az, ar);
    fishBox(inner, ax + 0.015, 0.352, az - 0.015, ar + 0.09, { color: '#f5f1e3' });
    blueCrate(inner, ax - 0.01, 0.645, az + 0.01, ar - 0.08);
    addFish(inner, ax + 0.08, 0.96, az - 0.08, 0.5, 0.26, '#9fc1d1', { dark: '#4d7890' });
    addFish(inner, ax + 0.02, 0.94, az + 0.13, -0.4, 0.23, '#b7d2dc', { dark: '#5a8499' });
    for (const [ix, iz, s] of [[0.16, -0.02, 0.08], [-0.1, 0.1, 0.075], [0.04, 0.12, 0.065], [-0.16, -0.08, 0.07]]) addIce(iceB, ax + ix, 0.93, az + iz, s, ix * 9, 0.2, 0.1, '#e6f9fd');
    // label on the stack
    addTexPlane(group, kit.tex.whBoxLabel, 0.3, 0.105, ax + 0.325, 0.49, az - 0.02, PI / 2 - 0.02, { alpha: true, renderOrder: 3 });

    // Box C: single white box with ice on top, slightly angled
    fishBox(inner, -4.72, 0.06, -6.96, 0.28);
    for (const [ix, iz, s] of [[0.05, -0.04, 0.07], [-0.1, 0.05, 0.06], [0.12, 0.08, 0.055]]) addIce(iceB, -4.72 + ix, 0.38, -6.96 + iz, s, ix * 7, 0.15, -0.1, '#d9f4fa');

    // Stack B (right, low, open fish box with catch): blue crate + open white fish box
    const bx = -4.46, bz = -8.03, br = 0.06;
    blueCrate(inner, bx, 0.06, bz, br);
    fishBox(inner, bx, 0.325, bz, br, { color: '#f4f0e2' });
    // open top: torn lid lip + dark interior with fish and ice
    inner.plane(0.5, 0.32, '#3f5d66', bx, 0.608, bz, { rot: [-PI / 2, br, 0] });
    addFish(inner, bx + 0.03, 0.635, bz - 0.07, 0.3, 0.28, '#9dbfd0', { dark: '#4a7590' });
    addFish(inner, bx - 0.05, 0.64, bz + 0.06, 0.16, 0.27, '#b5d0da', { dark: '#557f97' });
    addFish(inner, bx + 0.08, 0.655, bz + 0.04, 0.52, 0.25, '#c3d9dd', { dark: '#5e889d' });
    for (const [ix, iz, s] of [[-0.14, -0.1, 0.07], [0.15, 0.1, 0.075], [0.02, -0.12, 0.06], [-0.1, 0.11, 0.06], [0.19, -0.08, 0.055]]) addIce(iceB, bx + ix, 0.67, bz + iz, s, ix * 8, 0.2, 0, '#e7fafe');
    // leaning lid against the box
    inner.rbox(0.6, 0.035, 0.42, 0.02, '#fbf8ec', bx + 0.2, 0.52, bz + 0.28, 0.4, 0, 1.0, { seg: 1 });
    addTexPlane(group, kit.tex.whBoxLabel, 0.28, 0.098, bx + 0.302, 0.48, bz + 0.0, PI / 2 + br, { alpha: true, renderOrder: 3 });

    // Platform scale just inside the threshold on the screen-right side
    {
      const sx = -3.95, sz = -7.66;
      inner.rbox(0.48, 0.06, 0.4, 0.02, '#56767f', sx, 0.1, sz, 0, 0, 0, { seg: 1 });
      inner.rbox(0.455, 0.05, 0.37, 0.018, '#c9d4d1', sx, 0.155, sz, 0, 0, 0, { seg: 2 });
      inner.rbox(0.42, 0.014, 0.34, 0.006, '#aebfbd', sx, 0.186, sz, 0, 0, 0, { seg: 1 });
      inner.box(0.46, 0.03, 0.035, '#d9583f', sx, 0.15, sz - 0.19);
      // post at back-left corner
      inner.cyl(0.028, 0.032, 0.6, '#5d7d86', sx - 0.16, 0.48, sz - 0.13, { seg: 10 });
      inner.cyl(0.05, 0.055, 0.07, '#486870', sx - 0.16, 0.205, sz - 0.13, { seg: 10 });
      // dial head (axis along X, facing camera)
      inner.cyl(0.155, 0.155, 0.085, '#4d6d76', sx - 0.1, 0.84, sz - 0.07, { seg: 24, rot: [0, 0, PI / 2] });
      inner.torus(0.15, 0.022, '#d8b25c', sx - 0.052, 0.84, sz - 0.07, { rot: [0, PI / 2, 0], tubularSeg: 7, radialSeg: 26 });
      inner.box(0.05, 0.07, 0.12, '#4d6d76', sx - 0.08, 0.72, sz - 0.07);
      const dialMat = new THREE.MeshBasicMaterial({ map: kit.tex.whDial, toneMapped: false });
      const dm = new THREE.Mesh(new THREE.CircleGeometry(0.14, 28), dialMat);
      dm.position.set(sx - 0.053, 0.84, sz - 0.07); dm.rotation.y = PI / 2; dm.rotation.z = -0.5; dm.userData.noOutline = true;
      group.add(dm);
    }
  }
  // wet puddles on the floor (transparent canvas decals, shimmer in update)
  {
    const mkPuddle = (w, h, x, z, rot, op) => {
      const mat = new THREE.MeshBasicMaterial({ map: kit.tex.whPuddle, transparent: true, opacity: op, depthWrite: false, toneMapped: false });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.rotation.set(-PI / 2, 0, rot); m.position.set(x, 0.071, z); m.renderOrder = 2; m.userData.noOutline = true;
      group.add(m);
      state.puddles.push({ mat, base: op, phase: state.puddles.length * 1.7 });
    };
    mkPuddle(1.08, 0.82, -4.24, -7.24, -0.5, 0.86);
    mkPuddle(0.6, 0.46, -4.66, -7.56, 0.7, 0.72);
    mkPuddle(0.5, 0.34, -4.02, -6.7, 0.25, 0.6);
  }
  // scattered ice on the wet floor
  {
    const spots = [
      [-4.05, -6.74, 0.075], [-4.16, -6.9, 0.06], [-4.33, -7.06, 0.07], [-4.2, -7.34, 0.08], [-4.42, -7.3, 0.06],
      [-4.6, -7.04, 0.07], [-4.46, -7.4, 0.065], [-3.944, -7.28, 0.07], [-4.08, -7.52, 0.08], [-4.3, -7.62, 0.06],
      [-4.62, -7.7, 0.075], [-4.8, -7.48, 0.06], [-4.02, -6.58, 0.06], [-4.26, -7.02, 0.05], [-3.92, -7.02, 0.065],
    ];
    for (const [ix, iz, s] of spots) addIce(iceB, ix, 0.075 + s * 0.42, iz, s, ix * 13.7 + iz * 5.1, 0.12 * COS(ix * 9), 0.16 * SIN(iz * 7), ix > -4.2 ? '#e8fafe' : '#cdeef6');
  }

  // --- exterior props outside the +X right pier: pallet + boxes + blue crate + rope
  {
    toon.box(0.72, 0.07, 0.56, '#b48a5b', -3.08, 0.035, -8.86);
    for (const pz of [-9.08, -8.86, -8.64]) toon.box(0.74, 0.025, 0.06, '#9b7650', -3.08, 0.08, pz);
    fishBox(toon, -3.08, 0.095, -8.93, 0.08);
    fishBox(toon, -3.08, 0.095, -8.74, -0.04, { color: '#eae5d4' });
    fishBox(toon, -3.08, 0.387, -8.86, 0.03, { color: '#f6f2e4' });
    blueCrate(toon, -3.06, 0.68, -8.86, -0.07);
    addFish(toon, -2.98, 0.99, -8.9, 0.3, 0.24, '#a9c6d4');
    addTexPlane(group, kit.tex.whBoxLabel, 0.3, 0.105, -2.772, 0.53, -8.87, PI / 2, { alpha: true, renderOrder: 3 });
    ropeCoil(toon, -3.16, 0.0, -6.02, 0.12, '#d8c49a', 3);
    bucket(toon, -3.22, 0.0, -5.7, '#6aa7b7', 0.1, 0.22, '#3f7c88');
  }
  // door mat in front of the roller shutter (ribbed teal rubber)
  toon.rbox(0.46, 0.035, 1.72, 0.012, '#3c676e', -3.27, 0.022, -7.225, 0, 0, 0, { seg: 1 });
  for (let i = 0; i < 8; i++) toon.box(0.4, 0.018, 0.07, i % 2 ? '#48777e' : '#355f66', -3.27, 0.045, -7.95 + i * 0.205);

  /* ---------- 10 · rust / damp / algae decals on exterior ---------- */
  // +X face (in front of corrugation crests, x ≈ -3.521)
  decals.wallX(x1 + 0.031, 2.44, -5.86, 0.4, 0.44, 0, 0);       // under the eave on left pier
  decals.wallX(x1 + 0.031, 2.42, -8.62, 0.62, 0.48, 0, 0);       // top of right pier
  decals.wallX(x1 + 0.031, 1.32, -9.3, 0.4, 0.6, 1, 0);         // damp mid right pier
  decals.wallX(x1 + 0.031, 0.55, -8.9, 0.7, 0.45, 2, 0);        // algae base
  decals.wallX(x1 + 0.031, 0.58, -5.84, 0.56, 0.42, 2, 0);
  decals.wallX(x1 + 0.031, 2.28, -7.25, 0.95, 0.3, 1, 0);       // damp streak under the eave over the window
  decals.wallX(x1 + 0.03, 2.06, -6.14, 0.34, 0.34, 3, 0);       // rust at shutter housing end
  // +Z face (z ≈ -5.418)
  decals.wallZ(z1 + 0.032, -6.72, 0.56, 0.7, 0.44, 2, 0);
  decals.wallZ(z1 + 0.032, -3.84, 0.52, 0.6, 0.4, 2, 0);
  decals.wallZ(z1 + 0.032, -4.52, 0.5, 0.5, 0.36, 1, 0.1);
  decals.wallZ(z1 + 0.032, -7.12, 1.98, 0.2, 0.46, 1, 0);
  decals.wallZ(z1 + 0.032, -6.65, 1.56, 0.64, 0.34, 1, 0);
  // roof rust / damp decals lying on the +Z metal slope
  {
    const right = new THREE.Vector3(0, -0.398, 0.9178);   // down-slope
    const up = new THREE.Vector3(1, 0, 0);                // along X
    for (const [px, s, w, h, tile, rot] of [[-4.75, 1.72, 0.8, 0.46, 3, 0.2], [-6.35, 1.15, 0.9, 0.4, 0, 0], [-5.55, 2.05, 0.5, 0.42, 1, -0.15], [-7.05, 1.86, 0.4, 0.5, 3, 0.3]]) {
      const z = ridgeZ + 0.9178 * s, y = RY - 0.398 * s;
      decals.quad(px, y + rnY * 0.125, z + rnZ * 0.125, right, up, w, h, tile, rot);
    }
  }

  /* ---------- build & attach ---------- */
  toon.into(group); inner.into(group); warmGlass.into(group); iceB.into(group); glowB.into(group);

  /* ---------- 11 · lights (2 warm interior point lights) ---------- */
  const L1 = new THREE.PointLight('#ffd39a', 15, 7.0, 2.0);
  L1.position.set(-5.55, 2.05, -7.35);
  group.add(L1);
  const L2 = new THREE.PointLight('#ffd9ad', 7.5, 4.6, 2.0);
  L2.position.set(-4.15, 1.5, -7.15);
  group.add(L2);
  state.lights.push(L1, L2);
  state.whLights = [L1, L2];
  return { L1, L2, lightPositions };
}



/* =====================================================================
 *  canvas textures · waiting room
 * ===================================================================== */

function texWrFloor() {
  return makeCanvasTexture(640, 512, (c, w, h) => {
    const r = rngFor(3101);
    c.fillStyle = '#d3ae7d'; c.fillRect(0, 0, w, h);
    const planks = 6, pw = w / planks;
    const shades = ['#d9b585', '#d1ab79', '#ddbb8c', '#cda675', '#d7b280', '#d4ae7c'];
    for (let i = 0; i < planks; i++) {
      c.fillStyle = shades[i % shades.length]; c.fillRect(i * pw, 0, pw, h);
      for (let k = 0; k < 16; k++) {
        c.strokeStyle = `rgba(150,105,62,${0.05 + r() * 0.08})`; c.lineWidth = 1 + r() * 1.6;
        const x = i * pw + 8 + r() * (pw - 16), y0 = r() * h;
        c.beginPath(); c.moveTo(x, y0); c.bezierCurveTo(x + (r() - 0.5) * 8, y0 + 50, x + (r() - 0.5) * 8, y0 + 110, x + (r() - 0.5) * 4, y0 + 170); c.stroke();
      }
      if (i % 2 === 0) { const jy = 60 + r() * (h - 160); c.fillStyle = 'rgba(120,86,52,0.45)'; c.fillRect(i * pw, jy, pw, 3); }
      if (i === 2 || i === 4) {
        const kx = i * pw + 40 + r() * 60, ky = 100 + r() * 300;
        c.strokeStyle = 'rgba(140,96,55,0.32)'; c.lineWidth = 2;
        for (let q = 0; q < 3; q++) { c.beginPath(); c.ellipse(kx, ky, 5 + q * 3.2, 3 + q * 2.2, 0.3, 0, TAU); c.stroke(); }
      }
      c.fillStyle = 'rgba(122,88,54,0.55)'; c.fillRect(i * pw - 1.5, 0, 3, h);
      c.fillStyle = 'rgba(250,236,208,0.22)'; c.fillRect(i * pw + 1.5, 0, 2, h);
    }
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, 'rgba(255,244,214,0.18)'); g.addColorStop(0.5, 'rgba(255,244,214,0)'); g.addColorStop(1, 'rgba(92,66,40,0.10)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    speckle(c, w, h, r, ['#b18a5c', '#efd2a6'], 260, 1, 3, 0.12);
  }, { wrap: false });
}

function texWrSign() {
  return makeCanvasTexture(1280, 220, (c, w, h) => {
    const r = rngFor(3102);
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2f7380'); g.addColorStop(0.55, '#2a6a77'); g.addColorStop(1, '#235d6a');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) { c.strokeStyle = `rgba(${r() > 0.5 ? '255,255,255' : '10,40,48'},${0.03 + r() * 0.05})`; c.lineWidth = 1 + r() * 3; const y = r() * h; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y + (r() - 0.5) * 10); c.stroke(); }
    c.strokeStyle = '#f3ead0'; c.lineWidth = 6; c.strokeRect(12, 12, w - 24, h - 24);
    c.strokeStyle = 'rgba(243,234,208,0.5)'; c.lineWidth = 2; c.strokeRect(24, 24, w - 48, h - 48);
    const ex = 92, ey = 110, er = 48;
    c.save(); c.beginPath(); c.arc(ex, ey, er, 0, TAU); c.fillStyle = '#f5ecd4'; c.fill(); c.clip();
    c.fillStyle = '#f3c35d'; c.beginPath(); c.arc(ex + 12, ey - 15, 15, 0, TAU); c.fill();
    c.strokeStyle = '#2f7b88'; c.lineWidth = 8; c.lineCap = 'round';
    for (let k = 0; k < 3; k++) { c.beginPath(); for (let i = 0; i <= 18; i++) { const xx = ex - 46 + i * 5; const yy = ey + 12 + k * 13 + SIN(i * 0.72 + k * 1.1) * 5; i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); } c.stroke(); }
    c.restore();
    c.strokeStyle = '#f3c35d'; c.lineWidth = 4; c.beginPath(); c.arc(ex, ey, er + 6, 0, TAU); c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 112px ${FONTS.serif}`;
    c.fillStyle = 'rgba(12,40,46,0.35)'; spacedText(c, '潮見港 待合所', 722, 106, 14);
    c.fillStyle = '#fbf4e0'; spacedText(c, '潮見港 待合所', 720, 100, 14);
    c.font = `600 22px ${FONTS.sans}`; c.fillStyle = 'rgba(251,244,224,0.82)'; spacedText(c, 'SHIOMI PORT  ·  WAITING ROOM', 720, 178, 6);
    for (let i = 0; i < 120; i++) { c.fillStyle = `rgba(240,230,206,${0.05 + r() * 0.12})`; c.beginPath(); c.arc(20 + r() * (w - 40), 18 + r() * (h - 36), 1 + r() * 3, 0, TAU); c.fill(); }
    for (let i = 0; i < 5; i++) { const x = 60 + r() * (w - 120), len = 30 + r() * 60; const gg = c.createLinearGradient(0, h - 16, 0, h - 16 - len); gg.addColorStop(0, 'rgba(180,110,60,0.35)'); gg.addColorStop(1, 'rgba(180,110,60,0)'); c.fillStyle = gg; c.fillRect(x, h - 16 - len, 3 + r() * 3, len); }
    for (const [x, y] of [[34, 34], [w - 34, 34], [34, h - 34], [w - 34, h - 34]]) { c.fillStyle = '#d8b66b'; c.beginPath(); c.arc(x, y, 4.5, 0, TAU); c.fill(); }
  }, { wrap: false });
}

function texWrTimetable() {
  return makeCanvasTexture(720, 508, (c, w, h) => {
    const r = rngFor(3103);
    c.fillStyle = '#f2ead4'; c.fillRect(0, 0, w, h);
    const eg = c.createLinearGradient(0, 0, 0, h);
    eg.addColorStop(0, 'rgba(205,176,120,0.3)'); eg.addColorStop(0.15, 'rgba(205,176,120,0)'); eg.addColorStop(0.85, 'rgba(196,164,106,0)'); eg.addColorStop(1, 'rgba(196,164,106,0.42)');
    c.fillStyle = eg; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(150,120,70,${0.02 + r() * 0.05})`; c.beginPath(); c.arc(r() * w, r() * h, 1 + r() * 3, 0, TAU); c.fill(); }
    c.fillStyle = '#2f6f7a'; roundRect(c, 22, 20, w - 44, 80, 10); c.fill();
    c.fillStyle = '#fbf4e1'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 54px ${FONTS.serif}`; spacedText(c, '定期船 時刻表', 340, 62, 8);
    c.save(); c.translate(642, 60);
    c.fillStyle = '#f3c35d'; c.beginPath(); c.arc(6, -6, 11, 0, TAU); c.fill();
    c.strokeStyle = '#fbf4e1'; c.lineWidth = 4; c.lineCap = 'round';
    for (let k = 0; k < 2; k++) { c.beginPath(); for (let i = 0; i <= 10; i++) { const xx = -24 + i * 5, yy = 8 + k * 9 + SIN(i * 0.8 + k) * 3; i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); } c.stroke(); }
    c.restore();
    c.textAlign = 'left'; c.fillStyle = '#2c5f69'; c.font = `700 26px ${FONTS.round}`; c.fillText('潮見港発 → 各島方面', 34, 132);
    c.textAlign = 'right'; c.fillStyle = 'rgba(60,96,100,0.75)'; c.font = `600 19px ${FONTS.sans}`; c.fillText('12月14日 改正', w - 34, 134);
    c.fillStyle = '#3a7079'; c.fillRect(30, 154, w - 60, 34);
    c.fillStyle = '#fbf4e1'; c.font = `700 23px ${FONTS.round}`; c.textAlign = 'left';
    c.fillText('時刻', 46, 172); c.fillText('行先', 232, 172); c.fillText('のりば', 520, 172);
    const rows = [
      ['07:20', '大島', '1番のりば', ''],
      ['09:40', '青ヶ崎', '1番のりば', ''],
      ['12:10', '潮見岬', '2番のりば', ''],
      ['14:30', '大島', '1番のりば', '本日'],
      ['16:50', '青ヶ崎', '1番のりば', ''],
      ['18:20', '潮見岬', '2番のりば', '最終'],
    ];
    rows.forEach((row, i) => {
      const y = 204 + i * 43;
      if (i % 2 === 0) { c.fillStyle = 'rgba(96,160,166,0.14)'; c.fillRect(30, y, w - 60, 41); }
      c.fillStyle = '#23505a'; c.font = `700 33px ${FONTS.sans}`; c.textAlign = 'left'; c.fillText(row[0], 46, y + 22);
      c.fillStyle = '#284f59'; c.font = `700 31px ${FONTS.round}`; c.fillText(row[1], 232, y + 22);
      c.fillStyle = '#446f76'; c.font = `600 25px ${FONTS.round}`; c.fillText(row[2], 520, y + 22);
      if (row[3]) { c.fillStyle = row[3] === '本日' ? '#cf5c43' : '#3b808a'; c.font = `700 22px ${FONTS.round}`; c.textAlign = 'right'; c.fillText(row[3] === '本日' ? '◎ 本日' : '最終', w - 40, y + 22); }
      c.fillStyle = 'rgba(60,100,105,0.25)'; c.fillRect(34, y + 41, w - 68, 1.5);
    });
    c.strokeStyle = 'rgba(217,92,66,0.8)'; c.lineWidth = 4.5; c.beginPath(); c.ellipse(250, 360, 214, 25, -0.015, 0.1, TAU - 0.15); c.stroke();
    c.fillStyle = '#38656d'; c.font = `600 19px ${FONTS.round}`; c.textAlign = 'left'; c.fillText('※ 荒天時は欠航となる場合があります', 36, 484);
    c.save(); c.translate(w - 62, 468); c.rotate(-0.14); c.strokeStyle = 'rgba(207,92,67,0.8)'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 27, 0, TAU); c.stroke(); c.fillStyle = 'rgba(207,92,67,0.85)'; c.font = `700 17px ${FONTS.serif}`; c.textAlign = 'center'; c.fillText('潮見港', 0, 6); c.restore();
    c.fillStyle = 'rgba(255,255,255,0.28)'; c.fillRect(0, 250, w, 2); c.fillStyle = 'rgba(110,84,50,0.14)'; c.fillRect(0, 252, w, 2);
    for (const [px, py] of [[30, 22], [w - 30, 22]]) { c.fillStyle = '#5d4d39'; c.beginPath(); c.arc(px, py, 4, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,0.4)'; c.beginPath(); c.arc(px - 1, py - 1, 1.4, 0, TAU); c.fill(); }
    watercolorBlotches(c, w, h, r, ['#d8b77b', '#c9c3a0', '#e8d8b4'], 5, 0.08);
  }, { wrap: false });
}

function texWrClock() {
  return makeCanvasTexture(512, 512, (c, w, h) => {
    const r = rngFor(3104); const cx = 256, cy = 256;
    c.fillStyle = '#2f6f7a'; c.fillRect(0, 0, w, h);
    c.beginPath(); c.arc(cx, cy, 244, 0, TAU); c.fillStyle = '#d9b25c'; c.fill();
    c.beginPath(); c.arc(cx, cy, 236, 0, TAU); c.fillStyle = '#2f6f7a'; c.fill();
    c.beginPath(); c.arc(cx, cy, 212, 0, TAU); c.fillStyle = '#f6efd9'; c.fill();
    const g = c.createRadialGradient(cx - 60, cy - 70, 20, cx, cy, 220);
    g.addColorStop(0, 'rgba(255,250,232,0.5)'); g.addColorStop(0.7, 'rgba(236,222,188,0.12)'); g.addColorStop(1, 'rgba(180,150,100,0.35)');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, 212, 0, TAU); c.fill();
    for (let i = 0; i < 60; i++) {
      const a = i * TAU / 60, major = i % 5 === 0;
      c.strokeStyle = major ? '#264e58' : 'rgba(38,78,88,0.6)'; c.lineWidth = major ? 7 : 2.5;
      c.beginPath(); c.moveTo(cx + SIN(a) * (major ? 168 : 184), cy - COS(a) * (major ? 168 : 184)); c.lineTo(cx + SIN(a) * 196, cy - COS(a) * 196); c.stroke();
    }
    c.fillStyle = '#234c56'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let n = 1; n <= 12; n++) {
      const a = n * TAU / 12, big = n % 3 === 0;
      c.font = big ? `700 48px ${FONTS.serif}` : `700 26px ${FONTS.serif}`;
      const rr = big ? 140 : 152;
      c.fillText(String(n), cx + SIN(a) * rr, cy - COS(a) * rr + (big ? 2 : 0));
    }
    c.font = `600 17px ${FONTS.sans}`; c.fillStyle = 'rgba(45,86,96,0.7)'; c.fillText('SHIOMI  QUARTZ', cx, cy + 78);
    c.font = `600 13px ${FONTS.sans}`; c.fillStyle = 'rgba(45,86,96,0.55)'; c.fillText('TIDE CLOCK', cx, cy + 98);
    const hourA = (3 + 40 / 60) * 30 * PI / 180, minA = 40 * 6 * PI / 180, secA = 42 * 6 * PI / 180;
    c.lineCap = 'round';
    c.save(); c.translate(cx, cy);
    c.save(); c.rotate(minA); c.fillStyle = '#204550'; roundRect(c, -6, -158, 12, 168, 5); c.fill(); c.restore();
    c.save(); c.rotate(hourA); c.fillStyle = '#204550'; roundRect(c, -8, -108, 16, 122, 6); c.fill(); c.restore();
    c.save(); c.rotate(secA); c.strokeStyle = '#d9583f'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, 28); c.lineTo(0, -170); c.stroke(); c.beginPath(); c.arc(0, 22, 8, 0, TAU); c.fillStyle = '#d9583f'; c.fill(); c.restore();
    c.beginPath(); c.arc(0, 0, 13, 0, TAU); c.fillStyle = '#d9b25c'; c.fill(); c.beginPath(); c.arc(0, 0, 5, 0, TAU); c.fillStyle = '#8a6a2c'; c.fill();
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 12; c.lineCap = 'round'; c.beginPath(); c.arc(cx, cy, 100, -2.5, -1.7); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.32)'; c.lineWidth = 5; c.beginPath(); c.arc(cx, cy, 126, -2.4, -2.0); c.stroke();
    for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(120,90,50,${0.03 + r() * 0.05})`; c.beginPath(); c.arc(cx + (r() - 0.5) * 380, cy + (r() - 0.5) * 380, 1 + r() * 3, 0, TAU); c.fill(); }
  }, { wrap: false });
}

function texWrNotice() {
  return makeCanvasTexture(912, 320, (c, w, h) => {
    const r = rngFor(3105);
    c.fillStyle = '#c9a574'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, r, ['#a98254', '#e2c690', '#b8956a'], 700, 1, 3, 0.35);
    // ferry poster (left)
    c.save(); c.translate(28, 22); c.rotate(-0.025);
    c.fillStyle = '#f7efd8'; c.fillRect(0, 0, 256, 276);
    c.fillStyle = '#bfe6ee'; c.fillRect(10, 10, 236, 176);
    c.fillStyle = '#f6ce62'; c.beginPath(); c.arc(196, 56, 26, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); c.ellipse(70, 54, 34, 13, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(92, 48, 22, 12, 0, 0, TAU); c.fill();
    c.fillStyle = '#5fbcc7'; c.fillRect(10, 128, 236, 58);
    c.strokeStyle = 'rgba(247,255,250,0.75)'; c.lineWidth = 3.5; c.lineCap = 'round';
    for (let k = 0; k < 4; k++) { c.beginPath(); for (let i = 0; i <= 16; i++) { const xx = 20 + i * 13.5, yy = 140 + k * 11 + SIN(i * 0.8 + k * 1.3) * 3.5; i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); } c.stroke(); }
    c.save(); c.translate(130, 118); c.rotate(-0.03);
    c.fillStyle = '#fbf7ea'; c.beginPath(); c.moveTo(-70, 6); c.lineTo(76, 6); c.lineTo(58, 30); c.lineTo(-54, 30); c.closePath(); c.fill();
    c.fillStyle = '#2f6f7a'; c.fillRect(-58, -8, 96, 16);
    c.fillStyle = '#fbf7ea'; c.fillRect(-46, -26, 56, 20);
    c.fillStyle = '#f08a5f'; c.fillRect(-36, -8, 60, 5);
    c.fillStyle = '#e28a5c'; c.fillRect(12, -36, 16, 28);
    c.fillStyle = '#2f6f7a'; c.fillRect(10, -40, 20, 6);
    for (const wx of [-34, -16, 2]) { c.fillStyle = '#bfe6ee'; c.fillRect(wx, -21, 10, 9); }
    c.restore();
    c.fillStyle = '#214e59'; c.textAlign = 'center'; c.font = `700 30px ${FONTS.serif}`; c.fillText('潮見港フェリー', 128, 218);
    c.font = `600 17px ${FONTS.round}`; c.fillStyle = '#3c7079'; c.fillText('島めぐり 1日コース  毎日運航', 128, 244);
    c.fillStyle = '#e28a5c'; roundRect(c, 76, 254, 104, 16, 8); c.fill();
    c.restore();
    // handwritten notice
    c.save(); c.translate(318, 34); c.rotate(0.025);
    c.fillStyle = '#fbf5e4'; c.fillRect(0, 0, 244, 176);
    c.strokeStyle = 'rgba(150,120,80,0.3)'; c.lineWidth = 2; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(18, 62 + i * 26); c.lineTo(226, 62 + i * 26); c.stroke(); }
    c.fillStyle = '#27545e'; c.font = `700 34px ${FONTS.hand}`; c.textAlign = 'left'; c.fillText('お忘れ物に', 20, 42); c.fillText('ご注意ください', 16, 92);
    c.font = `600 22px ${FONTS.hand}`; c.fillStyle = '#4f7b80'; c.fillText('— 潮見港待合所', 108, 152);
    c.restore();
    // child's drawing
    c.save(); c.translate(594, 26); c.rotate(-0.03);
    c.fillStyle = '#fcf8ec'; c.fillRect(0, 0, 160, 140);
    c.strokeStyle = '#5bb6c2'; c.lineWidth = 4;
    for (let k = 0; k < 2; k++) { c.beginPath(); for (let i = 0; i <= 9; i++) { const xx = 10 + i * 15.5, yy = 112 + k * 12 + SIN(i * 0.9 + k) * 4; i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); } c.stroke(); }
    c.fillStyle = '#f08a5f'; c.beginPath(); c.ellipse(76, 70, 34, 18, -0.1, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(104, 64); c.lineTo(134, 46); c.lineTo(132, 78); c.closePath(); c.fill();
    c.fillStyle = '#283f45'; c.beginPath(); c.arc(58, 66, 4, 0, TAU); c.fill();
    c.fillStyle = '#f6ce62'; c.beginPath(); c.arc(130, 28, 16, 0, TAU); c.fill();
    c.restore();
    // event flyer
    c.save(); c.translate(590, 186); c.rotate(0.02);
    c.fillStyle = '#f4ecd8'; c.fillRect(0, 0, 286, 108);
    c.fillStyle = '#3a7b85'; c.fillRect(0, 0, 286, 30);
    c.fillStyle = '#fbf5e4'; c.font = `700 20px ${FONTS.round}`; c.textAlign = 'left'; c.fillText('12月の行事予定', 12, 22);
    c.fillStyle = '#365e67'; c.font = `600 20px ${FONTS.round}`; c.fillText('12/21 (土)  餅つき大会', 14, 58); c.fillText('12/28 (土)  年末大掃除', 14, 84);
    c.fillStyle = '#e28a5c'; c.beginPath(); c.arc(246, 72, 24, 0, TAU); c.fill();
    c.fillStyle = '#fbf5e4'; c.font = `700 15px ${FONTS.serif}`; c.textAlign = 'center'; c.fillText('参加', 246, 68); c.fillText('自由', 246, 84);
    c.restore();
    for (const [px, py, col] of [[44, 36, '#d9583f'], [336, 48, '#e6b644'], [606, 40, '#3b8fa0'], [606, 200, '#d9583f'], [238, 36, '#e6b644']]) {
      c.fillStyle = 'rgba(60,40,20,0.25)'; c.beginPath(); c.arc(px + 3, py + 4, 8, 0, TAU); c.fill();
      c.fillStyle = col; c.beginPath(); c.arc(px, py, 8, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.arc(px - 2.5, py - 2.5, 2.6, 0, TAU); c.fill();
    }
  }, { wrap: false });
}

function texWrRadio() {
  return makeCanvasTexture(384, 256, (c, w, h) => {
    const r = rngFor(3106);
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#966842'); g.addColorStop(0.5, '#845636'); g.addColorStop(1, '#70472c');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) { c.strokeStyle = `rgba(50,28,15,${0.06 + r() * 0.1})`; c.lineWidth = 1 + r() * 2; const y = r() * h; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 14, w * 0.7, y + (r() - 0.5) * 14, w, y + (r() - 0.5) * 8); c.stroke(); }
    roundRect(c, 14, 14, w - 28, h - 28, 22); c.fillStyle = '#d9b47b'; c.fill();
    c.lineWidth = 4; c.strokeStyle = '#5b3c22'; c.stroke();
    const fg = c.createLinearGradient(0, 14, 0, h - 14);
    fg.addColorStop(0, 'rgba(255,244,214,0.35)'); fg.addColorStop(0.5, 'rgba(255,244,214,0)'); fg.addColorStop(1, 'rgba(80,45,20,0.25)');
    roundRect(c, 20, 20, w - 40, h - 40, 18); c.fillStyle = fg; c.fill();
    // speaker grille
    roundRect(c, 34, 38, 184, 176, 14); c.fillStyle = '#304f4c'; c.fill(); c.lineWidth = 4; c.strokeStyle = '#8f6a3c'; c.stroke();
    for (let y = 52; y < 208; y += 12) { c.fillStyle = '#c9a36a'; roundRect(c, 44, y, 164, 6, 3); c.fill(); c.fillStyle = 'rgba(20,36,36,0.45)'; c.fillRect(44, y + 6, 164, 2); }
    for (let x = 58; x < 200; x += 26) { c.fillStyle = 'rgba(30,50,48,0.25)'; c.fillRect(x, 42, 3, 166); }
    c.fillStyle = '#f3d48d'; c.font = `700 20px ${FONTS.serif}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('SHIOMI', 126, 30);
    // tuning dial
    c.beginPath(); c.arc(286, 92, 54, 0, TAU); c.fillStyle = '#f4eeda'; c.fill(); c.lineWidth = 6; c.strokeStyle = '#4a3724'; c.stroke();
    for (let i = 0; i <= 14; i++) { const a = -PI * 0.8 + (i / 14) * PI * 1.6; const r0 = i % 2 ? 42 : 38; c.strokeStyle = '#4a5a58'; c.lineWidth = i % 2 ? 2 : 3; c.beginPath(); c.moveTo(286 + SIN(a) * r0, 92 - COS(a) * r0); c.lineTo(286 + SIN(a) * 46, 92 - COS(a) * 46); c.stroke(); }
    c.save(); c.translate(286, 92); c.rotate(0.42); c.strokeStyle = '#d9583f'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, 16); c.lineTo(0, -40); c.stroke(); c.restore();
    c.fillStyle = '#3d4e4c'; c.beginPath(); c.arc(286, 92, 7, 0, TAU); c.fill();
    c.fillStyle = '#54605c'; c.font = `600 12px ${FONTS.sans}`; c.textAlign = 'center'; c.fillText('FM  76  80  84  90', 286, 160);
    for (const [kx, ky, kr] of [[252, 196, 21], [322, 196, 21]]) {
      c.beginPath(); c.arc(kx + 2, ky + 3, kr, 0, TAU); c.fillStyle = 'rgba(40,25,12,0.4)'; c.fill();
      c.beginPath(); c.arc(kx, ky, kr, 0, TAU); c.fillStyle = '#c9a15a'; c.fill(); c.strokeStyle = '#5b3c22'; c.lineWidth = 3; c.stroke();
      c.strokeStyle = '#5b3c22'; c.lineWidth = 3; c.beginPath(); c.moveTo(kx, ky); c.lineTo(kx + COS(-0.9) * 14, ky + SIN(-0.9) * 14); c.stroke();
      c.fillStyle = 'rgba(255,248,220,0.55)'; c.beginPath(); c.arc(kx - 7, ky - 8, 5, 0, TAU); c.fill();
    }
    c.fillStyle = '#4a5a58'; c.font = `600 13px ${FONTS.sans}`; c.fillText('TUNE', 252, 228); c.fillText('VOL', 322, 228);
    c.fillStyle = '#d9583f'; c.beginPath(); c.arc(346, 36, 6, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,190,150,0.8)'; c.beginPath(); c.arc(344.5, 34.5, 2.4, 0, TAU); c.fill();
    for (let i = 0; i < 30; i++) { c.strokeStyle = `rgba(255,246,220,${0.05 + r() * 0.12})`; c.lineWidth = 1; const x = 30 + r() * 320, y = 30 + r() * 190; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 28, y + (r() - 0.5) * 10); c.stroke(); }
  }, { wrap: false });
}

function texWrSticker() {
  return makeCanvasTexture(256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.beginPath(); c.arc(128, 128, 118, 0, TAU); c.fillStyle = 'rgba(250,247,235,0.96)'; c.fill();
    c.lineWidth = 10; c.strokeStyle = '#3b8fa0'; c.beginPath(); c.arc(128, 128, 112, 0, TAU); c.stroke();
    c.lineWidth = 3; c.strokeStyle = 'rgba(59,143,160,0.5)'; c.beginPath(); c.arc(128, 128, 100, 0, TAU); c.stroke();
    c.fillStyle = '#f3c35d'; c.beginPath(); c.arc(146, 80, 20, 0, TAU); c.fill();
    c.strokeStyle = '#2f7f8c'; c.lineWidth = 9; c.lineCap = 'round';
    for (let k = 0; k < 3; k++) { c.beginPath(); for (let i = 0; i <= 14; i++) { const xx = 70 + i * 8, yy = 120 + k * 15 + SIN(i * 0.8 + k * 1.2) * 6; i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); } c.stroke(); }
    c.fillStyle = '#24545f'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 36px ${FONTS.serif}`; spacedText(c, '待合所', 128, 188, 6);
    c.font = `600 16px ${FONTS.sans}`; c.fillStyle = '#3b727c'; c.fillText('SHIOMI PORT', 128, 222);
  }, { wrap: false });
}

function texWrTag() {
  return makeCanvasTexture(180, 240, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.save(); c.translate(90, 142); c.rotate(-0.06);
    roundRect(c, -66, -72, 132, 150, 18); c.fillStyle = '#f3e7c8'; c.fill();
    c.lineWidth = 6; c.strokeStyle = '#b98a5d'; c.stroke();
    c.fillStyle = '#2f6f7a'; c.beginPath(); c.arc(0, -48, 9, 0, TAU); c.fill();
    c.fillStyle = '#c9a26c'; c.beginPath(); c.arc(0, -48, 4, 0, TAU); c.fill();
    c.fillStyle = '#24545f'; c.font = `700 44px ${FONTS.serif}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('どうぞ', 0, 2);
    c.fillStyle = '#3b7b85'; c.font = `600 18px ${FONTS.round}`; c.fillText('ごゆっくり', 0, 44);
    c.strokeStyle = '#3b8fa0'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.arc(0, 62, 12, 0.15, PI - 0.15); c.stroke();
    c.restore();
  }, { wrap: false });
}

function texWrMedallion() {
  return makeCanvasTexture(256, 256, (c, w, h) => {
    const cx = 128, cy = 128;
    c.fillStyle = '#2f6f7a'; c.fillRect(0, 0, w, h);
    c.beginPath(); c.arc(cx, cy, 118, 0, TAU); c.fillStyle = '#f5edda'; c.fill();
    c.lineWidth = 12; c.strokeStyle = '#3b8fa0'; c.beginPath(); c.arc(cx, cy, 106, 0, TAU); c.stroke();
    c.lineWidth = 4; c.strokeStyle = '#d6a653'; c.beginPath(); c.arc(cx, cy, 90, 0, TAU); c.stroke();
    c.fillStyle = '#f3c35d'; c.beginPath(); c.arc(cx + 18, cy - 26, 22, 0, TAU); c.fill();
    c.strokeStyle = '#2f7f8c'; c.lineWidth = 11; c.lineCap = 'round';
    for (let k = 0; k < 3; k++) { c.beginPath(); for (let i = 0; i <= 16; i++) { const xx = cx - 62 + i * 8.5, yy = cy + 14 + k * 19 + SIN(i * 0.8 + k * 1.2) * 8; i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); } c.stroke(); }
    c.fillStyle = '#24545f'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 30px ${FONTS.serif}`; spacedText(c, '潮見港', cx, cy + 72, 6);
  }, { wrap: false });
}

/* =====================================================================
 *  WAITING ROOM  ·  潮見港 待合所
 * ===================================================================== */
function heartLeafGeo() {
  const pts = [];
  for (let i = 0; i <= 30; i++) {
    const t = (i / 30) * TAU;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push(new THREE.Vector2(x * 0.0056, y * 0.0056));
  }
  return new THREE.ShapeGeometry(new THREE.Shape(pts), 10);
}

function buildWaiting(group, kit) {
  const { decals, glowTex, state } = kit;
  const x0 = -2.1, x1 = 1.9, z0 = -10.4, z1 = -7.5;
  const H = 2.6, RY = 3.2, RZ = -8.95, FY = 0.15;
  const toon = new Batch(kit.toonMat, { name: 'wr-arch' });
  const inner = new Batch(kit.toonMat, { name: 'wr-interior' });
  const leaf = new Batch(kit.leafMat, { name: 'wr-pothos' });
  const glass = new Batch(kit.glassMat, { name: 'wr-glass', castShadow: false, receiveShadow: false, noOutline: true, renderOrder: 6 });
  const glint = new Batch(kit.glintMat, { name: 'wr-glints', castShadow: false, receiveShadow: false, noOutline: true, renderOrder: 7 });
  const glow = new Batch(kit.glowMat, { name: 'wr-glow', castShadow: false, receiveShadow: false, noOutline: true });
  const teal = '#397983', tealD = '#2b616b', tealL = '#4c8e97';

  /* ---------- 1 · plinth, step, porch mat ---------- */
  toon.box(4.24, 0.08, 3.16, '#bccac5', -0.09, 0.04, -8.93);
  toon.box(4.18, 0.07, 3.1, '#d0d6cd', -0.09, 0.115, -8.93);
  toon.box(2.92, 0.075, 0.5, '#d7dbd2', -0.1, 0.0375, -7.16);
  toon.box(2.96, 0.035, 0.09, '#b9c4bf', -0.1, 0.047, -6.935);
  // outside woven mat on the porch
  {
    const mx = -0.14, mz = -7.17, my = 0.084;
    toon.box(0.86, 0.02, 0.4, '#3f757d', mx, my, mz);
    for (let i = 0; i < 5; i++) toon.box(0.78, 0.008, 0.035, '#efe4c8', mx, my + 0.013, mz - 0.14 + i * 0.07);
    for (const sx of [-0.45, 0.45]) for (let i = 0; i < 5; i++) toon.box(0.05, 0.012, 0.022, '#e2d4b2', mx + sx, my + 0.004, mz - 0.15 + i * 0.075);
  }

  /* ---------- 2 · floor, walls, wainscot ---------- */
  // wood floor (texture plane, self-lit warm)
  {
    const mat = new THREE.MeshBasicMaterial({ map: kit.tex.wrFloor, toneMapped: true });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3.72, 2.68), mat);
    m.rotation.x = -PI / 2; m.position.set(-0.1, FY + 0.006, -8.94); m.receiveShadow = false; m.userData.noOutline = true;
    group.add(m);
  }
  // back wall & left wall
  toon.box(4.0, 2.5, 0.12, '#f0e5cc', -0.1, 1.35, -10.34);
  toon.box(0.12, 2.5, 2.9, '#f0e5cc', -2.04, 1.35, -8.95);
  // wainscot back
  inner.box(3.72, 0.78, 0.035, '#c99c68', -0.1, 0.585, -10.262);
  for (let x = -1.86; x <= 1.68; x += 0.295) inner.box(0.034, 0.78, 0.022, '#b98a56', x, 0.585, -10.244);
  inner.box(3.76, 0.075, 0.05, teal, -0.1, 0.99, -10.238);
  inner.box(3.78, 0.09, 0.05, '#9f7748', -0.1, 0.2, -10.245);
  // wainscot left
  inner.box(0.035, 0.78, 2.7, '#c99c68', -1.962, 0.585, -8.94);
  for (let z = -10.12; z <= -7.78; z += 0.292) inner.box(0.022, 0.78, 0.034, '#b98a56', -1.944, 0.585, z);
  inner.box(0.05, 0.075, 2.74, teal, -1.938, 0.99, -8.94);
  inner.box(0.05, 0.09, 2.76, '#9f7748', -1.945, 0.2, -8.94);
  // small coat-rail on the left wall + pegs (details added below with coats)

  /* ---------- 3 · roof (blue-grey kawara tiles, wooden eaves) ---------- */
  {
    const fEaveZ = -7.06, eaveY = 2.45, drop = RY - eaveY, run = fEaveZ - RZ;     // 0.75 / 1.89
    const ang = Math.atan2(drop, run), len = Math.hypot(drop, run);
    const nY = Math.cos(ang), nZ = Math.sin(ang);
    const roofW = 4.4, roofCX = 0.05;
    // base slopes
    toon.box(roofW, 0.07, len + 0.02, '#5f8195', roofCX, (RY + eaveY) / 2 + nY * 0.035, (RZ + fEaveZ) / 2 + nZ * 0.035, 0, ang, 0);
    toon.box(roofW, 0.07, len + 0.02, '#5d7c8e', roofCX, (RY + eaveY) / 2 + nY * 0.035, (RZ + (RZ - run)) / 2 - nZ * 0.035, 0, -ang, 0);
    // horizontal tile course bands on the front slope
    for (const s of [0.2, 0.43, 0.66, 0.89]) {
      const z = RZ + run * s, y = RY - drop * s;
      toon.box(roofW - 0.08, 0.03, 0.075, '#7193a5', roofCX, y + 0.028, z + 0.012, 0, ang, 0);
    }
    // rounded barrel-tile ribs down the front slope + round eave ends
    const ribCols = ['#86a7b7', '#7d9fb0', '#90b0be', '#7b9dac', '#97b5c2'];
    for (let i = 0; i < 16; i++) {
      const tx = -2.27 + i * 0.293;
      const A = [tx, RY + 0.045, RZ + 0.02];
      const B = [tx, eaveY + 0.055, fEaveZ + 0.02];
      toon.cylBetween(A, B, 0.052, 0.052, ribCols[i % ribCols.length], { seg: 8 });
      // thicker round tile end (軒丸瓦)
      const dirY = -drop / len, dirZ = run / len;
      const E1 = [tx, B[1] + dirY * -0.04, B[2] + dirZ * -0.04];
      const E2 = [tx, E1[1] + dirY * 0.075, E1[2] + dirZ * 0.075];
      toon.cylBetween(E1, E2, 0.068, 0.068, '#a8c2cd', { seg: 10 });
      toon.cylBetween([tx, E2[1] + dirY * 0.006, E2[2] + dirZ * 0.006], [tx, E2[1] + dirY * 0.026, E2[2] + dirZ * 0.026], 0.03, 0.03, '#6f8f9e', { seg: 8 });
    }
    // some back-slope ribs for silhouette
    for (let i = 0; i < 8; i++) {
      const tx = -2.05 + i * 0.62;
      toon.cylBetween([tx, RY + 0.045, RZ - 0.02], [tx, eaveY + 0.04, RZ - run - 0.02], 0.052, 0.052, '#7e9dac', { seg: 8 });
    }
    // ridge cap + ring bands + end ornaments
    toon.cylBetween([-2.2, RY + 0.035, RZ], [2.24, RY + 0.035, RZ], 0.088, 0.088, '#7d9dac', { seg: 10 });
    for (const rx of [-1.9, -1.3, -0.7, -0.1, 0.5, 1.1, 1.7]) toon.cylBetween([rx - 0.03, RY + 0.035, RZ], [rx + 0.03, RY + 0.035, RZ], 0.098, 0.098, '#6e8c9c', { seg: 10 });
    for (const ex of [-2.2, 2.24]) {
      toon.rbox(0.16, 0.22, 0.27, 0.035, '#6e8c9c', ex, RY + 0.04, RZ, 0, 0, 0, { seg: 2 });
      toon.rbox(0.09, 0.12, 0.18, 0.03, '#93aeb9', ex, RY + 0.19, RZ, 0, 0, 0, { seg: 2 });
    }
    // gable-edge tile discs along the +X verge
    for (let s = 0.12; s <= 0.94; s += 0.135) {
      const z = RZ + run * s, y = RY - drop * s + 0.07;
      toon.cylBetween([2.12, y, z], [2.2, y, z], 0.056, 0.056, '#aac4cd', { seg: 10 });
      toon.cylBetween([2.205, y, z], [2.225, y, z], 0.03, 0.03, '#6f8f9e', { seg: 8 });
    }
    // bargeboards (cream timber) on both gable edges
    for (const bx of [-2.13, 2.17]) {
      toon.box(0.055, 0.15, len + 0.06, '#e2cda5', bx, (RY + eaveY) / 2 - 0.065, (RZ + fEaveZ) / 2, 0, ang, 0);
      toon.box(0.055, 0.15, len + 0.06, '#e2cda5', bx, (RY + eaveY) / 2 - 0.065, (RZ + (RZ - (fEaveZ - RZ))) / 2, 0, -ang, 0);
    }
    // eave fascia + gutter + downpipe at the front-right corner
    toon.box(4.38, 0.1, 0.055, '#e7d3ad', 0.05, 2.45, -7.045);
    toon.cylBetween([-2.12, 2.365, -7.045], [2.19, 2.365, -7.045], 0.058, 0.058, '#8ca7ae', { seg: 10 });
    for (const gx of [-1.82, -0.86, 0.1, 1.06, 2.0]) { toon.box(0.05, 0.045, 0.1, '#5f7b83', gx, 2.415, -7.075); toon.box(0.035, 0.11, 0.035, '#5f7b83', gx, 2.38, -7.2, 0, 0, 0.45); }
    toon.cyl(0.066, 0.066, 0.025, '#78959c', 2.2, 2.365, -7.045, { seg: 10, rot: [PI / 2, 0, 0] });
    toon.tube([[2.15, 2.365, -7.07], [2.12, 2.33, -7.12], [2.09, 2.24, -7.15]], 0.046, '#9bb3b8', { segments: 10, radial: 8 });
    toon.cylBetween([2.09, 2.25, -7.15], [2.09, 0.2, -7.15], 0.046, 0.046, '#9bb3b8', { seg: 10 });
    for (const by of [1.9, 1.1, 0.42]) { toon.box(0.12, 0.05, 0.075, '#5f7b83', 2.03, by, -7.17); toon.cyl(0.054, 0.054, 0.03, '#68848b', 2.09, by, -7.15, { seg: 10 }); }
    toon.cylBetween([2.09, 0.2, -7.15], [2.15, 0.085, -7.02], 0.048, 0.052, '#8ea8ae', { seg: 10 });
    toon.box(0.17, 0.045, 0.17, '#aab9b3', 2.16, 0.03, -6.98);
  }

  /* ---------- 4 · gable + medallion ---------- */
  gableX(toon, x1, [[z0, H], [z1, H], [RZ, RY]], 0.12, '#f2e8d2');
  // horizontal wood battens clipped to the gable triangle
  for (const by of [2.69, 2.78, 2.87, 2.98, 3.08]) {
    const half = 1.45 * (RY - by) / (RY - H);
    if (half > 0.12) toon.box(0.024, 0.03, half * 2 - 0.06, '#d8bd92', x1 + 0.012, by, RZ);
  }
  // round wave medallion
  {
    const mat = new THREE.MeshBasicMaterial({ map: kit.tex.wrMedallion, toneMapped: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.2, 32), mat);
    m.position.set(x1 + 0.03, 2.95, RZ); m.rotation.y = PI / 2; m.userData.noOutline = true; group.add(m);
    toon.torus(0.2, 0.022, '#c9a558', x1 + 0.028, 2.95, RZ, { rot: [0, PI / 2, 0], tubularSeg: 7, radialSeg: 26 });
  }

  /* ---------- 5 · timber/teal frames, glass, glints ---------- */
  const ZG = -7.465, XG = 1.865;     // glass planes
  // corner posts
  for (const [px, pz] of [[-2.03, -7.43], [1.83, -7.43], [1.83, -10.33], [-2.03, -10.33]]) {
    toon.box(0.14, 2.5, 0.14, teal, px, 1.35, pz);
    toon.box(0.17, 0.1, 0.17, tealD, px, 0.28, pz);
    toon.box(0.165, 0.07, 0.165, tealD, px, 2.585, pz);
    toon.box(0.12, 0.035, 0.12, '#d8b66b', px, 2.545, pz);
  }
  // front frame
  toon.box(3.76, 0.16, 0.12, teal, -0.1, 2.54, -7.46);
  toon.box(3.6, 0.035, 0.1, tealL, -0.1, 2.475, -7.438);
  toon.box(1.26, 0.16, 0.11, tealD, -1.33, 0.24, -7.46);
  toon.box(1.34, 0.16, 0.11, tealD, 1.09, 0.24, -7.46);
  toon.box(3.6, 0.03, 0.125, '#e3cfa6', -0.1, 0.325, -7.455);
  toon.box(1.26, 0.07, 0.075, teal, -1.33, 2.02, -7.46);
  toon.box(1.34, 0.07, 0.075, teal, 1.09, 2.02, -7.46);
  // door jambs + threshold
  toon.box(0.08, 2.32, 0.115, teal, -0.66, 1.31, -7.46);
  toon.box(0.08, 2.32, 0.115, teal, 0.38, 1.31, -7.46);
  toon.box(0.07, 0.05, 0.13, tealD, -0.66, 0.175, -7.46);
  toon.box(0.07, 0.05, 0.13, tealD, 0.38, 0.175, -7.46);
  toon.rbox(1.02, 0.055, 0.2, 0.012, '#b48a5b', -0.14, 0.135, -7.44, 0, 0, 0, { seg: 1 });
  toon.box(0.98, 0.012, 0.24, '#d8b686', -0.14, 0.168, -7.44);
  // side frame
  toon.box(0.12, 0.16, 2.9, teal, 1.86, 2.54, -8.81);
  toon.box(0.1, 0.035, 2.74, tealL, 1.84, 2.475, -8.82);
  toon.box(0.11, 0.16, 2.9, tealD, 1.86, 0.24, -8.81);
  toon.box(0.125, 0.03, 2.74, '#e3cfa6', 1.855, 0.325, -8.82);
  toon.box(0.075, 0.07, 2.9, teal, 1.86, 2.02, -8.81);
  toon.box(0.1, 2.31, 0.1, teal, 1.86, 1.305, -8.87);
  // glass panes (transparent, low opacity, depthWrite off)
  const gcol = '#e4faf8';
  glass.plane(1.24, 1.67, gcol, -1.33, 1.155, ZG);
  glass.plane(1.24, 0.4, '#e8fcfa', -1.33, 2.2575, ZG);
  glass.plane(1.32, 1.67, gcol, 1.09, 1.155, ZG);
  glass.plane(1.32, 0.4, '#e8fcfa', 1.09, 2.2575, ZG);
  glass.add(new THREE.PlaneGeometry(1.44, 1.67), gcol, { pos: [XG, 1.155, -8.1], rot: [0, PI / 2, 0] });
  glass.add(new THREE.PlaneGeometry(1.44, 0.4), '#e8fcfa', { pos: [XG, 2.2575, -8.1], rot: [0, PI / 2, 0] });
  glass.add(new THREE.PlaneGeometry(1.32, 1.67), gcol, { pos: [XG, 1.155, -9.58], rot: [0, PI / 2, 0] });
  glass.add(new THREE.PlaneGeometry(1.32, 0.4), '#e8fcfa', { pos: [XG, 2.2575, -9.58], rot: [0, PI / 2, 0] });
  // cel reflection stripes
  const addStripeZ = (x, y, w, len, ang, col) => glint.add(new THREE.PlaneGeometry(w, len).rotateZ(ang), col, { pos: [x, y, ZG + 0.022] });
  const addStripeX = (y, z, w, len, ang, col) => { const g = new THREE.PlaneGeometry(w, len); g.rotateZ(ang); g.rotateY(PI / 2); glint.add(g, col, { pos: [XG + 0.022, y, z] }); };
  addStripeZ(-1.64, 1.42, 0.07, 0.74, -0.6, '#ffffff');
  addStripeZ(-1.45, 1.52, 0.032, 0.52, -0.6, '#cdeeee');
  addStripeZ(-0.96, 0.66, 0.034, 0.24, -0.6, '#e8fbfa');
  addStripeZ(-1.02, 2.27, 0.045, 0.32, -0.6, '#ffffff');
  addStripeZ(0.82, 1.42, 0.072, 0.76, -0.6, '#ffffff');
  addStripeZ(1.02, 1.52, 0.034, 0.52, -0.6, '#cdeeee');
  addStripeZ(1.46, 0.64, 0.036, 0.24, -0.6, '#e8fbfa');
  addStripeZ(1.28, 2.27, 0.05, 0.3, -0.6, '#ffffff');
  addStripeX(1.42, -8.34, 0.07, 0.74, -0.6, '#ffffff');
  addStripeX(1.52, -8.14, 0.032, 0.52, -0.6, '#cdeeee');
  addStripeX(0.66, -7.72, 0.034, 0.24, -0.6, '#e8fbfa');
  addStripeX(1.42, -9.42, 0.07, 0.74, -0.6, '#ffffff');
  addStripeX(1.52, -9.22, 0.03, 0.5, -0.6, '#cdeeee');
  addStripeX(2.27, -8.5, 0.045, 0.3, -0.6, '#ffffff');
  addStripeX(0.64, -7.7, 0.028, 0.2, -0.6, '#dff8f8');
  // round glass sticker on the front-right pane
  addTexPlane(group, kit.tex.wrSticker, 0.22, 0.22, XG + 0.024, 0.78, -7.86, PI / 2, { alpha: true, renderOrder: 8, toneMapped: true });

  /* ---------- 6 · glass door, slightly ajar ---------- */
  const door = new THREE.Group();
  door.position.set(-0.62, 0, -7.46);
  door.rotation.y = 0.34;
  {
    const db = new Batch(kit.toonMat, { name: 'wr-door-frame' });
    const dgl = new Batch(kit.glassMat, { name: 'wr-door-glass', castShadow: false, receiveShadow: false, noOutline: true, renderOrder: 6 });
    const dglow = new Batch(kit.glowMat, { name: 'wr-door-brass', castShadow: false, receiveShadow: false, noOutline: true });
    const dglint = new Batch(kit.glintMat, { name: 'wr-door-glint', castShadow: false, receiveShadow: false, noOutline: true, renderOrder: 7 });
    // stiles
    db.box(0.065, 2.23, 0.06, teal, 0.033, 1.285, 0);
    db.box(0.065, 2.23, 0.06, teal, 0.928, 1.285, 0);
    // rails
    db.box(0.83, 0.16, 0.06, tealD, 0.48, 0.25, 0);
    db.box(0.83, 0.08, 0.06, teal, 0.48, 2.36, 0);
    db.box(0.83, 0.07, 0.06, teal, 0.48, 2.02, 0);
    db.box(0.7, 0.03, 0.066, '#d8b66b', 0.48, 0.34, 0);
    // glass
    dgl.plane(0.83, 1.645, '#e4faf8', 0.48, 1.16, 0);
    dgl.plane(0.83, 0.265, '#e8fcfa', 0.48, 2.19, 0);
    // one diagonal glint on the door glass
    const dgn = new THREE.PlaneGeometry(0.05, 0.62).rotateZ(-0.6);
    dglint.add(dgn, '#ffffff', { pos: [0.55, 1.42, 0.038] });
    // hinges
    for (const hy of [0.52, 1.9]) db.rbox(0.04, 0.11, 0.075, 0.012, '#b98a3e', 0.012, hy, 0.0, 0, 0, 0, { seg: 1 });
    // handle: brass pull bar outside + inside, on the free edge
    for (const hz of [0.075, -0.075]) {
      dglow.cylBetween([0.878, 0.94, hz], [0.878, 1.27, hz], 0.018, 0.018, '#d8b25c', { seg: 8 });
      for (const hy of [0.98, 1.23]) dglow.cylBetween([0.878, hy, hz * 0.42], [0.878, hy, hz], 0.012, 0.012, '#c9a558', { seg: 6 });
    }
    dglow.rbox(0.05, 0.17, 0.025, 0.01, '#c9a558', 0.878, 1.105, 0.032, 0, 0, 0, { seg: 1 });
    db.into(door); dgl.into(door); dglow.into(door); dglint.into(door);
    // hanging 'どうぞ' tag on the handle
    const tag = signPlane(kit.tex.wrTag, 0.12, 0.16, { pos: [0.742, 1.085, 0.05], transparent: true, depthWrite: false, renderOrder: 8, side: THREE.DoubleSide });
    tag.userData.noOutline = true; door.add(tag);
    const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.17, 5), new THREE.MeshBasicMaterial({ color: '#c9b386', toneMapped: false }));
    thread.position.set(0.805, 1.19, 0.06); thread.rotation.z = -0.75; thread.userData.noOutline = true; door.add(thread);
  }
  group.add(door);
  state.wr = { door };

  /* ---------- 7 · sign board above the front ---------- */
  {
    toon.box(2.68, 0.54, 0.065, '#8d6a4a', -0.1, 2.70, -7.035);
    toon.box(2.7, 0.055, 0.045, tealD, -0.1, 2.945, -6.998);
    toon.box(2.7, 0.055, 0.045, tealD, -0.1, 2.455, -6.998);
    for (const bx of [-1.12, 0.92]) {
      toon.box(0.06, 0.06, 0.44, '#8d6a4a', bx, 2.5, -7.22);
      toon.box(0.085, 0.09, 0.075, '#a67c4f', bx, 2.5, -7.02);
      toon.box(0.05, 0.07, 0.06, '#8d6a4a', bx, 2.55, -7.42);
    }
    for (const bx of [-1.3, 1.1]) for (const by of [2.48, 2.92]) toon.sphere(0.024, '#d8b66b', bx, by, -6.994, { seg: 6 });
  }
  addTexPlane(group, kit.tex.wrSign, 2.55, 0.438, -0.1, 2.70, -6.996, 0);

  /* ---------- 8 · INTERIOR ---------- */
  // ---- long wooden bench along the back wall (x -1.56..0.42)
  {
    const bx0 = -1.56, bx1 = 0.42, bcx = (bx0 + bx1) / 2, bw = bx1 - bx0;
    // seat slats
    const slatZ = [-10.11, -9.985, -9.86, -9.735];
    const slatC = ['#cb9d69', '#c49561', '#d0a370', '#c69763'];
    slatZ.forEach((sz, i) => toon.rbox(bw, 0.038, 0.105, 0.016, slatC[i], bcx, 0.632, sz, 0, 0, 0, { seg: 1 }));
    toon.box(bw, 0.055, 0.03, '#b5854f', bcx, 0.603, -9.675);
    // apron + legs
    toon.box(bw - 0.04, 0.09, 0.035, '#a97a4c', bcx, 0.565, -9.69);
    toon.box(bw - 0.04, 0.08, 0.035, '#a97a4c', bcx, 0.565, -10.13);
    for (const lx of [-1.5, -0.62, 0.36]) for (const lz of [-10.125, -9.715]) {
      toon.box(0.065, 0.46, 0.065, '#a97a4c', lx, 0.375, lz);
      toon.box(0.085, 0.035, 0.085, '#8f6740', lx, 0.17, lz);
    }
    toon.box(bw - 0.14, 0.035, 0.035, '#a97a4c', bcx, 0.3, -9.715);
    // armrests
    for (const ax of [bx0 - 0.01, bx1 + 0.01]) {
      toon.rbox(0.09, 0.065, 0.53, 0.022, '#b98a5d', ax, 0.905, -9.925, 0, 0, 0, { seg: 2 });
      toon.box(0.06, 0.29, 0.06, '#a97a4c', ax, 0.765, -9.7);
      toon.box(0.07, 0.045, 0.07, '#8f6740', ax, 0.63, -9.7);
      toon.rbox(0.075, 0.075, 0.075, 0.02, '#d0a370', ax, 0.955, -9.695, 0, 0, 0, { seg: 1 });
    }
    // back posts + slats
    for (const px of [bx0 + 0.03, bx1 - 0.03]) {
      toon.box(0.075, 0.56, 0.065, '#a97a4c', px, 0.88, -10.13);
      toon.rbox(0.095, 0.055, 0.09, 0.02, '#b98a5d', px, 1.165, -10.13, 0, 0, 0, { seg: 1 });
    }
    for (const [by, col] of [[0.83, '#c99b66'], [0.95, '#c49561'], [1.07, '#cfa16e']]) {
      toon.box(bw - 0.05, 0.082, 0.032, col, bcx, by, -10.12, 0, -0.06, 0);
    }
    // cushion + folded blanket + newspaper
    toon.rbox(0.56, 0.06, 0.36, 0.03, '#e8b392', -1.18, 0.678, -9.9, 0.06, 0, 0.015, { seg: 2 });
    toon.box(0.5, 0.045, 0.045, '#f7edda', -1.17, 0.7, -9.79, 0.06);
    toon.rbox(0.24, 0.075, 0.32, 0.03, '#5b9aa4', 0.23, 0.69, -9.92, -0.05, 0, 0, { seg: 2 });
    toon.box(0.25, 0.02, 0.07, '#e9dcc0', 0.23, 0.733, -9.84, -0.05);
    toon.rbox(0.3, 0.016, 0.22, 0.006, '#efe8d6', -0.44, 0.66, -9.9, 0.22, 0, 0, { seg: 1 });
    toon.box(0.2, 0.012, 0.025, '#8c9a97', -0.44, 0.671, -9.9, 0.22);
    toon.box(0.13, 0.012, 0.018, '#8c9a97', -0.46, 0.672, -9.94, 0.22);
  }

  // ---- noticeboard above the bench (back wall)
  {
    toon.box(1.22, 0.4, 0.035, '#8d6a4a', -0.8, 1.30, -10.252);
    toon.box(1.14, 0.33, 0.04, '#c9a777', -0.8, 1.30, -10.24);
    toon.box(1.26, 0.05, 0.05, '#a67c4f', -0.8, 1.505, -10.235);
    toon.box(1.26, 0.05, 0.05, '#a67c4f', -0.8, 1.095, -10.235);
    toon.box(0.05, 0.46, 0.05, '#a67c4f', -1.41, 1.30, -10.235);
    toon.box(0.05, 0.46, 0.05, '#a67c4f', -0.19, 1.30, -10.235);
  }
  addTexPlane(group, kit.tex.wrNotice, 1.14, 0.4, -0.8, 1.30, -10.214, 0, { toneMapped: true });

  // ---- ferry timetable poster (back wall, right) + small frame
  {
    toon.box(0.99, 0.69, 0.03, '#b98a5d', 1.27, 1.30, -10.255);
    toon.box(0.965, 0.665, 0.03, '#f3ead4', 1.27, 1.30, -10.243);
    for (const [tx, ty, ta] of [[0.84, 1.6, 0.4], [1.7, 1.6, -0.4], [0.84, 1.0, -0.35], [1.7, 1.0, 0.35]]) toon.box(0.07, 0.035, 0.012, '#e6d9b0', tx, ty, -10.224, 0, 0, ta);
  }
  addTexPlane(group, kit.tex.wrTimetable, 0.94, 0.65, 1.27, 1.30, -10.218, 0, { toneMapped: true });

  // ---- crooked wall clock above the timetable
  {
    const cx = 1.42, cy = 1.89, cz = -10.245, rz = -0.16, rad = 0.16;
    const mat = new THREE.MeshBasicMaterial({ map: kit.tex.wrClock, toneMapped: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.CircleGeometry(rad, 40), mat);
    m.position.set(cx, cy, cz + 0.012); m.rotation.z = rz; m.userData.noOutline = true; group.add(m);
    toon.torus(rad - 0.004, 0.017, '#2f6f7a', cx, cy, cz, { rot: [0, 0, rz], tubularSeg: 7, radialSeg: 32 });
    toon.sphere(0.018, '#d9b25c', cx + 0.008 * SIN(rz), cy, cz + 0.03, { seg: 8 });
    // mounting nail + crooked little wire
    toon.cyl(0.014, 0.014, 0.05, '#8d8a7a', cx, cy + rad + 0.045, -10.26, { seg: 6, rot: [PI / 2, 0, 0] });
  }

  // ---- side table under the timetable (radio station)
  {
    const tx = 0.96, tz = -9.95;
    toon.rbox(0.58, 0.045, 0.48, 0.02, '#c79a66', tx, 0.655, tz, 0, 0, 0, { seg: 2 });
    toon.box(0.5, 0.06, 0.4, '#a97a4c', tx, 0.61, tz);
    for (const lx of [-0.24, 0.24]) for (const lz of [-0.19, 0.19]) toon.box(0.05, 0.46, 0.05, '#a97a4c', tx + lx, 0.38, tz + lz);
    toon.box(0.5, 0.035, 0.4, '#b98a5d', tx, 0.3, tz);
    toon.box(0.42, 0.02, 0.32, '#8f6740', tx, 0.322, tz);
    // doily under the radio
    toon.cyl(0.19, 0.19, 0.008, '#f6f0df', tx, 0.684, tz + 0.01, { seg: 18 });
    // radio body
    const rr = 0.16, RP = local(tx, tz, rr);
    for (const fx of [-0.15, 0.15]) toon.rbox(0.06, 0.025, 0.07, 0.01, '#4f3b2a', ...RP(fx, 0.69, 0), rr, 0, 0, { seg: 1 });
    toon.rbox(0.41, 0.255, 0.15, 0.045, '#8a5d3a', ...RP(0, 0.82, 0), rr, 0, 0, { seg: 2 });
    toon.rbox(0.43, 0.035, 0.16, 0.012, '#6f4a2c', ...RP(0, 0.935, 0), rr, 0, 0, { seg: 1 });
    // carrying handle
    toon.torus(0.095, 0.015, '#c9a558', ...RP(0, 0.948, 0), { rot: [0, rr, 0], arc: PI, tubularSeg: 6, radialSeg: 14 });
    // antenna
    toon.cylBetween(RP(-0.17, 0.94, -0.03), RP(-0.23, 1.24, -0.07), 0.0065, 0.0045, '#c9c2ae', { seg: 6 });
    toon.sphere(0.012, '#d8b25c', ...RP(-0.23, 1.245, -0.07), { seg: 6 });
    // 3D knobs on the face
    for (const [kx, ky] of [[0.13, 0.735], [0.235, 0.735]]) {
      const p = RP(kx, ky, 0.085);
      toon.cyl(0.02, 0.024, 0.03, '#d9b25c', p[0], p[1], p[2], { seg: 10, rot: [PI / 2, rr, 0] });
    }
    // power LED
    const lp = RP(0.19, 0.9, 0.082);
    glow.sphere(0.012, '#ff9c6a', lp[0], lp[1], lp[2], { seg: 8 });
  }
  addTexPlane(group, kit.tex.wrRadio, 0.365, 0.243, 0.96 + 0.08 * SIN(0.16), 0.82, -9.95 + 0.08 * COS(0.16), 0.16, { toneMapped: true });

  // ---- tea station cabinet against the +X glass (front-right interior)
  {
    const cx = 1.55, cz = -8.57;
    toon.box(0.48, 0.58, 0.8, '#b98a5d', cx, 0.45, cz);
    toon.rbox(0.52, 0.045, 0.84, 0.02, '#d8b686', cx, 0.775, cz, 0, 0, 0, { seg: 2 });
    toon.box(0.5, 0.045, 0.8, '#8f6740', cx, 0.18, cz);
    // drawer fronts on the room side (-X)
    for (const dz of [-0.2, 0.2]) {
      toon.rbox(0.028, 0.2, 0.34, 0.012, '#caa06d', cx - 0.245, 0.56, cz + dz, 0, 0, 0, { seg: 1 });
      toon.sphere(0.024, '#d8b66b', cx - 0.265, 0.56, cz + dz, { seg: 8 });
    }
    toon.rbox(0.03, 0.13, 0.74, 0.012, '#c79a66', cx - 0.245, 0.31, cz, 0, 0, 0, { seg: 1 });
    // wooden tray
    toon.rbox(0.36, 0.024, 0.52, 0.014, '#b98a5d', 1.55, 0.812, -8.41, 0, 0, 0, { seg: 1 });
    for (const dz of [-0.255, 0.255]) toon.box(0.38, 0.04, 0.022, '#d0a575', 1.55, 0.825, -8.41 + dz);
    for (const dx of [-0.185, 0.185]) toon.box(0.022, 0.04, 0.52, '#d0a575', 1.55 + dx, 0.825, -8.41);
    // cups (cream, teal, coral) with handles + rims
    for (const [ux, uz, col, rim] of [[1.51, -8.53, '#f6efdc', '#3b7b85'], [1.63, -8.4, '#5b9aa4', '#f6efdc'], [1.47, -8.3, '#ef9a7c', '#f6efdc']]) {
      toon.cyl(0.05, 0.042, 0.085, col, ux, 0.87, uz, { seg: 14 });
      toon.torus(0.047, 0.008, rim, ux, 0.913, uz, { rot: [PI / 2, 0, 0], tubularSeg: 5, radialSeg: 16 });
      toon.cyl(0.038, 0.038, 0.008, '#5b4a3a', ux, 0.912, uz, { seg: 12 });
      toon.torus(0.028, 0.009, col, ux + 0.056, 0.872, uz, { rot: [0, 0, 0.2], arc: PI, tubularSeg: 5, radialSeg: 10 });
    }
    // little clay teapot / sugar jar
    toon.cyl(0.045, 0.05, 0.085, '#f2ead6', 1.69, 0.87, -8.22, { seg: 12 });
    toon.cyl(0.05, 0.05, 0.02, '#3b7b85', 1.69, 0.92, -8.22, { seg: 12 });
    toon.sphere(0.018, '#d8b66b', 1.69, 0.94, -8.22, { seg: 8 });
    // kettle at the back of the counter
    {
      const kx = 1.56, kz = -8.81;
      toon.cyl(0.105, 0.115, 0.035, '#2f5f69', kx, 0.815, kz, { seg: 16 });
      toon.cyl(0.078, 0.108, 0.23, '#f5efe0', kx, 0.945, kz, { seg: 16 });
      toon.cyl(0.11, 0.108, 0.045, '#3b808a', kx, 0.86, kz, { seg: 16 });
      toon.cyl(0.072, 0.082, 0.028, '#3b808a', kx, 1.072, kz, { seg: 16 });
      toon.sphere(0.026, '#d8b25c', kx, 1.1, kz, { seg: 10 });
      // spout toward camera (+Z)
      toon.cylBetween([kx, 0.99, kz + 0.085], [kx + 0.005, 1.055, kz + 0.17], 0.026, 0.018, '#f5efe0', { seg: 10 });
      toon.cyl(0.018, 0.018, 0.01, '#40565a', kx + 0.005, 1.058, kz + 0.172, { seg: 8 });
      // arched handle over the top (toward -X)
      toon.tube([[kx - 0.075, 1.02, kz], [kx - 0.14, 1.13, kz], [kx - 0.07, 1.2, kz], [kx + 0.045, 1.16, kz], [kx + 0.07, 1.04, kz]], 0.015, '#2f5f69', { segments: 18, radial: 6 });
    }
  }
  // kettle steam (animated wisps)
  {
    const steam = [];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#fffdf4', transparent: true, opacity: 0.0, depthWrite: false, toneMapped: false });
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), mat);
      m.position.set(1.565, 1.1, -8.63); m.userData.noOutline = true; m.renderOrder = 9;
      group.add(m);
      steam.push({ mesh: m, mat, phase: i / 3, x0: 1.565, y0: 1.1, z0: -8.63 });
    }
    state.wr.steam = steam;
  }

  // ---- lush potted pothos on a little wooden stand (front-left corner)
  {
    const px = -1.5, pz = -7.98;
    // stand
    toon.rbox(0.38, 0.045, 0.38, 0.02, '#c79a66', px, 0.43, pz, 0, 0, 0, { seg: 2 });
    for (const lx of [-0.14, 0.14]) for (const lz of [-0.14, 0.14]) toon.box(0.045, 0.28, 0.045, '#a97a4c', px + lx, 0.29, pz + lz);
    toon.box(0.3, 0.03, 0.03, '#a97a4c', px, 0.27, pz - 0.14);
    toon.box(0.3, 0.03, 0.03, '#a97a4c', px, 0.27, pz + 0.14);
    // saucer + ceramic pot
    toon.cyl(0.165, 0.155, 0.03, '#efe6d2', px, 0.46, pz, { seg: 18 });
    toon.cyl(0.172, 0.115, 0.24, '#f3ecdb', px, 0.59, pz, { seg: 18 });
    toon.cyl(0.179, 0.179, 0.04, '#f8f3e6', px, 0.705, pz, { seg: 18 });
    toon.cyl(0.169, 0.162, 0.05, '#4f949c', px, 0.635, pz, { seg: 18 });
    toon.cyl(0.158, 0.158, 0.025, '#5f4a3a', px, 0.722, pz, { seg: 18 });
    // painted wave on the pot
    toon.torus(0.174, 0.012, '#f5ecd6', px, 0.66, pz, { rot: [PI / 2, 0, 0], arc: PI * 0.7, tubularSeg: 6, radialSeg: 22 });

    // heart-leaf pothos
    const leafGeo = heartLeafGeo();
    const cols = ['#4f9068', '#62a575', '#76b881', '#46825f', '#8ec68c', '#579a6d', '#9fd096'];
    const addVine = (pts, n, size, phase = 0, stemCol = '#5a9063', thick = 0.008) => {
      leaf.tube(pts, thick, stemCol, { segments: Math.max(12, pts.length * 7), radial: 5, tension: 0.5 });
      const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
      for (let k = 0; k < n; k++) {
        const u = 0.14 + (k / Math.max(1, n - 1)) * 0.86;
        const p = curve.getPoint(u);
        const side = k % 2 ? 1 : -1;
        const s = size * (0.8 + 0.28 * SIN(k * 2.3 + phase));
        const col = cols[(k * 2 + Math.floor(phase * 3)) % cols.length];
        leaf.add(leafGeo, col, {
          pos: [p.x + 0.03 + (k % 3) * 0.012, p.y + 0.035 * side, p.z + 0.045 + (k % 2) * 0.008],
          rot: [-0.3 + 0.45 * SIN(k * 1.7 + phase), 0.25 + 0.5 * SIN(k * 2.1 + phase), 0.55 * side + 0.4 * SIN(k * 0.9 + phase)],
          scale: [s, s, s],
        });
      }
    };
    // upright stems (fuller, bigger leaves)
    addVine([[-1.53, 0.74, -7.99], [-1.6, 0.9, -8.02], [-1.59, 1.08, -8.04], [-1.47, 1.22, -8.01]], 6, 1.15, 0.2);
    addVine([[-1.47, 0.74, -7.97], [-1.4, 0.9, -7.95], [-1.33, 1.04, -7.97], [-1.27, 1.15, -8.0]], 6, 1.05, 1.1);
    addVine([[-1.57, 0.74, -7.93], [-1.68, 0.85, -7.9], [-1.77, 0.97, -7.86], [-1.8, 1.08, -7.82]], 5, 1.0, 2.0);
    addVine([[-1.5, 0.74, -7.95], [-1.58, 0.98, -7.93], [-1.7, 1.14, -7.98], [-1.76, 1.28, -8.02]], 5, 1.1, 0.7);
    addVine([[-1.44, 0.74, -8.0], [-1.36, 0.96, -8.06], [-1.3, 1.1, -8.1], [-1.24, 1.2, -8.12]], 4, 0.95, 1.7);
    // trailing vines (over the pot, down toward the floor/mat)
    addVine([[-1.43, 0.74, -7.91], [-1.31, 0.68, -7.82], [-1.19, 0.54, -7.74], [-1.07, 0.38, -7.68], [-0.95, 0.25, -7.66], [-0.84, 0.19, -7.67], [-0.75, 0.19, -7.71]], 11, 0.92, 0.4, '#5a9063', 0.009);
    addVine([[-1.52, 0.74, -7.9], [-1.58, 0.6, -7.77], [-1.5, 0.44, -7.67], [-1.36, 0.31, -7.62], [-1.22, 0.23, -7.61], [-1.08, 0.2, -7.64], [-0.98, 0.2, -7.7]], 11, 0.85, 1.5, '#5a9063', 0.009);
    addVine([[-1.6, 0.74, -7.95], [-1.72, 0.64, -7.92], [-1.81, 0.5, -7.9], [-1.84, 0.35, -7.88], [-1.8, 0.24, -7.87], [-1.72, 0.18, -7.88], [-1.62, 0.17, -7.9]], 9, 0.82, 2.4, '#5a9063', 0.009);
    addVine([[-1.5, 0.74, -8.0], [-1.63, 0.72, -8.08], [-1.77, 0.66, -8.14], [-1.86, 0.55, -8.2], [-1.88, 0.4, -8.24]], 6, 0.82, 2.9, '#5a9063', 0.008);
  }

  // ---- coat rail on the -X wall with mustard raincoat, straw hat, tote bag
  {
    const wx = -1.96;
    toon.box(0.045, 0.09, 0.74, '#a67c4f', wx + 0.03, 1.27, -8.6);
    toon.box(0.055, 0.035, 0.78, '#c79d6a', wx + 0.04, 1.315, -8.6);
    for (const pz of [-8.88, -8.64, -8.4]) {
      toon.cyl(0.036, 0.026, 0.085, '#c9a558', wx + 0.085, 1.28, pz, { seg: 8, rot: [0, 0, PI / 2] });
      toon.sphere(0.02, '#8b6938', wx + 0.13, 1.28, pz, { seg: 6 });
    }
    // mustard raincoat on the middle peg
    {
      const cz = -8.64;
      toon.torus(0.03, 0.009, '#c9a558', -1.89, 1.29, cz, { rot: [0, PI / 2, 0], tubularSeg: 5, radialSeg: 10 });
      toon.rbox(0.12, 0.62, 0.36, 0.05, '#e2b356', -1.88, 0.965, cz, 0, 0, 0.02, { seg: 2 });
      toon.rbox(0.13, 0.2, 0.38, 0.05, '#dcaa4a', -1.875, 1.16, cz, 0, 0, 0.02, { seg: 2 });
      toon.rbox(0.11, 0.09, 0.24, 0.035, '#f0e4c6', -1.875, 1.265, cz, 0, 0, 0, { seg: 2 });
      toon.box(0.022, 0.46, 0.022, '#c9983c', -1.815, 0.95, cz - 0.06);
      toon.box(0.022, 0.46, 0.022, '#c9983c', -1.815, 0.95, cz + 0.06);
      toon.rbox(0.085, 0.34, 0.11, 0.035, '#d9a94c', -1.86, 1.02, cz + 0.2, 0, 0.1, 0.06, { seg: 2 });
      toon.rbox(0.09, 0.07, 0.115, 0.03, '#f0e4c6', -1.85, 0.84, cz + 0.22, 0, 0.1, 0.06, { seg: 1 });
      for (const by of [1.09, 0.98, 0.87]) toon.sphere(0.02, '#8b6938', -1.812, by, cz + 0.015, { seg: 6 });
    }
    // straw hat on the back peg
    {
      const hz = -8.88;
      toon.cyl(0.16, 0.16, 0.028, '#e6cd96', -1.925, 1.1, hz, { seg: 18, rot: [0, 0, PI / 2] });
      toon.cyl(0.078, 0.09, 0.07, '#e9d3a0', -1.885, 1.1, hz, { seg: 14, rot: [0, 0, PI / 2] });
      toon.torus(0.085, 0.014, '#3b7b85', -1.895, 1.1, hz, { rot: [0, PI / 2, 0], tubularSeg: 6, radialSeg: 18 });
      toon.torus(0.17, 0.012, '#f2e4bd', -1.925, 1.1, hz, { rot: [0, PI / 2, 0], tubularSeg: 5, radialSeg: 22 });
    }
    // canvas tote bag on the front peg
    {
      const bz = -8.4;
      toon.box(0.075, 0.28, 0.25, '#efe6cf', -1.9, 0.99, bz);
      toon.box(0.08, 0.045, 0.25, '#e2d6b8', -1.9, 0.9, bz);
      toon.box(0.078, 0.06, 0.2, '#3b8fa0', -1.897, 1.03, bz);
      for (const sz of [-0.055, 0.055]) toon.tube([[-1.895, 1.12, bz + sz], [-1.885, 1.22, bz + sz * 0.7], [-1.88, 1.27, bz]], 0.012, '#c9b386', { segments: 8, radial: 5 });
    }
  }

  // ---- floor mat inside the door + slippers
  {
    const mx = -0.14, mz = -8.16, my = FY + 0.014;
    toon.rbox(0.86, 0.024, 0.44, 0.015, '#4a858d', mx, my, mz, 0.05, 0, 0, { seg: 1 });
    for (let i = 0; i < 5; i++) toon.box(0.76, 0.01, 0.038, '#f1e6cb', mx, my + 0.016, mz - 0.15 + i * 0.075, 0.05);
    for (let i = 0; i < 6; i++) { toon.box(0.04, 0.012, 0.024, '#e6d8b6', mx - 0.3 + i * 0.12, my + 0.004, mz + 0.235, 0.05); }
    // slippers near the mat
    for (const [sx, sz, rr, col] of [[-0.44, -8.24, 0.25, '#ef9a7c'], [-0.44, -8.37, 0.2, '#ef9a7c']]) {
      toon.rbox(0.11, 0.035, 0.24, 0.03, col, sx, FY + 0.03, sz, rr, 0, 0, { seg: 2 });
      toon.rbox(0.115, 0.035, 0.11, 0.035, '#f7e6d2', sx + 0.01, FY + 0.055, sz + 0.055 * (rr > 0.22 ? 1 : 1), rr, 0, 0, { seg: 2 });
    }
  }

  // ---- paper lantern hanging in the back-right corner (sways, glows warm)
  {
    const pivot = new THREE.Vector3(1.52, 2.56, -9.36);
    const lg = new THREE.Group();
    lg.position.copy(pivot);
    const tB = new Batch(kit.toonMat, { name: 'wr-lantern-trim' });
    const pB = new Batch(kit.glowMat, { name: 'wr-lantern-paper', castShadow: false, receiveShadow: false, noOutline: true });
    // cord
    tB.cylBetween([0, 0, 0], [0, -0.56, 0], 0.011, 0.011, '#5d4b36', { seg: 6 });
    tB.sphere(0.028, '#8d6a4a', 0, -0.02, 0, { seg: 8 });
    // barrel paper body (lathe)
    const prof = [[0.06, -0.585], [0.125, -0.615], [0.172, -0.68], [0.19, -0.76], [0.185, -0.84], [0.155, -0.91], [0.105, -0.96], [0.06, -0.975]];
    pB.add(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), 22), '#ffe4ad');
    // warm core band (slightly brighter)
    pB.cyl(0.1915, 0.1915, 0.1, '#fff0c6', 0, -0.79, 0, { seg: 22 });
    // bamboo ribs
    for (const [ry, rr] of [[-0.64, 0.15], [-0.71, 0.183], [-0.79, 0.195], [-0.87, 0.18], [-0.93, 0.145]]) tB.torus(rr, 0.008, '#d9b071', 0, ry, 0, { rot: [PI / 2, 0, 0], tubularSeg: 5, radialSeg: 26 });
    // caps
    tB.cyl(0.085, 0.095, 0.05, '#2f5d67', 0, -0.575, 0, { seg: 16 });
    tB.cyl(0.095, 0.085, 0.045, '#2f5d67', 0, -0.985, 0, { seg: 16 });
    tB.cyl(0.1, 0.1, 0.016, '#d8b25c', 0, -0.955, 0, { seg: 16 });
    // tassel
    tB.cylBetween([0, -1.0, 0], [0, -1.1, 0], 0.02, 0.022, '#d9b25c', { seg: 8 });
    tB.rbox(0.045, 0.14, 0.045, 0.02, '#ee8258', 0, -1.18, 0, 0.4, 0, 0, { seg: 2 });
    tB.cylBetween([-0.04, -1.26, 0], [0.04, -1.26, 0], 0.012, 0.012, '#ee8258', { seg: 6 });
    tB.into(lg); pB.into(lg);
    addGlowSprite(lg, glowTex, 0, -0.78, 0.02, 1.1, '#ffd28f', 0.55);
    group.add(lg);
    state.sway.push({ mesh: lg, phase: 1.3, ax: 0.035, az: 0.042 });
    // small paper tag on the cord
    const tagm = signPlane(kit.tex.wrTag, 0.1, 0.133, { pos: [0.09, -0.42, 0.01], transparent: true, depthWrite: false, side: THREE.DoubleSide });
    tagm.userData.noOutline = true; lg.add(tagm);
  }

  /* ---------- 9 · exterior dressing: flower pot, umbrella stand ---------- */
  {
    // terracotta flower pot on the porch (left of the door)
    const px = -1.34, pz = -7.19, py = 0.078;
    toon.cyl(0.125, 0.09, 0.2, '#d9915f', px, py + 0.1, pz, { seg: 14 });
    toon.cyl(0.137, 0.137, 0.035, '#e6a273', px, py + 0.2, pz, { seg: 14 });
    toon.cyl(0.115, 0.115, 0.02, '#5f4a3a', px, py + 0.215, pz, { seg: 14 });
    // small green tuft + tiny flowers
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7, rr = 0.05 + (i % 3) * 0.025;
      toon.sphere(0.05, i % 2 ? '#6fa97b' : '#84bb86', px + COS(a) * rr, py + 0.29 + (i % 2) * 0.05, pz + SIN(a) * rr, { scale: [1.2, 0.55, 0.8], rot: [0, a, 0.3], seg: 8 });
    }
    for (const [fx, fy, fz, fc] of [[-0.04, 0.42, 0.03, '#f4c646'], [0.06, 0.46, -0.02, '#f08a5f'], [0.02, 0.52, 0.05, '#fbf1da']]) {
      toon.cylBetween([px, py + 0.32, pz], [px + fx, py + fy, pz + fz], 0.008, 0.008, '#6a9a6a', { seg: 5 });
      for (let k = 0; k < 5; k++) toon.sphere(0.022, fc, px + fx + COS(k * TAU / 5) * 0.026, py + fy, pz + fz + SIN(k * TAU / 5) * 0.026, { seg: 6 });
      toon.sphere(0.018, '#f6e3a0', px + fx, py + fy + 0.008, pz + fz, { seg: 6 });
    }
    // umbrella stand + folded clear umbrella (right of the door)
    const ux = 0.88, uz = -7.2;
    toon.cyl(0.1, 0.088, 0.34, '#3b7b85', ux, 0.085 + 0.17, uz, { seg: 16 });
    toon.cyl(0.106, 0.106, 0.035, '#d8b25c', ux, 0.44, uz, { seg: 16 });
    toon.cyl(0.078, 0.078, 0.01, '#243f46', ux, 0.43, uz, { seg: 14 });
    toon.cylBetween([ux + 0.01, 0.3, uz + 0.0], [ux + 0.13, 0.86, uz + 0.06], 0.07, 0.016, '#b9dbd8', { seg: 12 });
    toon.cylBetween([ux + 0.01, 0.36, uz + 0.0], [ux + 0.12, 0.82, uz + 0.055], 0.05, 0.012, '#d6efec', { seg: 10 });
    toon.cylBetween([ux + 0.01, 0.32, uz + 0.0], [ux + 0.14, 0.94, uz + 0.065], 0.011, 0.011, '#8b9a98', { seg: 6 });
    toon.torus(0.05, 0.017, '#f4efe0', ux + 0.145, 0.96, uz + 0.065, { rot: [0, PI / 2, 0.3], arc: PI * 0.85, tubularSeg: 6, radialSeg: 12 });
    toon.cyl(0.036, 0.036, 0.02, '#f4efe0', ux + 0.14, 0.925, uz + 0.065, { seg: 8 });
  }

  /* ---------- 10 · build & lights ---------- */
  toon.into(group); inner.into(group); leaf.into(group); glass.into(group); glint.into(group); glow.into(group);

  const L1 = new THREE.PointLight('#ffd08c', 11, 5.6, 2.0);
  L1.position.set(1.5, 1.78, -9.28);
  group.add(L1);
  const L2 = new THREE.PointLight('#ffe1b8', 4.8, 4.6, 2.0);
  L2.position.set(-0.15, 1.95, -8.45);
  group.add(L2);
  state.lights.push(L1, L2);
  state.wr.lights = [L1, L2];
  state.wr.glintMat = kit.glintMat;
  return { L1, L2 };
}

/* =====================================================================
 *  createBuildings(ctx) → { group, update(t, dt, env) }
 * ===================================================================== */
export function createBuildings(ctx) {
  const group = new THREE.Group();
  group.name = 'buildings';
  const state = { sway: [], puddles: [], lights: [] };
  const toonMat = toonVertexMaterial();
  const leafMat = toonVertexMaterial({ side: THREE.DoubleSide });
  const glowMat = basicVertexMaterial({ toneMapped: false });
  const glassWarmMat = basicVertexMaterial({ toneMapped: false });
  const glassMat = glassVertexMaterial(0.115, '#eafbf9');
  const glintMat = basicVertexMaterial({ transparent: true, opacity: 0.52, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const iceMat = basicVertexMaterial({ transparent: true, opacity: 0.82, depthWrite: false, toneMapped: false });
  const glowTex = makeGlowTexture();
  const decalTex = makeCanvasTexture(512, 512, drawDecalAtlas, { wrap: false });
  const decals = new Decals(decalTex);
  const tex = {
    whMainSign: texWhMainSign(), whSideSign: texWhSideSign(), whSafety: texWhSafety(),
    whBoard: texWhBoard(), whPlaque: texWhPlaque(), whDial: texWhDial(), whSticker: texWhSticker(),
    whBoxLabel: texWhBoxLabel(), whPuddle: texWhPuddle(), whFrost: texWhFrost(),
    wrFloor: texWrFloor(), wrSign: texWrSign(), wrTimetable: texWrTimetable(), wrClock: texWrClock(),
    wrNotice: texWrNotice(), wrRadio: texWrRadio(), wrSticker: texWrSticker(), wrTag: texWrTag(),
    wrMedallion: texWrMedallion(),
  };
  const kit = { group, toonMat, leafMat, glowMat, glassWarmMat, glassMat, glintMat, iceMat, glowTex, tex, decals, state };
  buildWarehouse(group, kit);
  buildWaiting(group, kit);
  group.add(decals.build());

  function update(t, dt, env) {
    for (const s of state.sway) {
      s.mesh.rotation.x = SIN(t * 1.05 + s.phase) * s.ax;
      s.mesh.rotation.z = SIN(t * 0.83 + s.phase * 1.7) * s.az;
    }
    for (const p of state.puddles) p.mat.opacity = p.base + 0.05 * SIN(t * 1.2 + p.phase);
    if (state.whLights) {
      const f = 1 + 0.035 * SIN(t * 7.3) + 0.02 * SIN(t * 11.1 + 1.2);
      state.whLights[0].intensity = 15 * f;
      state.whLights[1].intensity = 7.5 * (1 + 0.03 * SIN(t * 8.1 + 0.6));
    }
    const wr = state.wr;
    if (wr) {
      if (wr.door) wr.door.rotation.y = 0.34 + 0.03 * SIN(t * 0.62) + 0.012 * SIN(t * 1.7 + 0.5);
      if (wr.lights) {
        wr.lights[0].intensity = 11 * (1 + 0.05 * SIN(t * 2.3) + 0.03 * SIN(t * 5.1));
        wr.lights[1].intensity = 4.8 * (1 + 0.03 * SIN(t * 1.7 + 1.0));
      }
      if (wr.steam) for (const s of wr.steam) {
        const u = ((t * 0.3 + s.phase) % 1 + 1) % 1;
        s.mesh.position.set(s.x0 + 0.035 * SIN(u * 5 + s.phase * 7) + 0.02 * u, s.y0 + u * 0.36, s.z0 + 0.02 * u);
        s.mesh.scale.setScalar(0.5 + u * 1.3);
        s.mat.opacity = 0.3 * SIN(u * PI) * (0.7 + 0.3 * SIN(t * 2 + s.phase * 9));
      }
    }
  }
  return { group, update };
}
