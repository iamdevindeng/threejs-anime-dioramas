import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = process.env.ENTRY || 'src/main.js';
const outName = process.env.OUT || 'dist/index.html';
const out = await build({
  entryPoints: [path.join(root, entry)],
  bundle: true, format: 'iife', minify: process.env.MINIFY !== '0', write: false,
  target: ['es2020'], legalComments: 'none', logLevel: 'info',
});
const js = out.outputFiles[0].text;
const tpl = await readFile(path.join(root, 'src/index.template.html'), 'utf8');
const html = tpl.replace('<!--APP_SCRIPT-->', () => `<script>\n${js}\n</script>`);
await mkdir(path.join(root, path.dirname(outName)), { recursive: true });
await writeFile(path.join(root, outName), html);
console.log(`[build] ${entry} -> ${outName}  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
