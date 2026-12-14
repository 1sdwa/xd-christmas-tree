# 交互式 3D 圣诞树 · 创业版使用说明

创业版包含商用版的全部源码、生成器、落地页模板、脚本与文档，并额外提供 7 天内容包、运营上架指南、一年更新说明和更宽的使用授权。适合准备把“定制互动圣诞树礼物”作为小项目持续运营的个人或小团队。

## 包里有什么

创业版 = 商用版全部内容，再加：

| 路径 | 用途 |
| --- | --- |
| `marketing/product/` | 六件套内容包：7 天发布计划、7 条短视频脚本、30 秒演示脚本、文案与标签、封面文案、评论区置顶与自动回复 |
| `marketing/使用说明.md` | 内容包使用方式、价格与承诺的修改提醒 |
| `docs/运营与上架指南.md` | 面包多/Gumroad 上架、交付流程、定价思路、售后边界与 7 天验证方法 |
| `docs/一年更新说明.md` | 自购买日起一年内的更新范围与不包含事项 |
| `docs/授权说明.md` | 创业版使用授权：可为多个客户交付与部署，但仍不得转售源包 |

商用版包含的完整工程文件：

- 礼物页源码：`index.html`、`js/`、`css/`、`vendor/`、`icons/`、`assets/`、`sw.js`、`manifest.webmanifest`
- 客户生成器：`builder/`（默认 `pay.config.json` 为 `demo: true`）
- 礼物服务落地页模板：`landing/`（替换其中的占位符即可使用）
- 构建与预览脚本：`scripts/`
- 买家文档：`README-买家版.md`、`docs/部署教程.md`、`docs/自定义指南.md`、`docs/常见问题.md`、`docs/授权说明.md`

压缩包不包含 `node_modules`、真实收款码、个人账号、真实域名或客户数据。

## 30 秒上手

1. 安装 Node.js 18 或更高版本。
2. 在本文件夹打开终端：

   ```powershell
   node scripts/serve.mjs
   ```

3. 浏览器打开：
   - `http://localhost:5173/`：礼物页
   - `http://localhost:5173/builder/`：生成器
   - `http://localhost:5173/landing/`：礼物服务落地页模板（替换占位符即可使用）
4. 到 `builder/` 填一个测试称呼、上传 1 张照片，点“预览效果”检查；再点生成按钮，默认 `demo: true`，可直接下载成品 HTML。

## 本地预览与构建

只预览不需要安装依赖。修改运行代码后重新构建：

```powershell
npm install
node scripts/build-single.mjs
node scripts/build-builder.mjs
node scripts/build-studio.mjs
```

- `dist/single.html`：完整离线单文件
- `builder/template.html`：生成器模板，必须与 `dist/single.html` 同源
- `dist/studio-site.zip`：落地页 + 生成器站点包

## 三种部署方式

| 平台 | 适用场景 |
| --- | --- |
| GitHub Pages | 演示页、个人展示、低流量临时验证 |
| 腾讯 EdgeOne Pages | 国内访问更稳的客户站点（上传 `dist/studio-site.zip`） |
| Cloudflare Pages | 海外访问与备用线路（上传 `studio/`） |

完整步骤、绑定域名与部署后检查见 `docs/部署教程.md`。

## 如何改默认文案

- 永久默认值：修改 `js/main.js` 的 `DEFAULT_CONFIG`、`index.html` 的 `<title>`/`<h1>`/`#gift-config` 与 `manifest.webmanifest`。
- 单页覆盖：修改 `index.html` 里的 `#gift-config` JSON。
- 客户自助填写：直接使用 `builder/` 生成器。
- 落地页模板：打开 `landing/index.html`，替换 `【你的品牌名】`、`【你的价格】`、`【你的联系方式】`、`【你的收款方式】` 等占位符即可。
- 改完后执行 `node scripts/build-single.mjs` 与 `node scripts/build-builder.mjs`。

字段表与示例见 `docs/自定义指南.md`。

## 如何配置收款

编辑 `builder/pay.config.json`：

- **演示模式**：保持 `"demo": true`，不要求真实收款码，适合测试或免费活动。
- **个人收款码**：将 `pay-wechat.png`、`pay-alipay.png` 放入 `builder/assets/`，把 `demo` 改为 `false`。
- **关闭支付**：不想展示真实码时保持 `demo: true`；若要完全跳过支付弹层，请按 `docs/自定义指南.md` 修改 `builder/builder.js`。

注意：生成器为纯前端项目，支付层只作展示与人工确认，不会自动核验到账，也不能阻止用户查看或绕过前端代码。不要把它描述为“自动收款系统”或“防破解收银台”。

## 上架与运营

1. 阅读 `docs/运营与上架指南.md`，按清单准备商品标题、封面、交付文件与退款说明。
2. 使用 `marketing/product/` 里的六件套内容包开始低成本验证；先改掉不适用的示例价格和账号信息。
3. 先用 7 天观察播放、有效咨询与成交，再决定是否增加模板或调整价格。
4. 购买者需自行处理平台账号、实名、收款合规、税务与客户沟通。

完整边界见 `docs/授权说明.md`；更新范围见 `docs/一年更新说明.md`。

## 关键声明

- 本项目是可读源码的前端项目模板，不提供防破解、加密或代码保密承诺。
- 创业版允许为多个客户交付成品或部署实例，但仍不得转售、公开分享或再分发源包。
- 不承诺任何收入、流量、成交或排名结果；不提供一对一安装部署或代运营服务。
- 虚拟商品下载/解压后的退款边界、售后范围与免责条款以 `docs/授权说明.md` 为准。
