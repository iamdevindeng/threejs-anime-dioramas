import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import {
  FONT_JP, FONT_LATIN,
  toon, canvasTexture, roundRect, addBox, addRBox,
} from './lib.js';

// ─────────────────────────────────────────────────────────────
//  world.js — collectible plinth, wet roads, pavements, markings
//  Complete square base: x,z ∈ [-7.5, 7.5], top y = 0.
// ─────────────────────────────────────────────────────────────

function rng(seed = 12345) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const R = rng(8924);

// ── textures ────────────────────────────────────────────────
function makeAsphaltTexture() {
  return canvasTexture(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#1a2338';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 22; i++) {
      const x = R() * w, y = R() * h, rr = 60 + R() * 180;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      g.addColorStop(0, R() > 0.45 ? 'rgba(9,15,30,0.34)' : 'rgba(72,86,116,0.14)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    for (let i = 0; i < 14000; i++) {
      const x = R() * w, y = R() * h;
      ctx.fillStyle = R() > 0.55 ? 'rgba(126,145,180,0.16)' : 'rgba(5,9,18,0.22)';
      const s = 0.6 + R() * 1.7;
      ctx.fillRect(x, y, s, s);
    }
    ctx.strokeStyle = 'rgba(5,8,18,0.38)'; ctx.lineWidth = 1.2;
    for (let k = 0; k < 4; k++) {
      let x = R() * w, y = R() * h;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let j = 0; j < 14; j++) { x += 8 + R() * 20; y += (R() - 0.5) * 26; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = 'rgba(172,200,234,0.28)';
      ctx.fillRect(R() * w, R() * h, 1.2, 1.2);
    }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, repeat: new THREE.Vector2(2.4, 2.4) });
}

function makePaverTexture() {
  return canvasTexture(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#b6b3ad'; ctx.fillRect(0, 0, w, h);
    const n = 8, s = w / n;
    for (let iy = 0; iy < n; iy++) {
      for (let ix = 0; ix < n; ix++) {
        const base = Math.round(178 + (R() - 0.5) * 14);
        ctx.fillStyle = 'rgb(' + (base + 4) + ',' + (base + 1) + ',' + (base - 3) + ')';
        ctx.fillRect(ix * s + 3, iy * s + 3, s - 6, s - 6);
        const g = ctx.createLinearGradient(ix * s, iy * s, ix * s + s, iy * s + s);
        g.addColorStop(0, 'rgba(255,252,242,0.10)');
        g.addColorStop(0.6, 'rgba(255,255,255,0)');
        g.addColorStop(1, 'rgba(28,38,58,0.14)');
        ctx.fillStyle = g; ctx.fillRect(ix * s + 3, iy * s + 3, s - 6, s - 6);
      }
    }
    ctx.strokeStyle = 'rgba(72,76,92,0.66)'; ctx.lineWidth = 5;
    for (let i = 0; i <= n; i++) {
      ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * s); ctx.lineTo(w, i * s); ctx.stroke();
    }
    for (let i = 0; i < 26; i++) {
      const x = R() * w, y = R() * h, rr = 18 + R() * 70;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      g.addColorStop(0, 'rgba(42,54,78,0.20)'); g.addColorStop(1, 'rgba(42,54,78,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rr, 0, 7); ctx.fill();
    }
    for (let i = 0; i < 5000; i++) {
      const x = R() * w, y = R() * h;
      ctx.fillStyle = R() > 0.6 ? 'rgba(255,250,236,0.18)' : 'rgba(46,52,68,0.18)';
      ctx.fillRect(x, y, 1 + R() * 1.5, 1 + R() * 1.5);
    }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, repeat: new THREE.Vector2(1 / 4.8, 1 / 4.8) });
}

function makeAlleyTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#4d5667'; ctx.fillRect(0, 0, w, h);
    const rows = 7;
    for (let r = 0; r < rows; r++) {
      const y0 = (r / rows) * h, rh = h / rows;
      let x = -(R() * 50);
      while (x < w) {
        const rw = 44 + R() * 68;
        const g = Math.round(76 + R() * 34);
        ctx.fillStyle = 'rgb(' + (g - 6) + ',' + g + ',' + (g + 14) + ')';
        roundRect(ctx, x + 3, y0 + 3, rw - 6, rh - 6, 8); ctx.fill();
        ctx.strokeStyle = 'rgba(20,25,38,0.6)'; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = 'rgba(176,198,224,0.10)';
        roundRect(ctx, x + 9, y0 + 8, rw * 0.45, 7, 5); ctx.fill();
        x += rw;
      }
    }
    for (let i = 0; i < 1200; i++) {
      ctx.fillStyle = R() > 0.5 ? 'rgba(190,205,225,0.10)' : 'rgba(8,13,24,0.2)';
      ctx.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2);
    }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, repeat: new THREE.Vector2(1 / 1.5, 1 / 1.5) });
}

function makeConcreteTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#7c8596'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 36; i++) {
      const x = R() * w, y = R() * h, rr = 16 + R() * 70;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      g.addColorStop(0, R() > 0.5 ? 'rgba(30,38,54,0.3)' : 'rgba(160,172,186,0.16)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    ctx.strokeStyle = 'rgba(36,44,60,0.55)'; ctx.lineWidth = 3;
    for (let x = 0; x < w; x += 128) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let i = 0; i < 1400; i++) { ctx.fillStyle = 'rgba(20,26,38,0.2)'; ctx.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, repeat: new THREE.Vector2(1 / 2.2, 1 / 2.2) });
}

function makePlaqueTexture() {
  return canvasTexture(1536, 192, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#e8c686'); g.addColorStop(0.48, '#c69a5a'); g.addColorStop(1, '#a6793f');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      ctx.strokeStyle = 'rgba(255,244,210,' + (0.03 + R() * 0.06).toFixed(3) + ')';
      ctx.lineWidth = 1;
      const y = R() * h;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y + (R() - 0.5) * 5); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(64,42,20,0.72)'; ctx.lineWidth = 5; roundRect(ctx, 16, 15, w - 32, h - 30, 16); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,200,0.45)'; ctx.lineWidth = 2; roundRect(ctx, 23, 22, w - 46, h - 44, 12); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#33220f';
    ctx.font = '900 68px ' + FONT_JP;
    ctx.fillText('雨 宿 り マ ー ト', w / 2 - 150, 86);
    ctx.fillStyle = 'rgba(51,34,15,0.82)';
    ctx.font = '700 30px ' + FONT_LATIN;
    ctx.fillText('A M A Y A D O R I   M A R T', w / 2 + 345, 78);
    ctx.font = '700 24px ' + FONT_JP;
    ctx.fillStyle = 'rgba(51,34,15,0.72)';
    ctx.fillText('雨 夜 の 街 角   ·   R A I N Y  N I G H T  C O R N E R', w / 2 + 315, 122);
    ctx.strokeStyle = '#33220f'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(100, 96, 43, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#33220f'; ctx.beginPath(); ctx.arc(100, 92, 26, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(100, 92); ctx.lineTo(100, 118); ctx.arc(93, 118, 7, 0, Math.PI, false); ctx.stroke();
    ctx.font = '700 22px ' + FONT_LATIN; ctx.fillStyle = 'rgba(51,34,15,0.72)';
    ctx.fillText('No. 03  /  1 : 64', w - 148, 150);
  });
}

function makePaintTexture(seed = 3) {
  const r = rng(seed);
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#e9f0f7'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 380; i++) {
      ctx.fillStyle = 'rgba(24,34,52,' + (0.25 + r() * 0.55).toFixed(2) + ')';
      const s = 1 + r() * 4;
      ctx.fillRect(r() * w, r() * h, s, s * (0.5 + r()));
    }
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = 'rgba(24,34,52,0.34)';
      ctx.beginPath(); ctx.ellipse(r() * w, r() * h, 6 + r() * 24, 2 + r() * 6, r() * 3, 0, 7); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(24,34,52,0.42)'; ctx.lineWidth = 1.5;
    for (let k = 0; k < 2; k++) {
      let x = r() * w, y = 0;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let j = 0; j < 8; j++) { x += (r() - 0.5) * 22; y += 32; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
}

function makeShimmerTexture(seed = 71) {
  const r = rng(seed);
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {
      const x = r() * w, y = r() * h, len = 1 + r() * 4;
      ctx.fillStyle = 'rgba(' + Math.round(190 + r() * 65) + ',' + Math.round(215 + r() * 40) + ',255,' + (0.18 + r() * 0.55).toFixed(2) + ')';
      ctx.beginPath(); ctx.ellipse(x, y, len, 0.8 + r() * 1.6, 0, 0, 7); ctx.fill();
    }
    for (let i = 0; i < 20; i++) {
      const x = r() * w, y = r() * h, rad = 4 + r() * 14;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(225,240,255,0.5)'); g.addColorStop(1, 'rgba(225,240,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill();
    }
  });
}

function makeGrateTexture() {
  return canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#0d1322'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#59667d'; ctx.lineWidth = 10; roundRect(ctx, 6, 6, w - 12, h - 12, 8); ctx.stroke();
    ctx.strokeStyle = 'rgba(180,198,222,0.35)'; ctx.lineWidth = 2; roundRect(ctx, 12, 12, w - 24, h - 24, 5); ctx.stroke();
    for (let i = 0; i < 9; i++) {
      const x = 28 + i * 24;
      ctx.fillStyle = '#050912'; roundRect(ctx, x, 26, 11, h - 52, 5); ctx.fill();
      ctx.fillStyle = 'rgba(124,148,180,0.25)'; roundRect(ctx, x + 1, 27, 3, h - 56, 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(170,200,230,0.24)'; ctx.fillRect(18, 16, 160, 3);
    ctx.fillStyle = 'rgba(8,12,22,0.6)'; ctx.fillRect(20, 100, 220, 12);
  });
}

function makeManholeTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const c = w / 2;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#394254'; ctx.beginPath(); ctx.arc(c, c, 250, 0, 7); ctx.fill();
    ctx.strokeStyle = '#8a96a8'; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(c, c, 240, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#1a2232'; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(c, c, 218, 0, 7); ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.save(); ctx.translate(c, c); ctx.rotate(a);
      ctx.fillStyle = i % 2 ? '#566175' : '#4a5569';
      ctx.beginPath(); ctx.ellipse(0, -140, 25, 62, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(16,22,34,0.75)'; ctx.lineWidth = 4; ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#5e6b80'; ctx.beginPath(); ctx.arc(c, c, 80, 0, 7); ctx.fill();
    ctx.strokeStyle = '#1b2435'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(c, c, 80, 0, 7); ctx.stroke();
    ctx.fillStyle = '#222c40'; ctx.font = '900 46px ' + FONT_JP; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('雨', c, c - 8);
    ctx.font = '700 20px ' + FONT_LATIN; ctx.fillStyle = '#9aa8bc'; ctx.fillText('AMAYADORI', c, c + 34);
    const g = ctx.createLinearGradient(0, 90, 0, 220);
    g.addColorStop(0, 'rgba(170,205,235,0.0)'); g.addColorStop(0.5, 'rgba(170,205,235,0.24)'); g.addColorStop(1, 'rgba(170,205,235,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, 236, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(6,10,18,0.8)'; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(c, c, 256, 0, 7); ctx.stroke();
  });
}

function makeStopText() {
  return canvasTexture(1024, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save(); ctx.translate(w / 2, h / 2); ctx.scale(1, 1.15);
    ctx.font = '900 230px ' + FONT_JP; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(232,241,250,0.95)';
    ctx.transform(1, 0, -0.12, 1, 0, 0);
    ctx.fillText('止まれ', 0, 0);
    ctx.restore();
    const r = rng(414);
    for (let i = 0; i < 180; i++) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,' + (0.25 + r() * 0.5).toFixed(2) + ')';
      ctx.fillRect(r() * w, r() * h, 2 + r() * 6, 2 + r() * 4);
    }
    ctx.globalCompositeOperation = 'source-over';
  });
}

function makePText() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.font = '900 210px ' + FONT_LATIN;
    ctx.fillStyle = 'rgba(222,234,247,0.82)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('P', w / 2, h / 2 + 10);
    const r = rng(818);
    for (let i = 0; i < 60; i++) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillRect(r() * w, r() * h, 2 + r() * 5, 2 + r() * 4);
    }
    ctx.globalCompositeOperation = 'source-over';
  });
}

// ── geometry helpers ────────────────────────────────────────
function arcPoints(cx, cz, r, a0, a1, steps = 14) {
  const arr = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (a1 - a0) * (i / steps);
    arr.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
  }
  return arr;
}

function groundXZShape(ptsXZ) {
  const shape = new THREE.Shape();
  ptsXZ.forEach((p, i) => { if (i === 0) shape.moveTo(p[0], -p[1]); else shape.lineTo(p[0], -p[1]); });
  shape.closePath();
  return shape;
}

function extrudeGround(ptsXZ, depth, mats, yBase) {
  const geo = new THREE.ExtrudeGeometry(groundXZShape(ptsXZ), { depth, bevelEnabled: false, steps: 1 });
  const mesh = new THREE.Mesh(geo, mats);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = yBase;
  mesh.receiveShadow = true;
  return mesh;
}

// ── wet-road planar reflection shader ───────────────────────
function makeWetShader() {
  return {
    name: 'WetRoadReflectorShader',
    uniforms: {
      color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
      uTime: { value: 0 }, uNight: { value: new THREE.Color(0x182d4e) }, uStrength: { value: 1.0 },
    },
    vertexShader: `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform vec3 color;
      uniform vec3 uNight;
      uniform float uTime;
      uniform float uStrength;
      varying vec4 vUv;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0; float a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
        return v;
      }
      void main() {
        vec2 uv = vUv.xy / vUv.w;
        vec2 wp = vWorldPos.xz;
        float t = uTime;
        // Calmer, cleaner water: shallow horizontal breathing + a little vertical smear (less swirl).
        float nA = fbm(wp * 0.62 + vec2(0.0, t * 0.026));
        float nB = fbm(wp * 2.0 + vec2(t * 0.038, 1.3));
        float nC = noise(wp * 8.0 + vec2(0.0, -t * 0.8));
        vec2 dist = vec2((nA - 0.5) * 0.0072 + (nC - 0.5) * 0.0020,
                         (nB - 0.5) * 0.0150 + (nA - 0.5) * 0.0075);
        vec3 refl = vec3(0.0); float wsum = 0.0;
        for (int i = 0; i < 6; i++) {
          float fi = float(i);
          float w = 1.0 - fi / 7.0;
          vec2 off = vec2(dist.x * (0.28 + fi * 0.07), dist.y * (0.65 + fi * 0.34) - fi * 0.0028);
          refl += texture2D(tDiffuse, uv + off).rgb * w;
          wsum += w;
        }
        refl /= wsum;
        float wet = smoothstep(0.32, 0.80, fbm(wp * 0.42 + 4.7));
        float edgeWet = smoothstep(6.9, 7.5, abs(wp.x)) * 0.2 + smoothstep(6.9, 7.5, abs(wp.y)) * 0.2;
        wet = clamp(mix(0.34, 1.0, wet) + edgeWet, 0.0, 1.0);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.2);
        float lumaRefl = dot(refl, vec3(0.30, 0.52, 0.18));
        float alpha = mix(0.18, 0.50, wet) * mix(0.64, 1.0, fres) + 0.035;
        // keep puddles/troughs deep navy: mirror fades where reflection is dark
        alpha *= mix(0.78, 1.04, smoothstep(0.015, 0.22, lumaRefl));
        // vertical wet-page streak structure, so reflections feel painted rather than smeared
        float streak = noise(vec2(wp.x * 4.6, wp.y * 0.55 + t * 0.035));
        alpha *= mix(0.82, 1.08, streak);
        alpha *= uStrength;
        // Selective tint: warm shop light becomes amber-peach; neon / signal stay cool.
        float warmth = smoothstep(0.015, 0.30, refl.r - refl.b);
        vec3 tint = mix(vec3(0.84, 0.93, 1.05), vec3(1.15, 0.96, 0.82), warmth);
        vec3 tinted = refl * tint * color;
        tinted += uNight * 0.040;
        float glint = smoothstep(0.79, 0.97, noise(wp * 26.0 + vec2(t * 0.2, -t * 0.1))) * wet;
        tinted += vec3(0.45, 0.62, 0.85) * glint * 0.07;
        gl_FragColor = vec4(tinted, clamp(alpha, 0.0, 0.86));
      }
    `,
  };
}

// ── main world builder ──────────────────────────────────────
export function buildWorld(ctx) {
  const group = new THREE.Group();
  group.name = 'world';

  // 1. Implied studio-floor contact shadow under the plinth
  {
    const tex = canvasTexture(256, 256, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, w * 0.12, w / 2, h / 2, w * 0.5);
      g.addColorStop(0, 'rgba(0,0,0,0.72)'); g.addColorStop(0.55, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }, { generateMipmaps: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(24, 22), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(0.3, -0.96, 0.4); m.renderOrder = 0; group.add(m);
  }

  // 2. Tiered square plinth: lacquer navy + brass pinlines + foot
  {
    const bodyMat = toon(0x16223e, { emissive: 0x0a1022, emissiveIntensity: 0.55 });
    const bodyDark = toon(0x0d1428, { emissive: 0x070b16, emissiveIntensity: 0.5 });
    const capMat = toon(0x232f4a, { emissive: 0x0c1324, emissiveIntensity: 0.55 });
    const brass = toon(0xd7ad6a, { emissive: 0x4a3212, emissiveIntensity: 0.65 });
    const brassDark = toon(0x9b7844, { emissive: 0x2a1d0b, emissiveIntensity: 0.5 });

    addRBox(group, 15.26, 0.15, 15.26, 0.09, bodyDark, 0, -0.805, 0, { seg: 3, castShadow: false });
    addRBox(group, 14.94, 0.46, 14.94, 0.07, bodyMat, 0, -0.48, 0, { seg: 3, castShadow: false });
    addRBox(group, 15.04, 0.25, 15.04, 0.085, capMat, 0, -0.125, 0, { seg: 3, castShadow: false });
    addRBox(group, 15.0, 0.032, 15.0, 0.018, brass, 0, -0.272, 0, { seg: 2, castShadow: false });
    addRBox(group, 14.96, 0.022, 14.96, 0.012, brassDark, 0, -0.70, 0, { seg: 2, castShadow: false });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      addRBox(group, 0.17, 0.03, 0.17, 0.04, brass, sx * 7.35, 0.002, sz * 7.35, { seg: 2, castShadow: false });
    }

    addRBox(group, 3.56, 0.44, 0.045, 0.045, brassDark, 0.0, -0.475, 7.468, { seg: 2, castShadow: false });
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(3.42, 0.36), new THREE.MeshBasicMaterial({ map: makePlaqueTexture(), toneMapped: false }));
    plaque.position.set(0.0, -0.475, 7.496); group.add(plaque);

    addRBox(group, 0.035, 0.28, 1.5, 0.03, brassDark, 7.48, -0.47, 5.5, { seg: 2, castShadow: false });
    const sideTex = canvasTexture(768, 144, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#e7c27c'); g.addColorStop(0.55, '#c39758'); g.addColorStop(1, '#a2783f');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(65,42,18,0.65)'; c.lineWidth = 5; roundRect(c, 12, 12, w - 24, h - 24, 12); c.stroke();
      c.fillStyle = '#31200e'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '900 46px ' + FONT_JP; c.fillText('雨 宿 り 町 三 丁 目', w / 2, 58);
      c.font = '700 23px ' + FONT_LATIN; c.fillStyle = 'rgba(49,32,14,0.75)';
      c.fillText('A M A Y A D O R I   T O W N   ·   N O . 0 3', w / 2, 104);
    });
    const sidePlaque = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.26), new THREE.MeshBasicMaterial({ map: sideTex, toneMapped: false }));
    sidePlaque.rotation.y = Math.PI / 2; sidePlaque.position.set(7.505, -0.47, 5.5); group.add(sidePlaque);
  }

  // 3. Asphalt road surface
  {
    const asphaltTex = makeAsphaltTexture();
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(14.99, 14.99), new THREE.MeshBasicMaterial({ map: asphaltTex, color: 0xa8b0c8, toneMapped: false }));
    plane.rotation.x = -Math.PI / 2; plane.position.y = 0.004; plane.renderOrder = 0; group.add(plane);
  }

  // 4. Sidewalk L-slab with rounded outer corner (top y=0.14)
  const paverTex = makePaverTexture();
  const paverMat = new THREE.MeshToonMaterial({ map: paverTex, color: 0xffffff, gradientMap: toon(0xffffff).gradientMap });
  const curbSideMat = toon(0x8e8d96, { emissive: 0x14131a, emissiveIntensity: 0.35 });
  const curbMat = toon(0xc8c2b5, { emissive: 0x1c1b1e, emissiveIntensity: 0.35 });
  {
    const pts = [[-7.5, 0.78], [1.95, 0.78], [1.95, -7.5], [3.88, -7.5], [3.88, 2.73]];
    pts.push(...arcPoints(3.28, 2.73, 0.60, 0, Math.PI / 2, 16).slice(1));
    pts.push([-7.5, 3.33]);
    const slab = extrudeGround(pts, 0.132, [paverMat, curbSideMat], 0.008);
    slab.name = 'sidewalk_slab'; group.add(slab);

    addRBox(group, 10.78, 0.168, 0.16, 0.035, curbMat, -2.11, 0.086, 3.25, { seg: 2, castShadow: false });
    addRBox(group, 0.16, 0.168, 10.23, 0.035, curbMat, 3.80, 0.086, -2.385, { seg: 2, castShadow: false });
    const arcPts = [...arcPoints(3.28, 2.73, 0.60, 0, Math.PI / 2, 16), ...arcPoints(3.28, 2.73, 0.50, Math.PI / 2, 0, 16)];
    const arcCurb = extrudeGround(arcPts, 0.168, [curbMat, curbMat], 0.004);
    arcCurb.name = 'corner_curb'; group.add(arcCurb);

    const revealMat = new THREE.MeshBasicMaterial({ color: 0x050914, transparent: true, opacity: 0.55, depthWrite: false });
    const revealF = new THREE.Mesh(new THREE.PlaneGeometry(10.78, 0.07), revealMat);
    revealF.rotation.x = -Math.PI / 2; revealF.position.set(-2.11, 0.028, 3.365); group.add(revealF);
    const revealR = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 10.23), revealMat);
    revealR.rotation.x = -Math.PI / 2; revealR.position.set(3.915, 0.028, -2.385); group.add(revealR);
  }

  // 5. Alley flagstone lane (top y=0.14) + rear service yard
  {
    const alleyTex = makeAlleyTexture();
    const mat = new THREE.MeshToonMaterial({ map: alleyTex, color: 0xb2b8ca, gradientMap: toon(0xffffff).gradientMap });
    const sideMat = toon(0x5c6378, { emissive: 0x0b0e18, emissiveIntensity: 0.3 });
    const slab = extrudeGround([[-7.5, -7.5], [-4.55, -7.5], [-4.55, 0.78], [-7.5, 0.78]], 0.132, [mat, sideMat], 0.008);
    slab.name = 'alley_lane'; group.add(slab);
    addBox(group, 2.95, 0.02, 0.10, toon(0x8e8c94, { emissive: 0x16171f, emissiveIntensity: 0.3 }), -6.025, 0.142, 0.76, { castShadow: false });

    const concTex = makeConcreteTexture();
    const yardMat = new THREE.MeshToonMaterial({ map: concTex, color: 0x929bad, gradientMap: toon(0xffffff).gradientMap });
    const yard = extrudeGround([[-4.55, -7.5], [1.95, -7.5], [1.95, -4.95], [-4.55, -4.95]], 0.092, [yardMat, curbSideMat], 0.008);
    yard.name = 'service_yard'; group.add(yard);
    addRBox(group, 6.5, 0.12, 0.12, 0.025, curbMat, -1.3, 0.10, -7.44, { seg: 2, castShadow: false });
  }

  // 6. Gutters, steel grates & manhole cover
  {
    const gtex = makeConcreteTexture();
    const gm = new THREE.MeshBasicMaterial({ map: gtex, color: 0xa9b0be, toneMapped: false });
    const gf = new THREE.Mesh(new THREE.PlaneGeometry(10.7, 0.29), gm);
    gf.rotation.x = -Math.PI / 2; gf.position.set(-2.15, 0.034, 3.485); gf.renderOrder = 1; group.add(gf);
    const gr = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 10.08), gm);
    gr.rotation.x = -Math.PI / 2; gr.position.set(4.045, 0.034, -2.38); gr.renderOrder = 1; group.add(gr);

    const grateMat = new THREE.MeshBasicMaterial({ map: makeGrateTexture(), transparent: true, toneMapped: false, depthWrite: false });
    for (const x of [-6.7, -4.8, -2.9, -1.0, 0.9, 2.35]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.26), grateMat);
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.058, 3.48); m.renderOrder = 13; group.add(m);
    }
    for (const z of [-6.5, -4.6, -2.7, -0.8, 0.48]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.58), grateMat);
      m.rotation.x = -Math.PI / 2; m.position.set(4.04, 0.058, z); m.renderOrder = 13; group.add(m);
    }
    const alleyGrateMat = new THREE.MeshBasicMaterial({ map: makeGrateTexture(), transparent: true, toneMapped: false, depthWrite: false, opacity: 0.9 });
    for (const z of [-4.2, -3.2, -2.2, -1.2, -0.2, 0.55]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.66), alleyGrateMat);
      m.rotation.x = -Math.PI / 2; m.position.set(-4.70, 0.148, z); m.renderOrder = 13; group.add(m);
    }

    const manhole = new THREE.Mesh(new THREE.CircleGeometry(0.41, 40), new THREE.MeshBasicMaterial({ map: makeManholeTexture(), transparent: true, toneMapped: false, depthWrite: false }));
    manhole.rotation.x = -Math.PI / 2; manhole.position.set(1.55, 0.056, 4.35); manhole.renderOrder = 12; group.add(manhole);

    const valveTex = canvasTexture(128, 128, (c, w, h) => {
      c.clearRect(0, 0, w, h); c.fillStyle = '#3c4659'; c.beginPath(); c.arc(w / 2, h / 2, 58, 0, 7); c.fill();
      c.strokeStyle = '#79879d'; c.lineWidth = 5; c.beginPath(); c.arc(w / 2, h / 2, 52, 0, 7); c.stroke();
      c.fillStyle = '#1a2232'; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; c.beginPath(); c.arc(w / 2 + Math.cos(a) * 22, h / 2 + Math.sin(a) * 22, 5, 0, 7); c.fill(); }
    });
    const valve = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), new THREE.MeshBasicMaterial({ map: valveTex, transparent: true, toneMapped: false, depthWrite: false }));
    valve.rotation.x = -Math.PI / 2; valve.position.set(5.9, 0.056, 6.35); valve.renderOrder = 12; group.add(valve);
  }

  // 7. Painted road markings
  const paintTex = makePaintTexture(5);
  const paintMat = new THREE.MeshBasicMaterial({ map: paintTex, color: 0xd8e2ee, transparent: true, opacity: 0.82, toneMapped: false, depthWrite: false });
  const paintMatDim = new THREE.MeshBasicMaterial({ map: paintTex, color: 0xc8d3e3, transparent: true, opacity: 0.62, toneMapped: false, depthWrite: false });
  const paintZebra = new THREE.MeshBasicMaterial({ map: paintTex, color: 0xeaf1fa, transparent: true, opacity: 0.93, toneMapped: false, depthWrite: false });
  const addPaint = (w, d, x, z, y = 0.032, mat = paintMat, order = 2) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = order;
    group.add(m); return m;
  };
  {
    addPaint(14.6, 0.07, 0, 7.30, 0.030, paintMatDim);
    addPaint(0.07, 10.5, 7.28, -2.15, 0.030, paintMatDim);
    for (let x = 0.25; x < 3.6; x += 0.9) addPaint(0.52, 0.09, x, 6.22, 0.030, paintMatDim);
    for (let z = -7.0; z < -0.25; z += 1.05) addPaint(0.09, 0.58, 5.68, z, 0.030, paintMatDim);

    const bays = [[-7.15, -3.95], [-3.85, -0.65]];
    for (const [x0, x1] of bays) {
      const z0 = 3.68, z1 = 5.48;
      addPaint(x1 - x0, 0.075, (x0 + x1) / 2, z0, 0.031, paintMat);
      addPaint(x1 - x0, 0.075, (x0 + x1) / 2, z1, 0.031, paintMat);
      addPaint(0.075, z1 - z0, x0, (z0 + z1) / 2, 0.031, paintMat);
      addPaint(0.075, z1 - z0, x1, (z0 + z1) / 2, 0.031, paintMat);
    }
    const pMat = new THREE.MeshBasicMaterial({ map: makePText(), transparent: true, toneMapped: false, depthWrite: false, opacity: 0.75 });
    for (const [cx, num] of [[-5.55, '1'], [-2.25, '2']]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), pMat);
      p.rotation.x = -Math.PI / 2; p.position.set(cx, 0.032, 4.78); p.renderOrder = 2; group.add(p);
      const t = canvasTexture(128, 128, (c, w, h) => {
        c.clearRect(0, 0, w, h); c.fillStyle = 'rgba(224,235,247,0.82)'; c.font = '900 100px ' + FONT_LATIN; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(num, w / 2, h / 2 + 4);
      });
      const n = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false }));
      n.rotation.x = -Math.PI / 2; n.position.set(cx + 0.48, 0.032, 4.33); n.renderOrder = 2; group.add(n);
    }

    for (let i = 0; i < 6; i++) addPaint(2.15, 0.35, 5.73, 3.92 + i * 0.57, 0.052, paintZebra, 11);
    for (let i = 0; i < 5; i++) addPaint(0.34, 1.95, 4.43 + i * 0.56, 1.845, 0.052, paintZebra, 11);
    addPaint(2.95, 0.23, 5.72, 0.56, 0.052, paintZebra, 11);

    const stopM = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 1.12), new THREE.MeshBasicMaterial({ map: makeStopText(), transparent: true, toneMapped: false, depthWrite: false, opacity: 0.9 }));
    stopM.rotation.x = -Math.PI / 2; stopM.position.set(5.72, 0.0525, -0.18); stopM.renderOrder = 11.5; group.add(stopM);

    const arrowTex = canvasTexture(256, 128, (c, w, h) => {
      c.clearRect(0, 0, w, h); c.fillStyle = 'rgba(222,234,247,0.85)';
      c.beginPath(); c.moveTo(20, 54); c.lineTo(150, 54); c.lineTo(150, 28); c.lineTo(240, 64); c.lineTo(150, 100); c.lineTo(150, 74); c.lineTo(20, 74); c.closePath(); c.fill();
    });
    const arrow = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.58), new THREE.MeshBasicMaterial({ map: arrowTex, transparent: true, toneMapped: false, depthWrite: false, opacity: 0.72 }));
    arrow.rotation.x = -Math.PI / 2; arrow.position.set(1.95, 0.032, 6.45); arrow.renderOrder = 2; group.add(arrow);

    const shimTex = makeShimmerTexture(11);
    const shimMat = new THREE.MeshBasicMaterial({ map: shimTex, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const shim1 = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 3.55), shimMat);
    shim1.rotation.x = -Math.PI / 2; shim1.position.set(5.73, 0.055, 5.36); shim1.renderOrder = 11.6; group.add(shim1);
    const shim2 = new THREE.Mesh(new THREE.PlaneGeometry(2.95, 2.2), shimMat);
    shim2.rotation.x = -Math.PI / 2; shim2.position.set(5.67, 0.055, 1.84); shim2.renderOrder = 11.6; group.add(shim2);
    group.userData.shimTex = shimTex;
  }

  // 8. Planar wet-road reflection: real mirror pass, stylised & smeared
  const mirrorGeoPts = [
    [-7.5, 3.33], [3.28, 3.33],
    ...arcPoints(3.28, 2.73, 0.60, Math.PI / 2, 0, 16).slice(1),
    [3.88, -7.5], [7.5, -7.5], [7.5, 7.5], [-7.5, 7.5],
  ];
  const mirror = new Reflector(new THREE.ShapeGeometry(groundXZShape(mirrorGeoPts)), {
    clipBias: 0.003, textureWidth: 1024, textureHeight: 1024,
    color: 0xf4f1ec, multisample: 2, shader: makeWetShader(),
  });
  mirror.rotation.x = -Math.PI / 2; mirror.position.set(0, 0.046, 0);
  mirror.material.transparent = true; mirror.material.depthWrite = false;
  mirror.renderOrder = 10; mirror.name = 'wet_road_mirror';
  group.add(mirror);

  // Soft warm spill from the shop windows onto the pavement
  {
    const spillTex = canvasTexture(256, 256, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h * 0.35, 4, w / 2, h * 0.35, w * 0.55);
      g.addColorStop(0, 'rgba(255,214,150,0.6)'); g.addColorStop(0.5, 'rgba(255,184,110,0.26)'); g.addColorStop(1, 'rgba(255,180,100,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }, { generateMipmaps: false });
    const spillMat = new THREE.MeshBasicMaterial({ map: spillTex, transparent: true, opacity: 0.20, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 4.4), spillMat);
    spill.rotation.x = -Math.PI / 2; spill.position.set(-1.2, 0.158, 2.55); spill.renderOrder = 6; group.add(spill);
    const spill2 = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.6), spillMat);
    spill2.rotation.x = -Math.PI / 2; spill2.rotation.z = Math.PI / 2; spill2.position.set(2.45, 0.158, 1.65); spill2.renderOrder = 6; group.add(spill2);
  }

  // 9. Update
  function update(time, dt) {
    if (mirror.material && mirror.material.uniforms && mirror.material.uniforms.uTime) {
      mirror.material.uniforms.uTime.value = time;
    }
    const shimTex = group.userData.shimTex;
    if (shimTex) {
      shimTex.offset.y = (time * 0.013) % 1;
      shimTex.offset.x = Math.sin(time * 0.07) * 0.03;
    }
  }

  return { group, update, mirror };
}
