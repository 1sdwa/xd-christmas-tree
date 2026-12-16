# 两档推广视频 QA 基线（当前口径）

> 文档状态：当前有效（2026-12-16，Asia/Shanghai）
> 适用范围：抖音、快手、小红书三平台推广视频与配套素材的当前基线汇总
> 媒体产物位置：`dist/promo-v2/`（`dist/` 已被 git 忽略，不入库）
> 历史版本：`qa/archive/promo-report-legacy-3tier.md`（历史归档，不代表当前商品与投放口径）

## 1. 当前商品口径（内部说明）

- 经典版：¥5.2，最多 6 张照片，自动排布，无树形位置编辑器。
- 升级版：¥13.14，最多 24 张照片，支持树形位置编辑器（拖拽、左右/高低滑杆、自动排布）。
- 两档均含本地离线生成器、3 套主题、单个 HTML 成品、说明与 FAQ；均为个人使用授权，不含商用或转售授权。
- 以上价格与档位仅作为内部说明及抖音/快手投放口径；小红书合规专版的画面、封面、配音、字幕、标题、正文、话题与置顶评论均不得出现价格、档位、交易或站外导流信息。

## 2. 抖音 / 快手推广视频基线（`dist/promo-v2/`）

### 2.1 成片与规格

| 成片 | 时长 | 大小 | 规格 | SHA256 |
| --- | ---: | ---: | --- | --- |
| `dist/promo-v2/a_classic.mp4` | 28.19s | 16.95 MB（17,774,916 B） | 1080×1920 / 30fps / H.264 High / yuv420p / AAC LC 44.1kHz stereo / faststart | `6c0a2c14662807a094a658c110c0512df8dcee03f55b0442885814b36db48dcd` |
| `dist/promo-v2/b_upgrade.mp4` | 27.66s | 16.40 MB（17,201,556 B） | 1080×1920 / 30fps / H.264 High / yuv420p / AAC LC 44.1kHz stereo / faststart | `c6d1cee4d75050b479b230f2cf0d7798c1a6a09bc771747c0c247489b11e24dc` |
| `dist/promo-v2/c_compare.mp4` | 28.96s | 14.28 MB（14,969,659 B） | 1080×1920 / 30fps / H.264 High / yuv420p / AAC LC 44.1kHz stereo / faststart | `6f9bd2c6876cfe4f51fa631bff7a8b4e3bbaa3c564ab2e58f80798264e0c3a2b` |

### 2.2 配音、字幕与配套素材

- 三条均含中文配音、原创合成 BGM 与同步烧录中文字幕，配套 SRT 每条 6 个 cue。
- 配套 `9:16`（1080×1920）与 `3:4`（1080×1440）封面位于 `dist/promo-v2/covers/`；contact sheet 位于 `dist/promo-v2/contact/`。
- 原始自检报告见 `dist/promo-v2/qa/qa-report.md`：**41/41 PASS、0 FAIL**，黑帧 **0 段**，音频无静音、无削波，字幕与配音同步，禁用词扫描 **0 命中**，可见价格仅 ¥5.2 与 ¥13.14，无外部链接。
- 上述视频、封面、SRT 与 QA 产物均位于 `dist/`，不入库。

## 3. 小红书合规专版基线（`dist/promo-v2/xhs-review/`）

### 3.1 成片、规格与封面

| 成片 | 时长 | 大小 | 规格 | 3:4 封面 |
| --- | ---: | ---: | --- | --- |
| `videos/xhs_a_six_photos.mp4` | 24.99s | 20.34 MB（21,327,490 B） | 1080×1920 / 30fps / H.264 High / level 4.2 / yuv420p / AAC LC 44.1kHz stereo / faststart | `covers/cover_a_six_photos_3x4.jpg`（1080×1440，底部安全区 240px） |
| `videos/xhs_b_twentyfour_photos.mp4` | 23.77s | 17.59 MB（18,442,469 B） | 1080×1920 / 30fps / H.264 High / level 4.2 / yuv420p / AAC LC 44.1kHz stereo / faststart | `covers/cover_b_twentyfour_photos_3x4.jpg`（1080×1440，底部安全区 240px） |
| `videos/xhs_c_density_compare.mp4` | 26.26s | 12.05 MB（12,636,598 B） | 1080×1920 / 30fps / H.264 High / level 4.2 / yuv420p / AAC LC 44.1kHz stereo / faststart | `covers/cover_c_density_compare_3x4.jpg`（1080×1440，底部安全区 256px） |

成片 SHA256：

- `xhs_a_six_photos.mp4`：`dc634f358b4847646b23e36352e9fd7c11702ed50856a69fee72b98a630d3963`
- `xhs_b_twentyfour_photos.mp4`：`1f72ecd0af952b5710f4f2e901a9a38ead73af70d76e5ae7227bdff91281d324`
- `xhs_c_density_compare.mp4`：`878e88e19bde40a088d96e2c8eed26f64925d1fa5e91dcbe0df97107f4265c94`

### 3.2 配音、字幕、合规与质检

- 三条均含中文配音（`zh-CN-XiaoxiaoNeural`）、原创合成轻音乐与提示音、同步烧录中文字幕（每条 5 个 cue）及配套 SRT。
- 封面均为 3:4（1080×1440），底部安全区分别为 240px / 240px / 256px。
- 旧品牌/店名、价格/金额、付款/下单、ZIP/HTML 文件交付、部署/托管、两档/档位等画面文字已清除；使用干净裁切素材与重制片段处理，未采用仅叠加遮挡的方式。
- 小红书 QA 报告见 `dist/promo-v2/xhs-review/qa/qa-report.md`：**PASS**，黑帧 **0 段**，音频响度约 -12.7 / -12.8 / -12.7 LUFS、真峰值约 -1.1 / -1.1 / -1.0 dBFS，字幕安全区最小 304px，禁用词扫描 **0 命中**（50 条词/规则，覆盖文案、SRT、预览页、封面文案、时间线与 manifest 文案字段）。
- 画面已通过关键帧与三张 contact sheet 人工目视复核，无旧品牌、价格、付款、交付或站外导流残留。
- 配套审阅页 `preview.html`、文案 `xhs-copy.md`（含纯内容互动置顶评论）、`manifest.json` 与 QA 报告均在 `dist/promo-v2/xhs-review/`。制作阶段 manifest 标记为仅供复审；后续已按合规专版提交平台并审核通过，当前实际状态以发布记录与平台复核快照为准。

## 4. 平台投放与排期状态（2026-12-16 复核）

| 日期 | 抖音 | 快手 | 小红书（合规专版） |
| --- | --- | --- | --- |
| 2026-12-16 | `a_classic` 20:00 | `a_classic` 20:30 | `xhs_a_six_photos` 21:00 |
| 2026-12-17 | `b_upgrade` 19:30 | `b_upgrade` 20:00 | `xhs_b_twentyfour_photos` 20:30 |
| 2026-12-18 | `c_compare` 12:30 | `c_compare` 13:00 | `xhs_c_density_compare` 13:30 |

- 抖音 3 条、快手 3 条、小红书 3 条均已审核通过并定时，全平台共 9 条。
- 抖音/快手复核：`verify-dy-ks.json` 显示 6 条各自仅出现 1 次，标题与定时时间匹配，无重复。
- 小红书复核：`final-xhs-check.json` 显示合规专版 3 条各自仅出现 1 次，标题与定时时间匹配，无重复。
- 小红书旧不合规定时笔记已撤回删除，旧驳回笔记已删除；当前仅保留合规专版 3 条。
- 置顶评论待作品正式发布后补发；小红书置顶评论仅使用纯内容互动提问，不含价格、商品、交易、主页或站外引导。
- 复核依据（均位于 `dist/`，不入库）：`dist/promo-v2/publish/publish-record.json`、`dist/promo-v2/xhs-review/verify-dy-ks.json`、`dist/promo-v2/xhs-review/final-xhs-check.json`。

## 5. 合规与投放门禁

- 抖音/快手：按当前两档口径投放，可使用 `dist/promo-v2/` 的 3 条成片及配套 9:16 / 3:4 封面；不放置外部链接或收款码。
- 小红书：只使用 `dist/promo-v2/xhs-review/` 合规专版；仅做创意、制作过程、交互效果与情绪价值分享，不出现品牌、价格/金额、购买/下单/付款、商品/店铺、同款、私信/联系、链接/二维码/微信、ZIP/HTML、免费部署/托管、两档/档位、交付/授权等交易或站外导流表达。
- 小红书不得引导去主页或评论区完成交易，不得使用谐音、拆字、遮挡等方式规避审核。
- 本基线不记录任何账号、手机号、Cookie、Token、收款信息或其他真实敏感值。

## 6. 归档与维护说明

- 旧版 QA 报告已原样归档至 `qa/archive/promo-report-legacy-3tier.md`，文件顶部已明确标注“历史归档，不代表当前商品与投放口径”；归档内容不得作为当前商品与投放依据。
- 后续若视频、封面、字幕、平台排期或商品口径发生变化，应同步更新本文件并重新执行媒体、字幕、安全区与禁用词检查。
- 媒体产物均位于 `dist/`，不入库；本文件汇总的是本地 QA 与平台复核结果，不替代平台后台的实际状态。

## 7. 本次审计改动与验证

- 本次只重写 `qa/promo-report.md`，并新增归档 `qa/archive/promo-report-legacy-3tier.md`；未修改视频、`dist/` 产物或业务源码，未 commit/push。
- 旧版价格检索（排除 `qa/archive/`）：**0 命中**。
- `git diff --check`：**通过**。
