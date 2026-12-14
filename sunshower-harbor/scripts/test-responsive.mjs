import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--hide-scrollbars','--force-device-scale-factor=1'] });
const sizes = [[1600,1000],[1280,720],[1024,768],[1920,1080],[820,1180],[390,844]];
for (const [w,h] of sizes) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0,200)); });
  await page.goto('file://' + path.join(root, 'dist/index.html'), { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__harborReady === true, null, { timeout: 30000 });
  await page.waitForTimeout(1400);
  const st = await page.evaluate(() => { const h = window.__harbor; const s = h.getState(); return { fov: h.camera.fov, aspect: +h.camera.aspect.toFixed(2), dist: +h.camera.position.distanceTo(h.controls.target).toFixed(1), cam: s.camera.map(v=>+v.toFixed(1)), boot: !!document.getElementById('boot'), domCount: document.body.children.length, fps: s.fps, calls: s.drawCalls }; });
  await page.screenshot({ path: path.join(root, 'shots', `resp-${w}x${h}.png`) });
  console.log(`${w}x${h}`, JSON.stringify(st), 'errs', errs.length);
  await page.close();
}
await browser.close();
