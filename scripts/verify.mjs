import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs/promises';

const OUT = path.resolve('shots');
await fs.mkdir(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
});

const errors = [];

const single = await browser.newPage();
await single.setViewport({ width: 393, height: 852, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
single.on('pageerror', (error) => errors.push(`single: ${error.message}`));
single.on('console', (message) => {
  if (message.type() === 'error') errors.push(`single console: ${message.text()}`);
});
await single.goto(pathToFileURL(path.resolve('dist/single.html')).href + '?quality=low', {
  waitUntil: 'load',
  timeout: 60000,
});
await new Promise((resolve) => setTimeout(resolve, 2600));
const singleTitle = await single.title();
await single.mouse.click(196, 500);
await new Promise((resolve) => setTimeout(resolve, 3600));
const singleState = await single.evaluate(() => ({
  canvas: Boolean(document.querySelector('canvas')),
  intro: document.querySelectorAll('#intro').length,
  ready: document.body.classList.contains('ready'),
}));
await single.screenshot({ path: path.join(OUT, 'single-file.png') });

const page = await browser.newPage();
await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (error) => errors.push(`pwa: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`pwa console: ${message.text()}`);
});
await page.goto('http://localhost:5173/?intro=0&quality=low', { waitUntil: 'load', timeout: 60000 });

const swState = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return { supported: false };
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => setTimeout(() => resolve(null), 8000)),
  ]);
  const keys = await caches.keys();
  return { supported: true, active: Boolean(registration), keys };
});

await page.setOfflineMode(true);
let offlineReload = 'failed';
try {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
  await new Promise((resolve) => setTimeout(resolve, 2600));
  offlineReload = await page.evaluate(() => ({
    title: document.title,
    canvas: Boolean(document.querySelector('canvas')),
    ready: document.body.classList.contains('ready'),
  }));
  await page.screenshot({ path: path.join(OUT, 'offline.png') });
} catch (error) {
  offlineReload = `error: ${error.message}`;
}
await page.setOfflineMode(false);

console.log(JSON.stringify({ singleTitle, singleState, swState, offlineReload, errors }, null, 2));
await browser.close();
