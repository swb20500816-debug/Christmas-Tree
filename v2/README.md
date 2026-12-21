# 圣诞树 v2（Starlit 粒子树 + 信封 + 手机端控件）

这是部署在 <https://swb20500816-debug.github.io/Christmas-Tree/> 的当前版本源码。

## 合并来源

- **主树**：[`wangxj26/starlit-christmas-tree`](https://github.com/wangxj26/starlit-christmas-tree) 的 `dream-gold` 场景（Apache-2.0）。基于 Three.js 3D 粒子树（桌面 42,000 粒子 / 手机 20,000 粒子），自带点击树散开/聚拢、照片挂树、手势力场、音乐。上游源码、许可证与 NOTICE 保留在 `upstream/`；随站点发布的许可证在 `public/licenses/`。
- **信封、长信、操作栏、照片运行时添加**：本项目新增（`src/envelope.*`、`src/v2.*`、`src/letter.json`、构建注入）。
- **经典版**：原来的 `Octy-10/xmas` 树（MIT）+ 兼容层 + Canvas2D 轻量树，保留为 `classic.html`。当 v2 的 3D 引擎在旧浏览器里启动失败时，错误卡片上可以一键打开经典版；也可以从「更多」→「打开经典版」进入。

## 功能

- 打开先看到火漆信封；点开翻盖抽出长信，点「收下祝福，去看圣诞树」后进入设置。点「直接看圣诞树」可跳过设置。
- 设置页：祝福语（最多 25 字）、照片（可多选，手机上从相册选择，最多 20 张）；进入圣诞树后会自动播放默认的经典圣诞歌《Last Christmas》，不再在设置页选音乐。开启摄像头手势为可选项。
- 开场动画（约 4.7–5.9 秒）：一条带星尘的螺旋光辉从树底盘旋升到树顶，随后粒子从远处旋入聚成圣诞树，最后照片逐张飞到树枝上挂好，界面再淡入。动画中点击/触摸可跳过；调试可用 `?intro=0` 跳过开场、`?introAt=2.4` 定格到某一秒。
- 树：手机和电脑使用同一套 3D 场景，按设备调整粒子数、像素比与相机距离。
  - 点按/触摸树身或屏幕任意空白处：聚拢 ⇄ 散开；底部也有显眼的「散开 / 聚拢」按钮。
  - 照片以拍立得卡片挂在树上的树枝间，始终朝向镜头；散开后照片也会面向镜头。树上的照片会压低曝光（金属边框收敛、打开照片时关闭全屏泛光），避免拍立得卡片过曝。
  - 树体加入冷白/冰蓝点缀与暖金主色、树顶十字星芒和光晕；标题上方有 `CHRISTMAS 2026` 眉饰，设置卡片顶部有星形装饰，整体沿用黑金配色。
  - 点击散开后的照片会打开干净的「照片浏览器」原图查看器：支持左右滑动 / 方向键切换、缩略图条、点空白关闭、下滑关闭和每 4 秒自动播放；也可从「更多」→「浏览照片」打开，不叠加任何发光或滤镜。
  - 底部「照片」按钮在树已经显示后仍可继续加照片（不刷新页面时最多 20 张）。
  - 「更多」：浏览照片、编辑祝福语、选择背景音乐、开启摄像头手势、隐藏/显示摄像头预览、全屏显示、隐藏界面、打开经典版。
  - 摄像头手势：张手散开、握拳聚拢、捏合轮换聚焦照片；右上角小窗显示手部骨架和当前判定，连续 4 帧相同手势才触发，动作后锁存并冷却 0.7 秒，避免抖动手势反复触发。
- 照片、祝福语、音乐都在浏览器本地处理，不上传到服务器。

## 手机适配与修复

- 使用上游的移动端策略：`IS_MOBILE` 降到 20,000 粒子、DPR 上限 1.6，窄屏按视口比例重新适配相机；触摸点按与鼠标点击都触发散开/聚拢。
- 修复上游设置页照片异步加载可能导致「点开始太快丢照片」的问题：`finishSetupAndReveal` 会等待 `photoTask`（最长边 800px、压缩为 JPEG 后再挂树）。
- 照片/树顶五角星改为始终面向镜头；此前的整体旋转会把它们转到侧面，变成细条；照片分布限制在树枝中段，避开树顶星星和底部礼盒。
- 底部操作栏避开 iPhone/Android 安全区；照片、音乐文件输入改为离屏可点击元素，保证小米/ vivo 等手机浏览器能通过按钮唤起相册/文件选择器。
- 摄像头预览可单独隐藏（手势识别继续运行），避免拍照/截图时露出人脸；适合手机投屏或录屏。
- 照片浏览器在 Safari（WebKit）下使用无滤镜原图；检查器在 iOS Safari 上使用 -webkit- 前缀回退（全屏退出、毛玻璃、信封 inset 定位等）；旧版 Safari（不支持 `??=` / 私有字段）会在启动时自动转到 `classic.html`。
- 信封/设置/操作栏与 3D 画布分层；点击信封、菜单、按钮不会误触发树的散开。
 - 默认音乐为程序合成的《Last Christmas》3 分半器乐版（`assets/last-christmas.mp3`，约 2.5 MB），进入树时尝试自动播放；浏览器拦截自动播放时，首次点按/触摸会继续播放；之后可在「更多」里换成自己的音频。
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
 - `public/assets/last-christmas.mp3`（源码在 `assets/`）
- `public/.nojekyll`

`public/` 目录就是 GitHub Pages 的发布目录（`gh-pages` 分支根目录）。

## 目录

- `src/page.html`：Starlit `dream-gold` 场景（已修复照片/星星朝向和照片分布）
- `src/envelope.html` / `envelope.css` / `envelope.js` / `letter.json`：信封与长信
- `src/v2.html` / `v2.css` / `v2.js`：底部操作栏、更多菜单、编辑祝福语弹窗、与信封/树的事件衔接
- `scripts/build.mjs`：合并、注入、复制资源、生成 `public/`
- `assets/last-christmas.mp3`：默认背景音乐（由 `.tmp/render-music.mjs` 用 MIDI 合成渲染，96 kbps mono，212.76 秒）
- `upstream/`：`wangxj26/starlit-christmas-tree` 原始文件（含 LICENSE、NOTICE、上游说明 `UPSTREAM-README.md`）

## 已知限制

- v2 主树需要支持 WebGL2 和 ES Module 的现代浏览器；不满足时请点「打开经典版」。
- 祝福语上限 25 字（沿用上游设置页输入框）；照片上限 20 张；不支持视频。
- 照片和祝福语只保存在当前页面会话，刷新后需要重新选择（和上游行为一致）；设计上适合现场选照片、当场展示。
- 背景音乐受浏览器自动播放策略限制，若没有自动播放，点一下屏幕即可恢复；默认曲目为合成的《Last Christmas》，可进入树后在「更多」里更换本地音频。
- 摄像头手势需要 HTTPS 或 localhost 且授予摄像头权限，不是手机端必需功能；开启后仍可触摸操作。
- 摄像头手势已用 Edge 无头 + 假摄像头验证 MediaPipe 模型加载、预览绘制，并用合成 21 点手部骨架验证张手/握拳/捏合判定与防抖逻辑；未用真实手部视频标定，也未在真实小米/vivo 手机上逐机型实测。
- 本机验证：Edge 无头（Chromium 移动端视口/触摸）55 项端到端检查、开场动画专项 12 项、WebKit（iPhone Safari UA）17 项、VIVO / 夸克 UA 14 项检查全部通过；WebKit 测试构建缺少 MP3 解码器（`MEDIA_ERR_SRC_NOT_SUPPORTED`），因此只验证了默认音乐资源接线，真实 Safari 支持 MP3；未在真实手机型号上逐机实测。

## 许可

- Starlit（Apache-2.0）：`upstream/LICENSE`、`upstream/NOTICE`、`public/licenses/starlit-LICENSE`。
- Three.js（MIT）：`public/licenses/three-LICENSE`。
- Octy-10/xmas（MIT，经典版原树）：`xmas/LICENSE`。
- 本项目新增的信封、长信、操作栏与照片/朝向修复：MIT。
