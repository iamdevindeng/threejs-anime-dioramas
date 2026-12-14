/* ============================================================================
 * 潮見港 · boats.js — four moored boats with readable cabins & living moorings
 * Owned by: boatwright.  Exports createBoats(ctx) -> { group, update(t, dt, env) }
 *
 * Local frame of every boat: +Z = bow, +Y = up, origin = waterline centre.
 * Each boat root sits at (LAYOUT.boats[i].x, LAYOUT.waterY, z) with ry yaw.
 * Everything ordinary stays on layer 0 so the harbour reflects & inks it.
 * ========================================================================== */
import {
  THREE, PALETTE as P, LAYOUT, Batch, toonVertexMaterial, basicVertexMaterial,
  glassVertexMaterial, makeCanvasTexture, FONTS, roundRect, rngFor, clamp, lerp,
  smoothstep, TAU,
} from './core.js';

const WATER_Y = LAYOUT.waterY;            // -0.62
const TAU2 = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

/* ----------------------------------------------------------------------------
 *  small utilities
 * -------------------------------------------------------------------------- */
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
const mix = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

/** Deterministic ripple noise for cloth / water-ish sway. */
function wob(t, a, b, c) { return Math.sin(t * a + b) * 0.6 + Math.sin(t * a * 1.73 + b * 2.1 + c) * 0.4; }

/* World XZ direction flags stream toward: toward the quay and slightly toward the viewer, so faces read from the hero camera. */
const WIND_ANGLE = -0.5;
const WIND_DIR = { x: -0.58, z: 0.815 };

/* Custom quad collector for atlas decals (Batch strips UVs, so decals get their own). */
class DecalBatch {
  constructor() { this.pos = []; this.uv = []; this.col = []; this.idx = []; this.n = 0; }
  /** UV rect from atlas: {u0,u1,v0,v1}; size w,h; local pos; euler rot; colour. */
  quad(rect, w, h, pos, rot, color = '#ffffff', skew = 0) {
    const c = new THREE.Color(color);
    const e = new THREE.Euler(rot[0] || 0, rot[1] || 0, rot[2] || 0, 'XYZ');
    const m = new THREE.Matrix4().compose(V3(pos[0], pos[1], pos[2]), new THREE.Quaternion().setFromEuler(e), V3(1, 1, 1));
    const cs = [
      [-w / 2, -h / 2 + skew * -0.5, 0, rect.u0, rect.v0],
      [w / 2, -h / 2 + skew * 0.5, 0, rect.u1, rect.v0],
      [w / 2, h / 2 + skew * 0.5, 0, rect.u1, rect.v1],
      [-w / 2, h / 2 + skew * -0.5, 0, rect.u0, rect.v1],
    ];
    const base = this.n;
    for (const [x, y, z, u, v] of cs) {
      const p = V3(x, y, z).applyMatrix4(m);
      this.pos.push(p.x, p.y, p.z); this.uv.push(u, v); this.col.push(c.r, c.g, c.b);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.n += 4;
  }
  build(material, name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.name = name || 'decal-batch'; m.castShadow = false; m.receiveShadow = false;
    return m;
  }
}

/* ============================================================================
 *  ATLAS — one canvas texture holds every painted name, flag, screen, chart,
 *  photo & label for all four boats (one unlit draw call per boat for decals).
 * ========================================================================== */
const ATLAS = 2048;

function drawName(name, o = {}) {
  return (ctx, w, h) => {
    const { color = '#173f4a', size = 88, accent = P.coral, sub = '', track = 0.02 } = o;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 ' + size + 'px ' + FONTS.serif;
    // painted drop-offset for a hand-lettered feel
    ctx.fillStyle = 'rgba(23,63,74,0.20)';
    ctx.fillText(name, w / 2 + 3, h * 0.47 + 4);
    ctx.fillStyle = color;
    ctx.fillText(name, w / 2, h * 0.47);
    const tw = Math.min(w * 0.86, ctx.measureText(name).width);
    // coral rule + little wave flourish under the name
    ctx.strokeStyle = accent; ctx.lineCap = 'round'; ctx.lineWidth = 6;
    ctx.beginPath();
    const y0 = h * 0.86, x0 = w / 2 - tw * 0.28, x1 = w / 2 + tw * 0.28;
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(w / 2 - tw * 0.12, y0 - 9, w / 2 + tw * 0.10, y0 + 9, x1, y0);
    ctx.stroke();
    ctx.fillStyle = P.aquaDeep;
    ctx.beginPath(); ctx.arc(x0 - 12, y0, 4.5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(x1 + 12, y0, 4.5, 0, TAU); ctx.fill();
    if (sub) {
      ctx.font = '700 24px ' + FONTS.sans; ctx.fillStyle = '#2f6b78';
      ctx.fillText(sub, w / 2, h * 0.72);
    }
  };
}

function drawReg(text, o = {}) {
  return (ctx, w, h) => {
    const { color = '#e06a4a', size = 46 } = o;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 ' + size + 'px ' + FONTS.sans;
    ctx.fillStyle = 'rgba(23,63,74,0.16)'; ctx.fillText(text, w / 2 + 2, h / 2 + 3);
    ctx.fillStyle = color; ctx.fillText(text, w / 2, h / 2);
    ctx.strokeStyle = color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(w * 0.14, h * 0.5 + size * 0.66); ctx.lineTo(w * 0.86, h * 0.5 + size * 0.66); ctx.stroke();
  };
}

function drawPlate(o = {}) {
  const { line1 = '潮見港 登録 SM-2847', line2 = '長崎県 漁船検査済', badge = '漁', accent = '#3b9db4' } = o;
  return (ctx, w, h) => {
    ctx.save();
    roundRect(ctx, 5, 5, w - 10, h - 10, 10);
    ctx.fillStyle = '#f4eedc'; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = '#2f5c67'; ctx.stroke();
    roundRect(ctx, 14, 14, w - 28, h - 28, 6);
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(47,92,103,0.45)'; ctx.stroke();
    // accent tab
    ctx.fillStyle = accent; roundRect(ctx, 14, 14, 62, h - 28, 6); ctx.fill();
    ctx.fillStyle = '#fff8e8'; ctx.font = '700 38px ' + FONTS.serif; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(badge, 45, h / 2 + 2);
    ctx.textAlign = 'left'; ctx.fillStyle = '#173f4a';
    ctx.font = '700 ' + (o.fs1 || 29) + 'px ' + FONTS.sans;
    ctx.fillText(line1, 90, h * 0.42);
    ctx.font = '500 18px ' + FONTS.sans; ctx.fillStyle = '#5b7b80';
    ctx.fillText(line2, 92, h * 0.70);
    // bolts
    ctx.fillStyle = '#b7a98b';
    for (const [bx, by] of [[22, 22], [w - 22, 22], [22, h - 22], [w - 22, h - 22]]) { ctx.beginPath(); ctx.arc(bx, by, 4, 0, TAU); ctx.fill(); }
    ctx.restore();
  };
}

function drawFlag(kind) {
  return (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const swallow = (inset) => {
      ctx.beginPath();
      if (kind === 'A' || kind === 'B') {
        ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w - inset, h * 0.5); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
      } else if (kind === 'C') {
        ctx.moveTo(0, 0); ctx.lineTo(w - inset, h * 0.5); ctx.lineTo(0, h); ctx.closePath();
      } else {
        ctx.moveTo(0, 0); ctx.lineTo(w, h * 0.5); ctx.lineTo(0, h); ctx.closePath();
      }
    };
    if (kind === 'A') {
      // 潮見丸 — cream pennant with coral rising sun, ink name & sea-glass wave
      swallow(34); ctx.fillStyle = '#fbf4e2'; ctx.fill();
      ctx.save(); swallow(34); ctx.clip();
      ctx.fillStyle = '#f07a55'; ctx.beginPath(); ctx.arc(w * 0.30, h * 0.40, 44, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd9a6'; ctx.beginPath(); ctx.arc(w * 0.30, h * 0.40, 30, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f07a55'; ctx.beginPath(); ctx.arc(w * 0.30, h * 0.40, 19, 0, TAU); ctx.fill();
      // waves
      ctx.fillStyle = '#6fc9c9';
      ctx.beginPath(); ctx.moveTo(0, h * 0.80);
      for (let x = 0; x <= w; x += 12) ctx.lineTo(x, h * 0.80 + Math.sin(x * 0.085) * 7);
      ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#bdece6';
      ctx.beginPath(); ctx.moveTo(0, h * 0.88);
      for (let x = 0; x <= w; x += 12) ctx.lineTo(x, h * 0.88 + Math.sin(x * 0.07 + 1.2) * 6);
      ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#173f4a'; ctx.font = '700 62px ' + FONTS.serif; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('潮見丸', w * 0.63, h * 0.45);
      ctx.strokeStyle = '#f07a55'; ctx.lineWidth = 9; swallow(34); ctx.stroke();
      ctx.restore();
    } else if (kind === 'B') {
      // 大漁旗 — festive big-catch flag in vermilion, gold & sea-glass
      swallow(36); ctx.fillStyle = '#fff8e8'; ctx.fill();
      ctx.save(); swallow(36); ctx.clip();
      // rising sun rays from the hoist
      for (let i = 0; i < 11; i++) {
        const a0 = -0.42 + i * 0.155, a1 = a0 + 0.075;
        ctx.fillStyle = i % 2 ? '#f7c95f' : '#f4a15a';
        ctx.beginPath(); ctx.moveTo(-10, h * 0.55); ctx.lineTo(w * 1.1 * Math.cos(a0) - 10, h * 0.55 + w * 1.1 * Math.sin(a0));
        ctx.lineTo(w * 1.1 * Math.cos(a1) - 10, h * 0.55 + w * 1.1 * Math.sin(a1)); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#fbf4e2'; ctx.beginPath(); ctx.arc(w * 0.13, h * 0.56, 46, 0, TAU); ctx.fill();
      ctx.fillStyle = '#e35d4b'; ctx.beginPath(); ctx.arc(w * 0.13, h * 0.56, 33, 0, TAU); ctx.fill();
      // big 大漁
      ctx.font = '900 84px ' + FONTS.serif; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 12; ctx.strokeStyle = '#fff8e8'; ctx.strokeText('大漁', w * 0.55, h * 0.44);
      ctx.fillStyle = '#c9432f'; ctx.fillText('大漁', w * 0.55, h * 0.44);
      // waves
      ctx.fillStyle = '#3b9db4';
      ctx.beginPath(); ctx.moveTo(0, h * 0.75);
      for (let x = 0; x <= w; x += 10) ctx.lineTo(x, h * 0.75 + Math.sin(x * 0.09 + 0.4) * 9);
      ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#9fe3d8';
      ctx.beginPath(); ctx.moveTo(0, h * 0.84);
      for (let x = 0; x <= w; x += 10) ctx.lineTo(x, h * 0.84 + Math.sin(x * 0.08 + 2.0) * 7);
      ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#173f4a'; ctx.font = '700 22px ' + FONTS.sans; ctx.fillText('第八潮見丸', w * 0.46, h * 0.93);
      ctx.strokeStyle = '#e35d4b'; ctx.lineWidth = 9; swallow(36); ctx.stroke();
      ctx.restore();
    } else if (kind === 'C') {
      // 汐風 charter burgee — sea-glass + cream + coral, fish silhouette
      swallow(64); ctx.fillStyle = '#fff8e8'; ctx.fill();
      ctx.save(); swallow(64); ctx.clip();
      ctx.fillStyle = '#63c7c5'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.62, 0); ctx.lineTo(w * 0.36, h * 0.28); ctx.lineTo(0, h * 0.28); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f07a55'; ctx.beginPath(); ctx.moveTo(0, h * 0.86); ctx.lineTo(w * 0.62, h * 0.86); ctx.lineTo(w * 0.6, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#173f4a'; ctx.font = '700 66px ' + FONTS.serif; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText('汐風', 16, h * 0.55);
      ctx.font = '700 20px ' + FONTS.sans; ctx.fillStyle = '#2f6b78'; ctx.fillText('CHARTER', 18, h * 0.79);
      // fish
      ctx.fillStyle = '#3b9db4'; ctx.save(); ctx.translate(w * 0.66, h * 0.46); ctx.rotate(0.18);
      ctx.beginPath(); ctx.ellipse(0, 0, 34, 16, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(52, -15); ctx.lineTo(48, 0); ctx.lineTo(52, 15); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff8e8'; ctx.beginPath(); ctx.arc(-18, -3, 4, 0, TAU); ctx.fill(); ctx.restore();
      ctx.strokeStyle = '#3b9db4'; ctx.lineWidth = 8; swallow(64); ctx.stroke();
      ctx.restore();
    } else {
      // D — coral pennant for 白波
      swallow(0); ctx.fillStyle = '#f07a55'; ctx.fill();
      ctx.save(); swallow(0); ctx.clip();
      ctx.fillStyle = '#ffe6a6'; ctx.fillRect(0, 0, w, 10); ctx.fillRect(0, h - 12, w, 12);
      ctx.fillStyle = '#fff8e8'; ctx.font = '700 58px ' + FONTS.serif; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('白波', w * 0.34, h * 0.52);
      ctx.fillStyle = '#bfeae2'; ctx.beginPath(); ctx.moveTo(0, h * 0.74);
      for (let x = 0; x <= w * 0.7; x += 8) ctx.lineTo(x, h * 0.74 + Math.sin(x * 0.1) * 6);
      ctx.lineTo(w * 0.7, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  };
}

/* ---- glowing instrument screens (drawn as bright unlit decals) ---- */
function drawRadar(o = {}) {
  const { range = '2.0nm', port = '潮見港', seed = 1 } = o;
  return (ctx, w, h) => {
    const rng = rngFor(seed * 977 + 3);
    ctx.save();
    // bezel
    roundRect(ctx, 0, 0, w, h, 22); ctx.fillStyle = '#22343b'; ctx.fill();
    roundRect(ctx, 4, 4, w - 8, h - 8, 19); ctx.strokeStyle = '#476069'; ctx.lineWidth = 3; ctx.stroke();
    const bx = 18, by = 18, bw = w - 36, bh = h - 36;
    roundRect(ctx, bx, by, bw, bh, 10); ctx.fillStyle = '#07222c'; ctx.fill();
    ctx.save(); roundRect(ctx, bx, by, bw, bh, 10); ctx.clip();
    const cx = w * 0.5, cy = h * 0.57, R = Math.min(bw, bh) * 0.44;
    // subtle screen gradient
    const bg = ctx.createRadialGradient(cx, cy, 4, cx, cy, R * 1.2);
    bg.addColorStop(0, '#0e3c46'); bg.addColorStop(1, '#061a23');
    ctx.fillStyle = bg; ctx.fillRect(bx, by, bw, bh);
    // land echo blobs
    ctx.fillStyle = 'rgba(150,225,150,0.42)';
    for (let i = 0; i < 3; i++) {
      const a = -2.25 + i * 0.36 + rng() * 0.1, rr = R * (0.62 + rng() * 0.22);
      ctx.beginPath(); ctx.ellipse(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 15 + rng() * 9, 8 + rng() * 5, a + 0.5, 0, TAU); ctx.fill();
    }
    // rings + spokes
    ctx.strokeStyle = 'rgba(104,225,210,0.50)'; ctx.lineWidth = 2;
    for (const f of [0.34, 0.67, 1]) { ctx.beginPath(); ctx.arc(cx, cy, R * f, 0, TAU); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(104,225,210,0.28)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 6; ctx.beginPath(); ctx.moveTo(cx - Math.cos(a) * R, cy - Math.sin(a) * R); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke(); }
    // sweep wedge
    const sweep = -0.95;
    ctx.save(); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, sweep, 0); ctx.closePath();
    const sg = ctx.createRadialGradient(cx, cy, 2, cx, cy, R);
    sg.addColorStop(0, 'rgba(140,255,235,0.12)'); sg.addColorStop(0.7, 'rgba(120,255,230,0.32)'); sg.addColorStop(1, 'rgba(190,255,240,0.62)');
    ctx.fillStyle = sg; ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#c8fff4'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + R * Math.cos(0), cy + R * Math.sin(0)); ctx.stroke();
    // blips
    ctx.shadowColor = '#ffd66b'; ctx.shadowBlur = 12;
    for (let i = 0; i < 6; i++) {
      const a = rng() * TAU, rr = R * (0.2 + rng() * 0.72);
      ctx.fillStyle = i < 2 ? '#ff9d6b' : '#ffe27a';
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 4.5 + rng() * 2.5, 0, TAU); ctx.fill();
    }
    ctx.shadowBlur = 0;
    // own ship
    ctx.fillStyle = '#fff8e8'; ctx.beginPath(); ctx.moveTo(cx, cy - 9); ctx.lineTo(cx + 7, cy + 7); ctx.lineTo(cx, cy + 3); ctx.lineTo(cx - 7, cy + 7); ctx.closePath(); ctx.fill();
    // labels
    ctx.textBaseline = 'top'; ctx.font = '700 15px ' + FONTS.mono; ctx.fillStyle = '#8ff2e5'; ctx.textAlign = 'left';
    ctx.fillText('RADAR  ' + range, bx + 10, by + 8);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffe27a'; ctx.fillText('HEAD UP', bx + bw - 10, by + 8);
    ctx.textAlign = 'left'; ctx.fillStyle = '#9be9df'; ctx.font = '700 15px ' + FONTS.sans; ctx.fillText('潮見港', bx + 10, by + bh - 24);
    ctx.textAlign = 'right'; ctx.fillText('GAIN AUTO', bx + bw - 10, by + bh - 24);
    // scanlines
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    for (let y = by; y < by + bh; y += 4) ctx.fillRect(bx, y, bw, 1.5);
    // glass sheen
    const sh = ctx.createLinearGradient(bx, by, bx + bw * 0.6, by + bh * 0.7);
    sh.addColorStop(0, 'rgba(255,255,255,0.16)'); sh.addColorStop(0.35, 'rgba(255,255,255,0.02)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sh; ctx.fillRect(bx, by, bw, bh);
    ctx.restore();
    // tiny power LED
    ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(w - 16, h - 12, 3.5, 0, TAU); ctx.fill();
    ctx.restore();
  };
}

function drawFishFinder(o = {}) {
  const { temp = '18.6', depth = '28.4', seed = 1, mode = 'AUTO' } = o;
  return (ctx, w, h) => {
    const rng = rngFor(seed * 613 + 11);
    ctx.save();
    roundRect(ctx, 0, 0, w, h, 20); ctx.fillStyle = '#22343b'; ctx.fill();
    roundRect(ctx, 4, 4, w - 8, h - 8, 17); ctx.strokeStyle = '#476069'; ctx.lineWidth = 3; ctx.stroke();
    const bx = 16, by = 16, bw = w - 32, bh = h - 32;
    roundRect(ctx, bx, by, bw, bh, 9); ctx.fillStyle = '#082b35'; ctx.fill();
    ctx.save(); roundRect(ctx, bx, by, bw, bh, 9); ctx.clip();
    // water column gradient
    const wg = ctx.createLinearGradient(0, by, 0, by + bh);
    wg.addColorStop(0, '#0d4350'); wg.addColorStop(0.5, '#1a6f78'); wg.addColorStop(0.86, '#124653'); wg.addColorStop(1, '#0a222b');
    ctx.fillStyle = wg; ctx.fillRect(bx, by, bw, bh);
    // sonar grid
    ctx.strokeStyle = 'rgba(160,240,232,0.30)'; ctx.lineWidth = 1.5;
    ctx.font = '600 12px ' + FONTS.mono; ctx.fillStyle = '#a9efe8'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const y = by + 20 + (bh - 34) * i / 4.6;
      ctx.beginPath(); ctx.moveTo(bx + 34, y); ctx.lineTo(bx + bw, y); ctx.stroke();
      ctx.fillText(String(i * 10), bx + 6, y);
    }
    // bottom contour (amber/olive)
    const bottomY = by + bh * 0.76;
    ctx.fillStyle = '#8d7a44';
    ctx.beginPath(); ctx.moveTo(bx + 34, bottomY);
    for (let x = bx + 34; x <= bx + bw; x += 9) {
      const y = bottomY + Math.sin((x - bx) * 0.055 + seed) * 9 + Math.sin((x - bx) * 0.13 + seed * 2) * 4 + (x - bx) * 0.045;
      ctx.lineTo(x, Math.min(by + bh, y));
    }
    ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + 34, by + bh); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffe29a'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(bx + 34, bottomY);
    for (let x = bx + 34; x <= bx + bw; x += 9) {
      const y = bottomY + Math.sin((x - bx) * 0.055 + seed) * 9 + Math.sin((x - bx) * 0.13 + seed * 2) * 4 + (x - bx) * 0.045;
      ctx.lineTo(x, Math.min(by + bh, y));
    }
    ctx.stroke();
    // fish arches (yellow/orange with glow)
    ctx.shadowColor = '#ffd45e'; ctx.shadowBlur = 9;
    for (let i = 0; i < 7; i++) {
      const fx = bx + 52 + rng() * (bw - 80), fy = by + 44 + rng() * (bh * 0.5);
      const s = 9 + rng() * 9;
      ctx.strokeStyle = i % 3 === 0 ? '#ff9c5c' : '#ffe066'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(fx, fy, s, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
      ctx.beginPath(); ctx.arc(fx, fy + 2, s * 0.55, Math.PI * 0.2, Math.PI * 0.85); ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // small jig / lure mark
    ctx.strokeStyle = '#ff7b62'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(bx + 42, by + 22); ctx.lineTo(bx + 42, by + 48); ctx.stroke();
    ctx.fillStyle = '#ffda6e'; ctx.beginPath(); ctx.arc(bx + 42, by + 52, 5, 0, TAU); ctx.fill();
    // readouts right
    ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.font = '700 15px ' + FONTS.mono; ctx.fillStyle = '#9ff3e8';
    ctx.fillText('FISH FINDER', bx + bw - 8, by + 6);
    ctx.font = '700 23px ' + FONTS.mono; ctx.fillStyle = '#fff1b8';
    ctx.fillText(depth + 'm', bx + bw - 8, by + 28);
    ctx.font = '700 15px ' + FONTS.mono; ctx.fillStyle = '#bfeee7';
    ctx.fillText(temp + '°C', bx + bw - 8, by + 56);
    ctx.fillStyle = '#ffd66b'; ctx.fillText('3.2 kt', bx + bw - 8, by + 76);
    ctx.textAlign = 'left'; ctx.font = '700 13px ' + FONTS.mono; ctx.fillStyle = '#a9efe8';
    ctx.fillText(mode, bx + 38, by + bh - 17);
    // scanline + sheen
    ctx.fillStyle = 'rgba(0,0,0,0.09)';
    for (let y = by; y < by + bh; y += 4) ctx.fillRect(bx, y, bw, 1.4);
    const sh = ctx.createLinearGradient(bx, by, bx + bw * 0.55, by + bh * 0.6);
    sh.addColorStop(0, 'rgba(255,255,255,0.15)'); sh.addColorStop(0.4, 'rgba(255,255,255,0.02)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sh; ctx.fillRect(bx, by, bw, bh);
    ctx.restore();
    ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(w - 16, h - 11, 3.5, 0, TAU); ctx.fill();
    ctx.restore();
  };
}

function drawChart(o = {}) {
  const { title = '潮見港 周辺海図', note = 'アジ多数!', seed = 1 } = o;
  return (ctx, w, h) => {
    const rng = rngFor(seed * 431 + 7);
    ctx.save();
    // paper
    roundRect(ctx, 0, 0, w, h, 6); ctx.fillStyle = '#f6efdb'; ctx.fill();
    ctx.strokeStyle = 'rgba(140,115,70,0.35)'; ctx.lineWidth = 2; ctx.stroke();
    // inner neat line
    const mx = 20, my = 62, mw = w - 40, mh = h - 112;
    ctx.strokeStyle = '#3a6470'; ctx.lineWidth = 2.5; ctx.strokeRect(mx, my, mw, mh);
    ctx.strokeStyle = 'rgba(58,100,112,0.4)'; ctx.lineWidth = 1; ctx.strokeRect(mx + 6, my + 6, mw - 12, mh - 12);
    // title
    ctx.fillStyle = '#173f4a'; ctx.font = '700 28px ' + FONTS.serif; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(title, w / 2, 30);
    ctx.font = '600 13px ' + FONTS.sans; ctx.fillStyle = '#5b7b80'; ctx.fillText('SHIOMI PORT  ·  NAUTICAL CHART  ·  1 : 12 000', w / 2, 50);
    // sea
    ctx.save(); ctx.beginPath(); ctx.rect(mx + 6, my + 6, mw - 12, mh - 12); ctx.clip();
    ctx.fillStyle = '#c9e9e7'; ctx.fillRect(mx, my, mw, mh);
    // land masses (left quay/hill, back wharf, breakwater)
    ctx.fillStyle = '#efe6c8';
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + 96, my); ctx.bezierCurveTo(mx + 120, my + 60, mx + 70, my + 130, mx + 104, my + 190); ctx.bezierCurveTo(mx + 132, my + 240, mx + 92, my + 300, mx + 126, mh + my); ctx.lineTo(mx, mh + my); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b9d79f'; ctx.beginPath(); ctx.ellipse(mx + 44, my + 62, 40, 52, -0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#8fbf8a'; ctx.beginPath(); ctx.ellipse(mx + 34, my + 52, 20, 25, -0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#efe6c8'; ctx.beginPath(); ctx.moveTo(mx + 100, my); ctx.lineTo(mx + 240, my); ctx.lineTo(mx + 236, my + 62); ctx.bezierCurveTo(mx + 190, my + 86, mx + 130, my + 78, mx + 108, my + 104); ctx.closePath(); ctx.fill();
    // breakwater arcs
    ctx.strokeStyle = '#4a5f66'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(mx + 196, my + 96); ctx.quadraticCurveTo(mx + 232, my + 150, mx + 238, my + 168); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mx + 236, my + 150); ctx.quadraticCurveTo(mx + 286, my + 160, mx + 300, my + 196); ctx.stroke();
    // coastline ink
    ctx.strokeStyle = '#2d5964'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(mx + 96, my); ctx.bezierCurveTo(mx + 120, my + 60, mx + 70, my + 130, mx + 104, my + 190); ctx.bezierCurveTo(mx + 132, my + 240, mx + 92, my + 300, mx + 126, mh + my); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mx + 104, my); ctx.lineTo(mx + 100, my); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mx + 100, my); ctx.bezierCurveTo(mx + 130, my + 78, mx + 190, my + 86, mx + 236, my + 62); ctx.stroke();
    // depth soundings
    ctx.fillStyle = '#2d7d8a'; ctx.font = '600 12px ' + FONTS.mono; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 26; i++) {
      const x = mx + 120 + rng() * (mw - 140), y = my + 90 + rng() * (mh - 110);
      ctx.fillText(String(3 + Math.floor(rng() * 42)), x, y);
    }
    // route
    ctx.strokeStyle = '#e35d4b'; ctx.lineWidth = 3; ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.moveTo(mx + 112, my + 206); ctx.bezierCurveTo(mx + 150, my + 160, mx + 190, my + 150, mx + 228, my + 162); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#e35d4b'; ctx.beginPath(); ctx.arc(mx + 228, my + 162, 6, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#e35d4b'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(mx + 228, my + 162, 12, 0, TAU); ctx.stroke();
    // harbor cross + lighthouse
    ctx.strokeStyle = '#d6a653'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(mx + 122, my + 200); ctx.lineTo(mx + 132, my + 210); ctx.moveTo(mx + 132, my + 200); ctx.lineTo(mx + 122, my + 210); ctx.stroke();
    ctx.fillStyle = '#f4c646'; ctx.beginPath(); ctx.arc(mx + 238, my + 168, 7, 0, TAU); ctx.fill();
    // labels
    ctx.fillStyle = '#173f4a'; ctx.font = '700 19px ' + FONTS.serif; ctx.textAlign = 'left';
    ctx.fillText('潮見港', mx + 12, my + 160);
    ctx.font = '600 12px ' + FONTS.sans; ctx.fillStyle = '#3a6470'; ctx.fillText('灯台', mx + 250, my + 166);
    ctx.fillText('防波堤', mx + 206, my + 122);
    // compass rose
    const ccx = mx + mw - 46, ccy = my + 52;
    ctx.strokeStyle = '#2d5964'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ccx, ccy, 24, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#2d5964'; ctx.beginPath(); ctx.moveTo(ccx, ccy - 28); ctx.lineTo(ccx + 6, ccy); ctx.lineTo(ccx - 6, ccy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e35d4b'; ctx.beginPath(); ctx.moveTo(ccx, ccy + 26); ctx.lineTo(ccx + 5, ccy); ctx.lineTo(ccx - 5, ccy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#173f4a'; ctx.font = '700 14px ' + FONTS.serif; ctx.textAlign = 'center'; ctx.fillText('N', ccx, ccy - 36);
    // hand annotations
    ctx.fillStyle = '#cf5c43'; ctx.font = '600 20px ' + FONTS.hand; ctx.save(); ctx.translate(mx + 168, my + 240); ctx.rotate(-0.12); ctx.fillText(note, 0, 0); ctx.restore();
    ctx.strokeStyle = '#cf5c43'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(mx + 220, my + 238); ctx.quadraticCurveTo(mx + 236, my + 220, mx + 228, my + 172); ctx.stroke();
    ctx.restore();
    // footer
    ctx.fillStyle = '#173f4a'; ctx.font = '600 13px ' + FONTS.sans; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('測地系 WGS-84  ·  潮見港港湾事務所', 22, h - 30);
    ctx.textAlign = 'right'; ctx.fillStyle = '#5b7b80'; ctx.font = '600 12px ' + FONTS.mono; ctx.fillText('No. 2847', w - 22, h - 30);
    // fold creases
    ctx.strokeStyle = 'rgba(120,95,55,0.16)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(w * 0.5, 4); ctx.lineTo(w * 0.5, h - 4); ctx.moveTo(4, h * 0.48); ctx.lineTo(w - 4, h * 0.48); ctx.stroke();
    // tape corners
    ctx.fillStyle = 'rgba(244,214,140,0.72)';
    for (const [tx, ty, r] of [[16, 8, -0.5], [w - 18, 8, 0.5]]) { ctx.save(); ctx.translate(tx, ty); ctx.rotate(r); ctx.fillRect(-18, -8, 36, 16); ctx.restore(); }
    ctx.restore();
  };
}

function drawTide(o = {}) {
  const { date = '12月14日 (土)', rows = [['満潮', '05:42', '1.82'], ['干潮', '11:58', '0.31'], ['満潮', '18:16', '1.71'], ['干潮', '00:34', '0.44']], next = 1, note = '風 3m  波 0.4m' } = o;
  return (ctx, w, h) => {
    ctx.save();
    roundRect(ctx, 0, 0, w, h, 6); ctx.fillStyle = '#f7f0dd'; ctx.fill();
    ctx.strokeStyle = 'rgba(140,115,70,0.35)'; ctx.lineWidth = 2; ctx.stroke();
    // header band
    ctx.fillStyle = '#79cfc9'; roundRect(ctx, 8, 8, w - 16, 62, 5); ctx.fill();
    ctx.fillStyle = '#173f4a'; ctx.font = '700 30px ' + FONTS.serif; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('潮汐表', 20, 34);
    ctx.font = '700 17px ' + FONTS.sans; ctx.textAlign = 'right'; ctx.fillStyle = '#123640';
    ctx.fillText('潮見港', w - 18, 27);
    ctx.font = '600 13px ' + FONTS.sans; ctx.fillText('SHIOMI PORT', w - 18, 47);
    // date
    ctx.fillStyle = '#173f4a'; ctx.font = '700 21px ' + FONTS.sans; ctx.textAlign = 'left'; ctx.fillText(date, 18, 94);
    ctx.font = '600 12px ' + FONTS.mono; ctx.fillStyle = '#5b7b80'; ctx.textAlign = 'right'; ctx.fillText('旧暦 11月14日', w - 18, 94);
    ctx.strokeStyle = '#2f5c67'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(18, 110); ctx.lineTo(w - 18, 110); ctx.stroke();
    // table
    ctx.font = '700 13px ' + FONTS.sans; ctx.fillStyle = '#5b7b80';
    ctx.textAlign = 'left'; ctx.fillText('潮', 24, 126); ctx.fillText('時刻', 96, 126); ctx.textAlign = 'right'; ctx.fillText('潮位', w - 24, 126);
    const ry0 = 144, rh = 44;
    rows.forEach((r, i) => {
      const y = ry0 + i * rh;
      if (i === next) { ctx.fillStyle = 'rgba(240,122,85,0.16)'; roundRect(ctx, 14, y - 2, w - 28, rh - 4, 7); ctx.fill(); ctx.fillStyle = '#e35d4b'; ctx.beginPath(); ctx.arc(20, y + rh / 2 - 2, 4, 0, TAU); ctx.fill(); }
      ctx.textAlign = 'left'; ctx.font = '700 22px ' + FONTS.serif; ctx.fillStyle = r[0] === '満潮' ? '#2d7d8a' : '#9a6a3a';
      ctx.fillText(r[0], 34, y + rh / 2 - 2);
      ctx.font = '700 23px ' + FONTS.mono; ctx.fillStyle = '#173f4a'; ctx.fillText(r[1], 96, y + rh / 2 - 3);
      ctx.textAlign = 'right'; ctx.font = '700 24px ' + FONTS.mono; ctx.fillStyle = i === next ? '#c9432f' : '#173f4a'; ctx.fillText(r[2] + 'm', w - 24, y + rh / 2 - 3);
      ctx.strokeStyle = 'rgba(47,92,103,0.18)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(20, y + rh - 3); ctx.lineTo(w - 20, y + rh - 3); ctx.stroke();
    });
    // tide curve mini-chart
    const gx = 22, gy = 326, gw = w - 44, gh = 46;
    ctx.fillStyle = 'rgba(121,207,201,0.22)'; roundRect(ctx, gx, gy - 6, gw, gh + 4, 7); ctx.fill();
    ctx.strokeStyle = '#3b9db4'; ctx.lineWidth = 3; ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const x = gx + 6 + (gw - 12) * i / 40;
      const y = gy + gh * 0.5 + Math.sin(i / 40 * TAU * 1.02 - 0.7) * 15;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = '#e35d4b'; ctx.beginPath(); ctx.arc(gx + 6 + (gw - 12) * 0.28, gy + gh * 0.5 + Math.sin(0.28 * TAU * 1.02 - 0.7) * 15, 5, 0, TAU); ctx.fill();
    // note
    ctx.textAlign = 'left'; ctx.font = '600 16px ' + FONTS.hand; ctx.fillStyle = '#2f5c67'; ctx.fillText('出船 6:00  /  ' + note, 20, h - 26);
    // tape
    ctx.fillStyle = 'rgba(244,214,140,0.72)'; ctx.save(); ctx.translate(w / 2, 8); ctx.rotate(0.03); ctx.fillRect(-30, -8, 60, 16); ctx.restore();
    ctx.restore();
  };
}

function drawPhoto(o = {}) {
  const { caption = '大物! 42cm', date = '12.08', coat = '#f4c646', fishCol = '#7cc6cb', bg = '#cdeff0' } = o;
  return (ctx, w, h) => {
    ctx.save();
    // polaroid card
    ctx.shadowColor = 'rgba(20,50,60,0.25)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    roundRect(ctx, 2, 2, w - 4, h - 4, 8); ctx.fillStyle = '#fcf9f0'; ctx.fill();
    ctx.shadowColor = 'transparent';
    const ix = 16, iy = 16, iw = w - 32, ih = h - 84;
    ctx.save(); roundRect(ctx, ix, iy, iw, ih, 4); ctx.clip();
    // sky & sea
    const sky = ctx.createLinearGradient(0, iy, 0, iy + ih);
    sky.addColorStop(0, bg); sky.addColorStop(0.6, '#f6f0d8'); sky.addColorStop(1, '#e9f3e4');
    ctx.fillStyle = sky; ctx.fillRect(ix, iy, iw, ih);
    ctx.fillStyle = '#ffd98a'; ctx.beginPath(); ctx.arc(ix + iw * 0.8, iy + ih * 0.22, 22, 0, TAU); ctx.fill();
    ctx.fillStyle = '#7fcfcd'; ctx.fillRect(ix, iy + ih * 0.56, iw, ih * 0.44);
    ctx.fillStyle = '#a7e3da'; ctx.fillRect(ix, iy + ih * 0.56, iw, 8);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) { const yy = iy + ih * (0.66 + i * 0.08); ctx.beginPath(); ctx.moveTo(ix + 14 + i * 9, yy); ctx.quadraticCurveTo(ix + 40 + i * 9, yy - 6, ix + 66 + i * 9, yy); ctx.stroke(); }
    // fisherman
    const px = ix + iw * 0.44, py = iy + ih * 0.64;
    // body / raincoat
    ctx.fillStyle = coat;
    ctx.beginPath(); ctx.moveTo(px - 34, py + 66); ctx.quadraticCurveTo(px - 42, py - 4, px - 24, py - 30); ctx.lineTo(px + 24, py - 30); ctx.quadraticCurveTo(px + 44, py - 2, px + 36, py + 66); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(180,130,30,0.25)'; ctx.fillRect(px - 36, py + 30, 72, 7);
    // head
    ctx.fillStyle = '#f6d2ab'; ctx.beginPath(); ctx.arc(px + 2, py - 54, 25, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2b4a54'; ctx.beginPath(); ctx.arc(px + 2, py - 62, 26, Math.PI * 1.02, Math.PI * 1.98); ctx.closePath(); ctx.fill();
    ctx.fillRect(px - 26, py - 64, 56, 10);
    ctx.fillStyle = '#24404a'; ctx.beginPath(); ctx.ellipse(px - 8, py - 52, 3.4, 4.4, 0, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.ellipse(px + 14, py - 52, 3.4, 4.4, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#b0603f'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(px + 3, py - 43, 9, 0.15, Math.PI - 0.15); ctx.stroke();
    ctx.fillStyle = 'rgba(240,120,90,0.35)'; ctx.beginPath(); ctx.arc(px - 15, py - 44, 6, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(px + 21, py - 44, 6, 0, TAU); ctx.fill();
    // arms holding the catch
    ctx.strokeStyle = coat; ctx.lineWidth = 17; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px - 28, py - 14); ctx.quadraticCurveTo(px - 54, py + 10, px - 34, py + 30); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px + 28, py - 14); ctx.quadraticCurveTo(px + 58, py + 8, px + 42, py + 28); ctx.stroke();
    // the big fish
    ctx.save(); ctx.translate(px + 16, py + 8); ctx.rotate(-0.22);
    ctx.fillStyle = '#356f7c'; ctx.beginPath(); ctx.ellipse(26, 18, 42, 26, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = fishCol; ctx.beginPath(); ctx.ellipse(30, 16, 40, 22, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f7f1df'; ctx.beginPath(); ctx.ellipse(32, 26, 33, 11, 0.03, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3b8d99'; ctx.beginPath(); ctx.moveTo(68, 16); ctx.lineTo(92, 0); ctx.lineTo(86, 18); ctx.lineTo(93, 34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f07a55'; ctx.beginPath(); ctx.moveTo(30, -6); ctx.lineTo(52, -20); ctx.lineTo(48, 0); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(22, 34); ctx.lineTo(34, 46); ctx.lineTo(38, 32); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff8e8'; ctx.beginPath(); ctx.arc(8, 10, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = '#173f4a'; ctx.beginPath(); ctx.arc(8, 10, 3.6, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2.5; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(30 + i * 9, 16, 12, -0.9, 0.6); ctx.stroke(); }
    ctx.restore();
    // sparkles
    ctx.fillStyle = '#fff8e8';
    for (const [sx, sy, ss] of [[ix + iw * 0.2, iy + ih * 0.25, 9], [ix + iw * 0.58, iy + ih * 0.16, 7], [ix + iw * 0.86, iy + ih * 0.42, 6]]) {
      ctx.beginPath(); ctx.moveTo(sx, sy - ss); ctx.lineTo(sx + ss * 0.3, sy - ss * 0.3); ctx.lineTo(sx + ss, sy); ctx.lineTo(sx + ss * 0.3, sy + ss * 0.3); ctx.lineTo(sx, sy + ss); ctx.lineTo(sx - ss * 0.3, sy + ss * 0.3); ctx.lineTo(sx - ss, sy); ctx.lineTo(sx - ss * 0.3, sy - ss * 0.3); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // border of photo
    roundRect(ctx, ix, iy, iw, ih, 4); ctx.strokeStyle = 'rgba(60,85,85,0.25)'; ctx.lineWidth = 2; ctx.stroke();
    // caption + date
    ctx.fillStyle = '#173f4a'; ctx.font = '700 30px ' + FONTS.hand; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(caption, 18, h - 42);
    ctx.font = '600 15px ' + FONTS.hand; ctx.fillStyle = '#5b7b80'; ctx.textAlign = 'right'; ctx.fillText(date, w - 18, h - 30);
    // tape tab
    ctx.fillStyle = 'rgba(244,214,140,0.78)'; ctx.save(); ctx.translate(w / 2, 6); ctx.rotate(-0.04); ctx.fillRect(-30, -9, 60, 18); ctx.restore();
    ctx.restore();
  };
}

function drawOmamori() {
  return (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    // cord loop at top
    ctx.strokeStyle = '#e35d4b'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(w / 2, 8); ctx.quadraticCurveTo(w / 2 + 18, 22, w / 2, 44); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w / 2, 8); ctx.quadraticCurveTo(w / 2 - 18, 22, w / 2, 44); ctx.stroke();
    // knot + bead
    ctx.fillStyle = '#f5c15b'; ctx.beginPath(); ctx.arc(w / 2, 46, 8, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#b5653f'; ctx.lineWidth = 2; ctx.stroke();
    // pouch
    const px = 22, py = 54, pw = w - 44, ph = h - 118;
    const pg = ctx.createLinearGradient(px, py, px + pw, py + ph);
    pg.addColorStop(0, '#f6d98f'); pg.addColorStop(0.5, '#e8b95e'); pg.addColorStop(1, '#cf9a45');
    roundRect(ctx, px, py, pw, ph, 10); ctx.fillStyle = pg; ctx.fill();
    ctx.strokeStyle = '#b5513a'; ctx.lineWidth = 5; ctx.stroke();
    // brocade pattern
    ctx.fillStyle = 'rgba(255,247,220,0.55)';
    for (let gy = py + 16; gy < py + ph - 10; gy += 22) for (let gx = px + 14; gx < px + pw - 8; gx += 22) {
      ctx.beginPath(); ctx.moveTo(gx, gy - 5); ctx.lineTo(gx + 5, gy); ctx.lineTo(gx, gy + 5); ctx.lineTo(gx - 5, gy); ctx.closePath(); ctx.fill();
    }
    // center cartouche
    roundRect(ctx, px + 12, py + 18, pw - 24, ph - 36, 6); ctx.fillStyle = 'rgba(255,248,225,0.86)'; ctx.fill();
    ctx.strokeStyle = '#cf5c43'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#173f4a'; ctx.font = '700 34px ' + FONTS.serif; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const chars = ['海', '上', '安', '全'];
    chars.forEach((ch, i) => ctx.fillText(ch, w / 2, py + 48 + i * 40));
    // coral cords at bottom
    ctx.strokeStyle = '#e35d4b'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (const dx of [-10, 0, 10]) { ctx.beginPath(); ctx.moveTo(w / 2 + dx * 0.5, py + ph); ctx.quadraticCurveTo(w / 2 + dx, py + ph + 14, w / 2 + dx * 1.5, py + ph + 30); ctx.stroke(); }
    ctx.fillStyle = '#f5c15b'; ctx.beginPath(); ctx.arc(w / 2, py + ph + 6, 7, 0, TAU); ctx.fill();
    ctx.restore();
  };
}

function drawNote(o = {}) {
  const { lines = ['メモ'], color = '#fff0a8', tilt = -0.04, tape = true } = o;
  return (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2); ctx.rotate(tilt); ctx.translate(-w / 2, -h / 2);
    ctx.shadowColor = 'rgba(20,50,60,0.22)'; ctx.shadowBlur = 7; ctx.shadowOffsetY = 3;
    ctx.fillStyle = color; ctx.fillRect(10, 12, w - 20, h - 24);
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(47,92,103,0.22)'; ctx.lineWidth = 2;
    for (let y = 48; y < h - 20; y += 30) { ctx.beginPath(); ctx.moveTo(20, y); ctx.lineTo(w - 20, y); ctx.stroke(); }
    if (tape) { ctx.fillStyle = 'rgba(244,214,140,0.8)'; ctx.fillRect(w / 2 - 26, 4, 52, 16); }
    ctx.fillStyle = '#173f4a'; ctx.font = '700 27px ' + FONTS.hand; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lines.forEach((ln, i) => ctx.fillText(ln, w / 2, 40 + i * 32));
    ctx.restore();
  };
}

function drawMenu() {
  return (ctx, w, h) => {
    ctx.save();
    roundRect(ctx, 3, 3, w - 6, h - 6, 10); ctx.fillStyle = '#f6efdb'; ctx.fill();
    ctx.strokeStyle = '#b98a5d'; ctx.lineWidth = 7; ctx.stroke();
    roundRect(ctx, 14, 14, w - 28, h - 28, 6); ctx.strokeStyle = 'rgba(47,92,103,0.4)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#3b9db4'; roundRect(ctx, 22, 22, w - 44, 58, 8); ctx.fill();
    ctx.fillStyle = '#fff8e8'; ctx.font = '700 34px ' + FONTS.serif; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('汐風 ご案内', w / 2, 52);
    ctx.fillStyle = '#173f4a'; ctx.font = '700 23px ' + FONTS.serif; ctx.textAlign = 'left';
    const rows = [['乗合半日', '5,000円'], ['貸切 4時間', '38,000円'], ['貸切 1日', '65,000円'], ['出船時間', '6:00 / 12:30'], ['釣り物', 'アジ・真鯛・根魚']];
    rows.forEach((r, i) => {
      const y = 112 + i * 42;
      ctx.fillStyle = '#173f4a'; ctx.font = '700 21px ' + FONTS.sans; ctx.fillText(r[0], 28, y);
      ctx.textAlign = 'right'; ctx.fillStyle = '#cf5c43'; ctx.font = '700 22px ' + FONTS.sans; ctx.fillText(r[1], w - 28, y);
      ctx.textAlign = 'left';
      ctx.strokeStyle = 'rgba(47,92,103,0.22)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(26, y + 20); ctx.lineTo(w - 26, y + 20); ctx.stroke();
    });
    ctx.fillStyle = '#2f5c67'; ctx.font = '600 18px ' + FONTS.hand; ctx.textAlign = 'center';
    ctx.fillText('初心者歓迎! 手ぶらでOK', w / 2, h - 34);
    ctx.restore();
  };
}

function drawCharterPlate() {
  return (ctx, w, h) => {
    ctx.save();
    roundRect(ctx, 4, 4, w - 8, h - 8, 12); ctx.fillStyle = '#fff8e8'; ctx.fill();
    ctx.strokeStyle = '#3b9db4'; ctx.lineWidth = 6; ctx.stroke();
    roundRect(ctx, 13, 13, w - 26, h - 26, 7); ctx.strokeStyle = 'rgba(240,122,85,0.8)'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#3b9db4'; roundRect(ctx, 22, 22, 78, h - 44, 8); ctx.fill();
    ctx.fillStyle = '#fff8e8'; ctx.font = '700 40px ' + FONTS.serif; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('汐', 61, h / 2 - 2);
    ctx.textAlign = 'left'; ctx.fillStyle = '#173f4a'; ctx.font = '700 33px ' + FONTS.serif; ctx.fillText('遊漁船 汐風', 114, h * 0.40);
    ctx.font = '700 17px ' + FONTS.sans; ctx.fillStyle = '#2f6b78'; ctx.fillText('長崎県知事登録 遊漁船 第 2847 号', 116, h * 0.70);
    ctx.restore();
  };
}

function registerAtlas(reg) {
  // --- names on hulls (port & starboard share one texture) ---
  reg('a_name', 480, 120, drawName('潮見丸', { size: 92, accent: P.coral }));
  reg('b_name', 600, 144, drawName('第八潮見丸', { size: 92, accent: P.aquaDeep }));
  reg('c_name', 420, 114, drawName('汐風', { size: 92, accent: P.aquaDeep }));
  reg('d_name', 400, 104, drawName('白波', { size: 82, accent: P.coral }));
  // --- stern names ---
  reg('a_stern', 400, 122, drawName('潮見丸', { size: 78, accent: P.coral, sub: '潮見港' }));
  reg('b_stern', 520, 140, drawName('第八潮見丸', { size: 84, accent: P.aquaDeep, sub: '潮見港' }));
  reg('c_stern', 400, 118, drawName('汐風', { size: 80, accent: P.aquaDeep, sub: 'SHIOMI  ·  CHARTER' }));
  reg('d_stern', 360, 104, drawName('白波', { size: 72, accent: P.coral, sub: '潮見港' }));
  // --- registration numbers ---
  reg('a_reg', 340, 70, drawReg('SM-2847', { size: 46 }));
  reg('b_reg', 340, 70, drawReg('SM-3102', { size: 46, color: '#2d7d8a' }));
  reg('c_reg', 340, 70, drawReg('SM-1180', { size: 46, color: '#2d7d8a' }));
  reg('d_reg', 340, 70, drawReg('SM-0457', { size: 46 }));
  // --- cabin licence plates ---
  reg('a_plate', 380, 92, drawPlate({ line1: '潮見港 登録 SM-2847', line2: '長崎県 漁船検査済', badge: '漁', accent: '#3b9db4' }));
  reg('b_plate', 380, 92, drawPlate({ line1: '潮見港 登録 SM-3102', line2: '長崎県 漁船検査済', badge: '漁', accent: '#3b9db4' }));
  reg('c_plate', 380, 92, drawPlate({ line1: '潮見港 登録 SM-1180', line2: '長崎県 遊漁船検査済', badge: '遊', accent: '#e88a5c' }));
  reg('c_charter', 400, 100, drawCharterPlate());
  reg('d_plate', 380, 92, drawPlate({ line1: '潮見港 登録 SM-0457', line2: '長崎県 漁船検査済', badge: '漁', accent: '#e88a5c' }));
  // --- flags ---
  reg('a_flag', 360, 240, drawFlag('A'));
  reg('b_flag', 420, 280, drawFlag('B'));
  reg('c_flag', 380, 240, drawFlag('C'));
  reg('d_flag', 300, 180, drawFlag('D'));
  // --- screens ---
  reg('a_radar', 280, 244, drawRadar({ range: '2.0nm', seed: 2 }));
  reg('a_fish', 260, 204, drawFishFinder({ temp: '18.6', depth: '28.4', seed: 2 }));
  reg('b_radar', 280, 244, drawRadar({ range: '3.0nm', seed: 5 }));
  reg('b_fish', 260, 204, drawFishFinder({ temp: '17.9', depth: '41.2', seed: 5, mode: 'BOTTOM' }));
  reg('c_radar', 280, 244, drawRadar({ range: '5.0nm', seed: 8 }));
  reg('c_fish', 260, 204, drawFishFinder({ temp: '19.2', depth: '33.6', seed: 8 }));
  reg('d_fish', 260, 204, drawFishFinder({ temp: '19.0', depth: '12.8', seed: 12, mode: 'SHALLOW' }));
  // --- paper goods ---
  reg('a_chart', 330, 400, drawChart({ note: 'アジ多数!', seed: 1 }));
  reg('b_chart', 330, 400, drawChart({ title: '潮見港 漁場図', note: '底荒れ注意', seed: 3 }));
  reg('c_chart', 330, 400, drawChart({ title: '潮見港 周辺海図', note: '真鯛ポイント', seed: 6 }));
  reg('d_chart', 330, 400, drawChart({ title: '潮見港 湾内図', note: 'カサゴ', seed: 9 }));
  reg('a_tide', 280, 370, drawTide({ date: '12月14日 (土)', next: 1, note: '風 3m  波 0.4m' }));
  reg('b_tide', 280, 370, drawTide({ date: '12月14日 (土)', next: 2, note: '風 4m  波 0.6m' }));
  reg('c_tide', 280, 370, drawTide({ date: '12月14日 (土)', next: 1, note: '風 2m  波 0.3m' }));
  reg('a_photo', 260, 300, drawPhoto({ caption: '大物! 42cm', date: '12.08', coat: '#f4c646', fishCol: '#7cc6cb' }));
  reg('b_photo', 260, 300, drawPhoto({ caption: '大漁!! 48cm', date: '11.23', coat: '#f4c646', fishCol: '#9bc7a8', bg: '#c5e9ee' }));
  reg('c_photo', 260, 300, drawPhoto({ caption: '真鯛 57cm', date: '12.01', coat: '#f08a5a', fishCol: '#f2b0a0', bg: '#d4f0ec' }));
  reg('d_photo', 260, 300, drawPhoto({ caption: 'はじめての大物', date: '12.10', coat: '#8fd3cf', fishCol: '#8ecbd0', bg: '#d6f1ea' }));
  reg('omamori', 150, 250, drawOmamori());
  reg('c_menu', 260, 340, drawMenu());
  reg('a_note', 200, 150, drawNote({ lines: ['網点検!', 'ロープ新調'], color: '#fff0a8', tilt: -0.05 }));
  reg('b_note', 200, 150, drawNote({ lines: ['大漁祈願', '安全第一'], color: '#d9f2e4', tilt: 0.04 }));
  reg('c_note', 200, 150, drawNote({ lines: ['予約 3名', '6:00 出船'], color: '#ffe9d2', tilt: -0.04 }));
}

function createAtlas() {
  const items = [];
  const reg = (name, w, h, draw) => items.push({ name, w, h, draw });
  registerAtlas(reg);
  const pad = 6;
  const sorted = items.slice().sort((a, b) => (b.h - a.h) || (b.w - a.w));
  let x = pad, y = pad, rowH = 0;
  for (const it of sorted) {
    if (x + it.w + pad > ATLAS) { x = pad; y += rowH + pad; rowH = 0; }
    it.x = x; it.y = y; x += it.w + pad; rowH = Math.max(rowH, it.h);
  }
  const used = y + rowH;
  if (used > ATLAS) console.warn('[boats] atlas overflow: ' + used + 'px');
  const uv = {};
  for (const it of sorted) uv[it.name] = { u0: it.x / ATLAS, u1: (it.x + it.w) / ATLAS, v0: 1 - (it.y + it.h) / ATLAS, v1: 1 - it.y / ATLAS };
  const tex = makeCanvasTexture(ATLAS, ATLAS, (ctx) => {
    ctx.clearRect(0, 0, ATLAS, ATLAS);
    for (const it of sorted) {
      ctx.save(); ctx.translate(it.x, it.y);
      ctx.beginPath(); ctx.rect(0, 0, it.w, it.h); ctx.clip();
      it.draw(ctx, it.w, it.h);
      ctx.restore();
    }
  }, { wrap: false, anisotropy: 8 });
  return { tex, uv, used };
}

/* ============================================================================
 *  HULL, DECK & CARPENTRY HELPERS
 * ========================================================================== */

/** Hull parametric definition: u=0 stern .. u=1 bow, v=0 sheer .. v=1 keel. */
function makeHull(o) {
  const L = o.L, beam = o.beam, half = beam / 2;
  const sternHalf = o.sternHalf ?? 0.80;
  const bowStart = o.bowStart ?? 0.42;
  const bowPow = o.bowPow ?? 2.2;
  const bowExp = o.bowExp ?? 0.6;
  const sheer = o.sheer ?? 0.54, bowRise = o.bowRise ?? 0.20, sternRise = o.sternRise ?? 0;
  const keel = o.keel ?? -0.34, keelRise = o.keelRise ?? 0.36;
  const plan = (u) => {
    const s = clamp((u - bowStart) / (1 - bowStart), 0, 1);
    const bow = Math.pow(Math.max(0, 1 - Math.pow(s, bowPow)), bowExp);
    const body = sternHalf + (1 - sternHalf) * smoothstep(0, 0.32, u);
    return Math.max(0.026, bow * body);
  };
  const halfAt = (u) => half * plan(u);
  const sheerY = (u) => sheer + bowRise * Math.pow(smoothstep(0.55, 0.985, u), 1.35) + sternRise * (1 - smoothstep(0, 0.22, u));
  const keelY = (u) => keel + keelRise * smoothstep(0.66, 1, u);
  const widthAt = (v) => Math.pow(Math.max(0, 1 - Math.pow(clamp(v, 0, 1), 2.5)), 0.6);
  const sectionY = (u, v) => lerp(sheerY(u), keelY(u), clamp(v, 0, 1));
  const surf = (u, v, side, off = 0) => [side * (halfAt(u) * widthAt(v) + off), sectionY(u, v), -L / 2 + u * L];
  const halfWidthAtY = (u, y) => {
    const v = clamp((sheerY(u) - y) / (sheerY(u) - keelY(u)), 0, 1);
    return halfAt(u) * widthAt(v);
  };
  return { L, beam, half, sheer, keel, plan, halfAt, sheerY, keelY, widthAt, sectionY, surf, halfWidthAtY, zAt: (u) => -L / 2 + u * L };
}

function addHull(toon, H, zones, o = {}) {
  const NU = 20;
  for (const zn of zones) {
    const NV = Math.max(2, Math.round((zn.v1 - zn.v0) * 9));
    for (const side of [1, -1]) {
      const pos = [], idx = [];
      for (let iu = 0; iu <= NU; iu++) {
        const u = iu / NU;
        for (let iv = 0; iv <= NV; iv++) {
          const v = lerp(zn.v0, zn.v1, iv / NV);
          const p = H.surf(u, v, side, 0.0012);
          pos.push(p[0], p[1], p[2]);
        }
      }
      for (let iu = 0; iu < NU; iu++) for (let iv = 0; iv < NV; iv++) {
        const a = iu * (NV + 1) + iv, b = (iu + 1) * (NV + 1) + iv, c = b + 1, d = a + 1;
        if (side > 0) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx); g.computeVertexNormals();
      toon.addRaw(g, zn.c);
    }
  }
  // transom (flat fan at u=0, facing -Z)
  {
    const K = 6, pts = [], idx = [];
    const ptsRing = [];
    for (let k = 0; k <= K; k++) { const p = H.surf(0, k / K, 1, 0.0012); ptsRing.push(p); }
    for (let k = K - 1; k >= 0; k--) { const p = H.surf(0, k / K, -1, 0.0012); ptsRing.push(p); }
    const cz = -H.L / 2, cy = (H.sheerY(0) + H.keelY(0)) / 2;
    pts.push(0, cy, cz);
    for (const p of ptsRing) pts.push(p[0], p[1], p[2]);
    for (let j = 0; j < ptsRing.length - 1; j++) idx.push(0, 1 + j, 2 + j);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setIndex(idx); g.computeVertexNormals();
    toon.addRaw(g, o.transomColor || '#f8f5eb');
  }
}

/** Inner face of the gunwale (so looking into the boat shows a painted bulwark, not a culled hull). */
function addInnerBulwark(toon, H, deckY, color = '#ead9bb') {
  const NU = 18;
  for (const side of [1, -1]) {
    const pos = [], idx = [];
    for (let iu = 0; iu <= NU; iu++) {
      const u = 0.006 + 0.984 * iu / NU;
      const z = H.zAt(u);
      const topY = H.sheerY(u) - 0.004;
      const botY = deckY - 0.012;
      const xt = Math.max(0.004, H.halfAt(u) - 0.012);
      const xb = Math.max(0.004, H.halfWidthAtY(u, deckY) - 0.008);
      pos.push(side * xt, topY, z, side * xb, botY, z);
    }
    for (let iu = 0; iu < NU; iu++) {
      const a = iu * 2, b = a + 1, c = a + 2, d = a + 3;
      if (side > 0) idx.push(a, b, d, a, d, c); else idx.push(a, d, b, a, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    toon.addRaw(g, color);
  }
}

/** Deck plate shaped to the hull at height y. */
function addDeck(toon, H, y, color = '#d9c09a') {
  const shape = new THREE.Shape();
  const N = 22;
  const zAt = (u) => -H.L / 2 + u * H.L * 0.995;
  const wAt = (u) => H.halfWidthAtY(u, y) + 0.006;
  shape.moveTo(0, zAt(0) - 0.004);
  for (let i = 1; i <= N; i++) { const u = i / N; shape.lineTo(wAt(u), zAt(u)); }
  for (let i = N; i >= 0; i--) { const u = i / N; shape.lineTo(-wAt(u), zAt(u)); }
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false, steps: 1, curveSegments: 2 });
  toon.add(g, color, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
  // inner transom board (facing +Z)
  const zs = -H.L / 2 + 0.045;
  const wS = Math.min(1.2, Math.max(0.3, H.halfWidthAtY(0.03, y) - 0.03));
  toon.box(wS * 2, H.sheerY(0) - y + 0.01, 0.035, color, 0, (H.sheerY(0) + y) / 2, zs);
}

/** Varnished cap rail / rub rail following the sheer on both sides. */
function addSheerRail(toon, H, color = '#b98a5d', r = 0.03, yOff = 0.012) {
  for (const side of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const u = 0.012 + 0.972 * i / 12;
      const p = H.surf(u, 0, side, 0.004);
      pts.push([p[0], p[1] + yOff, p[2]]);
    }
    toon.tube(pts, r, color, { segments: 26, radial: 6, tension: 0.35 });
  }
}

/** A painted stripe/streak hugging the hull between two v values. */
function hullStripe(toon, H, side, u, v0, v1, w0, w1, color, off = 0.008) {
  const n = 5; const pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, v = lerp(v0, v1, t), w = lerp(w0, w1, t);
    const du = w / H.L / 2;
    pos.push(...H.surf(u - du, v, side, off), ...H.surf(u + du, v, side, off));
  }
  for (let i = 0; i < n; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; if (side > 0) idx.push(a, b, d, a, d, c); else idx.push(a, d, b, a, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  toon.addRaw(g, color);
}

/** Weathered streak cluster below a scupper. */
function addWeathering(toon, H, list) {
  // list: [{u, side, rust?:true, scupper:true}]
  for (const it of list) {
    const { u, side, rust = true } = it;
    const p = H.surf(u, 0.11, side, 0.012);
    toon.box(0.022, 0.034, 0.10, '#2c4850', p[0], p[1] - 0.012, p[2]);
    const rc = rust ? ['#d29062', '#c57a4e', '#e2a97e'] : ['#c7e2dc', '#b5d8d1'];
    for (let k = 0; k < 3; k++) {
      const uu = clamp(u + (k - 1) * 0.013, 0.02, 0.97);
      const v0 = 0.135, v1 = 0.135 + (0.11 + (k === 1 ? 0.10 : 0)) * (rust ? 1 : 0.8);
      hullStripe(toon, H, side, uu, v0, v1, 0.026 - k * 0.004, 0.012, rc[k % rc.length], 0.0065);
    }
    if (rust) {
      hullStripe(toon, H, side, clamp(u + 0.008, 0.02, 0.97), 0.30, 0.42, 0.03, 0.012, '#dfa176', 0.006);
    }
  }
}

/** Painted wet sheen / salt streaks on the bow and lower topsides. */
function addWetStreaks(toon, H, spots) {
  for (const s of spots) {
    hullStripe(toon, H, s.side, s.u, s.v0, s.v1, s.w || 0.035, 0.012, s.c || '#c9e5df', 0.0062);
  }
}

/* ---------------------------------------------------------------------------
 *  Cabin walls with real openings, exterior frames + sills, glass & warm liners
 * ------------------------------------------------------------------------- */
function addWall(toon, glow, glass, o) {
  const { axis, at, out, u0, u1, y0, y1, thick = 0.055, color = '#f8f5eb', liner = '#f6ebd3', openings = [], frame = '#fbf6ea', frameW = 0.036, linerOn = true } = o;
  const us = [u0, u1], ys = [y0, y1];
  for (const op of openings) { us.push(clamp(op.a, u0, u1), clamp(op.b, u0, u1)); ys.push(clamp(op.ya, y0, y1), clamp(op.yb, y0, y1)); }
  const uniq = (arr) => { const s = arr.map(v => Math.round(v * 1e4) / 1e4).sort((a, b) => a - b); const r = []; for (const v of s) if (!r.length || v - r[r.length - 1] > 0.002) r.push(v); return r; };
  const U = uniq(us), Y = uniq(ys);
  const inOpen = (cu, cy) => openings.some(op => cu > op.a - 1e-4 && cu < op.b + 1e-4 && cy > op.ya - 1e-4 && cy < op.yb + 1e-4);
  const addBox = (cu, cv, du, dv, depth, col, off) => {
    if (axis === 'x') toon.box(du, dv, depth, col, cu, cv, at + off);
    else toon.box(depth, dv, du, col, at + off, cv, cu);
  };
  for (let i = 0; i < U.length - 1; i++) for (let j = 0; j < Y.length - 1; j++) {
    const ua = U[i], ub = U[i + 1], ya = Y[j], yb = Y[j + 1];
    const cu = (ua + ub) / 2, cv = (ya + yb) / 2;
    if (ub - ua < 0.006 || yb - ya < 0.006) continue;
    if (inOpen(cu, cv)) continue;
    addBox(cu, cv, ub - ua + 0.001, yb - ya + 0.001, thick, color, 0);
    if (linerOn) {
      const lx = at - out * (thick / 2 + 0.004);
      if (axis === 'x') glow.plane(ub - ua - 0.002, yb - ya - 0.002, liner, cu, cv, lx);
      else glow.plane(ub - ua - 0.002, yb - ya - 0.002, liner, lx, cv, cu, { rot: [0, Math.PI / 2, 0] });
    }
  }
  for (const op of openings) {
    const a = op.a, b = op.b, ya = op.ya, yb = op.yb, du = b - a, dv = yb - ya, cu = (a + b) / 2, cv = (ya + yb) / 2;
    const fc = op.frame || frame, fw = op.frameW || frameW;
    if (op.glass !== false) {
      const gx = at - out * 0.002;
      if (axis === 'x') glass.plane(du + fw, dv + fw, '#e9fbf8', cu, cv, gx);
      else glass.plane(du + fw, dv + fw, '#e9fbf8', gx, cv, cu, { rot: [0, Math.PI / 2, 0] });
    }
    if (op.frame !== null) {
      const fo = out * (thick / 2 + 0.004), fd = 0.042;
      addBox(cu, yb + fw / 2, du + 2 * fw, fw, fd, fc, fo);
      if (!op.door) addBox(cu, ya - fw / 2, du + 2 * fw, fw, fd, fc, fo);
      addBox(a - fw / 2, cv + (op.door ? -fw / 2 : 0), fw, dv + (op.door ? fw : 0), fd, fc, fo);
      addBox(b + fw / 2, cv + (op.door ? -fw / 2 : 0), fw, dv + (op.door ? fw : 0), fd, fc, fo);
      const mw = op.mw || 0.03;
      const mv = op.mv || 0;
      for (let i = 1; i <= mv; i++) addBox(a + du * i / (mv + 1), cv, mw, dv, fd * 0.92, op.mullion || fc, fo);
      const mh = op.mh || 0;
      for (let i = 1; i <= mh; i++) addBox(cu, ya + dv * i / (mh + 1), du, 0.026, fd * 0.92, op.mullion || fc, fo);
      if (op.sill && !op.door) addBox(cu, ya - fw * 1.12, du + 2 * fw + 0.035, 0.03, 0.085, op.sillColor || '#c59a68', out * (thick / 2 + 0.028));
    }
  }
}

/** Wood plank floor on the unlit interior batch. */
function addFloor(glow, x0, x1, z0, z1, y, colors = ['#c39a6b', '#b78d60'], o = {}) {
  const pw = o.plank || 0.115;
  const n = Math.max(1, Math.round((x1 - x0) / pw));
  for (let i = 0; i < n; i++) {
    const a = x0 + (x1 - x0) * i / n, b = x0 + (x1 - x0) * (i + 1) / n;
    glow.plane(b - a - 0.004, z1 - z0, colors[i % colors.length], (a + b) / 2, y, (z0 + z1) / 2, { rot: [-Math.PI / 2, 0, 0] });
  }
}

/* ============================================================================
 *  DECK HARDWARE & CLUTTER
 * ========================================================================== */

function addWheel(toon, x, y, z, o = {}) {
  const R = o.r || 0.17, a = o.tilt ?? 0.42, yaw = o.yaw || 0;
  const rim = o.rim || '#b98a5d', spokeC = o.spoke || '#d6b98c', hub = o.hub || '#d6a653';
  const rx = Math.PI + a;
  const M = new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, yaw, 0, 'XYZ')), V3(1, 1, 1));
  toon.torus(R, 0.023, rim, x, y, z, { rot: [rx, yaw, 0], tubularSeg: 8, radialSeg: 24 });
  // outer rim highlight ring
  toon.torus(R + 0.004, 0.008, spokeC, x, y, z, { rot: [rx, yaw, 0], tubularSeg: 6, radialSeg: 22 });
  const n = o.spokes || 6;
  for (let i = 0; i < n; i++) {
    const ph = i * TAU / n + 0.25;
    const p0 = V3(Math.cos(ph) * 0.045, Math.sin(ph) * 0.045, 0).applyMatrix4(M);
    const p1 = V3(Math.cos(ph) * (R - 0.012), Math.sin(ph) * (R - 0.012), 0).applyMatrix4(M);
    toon.cylBetween([p0.x, p0.y, p0.z], [p1.x, p1.y, p1.z], 0.012, 0.016, spokeC, { seg: 6 });
  }
  // hub + axle
  toon.sphere(0.055, hub, x, y, z, { scale: [1, 1, 0.55], rot: [rx, yaw, 0], seg: 12 });
  const pA = V3(0, 0, -0.04).applyMatrix4(M), pB = V3(0, 0, 0.085).applyMatrix4(M);
  toon.cylBetween([pA.x, pA.y, pA.z], [pB.x, pB.y, pB.z], 0.026, 0.03, '#8c6a48', { seg: 8 });
  // spinner knob on the rim
  if (o.knob !== false) {
    const kp = V3(Math.cos(-0.62) * R, Math.sin(-0.62) * R, 0.055).applyMatrix4(M);
    toon.sphere(0.03, o.knobColor || '#f1e8d2', kp.x, kp.y, kp.z, { seg: 10 });
  }
}

function addTireFender(toon, x, y, z, o = {}) {
  const r = o.r || 0.14, tube = o.tube || 0.052;
  const col = o.color || '#33525b';
  const hangTop = o.hangTop ?? 0.55;
  // torus facing sideways (axis X)
  toon.torus(r, tube, col, x, y, z, { rot: [0, Math.PI / 2, 0], tubularSeg: 8, radialSeg: 18 });
  // scuffed tread band (slightly lighter, outer ring)
  toon.torus(r, tube * 0.36, o.band || '#5d7a80', x + (o.outSide || 1) * tube * 0.72, y, z, { rot: [0, Math.PI / 2, 0], tubularSeg: 6, radialSeg: 18 });
  // hanging rope(s)
  const rx = x + (o.ropeX ?? 0.0);
  toon.cylBetween([rx, y + r + 0.01, z - 0.05], [rx, hangTop, z - 0.055], 0.016, 0.018, o.rope || '#e6d6b4', { seg: 6 });
  toon.cylBetween([rx, y + r + 0.01, z + 0.05], [rx, hangTop, z + 0.05], 0.016, 0.018, o.rope || '#e6d6b4', { seg: 6 });
  toon.sphere(0.032, o.rope || '#e6d6b4', rx, y + r + 0.012, z - 0.05, { seg: 8 });
  toon.sphere(0.032, o.rope || '#e6d6b4', rx, y + r + 0.012, z + 0.05, { seg: 8 });
}

/** Life ring, orange with four cream bands + grab line. facing: '+x' | '-x' | '+z' | '-z' | 'flat'. */
function addLifeRing(toon, x, y, z, o = {}) {
  const R = o.r || 0.16, tube = o.tube || 0.048;
  const facing = o.facing || '+x';
  const baseRot = facing === '+x' ? [0, Math.PI / 2, 0] : facing === '-x' ? [0, Math.PI / 2, 0] : facing === '+z' || facing === '-z' ? [0, 0, 0] : [Math.PI / 2, 0, 0];
  const c1 = o.color || '#f28a54', c2 = '#fff7e6';
  toon.torus(R, tube, c1, x, y, z, { rot: baseRot, tubularSeg: 8, radialSeg: 22 });
  for (let i = 0; i < 4; i++) {
    const ang = i * Math.PI / 2 + Math.PI / 4 + (o.bandOff || 0);
    const rx = baseRot[0], ry = baseRot[1], rz = baseRot[2] + ang;
    toon.torus(R, tube * 1.04, c2, x, y, z, { rot: [rx, ry, rz], arc: 0.42, tubularSeg: 7, radialSeg: 5 });
  }
  // grab rope ring just outside
  toon.torus(R + tube + 0.012, 0.011, o.rope || '#efe0bf', x, y, z, { rot: baseRot, tubularSeg: 6, radialSeg: 16 });
  if (o.bracket) {
    // small hook/bracket at top of ring
    const top = facing === 'flat' ? [x, y + 0.015, z - R] : [x, y + R + 0.045, z];
    toon.box(0.06, 0.06, 0.04, '#d6a653', top[0], top[1], top[2]);
  }
}

function addCleat(toon, x, y, z, o = {}) {
  const c = o.color || '#e8e2d0', along = o.along || 'z';
  toon.rbox(0.11, 0.022, 0.17, 0.01, c, x, y + 0.012, z, o.ry || 0);
  toon.cyl(0.03, 0.036, 0.075, c, x, y + 0.06, z, { seg: 8 });
  if (along === 'z') toon.cyl(0.026, 0.026, 0.24, c, x, y + 0.095, z, { seg: 8, rot: [Math.PI / 2, 0, 0] });
  else toon.cyl(0.026, 0.026, 0.24, c, x, y + 0.095, z, { seg: 8, rot: [0, 0, Math.PI / 2] });
  toon.sphere(0.032, c, x, y + 0.095, z + (along === 'z' ? 0.12 : 0), { seg: 8 });
}

function addAntenna(toon, x, y0, z, h, o = {}) {
  const lean = o.lean || [0, 0];
  const c = o.color || '#fbf7ea';
  const top = [x + lean[0], y0 + h, z + lean[1]];
  toon.cylBetween([x, y0, z], top, 0.006, 0.018, c, { seg: 6 });
  toon.sphere(0.02, o.tip || '#f2b24c', top[0], top[1], top[2], { seg: 8 });
  if (o.base !== false) {
    toon.cyl(0.035, 0.045, 0.10, '#dfd8c5', x, y0 + 0.05, z, { seg: 8 });
    toon.cyl(0.052, 0.052, 0.025, o.baseColor || '#3b9db4', x, y0 + 0.075, z, { seg: 10 });
  }
}

function addRadarDome(toon, x, yBase, z, r, o = {}) {
  const h = o.h || r * 0.75;
  const body = o.color || '#fbf8ee';
  const seam = o.seam || '#3b9db4';
  toon.cyl(r * 0.62, r * 0.78, h * 0.42, '#e9e3d2', x, yBase + h * 0.21, z, { seg: 16 });
  toon.cyl(r * 0.96, r * 1.03, h * 0.22, seam, x, yBase + h * 0.48, z, { seg: 18 });
  toon.hemisphere(r, body, x, yBase + h * 0.55, z, { seg: 20, rings: 9, scale: [1, 0.86, 1] });
  toon.torus(r * 0.5, r * 0.07, '#fffdf6', x, yBase + h * 0.55 + r * 0.83, z, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 16 });
  toon.sphere(r * 0.16, o.nub || '#e6dfcf', x, yBase + h * 0.55 + r * 0.92, z, { seg: 10 });
}

function addCoil(toon, x, y, z, o = {}) {
  const r = o.r || 0.15, ropeR = o.ropeR || 0.024, turns = o.turns || 3;
  const c = o.color || '#efe1c0', c2 = o.color2 || '#d9c39a';
  for (let i = 0; i < turns; i++) {
    const rr = r - i * ropeR * 1.55;
    toon.torus(rr, ropeR, i % 2 ? c2 : c, x + (i % 2 ? 0.012 : -0.008), y + ropeR + i * ropeR * 1.7, z + (i % 2 ? -0.006 : 0.006), { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 20, scale: [1, 0.92, 1] });
  }
  if (o.tail !== false) toon.tube([[x + r * 0.7, y + ropeR, z + r * 0.3], [x + r * 1.25, y + ropeR * 0.9, z + r * 0.7], [x + r * 1.5, y + ropeR * 0.8, z + r * 1.05]], ropeR * 0.9, c, { segments: 10, radial: 5 });
}

function addFish(toon, x, y, z, len, ry, o = {}) {
  const c = o.color || '#b9dfe2', back = o.back || '#4f98a4', fin = o.fin || '#f08a5c';
  const m = new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V3(1, 1, 1));
  const pts = (a) => { const p = V3(a[0], a[1], a[2]).applyMatrix4(m); return [p.x, p.y, p.z]; };
  const g1 = new THREE.SphereGeometry(len * 0.5, 10, 7);
  toon.add(g1, c, { pos: [x, y, z], rot: [0, ry, 0], scale: [0.32, 0.58, 1] });
  toon.add(new THREE.SphereGeometry(len * 0.5, 10, 7), back, { pos: pts([0.006, len * 0.13, 0]), rot: [0, ry, 0], scale: [0.22, 0.36, 0.94] });
  const tail = pts([0, 0, -len * 0.52]);
  toon.cone(len * 0.17, len * 0.32, fin, tail[0], tail[1], tail[2], { rot: [-Math.PI / 2 + 0.0, ry, 0], seg: 6, scale: [1, 1, 0.36] });
  // eye
  const ep = pts([len * 0.12, len * 0.07, len * 0.34]);
  toon.sphere(len * 0.045, '#173f4a', ep[0], ep[1], ep[2], { seg: 6 });
}

function addFishCrate(toon, x, y, z, ry, o = {}) {
  const w = o.w || 0.36, h = o.h || 0.20, d = o.d || 0.27;
  const col = o.color || '#4b96c2', colD = o.color2 || '#35789f';
  const m = new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V3(1, 1, 1));
  const P = (a) => { const p = V3(a[0], a[1], a[2]).applyMatrix4(m); return [p.x, p.y, p.z]; };
  const B = (bw, bh, bd, c, lx, ly, lz) => { const p = P([lx, ly, lz]); toon.box(bw, bh, bd, c, p[0], p[1], p[2], ry); };
  // bottom + four walls
  B(w, 0.03, d, colD, 0, 0.035, 0);
  B(w, h * 0.72, 0.028, col, 0, 0.03 + h * 0.36, d / 2 - 0.014); B(w, h * 0.72, 0.028, col, 0, 0.03 + h * 0.36, -d / 2 + 0.014);
  B(0.028, h * 0.72, d, col, w / 2 - 0.014, 0.03 + h * 0.36, 0); B(0.028, h * 0.72, d, col, -w / 2 + 0.014, 0.03 + h * 0.36, 0);
  // top rim
  B(w + 0.02, 0.034, 0.036, colD, 0, 0.03 + h * 0.76, d / 2 - 0.012); B(w + 0.02, 0.034, 0.036, colD, 0, 0.03 + h * 0.76, -d / 2 + 0.012);
  B(0.036, 0.034, d + 0.02, colD, w / 2 - 0.012, 0.03 + h * 0.76, 0); B(0.036, 0.034, d + 0.02, colD, -w / 2 + 0.012, 0.03 + h * 0.76, 0);
  // side slats + handle holes
  for (const s of [-1, 1]) {
    B(0.012, 0.026, d - 0.05, mix(col, '#fff8ea', 0.35), s * (w / 2 - 0.002), 0.075, 0);
    B(w - 0.08, 0.016, 0.014, '#2d6584', 0, 0.03 + h * 0.58, s * (d / 2 + 0.008));
  }
  // ice + catch spilling over the rim
  const iceY = 0.03 + h * 0.72;
  for (let i = 0; i < 5; i++) { const p = P([(i % 3 - 1) * w * 0.27, iceY + 0.02, ((i * 7) % 5 - 2) * d * 0.13]); toon.sphere(0.06, i % 2 ? '#f6fbf7' : '#d9f1ef', p[0], p[1], p[2], { seg: 8, scale: [1, 0.45, 0.8] }); }
  const n = o.fishN ?? 3;
  for (let i = 0; i < n; i++) {
    const p = P([(i - (n - 1) / 2) * w * 0.27, iceY + 0.075 + (i % 2) * 0.015, (i % 2 ? 0.03 : -0.025)]);
    addFish(toon, p[0], p[1], p[2], o.fishLen || 0.24, ry + (i - 1) * 0.42, { color: o.fishColor || '#bfe2e4', back: o.fishBack || '#4f98a4', fin: o.fishFin || '#f08a5c' });
  }
}

function addStyroBox(toon, x, y, z, ry, o = {}) {
  const w = o.w || 0.42, h = o.h || 0.19, d = o.d || 0.3;
  const c = o.color || '#f9f7ef';
  const m = new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V3(1, 1, 1));
  const P = (a) => { const p = V3(a[0], a[1], a[2]).applyMatrix4(m); return [p.x, p.y, p.z]; };
  const B = (bw, bh, bd, col, lx, ly, lz) => { const p = P([lx, ly, lz]); toon.box(bw, bh, bd, col, p[0], p[1], p[2], ry); };
  B(w, h, d, c, 0, h / 2 + 0.01, 0);
  B(w + 0.025, 0.05, d + 0.025, '#f2efe4', 0, h + 0.01, 0);
  B(w + 0.03, 0.018, 0.05, '#4b96c2', 0, h * 0.62, d / 2 + 0.008);
  B(0.07, 0.05, 0.012, '#4b96c2', w * 0.26, h * 0.62, d / 2 + 0.014);
  // strap
  const a = P([-w * 0.2, 0, -d / 2 - 0.012]), b = P([-w * 0.2, 0, d / 2 + 0.012]);
  toon.cylBetween([a[0], 0.012, a[2]], [b[0], 0.012, b[2]], 0.016, 0.016, o.strap || '#f4c646', { seg: 5 });
  B(0.032, h + 0.06, 0.012, o.strap || '#f4c646', -w * 0.2, (h + 0.02) / 2, d / 2 + 0.022);
}

function addBucket(toon, x, y, z, o = {}) {
  const r = o.r || 0.085, h = o.h || 0.17, c = o.color || '#8fd3cf';
  toon.cyl(r, r * 0.78, h, c, x, y + h / 2, z, { seg: 14 });
  toon.cyl(r + 0.01, r + 0.01, 0.026, o.rim || '#f6f1e2', x, y + h - 0.004, z, { seg: 14 });
  toon.torus(r * 0.92, 0.009, '#d6d0be', x, y + h - 0.012, z, { rot: [Math.PI / 2, 0, 0], tubularSeg: 5, radialSeg: 14 });
  // handle arc
  toon.torus(r + 0.008, 0.009, '#d6d0be', x, y + h * 0.62, z, { rot: [0, o.handleRot || 0.4, 0], arc: Math.PI, tubularSeg: 5, radialSeg: 12 });
  if (o.rope) toon.torus(r + 0.016, 0.012, '#e8d7b2', x, y + h - 0.02, z, { rot: [Math.PI / 2, 0, 0], tubularSeg: 5, radialSeg: 14 });
}

function addGaff(toon, a, b, o = {}) {
  // pole from a to b, with a hook curling at b
  const A = V3(...a), B = V3(...b);
  const dir = B.clone().sub(A).normalize();
  toon.cylBetween(a, b, 0.016, 0.019, o.pole || '#d8b88d', { seg: 7 });
  toon.cylBetween([A.x, A.y, A.z], [A.x + dir.x * 0.14, A.y + dir.y * 0.14, A.z + dir.z * 0.14], 0.022, 0.022, o.grip || '#3b9db4', { seg: 8 });
  // hook: small torus arc at the tip, hanging sideways
  const hook = new THREE.TorusGeometry(0.06, 0.013, 6, 12, Math.PI * 1.15);
  toon.add(hook, o.hook || '#d9d3c2', { pos: [B.x, B.y, B.z], rot: [0.4, o.rotY || 0.4, Math.PI * 0.9] });
}

function addNetHeap(toon, x, y, z, o = {}) {
  const s = o.scale || 1;
  const cols = o.colors || ['#6f9a90', '#5d8b84', '#86ada0', '#4f827f'];
  const rng = rngFor(o.seed || 7);
  for (let i = 0; i < 5; i++) {
    const ox = (rng() - 0.5) * 0.34 * s, oz = (rng() - 0.5) * 0.26 * s;
    toon.sphere((0.14 + rng() * 0.08) * s, cols[i % cols.length], x + ox, y + 0.07 * s + (i === 0 ? 0.05 : 0), z + oz, { scale: [1, 0.55, 0.85], seg: 10, rot: [0, rng() * 3, 0] });
  }
  // float line
  if (o.floats !== false) {
    for (let i = 0; i < 4; i++) {
      const fx = x + (i - 1.5) * 0.11 * s, fz = z + 0.15 * s + Math.sin(i * 1.7) * 0.05;
      toon.sphere(0.05 * s, i % 2 ? '#f28a54' : '#f4c646', fx, y + 0.07 * s, fz, { seg: 9 });
    }
    toon.tube([[x - 0.2 * s, y + 0.05 * s, z + 0.13 * s], [x, y + 0.075 * s, z + 0.17 * s], [x + 0.2 * s, y + 0.05 * s, z + 0.13 * s]], 0.012, '#e6d6b4', { segments: 10, radial: 5 });
  }
}

/** A soft mooring buoy / fender float. */
function addRoundBuoy(toon, x, y, z, r, o = {}) {
  const c1 = o.color || '#f28a54', c2 = o.band || '#fff7e6', c3 = o.top || '#3b9db4';
  toon.sphere(r, c1, x, y, z, { seg: 14, scale: [1, 1.08, 1] });
  toon.torus(r * 0.985, r * 0.14, c2, x, y, z, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 18 });
  toon.cyl(r * 0.24, r * 0.34, r * 0.42, c3, x, y + r * 1.08, z, { seg: 10 });
  toon.sphere(r * 0.18, '#f4f0df', x, y + r * 1.34, z, { seg: 8 });
  toon.torus(r * 0.2, 0.014, '#d9d3c2', x, y + r * 1.46, z, { rot: [0, 0, 0], tubularSeg: 5, radialSeg: 10 });
}

/** Small outboard motor at the transom. */
function addOutboard(toon, x, y, z, o = {}) {
  const s = o.scale || 1;
  const body = o.color || '#f4f1e6', dark = '#2c4a54', accent = o.accent || '#3b9db4';
  // clamp bracket
  toon.rbox(0.16 * s, 0.2 * s, 0.12 * s, 0.045 * s, '#3b5b64', x, y + 0.34 * s, z, 0, 0, 0);
  // cowling
  toon.rbox(0.3 * s, 0.34 * s, 0.4 * s, 0.09 * s, body, x, y + 0.6 * s, z - 0.06 * s);
  toon.rbox(0.305 * s, 0.09 * s, 0.405 * s, 0.04 * s, accent, x, y + 0.5 * s, z - 0.06 * s);
  toon.box(0.2 * s, 0.06 * s, 0.02 * s, dark, x, y + 0.66 * s, z - 0.27 * s);
  // shaft
  toon.rbox(0.11 * s, 0.5 * s, 0.14 * s, 0.035 * s, '#d6d2c2', x, y + 0.18 * s, z - 0.07 * s);
  toon.rbox(0.16 * s, 0.08 * s, 0.3 * s, 0.035 * s, dark, x, y - 0.06 * s, z - 0.07 * s);
  // prop
  toon.cyl(0.07 * s, 0.09 * s, 0.06 * s, '#d6a653', x, y - 0.05 * s, z - 0.25 * s, { seg: 10, rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3;
    toon.box(0.05 * s, 0.17 * s, 0.02 * s, '#b98a5d', x + Math.sin(a) * 0.06 * s, y - 0.11 * s + Math.cos(a) * 0.06 * s, z - 0.29 * s, 0, 0, a);
  }
  // tiller arm
  if (o.tiller) toon.cylBetween([x, y + 0.56 * s, z + 0.12 * s], [x + 0.12 * s, y + 0.5 * s, z + 0.42 * s], 0.022, 0.026, dark, { seg: 7 });
}

/** Warm lantern dome & stem for the unlit glow batch. */
function addCabinLamp(glow, toon, x, y, z, o = {}) {
  const c = o.color || '#ffe6a6';
  toon.cyl(0.055, 0.065, 0.025, '#c49a58', x, y + 0.012, z, { seg: 12 });
  toon.cyl(0.012, 0.012, 0.05, '#b98a5d', x, y - 0.035, z, { seg: 6 });
  glow.sphere(o.r || 0.06, c, x, y - 0.075, z, { scale: [1, 0.72, 1], seg: 12, tint: 1 });
  glow.torus((o.r || 0.06) * 1.02, 0.012, '#fff6d6', x, y - 0.075, z, { rot: [Math.PI / 2, 0, 0], tubularSeg: 5, radialSeg: 12 });
}

/* ============================================================================
 *  BOAT A — 潮見丸 · small white fishing boat (foreground, bow toward camera)
 *  L 4.15, B 1.62, ry 0.1 @ (0.2, 7.2).  Hero faces: port (+X) & bow (+Z).
 * ========================================================================== */
function buildBoatA(X, rig) {
  const { root, toon, glow, glass, DF } = rig;
  const H = makeHull({ L: 4.15, beam: 1.62, sternHalf: 0.80, bowStart: 0.44, bowPow: 2.1, bowExp: 0.62, sheer: 0.56, bowRise: 0.22, keel: -0.34, keelRise: 0.34 });
  const DE = 0.43;
  const CW = 0.58, Z0 = 0.08, Z1 = 1.22, FL = 0.46, EV = 2.30;
  const rng = rngFor(101);

  /* ---------------- hull, deck, rails, paint & weather ---------------- */
  addHull(toon, H, [
    { v0: 0, v1: 0.08, c: '#a6e0d8' }, { v0: 0.08, v1: 0.54, c: '#f8f5eb' },
    { v0: 0.54, v1: 0.64, c: '#f07a55' }, { v0: 0.64, v1: 0.86, c: '#f4f0e4' }, { v0: 0.86, v1: 1, c: '#e36b4e' },
  ]);
  addInnerBulwark(toon, H, DE, '#ecdab9');
  addDeck(toon, H, DE, '#d8c29c');
  addSheerRail(toon, H, '#a97b51', 0.028, 0.012);
  addWeathering(toon, H, [
    { u: 0.22, side: 1 }, { u: 0.52, side: 1, rust: false }, { u: 0.74, side: 1 },
    { u: 0.30, side: -1 }, { u: 0.60, side: -1 }, { u: 0.86, side: -1, rust: false },
  ]);
  addWetStreaks(toon, H, [
    { u: 0.14, side: 1, v0: 0.36, v1: 0.66, w: 0.05 }, { u: 0.42, side: 1, v0: 0.32, v1: 0.58, w: 0.035 },
    { u: 0.62, side: 1, v0: 0.34, v1: 0.6, w: 0.045 }, { u: 0.92, side: 1, v0: 0.25, v1: 0.44, w: 0.05 },
    { u: 0.18, side: -1, v0: 0.34, v1: 0.62, w: 0.04 }, { u: 0.5, side: -1, v0: 0.36, v1: 0.62, w: 0.05 },
  ]);
  // stem post + bow eye + anchor roller
  toon.cylBetween([0, 0.845, 2.055], [0, 0.10, 2.098], 0.028, 0.04, '#b98a5d', { seg: 8 });
  toon.rbox(0.075, 0.07, 0.14, 0.025, '#d9d3c2', 0, 0.79, 2.07, 0, -0.3, 0);
  toon.cyl(0.045, 0.045, 0.12, '#c8c2b0', 0, 0.845, 2.12, { seg: 12, rot: [0, 0, Math.PI / 2] }); // bow roller
  toon.box(0.045, 0.16, 0.025, '#c8c2b0', 0.08, 0.80, 2.11, 0, 0, -0.35); toon.box(0.045, 0.16, 0.025, '#c8c2b0', -0.08, 0.80, 2.11, 0, 0, 0.35);

  // name & registration (decal batch) — hull topsides port + starboard, bow numbers
  DF('a_name', 0.72, 0.18, [0.796, 0.30, -0.20], [0, Math.PI / 2, 0]);
  DF('a_name', 0.72, 0.18, [-0.796, 0.30, -0.20], [0, -Math.PI / 2, 0]);
  DF('a_reg', 0.32, 0.066, [0.495, 0.47, 1.47], [0, Math.PI / 2 - 0.24, 0]);
  DF('a_reg', 0.32, 0.066, [-0.495, 0.47, 1.47], [0, -Math.PI / 2 + 0.24, 0]);
  DF('a_stern', 0.52, 0.16, [0, 0.29, -2.085], [0, Math.PI, 0]);
  DF('a_reg', 0.3, 0.062, [0, 0.145, -2.088], [0, Math.PI, 0]);

  /* ---------------- wheelhouse shell ---------------- */
  const lin = '#f7ead0';
  // port (+X) : side doorway at aft end + one wide picture window split by a mullion
  addWall(toon, glow, glass, { axis: 'z', at: CW, out: 1, u0: Z0, u1: Z1, y0: 0.44, y1: EV, color: '#fbf7ec', liner: lin, frame: '#fbf6ea', frameW: 0.04, openings: [
    { a: 0.14, b: 0.40, ya: 0.458, yb: 2.02, glass: false, door: true, frame: '#c59a68' },
    { a: 0.46, b: 1.12, ya: 1.22, yb: 1.94, mv: 1, mullion: '#f0ead9', sill: true, frameW: 0.042 },
  ] });
  // starboard (-X) : solid aft section (nav board inside) + forward window
  addWall(toon, glow, glass, { axis: 'z', at: -CW, out: -1, u0: Z0, u1: Z1, y0: 0.44, y1: EV, color: '#fbf7ec', liner: lin, frame: '#fbf6ea', frameW: 0.04, openings: [
    { a: 0.86, b: 1.12, ya: 1.24, yb: 1.86, sill: true, frameW: 0.042 },
  ] });
  // front (+Z) : two big helm windows
  addWall(toon, glow, glass, { axis: 'x', at: Z1, out: 1, u0: -CW, u1: CW, y0: 0.44, y1: EV, color: '#fbf7ec', liner: lin, frame: '#fbf6ea', frameW: 0.04, openings: [
    { a: -0.48, b: -0.05, ya: 1.24, yb: 1.94, sill: true, frameW: 0.04 },
    { a: 0.05, b: 0.48, ya: 1.24, yb: 1.94, sill: true, frameW: 0.04 },
  ] });
  // rear (-Z) : solid chart wall
  addWall(toon, glow, glass, { axis: 'x', at: Z0, out: -1, u0: -CW, u1: CW, y0: 0.44, y1: EV, color: '#fbf7ec', liner: lin, frame: '#fbf6ea', openings: [] });

  // corner posts & exterior wainscot + coral pinstripe
  for (const sx of [-1, 1]) for (const z of [Z0, Z1]) {
    toon.box(0.078, EV - 0.44 + 0.03, 0.078, '#f7f2e4', sx * (CW + 0.004), (EV + 0.44) / 2, z);
    toon.rbox(0.092, 0.05, 0.092, 0.016, '#9bdcd5', sx * (CW + 0.004), 0.80, z);
  }
  // port wainscot (z 0.42..1.24) & starboard full
  toon.rbox(0.026, 0.50, 0.83, 0.012, '#a6e0d8', CW + 0.036, 0.69, 0.825);
  toon.rbox(0.032, 0.032, 0.83, 0.012, '#f07a55', CW + 0.040, 0.955, 0.825);
  toon.rbox(0.026, 0.50, 1.15, 0.012, '#a6e0d8', -CW - 0.036, 0.69, 0.65);
  toon.rbox(0.032, 0.032, 1.15, 0.012, '#f07a55', -CW - 0.040, 0.955, 0.65);
  toon.rbox(1.17, 0.50, 0.026, 0.012, '#a6e0d8', 0, 0.69, Z1 + 0.036);
  toon.rbox(1.17, 0.032, 0.032, 0.012, '#f07a55', 0, 0.955, Z1 + 0.040);
  toon.rbox(1.17, 0.50, 0.026, 0.012, '#a6e0d8', 0, 0.69, Z0 - 0.036);
  toon.rbox(1.17, 0.032, 0.032, 0.012, '#f07a55', 0, 0.955, Z0 - 0.040);

  // roof : sea-glass fascia, cream top, wood drip strip
  toon.rbox(1.40, 0.16, 1.42, 0.06, '#9bdcd5', 0, 2.385, 0.65);
  toon.rbox(1.30, 0.08, 1.32, 0.035, '#fcf9f0', 0, 2.485, 0.65);
  toon.rbox(1.22, 0.035, 1.24, 0.015, '#c59a68', 0, 2.315, 0.65);
  // little coral trim triangles on the fascia corners
  for (const sx of [-1, 1]) for (const z of [0.06, 1.24]) toon.box(0.11, 0.055, 0.08, '#f07a55', sx * 0.66, 2.39, z);

  /* ---------------- roof furniture ---------------- */
  // roof rack (grab rails): top port bar passes exactly through LAYOUT.perches[2] (local 0.385, 2.795, 0.44 -> world 0.627, 2.20, 7.60)
  const rackX = 0.385, rackY = 2.795;
  for (const sx of [-1, 1]) {
    for (const z of [0.22, 0.88]) toon.cyl(0.020, 0.024, rackY - 2.51, '#e3d9c2', sx * rackX, (rackY + 2.51) / 2, z, { seg: 8 });
    toon.cylBetween([sx * rackX, rackY, 0.12], [sx * rackX, rackY, 0.96], 0.026, 0.026, '#f4edd9', { seg: 8 });
    toon.sphere(0.036, '#d6a653', sx * rackX, rackY, 0.12, { seg: 8 });
    toon.sphere(0.036, '#d6a653', sx * rackX, rackY, 0.96, { seg: 8 });
  }
  for (const z of [0.22, 0.88]) toon.cylBetween([-rackX, rackY, z], [rackX, rackY, z], 0.022, 0.022, '#f4edd9', { seg: 8 });
  // a net roll & a small life ring stowed on the roof
  addLifeRing(toon, 0.06, 2.56, 1.10, { r: 0.145, facing: 'flat', tube: 0.045 });
  for (let i = 0; i < 3; i++) toon.cyl(0.055, 0.06, 0.05, i === 1 ? '#d9d3c2' : '#2f5c67', 0.06 + Math.cos(i * 2.1) * 0.085, 2.57, 1.10 + Math.sin(i * 2.1) * 0.085, { seg: 8 }); // tiny coil under the ring
  toon.rbox(0.62, 0.13, 0.2, 0.05, '#8fc6c2', 0.0, 2.60, 0.55, 0, 0, 0.04); // rolled tarp on the rack
  toon.box(0.035, 0.135, 0.205, '#f4c646', -0.18, 2.60, 0.55); toon.box(0.035, 0.135, 0.205, '#f4c646', 0.18, 2.60, 0.55);

  // radar dome
  addRadarDome(toon, 0.27, 2.525, 1.06, 0.125, { seam: '#f07a55', h: 0.135 });
  // mast with cross-tree, lamps & antennas
  const mastX = -0.31, mastZ = 1.00;
  toon.cyl(0.026, 0.045, 0.92, '#f8f4e6', mastX, 2.52 + 0.46, mastZ, { seg: 10 });
  toon.rbox(0.16, 0.10, 0.14, 0.03, '#f0ead9', mastX, 2.56, mastZ);
  toon.cylBetween([mastX - 0.25, 3.16, mastZ], [mastX + 0.25, 3.16, mastZ], 0.018, 0.018, '#f4edd9', { seg: 7 });
  toon.sphere(0.035, '#f4edd9', mastX - 0.25, 3.16, mastZ, { seg: 8 }); toon.sphere(0.035, '#f4edd9', mastX + 0.25, 3.16, mastZ, { seg: 8 });
  // masthead light (glow) + anchor light
  toon.cyl(0.035, 0.045, 0.07, '#3a5a64', mastX, 3.44, mastZ, { seg: 8 });
  glow.sphere(0.05, '#fff3c4', mastX, 3.50, mastZ, { seg: 10 });
  toon.cyl(0.04, 0.04, 0.03, '#3a5a64', mastX, 3.55, mastZ, { seg: 8 });
  // radio whips
  addAntenna(toon, -0.55, 2.52, 0.28, 0.96, { lean: [-0.02, -0.14] });
  addAntenna(toon, -0.08, 2.52, 0.30, 0.62, { lean: [0.02, -0.08], tip: '#f07a55' });
  // little horn on the mast
  toon.cone(0.055, 0.14, '#f1e8d2', mastX + 0.06, 3.16, mastZ + 0.10, { rot: [Math.PI / 2, 0, 0], seg: 10 });
  toon.cyl(0.02, 0.02, 0.08, '#3a5a64', mastX + 0.06, 3.16, mastZ + 0.04, { rot: [Math.PI / 2, 0, 0], seg: 8 });
  // flag flies from the masthead (clear of the gull perch rail at local 0.385 / 0.44); small halyard cleat on the mast
  toon.sphere(0.032, '#d6a653', mastX, 3.40, mastZ, { seg: 8 });
  toon.cyl(0.017, 0.017, 0.09, '#b98a5d', mastX + 0.035, 3.22, mastZ, { seg: 7 });
  addFlag(rig, 'a_flag', 0.52, 0.34, [mastX + 0.01, 3.40, mastZ], { phase: 0.3, gust: 0.85, droop: 0.04 });

  /* ---------------- foredeck & cockpit clutter ---------------- */
  // bow cleat + anchor
  addCleat(toon, 0.0, DE, 1.90, { color: '#e9e2cf' });
  toon.cylBetween([0, 0.56, 1.98], [0, 0.50, 2.06], 0.018, 0.018, '#cfc8b6', { seg: 6 });
  // bow rail (pulpit): posts + top tube, port and starboard
  for (const side of [1, -1]) {
    const posts = [[0.485, 1.42], [0.395, 1.69], [0.235, 1.91]];
    for (const [px, pz] of posts) {
      const deckY = DE;
      toon.cyl(0.018, 0.022, 0.44, '#f1ebda', side * px, deckY + 0.22, pz, { seg: 7 });
      toon.sphere(0.027, '#d6a653', side * px, deckY + 0.445, pz, { seg: 7 });
    }
    toon.tube([[side * 0.485, DE + 0.44, 1.40], [side * 0.44, DE + 0.455, 1.60], [side * 0.385, DE + 0.47, 1.72], [side * 0.26, DE + 0.49, 1.90], [side * 0.10, DE + 0.50, 2.02], [0, DE + 0.505, 2.06]], 0.021, '#f1ebda', { segments: 22, radial: 6, tension: 0.3 });
  }
  // rope coil on the foredeck
  addCoil(toon, 0.18, DE, 1.54, { r: 0.135, turns: 3, color: '#efe0bd', color2: '#e0bd8f' });
  // fish crate with catch at the bow (port side towards camera)
  addFishCrate(toon, -0.14, DE, 1.62, 0.28, { w: 0.36, h: 0.21, d: 0.27, fishN: 3, fishLen: 0.25 });
  addFishCrate(toon, -0.20, DE, 1.28, -0.1, { w: 0.3, h: 0.16, d: 0.22, color: '#f1eee2', color2: '#e3ddca', fishN: 0, fishLen: 0.2 });
  // bucket & floating buoy on deck
  addBucket(toon, 0.42, DE, 1.36, { r: 0.072, h: 0.15, color: '#8fd3cf' });
  addRoundBuoy(toon, 0.32, DE + 0.095, 1.86, 0.085, { color: '#f28a54', band: '#fff7e6', top: '#3b9db4' });
  // gaff laid across the foredeck
  addGaff(toon, [-0.44, DE + 0.09, 1.38], [-0.18, DE + 0.13, 1.95], { rotY: 0.5 });
  // aft cockpit (behind cabin — glimpsed from oblique angles)
  addCleat(toon, 0.0, DE, -1.86, { color: '#e9e2cf' });
  addCoil(toon, 0.22, DE, -1.56, { r: 0.12, turns: 2, color: '#e9d8b4', color2: '#d6b384' });
  addNetHeap(toon, -0.24, DE, -1.18, { scale: 1.0, seed: 3 });
  addStyroBox(toon, -0.22, DE, -1.66, 0.16, { w: 0.42, h: 0.2, d: 0.3 });
  for (const side of [1, -1]) {
    toon.cyl(0.018, 0.022, 0.38, '#f1ebda', side * 0.52, DE + 0.19, -1.55, { seg: 7 });
    toon.cyl(0.018, 0.022, 0.38, '#f1ebda', side * 0.46, DE + 0.19, -1.92, { seg: 7 });
    toon.tube([[side * 0.52, DE + 0.38, -1.55], [side * 0.505, DE + 0.40, -1.80], [side * 0.46, DE + 0.38, -1.95]], 0.019, '#f1ebda', { segments: 12, radial: 6 });
  }
  // licence plate & life ring on the port wheelhouse wall
  DF('a_plate', 0.285, 0.069, [CW + 0.052, 0.72, 0.62], [0, Math.PI / 2, 0]);
  addLifeRing(toon, CW + 0.075, 0.90, 0.94, { r: 0.145, tube: 0.043, facing: '+x', color: '#f28a54', bandOff: 0.2 });
  addLifeRing(toon, -CW - 0.075, 0.93, 0.62, { r: 0.14, tube: 0.042, facing: '-x', color: '#f28a54' });

  /* ---------------- interior: liners, floor, ceiling ---------------- */
  addFloor(glow, -0.53, 0.53, 0.10, 1.17, FL + 0.006, ['#c79e70', '#b98f62', '#cfa77a']);
  glow.plane(1.07, 1.12, '#fbf2dd', 0, 2.212, 0.65, { rot: [Math.PI / 2, 0, 0] });
  for (const z of [0.27, 0.53, 0.79, 1.05]) toon.box(1.08, 0.045, 0.055, '#b98a5d', 0, 2.185, z);
  // skirting boards
  toon.box(0.035, 0.07, 1.06, '#9c7550', -0.535, FL + 0.045, 0.65);
  toon.box(1.06, 0.07, 0.035, '#9c7550', 0, FL + 0.045, 0.127);
  // ceiling lamp
  addCabinLamp(glow, toon, 0.06, 2.18, 0.62, { r: 0.062 });

  /* ---------------- interior: helm console, wheel, compass, throttle ---------------- */
  toon.rbox(0.98, 0.64, 0.25, 0.04, '#b98a5d', 0.02, 0.80, 1.055);
  toon.rbox(0.96, 0.34, 0.02, 0.012, '#f3e7cb', 0.02, 0.74, 1.186, 0, 0, 0); // cream inset panel facing forward
  toon.box(0.90, 0.03, 0.02, '#9c7550', 0.02, 0.57, 1.187);
  toon.rbox(1.02, 0.06, 0.33, 0.025, '#3d5a64', 0.02, 1.145, 1.045);
  toon.rbox(1.04, 0.035, 0.35, 0.015, '#d6a653', 0.02, 1.105, 1.045); // brass edge
  // wheel (port helm position, faces aft/helmsman with top leaning forward)
  addWheel(toon, 0.25, 1.335, 0.995, { r: 0.175, tilt: 0.5, rim: '#b98a5d', spoke: '#e2c79a', hub: '#d6a653', knobColor: '#f5ecd2' });
  // pedestal / helm base
  toon.rbox(0.30, 0.14, 0.20, 0.03, '#9c7550', 0.25, 1.17, 1.02);
  // compass binnacle
  toon.cyl(0.06, 0.075, 0.09, '#d6a653', 0.47, 1.215, 1.07, { seg: 12 });
  toon.hemisphere(0.055, '#31545f', 0.47, 1.258, 1.07, { seg: 12, scale: [1, 0.8, 1] });
  glow.sphere(0.018, '#fff1b8', 0.47, 1.28, 1.07, { seg: 8 });
  // throttle lever + knob
  toon.rbox(0.07, 0.05, 0.12, 0.02, '#3d5a64', 0.03, 1.20, 1.05);
  toon.cylBetween([0.03, 1.21, 1.05], [0.03, 1.34, 1.01], 0.014, 0.018, '#d9d3c2', { seg: 7 });
  toon.sphere(0.032, '#f07a55', 0.03, 1.345, 1.005, { seg: 10 });
  // small row of glowing switches / LED telltales
  for (let i = 0; i < 4; i++) glow.sphere(0.011, i === 0 ? '#ffb15c' : i === 1 ? '#9ff3e0' : '#ffe27a', 0.335 + i * 0.035, 1.17, 0.895, { seg: 6 });
  // dial gauges on console top (faces up toward camera)
  for (const gx of [0.40, 0.33]) {
    toon.cyl(0.038, 0.04, 0.022, '#f4ecd6', gx, 1.183, 0.95, { seg: 14 });
    toon.torus(0.038, 0.008, '#d6a653', gx, 1.195, 0.95, { rot: [Math.PI / 2, 0, 0], tubularSeg: 5, radialSeg: 14 });
    toon.box(0.006, 0.028, 0.008, '#e35d4b', gx + 0.008, 1.2, 0.945, 0, 0, -0.5);
  }

  /* ---------------- interior: nav board with radar & fish finder ---------------- */
  toon.rbox(0.045, 0.76, 0.50, 0.02, '#9a7550', -0.535, 1.56, 0.59);
  toon.rbox(0.05, 0.05, 0.52, 0.015, '#b98a5d', -0.535, 1.935, 0.59);
  toon.rbox(0.06, 0.035, 0.52, 0.012, '#c59a68', -0.525, 1.185, 0.59);
  DF('a_radar', 0.25, 0.218, [-0.508, 1.735, 0.635], [0, Math.PI / 2, 0]);
  DF('a_fish', 0.235, 0.184, [-0.508, 1.475, 0.635], [0, Math.PI / 2, 0]);
  // VHF radio box under the screens with glowing channel LED + handset cord
  toon.rbox(0.07, 0.09, 0.19, 0.02, '#31545f', -0.495, 1.30, 0.50);
  glow.sphere(0.013, '#9ff3e0', -0.458, 1.325, 0.545, { seg: 6 });
  glow.sphere(0.013, '#ffb15c', -0.458, 1.30, 0.545, { seg: 6 });
  for (let i = 0; i < 3; i++) toon.cyl(0.018, 0.018, 0.02, '#d9d3c2', -0.458, 1.30, 0.50 - i * 0.036, { seg: 8, rot: [0, 0, Math.PI / 2] });
  toon.tube([[-0.455, 1.26, 0.565], [-0.44, 1.20, 0.58], [-0.47, 1.15, 0.55]], 0.008, '#2c4850', { segments: 10, radial: 5 });
  toon.rbox(0.045, 0.12, 0.05, 0.015, '#31545f', -0.47, 1.16, 0.50);
  for (let i = 0; i < 3; i++) glow.sphere(0.01, i === 1 ? '#ffe27a' : '#9ff3e0', -0.482, 1.29, 0.71 + i * 0.028, { seg: 6 }); // little switch LEDs near board edge

  /* ---------------- interior: bench, shelf, thermos & mug ---------------- */
  // port-side bench under the picture window
  toon.rbox(0.24, 0.30, 0.58, 0.03, '#a97b51', 0.40, 0.635, 0.78);
  toon.rbox(0.26, 0.095, 0.60, 0.04, '#93d4cc', 0.40, 0.83, 0.78);
  toon.rbox(0.07, 0.26, 0.585, 0.03, '#a6dcd4', 0.505, 1.005, 0.78, 0, 0, 0.06);
  toon.box(0.018, 0.022, 0.58, '#f07a55', 0.275, 0.80, 0.78);
  toon.box(0.07, 0.022, 0.58, '#f07a55', 0.50, 1.13, 0.78);
  // small folded towel on the bench
  toon.rbox(0.16, 0.035, 0.2, 0.015, '#fff7e6', 0.39, 0.895, 0.64);
  toon.box(0.162, 0.012, 0.202, '#f4c646', 0.39, 0.898, 0.64);
  // window-base shelf holding thermos and enamel mug (right at the port glass)
  toon.rbox(0.14, 0.032, 0.3, 0.012, '#b98a5d', 0.475, 1.205, 0.62);
  toon.box(0.03, 0.05, 0.03, '#9c7550', 0.535, 1.165, 0.50); toon.box(0.03, 0.05, 0.03, '#9c7550', 0.535, 1.165, 0.74);
  // thermos (coral body, cream shoulder, ink cap)
  toon.cyl(0.043, 0.043, 0.17, '#ef7d5b', 0.475, 1.315, 0.525, { seg: 14 });
  toon.cyl(0.04, 0.043, 0.035, '#f7efdc', 0.475, 1.417, 0.525, { seg: 14 });
  toon.cyl(0.034, 0.038, 0.05, '#31545f', 0.475, 1.46, 0.525, { seg: 12 });
  toon.cyl(0.046, 0.046, 0.03, '#f7efdc', 0.475, 1.245, 0.525, { seg: 14 });
  toon.box(0.06, 0.075, 0.012, '#f7efdc', 0.475, 1.33, 0.481);
  // enamel mug (cream with coral rim & ink handle)
  toon.cyl(0.048, 0.042, 0.082, '#fbf6ea', 0.475, 1.268, 0.665, { seg: 14 });
  toon.torus(0.048, 0.008, '#e35d4b', 0.475, 1.309, 0.665, { rot: [Math.PI / 2, 0, 0], tubularSeg: 5, radialSeg: 16 });
  toon.torus(0.03, 0.009, '#31545f', 0.428, 1.27, 0.665, { rot: [0, Math.PI / 2, 0], arc: Math.PI, tubularSeg: 5, radialSeg: 10 });
  toon.cyl(0.039, 0.037, 0.006, '#7a5433', 0.475, 1.298, 0.665, { seg: 12 }); // coffee surface

  /* ---------------- interior: chart wall, tide table, raincoat, photo, omamori ---------------- */
  // chart board on the rear wall
  toon.rbox(0.35, 0.66, 0.03, 0.015, '#9a7550', -0.035, 1.57, 0.126);
  toon.box(0.09, 0.045, 0.022, '#d6a653', -0.035, 1.885, 0.142);
  DF('a_chart', 0.285, 0.345, [-0.04, 1.585, 0.146], [0, 0, 0.015]);
  // brass pins
  glow.sphere(0.012, '#f4c646', -0.17, 1.86, 0.15, { seg: 6 }); glow.sphere(0.012, '#f4c646', 0.02, 1.86, 0.15, { seg: 6 });
  // tide table next to the board
  DF('a_tide', 0.17, 0.225, [0.255, 1.63, 0.115], [0, 0, -0.035]);
  DF('a_note', 0.115, 0.086, [0.26, 1.365, 0.115], [0, 0, 0.05]);
  glow.sphere(0.011, '#e35d4b', 0.255, 1.80, 0.122, { seg: 6 });
  // little wall-clock / barometer on the right
  toon.cyl(0.06, 0.065, 0.03, '#d6a653', 0.36, 1.81, 0.122, { seg: 14, rot: [Math.PI / 2, 0, 0] });
  glow.plane(0.085, 0.085, '#fff8e8', 0.36, 1.81, 0.14, { rot: [0, 0, 0.78] });

  // yellow raincoat on a hook on the rear wall, left of the chart board
  {
    const cx = -0.44, cz = 0.14;
    toon.sphere(0.026, '#d6a653', cx, 2.0, 0.13, { seg: 8 });
    toon.cyl(0.011, 0.011, 0.055, '#d6a653', cx, 1.972, 0.138, { seg: 6, rot: [0.5, 0, 0] });
    const coat = new THREE.Shape();
    coat.moveTo(-0.155, 0); coat.quadraticCurveTo(-0.19, 0.30, -0.165, 0.56);
    coat.quadraticCurveTo(-0.155, 0.68, -0.07, 0.71); coat.lineTo(0.07, 0.71);
    coat.quadraticCurveTo(0.155, 0.68, 0.165, 0.56); coat.quadraticCurveTo(0.19, 0.30, 0.155, 0);
    coat.quadraticCurveTo(0, 0.035, -0.155, 0); coat.closePath();
    toon.extrude(coat, 0.045, '#f4c646', cx, 1.13, 0.116, { bevel: 0.014 });
    // hood + sleeve folds
    toon.sphere(0.108, '#f4c646', cx, 1.855, 0.168, { scale: [1, 0.94, 0.52], seg: 14 });
    toon.sphere(0.066, '#d9a63a', cx, 1.85, 0.196, { scale: [1, 0.95, 0.28], seg: 12 });
    toon.cylBetween([cx - 0.135, 1.80, 0.168], [cx - 0.19, 1.40, 0.168], 0.055, 0.048, '#f4c646', { seg: 9 });
    toon.cylBetween([cx + 0.135, 1.80, 0.168], [cx + 0.19, 1.42, 0.168], 0.055, 0.048, '#f4c646', { seg: 9 });
    toon.cyl(0.05, 0.05, 0.05, '#d9a63a', cx - 0.193, 1.385, 0.168, { seg: 9 });
    toon.cyl(0.05, 0.05, 0.05, '#d9a63a', cx + 0.193, 1.405, 0.168, { seg: 9 });
    // reflective band + zip + buttons
    toon.box(0.325, 0.032, 0.016, '#fff1c2', cx, 1.37, 0.182);
    toon.box(0.012, 0.56, 0.012, '#c99a2e', cx, 1.50, 0.184);
    for (const by of [1.70, 1.58, 1.46]) toon.sphere(0.016, '#31545f', cx + 0.045, by, 0.184, { seg: 7 });
  }

  // catch photo taped inside the forward port pane, omamori hanging in front of the second pane
  DF('a_photo', 0.15, 0.173, [CW - 0.037, 1.67, 0.615], [0, Math.PI / 2, 0.06]);
  DF('omamori', 0.105, 0.175, [CW - 0.045, 1.775, 0.935], [0, Math.PI / 2, -0.09]);
  toon.sphere(0.014, '#e35d4b', CW - 0.06, 1.88, 0.935, { seg: 7 });

  /* ---------------- interior point lights & fenders, flag ---------------- */
  addLight(rig, 0.04, 1.82, 0.62, { color: 0xffd6a0, intensity: 2.6, distance: 4.2 });
  addLight(rig, 0.30, 1.40, 0.82, { color: 0xffc98c, intensity: 1.5, distance: 2.8 });

  // fenders: 3 on the quay/landing side (-X local), 2 on the camera/port side
  const fb = new Batch(toonVertexMaterial(), { name: 'boat-A-fenders' });
  const pivY = 0.56, pivZ = 0.0;
  const T = (x, y, z, o) => addTireFender(fb, x, y - pivY, z - pivZ, { ...o, hangTop: 0.56 - pivY });
  T(-0.815, 0.17, -1.40, { r: 0.135, tube: 0.05, outSide: -1 });
  T(-0.84, 0.165, -0.72, { r: 0.145, tube: 0.052, outSide: -1 });
  T(-0.815, 0.17, 0.34, { r: 0.135, tube: 0.05, outSide: -1 });
  T(0.80, 0.21, -0.98, { r: 0.14, tube: 0.05, outSide: 1, rope: '#f0e2c2' });
  T(0.79, 0.235, 0.44, { r: 0.125, tube: 0.046, outSide: 1, rope: '#f0e2c2' });
  const fg = new THREE.Group(); fg.position.set(0, pivY, pivZ);
  fb.into(fg); root.add(fg);
  rig.fenders = { group: fg, sign: -1, amp: 0.055, phase: 0.9 };

  rig.anchors = { bow: [0.0, 0.575, 1.90], stern: [0.0, 0.575, -1.86] };
  rig.ropeStyle = { color: '#e7c9a0', fleck: '#f07a55' };
  rig.perch = { local: [0.385, 2.795, 0.44] };
}

/* ============================================================================
 *  Shared: hanging yellow raincoat (anchor = bottom-centre against the wall;
 *  local +Z of the coat points out into the room; ry = wall facing rotation)
 * ========================================================================== */
function addRaincoat(toon, anchor, ry, o = {}) {
  const s = o.scale || 1, color = o.color || '#f4c646';
  const c = Math.cos(ry), sn = Math.sin(ry);
  const P = (lx, ly, lz) => [anchor[0] + (lx * c + lz * sn) * s, anchor[1] + ly * s, anchor[2] + (-lx * sn + lz * c) * s];
  const B = (bw, bh, bd, col, lx, ly, lz) => { const p = P(lx, ly, lz); toon.box(bw * s, bh * s, bd * s, col, p[0], p[1], p[2], ry); };
  const S = (r, col, lx, ly, lz, sc) => { const p = P(lx, ly, lz); toon.sphere(r * s, col, p[0], p[1], p[2], { scale: sc, rot: [0, ry, 0], seg: 12 }); };
  const hook = P(0, 0.885, 0.02); toon.sphere(0.026 * s, '#d6a653', hook[0], hook[1], hook[2], { seg: 8 });
  const stem = P(0, 0.862, 0.03); toon.cyl(0.011 * s, 0.011 * s, 0.05 * s, '#d6a653', stem[0], stem[1], stem[2], { seg: 6, rot: [0.5, ry, 0] });
  const coat = new THREE.Shape();
  coat.moveTo(-0.155, 0); coat.quadraticCurveTo(-0.19, 0.30, -0.165, 0.56);
  coat.quadraticCurveTo(-0.155, 0.68, -0.07, 0.71); coat.lineTo(0.07, 0.71);
  coat.quadraticCurveTo(0.155, 0.68, 0.165, 0.56); coat.quadraticCurveTo(0.19, 0.30, 0.155, 0);
  coat.quadraticCurveTo(0, 0.035, -0.155, 0); coat.closePath();
  const ep = P(0, 0, 0.004);
  toon.extrude(coat, 0.045, color, ep[0], ep[1], ep[2], { rot: [0, ry, 0], bevel: 0.014, scale: [s, s, s] });
  S(0.108, color, 0, 0.72, 0.05, [1, 0.94, 0.52]);
  S(0.066, '#d9a63a', 0, 0.715, 0.085, [1, 0.95, 0.28]);
  // sleeves
  for (const sx of [-1, 1]) {
    const a = P(sx * 0.135, 0.67, 0.05), b = P(sx * 0.19, 0.27, 0.05);
    toon.cylBetween(a, b, 0.055 * s, 0.048 * s, color, { seg: 9 });
    const cf = P(sx * 0.193, 0.245, 0.05);
    toon.cyl(0.05 * s, 0.05 * s, 0.05 * s, '#d9a63a', cf[0], cf[1], cf[2], { seg: 9 });
  }
  B(0.325, 0.032, 0.016, '#fff1c2', 0, 0.24, 0.066);
  B(0.012, 0.56, 0.012, '#c99a2e', 0, 0.37, 0.068);
  for (const by of [0.57, 0.45, 0.33]) S(0.016, '#31545f', 0.045, by, 0.068, [1, 1, 1]);
}

/* helper: world position at rest for a boat-local point (for debug / refs) */

/* ============================================================================
 *  BOAT B — 第八潮見丸 · trawler with raised wheelhouse, aft net deck & boom
 *  L 4.35, B 1.78, ry π+0.07 @ (0.28, 3.45).  Hero faces: stern (-Z) & starboard (-X).
 * ========================================================================== */
function buildBoatB(X, rig) {
  const { root, toon, glow, glass, DF } = rig;
  const H = makeHull({ L: 4.35, beam: 1.78, sternHalf: 0.84, bowStart: 0.45, bowPow: 2.0, bowExp: 0.6, sheer: 0.60, bowRise: 0.24, keel: -0.36, keelRise: 0.36 });
  const DE = 0.45, CW = 0.66, Z0 = 0.30, Z1 = 1.52, FL = 0.48, EV = 2.22;
  const HW = (z, y = 0.20) => H.halfWidthAtY(clamp((z + H.L / 2) / H.L, 0.01, 0.99), y);
  const rng = rngFor(202);

  /* ---------------- hull, deck, rails, paint & weather ---------------- */
  addHull(toon, H, [
    { v0: 0, v1: 0.08, c: '#9eddd6' }, { v0: 0.08, v1: 0.52, c: '#f8f5eb' },
    { v0: 0.52, v1: 0.60, c: '#3b9db4' }, { v0: 0.60, v1: 0.68, c: '#f07a55' },
    { v0: 0.68, v1: 0.86, c: '#f3efe2' }, { v0: 0.86, v1: 1, c: '#e36b4e' },
  ]);
  addInnerBulwark(toon, H, DE, '#ecdab9');
  addDeck(toon, H, DE, '#cdb58e');
  addSheerRail(toon, H, '#a97b51', 0.032, 0.012);
  addWeathering(toon, H, [
    { u: 0.14, side: -1 }, { u: 0.36, side: -1, rust: false }, { u: 0.60, side: -1 }, { u: 0.88, side: -1 },
    { u: 0.18, side: 1 }, { u: 0.44, side: 1 }, { u: 0.70, side: 1, rust: false },
  ]);
  addWetStreaks(toon, H, [
    { u: 0.12, side: -1, v0: 0.36, v1: 0.66, w: 0.055 }, { u: 0.32, side: -1, v0: 0.34, v1: 0.62, w: 0.04 },
    { u: 0.52, side: -1, v0: 0.36, v1: 0.62, w: 0.05 }, { u: 0.93, side: -1, v0: 0.26, v1: 0.46, w: 0.055 },
    { u: 0.20, side: 1, v0: 0.36, v1: 0.62, w: 0.05 }, { u: 0.55, side: 1, v0: 0.34, v1: 0.6, w: 0.045 },
  ]);
  // stem post, bow roller, bitts
  toon.cylBetween([0, 0.905, 2.135], [0, 0.10, 2.185], 0.032, 0.045, '#b98a5d', { seg: 8 });
  toon.rbox(0.085, 0.075, 0.15, 0.025, '#d9d3c2', 0, 0.855, 2.145, 0, -0.3, 0);
  toon.cyl(0.05, 0.05, 0.13, '#c8c2b0', 0, 0.905, 2.20, { seg: 12, rot: [0, 0, Math.PI / 2] });
  toon.box(0.05, 0.17, 0.028, '#c8c2b0', 0.09, 0.85, 2.19, 0, 0, -0.35); toon.box(0.05, 0.17, 0.028, '#c8c2b0', -0.09, 0.85, 2.19, 0, 0, 0.35);

  // hull names: big trawler lettering on both topsides, bow numbers, stern name
  DF('b_name', 0.88, 0.21, [-0.807, 0.33, 0.62], [0, -Math.PI / 2, 0]);
  DF('b_name', 0.88, 0.21, [0.807, 0.33, 0.62], [0, Math.PI / 2, 0]);
  DF('b_reg', 0.32, 0.066, [-0.537, 0.50, 1.80], [0, -Math.PI / 2 + 0.2, 0]);
  DF('b_reg', 0.32, 0.066, [0.537, 0.50, 1.80], [0, Math.PI / 2 - 0.2, 0]);
  DF('b_stern', 0.64, 0.172, [0, 0.345, -2.192], [0, Math.PI, 0]);
  DF('b_reg', 0.32, 0.066, [0, 0.19, -2.196], [0, Math.PI, 0]);

  /* ---------------- wheelhouse shell ---------------- */
  const lin = '#f6e8cd';
  // aft wall (hero): doorway on the port side (left in view), window on starboard
  addWall(toon, glow, glass, { axis: 'x', at: Z0, out: -1, u0: -CW, u1: CW, y0: 0.48, y1: EV, color: '#fbf7ec', liner: lin, frame: '#fbf6ea', frameW: 0.042, openings: [
    { a: 0.06, b: 0.46, ya: 0.492, yb: 2.00, glass: false, door: true, frame: '#c59a68' },
    { a: -0.50, b: -0.10, ya: 1.24, yb: 1.90, sill: true, frameW: 0.042 },
  ] });
  // starboard wall (-X, camera side): one wide mullioned window
  addWall(toon, glow, glass, { axis: 'z', at: -CW, out: -1, u0: Z0, u1: Z1, y0: 0.48, y1: EV, color: '#fbf7ec', liner: lin, frame: '#fbf6ea', frameW: 0.042, openings: [
    { a: 0.44, b: 1.12, ya: 1.24, yb: 1.92, mv: 1, mullion: '#f0ead9', sill: true, frameW: 0.044 },
  ] });
  // port wall (+X): solid display wall with one small forward window
  addWall(toon, glow, glass, { axis: 'z', at: CW, out: 1, u0: Z0, u1: Z1, y0: 0.48, y1: EV, color: '#fbf7ec', liner: lin, frame: '#fbf6ea', frameW: 0.042, openings: [
    { a: 1.20, b: 1.42, ya: 1.34, yb: 1.86, sill: true, frameW: 0.04 },
  ] });
  // front wall (+Z): two windows
  addWall(toon, glow, glass, { axis: 'x', at: Z1, out: 1, u0: -CW, u1: CW, y0: 0.48, y1: EV, color: '#fbf7ec', liner: lin, frame: '#fbf6ea', frameW: 0.042, openings: [
    { a: -0.52, b: -0.06, ya: 1.26, yb: 1.90, sill: true, frameW: 0.04 },
    { a: 0.06, b: 0.52, ya: 1.26, yb: 1.90, sill: true, frameW: 0.04 },
  ] });

  // corner posts + wainscot + pinstripe
  for (const sx of [-1, 1]) for (const z of [Z0, Z1]) {
    toon.box(0.082, EV - 0.48 + 0.03, 0.082, '#f7f2e4', sx * (CW + 0.004), (EV + 0.48) / 2, z);
    toon.rbox(0.098, 0.055, 0.098, 0.018, '#9bdcd5', sx * (CW + 0.004), 0.84, z);
  }
  // starboard wainscot (full), port wainscot (full, mostly unseen), aft & front bands
  toon.rbox(0.028, 0.52, 1.20, 0.012, '#a6e0d8', -CW - 0.038, 0.74, 0.91);
  toon.rbox(0.034, 0.034, 1.20, 0.012, '#f07a55', -CW - 0.042, 1.012, 0.91);
  toon.rbox(0.028, 0.52, 1.20, 0.012, '#a6e0d8', CW + 0.038, 0.74, 0.91);
  toon.rbox(0.034, 0.034, 1.20, 0.012, '#f07a55', CW + 0.042, 1.012, 0.91);
  toon.rbox(1.30, 0.52, 0.028, 0.012, '#a6e0d8', 0, 0.74, Z0 - 0.038);
  toon.rbox(1.30, 0.034, 0.034, 0.012, '#f07a55', 0, 1.012, Z0 - 0.042);
  toon.rbox(1.30, 0.52, 0.028, 0.012, '#a6e0d8', 0, 0.74, Z1 + 0.038);
  toon.rbox(1.30, 0.034, 0.034, 0.012, '#f07a55', 0, 1.012, Z1 + 0.042);

  // roof: sea-glass fascia + cream top + wooden drip edge
  toon.rbox(1.56, 0.17, 1.46, 0.06, '#9bdcd5', 0, 2.305, 0.91);
  toon.rbox(1.44, 0.085, 1.34, 0.035, '#fcf9f0', 0, 2.412, 0.91);
  toon.rbox(1.36, 0.035, 1.26, 0.015, '#c59a68', 0, 2.233, 0.91);
  for (const sx of [-1, 1]) for (const z of [0.20, 1.62]) toon.box(0.12, 0.06, 0.09, '#f07a55', sx * 0.73, 2.31, z);

  /* ---------------- roof: radar arch, mast, boom, stack, rails ---------------- */
  // low roof grab rails along both sides
  for (const sx of [-1, 1]) {
    for (const z of [0.48, 1.30]) toon.cyl(0.018, 0.022, 0.24, '#e3d9c2', sx * 0.60, 2.565, z, { seg: 8 });
    toon.tube([[sx * 0.60, 2.68, 0.42], [sx * 0.60, 2.70, 0.88], [sx * 0.60, 2.68, 1.36]], 0.022, '#f4edd9', { segments: 12, radial: 6 });
  }
  // radar arch (aft part of the roof)
  for (const sx of [-1, 1]) {
    toon.cylBetween([sx * 0.36, 2.44, 0.54], [sx * 0.34, 2.94, 0.60], 0.03, 0.036, '#f4eedc', { seg: 9 });
    toon.sphere(0.045, '#d6a653', sx * 0.34, 2.94, 0.60, { seg: 8 });
  }
  toon.cylBetween([-0.40, 2.95, 0.60], [0.40, 2.95, 0.60], 0.032, 0.032, '#f4eedc', { seg: 9 });
  toon.rbox(0.42, 0.05, 0.26, 0.02, '#e9e3d2', 0, 2.975, 0.60);
  addRadarDome(toon, 0, 3.0, 0.60, 0.20, { seam: '#3b9db4', h: 0.2 });
  // horn & small floodlight on the arch
  toon.cone(0.06, 0.15, '#f4eedc', 0.28, 3.06, 0.80, { rot: [Math.PI / 2, 0, 0], seg: 10 });
  toon.cyl(0.025, 0.03, 0.08, '#3a5a64', 0.28, 3.06, 0.72, { rot: [Math.PI / 2, 0, 0], seg: 8 });
  // main mast (front-centre)
  const MX = 0.02, MZ = 1.22;
  toon.cyl(0.028, 0.05, 1.28, '#f8f4e6', MX, 2.45 + 0.64, MZ, { seg: 10 });
  toon.rbox(0.2, 0.12, 0.18, 0.04, '#f0ead9', MX, 2.52, MZ);
  toon.cylBetween([MX - 0.3, 3.34, MZ], [MX + 0.3, 3.34, MZ], 0.02, 0.02, '#f4edd9', { seg: 7 });
  toon.sphere(0.038, '#f4edd9', MX - 0.3, 3.34, MZ, { seg: 8 }); toon.sphere(0.038, '#f4edd9', MX + 0.3, 3.34, MZ, { seg: 8 });
  // masthead light
  toon.cyl(0.038, 0.05, 0.07, '#3a5a64', MX, 3.74, MZ, { seg: 8 });
  glow.sphere(0.052, '#fff3c4', MX, 3.80, MZ, { seg: 10 });
  toon.cyl(0.042, 0.042, 0.03, '#3a5a64', MX, 3.85, MZ, { seg: 8 });
  // trawl boom sweeping aft over the working deck, topping lift, hanging block & hook
  toon.cylBetween([MX, 3.22, MZ], [MX, 3.06, -1.12], 0.028, 0.042, '#e9dfc6', { seg: 9 });
  toon.cylBetween([MX, 3.62, MZ], [MX, 3.08, -1.08], 0.008, 0.008, '#b9b3a2', { seg: 5 });
  const hookTop = [MX, 3.12, -0.88];
  toon.cylBetween(hookTop, [MX, 2.62, -0.88], 0.012, 0.012, '#e6d6b4', { seg: 6 });
  toon.rbox(0.11, 0.15, 0.06, 0.025, '#b98a5d', MX, 2.55, -0.88);
  toon.torus(0.045, 0.014, '#d9d3c2', MX, 2.43, -0.88, { rot: [0, 0.4, 0], arc: Math.PI * 1.3, tubularSeg: 6, radialSeg: 10 });
  // antennas
  addAntenna(toon, -0.55, 2.46, 1.10, 1.0, { lean: [-0.03, -0.2] });
  addAntenna(toon, -0.55, 2.46, 0.36, 0.72, { lean: [-0.04, 0.08], tip: '#f07a55' });
  // exhaust stack (port aft of roof)
  toon.cyl(0.075, 0.09, 0.56, '#e9e3d2', 0.53, 2.72, 0.36, { seg: 14 });
  toon.cyl(0.085, 0.085, 0.07, '#d6a653', 0.53, 2.97, 0.36, { seg: 14 });
  toon.cyl(0.09, 0.075, 0.07, '#3a5a64', 0.53, 3.035, 0.36, { seg: 14 });
  toon.rbox(0.18, 0.05, 0.2, 0.02, '#b98a5d', 0.53, 2.45, 0.36);
  // searchlight on the roof front
  toon.cyl(0.05, 0.06, 0.09, '#f4eedc', -0.40, 2.51, 1.46, { seg: 12 });
  toon.cyl(0.085, 0.07, 0.12, '#e9e3d2', -0.40, 2.66, 1.48, { seg: 14, rot: [Math.PI / 2 - 0.15, 0, 0] });
  glow.plane(0.115, 0.115, '#fff3c4', -0.40, 2.675, 1.545, { rot: [0.1, Math.PI, 0] });
  toon.torus(0.082, 0.014, '#d6a653', -0.40, 2.675, 1.545, { rot: [0, 0, 0], tubularSeg: 6, radialSeg: 14 });

  // stern flag staff (starboard quarter of the working deck) + 大漁旗
  toon.cyl(0.018, 0.028, 1.92, '#e9dfc6', -0.64, 0.48 + 0.96, -2.04, { seg: 8 });
  toon.cyl(0.07, 0.08, 0.09, '#8c6a48', -0.64, 0.50, -2.04, { seg: 10 });
  toon.sphere(0.04, '#d6a653', -0.64, 2.42, -2.04, { seg: 8 });
  addFlag(rig, 'b_flag', 0.72, 0.48, [-0.62, 2.12, -2.04], { phase: 1.9, gust: 0.92, droop: 0.05 });

  /* ---------------- aft working deck (hero) ---------------- */
  // gunwale working rail around the aft deck, posts + tube
  for (const side of [-1, 1]) {
    const posts = [[0.80, 0.14], [0.855, -0.5], [0.80, -1.12], [0.70, -1.68]];
    for (const [px, pz] of posts) {
      const hx = H.halfWidthAtY((pz + H.L / 2) / H.L, 0.56) - 0.045;
      toon.cyl(0.021, 0.026, 0.44, '#f1ebda', side * (hx + 0.005), 0.46 + 0.22, pz, { seg: 7 });
      toon.sphere(0.03, '#d6a653', side * (hx + 0.005), 0.905, pz, { seg: 7 });
    }
    toon.tube([[side * 0.815, 0.90, 0.16], [side * 0.875, 0.91, -0.42], [side * 0.845, 0.91, -1.05], [side * 0.75, 0.90, -1.48], [side * 0.62, 0.90, -1.86], [side * 0.38, 0.90, -2.06]], 0.024, '#f1ebda', { segments: 26, radial: 6, tension: 0.35 });
  }
  // transom cap rail (across the stern, behind the posts)
  toon.tube([[-0.66, 0.92, -2.06], [-0.40, 0.92, -2.12], [0, 0.925, -2.14], [0.40, 0.92, -2.12], [0.66, 0.92, -2.06]], 0.026, '#f1ebda', { segments: 16, radial: 6 });
  // stern cleat (quay-quarter) & bow cleat
  addCleat(toon, 0.46, DE, -1.98, { color: '#e9e2cf' });
  addCleat(toon, 0.0, DE, 1.96, { color: '#e9e2cf' });
  // life ring on the stern rail (centre), facing the camera
  addLifeRing(toon, -0.02, 1.04, -2.10, { r: 0.155, tube: 0.046, facing: '-z', color: '#f28a54' });
  // ---- trawl winch / net drum (starboard side of the deck) ----
  {
    const wx = -0.32, wz = -1.58, wy = 0.45;
    for (const sx of [-0.21, 0.21]) {
      toon.cyl(0.03, 0.04, 0.42, '#3d5a64', wx + sx, wy + 0.21, wz - 0.08, { seg: 8 });
      toon.cyl(0.03, 0.04, 0.42, '#3d5a64', wx + sx, wy + 0.21, wz + 0.08, { seg: 8 });
      toon.rbox(0.07, 0.06, 0.3, 0.02, '#3d5a64', wx + sx, wy + 0.44, wz);
    }
    // drum with wound net line
    toon.cyl(0.145, 0.145, 0.36, '#4f7f7b', wx, wy + 0.55, wz, { seg: 16, rot: [0, 0, Math.PI / 2] });
    for (let i = 0; i < 5; i++) toon.torus(0.152, 0.016, i % 2 ? '#6f9a90' : '#c9b68a', wx - 0.13 + i * 0.065, wy + 0.55, wz, { rot: [0, Math.PI / 2, 0], tubularSeg: 5, radialSeg: 16 });
    for (const sx of [-0.20, 0.20]) toon.cyl(0.17, 0.17, 0.035, '#b98a5d', wx + sx, wy + 0.55, wz, { seg: 16, rot: [0, 0, Math.PI / 2] });
    // crank handle
    toon.cylBetween([wx + 0.24, wy + 0.55, wz], [wx + 0.33, wy + 0.55, wz + 0.02], 0.02, 0.02, '#d6a653', { seg: 7 });
    toon.cylBetween([wx + 0.33, wy + 0.55, wz + 0.02], [wx + 0.33, wy + 0.72, wz + 0.06], 0.018, 0.018, '#3d5a64', { seg: 7 });
    toon.sphere(0.035, '#f07a55', wx + 0.33, wy + 0.74, wz + 0.065, { seg: 8 });
    // cable from drum into the net heap
    toon.tube([[wx + 0.10, wy + 0.45, wz + 0.12], [wx + 0.24, wy + 0.26, wz + 0.32], [wx + 0.46, wy + 0.08, wz + 0.42]], 0.02, '#e6d6b4', { segments: 10, radial: 5 });
  }
  // ---- net heaps with floats ----
  addNetHeap(toon, 0.24, DE, -1.22, { scale: 1.34, seed: 5 });
  addNetHeap(toon, 0.52, DE, -0.78, { scale: 0.82, seed: 8 });
  addNetHeap(toon, -0.56, DE, -0.94, { scale: 0.72, seed: 11, floats: true });
  // ---- catch & storage ----
  addFishCrate(toon, -0.44, DE, -0.42, 0.22, { w: 0.38, h: 0.22, d: 0.28, fishN: 3, fishLen: 0.26 });
  addFishCrate(toon, -0.46, DE + 0.225, -0.44, 0.42, { w: 0.34, h: 0.18, d: 0.25, color: '#3d8fc4', color2: '#2e6f9e', fishN: 0, fishLen: 0.2 });
  addStyroBox(toon, 0.36, DE, -0.36, -0.16, { w: 0.46, h: 0.21, d: 0.31 });
  addStyroBox(toon, 0.40, DE + 0.03, -0.80, 0.12, { w: 0.36, h: 0.16, d: 0.25, strap: '#3b9db4' });
  addBucket(toon, -0.66, DE, -0.28, { r: 0.085, h: 0.18, color: '#f4c646', rim: '#3b9db4' });
  addCoil(toon, 0.52, DE, -0.20, { r: 0.14, turns: 3, color: '#efe0bd', color2: '#e0bd8f' });
  // trawl door leaning against the starboard rail
  toon.rbox(0.055, 0.56, 0.36, 0.025, '#c59a68', -0.70, 0.74, -0.96, 0.06, 0, -0.16);
  toon.box(0.065, 0.06, 0.375, '#3d5a64', -0.71, 0.94, -0.96, 0.06, 0, -0.16);
  toon.box(0.065, 0.06, 0.375, '#3d5a64', -0.68, 0.55, -0.96, 0.06, 0, -0.16);
  // deck gaff lying along the port side of the working deck
  addGaff(toon, [0.66, DE + 0.07, -0.42], [0.46, DE + 0.12, -1.32], { rotY: -0.5 });
  // a small deck hose coil near the winch
  toon.torus(0.10, 0.024, '#3b9db4', -0.62, DE + 0.028, -1.62, { rot: [Math.PI / 2, 0.2, 0], tubularSeg: 5, radialSeg: 16 });

  /* ---------------- starboard exterior dressing ---------------- */
  DF('b_plate', 0.30, 0.073, [-CW - 0.058, 0.725, 0.86], [0, -Math.PI / 2, 0]);
  addLifeRing(toon, -CW - 0.085, 0.90, 0.42, { r: 0.145, tube: 0.043, facing: '-x', color: '#f28a54', bandOff: 0.2 });
  // small warm bulkhead lamp over the doorway
  toon.cyl(0.045, 0.055, 0.06, '#3d5a64', 0.26, 2.12, 0.24, { seg: 10, rot: [Math.PI / 2, 0, 0] });
  glow.sphere(0.04, '#ffe6a6', 0.26, 2.12, 0.20, { seg: 10 });

  /* ---------------- interior ---------------- */
  addFloor(glow, -0.61, 0.61, 0.33, 1.47, FL + 0.006, ['#c79e70', '#b98f62', '#cfa77a']);
  glow.plane(1.23, 1.15, '#fbf2dd', 0, 2.132, 0.91, { rot: [Math.PI / 2, 0, 0] });
  for (const z of [0.52, 0.78, 1.04, 1.30]) toon.box(1.24, 0.048, 0.06, '#b98a5d', 0, 2.10, z);
  toon.box(0.035, 0.07, 1.12, '#9c7550', 0.61, FL + 0.045, 0.91);
  toon.box(1.16, 0.07, 0.035, '#9c7550', 0, FL + 0.045, 0.345);
  toon.box(1.16, 0.07, 0.035, '#9c7550', 0, FL + 0.045, 1.475);
  addCabinLamp(glow, toon, -0.04, 2.10, 0.86, { r: 0.065 });

  // helm console (front wall), instrument pod & screens facing aft
  toon.rbox(0.98, 0.64, 0.25, 0.04, '#b98a5d', -0.04, 0.82, 1.345);
  toon.rbox(0.94, 0.32, 0.02, 0.012, '#f3e7cb', -0.04, 0.76, 1.474);
  toon.box(0.88, 0.03, 0.02, '#9c7550', -0.04, 0.60, 1.475);
  toon.rbox(1.02, 0.06, 0.32, 0.025, '#3d5a64', -0.04, 1.16, 1.335);
  toon.rbox(1.04, 0.035, 0.34, 0.015, '#d6a653', -0.04, 1.12, 1.335);
  // instrument pod standing on the console top (tilted screens)
  toon.rbox(0.60, 0.36, 0.10, 0.035, '#2f4c56', 0.04, 1.36, 1.30, 0, 0.24, 0);
  toon.rbox(0.64, 0.05, 0.16, 0.02, '#3d5a64', 0.04, 1.185, 1.32);
  DF('b_radar', 0.255, 0.222, [0.15, 1.63, 1.245], [0.24, Math.PI, 0]);
  DF('b_fish', 0.235, 0.184, [-0.17, 1.565, 1.245], [0.24, Math.PI, 0]);
  for (let i = 0; i < 5; i++) glow.sphere(0.011, i === 0 ? '#ffb15c' : i === 2 ? '#ff8a6a' : '#9ff3e0', -0.14 + i * 0.035, 1.205, 1.262, { seg: 6 });
  for (let i = 0; i < 3; i++) glow.sphere(0.01, i === 1 ? '#ffe27a' : '#9ff3e0', 0.30 + i * 0.03, 1.38, 1.258, { seg: 6 });
  // wheel (starboard helm)
  addWheel(toon, -0.20, 1.335, 1.10, { r: 0.18, tilt: 0.48, rim: '#b98a5d', spoke: '#e2c79a', hub: '#d6a653', knobColor: '#fff3c4' });
  toon.rbox(0.30, 0.14, 0.2, 0.03, '#9c7550', -0.20, 1.17, 1.13);
  // compass + throttle
  toon.cyl(0.062, 0.078, 0.09, '#d6a653', 0.33, 1.225, 1.24, { seg: 12 });
  toon.hemisphere(0.056, '#31545f', 0.33, 1.27, 1.24, { seg: 12, scale: [1, 0.8, 1] });
  glow.sphere(0.018, '#fff1b8', 0.33, 1.292, 1.24, { seg: 8 });
  toon.rbox(0.07, 0.05, 0.12, 0.02, '#3d5a64', -0.50, 1.20, 1.24);
  toon.cylBetween([-0.50, 1.21, 1.24], [-0.50, 1.34, 1.20], 0.014, 0.018, '#d9d3c2', { seg: 7 });
  toon.sphere(0.032, '#f07a55', -0.50, 1.345, 1.195, { seg: 10 });
  // thermos & mug on the console top near the doorway side
  toon.cyl(0.046, 0.046, 0.18, '#ef7d5b', 0.36, 1.30, 1.30, { seg: 14 });
  toon.cyl(0.042, 0.046, 0.035, '#f7efdc', 0.36, 1.405, 1.30, { seg: 14 });
  toon.cyl(0.036, 0.04, 0.05, '#31545f', 0.36, 1.448, 1.30, { seg: 12 });
  toon.cyl(0.048, 0.048, 0.03, '#f7efdc', 0.36, 1.228, 1.30, { seg: 14 });
  toon.box(0.062, 0.08, 0.012, '#f7efdc', 0.36, 1.31, 1.253);
  toon.cyl(0.05, 0.043, 0.085, '#fbf6ea', 0.22, 1.262, 1.30, { seg: 14 });
  toon.torus(0.05, 0.008, '#e35d4b', 0.22, 1.305, 1.30, { rot: [Math.PI / 2, 0, 0], tubularSeg: 5, radialSeg: 16 });
  toon.torus(0.03, 0.009, '#31545f', 0.172, 1.264, 1.30, { rot: [0, Math.PI / 2, 0], arc: Math.PI, tubularSeg: 5, radialSeg: 10 });
  toon.cyl(0.041, 0.039, 0.006, '#7a5433', 0.22, 1.294, 1.30, { seg: 12 });

  // skipper's pedestal seat
  toon.cyl(0.06, 0.085, 0.34, '#3d5a64', -0.22, 0.63, 0.72, { seg: 10 });
  toon.cyl(0.17, 0.19, 0.045, '#3d5a64', -0.22, 0.50, 0.72, { seg: 14 });
  toon.rbox(0.32, 0.09, 0.32, 0.04, '#93d4cc', -0.22, 0.86, 0.72);
  toon.box(0.30, 0.026, 0.30, '#f07a55', -0.22, 0.835, 0.72);
  toon.rbox(0.32, 0.24, 0.075, 0.035, '#a6dcd4', -0.22, 1.09, 0.59, 0, 0, 0);
  toon.box(0.30, 0.024, 0.03, '#f07a55', -0.22, 1.20, 0.565);
  toon.box(0.24, 0.02, 0.04, '#c59a68', -0.22, 0.52, 0.60);

  // port wall display: chart board, tide table, memo, clock, raincoat
  toon.rbox(0.035, 0.68, 0.40, 0.018, '#9a7550', 0.598, 1.56, 0.86);
  toon.box(0.045, 0.05, 0.11, '#d6a653', 0.582, 1.86, 0.86);
  DF('b_chart', 0.29, 0.352, [0.574, 1.565, 0.86], [0, -Math.PI / 2, 0.012]);
  glow.sphere(0.012, '#f4c646', 0.575, 1.845, 0.75, { seg: 6 }); glow.sphere(0.012, '#f4c646', 0.575, 1.845, 0.97, { seg: 6 });
  DF('b_tide', 0.165, 0.218, [0.622, 1.60, 0.50], [0, -Math.PI / 2, 0.03]);
  DF('b_note', 0.12, 0.09, [0.622, 1.345, 0.51], [0, -Math.PI / 2, -0.05]);
  glow.sphere(0.011, '#e35d4b', 0.612, 1.79, 0.50, { seg: 6 });
  // brass clock
  toon.cyl(0.062, 0.068, 0.03, '#d6a653', 0.615, 1.85, 0.64, { seg: 14, rot: [0, 0, Math.PI / 2] });
  glow.plane(0.088, 0.088, '#fff8e8', 0.598, 1.85, 0.64, { rot: [0, -Math.PI / 2, 0.6] });
  // raincoat on the forward port wall
  addRaincoat(toon, [0.622, 1.09, 1.27], -Math.PI / 2, { scale: 0.93 });

  // photo taped inside the starboard window + omamori hanging in the doorway
  DF('b_photo', 0.15, 0.173, [-0.631, 1.66, 0.62], [0, -Math.PI / 2, 0.055]);
  DF('omamori', 0.105, 0.175, [0.34, 1.80, 0.352], [0, Math.PI, 0.08]);
  toon.sphere(0.013, '#e35d4b', 0.34, 1.895, 0.35, { seg: 7 });

  /* ---------------- lights, fenders, anchors ---------------- */
  addLight(rig, -0.02, 1.82, 0.86, { color: 0xffd6a0, intensity: 2.7, distance: 4.4 });
  addLight(rig, 0.26, 1.62, 0.42, { color: 0xffc98c, intensity: 1.4, distance: 2.8 });

  const fb = new Batch(toonVertexMaterial(), { name: 'boat-B-fenders' });
  const pivY = 0.60;
  const T = (x, y, z, o) => addTireFender(fb, x, y - pivY, z, { ...o, hangTop: 0.60 - pivY });
  // quay side = local +X
  T(HW(-1.55) + 0.035, 0.18, -1.55, { r: 0.14, tube: 0.05, outSide: 1 });
  T(HW(-0.80) + 0.035, 0.175, -0.80, { r: 0.15, tube: 0.054, outSide: 1 });
  T(HW(-0.05) + 0.035, 0.18, -0.05, { r: 0.145, tube: 0.052, outSide: 1 });
  T(HW(0.78) + 0.035, 0.19, 0.78, { r: 0.135, tube: 0.048, outSide: 1 });
  // camera side = local -X (spare fenders on the seaward rail)
  T(-HW(-1.25) - 0.035, 0.215, -1.25, { r: 0.14, tube: 0.05, outSide: -1, rope: '#f0e2c2' });
  T(-HW(0.18) - 0.035, 0.23, 0.18, { r: 0.13, tube: 0.047, outSide: -1, rope: '#f0e2c2' });
  T(-HW(0.86) - 0.035, 0.24, 0.86, { r: 0.12, tube: 0.044, outSide: -1, rope: '#f0e2c2' });
  const fg = new THREE.Group(); fg.position.set(0, pivY, 0);
  fb.into(fg); root.add(fg);
  rig.fenders = { group: fg, sign: 1, amp: 0.055, phase: 2.2 };

  rig.anchors = { bow: [0.0, 0.60, 1.96], stern: [0.46, 0.60, -1.98] };
  rig.ropeStyle = { color: '#ecdfc0', fleck: '#3b9db4' };
}

/* ============================================================================
 *  BOAT C — 汐風 · charter / pleasure boat with saloon, cockpit canopy frame,
 *  flybridge & radar dome.  L 4.9, B 2.0, ry π-0.07 @ (0.92, -0.35).
 *  Hero faces: stern/cockpit (-Z) & starboard (-X).
 * ========================================================================== */
function buildBoatC(X, rig) {
  const { root, toon, glow, glass, DF } = rig;
  const H = makeHull({ L: 4.9, beam: 2.0, sternHalf: 0.86, bowStart: 0.46, bowPow: 2.0, bowExp: 0.6, sheer: 0.62, bowRise: 0.24, keel: -0.38, keelRise: 0.38 });
  const DE = 0.46, CW = 0.82, Z0 = -0.55, Z1 = 1.15, FL = 0.50, EV = 2.20;
  const HW = (z, y = 0.20) => H.halfWidthAtY(clamp((z + H.L / 2) / H.L, 0.01, 0.99), y);
  const rng = rngFor(303);
  const TEAK = '#b98a5d', TEAK_D = '#8f6a47', CREAM = '#fbf7ec';

  /* ---------------- hull, deck, rails, paint & weather ---------------- */
  addHull(toon, H, [
    { v0: 0, v1: 0.07, c: '#a6e0d8' }, { v0: 0.07, v1: 0.52, c: '#f8f5eb' },
    { v0: 0.52, v1: 0.60, c: '#5cc4c6' }, { v0: 0.60, v1: 0.67, c: '#f07a55' },
    { v0: 0.67, v1: 0.86, c: '#f3efe2' }, { v0: 0.86, v1: 1, c: '#e36b4e' },
  ]);
  addInnerBulwark(toon, H, DE, '#ecdab9');
  addDeck(toon, H, DE, '#d2b78c');
  addSheerRail(toon, H, TEAK, 0.034, 0.012);
  // teak gunwale cap strips along the straight midship section (yacht touch)
  for (const side of [-1, 1]) {
    // narrow wooden cap inside the rail from z=-2.3..1.3
    for (let i = 0; i < 7; i++) {
      const z = -2.1 + i * 0.5;
      const hx = H.halfWidthAtY((z + H.L / 2) / H.L, DE + 0.04);
      toon.box(0.11, 0.03, 0.44, i % 2 ? '#c59a68' : '#b98a5d', side * (hx - 0.04), H.sheerY((z + H.L / 2) / H.L) - 0.035, z);
    }
  }
  addWeathering(toon, H, [
    { u: 0.13, side: -1 }, { u: 0.33, side: -1, rust: false }, { u: 0.55, side: -1 }, { u: 0.88, side: -1 },
    { u: 0.16, side: 1 }, { u: 0.40, side: 1 }, { u: 0.68, side: 1, rust: false },
  ]);
  addWetStreaks(toon, H, [
    { u: 0.10, side: -1, v0: 0.34, v1: 0.64, w: 0.055 }, { u: 0.30, side: -1, v0: 0.34, v1: 0.6, w: 0.04 },
    { u: 0.46, side: -1, v0: 0.36, v1: 0.62, w: 0.055 }, { u: 0.92, side: -1, v0: 0.26, v1: 0.46, w: 0.055 },
    { u: 0.22, side: 1, v0: 0.34, v1: 0.6, w: 0.05 }, { u: 0.56, side: 1, v0: 0.36, v1: 0.62, w: 0.05 },
  ]);
  // bow stem, anchor roller, windlass
  toon.cylBetween([0, 0.945, 2.405], [0, 0.10, 2.465], 0.034, 0.048, TEAK, { seg: 8 });
  toon.rbox(0.095, 0.08, 0.17, 0.03, '#d9d3c2', 0, 0.89, 2.42, 0, -0.3, 0);
  toon.cyl(0.055, 0.055, 0.14, '#c8c2b0', 0, 0.945, 2.48, { seg: 12, rot: [0, 0, Math.PI / 2] });
  // hull name & charter lettering on both topsides, bow numbers, stern
  DF('c_name', 0.64, 0.174, [-0.972, 0.40, -1.28], [0, -Math.PI / 2, 0]);
  DF('c_charter', 0.40, 0.10, [-0.952, 0.255, -1.28], [0, -Math.PI / 2, 0]);
  DF('c_name', 0.64, 0.174, [0.972, 0.40, -1.28], [0, Math.PI / 2, 0]);
  DF('c_charter', 0.40, 0.10, [0.952, 0.255, -1.28], [0, Math.PI / 2, 0]);
  DF('c_reg', 0.30, 0.062, [-0.612, 0.475, 1.70], [0, -Math.PI / 2 + 0.22, 0]);
  DF('c_reg', 0.30, 0.062, [0.612, 0.475, 1.70], [0, Math.PI / 2 - 0.22, 0]);
  DF('c_stern', 0.58, 0.171, [0, 0.41, -2.478], [0, Math.PI, 0]);
  DF('c_reg', 0.29, 0.06, [0, 0.245, -2.481], [0, Math.PI, 0]);

  /* ---------------- saloon shell ---------------- */
  const lin = '#f8ecd4';
  // aft wall: wide open sliding doorway + fixed pane (door leaf modelled separately, slid to port)
  addWall(toon, glow, glass, { axis: 'x', at: Z0, out: -1, u0: -CW, u1: CW, y0: 0.48, y1: EV, color: CREAM, liner: lin, frame: TEAK, frameW: 0.045, openings: [
    { a: -0.60, b: 0.36, ya: 0.515, yb: 1.98, glass: false, door: true, frame: TEAK },
    { a: 0.42, b: 0.74, ya: 1.14, yb: 1.92, sill: false, frameW: 0.04, frame: TEAK },
  ] });
  // sliding glass door leaf, slid to port over the fixed pane (keeps doorway fully open)
  glass.plane(0.31, 1.34, '#e9fbf8', 0.575, 1.24, -0.615);
  for (const sx of [0.395, 0.755]) toon.box(0.045, 1.43, 0.035, TEAK, sx, 1.24, -0.615);
  for (const yy of [0.535, 1.945]) toon.box(0.405, 0.05, 0.036, TEAK, 0.575, yy, -0.615);
  toon.box(0.03, 1.34, 0.03, TEAK, 0.505, 1.24, -0.615); // door pull stile
  toon.cyl(0.014, 0.014, 0.2, '#d6a653', 0.36, 1.24, -0.64, { seg: 8 });
  // starboard wall (-X, camera side): three picture windows
  addWall(toon, glow, glass, { axis: 'z', at: -CW, out: -1, u0: Z0, u1: Z1, y0: 0.48, y1: EV, color: CREAM, liner: lin, frame: CREAM, frameW: 0.045, openings: [
    { a: -0.36, b: 0.04, ya: 1.16, yb: 1.92, sill: true, sillColor: '#c59a68' },
    { a: 0.12, b: 0.44, ya: 1.16, yb: 1.92, sill: true, sillColor: '#c59a68' },
    { a: 0.52, b: 0.92, ya: 1.16, yb: 1.92, sill: true, sillColor: '#c59a68' },
  ] });
  // port wall (+X): one window aft, rest is the warm display wall (chart, tide, raincoat, screens)
  addWall(toon, glow, glass, { axis: 'z', at: CW, out: 1, u0: Z0, u1: Z1, y0: 0.48, y1: EV, color: CREAM, liner: lin, frame: CREAM, frameW: 0.045, openings: [
    { a: -0.36, b: 0.06, ya: 1.16, yb: 1.92, mv: 1, mullion: CREAM, sill: true, sillColor: '#c59a68' },
  ] });
  // front wall (+Z): two panoramic panes
  addWall(toon, glow, glass, { axis: 'x', at: Z1, out: 1, u0: -CW, u1: CW, y0: 0.48, y1: EV, color: CREAM, liner: lin, frame: CREAM, frameW: 0.045, openings: [
    { a: -0.62, b: -0.08, ya: 1.18, yb: 1.92, sill: true, sillColor: '#c59a68' },
    { a: 0.08, b: 0.62, ya: 1.18, yb: 1.92, sill: true, sillColor: '#c59a68' },
  ] });
  // corner posts (teak/cream) + exterior wainscot + coral pinstripe
  for (const sx of [-1, 1]) for (const z of [Z0, Z1]) {
    toon.box(0.09, EV - 0.48 + 0.03, 0.09, '#f7f2e4', sx * (CW + 0.004), (EV + 0.48) / 2, z);
    toon.rbox(0.105, 0.06, 0.105, 0.02, '#9bdcd5', sx * (CW + 0.004), 0.82, z);
    toon.box(0.035, EV - 0.92, 0.035, TEAK, sx * 0.985, 1.56, z + (z > 0 ? 0.045 : -0.045)); // slim teak corner trim
  }
  // wainscot bands
  toon.rbox(0.03, 0.42, 1.70, 0.012, '#a6e0d8', -CW - 0.040, 0.69, 0.30);
  toon.rbox(0.036, 0.032, 1.70, 0.012, '#f07a55', -CW - 0.044, 0.915, 0.30);
  toon.rbox(0.03, 0.42, 1.70, 0.012, '#a6e0d8', CW + 0.040, 0.69, 0.30);
  toon.rbox(0.036, 0.032, 1.70, 0.012, '#f07a55', CW + 0.044, 0.915, 0.30);
  // aft wall bands (skip the doorway)
  toon.rbox(0.34, 0.42, 0.03, 0.012, '#a6e0d8', -0.65, 0.69, Z0 - 0.040);
  toon.rbox(0.44, 0.42, 0.03, 0.012, '#a6e0d8', 0.60, 0.69, Z0 - 0.040);
  toon.rbox(0.36, 0.036, 0.036, 0.012, '#f07a55', -0.65, 0.915, Z0 - 0.044);
  toon.rbox(0.42, 0.036, 0.036, 0.012, '#f07a55', 0.58, 0.915, Z0 - 0.044);
  toon.rbox(1.64, 0.42, 0.03, 0.012, '#a6e0d8', 0, 0.69, Z1 + 0.040);
  toon.rbox(1.64, 0.036, 0.036, 0.012, '#f07a55', 0, 0.915, Z1 + 0.044);

  // roof: sea-glass fascia, cream top, teak drip edge
  toon.rbox(1.88, 0.17, 1.90, 0.065, '#9bdcd5', 0, 2.285, 0.30);
  toon.rbox(1.76, 0.08, 1.78, 0.035, '#fcf9f0', 0, 2.385, 0.30);
  toon.rbox(1.66, 0.035, 1.68, 0.015, TEAK, 0, 2.207, 0.30);
  for (const sx of [-1, 1]) for (const z of [-0.56, 1.16]) toon.box(0.13, 0.06, 0.1, '#f07a55', sx * 0.885, 2.29, z);

  /* ---------------- exterior dressing: plate, rings ---------------- */
  DF('c_charter', 0.40, 0.10, [-(CW + 0.062), 1.01, 0.62], [0, -Math.PI / 2, 0]);
  addLifeRing(toon, -(CW + 0.085), 0.86, -0.16, { r: 0.15, tube: 0.045, facing: '-x', color: '#f28a54', bandOff: 0.25 });
  addLifeRing(toon, 0.62, 0.84, -2.30, { r: 0.15, tube: 0.045, facing: '-z', color: '#f28a54', bandOff: 0.1, bracket: false });

  /* ---------------- cockpit (hero) ---------------- */
  // teak sole overlay
  toon.box(1.62, 0.035, 1.56, '#d0b386', 0, DE + 0.022, -1.50);
  for (let i = 0; i < 6; i++) toon.box(0.022, 0.039, 1.56, '#a98a60', -0.66 + i * 0.264, DE + 0.024, -1.50);
  // transom bench with cushions & pillows
  toon.rbox(1.36, 0.34, 0.36, 0.05, '#f6f1e2', 0, DE + 0.19, -2.14);
  toon.rbox(1.38, 0.10, 0.38, 0.045, '#93d4cc', 0, DE + 0.40, -2.14);
  toon.box(1.38, 0.028, 0.03, '#f07a55', 0, DE + 0.36, -1.955);
  toon.rbox(1.36, 0.34, 0.09, 0.04, '#fbf7ec', 0, DE + 0.61, -2.31, 0, -0.07, 0);
  toon.box(1.34, 0.028, 0.03, '#f07a55', 0, DE + 0.76, -2.275);
  // throw pillows
  toon.rbox(0.26, 0.20, 0.11, 0.05, '#f07a55', -0.42, DE + 0.54, -2.22, 0.2, -0.25, 0.08);
  toon.rbox(0.24, 0.19, 0.11, 0.05, '#fff4dd', 0.40, DE + 0.54, -2.22, -0.25, -0.25, -0.08);
  toon.rbox(0.2, 0.16, 0.1, 0.045, '#9bdcd5', 0.05, DE + 0.52, -2.24, 0.08, -0.2, 0.04);
  // cooler box
  toon.rbox(0.52, 0.30, 0.34, 0.05, '#fbf7ec', -0.42, DE + 0.19, -1.04, 0.07);
  toon.rbox(0.55, 0.08, 0.37, 0.03, '#9bdcd5', -0.42, DE + 0.37, -1.04, 0.07);
  toon.box(0.09, 0.07, 0.03, '#f07a55', -0.42, DE + 0.31, -0.868, 0.07);
  toon.torus(0.06, 0.014, '#e9e2d0', -0.66, DE + 0.31, -1.04, { rot: [Math.PI / 2, 0.07, 0], arc: Math.PI, tubularSeg: 5, radialSeg: 10 });
  // catch: crate + styro box + bucket + rope coil + gaff
  addFishCrate(toon, 0.14, DE + 0.03, -1.72, 0.28, { w: 0.4, h: 0.22, d: 0.29, fishN: 3, fishLen: 0.27, fishColor: '#f2b9a4', fishBack: '#d98272', fishFin: '#f4c646' });
  addStyroBox(toon, 0.58, DE + 0.03, -2.06, -0.1, { w: 0.42, h: 0.2, d: 0.29, strap: '#f07a55' });
  addBucket(toon, -0.68, DE + 0.03, -1.68, { r: 0.085, h: 0.18, color: '#9bdcd5', rim: '#fff4dd' });
  addCoil(toon, 0.58, DE + 0.03, -1.38, { r: 0.13, turns: 3, color: '#efe0bd', color2: '#e0bd8f' });
  addGaff(toon, [-0.68, DE + 0.10, -1.94], [0.12, DE + 0.14, -2.26], { rotY: 0.6 });
  addRoundBuoy(toon, -0.72, DE + 0.12, -0.86, 0.085, { color: '#f4c646', band: '#fff7e6', top: '#f07a55' });

  // canopy pipe frame (open) + striped sunshade over the forward bay
  // NOTE: forward starboard post top = local (-0.76, 2.50, -0.88) -> world (1.62, 1.88, 0.58) (tide-life drip point)
  for (const [px, pz] of [[-0.76, -0.88], [0.76, -0.88], [-0.82, -1.64], [0.82, -1.64]]) {
    const bx = px > 0 ? 1 : -1;
    const baseX = bx * (HW(pz, 0.56) - 0.12);
    toon.cylBetween([baseX, 0.82, pz], [px, 2.50, pz], 0.03, 0.034, '#f4eedc', { seg: 9 });
    toon.rbox(0.12, 0.06, 0.14, 0.025, '#d6a653', baseX, 0.85, pz);
    toon.sphere(0.044, '#d6a653', px, 2.50, pz, { seg: 8 });
  }
  for (const sx of [-1, 1]) {
    toon.tube([[sx * 0.76, 2.50, -0.84], [sx * 0.79, 2.51, -1.24], [sx * 0.82, 2.50, -1.68]], 0.032, '#f4eedc', { segments: 14, radial: 7 });
  }
  for (const z of [-0.88, -1.24, -1.64]) toon.cylBetween([-0.78, 2.51, z], [0.78, 2.51, z], 0.026, 0.026, '#f4eedc', { seg: 8 });
  // striped awning over the forward bay (z -0.90 .. -1.24)
  {
    const stripes = ['#fff4dd', '#9bdcd5', '#fff4dd', '#f4b596'];
    for (let i = 0; i < 8; i++) toon.rbox(0.186, 0.025, 0.36, 0.012, stripes[i % stripes.length], -0.665 + i * 0.19, 2.485, -1.065);
    // scalloped valance along the aft edge
    for (let i = 0; i < 8; i++) toon.rbox(0.16, 0.085, 0.02, 0.012, stripes[(i + 1) % stripes.length], -0.665 + i * 0.19, 2.41, -1.245);
    // rolled canvas + straps at the aft crossbar
    toon.cyl(0.052, 0.052, 1.36, '#f4b596', 0, 2.52, -1.28, { seg: 10, rot: [0, 0, Math.PI / 2] });
    for (const sx of [-0.42, 0, 0.42]) toon.torus(0.056, 0.013, '#fff4dd', sx, 2.52, -1.28, { rot: [0, 0, Math.PI / 2], tubularSeg: 5, radialSeg: 12 });
  }
  // fishing rods in holders on the starboard rail
  for (const [bx, bz, ax, ay, az] of [[-0.86, -1.92, -0.93, 2.55, -2.38], [-0.82, -2.12, -0.78, 2.35, -2.62], [0.86, -1.86, 0.94, 2.45, -2.3]]) {
    toon.cyl(0.028, 0.034, 0.2, '#e9e2d0', bx, 0.88, bz, { seg: 8, rot: [0.2, 0, bx < 0 ? 0.16 : -0.16] });
    toon.cylBetween([bx, 0.92, bz], [ax, ay, az], 0.015, 0.006, '#f3ead0', { seg: 7 });
    toon.cylBetween([ax, ay, az], [ax + (ax < 0 ? -0.08 : 0.08), ay + 0.14, az - 0.12], 0.006, 0.003, '#f3ead0', { seg: 6 });
    // reel
    toon.cyl(0.045, 0.05, 0.05, '#d6a653', bx + (bx < 0 ? -0.03 : 0.03), 1.05, bz - 0.04, { seg: 10, rot: [0, 0, Math.PI / 2] });
    toon.cyl(0.052, 0.052, 0.03, '#31545f', bx + (bx < 0 ? -0.055 : 0.055), 1.05, bz - 0.04, { seg: 10, rot: [0, 0, Math.PI / 2] });
    toon.sphere(0.022, '#d6a653', bx + (bx < 0 ? -0.075 : 0.075), 1.05, bz - 0.04, { seg: 8 });
  }
  // boarding ladder at the stern (folded) + transom cleat + bow cleat
  addCleat(toon, 0.0, DE, 2.16, { color: '#e9e2cf' });
  addCleat(toon, 0.60, DE, -2.14, { color: '#e9e2cf' });
  for (const sx of [-0.30, 0.30]) toon.cyl(0.02, 0.024, 0.42, '#e9e2d0', sx, 0.66, -2.40, { seg: 8 });
  for (const yy of [0.62, 0.78, 0.94]) toon.cylBetween([-0.30, yy, -2.40], [0.30, yy, -2.40], 0.018, 0.018, '#e9e2d0', { seg: 7 });
  // flybridge ladder hugging the starboard aft corner (base in the cockpit, top at the flybridge aft coaming)
  {
    const lx = 0.86, zB = -0.72, zT = -0.40, yB = 0.80, yT = 2.52;
    for (const dx of [-0.10, 0.10]) toon.cylBetween([lx + dx, yB, zB], [lx + dx, yT, zT], 0.018, 0.022, '#f4eedc', { seg: 8 });
    for (let i = 0; i < 5; i++) { const yy = 1.05 + i * 0.33; const tt = (yy - yB) / (yT - yB); toon.cylBetween([lx - 0.10, yy, lerp(zB, zT, tt)], [lx + 0.10, yy, lerp(zB, zT, tt)], 0.02, 0.02, TEAK, { seg: 8 }); }
    toon.cylBetween([lx - 0.10, yT, zT], [lx + 0.10, yT, zT], 0.022, 0.022, '#f4eedc', { seg: 8 });
  }
  // under-eave warm deck light by the door
  toon.cyl(0.045, 0.055, 0.055, '#3d5a64', -0.02, 2.145, -0.61, { seg: 10, rot: [Math.PI / 2, 0, 0] });
  glow.sphere(0.038, '#ffe6a6', -0.02, 2.145, -0.655, { seg: 10 });

  /* ---------------- flybridge ---------------- */
  // deck slab + low coamings
  toon.rbox(1.52, 0.07, 1.38, 0.03, '#d8c29c', 0, 2.465, 0.36);
  for (let i = 0; i < 5; i++) toon.box(0.018, 0.074, 1.34, '#b0905f', -0.56 + i * 0.28, 2.466, 0.36);
  for (const sx of [-1, 1]) toon.rbox(0.055, 0.26, 1.30, 0.025, '#fbf7ec', sx * 0.735, 2.61, 0.36);
  toon.rbox(1.5, 0.26, 0.055, 0.025, '#fbf7ec', 0, 2.61, -0.30);
  toon.rbox(1.52, 0.035, 0.075, 0.015, TEAK, 0, 2.75, -0.30);
  for (const sx of [-1, 1]) toon.rbox(0.075, 0.035, 1.32, 0.015, TEAK, sx * 0.735, 2.75, 0.36);
  // windscreen (three tinted panels framed in cream)
  for (const sx of [-0.68, -0.25, 0.25, 0.68]) toon.cyl(0.02, 0.024, 0.38, '#f4eedc', sx, 2.68, 1.03, { seg: 8 });
  glass.plane(0.42, 0.31, '#e9fbf8', -0.465, 2.655, 1.03, { rot: [-0.18, 0, 0] });
  glass.plane(0.46, 0.31, '#e9fbf8', 0.0, 2.655, 1.03, { rot: [-0.18, 0, 0] });
  glass.plane(0.42, 0.31, '#e9fbf8', 0.465, 2.655, 1.03, { rot: [-0.18, 0, 0] });
  toon.cylBetween([-0.71, 2.86, 1.065], [0.71, 2.86, 1.065], 0.026, 0.026, '#f4eedc', { seg: 8 });
  // helm console
  toon.rbox(0.74, 0.36, 0.28, 0.045, '#f6f1e2', -0.06, 2.675, 0.79);
  toon.rbox(0.78, 0.06, 0.32, 0.025, '#3d5a64', -0.06, 2.885, 0.79);
  toon.rbox(0.80, 0.035, 0.34, 0.015, '#d6a653', -0.06, 2.845, 0.79);
  toon.rbox(0.42, 0.035, 0.26, 0.015, '#f7f2e4', -0.06, 2.49, 0.79); // footrest
  addWheel(toon, -0.12, 3.035, 0.655, { r: 0.155, tilt: 0.5, rim: TEAK, spoke: '#e2c79a', hub: '#d6a653', knobColor: '#fff3c4' });
  toon.rbox(0.26, 0.12, 0.18, 0.03, TEAK_D, -0.12, 2.93, 0.70);
  toon.cyl(0.056, 0.07, 0.085, '#d6a653', 0.21, 2.955, 0.80, { seg: 12 });
  toon.hemisphere(0.052, '#31545f', 0.21, 2.998, 0.80, { seg: 12, scale: [1, 0.8, 1] });
  toon.rbox(0.07, 0.05, 0.11, 0.02, '#3d5a64', -0.46, 2.925, 0.77);
  toon.cylBetween([-0.46, 2.935, 0.77], [-0.46, 3.05, 0.72], 0.014, 0.018, '#d9d3c2', { seg: 7 });
  toon.sphere(0.03, '#f07a55', -0.46, 3.055, 0.715, { seg: 10 });
  for (let i = 0; i < 5; i++) glow.sphere(0.011, i === 1 ? '#ffe27a' : i === 3 ? '#ffb15c' : '#9ff3e0', -0.28 + i * 0.032, 2.918, 0.70, { seg: 6 });
  // two helm seats
  for (const sx of [-0.36, 0.16]) {
    toon.cyl(0.05, 0.075, 0.32, '#3d5a64', sx, 2.69, 0.40, { seg: 9 });
    toon.cyl(0.13, 0.15, 0.035, '#3d5a64', sx, 2.52, 0.40, { seg: 12 });
    toon.rbox(0.32, 0.095, 0.32, 0.045, '#fff4dd', sx, 2.855, 0.40);
    toon.box(0.30, 0.026, 0.30, '#f07a55', sx, 2.83, 0.40);
    toon.rbox(0.32, 0.28, 0.08, 0.035, '#fff4dd', sx, 3.05, 0.265, 0, 0.14, 0);
    toon.box(0.30, 0.026, 0.03, '#f07a55', sx, 3.17, 0.235);
    toon.rbox(0.2, 0.05, 0.2, 0.025, '#9bdcd5', sx, 2.925, 0.40);
  }
  // radar arch + dome + antennas + horn + burgee staff
  for (const sx of [-1, 1]) {
    toon.cylBetween([sx * 0.60, 2.50, -0.20], [sx * 0.58, 3.30, -0.32], 0.035, 0.042, '#f4eedc', { seg: 10 });
    toon.rbox(0.14, 0.06, 0.16, 0.025, '#d6a653', sx * 0.60, 2.52, -0.20);
  }
  toon.tube([[-0.66, 3.30, -0.32], [-0.44, 3.44, -0.33], [0, 3.49, -0.34], [0.44, 3.44, -0.33], [0.66, 3.30, -0.32]], 0.038, '#f4eedc', { segments: 22, radial: 8 });
  toon.rbox(0.5, 0.07, 0.36, 0.025, '#e9e3d2', 0, 3.505, -0.34);
  addRadarDome(toon, 0, 3.535, -0.34, 0.205, { seam: '#3b9db4', h: 0.21 });
  addAntenna(toon, -0.42, 3.42, -0.32, 0.78, { lean: [-0.03, -0.12], base: false });
  addAntenna(toon, 0.44, 3.42, -0.32, 0.66, { lean: [0.03, -0.1], base: false, tip: '#f07a55' });
  // loudhailer horn on the arch (starboard)
  toon.cyl(0.045, 0.06, 0.12, '#f4eedc', -0.52, 3.22, -0.12, { seg: 10, rot: [Math.PI / 2, 0, 0] });
  toon.cone(0.085, 0.17, '#fbf7ec', -0.52, 3.22, -0.024, { rot: [Math.PI / 2, 0, 0], seg: 12 });
  glow.plane(0.09, 0.09, '#ffe6a6', -0.52, 3.22, -0.19, { rot: [0, Math.PI, 0] });
  // burgee staff on the arch port side
  toon.cyl(0.014, 0.02, 0.66, '#f4eedc', 0.40, 3.47 + 0.33, -0.34, { seg: 8 });
  toon.sphere(0.03, '#d6a653', 0.40, 4.14, -0.34, { seg: 8 });
  addFlag(rig, 'c_flag', 0.54, 0.34, [0.415, 3.95, -0.34], { phase: 3.6, gust: 0.95, droop: 0.035 });

  /* ---------------- saloon interior ---------------- */
  addFloor(glow, -0.77, 0.77, -0.50, 1.11, FL + 0.006, ['#c79e70', '#b98f62', '#cfa77a']);
  // striped cabin rug
  const rug = ['#f07a55', '#fff4dd', '#9bdcd5', '#fff4dd', '#f07a55', '#fff4dd', '#9bdcd5', '#fff4dd', '#f07a55'];
  for (let i = 0; i < 9; i++) glow.plane(0.075, 0.86, rug[i], -0.22 + i * 0.075, FL + 0.012, 0.10, { rot: [-Math.PI / 2, 0, 0] });
  glow.plane(1.15, 1.16, '#fbf2dd', 0, 2.122, 0.30, { rot: [Math.PI / 2, 0, 0] });
  for (const z of [0.02, 0.30, 0.58, 0.86, 1.06]) toon.box(1.56, 0.05, 0.065, TEAK, 0, 2.088, z);
  toon.box(0.035, 0.07, 1.58, '#9c7550', 0.79, FL + 0.045, 0.30);
  toon.box(1.56, 0.07, 0.035, '#9c7550', 0, FL + 0.045, 1.115);
  addCabinLamp(glow, toon, -0.02, 2.10, 0.22, { r: 0.07 });
  addCabinLamp(glow, toon, 0.04, 2.10, 0.78, { r: 0.055 });

  // settee along the port side aft (z -0.14..0.54)
  toon.rbox(0.30, 0.34, 0.72, 0.035, TEAK, 0.66, 0.69, 0.20);
  toon.rbox(0.31, 0.11, 0.72, 0.05, '#93d4cc', 0.66, 0.915, 0.20);
  toon.box(0.03, 0.03, 0.70, '#f07a55', 0.505, 0.88, 0.20);
  toon.rbox(0.09, 0.30, 0.72, 0.04, '#a6dcd4', 0.755, 1.075, 0.20, 0, 0, -0.07);
  toon.box(0.025, 0.03, 0.70, '#f07a55', 0.735, 1.215, 0.20);
  // two throw pillows on the settee
  toon.rbox(0.12, 0.19, 0.2, 0.05, '#f07a55', 0.72, 1.03, 0.40, 0, 0, -0.1);
  toon.rbox(0.12, 0.17, 0.18, 0.045, '#fff4dd', 0.72, 1.03, 0.05, 0.1, 0, -0.08);
  // cafe / chart table on a pedestal with a chartplotter pod facing the aft-starboard view
  toon.cyl(0.04, 0.06, 0.24, '#3d5a64', 0.30, 0.62, 0.16, { seg: 10 });
  toon.cyl(0.15, 0.17, 0.035, '#3d5a64', 0.30, 0.515, 0.16, { seg: 14 });
  toon.rbox(0.50, 0.045, 0.48, 0.025, '#d8b88d', 0.30, 0.755, 0.16);
  toon.rbox(0.53, 0.02, 0.51, 0.01, '#b98a5d', 0.30, 0.735, 0.16);

  // port wall display: raincoat, tide table, chart board + memo, clock
  addRaincoat(toon, [0.79, 1.075, 0.38], -Math.PI / 2, { scale: 0.90 });
  DF('c_tide', 0.16, 0.212, [0.787, 1.64, 0.695], [0, -Math.PI / 2, 0.03]);
  DF('c_note', 0.11, 0.083, [0.787, 1.40, 0.70], [0, -Math.PI / 2, -0.05]);
  toon.rbox(0.035, 0.62, 0.28, 0.018, '#9a7550', 0.77, 1.53, 0.98);
  toon.box(0.045, 0.05, 0.1, '#d6a653', 0.752, 1.82, 0.98);
  DF('c_chart', 0.235, 0.285, [0.747, 1.53, 0.98], [0, -Math.PI / 2, 0.012]);
  glow.sphere(0.012, '#f4c646', 0.748, 1.805, 0.90, { seg: 6 }); glow.sphere(0.012, '#f4c646', 0.748, 1.805, 1.06, { seg: 6 });
  // brass clock above the chart board
  toon.cyl(0.055, 0.06, 0.03, '#d6a653', 0.786, 1.90, 0.98, { seg: 14, rot: [0, 0, Math.PI / 2] });
  glow.plane(0.08, 0.08, '#fff8e8', 0.768, 1.90, 0.98, { rot: [0, -Math.PI / 2, 0.5] });

  // chartplotter pod on the table, its two glowing screens aimed at the hero camera through the open saloon door
  // (yaw PY: face normal ≈ local (-0.62, 0, -0.78) = toward the starboard-aft camera)
  const PY = -2.47;
  toon.rbox(0.16, 0.09, 0.13, 0.03, '#31545f', 0.30, 0.815, 0.12, PY);
  toon.rbox(0.46, 0.28, 0.10, 0.04, '#2f4c56', 0.30, 0.97, 0.13, PY);
  toon.rbox(0.48, 0.03, 0.12, 0.015, '#3d5a64', 0.30, 1.115, 0.13, PY);
  DF('c_radar', 0.20, 0.174, [0.342, 0.972, 0.030], [0, PY, 0]);
  DF('c_fish', 0.185, 0.145, [0.189, 0.965, 0.151], [0, PY, 0]);
  glow.sphere(0.012, '#ffe27a', 0.396, 0.848, -0.012, { seg: 6 });
  glow.sphere(0.012, '#ffb15c', 0.374, 0.848, 0.006, { seg: 6 });
  glow.sphere(0.012, '#9ff3e0', 0.128, 0.848, 0.200, { seg: 6 });
  // folded paper chartlet & pencil beside the pod
  toon.rbox(0.15, 0.012, 0.11, 0.008, '#fbf4e2', 0.49, 0.785, 0.285, 0.22);

  // sideboard / coffee station under the chart board: thermos, enamel mug, flowers
  toon.rbox(0.26, 0.54, 0.54, 0.035, TEAK, 0.70, 0.77, 0.83);
  toon.rbox(0.29, 0.055, 0.58, 0.02, '#d8b88d', 0.70, 1.045, 0.83);
  toon.rbox(0.02, 0.34, 0.42, 0.02, '#f7efdc', 0.568, 0.76, 0.83);
  toon.box(0.03, 0.03, 0.08, '#d6a653', 0.552, 0.82, 0.83);
  toon.cyl(0.044, 0.044, 0.175, '#ef7d5b', 0.70, 1.16, 0.63, { seg: 14 });
  toon.cyl(0.04, 0.044, 0.034, '#f7efdc', 0.70, 1.263, 0.63, { seg: 14 });
  toon.cyl(0.035, 0.039, 0.048, '#31545f', 0.70, 1.303, 0.63, { seg: 12 });
  toon.cyl(0.046, 0.046, 0.03, '#f7efdc', 0.70, 1.09, 0.63, { seg: 14 });
  toon.box(0.06, 0.078, 0.012, '#f7efdc', 0.70, 1.175, 0.586);
  toon.cyl(0.05, 0.043, 0.085, '#fbf6ea', 0.70, 1.122, 0.75, { seg: 14 });
  toon.torus(0.05, 0.008, '#e35d4b', 0.70, 1.165, 0.75, { rot: [Math.PI / 2, 0, 0], tubularSeg: 5, radialSeg: 16 });
  toon.torus(0.03, 0.009, '#31545f', 0.652, 1.124, 0.75, { rot: [0, Math.PI / 2, 0], arc: Math.PI, tubularSeg: 5, radialSeg: 10 });
  toon.cyl(0.041, 0.039, 0.006, '#7a5433', 0.70, 1.155, 0.75, { seg: 12 });
  toon.cyl(0.035, 0.05, 0.12, '#9bdcd5', 0.70, 1.135, 1.00, { seg: 12 });
  for (const [fx, fz, fc] of [[-0.04, -0.02, '#f7b0a0'], [0.035, 0.02, '#ffe27a'], [0.0, 0.045, '#fff4dd']]) {
    toon.cylBetween([0.70, 1.19, 1.00], [0.70 + fx, 1.32, 1.00 + fz], 0.008, 0.006, '#6fa97b', { seg: 5 });
    toon.sphere(0.034, fc, 0.70 + fx, 1.33, 1.00 + fz, { seg: 9, scale: [1, 0.75, 1] });
  }

  // photo inside the middle starboard pane, omamori hanging in the doorway
  DF('c_photo', 0.15, 0.173, [-0.802, 1.66, 0.24], [0, -Math.PI / 2, 0.05]);
  DF('omamori', 0.105, 0.175, [0.27, 1.80, -0.60], [0, Math.PI, 0.075]);
  toon.sphere(0.013, '#e35d4b', 0.27, 1.895, -0.60, { seg: 7 });

  /* ---------------- lights, fenders, anchors ---------------- */
  addLight(rig, 0.06, 1.83, 0.40, { color: 0xffd6a0, intensity: 2.9, distance: 4.8 });
  addLight(rig, 0.22, 1.55, 0.88, { color: 0xffc98c, intensity: 1.3, distance: 2.9 });

  const fb = new Batch(toonVertexMaterial(), { name: 'boat-C-fenders' });
  const pivY = 0.62;
  const T = (x, y, z, o) => addTireFender(fb, x, y - pivY, z, { ...o, hangTop: 0.62 - pivY });
  // quay side = local +X
  T(HW(-1.95) + 0.04, 0.19, -1.95, { r: 0.145, tube: 0.052, outSide: 1 });
  T(HW(-1.15) + 0.04, 0.185, -1.15, { r: 0.155, tube: 0.056, outSide: 1 });
  T(HW(-0.32) + 0.04, 0.19, -0.32, { r: 0.15, tube: 0.054, outSide: 1 });
  T(HW(0.56) + 0.04, 0.20, 0.56, { r: 0.14, tube: 0.05, outSide: 1 });
  // seaward / camera side = local -X
  T(-HW(-1.62) - 0.04, 0.225, -1.62, { r: 0.15, tube: 0.054, outSide: -1, rope: '#f0e2c2' });
  T(-HW(-0.78) - 0.04, 0.23, -0.78, { r: 0.14, tube: 0.05, outSide: -1, rope: '#f0e2c2' });
  T(-HW(0.06) - 0.04, 0.24, 0.06, { r: 0.13, tube: 0.047, outSide: -1, rope: '#f0e2c2' });
  const fg = new THREE.Group(); fg.position.set(0, pivY, 0);
  fb.into(fg); root.add(fg);
  rig.fenders = { group: fg, sign: 1, amp: 0.055, phase: 4.1 };

  rig.anchors = { bow: [0.0, 0.60, 2.16], stern: [0.60, 0.60, -2.14] };
  rig.ropeStyle = { color: '#ecdfc0', fleck: '#3b9db4' };
  rig.perch = null;
}
/* ============================================================================
 *  BOAT D — 白波 · small cuddy skiff with outboard, double-ended charm
 *  L 3.55, B 1.36, ry -π/2+0.05 @ (6.35, -4.42).  Hero faces: port (+X) & stern (-Z).
 * ========================================================================== */
function buildBoatD(X, rig) {
  const { root, toon, glow, glass, DF } = rig;
  // LAYOUT.boats D was retuned by the lead to length 3.45 / beam 1.34; scale the finished cuddy skiff (built at 3.55 x 1.36) to match
  root.scale.setScalar(0.9725);
  const H = makeHull({ L: 3.55, beam: 1.36, sternHalf: 0.82, bowStart: 0.44, bowPow: 2.1, bowExp: 0.62, sheer: 0.54, bowRise: 0.20, keel: -0.32, keelRise: 0.34 });
  const DE = 0.41, CW = 0.50, Z0 = 0.20, Z1 = 1.05, FL = 0.44, EV = 1.50;
  const HW = (z, y = 0.18) => H.halfWidthAtY(clamp((z + H.L / 2) / H.L, 0.01, 0.99), y);
  const TEAK = '#b98a5d', CREAM = '#fbf7ec';

  /* ---------------- hull, deck, paint, weather ---------------- */
  addHull(toon, H, [
    { v0: 0, v1: 0.09, c: '#9fe3d8' }, { v0: 0.09, v1: 0.56, c: '#f8f5eb' },
    { v0: 0.56, v1: 0.65, c: '#f07a55' }, { v0: 0.65, v1: 0.86, c: '#f4f0e4' }, { v0: 0.86, v1: 1, c: '#e36b4e' },
  ]);
  addInnerBulwark(toon, H, DE, '#ecdab9');
  addDeck(toon, H, DE, '#d6bf98');
  addSheerRail(toon, H, TEAK, 0.026, 0.01);
  addWeathering(toon, H, [
    { u: 0.16, side: 1 }, { u: 0.42, side: 1, rust: false }, { u: 0.68, side: 1 }, { u: 0.9, side: 1 },
    { u: 0.22, side: -1 }, { u: 0.56, side: -1, rust: false }, { u: 0.82, side: -1 },
  ]);
  addWetStreaks(toon, H, [
    { u: 0.14, side: 1, v0: 0.34, v1: 0.62, w: 0.05 }, { u: 0.4, side: 1, v0: 0.34, v1: 0.6, w: 0.035 },
    { u: 0.92, side: 1, v0: 0.25, v1: 0.45, w: 0.05 }, { u: 0.24, side: -1, v0: 0.34, v1: 0.62, w: 0.045 },
    { u: 0.66, side: -1, v0: 0.36, v1: 0.6, w: 0.045 },
  ]);
  // stem strip
  toon.cylBetween([0, 0.745, 1.76], [0, 0.08, 1.80], 0.024, 0.034, TEAK, { seg: 8 });
  toon.rbox(0.07, 0.06, 0.12, 0.02, '#d9d3c2', 0, 0.695, 1.77, 0, -0.3, 0);

  // hull names & numbers
  DF('d_name', 0.56, 0.146, [0.678, 0.315, -0.36], [0, Math.PI / 2, 0]);
  DF('d_name', 0.56, 0.146, [-0.678, 0.315, -0.36], [0, -Math.PI / 2, 0]);
  DF('d_reg', 0.27, 0.056, [0.412, 0.445, 1.27], [0, Math.PI / 2 - 0.24, 0]);
  DF('d_reg', 0.27, 0.056, [-0.412, 0.445, 1.27], [0, -Math.PI / 2 + 0.24, 0]);
  DF('d_stern', 0.36, 0.104, [0.34, 0.315, -1.79], [0, Math.PI, 0]);
  DF('d_reg', 0.24, 0.05, [0.34, 0.20, -1.793], [0, Math.PI, 0]);

  /* ---------------- cuddy shell ---------------- */
  const lin = '#f7ead0';
  // port wall (+X, camera side): wide low window
  addWall(toon, glow, glass, { axis: 'z', at: CW, out: 1, u0: Z0, u1: Z1, y0: 0.42, y1: EV, color: CREAM, liner: lin, frame: '#fbf6ea', frameW: 0.038, openings: [
    { a: 0.42, b: 0.92, ya: 1.00, yb: 1.40, sill: true, frameW: 0.04 },
  ] });
  // starboard wall (-X): window + interior display wall
  addWall(toon, glow, glass, { axis: 'z', at: -CW, out: -1, u0: Z0, u1: Z1, y0: 0.42, y1: EV, color: CREAM, liner: lin, frame: '#fbf6ea', frameW: 0.038, openings: [
    { a: 0.52, b: 0.90, ya: 1.04, yb: 1.38, sill: true, frameW: 0.04 },
  ] });
  // aft wall (-Z): open doorway toward port + little window
  addWall(toon, glow, glass, { axis: 'x', at: Z0, out: -1, u0: -CW, u1: CW, y0: 0.42, y1: EV, color: CREAM, liner: lin, frame: TEAK, frameW: 0.04, openings: [
    { a: -0.06, b: 0.30, ya: 0.455, yb: 1.40, glass: false, door: true, frame: TEAK },
    { a: -0.40, b: -0.14, ya: 1.06, yb: 1.38, glass: true, frameW: 0.036 },
  ] });
  // front wall (+Z)
  addWall(toon, glow, glass, { axis: 'x', at: Z1, out: 1, u0: -CW, u1: CW, y0: 0.42, y1: EV, color: CREAM, liner: lin, frame: '#fbf6ea', frameW: 0.038, openings: [
    { a: -0.36, b: -0.06, ya: 1.06, yb: 1.38, glass: true, frameW: 0.036 },
    { a: 0.06, b: 0.36, ya: 1.06, yb: 1.38, glass: true, frameW: 0.036 },
  ] });
  // corners, wainscot, pinstripe
  for (const sx of [-1, 1]) for (const z of [Z0, Z1]) {
    toon.box(0.07, EV - 0.42 + 0.025, 0.07, '#f7f2e4', sx * (CW + 0.004), (EV + 0.42) / 2, z);
    toon.rbox(0.084, 0.045, 0.084, 0.015, '#9bdcd5', sx * (CW + 0.004), 0.60, z);
  }
  toon.rbox(0.026, 0.36, 0.88, 0.012, '#a6e0d8', CW + 0.035, 0.60, 0.625);
  toon.rbox(0.03, 0.028, 0.88, 0.01, '#f07a55', CW + 0.038, 0.795, 0.625);
  toon.rbox(0.026, 0.36, 0.88, 0.012, '#a6e0d8', -CW - 0.035, 0.60, 0.625);
  toon.rbox(0.03, 0.028, 0.88, 0.01, '#f07a55', -CW - 0.038, 0.795, 0.625);
  toon.rbox(0.36, 0.36, 0.026, 0.012, '#a6e0d8', -0.33, 0.60, Z0 - 0.035);
  toon.rbox(0.16, 0.36, 0.026, 0.012, '#a6e0d8', 0.43, 0.60, Z0 - 0.035);
  toon.rbox(0.36, 0.028, 0.03, 0.01, '#f07a55', -0.33, 0.795, Z0 - 0.038);
  toon.rbox(0.16, 0.028, 0.03, 0.01, '#f07a55', 0.43, 0.795, Z0 - 0.038);
  toon.rbox(0.98, 0.36, 0.026, 0.012, '#a6e0d8', 0, 0.60, Z1 + 0.035);
  toon.rbox(0.98, 0.028, 0.03, 0.01, '#f07a55', 0, 0.795, Z1 + 0.038);

  // roof: coral-striped sea-glass fascia + cream top + teak lip
  toon.rbox(1.18, 0.12, 1.02, 0.045, '#9bdcd5', 0, 1.565, 0.625);
  toon.rbox(1.10, 0.065, 0.94, 0.03, '#fcf9f0', 0, 1.665, 0.625);
  toon.rbox(1.04, 0.03, 0.88, 0.012, TEAK, 0, 1.497, 0.625);
  for (const sx of [-1, 1]) for (const z of [0.16, 1.10]) toon.box(0.1, 0.05, 0.07, '#f07a55', sx * 0.55, 1.565, z);
  // roof grab rails
  for (const sx of [-1, 1]) {
    for (const z of [0.32, 0.86]) toon.cyl(0.016, 0.02, 0.19, '#e3d9c2', sx * 0.43, 1.785, z, { seg: 8 });
    toon.tube([[sx * 0.43, 1.88, 0.27], [sx * 0.43, 1.90, 0.58], [sx * 0.43, 1.88, 0.92]], 0.02, '#f4edd9', { segments: 12, radial: 6 });
    toon.sphere(0.03, '#d6a653', sx * 0.43, 1.88, 0.27, { seg: 7 }); toon.sphere(0.03, '#d6a653', sx * 0.43, 1.88, 0.92, { seg: 7 });
  }
  // tiny radar dome, anchor light mast, antenna, flag staff, roof life ring & rolled tarp
  addRadarDome(toon, -0.22, 1.70, 0.94, 0.092, { seam: '#f07a55', h: 0.1 });
  toon.cyl(0.016, 0.024, 0.36, '#f4eedc', 0.32, 1.70 + 0.18, 0.95, { seg: 8 });
  glow.sphere(0.034, '#fff3c4', 0.32, 2.08, 0.95, { seg: 9 });
  toon.cyl(0.028, 0.032, 0.03, '#3a5a64', 0.32, 2.055, 0.95, { seg: 8 });
  addAntenna(toon, -0.42, 1.70, 0.34, 0.64, { lean: [-0.03, -0.1] });
  toon.cyl(0.013, 0.02, 0.7, '#f4eedc', 0.40, 1.70 + 0.35, 0.24, { seg: 8 });
  toon.sphere(0.028, '#d6a653', 0.40, 2.42, 0.24, { seg: 7 });
  addFlag(rig, 'd_flag', 0.36, 0.21, [0.412, 2.24, 0.24], { phase: 5.1, gust: 0.8, droop: 0.03 });
  addLifeRing(toon, 0.09, 1.735, 0.58, { r: 0.105, tube: 0.033, facing: 'flat', color: '#f28a54' });
  for (let i = 0; i < 3; i++) toon.cyl(0.04, 0.044, 0.04, i === 1 ? '#d9d3c2' : '#2f5c67', 0.09 + Math.cos(i * 2.1) * 0.06, 1.735, 0.58 + Math.sin(i * 2.1) * 0.06, { seg: 8 });
  toon.rbox(0.42, 0.105, 0.16, 0.04, '#8fc6c2', -0.02, 1.765, 0.32, 0, 0, 0.03);
  toon.box(0.028, 0.11, 0.165, '#f4c646', -0.14, 1.765, 0.32); toon.box(0.028, 0.11, 0.165, '#f4c646', 0.12, 1.765, 0.32);

  // exterior dressing: port life ring, plate
  addLifeRing(toon, CW + 0.068, 0.80, 0.48, { r: 0.115, tube: 0.036, facing: '+x', color: '#f28a54', bandOff: 0.3 });
  DF('d_plate', 0.26, 0.063, [CW + 0.046, 0.655, 0.94], [0, Math.PI / 2, 0]);

  /* ---------------- foredeck & cockpit clutter ---------------- */
  addCleat(toon, 0.0, DE, 1.58, { color: '#e9e2cf' });
  addCleat(toon, 0.38, DE, -1.58, { color: '#e9e2cf' });
  // low bow rail
  for (const side of [1, -1]) {
    for (const [px, pz] of [[0.30, 1.24], [0.17, 1.58]]) toon.cyl(0.016, 0.02, 0.32, '#f1ebda', side * px, DE + 0.16, pz, { seg: 7 });
    toon.tube([[side * 0.31, DE + 0.32, 1.22], [side * 0.27, DE + 0.335, 1.42], [side * 0.17, DE + 0.34, 1.62], [0, DE + 0.345, 1.72]], 0.019, '#f1ebda', { segments: 16, radial: 6, tension: 0.3 });
  }
  addCoil(toon, -0.20, DE, 1.42, { r: 0.105, turns: 2, color: '#efe0bd', color2: '#e0bd8f' });
  addFishCrate(toon, 0.26, DE, 1.36, -0.2, { w: 0.3, h: 0.17, d: 0.22, color: '#3d8fc4', color2: '#2e6f9e', fishN: 4, fishLen: 0.21 });
  addBucket(toon, 0.40, DE, 1.12, { r: 0.062, h: 0.13, color: '#f4c646', rim: '#fff4dd' });
  // aft deck: fish crate, styro, bucket, coil, net heap, gaff, buoy
  addFishCrate(toon, -0.28, DE, -0.62, 0.22, { w: 0.34, h: 0.19, d: 0.25, fishN: 3, fishLen: 0.22 });
  addStyroBox(toon, 0.20, DE, -1.03, -0.12, { w: 0.4, h: 0.18, d: 0.27, strap: '#3b9db4' });
  addBucket(toon, 0.38, DE, -0.42, { r: 0.066, h: 0.15, color: '#8fd3cf', rim: '#fff4dd' });
  addCoil(toon, 0.30, DE, -0.16, { r: 0.105, turns: 2, color: '#efe0bd', color2: '#e0bd8f' });
  addNetHeap(toon, -0.30, DE, -1.28, { scale: 0.78, seed: 13 });
  addRoundBuoy(toon, 0.36, DE + 0.095, -0.82, 0.08, { color: '#f4c646', band: '#fff7e6', top: '#f07a55' });
  addGaff(toon, [-0.44, DE + 0.07, -0.30], [-0.28, DE + 0.11, -1.12], { rotY: 0.5 });
  // stern rail posts + tube, working rails
  for (const side of [-1, 1]) {
    for (const [px, pz] of [[0.615, -0.38], [0.60, -1.02], [0.49, -1.56]]) {
      toon.cyl(0.017, 0.021, 0.36, '#f1ebda', side * px, DE + 0.18, pz, { seg: 7 });
      toon.sphere(0.026, '#d6a653', side * px, DE + 0.365, pz, { seg: 7 });
    }
    toon.tube([[side * 0.62, DE + 0.35, -0.34], [side * 0.61, DE + 0.37, -1.0], [side * 0.50, DE + 0.35, -1.56], [side * 0.26, DE + 0.35, -1.72]], 0.021, '#f1ebda', { segments: 20, radial: 6, tension: 0.3 });
  }
  // outboard motor on the transom (centre) & a little stern sternpost box
  toon.rbox(0.5, 0.34, 0.14, 0.04, '#e9e3d2', 0, DE + 0.17, -1.80);
  addOutboard(toon, 0, DE - 0.07, -1.88, { scale: 0.95, accent: '#3b9db4', tiller: false });
  // small stern light
  toon.cyl(0.014, 0.018, 0.36, '#f4eedc', -0.44, DE + 0.18, -1.62, { seg: 7 });
  glow.sphere(0.03, '#ffd9a0', -0.44, DE + 0.4, -1.62, { seg: 8 });

  /* ---------------- cuddy interior ---------------- */
  addFloor(glow, -0.455, 0.455, 0.225, 1.025, FL + 0.006, ['#c79e70', '#b98f62', '#cfa77a']);
  glow.plane(0.91, 0.82, '#fbf2dd', 0, 1.442, 0.63, { rot: [Math.PI / 2, 0, 0] });
  for (const z of [0.34, 0.62, 0.90]) toon.box(0.92, 0.04, 0.05, '#b98a5d', 0, 1.42, z);
  toon.box(0.028, 0.06, 0.80, '#9c7550', 0.46, FL + 0.04, 0.63);
  toon.box(0.86, 0.06, 0.028, '#9c7550', 0, FL + 0.04, 0.235);
  addCabinLamp(glow, toon, 0.03, 1.43, 0.60, { r: 0.045 });

  // helm console
  toon.rbox(0.74, 0.42, 0.18, 0.03, '#b98a5d', 0.0, 0.65, 0.945);
  toon.rbox(0.70, 0.24, 0.02, 0.01, '#f3e7cb', 0.0, 0.62, 1.04);
  toon.rbox(0.78, 0.05, 0.22, 0.02, '#3d5a64', 0.0, 0.88, 0.94);
  toon.rbox(0.8, 0.03, 0.24, 0.012, '#d6a653', 0.0, 0.85, 0.94);
  addWheel(toon, 0.14, 1.035, 0.84, { r: 0.125, tilt: 0.5, rim: TEAK, spoke: '#e2c79a', hub: '#d6a653', knobColor: '#fff3c4', spokes: 5 });
  toon.cyl(0.05, 0.065, 0.075, '#d6a653', 0.35, 0.94, 0.94, { seg: 12 });
  toon.hemisphere(0.046, '#31545f', 0.35, 0.978, 0.94, { seg: 12, scale: [1, 0.8, 1] });
  for (let i = 0; i < 3; i++) glow.sphere(0.009, i === 0 ? '#ffe27a' : '#9ff3e0', -0.32 + i * 0.03, 0.905, 0.84, { seg: 6 });
  // thermos + enamel mug on the console
  toon.cyl(0.035, 0.035, 0.15, '#ef7d5b', 0.34, 1.00, 0.92, { seg: 12 });
  toon.cyl(0.031, 0.035, 0.028, '#f7efdc', 0.34, 1.089, 0.92, { seg: 12 });
  toon.cyl(0.028, 0.031, 0.038, '#31545f', 0.34, 1.122, 0.92, { seg: 10 });
  toon.cyl(0.037, 0.037, 0.024, '#f7efdc', 0.34, 0.932, 0.92, { seg: 12 });
  toon.cyl(0.042, 0.036, 0.07, '#fbf6ea', 0.22, 0.953, 0.92, { seg: 12 });
  toon.torus(0.042, 0.007, '#e35d4b', 0.22, 0.988, 0.92, { rot: [Math.PI / 2, 0, 0], tubularSeg: 5, radialSeg: 14 });
  toon.torus(0.026, 0.007, '#31545f', 0.18, 0.955, 0.92, { rot: [0, Math.PI / 2, 0], arc: Math.PI, tubularSeg: 5, radialSeg: 10 });

  // fish finder on the starboard interior wall + wooden board
  toon.rbox(0.03, 0.32, 0.30, 0.015, '#9a7550', -0.468, 1.21, 0.62);
  DF('d_fish', 0.21, 0.165, [-0.449, 1.245, 0.62], [0, Math.PI / 2, 0]);
  toon.sphere(0.011, '#ffe27a', -0.446, 1.09, 0.54, { seg: 6 }); toon.sphere(0.011, '#9ff3e0', -0.446, 1.09, 0.58, { seg: 6 });
  // chart board on the aft interior wall
  toon.rbox(0.25, 0.29, 0.025, 0.012, '#9a7550', -0.25, 1.17, 0.232);
  DF('d_chart', 0.20, 0.242, [-0.25, 1.17, 0.25], [0, 0, 0.015]);
  glow.sphere(0.01, '#f4c646', -0.34, 1.30, 0.252, { seg: 6 }); glow.sphere(0.01, '#f4c646', -0.16, 1.30, 0.252, { seg: 6 });
  // little yellow raincoat on a hook on the starboard wall
  addRaincoat(toon, [-0.468, 0.535, 0.92], Math.PI / 2, { scale: 0.6 });
  // photo + omamori on the port window inside
  DF('d_photo', 0.115, 0.133, [CW - 0.034, 1.245, 0.60], [0, Math.PI / 2, 0.06]);
  DF('omamori', 0.082, 0.137, [CW - 0.038, 1.265, 0.85], [0, Math.PI / 2, -0.09]);
  toon.sphere(0.011, '#e35d4b', CW - 0.05, 1.345, 0.85, { seg: 6 });
  // little floor cooler/stool
  toon.rbox(0.24, 0.26, 0.24, 0.04, '#93d4cc', -0.22, 0.57, 0.54);
  toon.rbox(0.25, 0.06, 0.25, 0.025, '#fff4dd', -0.22, 0.71, 0.54);
  toon.box(0.25, 0.025, 0.25, '#f07a55', -0.22, 0.68, 0.54);

  /* ---------------- lights, fenders, anchors ---------------- */
  addLight(rig, 0.02, 1.26, 0.64, { color: 0xffd6a0, intensity: 2.2, distance: 3.4 });

  const fb = new Batch(toonVertexMaterial(), { name: 'boat-D-fenders' });
  const pivY = 0.54;
  const T = (x, y, z, o) => addTireFender(fb, x, y - pivY, z, { ...o, hangTop: 0.54 - pivY });
  T(HW(-1.04) + 0.03, 0.18, -1.04, { r: 0.115, tube: 0.042, outSide: 1, rope: '#f0e2c2' });
  T(HW(0.50) + 0.03, 0.19, 0.50, { r: 0.115, tube: 0.042, outSide: 1, rope: '#f0e2c2' });
  T(HW(0.99) + 0.03, 0.195, 0.99, { r: 0.105, tube: 0.039, outSide: 1, rope: '#f0e2c2' });
  T(-HW(-0.55) - 0.03, 0.2, -0.55, { r: 0.125, tube: 0.046, outSide: -1 });
  T(-HW(0.30) - 0.03, 0.215, 0.30, { r: 0.115, tube: 0.042, outSide: -1 });
  const fg = new THREE.Group(); fg.position.set(0, pivY, 0);
  fb.into(fg); root.add(fg);
  rig.fenders = { group: fg, sign: 0.6, amp: 0.05, phase: 1.4 };

  rig.anchors = { bow: [0.0, 0.56, 1.58], stern: [0.38, 0.56, -1.58] };
  rig.ropeStyle = { color: '#ecdfc0', fleck: '#f07a55' };
}

/* ============================================================================
 *  FLAGS, LIGHTS, MOORING ROPES, BUOY & THE FACTORY
 * ========================================================================== */

function addFlag(rig, key, w, h, pos, o = {}) {
  const rect = rig.atlas.uv[key];
  const cols = 10, rows = 4;
  const n = (cols + 1) * (rows + 1);
  const posArr = new Float32Array(n * 3), uvArr = new Float32Array(n * 2), colArr = new Float32Array(n * 3);
  const idx = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const i = r * (cols + 1) + c, fx = c / cols;
    posArr[i * 3] = fx * w; posArr[i * 3 + 1] = (r / rows - 0.5) * h; posArr[i * 3 + 2] = 0;
    // u runs from the fly end (u1) back to the hoist (u0): flags stream to the viewer's left, so this keeps lettering readable from the hero side
    uvArr[i * 2] = lerp(rect.u1, rect.u0, fx); uvArr[i * 2 + 1] = lerp(rect.v0, rect.v1, r / rows);
    colArr[i * 3] = colArr[i * 3 + 1] = colArr[i * 3 + 2] = 1;
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1;
    idx.push(a, b, d, b, e, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, rig.flagMat);
  mesh.name = 'boat-' + rig.X.id + '-flag';
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.layers.set(0);
  mesh.userData.noOutline = true; // alpha-tested cloth: its painted border carries the edge
  rig.root.add(mesh);
  // convert the world wind vector into the boat's local frame; geometry +X maps to (cos yaw, 0, -sin yaw)
  const cw0 = Math.cos(rig.X.ry), sw0 = Math.sin(rig.X.ry);
  const wlx = WIND_DIR.x * cw0 - WIND_DIR.z * sw0;
  const wlz = WIND_DIR.x * sw0 + WIND_DIR.z * cw0;
  const baseYaw = Math.atan2(-wlz, wlx) + (o.yaw || 0);
  const f = { mesh, geo, w, h, cols, rows, phase: o.phase || 0, amp: o.amp ?? 0.10, speed: o.speed ?? 4.4, droop: o.droop ?? 0.04, gust: o.gust ?? 0.85, baseYaw };
  rig.flags.push(f);
  return f;
}

function addLight(rig, x, y, z, o = {}) {
  const l = new THREE.PointLight(o.color ?? 0xffd6a0, o.intensity ?? 2.4, o.distance ?? 4.2, 2);
  l.position.set(x, y, z);
  l.castShadow = false;
  l.userData.boatLight = rig.X.id;
  rig.root.add(l);
  rig.lights.push(l);
  return l;
}

/** Tube of rope vertices shared by all mooring lines (world space, 1 draw call). */
class RopeSystem {
  constructor() {
    this.ropes = [];
    this.mesh = null;
    this.N = 18; this.R = 6;
  }
  add(def) {
    const r = { ...def, N: this.N, R: this.R, ropeLen: 1, sagK: def.sagK ?? 0.92, slack: def.slack ?? 0.16 };
    this.ropes.push(r);
    return r;
  }
  buildGeometry() {
    const { N, R } = this;
    const perRope = (N + 1) * R;
    const total = perRope * this.ropes.length;
    this.perRope = perRope;
    this.pos = new Float32Array(total * 3);
    this.col = new Float32Array(total * 3);
    const idx = [];
    this.ropes.forEach((rope, ri) => {
      const base = ri * perRope;
      const cA = new THREE.Color(rope.color || '#ecdfc0'), cB = new THREE.Color(rope.fleck || '#c9a06e');
      for (let i = 0; i <= N; i++) {
        const isFleck = (i % 5 === 0 && i > 0 && i < N);
        const cc = isFleck ? cB : cA;
        for (let j = 0; j < R; j++) {
          const k = (base + i * R + j) * 3;
          this.col[k] = cc.r; this.col[k + 1] = cc.g; this.col[k + 2] = cc.b;
        }
      }
      for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) {
        const j2 = (j + 1) % R;
        const a = base + i * R + j, b = base + i * R + j2, c = base + (i + 1) * R + j, d = base + (i + 1) * R + j2;
        idx.push(a, b, c, b, d, c);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setIndex(idx);
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, toonVertexMaterial());
    this.mesh.name = 'boats-mooring-ropes';
    this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = false;
    this.mesh.userData.noOutline = false;
    return this.mesh;
  }
  /** Compute rope length at rest so each line carries a little slack. */
  initLengths(cleatWorld, targetWorld) {
    this.ropes.forEach((rope, ri) => {
      const d = cleatWorld(ri).distanceTo(targetWorld(ri));
      rope.ropeLen = d + rope.slack;
      rope.restDist = d;
    });
  }
  update(t, cleatWorld, targetWorld) {
    const { N, R } = this;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3(), T = new THREE.Vector3(), N1 = new THREE.Vector3(), N2 = new THREE.Vector3();
    const pts = this._pts || (this._pts = Array.from({ length: N + 1 }, () => new THREE.Vector3()));
    this.ropes.forEach((rope, ri) => {
      cleatWorld(ri, A); targetWorld(ri, B);
      const dist = A.distanceTo(B);
      const slack = Math.max(0, rope.ropeLen - dist);
      let sag = Math.sqrt(Math.max(0, 3 * dist * slack / 8)) * rope.sagK;
      sag = Math.min(sag, 0.62);
      const dx = B.x - A.x, dz = B.z - A.z, hl = Math.hypot(dx, dz) || 1;
      const sx = -dz / hl, sz = dx / hl;
      const bow = (rope.bow ?? 0.05) * (0.8 + 0.2 * Math.sin(t * 0.5 + ri));
      for (let i = 0; i <= N; i++) {
        const u = i / N, w = 4 * u * (1 - u);
        const p = pts[i];
        p.set(A.x + dx * u + sx * bow * w, A.y + (B.y - A.y) * u - sag * w, A.z + dz * u + sz * bow * w);
      }
      const base = ri * this.perRope;
      for (let i = 0; i <= N; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(N, i + 1)];
        T.subVectors(p1, p0).normalize();
        N1.crossVectors(T, UP);
        if (N1.lengthSq() < 1e-5) N1.set(1, 0, 0); else N1.normalize();
        N2.crossVectors(T, N1).normalize();
        P.copy(pts[i]);
        const rr = rope.radius;
        for (let j = 0; j < R; j++) {
          const a = (j / R) * TAU, ca = Math.cos(a) * rr, sa = Math.sin(a) * rr;
          const k = (base + i * R + j) * 3;
          this.pos[k] = P.x + N1.x * ca + N2.x * sa;
          this.pos[k + 1] = P.y + N1.y * ca + N2.y * sa;
          this.pos[k + 2] = P.z + N1.z * ca + N2.z * sa;
        }
      }
    });
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.geo.computeBoundingSphere();
  }
}

/* ---- D's little mooring buoy (the second "anchor") ---- */
// D's private mooring buoy: open water off its stern-port quarter after LAYOUT.boats D moved to (8.0, -3.05)
const BUOY_POS = { x: 10.30, z: -1.72 };
const BUOY_RING_Y = 0.47;
function makeMooringBuoy() {
  const g = new THREE.Group(); g.name = 'mooring-buoy-D';
  const b = new Batch(toonVertexMaterial(), { name: 'mooring-buoy-D-mesh' });
  const body = '#f28a54', cream = '#fff4dd', teal = '#3b9db4';
  b.sphere(0.175, body, 0, 0.13, 0, { seg: 16, scale: [1, 1.06, 1] });
  b.torus(0.176, 0.03, cream, 0, 0.15, 0, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 20 });
  b.torus(0.172, 0.014, cream, 0, 0.065, 0, { rot: [Math.PI / 2, 0, 0], tubularSeg: 5, radialSeg: 20 });
  b.cyl(0.05, 0.07, 0.11, teal, 0, 0.335, 0, { seg: 12 });
  b.cyl(0.075, 0.075, 0.028, cream, 0, 0.32, 0, { seg: 12 });
  b.sphere(0.05, cream, 0, 0.40, 0, { seg: 10 });
  b.torus(0.058, 0.017, '#d9d3c2', 0, 0.47, 0, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 14 });
  b.torus(0.173, 0.022, teal, 0, 0.10, 0, { rot: [Math.PI / 2, 0, 0], tubularSeg: 6, radialSeg: 20, arc: 2.0 });
  // a short tether disappearing into the water
  b.tube([[0.02, 0.3, -0.02], [0.09, 0.18, -0.12], [0.14, 0.02, -0.2], [0.12, -0.2, -0.24]], 0.018, '#e6d6b4', { segments: 10, radial: 5 });
  b.into(g);
  g.position.set(BUOY_POS.x, WATER_Y, BUOY_POS.z);
  return g;
}

/* ---- static rope wraps & tails around the quay bollards (1 merged draw call) ---- */
function makeBollardWraps() {
  const b = new Batch(toonVertexMaterial(), { name: 'bollard-rope-wraps' });
  const byId = Object.fromEntries(LAYOUT.bollards.map((x) => [x.id, x]));
  const plans = [
    { id: 'b1', color: '#ecd7b2', fleck: '#f07a55', tail: [0.16, 0.22] },
    { id: 'b2', color: '#ecd7b2', fleck: '#f07a55', tail: [-0.17, 0.18] },
    { id: 'b3', color: '#ecdfc0', fleck: '#3b9db4', tail: [0.15, 0.24] },
    { id: 'b4', color: '#ecdfc0', fleck: '#3b9db4', tail: [0.18, -0.16] },
    { id: 'b6', color: '#ecdfc0', fleck: '#f07a55', tail: [-0.16, -0.2] },
  ];
  // rings sized to hug the cast-iron bollard neck (world.js lathe: r≈0.078 @ y.70, r≈0.086 @ y.76, flare from y.83)
  const WRAP_PLAN = [[0.70, 0.101, 0.0], [0.755, 0.111, 0.22], [0.805, 0.128, -0.16]];
  for (const p of plans) {
    const bl = byId[p.id]; if (!bl) continue;
    for (const [i, wp] of WRAP_PLAN.entries()) {
      b.torus(wp[1], 0.023, i === 1 ? p.color : mix(p.color, p.fleck, 0.14), bl.x, wp[0], bl.z, { rot: [Math.PI / 2, 0, wp[2]], tubularSeg: 6, radialSeg: 20 });
    }
    const tx = bl.x + p.tail[0], tz = bl.z + p.tail[1];
    if (bl.kind !== 'breakwater') {
      b.tube([[bl.x + p.tail[0] * 0.2, 0.70, bl.z + p.tail[1] * 0.2], [bl.x + p.tail[0] * 0.7, 0.58, bl.z + p.tail[1] * 0.7], [tx, 0.36, tz], [tx + 0.05, 0.06, tz + 0.03], [tx + 0.12, 0.035, tz + 0.1]], 0.023, p.color, { segments: 14, radial: 5 });
      b.torus(0.075, 0.022, p.color, tx + 0.14, 0.028, tz + 0.15, { rot: [Math.PI / 2, 0, 0], tubularSeg: 5, radialSeg: 14 });
    }
  }
  return b;
}

/* ---- per-boat motion character (kept gentle; total heave <= 0.06, roll <= 0.035) ---- */
const BOAT_DYN = {
  A: { heave: 0.018, roll: 0.016, pitch: 0.009, sway: 0.020, surge: 0.008, yaw: 0.010, ph: 0.35, lean: 0.006, leanSign: 1, fphase: 0.9, fsign: -1 },
  B: { heave: 0.026, roll: 0.020, pitch: 0.011, sway: 0.017, surge: 0.010, yaw: 0.009, ph: 2.10, lean: 0.007, leanSign: -1, fphase: 2.2, fsign: 1 },
  C: { heave: 0.030, roll: 0.022, pitch: 0.012, sway: 0.018, surge: 0.011, yaw: 0.008, ph: 3.70, lean: 0.008, leanSign: -1, fphase: 4.1, fsign: 1 },
  D: { heave: 0.032, roll: 0.022, pitch: 0.014, sway: 0.015, surge: 0.012, yaw: 0.014, ph: 5.30, lean: 0.004, leanSign: 0.5, fphase: 1.4, fsign: 0.6 },
};
const ROPE_PLAN = {
  A: { bow: { bollard: 'b1', slack: 0.15 }, stern: { bollard: 'b2', slack: 0.17 } },
  B: { bow: { bollard: 'b3', slack: 0.15 }, stern: { bollard: 'b2', slack: 0.18 } },
  C: { bow: { bollard: 'b4', slack: 0.17 }, stern: { bollard: 'b3', slack: 0.18 } },
  D: { bow: { bollard: 'b6', slack: 0.13 }, stern: { buoy: true, slack: 0.085 } },
};
const BOLLARD_ANCHOR_Y = 0.80; // lines tie off around the bollard neck, under the flared head (world.js top ≈1.07)

function makeKit(X, atlas, flagMat) {
  const root = new THREE.Group(); root.name = 'boat-' + X.id;
  const toon = new Batch(toonVertexMaterial(), { name: 'boat-' + X.id + '-toon' });
  const glow = new Batch(basicVertexMaterial({ toneMapped: false, side: THREE.DoubleSide }), { name: 'boat-' + X.id + '-glow', castShadow: false, receiveShadow: false });
  const glass = new Batch(glassVertexMaterial(0.115, '#e6fbf8'), { name: 'boat-' + X.id + '-glass', castShadow: false, receiveShadow: false, noOutline: true });
  const decal = new DecalBatch();
  const decalMat = new THREE.MeshBasicMaterial({ map: atlas.tex, vertexColors: true, alphaTest: 0.36, side: THREE.DoubleSide, toneMapped: false });
  const DF = (name, w, h, pos, rot, color, skew) => decal.quad(atlas.uv[name], w, h, pos, rot || [0, 0, 0], color || '#ffffff', skew || 0);
  return { X, atlas, root, toon, glow, glass, decal, decalMat, DF, flags: [], lights: [], fenders: null, anchors: null, ropeStyle: { color: '#ecdfc0', fleck: '#c9a06e' }, perch: null, flagMat };
}

export function createBoats(ctx) {
  const atlas = createAtlas();
  const group = new THREE.Group(); group.name = 'boats';
  const flagMat = new THREE.MeshBasicMaterial({ map: atlas.tex, vertexColors: true, alphaTest: 0.38, side: THREE.DoubleSide, toneMapped: false });
  const builders = { A: buildBoatA, B: buildBoatB, C: buildBoatC, D: buildBoatD };
  const rigs = [];
  for (const X of LAYOUT.boats) {
    const rig = makeKit(X, atlas, flagMat);
    builders[X.id](X, rig);
    rig.toon.into(rig.root);
    rig.glow.into(rig.root);
    const decalMesh = rig.decal.build(rig.decalMat, 'boat-' + X.id + '-decals');
    decalMesh.userData.noOutline = true; // alpha-tested prints: keep them out of the normal/ink pass (no rectangular ink box)
    rig.root.add(decalMesh);
    rig.glass.into(rig.root);
    rig.root.position.set(X.x, WATER_Y, X.z);
    rig.root.rotation.order = 'YXZ';
    rig.root.rotation.y = X.ry;
    rig.root.userData.boatId = X.id;
    rig.dyn = { ...BOAT_DYN[X.id] };
    group.add(rig.root);
    rigs.push(rig);
  }
  const byBollard = Object.fromEntries(LAYOUT.bollards.map((b) => [b.id, b]));

  // --- D's mooring buoy ---
  const buoy = makeMooringBuoy();
  group.add(buoy);
  const buoyState = { x: BUOY_POS.x, z: BUOY_POS.z, bob: 0, topY: WATER_Y + BUOY_RING_Y };

  // --- rope wraps on the bollards ---
  group.add(makeBollardWraps().build());

  // --- dynamic mooring ropes (one merged mesh, world space) ---
  const ropes = new RopeSystem();
  group.updateMatrixWorld(true);
  const ropeDefs = [];
  for (const rig of rigs) {
    const plan = ROPE_PLAN[rig.X.id];
    for (const which of ['bow', 'stern']) {
      const p = plan[which];
      const def = {
        rig, cleat: rig.anchors[which], radius: which === 'bow' ? 0.027 : 0.025,
        color: rig.ropeStyle.color, fleck: rig.ropeStyle.fleck, slack: p.slack, bow: which === 'bow' ? 0.055 : 0.045,
        target: p.bollard ? { type: 'bollard', id: p.bollard } : { type: 'buoy' }, which,
      };
      ropeDefs.push(ropes.add(def));
    }
  }
  const cleatWorld = (ri, out) => {
    const d = ropeDefs[ri];
    out.set(d.cleat[0], d.cleat[1], d.cleat[2]);
    return d.rig.root.localToWorld(out);
  };
  const targetWorld = (ri, out) => {
    const d = ropeDefs[ri], tg = d.target;
    if (tg.type === 'bollard') { const b = byBollard[tg.id]; out.set(b.x, BOLLARD_ANCHOR_Y, b.z); }
    else out.set(buoyState.x, buoyState.topY, buoyState.z);
    return out;
  };
  // rest pose -> rope lengths
  for (const rig of rigs) { rig.root.position.set(rig.X.x, WATER_Y, rig.X.z); rig.root.rotation.set(0, rig.X.ry, 0); }
  group.updateMatrixWorld(true);
  ropes.initLengths((ri) => cleatWorld(ri, new THREE.Vector3()), (ri) => targetWorld(ri, new THREE.Vector3()));
  const ropeMesh = ropes.buildGeometry();
  group.add(ropeMesh);

  /* ---------------- per-frame animation ---------------- */
  function update(t = 0, dt = 0.016, env = {}) {
    const gust = clamp((env && env.gust) || 0.85, 0.4, 1.5);
    for (const rig of rigs) {
      const d = rig.dyn, X = rig.X;
      // heave: sum stays under 0.06 m for every boat
      const heave = d.heave * Math.sin(t * 0.92 + d.ph) + d.heave * 0.32 * Math.sin(t * 1.63 + d.ph * 1.7 + 0.6);
      // slow lean toward the quay / landing + small wave roll; total stays under 0.035 rad
      const slow = 0.5 + 0.5 * Math.sin(t * 0.31 + d.ph * 0.7);
      const roll = d.roll * Math.sin(t * 0.84 + d.ph * 1.3) + d.roll * 0.28 * Math.sin(t * 1.92 + d.ph * 0.6 + 0.8) + d.lean * (slow - 0.5) * d.leanSign;
      const pitch = d.pitch * Math.sin(t * 0.71 + d.ph * 2.1) + d.pitch * 0.32 * Math.sin(t * 1.47 + d.ph + 0.4);
      const yaw = d.yaw * Math.sin(t * 0.43 + d.ph * 0.5);
      const swayW = d.sway * (slow - 0.45);
      const surge = d.surge * Math.sin(t * 0.27 + d.ph * 1.4);
      const cw = Math.cos(X.ry), sw = Math.sin(X.ry);
      let dxW, dzW;
      if (X.id === 'D') { dxW = swayW * 0.8; dzW = swayW * 0.6; }
      else { dxW = -swayW; dzW = 0; }
      rig.root.position.set(X.x + dxW + sw * surge, WATER_Y + heave, X.z + dzW + cw * surge);
      rig.root.rotation.set(pitch, X.ry + yaw, roll);
      rig.root.updateMatrixWorld(true);
      // fenders: gentle pendulum swing, nudging toward the quay as the hull leans
      if (rig.fenders) {
        const f = rig.fenders, fp = d.fphase;
        f.group.rotation.z = d.fsign * (0.034 + 0.034 * Math.sin(t * 1.12 + fp) + 0.018 * (slow - 0.5)) + 0.012 * Math.sin(t * 1.87 + fp * 1.3);
        f.group.rotation.x = 0.024 * Math.sin(t * 1.36 + fp * 1.7);
      }
      // flags
      for (const f of rig.flags) {
        const g = gust * f.gust;
        const posA = f.geo.attributes.position.array, colA = f.geo.attributes.color.array;
        const w = f.w, h = f.h;
        for (let r = 0; r <= f.rows; r++) for (let c = 0; c <= f.cols; c++) {
          const i = r * (f.cols + 1) + c, fx = c / f.cols, fy = (r / f.rows - 0.5);
          const ph = f.phase;
          const wave = Math.sin(fx * 5.6 - t * f.speed * g + fy * 1.1 + ph) * 0.62 + Math.sin(fx * 10.2 - t * f.speed * 1.65 * g + fy * 2.3 + ph * 1.9) * 0.28 + Math.sin(fx * 2.4 - t * 2.0 + ph * 0.6) * 0.25;
          posA[i * 3] = fx * w * (1 - 0.045 * fx);
          posA[i * 3 + 1] = fy * h - f.droop * fx * fx * (1.2 + 0.5 * Math.sin(t * 2.3 + ph)) + 0.012 * fx * Math.sin(fx * 4.2 - t * 3.4 + ph * 2.0);
          posA[i * 3 + 2] = f.amp * (0.12 + 0.88 * fx) * wave;
          const b = 0.82 + 0.18 * Math.cos(fx * 5.6 - t * f.speed * g + fy * 1.1 + ph);
          colA[i * 3] = b; colA[i * 3 + 1] = b; colA[i * 3 + 2] = b;
        }
        f.geo.attributes.position.needsUpdate = true;
        f.geo.attributes.color.needsUpdate = true;
        f.mesh.rotation.y = f.baseYaw + 0.085 * Math.sin(t * 0.9 + f.phase) + 0.03 * Math.sin(t * 2.1 + f.phase * 2.0);
        f.mesh.rotation.z = 0.035 * Math.sin(t * 1.2 + f.phase * 1.4) - 0.04 * f.droop * 4;
      }
    }
    // buoy bob & tilt
    const bob = 0.026 * Math.sin(t * 1.05 + 2.0) + 0.008 * Math.sin(t * 1.9 + 0.4);
    buoy.position.y = WATER_Y + bob;
    buoy.rotation.z = 0.075 * Math.sin(t * 0.82 + 0.6);
    buoy.rotation.x = 0.055 * Math.sin(t * 0.97 + 1.4);
    buoyState.bob = bob;
    buoyState.topY = WATER_Y + BUOY_RING_Y + bob * 0.8;
    // ropes follow the cleats & the buoy
    group.updateMatrixWorld(true);
    ropes.update(t, cleatWorld, targetWorld);
  }

  function debugInfo() {
    const perBoat = {};
    let totalMeshes = 0, totalTris = 0;
    for (const rig of rigs) {
      const rows = [];
      rig.root.traverse((o) => {
        if (o.isMesh) {
          const g = o.geometry, tri = Math.round((g.index ? g.index.count : g.attributes.position.count) / 3);
          rows.push({ name: o.name || '?', tris: tri, transparent: !!(o.material && o.material.transparent) });
          totalTris += tri;
        }
      });
      totalMeshes += rows.length;
      perBoat[rig.X.id] = { meshes: rows, lights: rig.lights.length, tris: rows.reduce((a, b) => a + b.tris, 0) };
    }
    // world-space reference points at rest pose
    const world = (id, p) => { const X = LAYOUT.boats.find((b) => b.id === id); const c = Math.cos(X.ry), s = Math.sin(X.ry), sc = id === 'D' ? 0.9725 : 1; return [+(X.x + (p[0] * c + p[2] * s) * sc).toFixed(3), +(WATER_Y + p[1] * sc).toFixed(3), +(X.z + (-p[0] * s + p[2] * c) * sc).toFixed(3)]; };
    const rigById = Object.fromEntries(rigs.map((r) => [r.X.id, r]));
    const refs = {};
    for (const rig of rigs) {
      const X = rig.X, a = rig.anchors;
      refs[X.id] = { bowCleat: world(X.id, a.bow), sternCleat: world(X.id, a.stern), perch: rig.perch ? world(X.id, rig.perch.local) : null };
    }
    return {
      atlasUsedPx: atlas.used, boatCount: rigs.length, meshTotal: totalMeshes, triTotal: totalTris,
      lightsTotal: rigs.reduce((a, r) => a + r.lights.length, 0),
      ropeLines: ropes.ropes.length, perBoat, refs,
      ropeLengths: ropes.ropes.map((r) => ({ boat: r.rig.X.id, which: r.which, len: +r.ropeLen.toFixed(2) })),
    };
  }

  // initial pose so frame zero is already settled
  update(0, 0.016, {});

  return { group, update, debugInfo, atlas, ropes, buoy };
}
export default createBoats;
