import puppeteer from 'puppeteer-core';
import path from 'node:path';
import fs from 'node:fs/promises';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const [, , name = 'shot', widthArg = '393', heightArg = '852', dprArg = '3', query = 'intro=0&quality=max'] =
  process.argv;
const width = Number(widthArg);
const height = Number(heightArg);
const dpr = Number(dprArg);
const out = path.resolve('shots');
await fs.mkdir(out, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
});
const page = await browser.newPage();
const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') {
    errors.push(`${message.type()}: ${message.text()}`);
  }
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
await page.setViewport({
  width,
  height,
  deviceScaleFactor: dpr,
  isMobile: width < 700,
  hasTouch: width < 700,
});
await page.goto(`http://localhost:5173/?${query}`, { waitUntil: 'networkidle0', timeout: 60000 });
await new Promise((resolve) => setTimeout(resolve, 4200));
const state = await page.evaluate(() => ({
  canvases: document.querySelectorAll('canvas').length,
  ready: document.body.classList.contains('ready'),
  dpr: window.devicePixelRatio,
  size: document.querySelector('#scene')
    ? [document.querySelector('#scene').width, document.querySelector('#scene').height]
    : null,
}));
await page.screenshot({ path: path.join(out, `${name}.png`) });
console.log(JSON.stringify({ state, errors }, null, 2));
await browser.close();
