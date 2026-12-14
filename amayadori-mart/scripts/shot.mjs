import { chromium } from 'playwright-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// usage: node scripts/shot.mjs <url|file> <out.png> [--w=1600] [--h=1000] [--scale=1] [--wait=3200] [--eval="js"] [--mouse="x,y;dragToX,dragToY;wheel"] 
const args = process.argv.slice(2);
const input = args[0];
const out = path.resolve(args[1]);
const get = (name, def) => { const a = args.find(x => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : def; };
const width = parseInt(get('w', '1600'), 10);
const height = parseInt(get('h', '1000'), 10);
const scale = parseFloat(get('scale', '1'));
const wait = parseInt(get('wait', '3200'), 10);
const evalJs = get('eval', '');
const url = /^https?:|^file:/.test(input) ? input : pathToFileURL(path.resolve(input)).href;

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage', '--hide-scrollbars', '--force-color-profile=srgb', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push('[' + m.type() + '] ' + m.text()); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
try {
  await page.waitForFunction(() => window.__READY__ === true, { timeout: 45000 });
} catch (e) {
  errors.push('[ready-timeout] ' + e.message);
}
await page.waitForTimeout(wait);
if (evalJs) {
  try {
    const r = await page.evaluate(evalJs);
    if (r !== undefined) console.log('eval ->', JSON.stringify(r));
  } catch (e) { errors.push('[eval] ' + e.message); }
}
await page.waitForTimeout(350);
await page.screenshot({ path: out, type: 'path.extname(out)' === '.jpg' ? 'jpeg' : 'png' });
// diagnostics
try {
  const info = await page.evaluate(() => {
    const a = window.__amayadori;
    if (!a) return null;
    const gl = a.renderer.getContext();
    return {
      renderer: gl.getParameter(gl.RENDERER), vendor: gl.getParameter(gl.VENDOR),
      calls: a.renderer.info.render.calls, triangles: a.renderer.info.render.triangles,
      programs: a.renderer.info.programs ? a.renderer.info.programs.length : null,
      textures: a.renderer.info.memory.textures, geometries: a.renderer.info.memory.geometries,
      camera: a.camera.position.toArray().map(n => +n.toFixed(2)),
      target: a.controls.target.toArray().map(n => +n.toFixed(2)),
      time: +a.time.toFixed(2),
    };
  });
  console.log('info', JSON.stringify(info));
} catch (e) {}
if (errors.length) console.log('console issues:\n' + errors.slice(0, 25).join('\n'));
else console.log('no console issues');
await browser.close();
console.log('shot', out);
