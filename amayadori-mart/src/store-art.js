import * as THREE from 'three';
import { FONT_JP, FONT_LATIN, canvasTexture, roundRect } from './lib.js';

// ─────────────────────────────────────────────────────────────
//  store-art.js — painted brand signage, glass decals, mat, posters
//  All copy is original in-world copy for あまやどりマート.
// ─────────────────────────────────────────────────────────────

export function drawUmbrellaLogo(ctx, cx, cy, r, opts = {}) {
  const ring = opts.ring ?? '#1c5662';
  const bg = opts.bg ?? '#1c5662';
  const canopy = opts.canopy ?? '#fff2d1';
  const accent = opts.accent ?? '#ff846f';
  const gold = opts.gold ?? '#ffd36a';
  ctx.save();
  ctx.translate(cx, cy);
  // badge
  if (opts.badge !== false) {
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = opts.rim ?? '#fff2d1';
    ctx.lineWidth = Math.max(3, r * 0.065);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.91, 0, Math.PI * 2); ctx.stroke();
    // tiny stars
    ctx.fillStyle = gold;
    for (const [sx, sy, ss] of [[-0.58, -0.48, 0.10], [0.60, 0.46, 0.075], [0.5, -0.58, 0.055]]) {
      star(ctx, sx * r, sy * r, ss * r, 5);
    }
    // raindrops
    ctx.fillStyle = '#9de2d2';
    for (const [dx, dy, s] of [[-0.58, 0.36, 0.075], [-0.38, 0.54, 0.05], [0.6, 0.06, 0.05]]) {
      drop(ctx, dx * r, dy * r, s * r);
    }
  }
  // umbrella canopy
  ctx.fillStyle = canopy;
  ctx.beginPath();
  ctx.moveTo(-0.56 * r, 0.06 * r);
  ctx.quadraticCurveTo(-0.46 * r, -0.56 * r, 0, -0.6 * r);
  ctx.quadraticCurveTo(0.46 * r, -0.56 * r, 0.56 * r, 0.06 * r);
  // scalloped underside
  ctx.quadraticCurveTo(0.42 * r, 0.2 * r, 0.28 * r, 0.06 * r);
  ctx.quadraticCurveTo(0.14 * r, 0.2 * r, 0, 0.06 * r);
  ctx.quadraticCurveTo(-0.14 * r, 0.2 * r, -0.28 * r, 0.06 * r);
  ctx.quadraticCurveTo(-0.42 * r, 0.2 * r, -0.56 * r, 0.06 * r);
  ctx.closePath(); ctx.fill();
  // ribs
  ctx.strokeStyle = 'rgba(28,86,98,0.35)'; ctx.lineWidth = Math.max(1.5, r * 0.035);
  ctx.beginPath(); ctx.moveTo(0, -0.58 * r); ctx.quadraticCurveTo(-0.12 * r, -0.3 * r, -0.26 * r, 0.07 * r); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -0.58 * r); ctx.quadraticCurveTo(0.12 * r, -0.3 * r, 0.26 * r, 0.07 * r); ctx.stroke();
  // top nub
  ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(0, -0.62 * r, r * 0.06, 0, 7); ctx.fill();
  // handle
  ctx.strokeStyle = accent; ctx.lineWidth = Math.max(3, r * 0.085); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 0.07 * r); ctx.lineTo(0, 0.56 * r); ctx.arc(-0.1 * r, 0.56 * r, 0.1 * r, 0, Math.PI, false); ctx.stroke();
  ctx.restore();
}

function star(ctx, x, y, r, n = 5) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const rr = i % 2 === 0 ? r : r * 0.42;
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
}

function drop(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r * 1.7);
  ctx.bezierCurveTo(x + r * 1.25, y - r * 0.2, x + r * 1.35, y + r * 1.1, x, y + r * 1.25);
  ctx.bezierCurveTo(x - r * 1.35, y + r * 1.1, x - r * 1.25, y - r * 0.2, x, y - r * 1.7);
  ctx.fill();
}

function paintWarmSignBg(ctx, w, h, opts = {}) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#fff9e9');
  g.addColorStop(0.5, '#fff2d5');
  g.addColorStop(1, '#ffe6b9');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // faint diagonal sun-ray sheen from left logo
  ctx.save();
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#ffc778';
    ctx.beginPath();
    ctx.moveTo(-80, h * 0.5);
    ctx.lineTo(w * 0.55, -h * (0.2 + i * 0.16));
    ctx.lineTo(w * 0.64, -h * (0.2 + i * 0.16));
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // tiny raindrop / star confetti on the cream face
  ctx.save();
  for (let i = 0; i < 26; i++) {
    const x = 60 + ((i * 197) % (w - 120));
    const y = 26 + ((i * 83) % (h - 52));
    ctx.globalAlpha = 0.12 + ((i * 13) % 7) * 0.012;
    ctx.fillStyle = i % 3 === 0 ? '#2e9b9a' : '#ff846f';
    if (i % 2) drop(ctx, x, y, 4.2); else star(ctx, x, y, 5, 4);
  }
  ctx.restore();
}

export function makeMainSignTexture() {
  return canvasTexture(2048, 192, (ctx, w, h) => {
    paintWarmSignBg(ctx, w, h);
    // inner pinline frame
    ctx.strokeStyle = '#235b64'; ctx.lineWidth = 4;
    roundRect(ctx, 10, 10, w - 20, h - 20, 22); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,132,111,0.55)'; ctx.lineWidth = 2;
    roundRect(ctx, 18, 18, w - 36, h - 36, 16); ctx.stroke();
    // bottom brand strip
    const bg = ctx.createLinearGradient(0, h - 16, 0, h - 5);
    bg.addColorStop(0, '#2e9b9a'); bg.addColorStop(1, '#1c5662');
    ctx.fillStyle = bg; ctx.fillRect(24, h - 15, w - 48, 7);
    ctx.fillStyle = '#ff846f'; ctx.fillRect(24, h - 15, 310, 7);

    // logo
    drawUmbrellaLogo(ctx, 112, 90, 64);

    // brand wordmark
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.letterSpacing = '3px';
    ctx.font = '900 124px ' + FONT_JP;
    ctx.fillStyle = 'rgba(20,42,56,0.18)';
    ctx.fillText('あまやどり', 210, 100);
    ctx.fillStyle = '#1c4d5c';
    ctx.fillText('あまやどり', 206, 95);
    const w1 = ctx.measureText('あまやどり').width;
    ctx.fillStyle = 'rgba(92,40,28,0.16)';
    ctx.fillText('マート', 206 + w1 + 6 + 3, 101);
    ctx.fillStyle = '#ef6b5c';
    ctx.fillText('マート', 206 + w1 + 6, 96);
    const wTot = w1 + 6 + ctx.measureText('マート').width;

    // English subline + poetic tagline
    ctx.letterSpacing = '7px';
    ctx.font = '700 23px ' + FONT_LATIN;
    ctx.fillStyle = '#50606f';
    ctx.fillText('A M A Y A D O R I   M A R T', 212, 158);
    ctx.letterSpacing = '2px';
    ctx.font = '700 24px ' + FONT_JP;
    ctx.fillStyle = '#3c6570';
    ctx.textAlign = 'right';
    ctx.fillText('雨の日も、まちの灯り。', 1518, 157);

    // 24H pill
    const px = 1600, py = 30, pw = 356, ph = 104;
    ctx.save();
    ctx.shadowColor = 'rgba(110,40,30,0.25)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 5;
    const pg = ctx.createLinearGradient(0, py, 0, py + ph);
    pg.addColorStop(0, '#ff8975'); pg.addColorStop(1, '#e95c52');
    ctx.fillStyle = pg;
    roundRect(ctx, px, py, pw, ph, 50); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,244,220,0.82)'; ctx.lineWidth = 3;
    roundRect(ctx, px + 8, py + 8, pw - 16, ph - 16, 43); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff8e7'; ctx.font = '900 72px ' + FONT_JP;
    ctx.letterSpacing = '4px';
    ctx.fillText('24H', px + pw / 2, py + ph / 2 + 2);
    ctx.letterSpacing = '1px';
    ctx.fillStyle = '#1c4d5c'; ctx.font = '700 21px ' + FONT_JP;
    ctx.fillText('年中無休  ·  ATM  ·  COFFEE', 1772, 159);
    // tiny star on pill
    ctx.fillStyle = '#ffe39a'; star(ctx, px + 34, py + 30, 10, 5);
    ctx.fillStyle = '#fff8e7'; star(ctx, px + pw - 34, py + ph - 26, 7, 5);
  });
}

export function makeSideSignTexture() {
  return canvasTexture(1536, 208, (ctx, w, h) => {
    paintWarmSignBg(ctx, w, h);
    ctx.strokeStyle = '#235b64'; ctx.lineWidth = 5; roundRect(ctx, 10, 10, w - 20, h - 20, 24); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,132,111,0.55)'; ctx.lineWidth = 2; roundRect(ctx, 19, 19, w - 38, h - 38, 17); ctx.stroke();
    ctx.fillStyle = '#2e9b9a'; ctx.fillRect(24, h - 17, w - 48, 7);
    ctx.fillStyle = '#ff846f'; ctx.fillRect(w - 330, h - 17, 306, 7);

    drawUmbrellaLogo(ctx, 102, 98, 58);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '2px';
    ctx.font = '900 92px ' + FONT_JP;
    ctx.fillStyle = '#1c4d5c';
    ctx.fillText('あまやどり', 182, 90);
    const w1 = ctx.measureText('あまやどり').width;
    ctx.fillStyle = '#ef6b5c';
    ctx.fillText('マート', 182 + w1 + 4, 90);
    ctx.font = '700 25px ' + FONT_LATIN; ctx.fillStyle = '#52616e'; ctx.letterSpacing = '7px';
    ctx.fillText('A M A Y A D O R I   M A R T', 186, 160);
    ctx.textAlign = 'right'; ctx.letterSpacing = '1px';
    ctx.font = '700 26px ' + FONT_JP; ctx.fillStyle = '#3c6570';
    ctx.fillText('雨の日も、まちの灯り。', 1116, 158);

    // 24H circle/pill
    const px = 1184, py = 38, pw = 286, ph = 104;
    const pg = ctx.createLinearGradient(0, py, 0, py + ph);
    pg.addColorStop(0, '#ff8975'); pg.addColorStop(1, '#e95c52');
    ctx.fillStyle = pg; roundRect(ctx, px, py, pw, ph, 50); ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,220,0.8)'; ctx.lineWidth = 3; roundRect(ctx, px + 8, py + 8, pw - 16, ph - 16, 43); ctx.stroke();
    ctx.fillStyle = '#fff8e7'; ctx.font = '900 70px ' + FONT_JP; ctx.textAlign = 'center';
    ctx.fillText('24H', px + pw / 2, py + ph / 2 + 2);
    ctx.fillStyle = '#ffe39a'; star(ctx, px + 30, py + 26, 9, 5);
  });
}

export function makeBladeSignTexture() {
  return canvasTexture(384, 768, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#fff9e8'); g.addColorStop(0.55, '#fff0cf'); g.addColorStop(1, '#ffe4b6');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // border
    ctx.strokeStyle = '#235b64'; ctx.lineWidth = 10; roundRect(ctx, 12, 12, w - 24, h - 24, 36); ctx.stroke();
    ctx.strokeStyle = '#ff846f'; ctx.lineWidth = 4; roundRect(ctx, 25, 25, w - 50, h - 50, 28); ctx.stroke();
    // decorative raindrops
    ctx.save(); ctx.globalAlpha = 0.18;
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? '#2e9b9a' : '#ff846f';
      drop(ctx, 42 + (i * 67) % (w - 84), 42 + ((i * 121) % 150), 9);
      drop(ctx, 42 + ((i * 53) + 90) % (w - 84), h - 44 - ((i * 71) % 130), 8);
    }
    ctx.restore();
    drawUmbrellaLogo(ctx, w / 2, 128, 76);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1c4d5c'; ctx.font = '900 34px ' + FONT_JP; ctx.letterSpacing = '4px';
    ctx.fillText('あまやどりマート', w / 2, 240);
    // divider
    ctx.strokeStyle = 'rgba(35,91,100,0.4)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(70, 272); ctx.lineTo(w - 70, 272); ctx.stroke();
    ctx.fillStyle = '#ef6b5c'; ctx.font = '900 168px ' + FONT_JP; ctx.letterSpacing = '2px';
    ctx.fillText('24', w / 2, 398);
    ctx.fillStyle = '#1c6a72'; ctx.font = '900 100px ' + FONT_JP;
    ctx.fillText('H', w / 2, 505);
    ctx.fillStyle = '#1c4d5c'; ctx.font = '700 32px ' + FONT_LATIN; ctx.letterSpacing = '8px';
    ctx.fillText('OPEN EVERYDAY', w / 2, 574);
    ctx.letterSpacing = '3px'; ctx.font = '700 30px ' + FONT_JP; ctx.fillStyle = '#426470';
    ctx.fillText('年中無休', w / 2, 628);
    ctx.font = '700 24px ' + FONT_JP; ctx.fillStyle = '#5a7480'; ctx.letterSpacing = '1px';
    ctx.fillText('ATM・COFFEE・COPY', w / 2, 676);
    ctx.fillStyle = '#235b64'; ctx.fillRect(40, h - 44, w - 80, 8);
    ctx.fillStyle = '#ff846f'; ctx.fillRect(40, h - 44, 96, 8);
  });
}

export function makeLogoStickerTexture() {
  return canvasTexture(320, 320, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // cream halo ring + badge
    ctx.fillStyle = 'rgba(255,247,228,0.92)';
    ctx.beginPath(); ctx.arc(w / 2, h / 2, 150, 0, 7); ctx.fill();
    drawUmbrellaLogo(ctx, w / 2, h / 2, 136);
  });
}

export function makeHoursStickerTexture() {
  return canvasTexture(720, 200, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,247,226,0.94)';
    roundRect(ctx, 12, 26, w - 24, h - 52, 48); ctx.fill();
    ctx.strokeStyle = '#1c5c66'; ctx.lineWidth = 8; roundRect(ctx, 12, 26, w - 24, h - 52, 48); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,132,111,0.8)'; ctx.lineWidth = 3; roundRect(ctx, 25, 39, w - 50, h - 78, 36); ctx.stroke();
    // little clock icon
    ctx.strokeStyle = '#1c5c66'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(88, h / 2, 34, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(88, h / 2); ctx.lineTo(88, h / 2 - 20); ctx.moveTo(88, h / 2); ctx.lineTo(104, h / 2 + 8); ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1c4d5c'; ctx.font = '900 70px ' + FONT_JP; ctx.letterSpacing = '3px';
    ctx.fillText('24時間営業', 152, h / 2 - 10);
    ctx.font = '700 26px ' + FONT_LATIN; ctx.fillStyle = '#ef6b5c'; ctx.letterSpacing = '4px';
    ctx.fillText('OPEN EVERYDAY', 156, h / 2 + 48);
  });
}

export function makeServicesStickerTexture() {
  return canvasTexture(1000, 150, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 46px ' + FONT_JP; ctx.letterSpacing = '3px';
    ctx.lineJoin = 'round'; ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(18,52,62,0.85)';
    ctx.strokeText('ATM・コピー・宅配便・Wi-Fi', w / 2, h / 2);
    ctx.fillStyle = '#fff7e5';
    ctx.fillText('ATM・コピー・宅配便・Wi-Fi', w / 2, h / 2);
  });
}

export function makeRainStickerTexture() {
  return canvasTexture(360, 360, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const c = w / 2;
    // scalloped-ish round sticker
    ctx.fillStyle = '#ffede0';
    ctx.beginPath(); ctx.arc(c, c, 164, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ef6b5c'; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(c, c, 158, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(35,91,100,0.65)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(c, c, 142, 0, 7); ctx.stroke();
    ctx.fillStyle = '#9de2d2'; for (const [x, y, r] of [[96, 88, 10], [260, 100, 8], [278, 250, 11], [92, 260, 8]]) drop(ctx, x, y, r);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1c4d5c'; ctx.font = '900 44px ' + FONT_JP; ctx.letterSpacing = '2px';
    ctx.fillText('雨の日は', c, 122);
    ctx.fillStyle = '#ef6b5c'; ctx.font = '900 68px ' + FONT_JP;
    ctx.fillText('ポイント', c, 190);
    ctx.fillText('2倍', c, 254);
    ctx.fillStyle = '#426470'; ctx.font = '700 22px ' + FONT_JP; ctx.letterSpacing = '3px';
    ctx.fillText('あまやどりカード', c, 304);
  });
}

export function makeDoorBandTexture() {
  return canvasTexture(768, 160, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(20,82,94,0.86)';
    roundRect(ctx, 4, 26, w - 8, h - 52, 28); ctx.fill();
    ctx.strokeStyle = 'rgba(255,245,222,0.7)'; ctx.lineWidth = 4; roundRect(ctx, 12, 34, w - 24, h - 68, 22); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff7e4'; ctx.font = '700 52px ' + FONT_JP; ctx.letterSpacing = '10px';
    ctx.fillText('自 動 ド ア', w / 2, h / 2 - 2);
    // little arrows
    ctx.strokeStyle = '#fff7e4'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [x, s] of [[88, 1], [w - 88, -1]]) {
      ctx.beginPath(); ctx.moveTo(x - s * 14, h / 2); ctx.lineTo(x + s * 14, h / 2); ctx.moveTo(x + s * 2, h / 2 - 14); ctx.lineTo(x + s * 16, h / 2); ctx.lineTo(x + s * 2, h / 2 + 14); ctx.stroke();
    }
  });
}

export function makeMatTexture() {
  return canvasTexture(1024, 512, (ctx, w, h) => {
    // deep teal woven mat
    ctx.fillStyle = '#173c45'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 5) {
      ctx.fillStyle = y % 10 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, y, w, 2);
    }
    for (let x = 0; x < w; x += 8) { ctx.fillStyle = 'rgba(0,0,0,0.06)'; ctx.fillRect(x, 0, 2, h); }
    // border
    ctx.strokeStyle = '#f3dfb6'; ctx.lineWidth = 12; roundRect(ctx, 26, 26, w - 52, h - 52, 34); ctx.stroke();
    ctx.strokeStyle = '#fe8a72'; ctx.lineWidth = 5; roundRect(ctx, 44, 44, w - 88, h - 88, 24); ctx.stroke();
    // logo
    drawUmbrellaLogo(ctx, 130, h / 2, 64, { badge: false, rim: '#173c45' });
    // text
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff3d7'; ctx.font = '900 86px ' + FONT_JP; ctx.letterSpacing = '8px';
    ctx.fillText('いらっしゃいませ', 228, 204);
    ctx.fillStyle = '#ffd793'; ctx.font = '700 34px ' + FONT_LATIN; ctx.letterSpacing = '9px';
    ctx.fillText('W E L C O M E   T O   A M A Y A D O R I', 232, 290);
    ctx.fillStyle = 'rgba(255,243,215,0.75)'; ctx.font = '700 26px ' + FONT_JP; ctx.letterSpacing = '4px';
    ctx.fillText('雨の日も、まちの灯り。', 232, 350);
    // tiny stars
    ctx.fillStyle = '#ffd36a'; star(ctx, w - 120, 100, 14, 5); star(ctx, w - 84, 400, 9, 5);
  });
}

export function makeWallPosterTexture() {
  return canvasTexture(480, 720, (ctx, w, h) => {
    ctx.fillStyle = '#fff5e0'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1c5662'; ctx.fillRect(0, 0, w, 16); ctx.fillRect(0, h - 16, w, 16);
    // soft rain stripes
    ctx.save(); ctx.globalAlpha = 0.12; ctx.strokeStyle = '#2e9b9a'; ctx.lineWidth = 5;
    for (let i = 0; i < 11; i++) { ctx.beginPath(); ctx.moveTo(30 + i * 44, 30); ctx.lineTo(8 + i * 44, 250); ctx.stroke(); }
    ctx.restore();
    drawUmbrellaLogo(ctx, w / 2, 210, 118);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1c4d5c'; ctx.font = '900 66px ' + FONT_JP; ctx.letterSpacing = '4px';
    ctx.fillText('雨の日も、', w / 2, 418);
    ctx.fillStyle = '#ef6b5c'; ctx.font = '900 78px ' + FONT_JP;
    ctx.fillText('あまやどり。', w / 2, 510);
    ctx.strokeStyle = 'rgba(35,91,100,0.4)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(90, 568); ctx.lineTo(w - 90, 568); ctx.stroke();
    ctx.fillStyle = '#426470'; ctx.font = '700 26px ' + FONT_JP; ctx.letterSpacing = '3px';
    ctx.fillText('雨宿りマート 雨宿り町店', w / 2, 612);
    ctx.font = '700 20px ' + FONT_LATIN; ctx.fillStyle = '#758591'; ctx.letterSpacing = '4px';
    ctx.fillText('A M A Y A D O R I   M A R T', w / 2, 654);
    // small drops
    ctx.fillStyle = '#9de2d2'; for (const [x, y, r] of [[58, 104, 9], [424, 132, 7], [400, 590, 7]]) drop(ctx, x, y, r);
  });
}

export function makeSidePosterTexture() {
  return canvasTexture(420, 640, (ctx, w, h) => {
    ctx.fillStyle = '#fff5e1'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2e9b9a'; ctx.lineWidth = 10; ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = '#1c4d5c'; ctx.fillRect(0, 0, w, 96);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff3d7'; ctx.font = '900 48px ' + FONT_JP; ctx.letterSpacing = '5px';
    ctx.fillText('雨宿り町店', w / 2, 52);
    drawUmbrellaLogo(ctx, w / 2, 206, 80, { badge: false });
    ctx.fillStyle = '#1c4d5c'; ctx.font = '900 52px ' + FONT_JP; ctx.letterSpacing = '2px';
    ctx.fillText('24時間、', w / 2, 340);
    ctx.fillStyle = '#ef6b5c'; ctx.fillText('あいてます。', w / 2, 404);
    ctx.strokeStyle = 'rgba(35,91,100,0.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(60, 450); ctx.lineTo(w - 60, 450); ctx.stroke();
    ctx.fillStyle = '#426470'; ctx.font = '700 27px ' + FONT_JP; ctx.letterSpacing = '2px';
    ctx.fillText('ATM・コピー・宅配便', w / 2, 502);
    ctx.fillText('Wi-Fi 使えます', w / 2, 544);
    ctx.fillStyle = '#8a9aa3'; ctx.font = '700 18px ' + FONT_LATIN; ctx.letterSpacing = '4px';
    ctx.fillText('A M A Y A D O R I   M A R T', w / 2, 598);
  });
}

export function makeAddressPlateTexture() {
  return canvasTexture(512, 160, (ctx, w, h) => {
    ctx.fillStyle = '#153d48'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#f0ddba'; ctx.lineWidth = 6; roundRect(ctx, 9, 9, w - 18, h - 18, 14); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff2d6'; ctx.font = '700 48px ' + FONT_JP; ctx.letterSpacing = '3px';
    ctx.fillText('雨宿り町 三丁目 14-2', w / 2, 60);
    ctx.fillStyle = '#e8c67f'; ctx.font = '700 24px ' + FONT_LATIN; ctx.letterSpacing = '5px';
    ctx.fillText('A M A Y A D O R I - C H O   3 - 1 4 - 2', w / 2, 112);
  });
}
