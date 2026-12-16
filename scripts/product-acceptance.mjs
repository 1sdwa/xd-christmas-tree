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
const SHOTS_DIR = path.join(ROOT, 'shots');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const TIERS = Object.freeze([
  {
    key: 'classic',
    label: '经典版',
    zipName: 'xd-tree-classic.zip',
    maxPhotos: 6,
    layoutEditor: false,
  },
  {
    key: 'upgrade',
    label: '升级版',
    zipName: 'xd-tree-upgrade.zip',
    maxPhotos: 24,
    layoutEditor: true,
  },
]);

const EXPECTED_FILES = [
  'README-买家版.md',
  'builder/index.html',
  'builder/pay.config.json',
  'docs/部署教程.md',
  'docs/常见问题.md',
  'docs/授权说明.md',
  'docs/自定义指南.md',
  'index.html',
];

const BANNED_PATTERN =
  /小邓|1sdwa|小青|wxid_|ghp_|github_pat_|sk-[A-Za-z0-9]{12,}|5\.20|39\.9|¥\s*(?:129|299)|(?:129|299)\s*元|模板包|商用版|创业版|加微信|专属链接|自动出链接|自动托管|发回给店主|生成链接|orders\/|shots\/|qa\//i;
const DATA_URL_PATTERN =
  /data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*,(?:[a-z0-9+/=%._~-]+)/gi;
const FORBIDDEN_SEGMENTS = new Set([
  '.git',
  'node_modules',
  'orders',
  'shots',
  'qa',
  'dist',
  'studio',
  'landing',
  'marketing',
  'sales',
]);
const QR_LIKE_NAME =
  /^(?:pay-(?:wechat|alipay)|wechat-qr|wechat|alipay|qr(?:code)?)\.(?:png|jpe?g|webp|gif)$/i;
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
const MOBILE_VIEWPORT = {
  width: 393,
  height: 852,
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
};
const TINY_PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1QAAAABJRU5ErkJggg==';
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

const checks = [];
const screenshots = [];
const scans = [];
const packages = [];
const runtimeErrors = [];
const tempRoots = [];
const evidence = {};

function check(category, id, pass, detail = '') {
  const item = { category, id, pass: Boolean(pass), detail: String(detail || '') };
  checks.push(item);
  console.log(`${item.pass ? 'PASS' : 'FAIL'} [${category}] ${id}${item.detail ? ` :: ${item.detail}` : ''}`);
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

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function psQuote(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function extractZip(zipPath, destination) {
  const tarResult = spawnSync('tar', ['-xf', zipPath, '-C', destination], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 90000,
  });
  if (!tarResult.error && tarResult.status === 0) return;
  const command = [
    "$ErrorActionPreference = 'Stop'",
    `Expand-Archive -LiteralPath ${psQuote(zipPath)} -DestinationPath ${psQuote(destination)} -Force`,
  ].join('; ');
  const encoded = Buffer.from(command, 'utf16le').toString('base64');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-EncodedCommand', encoded], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 120000,
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `解压失败：${zipPath}\n${tarResult.stderr || tarResult.stdout || ''}\n${result.stderr || result.stdout || ''}`
    );
  }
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

function isTextFile(filePath) {
  const base = path.basename(filePath);
  if (base === '.nojekyll' || base === 'LICENSE' || base === 'LICENSE.txt') return true;
  return TEXT_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function findBanned(text) {
  const sanitized = text.replace(DATA_URL_PATTERN, 'data:[embedded]');
  return sanitized.match(BANNED_PATTERN)?.[0] || '';
}

function extractGiftConfig(html) {
  const match = html.match(
    /<script[^>]*\bid=["']gift-config["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function injectGiftConfig(html, config) {
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  const tag = /<script\b[^>]*\bid=["']gift-config["'][^>]*>[\s\S]*?<\/script>/i;
  if (!tag.test(html)) throw new Error('单文件缺少 gift-config 配置入口');
  return html.replace(tag, () => `<script id="gift-config" type="application/json">${json}</script>`);
}

function trackPage(page) {
  const errors = [];
  const failed = [];
  const external = [];
  const responses = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('request', (request) => {
    const url = request.url();
    if (!/^(?:file:|data:|blob:|about:|http:\/\/127\.0\.0\.1)/i.test(url)) external.push(url);
  });
  page.on('requestfailed', (request) => {
    const url = request.url();
    if (/^(?:file:|data:|blob:|about:|http:\/\/127\.0\.0\.1)/i.test(url)) {
      failed.push(`failed ${url}`);
    }
  });
  page.on('response', (response) => {
    responses.push({ status: response.status(), url: response.url() });
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  return {
    errors,
    failed,
    external,
    responses,
    clear() {
      errors.length = 0;
      failed.length = 0;
      external.length = 0;
      responses.length = 0;
    },
  };
}

async function createPage(browser, viewport = MOBILE_VIEWPORT) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await page.evaluateOnNewDocument(() => {
    try {
      Object.defineProperty(navigator, 'canShare', {
        value: undefined,
        configurable: true,
      });
    } catch {
      /* ignore */
    }
  });
  return { page, tracker: trackPage(page) };
}

async function waitForStableCanvas(page, timeout = 90000) {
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

async function makePhotos(page, dir, count, prefix) {
  const dataUrls = await page.evaluate((amount) => {
    const results = [];
    for (let index = 0; index < amount; index += 1) {
      const hue = (index * 53 + 15) % 360;
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const context = canvas.getContext('2d');
      const gradient = context.createLinearGradient(0, 0, 640, 480);
      gradient.addColorStop(0, `hsl(${hue} 70% 64%)`);
      gradient.addColorStop(1, `hsl(${(hue + 32) % 360} 56% 28%)`);
      context.fillStyle = gradient;
      context.fillRect(0, 0, 640, 480);
      context.fillStyle = 'rgba(255,255,255,0.92)';
      context.font = 'bold 96px sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(index + 1).padStart(2, '0'), 320, 240);
      results.push(canvas.toDataURL('image/png'));
    }
    return results;
  }, count);
  const files = [];
  for (let index = 0; index < dataUrls.length; index += 1) {
    const file = path.join(dir, `${prefix}-${String(index + 1).padStart(2, '0')}.png`);
    await fs.writeFile(file, Buffer.from(dataUrls[index].split(',')[1], 'base64'));
    files.push(file);
  }
  return files;
}

async function waitForNewHtml(dir, before, timeout = 90000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const names = await fs.readdir(dir).catch(() => []);
    for (const name of names.filter((item) => item.endsWith('.html') && !before.has(item))) {
      const full = path.join(dir, name);
      const stat = await fs.stat(full).catch(() => null);
      if (stat && stat.size > 0) {
        await sleep(300);
        const next = await fs.stat(full).catch(() => null);
        if (next && next.size === stat.size) return full;
      }
    }
    await sleep(300);
  }
  throw new Error('等待成品 HTML 下载超时');
}

async function waitForDownload(dir, extension, timeout = 45000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const names = (await fs.readdir(dir).catch(() => [])).filter((name) =>
      name.toLowerCase().endsWith(extension)
    );
    for (const name of names) {
      const full = path.join(dir, name);
      const stat = await fs.stat(full).catch(() => null);
      if (stat && stat.size > 0) {
        await sleep(250);
        const next = await fs.stat(full).catch(() => null);
        if (next && next.size === stat.size) return { path: full, name, size: stat.size };
      }
    }
    await sleep(250);
  }
  throw new Error(`等待下载 .${extension} 超时`);
}

async function screenshot(page, fileName) {
  const target = path.join(SHOTS_DIR, fileName);
  await page.screenshot({ path: target });
  screenshots.push(target);
}

function countBands(heights) {
  return heights.reduce(
    (bands, value) => {
      if (value < 34) bands.low += 1;
      else if (value > 67) bands.high += 1;
      else bands.mid += 1;
      return bands;
    },
    { low: 0, mid: 0, high: 0 }
  );
}

function startStaticServer(dir) {
  const root = path.resolve(dir);
  return new Promise((resolve, reject) => {
    const sockets = new Set();
    const server = http.createServer(async (request, response) => {
      try {
        const url = new URL(request.url, 'http://127.0.0.1');
        const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
        let target = path.resolve(root, relative);
        if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
          response.writeHead(403);
          response.end('forbidden');
          return;
        }
        let stat = await fs.stat(target).catch(() => null);
        if (stat && stat.isDirectory()) {
          target = path.join(target, 'index.html');
          stat = await fs.stat(target).catch(() => null);
        }
        if (!stat || !stat.isFile()) {
          response.writeHead(404);
          response.end('not found');
          return;
        }
        const body = await fs.readFile(target);
        response.writeHead(200, {
          'Content-Type': MIME_TYPES[path.extname(target).toLowerCase()] || 'application/octet-stream',
        });
        response.end(body);
      } catch (error) {
        response.writeHead(500);
        response.end(String(error));
      }
    });
    server.on('connection', (socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        port: address.port,
        close: () =>
          new Promise((done) => {
            for (const socket of sockets) socket.destroy();
            server.closeAllConnections?.();
            server.close(() => done());
          }),
      });
    });
  });
}

async function verifyManifest() {
  let manifest = null;
  try {
    manifest = JSON.parse(await fs.readFile(path.join(DIST_ROOT, 'build-manifest.json'), 'utf8'));
  } catch {
    manifest = null;
  }
  check('0-环境', 'build-manifest.json 存在且可解析', Boolean(manifest));
  check(
    '0-环境',
    'manifest 产品线为 two-tier-zero-fixed-cost',
    manifest?.productLine === 'two-tier-zero-fixed-cost',
    manifest?.productLine
  );
  const tiers = (manifest?.tiers || []).map((item) => item.key).join(',');
  check('0-环境', 'manifest 仅含 classic/upgrade 两档', tiers === 'classic,upgrade', tiers);
  const distEntries = (await fs.readdir(DIST_ROOT)).filter(
    (name) => name !== 'test-report.json' && name !== 'acceptance-report.json'
  );
  for (const stale of ['xd-tree-starter.zip', 'xd-tree-commercial.zip', 'xd-tree-pro.zip']) {
    check('0-环境', `旧三档产物已清退：${stale}`, !distEntries.includes(stale));
  }
  for (const tier of TIERS) {
    const product = manifest?.products?.find((item) => item.tier === tier.key);
    const zipPath = path.join(DIST_ROOT, tier.zipName);
    const zipStat = await fs.stat(zipPath).catch(() => null);
    check('1-结构', `${tier.key} ZIP 存在且非空`, Boolean(zipStat && zipStat.size > 0), zipStat ? `${zipStat.size} bytes` : 'missing');
    if (!zipStat || !product) continue;
    const buffer = await fs.readFile(zipPath);
    const hash = sha256(buffer);
    check('1-结构', `${tier.key} ZIP SHA256 与 manifest 一致`, hash === product.sha256, hash);
    check('1-结构', `${tier.key} ZIP 体积与 manifest 一致`, buffer.length === product.zipBytes, String(buffer.length));
    check('1-结构', `${tier.key} manifest 文件数正确`, product.fileCount === EXPECTED_FILES.length, String(product.fileCount));
  }
}

async function scanTier(tier, dir) {
  const files = await listFiles(dir);
  const relative = files.map((file) => file.relative).sort();
  const summary = {
    tier: tier.key,
    files: files.length,
    banned: [],
    forbidden: [],
    qrFiles: [],
  };
  check(
    '1-结构',
    `${tier.key} 包内文件清单精确匹配 8 个文件`,
    [...relative].sort().join('\n') === [...EXPECTED_FILES].sort().join('\n'),
    relative.join(', ')
  );
  for (const file of files) {
    const segments = file.relative.split('/');
    for (let index = 0; index < segments.length - 1; index += 1) {
      if (FORBIDDEN_SEGMENTS.has(segments[index].toLowerCase())) summary.forbidden.push(file.relative);
    }
    if (QR_LIKE_NAME.test(path.basename(file.relative))) summary.qrFiles.push(file.relative);
    const buffer = await fs.readFile(file.full);
    if (isTextFile(file.full)) {
      const hit = findBanned(buffer.toString('utf8'));
      if (hit) summary.banned.push({ file: file.relative, term: hit });
    } else {
      for (const term of ['小邓', '1sdwa', '小青']) {
        if (
          buffer.includes(Buffer.from(term, 'utf8')) ||
          buffer.includes(Buffer.from(term, 'utf16le'))
        ) {
          summary.banned.push({ file: file.relative, term });
          break;
        }
      }
    }
  }
  scans.push({ ...summary, status: summary.banned.length || summary.forbidden.length || summary.qrFiles.length ? 'fail' : 'pass' });
  check('2-扫描', `${tier.key} 无个人标识/旧三档/旧口径/5.20 命中`, summary.banned.length === 0, JSON.stringify(summary.banned.slice(0, 3)));
  check('2-扫描', `${tier.key} 无敏感/旧目录`, summary.forbidden.length === 0, summary.forbidden.join(', '));
  check('2-扫描', `${tier.key} 无收款码图片`, summary.qrFiles.length === 0, summary.qrFiles.join(', '));

  const indexHtml = await fs.readFile(path.join(dir, 'index.html'), 'utf8');
  const config = extractGiftConfig(indexHtml);
  check(
    '1-结构',
    `${tier.key} 单文件默认文案完全中性`,
    config?.recipient === '最特别的你' &&
      config?.title === '献给最特别的你' &&
      config?.subtitle === '愿这棵树，替我把祝福慢慢说给你听' &&
      config?.message === '圣诞快乐。' &&
      config?.signature === 'To 最特别的你' &&
      config?.fileName === '给最特别的你' &&
      config?.intro === true &&
      Array.isArray(config?.photos) &&
      config.photos.length === 0,
    JSON.stringify(config)
  );
  check('1-结构', `${tier.key} 单文件为独立模式且无外链`, indexHtml.includes('window.__GIFT_STANDALONE__=true') && !/<\/?(?:script|link)[^>]*(?:src|href)=["']https?:/i.test(indexHtml));
  if (tier.key === 'classic') {
    check('1-结构', 'classic 单文件强制照片自动单排', indexHtml.includes('angle:null,height:null'));
  } else {
    check('1-结构', 'upgrade 单文件保留手动照片位置', !indexHtml.includes('angle:null,height:null'));
  }

  const builderHtml = await fs.readFile(path.join(dir, 'builder', 'index.html'), 'utf8');
  const payConfig = JSON.parse(await fs.readFile(path.join(dir, 'builder', 'pay.config.json'), 'utf8'));
  const embeddedMatch = builderHtml.match(/<script[^>]*\bid=["']gift-pay-config["'][^>]*>([\s\S]*?)<\/script>/i);
  let embeddedPay = null;
  try {
    embeddedPay = JSON.parse(embeddedMatch?.[1] || 'null');
  } catch {
    embeddedPay = null;
  }
  check('1-结构', `${tier.key} 离线生成器内嵌模板`, builderHtml.includes('id="gift-template"') && builderHtml.includes('id="gift-pay-config"'));
  check(
    '1-结构',
    `${tier.key} 离线支付层默认关闭并解锁`,
    embeddedPay?.enabled === false &&
      embeddedPay?.unlocked === true &&
      Number(embeddedPay?.price) === 0 &&
      payConfig.enabled === false &&
      payConfig.unlocked === true &&
      Number(payConfig.price) === 0 &&
      payConfig.wechatQr === '' &&
      payConfig.alipayQr === '',
    JSON.stringify(payConfig)
  );
  check('1-结构', `${tier.key} 生成按钮无价格`, /id="btn-generate-label">生成圣诞树</.test(builderHtml) && !/5\.20/.test(builderHtml));
  check('1-结构', `${tier.key} 离线生成器无外链资源`, !/(?:src|href)=["']https?:\/\//i.test(builderHtml));
  check(
    '1-结构',
    `${tier.key} 生成器结果/隐私文案为自助下载`,
    builderHtml.includes('文件已开始下载，可自行部署或发给对方。') &&
      builderHtml.includes('所有内容只在这台设备上生成。生成后可直接下载单文件 HTML，可自行部署或发给对方。') &&
      !builderHtml.includes('发回给店主') &&
      !builderHtml.includes('生成链接')
  );
  if (tier.key === 'classic') {
    check('1-结构', 'classic 生成器上限 6 张并隐藏位置编辑器', builderHtml.includes('const MAX_PHOTOS = 6;') && builderHtml.includes('#photo-layout { display: none !important; }') && !builderHtml.includes('angle: Math.round(clampNumber(photo.angle, -90, 90))'));
  } else {
    check('1-结构', 'upgrade 生成器上限 24 张并保留位置编辑', builderHtml.includes('const MAX_PHOTOS = 24;') && !builderHtml.includes('#photo-layout { display: none !important; }') && builderHtml.includes('angle: Math.round(clampNumber(photo.angle, -90, 90))'));
  }

  const readme = await fs.readFile(path.join(dir, 'README-买家版.md'), 'utf8');
  const guide = await fs.readFile(path.join(dir, 'docs', '自定义指南.md'), 'utf8');
  const faq = await fs.readFile(path.join(dir, 'docs', '常见问题.md'), 'utf8');
  const deploy = await fs.readFile(path.join(dir, 'docs', '部署教程.md'), 'utf8');
  const license = await fs.readFile(path.join(dir, 'docs', '授权说明.md'), 'utf8');
  const limitText = tier.key === 'classic' ? '最多 6 张' : '最多 24 张';
  check('1-结构', `${tier.key} 文档说明${limitText}与离线使用`, readme.includes(limitText) && readme.includes('双击') && guide.includes(limitText) && faq.includes(limitText));
  check('1-结构', `${tier.key} 文档说明不会二次付款`, /不会[^。\n]*付款|默认[^。\n]*关闭[^。\n]*支付/.test(readme + faq) && !/5\.20|39\.9|¥\s*(?:129|299)/.test(readme + faq));
  check('1-结构', `${tier.key} 部署教程覆盖三大免费平台`, ['GitHub Pages', 'EdgeOne Pages', 'Cloudflare Pages'].every((item) => deploy.includes(item)));
  check('1-结构', `${tier.key} 授权为个人使用且禁止转售`, license.includes('个人使用授权') && license.includes('不得') && license.includes('转售'));
  evidence[`files-${tier.key}`] = relative;
}

async function acceptSingleFile(tier, dir, browser, tempDir) {
  const { page, tracker } = await createPage(browser);
  try {
    const indexPath = path.join(dir, 'index.html');
    const url = `${pathToFileURL(indexPath).href}?quality=low&debug=1`;
    await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    await page.evaluate(() => {
      try {
        localStorage.clear();
      } catch {
        /* ignore */
      }
    });
    await page.reload({ waitUntil: 'load', timeout: 90000 });
    await page.waitForSelector('#intro', { timeout: 30000 });
    await page.waitForFunction(() => Boolean(window.__treeDebug?.config), { timeout: 30000, polling: 200 });
    const introState = await page.evaluate(() => ({
      title: document.title,
      h1: document.querySelector('h1')?.textContent?.trim() || '',
      intro: Boolean(document.querySelector('#intro') && getComputedStyle(document.querySelector('#intro')).display !== 'none'),
      recipient: window.__treeDebug?.config?.recipient || '',
    }));
    check('3-单文件', `${tier.key} file:// 标题/H1 中立`, introState.title === '献给最特别的你' && introState.h1 === '献给最特别的你', `${introState.title} / ${introState.h1}`);
    check('3-单文件', `${tier.key} file:// 首次打开出现拆礼物开场`, introState.intro && introState.recipient === '最特别的你');
    if (tier.key === 'classic') await screenshot(page, 'product-qa-classic-intro.png');

    await page.evaluate(() => {
      const intro = document.querySelector('#intro');
      if (intro) intro.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
    });
    await waitForStableCanvas(page, 90000);
    const stored = await page.evaluate(() =>
      Object.keys(localStorage).some(
        (key) => key.startsWith('xd-tree-first-open-v1') && localStorage.getItem(key) === '1'
      )
    );
    check('3-单文件', `${tier.key} 开场状态写入 localStorage`, stored);

    await page.reload({ waitUntil: 'load', timeout: 90000 });
    await waitForStableCanvas(page, 90000);
    const second = await page.evaluate(() => {
      const canvas = document.querySelector('#scene') || document.querySelector('canvas');
      return {
        intro: Boolean(document.querySelector('#intro')),
        width: canvas?.width || 0,
        height: canvas?.height || 0,
      };
    });
    check('3-单文件', `${tier.key} 二次打开跳过开场且 canvas 正常`, !second.intro && second.width > 100 && second.height > 100, `${second.width}x${second.height}`);
    check('3-单文件', `${tier.key} 单文件无控制台错误`, tracker.errors.length === 0, tracker.errors.slice(0, 3).join('；'));
    check('3-单文件', `${tier.key} 单文件无失败资源/无外部请求`, tracker.failed.length === 0 && tracker.external.length === 0, [...tracker.failed, ...tracker.external].slice(0, 3).join('；'));
    runtimeErrors.push(...tracker.errors, ...tracker.failed, ...tracker.external);
    tracker.clear();

    const fog = [];
    for (let step = 0; step < 3; step += 1) {
      await page.click('#btn-theme');
      await sleep(180);
      fog.push(await page.evaluate(() => window.__treeDebug?.scene?.fog?.color?.getHexString?.() || ''));
    }
    check('3-单文件', `${tier.key} 三主题循环切换正常`, fog.join(',') === '02060c,07040b,04090f', fog.join('→'));
    const soundBefore = await page.$eval('#btn-sound', (element) => element.getAttribute('aria-pressed'));
    await page.click('#btn-sound');
    await sleep(120);
    const soundAfter = await page.$eval('#btn-sound', (element) => element.getAttribute('aria-pressed'));
    check('3-单文件', `${tier.key} 音乐开关可切换`, soundBefore !== soundAfter);

    const downloadDir = path.join(tempDir, `card-${tier.key}`);
    await fs.mkdir(downloadDir, { recursive: true });
    const client = await page.createCDPSession();
    await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
    await page.click('#btn-card');
    const card = await waitForDownload(downloadDir, '.png', 45000);
    const cardBuffer = await fs.readFile(card.path);
    check(
      '3-单文件',
      `${tier.key} 贺卡导出为中性文件名且 PNG 有效`,
      card.name === '给最特别的你.png' &&
        cardBuffer.length > 10000 &&
        cardBuffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
      `${card.name}, ${cardBuffer.length} bytes`
    );
    await screenshot(page, `product-qa-${tier.key}-home.png`);
  } finally {
    await page.close().catch(() => {});
  }
}

async function acceptBuilderFlow(tier, dir, browser, tempDir) {
  const { page, tracker } = await createPage(browser);
  const workDir = path.join(tempDir, `builder-${tier.key}`);
  const photosDir = path.join(workDir, 'photos');
  const downloadDir = path.join(workDir, 'downloads');
  await fs.mkdir(photosDir, { recursive: true });
  await fs.mkdir(downloadDir, { recursive: true });
  try {
    const builderPath = path.join(dir, 'builder', 'index.html');
    await page.goto(pathToFileURL(builderPath).href, { waitUntil: 'load', timeout: 60000 });
    await page.evaluate(() => {
      try {
        localStorage.clear();
      } catch {
        /* ignore */
      }
    });
    await page.reload({ waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#builder-form', { timeout: 15000 });
    await page.waitForFunction(
      () => document.querySelector('#btn-generate-label')?.textContent?.trim() === '生成圣诞树',
      { timeout: 15000, polling: 100 }
    );
    const initial = await page.evaluate(() => {
      const layout = document.querySelector('#photo-layout');
      return {
        label: document.querySelector('#btn-generate-label')?.textContent?.trim() || '',
        payHidden: document.querySelector('#pay')?.hidden === true,
        text: document.body.innerText,
        layoutDisplay: layout ? getComputedStyle(layout).display : 'missing',
        resources: [...document.querySelectorAll('script[src], link[href]')].map(
          (node) => node.getAttribute('src') || node.getAttribute('href') || ''
        ),
      };
    });
    check('4-生成器', `${tier.key} file:// 直接打开生成器并显示“生成圣诞树”`, initial.label === '生成圣诞树' && initial.payHidden);
    check('4-生成器', `${tier.key} 初始无价格/无 5.20/无外链`, !/5\.20/.test(initial.text) && !/¥\s*\d/.test(initial.text) && initial.resources.every((url) => !/^https?:/i.test(url)));
    if (tier.key === 'classic') {
      check('4-生成器', 'classic 初始位置编辑器隐藏', initial.layoutDisplay === 'none');
    }

    await setInput(page, '#recipient', '测试收礼人');
    const autoTitle = await page.$eval('#title', (element) => element.value);
    check('4-生成器', `${tier.key} 称呼自动生成标题`, autoTitle === '献给测试收礼人的圣诞树', autoTitle);
    await setInput(page, '#title', '献给测试收礼人的圣诞树');
    await setInput(page, '#subtitle', '这是一棵测试树');
    await setInput(page, '#message', '圣诞快乐，测试收礼人。');
    await setInput(page, '#signature', 'To 测试收礼人');
    await page.click('.theme[data-theme="2"]');

    const upload = await page.$('#photo-input');
    if (tier.key === 'classic') {
      const photos = await makePhotos(page, photosDir, 7, 'classic');
      await upload.uploadFile(...photos);
      await page.waitForFunction(() => document.querySelectorAll('.photo').length === 6, { timeout: 120000, polling: 250 });
      const state = await page.evaluate(() => ({
        tiles: document.querySelectorAll('.photo').length,
        hint: document.querySelector('#photo-hint')?.textContent?.trim() || '',
        addDisabled: document.querySelector('#photo-add')?.disabled === true,
        layoutDisplay: getComputedStyle(document.querySelector('#photo-layout')).display,
        visiblePins: [...document.querySelectorAll('.photo-pin')].filter((pin) => pin.getClientRects().length > 0).length,
      }));
      check('4-生成器', 'classic 上传 7 张只保留 6 张', state.tiles === 6 && state.hint.includes('已放满 6 张') && state.addDisabled, JSON.stringify(state));
      check('4-生成器', 'classic 始终隐藏位置编辑器', state.layoutDisplay === 'none' && state.visiblePins === 0);
      await page.$eval('.photo input[data-action="caption"]', (element) => {
        element.value = '测试照片';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.$eval('#photo-grid', (element) => element.scrollIntoView({ block: 'center' }));
      await screenshot(page, 'product-qa-classic-builder.png');
    } else {
      const photos8 = await makePhotos(page, photosDir, 8, 'upgrade-a');
      await upload.uploadFile(...photos8);
      await page.waitForFunction(() => document.querySelectorAll('.photo').length === 8, { timeout: 120000, polling: 250 });
      const eight = await page.evaluate(() => ({
        pins: document.querySelectorAll('.photo-pin').length,
        heights: [...document.querySelectorAll('.photo-pin')].map((pin) => {
          const match = (pin.title || '').match(/(\d+)\s*$/);
          return match ? Number(match[1]) : NaN;
        }),
      }));
      const bands8 = countBands(eight.heights.filter(Number.isFinite));
      check('4-生成器', 'upgrade 8 张照片自动排成 2 层', eight.pins === 8 && bands8.low === 4 && bands8.high === 4 && bands8.mid === 0, JSON.stringify(bands8));

      const photos16 = await makePhotos(page, photosDir, 16, 'upgrade-b');
      await upload.uploadFile(...photos16);
      await page.waitForFunction(() => document.querySelectorAll('.photo').length === 24, { timeout: 150000, polling: 250 });
      const full = await page.evaluate(() => ({
        tiles: document.querySelectorAll('.photo').length,
        pins: document.querySelectorAll('.photo-pin').length,
        heights: [...document.querySelectorAll('.photo-pin')].map((pin) => {
          const match = (pin.title || '').match(/(\d+)\s*$/);
          return match ? Number(match[1]) : NaN;
        }),
        hint: document.querySelector('#photo-hint')?.textContent?.trim() || '',
        addDisabled: document.querySelector('#photo-add')?.disabled === true,
        layoutHidden: document.querySelector('#photo-layout')?.hidden === true,
      }));
      const bands24 = countBands(full.heights.filter(Number.isFinite));
      check('4-生成器', 'upgrade 24 张照片上限与 3 层自动排布', full.tiles === 24 && full.pins === 24 && full.hint.includes('已放满 24 张') && full.addDisabled && !full.layoutHidden && bands24.low === 8 && bands24.mid === 8 && bands24.high === 8, JSON.stringify(bands24));

      await page.$eval('.photo input[data-action="caption"]', (element) => {
        element.value = '测试照片';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.$eval('#photo-stage', (element) => element.scrollIntoView({ block: 'center' }));
      await page.waitForFunction(
        () => {
          const pin = document.querySelector('.photo-pin[data-index="0"]');
          return Boolean(pin && pin.getBoundingClientRect().width > 0);
        },
        { timeout: 15000, polling: 100 }
      );
      const pinBox = await (await page.$('.photo-pin[data-index="0"]')).boundingBox();
      const stageBox = await page.$eval('#photo-stage', (element) => {
        const rect = element.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      });
      await page.mouse.move(pinBox.x + pinBox.width / 2, pinBox.y + pinBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(stageBox.x + stageBox.width * 0.82, stageBox.y + stageBox.height * 0.22, { steps: 6 });
      await page.mouse.up();
      const dragged = await page.evaluate(() => ({
        angle: Number(document.querySelector('#photo-angle')?.value),
        height: Number(document.querySelector('#photo-height')?.value),
      }));
      check('4-生成器', 'upgrade 树形画布拖拽生效', dragged.angle > 25 && dragged.height > 60, JSON.stringify(dragged));

      await page.$eval('#photo-angle', (element) => {
        element.value = '62';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.$eval('#photo-height', (element) => {
        element.value = '74';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.focus('.photo-pin[data-index="0"]');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.down('Shift');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.up('Shift');
      const keyState = await page.evaluate(() => ({
        angle: Number(document.querySelector('#photo-angle')?.value),
        height: Number(document.querySelector('#photo-height')?.value),
        note: document.querySelector('#photo-layout-note')?.textContent || '',
      }));
      check('4-生成器', 'upgrade 滑杆与方向键微调生效', keyState.angle === 65 && keyState.height === 84 && keyState.note.includes('偏右'), JSON.stringify(keyState));

      await page.click('#photo-auto-layout');
      await sleep(150);
      const autoState = await page.evaluate(() => ({
        angle: Number(document.querySelector('#photo-angle')?.value),
        height: Number(document.querySelector('#photo-height')?.value),
      }));
      check('4-生成器', 'upgrade 自动排布按钮可重置位置', autoState.angle !== 65 || autoState.height !== 84, JSON.stringify(autoState));
      await page.$eval('#photo-angle', (element) => {
        element.value = '62';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.$eval('#photo-height', (element) => {
        element.value = '74';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await screenshot(page, 'product-qa-upgrade-layout.png');
    }

    await page.click('#btn-preview');
    await page.waitForSelector('#preview:not([hidden])', { timeout: 30000 });
    await page.waitForFunction(
      () => {
        const frame = document.querySelector('#preview-frame');
        if (!frame || frame.clientWidth < 100 || frame.clientHeight < 100) return false;
        try {
          const doc = frame.contentDocument;
          const canvas = doc?.querySelector('#scene') || doc?.querySelector('canvas');
          const ready = Boolean(doc?.body?.classList.contains('ready'));
          const intro = doc?.querySelector('#intro');
          const introVisible = Boolean(intro && !intro.classList.contains('opening'));
          const statusHidden = Boolean(document.querySelector('#preview-status')?.hidden);
          return Boolean(canvas && canvas.width > 100 && canvas.height > 100 && (ready || introVisible) && statusHidden);
        } catch {
          return false;
        }
      },
      { timeout: 120000, polling: 300 }
    );
    const preview = await page.evaluate(() => {
      const frame = document.querySelector('#preview-frame');
      const doc = frame.contentDocument;
      const canvas = doc.querySelector('#scene') || doc.querySelector('canvas');
      let config = null;
      try {
        config = JSON.parse(doc.querySelector('#gift-config')?.textContent || 'null');
      } catch {
        config = null;
      }
      return {
        ready: Boolean(doc.body?.classList.contains('ready')),
        width: canvas?.width || 0,
        height: canvas?.height || 0,
        statusHidden: Boolean(document.querySelector('#preview-status')?.hidden),
        photos: Array.isArray(config?.photos) ? config.photos.length : -1,
        theme: config?.theme ?? -1,
        recipient: config?.recipient || '',
      };
    });
    check('4-生成器', `${tier.key} 离线预览注入 ${tier.maxPhotos} 张照片与主题`, preview.statusHidden && preview.width > 100 && preview.height > 100 && preview.photos === tier.maxPhotos && preview.theme === 2 && preview.recipient === '测试收礼人', JSON.stringify(preview));
    if (!preview.ready) {
      await page.evaluate(() => {
        const doc = document.querySelector('#preview-frame').contentDocument;
        const intro = doc?.querySelector('#intro');
        if (intro) intro.dispatchEvent(new doc.defaultView.PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
      });
      await page.waitForFunction(
        () => {
          try {
            return Boolean(document.querySelector('#preview-frame').contentDocument?.body?.classList.contains('ready'));
          } catch {
            return false;
          }
        },
        { timeout: 120000, polling: 250 }
      );
    }
    check('4-生成器', `${tier.key} 离线预览正片就绪`, true);
    if (tier.key === 'upgrade') await screenshot(page, 'product-qa-upgrade-preview.png');
    await page.click('#btn-close-preview');
    await page.waitForFunction(() => document.querySelector('#preview')?.hidden === true, { timeout: 20000 });
    check('4-生成器', `${tier.key} 生成器/预览无控制台错误/失败资源/外部请求`, tracker.errors.length === 0 && tracker.failed.length === 0 && tracker.external.length === 0, [...tracker.errors, ...tracker.failed, ...tracker.external].slice(0, 3).join('；'));
    runtimeErrors.push(...tracker.errors, ...tracker.failed, ...tracker.external);
    tracker.clear();

    await page.evaluate(() => {
      window.__payObserved = false;
      const pay = document.querySelector('#pay');
      if (pay) {
        const checkPay = () => {
          if (!pay.hidden) window.__payObserved = true;
        };
        new MutationObserver(checkPay).observe(pay, {
          attributes: true,
          attributeFilter: ['hidden', 'style', 'class'],
        });
        checkPay();
      }
    });
    const client = await page.createCDPSession();
    await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
    const before = new Set(await fs.readdir(downloadDir));
    await page.click('#btn-generate');
    let outcome = 'timeout';
    for (let attempt = 0; attempt < 180; attempt += 1) {
      const state = await page.evaluate(() => ({
        payOpen: !document.querySelector('#pay')?.hidden,
        resultOpen: !document.querySelector('#result')?.hidden,
      }));
      if (state.payOpen) {
        outcome = 'pay';
        break;
      }
      if (state.resultOpen) {
        outcome = 'result';
        break;
      }
      await sleep(500);
    }
    const result = await page.evaluate(() => ({
      payHidden: document.querySelector('#pay')?.hidden === true,
      payObserved: window.__payObserved === true,
      resultOpen: !document.querySelector('#result')?.hidden,
      sub: document.querySelector('.result-sub')?.textContent?.trim() || '',
      bodyText: document.body.innerText,
    }));
    check('4-生成器', `${tier.key} 已付费包生成时不弹二次支付层`, outcome === 'result' && result.payHidden && !result.payObserved && result.resultOpen, outcome);
    check('4-生成器', `${tier.key} 结果弹层文案准确且无 5.20`, result.sub === '文件已开始下载，可自行部署或发给对方。' && !/5\.20/.test(result.bodyText), result.sub);
    await screenshot(page, `product-qa-${tier.key}-result.png`);

    const downloaded = await waitForNewHtml(downloadDir, before, 90000);
    const html = await fs.readFile(downloaded, 'utf8');
    const config = extractGiftConfig(html);
    check('5-导出', `${tier.key} 导出 HTML 含配置且已替换占位符`, Boolean(config) && !html.includes('__GIFT_CONFIG__'));
    check('5-导出', `${tier.key} 导出 HTML 无禁用词/个人标识/5.20`, !findBanned(html) && !/5\.20/.test(html));
    check('5-导出', `${tier.key} 导出 HTML 无外部资源引用`, !/<\/?(?:script|link)[^>]*(?:src|href)=["']https?:/i.test(html));
    check('5-导出', `${tier.key} 导出文案/主题/开场正确`, config?.recipient === '测试收礼人' && config?.title === '献给测试收礼人的圣诞树' && config?.subtitle === '这是一棵测试树' && config?.message === '圣诞快乐，测试收礼人。' && config?.signature === 'To 测试收礼人' && config?.theme === 2 && config?.intro === true);
    check('5-导出', `${tier.key} 导出照片数为 ${tier.maxPhotos} 且为 JPEG`, config?.photos?.length === tier.maxPhotos && config.photos.every((photo) => photo.src.startsWith('data:image/jpeg')));
    check('5-导出', `${tier.key} 导出照片配文正确`, config?.photos?.[0]?.caption === '测试照片');
    if (tier.key === 'classic') {
      check('5-导出', 'classic 导出照片不含 angle/height', config.photos.every((photo) => !('angle' in photo) && !('height' in photo) && Object.keys(photo).sort().join(',') === 'caption,src'));
    } else {
      check('5-导出', 'upgrade 导出保留每张照片位置与首张手动位置', config.photos.every((photo) => Number.isFinite(photo.angle) && Number.isFinite(photo.height)) && config.photos[0].angle === 62 && config.photos[0].height === 74, JSON.stringify({ angle: config.photos[0].angle, height: config.photos[0].height }));
    }
    check('4-生成器', `${tier.key} 生成/下载过程无错误与外部请求`, tracker.errors.length === 0 && tracker.failed.length === 0 && tracker.external.length === 0, [...tracker.errors, ...tracker.failed, ...tracker.external].slice(0, 3).join('；'));
    runtimeErrors.push(...tracker.errors, ...tracker.failed, ...tracker.external);

    const exportedPage = await createPage(browser);
    try {
      const exportedUrl = `${pathToFileURL(downloaded).href}?intro=0&quality=low&debug=1`;
      await exportedPage.page.goto(exportedUrl, { waitUntil: 'load', timeout: 90000 });
      await waitForStableCanvas(exportedPage.page, 120000);
      const state = await exportedPage.page.evaluate(() => {
        const canvas = document.querySelector('#scene') || document.querySelector('canvas');
        const frames = (window.__treeDebug?.photoFrames || []).map((frame) => ({
          angle: frame.angle,
          height: frame.height,
        }));
        return {
          title: document.title,
          h1: document.querySelector('h1')?.textContent?.trim() || '',
          frames,
          canvasWidth: canvas?.width || 0,
          canvasHeight: canvas?.height || 0,
        };
      });
      const bands = countBands(state.frames.map((frame) => frame.height));
      check('5-导出', `${tier.key} file:// 打开导出文件正常渲染 ${tier.maxPhotos} 张照片`, state.title === '献给测试收礼人的圣诞树' && state.h1 === '献给测试收礼人的圣诞树' && state.frames.length === tier.maxPhotos && state.canvasWidth > 100 && state.canvasHeight > 100, JSON.stringify({ bands, frames: state.frames.length }));
      if (tier.key === 'classic') {
        const heights = state.frames.map((frame) => frame.height);
        check('5-导出', 'classic 6 张照片运行时单层弧形排布', bands.high === 0 && Math.max(...heights) - Math.min(...heights) < 10, `${Math.min(...heights)}-${Math.max(...heights)}`);
      } else {
        check('5-导出', 'upgrade 24 张照片运行时 3 层排布并保留手动位置', state.frames[0].angle === 62 && state.frames[0].height === 74 && bands.low > 0 && bands.mid > 0 && bands.high > 0, JSON.stringify(bands));
      }
      check('5-导出', `${tier.key} 导出文件无控制台错误/无外部请求`, exportedPage.tracker.errors.length === 0 && exportedPage.tracker.failed.length === 0 && exportedPage.tracker.external.length === 0, [...exportedPage.tracker.errors, ...exportedPage.tracker.external].slice(0, 3).join('；'));
      runtimeErrors.push(...exportedPage.tracker.errors, ...exportedPage.tracker.failed, ...exportedPage.tracker.external);
      await screenshot(exportedPage.page, `product-qa-${tier.key}-export.png`);
    } finally {
      await exportedPage.page.close().catch(() => {});
    }

    const limitPage = await createPage(browser);
    try {
      const count = tier.maxPhotos + 1;
      const photos = Array.from({ length: count }, (_, index) => ({
        src: TINY_PHOTO,
        caption: `p${index + 1}`,
        angle: 80,
        height: 90,
      }));
      const limitedHtml = injectGiftConfig(html, { ...config, recipient: '限制测试', photos });
      const limitPath = path.join(workDir, `limit-${tier.key}.html`);
      await fs.writeFile(limitPath, limitedHtml, 'utf8');
      await limitPage.page.goto(`${pathToFileURL(limitPath).href}?intro=0&quality=low&debug=1`, { waitUntil: 'load', timeout: 90000 });
      await waitForStableCanvas(limitPage.page, 90000);
      const limitState = await limitPage.page.evaluate(() => ({
        configPhotos: window.__treeDebug?.config?.photos?.length ?? -1,
        frames: (window.__treeDebug?.photoFrames || []).length,
        firstAngle: window.__treeDebug?.photoFrames?.[0]?.angle,
        firstHeight: window.__treeDebug?.photoFrames?.[0]?.height,
      }));
      check('5-导出', `${tier.key} 单文件运行时照片上限为 ${tier.maxPhotos}`, limitState.configPhotos === tier.maxPhotos && limitState.frames === tier.maxPhotos, JSON.stringify(limitState));
      if (tier.key === 'classic') {
        check('5-导出', 'classic 单文件运行时忽略手动位置', limitState.firstAngle !== 80 && limitState.firstHeight !== 90, JSON.stringify(limitState));
      } else {
        check('5-导出', 'upgrade 单文件运行时保留手动位置', limitState.firstAngle === 80 && limitState.firstHeight === 90, JSON.stringify(limitState));
      }
      runtimeErrors.push(...limitPage.tracker.errors);
    } finally {
      await limitPage.page.close().catch(() => {});
    }
  } finally {
    await page.close().catch(() => {});
  }
}

async function acceptStaticHosting(tier, dir, browser) {
  const server = await startStaticServer(dir);
  const { page, tracker } = await createPage(browser);
  try {
    await page.goto(`http://127.0.0.1:${server.port}/`, { waitUntil: 'load', timeout: 60000 });
    const rootTitle = await page.title();
    check('6-部署', `${tier.key} 静态目录根页可访问且标题中立`, rootTitle === '献给最特别的你', rootTitle);

    await page.goto(`http://127.0.0.1:${server.port}/builder/`, { waitUntil: 'networkidle0', timeout: 60000 });
    await page.waitForSelector('#builder-form', { timeout: 15000 });
    await page.waitForFunction(
      () => document.querySelector('#btn-generate-label')?.textContent?.trim() === '生成圣诞树',
      { timeout: 15000, polling: 100 }
    );
    const state = await page.evaluate(() => ({
      label: document.querySelector('#btn-generate-label')?.textContent?.trim() || '',
      payHidden: document.querySelector('#pay')?.hidden === true,
      text: document.body.innerText,
    }));
    const payResponse = tracker.responses.find((item) => item.url.endsWith('/builder/pay.config.json'));
    check('6-部署', `${tier.key} 部署后生成器走同一离线模板且无二次付款`, state.label === '生成圣诞树' && state.payHidden && !/5\.20/.test(state.text));
    check('6-部署', `${tier.key} 部署后本地支付配置可读取且未被启用`, payResponse?.status === 200, payResponse ? String(payResponse.status) : 'no request');
    check('6-部署', `${tier.key} 部署后无控制台错误/失败资源/外部请求`, tracker.errors.length === 0 && tracker.failed.length === 0 && tracker.external.length === 0, [...tracker.errors, ...tracker.failed, ...tracker.external].slice(0, 3).join('；'));
    runtimeErrors.push(...tracker.errors, ...tracker.failed, ...tracker.external);
  } finally {
    await page.close().catch(() => {});
    await server.close();
  }
}

async function main() {
  await fs.mkdir(SHOTS_DIR, { recursive: true });
  const startedAt = new Date().toISOString();
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'xd-product-acceptance-'));
  tempRoots.push(tempRoot);
  let browser;

  try {
    check('0-环境', 'Chrome 可执行文件存在', await exists(CHROME), CHROME);
    check('0-环境', 'puppeteer-core 可用', await exists(path.join(ROOT, 'node_modules', 'puppeteer-core')));
    await verifyManifest();

    browser = await puppeteer.launch({
      executablePath: CHROME,
      headless: true,
      args: [
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--use-angle=swiftshader',
        '--no-first-run',
      ],
    });

    for (const tier of TIERS) {
      console.log(`\n[${tier.key}] 独立验收开始…`);
      const zipPath = path.join(DIST_ROOT, tier.zipName);
      const zipStat = await fs.stat(zipPath).catch(() => null);
      if (!zipStat) continue;
      const zipBuffer = await fs.readFile(zipPath);
      const tempDir = await fs.mkdtemp(path.join(tempRoot, `${tier.key}-`));
      const dir = path.join(tempDir, 'repo');
      await fs.mkdir(dir, { recursive: true });
      extractZip(zipPath, dir);
      const files = await listFiles(dir);
      packages.push({
        tier: tier.key,
        label: tier.label,
        zipName: tier.zipName,
        zipBytes: zipStat.size,
        fileCount: files.length,
        sha256: sha256(zipBuffer),
        maxPhotos: tier.maxPhotos,
      });

      await scanTier(tier, dir);
      await acceptSingleFile(tier, dir, browser, tempDir);
      await acceptBuilderFlow(tier, dir, browser, tempDir);
      await acceptStaticHosting(tier, dir, browser);
      console.log(`[${tier.key}] 独立验收完成`);
    }
  } catch (error) {
    check('0-环境', '验收脚本未抛出未捕获异常', false, error.stack || error.message);
    runtimeErrors.push(error.stack || error.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const dir of tempRoots) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  for (const dir of tempRoots) {
    check('7-清理', '临时目录已清理', !(await exists(dir)), dir);
  }

  const failed = checks.filter((item) => !item.pass);
  const summary = {
    startedAt,
    finishedAt: new Date().toISOString(),
    total: checks.length,
    passed: checks.length - failed.length,
    failed: failed.length,
    failedChecks: failed.map((item) => `[${item.category}] ${item.id} :: ${item.detail}`),
    packages,
    scans,
    screenshots: [...new Set(screenshots)],
    runtimeErrors,
    evidence,
  };

  await fs.mkdir(DIST_ROOT, { recursive: true });
  await fs.writeFile(
    path.join(DIST_ROOT, 'acceptance-report.json'),
    `${JSON.stringify(summary, null, 2)}\n`,
    'utf8'
  );

  console.log('\n=== ACCEPTANCE SUMMARY ===');
  console.log(
    JSON.stringify(
      {
        total: summary.total,
        passed: summary.passed,
        failed: summary.failed,
        failedChecks: summary.failedChecks,
        packages: summary.packages,
        scans: summary.scans,
        runtimeErrors: summary.runtimeErrors,
        screenshots: summary.screenshots.length,
      },
      null,
      2
    )
  );
  if (failed.length) process.exitCode = 1;
}

await main();
