import { buildWorld } from './world.js';
import { buildStore } from './store.js';
import { buildInterior } from './interior.js';
import { buildStreet } from './street.js';
import { buildFX } from './fx.js';
import { startApp } from './engine.js';

async function boot() {
  const t0 = performance.now();
  const timings = {};
  window.__timings = timings;
  // Canvas lettering uses the bundled Zen Maru Gothic; wait for both weights before painting any textures.
  try {
    await Promise.all([
      document.fonts.load('700 48px "Zen Maru Gothic"', '雨宿りマート あまやどり 24時間営業 いらっしゃいませ 0123456789'),
      document.fonts.load('900 48px "Zen Maru Gothic"', '雨宿りマート あまやどり 24時間営業 いらっしゃいませ 0123456789'),
    ]);
    await document.fonts.ready;
  } catch (e) { console.warn('font preload', e); }
  timings.fonts = Math.round(performance.now() - t0);

  const canvas = document.getElementById('scene');
  const ctx = { canvas, camera: null, scene: null, renderer: null };
  const t1 = performance.now();
  const world = buildWorld(ctx);
  timings.world = Math.round(performance.now() - t1);
  const t2 = performance.now();
  const store = buildStore(ctx);
  timings.store = Math.round(performance.now() - t2);
  let interior = null, street = null, fx = null;
  const t3 = performance.now();
  try { interior = buildInterior(ctx); } catch (e) { console.error('interior failed', e); }
  timings.interior = Math.round(performance.now() - t3);
  const t4 = performance.now();
  try { street = buildStreet(ctx); } catch (e) { console.error('street failed', e); }
  timings.street = Math.round(performance.now() - t4);
  const t5 = performance.now();
  try { fx = buildFX(ctx); } catch (e) { console.error('fx failed', e); }
  timings.fx = Math.round(performance.now() - t5);
  const t6 = performance.now();
  const app = await startApp({ world, store, interior, street, fx, canvas });
  timings.engine = Math.round(performance.now() - t6);
  timings.totalToStart = Math.round(performance.now() - t0);
  ctx.camera = app.camera; ctx.scene = app.scene; ctx.renderer = app.renderer;
  window.__amayadori.bootInfo = {
    interior: !!interior, street: !!street, fx: !!fx,
    groups: app.scene.children.length,
  };
  window.addEventListener('amayadori:ready', () => { timings.firstFrames = Math.round(performance.now() - t0); }, { once: true });
}

// Paint the breathing night haze first (two frames), then yield a tick before the
// synchronous geometry/shader warm-up so the browser can actually present the backdrop.
function scheduleBoot() {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.__hazePainted = performance.now();
      setTimeout(() => {
        boot().catch((e) => { console.error('boot failed', e); window.__BOOT_ERROR__ = String((e && e.stack) || e); });
      }, 30);
    });
  });
}
scheduleBoot();
