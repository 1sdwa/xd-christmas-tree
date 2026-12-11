import fs from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const source = path.join(root, 'dist/single.html');
const targetDir = path.join(root, 'builder');
const target = path.join(targetDir, 'template.html');

await fs.mkdir(targetDir, { recursive: true });

let html;
try {
  html = await fs.readFile(source, 'utf8');
} catch (error) {
  console.error('缺少 dist/single.html，请先运行 node scripts/build-single.mjs');
  process.exit(1);
}

await fs.writeFile(target, html);
const stat = await fs.stat(target);
const ready = /id=["']gift-config["']/.test(html);

console.log(`builder/template.html  ${(stat.size / 1024).toFixed(1)} KB`);
if (ready) {
  console.log('gift-config 标签：已找到');
} else {
  console.warn('gift-config 标签：缺失，生成器会提示模板版本不匹配');
}
