import * as THREE from 'three';
import { makeCanvasTexture, mulberry32, TAU, roundRect } from './core.js';

/* World texture painters: hand-tinted concrete, tide-stained masonry,
 * pebble seabed, hazard stripes, brass plaque and little signs. */

const clamp01 = (v) => Math.max(0, Math.min(1, v));
function hsl(h, s, l, a = 1) { return `hsla(${h},${s}%,${l}%,${a})`; }
function rgba(r, g, b, a = 1) { return `rgba(${r | 0},${g | 0},${b | 0},${a})`; }

function tinyPoly(ctx, pts, fill, stroke, lw = 1) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function jitterPts(pts, rng, amt) {
  return pts.map(([x, y]) => [x + (rng() - 0.5) * amt, y + (rng() - 0.5) * amt]);
}

/* ----------------------------- concrete top ------------------------------ */

export function makeConcreteTopTexture() {
  return makeCanvasTexture(2048, 2048, (ctx, W, H) => {
    const rng = mulberry32(77123);
    const X = (x) => (x + 11) / 22 * W;
    const Z = (z) => (z + 11) / 22 * H;
    const U = (u) => u / 22 * W;

    ctx.fillStyle = '#c4cabe';
    ctx.fillRect(0, 0, W, H);

    // broad watercolour variation
    for (let i = 0; i < 42; i++) {
      const x = rng() * W, y = rng() * H, r = (0.06 + rng() * 0.16) * W;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const cols = ['#e8ebe0', '#a9c0bb', '#bccbc1', '#efe9d6', '#94b3b0', '#d5dccb', '#e0d4b9'];
      const c = cols[Math.floor(rng() * cols.length)];
      g.addColorStop(0, c); g.addColorStop(0.65, c); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 0.14 + rng() * 0.14;
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;

    // land clipping region (we still paint everywhere; only land is shown)
    // damp concrete along water edges
    function damp(x0, z0, x1, z1, horizontal, depthWorld, alpha) {
      let g;
      if (horizontal) {
        g = ctx.createLinearGradient(0, Z(z0), 0, Z(z1));
        g.addColorStop(0, rgba(98, 130, 132, alpha));
        g.addColorStop(1, 'rgba(98,130,132,0)');
        ctx.fillStyle = g; ctx.fillRect(X(-11), Math.min(Z(z0), Z(z1)), W, Math.abs(Z(z1) - Z(z0)));
      } else {
        g = ctx.createLinearGradient(X(x0), 0, X(x1), 0);
        g.addColorStop(0, rgba(98, 130, 132, alpha));
        g.addColorStop(1, 'rgba(98,130,132,0)');
        ctx.fillStyle = g; ctx.fillRect(Math.min(X(x0), X(x1)), 0, Math.abs(X(x1) - X(x0)), H);
      }
    }
    damp(-2.5, 0, -4.1, 0, false, 1.6, 0.42);
    damp(0, -6.7, 0, -5.2, true, 1.5, 0.42);
    damp(0, 11, 0, 9.5, true, 1.5, 0.32);

    // damp pools around the puddle centers (matches water.js puddle field)
    const puddles = [
      [-6.65, 8.18, 2.45, 1.15, 0.1], [-8.35, 6.05, 1.7, 1.0, -0.22], [-3.92, 4.85, 1.3, 0.85, 0.28],
      [-9.05, -0.95, 1.4, 1.05, 0.12], [-5.15, -4.35, 1.7, 0.9, 0.12], [2.92, -7.62, 1.35, 0.72, -0.08],
    ];
    for (const [cx, cz, rx, rz, ang] of puddles) {
      ctx.save();
      ctx.translate(X(cx), Z(cz)); ctx.rotate(ang);
      const g = ctx.createRadialGradient(0, 0, 20, 0, 0, rx / 22 * W * 1.12);
      g.addColorStop(0, 'rgba(84,112,114,0.45)');
      g.addColorStop(0.62, 'rgba(92,122,122,0.36)');
      g.addColorStop(1, 'rgba(100,130,130,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(0, 0, rx / 22 * W * 1.18, rz / 22 * W * 1.25, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // expansion joints (clipped to land areas)
    ctx.save();
    function clipLand() {
      ctx.beginPath();
      ctx.moveTo(X(-11), Z(-11)); ctx.lineTo(X(4.9), Z(-11)); ctx.lineTo(X(4.9), Z(-6.7)); ctx.lineTo(X(-2.5), Z(-6.7)); ctx.lineTo(X(-2.5), Z(11)); ctx.lineTo(X(-11), Z(11)); ctx.closePath();
      ctx.clip();
    }
    clipLand();
    const xs = [-9.45, -7.0, -4.55, -5.8, -8.2];
    const zs = [-9.3, -8.1, -6.55, -4.9, -3.25, -1.6, 0.05, 1.7, 3.35, 5.0, 6.65, 8.3, 9.95];
    for (const z of zs) {
      const y = Z(z);
      ctx.strokeStyle = 'rgba(72,94,96,0.42)'; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(X(-11), y);
      ctx.lineTo(X(z > -6.5 ? -2.5 : 4.9), y); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,248,0.5)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(X(-11), y + 2.4); ctx.lineTo(X(z > -6.5 ? -2.5 : 4.9), y + 2.4); ctx.stroke();
    }
    for (const x of xs) {
      const y0 = Z(-11), y1 = Z(x < -2.5 ? 11 : -6.7);
      ctx.strokeStyle = 'rgba(72,94,96,0.4)'; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(X(x), y0); ctx.lineTo(X(x), y1); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,248,0.48)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(X(x) + 2.4, y0); ctx.lineTo(X(x) + 2.4, y1); ctx.stroke();
    }

    // broad wash stains & tire marks
    for (let i = 0; i < 28; i++) {
      const x = -11 + rng() * 16, z = -11 + rng() * 22;
      const r = 20 + rng() * 110;
      const g = ctx.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), r);
      const c = rng() < 0.5 ? '104,132,132' : '140,152,142';
      g.addColorStop(0, rgba(...c.split(',').map(Number), 0.16)); g.addColorStop(1, 'rgba(120,140,140,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X(x), Z(z), r, 0, TAU); ctx.fill();
    }
    // fine aggregate
    for (let i = 0; i < 6500; i++) {
      const x = rng() * W, y = rng() * H, r = 0.6 + rng() * 2.1;
      ctx.fillStyle = rng() < 0.55 ? rgba(105, 122, 120, 0.08 + rng() * 0.16) : rgba(252, 250, 240, 0.12 + rng() * 0.25);
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    // hairline cracks
    ctx.strokeStyle = 'rgba(80,100,100,0.34)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) {
      let x = -10 + rng() * 14, z = -10 + rng() * 20;
      if (x > -2.5 && z > -6.7) { x = -10 + rng() * 7; }
      ctx.beginPath(); ctx.moveTo(X(x), Z(z));
      for (let k = 0; k < 8; k++) { x += (rng() - 0.42) * 0.55; z += (rng() - 0.45) * 0.5; ctx.lineTo(X(x), Z(z)); }
      ctx.stroke();
    }

    // faded painted anchor + safety arc near the landing
    ctx.save();
    ctx.translate(X(-6.2), Z(6.55)); ctx.rotate(-0.18);
    ctx.globalAlpha = 0.22; ctx.strokeStyle = '#f4c646'; ctx.lineWidth = 11; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, 118, 0.2, 2.5); ctx.stroke();
    ctx.globalAlpha = 0.28; ctx.strokeStyle = '#eef5ed';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(0, -12, 20, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, 92); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 62, 46, 0.25, Math.PI - 0.25); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-54, 64); ctx.lineTo(-38, 46); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(54, 64); ctx.lineTo(38, 46); ctx.stroke();
    ctx.restore();
    // a worn yellow guide line near the quay
    ctx.globalAlpha = 0.34; ctx.strokeStyle = '#f1cb57'; ctx.lineWidth = 10;
    ctx.setLineDash([64, 26]);
    ctx.beginPath(); ctx.moveTo(X(-3.35), Z(3.0)); ctx.lineTo(X(-3.35), Z(11)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // pale paint patches / repaired slabs
    for (let i = 0; i < 5; i++) {
      const x = -10 + rng() * 8, z = -9 + rng() * 17;
      if (x > -2.8 || z > -6.9 && x > -2.8) continue;
      ctx.save(); ctx.translate(X(x), Z(z)); ctx.rotate((rng() - 0.5) * 0.2);
      ctx.fillStyle = 'rgba(232,233,222,0.34)';
      ctx.fillRect(-(0.4 + rng() * 0.5) * 93, -(0.3 + rng() * 0.3) * 93, (0.8 + rng() * 0.9) * 93, (0.5 + rng() * 0.5) * 93);
      ctx.restore();
    }

    // rust streaks under the warehouse wall + leaf litter by the quay
    for (let i = 0; i < 12; i++) {
      const x = -6.8 + rng() * 3.0, z = -5.4 + rng() * 1.5;
      const g = ctx.createLinearGradient(X(x), Z(z), X(x + 0.2), Z(z + 1.3));
      g.addColorStop(0, 'rgba(173,118,72,0.28)'); g.addColorStop(1, 'rgba(173,118,72,0)');
      ctx.fillStyle = g; ctx.fillRect(X(x) - 2, Z(z), 9 + rng() * 8, 90);
    }
    // tiny green/ochre leaf flecks
    for (let i = 0; i < 70; i++) {
      const x = -10.5 + rng() * 8, z = -6 + rng() * 16;
      ctx.fillStyle = rng() < 0.5 ? 'rgba(126,158,96,0.55)' : 'rgba(190,163,92,0.5)';
      ctx.beginPath(); ctx.ellipse(X(x), Z(z), 3 + rng() * 3, 1.4 + rng() * 1.4, rng() * 3, 0, TAU); ctx.fill();
    }
    ctx.restore();

    // overall very subtle grain
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,245,0.05)' : 'rgba(60,90,95,0.045)';
      ctx.fillRect(rng() * W, rng() * H, 2, 2);
    }
  }, { wrap: false });
}

/* ------------------------- masonry / tide-stained walls -------------------- */

export function makeMasonryTexture(opts = {}) {
  const {
    wUnits = 8.5, hUnits = 3.38, pxW = 2048, pxH = 820, seed = 1,
    tide = true, caps = true, waterY = -0.62, label = '',
    decorate = null, tiny = 1,
  } = opts;
  return makeCanvasTexture(pxW, pxH, (ctx, W, H) => {
    const rng = mulberry32(seed * 7919 + 31);
    const X = (u) => u / wUnits * W;
    const Y = (y) => (-y / hUnits) * H;
    // mortar base
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#6d807a'); bg.addColorStop(0.3, '#4d6666'); bg.addColorStop(1, '#304e57');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    // rows from top down
    const rows = [];
    let y = 0;
    while (y < hUnits - 0.04) {
      let hh = rows.length === 0 && caps ? 0.34 : 0.44 + rng() * 0.16;
      if (y + hh > hUnits - 0.26) hh = hUnits - y;
      rows.push({ y0: y, y1: y + hh });
      y += hh;
    }

    function blockColor(yMid) {
      const wet = clamp01((waterY + 0.25 - yMid) / 1.5); // 0 above waterline, 1 deep under
      const deep = clamp01((-yMid - 0.8) / 2.2);
      const base = [
        [198, 200, 184], [179, 188, 176], [210, 203, 184], [164, 179, 174], [190, 191, 173], [186, 174, 151],
      ][Math.floor(rng() * 6)];
      const teal = [86, 126, 120], deepC = [55, 94, 99];
      let r = base[0], g = base[1], b = base[2];
      const mix = (a, t) => a + (t - a) * wet;
      r = mix(r, teal[0]); g = mix(g, teal[1]); b = mix(b, teal[2]);
      r = r + (deepC[0] - r) * deep * 0.55; g = g + (deepC[1] - g) * deep * 0.55; b = b + (deepC[2] - b) * deep * 0.55;
      const v = (rng() - 0.5) * 16;
      return [r + v, g + v, b + v * 0.7];
    }

    function drawBlock(x0, x1, y0, y1, rowIdx) {
      const gap = 3.0 + rng() * 2.6;
      const px0 = X(x0) + gap, px1 = X(x1) - gap;
      const py0 = Y(y0) + gap, py1 = Y(y1) - gap;
      if (px1 - px0 < 5 || py1 - py0 < 5) return;
      const jit = 3.2 * tiny;
      const pts = jitterPts([
        [px0 + 3, py0 + 2], [px0 + (px1 - px0) * 0.5, py0 + (rng() - 0.5) * 3],
        [px1 - 3, py0 + 2], [px1 - (rng() * 4), py0 + (py1 - py0) * 0.5],
        [px1 - 3, py1 - 2], [px0 + (px1 - px0) * 0.5, py1 + (rng() - 0.5) * 3],
        [px0 + 3, py1 - 2], [px0 + (rng() * 4), py0 + (py1 - py0) * 0.5],
      ], rng, jit);
      const [r, g, b] = blockColor((y0 + y1) / 2);
      ctx.save();
      ctx.beginPath();
      pts.forEach(([px, py], i) => {
        if (i === 0) ctx.moveTo(px, py);
        else {
          const [qx, qy] = pts[i - 1];
          ctx.quadraticCurveTo((qx + px) / 2 + (rng() - 0.5) * 2, (qy + py) / 2 + (rng() - 0.5) * 2, px, py);
        }
      });
      ctx.closePath();
      ctx.clip();
      const g2 = ctx.createLinearGradient(px0, py0, px1, py1);
      g2.addColorStop(0, rgba(r + 22, g + 20, b + 13));
      g2.addColorStop(0.45, rgba(r, g, b));
      g2.addColorStop(1, rgba(r - 28, g - 23, b - 21));
      ctx.fillStyle = g2; ctx.fillRect(px0 - 5, py0 - 5, px1 - px0 + 10, py1 - py0 + 10);

      // rough stone texture: blotches, pits, pale flecks, cracks
      for (let i = 0; i < 20; i++) {
        const bx = px0 + rng() * (px1 - px0), by = py0 + rng() * (py1 - py0);
        const rr = 1 + rng() * 8;
        ctx.fillStyle = rng() < 0.5 ? rgba(60, 80, 78, 0.06 + rng() * 0.08) : rgba(255, 253, 240, 0.08 + rng() * 0.1);
        ctx.beginPath(); ctx.ellipse(bx, by, rr, rr * (0.5 + rng() * 0.7), rng() * 3, 0, TAU); ctx.fill();
      }
      for (let i = 0; i < 8; i++) {
        const bx = px0 + rng() * (px1 - px0), by = py0 + rng() * (py1 - py0);
        ctx.fillStyle = rgba(40, 62, 62, 0.18 + rng() * 0.2);
        ctx.beginPath(); ctx.ellipse(bx, by, 1 + rng() * 2.4, 1 + rng() * 2, rng() * 3, 0, TAU); ctx.fill();
      }
      // green algae veils near the waterline / lower courses
      if ((y0 + y1) / 2 < waterY + 0.15 && rng() < 0.72) {
        const ax = px0 + rng() * (px1 - px0), ay = py0 + rng() * (py1 - py0) * 0.6 + (py1 - py0) * 0.3;
        const gg = ctx.createRadialGradient(ax, ay, 0, ax, ay, (px1 - px0) * 0.55);
        gg.addColorStop(0, 'rgba(76,112,83,0.34)'); gg.addColorStop(1, 'rgba(76,112,83,0)');
        ctx.fillStyle = gg; ctx.fillRect(px0, py0, px1 - px0, py1 - py0);
      }
      // chipped corner
      if (rng() < 0.35) {
        const cxp = rng() < 0.5 ? px0 : px1, cyp = rng() < 0.5 ? py0 : py1;
        ctx.fillStyle = 'rgba(53,72,73,0.75)';
        ctx.beginPath(); ctx.moveTo(cxp, cyp); ctx.lineTo(cxp + (cxp === px0 ? 1 : -1) * (8 + rng() * 18), cyp); ctx.lineTo(cxp, cyp + (cyp === py0 ? 1 : -1) * (7 + rng() * 14)); ctx.closePath(); ctx.fill();
      }
      // crack
      if (rng() < 0.22) {
        let cx = px0 + (0.2 + rng() * 0.5) * (px1 - px0), cy = py0 + 4;
        ctx.strokeStyle = 'rgba(45,62,62,0.45)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(cx, cy);
        for (let k = 0; k < 4; k++) { cx += (rng() - 0.4) * 12; cy += (py1 - py0) / 5; ctx.lineTo(cx, Math.min(cy, py1 - 2)); }
        ctx.stroke();
      }
      ctx.restore();

      // bevel light and shadow
      ctx.save();
      ctx.strokeStyle = 'rgba(255,250,226,0.4)'; ctx.lineWidth = 1.9;
      ctx.beginPath(); ctx.moveTo(px0 + 5, py1 - 5); ctx.lineTo(px0 + 5, py0 + 6); ctx.lineTo(px1 - 6, py0 + 6); ctx.stroke();
      ctx.strokeStyle = 'rgba(25,45,51,0.55)'; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.moveTo(px0 + 6, py1 - 4); ctx.lineTo(px1 - 4, py1 - 4); ctx.lineTo(px1 - 4, py0 + 7); ctx.stroke();
      ctx.restore();
    }

    rows.forEach((row, ri) => {
      let x = -(rng() * 0.6);
      while (x < wUnits) {
        const bw = 0.58 + rng() * 0.62;
        const x0 = Math.max(0, x), x1 = Math.min(wUnits, x + bw);
        if (x1 - x0 > 0.12) drawBlock(x0, x1, row.y0, row.y1, ri);
        x += bw;
      }
    });

    // cap course lighter on top
    if (caps) {
      ctx.fillStyle = 'rgba(220,220,208,0.38)';
      ctx.fillRect(0, 0, W, Y(0.22));
      ctx.fillStyle = 'rgba(255,252,235,0.4)';
      ctx.fillRect(0, 1, W, 3);
    }

    // ---------------- tide & water staining ----------------
    if (tide) {
      const wy = Y(waterY);
      // wet gradient below waterline
      const wetG = ctx.createLinearGradient(0, wy - 18, 0, H);
      wetG.addColorStop(0, 'rgba(58,106,104,0.0)');
      wetG.addColorStop(0.12, 'rgba(40,92,92,0.46)');
      wetG.addColorStop(0.55, 'rgba(27,72,80,0.55)');
      wetG.addColorStop(1, 'rgba(18,52,63,0.68)');
      ctx.fillStyle = wetG; ctx.fillRect(0, wy - 18, W, H - wy + 18);
      // salt bloom & pale dried tide marks above the waterline
      for (let k = 0; k < 3; k++) {
        const yy = Y(waterY + 0.10 + k * 0.22);
        ctx.strokeStyle = 'rgba(244,246,232,0.22)'; ctx.lineWidth = 3 + k * 3;
        ctx.setLineDash([18, 12, 40, 20, 8, 14]);
        ctx.beginPath();
        for (let px = 0; px <= W; px += 26) {
          const yy2 = yy + Math.sin(px * 0.013 + k * 2.1) * 5 + Math.sin(px * 0.04 + k) * 2;
          px === 0 ? ctx.moveTo(px, yy2) : ctx.lineTo(px, yy2);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // dark green high-water line
      ctx.strokeStyle = 'rgba(44,86,72,0.55)'; ctx.lineWidth = 6;
      ctx.beginPath();
      for (let px = 0; px <= W; px += 20) {
        const yy = Y(waterY + 0.02) + Math.sin(px * 0.017) * 6 + Math.sin(px * 0.05) * 2;
        px === 0 ? ctx.moveTo(px, yy) : ctx.lineTo(px, yy);
      }
      ctx.stroke();
      // algae clouds around the waterline and lower courses
      for (let i = 0; i < 46; i++) {
        const px = rng() * W, yy = Y(waterY - 0.12 - rng() * 1.35);
        const rx = 16 + rng() * 70, ry = 8 + rng() * 28;
        const g = ctx.createRadialGradient(px, yy, 0, px, yy, rx);
        const gr = rng() < 0.4 ? '104,138,79' : '55,105,86';
        g.addColorStop(0, rgba(...gr.split(',').map(Number), 0.26)); g.addColorStop(1, 'rgba(60,100,80,0)');
        ctx.fillStyle = g; ctx.save(); ctx.translate(px, yy); ctx.scale(1, ry / rx); ctx.beginPath(); ctx.arc(0, 0, rx, 0, TAU); ctx.fill(); ctx.restore();
      }
      // barnacle & oyster speckle in the intertidal zone
      for (let i = 0; i < 420; i++) {
        const px = rng() * W, yy = Y(waterY + 0.06 - rng() * 1.7);
        const r = 1 + rng() * 3.4;
        ctx.fillStyle = rng() < 0.6 ? 'rgba(236,231,212,0.75)' : 'rgba(158,165,150,0.7)';
        ctx.beginPath(); ctx.arc(px, yy, r, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(47,68,64,0.5)';
        ctx.beginPath(); ctx.arc(px + r * 0.2, yy + r * 0.15, r * 0.4, 0, TAU); ctx.fill();
      }
    }

    // subtle vertical damp streaks from top
    for (let i = 0; i < 24; i++) {
      const px = rng() * W, len = (0.25 + rng() * 0.9) / hUnits * H;
      const g = ctx.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, rng() < 0.4 ? 'rgba(150,88,54,0.28)' : 'rgba(44,72,74,0.24)');
      g.addColorStop(1, 'rgba(50,75,75,0)');
      ctx.fillStyle = g; ctx.fillRect(px - 2 - rng() * 5, 0, 4 + rng() * 11, len);
    }

    // soft darkening toward bottom
    const bg2 = ctx.createLinearGradient(0, H * 0.5, 0, H);
    bg2.addColorStop(0, 'rgba(20,50,58,0)'); bg2.addColorStop(1, 'rgba(16,42,52,0.46)');
    ctx.fillStyle = bg2; ctx.fillRect(0, H * 0.5, W, H * 0.5);

    if (decorate) decorate(ctx, W, H, rng, { X, Y, wUnits, hUnits });
  }, { wrap: false });
}

/* ------------------------ faded stencil for harbor name ------------------- */

export function makeHarborStencilTexture() {
  return makeCanvasTexture(1024, 384, (ctx, W, H) => {
    const rng = mulberry32(5201);
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(244,246,231,0.82)';
    ctx.font = '700 188px "Hiragino Mincho ProN", "Yu Mincho", "Songti SC", serif';
    ctx.fillText('潮 見 港', W / 2, 148);
    ctx.font = '600 54px "Hiragino Sans", "Avenir Next", sans-serif';
    ctx.fillText('S H I O M I   P O R T', W / 2, 302);
    // make it worn: erase speckles and chips
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 2600; i++) {
      const x = rng() * W, y = rng() * H, r = 0.8 + rng() * 5.5;
      ctx.globalAlpha = 0.3 + rng() * 0.65;
      ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.4 + rng()), rng() * 3, 0, TAU); ctx.fill();
    }
    for (let i = 0; i < 24; i++) {
      const x = 30 + rng() * (W - 60), y = rng() * H, r = 14 + rng() * 38;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,0.8)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.5 + rng() * 0.4; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }, { wrap: false });
}

/* ------------------------------ tide gauge -------------------------------- */

export function makeTideGaugeTexture() {
  return makeCanvasTexture(160, 640, (ctx, W, H) => {
    const rng = mulberry32(88);
    ctx.clearRect(0, 0, W, H);
    roundRect(ctx, 20, 8, 120, 612, 12); ctx.fillStyle = '#ecf1e7'; ctx.fill();
    ctx.strokeStyle = '#34545a'; ctx.lineWidth = 7; ctx.stroke();
    // painted gauge bands every 0.25m: black / vermilion / white
    for (let i = 0; i < 12; i++) {
      const y = 30 + i * 46;
      ctx.fillStyle = i % 4 === 0 ? '#e4604f' : (i % 2 === 0 ? '#2f5359' : '#f7f8ee');
      ctx.fillRect(44, y, 50, 46);
      ctx.fillStyle = '#2c4b51'; ctx.font = '700 24px Menlo, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(String(12 - i * 5), 102, y + 23);
    }
    // rust streaks & chipped edges
    for (let i = 0; i < 16; i++) {
      const x = 22 + rng() * 112, y = rng() * H;
      const g = ctx.createLinearGradient(0, y, 0, y + 50 + rng() * 100);
      g.addColorStop(0, 'rgba(156,94,56,0.5)'); g.addColorStop(1, 'rgba(156,94,56,0)');
      ctx.fillStyle = g; ctx.fillRect(x, y, 3 + rng() * 5, 70 + rng() * 90);
    }
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 200; i++) { ctx.globalAlpha = 0.4 + rng() * 0.5; ctx.beginPath(); ctx.arc(rng() * W, rng() * H, 1 + rng() * 4, 0, TAU); ctx.fill(); }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }, { wrap: false });
}

/* ------------------------------- hazard stripes ---------------------------- */

export function makeHazardTexture() {
  return makeCanvasTexture(256, 256, (ctx, W, H) => {
    const rng = mulberry32(404);
    // clean, tileable 45-degree safety stripes (world-space UVs keep them square)
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const yellow = [242, 198, 68], dark = [54, 72, 76];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const band = Math.floor(((x + y) / 64) % 2);
      const c = band ? yellow : dark;
      const i = (y * W + x) * 4;
      const n = (rng() - 0.5) * 10;
      d[i] = c[0] + n; d[i + 1] = c[1] + n; d[i + 2] = c[2] + n; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // paint wear: chipped concrete showing through, scuffs, wet grime
    for (let i = 0; i < 100; i++) {
      ctx.globalAlpha = 0.16 + rng() * 0.45;
      ctx.fillStyle = rng() < 0.6 ? '#c9cdc2' : (rng() < 0.5 ? '#6d817f' : '#f6e4a2');
      const x = rng() * W, y = rng() * H;
      ctx.beginPath(); ctx.ellipse(x, y, 1 + rng() * 7, 0.7 + rng() * 3.4, rng() * 3, 0, TAU); ctx.fill();
    }
    for (let i = 0; i < 8; i++) {
      const x = rng() * W, y = rng() * H, r = 20 + rng() * 50;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(72,100,102,0.3)'); g.addColorStop(1, 'rgba(72,100,102,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }, { wrap: true });
}

/* -------------------------------- brass plaque ----------------------------- */

export function makePlaqueTexture() {
  return makeCanvasTexture(1024, 160, (ctx, W, H) => {
    const rng = mulberry32(177);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#e6c177'); g.addColorStop(0.35, '#f2d797'); g.addColorStop(0.62, '#d7ac5e'); g.addColorStop(1, '#b88944');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // brushed metal streaks
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(255,247,214,0.11)' : 'rgba(108,74,34,0.09)';
      ctx.fillRect(0, rng() * H, W, 1 + rng() * 2);
    }
    // patina corners
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, 130);
      rg.addColorStop(0, 'rgba(74,102,86,0.42)'); rg.addColorStop(1, 'rgba(74,102,86,0)');
      ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    }
    // engraved double border
    ctx.strokeStyle = 'rgba(74,52,24,0.68)'; ctx.lineWidth = 4;
    roundRect(ctx, 16, 14, W - 32, H - 28, 8); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,245,206,0.5)'; ctx.lineWidth = 1.5;
    roundRect(ctx, 20, 18, W - 40, H - 36, 6); ctx.stroke();
    // screws
    for (const [x, y] of [[42, 80], [W - 42, 80]]) {
      ctx.fillStyle = '#8d6b3c'; ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f5dd9f'; ctx.beginPath(); ctx.arc(x - 2, y - 2, 5, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#6d512c'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(x - 6, y + 2); ctx.lineTo(x + 6, y - 2); ctx.stroke();
    }
    // engraved lettering (dark shadow + pale inset highlight)
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 68px "Hiragino Mincho ProN", "Yu Mincho", "Songti SC", serif';
    ctx.fillStyle = 'rgba(255,246,208,0.62)'; ctx.fillText('潮 見 港', W / 2 + 2, 64 + 2);
    ctx.fillStyle = '#4d3c22'; ctx.fillText('潮 見 港', W / 2, 64);
    ctx.font = '600 25px "Avenir Next", "Hiragino Sans", sans-serif';
    ctx.fillStyle = '#564223';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '7px';
    ctx.fillText('SHIOMI HARBOR  ·  AFTERNOON SHOWER', W / 2, 122);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    // tiny scratches
    ctx.strokeStyle = 'rgba(255,248,220,0.2)'; ctx.lineWidth = 1;
    for (let i = 0; i < 16; i++) { ctx.beginPath(); const x = rng() * W, y = rng() * H; ctx.moveTo(x, y); ctx.lineTo(x + 12 + rng() * 40, y + (rng() - 0.5) * 8); ctx.stroke(); }
  }, { wrap: false });
}

/* --------------------------------- seabed --------------------------------- */

export function makeSeabedTopTexture() {
  return makeCanvasTexture(1024, 1024, (ctx, W, H) => {
    const rng = mulberry32(9121);
    ctx.fillStyle = '#87a497'; ctx.fillRect(0, 0, W, H);
    // soft sand/teal clouding
    for (let i = 0; i < 60; i++) {
      const x = rng() * W, y = rng() * H, r = 40 + rng() * 160;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const cols = ['#a9bda8', '#6b918a', '#577f80', '#b6c5a8', '#759a90'];
      const c = cols[Math.floor(rng() * cols.length)];
      g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.25 + rng() * 0.25; ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    // rippled sand lines
    for (let k = 0; k < 24; k++) {
      ctx.strokeStyle = 'rgba(221,231,207,0.16)'; ctx.lineWidth = 2 + rng() * 5;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 26) { const y = k * 44 + Math.sin(x * 0.017 + k * 1.2) * 14 + (rng() - 0.5) * 4; x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
      ctx.stroke();
    }
    // pebbles & broken shells
    for (let i = 0; i < 900; i++) {
      const x = rng() * W, y = rng() * H, rx = 2 + rng() * 9, ry = rx * (0.45 + rng() * 0.55), rot = rng() * 3;
      const cols = ['#d5d2c0', '#b5b9ab', '#8f9d97', '#e4dcc4', '#738f8c', '#c6b89f', '#5e7c7d'];
      ctx.fillStyle = cols[Math.floor(rng() * cols.length)];
      ctx.globalAlpha = 0.55 + rng() * 0.4;
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.5; ctx.fillStyle = 'rgba(245,244,222,0.5)';
      ctx.beginPath(); ctx.ellipse(x - rx * 0.25, y - ry * 0.3, rx * 0.4, ry * 0.35, rot, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // little tufts / detritus
    for (let i = 0; i < 160; i++) {
      const x = rng() * W, y = rng() * H;
      ctx.strokeStyle = rng() < 0.5 ? 'rgba(66,104,78,0.45)' : 'rgba(96,130,90,0.4)'; ctx.lineWidth = 1.5 + rng() * 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + (rng() - 0.5) * 16, y - 10 - rng() * 10, x + (rng() - 0.5) * 24, y - 14 - rng() * 20); ctx.stroke();
    }
    // bright caustic dapples
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 26; i++) {
      const x = rng() * W, y = rng() * H, r = 30 + rng() * 80;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(205,246,220,0.26)'); g.addColorStop(0.5, 'rgba(180,236,218,0.1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.55, rng() * 1.5, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }, { wrap: true });
}

export function makeStrataTexture(seed = 1, pxW = 1024, pxH = 256) {
  return makeCanvasTexture(pxW, pxH, (ctx, W, H) => {
    const rng = mulberry32(seed * 313 + 9);
    // layers: dark clay -> coarse gravel -> sand
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#8fa696'); g.addColorStop(0.28, '#718b7e'); g.addColorStop(0.62, '#4e6c69'); g.addColorStop(1, '#304b54');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // wavy strata boundaries
    for (let k = 0; k < 5; k++) {
      const yy = H * (0.16 + k * 0.17);
      ctx.fillStyle = ['rgba(216,208,177,0.16)', 'rgba(44,72,74,0.3)', 'rgba(182,164,132,0.16)', 'rgba(40,68,72,0.35)', 'rgba(201,190,160,0.12)'][k];
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 24) ctx.lineTo(x, yy + Math.sin(x * 0.012 + k * 2.2) * 12 + Math.sin(x * 0.031 + k) * 5);
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    }
    // gravel & pebbles packed in the cut section
    for (let i = 0; i < 520; i++) {
      const x = rng() * W, yy = rng() * H, rx = 3 + rng() * 13, ry = rx * (0.4 + rng() * 0.5);
      const cols = ['#c8c4ad', '#a6ac9b', '#e4dac0', '#7e948c', '#d8c9a8', '#657f7f', '#b8b29c', '#e8dfca'];
      ctx.fillStyle = cols[Math.floor(rng() * cols.length)];
      ctx.globalAlpha = 0.55 + rng() * 0.4;
      ctx.beginPath(); ctx.ellipse(x, yy, rx, ry, rng() * 3, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.4; ctx.fillStyle = 'rgba(28,52,58,0.8)';
      ctx.beginPath(); ctx.ellipse(x + rx * 0.2, yy + ry * 0.45, rx * 0.8, ry * 0.45, 0, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // bottom dark band + top bright sand lip (tank floor edge)
    const b = ctx.createLinearGradient(0, H * 0.7, 0, H);
    b.addColorStop(0, 'rgba(20,48,58,0)'); b.addColorStop(1, 'rgba(20,48,58,0.7)');
    ctx.fillStyle = b; ctx.fillRect(0, H * 0.7, W, H * 0.3);
    const t = ctx.createLinearGradient(0, 0, 0, 20);
    t.addColorStop(0, 'rgba(232,238,214,0.85)'); t.addColorStop(1, 'rgba(232,238,214,0)');
    ctx.fillStyle = t; ctx.fillRect(0, 0, W, 20);
  }, { wrap: true });
}

/* ------------------------------ misc textures ------------------------------ */

export function makeSoftHaloTexture(inner = 'rgba(255,244,204,0.95)', outer = 'rgba(255,232,170,0)') {
  return makeCanvasTexture(128, 128, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    g.addColorStop(0, inner); g.addColorStop(0.3, inner); g.addColorStop(1, outer);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }, { wrap: false });
}

export function makeStoneWallTexture() {
  return makeCanvasTexture(512, 256, (ctx, W, H) => {
    const rng = mulberry32(612);
    ctx.fillStyle = '#697f7a'; ctx.fillRect(0, 0, W, H);
    for (let row = 0; row < 4; row++) {
      let x = -20 + rng() * 30;
      const y0 = row * 64;
      while (x < W) {
        const w = 44 + rng() * 64;
        ctx.fillStyle = ['#c3c5b6', '#b3baaf', '#d2cfbc', '#a6b3af', '#bfc2b2'][Math.floor(rng() * 5)];
        roundRect(ctx, x + 3, y0 + 4, w - 6, 56 + rng() * 3, 8); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,240,0.25)'; ctx.fillRect(x + 8, y0 + 7, w - 18, 4);
        ctx.fillStyle = 'rgba(48,74,72,0.3)'; ctx.fillRect(x + 8, y0 + 50, w - 16, 5);
        for (let k = 0; k < 5; k++) { ctx.fillStyle = 'rgba(55,83,77,0.15)'; ctx.beginPath(); ctx.arc(x + 10 + rng() * (w - 20), y0 + 12 + rng() * 36, 2 + rng() * 6, 0, TAU); ctx.fill(); }
        if (rng() < 0.35) { ctx.fillStyle = 'rgba(105,134,88,0.3)'; ctx.beginPath(); ctx.ellipse(x + rng() * w, y0 + 50, 18 + rng() * 22, 9 + rng() * 8, 0, 0, TAU); ctx.fill(); }
        x += w;
      }
    }
  }, { wrap: true });
}

export function makeManholeTexture() {
  return makeCanvasTexture(256, 256, (ctx, W, H) => {
    const rng = mulberry32(55);
    ctx.clearRect(0, 0, W, H);
    ctx.beginPath(); ctx.arc(128, 128, 120, 0, TAU); ctx.fillStyle = '#6f8784'; ctx.fill();
    ctx.strokeStyle = '#425d60'; ctx.lineWidth = 10; ctx.stroke();
    ctx.beginPath(); ctx.arc(128, 128, 98, 0, TAU); ctx.strokeStyle = '#96aaa2'; ctx.lineWidth = 4; ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU;
      ctx.strokeStyle = 'rgba(45,68,70,0.75)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(128 + Math.cos(a) * 32, 128 + Math.sin(a) * 32); ctx.lineTo(128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92); ctx.stroke();
    }
    ctx.fillStyle = '#8fa49f'; ctx.beginPath(); ctx.arc(128, 128, 24, 0, TAU); ctx.fill();
    // wet glints
    for (let i = 0; i < 30; i++) { ctx.strokeStyle = 'rgba(230,247,236,0.3)'; ctx.lineWidth = 2 + rng() * 3; const a = rng() * TAU; ctx.beginPath(); ctx.arc(128, 128, 50 + rng() * 55, a, a + 0.25 + rng() * 0.4); ctx.stroke(); }
  }, { wrap: false });
}

export default {
  makeConcreteTopTexture, makeMasonryTexture, makeHarborStencilTexture, makeTideGaugeTexture,
  makeHazardTexture, makePlaqueTexture, makeSeabedTopTexture, makeStrataTexture, makeSoftHaloTexture,
  makeStoneWallTexture, makeManholeTexture,
};
