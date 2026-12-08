import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
});
const page = await browser.newPage();
await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto('http://localhost:5173/?intro=0&debug=1', { waitUntil: 'networkidle0' });
await new Promise((resolve) => setTimeout(resolve, 3000));
const client = await page.createCDPSession();

const read = () =>
  page.evaluate(() => ({
    theta: window.__treeDebug.view.theta,
    radius: window.__treeDebug.view.radius,
    goal: window.__treeDebug.view.goalRadius,
  }));

const before = await read();
await client.send('Input.dispatchTouchEvent', {
  type: 'touchStart',
  touchPoints: [{ x: 200, y: 470, id: 0 }],
});
for (let i = 1; i <= 5; i += 1) {
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: 200 + i * 14, y: 470, id: 0 }],
  });
}
await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await new Promise((resolve) => setTimeout(resolve, 300));
const afterDrag = await read();

await new Promise((resolve) => setTimeout(resolve, 400));
const pinchBefore = await read();
await client.send('Input.dispatchTouchEvent', {
  type: 'touchStart',
  touchPoints: [
    { x: 160, y: 470, id: 0 },
    { x: 240, y: 470, id: 1 },
  ],
});
for (let i = 1; i <= 4; i += 1) {
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [
      { x: 160 - i * 10, y: 470, id: 0 },
      { x: 240 + i * 10, y: 470, id: 1 },
    ],
  });
}
await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await new Promise((resolve) => setTimeout(resolve, 500));
const afterPinch = await read();

console.log(JSON.stringify({ before, afterDrag, pinchBefore, afterPinch }, null, 2));
await browser.close();
