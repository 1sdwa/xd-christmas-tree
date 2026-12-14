# 圣诞树数字产品独立验收报告（最终复验版）

> 验收角色：独立验收负责人（Agent Q）  
> 复验时间：2026-12-14 23:08–23:12（Asia/Shanghai）  
> 验收对象：`dist/product/xd-tree-starter.zip`、`xd-tree-commercial.zip`、`xd-tree-pro.zip`  
> 验收方式：完整解压到全新临时目录，静态服务器子路径部署，Puppeteer + Chrome 真浏览器运行，390×844 / 1440×900 双视口，全文扫描与人工截图复核  
> 验收边界：只验收、不修改产品；未 commit、未 push

## 结论

**三档商品包已达到可上架标准。**

- 全量 **256 项检查：256 PASS / 0 FAIL**。
- **P0：0 项，P1：0 项**，上一轮 4 组 P1、落地页 CSS 解耦问题与相关 P2 均已清零。
- 三档 ZIP 与 `dist/product/build-manifest.json` 的 SHA256、大小、文件数一致。
- 无个人信息、凭据、真实收款码、禁用目录；无旧价格/旧联系方式/旧定制文案；无“自动出链接/自动托管/自动发布”等正向虚假承诺。
- Commercial / Pro 包内落地页已与模板 CSS 解耦，390/1440 下样式完整生效，无样式缺失、无横向溢出、无 404、无 console error/pageerror。
- Starter / Commercial 核心流程与 390/1440 响应式无回归；全部页面 0 console error / 0 pageerror / 0 404 / 0 外部请求 / 0 横向溢出。
- 测试临时目录已清理；仓库根目录未新增客户数据。

> **包外单独复核项**：根仓库 `builder/index.html` 不在三档产品 ZIP 内。本轮已再次检索，旧文案“把文件发回给店主，就能得到一个专属链接”和“把它发回给店主，就能生成链接”均为 **0 命中**；该文件当前为自助下载表述（详见文末单独章节），不影响三档产品包的 256/256 上架验收结论。

## 验收快照

| 项目 | 结果 |
| --- | --- |
| `build-manifest.json` 构建时间 | `2026-12-14T14:52:05.735Z` |
| Starter ZIP | 256,116 B，6 个文件，SHA256 `b56275acb301ad8d7a7d72becb384696f9cf81c4737573304c18f34f9c55fb29` |
| Commercial ZIP | 2,099,122 B，46 个文件，SHA256 `5e75ad0fcc1025c61483e4f1806d4d08454e1a3036264993078cd65bc553a3b3` |
| Pro ZIP | 2,127,363 B，55 个文件，SHA256 `7c1ed7ae51249f3ffbf7da713b29f4eb571811016fcfc9c1ecb9487dae540012` |
| 包内 `builder/template.html` | SHA256 `9a0d8206b898b875118a186c027c5f87df40a32ed152857701dce1bb77edd8f3` |
| 验收脚本 | `scripts/product-acceptance.mjs` |
| 复验命令 | `& 'D:\chatGPT\Github\.runtime\node-v22.21.0-win-x64\node.exe' scripts/product-acceptance.mjs` |
| 验收日志摘要 | `startedAt=2026-12-14T15:08:32.521Z`，`finishedAt=2026-12-14T15:11:59.472Z`，`total=256, passed=256, failed=0, runtimeErrors=[]` |

## 落地页 CSS / 模板解耦复验（本轮重点）

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| 模板源文件与 Commercial / Pro 包内文件一致 | PASS | `product/source/landing.css`、`product/staging/commercial/landing/landing.css`、`product/staging/pro/landing/landing.css` 三者 SHA256 均为 `2f85e49c284119d4a78622e92e9cedc153c10aadbd31e9dbb7afe550ce05161c`；`landing-template.html` 与两档包内 `landing/index.html` 均为 `99ab5f2ce2ae22e2af4c613914708f63d7233ef7aa185e3bfd6c621c17883151` |
| 独立 CSS 加载 | PASS | Commercial / Pro 在 390 与 1440 下均为 `sheets=1/1`、`links=./landing.css`，无 404、无失败资源、无外部请求 |
| 390×844 响应式样式生效 | PASS | `hero=grid/1列`、`price-grid=grid/1列`、`head=sticky`、`nav=none`、`price-card` 圆角 `20px`、body 渐变背景生效；无横向溢出，0 console error/pageerror |
| 1440×900 响应式样式生效 | PASS | `hero=grid/2列`、`price-grid=grid/3列`、`head=sticky`、`nav=flex`、`price-card` 圆角 `20px`、body 渐变背景生效；无横向溢出，0 console error/pageerror |
| 截图复核 | PASS | `shots/product-qa-commercial-landing-mobile.png`、`product-qa-commercial-landing-desktop.png`、`product-qa-pro-landing-mobile.png`、`product-qa-pro-landing-desktop.png`；落地页为中性模板，四个占位符齐全，旧价格/联系方式/服务承诺均为 0 |

## 上一轮 P1 / P2 修复复核

| 编号 | 原问题 | 复验结果 | 证据 |
| --- | --- | --- | --- |
| P1-1 | Commercial / Pro 包内落地页为旧定制服务页（5.20/69.9/99、加微信、24 小时/2 次修改/专属链接） | **PASS（已修复）** | 包内 `landing/index.html` 现为中性“礼物服务落地页模板”，带 `【你的品牌名】`、`【你的价格】`、`【你的联系方式】`、`【你的收款方式】` 四个占位符；独立 `landing.css` 在 390/1440 下正常生效；运行态旧价格/旧联系方式/旧服务承诺均为 0，模板声明与“不自动发布”说明存在。截图：`shots/product-qa-commercial-landing-mobile.png`、`product-qa-commercial-landing-desktop.png`、`product-qa-pro-landing-mobile.png` |
| P1-2 | Pro 授权“不允许”章节写“允许其他独立主体转售/再分发源包” | **PASS（已修复）** | `docs/授权说明.md` 现为“不允许其他独立主体以自己名义转售或再分发源包”；自动化检查矛盾条款 0 条，且保留多客户/多站点授权与禁止转售源包口径 |
| P1-3 | marketing/product 五个文件把 5.20 写成可购买单份 SKU，并打入 Pro 包 | **PASS（已修复）** | D5 已改为“价值对比”，营销六件套中 `5.20` 命中 0 处；Pro 包内 `marketing/product/` 同步为 0 命中 |
| P1-4 | Commercial / Pro 包内 builder 结果副文案为“发回给店主…生成链接” | **PASS（已修复）** | 包内 `builder/index.html` 生成结果副文案改为“文件已开始下载，可自行部署或发给对方。”；运行态页面无“发回店主/发给店主”残留，支付确认→生成链路无回归 |
| P2-1 | 短视频分镜称结果弹层显示 `.html` 文件名，与实际界面不符 | **PASS（已修复）** | `30秒演示视频脚本.md` 与 `7条短视频脚本.md` 均改为“结果弹层显示文件大小和「送给 收礼人」”；实际弹层显示 `857 KB · 送给 测试收礼人`，不再声称文件名。截图：`shots/product-qa-commercial-result.png` |
| P2-2 | 上架清单示例图路径写法可统一 | **非阻断建议** | 三张示例图均存在且在清单中被提及，脚本判定 PASS；不影响上架执行 |

## 逐项验收矩阵

### 1) 解压与结构 — PASS

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| 三档 ZIP 解压到全新临时目录 | PASS | `fs.mkdtemp` 新建目录，三档均成功解压 |
| ZIP 根目录直接是买家文件，无多余套层 | PASS | 三档根目录均直接存在 `index.html` |
| Manifest SHA256 / 大小 / 文件数一致 | PASS | Starter 6 文件 / Commercial 46 / Pro 55；SHA 全部一致 |
| Starter 不含生成器/落地页/完整工程 | PASS | 仅 6 个文件：`index.html`、`README-买家版.md`、`docs/{部署教程,常见问题,授权说明,自定义指南}.md` |
| Commercial 包含完整工程/生成器/落地页/脚本/文档 | PASS | 含 `builder/`、`landing/`、`scripts/`、`vendor/`、`package.json`、`sw.js` 等 |
| Commercial 不包含营销内容包 | PASS | 包内无 `marketing/` |
| Pro 包含 Commercial 全部文件 | PASS | Commercial 46 个文件在 Pro 中全部存在 |
| Pro 包含营销六件套、运营指南、一年更新说明 | PASS | `marketing/product/` 6 个文件 + `marketing/使用说明.md` + `docs/运营与上架指南.md` + `docs/一年更新说明.md` 齐全 |
| 无 `.git` / `node_modules` / `orders` / `shots` / `qa` / `dist` / `studio` | PASS | 三档均 0 命中 |
| 无真实/疑似收款码图片 | PASS | 三档均 0 命中；`pay.config.json` 默认 `demo=true` |

### 2) 中性化与隐私 — PASS

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| 全文扫描 `小邓\|小邓姐姐\|1sdwa\|1sdwa\.github\.io\|小青\|wxid_\|ghp_\|github_pat_\|sk-` | PASS | Starter 6 文件 / Commercial 46 文件 / Pro 55 文件均 **0 命中**；文件名称与文本引用同步扫描 |
| 导出 HTML 无个人/凭据字符串 | PASS | Commercial 生成的 HTML 0 命中 |
| 默认标题/署名/文件名中性 | PASS | `献给最特别的你` / `最特别的你` / `To 最特别的你` / 导出 PNG `给最特别的你.png` |
| `assets/og.png` 中性 | PASS | 人工复核 `shots/product-qa-og.png`：仅“献给最特别的你”等中性文案；三档 OG 图 SHA256 均为 `8B0A243FC7F9F6FC503D72E2195AD3B5CB5331BB5D176D5943E131D091D3E0AC` |
| 旧价格/旧联系方式/旧定制文案扫描 | PASS | 包内 landing 运行态：5.20×0、69.9×0、¥99×0、旧联系方式×0、旧服务承诺×0；Commercial/Pro 全文仅见否定语境的“不宣称防破解/不包含防破解”等边界说明 |
| 虚假承诺扫描 | PASS | sales 字面命中 19 处全部为否定/边界声明，正向承诺 0 处；marketing/product 禁用词 0 命中；包内无正向“自动出链接/自动托管/自动发布/月入过万/包赚/独家源码” |

### 3) 运行 — PASS

#### Starter（`file://`）

- 首次打开出现拆礼物开场，点击礼物后关闭并进入正片；`localStorage` 写入后再次打开不再显示开场。
- 三主题（暖金 / 冰蓝 / 莓果）循环切换正常。
- 照片墙参数最多挂载 6 张，点击照片可打开大图与配文。
- 贺卡导出生成中性 PNG `给最特别的你.png`（1,073,092 B）。
- 390×844 与 1440×900：无横向溢出、无 404、无 console error/pageerror、无外部请求。
- 截图：`shots/product-qa-starter-intro.png`、`product-qa-starter-mobile.png`、`product-qa-starter-theme-ice.png`、`product-qa-starter-theme-berry.png`、`product-qa-starter-desktop.png`。

#### Commercial（子路径 `/repo/`）

- `/repo/`、`/repo/builder/`、`/repo/landing/` 均 HTTP 200；390/1440 均无横向溢出、无 404、无 console error、无外部请求。
- 包内 `landing/index.html` 仅引用独立 `./landing.css`，390 下 hero/价格卡单列且导航收起，1440 下 hero 双列、价格卡三列且导航展开；`sticky` 头部、卡片圆角与背景渐变均生效。截图：`shots/product-qa-commercial-landing-mobile.png`、`product-qa-commercial-landing-desktop.png`。
- 生成器完整链路：填表 → 上传 1 张 canvas 照片 → 本机压缩（POST=0、外部请求=0）→ 预览画面正常（390×790）并注入称呼/标题/照片/主题 → 关闭预览 → 支付层双方式 → 微信演示占位 → 返回 → 支付宝确认 → 微信确认 → “我已完成支付” → 生成并下载 `给测试收礼人的圣诞树.html`（877,546 B）→ 离线打开正常（照片墙生效、无错误、无外部请求）。
- 支付层固定 `¥5.20`、无金额输入框、无横向溢出；`demo=true` 且缺收款码时显示“演示模式：收款码待配置”，不请求二维码图片、不报错。
- 结果弹层显示 `857 KB · 送给 测试收礼人`，副文案“文件已开始下载，可自行部署或发给对方。”；无“发回给店主/发回店主/发给店主”残留。
- 临时副本运行 `scripts/build-single.mjs` 与 `scripts/build-builder.mjs` 成功；`dist/single.html`、`builder/template.html` 与包内模板 SHA256 一致（`9a0d8206...`）。

#### Pro（子路径 `/repo/`）

- 包含 Commercial 全部文件，营销六件套、运营指南、一年更新说明齐全。
- 根页、落地页、生成器在 390/1440 下均无横向溢出、无 404、无 console error、无外部请求。
- 包内落地页独立 CSS 在 390/1440 下均正常加载并生效（`sheets=1/1`、`links=./landing.css`，hero 1→2 列、价格卡 1→3 列），无样式缺失或 404。截图：`shots/product-qa-pro-landing-mobile.png`、`product-qa-pro-landing-desktop.png`。
- 生成器预览正常并注入称呼；支付层显示 `¥5.20` 与双方式；`demo=true` 缺码时显示演示占位。
- Pro 包内落地页模板、授权说明、营销六件套、builder 结果副文案均与 Commercial 同步修正。

#### 全局运行指标

- 全部页面 390×844 / 1440×900：无横向溢出、无 404、无失败资源、无外部资源请求、无 console error / pageerror；Commercial / Pro 落地页独立 CSS 计算样式均验证生效。
- 自动化汇总：`runtimeErrors=[]`。

### 4) 文案一致性 — PASS

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| 面包多 / Gumroad / 自动回复三档价格一致 | PASS | 均为 `39.9 / 129 / 299` |
| 三档包含物与真实包内容一致 | PASS | 模板包明确不含可视化生成器/源码/落地页/商用授权；商用版含源码+生成器+落地页；创业版含商用全部+内容包+运营指南+一年更新 |
| 不自动出链接 / 不自动托管 / 不承诺收益 | PASS | 销售文案明确“不自动出链接/不自动托管/不承诺收益”；生成器支付层说明不核验到账、不是自动收银 |
| 营销文案不把 5.20 写成可购买 SKU | PASS | 根 `marketing/product` 与 Pro 包内营销六件套均 0 命中 |
| 短视频分镜与实际界面一致 | PASS | 分镜描述的支付层、预览、生成/下载、结果弹层（文件大小 + 送给称呼）均与真实界面一致，无不存在按钮/文件名展示 |
| 短视频核心界面元素存在 | PASS | “添加照片/预览效果/暖金/冰蓝/莓果/单个 HTML”等均在真实界面中存在 |
| 无未实现的自动发布/部署承诺 | PASS | 排除否定语境后，“一键发布/立即上线/自动部署上线/自动生成分享链接/已生成链接”正向命中 0 |

### 5) 上架可用性 — PASS

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| 上架清单列出三个真实 ZIP 文件名 | PASS | `xd-tree-starter.zip`、`xd-tree-commercial.zip`、`xd-tree-pro.zip` |
| 上架清单价格与包一致 | PASS | `39.9 / 129 / 299` |
| 上架清单引用文件全部存在且被提及 | PASS | 面包多文案、Gumroad 文案、FAQ、产品页、三张中性示例图均存在且被清单引用 |
| 上架清单覆盖平台动作 | PASS | 面包多 / Gumroad 均包含创建数字商品、上传 ZIP、开启自动发货/自动交付、替换 CTA 等步骤 |
| 上架清单声明 6 处 CTA 占位 | PASS | `/共\s*6\s*处/` 命中 |
| `sales/产品页.html` CTA 占位符 | PASS | 390/1440 均为 6 处（立即购买、立即获取、购买模板包、购买商用版、购买创业版、前往面包多购买） |
| `sales/产品页.html` 图片/锚点/响应式 | PASS | 4 张图片全部加载；内部锚点有效；390/1440 无横向溢出、无 404、无 console error |
| 截图证据 | PASS | `shots/product-qa-sales-mobile.png`、`shots/product-qa-sales-desktop.png` |

## 包外单独复核：根仓库 `builder/index.html` 文案

> 该文件位于仓库根目录，**未打入** `xd-tree-starter.zip`、`xd-tree-commercial.zip`、`xd-tree-pro.zip`，不参与三档商品包 256/256 验收计数；按要求单独列出确认结果，便于后续派 builder agent 处理。

本轮对当前工作区核查结果：**旧文案已为 0 命中**，无需再派 builder agent 修复。

| 位置 | 当前文案 |
| --- | --- |
| `builder/index.html:155` | `所有内容只在这台设备上生成。生成后可直接下载单文件 HTML，可自行部署或发给对方。` |
| `builder/index.html:246` | `<p class="result-sub">文件已开始下载，可自行部署或发给对方。</p>` |

复核命令：

```powershell
rg -n --encoding utf-8 "发回给店主|发回店主|发给店主|就能生成链接|就能得到一个专属链接" builder/index.html
```

本轮执行结果：**0 命中**。Commercial / Pro 包内 `builder/index.html` 对应位置同样为修正后的中性文案。

## 上架前仍需执行的配置（非产品缺陷）

1. `sales/产品页.html` 内 6 处 `【替换为面包多商品链接】` 需替换为真实商品或店铺链接。
2. Commercial / Pro 落地页模板需替换 `【你的品牌名】`、`【你的价格】`、`【你的联系方式】`、`【你的收款方式】` 四个占位符及三张样例图；这是模板设计，文档已说明。
3. 生成器默认 `builder/pay.config.json` 为 `demo: true`、`price: 5.2`，实际商用前需按包内文档关闭演示并配置真实收款信息与真实收款码图片。
4. 支付层仅展示并让客户手动确认，不核验到账、不是自动收银；静态托管与域名由买家自行部署。

## 清理与边界确认

- 测试临时目录：`C:\Users\78359\AppData\Local\Temp\xd-product-independent-qa-YFQVa3` 已删除（`removed=true`）。
- 仓库根目录未新增客户数据；`orders/` 仅保留原有 `.gitignore`。
- 本验收 Agent 仅创建/修改：`scripts/product-acceptance.mjs`、`qa/product-report.md`、`shots/product-qa-*.png`。
- 未修改 `product/**`、`sales/**`、`marketing/**`、`js/**`、`builder/**`、`landing/**`、`index.html`、`docs/**`；未 commit、未 push。

## 最终判定

**三档产品包可通过上架验收（256/256 PASS，P0/P1 清零）。** 包内落地页 CSS/模板解耦后，390/1440 样式完整生效，无横向溢出、404 或 console/pageerror；上架前按清单替换销售页 6 处 CTA 链接即可。根仓库 `builder/index.html` 单独复核旧文案为 0 命中，无需额外修复；当前工作区尚未 commit/push。
