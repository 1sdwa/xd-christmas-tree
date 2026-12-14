# 交互式 3D 圣诞树 · 商用版使用说明

这是一套可完整二次开发的静态 3D 圣诞树礼物项目：包含 3D 礼物页源码、客户自助生成器、礼物服务落地页模板、部署与构建脚本，以及可改写的默认文案。所有照片都在客户浏览器本地处理，不需要服务器和数据库。

## 包里有什么

| 路径 | 用途 |
| --- | --- |
| `index.html` | 礼物页入口，含 `#gift-config` 配置入口 |
| `js/`、`css/` | 3D 场景、主题、交互、照片墙、音频与页面样式 |
| `vendor/` | 本地 Three.js 与后处理模块，不依赖 CDN |
| `icons/`、`assets/` | 应用图标与中性分享图 `assets/og.png` |
| `sw.js`、`manifest.webmanifest` | PWA 离线缓存与应用清单 |
| `builder/` | 客户自助生成器：填文案、选主题、传照片、预览并导出单文件 |
| `builder/pay.config.json` | 生成器收款配置，默认 `demo: true` |
| `landing/` | 礼物服务落地页模板，含 `【你的品牌名】`、`【你的价格】` 等占位符与三张中性样例图；复制或部署前替换占位符即可 |
| `scripts/` | 本地预览与构建脚本 |
| `docs/` | 部署、自定义、FAQ 与商用授权说明 |

说明：压缩包不包含 `node_modules`、真实收款码、个人账号、真实域名或客户数据。仅预览页面不需要安装依赖；需要重新打包单文件时再运行 `npm install`。

## 30 秒上手

1. 安装 Node.js 18 或更高版本。
2. 在本文件夹打开终端，运行：

   ```powershell
   node scripts/serve.mjs
   ```

3. 浏览器打开终端显示的地址，分别查看：
   - `http://localhost:5173/`：默认礼物页
   - `http://localhost:5173/builder/`：客户生成器
   - `http://localhost:5173/landing/`：礼物服务落地页模板（替换占位符即可使用）
4. 在生成器里填写称呼、文案、主题，上传 1 张照片，点“预览效果”检查，再点带价格的生成按钮；默认 `demo: true`，不会要求真实收款码，可直接下载成品 HTML。

## 本地预览

```powershell
node scripts/serve.mjs
```

端口被占用时可指定：

```powershell
$env:PORT=5180; node scripts/serve.mjs
```

终端还会打印局域网地址；手机和电脑连接同一个 Wi‑Fi 后，可用手机访问局域网地址测试旋转、缩放和照片上传。

## 重新构建

只改文案或配置时，不一定需要重新构建；改了 `js/main.js`、`css/style.css` 或 `index.html` 后，按顺序执行：

```powershell
npm install
node scripts/build-single.mjs
node scripts/build-builder.mjs
node scripts/build-studio.mjs
```

- `build-single` 生成 `dist/single.html`，是完整离线单文件。
- `build-builder` 把单文件同步到 `builder/template.html`，两者必须来自同一次构建。
- `build-studio` 生成 `studio/` 与 `dist/studio-site.zip`，是“落地页 + 生成器”的可上传站点包。

详细说明见 `docs/自定义指南.md`。

## 三种部署方式

| 平台 | 推荐用途 | 入口 |
| --- | --- | --- |
| GitHub Pages | 个人展示、演示、低流量静态页 | 仓库 Settings → Pages → 分支根目录 |
| 腾讯 EdgeOne Pages | 国内访问更稳的客户站点 | 上传 `dist/studio-site.zip` 或 `studio/` 文件夹 |
| Cloudflare Pages | 海外访问、备用线路 | Workers & Pages → Pages → Upload assets |

每一步操作、域名与备案提示、部署后验收清单见 `docs/部署教程.md`。

## 如何改默认文案

默认文案有两层：运行时的 `DEFAULT_CONFIG` 和页面里的 `#gift-config`。

1. 永久修改默认值：编辑 `js/main.js` 顶部的 `DEFAULT_CONFIG`，同步修改 `index.html` 的 `<title>`、`<h1>` 与 meta 文案，以及 `manifest.webmanifest` 的 `name`。
2. 临时覆盖单页：修改 `index.html` 中 `<script id="gift-config" type="application/json">...</script>` 的 JSON。
3. 改完后运行 `node scripts/build-single.mjs` 和 `node scripts/build-builder.mjs`，避免模板版本不一致。
4. 修改落地页：`landing/index.html` 是给你改的模板，把 `【你的品牌名】`、`【你的价格】`、`【你的联系方式】`、`【你的收款方式】` 等占位符替换成自己的信息即可。

字段含义、示例与主题说明见 `docs/自定义指南.md`。

## 如何用生成器

1. 打开 `/builder/`。
2. 填写称呼、主标题、副标题、拆礼物后的一句话、贺卡落款。
3. 选择暖金、冰蓝、莓果主题。
4. 上传 0–6 张照片并填写配文；照片会在浏览器本地压缩后写入成品。
5. 点“预览效果”确认；再点带价格的生成按钮并完成支付确认，即可下载单文件 HTML。

生成器读取 `builder/template.html`。修改运行代码后务必重新构建模板；不要手工编辑 `builder/template.html`。

## 如何配置收款

编辑 `builder/pay.config.json`：

```json
{
  "price": 5.2,
  "wechatQr": "./assets/pay-wechat.png",
  "alipayQr": "./assets/pay-alipay.png",
  "payee": "",
  "demo": true,
  "note": "虚拟内容，生成后不支持退款；支付遇到问题请联系店主"
}
```

- **演示模式（默认）**：`demo: true`。不要求支付成功即可生成，适合测试或免费发放。
- **个人收款码**：把图片命名为 `pay-wechat.png`、`pay-alipay.png` 放入 `builder/assets/`，并把 `demo` 改为 `false`。
- **关闭收款**：当前版本没有单独的开关；不收款时保持 `demo: true` 即可。若要彻底跳过支付弹层，需要按 `docs/自定义指南.md` 修改 `builder/builder.js`。

重要：这是静态页面的展示与人工确认流程，不会自动核验微信/支付宝到账；所有前端代码都可被查看，不能当作安全的自动收银系统。

## 授权与声明

- 商用版授权允许一个购买主体用于商业项目与客户交付，并要求一个主体/一个主要站点；不得转售、公开分享或再分发源包。完整边界见 `docs/授权说明.md`。
- 本项目是可读源码的前端项目模板，不含防破解、DRM 或代码保密机制。
- 不承诺任何收入、流量或成交结果；不包含一对一安装部署支持。
- 虚拟商品交付与退款边界、无收入保证等条款以 `docs/授权说明.md` 为准。
