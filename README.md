# 献给小邓姐姐的圣诞树

一棵可以用手机旋转、缩放、点亮的 3D 圣诞树。纯静态页面，不需要后端。

## 线上地址

<https://1sdwa.github.io/xd-christmas-tree/>

直接用手机打开即可，第一次进入会先播放拆礼物开场，之后会自动跳过。

## 定制生成器

同一个仓库还包含一套客户自助生成器：

- `/builder/`：客户填写称呼、文案、主题和照片，本地压缩后一键导出专属单文件。
- `/landing/`：对外介绍页与套餐说明。
- `docs/`：运营手册、客户须知、发布方案。
- `交付说明.md`：上线、接单、替换微信信息的完整步骤。

客户照片只在浏览器本地处理，不上传服务器。

## 本地预览

```powershell
node scripts/serve.mjs
```

打开终端里显示的局域网地址，手机和电脑连同一个 Wi-Fi 即可。

## 部署到 GitHub Pages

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

`offline.html` 是完整打包的单文件版本，约 850 KB。把它发给对方，
用手机浏览器打开也能看，不依赖网络和服务器。

## 可以改的地方

个人版的默认文案在 `js/main.js` 顶部的 `DEFAULT_CONFIG`，页面也可以通过
`index.html` 里的 `<script id="gift-config" type="application/json">` 覆盖。
客户版由 `builder/` 自动注入配置，不需要改代码。

## 小细节

- 第一次打开会先出现拆礼物开场，之后通过 `localStorage` 记住，不再重复。
- 音乐由 WebAudio 实时合成，不依赖音频文件，可随时静音。
- 点树下的苹果、礼物盒、装饰球、树顶星都有不同反应。
- 树里藏了一颗小金球，找到会放烟花。
- 右侧信封按钮可以把当前画面导出成贺卡。
