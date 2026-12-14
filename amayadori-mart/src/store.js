import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  PALETTE, FONT_JP, FONT_LATIN, toon, basic, glow, canvasTexture, roundRect, addGlowSprite, addContactShadow, mulberry32,
} from './lib.js';
import {
  makeMainSignTexture, makeSideSignTexture, makeBladeSignTexture,
  makeLogoStickerTexture, makeHoursStickerTexture, makeServicesStickerTexture,
  makeRainStickerTexture, makeDoorBandTexture, makeMatTexture,
  makeWallPosterTexture, makeSidePosterTexture, makeAddressPlateTexture,
} from './store-art.js';

// ─────────────────────────────────────────────────────────────
//  store.js — the あまやどりマート shell: facade, glass, doors,
//  wrap-around side glazing, fascia lightboxes, canopy & doormat.
//  No roof: a collectible open-top cutaway so the lit interior shows.
// ─────────────────────────────────────────────────────────────

const FLOOR = 0.25;

function cylinderBetween(parent, a, b, radius, mat, radial = 8) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, radial, 1), mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeGlassMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTint: { value: new THREE.Color(0x8fd4e4) },
      uWarm: { value: new THREE.Color(0xffe6bb) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWPos;
      varying vec3 vWNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        vWNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTint;
      uniform vec3 uWarm;
      varying vec2 vUv;
      varying vec3 vWPos;
      varying vec3 vWNormal;
      void main() {
        vec3 V = normalize(cameraPosition - vWPos);
        float f = pow(1.0 - abs(dot(normalize(vWNormal), V)), 3.0);
        float diag = sin((vWPos.x * 0.85 + vWPos.y * 1.62) * 2.1 + 0.8);
        float band = smoothstep(0.86, 1.0, diag) * 0.62;
        band += smoothstep(0.965, 1.0, sin((vWPos.x * 0.55 + vWPos.y * 1.1) * 3.7 + 2.2)) * 0.38;
        float edgeRim = smoothstep(0.90, 1.0, vUv.y) * 0.09 + smoothstep(0.10, 0.0, vUv.y) * 0.06;
        vec3 col = mix(uTint, uWarm, clamp(band * 0.7, 0.0, 1.0));
        float alpha = 0.045 + f * 0.17 + band * 0.095 + edgeRim;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.42));
      }
    `,
  });
}

function decal(parent, tex, w, h, x, y, z, rotY = 0, order = 7, opacity = 1) {
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  if (rotY) m.rotation.y = rotY;
  m.renderOrder = order;
  parent.add(m);
  return m;
}

export function buildStore(ctx) {
  const group = new THREE.Group();
  group.name = 'store';

  // ── materials ─────────────────────────────────────────────
  const exterior = toon(0x1e4b59, { emissive: 0x0a1b22, emissiveIntensity: 0.62 });
  const exteriorDeep = toon(0x143742, { emissive: 0x07141a, emissiveIntensity: 0.55 });
  const exteriorPanel = toon(0x27606b, { emissive: 0x0b2027, emissiveIntensity: 0.55 });
  const creamTrim = toon(0xf3e4c2, { emissive: 0x4a3b24, emissiveIntensity: 0.68 });
  const brassMat = toon(0xcb9e5c, { emissive: 0x3d2a11, emissiveIntensity: 0.65 });
  const frameMat = toon(0x2b3e49, { emissive: 0x0a1116, emissiveIntensity: 0.6 });
  const frameLight = toon(0x506571, { emissive: 0x0d161a, emissiveIntensity: 0.5 });
  const warmWall = toon(0xf1e2c4, { emissive: 0x4d3b22, emissiveIntensity: 0.62 });
  const floorGapMat = basic(0xedddb9);
  const glassMat = makeGlassMaterial();

  // ── 1. Store slab, entrance step, floor-gap strips ─────────
  {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.11, 5.73), toon(0x3b4d5d, { emissive: 0x080c12, emissiveIntensity: 0.4 }));
    slab.position.set(-1.30, 0.195, -2.085); group.add(slab);
    // little shadow reveal where the shop meets the pavement
    addContactShadow(group, -1.30, 0.88, 7.2, 0.9, 0.147, 0.55);

    // entrance step + metal threshold
    addRBoxLocal(group, 1.48, 0.095, 0.27, 0.026, toon(0x526273, { emissive: 0x0c1219, emissiveIntensity: 0.45 }), 0.77, 0.1875, 0.875, 3);
    addRBoxLocal(group, 1.37, 0.014, 0.17, 0.006, frameLight, 0.77, 0.241, 0.86, 2);
    // warm tile strips filling gaps beyond the interior overlay
    const strip1 = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 5.22), floorGapMat);
    strip1.rotation.x = -Math.PI / 2; strip1.position.set(1.742, 0.256, -2.03); group.add(strip1);
    const strip2 = new THREE.Mesh(new THREE.PlaneGeometry(5.86, 0.16), floorGapMat);
    strip2.rotation.x = -Math.PI / 2; strip2.position.set(-1.31, 0.256, 0.664); group.add(strip2);
  }

  // ── 2. Structural walls (interior faces warm cream) ────────
  {
    // left wall
    const leftGeo = new THREE.BoxGeometry(0.20, 2.88, 5.73);
    const leftMats = [warmWall, exterior, exteriorDeep, exteriorDeep, exterior, exteriorDeep]; // +x,-x,+y,-y,+z,-z
    const left = new THREE.Mesh(leftGeo, leftMats);
    left.position.set(-4.45, 1.58, -2.085); group.add(left);
    // back wall
    const backGeo = new THREE.BoxGeometry(6.50, 2.88, 0.16);
    const backMats = [exterior, exterior, exteriorDeep, exteriorDeep, warmWall, exterior]; // +z inner
    const back = new THREE.Mesh(backGeo, backMats);
    back.position.set(-1.30, 1.58, -4.87); group.add(back);

    // top cutaway caps (open-top model rim)
    const capB = addRBoxLocal(group, 6.74, 0.085, 0.25, 0.028, exteriorDeep, -1.30, 3.06, -4.88, 3);
    const capL = addRBoxLocal(group, 0.26, 0.085, 5.78, 0.028, exteriorDeep, -4.44, 3.06, -2.085, 3);
    const capR = addRBoxLocal(group, 0.21, 0.085, 5.66, 0.028, exteriorDeep, 1.855, 3.06, -2.08, 3);
    // slim cream pinline along the cut rim
    addRBoxLocal(group, 6.60, 0.022, 0.02, 0.009, creamTrim, -1.30, 3.105, -4.76, 2);
    addRBoxLocal(group, 0.02, 0.022, 5.52, 0.009, creamTrim, -4.325, 3.105, -2.085, 2);
    addRBoxLocal(group, 0.02, 0.022, 5.50, 0.009, creamTrim, 1.78, 3.105, -2.08, 2);

    // exterior cladding details: base tile band + pinline on left & back
    const baseBandL = addRBoxLocal(group, 0.035, 0.62, 5.60, 0.012, exteriorPanel, -4.558, 0.48, -2.085, 2);
    const creamL = addRBoxLocal(group, 0.045, 0.035, 5.62, 0.014, creamTrim, -4.565, 0.80, -2.085, 2);
    for (let z = -4.4; z <= 0.4; z += 0.8) addRBoxLocal(group, 0.02, 0.50, 0.02, 0.008, exteriorDeep, -4.582, 0.48, z, 2);
    const baseBandB = addRBoxLocal(group, 6.42, 0.62, 0.035, 0.012, exteriorPanel, -1.30, 0.48, -4.958, 2);
    addRBoxLocal(group, 6.44, 0.035, 0.045, 0.014, creamTrim, -1.30, 0.80, -4.965, 2);
    // small dark roof/plant deck strip at rear
    addRBoxLocal(group, 6.40, 0.075, 0.44, 0.03, exteriorDeep, -1.30, 3.115, -4.68, 3);
    addRBoxLocal(group, 0.85, 0.22, 0.34, 0.04, toon(0x77838e, { emissive: 0x11161b, emissiveIntensity: 0.35 }), -3.45, 3.26, -4.68, 3);
    addRBoxLocal(group, 0.56, 0.16, 0.28, 0.035, toon(0x89949a, { emissive: 0x11161b, emissiveIntensity: 0.35 }), 0.2, 3.23, -4.70, 3);
    for (let i = 0; i < 4; i++) addRBoxLocal(group, 0.035, 0.11, 0.28, 0.012, exteriorDeep, 0.06 + i * 0.1, 3.235, -4.55, 2);
    // tiny vent pipe
    cylinderBetween(group, new THREE.Vector3(-1.2, 3.16, -4.70), new THREE.Vector3(-1.2, 3.46, -4.70), 0.04, frameMat, 8);
    cylinderBetween(group, new THREE.Vector3(-1.31, 3.46, -4.70), new THREE.Vector3(-1.09, 3.46, -4.70), 0.045, frameMat, 8);
  }

  // ── 3. Front facade: kickplate, posts, frames, glazing ─────
  {
    // deep-teal kickplate under the big window
    addRBoxLocal(group, 4.32, 0.34, 0.13, 0.025, exterior, -2.11, 0.31, 0.79, 3);
    addRBoxLocal(group, 4.34, 0.032, 0.045, 0.012, creamTrim, -2.11, 0.455, 0.862, 2);
    for (let x = -4.0; x <= -0.2; x += 0.76) addRBoxLocal(group, 0.022, 0.27, 0.022, 0.008, exteriorDeep, x, 0.31, 0.858, 2);

    // corner posts and right panel
    addRBoxLocal(group, 0.29, 2.88, 0.175, 0.035, exterior, -4.405, 1.58, 0.80, 3);
    addRBoxLocal(group, 0.155, 2.88, 0.175, 0.03, exterior, 1.875, 1.58, 0.80, 3);
    addRBoxLocal(group, 0.30, 2.88, 0.16, 0.028, exterior, 1.65, 1.58, 0.79, 3);
    // cream pinlines on posts
    addRBoxLocal(group, 0.025, 2.60, 0.03, 0.01, creamTrim, -4.535, 1.56, 0.893, 2);
    addRBoxLocal(group, 0.024, 2.42, 0.03, 0.01, creamTrim, 1.655, 1.56, 0.873, 2);
    addRBoxLocal(group, 0.024, 2.42, 0.03, 0.01, creamTrim, 1.786, 1.56, 0.873, 2);
    addRBoxLocal(group, 0.30, 0.10, 0.04, 0.014, exteriorPanel, 1.65, 0.22, 0.878, 2);

    // front header band
    addRBoxLocal(group, 6.46, 0.42, 0.17, 0.035, exterior, -1.30, 2.81, 0.795, 3);
    addRBoxLocal(group, 6.46, 0.026, 0.04, 0.012, creamTrim, -1.30, 2.635, 0.885, 2);

    // window mullions
    for (const x of [-2.90, -1.50]) {
      addRBoxLocal(group, 0.068, 2.10, 0.085, 0.02, frameMat, x, 1.535, 0.79, 3);
      addRBoxLocal(group, 0.03, 2.00, 0.02, 0.008, frameLight, x - 0.024, 1.535, 0.836, 2);
    }
    // window top / bottom rails
    addRBoxLocal(group, 4.40, 0.085, 0.095, 0.022, frameMat, -2.11, 2.61, 0.795, 3);
    addRBoxLocal(group, 4.36, 0.07, 0.10, 0.02, frameMat, -2.11, 0.477, 0.795, 3);
    addRBoxLocal(group, 4.34, 0.018, 0.105, 0.008, frameLight, -2.11, 0.52, 0.795, 2);

    // door jamb (between window and door) and right jamb
    addRBoxLocal(group, 0.185, 2.36, 0.12, 0.03, exterior, 0.025, 1.43, 0.80, 3);
    addRBoxLocal(group, 0.035, 2.10, 0.03, 0.011, creamTrim, 0.025, 1.53, 0.868, 2);
    addRBoxLocal(group, 0.09, 2.30, 0.115, 0.022, frameMat, 1.455, 1.41, 0.80, 3);
    // door header + track
    addRBoxLocal(group, 1.44, 0.135, 0.11, 0.025, exteriorDeep, 0.77, 2.555, 0.80, 3);
    addRBoxLocal(group, 1.32, 0.038, 0.06, 0.012, frameMat, 0.77, 2.488, 0.762, 2);
    addRBoxLocal(group, 1.42, 0.02, 0.045, 0.01, frameLight, 0.77, 0.262, 0.772, 2);
    // tiny brass corner accents
    addRBoxLocal(group, 0.11, 0.035, 0.035, 0.012, brassMat, -4.42, 2.74, 0.90, 2);
    addRBoxLocal(group, 0.11, 0.035, 0.035, 0.012, brassMat, 1.87, 2.74, 0.90, 2);

    // fixed front glass
    const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(4.18, 2.06), glassMat);
    frontGlass.position.set(-2.15, 1.53, 0.742);
    frontGlass.renderOrder = 4;
    group.add(frontGlass);

    // window decals (painted at z=0.747, in front of glass; fx rain overlay renders later)
    decal(group, makeLogoStickerTexture(), 0.36, 0.36, -3.93, 2.22, 0.748, 0, 7);
    decal(group, makeHoursStickerTexture(), 1.12, 0.31, -3.42, 0.86, 0.748, 0, 7);
    decal(group, makeServicesStickerTexture(), 1.42, 0.213, -0.86, 0.82, 0.748, 0, 7);
    decal(group, makeRainStickerTexture(), 0.44, 0.44, -0.58, 2.20, 0.748, 0, 7);
    // small tiny "OPEN" dot decal near window centre-bottom
    const tinyOpen = canvasTexture(300, 96, (c, w, h) => {
      c.clearRect(0, 0, w, h); c.fillStyle = 'rgba(255,246,226,0.92)'; roundRect(c, 8, 14, w - 16, h - 28, 34); c.fill();
      c.strokeStyle = '#1c5c66'; c.lineWidth = 5; roundRect(c, 8, 14, w - 16, h - 28, 34); c.stroke();
      c.fillStyle = '#1c4d5c'; c.font = '900 44px ' + '"Zen Maru Gothic", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.letterSpacing = '4px'; c.fillText('いらっしゃいませ', w / 2, h / 2 + 1);
    });
    decal(group, tinyOpen, 0.66, 0.21, -2.28, 0.84, 0.748, 0, 7);
  }

  // ── 4. Wrap-around side glazing (east) ────────────────────
  {
    // low wall below glass
    addRBoxLocal(group, 0.27, 0.35, 5.72, 0.025, exterior, 1.82, 0.315, -2.085, 3);
    addRBoxLocal(group, 0.15, 0.045, 4.44, 0.014, creamTrim, 1.885, 0.487, -1.765, 2);
    addRBoxLocal(group, 0.025, 0.25, 4.34, 0.012, exteriorPanel, 1.96, 0.31, -1.765, 2);
    addRBoxLocal(group, 0.035, 0.025, 4.46, 0.01, creamTrim, 1.962, 0.43, -1.765, 2);
    // solid rear stub
    addRBoxLocal(group, 0.29, 2.88, 1.00, 0.04, exterior, 1.82, 1.58, -4.45, 3);
    addRBoxLocal(group, 0.03, 2.48, 0.025, 0.01, creamTrim, 1.962, 1.56, -4.04, 2);
    // corner post (front-right)
    addRBoxLocal(group, 0.285, 2.88, 0.36, 0.04, exterior, 1.82, 1.58, 0.60, 3);
    addRBoxLocal(group, 0.03, 2.48, 0.025, 0.01, creamTrim, 1.966, 1.56, 0.705, 2);
    addRBoxLocal(group, 0.03, 0.08, 0.33, 0.015, creamTrim, 1.96, 0.34, 0.60, 2);
    // header above side glazing
    addRBoxLocal(group, 0.27, 0.42, 5.72, 0.03, exterior, 1.82, 2.81, -2.085, 3);
    addRBoxLocal(group, 0.03, 0.026, 5.55, 0.01, creamTrim, 1.962, 2.635, -2.085, 2);

    // mullions
    for (const z of [-3.93, -2.50, -1.05, 0.40]) {
      addRBoxLocal(group, 0.085, 2.10, 0.072, 0.02, frameMat, 1.905, 1.535, z, 3);
      addRBoxLocal(group, 0.02, 2.00, 0.028, 0.008, frameLight, 1.95, 1.535, z - 0.022, 2);
    }
    // rails
    addRBoxLocal(group, 0.095, 0.085, 4.45, 0.022, frameMat, 1.905, 2.61, -1.765, 3);
    addRBoxLocal(group, 0.10, 0.07, 4.40, 0.02, frameMat, 1.905, 0.477, -1.765, 3);
    addRBoxLocal(group, 0.105, 0.018, 4.38, 0.008, frameLight, 1.905, 0.52, -1.765, 2);

    // glass plane facing +x
    const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(4.37, 2.06), glassMat);
    sideGlass.position.set(1.862, 1.53, -1.765);
    sideGlass.rotation.y = Math.PI / 2;
    sideGlass.renderOrder = 4;
    group.add(sideGlass);

    // side glazing decals
    decal(group, makeLogoStickerTexture(), 0.32, 0.32, 1.872, 2.22, -2.22, Math.PI / 2, 7);
    decal(group, makeHoursStickerTexture(), 1.02, 0.283, 1.872, 0.88, -0.35, Math.PI / 2, 7);
    decal(group, makeServicesStickerTexture(), 1.26, 0.19, 1.872, 0.86, -1.42, Math.PI / 2, 7);
    decal(group, makeRainStickerTexture(), 0.40, 0.40, 1.872, 2.22, -3.45, Math.PI / 2, 7);
  }

  // ── 5. Automatic sliding glass doors ──────────────────────
  const door = { leaves: [] };
  {
    const bandTex = makeDoorBandTexture();
    const logoSticker = makeLogoStickerTexture();
    const leafW = 0.655;
    function makeLeaf(sideSign) {
      const leaf = new THREE.Group();
      leaf.name = sideSign < 0 ? 'door_left' : 'door_right';
      leaf.position.set(sideSign < 0 ? 0.4475 : 1.0925, 0.0, 0.720);
      // stiles
      addRBoxLocal(leaf, 0.044, 2.16, 0.036, 0.012, frameMat, -leafW / 2 + 0.022, 1.39, 0, 2);
      addRBoxLocal(leaf, 0.044, 2.16, 0.036, 0.012, frameMat, leafW / 2 - 0.022, 1.39, 0, 2);
      // top & bottom rails
      addRBoxLocal(leaf, leafW - 0.02, 0.068, 0.036, 0.012, frameMat, 0, 2.436, 0, 2);
      addRBoxLocal(leaf, leafW - 0.02, 0.082, 0.04, 0.012, frameMat, 0, 0.345, 0, 2);
      addRBoxLocal(leaf, leafW - 0.10, 0.018, 0.045, 0.006, brassMat, 0, 0.397, 0.01, 2);
      // inner glass
      const g = new THREE.Mesh(new THREE.PlaneGeometry(0.565, 2.01), glassMat);
      g.position.set(0, 1.392, 0.0);
      g.renderOrder = 4;
      leaf.add(g);
      // automatic door band
      decal(leaf, bandTex, 0.56, 0.117, 0, 1.255, 0.022, 0, 7);
      // little round 24H sticker
      decal(leaf, logoSticker, 0.18, 0.18, sideSign < 0 ? -0.175 : 0.175, 1.68, 0.022, 0, 7);
      // pull-dot
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.028, 16), basic(0xf3e5c7));
      dot.position.set(sideSign < 0 ? -0.27 : 0.27, 1.13, 0.023); dot.renderOrder = 7; leaf.add(dot);
      group.add(leaf);
      return leaf;
    }
    door.left = makeLeaf(-1);
    door.right = makeLeaf(1);
    door.leaves = [door.left, door.right];

    // door sensor box + LED (LED colour animates)
    addRBoxLocal(group, 0.22, 0.08, 0.075, 0.025, frameMat, 0.77, 2.462, 0.848, 2);
    addRBoxLocal(group, 0.06, 0.018, 0.01, 0.005, basic(0x18222a), 0.77, 2.468, 0.89, 2);
    door.ledMat = basic(0xff6252);
    const led = new THREE.Mesh(new THREE.CircleGeometry(0.017, 12), door.ledMat);
    led.position.set(0.77, 2.445, 0.888); led.renderOrder = 8; group.add(led);
    door.led = led;
  }

  // ── 6. Canopy / awning with warm downlights & gutter ───────
  {
    // main metal roof slab
    addRBoxLocal(group, 6.88, 0.10, 0.88, 0.045, exterior, -1.30, 2.91, 1.275, 4);
    // standing seams on top
    for (let i = 0; i < 15; i++) {
      const x = -4.60 + i * (6.6 / 14);
      addRBoxLocal(group, 0.036, 0.04, 0.82, 0.014, exteriorDeep, x, 2.975, 1.27, 2);
    }
    // top ridge trim / mini roof lip
    addRBoxLocal(group, 6.94, 0.055, 0.09, 0.022, creamTrim, -1.30, 2.975, 0.855, 2);
    // cream front fascia lip + coral pinline
    addRBoxLocal(group, 6.96, 0.15, 0.08, 0.032, creamTrim, -1.30, 2.862, 1.705, 3);
    addRBoxLocal(group, 6.68, 0.032, 0.025, 0.012, toon(0xf07a63, { emissive: 0x4a1c14, emissiveIntensity: 0.6 }), -1.30, 2.917, 1.75, 2);
    addRBoxLocal(group, 6.72, 0.024, 0.02, 0.01, exteriorDeep, -1.30, 2.80, 1.75, 2);
    // warm LED strip tucked under the lip
    const ledStripMat = glow(0xffd38e, 2.5);
    addRBoxLocal(group, 6.30, 0.018, 0.02, 0.008, ledStripMat, -1.30, 2.777, 1.722, 12);
    for (let x = -4.2; x <= 1.7; x += 1.18) addGlowSprite(group, 0xffd090, 0.95, x, 2.76, 1.77, 0.13);

    // end caps
    addRBoxLocal(group, 0.075, 0.17, 0.92, 0.032, exteriorDeep, -4.745, 2.875, 1.275, 2);
    addRBoxLocal(group, 0.075, 0.17, 0.92, 0.032, exteriorDeep, 2.145, 2.875, 1.275, 2);

    // warm wooden underside
    addRBoxLocal(group, 6.62, 0.036, 0.74, 0.015, toon(0xf0dbb4, { emissive: 0x5a4326, emissiveIntensity: 0.55 }), -1.30, 2.842, 1.26, 3);
    for (let i = 0; i < 8; i++) {
      addRBoxLocal(group, 0.018, 0.012, 0.70, 0.004, toon(0xb7986c, { emissive: 0x2a1d0e, emissiveIntensity: 0.4 }), -4.35 + i * 0.88, 2.822, 1.26, 2);
    }
    // recessed warm downlights
    const dlMat = glow(0xffe5b2, 3.0);
    const ringMat = toon(0x4b4a48, { emissive: 0x12100c, emissiveIntensity: 0.5 });
    for (const x of [-4.02, -2.66, -1.30, 0.06, 1.42]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 18), ringMat);
      ring.position.set(x, 2.816, 1.27); group.add(ring);
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.021, 18), dlMat);
      bulb.position.set(x, 2.812, 1.27); group.add(bulb);
      addGlowSprite(group, 0xffcf8e, 0.8, x, 2.755, 1.29, 0.17);
    }

    // steel support stays
    const stayMat = toon(0x243844, { emissive: 0x080f13, emissiveIntensity: 0.5 });
    for (const x of [-4.42, 1.72]) {
      cylinderBetween(group, new THREE.Vector3(x, 2.58, 0.86), new THREE.Vector3(x, 2.84, 1.48), 0.028, stayMat, 8);
    }

    // round gutter along the lip + downpipe on the right corner
    const gutterMat = toon(0x24464f, { emissive: 0x091418, emissiveIntensity: 0.5 });
    const gutter = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 6.92, 10, 1), gutterMat);
    gutter.rotation.z = Math.PI / 2; gutter.position.set(-1.30, 2.775, 1.745); group.add(gutter);
    // downpipe
    const pipeX = 2.085, pipeZ = 1.738;
    cylinderBetween(group, new THREE.Vector3(pipeX, 2.77, 1.74), new THREE.Vector3(pipeX, 1.2, pipeZ), 0.052, exteriorDeep, 10);
    cylinderBetween(group, new THREE.Vector3(pipeX, 1.23, pipeZ), new THREE.Vector3(pipeX, 0.24, 1.68), 0.052, exteriorDeep, 10);
    cylinderBetween(group, new THREE.Vector3(pipeX, 0.30, 1.69), new THREE.Vector3(pipeX, 0.19, 1.80), 0.058, exteriorDeep, 10);
    // hopper + brackets
    addRBoxLocal(group, 0.15, 0.12, 0.15, 0.035, exteriorDeep, pipeX, 2.76, 1.70, 2);
    for (const y of [2.15, 1.45, 0.72]) addRBoxLocal(group, 0.14, 0.045, 0.12, 0.018, frameMat, pipeX, y, pipeZ, 2);
  }

  // ── 7. Brand fascia lightboxes + blade sign ────────────────
  const signs = {};
  {
    // main fascia
    addRBoxLocal(group, 7.26, 0.84, 0.12, 0.06, exteriorDeep, -1.30, 3.405, 0.86, 4);
    addRBoxLocal(group, 7.32, 0.08, 0.23, 0.032, exteriorDeep, -1.30, 3.835, 0.875, 3);
    addRBoxLocal(group, 7.34, 0.025, 0.05, 0.01, brassMat, -1.30, 3.80, 0.968, 2);
    addRBoxLocal(group, 7.10, 0.028, 0.035, 0.012, brassMat, -1.30, 3.035, 0.935, 2);
    addRBoxLocal(group, 7.10, 0.026, 0.035, 0.012, brassMat, -1.30, 3.775, 0.935, 2);
    const signMat = new THREE.MeshBasicMaterial({ map: makeMainSignTexture(), toneMapped: false });
    signMat.color.setRGB(1.22, 1.18, 1.08);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(7.04, 0.66), signMat);
    face.position.set(-1.30, 3.405, 0.928); face.renderOrder = 6; group.add(face);
    signs.main = signMat;
    addGlowSprite(group, 0xffd28c, 5.2, -1.3, 3.38, 1.18, 0.06);
    addGlowSprite(group, 0xffd996, 2.6, -3.3, 3.38, 1.15, 0.055);
    addGlowSprite(group, 0xffb58c, 2.4, 1.25, 3.38, 1.15, 0.055);

    // side fascia along the wrap-around glazing
    addRBoxLocal(group, 0.11, 0.70, 4.22, 0.045, exteriorDeep, 1.995, 3.36, -1.15, 4);
    addRBoxLocal(group, 0.22, 0.06, 4.28, 0.025, exteriorDeep, 2.01, 3.735, -1.15, 3);
    const sideMat = new THREE.MeshBasicMaterial({ map: makeSideSignTexture(), toneMapped: false });
    sideMat.color.setRGB(1.22, 1.18, 1.08);
    const sideFace = new THREE.Mesh(new THREE.PlaneGeometry(3.96, 0.53), sideMat);
    sideFace.position.set(2.056, 3.36, -1.15); sideFace.rotation.y = Math.PI / 2; sideFace.renderOrder = 6; group.add(sideFace);
    signs.side = sideMat;

    // projecting 24H blade sign at the corner
    cylinderBetween(group, new THREE.Vector3(1.94, 3.16, 0.54), new THREE.Vector3(2.53, 3.16, 0.54), 0.034, frameMat, 8);
    cylinderBetween(group, new THREE.Vector3(2.30, 3.16, 0.54), new THREE.Vector3(2.30, 3.11, 0.54), 0.02, frameMat, 6);
    cylinderBetween(group, new THREE.Vector3(2.10, 3.16, 0.54), new THREE.Vector3(2.10, 3.11, 0.54), 0.02, frameMat, 6);
    addRBoxLocal(group, 0.51, 0.94, 0.10, 0.06, exteriorDeep, 2.30, 2.62, 0.54, 4);
    const bladeMat = new THREE.MeshBasicMaterial({ map: makeBladeSignTexture(), toneMapped: false, side: THREE.DoubleSide });
    bladeMat.color.setRGB(1.2, 1.16, 1.06);
    const bf = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.86), bladeMat);
    bf.position.set(2.30, 2.62, 0.594); bf.renderOrder = 6; group.add(bf);
    const bb = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.86), bladeMat);
    bb.position.set(2.30, 2.62, 0.486); bb.rotation.y = Math.PI; bb.renderOrder = 6; group.add(bb);
    signs.blade = bladeMat;
    addGlowSprite(group, 0xffd08a, 2.1, 2.30, 2.62, 0.75, 0.10);
  }

  // ── 8. Wall dressing: poster, sconce, address plate, camera ─
  {
    // framed poster on the narrow panel right of the door
    addRBoxLocal(group, 0.43, 0.64, 0.035, 0.02, toon(0x6b513a, { emissive: 0x1e150c, emissiveIntensity: 0.5 }), 1.65, 1.74, 0.875, 2);
    addRBoxLocal(group, 0.39, 0.60, 0.025, 0.015, creamTrim, 1.65, 1.74, 0.895, 2);
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.355, 0.55), new THREE.MeshBasicMaterial({ map: makeWallPosterTexture(), toneMapped: false }));
    poster.position.set(1.65, 1.74, 0.912); poster.renderOrder = 5; group.add(poster);

    // warm bulkhead sconce above the poster
    addRBoxLocal(group, 0.10, 0.07, 0.09, 0.025, frameMat, 1.65, 2.34, 0.885, 2);
    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.09, 12), glow(0xffdf9f, 2.8));
    bulb.position.set(1.65, 2.28, 0.925); group.add(bulb);
    addGlowSprite(group, 0xffcb82, 1.0, 1.65, 2.28, 0.98, 0.26);

    // address plate on the left corner post
    addRBoxLocal(group, 0.44, 0.145, 0.028, 0.015, brassMat, -4.405, 2.36, 0.895, 2);
    const addr = new THREE.Mesh(new THREE.PlaneGeometry(0.40, 0.125), new THREE.MeshBasicMaterial({ map: makeAddressPlateTexture(), toneMapped: false }));
    addr.position.set(-4.405, 2.36, 0.912); group.add(addr);

    // tiny security camera under the canopy near the right corner
    addRBoxLocal(group, 0.10, 0.09, 0.18, 0.03, frameMat, 1.69, 2.61, 0.95, 2, { rotX: 0.35 });
    const camLens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 12), basic(0x8fb9cf));
    camLens.position.set(1.69, 2.58, 1.04); camLens.rotation.x = -0.4; group.add(camLens);
    const camLed = new THREE.Mesh(new THREE.CircleGeometry(0.009, 8), basic(0xff7b6c));
    camLed.position.set(1.72, 2.63, 1.042); group.add(camLed);

    // exterior poster on the corner post facing +x (visible from the right)
    addRBoxLocal(group, 0.03, 0.62, 0.42, 0.02, toon(0x6b513a, { emissive: 0x1e150c, emissiveIntensity: 0.5 }), 1.977, 1.76, 0.60, 2);
    const sidePoster = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.55), new THREE.MeshBasicMaterial({ map: makeSidePosterTexture(), toneMapped: false }));
    sidePoster.position.set(1.998, 1.76, 0.60); sidePoster.rotation.y = Math.PI / 2; group.add(sidePoster);

    // small service conduit + junction box on the narrow panel
    cylinderBetween(group, new THREE.Vector3(1.54, 0.25, 0.868), new THREE.Vector3(1.54, 2.55, 0.868), 0.022, frameLight, 8);
    addRBoxLocal(group, 0.14, 0.20, 0.065, 0.02, frameMat, 1.54, 2.42, 0.872, 2);
  }

  // ── 8b. Rear service facade (for the orbit view): delivery door, vent, pipes, crates ──
  {
    const doorSteel = toon(0x2e5560, { emissive: 0x0c1b20, emissiveIntensity: 0.55 });
    const ventMat = toon(0x657b8b, { emissive: 0x111a20, emissiveIntensity: 0.45 });
    const ventDark = toon(0x1e313b, { emissive: 0x070d11, emissiveIntensity: 0.45 });
    const pipeMat = toon(0x3a5866, { emissive: 0x0b161a, emissiveIntensity: 0.5 });

    // subtle seam strips + upper pinline to break up the big rear wall
    addRBoxLocal(group, 5.90, 0.035, 0.035, 0.012, creamTrim, -1.30, 2.58, -4.955, 2);
    for (const x of [-3.32, -0.14, 1.28]) addRBoxLocal(group, 0.035, 2.32, 0.035, 0.012, exteriorPanel, x, 1.46, -4.962, 2);

    // delivery door recess / frame
    addRBoxLocal(group, 1.14, 2.18, 0.10, 0.035, frameMat, -1.0, 1.25, -4.975, 3);
    addRBoxLocal(group, 0.96, 2.04, 0.075, 0.04, doorSteel, -1.0, 1.24, -5.005, 3);
    // kickplate + brushed push bar
    addRBoxLocal(group, 0.88, 0.30, 0.025, 0.015, frameLight, -1.0, 0.42, -5.05, 2);
    addRBoxLocal(group, 0.76, 0.065, 0.065, 0.03, frameLight, -1.0, 1.12, -5.07, 2);
    addRBoxLocal(group, 0.10, 0.07, 0.08, 0.02, frameMat, -1.36, 1.12, -5.07, 2);
    addRBoxLocal(group, 0.10, 0.07, 0.08, 0.02, frameMat, -0.64, 1.12, -5.07, 2);
    // little wired-glass window in door
    addRBoxLocal(group, 0.52, 0.40, 0.035, 0.025, frameMat, -1.0, 1.80, -5.05, 2);
    const dwin = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.30), basic(0x315467));
    dwin.position.set(-1.0, 1.80, -5.072); dwin.rotation.y = Math.PI; group.add(dwin);
    const dwinGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.20, 0.065), glow(0xffd38f, 1.15));
    dwinGlow.position.set(-1.0, 1.85, -5.075); dwinGlow.rotation.y = Math.PI; group.add(dwinGlow);

    // delivery door signs
    const staffSignTex = canvasTexture(768, 256, (c, w, h) => {
      c.fillStyle = '#f5e7c9'; roundRect(c, 6, 6, w - 12, h - 12, 22); c.fill();
      c.strokeStyle = '#1d515d'; c.lineWidth = 10; roundRect(c, 12, 12, w - 24, h - 24, 18); c.stroke();
      c.fillStyle = '#1c4d5c'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '900 64px ' + FONT_JP; c.letterSpacing = '4px'; c.fillText('搬入口', w / 2, 82);
      c.font = '700 30px ' + FONT_LATIN; c.letterSpacing = '7px'; c.fillStyle = '#3d6370'; c.fillText('DELIVERY  /  STAFF ONLY', w / 2, 148);
      c.font = '700 28px ' + FONT_JP; c.fillStyle = '#b35748'; c.letterSpacing = '3px'; c.fillText('関係者以外立入禁止', w / 2, 203);
    });
    const staffSign = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.187), new THREE.MeshBasicMaterial({ map: staffSignTex, toneMapped: false }));
    staffSign.position.set(-1.0, 1.47, -5.053); staffSign.rotation.y = Math.PI; group.add(staffSign);
    // small number plate
    addRBoxLocal(group, 0.30, 0.12, 0.025, 0.02, brassMat, -0.36, 2.36, -4.975, 2);

    // concrete step at delivery door
    addRBoxLocal(group, 1.35, 0.14, 0.34, 0.03, toon(0x68798a, { emissive: 0x111820, emissiveIntensity: 0.4 }), -1.0, 0.13, -5.16, 3);

    // caged rear bulkhead lamp
    addRBoxLocal(group, 0.16, 0.11, 0.12, 0.03, frameMat, -1.0, 2.38, -4.985, 2);
    const rearBulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), glow(0xffd08a, 2.5));
    rearBulb.position.set(-1.0, 2.31, -5.035); group.add(rearBulb);
    addGlowSprite(group, 0xffbf82, 1.15, -1.0, 2.31, -5.12, 0.30);
    const rearLamp = new THREE.PointLight(0xffb877, 1.15, 3.8, 2.0);
    rearLamp.position.set(-1.0, 2.22, -5.45); group.add(rearLamp);

    // louver vent on the rear wall
    addRBoxLocal(group, 0.96, 0.64, 0.10, 0.035, ventMat, 0.68, 1.93, -4.995, 3);
    for (let i = 0; i < 6; i++) addRBoxLocal(group, 0.82, 0.04, 0.035, 0.012, ventDark, 0.68, 1.70 + i * 0.09, -5.052, 2);
    addRBoxLocal(group, 0.98, 0.045, 0.12, 0.02, frameMat, 0.68, 2.27, -4.995, 2);
    addRBoxLocal(group, 0.98, 0.045, 0.12, 0.02, frameMat, 0.68, 1.59, -4.995, 2);
    cylinderBetween(group, new THREE.Vector3(0.42, 1.59, -5.0), new THREE.Vector3(0.42, 0.20, -5.0), 0.035, pipeMat, 8);
    addRBoxLocal(group, 0.20, 0.08, 0.20, 0.02, frameMat, 0.42, 1.56, -5.0, 2);

    // rear pipes + meter box + conduit
    cylinderBetween(group, new THREE.Vector3(-3.72, 0.12, -5.0), new THREE.Vector3(-3.72, 2.94, -5.0), 0.045, pipeMat, 9);
    cylinderBetween(group, new THREE.Vector3(1.53, 0.12, -5.0), new THREE.Vector3(1.53, 2.52, -5.0), 0.035, pipeMat, 8);
    addRBoxLocal(group, 0.26, 0.34, 0.10, 0.03, ventMat, -3.42, 1.45, -4.98, 2);
    addRBoxLocal(group, 0.14, 0.10, 0.03, 0.02, glow(0xffc27a, 1.1), -3.42, 1.52, -5.04, 2);
    addRBoxLocal(group, 0.22, 0.08, 0.12, 0.02, frameMat, -3.72, 2.3, -4.99, 2);
    addRBoxLocal(group, 0.22, 0.08, 0.12, 0.02, frameMat, -3.72, 1.0, -4.99, 2);

    // crates stacked by the delivery door (plastic bottle crates, original shop colours)
    const crateMatA = toon(0x2b7e86, { emissive: 0x0c2427, emissiveIntensity: 0.5 });
    const crateMatB = toon(0xdb6a58, { emissive: 0x3c1813, emissiveIntensity: 0.5 });
    const crateDark = toon(0x173c47, { emissive: 0x071216, emissiveIntensity: 0.4 });
    function crate(x, y, z, mat, rot = 0) {
      const g = new THREE.Group();
      addRBoxLocal(g, 0.50, 0.30, 0.36, 0.035, mat, 0, 0, 0, 2);
      for (let i = 0; i < 3; i++) addRBoxLocal(g, 0.44, 0.028, 0.39, 0.01, crateDark, 0, -0.09 + i * 0.09, 0, 1);
      addRBoxLocal(g, 0.44, 0.035, 0.30, 0.012, crateDark, 0, 0.145, 0, 1);
      // bottle tops peeking out
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.10, 8), basic(i % 2 ? 0xffd36a : 0x9de2d2));
        b.position.set(-0.15 + i * 0.1, 0.19, (i % 2) * 0.08 - 0.04); g.add(b);
      }
      g.position.set(x, y, z); g.rotation.y = rot; group.add(g);
    }
    crate(-2.42, 0.26, -5.34, crateMatA, 0.06);
    crate(-2.46, 0.57, -5.33, crateMatB, -0.08);
    crate(-3.0, 0.26, -5.24, crateMatA, 0.16);
    // folded delivery carton leaning near door
    addRBoxLocal(group, 0.42, 0.48, 0.06, 0.015, toon(0xc79a6a, { emissive: 0x33240f, emissiveIntensity: 0.45 }), -0.36, 0.36, -5.14, 2, { rotZ: -0.10, rotY: 0.12 });

    // a small clay pot + shrub by the back corner for warmth
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.24, 12), toon(0xb56b56, { emissive: 0x31140d, emissiveIntensity: 0.45 }));
    pot.position.set(1.58, 0.23, -5.22); group.add(pot);
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), toon(i % 2 ? 0x3f9577 : 0x57b18e, { emissive: 0x0b2118, emissiveIntensity: 0.4 }));
      leaf.scale.set(0.55, 1.0, 0.5);
      const a = (i / 7) * Math.PI * 2;
      leaf.position.set(1.58 + Math.cos(a) * 0.11, 0.47 + (i % 3) * 0.08, -5.22 + Math.sin(a) * 0.09);
      leaf.rotation.z = Math.cos(a) * 0.5; leaf.rotation.x = Math.sin(a) * 0.35;
      group.add(leaf);
    }
  }

  // ── 9. Doormat + animated warm spill from the doorway ──────
  {
    addRBoxLocal(group, 1.35, 0.022, 0.77, 0.06, basic(0x173c45), 0.77, 0.151, 1.44, 3);
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(1.30, 0.72), new THREE.MeshBasicMaterial({ map: makeMatTexture(), toneMapped: false }));
    mat.rotation.x = -Math.PI / 2; mat.position.set(0.77, 0.1645, 1.44); mat.renderOrder = 3; group.add(mat);

    const spillTex = canvasTexture(256, 256, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h * 0.48, 4, w / 2, h * 0.48, w * 0.52);
      g.addColorStop(0, 'rgba(255,217,155,0.92)'); g.addColorStop(0.45, 'rgba(255,190,112,0.48)'); g.addColorStop(1, 'rgba(255,180,100,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }, { generateMipmaps: false });
    const spillMat = new THREE.MeshBasicMaterial({ map: spillTex, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.1), spillMat);
    spill.rotation.x = -Math.PI / 2; spill.position.set(0.77, 0.17, 1.56); spill.renderOrder = 7; group.add(spill);
    door.spillMat = spillMat;

    // subtle doormat contact shade
    addContactShadow(group, 0.77, 1.44, 1.55, 0.95, 0.148, 0.35);
  }

  // ── 10. Animated bits: sliding doors, sign flicker, LED ────
  let leafBaseL = 0.4475, leafBaseR = 1.0925;
  function computeOpen(time) {
    const p = time % 17.5;
    let a = 0;
    if (p >= 4.4 && p < 5.3) a = (p - 4.4) / 0.9;
    else if (p >= 5.3 && p < 8.2) a = 1;
    else if (p >= 8.2 && p < 9.2) a = 1 - (p - 8.2) / 1.0;
    return a * a * (3 - 2 * a);
  }
  const red = new THREE.Color(0xff6252);
  const green = new THREE.Color(0x6effb2);

  function update(time, dt) {
    const a = computeOpen(time);
    door.left.position.x = leafBaseL - 0.60 * a;
    door.right.position.x = leafBaseR + 0.60 * a;
    door.ledMat.color.copy(red).lerp(green, Math.min(1, a * 2.5));
    door.spillMat.opacity = 0.14 + 0.36 * a;

    // soft neon / lightbox breathing + occasional tiny fluorescent stutter
    let f = 0.975 + 0.025 * Math.sin(time * 1.45);
    const cyc = time % 12.4;
    if (cyc > 3.10 && cyc < 3.16) f *= 0.72;
    else if (cyc > 3.23 && cyc < 3.29) f *= 0.86;
    else if (cyc > 7.55 && cyc < 7.60) f *= 0.9;
    signs.main.color.setRGB(1.22 * f, 1.18 * f, 1.08 * f);
    signs.side.color.setRGB(1.22 * (0.98 + 0.02 * Math.sin(time * 1.45 + 0.6)), 1.18 * f, 1.08 * f);
    signs.blade.color.setRGB(1.2 * (0.97 + 0.03 * Math.sin(time * 1.8 + 1.1)), 1.16 * f, 1.06 * f);

    // slow shimmer in the frosted glass sheen
    glassMat.uniforms.uWarm.value.setRGB(1.0, 0.90 + 0.02 * Math.sin(time * 0.7), 0.72);
  }

  return { group, update, signs, door };
}

// Local rounded-box helper: full extents, top-aligned positions are absolute.
function addRBoxLocal(parent, w, h, d, r, mat, x, y, z, seg = 2, opts = {}) {
  const geo = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (opts.rotX !== undefined) mesh.rotation.x = opts.rotX;
  if (opts.rotY !== undefined) mesh.rotation.y = opts.rotY;
  if (opts.rotZ !== undefined) mesh.rotation.z = opts.rotZ;
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  if (opts.name) mesh.name = opts.name;
  parent.add(mesh);
  return mesh;
}
