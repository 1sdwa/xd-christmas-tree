# 献给小邓姐姐的圣诞树

一棵可以用手机旋转、缩放、点亮的 3D 圣诞树。纯静态页面，不需要后端。

## 线上地址

<https://1sdwa.github.io/xd-christmas-tree/>

直接用手机打开即可，第一次进入会先播放拆礼物开场，之后会自动跳过。

## 三档数字产品

同一个仓库包含三档可独立下载、自助使用的数字产品包：

| 档位 | 价格 | 内容 |
| --- | --- | --- |
| 模板包 | ¥39.9 | 中性单文件 `index.html` + 买家文档；直接浏览器打开即可，不含生成器/源码/落地页 |
| 商用版 | ¥129 | 完整前端工程 + 可视化生成器 + 中性落地页模板 + 构建与部署文档；一个主体/一个主站点商用 |
| 创业版 | ¥299 | 商用版全部 + 产品营销六件套 + 运营上架指南 + 一年更新说明；支持多客户交付、多实例部署，禁止转售源包 |

```powershell
node scripts/build-product.mjs        # 生成 dist/product/*.zip 与 build-manifest.json
node scripts/test-product.mjs         # 产品包内部自动测试（当前记录 398/398）
node scripts/product-acceptance.mjs   # 上架后最终独立验收（当前记录 297/297 PASS）
```

- 构建产物在 `dist/product/`，已随 `dist/` 忽略，**不入库**；上架只上传三档 ZIP。
- 上架材料在 `sales/`（产品页、砖块儿（面包多 2.0）/Gumroad 文案、上架清单、FAQ），产品营销内容在
  `marketing/product/`，独立验收报告见 `qa/product-report.md`。
- 上架状态（2026-12-15）：三档商品已在砖块儿上线，均为 **在线 / 审核通过**；公开店铺主页已上线，
  支付宝收款绑定完成；`sales/产品页.html` 与根 `landing/index.html` 已回填真实链接，
  `studio/` 已重建，买家模板 4 个占位符仍保留。
- 最终验收（2026-12-15 上架后复验）：内部测试 398/398、独立验收 297/297 PASS
  （0 FAIL，P0/P1=0），三档商品可继续在线销售。
- 生成器只导出单文件 HTML，**不会自动生成链接、自动托管或自动发布**；买家自行部署或发给收礼人。
- 生成器配置中的 `5.20` 只是内置支付展示层的默认体验价，不是商品档位价格；
  支付层只做展示与人工确认，不验证到账。

## 根生成器、展示页与可选定制代发布

根仓库同时保留现场可用的个人版与生成器：

- `/builder/`：填写称呼、文案、主题和最多 6 张照片，照片在浏览器本地压缩，一键导出专属单文件。
- `landing/`、`marketing/`：根三档数字产品展示页与营销内容包，口径与三档产品一致
  （¥39.9 / ¥129 / ¥299、平台自动发货、买家自助部署），不进入三档产品 ZIP。
- `publish-order.mjs`、`deploy-sites.ps1`、`发布.bat`：
  可选的“店主定制代发布”流程，仅在承接人工上线服务时使用。
- 三档产品包的 Commercial / Pro 使用中性模板 `product/source/landing-template.html` 与独立样式
  `product/source/landing.css`，不直接使用根 `landing/`。

客户照片只在浏览器本地处理，不上传服务器。

## 本地预览

```powershell
node scripts/serve.mjs
```

打开终端里显示的局域网地址，手机和电脑连同一个 Wi-Fi 即可；也可访问：

- 个人页：`http://localhost:5173/`
- 根生成器：`http://localhost:5173/builder/`
- 三档产品展示页：`http://localhost:5173/landing/`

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

根本地离线文件 `offline.html` 约 852 KB；三档数字产品的 Starter 则由中性化后的
单文件单独构建，买家解压后可直接打开 `index.html`。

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

- `docs/架构说明.md`：目录地图、配置契约、构建链、产品包与根生成器关系。
- `docs/开发记录.md`：按时间归档的变更记录、根因与验证结果。
- `docs/故障排查.md`：常见故障的现象、原因、处理与检查命令。
- `交付说明.md`：三档数字产品构建/上架、买家使用方式与可选定制代发布流程。
- `AGENTS.md`：后续 agent 必须遵守的边界、不变量与测试矩阵。
