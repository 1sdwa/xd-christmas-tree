import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import puppeteer from 'puppeteer-core';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = process.cwd();
const PORT = 5199;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

function svgPhoto(label, from, to) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/>
    </linearGradient></defs>
    <rect width="800" height="1000" fill="url(#g)"/>
    <circle cx="620" cy="220" r="120" fill="rgba(255,255,255,0.18)"/>
    <text x="80" y="900" font-family="sans-serif" font-size="76" fill="rgba(255,255,255,0.92)">${label}</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

const testConfig = {
  recipient: '林小满',
  title: '献给林小满的生日树',
  subtitle: '愿你今年的每个愿望都发光',
  message: '生日快乐，小满。',
  signature: 'To 小满',
  fileName: '给小满的生日树',
  theme: 1,
  intro: false,
  photos: [
    { src: svgPhoto('MEMORY 1', '#284a63', '#0a1520'), caption: '第一次一起看海' },
    { src: svgPhoto('MEMORY 2', '#6b3f52', '#160a12'), caption: '去年冬天的雪' },
    { src: svgPhoto('MEMORY 3', '#4d5a2c', '#101408'), caption: '一起走过的夏天' },
  ],
};

const indexHtml = await fs.readFile(path.join(ROOT, 'index.html'), 'utf8');
const testHtml = indexHtml.replace(
  /(<script id="gift-config" type="application\/json">)[\s\S]*?(<\/script>)/,
  (_match, open, close) => `${open}${JSON.stringify(testConfig).replace(/<\//g, '<\\/')}${close}`
);
if (testHtml === indexHtml) throw new Error('index.html 中未找到 gift-config 标签');
let singleHtml = '';
try {
  singleHtml = await fs.readFile(path.join(ROOT, 'dist', 'single.html'), 'utf8');
} catch {
  singleHtml = '';
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (url.pathname === '/test-config.html') {
    res.writeHead(200, { 'content-type': MIME['.html'] });
    res.end(testHtml);
    return;
  }
  if (url.pathname === '/g/test/' || url.pathname === '/g/test/index.html') {
    res.writeHead(200, { 'content-type': MIME['.html'] });
    res.end(singleHtml || 'missing dist/single.html');
    return;
  }
  const filePath =
    url.pathname === '/'
      ? path.join(ROOT, 'index.html')
      : path.join(ROOT, decodeURIComponent(url.pathname));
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
    console.warn('404', url.pathname);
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
const warnings = [];
const results = {};

async function openPage(query) {
  const page = await browser.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
    if (message.type() === 'warning') warnings.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewport({
    width: 393,
    height: 852,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  await page.goto(`http://127.0.0.1:${PORT}/${query}`, {
    waitUntil: 'networkidle0',
    timeout: 90000,
  });
  await new Promise((resolve) => setTimeout(resolve, 5200));
  return page;
}

try {
  const page = await openPage('test-config.html?intro=0&quality=low&debug=1');
  results.custom = await page.evaluate(() => ({
    title: document.title,
    h1: document.querySelector('.hero h1')?.textContent,
    subtitle: document.querySelector('.hero-sub')?.textContent,
    configured: window.__treeDebug?.config?.recipient,
    photos: window.__treeDebug?.photoFrames?.length ?? -1,
    meshes: window.__treeDebug?.photoMeshes?.length ?? -1,
    introRemoved: !document.querySelector('#intro'),
  }));

  const clickPoint = await page.evaluate(() => {
    const debug = window.__treeDebug;
    const frame = debug.photoFrames[0];
    const world = new debug.THREE.Vector3();
    frame.mesh.getWorldPosition(world);
    world.project(debug.camera);
    return {
      x: (world.x * 0.5 + 0.5) * innerWidth,
      y: (-world.y * 0.5 + 0.5) * innerHeight,
    };
  });
  await page.screenshot({ path: path.join(ROOT, 'shots', 'config-tree.png') });
  await page.mouse.click(clickPoint.x, clickPoint.y);
  await new Promise((resolve) => setTimeout(resolve, 500));
  results.viewer = await page.evaluate(() => ({
    open: document.querySelector('#photo-view')?.classList.contains('open'),
    caption: document.querySelector('#photo-view-caption')?.textContent,
    ariaHidden: document.querySelector('#photo-view')?.getAttribute('aria-hidden'),
  }));
  await page.screenshot({ path: path.join(ROOT, 'shots', 'config-test.png') });
  await page.evaluate(() => document.querySelector('#photo-close')?.click());
  await new Promise((resolve) => setTimeout(resolve, 400));
  results.viewerClosed = await page.evaluate(
    () => !document.querySelector('#photo-view')?.classList.contains('open')
  );
  await page.close();

  const base = await openPage('?intro=0&quality=low&debug=1');
  results.base = await base.evaluate(() => ({
    h1: document.querySelector('.hero h1')?.textContent,
    photos: window.__treeDebug?.photoFrames?.length ?? -1,
    ready: document.body.classList.contains('ready'),
  }));
  await base.screenshot({ path: path.join(ROOT, 'shots', 'config-base.png') });
  await base.close();

  const single = await openPage('g/test/index.html?intro=0&quality=low&debug=1');
  results.single = await single.evaluate(() => ({
    h1: document.querySelector('.hero h1')?.textContent,
    standalone: window.__GIFT_STANDALONE__ === true,
    ready: document.body.classList.contains('ready'),
  }));
  await single.screenshot({ path: path.join(ROOT, 'shots', 'config-single.png') });
  await single.close();

  const ok =
    results.custom.title === testConfig.title &&
    results.custom.h1 === testConfig.title &&
    results.custom.subtitle === testConfig.subtitle &&
    results.custom.configured === testConfig.recipient &&
    results.custom.photos === 3 &&
    results.custom.meshes === 3 &&
    results.custom.introRemoved &&
    results.viewer.open === true &&
    results.viewer.caption === testConfig.photos[0].caption &&
    results.viewer.ariaHidden === 'false' &&
    results.viewerClosed === true &&
    results.base.h1 === '献给小邓姐姐的圣诞树' &&
    results.base.photos === 0 &&
    results.single.h1 === '献给小邓姐姐的圣诞树' &&
    results.single.standalone === true &&
    results.single.ready === true &&
    errors.length === 0;

  console.log(JSON.stringify({ ok, results, errors, warnings }, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
