import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const PRODUCT_DIR = path.join(ROOT, 'product');
const STAGING_ROOT = path.join(PRODUCT_DIR, 'staging');
const DIST_ROOT = path.join(ROOT, 'dist', 'product');

const NEUTRAL_CONFIG = Object.freeze({
  recipient: '最特别的你',
  title: '献给最特别的你',
  subtitle: '愿这棵树，替我把祝福慢慢说给你听',
  message: '圣诞快乐。',
  signature: 'To 最特别的你',
  fileName: '给最特别的你',
  theme: 0,
  intro: true,
  photos: [],
});

const PAY_CONFIG = Object.freeze({
  price: 5.2,
  wechatQr: './assets/pay-wechat.png',
  alipayQr: './assets/pay-alipay.png',
  payee: '',
  demo: true,
  note: '虚拟内容，生成后不支持退款；支付遇到问题请联系店主',
});

const PACKAGE_JSON = Object.freeze({
  name: 'interactive-gift-tree',
  version: '1.0.0',
  private: true,
  type: 'module',
  description: '可交互的 3D 圣诞树礼物页与客户自助生成器模板',
  engines: {
    node: '>=18',
  },
  scripts: {
    start: 'node scripts/serve.mjs',
    'build:single': 'node scripts/build-single.mjs',
    'build:builder': 'node scripts/build-builder.mjs',
    'build:studio': 'node scripts/build-studio.mjs',
  },
  devDependencies: {
    esbuild: '^0.25.0',
    three: '^0.187.0',
  },
});

const NEUTRAL_COPY_RULES = [
  ['献给小邓姐姐的圣诞树', '献给最特别的你'],
  ['给小邓姐姐的圣诞树', '给最特别的你'],
  ['圣诞快乐，小邓姐姐。', '圣诞快乐。'],
  ['To 小邓姐姐', 'To 最特别的你'],
  ['例如：小邓姐姐', '例如：最特别的你'],
  ['献给小邓的圣诞树', '献给最特别的你'],
  ['给小邓的圣诞树', '给最特别的你'],
  ['圣诞快乐，小邓。', '圣诞快乐。'],
  ['To 小邓', 'To 最特别的你'],
  ['例如：小邓', '例如：最特别的你'],
  ['小邓姐姐', '最特别的你'],
  ['小邓', '最特别的你'],
];

const PRODUCT_COPY_RULES = [
  [
    '所有内容只在这台设备上生成。生成后，把文件发回给店主，就能得到一个专属链接。',
    '所有内容只在这台设备上生成。生成后可直接下载单文件 HTML，可自行部署或发给对方。',
  ],
  [
    '生成后，把文件发回给店主，就能得到一个专属链接。',
    '生成后可直接下载单文件 HTML，可自行部署或发给对方。',
  ],
  [
    '文件已开始下载。把它发回给店主，就能生成链接。',
    '文件已开始下载，可自行部署或发给对方。',
  ],
  ['把它发回给店主，就能生成链接。', '可自行部署或发给对方。'],
];

const BANNED_PATTERN = /小邓|1sdwa|小青|发回给店主|生成链接|orders\/|shots\/|qa\//i;
const DATA_URL_PATTERN = /data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*,(?:[a-z0-9+/=%._~-]+)/gi;
const PERSONAL_HEAD_TAGS = [
  /[ \t]*<meta\b[^>]*\bproperty=["']og:url["'][^>]*>[ \t]*\r?\n?/gi,
  /[ \t]*<meta\b[^>]*\bproperty=["']og:image(?::[a-z]+)?["'][^>]*>[ \t]*\r?\n?/gi,
  /[ \t]*<meta\b[^>]*\bname=["']twitter:image(?::[a-z]+)?["'][^>]*>[ \t]*\r?\n?/gi,
  /[ \t]*<link\b[^>]*\brel=["']canonical["'][^>]*>[ \t]*\r?\n?/gi,
];

const TEXT_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.css',
  '.js',
  '.mjs',
  '.json',
  '.webmanifest',
  '.md',
  '.txt',
  '.svg',
  '.xml',
]);

const FORBIDDEN_DIR_NAMES = new Set(['.git', 'orders', 'shots', 'qa', 'dist', 'studio']);
const QR_LIKE_NAME = /^(?:pay-(?:wechat|alipay)|wechat-qr|wechat|alipay|qr(?:code)?)\.(?:png|jpe?g|webp|gif)$/i;

function assertChild(parent, target, label) {
  const relative = path.relative(parent, target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`拒绝操作未授权目录（${label}）：${target}`);
  }
}

async function exists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function ensureDir(target) {
  await fs.mkdir(target, { recursive: true });
}

async function copyFile(src, dest) {
  await ensureDir(path.dirname(dest));
  await fs.copyFile(src, dest);
}

async function listFiles(dir, prefix = '') {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full, relative)));
    } else if (entry.isFile()) {
      const stat = await fs.stat(full);
      files.push({ relative, size: stat.size });
    }
  }
  return files;
}

function isTextFile(filePath) {
  const base = path.basename(filePath);
  if (base === '.nojekyll' || base === 'LICENSE' || base === 'LICENSE.txt') return true;
  return TEXT_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function neutralizeCopy(text) {
  let result = text;
  for (const [from, to] of NEUTRAL_COPY_RULES) {
    result = result.replaceAll(from, to);
  }
  for (const [from, to] of PRODUCT_COPY_RULES) {
    result = result.replaceAll(from, to);
  }
  return result;
}

function stripPersonalHeadTags(html) {
  let result = html;
  for (const pattern of PERSONAL_HEAD_TAGS) {
    result = result.replace(pattern, '');
  }
  return result;
}

function findBannedInText(text) {
  const sanitized = text.replace(DATA_URL_PATTERN, 'data:[embedded]');
  return sanitized.match(BANNED_PATTERN)?.[0] || '';
}

function injectGiftConfig(html, config) {
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  const tag = /<script\b[^>]*\bid=["']gift-config["'][^>]*>[\s\S]*?<\/script>/i;
  if (!tag.test(html)) throw new Error('单文件缺少 gift-config 配置入口');
  return html.replace(tag, () => `<script id="gift-config" type="application/json">${json}</script>`);
}

async function neutralizeTree(dir) {
  const files = await listFiles(dir);
  for (const file of files) {
    if (!isTextFile(file.relative)) continue;
    const full = path.join(dir, file.relative);
    const original = await fs.readFile(full, 'utf8');
    let next = original;
    if (file.relative === 'index.html') next = stripPersonalHeadTags(next);
    next = neutralizeCopy(next);
    if (next !== original) await fs.writeFile(full, next, 'utf8');
  }
}

async function sanitizeMarketingCopy(dir) {
  if (!(await exists(dir))) return;
  const files = await listFiles(dir);
  for (const file of files) {
    if (!isTextFile(file.relative)) continue;
    const full = path.join(dir, file.relative);
    const original = await fs.readFile(full, 'utf8');
    let next = original;
    next = next.replace(
      /^[ \t]*-[ \t]*\*\*参考素材\*\*：[^\r\n]*shots\/[^\r\n]*(?:\r?\n|$)/gm,
      '- **参考素材**：使用自己录制的无个人信息中性素材（成品、生成器或导出结果）。\n'
    );
    next = next.replace(
      /可参考\s*`shots\/[^`]+`[^。\r\n]*。/g,
      '请以实际最新界面为准，并自行录制无个人信息的中性素材。'
    );
    next = next.replace(/`shots\/[^`]+`/g, '中性示例截图');
    next = next.replace(/shots\/[A-Za-z0-9._/-]+/g, '中性示例截图');
    next = next.replaceAll('不是自动生成链接', '不是自动发布公开网址');
    next = next.replaceAll('不会自动生成链接', '不会自动发布成公开网址');
    next = next.replaceAll('生成链接', '发布公开网址');
    if (next !== original) await fs.writeFile(full, next, 'utf8');
  }
}

async function copyDir(src, dest, { exclude = () => false, rename = (name) => name } = {}) {
  await ensureDir(dest);
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const srcPath = path.join(src, entry.name);
    const relative = path.relative(src, srcPath).replace(/\\/g, '/');
    if (exclude(relative, entry)) continue;
    const destPath = path.join(dest, rename(entry.name, relative));
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath, { exclude, rename });
    } else if (entry.isFile()) {
      await copyFile(srcPath, destPath);
    }
  }
}

async function copyBuyerDocs(tier, destRoot) {
  const docsDir = path.join(PRODUCT_DIR, 'docs', tier);
  if (!(await exists(docsDir))) throw new Error(`缺少买家文档目录：${docsDir}`);
  const files = await listFiles(docsDir);
  for (const file of files) {
    let target;
    if (file.relative === 'README-买家版.md') {
      target = path.join(destRoot, 'README-买家版.md');
    } else if (file.relative === 'marketing-使用说明.md') {
      target = path.join(destRoot, 'marketing', '使用说明.md');
    } else {
      target = path.join(destRoot, 'docs', file.relative);
    }
    await ensureDir(path.dirname(target));
    await fs.copyFile(path.join(docsDir, file.relative), target);
  }
}

async function writeText(filePath, content) {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, content, 'utf8');
}

async function writeJson(filePath, value) {
  await writeText(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

async function runNodeScript(cwd, scriptRelativePath, label) {
  const result = spawnSync(process.execPath, [scriptRelativePath], {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.error) throw new Error(`${label} 启动失败：${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${label} 失败（退出码 ${result.status}）：\n${result.stdout || ''}\n${result.stderr || ''}`);
  }
  return result;
}

function psQuote(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

async function compressZip(stagingDir, zipPath) {
  await ensureDir(path.dirname(zipPath));
  await fs.rm(zipPath, { force: true });

  const command = [
    "$ErrorActionPreference = 'Stop'",
    `$items = Get-ChildItem -LiteralPath ${psQuote(stagingDir)} -Force | Select-Object -ExpandProperty FullName`,
    "if (-not $items) { throw 'staging directory is empty' }",
    `Compress-Archive -LiteralPath $items -DestinationPath ${psQuote(zipPath)} -Force`,
  ].join('; ');
  const encoded = Buffer.from(command, 'utf16le').toString('base64');

  const candidates = [
    ['pwsh', ['-NoProfile', '-EncodedCommand', encoded]],
    ['powershell.exe', ['-NoProfile', '-EncodedCommand', encoded]],
  ];

  let lastError = '';
  for (const [commandName, args] of candidates) {
    const result = spawnSync(commandName, args, {
      encoding: 'utf8',
      windowsHide: true,
    });
    if (!result.error && result.status === 0 && (await exists(zipPath))) return;
    lastError = result.error?.message || result.stderr || result.stdout || `exit ${result.status}`;
  }

  const entries = (await fs.readdir(stagingDir)).sort((a, b) => a.localeCompare(b));
  if (!entries.length) throw new Error('无法打包空目录');
  const tarResult = spawnSync('tar', ['-a', '-cf', zipPath, '-C', stagingDir, ...entries], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (tarResult.error || tarResult.status !== 0) {
    throw new Error(`压缩失败：${lastError}\n${tarResult.error?.message || tarResult.stderr || ''}`);
  }
}

async function prepareCommercial(commercialDir) {
  await ensureDir(commercialDir);

  for (const fileName of ['index.html', 'manifest.webmanifest', 'sw.js', '.nojekyll']) {
    await copyFile(path.join(ROOT, fileName), path.join(commercialDir, fileName));
  }

  for (const dirName of ['js', 'css', 'vendor', 'icons']) {
    await copyDir(path.join(ROOT, dirName), path.join(commercialDir, dirName));
  }

  const builderSrc = path.join(ROOT, 'builder');
  await copyDir(builderSrc, path.join(commercialDir, 'builder'), {
    exclude(relative) {
      if (relative === 'template.html') return true;
      if (relative.startsWith('assets/') && QR_LIKE_NAME.test(path.basename(relative))) return true;
      return false;
    },
  });
  await copyFile(
    path.join(PRODUCT_DIR, 'source', 'builder-assets-README.md'),
    path.join(commercialDir, 'builder', 'assets', 'README.md')
  );
  const builderIndexPath = path.join(commercialDir, 'builder', 'index.html');
  let builderIndexHtml = await fs.readFile(builderIndexPath, 'utf8');
  builderIndexHtml = builderIndexHtml
    .replace(
      /<p class="privacy-note">[\s\S]*?<\/p>/,
      '<p class="privacy-note">\n      所有内容只在这台设备上生成。生成后可直接下载单文件 HTML，可自行部署或发给对方。\n    </p>'
    )
    .replace(
      /<p class="result-sub">[\s\S]*?<\/p>/,
      '<p class="result-sub">文件已开始下载，可自行部署或发给对方。</p>'
    );
  if (!builderIndexHtml.includes('<p class="result-sub">文件已开始下载，可自行部署或发给对方。</p>')) {
    throw new Error('生成器结果副文案替换失败');
  }
  await fs.writeFile(builderIndexPath, builderIndexHtml, 'utf8');
  await writeJson(path.join(commercialDir, 'builder', 'pay.config.json'), PAY_CONFIG);

  const landingSourceDir = path.join(PRODUCT_DIR, 'source');
  const landingHtmlPath = path.join(landingSourceDir, 'landing-template.html');
  const landingCssPath = path.join(landingSourceDir, 'landing.css');
  if (!(await exists(landingHtmlPath))) {
    throw new Error('缺少中性落地页模板 product/source/landing-template.html');
  }
  if (!(await exists(landingCssPath))) {
    throw new Error('缺少中性落地页样式 product/source/landing.css');
  }
  await copyDir(path.join(ROOT, 'landing', 'assets'), path.join(commercialDir, 'landing', 'assets'), {
    exclude(relative) {
      return QR_LIKE_NAME.test(path.basename(relative));
    },
  });
  await copyFile(landingHtmlPath, path.join(commercialDir, 'landing', 'index.html'));
  await copyFile(landingCssPath, path.join(commercialDir, 'landing', 'landing.css'));

  for (const scriptName of ['build-single.mjs', 'build-builder.mjs', 'build-studio.mjs', 'serve.mjs']) {
    await copyFile(path.join(ROOT, 'scripts', scriptName), path.join(commercialDir, 'scripts', scriptName));
  }

  await writeJson(path.join(commercialDir, 'package.json'), PACKAGE_JSON);
  await writeJson(path.join(commercialDir, 'studio.config.json'), {
    wechatId: '',
    qrImage: 'assets/wechat-qr.png',
  });

  const neutralOg = path.join(PRODUCT_DIR, 'assets', 'og.png');
  if (!(await exists(neutralOg))) throw new Error('缺少中性分享图 product/assets/og.png');
  await copyFile(neutralOg, path.join(commercialDir, 'assets', 'og.png'));

  await neutralizeTree(commercialDir);
  await copyBuyerDocs('commercial', commercialDir);
}

async function prepareStarter(starterDir, neutralSingleHtml) {
  await ensureDir(starterDir);
  const html = injectGiftConfig(neutralSingleHtml, NEUTRAL_CONFIG);
  await writeText(path.join(starterDir, 'index.html'), html);
  await copyBuyerDocs('starter', starterDir);
}

async function preparePro(proDir, commercialDir) {
  await copyDir(commercialDir, proDir);
  await copyDir(path.join(ROOT, 'marketing', 'product'), path.join(proDir, 'marketing', 'product'));
  await copyBuyerDocs('pro', proDir);
  await sanitizeMarketingCopy(path.join(proDir, 'marketing'));
  await neutralizeTree(proDir);
}

function scanBuffer(file, buffer, results) {
  const isText = isTextFile(file);
  const text = buffer.toString('utf8');
  const hit = findBannedInText(text);
  if (hit) {
    results.banned.push({ file, term: hit });
    return;
  }

  if (!isText) {
    for (const term of ['小邓', '1sdwa', '小青']) {
      if (
        buffer.includes(Buffer.from(term, 'utf8')) ||
        buffer.includes(Buffer.from(term, 'utf16le'))
      ) {
        results.banned.push({ file, term });
        return;
      }
    }
  }
}

async function scanStaging(tier, stagingDir) {
  const files = await listFiles(stagingDir);
  const results = {
    tier,
    files: files.length,
    banned: [],
    forbiddenDirs: [],
    qrFiles: [],
  };
  const dirs = new Set();
  for (const file of files) {
    const segments = file.relative.split('/');
    for (let i = 0; i < segments.length - 1; i += 1) dirs.add(segments[i]);
    if (QR_LIKE_NAME.test(path.basename(file.relative))) results.qrFiles.push(file.relative);
    const buffer = await fs.readFile(path.join(stagingDir, file.relative));
    scanBuffer(file.relative, buffer, results);
  }

  for (const dir of dirs) {
    if (FORBIDDEN_DIR_NAMES.has(dir)) results.forbiddenDirs.push(dir);
  }

  if (results.banned.length || results.forbiddenDirs.length || results.qrFiles.length) {
    const parts = [];
    if (results.banned.length) parts.push(`禁用字符串：${JSON.stringify(results.banned.slice(0, 8))}`);
    if (results.forbiddenDirs.length) parts.push(`禁用目录：${[...new Set(results.forbiddenDirs)].join(', ')}`);
    if (results.qrFiles.length) parts.push(`疑似收款码图片：${results.qrFiles.join(', ')}`);
    throw new Error(`${tier} 扫描未通过：${parts.join('；')}`);
  }

  return { ...results, status: 'pass' };
}

async function packageTier(tier, stagingDir, zipName) {
  const files = await listFiles(stagingDir);
  const zipPath = path.join(DIST_ROOT, zipName);
  await compressZip(stagingDir, zipPath);
  const zipStat = await fs.stat(zipPath);
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const sha256 = crypto.createHash('sha256').update(await fs.readFile(zipPath)).digest('hex');
  return {
    tier,
    zipName,
    zipPath,
    zipBytes: zipStat.size,
    contentBytes: totalBytes,
    fileCount: files.length,
    sha256,
    files,
  };
}

async function main() {
  for (const [target, label] of [
    [STAGING_ROOT, 'product/staging'],
    [DIST_ROOT, 'dist/product'],
  ]) {
    assertChild(ROOT, target, label);
    if (label === 'product/staging') {
      const relative = path.relative(PRODUCT_DIR, target);
      if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new Error(`拒绝清理非产品目录：${target}`);
      }
    }
  }

  await fs.rm(STAGING_ROOT, { recursive: true, force: true });
  await fs.rm(DIST_ROOT, { recursive: true, force: true });
  await ensureDir(STAGING_ROOT);
  await ensureDir(DIST_ROOT);

  const commercialDir = path.join(STAGING_ROOT, 'commercial');
  const starterDir = path.join(STAGING_ROOT, 'starter');
  const proDir = path.join(STAGING_ROOT, 'pro');

  console.log('1/5 组装商用版中性源码…');
  await prepareCommercial(commercialDir);

  console.log('2/5 构建中性单文件与生成器模板…');
  await runNodeScript(commercialDir, path.join('scripts', 'build-single.mjs'), 'build-single');
  const neutralSinglePath = path.join(commercialDir, 'dist', 'single.html');
  if (!(await exists(neutralSinglePath))) throw new Error('build-single 未生成 dist/single.html');
  const neutralSingleHtml = await fs.readFile(neutralSinglePath, 'utf8');
  if (findBannedInText(neutralSingleHtml)) {
    throw new Error('中性单文件仍包含禁用字符串');
  }

  console.log('3/5 组装模板包与生成器模板…');
  await prepareStarter(starterDir, neutralSingleHtml);
  await runNodeScript(commercialDir, path.join('scripts', 'build-builder.mjs'), 'build-builder');

  const commercialTemplate = await fs.readFile(path.join(commercialDir, 'builder', 'template.html'), 'utf8');
  if (commercialTemplate !== neutralSingleHtml) {
    throw new Error('builder/template.html 与 dist/single.html 不一致');
  }
  await fs.rm(path.join(commercialDir, 'dist'), { recursive: true, force: true });

  console.log('4/5 组装创业版…');
  await preparePro(proDir, commercialDir);

  console.log('5/5 全文扫描并打包…');
  const scans = [];
  for (const [tier, dir] of [
    ['starter', starterDir],
    ['commercial', commercialDir],
    ['pro', proDir],
  ]) {
    const scan = await scanStaging(tier, dir);
    scans.push(scan);
    console.log(`  ${tier} 扫描通过：${scan.files} 个文件`);
  }

  const products = [];
  for (const [tier, dir, zipName] of [
    ['starter', starterDir, 'xd-tree-starter.zip'],
    ['commercial', commercialDir, 'xd-tree-commercial.zip'],
    ['pro', proDir, 'xd-tree-pro.zip'],
  ]) {
    const result = await packageTier(tier, dir, zipName);
    products.push(result);
  }

  const manifest = {
    builtAt: new Date().toISOString(),
    neutralConfig: NEUTRAL_CONFIG,
    products: products.map(({ zipPath, ...rest }) => rest),
    scans,
  };
  await writeJson(path.join(DIST_ROOT, 'build-manifest.json'), manifest);

  for (const product of products) {
    const mb = (product.zipBytes / 1024 / 1024).toFixed(2);
    const kb = (product.zipBytes / 1024).toFixed(1);
    console.log(`\n${product.zipName}  ${kb} KB (${mb} MB)，${product.fileCount} 个文件`);
    for (const file of product.files) {
      console.log(`  ${file.relative}  ${(file.size / 1024).toFixed(1)} KB`);
    }
  }

  console.log('\n三档产品构建完成：dist/product/');
}

await main();
