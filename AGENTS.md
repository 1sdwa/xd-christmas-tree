# 圣诞树礼物项目 · Agent 协作约定

本文件作用于整个仓库。任何 agent 在改动前，先读 `docs/架构说明.md` 与
`docs/故障排查.md`；改动后必须更新 `docs/开发记录.md`。

本项目是用户明确指定的当前工作范围，与全局默认的 Novanova 维护任务无关。

## 1. 项目边界

- 四条交付/使用路径：
  1. 个人礼物页（仓库根，默认收礼人“小邓姐姐”）；
  2. 根客户自助生成器（`/builder/`，导出单文件 HTML）；
  3. 三档数字产品（`product/` → `scripts/build-product.mjs` → `dist/product/*.zip`）；
  4. 可选定制代发布链（`builder/` + `publish-order.mjs` + `deploy-sites.ps1` + `发布.bat`）。
- 根 `landing/`、`marketing/` 与 `studio/` 展示站必须跟随三档数字产品口径
  （¥39.9 / ¥129 / ¥299 + 平台自动发货 + 买家自助使用/部署），不得恢复旧定制价格、
  代发布或加微信私信文案。
- 不得修改默认收礼人“小邓姐姐”及其默认文案，除非任务明确要求。
- 客户照片只在浏览器本地处理；不得上传服务器，不得提交仓库。
- 不提交 `orders/`、`dist/`、`studio/`、`shots/`、`node_modules/`、`product/staging/`。
  `dist/product/` 属于 `dist/`，同样不入库。
- 不打印、不提交任何 API key、token、Cookie、`.env` 内容或真实收款码。
- 未经用户明确要求，不要 `git commit` 或 `git push`。

## 2. 关键不变量

### 2.1 配置入口

`index.html` 中必须有：

```html
<script id="gift-config" type="application/json">{}</script>
```

字段契约：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `recipient` | string | 收礼人，≤16 字 |
| `title` | string | 主标题，≤40 字 |
| `subtitle` | string | 副标题，≤60 字，可为空 |
| `message` | string | 开场结束后的 toast，≤80 字 |
| `signature` | string | 木牌/贺卡署名，≤24 字 |
| `fileName` | string | 导出 PNG 文件名（不含扩展名） |
| `theme` | `0 \| 1 \| 2` | 初始主题：暖金 / 冰蓝 / 莓果 |
| `intro` | boolean | 是否启用首次拆礼物开场 |
| `photos` | array | 最多 6 项，`{ src: dataURL, caption: string }` |

- 个人版无配置时必须回退到 `js/main.js` 的 `DEFAULT_CONFIG`，视觉与文案保持不变。
- 生成器注入 JSON 时必须把 `<` 转义为 `\u003c`，避免 `</script>` 提前闭合。
- 三档数字产品必须使用中性配置（“最特别的你”等），不得注入个人默认值。

### 2.2 模板一致性

- **根工程**：`dist/single.html` 与根 `builder/template.html` 必须来自同一次构建，
  SHA256 完全一致。改运行时后必须运行：

```powershell
node scripts/build-single.mjs
node scripts/build-builder.mjs
```

- **三档产品包**：`scripts/build-product.mjs` 会在 `product/staging/commercial` 内
  运行 `build-single` 与 `build-builder`，并断言包内 `dist/single.html` 与
  `builder/template.html` 一致。包内模板经过中性化，**不要求与根模板同哈希**。
- 不要手工编辑 `builder/template.html`、`product/staging/**` 或 `dist/product/*.zip`。

### 2.3 Service Worker

- 根 `sw.js` 必须继续跳过 `/builder/` 与 `/g/`：

```js
if (path.includes('/g/') || path.includes('/builder/')) return;
```

- 个人版根路径保持 PWA 离线能力；改预缓存内容时同步提升 `CACHE` 版本（当前 `xd-tree-cache-4`）。
- 单文件成品不注册 SW；Starter 不受 SW 影响，Commercial / Pro 部署后继承根 `sw.js`。

### 2.4 多租户隔离

- 客户页 localStorage 以 `recipient|title` 的 FNV-1a 哈希做命名空间；个人版不加后缀。
- 不要改成全局 key，否则不同客户的“首次开场/主题”会串。
- 生成器草稿 key 为 `xd-tree-builder-draft-v1`，只存文案/主题，不存照片。

### 2.5 成品必须自包含

- 成品不得含外部 `script` / `link` / module 脚本。
- `publish-order.mjs` 会校验；不要用 `index.html` 直接发布。
- 生成器只下载单文件 HTML，不得宣传“自动生成链接 / 自动托管 / 自动发布”。

### 2.6 预览加载顺序

生成器预览必须遵循：

1. 先显示预览容器并锁定滚动；
2. 等两帧、确认 iframe 有实际尺寸；
3. 写入 `srcdoc`；
4. 检查 iframe 内 canvas 宽高；
5. 失败时降级 blob，再失败提供“新窗口打开”。

不要改回“先设 `src` 再取消 `hidden`”，这会让 WebGL 以 0×0 初始化并黑屏。

### 2.7 三档数字产品

- 档位与价格固定：**模板包 ¥39.9 / 商用版 ¥129 / 创业版 ¥299**。
- 内容边界：
  - Starter：6 个文件（单文件 `index.html` + 5 份买家文档），**不含**生成器、源码、落地页、商用授权；
  - Commercial：46 个文件，完整工程 + 生成器 + 落地页模板 + 脚本 + 文档，**不含**营销包；
  - Pro：55 个文件，Commercial 全部 + `marketing/product/` 六件套 + 运营与更新文档；
    禁止转售源包。
- `product/source/landing-template.html` 与 `product/source/landing.css` 是 Commercial / Pro
  唯一落地页模板与样式，必须保留 `【你的品牌名】`、`【你的价格】`、`【你的联系方式】`、
  `【你的收款方式】` 四个占位符；根 `landing/index.html` / `landing/landing.css` 是卖家三档展示页
  （已回填真实商品链接与公开店铺主页），不能直接打包。
- `scripts/build-product.mjs` 是中性化、扫描与打包的唯一入口；不得手工改包内文件。
- 产品包内不得出现个人/凭据字符串（`小邓`、`小邓姐姐`、`1sdwa`、`小青`、`wxid_`、
  `ghp_`、`github_pat_`、`sk-`）或真实/疑似收款码图片，也不得包含
  `orders/`、`shots/`、`qa/`、`dist/`、`studio/` 目录。
- 生成器 `pay.config.json` 默认 `demo: true`、`price: 5.2`，**5.20 不是商品 SKU 价格**；
  支付层只做展示和人工确认，不验证到账，也没有禁用弹层的独立开关。

### 2.8 生成器文案与包内产物一致

- 根 `builder/index.html` 与 `scripts/build-product.mjs` 的 `PRODUCT_COPY_RULES` /
  结果副文案断言必须逐字一致：
  - “所有内容只在这台设备上生成。生成后可直接下载单文件 HTML，可自行部署或发给对方。”
  - “文件已开始下载，可自行部署或发给对方。”
- 修改隐私说明、结果副文案、表单占位或支付提示时，必须同步根生成器、产品打包规则与测试；
  不得只改其中一处。
- 支付退改提示中的“联系店主”是客服支持文案，可保留，不属于自动上线承诺。

### 2.9 根展示页、营销内容与 studio

- 根 `landing/index.html` 是三档数字产品展示页（¥39.9 / ¥129 / ¥299、平台自动发货、买家自助部署），
  当前已回填 3 个真实商品链接 + 1 个公开店铺主页，保留 `data-builder-link`，不再保留购买链接占位符；
  它不进入 Commercial / Pro 产品包，卖家真实链接不得带入产品包。
- `product/source/landing-template.html` 与 `product/source/landing.css` 仍是 Commercial / Pro
  唯一包内落地页模板与样式；产品包不复制根 `landing/index.html` 或根 `landing/landing.css`。
- `sales/产品页.html` 的 6 处 CTA 已回填砖块儿真实商品链接，不得回退为
  `【替换为面包多商品链接】` 占位符。
- 买家模板 `product/source/landing-template.html` 仍保留 4 个中性占位符；修改卖家展示页时不要误改它。
- 根 `marketing/` 是卖家三档营销内容（7 天计划、短视频脚本、私信话术等）；
  只有 `marketing/product/` 六件套会同步进 Pro 包。
- `studio/` 与 `dist/studio-site.zip` 由 `node scripts/build-studio.mjs` 从根 `landing/` +
  根 `builder/` 组装，git 忽略、不是数字商品 ZIP；改根 `landing/` 后必须重建。
- 修改根 `landing/`、`marketing/` 后必须运行旧词检索：

```powershell
rg -n --encoding utf-8 "5\.20|69\.9|¥\s*99|加微信|专属链接|24\s*小时|2\s*次修改|店主代发布" landing marketing studio/index.html
```

应无输出；生成器 `5.20` 只可作为支付展示层说明，不能写成商品 SKU。

## 3. 工作流程

1. 读 `docs/架构说明.md` 的相关章节与 `docs/故障排查.md`。
2. 只改自己负责的文件；跨模块改动先说明影响面。
3. 修 bug 必须记录根因，不只记录现象。
4. 跑相关测试。
5. 在 `docs/开发记录.md` 追加或更新一条：背景 / 改动 / 根因 / 涉及文件 / 验证 / 部署 SHA / 遗留。
6. 新坑补进 `docs/故障排查.md`。
7. 涉及产品包时，同步检查根工程与 `product/staging/**`、`dist/product/**` 是否一致。
8. 发布后确认 GitHub Pages deployment 状态为 `success`，并更新当前基线。

## 4. 测试矩阵

| 命令 | 覆盖 |
| --- | --- |
| `node scripts/test-config.mjs` | 配置注入、照片墙、子路径、默认页无回归 |
| `node scripts/test-builder.mjs` | 根生成器端到端（当前记录 24/24） |
| `node scripts/test-preview.mjs` | 预览 21 项（含 0×0、srcdoc、blob 兜底） |
| `node scripts/test-payment.mjs` | 支付层 25 项（方式切换、缺码、快照重下） |
| `node scripts/test-sw.mjs` | SW 隔离与离线 |
| `node scripts/e2e-acceptance.mjs` | 根页面/生成器黑盒验收 44 项 |
| `node scripts/build-single.mjs` | 运行时单文件 |
| `node scripts/build-builder.mjs` | 根生成器模板 |
| `node scripts/build-studio.mjs` | 根展示站 `studio/` + `dist/studio-site.zip`（根 landing + 根 builder） |
| `node scripts/build-product.mjs` | 三档产品组装、扫描、ZIP 与 manifest |
| `node scripts/test-product.mjs` | 产品包内部测试（当前记录 398/398） |
| `node scripts/product-acceptance.mjs` | 上架后最终独立验收（当前记录 297/297 PASS，0 FAIL，P0/P1=0） |

- Node 优先使用 `D:\chatGPT\Github\.runtime\node-v22.21.0-win-x64\node.exe`。
- headless 测试可用 `?quality=low` 提速；真机仍需覆盖 iPhone Safari、微信内置浏览器、保存贺卡。
- 产品包验收必须解压 ZIP 到全新临时目录后再测，不能直接测 `product/staging`。

## 5. 文件所有权建议

| 区域 | 主要文件 |
| --- | --- |
| 运行时 | `js/main.js`、`index.html`、`css/style.css`、`scripts/build-single.mjs`、`sw.js` |
| 生成器 | `builder/**`、`scripts/build-builder.mjs`、`scripts/test-builder.mjs`、`scripts/test-preview.mjs`、`scripts/test-payment.mjs` |
| 产品打包 | `product/**`、`scripts/build-product.mjs`、`scripts/test-product.mjs`、`scripts/product-acceptance.mjs` |
| 上架/营销 | `sales/**`、`marketing/product/**`、`qa/product-report.md` |
| 可选发布 | `scripts/publish-order.mjs`、`scripts/deploy-sites.ps1`、`发布.bat`、`sites.config.json` |
| 根展示/营销内容 | `landing/**`、`marketing/**`、`scripts/build-studio.mjs` |
| 文档 | `AGENTS.md`、`docs/**`、`交付说明.md`、`README.md` |

一个 agent 只领一条线，避免同时改同一个文件；改生成器与产品包文案时由同一 agent 负责同步。

## 6. 构建、打包与部署

### 6.1 根工程

```powershell
node scripts/build-single.mjs
node scripts/build-builder.mjs
node scripts/test-preview.mjs
node scripts/test-builder.mjs
node scripts/test-payment.mjs
```

### 6.2 三档数字产品

```powershell
node scripts/build-product.mjs
node scripts/test-product.mjs
node scripts/product-acceptance.mjs
```

- 输出位于 `dist/product/`：`xd-tree-starter.zip`、`xd-tree-commercial.zip`、
  `xd-tree-pro.zip`、`build-manifest.json`、`test-report.json`。
- `dist/product/` 与 `product/staging/` 不入库；上架只上传三档 ZIP。
- 根 `landing/` 与 `marketing/` 不进入三档 ZIP；改根 `landing/` 后运行
  `node scripts/build-studio.mjs` 重建 `studio/` 与 `dist/studio-site.zip`。
- 上架材料：`sales/上架清单.md`、`sales/面包多上架文案.md`、`sales/Gumroad-listing-en.md`、
  `sales/自动回复与FAQ.md`、`sales/产品页.html`（6 处 CTA 已回填砖块儿真实商品链接）、
  `marketing/product/`、`qa/product-report.md`。
- 销售价格、自动回复、营销文案必须统一为 `39.9 / 129 / 299`。

### 6.3 可选定制代发布

```powershell
node scripts/publish-order.mjs --input ".\圣诞树-XX.html" --slug xx
powershell -ExecutionPolicy Bypass -File scripts\deploy-sites.ps1 -Zip
```

- 个人页与根生成器当前部署在 GitHub Pages（`main` 根目录自动部署）：
  `https://1sdwa.github.io/xd-christmas-tree/`
- 定制代发布商单建议腾讯 EdgeOne Pages；部署后把域名回填 `sites.config.json` 的 `baseUrl`。
- 上线后核对：`/`、`/builder/`、`/g/<slug>/`（可选）三个地址。
- 数字产品不需要卖家部署；买家自行部署或直接打开 Starter 单文件。

## 7. 当前基线（2026-12-15，已上架，工作区待提交）

- **HEAD**：`084e06b`（`Document release baseline and deployment status`）；功能提交
  `059425a`（`Add three-tier digital product packages and launch materials`）已推送 `origin/main`。
- **工作区状态**：存在未提交的上架后更新，尚无新提交 SHA。待提交内容包括：
  `landing/index.html`、`sales/**`、`qa/product-report.md`、`scripts/product-acceptance.mjs`、
  `docs/**` 以及 `sales/` 下新增封面/执行单；`sales/**` 由发布线清理，文档线不修改。
  `studio/`、`dist/`、`product/staging/` 为重建/临时产物，已被 git 忽略，未入库。
- **部署状态**：GitHub Pages `pages build and deployment` 对功能提交 `059425a` 为
  `completed/success`（run `49321051176`，deployment `8539691629`，环境 `github-pages`）；
  当前工作区上架后更新尚未提交/部署。
- **上架状态（2026-12-15）**：三档商品已在砖块儿（面包多 2.0）上架，均为**在线 / 审核通过**，
  交付文件均为“当前可用”；公开店铺主页已上线并展示 3 件作品（入口见
  `sales/砖块儿上架执行单.md`）；支付宝收款绑定已完成，微信收款当前地区不支持但不影响销售。
  不记录任何真实姓名、支付宝账号、手机号或凭据。
- **展示与链接**：`sales/产品页.html` 的 6 处 CTA、根 `landing/index.html` 的 3 个商品链接 +
  1 个公开店铺主页均已回填真实链接，无占位符；`studio/index.html` 已重建并与 `landing/index.html`
  同哈希：18,632 B，`71370d34bce3624d6ed0c0f59ada79f84220af62d6b1a9a74d4fb8153ae57e86`。
  买家模板 `product/source/landing-template.html` 的 4 个占位符仍保留。
- **根模板 SHA256**：`dist/single.html` = 根 `builder/template.html` =
  `2D51E9688920A7EA5C2A5050895DE3A53CE8D620F66FF62346DF111B3D16D9D9`；
  单文件 872,557 B（约 852 KB）。
- **产品包中性模板 SHA256**：`9a0d8206b898b875118a186c027c5f87df40a32ed152857701dce1bb77edd8f3`；
  871,942 B（与根模板不同是设计使然）。
- **产品包中性落地页**：使用独立源 `product/source/landing-template.html`
  （`99ab5f2ce2ae22e2af4c613914708f63d7233ef7aa185e3bfd6c621c17883151`）与
  `product/source/landing.css`
  （`2f85e49c284119d4a78622e92e9cedc153c10aadbd31e9dbb7afe550ce05161c`）；
  不再复制根 `landing/landing.css`。
- **三档 ZIP**（`dist/product/`，不入库）：
  - Starter：256,116 B，6 文件，`b56275acb301ad8d7a7d72becb384696f9cf81c4737573304c18f34f9c55fb29`
  - Commercial：2,099,122 B，46 文件，`5e75ad0fcc1025c61483e4f1806d4d08454e1a3036264993078cd65bc553a3b3`
  - Pro：2,127,363 B，55 文件，`7c1ed7ae51249f3ffbf7da713b29f4eb571811016fcfc9c1ecb9487dae540012`
- **最终验收结论（2026-12-15 上架后复验）**：上架后最终独立验收通过，三档商品可继续在线销售；
  `test-product` **398/398 PASS**（0 FAIL，runtimeErrors=0），
  `product-acceptance` **297/297 PASS**（0 FAIL，P0=0，P1=0）。
  `scripts/product-acceptance.mjs` 已同步上架后真实链接断言，报告见 `qa/product-report.md`；
  P1/P2 保持清零，买家模板占位符未被误改。
- **其他已记录测试结果**：根预览 21/21；根生成器 24/24；支付 25/25；历史黑盒验收 44/44。
- **测试口径说明**：`test-product` 398/398 是三档包内自动测试；
  `product-acceptance` 297/297 是上架后最终独立验收（上架前中间复验 256/256 仅作历史记录）；
  两者统计口径不同，不是回归。
- **文档主线**：`docs/运营手册.md`、`docs/客户须知.md`、`docs/发布方案.md` 已统一为
  三档数字产品（¥39.9 / ¥129 / ¥299）+ 平台自动发货 + 买家自助使用/部署；
  “定制代发布”只作为独立报价的可选附加服务单列，不属于三档 SKU。
- **根内容口径**：根 `landing/`、`marketing/` 已切换为三档数字产品口径，
  `studio/` 与 `dist/studio-site.zip` 已按根 `landing/` + 根 `builder/` 重建；
  后续改根落地页必须重建 `studio/`。
- **线上**：`https://1sdwa.github.io/xd-christmas-tree/`（根生成器 `/builder/`）。
  `059425a` 已上线；`084e06b` 是发布基线文档提交；当前工作区上架后变更待提交部署。
