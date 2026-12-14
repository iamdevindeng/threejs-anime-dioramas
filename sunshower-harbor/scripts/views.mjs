import { chromium } from 'playwright-core';
import path from 'node:path';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viewsPath = process.argv[2] || 'scripts/views.json';
const views = JSON.parse(await readFile(path.join(root, viewsPath), 'utf8'));
const filter = process.argv[3] || '';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--force-device-scale-factor=1'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
page.on('pageerror', e => console.log('[pageerror]', e.message));
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 800)); });
await page.goto('file://' + path.join(root, 'dist/index.html'), { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction(() => window.__harborReady === true, null, { timeout: 40000 }).catch(() => console.log('[warn] not ready'));
await page.waitForTimeout(1200);
await mkdir(path.join(root, 'shots'), { recursive: true });
for (const v of views) {
  if (filter && !v.name.includes(filter)) continue;
  await page.evaluate((v) => {
    const h = window.__harbor;
    h.pause(!v.live);
    if (v.pos) h.camera.position.set(...v.pos);
    if (v.target) h.controls.target.set(...v.target);
    if (v.fov) { h.camera.fov = v.fov; h.camera.updateProjectionMatrix(); }
    h.controls.update();
    if (v.eval) { try { new Function('h', v.eval)(h); } catch (e) { console.log('evalerr', e.message); } }
  }, v);
  await page.waitForTimeout(v.wait || 1300);
  await page.screenshot({ path: path.join(root, 'shots', v.name + '.png') });
  console.log('[view]', v.name);
}
await browser.close();
