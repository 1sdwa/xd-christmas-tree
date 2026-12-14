import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST_ROOT = path.join(ROOT, 'dist', 'product');
const SHOTS_DIR = path.join(ROOT, 'shots');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const ZIP_NAMES = Object.freeze({
  starter: 'xd-tree-starter.zip',
  commercial: 'xd-tree-commercial.zip',
  pro: 'xd-tree-pro.zip',
});

const BANNED_PATTERN = /小邓|1sdwa|小青|发回给店主|生成链接|orders\/|shots\/|qa\//i;
const LANDING_BANNED_PATTERN =
  /5\.20|39\.9|69\.9|¥\s*99|加微信|微信咨询|扫码|发给我上线|专属链接|2\s*次修改|24\s*小时|二维码|微信/;
const DATA_URL_PATTERN =
  /data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*,(?:[a-z0-9+/=%._~-]+)/gi;
const FORBIDDEN_SEGMENTS = new Set(['.git', 'orders', 'shots', 'qa', 'dist', 'studio']);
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

const PRO_MARKETING_FILES = [
  '30秒演示视频脚本.md',
  '7天发布计划.md',
  '7条短视频脚本.md',
  '封面文案.md',
  '评论区置顶与自动回复.md',
  '文案与标签.md',
];

const checks = [];
const failures = [];
const products = [];
const scans = [];
const screenshots = [];
const runtimeErrors = [];

const assert = (condition, message) => {
  checks.push({ message, pass: Boolean(condition) });
  if (!condition) failures.push(message);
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
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full, relative)));
    } else if (entry.isFile()) {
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

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

function httpGet(port, requestPath, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const request = http.get(
      { hostname: '127.0.0.1', port, path: requestPath, timeout },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    request.on('timeout', () => request.destroy(new Error('HTTP 请求超时')));
    request.on('error', reject);
  });
}

async function waitForServer(port, timeout = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      const response = await httpGet(port, '/builder/', 1500);
      if (response.status === 200) return;
    } catch {
      /* server still starting */
    }
    await sleep(250);
  }
  throw new Error('静态服务器启动超时');
}

async function startServer(dir, port) {
  let logs = '';
  const child = spawn(process.execPath, ['scripts/serve.mjs'], {
    cwd: dir,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stdout?.on('data', (data) => {
    logs += data.toString();
  });
  child.stderr?.on('data', (data) => {
    logs += data.toString();
  });
  try {
    await waitForServer(port);
  } catch (error) {
    child.kill();
    throw new Error(`${error.message}\n${logs}`);
  }
  return { child, getLogs: () => logs };
}

async function stopServer(server) {
  if (!server?.child || server.child.exitCode !== null) return;
  const exited = new Promise((resolve) => server.child.once('exit', resolve));
  server.child.kill();
  await Promise.race([exited, sleep(3000)]);
  if (server.child.exitCode === null) server.child.kill('SIGKILL');
}

function trackPage(page) {
  const errors = [];
  const failed = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  return { errors, failed };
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

async function makeCanvasPhoto(page, outputDir) {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 700;
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 900, 700);
    gradient.addColorStop(0, '#f3c96b');
    gradient.addColorStop(1, '#1f4f8a');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 900, 700);
    context.fillStyle = 'rgba(255,255,255,0.92)';
    context.font = 'bold 120px sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('TEST', 450, 350);
    return canvas.toDataURL('image/png');
  });
  const file = path.join(outputDir, 'canvas-photo.png');
  await fs.writeFile(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
  return file;
}

async function waitForNewHtml(dir, beforeNames, timeout = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const names = await fs.readdir(dir).catch(() => []);
    for (const name of names.filter((item) => item.endsWith('.html') && !beforeNames.has(item))) {
      const full = path.join(dir, name);
      const stat = await fs.stat(full).catch(() => null);
      if (stat && stat.size > 0) {
        await sleep(250);
        const nextStat = await fs.stat(full).catch(() => null);
        if (nextStat && nextStat.size === stat.size) return full;
      }
    }
    await sleep(300);
  }
  throw new Error('等待成品 HTML 下载超时');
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

function hasBannedText(text) {
  return Boolean(text.replace(DATA_URL_PATTERN, 'data:[embedded]').match(BANNED_PATTERN));
}

async function screenshot(page, fileName) {
  const target = path.join(SHOTS_DIR, fileName);
  await page.screenshot({ path: target });
  screenshots.push(target);
}

async function scanExtracted(tier, dir) {
  const files = await listFiles(dir);
  const result = {
    tier,
    files: files.length,
    banned: [],
    forbidden: [],
    qrFiles: [],
    status: 'pass',
  };

  for (const file of files) {
    const segments = file.relative.split('/');
    for (const segment of segments) {
      if (FORBIDDEN_SEGMENTS.has(segment.toLowerCase())) {
        result.forbidden.push(file.relative);
        break;
      }
    }
    if (QR_LIKE_NAME.test(path.basename(file.relative))) result.qrFiles.push(file.relative);

    const buffer = await fs.readFile(file.full);
    if (isTextFile(file.full)) {
      const text = buffer.toString('utf8').replace(DATA_URL_PATTERN, 'data:[embedded]');
      const hit = text.match(BANNED_PATTERN)?.[0];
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
      if (!result.banned.some((item) => item.file === file.relative)) {
        if (/1sdwa/i.test(buffer.toString('latin1'))) {
          result.banned.push({ file: file.relative, term: '1sdwa' });
        }
      }
    }
  }

  if (result.banned.length || result.forbidden.length || result.qrFiles.length) {
    result.status = 'fail';
  }

  assert(result.banned.length === 0, `${tier} 无个人/内部路径字符串命中（${JSON.stringify(result.banned.slice(0, 3))}）`);
  assert(result.forbidden.length === 0, `${tier} 无 .git/orders/shots/qa/dist/studio 条目`);
  assert(result.qrFiles.length === 0, `${tier} 无收款码图片`);
  scans.push(result);
  return result;
}

async function verifyPackageStructure(tier, dir) {
  const rootEntries = await fs.readdir(dir, { withFileTypes: true });
  const hasRootIndex = rootEntries.some((entry) => entry.isFile() && entry.name === 'index.html');
  assert(hasRootIndex, `${tier} ZIP 根目录直接包含 index.html`);

  let wrapped = false;
  if (!hasRootIndex) {
    for (const entry of rootEntries) {
      if (entry.isDirectory() && (await exists(path.join(dir, entry.name, 'index.html')))) {
        wrapped = true;
      }
    }
  }
  assert(!wrapped, `${tier} ZIP 没有多套一层目录`);

  const allFiles = await listFiles(dir);
  const paths = new Set(allFiles.map((file) => file.relative));
  const requiredCommon = ['index.html', 'README-买家版.md'];
  for (const item of requiredCommon) {
    assert(paths.has(item), `${tier} 包含 ${item}`);
  }

  if (tier === 'starter') {
    for (const item of [
      'docs/部署教程.md',
      'docs/自定义指南.md',
      'docs/常见问题.md',
      'docs/授权说明.md',
    ]) {
      assert(paths.has(item), `starter 包含 ${item}`);
    }
    for (const forbidden of ['builder', 'landing', 'js', 'css', 'vendor', 'scripts']) {
      const present = allFiles.some(
        (file) => file.relative === forbidden || file.relative.startsWith(`${forbidden}/`)
      );
      assert(!present, `starter 不包含 ${forbidden}/`);
    }
    const html = await fs.readFile(path.join(dir, 'index.html'), 'utf8');
    const config = extractGiftConfig(html);
    assert(config?.recipient === '最特别的你', 'starter 默认称呼为“最特别的你”');
    assert(config?.title === '献给最特别的你', 'starter 默认标题为“献给最特别的你”');
    assert(!hasBannedText(html), 'starter 单文件无个人字符串');
    return;
  }

  for (const item of [
    'builder/index.html',
    'builder/builder.js',
    'builder/template.html',
    'builder/pay.config.json',
    'landing/index.html',
    'landing/landing.css',
    'js/main.js',
    'css/style.css',
    'vendor/three/three.module.js',
    'sw.js',
    'manifest.webmanifest',
    'assets/og.png',
    'scripts/build-single.mjs',
    'scripts/build-builder.mjs',
    'scripts/build-studio.mjs',
    'scripts/serve.mjs',
    'docs/部署教程.md',
    'docs/自定义指南.md',
    'docs/常见问题.md',
    'docs/授权说明.md',
  ]) {
    assert(paths.has(item), `${tier} 包含 ${item}`);
  }

  const payConfigPath = path.join(dir, 'builder/pay.config.json');
  const payConfig = JSON.parse(await fs.readFile(payConfigPath, 'utf8'));
  assert(payConfig.demo === true, `${tier} pay.config.json 默认 demo=true`);
  assert(Number(payConfig.price) === 5.2, `${tier} pay.config.json 默认价格 5.20`);

  const packageJson = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8'));
  assert(
    Boolean(packageJson.devDependencies?.esbuild),
    `${tier} package.json 声明 esbuild 依赖`
  );
  assert(Boolean(packageJson.devDependencies?.three), `${tier} package.json 声明 three 依赖`);

  const builderDir = path.join(dir, 'builder');
  for (const key of ['wechatQr', 'alipayQr']) {
    const qrPath = typeof payConfig[key] === 'string' ? payConfig[key].replace(/^\.\//, '') : '';
    const existsQr = qrPath ? await exists(path.resolve(builderDir, qrPath)) : false;
    assert(!existsQr, `${tier} 不含真实 ${key} 收款码`);
  }

  const templateHtml = await fs.readFile(path.join(dir, 'builder/template.html'), 'utf8');
  const templateConfig = extractGiftConfig(templateHtml);
  assert(Boolean(templateConfig), `${tier} builder/template.html 含 gift-config`);
  assert(!hasBannedText(templateHtml), `${tier} 生成器模板无个人字符串`);

  const builderIndexHtml = await fs.readFile(path.join(dir, 'builder/index.html'), 'utf8');
  assert(
    builderIndexHtml.includes('<p class="result-sub">文件已开始下载，可自行部署或发给对方。</p>'),
    `${tier} 生成器结果副文案为“文件已开始下载，可自行部署或发给对方。”`
  );
  assert(
    builderIndexHtml.includes('所有内容只在这台设备上生成。生成后可直接下载单文件 HTML，可自行部署或发给对方。'),
    `${tier} 生成器隐私说明为本地下载与自助部署`
  );
  assert(!builderIndexHtml.includes('发回给店主'), `${tier} 生成器不含旧商家代发文案`);
  assert(!builderIndexHtml.includes('生成链接'), `${tier} 生成器不含旧“生成链接”文案`);

  const landingHtml = await fs.readFile(path.join(dir, 'landing/index.html'), 'utf8');
  const landingCss = await fs.readFile(path.join(dir, 'landing/landing.css'), 'utf8');
  assert(landingHtml.includes('礼物服务落地页模板'), `${tier} landing 为礼物服务落地页模板`);
  for (const placeholder of ['【你的品牌名】', '【你的价格】', '【你的联系方式】', '【你的收款方式】']) {
    assert(landingHtml.includes(placeholder), `${tier} landing 包含占位符 ${placeholder}`);
  }
  assert(
    landingHtml.includes('<link rel="stylesheet" href="./landing.css" />'),
    `${tier} landing 引用包内独立 landing.css`
  );
  const sourceLandingHtml = await fs.readFile(
    path.join(ROOT, 'product/source/landing-template.html'),
    'utf8'
  );
  const sourceLandingCss = await fs.readFile(
    path.join(ROOT, 'product/source/landing.css'),
    'utf8'
  );
  assert(
    landingHtml === sourceLandingHtml,
    `${tier} landing/index.html 与 product/source/landing-template.html 完全一致`
  );
  assert(
    landingCss === sourceLandingCss,
    `${tier} landing/landing.css 与 product/source/landing.css 完全一致`
  );
  for (const selector of [
    '.contact',
    '.contact-line',
    '.contact-value',
    '.copy',
    '.qr-box',
    '.price-grid',
    '.steps',
    '.gallery',
  ]) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert(
      new RegExp(`${escaped}(?![\\w-])`).test(landingCss),
      `${tier} landing.css 包含模板所需选择器 ${selector}`
    );
  }
  const landingCssBannedHit = landingCss.match(LANDING_BANNED_PATTERN)?.[0] || '';
  assert(
    !landingCssBannedHit,
    `${tier} landing.css 不含旧定制价格/服务承诺（命中：${landingCssBannedHit || '无'}）`
  );
  const landingStaticHit = landingHtml.match(LANDING_BANNED_PATTERN)?.[0] || '';
  assert(
    !landingStaticHit,
    `${tier} landing 不含旧定制价格/服务承诺（命中：${landingStaticHit || '无'}）`
  );

  const license = await fs.readFile(path.join(dir, 'docs/授权说明.md'), 'utf8');
  if (tier === 'commercial') {
    assert(/一个购买主体/.test(license), 'commercial 授权限一个购买主体');
    assert(/一个主要生产站点/.test(license), 'commercial 授权限一个主要生产站点');
    assert(
      /客户交付|客户制作/.test(license) && /(?:不得|不允许)[^\n]*转售/.test(license),
      'commercial 授权允许客户交付且禁止转售源包'
    );
  } else {
    const forbiddenSection = (license.split(/^##\s*三、不允许/m)[1] || '').split(/^##\s/m)[0];
    const contradictoryLine = forbiddenSection
      .split(/\r?\n/)
      .some((line) => /^-\s*允许/.test(line.trim()) && /转售|再分发/.test(line));
    assert(Boolean(forbiddenSection.trim()), 'pro 授权包含“三、不允许”章节');
    assert(!contradictoryLine, 'pro 授权“不允许”章节无允许转售源包的矛盾条款');
    assert(
      /^-\s*不允许其他独立主体以自己名义转售或再分发源包/m.test(forbiddenSection),
      'pro 授权明确不允许其他独立主体转售或再分发源包'
    );
    assert(
      /多个客户/.test(license) && /多个独立实例|多个独立站点/.test(license),
      'pro 授权允许为多个客户/多站点交付'
    );
    assert(/(?:不得|不允许)[^\n]*转售/.test(license), 'pro 授权禁止转售源包');
  }

  const marketingFiles = allFiles
    .filter((file) => file.relative.startsWith('marketing/product/'))
    .map((file) => file.relative.replace('marketing/product/', ''));

  if (tier === 'commercial') {
    assert(
      !allFiles.some((file) => file.relative === 'marketing' || file.relative.startsWith('marketing/')),
      'commercial 不含 marketing 内容包'
    );
  }

  if (tier === 'pro') {
    assert(marketingFiles.length === PRO_MARKETING_FILES.length, 'pro 含营销六件套');
    for (const name of PRO_MARKETING_FILES) {
      assert(marketingFiles.includes(name), `pro 含 marketing/product/${name}`);
    }
    assert(paths.has('marketing/使用说明.md'), 'pro 含 marketing/使用说明.md');
    assert(paths.has('docs/运营与上架指南.md'), 'pro 含 docs/运营与上架指南.md');
    assert(paths.has('docs/一年更新说明.md'), 'pro 含 docs/一年更新说明.md');

    const marketingGuide = await fs.readFile(path.join(dir, 'marketing/使用说明.md'), 'utf8');
    assert(!marketingGuide.includes('5.20'), 'pro marketing/使用说明.md 不再出现 5.20 档位说明');
    assert(
      ['39.9', '129', '299'].every((price) => marketingGuide.includes(price)),
      'pro marketing/使用说明.md 统一为 39.9 / 129 / 299 三档口径'
    );
    for (const name of PRO_MARKETING_FILES) {
      assert(marketingGuide.includes(name), `pro marketing/使用说明.md 列出 ${name}`);
    }

    const marketingContents = new Map();
    for (const name of PRO_MARKETING_FILES) {
      const content = await fs.readFile(path.join(dir, 'marketing/product', name), 'utf8');
      marketingContents.set(name, content);
      assert(!content.includes('5.20'), `pro marketing/product/${name} 不含旧 5.20 售卖档位`);
      assert(!content.includes('发回给店主'), `pro marketing/product/${name} 不含旧商家代发流程`);
      assert(!content.includes('生成链接'), `pro marketing/product/${name} 不含旧“生成链接”文案`);
    }

    const script7 = marketingContents.get('7条短视频脚本.md') || '';
    const d5Section = (script7.split(/^##\s*D5/m)[1] || '').split(/^##\s/m)[0];
    assert(
      ['39.9', '129', '299'].every((price) => d5Section.includes(price)),
      'pro D5 短视频脚本已改为三档价格对比'
    );
    const script30 = marketingContents.get('30秒演示视频脚本.md') || '';
    assert(
      ['39.9', '129', '299'].every((price) => script30.includes(price)),
      'pro 30秒演示脚本包含三档价格'
    );
    assert(
      !/结果弹层[^\n]*(?:文件名|显示下载的)/.test(script30),
      'pro 30秒演示脚本不声称结果弹层显示 HTML 文件名'
    );
  }
}

async function exerciseStarter(tier, dir, browser) {
  const page = await browser.newPage();
  const tracker = trackPage(page);
  const externalRequests = [];
  page.on('request', (request) => {
    const url = request.url();
    if (!/^(?:file:|data:|blob:|about:)/.test(url)) externalRequests.push(url);
  });

  try {
    await page.setViewport({
      width: 393,
      height: 852,
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const indexPath = path.join(dir, 'index.html');
    const url = `${pathToFileURL(indexPath).href}?intro=0&quality=low&debug=1`;
    await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    await waitForStableCanvas(page, 90000);

    const state = await page.evaluate(() => {
      const canvas = document.querySelector('#scene') || document.querySelector('canvas');
      return {
        title: document.title,
        h1: document.querySelector('h1')?.textContent?.trim() || '',
        canvasWidth: canvas?.width || 0,
        canvasHeight: canvas?.height || 0,
        ready: document.body.classList.contains('ready'),
        recipient: window.__treeDebug?.config?.recipient || '',
        debugTitle: window.__treeDebug?.config?.title || '',
      };
    });
    assert(state.title === '献给最特别的你', 'starter file:// 页面标题中性');
    assert(state.h1 === '献给最特别的你', 'starter file:// 页面 H1 中性');
    assert(state.recipient === '最特别的你', 'starter file:// 默认配置中性');
    assert(state.debugTitle === '献给最特别的你', 'starter 调试配置标题中性');
    assert(state.canvasWidth > 100 && state.canvasHeight > 100, 'starter 离线 canvas 宽高 > 100');
    assert(tracker.errors.length === 0, `starter 无控制台错误（${tracker.errors.join('；')}）`);
    assert(externalRequests.length === 0, 'starter 离线打开无外部网络请求');
    runtimeErrors.push(...tracker.errors);
    await screenshot(page, `product-${tier}.png`);
  } finally {
    await page.close().catch(() => {});
  }
}

async function exerciseLanding(tier, base, browser) {
  const page = await browser.newPage();
  const tracker = trackPage(page);
  try {
    for (const [label, width, height] of [
      ['mobile', 390, 844],
      ['desktop', 1440, 900],
    ]) {
      await page.setViewport({
        width,
        height,
        deviceScaleFactor: 1,
        isMobile: label === 'mobile',
        hasTouch: label === 'mobile',
      });
      await page.goto(`${base}/landing/`, { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction(
        () =>
          [...document.querySelectorAll('.gallery img')].every(
            (img) => img.complete && img.naturalWidth > 0
          ),
        { timeout: 30000, polling: 200 }
      );
      await page.waitForFunction(
        () => {
          const visible = [...document.querySelectorAll('.reveal')].filter((element) => {
            const rect = element.getBoundingClientRect();
            return rect.bottom > 0 && rect.top < window.innerHeight;
          });
          return (
            visible.length > 0 &&
            visible.every(
              (element) =>
                element.classList.contains('in') &&
                parseFloat(getComputedStyle(element).opacity) > 0.99
            )
          );
        },
        { timeout: 10000, polling: 100 }
      );

      const state = await page.evaluate(() => {
        const text = document.body.innerText;
        const gallery = [...document.querySelectorAll('.gallery img')];
        const aboveFoldReveals = [...document.querySelectorAll('.reveal')].filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.bottom > 0 && rect.top < window.innerHeight;
        });
        const styleOf = (selector) => {
          const element = document.querySelector(selector);
          return element ? getComputedStyle(element) : null;
        };
        const columnCount = (selector) => {
          const element = document.querySelector(selector);
          if (!element) return 0;
          const style = getComputedStyle(element);
          if (style.display !== 'grid') return 0;
          return style.gridTemplateColumns.split(/\s+/).filter(Boolean).length;
        };
        const priceGridStyle = styleOf('.price-grid');
        const contactStyle = styleOf('.contact');
        const contactLineStyle = styleOf('.contact-line');
        const contactValueStyle = styleOf('.contact-value');
        const copyStyle = styleOf('.copy');
        const qrBoxStyle = styleOf('.qr-box');
        const headNavStyle = styleOf('.head-nav');
        return {
          title: document.title,
          h1: document.querySelector('h1')?.textContent?.replace(/\s+/g, ' ').trim() || '',
          text,
          placeholders: ['【你的品牌名】', '【你的价格】', '【你的联系方式】', '【你的收款方式】'].filter(
            (item) => text.includes(item)
          ),
          galleryCount: gallery.length,
          galleryLoaded: gallery.every((img) => img.complete && img.naturalWidth > 0),
          steps: document.querySelectorAll('.steps li').length,
          faqCount: document.querySelectorAll('.faq details').length,
          hasHero: Boolean(document.querySelector('.hero')),
          hasPrivacy: Boolean(document.querySelector('.privacy')),
          hasContact: Boolean(document.querySelector('#contact')),
          priceGridDisplay: priceGridStyle?.display || '',
          priceGridColumns: columnCount('.price-grid'),
          stepsColumns: columnCount('.steps'),
          galleryColumns: columnCount('.gallery'),
          contactDisplay: contactStyle?.display || '',
          contactColumns: columnCount('.contact'),
          contactLineDisplay: contactLineStyle?.display || '',
          contactValueBorderStyle: contactValueStyle?.borderStyle || '',
          copyMinHeight: parseFloat(copyStyle?.minHeight || '0'),
          qrBoxBorderStyle: qrBoxStyle?.borderStyle || '',
          qrBoxWidth: parseFloat(qrBoxStyle?.width || '0'),
          headNavDisplay: headNavStyle?.display || '',
          revealAboveFoldCount: aboveFoldReveals.length,
          revealVisibleCount: aboveFoldReveals.filter(
            (element) =>
              element.classList.contains('in') &&
              parseFloat(getComputedStyle(element).opacity) > 0.99
          ).length,
          overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
        };
      });

      assert(state.title.includes('礼物服务落地页模板'), `${tier} 落地页 ${label} 标题为中性模板`);
      assert(state.h1.length > 0, `${tier} 落地页 ${label} 包含主张标题`);
      for (const placeholder of ['【你的品牌名】', '【你的价格】', '【你的联系方式】', '【你的收款方式】']) {
        assert(
          state.placeholders.includes(placeholder),
          `${tier} 落地页 ${label} 显示占位符 ${placeholder}`
        );
      }
      const bannedHit = state.text.match(LANDING_BANNED_PATTERN)?.[0] || '';
      assert(
        !bannedHit,
        `${tier} 落地页 ${label} 无旧定制价格/服务承诺（命中：${bannedHit || '无'}）`
      );
      assert(
        state.galleryCount === 3 && state.galleryLoaded,
        `${tier} 落地页 ${label} 三张主题样例图加载成功`
      );
      assert(state.steps === 4, `${tier} 落地页 ${label} 包含 4 步流程`);
      assert(state.faqCount >= 4, `${tier} 落地页 ${label} 包含 FAQ`);
      assert(
        state.hasHero && state.hasPrivacy && state.hasContact,
        `${tier} 落地页 ${label} 包含主张、隐私与联系区`
      );
      assert(
        state.priceGridDisplay === 'grid' &&
          state.priceGridColumns === (label === 'mobile' ? 1 : 3),
        `${tier} 落地页 ${label} 服务卡网格列数正确（${state.priceGridColumns}）`
      );
      assert(
        state.stepsColumns === (label === 'mobile' ? 1 : 4),
        `${tier} 落地页 ${label} 四步流程网格列数正确（${state.stepsColumns}）`
      );
      assert(
        state.galleryColumns === (label === 'mobile' ? 1 : 3),
        `${tier} 落地页 ${label} 主题样例网格列数正确（${state.galleryColumns}）`
      );
      assert(
        state.contactDisplay === 'grid' &&
          state.contactColumns === (label === 'mobile' ? 1 : 2),
        `${tier} 落地页 ${label} 联系区网格列数正确（${state.contactColumns}）`
      );
      assert(
        state.contactLineDisplay === 'flex',
        `${tier} 落地页 ${label} 联系方式行使用 flex 样式`
      );
      assert(
        state.contactValueBorderStyle === 'dashed',
        `${tier} 落地页 ${label} 联系方式占位框有虚线样式`
      );
      assert(
        state.copyMinHeight >= 44,
        `${tier} 落地页 ${label} 复制按钮最小高度 ≥ 44px（${state.copyMinHeight}）`
      );
      assert(
        state.qrBoxBorderStyle === 'dashed' && state.qrBoxWidth > 100,
        `${tier} 落地页 ${label} 收款占位区样式正常（${state.qrBoxBorderStyle}，${state.qrBoxWidth}px）`
      );
      assert(
        state.headNavDisplay === (label === 'mobile' ? 'none' : 'flex'),
        `${tier} 落地页 ${label} 导航响应式样式正常（${state.headNavDisplay}）`
      );
      assert(
        state.revealAboveFoldCount > 0 &&
          state.revealVisibleCount === state.revealAboveFoldCount,
        `${tier} 落地页 ${label} 首屏 reveal 内容淡入可见（${state.revealVisibleCount}/${state.revealAboveFoldCount}）`
      );
      assert(
        state.overflow <= 1,
        `${tier} 落地页 ${label} 无横向溢出（${state.overflow}px）`
      );
      assert(
        tracker.errors.length === 0,
        `${tier} 落地页 ${label} 无控制台错误（${tracker.errors.join('；')}）`
      );
      assert(
        tracker.failed.length === 0,
        `${tier} 落地页 ${label} 无 404/失败资源（${tracker.failed.join('；')}）`
      );
      runtimeErrors.push(...tracker.errors, ...tracker.failed);
      tracker.errors.length = 0;
      tracker.failed.length = 0;
      await screenshot(page, `product-${tier}-landing-${label}.png`);
    }
  } finally {
    await page.close().catch(() => {});
  }
}

async function exerciseBuilderTier(tier, dir, port, browser) {
  const server = await startServer(dir, port);
  const base = `http://127.0.0.1:${port}`;
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), `xd-product-${tier}-work-`));
  let page;
  try {
    const rootResponse = await httpGet(port, '/');
    assert(rootResponse.status === 200 && rootResponse.body.includes('献给最特别的你'), `${tier} 根页 HTTP 200 且文案中性`);

    const builderResponse = await httpGet(port, '/builder/');
    assert(builderResponse.status === 200 && builderResponse.body.includes('builder-form'), `${tier} /builder/ HTTP 200`);

    const payResponse = await httpGet(port, '/builder/pay.config.json');
    let servedPayConfig = null;
    try {
      servedPayConfig = JSON.parse(payResponse.body);
    } catch {
      servedPayConfig = null;
    }
    assert(
      payResponse.status === 200 && servedPayConfig?.demo === true,
      `${tier} 静态服务提供的 pay.config.json 为 demo=true`
    );

    const landingResponse = await httpGet(port, '/landing/');
    assert(landingResponse.status === 200, `${tier} /landing/ HTTP 200`);

    page = await browser.newPage();
    const tracker = trackPage(page);
    await page.setViewport({
      width: 393,
      height: 852,
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });

    await page.goto(`${base}/?intro=0&quality=low&debug=1`, {
      waitUntil: 'networkidle0',
      timeout: 90000,
    });
    await waitForStableCanvas(page, 90000);
    const rootState = await page.evaluate(() => {
      const canvas = document.querySelector('#scene') || document.querySelector('canvas');
      return {
        title: document.title,
        h1: document.querySelector('h1')?.textContent?.trim() || '',
        canvasWidth: canvas?.width || 0,
        canvasHeight: canvas?.height || 0,
        recipient: window.__treeDebug?.config?.recipient || '',
      };
    });
    assert(rootState.title === '献给最特别的你', `${tier} 根页标题中性`);
    assert(rootState.h1 === '献给最特别的你', `${tier} 根页 H1 中性`);
    assert(rootState.recipient === '最特别的你', `${tier} 根页默认配置中性`);
    assert(rootState.canvasWidth > 100 && rootState.canvasHeight > 100, `${tier} 根页 canvas 正常`);
    assert(tracker.errors.length === 0, `${tier} 根页无控制台错误（${tracker.errors.join('；')}）`);
    assert(tracker.failed.length === 0, `${tier} 根页无 404/失败资源（${tracker.failed.join('；')}）`);
    runtimeErrors.push(...tracker.errors, ...tracker.failed);
    tracker.errors.length = 0;
    tracker.failed.length = 0;
    await screenshot(page, `product-${tier}-root.png`);

    await page.goto(`${base}/builder/`, { waitUntil: 'networkidle0', timeout: 90000 });
    await page.waitForSelector('#builder-form', { timeout: 15000 });
    await page.waitForFunction(
      () => document.querySelector('#btn-generate-label')?.textContent?.includes('5.20'),
      { timeout: 15000 }
    );
    const generateLabel = await page.$eval('#btn-generate-label', (el) => el.textContent.trim());
    assert(generateLabel.includes('5.20'), `${tier} 生成按钮显示 5.20`);

    await setInput(page, '#recipient', '测试收礼人');
    const autoTitle = await page.$eval('#title', (el) => el.value);
    assert(autoTitle === '献给测试收礼人的圣诞树', `${tier} 称呼自动生成标题`);
    await setInput(page, '#title', '献给测试收礼人的圣诞树');
    await setInput(page, '#subtitle', '这是一棵测试树');
    await setInput(page, '#message', '圣诞快乐，测试收礼人。');
    await setInput(page, '#signature', 'To 测试收礼人');
    await page.click('.theme[data-theme="2"]');

    const photoPath = await makeCanvasPhoto(page, workDir);
    const upload = await page.$('#photo-input');
    await upload.uploadFile(photoPath);
    await page.waitForFunction(() => document.querySelectorAll('.photo').length === 1, {
      timeout: 60000,
    });
    await page.$eval(
      '.photo input[data-action="caption"]',
      (el) => {
        el.value = '测试照片';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    );
    assert(true, `${tier} 1 张 canvas 照片完成压缩并挂载`);

    await page.$eval('#photo-grid', (el) => el.scrollIntoView({ block: 'center' }));
    await screenshot(page, `product-${tier}-builder.png`);

    await page.click('#btn-preview');
    await page.waitForSelector('#preview:not([hidden])', { timeout: 60000 });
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
      { timeout: 90000, polling: 300 }
    );
    const previewState = await page.evaluate(() => {
      const frame = document.querySelector('#preview-frame');
      const doc = frame.contentDocument;
      const canvas = doc.querySelector('#scene') || doc.querySelector('canvas');
      return {
        ready: Boolean(doc.body && doc.body.classList.contains('ready')),
        introVisible: Boolean(
          doc.querySelector('#intro') && !doc.querySelector('#intro').classList.contains('opening')
        ),
        canvasWidth: canvas?.width || 0,
        canvasHeight: canvas?.height || 0,
        statusHidden: Boolean(document.querySelector('#preview-status')?.hidden),
        srcdocLength: (frame.getAttribute('srcdoc') || '').length,
        mode: frame.getAttribute('src') ? 'src' : 'srcdoc',
      };
    });
    assert(
      previewState.ready || previewState.introVisible,
      `${tier} 预览已渲染（开场或正片）`
    );
    assert(
      previewState.canvasWidth > 100 && previewState.canvasHeight > 100,
      `${tier} 预览 canvas 宽高 > 100`
    );
    assert(previewState.statusHidden, `${tier} 预览加载层已隐藏`);
    assert(previewState.srcdocLength > 100000, `${tier} 预览使用完整模板`);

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
        { timeout: 20000, polling: 200 }
      );
      await sleep(1800);
    }

    const previewReady = await page.evaluate(() => {
      const frame = document.querySelector('#preview-frame');
      const doc = frame.contentDocument;
      const canvas = doc.querySelector('#scene') || doc.querySelector('canvas');
      const configNode = doc.querySelector('#gift-config');
      let config = null;
      try {
        config = JSON.parse(configNode?.textContent || 'null');
      } catch {
        config = null;
      }
      return {
        ready: Boolean(doc.body && doc.body.classList.contains('ready')),
        canvasWidth: canvas?.width || 0,
        canvasHeight: canvas?.height || 0,
        recipient: config?.recipient || '',
        photos: Array.isArray(config?.photos) ? config.photos.length : -1,
        theme: config?.theme ?? -1,
      };
    });
    assert(previewReady.ready, `${tier} 拆开预览开场后正片已就绪`);
    assert(
      previewReady.canvasWidth > 100 && previewReady.canvasHeight > 100,
      `${tier} 预览正片 canvas 宽高 > 100`
    );
    assert(previewReady.recipient === '测试收礼人', `${tier} 预览注入称呼正确`);
    assert(previewReady.photos === 1, `${tier} 预览注入 1 张照片`);
    assert(previewReady.theme === 2, `${tier} 预览注入莓果主题`);
    await screenshot(page, `product-${tier}-preview.png`);

    await page.click('#btn-close-preview');
    await page.waitForFunction(
      () =>
        document.querySelector('#preview')?.hidden &&
        document.querySelector('#preview-frame')?.getAttribute('srcdoc') === null,
      { timeout: 15000 }
    );
    assert(true, `${tier} 预览可正常关闭`);
    assert(tracker.errors.length === 0, `${tier} 生成器/预览无控制台错误（${tracker.errors.join('；')}）`);
    assert(tracker.failed.length === 0, `${tier} 生成器/预览无 404/失败资源（${tracker.failed.join('；')}）`);
    runtimeErrors.push(...tracker.errors, ...tracker.failed);
    tracker.errors.length = 0;
    tracker.failed.length = 0;

    const client = await page.createCDPSession();
    await client.send('Page.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: workDir,
    });
    const beforeFiles = new Set(await fs.readdir(workDir));

    await page.click('#btn-generate');
    await page.waitForSelector('#pay:not([hidden])', { timeout: 15000 });
    const payState = await page.evaluate(() => ({
      methodVisible: !document.querySelector('#pay-step-method').hidden,
      confirmHidden: document.querySelector('#pay-step-confirm').hidden,
      price: document.querySelector('#pay-step-method [data-price]')?.textContent?.trim(),
      amountInputs: document.querySelectorAll('#pay input, #pay textarea, #pay select').length,
    }));
    assert(payState.methodVisible && payState.confirmHidden, `${tier} 支付层先显示支付方式`);
    assert(payState.price === '¥5.20', `${tier} 支付层显示 ¥5.20`);
    assert(payState.amountInputs === 0, `${tier} 支付层没有金额输入框`);
    await screenshot(page, `product-${tier}-payment.png`);

    await page.click('[data-method="wechat"]');
    await page.waitForSelector('#pay-step-confirm:not([hidden])', { timeout: 10000 });
    await page.waitForFunction(
      () =>
        !document.querySelector('#btn-paid').disabled &&
        document.querySelector('#pay-qr-status')?.textContent?.includes('演示模式'),
      { timeout: 15000 }
    );
    const confirmState = await page.evaluate(() => ({
      instruction: document.querySelector('#pay-instruction')?.textContent?.trim() || '',
      status: document.querySelector('#pay-qr-status')?.textContent?.trim() || '',
      paidDisabled: document.querySelector('#btn-paid').disabled,
      qrVisible: !document.querySelector('#pay-qr').hidden,
    }));
    assert(confirmState.instruction.includes('微信'), `${tier} 微信确认页提示正确`);
    assert(confirmState.status.includes('演示模式'), `${tier} demo 模式给出明确提示`);
    assert(confirmState.paidDisabled === false, `${tier} demo 模式可继续生成`);
    assert(confirmState.qrVisible === false, `${tier} demo 模式不展示真实二维码`);

    await page.click('#btn-paid');
    await page.waitForSelector('#result:not([hidden])', { timeout: 90000 });
    const downloadedPath = await waitForNewHtml(workDir, beforeFiles, 60000);
    const html = await fs.readFile(downloadedPath, 'utf8');
    assert(html.includes('gift-config'), `${tier} 导出的 HTML 含 gift-config`);
    assert(!html.includes('__GIFT_CONFIG__'), `${tier} 导出的 HTML 无未替换占位符`);
    assert(!hasBannedText(html), `${tier} 导出的 HTML 无个人字符串`);
    assert(Buffer.byteLength(html) < 6 * 1024 * 1024, `${tier} 导出 HTML < 6MB`);

    const config = extractGiftConfig(html);
    assert(config?.recipient === '测试收礼人', `${tier} 导出称呼正确`);
    assert(config?.title === '献给测试收礼人的圣诞树', `${tier} 导出标题正确`);
    assert(config?.subtitle === '这是一棵测试树', `${tier} 导出副标题正确`);
    assert(config?.message === '圣诞快乐，测试收礼人。', `${tier} 导出祝福语正确`);
    assert(config?.signature === 'To 测试收礼人', `${tier} 导出署名正确`);
    assert(config?.theme === 2, `${tier} 导出主题为莓果`);
    assert(config?.intro === true, `${tier} 导出开场开关正确`);
    assert(config?.photos?.length === 1, `${tier} 导出包含 1 张照片`);
    assert(
      Boolean(config?.photos?.[0]?.src?.startsWith('data:image/jpeg')),
      `${tier} 照片已压缩为 JPEG data URL`
    );
    assert(config?.photos?.[0]?.caption === '测试照片', `${tier} 照片配文写入配置`);
    assert(
      typeof config?.fileName === 'string' && config.fileName.includes('测试收礼人'),
      `${tier} 导出文件名包含收礼人`
    );

    await screenshot(page, `product-${tier}-result.png`);
    assert(tracker.errors.length === 0, `${tier} 生成/下载流程无控制台错误（${tracker.errors.join('；')}）`);
    assert(tracker.failed.length === 0, `${tier} 生成/下载流程无 404/失败资源（${tracker.failed.join('；')}）`);
    runtimeErrors.push(...tracker.errors, ...tracker.failed);
    await page.close().catch(() => {});
    page = null;
    console.log(`[${tier}] 落地页 390 / 1440 布局与文案检查…`);
    await exerciseLanding(tier, base, browser);
  } finally {
    if (page) await page.close().catch(() => {});
    await stopServer(server);
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function testCommercialBuild(dir) {
  const sourceEsbuild = path.join(ROOT, 'node_modules', 'esbuild');
  const sourcePlatform = path.join(ROOT, 'node_modules', '@esbuild');
  const sourceThree = path.join(ROOT, 'node_modules', 'three');
  if (!(await exists(sourceEsbuild)) || !(await exists(sourcePlatform))) {
    assert(false, '本机缺少 esbuild，无法验证商业版 build-single');
    return;
  }
  if (!(await exists(sourceThree))) {
    assert(false, '本机缺少 three，无法验证商业版 build-single');
    return;
  }

  const targetNodeModules = path.join(dir, 'node_modules');
  await fs.mkdir(targetNodeModules, { recursive: true });
  await fs.cp(sourceEsbuild, path.join(targetNodeModules, 'esbuild'), { recursive: true });
  await fs.cp(sourcePlatform, path.join(targetNodeModules, '@esbuild'), { recursive: true });
  await fs.cp(sourceThree, path.join(targetNodeModules, 'three'), { recursive: true });

  const singleResult = spawnSync(process.execPath, ['scripts/build-single.mjs'], {
    cwd: dir,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 120000,
  });
  assert(
    !singleResult.error && singleResult.status === 0,
    `commercial 可运行 scripts/build-single.mjs（${(singleResult.stderr || singleResult.stdout || '').trim()}）`
  );

  const singlePath = path.join(dir, 'dist', 'single.html');
  const singleExists = await exists(singlePath);
  assert(singleExists, 'commercial build-single 生成 dist/single.html');
  if (singleExists) {
    const html = await fs.readFile(singlePath, 'utf8');
    assert(html.length > 500000, 'commercial build-single 输出完整单文件');
    assert(extractGiftConfig(html) !== null, 'commercial build-single 输出含 gift-config');
    assert(!hasBannedText(html), 'commercial build-single 输出无个人字符串');
    assert(!html.includes('__GIFT_CONFIG__'), 'commercial build-single 输出无未替换占位符');
  }

  const builderResult = spawnSync(process.execPath, ['scripts/build-builder.mjs'], {
    cwd: dir,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 120000,
  });
  assert(!builderResult.error && builderResult.status === 0, 'commercial 可运行 scripts/build-builder.mjs');

  if (singleExists) {
    const [singleHtml, builderTemplate] = await Promise.all([
      fs.readFile(singlePath),
      fs.readFile(path.join(dir, 'builder', 'template.html')),
    ]);
    assert(singleHtml.equals(builderTemplate), 'commercial 重新构建后模板与单文件一致');
  }
}

async function main() {
  await fs.mkdir(SHOTS_DIR, { recursive: true });

  let manifest = null;
  try {
    manifest = JSON.parse(await fs.readFile(path.join(DIST_ROOT, 'build-manifest.json'), 'utf8'));
  } catch {
    manifest = null;
  }
  assert(Boolean(manifest), 'build-manifest.json 存在');
  const manifestHashes = new Map(
    (manifest?.products || []).map((product) => [product.zipName, product.sha256])
  );

  let browser;
  const tempDirs = [];

  try {
    browser = await puppeteer.launch({
      executablePath: CHROME,
      headless: true,
      args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
    });

    for (const tier of ['starter', 'commercial', 'pro']) {
      console.log(`\n[${tier}] 解压与静态扫描…`);
      const zipPath = path.join(DIST_ROOT, ZIP_NAMES[tier]);
      const zipStat = await fs.stat(zipPath).catch(() => null);
      if (!zipStat) {
        assert(false, `${tier} 压缩包存在（${zipPath}）`);
        continue;
      }
      const zipBuffer = await fs.readFile(zipPath);
      const zipSha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');
      assert(
        manifestHashes.get(ZIP_NAMES[tier]) === zipSha256,
        `${tier} ZIP SHA256 与 build-manifest 一致`
      );

      const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), `xd-product-${tier}-`));
      tempDirs.push(tempDir);
      const files = [];
      try {
        extractZip(zipPath, tempDir);
        const extracted = await listFiles(tempDir);
        files.push(...extracted.map(({ relative, size }) => ({ relative, size })));
        products.push({
          tier,
          zipName: ZIP_NAMES[tier],
          zipBytes: zipStat.size,
          sha256: zipSha256,
          fileCount: extracted.length,
          topLevel: [
            ...new Set(
              extracted.map((file) =>
                file.relative.includes('/') ? `${file.relative.split('/')[0]}/` : file.relative
              )
            ),
          ].sort(),
          files: extracted.map((file) => file.relative),
        });

        await verifyPackageStructure(tier, tempDir);
        await scanExtracted(tier, tempDir);

        if (tier === 'starter') {
          console.log(`[${tier}] file:// 离线预览…`);
          await exerciseStarter(tier, tempDir, browser);
        } else {
          console.log(`[${tier}] 根页 / 生成器 / 支付 / 预览 / 导出…`);
          const port = await getFreePort();
          await exerciseBuilderTier(tier, tempDir, port, browser);
          if (tier === 'commercial') {
            console.log(`[${tier}] 重新构建 single / builder…`);
            await testCommercialBuild(tempDir);
          }
        }
      } catch (error) {
        failures.push(`${tier} 测试异常：${error.message}`);
        runtimeErrors.push(`${tier} ${error.stack || error.message}`);
      }
    }
  } catch (error) {
    failures.push(`测试启动失败：${error.message}`);
    runtimeErrors.push(error.stack || error.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const dir of tempDirs) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  for (const product of products) {
    assert(product.zipBytes > 0, `${product.tier} 压缩包非空`);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    products,
    comparisons: {
      starter: '中性单文件成品 + 部署/自定义/FAQ/授权文档；不含生成器、落地页与源码工程',
      commercial: '完整前端源码 + 生成器 + 落地页 + 构建/预览脚本 + 文档；不含营销内容包',
      pro: '商用版全部 + marketing/product 六件套 + 运营上架指南 + 一年更新说明 + 多客户授权',
      prices: { starter: 39.9, commercial: 129, pro: 299 },
    },
    scans,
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
      '买家自己的站点域名，以及 index.html 中指向正式域名的 og:image 绝对地址（包内已提供中性 assets/og.png）',
      '买家微信/支付宝收款码图片放入 builder/assets/，并把 builder/pay.config.json 的 demo 改为 false',
      '落地页模板 landing/index.html 中的【你的品牌名】【你的价格】【你的联系方式】【你的收款方式】占位符与三张样例图',
      '托管平台账号、仓库/项目名、自定义域名，以及生成器默认的 5.20 体验价（如需调整）',
    ],
  };

  await fs.mkdir(DIST_ROOT, { recursive: true });
  await fs.writeFile(
    path.join(DIST_ROOT, 'test-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8'
  );

  console.log('\n产品测试报告');
  console.log('────────────────────────────────────────');
  for (const product of products) {
    console.log(
      `${product.tier.padEnd(10)} ${product.zipName.padEnd(24)} ${(product.zipBytes / 1024).toFixed(1)} KB  ${product.fileCount} 个文件`
    );
  }
  for (const scan of scans) {
    console.log(`扫描 ${scan.tier.padEnd(10)} ${scan.status}（${scan.files} 个文件）`);
  }
  console.log(`断言 ${report.tests.passed}/${report.tests.total} 通过`);
  if (failures.length) {
    console.log('\n失败项：');
    for (const failure of failures) console.log(`- ${failure}`);
  }
  console.log(`报告：${path.join(DIST_ROOT, 'test-report.json')}`);
  console.log(`截图：${[...new Set(screenshots)].length} 张（${SHOTS_DIR}\\product-*.png）`);
  if (failures.length) process.exitCode = 1;
}

await main();
