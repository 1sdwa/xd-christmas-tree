import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
});

const errors = [];
const page = await browser.newPage();
await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
await page.goto('http://localhost:5173/?intro=0&debug=1', { waitUntil: 'networkidle0' });
await new Promise((resolve) => setTimeout(resolve, 3400));

const coords = await page.evaluate(() => {
  const debug = window.__treeDebug;
  const THREE = debug.THREE;
  const project = (world) => {
    const p = world.clone().project(debug.camera);
    return [Math.round((p.x * 0.5 + 0.5) * innerWidth), Math.round((-p.y * 0.5 + 0.5) * innerHeight)];
  };
  const gifts = debug.gifts.map((gift) => {
    const p = new THREE.Vector3();
    gift.group.getWorldPosition(p);
    p.y += gift.h * 0.7;
    return project(p);
  });
  const apples = debug.apples.map((apple) => {
    const p = new THREE.Vector3();
    apple.getWorldPosition(p);
    return project(p);
  });
  const ornaments = debug.ornamentData.slice(0, 8).map((item) =>
    project(new THREE.Vector3(item.x, item.y, item.z).applyMatrix4(debug.treeGroup.matrixWorld))
  );
  return { gifts, apples, ornaments };
});

async function clearToast() {
  await page.evaluate(() => {
    const toast = document.querySelector('#toast');
    toast.classList.remove('show');
    toast.textContent = '';
  });
}

async function tap(x, y, label, ornamentIndex = null) {
  await clearToast();
  await page.mouse.click(x, y);
  await new Promise((resolve) => setTimeout(resolve, 750));
  const result = await page.evaluate((index) => ({
    text: document.querySelector('#toast').textContent,
    shown: document.querySelector('#toast').classList.contains('show'),
    pulse: index == null ? null : window.__treeDebug.ornamentData[index]?.pulse,
  }), ornamentIndex);
  console.log(`${label} (${x}, ${y}):`, JSON.stringify(result));
}

console.log('coords', JSON.stringify(coords));
for (let i = 0; i < coords.gifts.length; i += 1) await tap(...coords.gifts[i], `gift-${i}`);
for (let i = 0; i < coords.apples.length; i += 1) await tap(...coords.apples[i], `apple-${i}`);
for (let i = 0; i < 3; i += 1) await tap(...coords.ornaments[i], `ornament-${i}`, i);
await tap(6, 800, 'empty-bottom-left');

await page.evaluate(() => localStorage.clear());
const introPage = page;
await introPage.goto('http://localhost:5173/?quality=low', { waitUntil: 'load', timeout: 90000 });
await new Promise((resolve) => setTimeout(resolve, 2600));
const introAtStart = await introPage.evaluate(() => document.querySelectorAll('#intro').length);
await introPage.mouse.click(196, 500);
await new Promise((resolve) => setTimeout(resolve, 2200));
const introAfterTap = await introPage.evaluate(() => document.querySelectorAll('#intro').length);
const storedIntro = await introPage.evaluate(() => localStorage.getItem('xd-tree-first-open-v1'));
await introPage.reload({ waitUntil: 'load', timeout: 90000 });
await new Promise((resolve) => setTimeout(resolve, 2600));
const introAfterReload = await introPage.evaluate(() => document.querySelectorAll('#intro').length);

console.log(
  JSON.stringify({ introAtStart, introAfterTap, introAfterReload, storedIntro, errors }, null, 2)
);

await browser.close();
