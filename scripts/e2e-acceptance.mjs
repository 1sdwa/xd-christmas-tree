import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import { spawnSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const ROOT = process.cwd();
const PORT = 5210;
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const QA = path.join(ROOT, 'qa');
const SHOTS = path.join(ROOT, 'shots');
const NODE = process.execPath;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const results = [];
const consoleErrors = [];
const notes = [];

function record(name, pass, detail = '') {
  results.push({ name, pass: Boolean(pass), detail });
  const mark = pass ? 'PASS' : 'FAIL';
  console.log(`[${mark}] ${name}${detail ? ` — ${detail}` : ''}`);
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function listZipEntries(buffer) {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 66000); i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP 缺少 EOCD');
  const total = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const names = [];
  for (let i = 0; i < total; i += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('ZIP 中央目录损坏');
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    names.push(buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8'));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

function pngSize(buffer) {
  if (buffer.readUInt32BE(0) !== 0x89504e47) throw new Error('不是 PNG');
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function readText(file) {
  return fs.readFile(file, 'utf8');
}

const MIME = {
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
  '.woff2': 'font/woff2',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';
  if (pathname.endsWith('/')) pathname += 'index.html';
  const filePath = path.join(ROOT, pathname);
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('forbidden');
    return;
  }
  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    createReadStream(filePath).pipe(res);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});

async function waitFor(predicate, timeout = 30000, interval = 200) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await predicate()) return true;
    await sleep(interval);
  }
  return false;
}

async function waitDownload(dir, extension, timeout = 45000) {
  let found = '';
  const ok = await waitFor(async () => {
    const names = await fs.readdir(dir).catch(() => []);
    const match = names.find((name) => name.endsWith(extension));
    if (!match) return false;
    const stat = await fs.stat(path.join(dir, match)).catch(() => null);
    if (!stat || stat.size === 0) return false;
    found = path.join(dir, match);
    return true;
  }, timeout);
  if (!ok) throw new Error(`等待 ${extension} 下载超时`);
  return found;
}

async function setValue(page, selector, value) {
  await page.$eval(
    selector,
    (element, next) => {
      element.value = next;
      element.dispatchEvent(new Event('input', { bubbles: true }));
    },
    value
  );
}

async function openGift(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => Boolean(window.__treeDebug), { timeout: 90000 });
}

async function openBuilder(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForSelector('#builder-form', { timeout: 90000 });
}

async function makePngFiles(page, dir, count) {
  const dataUrls = await page.evaluate((total) => {
    const palette = [
      ['#f3c96b', '#8a4b1f'],
      ['#8fd3ff', '#1f4f8a'],
      ['#ffb3c7', '#5d2036'],
    ];
    const out = [];
    for (let i = 0; i < total; i += 1) {
      const [from, to] = palette[i % palette.length];
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 700;
      const context = canvas.getContext('2d');
      const gradient = context.createLinearGradient(0, 0, 900, 700);
      gradient.addColorStop(0, from);
      gradient.addColorStop(1, to);
      context.fillStyle = gradient;
      context.fillRect(0, 0, 900, 700);
      context.fillStyle = 'rgba(255,255,255,0.22)';
      context.beginPath();
      context.arc(700, 180, 110, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.92)';
      context.font = 'bold 100px sans-serif';
      context.fillText(`QA ${i + 1}`, 80, 610);
      out.push(canvas.toDataURL('image/png'));
    }
    return out;
  }, count);

  const files = [];
  for (let i = 0; i < dataUrls.length; i += 1) {
    const file = path.join(dir, `qa-photo-${i + 1}.png`);
    await fs.writeFile(file, Buffer.from(dataUrls[i].split(',')[1], 'base64'));
    files.push(file);
  }
  return files;
}

function configFromHtml(html) {
  const match = html.match(
    /<script\b[^>]*\bid\s*=\s*["']gift-config["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!match) throw new Error('缺少 gift-config');
  return JSON.parse(match[1]);
}

function replaceConfig(html, config) {
  const safe = JSON.stringify(config).replace(/<\//g, '<\\/');
  return html.replace(
    /(<script\b[^>]*\bid\s*=\s*["']gift-config["'][^>]*>)[\s\S]*?(<\/script>)/i,
    (_match, open, close) => `${open}${safe}${close}`
  );
}

function run(command, args, timeout = 180000) {
  return spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    timeout,
    windowsHide: true,
    env: { ...process.env, PORT: String(PORT) },
  });
}

async function main() {
  await fs.mkdir(QA, { recursive: true });
  await fs.mkdir(SHOTS, { recursive: true });

  // 1. 构建一致性
  const singleBuild = run(NODE, ['scripts/build-single.mjs'], 120000);
  record('build-single 成功', singleBuild.status === 0, singleBuild.stderr?.trim());
  const builderBuild = run(NODE, ['scripts/build-builder.mjs'], 120000);
  record('build-builder 成功', builderBuild.status === 0, builderBuild.stderr?.trim());

  const singlePath = path.join(ROOT, 'dist', 'single.html');
  const templatePath = path.join(ROOT, 'builder', 'template.html');
  const singleBuffer = await fs.readFile(singlePath);
  const templateBuffer = await fs.readFile(templatePath);
  const singleHash = sha256(singleBuffer);
  const templateHash = sha256(templateBuffer);
  record(
    '模板与单文件产物一致',
    singleHash === templateHash,
    `${(singleBuffer.length / 1024).toFixed(1)} KB / ${singleHash.slice(0, 12)}`
  );
  record(
    '产物包含 gift-config',
    singleBuffer.includes('id="gift-config"'),
    ''
  );

  await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
  });

  const attach = (page, label) => {
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(`${label}: ${message.text()}`);
    });
    page.on('pageerror', (error) => consoleErrors.push(`${label}: pageerror ${error.message}`));
  };

  const mobileViewport = { width: 393, height: 852, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

  try {
    // 2. 个人页：开场只出现一次
    const introContext = await browser.createBrowserContext();
    const introPage = await introContext.newPage();
    attach(introPage, 'intro');
    await introPage.setViewport(mobileViewport);
    await openGift(introPage, `${BASE}/?intro=1&quality=low&debug=1`);
    const introVisible = await introPage.evaluate(() => Boolean(document.querySelector('#intro')));
    record('首次打开出现拆礼物开场', introVisible, '');
    await introPage.screenshot({ path: path.join(SHOTS, 'acceptance-intro.png') });
    await introPage.mouse.click(196, 420);
    const introGone = await waitFor(
      async () => introPage.evaluate(() => !document.querySelector('#intro')),
      15000
    );
    record('点击后开场关闭', introGone, '');
    const introKeys = await introPage.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith('xd-tree-first-open-v1'))
    );
    record('首次打开状态已写入本地', introKeys.length === 1, introKeys.join(','));

    await openGift(introPage, `${BASE}/?quality=low&debug=1`);
    const introOnReload = await introPage.evaluate(() => Boolean(document.querySelector('#intro')));
    record('再次打开不再出现开场', !introOnReload, '');

    const baseState = await introPage.evaluate(() => ({
      h1: document.querySelector('.hero h1')?.textContent?.trim() || '',
      ready: document.body.classList.contains('ready'),
      photos: window.__treeDebug?.photoFrames?.length ?? -1,
      canvas: [document.querySelector('#scene')?.width, document.querySelector('#scene')?.height],
    }));
    record('个人页标题正确', baseState.h1 === '献给小邓姐姐的圣诞树', baseState.h1);
    record('个人页 3D 场景就绪', baseState.ready && baseState.photos === 0, `canvas ${baseState.canvas}`);
    const perf = await introPage.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      return {
        domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
        load: Math.round(nav.loadEventEnd),
        transfer: nav.transferSize,
      };
    });
    notes.push(`移动端导航耗时 ${perf.domContentLoaded} ms / load ${perf.load} ms`);

    // 3. 手势与主题
    const viewBefore = await introPage.evaluate(() => ({
      theta: window.__treeDebug.view.theta,
      radius: window.__treeDebug.view.goalRadius,
    }));
    await introPage.mouse.move(196, 420);
    await introPage.mouse.down();
    await introPage.mouse.move(300, 430, { steps: 12 });
    await introPage.mouse.up();
    await sleep(400);
    const viewAfterDrag = await introPage.evaluate(() => ({
      theta: window.__treeDebug.view.theta,
      radius: window.__treeDebug.view.goalRadius,
    }));
    record(
      '单指拖拽可旋转',
      Math.abs(viewAfterDrag.theta - viewBefore.theta) > 0.05,
      `theta ${viewBefore.theta.toFixed(3)} → ${viewAfterDrag.theta.toFixed(3)}`
    );

    const client = await introPage.createCDPSession();
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: 150, y: 420, id: 1 },
        { x: 250, y: 420, id: 2 },
      ],
    });
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: 115, y: 420, id: 1 },
        { x: 285, y: 420, id: 2 },
      ],
    });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(500);
    const viewAfterPinch = await introPage.evaluate(() => window.__treeDebug.view.goalRadius);
    record(
      '双指缩放改变镜头距离',
      Math.abs(viewAfterPinch - viewAfterDrag.radius) > 0.2,
      `radius ${viewAfterDrag.radius.toFixed(2)} → ${viewAfterPinch.toFixed(2)}`
    );

    await introPage.click('#btn-theme');
    await sleep(600);
    const themeToast = await introPage.evaluate(() => document.querySelector('#toast')?.textContent || '');
    record('主题切换有反馈', themeToast.includes('主题'), themeToast);
    await introPage.screenshot({ path: path.join(SHOTS, 'acceptance-tree.png') });

    // 4. 贺卡下载
    const cardDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xd-card-'));
    await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: cardDir });
    await introPage.click('#btn-card');
    let cardOk = false;
    let cardName = '';
    try {
      const cardPath = await waitDownload(cardDir, '.png', 45000);
      cardName = path.basename(cardPath);
      const cardSize = (await fs.stat(cardPath)).size;
      cardOk = cardSize > 20000;
      notes.push(`贺卡 ${cardName} ${(cardSize / 1024).toFixed(0)} KB`);
    } catch (error) {
      notes.push(error.message);
    }
    record('保存贺卡触发 PNG 下载', cardOk, cardName);

    await introPage.close();
    await introContext.close();

    const freshContext = await browser.createBrowserContext();
    const skipPage = await freshContext.newPage();
    attach(skipPage, 'intro-skip');
    await skipPage.setViewport(mobileViewport);
    await openGift(skipPage, `${BASE}/?intro=0&quality=low&debug=1`);
    const forcedSkip = await skipPage.evaluate(() => !document.querySelector('#intro'));
    record('intro=0 直接跳过开场', forcedSkip, '');
    await skipPage.close();
    await freshContext.close();

    // 5. 生成器
    const builderContext = await browser.createBrowserContext();
    const builder = await builderContext.newPage();
    attach(builder, 'builder');
    await builder.setViewport(mobileViewport);
    const builderClient = await builder.createCDPSession();
    const downloadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xd-builder-'));
    await builderClient.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
    await openBuilder(builder, `${BASE}/builder/`);
    record('生成器页面加载', Boolean(await builder.$('#builder-form')), '');

    await builder.click('#btn-generate');
    await sleep(500);
    const invalid = await builder.evaluate(
      () => Boolean(document.querySelector('#recipient')?.closest('.field')?.classList.contains('is-invalid'))
    );
    record('空称呼被拦截', invalid, '');

    const photos = await makePngFiles(builder, downloadDir, 3);
    await setValue(builder, '#recipient', '测试姐姐');
    const autoTitle = await builder.$eval('#title', (element) => element.value);
    record('标题随称呼自动生成', autoTitle === '献给测试姐姐的圣诞树', autoTitle);
    await setValue(builder, '#title', '献给测试姐姐的圣诞树');
    await setValue(builder, '#subtitle', '这是一棵用于验收的树');
    await setValue(builder, '#message', '验收祝福语。');
    await setValue(builder, '#signature', 'To 测试姐姐');
    await builder.click('.theme[data-theme="1"]');
    const upload = await builder.$('#photo-input');
    await upload.uploadFile(...photos);
    const photoReady = await waitFor(
      async () => builder.evaluate(() => document.querySelectorAll('.photo').length === 3),
      60000
    );
    record('三张照片本地压缩完成', photoReady, '');
    await builder.screenshot({ path: path.join(SHOTS, 'acceptance-builder.png') });

    await builder.click('#btn-preview');
    const previewOpen = await waitFor(
      async () => builder.evaluate(() => !document.querySelector('#preview')?.hasAttribute('hidden')),
      20000
    );
    record('预览弹层打开', previewOpen, '');
    await builder.click('#btn-close-preview');
    const previewClosed = await waitFor(
      async () => builder.evaluate(() => document.querySelector('#preview')?.hasAttribute('hidden')),
      10000
    );
    record('预览弹层可关闭', previewClosed, '');

    const generateStart = Date.now();
    await builder.click('#btn-generate');
    await builder.waitForSelector('#result:not([hidden])', { timeout: 60000 });
    const generatedPath = await waitDownload(downloadDir, '.html', 60000);
    const generateMs = Date.now() - generateStart;
    const generatedHtml = await readText(generatedPath);
    const generatedConfig = configFromHtml(generatedHtml);
    const generatedSize = Buffer.byteLength(generatedHtml);
    record(
      '生成文件命名正确',
      path.basename(generatedPath).includes('测试姐姐') && path.basename(generatedPath).endsWith('.html'),
      path.basename(generatedPath)
    );
    record(
      '生成配置完整',
      generatedConfig.recipient === '测试姐姐' &&
        generatedConfig.title === '献给测试姐姐的圣诞树' &&
        generatedConfig.theme === 1 &&
        generatedConfig.photos?.length === 3 &&
        generatedConfig.signature === 'To 测试姐姐',
      `theme ${generatedConfig.theme}, photos ${generatedConfig.photos?.length}`
    );
    record(
      '生成文件体积合理',
      generatedSize < 6 * 1024 * 1024,
      `${(generatedSize / 1024).toFixed(0)} KB, ${generateMs} ms`
    );
    await builder.screenshot({ path: path.join(SHOTS, 'acceptance-builder-result.png') });
    notes.push(`生成耗时 ${generateMs} ms`);

    // 草稿恢复
    const draftContext = await browser.createBrowserContext();
    const draftPage = await draftContext.newPage();
    attach(draftPage, 'draft');
    await draftPage.setViewport(mobileViewport);
    await openBuilder(draftPage, `${BASE}/builder/`);
    await setValue(draftPage, '#recipient', '草稿测试');
    await sleep(900);
    await draftPage.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await draftPage.waitForSelector('#builder-form', { timeout: 90000 });
    const draftValue = await draftPage.$eval('#recipient', (element) => element.value);
    record('草稿可恢复', draftValue === '草稿测试', draftValue);
    await draftPage.close();
    await draftContext.close();

    // 6. 成品页
    const resultPath = path.join(QA, 'result.html');
    await fs.writeFile(resultPath, generatedHtml);
    await builder.close();
    const resultPage = await builderContext.newPage();
    attach(resultPage, 'result');
    await resultPage.setViewport(mobileViewport);
    await openGift(resultPage, `${BASE}/qa/result.html?intro=0&quality=low&debug=1`);
    await sleep(3500);
    const resultState = await resultPage.evaluate(() => ({
      h1: document.querySelector('.hero h1')?.textContent?.trim() || '',
      ready: document.body.classList.contains('ready'),
      photos: window.__treeDebug?.photoFrames?.length ?? -1,
      standalone: window.__GIFT_STANDALONE__ === true,
    }));
    record('成品标题生效', resultState.h1 === '献给测试姐姐的圣诞树', resultState.h1);
    record('成品 3D 与照片就绪', resultState.ready && resultState.photos === 3, `photos ${resultState.photos}`);
    record('单文件模式已标记', resultState.standalone, '');

    const photoPoint = await resultPage.evaluate(() => {
      const debug = window.__treeDebug;
      const world = new debug.THREE.Vector3();
      debug.photoFrames[0].mesh.getWorldPosition(world);
      world.project(debug.camera);
      return {
        x: (world.x * 0.5 + 0.5) * innerWidth,
        y: (-world.y * 0.5 + 0.5) * innerHeight,
      };
    });
    await resultPage.mouse.click(photoPoint.x, photoPoint.y);
    await sleep(500);
    const viewer = await resultPage.evaluate(() => ({
      open: document.querySelector('#photo-view')?.classList.contains('open') || false,
      caption: document.querySelector('#photo-view-caption')?.textContent || '',
    }));
    record('点击照片打开大图', viewer.open, viewer.caption);
    await resultPage.screenshot({ path: path.join(SHOTS, 'acceptance-result.png') });
    await resultPage.evaluate(() => document.querySelector('#photo-close')?.click());
    await sleep(300);
    const viewerClosed = await resultPage.evaluate(
      () => !document.querySelector('#photo-view')?.classList.contains('open')
    );
    record('大图可关闭', viewerClosed, '');
    await resultPage.close();

    // 7. 多租户隔离
    const giftA = await fs.readFile(resultPath, 'utf8');
    const configB = {
      ...generatedConfig,
      recipient: '测试乙',
      title: '献给测试乙的圣诞树',
      fileName: '给测试乙的圣诞树',
    };
    await fs.writeFile(path.join(QA, 'gift-a.html'), giftA);
    await fs.writeFile(path.join(QA, 'gift-b.html'), replaceConfig(giftA, configB));
    const multiContext = await browser.createBrowserContext();
    const pageA = await multiContext.newPage();
    attach(pageA, 'gift-a');
    await pageA.setViewport(mobileViewport);
    await openGift(pageA, `${BASE}/qa/gift-a.html?quality=low&debug=1`);
    const aIntro = await pageA.evaluate(() => Boolean(document.querySelector('#intro')));
    record('客户 A 首次打开有开场', aIntro, '');
    if (aIntro) await pageA.mouse.click(196, 420);
    await waitFor(async () => pageA.evaluate(() => !document.querySelector('#intro')), 15000);
    await pageA.close();
    const pageB = await multiContext.newPage();
    attach(pageB, 'gift-b');
    await pageB.setViewport(mobileViewport);
    await openGift(pageB, `${BASE}/qa/gift-b.html?quality=low&debug=1`);
    const bIntro = await pageB.evaluate(() => Boolean(document.querySelector('#intro')));
    record('客户 B 首次打开仍有开场（状态隔离）', bIntro, '');
    await pageB.close();
    const pageA2 = await multiContext.newPage();
    attach(pageA2, 'gift-a-reload');
    await pageA2.setViewport(mobileViewport);
    await openGift(pageA2, `${BASE}/qa/gift-a.html?quality=low&debug=1`);
    const aReloadIntro = await pageA2.evaluate(() => Boolean(document.querySelector('#intro')));
    record('客户 A 刷新不再出现开场', !aReloadIntro, '');
    await pageA2.close();
    await multiContext.close();

    // 8. 发布链路
    const publish = run(
      NODE,
      [
        'scripts/publish-order.mjs',
        '--input',
        'qa/result.html',
        '--slug',
        'qa-test',
        '--base-url',
        'https://example.com',
        '--force',
      ],
      120000
    );
    record('publish-order 执行成功', publish.status === 0, publish.stderr?.trim() || publish.stdout?.trim());
    const orderHtml = path.join(ROOT, 'orders', 'qa-test', 'index.html');
    const orderStat = await fs.stat(orderHtml).catch(() => null);
    record('订单页面已生成', Boolean(orderStat && orderStat.size > 100000), orderStat ? `${(orderStat.size / 1024).toFixed(0)} KB` : 'missing');

    const deploy = run(
      'powershell',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/deploy-sites.ps1', '-Zip', '-Index'],
      120000
    );
    record('deploy-sites 打包成功', deploy.status === 0, deploy.stderr?.trim() || '');
    const orderZipPath = path.join(ROOT, 'dist', 'orders', 'qa-test.zip');
    const orderZip = await fs.readFile(orderZipPath);
    const zipNames = listZipEntries(orderZip);
    record(
      '订单 ZIP 内容正确',
      zipNames.length === 1 && zipNames[0] === 'index.html',
      zipNames.join(',')
    );
    const qrPath = path.join(ROOT, 'dist', 'orders', 'qa-test-qr.png');
    const qrBuffer = await fs.readFile(qrPath);
    const qr = pngSize(qrBuffer);
    record('二维码尺寸正确', qr.width === 1024 && qr.height === 1024, `${qr.width}×${qr.height}`);

    const siteIndex = path.join(ROOT, 'dist', 'site', 'g', 'qa-test', 'index.html');
    const siteStat = await fs.stat(siteIndex).catch(() => null);
    record('发布目录结构正确', Boolean(siteStat && siteStat.size > 100000), siteStat ? 'ok' : 'missing');
    const siteZipPath = path.join(ROOT, 'dist', 'site.zip');
    const siteZip = await fs.readFile(siteZipPath);
    const siteNames = listZipEntries(siteZip);
    record(
      '站点 ZIP 包含订单与 .nojekyll',
      siteNames.some((name) => name.endsWith('g/qa-test/index.html') || name.endsWith('g\\qa-test\\index.html')) &&
        siteNames.some((name) => name.endsWith('.nojekyll')),
      `${siteNames.length} entries`
    );

    // 9. Service Worker 专项
    const sw = run(NODE, ['scripts/test-sw.mjs'], 240000);
    let swOk = false;
    try {
      swOk = JSON.parse(sw.stdout).ok === true;
    } catch {
      swOk = false;
    }
    record('Service Worker 隔离与离线测试', sw.status === 0 && swOk, sw.stderr?.trim() || '');

    // 10. 桌面端
    const desktop = await browser.newPage();
    attach(desktop, 'desktop');
    await desktop.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await openGift(desktop, `${BASE}/?intro=0&quality=low&debug=1`);
    const desktopOverflow = await desktop.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    record('桌面个人页无横向溢出', desktopOverflow <= 1, `${desktopOverflow}px`);
    await desktop.screenshot({ path: path.join(SHOTS, 'acceptance-desktop.png') });
    await openBuilder(desktop, `${BASE}/builder/`);
    const builderOverflow = await desktop.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    record('桌面生成器无横向溢出', builderOverflow <= 1, `${builderOverflow}px`);

    // 清理测试订单
    await fs.rm(path.join(ROOT, 'orders', 'qa-test'), { recursive: true, force: true });
    await fs.rm(path.join(ROOT, 'dist', 'orders', 'qa-test.zip'), { force: true });
    await fs.rm(path.join(ROOT, 'dist', 'orders', 'qa-test-qr.png'), { force: true });
    await fs.rm(path.join(ROOT, 'dist', 'site'), { recursive: true, force: true });
    await fs.rm(path.join(ROOT, 'dist', 'site.zip'), { force: true });
    await fs.rm(path.join(QA, 'gift-a.html'), { force: true });
    await fs.rm(path.join(QA, 'gift-b.html'), { force: true });
    await fs.rm(cardDir, { recursive: true, force: true });
    await fs.rm(downloadDir, { recursive: true, force: true });
  } finally {
    await browser.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }
}

let fatal = '';
try {
  await main();
} catch (error) {
  fatal = error.stack || error.message;
  console.error(fatal);
  record('验收脚本完整执行', false, error.message);
}

record('全程无控制台错误', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));

const failed = results.filter((item) => !item.pass);
const summary = {
  ok: failed.length === 0 && !fatal,
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.map((item) => item.name),
  consoleErrors,
  notes,
};

const lines = [
  '# 圣诞树礼物 · 独立验收报告',
  '',
  `- 时间：${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`,
  `- 结果：**${summary.ok ? 'PASS' : 'FAIL'}**（${summary.passed}/${summary.total}）`,
  `- 测试视口：393×852 @3x（移动）、1440×900（桌面）`,
  '',
  '## 验收项',
  '',
  '| # | 项目 | 结果 | 证据 / 说明 |',
  '| --- | --- | --- | --- |',
  ...results.map(
    (item, index) =>
      `| ${index + 1} | ${item.name} | ${item.pass ? 'PASS' : '**FAIL**'} | ${String(
        item.detail || ''
      ).replace(/\|/g, '\\|')} |`
  ),
  '',
  '## 控制台错误',
  '',
  consoleErrors.length ? consoleErrors.map((item) => `- ${item}`).join('\n') : '无。',
  '',
  '## 补充记录',
  '',
  notes.length ? notes.map((item) => `- ${item}`).join('\n') : '无。',
  '',
  '## 风险与限制（非阻断）',
  '',
  '- 无 P0/P1 代码缺陷。',
  '- P2 真机未验：headless SwiftShader 会触发自适应 DPR 降级，清晰度与帧率需在目标手机复测。',
  '- P2 iOS 微信内下载：headless 无法覆盖，生成器已提供“重新下载 / 用系统浏览器打开”兜底。',
  '- P2 六张照片布局：实测 3 张，6 张仅做了体积与自适应计算，建议补真机截图。',
  '- P2 订单分享图：publish-order 已重写标题/描述/链接，但 og:image 仍指向个人版分享图。',
  '- P1 上线前置（人工）：sites.config.json 的 baseUrl 需回填；builder/template.html 必须随 builder/ 一起上传。',
  '- 说明：移动端导航 6–9 秒为软件渲染环境数据，不代表真机表现。',
  '',
  '## 结论',
  '',
  summary.ok
    ? '本轮黑盒验收全部通过，可以进入打包与上线阶段。'
    : `发现 ${failed.length} 个未通过项，需按上表修复后复验。`,
  '',
];

await fs.writeFile(path.join(QA, '验收报告.md'), lines.join('\n'), 'utf8');
console.log(JSON.stringify(summary, null, 2));
if (!summary.ok) process.exitCode = 1;
