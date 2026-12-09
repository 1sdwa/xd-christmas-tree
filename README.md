# 献给小邓姐姐的圣诞树

一棵可以用手机旋转、缩放、点亮的 3D 圣诞树。纯静态页面，不需要后端。

## 线上地址

<https://1sdwa.github.io/xd-christmas-tree/>

直接用手机打开即可，第一次进入会先播放拆礼物开场，之后会自动跳过。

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

`offline.html` 是完整打包的单文件版本，约 800 KB。把它发给对方，
用手机浏览器打开也能看，不依赖网络和服务器。

## 可以改的地方

- 主标题和副标题：`index.html` 里的 `.hero`。
- 木牌上的称呼：`js/main.js` 里的 `makeTagTexture`。
- 礼物盒里的祝福语：`js/main.js` 里的 `onGift`。
- 贺卡上的话：`js/main.js` 里的 `makeCard`。
- 三种配色：`js/main.js` 顶部的 `THEMES`。

## 小细节

- 第一次打开会先出现拆礼物开场，之后通过 `localStorage` 记住，不再重复。
- 音乐由 WebAudio 实时合成，不依赖音频文件，可随时静音。
- 点树下的苹果、礼物盒、装饰球、树顶星都有不同反应。
- 树里藏了一颗小金球，找到会放烟花。
- 右侧信封按钮可以把当前画面导出成贺卡。
