import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import puppeteer from 'puppeteer-core';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = process.cwd();
const PORT = 5188;
const BASE = `http://127.0.0.1:${PORT}`;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

let builderVersion = 1;
let giftVersion = 1;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  const pathname = url.pathname;

  if (pathname === '/builder/' || pathname === '/builder/index.html') {
    res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-store' });
    res.end(
      `<!doctype html><title>BUILDER v${builderVersion}</title>` +
        `<link rel="icon" href="data:,"><h1>builder v${builderVersion}</h1>`
    );
    return;
  }
  if (pathname === '/g/demo/' || pathname === '/g/demo/index.html') {
    res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-store' });
    res.end(
      `<!doctype html><title>GIFT v${giftVersion}</title>` +
        `<link rel="icon" href="data:,"><h1>gift v${giftVersion}</h1>`
    );
    return;
  }

  const filePath =
    pathname === '/' ? path.join(ROOT, 'index.html') : path.join(ROOT, decodeURIComponent(pathname));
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
      'content-type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    createReadStream(filePath).pipe(res);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});

await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
await fs.mkdir(path.join(ROOT, 'shots'), { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
});

const errors = [];
const results = {};

const page = await browser.newPage();
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('pageerror', (error) => errors.push(error.message));
await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 3, isMobile: true, hasTouch: true });

async function waitForReady() {
  await page.waitForFunction(() => document.body.classList.contains('ready'), { timeout: 30000 });
}

try {
  await page.goto(`${BASE}/?intro=0&quality=low`, { waitUntil: 'networkidle0', timeout: 90000 });
  await page.waitForFunction(() => navigator.serviceWorker?.controller, { timeout: 20000 });
  results.controller = await page.evaluate(() => navigator.serviceWorker.controller.scriptURL);
  results.rootReady = await page.evaluate(() => document.body.classList.contains('ready'));

  await page.evaluate(() => localStorage.setItem('xd-tree-first-open-v1', '1'));

  await page.goto(`${BASE}/builder/`, { waitUntil: 'networkidle0' });
  results.builderV1 = await page.title();
  builderVersion = 2;
  await page.reload({ waitUntil: 'networkidle0' });
  results.builderV2 = await page.title();
  results.builderControlled = await page.evaluate(() => !!navigator.serviceWorker.controller);

  await page.goto(`${BASE}/g/demo/`, { waitUntil: 'networkidle0' });
  results.giftV1 = await page.title();
  giftVersion = 2;
  await page.reload({ waitUntil: 'networkidle0' });
  results.giftV2 = await page.title();

  results.cachePaths = await page.evaluate(async () => {
    const names = await caches.keys();
    const out = {};
    for (const name of names) {
      const cache = await caches.open(name);
      out[name] = (await cache.keys()).map((request) => new URL(request.url).pathname);
    }
    return out;
  });
  const cached = Object.values(results.cachePaths).flat();
  results.bypassLeaks = cached.filter((item) => item.includes('/builder/') || item.includes('/g/'));

  await page.goto(`${BASE}/`, { waitUntil: 'networkidle0', timeout: 90000 });
  await waitForReady();
  await page.screenshot({ path: path.join(ROOT, 'shots', 'sw-root-online.png') });

  await page.setOfflineMode(true);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await waitForReady();
  results.offlineRoot = await page.evaluate(() => ({
    h1: document.querySelector('.hero h1')?.textContent,
    ready: document.body.classList.contains('ready'),
    controller: !!navigator.serviceWorker.controller,
  }));
  await page.screenshot({ path: path.join(ROOT, 'shots', 'sw-root-offline.png') });
  await page.setOfflineMode(false);

  const filePage = await browser.newPage();
  filePage.on('pageerror', (error) => errors.push(`offline-file: ${error.message}`));
  await filePage.setViewport({ width: 393, height: 852, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const fileUrl = `file:///${path.join(ROOT, 'offline.html').replace(/\\/g, '/')}?intro=0&quality=low`;
  await filePage.goto(fileUrl, { waitUntil: 'load', timeout: 60000 });
  await filePage.waitForFunction(() => document.body.classList.contains('ready'), { timeout: 30000 });
  results.offlineFile = await filePage.evaluate(() => ({
    h1: document.querySelector('.hero h1')?.textContent,
    ready: document.body.classList.contains('ready'),
    photos: window.__treeDebug?.photoFrames?.length ?? 0,
  }));
  await filePage.screenshot({ path: path.join(ROOT, 'shots', 'sw-offline-file.png') });
  await filePage.close();

  const ok =
    results.rootReady === true &&
    results.builderV1 === 'BUILDER v1' &&
    results.builderV2 === 'BUILDER v2' &&
    results.builderControlled === true &&
    results.giftV1 === 'GIFT v1' &&
    results.giftV2 === 'GIFT v2' &&
    results.bypassLeaks.length === 0 &&
    results.offlineRoot.h1 === '献给小邓姐姐的圣诞树' &&
    results.offlineRoot.ready === true &&
    results.offlineFile.h1 === '献给小邓姐姐的圣诞树' &&
    results.offlineFile.ready === true &&
    errors.length === 0;

  console.log(JSON.stringify({ ok, results, errors }, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
