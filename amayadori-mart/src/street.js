// ═══════════════════════════════════════════════════════════════════════════
//  あまやどりマート — Street & exterior props          (owner: street-artist)
//  Everything here lives in world coordinates per SCENE_SPEC.md §4:
//    sidewalk top y = 0.14 · road y = 0.02 · store x[-4.55,1.95] z[-4.95,0.78]
//  Right side (vending, bins, lamp, signal) and left alley mouth (notice
//  board, noren, crates, cat) + front sidewalk (bike, umbrella stand, post
//  box, A-frame sign, guardrails) + utility poles & catenary wires.
//  Export: buildStreet(ctx) -> { group, update(time, dt) }
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  PALETTE as P, toon, basic, glow, canvasTexture, glowTexture, SHADOW_TEX,
  addGlowSprite, addBox, addRBox, addCylinder,
  FONT_JP, FONT_JP_BOLD, FONT_LATIN, mulberry32, roundRect,
} from './lib.js';

const PI = Math.PI;
const TAU = Math.PI * 2;
const SW = 0.14;                           // sidewalk top
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ─────────────────────────────────────────────────────────────
//  Small geometry / mesh helpers
// ─────────────────────────────────────────────────────────────
function mesh(parent, geo, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  if (o.name) m.name = o.name;
  if (o.order !== undefined) m.renderOrder = o.order;
  m.castShadow = false;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function rbox(parent, w, h, d, r, mat, x, y, z, o = {}) {
  return addRBox(parent, w, h, d, r, mat, x, y, z, Object.assign({ castShadow: false, receiveShadow: false }, o));
}

function cyl(parent, rt, rb, h, mat, x, y, z, o = {}) {
  return addCylinder(parent, rt, rb, h, mat, x, y, z, Object.assign({ castShadow: false, receiveShadow: false }, o));
}

/** Transform a geometry in place (for merging). */
function xf(geo, t = {}) {
  const m = new THREE.Matrix4().compose(
    V(t.x || 0, t.y || 0, t.z || 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(t.rx || 0, t.ry || 0, t.rz || 0, 'XYZ')),
    V(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1)
  );
  geo.applyMatrix4(m);
  return geo;
}

/** Straight cylinder geometry between two world points (base a -> tip b). */
function between(a, b, r, radial = 6, r2 = null) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-6) return null;
  const g = new THREE.CylinderGeometry(r2 ?? r, r, len, radial, 1, false);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone(), q, V(1, 1, 1)));
  return g;
}

/** Rounded-box geometry, transformed, for merging. */
function xrb(w, h, d, r, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2));
  return xf(g, { x, y, z, rx, ry, rz });
}

/** Plain box geometry, transformed, for merging. */
function xbox(w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  return xf(new THREE.BoxGeometry(w, h, d), { x, y, z, rx, ry, rz });
}

/** Cylinder geometry, transformed, for merging (axis = Y before rotation). */
function xcyl(rt, rb, h, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 12) {
  return xf(new THREE.CylinderGeometry(rt, rb, h, seg, 1, false), { x, y, z, rx, ry, rz });
}

/** Sphere / ellipsoid geometry, transformed, for merging. */
function xsph(r, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, seg = 12) {
  return xf(new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7))), { x, y, z, sx, sy, sz });
}

/** Torus geometry, transformed, for merging (default lies in XY plane). */
function xtor(r, tube, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 10, arc = TAU) {
  return xf(new THREE.TorusGeometry(r, tube, seg, 28, arc), { x, y, z, rx, ry, rz });
}

/** Closed rounded-rectangle loop path in a horizontal plane (for basket rims etc.). */
function rectLoop(cx, y, cz, hx, hz, r = 0.04, n = 5) {
  const pts = [];
  const corners = [
    [cx + hx - r, cz + hz - r, 0], [cx - hx + r, cz + hz - r, PI / 2],
    [cx - hx + r, cz - hz + r, PI], [cx + hx - r, cz - hz + r, PI * 1.5],
  ];
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i <= n; i++) {
      const a = corners[k][2] + (i / n) * (PI / 2);
      pts.push(V(corners[k][0] + Math.cos(a) * r, y, corners[k][1] + Math.sin(a) * r));
    }
  }
  return pts;
}

/** Smooth tube through points (Vector3 or [x,y,z]). */
function curveGeo(points, radius, tubular = 24, radial = 6, closed = false) {
  const pts = points.map((p) => (p.isVector3 ? p : V(p[0], p[1], p[2])));
  const curve = new THREE.CatmullRomCurve3(pts, closed, 'catmullrom', 0.5);
  return new THREE.TubeGeometry(curve, tubular, radius, radial, closed);
}

/** Sagging catenary-ish wire between two attachment points. */
function wireGeo(a, b, sag, r, segs = 34, radial = 5) {
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const p = a.clone().lerp(b, t);
    p.y -= sag * 4 * t * (1 - t);
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
  return new THREE.TubeGeometry(curve, segs, r, radial, false);
}

/** Merge a list of geometries into one mesh (1 draw call). */
function merge(parent, geos, mat, o = {}) {
  const list = geos.filter(Boolean).map((g) => (g.index ? g.toNonIndexed() : g));
  if (!list.length) return null;
  const merged = mergeGeometries(list, false);
  list.forEach((g) => { if (g.dispose) g.dispose(); });
  return mesh(parent, merged, mat, o.x || 0, o.y || 0, o.z || 0, o);
}

/** Soft contact-shadow blob (world-space, optionally yawed ellipse). */
function blob(parent, x, z, w, d, o = {}) {
  const mat = new THREE.MeshBasicMaterial({ map: SHADOW_TEX, transparent: true, opacity: o.opacity ?? 0.55, depthWrite: false, toneMapped: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.order = 'YXZ';
  m.rotation.y = o.yaw || 0;
  m.rotation.x = -PI / 2;
  m.position.set(x, o.y ?? 0.158, z);
  m.renderOrder = 2;
  parent.add(m);
  return m;
}

// Soft additive light pool (for lamp / vending glow on wet pavement).
let _POOL_TEX = null;
function poolTex() {
  if (!_POOL_TEX) _POOL_TEX = glowTexture(128, 0.02, 0.5);
  return _POOL_TEX;
}
function poolQuad(parent, x, z, w, d, color, opacity = 0.24, y = 0.161, ry = 0) {
  const mat = new THREE.MeshBasicMaterial({
    map: poolTex(), color: new THREE.Color(color), transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.order = 'YXZ';
  m.rotation.y = ry;
  m.rotation.x = -PI / 2;
  m.position.set(x, y, z);
  m.renderOrder = 3;
  parent.add(m);
  return m;
}

/** Canvas-textured flat panel. o.ry = PI/2 faces +x, -PI/2 faces -x, 0 faces +z. */
function panel(parent, map, w, h, x, y, z, o = {}) {
  const mat = new THREE.MeshBasicMaterial({
    map, transparent: !!o.transparent, alphaTest: o.alphaTest ?? 0,
    side: o.side ?? THREE.FrontSide, toneMapped: o.toneMapped ?? true,
    depthWrite: o.depthWrite ?? true, color: o.color ?? 0xffffff,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
  if (o.order !== undefined) m.renderOrder = o.order;
  m.castShadow = false;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

// ─────────────────────────────────────────────────────────────
//  Canvas helpers (all fonts use the bundled rounded Zen Maru Gothic)
// ─────────────────────────────────────────────────────────────
function setFont(c, size, weight = 700, family = FONT_JP) {
  c.font = weight + ' ' + Math.round(size) + 'px ' + family;
}

function txt(c, s, x, y, size, color, o = {}) {
  c.save();
  setFont(c, size, o.w ?? 700, o.f ?? FONT_JP);
  c.fillStyle = color;
  c.textAlign = o.align ?? 'center';
  c.textBaseline = o.baseline ?? 'middle';
  if (o.ls !== undefined && 'letterSpacing' in c) c.letterSpacing = o.ls + 'px';
  if (o.stroke) {
    c.lineJoin = 'round';
    c.lineWidth = o.sw ?? size * 0.16;
    c.strokeStyle = o.stroke;
    c.strokeText(s, x, y);
  }
  c.fillText(s, x, y);
  c.restore();
}

function fitTxt(c, s, x, y, maxW, size, color, o = {}) {
  let sz = size;
  const w = o.w ?? 700, f = o.f ?? FONT_JP;
  setFont(c, sz, w, f);
  while (c.measureText(s).width > maxW && sz > 8) { sz -= 1; setFont(c, sz, w, f); }
  txt(c, s, x, y, sz, color, Object.assign({}, o, { w, f }));
  return sz;
}

/** Vertical Japanese text; yStart is the centre of the first glyph. */
function vtext(c, s, x, yStart, size, color, o = {}) {
  c.save();
  setFont(c, size, o.w ?? 900, o.f ?? FONT_JP);
  c.fillStyle = color;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (o.stroke) { c.lineJoin = 'round'; c.lineWidth = o.sw ?? size * 0.14; c.strokeStyle = o.stroke; }
  const lh = size * (o.lh ?? 1.02);
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === ' ') continue;
    const yy = yStart + i * lh;
    if (o.stroke) c.strokeText(ch, x, yy);
    c.fillText(ch, x, yy);
  }
  c.restore();
  return s.length * lh;
}

function rrect(c, x, y, w, h, r, fill, stroke, lw = 1) {
  roundRect(c, x, y, w, h, r);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
}

function circle(c, x, y, r, fill, stroke, lw = 1) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
}

function dropPath(c, x, y, s) {
  c.beginPath();
  c.moveTo(x, y - s * 1.7);
  c.bezierCurveTo(x + s * 0.3, y - s * 1.05, x + s, y - s * 0.72, x + s, y);
  c.arc(x, y, s, 0, PI);
  c.bezierCurveTo(x - s, y - s * 0.72, x - s * 0.3, y - s * 1.05, x, y - s * 1.7);
  c.closePath();
}

function drawStar(c, x, y, r, points = 5, inner = null) {
  const ir = inner ?? r * 0.45;
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = -PI / 2 + (i * PI) / points;
    const rr = i % 2 === 0 ? r : ir;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  }
  c.closePath();
}

function drawSparkle(c, x, y, r, color) {
  c.save();
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x, y - r);
  c.quadraticCurveTo(x + r * 0.16, y - r * 0.16, x + r, y);
  c.quadraticCurveTo(x + r * 0.16, y + r * 0.16, x, y + r);
  c.quadraticCurveTo(x - r * 0.16, y + r * 0.16, x - r, y);
  c.quadraticCurveTo(x - r * 0.16, y - r * 0.16, x, y - r);
  c.fill();
  c.restore();
}

/** Little umbrella brand mark (canopy + hooked handle). */
function drawUmbrella(c, cx, cy, r, color) {
  c.save();
  c.fillStyle = color;
  c.strokeStyle = color;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  // canopy with three scallops
  c.beginPath();
  c.moveTo(cx - r, cy);
  c.bezierCurveTo(cx - r, cy - r * 0.72, cx - r * 0.5, cy - r * 1.05, cx, cy - r * 1.05);
  c.bezierCurveTo(cx + r * 0.5, cy - r * 1.05, cx + r, cy - r * 0.72, cx + r, cy);
  c.quadraticCurveTo(cx + r * 0.66, cy - r * 0.22, cx + r * 0.33, cy);
  c.quadraticCurveTo(cx, cy - r * 0.22, cx - r * 0.33, cy);
  c.quadraticCurveTo(cx - r * 0.66, cy - r * 0.22, cx - r, cy);
  c.closePath();
  c.fill();
  // tip + handle
  c.lineWidth = Math.max(2, r * 0.17);
  c.beginPath(); c.moveTo(cx, cy - r * 1.05); c.lineTo(cx, cy - r * 1.32); c.stroke();
  c.beginPath();
  c.moveTo(cx, cy - r * 0.05);
  c.lineTo(cx, cy + r * 0.78);
  c.arc(cx + r * 0.26, cy + r * 0.78, r * 0.26, PI, 0, true);
  c.stroke();
  c.restore();
}

/** Steam curls for the hot machine. */
function drawSteam(c, x, y, color) {
  c.save();
  c.strokeStyle = color;
  c.lineWidth = 9;
  c.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    c.beginPath();
    c.moveTo(x + i * 26, y + 34);
    c.bezierCurveTo(x + i * 26 - 16, y + 12, x + i * 26 + 16, y - 4, x + i * 26, y - 30);
    c.stroke();
  }
  c.restore();
}

// ═══════════════════════════════════════════════════════════════════════════
//  1 · HERO VENDING MACHINES  (front faces +x, against store right wall)
//      x ∈ [2.02, 2.74] · z ∈ [-0.58, 0.34] and [-1.50, -0.62] · y 0.14–2.10
// ═══════════════════════════════════════════════════════════════════════════
const VEND = {
  hot: {
    id: 'hot',
    bodyHex: 0xffcf96, accentHex: 0xf0503a, trimHex: 0xffb15c, darkHex: 0x5a2626,
    bodyCss: '#ffcf96', accentCss: '#f0503a', trimCss: '#ffb15c', darkCss: '#5a2626',
    headerFrom: '#e8412f', headerTo: '#f97d28', headerInk: '#fff3d8', headerSub: '#ffe4b6',
    winTop: '#ffcf86', winBot: '#ff9a3e', railBg: '#fff0d0', railInk: '#4a1c16',
    pillBg: '#d23a26', pillInk: '#fff5e2', pillDot: '#ffe9b8',
    title: 'あったかい', title2: 'お飲みもの', en: 'HOT DRINKS', icon: 'hot',
    glowHex: 0xffb06a, poolHex: 0xffa86a,
    slogan: ['雨の日も、', 'あったかい。'], sloganBg: ['#e85536', '#f28a2e'], sloganInk: '#fff6e4',
    sideTitle: ['あったかい', 'ひとやすみ。'], sideBg: '#ffcf96', sideInk: '#4a1c16', sideBand: '#f0503a', sideSoft: '#ffb15c',
    heroDrink: { type: 'bottle', name: 'ミルクティー', lines: ['ミルク', 'ティー'], liquid: '#e9c48f', label: '#fff4e0', ink: '#8e4a2c', cap: '#ff8a6a', icon: 'drop', iconColor: '#ff8a6a' },
    heroDrink2: { type: 'can', name: 'ほしの珈琲', cols: ['ほしの', '珈琲'], body: '#4b2c22', band: '#f8e5c0', ink: '#3b241c', icon: 'star', iconColor: '#ffd36a' },
    rows: [
      { price: '¥130', drinks: [
        { type: 'can', name: 'ほしの珈琲', cols: ['ほしの', '珈琲'], body: '#4b2c22', band: '#f8e5c0', ink: '#3b241c', icon: 'star', iconColor: '#ffd36a' },
        { type: 'can', name: 'ミルクティー', cols: ['ミルク', 'ティー'], body: '#e9c48f', band: '#fff5e2', ink: '#8e4a2c', icon: 'drop', iconColor: '#ff8a6a' },
        { type: 'can', name: 'ほうじ茶', cols: ['ほうじ茶'], body: '#9c6638', band: '#f8e2b8', ink: '#4a2b16', icon: 'leaf', iconColor: '#7fae5e' },
        { type: 'can', name: 'ココア', cols: ['ココア'], body: '#5f3330', band: '#ff9aa6', ink: '#fff3e4', icon: 'heart', iconColor: '#ffd9dd' },
      ] },
      { price: '¥150', drinks: [
        { type: 'bottle', name: 'あずきミルク', lines: ['あずき', 'ミルク'], liquid: '#a8435f', label: '#fff0f2', ink: '#6e2640', cap: '#ffd9a6', icon: 'heart', iconColor: '#b84a68' },
        { type: 'bottle', name: 'コーンスープ', lines: ['コーン', 'スープ'], liquid: '#ffe07a', label: '#fffbe8', ink: '#a35f12', cap: '#e88a2a', icon: 'star', iconColor: '#d98a20' },
        { type: 'bottle', name: 'ゆず茶', lines: ['ゆず茶'], liquid: '#f2d13e', label: '#fffbe2', ink: '#6b5a12', cap: '#5f9a4a', icon: 'leaf', iconColor: '#6b8a2a' },
        { type: 'bottle', name: 'はちみつレモン', lines: ['はちみつ', 'レモン'], liquid: '#ffe98a', label: '#fffdf0', ink: '#8a5f10', cap: '#e88a2a', icon: 'drop', iconColor: '#d9a52a' },
      ] },
      { price: '¥130', drinks: [
        { type: 'can', name: 'カフェオレ', cols: ['カフェ', 'オレ'], body: '#c99b6d', band: '#fff3df', ink: '#5b3a22', icon: 'drop', iconColor: '#8a5a34' },
        { type: 'can', name: '抹茶ラテ', cols: ['抹茶', 'ラテ'], body: '#8cb45e', band: '#f6ffe6', ink: '#3f5a24', icon: 'leaf', iconColor: '#4f7a30' },
        { type: 'can', name: 'いちごミルク', cols: ['いちご', 'ミルク'], body: '#ffa3b6', band: '#fff2f5', ink: '#b03b57', icon: 'heart', iconColor: '#ff6f8c' },
        { type: 'can', name: '白湯', cols: ['白湯'], body: '#d7edf1', band: '#ffffff', ink: '#2e7c8a', icon: 'drop', iconColor: '#7cc6d6' },
      ] },
    ],
  },
  cold: {
    id: 'cold',
    bodyHex: 0x0e4b59, accentHex: 0x7ee2cf, trimHex: 0x24908f, darkHex: 0x082733,
    bodyCss: '#0e4b59', accentCss: '#7ee2cf', trimCss: '#24908f', darkCss: '#082733',
    headerFrom: '#082c3e', headerTo: '#0b5f6d', headerInk: '#f0fff9', headerSub: '#8fe6d4',
    winTop: '#74e0d5', winBot: '#1796a0', railBg: '#eafff9', railInk: '#06323c',
    pillBg: '#063c49', pillInk: '#ecfffa', pillDot: '#63e0cf',
    title: 'つめた〜い', title2: 'お飲みもの', en: 'COLD DRINKS', icon: 'cold',
    glowHex: 0x8ff0e0, poolHex: 0x86ecdc,
    slogan: ['雨の日も、', 'つめた〜い。'], sloganBg: ['#083748', '#0b6672'], sloganInk: '#f1fffa',
    sideTitle: ['つめた〜い', 'ひとやすみ。'], sideBg: '#0e4b59', sideInk: '#f2fffb', sideBand: '#7ee2cf', sideSoft: '#24908f',
    heroDrink: { type: 'bottle', name: '雨宿りサイダー', lines: ['雨宿り', 'サイダー'], liquid: '#7fe8d6', label: '#0f5f6c', ink: '#f2fffb', cap: '#ffe8a0', icon: 'drop', iconColor: '#8fe6d4' },
    heroDrink2: { type: 'can', name: 'ラムネ', cols: ['ラムネ'], body: '#8fcfff', band: '#ffffff', ink: '#1f5f9a', icon: 'drop', iconColor: '#4a9ae6' },
    rows: [
      { price: '¥130', drinks: [
        { type: 'can', name: '雨宿りサイダー', cols: ['雨宿り', 'サイダー'], body: '#7fe8d6', band: '#0f5f6c', ink: '#f2fffb', icon: 'drop', iconColor: '#ffe8a0', accent2: '#8fe6d4' },
        { type: 'can', name: 'ラムネ', cols: ['ラムネ'], body: '#8fcfff', band: '#ffffff', ink: '#1f5f9a', icon: 'drop', iconColor: '#4a9ae6' },
        { type: 'can', name: 'オレンジ', cols: ['オレンジ'], body: '#ffab47', band: '#fff7e4', ink: '#b65a14', icon: 'star', iconColor: '#ff8b2e' },
        { type: 'can', name: '珈琲', cols: ['珈琲'], body: '#4b2c22', band: '#f8e5c0', ink: '#3b241c', icon: 'star', iconColor: '#ffd36a' },
      ] },
      { price: '¥150', drinks: [
        { type: 'bottle', name: 'ほうじ茶', lines: ['ほうじ茶'], liquid: '#c07a35', label: '#fff0d0', ink: '#4a2a0c', cap: '#ffd36a', icon: 'leaf', iconColor: '#7a5a2a' },
        { type: 'bottle', name: 'ミルクティー', lines: ['ミルク', 'ティー'], liquid: '#f0c07a', label: '#fff6e6', ink: '#7a3818', cap: '#ff8a6a', icon: 'drop', iconColor: '#c98a5a' },
        { type: 'bottle', name: '緑茶', lines: ['緑茶'], liquid: '#5fae4e', label: '#f6ffe8', ink: '#1f5a2a', cap: '#2f7a3e', icon: 'leaf', iconColor: '#3f8a4a' },
        { type: 'bottle', name: 'りんご', lines: ['りんご'], liquid: '#ffc05c', label: '#fff7e6', ink: '#a03a1c', cap: '#f25a45', icon: 'heart', iconColor: '#e0684e' },
      ] },
      { price: '¥150', drinks: [
        { type: 'bottle', name: 'いちごミルク', lines: ['いちご', 'ミルク'], liquid: '#ffc0cd', label: '#fff2f5', ink: '#b03b57', cap: '#ff7f98', icon: 'heart', iconColor: '#e06884' },
        { type: 'bottle', name: 'すいかソーダ', lines: ['すいか', 'ソーダ'], liquid: '#ff909e', label: '#eafff4', ink: '#1f7a5a', cap: '#57b98a', icon: 'drop', iconColor: '#2c9a6a' },
        { type: 'bottle', name: 'はちみつレモン', lines: ['はちみつ', 'レモン'], liquid: '#ffe27a', label: '#fffdf0', ink: '#a2731a', cap: '#ffcf55', icon: 'drop', iconColor: '#e0b23a' },
        { type: 'bottle', name: '白桃ソーダ', lines: ['白桃', 'ソーダ'], liquid: '#ffd3d9', label: '#fff8f4', ink: '#b05a6e', cap: '#ffb6c4', icon: 'star', iconColor: '#e08a9c' },
      ] },
    ],
  },
};

function drawIcon(c, kind, x, y, r, color) {
  c.save();
  c.fillStyle = color;
  c.strokeStyle = color;
  c.lineWidth = Math.max(2, r * 0.3);
  c.lineCap = 'round';
  if (kind === 'drop') { dropPath(c, x, y, r); c.fill(); }
  else if (kind === 'heart') {
    c.beginPath();
    c.moveTo(x, y + r * 0.92);
    c.bezierCurveTo(x - r * 1.55, y - r * 0.1, x - r * 0.72, y - r * 1.15, x, y - r * 0.36);
    c.bezierCurveTo(x + r * 0.72, y - r * 1.15, x + r * 1.55, y - r * 0.1, x, y + r * 0.92);
    c.fill();
  } else if (kind === 'star') { drawStar(c, x, y, r * 1.15, 5, r * 0.5); c.fill(); }
  else if (kind === 'leaf') {
    c.beginPath(); c.ellipse(x, y, r * 1.05, r * 0.58, -0.7, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = r * 0.18;
    c.beginPath(); c.moveTo(x - r * 0.7, y + r * 0.5); c.lineTo(x + r * 0.7, y - r * 0.5); c.stroke();
  } else if (kind === 'snow') {
    for (let i = 0; i < 3; i++) {
      const a = i * PI / 3;
      c.beginPath(); c.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.stroke();
    }
  }
  c.restore();
}

/** Canned drink. baseY = shelf line. */
function drawCan(c, cx, baseY, w, h, d) {
  const x = cx - w / 2, y = baseY - h, r = w * 0.17;
  c.save(); c.fillStyle = 'rgba(20,24,40,0.16)'; c.beginPath(); c.ellipse(cx, baseY + 4, w * 0.54, 10, 0, 0, TAU); c.fill(); c.restore();
  c.save();
  roundRect(c, x, y, w, h, r); c.clip();
  c.fillStyle = d.body; c.fillRect(x, y, w, h);
  if (d.band) { c.fillStyle = d.band; c.fillRect(x, y + h * 0.13, w, h * 0.74); }
  if (d.accent2) { c.fillStyle = d.accent2; c.fillRect(x, y + h * 0.13, w, h * 0.045); c.fillRect(x, y + h * 0.825, w, h * 0.045); }
  // cylindrical shading
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.42)'); g.addColorStop(0.16, 'rgba(255,255,255,0.15)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(0.84, 'rgba(0,0,0,0.14)'); g.addColorStop(1, 'rgba(0,0,0,0.3)');
  c.fillStyle = g; c.fillRect(x, y, w, h);
  // metal lid + bottom rim
  c.fillStyle = d.lid || '#e7ebf0';
  c.fillRect(x, y, w, h * 0.075); c.fillRect(x, y + h * 0.945, w, h * 0.055);
  c.fillStyle = 'rgba(255,255,255,0.65)'; c.fillRect(x + w * 0.18, y + h * 0.022, w * 0.64, h * 0.016);
  c.fillStyle = 'rgba(20,24,40,0.22)'; c.fillRect(x, y + h * 0.075, w, h * 0.018); c.fillRect(x, y + h * 0.932, w, h * 0.014);
  // vertical product copy (1-2 columns)
  const cols = d.cols || [d.name];
  const maxLen = Math.max.apply(null, cols.map((s) => s.length));
  const ts = Math.min(w * 0.36, (h * 0.52) / Math.max(1, maxLen), 44);
  const step = ts * 1.04;
  const top = y + h * 0.19 + (Math.max(0, 3 - maxLen) * step * 0.5);
  cols.forEach((col, ci) => {
    const cxp = cols.length === 1 ? cx : cx + (ci === 0 ? -1 : 1) * (ts * 0.56);
    vtext(c, col, cxp, top + (maxLen - col.length) * step * 0.5, ts, d.ink || '#2a1b1a', { w: 900, stroke: 'rgba(255,255,255,0.28)', sw: ts * 0.1 });
    if (ci === 0) vtext(c, col, cxp, top + (maxLen - col.length) * step * 0.5, ts, d.ink || '#2a1b1a', { w: 900 });
  });
  c.restore();
  // ink outline
  roundRect(c, x, y, w, h, r); c.strokeStyle = 'rgba(16,20,42,0.94)'; c.lineWidth = 5; c.stroke();
  // crisp highlight
  c.save(); c.globalAlpha = 0.6; c.strokeStyle = '#ffffff'; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x + w * 0.16, y + h * 0.17); c.lineTo(x + w * 0.16, y + h * 0.8); c.stroke(); c.restore();
  // icon badge
  if (d.icon) {
    c.save();
    circle(c, x + w - 3, y + h * 0.865, 16, 'rgba(255,250,240,0.96)', 'rgba(16,20,42,0.7)', 3);
    drawIcon(c, d.icon, x + w - 3, y + h * 0.863, 8, d.iconColor || d.body);
    c.restore();
  }
}

/** PET bottle. baseY = shelf line. */
function drawBottle(c, cx, baseY, w, h, d) {
  const y = baseY - h;
  const capW = w * 0.36, capH = h * 0.075;
  c.save(); c.fillStyle = 'rgba(20,24,40,0.16)'; c.beginPath(); c.ellipse(cx, baseY + 4, w * 0.5, 10, 0, 0, TAU); c.fill(); c.restore();
  const path = () => {
    c.beginPath();
    c.moveTo(cx - capW / 2, y + capH);
    c.lineTo(cx - capW / 2, y + h * 0.135);
    c.bezierCurveTo(cx - capW / 2, y + h * 0.2, cx - w / 2, y + h * 0.2, cx - w / 2, y + h * 0.33);
    c.lineTo(cx - w / 2, y + h - w * 0.24);
    c.quadraticCurveTo(cx - w / 2, y + h, cx - w / 2 + w * 0.24, y + h);
    c.lineTo(cx + w / 2 - w * 0.24, y + h);
    c.quadraticCurveTo(cx + w / 2, y + h, cx + w / 2, y + h - w * 0.24);
    c.lineTo(cx + w / 2, y + h * 0.33);
    c.bezierCurveTo(cx + w / 2, y + h * 0.2, cx + capW / 2, y + h * 0.2, cx + capW / 2, y + h * 0.135);
    c.lineTo(cx + capW / 2, y + capH);
    c.closePath();
  };
  // body (clipped)
  c.save(); path(); c.clip();
  c.fillStyle = d.liquid; c.fillRect(cx - w / 2, y, w, h);
  const g = c.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.52)'); g.addColorStop(0.18, 'rgba(255,255,255,0.18)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(0.82, 'rgba(0,0,0,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0.26)');
  c.fillStyle = g; c.fillRect(cx - w / 2, y, w, h);
  // inner liquid meniscus hints
  c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(cx - w * 0.33, y + h * 0.34, w * 0.07, h * 0.45);
  // label band
  const ly = y + h * 0.43, lh = h * 0.37;
  c.fillStyle = d.label; c.fillRect(cx - w / 2, ly, w, lh);
  c.fillStyle = 'rgba(16,20,42,0.16)'; c.fillRect(cx - w / 2, ly, w, 4); c.fillRect(cx - w / 2, ly + lh - 4, w, 4);
  drawIcon(c, d.icon || 'drop', cx, ly + lh * 0.22, w * 0.07, d.iconColor || d.ink || '#333');
  const lines = d.lines || [d.name];
  const maxLen = Math.max.apply(null, lines.map((s) => s.length));
  const lsz = Math.min(w * 0.28, (w * 0.86) / Math.max(1, maxLen));
  const lstep = lsz * 1.12;
  lines.forEach((ln, i) => fitTxt(c, ln, cx, ly + lh * 0.62 + i * lstep - (lines.length - 1) * lstep * 0.42, w * 0.86, lsz, d.ink || '#333', { w: 900 }));
  c.restore();
  // ink silhouette
  path(); c.strokeStyle = 'rgba(16,20,42,0.94)'; c.lineWidth = 5; c.lineJoin = 'round'; c.stroke();
  // cap
  rrect(c, cx - capW / 2, y, capW, capH + 3, capW * 0.26, d.cap || '#ffd36a', 'rgba(16,20,42,0.94)', 5);
  c.save(); c.fillStyle = 'rgba(255,255,255,0.5)'; roundRect(c, cx - capW * 0.28, y + 6, capW * 0.16, capH - 9, 4); c.fill(); c.restore();
  // highlight
  c.save(); c.globalAlpha = 0.55; c.strokeStyle = '#ffffff'; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(cx - w * 0.33, y + h * 0.36); c.lineTo(cx - w * 0.33, y + h * 0.85); c.stroke(); c.restore();
}

/** Painted front face of a vending machine (768×2048 → 0.63 × 1.68 m), facing +z. */
function paintVendFront(m) {
  return canvasTexture(768, 2048, (c, W, H) => {
    c.clearRect(0, 0, W, H);

    // ── HEADER ──────────────────────────────────────────────
    c.save();
    roundRect(c, 26, 26, 716, 276, 36); c.clip();
    const hg = c.createLinearGradient(0, 26, 742, 302);
    hg.addColorStop(0, m.headerFrom); hg.addColorStop(1, m.headerTo);
    c.fillStyle = hg; c.fillRect(26, 26, 716, 276);
    c.globalAlpha = 0.14; c.fillStyle = '#ffffff';
    c.beginPath(); c.arc(712, 44, 140, 0, TAU); c.fill();
    c.beginPath(); c.arc(42, 300, 110, 0, TAU); c.fill();
    c.globalAlpha = 0.08; c.fillStyle = '#10142a';
    for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(520 + i * 44, 26); c.lineTo(576 + i * 44, 26); c.lineTo(524 + i * 44, 302); c.lineTo(468 + i * 44, 302); c.closePath(); c.fill(); }
    c.restore();
    roundRect(c, 26, 26, 716, 276, 36); c.strokeStyle = 'rgba(16,20,42,0.9)'; c.lineWidth = 8; c.stroke();

    // brand row
    circle(c, 76, 78, 31, m.headerInk, 'rgba(16,20,42,0.85)', 5);
    drawUmbrella(c, 76, 83, 18, m.headerFrom);
    txt(c, 'あまやどりマート', 118, 80, 34, m.headerInk, { align: 'left', w: 900 });
    rrect(c, 642, 56, 94, 44, 22, m.headerInk, 'rgba(16,20,42,0.85)', 4);
    txt(c, '24H', 689, 79, 28, m.headerFrom, { w: 900, f: FONT_LATIN, ls: 1 });

    // title
    txt(c, m.title, 386, 177, 102, 'rgba(20,14,28,0.28)', { w: 900 });
    txt(c, m.title, 384, 172, 102, m.headerInk, { w: 900 });
    if (m.icon === 'hot') { drawSteam(c, 84, 168, m.headerSub); drawSteam(c, 684, 168, m.headerSub); }
    else { drawSparkle(c, 78, 150, 24, m.headerSub); drawSparkle(c, 692, 186, 20, m.headerSub); drawSparkle(c, 676, 132, 12, m.headerSub); drawSparkle(c, 88, 204, 10, m.headerSub); }
    txt(c, m.title2, 268, 260, 46, m.headerInk, { w: 700 });
    rrect(c, 408, 238, 170, 42, 21, 'rgba(255,255,255,0.2)', m.headerInk, 3);
    txt(c, m.en, 493, 261, 22, m.headerInk, { w: 900, f: FONT_LATIN, ls: 1.5 });

    // ── DISPLAY WINDOW ─────────────────────────────────────
    const WX = 30, WY = 324, WW = 708, WH = 1100;
    rrect(c, WX - 9, WY - 9, WW + 18, WH + 18, 34, m.accentCss, 'rgba(16,20,42,0.92)', 8);
    rrect(c, WX - 3, WY - 3, WW + 6, WH + 6, 28, 'rgba(12,16,32,0.98)');
    c.save();
    roundRect(c, WX, WY, WW, WH, 26); c.clip();
    const wg = c.createLinearGradient(0, WY, 0, WY + WH);
    wg.addColorStop(0, m.winTop); wg.addColorStop(1, m.winBot);
    c.fillStyle = wg; c.fillRect(WX, WY, WW, WH);
    const lg = c.createLinearGradient(0, WY, 0, WY + 34);
    lg.addColorStop(0, 'rgba(255,255,255,0.42)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = lg; c.fillRect(WX, WY, WW, 34);

    const colX = [119, 296, 473, 650];
    for (let r = 0; r < 3; r++) {
      const top = WY + 14 + r * 360;
      const railTop = top + 270;
      const row = m.rows[r];
      c.save();
      const bg = c.createLinearGradient(0, top, 0, railTop);
      bg.addColorStop(0, 'rgba(255,255,255,0)'); bg.addColorStop(1, 'rgba(255,255,255,0.30)');
      c.fillStyle = bg; c.fillRect(WX + 8, top, WW - 16, 270);
      c.restore();
      row.drinks.forEach((d, i) => {
        const cx = colX[i];
        if (d.type === 'can') drawCan(c, cx, railTop + 2, 90, 176, d);
        else drawBottle(c, cx, railTop + 2, 94, 248, d);
      });
      rrect(c, 42, railTop + 6, 684, 66, 18, m.railBg, 'rgba(16,20,42,0.42)', 4);
      row.drinks.forEach((d, i) => {
        const cx = colX[i];
        fitTxt(c, d.name, cx, railTop + 24, 164, 19, m.railInk, { w: 700 });
        rrect(c, cx - 46, railTop + 40, 92, 26, 13, m.pillBg, 'rgba(16,20,42,0.48)', 3);
        txt(c, row.price, cx - 10, railTop + 54, 20, m.pillInk, { w: 900, f: FONT_LATIN });
        circle(c, cx + 30, railTop + 53, 6, m.pillDot);
      });
    }
    // glass reflections
    c.save(); c.globalAlpha = 0.07; c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(WX + 100, WY); c.lineTo(WX + 190, WY); c.lineTo(WX - 50, WY + 400); c.lineTo(WX - 140, WY + 400); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(WX + 270, WY); c.lineTo(WX + 312, WY); c.lineTo(WX - 18, WY + 450); c.lineTo(WX - 60, WY + 450); c.closePath(); c.fill();
    c.restore();
    c.restore();

    // ── LOWER ZONE ─────────────────────────────────────────
    const SX = 30, SY = 1444, SWd = 408, SHt = 404;
    c.save(); roundRect(c, SX, SY, SWd, SHt, 30); c.clip();
    const sg = c.createLinearGradient(SX, SY, SX + SWd, SY + SHt);
    sg.addColorStop(0, m.sloganBg[0]); sg.addColorStop(1, m.sloganBg[1]);
    c.fillStyle = sg; c.fillRect(SX, SY, SWd, SHt);
    c.globalAlpha = 0.13; c.strokeStyle = '#ffffff'; c.lineWidth = 6; c.lineCap = 'round';
    for (let i = 0; i < 12; i++) { const x = SX + 14 + i * 38; c.beginPath(); c.moveTo(x, SY + 8); c.lineTo(x - 38, SY + 84 + (i % 3) * 24); c.stroke(); }
    c.globalAlpha = 0.1; c.fillStyle = '#ffffff';
    c.beginPath(); c.arc(SX + 330, SY + 330, 100, 0, TAU); c.fill();
    c.restore();
    roundRect(c, SX, SY, SWd, SHt, 30); c.strokeStyle = 'rgba(16,20,42,0.9)'; c.lineWidth = 8; c.stroke();
    txt(c, m.slogan[0], SX + 34, SY + 108, 62, m.sloganInk, { align: 'left', w: 900 });
    txt(c, m.slogan[1], SX + 34, SY + 190, 58, m.sloganInk, { align: 'left', w: 900 });
    c.save(); c.globalAlpha = 0.55; c.fillStyle = m.sloganInk; c.fillRect(SX + 38, SY + 252, 112, 5); c.restore();
    txt(c, 'AMAYADORI MART', SX + 38, SY + 288, 21, m.sloganInk, { align: 'left', w: 900, f: FONT_LATIN, ls: 2.5 });
    txt(c, 'あまやどりマート', SX + 38, SY + 326, 24, m.sloganInk, { align: 'left', w: 700 });
    drawUmbrella(c, SX + 344, SY + 316, 24, m.sloganInk);
    drawSparkle(c, SX + 60, SY + 372, 9, m.sloganInk);

    // dark coin/bill service panel (3D coin unit sits on top)
    rrect(c, 450, 1444, 288, 404, 26, '#111b2d', m.accentCss, 6);
    c.save(); c.globalAlpha = 0.06; c.strokeStyle = '#ffffff'; c.lineWidth = 14;
    for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(450 + i * 44, 1848); c.lineTo(450 + i * 44 + 130, 1444); c.stroke(); }
    c.restore();
    txt(c, '硬貨・紙幣', 594, 1469, 22, m.accentCss, { w: 700, ls: 2 });
    txt(c, 'つり銭は 下の取出口へ', 594, 1830, 17, '#ffe4bd', { w: 700 });

    // bottom retrieval strip (painted backdrop; 3D flap + painted coin cup)
    rrect(c, 30, 1872, 708, 148, 24, '#111b2d', m.accentCss, 6);
    vtext(c, '取出口', 58, 1904, 22, m.accentCss, { w: 900, lh: 1.08 });
    rrect(c, 556, 1890, 164, 112, 18, '#233552', 'rgba(16,20,42,0.9)', 5);
    rrect(c, 568, 1902, 140, 62, 12, '#0b1322', 'rgba(120,150,180,0.35)', 3);
    txt(c, 'おつり', 638, 1922, 22, '#ffd9a0', { w: 900 });
    circle(c, 688, 1948, 8, '#e8b45e', 'rgba(16,20,42,0.8)', 2);
    txt(c, 'COIN RETURN', 638, 1982, 12, 'rgba(255,217,160,0.65)', { w: 700, f: FONT_LATIN, ls: 1.5 });

    // round "limited" sticker at card/panel boundary
    c.save(); c.translate(436, 1500); c.rotate(-0.14);
    circle(c, 0, 0, 58, '#fff8e9', m.accentCss, 6);
    c.setLineDash([3, 8]); circle(c, 0, 0, 48, null, m.accentCss, 3); c.setLineDash([]);
    txt(c, 'あまやどり町', 0, -16, 19, '#3a2430', { w: 900 });
    txt(c, '限定', 0, 14, 32, m.accentCss, { w: 900 });
    drawStar(c, 0, -38, 7, 5, 3); c.fillStyle = m.accentCss; c.fill();
    c.restore();
  }, { anisotropy: 8 });
}

/** Painted side panel (+z / -z sides of each machine, 512×1360 → 0.64 × 1.70 m). */
function paintVendSide(m) {
  return canvasTexture(512, 1360, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    c.save();
    roundRect(c, 6, 6, W - 12, H - 12, 42); c.clip();
    c.fillStyle = m.sideBg; c.fillRect(0, 0, W, H);
    // big diagonal accent ribbon
    c.fillStyle = m.sideBand;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(W, 0); c.lineTo(W, 178); c.lineTo(0, 268); c.closePath(); c.fill();
    c.fillStyle = m.sideSoft; c.globalAlpha = 0.9;
    c.beginPath(); c.moveTo(0, 268); c.lineTo(W, 178); c.lineTo(W, 200); c.lineTo(0, 290); c.closePath(); c.fill();
    c.globalAlpha = 1;
    // halo circle behind hero drink
    c.fillStyle = m.id === 'hot' ? 'rgba(255,244,224,0.5)' : 'rgba(143,230,212,0.14)';
    c.beginPath(); c.arc(256, 760, 196, 0, TAU); c.fill();
    c.strokeStyle = m.sideBand; c.globalAlpha = 0.45; c.lineWidth = 5; c.setLineDash([16, 14]);
    c.beginPath(); c.arc(256, 760, 214, 0, TAU); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    // rain drops deco
    c.save(); c.globalAlpha = 0.34;
    for (let i = 0; i < 9; i++) { dropPath(c, 34 + (i % 3) * 26 + (i > 5 ? 8 : 0), 1010 + Math.floor(i / 3) * 46, 6 + (i % 2) * 3); c.fillStyle = m.sideBand; c.fill(); }
    c.restore();
    c.restore();
    // frame
    roundRect(c, 6, 6, W - 12, H - 12, 42); c.strokeStyle = 'rgba(16,20,42,0.9)'; c.lineWidth = 8; c.stroke();
    roundRect(c, 20, 20, W - 40, H - 40, 32); c.strokeStyle = m.id === 'hot' ? 'rgba(255,255,255,0.6)' : 'rgba(143,230,212,0.45)'; c.lineWidth = 4; c.stroke();

    // top brand block (on the ribbon)
    const inkOnBand = m.id === 'hot' ? '#fff8e8' : '#0d3b45';
    circle(c, 66, 82, 36, inkOnBand, 'rgba(16,20,42,0.85)', 5);
    drawUmbrella(c, 66, 88, 20, m.sideBand);
    txt(c, 'あまやどりマート', 114, 84, 40, inkOnBand, { align: 'left', w: 900 });
    txt(c, 'DRINK STAND', 116, 128, 19, inkOnBand, { align: 'left', w: 900, f: FONT_LATIN, ls: 4 });

    // big catch copy
    txt(c, m.sideTitle[0], 48, 350, 72, m.sideInk, { align: 'left', w: 900 });
    txt(c, m.sideTitle[1], 48, 444, 72, m.sideBand, { align: 'left', w: 900 });
    // little underline
    rrect(c, 50, 500, 120, 8, 4, m.sideBand);

    // hero drinks illustration
    if (m.id === 'hot') {
      drawCan(c, 296, 862, 168, 322, m.heroDrink2);
      drawBottle(c, 168, 862, 136, 320, m.heroDrink);
      drawBottle(c, 420, 862, 112, 262, { name: 'ココア', lines: ['ココア'], liquid: '#6a3b36', label: '#ff9aa6', ink: '#fff3e4', cap: '#ffd9a6', icon: 'heart', iconColor: '#ffd9dd' });
    } else {
      drawCan(c, 300, 866, 172, 318, m.heroDrink2);
      drawBottle(c, 160, 866, 140, 360, m.heroDrink);
      drawBottle(c, 424, 866, 112, 270, { name: 'オレンジ', lines: ['オレンジ'], liquid: '#ffad4c', label: '#fff7e4', ink: '#b65a14', cap: '#ff8b3a', icon: 'star', iconColor: '#ff8b2e' });
    }
    // shelf line under drinks
    c.save(); c.globalAlpha = 0.25; c.fillStyle = '#10142a'; c.beginPath(); c.ellipse(256, 876, 210, 20, 0, 0, TAU); c.fill(); c.restore();
    // ribbon banner
    rrect(c, 44, 908, 424, 62, 31, m.sideBand, 'rgba(16,20,42,0.85)', 5);
    txt(c, m.id === 'hot' ? 'HOT DRINK  ·  あたたかい一杯を' : 'COLD DRINK  ·  つめた〜い一杯を', 256, 941, 25, m.id === 'hot' ? '#fff8e8' : '#0d3b45', { w: 900 });
    // bottom copy
    txt(c, '雨の日も、よろしくね。', 52, 1036, 36, m.sideInk, { align: 'left', w: 900 });
    txt(c, 'あまやどりマート 3丁目店', 52, 1084, 24, m.sideInk, { align: 'left', w: 700 });
    // big 24H ghost type
    txt(c, '24H', 52, 1206, 150, m.sideBand, { align: 'left', w: 900, f: FONT_LATIN, ls: -2 });
    txt(c, 'OPEN', 58, 1280, 26, m.sideInk, { align: 'left', w: 900, f: FONT_LATIN, ls: 8 });
    // limited sticker
    c.save(); c.translate(404, 1214); c.rotate(0.1);
    circle(c, 0, 0, 76, '#fff8e9', m.sideBand, 7);
    c.setLineDash([3, 9]); circle(c, 0, 0, 64, null, m.sideBand, 3); c.setLineDash([]);
    txt(c, 'あまやどり町', 0, -20, 23, '#3a2430', { w: 900 });
    txt(c, '限定', 0, 18, 40, m.sideBand, { w: 900 });
    drawStar(c, 0, -47, 8, 5, 3.5); c.fillStyle = m.sideBand; c.fill();
    c.restore();
  });
}

/** 3D coin / bill unit face (256×432 → 0.146 × 0.252 m). */
function paintCoinFace() {
  return canvasTexture(256, 432, (c, W, H) => {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2b3d55'); g.addColorStop(1, '#18263a');
    rrect(c, 0, 0, W, H, 26, g, 'rgba(10,14,26,0.95)', 10);
    rrect(c, 8, 8, W - 16, H - 16, 20, null, 'rgba(255,255,255,0.16)', 3);
    txt(c, '硬貨', 128, 38, 31, '#fff1d6', { w: 900, ls: 4 });
    // coin slot
    rrect(c, 102, 62, 52, 96, 14, '#0c1322', '#a8b8cc', 5);
    rrect(c, 119, 76, 18, 68, 8, '#04070e');
    c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(112, 70, 5, 76);
    rrect(c, 98, 164, 60, 22, 8, '#ffd9a0');
    txt(c, '¥', 128, 176, 20, '#4a2c1a', { w: 900, f: FONT_LATIN });
    txt(c, '10・50・100・500', 128, 205, 19, '#ffe4bd', { w: 700 });
    c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(28, 222, W - 56, 2);
    txt(c, '紙 幣', 128, 246, 24, '#fff1d6', { w: 900, ls: 4 });
    rrect(c, 40, 266, 176, 26, 9, '#0b1322', '#a8b8cc', 4);
    rrect(c, 52, 276, 152, 7, 4, '#04070e');
    txt(c, '1000円札', 128, 308, 18, '#ffe4bd', { w: 700 });
    // status LED + lever
    circle(c, 54, 350, 9, '#7dffb0', 'rgba(10,22,16,0.9)', 3);
    circle(c, 54, 350, 16, 'rgba(125,255,176,0.25)');
    txt(c, 'つり銭', 76, 350, 19, '#c9f5df', { align: 'left', w: 700 });
    rrect(c, 60, 374, 136, 36, 12, '#3a4d68', 'rgba(8,12,22,0.95)', 4);
    txt(c, '返却レバー', 128, 393, 19, '#ffe4bd', { w: 700 });
  });
}

/** Retrieval flap face (512×158 → 0.34 × 0.104 m). */
function paintFlapFace() {
  return canvasTexture(512, 158, (c, W, H) => {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#263a55'); g.addColorStop(1, '#131f33');
    rrect(c, 0, 0, W, H, 30, g, 'rgba(8,11,22,0.95)', 9);
    rrect(c, 12, 12, W - 24, H - 24, 22, null, 'rgba(255,255,255,0.16)', 3);
    txt(c, '取出口', 40, 80, 40, '#ffe9c8', { align: 'left', w: 900 });
    rrect(c, 192, 60, 250, 40, 20, '#0a1220', 'rgba(180,200,220,0.35)', 3);
    rrect(c, 212, 76, 210, 8, 4, '#ffd9a0');
    txt(c, 'PUSH', 466, 80, 24, '#ffd9a0', { align: 'right', w: 900, f: FONT_LATIN, ls: 2 });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
//  ASSEMBLY
// ═══════════════════════════════════════════════════════════════════════════
export function buildStreet(ctx) {
  const group = new THREE.Group();
  group.name = 'street';
  const anim = [];

    buildBins(group, anim);
  buildUmbrellaStand(group, anim);
  buildAFrame(group, anim);
  buildPostBox(group, anim);
  buildBike(group, anim);
  buildGuardrails(group, anim);
  buildStreetLamp(group, anim);
  buildRoadSigns(group, anim);
  buildPoles(group, anim);
  buildNoticeBoard(group, anim);
  buildAlley(group, anim);
  // @@MORE_CALLS@@

  buildVending(group, anim);

  function update(time, dt) {
    for (let i = 0; i < anim.length; i++) anim[i](time, dt);
  }
  return { group, update };
}

// ─────────────────────────────────────────────────────────────
//  2 · RECYCLING STATION  (along side glass, facing +x)
//      x ∈ [2.04, 2.64] · z ∈ [-2.12, -1.50] · top ≈ y 1.0
// ─────────────────────────────────────────────────────────────
function drawBinIcon(c, kind, cx, cy, s, color, ink) {
  c.save();
  c.strokeStyle = color; c.fillStyle = color; c.lineWidth = s * 0.12; c.lineCap = 'round'; c.lineJoin = 'round';
  if (kind === 'flame') {
    c.beginPath();
    c.moveTo(cx, cy - s * 1.3);
    c.bezierCurveTo(cx + s * 0.25, cy - s * 0.7, cx + s * 0.95, cy - s * 0.35, cx + s * 0.8, cy + s * 0.35);
    c.bezierCurveTo(cx + s * 0.72, cy + s * 0.95, cx + s * 0.28, cy + s * 1.1, cx, cy + s * 1.1);
    c.bezierCurveTo(cx - s * 0.35, cy + s * 1.1, cx - s * 0.8, cy + s * 0.9, cx - s * 0.82, cy + s * 0.3);
    c.bezierCurveTo(cx - s * 0.84, cy - s * 0.3, cx - s * 0.32, cy - s * 0.55, cx, cy - s * 1.3);
    c.fill();
    c.fillStyle = ink;
    c.beginPath(); c.moveTo(cx, cy - s * 0.2); c.bezierCurveTo(cx + s * 0.4, cy + s * 0.2, cx + s * 0.38, cy + s * 0.72, cx, cy + s * 0.82); c.bezierCurveTo(cx - s * 0.38, cy + s * 0.72, cx - s * 0.4, cy + s * 0.2, cx, cy - s * 0.2); c.fill();
  } else if (kind === 'cans') {
    // can
    rrect(c, cx - s * 0.96, cy - s * 0.52, s * 0.72, s * 1.12, s * 0.14, color);
    rrect(c, cx - s * 0.96, cy - s * 0.2, s * 0.72, s * 0.34, 0, ink);
    c.fillStyle = color; c.fillRect(cx - s * 0.87, cy - s * 0.6, s * 0.54, s * 0.1);
    // bottle
    rrect(c, cx + s * 0.12, cy - s * 0.3, s * 0.7, s * 1.0, s * 0.2, color);
    rrect(c, cx + s * 0.32, cy - s * 0.82, s * 0.3, s * 0.42, s * 0.08, color);
    rrect(c, cx + s * 0.28, cy - s * 1.06, s * 0.38, s * 0.26, s * 0.08, color);
    rrect(c, cx + s * 0.12, cy + s * 0.08, s * 0.7, s * 0.3, 0, ink);
  } else {
    // PET bottle
    rrect(c, cx - s * 0.42, cy - s * 0.62, s * 0.86, s * 1.4, s * 0.24, color);
    rrect(c, cx - s * 0.22, cy - s * 1.0, s * 0.46, s * 0.46, s * 0.1, color);
    rrect(c, cx - s * 0.3, cy - s * 1.24, s * 0.62, s * 0.28, s * 0.1, color);
    rrect(c, cx - s * 0.42, cy - s * 0.1, s * 0.86, s * 0.36, 0, ink);
    // little recycle arrows
    c.strokeStyle = ink; c.lineWidth = s * 0.13;
    c.beginPath(); c.arc(cx, cy + s * 0.08, s * 0.2, 0.3, PI * 1.7); c.stroke();
  }
  c.restore();
}

function paintBinLabel(kind) {
  return canvasTexture(192, 768, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    rrect(c, 4, 4, 184, 760, 28, '#fff7e6', 'rgba(16,20,42,0.94)', 9);
    // colour top band
    c.save(); roundRect(c, 12, 12, 168, 148, 22); c.clip();
    c.fillStyle = kind.lidCss; c.fillRect(12, 12, 168, 148);
    c.globalAlpha = 0.16; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(166, 20, 70, 0, TAU); c.fill();
    c.restore();
    drawBinIcon(c, kind.icon, 96, 88, 34, '#fff8ec', kind.lidCss);
    // vertical category copy
    const chars = kind.label.split('');
    const ts = chars.length > 5 ? 44 : 50;
    const startY = 214;
    vtext(c, kind.label, 96, startY, ts, kind.dark, { w: 900, lh: 1.04 });
    // divider dots
    for (let i = 0; i < 3; i++) circle(c, 96 + (i - 1) * 22, startY + chars.length * ts * 1.04 + 16, 5, kind.lidCss);
    txt(c, kind.en, 96, 636, 17, kind.dark, { w: 900, f: FONT_LATIN, ls: 1 });
    c.save(); c.globalAlpha = 0.55; c.fillStyle = kind.dark; c.fillRect(52, 666, 88, 3); c.restore();
    txt(c, 'あまやどり町', 96, 700, 21, kind.dark, { w: 700 });
    drawStar(c, 96, 734, 7, 5, 3.2); c.fillStyle = kind.lidCss; c.fill();
  });
}

function buildBins(root, anim) {
  const g = new THREE.Group(); g.name = 'bins'; root.add(g);
  const Z0 = -1.81;
  const kinds = [
    { z: -1.60, label: 'もえるゴミ', en: 'BURNABLE', lid: 0xff7868, lidCss: '#ff7868', dark: '#8a302a', icon: 'flame' },
    { z: -1.81, label: 'かん・びん', en: 'CANS & BOTTLES', lid: 0x2e9b9a, lidCss: '#2e9b9a', dark: '#0f4b52', icon: 'cans' },
    { z: -2.02, label: 'ペットボトル', en: 'PET BOTTLES', lid: 0x54b98a, lidCss: '#54b98a', dark: '#1d5c42', icon: 'pet' },
  ];
  const cream = toon(0xfff0d6);
  const ink = toon(0x1a2438);
  blob(root, 2.44, Z0, 1.05, 0.9, { y: 0.159, opacity: 0.55 });
  rbox(g, 0.56, 0.055, 0.60, 0.02, ink, 2.36, 0.168, Z0);
  for (const k of kinds) {
    const lidMat = toon(k.lid);
    rbox(g, 0.52, 0.66, 0.172, 0.042, cream, 2.36, 0.525, k.z);
    rbox(g, 0.555, 0.078, 0.188, 0.032, lidMat, 2.36, 0.884, k.z);
    // darker slot opening, with a slim lip
    rbox(g, 0.05, 0.07, 0.105, 0.02, ink, 2.625, 0.795, k.z);
    rbox(g, 0.018, 0.062, 0.092, 0.012, toon(0x0b1020), 2.65, 0.795, k.z);
    // label plate
    panel(g, paintBinLabel(k), 0.15, 0.54, 2.622, 0.45, k.z, { ry: PI / 2, alphaTest: 0.4 });
  }
  // little header rail on two slim posts behind the bins (stays below y≈1.06)
  const postMat = toon(0x1c3140);
  merge(g, [
    between(V(2.075, 0.14, -2.085), V(2.075, 0.985, -2.085), 0.013, 6),
    between(V(2.075, 0.14, -1.535), V(2.075, 0.985, -1.535), 0.013, 6),
    xrb(0.04, 0.145, 0.63, 0.018, 2.075, 0.985, Z0),
  ], postMat);
  const headerTex = canvasTexture(640, 150, (c, W, H) => {
    rrect(c, 0, 0, W, H, 30, '#13414d', '#8fe6d4', 6);
    circle(c, 58, 75, 34, '#8fe6d4');
    drawUmbrella(c, 58, 80, 19, '#13414d');
    txt(c, 'ゴミは分別してください', 320, 60, 44, '#f2fffb', { w: 900 });
    txt(c, 'RECYCLE  ·  あまやどり町を、きれいに。', 320, 108, 22, '#8fe6d4', { w: 700 });
  });
  panel(g, headerTex, 0.60, 0.135, 2.0965, 0.985, Z0, { ry: PI / 2, alphaTest: 0.3 });
}

// ─────────────────────────────────────────────────────────────
//  3 · UMBRELLA STAND (left of the door)
//      x ≈ [-0.47, -0.07] · z ≈ [1.03, 1.33] · frame 0.72 tall
// ─────────────────────────────────────────────────────────────
function makeUmbrella(o) {
  const g = new THREE.Group();
  const R = o.R ?? 1;
  const prof = [[0.012, 0.03], [0.022, 0.065], [0.042, 0.12], [0.06, 0.2], [0.068, 0.285], [0.062, 0.36], [0.048, 0.43], [0.03, 0.485], [0.014, 0.52]];
  const pts = prof.map((p) => new THREE.Vector2(p[0] * R, p[1] * R));
  const canopyMat = o.clear
    ? new THREE.MeshToonMaterial({ color: o.canopy, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide })
    : toon(o.canopy);
  mesh(g, new THREE.LatheGeometry(pts, 10), canopyMat, 0, 0, 0, { order: o.clear ? 6 : undefined });
  // ribs
  const ribGeos = [];
  const ribMat = o.clear ? basic(0xffffff) : toon(o.ribHex ?? 0xffffff);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU + 0.3;
    const rp = prof.map((p, i) => V(Math.cos(a) * (p[0] + 0.0025) * R, p[1] * R, Math.sin(a) * (p[0] + 0.0025) * R));
    ribGeos.push(curveGeo(rp.slice(1, 8), 0.0045 * R, 8, 4));
  }
  const ribs = merge(g, ribGeos, ribMat, { order: o.clear ? 7 : undefined });
  if (o.clear) { ribs.material.transparent = true; ribs.material.opacity = 0.85; ribs.material.depthWrite = false; }
  // tie band + toggle
  mesh(g, new THREE.CylinderGeometry(0.0715 * R, 0.068 * R, 0.036 * R, 12), toon(o.band), 0, 0.30 * R, 0);
  mesh(g, new THREE.SphereGeometry(0.012 * R, 8, 6), toon(o.toggle ?? 0xfff0d0), 0.064 * R, 0.30 * R, 0.028 * R);
  // shaft
  mesh(g, new THREE.CylinderGeometry(0.0065 * R, 0.0065 * R, 0.18 * R, 6), toon(o.shaft ?? 0xdfe6ee), 0, 0.6 * R, 0);
  // J-hook handle
  const hp = [V(0, 0.62 * R, 0), V(0, 0.69 * R, 0), V(0.008 * R, 0.732 * R, 0), V(0.036 * R, 0.752 * R, 0), V(0.066 * R, 0.738 * R, 0), V(0.078 * R, 0.70 * R, 0), V(0.076 * R, 0.67 * R, 0)];
  mesh(g, curveGeo(hp, 0.0125 * R, 18, 6), toon(o.handle));
  // ferrule
  mesh(g, new THREE.CylinderGeometry(0.009 * R, 0.004 * R, 0.075 * R, 8), toon(o.ferrule ?? 0xfff3da), 0, 0.022 * R, 0);
  // little glints/droplets on the vinyl
  if (o.clear) {
    const dm = basic(0xf2fdff);
    for (const d of [[0.045, 0.15, 0.028, 0.0075], [-0.02, 0.23, 0.052, 0.006], [0.03, 0.4, 0.045, 0.0055]]) {
      const sp = mesh(g, new THREE.SphereGeometry(d[3] * R, 6, 5), dm, d[0] * R, d[1] * R, d[2] * R, { order: 8 });
      sp.material.transparent = true; sp.material.opacity = 0.9;
    }
  }
  return g;
}

function buildUmbrellaStand(root, anim) {
  const g = new THREE.Group(); g.name = 'umbrellaStand'; root.add(g);
  const cx = -0.27, cz = 1.18;
  // contact shadow
  blob(root, cx + 0.02, cz + 0.02, 0.72, 0.52, { y: 0.159, opacity: 0.52 });
  // drip tray
  rbox(g, 0.44, 0.052, 0.30, 0.018, toon(0x1d2d40), cx, 0.168, cz);
  rbox(g, 0.37, 0.012, 0.23, 0.008, toon(0x0d1626), cx, 0.194, cz);
  // wet glint in tray
  const glint = mesh(g, new THREE.PlaneGeometry(0.24, 0.035), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.4, depthWrite: false }), cx - 0.02, 0.203, cz + 0.02, { rx: -PI / 2 });
  // frame posts + rails
  const hx = 0.19, hz = 0.125;
  const steelDark = toon(0x243348);
  const brass = toon(0xe7bd72);
  const postGeos = [];
  const topGeos = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    postGeos.push(between(V(cx + sx * hx, 0.19, cz + sz * hz), V(cx + sx * hx, 0.71, cz + sz * hz), 0.0125, 8));
    topGeos.push(xsph(0.019, cx + sx * hx, 0.71, cz + sz * hz, 1, 1, 1, 8));
  }
  for (const y of [0.45]) {
    postGeos.push(between(V(cx - hx, y, cz - hz), V(cx + hx, y, cz - hz), 0.010, 6));
    postGeos.push(between(V(cx - hx, y, cz + hz), V(cx + hx, y, cz + hz), 0.010, 6));
    postGeos.push(between(V(cx - hx, y, cz - hz), V(cx - hx, y, cz + hz), 0.010, 6));
    postGeos.push(between(V(cx + hx, y, cz - hz), V(cx + hx, y, cz + hz), 0.010, 6));
  }
  topGeos.push(between(V(cx - hx, 0.705, cz - hz), V(cx + hx, 0.705, cz - hz), 0.012, 8));
  topGeos.push(between(V(cx - hx, 0.705, cz + hz), V(cx + hx, 0.705, cz + hz), 0.012, 8));
  topGeos.push(between(V(cx - hx, 0.705, cz - hz), V(cx - hx, 0.705, cz + hz), 0.012, 8));
  topGeos.push(between(V(cx + hx, 0.705, cz - hz), V(cx + hx, 0.705, cz + hz), 0.012, 8));
  // little dividers at the top
  for (const dx of [-0.06, 0.0, 0.06]) topGeos.push(between(V(cx + dx, 0.705, cz - hz), V(cx + dx, 0.705, cz + hz), 0.006, 5));
  merge(g, postGeos, steelDark);
  merge(g, topGeos, brass);

  // umbrellas in the stand (5): vinyl, mustard, coral, navy, tiny child's yellow
  const defs = [
    { R: 0.93, x: -0.405, z: 1.15, rz: -0.09, rx: 0.05, clear: true, canopy: 0xe2f7ff, band: 0xff7868, handle: 0xfff0d0, ferrule: 0xffffff, shaft: 0xffffff },
    { R: 0.98, x: -0.345, z: 1.215, rz: -0.04, rx: -0.06, canopy: 0xe8b24a, ribHex: 0xf4cb78, band: 0x6a4a2a, handle: 0x6a4a2a, ferrule: 0xfff3da },
    { R: 1.03, x: -0.275, z: 1.16, rz: 0.035, rx: 0.02, canopy: 0xff7868, ribHex: 0xff9d8c, band: 0xfff0d0, handle: 0xfff0d0, ferrule: 0xe7bd72 },
    { R: 0.99, x: -0.205, z: 1.225, rz: 0.07, rx: -0.045, canopy: 0x2a3a66, ribHex: 0x40559a, band: 0xffd36a, handle: 0xe7bd72, ferrule: 0xfff3da },
    { R: 0.72, x: -0.135, z: 1.155, rz: 0.11, rx: 0.055, canopy: 0xffd35a, ribHex: 0xffea9c, band: 0xff8a6a, handle: 0xfff3da, ferrule: 0xff8a6a, toggle: 0xff8a6a },
  ];
  for (const d of defs) {
    const u = makeUmbrella(d);
    u.position.set(d.x, 0.198, d.z);
    u.rotation.set(d.rx, 0, d.rz);
    g.add(u);
  }
  // one clear umbrella leaning beside the stand (tip on the wet pavement)
  const lean = makeUmbrella({ R: 1.0, clear: true, canopy: 0xe2f7ff, band: 0x8fe6d4, handle: 0xfff0d0, ferrule: 0xffffff, shaft: 0xffffff });
  lean.position.set(0.03, 0.156, 1.36);
  lean.rotation.set(-0.07, 0.2, 0.255);
  g.add(lean);
  blob(root, 0.02, 1.36, 0.36, 0.24, { y: 0.1592, opacity: 0.42 });

  // little brass plaque on the front rail
  const plaqueTex = canvasTexture(320, 88, (c, W, H) => {
    rrect(c, 0, 0, W, H, 24, '#fff3d6', 'rgba(16,20,42,0.92)', 7);
    rrect(c, 7, 7, W - 14, H - 14, 18, null, '#e7bd72', 3);
    txt(c, 'かさ立て', 160, 46, 44, '#2b3a52', { w: 900 });
    drawUmbrella(c, 36, 52, 14, '#ff7868');
    drawUmbrella(c, 286, 52, 14, '#2e9b9a');
  });
  panel(g, plaqueTex, 0.21, 0.058, cx, 0.60, cz + hz + 0.018, { alphaTest: 0.35 });
}

// ─────────────────────────────────────────────────────────────
//  4 · A-FRAME "おでん" SIDEWALK SIGN  (right of the door, by the vending pair)
// ─────────────────────────────────────────────────────────────
function paintAFrame() {
  return canvasTexture(512, 760, (c, W, H) => {
    // paper
    rrect(c, 0, 0, W, H, 26, '#fff5df', 'rgba(16,20,42,0.95)', 10);
    c.save(); roundRect(c, 8, 8, W - 16, H - 16, 22); c.clip();
    // coral header block
    c.fillStyle = '#ff7a63'; c.fillRect(0, 0, W, 214);
    c.fillStyle = '#ffad58'; c.beginPath(); c.moveTo(0, 160); c.quadraticCurveTo(250, 200, 512, 130); c.lineTo(512, 0); c.lineTo(0, 0); c.closePath(); c.fill();
    c.globalAlpha = 0.14; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(460, 20, 110, 0, TAU); c.fill(); c.globalAlpha = 1;
    // steam curls at header corners
    drawSteam(c, 42, 98, 'rgba(255,248,232,0.85)');
    drawSteam(c, 470, 98, 'rgba(255,248,232,0.85)');
    txt(c, 'おでん', 258, 96, 112, 'rgba(90,30,20,0.28)', { w: 900 });
    txt(c, 'おでん', 256, 90, 112, '#fff8e8', { w: 900 });
    txt(c, 'はじめました', 256, 178, 50, '#fff8e8', { w: 700, ls: 2 });
    c.restore();
    // body
    // oden bowl
    c.save();
    c.translate(238, 456);
    // shadow
    c.fillStyle = 'rgba(40,24,20,0.16)'; c.beginPath(); c.ellipse(0, 116, 168, 26, 0, 0, TAU); c.fill();
    // bowl back rim + broth
    c.fillStyle = '#1f4a54'; c.beginPath(); c.ellipse(0, 8, 176, 62, 0, 0, TAU); c.fill();
    c.fillStyle = '#ffd27a'; c.beginPath(); c.ellipse(0, 8, 160, 50, 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.28)'; c.beginPath(); c.ellipse(-40, -8, 92, 24, -0.06, 0, TAU); c.fill();
    // skewer stick
    c.strokeStyle = '#b98a55'; c.lineWidth = 12; c.lineCap = 'round';
    c.beginPath(); c.moveTo(120, -34); c.lineTo(210, -108); c.stroke();
    // konjac triangle
    c.save(); c.translate(16, -40); c.rotate(-0.12);
    c.fillStyle = '#8f8478'; c.beginPath(); c.moveTo(0, -54); c.lineTo(52, 34); c.lineTo(-52, 34); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(16,20,42,0.9)'; c.lineWidth = 7; c.lineJoin = 'round'; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.22)'; c.beginPath(); c.moveTo(-4, -38); c.lineTo(22, 14); c.lineTo(4, 14); c.closePath(); c.fill();
    c.restore();
    // daikon
    c.save(); c.translate(-72, -24);
    circle(c, 0, 0, 52, '#fff0c8', 'rgba(16,20,42,0.9)', 7);
    circle(c, 0, 0, 36, null, '#e9c690', 6);
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); c.ellipse(-16, -18, 18, 9, -0.5, 0, TAU); c.fill();
    c.restore();
    // egg
    c.save(); c.translate(74, -18); c.rotate(0.18);
    c.fillStyle = '#fff5dc'; c.beginPath(); c.ellipse(0, 0, 44, 36, 0, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(16,20,42,0.9)'; c.lineWidth = 7; c.stroke();
    c.fillStyle = '#ffb347'; c.beginPath(); c.ellipse(2, 2, 23, 17, 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.ellipse(-14, -16, 14, 6, -0.4, 0, TAU); c.fill();
    c.restore();
    // chikuwa
    c.save(); c.translate(112, 22); c.rotate(0.5);
    rrect(c, -34, -16, 68, 32, 16, '#dfa15e', 'rgba(16,20,42,0.9)', 7);
    circle(c, -22, 0, 8, '#8a5a30');
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(-12, -10, 34, 6);
    c.restore();
    // bowl front lip
    c.fillStyle = '#ff7868'; c.beginPath(); c.ellipse(0, 28, 178, 58, 0, 0, PI); c.fill();
    c.strokeStyle = 'rgba(16,20,42,0.92)'; c.lineWidth = 8; c.stroke();
    c.fillStyle = '#ff9c84'; c.beginPath(); c.ellipse(0, 34, 150, 38, 0, 0.08, PI - 0.08); c.fill();
    // steam
    drawSteam(c, -72, -106, '#e7b473'); drawSteam(c, 8, -128, '#e7b473'); drawSteam(c, 92, -104, '#e7b473');
    c.restore();
    // price sticker
    c.save(); c.translate(420, 330); c.rotate(0.16);
    circle(c, 0, 0, 62, '#ff6a57', 'rgba(16,20,42,0.92)', 7);
    circle(c, 0, 0, 51, null, 'rgba(255,248,232,0.6)', 3);
    txt(c, '全品', 0, -20, 26, '#fff8e8', { w: 700 });
    txt(c, '70円', 0, 16, 40, '#fff8e8', { w: 900 });
    c.restore();
    // footer copy
    txt(c, 'あつあつ、ほっと一息。', 256, 622, 34, '#4a2c24', { w: 700 });
    rrect(c, 56, 654, 400, 3, 2, 'rgba(74,44,36,0.3)');
    circle(c, 96, 704, 26, '#13414d');
    drawUmbrella(c, 96, 709, 14, '#8fe6d4');
    txt(c, 'あまやどりマート', 132, 698, 34, '#13414d', { align: 'left', w: 900 });
    txt(c, 'AMAYADORI MART  ·  おでん部', 132, 734, 18, '#7a5a44', { align: 'left', w: 700, f: FONT_LATIN, ls: 1 });
  });
}

function buildAFrame(root, anim) {
  const g = new THREE.Group(); g.name = 'aFrame';
  g.position.set(-0.55, SW, 1.90);
  g.rotation.y = 0.26;
  root.add(g);
  blob(root, -0.53, 1.94, 0.78, 0.62, { y: 0.1588, opacity: 0.5, yaw: 0.26 });
  const tex = paintAFrame();
  const wood = toon(0x1f5560);
  const woodDark = toon(0x133842);
  const mkBoard = (z, rx, isFront) => {
    const s = new THREE.Group();
    s.position.set(0, 0.40, z);
    s.rotation.x = rx;
    rbox(s, 0.48, 0.72, 0.03, 0.014, wood, 0, 0, 0);
    rbox(s, 0.50, 0.045, 0.042, 0.012, woodDark, 0, 0.34, 0);   // top rail
    rbox(s, 0.50, 0.045, 0.042, 0.012, woodDark, 0, -0.34, 0);  // bottom rail
    panel(s, tex, 0.43, 0.638, 0, 0.0, 0.0165, { alphaTest: 0.3 });
    g.add(s);
  };
  mkBoard(0.085, -0.155, true);
  mkBoard(-0.085, 0.155, false);
  // hinge bar + rubber feet
  mesh(g, new THREE.CylinderGeometry(0.02, 0.02, 0.46, 8), toon(0xe7bd72), 0, 0.742, 0, { rz: PI / 2 });
  merge(g, [
    xrb(0.09, 0.03, 0.06, 0.012, -0.19, 0.024, 0.135),
    xrb(0.09, 0.03, 0.06, 0.012, 0.19, 0.024, 0.135),
    xrb(0.09, 0.03, 0.06, 0.012, -0.19, 0.024, -0.135),
    xrb(0.09, 0.03, 0.06, 0.012, 0.19, 0.024, -0.135),
  ], toon(0x1a2438));
}

// ─────────────────────────────────────────────────────────────
//  5 · RED POST BOX  (near store's left corner, by the alley mouth)
// ─────────────────────────────────────────────────────────────
function buildPostBox(root, anim) {
  const g = new THREE.Group(); g.name = 'postBox';
  g.position.set(-4.36, SW, 1.58);
  g.rotation.y = 0.16;
  root.add(g);
  blob(root, -4.36, 1.61, 0.78, 0.74, { y: 0.1592, opacity: 0.55 });
  const red = toon(0xe4483f);
  const redDark = toon(0xb1342f);
  const ink = toon(0x1a2438);
  const gold = toon(0xe7bd72);
  // base + body
  cyl(g, 0.215, 0.225, 0.07, ink, 0, 0.035, 0);
  cyl(g, 0.18, 0.188, 0.06, redDark, 0, 0.10, 0);
  cyl(g, 0.176, 0.183, 0.70, red, 0, 0.48, 0);
  // pinline rings
  mesh(g, new THREE.TorusGeometry(0.178, 0.012, 6, 24), redDark, 0, 0.24, 0, { rx: PI / 2 });
  // dome roof
  const dome = mesh(g, new THREE.SphereGeometry(0.19, 20, 10, 0, TAU, 0, PI / 2), red, 0, 0.84, 0);
  dome.scale.set(1, 0.62, 1);
  cyl(g, 0.198, 0.198, 0.045, redDark, 0, 0.845, 0);
  mesh(g, new THREE.TorusGeometry(0.198, 0.012, 6, 24), gold, 0, 0.868, 0, { rx: PI / 2 });
  mesh(g, new THREE.SphereGeometry(0.026, 10, 8), gold, 0, 0.975, 0);
  // slot hood
  rbox(g, 0.25, 0.065, 0.12, 0.028, redDark, 0, 0.745, 0.145);
  rbox(g, 0.19, 0.018, 0.03, 0.008, toon(0x0b0f1e), 0, 0.742, 0.208);
  rbox(g, 0.21, 0.012, 0.02, 0.005, gold, 0, 0.782, 0.205);
  // curved enamel plate
  const plateTex = canvasTexture(384, 420, (c, W, H) => {
    rrect(c, 0, 0, W, H, 30, '#fff5e2', 'rgba(16,20,42,0.95)', 10);
    rrect(c, 12, 12, W - 24, H - 24, 22, null, '#e4483f', 5);
    txt(c, '〒', 192, 96, 118, '#e4483f', { w: 900 });
    txt(c, '郵便ポスト', 192, 190, 50, '#2f2a3a', { w: 900 });
    txt(c, '雨宿り町 三丁目', 192, 246, 29, '#5a4a48', { w: 700 });
    c.fillStyle = 'rgba(47,42,58,0.25)'; c.fillRect(50, 276, W - 100, 3);
    txt(c, '取集時刻', 192, 306, 24, '#e4483f', { w: 900, ls: 3 });
    txt(c, '10:00  /  15:00', 192, 344, 32, '#2f2a3a', { w: 900, f: FONT_LATIN, ls: 1 });
    txt(c, '雨の日も、お手紙を。', 192, 392, 22, '#8a6a55', { w: 700 });
  });
  const plateGeo = new THREE.CylinderGeometry(0.183, 0.183, 0.25, 14, 1, true, -0.5, 1.0);
  const plate = new THREE.Mesh(plateGeo, new THREE.MeshBasicMaterial({ map: plateTex, alphaTest: 0.3 }));
  plate.position.set(0, 0.53, 0);
  g.add(plate);
}

// ─────────────────────────────────────────────────────────────
//  6 · MAMA-CHARI BICYCLE  (front sidewalk left of the entrance)
//      world ≈ (-2.95, 0.14, 2.02) · yaw -0.28 · lean 0.055 · top ≈ y 1.26
// ─────────────────────────────────────────────────────────────
function paintBikeBag() {
  return canvasTexture(256, 320, (c, W, H) => {
    rrect(c, 0, 0, W, H, 16, '#fff3da', 'rgba(16,20,42,0.9)', 8);
    c.fillStyle = '#ff7868'; c.fillRect(12, 12, W - 24, 46);
    c.fillStyle = '#2e9b9a'; c.fillRect(12, 252, W - 24, 56);
    circle(c, 128, 116, 40, '#ffe3bd', '#2e9b9a', 6);
    drawUmbrella(c, 128, 122, 22, '#2e9b9a');
    txt(c, 'あまやどり', 128, 186, 38, '#2e3a4c', { w: 900 });
    txt(c, 'マート', 128, 226, 36, '#ff6a57', { w: 900 });
    txt(c, 'おみやげ', 128, 282, 26, '#fff8e8', { w: 700, ls: 4 });
  });
}

function paintBikeDecal() {
  return canvasTexture(320, 88, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    circle(c, 42, 44, 34, '#ff7868');
    drawUmbrella(c, 42, 49, 19, '#fff8e8');
    txt(c, 'あまやどりマート', 88, 37, 34, '#1f6a6a', { align: 'left', w: 900 });
    txt(c, 'AMAYADORI MART', 90, 68, 15, '#1f6a6a', { align: 'left', w: 900, f: FONT_LATIN, ls: 2 });
  });
}

function buildBike(root, anim) {
  const g = new THREE.Group();
  g.name = 'bicycle';
  g.position.set(-2.95, SW, 2.02);
  g.rotation.order = 'YXZ';
  g.rotation.y = -0.28;
  g.rotation.x = 0.055;
  root.add(g);
  blob(root, -2.95, 2.05, 1.82, 0.64, { y: 0.1578, opacity: 0.6, yaw: -0.28 });
  blob(root, -3.46, 2.27, 0.52, 0.3, { y: 0.1584, opacity: 0.34, yaw: -0.28 });

  const teal = toon(0x2f8f90);
  const tealDeep = toon(0x267c80);
  const cream = toon(0xfff0d2);
  const ink = toon(0x2a3440);
  const steel = toon(0xdbe3ee);
  const gold = toon(0xe7bd72);
  const coral = toon(0xff7868);
  const brown = toon(0x8a5a3c);
  const brownDark = toon(0x5f3c2b);
  const wire = toon(0xe8d4a6);
  const paperMat = toon(0xfff1d4);
  const redGlow = glow(0xff5a4a, 1.3);
  const lampGlow = glow(0xffe2a0, 1.6);
  const mirrorGlass = basic(0xc4eaff);

  // geometry buckets (merged per material → ~12 draw calls for the whole bike)
  const G = { teal: [], tealDeep: [], cream: [], ink: [], steel: [], gold: [], coral: [], brown: [], brownDark: [], wire: [], paper: [], red: [], lamp: [], rimWarm: [] };
  const WY = 0.33;
  const BB = V(-0.08, 0.36, 0);

  // ── wheels ───────────────────────────────────────────────
  for (const wx of [-0.52, 0.52]) {
    G.ink.push(xtor(0.30, 0.03, wx, WY, 0, 0, 0, 0, 10));            // tyre
    G.cream.push(xtor(0.273, 0.013, wx, WY, 0, 0, 0, 0, 6));         // cream rim
    G.steel.push(xcyl(0.036, 0.036, 0.11, wx, WY, 0, PI / 2, 0, 0, 12)); // hub
    G.gold.push(xcyl(0.022, 0.022, 0.13, wx, WY, 0, PI / 2, 0, 0, 8));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + 0.13;
      const zoff = i % 2 === 0 ? 0.03 : -0.03;
      G.steel.push(between(V(wx + Math.cos(a) * 0.036, WY + Math.sin(a) * 0.036, zoff), V(wx + Math.cos(a + 0.24) * 0.264, WY + Math.sin(a + 0.24) * 0.264, 0), 0.0038, 4));
    }
    // little amber spoke reflector (front wheel, +z side)
    if (wx > 0) G.coral.push(xrb(0.055, 0.028, 0.016, 0.008, wx - 0.10, WY + 0.13, 0.035, 0, 0, 0.9));
    // subtle warm rim-light arc on the camera-side tyre shoulder (reads against the dark glazing)
    G.rimWarm.push(xtor(0.316, 0.0105, wx, WY, 0.019, 0, 0, 0.66, 5, 1.95));
  }

  // ── fenders + stays ──────────────────────────────────────
  G.cream.push(xtor(0.352, 0.026, -0.52, WY, 0, 0, 0, -0.10, 8, 3.35)); // rear fender
  G.cream.push(xtor(0.352, 0.026, 0.52, WY, 0, 0, 0, 0.28, 8, 2.45));   // front fender
  for (const s of [-1, 1]) {
    for (const a of [-0.04, 3.12]) G.steel.push(between(V(-0.52, WY, s * 0.06), V(-0.52 + Math.cos(a) * 0.352, WY + Math.sin(a) * 0.352, s * 0.045), 0.0065, 4));
    for (const a of [0.34, 2.7]) G.steel.push(between(V(0.52, WY, s * 0.06), V(0.52 + Math.cos(a) * 0.352, WY + Math.sin(a) * 0.352, s * 0.045), 0.0065, 4));
  }
  // rear mudflap
  G.cream.push(xrb(0.022, 0.115, 0.075, 0.01, -0.876, 0.255, 0));

  // ── step-through frame ───────────────────────────────────
  G.cream.push(between(V(0.405, 0.64, 0), V(0.446, 0.865, 0), 0.034, 10));                 // head tube
  G.tealDeep.push(xcyl(0.039, 0.039, 0.028, 0.409, 0.66, 0, 0, 0, -0.18, 10));
  G.tealDeep.push(xcyl(0.039, 0.039, 0.028, 0.442, 0.85, 0, 0, 0, -0.18, 10));
  G.gold.push(xcyl(0.02, 0.02, 0.014, 0.432, 0.775, 0.032, PI / 2, 0, 0, 10));              // head badge
  // lower swoop tube
  G.teal.push(curveGeo([V(0.412, 0.67, 0), V(0.39, 0.55, 0), V(0.30, 0.43, 0), V(0.14, 0.37, 0), V(0.0, 0.36, 0), V(-0.08, 0.36, 0)], 0.033, 26, 8));
  // upper swoop tube
  G.teal.push(curveGeo([V(0.432, 0.835, 0), V(0.36, 0.735, 0), V(0.24, 0.64, 0), V(0.08, 0.585, 0), V(-0.06, 0.598, 0), V(-0.155, 0.655, 0)], 0.024, 24, 7));
  // seat tube + post
  G.teal.push(between(V(-0.08, 0.36, 0), V(-0.185, 0.80, 0), 0.028, 8));
  G.steel.push(between(V(-0.185, 0.80, 0), V(-0.215, 0.92, 0), 0.016, 8));
  G.gold.push(xcyl(0.023, 0.023, 0.026, -0.186, 0.80, 0, 0, 0, 0.18, 8));
  // rear triangle
  for (const s of [-1, 1]) {
    G.teal.push(between(V(-0.17, 0.75, s * 0.05), V(-0.52, WY, s * 0.062), 0.015, 6));
    G.teal.push(between(V(-0.08, 0.36, s * 0.055), V(-0.52, WY, s * 0.062), 0.017, 6));
  }
  // fork blades + crown
  for (const s of [-1, 1]) {
    G.cream.push(curveGeo([V(0.44, 0.80, s * 0.05), V(0.465, 0.69, s * 0.056), V(0.50, 0.53, s * 0.06), V(0.52, 0.38, s * 0.062), V(0.52, WY, s * 0.062)], 0.02, 16, 6));
  }
  G.tealDeep.push(xrb(0.075, 0.05, 0.145, 0.022, 0.443, 0.80, 0));
  // bottom bracket shell
  G.tealDeep.push(xcyl(0.046, 0.046, 0.135, -0.08, 0.36, 0, PI / 2, 0, 0, 12));

  // ── drivetrain: chain guard, cranks, pedals ──────────────
  G.cream.push(xrb(0.62, 0.16, 0.03, 0.075, -0.235, 0.365, 0.092));
  G.cream.push(xrb(0.20, 0.095, 0.028, 0.045, -0.515, 0.34, 0.092));
  G.cream.push(xcyl(0.089, 0.089, 0.03, -0.08, 0.36, 0.094, PI / 2, 0, 0, 18));
  G.coral.push(xrb(0.46, 0.03, 0.032, 0.015, -0.22, 0.414, 0.093));
  G.steel.push(curveGeo([V(-0.08, 0.36, 0.115), V(-0.03, 0.33, 0.135), V(0.015, 0.295, 0.152)], 0.012, 8, 6));
  G.ink.push(xrb(0.10, 0.028, 0.075, 0.012, 0.022, 0.285, 0.158));
  G.coral.push(xrb(0.05, 0.016, 0.012, 0.008, 0.022, 0.285, 0.20));
  G.steel.push(curveGeo([V(-0.08, 0.36, -0.115), V(-0.13, 0.395, -0.135), V(-0.175, 0.425, -0.152)], 0.012, 8, 6));
  G.ink.push(xrb(0.10, 0.028, 0.075, 0.012, -0.18, 0.435, -0.158));
  // far-side chainring
  G.steel.push(xcyl(0.084, 0.084, 0.01, -0.08, 0.36, -0.085, PI / 2, 0, 0, 18));

  // ── saddle ───────────────────────────────────────────────
  G.brown.push(xrb(0.235, 0.064, 0.175, 0.032, -0.265, 0.945, 0));
  G.brown.push(xrb(0.16, 0.052, 0.075, 0.026, -0.115, 0.945, 0));
  G.brownDark.push(xrb(0.20, 0.014, 0.145, 0.007, -0.268, 0.974, 0));
  G.steel.push(xcyl(0.019, 0.019, 0.05, -0.325, 0.903, 0.052, 0, 0, 0, 8));
  G.steel.push(xcyl(0.019, 0.019, 0.05, -0.325, 0.903, -0.052, 0, 0, 0, 8));
  G.steel.push(xcyl(0.026, 0.026, 0.028, -0.213, 0.915, 0, 0, 0, 0.18, 8));

  // ── handlebar, grips, levers, bell, mirror ───────────────
  G.steel.push(between(V(0.446, 0.865, 0), V(0.425, 1.0, 0), 0.019, 8));
  G.tealDeep.push(xcyl(0.037, 0.037, 0.034, 0.442, 0.862, 0, 0, 0, -0.18, 10));
  G.steel.push(curveGeo([V(0.29, 0.972, -0.275), V(0.375, 0.992, -0.245), V(0.42, 0.998, -0.12), V(0.432, 1.0, 0), V(0.42, 0.998, 0.12), V(0.375, 0.992, 0.245), V(0.29, 0.972, 0.275)], 0.015, 28, 6));
  for (const s of [-1, 1]) {
    G.cream.push(between(V(0.374, 0.992, s * 0.235), V(0.272, 0.967, s * 0.282), 0.0235, 8));
    G.coral.push(xsph(0.023, 0.263, 0.965, s * 0.286, 1, 1, 1, 8));
    G.steel.push(curveGeo([V(0.39, 0.988, s * 0.225), V(0.408, 0.955, s * 0.238), V(0.385, 0.93, s * 0.248), V(0.35, 0.925, s * 0.252)], 0.007, 10, 4));
    G.ink.push(curveGeo([V(0.39, 0.988, s * 0.222), V(0.468, 0.93, s * 0.19), V(0.505, 0.84, s * 0.10), V(0.48, 0.785, s * 0.055)], 0.0055, 16, 4));
  }
  // bell
  G.gold.push(xsph(0.034, 0.405, 1.03, 0.135, 1, 0.82, 1, 10));
  G.steel.push(xcyl(0.017, 0.019, 0.014, 0.405, 1.004, 0.135, 0, 0, 0, 8));
  G.steel.push(xrb(0.045, 0.012, 0.014, 0.005, 0.436, 1.018, 0.15));
  // mirror on +z side
  G.steel.push(between(V(0.41, 0.998, 0.17), V(0.395, 1.045, 0.30), 0.008, 5));
  G.gold.push(xtor(0.044, 0.008, 0.395, 1.055, 0.305, -0.25, 0.45, 0, 6, TAU));

  // ── front wire basket ────────────────────────────────────
  const BX = 0.665;
  const topLoop = rectLoop(BX, 0.865, 0, 0.185, 0.19, 0.045, 4);
  const botLoop = rectLoop(BX, 0.665, 0, 0.15, 0.155, 0.035, 4);
  G.wire.push(curveGeo(topLoop, 0.0085, 52, 5, true));
  G.wire.push(curveGeo(botLoop, 0.0075, 44, 5, true));
  G.wire.push(curveGeo(rectLoop(BX, 0.775, 0, 0.172, 0.178, 0.042, 4), 0.0055, 48, 4, true));
  for (let i = 0; i < topLoop.length; i += 2) G.wire.push(between(topLoop[i], botLoop[i], 0.0052, 4));
  // basket brackets to stem + fork
  G.steel.push(between(V(0.52, 0.845, 0.115), V(0.43, 0.975, 0.06), 0.008, 5));
  G.steel.push(between(V(0.52, 0.845, -0.115), V(0.44, 0.965, -0.05), 0.008, 5));
  G.steel.push(between(V(0.585, 0.67, 0.11), V(0.522, 0.36, 0.07), 0.0065, 4));
  G.steel.push(between(V(0.585, 0.67, -0.11), V(0.522, 0.36, -0.07), 0.0065, 4));

  // ── rear rack + wrapped parcel + reflector ───────────────
  G.steel.push(xrb(0.42, 0.022, 0.25, 0.012, -0.60, 0.73, 0));
  for (const s of [-1, 1]) {
    G.steel.push(between(V(-0.80, 0.74, s * 0.117), V(-0.40, 0.74, s * 0.117), 0.011, 6));
    G.steel.push(between(V(-0.52, WY, s * 0.066), V(-0.445, 0.73, s * 0.112), 0.009, 5));
    G.steel.push(between(V(-0.52, WY, s * 0.066), V(-0.775, 0.73, s * 0.112), 0.009, 5));
  }
  G.steel.push(between(V(-0.79, 0.74, -0.115), V(-0.79, 0.74, 0.115), 0.009, 5));
  G.steel.push(between(V(-0.41, 0.74, -0.115), V(-0.41, 0.74, 0.115), 0.009, 5));
  // parcel (wrapped box with coral twine)
  const pR = 0.09;
  G.paper.push(xrb(0.27, 0.15, 0.20, 0.028, -0.60, 0.817, 0, 0, 0.10, 0));
  G.coral.push(xrb(0.273, 0.155, 0.036, 0.012, -0.60, 0.817, 0, 0, 0.10, 0));
  G.coral.push(xrb(0.036, 0.155, 0.203, 0.012, -0.60, 0.817, 0, 0, 0.10, 0));
  G.coral.push(xsph(0.032, -0.60, 0.899, 0.01, 1, 0.55, 1, 8));
  G.coral.push(xsph(0.026, -0.64, 0.90, 0.01, 1, 0.55, 1, 8));
  G.coral.push(xsph(0.026, -0.56, 0.90, 0.01, 1, 0.55, 1, 8));
  // rear reflector on fender end
  G.red.push(xrb(0.028, 0.065, 0.085, 0.012, -0.888, 0.325, 0));

  // ── kickstand ────────────────────────────────────────────
  G.steel.push(between(V(-0.30, 0.31, 0.072), V(-0.255, 0.012, 0.235), 0.011, 6));
  G.ink.push(xrb(0.06, 0.018, 0.045, 0.008, -0.252, 0.012, 0.244));

  // ── merge buckets ────────────────────────────────────────
  merge(g, G.teal, teal, { name: 'bike_frame' });
  merge(g, G.tealDeep, tealDeep);
  merge(g, G.cream, cream);
  merge(g, G.ink, ink);
  merge(g, G.steel, steel);
  merge(g, G.gold, gold);
  merge(g, G.coral, coral);
  merge(g, G.brown, brown);
  merge(g, G.brownDark, brownDark);
  merge(g, G.wire, wire);
  merge(g, G.paper, paperMat);
  merge(g, G.red, redGlow);
  merge(g, G.lamp, lampGlow);
  merge(g, G.rimWarm, basic(0xffd9a8));

  // mirror glass
  mesh(g, new THREE.CircleGeometry(0.037, 18), mirrorGlass, 0.392, 1.052, 0.302, { rx: -0.25, ry: 0.45 });
  // front dynamo lamp (housing + glowing lens)
  const lampMat = toon(0xfff0d2);
  mesh(g, new THREE.CylinderGeometry(0.034, 0.03, 0.07, 12), lampMat, 0.468, 0.632, 0.105, { rz: PI / 2 });
  mesh(g, new THREE.CylinderGeometry(0.03, 0.03, 0.012, 12), toon(0xe7bd72), 0.505, 0.632, 0.105, { rz: PI / 2 });
  mesh(g, new THREE.CircleGeometry(0.025, 14), lampGlow, 0.512, 0.632, 0.105, { ry: PI / 2 });

  // chain-guard brand decal
  panel(g, paintBikeDecal(), 0.28, 0.077, -0.25, 0.345, 0.1085, { alphaTest: 0.35 });

  // ── basket cargo: paper bag + folded clear umbrella ──────
  const bag = new THREE.Group();
  bag.position.set(0.632, 0.79, -0.075);
  bag.rotation.set(0.06, 0.16, -0.05);
  rbox(bag, 0.135, 0.21, 0.10, 0.017, paperMat, 0, 0, 0);
  panel(bag, paintBikeBag(), 0.105, 0.135, 0, 0.005, 0.0525, { alphaTest: 0.3 });
  mesh(bag, curveGeo([V(-0.04, 0.102, 0.012), V(-0.036, 0.15, 0.012), V(0, 0.168, 0.012), V(0.036, 0.15, 0.012), V(0.04, 0.102, 0.012)], 0.0055, 14, 5), toon(0xc79a6a));
  mesh(bag, curveGeo([V(-0.04, 0.102, -0.02), V(-0.036, 0.15, -0.02), V(0, 0.168, -0.02), V(0.036, 0.15, -0.02), V(0.04, 0.102, -0.02)], 0.0055, 14, 5), toon(0xc79a6a));
  g.add(bag);

  const folded = makeUmbrella({ R: 0.62, clear: true, canopy: 0xe2f7ff, band: 0x8fe6d4, handle: 0xfff0d0, ferrule: 0xffffff, shaft: 0xffffff });
  folded.position.set(0.675, 0.70, 0.085);
  folded.rotation.set(0.24, 0.2, -0.5);
  g.add(folded);

  // tiny blink-free reflective glint on the bell (static, warm)
  // (kept static for calm motion; bike stays still — no pedaling in the rain)
}

// ─────────────────────────────────────────────────────────────
//  7 · GUARDRAILS (cream pipe rails: front curb z≈3.15, right curb x≈3.70)
// ─────────────────────────────────────────────────────────────
function buildGuardrails(root, anim) {
  const g = new THREE.Group(); g.name = 'guardrails'; root.add(g);
  const white = toon(0xfff2dc);
  const ink = toon(0x1c263c);
  const amber = glow(0xffb04a, 1.15);
  const pipes = [], posts = [], caps = [], refl = [];
  function railRun(axis, fixed, from, to, postList) {
    for (const p of postList) {
      const x = axis === 'x' ? p : fixed, z = axis === 'x' ? fixed : p;
      posts.push(xcyl(0.034, 0.042, 0.72, x, SW + 0.36, z, 0, 0, 0, 10));
      posts.push(xsph(0.044, x, SW + 0.73, z, 1, 0.72, 1, 10));
      posts.push(xcyl(0.038, 0.038, 0.03, x, SW + 0.70, z, 0, 0, 0, 10));
      caps.push(xcyl(0.05, 0.058, 0.04, x, SW + 0.02, z, 0, 0, 0, 10));
      if (axis === 'x') {
        caps.push(xcyl(0.034, 0.034, 0.018, x, SW + 0.54, z + 0.036, PI / 2, 0, 0, 10));
        refl.push(xcyl(0.024, 0.024, 0.012, x, SW + 0.54, z + 0.048, PI / 2, 0, 0, 10));
      } else {
        caps.push(xcyl(0.034, 0.034, 0.018, x + 0.036, SW + 0.54, z, 0, 0, PI / 2, 10));
        refl.push(xcyl(0.024, 0.024, 0.012, x + 0.048, SW + 0.54, z, 0, 0, PI / 2, 10));
      }
    }
    for (const y of [SW + 0.66, SW + 0.40]) {
      const a = axis === 'x' ? V(from - 0.07, y, fixed) : V(fixed, y, from - 0.07);
      const b = axis === 'x' ? V(to + 0.07, y, fixed) : V(fixed, y, to + 0.07);
      pipes.push(between(a, b, 0.028, 10));
      caps.push(xsph(0.036, a.x, a.y, a.z, 1, 1, 1, 8));
      caps.push(xsph(0.036, b.x, b.y, b.z, 1, 1, 1, 8));
    }
  }
  // front curb z=3.15: two runs with an access gap at the parking-bay division
  railRun('x', 3.15, -6.82, -4.42, [-6.82, -6.02, -5.22, -4.42]);
  railRun('x', 3.15, -3.86, -2.25, [-3.86, -3.06, -2.25]);
  // right curb x=3.70: z -4.58 .. 0.40 (leaves vending/lamp/crosswalk clear)
  railRun('z', 3.70, -4.58, 0.40, [-4.58, -3.75, -2.92, -2.09, -1.26, -0.43, 0.40]);
  merge(g, pipes, white, { name: 'rail_pipes' });
  merge(g, posts, white);
  merge(g, caps, ink);
  merge(g, refl, amber);
  // soft contact shadows under the two rails
  blob(root, -4.52, 3.17, 4.6, 0.34, { y: 0.158, opacity: 0.34 });
  blob(root, -3.05, 3.17, 2.0, 0.34, { y: 0.1582, opacity: 0.32 });
  blob(root, 3.72, -2.1, 0.32, 5.4, { y: 0.158, opacity: 0.32 });
}

// ─────────────────────────────────────────────────────────────
//  8 · CORNER STREET LAMP  (pole at 3.42, 2.80 · gooseneck head ≈ 3.66, 4.32, 3.02)
// ─────────────────────────────────────────────────────────────
function paintEnamelPlate(lines, bg, fg, accent) {
  return canvasTexture(512, 192, (c, W, H) => {
    rrect(c, 0, 0, W, H, 26, bg, 'rgba(16,20,42,0.95)', 11);
    rrect(c, 11, 11, W - 22, H - 22, 18, null, accent, 5);
    txt(c, lines[0], 256, 80, lines[2] || 62, fg, { w: 900, ls: 2 });
    txt(c, lines[1], 256, 140, 25, accent, { w: 700, f: FONT_LATIN, ls: 3 });
  });
}

function paintLampArrowSign() {
  return canvasTexture(512, 200, (c, W, H) => {
    rrect(c, 0, 0, W, H, 26, '#fff3d8', 'rgba(16,20,42,0.95)', 10);
    rrect(c, 9, 9, W - 18, H - 18, 18, null, '#ffb15c', 4);
    // hand-painted coral arrow pointing toward the store (left)
    c.fillStyle = '#ff6a57';
    c.beginPath(); c.moveTo(36, 100); c.lineTo(88, 56); c.lineTo(88, 82); c.lineTo(146, 82); c.lineTo(146, 118); c.lineTo(88, 118); c.lineTo(88, 144); c.closePath(); c.fill();
    fitTxt(c, 'あまやどりマート', 330, 80, 330, 52, '#12424f', { w: 900 });
    fitTxt(c, 'この角を左へ  ·  24時間営業', 330, 140, 330, 31, '#8a5a3c', { w: 700 });
  });
}

function buildStreetLamp(root, anim) {
  // Lead fix: base sits in the clean gap between door (right edge px 852) and vending A (left edge px 866)
  // at world (2.80, 3.14); the long gooseneck reaches over to the corner with the shade at (3.62, 4.40, 3.02).
  const g = new THREE.Group(); g.name = 'streetLamp'; g.position.set(0, 0, 0); root.add(g);
  const PX = 2.80, PZ = 3.14;
  const deepTeal = toon(0x17344a);
  const teal = toon(0x2a5068);
  const brass = toon(0xe7bd72);
  const brassDark = toon(0xb98c4d);
  const ink = toon(0x172236);
  blob(root, PX + 0.04, PZ + 0.04, 0.92, 0.86, { y: 0.1576, opacity: 0.56 });

  // octagonal stone plinth + brass collar
  mesh(g, new THREE.CylinderGeometry(0.195, 0.235, 0.105, 8), toon(0x22384a), PX, SW + 0.0525, PZ);
  mesh(g, new THREE.CylinderGeometry(0.165, 0.195, 0.075, 8), toon(0x2d4b5d), PX, SW + 0.1425, PZ);
  mesh(g, new THREE.TorusGeometry(0.15, 0.016, 6, 22), brass, PX, SW + 0.185, PZ, { rx: PI / 2 });
  // pedestal (fluted lower column) + upper pole
  mesh(g, new THREE.CylinderGeometry(0.07, 0.10, 0.92, 10), deepTeal, PX, SW + 0.18 + 0.46, PZ);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    mesh(g, new THREE.CylinderGeometry(0.008, 0.008, 0.84, 5), teal, PX + Math.cos(a) * 0.082, SW + 0.18 + 0.46, PZ + Math.sin(a) * 0.082);
  }
  mesh(g, new THREE.CylinderGeometry(0.075, 0.085, 0.07, 12), brass, PX, SW + 1.13, PZ);
  mesh(g, new THREE.CylinderGeometry(0.046, 0.062, 2.42, 12), deepTeal, PX, SW + 1.17 + 1.21, PZ);
  mesh(g, new THREE.CylinderGeometry(0.054, 0.058, 0.045, 12), brass, PX, SW + 2.42, PZ);
  mesh(g, new THREE.CylinderGeometry(0.05, 0.053, 0.04, 12), brass, PX, SW + 3.56, PZ);

  // gooseneck arm (world coords) + brass brace scroll
  const arm = curveGeo([V(2.80, 3.72, 3.14), V(2.80, 3.98, 3.14), V(2.90, 4.20, 3.12), V(3.12, 4.36, 3.08), V(3.42, 4.44, 3.04), V(3.62, 4.41, 3.02)], 0.036, 34, 8);
  mesh(g, arm, deepTeal);
  mesh(g, curveGeo([V(2.80, 3.86, 3.14), V(2.96, 3.96, 3.11), V(3.20, 4.12, 3.07), V(3.38, 4.28, 3.04)], 0.016, 22, 6), brass);
  mesh(g, new THREE.TorusGeometry(0.055, 0.016, 6, 18, PI * 1.5), brass, 3.12, 4.06, 3.08, { rz: 0.5, ry: 0.55 });
  mesh(g, new THREE.SphereGeometry(0.045, 10, 8), brass, 3.62, 4.445, 3.02);
  // little finial above the bend
  mesh(g, new THREE.ConeGeometry(0.028, 0.12, 8), brass, 3.10, 4.49, 3.08);

  // lantern shade (lathe) + glowing inner lining + bulb + brass rim
  const outerPts = [[0.034, 0], [0.075, -0.024], [0.13, -0.07], [0.20, -0.15], [0.255, -0.24], [0.295, -0.33]].map((p) => new THREE.Vector2(p[0], p[1]));
  const shade = mesh(g, new THREE.LatheGeometry(outerPts, 22), new THREE.MeshToonMaterial({ color: 0x16404d, side: THREE.DoubleSide }), 3.62, 4.40, 3.02);
  const innerPts = [[0.03, -0.045], [0.11, -0.085], [0.185, -0.155], [0.245, -0.245], [0.27, -0.305]].map((p) => new THREE.Vector2(p[0], p[1]));
  mesh(g, new THREE.LatheGeometry(innerPts, 18), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd89a).multiplyScalar(1.5), side: THREE.DoubleSide, toneMapped: false }), 3.62, 4.40, 3.02);
  mesh(g, new THREE.TorusGeometry(0.295, 0.026, 7, 30), brass, 3.62, 4.07, 3.02, { rx: PI / 2 });
  mesh(g, new THREE.SphereGeometry(0.085, 14, 10), glow(0xffe8bc, 2.6), 3.62, 4.115, 3.02);
  mesh(g, new THREE.CylinderGeometry(0.036, 0.05, 0.055, 10), brass, 3.62, 4.405, 3.02);
  // little drop finial under the bulb
  mesh(g, new THREE.SphereGeometry(0.022, 8, 6), brass, 3.62, 4.065, 3.02);

  // halo sprites + warm light + pavement pools
  const halo1 = addGlowSprite(root, 0xffc88c, 4.3, 3.56, 4.04, 3.12, 0.38);
  const halo2 = addGlowSprite(root, 0xfff0d2, 1.8, 3.56, 4.12, 3.16, 0.60);
  halo1.material.depthTest = true; halo2.material.depthTest = true;
  const light = new THREE.PointLight(0xffc27a, 5.6, 11.5, 2);
  light.position.set(3.05, 3.5, 3.36);
  root.add(light);
  poolQuad(root, 3.02, 3.04, 5.0, 3.6, 0xffc27a, 0.33, 0.1642);
  poolQuad(root, 3.62, 4.08, 3.2, 2.3, 0xffb96e, 0.22, 0.0565);

  // blue enamel street-name plate + hand-painted direction board
  const streetTex = paintEnamelPlate(['雨宿り町 三丁目', 'AMAYADORI-CHO 3-CHOME'], '#1e4f8f', '#fff8e8', '#cfe8ff');
  const pg = new THREE.Group(); pg.position.set(2.93, 3.38, 3.215); pg.rotation.y = 0.14; g.add(pg);
  rbox(pg, 0.43, 0.175, 0.028, 0.012, ink, 0, 0, -0.012);
  panel(pg, streetTex, 0.40, 0.15, 0, 0, 0.004, { alphaTest: 0.3 });
  rbox(pg, 0.06, 0.05, 0.04, 0.01, brassDark, 0, 0, -0.03);
  rbox(pg, 0.20, 0.035, 0.035, 0.01, brassDark, -0.14, 0, -0.05);
  const arrowTex = paintLampArrowSign();
  const ag = new THREE.Group(); ag.position.set(2.93, 3.03, 3.22); ag.rotation.set(0, 0.16, -0.04); g.add(ag);
  rbox(ag, 0.50, 0.205, 0.032, 0.014, toon(0x5d4035), 0, 0, -0.012);
  panel(ag, arrowTex, 0.47, 0.18, 0, 0, 0.007, { alphaTest: 0.3 });
  rbox(ag, 0.07, 0.05, 0.045, 0.01, brassDark, 0, 0.055, -0.035);
  rbox(ag, 0.07, 0.05, 0.045, 0.01, brassDark, 0, -0.055, -0.035);
  rbox(ag, 0.20, 0.035, 0.035, 0.01, brassDark, -0.14, 0, -0.055);

  anim.push((t) => {
    const f = 0.93 + 0.05 * Math.sin(t * 1.3) + 0.02 * Math.sin(t * 5.7 + 1.2);
    light.intensity = 5.6 * f;
    halo1.material.opacity = 0.40 * f;
    halo2.material.opacity = 0.6 * f;
  });
}

// ─────────────────────────────────────────────────────────────
//  9 · ROADSIDE SIGNS  (止まれ + 通学路 post, 30 speed disc, green utility box)
// ─────────────────────────────────────────────────────────────
function paintStopSign(back) {
  return canvasTexture(512, 512, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    const tri = () => { c.beginPath(); c.moveTo(256, 52); c.lineTo(478, 438); c.lineTo(34, 438); c.closePath(); };
    c.lineJoin = 'round';
    if (back) {
      tri(); c.fillStyle = '#8b95a8'; c.fill();
      c.strokeStyle = 'rgba(16,20,42,0.95)'; c.lineWidth = 16; c.stroke();
      c.fillStyle = '#5c667c'; c.fillRect(236, 110, 40, 300);
      return;
    }
    // ink border, cream rim, vermilion face
    tri(); c.fillStyle = '#e63c3e'; c.fill();
    tri(); c.strokeStyle = 'rgba(16,20,42,0.96)'; c.lineWidth = 34; c.stroke();
    tri(); c.strokeStyle = '#fff8ea'; c.lineWidth = 18; c.stroke();
    tri(); c.strokeStyle = 'rgba(16,20,42,0.85)'; c.lineWidth = 5; c.stroke();
    txt(c, '止まれ', 256, 326, 102, '#fff8ea', { w: 900 });
    txt(c, 'STOP', 256, 404, 28, 'rgba(255,248,234,0.92)', { w: 900, f: FONT_LATIN, ls: 6 });
  });
}

function paintSchoolSign() {
  return canvasTexture(384, 384, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    const diamond = () => { c.save(); c.translate(192, 192); c.rotate(PI / 4); roundRect(c, -122, -122, 244, 244, 26); c.restore(); };
    c.save(); c.shadowColor = 'rgba(10,12,24,0.4)'; c.shadowBlur = 12; c.shadowOffsetY = 6; diamond(); c.fillStyle = '#ffd23f'; c.fill(); c.restore();
    c.lineJoin = 'round';
    diamond(); c.strokeStyle = 'rgba(16,20,42,0.96)'; c.lineWidth = 22; c.stroke();
    diamond(); c.strokeStyle = '#fff8ea'; c.lineWidth = 7; c.stroke();
    txt(c, '通学路', 192, 178, 84, '#26232e', { w: 900 });
    txt(c, 'SCHOOL ZONE', 192, 240, 23, '#5a4a2a', { w: 900, f: FONT_LATIN, ls: 2 });
  });
}

function paintSpeedSign() {
  return canvasTexture(384, 384, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    circle(c, 192, 192, 178, '#e63c3e', 'rgba(16,20,42,0.96)', 16);
    circle(c, 192, 192, 146, '#fff8ea', 'rgba(16,20,42,0.8)', 5);
    txt(c, '30', 192, 178, 170, '#1e4f9a', { w: 900, f: FONT_LATIN });
    txt(c, '制限速度', 192, 282, 30, '#1e4f9a', { w: 700, ls: 4 });
  });
}

function paintUtilityDoor() {
  return canvasTexture(384, 540, (c, W, H) => {
    rrect(c, 0, 0, W, H, 26, '#2f6255', 'rgba(16,20,42,0.95)', 11);
    rrect(c, 16, 16, W - 32, H - 32, 18, '#3a7062', 'rgba(16,20,42,0.65)', 5);
    // door seam + handle
    rrect(c, 34, 40, W - 68, H - 170, 10, '#33695b', 'rgba(12,26,26,0.7)', 4);
    rrect(c, W - 74, 226, 20, 62, 8, '#e7bd72', 'rgba(16,20,42,0.9)', 4);
    // louvres
    for (let i = 0; i < 5; i++) rrect(c, 58, 330 + i * 22, W - 116, 10, 5, '#1c3f38', 'rgba(8,18,18,0.8)', 2);
    // warning plate
    rrect(c, 62, 58, 260, 104, 12, '#fff3d2', 'rgba(16,20,42,0.95)', 6);
    c.fillStyle = '#ffd23f'; c.beginPath(); c.moveTo(104, 84); c.lineTo(136, 140); c.lineTo(72, 140); c.closePath(); c.fill();
    c.strokeStyle = '#26232e'; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
    txt(c, '!', 104, 124, 38, '#26232e', { w: 900, f: FONT_LATIN });
    txt(c, '高圧注意', 234, 96, 42, '#b23a2e', { w: 900 });
    txt(c, '雨宿り町 配電', 234, 138, 22, '#4a3a30', { w: 700 });
    txt(c, 'AMAYADORI ELECTRIC', 192, 206, 22, '#ffe9c2', { w: 900, f: FONT_LATIN, ls: 2 });
    txt(c, '雨宿り町 三丁目 3-14', 192, 498, 24, '#ffe9c2', { w: 700 });
    circle(c, 74, 498, 7, '#7dffb0');
  });
}

function buildRoadSigns(root, anim) {
  // slim post at the front-rail access gap: 止まれ + 通学路
  const g = new THREE.Group(); g.name = 'stopSignPost';
  const SX = -7.06, SZ = 3.04;
  blob(root, SX + 0.02, SZ + 0.02, 0.62, 0.55, { y: 0.158, opacity: 0.5 });
  merge(g, [
    xcyl(0.05, 0.065, 0.07, SX, SW + 0.035, SZ, 0, 0, 0, 12),
    between(V(SX, SW + 0.05, SZ), V(SX, 2.44, SZ), 0.029, 10, 0.024),
    xsph(0.04, SX, 2.45, SZ, 1, 1, 1, 10),
  ], toon(0x8e9caf));
  merge(g, [xcyl(0.036, 0.036, 0.035, SX, 1.40, SZ, 0, 0, 0, 10), xcyl(0.036, 0.036, 0.035, SX, 2.02, SZ, 0, 0, 0, 10)], toon(0x2b3850));
  const yaw = 0.1;
  // 止まれ (inverted triangle)
  const stopG = new THREE.Group(); stopG.position.set(SX, 2.07, SZ + 0.035); stopG.rotation.y = yaw; g.add(stopG);
  panel(stopG, paintStopSign(false), 0.76, 0.76, 0, 0, 0.012, { alphaTest: 0.45 });
  panel(stopG, paintStopSign(true), 0.76, 0.76, 0, 0, -0.006, { alphaTest: 0.45, ry: PI });
  // 通学路 (yellow diamond)
  const schG = new THREE.Group(); schG.position.set(SX, 1.47, SZ + 0.035); schG.rotation.y = yaw; g.add(schG);
  panel(schG, paintSchoolSign(), 0.44, 0.44, 0, 0, 0.012, { alphaTest: 0.45 });
  panel(schG, paintSchoolSign(), 0.44, 0.44, 0, 0, -0.006, { alphaTest: 0.45, ry: PI, color: 0x9aa3b5 });
  root.add(g);

  // round "30" speed disc moved to the back-right utility pole (declutters the left notice-board cluster)
  const sp = new THREE.Group(); sp.position.set(3.55, 4.03, -6.215); sp.rotation.y = 0.05; root.add(sp);
  rbox(sp, 0.07, 0.12, 0.10, 0.02, toon(0x2b3850), 0, 0, -0.07);
  panel(sp, paintSpeedSign(), 0.47, 0.47, 0, 0, 0.006, { alphaTest: 0.45 });
  panel(sp, paintSpeedSign(), 0.47, 0.47, 0, 0, -0.004, { alphaTest: 0.45, ry: PI, color: 0x9aa3b5 });

  // dark-green utility cabinet behind the recycling station (right sidewalk)
  const ux = 3.36, uz = -3.42;
  const ub = new THREE.Group(); ub.name = 'utilityBox'; root.add(ub);
  blob(root, ux + 0.04, uz + 0.02, 0.74, 0.8, { y: 0.158, opacity: 0.52 });
  rbox(ub, 0.44, 0.06, 0.62, 0.02, toon(0x18243a), ux, SW + 0.03, uz);
  rbox(ub, 0.40, 0.82, 0.56, 0.036, toon(0x2f6255), ux, SW + 0.06 + 0.41, uz, { name: 'utility_body' });
  rbox(ub, 0.44, 0.05, 0.60, 0.02, toon(0x234c42), ux, SW + 0.06 + 0.82 + 0.02, uz);
  panel(ub, paintUtilityDoor(), 0.43, 0.60, ux + 0.2005 + 0.006, SW + 0.08 + 0.42, uz, { ry: PI / 2, alphaTest: 0.4 });
  // small vent slats on the +z side
  const slats = [];
  for (let i = 0; i < 4; i++) slats.push(xrb(0.24, 0.022, 0.02, 0.008, ux - 0.01, 0.86 - i * 0.045, uz + 0.285));
  merge(ub, slats, toon(0x1b3b34));
}

// ─────────────────────────────────────────────────────────────
//  10 · UTILITY POLES + TRANSFORMERS + CATENARY WIRES
//       pole A (-6.15, 2.92) · pole B (3.55, -6.40) · wires all stay above y ≈ 5.1
// ─────────────────────────────────────────────────────────────
function paintPolePlate(topLine, second, third) {
  return canvasTexture(512, 272, (c, W, H) => {
    rrect(c, 0, 0, W, H, 24, '#fff4de', 'rgba(16,20,42,0.96)', 9);
    c.save(); roundRect(c, 7, 7, W - 14, 96, 18); c.clip();
    c.fillStyle = '#1e4f8f'; c.fillRect(7, 7, W - 14, 96);
    txt(c, topLine, 256, 58, 50, '#fff8e8', { w: 900, ls: 2 });
    c.restore();
    txt(c, second, 256, 146, 62, '#22283c', { w: 900, f: FONT_LATIN, ls: 1 });
    txt(c, third, 256, 200, 26, '#5a6478', { w: 700, ls: 2 });
    c.fillStyle = '#e7bd72'; c.fillRect(70, 224, W - 140, 4);
    txt(c, 'AMAYADORI ELECTRIC POWER', 256, 246, 16, '#8a7a5c', { w: 700, f: FONT_LATIN, ls: 2 });
  });
}

function paintHazardBand() {
  const tex = canvasTexture(256, 256, (c, W, H) => {
    c.fillStyle = '#ffd23f'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#1d2233';
    for (let i = -4; i < 8; i++) {
      c.beginPath();
      c.moveTo(i * 64, 0); c.lineTo(i * 64 + 34, 0); c.lineTo(i * 64 + 34 + 150, H); c.lineTo(i * 64 + 150, H); c.closePath(); c.fill();
    }
    // subtle wear highlights
    c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(0, 0, W, 14);
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

function buildPoles(root, anim) {
  const g = new THREE.Group(); g.name = 'utilityPoles'; root.add(g);
  const concrete = toon(0x8f97a8);
  const concreteDark = toon(0x707b90);
  const steel = toon(0x3b4a64);
  const steelLight = toon(0x6f7f96);
  const ceramic = toon(0xeee7d6);
  const ceramicDark = toon(0xb8c2d0);
  const drum = toon(0x7c8ba0);
  const drumDark = toon(0x5f6e85);
  const hazardTex = paintHazardBand();
  const hazardMat = new THREE.MeshToonMaterial({ color: 0xffffff, map: hazardTex });

  const poleDefs = [
    { x: -6.15, z: 2.92, top: 6.62, plate: ['雨宿り町 三丁目', '23-4', '雨宿り電力 ・ 三丁目幹線'], faceY: 1.90 },
    { x: 3.55, z: -6.40, top: 6.58, plate: ['雨宿り町 三丁目', '23-5', '雨宿り電力 ・ 三丁目幹線'], faceY: 1.92 },
  ];
  const ARM_HI = 6.22, ARM_LO = 5.78, INS = 0.175;

  for (const p of poleDefs) {
    blob(root, p.x + 0.05, p.z + 0.05, 0.9, 0.85, { y: 0.1575, opacity: 0.5 });
    // concrete foot + tapered shaft
    mesh(g, new THREE.CylinderGeometry(0.20, 0.235, 0.14, 12), concreteDark, p.x, SW + 0.07, p.z);
    mesh(g, new THREE.CylinderGeometry(0.10, 0.17, p.top - SW, 14), concrete, p.x, SW + (p.top - SW) / 2, p.z);
    // hazard wrap band (yellow/black)
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.181, 0.9, 20, 1, true), hazardMat);
    band.position.set(p.x, SW + 0.6, p.z); g.add(band);
    mesh(g, new THREE.CylinderGeometry(0.186, 0.186, 0.03, 16), concreteDark, p.x, SW + 1.06, p.z);
    mesh(g, new THREE.CylinderGeometry(0.19, 0.19, 0.03, 16), concreteDark, p.x, SW + 0.15, p.z);

    // steel bands + climbing pegs
    const steelG = [];
    for (const yy of [2.15, 4.95]) steelG.push(new THREE.TorusGeometry(0.135 - (yy - 2.0) * 0.007, 0.018, 5, 20).rotateX(PI / 2).translate(p.x, yy, p.z));
    for (let i = 0; i < 6; i++) {
      const yy = SW + 2.05 + i * 0.36, side = i % 2 === 0 ? 1 : -1;
      steelG.push(between(V(p.x + side * 0.11, yy, p.z), V(p.x + side * 0.30, yy, p.z), 0.011, 5));
      steelG.push(xsph(0.019, p.x + side * 0.30, yy, p.z, 1, 1, 1, 6));
    }
    // crossarm braces
    for (const armY of [ARM_HI, ARM_LO]) {
      steelG.push(between(V(p.x + 0.0, armY - 0.42, p.z + 0.04), V(p.x + 0.58, armY - 0.02, p.z + 0.02), 0.014, 5));
      steelG.push(between(V(p.x + 0.0, armY - 0.42, p.z + 0.04), V(p.x - 0.58, armY - 0.02, p.z + 0.02), 0.014, 5));
    }
    merge(g, steelG, steel);

    // crossarms + insulator pins
    for (const armY of [ARM_HI, ARM_LO]) {
      rbox(g, 1.66, 0.085, 0.10, 0.022, steel, p.x, armY, p.z);
      rbox(g, 0.18, 0.15, 0.16, 0.025, steel, p.x, armY - 0.045, p.z);
    }
    // ceramic insulators
    const cer = [], cerD = [];
    const addIns = (ix, iy, iz) => {
      steelG.length = 0;
      cerD.push(xcyl(0.02, 0.024, 0.07, ix, iy + 0.03, iz, 0, 0, 0, 6));
      cer.push(xcyl(0.05, 0.058, 0.026, ix, iy + 0.072, iz, 0, 0, 0, 10));
      cer.push(xcyl(0.034, 0.04, 0.034, ix, iy + 0.1, iz, 0, 0, 0, 8));
      cer.push(xcyl(0.054, 0.04, 0.03, ix, iy + 0.13, iz, 0, 0, 0, 10));
      cerD.push(xsph(0.026, ix, iy + 0.155, iz, 1, 1, 1, 8));
    };
    for (const dx of [-0.64, 0, 0.64]) addIns(p.x + dx, ARM_HI + 0.04, p.z);
    for (const dx of [-0.40, 0.40]) addIns(p.x + dx, ARM_LO + 0.04, p.z);
    merge(g, cer, ceramic);
    merge(g, cerD, ceramicDark);

    // transformer drums (two, on the camera-facing side of the pole)
    for (const s of [-1, 1]) {
      const tx = p.x + s * 0.285, ty = 4.84, tz = p.z + (s > 0 ? 0.16 : 0.2);
      mesh(g, new THREE.CylinderGeometry(0.155, 0.155, 0.58, 16), drum, tx, ty, tz);
      mesh(g, new THREE.CylinderGeometry(0.10, 0.155, 0.06, 16), drumDark, tx, ty + 0.32, tz);
      mesh(g, new THREE.CylinderGeometry(0.155, 0.10, 0.055, 16), drumDark, tx, ty - 0.315, tz);
      for (const fy of [-0.19, -0.06, 0.07, 0.2]) mesh(g, new THREE.CylinderGeometry(0.172, 0.172, 0.022, 16), drumDark, tx, ty + fy, tz);
      // top bushings
      mesh(g, new THREE.CylinderGeometry(0.026, 0.03, 0.13, 8), ceramic, tx - 0.06, ty + 0.41, tz);
      mesh(g, new THREE.CylinderGeometry(0.026, 0.03, 0.13, 8), ceramic, tx + 0.06, ty + 0.41, tz);
      // strap holding the drum to the pole
      mesh(g, new THREE.BoxGeometry(0.09, 0.06, Math.abs(tz - p.z) + 0.17), steel, (p.x + tx) / 2, ty + 0.27, (p.z + tz) / 2);
    }
    // transformer support bar
    rbox(g, 0.92, 0.06, 0.09, 0.02, steel, p.x, 5.17, p.z + 0.14);

    // junction box + conduit
    rbox(g, 0.26, 0.36, 0.16, 0.035, steelLight, p.x + 0.04, 3.42, p.z + 0.145);
    rbox(g, 0.30, 0.05, 0.19, 0.02, steel, p.x + 0.04, 3.62, p.z + 0.145);
    mesh(g, curveGeo([V(p.x + 0.08, 3.25, p.z + 0.19), V(p.x + 0.1, 3.0, p.z + 0.2), V(p.x + 0.1, 2.75, p.z + 0.19), V(p.x + 0.09, 2.6, p.z + 0.15)], 0.02, 14, 6), steel);
    // small cream label on the junction box
    const jbTex = canvasTexture(256, 128, (c, W, H) => {
      rrect(c, 0, 0, W, H, 14, '#f4ecd8', 'rgba(16,20,42,0.9)', 6);
      txt(c, '雨宿り電力', 128, 46, 38, '#26364c', { w: 900 });
      txt(c, '高圧受電設備', 128, 90, 24, '#b23a2e', { w: 700 });
    });
    panel(g, jbTex, 0.21, 0.10, p.x + 0.04, 3.5, p.z + 0.228, { alphaTest: 0.3 });

    // pole number / address plate (camera side)
    const plateTex = paintPolePlate(p.plate[0], p.plate[1], p.plate[2]);
    rbox(g, 0.39, 0.215, 0.03, 0.012, steel, p.x, p.faceY, p.z + 0.17);
    panel(g, plateTex, 0.36, 0.19, p.x, p.faceY, p.z + 0.187, { alphaTest: 0.3 });

    // hanging telecom cable brackets
    rbox(g, 0.34, 0.045, 0.08, 0.02, steel, p.x, 5.44, p.z + 0.12);
  }

  // ── wires: 5 power catenaries on insulators + 3 lower telecom cables ──
  const A = poleDefs[0], B = poleDefs[1];
  const power = [];
  const hiSag = [0.60, 0.67, 0.55];
  [-0.64, 0, 0.64].forEach((dx, i) => {
    power.push(wireGeo(V(A.x + dx, ARM_HI + INS + 0.06, A.z), V(B.x + dx, ARM_HI + INS + 0.06, B.z), hiSag[i], 0.023, 48, 6));
  });
  const loSag = [0.57, 0.63];
  [-0.40, 0.40].forEach((dx, i) => {
    power.push(wireGeo(V(A.x + dx, ARM_LO + INS + 0.06, A.z), V(B.x + dx, ARM_LO + INS + 0.06, B.z), loSag[i], 0.022, 48, 6));
  });
  merge(g, power, toon(0x3a4a72), { name: 'power_wires' });

  const telecom = [];
  const cableDefs = [
    { ox: -0.11, y: 5.47, sag: 0.25, r: 0.036 },
    { ox: 0.02, y: 5.40, sag: 0.21, r: 0.032 },
    { ox: 0.13, y: 5.33, sag: 0.17, r: 0.028 },
  ];
  for (const c of cableDefs) {
    telecom.push(wireGeo(V(A.x + c.ox, c.y, A.z + 0.14), V(B.x + c.ox, c.y, B.z + 0.14), c.sag, c.r, 44, 6));
  }
  merge(g, telecom, toon(0x24304e), { name: 'telecom_cables' });
  // dangling splice / drop loop on the telecom bundle near pole A for a hand-made detail
  mesh(g, curveGeo([V(A.x + 0.02, 5.38, A.z + 0.16), V(A.x - 0.04, 5.26, A.z + 0.2), V(A.x - 0.14, 5.2, A.z + 0.2), V(A.x - 0.2, 5.3, A.z + 0.16)], 0.016, 14, 5), toon(0x1a2338));

  // ── far traffic signal on an arm from pole B ──────────────
  buildSignal(g, anim);
}

// ─────────────────────────────────────────────────────────────
//  11 · FAR TRAFFIC SIGNAL (arm from pole B; head at 5.62, 4.46, -6.26)
//       16 s loop: green 0–7.2 s → amber 7.2–9.2 s → red 9.2–16 s
// ─────────────────────────────────────────────────────────────
const SIGNAL = {
  period: 16.0,
  green: new THREE.Color(0x2af0ae),
  amber: new THREE.Color(0xffae1c),
  red: new THREE.Color(0xff3c3c),
  on: 2.3,
  off: 0.045,
};

function paintPedLens(kind) {
  return canvasTexture(256, 256, (c, W, H) => {
    rrect(c, 0, 0, W, H, 34, kind === 'red' ? '#ff5a4a' : '#2fe3ac', 'rgba(10,14,26,0.95)', 14);
    rrect(c, 14, 14, W - 28, H - 28, 26, null, 'rgba(255,255,255,0.42)', 5);
    c.save(); c.fillStyle = '#fff9ec'; c.strokeStyle = '#fff9ec'; c.lineCap = 'round'; c.lineJoin = 'round';
    if (kind === 'red') {
      circle(c, 128, 62, 23, '#fff9ec');
      rrect(c, 105, 94, 46, 74, 18, '#fff9ec');
      rrect(c, 107, 162, 18, 58, 9, '#fff9ec');
      rrect(c, 131, 162, 18, 58, 9, '#fff9ec');
    } else {
      c.lineWidth = 27;
      circle(c, 140, 58, 22, '#fff9ec');
      c.beginPath(); c.moveTo(134, 96); c.lineTo(122, 152); c.stroke();
      c.beginPath(); c.moveTo(126, 152); c.lineTo(96, 208); c.stroke();
      c.beginPath(); c.moveTo(130, 150); c.lineTo(166, 184); c.lineTo(170, 212); c.stroke();
      c.beginPath(); c.moveTo(140, 104); c.lineTo(168, 128); c.stroke();
      c.beginPath(); c.moveTo(130, 106); c.lineTo(100, 136); c.stroke();
    }
    c.restore();
  });
}

function buildSignal(g, anim) {
  const sg = new THREE.Group(); sg.name = 'trafficSignal'; g.add(sg);
  const HX = 5.62, HY = 4.46, HZ = -6.28;
  const housing = toon(0x1b2942);
  const housingLight = toon(0x293b58);
  const armMat = toon(0x2c3c56);
  // arm from pole B + brace
  mesh(sg, between(V(3.55, 4.72, -6.38), V(5.86, 4.72, -6.32), 0.047, 10), armMat);
  mesh(sg, between(V(3.55, 4.1, -6.36), V(4.4, 4.7, -6.34), 0.024, 7), armMat);
  mesh(sg, new THREE.SphereGeometry(0.06, 10, 8), toon(0x3d5170), 5.86, 4.72, -6.32);
  mesh(sg, new THREE.CylinderGeometry(0.07, 0.08, 0.09, 10), toon(0x394b68), 3.55, 4.72, -6.37, { rx: PI / 2 });
  // hangers
  for (const hx of [HX - 0.33, HX + 0.33]) mesh(sg, between(V(hx, 4.71, -6.31), V(hx, HY + 0.19, -6.30), 0.022, 6), housing);
  // cream backboard rim + dark housings
  rbox(sg, 1.22, 0.50, 0.04, 0.038, toon(0xffe9c4), HX, HY, -6.345);
  // finished rear cover: dark access housing + bolts (so the back orbit doesn't show a blank cream slab)
  rbox(sg, 1.14, 0.42, 0.035, 0.04, housing, HX, HY, -6.377);
  rbox(sg, 0.46, 0.27, 0.022, 0.026, housingLight, HX, HY, -6.402);
  for (const bx of [-0.19, 0.19]) for (const by of [-0.085, 0.085]) mesh(sg, new THREE.SphereGeometry(0.018, 8, 6), toon(0x7f8ba1), HX + bx, HY + by, -6.414);
  rbox(sg, 0.22, 0.045, 0.02, 0.01, toon(0x506178), HX, HY, -6.415);
  rbox(sg, 1.15, 0.44, 0.10, 0.06, housing, HX, HY, -6.30);
  rbox(sg, 1.08, 0.37, 0.10, 0.06, housingLight, HX, HY, -6.245);
  // visors (half tubes arching over each lamp)
  const hoods = [];
  const lampXs = [HX - 0.33, HX, HX + 0.33];
  for (const lx of lampXs) {
    const geo = new THREE.CylinderGeometry(0.136, 0.148, 0.21, 14, 1, true, PI / 2, PI);
    geo.rotateX(PI / 2);
    geo.translate(lx, HY, -6.14);
    hoods.push(geo);
  }
  merge(sg, hoods, new THREE.MeshToonMaterial({ color: 0x18243c, side: THREE.DoubleSide }));
  // rims + lamp materials (animated)
  const lamps = [];
  const halos = [];
  const defs = [
    { key: 'green', x: lampXs[0], base: SIGNAL.green },
    { key: 'amber', x: lampXs[1], base: SIGNAL.amber },
    { key: 'red', x: lampXs[2], base: SIGNAL.red },
  ];
  for (const d of defs) {
    mesh(sg, new THREE.TorusGeometry(0.132, 0.015, 6, 22), toon(0x0f1829), d.x, HY, -6.192);
    const mat = new THREE.MeshBasicMaterial({ color: d.base.clone().multiplyScalar(SIGNAL.off), toneMapped: false });
    const lens = mesh(sg, new THREE.CircleGeometry(0.126, 24), mat, d.x, HY, -6.188);
    lamps.push({ mat, base: d.base, lens });
    const halo = addGlowSprite(sg, d.base.getHex(), 0.74, d.x, HY, -6.03, 0.0);
    halos.push({ sprite: halo, base: d.base });
  }
  // big soft haze halo + tiny colored point light
  const bigHalo = addGlowSprite(sg, 0xffffff, 1.5, HX, HY, -6.05, 0.0);
  const slight = new THREE.PointLight(0xffffff, 0.0, 4.0, 2);
  slight.position.set(HX, 4.3, -6.0);
  sg.add(slight);

  // pedestrian signal box on pole B (lower, facing +z)
  const px = 3.74, py = 2.66, pz = -6.22;
  rbox(sg, 0.27, 0.50, 0.14, 0.04, housing, px, py, pz);
  rbox(sg, 0.31, 0.52, 0.035, 0.03, toon(0xffe9c4), px, py, pz - 0.075);
  rbox(sg, 0.25, 0.46, 0.025, 0.03, housing, px, py, pz - 0.095);
  rbox(sg, 0.07, 0.06, 0.16, 0.02, armMat, 3.6, py + 0.05, pz - 0.06);
  const pedRedMat = new THREE.MeshBasicMaterial({ map: paintPedLens('red'), toneMapped: false, color: 0x555566 });
  const pedGreenMat = new THREE.MeshBasicMaterial({ map: paintPedLens('green'), toneMapped: false, color: 0x555566 });
  panel(sg, pedRedMat.map, 0.19, 0.19, px, py + 0.112, pz + 0.073, { alphaTest: 0.3, toneMapped: false });
  panel(sg, pedGreenMat.map, 0.19, 0.19, px, py - 0.112, pz + 0.073, { alphaTest: 0.3, toneMapped: false });
  // patch materials onto the panels (panel() creates its own MeshBasicMaterial)
  const pedPanels = sg.children.slice(-2);
  pedPanels[0].material = pedRedMat;
  pedPanels[1].material = pedGreenMat;

  const ramp = (x, edge, w) => {
    const u = (x - edge) / w + 0.5;
    return u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
  };
  const tmp = new THREE.Color();
  anim.push((t) => {
    const P = SIGNAL.period;
    const ph = ((t % P) + P) % P;
    const gE = 7.2, aE = 9.2;
    const wG = ramp(ph, 0.0, 0.42) * (1 - ramp(ph, gE, 0.34));
    const wA = ramp(ph, gE, 0.34) * (1 - ramp(ph, aE, 0.34));
    const wR = ramp(ph, aE, 0.34) * (1 - ramp(ph, P - 0.02, 0.42));
    const ws = [wG, wA, wR];
    for (let i = 0; i < 3; i++) {
      const w = ws[i];
      lamps[i].mat.color.copy(lamps[i].base).multiplyScalar(SIGNAL.off + (SIGNAL.on - SIGNAL.off) * w);
      halos[i].sprite.material.opacity = 0.03 + 0.26 * w;
    }
    // blended halo + point light colour
    tmp.setRGB(0, 0, 0);
    for (let i = 0; i < 3; i++) {
      tmp.r += lamps[i].base.r * ws[i]; tmp.g += lamps[i].base.g * ws[i]; tmp.b += lamps[i].base.b * ws[i];
    }
    const sum = Math.max(0.001, wG + wA + wR);
    bigHalo.material.color.setRGB(tmp.r / sum, tmp.g / sum, tmp.b / sum);
    bigHalo.material.opacity = 0.055 * Math.min(1, sum);
    slight.color.setRGB(tmp.r / sum, tmp.g / sum, tmp.b / sum);
    slight.intensity = 0.42 * Math.min(1, sum);
    // pedestrian signal: green walks with vehicle green; red otherwise
    const pedOn = wG > 0.5;
    const pr = pedOn ? 0.075 : 1.55, pg = pedOn ? 1.55 : 0.075;
    pedRedMat.color.setRGB(pr, pr, pr);
    pedGreenMat.color.setRGB(pg, pg, pg);
  });
}

// ─────────────────────────────────────────────────────────────
//  12 · NOTICE BOARD  (alley mouth, left edge; faces +z)
//       centre x=-6.62 · face z≈1.12 · board y 0.76..1.72 · roof ridge y≈2.12
// ─────────────────────────────────────────────────────────────
function withPoster(c, cx, cy, w, h, rot, fn) {
  c.save();
  c.translate(cx, cy);
  c.rotate(rot);
  c.translate(-w / 2, -h / 2);
  c.save();
  c.shadowColor = 'rgba(40,26,12,0.38)';
  c.shadowBlur = 12; c.shadowOffsetX = 2; c.shadowOffsetY = 5;
  c.fillStyle = '#fff8ea';
  roundRect(c, 0, 0, w, h, 8); c.fill();
  c.restore();
  fn(c, w, h);
  c.restore();
}

function paintNoticeBoard() {
  return canvasTexture(1024, 944, (c, W, H) => {
    // cork / linen backing
    const bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#d8b17e'); bg.addColorStop(1, '#c49a68');
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 900; i++) {
      c.fillStyle = rnd() > 0.5 ? 'rgba(255,238,205,0.16)' : 'rgba(96,62,32,0.14)';
      const r = 1 + rnd() * 3.2;
      c.beginPath(); c.arc(rnd() * W, rnd() * H, r, 0, TAU); c.fill();
    }
    // inner frame shadow
    const vg = c.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, 'rgba(60,36,16,0.34)'); vg.addColorStop(0.12, 'rgba(60,36,16,0)'); vg.addColorStop(0.88, 'rgba(60,36,16,0)'); vg.addColorStop(1, 'rgba(60,36,16,0.34)');
    c.fillStyle = vg; c.fillRect(0, 0, W, H);

    // ── 1 · 秋祭り poster (top-left) ─────────────────────────
    withPoster(c, 214, 270, 356, 470, -0.022, (c, w, h) => {
      c.save(); roundRect(c, 0, 0, w, h, 8); c.clip();
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#ff7a4e'); g.addColorStop(0.55, '#ff9c4a'); g.addColorStop(1, '#ffc25c');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      // lantern strings
      c.strokeStyle = 'rgba(90,30,20,0.6)'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(0, 96); c.quadraticCurveTo(w / 2, 132, w, 96); c.stroke();
      for (let i = 0; i < 3; i++) {
        const lx = 84 + i * 94, ly = 124 + (i === 1 ? 14 : 0);
        c.fillStyle = '#ffe9b8'; c.beginPath(); c.ellipse(lx, ly, 24, 32, 0, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(90,30,20,0.8)'; c.lineWidth = 4; c.stroke();
        c.fillStyle = '#d8432f'; c.fillRect(lx - 24, ly - 32, 48, 9); c.fillRect(lx - 24, ly + 23, 48, 9);
        c.strokeStyle = 'rgba(160,52,34,0.55)'; c.lineWidth = 2;
        for (const dy of [-13, 0, 13]) { c.beginPath(); c.moveTo(lx - 22, ly + dy); c.lineTo(lx + 22, ly + dy); c.stroke(); }
      }
      c.fillStyle = '#fff8e8'; c.fillRect(0, 168, w, 62);
      txt(c, '雨宿り町 町内会', w / 2, 200, 32, '#a83226', { w: 900, ls: 3 });
      c.fillStyle = 'rgba(102,26,18,0.3)'; c.fillRect(w / 2 - 30, 208, 60, 0);
      txt(c, '秋祭り', w / 2 + 4, 300, 122, 'rgba(102,26,18,0.28)', { w: 900 });
      txt(c, '秋祭り', w / 2, 294, 122, '#fff8e8', { w: 900, stroke: '#8a2e20', sw: 10 });
      txt(c, '雨宿り神社 境内', w / 2, 380, 32, '#5a2418', { w: 900 });
      rrect(c, 26, 404, w - 52, 54, 27, '#fff8e8', 'rgba(16,20,42,0.85)', 4);
      txt(c, '10月12日(土) 18:00〜21:00', w / 2, 432, 30, '#a83226', { w: 900 });
      txt(c, 'やきそば ・ りんご飴 ・ 金魚すくい ・ 盆おどり', w / 2, 482, 21, '#5a2418', { w: 700 });
      c.restore();
      roundRect(c, 0, 0, w, h, 8); c.strokeStyle = 'rgba(16,20,42,0.85)'; c.lineWidth = 5; c.stroke();
    });
    // pins + tape on festival poster
    circle(c, 44, 44, 8, '#ffd36a', 'rgba(16,20,42,0.85)', 3);
    circle(c, 384, 44, 8, '#8fe0cf', 'rgba(16,20,42,0.85)', 3);

    // ── 2 · 迷い猫 さがしています (top centre) ─────────────
    withPoster(c, 574, 286, 326, 432, 0.024, (c, w, h) => {
      c.save(); roundRect(c, 0, 0, w, h, 6); c.clip();
      c.fillStyle = '#fff8ea'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#ff7868'; c.fillRect(0, 0, w, 12);
      fitTxt(c, '迷い猫 さがしています', w / 2, 48, w - 28, 36, '#b23a2e', { w: 900 });
      // cat face
      c.save(); c.translate(w / 2, 164);
      // ears
      c.fillStyle = '#f6b56a'; c.strokeStyle = 'rgba(16,20,42,0.92)'; c.lineWidth = 6; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(-74, -40); c.lineTo(-82, -104); c.lineTo(-26, -70); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(74, -40); c.lineTo(82, -104); c.lineTo(26, -70); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#ffb3b0';
      c.beginPath(); c.moveTo(-68, -52); c.lineTo(-72, -86); c.lineTo(-42, -68); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(68, -52); c.lineTo(72, -86); c.lineTo(42, -68); c.closePath(); c.fill();
      // head (cream) + calico patches
      circle(c, 0, 0, 80, '#fff3dc', 'rgba(16,20,42,0.92)', 6);
      c.save(); c.beginPath(); c.arc(0, 0, 78, 0, TAU); c.clip();
      c.fillStyle = '#f6b56a'; c.beginPath(); c.ellipse(-44, -44, 44, 34, -0.4, 0, TAU); c.fill();
      c.fillStyle = '#7a543a'; c.beginPath(); c.ellipse(58, -36, 34, 30, 0.5, 0, TAU); c.fill();
      c.restore();
      // eyes (happy closed arcs)
      c.strokeStyle = '#2a2230'; c.lineWidth = 7; c.lineCap = 'round';
      c.beginPath(); c.arc(-30, 6, 16, 0.15, PI - 0.15); c.stroke();
      c.beginPath(); c.arc(30, 6, 16, 0.15, PI - 0.15); c.stroke();
      // nose + mouth
      c.fillStyle = '#ff8a8a'; c.beginPath(); c.moveTo(0, 22); c.lineTo(-9, 32); c.lineTo(9, 32); c.closePath(); c.fill();
      c.strokeStyle = '#2a2230'; c.lineWidth = 4.5;
      c.beginPath(); c.moveTo(0, 34); c.lineTo(0, 42); c.quadraticCurveTo(-10, 52, -20, 42); c.moveTo(0, 42); c.quadraticCurveTo(10, 52, 20, 42); c.stroke();
      // whiskers
      c.lineWidth = 3.5; c.strokeStyle = 'rgba(42,34,48,0.75)';
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 44, 34); c.lineTo(s * 94, 24); c.moveTo(s * 44, 42); c.lineTo(s * 96, 48); c.stroke(); }
      // paws
      c.fillStyle = '#fff3dc'; roundRect(c, -32, 66, 28, 22, 10, '#fff3dc', 'rgba(16,20,42,0.9)', 5);
      roundRect(c, 4, 66, 28, 22, 10, '#fff3dc', 'rgba(16,20,42,0.9)', 5);
      c.restore();
      // text
      txt(c, '名前 こむぎ ・ 三毛ねこ 2さい', w / 2, 276, 23, '#3a2c30', { w: 900 });
      txt(c, '雨宿り町三丁目付近で いなくなりました', w / 2, 308, 19, '#5a4a48', { w: 700 });
      txt(c, '見かけたら お店まで おしえてください', w / 2, 334, 20, '#b23a2e', { w: 700 });
      // tear-off tabs
      c.fillStyle = '#fff1d6'; c.fillRect(8, 352, w - 16, 70);
      c.strokeStyle = 'rgba(90,70,50,0.5)'; c.lineWidth = 2; c.setLineDash([5, 5]);
      c.beginPath(); c.moveTo(8, 352); c.lineTo(w - 8, 352); c.stroke(); c.setLineDash([]);
      for (let i = 0; i < 5; i++) {
        const tx = 8 + (i + 0.5) * ((w - 16) / 5);
        if (i > 0) { c.strokeStyle = 'rgba(90,70,50,0.45)'; c.lineWidth = 2; c.setLineDash([4, 5]); c.beginPath(); c.moveTo(8 + i * ((w - 16) / 5), 356); c.lineTo(8 + i * ((w - 16) / 5), 420); c.stroke(); c.setLineDash([]); }
        txt(c, 'こむぎ', tx, 380, 19, '#7a543a', { w: 700 });
        txt(c, '☎ 22-0416', tx, 404, 13, '#8a6a55', { w: 700 });
      }
      c.restore();
      roundRect(c, 0, 0, w, h, 6); c.strokeStyle = 'rgba(16,20,42,0.85)'; c.lineWidth = 5; c.stroke();
    });
    circle(c, 436, 62, 7, '#ff7868', 'rgba(16,20,42,0.85)', 3);
    circle(c, 716, 58, 7, '#ffd36a', 'rgba(16,20,42,0.85)', 3);
    // washi tape strip on top of cat poster
    c.save(); c.translate(574, 42); c.rotate(-0.05); c.fillStyle = 'rgba(255,206,120,0.82)'; c.fillRect(-44, -11, 88, 22); c.restore();

    // ── 3 · child's crayon drawing (top-right) ──────────────
    withPoster(c, 878, 196, 232, 320, 0.045, (c, w, h) => {
      c.save(); roundRect(c, 0, 0, w, h, 4); c.clip();
      c.fillStyle = '#fffdf5'; c.fillRect(0, 0, w, h);
      // crayon sky scribbles + rain
      c.lineCap = 'round';
      c.strokeStyle = '#8fc8ff'; c.lineWidth = 11; c.globalAlpha = 0.75;
      c.beginPath(); c.moveTo(16, 54); c.quadraticCurveTo(70, 22, 122, 44); c.stroke();
      c.beginPath(); c.moveTo(128, 38); c.quadraticCurveTo(180, 20, 218, 52); c.stroke();
      c.globalAlpha = 1;
      c.strokeStyle = '#7fb4f0'; c.lineWidth = 4;
      for (let i = 0; i < 10; i++) { const rx = 22 + i * 21, ry = 40 + (i % 3) * 9; c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - 5, ry + 18); c.stroke(); }
      // rainbow
      const rb = ['#ff7a6a', '#ffb24e', '#ffe066', '#7fd9a8', '#7fb4ff'];
      for (let i = 0; i < 5; i++) { c.strokeStyle = rb[i]; c.lineWidth = 8; c.beginPath(); c.arc(116, 196, 96 - i * 8, PI + 0.22, TAU - 0.22); c.stroke(); }
      // store drawing
      c.fillStyle = '#fff0c8'; c.strokeStyle = '#3a3340'; c.lineWidth = 4; c.strokeRect(56, 150, 124, 86); c.fillRect(56, 150, 124, 86);
      // striped awning
      for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 === 0 ? '#ff7a6a' : '#2e9b9a'; c.fillRect(48 + i * 23.5, 150, 23.5, 20); }
      c.strokeStyle = '#3a3340'; c.lineWidth = 4; c.strokeRect(48, 150, 140, 20);
      // door & window
      c.fillStyle = '#ffd36a'; c.fillRect(70, 182, 40, 40); c.strokeRect(70, 182, 40, 40);
      c.fillStyle = '#8fe0cf'; c.fillRect(128, 182, 38, 52); c.strokeRect(128, 182, 38, 52);
      // sign
      c.fillStyle = '#2e9b9a'; c.fillRect(62, 128, 112, 20);
      txt(c, 'あまやどりマート', 118, 138, 14, '#fff8e8', { w: 700 });
      // little cat + puddle
      circle(c, 202, 250, 13, '#ffd36a', '#3a3340', 3);
      c.fillStyle = '#3a3340'; c.beginPath(); c.moveTo(192, 242); c.lineTo(194, 232); c.lineTo(201, 238); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(212, 242); c.lineTo(210, 232); c.lineTo(203, 238); c.closePath(); c.fill();
      c.fillStyle = '#9fd8ff'; c.beginPath(); c.ellipse(74, 276, 44, 10, 0, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(174, 286, 34, 8, 0, 0, TAU); c.fill();
      // grass
      c.strokeStyle = '#54b98a'; c.lineWidth = 5;
      for (let i = 0; i < 7; i++) { const gx = 20 + i * 14; c.beginPath(); c.moveTo(gx, 262); c.lineTo(gx + 4, 250); c.stroke(); }
      // caption in crayon
      c.save(); c.translate(w / 2, 300); c.rotate(-0.02);
      txt(c, 'あまやどりマート だいすき！', 0, 0, 19, '#e8544c', { w: 700 });
      c.restore();
      txt(c, 'ゆうと 6さい', w - 60, 312, 12, '#5a4a48', { w: 700 });
      c.restore();
      roundRect(c, 0, 0, w, h, 4); c.strokeStyle = 'rgba(16,20,42,0.6)'; c.lineWidth = 3; c.stroke();
    });
    // tape on child drawing
    c.save(); c.translate(878, 38); c.rotate(0.09); c.fillStyle = 'rgba(143,224,207,0.85)'; c.fillRect(-34, -10, 68, 20); c.restore();
    circle(c, 786, 62, 7, '#ffd36a', 'rgba(16,20,42,0.85)', 3);

    // ── 4 · 防災訓練のお知らせ (bottom centre) ───────────────
    withPoster(c, 548, 700, 284, 404, -0.018, (c, w, h) => {
      c.save(); roundRect(c, 0, 0, w, h, 6); c.clip();
      c.fillStyle = '#fff5da'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#1f6b6e'; c.fillRect(0, 0, w, 86);
      c.fillStyle = '#ffd23f'; c.fillRect(0, 82, w, 6);
      fitTxt(c, '防災訓練のお知らせ', w / 2, 46, w - 28, 40, '#fff8e8', { w: 900 });
      // helmet icon in a circle
      c.save(); c.translate(w / 2, 142);
      circle(c, 0, 0, 42, '#ffd23f', 'rgba(16,20,42,0.9)', 5);
      c.fillStyle = '#2c3a56'; c.beginPath(); c.arc(0, 4, 26, PI, TAU); c.fill();
      c.fillStyle = '#2c3a56'; roundRect(c, -34, 2, 68, 10, 5, '#2c3a56'); c.fill();
      c.fillStyle = '#ffd23f'; c.fillRect(-3, -28, 6, 20);
      c.restore();
      txt(c, '11月3日(日) 9:00〜11:30', w / 2, 216, 27, '#b23a2e', { w: 900 });
      txt(c, '雨宿り町 公会堂・駐車場', w / 2, 252, 24, '#2f2a3a', { w: 900 });
      c.fillStyle = 'rgba(47,42,58,0.2)'; c.fillRect(30, 272, w - 60, 2);
      for (const [i, s] of ['消火器の使い方', '煙体験ハウス', '非常食の試食'].entries()) {
        circle(c, 44, 298 + i * 30, 5, '#ff7868');
        txt(c, s, 60, 298 + i * 30, 22, '#3a3442', { align: 'left', w: 700 });
      }
      rrect(c, 28, 378, w - 56, 42, 21, '#ff7868', 'rgba(16,20,42,0.85)', 4);
      txt(c, '参加無料 ・ 当日参加OK', w / 2, 400, 24, '#fff8e8', { w: 900 });
      c.restore();
      roundRect(c, 0, 0, w, h, 6); c.strokeStyle = 'rgba(16,20,42,0.85)'; c.lineWidth = 5; c.stroke();
    });
    circle(c, 424, 514, 7, '#ff7868', 'rgba(16,20,42,0.85)', 3);
    circle(c, 674, 514, 7, '#ffd36a', 'rgba(16,20,42,0.85)', 3);

    // ── 5 · 資源ごみの日 (bottom-left) ───────────────────────
    withPoster(c, 214, 752, 344, 368, 0.02, (c, w, h) => {
      c.save(); roundRect(c, 0, 0, w, h, 6); c.clip();
      c.fillStyle = '#e9f7e6'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#2f8f6a'; c.fillRect(0, 0, w, 82);
      fitTxt(c, '資源ごみの日', w / 2 - 16, 42, w - 100, 50, '#fff8e8', { w: 900 });
      // recycle mark
      c.save(); c.translate(w - 46, 42);
      c.strokeStyle = '#fff8e8'; c.lineWidth = 7; c.lineCap = 'round'; c.lineJoin = 'round';
      for (let i = 0; i < 3; i++) { const a = i * TAU / 3 - PI / 2; c.beginPath(); c.arc(Math.cos(a) * 5, Math.sin(a) * 5, 18, a - 0.9, a + 0.9); c.stroke(); }
      c.restore();
      txt(c, '朝8時までに 集積所へ', w / 2, 108, 22, '#1d5c42', { w: 900 });
      const rows = [['かん・びん', '第1・3 水曜日', '#2e9b9a'], ['ペットボトル', '毎週 金曜日', '#54b98a'], ['古紙・段ボール', '第2 土曜日', '#e8a23a']];
      rows.forEach((r, i) => {
        const y = 132 + i * 66;
        rrect(c, 22, y, w - 44, 54, 14, '#ffffff', 'rgba(16,20,42,0.5)', 3);
        rrect(c, 22, y, 14, 54, 7, r[2]);
        txt(c, r[0], 48, y + 28, 24, '#22303a', { align: 'left', w: 900 });
        txt(c, r[1], w - 36, y + 28, 22, '#2f7a5e', { align: 'right', w: 900 });
      });
      txt(c, '中をすすいで、つぶしてから 出してください', w / 2, 344, 19, '#3a5a4c', { w: 700 });
      txt(c, '雨宿り町 環境美化委員会', w / 2, 372, 16, '#6a8a7a', { w: 700 });
      c.restore();
      roundRect(c, 0, 0, w, h, 6); c.strokeStyle = 'rgba(16,20,42,0.85)'; c.lineWidth = 5; c.stroke();
    });
    circle(c, 56, 554, 7, '#8fe0cf', 'rgba(16,20,42,0.85)', 3);
    circle(c, 372, 552, 7, '#ffd36a', 'rgba(16,20,42,0.85)', 3);

    // ── 6 · 雨の日は安全運転 (mid-right, teal) ───────────────
    withPoster(c, 852, 548, 264, 306, -0.026, (c, w, h) => {
      c.save(); roundRect(c, 0, 0, w, h, 6); c.clip();
      const g = c.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#12465a'); g.addColorStop(1, '#1c6a78');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      // rain + road swoosh
      c.strokeStyle = 'rgba(180,240,255,0.3)'; c.lineWidth = 5; c.lineCap = 'round';
      for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(16 + i * 33, 14); c.lineTo(4 + i * 33, 60 + (i % 3) * 14); c.stroke(); }
      c.fillStyle = '#0c3344'; c.beginPath(); c.moveTo(0, 300); c.quadraticCurveTo(110, 210, 264, 262); c.lineTo(264, 306); c.closePath(); c.fill();
      c.strokeStyle = '#ffe9a8'; c.lineWidth = 4; c.setLineDash([16, 14]); c.beginPath(); c.moveTo(22, 288); c.quadraticCurveTo(120, 214, 250, 256); c.stroke(); c.setLineDash([]);
      // umbrella icon
      circle(c, 70, 84, 44, '#ffd36a', 'rgba(16,20,42,0.9)', 5);
      drawUmbrella(c, 70, 92, 25, '#12465a');
      txt(c, '雨の日は', 166, 74, 40, '#f2fffb', { w: 900 });
      txt(c, '安全運転', 166, 128, 56, '#ffd36a', { w: 900, stroke: '#0a2636', sw: 8 });
      rrect(c, 26, 176, w - 52, 44, 22, '#f2fffb');
      txt(c, 'ライトは 早めに点灯', w / 2, 199, 24, '#12465a', { w: 900 });
      txt(c, 'ゆずりあう心で、事故ゼロの町へ。', w / 2, 246, 19, '#d6f4f0', { w: 700 });
      txt(c, '雨宿り町 交通安全協会', w / 2, 278, 15, '#8fd0d0', { w: 700 });
      c.restore();
      roundRect(c, 0, 0, w, h, 6); c.strokeStyle = 'rgba(16,20,42,0.85)'; c.lineWidth = 5; c.stroke();
    });
    circle(c, 740, 408, 7, '#ffd36a', 'rgba(16,20,42,0.85)', 3);
    circle(c, 968, 406, 7, '#ff7868', 'rgba(16,20,42,0.85)', 3);

    // ── 7 · 回覧板 slip (bottom-right) ───────────────────────
    withPoster(c, 852, 806, 264, 204, 0.03, (c, w, h) => {
      c.save(); roundRect(c, 0, 0, w, h, 6); c.clip();
      c.fillStyle = '#fff2c6'; c.fillRect(0, 0, w, h);
      // ruled lines
      c.strokeStyle = 'rgba(160,120,70,0.3)'; c.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(18, 76 + i * 22); c.lineTo(w - 18, 76 + i * 22); c.stroke(); }
      rrect(c, 16, 14, 92, 38, 19, '#e8544c');
      txt(c, '回覧板', 62, 34, 26, '#fff8e8', { w: 900 });
      txt(c, '雨宿り町 町内会', w - 20, 34, 17, '#7a543a', { align: 'right', w: 700 });
      txt(c, '12月の当番：三丁目 2班', 20, 86, 20, '#3a2c30', { align: 'left', w: 900 });
      txt(c, '火の用心 ・ 戸締まり用心', 20, 110, 19, '#3a2c30', { align: 'left', w: 700 });
      txt(c, '年末の大掃除 12/28(土) 9:00〜', 20, 134, 19, '#3a2c30', { align: 'left', w: 700 });
      txt(c, '回覧したら 次のおうちへ まわしましょう', 20, 162, 15, '#7a5a44', { align: 'left', w: 700 });
      // red round stamp
      c.save(); c.translate(w - 48, 162); c.rotate(-0.2);
      circle(c, 0, 0, 25, null, 'rgba(214,70,58,0.85)', 4);
      txt(c, '雨宿', 0, -7, 15, 'rgba(214,70,58,0.9)', { w: 900 });
      txt(c, '町会', 0, 9, 15, 'rgba(214,70,58,0.9)', { w: 900 });
      c.restore();
      c.restore();
      roundRect(c, 0, 0, w, h, 6); c.strokeStyle = 'rgba(16,20,42,0.8)'; c.lineWidth = 4; c.stroke();
    });
    circle(c, 858, 712, 6, '#ff7868', 'rgba(16,20,42,0.85)', 3);

    // warm lamp wash from above + gentle bottom vignette
    const lg = c.createRadialGradient(512, -40, 30, 512, -40, 640);
    lg.addColorStop(0, 'rgba(255,232,178,0.42)'); lg.addColorStop(0.45, 'rgba(255,224,160,0.13)'); lg.addColorStop(1, 'rgba(255,224,160,0)');
    c.fillStyle = lg; c.fillRect(0, 0, W, H);
    const dg = c.createLinearGradient(0, H - 120, 0, H);
    dg.addColorStop(0, 'rgba(30,18,8,0)'); dg.addColorStop(1, 'rgba(30,18,8,0.26)');
    c.fillStyle = dg; c.fillRect(0, H - 120, W, 120);
  }, { anisotropy: 8 });
}

function buildNoticeBoard(root, anim) {
  const g = new THREE.Group(); g.name = 'noticeBoard'; root.add(g);
  const NX = -6.70, NZ = 1.12;
  const wood = toon(0x8f5f40);
  const woodLight = toon(0xb27c52);
  const woodDark = toon(0x5d4035);
  const roofMat = toon(0x1c5560);
  const roofLight = toon(0x2c707c);
  const brass = toon(0xe7bd72);
  blob(root, NX + 0.04, NZ + 0.12, 1.62, 0.86, { y: 0.1576, opacity: 0.55 });
  // posts + concrete feet
  for (const px of [NX - 0.52, NX + 0.52]) {
    rbox(g, 0.09, 1.7, 0.09, 0.018, woodDark, px, SW + 0.85, NZ - 0.03);
    rbox(g, 0.15, 0.10, 0.15, 0.02, toon(0x6c7688), px, SW + 0.05, NZ - 0.03);
    rbox(g, 0.115, 0.035, 0.115, 0.012, woodLight, px, 1.82, NZ - 0.03);
  }
  // board backing + poster face
  rbox(g, 1.14, 1.04, 0.06, 0.022, toon(0x6a4630), NX, 1.24, NZ - 0.035);
  panel(g, paintNoticeBoard(), 1.04, 0.96, NX, 1.24, NZ, { alphaTest: 0.35 });
  // timber frame
  rbox(g, 1.24, 0.085, 0.09, 0.022, wood, NX, 1.775, NZ + 0.005);
  rbox(g, 1.24, 0.085, 0.09, 0.022, wood, NX, 0.705, NZ + 0.005);
  rbox(g, 0.085, 1.10, 0.09, 0.022, wood, NX - 0.575, 1.24, NZ + 0.005);
  rbox(g, 0.085, 1.10, 0.09, 0.022, wood, NX + 0.575, 1.24, NZ + 0.005);
  // small brass corner studs
  // gabled roof (two slanted teal panels + cream fascia + brass ridge + battens)
  for (const s of [-1, 1]) {
    rbox(g, 1.44, 0.045, 0.43, 0.016, roofMat, NX, 1.99, NZ + 0.02 + s * 0.165, { rx: s * 0.66 });
  }
  const roofBatten = [];
  for (let i = -2; i <= 2; i++) {
    roofBatten.push(between(V(NX + i * 0.27, 2.118, NZ + 0.035), V(NX + i * 0.27, 1.884, NZ + 0.375), 0.013, 5));
  }
  merge(g, roofBatten, toon(0x1e4b57));
  mesh(g, new THREE.CylinderGeometry(0.034, 0.034, 1.48, 10), toon(0xc9a05a), NX, 2.115, NZ + 0.02, { rz: PI / 2 });
  mesh(g, new THREE.SphereGeometry(0.06, 10, 8), brass, NX - 0.72, 2.12, NZ + 0.02);
  mesh(g, new THREE.SphereGeometry(0.06, 10, 8), brass, NX + 0.72, 2.12, NZ + 0.02);
  rbox(g, 1.46, 0.05, 0.04, 0.014, toon(0xfff0d4), NX, 1.862, NZ + 0.405);
  // tiny warm under-eave strip
  mesh(g, new THREE.BoxGeometry(1.06, 0.02, 0.02), glow(0xffd89a, 1.5), NX, 1.842, NZ + 0.395);

  // gooseneck lamp over the board
  mesh(g, curveGeo([V(NX, 2.14, NZ + 0.04), V(NX, 2.3, NZ + 0.1), V(NX, 2.36, NZ + 0.22), V(NX, 2.32, NZ + 0.34)], 0.018, 16, 6), toon(0x2b3850));
  const shadePts = [[0.03, 0.03], [0.058, 0.0], [0.10, -0.055], [0.128, -0.1]].map((p) => new THREE.Vector2(p[0], p[1]));
  mesh(g, new THREE.LatheGeometry(shadePts, 14), new THREE.MeshToonMaterial({ color: 0x1c5560, side: THREE.DoubleSide }), NX, 2.32, NZ + 0.36);
  mesh(g, new THREE.SphereGeometry(0.036, 10, 8), glow(0xffe6b4, 2.6), NX, 2.245, NZ + 0.36);
  mesh(g, new THREE.TorusGeometry(0.128, 0.012, 6, 18), brass, NX, 2.22, NZ + 0.36, { rx: PI / 2 });
  const lampGlow = addGlowSprite(g, 0xffd9a0, 1.25, NX, 2.24, NZ + 0.42, 0.36);
  const lampGlow2 = addGlowSprite(g, 0xfff2d4, 0.5, NX, 2.24, NZ + 0.4, 0.42);

  // small name plaque under the board
  const plaqueTex = canvasTexture(512, 76, (c, W, H) => {
    rrect(c, 0, 0, W, H, 18, '#fff3d8', 'rgba(16,20,42,0.9)', 6);
    txt(c, '雨宿り町 町内会 掲示板', 256, 39, 36, '#4a3226', { w: 900, ls: 2 });
  });
  rbox(g, 0.62, 0.09, 0.035, 0.012, woodDark, NX, 0.625, NZ + 0.045);
  panel(g, plaqueTex, 0.58, 0.078, NX, 0.625, NZ + 0.066, { alphaTest: 0.3 });

  anim.push((t) => {
    const f = 0.94 + 0.05 * Math.sin(t * 1.9 + 0.6);
    lampGlow.material.opacity = 0.34 * f;
    lampGlow2.material.opacity = 0.40 * f;
  });
}

// ─────────────────────────────────────────────────────────────
//  13 · ALLEY DRESSING  (left of the store · x ≈ -7.3 … -4.6 · z 0.8 … -4.8)
//       AC units, fence, crates, plants, noren + beam, lantern, string lights, cat
// ─────────────────────────────────────────────────────────────
function leafGeom(L, W) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(W * 0.95, L * 0.18, W * 0.72, L * 0.78, 0, L);
  s.bezierCurveTo(-W * 0.72, L * 0.78, -W * 0.95, L * 0.18, 0, 0);
  return new THREE.ShapeGeometry(s, 6);
}
function addLeaf(arr, L, W, x, y, z, ry, rz, rx = 0) {
  arr.push(xf(leafGeom(L, W), { x, y, z, rx, ry, rz }));
}
function potBase(g, potR, potH, potCol, rimCol) {
  mesh(g, new THREE.CylinderGeometry(potR, potR * 0.74, potH, 16), toon(potCol), 0, potH / 2, 0);
  mesh(g, new THREE.CylinderGeometry(potR * 1.1, potR * 1.03, 0.055, 16), toon(rimCol ?? potCol), 0, potH - 0.012, 0);
  mesh(g, new THREE.CylinderGeometry(potR * 0.9, potR * 0.9, 0.02, 14), toon(0x352a26), 0, potH + 0.022, 0);
  mesh(g, new THREE.CylinderGeometry(potR * 0.84, potR * 0.9, 0.03, 16), toon(0xd9ccb3), 0, 0.015, 0);
}

function makeHydrangea(parent, x, z, o = {}) {
  const g = new THREE.Group(); g.position.set(x, SW, z); g.rotation.y = o.ry || 0; parent.add(g);
  const R = o.R ?? 1;
  const potR = 0.165 * R, potH = 0.27 * R;
  potBase(g, potR, potH, o.pot ?? 0x2e7d88, o.rim ?? 0x4aa0a8);
  const top = potH + 0.02;
  const stem = [], leafA = [], leafB = [], f1 = [], f2 = [], f3 = [];
  const heads = [
    [-0.15 * R, top + 0.35 * R, 0.05 * R, 0.105 * R],
    [0.02 * R, top + 0.46 * R, -0.06 * R, 0.115 * R],
    [0.17 * R, top + 0.32 * R, 0.08 * R, 0.095 * R],
    [-0.01 * R, top + 0.27 * R, 0.16 * R, 0.085 * R],
  ];
  const rnd = mulberry32(o.seed ?? 11);
  for (const h of heads) {
    stem.push(curveGeo([V(0, top, 0), V(h[0] * 0.45, top + (h[1] - top) * 0.55, h[2] * 0.4), V(h[0], h[1] - 0.04 * R, h[2])], 0.012 * R, 10, 5));
    for (let i = 0; i < 15; i++) {
      const th = rnd() * TAU, ph = Math.acos(2 * rnd() - 1), rr = h[3] * (0.72 + 0.3 * rnd());
      const sx = h[0] + Math.sin(ph) * Math.cos(th) * rr, sy = h[1] + Math.cos(ph) * rr * 0.8, sz = h[2] + Math.sin(ph) * Math.sin(th) * rr;
      const tgt = rnd() < 0.45 ? f1 : (rnd() < 0.6 ? f2 : f3);
      tgt.push(xsph(0.038 * R * (0.8 + 0.35 * rnd()), sx, sy, sz, 1, 1, 1, 8));
    }
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.35 + rnd() * 0.25;
    const tgt = i % 2 === 0 ? leafA : leafB;
    addLeaf(tgt, (0.19 + rnd() * 0.05) * R, 0.15 * R, Math.cos(a) * 0.04, top + 0.03 + (i % 3) * 0.03, Math.sin(a) * 0.04, a, -(0.95 + rnd() * 0.3), 0.05);
  }
  merge(g, stem, toon(0x4c8f62));
  merge(g, leafA, new THREE.MeshToonMaterial({ color: 0x3a8a68, side: THREE.DoubleSide }));
  merge(g, leafB, new THREE.MeshToonMaterial({ color: 0x57ab80, side: THREE.DoubleSide }));
  merge(g, f1, toon(0xb3a6ff));
  merge(g, f2, toon(0x8fc7ff));
  merge(g, f3, toon(0xffb3d1));
  blob(parent, x + 0.03, z + 0.03, potR * 3.2, potR * 3.0, { y: 0.158 + (o.dz || 0), opacity: 0.42 });
  return g;
}

function makeMonstera(parent, x, z, o = {}) {
  const g = new THREE.Group(); g.position.set(x, SW, z); g.rotation.y = o.ry || 0; parent.add(g);
  const R = o.R ?? 1;
  const potR = 0.185 * R, potH = 0.30 * R;
  potBase(g, potR, potH, o.pot ?? 0xf1ddb9, o.rim ?? 0xffe9c8);
  const top = potH + 0.02;
  const stem = [], leafA = [], leafB = [];
  const rnd = mulberry32(o.seed ?? 23);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.3 + rnd() * 0.3;
    const reach = (0.16 + rnd() * 0.14) * R, hh = (0.42 + rnd() * 0.36) * R;
    const bx = Math.cos(a) * reach, bz = Math.sin(a) * reach;
    stem.push(curveGeo([V(0, top, 0), V(bx * 0.4, top + hh * 0.6, bz * 0.4), V(bx, top + hh, bz)], 0.013 * R, 10, 5));
    const L = (0.30 + rnd() * 0.10) * R, W = L * 0.95;
    const tgt = i % 2 === 0 ? leafA : leafB;
    addLeaf(tgt, L, W, bx, top + hh - 0.015, bz, a, -(0.55 + rnd() * 0.35), 0.12);
  }
  merge(g, stem, toon(0x3f8a62));
  merge(g, leafA, new THREE.MeshToonMaterial({ color: 0x2b8064, side: THREE.DoubleSide }));
  merge(g, leafB, new THREE.MeshToonMaterial({ color: 0x49a57f, side: THREE.DoubleSide }));
  // lighter midribs
  blob(parent, x + 0.03, z + 0.03, potR * 3.4, potR * 3.2, { y: 0.158 + (o.dz || 0), opacity: 0.44 });
  return g;
}

function makeSnakePlant(parent, x, z, o = {}) {
  const g = new THREE.Group(); g.position.set(x, SW, z); g.rotation.y = o.ry || 0; parent.add(g);
  const R = o.R ?? 1;
  const potR = 0.15 * R, potH = 0.25 * R;
  potBase(g, potR, potH, o.pot ?? 0xfff0d6, o.rim ?? 0xffe0b0);
  const top = potH + 0.02;
  const a = [], b = [];
  const rnd = mulberry32(o.seed ?? 31);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * TAU + rnd() * 0.4;
    const L = (0.34 + rnd() * 0.16) * R;
    addLeaf(i % 2 === 0 ? a : b, L, 0.065 * R, Math.cos(ang) * 0.035, top, Math.sin(ang) * 0.035, ang, -(0.06 + rnd() * 0.3), 0.04);
  }
  merge(g, a, new THREE.MeshToonMaterial({ color: 0x2f8668, side: THREE.DoubleSide }));
  merge(g, b, new THREE.MeshToonMaterial({ color: 0x5fb98a, side: THREE.DoubleSide }));
  blob(parent, x + 0.03, z + 0.03, potR * 3.2, potR * 3.0, { y: 0.1582 + (o.dz || 0), opacity: 0.42 });
  return g;
}

function makeHerbPot(parent, x, z, o = {}) {
  const g = new THREE.Group(); g.position.set(x, SW, z); parent.add(g);
  const R = o.R ?? 1;
  const potR = 0.115 * R, potH = 0.19 * R;
  potBase(g, potR, potH, o.pot ?? 0xff8a72, o.rim ?? 0xffb19c);
  const top = potH + 0.02;
  const a = [], b = [];
  const rnd = mulberry32(o.seed ?? 41);
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * TAU + rnd() * 0.5;
    addLeaf(i % 2 === 0 ? a : b, (0.12 + rnd() * 0.07) * R, 0.08 * R, Math.cos(ang) * 0.025, top, Math.sin(ang) * 0.025, ang, -(0.65 + rnd() * 0.5), 0.05);
  }
  merge(g, a, new THREE.MeshToonMaterial({ color: 0x4e9a70, side: THREE.DoubleSide }));
  merge(g, b, new THREE.MeshToonMaterial({ color: 0x7cc28c, side: THREE.DoubleSide }));
  blob(parent, x + 0.03, z + 0.03, potR * 3.2, potR * 3.0, { y: 0.1584 + (o.dz || 0), opacity: 0.42 });
  return g;
}

function makeCrate(root, x, y, z, w, d, h, colorHex, ry, o = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry || 0; root.add(g);
  const base = new THREE.Color(colorHex);
  const A = [], D = [], L = [];
  A.push(xrb(w, h, d, 0.03, 0, h / 2, 0));
  D.push(xrb(w - 0.07, 0.022, d - 0.07, 0.012, 0, h + 0.008, 0));
  D.push(xrb(0.014, 0.06, 0.13, 0.01, w / 2 - 0.002, h * 0.66, 0));
  D.push(xrb(0.014, 0.06, 0.13, 0.01, -w / 2 + 0.002, h * 0.66, 0));
  D.push(xrb(0.014, 0.06, 0.13, 0.01, 0, h * 0.66, d / 2 - 0.002));
  L.push(xrb(w + 0.02, 0.036, d + 0.02, 0.014, 0, h - 0.008, 0));
  for (const sx of [-0.3, 0, 0.3]) L.push(xrb(0.03, h * 0.66, 0.014, 0.008, sx * w, h * 0.46, d / 2 + 0.003));
  merge(g, A, toon(colorHex));
  merge(g, D, toon(base.clone().multiplyScalar(0.5).getHex()));
  merge(g, L, toon(base.clone().lerp(new THREE.Color(0xffffff), 0.36).getHex()));
  if (o.label) {
    const tex = canvasTexture(256, 80, (c, W, H) => {
      rrect(c, 0, 0, W, H, 12, '#fff4de', 'rgba(16,20,42,0.85)', 5);
      txt(c, o.label, W / 2, 42, 38, o.labelColor || '#26364c', { w: 900 });
    });
    panel(g, tex, w * 0.62, h * 0.36, 0, h * 0.42, d / 2 + 0.012, { alphaTest: 0.3 });
  }
  if (o.bottles) {
    const glass = [], caps = [];
    const by = h - 0.02;
    for (const b of o.bottles) {
      glass.push(xcyl(0.025, 0.03, 0.17, b.x, by + 0.085, b.z, 0, 0, 0, 8));
      glass.push(xcyl(0.011, 0.022, 0.075, b.x, by + 0.2, b.z, 0, 0, 0, 8));
      caps.push(xcyl(0.014, 0.014, 0.022, b.x, by + 0.25, b.z, 0, 0, 0, 8));
    }
    merge(g, glass, toon(o.bottleColor || 0x9a652e));
    merge(g, caps, toon(o.capColor || 0xffd36a));
  }
  return g;
}

function makeCat(parent, x, y, z, ry) {
  const g = new THREE.Group(); g.name = 'sleepingCat'; g.position.set(x, y, z); g.rotation.y = ry; parent.add(g);
  const A = { cream: [], orange: [], brown: [], pink: [], dark: [] };
  // curled sleeping body + head
  A.cream.push(xsph(0.12, 0, 0.072, -0.01, 1.38, 0.72, 1.0, 14));
  A.cream.push(xsph(0.078, 0.125, 0.085, 0.05, 1.0, 0.92, 1.02, 14));
  // calico patches
  A.orange.push(xsph(0.07, -0.07, 0.128, 0.015, 1.25, 0.42, 1.0, 10));
  A.orange.push(xsph(0.05, 0.105, 0.148, 0.05, 1.0, 0.5, 1.0, 10));
  A.brown.push(xsph(0.05, -0.155, 0.088, -0.035, 0.8, 0.66, 0.9, 10));
  A.orange.push(xsph(0.035, -0.03, 0.055, 0.105, 1.0, 0.9, 0.9, 8));
  // ears
  A.orange.push(xf(new THREE.ConeGeometry(0.03, 0.062, 6), { x: 0.085, y: 0.158, z: 0.012, rz: 0.28, rx: -0.16 }));
  A.orange.push(xf(new THREE.ConeGeometry(0.03, 0.062, 6), { x: 0.162, y: 0.152, z: 0.072, rz: 0.28, rx: 0.3 }));
  A.pink.push(xf(new THREE.ConeGeometry(0.016, 0.034, 6), { x: 0.093, y: 0.152, z: 0.03, rz: 0.28, rx: -0.1 }));
  A.pink.push(xf(new THREE.ConeGeometry(0.016, 0.034, 6), { x: 0.162, y: 0.148, z: 0.066, rz: 0.28, rx: 0.2 }));
  // closed eyes, nose, paws
  A.dark.push(xsph(0.010, 0.196, 0.095, 0.022, 0.55, 0.55, 1.25, 8));
  A.dark.push(xsph(0.010, 0.196, 0.095, 0.078, 0.55, 0.55, 1.25, 8));
  A.pink.push(xsph(0.011, 0.204, 0.072, 0.05, 1.1, 0.8, 1.0, 8));
  A.cream.push(xsph(0.036, 0.165, 0.026, 0.024, 1.15, 0.62, 0.85, 8));
  A.cream.push(xsph(0.036, 0.165, 0.026, 0.086, 1.15, 0.62, 0.85, 8));
  // curled tail
  A.cream.push(curveGeo([V(-0.13, 0.05, -0.07), V(-0.195, 0.045, -0.03), V(-0.2, 0.04, 0.06), V(-0.14, 0.035, 0.125), V(-0.04, 0.03, 0.145), V(0.05, 0.03, 0.125)], 0.021, 18, 6));
  A.orange.push(xsph(0.026, 0.055, 0.03, 0.122, 1, 1, 1, 8));
  merge(g, A.cream, toon(0xfff1da));
  merge(g, A.orange, toon(0xf2a45e));
  merge(g, A.brown, toon(0x7a543a));
  merge(g, A.pink, toon(0xffb0a8));
  merge(g, A.dark, toon(0x2a2230));
  return g;
}

function makeACUnit(root, anim, z, o = {}) {
  const g = new THREE.Group(); g.name = 'acUnit'; root.add(g);
  const X = -4.80, D = 0.40, H = 0.60, Wz = 0.86;
  const Y0 = SW + 0.10;
  const cream = toon(0xe6dfcb);
  // concrete feet + body
  merge(g, [xrb(0.42, 0.10, 0.10, 0.02, X, SW + 0.05, z - 0.27), xrb(0.42, 0.10, 0.10, 0.02, X, SW + 0.05, z + 0.27)], toon(0x6c7484));
  rbox(g, D, H, Wz, 0.042, cream, X, Y0 + H / 2, z);
  rbox(g, D + 0.025, 0.04, Wz + 0.025, 0.015, toon(0xc9c1ac), X, Y0 + H + 0.006, z);
  rbox(g, D + 0.02, 0.05, Wz + 0.02, 0.018, toon(0xbdb5a1), X, Y0 + 0.028, z);
  const fx = X - D / 2;
  const fanY = Y0 + H * 0.52;
  // dark fan well + spinning blades + grille
  mesh(g, new THREE.CircleGeometry(0.215, 24), toon(0x1a2436), fx - 0.004, fanY, z, { ry: -PI / 2 });
  const bladeGeos = [];
  for (let k = 0; k < 4; k++) {
    const a = k * TAU / 4 + 0.3;
    bladeGeos.push(xf(new RoundedBoxGeometry(0.022, 0.17, 0.085, 2, 0.022), { x: 0, y: Math.cos(a) * 0.105, z: Math.sin(a) * 0.105, rx: a }));
  }
  const bladeMerged = mergeGeometries(bladeGeos.map((b) => (b.index ? b.toNonIndexed() : b)), false);
  const fan = mesh(g, bladeMerged, toon(0x8a99ae), fx - 0.024, fanY, z);
  mesh(g, new THREE.CylinderGeometry(0.036, 0.036, 0.03, 10), toon(0x3b4658), fx - 0.03, fanY, z, { rz: PI / 2 });
  // grille: rings + crossbars
  const grille = [];
  for (const r of [0.07, 0.135, 0.20]) grille.push(xf(new THREE.TorusGeometry(r, 0.008, 5, 22), { x: fx - 0.048, y: fanY, z, ry: PI / 2 }));
  grille.push(xrb(0.012, 0.44, 0.018, 0.006, fx - 0.05, fanY, z));
  grille.push(xrb(0.012, 0.018, 0.44, 0.006, fx - 0.05, fanY, z));
  merge(g, grille, toon(0xb9b19c));
  const rim = mesh(g, new THREE.TorusGeometry(0.232, 0.02, 6, 26), toon(0xc9c1ac), fx - 0.018, fanY, z, { ry: PI / 2 });
  // side louvres (+z end)
  const louv = [];
  for (let i = 0; i < 5; i++) louv.push(xrb(0.25, 0.018, 0.014, 0.006, X + 0.02, Y0 + H * 0.72 - i * 0.042, z + Wz / 2 + 0.004));
  merge(g, louv, toon(0x3b4658));
  // brand chip on the +z end
  const chipTex = canvasTexture(256, 96, (c, W, Hh) => {
    rrect(c, 0, 0, W, Hh, 14, '#f4ecd8', 'rgba(16,20,42,0.85)', 5);
    txt(c, '雨宿り空調', W / 2, 34, 32, '#2a3a52', { w: 900 });
    txt(c, 'AMAYADORI AIR  ·  OUTDOOR', W / 2, 68, 14, '#6a7a90', { w: 700, f: FONT_LATIN, ls: 1.5 });
  });
  panel(g, chipTex, 0.28, 0.105, X + 0.02, Y0 + 0.17, z + Wz / 2 + 0.004);
  // insulated pipes + drain hose up the wall (toward store wall x=-4.55)
  const pipePts = [V(X + 0.05, Y0 + H + 0.02, z + Wz * 0.3), V(X - 0.02, Y0 + H + 0.14, z + Wz * 0.36), V(-4.63, Y0 + H + 0.22, z + Wz * 0.36), V(-4.615, 2.0, z + Wz * 0.36), V(-4.6, 2.22, z + Wz * 0.36), V(-4.52, 2.32, z + Wz * 0.36)];
  mesh(g, curveGeo(pipePts, 0.026, 28, 6), toon(0xd9ceb2));
  mesh(g, curveGeo([V(X - 0.1, Y0 + H * 0.2, z - Wz * 0.32), V(X - 0.24, Y0 - 0.02, z - Wz * 0.32), V(X - 0.34, SW + 0.02, z - Wz * 0.32)], 0.013, 12, 5), toon(0x7a8496));
  // tiny green LED
  mesh(g, new THREE.SphereGeometry(0.012, 6, 5), glow(0x86ffb6, 1.6), X - D / 2 - 0.008, Y0 + 0.12, z + Wz * 0.34);
  anim.push((t, dt) => { fan.rotation.x += dt * 2.2; });
  return g;
}

function buildFence(root) {
  const g = new THREE.Group(); g.name = 'alleyFence'; root.add(g);
  const FX = -7.27;
  const postsZ = [0.62, -0.25, -1.15, -2.05, -2.95, -3.85, -4.75];
  const tall = { '0.62': 2.3, '-1.15': 1.98, '-2.95': 1.98 };
  const A = [], B = [], C = [], S = [];
  for (const pz of postsZ) {
    const hh = tall[pz] || 0.92;
    A.push(xrb(0.085, hh, 0.085, 0.02, FX, SW + hh / 2, pz));
    C.push(xrb(0.115, 0.036, 0.115, 0.012, FX, SW + hh + 0.012, pz));
    S.push(xrb(0.15, 0.09, 0.15, 0.02, FX, SW + 0.045, pz));
  }
  // two long rails
  for (const y of [SW + 0.80, SW + 0.50]) {
    B.push(xrb(0.045, 0.085, 5.56, 0.018, FX, y, -2.05));
    B.push(xrb(0.03, 0.028, 5.54, 0.012, FX - 0.015, y + 0.052, -2.05));
  }
  merge(g, A, toon(0x5a4034));
  merge(g, B, toon(0x8a6a4c));
  merge(g, C, toon(0xb08a62));
  merge(g, S, toon(0x6c7688));
  blob(root, FX, -2.05, 0.42, 6.0, { y: 0.159, opacity: 0.3 });
}

function paintNorenPanel(chars, idx) {
  return canvasTexture(256, 384, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    rrect(c, 0, 0, W, H, 10, '#1b3054', 'rgba(12,16,32,0.95)', 8);
    c.save(); roundRect(c, 4, 4, W - 8, H - 8, 8); c.clip();
    // woven texture: subtle vertical threads
    c.globalAlpha = 0.07; c.strokeStyle = '#ffffff'; c.lineWidth = 2;
    for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(14 + i * 28, 0); c.lineTo(14 + i * 28, H); c.stroke(); }
    c.globalAlpha = 1;
    // top sleeve band + bottom hem
    c.fillStyle = '#13233f'; c.fillRect(0, 0, W, 30);
    c.fillStyle = '#ff8a6a'; c.fillRect(0, H - 26, W, 8);
    c.fillStyle = '#8fe6d4'; c.fillRect(0, H - 14, W, 3);
    // rain drops pattern
    c.globalAlpha = 0.16; c.fillStyle = '#bcd8ff';
    for (let i = 0; i < 4; i++) { dropPath(c, 44 + (i % 2) * 168, 52 + Math.floor(i / 2) * 42, 7); c.fill(); }
    c.globalAlpha = 1;
    // vertical characters
    const n = chars.length;
    const size = n > 1 ? 118 : 132;
    const total = n * size * 1.03;
    const startY = 28 + (300 - total) / 2 + size * 0.5;
    vtext(c, chars, W / 2, startY, size, '#fff2d4', { w: 900, lh: 1.03 });
    if (n === 1) {
      circle(c, W / 2, 318, 20, '#ff8a6a');
      drawUmbrella(c, W / 2, 323, 11, '#1b3054');
    } else {
      drawStar(c, W / 2, 336, 8, 5, 3.5); c.fillStyle = '#8fe6d4'; c.fill();
    }
    c.restore();
  });
}

function paintNorenBack() {
  return canvasTexture(256, 384, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    rrect(c, 0, 0, W, H, 10, '#1b3054', 'rgba(12,16,32,0.95)', 8);
    c.save(); roundRect(c, 4, 4, W - 8, H - 8, 8); c.clip();
    c.globalAlpha = 0.07; c.strokeStyle = '#ffffff'; c.lineWidth = 2;
    for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(14 + i * 28, 0); c.lineTo(14 + i * 28, H); c.stroke(); }
    c.globalAlpha = 1;
    c.fillStyle = '#13233f'; c.fillRect(0, 0, W, 30);
    c.fillStyle = '#ff8a6a'; c.fillRect(0, H - 26, W, 8);
    c.fillStyle = '#8fe6d4'; c.fillRect(0, H - 14, W, 3);
    c.globalAlpha = 0.16; c.fillStyle = '#bcd8ff';
    for (let i = 0; i < 4; i++) { dropPath(c, 44 + (i % 2) * 168, 74 + Math.floor(i / 2) * 46, 7); c.fill(); }
    c.globalAlpha = 1;
    // plain crest (umbrella mark) + stitch — no lettering, so rear orbit never shows mirrored text
    circle(c, W / 2, 190, 48, null, 'rgba(255,242,212,0.5)', 4);
    drawUmbrella(c, W / 2, 197, 25, 'rgba(255,242,212,0.85)');
    c.fillStyle = 'rgba(143,230,212,0.7)'; c.fillRect(W / 2 - 26, 268, 52, 4);
    c.fillStyle = 'rgba(255,242,212,0.45)'; c.fillRect(W / 2 - 12, 284, 24, 4);
    c.restore();
  });
}

function paintLantern() {
  return canvasTexture(256, 320, (c, W, H) => {
    c.fillStyle = '#ff7a3e'; c.fillRect(0, 0, W, H);
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(120,20,10,0.55)'); g.addColorStop(0.22, 'rgba(255,150,60,0)'); g.addColorStop(0.5, 'rgba(255,236,170,0.5)'); g.addColorStop(0.78, 'rgba(255,150,60,0)'); g.addColorStop(1, 'rgba(100,16,8,0.6)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // bamboo ribs
    c.strokeStyle = 'rgba(100,24,12,0.5)'; c.lineWidth = 4;
    for (let i = 1; i < 8; i++) { c.beginPath(); c.moveTo(0, i * 40); c.lineTo(W, i * 40); c.stroke(); }
    // vertical copy
    vtext(c, '横丁', W / 2, 118, 96, '#3a140d', { w: 900, lh: 1.06 });
    circle(c, W / 2, 258, 22, '#fff3d6');
    drawUmbrella(c, W / 2, 263, 12, '#c83a26');
    c.fillStyle = '#2a1410'; c.fillRect(0, 0, W, 14); c.fillRect(0, H - 16, W, 16);
  });
}

function buildAlley(root, anim) {
  // ── fence along the outer edge ───────────────────────────
  buildFence(root);

  // ── AC outdoor units against the store's left wall (x≈-4.8, fan facing -x) ──
  makeACUnit(root, anim, -0.98);
  makeACUnit(root, anim, -2.42);
  // a third low vent/AC at the back of the alley, mostly for orbit views
  makeACUnit(root, anim, -3.86, { small: true });

  // ── pipes / meter on the wall near the mouth ─────────────
  const pipeMat = toon(0xb9b8ac);
  mesh(root, curveGeo([V(-4.61, 2.92, 0.44), V(-4.61, 2.4, 0.44), V(-4.61, 1.2, 0.44), V(-4.61, 0.3, 0.44), V(-4.7, 0.2, 0.43), V(-4.78, 0.18, 0.42)], 0.042, 26, 8), pipeMat);
  merge(root, [xtor(0.05, 0.012, -4.61, 0.95, 0.44, PI / 2, 0, 0, 6), xtor(0.05, 0.012, -4.61, 1.95, 0.44, PI / 2, 0, 0, 6), xtor(0.05, 0.012, -4.61, 2.72, 0.44, PI / 2, 0, 0, 6), xrb(0.05, 0.05, 0.14, 0.012, -4.585, 0.95, 0.44), xrb(0.05, 0.05, 0.14, 0.012, -4.585, 1.95, 0.44), xrb(0.05, 0.05, 0.14, 0.012, -4.585, 2.72, 0.44)], toon(0x7a8496));
  // gas meter box + dial
  rbox(root, 0.14, 0.25, 0.21, 0.03, toon(0xdcd6c6), -4.62, 0.93, 0.06);
  const meterTex = canvasTexture(256, 256, (c, W, H) => {
    rrect(c, 0, 0, W, H, 22, '#f2ecd9', 'rgba(16,20,42,0.9)', 8);
    txt(c, 'ガスメーター', 128, 44, 30, '#2b3a52', { w: 900 });
    circle(c, 128, 128, 62, '#fff8e8', 'rgba(16,20,42,0.85)', 8);
    c.strokeStyle = '#2b3a52'; c.lineWidth = 6; c.beginPath(); c.arc(128, 128, 46, PI * 0.8, PI * 2.1); c.stroke();
    c.strokeStyle = '#e8544c'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.moveTo(128, 128); c.lineTo(162, 96); c.stroke();
    c.fillStyle = '#2b3a52'; c.beginPath(); c.arc(128, 128, 8, 0, TAU); c.fill();
    txt(c, '雨宿り町 三丁目', 128, 222, 24, '#5a6478', { w: 700 });
  });
  panel(root, meterTex, 0.20, 0.20, -4.70, 0.93, 0.06, { ry: -PI / 2, alphaTest: 0.3 });

  // ── crates + cat + bottles near the alley mouth ──────────
  // stack A (cat's perch): coral crate + mint crate
  makeCrate(root, -5.46, SW, 0.30, 0.46, 0.33, 0.28, 0xe5594f, 0.08, { label: 'あまやどりコーラ', labelColor: '#b23a2e' });
  makeCrate(root, -5.46, SW + 0.28, 0.29, 0.44, 0.31, 0.27, 0x63b9a3, 0.16, { label: 'サイダー', labelColor: '#0f5a62' });
  // crate B: mustard with amber bottles
  const bt = [];
  for (let ix = 0; ix < 3; ix++) for (let iz = 0; iz < 2; iz++) bt.push({ x: (ix - 1) * 0.115, z: (iz - 0.5) * 0.115 });
  makeCrate(root, -5.94, SW, 0.42, 0.44, 0.32, 0.27, 0xf2c14f, 0.2, { bottles: bt, bottleColor: 0x9a652e, capColor: 0xffd36a, label: 'みかん', labelColor: '#b0641c' });
  // stack C deeper in the mouth (glimpsed through the gap)
  makeCrate(root, -6.42, SW, -0.62, 0.48, 0.34, 0.28, 0x2e8a8c, -0.16, { label: 'ほうじ茶', labelColor: '#4a2c17' });
  makeCrate(root, -6.40, SW + 0.28, -0.60, 0.44, 0.32, 0.26, 0xf3e3c2, -0.05, { label: 'ゆず', labelColor: '#7b6a1d' });
  makeCrate(root, -6.95, SW, 0.02, 0.42, 0.30, 0.26, 0xe5594f, 0.32);
  // cat curled on top of stack A
  const cat = makeCat(root, -5.45, SW + 0.55, 0.30, -0.72);
  anim.push((t) => { const s = 1 + 0.014 * Math.sin(t * 1.5); cat.scale.set(s, 1 + 0.03 * Math.sin(t * 1.5), s); });
  blob(root, -5.5, 0.42, 1.35, 1.05, { y: 0.1575, opacity: 0.5 });
  blob(root, -6.55, -0.6, 0.8, 0.7, { y: 0.1578, opacity: 0.42 });

  // ── potted plants around the mouth & deeper ──────────────
  makeHydrangea(root, -5.44, 1.22, { R: 1.02, pot: 0x2e7d88, rim: 0x4aa0a8, seed: 5 });
  makeHerbPot(root, -4.98, 1.27, { R: 1.0, pot: 0xff8a72, rim: 0xffb19c, seed: 7 });
  makeMonstera(root, -5.48, -0.2, { R: 1.05, pot: 0x1e5d68, rim: 0x2e8a8c, seed: 9, ry: 0.4 });
  makeHerbPot(root, -7.15, 1.27, { R: 0.9, pot: 0x2e7d88, rim: 0x4aa0a8, seed: 13 });
  makeSnakePlant(root, 3.74, 1.48, { R: 1.0, pot: 0xfff0d6, rim: 0xffdfa8, seed: 3, ry: 0.4 });
  makeHydrangea(root, -6.75, -1.8, { R: 0.95, pot: 0xe8a23a, rim: 0xffc56a, seed: 17, ry: 0.5 });
  makeMonstera(root, -6.55, -3.15, { R: 1.1, pot: 0xffe9c6, rim: 0xffd7a2, seed: 19, ry: -0.4 });
  makeSnakePlant(root, -5.05, -3.5, { R: 0.9, pot: 0x2e7d88, rim: 0x4aa0a8, seed: 21 });
  makeHerbPot(root, 2.72, -5.95, { R: 1.1, pot: 0xff8a72, rim: 0xffb19c, seed: 27 });

  // ── noren, top beam, hanging red lantern ─────────────────
  const WX = -5.92, WZ = 0.82;
  blob(root, WX + 0.02, WZ + 0.05, 0.38, 0.36, { y: 0.158, opacity: 0.5 });
  rbox(root, 0.13, 0.10, 0.13, 0.02, toon(0x6c7688), WX, SW + 0.05, WZ);
  rbox(root, 0.085, 2.46, 0.085, 0.018, toon(0x5a4034), WX, SW + 1.25, WZ);
  mesh(root, new THREE.SphereGeometry(0.055, 10, 8), toon(0xe7bd72), WX, 2.64, WZ);
  // beam from the post to the store's front-left corner
  rbox(root, 1.48, 0.08, 0.09, 0.02, toon(0x4a332b), -5.22, 2.57, 0.83);
  rbox(root, 0.10, 0.24, 0.13, 0.02, toon(0x2b3850), -4.53, 2.57, 0.81);
  rbox(root, 0.12, 0.075, 0.12, 0.018, toon(0xe7bd72), WX, 2.60, WZ);
  // brass rod + 4 noren panels (pivot at top so they can sway)
  mesh(root, new THREE.CylinderGeometry(0.014, 0.014, 1.34, 8), toon(0xe7bd72), -5.31, 2.435, 0.848, { rz: PI / 2 });
  const panelText = ['あま', 'やど', 'り横', '丁'];
  const backTex = paintNorenBack();
  const pivots = [];
  for (let i = 0; i < 4; i++) {
    const pv = new THREE.Group();
    pv.position.set(-5.79 + i * 0.31, 2.44, 0.848);
    root.add(pv);
    const tex = paintNorenPanel(panelText[i], i);
    panel(pv, tex, 0.30, 0.45, 0, -0.228, 0.0015, { alphaTest: 0.35 });
    panel(pv, backTex, 0.30, 0.45, 0, -0.228, -0.0015, { alphaTest: 0.35, ry: PI });
    pivots.push(pv);
  }
  // red paper lantern hanging under the beam near the store corner
  const lan = new THREE.Group();
  lan.position.set(-4.62, 2.16, 0.975);
  root.add(lan);
  const lanPts = [[0.045, 0.155], [0.082, 0.12], [0.102, 0.055], [0.106, 0], [0.102, -0.055], [0.082, -0.12], [0.045, -0.155]].map((p) => new THREE.Vector2(p[0], p[1]));
  const lanMesh = new THREE.Mesh(new THREE.LatheGeometry(lanPts, 18), new THREE.MeshBasicMaterial({ map: paintLantern(), toneMapped: false }));
  lanMesh.rotation.y = PI;
  lan.add(lanMesh);
  mesh(lan, new THREE.CylinderGeometry(0.052, 0.06, 0.036, 12), toon(0x1c1a22), 0, 0.168, 0);
  mesh(lan, new THREE.CylinderGeometry(0.06, 0.052, 0.036, 12), toon(0x1c1a22), 0, -0.168, 0);
  mesh(lan, new THREE.TorusGeometry(0.062, 0.01, 5, 16), toon(0xe7bd72), 0, 0.148, 0, { rx: PI / 2 });
  mesh(lan, new THREE.CylinderGeometry(0.006, 0.006, 0.2, 5), toon(0x2a2230), 0, 0.28, 0);
  mesh(lan, new THREE.CylinderGeometry(0.014, 0.022, 0.11, 6), toon(0xffb054), 0, -0.235, 0);
  addGlowSprite(lan, 0xff9a52, 1.35, 0, 0.02, 0.12, 0.34);
  poolQuad(root, -4.74, 1.12, 1.35, 1.0, 0xff9a52, 0.22, 0.1648);
  anim.push((t) => {
    lan.rotation.z = 0.035 * Math.sin(t * 1.1 + 0.4);
    lan.rotation.x = 0.03 * Math.sin(t * 1.6);
  });

  // ── strings of warm bulbs ────────────────────────────────
  const wireG = [], socketG = [], bulbG = [], capG = [];
  const addString = (ax, ay, az, bx, by, bz, sag, n, glowSprites) => {
    const a = V(ax, ay, az), b = V(bx, by, bz);
    wireG.push(wireGeo(a, b, sag, 0.008, 28, 4));
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 1);
      const p = a.clone().lerp(b, t);
      p.y -= sag * 4 * t * (1 - t);
      socketG.push(xcyl(0.014, 0.018, 0.045, p.x, p.y - 0.024, p.z, 0, 0, 0, 6));
      bulbG.push(xsph(0.034, p.x, p.y - 0.072, p.z, 1, 1.15, 1, 8));
      capG.push(xcyl(0.016, 0.02, 0.02, p.x, p.y - 0.118, p.z, 0, 0, 0, 6));
      if (glowSprites) addGlowSprite(root, 0xffcf88, 0.62, p.x, p.y - 0.075, p.z + 0.03, 0.34);
    }
  };
  addString(-7.27, 2.32, 0.64, -5.92, 2.52, 0.86, 0.24, 7, true);
  addString(-4.62, 2.4, -0.95, -7.27, 2.02, -1.2, 0.3, 7, false);
  addString(-4.62, 2.34, -2.55, -7.27, 2.02, -3.0, 0.28, 6, false);
  merge(root, wireG, toon(0x1c2740));
  merge(root, socketG, toon(0x2a3348));
  merge(root, bulbG, glow(0xffd58a, 2.5));
  merge(root, capG, toon(0x3a2c28));

  // ── rear service-yard touch near pole B ──────────────────
  makeCrate(root, 2.62, SW, -5.22, 0.48, 0.36, 0.29, 0x2e8a8c, 0.28, { label: 'あまやどり', labelColor: '#0f5a62' });
  makeCrate(root, 2.64, SW + 0.29, -5.21, 0.44, 0.33, 0.27, 0xe5594f, 0.2, { label: 'コーラ', labelColor: '#b23a2e' });
  makeCrate(root, 2.72, SW, -5.86, 0.42, 0.31, 0.26, 0xf2c14f, -0.25);
  makeCrate(root, 2.36, SW, -6.62, 0.42, 0.30, 0.26, 0x63b9a3, 0.5);
  blob(root, 2.6, -5.45, 1.15, 1.5, { y: 0.1578, opacity: 0.45 });
}

// @@MORE_BUILDERS@@

function buildVending(root, anim) {
  // Moved per lead layout update: hero pair on the front-right corner sidewalk,
  // FACING +z (toward the default camera). A = hot (cream/coral), B = cold (teal/mint).
  // World: A x[2.14,2.82], B x[2.86,3.54], z[0.94,1.66] (fronts z≈1.66), y 0.14–2.06.
  const ZC = 1.30;
  const frontTex = { hot: paintVendFront(VEND.hot), cold: paintVendFront(VEND.cold) };
  const sideTex = { hot: paintVendSide(VEND.hot), cold: paintVendSide(VEND.cold) };
  const coinTex = paintCoinFace();
  const flapTex = paintFlapFace();
  const sprites = [];
  const machineDefs = [
    { m: VEND.hot, xc: 2.48 },
    { m: VEND.cold, xc: 3.20 },
  ];
  for (let di = 0; di < machineDefs.length; di++) {
    const { m, xc } = machineDefs[di];
    const g = new THREE.Group();
    g.name = 'vending_' + m.id;
    g.position.set(xc, 0, ZC);          // local: +z = front toward camera, +x = viewer-right side
    root.add(g);
    const bodyMat = toon(m.bodyHex);
    const accentMat = toon(m.accentHex);

    blob(root, xc, 1.36, 1.06, 1.0, { y: 0.1585 + di * 0.001, opacity: 0.62, yaw: 0.05 });
    // dark plinth + rounded body + accent top cap
    rbox(g, 0.64, 0.075, 0.68, 0.024, toon(0x1a2438), 0, 0.172, 0);
    rbox(g, 0.68, 1.80, 0.72, 0.07, bodyMat, 0, 1.10, 0, { name: 'vend_body' });
    rbox(g, 0.72, 0.06, 0.755, 0.028, accentMat, 0, 2.0, 0.0);
    // painted front (slender 0.63 × 1.68)
    panel(g, frontTex[m.id], 0.63, 1.68, 0, 1.10, 0.3665, { alphaTest: 0.45 });
    // painted right/left sides so both machines read from any orbit
    panel(g, sideTex[m.id], 0.64, 1.70, 0.3465, 1.10, 0, { ry: PI / 2 });
    panel(g, sideTex[m.id], 0.64, 1.70, -0.3465, 1.10, 0, { ry: -PI / 2 });
    // coin / bill unit — viewer-right of front, protruding 3D
    rbox(g, 0.15, 0.25, 0.05, 0.02, toon(0x1d2b3f), 0.17, 0.58, 0.388);
    panel(g, coinTex, 0.14, 0.236, 0.17, 0.58, 0.4145);
    // retrieval flap — viewer-left / bottom, protruding 3D
    rbox(g, 0.36, 0.125, 0.05, 0.024, toon(0x16233a), -0.07, 0.34, 0.388);
    panel(g, flapTex, 0.34, 0.104, -0.07, 0.34, 0.4145);
    // soft emissive spill in front of the glowing window + warm/cool pool on the pavement
    const sp = addGlowSprite(g, m.glowHex, 1.45, 0, 1.2, 0.84, 0.12);
    sprites.push(sp);
    poolQuad(root, xc, 2.06, 1.15, 1.3, m.poolHex, di === 0 ? 0.20 : 0.18, 0.1638 + di * 0.0012);
  }
  // one shared colored point light for the vending glow (budget: 1)
  const vlight = new THREE.PointLight(0xffe2c8, 2.2, 5.0, 2);
  vlight.position.set(2.86, 1.3, 2.1);
  root.add(vlight);
  anim.push((t) => {
    sprites[0].material.opacity = 0.12 + 0.018 * Math.sin(t * 1.6);
    sprites[1].material.opacity = 0.11 + 0.016 * Math.sin(t * 2.05 + 1.1) + (Math.sin(t * 11.3) > 0.992 ? 0.04 : 0);
  });
}

// @@END@@
