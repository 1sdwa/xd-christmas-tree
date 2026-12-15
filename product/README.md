# 产品打包工作区

本目录保存三档数字产品的买家文档、授权模板和中性化素材，不参与个人版运行。

## 构建命令

```powershell
node scripts/build-product.mjs
node scripts/test-product.mjs
node scripts/product-acceptance.mjs
```

构建产物位于 `dist/product/`：

- `xd-tree-starter.zip`（¥39.9 模板包）
- `xd-tree-commercial.zip`（¥129 商用版）
- `xd-tree-pro.zip`（¥299 创业版）

`product/staging/` 为临时组装目录，已由本目录的 `.gitignore` 忽略。

## 验收脚本

`node scripts/test-product.mjs` 会解压三档 ZIP 到临时目录，并完成：

- 全文扫描个人字符串、内部路径、禁用目录和真实收款码文件名；
- 检查三档结构差异（模板包不含生成器/落地页，商用版不含营销包，创业版含六件套）、授权边界与营销口径；
- 启动静态服务，打开根页、生成器与落地页，用 1 张 canvas 照片走预览、开场、支付确认与导出；
- 核对包内 `landing/index.html`、`landing/landing.css` 与 `product/source/` 完全一致，避免与根展示页样式耦合；
- 在 390×844 与 1440×900 检查落地页模板占位符、三张主题图、四步流程、FAQ、联系区、首屏 reveal 可见性、关键计算样式与横向溢出；
- 以 `file://` 打开模板包单文件，检查离线运行；
- 在商用版临时目录执行 `build-single` 与 `build-builder`，核对模板一致性。

测试报告写入 `dist/product/test-report.json`，截图写入 `shots/product-*.png`。

### 当前基线（2026-12-15）

| 档位 | ZIP | 体积 | 文件数 | 价格 |
| --- | --- | --- | --- | --- |
| 模板包 | `xd-tree-starter.zip` | 250.1 KB（256,116 B） | 6 | ¥39.9 |
| 商用版 | `xd-tree-commercial.zip` | 2049.9 KB（2,099,122 B） | 46 | ¥129 |
| 创业版 | `xd-tree-pro.zip` | 2077.5 KB（2,127,363 B） | 55 | ¥299 |

- 端到端断言：398/398 通过；三档扫描均 `pass`。
- 上架后最终独立验收：297/297 PASS，0 FAIL，P0=0，P1=0；三档商品已在线销售，详见 `qa/product-report.md`。
- 上架状态：三档商品均已在砖块儿（面包多 2.0）**在线 / 审核通过**，公开店铺主页已上线，
  支付宝收款绑定完成；不记录任何真实姓名、收款账号或凭据。
- SHA256：starter `b56275acb301ad8d7a7d72becb384696f9cf81c4737573304c18f34f9c55fb29`，commercial `5e75ad0fcc1025c61483e4f1806d4d08454e1a3036264993078cd65bc553a3b3`，pro `7c1ed7ae51249f3ffbf7da713b29f4eb571811016fcfc9c1ecb9487dae540012`。
- 商用版 `package.json` 已声明 `esbuild` 与 `three`，买家执行 `npm install` 后可重新运行 `build-single`。

## 中性化规则

构建时只修改打包副本，不改仓库根目录的个人礼物页：

- 默认称呼：`最特别的你`
- 默认标题：`献给最特别的你`
- 默认祝福语：`圣诞快乐。`
- 默认署名：`To 最特别的你`
- 默认导出文件名：`给最特别的你`
- 移除个人域名、旧分享图、个人账号与旧项目路径
- `index.html` 中旧的 `og:url`/`og:image` 标签已移除；包内提供中性 `assets/og.png`（1200×630），买家部署后自行填写绝对地址
- 生成器中的旧商家代发流程提示替换为自助下载并部署说明
- 收款配置保持 `demo: true`，附占位说明，不包含任何真实收款码
- 商用版/创业版的中性落地页只使用 `product/source/landing-template.html` 与 `product/source/landing.css`，不复制根 `landing/index.html` 或根 `landing/landing.css`；根展示页改版不会影响产品包模板（已由 `test-product` / `product-acceptance` 验证）

构建完成后会扫描全部产品副本，发现个人姓名、旧账号、旧订单/截图路径或真实收款码图片即失败。

## 仍需买家自行替换

1. 买家自己的站点域名与分享图绝对地址（`og:image`）。
2. 微信/支付宝个人收款码图片，以及 `builder/pay.config.json` 中的 `demo: false`。
3. 落地页模板 `landing/index.html` 中的 `【你的品牌名】`、`【你的价格】`、`【你的联系方式】`、`【你的收款方式】` 等占位符。
4. 托管平台账号、仓库/项目名、自定义域名。

## 原则

- 产品定位为可读源码的前端项目模板，不承诺防破解或代码保密。
- 生成器的支付弹层仅作展示与人工确认，不提供自动到账验证。
- 商用/创业版不允许转售源包；创业版允许为多个客户交付成品或部署实例。
