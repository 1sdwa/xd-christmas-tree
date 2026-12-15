import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST_ROOT = path.join(ROOT, 'dist', 'product');
const SALES_ROOT = path.join(ROOT, 'sales');
const MARKETING_ROOT = path.join(ROOT, 'marketing', 'product');
const SHOTS_DIR = path.join(ROOT, 'shots');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ZIP_NAMES = {
  starter: 'xd-tree-starter.zip',
  commercial: 'xd-tree-commercial.zip',
  pro: 'xd-tree-pro.zip',
};
const TIER_PRICES = { starter: '39.9', commercial: '129', pro: '299' };
const FORBIDDEN_SEGMENTS = new Set(['.git', 'node_modules', 'orders', 'shots', 'qa', 'dist', 'studio']);
const QR_LIKE_NAME = /^(?:pay-(?:wechat|alipay)|wechat-qr|wechat|alipay|qr(?:code)?)\.(?:png|jpe?g|webp|gif)$/i;
const DATA_URL_PATTERN = /data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*,(?:[a-z0-9+/=%._~-]+)/gi;
const PRIVACY_PATTERN = /小邓|小邓姐姐|1sdwa|1sdwa\.github\.io|小青|wxid_|ghp_|github_pat_|sk-/gi;
const BANNED_COPY_TERMS = ['加微信', '私信我', '月入过万', '包赚', '自动出链接', '自动托管', '独家源码', '防破解'];
const DISCLAIMER_MARKERS = /不|无|没|非|避免|禁止|切勿|不要|拒绝|不得|不会|并非/;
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
  '',
]);
const PRO_MARKETING_FILES = [
  '30秒演示视频脚本.md',
  '7天发布计划.md',
  '7条短视频脚本.md',
  '封面文案.md',
  '评论区置顶与自动回复.md',
  '文案与标签.md',
];
const VIEWPORTS = {
  mobile: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
};

const checks = [];
const screenshots = [];
const scans = [];
const tempRoots = [];
const servers = [];
const runtimeErrors = [];
const evidence = {};

function check(category, id, pass, detail = '') {
  const item = { category, id, pass: Boolean(pass), detail: String(detail || '') };
  checks.push(item);
  const suffix = item.detail ? ` :: ${item.detail}` : '';
  console.log(`${item.pass ? 'PASS' : 'FAIL'} [${category}] ${id}${suffix}`);
  return item.pass;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function exists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function copyDirectory(source, destination) {
  await fs.mkdir(destination, { recursive: true });
  await fs.cp(source, destination, { recursive: true, force: true });
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function sha256File(filePath) {
  return sha256(await fs.readFile(filePath));
}

function isTextFile(filePath) {
  const base = path.basename(filePath);
  if (base === '.nojekyll' || base === 'LICENSE' || base === 'LICENSE.txt') return true;
  return TEXT_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

async function listFiles(dir, prefix = '') {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(full, relative)));
    else if (entry.isFile()) {
      const stat = await fs.stat(full);
      files.push({ relative, full, size: stat.size });
    }
  }
  return files;
}

function psQuote(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function extractZip(zipPath, destination) {
  const tarResult = spawnSync('tar', ['-xf', zipPath, '-C', destination], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 60000,
  });
  if (!tarResult.error && tarResult.status === 0) return;
  const command = [
    "$ErrorActionPreference = 'Stop'",
    `Expand-Archive -LiteralPath ${psQuote(zipPath)} -DestinationPath ${psQuote(destination)} -Force`,
  ].join('; ');
  const encoded = Buffer.from(command, 'utf16le').toString('base64');
  const psResult = spawnSync('powershell.exe', ['-NoProfile', '-EncodedCommand', encoded], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 60000,
  });
  if (psResult.error || psResult.status !== 0) {
    throw new Error(
      `解压失败：${zipPath}\n${tarResult.stderr || tarResult.stdout || ''}\n${psResult.stderr || psResult.stdout || ''}`
    );
  }
}

function extractConfig(html) {
  const match = html.match(/<script[^>]*\bid=["']gift-config["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function injectConfig(html, config) {
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  return html.replace(
    /<script[^>]*\bid=["']gift-config["'][^>]*>[\s\S]*?<\/script>/i,
    () => `<script id="gift-config" type="application/json">${json}</script>`
  );
}

function createStaticServer(rootDir, prefix) {
  const root = path.resolve(rootDir);
  const normalizedPrefix = prefix.endsWith('/') ? prefix : `${prefix}/`;
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
  };
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (request, response) => {
      try {
        const url = new URL(request.url || '/', 'http://127.0.0.1');
        if (url.pathname === '/favicon.ico') {
          response.writeHead(204);
          response.end();
          return;
        }
        const pathname = decodeURIComponent(url.pathname);
        if (!pathname.startsWith(normalizedPrefix)) {
          response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          response.end('Not found');
          return;
        }
        let relative = pathname.slice(normalizedPrefix.length);
        if (pathname.endsWith('/')) relative += 'index.html';
        const target = path.resolve(root, relative);
        if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
          response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          response.end('Forbidden');
          return;
        }
        let filePath = target;
        const stat = await fs.stat(filePath).catch(() => null);
        if (!stat) {
          response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          response.end('Not found');
          return;
        }
        if (stat.isDirectory()) filePath = path.join(filePath, 'index.html');
        const data = await fs.readFile(filePath);
        response.writeHead(200, {
          'Content-Type': mime[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        response.end(data);
      } catch (error) {
        response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end(error.message);
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({ server, port, origin: `http://127.0.0.1:${port}`, prefix: normalizedPrefix });
    });
  });
}

function trackPage(page, baseUrl) {
  const tracker = { errors: [], failed: [], external: [], posts: [], requests: [] };
  const baseIsHttp = /^https?:/i.test(baseUrl);
  let baseOrigin = '';
  if (baseIsHttp) {
    try {
      baseOrigin = new URL(baseUrl).origin;
    } catch {
      baseOrigin = '';
    }
  }
  page.on('console', (message) => {
    if (message.type() === 'error') tracker.errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => tracker.errors.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 400) tracker.failed.push(`${response.status()} ${response.url()}`);
  });
  page.on('request', (request) => {
    const url = request.url();
    tracker.requests.push({ method: request.method(), url });
    if (request.method() !== 'GET' && !/^(?:blob:|data:)/i.test(url)) {
      tracker.posts.push(`${request.method()} ${url}`);
    }
    if (/^(?:file:|data:|blob:|about:)/i.test(url)) return;
    if (baseIsHttp) {
      try {
        if (new URL(url).origin !== baseOrigin) tracker.external.push(url);
      } catch {
        tracker.external.push(url);
      }
    } else {
      tracker.external.push(url);
    }
  });
  return tracker;
}

function resetTracker(tracker) {
  tracker.errors.length = 0;
  tracker.failed.length = 0;
  tracker.external.length = 0;
  tracker.posts.length = 0;
  tracker.requests.length = 0;
}

async function waitForCanvas(page, timeout = 90000) {
  await page.waitForFunction(
    () => {
      const canvas = document.querySelector('#scene') || document.querySelector('canvas');
      return Boolean(
        document.body?.classList.contains('ready') &&
          canvas &&
          canvas.width > 100 &&
          canvas.height > 100
      );
    },
    { timeout, polling: 250 }
  );
}

async function ensureImagesLoaded(page) {
  const count = await page.$$eval('img', (images) => images.length);
  for (let index = 0; index < count; index += 1) {
    await page.evaluate((i) => {
      const target = document.images[i];
      if (target) target.scrollIntoView({ block: 'center' });
    }, index);
    await sleep(120);
  }
  await page.waitForFunction(
    () =>
      Array.from(document.images)
        .filter((image) => (image.getAttribute('src') || '').trim())
        .every((image) => image.complete),
    { timeout: 20000, polling: 150 }
  ).catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0));
  return page.$$eval('img', (images) =>
    images
      .filter((image) => (image.getAttribute('src') || '').trim())
      .map((image) => ({
        src: image.getAttribute('src') || '',
        complete: image.complete,
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
      }))
  );
}

async function checkPageBasics(page, tracker, category, label, options = {}) {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const scrollWidth = Math.max(doc.scrollWidth, body?.scrollWidth || 0);
    const innerWidth = window.innerWidth;
    return {
      scrollWidth,
      innerWidth,
      overflow: scrollWidth > innerWidth + 2,
      title: document.title,
      h1: document.querySelector('h1')?.textContent?.trim() || '',
    };
  });
  const images = await ensureImagesLoaded(page);
  const brokenImages = images.filter((image) => !image.complete || image.naturalWidth <= 0);
  check(category, `${label} 无横向溢出`, !metrics.overflow, `${metrics.scrollWidth}/${metrics.innerWidth}`);
  check(
    category,
    `${label} 图片全部加载`,
    brokenImages.length === 0,
    `图片 ${images.length} 张，失败 ${brokenImages.length} 张`
  );
  check(category, `${label} 无控制台错误`, tracker.errors.length === 0, tracker.errors.slice(0, 3).join('；'));
  check(category, `${label} 无 404/失败资源`, tracker.failed.length === 0, tracker.failed.slice(0, 3).join('；'));
  check(category, `${label} 无外部资源请求`, tracker.external.length === 0, tracker.external.slice(0, 3).join('；'));
  runtimeErrors.push(...tracker.errors, ...tracker.failed, ...tracker.external);
  if (options.checkImages !== false) {
    check(
      category,
      `${label} 图片尺寸有效`,
      images.every((image) => image.naturalHeight > 0),
      `样例 ${images.slice(0, 2).map((image) => `${image.naturalWidth}x${image.naturalHeight}`).join(', ')}`
    );
  }
  return metrics;
}

async function screenshot(page, name) {
  const target = path.join(SHOTS_DIR, name);
  await page.screenshot({ path: target });
  screenshots.push(path.relative(ROOT, target).replace(/\\/g, '/'));
}

async function setInput(page, selector, value) {
  await page.$eval(
    selector,
    (element, next) => {
      element.value = next;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    },
    value
  );
}

async function createCanvasPhotoDataUrl(page) {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 320, 240);
    gradient.addColorStop(0, '#f3c96b');
    gradient.addColorStop(1, '#1f4f8a');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 320, 240);
    context.fillStyle = 'rgba(255,255,255,0.94)';
    context.font = 'bold 48px sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('QA', 160, 120);
    return canvas.toDataURL('image/png');
  });
}

async function createCanvasPhotoFile(page, filePath) {
  const dataUrl = await createCanvasPhotoDataUrl(page);
  await fs.writeFile(filePath, Buffer.from(dataUrl.split(',')[1], 'base64'));
  return filePath;
}

async function waitForNewFile(dir, beforeNames, predicate, timeout = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const names = await fs.readdir(dir).catch(() => []);
    for (const name of names) {
      if (beforeNames.has(name) || !predicate(name)) continue;
      const full = path.join(dir, name);
      const stat = await fs.stat(full).catch(() => null);
      if (stat && stat.size > 0) {
        await sleep(250);
        const next = await fs.stat(full).catch(() => null);
        if (next && next.size === stat.size) return full;
      }
    }
    await sleep(300);
  }
  throw new Error(`等待下载文件超时：${dir}`);
}

function scanBufferForPrivacy(file, buffer) {
  const hits = [];
  const text = buffer.toString('utf8');
  PRIVACY_PATTERN.lastIndex = 0;
  let match;
  while ((match = PRIVACY_PATTERN.exec(text))) {
    const start = Math.max(0, match.index - 40);
    const end = Math.min(text.length, match.index + match[0].length + 40);
    hits.push({ file, term: match[0], snippet: text.slice(start, end).replace(/\s+/g, ' ') });
  }
  if (isTextFile(file)) return hits;
  const terms = ['小邓', '小邓姐姐', '1sdwa', '小青', 'wxid_', 'ghp_', 'github_pat_', 'sk-'];
  for (const term of terms) {
    if (
      buffer.includes(Buffer.from(term, 'utf8')) ||
      buffer.includes(Buffer.from(term, 'utf16le'))
    ) {
      if (!hits.some((hit) => hit.term.toLowerCase() === term.toLowerCase())) {
        hits.push({ file, term, snippet: 'binary match' });
      }
    }
  }
  return hits;
}

async function scanExtractedPackage(tier, dir) {
  const files = await listFiles(dir);
  const privacyHits = [];
  const forbiddenPaths = [];
  const qrFiles = [];
  for (const file of files) {
    const segments = file.relative.split('/');
    for (const segment of segments) {
      if (FORBIDDEN_SEGMENTS.has(segment.toLowerCase())) forbiddenPaths.push(file.relative);
    }
    if (QR_LIKE_NAME.test(path.basename(file.relative))) qrFiles.push(file.relative);
    const buffer = await fs.readFile(file.full);
    const hits = scanBufferForPrivacy(file.relative, buffer);
    for (const hit of hits) {
      const sanitized = hit.snippet.replace(DATA_URL_PATTERN, '[embedded]');
      privacyHits.push({ ...hit, snippet: sanitized });
    }
    if (PRIVACY_PATTERN.test(file.relative)) {
      PRIVACY_PATTERN.lastIndex = 0;
      privacyHits.push({ file: file.relative, term: 'filename', snippet: file.relative });
    }
    PRIVACY_PATTERN.lastIndex = 0;
  }
  const summary = {
    tier,
    files: files.length,
    privacyHits,
    forbiddenPaths: [...new Set(forbiddenPaths)],
    qrFiles: [...new Set(qrFiles)],
  };
  scans.push(summary);
  evidence[`files-${tier}`] = files.map((file) => file.relative);
  check(
    '1-结构',
    `${tier} 无 .git/node_modules/orders/shots/qa/dist/studio`,
    summary.forbiddenPaths.length === 0,
    summary.forbiddenPaths.slice(0, 5).join(', ')
  );
  check('1-结构', `${tier} 无真实/疑似收款码图片`, summary.qrFiles.length === 0, summary.qrFiles.join(', '));
  check(
    '2-隐私',
    `${tier} 全文无个人/凭据字符串`,
    summary.privacyHits.length === 0,
    summary.privacyHits
      .slice(0, 5)
      .map((hit) => `${hit.file}:${hit.term}`)
      .join('；') || `扫描 ${files.length} 个文件，0 命中`
  );
  return { files, paths: new Set(files.map((file) => file.relative)), summary };
}

async function verifyStructure(tier, dir, filesInfo) {
  const rootEntries = await fs.readdir(dir, { withFileTypes: true });
  const rootIndex = rootEntries.some((entry) => entry.isFile() && entry.name === 'index.html');
  check('1-结构', `${tier} ZIP 根目录直接包含 index.html（无额外套层）`, rootIndex);
  const paths = filesInfo.paths;
  if (tier === 'starter') {
    const required = [
      'index.html',
      'README-买家版.md',
      'docs/部署教程.md',
      'docs/自定义指南.md',
      'docs/常见问题.md',
      'docs/授权说明.md',
    ];
    check(
      '1-结构',
      'starter 包含全部承诺文档',
      required.every((item) => paths.has(item)),
      required.filter((item) => !paths.has(item)).join(', ')
    );
    const forbiddenRoots = ['builder', 'landing', 'js', 'css', 'vendor', 'scripts', 'package.json'];
    const presentForbidden = [...paths].filter((relative) =>
      forbiddenRoots.some((name) => relative === name || relative.startsWith(`${name}/`))
    );
    check(
      '1-结构',
      'starter 不含生成器/落地页/完整工程',
      presentForbidden.length === 0,
      presentForbidden.slice(0, 6).join(', ')
    );
    return;
  }
  const required = [
    'index.html',
    'README-买家版.md',
    'js/main.js',
    'css/style.css',
    'vendor/three/three.module.js',
    'builder/index.html',
    'builder/builder.js',
    'builder/builder.css',
    'builder/template.html',
    'builder/pay.config.json',
    'landing/index.html',
    'landing/landing.css',
    'scripts/build-single.mjs',
    'scripts/build-builder.mjs',
    'scripts/build-studio.mjs',
    'scripts/serve.mjs',
    'package.json',
    'sw.js',
    'manifest.webmanifest',
    '.nojekyll',
    'assets/og.png',
    'docs/部署教程.md',
    'docs/自定义指南.md',
    'docs/常见问题.md',
    'docs/授权说明.md',
  ];
  check(
    '1-结构',
    `${tier} 包含完整工程/生成器/落地页/脚本/文档`,
    required.every((item) => paths.has(item)),
    required.filter((item) => !paths.has(item)).join(', ')
  );
  const payConfig = JSON.parse(await fs.readFile(path.join(dir, 'builder', 'pay.config.json'), 'utf8'));
  evidence[`payConfig-${tier}`] = payConfig;
  check('1-结构', `${tier} pay.config 默认 demo=true`, payConfig.demo === true);
  check('1-结构', `${tier} pay.config 默认价格 5.20`, Number(payConfig.price) === 5.2);
  const qrPresent = [];
  for (const key of ['wechatQr', 'alipayQr']) {
    const relative = typeof payConfig[key] === 'string' ? payConfig[key].replace(/^\.\//, '') : '';
    if (relative && (await exists(path.join(dir, 'builder', relative)))) qrPresent.push(key);
  }
  check('1-结构', `${tier} builder 缺少收款码文件（演示占位）`, qrPresent.length === 0, qrPresent.join(', '));
  if (tier === 'commercial') {
    check(
      '1-结构',
      'commercial 不包含 marketing 内容包',
      ![...paths].some((relative) => relative === 'marketing' || relative.startsWith('marketing/'))
    );
  }
  if (tier === 'pro') {
    const marketingFiles = [...paths]
      .filter((relative) => relative.startsWith('marketing/product/'))
      .map((relative) => relative.replace('marketing/product/', ''));
    check('1-结构', 'pro 含 marketing/product 六件套', PRO_MARKETING_FILES.every((name) => marketingFiles.includes(name)), marketingFiles.join(', '));
    check('1-结构', 'pro 含 marketing/使用说明.md', paths.has('marketing/使用说明.md'));
    check('1-结构', 'pro 含 docs/运营与上架指南.md', paths.has('docs/运营与上架指南.md'));
    check('1-结构', 'pro 含 docs/一年更新说明.md', paths.has('docs/一年更新说明.md'));
  }
}

async function testStarterRuntime(dir, browser, tempRoot) {
  const mobileContext = await browser.createBrowserContext();
  const introPage = await mobileContext.newPage();
  const introTracker = trackPage(introPage, 'file:');
  await introPage.setViewport(VIEWPORTS.mobile);
  const starterUrl = `${pathToFileURL(path.join(dir, 'index.html')).href}?quality=low&debug=1`;
  try {
    await introPage.goto(starterUrl, { waitUntil: 'load', timeout: 60000 });
    const firstOpen = await introPage.evaluate(() => ({
      introExists: Boolean(document.querySelector('#intro')),
      ready: document.body.classList.contains('ready'),
      title: document.title,
      h1: document.querySelector('h1')?.textContent?.trim() || '',
    }));
    check('3-运行-starter', 'file:// 首次打开出现拆礼物开场', firstOpen.introExists && !firstOpen.ready);
    check('3-运行-starter', 'starter 页面标题中立', firstOpen.title === '献给最特别的你', firstOpen.title);
    check('3-运行-starter', 'starter H1 中立', firstOpen.h1 === '献给最特别的你', firstOpen.h1);
    await screenshot(introPage, 'product-qa-starter-intro.png');
    await introPage.evaluate(() => {
      const intro = document.querySelector('#intro');
      intro?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
    });
    await waitForCanvas(introPage, 60000);
    await sleep(1700);
    const afterOpen = await introPage.evaluate(() => ({
      introGone: !document.querySelector('#intro'),
      ready: document.body.classList.contains('ready'),
      introStored: Object.keys(localStorage).some(
        (key) => key.startsWith('xd-tree-first-open-v1') && localStorage.getItem(key) === '1'
      ),
    }));
    check('3-运行-starter', '点击礼物后开场关闭并进入正片', afterOpen.introGone && afterOpen.ready);
    check('3-运行-starter', '开场状态写入 localStorage', afterOpen.introStored);
    await introPage.reload({ waitUntil: 'load', timeout: 60000 });
    await waitForCanvas(introPage, 60000);
    const reloaded = await introPage.evaluate(() => ({
      introGone: !document.querySelector('#intro'),
      ready: document.body.classList.contains('ready'),
    }));
    check('3-运行-starter', 'file:// 再次打开不再显示开场', reloaded.introGone && reloaded.ready);
    check('3-运行-starter', 'file:// 首次/再次打开无控制台错误', introTracker.errors.length === 0, introTracker.errors.slice(0, 3).join('；'));
    check('3-运行-starter', 'file:// 离线打开无外部请求', introTracker.external.length === 0, introTracker.external.slice(0, 3).join('；'));
    runtimeErrors.push(...introTracker.errors);
  } finally {
    await mobileContext.close().catch(() => {});
  }

  const mainContext = await browser.createBrowserContext();
  const page = await mainContext.newPage();
  const tracker = trackPage(page, 'file:');
  await page.setViewport(VIEWPORTS.mobile);
  try {
    const url = `${pathToFileURL(path.join(dir, 'index.html')).href}?intro=0&quality=low&debug=1`;
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await waitForCanvas(page, 60000);
    const state = await page.evaluate(() => {
      const canvas = document.querySelector('#scene') || document.querySelector('canvas');
      return {
        title: document.title,
        h1: document.querySelector('h1')?.textContent?.trim() || '',
        subtitle: document.querySelector('.hero-sub')?.textContent?.trim() || '',
        recipient: window.__treeDebug?.config?.recipient || '',
        message: window.__treeDebug?.config?.message || '',
        signature: window.__treeDebug?.config?.signature || '',
        fileName: window.__treeDebug?.config?.fileName || '',
        photos: window.__treeDebug?.config?.photos?.length ?? -1,
        photoFrames: window.__treeDebug?.photoFrames?.length ?? -1,
        canvasWidth: canvas?.width || 0,
        canvasHeight: canvas?.height || 0,
        tools: document.querySelectorAll('.toolbar .tool').length,
      };
    });
    evidence['starter-default'] = state;
    check('2-隐私', 'starter 默认配置/标题/署名全部中立', state.title === '献给最特别的你' && state.h1 === '献给最特别的你' && state.recipient === '最特别的你' && state.signature === 'To 最特别的你' && state.message === '圣诞快乐。' && state.fileName === '给最特别的你', JSON.stringify(state));
    check('3-运行-starter', 'starter 默认照片墙为 0 张', state.photos === 0 && state.photoFrames === 0);
    check('3-运行-starter', 'starter 手机画布尺寸有效', state.canvasWidth > 100 && state.canvasHeight > 100, `${state.canvasWidth}x${state.canvasHeight}`);
    check('3-运行-starter', 'starter 三个工具按钮齐全', state.tools === 3, String(state.tools));
    await checkPageBasics(page, tracker, '3-运行-starter', 'starter 手机首页', { checkImages: false });
    await screenshot(page, 'product-qa-starter-mobile.png');

    const fogStates = [];
    const initialFog = await page.evaluate(() => window.__treeDebug.scene.fog.color.getHexString());
    fogStates.push(initialFog);
    for (let index = 0; index < 3; index += 1) {
      await page.click('#btn-theme');
      await sleep(350);
      const fog = await page.evaluate(() => window.__treeDebug.scene.fog.color.getHexString());
      fogStates.push(fog);
      if (index === 0) await screenshot(page, 'product-qa-starter-theme-ice.png');
      if (index === 1) await screenshot(page, 'product-qa-starter-theme-berry.png');
    }
    evidence['starter-fog'] = fogStates;
    check('3-运行-starter', 'starter 三主题按钮切换循环正常', fogStates[0] === '04090f' && fogStates[1] === '02060c' && fogStates[2] === '07040b' && fogStates[3] === '04090f', fogStates.join('→'));

    const downloadDir = await fs.mkdtemp(path.join(tempRoot, 'starter-download-'));
    const client = await page.createCDPSession();
    await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
    await page.click('#btn-card');
    const cardPath = await waitForNewFile(downloadDir, new Set(), (name) => name.endsWith('.png'), 30000);
    const cardBuffer = await fs.readFile(cardPath);
    const cardName = path.basename(cardPath);
    evidence['starter-card'] = { cardName, bytes: cardBuffer.length };
    check('3-运行-starter', 'starter 贺卡导出生成中性文件名 PNG', cardName === '给最特别的你.png', cardName);
    check('3-运行-starter', 'starter 贺卡 PNG 有效且非空', cardBuffer.length > 10000 && cardBuffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), `${cardBuffer.length} bytes`);
    check('3-运行-starter', 'starter 贺卡生成无控制台错误', tracker.errors.length === 0, tracker.errors.slice(0, 3).join('；'));
    runtimeErrors.push(...tracker.errors);
  } finally {
    await mainContext.close().catch(() => {});
  }

  const photoContext = await browser.createBrowserContext();
  const photoPage = await photoContext.newPage();
  const photoTracker = trackPage(photoPage, 'file:');
  await photoPage.setViewport(VIEWPORTS.mobile);
  try {
    const probePage = await photoContext.newPage();
    await probePage.setViewport(VIEWPORTS.mobile);
    await probePage.goto('about:blank');
    const dataUrl = await createCanvasPhotoDataUrl(probePage);
    await probePage.close();
    const original = await fs.readFile(path.join(dir, 'index.html'), 'utf8');
    const sevenPhotos = Array.from({ length: 7 }, (_, index) => ({
      src: dataUrl,
      caption: `照片${index + 1}`,
    }));
    const html = injectConfig(original, {
      recipient: '测试收礼人',
      title: '献给测试收礼人的圣诞树',
      subtitle: '照片墙参数测试',
      message: '圣诞快乐。',
      signature: 'To 测试收礼人',
      fileName: '给测试收礼人的圣诞树',
      theme: 1,
      intro: false,
      photos: sevenPhotos,
    });
    const photoFile = path.join(dir, 'qa-photo-wall.html');
    await fs.writeFile(photoFile, html, 'utf8');
    await photoPage.goto(`${pathToFileURL(photoFile).href}?intro=0&quality=low&debug=1`, {
      waitUntil: 'load',
      timeout: 60000,
    });
    await waitForCanvas(photoPage, 60000);
    await photoPage.waitForFunction(() => window.__treeDebug?.photoFrames?.length === 6, { timeout: 20000 });
    await sleep(900);
    const photoState = await photoPage.evaluate(() => ({
      frames: window.__treeDebug.photoFrames.length,
      meshes: window.__treeDebug.photoMeshes.length,
      captions: window.__treeDebug.config.photos.map((item) => item.caption),
      theme: window.__treeDebug.config.theme,
    }));
    check('3-运行-starter', 'starter 照片墙参数最多挂载 6 张', photoState.frames === 6 && photoState.meshes === 6, JSON.stringify(photoState.captions));
    check('3-运行-starter', 'starter 配置主题/配文注入正确', photoState.theme === 1 && photoState.captions[0] === '照片1');
    const point = await photoPage.evaluate(() => {
      const debug = window.__treeDebug;
      debug.camera.updateMatrixWorld();
      debug.scene.updateMatrixWorld(true);
      const mesh = debug.photoMeshes[0];
      const vector = new debug.THREE.Vector3();
      mesh.getWorldPosition(vector);
      vector.project(debug.camera);
      return {
        x: (vector.x * 0.5 + 0.5) * window.innerWidth,
        y: (-vector.y * 0.5 + 0.5) * window.innerHeight,
      };
    });
    await photoPage.mouse.click(point.x, point.y);
    await sleep(500);
    const opened = await photoPage.evaluate(() => ({
      open: document.querySelector('#photo-view')?.classList.contains('open') || false,
      caption: document.querySelector('#photo-view-caption')?.textContent?.trim() || '',
      hasImage: Boolean(document.querySelector('#photo-view-img')?.getAttribute('src')?.startsWith('data:image/')),
    }));
    check(
      '3-运行-starter',
      'starter 点击照片可打开大图与配文',
      opened.open && /^照片[1-6]$/.test(opened.caption) && opened.hasImage,
      JSON.stringify(opened)
    );
    check('3-运行-starter', 'starter 照片墙模式无控制台错误', photoTracker.errors.length === 0, photoTracker.errors.slice(0, 3).join('；'));
    runtimeErrors.push(...photoTracker.errors);
  } finally {
    await photoContext.close().catch(() => {});
  }

  const desktopContext = await browser.createBrowserContext();
  const desktopPage = await desktopContext.newPage();
  const desktopTracker = trackPage(desktopPage, 'file:');
  await desktopPage.setViewport(VIEWPORTS.desktop);
  try {
    await desktopPage.goto(`${pathToFileURL(path.join(dir, 'index.html')).href}?intro=0&quality=low&debug=1`, {
      waitUntil: 'load',
      timeout: 60000,
    });
    await waitForCanvas(desktopPage, 60000);
    await checkPageBasics(desktopPage, desktopTracker, '3-运行-starter', 'starter 桌面首页', { checkImages: false });
    await screenshot(desktopPage, 'product-qa-starter-desktop.png');
  } finally {
    await desktopContext.close().catch(() => {});
  }
}

async function runBuilderFlow(dir, browser, server, tier) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const baseOrigin = server.origin;
  const tracker = trackPage(page, baseOrigin);
  await page.setViewport(VIEWPORTS.mobile);
  const workDir = await fs.mkdtemp(path.join(tempRoots.at(-1), 'work-'));
  try {
    await page.goto(`${server.origin}/repo/builder/`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#builder-form', { timeout: 15000 });
    await page.waitForFunction(
      () => document.querySelector('#btn-generate-label')?.textContent?.includes('5.20'),
      { timeout: 15000 }
    );
    const initial = await page.evaluate(() => ({
      label: document.querySelector('#btn-generate-label')?.textContent?.trim() || '',
      methodButtons: Array.from(document.querySelectorAll('.pay-method')).map((node) => node.textContent.replace(/\s+/g, ' ').trim()),
    }));
    check('3-运行-builder', `${tier} 生成按钮显示 ¥5.20`, initial.label.includes('5.20'), initial.label);
    check('3-运行-builder', `${tier} 支付层提供微信/支付宝两种方式`, initial.methodButtons.some((text) => text.includes('微信支付')) && initial.methodButtons.some((text) => text.includes('支付宝')));

    await setInput(page, '#recipient', '测试收礼人');
    const autoTitle = await page.$eval('#title', (element) => element.value);
    check('3-运行-builder', `${tier} 输入称呼自动生成标题`, autoTitle === '献给测试收礼人的圣诞树', autoTitle);
    await setInput(page, '#subtitle', '这是一棵测试树');
    await setInput(page, '#message', '圣诞快乐，测试收礼人。');
    await setInput(page, '#signature', 'To 测试收礼人');
    await page.click('.theme[data-theme="2"]');

    const photoPath = await createCanvasPhotoFile(page, path.join(workDir, 'canvas-photo.png'));
    const upload = await page.$('#photo-input');
    await upload.uploadFile(photoPath);
    await page.waitForFunction(() => document.querySelectorAll('.photo').length === 1, { timeout: 60000 });
    await page.$eval(
      '.photo input[data-action="caption"]',
      (element) => {
        element.value = '测试照片';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      }
    );
    const photoHint = await page.$eval('#photo-hint', (element) => element.textContent.trim());
    const uploadPosts = tracker.posts.length;
    const externalBeforePreview = tracker.external.slice();
    check('3-运行-builder', `${tier} 照片本地压缩且不上传`, uploadPosts === 0 && externalBeforePreview.length === 0, `POST=${uploadPosts} 外部=${externalBeforePreview.length}`);
    check('3-运行-builder', `${tier} 照片隐私提示可见`, photoHint.includes('不会上传') || photoHint.includes('本机'), photoHint);

    tracker.errors.length = 0;
    tracker.failed.length = 0;
    await page.click('#btn-preview');
    await page.waitForSelector('#preview:not([hidden])', { timeout: 30000 });
    await page.waitForFunction(
      () => {
        const frame = document.querySelector('#preview-frame');
        if (!frame || frame.clientWidth < 100 || frame.clientHeight < 100) return false;
        try {
          const doc = frame.contentDocument;
          if (!doc) return false;
          const canvas = doc.querySelector('#scene') || doc.querySelector('canvas');
          const intro = doc.querySelector('#intro');
          const introVisible = Boolean(intro && !intro.classList.contains('opening'));
          const ready = Boolean(doc.body?.classList.contains('ready'));
          const statusHidden = Boolean(document.querySelector('#preview-status')?.hidden);
          return Boolean(canvas && canvas.width > 100 && canvas.height > 100 && (ready || introVisible) && statusHidden);
        } catch {
          return false;
        }
      },
      { timeout: 90000, polling: 300 }
    );
    const previewInitial = await page.evaluate(() => {
      const frame = document.querySelector('#preview-frame');
      const doc = frame.contentDocument;
      const canvas = doc.querySelector('#scene') || doc.querySelector('canvas');
      const config = JSON.parse(doc.querySelector('#gift-config')?.textContent || 'null');
      return {
        ready: Boolean(doc.body?.classList.contains('ready')),
        introVisible: Boolean(doc.querySelector('#intro') && !doc.querySelector('#intro').classList.contains('opening')),
        canvasWidth: canvas?.width || 0,
        canvasHeight: canvas?.height || 0,
        statusHidden: Boolean(document.querySelector('#preview-status')?.hidden),
        srcdocLength: (frame.getAttribute('srcdoc') || '').length,
        config,
      };
    });
    if (!previewInitial.ready && previewInitial.introVisible) {
      await page.evaluate(() => {
        const doc = document.querySelector('#preview-frame').contentDocument;
        doc?.querySelector('#intro')?.dispatchEvent(
          new doc.defaultView.PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' })
        );
      });
      await page.waitForFunction(
        () => {
          try {
            return Boolean(document.querySelector('#preview-frame')?.contentDocument?.body?.classList.contains('ready'));
          } catch {
            return false;
          }
        },
        { timeout: 30000, polling: 200 }
      );
      await sleep(800);
    }
    const previewReady = await page.evaluate(() => {
      const frame = document.querySelector('#preview-frame');
      const doc = frame.contentDocument;
      const canvas = doc.querySelector('#scene') || doc.querySelector('canvas');
      const config = JSON.parse(doc.querySelector('#gift-config')?.textContent || 'null');
      return {
        ready: Boolean(doc.body?.classList.contains('ready')),
        canvasWidth: canvas?.width || 0,
        canvasHeight: canvas?.height || 0,
        recipient: config?.recipient || '',
        photos: Array.isArray(config?.photos) ? config.photos.length : -1,
        theme: config?.theme ?? -1,
        title: config?.title || '',
      };
    });
    evidence[`preview-${tier}`] = { previewInitial, previewReady };
    check('3-运行-builder', `${tier} 预览画面正常渲染`, previewReady.ready && previewReady.canvasWidth > 100 && previewReady.canvasHeight > 100, `${previewReady.canvasWidth}x${previewReady.canvasHeight}`);
    check('3-运行-builder', `${tier} 预览注入表单/照片/主题`, previewReady.recipient === '测试收礼人' && previewReady.title === '献给测试收礼人的圣诞树' && previewReady.photos === 1 && previewReady.theme === 2, JSON.stringify(previewReady));
    check('3-运行-builder', `${tier} 预览状态层收起且使用完整模板`, previewInitial.statusHidden && previewInitial.srcdocLength > 100000, String(previewInitial.srcdocLength));
    await screenshot(page, `product-qa-${tier}-preview.png`);
    await page.click('#btn-close-preview');
    await page.waitForFunction(
      () => document.querySelector('#preview')?.hidden && document.querySelector('#preview-frame')?.getAttribute('srcdoc') === null,
      { timeout: 15000 }
    );
    check('3-运行-builder', `${tier} 预览可正常关闭`, true);
    check('3-运行-builder', `${tier} 预览阶段无控制台错误`, tracker.errors.length === 0, tracker.errors.slice(0, 3).join('；'));
    check('3-运行-builder', `${tier} 预览阶段无 404/失败资源`, tracker.failed.length === 0, tracker.failed.slice(0, 3).join('；'));
    runtimeErrors.push(...tracker.errors, ...tracker.failed);
    tracker.errors.length = 0;
    tracker.failed.length = 0;

    const downloadDir = path.join(workDir, 'downloads');
    await fs.mkdir(downloadDir, { recursive: true });
    const client = await page.createCDPSession();
    await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
    const beforeFiles = new Set();

    await page.click('#btn-generate');
    await page.waitForSelector('#pay:not([hidden])', { timeout: 15000 });
    const payMethodState = await page.evaluate(() => ({
      methodVisible: !document.querySelector('#pay-step-method').hidden,
      confirmHidden: document.querySelector('#pay-step-confirm').hidden,
      price: document.querySelector('#pay-step-method [data-price]')?.textContent?.trim() || '',
      inputs: document.querySelectorAll('#pay input, #pay textarea, #pay select').length,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
    }));
    check('3-运行-builder', `${tier} 支付层先显示支付方式与固定 ¥5.20`, payMethodState.methodVisible && payMethodState.confirmHidden && payMethodState.price === '¥5.20', JSON.stringify(payMethodState));
    check('3-运行-builder', `${tier} 支付层无金额输入框`, payMethodState.inputs === 0, String(payMethodState.inputs));
    check('3-运行-builder', `${tier} 支付弹层无横向溢出`, !payMethodState.overflow);
    await screenshot(page, `product-qa-${tier}-pay.png`);

    await page.click('[data-method="wechat"]');
    await page.waitForSelector('#pay-step-confirm:not([hidden])', { timeout: 10000 });
    await page.waitForFunction(
      () => !document.querySelector('#btn-paid').disabled && document.querySelector('#pay-qr-status')?.textContent?.includes('演示模式'),
      { timeout: 15000 }
    );
    const wechatState = await page.evaluate(() => ({
      instruction: document.querySelector('#pay-instruction')?.textContent?.trim() || '',
      status: document.querySelector('#pay-qr-status')?.textContent?.trim() || '',
      qrVisible: !document.querySelector('#pay-qr').hidden,
      paidDisabled: document.querySelector('#btn-paid').disabled,
    }));
    check('3-运行-builder', `${tier} 微信确认页显示演示占位且不展示二维码`, wechatState.instruction.includes('微信') && wechatState.status.includes('演示模式') && !wechatState.qrVisible && !wechatState.paidDisabled, JSON.stringify(wechatState));
    await screenshot(page, `product-qa-${tier}-pay-confirm.png`);
    await page.click('#btn-pay-back');
    await page.waitForFunction(() => !document.querySelector('#pay-step-method').hidden, { timeout: 10000 });
    await page.click('[data-method="alipay"]');
    await page.waitForSelector('#pay-step-confirm:not([hidden])', { timeout: 10000 });
    await page.waitForFunction(
      () => !document.querySelector('#btn-paid').disabled && document.querySelector('#pay-instruction')?.textContent?.includes('支付宝'),
      { timeout: 10000 }
    );
    check('3-运行-builder', `${tier} 支付宝确认页正常`, true);
    await page.click('#btn-pay-back');
    await page.waitForFunction(() => !document.querySelector('#pay-step-method').hidden, { timeout: 10000 });
    await page.click('[data-method="wechat"]');
    await page.waitForFunction(
      () => !document.querySelector('#btn-paid').disabled && document.querySelector('#pay-qr-status')?.textContent?.includes('演示模式'),
      { timeout: 15000 }
    );
    await page.click('#btn-paid');
    await page.waitForSelector('#result:not([hidden])', { timeout: 90000 });
    const downloadedPath = await waitForNewFile(downloadDir, beforeFiles, (name) => name.endsWith('.html'), 60000);
    const downloadedBuffer = await fs.readFile(downloadedPath);
    const downloadedHtml = downloadedBuffer.toString('utf8');
    const downloadedName = path.basename(downloadedPath);
    const resultState = await page.evaluate(() => ({
      text: document.querySelector('#result')?.innerText?.replace(/\s+/g, ' ').trim() || '',
      meta: document.querySelector('#result-meta')?.textContent?.trim() || '',
      sub: document.querySelector('.result-sub')?.textContent?.trim() || '',
    }));
    await screenshot(page, `product-qa-${tier}-result.png`);
    const exportedConfig = extractConfig(downloadedHtml);
    evidence[`download-${tier}`] = {
      name: downloadedName,
      bytes: downloadedBuffer.length,
      resultState,
      config: exportedConfig ? { ...exportedConfig, photos: exportedConfig.photos?.map((item) => ({ caption: item.caption, srcPrefix: item.src?.slice(0, 30) })) } : null,
    };
    check('3-运行-builder', `${tier} 点击“我已完成支付”后完成生成并下载 HTML`, downloadedBuffer.length > 500000 && downloadedName.endsWith('.html'), `${downloadedName} ${downloadedBuffer.length} bytes`);
    check('3-运行-builder', `${tier} 导出 HTML 注入全部表单字段`, exportedConfig?.recipient === '测试收礼人' && exportedConfig?.title === '献给测试收礼人的圣诞树' && exportedConfig?.subtitle === '这是一棵测试树' && exportedConfig?.message === '圣诞快乐，测试收礼人。' && exportedConfig?.signature === 'To 测试收礼人' && exportedConfig?.theme === 2 && exportedConfig?.photos?.length === 1 && exportedConfig?.photos?.[0]?.caption === '测试照片', JSON.stringify(exportedConfig ? { ...exportedConfig, photos: exportedConfig.photos?.length } : null));
    check('3-运行-builder', `${tier} 导出照片为本地压缩 JPEG data URL`, Boolean(exportedConfig?.photos?.[0]?.src?.startsWith('data:image/jpeg')));
    check('3-运行-builder', `${tier} 导出 HTML 无占位符`, !downloadedHtml.includes('__GIFT_CONFIG__'));
    const exportedPrivacyHits = scanBufferForPrivacy('exported.html', downloadedBuffer);
    check('3-运行-builder', `${tier} 导出 HTML 无个人/凭据字符串`, exportedPrivacyHits.length === 0, exportedPrivacyHits.slice(0, 3).map((hit) => hit.term).join(', '));
    const externalTags = [
      /<script[^>]+\bsrc=/i,
      /<link[^>]+\brel=["']stylesheet["'][^>]*\bhref=["'](?!data:)/i,
      /<script[^>]+\btype=["']module["'][^>]*\bsrc=/i,
    ];
    check('3-运行-builder', `${tier} 导出 HTML 自包含无外部脚本/样式`, externalTags.every((pattern) => !pattern.test(downloadedHtml)));
    const resultCopyNeutral =
      !/发回(?:给)?店主|发给店主|把文件发回/.test(resultState.text) &&
      /自行部署|自行上传|静态托管|发给对方/.test(resultState.text);
    check('3-运行-builder', `${tier} 生成结果副文案已中性化（自行部署/发给对方）`, resultCopyNeutral, resultState.sub);
    const builderPageHtml = await page.content();
    check('3-运行-builder', `${tier} 页面无“发回店主”商家残留文案`, !/发回(?:给)?店主|发给店主/.test(builderPageHtml));
    check(
      '3-运行-builder',
      `${tier} 结果弹层显示文件大小与收礼人且不误报文件名`,
      /\d+(?:\.\d+)?\s*(?:KB|MB)/i.test(resultState.text) &&
        resultState.text.includes('送给 测试收礼人') &&
        !resultState.text.includes(downloadedName),
      `${resultState.meta} | ${resultState.sub}`
    );
    check('3-运行-builder', `${tier} 生成/支付阶段无控制台错误`, tracker.errors.length === 0, tracker.errors.slice(0, 3).join('；'));
    check('3-运行-builder', `${tier} 生成/支付阶段无 404/失败资源`, tracker.failed.length === 0, tracker.failed.slice(0, 3).join('；'));
    check('3-运行-builder', `${tier} 生成/支付阶段无外部资源请求`, tracker.external.length === 0, tracker.external.slice(0, 3).join('；'));
    check('3-运行-builder', `${tier} demo 模式未请求收款码图片`, !tracker.requests.some((request) => /pay-(?:wechat|alipay)\.png/i.test(request.url)));
    runtimeErrors.push(...tracker.errors, ...tracker.failed, ...tracker.external);

    const exportContext = await browser.createBrowserContext();
    const exportPage = await exportContext.newPage();
    const exportTracker = trackPage(exportPage, 'file:');
    await exportPage.setViewport(VIEWPORTS.mobile);
    try {
      await exportPage.goto(`${pathToFileURL(downloadedPath).href}?intro=0&quality=low&debug=1`, {
        waitUntil: 'load',
        timeout: 60000,
      });
      await waitForCanvas(exportPage, 60000);
      const exportState = await exportPage.evaluate(() => {
        const canvas = document.querySelector('#scene') || document.querySelector('canvas');
        return {
          title: document.title,
          h1: document.querySelector('h1')?.textContent?.trim() || '',
          recipient: window.__treeDebug?.config?.recipient || '',
          photos: window.__treeDebug?.photoFrames?.length ?? -1,
          canvasWidth: canvas?.width || 0,
          canvasHeight: canvas?.height || 0,
        };
      });
      check('3-运行-builder', `${tier} 导出成品离线打开正常（含照片墙）`, exportState.title === '献给测试收礼人的圣诞树' && exportState.h1 === '献给测试收礼人的圣诞树' && exportState.recipient === '测试收礼人' && exportState.photos === 1 && exportState.canvasWidth > 100, JSON.stringify(exportState));
      check('3-运行-builder', `${tier} 导出成品离线无控制台错误`, exportTracker.errors.length === 0, exportTracker.errors.slice(0, 3).join('；'));
      check('3-运行-builder', `${tier} 导出成品离线无外部请求`, exportTracker.external.length === 0, exportTracker.external.slice(0, 3).join('；'));
      runtimeErrors.push(...exportTracker.errors, ...exportTracker.external);
      await screenshot(exportPage, `product-qa-${tier}-export.png`);
    } finally {
      await exportContext.close().catch(() => {});
    }
  } finally {
    await context.close().catch(() => {});
  }
}

async function testBuilderTier(tier, dir, browser, tempRoot) {
  const server = await createStaticServer(dir, '/repo/');
  servers.push(server);
  const baseUrl = `${server.origin}/repo/`;
  try {
    for (const [name, route] of [
      ['根页', ''],
      ['生成器', 'builder/'],
      ['落地页', 'landing/'],
    ]) {
      const response = await fetch(`${baseUrl}${route}`);
      check('3-运行', `${tier} /repo/${route} HTTP 200`, response.status === 200, String(response.status));
    }
    const payConfigResponse = await fetch(`${baseUrl}builder/pay.config.json`);
    const servedPayConfig = await payConfigResponse.json().catch(() => null);
    check('3-运行', `${tier} 子路径部署 pay.config 可访问且 demo=true`, payConfigResponse.status === 200 && servedPayConfig?.demo === true && Number(servedPayConfig?.price) === 5.2, JSON.stringify(servedPayConfig));

    for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
      const context = await browser.createBrowserContext();
      const page = await context.newPage();
      const tracker = trackPage(page, server.origin);
      await page.setViewport(viewport);
      try {
        await page.goto(`${baseUrl}?intro=0&quality=low&debug=1`, { waitUntil: 'load', timeout: 60000 });
        await waitForCanvas(page, 90000);
        const state = await page.evaluate(() => {
          const canvas = document.querySelector('#scene') || document.querySelector('canvas');
          return {
            title: document.title,
            h1: document.querySelector('h1')?.textContent?.trim() || '',
            recipient: window.__treeDebug?.config?.recipient || '',
            canvasWidth: canvas?.width || 0,
            canvasHeight: canvas?.height || 0,
          };
        });
        check('3-运行', `${tier} 根页 ${viewportName} 标题/配置中立`, state.title === '献给最特别的你' && state.h1 === '献给最特别的你' && state.recipient === '最特别的你', JSON.stringify(state));
        check('3-运行', `${tier} 根页 ${viewportName} canvas 正常`, state.canvasWidth > 100 && state.canvasHeight > 100, `${state.canvasWidth}x${state.canvasHeight}`);
        await checkPageBasics(page, tracker, '3-运行', `${tier} 根页 ${viewportName}`, { checkImages: false });
        await screenshot(page, `product-qa-${tier}-root-${viewportName}.png`);
        resetTracker(tracker);

        await page.goto(`${baseUrl}landing/`, { waitUntil: 'load', timeout: 60000 });
        const landing = await page.evaluate(() => ({
          title: document.title,
          h1: document.querySelector('h1')?.textContent?.replace(/\s+/g, ' ').trim() || '',
          body: document.body.innerText,
          placeholders: {
            brand: document.body.innerText.includes('【你的品牌名】'),
            price: document.body.innerText.includes('【你的价格】'),
            contact: document.body.innerText.includes('【你的联系方式】'),
            payment: document.body.innerText.includes('【你的收款方式】'),
          },
          legacyContactPlaceholder: document.body.innerText.includes('【替换为你的微信】'),
          styles: (() => {
            const sheets = Array.from(document.styleSheets);
            const accessibleSheetCount = sheets.filter((sheet) => {
              try {
                return sheet.cssRules.length > 0;
              } catch {
                return true;
              }
            }).length;
            const hero = document.querySelector('.hero');
            const priceGrid = document.querySelector('.price-grid');
            const priceCard = document.querySelector('.price-card');
            const siteHead = document.querySelector('.site-head');
            const nav = document.querySelector('.head-nav');
            const trackCount = (element, property) => {
              const value = element ? getComputedStyle(element)[property] : '';
              return value ? value.trim().split(/\s+/).filter(Boolean).length : 0;
            };
            return {
              stylesheetCount: sheets.length,
              accessibleSheetCount,
              linkedStyles: Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(
                (link) => link.getAttribute('href') || ''
              ),
              bodyBackgroundImage: getComputedStyle(document.body).backgroundImage,
              heroDisplay: hero ? getComputedStyle(hero).display : '',
              heroColumns: trackCount(hero, 'gridTemplateColumns'),
              priceGridDisplay: priceGrid ? getComputedStyle(priceGrid).display : '',
              priceGridColumns: trackCount(priceGrid, 'gridTemplateColumns'),
              priceCardRadius: priceCard ? getComputedStyle(priceCard).borderRadius : '',
              headPosition: siteHead ? getComputedStyle(siteHead).position : '',
              navDisplay: nav ? getComputedStyle(nav).display : '',
            };
          })(),
        }));
        await checkPageBasics(page, tracker, '3-运行', `${tier} 落地页 ${viewportName}`);
        await screenshot(page, `product-qa-${tier}-landing-${viewportName}.png`);
        const oldPrice520 = landing.body.match(/5\.20/g) || [];
        const oldPrice699 = landing.body.match(/69\.9/g) || [];
        const oldPrice99 = landing.body.match(/¥\s*99(?!\d)/g) || [];
        const oldContact = landing.body.match(/加微信|微信咨询|扫码加微信|【替换为你的微信】/g) || [];
        const oldService = landing.body.match(/24\s*小时|2\s*次修改|专属链接|发给我上线|二维码/g) || [];
        const templateDisclosure = /落地页模板|模板占位|替换占位符/.test(landing.body) && landing.title.includes('模板');
        const noAutoPublish = /不会[^\n。]{0,24}自动发布|不会自动生成链接|自行上传|自行部署|静态托管/.test(landing.body);
        const expectedHeroColumns = viewportName === 'mobile' ? 1 : 2;
        const expectedPriceColumns = viewportName === 'mobile' ? 1 : 3;
        const landingStylesApplied =
          landing.styles.stylesheetCount >= 1 &&
          landing.styles.accessibleSheetCount >= 1 &&
          landing.styles.linkedStyles.some((href) => href.includes('landing.css')) &&
          landing.styles.bodyBackgroundImage !== 'none' &&
          landing.styles.heroDisplay === 'grid' &&
          landing.styles.heroColumns === expectedHeroColumns &&
          landing.styles.priceGridDisplay === 'grid' &&
          landing.styles.priceGridColumns === expectedPriceColumns &&
          landing.styles.priceCardRadius === '20px' &&
          landing.styles.headPosition === 'sticky' &&
          landing.styles.navDisplay === (viewportName === 'mobile' ? 'none' : 'flex');
        evidence[`landing-${tier}-${viewportName}`] = {
          title: landing.title,
          h1: landing.h1,
          placeholders: landing.placeholders,
          legacyContactPlaceholder: landing.legacyContactPlaceholder,
          oldPrice520: oldPrice520.length,
          oldPrice699: oldPrice699.length,
          oldPrice99: oldPrice99.length,
          oldContact: [...new Set(oldContact)],
          oldService: [...new Set(oldService)],
          templateDisclosure,
          noAutoPublish,
          styles: landing.styles,
          landingStylesApplied,
          bodySample: landing.body.replace(/\s+/g, ' ').slice(0, 2400),
        };
        check(
          '3-运行',
          `${tier} 落地页 ${viewportName} 独立 CSS 加载且布局生效`,
          landingStylesApplied,
          `sheets=${landing.styles.stylesheetCount}/${landing.styles.accessibleSheetCount}，links=${landing.styles.linkedStyles.join(',')}，hero=${landing.styles.heroDisplay}/${landing.styles.heroColumns}列，price=${landing.styles.priceGridDisplay}/${landing.styles.priceGridColumns}列，card=${landing.styles.priceCardRadius}，head=${landing.styles.headPosition}，nav=${landing.styles.navDisplay}`
        );
        if (viewportName === 'mobile') {
          check(
            '4-文案',
            `${tier} 包内落地页为中性模板且无旧价格/联系方式/服务承诺残留`,
            oldPrice520.length === 0 &&
              oldPrice699.length === 0 &&
              oldPrice99.length === 0 &&
              oldContact.length === 0 &&
              oldService.length === 0 &&
              !landing.legacyContactPlaceholder &&
              Object.values(landing.placeholders).every(Boolean) &&
              templateDisclosure &&
              noAutoPublish,
            `5.20×${oldPrice520.length}，69.9×${oldPrice699.length}，99×${oldPrice99.length}，旧联系方式×${oldContact.length}，旧服务承诺×${oldService.length}，占位符=${JSON.stringify(landing.placeholders)}，模板声明=${templateDisclosure}，非自动发布=${noAutoPublish}`
          );
        }
        resetTracker(tracker);

        await page.goto(`${baseUrl}builder/`, { waitUntil: 'load', timeout: 60000 });
        await page.waitForSelector('#builder-form', { timeout: 15000 });
        await page.waitForFunction(
          () => document.querySelector('#btn-generate-label')?.textContent?.includes('5.20'),
          { timeout: 15000 }
        );
        await checkPageBasics(page, tracker, '3-运行', `${tier} 生成器 ${viewportName}`);
        await screenshot(page, `product-qa-${tier}-builder-${viewportName}.png`);
      } finally {
        await context.close().catch(() => {});
      }
    }
    if (tier === 'commercial') {
      await runBuilderFlow(dir, browser, server, tier);
    } else {
      await runProBuilderSmoke(browser, server);
    }
  } finally {
    servers.splice(servers.indexOf(server), 1);
    await new Promise((resolve) => server.server.close(resolve));
  }
}

async function runProBuilderSmoke(browser, server) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const tracker = trackPage(page, server.origin);
  await page.setViewport(VIEWPORTS.mobile);
  try {
    await page.goto(`${server.origin}/repo/builder/`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#builder-form', { timeout: 15000 });
    await page.waitForFunction(
      () => document.querySelector('#btn-generate-label')?.textContent?.includes('5.20'),
      { timeout: 15000 }
    );
    await setInput(page, '#recipient', '测试收礼人');
    await page.click('#btn-preview');
    await page.waitForSelector('#preview:not([hidden])', { timeout: 30000 });
    await page.waitForFunction(
      () => {
        const frame = document.querySelector('#preview-frame');
        if (!frame || frame.clientWidth < 100 || frame.clientHeight < 100) return false;
        try {
          const doc = frame.contentDocument;
          const canvas = doc?.querySelector('#scene') || doc?.querySelector('canvas');
          const intro = doc?.querySelector('#intro');
          return Boolean(canvas && canvas.width > 100 && canvas.height > 100 && (doc.body?.classList.contains('ready') || (intro && !intro.classList.contains('opening'))));
        } catch {
          return false;
        }
      },
      { timeout: 90000, polling: 300 }
    );
    const preview = await page.evaluate(() => {
      const frame = document.querySelector('#preview-frame');
      const doc = frame.contentDocument;
      const canvas = doc.querySelector('#scene') || doc.querySelector('canvas');
      const config = JSON.parse(doc.querySelector('#gift-config')?.textContent || 'null');
      return {
        width: canvas?.width || 0,
        height: canvas?.height || 0,
        recipient: config?.recipient || '',
      };
    });
    check('3-运行-pro', 'pro 生成器预览正常并注入称呼', preview.width > 100 && preview.height > 100 && preview.recipient === '测试收礼人', JSON.stringify(preview));
    await screenshot(page, 'product-qa-pro-preview.png');
    await page.click('#btn-close-preview');
    await page.waitForFunction(
      () => document.querySelector('#preview')?.hidden && document.querySelector('#preview-frame')?.getAttribute('srcdoc') === null,
      { timeout: 15000 }
    );
    await page.click('#btn-generate');
    await page.waitForSelector('#pay:not([hidden])', { timeout: 15000 });
    const pay = await page.evaluate(() => ({
      price: document.querySelector('#pay-step-method [data-price]')?.textContent?.trim() || '',
      methods: document.querySelectorAll('.pay-method').length,
    }));
    check('3-运行-pro', 'pro 支付层显示 ¥5.20 与双方式', pay.price === '¥5.20' && pay.methods === 2, JSON.stringify(pay));
    await page.click('[data-method="wechat"]');
    await page.waitForSelector('#pay-step-confirm:not([hidden])', { timeout: 10000 });
    await page.waitForFunction(
      () => !document.querySelector('#btn-paid').disabled && document.querySelector('#pay-qr-status')?.textContent?.includes('演示模式'),
      { timeout: 15000 }
    );
    const demoState = await page.evaluate(() => ({
      status: document.querySelector('#pay-qr-status')?.textContent?.trim() || '',
      qrVisible: !document.querySelector('#pay-qr').hidden,
      paidDisabled: document.querySelector('#btn-paid').disabled,
    }));
    check('3-运行-pro', 'pro 默认 demo=true 缺收款码时显示演示占位', demoState.status.includes('演示模式') && !demoState.qrVisible && !demoState.paidDisabled, JSON.stringify(demoState));
    await screenshot(page, 'product-qa-pro-pay-confirm.png');
    check('3-运行-pro', 'pro 生成器运行无控制台错误', tracker.errors.length === 0, tracker.errors.slice(0, 3).join('；'));
    check('3-运行-pro', 'pro 生成器运行无 404/失败资源', tracker.failed.length === 0, tracker.failed.slice(0, 3).join('；'));
    runtimeErrors.push(...tracker.errors, ...tracker.failed);
  } finally {
    await context.close().catch(() => {});
  }
}

async function testCommercialBuild(dir) {
  const originalTemplateHash = await sha256File(path.join(dir, 'builder', 'template.html'));
  const tempModules = path.join(dir, 'node_modules');
  for (const dependency of ['esbuild', '@esbuild', 'three']) {
    const source = path.join(ROOT, 'node_modules', dependency);
    const destination = path.join(tempModules, dependency);
    check('3-构建', `构建依赖可用：${dependency}`, await exists(source), source);
    if (await exists(source)) await copyDirectory(source, destination);
  }

  const single = spawnSync(process.execPath, ['scripts/build-single.mjs'], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 120000,
    windowsHide: true,
  });
  const builder = spawnSync(process.execPath, ['scripts/build-builder.mjs'], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 120000,
    windowsHide: true,
  });
  check('3-构建', 'commercial 临时副本 build-single.mjs 运行成功', single.status === 0, (single.stderr || single.stdout || '').trim());
  check('3-构建', 'commercial 临时副本 build-builder.mjs 运行成功', builder.status === 0, (builder.stderr || builder.stdout || '').trim());
  if (single.status !== 0 || builder.status !== 0) return;
  const singlePath = path.join(dir, 'dist', 'single.html');
  const templatePath = path.join(dir, 'builder', 'template.html');
  const singleBuffer = await fs.readFile(singlePath);
  const templateBuffer = await fs.readFile(templatePath);
  const singleHash = sha256(singleBuffer);
  const templateHash = sha256(templateBuffer);
  const html = singleBuffer.toString('utf8');
  evidence['build-commercial'] = {
    originalTemplateHash,
    singleHash,
    templateHash,
    bytes: singleBuffer.length,
    matchesPackaged: templateHash === originalTemplateHash,
  };
  check('3-构建', 'build-single 产物存在且大小完整', singleBuffer.length > 500000, `${singleBuffer.length} bytes`);
  check('3-构建', 'build-single 与 build-builder 产物哈希一致', singleHash === templateHash, `${singleHash} / ${templateHash}`);
  check('3-构建', '重建模板与包内模板一致', templateHash === originalTemplateHash, `${templateHash} / ${originalTemplateHash}`);
  check('3-构建', '重建产物 gift-config 存在且无占位符', Boolean(extractConfig(html)) && !html.includes('__GIFT_CONFIG__'));
  const rebuiltPrivacyHits = scanBufferForPrivacy('rebuilt-single.html', singleBuffer);
  check('3-构建', '重建产物无个人/凭据字符串', rebuiltPrivacyHits.length === 0, rebuiltPrivacyHits.slice(0, 3).map((hit) => hit.term).join(', '));
}

async function testProExtras(dir, commercialPaths) {
  const paths = new Set((await listFiles(dir)).map((file) => file.relative));
  const missingFromCommercial = [...commercialPaths].filter((relative) => !paths.has(relative));
  check(
    '1-结构',
    'pro 包含 commercial 的全部文件',
    missingFromCommercial.length === 0,
    missingFromCommercial.slice(0, 8).join(', ')
  );
  const proLicense = await fs.readFile(path.join(dir, 'docs', '授权说明.md'), 'utf8');
  const proReadme = await fs.readFile(path.join(dir, 'README-买家版.md'), 'utf8');
  const updateDoc = await fs.readFile(path.join(dir, 'docs', '一年更新说明.md'), 'utf8');
  const opsDoc = await fs.readFile(path.join(dir, 'docs', '运营与上架指南.md'), 'utf8');
  const marketingGuide = await fs.readFile(path.join(dir, 'marketing', '使用说明.md'), 'utf8');
  const forbiddenSection = (proLicense.split(/^##\s*三、不允许/m)[1] || '').split(/^##\s/m)[0];
  const contradictoryPermissionLines = forbiddenSection
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /允许/.test(line) && !/不允许|不得允许|禁止/.test(line));
  evidence['pro-license'] = {
    forbiddenSection: forbiddenSection.trim(),
    contradictoryPermissionLines,
  };
  check('4-文案', 'pro 授权允许多客户/多站点并禁止转售源包', /多个客户/.test(proLicense) && /多个独立实例|多个独立站点/.test(proLicense) && /不得.*转售|不允许.*转售/.test(proLicense));
  check(
    '4-文案',
    'pro 授权“不允许”章节无允许转售源包的矛盾条款',
    Boolean(forbiddenSection.trim()) && contradictoryPermissionLines.length === 0,
    contradictoryPermissionLines.join(' | ') || '无矛盾条款'
  );
  check('4-文案', 'pro 一年更新说明明确 12 个月及不包含项', /12 个月|一年/.test(updateDoc) && /不包含/.test(updateDoc));
  check(
    '4-文案',
    'pro 运营指南与内容包使用说明提及 39.9/129/299',
    ['39.9', '129', '299'].every((price) => opsDoc.includes(price)) &&
      ['39.9', '129', '299'].every((price) => marketingGuide.includes(price)),
    `README 是否含价格：${['39.9', '129', '299'].every((price) => proReadme.includes(price))}`
  );
  check('4-文案', 'pro 内容包使用说明存在且明确可按需修改示例', marketingGuide.length > 100 && /示例|修改/.test(marketingGuide));
  const marketingDir = path.join(dir, 'marketing', 'product');
  let shotsHits = [];
  let privacyHits = [];
  const packagedFiveTwentyHits = {};
  for (const name of PRO_MARKETING_FILES) {
    const content = await fs.readFile(path.join(marketingDir, name), 'utf8');
    if (content.includes('shots/')) shotsHits.push(name);
    PRIVACY_PATTERN.lastIndex = 0;
    if (PRIVACY_PATTERN.test(content)) privacyHits.push(name);
    PRIVACY_PATTERN.lastIndex = 0;
    const skuHits = findFiveTwentySkuHits(content);
    if (skuHits.length) packagedFiveTwentyHits[name] = skuHits;
  }
  evidence['pro-marketing'] = { shotsHits, privacyHits, packagedFiveTwentyHits };
  check('1-结构', 'pro 营销六件套已移除内部 shots 路径', shotsHits.length === 0, shotsHits.join(', '));
  check('2-隐私', 'pro 营销六件套无个人字符串', privacyHits.length === 0, privacyHits.join(', '));
  check(
    '4-文案',
    'pro 包内营销六件套不把 5.20 写成可购买的单份 SKU',
    Object.keys(packagedFiveTwentyHits).length === 0,
    Object.keys(packagedFiveTwentyHits).join('、') || '未把 5.20 写成售卖档位'
  );
  const script7 = await fs.readFile(path.join(marketingDir, '7条短视频脚本.md'), 'utf8');
  const script30 = await fs.readFile(path.join(marketingDir, '30秒演示视频脚本.md'), 'utf8');
  check('4-文案', 'pro 短视频脚本包含三档价格口径', ['39.9', '129', '299'].every((price) => script7.includes(price) && script30.includes(price)));
}

function findPositiveTerms(text, terms) {
  const hits = [];
  for (const term of terms) {
    let cursor = 0;
    while ((cursor = text.indexOf(term, cursor)) >= 0) {
      const before = text.slice(Math.max(0, cursor - 28), cursor);
      const after = text.slice(cursor + term.length, cursor + term.length + 28);
      if (!isDisclaimedHit(text, cursor, term.length)) {
        hits.push({
          term,
          snippet: `${before.replace(/\s+/g, ' ')}【${term}】${after.replace(/\s+/g, ' ')}`,
        });
      }
      cursor += term.length;
    }
  }
  return hits;
}

function isDisclaimedHit(text, cursor, termLength) {
  const before = text.slice(Math.max(0, cursor - 28), cursor);
  const after = text.slice(cursor + termLength, cursor + termLength + 28);
  if (DISCLAIMER_MARKERS.test(before) || DISCLAIMER_MARKERS.test(after)) return true;
  const clauseStartCandidates = [-1, '。', '；', ';', '！', '!', '？', '?'].map((separator) =>
    separator === -1 ? text.lastIndexOf('\n', cursor - 1) : text.lastIndexOf(separator, cursor - 1)
  );
  const clauseStart = Math.max(...clauseStartCandidates) + 1;
  const clausePrefix = text.slice(clauseStart, cursor);
  return /(?:不写|不宣称|不承诺|不宣传|禁止|不得|不要|避免|不会|不提供)[^。；;，,\n]{0,100}$/.test(clausePrefix);
}

function findFiveTwentySkuHits(text) {
  const hits = [];
  for (const line of text.split(/\r?\n/)) {
    if (!/5\.20/.test(line)) continue;
    if (!/(?:单份|体验价|够用|价格锚点|vs|对比)/i.test(line)) continue;
    let cursor = 0;
    while ((cursor = line.indexOf('5.20', cursor)) >= 0) {
      const before = line.slice(Math.max(0, cursor - 24), cursor);
      const after = line.slice(cursor + 4, cursor + 4 + 24);
      if (!DISCLAIMER_MARKERS.test(before) && !DISCLAIMER_MARKERS.test(after)) {
        hits.push(line.trim());
        break;
      }
      cursor += 4;
    }
  }
  return hits;
}

const EXPECTED_TIERS = {
  starter: { label: '模板包', price: '39.9', titleToken: '模板包' },
  commercial: { label: '商用版', price: '129', titleToken: '商用版' },
  pro: { label: '创业版', price: '299', titleToken: '创业版' },
};
const TIER_LABEL_TO_KEY = {
  模板包: 'starter',
  商用版: 'commercial',
  创业版: 'pro',
};
const PRODUCT_URL_PATTERN = /^https:\/\/zhuankuai\.com\/o\/bread\/[A-Za-z0-9_{}-]+$/;
const STORE_URL_PATTERN = /^https:\/\/zhuankuai\.com\/o\/(?!bread\/)[A-Za-z0-9_{}-]+$/;

function countSellerPlaceholders(text) {
  return (text.match(/【替换[^】]*】/g) || []).length;
}

function mapSellerCards(cards) {
  const mapped = {};
  for (const card of cards) {
    const tier = card.tier || TIER_LABEL_TO_KEY[card.plan];
    if (tier) mapped[tier] = card;
  }
  return mapped;
}

async function fetchTextWithRetry(url, attempts = 2) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; XDTreeQA/1.0)' },
        signal: AbortSignal.timeout(25000),
      });
      const text = await response.text();
      return { ok: response.ok, status: response.status, text };
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) await sleep(800);
    }
  }
  throw lastError || new Error('request failed');
}

async function collectSellerPageInfo(page) {
  return page.evaluate(() => {
    const normalize = (value) => (value || '').replace(/\s+/g, ' ').trim();
    const externalBuyLinks = Array.from(document.querySelectorAll('a[href]'))
      .map((node) => ({
        text: normalize(node.textContent),
        ariaLabel: node.getAttribute('aria-label') || '',
        href: node.getAttribute('href') || '',
        tier: node.getAttribute('data-tier') || '',
        className: typeof node.className === 'string' ? node.className : '',
        section: node.closest('section')?.id || '',
      }))
      .filter((item) => /^https?:\/\//i.test(item.href));
    const cardSelector = document.querySelector('.price-card') ? '.price-card' : '.plan-card';
    const cards = Array.from(document.querySelectorAll(cardSelector)).map((card) => {
      const link = card.querySelector('a[href]');
      return {
        plan: normalize(card.querySelector('h3, .plan')?.textContent),
        price: normalize(card.querySelector('.price, .plan-price')?.textContent),
        tier: link?.getAttribute('data-tier') || '',
        href: link?.getAttribute('href') || '',
      };
    });
    const navCta = document.querySelector('.nav-cta, .site-head .btn')?.getAttribute('href') || '';
    const heroCta =
      document.querySelector('.hero-actions a.btn-primary, .hero-actions a.btn')?.getAttribute('href') || '';
    const finalCta =
      document.querySelector('#buy .cta-actions a.btn-primary, #buy .cta-actions a.btn')?.getAttribute('href') || '';
    const builderLinks = Array.from(document.querySelectorAll('[data-builder-link]')).map((node) => ({
      raw: node.getAttribute('href') || '',
      resolved: node.href,
    }));
    const internalBroken = Array.from(document.querySelectorAll('a[href^="#"]'))
      .map((node) => node.getAttribute('href'))
      .filter((href) => href && href.length > 1 && !document.querySelector(href));
    return {
      title: document.title,
      h1: normalize(document.querySelector('h1')?.textContent),
      placeholderCount: (document.documentElement.outerHTML.match(/【替换[^】]*】/g) || []).length,
      cards,
      externalBuyLinks,
      navCta,
      heroCta,
      finalCta,
      builderLinks,
      internalBroken,
    };
  });
}

function scanCopyTerms(rootDir) {
  const files = [];
  const hits = [];
  const positiveHits = [];
  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (/\.(?:html|md|txt)$/i.test(entry.name)) files.push(full);
    }
  }
  return walk(rootDir).then(async () => {
    for (const file of files) {
      const text = await fs.readFile(file, 'utf8');
      for (const term of BANNED_COPY_TERMS) {
        let cursor = 0;
        while ((cursor = text.indexOf(term, cursor)) >= 0) {
          const before = text.slice(Math.max(0, cursor - 28), cursor);
          const after = text.slice(cursor + term.length, cursor + term.length + 28);
          const entry = {
            file: path.relative(ROOT, file).replace(/\\/g, '/'),
            term,
            snippet: `${before.replace(/\s+/g, ' ')}【${term}】${after.replace(/\s+/g, ' ')}`,
          };
          hits.push(entry);
          if (!isDisclaimedHit(text, cursor, term.length)) positiveHits.push(entry);
          cursor += term.length;
        }
      }
    }
    return {
      files: files.length,
      hits,
      positiveHits,
      hitFiles: [...new Set(hits.map((hit) => hit.file))],
      positiveFiles: [...new Set(positiveHits.map((hit) => hit.file))],
    };
  });
}

async function testSalesAndCopy(browser) {
  for (const required of [
    'sales/产品页.html',
    'sales/面包多上架文案.md',
    'sales/Gumroad-listing-en.md',
    'sales/上架清单.md',
    'sales/自动回复与FAQ.md',
    'sales/assets/sample-warm.jpg',
    'sales/assets/sample-ice.jpg',
    'sales/assets/sample-berry.jpg',
  ]) {
    check('5-上架', `销售文件存在 ${required}`, await exists(path.join(ROOT, required)));
  }
  const checklist = await fs.readFile(path.join(SALES_ROOT, '上架清单.md'), 'utf8');
  check('5-上架', '上架清单列出三个真实 ZIP 文件名', Object.values(ZIP_NAMES).every((name) => checklist.includes(name)), Object.values(ZIP_NAMES).join(', '));
  check('5-上架', '上架清单价格 39.9/129/299 与包一致', ['39.9', '129', '299'].every((price) => checklist.includes(price)));
  const checklistReferenceFiles = [
    'sales/砖块儿上架执行单.md',
    'sales/Gumroad-listing-en.md',
    'sales/自动回复与FAQ.md',
    'sales/assets/sample-warm.jpg',
    'sales/assets/sample-ice.jpg',
    'sales/assets/sample-berry.jpg',
    'sales/assets/cover-starter.png',
    'sales/assets/cover-commercial.png',
    'sales/assets/cover-pro.png',
    'sales/产品页.html',
  ];
  const checklistReferences = [];
  for (const item of checklistReferenceFiles) {
    checklistReferences.push({
      item,
      exists: await exists(path.join(ROOT, item)),
      mentioned: checklist.includes(item) || checklist.includes(path.basename(item)),
    });
  }
  evidence['checklist-references'] = checklistReferences;
  check(
    '5-上架',
    '上架清单引用文件全部存在且被提及',
    checklistReferences.every((reference) => reference.exists && reference.mentioned),
    checklistReferences
      .filter((reference) => !reference.exists || !reference.mentioned)
      .map((reference) => `${reference.item}(exists=${reference.exists},mentioned=${reference.mentioned})`)
      .join(', ')
  );
  check(
    '5-上架',
    '上架清单覆盖面包多与 Gumroad 平台操作及自动发货动作',
    /面包多/.test(checklist) && /Gumroad/.test(checklist) && /自动发货/.test(checklist) && /自动交付/.test(checklist)
  );
  const salesPageHtml = await fs.readFile(path.join(SALES_ROOT, '产品页.html'), 'utf8');
  const landingPageHtml = await fs.readFile(path.join(ROOT, 'landing', 'index.html'), 'utf8');
  const studioPageHtml = await fs.readFile(path.join(ROOT, 'studio', 'index.html'), 'utf8');
  const sellerSourcePlaceholders = {
    sales: countSellerPlaceholders(salesPageHtml),
    landing: countSellerPlaceholders(landingPageHtml),
    studio: countSellerPlaceholders(studioPageHtml),
  };
  evidence['seller-source-placeholders'] = sellerSourcePlaceholders;
  evidence['sales-page-placeholders'] = sellerSourcePlaceholders.sales;
  check(
    '5-上架',
    '产品页/落地页/studio 源文件无旧 CTA 占位符',
    Object.values(sellerSourcePlaceholders).every((count) => count === 0),
    Object.entries(sellerSourcePlaceholders)
      .map(([key, count]) => `${key}=${count}`)
      .join('，')
  );

  const server = await createStaticServer(ROOT, '/');
  servers.push(server);
  const sellerPages = [
    {
      key: 'sales',
      label: '产品页',
      url: `${server.origin}/sales/${encodeURIComponent('产品页.html')}`,
      screenshotPrefix: 'product-qa-sales',
    },
    {
      key: 'landing',
      label: '根落地页',
      url: `${server.origin}/landing/`,
      screenshotPrefix: 'product-qa-landing',
    },
    {
      key: 'studio',
      label: 'studio 展示页',
      url: `${server.origin}/studio/`,
      screenshotPrefix: 'product-qa-studio',
    },
  ];
  const sellerPageInfo = { sales: {}, landing: {}, studio: {} };
  try {
    for (const sellerPage of sellerPages) {
      for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
        const context = await browser.createBrowserContext();
        const page = await context.newPage();
        const tracker = trackPage(page, server.origin);
        await page.setViewport(viewport);
        try {
          await page.goto(sellerPage.url, { waitUntil: 'load', timeout: 60000 });
          const info = await collectSellerPageInfo(page);
          await checkPageBasics(page, tracker, '5-上架', `${sellerPage.label} ${viewportName}`);
          check(
            '5-上架',
            `${sellerPage.label} ${viewportName} 无旧占位符残留`,
            info.placeholderCount === 0,
            `DOM 占位符 ${info.placeholderCount} 处`
          );
          check(
            '5-上架',
            `${sellerPage.label} ${viewportName} 内部锚点均有效`,
            info.internalBroken.length === 0,
            info.internalBroken.join(', ')
          );
          await sleep(900);
          await screenshot(page, `${sellerPage.screenshotPrefix}-${viewportName}.png`);
          sellerPageInfo[sellerPage.key][viewportName] = info;
        } finally {
          await context.close().catch(() => {});
        }
      }
    }
  } finally {
    servers.splice(servers.indexOf(server), 1);
    await new Promise((resolve) => server.server.close(resolve));
  }

  const landingInfo = sellerPageInfo.landing.mobile;
  const landingCards = mapSellerCards(landingInfo.cards);
  const landingLinks = Object.fromEntries(
    Object.entries(EXPECTED_TIERS).map(([tier]) => [tier, landingCards[tier]?.href || ''])
  );
  const landingStoreLink = landingInfo.finalCta;
  const landingLinksValid = Object.fromEntries(
    Object.entries(landingLinks).map(([tier, href]) => [tier, PRODUCT_URL_PATTERN.test(href)])
  );
  check(
    '5-上架',
    '根落地页三档价格与真实商品链接一一对应',
    Object.entries(EXPECTED_TIERS).every(([tier, expected]) => {
      const card = landingCards[tier];
      return Boolean(
        card &&
          card.plan === expected.label &&
          card.price.includes(expected.price) &&
          PRODUCT_URL_PATTERN.test(card.href)
      );
    }) &&
      new Set(Object.values(landingLinks)).size === 3,
    Object.entries(EXPECTED_TIERS)
      .map(([tier, expected]) => {
        const card = landingCards[tier];
        const linkOk = PRODUCT_URL_PATTERN.test(card?.href || '');
        return `${tier}:${card?.plan === expected.label ? '档位匹配' : '档位错误'}/${card?.price?.includes(expected.price) ? '价格匹配' : '价格错误'}/${linkOk ? '链接有效' : '链接错误'}`;
      })
      .join('，')
  );
  check(
    '5-上架',
    '根落地页底部“前往平台购买”指向公开店铺主页',
    STORE_URL_PATTERN.test(landingStoreLink),
    STORE_URL_PATTERN.test(landingStoreLink) ? '砖块儿店铺链接格式有效' : '店铺链接格式错误'
  );

  const studioInfo = sellerPageInfo.studio.mobile;
  const studioCards = mapSellerCards(studioInfo.cards);
  check(
    '5-上架',
    'studio 三档 CTA 与根落地页映射一致',
    Object.keys(EXPECTED_TIERS).every((tier) => studioCards[tier]?.href === landingLinks[tier]) &&
      studioInfo.finalCta === landingStoreLink,
    Object.keys(EXPECTED_TIERS)
      .map((tier) => `${tier}:${studioCards[tier]?.href === landingLinks[tier] ? '一致' : '不一致'}`)
      .join('，')
  );
  check(
    '5-上架',
    '根落地页与 studio 生成器入口解析到 builder 路径',
    [landingInfo, studioInfo].every(
      (info) =>
        info.builderLinks.length > 0 &&
        info.builderLinks.every((link) => /\/builder\/(?:index\.html)?$/i.test(link.resolved))
    ),
    `landing=${landingInfo.builderLinks.length}，studio=${studioInfo.builderLinks.length}`
  );

  const salesInfo = sellerPageInfo.sales.mobile;
  const salesCards = mapSellerCards(salesInfo.cards);
  check(
    '5-上架',
    '产品页三档价格与链接和根落地页一致',
    Object.entries(EXPECTED_TIERS).every(([tier, expected]) => {
      const card = salesCards[tier];
      return Boolean(
        card &&
          card.plan === expected.label &&
          card.price.includes(expected.price) &&
          card.href === landingLinks[tier]
      );
    }),
    Object.entries(EXPECTED_TIERS)
      .map(([tier, expected]) => {
        const card = salesCards[tier];
        return `${tier}:${card?.plan === expected.label ? '档位匹配' : '档位错误'}/${card?.price?.includes(expected.price) ? '价格匹配' : '价格错误'}/${card?.href === landingLinks[tier] ? '链接一致' : '链接不一致'}`;
      })
      .join('，')
  );

  const salesTierCounts = { starter: 0, commercial: 0, pro: 0 };
  for (const link of salesInfo.externalBuyLinks) {
    for (const [tier, expectedUrl] of Object.entries(landingLinks)) {
      if (expectedUrl && link.href === expectedUrl) salesTierCounts[tier] += 1;
    }
  }
  const salesNavTier =
    Object.keys(landingLinks).find((tier) => landingLinks[tier] === salesInfo.navCta) || 'wrong';
  const salesHeroTier =
    Object.keys(landingLinks).find((tier) => landingLinks[tier] === salesInfo.heroCta) || 'wrong';
  const salesFinalTier =
    Object.keys(landingLinks).find((tier) => landingLinks[tier] === salesInfo.finalCta) || 'wrong';
  evidence['sales-cta-mapping'] = {
    navCta: salesNavTier,
    heroCta: salesHeroTier,
    finalCta: salesFinalTier,
    counts: salesTierCounts,
    totalExternal: salesInfo.externalBuyLinks.length,
  };
  check(
    '5-上架',
    '产品页 6 处 CTA 全部指向三档真实商品（每档 2 处）',
    salesInfo.externalBuyLinks.length === 6 &&
      Object.values(salesTierCounts).every((count) => count === 2),
    `总 CTA ${salesInfo.externalBuyLinks.length}，starter=${salesTierCounts.starter}，commercial=${salesTierCounts.commercial}，pro=${salesTierCounts.pro}`
  );
  check(
    '5-上架',
    '产品页导航/首屏/底部 CTA 映射正确',
    salesNavTier === 'commercial' && salesHeroTier === 'starter' && salesFinalTier === 'pro',
    `导航=${salesNavTier === 'commercial' ? '商用版' : '错误'}，首屏=${salesHeroTier === 'starter' ? '模板包' : '错误'}，底部=${salesFinalTier === 'pro' ? '创业版' : '错误'}`
  );
  check(
    '5-上架',
    '上架清单记录三档真实商品链接与无占位状态',
    Object.keys(EXPECTED_TIERS).every((tier) => checklist.includes(landingLinks[tier])) &&
      /已全部替换|无剩余占位符/.test(checklist) &&
      /每档\s*2\s*处/.test(checklist),
    '清单包含三档真实链接与每档 2 处 CTA 映射'
  );

  evidence['seller-pages'] = {
    sales: {
      title: salesInfo.title,
      h1: salesInfo.h1,
      cardCount: salesInfo.cards.length,
      externalCtaCount: salesInfo.externalBuyLinks.length,
      placeholderCount: salesInfo.placeholderCount,
    },
    landing: {
      title: landingInfo.title,
      h1: landingInfo.h1,
      cardCount: landingInfo.cards.length,
      storeLinkValid: STORE_URL_PATTERN.test(landingStoreLink),
      placeholderCount: landingInfo.placeholderCount,
    },
    studio: {
      title: studioInfo.title,
      h1: studioInfo.h1,
      cardCount: studioInfo.cards.length,
      placeholderCount: studioInfo.placeholderCount,
    },
  };

  const publicEndpointResults = [];
  for (const tier of Object.keys(EXPECTED_TIERS)) {
    const expected = EXPECTED_TIERS[tier];
    const targetUrl = landingLinks[tier];
    if (!landingLinksValid[tier]) {
      publicEndpointResults.push({ tier, ok: false, error: 'invalid-url' });
      check('5-上架', `公开商品页 ${tier} 可访问且价格/标题对应`, false, '链接格式不符');
      continue;
    }
    try {
      const response = await fetchTextWithRetry(targetUrl);
      const title = (response.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')
        .replace(/\s+/g, ' ')
        .trim();
      const titleMatched = title.includes(expected.titleToken);
      const priceMatched = response.text.includes(expected.price);
      publicEndpointResults.push({
        tier,
        status: response.status,
        ok: response.ok,
        titleMatched,
        priceMatched,
      });
      check(
        '5-上架',
        `公开商品页 ${tier} 可访问且价格/标题对应`,
        response.ok && titleMatched && priceMatched,
        `HTTP ${response.status}，标题=${titleMatched ? '匹配' : '不匹配'}，价格=${priceMatched ? '匹配' : '不匹配'}`
      );
    } catch (error) {
      const reason = error?.cause?.code || error?.name || 'request failed';
      publicEndpointResults.push({ tier, ok: false, error: reason });
      check('5-上架', `公开商品页 ${tier} 可访问且价格/标题对应`, false, reason);
    }
  }
  if (STORE_URL_PATTERN.test(landingStoreLink)) {
    try {
      const response = await fetchTextWithRetry(landingStoreLink);
      const title = (response.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')
        .replace(/\s+/g, ' ')
        .trim();
      const titleMatched = /砖块儿/.test(title);
      publicEndpointResults.push({ tier: 'store', status: response.status, ok: response.ok, titleMatched });
      check(
        '5-上架',
        '公开店铺主页可访问',
        response.ok && titleMatched,
        `HTTP ${response.status}，标题=${titleMatched ? '匹配' : '不匹配'}`
      );
    } catch (error) {
      const reason = error?.cause?.code || error?.name || 'request failed';
      publicEndpointResults.push({ tier: 'store', ok: false, error: reason });
      check('5-上架', '公开店铺主页可访问', false, reason);
    }
  } else {
    publicEndpointResults.push({ tier: 'store', ok: false, error: 'invalid-url' });
    check('5-上架', '公开店铺主页可访问', false, '店铺链接格式错误');
  }
  evidence['public-endpoints'] = publicEndpointResults;

  const salesScan = await scanCopyTerms(SALES_ROOT);
  const marketingScan = await scanCopyTerms(MARKETING_ROOT);
  evidence['copy-scan'] = {
    salesScan: {
      files: salesScan.files,
      hits: salesScan.hits.length,
      hitFiles: salesScan.hitFiles,
      positive: salesScan.positiveHits,
      samples: salesScan.hits.slice(0, 30),
    },
    marketingScan: {
      files: marketingScan.files,
      hits: marketingScan.hits.length,
      hitFiles: marketingScan.hitFiles,
      positive: marketingScan.positiveHits,
      samples: marketingScan.hits.slice(0, 30),
    },
  };
  check('4-文案', 'sales 无正向违禁承诺（全文禁用词仅出现在否定/边界语境）', salesScan.positiveHits.length === 0, `字面命中 ${salesScan.hits.length} 处，正向命中 ${salesScan.positiveHits.length} 处`);
  check('4-文案', 'marketing/product 无违禁承诺词', marketingScan.hits.length === 0, `字面命中 ${marketingScan.hits.length} 处`);

  const listingCopy = await fs.readFile(path.join(SALES_ROOT, '面包多上架文案.md'), 'utf8');
  const gumroad = await fs.readFile(path.join(SALES_ROOT, 'Gumroad-listing-en.md'), 'utf8');
  const faq = await fs.readFile(path.join(SALES_ROOT, '自动回复与FAQ.md'), 'utf8');
  check('4-文案', '面包多/Gumroad/自动回复三档价格一致', ['39.9', '129', '299'].every((price) => listingCopy.includes(price) && gumroad.includes(price) && faq.includes(price)));
  check('4-文案', '销售文案明确不自动出链接/不自动托管/不承诺收益', /不会自动生成公开链接|不会自动出链接|不自动托管/.test(listingCopy + gumroad + faq));
  check('4-文案', '销售文案准确区分模板包不含生成器', /模板包.*不含.*生成器|模板包.*no.*generator|不含可视化生成器/.test(listingCopy + gumroad + faq));
  check(
    '4-文案',
    '面包多上架文案三档包含物与真实包一致',
    /模板包\s*¥39\.9/.test(listingCopy) &&
      /不含：可视化生成器/.test(listingCopy) &&
      /商用版\s*¥129/.test(listingCopy) &&
      /可视化生成器：/.test(listingCopy) &&
      /落地页/.test(listingCopy) &&
      /创业版\s*¥299/.test(listingCopy) &&
      /7 天内容包/.test(listingCopy) &&
      /一年版本更新/.test(listingCopy)
  );
  check(
    '4-文案',
    'Gumroad 英文三档包含物与真实包一致',
    /Starter Template Pack — ¥39\.9/.test(gumroad) &&
      /Not included: visual generator/.test(gumroad) &&
      /Commercial Edition — ¥129/.test(gumroad) &&
      /Browser-based visual generator:/.test(gumroad) &&
      /Landing page/.test(gumroad) &&
      /Pro Edition — ¥299/.test(gumroad) &&
      /7-day content pack/.test(gumroad) &&
      /One year of version updates/.test(gumroad)
  );

  const marketingD5 = await fs.readFile(path.join(MARKETING_ROOT, '7条短视频脚本.md'), 'utf8');
  const marketingPlan = await fs.readFile(path.join(MARKETING_ROOT, '7天发布计划.md'), 'utf8');
  const marketingComments = await fs.readFile(path.join(MARKETING_ROOT, '评论区置顶与自动回复.md'), 'utf8');
  const marketingCaptions = await fs.readFile(path.join(MARKETING_ROOT, '文案与标签.md'), 'utf8');
  const marketingCover = await fs.readFile(path.join(MARKETING_ROOT, '封面文案.md'), 'utf8');
  const fiveTwentyFiles = {
    '7条短视频脚本.md': marketingD5,
    '7天发布计划.md': marketingPlan,
    '评论区置顶与自动回复.md': marketingComments,
    '文案与标签.md': marketingCaptions,
    '封面文案.md': marketingCover,
  };
  const fiveTwentyMarketing = Object.fromEntries(
    Object.entries(fiveTwentyFiles)
      .map(([name, text]) => [name, findFiveTwentySkuHits(text)])
      .filter(([, hits]) => hits.length > 0)
  );
  evidence['five-twenty-marketing'] = fiveTwentyMarketing;
  check(
    '4-文案',
    '营销文案不把 5.20 描述为可购买的单份 SKU',
    Object.keys(fiveTwentyMarketing).length === 0,
    Object.keys(fiveTwentyMarketing).join('、') || '未把 5.20 写成售卖档位'
  );

  const script30 = await fs.readFile(path.join(MARKETING_ROOT, '30秒演示视频脚本.md'), 'utf8');
  const script7 = await fs.readFile(path.join(MARKETING_ROOT, '7条短视频脚本.md'), 'utf8');
  const storyboardResultCopy =
    /结果弹层[^\n|]{0,40}显示文件大小和「送给/.test(script30) &&
    /结果弹层显示文件大小和「送给/.test(script7);
  const storyboardClaimsFilename = /显示保存的文件名|显示下载的 `?\.html`? 文件名/.test(script30 + script7);
  check(
    '4-文案',
    '分镜结果弹层描述与实际界面一致（文件大小+送给称呼，不声称文件名）',
    storyboardResultCopy && !storyboardClaimsFilename,
    `描述匹配=${storyboardResultCopy}，仍声称文件名=${storyboardClaimsFilename}`
  );

  const builderHtml = await fs.readFile(path.join(ROOT, 'builder', 'index.html'), 'utf8');
  const actualUiTokens = ['添加照片', '预览效果', '暖金', '冰蓝', '莓果'];
  check(
    '4-文案',
    '短视频分镜引用的核心界面元素真实存在',
    actualUiTokens.every((token) => builderHtml.includes(token)) &&
      /添加照片/.test(script30 + script7) &&
      /预览效果/.test(script30 + script7) &&
      /单个 HTML|单文件 HTML/.test(script30 + script7)
  );
  check(
    '4-文案',
    '营销文案不承诺未实现的自动发布/自动部署能力',
    findPositiveTerms(
      script30 + script7 + marketingPlan + marketingComments + marketingCaptions,
      ['一键发布', '立即上线', '自动部署上线', '自动生成分享链接', '已生成链接']
    ).length === 0,
    findPositiveTerms(
      script30 + script7 + marketingPlan + marketingComments + marketingCaptions,
      ['一键发布', '立即上线', '自动部署上线', '自动生成分享链接', '已生成链接']
    )
      .slice(0, 3)
      .map((hit) => hit.snippet)
      .join('；')
  );
}

async function verifyManifest() {
  const manifestPath = path.join(DIST_ROOT, 'build-manifest.json');
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  for (const product of manifest.products) {
    const zipPath = path.join(DIST_ROOT, product.zipName);
    const buffer = await fs.readFile(zipPath);
    const hash = sha256(buffer);
    check('1-结构', `${product.tier} manifest SHA256 与实际 ZIP 一致`, hash === product.sha256, `${hash} / ${product.sha256}`);
  }
}

async function main() {
  await fs.mkdir(SHOTS_DIR, { recursive: true });
  const startedAt = new Date().toISOString();
  const tempParent = await fs.mkdtemp(path.join(os.tmpdir(), 'xd-product-independent-qa-'));
  tempRoots.push(tempParent);
  let browser;
  let starterInfo;
  let commercialInfo;
  const tierDirs = new Map();
  try {
    check('0-环境', 'Chrome 可执行文件存在', await exists(CHROME), CHROME);
    const nodeModules = path.join(ROOT, 'node_modules');
    check('0-环境', 'puppeteer-core 已安装', await exists(path.join(nodeModules, 'puppeteer-core')));
    await verifyManifest();

    browser = await puppeteer.launch({
      executablePath: CHROME,
      headless: true,
      args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
    });

    for (const tier of ['starter', 'commercial', 'pro']) {
      console.log(`\n[${tier}] 解压与扫描`);
      const zipPath = path.join(DIST_ROOT, ZIP_NAMES[tier]);
      const zipStat = await fs.stat(zipPath).catch(() => null);
      check('1-结构', `${tier} ZIP 存在且非空`, Boolean(zipStat && zipStat.size > 0), zipStat ? `${zipStat.size} bytes` : 'missing');
      if (!zipStat) continue;
      const base = await fs.mkdtemp(path.join(tempParent, `${tier}-`));
      const dir = path.join(base, 'repo');
      await fs.mkdir(dir, { recursive: true });
      extractZip(zipPath, dir);
      const filesInfo = await scanExtractedPackage(tier, dir);
      await verifyStructure(tier, dir, filesInfo);
      const info = { tier, base, dir, zipPath, zipStat, filesInfo };
      tierDirs.set(tier, info);
      if (tier === 'starter') {
        starterInfo = info;
        console.log(`\n[${tier}] file:// 运行验证`);
        await testStarterRuntime(dir, browser, base);
      } else {
        if (tier === 'commercial') commercialInfo = info;
        console.log(`\n[${tier}] 子路径部署与生成器验证`);
        await testBuilderTier(tier, dir, browser, base);
        if (tier === 'commercial') {
          console.log('\n[commercial] 临时副本重新构建');
          await testCommercialBuild(dir);
        }
      }
    }

    if (commercialInfo && tierDirs.has('pro')) {
      await testProExtras(tierDirs.get('pro').dir, commercialInfo.filesInfo.paths);
    } else {
      check('1-结构', 'pro 包已解压并与 commercial 对照', false);
    }

    console.log('\n[sales] 产品页与文案一致性');
    await testSalesAndCopy(browser);
  } catch (error) {
    check('0-环境', '验收脚本未发生未捕获异常', false, error.stack || error.message);
    runtimeErrors.push(error.stack || error.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const server of servers.splice(0)) {
      await new Promise((resolve) => server.server.close(resolve));
    }
    for (const tempRoot of tempRoots) {
      await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
    }
  }

  const cleanupChecks = [];
  for (const tempRoot of tempRoots) {
    cleanupChecks.push({ path: tempRoot, removed: !(await exists(tempRoot)) });
  }
  check('6-清理', '全部测试临时目录已清理', cleanupChecks.every((item) => item.removed), cleanupChecks.map((item) => `${path.basename(item.path)}=${item.removed}`).join(', '));

  const failed = checks.filter((item) => !item.pass);
  const summary = {
    startedAt,
    finishedAt: new Date().toISOString(),
    total: checks.length,
    passed: checks.length - failed.length,
    failed: failed.length,
    failedChecks: failed.map((item) => `[${item.category}] ${item.id} :: ${item.detail}`),
    screenshots,
    scans: scans.map((scan) => ({
      tier: scan.tier,
      files: scan.files,
      privacyHits: scan.privacyHits.length,
      forbiddenPaths: scan.forbiddenPaths.length,
      qrFiles: scan.qrFiles.length,
    })),
    runtimeErrors,
    evidence,
    cleanupChecks,
  };
  console.log('\n=== ACCEPTANCE SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));
  if (failed.length) process.exitCode = 1;
}

await main();
