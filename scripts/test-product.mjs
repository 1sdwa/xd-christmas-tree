import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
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

const checks = [];
const failures = [];
const products = [];
const scans = [];
const screenshots = [];
const runtimeErrors = [];

const assert = (condition, message) => {
  const pass = Boolean(condition);
  checks.push({ message, pass });
  if (!pass) failures.push(message);
};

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
  const psResult = spawnSync('powershell.exe', ['-NoProfile', '-EncodedCommand', encoded], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 120000,
  });
  if (psResult.error || psResult.status !== 0) {
    throw new Error(
      `解压失败：${zipPath}\n${tarResult.stderr || tarResult.stdout || ''}\n${psResult.stderr || psResult.stdout || ''}`
    );
  }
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

function stripDataUrls(text) {
  return text.replace(DATA_URL_PATTERN, 'data:[embedded]');
}

function findBanned(text) {
  return stripDataUrls(text).match(BANNED_PATTERN)?.[0] || '';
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
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('request', (request) => {
    const url = request.url();
    if (!/^(?:file:|data:|blob:|about:)/i.test(url)) external.push(url);
  });
  page.on('requestfailed', (request) => {
    const url = request.url();
    if (/^(?:file:|data:|blob:|about:)/i.test(url)) failed.push(`failed ${url}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  return {
    errors,
    failed,
    external,
    clear() {
      errors.length = 0;
      failed.length = 0;
      external.length = 0;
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

async function makeCanvasPhotos(page, outputDir, count, prefix = 'photo') {
  const dataUrls = await page.evaluate((amount) => {
    const results = [];
    for (let index = 0; index < amount; index += 1) {
      const hue = (index * 47) % 360;
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const context = canvas.getContext('2d');
      const gradient = context.createLinearGradient(0, 0, 640, 480);
      gradient.addColorStop(0, `hsl(${hue} 72% 66%)`);
      gradient.addColorStop(1, `hsl(${(hue + 28) % 360} 58% 26%)`);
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
    const file = path.join(outputDir, `${prefix}-${String(index + 1).padStart(2, '0')}.png`);
    await fs.writeFile(file, Buffer.from(dataUrls[index].split(',')[1], 'base64'));
    files.push(file);
  }
  return files;
}

async function waitForNewHtml(dir, beforeNames, timeout = 90000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const names = await fs.readdir(dir).catch(() => []);
    for (const name of names.filter((item) => item.endsWith('.html') && !beforeNames.has(item))) {
      const full = path.join(dir, name);
      const stat = await fs.stat(full).catch(() => null);
      if (stat && stat.size > 0) {
        await sleep(300);
        const nextStat = await fs.stat(full).catch(() => null);
        if (nextStat && nextStat.size === stat.size) return full;
      }
    }
    await sleep(300);
  }
  throw new Error('等待成品 HTML 下载超时');
}

async function waitForDownloadedFile(dir, extension, timeout = 45000) {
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

function bandOf(height) {
  if (height < 34) return 'low';
  if (height > 67) return 'high';
  return 'mid';
}

function countBands(heights) {
  return heights.reduce(
    (bands, value) => {
      bands[bandOf(value)] += 1;
      return bands;
    },
    { low: 0, mid: 0, high: 0 }
  );
}

async function verifyManifest(manifest) {
  assert(Boolean(manifest), 'build-manifest.json 存在且可解析');
  assert(manifest?.productLine === 'two-tier-zero-fixed-cost', 'manifest 标记为两档零固定成本产品线');
  const manifestTiers = (manifest?.tiers || []).map((tier) => tier.key).join(',');
  assert(manifestTiers === 'classic,upgrade', `manifest 仅包含 classic/upgrade 两档（${manifestTiers}）`);
  assert((manifest?.products || []).length === 2, 'manifest 记录恰好两个产品包');
  const distEntries = (await fs.readdir(DIST_ROOT)).filter(
    (name) => name !== 'test-report.json'
  );
  for (const stale of ['xd-tree-starter.zip', 'xd-tree-commercial.zip', 'xd-tree-pro.zip']) {
    assert(!distEntries.includes(stale), `dist/product 不再包含旧三档产物 ${stale}`);
  }
  for (const tier of TIERS) {
    const product = manifest?.products?.find((item) => item.tier === tier.key);
    const zipPath = path.join(DIST_ROOT, tier.zipName);
    assert(Boolean(product), `manifest 包含 ${tier.key}`);
    assert(await exists(zipPath), `${tier.zipName} 存在`);
    if (!product || !(await exists(zipPath))) continue;
    const bytes = await fs.readFile(zipPath);
    const actualSha = sha256(bytes);
    assert(product.sha256 === actualSha, `${tier.key} manifest SHA256 与 ZIP 一致`);
    assert(product.zipBytes === bytes.length, `${tier.key} manifest 体积与 ZIP 一致`);
    assert(product.fileCount === EXPECTED_FILES.length, `${tier.key} 包内文件数为 ${EXPECTED_FILES.length}`);
    assert(product.maxPhotos === tier.maxPhotos, `${tier.key} manifest 照片上限为 ${tier.maxPhotos}`);
  }
}

async function scanPackage(tier, dir) {
  const files = await listFiles(dir);
  const relativeFiles = files.map((file) => file.relative).sort();
  const result = {
    tier: tier.key,
    label: tier.label,
    files: files.length,
    relativeFiles,
    banned: [],
    forbidden: [],
    qrFiles: [],
    status: 'pass',
  };

  assert(
    [...relativeFiles].sort().join('\n') === [...EXPECTED_FILES].sort().join('\n'),
    `${tier.key} 包内文件清单与两档定义完全一致（${relativeFiles.length} 个）`
  );

  for (const file of files) {
    const segments = file.relative.split('/');
    for (let index = 0; index < segments.length - 1; index += 1) {
      if (FORBIDDEN_SEGMENTS.has(segments[index].toLowerCase())) {
        result.forbidden.push(file.relative);
        break;
      }
    }
    if (QR_LIKE_NAME.test(path.basename(file.relative))) result.qrFiles.push(file.relative);

    const buffer = await fs.readFile(file.full);
    if (isTextFile(file.full)) {
      const hit = findBanned(buffer.toString('utf8'));
      if (hit) result.banned.push({ file: file.relative, term: hit });
    } else {
      for (const term of ['小邓', '1sdwa', '小青']) {
        if (
          buffer.includes(Buffer.from(term, 'utf8')) ||
          buffer.includes(Buffer.from(term, 'utf16le'))
        ) {
          result.banned.push({ file: file.relative, term });
          break;
        }
      }
    }
  }

  if (result.banned.length || result.forbidden.length || result.qrFiles.length) {
    result.status = 'fail';
  }
  scans.push(result);

  assert(result.banned.length === 0, `${tier.key} 全文无禁用词/个人标识（${JSON.stringify(result.banned.slice(0, 4))}）`);
  assert(result.forbidden.length === 0, `${tier.key} 无旧目录/敏感目录（${result.forbidden.join(', ')}）`);
  assert(result.qrFiles.length === 0, `${tier.key} 无真实/疑似收款码图片`);
  for (const relative of EXPECTED_FILES) {
    assert(relativeFiles.includes(relative), `${tier.key} 包含 ${relative}`);
  }

  const rootIndex = await fs.readFile(path.join(dir, 'index.html'), 'utf8');
  const config = extractGiftConfig(rootIndex);
  assert(Boolean(config), `${tier.key} 单文件含 gift-config`);
  assert(
    config?.recipient === '最特别的你' &&
      config?.title === '献给最特别的你' &&
      config?.subtitle === '愿这棵树，替我把祝福慢慢说给你听' &&
      config?.message === '圣诞快乐。' &&
      config?.signature === 'To 最特别的你' &&
      config?.fileName === '给最特别的你' &&
      config?.intro === true &&
      Array.isArray(config?.photos) &&
      config.photos.length === 0,
    `${tier.key} 单文件默认配置完全中性`
  );
  assert(rootIndex.includes('window.__GIFT_STANDALONE__=true'), `${tier.key} 单文件标记为独立模式`);
  assert(
    !/<\/?(?:script|link)[^>]*(?:src|href)=["']https?:/i.test(rootIndex),
    `${tier.key} 单文件无外部脚本或样式引用`
  );
  if (tier.key === 'classic') {
    assert(rootIndex.includes('angle:null,height:null'), 'classic 单文件强制照片自动单排（丢弃手动位置）');
  } else {
    assert(!rootIndex.includes('angle:null,height:null'), 'upgrade 单文件保留照片手动位置');
  }

  const builderHtml = await fs.readFile(path.join(dir, 'builder', 'index.html'), 'utf8');
  const payConfig = JSON.parse(
    await fs.readFile(path.join(dir, 'builder', 'pay.config.json'), 'utf8')
  );
  assert(
    builderHtml.includes('id="gift-template"') && builderHtml.includes('id="gift-pay-config"'),
    `${tier.key} 离线生成器内嵌模板与支付配置`
  );
  const embeddedPayMatch = builderHtml.match(
    /<script[^>]*\bid=["']gift-pay-config["'][^>]*>([\s\S]*?)<\/script>/i
  );
  let embeddedPay = null;
  try {
    embeddedPay = JSON.parse(embeddedPayMatch?.[1] || 'null');
  } catch {
    embeddedPay = null;
  }
  assert(
    embeddedPay?.enabled === false && embeddedPay?.unlocked === true && Number(embeddedPay?.price) === 0,
    `${tier.key} 生成器内嵌支付配置默认关闭并解锁`
  );
  assert(
    payConfig.enabled === false &&
      payConfig.unlocked === true &&
      Number(payConfig.price) === 0 &&
      payConfig.wechatQr === '' &&
      payConfig.alipayQr === '',
    `${tier.key} pay.config.json 默认关闭、无收款码`
  );
  assert(
    /id="btn-generate-label">生成圣诞树</.test(builderHtml),
    `${tier.key} 生成按钮初始文字为“生成圣诞树”且无价格`
  );
  assert(!/5\.20/.test(builderHtml), `${tier.key} 离线生成器不含 5.20 价格展示`);
  assert(
    !/(?:src|href)=["']https?:\/\//i.test(builderHtml),
    `${tier.key} 离线生成器无外部 http(s) 资源引用`
  );
  assert(
    builderHtml.includes('文件已开始下载，可自行部署或发给对方。'),
    `${tier.key} 生成器结果副文案为本地下载与自助部署`
  );
  assert(
    builderHtml.includes(
      '所有内容只在这台设备上生成。生成后可直接下载单文件 HTML，可自行部署或发给对方。'
    ),
    `${tier.key} 生成器隐私说明为本地下载与自助部署`
  );
  assert(
    !builderHtml.includes('发回给店主') && !builderHtml.includes('生成链接'),
    `${tier.key} 生成器不含旧商家代发/自动链接文案`
  );

  if (tier.key === 'classic') {
    assert(builderHtml.includes('const MAX_PHOTOS = 6;'), 'classic 生成器照片上限为 6');
    assert(
      builderHtml.includes('最多 6 张；会自动排成一行弧形'),
      'classic 生成器说明为最多 6 张自动单排'
    );
    assert(
      builderHtml.includes('#photo-layout { display: none !important; }'),
      'classic 生成器隐藏树形位置编辑器'
    );
    assert(
      !builderHtml.includes('angle: Math.round(clampNumber(photo.angle, -90, 90))'),
      'classic 生成器不写入手动角度/高度'
    );
  } else {
    assert(builderHtml.includes('const MAX_PHOTOS = 24;'), 'upgrade 生成器照片上限为 24');
    assert(
      builderHtml.includes('最多 24 张；照片数量和树上位置都能自己安排'),
      'upgrade 生成器说明为最多 24 张与位置安排'
    );
    assert(
      !builderHtml.includes('#photo-layout { display: none !important; }'),
      'upgrade 生成器保留树形位置编辑器'
    );
    assert(
      builderHtml.includes('angle: Math.round(clampNumber(photo.angle, -90, 90))'),
      'upgrade 生成器写入手动角度/高度'
    );
  }

  const readme = await fs.readFile(path.join(dir, 'README-买家版.md'), 'utf8');
  const guide = await fs.readFile(path.join(dir, 'docs', '自定义指南.md'), 'utf8');
  const faq = await fs.readFile(path.join(dir, 'docs', '常见问题.md'), 'utf8');
  const deploy = await fs.readFile(path.join(dir, 'docs', '部署教程.md'), 'utf8');
  const license = await fs.readFile(path.join(dir, 'docs', '授权说明.md'), 'utf8');
  const photoLimitText = tier.maxPhotos === 6 ? '最多 6 张' : '最多 24 张';
  assert(readme.includes(photoLimitText), `${tier.key} README 说明${photoLimitText}`);
  assert(readme.includes('双击') && readme.includes('不需要服务器'), `${tier.key} README 说明离线双击使用`);
  assert(
    /不会[^。\n]*付款|默认[^。\n]*关闭[^。\n]*支付/.test(readme),
    `${tier.key} README 说明不会二次付款`
  );
  assert(guide.includes(photoLimitText), `${tier.key} 自定义指南说明照片上限`);
  assert(faq.includes(photoLimitText), `${tier.key} FAQ 说明照片上限`);
  for (const marker of ['GitHub Pages', 'EdgeOne Pages', 'Cloudflare Pages']) {
    assert(deploy.includes(marker), `${tier.key} 部署教程包含 ${marker}`);
  }
  assert(
    license.includes('个人使用授权') &&
      license.includes('不得') &&
      license.includes('转售'),
    `${tier.key} 授权说明为个人使用授权且禁止转售`
  );
  assert(
    !/商用版|创业版|模板包/.test(readme + guide + faq + deploy + license),
    `${tier.key} 文档不含旧三档命名`
  );

  return result;
}

async function exerciseSingleDefault(tier, dir, browser, tempDir, extras) {
  console.log(`[${tier.key}] file:// 单文件默认页与首次开场…`);
  const { page, tracker } = await createPage(browser);
  try {
    const indexPath = path.join(dir, 'index.html');
    const baseUrl = `${pathToFileURL(indexPath).href}?quality=low&debug=1`;
    await page.goto(baseUrl, { waitUntil: 'load', timeout: 90000 });
    await page.evaluate(() => {
      try {
        localStorage.clear();
      } catch {
        /* ignore */
      }
    });
    await page.reload({ waitUntil: 'load', timeout: 90000 });

    await page.waitForSelector('#intro', { timeout: 30000 });
    await page.waitForFunction(
      () => {
        const intro = document.querySelector('#intro');
        return Boolean(intro && !intro.hidden && getComputedStyle(intro).display !== 'none');
      },
      { timeout: 30000, polling: 200 }
    );
    await page.waitForFunction(() => Boolean(window.__treeDebug?.config), {
      timeout: 30000,
      polling: 200,
    });
    const introState = await page.evaluate(() => ({
      title: document.title,
      h1: document.querySelector('h1')?.textContent?.trim() || '',
      introExists: Boolean(document.querySelector('#intro')),
      recipient: window.__treeDebug?.config?.recipient || '',
      message: window.__treeDebug?.config?.message || '',
      signature: window.__treeDebug?.config?.signature || '',
    }));
    assert(introState.title === '献给最特别的你', `${tier.key} 单文件标题中立`);
    assert(introState.h1 === '献给最特别的你', `${tier.key} 单文件 H1 中立`);
    assert(introState.introExists, `${tier.key} file:// 首次打开显示拆礼物开场`);
    assert(
      introState.recipient === '最特别的你' &&
        introState.message === '圣诞快乐。' &&
        introState.signature === 'To 最特别的你',
      `${tier.key} 单文件默认配置中立`
    );
    if (tier.key === 'classic') {
      await screenshot(page, 'product-classic-intro.png');
    }

    await page.evaluate(() => {
      const intro = document.querySelector('#intro');
      if (intro) {
        intro.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
      }
    });
    await waitForStableCanvas(page, 90000);
    await page.waitForFunction(
      () => !document.querySelector('#intro') || !document.querySelector('#intro').isConnected,
      { timeout: 15000, polling: 200 }
    ).catch(() => {});
    const storedIntro = await page.evaluate(() =>
      Object.keys(localStorage).some(
        (key) => key.startsWith('xd-tree-first-open-v1') && localStorage.getItem(key) === '1'
      )
    );
    assert(storedIntro, `${tier.key} 首次开场已写入 localStorage`);

    await page.reload({ waitUntil: 'load', timeout: 90000 });
    await waitForStableCanvas(page, 90000);
    const secondOpen = await page.evaluate(() => {
      const canvas = document.querySelector('#scene') || document.querySelector('canvas');
      return {
        introPresent: Boolean(document.querySelector('#intro')),
        canvasWidth: canvas?.width || 0,
        canvasHeight: canvas?.height || 0,
      };
    });
    assert(!secondOpen.introPresent, `${tier.key} 二次打开不再显示开场`);
    assert(
      secondOpen.canvasWidth > 100 && secondOpen.canvasHeight > 100,
      `${tier.key} 单文件 canvas 尺寸有效（${secondOpen.canvasWidth}x${secondOpen.canvasHeight}）`
    );
    assert(tracker.errors.length === 0, `${tier.key} 单文件无控制台错误（${tracker.errors.join('；')}）`);
    assert(tracker.failed.length === 0, `${tier.key} 单文件无失败资源（${tracker.failed.join('；')}）`);
    assert(tracker.external.length === 0, `${tier.key} 单文件离线无外部请求（${tracker.external.join('；')}）`);
    runtimeErrors.push(...tracker.errors, ...tracker.failed, ...tracker.external);
    tracker.clear();

    if (extras) {
      const fogColors = [];
      for (let step = 0; step < 3; step += 1) {
        await page.click('#btn-theme');
        await sleep(180);
        fogColors.push(
          await page.evaluate(() => window.__treeDebug?.scene?.fog?.color?.getHexString?.() || '')
        );
      }
      assert(
        fogColors[0] === '02060c' && fogColors[1] === '07040b' && fogColors[2] === '04090f',
        `${tier.key} 三主题切换顺序正常（${fogColors.join('→')}）`
      );
      const soundBefore = await page.$eval('#btn-sound', (element) =>
        element.getAttribute('aria-pressed')
      );
      await page.click('#btn-sound');
      await sleep(120);
      const soundAfter = await page.$eval('#btn-sound', (element) =>
        element.getAttribute('aria-pressed')
      );
      assert(soundBefore !== soundAfter, `${tier.key} 音乐开关可切换`);

      const downloadDir = path.join(tempDir, 'card-downloads');
      await fs.mkdir(downloadDir, { recursive: true });
      const client = await page.createCDPSession();
      await client.send('Page.setDownloadBehavior', {
        behavior: 'allow',
        downloadPath: downloadDir,
      });
      await page.click('#btn-card');
      const card = await waitForDownloadedFile(downloadDir, '.png', 45000);
      const cardBuffer = await fs.readFile(card.path);
      assert(card.name === '给最特别的你.png', `${tier.key} 贺卡文件名为中性默认名`);
      assert(
        cardBuffer.length > 10000 &&
          cardBuffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
        `${tier.key} 贺卡 PNG 有效且非空`
      );
      assert(tracker.errors.length === 0, `${tier.key} 主题/音乐/贺卡过程无控制台错误`);
      runtimeErrors.push(...tracker.errors);
    }

    await screenshot(page, `product-${tier.key}-home.png`);
  } finally {
    await page.close().catch(() => {});
  }
}

async function exerciseBuilder(tier, dir, browser, tempDir) {
  console.log(`[${tier.key}] file:// 离线生成器全流程…`);
  const { page, tracker } = await createPage(browser);
  const workDir = path.join(tempDir, `builder-${tier.key}`);
  const photosDir = path.join(workDir, 'photos');
  const downloadDir = path.join(workDir, 'downloads');
  await fs.mkdir(photosDir, { recursive: true });
  await fs.mkdir(downloadDir, { recursive: true });

  try {
    const builderPath = path.join(dir, 'builder', 'index.html');
    const builderUrl = pathToFileURL(builderPath).href;
    await page.goto(builderUrl, { waitUntil: 'load', timeout: 60000 });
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
      const resources = [...document.querySelectorAll('script[src], link[href]')].map(
        (node) => node.getAttribute('src') || node.getAttribute('href') || ''
      );
      return {
        label: document.querySelector('#btn-generate-label')?.textContent?.trim() || '',
        payHidden: document.querySelector('#pay')?.hidden === true,
        bodyText: document.body.innerText,
        layoutHiddenAttr: layout?.hidden ?? null,
        layoutDisplay: layout ? getComputedStyle(layout).display : 'missing',
        photoSmall: document.querySelector('#photo-add small')?.textContent?.trim() || '',
        resources,
      };
    });
    assert(initial.label === '生成圣诞树', `${tier.key} 初始生成按钮无价格`);
    assert(initial.payHidden, `${tier.key} 初始支付层隐藏`);
    assert(!/5\.20/.test(initial.bodyText), `${tier.key} 初始页面不展示 5.20 价格`);
    assert(!/¥\s*\d/.test(initial.bodyText), `${tier.key} 初始页面不展示金额`);
    assert(initial.resources.every((url) => !/^https?:/i.test(url)), `${tier.key} 生成器初始无外部资源`);
    if (tier.key === 'classic') {
      assert(initial.photoSmall === '最多 6 张', 'classic 生成器照片按钮显示最多 6 张');
      assert(initial.layoutDisplay === 'none', 'classic 生成器初始即隐藏位置编辑器');
    } else {
      assert(initial.photoSmall === '最多 24 张', 'upgrade 生成器照片按钮显示最多 24 张');
      assert(initial.layoutHiddenAttr === true, 'upgrade 生成器无照片时位置编辑器隐藏');
    }

    await setInput(page, '#recipient', '测试收礼人');
    const autoTitle = await page.$eval('#title', (element) => element.value);
    assert(autoTitle === '献给测试收礼人的圣诞树', `${tier.key} 称呼自动生成标题`);
    await setInput(page, '#title', '献给测试收礼人的圣诞树');
    await setInput(page, '#subtitle', '这是一棵测试树');
    await setInput(page, '#message', '圣诞快乐，测试收礼人。');
    await setInput(page, '#signature', 'To 测试收礼人');
    await page.click('.theme[data-theme="2"]');

    const upload = await page.$('#photo-input');

    if (tier.key === 'classic') {
      const photos = await makeCanvasPhotos(page, photosDir, 7, 'classic');
      await upload.uploadFile(...photos);
      await page.waitForFunction(() => document.querySelectorAll('.photo').length === 6, {
        timeout: 120000,
        polling: 250,
      });
      const classicPhotos = await page.evaluate(() => {
        const layout = document.querySelector('#photo-layout');
        const pins = [...document.querySelectorAll('.photo-pin')];
        return {
          tiles: document.querySelectorAll('.photo').length,
          hint: document.querySelector('#photo-hint')?.textContent?.trim() || '',
          addDisabled: document.querySelector('#photo-add')?.disabled === true,
          layoutDisplay: layout ? getComputedStyle(layout).display : 'missing',
          visiblePins: pins.filter((pin) => pin.getClientRects().length > 0).length,
        };
      });
      assert(classicPhotos.tiles === 6, 'classic 上传 7 张只保留 6 张');
      assert(classicPhotos.hint.includes('已放满 6 张'), 'classic 照片提示显示已放满 6 张');
      assert(classicPhotos.addDisabled, 'classic 达到 6 张后禁用添加按钮');
      assert(classicPhotos.layoutDisplay === 'none', 'classic 有照片时仍隐藏位置编辑器');
      assert(classicPhotos.visiblePins === 0, 'classic 不显示可拖拽照片定位点');
    } else {
      const photos8 = await makeCanvasPhotos(page, photosDir, 8, 'upgrade-a');
      await upload.uploadFile(...photos8);
      await page.waitForFunction(() => document.querySelectorAll('.photo').length === 8, {
        timeout: 120000,
        polling: 250,
      });
      const eightLayout = await page.evaluate(() => {
        const heights = [...document.querySelectorAll('.photo-pin')].map((pin) => {
          const match = (pin.title || '').match(/(\d+)\s*$/);
          return match ? Number(match[1]) : NaN;
        });
        return {
          pins: heights.length,
          heights,
          layoutHidden: document.querySelector('#photo-layout')?.hidden === true,
        };
      });
      const eightBands = countBands(eightLayout.heights.filter(Number.isFinite));
      assert(eightLayout.pins === 8, 'upgrade 8 张照片生成 8 个定位点');
      assert(!eightLayout.layoutHidden, 'upgrade 照片位置编辑器可见');
      assert(
        eightBands.low === 4 && eightBands.high === 4 && eightBands.mid === 0,
        `upgrade 8 张照片自动排成 2 层（${JSON.stringify(eightBands)}）`
      );

      const photos16 = await makeCanvasPhotos(page, photosDir, 16, 'upgrade-b');
      await upload.uploadFile(...photos16);
      await page.waitForFunction(() => document.querySelectorAll('.photo').length === 24, {
        timeout: 150000,
        polling: 250,
      });
      const layout24 = await page.evaluate(() => {
        const heights = [...document.querySelectorAll('.photo-pin')].map((pin) => {
          const match = (pin.title || '').match(/(\d+)\s*$/);
          return match ? Number(match[1]) : NaN;
        });
        return {
          tiles: document.querySelectorAll('.photo').length,
          pins: heights.length,
          heights,
          hint: document.querySelector('#photo-hint')?.textContent?.trim() || '',
          addDisabled: document.querySelector('#photo-add')?.disabled === true,
          layoutHidden: document.querySelector('#photo-layout')?.hidden === true,
        };
      });
      const bands24 = countBands(layout24.heights.filter(Number.isFinite));
      assert(layout24.tiles === 24 && layout24.pins === 24, 'upgrade 24 张照片全部挂载');
      assert(layout24.hint.includes('已放满 24 张') && layout24.addDisabled, 'upgrade 达到 24 张上限');
      assert(!layout24.layoutHidden, 'upgrade 24 张时位置编辑器可见');
      assert(
        bands24.low === 8 && bands24.mid === 8 && bands24.high === 8,
        `upgrade 24 张照片自动排成 3 层（${JSON.stringify(bands24)}）`
      );

      await page.$eval(
        '.photo input[data-action="caption"]',
        (element) => {
          element.value = '测试照片';
          element.dispatchEvent(new Event('input', { bubbles: true }));
        }
      );

      await page.$eval('#photo-stage', (element) => element.scrollIntoView({ block: 'center' }));
      await page.waitForFunction(
        () => {
          const stage = document.querySelector('#photo-stage');
          const pin = document.querySelector('.photo-pin[data-index="0"]');
          return Boolean(stage && pin && pin.getBoundingClientRect().width > 0 && pin.getBoundingClientRect().height > 0);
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
      await page.mouse.move(
        stageBox.x + stageBox.width * 0.82,
        stageBox.y + stageBox.height * 0.22,
        { steps: 6 }
      );
      await page.mouse.up();
      const dragged = await page.evaluate(() => ({
        angle: Number(document.querySelector('#photo-angle')?.value),
        height: Number(document.querySelector('#photo-height')?.value),
        note: document.querySelector('#photo-layout-note')?.textContent || '',
      }));
      assert(
        dragged.angle > 25 && dragged.height > 60 && dragged.note.includes('偏右'),
        `upgrade 树形画布拖拽定位生效（${dragged.angle}°, ${dragged.height}）`
      );

      await page.$eval('#photo-angle', (element) => {
        element.value = '62';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.$eval('#photo-height', (element) => {
        element.value = '74';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const adjusted = await page.evaluate(() => ({
        angle: Number(document.querySelector('#photo-angle')?.value),
        height: Number(document.querySelector('#photo-height')?.value),
        note: document.querySelector('#photo-layout-note')?.textContent || '',
      }));
      assert(
        adjusted.angle === 62 && adjusted.height === 74 && adjusted.note.includes('偏右'),
        'upgrade 左右/高低滑杆微调生效'
      );

      await page.focus('.photo-pin[data-index="0"]');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.down('Shift');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.up('Shift');
      const keyboardAdjusted = await page.evaluate(() => ({
        angle: Number(document.querySelector('#photo-angle')?.value),
        height: Number(document.querySelector('#photo-height')?.value),
      }));
      assert(
        keyboardAdjusted.angle === 65 && keyboardAdjusted.height === 84,
        `upgrade 方向键/Shift 微调生效（${keyboardAdjusted.angle}°, ${keyboardAdjusted.height}）`
      );

      await page.click('#photo-auto-layout');
      await sleep(150);
      const autoReset = await page.evaluate(() => ({
        angle: Number(document.querySelector('#photo-angle')?.value),
        height: Number(document.querySelector('#photo-height')?.value),
      }));
      assert(
        autoReset.angle !== keyboardAdjusted.angle || autoReset.height !== keyboardAdjusted.height,
        'upgrade 自动排布按钮可重排全部照片'
      );
      await page.$eval('#photo-angle', (element) => {
        element.value = '62';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.$eval('#photo-height', (element) => {
        element.value = '74';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await screenshot(page, 'product-upgrade-layout.png');
    }

    if (tier.key === 'classic') {
      await page.$eval(
        '.photo input[data-action="caption"]',
        (element) => {
          element.value = '测试照片';
          element.dispatchEvent(new Event('input', { bubbles: true }));
        }
      );
      await page.$eval('#photo-grid', (element) => element.scrollIntoView({ block: 'center' }));
      await screenshot(page, 'product-classic-builder.png');
    }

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
          const ready = Boolean(doc.body && doc.body.classList.contains('ready'));
          const intro = doc.querySelector('#intro');
          const introVisible = Boolean(intro && !intro.classList.contains('opening'));
          const statusHidden = Boolean(document.querySelector('#preview-status')?.hidden);
          return Boolean(
            canvas &&
              canvas.width > 100 &&
              canvas.height > 100 &&
              (ready || introVisible) &&
              statusHidden
          );
        } catch {
          return false;
        }
      },
      { timeout: 120000, polling: 300 }
    );
    const previewState = await page.evaluate(() => {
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
        ready: Boolean(doc.body && doc.body.classList.contains('ready')),
        introVisible: Boolean(
          doc.querySelector('#intro') && !doc.querySelector('#intro').classList.contains('opening')
        ),
        canvasWidth: canvas?.width || 0,
        canvasHeight: canvas?.height || 0,
        statusHidden: Boolean(document.querySelector('#preview-status')?.hidden),
        srcdocLength: (frame.getAttribute('srcdoc') || '').length,
        srcMode: (frame.getAttribute('src') || '').startsWith('blob:') ? 'blob' : 'srcdoc',
        recipient: config?.recipient || '',
        photos: Array.isArray(config?.photos) ? config.photos.length : -1,
        theme: config?.theme ?? -1,
      };
    });
    assert(previewState.statusHidden, `${tier.key} 预览加载层已隐藏`);
    assert(
      previewState.canvasWidth > 100 && previewState.canvasHeight > 100,
      `${tier.key} 预览 canvas 尺寸有效`
    );
    assert(
      previewState.srcdocLength > 100000 || previewState.srcMode === 'blob',
      `${tier.key} 预览使用完整单文件模板`
    );
    assert(previewState.recipient === '测试收礼人', `${tier.key} 预览注入称呼正确`);
    assert(previewState.photos === tier.maxPhotos, `${tier.key} 预览注入 ${tier.maxPhotos} 张照片`);
    assert(previewState.theme === 2, `${tier.key} 预览注入莓果主题`);

    if (!previewState.ready) {
      await page.evaluate(() => {
        const doc = document.querySelector('#preview-frame').contentDocument;
        const intro = doc?.querySelector('#intro');
        if (!intro) return;
        intro.dispatchEvent(
          new doc.defaultView.PointerEvent('pointerup', {
            bubbles: true,
            pointerType: 'touch',
          })
        );
      });
      await page.waitForFunction(
        () => {
          try {
            const doc = document.querySelector('#preview-frame').contentDocument;
            return Boolean(doc?.body?.classList.contains('ready'));
          } catch {
            return false;
          }
        },
        { timeout: 120000, polling: 250 }
      );
    }
    assert(true, `${tier.key} 预览拆开开场后正片就绪`);
    if (tier.key === 'upgrade') await screenshot(page, 'product-upgrade-preview.png');

    await page.click('#btn-close-preview');
    await page.waitForFunction(
      () =>
        document.querySelector('#preview')?.hidden &&
        document.querySelector('#preview-frame')?.getAttribute('srcdoc') === null,
      { timeout: 20000 }
    );
    assert(tracker.errors.length === 0, `${tier.key} 生成器/预览无控制台错误（${tracker.errors.join('；')}）`);
    assert(tracker.failed.length === 0, `${tier.key} 生成器/预览无失败资源（${tracker.failed.join('；')}）`);
    assert(tracker.external.length === 0, `${tier.key} 生成器/预览无外部请求（${tracker.external.join('；')}）`);
    runtimeErrors.push(...tracker.errors, ...tracker.failed, ...tracker.external);
    tracker.clear();

    await page.evaluate(() => {
      window.__payObserved = false;
      const pay = document.querySelector('#pay');
      if (pay) {
        const check = () => {
          if (!pay.hidden) window.__payObserved = true;
        };
        new MutationObserver(check).observe(pay, {
          attributes: true,
          attributeFilter: ['hidden', 'style', 'class'],
        });
        check();
      }
    });

    const client = await page.createCDPSession();
    await client.send('Page.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: downloadDir,
    });
    const beforeFiles = new Set(await fs.readdir(downloadDir));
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
    assert(outcome === 'result', `${tier.key} 点击生成后直接产出结果，不弹支付层（${outcome}）`);
    const resultState = await page.evaluate(() => ({
      payHidden: document.querySelector('#pay')?.hidden === true,
      payObserved: window.__payObserved === true,
      resultOpen: !document.querySelector('#result')?.hidden,
      resultSub: document.querySelector('.result-sub')?.textContent?.trim() || '',
      resultMeta: document.querySelector('#result-meta')?.textContent?.trim() || '',
      bodyText: document.body.innerText,
    }));
    assert(resultState.payHidden && !resultState.payObserved, `${tier.key} 整个生成过程支付层未打开`);
    assert(resultState.resultOpen, `${tier.key} 生成结果弹层正常显示`);
    assert(
      resultState.resultSub === '文件已开始下载，可自行部署或发给对方。',
      `${tier.key} 结果弹层副文案准确`
    );
    assert(resultState.resultMeta.includes('送给 测试收礼人'), `${tier.key} 结果弹层显示收礼人`);
    assert(!/5\.20/.test(resultState.bodyText), `${tier.key} 生成结果页不显示 5.20`);
    await screenshot(page, `product-${tier.key}-result.png`);

    const downloaded = await waitForNewHtml(downloadDir, beforeFiles, 90000);
    const html = await fs.readFile(downloaded, 'utf8');
    assert(html.includes('gift-config'), `${tier.key} 导出 HTML 含 gift-config`);
    assert(!html.includes('__GIFT_CONFIG__'), `${tier.key} 导出 HTML 无未替换占位符`);
    assert(!findBanned(html), `${tier.key} 导出 HTML 无禁用词/个人标识`);
    assert(!/5\.20/.test(html), `${tier.key} 导出 HTML 无 5.20 价格`);
    assert(
      Buffer.byteLength(html) > 400 * 1024 && Buffer.byteLength(html) < 12 * 1024 * 1024,
      `${tier.key} 导出 HTML 体积合理（${(Buffer.byteLength(html) / 1024).toFixed(1)} KB）`
    );
    assert(
      !/<\/?(?:script|link)[^>]*(?:src|href)=["']https?:/i.test(html),
      `${tier.key} 导出 HTML 无外部脚本或样式引用`
    );

    const config = extractGiftConfig(html);
    assert(Boolean(config), `${tier.key} 可解析导出配置`);
    assert(config?.recipient === '测试收礼人', `${tier.key} 导出称呼正确`);
    assert(config?.title === '献给测试收礼人的圣诞树', `${tier.key} 导出标题正确`);
    assert(config?.subtitle === '这是一棵测试树', `${tier.key} 导出副标题正确`);
    assert(config?.message === '圣诞快乐，测试收礼人。', `${tier.key} 导出祝福语正确`);
    assert(config?.signature === 'To 测试收礼人', `${tier.key} 导出署名正确`);
    assert(config?.fileName === '给测试收礼人的圣诞树', `${tier.key} 导出文件名正确`);
    assert(config?.theme === 2, `${tier.key} 导出主题为莓果`);
    assert(config?.intro === true, `${tier.key} 导出首次开场开关正确`);
    assert(config?.photos?.length === tier.maxPhotos, `${tier.key} 导出包含 ${tier.maxPhotos} 张照片`);
    assert(
      config?.photos?.every((photo) => photo.src.startsWith('data:image/jpeg')),
      `${tier.key} 照片已压缩为 JPEG data URL`
    );
    assert(config?.photos?.[0]?.caption === '测试照片', `${tier.key} 照片配文写入配置`);
    if (tier.key === 'classic') {
      assert(
        config.photos.every(
          (photo) =>
            Object.keys(photo).sort().join(',') === 'caption,src' &&
            !('angle' in photo) &&
            !('height' in photo)
        ),
        'classic 导出照片不包含手动角度/高度'
      );
    } else {
      assert(
        config.photos.every(
          (photo) => Number.isFinite(photo.angle) && Number.isFinite(photo.height)
        ),
        'upgrade 导出每张照片都包含角度/高度'
      );
      assert(
        config.photos[0].angle === 62 && config.photos[0].height === 74,
        'upgrade 导出保留手动调整位置（62°, 74）'
      );
    }
    assert(tracker.errors.length === 0, `${tier.key} 生成/下载过程无控制台错误（${tracker.errors.join('；')}）`);
    assert(tracker.failed.length === 0, `${tier.key} 生成/下载过程无失败资源（${tracker.failed.join('；')}）`);
    assert(tracker.external.length === 0, `${tier.key} 生成/下载过程无外部请求（${tracker.external.join('；')}）`);
    runtimeErrors.push(...tracker.errors, ...tracker.failed, ...tracker.external);

    return { exportedPath: downloaded, exportedHtml: html };
  } finally {
    await page.close().catch(() => {});
  }
}

async function exerciseExported(tier, exportedPath, browser) {
  console.log(`[${tier.key}] file:// 打开导出的单文件并校验照片墙…`);
  const { page, tracker } = await createPage(browser);
  try {
    const url = `${pathToFileURL(exportedPath).href}?intro=0&quality=low&debug=1`;
    await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    await waitForStableCanvas(page, 120000);
    const state = await page.evaluate(() => {
      const canvas = document.querySelector('#scene') || document.querySelector('canvas');
      const frames = (window.__treeDebug?.photoFrames || []).map((frame) => ({
        angle: frame.angle,
        height: frame.height,
      }));
      return {
        title: document.title,
        h1: document.querySelector('h1')?.textContent?.trim() || '',
        recipient: window.__treeDebug?.config?.recipient || '',
        titleConfig: window.__treeDebug?.config?.title || '',
        photoCount: window.__treeDebug?.config?.photos?.length ?? -1,
        frameCount: frames.length,
        frames,
        canvasWidth: canvas?.width || 0,
        canvasHeight: canvas?.height || 0,
      };
    });
    assert(state.title === '献给测试收礼人的圣诞树', `${tier.key} 导出文件标题正确`);
    assert(state.h1 === '献给测试收礼人的圣诞树', `${tier.key} 导出文件 H1 正确`);
    assert(state.recipient === '测试收礼人' && state.titleConfig === '献给测试收礼人的圣诞树', `${tier.key} 导出文件配置正确`);
    assert(state.photoCount === tier.maxPhotos, `${tier.key} 导出文件运行时照片数为 ${tier.maxPhotos}`);
    assert(state.frameCount === tier.maxPhotos, `${tier.key} 照片墙生成 ${tier.maxPhotos} 个相框`);
    assert(state.canvasWidth > 100 && state.canvasHeight > 100, `${tier.key} 导出文件 canvas 尺寸有效`);

    const validLayouts = state.frames.filter(
      (frame) => Number.isFinite(frame.angle) && Number.isFinite(frame.height)
    );
    assert(validLayouts.length === tier.maxPhotos, `${tier.key} 所有相框都有排布角度/高度`);
    if (tier.key === 'classic') {
      const heights = validLayouts.map((frame) => frame.height);
      const angles = validLayouts.map((frame) => frame.angle);
      const bands = countBands(heights);
      assert(
        bands.high === 0 && Math.max(...heights) - Math.min(...heights) < 10,
        `classic 6 张照片运行时自动排成单层弧形（高度 ${Math.min(...heights)}-${Math.max(...heights)}）`
      );
      assert(
        Math.max(...angles) - Math.min(...angles) > 15,
        'classic 照片沿弧形展开角度'
      );
    } else {
      assert(
        validLayouts[0].angle === 62 && validLayouts[0].height === 74,
        'upgrade 导出文件保留第 1 张照片手动位置'
      );
      const bands = countBands(validLayouts.map((frame) => frame.height));
      assert(
        bands.low > 0 && bands.mid > 0 && bands.high > 0,
        `upgrade 24 张照片运行时形成 3 层排布（${JSON.stringify(bands)}）`
      );
    }
    assert(tracker.errors.length === 0, `${tier.key} 导出文件无控制台错误（${tracker.errors.join('；')}）`);
    assert(tracker.failed.length === 0, `${tier.key} 导出文件无失败资源（${tracker.failed.join('；')}）`);
    assert(tracker.external.length === 0, `${tier.key} 导出文件离线无外部请求（${tracker.external.join('；')}）`);
    runtimeErrors.push(...tracker.errors, ...tracker.failed, ...tracker.external);
    await screenshot(page, `product-${tier.key}-exported.png`);
  } finally {
    await page.close().catch(() => {});
  }
}

async function exerciseRuntimeLimits(tier, exportedHtml, tempDir, browser) {
  const { page, tracker } = await createPage(browser);
  try {
    const count = tier.maxPhotos + 1;
    const photos = Array.from({ length: count }, (_, index) => ({
      src: TINY_PHOTO,
      caption: `p${index + 1}`,
      angle: 80,
      height: 90,
    }));
    const config = {
      ...extractGiftConfig(exportedHtml),
      recipient: '限制测试',
      title: '献给限制测试的圣诞树',
      photos,
    };
    const limitedHtml = injectGiftConfig(exportedHtml, config);
    const filePath = path.join(tempDir, `limit-${tier.key}.html`);
    await fs.writeFile(filePath, limitedHtml, 'utf8');
    const url = `${pathToFileURL(filePath).href}?intro=0&quality=low&debug=1`;
    await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    await waitForStableCanvas(page, 90000);
    const state = await page.evaluate(() => ({
      configPhotos: window.__treeDebug?.config?.photos?.length ?? -1,
      frames: (window.__treeDebug?.photoFrames || []).length,
      firstAngle: window.__treeDebug?.photoFrames?.[0]?.angle,
      firstHeight: window.__treeDebug?.photoFrames?.[0]?.height,
    }));
    assert(
      state.configPhotos === tier.maxPhotos && state.frames === tier.maxPhotos,
      `${tier.key} 单文件运行时最多只接收 ${tier.maxPhotos} 张照片`
    );
    if (tier.key === 'classic') {
      assert(
        state.firstAngle !== 80 && state.firstHeight !== 90,
        'classic 单文件运行时忽略手动位置并强制自动排布'
      );
    } else {
      assert(
        state.firstAngle === 80 && state.firstHeight === 90,
        'upgrade 单文件运行时保留手动位置'
      );
    }
    assert(tracker.errors.length === 0, `${tier.key} 照片上限测试无控制台错误`);
    runtimeErrors.push(...tracker.errors);
  } finally {
    await page.close().catch(() => {});
  }
}

async function main() {
  await fs.mkdir(SHOTS_DIR, { recursive: true });

  let manifest = null;
  try {
    manifest = JSON.parse(
      await fs.readFile(path.join(DIST_ROOT, 'build-manifest.json'), 'utf8')
    );
  } catch {
    manifest = null;
  }
  await verifyManifest(manifest);

  let browser;
  const tempDirs = [];
  try {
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
      console.log(`\n[${tier.key}] 解压并扫描${tier.label}…`);
      const zipPath = path.join(DIST_ROOT, tier.zipName);
      const zipStat = await fs.stat(zipPath).catch(() => null);
      assert(Boolean(zipStat && zipStat.size > 0), `${tier.key} ZIP 存在且非空`);
      if (!zipStat) continue;

      const zipBuffer = await fs.readFile(zipPath);
      const zipSha256 = sha256(zipBuffer);
      const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), `xd-product-${tier.key}-`));
      tempDirs.push(tempDir);
      const dir = path.join(tempDir, 'package');
      await fs.mkdir(dir, { recursive: true });
      extractZip(zipPath, dir);

      const extracted = await listFiles(dir);
      products.push({
        tier: tier.key,
        label: tier.label,
        zipName: tier.zipName,
        zipBytes: zipStat.size,
        sha256: zipSha256,
        fileCount: extracted.length,
        maxPhotos: tier.maxPhotos,
        layoutEditor: tier.layoutEditor,
        files: extracted.map((file) => file.relative),
      });

      await scanPackage(tier, dir);
      await exerciseSingleDefault(tier, dir, browser, tempDir, tier.key === 'classic');

      const builderResult = await exerciseBuilder(tier, dir, browser, tempDir);
      await exerciseExported(tier, builderResult.exportedPath, browser);
      await exerciseRuntimeLimits(tier, builderResult.exportedHtml, tempDir, browser);
    }
  } catch (error) {
    const message = error.stack || error.message || String(error);
    failures.push(`测试异常：${message}`);
    runtimeErrors.push(message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const dir of tempDirs) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    products,
    scans: scans.map((scan) => ({
      tier: scan.tier,
      files: scan.files,
      status: scan.status,
      banned: scan.banned,
      forbidden: scan.forbidden,
      qrFiles: scan.qrFiles,
    })),
    screenshots: [...new Set(screenshots)],
    tests: {
      total: checks.length,
      passed: checks.filter((item) => item.pass).length,
      failed: checks.filter((item) => !item.pass).length,
      failures,
      checks,
    },
    runtimeErrors,
    manualReplacements: [
      '买家自己的站点域名与分享图绝对地址（og:image 可按需自行添加）',
      '托管平台账号、仓库/项目名与自定义域名',
      '两档包默认关闭并解锁支付层，无需配置收款码，也不会二次收款',
    ],
  };

  await fs.mkdir(DIST_ROOT, { recursive: true });
  await fs.writeFile(
    path.join(DIST_ROOT, 'test-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8'
  );

  console.log('\n两档产品测试报告');
  console.log('────────────────────────────────────────');
  for (const product of products) {
    console.log(
      `${product.tier.padEnd(8)} ${product.zipName.padEnd(22)} ${(product.zipBytes / 1024).toFixed(1)} KB  ${product.fileCount} 个文件  ${product.sha256}`
    );
  }
  for (const scan of scans) {
    console.log(`扫描 ${scan.tier.padEnd(8)} ${scan.status}（${scan.files} 个文件）`);
  }
  console.log(`断言 ${report.tests.passed}/${report.tests.total} 通过`);
  if (failures.length) {
    console.log('\n失败项：');
    for (const failure of failures) console.log(`- ${failure}`);
  }
  console.log(`报告：${path.join(DIST_ROOT, 'test-report.json')}`);
  console.log(`截图：${[...new Set(screenshots)].length} 张`);
  if (failures.length) process.exitCode = 1;
}

await main();
