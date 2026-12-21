# 圣诞树 v2（Starlit 粒子树 + 信封 + 手机端控件）

这是部署在 <https://swb20500816-debug.github.io/Christmas-Tree/> 的当前版本源码。

## 合并来源

- **主树**：[`wangxj26/starlit-christmas-tree`](https://github.com/wangxj26/starlit-christmas-tree) 的 `dream-gold` 场景（Apache-2.0）。基于 Three.js 3D 粒子树（桌面 42,000 粒子 / 手机 20,000 粒子），自带点击树散开/聚拢、照片挂树、手势力场、音乐。上游源码、许可证与 NOTICE 保留在 `upstream/`；随站点发布的许可证在 `public/licenses/`。
- **信封、长信、操作栏、照片运行时添加**：本项目新增（`src/envelope.*`、`src/v2.*`、`src/letter.json`、构建注入）。
- **经典版**：原来的 `Octy-10/xmas` 树（MIT）+ 兼容层 + Canvas2D 轻量树，保留为 `classic.html`。当 v2 的 3D 引擎在旧浏览器里启动失败时，错误卡片上可以一键打开经典版；也可以从「更多」→「打开经典版」进入。

## 功能

- 打开先看到火漆信封；点开翻盖抽出长信，点「收下祝福，去看圣诞树」后进入设置。点「直接看圣诞树」可跳过设置。
- 设置页：祝福语（最多 25 字）、照片（可多选，手机上从相册选择，最多 12 张）、可选背景音乐；开启摄像头手势为可选项。
- 树：手机和电脑使用同一套 3D 场景，按设备调整粒子数、像素比与相机距离。
  - 点按/触摸树身或屏幕任意空白处：聚拢 ⇄ 散开；底部也有显眼的「散开 / 聚拢」按钮。
  - 照片以拍立得卡片挂在树上的树枝间，始终朝向镜头；散开后照片也会面向镜头，点击照片可放大聚焦。
  - 底部「照片」按钮在树已经显示后仍可继续加照片（不刷新页面时最多 12 张）。
  - 「更多」：编辑祝福语、选择背景音乐、开启摄像头手势、全屏显示、隐藏界面、打开经典版。
- 照片、祝福语、音乐都在浏览器本地处理，不上传到服务器。

## 手机适配与修复

- 使用上游的移动端策略：`IS_MOBILE` 降到 20,000 粒子、DPR 上限 1.6，窄屏按视口比例重新适配相机；触摸点按与鼠标点击都触发散开/聚拢。
- 修复上游设置页照片异步加载可能导致「点开始太快丢照片」的问题：`finishSetupAndReveal` 会等待 `photoTask`（最长边 800px、压缩为 JPEG 后再挂树）。
- 照片/树顶五角星改为始终面向镜头；此前的整体旋转会把它们转到侧面，变成细条；照片分布限制在树枝中段，避开树顶星星和底部礼盒。
- 底部操作栏避开 iPhone/Android 安全区；照片、音乐文件输入改为离屏可点击元素，保证小米/ vivo 等手机浏览器能通过按钮唤起相册/文件选择器。
- 信封/设置/操作栏与 3D 画布分层；点击信封、菜单、按钮不会误触发树的散开。
- 旧内核或不支持 WebGL2 时，v2 会显示错误卡片和「打开经典版」；经典版自带 Canvas2D 轻量树（小米浏览器 UA 默认进入），仍保留照片、祝福语、主题、隐藏界面和信封。

## 构建

需要 Node.js（建议 20+）。在 `xmas-v2/` 目录执行：

```powershell
node scripts/build.mjs
```

构建脚本会把 `src/page.html`、`src/envelope.*`、`src/v2.*` 和 `upstream/` 中的 Three.js、MediaPipe、字体复制到 `public/`，输出：

- `public/index.html`：当前主站（信封 + Starlit 主树 + 手机端操作栏）
- `public/classic.html`：经典版（从原 `xmas/` 工程的 `public/offline.html` 复制，若不存在则需先在原 `xmas/` 构建一次）
- `public/vendor/`、`public/licenses/` 等静态资源
- `public/.nojekyll`

`public/` 目录就是 GitHub Pages 的发布目录（`gh-pages` 分支根目录）。

## 目录

- `src/page.html`：Starlit `dream-gold` 场景（已修复照片/星星朝向和照片分布）
- `src/envelope.html` / `envelope.css` / `envelope.js` / `letter.json`：信封与长信
- `src/v2.html` / `v2.css` / `v2.js`：底部操作栏、更多菜单、编辑祝福语弹窗、与信封/树的事件衔接
- `scripts/build.mjs`：合并、注入、复制资源、生成 `public/`
- `upstream/`：`wangxj26/starlit-christmas-tree` 原始文件（含 LICENSE、NOTICE、上游说明 `UPSTREAM-README.md`）

## 已知限制

- v2 主树需要支持 WebGL2 和 ES Module 的现代浏览器；不满足时请点「打开经典版」。
- 祝福语上限 25 字（沿用上游设置页输入框）；照片上限 12 张；不支持视频。
- 照片和祝福语只保存在当前页面会话，刷新后需要重新选择（和上游行为一致）；设计上适合现场选照片、当场展示。
- 背景音乐受浏览器自动播放策略限制，若没有自动播放，点一下屏幕即可恢复；需在设置页选择本地音频。
- 摄像头手势需要 HTTPS 或 localhost 且授予摄像头权限，不是手机端必需功能；开启后仍可触摸操作。
- 本机验证使用 Edge 无头（Chromium 内核）+ 移动端视口/触摸模拟完成 23 项端到端检查；未在真实小米/vivo 手机上逐机型实测。

## 许可

- Starlit（Apache-2.0）：`upstream/LICENSE`、`upstream/NOTICE`、`public/licenses/starlit-LICENSE`。
- Three.js（MIT）：`public/licenses/three-LICENSE`。
- Octy-10/xmas（MIT，经典版原树）：`xmas/LICENSE`。
- 本项目新增的信封、长信、操作栏与照片/朝向修复：MIT。
