import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const studioDir = path.join(root, 'studio');
const distDir = path.join(root, 'dist');
const zipPath = path.join(distDir, 'studio-site.zip');

if (path.dirname(studioDir) !== root) {
  throw new Error(`拒绝清理非项目目录：${studioDir}`);
}

const exists = async (target) => {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
};

if (!(await exists(path.join(root, 'landing/index.html')))) {
  throw new Error('缺少 landing/index.html');
}
if (!(await exists(path.join(root, 'builder/index.html')))) {
  throw new Error('缺少 builder/index.html');
}
if (!(await exists(path.join(root, 'builder/template.html')))) {
  throw new Error('缺少 builder/template.html，请先运行 node scripts/build-builder.mjs');
}

await fs.rm(studioDir, { recursive: true, force: true });
await fs.mkdir(studioDir, { recursive: true });

let landingHtml = await fs.readFile(path.join(root, 'landing/index.html'), 'utf8');

let studioConfig = {};
try {
  studioConfig = JSON.parse(await fs.readFile(path.join(root, 'studio.config.json'), 'utf8'));
} catch {
  studioConfig = {};
}

const escapeHtml = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

if (studioConfig.wechatId && String(studioConfig.wechatId).trim()) {
  landingHtml = landingHtml.replaceAll('【替换为你的微信】', escapeHtml(studioConfig.wechatId.trim()));
}

if (!/rel=["']icon["']/i.test(landingHtml)) {
  const icon =
    "<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23050b14'/%3E%3Ctext x='32' y='45' font-size='36' text-anchor='middle' fill='%23f3c96b'%3E%E2%9C%A6%3C/text%3E%3C/svg%3E\" />";
  landingHtml = landingHtml.replace(/<\/head>/i, () => `${icon}\n</head>`);
}
await fs.copyFile(path.join(root, 'landing/landing.css'), path.join(studioDir, 'landing.css'));
await fs.cp(path.join(root, 'landing/assets'), path.join(studioDir, 'assets'), { recursive: true });
await fs.cp(path.join(root, 'builder'), path.join(studioDir, 'builder'), { recursive: true });

const qrRelative = String(studioConfig.qrImage || 'assets/wechat-qr.png').replace(/^\.?\//, '');
if (await exists(path.join(studioDir, qrRelative))) {
  landingHtml = landingHtml.replace(
    /<div class="qr-box"[^>]*>[\s\S]*?<\/div>/,
    `<div class="qr-box" aria-label="微信二维码"><img src="./${qrRelative}" alt="微信二维码" /></div>`
  );
}

await fs.writeFile(path.join(studioDir, 'index.html'), landingHtml);

const builderHtmlPath = path.join(studioDir, 'builder/index.html');
let builderHtml = await fs.readFile(builderHtmlPath, 'utf8');
if (!/name=["']robots["']/i.test(builderHtml)) {
  builderHtml = builderHtml.replace(/<head(\s[^>]*)?>/i, (match) => `${match}\n  <meta name="robots" content="noindex" />`);
  await fs.writeFile(builderHtmlPath, builderHtml);
}

await fs.writeFile(path.join(studioDir, '.nojekyll'), '');

const walk = async (dir, prefix = '') => {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(full, relative)));
    } else {
      const stat = await fs.stat(full);
      files.push({ relative, size: stat.size });
    }
  }
  return files;
};

const files = await walk(studioDir);
const totalBytes = files.reduce((sum, file) => sum + file.size, 0);

await fs.mkdir(distDir, { recursive: true });
await fs.rm(zipPath, { force: true });

const zipResult = spawnSync(
  'tar',
  ['-a', '-cf', zipPath, '-C', studioDir, 'index.html', 'landing.css', 'assets', 'builder', '.nojekyll'],
  {
    encoding: 'utf8',
    windowsHide: true,
  }
);

if (zipResult.status !== 0) {
  throw new Error(`压缩失败：${zipResult.stderr || zipResult.stdout}`);
}

const listResult = spawnSync('tar', ['-tf', zipPath], {
  encoding: 'utf8',
  windowsHide: true,
});

if (listResult.status !== 0) {
  throw new Error(`读取压缩包失败：${listResult.stderr || listResult.stdout}`);
}

const entries = listResult.stdout
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter(Boolean);

const required = [
  'index.html',
  'landing.css',
  'builder/index.html',
  'builder/template.html',
  'builder/pay.config.json',
  '.nojekyll',
];
for (const name of required) {
  if (!entries.includes(name)) {
    throw new Error(`压缩包缺少 ${name}`);
  }
}
if (entries.some((name) => name.startsWith('studio/'))) {
  throw new Error('压缩包多套了一层 studio/ 目录');
}

const zipStat = await fs.stat(zipPath);
const kb = (value) => `${(value / 1024).toFixed(1)} KB`;

console.log(`studio/  ${files.length} 个文件，${kb(totalBytes)}`);
for (const file of files) {
  console.log(`  ${file.relative}  ${kb(file.size)}`);
}
console.log(`dist/studio-site.zip  ${kb(zipStat.size)}，${entries.length} 个条目`);
