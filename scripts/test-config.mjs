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

const memoryPalettes = [
  ['#284a63', '#0a1520'],
  ['#6b3f52', '#160a12'],
  ['#4d5a2c', '#101408'],
  ['#6f5a2e', '#1a1408'],
  ['#354b6f', '#0b1320'],
  ['#67334f', '#160b12'],
];
const testPhotos = Array.from({ length: 25 }, (_, index) => {
  const [from, to] = memoryPalettes[index % memoryPalettes.length];
  return {
    src: svgPhoto(`MEMORY ${index + 1}`, from, to),
    caption: index === 0 ? '第一次一起看海' : index === 1 ? '去年冬天的雪' : `第${index + 1}张`,
    ...(index === 0 ? { angle: -72, height: 78 } : {}),
    ...(index === 1 ? { angle: 48, height: 35 } : {}),
  };
});

const testConfig = {
  recipient: '林小满',
  title: '献给林小满的生日树',
  subtitle: '愿你今年的每个愿望都发光',
  message: '生日快乐，小满。',
  signature: 'To 小满',
  fileName: '给小满的生日树',
  theme: 1,
  intro: false,
  photos: testPhotos,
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
    firstLayout: window.__treeDebug?.photoFrames?.[0]
      ? {
          x: window.__treeDebug.photoFrames[0].group.position.x,
          y: window.__treeDebug.photoFrames[0].group.position.y,
          z: window.__treeDebug.photoFrames[0].group.position.z,
          angle: window.__treeDebug.photoFrames[0].angle,
          height: window.__treeDebug.photoFrames[0].height,
        }
      : null,
    introRemoved: !document.querySelector('#intro'),
  }));

  const clickPoint = await page.evaluate(() => {
    const debug = window.__treeDebug;
    const frame = debug.photoFrames[0];
    const world = new debug.THREE.Vector3();
    frame.mesh.getWorldPosition(world);
    world.project(debug.camera);
    const raycaster = new debug.THREE.Raycaster();
    raycaster.setFromCamera(new debug.THREE.Vector2(world.x, world.y), debug.camera);
    const hit = raycaster.intersectObjects(debug.photoMeshes, false)[0];
    return {
      x: (world.x * 0.5 + 0.5) * innerWidth,
      y: (-world.y * 0.5 + 0.5) * innerHeight,
      expectedCaption: hit?.object?.userData?.photo?.caption || '',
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
    results.custom.photos === 24 &&
    results.custom.meshes === 24 &&
    Math.abs(results.custom.firstLayout.angle + 72) < 0.01 &&
    Math.abs(results.custom.firstLayout.height - 78) < 0.01 &&
    Math.abs(results.custom.firstLayout.x - Math.sin((-72 * Math.PI) / 180) * 2.86) < 0.01 &&
    Math.abs(results.custom.firstLayout.y - (0.62 + 0.78 * 3.3)) < 0.01 &&
    Math.abs(results.custom.firstLayout.z - Math.cos((-72 * Math.PI) / 180) * 2.86) < 0.01 &&
    results.custom.introRemoved &&
    results.viewer.open === true &&
    Boolean(clickPoint.expectedCaption) &&
    results.viewer.caption === clickPoint.expectedCaption &&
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
