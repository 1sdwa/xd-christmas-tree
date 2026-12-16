# 献给小邓姐姐的圣诞树

一棵可以用手机旋转、缩放、点亮的 3D 圣诞树。纯静态页面，不需要后端。

## 线上地址

<https://1sdwa.github.io/xd-christmas-tree/>

直接用手机打开即可，第一次进入会先播放拆礼物开场，之后会自动跳过。

## 两档数字产品

同一个仓库包含两档可独立下载、离线自助使用的数字产品包。两档均为**个人使用授权**，不含商用、转售或再分发授权：

| 档位 | 价格 | 内容 | 照片能力 |
| --- | --- | --- | --- |
| 经典版 | ¥5.2 | 本地离线生成器 + 单个 HTML 成品 + 3 套主题 + 买家文档/FAQ | 最多 6 张，自动排布 |
| 升级版 | ¥13.14 | 同经典版全部内容 + 树形位置编辑器 | 最多 24 张；拖拽、左右/高低滑杆、方向键微调、自动排布 |

- 两档 ZIP 均为 8 个文件：`index.html`、`builder/index.html`、`builder/pay.config.json`、`README-买家版.md`、`docs/{自定义指南,部署教程,常见问题,授权说明}.md`。
- 买家生成器默认关闭并解锁支付层（`enabled:false`、`unlocked:true`、`price:0`），无二次收费；不承诺自动生成公开链接或自动托管，需要公开链接时按包内免费静态托管教程自行部署。
- 照片只在本机浏览器处理；无后端、无付费 API、无固定成本。
- 平台为砖块儿（面包多 2.0），成交手续费约 2%，支付宝已绑定；Gumroad 可作备用渠道。

```powershell
node scripts/build-product.mjs        # 生成 dist/product/xd-tree-{classic,upgrade}.zip 与 build-manifest.json
node scripts/test-product.mjs         # 产品包内部自动测试（当前记录 265/265）
node scripts/product-acceptance.mjs   # 独立验收（当前记录 127/127 PASS）
```

- 构建产物在 `dist/product/`，已随 `dist/` 忽略，**不入库**；上架只上传 `xd-tree-classic.zip` 与 `xd-tree-upgrade.zip`。ZIP 大小、文件数与 SHA256 以 `dist/product/build-manifest.json` 为准。
- 上架材料在 `sales/`（产品页、砖块儿（面包多 2.0）/Gumroad 文案、上架清单、FAQ、两档封面），推广文案在 `marketing/product/`，独立验收报告见 `qa/product-report.md`。
- 当前状态（2026-12-16）：砖块儿 `91465` 经典版 ¥5.2、`91466` 升级版 ¥13.14 均已在线、审核通过，`91467` 已下架；支付宝已绑定。三平台 9 条均已定时并核对：抖音 12-16 20:00 / 12-17 19:30 / 12-18 12:30；快手 12-16 20:30 / 12-17 20:00 / 12-18 13:00；小红书合规专版 12-16 21:00 / 12-17 20:30 / 12-18 13:30。旧不合规小红书笔记已删除，无重复；置顶评论待正式发布后补发。
- 功能发布 `81e3685`（`Launch two-tier gift product and 24-photo editor`）已推送 `origin/main`，GitHub Pages run `49766030688` / deployment `8595528156` 均为 `success`，线上 <https://1sdwa.github.io/xd-christmas-tree/>。本机无法直连 `github.io`，未做本机浏览器直连验收；部署结论基于 Pages 状态与远端树 blob 校验，远端树与本地一致。
- 最终包内验收：内部测试 265/265、独立验收 127/127 PASS（0 FAIL，P0/P1=0）。
- 根工程独立回归：`test-config` PASS（`errors=[]`，`warnings=[]`）、`test-preview` 21/21、`test-builder` 30/30、`test-payment` 25/25、`test-sw` PASS（cache `xd-tree-cache-4`，`bypassLeaks=[]`）、`build-studio` PASS；静态一致性 23/23 PASS，`git diff --check` 通过（仅 LF→CRLF 提示）。
- 旧三档（模板包/商用版/创业版，¥39.9/¥129/¥299）已退出，不再作为当前可售商品。

## 根生成器、展示页与已退役历史发布

根仓库同时保留现场可用的个人版与生成器：

- `/builder/`：根客户自助生成器，最多 24 张照片；可按 `js/main.js` 的配置契约生成单文件 HTML。根 `builder/pay.config.json` 仍保留旧演示配置（`price: 5.2`、`demo: true`），只服务根生成器，不是两档商品 SKU，也不会进入买家产品包。
- `landing/`：根两档数字产品展示页（经典版 ¥5.2 / 升级版 ¥13.14），不进入两档产品 ZIP；改根 `landing/` 后运行 `node scripts/build-studio.mjs` 重建 `studio/` 与 `dist/studio-site.zip`。当前构建 PASS，`studio/index.html` 与 `landing/index.html` 同哈希 `a7319e55f452a70d6e7b3e8211c471d093bd7e0b5021cb101def954775aea86c`，`dist/studio-site.zip` 共 15 条目、857.3 KB（不入库）。
- `marketing/product/`：两档推广文案、7 天计划与短视频脚本，抖音/快手可参考；其中旧的小红书主页/评论区导流口径已失效，小红书以 `dist/promo-v2/xhs-review/` 合规专版为准。根 `marketing/` 仍为旧三档历史素材，不得作为当前发布依据。
- `publish-order.mjs`、`deploy-sites.ps1`、`发布.bat`：已退役的历史定制代发布技术资料，不属于当前两档商品；当前卖家不代发布，也不承诺专属链接。

客户照片只在浏览器本地处理，不上传服务器。

## 三平台推广素材

- 推广平台：抖音、快手、小红书。
- 抖音/快手：`dist/promo-v2/` 下三条已审阅 9:16 视频 `a_classic.mp4`、`b_upgrade.mp4`、`c_compare.mp4` 及 9:16 封面/SRT。
- 小红书：只使用 `dist/promo-v2/xhs-review/` 纯内容合规专版（`videos/xhs_{a_six_photos,b_twentyfour_photos,c_density_compare}.mp4`、3:4 封面、SRT、`preview.html`、`xhs-copy.md`）；平台已因“推广其他平台的内容”驳回旧版，不得出现交易、价格、SKU、主页/评论区购买引导、站外链接、二维码或联系方式，也不得用谐音/拆字/遮挡规避审核。
- 置顶评论在作品正式发布后补发：抖音/快手按平台规则，小红书只能是纯内容互动，不含交易或站外导流。
- 排期与复核：`dist/promo-v2/publish/publish-record.json`、`dist/promo-v2/xhs-review/final-xhs-check.json`、`dist/promo-v2/xhs-review/verify-dy-ks.json`（均不入库）。
- 视频均为中文字幕 + 中文配音 + 原创合成 BGM；媒体产物在 `dist/`，不入库。

## 本地预览

```powershell
node scripts/serve.mjs
```

打开终端里显示的局域网地址，手机和电脑连同一个 Wi-Fi 即可；也可访问：

- 个人页：`http://localhost:5173/`
- 根生成器：`http://localhost:5173/builder/`
- 两档产品展示页：`http://localhost:5173/landing/`

## 部署到 GitHub Pages（个人页）

1. 在 GitHub 新建一个 **Public** 仓库，不要勾选 “Add a README file”。
2. 在项目目录执行：

   ```powershell
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```

3. 打开仓库的 **Settings → Pages**，Source 选择 **Deploy from a branch**，
   Branch 选择 `main`，目录选 `/(root)`，保存。
4. 一两分钟后访问 `https://<你的用户名>.github.io/<仓库名>/`。

也可以直接运行：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/deploy.ps1 -RepoUrl "https://github.com/<你的用户名>/<仓库名>.git"
```

## 离线备份

根本地离线文件 `offline.html` 约 852 KB；两档数字产品均包含中性化单文件 `index.html` 与离线生成器 `builder/index.html`，买家解压后可直接以 `file://` 打开。

## 可以改的地方

个人版的默认文案在 `js/main.js` 顶部的 `DEFAULT_CONFIG`，页面也可以通过
`index.html` 里的 `<script id="gift-config" type="application/json">` 覆盖。
根客户版由 `builder/` 自动注入配置，不需要改代码。

## 小细节

- 第一次打开会先出现拆礼物开场，之后通过 `localStorage` 记住，不再重复。
- 音乐由 WebAudio 实时合成，不依赖音频文件，可随时静音。
- 点树下的苹果、礼物盒、装饰球、树顶星都有不同反应。
- 树里藏了一颗小金球，找到会放烟花。
- 右侧信封按钮可以把当前画面导出成贺卡。

## 工程文档

- `docs/架构说明.md`：目录地图、配置契约、构建链、两档产品与根生成器关系。
- `docs/开发记录.md`：按时间归档的变更记录、根因与验证结果。
- `docs/故障排查.md`：常见故障的现象、原因、处理与检查命令。
- `交付说明.md`：两档数字产品构建/上架、买家使用方式与已退役代发布边界说明。
- `AGENTS.md`：后续 agent 必须遵守的边界、不变量与测试矩阵。
