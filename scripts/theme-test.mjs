import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';
import path from 'node:path';

const OUT = path.resolve('shots');
const DOWNLOADS = path.join(OUT, 'downloads');
await fs.mkdir(DOWNLOADS, { recursive: true });
for (const file of await fs.readdir(DOWNLOADS)) {
  await fs.unlink(path.join(DOWNLOADS, file));
}

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
});

const errors = [];
const page = await browser.newPage();
await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

await page.goto('http://localhost:5173/?intro=0&quality=max&debug=1', {
  waitUntil: 'load',
  timeout: 60000,
});
await new Promise((resolve) => setTimeout(resolve, 4500));

const info = await page.evaluate(() => {
  const debug = window.__treeDebug;
  return {
    dpr: debug.quality.current,
    calls: debug.renderer.info.render.calls,
    triangles: debug.renderer.info.render.triangles,
    points: debug.renderer.info.render.points,
    textures: debug.renderer.info.memory.textures,
    sprigs: debug.sprigData.length,
    lights: debug.scene.children.filter((child) => child.isLight).length,
  };
});

for (let i = 0; i < 3; i += 1) {
  await new Promise((resolve) => setTimeout(resolve, 900));
  await page.screenshot({ path: path.join(OUT, `theme-${i}.png`) });
  if (i < 2) await page.click('#btn-theme');
}

const fps = await page.evaluate(
  () =>
    new Promise((resolve) => {
      let frames = 0;
      const start = performance.now();
      function tick() {
        frames += 1;
        if (performance.now() - start < 2000) requestAnimationFrame(tick);
        else resolve(Math.round((frames / (performance.now() - start)) * 1000));
      }
      requestAnimationFrame(tick);
    })
);

const cdp = await page.createCDPSession();
await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DOWNLOADS });
await page.click('#btn-card');
await new Promise((resolve) => setTimeout(resolve, 2500));
const files = await fs.readdir(DOWNLOADS);

console.log(JSON.stringify({ info, fps, files, errors }, null, 2));
await browser.close();
