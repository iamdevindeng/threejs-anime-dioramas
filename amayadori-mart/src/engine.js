import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { canvasTexture } from './lib.js';

// ─────────────────────────────────────────────────────────────
//  engine.js — renderer, cinematic 3/4 camera, orbit controls,
//  cel-outline + bloom + grade post pipeline, lighting & loop.
//  A depth-edge pass inks every silhouette in one clean stroke.
// ─────────────────────────────────────────────────────────────

const CAM_START = new THREE.Vector3(13.7, 12.48, 23.95);
const CAM_TARGET = new THREE.Vector3(0.2, 0.55, 0.30);
const FOV = 31.0;

const LIGHTS = {
  hemi: { sky: 0x8fb2ea, ground: 0x252033, intensity: 0.62 },
  moon: { color: 0xb3cffb, intensity: 0.95, pos: [-8.5, 15.0, 10.5] },
  warmFill: { color: 0xffc290, intensity: 0.30, pos: [11.0, 7.0, 12.5] },
  interior: [
    { x: -2.9, y: 2.55, z: -2.3, color: 0xffd39a, intensity: 3.4, dist: 7.0 },
    { x: -1.0, y: 2.55, z: -2.2, color: 0xffd39a, intensity: 3.4, dist: 7.0 },
    { x: 0.85, y: 2.50, z: -2.5, color: 0xffcf96, intensity: 3.6, dist: 7.0 },
  ],
  canopy: [
    { x: -2.85, y: 2.42, z: 1.28, color: 0xffc586, intensity: 1.9, dist: 5.2 },
    { x: 0.55, y: 2.42, z: 1.28, color: 0xffc586, intensity: 2.2, dist: 5.4 },
  ],
};

function makeBackdrop() {
  return canvasTexture(2048, 1280, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#050914');
    g.addColorStop(0.36, '#0a1325');
    g.addColorStop(0.68, '#0c1629');
    g.addColorStop(1, '#070b16');
    c.fillStyle = g; c.fillRect(0, 0, w, h);

    const glow = (x, y, rx, ry, rgb, a) => {
      c.save(); c.translate(x, y); c.scale(rx, ry);
      const rg = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      rg.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
      rg.addColorStop(0.55, 'rgba(' + rgb + ',' + (a * 0.42) + ')');
      rg.addColorStop(1, 'rgba(' + rgb + ',0)');
      c.fillStyle = rg; c.beginPath(); c.arc(0, 0, 1, 0, 7); c.fill(); c.restore();
    };
    // cool teal night haze left, plum right, warm amber under the shop
    glow(w * 0.20, h * 0.30, w * 0.44, h * 0.52, '32,88,108', 0.35);
    glow(w * 0.84, h * 0.30, w * 0.42, h * 0.50, '84,62,122', 0.26);
    glow(w * 0.52, h * 0.58, w * 0.56, h * 0.46, '31,52,88', 0.38);
    glow(w * 0.48, h * 0.67, w * 0.36, h * 0.26, '126,84,54', 0.17);
    glow(w * 0.50, h * 0.06, w * 0.72, h * 0.2, '86,118,175', 0.10);

    // very faint bokeh city lights / far windows lost in the rain
    const prng = (() => { let s = 99; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    for (let i = 0; i < 34; i++) {
      const x = prng() * w, y = h * (0.08 + prng() * 0.48), r = 3 + prng() * 13;
      const cols = ['255,197,130', '126,198,225', '255,161,173', '167,183,255'];
      const col = cols[Math.floor(prng() * cols.length)];
      const a = 0.035 + prng() * 0.07;
      const rg = c.createRadialGradient(x, y, 0, x, y, r * 2.4);
      rg.addColorStop(0, 'rgba(' + col + ',' + a + ')'); rg.addColorStop(0.4, 'rgba(' + col + ',' + (a * 0.55) + ')'); rg.addColorStop(1, 'rgba(' + col + ',0)');
      c.fillStyle = rg; c.beginPath(); c.arc(x, y, r * 2.4, 0, 7); c.fill();
    }
    // grain
    for (let i = 0; i < 9000; i++) {
      const a = 0.015 + prng() * 0.035;
      c.fillStyle = prng() > 0.5 ? 'rgba(190,210,255,' + a + ')' : 'rgba(0,0,0,' + a + ')';
      c.fillRect(prng() * w, prng() * h, 1 + prng(), 1 + prng());
    }
    // dark vignette
    const vg = c.createRadialGradient(w / 2, h * 0.5, h * 0.24, w / 2, h * 0.5, w * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(0.7, 'rgba(2,4,10,0.32)'); vg.addColorStop(1, 'rgba(2,4,10,0.82)');
    c.fillStyle = vg; c.fillRect(0, 0, w, h);
  });
}

// ── custom pass: render HDR scene + depth, ink depth edges ───
class ToonEdgePass extends Pass {
  constructor(scene, camera) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.width = 2; this.height = 2;
    this.uniforms = {
      tColor: { value: null },
      tDepth: { value: null },
      uResolution: { value: new THREE.Vector2(2, 2) },
      uNear: { value: camera.near },
      uFar: { value: camera.far },
      uStrength: { value: 1.0 },
      uInk: { value: new THREE.Color(0x050711) },
      uDebug: { value: 0.0 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tColor;
        uniform sampler2D tDepth;
        uniform vec2 uResolution;
        uniform float uNear;
        uniform float uFar;
        uniform float uStrength;
        uniform vec3 uInk;
        uniform float uDebug;
        varying vec2 vUv;

        float linearDepth(vec2 uv) {
          float d = texture2D(tDepth, uv).x;
          float z = d * 2.0 - 1.0;
          return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
        }
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

        void main() {
          vec3 col = texture2D(tColor, vUv).rgb;
          vec2 px = 1.0 / uResolution;
          float dc = linearDepth(vUv);
          if (uDebug > 0.5) {
            // debug 1: raw linear depth; debug 2: raw depth texture channel; debug 3: edge only
            if (uDebug < 1.5) { gl_FragColor = vec4(vec3(clamp(dc / 40.0, 0.0, 1.0)), 1.0); return; }
            if (uDebug < 2.5) { gl_FragColor = vec4(vec3(texture2D(tDepth, vUv).x), 1.0); return; }
          }
          // 8-tap relative depth discontinuity
          float edge = 0.0;
          for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.78539816 + 0.3927;
            vec2 dir = vec2(cos(a), sin(a));
            float d1 = linearDepth(vUv + dir * px * 2.45);
            float d2 = linearDepth(vUv + dir * px * 1.35);
            float r1 = abs(d1 - dc) / max(dc, 0.5);
            float r2 = abs(d2 - dc) / max(dc, 0.5);
            edge = max(edge, max(r1, r2 * 0.86));
          }
          // only ink reasonably near silhouettes; far background gradients produce none
          float line = smoothstep(0.0038, 0.0120, edge);
          line = pow(line, 0.68);
          // tiny broken-pen variation so lines feel hand-drawn, not CAD
          float wobble = 0.92 + 0.08 * hash(floor(gl_FragCoord.xy * 0.35));
          line *= wobble * uStrength;
          if (uDebug > 2.5) { gl_FragColor = vec4(vec3(clamp(line, 0.0, 1.0)), 1.0); return; }
          col = mix(col, uInk, clamp(line * 0.98, 0.0, 0.955));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.fsQuad = new FullScreenQuad(this.material);
    this.rt = null;
    this.setSize(2, 2);
  }
  setSize(w, h) {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    this.width = w; this.height = h;
    if (this.rt) this.rt.dispose();
    const depth = new THREE.DepthTexture(w, h);
    depth.type = THREE.UnsignedIntType;
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      depthTexture: depth,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
    });
    this.uniforms.tColor.value = this.rt.texture;
    this.uniforms.tDepth.value = this.rt.depthTexture;
    this.uniforms.uResolution.value.set(w, h);
  }
  render(renderer, writeBuffer /*, readBuffer, deltaTime */) {
    const prevTarget = renderer.getRenderTarget();
    const t0 = performance.now();
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    if (window.__engineTimings && window.__engineTimings.edgeScene === undefined) window.__engineTimings.edgeScene = Math.round(performance.now() - t0);
    this.uniforms.uNear.value = this.camera.near;
    this.uniforms.uFar.value = this.camera.far;
    renderer.setRenderTarget(writeBuffer);
    this.fsQuad.render(renderer);
    renderer.setRenderTarget(prevTarget);
  }
  dispose() {
    if (this.rt) this.rt.dispose();
    this.material.dispose();
    this.fsQuad.dispose();
  }
}

// ── final film grade (ACES + soft AA + vignette + grain) ─────
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uExposure: { value: 1.0 },
    uVignette: { value: 0.28 },
    uGrain: { value: 0.012 },
    uSaturation: { value: 1.12 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uExposure;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uSaturation;
    varying vec2 vUv;

    vec3 aces(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    vec3 toSRGB(vec3 c) {
      return mix(1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308)));
    }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    void main() {
      vec2 uv = vUv;
      vec2 px = 1.0 / uResolution;
      vec3 c = texture2D(tDiffuse, uv).rgb;
      // gentle 4-tap antialias for inked edges (keeps bright cores crisp)
      vec3 aa = texture2D(tDiffuse, uv + vec2(px.x * 0.55, 0.0)).rgb
              + texture2D(tDiffuse, uv - vec2(px.x * 0.55, 0.0)).rgb
              + texture2D(tDiffuse, uv + vec2(0.0, px.y * 0.55)).rgb
              + texture2D(tDiffuse, uv - vec2(0.0, px.y * 0.55)).rgb;
      c = mix(c, aa * 0.25, 0.20);

      c *= uExposure;
      c = aces(c);

      // slightly lifted, teal-leaning shadows + warm highlights; gentle saturation
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSaturation);
      c += vec3(0.004, 0.008, 0.015) * (1.0 - smoothstep(0.0, 0.35, l));
      c = clamp(c, 0.0, 1.0);

      c = toSRGB(c);

      // vignette
      vec2 q = (uv - 0.5) * vec2(uResolution.x / uResolution.y, 1.0);
      float d = length(q * vec2(0.86, 1.0));
      float vig = 1.0 - smoothstep(0.32, 0.92, d) * uVignette;
      c *= vig;

      // subtle animated grain (also hides gradient banding)
      float n = hash(gl_FragCoord.xy + vec2(fract(uTime) * 117.0, fract(uTime * 0.73) * 83.0));
      c += (n - 0.5) * uGrain;

      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }
  `,
};

function addLights(scene) {
  const hemi = new THREE.HemisphereLight(LIGHTS.hemi.sky, LIGHTS.hemi.ground, LIGHTS.hemi.intensity);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(LIGHTS.moon.color, LIGHTS.moon.intensity);
  moon.position.set(...LIGHTS.moon.pos); scene.add(moon);
  const fill = new THREE.DirectionalLight(LIGHTS.warmFill.color, LIGHTS.warmFill.intensity);
  fill.position.set(...LIGHTS.warmFill.pos); scene.add(fill);
  LIGHTS.interior.forEach((l) => {
    const p = new THREE.PointLight(l.color, l.intensity, l.dist, 2.0);
    p.position.set(l.x, l.y, l.z); scene.add(p);
  });
  LIGHTS.canopy.forEach((l) => {
    const p = new THREE.PointLight(l.color, l.intensity, l.dist, 2.0);
    p.position.set(l.x, l.y, l.z); scene.add(p);
  });
}

function clampTarget(controls, camera) {
  const t = controls.target;
  const dx = Math.max(-2.6, Math.min(2.6, t.x)) - t.x;
  const dy = Math.max(0.55, Math.min(3.4, t.y)) - t.y;
  const dz = Math.max(-2.6, Math.min(2.6, t.z)) - t.z;
  if (dx || dy || dz) {
    t.x += dx; t.y += dy; t.z += dz;
    camera.position.x += dx; camera.position.y += dy; camera.position.z += dz;
  }
}

/**
 * startApp — expected arguments:
 *  world, store: { group, update }
 *  interior, street, fx: optional modules { group, update }
 *  canvas: HTMLCanvasElement
 */
export async function startApp({ world, store, interior, street, fx, canvas }) {
  const et = {}; window.__engineTimings = et; const _e0 = performance.now();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
  et.renderer = Math.round(performance.now() - _e0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = true;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  scene.background = makeBackdrop();

  const camera = new THREE.PerspectiveCamera(FOV, 16 / 10, 0.45, 90);
  camera.position.copy(CAM_START);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(CAM_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.rotateSpeed = 0.58;
  controls.zoomSpeed = 0.75;
  controls.panSpeed = 0.65;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.minDistance = 9.2;
  controls.maxDistance = 46;
  controls.minPolarAngle = 0.28;
  controls.maxPolarAngle = 1.48;
  controls.zoomToCursor = false;
  controls.update();

  // scene groups
  scene.add(world.group);
  scene.add(store.group);
  const extras = [];
  if (interior) { scene.add(interior.group); extras.push(interior); }
  if (street) { scene.add(street.group); extras.push(street); }
  if (fx) {
    scene.add(fx.group);
    // FX live on layer 3 so the planar wet-road mirror (layer-0 virtual camera) does not reflect rain/puddles.
    fx.group.traverse((o) => { if (o.isMesh || o.isSprite || o.isPoints || o.isLine) o.layers.set(3); });
    camera.layers.enable(3);
    extras.push(fx);
  }

  addLights(scene);
  et.sceneAdd = Math.round(performance.now() - _e0);
  const perfFlags = new URLSearchParams(location.search);
  if (perfFlags.has('nomirror') && world.mirror) world.mirror.visible = false;

  // post pipeline
  const composer = new EffectComposer(renderer);
  const edgePass = new ToonEdgePass(scene, camera);
  composer.addPass(edgePass);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1600, 1000), 0.26, 0.52, 1.02);
  composer.addPass(bloomPass);
  const gradePass = new ShaderPass(GradeShader);
  composer.addPass(gradePass);
  if (perfFlags.has('nobloom')) bloomPass.enabled = false;
  if (perfFlags.has('noedge')) edgePass.enabled = false;

  function resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const rawDpr = window.devicePixelRatio || 1;
    const dpr = Math.min(2.0, Math.max(1.3, rawDpr));
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole plinth comfortably framed on narrow/portrait windows
    const asp = w / h;
    // For narrow/portrait windows hold a constant horizontal coverage (~92% of the plinth width)
    // instead of a fixed vertical FOV, so the full square model stays inside the frame.
    camera.fov = asp < 1.05 ? THREE.MathUtils.radToDeg(2 * Math.atan(0.40 / asp)) : (asp < 1.45 ? 35.5 : FOV);
    camera.updateProjectionMatrix();
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    gradePass.uniforms.uResolution.value.set(w * dpr, h * dpr);
    if (fx && typeof fx.resize === 'function') fx.resize(w, h, dpr);
  }
  resize();
  et.resize = Math.round(performance.now() - _e0);
  window.addEventListener('resize', resize);

  // cursor feedback (no chrome, just grab cursor)
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('pointerdown', () => { canvas.style.cursor = 'grabbing'; });
  const release = () => { canvas.style.cursor = 'grab'; };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', () => { canvas.style.cursor = 'grab'; }, { passive: true });
  // Hidden conveniences (no on-screen UI): double-click or press R to glide back to the hero view.
  function snapView(pos, target) {
    // Flush residual orbit/pan inertia FIRST (damping off consumes the remaining deltas), then snap.
    const hadDamping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    camera.position.copy(pos);
    controls.target.copy(target);
    controls.update();
    controls.enableDamping = hadDamping;
    controls.update();
  }
  canvas.addEventListener('dblclick', () => snapView(CAM_START, CAM_TARGET));

  window.addEventListener('keydown', (e) => {
    if ((e.key === 'r' || e.key === 'R') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      snapView(CAM_START, CAM_TARGET);
    }
  });
  const clock = new THREE.Clock();
  let elapsed = 0;
  let frames = 0;
  let running = true;
  document.addEventListener('visibilitychange', () => { running = !document.hidden; if (running) clock.getDelta(); });

  function frame() {
    requestAnimationFrame(frame);
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.06);
    elapsed += dt;
    controls.update();
    clampTarget(controls, camera);
    world.update(elapsed, dt);
    store.update(elapsed, dt);
    for (const m of extras) {
      if (m && typeof m.update === 'function') m.update(elapsed, dt, camera);
    }
    gradePass.uniforms.uTime.value = elapsed;
    composer.render(dt);
    if (frames === 0) { et.firstRender = Math.round(performance.now() - _e0); }
    frames++;
    if (frames === 3) {
      window.__READY__ = true;
      document.documentElement.dataset.ready = '1';
      window.dispatchEvent(new Event('amayadori:ready'));
    }
  }
  frame();

  // small hook for automated visual QA / view presets (not user-facing UI)
  window.__amayadori = {
    THREE, scene, camera, renderer, controls, composer, world, store, interior, street, fx, edgePass, bloomPass, gradePass,
    get time() { return elapsed; },
    lookAt(pos, target) {
      const p = new THREE.Vector3(pos[0], pos[1], pos[2]);
      const t = new THREE.Vector3(target[0], target[1], target[2]);
      const hadDamping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      camera.position.copy(p); controls.target.copy(t); controls.update();
      controls.enableDamping = hadDamping;
      clampTarget(controls, camera);
      controls.update();
    },
    reset() { snapView(CAM_START, CAM_TARGET); },
  };
  return { renderer, scene, camera, controls, composer };
}
