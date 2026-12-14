import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--hide-scrollbars','--force-device-scale-factor=1'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const errs=[]; page.on('pageerror', e=>errs.push(e.message)); page.on('console', m=>{ if(m.type()==='error') errs.push(m.text().slice(0,200)); });
await page.goto('file://' + path.join(root, 'dist/index.html'), { waitUntil: 'load' });
await page.waitForFunction(() => window.__harborReady === true, null, { timeout: 30000 });
const t0 = Date.now();
let lh=null, rb=null;
for (let i=0;i<180;i++) {
  await page.waitForTimeout(250);
  const s = await page.evaluate(() => { const h = window.__harbor; const st = h.getState(); return { t: st.simTime, lh: st.lighthouse, rb: st.rainbow, rain: st.rain }; });
  if (!lh && s.lh > 0.5) { lh = s; console.log('LIGHTHOUSE_AUTO', JSON.stringify({t:+s.t.toFixed(1), lh:+s.lh.toFixed(2), wall:((Date.now()-t0)/1000).toFixed(1)})); await page.screenshot({ path: path.join(root, 'shots/auto-lighthouse.png') }); }
  if (!rb && s.rb > 0.6) { rb = s; console.log('RAINBOW_AUTO', JSON.stringify({t:+s.t.toFixed(1), rb:+s.rb.toFixed(2), rain:+s.rain.toFixed(2), wall:((Date.now()-t0)/1000).toFixed(1)})); await page.screenshot({ path: path.join(root, 'shots/auto-rainbow.png') }); break; }
  if (s.t > 50) break;
}
console.log('RESULT', JSON.stringify({lh: !!lh, rainbow: !!rb, errs}));
await browser.close();
