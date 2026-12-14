# 潮見港 · 太阳雨中的小渔港 — team build spec

Read `src/core.js` first: palette, `LAYOUT`, `Batch`, toon material helpers, canvas/texture helpers.
Lead owns `core.js`, `world.js`, `water.js`, `post.js`, `main.js` and final integration.
Everyone else owns their one module file and should not edit others' files.

## Global visual direction
- High-key Japanese-anime background-art diorama: luminous pale cyan / sea-glass / warm wet concrete, low contrast, clean shapes, thin ink outlines added in post.
- Toon materials: `Batch(toonVertexMaterial())` for almost all opaque props (one merged draw call per module/boat), `MeshBasicMaterial` for emissive/self-lit signs, transparent glass materials with low opacity so interiors read.
- Palette + accent rules live in `core.js` `PALETTE`: sea-glass aqua, milky white, concrete grey-white; accents of safety yellow, coral/orange-red ropes, warm brass gold, faded vermilion, rust. Avoid saturated dark colors except small ink/teal accents.
- Everything is on a 22 x 22 diorama base, x/z in [-11, 11], top deck y=0, water y=-0.62. Main quay: x < -2.5 for all z. Back wharf: x in [-2.5, 4.9], z < -6.7. Hill back-left (x<-7.3, z<-6). Water is everywhere else. Camera starts around (15.5, 12.5, 21) looking at ~(-0.4, 1.1, 0.2), so +X and +Z faces are the hero faces. Use LAYOUT coordinates.
- No UI, no HTML overlays, no text outside the 3D scene. Signs and labels are physical 3D objects.
- Detail matters: the user asked for a very dense, collectible-grade miniature with readable interiors, props, signage, wetness, and micro-stories. Favor many small crafted details over big empty shapes. Use canvas textures for signage/lettering/posters/charts/boards.
- Keep draw calls modest: merge static geometry with Batch. Animated groups may keep a few meshes/lights. Do not add post-processing or renderers.
- Interior readability must be tested/simulated with realistic brightness: interiors should be lighter than the exterior shadow side; use emissive/basic warm surfaces and 1–2 warm PointLights (distance ~4–6, low intensity) inside buildings/cabins; glass opacity ~0.10–0.18 and no depthWrite.

## Module API
Each teammate writes ONE file exporting a factory. Attach objects to a returned group; update only uses passed time; no global listeners.

```js
export function createX(ctx) {
  const group = new THREE.Group();
  // build ...
  return { group, update(t, dt, env) { /* ... */ } };
}
```

`ctx` = `{ scene, camera, renderer }` (may be a stub during standalone testing).
`env` provided by main every frame:
```js
{
  time, dt,
  rain,       // 0.15..1 (1 = normal sun-shower, dips briefly for rainbow)
  sun,        // ~0.85..1.12 slow cloud modulation
  gust,       // ~0.55..1.25 wind strength
  event: { rainbow: 0..1, lighthouse: 0..1 } // already eased
}
```
Use `t` (seconds) for idle animation; `dt` only for smoothed state if needed. All motion should be gentle, deterministic, and alive.
Layer conventions: all ordinary scene objects stay on layer 0 (default) so they appear in reflections and outlines. Weather/sky/rain/beams/rainbow/mist must call `obj.layers.set(2)` on every sub-object (main camera enables layer 2; reflections & outline pass only use layer 0). Mark any transparent helper/sprites/particles not wanting ink outlines with `userData.noOutline = true` (post also auto-excludes transparent materials).
If you need transparent glass, make it with transparent MeshBasicMaterial / glassVertexMaterial; post auto-excludes it from outlines. Glass stays layer 0 and is visible in reflections.
Lights: can add to your group. Keep total extra lights small (≤6 across all modules); PointLight distance/decay tuned.

## File ownership / tasks
- boatwright → `src/boats.js` (+ own scratch files under `scripts/dev-boats*`, `shots/boats*`)
- architect → `src/buildings.js` (+ scratch `scripts/dev-buildings*`, `shots/buildings*`)
- prop-master → `src/props.js` (+ scratch `scripts/dev-props*`, `shots/props*`)
- skyweaver → `src/weather.js` (+ scratch `scripts/dev-weather*`, `shots/weather*`)
- tide-life → `src/life.js` (+ scratch `scripts/dev-life*`, `shots/life*`)
- lead → `src/core.js`, `src/world.js`, `src/water.js`, `src/post.js`, `src/main.js`, scripts, integration.

To test standalone: create a scratch entry that imports your factory + core, sets up a basic renderer/camera/lights in an HTML file, bundle with the local esbuild (`npx esbuild …`), screenshot with playwright-core using Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` (headless). You can view the PNG via the read_image tool. Keep scratch files prefixed uniquely. Do not run `npm run build` (lead owns dist during integration) unless coordinate. Bundle-check your module with:
`npx esbuild src/<file>.js --bundle --format=esm --outfile=/tmp/<name>-check.js`
(also run `node --check` on the built file).
Scratch screenshot harness tip: launch chromium with `executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--hide-scrollbars']`; wait for a couple RAFs; capture 1600x1000.

Reply with: files written, what's inside, how to test, any coordinates/assumptions lead needs, and remaining risks. Do not ask questions mid-way unless blocked; make confident art-direction choices.

## Shared LAYOUT anchors (from core.js)
- Decks: left quay x∈[-11,-2.5] all z; back wharf x∈[-2.5,4.9], z∈[-11,-6.7].
- Steps z∈[7.35,9.15], landing platform x∈[-2.5,-0.95], z∈[4.6,7.15], top y=-0.30; boat berths A (0.2, 7.2), B (0.28, 3.45), C (0.92,-0.35), D (6.35,-4.42); bollards b1..b7; lamps A(-3.05,4.15), B(-9.2,-4.9), C(2.05,-6.95), pole D on hill.
- Warehouse x∈[-7.25,-3.55], z∈[-9.55,-5.45]; waiting room x∈[-2.1,1.9], z∈[-10.4,-7.5]; vending at (-10.15,-1.25) facing +X; slipway x∈[3.62,4.92], z -6.72→-4.95; short breakwater curve to lighthouse at (7.32,-6.1); hill back-left.
