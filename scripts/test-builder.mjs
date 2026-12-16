import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const ROOT = process.cwd();
const PORT = 5180;
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const shots = path.join(ROOT, 'shots');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForServer(timeout = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const ok = await new Promise((resolve) => {
      const request = http.get(`${BASE}/builder/`, (response) => {
        response.resume();
        resolve(response.statusCode === 200);
      });
      request.on('error', () => resolve(false));
      request.setTimeout(1200, () => {
        request.destroy();
        resolve(false);
      });
    });
    if (ok) return;
    await sleep(250);
  }
  throw new Error('本地服务器启动超时');
}

async function waitForDownload(dir, timeout = 45000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const names = await fs.readdir(dir).catch(() => []);
    const html = names.find((name) => name.endsWith('.html'));
    if (html) {
      const full = path.join(dir, html);
      const stat = await fs.stat(full);
      if (stat.size > 0) return full;
    }
    await sleep(300);
  }
  throw new Error('等待下载超时');
}

async function makeTestImages(page, dir, count = 2) {
  const palettes = Array.from({ length: count }, (_, index) => {
    const hue = (index * 47) % 360;
    return [
      `hsl(${hue} 72% 66%)`,
      `hsl(${(hue + 28) % 360} 58% 26%)`,
      String(index + 1).padStart(2, '0'),
    ];
  });
  const dataUrls = await page.evaluate((items) => {
    const paint = (colorA, colorB, label) => {
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 700;
      const context = canvas.getContext('2d');
      const gradient = context.createLinearGradient(0, 0, 900, 700);
      gradient.addColorStop(0, colorA);
      gradient.addColorStop(1, colorB);
      context.fillStyle = gradient;
      context.fillRect(0, 0, 900, 700);
      context.fillStyle = 'rgba(255,255,255,0.9)';
      context.font = 'bold 120px sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(label, 450, 350);
      return canvas.toDataURL('image/png');
    };
    return items.map(([colorA, colorB, label]) => paint(colorA, colorB, label));
  }, palettes);

  const files = [];
  for (let index = 0; index < dataUrls.length; index += 1) {
    const base64 = dataUrls[index].split(',')[1];
    const file = path.join(dir, `photo-${index + 1}.png`);
    await fs.writeFile(file, Buffer.from(base64, 'base64'));
    files.push(file);
  }
  return files;
}

const summary = { mode: 'fixture', checks: [], errors: [] };
const failures = [];
const assert = (condition, message) => {
  summary.checks.push({ message, pass: Boolean(condition) });
  if (!condition) failures.push(message);
};

await fs.mkdir(shots, { recursive: true });

let server;
let browser;
let fallbackPath = '';
try {
  const templatePath = path.join(ROOT, 'dist/single.html');
  const template = await fs.readFile(templatePath, 'utf8');
  const realTemplate = /id=["']gift-config["']/.test(template);

  let builderQuery = '';
  if (!realTemplate) {
    fallbackPath = path.join(ROOT, 'builder/template.fallback.html');
    const withTag = template.replace(
      /<\/body>/i,
      () => '<script id="gift-config" type="application/json">{}</script>\n</body>'
    );
    await fs.writeFile(fallbackPath, withTag);
    builderQuery = '?template=./template.fallback.html';
  } else {
    await fs.copyFile(templatePath, path.join(ROOT, 'builder/template.html'));
  }
  summary.mode = realTemplate ? 'real' : 'fixture';

  server = spawn(process.execPath, ['scripts/serve.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
    windowsHide: true,
  });
  await waitForServer();

  const downloadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xd-builder-'));
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
  });
  const page = await browser.newPage();
  const errors = [];
  const failedUrls = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 400) failedUrls.push(`${response.status()} ${response.url()}`);
  });

  await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });

  await page.goto(`${BASE}/builder/${builderQuery}`, { waitUntil: 'networkidle0', timeout: 60000 });
  assert(await page.$('#builder-form') !== null, '生成器页面加载');
  await page.screenshot({ path: path.join(shots, 'builder-top.png') });

  const photos = await makeTestImages(page, downloadDir, 24);

  await page.$eval(
    '#recipient',
    (element, value) => {
      element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
    },
    '测试小邓'
  );
  const autoTitle = await page.$eval('#title', (element) => element.value);
  assert(autoTitle === '献给测试小邓的圣诞树', '主标题随称呼自动生成');

  await page.$eval(
    '#title',
    (element, value) => {
      element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
    },
    '献给测试小邓的圣诞树'
  );
  await page.$eval(
    '#subtitle',
    (element, value) => {
      element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
    },
    '这是一棵用于联调的树'
  );
  await page.$eval(
    '#message',
    (element, value) => {
      element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
    },
    '测试祝福语。'
  );
  await page.$eval(
    '#signature',
    (element, value) => {
      element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
    },
    'To 测试小邓'
  );

  await page.click('.theme[data-theme="2"]');
  await page.$eval('#photo-input', (element) => element.scrollIntoView({ block: 'center' }));
  const upload = await page.$('#photo-input');
  await upload.uploadFile(...photos);

  await page.waitForFunction(() => document.querySelectorAll('.photo').length === 24, { timeout: 90000 });
  assert(true, '24 张照片压缩完成');
  summary.checks[summary.checks.length - 1].message = '24 张照片压缩完成并生成缩略图';

  const layoutState = await page.evaluate(() => ({
    visible: !document.querySelector('#photo-layout')?.hidden,
    pins: document.querySelectorAll('.photo-pin').length,
    hint: document.querySelector('#photo-hint')?.textContent?.trim() || '',
    addDisabled: document.querySelector('#photo-add')?.disabled || false,
  }));
  assert(layoutState.visible && layoutState.pins === 24, '照片位置编辑器显示 24 张照片');
  assert(
    layoutState.hint.includes('已放满 24 张') && layoutState.addDisabled,
    '照片数量达到 24 张上限'
  );

  const captions = await page.$$('.photo-caption');
  await captions[0].type('第一张');
  await captions[1].type('第二张');

  await page.$eval('#photo-stage', (element) => element.scrollIntoView({ block: 'center' }));
  const pin = await page.$('.photo-pin[data-index="0"]');
  const pinBox = await pin.boundingBox();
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
  }));
  assert(dragged.angle > 25 && dragged.height > 60, '照片缩略图支持触控拖拽定位');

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
    '位置滑杆可精确调整并更新状态'
  );

  await page.click('#photo-auto-layout');
  const autoPosition = await page.evaluate(() => ({
    angle: Number(document.querySelector('#photo-angle')?.value),
    height: Number(document.querySelector('#photo-height')?.value),
  }));
  assert(
    autoPosition.angle !== adjusted.angle || autoPosition.height !== adjusted.height,
    '自动排布可以恢复错落位置'
  );
  await page.focus('.photo-pin[data-index="0"]');
  await page.$eval('#photo-angle', (element) => {
    element.value = '62';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.$eval('#photo-height', (element) => {
    element.value = '74';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });

  await page.screenshot({ path: path.join(shots, 'builder.png') });

  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
  const generateLabel = await page.$eval('#btn-generate-label', (element) => element.textContent.trim());
  assert(generateLabel.includes('5.20'), '生成按钮显示 5.20 价格');
  await page.click('#btn-generate');
  await page.waitForSelector('#pay:not([hidden])', { timeout: 10000 });
  assert(true, '点击生成先打开支付层');
  await page.click('[data-method="wechat"]');
  await page.waitForSelector('#pay-step-confirm:not([hidden])', { timeout: 10000 });
  await page.waitForFunction(() => !document.querySelector('#btn-paid').disabled, { timeout: 15000 });
  await page.click('#btn-paid');
  await page.waitForSelector('#result:not([hidden])', { timeout: 60000 });
  const downloaded = await waitForDownload(downloadDir);
  const html = await fs.readFile(downloaded, 'utf8');
  assert(html.includes('gift-config'), '生成文件包含配置');
  assert(!html.includes('__GIFT_CONFIG__'), '没有未替换的占位符');

  const match = html.match(/<script[^>]*id=["']gift-config["'][^>]*>([\s\S]*?)<\/script>/i);
  assert(Boolean(match), '能够读取 gift-config');
  let config = null;
  if (match) {
    try {
      config = JSON.parse(match[1]);
    } catch (error) {
      summary.errors.push(`JSON 解析失败：${error.message}`);
    }
  }
  assert(config && config.recipient === '测试小邓', '称呼写入配置');
  assert(config && config.title === '献给测试小邓的圣诞树', '标题写入配置');
  assert(config && config.subtitle === '这是一棵用于联调的树', '副标题写入配置');
  assert(config && config.theme === 2, '主题写入配置');
  assert(config && config.photos && config.photos.length === 24, '24 张照片写入配置');
  assert(
    config && config.photos && config.photos.every((photo) => photo.src.startsWith('data:image/jpeg')),
    '照片已转成 JPEG'
  );
  assert(
    config && config.photos && config.photos.some((photo) => photo.caption === '第一张'),
    '照片说明写入配置'
  );
  assert(
    config &&
      config.photos &&
      config.photos[0]?.angle === 62 &&
      config.photos[0]?.height === 74 &&
      config.photos.every(
        (photo) =>
          Number.isFinite(photo.angle) &&
          photo.angle >= -90 &&
          photo.angle <= 90 &&
          Number.isFinite(photo.height) &&
          photo.height >= 0 &&
          photo.height <= 100
      ),
    '每张照片写入自定义位置'
  );
  assert(Boolean(config && config.intro === true), '开场开关写入配置');
  assert(Boolean(config && config.fileName.includes('测试小邓')), '导出文件名包含称呼');

  const sizeMb = (Buffer.byteLength(html) / 1024 / 1024).toFixed(2);
  assert(Buffer.byteLength(html) < 6 * 1024 * 1024, `文件体积 ${sizeMb} MB 小于 6 MB`);

  await page.screenshot({ path: path.join(shots, 'builder-result.png') });

  if (realTemplate) {
    const resultPath = path.join(ROOT, '_test-result.html');
    await fs.writeFile(resultPath, html);
    const resultPage = await browser.newPage();
    const resultErrors = [];
    const resultFailedUrls = [];
    resultPage.on('console', (message) => {
      if (message.type() === 'error') resultErrors.push(`console: ${message.text()}`);
    });
    resultPage.on('pageerror', (error) => resultErrors.push(`pageerror: ${error.message}`));
    resultPage.on('response', (response) => {
      if (response.status() >= 400) resultFailedUrls.push(`${response.status()} ${response.url()}`);
    });
    await resultPage.setViewport({ width: 393, height: 852, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await resultPage.goto(`${BASE}/_test-result.html?intro=0&quality=low`, {
      waitUntil: 'networkidle0',
      timeout: 90000,
    });
    await sleep(4500);
    const rendered = await resultPage.evaluate(() => ({
      title: document.querySelector('h1')?.textContent?.trim() || '',
      canvas: Boolean(document.querySelector('#scene')),
      ready: document.body.classList.contains('ready'),
      debugPhotos: window.__treeDebug?.photos?.length ?? null,
    }));
    assert(rendered.title === '献给测试小邓的圣诞树', '成品页标题使用自定义文案');
    assert(rendered.canvas && rendered.ready, '成品页 3D 场景已就绪');
    assert(resultErrors.length === 0, '成品页无控制台错误');
    if (rendered.debugPhotos !== null) {
      assert(rendered.debugPhotos === 24, '成品页挂载 24 张照片');
    }
    summary.errors.push(...resultErrors);
    summary.errors.push(...resultFailedUrls);
    await resultPage.screenshot({ path: path.join(shots, 'builder-preview.png') });
    await resultPage.close();
    await fs.rm(resultPath, { force: true });
  }

  assert(errors.length === 0, '生成器页面无控制台错误');
  const unexpectedFailures = failedUrls.filter(
    (url) => !/\/builder\/assets\/pay-(wechat|alipay)\.png$/.test(url)
  );
  assert(unexpectedFailures.length === 0, '生成器页面无资源加载失败');
  summary.errors.push(...errors);
  summary.errors.push(...unexpectedFailures);

  const desktop = await browser.newPage();
  await desktop.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await desktop.goto(`${BASE}/builder/${builderQuery}`, { waitUntil: 'networkidle0', timeout: 60000 });
  const desktopOverflow = await desktop.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  assert(desktopOverflow <= 1, '桌面端无横向溢出');
  await desktop.screenshot({ path: path.join(shots, 'builder-desktop.png') });
  await desktop.close();
} catch (error) {
  failures.push(error.message);
  summary.errors.push(error.stack || error.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) server.kill();
  if (fallbackPath) await fs.rm(fallbackPath, { force: true }).catch(() => {});
}

console.log(JSON.stringify({ ...summary, failures }, null, 2));
if (failures.length) process.exit(1);
