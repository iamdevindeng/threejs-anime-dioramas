import { chromium } from 'playwright-core';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--hide-scrollbars','--force-device-scale-factor=1'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await page.goto('file://' + path.join(root, 'dist/index.html'), { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction(() => window.__harborReady === true, null, { timeout: 30000 });
await page.waitForTimeout(1500);
await mkdir(path.join(root, 'shots'), { recursive: true });
const state = async (tag) => { const s = await page.evaluate(() => { const h = window.__harbor; const st = h.getState(); return { camera: st.camera.map(v => +v.toFixed(2)), target: st.target.map(v => +v.toFixed(2)), dist: +h.camera.position.distanceTo(h.controls.target).toFixed(2), fps: st.fps, calls: st.drawCalls, tris: st.triangles, simTime: +st.simTime.toFixed(1) }; }); console.log(tag, JSON.stringify(s)); return s; };
await page.screenshot({ path: path.join(root, 'shots/test-default.png') });
const s0 = await state('default');
// drag rotate
await page.mouse.move(800, 500); await page.mouse.down();
for (let i = 1; i <= 18; i++) await page.mouse.move(800 + i * 16, 500 - i * 2);
await page.mouse.up(); await page.waitForTimeout(1000);
const s1 = await state('after-drag');
await page.screenshot({ path: path.join(root, 'shots/test-rotated.png') });
// wheel zoom in
await page.mouse.move(800, 500); await page.mouse.wheel(0, -700); await page.waitForTimeout(1000);
const s2 = await state('after-zoom');
await page.screenshot({ path: path.join(root, 'shots/test-zoomed.png') });
// right drag pan
await page.mouse.move(800, 500); await page.mouse.down({ button: 'right' });
for (let i = 1; i <= 12; i++) await page.mouse.move(800 - i * 9, 500 - i * 6);
await page.mouse.up({ button: 'right' }); await page.waitForTimeout(700);
const s3 = await state('after-pan');
// double click reset
await page.mouse.dblclick(800, 500); await page.waitForTimeout(1600);
const s4 = await state('after-reset');
await page.screenshot({ path: path.join(root, 'shots/test-reset.png') });
console.log('errors', JSON.stringify(errs));
await browser.close();
