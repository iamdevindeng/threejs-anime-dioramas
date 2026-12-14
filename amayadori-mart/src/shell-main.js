import { buildWorld } from './world.js';
import { buildStore } from './store.js';
import { startApp } from './engine.js';

async function boot() {
  try {
    await Promise.all([
      document.fonts.load('700 48px "Zen Maru Gothic"', '雨宿りマート あまやどり 24時間営業 いらっしゃいませ 0123456789'),
      document.fonts.load('900 48px "Zen Maru Gothic"', '雨宿りマート あまやどり 24時間営業 0123456789'),
    ]);
    await document.fonts.ready;
  } catch (e) { console.warn('font preload', e); }
  const canvas = document.getElementById('scene');
  const ctx = { canvas };
  const world = buildWorld(ctx);
  const store = buildStore(ctx);
  await startApp({ world, store, canvas });
  window.__amayadori.bootInfo = { shellOnly: true };
}
boot().catch((e) => { console.error('boot failed', e); window.__BOOT_ERROR__ = String(e && e.stack || e); });
