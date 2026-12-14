import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map(a => { const m = a.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [a.replace(/^--/, ''), true]; }));
const html = args.html || 'dist/index.html';
const out = args.out || 'shots/preview.png';
const w = Number(args.w || 1600), h = Number(args.h || 1000);
const wait = Number(args.wait || 3200);
const url = args.url || ('file://' + path.join(root, html));
const evalJs = args.eval || '';
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--force-device-scale-factor=1', '--disable-web-security'],
});
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: Number(args.dpr || 1) });
const logs = [];
page.on('console', m => { const t = m.text(); logs.push(`[${m.type()}] ${t}`); if (m.type() === 'error' || m.type() === 'warning') console.log(`[console.${m.type()}] ${t.slice(0, 600)}`); });
page.on('pageerror', e => { logs.push('[pageerror] ' + e.message); console.log('[pageerror]', (e.stack || e.message).slice(0, 2200)); });
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction(() => window.__harborReady === true, null, { timeout: 30000 }).catch(() => console.log('[warn] ready timeout'));
await page.waitForTimeout(wait);
if (args.eval) {
  const r = await page.evaluate(evalJs);
  if (r !== undefined) console.log('[eval]', JSON.stringify(r));
  await page.waitForTimeout(Number(args.after || 1600));
}
if (args.extraEval) {
  const r = await page.evaluate(args.extraEval);
  if (r !== undefined) console.log('[extraEval]', JSON.stringify(r));
  await page.waitForTimeout(Number(args.after2 || 600));
}
const state = await page.evaluate(() => { try { return window.__harbor ? window.__harbor.getState() : null; } catch (e) { return { error: String(e) }; } });
console.log('[state]', JSON.stringify(state));
await mkdir(path.dirname(path.join(root, out)), { recursive: true });
await page.screenshot({ path: path.join(root, out), type: out.endsWith('.jpg') ? 'jpeg' : 'png', quality: out.endsWith('.jpg') ? 90 : undefined });
console.log('[shot]', out);
if (args.logs) console.log(logs.slice(-30).join('\n'));
await browser.close();
