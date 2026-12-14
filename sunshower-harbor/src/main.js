import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LAYOUT, SUN_POS, PALETTE, clamp, lerp, smoothstep } from './core.js';
import { createWorld } from './world.js';
import { createWater } from './water.js';
import { createPipeline } from './post.js';
import { createBuildings } from './buildings.js';
import { createBoats } from './boats.js';
import { createProps } from './props.js';
import { createWeather } from './weather.js';
import { createLife } from './life.js';

/* ------------------------------------------------------------------ *
 *  潮見港 · 太阳雨中的小渔港堤岸
 *  A collectible little harbor caught in a sun-shower. No UI.
 *  Drag to orbit · wheel/pinch to zoom · right-drag to pan · double-click to reset.
 * ------------------------------------------------------------------ */

const app = document.getElementById('app');
const boot = document.getElementById('boot');

// ------------------------------- renderer ----------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
const DPR = Math.min(window.devicePixelRatio || 1, 1.65);
renderer.setPixelRatio(DPR);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor('#e9f7f3', 1);
app.appendChild(renderer.domElement);

// -------------------------------- scene ------------------------------------
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#d8efee', 48, 112);

const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.1, 170);
camera.layers.enable(2); // sky, weather, glows
const HOME = { pos: new THREE.Vector3(18.5, 12.4, 34.6), target: new THREE.Vector3(0.2, 0.2, 3.6) };

// Responsive framing: on narrow / portrait screens widen the lens a little and
// pull the home camera back so the whole square diorama still fits.
function viewSettings(aspect) {
  if (aspect >= 1.5) return { fov: 34, distScale: 1 };
  if (aspect >= 1.05) {
    const k = (1.5 - aspect) / 0.45;
    return { fov: 34 + 8 * k, distScale: 1 + 0.12 * k };
  }
  const k = clamp((1.05 - aspect) / 0.6, 0, 1);
  return { fov: 42 + 5 * k, distScale: 1.12 + 1.03 * k };
}
function homePose() {
  const vs = viewSettings(window.innerWidth / Math.max(1, window.innerHeight));
  const target = HOME.target.clone();
  const pos = target.clone().addScaledVector(HOME.pos.clone().sub(HOME.target), vs.distScale);
  return { pos, target };
}
const initView = viewSettings(window.innerWidth / Math.max(1, window.innerHeight));
const initHome = homePose();
camera.fov = initView.fov;
camera.position.copy(initHome.pos);
camera.lookAt(initHome.target);
camera.updateProjectionMatrix();

// ------------------------------- controls ----------------------------------
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(initHome.target);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.rotateSpeed = 0.56;
controls.zoomSpeed = 0.78;
controls.panSpeed = 0.62;
controls.screenSpacePanning = true;
controls.minDistance = 7.5;
controls.maxDistance = 50 * initView.distScale;
controls.minPolarAngle = 0.32;
controls.maxPolarAngle = 1.44;
controls.enablePan = true;
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
controls.update();

renderer.domElement.addEventListener('pointerdown', () => renderer.domElement.classList.add('dragging'));
window.addEventListener('pointerup', () => renderer.domElement.classList.remove('dragging'));

// -------------------------------- lights -----------------------------------
const sunLight = new THREE.DirectionalLight('#ffefcc', 3.6);
sunLight.position.set(...SUN_POS);
sunLight.target.position.set(-0.4, 0.3, -0.4);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -18.5;
sunLight.shadow.camera.right = 18.5;
sunLight.shadow.camera.top = 18.5;
sunLight.shadow.camera.bottom = -18.5;
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 58;
sunLight.shadow.bias = -0.00035;
sunLight.shadow.normalBias = 0.045;
sunLight.shadow.radius = 2.4;
scene.add(sunLight, sunLight.target);

const fillLight = new THREE.DirectionalLight('#cfeaf3', 0.3);
fillLight.position.set(12, 7, -8);
scene.add(fillLight);

const hemiLight = new THREE.HemisphereLight('#f4fcff', '#86b1ae', 1.2);
scene.add(hemiLight);

const ambient = new THREE.AmbientLight('#fff7e8', 0.11);
scene.add(ambient);

const BASE_SUN = 3.6, BASE_HEMI = 1.2, BASE_FILL = 0.3;

// ------------------------------- modules -----------------------------------
renderer.info.autoReset = false;
const T0 = performance.now();
const timings = {};
const tick = (name) => { timings[name] = Math.round(performance.now() - T0); };
const ctx = { scene, camera, renderer };
const world = createWorld(ctx);
scene.add(world.group); tick('world');

const buildings = createBuildings(ctx);
scene.add(buildings.group); tick('buildings');

const boats = createBoats(ctx);
scene.add(boats.group); tick('boats');

const props = createProps(ctx);
scene.add(props.group); tick('props');

const water = createWater(ctx);
scene.add(water.group); tick('water');

const weather = createWeather(ctx);
scene.add(weather.group); tick('weather');

const life = createLife(ctx);
scene.add(life.group); tick('life');

// move interior PointLights to scene-level? They are children of groups; three finds them in scene graph automatically.
scene.updateMatrixWorld(true);
if (window.__harborModules) console.log('modules ready');

const pipeline = createPipeline({ renderer, scene, camera, water });
scene.updateMatrixWorld(true);
tick('pipeline');

// ----------------------------- weather & events -----------------------------
// Sunshower with a rare lull: rain thins, a very pale rainbow blooms, then fades.
// The lighthouse wakes for a few heartbeats every now and then.
let simTime = 0;
let paused = false;
let rbStart = -100, rbDur = 10.5, rbNext = 31;
let lhStart = -100, lhDur = 5.4, lhNext = 19.5;
let rbVal = 0, lhVal = 0;

function easeEvent(now, start, dur, rise, fall) {
  const u = now - start;
  if (u <= 0 || u >= dur) return 0;
  if (u < rise) return smoothstep(0, rise, u);
  if (u > dur - fall) return smoothstep(dur, dur - fall, u);
  return 1;
}
function triggerRainbow(dur = 10.5) {
  rbStart = simTime; rbDur = dur; rbNext = simTime + dur + 42 + Math.random() * 26;
  // if lighthouse is near, push it politely later
  if (simTime > lhStart - 1 && simTime < lhStart + lhDur + 2) lhNext = Math.max(lhNext, simTime + dur + 8);
}
function triggerLighthouse(dur = 5.4) {
  lhStart = simTime; lhDur = dur; lhNext = simTime + dur + 34 + Math.random() * 26;
}
function computeEnv(t, dt) {
  // schedule rare events
  if (t >= rbNext) triggerRainbow(9.5 + Math.random() * 2.5);
  if (t >= lhNext) triggerLighthouse(4.8 + Math.random() * 1.8);
  rbVal = easeEvent(t, rbStart, rbDur, 1.6, 2.8);
  lhVal = easeEvent(t, lhStart, lhDur, 0.7, 1.2);
  const lull = rbVal;
  const baseRain = 0.88 + 0.055 * Math.sin(t * 0.31 + 0.7) + 0.035 * Math.sin(t * 0.83 + 2.1);
  const rain = clamp(baseRain * (1 - 0.82 * lull), 0.1, 1);
  const sun = 1 + 0.075 * Math.sin(t * 0.17 + 0.4) + 0.038 * Math.sin(t * 0.41 + 1.2) + 0.02 * Math.sin(t * 0.73);
  const gust = 0.86 + 0.2 * Math.sin(t * 0.27 + 1.3) + 0.1 * Math.sin(t * 0.61 + 0.2) + 0.05 * Math.sin(t * 1.05);
  return { time: t, dt, rain, sun, gust, event: { rainbow: rbVal, lighthouse: lhVal } };
}

// ------------------------------ view reset ----------------------------------
let resetAnim = null;
let userMoved = false;
function resetView(immediate = false) {
  const home = homePose();
  if (immediate) {
    camera.position.copy(home.pos); controls.target.copy(home.target); controls.update();
    resetAnim = null; userMoved = false; return;
  }
  resetAnim = { t: 0, fromPos: camera.position.clone(), fromTarget: controls.target.clone() };
}
renderer.domElement.addEventListener('dblclick', () => resetView());
controls.addEventListener('start', () => { resetAnim = null; userMoved = true; });

// keep the orbit target inside the diorama so the model can never be lost
function clampTarget() {
  const t = controls.target;
  const nx = clamp(t.x, -6.8, 6.8), ny = clamp(t.y, 0.0, 3.8), nz = clamp(t.z, -6.8, 6.8);
  if (nx !== t.x || ny !== t.y || nz !== t.z) { t.set(nx, ny, nz); }
}

// ------------------------------ resize --------------------------------------
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  const aspect = w / Math.max(1, h);
  const vs = viewSettings(aspect);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
  renderer.setSize(w, h);
  camera.aspect = aspect;
  camera.fov = vs.fov;
  camera.updateProjectionMatrix();
  controls.maxDistance = 50 * vs.distScale;
  pipeline.resize(w, h);
  if (!userMoved) resetView(true);
}
window.addEventListener('resize', onResize);

// ------------------------------- animation ---------------------------------
let lastNow = performance.now();
let frameCount = 0;
let fpsSmooth = 60;
let firstFrames = 0;
let lastStats = { calls: 0, tris: 0 }; let lastFrameMs = 0;

function animate(nowMs) {
  requestAnimationFrame(animate);
  const now = nowMs / 1000;
  let realDt = now - lastNow;
  lastNow = now;
  if (!(realDt > 0)) realDt = 0.016;
  realDt = Math.min(realDt, 0.06);
  fpsSmooth = lerp(fpsSmooth, 1 / Math.max(realDt, 0.001), 0.06);
  let dt = paused ? 0 : realDt;
  if (!paused) simTime += dt;
  const t = simTime;

  // camera reset easing
  if (resetAnim) {
    resetAnim.t = Math.min(1, resetAnim.t + realDt / 0.9);
    const e = 1 - Math.pow(1 - resetAnim.t, 3);
    const home = homePose();
    camera.position.lerpVectors(resetAnim.fromPos, home.pos, e);
    controls.target.lerpVectors(resetAnim.fromTarget, home.target, e);
    if (resetAnim.t >= 1) { resetAnim = null; userMoved = false; }
  }

  controls.update();
  clampTarget();
  // never let the camera dip below the diorama top
  if (camera.position.y < 1.2) camera.position.y = 1.2;
  // keep aerial haze scaled to viewing distance (so mobile wide shots stay crisp)
  const camDist = camera.position.distanceTo(controls.target);
  scene.fog.near = camDist * 1.25;
  scene.fog.far = camDist * 3.1;
  if (water.waterUniforms.uFogNear) {
    water.waterUniforms.uFogNear.value = camDist * 0.94;
    water.waterUniforms.uFogFar.value = camDist * 2.45;
  }

  const env = computeEnv(t, dt);
  sunLight.intensity = BASE_SUN * env.sun;
  hemiLight.intensity = BASE_HEMI * (0.93 + 0.07 * env.sun);
  fillLight.intensity = BASE_FILL * (0.9 + 0.1 * env.sun);

  world.update(t, dt, env);
  buildings.update(t, dt, env);
  boats.update(t, dt, env);
  props.update(t, dt, env);
  weather.update(t, dt, env);
  life.update(t, dt, env);
  water.update(t, dt, env);

  const r0 = performance.now();
  renderer.info.reset();
  pipeline.render(t);
  lastFrameMs = lerp(lastFrameMs || (performance.now() - r0), performance.now() - r0, 0.15);
  lastStats = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };

  frameCount++;
  if (firstFrames < 4) {
    firstFrames++;
    if (firstFrames === 3) {
      if (boot) {
        boot.classList.add('hidden');
        setTimeout(() => { try { boot.remove(); } catch (e) {} }, 900);
      }
      window.__harborReady = true;
    }
  }
}
requestAnimationFrame(animate);

// debug / integration hooks (not exposed as UI)
window.__harbor = {
  triggerRainbow, triggerLighthouse, resetView,
  pause(v = true) { paused = !!v; },
  setView(pos, target) {
    if (pos) camera.position.set(pos[0], pos[1], pos[2]);
    if (target) controls.target.set(target[0], target[1], target[2]);
    controls.update();
  },
  getState() {
    return {
      simTime, paused, rainbow: rbVal, lighthouse: lhVal, rain: computeEnv(simTime, 0).rain,
      camera: camera.position.toArray(), target: controls.target.toArray(), fps: +fpsSmooth.toFixed(1), frameMs: +lastFrameMs.toFixed(1),
      drawCalls: lastStats.calls, triangles: lastStats.tris, timings,
      frames: frameCount, renderer: { calls: renderer.info.render.calls, tris: renderer.info.render.triangles },
    };
  },
  modules: { world, buildings, boats, props, water, weather, life, pipeline },
  scene, camera, renderer, controls, THREE,
};

// hide boot even if something stalls
setTimeout(() => { if (boot) boot.classList.add('hidden'); }, 3500);
