import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const PRODUCT_DIR = path.join(ROOT, 'product');
const STAGING_ROOT = path.join(PRODUCT_DIR, 'staging');
const DIST_ROOT = path.join(ROOT, 'dist', 'product');

const TIERS = Object.freeze([
  {
    key: 'classic',
    label: '经典版',
    zipName: 'xd-tree-classic.zip',
    maxPhotos: 6,
    autoSingleRow: true,
    layoutEditor: false,
  },
  {
    key: 'upgrade',
    label: '升级版',
    zipName: 'xd-tree-upgrade.zip',
    maxPhotos: 24,
    autoSingleRow: false,
    layoutEditor: true,
  },
]);

const NEUTRAL_CONFIG = Object.freeze({
  recipient: '最特别的你',
  title: '献给最特别的你',
  subtitle: '愿这棵树，替我把祝福慢慢说给你听',
  message: '圣诞快乐。',
  signature: 'To 最特别的你',
  fileName: '给最特别的你',
  theme: 0,
  intro: true,
  photos: [],
});

const PAY_CONFIG = Object.freeze({
  enabled: false,
  unlocked: true,
  price: 0,
  wechatQr: '',
  alipayQr: '',
  payee: '',
  demo: false,
  note: '',
});

const NEUTRAL_COPY_RULES = [
  ['献给小邓姐姐的圣诞树', '献给最特别的你'],
  ['给小邓姐姐的圣诞树', '给最特别的你'],
  ['圣诞快乐，小邓姐姐。', '圣诞快乐。'],
  ['To 小邓姐姐', 'To 最特别的你'],
  ['例如：小邓姐姐', '例如：最特别的你'],
  ['献给小邓的圣诞树', '献给最特别的你'],
  ['给小邓的圣诞树', '给最特别的你'],
  ['圣诞快乐，小邓。', '圣诞快乐。'],
  ['To 小邓', 'To 最特别的你'],
  ['例如：小邓', '例如：最特别的你'],
  ['https://1sdwa.github.io/xd-christmas-tree/', ''],
  ['1sdwa.github.io/xd-christmas-tree', ''],
  ['1sdwa.github.io', ''],
  ['小邓姐姐', '最特别的你'],
  ['小邓', '最特别的你'],
  ['1sdwa', ''],
  ['小青', '最特别的你'],
];

const PRODUCT_COPY_RULES = [
  [
    '所有内容只在这台设备上生成。生成后，把文件发回给店主，就能得到一个专属链接。',
    '所有内容只在这台设备上生成。生成后可直接下载单文件 HTML，可自行部署或发给对方。',
  ],
  [
    '生成后，把文件发回给店主，就能得到一个专属链接。',
    '生成后可直接下载单文件 HTML，可自行部署或发给对方。',
  ],
  [
    '文件已开始下载。把它发回给店主，就能生成链接。',
    '文件已开始下载，可自行部署或发给对方。',
  ],
  ['把它发回给店主，就能生成链接。', '可自行部署或发给对方。'],
];

const BANNED_PATTERN =
  /小邓|1sdwa|小青|wxid_|ghp_|github_pat_|sk-[A-Za-z0-9]{12,}|发回给店主|生成链接|专属链接|自动出链接|自动托管|加微信|模板包|商用版|创业版|5\.20|39\.9|¥\s*(?:129|299)|(?:129|299)\s*元|orders\/|shots\/|qa\//i;
const DATA_URL_PATTERN =
  /data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*,(?:[a-z0-9+/=%._~-]+)/gi;
const PERSONAL_HEAD_TAGS = [
  /[ \t]*<meta\b[^>]*\bproperty=["']og:url["'][^>]*>[ \t]*\r?\n?/gi,
  /[ \t]*<meta\b[^>]*\bproperty=["']og:image(?::[a-z]+)?["'][^>]*>[ \t]*\r?\n?/gi,
  /[ \t]*<meta\b[^>]*\bname=["']twitter:image(?::[a-z]+)?["'][^>]*>[ \t]*\r?\n?/gi,
  /[ \t]*<link\b[^>]*\brel=["']canonical["'][^>]*>[ \t]*\r?\n?/gi,
];
const QR_LIKE_NAME =
  /^(?:pay-(?:wechat|alipay)|wechat-qr|wechat|alipay|qr(?:code)?)\.(?:png|jpe?g|webp|gif)$/i;
const FORBIDDEN_DIR_NAMES = new Set([
  '.git',
  'node_modules',
  'orders',
  'shots',
  'qa',
  'dist',
  'studio',
  'landing',
  'marketing',
  'sales',
]);
const TEXT_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.css',
  '.js',
  '.mjs',
  '.json',
  '.webmanifest',
  '.md',
  '.txt',
  '.svg',
  '.xml',
  '',
]);

function assertChild(parent, target, label) {
  const relative = path.relative(parent, target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`拒绝操作未授权目录（${label}）：${target}`);
  }
}

async function exists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function ensureDir(target) {
  await fs.mkdir(target, { recursive: true });
}

async function copyFile(src, dest) {
  await ensureDir(path.dirname(dest));
  await fs.copyFile(src, dest);
}

async function copyDir(src, dest) {
  await ensureDir(dest);
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else if (entry.isFile()) {
      await copyFile(srcPath, destPath);
    }
  }
}

async function listFiles(dir, prefix = '') {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full, relative)));
    } else if (entry.isFile()) {
      const stat = await fs.stat(full);
      files.push({ relative, full, size: stat.size });
    }
  }
  return files;
}

function isTextFile(filePath) {
  const base = path.basename(filePath);
  if (base === '.nojekyll' || base === 'LICENSE' || base === 'LICENSE.txt') return true;
  return TEXT_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function readUtf8(filePath) {
  return fs.readFile(filePath, 'utf8').then((text) => text.replace(/\r\n/g, '\n'));
}

function neutralizeCopy(text) {
  let result = text;
  for (const [from, to] of NEUTRAL_COPY_RULES) {
    result = result.replaceAll(from, to);
  }
  for (const [from, to] of PRODUCT_COPY_RULES) {
    result = result.replaceAll(from, to);
  }
  return result;
}

function stripPersonalHeadTags(html) {
  let result = html;
  for (const pattern of PERSONAL_HEAD_TAGS) {
    result = result.replace(pattern, '');
  }
  return result;
}

function findBannedInText(text) {
  const sanitized = text.replace(DATA_URL_PATTERN, 'data:[embedded]');
  return sanitized.match(BANNED_PATTERN)?.[0] || '';
}

function mustReplace(text, from, to, label) {
  if (!text.includes(from)) {
    throw new Error(`构建替换失败（${label}）：未找到预期片段`);
  }
  return text.replace(from, () => to);
}

function injectGiftConfig(html, config) {
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  const tag = /<script\b[^>]*\bid=["']gift-config["'][^>]*>[\s\S]*?<\/script>/i;
  if (!tag.test(html)) throw new Error('单文件缺少 gift-config 配置入口');
  return html.replace(tag, () => `<script id="gift-config" type="application/json">${json}</script>`);
}

async function writeText(filePath, content) {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, content, 'utf8');
}

async function writeJson(filePath, value) {
  await writeText(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

async function runNodeScript(cwd, scriptRelativePath, label) {
  const result = spawnSync(process.execPath, [scriptRelativePath], {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 180000,
  });
  if (result.error) throw new Error(`${label} 启动失败：${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${label} 失败（退出码 ${result.status}）：\n${result.stdout || ''}\n${result.stderr || ''}`);
  }
  return result;
}

function psQuote(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

async function compressZip(stagingDir, zipPath) {
  await ensureDir(path.dirname(zipPath));
  await fs.rm(zipPath, { force: true });

  const command = [
    "$ErrorActionPreference = 'Stop'",
    `$items = Get-ChildItem -LiteralPath ${psQuote(stagingDir)} -Force | Select-Object -ExpandProperty FullName`,
    "if (-not $items) { throw 'staging directory is empty' }",
    `Compress-Archive -LiteralPath $items -DestinationPath ${psQuote(zipPath)} -Force`,
  ].join('; ');
  const encoded = Buffer.from(command, 'utf16le').toString('base64');

  const candidates = [
    ['pwsh', ['-NoProfile', '-EncodedCommand', encoded]],
    ['powershell.exe', ['-NoProfile', '-EncodedCommand', encoded]],
  ];

  let lastError = '';
  for (const [commandName, args] of candidates) {
    const result = spawnSync(commandName, args, {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 180000,
    });
    if (!result.error && result.status === 0 && (await exists(zipPath))) return;
    lastError = result.error?.message || result.stderr || result.stdout || `exit ${result.status}`;
  }

  const entries = (await fs.readdir(stagingDir)).sort((a, b) => a.localeCompare(b));
  if (!entries.length) throw new Error('无法打包空目录');
  const tarResult = spawnSync('tar', ['-a', '-cf', zipPath, '-C', stagingDir, ...entries], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 180000,
  });
  if (tarResult.error || tarResult.status !== 0) {
    throw new Error(
      `压缩失败：${lastError}\n${tarResult.error?.message || tarResult.stderr || ''}`
    );
  }
}

function patchClassicRuntime(source) {
  let result = mustReplace(
    source,
    'const PHOTO_LIMIT = 24;',
    'const PHOTO_LIMIT = 6;',
    '经典版运行时照片上限'
  );
  const photoMapper = `      .map((item) => ({
        src: item.src,
        caption: cleanText(item.caption, 40),
        angle:
          typeof item.angle === 'number' && Number.isFinite(item.angle)
            ? clamp(item.angle, -180, 180)
            : null,
        height:
          typeof item.height === 'number' && Number.isFinite(item.height)
            ? clamp(item.height, 0, 100)
            : null,
      }))`;
  const autoMapper = `      .map((item) => ({
        src: item.src,
        caption: cleanText(item.caption, 40),
        angle: null,
        height: null,
      }))`;
  result = mustReplace(result, photoMapper, autoMapper, '经典版强制自动排布');
  return result;
}

function patchBuilderJs(source, tier) {
  let result = source;

  const originalPayConfig = `  const DEFAULT_PAY_CONFIG = {
    price: 5.2,
    wechatQr: './assets/pay-wechat.png',
    alipayQr: './assets/pay-alipay.png',
    payee: '',
    demo: true,
    note: '虚拟内容，生成后不支持退款；支付遇到问题请联系店主',
  };`;
  const productPayConfig = `  const DEFAULT_PAY_CONFIG = {
    enabled: false,
    unlocked: true,
    price: 0,
    wechatQr: '',
    alipayQr: '',
    payee: '',
    demo: false,
    note: '',
  };`;
  result = mustReplace(result, originalPayConfig, productPayConfig, '支付默认配置');

  const payMergeAnchor = `    merged.demo = merged.demo === true;
    merged.wechatQr = typeof merged.wechatQr === 'string' ? merged.wechatQr : '';`;
  const payMergeReplacement = `    merged.demo = merged.demo === true;
    merged.enabled = merged.enabled !== false;
    merged.unlocked = merged.unlocked === true;
    merged.wechatQr = typeof merged.wechatQr === 'string' ? merged.wechatQr : '';`;
  result = mustReplace(result, payMergeAnchor, payMergeReplacement, '支付开关字段');

  const originalApply = `    state.payConfig = merged;
    const amount = priceText(merged.price);
    els.generateLabel.textContent = \`\${amount} 生成圣诞树\`;
    els.priceNodes.forEach((node) => {
      node.textContent = amount;
    });
    els.payNote.textContent = merged.note;
    els.payNoteConfirm.textContent = merged.note;`;
  const productApply = `    state.payConfig = merged;
    const payActive = merged.enabled !== false && merged.unlocked !== true;
    const amount = priceText(merged.price);
    els.generateLabel.textContent = payActive ? \`\${amount} 生成圣诞树\` : '生成圣诞树';
    els.priceNodes.forEach((node) => {
      node.textContent = payActive ? amount : '';
    });
    els.payNote.textContent = merged.note || '';
    els.payNoteConfirm.textContent = merged.note || '';`;
  result = mustReplace(result, originalApply, productApply, '生成按钮价格展示');

  const originalLoadPay = `  async function loadPayConfig() {
    applyPayConfig(DEFAULT_PAY_CONFIG);
    try {
      const response = await fetch(PAY_CONFIG_URL, { cache: 'no-store' });
      if (!response.ok) throw new Error(\`HTTP \${response.status}\`);
      const config = await response.json();
      applyPayConfig(config);
    } catch (error) {
      /* 支付配置加载失败时保留默认演示配置，页面仍可测试 */
    }
  }`;
  const productLoadPay = `  async function loadPayConfig() {
    applyPayConfig(DEFAULT_PAY_CONFIG);
    if (location.protocol === 'file:') {
      const embedded = document.querySelector('#gift-pay-config');
      if (embedded) {
        try {
          applyPayConfig(JSON.parse(embedded.textContent || '{}'));
        } catch (error) {
          /* 内置配置解析失败时保持默认关闭 */
        }
      }
      return;
    }
    try {
      const response = await fetch(PAY_CONFIG_URL, { cache: 'no-store' });
      if (!response.ok) throw new Error(\`HTTP \${response.status}\`);
      const config = await response.json();
      applyPayConfig(config);
    } catch (error) {
      /* 支付配置加载失败时保持默认关闭，页面仍可使用 */
    }
  }`;
  result = mustReplace(result, originalLoadPay, productLoadPay, '离线支付配置加载');

  const templateAnchor = '  async function loadTemplate() {';
  const templateHelper = `  function readEmbeddedGiftTemplate() {
    const node = document.querySelector('#gift-template');
    if (!node) return '';
    try {
      const parsed = JSON.parse(node.textContent || '""');
      return typeof parsed === 'string' ? parsed : '';
    } catch (error) {
      return '';
    }
  }

  async function loadTemplate() {`;
  result = mustReplace(result, templateAnchor, templateHelper, '内嵌模板读取函数');

  const originalTemplateStart = `    if (state.template) return state.template;
    if (state.templatePromise) return state.templatePromise;
    const params = new URLSearchParams(location.search);`;
  const productTemplateStart = `    if (state.template) return state.template;
    if (state.templatePromise) return state.templatePromise;
    const embedded = readEmbeddedGiftTemplate();
    if (embedded) {
      if (!/id=["']gift-config["']/.test(embedded)) {
        throw new Error('模板版本不匹配：缺少配置入口');
      }
      state.template = embedded;
      return embedded;
    }
    const params = new URLSearchParams(location.search);`;
  result = mustReplace(result, originalTemplateStart, productTemplateStart, '内嵌模板优先加载');

  result = result.replaceAll(
    '生成器需要通过网址打开，不能直接双击本地文件',
    '模板加载失败，请重新下载压缩包'
  );

  const originalGenerate = `    const config = buildConfig();
    const hash = hashConfig(config);
    if (state.paidHash && state.paidHash === hash) {
      void runGeneration(config);
      return;
    }
    openPay(config);`;
  const productGenerate = `    const config = buildConfig();
    const hash = hashConfig(config);
    if (state.payConfig.enabled === false || state.payConfig.unlocked === true) {
      void runGeneration(config);
      return;
    }
    if (state.paidHash && state.paidHash === hash) {
      void runGeneration(config);
      return;
    }
    openPay(config);`;
  result = mustReplace(result, originalGenerate, productGenerate, '默认跳过支付层');

  if (tier.autoSingleRow) {
    result = mustReplace(
      result,
      '  const MAX_PHOTOS = 24;',
      '  const MAX_PHOTOS = 6;',
      '经典版生成器照片上限'
    );
    const originalPhotoMap = `      photos: state.photos.map((photo) => ({
        src: photo.src,
        caption: photo.caption.trim(),
        angle: Math.round(clampNumber(photo.angle, -90, 90)),
        height: Math.round(clampNumber(photo.height, 0, 100)),
      })),`;
    const classicPhotoMap = `      photos: state.photos.map((photo) => ({
        src: photo.src,
        caption: photo.caption.trim(),
      })),`;
    result = mustReplace(result, originalPhotoMap, classicPhotoMap, '经典版自动单排输出');
  }

  if (/5\.20/.test(result)) {
    throw new Error('生成器脚本仍包含 5.20 价格文案');
  }
  return result;
}

async function buildNeutralSingle(workDir, tier) {
  await ensureDir(workDir);

  const sourceFiles = [
    ['index.html', 'index.html'],
    ['js/main.js', 'js/main.js'],
    ['css/style.css', 'css/style.css'],
    ['icons/icon-192.png', 'icons/icon-192.png'],
    ['scripts/build-single.mjs', 'scripts/build-single.mjs'],
  ];
  for (const [from, to] of sourceFiles) {
    await copyFile(path.join(ROOT, from), path.join(workDir, to));
  }

  const htmlPath = path.join(workDir, 'index.html');
  let html = await readUtf8(htmlPath);
  html = stripPersonalHeadTags(html);
  html = neutralizeCopy(html);
  await writeText(htmlPath, html);

  const scriptPath = path.join(workDir, 'js/main.js');
  let script = await readUtf8(scriptPath);
  script = neutralizeCopy(script);
  if (tier.autoSingleRow) script = patchClassicRuntime(script);
  await writeText(scriptPath, script);

  await runNodeScript(workDir, path.join('scripts', 'build-single.mjs'), `${tier.key} build-single`);
  const singlePath = path.join(workDir, 'dist', 'single.html');
  if (!(await exists(singlePath))) throw new Error('build-single 未生成 dist/single.html');

  let single = await readUtf8(singlePath);
  single = injectGiftConfig(single, NEUTRAL_CONFIG);
  single = stripPersonalHeadTags(single);
  single = neutralizeCopy(single);
  const hit = findBannedInText(single);
  if (hit) throw new Error(`${tier.label}单文件仍包含禁用字符串：${hit}`);
  return single;
}

async function prepareTier(tier) {
  const tierDir = path.join(STAGING_ROOT, tier.key);
  const workDir = path.join(STAGING_ROOT, `_work-${tier.key}`);
  await ensureDir(tierDir);

  const templateHtml = await buildNeutralSingle(workDir, tier);
  await writeText(path.join(tierDir, 'index.html'), templateHtml);

  const builderHtmlSource = neutralizeCopy(await readUtf8(path.join(ROOT, 'builder/index.html')));
  const builderCssSource = neutralizeCopy(await readUtf8(path.join(ROOT, 'builder/builder.css')));
  const builderJsSource = neutralizeCopy(await readUtf8(path.join(ROOT, 'builder/builder.js')));
  const builderJs = patchBuilderJs(builderJsSource, tier).replace(/<\/script/gi, '<\\/script');
  let builderHtml = builderHtmlSource;
  let builderCss = builderCssSource;

  if (tier.autoSingleRow) {
    builderHtml = mustReplace(
      builderHtml,
      '<p>可选，最多 24 张；照片数量和树上位置都能自己安排</p>',
      '<p>可选，最多 6 张；会自动排成一行弧形</p>',
      '经典版照片说明'
    );
    builderHtml = mustReplace(
      builderHtml,
      '<small>最多 24 张</small>',
      '<small>最多 6 张</small>',
      '经典版照片按钮上限'
    );
    builderHtml = builderHtml.replaceAll(
      '<h3>在树上安排位置</h3>',
      '<h3>照片自动排布</h3>'
    );
    builderHtml = builderHtml.replaceAll(
      '<p>拖动圆形缩略图调整左右和高低，也可以选中后用滑杆微调。</p>',
      '<p>经典版会按照片数量自动排成一行弧形，无需手动调整。</p>'
    );
    builderCss += '\n/* 经典版：照片自动单排弧形 */\n#photo-layout { display: none !important; }\n';
  }

  if (/<\/style/i.test(builderCss)) throw new Error('生成器样式包含非法结束标签');
  if (/<\/script/i.test(builderJs)) throw new Error('生成器脚本包含非法结束标签');

  const styleTag = /<link\s+rel=["']stylesheet["']\s+href=["']\.\/builder\.css(?:\?[^"']*)?["']\s*\/?>/i;
  if (!styleTag.test(builderHtml)) throw new Error('生成器模板未找到 builder.css 引用');
  builderHtml = builderHtml.replace(styleTag, () => `<style>\n${builderCss}\n</style>`);

  const scriptTag = /<script\s+src=["']\.\/builder\.js(?:\?[^"']*)?["']\s*><\/script>/i;
  if (!scriptTag.test(builderHtml)) throw new Error('生成器模板未找到 builder.js 引用');
  const payJson = JSON.stringify(PAY_CONFIG).replace(/</g, '\\u003c');
  const templateJson = JSON.stringify(templateHtml)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  const inlineScripts = [
    `<script id="gift-pay-config" type="application/json">${payJson}</script>`,
    `<script id="gift-template" type="application/json">${templateJson}</script>`,
    `<script>\n${builderJs}\n</script>`,
  ].join('\n');
  builderHtml = builderHtml.replace(scriptTag, () => inlineScripts);

  if (!builderHtml.includes('id="gift-template"')) throw new Error('离线生成器缺少内嵌模板');
  if (!builderHtml.includes('id="gift-pay-config"')) throw new Error('离线生成器缺少内置支付开关');
  if (/\b(?:src|href)=["']https?:\/\//i.test(builderHtml)) {
    throw new Error('离线生成器包含外部 http(s) 资源');
  }
  const builderHit = findBannedInText(builderHtml);
  if (builderHit) throw new Error(`${tier.label}离线生成器包含禁用字符串：${builderHit}`);

  await writeText(path.join(tierDir, 'builder', 'index.html'), builderHtml);
  await writeJson(path.join(tierDir, 'builder', 'pay.config.json'), PAY_CONFIG);

  await copyBuyerDocs(tier.key, tierDir);
  await fs.rm(workDir, { recursive: true, force: true });
}

async function copyBuyerDocs(tierKey, destRoot) {
  const docsDir = path.join(PRODUCT_DIR, 'docs', tierKey);
  if (!(await exists(docsDir))) throw new Error(`缺少买家文档目录：${docsDir}`);
  const files = await listFiles(docsDir);
  if (!files.length) throw new Error(`${tierKey} 买家文档为空`);
  for (const file of files) {
    const target =
      file.relative === 'README-买家版.md'
        ? path.join(destRoot, 'README-买家版.md')
        : path.join(destRoot, 'docs', file.relative);
    await copyFile(file.full, target);
  }
}

async function scanStaging(tier, stagingDir) {
  const files = await listFiles(stagingDir);
  const results = {
    tier: tier.key,
    label: tier.label,
    files: files.length,
    banned: [],
    forbiddenDirs: [],
    qrFiles: [],
  };
  const dirs = new Set();

  for (const file of files) {
    const segments = file.relative.split('/');
    for (let i = 0; i < segments.length - 1; i += 1) dirs.add(segments[i]);
    if (QR_LIKE_NAME.test(path.basename(file.relative))) results.qrFiles.push(file.relative);

    const buffer = await fs.readFile(file.full);
    if (isTextFile(file.full)) {
      const hit = findBannedInText(buffer.toString('utf8'));
      if (hit) results.banned.push({ file: file.relative, term: hit });
    } else {
      for (const term of ['小邓', '1sdwa', '小青']) {
        if (
          buffer.includes(Buffer.from(term, 'utf8')) ||
          buffer.includes(Buffer.from(term, 'utf16le'))
        ) {
          results.banned.push({ file: file.relative, term });
          break;
        }
      }
    }
  }

  for (const dir of dirs) {
    if (FORBIDDEN_DIR_NAMES.has(dir)) results.forbiddenDirs.push(dir);
  }

  if (results.banned.length || results.forbiddenDirs.length || results.qrFiles.length) {
    const parts = [];
    if (results.banned.length) {
      parts.push(`禁用字符串：${JSON.stringify(results.banned.slice(0, 8))}`);
    }
    if (results.forbiddenDirs.length) {
      parts.push(`禁用目录：${[...new Set(results.forbiddenDirs)].join(', ')}`);
    }
    if (results.qrFiles.length) parts.push(`疑似收款码图片：${results.qrFiles.join(', ')}`);
    throw new Error(`${tier.label}扫描未通过：${parts.join('；')}`);
  }

  return { ...results, status: 'pass' };
}

async function packageTier(tier, stagingDir) {
  const files = await listFiles(stagingDir);
  const zipPath = path.join(DIST_ROOT, tier.zipName);
  await compressZip(stagingDir, zipPath);
  const zipStat = await fs.stat(zipPath);
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const sha256 = crypto.createHash('sha256').update(await fs.readFile(zipPath)).digest('hex');
  return {
    tier: tier.key,
    label: tier.label,
    zipName: tier.zipName,
    zipBytes: zipStat.size,
    contentBytes: totalBytes,
    fileCount: files.length,
    sha256,
    maxPhotos: tier.maxPhotos,
    layoutEditor: tier.layoutEditor,
    files: files.map(({ relative, size }) => ({ relative, size })),
  };
}

async function main() {
  for (const [target, label] of [
    [STAGING_ROOT, 'product/staging'],
    [DIST_ROOT, 'dist/product'],
  ]) {
    assertChild(ROOT, target, label);
  }
  assertChild(PRODUCT_DIR, STAGING_ROOT, 'product/staging');

  await fs.rm(STAGING_ROOT, { recursive: true, force: true });
  await fs.rm(DIST_ROOT, { recursive: true, force: true });
  await ensureDir(STAGING_ROOT);
  await ensureDir(DIST_ROOT);

  const scans = [];
  const products = [];

  for (const tier of TIERS) {
    console.log(`\n[${tier.key}] 组装${tier.label}中性单文件与离线生成器…`);
    await prepareTier(tier);
    const tierDir = path.join(STAGING_ROOT, tier.key);
    const scan = await scanStaging(tier, tierDir);
    scans.push(scan);
    const product = await packageTier(tier, tierDir);
    products.push(product);
    console.log(`  ${tier.label}扫描通过：${scan.files} 个文件`);
  }

  const manifest = {
    builtAt: new Date().toISOString(),
    productLine: 'two-tier-zero-fixed-cost',
    tiers: TIERS.map((tier) => ({
      key: tier.key,
      label: tier.label,
      maxPhotos: tier.maxPhotos,
      layoutEditor: tier.layoutEditor,
      zipName: tier.zipName,
    })),
    neutralConfig: NEUTRAL_CONFIG,
    payConfig: PAY_CONFIG,
    products,
    scans,
  };
  await writeJson(path.join(DIST_ROOT, 'build-manifest.json'), manifest);

  for (const product of products) {
    const mb = (product.zipBytes / 1024 / 1024).toFixed(2);
    const kb = (product.zipBytes / 1024).toFixed(1);
    console.log(`\n${product.zipName}  ${kb} KB (${mb} MB)，${product.fileCount} 个文件`);
    console.log(`  SHA256 ${product.sha256}`);
    for (const file of product.files) {
      console.log(`  ${file.relative}  ${(file.size / 1024).toFixed(1)} KB`);
    }
  }

  console.log('\n两档产品构建完成：dist/product/');
}

await main();
