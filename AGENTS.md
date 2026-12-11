# 圣诞树礼物项目 · Agent 协作约定

本文件作用于整个仓库。任何 agent 在改动前，先读 `docs/架构说明.md` 与
`docs/故障排查.md`；改动后必须更新 `docs/开发记录.md`。

本项目是用户明确指定的当前工作范围，与全局默认的 Novanova 维护任务无关。

## 1. 项目边界

- 两条产品线：个人礼物页（仓库根目录，默认收礼人“小邓姐姐”）与客户自助生成器（`/builder/`）。
- 不得修改默认收礼人“小邓姐姐”及其默认文案，除非任务明确要求。
- 客户照片只在浏览器本地压缩，以 data URL 写入成品；不得上传服务器，不得提交仓库。
- 不提交 `orders/`、`dist/`、`studio/`、`shots/`、`node_modules/`。`orders/.gitignore` 已做兜底。
- 不打印、不提交任何 API key、token、Cookie、`.env` 内容。
- 未经用户明确要求，不要 `git commit` 或 `git push`。

## 2. 关键不变量

### 配置入口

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
| `theme` | 0 \| 1 \| 2 | 初始主题：暖金 / 冰蓝 / 莓果 |
| `intro` | boolean | 是否启用首次拆礼物开场 |
| `photos` | array | 最多 6 项，`{ src: dataURL, caption: string }` |

- 个人版无配置时必须回退到 `js/main.js` 的 `DEFAULT_CONFIG`，视觉与文案保持不变。
- 生成器注入 JSON 时必须把 `<` 转义为 `\u003c`，避免 `</script>` 提前闭合。

### 模板一致性

- `dist/single.html` 与 `builder/template.html` 必须来自同一次构建，SHA256 完全一致。
- 改运行时后必须依次运行：

```powershell
node scripts/build-single.mjs
node scripts/build-builder.mjs
```

- 不要手工编辑 `builder/template.html`。

### Service Worker

- 根 `sw.js` 必须跳过 `/builder/` 与 `/g/`：

```js
if (path.includes('/g/') || path.includes('/builder/')) return;
```

- 个人版根路径保持 PWA 离线能力；改缓存内容时同步提升 `CACHE` 版本。

### 多租户隔离

- 客户页 localStorage 以 `recipient|title` 的哈希做命名空间；个人版不加后缀。
- 不要改成全局 key，否则不同客户的“首次开场/主题”会串。

### 成品必须自包含

- 成品不得含外部 `script` / `link` / module 脚本。
- `publish-order.mjs` 会校验；不要用 `index.html` 直接发布。

### 预览加载顺序

生成器预览必须遵循：

1. 先显示预览容器并锁定滚动；
2. 等两帧、确认 iframe 有实际尺寸；
3. 写入 `srcdoc`；
4. 检查 iframe 内 canvas 宽高；
5. 失败时降级 blob，再失败提供“新窗口打开”。

不要改回“先设 `src` 再取消 `hidden`”，这会让 WebGL 以 0×0 初始化并黑屏。

## 3. 工作流程

1. 读 `docs/架构说明.md` 的相关章节与 `docs/故障排查.md`。
2. 只改自己负责的文件；跨模块改动先说明影响面。
3. 修 bug 必须记录根因，不只记录现象。
4. 跑相关测试。
5. 在 `docs/开发记录.md` 追加一条：背景 / 改动 / 根因 / 文件 / 验证 / 部署 SHA / 遗留。
6. 新坑补进 `docs/故障排查.md`。
7. 发布后确认 GitHub Pages deployment 状态为 `success`。

## 4. 测试矩阵

| 命令 | 覆盖 |
| --- | --- |
| `node scripts/test-config.mjs` | 配置注入、照片墙、子路径、无回归 |
| `node scripts/test-builder.mjs` | 生成器 22 项端到端 |
| `node scripts/test-preview.mjs` | 预览 21 项（含 0×0、srcdoc、blob 兜底） |
| `node scripts/test-sw.mjs` | SW 隔离与离线 |
| `node scripts/e2e-acceptance.mjs` | 44 项黑盒验收 |
| `node scripts/build-single.mjs` | 运行时单文件 |
| `node scripts/build-builder.mjs` | 生成器模板 |
| `node scripts/build-studio.mjs` | 落地页 + 生成器站点包 |

- Node 优先使用 `D:\chatGPT\Github\.runtime\node-v22.21.0-win-x64\node.exe`。
- headless 测试可用 `?quality=low` 提速；真机仍需覆盖 iPhone Safari、微信内置浏览器、保存贺卡。

## 5. 文件所有权建议

| 区域 | 主要文件 |
| --- | --- |
| 运行时 | `js/main.js`、`index.html`、`css/style.css`、`scripts/build-single.mjs`、`sw.js` |
| 生成器 | `builder/**`、`scripts/build-builder.mjs`、`scripts/test-builder.mjs`、`scripts/test-preview.mjs` |
| 发布 | `scripts/publish-order.mjs`、`scripts/deploy-sites.ps1`、`sites.config.json` |
| 落地页/内容 | `landing/**`、`marketing/**` |
| 文档 | `AGENTS.md`、`docs/**`、`交付说明.md`、`README.md` |

一个 agent 只领一条线，避免同时改同一个文件。

## 6. 部署

- 个人页与生成器当前部署在 GitHub Pages（`main` 根目录自动部署）：
  `https://1sdwa.github.io/xd-christmas-tree/`
- 商单建议腾讯 EdgeOne Pages，上传 `dist/studio-site.zip`；
  部署后把域名回填 `sites.config.json` 的 `baseUrl`。
- 发布顺序：

```powershell
node scripts/build-single.mjs
node scripts/build-builder.mjs
node scripts/build-studio.mjs
node scripts/publish-order.mjs --input ".\圣诞树-XX.html" --slug xx
powershell -ExecutionPolicy Bypass -File scripts\deploy-sites.ps1 -Zip -Index
```

- 上线后核对：`/`、`/builder/`、`/g/<slug>/` 三个地址。
- 客户订单与 `baseUrl` 相关命令见 `交付说明.md`。

## 7. 当前基线（记录时）

- HEAD：`2b869d4`（2026-12-11）
- 模板 SHA256：`2D51E9688920A7EA5C2A5050895DE3A53CE8D620F66FF62346DF111B3D16D9D9`
- 单文件：约 852 KB
- 生成器预览专项：21/21；生成器回归：22/22；黑盒验收：44/44

