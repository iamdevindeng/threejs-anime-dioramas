import * as THREE from 'three';
import { LAYOUT } from './core.js';

/* ------------------------------------------------------------------ *
 *  Rendering pipeline: planar reflections (objects only, alpha mask),
 *  ink-outline pass from depth + view normals, soft bloom, high-key
 *  watercolour grade and paper grain.  Final image is written to the
 *  canvas as sRGB.
 * ------------------------------------------------------------------ */

const SKY_FALLBACK = new THREE.Color('#e9f7f3');
const INK = new THREE.Color('#173f4a');

function makeReflectionTarget(w, h) {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
  return rt;
}

const VERT_FULL = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG_COMPOSITE = /* glsl */`
  precision highp float;
  uniform sampler2D tColor;
  uniform sampler2D tNormal;
  uniform sampler2D tDepth;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uNear;
  uniform float uFar;
  uniform float uExposure;
  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float linearDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
  }
  vec3 toSRGB(vec3 c) {
    c = max(c, 0.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }

  void main() {
    vec2 uv = vUv;
    vec2 px = 1.0 / uResolution;

    // ---- colour texture (linear HDR) ----
    vec3 col = texture2D(tColor, uv).rgb;

    // ---- soft glow / bloom on bright pixels (two rings) ----
    vec3 glow = vec3(0.0);
    float wsum = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853981634 + 0.4;
      vec2 d1 = vec2(cos(a), sin(a));
      vec3 s1 = texture2D(tColor, uv + d1 * px * 3.2).rgb;
      vec3 s2 = texture2D(tColor, uv + d1 * px * 7.5).rgb;
      glow += max(s1 - 0.82, 0.0) * 0.75 + max(s2 - 0.86, 0.0) * 0.55;
      wsum += 1.3;
    }
    glow /= wsum;
    // warm, softly bloomed highlights
    col += glow * vec3(1.22, 1.02, 0.76) * 0.5;

    // ---- filmsy high-key tone curve ----
    col = 1.0 - exp(-col * uExposure);
    col = pow(col, vec3(1.0 / 2.2));

    // ---- colour grade: lifted luminous shadows, gentle pastel contrast ----
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, vec3(0.82, 0.94, 0.94), (1.0 - smoothstep(0.02, 0.38, lum)) * 0.06);
    col = (col - 0.5) * 1.045 + 0.5 + 0.0;
    // saturation nudge
    float l2 = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(l2), col, 1.22);
    // warm cream sunlight / cool airy shadows
    col += vec3(0.026, 0.016, 0.002) * smoothstep(0.62, 1.0, l2);
    col = clamp(col, 0.0, 1.0);

    // ---- ink line extraction from depth + view normals ----
    float dC = linearDepth(texture2D(tDepth, uv).x);
    vec3 nC = texture2D(tNormal, uv).xyz * 2.0 - 1.0;
    float dEdge = 0.0;
    float nEdge = 0.0;
    // 8 taps, slightly biased to the diagonal for smooth silhouettes
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853981634 + 0.3927;
      vec2 off = vec2(cos(a), sin(a)) * px * 1.15;
      vec2 suv = uv + off;
      float dN = linearDepth(texture2D(tDepth, suv).x);
      vec3 nN = normalize(texture2D(tNormal, suv).xyz * 2.0 - 1.0);
      // relative log-depth discontinuity -> outlines around silhouettes and overlaps
      float dl = abs(log(max(dC, 0.01) / max(dN, 0.01)));
      dEdge = max(dEdge, smoothstep(0.013, 0.034, dl));
      float nd = 1.0 - clamp(dot(normalize(nC), nN), -1.0, 1.0);
      nEdge = max(nEdge, smoothstep(0.22, 0.6, nd));
    }
    float edge = clamp(max(dEdge, nEdge * 0.72), 0.0, 1.0);
    // avoid drawing lines on empty sky: far depth = no depth written (1.0 -> huge), both sky samples equal
    // normal edges on screen-space antialiased edges are naturally thin.
    vec3 ink = vec3(0.052, 0.19, 0.235);
    // slightly coloured ink picks up warmth on lit surfaces
    ink = mix(ink, ink * vec3(1.65, 1.1, 0.82), smoothstep(0.6, 0.98, l2) * 0.35);
    col = mix(col, ink, edge * 0.9);

    // ---- sun wash from upper-left + airy vignette ----
    vec2 sdir = uv - vec2(0.08, 0.9);
    float wash = exp(-dot(sdir, sdir) * 4.2);
    col += vec3(0.026, 0.019, 0.007) * wash;
    vec2 vc = uv - 0.5;
    float vig = smoothstep(0.86, 0.34, length(vc * vec2(0.9, 1.08)));
    col *= mix(0.9, 1.0, vig);
    col = mix(col, col * vec3(0.975, 1.0, 1.01) + vec3(0.01, 0.016, 0.016), (1.0 - vig) * 0.45);

    // ---- watercolour paper grain (static, very fine) ----
    vec2 gp = uv * uResolution / 1.6;
    float g1 = hash12(floor(gp));
    float g2 = hash12(floor(gp * 0.31) + 17.2);
    float g3 = hash12(floor(gp * 3.1) + 5.1);
    col += (g1 - 0.5) * 0.018 + (g2 - 0.5) * 0.02 + (g3 - 0.5) * 0.01;
    // faint paper tooth masking in highlights, keeps pastel from looking plastic
    col *= 0.994 + 0.012 * g2;

    // very soft edge vignette / final clamp
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

const VERT_NORMAL = /* glsl */`
  varying vec3 vN;
  void main() {
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const FRAG_NORMAL = /* glsl */`
  precision highp float;
  varying vec3 vN;
  void main() {
    vec3 n = normalize(vN);
    gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
  }
`;

export function createPipeline({ renderer, scene, camera, water, ext = {} }) {
  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  let W = Math.max(2, Math.floor(size.x));
  let H = Math.max(2, Math.floor(size.y));

  const sceneRT = new THREE.WebGLRenderTarget(W, H, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: true, stencilBuffer: false, samples: 4, generateMipmaps: false,
  });
  sceneRT.texture.colorSpace = THREE.LinearSRGBColorSpace;

  const depthTex = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
  depthTex.format = THREE.DepthFormat;
  depthTex.minFilter = THREE.NearestFilter;
  depthTex.magFilter = THREE.NearestFilter;
  const normalRT = new THREE.WebGLRenderTarget(W, H, {
    type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    depthBuffer: true, stencilBuffer: false, generateMipmaps: false,
  });
  normalRT.depthTexture = depthTex;
  normalRT.texture.colorSpace = THREE.NoColorSpace;

  const waterRT = makeReflectionTarget(1152, 720);
  const deckRT = makeReflectionTarget(768, 480);

  // fullscreen composite
  const compScene = new THREE.Scene();
  const compCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const compMat = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: sceneRT.texture },
      tNormal: { value: normalRT.texture },
      tDepth: { value: depthTex },
      uResolution: { value: new THREE.Vector2(W, H) },
      uTime: { value: 0 },
      uNear: { value: camera.near },
      uFar: { value: camera.far },
      uExposure: { value: 1.11 },
    },
    vertexShader: VERT_FULL,
    fragmentShader: FRAG_COMPOSITE,
    depthTest: false, depthWrite: false,
  });
  const compQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compMat);
  compQuad.frustumCulled = false;
  compScene.add(compQuad);

  const normalMat = new THREE.ShaderMaterial({
    vertexShader: VERT_NORMAL,
    fragmentShader: FRAG_NORMAL,
    side: THREE.DoubleSide,
  });

  const reflectCam = new THREE.PerspectiveCamera();
  reflectCam.layers.set(0);

  // hidden lists, lazily collected
  let hiddenInOutline = [];
  let hiddenInReflections = [];
  let collected = false;
  function collectHidden() {
    hiddenInOutline = []; hiddenInReflections = [];
    scene.traverse((o) => {
      if (!o.isMesh && !o.isLine && !o.isPoints && !o.isSprite) return;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!mat) return;
      if (o.userData.noOutline || o.userData.noReflection || mat.transparent || mat.isSprite || mat.isLine || mat.isPoints || mat.depthWrite === false || (o.userData.layer === 2)) {
        hiddenInOutline.push(o);
      }
      if (o.userData.noReflection) hiddenInReflections.push(o);
    });
    if (water) {
      // Water surface stays in the depth/normal pass: it acts as an opaque occluder
      // so submerged objects (seen from above) don't get ink lines painted on top of
      // the water. Objects visible through the vertical cutaway glass stay outlined.
      for (const o of [...(water.surfaceMeshes || [water.waterMesh]), water.puddleMesh, water.cutMesh, water.foamLayer, water.sparkleLayer]) {
        if (o) {
          if (o !== water.waterMesh && !(water.surfaceMeshes || []).includes(o) && !hiddenInOutline.includes(o)) hiddenInOutline.push(o);
          if (!hiddenInReflections.includes(o)) hiddenInReflections.push(o);
        }
      }
      if (water.cutGroup) {
        water.cutGroup.traverse((o) => {
          if ((o.isMesh || o.isSprite || o.isLine) && !hiddenInReflections.includes(o)) hiddenInReflections.push(o);
          if ((o.isMesh || o.isSprite || o.isLine) && !hiddenInOutline.includes(o)) hiddenInOutline.push(o);
        });
      }
    }
    if (ext.noOutline) for (const o of ext.noOutline) if (o && !hiddenInOutline.includes(o)) hiddenInOutline.push(o);
    if (ext.noReflection) for (const o of ext.noReflection) if (o && !hiddenInReflections.includes(o)) hiddenInReflections.push(o);
    collected = true;
  }

  const _prevColor = new THREE.Color();
  const _clipPlane = new THREE.Plane();
  const _bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const _camPos = new THREE.Vector3();
  const _look = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _target = new THREE.Vector3();
  const _tmp = new THREE.Vector3();

  function renderReflection(target, planeY, texMatrix, hideList, clearToSky) {
    // mirrored camera for a horizontal plane y = planeY
    _camPos.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(_fwd);
    _look.copy(_camPos).add(_fwd);
    _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    reflectCam.position.set(_camPos.x, 2 * planeY - _camPos.y, _camPos.z);
    _target.set(_look.x, 2 * planeY - _look.y, _look.z);
    reflectCam.up.set(_up.x, -_up.y, _up.z);
    reflectCam.lookAt(_target);
    reflectCam.near = camera.near; reflectCam.far = camera.far;
    reflectCam.fov = camera.fov; reflectCam.aspect = camera.aspect;
    reflectCam.updateProjectionMatrix();
    reflectCam.layers.set(0);
    reflectCam.updateMatrixWorld(true);
    reflectCam.matrixWorldInverse.copy(reflectCam.matrixWorld).invert();

    // world-space projection of the mirror image
    texMatrix.copy(_bias).multiply(reflectCam.projectionMatrix).multiply(reflectCam.matrixWorldInverse);

    const prevRT = renderer.getRenderTarget();
    const prevClip = renderer.clippingPlanes;
    const prevAuto = renderer.shadowMap.autoUpdate;
    const prevColor = renderer.getClearColor(_prevColor).clone();
    const prevAlpha = renderer.getClearAlpha();
    const prevXr = renderer.xr.enabled;

    for (const o of hideList) { o.userData.__prevVis = o.visible; o.visible = false; }

    // clip everything below the mirror plane; keep alpha=0 outside reflected geometry
    _clipPlane.set(new THREE.Vector3(0, 1, 0), -planeY + 0.015);
    renderer.clippingPlanes = [_clipPlane];
    renderer.shadowMap.autoUpdate = false;
    renderer.xr.enabled = false;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    renderer.render(scene, reflectCam);

    // restore
    for (const o of hideList) { o.visible = o.userData.__prevVis === undefined ? true : o.userData.__prevVis; delete o.userData.__prevVis; }
    renderer.clippingPlanes = prevClip;
    renderer.shadowMap.autoUpdate = prevAuto;
    renderer.setClearColor(prevColor, prevAlpha);
    renderer.xr.enabled = prevXr;
    renderer.setRenderTarget(prevRT);
  }

  function resize(cssW, cssH) {
    renderer.getDrawingBufferSize(size);
    W = Math.max(2, Math.floor(size.x)); H = Math.max(2, Math.floor(size.y));
    sceneRT.setSize(W, H);
    normalRT.setSize(W, H);
    compMat.uniforms.uResolution.value.set(W, H);
  }

  let frame = 0;
  function render(time) {
    if (!collected) collectHidden();
    frame++;
    camera.updateMatrixWorld();
    const baseHidden = hiddenInReflections.slice();
    if (water) {
      for (const o of [...(water.surfaceMeshes || [water.waterMesh]), water.puddleMesh, water.cutGroup].filter(Boolean)) {
        if (!baseHidden.includes(o)) baseHidden.push(o);
      }
    }
    if (ext.noReflection) for (const o of ext.noReflection) if (o && !baseHidden.includes(o)) baseHidden.push(o);

    // 1) planar reflection for the harbor water surface
    renderReflection(waterRT, LAYOUT.waterY, water.waterUniforms.uTextureMatrix.value, baseHidden, false);
    water.waterUniforms.uReflection.value = waterRT.texture;
    // 2) planar reflection for rain puddles on the concrete deck
    renderReflection(deckRT, 0.028, water.puddleUniforms.uDeckMatrix.value, baseHidden, true);
    water.puddleUniforms.uDeckReflection.value = deckRT.texture;

    // 3) main beauty pass (camera sees layer 0 and sky layer 2)
    const prevRT = renderer.getRenderTarget();
    const prevAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = true;
    renderer.setRenderTarget(sceneRT);
    renderer.setClearColor(SKY_FALLBACK, 1);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = prevAuto;
    renderer.setRenderTarget(prevRT);

    // 4) normal + depth pass for ink outlines (opaque objects only, layer 0)
    const prevOverride = scene.overrideMaterial;
    const prevMask = camera.layers.mask;
    const prevRT2 = renderer.getRenderTarget();
    camera.layers.set(0);
    scene.overrideMaterial = normalMat;
    for (const o of hiddenInOutline) { o.userData.__prevVisN = o.visible; o.visible = false; }
    renderer.setRenderTarget(normalRT);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);
    for (const o of hiddenInOutline) { o.visible = o.userData.__prevVisN === undefined ? true : o.userData.__prevVisN; delete o.userData.__prevVisN; }
    scene.overrideMaterial = prevOverride;
    camera.layers.mask = prevMask;
    renderer.setRenderTarget(prevRT2);

    // 5) composite to screen
    compMat.uniforms.uTime.value = time;
    compMat.uniforms.uNear.value = camera.near;
    compMat.uniforms.uFar.value = camera.far;
    renderer.setRenderTarget(null);
    renderer.setClearColor(SKY_FALLBACK, 1);
    renderer.clear(true, true, true);
    renderer.render(compScene, compCam);
  }

  return {
    render, resize,
    refreshHidden() { collected = false; },
    get targets() { return { sceneRT, normalRT, waterRT, deckRT }; },
    compMat,
  };
}

export default { createPipeline };
