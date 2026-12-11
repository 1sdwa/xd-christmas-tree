import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const ROOT = process.cwd();
const PORT = 5181;
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const shots = path.join(ROOT, 'shots');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const failures = [];
const checks = [];
const errors = [];
const assert = (condition, message) => {
  checks.push({ message, pass: Boolean(condition) });
  if (!condition) failures.push(message);
};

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

async function waitForNewHtml(dir, before, timeout = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const names = await fs.readdir(dir).catch(() => []);
    const next = names.find((name) => name.endsWith('.html') && !before.has(name));
    if (next) {
      const full = path.join(dir, next);
      const stat = await fs.stat(full);
      if (stat.size > 0) return full;
    }
    await sleep(300);
  }
  throw new Error('等待下载超时');
}

async function makeTestImages(page, dir, count) {
  const palettes = [
    ['#f3c96b', '#8a4b1f', 'A'],
    ['#8fd3ff', '#1f4f8a', 'B'],
    ['#ffb1c1', '#7d2a44', 'C'],
    ['#b8f0c0', '#245c39', 'D'],
    ['#d9c2ff', '#432a78', 'E'],
    ['#ffd7a8', '#8f4a1f', 'F'],
  ].slice(0, count);
  const dataUrls = await page.evaluate((items) => {
    return items.map(([colorA, colorB, label]) => {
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
    });
  }, palettes);

  const files = [];
  for (let index = 0; index < dataUrls.length; index += 1) {
    const file = path.join(dir, `photo-${index + 1}.png`);
    await fs.writeFile(file, Buffer.from(dataUrls[index].split(',')[1], 'base64'));
    files.push(file);
  }
  return files;
}

await fs.mkdir(shots, { recursive: true });

let server;
let browser;
try {
  const template = await fs.readFile(path.join(ROOT, 'dist/single.html'), 'utf8');
  if (!/id=["']gift-config["']/.test(template)) {
    throw new Error('dist/single.html 缺少 gift-config，请先运行 build-single');
  }
  await fs.copyFile(path.join(ROOT, 'dist/single.html'), path.join(ROOT, 'builder/template.html'));

  server = spawn(process.execPath, ['scripts/serve.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
    windowsHide: true,
  });
  await waitForServer();

  const downloadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xd-preview-'));
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
  });
  const page = await browser.newPage();
  const failedUrls = [];
  page.on('console', (message) => {
    if (process.env.PREVIEW_DEBUG) {
      console.log('CONSOLE', message.type(), message.text().slice(0, 300));
    }
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('framenavigated', (frame) => {
    if (process.env.PREVIEW_DEBUG) console.log('NAV', frame.url().slice(0, 120));
  });
  page.on('requestfailed', (request) => {
    if (process.env.PREVIEW_DEBUG) {
      console.log('REQFAIL', request.url().slice(0, 120), request.failure()?.errorText || '');
    }
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 400) failedUrls.push(`${response.status()} ${response.url()}`);
  });

  await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });

  await page.goto(`${BASE}/builder/`, { waitUntil: 'networkidle0', timeout: 60000 });
  assert(await page.$('#builder-form') !== null, '生成器页面加载');

  const photos = await makeTestImages(page, downloadDir, 6);
  await page.$eval(
    '#recipient',
    (element, value) => {
      element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
    },
    '六张照片测试'
  );
  const upload = await page.$('#photo-input');
  await upload.uploadFile(...photos);
  await page.waitForFunction(() => document.querySelectorAll('.photo').length === 6, { timeout: 60000 });
  const tileCount = await page.$$eval('.photo', (nodes) => nodes.length);
  assert(tileCount === 6, '六张照片压缩完成');

  const before = await page.evaluate(() => {
    const frame = document.querySelector('#preview-frame');
    const preview = document.querySelector('#preview');
    return {
      hidden: preview.hidden,
      width: frame.clientWidth,
      height: frame.clientHeight,
    };
  });
  assert(before.hidden, '预览初始为隐藏');
  assert(before.width === 0 && before.height === 0, '预览 iframe 初始为 0×0');

  await page.click('#btn-preview');
  await page.waitForSelector('#preview:not([hidden])', { timeout: 60000 });
  await page.waitForFunction(
    () => {
      const frame = document.querySelector('#preview-frame');
      return frame.clientWidth > 100 && frame.clientHeight > 100;
    },
    { timeout: 20000, polling: 200 }
  );
  assert(true, '展开后 iframe 获得有效尺寸');

  if (process.env.PREVIEW_DEBUG) {
    await sleep(6000);
    const debug = await page.evaluate(() => {
      const frame = document.querySelector('#preview-frame');
      const status = document.querySelector('#preview-status');
      let doc = null;
      let win = null;
      let accessError = '';
      try {
        doc = frame.contentDocument;
        win = frame.contentWindow;
      } catch (error) {
        accessError = error.message;
      }
      const canvases = doc ? Array.from(doc.querySelectorAll('canvas')).map((canvas) => ({
        width: canvas.width,
        height: canvas.height,
        clientWidth: canvas.clientWidth,
        clientHeight: canvas.clientHeight,
      })) : [];
      return {
        previewHidden: document.querySelector('#preview').hidden,
        frame: [frame.clientWidth, frame.clientHeight],
        srcdocLength: (frame.getAttribute('srcdoc') || '').length,
        src: frame.getAttribute('src'),
        status: {
          hidden: status.hidden,
          kind: status.dataset.kind,
          title: document.querySelector('#preview-status-title').textContent,
          text: document.querySelector('#preview-status-text').textContent,
        },
        accessError,
        href: doc ? doc.location.href : '',
        bodyClass: doc && doc.body ? doc.body.className : '',
        htmlLength: doc && doc.documentElement ? doc.documentElement.outerHTML.length : 0,
        canvases,
        scripts: doc ? doc.querySelectorAll('script').length : 0,
        debugKeys: win && win.__treeDebug ? Object.keys(win.__treeDebug) : null,
      };
    });
    console.log('PREVIEW_DEBUG', JSON.stringify(debug, null, 2));
  }

  await page.waitForFunction(
    () => {
      try {
        const frame = document.querySelector('#preview-frame');
        const doc = frame && frame.contentDocument;
        if (!doc) return false;
        const canvas = doc.querySelector('#scene') || doc.querySelector('canvas');
        const ready = Boolean(doc.body && doc.body.classList.contains('ready'));
        const intro = doc.querySelector('#intro');
        const introVisible = Boolean(intro && !intro.classList.contains('opening'));
        return Boolean(
          canvas &&
            canvas.width > 100 &&
            canvas.height > 100 &&
            (ready || introVisible)
        );
      } catch (error) {
        return false;
      }
    },
    { timeout: process.env.PREVIEW_DEBUG ? 15000 : 60000, polling: 300 }
  );

  const previewState = await page.evaluate(() => {
    const frame = document.querySelector('#preview-frame');
    const doc = frame.contentDocument;
    const canvas = doc.querySelector('#scene') || doc.querySelector('canvas');
    return {
      ready: doc.body.classList.contains('ready'),
      introVisible: Boolean(
        doc.querySelector('#intro') && !doc.querySelector('#intro').classList.contains('opening')
      ),
      width: canvas.width,
      height: canvas.height,
      srcdocLength: (frame.getAttribute('srcdoc') || '').length,
      mode: frame.getAttribute('src') ? 'src' : 'srcdoc',
      statusHidden: document.querySelector('#preview-status').hidden,
      openDisabled: document.querySelector('#btn-open-preview').disabled,
    };
  });
  assert(previewState.ready || previewState.introVisible, '预览已渲染（开场或正片）');
  assert(previewState.width > 100 && previewState.height > 100, '预览 canvas 宽高 > 100');
  assert(previewState.srcdocLength > 100000, '使用 srcdoc 主方案');
  assert(previewState.mode === 'srcdoc', '主方案未降级为 blob');
  assert(previewState.statusHidden, '预览就绪后加载层隐藏');
  assert(!previewState.openDisabled, '新窗口按钮可用');

  if (!previewState.ready) {
    await page.screenshot({ path: path.join(shots, 'preview-6-intro.png') });
    await page.evaluate(() => {
      const doc = document.querySelector('#preview-frame').contentDocument;
      const intro = doc.querySelector('#intro');
      if (!intro) return;
      intro.dispatchEvent(
        new doc.defaultView.PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' })
      );
    });
    await page.waitForFunction(
      () => {
        const doc = document.querySelector('#preview-frame').contentDocument;
        return Boolean(doc.body && doc.body.classList.contains('ready'));
      },
      { timeout: 10000, polling: 200 }
    );
    const readyAfterTap = await page.evaluate(() => {
      const doc = document.querySelector('#preview-frame').contentDocument;
      return Boolean(doc.body && doc.body.classList.contains('ready'));
    });
    assert(readyAfterTap, '点击开场后 body.ready');
    await sleep(2000);
  }

  await page.evaluate(() => {
    window.__previewOpened = '';
    window.open = (url) => {
      window.__previewOpened = String(url);
      return null;
    };
  });
  await page.click('#btn-open-preview');
  const opened = await page.evaluate(() => window.__previewOpened);
  assert(/^blob:/.test(opened), '新窗口打开使用 blob URL');

  await page.screenshot({ path: path.join(shots, 'preview-6-mobile.png') });

  await page.click('#btn-close-preview');
  await page.waitForFunction(() => document.querySelector('#preview').hidden, { timeout: 10000 });
  const closed = await page.evaluate(() => ({
    srcdoc: document.querySelector('#preview-frame').getAttribute('srcdoc'),
    statusHidden: document.querySelector('#preview-status').hidden,
    openDisabled: document.querySelector('#btn-open-preview').disabled,
  }));
  assert(closed.srcdoc === null, '关闭后清空 srcdoc');
  assert(closed.statusHidden, '关闭后隐藏状态层');
  assert(closed.openDisabled, '关闭后禁用新窗口按钮');

  const beforeNames = new Set(await fs.readdir(downloadDir));
  await page.click('#btn-generate');
  await page.waitForSelector('#pay:not([hidden])', { timeout: 10000 });
  await page.click('[data-method="wechat"]');
  await page.waitForSelector('#pay-step-confirm:not([hidden])', { timeout: 10000 });
  await page.waitForFunction(() => !document.querySelector('#btn-paid').disabled, { timeout: 15000 });
  await page.click('#btn-paid');
  await page.waitForSelector('#result:not([hidden])', { timeout: 60000 });
  const downloaded = await waitForNewHtml(downloadDir, beforeNames);
  const html = await fs.readFile(downloaded, 'utf8');
  const match = html.match(/<script[^>]*id=["']gift-config["'][^>]*>([\s\S]*?)<\/script>/i);
  assert(Boolean(match), '生成文件包含配置');
  const config = match ? JSON.parse(match[1]) : null;
  assert(Boolean(config && config.photos && config.photos.length === 6), '六张照片写入配置');
  const sizeMb = Buffer.byteLength(html) / 1024 / 1024;
  assert(sizeMb < 6, `六张照片文件体积 ${sizeMb.toFixed(2)} MB 小于 6 MB`);
  await page.screenshot({ path: path.join(shots, 'preview-6-result.png') });

  assert(errors.length === 0, '无控制台错误');
  assert(failedUrls.length === 0, '无资源加载失败');
  errors.push(...failedUrls);
} catch (error) {
  failures.push(error.message);
  errors.push(error.stack || error.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) server.kill();
}

console.log(JSON.stringify({ checks, failures, errors }, null, 2));
if (failures.length) process.exit(1);
