# 圣诞树礼物项目 · Agent 协作约定

本文件作用于整个仓库。任何 agent 在改动前，先读 `docs/架构说明.md` 与
`docs/故障排查.md`；改动后必须更新 `docs/开发记录.md`。

本项目是用户明确指定的当前工作范围，与全局默认的 Novanova 维护任务无关。

## 1. 项目边界

- 当前交付/使用路径（另保留一条已退役历史链）：
  1. 个人礼物页（仓库根，默认收礼人“小邓姐姐”）；
  2. 根客户自助生成器（`/builder/`，最多 24 张照片 + 位置编辑，导出单文件 HTML）；
  3. 两档数字产品（`product/` → `scripts/build-product.mjs` → `dist/product/xd-tree-{classic,upgrade}.zip`）；
  4. 已退役的历史定制代发布链（`builder/` + `publish-order.mjs` + `deploy-sites.ps1` + `发布.bat`）；
     不属于当前两档商品，当前不提供代发布，也不承诺专属链接。
- 当前只有两档在售数字产品，且均为**个人使用授权**：
  - 经典版 ¥5.2：最多 6 张照片，自动排布，无位置编辑器；
  - 升级版 ¥13.14：最多 24 张照片，支持树形位置编辑器（拖拽、左右/高低滑杆、方向键微调、自动排布）。
- 旧三档（模板包 ¥39.9 / 商用版 ¥129 / 创业版 ¥299）已退出；不得恢复旧三档价格、
  Commercial/Pro 分区、商用/转售授权、加微信、专属链接、24 小时交付、2 次修改或自动托管承诺。
- 根 `landing/` 已切换为两档数字产品展示页（¥5.2 / ¥13.14 + 平台自动发货 + 买家自助使用/部署）。
  根 `marketing/` 仍为旧三档历史素材，不得作为当前发布依据；抖音/快手可参考
  `marketing/product/` 与 `dist/promo-v2/`，小红书必须以 `dist/promo-v2/xhs-review/`
  纯内容合规专版为准。
- 不得修改默认收礼人“小邓姐姐”及其默认文案，除非任务明确要求。
- 客户照片只在浏览器本地处理；不得上传服务器，不得提交仓库。
- 不提交 `orders/`、`dist/`、`studio/`、`shots/`、`node_modules/`、`product/staging/`。
  `dist/product/`、`dist/promo-v2/` 属于 `dist/`，同样不入库。
- 不打印、不提交任何平台账号、真实姓名、手机号、支付宝账号、API key、token、Cookie、`.env` 内容或真实收款码。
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
| `photos` | array | 最多 24 项，`{ src: dataURL, caption: string, angle?: number, height?: number }` |

- 个人版无配置时必须回退到 `js/main.js` 的 `DEFAULT_CONFIG`，视觉与文案保持不变。
- 生成器注入 JSON 时必须把 `<` 转义为 `\u003c`，避免 `</script>` 提前闭合。
- 两档数字产品必须使用中性配置（“最特别的你”等），不得注入个人默认值。
- 照片 `angle` 为绕树角度（-180..180，0 为正面）、`height` 为相对高度（0..100）；
  缺省或非法时按当前照片数量自动错落排布，兼容旧的 `{ src, caption }` 配置。
- 升级版导出为每张照片写入 `angle` / `height`；经典版导出只写 `src` / `caption`，不写位置字段。
- 经典版单文件运行时最多接受 6 张照片，强制自动单排并忽略手动位置；升级版运行时上限 24 并保留手动位置。

### 2.2 模板一致性

- **根工程**：`dist/single.html` 与根 `builder/template.html` 必须来自同一次构建，
  SHA256 完全一致。改运行时后必须运行：

```powershell
node scripts/build-single.mjs
node scripts/build-builder.mjs
```

- **两档产品包**：`scripts/build-product.mjs` 分别在 `product/staging/classic` 与
  `product/staging/upgrade` 内运行包内 `build-single` 与 `build-builder`，并断言每档包内
  `dist/single.html` 与 `builder/template.html` 一致。包内模板经过中性化与能力裁剪，
  **不要求与根模板同哈希**。
- 不要手工编辑 `builder/template.html`、`product/staging/**` 或 `dist/product/*.zip`。

### 2.3 Service Worker

- 根 `sw.js` 必须继续跳过 `/builder/` 与 `/g/`：

```js
if (path.includes('/g/') || path.includes('/builder/')) return;
```

- 个人版根路径保持 PWA 离线能力；改预缓存内容时同步提升 `CACHE` 版本（当前 `xd-tree-cache-4`）。
- 单文件成品不注册 SW；两档产品包都是离线单文件包，不包含也不继承根 `sw.js`。

### 2.4 多租户隔离

- 客户页 localStorage 以 `recipient|title` 的 FNV-1a 哈希做命名空间；个人版不加后缀。
- 不要改成全局 key，否则不同客户的“首次开场/主题”会串。
- 生成器草稿 key 为 `xd-tree-builder-draft-v1`，只存文案/主题，不存照片。

### 2.5 成品必须自包含

- 成品不得含外部 `script` / `link` / module 脚本。
- 不要用源 `index.html` 直接交付；`publish-order.mjs` 仅作历史技术资料，当前两档商品不提供代发布。
- 生成器只下载单文件 HTML，不得宣传“自动生成链接 / 自动托管 / 自动发布”。

### 2.6 预览加载顺序

生成器预览必须遵循：

1. 先显示预览容器并锁定滚动；
2. 等两帧、确认 iframe 有实际尺寸；
3. 写入 `srcdoc`；
4. 检查 iframe 内 canvas 宽高；
5. 失败时降级 blob，再失败提供“新窗口打开”。

不要改回“先设 `src` 再取消 `hidden`”，这会让 WebGL 以 0×0 初始化并黑屏。

### 2.6.1 照片数量与位置编辑器

- 照片上限：根生成器与升级版为 24 张；经典版为 6 张，不得把升级版/根生成器退回 6 张上限。
- 升级版生成器必须显示树形位置编辑器：圆形缩略图可拖拽，左右/高低滑杆可精确调整，
  方向键可微调，“自动排布”会按数量重新生成 1/2/3 层错落位置。
- 经典版生成器必须隐藏位置编辑器（`layoutEditor=false`），不写 `angle` / `height`；
  经典版运行时强制自动单排并忽略手动位置。
- 手工调整后的照片在升级版中保留位置；新增、删除或排序只重排未手工定位的照片。
- 位置编辑器映射正面可视范围（左右 -90°..90°），运行时配置契约保留 -180°..180° 兼容能力。
- 旧配置缺少 `angle` / `height` 时必须能自动排布，不得因缺字段崩溃。

### 2.7 两档数字产品

- 档位与价格固定：**经典版 ¥5.2 / 升级版 ¥13.14**；两档均为**个人使用授权**，
  **不含**商用、转售、公开分发或再上架授权。
- 两档 ZIP 均包含 8 个文件：`index.html`、`builder/index.html`、`builder/pay.config.json`、
  `README-买家版.md`、`docs/{自定义指南,部署教程,常见问题,授权说明}.md`。
- 内容边界：
  - 经典版：最多 6 张照片，自动排布；生成器隐藏位置编辑器；导出照片只含 `src` / `caption`；
    单文件运行时上限 6、自动单排；
  - 升级版：最多 24 张照片，1/2/3 层自动排布；生成器保留树形位置编辑器；导出写入 `angle` / `height`；
    单文件运行时保留手动位置；
  - 两档共同：本地离线生成器、3 套主题、单个 HTML 成品、说明与 FAQ；可发给对方或按包内免费静态托管教程自行部署。
- 当前两档商品仅由平台自动发货单文件 HTML；卖家不代发布、不生成或托管专属链接，不提供人工上线服务。
- 买家包内生成器默认配置必须为 `enabled:false`、`unlocked:true`、`price:0`：
  **无二次付款**、不需要收款码、不弹收费金额；不得把 5.20 或任何旧商品价格写回买家包。
- 根 `builder/pay.config.json` 仍保留旧演示配置（`price: 5.2`、`demo: true`），仅服务根生成器的历史演示层；
  它不是两档商品 SKU，不得复制进买家包，也不得写成商品售价。
- 旧三档及旧落地页模板（`product/source/landing-template.html`、`product/source/landing.css`）已退役；
  两档产品包不含落地页、不含营销内容包、不含商用授权。
- `scripts/build-product.mjs` 是中性化、扫描与打包的唯一入口；不得手工改包内文件。
- 产品包内不得出现个人/凭据字符串（`小邓`、`小邓姐姐`、`1sdwa`、`小青`、`wxid_`、
  `ghp_`、`github_pat_`、`sk-`）、旧三档价格/档位、5.20、二次付款、商用/转售授权、
  “加微信 / 专属链接 / 自动托管 / 自动出链接 / 自动发布 / 收益保证”等文案，
  也不得包含真实/疑似收款码图片或 `orders/`、`shots/`、`qa/`、`dist/`、`studio/` 目录。

### 2.8 生成器文案与包内产物一致

- 根 `builder/index.html` 与 `scripts/build-product.mjs` 的 `PRODUCT_COPY_RULES` /
  结果副文案断言必须逐字一致：
  - “所有内容只在这台设备上生成。生成后可直接下载单文件 HTML，可自行部署或发给对方。”
  - “文件已开始下载，可自行部署或发给对方。”
- 修改隐私说明、结果副文案、表单占位或支付提示时，必须同步根生成器、两档产品打包规则与测试；
  不得只改其中一处。
- 支付退改提示中的“联系店主”是客服支持文案，可保留，不属于自动上线承诺。

### 2.9 根展示页、营销内容、studio 与三平台推广

- 根 `landing/index.html` 是两档数字产品展示页（经典版 ¥5.2 / 升级版 ¥13.14、平台自动发货、买家自助使用/部署），
  不进入两档产品 ZIP；卖家真实商品链接不得带入产品包。
- `sales/产品页.html` 只保留经典版与升级版两个 CTA，不得恢复原创业版链接或
  `【替换为面包多商品链接】` 占位符。
- 根 `marketing/` 仍为旧三档历史素材，**不得作为当前发布依据**。`marketing/product/`
  仅可参考抖音/快手两档文案；其中旧的小红书“主页商品入口 / 评论区置顶引导”口径已失效，
  小红书必须以 `dist/promo-v2/xhs-review/` 合规专版为准。
- 三平台推广：**抖音、快手、小红书**。推广视频为中文字幕 + 中文配音 + 原创合成 BGM；
  三条已审阅通过的视频为 `dist/promo-v2/a_classic.mp4`、`b_upgrade.mp4`、`c_compare.mp4`，
  配套 9:16 / 3:4 封面与 SRT 同在 `dist/promo-v2/`。媒体产物位于 `dist/`，不入库。
- 小红书三条合规专版位于 `dist/promo-v2/xhs-review/`：
  `videos/xhs_a_six_photos.mp4`、`videos/xhs_b_twentyfour_photos.mp4`、
  `videos/xhs_c_density_compare.mp4`，以及 3:4 封面、SRT、审阅页 `preview.html` 与文案
  `xhs-copy.md`；均为 `dist/` 产物，不入库。
- 小红书纯内容硬规则：只展示创意、制作过程、交互效果与情绪价值。平台已因“推广其他平台的内容”
  驳回旧版，后续不得出现交易或站外导流表达，包括但不限于“平台付款自动发 ZIP”“平台自动发货”
  “主页自助下单 / 主页有商品入口 / 主页有完整对比”“店名 / 价格 / ¥ / 元 / 购买 / 商品 / 店铺 /
  同款 / 私信 / 联系 / 链接 / 二维码 / 微信 / ZIP / HTML / 免费部署 / 两档 / 经典版 / 升级版 /
  交付 / 授权”。不得引导去主页或评论区购买，不得放站外链接、联系方式、二维码或交易信息，
  不得用谐音、拆字、遮挡等方式规避平台审核。
- 小红书置顶评论须在作品正式发布后补发，且只能是纯内容互动（例如“如果是你，会选哪 6 张照片
  挂上去？”）；当前尚未添加站外链接或交易引导。抖音/快手置顶评论也须遵循平台规则，不放
  站外链接或联系方式。
- `studio/` 与 `dist/studio-site.zip` 由 `node scripts/build-studio.mjs` 从根 `landing/` +
  根 `builder/` 组装，git 忽略、不是数字商品 ZIP；改根 `landing/` 后必须重建。
- 修改根 `landing/`、`marketing/product/` 后必须运行两档口径检索：

```powershell
rg -n --encoding utf-8 "39\.9|¥129|¥299|模板包|商用版|创业版|Commercial|Pro|5\.20|加微信|专属链接|24\s*小时|2\s*次修改|店主代发布|自动托管" landing marketing/product
```

应无正向命中（“不得/不含/不承诺”等否定句需人工确认）。

小红书发布前另查合规专版文案，命中交易/站外导流词即不得排期：

```powershell
rg -n --encoding utf-8 "主页商品入口|主页自助下单|主页有完整对比|平台付款自动发|平台自动发货|店名|价格|¥|元|购买|商品|店铺|同款|私信|联系|链接|二维码|微信|ZIP|HTML|免费部署|两档|经典版|升级版|交付|授权" dist/promo-v2/xhs-review/xhs-copy.md
```

## 3. 工作流程

1. 读 `docs/架构说明.md` 的相关章节与 `docs/故障排查.md`。
2. 只改自己负责的文件；跨模块改动先说明影响面。
3. 修 bug 必须记录根因，不只记录现象。
4. 跑相关测试；产品包验收必须解压 ZIP 到全新临时目录后再测，不能直接测 `product/staging`。
5. 在 `docs/开发记录.md` 追加或更新一条：背景 / 改动 / 根因 / 涉及文件 / 验证 / 部署 SHA / 遗留。
6. 新坑补进 `docs/故障排查.md`。
7. 涉及产品包时，同步检查根工程、两档 `product/staging/**` 与 `dist/product/**` 是否一致。
8. 发布后确认 GitHub Pages deployment 状态为 `success`（或平台最终状态由发布线回填），并更新当前基线。
9. 发布推广内容前核对平台专属合规版本；小红书只能使用 `xhs-review` 纯内容专版，
   置顶评论只能是纯内容互动，不得为交易或站外导流。

## 4. 测试矩阵

| 命令 | 覆盖 |
| --- | --- |
| `node scripts/test-config.mjs` | 配置注入、照片墙、子路径、默认页无回归；当前 PASS（`errors=[]`，`warnings=[]`） |
| `node scripts/test-builder.mjs` | 根生成器端到端；两档改版后独立回归 **30/30 PASS**（历史记录 24/24） |
| `node scripts/test-preview.mjs` | 预览 21 项（含 0×0、srcdoc、blob 兜底）；当前 **21/21 PASS** |
| `node scripts/test-payment.mjs` | 支付层专项 25 项；当前 **25/25 PASS**（根生成器旧展示层；产品包默认关闭支付层） |
| `node scripts/test-sw.mjs` | SW 隔离与离线；当前 PASS（cache `xd-tree-cache-4`，`bypassLeaks=[]`） |
| `node scripts/e2e-acceptance.mjs` | 根页面/生成器黑盒验收（历史记录 44/44） |
| `node scripts/build-single.mjs` | 运行时单文件 |
| `node scripts/build-builder.mjs` | 根生成器模板 |
| `node scripts/build-studio.mjs` | 根展示站 `studio/` + `dist/studio-site.zip`；当前 PASS（15 条目，857.3 KB，不入库） |
| `node scripts/build-product.mjs` | 两档产品组装、能力裁剪、扫描、ZIP 与 manifest |
| `node scripts/test-product.mjs` | 两档包内自动测试（当前记录 **265/265 PASS**，0 FAIL，runtimeErrors=0） |
| `node scripts/product-acceptance.mjs` | 两档最终独立验收（当前记录 **127/127 PASS**，0 FAIL，P0=0，P1=0） |

- Node 优先使用 `D:\chatGPT\Github\.runtime\node-v22.21.0-win-x64\node.exe`。
- headless 测试可用 `?quality=low` 提速；真机仍需覆盖 iPhone Safari、微信内置浏览器、保存贺卡。
- 根工程两档改版后的独立回归已通过：`test-config` PASS（`errors=[]`，`warnings=[]`）、
  `test-preview` 21/21、`test-builder` 30/30、`test-payment` 25/25、
  `test-sw` PASS（cache `xd-tree-cache-4`，`bypassLeaks=[]`）、`build-studio` PASS；
  静态一致性 **23/23 PASS**，`git diff --check` 通过（仅 LF→CRLF 提示）。
- 不要把历史 24/24 根生成器数字或旧三档 398/398、297/297、256/256 当作当前基线数字；
  旧三档数字仅作历史记录。

## 5. 文件所有权建议

| 区域 | 主要文件 |
| --- | --- |
| 运行时 | `js/main.js`、`index.html`、`css/style.css`、`scripts/build-single.mjs`、`sw.js` |
| 生成器 | `builder/**`、`scripts/build-builder.mjs`、`scripts/test-builder.mjs`、`scripts/test-preview.mjs`、`scripts/test-payment.mjs` |
| 产品打包 | `product/**`、`scripts/build-product.mjs`、`scripts/test-product.mjs`、`scripts/product-acceptance.mjs` |
| 上架/营销 | `sales/**`、`marketing/product/**`、`qa/product-report.md` |
| 推广媒体 | `dist/promo-v2/**`（产物不入库，由内容线维护） |
| 已退役历史发布 | `scripts/publish-order.mjs`、`scripts/deploy-sites.ps1`、`发布.bat`、`sites.config.json`（不属于当前商品） |
| 根展示/营销内容 | `landing/**`、`marketing/product/**`、`scripts/build-studio.mjs` |
| 文档 | `AGENTS.md`、`docs/**`、`交付说明.md`、`README.md` |

一个 agent 只领一条线，避免同时改同一个文件；改生成器与产品包文案时由同一 agent 负责同步。
根 `marketing/` 属于待清理的历史三档素材，若要改它，先确认已由内容线统一迁移为两档。

## 6. 构建、打包与部署

### 6.1 根工程

```powershell
node scripts/build-single.mjs
node scripts/build-builder.mjs
node scripts/test-preview.mjs
node scripts/test-builder.mjs
node scripts/test-payment.mjs
```

### 6.2 两档数字产品

```powershell
node scripts/build-product.mjs
node scripts/test-product.mjs
node scripts/product-acceptance.mjs
```

- 输出位于 `dist/product/`：`xd-tree-classic.zip`、`xd-tree-upgrade.zip`、
  `build-manifest.json`、`test-report.json`、`acceptance-report.json`。
- `dist/product/` 与 `product/staging/` 不入库；上架只上传两档 ZIP。
- 产品 ZIP 的文件名、大小、文件数与 SHA256 以 `dist/product/build-manifest.json` 为准；
  文档中的哈希快照仅代表某次构建，重建后必须同步核对。
- 根 `landing/` 与 `marketing/product/` 不进入两档 ZIP；改根 `landing/` 后运行
  `node scripts/build-studio.mjs` 重建 `studio/` 与 `dist/studio-site.zip`。
- 上架材料：`sales/上架清单.md`、`sales/面包多上架文案.md`、`sales/Gumroad-listing-en.md`、
  `sales/自动回复与FAQ.md`、`sales/产品页.html`（仅两个 CTA）、`sales/assets/cover-{classic,upgrade}.png`、
  `marketing/product/`、`qa/product-report.md`。
- 销售价格、自动回复、营销文案必须统一为 `5.2 / 13.14`；两档均为个人使用授权。
- 销售平台为砖块儿（面包多 2.0），成交手续费约 2%，支付宝已绑定；Gumroad 备用。
  当前 `91465` 经典版 ¥5.2 与 `91466` 升级版 ¥13.14 均已在线、审核通过，`91467` 已下架；
  三平台 9 条均已定时并核对，具体排期见第 7 节与 `dist/promo-v2/publish/publish-record.json`
  （不入库）。

### 6.3 已退役：历史定制代发布

当前两档数字产品仅自动发货单文件 HTML，卖家不代发布、不承诺专属链接。
`scripts/publish-order.mjs`、`scripts/deploy-sites.ps1`、`发布.bat` 与 `sites.config.json`
仅作历史技术资料，不属于当前交付流程；不得在商品页、自动回复、客服口径或推广内容中承诺代发布或专属链接。

- 个人页与根生成器当前部署在 GitHub Pages（`main` 根目录自动部署）：
  `https://1sdwa.github.io/xd-christmas-tree/`
- 两档数字产品不需要卖家部署；买家本地生成单文件，或按包内教程自行部署。

## 7. 当前基线（两档改版，2026-12-16，两档已上线，9 条已定时，功能发布已部署）

- **功能发布提交**：`81e3685`（`81e36859a3b641c11017b7c0d576b7fc605703ea`，
  `Launch two-tier gift product and 24-photo editor`），已推送 `origin/main`
  （`99644b9..81e3685`）。前序 `99644b9` 仅作为历史发布基线保留。
- **工作区状态**：功能发布时工作区干净；本次仅做发布状态文档回填并单独提交，
  不包含业务代码或产品包改动。`dist/`、`studio/`、`shots/`、`orders/`、
  `product/staging/` 均不入库。
- **部署状态**：GitHub Pages run `49766030688` 为 `completed/success`，
  `build`、`report-build-status`、`deploy` 三个 job 均 success；deployment
  `8595528156` 状态 `success`（环境 `github-pages`，SHA `81e3685`）。
  线上地址：`https://1sdwa.github.io/xd-christmas-tree/`（根生成器 `/builder/`）。
  本机无法直连 `github.io`，未做本机浏览器直连验收；部署结论基于 GitHub Pages
  run/deployment 状态与远端树 blob 校验，远端树与本地一致。
- **在售结构（平台两档已上线）**：
  - 经典版 ¥5.2：最多 6 张照片，自动排布；无位置编辑器、不写 `angle/height`；
  - 升级版 ¥13.14：最多 24 张照片；树形位置编辑器（拖拽、左右/高低滑杆、方向键微调、自动排布）；
  - 两档均含本地离线生成器、3 套主题、单个 HTML 成品、说明/FAQ；均为个人使用授权，不含商用/转售。
- **支付口径**：买家包内 `builder/pay.config.json` 默认 `enabled:false`、`unlocked:true`、`price:0`；
  无二次付款、无 5.20、无真实收款码。根 `builder/pay.config.json` 的旧演示配置只服务根生成器。
- **产品验收（已确认）**：`test-product` **265/265 PASS**（0 FAIL，runtimeErrors=0）；
  `product-acceptance` **127/127 PASS**（0 FAIL，P0=0，P1=0）。两档 ZIP 与 `dist/product/build-manifest.json`
  一致；当前构建快照（重建后以 manifest 为准）：
  - 经典版：531,208 B，8 文件，`9adc6b350b9a7b6eaf4df89e6ae88e41bf3c3e447936f274cae4888b45ad93d9`
  - 升级版：532,128 B，8 文件，`f22b1cfb0d959343c1b9abd9318534143652bd4527857e972ff6f79e821d68cd`
- **根工程独立回归（已确认）**：`test-config` PASS（`errors=[]`，`warnings=[]`）；
  `test-preview` **21/21 PASS**；`test-builder` **30/30 PASS**；`test-payment` **25/25 PASS**；
  `test-sw` PASS（cache `xd-tree-cache-4`，`bypassLeaks=[]`）；
  `build-studio` PASS；静态一致性 **23/23 PASS**；`git diff --check` 通过（仅 LF→CRLF 提示）。
- **展示站构建**：`studio/index.html` 与 `landing/index.html` 同哈希
  `a7319e55f452a70d6e7b3e8211c471d093bd7e0b5021cb101def954775aea86c`；
  `dist/studio-site.zip` 已重建（15 条目，857.3 KB，git 忽略、不入库）。
- **平台与支付状态**：销售平台为砖块儿（面包多 2.0），成交手续费约 2%，支付宝已绑定；
  `91465` 经典版 ¥5.2 已在线、审核通过；`91466` 升级版 ¥13.14 已在线、审核通过；
  `91467` 已下架。不记录任何账号、真实姓名、手机号或凭据。
- **三平台 9 条排期（均已定时并核对，2026-12-16）**：
  - 抖音（内容管理核对，均仅 1 条、时间匹配）：`a_classic` 2026-12-16 20:00；
    `b_upgrade` 2026-12-17 19:30；`c_compare` 2026-12-18 12:30。
  - 快手（作品管理核对，共 3 条、均仅 1 条、时间匹配）：`a_classic` 2026-12-16 20:30；
    `b_upgrade` 2026-12-17 20:00；`c_compare` 2026-12-18 13:00。
  - 小红书（合规专版，审核通过并定时）：a《把想说的话，挂上圣诞树》2026-12-16 21:00；
    b《24张照片，也能排得好看》2026-12-17 20:30；
    c《6张轻巧，24张丰富，你选哪种》2026-12-18 13:30。
    旧不合规 a/c 定时笔记已撤回删除，旧 b 驳回笔记已删除，无重复。
- **小红书合规**：纯内容展示，不得出现交易信息、站外导流或主页/评论区购买引导；
  禁用词与执行规则见 2.9。合规资产在 `dist/promo-v2/xhs-review/`
  （`preview.html`、`xhs-copy.md`、三条视频、3:4 封面与 SRT，不入库）。
- **发布记录与复核快照**：`dist/promo-v2/publish/publish-record.json`、
  `dist/promo-v2/xhs-review/final-xhs-check.json`、`dist/promo-v2/xhs-review/verify-dy-ks.json`
  （均不入库）。复核显示三平台 9 条各仅 1 次、标题与时间匹配；置顶评论待作品正式发布后补发，
  当前未添加站外链接或交易引导。
- **根展示与推广**：根 `landing/index.html` 已切两档；`studio/` 已与 `landing/index.html` 同哈希。
  `dist/promo-v2/` 下 `a_classic.mp4`、`b_upgrade.mp4`、`c_compare.mp4` 及 9:16 封面与 SRT
  用于抖音/快手；小红书必须使用 `dist/promo-v2/xhs-review/` 合规专版，媒体产物均不入库。
- **推广平台口径**：抖音、快手、小红书；中文字幕 + 中文配音 + 原创合成 BGM；
  `marketing/product/` 中旧小红书主页/评论区导流文案不得使用，小红书以
  `dist/promo-v2/xhs-review/` 与 2.9 纯内容规则为准；根 `marketing/` 为旧三档历史素材，
  不得用于新投放。
- **线上**：`https://1sdwa.github.io/xd-christmas-tree/`（根生成器 `/builder/`）。
  线上对应功能发布 `81e3685`，GitHub Pages run `49766030688` 与 deployment
  `8595528156` 均为 `success`；本机无法直连 `github.io`，未做本机浏览器直连验收。
