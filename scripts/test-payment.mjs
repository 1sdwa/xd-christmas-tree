import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const ROOT = process.cwd();
const PORT = 5182;
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const shots = path.join(ROOT, 'shots');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const checks = [];
const failures = [];
const errors = [];

const assert = (condition, message) => {
  checks.push({ message, pass: Boolean(condition) });
  if (!condition) failures.push(message);
};

async function waitForServer(timeout = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const ok = await new Promise((resolve) => {
      const request = http.get(`${BASE}/builder/`, (response) => {
        response.resume();
        resolve(response.statusCode === 200);
      });
      request.on('error', () => resolve(false));
      request.setTimeout(1200, () => {
        request.destroy();
        resolve(false);
      });
    });
    if (ok) return;
    await sleep(250);
  }
  throw new Error('本地服务器启动超时');
}

async function snapshotHtml(dir) {
  const names = await fs.readdir(dir).catch(() => []);
  const snapshot = {};
  for (const name of names.filter((item) => item.endsWith('.html'))) {
    const stat = await fs.stat(path.join(dir, name));
    snapshot[name] = `${stat.mtimeMs}-${stat.size}`;
  }
  return snapshot;
}

async function waitForHtmlChange(dir, before, timeout = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const names = await fs.readdir(dir).catch(() => []);
    for (const name of names.filter((item) => item.endsWith('.html'))) {
      const full = path.join(dir, name);
      const stat = await fs.stat(full);
      const signature = `${stat.mtimeMs}-${stat.size}`;
      if (stat.size > 0 && before[name] !== signature) return full;
    }
    await sleep(300);
  }
  throw new Error('等待下载超时');
}

const setValue = async (page, selector, value) => {
  await page.$eval(
    selector,
    (element, next) => {
      element.value = next;
      element.dispatchEvent(new Event('input', { bubbles: true }));
    },
    value
  );
};

await fs.mkdir(shots, { recursive: true });

let server;
let browser;
try {
  server = spawn(process.execPath, ['scripts/serve.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
    windowsHide: true,
  });
  await waitForServer();

  const downloadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xd-payment-'));
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--no-first-run'],
  });

  const page = await browser.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = request.url();
    if (/\/builder\/assets\/pay-(wechat|alipay)\.png$/.test(url)) {
      request.respond({ status: 404, contentType: 'text/plain', body: 'missing' });
      return;
    }
    request.continue();
  });

  await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });

  await page.goto(`${BASE}/builder/`, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.waitForFunction(
    () => document.querySelector('#btn-generate-label')?.textContent?.includes('5.20'),
    { timeout: 10000 }
  );

  const buttonLabel = await page.$eval('#btn-generate-label', (element) => element.textContent.trim());
  assert(buttonLabel.includes('5.20'), '生成按钮显示 5.20');

  await setValue(page, '#recipient', '支付测试');
  const autoTitle = await page.$eval('#title', (element) => element.value);
  assert(autoTitle === '献给支付测试的圣诞树', '称呼自动生成标题');

  await page.click('#btn-generate');
  await page.waitForSelector('#pay:not([hidden])', { timeout: 10000 });
  assert(true, '点击生成弹出支付层');

  const payState = await page.evaluate(() => ({
    methodVisible: !document.querySelector('#pay-step-method').hidden,
    confirmHidden: document.querySelector('#pay-step-confirm').hidden,
    price: document.querySelector('#pay-step-method [data-price]')?.textContent?.trim(),
    amountInputs: document.querySelectorAll('#pay input, #pay textarea, #pay select').length,
    overflow: getComputedStyle(document.body).overflow,
  }));
  assert(payState.methodVisible && payState.confirmHidden, '第一步显示支付方式');
  assert(payState.price === '¥5.20', '支付层显示应付 ¥5.20');
  assert(payState.amountInputs === 0, '支付层没有金额输入框');
  assert(payState.overflow === 'hidden', '支付层打开时锁定页面滚动');
  await page.screenshot({ path: path.join(shots, 'payment-method.png') });

  await page.click('[data-method="wechat"]');
  await page.waitForSelector('#pay-step-confirm:not([hidden])', { timeout: 10000 });
  await page.waitForFunction(
    () => document.querySelector('#pay-qr-status')?.textContent?.includes('演示模式'),
    { timeout: 10000 }
  );
  const wechatState = await page.evaluate(() => ({
    instruction: document.querySelector('#pay-instruction').textContent.trim(),
    status: document.querySelector('#pay-qr-status').textContent.trim(),
    paidDisabled: document.querySelector('#btn-paid').disabled,
  }));
  assert(wechatState.instruction.includes('微信'), '微信确认页提示使用微信扫码');
  assert(wechatState.status === '演示模式：收款码待配置', '演示模式缺码时给出明确提示');
  assert(wechatState.paidDisabled === false, '演示模式缺码仍允许完成流程');
  await page.screenshot({ path: path.join(shots, 'payment-qr.png') });

  await page.click('#btn-pay-back');
  await page.waitForSelector('#pay-step-method:not([hidden])', { timeout: 5000 });
  assert(true, '可以从确认页返回选择方式');

  await page.click('[data-method="alipay"]');
  await page.waitForSelector('#pay-step-confirm:not([hidden])', { timeout: 5000 });
  const alipayInstruction = await page.$eval('#pay-instruction', (element) => element.textContent.trim());
  assert(alipayInstruction.includes('支付宝'), '可以切换到支付宝');

  await page.click('#btn-pay-back');
  await page.waitForSelector('#pay-step-method:not([hidden])', { timeout: 5000 });
  await page.click('[data-method="wechat"]');
  await page.waitForSelector('#pay-step-confirm:not([hidden])', { timeout: 5000 });
  await page.waitForFunction(() => !document.querySelector('#btn-paid').disabled, { timeout: 10000 });

  await page.click('#btn-paid');
  await page.waitForFunction(
    () => document.querySelector('#pay-paid-text')?.textContent?.includes('正在确认支付'),
    { timeout: 3000 }
  );
  assert(true, '点击后显示正在确认支付');

  await page.waitForSelector('#result:not([hidden])', { timeout: 60000 });
  assert(true, '确认支付后生成成功');

  const firstDownload = await waitForHtmlChange(downloadDir, {});
  const before = await snapshotHtml(downloadDir);
  const firstHtml = await fs.readFile(firstDownload, 'utf8');
  assert(firstHtml.includes('支付测试'), '下载文件包含自定义称呼');
  await page.screenshot({ path: path.join(shots, 'payment-result.png') });

  await page.click('#result .btn-ghost');
  await sleep(350);
  await page.click('#btn-generate');
  await page.waitForSelector('#result:not([hidden])', { timeout: 60000 });
  const payHiddenOnRedownload = await page.$eval('#pay', (element) => element.hidden);
  assert(payHiddenOnRedownload, '同一配置再次生成不重复收费');
  await waitForHtmlChange(downloadDir, before);
  assert(true, '同一配置可以再次下载');

  await page.click('#result .btn-ghost');
  await sleep(350);
  await setValue(page, '#title', '改过标题的圣诞树');
  await page.click('#btn-generate');
  await page.waitForSelector('#pay:not([hidden])', { timeout: 10000 });
  assert(true, '修改标题后重新弹出支付');

  await page.click('.pay-close');
  await page.waitForFunction(() => document.querySelector('#pay').hidden, { timeout: 5000 });
  const closedOverflow = await page.evaluate(() => getComputedStyle(document.body).overflow);
  assert(closedOverflow !== 'hidden', '关闭支付层后恢复页面滚动');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `393×852 无横向溢出（${overflow}px）`);

  assert(errors.length === 0, '支付流程无控制台错误');

  const configPage = await browser.newPage();
  const configErrors = [];
  configPage.on('console', (message) => {
    if (message.type() === 'error') configErrors.push(`console: ${message.text()}`);
  });
  configPage.on('pageerror', (error) => configErrors.push(`pageerror: ${error.message}`));
  await configPage.setRequestInterception(true);
  configPage.on('request', (request) => {
    if (request.url().endsWith('/builder/pay.config.json')) {
      request.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          price: 6.6,
          wechatQr: '',
          alipayQr: '',
          payee: '',
          demo: false,
          note: '测试配置',
        }),
      });
      return;
    }
    request.continue();
  });
  await configPage.setViewport({ width: 393, height: 852, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await configPage.goto(`${BASE}/builder/`, { waitUntil: 'networkidle0', timeout: 60000 });
  await configPage.waitForFunction(
    () => document.querySelector('#btn-generate-label')?.textContent?.includes('6.60'),
    { timeout: 10000 }
  );
  const configuredLabel = await configPage.$eval('#btn-generate-label', (element) => element.textContent.trim());
  assert(configuredLabel.includes('6.60'), '价格由 pay.config.json 驱动');

  await setValue(configPage, '#recipient', '配置测试');
  await configPage.click('#btn-generate');
  await configPage.waitForSelector('#pay:not([hidden])', { timeout: 10000 });
  await configPage.click('[data-method="wechat"]');
  await configPage.waitForFunction(
    () => document.querySelector('#pay-qr-status')?.textContent?.includes('收款码未配置'),
    { timeout: 10000 }
  );
  const demoOffState = await configPage.evaluate(() => ({
    text: document.querySelector('#pay-qr-status').textContent.trim(),
    disabled: document.querySelector('#btn-paid').disabled,
  }));
  assert(demoOffState.text.includes('收款码未配置'), 'demo:false 缺码时给出未配置提示');
  assert(demoOffState.disabled, 'demo:false 缺码时禁用我已完成支付');
  assert(configErrors.length === 0, '配置驱动页面无控制台错误');
  await configPage.close();
} catch (error) {
  failures.push(error.message);
  errors.push(error.stack || error.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) server.kill();
}

console.log(JSON.stringify({ checks, failures, errors }, null, 2));
if (failures.length) process.exit(1);
