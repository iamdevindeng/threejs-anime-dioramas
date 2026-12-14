import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const entry = args[0] || 'src/main.js';
const out = args[1] || 'index.html';
const inlineFonts = !args.includes('--link-fonts');

const fontDir = path.join(root, 'assets/fonts');
const [boldB64, blackB64] = await Promise.all([
  readFile(path.join(fontDir, 'ZenMaruGothic-Bold.subset.woff2')).then(b => b.toString('base64')),
  readFile(path.join(fontDir, 'ZenMaruGothic-Black.subset.woff2')).then(b => b.toString('base64')),
]);
let fontsCss;
if (inlineFonts) {
  fontsCss = `
@font-face { font-family: 'Zen Maru Gothic'; font-style: normal; font-weight: 700; font-display: block; src: url(data:font/woff2;base64,${boldB64}) format('woff2'); }
@font-face { font-family: 'Zen Maru Gothic'; font-style: normal; font-weight: 900; font-display: block; src: url(data:font/woff2;base64,${blackB64}) format('woff2'); }
`;
} else {
  fontsCss = `
@font-face { font-family: 'Zen Maru Gothic'; font-style: normal; font-weight: 700; font-display: block; src: url('assets/fonts/ZenMaruGothic-Bold.subset.woff2') format('woff2'); }
@font-face { font-family: 'Zen Maru Gothic'; font-style: normal; font-weight: 900; font-display: block; src: url('assets/fonts/ZenMaruGothic-Black.subset.woff2') format('woff2'); }
`;
}

const result = await build({
  entryPoints: [path.join(root, entry)],
  bundle: true,
  format: 'iife',
  minify: !args.includes('--no-minify'),
  write: false,
  target: ['chrome120', 'safari16.4'],
  legalComments: 'none',
  logLevel: 'warning',
});
const js = result.outputFiles[0].text;
let html = await readFile(path.join(root, 'index.template.html'), 'utf8');
html = html.replace('/*__FONTS__*/', fontsCss);
html = html.replace('/*__JS__*/', () => js.replace(/<\/script/gi, '<\\/script'));
const outPath = path.isAbsolute(out) ? out : path.join(root, out);
await mkdir(path.dirname(outPath), { recursive: true });
await writeFile(outPath, html);
const kb = (Buffer.byteLength(html) / 1024).toFixed(0);
console.log('built', outPath, kb + ' KB', '(js ' + (js.length / 1024).toFixed(0) + ' KB)');
