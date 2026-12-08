import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT = path.resolve('shots');
await fs.mkdir(OUT, { recursive: true });
await fs.mkdir(path.join(OUT, 'downloads'), { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--hide-scrollbars',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-angle=swiftshader',
    '--disable-gpu-sandbox',
    '--no-first-run',
  ],
});

const errors = [];

async function openPage(viewport, url) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 45000 });
  return page;
}

const mobileViewport = {
  width: 393,
  height: 852,
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

const introPage = await openPage(mobileViewport, 'http://localhost:5173/?intro=1');
await new Promise((resolve) => setTimeout(resolve, 1200));
await introPage.screenshot({ path: path.join(OUT, 'mobile-intro.png') });

await introPage.mouse.click(196, 500);
await new Promise((resolve) => setTimeout(resolve, 3600));
await introPage.screenshot({ path: path.join(OUT, 'mobile-lit.png') });

const fps = await introPage.evaluate(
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

await introPage.click('#btn-theme');
await new Promise((resolve) => setTimeout(resolve, 1400));
await introPage.screenshot({ path: path.join(OUT, 'mobile-ice.png') });

await introPage.click('#btn-theme');
await new Promise((resolve) => setTimeout(resolve, 1400));
await introPage.screenshot({ path: path.join(OUT, 'mobile-berry.png') });

await introPage.click('#btn-theme');
await new Promise((resolve) => setTimeout(resolve, 1200));

const cdp = await introPage.createCDPSession();
await cdp.send('Page.setDownloadBehavior', {
  behavior: 'allow',
  downloadPath: path.join(OUT, 'downloads'),
});
await introPage.click('#btn-card');
await new Promise((resolve) => setTimeout(resolve, 1500));

const desktop = await openPage(
  { width: 1440, height: 900, deviceScaleFactor: 1 },
  'http://localhost:5173/?intro=0'
);
await new Promise((resolve) => setTimeout(resolve, 3200));
await desktop.screenshot({ path: path.join(OUT, 'desktop.png') });

const noTiers = await openPage(mobileViewport, 'http://localhost:5173/?intro=0&notiers');
await new Promise((resolve) => setTimeout(resolve, 3200));
await noTiers.screenshot({ path: path.join(OUT, 'mobile-notiers.png') });

console.log(JSON.stringify({ fps, errors, downloads: await fs.readdir(path.join(OUT, 'downloads')) }, null, 2));

await browser.close();
