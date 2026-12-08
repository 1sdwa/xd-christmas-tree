import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';
import path from 'node:path';

const OUT = path.resolve('assets');
await fs.mkdir(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
});

const scenePage = await browser.newPage();
await scenePage.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
await scenePage.goto('http://localhost:5173/?intro=0&quality=max', { waitUntil: 'networkidle0' });
await new Promise((resolve) => setTimeout(resolve, 4800));
await scenePage.addStyleTag({
  content: '.hero,.toolbar,.hint,.toast,.vignette{display:none!important}',
});
await scenePage.screenshot({ path: path.join(OUT, 'og-scene.png') });

const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
await page.setContent(
  `<!doctype html>
  <html>
    <body style="margin:0;width:1200px;height:630px;overflow:hidden;background:#040b14;font-family:'PingFang SC','Microsoft YaHei',sans-serif">
      <img src="http://localhost:5173/assets/og-scene.png"
        style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:68% center;transform:scale(1.04)" />
      <div style="position:absolute;inset:0;background:
        linear-gradient(90deg, rgba(2,7,12,0.94) 0%, rgba(2,7,12,0.78) 34%, rgba(2,7,12,0.18) 62%, rgba(2,7,12,0) 78%),
        linear-gradient(180deg, rgba(2,7,12,0.55) 0%, transparent 34%, rgba(2,7,12,0.48) 100%)"></div>
      <div style="position:absolute;left:76px;top:150px;width:560px;color:#f7dfae">
        <div style="font-size:14px;letter-spacing:0.42em;color:rgba(255,231,182,0.62)">MERRY CHRISTMAS · 2026</div>
        <div style="margin-top:26px;font-family:'Songti SC','STSong','Noto Serif SC',serif;font-weight:600;font-size:58px;line-height:1.36;letter-spacing:0.1em;color:#f7dfae">
          献给小邓姐姐<br />的圣诞树
        </div>
        <div style="margin-top:22px;font-size:17px;letter-spacing:0.16em;color:rgba(235,240,248,0.56)">
          一棵为你点亮的树 · 轻触打开
        </div>
        <div style="margin-top:64px;display:flex;align-items:center;gap:16px;color:rgba(243,201,107,0.7)">
          <span style="display:block;width:74px;height:1px;background:rgba(243,201,107,0.4)"></span>
          <span style="font-size:11px;letter-spacing:0.34em">FOR XIAODENG</span>
        </div>
      </div>
    </body>
  </html>`,
  { waitUntil: 'load' }
);
await page.waitForFunction(() => document.querySelector('img')?.complete === true, { timeout: 10000 });
await new Promise((resolve) => setTimeout(resolve, 300));
await page.screenshot({ path: path.join(OUT, 'og.png') });

console.log('assets/og.png written');
await browser.close();
