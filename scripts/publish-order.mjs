#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseArgs } from 'node:util';
import QRCode from 'qrcode';

const ROOT = process.cwd();
const ORDERS_DIR = path.join(ROOT, 'orders');
const DIST_DIR = path.join(ROOT, 'dist', 'orders');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const time =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    (Math.floor(date.getSeconds() / 2) & 0x1f);
  const day =
    (((date.getFullYear() - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { time, day };
}

function makeZip(entries) {
  const parts = [];
  const centralParts = [];
  const { time, day } = dosDateTime();
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const compressed = zlib.deflateRawSync(data, { level: 9 });
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);

    offset += local.length + name.length + compressed.length;
  }

  const central = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, central, end]);
}

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function setMeta(html, key, value) {
  const tag = new RegExp(
    `<meta\\b[^>]*\\b(?:property|name)\\s*=\\s*["']${escapeRegExp(key)}["'][^>]*>`,
    'i'
  );
  const safe = escapeHtml(value);
  if (!tag.test(html)) {
    return html.replace('</head>', `  <meta property="${escapeHtml(key)}" content="${safe}" />\n</head>`);
  }
  return html.replace(tag, (raw) => {
    if (/\bcontent\s*=\s*["'][^"']*["']/i.test(raw)) {
      return raw.replace(/\bcontent\s*=\s*["'][^"']*["']/i, `content="${safe}"`);
    }
    return raw.replace(/\s*\/?>$/, ` content="${safe}" />`);
  });
}

function extractConfig(html) {
  const match = html.match(
    /<script\b[^>]*\bid\s*=\s*["']gift-config["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!match) {
    fail('输入文件里没有 gift-config 配置标签，请确认它由生成器导出，而不是源模板。');
  }
  const raw = match[1].trim();
  if (!raw || raw === '{}' || raw.includes('__GIFT_CONFIG__')) {
    fail('gift-config 还是空模板，请先用生成器导出带内容的成品页面。');
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    fail(`gift-config 不是合法 JSON：${error.message}`);
  }
}

function assertSelfContained(html) {
  const reasons = [];
  if (/<script\b[^>]*\btype\s*=\s*["']module["'][^>]*>/i.test(html)) reasons.push('module 脚本');
  if (
    /<link\b[^>]*\brel\s*=\s*["']stylesheet["'][^>]*\bhref\s*=\s*["'](?!https?:|data:)/i.test(
      html
    )
  ) {
    reasons.push('外部样式');
  }
  if (/<script\b[^>]*\bsrc\s*=\s*["'](?!https?:|data:|blob:)/i.test(html)) reasons.push('外部脚本');
  if (reasons.length) {
    fail(
      `输入文件不是自包含成品（发现${reasons.join('、')}）。\n` +
        '请用生成器导出的“圣诞树-xx.html”，不要直接发布 index.html。'
    );
  }
}

function normalizeBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

async function readConfigFile() {
  try {
    return JSON.parse(await fs.readFile(path.join(ROOT, 'sites.config.json'), 'utf8'));
  } catch {
    return {};
  }
}

async function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        input: { type: 'string' },
        slug: { type: 'string' },
        title: { type: 'string' },
        'base-url': { type: 'string' },
        force: { type: 'boolean', default: false },
        'no-qr': { type: 'boolean', default: false },
        'allow-external': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    fail(`${error.message}\n使用 --help 查看参数。`);
  }

  if (values.help) {
    console.log(`
用法：
  node scripts/publish-order.mjs --input <成品.html> --slug <slug> [选项]

必填：
  --input     生成器导出的 HTML
  --slug      订单标识，只允许小写字母、数字、-（如 xiaodeng）

可选：
  --title     覆盖页面标题（默认读 gift-config）
  --base-url  发布域名（默认读 sites.config.json）
  --force     覆盖已存在的同名订单
  --no-qr     不生成二维码（本地测试用）
  --allow-external  允许含外部资源的 HTML（仅调试用，不推荐）
`);
    return;
  }

  if (!values.input) fail('缺少 --input。');
  if (!values.slug) fail('缺少 --slug。');

  const slug = values.slug.toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(slug) || slug.endsWith('-')) {
    fail('slug 只允许 1–48 位小写字母、数字和 -，且不能以 - 结尾。');
  }
  if (['index', 'assets', 'api', 'g'].includes(slug)) {
    fail(`slug "${slug}" 是保留字，请换一个。`);
  }

  const inputPath = path.resolve(ROOT, values.input);
  let html;
  try {
    html = await fs.readFile(inputPath, 'utf8');
  } catch {
    fail(`找不到输入文件：${inputPath}`);
  }

  const config = extractConfig(html);
  if (!values['allow-external']) assertSelfContained(html);
  const title = String(values.title || config.title || `献给${config.recipient || '你'}的圣诞树`).trim();
  const recipient = String(config.recipient || '').trim();
  const description = String(config.subtitle || config.message || '一棵为你点亮的圣诞树。').trim();
  const siteConfig = await readConfigFile();
  const baseUrl = normalizeBaseUrl(values['base-url'] || siteConfig.baseUrl);
  const link = baseUrl ? `${baseUrl}/g/${slug}/` : '';

  if (!baseUrl && !values['no-qr']) {
    fail(
      '没有配置发布域名。请在 sites.config.json 填入 baseUrl，或加 --base-url https://你的域名；本地测试可加 --no-qr。'
    );
  }

  const orderDir = path.join(ORDERS_DIR, slug);
  const orderHtml = path.join(orderDir, 'index.html');
  if (!values.force) {
    try {
      await fs.access(orderHtml);
      fail(`订单 ${slug} 已存在。确认覆盖请加 --force。`);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }

  let output = html;
  output = output.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`);
  output = output.replace(
    /<meta\b[^>]*\bname\s*=\s*["']description["'][^>]*>/i,
    (raw) => raw.replace(/\bcontent\s*=\s*["'][^"']*["']/i, `content="${escapeHtml(description)}"`)
  );
  output = setMeta(output, 'og:title', title);
  output = setMeta(output, 'og:description', description);
  if (link) {
    output = setMeta(output, 'og:url', link);
    output = output.replace(
      /<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/i,
      `<link rel="canonical" href="${escapeHtml(link)}" />`
    );
  }

  await fs.mkdir(orderDir, { recursive: true });
  await fs.writeFile(orderHtml, output, 'utf8');

  const bytes = Buffer.byteLength(output, 'utf8');
  const meta = {
    slug,
    title,
    recipient,
    createdAt: new Date().toISOString(),
    bytes,
    link,
  };
  await fs.writeFile(path.join(orderDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
  await fs.writeFile(path.join(ORDERS_DIR, '.gitignore'), '*\n!.gitignore\n', 'utf8');

  await fs.mkdir(DIST_DIR, { recursive: true });
  const zipPath = path.join(DIST_DIR, `${slug}.zip`);
  await fs.writeFile(zipPath, makeZip([{ name: 'index.html', data: output }]));

  let qrPath = '';
  if (!values['no-qr']) {
    qrPath = path.join(DIST_DIR, `${slug}-qr.png`);
    await QRCode.toFile(qrPath, link, {
      width: 1024,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0b1220', light: '#ffffff' },
    });
  }

  const zipStat = await fs.stat(zipPath);
  const kb = (size) => `${(size / 1024).toFixed(0)} KB`;

  console.log('');
  console.log('✔ 订单已生成');
  if (link) console.log(`  链接    ${link}`);
  console.log(`  页面    orders/${slug}/index.html  (${kb(bytes)})`);
  console.log(`  压缩包  dist/orders/${slug}.zip     (${kb(zipStat.size)})`);
  if (qrPath) console.log(`  二维码  dist/orders/${slug}-qr.png`);
  console.log('');
  if (!link) console.log('  提示：未配置域名，二维码已跳过。\n');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
