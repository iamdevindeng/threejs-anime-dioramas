import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ─────────────────────────────────────────────────────────────
//  あまやどりマート — shared art direction + helpers
//  Rainy-night Japanese convenience-store corner, cel-shaded diorama.
// ─────────────────────────────────────────────────────────────

export const PALETTE = {
  ink: 0x10142a,
  inkSoft: 0x1b2340,
  inkBlue: 0x24304f,
  night: 0x0b1226,
  navy: 0x16213f,
  asphalt: 0x1a2439,
  asphaltWet: 0x0e172b,
  sidewalk: 0x8e93a0,
  sidewalkWarm: 0xb3aa9c,
  curb: 0xc9c2b2,
  cream: 0xfff0cf,
  paper: 0xfff8e9,
  milk: 0xfff4dd,
  warmWhite: 0xfff5d6,
  warm: 0xffcb82,
  amber: 0xffad55,
  orange: 0xff8b4a,
  coral: 0xff7868,
  pink: 0xff9ab8,
  rose: 0xf06b89,
  red: 0xe8544c,
  vermilion: 0xf06243,
  teal: 0x2e9b9a,
  deepTeal: 0x155a65,
  mint: 0x8fe0cf,
  seafoam: 0x9fd9c4,
  green: 0x54b98a,
  leaf: 0x3c8d6b,
  blue: 0x6da8ff,
  sky: 0x9dc9ff,
  indigo: 0x3a4a86,
  lilac: 0xb7a6ff,
  violet: 0x7363dd,
  yellow: 0xffd36a,
  gold: 0xe7bd72,
  wood: 0x9a6a49,
  woodDark: 0x5d4035,
  steel: 0x9ba9bb,
  steelDark: 0x556078,
  white: 0xffffff,
};

// Bundled rounded Japanese display family (Zen Maru Gothic, OFL). Use weights 700/900
// in canvas font strings, e.g. `ctx.font = '700 64px ' + FONT_JP`.
export const FONT_JP = '"Zen Maru Gothic", "Hiragino Maru Gothic ProN", "Hiragino Sans", "Yu Gothic", sans-serif';
export const FONT_JP_BOLD = '"Zen Maru Gothic", "Hiragino Sans", "Yu Gothic", sans-serif';
export const FONT_LATIN = '"Avenir Next", "Futura", "Trebuchet MS", "Helvetica Neue", sans-serif';

// Soft four-step cel ramp. Nearest filtering keeps the shadow terminator crisp.
function makeToonRamp() {
  const data = new Uint8Array([88, 88, 88, 255, 148, 148, 148, 255, 212, 212, 212, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
export const TOON_RAMP = makeToonRamp();

/** Cel-shaded material. Works with real scene lights. */
export function toon(color, opts = {}) {
  const mat = new THREE.MeshToonMaterial({
    color,
    gradientMap: TOON_RAMP,
    ...opts,
  });
  return mat;
}

/** Flat, unlit anime-colour material (great for bright interior goods & graphics). */
export function basic(color, opts = {}) {
  return new THREE.MeshBasicMaterial({ color, ...opts });
}

/** Emissive material that can push past 1.0 for the bloom pass. */
export function glow(color, intensity = 1.6, opts = {}) {
  const c = new THREE.Color(color).multiplyScalar(intensity);
  return new THREE.MeshBasicMaterial({ color: c, toneMapped: false, ...opts });
}

/** Canvas helper for crisp painted signage, packaging, posters & decals. */
export function canvasTexture(w, h, draw, opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  Object.assign(tex, opts);
  tex.needsUpdate = true;
  return tex;
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Radial glow sprite texture (white-to-transparent); tint through sprite material.color. */
export function glowTexture(size = 128, inner = 0.12, outer = 0.5) {
  return canvasTexture(size, size, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, w * inner, w / 2, h / 2, w * outer);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.14)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, { minFilter: THREE.LinearFilter, generateMipmaps: false });
}

export const GLOW_TEX = glowTexture();

export function addGlowSprite(parent, color = 0xffd9a0, size = 2.4, x = 0, y = 0, z = 0, opacity = 0.7) {
  const mat = new THREE.SpriteMaterial({
    map: GLOW_TEX,
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.set(size, size, 1);
  s.position.set(x, y, z);
  s.renderOrder = 12;
  parent.add(s);
  return s;
}

/** Soft contact-shadow blob texture & quad (fake AO grounding, cheap and stable). */
export function shadowTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.05, w / 2, h / 2, w * 0.5);
    g.addColorStop(0, 'rgba(6,10,22,0.68)');
    g.addColorStop(0.5, 'rgba(6,10,22,0.38)');
    g.addColorStop(1, 'rgba(6,10,22,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, { generateMipmaps: false });
}
export const SHADOW_TEX = shadowTexture();

export function addContactShadow(parent, x, z, w, d, y = 0.155, opacity = 0.6) {
  const mat = new THREE.MeshBasicMaterial({ map: SHADOW_TEX, transparent: true, opacity, depthWrite: false, toneMapped: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.renderOrder = 2;
  parent.add(m);
  return m;
}

/** Rounded box mesh with sensible defaults. Size is full extents. */
export function addRBox(parent, w, h, d, r, mat, x = 0, y = 0, z = 0, opts = {}) {
  const seg = opts.seg ?? 2;
  const geo = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (opts.rotY !== undefined) mesh.rotation.y = opts.rotY;
  if (opts.rotX !== undefined) mesh.rotation.x = opts.rotX;
  if (opts.rotZ !== undefined) mesh.rotation.z = opts.rotZ;
  mesh.castShadow = opts.castShadow ?? true;
  mesh.receiveShadow = opts.receiveShadow ?? false;
  if (opts.name) mesh.name = opts.name;
  if (opts.renderOrder !== undefined) mesh.renderOrder = opts.renderOrder;
  parent.add(mesh);
  return mesh;
}

export function addBox(parent, w, h, d, mat, x = 0, y = 0, z = 0, opts = {}) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (opts.rotY !== undefined) mesh.rotation.y = opts.rotY;
  if (opts.rotX !== undefined) mesh.rotation.x = opts.rotX;
  if (opts.rotZ !== undefined) mesh.rotation.z = opts.rotZ;
  mesh.castShadow = opts.castShadow ?? true;
  mesh.receiveShadow = opts.receiveShadow ?? false;
  if (opts.name) mesh.name = opts.name;
  parent.add(mesh);
  return mesh;
}

export function addCylinder(parent, rTop, rBot, h, mat, x = 0, y = 0, z = 0, opts = {}) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, opts.radialSegments ?? 12, 1, opts.openEnded ?? false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (opts.rotX !== undefined) mesh.rotation.x = opts.rotX;
  if (opts.rotY !== undefined) mesh.rotation.y = opts.rotY;
  if (opts.rotZ !== undefined) mesh.rotation.z = opts.rotZ;
  mesh.castShadow = opts.castShadow ?? true;
  mesh.receiveShadow = opts.receiveShadow ?? false;
  parent.add(mesh);
  return mesh;
}

/**
 * Inverted-hull ink outline for hero props (rounded forms/cylinders look best).
 * Adds a back-face child sharing the geometry; thickness is in the mesh's local units.
 * NOTE: For hard-edged boxes prefer the global depth-edge pass (avoid normal-split seams).
 */
export function addOutline(mesh, thickness = 0.025, color = PALETTE.ink) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uThickness: { value: thickness } },
    vertexShader: `
      uniform float uThickness;
      void main() {
        vec3 p = position + normalize(normal) * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() { gl_FragColor = vec4(uColor, 1.0); }
    `,
    side: THREE.BackSide,
  });
  const outline = new THREE.Mesh(mesh.geometry, mat);
  outline.name = (mesh.name || 'prop') + '_ink';
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.renderOrder = (mesh.renderOrder || 0) - 1;
  mesh.add(outline);
  return outline;
}

/** Create a typed mesh from a Shape/points helper. */
export function meshFromShape(shape, mat, depth = 0.02, x = 0, y = 0, z = 0) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 8 });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

/** Deterministic PRNG so layout is art-directable and stable across reloads. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard scene layout constants (must match SCENE_SPEC.md). */
export const LAYOUT = {
  baseHalf: 7.5,
  baseTop: 0.0,
  sidewalkTop: 0.14,
  roadZ0: 3.32,      // front road from z=3.32 to 7.5
  roadX0: 3.88,      // side road from x=3.88 to 7.5
  store: { x0: -4.55, x1: 1.95, z0: -4.95, z1: 0.78, floorY: 0.25, wallTop: 3.02 },
  interior: { x0: -4.24, x1: 1.62, z0: -4.68, z1: 0.60, floorY: 0.25, ceilingY: 3.02 },
  entrance: { x0: 0.12, x1: 1.42, z: 0.74 },
  window: { x0: -4.24, x1: -0.06, y0: 0.50, y1: 2.56, z: 0.74 },
  sideWindow: { x: 1.86, z0: -3.95, z1: -1.98, y0: 0.50, y1: 2.56 },
};
