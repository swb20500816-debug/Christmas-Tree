# xmas-v2 代码审查与优化候选

审查对象：`codex-edits/xmas-v2` 的 2026-12-24 快照及本次手机端手势预览修复。共检查 `src/` 下 10 个文件（约 7,500 行，未计上游 `vendor/`）和构建脚本。

首次审查时先落地了手机端手势预览：按摄像头真实宽高比显示、居中裁切兜底、适配高 DPR、文字可读并避开手机标题。随后已按本报告完成全部优化项；下面保留原始证据、方案与验收方向，实际改动和测试结果见 `CHANGES.md`、`previews/runtime-regression-metrics.json` 和 `deploy/deployment.json`。

> 实施状态（2026-12-24）：P1、P2、P3 均已处理；预览站已部署到 Netlify。照片管线已从入口拆为独立 `src/photo-pipeline.js`，UI 状态改用明确事件，`pnpm test` 已覆盖预览、摄像头开关、Blob 存储、旧数据迁移、配额失败重试、HUD、音乐策略、发布超时/体积预检及信封 inert 生命周期。

## 优先级总览

| 优先级 | 项目 | 类型 | 状态 |
| --- | --- | --- | --- |
| P1 | 照片导入、编码、保存全部压在主线程且保存失败静默 | 手机性能、数据可靠性 | 已完成 |
| P1 | 摄像头开启后没有主动暂停或关闭入口 | 耗电、隐私、资源释放 | 已完成 |
| P2 | 发布专属页请求没有超时，弱网下按钮可能长期停在“正在发布” | 弱网稳定性 | 已完成 |
| P2 | 照片聚焦 HUD 总显示第一张，手势切换后不更新 | 功能正确性 | 已完成 |
| P2 | 手机流量预加载两首音乐，关闭音乐也不取消下一首预加载 | 移动端流量优化 | 已完成 |
| P2 | 单文件入口和三层脚本互相监听，缺少自动回归测试 | 可维护性 | 照片管线已拆分，事件与测试已补齐 |
| P3 | 400ms 轮询、未使用函数、失效选择器、FIFO 被写成 LRU | 小额清理 | 已完成 |

## P1（已解决）：照片链路占用主线程，保存失败也没有反馈

证据：

- `src/page.html:954-990` 的 `preparePhoto` 每张照片都在主线程创建 Canvas、绘制 800px 小图，再为大于 800px 的照片绘制最大 1920px 的大图，两次调用同步 JPEG 编码 `toDataURL`。
- `src/page.html:1254` 的设置页导入和 `src/v2.js:148` 的树内追加照片逐张 `await`，但同步编码期间界面不能响应；一次选多张 12MP 手机照片时容易连续掉帧。
- `src/ui-polish.js:210` 已经提供带百分比进度的 `XmasProgress`，照片链路没有使用。
- `src/page.html:542-563` 的 `writeSavedPhotos` 与 `queueMemorySave` 吞掉 IndexedDB 写入异常，配额不足或隐私模式写入失败时，用户仍会以为照片已保存，刷新后才发现没有恢复。
- 小图和高清图以 data URL 保存；Base64 比二进制大约多三分之一，长边 1920 的大图在 IndexedDB 中会进一步放大占用。

建议：

1. 用 `createImageBitmap` / `OffscreenCanvas` 配合 `convertToBlob` 或 Worker 做缩放和编码；每张之间主动让出主线程，并调用 `XmasProgress` 显示真实进度。
2. IndexedDB 改为保存 `Blob`（小图、高清图各一个）和 `{aspect, width, height, type}` 元数据，读取时再按需生成 Object URL 或 ImageBitmap；保留旧 data URL 的读取兼容和迁移路径。
3. `writeSavedPhotos` 返回成功/失败，保存失败时显示一次明确提示，并提供“重试保存”。

预期收益：选择 20 张大图时页面更顺畅，本机占用更小，保存失败不再静默。验证应在中端安卓上批量选择 20 张 12MP 照片，检查帧率、存储占用、刷新恢复，以及填满配额后的提示。

## P1（已解决）：摄像头只有开启和异常回滚，没有主动关闭入口

证据：`src/page.html:1313-1351` 的 `enableCamera` 成功后保存 `globalStream`；唯一调用 `track.stop()` 的位置是初始化失败后的回滚（1341 行）。设置菜单会在成功后显示“摄像头手势已开启”，没有对应的关闭动作。`predictWebcam` 在页面隐藏时跳过推理，但没有暂停或停止视频轨道。

建议：菜单增加“关闭摄像头手势”，停止全部轨道、清空 `video.srcObject`、重置识别状态；监听 `pagehide` 释放轨道，监听 `visibilitychange` 在后台时停采、回到前台且用户原本已开启时恢复（恢复失败要回滚菜单状态）。

预期收益：手机状态栏的摄像头指示可以真正关闭，降低发热和耗电，也让用户对摄像头有明确控制。验证需覆盖隐藏标签页、锁屏回来、关闭后重新开启、初始化失败后重试。

## P2（已解决）：发布专属页没有前端超时

证据：`src/v2.js:308-363` 中 `publishFriendProfile` 直接把 `fetch('/api/publish')` 放进 Promise 链；禁用发布按钮后，只在请求最终成功或拒绝时调用 `restore()`。弱网、代理悬挂或服务无响应时，按钮可能长期停在“正在发布…”。

建议：使用 `AbortController` 设置约 45 秒超时并传入 `fetch`，用 `finally` 统一恢复按钮；超时文案明确说明可重试或先导出 JSON。发布前可估算 JPEG 数据长度，接近服务端 5.5MB 上限时先提示减少照片。这样不改变现有后端协议。

## P2（已解决）：聚焦 HUD 的序号与真实照片不同步

证据：`src/page.html:3166-3178` 的 `enterFocus` 会把实际下标写入 `STATE.photoIndex`；手势连续捏合时 `src/page.html:3649-3652` 会直接在 `FOCUS` 状态内切到下一张。`src/page.html:3780-3783` 只在 `STATE.mode` 改变时派发 `xmas:mode`，而 `src/ui-polish.js:222-229` 收到事件后固定把序号传成 `1`。

结果：直接点第 5 张或手势切到下一张时，底部提示仍可能是“第 1 / N 张”。

建议：增加明确的 `xmas:focuschange` 事件，携带 `{index, total, visible}`；在 `enterFocus`、离开聚焦和切换目标时派发，UI 只消费该事件。改动范围集中，适合配一条浏览器回归测试。

## P2（已解决）：音乐预加载的移动流量可以更节制

证据：`src/page.html:1053` 把音轨设为 `preload='auto'`；首帧后 `__xmasPreloadMusic` 预载第一首，`src/page.html:1162` 开始播放后又无条件预载下一首。当前两首 MP3 合计约 5.85MB；关闭音乐（`XmasMusicToggle`）只暂停当前播放，已经开始的下一首预加载不会取消。

建议：正常 Wi-Fi 保留现行为；当 `navigator.connection.saveData` 为真或 `effectiveType` 为 `slow-2g/2g` 时，只预加载当前曲目或仅元数据，下一首等真正切歌时再加载。关闭音乐时可取消待播预加载，或复用目前未调用的 `clearPreloadedDefaults`。预期节省访客约 2.7MB 的无效流量，代价是慢网下切到第二首稍慢。

## P2（已改善）：入口文件与 UI 层耦合，测试入口不足

证据：`src/page.html` 已有 3,939 行、约 205KB，同时承载标记、四套样式注入、本机存储、朋友页加载、音乐、场景、高清纹理、手势与主循环。`v2.js` 和 `ui-polish.js` 又通过修改 DOM、重写提示 API、MutationObserver 与自定义事件叠在上面。本次聚焦 HUD 不同步，就是核心状态变化没有形成完整 UI 事件契约的例子。`package.json` 目前只有 `pnpm build`，没有 `test` 或 `lint`。

建议不做一次性大重构，而是在后续触碰相关功能时按边界拆分：

- 把摄像头开启/暂停/关闭、手势分类与预览布局提取为一个独立模块，用依赖注入传入 DOM，便于模拟视频尺寸和轨道生命周期。
- 把照片处理与 IndexedDB 提取为独立存储模块，兼容旧数据，单元测试配额失败和迁移。
- 为手势分类保存一组真实关键点样本，为预览比例、聚焦 HUD、音乐开关和发布超时增加浏览器回归脚本。

`codex-edits/tests/verify-webcam-preview.mjs` 已是一个可扩展的起点，当前通过本机无头 Edge 验证预览布局。

## P3（已清理）：低风险清洁项

- `src/ui-polish.js:262` 每 400ms 轮询照片数量，页面藏在信封或后台时也运行。可由新增/恢复/清空照片处派发 `xmas:photoschange` 事件，改成按需更新。
- `src/envelope.js:23-29` 查找不存在的 `xmas-tree` 元素，导致 `setTreeBlocked` 提前返回；现代浏览器的 `inert` 隔离没有实际设到场景上。当前还有焦点圈定兜底，所以不是直接可操作漏洞，但应指向真实的背景容器或删去失效逻辑。
- `src/page.html:1088` 的 `clearPreloadedDefaults` 当前没有调用者；可在实现关闭音乐取消预加载时复用，否则删除。
- `src/page.html:2834-2845` 的 `Map` 按插入顺序淘汰，读取命中不会刷新顺序，实际是 FIFO，注释写成了“最久未用”。需要 LRU 时在命中时 delete 再 set；不要求 LRU 就把注释改准确，减少误解。

## 已经做得较好的部分

现有代码已有自适应 WebGL 像素比、手势检测耗时自适应节流、高清纹理数量上限、照片解码前后释放 Object URL、串行化本机保存、哈希化应用脚本和 Service Worker 分层缓存。后续优化建议沿用这些机制，优先处理会造成卡顿、数据丢失、资源不释放或状态错误的问题。

---

# 第二轮代码审查（移除设置页、精简朋友页、手机分享之后）

> 实施更新：其中“同域存储串站”和“设置页隐藏后死代码冗余”两项已在主站提交 `eead226` 处理：本机数据迁入 `xmas-codex-v1:*` 独立命名空间；隐藏设置页 DOM、处理器、增强脚本与废弃 CSS 已删除，首页减少约 19KB。其余条目保留为后续候选。

审查范围：当前 `codex-edits/xmas-v2/src` 与最新构建。新增功能已通过自动回归，但连续改版后出现以下值得优先处理的问题。

## P1：同一 GitHub Pages 域名下的存储会串站

证据：`src/page.html` 使用固定 `xmas-v2-memory-letter-v1`、`xmas-v2-memory`、`xmas-v2-render-quality`、`xmas-v2-friend-cache-v1`；`src/v2.js` 使用 `xmas-v2-friend-completed-v1`。浏览器按 origin 隔离，而 `swb20500816-debug.github.io/Christmas-Tree/` 与 `/Christmas-Tree-Codex-Preview/` 同属一个 origin，因此两个 Pages 项目共享 localStorage 和 IndexedDB。

影响：原站保存的照片/信件可能出现在预览站；预览站写入的新 Blob 格式记录，旧站代码只认 data URL，可能表现为“照片消失”。完成专属页标识也会跨项目出现。

建议：统一封装 storage namespace，以 `location.host + basePath` 或明确的 appId 生成 key/DB 名；只对正式站点执行一次旧 key 迁移。预览站用独立 namespace，避免污染原站。

## P1：去掉设置页后，音乐自动播放可能失去用户手势上下文

证据：`src/v2.js:37-40` 在信封关闭事件里调用 `__xmasStartWithoutSetup`；信封关闭动画约 520ms 后才派发事件（`src/envelope.js`）。`src/page.html:999` 在该异步事件里调用 `startDefaultMusic()`，已经离开最初点击的同步调用栈。iOS Safari / 部分 Android 浏览器会拒绝非手势触发的 `audio.play()`。现有全局 pointerdown 只能在用户下一次触摸时补播，因此第一次入树可能没有音乐。

建议：暴露受控的 `window.__xmasPrearmMusicFromGesture`，在信封「收下祝福」和「直接看圣诞树」的 `pointerdown/click` 同步调用，只启动音频；`startWithoutSetup` 复用已启动的播放器。增加模拟 `play()` `NotAllowedError` 的回归。

## P1：入树前恢复大容量照片时没有进度反馈

证据：`__xmasStartWithoutSetup` 先 `await __xmasMemoryReady`，然后才设置 `started=true` 和 `xmas-started`。恢复路径会把旧 data URL 转 Blob 并生成 Object URL；20 张大图时可能耗时明显。设置页移除后没有“已恢复照片”的可见准备阶段，信封已关闭而树控件仍未出现。

建议：进入时立即显示轻量“正在恢复本机照片 3/20…”提示；或先启动场景与树，再异步逐张挂载恢复照片，全部完成后淡入。记录恢复耗时作为性能指标。

## P2：设置页只被隐藏，大量死代码和样式仍被打包

证据：`#setup-screen` 仍保留完整 DOM；`handleSetupFiles`、`clearSetupPhotos`、`photoTask`、`window.__xmasShowSetup` 基本成了兼容占位；`ui-polish.js:150-164` 每次加载仍给隐藏设置页注入字数统计、页脚、音乐卡片。`v2.css` / `ui-polish.css` 还保留已删除的 `.xmas-friend-published`、`.xmas-friend-link-row`、`.xmas-share-file` 等样式。

建议：把隐藏 textarea 背后的当前信件状态改为普通 JS 变量/`XMAS` 数据对象，移除隐藏设置页 DOM 和只服务旧流程的处理器；清理无引用 CSS。预计能缩小 `index.html`、减少启动时 DOM 操作，并让入口逻辑更直观。

## P2：朋友完成态只保存一个标识，无法从界面制作第二个

证据：`FRIEND_COMPLETED_KEY` 只保存单个 `{slug,publishedAt}`，完成后重新打开始终回到同一完成视图，界面上没有“制作新的专属页”。365 天内若要给另一位朋友制作新页，只能清 localStorage 或换浏览器。

建议：若产品只需要一条，把它写明为“最近一次分享”；若允许制作多条，增加一个低调的「制作新的」文字入口，并保存已完成列表而不是单个记录。

## P2：后台预热会为未开启摄像头的访客下载约 16MB

证据：`scheduleGestureWarmup` 在用户任意一次 `pointerdown` 后调用 `ensureHandLandmarker()`。虽然正确跳过了 `saveData` 和 2g/3g，但普通 4G/计量 Wi-Fi 仍会自动下载约 16MB WASM 与模型。

建议：把预热改成用户主动意图，例如第一次打开手势指南、设置项可见达到一定时间、或明确点“预先加载”；或者先用小型状态提示告知可开启。保留当前分段进度，后续开启体验已经明显改善。

## P2：三个发布位置已经出现版本漂移

证据：最新设置页移除与手机网址分享只更新到 GitHub Pages 预览仓库；Netlify 备用站仍停留在较早构建；`Christmas-Tree` 优化分支的远程源码也可能晚于预览仓库。文档里的部署记录以 GitHub Pages 为准，但备用站名称仍叫 preview，容易误用。

建议：确定唯一权威来源。短期删除或明确标记旧 Netlify 站；长期用 GitHub Actions 在推送到优化分支后自动构建并发布 Pages，避免手工同步多个位置。

## 已保持得较好的部分

- 原生分享优先发送 URL，且不携带 files；无 Web Share 时自动复制，手机隐藏 HTML 下载，方向正确。
- 朋友专属页完成态可见元素只有关闭、完成链接、一个 NFC，符合极简分享目标。
- 照片 Blob 管线、失败重试、摄像头关闭/释放、阶段进度、发布超时与预检均有自动回归，后续改动可继续沿用 `pnpm test`。
