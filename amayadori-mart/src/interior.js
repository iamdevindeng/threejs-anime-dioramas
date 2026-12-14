// ─────────────────────────────────────────────────────────────────────────────
//  あまやどりマート — interior.js
//  The warm heart of the diorama: a bright, densely stocked Japanese combini.
//  Owner: interior-artist.  Export: buildInterior(ctx) -> { group, update(time, dt) }
//
//  WORLD coordinates (no group offset), per SCENE_SPEC.md §1:
//    interior clear volume x[-4.24, 1.62], z[-4.68, 0.60], floor y=0.25, wall top 3.02
//  I do NOT build shell walls/glass/door/exterior. I add thin wall-finish overlays just
//  inside the lead's shell (back z=-4.655, left x=-4.224, right x=1.605 on solid spans),
//  the floor finish overlay at y≈0.256, and all furnishings/goods/signage.
//  No lights, no render targets; unlit "basic" materials carry the colour; toon for wood.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  PALETTE, toon, basic, glow, canvasTexture, roundRect, addGlowSprite, addContactShadow,
  FONT_JP, FONT_JP_BOLD, FONT_LATIN, mulberry32,
} from './lib.js';

const TAU = Math.PI * 2;
const IX0 = -4.24, IX1 = 1.62, IZ0 = -4.68, IZ1 = 0.60, FY = 0.25;
const BACK_Z = -4.655, LEFT_X = -4.224, RIGHT_X = 1.605;

// Canvas-friendly colour strings (kept in sync with the numeric palette below).
const S = {
  cream: '#fff0cf', paper: '#fff8e9', ivory: '#fff6e4', milk: '#fff4dd',
  butter: '#ffd66e', yellow: '#ffe28a', amber: '#ffb45a', orange: '#ff9248', tangerine: '#ff8a4c',
  coral: '#ff7466', rose: '#f26788', berry: '#e9506f', pink: '#ff9db8', blush: '#ffc7d2',
  teal: '#2aa3a0', tealDeep: '#155a65', tealDark: '#103f4b', tealInk: '#0c303a', mint: '#8fe3cf', seafoam: '#b8ecdf',
  green: '#56bd8e', leaf: '#3f9370', lime: '#b7e06a', sky: '#86c8ff', blue: '#5d9cf0', indigo: '#3d4c8c', navy: '#22305d',
  lilac: '#c1adff', violet: '#8a78e8', cocoa: '#7a4b3c', choco: '#4f2f26',
  wood: '#e2b182', woodLight: '#f4d5ae', woodDark: '#b88358',
  steel: '#c3cedb', steelDark: '#7d8ba0', slate: '#43536b', ink: '#1b2438', black: '#20242e', white: '#fffaf2',
};
const N = {
  cream: 0xfff0cf, paper: 0xfff8e9, ivory: 0xfff6e4, butter: 0xffd66e, amber: 0xffb45a, orange: 0xff9248,
  coral: 0xff7466, rose: 0xf26788, berry: 0xe9506f, pink: 0xff9db8,
  teal: 0x2aa3a0, tealDeep: 0x155a65, tealDark: 0x103f4b, mint: 0x8fe3cf, seafoam: 0xb8ecdf,
  green: 0x56bd8e, leaf: 0x3f9370, sky: 0x86c8ff, blue: 0x5d9cf0, indigo: 0x3d4c8c,
  lilac: 0xc1adff, cocoa: 0x7a4b3c, wood: 0xe2b182, woodLight: 0xf4d5ae, woodDark: 0xb88358,
  steel: 0xc3cedb, steelDark: 0x7d8ba0, slate: 0x4c5b72, ink: 0x1b2438, black: 0x20242e,
};

// ── canvas text + shape helpers ─────────────────────────────────────────────
function setFont(c, px, weight = 700, family = FONT_JP) { c.font = weight + ' ' + px + 'px ' + family; }
function txt(c, str, x, y, px, color, o = {}) {
  c.save();
  c.font = (o.weight ?? 700) + ' ' + px + 'px ' + (o.family ?? FONT_JP);
  c.fillStyle = color;
  c.textAlign = o.align ?? 'center';
  c.textBaseline = o.baseline ?? 'middle';
  if (o.stroke) { c.lineWidth = o.strokeW ?? Math.max(2, px * 0.12); c.strokeStyle = o.stroke; c.lineJoin = 'round'; c.strokeText(str, x, y); }
  if (o.maxW) { c.fillText(str, x, y, o.maxW); } else { c.fillText(str, x, y); }
  c.restore();
}
function pill(c, x, y, w, h, bg, label, color, px, o = {}) {
  c.save();
  roundRect(c, x, y, w, h, o.r ?? h / 2);
  c.fillStyle = bg; c.fill();
  if (o.stroke) { c.lineWidth = o.lw ?? 2; c.strokeStyle = o.stroke; c.stroke(); }
  if (label) txt(c, label, x + w / 2, y + h / 2 + px * 0.06, px, color, { weight: o.weight ?? 900, family: o.family ?? FONT_JP });
  c.restore();
}
function starburst(c, cx, cy, r1, r2, n, fill, stroke) {
  c.save(); c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * TAU - Math.PI / 2;
    const r = i % 2 === 0 ? r1 : r2;
    c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  c.closePath(); c.fillStyle = fill; c.fill();
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = 3; c.stroke(); }
  c.restore();
}
function snowflake(c, cx, cy, r, color, lw = 4) {
  c.save(); c.strokeStyle = color; c.lineWidth = lw; c.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); c.stroke();
    const bx = cx + Math.cos(a) * r * 0.62, by = cy + Math.sin(a) * r * 0.62;
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(bx, by);
      c.lineTo(bx + Math.cos(a + s * 0.9) * r * 0.32, by + Math.sin(a + s * 0.9) * r * 0.32); c.stroke();
    }
  }
  c.restore();
}
function sparkle(c, cx, cy, r, color) {
  c.save(); c.fillStyle = color; c.beginPath();
  c.moveTo(cx, cy - r); c.quadraticCurveTo(cx + r * 0.16, cy - r * 0.16, cx + r, cy);
  c.quadraticCurveTo(cx + r * 0.16, cy + r * 0.16, cx, cy + r); c.quadraticCurveTo(cx - r * 0.16, cy + r * 0.16, cx - r, cy);
  c.quadraticCurveTo(cx - r * 0.16, cy - r * 0.16, cx, cy - r); c.fill(); c.restore();
}
function drop(c, cx, cy, r, color) { // raindrop / water drop icon
  c.save(); c.fillStyle = color; c.beginPath();
  c.moveTo(cx, cy - r * 1.5); c.bezierCurveTo(cx + r * 0.25, cy - r * 0.7, cx + r, cy - r * 0.1, cx + r, cy + r * 0.35);
  c.arc(cx, cy + r * 0.35, r, 0, Math.PI); c.bezierCurveTo(cx - r, cy - r * 0.1, cx - r * 0.25, cy - r * 0.7, cx, cy - r * 1.5);
  c.fill(); c.restore();
}
// cute onigiri mascot (original generic food illustration — not character IP)
function onigiriMascot(c, cx, cy, r, o = {}) {
  c.save(); c.translate(cx, cy); c.rotate(o.rot ?? 0);
  const body = o.body ?? S.white, nori = o.nori ?? '#1d3a34';
  c.fillStyle = nori; roundRect(c, -r * 0.54, -r * 0.02, r * 1.08, r * 0.92, r * 0.16); c.fill();
  c.fillStyle = body; c.beginPath();
  c.moveTo(-r * 0.92, r * 0.62); c.quadraticCurveTo(-r * 1.02, r * 0.72, -r * 0.78, r * 0.74);
  c.lineTo(r * 0.78, r * 0.74); c.quadraticCurveTo(r * 1.02, r * 0.72, r * 0.92, r * 0.62);
  c.quadraticCurveTo(r * 0.42, -r * 0.2, r * 0.08, -r * 0.86); c.quadraticCurveTo(0, -r * 1.02, -r * 0.08, -r * 0.86);
  c.quadraticCurveTo(-r * 0.42, -r * 0.2, -r * 0.92, r * 0.62); c.fill();
  c.fillStyle = nori; roundRect(c, -r * 0.36, r * 0.2, r * 0.72, r * 0.58, r * 0.1); c.fill();
  if (o.face !== false) {
    c.fillStyle = '#2a2530';
    c.beginPath(); c.ellipse(-r * 0.22, -r * 0.08, r * 0.075, r * 0.1, 0, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(r * 0.22, -r * 0.08, r * 0.075, r * 0.1, 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,130,130,0.75)';
    c.beginPath(); c.ellipse(-r * 0.42, r * 0.12, r * 0.11, r * 0.07, 0, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(r * 0.42, r * 0.12, r * 0.11, r * 0.07, 0, 0, TAU); c.fill();
    c.strokeStyle = '#2a2530'; c.lineWidth = Math.max(2, r * 0.055); c.lineCap = 'round';
    c.beginPath(); c.arc(0, r * 0.02, r * 0.13, 0.2, Math.PI - 0.2); c.stroke();
  }
  c.restore();
}

function roundedTriGeo(w, h, r, depth, bevel) {
  // soft-cornered onigiri / sandwich wedge, bottom on y=0, front toward +z
  const sh = new THREE.Shape();
  sh.moveTo(-w / 2 + r, 0);
  sh.lineTo(w / 2 - r, 0);
  sh.quadraticCurveTo(w / 2, 0, w / 2 - r * 0.42, r);
  sh.lineTo(r * 0.46, h - r * 0.95);
  sh.quadraticCurveTo(0, h + r * 0.16, -r * 0.46, h - r * 0.95);
  sh.lineTo(-w / 2 + r * 0.42, r);
  sh.quadraticCurveTo(-w / 2, 0, -w / 2 + r, 0);
  const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 6 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

// ── floor / wall finish paintings (module-level, deterministic) ─────────────
function paintFloor(c, W, H) {
  // mapping: u = (x-IX0)/(IX1-IX0), v = (z-IZ0)/(IZ1-IZ0) (canvas top = back wall)
  const fx = (x) => (x - IX0) / (IX1 - IX0) * W;
  const fz = (z) => (z - IZ0) / (IZ1 - IZ0) * H;
  const mx = W / (IX1 - IX0), mz = H / (IZ1 - IZ0);

  c.fillStyle = '#ffdfb2'; c.fillRect(0, 0, W, H);
  // warm cream tiles with alternating tint + soft checker
  const TS = 0.44;
  for (let ix = 0; ix < Math.ceil((IX1 - IX0) / TS); ix++) {
    for (let iz = 0; iz < Math.ceil((IZ1 - IZ0) / TS); iz++) {
      const x0 = IX0 + ix * TS, z0 = IZ0 + iz * TS;
      const even = (ix + iz) % 2 === 0;
      c.fillStyle = even ? '#ffe9c2' : '#ffe0b4';
      c.fillRect(fx(x0) - 1, fz(z0) - 1, TS * mx + 2, TS * mz + 2);
      // tiny diamond inset at each tile centre on alternate tiles
      if ((ix * 3 + iz * 5) % 4 === 0) {
        const cxp = fx(x0 + TS / 2), czp = fz(z0 + TS / 2), r = 0.055 * mx;
        c.save(); c.globalAlpha = 0.5; c.fillStyle = '#f4d4a4';
        c.beginPath(); c.moveTo(cxp, czp - r * 0.75); c.lineTo(cxp + r, czp); c.lineTo(cxp, czp + r * 0.75); c.lineTo(cxp - r, czp); c.closePath(); c.fill(); c.restore();
      }
    }
  }
  // grout lines
  c.save(); c.strokeStyle = '#dcae78'; c.lineWidth = 2.6; c.globalAlpha = 0.95;
  for (let x = IX0; x <= IX1 + 0.01; x += TS) { c.beginPath(); c.moveTo(fx(x), 0); c.lineTo(fx(x), H); c.stroke(); }
  for (let z = IZ0; z <= IZ1 + 0.01; z += TS) { c.beginPath(); c.moveTo(0, fz(z)); c.lineTo(W, fz(z)); c.stroke(); }
  c.restore();

  // baked warm/cool light pools spilling from fixtures
  const pool = (wx, wz, r, col, a) => {
    const g = c.createRadialGradient(fx(wx), fz(wz), 0, fx(wx), fz(wz), r * mx);
    g.addColorStop(0, col.replace('A', String(a))); g.addColorStop(1, col.replace('A', '0'));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  };
  pool(-2.0, -3.15, 2.6, 'rgba(219,247,255,A)', 0.28);
  pool(-3.15, -2.5, 1.5, 'rgba(255,246,220,A)', 0.26);
  pool(-1.9, -1.5, 2.3, 'rgba(255,247,224,A)', 0.22);
  pool(1.1, -2.4, 1.5, 'rgba(255,214,150,A)', 0.26);
  pool(-0.5, 0.0, 1.2, 'rgba(255,236,200,A)', 0.2);
  // soft edge vignette so the walls feel grounded
  const vg = c.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0, 'rgba(160,104,50,0.20)'); vg.addColorStop(0.14, 'rgba(160,104,50,0)');
  vg.addColorStop(0.86, 'rgba(160,104,50,0)'); vg.addColorStop(1, 'rgba(160,104,50,0.16)');
  c.fillStyle = vg; c.fillRect(0, 0, W, H);

  // ── queue graphics near the register (POS at z≈-2.95, queue runs toward the entrance) ──
  // teal guide strip running beside the queue line
  c.save();
  c.fillStyle = '#2aa3a0';
  roundRect(c, fx(0.74), fz(-3.22), 0.066 * mx, 3.0 * mz, 0.033 * mx); c.fill();
  c.fillStyle = '#8fe3cf';
  roundRect(c, fx(0.758), fz(-3.14), 0.016 * mx, 2.84 * mz, 0.008 * mx); c.fill();
  // little chevrons along the strip, pointing toward the register (-z)
  c.fillStyle = '#fff6e2';
  for (let z = -0.55; z >= -2.95; z -= 0.48) {
    const px = fx(0.773), py = fz(z);
    c.beginPath(); c.moveTo(px - 0.034 * mx, py - 0.036 * mz); c.lineTo(px + 0.02 * mx, py); c.lineTo(px - 0.034 * mx, py + 0.036 * mz);
    c.lineTo(px - 0.012 * mx, py); c.closePath(); c.fill();
  }
  c.restore();

  // footprint pairs (two shoe-pill soles per waiting spot), toes toward the counter (+x)
  const footZ = [-2.95, -2.45, -1.95, -1.45, -0.95, -0.5];
  for (const z of footZ) {
    for (const sg of [-1, 1]) {
      const cxp = fx(0.47), czp = fz(z + sg * 0.088);
      const w = 0.2 * mx, h = 0.078 * mz;
      c.save();
      c.fillStyle = 'rgba(42,163,160,0.9)';
      roundRect(c, cxp - w / 2, czp - h / 2, w, h, h / 2); c.fill();
      c.fillStyle = 'rgba(255,248,232,0.74)';
      roundRect(c, cxp - w * 0.32, czp - h * 0.24, w * 0.62, h * 0.48, h * 0.24); c.fill();
      c.restore();
    }
    // coral waiting tick on the guide strip beside each spot
    c.save(); c.fillStyle = '#ff8a72'; c.beginPath(); c.arc(fx(0.773), fz(z + 0.24), 0.023 * mx, 0, TAU); c.fill(); c.restore();
  }
  // "レジ" pill at the head of the queue + coral arrow pointing at the counter
  c.save();
  c.fillStyle = '#2aa3a0'; roundRect(c, fx(0.27), fz(-3.3), 0.38 * mx, 0.16 * mz, 0.08 * mx); c.fill();
  c.strokeStyle = '#fff4dd'; c.lineWidth = 3; roundRect(c, fx(0.285), fz(-3.285), 0.35 * mx, 0.13 * mz, 0.065 * mx); c.stroke();
  txt(c, 'レジ', fx(0.46), fz(-3.3) + 2, 0.088 * mx, '#fff6e2', { weight: 900, family: FONT_JP });
  c.fillStyle = '#ff8a72';
  const rxp = fx(0.72), rzp = fz(-3.22);
  c.beginPath(); c.moveTo(rxp, rzp - 0.05 * mz); c.lineTo(rxp + 0.075 * mx, rzp); c.lineTo(rxp, rzp + 0.05 * mz); c.lineTo(rxp + 0.022 * mx, rzp); c.closePath(); c.fill();
  c.restore();
  // "お会計はこちら" floor copy near the entrance, with a little downward pointer
  c.save();
  txt(c, 'お会計はこちら', fx(0.36), fz(-0.16), 0.082 * mx, 'rgba(28,112,118,0.94)', { weight: 700, family: FONT_JP });
  c.fillStyle = 'rgba(28,112,118,0.94)';
  const ax = fx(0.745), ay = fz(-0.11);
  c.beginPath(); c.moveTo(ax - 0.04 * mx, ay - 0.028 * mz); c.lineTo(ax + 0.04 * mx, ay - 0.028 * mz); c.lineTo(ax, ay + 0.042 * mz); c.closePath(); c.fill();
  c.restore();
  // subtle entrance welcome-mat line just inside the door
  c.save();
  c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 3; c.setLineDash([12, 10]);
  c.strokeRect(fx(0.2), fz(-0.02), 1.1 * mx, 0.28 * mz);
  c.restore();
}

function paintWall(c, W, H, o = {}) {
  // generic warm cream wall + pale-wood wainscot + teal rail; H spans 2.77m of height
  const wainH = (o.wain ?? 1.0) / 2.77 * H;
  const g = c.createLinearGradient(0, 0, 0, H - wainH);
  g.addColorStop(0, '#fdf3de'); g.addColorStop(0.55, '#fbeed4'); g.addColorStop(1, '#f7e4c2');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // faint wide vertical stripes
  c.save(); c.globalAlpha = 0.5;
  const sw = W / 18;
  for (let i = 0; i < 18; i++) { c.fillStyle = i % 2 ? 'rgba(255,255,255,0.16)' : 'rgba(214,170,110,0.07)'; c.fillRect(i * sw, 0, sw, H - wainH); }
  c.restore();
  // wood wainscot
  c.fillStyle = '#edc793'; c.fillRect(0, H - wainH, W, wainH);
  const wg = c.createLinearGradient(0, H - wainH, 0, H);
  wg.addColorStop(0, 'rgba(255,241,215,0.42)'); wg.addColorStop(0.5, 'rgba(255,241,215,0)'); wg.addColorStop(1, 'rgba(120,74,40,0.22)');
  c.fillStyle = wg; c.fillRect(0, H - wainH, W, wainH);
  c.save(); c.strokeStyle = 'rgba(150,98,54,0.34)'; c.lineWidth = 2;
  for (let x = 0; x <= W; x += W / 24) { c.beginPath(); c.moveTo(x, H - wainH); c.lineTo(x, H); c.stroke(); }
  c.restore();
  // teal chair rail + thin gold pinline
  c.fillStyle = '#238a8d'; c.fillRect(0, H - wainH - 9, W, 13);
  c.fillStyle = '#ffd98a'; c.fillRect(0, H - wainH - 13, W, 4);
  c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(0, H - wainH - 9, W, 3);
  // teal baseboard
  c.fillStyle = '#1c6a72'; c.fillRect(0, H - 0.1 / 2.77 * H, W, 0.1 / 2.77 * H);
  c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(0, H - 0.1 / 2.77 * H, W, 3);
  // crown trim
  c.fillStyle = '#238a8d'; c.fillRect(0, 0, W, 0.055 / 2.77 * H);
  c.fillStyle = '#ffd98a'; c.fillRect(0, 0.055 / 2.77 * H, W, 4);
}

export function buildInterior(ctx = {}) {
  const G = new THREE.Group();
  G.name = 'interior';
  const R = mulberry32(0x0a11a7);
  const rnd = (a = 1, b) => (b === undefined ? R() * a : a + R() * (b - a));
  const pick = (arr) => arr[Math.floor(R() * arr.length) % arr.length];
  const anim = { pulse: [], steam: null, flicker: [] };

  // ── small scene helpers bound to this group ───────────────────────────────
  function quad(parent, w, h, mat, x, y, z, o = {}) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.order = 'YXZ';
    m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
    if (o.renderOrder !== undefined) m.renderOrder = o.renderOrder;
    if (o.name) m.name = o.name;
    parent.add(m);
    return m;
  }
  function texMat(pw, ph, draw, o = {}) {
    const tex = canvasTexture(pw, ph, (c, W, H) => { c.save(); draw(c, W, H); c.restore(); });
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: !!o.transparent, side: o.side ?? THREE.FrontSide });
    if (o.alphaTest) mat.alphaTest = o.alphaTest;
    if (o.depthWrite === false) mat.depthWrite = false;
    if (o.glow && o.glow !== 1) mat.color.setScalar(o.glow);
    return mat;
  }
  // textured plane from a paint callback
  function texPlane(parent, w, h, pw, ph, draw, x, y, z, o = {}) {
    const mat = texMat(pw, ph, draw, o);
    const m = quad(parent, w, h, mat, x, y, z, o);
    if (o.matOut) o.matOut.push(mat);
    return m;
  }
  function solidPlane(parent, w, h, color, x, y, z, o = {}) {
    const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: o.opacity !== undefined, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide, depthWrite: o.depthWrite ?? true });
    if (o.hdr) mat.color.multiplyScalar(o.hdr);
    return quad(parent, w, h, mat, x, y, z, o);
  }
  function tbox(parent, w, h, d, color, x, y, z, o = {}) {
    // toon box (furniture / wood / big forms that should take scene light)
    const mat = o.mat || toon(color, o.matOpts || {});
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.rotation.order = 'YXZ'; m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
    m.castShadow = false; m.receiveShadow = false;
    parent.add(m); return m;
  }
  function rbox(parent, w, h, d, r, color, x, y, z, o = {}) {
    const mat = o.mat || toon(color, o.matOpts || {});
    const geo = new RoundedBoxGeometry(w, h, d, o.seg ?? 2, Math.min(r, w / 2, h / 2, d / 2));
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.order = 'YXZ'; m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
    parent.add(m); return m;
  }

  // ── instancing registry ───────────────────────────────────────────────────
  const INST = {};
  const _v = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
  function defInst(name, geo, opts = {}) { INST[name] = { geo, list: [], opts }; }
  function put(name, x, y, z, o = {}) {
    const c = INST[name];
    if (!c) throw new Error('[interior] unknown instanced kind: ' + name);
    _e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ');
    _q.setFromEuler(_e);
    _v.set(x, y, z);
    _s.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
    c.list.push({ m: new THREE.Matrix4().compose(_v, _q, _s), color: o.color ?? 0xffffff });
  }
  function bar(x, y, z, w, h, d, color, o = {}) { put('bar', x, y, z, { sx: w, sy: h, sz: d, color, rx: o.rx, ry: o.ry, rz: o.rz }); }
  function glowBar(x, y, z, w, h, d, color = 0xfff3d8) { put('glowBar', x, y, z, { sx: w, sy: h, sz: d, color }); }

  // ── instanced geometries (unit goods sit on y=0, face +z) ─────────────────
  defInst('bar', new THREE.BoxGeometry(1, 1, 1));
  defInst('glowBar', new THREE.BoxGeometry(1, 1, 1), { hdr: 1.9 });
  // pillow snack bag
  defInst('bagBody', new RoundedBoxGeometry(0.148, 0.20, 0.055, 2, 0.026).translate(0, 0.10, 0));
  defInst('bagLabel', new RoundedBoxGeometry(0.108, 0.092, 0.012, 1, 0.01).translate(0, 0.092, 0.027));
  defInst('bagLogo', new RoundedBoxGeometry(0.07, 0.028, 0.011, 1, 0.012).translate(0, 0.155, 0.031));
  // boxes (snack boxes, ice cream lying flat, daily goods, cake boxes)
  defInst('boxBody', new RoundedBoxGeometry(0.10, 0.15, 0.06, 1, 0.008).translate(0, 0.075, 0));
  defInst('boxLabel', new RoundedBoxGeometry(0.074, 0.062, 0.012, 1, 0.006).translate(0, 0.088, 0.029));
  defInst('boxBand', new RoundedBoxGeometry(0.086, 0.022, 0.012, 1, 0.005).translate(0, 0.13, 0.0295));
  // cup noodles / dessert cups
  defInst('cupBody', new THREE.CylinderGeometry(0.052, 0.037, 0.112, 12).translate(0, 0.056, 0));
  defInst('cupBand', new THREE.CylinderGeometry(0.0478, 0.0435, 0.058, 12, 1, true).translate(0, 0.058, 0));
  defInst('cupLid', new THREE.CylinderGeometry(0.057, 0.057, 0.012, 12).translate(0, 0.119, 0));
  // PET bottles
  const bottlePts = [[0.001, 0], [0.029, 0], [0.033, 0.01], [0.033, 0.112], [0.030, 0.132], [0.021, 0.155], [0.013, 0.167], [0.013, 0.186]].map(([r, y]) => new THREE.Vector2(r, y));
  defInst('bottleBody', new THREE.LatheGeometry(bottlePts, 10));
  defInst('bottleLabel', new THREE.CylinderGeometry(0.0338, 0.0338, 0.082, 10, 1, true).translate(0, 0.092, 0));
  defInst('bottleAccent', new THREE.CylinderGeometry(0.0343, 0.0343, 0.017, 10, 1, true).translate(0, 0.118, 0));
  defInst('bottleCap', new THREE.CylinderGeometry(0.0152, 0.0152, 0.026, 8).translate(0, 0.198, 0));
  // cans
  defInst('canBody', new THREE.CylinderGeometry(0.030, 0.030, 0.114, 10).translate(0, 0.057, 0));
  defInst('canBand', new THREE.CylinderGeometry(0.0306, 0.0306, 0.048, 10, 1, true).translate(0, 0.064, 0));
  defInst('canRim', new THREE.CylinderGeometry(0.0265, 0.0265, 0.01, 10).translate(0, 0.12, 0));
  // generic soft chunks + round nuggets (bento fillings, toppings, fried chicken, eggs, etc.)
  defInst('chunk', new RoundedBoxGeometry(1, 1, 1, 1, 0.16));
  defInst('nugget', new THREE.SphereGeometry(0.5, 10, 8));
  // unit cylinder (oden daikon, paper cups, etc.)
  defInst('cyl', new THREE.CylinderGeometry(1, 1, 1, 12));
  // bento tray + rice bed
  defInst('bentoTray', new RoundedBoxGeometry(0.25, 0.042, 0.17, 2, 0.016).translate(0, 0.021, 0));
  defInst('bentoRice', new RoundedBoxGeometry(0.10, 0.03, 0.132, 1, 0.012).translate(-0.062, 0.046, 0));
  // onigiri: rounded triangle + nori band + flavour tape
  defInst('onigiriBody', roundedTriGeo(0.112, 0.108, 0.022, 0.034, 0.009));
  defInst('onigiriNori', new RoundedBoxGeometry(0.052, 0.062, 0.064, 1, 0.01).translate(0, 0.033, 0));
  defInst('onigiriTape', new RoundedBoxGeometry(0.05, 0.018, 0.014, 1, 0.005).translate(0, 0.074, 0.03));
  // sandwich pack: wedge + filling + tape
  defInst('sandwichBody', roundedTriGeo(0.128, 0.118, 0.024, 0.048, 0.011));
  defInst('sandwichFill', new RoundedBoxGeometry(0.072, 0.054, 0.02, 1, 0.012).translate(-0.004, 0.044, 0.033));
  defInst('sandwichTape', new RoundedBoxGeometry(0.08, 0.02, 0.012, 1, 0.005).translate(0, 0.087, 0.035));
  // noodle / salad bowls
  defInst('bowlBody', new THREE.CylinderGeometry(0.068, 0.048, 0.06, 14).translate(0, 0.03, 0));
  defInst('bowlTop', new THREE.CylinderGeometry(0.061, 0.061, 0.014, 14).translate(0, 0.064, 0));
  defInst('bowlRim', new THREE.TorusGeometry(0.066, 0.0075, 5, 16).rotateX(Math.PI / 2).translate(0, 0.068, 0));

  // ── floor finish overlay + grounding blobs ────────────────────────────────
  function buildFloor() {
    const fw = IX1 - IX0, fd = IZ1 - IZ0;
    const mat = texMat(1280, 1152, paintFloor, {});
    const m = quad(G, fw, fd, mat, (IX0 + IX1) / 2, FY + 0.006, (IZ0 + IZ1) / 2, { rx: -Math.PI / 2, name: 'interior-floor' });
    // contact AO under big fixtures
    addContactShadow(G, -2.15, -4.28, 4.6, 0.9, FY + 0.011, 0.42);
    addContactShadow(G, -3.86, -2.6, 1.25, 3.2, FY + 0.011, 0.36);
    addContactShadow(G, -2.02, -1.62, 3.15, 0.92, FY + 0.011, 0.34);
    addContactShadow(G, -2.12, -2.72, 2.95, 0.92, FY + 0.011, 0.34);
    addContactShadow(G, 1.25, -2.03, 1.25, 2.85, FY + 0.011, 0.34);
    addContactShadow(G, -0.75, -0.14, 1.3, 1.12, FY + 0.011, 0.32);
    addContactShadow(G, -2.75, 0.42, 2.55, 0.58, FY + 0.011, 0.28);
    addContactShadow(G, 0.12, 0.43, 0.5, 0.4, FY + 0.011, 0.28);
    return m;
  }

  // ── wall finish overlays (over lead's shell inner faces) ─────────────────
  function buildWalls() {
    const Hh = 2.77, cy = FY + Hh / 2;
    // back wall finish
    texPlane(G, IX1 - IX0, Hh, 1024, 480, (c, W, H) => paintWall(c, W, H, { wain: 0.98 }), (IX0 + IX1) / 2, cy, BACK_Z, { name: 'interior-back-wall' });
    // left wall finish (faces +x; local +x maps to world -z)
    texPlane(G, IZ1 - IZ0, Hh, 1024, 480, (c, W, H) => paintWall(c, W, H, { wain: 1.06 }), LEFT_X, cy, (IZ0 + IZ1) / 2, { ry: Math.PI / 2, name: 'interior-left-wall' });
    // right wall: ONLY the solid back stub z[-4.68,-3.95]. The wrap-around side glazing
    // (z -3.95..0.42) stays completely open at x≈1.62 — lead owns that shell/glass.
    texPlane(G, 0.73, Hh, 256, 480, (c, W, H) => paintWall(c, W, H, { wain: 1.0 }), RIGHT_X, cy, -4.315, { ry: -Math.PI / 2, name: 'interior-right-wall-back' });
    // slim teal corner pilasters on the back wall (finished edge, hides wrap seam)
    bar(IX0 + 0.035, 1.635, BACK_Z + 0.03, 0.07, Hh, 0.06, N.tealDeep);
    bar(IX1 - 0.035, 1.635, BACK_Z + 0.03, 0.07, Hh, 0.06, N.tealDeep);
    // slim warm pilaster beside the staff door / cooler junction is added in buildBackWall
  }

  // ── section builders (filled in below) ───────────────────────────────────
  // ═══════════════════════════════════════════════════════════════════════
  //  BACK WALL — cold-drink cooler bank, STAFF ONLY door, locker, clock
  // ═══════════════════════════════════════════════════════════════════════
  function buildBackWall() {
    const HX = (h) => parseInt(h.slice(1), 16);
    const drink = (kind, body, label, accent, cap) => ({ kind, body: HX(body), label: HX(label), accent: HX(accent), cap: cap ? HX(cap) : HX(accent) });
    // 6 cooler bays, each with its own drink family (in-world brands only)
    const BAYS = [
      [drink('bottle', '#7dbb6a', '#fff8ea', '#2f8b56', '#2f8b56'), drink('bottle', '#b98a52', '#fff3d8', '#8a5a2b', '#6a4a2b'), drink('bottle', '#93c97a', '#fffaf0', '#3a9a62', '#3a9a62'), drink('bottle', '#8a5a3f', '#ffefd4', '#d68a4c', '#5b3a28'), drink('can', '#6fae62', '#fff6e2', '#2f8b56', '#c9d2d8'), drink('bottle', '#c9a063', '#fff6e2', '#9a6a34', '#7a4f2b'), drink('bottle', '#a7d27b', '#fffaf0', '#2f8b56', '#2f8b56'), drink('can', '#8a5a3f', '#ffefd4', '#e09a5a', '#c9d2d8')],
      [drink('bottle', '#a8dcf5', '#ffffff', '#4aa8e0', '#4aa8e0'), drink('bottle', '#6fb8ee', '#ffffff', '#2a6fc2', '#ff8a4c'), drink('bottle', '#ffe072', '#ffffff', '#ffb43c', '#ffe072'), drink('bottle', '#8fdcc4', '#ffffff', '#2a9d8f', '#ff8a4c'), drink('bottle', '#c7ecf7', '#eaf9ff', '#67c4d8', '#67c4d8'), drink('can', '#ffe072', '#fffaf0', '#ffb43c', '#c9d2d8'), drink('bottle', '#9bd3f3', '#ffffff', '#2a7fd4', '#2a7fd4'), drink('bottle', '#5e9fe8', '#fff8e8', '#ffd66e', '#ffd66e')],
      [drink('bottle', '#a9e0ff', '#ffffff', '#3f9ce8', '#3f9ce8'), drink('bottle', '#ffc2d2', '#fffaf0', '#ff7a9a', '#ff7a9a'), drink('bottle', '#b7e8a8', '#fffaf0', '#56b270', '#56b270'), drink('bottle', '#7a4630', '#fff3dd', '#d8543c', '#d8543c'), drink('bottle', '#fff2c2', '#ffffff', '#ffc34a', '#ff9a4c'), drink('bottle', '#ffd98a', '#fffaf0', '#ff8a4c', '#ff8a4c'), drink('can', '#6b3e2c', '#fff3dd', '#e8544c', '#c9d2d8'), drink('can', '#ffd27a', '#fffaf0', '#ff8a4c', '#c9d2d8')],
      [drink('bottle', '#ffab4a', '#fffaf0', '#ff7f2e', '#ff9a3c'), drink('bottle', '#d7e66a', '#fffaf0', '#7fc45a', '#7fc45a'), drink('bottle', '#b79bf2', '#fffaf0', '#7c5bd6', '#7c5bd6'), drink('bottle', '#ffc0b8', '#fffaf0', '#ff7f8a', '#ff9a8c'), drink('bottle', '#f08aa8', '#fffaf0', '#d84a76', '#d84a76'), drink('bottle', '#ffd36b', '#fffaf0', '#ff9a3c', '#ff9a3c'), drink('can', '#ffab4a', '#fffaf0', '#ff7f2e', '#c9d2d8'), drink('can', '#b79bf2', '#fffaf0', '#7c5bd6', '#c9d2d8')],
      [drink('bottle', '#7b5238', '#fff0d6', '#e09a5a', '#4c3020'), drink('bottle', '#c79a72', '#fffaf0', '#8a5a3b', '#6b4735'), drink('carton', '#fff7e6', '#5d9cf0', '#ffd66e', '#5d9cf0'), drink('bottle', '#ffd2da', '#fffaf0', '#f0678a', '#f0678a'), drink('bottle', '#e3b987', '#fffaf0', '#b06a3d', '#8a5230'), drink('bottle', '#dfb690', '#fff6e4', '#6f8fe0', '#6f8fe0'), drink('can', '#5a3a2a', '#f6e3c2', '#e09a5a', '#c9d2d8'), drink('bottle', '#d8a878', '#fffaf0', '#a85f38', '#a85f38')],
      [drink('bottle', '#8cc878', '#f6fff0', '#3d9a5e', '#3d9a5e'), drink('bottle', '#cfe7a8', '#fffaf0', '#f0b24a', '#f0b24a'), drink('bottle', '#c49258', '#fff3dc', '#8a5a2b', '#8a5a2b'), drink('bottle', '#ffd98a', '#fffaf0', '#e8a23a', '#e8a23a'), drink('can', '#3f3a44', '#d9c8a8', '#c8904c', '#c9d2d8'), drink('bottle', '#b7e06a', '#22305d', '#ffe36e', '#ff7a4c'), drink('bottle', '#b98a52', '#fff3d8', '#8a5a2b', '#6a4a2b'), drink('can', '#ffd98a', '#fffaf0', '#e8a23a', '#c9d2d8')],
    ];
    function bottleAt(x, y, z, d, sc = 1) {
      put('bottleBody', x, y, z, { sx: sc, sy: sc, sz: sc, color: d.body });
      put('bottleLabel', x, y, z, { sx: sc, sy: sc, sz: sc, color: d.label });
      put('bottleAccent', x, y, z, { sx: sc, sy: sc, sz: sc, color: d.accent });
      put('bottleCap', x, y, z, { sx: sc, sy: sc, sz: sc, color: d.cap });
    }
    function canAt(x, y, z, d) {
      put('canBody', x, y, z, { color: d.body });
      put('canBand', x, y, z, { color: d.label });
      put('canRim', x, y, z, { color: 0xdfe7ed });
    }
    function cartonAt(x, y, z, d) {
      put('boxBody', x, y, z, { sx: 0.82, sy: 1.06, sz: 1.12, color: d.body });
      put('boxLabel', x, y, z, { sx: 0.82, sy: 1.06, sz: 1.12, color: d.label });
      put('boxBand', x, y, z, { sx: 0.82, sy: 1.06, sz: 1.12, color: d.accent });
    }

    const CX0 = -4.14, CX1 = -0.36, CW = CX1 - CX0, CCX = (CX0 + CX1) / 2;
    const BAYW = CW / 6;
    const SH = [0.60, 0.93, 1.26, 1.59, 1.92];

    // carcass
    rbox(G, CW + 0.06, 0.25, 0.47, 0.02, 0x1a5b66, CCX, 0.375, -4.435, { matOpts: { color: 0x1f6570 } });
    for (let i = 0; i < 13; i++) bar(CX0 + 0.22 + i * 0.278, 0.345, -4.197, 0.19, 0.045, 0.012, 0x0c3039);
    bar(CCX, 0.497, -4.194, CW, 0.035, 0.03, 0x0e3540);
    // side returns + interior ceiling (deep teal so the cool glow reads as a cavity)
    bar(CX0 + 0.028, 1.40, -4.41, 0.055, 1.82, 0.38, 0x0f3c47);
    bar(CX1 - 0.028, 1.40, -4.41, 0.055, 1.82, 0.38, 0x0f3c47);
    bar(CCX, 2.275, -4.41, CW - 0.08, 0.04, 0.38, 0x0c3540);

    // luminous back panel of the cooler
    texPlane(G, CW - 0.10, 1.78, 640, 384, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#f4fdff'); g.addColorStop(0.42, '#d8f4fb'); g.addColorStop(1, '#a9ddea');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      // soft vertical bay seams
      for (let k = 1; k < 6; k++) {
        const x = k * W / 6;
        const gg = c.createLinearGradient(x - 16, 0, x + 16, 0);
        gg.addColorStop(0, 'rgba(18,78,96,0)'); gg.addColorStop(0.5, 'rgba(18,78,96,0.24)'); gg.addColorStop(1, 'rgba(18,78,96,0)');
        c.fillStyle = gg; c.fillRect(x - 16, 0, 32, H);
      }
      // shadows cast under each shelf
      for (const sy of SH) {
        const yy = H - ((sy - 0.50) / 1.80) * H;
        const gg = c.createLinearGradient(0, yy - 6, 0, yy + 24);
        gg.addColorStop(0, 'rgba(16,74,92,0.32)'); gg.addColorStop(1, 'rgba(16,74,92,0)');
        c.fillStyle = gg; c.fillRect(0, yy - 6, W, 32);
      }
      // top light bloom + sparkles
      const rg = c.createRadialGradient(W * 0.5, 0, 8, W * 0.5, 0, W * 0.62);
      rg.addColorStop(0, 'rgba(255,255,255,0.85)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = rg; c.fillRect(0, 0, W, H * 0.7);
      c.fillStyle = 'rgba(255,255,255,0.65)';
      for (let i = 0; i < 26; i++) { const x = (i * 137.5) % W, y = 18 + ((i * 83) % (H - 40)); c.beginPath(); c.arc(x, y, 1.6 + (i % 3) * 0.7, 0, TAU); c.fill(); }
    }, CCX, 1.39, -4.60, { glow: 1.05, name: 'cooler-backglow' });

    // shelves + price rails + LED strips
    for (const sy of SH) {
      bar(CCX, sy - 0.013, -4.43, CW - 0.10, 0.024, 0.35, 0xdcecee);
      bar(CCX, sy - 0.04, -4.262, CW - 0.05, 0.042, 0.014, 0xfff6e4);
      glowBar(CCX, sy - 0.068, -4.253, CW - 0.14, 0.009, 0.008, 0xd2f3ff);
    }
    glowBar(CCX, 2.265, -4.235, CW - 0.16, 0.013, 0.014, 0xd6f5ff);

    // stock: 4 facings per bay per shelf, 2 deep, neat and full
    const colX = [-0.222, -0.074, 0.074, 0.222];
    for (let b = 0; b < 6; b++) {
      const bc = CX0 + BAYW * (b + 0.5);
      for (let s = 0; s < 5; s++) {
        const items = BAYS[b];
        for (let c = 0; c < 4; c++) {
          const d = items[(s * 2 + c + b * 3) % items.length];
          const x = bc + colX[c];
          if (d.kind === 'can') { canAt(x, SH[s], -4.338, d); canAt(x, SH[s], -4.404, d); }
          else if (d.kind === 'carton') { cartonAt(x, SH[s], -4.338, d); cartonAt(x, SH[s], -4.406, d); }
          else { bottleAt(x, SH[s], -4.336, d); bottleAt(x, SH[s], -4.404, d); }
          // little shelf price tag (coral/butter pop every so often)
          const m = (s * 3 + c + b) % 7;
          const tagCol = m === 0 ? 0xff8f7a : m === 3 ? 0xffd66e : 0xfffaf0;
          bar(x, SH[s] - 0.04, -4.25, 0.052, 0.028, 0.009, tagCol);
          if (m === 0) bar(x, SH[s] - 0.04, -4.244, 0.026, 0.008, 0.006, 0xfff6e2);
        }
      }
    }

    // door frames: 7 mullions, top/bottom rails, handles
    for (let k = 0; k <= 6; k++) {
      const x = CX0 + k * BAYW;
      bar(x, 1.40, -4.195, k === 0 || k === 6 ? 0.062 : 0.044, 1.81, 0.08, 0x0f3a45);
      if (k > 0 && k < 6) bar(x, 1.40, -4.152, 0.018, 1.81, 0.012, 0x2a7c88);
    }
    bar(CCX, 2.296, -4.195, CW + 0.05, 0.052, 0.085, 0x0f3a45);
    bar(CCX, 0.512, -4.195, CW + 0.05, 0.068, 0.09, 0x0f3a45);
    for (let k = 0; k < 6; k++) {
      const hx = CX0 + (k + 1) * BAYW - 0.082;
      bar(hx, 1.27, -4.15, 0.02, 0.33, 0.03, 0xdfe8ef);
      bar(hx, 1.115, -4.168, 0.028, 0.024, 0.03, 0x9fb3c0);
      bar(hx, 1.425, -4.168, 0.028, 0.024, 0.03, 0x9fb3c0);
      glowBar(hx - 0.014, 1.27, -4.146, 0.006, 0.28, 0.009, 0xffffff);
    }
    // subtle glass sheen in front of the goods
    const sheenMat = texMat(1024, 512, (c, W, H) => {
      c.clearRect(0, 0, W, H);
      const band = (x, w, a) => { c.fillStyle = 'rgba(255,255,255,' + a + ')'; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + w, 0); c.lineTo(x + w - H * 0.55, H); c.lineTo(x - H * 0.55, H); c.closePath(); c.fill(); };
      band(W * 0.06, 70, 0.085); band(W * 0.09, 18, 0.07);
      band(W * 0.38, 46, 0.06); band(W * 0.66, 90, 0.07); band(W * 0.70, 20, 0.06);
      band(W * 0.9, 48, 0.06);
      const tg = c.createLinearGradient(0, 0, 0, H * 0.22);
      tg.addColorStop(0, 'rgba(255,255,255,0.20)'); tg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = tg; c.fillRect(0, 0, W, H * 0.22);
    }, { transparent: true, depthWrite: false, side: THREE.DoubleSide });
    quad(G, CW - 0.08, 1.76, sheenMat, CCX, 1.40, -4.146, { renderOrder: 6, name: 'cooler-glass-sheen' });

    // header lightbox "つめたいお飲み物 / COLD DRINKS" + category pills
    rbox(G, CW + 0.08, 0.41, 0.50, 0.03, 0x144c58, CCX, 2.50, -4.43);
    bar(CCX, 2.712, -4.41, CW + 0.06, 0.026, 0.46, 0x0c303a);
    const hdr = texPlane(G, CW, 0.34, 1600, 144, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#0c3a47'); g.addColorStop(0.5, '#155a66'); g.addColorStop(1, '#0f4854');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = '#8fe3cf'; c.fillRect(0, 0, W, 5); c.fillStyle = '#ffd66e'; c.fillRect(0, H - 4, W, 4);
      for (let i = 0; i < 22; i++) { c.fillStyle = 'rgba(200,246,255,' + (0.14 + (i % 4) * 0.08) + ')'; c.beginPath(); c.arc(40 + (i * 173) % (W - 60), 16 + (i * 53) % 108, 2 + (i % 3), 0, TAU); c.fill(); }
      snowflake(c, 54, 72, 27, '#b8f2f5', 5);
      txt(c, 'つめたいお飲み物', 100, 57, 68, '#f4fdff', { weight: 900, align: 'left' });
      c.save(); c.font = '700 25px ' + FONT_LATIN; c.fillStyle = '#a7ecf5'; c.textAlign = 'left'; c.textBaseline = 'middle';
      c.fillText('C O L D   D R I N K S', 104, 113); c.restore();
      const pills = [['お茶', 86], ['お水', 86], ['炭酸', 86], ['ジュース', 124], ['コーヒー', 140], ['乳製品', 128]];
      let px = W - 18; for (let i = pills.length - 1; i >= 0; i--) px -= pills[i][1]; px -= (pills.length - 1) * 9;
      for (let i = 0; i < pills.length; i++) {
        const [label, w] = pills[i];
        roundRect(c, px, 48, w, 48, 24); c.fillStyle = 'rgba(255,255,255,0.11)'; c.fill();
        c.strokeStyle = 'rgba(167,236,245,0.85)'; c.lineWidth = 2.5; c.stroke();
        txt(c, label, px + w / 2, 73, label.length >= 4 ? 25 : 27, '#f4fdff', { weight: 700 });
        px += w + 9;
      }
    }, CCX, 2.50, -4.173, { glow: 1.1, name: 'cooler-header' });
    anim.pulse.push({ mat: hdr.material, base: 1.1, amp: 0.022, speed: 0.8, phase: 0.4 });

    // ── STAFF ONLY door ────────────────────────────────────────────────
    const DCX = 0.52, DW = 0.92, DH = 2.07, DCY = 0.25 + DH / 2;
    texPlane(G, DW, DH, 400, 900, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#237784'); g.addColorStop(0.55, '#1b6570'); g.addColorStop(1, '#14535e');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(255,240,207,0.34)'; c.lineWidth = 5; roundRect(c, 15, 15, W - 30, H - 30, 16); c.stroke();
      // porthole window with cool glow + sheen
      c.save(); roundRect(c, 112, 70, 176, 214, 26); c.clip();
      const wg = c.createLinearGradient(0, 70, 0, 284); wg.addColorStop(0, '#e8fcff'); wg.addColorStop(0.6, '#a9e4ec'); wg.addColorStop(1, '#77c7d6');
      c.fillStyle = wg; c.fillRect(112, 70, 176, 214);
      c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.moveTo(150, 70); c.lineTo(205, 70); c.lineTo(150, 284); c.lineTo(95, 284); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.3)'; c.beginPath(); c.moveTo(228, 70); c.lineTo(250, 70); c.lineTo(195, 284); c.lineTo(173, 284); c.closePath(); c.fill();
      snowflake(c, 236, 130, 18, 'rgba(30,120,136,0.55)', 4);
      c.restore();
      roundRect(c, 112, 70, 176, 214, 26); c.strokeStyle = '#0f3c47'; c.lineWidth = 11; c.stroke();
      c.strokeStyle = 'rgba(255,240,207,0.55)'; c.lineWidth = 3; roundRect(c, 122, 80, 156, 194, 18); c.stroke();
      // STAFF ONLY plate
      roundRect(c, 56, 324, 288, 118, 18); c.fillStyle = '#fff4dc'; c.fill();
      c.strokeStyle = '#ffcf6e'; c.lineWidth = 5; c.stroke();
      c.save(); c.font = '900 37px ' + FONT_LATIN; c.fillStyle = '#155a65'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('S T A F F   O N L Y', W / 2, 362); c.restore();
      txt(c, '関係者以外立入禁止', W / 2, 407, 31, '#d8543c', { weight: 900 });
      // push bar
      roundRect(c, 100, 492, 200, 36, 12); c.fillStyle = '#c7d3de'; c.fill();
      roundRect(c, 100, 492, 200, 13, 7); c.fillStyle = 'rgba(255,255,255,0.65)'; c.fill();
      c.fillStyle = '#8ea0b2'; roundRect(c, 116, 526, 26, 16, 5); c.fill(); roundRect(c, 258, 526, 26, 16, 5); c.fill();
      // small notice sheet
      roundRect(c, 270, 610, 86, 108, 8); c.fillStyle = '#fff8e8'; c.fill();
      c.fillStyle = '#ffd66e'; c.fillRect(270, 610, 86, 22);
      txt(c, 'おしらせ', 313, 622, 15, '#7a4b3c', { weight: 700 });
      c.fillStyle = '#d9b58c'; for (let i = 0; i < 4; i++) c.fillRect(282, 646 + i * 15, 62 - (i % 2) * 14, 5);
      // kick plate
      const kg = c.createLinearGradient(0, 812, 0, 892); kg.addColorStop(0, '#d3dde6'); kg.addColorStop(1, '#9dafbf');
      c.fillStyle = kg; roundRect(c, 22, 812, W - 44, 74, 8); c.fill();
      c.strokeStyle = 'rgba(40,60,80,0.35)'; c.lineWidth = 3; c.stroke();
      for (let i = 0; i < 11; i++) { c.fillStyle = 'rgba(60,84,104,0.3)'; c.fillRect(54 + i * 28, 842, 12, 6); }
      const sg = c.createLinearGradient(0, H - 26, 0, H); sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(0,0,0,0.24)'); c.fillStyle = sg; c.fillRect(0, H - 26, W, 26);
    }, DCX, DCY, -4.612, { name: 'staff-door' });
    // door frame
    bar(DCX - DW / 2 - 0.035, 1.30, -4.596, 0.06, 2.16, 0.085, 0xf7e6c8);
    bar(DCX + DW / 2 + 0.035, 1.30, -4.596, 0.06, 2.16, 0.085, 0xf7e6c8);
    bar(DCX, 2.355, -4.596, DW + 0.13, 0.062, 0.09, 0xf7e6c8);
    bar(DCX, 2.398, -4.588, DW + 0.13, 0.016, 0.06, 0xffd66e);
    bar(DCX - DW / 2 - 0.074, 1.30, -4.59, 0.03, 2.2, 0.1, 0x1b6a75);
    bar(DCX + DW / 2 + 0.074, 1.30, -4.59, 0.03, 2.2, 0.1, 0x1b6a75);

    // coral apron hanging on a hook on the door (original, no people)
    bar(0.84, 1.905, -4.585, 0.05, 0.035, 0.04, 0xcfd8df);
    bar(0.84, 1.925, -4.57, 0.03, 0.03, 0.06, 0x9fb0c0);
    texPlane(G, 0.25, 0.62, 180, 446, (c, W, H) => {
      c.clearRect(0, 0, W, H);
      c.strokeStyle = '#ffd66e'; c.lineWidth = 9; c.lineCap = 'round';
      c.beginPath(); c.moveTo(W * 0.34, 66); c.quadraticCurveTo(W * 0.5, 4, W * 0.66, 66); c.stroke();
      c.fillStyle = '#ff7b6c'; c.beginPath();
      c.moveTo(W * 0.3, 54); c.quadraticCurveTo(W * 0.5, 44, W * 0.7, 54);
      c.lineTo(W * 0.9, 400); c.quadraticCurveTo(W * 0.5, 430, W * 0.1, 400); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.moveTo(W * 0.3, 54); c.lineTo(W * 0.42, 54); c.lineTo(W * 0.26, 405); c.lineTo(W * 0.1, 400); c.closePath(); c.fill();
      c.strokeStyle = '#ffe1a6'; c.lineWidth = 8;
      c.beginPath(); c.moveTo(W * 0.12, 240); c.quadraticCurveTo(-8, 262, W * 0.02, 300); c.stroke();
      c.beginPath(); c.moveTo(W * 0.88, 240); c.quadraticCurveTo(W + 8, 262, W * 0.98, 300); c.stroke();
      c.fillStyle = '#fff3d8'; roundRect(c, W * 0.28, 250, W * 0.44, 96, 14); c.fill();
      c.strokeStyle = '#ffd66e'; c.lineWidth = 4; roundRect(c, W * 0.28, 250, W * 0.44, 96, 14); c.stroke();
      txt(c, 'AMA', W * 0.5, 286, 34, '#1b6a75', { weight: 700, family: FONT_LATIN });
      drop(c, W * 0.5, 320, 8, '#ff8a72');
      c.fillStyle = '#fff3d8'; c.beginPath(); c.arc(W * 0.32, 60, 6, 0, TAU); c.fill(); c.beginPath(); c.arc(W * 0.68, 60, 6, 0, TAU); c.fill();
    }, 0.84, 1.565, -4.588, { transparent: true, depthWrite: false, alphaTest: 0.03, renderOrder: 3, name: 'apron' });

    // wall clock above the door (hands at 9:41 — a rainy-night shift)
    const CLK = { x: 0.52, y: 2.59, z: -4.60 };
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.016, 8, 30), new THREE.MeshBasicMaterial({ color: 0x134a55, toneMapped: false }));
    rim.position.set(CLK.x, CLK.y, CLK.z + 0.012); G.add(rim);
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.136, 30), new THREE.MeshBasicMaterial({ color: 0x0e3742, toneMapped: false }));
    back.position.set(CLK.x, CLK.y, CLK.z); G.add(back);
    texPlane(G, 0.25, 0.25, 256, 256, (c, W, H) => {
      c.clearRect(0, 0, W, H);
      c.fillStyle = '#fff7e6'; c.beginPath(); c.arc(128, 128, 128, 0, TAU); c.fill();
      c.strokeStyle = '#ffd66e'; c.lineWidth = 5; c.beginPath(); c.arc(128, 128, 116, 0, TAU); c.stroke();
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU; const r1 = i % 3 === 0 ? 92 : 100;
        c.strokeStyle = i % 3 === 0 ? '#1b5c68' : '#9a8a72'; c.lineWidth = i % 3 === 0 ? 8 : 4; c.lineCap = 'round';
        c.beginPath(); c.moveTo(128 + Math.sin(a) * r1, 128 - Math.cos(a) * r1); c.lineTo(128 + Math.sin(a) * 110, 128 - Math.cos(a) * 110); c.stroke();
      }
      txt(c, '12', 128, 46, 25, '#1b5c68', { weight: 900, family: FONT_LATIN });
      txt(c, '3', 208, 130, 25, '#1b5c68', { weight: 900, family: FONT_LATIN });
      txt(c, '6', 128, 210, 25, '#1b5c68', { weight: 900, family: FONT_LATIN });
      txt(c, '9', 48, 130, 25, '#1b5c68', { weight: 900, family: FONT_LATIN });
      const hand = (frac, len, w, col, tail = 0) => { const a = frac * TAU; c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(128 - Math.sin(a) * tail, 128 + Math.cos(a) * tail); c.lineTo(128 + Math.sin(a) * len, 128 - Math.cos(a) * len); c.stroke(); };
      hand((9 + 41 / 60) / 12, 58, 11, '#1e2d3c', 10);
      hand(41 / 60, 90, 8, '#1e2d3c', 12);
      hand(17 / 60, 96, 3.5, '#ff7b6c', 14);
      c.fillStyle = '#ffcf6e'; c.beginPath(); c.arc(128, 128, 9, 0, TAU); c.fill();
      c.fillStyle = '#1e2d3c'; c.beginPath(); c.arc(128, 128, 4, 0, TAU); c.fill();
      txt(c, 'AMA', 128, 164, 17, '#1b6a75', { weight: 700, family: FONT_LATIN });
    }, CLK.x, CLK.y, CLK.z + 0.03, { name: 'wall-clock' });

    // ── supply locker + notice board (right of the staff door) ─────────
    const LKX = 1.315, LKW = 0.54, LKZ = -4.47;
    tbox(G, LKW, 1.50, 0.30, 0xe9d2aa, LKX, 1.0, LKZ);
    bar(LKX, 1.758, LKZ, LKW + 0.035, 0.035, 0.33, 0xf6e3c2);
    bar(LKX, 0.315, -4.316, LKW - 0.02, 0.075, 0.02, 0x134a55);
    solidPlane(G, 0.25, 1.36, 0xfff3dd, LKX - 0.132, 1.0, -4.318, {});
    solidPlane(G, 0.25, 1.36, 0xfdeed4, LKX + 0.132, 1.0, -4.318, {});
    bar(LKX, 1.0, -4.313, 0.012, 1.38, 0.014, 0xb19062);
    bar(LKX - 0.255, 1.0, -4.312, 0.012, 1.38, 0.014, 0xb19062);
    bar(LKX + 0.255, 1.0, -4.312, 0.012, 1.38, 0.014, 0xb19062);
    bar(LKX - 0.045, 1.02, -4.295, 0.022, 0.13, 0.028, 0x1d5b66);
    bar(LKX + 0.045, 1.02, -4.295, 0.022, 0.13, 0.028, 0x1d5b66);
    for (let i = 0; i < 3; i++) { bar(LKX - 0.132, 1.59 + i * 0.036, -4.31, 0.15, 0.014, 0.012, 0xc3a273); bar(LKX + 0.132, 1.59 + i * 0.036, -4.31, 0.15, 0.014, 0.012, 0xc3a273); }
    for (const [lx, label] of [[LKX - 0.132, '備 品'], [LKX + 0.132, 'スタッフ用']]) {
      texPlane(G, 0.17, 0.068, 200, 80, (c, W, H) => {
        c.fillStyle = '#1d5b66'; roundRect(c, 2, 2, W - 4, H - 4, 14); c.fill();
        c.strokeStyle = '#ffd66e'; c.lineWidth = 4; roundRect(c, 7, 7, W - 14, H - 14, 10); c.stroke();
        txt(c, label, W / 2, H / 2 + 2, 40, '#fff4dc', { weight: 900 });
      }, lx, 1.325, -4.305, { name: 'locker-label' });
    }
    // potted trailing plant on the locker top
    put('cyl', 1.485, 1.845, -4.455, { sx: 0.072, sy: 0.12, sz: 0.072, color: N.coral });
    put('cyl', 1.485, 1.885, -4.455, { sx: 0.086, sy: 0.03, sz: 0.086, color: 0xffe2c4 });
    put('cyl', 1.485, 1.905, -4.455, { sx: 0.062, sy: 0.012, sz: 0.062, color: 0x3d3529 });
    const leaf = (x, y, z, sx, sy, sz, rz, color) => put('nugget', x, y, z, { sx, sy, sz, rz, color });
    leaf(1.43, 1.955, -4.44, 0.11, 0.035, 0.065, 0.5, 0x56bd8e); leaf(1.54, 1.965, -4.44, 0.12, 0.035, 0.07, -0.5, 0x3f9370);
    leaf(1.48, 2.005, -4.42, 0.10, 0.035, 0.075, 0.05, 0x7ed49a); leaf(1.40, 1.90, -4.40, 0.10, 0.03, 0.06, 0.9, 0x3f9370);
    leaf(1.55, 1.82, -4.33, 0.085, 0.03, 0.06, -1.0, 0x56bd8e); leaf(1.53, 1.72, -4.325, 0.075, 0.028, 0.055, -1.2, 0x4fa87c);
    leaf(1.41, 1.80, -4.33, 0.07, 0.028, 0.05, 0.9, 0x7ed49a);

    // staff notice board above the locker
    texPlane(G, 0.50, 0.62, 360, 446, (c, W, H) => {
      c.fillStyle = '#8a5a3c'; roundRect(c, 0, 0, W, H, 18); c.fill();
      c.fillStyle = '#e7c28f'; roundRect(c, 12, 12, W - 24, H - 24, 12); c.fill();
      for (let i = 0; i < 70; i++) { c.fillStyle = 'rgba(140,92,48,0.16)'; c.beginPath(); c.arc(20 + (i * 73) % (W - 40), 20 + (i * 47) % (H - 40), 2 + (i % 2), 0, TAU); c.fill(); }
      c.save(); c.translate(28, 30); c.rotate(-0.035);
      c.fillStyle = '#fff4dc'; c.fillRect(0, 0, 178, 232);
      c.fillStyle = '#ff7b6c'; c.fillRect(0, 0, 178, 62);
      txt(c, 'スタッフ募集', 89, 34, 31, '#fff8ea', { weight: 900 });
      onigiriMascot(c, 52, 126, 40);
      txt(c, 'いっしょに', 136, 102, 21, '#1b5a66', { weight: 700 });
      txt(c, '働きませんか', 136, 130, 17, '#1b5a66', { weight: 700 });
      c.fillStyle = '#ffd66e'; roundRect(c, 16, 172, 146, 44, 12); c.fill();
      txt(c, '時給 1,200円〜', 89, 196, 25, '#7a4b3c', { weight: 900 });
      c.fillStyle = '#e8544c'; c.beginPath(); c.arc(89, 12, 13, 0, TAU); c.fill();
      c.restore();
      c.save(); c.translate(216, 34); c.rotate(0.04);
      c.fillStyle = '#fffaf0'; c.fillRect(0, 0, 118, 150);
      c.fillStyle = '#2aa3a0'; c.fillRect(0, 0, 118, 30);
      txt(c, '11月 シフト', 59, 16, 17, '#fff8e6', { weight: 700 });
      c.fillStyle = '#c9b48e'; for (let r = 0; r < 6; r++) for (let q = 0; q < 4; q++) c.fillRect(12 + q * 25, 44 + r * 16, 18, 7);
      c.fillStyle = '#ff8f7a'; c.beginPath(); c.arc(68, 8, 6, 0, TAU); c.fill();
      c.restore();
      c.save(); c.translate(222, 206); c.rotate(-0.07); c.fillStyle = '#ffe37e'; c.fillRect(0, 0, 108, 96); txt(c, 'まかない', 54, 30, 20, '#7a4b3c', { weight: 700 }); txt(c, 'カレー', 54, 62, 24, '#7a4b3c', { weight: 900 }); c.restore();
      c.save(); c.translate(36, 286); c.rotate(0.05); c.fillStyle = '#b8ecdf'; c.fillRect(0, 0, 166, 112); txt(c, '冬の新作', 83, 30, 22, '#155a65', { weight: 900 }); txt(c, 'おでん 全品80円', 83, 62, 20, '#155a65', { weight: 700 }); txt(c, '12/1〜', 83, 90, 19, '#d8543c', { weight: 900 }); c.restore();
      for (const [px, py] of [[44, 42], [292, 48], [270, 218], [120, 300], [318, 250]]) { c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(px, py, 6, 0, TAU); c.fill(); c.fillStyle = 'rgba(120,70,30,0.45)'; c.beginPath(); c.arc(px + 1.5, py + 1.5, 3, 0, TAU); c.fill(); }
    }, LKX, 2.2, -4.648, { name: 'staff-board' });

    // ── fire extinguisher in the niche between cooler and staff door ──
    const EXT = { x: -0.215, z: -4.44 };
    const extBody = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.064, 0.36, 16), toon(0xf06052));
    extBody.position.set(EXT.x, 0.47, EXT.z); G.add(extBody);
    put('cyl', EXT.x, 0.67, EXT.z, { sx: 0.05, sy: 0.06, sz: 0.05, color: 0x3b404c });
    put('cyl', EXT.x, 0.275, EXT.z, { sx: 0.066, sy: 0.05, sz: 0.066, color: 0x2b303c });
    bar(EXT.x, 0.715, EXT.z, 0.035, 0.1, 0.035, 0x2b303c);
    bar(EXT.x + 0.07, 0.73, EXT.z, 0.17, 0.026, 0.03, 0x2b303c, { rz: -0.22 });
    const hoseCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(EXT.x - 0.01, 0.70, EXT.z + 0.02), new THREE.Vector3(EXT.x - 0.11, 0.62, EXT.z + 0.07), new THREE.Vector3(EXT.x - 0.115, 0.46, EXT.z + 0.1), new THREE.Vector3(EXT.x - 0.085, 0.37, EXT.z + 0.12)]);
    const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 12, 0.014, 6, false), new THREE.MeshBasicMaterial({ color: 0x232a36, toneMapped: false })); G.add(hose);
    put('cyl', EXT.x - 0.083, 0.345, EXT.z + 0.125, { sx: 0.024, sy: 0.08, sz: 0.024, rx: 0.5, color: 0x1f2530 });
    texPlane(G, 0.10, 0.16, 110, 176, (c, W, H) => {
      c.clearRect(0, 0, W, H); c.fillStyle = '#fff4dc'; roundRect(c, 2, 2, W - 4, H - 4, 10); c.fill();
      c.strokeStyle = '#e8544c'; c.lineWidth = 5; roundRect(c, 8, 8, W - 16, H - 16, 6); c.stroke();
      txt(c, '消火器', W / 2, 62, 34, '#e8544c', { weight: 900 });
      drop(c, W / 2, 118, 10, '#e8544c');
      txt(c, 'FIRE', W / 2, 154, 22, '#7a4b3c', { weight: 900, family: FONT_LATIN });
    }, EXT.x, 0.475, -4.372, { name: 'extinguisher-label' });
    texPlane(G, 0.22, 0.1, 220, 100, (c, W, H) => {
      c.fillStyle = '#e8544c'; roundRect(c, 0, 0, W, H, 12); c.fill();
      txt(c, '消火器', W / 2, H / 2 + 2, 48, '#fff6e2', { weight: 900 });
    }, -0.215, 1.22, -4.64, { name: 'extinguisher-plate' });

    // ── delivery crates behind the counter ─────────────────────────────
    rbox(G, 0.42, 0.27, 0.34, 0.035, 0x279a9a, 1.28, 0.385, -4.03, { ry: 0.05 });
    bar(1.28, 0.522, -4.03, 0.36, 0.012, 0.28, 0x0f4a54);
    rbox(G, 0.40, 0.25, 0.32, 0.035, 0xff7b6c, 1.27, 0.635, -4.03, { ry: -0.1 });
    bar(1.27, 0.762, -4.03, 0.33, 0.012, 0.25, 0xa84b40);
    bar(1.28, 0.42, -3.862, 0.20, 0.075, 0.012, 0xfff2d8);
    bar(1.28, 0.42, -3.855, 0.065, 0.022, 0.008, 0xff8f7a);
    bar(1.29, 0.685, -3.878, 0.2, 0.07, 0.012, 0xfff2d8);
    bar(1.29, 0.685, -3.871, 0.06, 0.02, 0.008, 0x1d6a75);
    bottleAt(1.165, 0.60, -4.09, { body: 0xa9e0ff, label: 0xffffff, accent: 0x3f9ce8, cap: 0x3f9ce8 }, 1.02);
    bottleAt(1.26, 0.60, -4.04, { body: 0x7dbb6a, label: 0xfff8ea, accent: 0x2f8b56, cap: 0x2f8b56 }, 1.02);
    bottleAt(1.355, 0.60, -4.09, { body: 0xffab4a, label: 0xfffaf0, accent: 0xff7f2e, cap: 0xff9a3c }, 1.02);
  }
  // ═══════════════════════════════════════════════════════════════════════
  //  LEFT WALL — hero open chilled case: bento, onigiri, sandwiches, bowls, sweets
  //  z∈[-4.02,-1.16] (multi-deck steps back as it rises), facing +x
  // ═══════════════════════════════════════════════════════════════════════
  function buildLeftCase() {
    const CZ0 = -4.02, CZ1 = -1.16, CZ = (CZ0 + CZ1) / 2, CL = CZ1 - CZ0; // 2.86
    const BX = -4.19;                              // back panel x
    const LV = [
      { top: 0.535, fx: -3.655 },                  // base deck
      { top: 0.86, fx: -3.70 },
      { top: 1.16, fx: -3.74 },
      { top: 1.46, fx: -3.78 },
      { top: 1.76, fx: -3.82 },
    ];

    // ── carcass ────────────────────────────────────────────────────────
    rbox(G, 0.57, 0.25, CL, 0.02, 0x1b5f6b, -3.915, 0.375, CZ, { matOpts: { color: 0x1f6570 } });
    for (let i = 0; i < 7; i++) bar(-3.628, 0.30, CZ - 1.2 + i * 0.4, 0.02, 0.04, 0.26, 0x0d3540);
    // deck + shelves (pale wood, toon so they take the warm room light)
    tbox(G, 0.54, 0.035, CL - 0.02, 0xf7e0bc, -3.925, 0.5175, CZ);
    for (let i = 1; i < 5; i++) {
      const fx = LV[i].fx;
      tbox(G, (fx - BX) - 0.01, 0.03, CL - 0.02, 0xf6dcb6, (BX + fx) / 2, LV[i].top - 0.015, CZ);
      // cream price rail + warm LED lip + little tags
      bar(fx + 0.004, LV[i].top - 0.034, CZ, 0.014, 0.038, CL - 0.06, 0xfff6e4);
      glowBar(fx + 0.012, LV[i].top - 0.062, CZ, 0.012, 0.012, CL - 0.18, 0xfff0c8);
      const nTags = 10;
      for (let k = 0; k < nTags; k++) {
        const zz = CZ0 + 0.18 + k * ((CL - 0.36) / (nTags - 1));
        const cc = (k + i) % 4 === 0 ? 0xff8f7a : (k + i) % 7 === 3 ? 0xffd66e : 0xfffaf0;
        bar(fx + 0.015, LV[i].top - 0.034, zz, 0.01, 0.03, 0.052, cc);
        if (cc === 0xff8f7a) bar(fx + 0.021, LV[i].top - 0.034, zz, 0.005, 0.008, 0.026, 0xfff6e2);
      }
    }
    // base deck front band (cream + teal + むすび badge)
    texPlane(G, CL, 0.245, 1024, 92, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1d6873'); g.addColorStop(1, '#14505b');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = '#ff7466'; c.fillRect(0, 0, W, 8); c.fillStyle = '#ffd66e'; c.fillRect(0, 8, W, 4);
      // little brand repeated along the base
      const items = ['むすび', 'できたてお弁当', 'おにぎり', 'あったか〜い'];
      for (let i = 0; i < 4; i++) {
        const x = 40 + i * 250;
        c.fillStyle = 'rgba(255,244,220,0.14)'; roundRect(c, x, 22, 210, 54, 27); c.fill();
        c.strokeStyle = 'rgba(255,230,170,0.7)'; c.lineWidth = 2.5; c.stroke();
        txt(c, items[i], x + 105, 51, i === 1 ? 28 : 32, '#fff6e2', { weight: 900 });
        c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(x - 20, 49, 5, 0, TAU); c.fill();
      }
    }, -3.627, 0.385, CZ, { ry: Math.PI / 2, name: 'case-base-band' });

    // warm luminous back panel
    texPlane(G, CL - 0.05, 1.47, 768, 384, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#fffdf4'); g.addColorStop(0.5, '#fff5dc'); g.addColorStop(1, '#ffe8c2');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      // shelf shadows under each tier
      for (let i = 2; i <= 4; i++) {
        const yy = H - ((LV[i].top - 0.535) / 1.47) * H;
        const gg = c.createLinearGradient(0, yy - 4, 0, yy + 26); gg.addColorStop(0, 'rgba(150,96,48,0.24)'); gg.addColorStop(1, 'rgba(150,96,48,0)');
        c.fillStyle = gg; c.fillRect(0, yy - 4, W, 30);
      }
      for (let k = 1; k < 4; k++) { c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(k * W / 4 - 2, 0, 4, H); }
      // top glows
      const rg = c.createRadialGradient(W * 0.5, 0, 10, W * 0.5, 0, W * 0.6); rg.addColorStop(0, 'rgba(255,255,255,0.85)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = rg; c.fillRect(0, 0, W, H * 0.6);
    }, BX + 0.008, 1.27, CZ, { ry: Math.PI / 2, glow: 1.03, name: 'case-backglow' });

    // side cheeks + canopy + header lightbox
    for (const zz of [CZ0 + 0.022, CZ1 - 0.022]) {
      tbox(G, 0.59, 1.85, 0.045, 0xf7e2bf, -3.915, 1.175, zz);
      bar(-3.628, 1.175, zz, 0.036, 1.86, 0.06, 0x1d6a75);
      bar(-3.622, 1.90, zz, 0.02, 0.06, 0.066, 0xffd66e);
      bar(-3.622, 0.46, zz, 0.02, 0.06, 0.066, 0xff7b6c);
    }
    rbox(G, 0.61, 0.075, CL + 0.07, 0.02, 0x1a5e69, -3.90, 2.09, CZ, { matOpts: { color: 0x1f6570 } });
    bar(-3.598, 2.062, CZ, 0.022, 0.032, CL + 0.03, 0xfff3d8);
    glowBar(-3.603, 2.042, CZ, 0.014, 0.014, CL - 0.16, 0xfff1cc);
    // header
    rbox(G, 0.075, 0.47, CL + 0.07, 0.025, 0x144c58, -3.605, 2.345, CZ);
    const hd = texPlane(G, CL + 0.04, 0.46, 1536, 232, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#fff6e2'); g.addColorStop(0.55, '#ffedcf'); g.addColorStop(1, '#ffe3ba');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      // teal frame bars + warm dotted pattern
      c.fillStyle = '#1d6873'; c.fillRect(0, 0, W, 14); c.fillRect(0, H - 14, W, 14);
      c.fillStyle = '#ffd66e'; c.fillRect(0, 14, W, 5); c.fillRect(0, H - 19, W, 5);
      c.save(); c.globalAlpha = 0.35; c.fillStyle = '#ffb45a';
      for (let i = 0; i < 34; i++) { const x = 30 + (i * 97) % (W - 60), y = 44 + (i * 53) % (H - 88); c.beginPath(); c.arc(x, y, 3 + (i % 2) * 2, 0, TAU); c.fill(); }
      c.restore();
      // main title
      c.save(); c.shadowColor = 'rgba(255,255,255,0.9)'; c.shadowBlur = 0; c.shadowOffsetY = 5; c.shadowColor = 'rgba(255,255,255,0.8)';
      txt(c, 'おにぎり・お弁当', 44, 100, 104, '#154b58', { weight: 900, align: 'left' });
      c.restore();
      txt(c, 'できたて ほかほか、おにぎり むすび。', 52, 186, 38, '#a55a3c', { weight: 700, align: 'left' });
      // mascot
      onigiriMascot(c, 1010, 110, 82, { rot: -0.1 });
      // little steam curls
      c.strokeStyle = '#ffb45a'; c.lineWidth = 6; c.lineCap = 'round';
      for (const [sx, sy] of [[1080, 62], [1104, 46], [1140, 66]]) { c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx - 12, sy - 16, sx + 2, sy - 30); c.stroke(); }
      // starburst 新発売
      c.save(); c.translate(1218, 92); c.rotate(-0.12); starburst(c, 0, 0, 78, 60, 13, '#ffe07a', '#ff7466'); txt(c, '新発売', 0, 2, 36, '#b03a32', { weight: 900 }); c.restore();
      // warm pill
      c.save(); c.translate(1282, 152); c.rotate(0.03);
      roundRect(c, 0, 0, 216, 56, 28); c.fillStyle = '#ff7466'; c.fill(); c.strokeStyle = '#fff6e2'; c.lineWidth = 4; c.stroke();
      drop(c, 34, 22, 9, '#fff6e2'); txt(c, 'あったか〜い', 134, 30, 36, '#fff8ea', { weight: 900 });
      c.restore();
      // rice grains + sparkles
      sparkle(c, 904, 62, 12, '#ffd66e'); sparkle(c, 1468, 52, 10, '#ff9a7a'); sparkle(c, 1476, 116, 7, '#2aa3a0');
    }, -3.562, 2.345, CZ, { ry: Math.PI / 2, glow: 1.08, name: 'case-header' });
    anim.pulse.push({ mat: hd.material, base: 1.08, amp: 0.018, speed: 0.7, phase: 1.2 });

    // ── goods helpers ────────────────────────────────────────────────────
    const BENTO = [
      { tray: 0x2c2d36, protein: 0xff8a68, side: 0xffd766, veg: 0x7cc56a, extra: 0xffe2a6, band: 0xff7b6c },
      { tray: 0x7a5236, protein: 0xc9863e, side: 0xffd766, veg: 0x86c96a, extra: 0xe8544c, band: 0xffd66e },
      { tray: 0x2c2d36, protein: 0x8a4a36, side: 0xffd766, veg: 0x7cc56a, extra: 0xfff0cf, band: 0x2aa3a0 },
      { tray: 0x2c2d36, protein: 0xffb45a, side: 0x7cc56a, veg: 0xe8544c, extra: 0xfff0cf, band: 0x8fe3cf },
      { tray: 0x7a5236, protein: 0xff9a72, side: 0xffe28a, veg: 0x8fd17a, extra: 0x6fbf6a, band: 0xffd66e },
      { tray: 0x2c2d36, protein: 0xc9863e, side: 0xffd766, veg: 0x7cc56a, extra: 0xfff0cf, band: 0xff8f7a },
    ];
    function bentoAt(x0, y0, z0, v, s = 1) {
      const b = BENTO[v % BENTO.length];
      put('bentoTray', x0, y0, z0, { ry: Math.PI / 2, sx: s, sy: s, sz: s, color: b.tray });
      put('bentoRice', x0, y0, z0, { ry: Math.PI / 2, sx: s, sy: s, sz: s, color: 0xfff8ea });
      const chunkL = (lx, ly, lz, w, h, d, color) => put('chunk', x0 + lz * s, y0 + ly * s, z0 - lx * s, { ry: Math.PI / 2, sx: w * s, sy: h * s, sz: d * s, color });
      chunkL(0.050, 0.056, -0.036, 0.068, 0.03, 0.05, b.protein);
      chunkL(0.040, 0.052, 0.036, 0.052, 0.026, 0.042, b.side);
      chunkL(0.103, 0.052, 0.030, 0.028, 0.026, 0.052, b.veg);
      chunkL(0.098, 0.052, -0.038, 0.03, 0.026, 0.03, b.extra);
      if (v % 3 !== 2) put('nugget', x0 - 0.0, y0 + 0.066 * s, z0 + 0.062 * s, { sx: 0.026 * s, sy: 0.02 * s, sz: 0.026 * s, color: 0xe8504c });
      // paper sleeve band + little cream price tab on the front (+x) edge
      bar(x0 + 0.088 * s, y0 + 0.031 * s, z0, 0.012 * s, 0.046 * s, 0.17 * s, b.band);
      bar(x0 + 0.094 * s, y0 + 0.034 * s, z0, 0.008 * s, 0.026 * s, 0.07 * s, 0xfff8ea);
      bar(x0 + 0.098 * s, y0 + 0.034 * s, z0, 0.005 * s, 0.012 * s, 0.03 * s, 0xff7466);
    }
    function onigiriAt(x, y, z, tape, lean = 0) {
      put('onigiriBody', x, y, z, { ry: Math.PI / 2, rz: lean, color: 0xfff8ec });
      put('onigiriNori', x, y, z, { ry: Math.PI / 2, rz: lean, color: 0x1d342f });
      put('onigiriTape', x, y, z, { ry: Math.PI / 2, rz: lean, color: tape });
    }
    function sandwichAt(x, y, z, fill, tape) {
      put('sandwichBody', x, y, z, { ry: Math.PI / 2, color: 0xfff2dc });
      put('sandwichFill', x, y, z, { ry: Math.PI / 2, color: fill });
      put('sandwichTape', x, y, z, { ry: Math.PI / 2, color: tape });
    }
    const BOWLS = [
      { body: 0x35485c, top: 0xd9b877, t1: 0x7cc56a, t2: 0xffb2c2, t3: 0xffd766 },   // ざるそば
      { body: 0xf7ecd6, top: 0x8fd17a, t1: 0xff7466, t2: 0xffd66e, t3: 0xfff4dd },   // グリーンサラダ
      { body: 0xf2e6cf, top: 0xf4e3b8, t1: 0x7cc56a, t2: 0xffc2cf, t3: 0xffd766 },   // きつねうどん
      { body: 0xfff4dd, top: 0xf26b5e, t1: 0x56bd8e, t2: 0xfff0cf, t3: 0xffd66e },   // トマトパスタ
      { body: 0x2f5a66, top: 0xfff6e2, t1: 0xc9863e, t2: 0x7cc56a, t3: 0xff8a68 },   // カレー
      { body: 0xfff4dd, top: 0xffe8a8, t1: 0xff9a8c, t2: 0x7cc56a, t3: 0xfff0cf },   // コールスロー
    ];
    function bowlAt(x, y, z, v, s = 1) {
      const b = BOWLS[v % BOWLS.length];
      put('bowlBody', x, y, z, { sx: s, sy: s, sz: s, color: b.body });
      put('bowlTop', x, y, z, { sx: s, sy: s, sz: s, color: b.top });
      put('bowlRim', x, y, z, { sx: s, sy: s, sz: s, color: 0xfff8ea });
      put('chunk', x - 0.018 * s, y + 0.074 * s, z - 0.014 * s, { sx: 0.03 * s, sy: 0.015 * s, sz: 0.028 * s, ry: 0.3, color: b.t1 });
      put('chunk', x + 0.02 * s, y + 0.074 * s, z + 0.012 * s, { sx: 0.026 * s, sy: 0.015 * s, sz: 0.026 * s, ry: -0.4, color: b.t2 });
      put('chunk', x + 0.002 * s, y + 0.074 * s, z + 0.032 * s, { sx: 0.022 * s, sy: 0.014 * s, sz: 0.022 * s, ry: 0.8, color: b.t3 });
    }

    // ── top shelf (y=1.76): bento boxes, 2 rows × 10 ─────────────────────
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 10; i++) {
        const z = -3.92 + i * 0.285;
        const v = (i * 3 + row * 4 + 1) % BENTO.length;
        bentoAt(row === 0 ? -3.918 : -4.078, LV[4].top, z, v, 0.96);
      }
    }
    // little acrylic shelf talker on the top shelf
    bar(-3.80, 1.762, -2.35, 0.018, 0.014, 0.2, 0xfff6e4);
    texPlane(G, 0.24, 0.145, 256, 156, (c, W, H) => {
      c.fillStyle = '#fff8ea'; roundRect(c, 2, 2, W - 4, H - 4, 16); c.fill();
      c.strokeStyle = '#ff7466'; c.lineWidth = 7; roundRect(c, 7, 7, W - 14, H - 14, 12); c.stroke();
      txt(c, 'お弁当', W / 2, 50, 42, '#154b58', { weight: 900 });
      txt(c, 'あったか〜い', W / 2, 98, 36, '#e8544c', { weight: 900 });
      txt(c, '¥498〜', W / 2, 132, 24, '#a55a3c', { weight: 700, family: FONT_LATIN });
    }, -3.812, 1.845, -2.35, { ry: Math.PI / 2, rx: -0.12, name: 'bento-talker' });

    // deep-teal backdrop band behind the onigiri wall so the white triangles + flavour tapes pop
    texPlane(G, CL - 0.14, 0.2, 1024, 72, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1c5d69'); g.addColorStop(0.5, '#164e5a'); g.addColorStop(1, '#0f3f4a'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = '#ffd66e'; c.fillRect(0, 0, W, 4); c.fillStyle = '#2aa3a0'; c.fillRect(0, H - 4, W, 4);
      for (let i = 0; i < 5; i++) {
        const x = 72 + i * 200;
        c.fillStyle = 'rgba(255,248,234,0.12)'; roundRect(c, x, 16, 148, 40, 20); c.fill();
        c.strokeStyle = 'rgba(255,214,110,0.55)'; c.lineWidth = 2; roundRect(c, x, 16, 148, 40, 20); c.stroke();
        txt(c, 'おにぎり むすび', x + 74, 37, 22, '#ffe9b8', { weight: 700 });
      }
      const sg = c.createLinearGradient(0, 0, W, 0); sg.addColorStop(0, 'rgba(8,30,38,0.45)'); sg.addColorStop(0.12, 'rgba(8,30,38,0)'); sg.addColorStop(0.88, 'rgba(8,30,38,0)'); sg.addColorStop(1, 'rgba(8,30,38,0.45)');
      c.fillStyle = sg; c.fillRect(0, 0, W, H);
    }, -4.128, 1.565, CZ, { ry: Math.PI / 2, name: 'onigiri-backdrop' });

    // ── onigiri shelf (y=1.46): 2 rows × 18, nori + flavour tape ─────────
    const TAPES = [0xff7b6c, 0xe9506f, 0xffd66e, 0xff9db8, 0x56bd8e, 0xc9863e, 0x86c8ff, 0xffb45a, 0xff7466];
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 18; i++) {
        const z = -3.93 + i * 0.15;
        const tape = TAPES[(i * 2 + row * 5 + (i % 3)) % TAPES.length];
        const lean = ((i * 7 + row * 3) % 5 - 2) * 0.012;
        onigiriAt(row === 0 ? -3.85 : -3.94, LV[3].top, z, tape, lean);
      }
    }
    // shelf talker for onigiri
    bar(-3.756, 1.468, -2.62, 0.018, 0.014, 0.22, 0xfff6e4);
    texPlane(G, 0.25, 0.15, 260, 156, (c, W, H) => {
      c.fillStyle = '#154b58'; roundRect(c, 2, 2, W - 4, H - 4, 16); c.fill();
      c.strokeStyle = '#ffd66e'; c.lineWidth = 6; roundRect(c, 7, 7, W - 14, H - 14, 12); c.stroke();
      txt(c, 'おにぎり', W / 2, 46, 40, '#fff6e2', { weight: 900 });
      c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(52, 96, 26, 0, TAU); c.fill();
      txt(c, '¥', 52, 98, 28, '#154b58', { weight: 900, family: FONT_LATIN });
      txt(c, '150', 138, 102, 54, '#fff6e2', { weight: 900, family: FONT_LATIN });
      txt(c, '全品', 60, 132, 22, '#ffd66e', { weight: 700 });
      txt(c, '手巻きおにぎり', 152, 132, 20, '#fff6e2', { weight: 700 });
    }, -3.768, 1.556, -2.62, { ry: Math.PI / 2, rx: -0.1, name: 'onigiri-talker' });

    // ── bowls & sandwiches shelf (y=1.16) ───────────────────────────────
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 12; i++) {
        const z = -3.93 + i * 0.155;
        bowlAt(row === 0 ? -3.825 : -3.915, LV[2].top, z, i * 2 + row + 1, 1.0);
      }
    }
    const SAND = [
      { fill: 0xffd766, tape: 0x2aa3a0 }, { fill: 0xff9a8c, tape: 0xffd66e }, { fill: 0xffe2a6, tape: 0xff7b6c },
      { fill: 0xffb6c4, tape: 0xf26788 }, { fill: 0xc9863e, tape: 0xc9863e },
    ];
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 5; i++) {
        const z = -1.93 + i * 0.138;
        const sd = SAND[(i + row * 2) % SAND.length];
        sandwichAt(row === 0 ? -3.82 : -3.90, LV[2].top, z, sd.fill, sd.tape);
      }
    }
    // mini card "サンド・サラダ"
    texPlane(G, 0.19, 0.085, 200, 90, (c, W, H) => {
      c.fillStyle = '#fff8ea'; roundRect(c, 0, 0, W, H, 14); c.fill();
      c.strokeStyle = '#2aa3a0'; c.lineWidth = 5; roundRect(c, 5, 5, W - 10, H - 10, 10); c.stroke();
      txt(c, 'サンド・サラダ', W / 2, H / 2 + 2, 30, '#155a65', { weight: 900 });
    }, -3.755, 1.17, -2.2, { ry: Math.PI / 2, rx: -0.3, name: 'sand-card' });

    // ── dessert shelf (y=0.86): parfait cups + cake boxes ───────────────
    const CUPS = [
      { body: 0xffc2d2, band: 0xf26788, lid: 0xfff7e8, top: 0xfffaf0, dot: 0xe9506f }, // いちご
      { body: 0x9fd6a6, band: 0x3f9370, lid: 0xfff7e8, top: 0xfffaf0, dot: 0x56bd8e }, // 抹茶
      { body: 0xffd66e, band: 0xff9a3c, lid: 0xfff7e8, top: 0xfffaf0, dot: 0xffb45a }, // マンゴー
      { body: 0xfff4e2, band: 0x86c8ff, lid: 0xfff7e8, top: 0xfffaf0, dot: 0xff7b6c }, // ミルク
      { body: 0x9a6650, band: 0xffd66e, lid: 0xffe9c9, top: 0xfff2dc, dot: 0xe8544c }, // ショコラ
      { body: 0xf08aa8, band: 0xfff0cf, lid: 0xfff7e8, top: 0xfffaf0, dot: 0xe9506f }, // ベリー
    ];
    for (let row = 0; row < 2; row++) {
      const x = row === 0 ? -3.78 : -3.862;
      for (let i = 0; i < 10; i++) {
        const z = -3.92 + i * 0.152;
        const d = CUPS[(i + row * 3) % CUPS.length];
        const s = 0.92;
        put('cupBody', x, LV[1].top, z, { sx: s, sy: 0.86, sz: s, color: d.body });
        put('cupBand', x, LV[1].top, z, { sx: s, sy: 0.86, sz: s, color: d.band });
        put('cupLid', x, LV[1].top, z, { sx: s, sy: 0.8, sz: s, color: d.lid });
        // cream swirl + fruit on top
        put('nugget', x, LV[1].top + 0.108, z, { sx: 0.072, sy: 0.038, sz: 0.072, color: d.top });
        put('nugget', x, LV[1].top + 0.132, z, { sx: 0.03, sy: 0.028, sz: 0.03, color: d.dot });
      }
      // cake / cookie boxes on the right half
      for (let i = 0; i < 5; i++) {
        const z = -2.36 + i * 0.24;
        const cols = [[0xffc2d2, 0xf26788, 0xffd66e], [0xfff0cf, 0xff9a3c, 0x2aa3a0], [0x9a6650, 0xfff0cf, 0xffd66e], [0xbde8d8, 0x2aa3a0, 0xff7466], [0xffe6a8, 0xe8544c, 0x2aa3a0]];
        const [body, label, band] = cols[(i + row * 2) % cols.length];
        put('boxBody', x, LV[1].top, z, { sx: 1.26, sy: 0.74, sz: 1.02, color: body });
        put('boxLabel', x, LV[1].top, z, { sx: 1.26, sy: 0.74, sz: 1.02, color: label });
        put('boxBand', x, LV[1].top, z, { sx: 1.26, sy: 0.74, sz: 1.02, color: band });
      }
    }

    // ── base deck (y=0.535): family-size bento, 2 rows × 9 ──────────────
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 9; i++) {
        const z = -3.88 + i * 0.30;
        const v = (i * 2 + row * 3 + 2) % BENTO.length;
        bentoAt(row === 0 ? -3.775 : -3.985, LV[0].top, z, v, 1.12);
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  CENTRE GONDOLAS — two low double-sided islands, packed with snacks,
  //  bread, cup noodles and daily goods. Header cards + promo end-caps.
  //  Row A: zc=-1.62, x∈[-3.42,-0.62] (お菓子 / パン・おやつ)
  //  Row B: zc=-2.72, x∈[-3.42,-0.82] (カップ麺 / 日用品)
  // ═══════════════════════════════════════════════════════════════════════
  function buildGondolas() {
    const TOPS = [0.43, 0.66, 0.89, 1.11];
    const HALF = 0.27;

    // product colour schemes (saturated, high-contrast anime combini palette)
    const CHIP_PAL = [
      { body: 0xffd66e, label: 0xfff8ea, logo: 0xe8544c }, { body: 0xff7b6c, label: 0xfff8ea, logo: 0x1d5b66 },
      { body: 0x8fe3cf, label: 0xfff8ea, logo: 0xe9506f }, { body: 0x86c8ff, label: 0xfff8ea, logo: 0xff9a3c },
      { body: 0xf26788, label: 0xfff8ea, logo: 0xffd66e }, { body: 0xffb45a, label: 0x22305d, logo: 0xfff8ea },
      { body: 0xc1adff, label: 0xfff8ea, logo: 0x2aa3a0 }, { body: 0x2aa3a0, label: 0xfff8ea, logo: 0xffd66e },
      { body: 0xb7e06a, label: 0x1d5b66, logo: 0xfff8ea }, { body: 0xffe28a, label: 0xe8544c, logo: 0xfff8ea },
    ];
    const SWEET_PAL = [
      { body: 0xffd66e, label: 0xfff8ea, band: 0xe8544c }, { body: 0xf26788, label: 0xfff8ea, band: 0xffd66e },
      { body: 0x2aa3a0, label: 0xfff8ea, band: 0xffd66e }, { body: 0xff8f7a, label: 0xfff8ea, band: 0x1d5b66 },
      { body: 0x8a78e8, label: 0xfff8ea, band: 0xffd66e }, { body: 0xfff0cf, label: 0xe8544c, band: 0x2aa3a0 },
      { body: 0x86c8ff, label: 0x22305d, band: 0xffd66e }, { body: 0x7a4b3c, label: 0xfff0cf, band: 0xff9a3c },
      { body: 0xb7e06a, label: 0x1d5b66, band: 0xff7466 }, { body: 0xc1adff, label: 0x22305d, band: 0xfff8ea },
      { body: 0x8fe3cf, label: 0x154b58, band: 0xff7466 }, { body: 0xe9506f, label: 0xfff8ea, band: 0xffd66e },
    ];
    const BREAD_PAL = [
      { body: 0xfff0cf, label: 0xffd66e, logo: 0x8a5a3b }, { body: 0xffd98a, label: 0xfff8ea, logo: 0xe8544c },
      { body: 0xf7c98c, label: 0x7a4b3c, logo: 0xfff0cf }, { body: 0xffc2cf, label: 0xfff8ea, logo: 0xf26788 },
      { body: 0xffe28a, label: 0xc9863e, logo: 0x7a4b3c }, { body: 0xc9e6b0, label: 0xfff8ea, logo: 0x3f9370 },
      { body: 0xffb45a, label: 0x7a4b3c, logo: 0xfff8ea }, { body: 0xffe9c9, label: 0xe8544c, logo: 0x1d5b66 },
    ];
    const NOODLE_PAL = [
      { body: 0xff7466, band: 0xfff6e2, lid: 0xffd66e }, { body: 0xffd66e, band: 0xfff6e2, lid: 0xff7b6c },
      { body: 0x2aa3a0, band: 0xfff6e2, lid: 0xffd66e }, { body: 0x1f4e63, band: 0xffd66e, lid: 0xfff0cf },
      { body: 0xffb45a, band: 0xfff6e2, lid: 0xff7466 }, { body: 0xff9db8, band: 0xfff6e2, lid: 0xffd66e },
      { body: 0xfff0cf, band: 0xe8544c, lid: 0xe8544c }, { body: 0x8a78e8, band: 0xfff6e2, lid: 0xffd66e },
    ];
    const DAILY_PAL = [
      { body: 0xd9f0ff, label: 0xfff8ea, band: 0x5d9cf0 }, { body: 0xfff0cf, label: 0x2aa3a0, band: 0xffd66e },
      { body: 0xb8ecdf, label: 0xfff8ea, band: 0x2aa3a0 }, { body: 0xffd6d0, label: 0xfff8ea, band: 0xe8544c },
      { body: 0x1f7f8e, label: 0xfff8ea, band: 0xffd66e }, { body: 0xeee6ff, label: 0x8a78e8, band: 0xffd66e },
      { body: 0xffe28a, label: 0x7a4b3c, band: 0xe8544c }, { body: 0xc9e6b0, label: 0x3f9370, band: 0xfff8ea },
    ];
    const REFILL_PAL = [
      { body: 0xfff0cf, label: 0x86c8ff, logo: 0x1d5b66 }, { body: 0xbfe8ff, label: 0xfff8ea, logo: 0x2aa3a0 },
      { body: 0xffd6d0, label: 0xfff8ea, logo: 0xe8544c }, { body: 0xb8ecdf, label: 0xfff8ea, logo: 0x2a7c88 },
      { body: 0xffe28a, label: 0xfff8ea, logo: 0x7a4b3c }, { body: 0xd9c8ff, label: 0xfff8ea, logo: 0x8a78e8 },
    ];
    const YAKI_PAL = [
      { body: 0x3a2e3c, label: 0xffd66e, logo: 0xe8544c }, { body: 0xe8544c, label: 0xfff8ea, logo: 0xffd66e },
      { body: 0x2aa3a0, label: 0xfff8ea, logo: 0xffd66e }, { body: 0xffd66e, label: 0x7a4b3c, logo: 0xe8544c },
    ];
    const DRINK_PAL = [
      { body: 0xffd66e, label: 0xffffff, accent: 0xff9248, cap: 0xff9248 }, { body: 0x86c8ff, label: 0xffffff, accent: 0x5d9cf0, cap: 0x5d9cf0 },
      { body: 0x8fe3cf, label: 0xffffff, accent: 0x2aa3a0, cap: 0xffd66e }, { body: 0xff9db8, label: 0xffffff, accent: 0xf26788, cap: 0xfff0cf },
      { body: 0xfff0cf, label: 0xff9248, accent: 0x2aa3a0, cap: 0x2aa3a0 }, { body: 0xb7e06a, label: 0xffffff, accent: 0x3f9370, cap: 0x3f9370 },
    ];

    // ── stockers ─────────────────────────────────────────────────────────
    function putBagG(x, y, z, ry, sc, tilt, s) {
      put('bagBody', x, y, z, { ry, rz: tilt, sx: sc[0], sy: sc[1], sz: sc[2], color: s.body });
      put('bagLabel', x, y, z, { ry, rz: tilt, sx: sc[0], sy: sc[1], sz: sc[2], color: s.label });
      put('bagLogo', x, y, z, { ry, rz: tilt, sx: sc[0], sy: sc[1], sz: sc[2], color: s.logo });
    }
    function putBoxG(x, y, z, ry, sc, s) {
      put('boxBody', x, y, z, { ry, sx: sc[0], sy: sc[1], sz: sc[2], color: s.body });
      put('boxLabel', x, y, z, { ry, sx: sc[0], sy: sc[1], sz: sc[2], color: s.label });
      put('boxBand', x, y, z, { ry, sx: sc[0], sy: sc[1], sz: sc[2], color: s.band });
    }
    function putCupG(x, y, z, s, sc, tilt = 0) {
      put('cupBody', x, y, z, { ry: 0, rz: tilt, sx: sc, sy: sc, sz: sc, color: s.body });
      put('cupBand', x, y, z, { ry: 0, rz: tilt, sx: sc, sy: sc, sz: sc, color: s.band });
      put('cupLid', x, y, z, { ry: 0, rz: tilt, sx: sc, sy: sc, sz: sc, color: s.lid });
    }
    function putBottleG(x, y, z, sc, s) {
      put('bottleBody', x, y, z, { sx: sc, sy: sc, sz: sc, color: s.body });
      put('bottleLabel', x, y, z, { sx: sc, sy: sc, sz: sc, color: s.label });
      put('bottleAccent', x, y, z, { sx: sc, sy: sc, sz: sc, color: s.accent });
      put('bottleCap', x, y, z, { sx: sc, sy: sc, sz: sc, color: s.cap });
    }
    function stockBoxes(xStart, count, step, tier, zc, face, pal, o = {}) {
      const ry = face === 1 ? 0 : Math.PI;
      const sx = o.sx ?? 1.06, sy0 = o.sy ?? 1.0, syV = o.syVar ?? 0.08, sz = o.sz ?? 1.0;
      for (let row = 0; row < 2; row++) {
        const zz = zc + face * (row === 0 ? 0.212 : 0.142);
        for (let i = 0; i < count; i++) {
          const s = pal[(i * 3 + row * 4 + tier + (o.off ?? 0)) % pal.length];
          const sy = sy0 + ((i * 5 + row * 2 + tier) % 3) * syV;
          putBoxG(xStart + i * step, TOPS[tier], zz, ry, [sx, sy, sz], s);
        }
      }
    }
    function stockBags(xStart, count, step, tier, zc, face, pal, o = {}) {
      const ry = face === 1 ? 0 : Math.PI;
      const sx = o.sx ?? 0.92, sy0 = o.sy ?? 1.05, syV = o.syVar ?? 0.035;
      for (let row = 0; row < 2; row++) {
        const zz = zc + face * (row === 0 ? 0.205 : 0.132);
        for (let i = 0; i < count; i++) {
          const s = pal[(i * 2 + row * 5 + tier + (o.off ?? 0)) % pal.length];
          const sy = sy0 + ((i * 7 + row * 3 + tier) % 4) * syV;
          const tilt = ((i * 13 + row * 7) % 5 - 2) * 0.014;
          putBagG(xStart + i * step, TOPS[tier], zz, ry, [sx, sy, 1.0], tilt, s);
        }
      }
    }
    function stockCups(xStart, count, step, tier, zc, face, pal, o = {}) {
      const sc = o.sc ?? 1.0;
      const stackEvery = o.stackEvery ?? 0, stackOff = o.stackOff ?? 1;
      for (let row = 0; row < 2; row++) {
        const zz = zc + face * (row === 0 ? 0.205 : 0.102);
        for (let i = 0; i < count; i++) {
          const s = pal[(i * 2 + row * 3 + tier + (o.off ?? 0)) % pal.length];
          const y = TOPS[tier];
          const tilt = ((i * 11 + row * 5) % 5 - 2) * 0.012;
          putCupG(xStart + i * step, y, zz, s, sc, tilt);
          if (stackEvery && row === 0 && (i + stackOff) % stackEvery === 0) {
            putCupG(xStart + i * step, y + 0.128 * sc, zz, pal[(i + 3) % pal.length], sc, -tilt * 0.6);
          }
        }
      }
    }

    // ── icons for end-caps / category cards ──────────────────────────────
    function iconBagArt(c, cx, cy, s, body = '#ffd66e', label = '#fff8ea', accent = '#e8544c') {
      c.save(); c.translate(cx, cy);
      c.fillStyle = 'rgba(20,30,40,0.16)'; roundRect(c, -s * 0.62, -s * 0.42 + s * 0.08, s * 1.24, s * 1.2, s * 0.2); c.fill();
      c.fillStyle = body; roundRect(c, -s * 0.62, -s * 0.56, s * 1.24, s * 1.2, s * 0.2); c.fill();
      // crimped top & bottom
      c.fillStyle = accent; roundRect(c, -s * 0.58, -s * 0.64, s * 1.16, s * 0.16, s * 0.06); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.12)'; for (let i = 0; i < 7; i++) c.fillRect(-s * 0.5 + i * s * 0.16, -s * 0.64, s * 0.04, s * 0.12);
      c.fillStyle = accent; roundRect(c, -s * 0.58, s * 0.5, s * 1.16, s * 0.14, s * 0.06); c.fill();
      c.fillStyle = label; roundRect(c, -s * 0.42, -s * 0.24, s * 0.84, s * 0.5, s * 0.14); c.fill();
      c.fillStyle = accent; c.beginPath(); c.ellipse(0, -s * 0.02, s * 0.24, s * 0.13, -0.25, 0, TAU); c.fill();
      c.fillStyle = label; c.beginPath(); c.arc(-s * 0.1, -s * 0.08, s * 0.045, 0, TAU); c.fill(); c.beginPath(); c.arc(s * 0.12, s * 0.02, s * 0.04, 0, TAU); c.fill();
      c.fillStyle = accent; roundRect(c, -s * 0.3, -s * 0.46, s * 0.6, s * 0.11, s * 0.05); c.fill();
      c.restore();
    }
    function iconCupArt(c, cx, cy, s, body = '#ff7466', band = '#fff6e2', lid = '#ffd66e') {
      c.save(); c.translate(cx, cy);
      // steam
      c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = s * 0.07; c.lineCap = 'round';
      for (const dx of [-0.28, 0.1]) { c.beginPath(); c.moveTo(dx * s, -s * 0.62); c.quadraticCurveTo(dx * s - s * 0.14, -s * 0.82, dx * s + s * 0.02, -s * 0.98); c.stroke(); }
      c.fillStyle = 'rgba(20,30,40,0.16)'; c.beginPath(); c.moveTo(-s * 0.56, -s * 0.36); c.lineTo(s * 0.56, -s * 0.36); c.lineTo(s * 0.4, s * 0.64); c.lineTo(-s * 0.4, s * 0.64); c.closePath(); c.fill();
      c.fillStyle = body; c.beginPath(); c.moveTo(-s * 0.52, -s * 0.38); c.lineTo(s * 0.52, -s * 0.38); c.lineTo(s * 0.36, s * 0.62); c.lineTo(-s * 0.36, s * 0.62); c.closePath(); c.fill();
      c.fillStyle = band; c.beginPath(); c.moveTo(-s * 0.46, -s * 0.08); c.lineTo(s * 0.46, -s * 0.08); c.lineTo(s * 0.42, s * 0.18); c.lineTo(-s * 0.42, s * 0.18); c.closePath(); c.fill();
      c.fillStyle = '#e8544c'; roundRect(c, -s * 0.2, s * 0.0, s * 0.4, s * 0.11, s * 0.05); c.fill();
      c.fillStyle = lid; roundRect(c, -s * 0.6, -s * 0.52, s * 1.2, s * 0.17, s * 0.07); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.5)'; roundRect(c, -s * 0.54, -s * 0.49, s * 0.9, s * 0.05, s * 0.02); c.fill();
      c.restore();
    }
    function iconBreadArt(c, cx, cy, s) {
      c.save(); c.translate(cx, cy);
      c.fillStyle = 'rgba(20,30,40,0.16)'; c.beginPath(); c.ellipse(0, s * 0.42, s * 0.78, s * 0.28, 0, 0, TAU); c.fill();
      c.fillStyle = '#e2a35c'; c.beginPath(); c.ellipse(0, s * 0.12, s * 0.76, s * 0.52, 0, 0, TAU); c.fill();
      c.fillStyle = '#ffd98a'; c.beginPath(); c.ellipse(-s * 0.04, s * 0.04, s * 0.66, s * 0.4, 0, 0, TAU); c.fill();
      c.strokeStyle = '#c9863e'; c.lineWidth = s * 0.08; c.lineCap = 'round';
      for (const dx of [-0.3, 0.02, 0.34]) { c.beginPath(); c.moveTo(dx * s, -s * 0.18); c.quadraticCurveTo(dx * s + s * 0.1, 0, dx * s, s * 0.16); c.stroke(); }
      // little crown / buns
      c.fillStyle = '#ffd98a'; c.beginPath(); c.arc(-s * 0.62, -s * 0.2, s * 0.27, 0, TAU); c.fill();
      c.beginPath(); c.arc(s * 0.6, -s * 0.2, s * 0.27, 0, TAU); c.fill();
      c.restore();
    }
    function iconGoodsArt(c, cx, cy, s) {
      c.save(); c.translate(cx, cy);
      // pump bottle
      c.fillStyle = 'rgba(20,30,40,0.16)'; roundRect(c, -s * 0.58, -s * 0.18, s * 0.7, s * 0.86, s * 0.16); c.fill();
      c.fillStyle = '#8fe3cf'; roundRect(c, -s * 0.64, -s * 0.26, s * 0.7, s * 0.86, s * 0.16); c.fill();
      c.fillStyle = '#fff8ea'; roundRect(c, -s * 0.58, -s * 0.06, s * 0.58, s * 0.36, s * 0.08); c.fill();
      c.fillStyle = '#2aa3a0'; roundRect(c, -s * 0.48, s * 0.02, s * 0.38, s * 0.08, s * 0.04); c.fill();
      c.fillStyle = '#154b58'; roundRect(c, -s * 0.44, -s * 0.5, s * 0.3, s * 0.28, s * 0.06); c.fill();
      c.fillStyle = '#154b58'; roundRect(c, -s * 0.42, -s * 0.62, s * 0.6, s * 0.12, s * 0.06); c.fill();
      // tissue box
      c.fillStyle = '#fff0cf'; roundRect(c, s * 0.06, s * 0.22, s * 0.8, s * 0.42, s * 0.08); c.fill();
      c.fillStyle = '#ff7466'; roundRect(c, s * 0.06, s * 0.22, s * 0.8, s * 0.14, s * 0.06); c.fill();
      c.fillStyle = '#fff8ea'; c.beginPath(); c.moveTo(s * 0.32, s * 0.24); c.quadraticCurveTo(s * 0.42, -s * 0.14, s * 0.58, s * 0.2); c.quadraticCurveTo(s * 0.5, s * 0.06, s * 0.32, s * 0.24); c.fill();
      c.restore();
    }

    // ── category header cards ─────────────────────────────────────────────
    function drawCatCard(c, W, H, cfg) {
      const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, cfg.c1); g.addColorStop(1, cfg.c2);
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      // graphic stripes / dots
      c.save(); c.globalAlpha = 0.16; c.fillStyle = '#ffffff';
      for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(W - 300 + i * 46, 0); c.lineTo(W - 270 + i * 46, 0); c.lineTo(W - 200 + i * 46, H); c.lineTo(W - 230 + i * 46, H); c.closePath(); c.fill(); }
      c.restore();
      c.fillStyle = 'rgba(255,255,255,0.25)'; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(40 + (i * 83) % (W - 80), 20 + (i * 57) % (H - 40), 2.5 + (i % 3), 0, TAU); c.fill(); }
      c.strokeStyle = 'rgba(255,248,234,0.8)'; c.lineWidth = 5; roundRect(c, 9, 9, W - 18, H - 18, 28); c.stroke();
      // logo chip
      c.fillStyle = 'rgba(255,248,234,0.94)'; roundRect(c, 34, 26, 118, 36, 18); c.fill();
      txt(c, 'AMA', 93, 45, 24, cfg.ink, { weight: 900, family: FONT_LATIN });
      // title + sub
      txt(c, cfg.title, 38, 104, cfg.size ?? 76, cfg.titleCol ?? '#fff8ea', { weight: 900, align: 'left' });
      txt(c, cfg.en, 42, 160, 24, cfg.titleCol ?? '#fff8ea', { weight: 700, align: 'left', family: FONT_LATIN });
      // icon on the right
      if (cfg.icon === 'bag') iconBagArt(c, W - 112, 102, 84, cfg.iconBody, cfg.iconLabel, cfg.iconAccent);
      else if (cfg.icon === 'cup') iconCupArt(c, W - 110, 104, 82, cfg.iconBody, cfg.iconLabel, cfg.iconAccent);
      else if (cfg.icon === 'bread') iconBreadArt(c, W - 112, 100, 82);
      else iconGoodsArt(c, W - 108, 100, 78);
    }
    function addCatCard(x, y, z, cfg, bg) {
      bar(x, y, z, 0.82, 0.25, 0.03, bg);
      bar(x - 0.29, y - 0.15, z, 0.028, 0.13, 0.028, 0x1a5b66);
      bar(x + 0.29, y - 0.15, z, 0.028, 0.13, 0.028, 0x1a5b66);
      texPlane(G, 0.82, 0.25, 640, 196, (c, W, H) => drawCatCard(c, W, H, cfg), x, y, z + 0.018, { name: 'cat-card' });
      texPlane(G, 0.82, 0.25, 640, 196, (c, W, H) => drawCatCard(c, W, H, cfg), x, y, z - 0.018, { ry: Math.PI, name: 'cat-card-back' });
    }

    // ── POP tag atlas (merged quads, alpha cutout) ───────────────────────
    const POP = [
      { label: '新発売', bg: '#ff7466', fg: '#fff8ea', fs: 34 }, { label: '人気No.1', bg: '#ffd66e', fg: '#7a4b3c', fs: 30 },
      { label: 'おすすめ', bg: '#2aa3a0', fg: '#fff8ea', fs: 30 }, { label: '¥100', bg: '#fff8ea', fg: '#e8544c', fs: 40, border: '#ff7466' },
      { label: '限定', bg: '#e9506f', fg: '#fff8ea', fs: 38 }, { label: 'NEW', bg: '#8fe3cf', fg: '#154b58', fs: 40, family: FONT_LATIN },
      { label: '増量', bg: '#ff9248', fg: '#fff8ea', fs: 38 }, { label: 'あったか〜い', bg: '#ffb45a', fg: '#5a3320', fs: 20 },
    ];
    const popMat = texMat(1024, 128, (c, W, H) => {
      c.clearRect(0, 0, W, H);
      for (let i = 0; i < 8; i++) {
        const p = POP[i], x = i * 128;
        c.save();
        if (i === 0 || i === 5 || i === 6) {
          c.translate(x + 64, 64); c.rotate(-0.06);
          starburst(c, 0, 0, 58, 49, 11, p.bg, p.fg);
          txt(c, p.label, 0, 2, p.fs, p.fg, { weight: 900, family: p.family ?? FONT_JP });
        } else {
          roundRect(c, x + 8, 20, 112, 88, 22); c.fillStyle = p.bg; c.fill();
          c.strokeStyle = p.border ?? p.fg; c.lineWidth = 5; c.stroke();
          txt(c, p.label, x + 64, 66, p.fs, p.fg, { weight: 900, family: p.family ?? FONT_JP });
        }
        c.restore();
      }
    }, { transparent: true, alphaTest: 0.35, side: THREE.DoubleSide });
    const popQuads = [];
    function pop(cell, x, y, z, w, h, ry = 0, rz = 0, rx = 0) {
      const u0 = cell / 8, u1 = (cell + 1) / 8;
      popQuads.push({ w, h, x, y, z, ry, rx, rz, uv: [u0, 0, u1, 1] });
    }

    // ── end panels + promo toppers ───────────────────────────────────────
    function addEnd(x, zc, zdir, cfg) {
      // x = outer face x, zdir = +1 faces +x, -1 faces -x
      const ry = zdir === 1 ? Math.PI / 2 : -Math.PI / 2;
      texPlane(G, 0.49, 0.82, 360, 604, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, cfg.c1); g.addColorStop(1, cfg.c2);
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        // sun-ray / diagonal pattern
        c.save(); c.globalAlpha = 0.14; c.fillStyle = '#ffffff';
        for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(-40 + i * 62, 0); c.lineTo(-4 + i * 62, 0); c.lineTo(100 + i * 62, H); c.lineTo(66 + i * 62, H); c.closePath(); c.fill(); }
        c.restore();
        c.strokeStyle = 'rgba(255,248,234,0.85)'; c.lineWidth = 6; roundRect(c, 11, 11, W - 22, H - 22, 24); c.stroke();
        // brand chip
        c.fillStyle = cfg.chip ?? '#fff8ea'; roundRect(c, W / 2 - 68, 26, 136, 36, 18); c.fill();
        txt(c, 'AMA MART', W / 2, 45, 19, cfg.ink, { weight: 900, family: FONT_LATIN });
        // illustration
        if (cfg.icon === 'bag') iconBagArt(c, W / 2, 214, 104, cfg.ib, cfg.il, cfg.ia);
        else if (cfg.icon === 'cup') iconCupArt(c, W / 2, 218, 100, cfg.ib, cfg.il, cfg.ia);
        else if (cfg.icon === 'bread') { c.fillStyle = 'rgba(255,255,255,0.22)'; c.beginPath(); c.arc(W / 2, 220, 108, 0, TAU); c.fill(); iconBreadArt(c, W / 2, 216, 102); }
        else { c.fillStyle = 'rgba(255,255,255,0.22)'; c.beginPath(); c.arc(W / 2, 220, 108, 0, TAU); c.fill(); iconGoodsArt(c, W / 2, 216, 96); }
        // title
        txt(c, cfg.title, W / 2, 404, cfg.ts ?? 86, cfg.titleCol ?? '#fff8ea', { weight: 900 });
        c.fillStyle = 'rgba(255,248,234,0.92)'; roundRect(c, W / 2 - 124, 462, 248, 52, 26); c.fill();
        txt(c, cfg.sub, W / 2, 489, 30, cfg.ink, { weight: 900 });
        txt(c, 'あまやどりマート', W / 2, 556, 24, cfg.titleCol ?? '#fff8ea', { weight: 700 });
        sparkle(c, 54, 112, 13, '#fff4dc'); sparkle(c, W - 54, 430, 11, '#fff4dc');
      }, x, 0.73, zc, { ry, name: 'gondola-end' });
      // topper board
      bar(x, 1.375, zc, 0.05, 0.36, 0.54, 0x124a55);
      bar(x + zdir * 0.02, 1.19, zc, 0.035, 0.05, 0.16, 0x1a5b66);
      texPlane(G, 0.5, 0.34, 384, 260, (c, W, H) => {
        c.fillStyle = cfg.tbg; c.fillRect(0, 0, W, H);
        c.save(); c.globalAlpha = 0.2; c.fillStyle = '#ffffff';
        for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(30 + i * 48, 0); c.lineTo(62 + i * 48, 0); c.lineTo(22 + i * 48, H); c.lineTo(-10 + i * 48, H); c.closePath(); c.fill(); }
        c.restore();
        c.strokeStyle = 'rgba(255,248,234,0.9)'; c.lineWidth = 5; roundRect(c, 8, 8, W - 16, H - 16, 20); c.stroke();
        if (cfg.topStyle === 'burst') {
          c.save(); c.translate(W / 2, H / 2); c.rotate(-0.07);
          starburst(c, 0, 0, 104, 80, 14, cfg.tc1, cfg.tc2);
          txt(c, cfg.top1, 0, -12, 46, cfg.tfg, { weight: 900 });
          txt(c, cfg.top2 ?? '', 0, 36, 27, cfg.tfg, { weight: 900 });
          c.restore();
        } else {
          txt(c, cfg.top1, W / 2, 96, 80, cfg.tfg, { weight: 900 });
          c.fillStyle = cfg.tc2; roundRect(c, W / 2 - 118, 152, 236, 52, 26); c.fill();
          txt(c, cfg.top2 ?? '', W / 2, 179, 30, cfg.tfg, { weight: 900 });
          sparkle(c, 44, 48, 13, cfg.tfg); sparkle(c, W - 44, 206, 11, cfg.tfg);
        }
      }, x + zdir * 0.028, 1.375, zc, { ry: zdir === 1 ? Math.PI / 2 : -Math.PI / 2, glow: 1.06, name: 'gondola-topper' });
      // inner face of the topper (seen from the store interior / default camera on the far end)
      texPlane(G, 0.46, 0.30, 280, 180, (c, W, H) => {
        c.fillStyle = '#124a55'; c.fillRect(0, 0, W, H);
        c.strokeStyle = '#ffd66e'; c.lineWidth = 6; roundRect(c, 8, 8, W - 16, H - 16, 18); c.stroke();
        c.fillStyle = '#fff8ea'; c.beginPath(); c.arc(W / 2, 62, 30, 0, TAU); c.fill();
        drop(c, W / 2, 60, 14, '#ff7466');
        txt(c, 'AMA MART', W / 2, 124, 32, '#fff8ea', { weight: 900, family: FONT_LATIN });
        txt(c, 'あまやどりマート', W / 2, 156, 20, '#8fe3cf', { weight: 700 });
        sparkle(c, 38, 42, 9, '#ffd66e'); sparkle(c, W - 38, 128, 9, '#ffd66e');
      }, x - zdir * 0.03, 1.375, zc, { ry: zdir === 1 ? -Math.PI / 2 : Math.PI / 2, name: 'gondola-topper-inner' });
    }

    // ── build one gondola row ────────────────────────────────────────────
    const ROWS = [
      { zc: -1.62, x0: -3.42, x1: -0.62, cx: -2.02, L: 2.80, cats: ['snacks', 'bakery'],
        right: { c1: '#2aa3a0', c2: '#1b7f86', chip: '#fff8ea', ink: '#154b58', title: 'お菓子', sub: 'SNACKS', icon: 'bag', ib: '#ffd66e', il: '#fff8ea', ia: '#e8544c', tbg: '#ffd66e', tc1: '#ff7466', tc2: '#fff8ea', tfg: '#fff8ea', top1: '新発売', top2: 'NEW!', topStyle: 'burst', ts: 88 },
        left: { c1: '#ff9a6c', c2: '#f2675e', chip: '#fff8ea', ink: '#7a3226', title: '限定', sub: 'LIMITED', icon: 'cup', ib: '#fff0cf', il: '#ff7466', ia: '#ffd66e', tbg: '#e9506f', tc1: '#ffd66e', tc2: '#fff8ea', tfg: '#7a3226', top1: '限定', top2: 'WINTER', topStyle: 'burst', ts: 92 } },
      { zc: -2.72, x0: -3.42, x1: -0.82, cx: -2.12, L: 2.60, cats: ['noodles', 'daily'],
        right: { c1: '#ff8a5c', c2: '#f0675a', chip: '#fff8ea', ink: '#8a3426', title: 'カップ麺', sub: 'NOODLES', icon: 'cup', ib: '#fff0cf', il: '#ff7466', ia: '#ffd66e', tbg: '#2aa3a0', tc1: '#fff8ea', tc2: '#ffd66e', tfg: '#fff8ea', top1: 'おすすめ', top2: 'あったか〜い', topStyle: 'pill', ts: 92 },
        left: { c1: '#ffcf6e', c2: '#ffb45a', chip: '#fff8ea', ink: '#7a4b3c', title: '日用品', sub: 'DAILY GOODS', icon: 'goods', ib: '#8fe3cf', il: '#fff8ea', ia: '#2aa3a0', tbg: '#ffd66e', tc1: '#ffd66e', tc2: '#ff7466', tfg: '#7a4b3c', top1: 'NEW', top2: '毎日つかう', topStyle: 'pill', ts: 76 } },
    ];

    for (let r = 0; r < ROWS.length; r++) {
      const { zc, x0, x1, cx, L } = ROWS[r];
      const SX0 = x0 + 0.06, SX1 = x1 - 0.06, SL = SX1 - SX0;
      const cA = r === 0 ? 0xff7466 : 0xf26a4c; // front-side rim colour (お菓子 / カップ麺)
      const cB = r === 0 ? 0xffb45a : 0x2aa3a0; // back-side rim colour (パン・おやつ / 日用品)

      // base kick + stripes
      rbox(G, L + 0.02, 0.17, 0.51, 0.02, 0x1c5d69, cx, 0.335, zc, { matOpts: { color: 0x1f6570 } });
      bar(cx, 0.385, zc + 0.262, L - 0.08, 0.034, 0.012, cA);
      bar(cx, 0.322, zc + 0.262, L - 0.08, 0.016, 0.012, 0xffe7b0);
      bar(cx, 0.385, zc - 0.262, L - 0.08, 0.034, 0.012, cB);
      bar(cx, 0.322, zc - 0.262, L - 0.08, 0.016, 0.012, 0xffe7b0);
      for (let i = 0; i < 8; i++) { bar(cx - L / 2 + 0.22 + i * (L - 0.44) / 7, 0.29, zc + 0.258, 0.14, 0.022, 0.01, 0x0e3a45); bar(cx - L / 2 + 0.22 + i * (L - 0.44) / 7, 0.29, zc - 0.258, 0.14, 0.022, 0.01, 0x0e3a45); }

      // end panels
      tbox(G, 0.06, 0.93, 0.56, 0xf6dfb9, x0 - 0.03, 0.705, zc);
      tbox(G, 0.06, 0.93, 0.56, 0xf6dfb9, x1 + 0.03, 0.705, zc);
      bar(x1 + 0.065, 1.155, zc, 0.02, 0.045, 0.535, cA);
      bar(x1 + 0.065, 0.285, zc, 0.02, 0.045, 0.535, 0x1d5f6a);
      bar(x0 - 0.065, 1.155, zc, 0.02, 0.045, 0.535, cB);
      bar(x0 - 0.065, 0.285, zc, 0.02, 0.045, 0.535, 0x1d5f6a);
      addEnd(x1 + 0.063, zc, 1, ROWS[r].right);
      addEnd(x0 - 0.063, zc, -1, ROWS[r].left);

      // spine + top rail
      bar(cx, 0.835, zc, SL, 0.82, 0.075, 0xfff1d8);
      bar(cx, 1.252, zc, SL + 0.02, 0.034, 0.095, 0x1d6873);
      bar(cx, 1.265, zc, SL, 0.012, 0.05, 0xffd66e);

      // shelves, rims, price tags, LED strips
      for (const face of [1, -1]) {
        const rimC = face === 1 ? cA : cB;
        for (let t = 0; t < 4; t++) {
          const top = TOPS[t];
          tbox(G, SL, 0.026, 0.226, 0xf5dcb4, cx, top - 0.013, zc + face * 0.158);
          bar(cx, top - 0.03, zc + face * 0.273, SL, 0.038, 0.014, rimC);
          glowBar(cx, top - 0.056, zc + face * 0.263, SL - 0.12, 0.008, 0.008, 0xfff0d0);
          // price tags
          for (let k = 0; k < 9; k++) {
            const tz = zc + face * 0.281;
            const tx = cx - SL / 2 + 0.16 + k * ((SL - 0.32) / 8);
            const cc = (k + t * 2 + r) % 5 === 0 ? 0xfff0cf : (k + t + r) % 6 === 3 ? 0xffe07a : 0xfffaf0;
            bar(tx, top - 0.03, tz, 0.055, 0.027, 0.008, cc);
            if (cc !== 0xfffaf0) bar(tx, top - 0.03, tz + face * 0.004, 0.028, 0.008, 0.005, r === 0 && face === 1 ? 0xe8544c : 0x1d5b66);
          }
        }
      }

      // ── stock: front (+z) side ─────────────────────────────────────────
      if (r === 0) {
        // お菓子: tier3 chip bags; tier2 boxes+bags; tier1 sweets boxes; tier0 big boxes
        stockBags(x0 + 0.145, 18, 0.146, 3, zc, 1, CHIP_PAL, { off: 0 });
        {
          let xx = x0 + 0.11;
          for (let i = 0; i < 5; i++, xx += 0.12) for (let row = 0; row < 2; row++) { const s = SWEET_PAL[(i * 3 + row * 4 + 2) % SWEET_PAL.length]; putBoxG(xx, TOPS[2], zc + (row ? 0.142 : 0.212), 0, [1.06, 0.9 + ((i + row) % 3) * 0.08, 1.0], s); }
          for (let i = 0; i < 5; i++, xx += 0.146) for (let row = 0; row < 2; row++) { const s = CHIP_PAL[(i * 3 + row * 5 + 1) % CHIP_PAL.length]; putBagG(xx, TOPS[2], zc + (row ? 0.134 : 0.204), 0, [0.9, 1.02 + ((i + row) % 3) * 0.03, 1.0], ((i * 3 + row) % 5 - 2) * 0.014, s); }
          for (let i = 0; i < 5; i++, xx += 0.12) for (let row = 0; row < 2; row++) { const s = SWEET_PAL[(i * 4 + row * 3 + 7) % SWEET_PAL.length]; putBoxG(xx, TOPS[2], zc + (row ? 0.142 : 0.212), 0, [1.06, 0.92 + ((i * 2 + row) % 3) * 0.08, 1.0], s); }
          for (let i = 0; i < 4; i++, xx += 0.146) for (let row = 0; row < 2; row++) { const s = CHIP_PAL[(i * 2 + row * 3 + 6) % CHIP_PAL.length]; putBagG(xx, TOPS[2], zc + (row ? 0.134 : 0.204), 0, [0.9, 1.03 + ((i + row) % 3) * 0.03, 1.0], ((i * 3 + row) % 5 - 2) * 0.014, s); }
        }
        stockBoxes(x0 + 0.105, 21, 0.122, 1, zc, 1, SWEET_PAL, { sx: 1.08, off: 3 });
        stockBoxes(x0 + 0.11, 18, 0.14, 0, zc, 1, SWEET_PAL, { sx: 1.22, sy: 1.04, syVar: 0.07, off: 5 });
      } else {
        // カップ麺: tier3 cups (some stacked); tier2 cups; tier1 cups + yakisoba bags; tier0 big cups
        stockCups(x0 + 0.12, 18, 0.135, 3, zc, 1, NOODLE_PAL, { stackEvery: 5, stackOff: 2, off: 0 });
        stockCups(x0 + 0.12, 18, 0.135, 2, zc, 1, NOODLE_PAL, { stackEvery: 6, stackOff: 1, off: 3 });
        {
          let xx = x0 + 0.125;
          for (let i = 0; i < 8; i++, xx += 0.135) for (let row = 0; row < 2; row++) putCupG(xx, TOPS[1], zc + (row ? 0.102 : 0.205), NOODLE_PAL[(i * 2 + row * 3 + 5) % NOODLE_PAL.length], 1.0, ((i * 11 + row * 5) % 5 - 2) * 0.012);
          xx += 0.06;
          for (let i = 0; i < 5; i++, xx += 0.148) for (let row = 0; row < 2; row++) { const s = YAKI_PAL[(i * 2 + row + 1) % YAKI_PAL.length]; putBagG(xx, TOPS[1], zc + (row ? 0.132 : 0.204), 0, [0.9, 1.02 + ((i + row) % 3) * 0.035, 1.0], ((i * 3 + row) % 5 - 2) * 0.014, s); }
          xx += 0.06;
          for (let i = 0; i < 5; i++, xx += 0.135) for (let row = 0; row < 2; row++) putCupG(xx, TOPS[1], zc + (row ? 0.102 : 0.205), NOODLE_PAL[(i * 3 + row * 2 + 2) % NOODLE_PAL.length], 1.0, ((i * 11 + row * 5) % 5 - 2) * 0.012);
        }
        stockCups(x0 + 0.14, 15, 0.16, 0, zc, 1, NOODLE_PAL, { sc: 1.16, off: 4 });
      }

      // ── stock: back (-z) side ──────────────────────────────────────────
      if (r === 0) {
        // パン・おやつ: bread bags, sweet boxes
        stockBags(x0 + 0.145, 18, 0.146, 3, zc, -1, BREAD_PAL, { off: 2 });
        {
          let xx = x0 + 0.11;
          for (let i = 0; i < 5; i++, xx += 0.12) for (let row = 0; row < 2; row++) { const s = SWEET_PAL[(i * 3 + row * 4 + 9) % SWEET_PAL.length]; putBoxG(xx, TOPS[2], zc - (row ? 0.142 : 0.212), Math.PI, [1.06, 0.9 + ((i + row) % 3) * 0.08, 1.0], s); }
          for (let i = 0; i < 6; i++, xx += 0.146) for (let row = 0; row < 2; row++) { const s = BREAD_PAL[(i * 3 + row * 4 + 3) % BREAD_PAL.length]; putBagG(xx, TOPS[2], zc - (row ? 0.134 : 0.204), Math.PI, [0.9, 1.02 + ((i + row) % 3) * 0.03, 1.0], ((i * 3 + row) % 5 - 2) * 0.014, s); }
          for (let i = 0; i < 5; i++, xx += 0.12) for (let row = 0; row < 2; row++) { const s = SWEET_PAL[(i * 4 + row * 3 + 1) % SWEET_PAL.length]; putBoxG(xx, TOPS[2], zc - (row ? 0.142 : 0.212), Math.PI, [1.06, 0.92 + ((i * 2 + row) % 3) * 0.08, 1.0], s); }
          for (let i = 0; i < 3; i++, xx += 0.146) for (let row = 0; row < 2; row++) { const s = BREAD_PAL[(i * 2 + row * 5 + 1) % BREAD_PAL.length]; putBagG(xx, TOPS[2], zc - (row ? 0.134 : 0.204), Math.PI, [0.9, 1.02 + ((i + row) % 3) * 0.03, 1.0], 0, s); }
        }
        stockBags(x0 + 0.145, 18, 0.146, 1, zc, -1, BREAD_PAL, { off: 5 });
        stockBoxes(x0 + 0.105, 21, 0.122, 0, zc, -1, SWEET_PAL, { sx: 1.1, sy: 0.96, off: 2 });
      } else {
        // 日用品: daily bottles, tissue/soap boxes, refill pouches
        for (let row = 0; row < 2; row++) {
          for (let i = 0; i < 12; i++) {
            const s = DRINK_PAL[(i * 2 + row * 3 + 1) % DRINK_PAL.length];
            putBottleG(x0 + 0.15 + i * 0.165, TOPS[3], zc - (row ? 0.15 : 0.218), 1.1 + (i % 3) * 0.05, s);
          }
          for (let i = 0; i < 4; i++) {
            const s = DAILY_PAL[(i * 3 + row * 2 + 4) % DAILY_PAL.length];
            putBoxG(x0 + 2.06 + i * 0.128, TOPS[3], zc - (row ? 0.142 : 0.212), Math.PI, [1.14, 1.0 + (i % 2) * 0.08, 1.0], s);
          }
        }
        stockBoxes(x0 + 0.11, 19, 0.126, 2, zc, -1, DAILY_PAL, { sx: 1.14, off: 1 });
        {
          let xx = x0 + 0.13;
          for (let i = 0; i < 6; i++, xx += 0.146) for (let row = 0; row < 2; row++) { const s = REFILL_PAL[(i * 2 + row * 3) % REFILL_PAL.length]; putBagG(xx, TOPS[1], zc - (row ? 0.134 : 0.204), Math.PI, [0.9, 1.02 + ((i + row) % 3) * 0.03, 1.0], 0, s); }
          xx += 0.06;
          for (let i = 0; i < 8; i++, xx += 0.116) for (let row = 0; row < 2; row++) { const s = DAILY_PAL[(i * 3 + row * 4 + 2) % DAILY_PAL.length]; putBoxG(xx, TOPS[1], zc - (row ? 0.142 : 0.212), Math.PI, [1.02, 0.9 + ((i + row) % 3) * 0.08, 1.0], s); }
          xx += 0.06;
          for (let i = 0; i < 4; i++, xx += 0.146) for (let row = 0; row < 2; row++) { const s = REFILL_PAL[(i * 2 + row * 4 + 2) % REFILL_PAL.length]; putBagG(xx, TOPS[1], zc - (row ? 0.134 : 0.204), Math.PI, [0.9, 1.02 + ((i + row) % 3) * 0.03, 1.0], 0, s); }
        }
        stockBoxes(x0 + 0.12, 17, 0.14, 0, zc, -1, DAILY_PAL, { sx: 1.24, sy: 1.06, syVar: 0.07, off: 6 });
      }

      // POP wobblers on shelf edges + end caps
      if (r === 0) {
        pop(0, -3.06, TOPS[3] + 0.055, zc + 0.292, 0.135, 0.135, 0, -0.1);
        pop(1, -1.42, TOPS[2] + 0.06, zc + 0.292, 0.13, 0.13, 0, 0.08);
        pop(2, -2.32, TOPS[1] + 0.06, zc + 0.292, 0.13, 0.13, 0, -0.06);
        pop(3, -1.06, TOPS[2] + 0.07, zc + 0.294, 0.12, 0.12, 0, 0.1);
        pop(4, -2.42, TOPS[3] + 0.055, zc - 0.292, 0.13, 0.13, Math.PI, 0.08);
        pop(5, -1.12, TOPS[1] + 0.06, zc - 0.292, 0.13, 0.13, Math.PI, -0.06);
        pop(0, x1 + 0.078, 0.56, zc - 0.16, 0.14, 0.14, Math.PI / 2, 0.1);
      } else {
        pop(6, -2.98, TOPS[3] + 0.06, zc + 0.292, 0.135, 0.135, 0, 0.08);
        pop(7, -2.05, TOPS[2] + 0.055, zc + 0.292, 0.16, 0.16, 0, -0.07);
        pop(2, -1.3, TOPS[3] + 0.06, zc + 0.292, 0.13, 0.13, 0, 0.06);
        pop(3, -2.5, TOPS[1] + 0.06, zc + 0.292, 0.12, 0.12, 0, -0.1);
        pop(1, -2.2, TOPS[3] + 0.055, zc - 0.292, 0.13, 0.13, Math.PI, -0.07);
        pop(5, x1 + 0.078, 0.56, zc + 0.16, 0.14, 0.14, Math.PI / 2, -0.1);
      }
    }

    // ── header cards (2 per row) ─────────────────────────────────────────
    addCatCard(-2.70, 1.44, -1.62, { c1: '#ff8a72', c2: '#f26a5e', ink: '#7a3226', title: 'お菓子', titleCol: '#fff8ea', en: 'SNACKS & SWEETS', icon: 'bag', iconBody: '#ffd66e', iconLabel: '#fff8ea', iconAccent: '#e8544c', size: 78 }, 0xff7466);
    addCatCard(-1.34, 1.44, -1.62, { c1: '#ffe07a', c2: '#ffc95a', ink: '#7a4b3c', title: 'パン・おやつ', titleCol: '#6b3f2a', en: 'BAKERY & TREATS', icon: 'bread', size: 60 }, 0xffc95a);
    addCatCard(-2.80, 1.44, -2.72, { c1: '#ff8a5c', c2: '#f2604f', ink: '#7a2f22', title: 'カップ麺', titleCol: '#fff8ea', en: 'INSTANT NOODLES', icon: 'cup', iconBody: '#fff0cf', iconLabel: '#ff7466', iconAccent: '#ffd66e', size: 72 }, 0xf26a4c);
    addCatCard(-1.44, 1.44, -2.72, { c1: '#35b3b0', c2: '#1f8b95', ink: '#0f4a54', title: '日用品', titleCol: '#fff8ea', en: 'DAILY GOODS', icon: 'goods', size: 76 }, 0x2aa3a0);

    // add the POP atlas quads (single merged mesh)
    {
      const pos = [], uvs = [], idx = [];
      for (let qi = 0; qi < popQuads.length; qi++) {
        const q = popQuads[qi];
        _e.set(q.rx || 0, q.ry || 0, q.rz || 0, 'YXZ'); _q.setFromEuler(_e);
        const hw = q.w / 2, hh = q.h / 2;
        const corners = [[-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]];
        const cuv = [[q.uv[0], q.uv[1]], [q.uv[2], q.uv[1]], [q.uv[2], q.uv[3]], [q.uv[0], q.uv[3]]];
        for (let k = 0; k < 4; k++) {
          _v.set(corners[k][0], corners[k][1], corners[k][2]).applyQuaternion(_q);
          pos.push(_v.x + q.x, _v.y + q.y, _v.z + q.z);
          uvs.push(cuv[k][0], cuv[k][1]);
        }
        const b = qi * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, popMat); mesh.name = 'pop-tags'; mesh.frustumCulled = false; G.add(mesh);
    }
  }
  // ═══════════════════════════════════════════════════════════════════════
  //  CHECKOUT COUNTER (right wall, behind wrap-around glass)
  //  x∈[0.98,1.61], z∈[-3.38,-0.80], top y=1.12; faces customers (-x) and camera (+z)
  //  back→front: POS z=-2.95 · hot-snack warmer z=-2.42 · oden z=-1.86 · coffee z=-1.32
  // ═══════════════════════════════════════════════════════════════════════
  function buildCounter() {
    const CX0 = 0.98, CX1 = 1.61, CCX = (CX0 + CX1) / 2, CZ0 = -3.38, CZ1 = -0.80, CL = CZ1 - CZ0, TOP = 1.12;

    // ── carcass ─────────────────────────────────────────────────────────
    rbox(G, 0.60, 0.13, 2.50, 0.02, 0x1c5d69, 1.30, 0.315, -2.09, { matOpts: { color: 0x1f6570 } });
    for (let i = 0; i < 6; i++) bar(0.995, 0.29, -3.2 + i * 0.42, 0.02, 0.035, 0.28, 0x0d3540);
    tbox(G, 0.63, 0.71, CL, 0xf3d9b2, CCX, 0.715, -2.09);
    // customer-facing front panel (wood slats + coral stripe + brand)
    texPlane(G, CL - 0.06, 0.68, 1024, 276, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#fbe7c4'); g.addColorStop(1, '#f0d1a3');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (let x = 0; x < W; x += 44) { c.fillStyle = 'rgba(160,104,54,0.16)'; c.fillRect(x, 0, 3, H); c.fillStyle = 'rgba(255,255,255,0.24)'; c.fillRect(x + 4, 0, 12, H); }
      // teal top & bottom trims
      c.fillStyle = '#1d6873'; c.fillRect(0, 0, W, 20); c.fillStyle = '#ffd66e'; c.fillRect(0, 20, W, 7);
      c.fillStyle = '#1d6873'; c.fillRect(0, H - 26, W, 26); c.fillStyle = '#ff7466'; c.fillRect(0, H - 34, W, 8);
      // big coral ribbon + copy
      roundRect(c, 60, 78, W - 120, 118, 28); c.fillStyle = '#ff7466'; c.fill();
      c.strokeStyle = '#fff3dc'; c.lineWidth = 5; c.stroke();
      txt(c, 'あまやどりマート', W / 2, 122, 62, '#fff8ea', { weight: 900 });
      txt(c, 'HOT SNACK ・ おでん ・ AMA CAFE ・ 24H', W / 2, 168, 28, '#fff3dc', { weight: 700, family: FONT_LATIN });
      drop(c, 100, 140, 15, '#fff3dc'); drop(c, W - 100, 140, 15, '#fff3dc');
      txt(c, 'いつでも、あまやどり。', W / 2, 238, 28, '#a55a3c', { weight: 700 });
    }, 0.977, 0.72, -2.09, { ry: -Math.PI / 2, name: 'counter-front' });
    // +z end panel (faces the camera at the counter's front end)
    texPlane(G, 0.60, 0.68, 512, 580, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#fbe7c4'); g.addColorStop(1, '#f1d2a4');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (let x = 0; x < W; x += 42) { c.fillStyle = 'rgba(160,104,54,0.16)'; c.fillRect(x, 0, 3, H); c.fillStyle = 'rgba(255,255,255,0.26)'; c.fillRect(x + 4, 0, 11, H); }
      c.fillStyle = '#1d6873'; c.fillRect(0, 0, W, 62); c.fillStyle = '#ffd66e'; c.fillRect(0, 62, W, 7);
      c.save(); c.font = '900 31px ' + FONT_LATIN; c.fillStyle = '#fff8ea'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('A M A Y A D O R I   M A R T', W / 2, 32); c.restore();
      // coral plaque
      const pg = c.createLinearGradient(0, 110, 0, 330); pg.addColorStop(0, '#ff8971'); pg.addColorStop(1, '#f2605a');
      roundRect(c, 38, 106, W - 76, 220, 30); c.fillStyle = pg; c.fill();
      c.strokeStyle = '#fff3dc'; c.lineWidth = 6; roundRect(c, 48, 116, W - 96, 200, 24); c.stroke();
      // logo roundel
      c.fillStyle = '#fff3dc'; c.beginPath(); c.arc(W / 2, 172, 34, 0, TAU); c.fill();
      drop(c, W / 2, 170, 15, '#ff7466');
      txt(c, 'あまやどりマート', W / 2, 246, 47, '#fff8ea', { weight: 900 });
      txt(c, 'あったかい、ひとやすみ。', W / 2, 292, 24, '#fff3dc', { weight: 700 });
      // lower copy + waves
      txt(c, 'HOT SNACK ・ おでん ・ AMA CAFE', W / 2, 374, 23, '#1d6873', { weight: 900, family: FONT_LATIN });
      pill(c, W / 2 - 92, 398, 184, 44, '#ffd66e', '24H OPEN', '#7a4b3c', 24, { family: FONT_LATIN });
      c.fillStyle = '#1d6873'; c.fillRect(0, H - 88, W, 88);
      c.strokeStyle = 'rgba(255,248,234,0.55)'; c.lineWidth = 4;
      for (let k = 0; k < 3; k++) { c.beginPath(); for (let x = 0; x <= W; x += 8) c.lineTo(x, H - 62 + k * 18 + Math.sin(x / 22 + k * 1.2) * 6); c.stroke(); }
      c.fillStyle = '#ff7466'; c.fillRect(0, H - 96, W, 8);
    }, CCX, 0.72, -0.797, { name: 'counter-end' });

    // countertop (dark slate, toon so it catches the warm lights)
    tbox(G, 0.70, 0.055, 2.63, 0x4c586c, 1.29, 1.0925, -2.10, { matOpts: { color: 0x566378 } });
    bar(1.29, 1.122, -0.786, 0.66, 0.012, 0.02, 0xffd66e); // slim brass nose on the camera-side lip
    bar(0.945, 1.10, -2.10, 0.014, 0.036, 2.6, 0xffd66e);

    // ── A. POS register (faces +z / the camera & entering customers) ────
    {
      const PZ = -2.95, PX = 1.36;
      rbox(G, 0.24, 0.035, 0.30, 0.012, 0x3b4556, PX, TOP + 0.018, PZ - 0.02, { matOpts: { color: 0x434e61 } });
      bar(PX + 0.02, 1.265, PZ - 0.03, 0.06, 0.25, 0.075, 0x3b4556);
      bar(PX + 0.02, 1.165, PZ - 0.03, 0.1, 0.04, 0.1, 0x2c3543);
      // screen slab, tilted back and angled a touch toward the camera
      rbox(G, 0.45, 0.30, 0.045, 0.03, 0x262e3c, PX, 1.475, PZ - 0.005, { rx: -0.14, ry: 0.18, matOpts: { color: 0x2e3747 } });
      const posMat = texMat(640, 392, (c, W, H) => {
        c.fillStyle = '#fff8ea'; c.fillRect(0, 0, W, H);
        c.fillStyle = '#ff7466'; c.fillRect(0, 0, W, 62);
        c.fillStyle = '#fff8ea'; c.beginPath(); c.arc(38, 31, 20, 0, TAU); c.fill(); drop(c, 38, 30, 9, '#ff7466');
        txt(c, 'あまやどりマート', 70, 32, 32, '#fff8ea', { weight: 900, align: 'left' });
        roundRect(c, W - 118, 13, 96, 36, 18); c.fillStyle = '#ffd66e'; c.fill(); txt(c, 'レジ', W - 70, 33, 24, '#7a4b3c', { weight: 900 });
        const rows = [['おにぎり 鮭', '¥150', '#ff8a72'], ['おでん 大根', '¥100', '#ffd66e'], ['からあげ', '¥220', '#ffb45a'], ['カフェラテ', '¥180', '#c9863e']];
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i], y = 100 + i * 62;
          c.fillStyle = r[2]; roundRect(c, 24, y - 20, 34, 34, 10); c.fill();
          txt(c, r[0], 74, y, 30, '#3b2c26', { weight: 700, align: 'left' });
          txt(c, r[1], 404, y, 30, '#3b2c26', { weight: 900, align: 'right', family: FONT_LATIN });
          c.fillStyle = 'rgba(160,130,90,0.25)'; c.fillRect(24, y + 26, 400, 2);
        }
        roundRect(c, 436, 86, 182, 150, 18); c.fillStyle = '#1d5b66'; c.fill();
        txt(c, '合計', 527, 114, 24, '#b8ecdf', { weight: 700 });
        txt(c, '¥650', 527, 162, 54, '#fff8ea', { weight: 900, family: FONT_LATIN });
        txt(c, '(税込)', 527, 204, 20, '#b8ecdf', { weight: 700 });
        roundRect(c, 436, 250, 182, 56, 28); c.fillStyle = '#8fe3cf'; c.fill(); txt(c, 'お会計', 527, 280, 30, '#0f4a54', { weight: 900 });
        roundRect(c, 24, 300, 392, 62, 16); c.fillStyle = '#f6ecd8'; c.fill();
        txt(c, '電子マネー・QRコード 使えます', 220, 332, 25, '#7a5a3c', { weight: 700 });
        for (let i = 0; i < 34; i++) { c.fillStyle = (i % 3 === 0) ? '#22305d' : '#6b5a4c'; c.fillRect(30 + i * 11, 370, (i % 4 === 0) ? 7 : 3, 12); }
        c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(530, 332, 16, 0, TAU); c.fill(); txt(c, 'P', 530, 333, 20, '#7a4b3c', { weight: 900, family: FONT_LATIN });
      }, { glow: 1.08 });
      quad(G, 0.405, 0.248, posMat, PX + 0.012, 1.476, PZ + 0.022, { rx: -0.14, ry: 0.18, name: 'pos-screen' });
      anim.pulse.push({ mat: posMat, base: 1.08, amp: 0.035, speed: 1.6, phase: 0.4 });
      addGlowSprite(G, 0xbff4ff, 0.8, PX, 1.47, PZ + 0.12, 0.10);
      // receipt printer + paper roll
      rbox(G, 0.17, 0.11, 0.17, 0.02, 0xf6e6c8, 1.49, TOP + 0.055, -3.25, { matOpts: { color: 0xf6e6c8 } });
      bar(1.49, 1.165, -3.25, 0.12, 0.014, 0.12, 0x2aa3a0);
      bar(1.49, 1.235, -3.25, 0.085, 0.075, 0.01, 0xfffaf0, { rx: -0.22 });
      bar(1.49, 1.20, -3.166, 0.07, 0.026, 0.008, 0x1d5b66);
      // card reader in front of POS + blinking LED
      rbox(G, 0.115, 0.048, 0.17, 0.014, 0x3a4557, 1.10, TOP + 0.024, -2.69, { ry: 0.16, matOpts: { color: 0x444f62 } });
      bar(1.10, 1.151, -2.69, 0.07, 0.006, 0.1, 0xa9dff0, { ry: 0.16 });
      bar(1.10, 1.151, -2.615, 0.055, 0.006, 0.026, 0x30394a, { ry: 0.16 });
      const ledMat = new THREE.MeshBasicMaterial({ color: 0x8dffc0, toneMapped: false });
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), ledMat); led.position.set(1.06, 1.155, -2.735); G.add(led);
      anim.pulse.push({ mat: ledMat, base: 0.9, amp: 0.65, speed: 3.4, phase: 0 });
      // a little "Pay" tent card beside the reader
      texPlane(G, 0.15, 0.10, 160, 108, (c, W, H) => {
        c.fillStyle = '#fff8ea'; roundRect(c, 2, 2, W - 4, H - 4, 14); c.fill(); c.strokeStyle = '#ff7466'; c.lineWidth = 6; roundRect(c, 6, 6, W - 12, H - 12, 11); c.stroke();
        txt(c, 'Pay', W / 2, 42, 40, '#154b58', { weight: 900, family: FONT_LATIN });
        txt(c, '使えます', W / 2, 80, 26, '#e8544c', { weight: 900 });
      }, 0.995, 1.128, -2.53, { rx: -0.3, name: 'pay-card' });
      bar(1.0, 1.115, -2.53, 0.07, 0.01, 0.05, 0x3a4557);
    }

    // ── transparent acrylic sneeze guard beside the register ─────────────
    {
      const acrMat = texMat(512, 640, (c, W, H) => {
        c.clearRect(0, 0, W, H);
        roundRect(c, 6, 6, W - 12, H - 12, 46);
        const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, 'rgba(214,246,255,0.22)'); g.addColorStop(0.5, 'rgba(190,235,250,0.05)'); g.addColorStop(1, 'rgba(214,246,255,0.16)');
        c.fillStyle = g; c.fill();
        c.save(); c.clip();
        c.fillStyle = 'rgba(255,255,255,0.36)'; c.beginPath(); c.moveTo(W * 0.14, 0); c.lineTo(W * 0.26, 0); c.lineTo(W * 0.08, H); c.lineTo(-W * 0.04, H); c.closePath(); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.2)'; c.beginPath(); c.moveTo(W * 0.62, 0); c.lineTo(W * 0.7, 0); c.lineTo(W * 0.54, H); c.lineTo(W * 0.46, H); c.closePath(); c.fill();
        c.restore();
        c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 6; roundRect(c, 6, 6, W - 12, H - 12, 46); c.stroke();
        c.strokeStyle = 'rgba(143,227,207,0.85)'; c.lineWidth = 3; roundRect(c, 14, 14, W - 28, H - 28, 38); c.stroke();
      }, { transparent: true, depthWrite: false, side: THREE.DoubleSide });
      quad(G, 0.46, 0.56, acrMat, 0.985, 1.425, -2.95, { ry: -Math.PI / 2, renderOrder: 5, name: 'acrylic-main' });
      quad(G, 0.16, 0.56, acrMat, 1.065, 1.425, -2.722, { renderOrder: 5, name: 'acrylic-return' });
      bar(0.985, 1.705, -2.95, 0.022, 0.022, 0.47, 0x2aa3a0);
      bar(1.065, 1.705, -2.722, 0.17, 0.022, 0.022, 0x2aa3a0);
      bar(0.985, 1.15, -2.72, 0.05, 0.05, 0.03, 0x2aa3a0);
      bar(0.985, 1.15, -3.18, 0.05, 0.05, 0.03, 0x2aa3a0);
    }

    // ── B. hot-snack warmer (z=-2.42) ──────────────────────────────────
    {
      const WZ = -2.42, WX = 1.30;
      // base + roof
      rbox(G, 0.41, 0.078, 0.42, 0.022, 0xf26a5e, WX, TOP + 0.039, WZ, { matOpts: { color: 0xf26a5e } });
      rbox(G, 0.42, 0.048, 0.44, 0.02, 0xfff1d6, WX, 1.618, WZ, { matOpts: { color: 0xfff1d6 } });
      bar(WX, 1.645, WZ, 0.36, 0.012, 0.38, 0xff7466);
      // corner posts
      for (const dx of [-0.195, 0.195]) for (const dz of [-0.2, 0.2]) bar(WX + dx, 1.39, WZ + dz, 0.026, 0.42, 0.026, 0x8f3c34);
      // warm interior backing at the -x side (seen through the glass)
      texPlane(G, 0.38, 0.40, 256, 256, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#ffe2a6'); g.addColorStop(0.5, '#ffc26e'); g.addColorStop(1, '#f29a4c');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        // rack shadows
        c.fillStyle = 'rgba(150,80,20,0.25)'; c.fillRect(0, 0, 18, H); c.fillRect(W - 18, 0, 18, H);
        const rg = c.createRadialGradient(W * 0.5, 24, 6, W * 0.5, 24, W * 0.6); rg.addColorStop(0, 'rgba(255,250,225,0.9)'); rg.addColorStop(1, 'rgba(255,250,225,0)'); c.fillStyle = rg; c.fillRect(0, 0, W, H * 0.6);
      }, 1.112, 1.39, WZ, { ry: Math.PI / 2, glow: 1.14, name: 'warmer-glow' });
      // wire shelves + parchment
      bar(1.22, 1.376, WZ, 0.19, 0.012, 0.36, 0xfff1d6);        // upper tray (far side)
      bar(1.39, 1.216, WZ, 0.19, 0.012, 0.36, 0xfff1d6);        // lower tray (near side)
      bar(1.22, 1.386, WZ - 0.185, 0.2, 0.022, 0.012, 0xd7dfe6);
      bar(1.39, 1.226, WZ - 0.185, 0.2, 0.022, 0.012, 0xd7dfe6);
      // fried chicken / korokke / sausage pieces (nuggets + chunks, golden browns)
      const kara = (x, y, z, sx, sy, sz, col) => put('nugget', x, y, z, { sx, sy, sz, ry: (x * 7 + z * 3) % 1, color: col });
      // upper tray: karaage + korokke
      kara(1.155, 1.418, WZ - 0.115, 0.078, 0.062, 0.07, 0xd98b3f); kara(1.235, 1.414, WZ - 0.125, 0.072, 0.055, 0.065, 0xe3a04c);
      kara(1.185, 1.424, WZ - 0.035, 0.07, 0.058, 0.066, 0xc77a33); kara(1.265, 1.414, WZ - 0.045, 0.074, 0.056, 0.06, 0xe0a052);
      kara(1.21, 1.418, WZ + 0.075, 0.086, 0.044, 0.072, 0xe6ac5e); kara(1.16, 1.42, WZ + 0.12, 0.066, 0.056, 0.062, 0xd98b3f);
      kara(1.27, 1.416, WZ + 0.12, 0.068, 0.052, 0.066, 0xcc8338);
      // lower tray: korokke patties, cheese dogs, a little lettuce
      put('chunk', 1.35, 1.238, WZ - 0.1, { sx: 0.085, sy: 0.026, sz: 0.1, ry: 0.3, color: 0x7cc56a });
      kara(1.36, 1.258, WZ - 0.08, 0.115, 0.05, 0.085, 0xe2a45a); kara(1.43, 1.258, WZ - 0.04, 0.115, 0.05, 0.085, 0xd99848);
      kara(1.355, 1.252, WZ + 0.03, 0.12, 0.045, 0.075, 0xe8b062); kara(1.43, 1.252, WZ + 0.06, 0.11, 0.046, 0.075, 0xdd9c4c);
      put('cyl', 1.36, 1.252, WZ + 0.13, { sx: 0.026, sy: 0.14, sz: 0.026, rx: Math.PI / 2, rz: 0.5, color: 0xd2693f });
      put('cyl', 1.435, 1.252, WZ + 0.14, { sx: 0.026, sy: 0.13, sz: 0.026, rx: Math.PI / 2, rz: 0.45, color: 0xdb7448 });
      // heat lamps + glow strips under the roof
      glowBar(1.22, 1.598, WZ, 0.16, 0.012, 0.012, 0xffc878);
      glowBar(1.39, 1.598, WZ, 0.16, 0.012, 0.012, 0xffc878);
      glowBar(WX, 1.598, WZ - 0.18, 0.34, 0.012, 0.012, 0xffd08a);
      glowBar(WX, 1.598, WZ + 0.18, 0.34, 0.012, 0.012, 0xffd08a);
      // glass: four tinted panes with a soft sheen
      const gMat = new THREE.MeshBasicMaterial({ color: 0xffe3b8, transparent: true, opacity: 0.11, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      quad(G, 0.40, 0.41, gMat, WX + 0.2, 1.39, WZ, { ry: Math.PI / 2, renderOrder: 4, name: 'warmer-glass' });
      quad(G, 0.40, 0.41, gMat, WX, 1.39, WZ + 0.2, { renderOrder: 4 });
      const sheen = texMat(256, 256, (c, W, H) => { c.clearRect(0, 0, W, H); c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); c.moveTo(34, 0); c.lineTo(76, 0); c.lineTo(160, H); c.lineTo(118, H); c.closePath(); c.fill(); c.fillStyle = 'rgba(255,255,255,0.3)'; c.beginPath(); c.moveTo(180, 0); c.lineTo(198, 0); c.lineTo(98, H); c.lineTo(80, H); c.closePath(); c.fill(); }, { transparent: true, depthWrite: false, side: THREE.DoubleSide });
      quad(G, 0.4, 0.41, sheen, WX + 0.203, 1.39, WZ, { ry: Math.PI / 2, renderOrder: 5 });
      quad(G, 0.4, 0.41, sheen, WX, 1.39, WZ + 0.203, { renderOrder: 5 });
      addGlowSprite(G, 0xffbb70, 1.0, WX, 1.42, WZ + 0.04, 0.16);
      // front strip label on the +z base + standing "HOT SNACK" card
      texPlane(G, 0.385, 0.062, 420, 68, (c, W, H) => {
        c.fillStyle = '#a8392f'; c.fillRect(0, 0, W, H);
        c.fillStyle = '#ffd66e'; c.fillRect(0, 0, W, 6); c.fillRect(0, H - 6, W, 6);
        txt(c, 'HOT SNACK', 108, 35, 34, '#ffe07a', { weight: 900, family: FONT_LATIN });
        txt(c, 'からあげ・コロッケ', 304, 36, 25, '#fff8ea', { weight: 900 });
      }, WX, 1.158, WZ + 0.213, { name: 'warmer-strip' });
      // standing card on top
      bar(WX - 0.15, 1.69, WZ - 0.06, 0.02, 0.1, 0.02, 0x8f3c34);
      bar(WX + 0.15, 1.69, WZ - 0.06, 0.02, 0.1, 0.02, 0x8f3c34);
      texPlane(G, 0.40, 0.135, 420, 144, (c, W, H) => {
        c.fillStyle = '#fff3d8'; roundRect(c, 2, 2, W - 4, H - 4, 18); c.fill();
        c.strokeStyle = '#ff7466'; c.lineWidth = 7; roundRect(c, 7, 7, W - 14, H - 14, 14); c.stroke();
        pill(c, 20, 18, 168, 42, '#ff7466', 'HOT SNACK', '#fff8ea', 25, { family: FONT_LATIN });
        txt(c, '揚げたて', 302, 40, 38, '#b03a32', { weight: 900 });
        txt(c, 'からあげ 5個入 ¥220 ・ コロッケ ¥120', W / 2, 96, 26, '#6b3f2a', { weight: 700 });
        // little steam curls
        c.strokeStyle = '#ffb45a'; c.lineWidth = 5; c.lineCap = 'round';
        for (const sx of [44, 68, 92]) { c.beginPath(); c.moveTo(sx, 122); c.quadraticCurveTo(sx - 8, 112, sx + 2, 102); c.stroke(); }
        c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(360, 104, 24, 0, TAU); c.fill(); txt(c, '¥220', 360, 105, 19, '#7a4b3c', { weight: 900, family: FONT_LATIN });
      }, WX, 1.775, WZ - 0.055, { rx: -0.16, glow: 1.04, name: 'warmer-card' });
    }

    // ── C. oden pot + flag + steam (z=-1.86) ────────────────────────────
    const odenBase = { x0: 1.075, x1: 1.525, z0: -2.045, z1: -1.675 };
    {
      const PX = 1.30, PZ = -1.86;
      // steel pot walls & rim
      bar(PX, 1.134, PZ, 0.45, 0.02, 0.37, 0x99a6b3);
      for (const sx of [1.078, 1.522]) bar(sx, 1.19, PZ, 0.022, 0.125, 0.37, 0xc6d0da);
      for (const sz of [-2.048, -1.672]) bar(PX, 1.19, sz, 0.466, 0.125, 0.022, 0xc6d0da);
      for (const sx of [1.076, 1.524]) bar(sx, 1.252, PZ, 0.034, 0.024, 0.39, 0xe3e9ef);
      for (const sz of [-2.052, -1.668]) bar(PX, 1.252, sz, 0.48, 0.024, 0.034, 0xe3e9ef);
      // glistening amber broth
      texPlane(G, 0.43, 0.335, 300, 232, (c, W, H) => {
        const g = c.createRadialGradient(W * 0.48, H * 0.45, 8, W * 0.5, H * 0.5, W * 0.72);
        g.addColorStop(0, '#ffd58a'); g.addColorStop(0.55, '#f2b45e'); g.addColorStop(1, '#dc9744');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        // divider shadows
        c.fillStyle = 'rgba(120,66,22,0.34)'; c.fillRect(W / 2 - 5, 0, 10, H); c.fillRect(0, H / 3 - 4, W, 8); c.fillRect(0, 2 * H / 3 - 4, W, 8);
        // oil glints
        c.fillStyle = 'rgba(255,248,220,0.55)';
        for (const [x, y, rx, ry] of [[60, 50, 16, 5], [190, 30, 22, 6], [120, 110, 18, 5], [240, 120, 14, 4], [70, 180, 20, 6], [210, 196, 16, 5]]) { c.beginPath(); c.ellipse(x, y, rx, ry, 0.3, 0, TAU); c.fill(); }
      }, PX, 1.235, PZ, { rx: -Math.PI / 2, glow: 1.02, name: 'oden-broth' });
      // compartment dividers
      bar(PX, 1.24, PZ, 0.014, 0.028, 0.345, 0xd2dae2);
      bar(PX, 1.24, -1.9625, 0.43, 0.028, 0.014, 0xd2dae2);
      bar(PX, 1.24, -1.7975, 0.43, 0.028, 0.014, 0xd2dae2);
      // items
      const dc = (x, z, r, h, col, extra) => { put('cyl', x, 1.243 + h / 2, z, { sx: r, sy: h, sz: r, color: col }); if (extra) put('nugget', x, 1.246 + h, z, { sx: r * 1.2, sy: 0.012, sz: r * 1.2, color: extra }); };
      // daikon (3 golden rounds)
      dc(1.145, -1.995, 0.045, 0.03, 0xf6d898, 0xffe7b6); dc(1.215, -1.985, 0.043, 0.03, 0xf3d08c, 0xffe7b6); dc(1.185, -1.94, 0.044, 0.03, 0xf6d898, 0xffe7b6);
      // eggs
      put('nugget', 1.365, 1.268, -1.995, { sx: 0.072, sy: 0.058, sz: 0.066, color: 0xf9e9cc }); put('nugget', 1.435, 1.268, -1.982, { sx: 0.072, sy: 0.058, sz: 0.066, color: 0xf2dcb8 });
      put('nugget', 1.40, 1.268, -1.94, { sx: 0.07, sy: 0.056, sz: 0.064, color: 0xf7e3c0 });
      // konjac (2 grey-brown slabs)
      put('chunk', 1.16, 1.258, -1.878, { sx: 0.078, sy: 0.026, sz: 0.06, ry: 0.6, color: 0x8d8179 }); put('chunk', 1.225, 1.258, -1.842, { sx: 0.074, sy: 0.026, sz: 0.056, ry: -0.35, color: 0x9a8d83 });
      // chikuwa tubes + beef ball
      put('cyl', 1.36, 1.262, -1.865, { sx: 0.026, sy: 0.12, sz: 0.026, rx: Math.PI / 2, rz: 0.35, color: 0xd9a86c });
      put('cyl', 1.425, 1.262, -1.855, { sx: 0.026, sy: 0.115, sz: 0.026, rx: Math.PI / 2, rz: 0.2, color: 0xc99858 });
      put('nugget', 1.335, 1.262, -1.80, { sx: 0.058, sy: 0.048, sz: 0.058, color: 0xb07a48 });
      // atsuage + fishcake + greens
      put('chunk', 1.155, 1.262, -1.742, { sx: 0.085, sy: 0.034, sz: 0.07, ry: 0.2, color: 0xd99a50 }); put('chunk', 1.225, 1.262, -1.766, { sx: 0.08, sy: 0.032, sz: 0.065, ry: -0.3, color: 0xe4aa60 });
      put('nugget', 1.36, 1.264, -1.742, { sx: 0.07, sy: 0.05, sz: 0.062, color: 0xfff0d6 }); put('nugget', 1.425, 1.264, -1.752, { sx: 0.066, sy: 0.046, sz: 0.058, color: 0xffe3c2 });
      for (const [gx, gz] of [[1.335, -1.70], [1.46, -1.72], [1.25, -1.90], [1.1, -1.83], [1.42, -1.99]]) put('nugget', gx, 1.262, gz, { sx: 0.032, sy: 0.018, sz: 0.032, color: 0x6fbf6a });
      // ladle resting at the back corner
      bar(1.50, 1.29, -2.02, 0.012, 0.014, 0.24, 0xcfd8e1, { rx: 0.25, ry: 0.2 });
      put('nugget', 1.51, 1.275, -1.94, { sx: 0.065, sy: 0.02, sz: 0.065, color: 0xb9c5d0 });
      // "おでん" flag on a stick at the front-right corner of the pot
      put('cyl', 1.575, 1.50, -1.655, { sx: 0.009, sy: 0.76, sz: 0.009, color: 0xb98a52 });
      put('nugget', 1.575, 1.885, -1.655, { sx: 0.03, sy: 0.03, sz: 0.03, color: 0xffd66e });
      texPlane(G, 0.14, 0.38, 128, 352, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#ff9a4c'); g.addColorStop(1, '#ff7b52');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.fillStyle = '#fff3d8'; c.fillRect(0, 0, W, 16); c.fillRect(0, H - 16, W, 16);
        c.fillStyle = '#ffd66e'; c.fillRect(0, 16, W, 6); c.fillRect(0, H - 22, W, 6);
        // vertical おでん
        txt(c, 'お', W / 2, 84, 74, '#fff8ea', { weight: 900 });
        txt(c, 'で', W / 2, 172, 74, '#fff8ea', { weight: 900 });
        txt(c, 'ん', W / 2, 260, 74, '#fff8ea', { weight: 900 });
        c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(W / 2, 314, 13, 0, TAU); c.fill(); drop(c, W / 2, 316, 6, '#ff7b52');
        c.strokeStyle = 'rgba(255,248,234,0.85)'; c.lineWidth = 4;
        c.beginPath(); c.moveTo(18, 40); c.quadraticCurveTo(8, 58, 20, 72); c.stroke(); c.beginPath(); c.moveTo(W - 18, 36); c.quadraticCurveTo(W - 8, 54, W - 20, 68); c.stroke();
      }, 1.487, 1.69, -1.657, { glow: 1.05, name: 'oden-flag' });
      // little "おでん" standing menu tent on the camera side
      texPlane(G, 0.235, 0.17, 300, 216, (c, W, H) => {
        c.fillStyle = '#fff8ea'; roundRect(c, 2, 2, W - 4, H - 4, 18); c.fill();
        c.strokeStyle = '#ff8a4c'; c.lineWidth = 8; roundRect(c, 8, 8, W - 16, H - 16, 13); c.stroke();
        c.fillStyle = '#ff8a4c'; c.beginPath(); c.arc(52, 62, 30, 0, TAU); c.fill(); txt(c, 'お', 52, 64, 36, '#fff8ea', { weight: 900 });
        txt(c, 'おでん', 170, 58, 54, '#154b58', { weight: 900 });
        txt(c, '全品 ¥100', 176, 112, 42, '#e8544c', { weight: 900 });
        txt(c, 'だいこん・たまご・こんにゃく・ちくわ', W / 2, 152, 20, '#7a4b3c', { weight: 700 });
        c.fillStyle = '#ffd66e'; roundRect(c, 34, 168, 232, 32, 16); c.fill();
        txt(c, 'あったか はじめました', W / 2, 185, 21, '#7a4b3c', { weight: 900 });
      }, 1.125, 1.207, -1.64, { rx: -0.26, glow: 1.04, name: 'oden-card' });
      bar(1.10, 1.127, -1.647, 0.16, 0.014, 0.05, 0x3a4557);
      // paper cup stack + single cup beside the pot
      for (let i = 0; i < 4; i++) put('cyl', 1.075, 1.155 + i * 0.022, -2.125, { sx: 0.038, sy: 0.062, sz: 0.038, color: (i === 3) ? 0xfff6e6 : 0xffe9c9 });
      put('cyl', 1.075, 1.18, -2.125, { sx: 0.0392, sy: 0.018, sz: 0.0392, color: 0xff7b6c });
      put('cyl', 1.16, 1.17, -2.128, { sx: 0.038, sy: 0.075, sz: 0.038, color: 0xfff3dc });
      put('cyl', 1.16, 1.18, -2.128, { sx: 0.0392, sy: 0.02, sz: 0.0392, color: 0xff7b6c });
      addGlowSprite(G, 0xffc27a, 1.1, 1.30, 1.48, -1.86, 0.15);
    }

    // ── D. self-serve coffee machine (z=-1.32) ──────────────────────────
    {
      const MZ = -1.32, MX = 1.345;
      rbox(G, 0.36, 0.57, 0.38, 0.055, 0x1c5b66, MX, 1.405, MZ, { matOpts: { color: 0x216571 } });
      // +z side panel (hero read from the camera)
      texPlane(G, 0.33, 0.50, 360, 520, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#fff8e8'); g.addColorStop(1, '#ffedd0'); c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.fillStyle = '#1d5b66'; c.fillRect(0, 0, W, 86); c.fillStyle = '#ff7466'; c.fillRect(0, 86, W, 8);
        drop(c, 40, 38, 13, '#ffd66e'); txt(c, 'AMA CAFE', 70, 42, 40, '#fff8ea', { weight: 900, align: 'left', family: FONT_LATIN });
        txt(c, 'あまやどり珈琲', 72, 74, 19, '#b8ecdf', { weight: 700, align: 'left' });
        // cup
        c.fillStyle = 'rgba(160,100,50,0.14)'; c.beginPath(); c.ellipse(W / 2, 268, 86, 18, 0, 0, TAU); c.fill();
        c.fillStyle = '#fffaf0'; c.beginPath(); c.moveTo(118, 140); c.lineTo(242, 140); c.lineTo(222, 262); c.lineTo(138, 262); c.closePath(); c.fill();
        c.fillStyle = '#ff7b6c'; c.beginPath(); c.moveTo(125, 178); c.lineTo(235, 178); c.lineTo(230, 210); c.lineTo(130, 210); c.closePath(); c.fill();
        c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(180, 194, 13, 0, TAU); c.fill(); drop(c, 180, 196, 6, '#ff7b6c');
        c.fillStyle = '#e9d2aa'; c.beginPath(); c.ellipse(180, 142, 62, 13, 0, 0, TAU); c.fill();
        c.fillStyle = '#6b4630'; c.beginPath(); c.ellipse(180, 143, 53, 9.5, 0, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(160,120,80,0.7)'; c.lineWidth = 7; c.lineCap = 'round';
        for (const sx of [150, 180, 210]) { c.beginPath(); c.moveTo(sx, 118); c.quadraticCurveTo(sx - 14, 98, sx + 4, 76); c.stroke(); }
        txt(c, 'HOT COFFEE', W / 2, 320, 46, '#154b58', { weight: 900, family: FONT_LATIN });
        c.fillStyle = '#ffd66e'; roundRect(c, 86, 350, 188, 62, 31); c.fill(); c.strokeStyle = '#ff8a4c'; c.lineWidth = 4; c.stroke();
        txt(c, '100円', 180, 383, 42, '#7a4b3c', { weight: 900 });
        txt(c, 'セルフ ・ ホット / アイス', W / 2, 444, 25, '#a55a3c', { weight: 700 });
        // beans
        for (const [bx, by, rot] of [[48, 482, 0.4], [74, 492, -0.3], [312, 480, 0.5], [292, 494, -0.2]]) { c.save(); c.translate(bx, by); c.rotate(rot); c.fillStyle = '#7a4b3c'; c.beginPath(); c.ellipse(0, 0, 12, 8, 0, 0, TAU); c.fill(); c.strokeStyle = '#ffedd0'; c.lineWidth = 2; c.beginPath(); c.moveTo(-7, 0); c.quadraticCurveTo(0, 4, 7, 0); c.stroke(); c.restore(); }
        c.fillStyle = '#ff7466'; c.fillRect(0, H - 10, W, 10);
      }, MX, 1.405, MZ + 0.192, { name: 'coffee-side' });
      // -x front panel (customer side): screen, buttons, spout
      texPlane(G, 0.33, 0.50, 360, 520, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#216571'); g.addColorStop(1, '#144650'); c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.strokeStyle = 'rgba(255,240,207,0.35)'; c.lineWidth = 5; roundRect(c, 10, 10, W - 20, H - 20, 22); c.stroke();
        txt(c, 'AMA CAFE', W / 2, 44, 34, '#fff8ea', { weight: 900, family: FONT_LATIN });
        // screen
        roundRect(c, 46, 74, W - 92, 124, 16); c.fillStyle = '#0f3a45'; c.fill();
        const sg = c.createLinearGradient(0, 84, 0, 190); sg.addColorStop(0, '#e8fdff'); sg.addColorStop(1, '#9fe8ea'); c.fillStyle = sg; roundRect(c, 54, 82, W - 108, 108, 12); c.fill();
        txt(c, 'HOT', 108, 114, 28, '#154b58', { weight: 900, family: FONT_LATIN }); txt(c, 'ICE', 252, 114, 28, '#7a9ea6', { weight: 900, family: FONT_LATIN });
        c.fillStyle = '#154b58'; roundRect(c, 78, 134, 60, 7, 3.5); c.fill(); roundRect(c, 222, 134, 60, 7, 3.5); c.fill();
        txt(c, 'R  ・  L', W / 2, 164, 30, '#154b58', { weight: 900, family: FONT_LATIN });
        // buttons
        const bs = [[92, '#ff7466', 'ホット'], [180, '#8fe3cf', 'アイス'], [268, '#ffd66e', 'ラテ']];
        for (const [bx, col, lab] of bs) { c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.arc(bx, 252, 29, 0, TAU); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(bx, 248, 27, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,0.45)'; c.beginPath(); c.arc(bx - 8, 240, 8, 0, TAU); c.fill(); txt(c, lab, bx, 292, 22, '#fff8ea', { weight: 700 }); }
        // spout area
        c.fillStyle = '#0d3540'; roundRect(c, 116, 322, 128, 96, 14); c.fill();
        c.fillStyle = '#c9d4de'; roundRect(c, 160, 336, 40, 14, 5); c.fill(); roundRect(c, 170, 348, 20, 26, 5); c.fill();
        txt(c, 'セルフ', W / 2, 448, 24, '#b8ecdf', { weight: 700 });
        txt(c, 'HOT 100円 / ICE 120円', W / 2, 486, 22, '#ffd66e', { weight: 900 });
      }, MX - 0.182, 1.405, MZ, { ry: -Math.PI / 2, name: 'coffee-front' });
      // spout protrusion + drip tray + brewed cup + steam
      put('cyl', 1.155, 1.44, MZ, { sx: 0.022, sy: 0.07, sz: 0.022, rz: Math.PI / 2, color: 0xcdd7e1 });
      bar(1.115, TOP + 0.012, MZ, 0.13, 0.022, 0.24, 0x2c3644);
      for (let i = 0; i < 6; i++) bar(1.09, TOP + 0.026, MZ - 0.085 + i * 0.034, 0.08, 0.008, 0.012, 0x536074);
      put('cyl', 1.10, 1.183, -1.305, { sx: 0.034, sy: 0.085, sz: 0.034, color: 0xfff6e6 });
      put('cyl', 1.10, 1.188, -1.305, { sx: 0.0352, sy: 0.036, sz: 0.0352, color: 0xff7b6c });
      put('cyl', 1.10, 1.227, -1.305, { sx: 0.029, sy: 0.006, sz: 0.029, color: 0x6b4630 });
      // stack of paper cups between coffee and oden (front edge)
      for (let i = 0; i < 4; i++) put('cyl', 1.075, 1.158 + i * 0.024, -1.08, { sx: 0.036, sy: 0.07, sz: 0.036, color: i === 3 ? 0xfff6e6 : 0xffe9c9 });
      put('cyl', 1.075, 1.186, -1.08, { sx: 0.0372, sy: 0.02, sz: 0.0372, color: 0xff7b6c });
      // top lightbox "HOT COFFEE"
      rbox(G, 0.31, 0.2, 0.3, 0.035, 0x154c58, MX, 1.80, MZ, { matOpts: { color: 0x1b5662 } });
      const cbox = texPlane(G, 0.28, 0.17, 300, 180, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#fff8e4'); g.addColorStop(1, '#ffe6b8'); c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.strokeStyle = '#ff8a4c'; c.lineWidth = 7; roundRect(c, 7, 7, W - 14, H - 14, 16); c.stroke();
        txt(c, 'HOT COFFEE', W / 2, 62, 42, '#154b58', { weight: 900, family: FONT_LATIN });
        c.fillStyle = '#ffd66e'; roundRect(c, 66, 98, 168, 48, 24); c.fill();
        txt(c, '100円 ・ セルフ', W / 2, 123, 27, '#7a4b3c', { weight: 900 });
        c.fillStyle = '#ff7466'; c.beginPath(); c.arc(36, 40, 14, 0, TAU); c.fill(); drop(c, 36, 40, 6, '#fff8ea');
      }, MX, 1.80, MZ + 0.154, { glow: 1.2, name: 'coffee-lightbox' });
      anim.pulse.push({ mat: cbox.material, base: 1.2, amp: 0.03, speed: 1.1, phase: 2.1 });
      texPlane(G, 0.26, 0.16, 280, 170, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#fff8e4'); g.addColorStop(1, '#ffe6b8'); c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.strokeStyle = '#ff8a4c'; c.lineWidth = 7; roundRect(c, 7, 7, W - 14, H - 14, 16); c.stroke();
        txt(c, 'HOT COFFEE', W / 2, 62, 38, '#154b58', { weight: 900, family: FONT_LATIN });
        txt(c, '100円', W / 2, 116, 46, '#e8544c', { weight: 900 });
      }, MX - 0.158, 1.80, MZ, { ry: -Math.PI / 2, glow: 1.2 });
      addGlowSprite(G, 0xffe0a8, 0.95, MX, 1.82, MZ + 0.1, 0.18);
    }

    // ── E. front-end counter dressing: onigiri tray, donation box, charm ──
    {
      // onigiri tray near the camera end
      rbox(G, 0.27, 0.022, 0.21, 0.012, 0xe0ad7a, 1.10, TOP + 0.012, -0.935, { matOpts: { color: 0xe2b182 } });
      put('onigiriBody', 1.085, TOP + 0.024, -0.955, { ry: 0.14, color: 0xfff8ec });
      put('onigiriNori', 1.085, TOP + 0.024, -0.955, { ry: 0.14, color: 0x1d342f });
      put('onigiriTape', 1.085, TOP + 0.024, -0.955, { ry: 0.14, color: 0xff7b6c });
      put('onigiriBody', 1.155, TOP + 0.024, -0.915, { ry: -0.12, color: 0xfff8ec });
      put('onigiriNori', 1.155, TOP + 0.024, -0.915, { ry: -0.12, color: 0x1d342f });
      put('onigiriTape', 1.155, TOP + 0.024, -0.915, { ry: -0.12, color: 0xffd66e });
      texPlane(G, 0.12, 0.065, 140, 76, (c, W, H) => {
        c.fillStyle = '#fff8ea'; roundRect(c, 2, 2, W - 4, H - 4, 12); c.fill(); c.strokeStyle = '#ff7466'; c.lineWidth = 5; roundRect(c, 5, 5, W - 10, H - 10, 9); c.stroke();
        txt(c, 'おにぎり ¥150', W / 2, H / 2 + 1, 23, '#154b58', { weight: 900 });
      }, 1.10, 1.185, -0.835, { rx: -0.3, name: 'tray-tag' });
      // donation box
      rbox(G, 0.115, 0.125, 0.095, 0.014, 0xe2b182, 1.46, TOP + 0.0625, -0.90, { matOpts: { color: 0xe6b98c } });
      bar(1.46, TOP + 0.128, -0.90, 0.07, 0.008, 0.016, 0x4a3a2e);
      texPlane(G, 0.088, 0.094, 120, 128, (c, W, H) => {
        c.fillStyle = '#fff8ea'; roundRect(c, 2, 2, W - 4, H - 4, 10); c.fill();
        c.strokeStyle = '#ff7466'; c.lineWidth = 5; roundRect(c, 6, 6, W - 12, H - 12, 7); c.stroke();
        drop(c, W / 2, 36, 10, '#ff7466');
        txt(c, '雨宿り', W / 2, 68, 22, '#154b58', { weight: 900 });
        txt(c, '募金', W / 2, 94, 22, '#e8544c', { weight: 900 });
      }, 1.46, TOP + 0.065, -0.851, { name: 'donation-label' });
      // little omamori charm leaning by the donation box
      texPlane(G, 0.075, 0.105, 96, 132, (c, W, H) => {
        c.clearRect(0, 0, W, H);
        c.strokeStyle = '#ffd66e'; c.lineWidth = 5; c.beginPath(); c.moveTo(24, 6); c.lineTo(48, 20); c.lineTo(72, 6); c.stroke();
        c.fillStyle = '#ff7b6c'; roundRect(c, 12, 20, W - 24, H - 28, 14); c.fill();
        c.strokeStyle = '#ffd66e'; c.lineWidth = 4; roundRect(c, 19, 27, W - 38, H - 42, 9); c.stroke();
        txt(c, '雨', W / 2, 58, 30, '#fff8ea', { weight: 900 }); txt(c, '守', W / 2, 90, 32, '#fff8ea', { weight: 900 });
        drop(c, W / 2, 112, 5, '#ffd66e');
      }, 1.545, TOP + 0.058, -0.925, { rx: -0.16, ry: -0.4, name: 'omamori' });
      bar(1.55, TOP + 0.012, -0.93, 0.08, 0.022, 0.05, 0x3a4557);
    }

    // ── steam: oden + coffee, soft additive-free point sprites ───────────
    {
      const steamTex = canvasTexture(64, 64, (c, W, H) => {
        const g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
        g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.45, 'rgba(255,255,255,0.42)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
      }, { generateMipmaps: false, minFilter: THREE.LinearFilter });
      const pts = [], seeds = [];
      // oden wisps
      for (let i = 0; i < 18; i++) {
        pts.push(1.10 + ((i * 0.618 + 0.13) % 1) * 0.40, 1.27 + ((i * 0.37) % 1) * 0.07, -2.02 + ((i * 0.53 + 0.21) % 1) * 0.33);
        seeds.push((i * 0.137 + 0.11) % 1);
      }
      // coffee cup wisps
      for (let i = 0; i < 5; i++) { pts.push(1.10 + (((i * 0.4) % 1) - 0.5) * 0.035, 1.235, -1.305 + (((i * 0.7) % 1) - 0.5) * 0.035); seeds.push((i * 0.21 + 0.53) % 1); }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      sg.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
      const steamMat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uMap: { value: steamTex }, uOpacity: { value: 0.62 } },
        vertexShader: `
          uniform float uTime; attribute float aSeed; varying float vA;
          void main() {
            float ph = fract(aSeed * 7.31 + uTime * (0.075 + fract(aSeed * 3.7) * 0.07));
            vec3 p = position;
            p.x += sin(uTime * 0.8 + aSeed * 23.0) * 0.07 * ph;
            p.z += cos(uTime * 0.65 + aSeed * 17.0) * 0.055 * ph;
            p.y += ph * (0.34 + fract(aSeed * 5.3) * 0.24);
            vA = smoothstep(0.0, 0.16, ph) * (1.0 - smoothstep(0.48, 1.0, ph));
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = (24.0 + ph * 48.0) * (11.0 / max(1.0, -mv.z));
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform sampler2D uMap; uniform float uOpacity; varying float vA;
          void main() {
            vec4 t = texture2D(uMap, gl_PointCoord);
            gl_FragColor = vec4(1.0, 0.965, 0.9, t.a * vA * uOpacity);
          }`,
        transparent: true, depthWrite: false, blending: THREE.NormalBlending,
      });
      const steam = new THREE.Points(sg, steamMat);
      steam.name = 'oden-steam'; steam.frustumCulled = false; steam.renderOrder = 9;
      G.add(steam);
      anim.steam = steamMat;
    }
  }
  // ═══════════════════════════════════════════════════════════════════════
  //  FRONT WINDOW ZONE — magazine rack, chest ice-cream freezer, basket stack
  //  (kept low so the view inside stays open)
  // ═══════════════════════════════════════════════════════════════════════
  function buildFrontZone() {
    // ── 1. magazine / comic rack along the window (x -3.88..-1.62, z 0.24..0.58) ──
    {
      const RCX = -2.75, RL = 2.26;
      rbox(G, RL, 0.17, 0.32, 0.03, 0x1c5d69, RCX, 0.335, 0.40, { matOpts: { color: 0x1f6570 } });
      // front strip graphic on the base
      texPlane(G, RL - 0.06, 0.135, 1024, 68, (c, W, H) => {
        c.fillStyle = '#144954'; c.fillRect(0, 0, W, H);
        c.fillStyle = '#ffd66e'; c.fillRect(0, 0, W, 5); c.fillStyle = '#ff7466'; c.fillRect(0, H - 5, W, 5);
        txt(c, 'MAGAZINES & COMICS', 36, 34, 40, '#fff6e2', { weight: 900, align: 'left', family: FONT_LATIN });
        pill(c, 588, 12, 196, 44, '#ffd66e', '雑誌・コミック', '#6b3f2a', 26);
        pill(c, 804, 12, 164, 44, '#ff7466', '新刊 入荷', '#fff8ea', 27);
        c.fillStyle = '#8fe3cf'; c.beginPath(); c.arc(1010 - 730, 34, 8, 0, TAU); c.fill();
        // little open-book icon
        c.fillStyle = '#8fe3cf'; c.beginPath(); c.moveTo(500, 26); c.lineTo(522, 20); c.lineTo(522, 46); c.lineTo(500, 52); c.closePath(); c.fill(); c.beginPath(); c.moveTo(544, 26); c.lineTo(522, 20); c.lineTo(522, 46); c.lineTo(544, 52); c.closePath(); c.fill();
      }, RCX, 0.335, 0.563, { name: 'rack-front-strip' });
      bar(RCX, 0.425, 0.40, RL, 0.018, 0.335, 0xfff1d8);
      // end cheeks
      for (const ex of [-3.875, -1.625]) { tbox(G, 0.045, 0.31, 0.34, 0xf6dfb9, ex, 0.575, 0.40); bar(ex, 0.735, 0.40, 0.055, 0.03, 0.35, 0x1d6873); }
      // risers / backrests
      tbox(G, RL - 0.09, 0.26, 0.03, 0xf3d6ad, RCX, 0.56, 0.435);
      tbox(G, RL - 0.09, 0.345, 0.03, 0xf3d6ad, RCX, 0.60, 0.315);
      bar(RCX, 0.697, 0.315, RL - 0.09, 0.022, 0.04, 0x1d6873);
      bar(RCX, 0.553, 0.49, RL - 0.1, 0.024, 0.115, 0xfff1d8);
      bar(RCX, 0.553, 0.55, RL - 0.1, 0.022, 0.01, 0xff7466);
      bar(RCX, 0.492, 0.265, RL - 0.1, 0.024, 0.085, 0xfff1d8);
      bar(RCX, 0.492, 0.225, RL - 0.1, 0.022, 0.01, 0xff7466);

      // 12 original magazine covers painted into one 1024² atlas (4×3, 256×341 cells)
      const coverTex = canvasTexture(1024, 1024, (c, W, H) => {
        c.fillStyle = '#e8d8bf'; c.fillRect(0, 0, W, H);
        const CW = 256, CH = 341;
        const paint = (i, fn) => { const col = i % 4, row = (i / 4) | 0; c.save(); c.beginPath(); c.rect(col * CW, row * CH, CW, CH); c.clip(); c.translate(col * CW, row * CH); fn(c); c.restore(); };
        const mast = (c, title, bg, ink, o = {}) => {
          c.fillStyle = o.plate ?? '#fff8ea'; roundRect(c, 16, 14, 224, 66, 12); c.fill();
          c.fillStyle = o.pin ?? '#ff7466'; c.fillRect(16, 14, 224, 7);
          txt(c, title, 128, 55, title.length <= 2 ? 46 : title.length === 3 ? 42 : title.length === 4 ? 37 : title.length === 5 ? 32 : 27, o.titleInk ?? '#1d3a44', { weight: 900 });
        };
        const subPill = (c, str, bg, fg) => { roundRect(c, 22, 288, 212, 34, 17); c.fillStyle = bg; c.fill(); txt(c, str, 128, 307, str.length > 11 ? 17 : 19, fg, { weight: 700 }); c.fillStyle = 'rgba(30,30,40,0.55)'; for (let k = 0; k < 16; k++) c.fillRect(206 + (k % 8) * 0, 0, 0, 0); c.fillStyle = '#fff8ea'; c.fillRect(24, 328, 46, 9); txt(c, '¥580', 196, 329, 15, fg, { weight: 700, family: FONT_LATIN }); };
        const burst = (c, x, y, r, fill, label, fg) => { c.save(); c.translate(x, y); c.rotate(-0.16); starburst(c, 0, 0, r, r * 0.76, 11, fill, '#fff8ea'); txt(c, label, 0, 1, r * 0.46, fg, { weight: 900 }); c.restore(); };

        // 0 まちかど — town walk (teal)
        paint(0, (c) => {
          const g = c.createLinearGradient(0, 0, 0, 341); g.addColorStop(0, '#2aa3a0'); g.addColorStop(1, '#155a65'); c.fillStyle = g; c.fillRect(0, 0, 256, 341);
          // storefront
          c.fillStyle = '#fff3d8'; c.fillRect(44, 150, 168, 110); c.fillStyle = '#1d5b66'; c.fillRect(44, 150, 168, 26);
          for (let k = 0; k < 6; k++) { c.fillStyle = k % 2 ? '#ffd66e' : '#ff7466'; roundRect(c, 40 + k * 29, 176, 28, 22, 8); c.fill(); }
          c.fillStyle = '#ffe9c2'; c.fillRect(60, 204, 56, 46); c.fillRect(132, 204, 60, 56); c.fillStyle = '#2aa3a0'; c.fillRect(120, 210, 6, 50);
          // lamp + rain
          c.fillStyle = '#22305d'; c.fillRect(220, 96, 6, 168); c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(223, 94, 18, 0, TAU); c.fill();
          c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 3; c.lineCap = 'round'; for (let k = 0; k < 9; k++) { const rx = 18 + (k * 53) % 210, ry = 96 + (k * 37) % 52; c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - 6, ry + 16); c.stroke(); }
          c.fillStyle = '#ffd66e'; c.beginPath(); c.ellipse(128, 274, 88, 16, 0, 0, TAU); c.fill();
          mast(c, 'まちかど', null, null, { pin: '#ff7466' }); subPill(c, '雨の日の おさんぽ', '#ffd66e', '#155a65'); burst(c, 210, 112, 32, '#ff7466', 'NEW', '#fff8ea');
        });
        // 1 ねこ日和 — cat (butter)
        paint(1, (c) => {
          c.fillStyle = '#ffe08a'; c.fillRect(0, 0, 256, 341);
          c.fillStyle = 'rgba(255,255,255,0.35)'; for (let k = 0; k < 12; k++) { c.beginPath(); c.arc(20 + (k * 61) % 220, 100 + (k * 43) % 170, 8, 0, TAU); c.fill(); }
          // cat face
          c.fillStyle = '#fff8ea'; c.beginPath(); c.moveTo(64, 130); c.lineTo(82, 94); c.lineTo(108, 112); c.quadraticCurveTo(128, 100, 148, 112); c.lineTo(174, 94); c.lineTo(192, 130); c.quadraticCurveTo(206, 196, 128, 216); c.quadraticCurveTo(50, 196, 64, 130); c.fill();
          c.fillStyle = '#ffb45a'; c.beginPath(); c.moveTo(72, 132); c.lineTo(84, 106); c.lineTo(99, 119); c.closePath(); c.fill(); c.beginPath(); c.moveTo(184, 132); c.lineTo(172, 106); c.lineTo(157, 119); c.closePath(); c.fill();
          c.strokeStyle = '#4a3428'; c.lineWidth = 5; c.lineCap = 'round';
          for (const ex of [-1, 1]) { c.beginPath(); c.arc(128 + ex * 30, 158, 12, 0.15, Math.PI - 0.15); c.stroke(); }
          c.fillStyle = '#ff8f8a'; c.beginPath(); c.ellipse(128, 176, 9, 6, 0, 0, TAU); c.fill();
          c.strokeStyle = '#4a3428'; c.lineWidth = 4; c.beginPath(); c.arc(120, 184, 12, 0.2, 1.5); c.stroke(); c.beginPath(); c.arc(136, 184, 12, 1.64, 2.94); c.stroke();
          c.fillStyle = 'rgba(255,140,140,0.55)'; c.beginPath(); c.ellipse(84, 176, 14, 9, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(172, 176, 14, 9, 0, 0, TAU); c.fill();
          c.strokeStyle = '#4a3428'; c.lineWidth = 3; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(128 + s * 46, 174); c.lineTo(128 + s * 78, 166); c.stroke(); c.beginPath(); c.moveTo(128 + s * 46, 180); c.lineTo(128 + s * 76, 186); c.stroke(); }
          mast(c, 'ねこ日和', null, null, { pin: '#ff7466' }); subPill(c, '冬のこたつ特集', '#ff7466', '#fff8ea');
        });
        // 2 雨音 — rain & umbrella (indigo)
        paint(2, (c) => {
          const g = c.createLinearGradient(0, 0, 0, 341); g.addColorStop(0, '#3d4c8c'); g.addColorStop(1, '#1a2350'); c.fillStyle = g; c.fillRect(0, 0, 256, 341);
          c.fillStyle = '#c1adff'; c.beginPath(); c.arc(196, 132, 26, 0, TAU); c.fill(); c.fillStyle = '#2c3770'; c.beginPath(); c.arc(184, 124, 24, 0, TAU); c.fill();
          // umbrella
          c.fillStyle = '#ff9db8'; c.beginPath(); c.moveTo(42, 220); c.quadraticCurveTo(52, 128, 128, 124); c.quadraticCurveTo(204, 128, 214, 220); c.quadraticCurveTo(186, 196, 160, 220); c.quadraticCurveTo(144, 198, 128, 220); c.quadraticCurveTo(112, 198, 96, 220); c.quadraticCurveTo(70, 196, 42, 220); c.fill();
          c.fillStyle = '#ffd66e'; c.fillRect(124, 212, 7, 62); c.strokeStyle = '#ffd66e'; c.lineWidth = 7; c.beginPath(); c.arc(112, 272, 14, 0, Math.PI); c.stroke();
          c.strokeStyle = '#ff9db8'; c.lineWidth = 4; c.beginPath(); c.moveTo(128, 126); c.lineTo(128, 212); c.stroke();
          c.strokeStyle = 'rgba(214,236,255,0.75)'; c.lineWidth = 3; c.lineCap = 'round'; for (let k = 0; k < 14; k++) { const rx = 16 + (k * 47) % 226, ry = 96 + (k * 39) % 74; c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - 5, ry + 14); c.stroke(); }
          c.strokeStyle = 'rgba(214,236,255,0.55)'; c.lineWidth = 2.5; for (const [px, py, pr] of [[70, 296, 22], [170, 300, 16]]) { c.beginPath(); c.ellipse(px, py, pr, pr * 0.3, 0, 0, TAU); c.stroke(); }
          mast(c, '雨音', null, null, { pin: '#c1adff' }); subPill(c, '夜の詩と ものがたり', '#c1adff', '#22305d'); burst(c, 208, 104, 28, '#ffd66e', '小説', '#7a3226');
        });
        // 3 ごはん手帖 — rice bowl (cream, coral)
        paint(3, (c) => {
          c.fillStyle = '#fff3dc'; c.fillRect(0, 0, 256, 341);
          c.fillStyle = '#ff7466'; c.beginPath(); c.arc(128, 302, 120, Math.PI, TAU); c.globalAlpha = 0.18; c.fill(); c.globalAlpha = 1;
          // steam
          c.strokeStyle = '#ffb45a'; c.lineWidth = 7; c.lineCap = 'round'; for (const sx of [96, 128, 160]) { c.beginPath(); c.moveTo(sx, 148); c.quadraticCurveTo(sx - 14, 126, sx + 4, 104); c.stroke(); }
          // bowl
          c.fillStyle = '#1d5b66'; c.beginPath(); c.moveTo(52, 190); c.lineTo(204, 190); c.quadraticCurveTo(196, 264, 128, 268); c.quadraticCurveTo(60, 264, 52, 190); c.fill();
          c.fillStyle = '#ffd66e'; c.fillRect(58, 212, 140, 9);
          c.fillStyle = '#fff8ea'; c.beginPath(); c.ellipse(128, 190, 76, 22, 0, 0, TAU); c.fill();
          c.fillStyle = '#fffdf6'; c.beginPath(); c.ellipse(128, 178, 62, 30, 0, 0, TAU); c.fill();
          c.fillStyle = '#e8544c'; c.beginPath(); c.arc(128, 172, 13, 0, TAU); c.fill();
          c.strokeStyle = '#7a4b3c'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.moveTo(176, 118); c.lineTo(234, 168); c.stroke(); c.beginPath(); c.moveTo(190, 112); c.lineTo(244, 154); c.stroke();
          c.fillStyle = '#ffd66e'; c.beginPath(); c.ellipse(70, 168, 22, 12, -0.4, 0, TAU); c.fill();
          mast(c, 'ごはん手帖', null, null, { pin: '#ff7466' }); subPill(c, 'あったか おでん保存版', '#ff7466', '#fff8ea');
        });
        // 4 ドライブ日和 — kei van (mint→sky)
        paint(4, (c) => {
          const g = c.createLinearGradient(0, 0, 0, 341); g.addColorStop(0, '#9fe8d6'); g.addColorStop(1, '#86c8ff'); c.fillStyle = g; c.fillRect(0, 0, 256, 341);
          c.fillStyle = '#ffe08a'; c.beginPath(); c.arc(206, 118, 30, 0, TAU); c.fill();
          c.fillStyle = '#56bd8e'; c.beginPath(); c.ellipse(60, 240, 110, 54, 0, 0, TAU); c.fill(); c.fillStyle = '#3f9370'; c.beginPath(); c.ellipse(190, 246, 110, 50, 0, 0, TAU); c.fill();
          c.fillStyle = '#556078'; c.fillRect(0, 262, 256, 34);
          c.fillStyle = '#fff8ea'; for (let k = 0; k < 5; k++) c.fillRect(14 + k * 52, 278, 30, 5);
          c.fillStyle = '#ff7466'; roundRect(c, 52, 196, 142, 62, 22); c.fill();
          c.fillStyle = '#fff8ea'; roundRect(c, 60, 202, 126, 26, 12); c.fill(); c.fillStyle = '#86c8ff'; roundRect(c, 136, 204, 46, 22, 8); c.fill();
          c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(68, 248, 8, 0, TAU); c.fill(); c.beginPath(); c.arc(184, 248, 8, 0, TAU); c.fill();
          c.fillStyle = '#22305d'; c.beginPath(); c.arc(90, 258, 17, 0, TAU); c.fill(); c.beginPath(); c.arc(160, 258, 17, 0, TAU); c.fill();
          c.fillStyle = '#dfe7ee'; c.beginPath(); c.arc(90, 258, 8, 0, TAU); c.fill(); c.beginPath(); c.arc(160, 258, 8, 0, TAU); c.fill();
          // little suitcase on roof
          c.fillStyle = '#ffd66e'; roundRect(c, 86, 172, 64, 28, 8); c.fill(); c.strokeStyle = '#7a4b3c'; c.lineWidth = 6; roundRect(c, 104, 162, 28, 16, 6); c.stroke();
          mast(c, 'ドライブ日和', null, null, { pin: '#ff7466' }); subPill(c, '海へ いこう', '#22305d', '#fff8ea');
        });
        // 5 あまやどり散歩 — rain boots & leaf (lime)
        paint(5, (c) => {
          c.fillStyle = '#b7e06a'; c.fillRect(0, 0, 256, 341);
          c.fillStyle = 'rgba(255,255,255,0.3)'; c.beginPath(); c.arc(128, 186, 102, 0, TAU); c.fill();
          // boots
          const boot = (x, y, col) => { c.fillStyle = col; roundRect(c, x, y, 46, 86, 14); c.fill(); roundRect(c, x, y + 54, 76, 38, 16); c.fill(); c.fillStyle = 'rgba(255,255,255,0.35)'; roundRect(c, x + 7, y + 10, 10, 34, 5); c.fill(); c.fillStyle = '#fff8ea'; roundRect(c, x, y + 22, 46, 9, 4); c.fill(); };
          boot(72, 148, '#ff7466'); boot(134, 160, '#ffd66e');
          c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 4; for (const [px, py, pr] of [[172, 262, 28], [84, 270, 18]]) { c.beginPath(); c.ellipse(px, py, pr, pr * 0.3, 0, 0, TAU); c.stroke(); }
          // leaf sprig
          c.fillStyle = '#3f9370'; c.beginPath(); c.ellipse(206, 128, 26, 13, -0.6, 0, TAU); c.fill(); c.beginPath(); c.ellipse(186, 108, 22, 11, -1.1, 0, TAU); c.fill();
          mast(c, 'あまやどり散歩', null, null, { pin: '#2aa3a0' }); subPill(c, '雨宿り町さんぽ地図', '#155a65', '#fff8ea'); burst(c, 42, 106, 30, '#fff8ea', '町', '#e8544c');
        });
        // 6 星空パレット — night sky (navy)
        paint(6, (c) => {
          const g = c.createLinearGradient(0, 0, 0, 341); g.addColorStop(0, '#22305d'); g.addColorStop(1, '#3d4c8c'); c.fillStyle = g; c.fillRect(0, 0, 256, 341);
          c.fillStyle = '#ffe08a'; c.beginPath(); c.arc(156, 146, 52, 0, TAU); c.fill(); c.fillStyle = '#3d4c8c'; c.beginPath(); c.arc(138, 134, 46, 0, TAU); c.fill();
          c.fillStyle = '#ffd66e'; for (const [sx, sy, sr] of [[64, 118, 7], [90, 168, 5], [206, 190, 6], [58, 206, 4], [196, 112, 4], [108, 220, 4]]) sparkle(c, sx, sy, sr * 2.2, '#ffe08a');
          c.fillStyle = '#1a2550'; c.beginPath(); c.moveTo(0, 262); c.quadraticCurveTo(70, 214, 140, 262); c.lineTo(140, 300); c.lineTo(0, 300); c.fill(); c.beginPath(); c.moveTo(120, 274); c.quadraticCurveTo(190, 226, 256, 262); c.lineTo(256, 300); c.lineTo(120, 300); c.fill();
          c.fillStyle = '#ff9db8'; c.beginPath(); c.arc(70, 252, 7, 0, TAU); c.fill(); c.fillStyle = '#8fe3cf'; c.beginPath(); c.arc(198, 250, 7, 0, TAU); c.fill();
          mast(c, '星空パレット', null, null, { pin: '#ffd66e' }); subPill(c, '冬の夜空ガイド', '#ffd66e', '#22305d');
        });
        // 7 ちいさな台所 — cooking pot (coral)
        paint(7, (c) => {
          const g = c.createLinearGradient(0, 0, 0, 341); g.addColorStop(0, '#ff9a88'); g.addColorStop(1, '#ff6f62'); c.fillStyle = g; c.fillRect(0, 0, 256, 341);
          c.strokeStyle = '#fff8ea'; c.lineWidth = 8; c.lineCap = 'round'; for (const sx of [104, 128, 152]) { c.beginPath(); c.moveTo(sx, 140); c.quadraticCurveTo(sx - 14, 118, sx + 4, 96); c.stroke(); }
          c.fillStyle = '#fff3d8'; roundRect(c, 64, 176, 128, 72, 16); c.fill();
          c.fillStyle = '#ffd66e'; roundRect(c, 58, 166, 140, 24, 12); c.fill();
          c.fillStyle = '#fff3d8'; c.beginPath(); c.arc(128, 162, 13, 0, TAU); c.fill();
          c.strokeStyle = '#22305d'; c.lineWidth = 11; c.lineCap = 'round'; c.beginPath(); c.moveTo(44, 206); c.lineTo(72, 206); c.stroke(); c.beginPath(); c.moveTo(184, 206); c.lineTo(212, 206); c.stroke();
          c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(100, 212, 12, 0, TAU); c.fill(); c.fillStyle = '#7cc56a'; c.beginPath(); c.arc(132, 218, 9, 0, TAU); c.fill(); c.fillStyle = '#e8544c'; c.beginPath(); c.arc(158, 210, 8, 0, TAU); c.fill();
          c.fillStyle = '#fff3d8'; c.beginPath(); c.ellipse(128, 264, 96, 13, 0, 0, TAU); c.fill();
          mast(c, 'ちいさな台所', null, null, { pin: '#ffd66e' }); subPill(c, '毎日の おかず', '#fff3d8', '#a83a30');
        });
        // 8 漫画タイム — comic burst (yellow/red)
        paint(8, (c) => {
          c.fillStyle = '#ffd66e'; c.fillRect(0, 0, 256, 341);
          // speed lines
          c.fillStyle = 'rgba(232,84,76,0.28)'; for (let k = 0; k < 24; k++) { const a = k / 24 * TAU; c.beginPath(); c.moveTo(128, 190); c.lineTo(128 + Math.cos(a - 0.07) * 240, 190 + Math.sin(a - 0.07) * 240); c.lineTo(128 + Math.cos(a + 0.07) * 240, 190 + Math.sin(a + 0.07) * 240); c.closePath(); c.fill(); }
          c.save(); c.translate(128, 186); c.rotate(-0.1); starburst(c, 0, 0, 92, 68, 14, '#e8544c', '#fff8ea'); txt(c, '新連載', 0, -8, 38, '#fff8ea', { weight: 900 }); txt(c, '一気読み!', 0, 32, 24, '#ffd66e', { weight: 900 }); c.restore();
          // little manga panel
          c.save(); c.translate(30, 236); c.rotate(0.08); c.fillStyle = '#fff8ea'; c.fillRect(0, 0, 90, 50); c.strokeStyle = '#22305d'; c.lineWidth = 5; c.strokeRect(0, 0, 90, 50); c.fillStyle = '#22305d'; c.beginPath(); c.arc(30, 24, 10, 0, TAU); c.fill(); c.beginPath(); c.arc(60, 24, 10, 0, TAU); c.fill(); txt(c, '!!', 46, 44, 16, '#e8544c', { weight: 900 }); c.restore();
          mast(c, '漫画タイム', null, null, { pin: '#e8544c' }); subPill(c, '新連載 スタート!', '#22305d', '#ffd66e');
        });
        // 9 ゲーム日和 — gamepad (violet)
        paint(9, (c) => {
          const g = c.createLinearGradient(0, 0, 0, 341); g.addColorStop(0, '#8a78e8'); g.addColorStop(1, '#5b4cc4'); c.fillStyle = g; c.fillRect(0, 0, 256, 341);
          c.fillStyle = 'rgba(255,255,255,0.16)'; for (let k = 0; k < 8; k++) { roundRect(c, 20 + (k * 53) % 200, 96 + (k * 47) % 150, 22, 22, 6); c.fill(); }
          c.fillStyle = '#fff8ea'; roundRect(c, 50, 160, 156, 74, 34); c.fill();
          c.fillStyle = '#22305d'; roundRect(c, 72, 186, 38, 12, 5); c.fill(); roundRect(c, 85, 173, 12, 38, 5); c.fill();
          c.fillStyle = '#ff7466'; c.beginPath(); c.arc(170, 182, 10, 0, TAU); c.fill(); c.fillStyle = '#8fe3cf'; c.beginPath(); c.arc(190, 198, 10, 0, TAU); c.fill(); c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(170, 198, 6, 0, TAU); c.fill(); c.fillStyle = '#86c8ff'; c.beginPath(); c.arc(190, 182, 6, 0, TAU); c.fill();
          c.fillStyle = 'rgba(255,255,255,0.25)'; c.beginPath(); c.arc(88, 172, 8, 0, TAU); c.fill();
          sparkle(c, 60, 116, 15, '#ffe08a'); sparkle(c, 202, 128, 11, '#ff9db8');
          mast(c, 'ゲーム日和', null, null, { pin: '#8fe3cf' }); subPill(c, '冬の新作まとめ', '#22305d', '#8fe3cf');
        });
        // 10 ファッション — scarf & hanger (pink)
        paint(10, (c) => {
          c.fillStyle = '#ffc2d2'; c.fillRect(0, 0, 256, 341);
          c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.arc(128, 190, 100, 0, TAU); c.fill();
          // hanger
          c.strokeStyle = '#7a3a4a'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.moveTo(128, 112); c.lineTo(128, 132); c.lineTo(58, 172); c.lineTo(128, 190); c.lineTo(198, 172); c.closePath(); c.stroke();
          // sweater
          c.fillStyle = '#fff8ea'; roundRect(c, 74, 156, 108, 92, 22); c.fill(); roundRect(c, 48, 166, 36, 64, 16); c.fill(); roundRect(c, 172, 166, 36, 64, 16); c.fill();
          c.fillStyle = '#ff7466'; for (let k = 0; k < 5; k++) c.fillRect(84 + k * 20, 164, 11, 76);
          c.fillStyle = '#ffd66e'; roundRect(c, 108, 200, 40, 28, 8); c.fill();
          // scarf
          c.fillStyle = '#2aa3a0'; roundRect(c, 138, 236, 82, 26, 13); c.fill(); roundRect(c, 178, 252, 26, 44, 10); c.fill(); c.fillStyle = '#ffd66e'; c.fillRect(148, 256, 14, 52);
          mast(c, 'ファッション', null, null, { pin: '#ff7466' }); subPill(c, 'あったか コーデ', '#7a3a4a', '#fff8ea');
        });
        // 11 カメラと旅 — camera (sky)
        paint(11, (c) => {
          const g = c.createLinearGradient(0, 0, 0, 341); g.addColorStop(0, '#bfe8ff'); g.addColorStop(1, '#86c8ff'); c.fillStyle = g; c.fillRect(0, 0, 256, 341);
          c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 4; c.lineCap = 'round'; for (let k = 0; k < 10; k++) { const rx = 20 + (k * 47) % 216, ry = 92 + (k * 41) % 60; c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - 5, ry + 14); c.stroke(); }
          c.fillStyle = '#22305d'; roundRect(c, 48, 148, 160, 104, 20); c.fill();
          c.fillStyle = '#fff8ea'; roundRect(c, 48, 148, 160, 30, 16); c.fill(); c.fillStyle = '#22305d'; roundRect(c, 86, 134, 44, 24, 10); c.fill();
          c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(128, 204, 40, 0, TAU); c.fill(); c.fillStyle = '#3d4c8c'; c.beginPath(); c.arc(128, 204, 28, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,0.65)'; c.beginPath(); c.arc(118, 194, 8, 0, TAU); c.fill();
          c.fillStyle = '#ff7466'; c.beginPath(); c.arc(184, 166, 8, 0, TAU); c.fill();
          c.fillStyle = '#fff8ea'; c.beginPath(); c.ellipse(128, 282, 88, 12, 0, 0, TAU); c.fill();
          mast(c, 'カメラと旅', null, null, { pin: '#ff7466' }); subPill(c, '雨の日の 写真術', '#22305d', '#fff8ea');
        });
        // gutters
        c.strokeStyle = 'rgba(50,40,30,0.35)'; c.lineWidth = 5;
        for (let k = 1; k < 4; k++) { c.beginPath(); c.moveTo(k * CW, 0); c.lineTo(k * CW, H); c.stroke(); }
        for (let k = 1; k < 3; k++) { c.beginPath(); c.moveTo(0, k * CH); c.lineTo(W, k * CH); c.stroke(); }
      }, { anisotropy: 8 });

      // merged cover quads (one draw call)
      const cq = [];
      const coverAt = (cell, x, yBottom, zBottom, tilt, face) => {
        const w = 0.2, h = 0.25, ct = Math.cos(tilt), st = Math.sin(tilt);
        if (face === 1) {
          const yc = yBottom + (h / 2) * ct, zc = zBottom + (h / 2) * st;
          cq.push({ w, h, x, y: yc, z: zc, rx: -tilt, ry: 0, rz: ((x * 91 + cell * 13) % 5 - 2) * 0.008, uv: [0, 0, 1, 1], cell });
        } else {
          const yc = yBottom + (h / 2) * ct, zc = zBottom + (h / 2) * st;
          cq.push({ w, h, x, y: yc, z: zc, rx: -tilt, ry: Math.PI, rz: ((x * 71 + cell * 7) % 5 - 2) * 0.008, uv: [0, 0, 1, 1], cell });
        }
      };
      const rowA = [1, 3, 5, 6, 0, 8, 2, 9, 4, 7], rowB = [4, 6, 1, 9, 10, 0, 7, 3, 11, 5], rowC = [8, 2, 5, 11, 1, 6, 4, 0, 9, 7];
      for (let i = 0; i < 10; i++) coverAt(rowA[i], -3.7175 + i * 0.215, 0.432, 0.545, 0.2, 1);
      for (let i = 0; i < 10; i++) coverAt(rowB[i], -3.7175 + i * 0.215, 0.566, 0.485, 0.2, 1);
      // in-store side row (faces -z)
      for (let i = 0; i < 10; i++) {
        const cell = rowC[i];
        // custom placement: bottom at z=0.247, tilting top toward +z (rack interior)
        cq.push({ w: 0.2, h: 0.25, x: -3.7175 + i * 0.215, y: 0.5 + 0.125 * Math.cos(0.18), z: 0.247 + 0.125 * Math.sin(0.18), rx: -0.18, ry: Math.PI, rz: ((i * 13) % 5 - 2) * 0.01, uv: [0, 0, 1, 1], cell, back: true });
      }
      const mpos = [], muv = [], midx = [];
      for (let qi = 0; qi < cq.length; qi++) {
        const q = cq[qi];
        _e.set(q.rx || 0, q.ry || 0, q.rz || 0, 'YXZ'); _q.setFromEuler(_e);
        const hw = q.w / 2, hh = q.h / 2;
        const corners = [[-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]];
        const col = q.cell % 4, row = (q.cell / 4) | 0;
        const u0 = (col * 256 + 2) / 1024, u1 = (col * 256 + 254) / 1024;
        const v1 = 1 - (row * 341 + 2) / 1024, v0 = 1 - (row * 341 + 339) / 1024;
        const cuv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
        for (let k = 0; k < 4; k++) {
          _v.set(corners[k][0], corners[k][1], corners[k][2]).applyQuaternion(_q);
          mpos.push(_v.x + q.x, _v.y + q.y, _v.z + q.z); muv.push(cuv[k][0], cuv[k][1]);
        }
        const b = qi * 4; midx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      const mgeo = new THREE.BufferGeometry();
      mgeo.setAttribute('position', new THREE.Float32BufferAttribute(mpos, 3));
      mgeo.setAttribute('uv', new THREE.Float32BufferAttribute(muv, 2));
      mgeo.setIndex(midx);
      const mmesh = new THREE.Mesh(mgeo, new THREE.MeshBasicMaterial({ map: coverTex, toneMapped: false, side: THREE.DoubleSide }));
      mmesh.name = 'magazines'; mmesh.frustumCulled = false; G.add(mmesh);
    }

    // ── 2. chest ice-cream freezer (x -1.22..-0.28, z -0.55..0.27) ──────
    {
      const FX = -0.75, FZ = -0.14;
      // lower body + teal band + coral pinstripe (wraps around)
      rbox(G, 0.94, 0.27, 0.82, 0.07, 0xfbeed4, FX, 0.385, FZ, { matOpts: { color: 0xfdf0d8 } });
      for (const [w, h, d, x, z] of [[0.92, 0.075, 0.014, FX, 0.273], [0.014, 0.075, 0.80, FX + 0.472, FZ], [0.014, 0.075, 0.80, FX - 0.472, FZ], [0.92, 0.075, 0.014, FX, -0.553]]) bar(x, 0.335, z, w, h, d, 0x2aa3a0);
      for (const [w, h, d, x, z] of [[0.92, 0.022, 0.012, FX, 0.274], [0.012, 0.022, 0.80, FX + 0.473, FZ], [0.012, 0.022, 0.80, FX - 0.473, FZ], [0.92, 0.022, 0.012, FX, -0.554]]) bar(x, 0.302, z, w, h, d, 0xff7466);
      // rim walls around the open well
      tbox(G, 0.94, 0.25, 0.055, 0xfdf0d8, FX, 0.625, 0.2425);
      tbox(G, 0.94, 0.25, 0.055, 0xfdf0d8, FX, 0.625, -0.5225);
      tbox(G, 0.055, 0.25, 0.71, 0xfdf0d8, -1.1925, 0.625, FZ);
      tbox(G, 0.055, 0.25, 0.71, 0xfdf0d8, -0.3075, 0.625, FZ);
      // glowing mint rim strip + top trim
      glowBar(FX, 0.756, 0.219, 0.86, 0.014, 0.012, 0xb8f6ee);
      glowBar(FX, 0.756, -0.499, 0.86, 0.014, 0.012, 0xb8f6ee);
      glowBar(-0.283, 0.756, FZ, 0.012, 0.014, 0.7, 0xb8f6ee);
      glowBar(-1.217, 0.756, FZ, 0.012, 0.014, 0.7, 0xb8f6ee);
      bar(FX, 0.764, 0.262, 0.94, 0.022, 0.035, 0x2aa3a0);
      bar(FX, 0.764, -0.54, 0.94, 0.022, 0.035, 0x2aa3a0);
      bar(-0.278, 0.764, FZ, 0.035, 0.022, 0.83, 0x2aa3a0);
      bar(-1.222, 0.764, FZ, 0.035, 0.022, 0.83, 0x2aa3a0);
      // cold well floor
      texPlane(G, 0.86, 0.72, 256, 216, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#e8fbff'); g.addColorStop(1, '#b7e6ee'); c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.fillStyle = 'rgba(255,255,255,0.55)'; for (let k = 0; k < 26; k++) { c.beginPath(); c.arc(12 + (k * 53) % (W - 20), 12 + (k * 37) % (H - 20), 1.5 + (k % 3), 0, TAU); c.fill(); }
      }, FX, 0.508, FZ, { rx: -Math.PI / 2, glow: 1.02, name: 'freezer-well' });
      // pastel ice-cream boxes lying flat, labels up (6 cols × 6 rows)
      const ICE = [
        { body: 0x9fe8d6, label: 0xfff8ea, band: 0x2aa3a0 }, { body: 0xffc2d2, label: 0xfff8ea, band: 0xf26788 },
        { body: 0xffe08a, label: 0x7a4b3c, band: 0xff7466 }, { body: 0x9fd6ff, label: 0xfff8ea, band: 0x5d9cf0 },
        { body: 0xff9a88, label: 0xfff8ea, band: 0xffd66e }, { body: 0xfff1d6, label: 0xff9248, band: 0x2aa3a0 },
        { body: 0xc9b8ff, label: 0xfff8ea, band: 0x8a78e8 }, { body: 0x9a6a52, label: 0xffe9c9, band: 0xffd66e },
      ];
      for (let r = 0; r < 6; r++) {
        for (let q = 0; q < 6; q++) {
          const s = ICE[(q * 3 + r * 5 + 1) % ICE.length];
          const x = -1.108 + q * 0.143, zf = 0.208 - r * 0.122;
          const rx = -Math.PI / 2, sc = [0.98, 0.74, 1.0];
          put('boxBody', x, 0.602, zf, { rx, sx: sc[0], sy: sc[1], sz: sc[2], color: s.body });
          put('boxLabel', x, 0.602, zf, { rx, sx: sc[0], sy: sc[1], sz: sc[2], color: s.label });
          put('boxBand', x, 0.602, zf, { rx, sx: sc[0], sy: sc[1], sz: sc[2], color: s.band });
        }
      }
      // sliding glass top (transparent, sheen, renderOrder above boxes)
      const fgMat = texMat(512, 420, (c, W, H) => {
        c.clearRect(0, 0, W, H);
        const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, 'rgba(230,252,255,0.30)'); g.addColorStop(0.5, 'rgba(200,242,250,0.10)'); g.addColorStop(1, 'rgba(230,252,255,0.22)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.fillStyle = 'rgba(255,255,255,0.36)'; c.beginPath(); c.moveTo(W * 0.1, 0); c.lineTo(W * 0.22, 0); c.lineTo(W * 0.02, H); c.lineTo(-W * 0.1, H); c.closePath(); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.24)'; c.beginPath(); c.moveTo(W * 0.62, 0); c.lineTo(W * 0.68, 0); c.lineTo(W * 0.48, H); c.lineTo(W * 0.42, H); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 5; c.beginPath(); c.moveTo(W * 0.5, 0); c.lineTo(W * 0.5, H); c.stroke();
      }, { transparent: true, depthWrite: false, side: THREE.DoubleSide });
      quad(G, 0.85, 0.70, fgMat, FX, 0.795, FZ, { rx: -Math.PI / 2, renderOrder: 5, name: 'freezer-glass' });
      // sliding handles
      bar(-1.05, 0.802, 0.18, 0.16, 0.018, 0.028, 0x1d6873);
      bar(-0.45, 0.802, 0.18, 0.16, 0.018, 0.028, 0x1d6873);
      bar(-0.98, 0.812, -0.14, 0.03, 0.014, 0.5, 0x2aa3a0);
      // labels: front (+z) and +x side
      texPlane(G, 0.60, 0.225, 560, 210, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#fff8e8'); g.addColorStop(1, '#e8fbf6'); c.fillStyle = g; roundRect(c, 0, 0, W, H, 34); c.fill();
        c.strokeStyle = '#2aa3a0'; c.lineWidth = 7; roundRect(c, 7, 7, W - 14, H - 14, 28); c.stroke();
        // title + popsicles
        txt(c, 'アイス', 36, 92, 86, '#155a65', { weight: 900, align: 'left' });
        txt(c, 'ICE CREAM', 40, 158, 30, '#e8544c', { weight: 900, align: 'left', family: FONT_LATIN });
        // popsicle duo
        c.save(); c.translate(350, 96); c.rotate(-0.18);
        c.fillStyle = '#ffd66e'; roundRect(c, -24, -62, 48, 100, 22); c.fill(); c.fillStyle = '#e8544c'; roundRect(c, -24, -10, 48, 22, 6); c.fill();
        c.fillStyle = '#e2b182'; roundRect(c, -7, 34, 14, 44, 7); c.fill(); c.restore();
        c.save(); c.translate(418, 100); c.rotate(0.14);
        c.fillStyle = '#ff9db8'; roundRect(c, -24, -58, 48, 96, 22); c.fill(); c.fillStyle = '#fff8ea'; roundRect(c, -24, -32, 48, 22, 6); c.fill();
        c.fillStyle = '#e2b182'; roundRect(c, -7, 34, 14, 44, 7); c.fill(); c.restore();
        c.fillStyle = '#ffd66e'; c.beginPath(); c.arc(492, 56, 40, 0, TAU); c.fill(); c.strokeStyle = '#e8544c'; c.lineWidth = 5; c.beginPath(); c.arc(492, 56, 40, 0, TAU); c.stroke();
        txt(c, '¥160', 492, 50, 29, '#b03a32', { weight: 900, family: FONT_LATIN }); txt(c, '〜', 492, 78, 24, '#b03a32', { weight: 900 });
      }, FX, 0.632, 0.272, { name: 'freezer-label-front' });
      texPlane(G, 0.56, 0.225, 520, 210, (c, W, H) => {
        const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#fff8e8'); g.addColorStop(1, '#e8fbf6'); c.fillStyle = g; roundRect(c, 0, 0, W, H, 34); c.fill();
        c.strokeStyle = '#2aa3a0'; c.lineWidth = 7; roundRect(c, 7, 7, W - 14, H - 14, 28); c.stroke();
        txt(c, 'アイス', 30, 96, 82, '#155a65', { weight: 900, align: 'left' });
        txt(c, 'つめたい', 288, 64, 34, '#e8544c', { weight: 900 });
        txt(c, 'あったかい', 288, 106, 34, '#e8544c', { weight: 900 });
        txt(c, 'おやつに。', 288, 148, 34, '#7a4b3c', { weight: 700 });
        c.fillStyle = '#8fe3cf'; c.beginPath(); c.arc(W - 54, 46, 26, 0, TAU); c.fill(); snowflake(c, W - 54, 46, 16, '#155a65', 4);
        sparkle(c, 46, 158, 11, '#ffd66e'); sparkle(c, 236, 40, 9, '#ff9db8');
      }, -0.277, 0.632, FZ, { ry: Math.PI / 2, name: 'freezer-label-side' });
      addGlowSprite(G, 0xa9f4ee, 1.15, FX, 0.82, FZ, 0.09);
    }

    // ── 3. shopping basket stack by the entrance (−0.07..0.29, z 0.30..0.56) ──
    {
      const BX = 0.11, BZ = 0.43;
      const cols = [0xff7b6c, 0x2aa3a0, 0xff7b6c, 0x2aa3a0];
      const handleCols = [0xffd66e, 0xfff1d8, 0xffd66e, 0xfff1d8];
      const handleMat = new THREE.MeshBasicMaterial({ color: 0xffd66e, toneMapped: false });
      const handleMatCream = new THREE.MeshBasicMaterial({ color: 0xfff1d8, toneMapped: false });
      for (let i = 0; i < 4; i++) {
        const y = 0.318 + i * 0.034, yaw = (i - 1.5) * 0.035;
        rbox(G, 0.37, 0.13, 0.255, 0.035, cols[i], BX, y, BZ, { ry: yaw, matOpts: { color: cols[i] } });
        // opening inset (only top basket clearly)
        if (i >= 2) {
          const inset = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.2), new THREE.MeshBasicMaterial({ color: i === 3 ? 0x144a54 : 0x7a2f29, toneMapped: false }));
          inset.rotation.x = -Math.PI / 2; inset.rotation.z = -yaw; inset.position.set(BX, y + 0.068, BZ); G.add(inset);
        }
        // two upright handles
        for (const s of [-1, 1]) {
          const tor = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.013, 6, 14, Math.PI), i % 2 === 0 ? handleMatCream : handleMat);
          tor.position.set(BX + s * 0.185 * Math.cos(yaw), y + 0.062, BZ + s * 0.185 * Math.sin(yaw)); tor.rotation.y = Math.PI / 2 + yaw * 0; tor.rotation.z = s * 0.16;
          G.add(tor);
        }
      }
      // "かご" mini sign in front
      texPlane(G, 0.24, 0.105, 240, 105, (c, W, H) => {
        c.fillStyle = '#ff7466'; roundRect(c, 2, 2, W - 4, H - 4, 18); c.fill();
        c.strokeStyle = '#fff8ea'; c.lineWidth = 5; roundRect(c, 8, 8, W - 16, H - 16, 12); c.stroke();
        txt(c, 'かご', 52, 53, 42, '#fff8ea', { weight: 900 });
        txt(c, 'ご自由に', 156, 40, 25, '#fff8ea', { weight: 700 });
        txt(c, 'どうぞ', 156, 70, 25, '#ffd66e', { weight: 900 });
      }, 0.11, 0.412, 0.564, { name: 'basket-sign' });
    }
  }
  // ═══════════════════════════════════════════════════════════════════════
  //  CEILING RIG, LIGHT BARS, HANGING PROMO LIGHTBOXES, WALL POSTERS
  //  Rig y≈3.05; light bars y≈2.995; signs y 2.52–2.88 (above fascia cutline so
  //  they read over the open top from the default camera), rods up to the rig.
  // ═══════════════════════════════════════════════════════════════════════
  function buildCeilingAndSigns() {
    const RIG = 3.05, DARK = 0x1e3d47;
    // slim deep-teal lighting rig: 2 longitudinal rails + short cross arms — they recede, the glow leads
    for (const rx of [-2.55, 0.34]) bar(rx, RIG, -2.1, 0.017, 0.017, 3.3, DARK);
    for (const rz of [-3.55, -1.94, -0.45]) bar(-1.55, RIG, rz, 4.9, 0.019, 0.02, DARK);
    bar(0.58, RIG, -2.95, 0.8, 0.019, 0.021, DARK); // short arm for the レジ sign
    for (const [jx, jz] of [[-2.55, -3.55], [-2.55, -1.94], [-2.55, -0.45], [0.34, -3.55], [0.34, -1.94], [0.34, -0.45], [0.34, -2.95]]) bar(jx, RIG - 0.008, jz, 0.034, 0.02, 0.034, 0xb89a5c);

    // 3 slim linear light bars (warm-white HDR tubes on slim dark housings)
    const BARS = [
      { x: -1.66, z: -3.45, len: 2.86 },
      { x: -1.62, z: -1.84, len: 2.86 },
      { x: -1.68, z: -0.35, len: 2.8 },
    ];
    for (const b of BARS) {
      glowBar(b.x, 2.968, b.z, b.len, 0.075, 0.055, 0xfff4dc);
      bar(b.x, 3.008, b.z, b.len + 0.08, 0.02, 0.07, DARK);
      bar(b.x - b.len / 2 - 0.04, 3.008, b.z, 0.034, 0.034, 0.078, 0x24505c);
      bar(b.x + b.len / 2 + 0.04, 3.008, b.z, 0.034, 0.034, 0.078, 0x24505c);
      for (const rx of [b.x - b.len * 0.3, b.x + b.len * 0.3]) {
        bar(rx, 3.028, b.z - 0.055, 0.012, 0.034, 0.12, DARK);
        bar(rx, 2.988, b.z, 0.014, 0.046, 0.05, DARK);
      }
      addGlowSprite(G, 0xffe2b0, 2.9, b.x, 2.88, b.z + 0.03, 0.15);
    }

    // hanging double-sided promo lightbox helper
    function hangSign({ x, y, z, w, h, back = 0x123f4b, draw, cw = 768, ch = 256, glow = 1.12, rods = [-0.32, 0.32], rodZ = z, rodTop = RIG - 0.02 }) {
      bar(x, y, z, w + 0.04, h + 0.04, 0.052, back);
      bar(x - w / 2 - 0.024, y, z, 0.022, h + 0.06, 0.064, 0xffd66e);
      bar(x + w / 2 + 0.024, y, z, 0.022, h + 0.06, 0.064, 0xffd66e);
      const fm = texPlane(G, w, h, cw, ch, draw, x, y, z + 0.032, { glow, name: 'hanging-promo' });
      texPlane(G, w, h, cw, ch, draw, x, y, z - 0.032, { ry: Math.PI, glow, name: 'hanging-promo-back' });
      anim.pulse.push({ mat: fm.material, base: glow, amp: 0.035, speed: 0.9 + (Math.abs(x) % 0.5), phase: x * 1.7 });
      const topY = y + h / 2 + 0.02, rodBot = topY + 0.005;
      for (const dx of rods) {
        bar(x + dx, (rodBot + rodTop) / 2, rodZ, 0.011, rodTop - rodBot, 0.011, DARK);
        bar(x + dx, rodBot + 0.012, rodZ, 0.03, 0.024, 0.03, 0xb89a5c);
      }
      // little crossbar on top of the box
      bar(x, topY, z, Math.min(w * 0.86, Math.abs(rods[1] - rods[0]) + 0.08), 0.016, 0.028, DARK);
      return fm;
    }

    // ── H1: おでん はじめました (centre aisle, z=-1.95) ──────────────────
    hangSign({
      x: -1.88, y: 2.62, z: -1.95, w: 1.04, h: 0.35, back: 0x8f3a2c, cw: 768, ch: 256, glow: 1.17,
      rods: [-0.4, 0.4], rodZ: -1.95,
      draw: (c, W, H) => {
        const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#fff5df'); g.addColorStop(0.6, '#ffeccb'); g.addColorStop(1, '#ffe0b0'); c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.fillStyle = '#ff8a4c'; c.fillRect(0, 0, W, 16); c.fillStyle = '#ffd66e'; c.fillRect(0, 16, W, 6);
        c.fillStyle = '#ff8a4c'; c.fillRect(0, H - 14, W, 14);
        // warm diagonal stripes on the right
        c.save(); c.globalAlpha = 0.16; c.fillStyle = '#ff8a4c'; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(W - 170 + i * 34, 22); c.lineTo(W - 146 + i * 34, 22); c.lineTo(W - 190 + i * 34, H); c.lineTo(W - 214 + i * 34, H); c.closePath(); c.fill(); } c.restore();
        txt(c, 'おでん', 36, 104, 100, '#e8544c', { weight: 900, align: 'left' });
        txt(c, 'はじめました', 322, 100, 68, '#154b58', { weight: 900, align: 'left' });
        pill(c, 38, 166, 202, 54, '#ff7466', '全品 ¥100', '#fff8ea', 36);
        txt(c, 'だいこん・たまご・こんにゃく・ちくわ', 258, 184, 30, '#7a4b3c', { weight: 700, align: 'left' });
        txt(c, 'あったか、ほっと。', 258, 216, 24, '#b06a3d', { weight: 700, align: 'left' });
        // little pot + rising steam
        c.fillStyle = '#1d5b66'; roundRect(c, 668, 150, 78, 48, 14); c.fill(); c.fillStyle = '#ffd66e'; roundRect(c, 662, 142, 90, 16, 8); c.fill();
        c.fillStyle = '#fff3d8'; c.beginPath(); c.arc(694, 138, 13, 0, TAU); c.fill(); c.fillStyle = '#f3d08c'; c.beginPath(); c.arc(720, 136, 12, 0, TAU); c.fill();
        c.strokeStyle = '#ff8a4c'; c.lineWidth = 6; c.lineCap = 'round';
        for (const sx of [686, 708, 730]) { c.beginPath(); c.moveTo(sx, 124); c.quadraticCurveTo(sx - 10, 104, sx + 3, 84); c.stroke(); }
        drop(c, 52, 42, 10, '#ffb45a'); sparkle(c, 620, 56, 12, '#ffb45a');
      },
    });

    // ── H2: HOT SNACK (above the queue / counter, z=-1.95) ───────────────
    hangSign({
      x: 0.42, y: 2.61, z: -1.95, w: 0.84, h: 0.34, back: 0xa8392f, cw: 720, ch: 290, glow: 1.16,
      rods: [-0.32, 0.32], rodZ: -1.95,
      draw: (c, W, H) => {
        const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#ffe68a'); g.addColorStop(1, '#ffc95a'); c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.fillStyle = '#ff7466'; c.fillRect(0, 0, W, 14); c.fillStyle = '#fff8ea'; c.fillRect(0, 14, W, 5);
        c.save(); c.globalAlpha = 0.2; c.fillStyle = '#fff8ea'; for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(420 + i * 44, 20); c.lineTo(458 + i * 44, 20); c.lineTo(410 + i * 44, H); c.lineTo(372 + i * 44, H); c.closePath(); c.fill(); } c.restore();
        c.save(); c.font = '900 86px ' + FONT_LATIN; c.fillStyle = '#c0392f'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('HOT SNACK', 34, 96); c.restore();
        txt(c, '揚げたて からあげ', 38, 176, 50, '#6b3f2a', { weight: 900, align: 'left' });
        pill(c, 540, 186, 150, 52, '#ff7466', '¥220', '#fff8ea', 38, { family: FONT_LATIN });
        txt(c, 'コロッケ ¥120 ・ フランク ¥150', 40, 248, 27, '#7a4b3c', { weight: 700, align: 'left' });
        // fried chicken doodles on the right
        const chick = (cx, cy, r, col) => { c.fillStyle = col; c.beginPath(); c.ellipse(cx, cy, r, r * 0.8, 0.2, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.ellipse(cx - r * 0.3, cy - r * 0.3, r * 0.36, r * 0.22, 0.2, 0, TAU); c.fill(); };
        chick(650, 92, 40, '#d98b3f'); chick(600, 110, 30, '#e3a04c'); chick(678, 132, 26, '#c77a33');
        c.strokeStyle = '#ff8a4c'; c.lineWidth = 6; c.lineCap = 'round';
        for (const sx of [652, 676, 700]) { c.beginPath(); c.moveTo(sx, 48); c.quadraticCurveTo(sx - 8, 34, sx + 2, 22); c.stroke(); }
      },
    });

    // ── H3: いちごフェア (above the back aisle, z=-3.55) ─────────────────
    hangSign({
      x: -2.92, y: 2.61, z: -3.55, w: 0.86, h: 0.33, back: 0x9f3049, cw: 780, ch: 300, glow: 1.15,
      rods: [-0.3, 0.3], rodZ: -3.55,
      draw: (c, W, H) => {
        const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#ff86a4'); g.addColorStop(0.55, '#f45f88'); g.addColorStop(1, '#dc3d6b'); c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.strokeStyle = '#fff8ea'; c.lineWidth = 8; roundRect(c, 9, 9, W - 18, H - 18, 26); c.stroke();
        c.save(); c.globalAlpha = 0.16; c.fillStyle = '#fff8ea'; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(30 + (i * 79) % (W - 60), 34 + (i * 61) % (H - 68), 5 + (i % 3) * 3, 0, TAU); c.fill(); } c.restore();
        // strawberry illustration
        const berry = (cx, cy, r, rot) => {
          c.save(); c.translate(cx, cy); c.rotate(rot);
          c.fillStyle = '#e83e58'; c.beginPath(); c.moveTo(0, r * 0.95); c.bezierCurveTo(-r * 1.05, r * 0.15, -r * 0.92, -r * 0.66, 0, -r * 0.62); c.bezierCurveTo(r * 0.92, -r * 0.66, r * 1.05, r * 0.15, 0, r * 0.95); c.fill();
          c.fillStyle = '#fff4d8'; for (const [dx, dy] of [[-0.4, -0.1], [0.36, -0.16], [0, 0.18], [-0.32, 0.38], [0.3, 0.34], [0, -0.34]]) { c.beginPath(); c.ellipse(dx * r, dy * r, r * 0.07, r * 0.1, 0, 0, TAU); c.fill(); }
          c.fillStyle = '#4fae68'; for (const a of [-0.9, -0.3, 0.3, 0.9]) { c.beginPath(); c.ellipse(Math.sin(a) * r * 0.34, -r * 0.66 - Math.cos(a) * r * 0.12, r * 0.32, r * 0.15, a, 0, TAU); c.fill(); }
          c.fillStyle = '#3f8f58'; c.fillRect(-r * 0.05, -r * 0.95, r * 0.1, r * 0.3);
          c.restore();
        };
        berry(688, 118, 52, 0.2); berry(640, 198, 40, -0.3); berry(722, 206, 36, 0.45);
        txt(c, 'いちごフェア', 34, 106, 86, '#fff8ea', { weight: 900, align: 'left' });
        txt(c, 'あまやどりカフェの 期間限定', 38, 174, 31, '#7a2a44', { weight: 700, align: 'left' });
        pill(c, 38, 204, 434, 50, '#fff3d8', 'いちごラテ ・ いちごミルク', '#c0395a', 29);
        c.save(); c.translate(590, 84); c.rotate(-0.12); starburst(c, 0, 0, 44, 34, 11, '#ffe07a', '#c0395a'); txt(c, 'NEW', 0, 1, 20, '#c0395a', { weight: 900, family: FONT_LATIN }); c.restore();
      },
    });

    // ── H4: レジ / お会計はこちら (hangs above the queue by the POS) ──────
    hangSign({
      x: 0.64, y: 2.56, z: -2.95, w: 0.68, h: 0.27, back: 0x124450, cw: 620, ch: 250, glow: 1.14,
      rods: [-0.23, 0.23], rodZ: -2.95, rodTop: RIG - 0.01,
      draw: (c, W, H) => {
        const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#1f7c86'); g.addColorStop(1, '#104651'); c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.strokeStyle = '#ffd66e'; c.lineWidth = 5; roundRect(c, 9, 9, W - 18, H - 18, 22); c.stroke();
        c.fillStyle = '#ff7466'; c.beginPath(); c.arc(80, 112, 56, 0, TAU); c.fill(); c.strokeStyle = '#fff8ea'; c.lineWidth = 6; c.stroke();
        txt(c, 'レジ', 80, 116, 48, '#fff8ea', { weight: 900 });
        txt(c, 'お会計はこちら', 168, 96, 60, '#fff8ea', { weight: 900, align: 'left' });
        txt(c, 'こちらにお並びください', 172, 158, 29, '#b8ecdf', { weight: 700, align: 'left' });
        // arrow pointing down-right / to the counter
        c.fillStyle = '#ffd66e'; c.beginPath(); c.moveTo(510, 190); c.lineTo(568, 190); c.lineTo(568, 174); c.lineTo(604, 206); c.lineTo(568, 238); c.lineTo(568, 222); c.lineTo(510, 222); c.closePath(); c.fill();
        drop(c, 544, 60, 11, '#ffd66e');
      },
    });

    // ── wall posters (left wall, facing +x; visible through the front window) ──
    function addPoster(z, y, w, h, cw, ch, draw, frame = 0x174f5a) {
      const x = -4.208;
      bar(x - 0.006, y, z, 0.016, h + 0.07, w + 0.07, frame);
      bar(x - 0.006, y + h / 2 + 0.028, z, 0.02, 0.022, w + 0.07, 0xffd66e);
      const m = texPlane(G, w, h, cw, ch, draw, x + 0.006, y, z, { ry: Math.PI / 2, glow: 1.02, name: 'wall-poster' });
      // corner tape
      bar(x + 0.012, y + h / 2 - 0.02, z - w / 2 + 0.03, 0.008, 0.06, 0.09, 0xfff1d6, { rx: 0.5 });
      bar(x + 0.012, y + h / 2 - 0.02, z + w / 2 - 0.03, 0.008, 0.06, 0.09, 0xfff1d6, { rx: -0.5 });
      return m;
    }

    // 1) 雨の日は ポイント2倍 (teal + coral + butter)
    addPoster(-0.80, 1.63, 0.62, 0.86, 560, 776, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#2aa3a0'); g.addColorStop(1, '#185a69'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.strokeStyle = '#fff3d8'; c.lineWidth = 10; roundRect(c, 14, 14, W - 28, H - 28, 22); c.stroke();
      // rain pattern
      c.strokeStyle = 'rgba(190,240,245,0.4)'; c.lineWidth = 5; c.lineCap = 'round';
      for (let i = 0; i < 16; i++) { const rx = 40 + (i * 89) % (W - 70), ry = 36 + (i * 61) % 170; c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - 8, ry + 22); c.stroke(); }
      // umbrella icon
      c.save(); c.translate(W / 2, 152); c.rotate(-0.08);
      c.fillStyle = '#ffd66e'; c.beginPath(); c.moveTo(-104, 20); c.quadraticCurveTo(-92, -66, 0, -70); c.quadraticCurveTo(92, -66, 104, 20); c.quadraticCurveTo(78, 2, 52, 20); c.quadraticCurveTo(26, 2, 0, 20); c.quadraticCurveTo(-26, 2, -52, 20); c.quadraticCurveTo(-78, 2, -104, 20); c.fill();
      c.fillStyle = '#ff7466'; c.beginPath(); c.moveTo(-52, 20); c.quadraticCurveTo(-26, 2, 0, 20); c.lineTo(0, -70); c.quadraticCurveTo(-66, -54, -104, 20); c.closePath(); c.fill();
      c.strokeStyle = '#fff3d8'; c.lineWidth = 10; c.beginPath(); c.moveTo(0, -66); c.lineTo(0, 78); c.arc(-18, 78, 18, 0, Math.PI); c.stroke(); c.restore();
      // copy
      pill(c, W / 2 - 132, 246, 264, 50, '#fff3d8', '毎週 水曜日', '#155a65', 32);
      txt(c, '雨の日は', W / 2, 344, 64, '#fff8ea', { weight: 900 });
      c.save(); c.translate(W / 2, 446); c.rotate(-0.035);
      c.fillStyle = '#ffd66e'; roundRect(c, -224, -66, 448, 132, 30); c.fill();
      c.strokeStyle = '#e8544c'; c.lineWidth = 7; roundRect(c, -216, -58, 432, 116, 24); c.stroke();
      txt(c, 'ポイント 2倍', 0, 4, 74, '#d8443c', { weight: 900 });
      c.restore();
      txt(c, 'お買い物で いつものポイントが 2倍に!', W / 2, 566, 28, '#fff8ea', { weight: 700 });
      // loyalty card illustration
      c.save(); c.translate(W / 2, 652); c.rotate(0.04);
      c.fillStyle = '#fff8ea'; roundRect(c, -150, -46, 300, 92, 16); c.fill();
      c.fillStyle = '#ff7466'; c.beginPath(); c.arc(-110, 0, 24, 0, TAU); c.fill(); drop(c, -110, 0, 11, '#fff8ea');
      txt(c, 'あまやどりカード', 34, -12, 28, '#155a65', { weight: 900 }); txt(c, 'AMA POINT CARD', 34, 20, 19, '#b06a3d', { weight: 700, family: FONT_LATIN });
      c.restore();
      txt(c, 'あまやどりマート', W / 2, H - 36, 26, '#b8ecdf', { weight: 700 });
      txt(c, '※一部対象外の商品がございます', W / 2, H - 62, 17, 'rgba(255,248,234,0.75)', { weight: 700 });
    });

    // 2) あまやどり カフェラテ (cream, rose, cocoa)
    addPoster(-0.24, 1.64, 0.46, 0.62, 384, 518, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#fff6e3'); g.addColorStop(1, '#ffe6c4'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = '#ff7466'; c.fillRect(0, 0, W, 70); c.fillStyle = '#ffd66e'; c.fillRect(0, 70, W, 8);
      txt(c, 'あまやどり カフェ', W / 2, 38, 34, '#fff8ea', { weight: 900 });
      // latte cup
      c.save(); c.translate(W / 2, 196);
      c.fillStyle = '#f3dcb4'; c.beginPath(); c.ellipse(0, 78, 96, 18, 0, 0, TAU); c.fill();
      c.fillStyle = '#fffaf0'; c.beginPath(); c.moveTo(-78, -30); c.lineTo(78, -30); c.lineTo(60, 72); c.lineTo(-60, 72); c.closePath(); c.fill();
      c.fillStyle = '#ffb6c8'; c.beginPath(); c.moveTo(-70, 8); c.lineTo(70, 8); c.lineTo(64, 44); c.lineTo(-64, 44); c.closePath(); c.fill();
      c.fillStyle = '#e9d2aa'; c.beginPath(); c.ellipse(0, -30, 80, 20, 0, 0, TAU); c.fill();
      c.fillStyle = '#d9a56c'; c.beginPath(); c.ellipse(0, -30, 68, 15, 0, 0, TAU); c.fill();
      c.fillStyle = '#fff4e2'; c.beginPath(); c.ellipse(0, -30, 22, 17, 0, 0, TAU); c.fill(); c.beginPath(); c.moveTo(0, -30); c.quadraticCurveTo(12, -48, 28, -34); c.quadraticCurveTo(10, -22, 0, -30); c.fill(); c.beginPath(); c.moveTo(0, -30); c.quadraticCurveTo(-12, -48, -28, -34); c.quadraticCurveTo(-10, -22, 0, -30); c.fill();
      c.fillStyle = '#ff7466'; c.beginPath(); c.arc(0, -34, 7, 0, TAU); c.fill();
      c.strokeStyle = '#c9a87a'; c.lineWidth = 7; c.lineCap = 'round'; for (const sx of [-26, 4, 32]) { c.beginPath(); c.moveTo(sx, -72); c.quadraticCurveTo(sx - 12, -94, sx + 4, -112); c.stroke(); }
      c.restore();
      // title
      txt(c, 'カフェラテ', W / 2, 330, 64, '#7a3a2a', { weight: 900 });
      txt(c, 'やさしい甘さ、ほっと一息。', W / 2, 380, 23, '#a55a3c', { weight: 700 });
      pill(c, W / 2 - 76, 404, 152, 48, '#e9506f', '新発売', '#fff8ea', 30);
      pill(c, W / 2 - 62, 462, 124, 38, '#ffd66e', '¥180', '#6b3f2a', 28, { family: FONT_LATIN });
      sparkle(c, 42, 104, 13, '#ff9db8'); sparkle(c, W - 40, 300, 11, '#ffd66e');
    });

    // 3) 新発売 ふわふわメロンパン (mint + butter + coral)
    addPoster(0.28, 1.66, 0.46, 0.60, 384, 500, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#b8ecdf'); g.addColorStop(1, '#8fe3cf'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = '#ff7466'; c.fillRect(0, 0, W, 60); c.fillStyle = '#fff8ea'; c.fillRect(0, 60, W, 6);
      c.save(); c.translate(80, 108); c.rotate(-0.1); starburst(c, 0, 0, 56, 43, 12, '#ffd66e', '#fff8ea'); txt(c, '新発売', 0, 2, 28, '#b03a32', { weight: 900 }); c.restore();
      txt(c, 'ふわふわ', 140, 112, 34, '#155a65', { weight: 900 });
      txt(c, 'メロンパン', W / 2, 186, 68, '#fff8ea', { weight: 900, stroke: '#155a65', strokeW: 9 });
      // melon bread
      c.save(); c.translate(W / 2, 290);
      c.fillStyle = '#e9c264'; c.beginPath(); c.ellipse(0, 20, 104, 72, 0, 0, TAU); c.fill();
      c.fillStyle = '#ffe08a'; c.beginPath(); c.ellipse(0, 8, 100, 68, 0, 0, TAU); c.fill();
      c.strokeStyle = '#e2b44e'; c.lineWidth = 5; c.lineCap = 'round';
      for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(-84, 8 + k * 22); c.quadraticCurveTo(0, 8 + k * 22 + 16, 84, 8 + k * 22); c.stroke(); c.beginPath(); c.moveTo(k * 34, -54); c.quadraticCurveTo(k * 34 + 16, 8, k * 34, 70); c.stroke(); }
      c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); c.ellipse(-34, -28, 28, 13, -0.4, 0, TAU); c.fill();
      c.fillStyle = '#3b2c26'; c.beginPath(); c.arc(-26, 16, 7, 0, TAU); c.fill(); c.beginPath(); c.arc(26, 16, 7, 0, TAU); c.fill();
      c.strokeStyle = '#3b2c26'; c.lineWidth = 5; c.beginPath(); c.arc(0, 28, 16, 0.2, Math.PI - 0.2); c.stroke();
      c.fillStyle = 'rgba(255,120,110,0.6)'; c.beginPath(); c.ellipse(-52, 32, 14, 9, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(52, 32, 14, 9, 0, 0, TAU); c.fill();
      c.restore();
      txt(c, '毎朝やきたて', W / 2, 398, 30, '#155a65', { weight: 900 });
      pill(c, W / 2 - 70, 424, 140, 46, '#ff7466', '¥160', '#fff8ea', 32, { family: FONT_LATIN });
      sparkle(c, 46, 250, 12, '#fff8ea'); sparkle(c, W - 42, 340, 10, '#fff8ea');
    });

    // ── little extras: price-wobble at the bento talker / floor-level charm ──
    addGlowSprite(G, 0xffe0b0, 1.8, -1.7, 2.55, -1.95, 0.10);
  }

  buildFloor();
  buildWalls();
  buildBackWall();
  buildLeftCase();
  buildGondolas();
  buildCounter();
  buildFrontZone();
  buildCeilingAndSigns();

  // ── finalize instanced batches ────────────────────────────────────────────
  for (const [name, c] of Object.entries(INST)) {
    if (!c.list.length) continue;
    const o = c.opts;
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: o.doubleSide ? THREE.DoubleSide : THREE.FrontSide });
    if (o.hdr) mat.color.setRGB(o.hdr, o.hdr * 0.95, o.hdr * 0.86);
    if (o.alphaTest) mat.alphaTest = o.alphaTest;
    const im = new THREE.InstancedMesh(c.geo, mat, c.list.length);
    im.name = 'int-' + name;
    const col = new THREE.Color();
    for (let i = 0; i < c.list.length; i++) {
      im.setMatrixAt(i, c.list[i].m);
      col.set(c.list[i].color); im.setColorAt(i, col);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.frustumCulled = false;
    G.add(im);
  }

  // ── per-frame life: steam, gentle screen/LED pulses ───────────────────────
  const update = (time, dt) => {
    if (anim.steam) anim.steam.uniforms.uTime.value = time;
    for (const p of anim.pulse) {
      const v = p.base + p.amp * Math.sin(time * p.speed + (p.phase || 0));
      p.mat.color.setScalar(v);
    }
    for (const f of anim.flicker) {
      // rare, soft fluorescent flicker (deterministic, no strobe)
      const n = Math.sin(time * f.speed + f.phase) + Math.sin(time * f.speed * 2.37 + f.phase * 3.1);
      const dim = n > 1.82 ? 0.82 : 1.0;
      f.mat.color.setScalar(f.base * dim);
    }
  };

  return { group: G, update };
}
