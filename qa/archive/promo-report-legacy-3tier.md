> **历史归档，不代表当前商品与投放口径。**
>
> 本文件原样保留旧版推广视频 QA 报告，仅用于审计追溯；当前有效基线请见 `qa/promo-report.md`。
> 归档日期：2026-12-16（Asia/Shanghai）

---

# 首批推广视频独立 QA 报告（最终复验版）

> 验收角色：独立验收负责人（Agent Q）
> 验收日期：2026-12-15（Asia/Shanghai）
> 验收对象：`dist/promo/` 三条 MP4、三张封面、三份 SRT、20 张正式抽帧，以及 `dist/promo/publish/` 平台 staging
> 验收方式：`ffprobe` / `ffmpeg` 独立抽帧与检测、SHA256 与 manifest 核对、staging 逐字节比对、封面/字幕像素级测量、关键帧与封面人工复核、发布文案与违规词全文扫描
> 验收边界：只验收，不修改视频、字幕、封面、staging 或业务代码；未 commit、未 push

## 结论

**整批通过，三条视频（V1 / V2 / V3）达到抖音、快手直接上传标准。**

- **P0：0 项；P1：0 项；P2：2 项（均不阻断上传）。**
- 上轮 V1 的 1 项 P1 已修复：19.0–21.55s“保存贺卡”段字幕不再被卡片遮罩压暗，独立抽帧实测标题/副文案最低对比度均高于 WCAG 4.5:1，贺卡画面正常。
- 上轮 4 项 P2 已修复：V2 夸大文案已移除、三张封面底部安全区均达到 ≥240px、三条 MP4 元数据标题与 manifest 一致、三份 SRT 已补全且与画面字幕同步。
- 三条 MP4 均为 `1080×1920 / 30fps / H.264 High / yuv420p / AAC 44.1kHz stereo`，无黑帧、无削波、非静音，均已启用 faststart。
- 三条新 MP4、三张封面、三份 SRT 的 SHA256 与 `manifest.json` 完全一致；`dist/promo/publish/` 的 18 个平台 staging 文件（抖音 9 + 快手 9）与源文件逐字节一致。
- 内容口径通过：三档价格为 `¥39.9 / ¥129 / ¥299`，档位边界与能力边界一致；无 `5.20` 单份 SKU、旧价格、自动出链接、自动托管、收益保证、独家源码、防破解、加微信或私信承诺；无个人姓名、真实客户照片、账号、收款码或个人域名。

> 残留 P2 仅涉及发布运营与节奏：V1 画面呼吁“评论区置顶「圣诞树」”，但 `publish-plan.json` 中 D1 两条置顶评论尚未字面包含“圣诞树”；V1/V2 仍存在有意静止停留段。详见第六节。

## 一、上轮问题修复复验

### 1.1 V1 保存贺卡段字幕遮挡（原 P1，已修复）

- 复核证据：
  - `shots/promo-qa-01-transition.jpg`：18.8s–22.2s 连续帧对照，19.4s–21.4s 字幕稳定显示在卡片下方，不再被 `#v1-card-backdrop` 压暗。
  - `shots/promo-qa-01-caption-20s-crop.jpg`：20.2s 字幕区域全分辨率裁切，标题“把这一刻装进一张贺卡”和副文案“一键保存，发给对方或留作纪念”清晰可读。
  - `dist/promo/qa/frames/01_glow_tree-20.2s.jpg`：贺卡主体、圣诞树缩略图、祝福语与落款“小满”均正常渲染，无黑块、无错位。
- 独立从 MP4 重新抽帧（19.2s / 19.5s / 20.2s / 21.0s / 21.4s），在 1080×1920 画面上按 WCAG 相对亮度计算标题区与副文案区对比度（p99.5 文字亮度 / p10 背景亮度）：

| 抽帧时间 | 标题对比度 | 副文案对比度 | 阈值 4.5:1 |
| --- | ---: | ---: | --- |
| 19.2s | 18.11:1 | 12.77:1 | PASS |
| 19.5s | 19.44:1 | 13.16:1 | PASS |
| 20.2s | 19.45:1 | 13.15:1 | PASS |
| 21.0s | 19.55:1 | 13.22:1 | PASS |
| 21.4s（淡出过渡） | 7.76:1 | 5.51:1 | PASS |

结论：原 P1 已清零；正常展示段标题对比度约 18–20:1、副文案约 13:1，淡出末帧仍高于 5.5:1。

### 1.2 V2 夸大文案（原 P2，已修复）

- `02_builder_flow.srt` 与正式抽帧已无“没跳过关键步骤”等表述。
- 新文案为“真实生成器 · 全程自助”“只要几分钟，做一棵只属于 TA 的圣诞树”，结尾为“填文案 · 选主题 · 传照片 · 一键导出 / 导出单个 HTML 文件，可自行部署或发给对方”。
- `publish-plan.json` 的 D2 平台正文明确写明“实际录了一遍生成器操作流程，画面演示到实时预览”，未把“只演示到预览”写成“已实际点击生成并上线”。
- V2 仍只展示预览，不点击生成、不出现支付层或 `¥5.20`，不会形成单份 SKU 印象。

### 1.3 三张封面底部安全区（原 P2，已修复）

- 独立像素扫描：三张封面底部 240px（y ≥ 1680）最大相对亮度分别仅 `0.005 / 0.032 / 0.038`，该区域无文字、按钮或关键图形。
- 最后一行可见内容距底（像素扫描）：`295px / 316px / 279px`；`dist/promo/qa/covers-layout.json` 的 DOM 布局量测为 `278px / 315px / 276px`。两种口径均 ≥240px。
- `shots/promo-qa-covers-safearea.jpg` 与 `shots/promo-qa-covers.jpg` 已人工复核，三张封面品牌、标题、价格与视觉正常。

### 1.4 MP4 title（原 P2，已修复）

三条新 MP4 的 `format.tags.title` 均与 `manifest.json` 的 `publishTitle` 逐字一致：

- V1：`把想说的话，藏进一棵会发光的圣诞树`
- V2：`几分钟做一棵只属于TA的圣诞树`
- V3：`三档怎么选？39.9/129/299一次讲清`

### 1.5 SRT 完整性（原 P2，已修复）

- 三份 SRT 均为 UTF-8 无 BOM，时间轴无重叠、无倒序，完整覆盖至片尾。
- V1/V2/V3 分别拆为 9 / 8 / 10 个 cue，已补入拍立得、贺卡、导出说明、三档边界与结尾 CTA；与对应关键帧的烧录字幕和页脚一致。
- 三份 SRT 的 SHA256 均与 manifest 一致。

## 二、媒体技术规格与哈希

### 2.1 三条 MP4

| 视频 | 时长 / 帧数 | 视频规格 | 音频规格 | 大小 | SHA256 与 manifest |
| --- | --- | --- | --- | ---: | --- |
| `01_glow_tree.mp4` | 24.000s / 720 帧 | 1080×1920 / 30fps / H.264 High / yuv420p / 18.56 Mbps | AAC LC 44.1kHz stereo / 192 kbps | 56,299,140 B | PASS |
| `02_builder_flow.mp4` | 28.000s / 840 帧 | 1080×1920 / 30fps / H.264 High / yuv420p / 5.33 Mbps | AAC LC 44.1kHz stereo / 194 kbps | 19,367,646 B | PASS |
| `03_three_tiers.mp4` | 24.000s / 720 帧 | 1080×1920 / 30fps / H.264 High / yuv420p / 4.03 Mbps | AAC LC 44.1kHz stereo / 196 kbps | 12,718,997 B | PASS |

核验哈希：

- V1 MP4：`a5fea16da632eac436ad2f134cd162c02e3dea3d65884268d1bef1d673681b92`
- V2 MP4：`b1c0fdb3ae41cc255606361e26a909c301edfcc9b711dedac52e0871d216b389`
- V3 MP4：`9a249d8d22ccb2d624d4c1dca293030cdd94ae313a7b75cb68e3ab3654665287`

### 2.2 黑帧、音频、封装与元数据

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| 黑帧检测 | PASS | `blackdetect=d=0.1:pix_th=0.10` 三条均无 `black_start` 输出 |
| 静音 / 削波检测 | PASS | `volumedetect`：V1 mean -15.6 dB / max -1.8 dB；V2 mean -17.9 dB / max -2.0 dB；V3 mean -16.4 dB / max -1.9 dB |
| 封装 faststart | PASS | 三条顶层 atom 均为 `ftyp → moov → free → mdat`，`moov` 位于 `mdat` 之前 |
| 流数量 | PASS | 三条均为 1 条视频流 + 1 条音频流，无字幕流与多余轨道 |
| 元数据隐私 | PASS | format tags 仅含 `major_brand / minor_version / compatible_brands / encoder / title`，无本地路径、账号、个人域名或凭据 |

### 2.3 封面、抽帧与 staging

| 封面 | 尺寸 / 格式 | 大小 | SHA256 与 manifest | EXIF | 底部安全区 |
| --- | --- | ---: | --- | --- | --- |
| `cover_01.jpg` | 1080×1920 JPEG RGB | 363,683 B | PASS | 无 | ≥278px |
| `cover_02.jpg` | 1080×1920 JPEG RGB | 368,261 B | PASS | 无 | ≥315px |
| `cover_03.jpg` | 1080×1920 JPEG RGB | 376,199 B | PASS | 无 | ≥276px |

封面哈希：

- `cover_01.jpg`：`1ead05f923e536274edd0a9286a84e6c454635eb2c8042581309d306ef898165`
- `cover_02.jpg`：`acbefaa568b64a89c4fbbfc47060d065ecb0fa8a676d7f645cfa03f3b64c304f`
- `cover_03.jpg`：`292c9aaef0a09394612c113366acb6a1d1e2764099661976743f3427e2ead385`

SRT 哈希：

- `01_glow_tree.srt`：`1cfc4a5abda7f74bea7af980713cd85661d1ac164c40e844cf10b44480f351c1`（1,128 B）
- `02_builder_flow.srt`：`edd48b1bcce39b8b27a501549eba7b761a839d0f569d21b47d68d633ce7296be`（1,101 B）
- `03_three_tiers.srt`：`ef65664c7415fe2c47ea255ff3307dbdb28dcc637179920f5577d4a2da26e5bd`（1,582 B）

- 正式抽帧共 20 张（V1 8 / V2 6 / V3 6），均为 1080×1920 RGB JPEG、无 EXIF；`manifest.json` 引用的 20 张全部存在。
- 已人工查看三张 contact sheet：`shots/promo-qa-contact-01.jpg`、`shots/promo-qa-contact-02.jpg`、`shots/promo-qa-contact-03.jpg`。
- `publish/douyin/` 与 `publish/kuaishou/` 各 9 个文件，共 18 个 staging 文件，文件大小与 SHA256 均与源文件一致，0 mismatch；`publish-plan.json` 的 `stagingFiles` 18 项全部 `byteIdentical: true`。

## 三、文案、价格与能力边界

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| 三档价格一致 | PASS | 视频、封面、SRT、manifest、发布标题/正文/置顶评论均为 `¥39.9 / ¥129 / ¥299` |
| 旧价格 / 单份 SKU 清零 | PASS | 成品、manifest、SRT 与平台正文扫描 `5.20`、`69.9`、`¥99`、`24 小时`、`2 次修改`、`专属链接` 均 0 命中 |
| 模板包边界 | PASS | 单文件成品 + 3 主题 + 5 份买家说明 + 个人授权；明确不含生成器、源码、落地页与商用授权 |
| 商用版边界 | PASS | 完整源码 + 客户生成器 + 落地页模板 + 脚本/文档；单主体/单站点商用；不可转售源包 |
| 创业版边界 | PASS | 商用版全部 + 营销内容包（六件套）+ 运营指南 + 一年更新；多客户/多站点交付；不可转售或再分发源包 |
| 生成器归属 | PASS | V2 与封面均明确：生成器含于商用版 ¥129 / 创业版 ¥299；模板包 ¥39.9 为单文件成品，不含生成器 |
| 能力边界 | PASS | 统一表述“导出单个 HTML 文件，可自行部署或发给对方”；未正面承诺自动出链接、自动托管、自动发布或自动上线 |
| 收益承诺 | PASS | 未出现保证收益、包赚、月入过万、独家源码、防破解等表述 |
| V2 支付层边界 | PASS | 仅展示生成器预览与实时预览，不点击生成，不展示支付层或 `¥5.20` |

- 违禁词扫描：平台正文、置顶评论、SRT、manifest 中仅有否定语境“不会自动上线”命中；`publish-plan.json` 的 `forbiddenClaims` 为内部约束清单，不是对外文案。未发现正向承诺。
- 外链扫描：`publish-plan.json` 六个平台任务的 `title / description / descriptionWithTags / titleAndDescriptionWithTags / pinnedComment / cta` 字段均无 URL；`publish/README.md` 仅保留 4 条内部商品/店铺核对入口，不得粘贴到平台正文或评论。
- 文案命名观察（非阻断）：D4 平台正文仍沿用“7 天内容包”称呼，视频/封面为“6 份营销内容包”，两者指向同一套 `marketing/product/` 六件套，未扩大或缩小交付承诺；建议下次统一措辞。

## 四、隐私、安全区与品牌 CTA

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| 个人姓名 / 域名 / 账号 | PASS | `manifest.json`、三份 SRT、`publish/` 与正式抽帧/封面中 `小邓`、`小邓姐姐`、`小青`、`1sdwa`、`1sdwa.github.io` 均 0 命中 |
| 凭据 / 联系方式 / 收款码 | PASS | 未发现 `wxid_`、`ghp_`、`github_pat_`、`sk-`、手机号、微信号、收款码或二维码 |
| 真实客户照片 | PASS | 演示照片均为雪人、热可可、礼物等中性插画；演示称呼为“小满” |
| 图片元数据 | PASS | 3 张封面与 20 张正式抽帧 EXIF 均为空 |
| 捕获源脱敏 | PASS | 仅内部 `capture/` 源码保留默认值替换映射与禁用词正则；渲染成品、抽帧、封面和发布文案无个人信息 |
| 字幕安全区与可读性 | PASS | 三条字幕均位于中下部安全区；V1 卡片段已通过独立对比度实测，V2/V3 无遮挡 |
| 品牌与结尾 CTA | PASS | 全程及封面品牌为“星愿礼物铺”；结尾均为“主页商品入口 · 平台自动发货”，未口播或展示站外链接/二维码 |

## 五、已清零项回顾

| 原问题 | 原级别 | 本次复验状态 |
| --- | --- | --- |
| V1 19.0–21.55s 保存贺卡段字幕被卡片遮罩压暗 | P1 | 已修复，独立抽帧对比度最低 5.51:1（淡出末帧），正常段 ≥12.77:1 |
| 三张封面底部关键内容距底不足 | P2 | 已修复，独立像素扫描 295 / 316 / 279px，DOM 布局 278 / 315 / 276px |
| SRT 为精简归档版、缺副文案与 CTA | P2 | 已修复，9 / 8 / 10 个 cue 完整并同步画面 |
| MP4 metadata title 与 publishTitle 不完全一致 | P2 | 已修复，三条逐字一致 |
| V2 文案“没跳过关键步骤”略有夸大 | P2 | 已移除，新文案与实际演示范围一致 |

## 六、残留问题清单

### P0（阻断上传）

- 无。

### P1（上传前必须修复）

- 无。

### P2（不阻断上传，建议发布前顺手处理）

1. **V1 评论区置顶关键词尚未写入置顶评论文案**
   - V1 画面/SRT 引导“评论区置顶「圣诞树」”，但 `publish-plan.json` 中抖音与快手 D1 的 `pinnedComment` 字段均未字面包含“圣诞树”。
   - 建议发布时在置顶评论中补上“评论「圣诞树」获取/查看”一类引导，或将画面 CTA 改为与现有置顶评论一致；不影响视频本身上传。
2. **部分静止停留段偏长（有意停顿，非黑帧）**
   - `qa-report.json` 的 `freezedetect`：V1 有 1 段 2.5s 停留；V2 有 5 段停留（结尾最长约 4.47s）；V3 无静止段。
   - 属页面演示与结尾阅读停留，不影响规格与上传；如后续追求更快节奏，可在剪辑时微调。

## 七、最终判定

| 对象 | 判定 |
| --- | --- |
| `01_glow_tree.mp4` + `cover_01.jpg` + `01_glow_tree.srt` | **PASS**：P1 已清零，可直接上传抖音/快手 |
| `02_builder_flow.mp4` + `cover_02.jpg` + `02_builder_flow.srt` | **PASS**：新文案准确，可直接上传抖音/快手 |
| `03_three_tiers.mp4` + `cover_03.jpg` + `03_three_tiers.srt` | **PASS**：三档边界一致，可直接上传抖音/快手 |
| 三条整批 + 18 个 staging 文件 | **PASS：达到整批上传标准** |

> 发布前建议：按第六节 P2-1 补齐 D1 置顶评论关键词；平台正文/置顶评论不要粘贴任何外部链接或二维码。上传后按 `publish/publish-plan.json` 的 `postPublishChecks` 完成主页商品入口与置顶评论检查。

## 八、验收产物与边界

- 本报告：`qa/promo-report.md`（本次唯一修改的业务/验收文件）。
- 复核证据图：
  - `shots/promo-qa-01-transition.jpg`
  - `shots/promo-qa-01-caption-20s-crop.jpg`
  - `shots/promo-qa-covers.jpg`
  - `shots/promo-qa-covers-safearea.jpg`
  - `shots/promo-qa-contact-01.jpg`
  - `shots/promo-qa-contact-02.jpg`
  - `shots/promo-qa-contact-03.jpg`
- 独立抽帧在系统临时目录完成并已自动清理，仓库无新增临时目录或客户数据。
- 未修改任何视频、封面、字幕、staging、构建脚本或业务代码；未 commit、未 push。
