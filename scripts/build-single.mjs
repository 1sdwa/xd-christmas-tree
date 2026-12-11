import fs from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const outDir = path.join(root, 'dist');
await fs.mkdir(outDir, { recursive: true });

const bundled = await build({
  entryPoints: [path.join(root, 'js/main.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  target: ['chrome90', 'safari15'],
  write: false,
  legalComments: 'none',
});

const js = bundled.outputFiles[0].text;
let html = await fs.readFile(path.join(root, 'index.html'), 'utf8');
const css = await fs.readFile(path.join(root, 'css/style.css'), 'utf8');
const icon = await fs.readFile(path.join(root, 'icons/icon-192.png'));
const iconData = `data:image/png;base64,${icon.toString('base64')}`;

html = html
  .replace(
    /\s*<link rel="stylesheet" href="\.\/css\/style\.css"\s*\/>/,
    () => `\n  <style>\n${css}\n  </style>`
  )
  .replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '')
  .replace(/\s*<link rel="manifest"[^>]*>/, '')
  .replace(/\s*<link rel="apple-touch-icon"[^>]*>/, '')
  .replace(/\s*<link rel="icon"[^>]*>/, () => `\n  <link rel="icon" href="${iconData}" />`)
  .replace(
    /\s*<script type="module" src="\.\/js\/main\.js"><\/script>/,
    () => `<script>window.__GIFT_STANDALONE__=true;</script>\n<script>\n${js}\n</script>`
  );

await fs.writeFile(path.join(outDir, 'single.html'), html);
const stat = await fs.stat(path.join(outDir, 'single.html'));
const check = await fs.readFile(path.join(outDir, 'single.html'), 'utf8');
if (!check.includes('id="gift-config"')) {
  throw new Error('single.html 缺少 gift-config 标签，Builder 将无法注入配置');
}
if (check.includes('__GIFT_CONFIG__')) {
  throw new Error('single.html 含未替换的配置占位符');
}
console.log(`dist/single.html  ${(stat.size / 1024).toFixed(1)} KB`);
