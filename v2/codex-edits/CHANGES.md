# 修改记录

## 2026-12-24：建立隔离工作副本

- 目的：在保持 DeepSeek 原始文件不变的前提下，为后续修改准备可独立构建和测试的副本。
- 新增位置：原项目下的 `codex-edits/`。
- 原始文件：Codex 未修改任何原文件。建立隔离区时已为原有 78 个文件生成 SHA-256 基线。
- 工作副本：`codex-edits/xmas-v2/`。
- 并行更新：建立隔离区期间，DeepSeek 的另一个进程更新了原目录的 `README.md`（29,924 → 30,484 字节）和 `src/page.html`。Codex 没有写入这两个原文件。
- 验证：2026-12-24 12:21:41 UTC 已把原项目最新内容同步到工作副本；原目录与工作副本各 59 个项目文件（均不含依赖和隔离区）逐文件 SHA-256 一致。该快照记录在 `snapshot-sha256.json`。

后续功能改动将按时间追加在这里，并列出修改的原始文件路径。

## 2026-12-24：手机端手势摄像头预览适配

- 对应原始文件：`src/page.html`、`src/v2.css`。所有源码修改只发生在 `codex-edits/xmas-v2/`。
- 问题原因：预览画布固定 160×120，外层窗口也固定为横向小矩形；手机竖屏摄像头帧会被横向压缩成扁画面。
- 修改 `src/page.html`：根据 `video.videoWidth / video.videoHeight` 动态布局；监听 `loadedmetadata`、`resize`、`orientationchange`；画布按设备 DPR（最高 2×）重采样；居中裁切兜底避免任何尺寸下拉伸；骨架线和提示文字按实际 CSS 像素绘制；窄竖屏自动缩小提示字，并用精简手势标签避免截断。
- 修改 `src/v2.css`：手机端预览最大 104×132 CSS 像素、桌面端最大 100×100 CSS 像素，按摄像头方向呈现竖窗或横窗；手机预览下移到标题下方，避免遮挡“Merry Christmas”。
- 构建产物：在副本重新执行 `pnpm build`，更新 `public/index.html`、模块包 `public/app.864e2631ca.js`（替换旧哈希文件）及 `public/sw.js`。
- 验证脚本：`codex-edits/tests/verify-webcam-preview.mjs`。使用无头 Edge 的假摄像头，在 390×844、DPR 2×、安卓 UA 下实际启动 MediaPipe 手势初始化和预览绘制。
- 验证结果：`360×640` 竖屏输入显示为 `74.25×132` CSS，输入和显示宽高比均为 `0.5625`，误差 `0%`；`640×360` 横屏输入显示为 `104×58.5` CSS，宽高比均为 `1.7778`，误差 `0%`；模型均为“GPU 就绪”，预览已连续绘制，标题未被遮挡。
- 最终截图：`codex-edits/previews/portrait-9x16-mobile.png`、`codex-edits/previews/landscape-16x9-mobile.png`；原始测量值在 `codex-edits/previews/webcam-preview-metrics.json`。
- 限制：这是浏览器假摄像头与实际 MediaPipe 初始化验证；合成画面用于检查几何比例，不等同于在实体手机上用真实手掌完成全部手势动作。
- 代码审查：已完成，见 `codex-edits/REVIEW.md`；除上述预览修复外，审查建议尚未修改到产品代码。

## 2026-12-24：落实全部代码审查优化并发布 Netlify 预览

- 范围：只修改 `codex-edits/xmas-v2/` 及 `codex-edits/` 下的验证/部署附件；DeepSeek 原目录仍未被 Codex 写入。
- 照片编码：新增 `src/photo-pipeline.js`，由 `scripts/build.mjs` 独立注入。使用 `createImageBitmap` 解码、`OffscreenCanvas.convertToBlob` 异步编码 JPEG，不支持时回退 DOM Canvas `toBlob`；每张处理完更新 `XmasProgress` 百分比，异常时在 `finally` 释放处理中状态。
- 照片存储：`src/page.html` 的 IndexedDB 新格式保存 `{blob, hdBlob, aspect}` 二进制 Blob，运行态使用受跟踪的 Object URL；旧 data URL 读取时自动转为 Blob，下次保存按新格式迁移。发布/导出仍按服务端协议临时转换为 JPEG data URL，不改变 Netlify 后端接口。
- 保存可靠性：IndexedDB 写入不再吞错，返回 `{ok,error}`；配额不足或失败时显示错误提示和「更多 → 重试保存本机记录」，重试成功后自动隐藏入口并提示已恢复。
- 摄像头生命周期：菜单开启后显示「关闭摄像头手势」，关闭会停止所有视频轨道、暂停视频、释放 MediaPipe 模型、清空预览并重置识别状态；页面隐藏时暂停轨道帧，重新可见时恢复，`pagehide` 时彻底释放；再次开启不会累积视频监听器。
- 发布可靠性：`src/v2.js` 的发布流程改用 `AbortController`，默认 45 秒超时；准备、发布、超时、失败均通过 `finally` 恢复按钮。发送前按后端上限 5,500,000 字节预检，超限时不发网络请求并提示减少照片。
- 聚焦 HUD：场景新增 `xmas:focuschange` 事件，进入聚焦、在 FOCUS 内切换下一张、退出时携带真实 `index/total/visible`；`src/ui-polish.js` 只消费该事件，不再固定显示第 1 张。
- 音乐流量：正常网络继续预载下一首；`saveData` 或 `slow-2g/2g` 时跳过首帧预载及下一首预载，真正播放当前曲目时才加载；关闭音乐时调用 `clearPreloadedDefaults` 取消待播预载。
- UI 清理：`syncPhotoBadge` 的 400ms 定时轮询改为 `xmas:photoschange` 事件驱动；`clearPreloadedDefaults` 已被复用；高清纹理缓存命中时移动到 Map 末尾，淘汰逻辑与 LRU 注释一致。
- 信封背景：`src/envelope.js` 改为对真实的 7 个背景/界面层设置 `inert` 与 `aria-hidden`，关闭后全部解除；`?demo=1` 不再错误锁住主界面；`src/envelope.css` 移除不存在的 `xmas-tree` 选择器。
- 工程化：`package.json` 增加 `test` 命令；`tests/verify-webcam-preview.mjs` 扩展为真实浏览器回归套件；新增 `netlify.toml`（publish=`public`、build=`pnpm build`、SW 不缓存）。
- 构建验证：`pnpm build` 通过；`public/index.html` 184,668 字节，模块包 `public/app.3399497c87.js` 600,205 字节，`public/sw.js` 1,534 字节，共 18 个发布文件。
- 自动回归：`pnpm test` 退出码 0。9:16 / 16:9 预览比例误差均 0%，MediaPipe 模型就绪；13 项运行时检查通过：摄像头关闭/重开、异步 Blob 编码、Blob 与高清 Blob 入库、恢复与发布格式转换、旧 data URL 迁移、事件驱动角标、模拟配额失败提示、重试保存、HUD 第 1/2 → 第 2/2、音乐关闭清预载与省流量不预载、发布超时按钮恢复、超限预检零网络请求。
- 信封回归：正常入口锁定时有 7 个 inert 层，跳过信封后锁定类移除、inert 数量为 0、场景正常启动。结果见 `previews/webcam-preview-metrics.json` 和 `previews/runtime-regression-metrics.json`。
- Netlify 预览：新建独立站点 `xmas-preview-swb-20261224`，没有覆盖已有后端站点 `xmas-friends-swb-iqvd`。Netlify Free 会强制注入 “Powered by Netlify” 徽章，API 明确返回免费方案不能关闭；页面没有隐藏徽章，只在窄屏且检测到 `#nl-badge-frame` 时把底栏、形态栏、菜单、提示和聚焦 HUD 上移，避免遮挡功能。最终生产部署 ID `6b2d1ab4ffc46282ffcde3fd`，状态 `ready`。
- 在线地址：`https://xmas-preview-swb-20261224.netlify.app`；管理页：`https://app.netlify.com/projects/xmas-preview-swb-20261224`；本次不可变部署地址与时间见 `deploy/deployment.json`。
- 在线验收：首页 HTTP 200、`app.3399497c87.js` HTTP 200、`sw.js` HTTP 200 并含版本、MediaPipe WASM HTTP 200 (`application/wasm`)；线上浏览器实测默认树形正常，底部「聚拢／照片／更多」完整显示在 Netlify 徽章上方，不再被其遮挡；现有后端接口仍响应，未写入测试发布数据。
- GitHub 上传：独立分支 `codex/optimized-preview-20261224`，提交 `32b3d8e` 及后续 Netlify 徽章避让提交；路径保持在 `v2/codex-edits/`，没有改写 DeepSeek 原始 `v2/`。

## 2026-12-24：新增无平台徽章的 GitHub Pages 预览

- 原因：Netlify Free 强制徽章虽然不再遮挡控件，但仍会出现在右下角；用户需要与 DSH 分享的 `github.io` 相同类型的干净预览。
- 新仓库：`swb20500816-debug/Christmas-Tree-Codex-Preview`，公开仓库，不改动原 `Christmas-Tree` 的 `main` 或 `gh-pages`。
- 发布内容：本次修改版 `codex-edits/xmas-v2/public/` 的 18 个构建文件，放在新仓库 `main` 根目录并提交 `bdbfbadd907b563ba44909ce77b42e29f4ee5e7f`。
- GitHub Pages：从 `main` 根目录发布，`.nojekyll` 已包含；最终地址 `https://swb20500816-debug.github.io/Christmas-Tree-Codex-Preview/`。
- 在线验收：首页 HTTP 200、字节数 184,668，加载 `app.3399497c87.js`（600,205 字节）；`sw.js` HTTP 200，MediaPipe WASM 返回 `application/wasm`，手势模型可访问；线上浏览器已看到信封首屏且页面没有 Netlify 注入徽章。
- Netlify 保留为备用预览；日常预览优先使用 GitHub Pages 地址。

## 2026-12-24：摄像头开启等待体验与模型空闲预热

- 用户反馈首次开启手势等待较久，且不需要在摄像头小窗上新增可见关闭按钮；因此保留既有「更多 → 关闭摄像头手势」，不增加小窗覆盖按钮。
- 首次开启需要加载 MediaPipe 引擎、WASM 与约 7.46MB 的 `hand_landmarker.task`，总资源约 16MB，过去提示一直停在“正在请求摄像头权限”，用户无法区分权限等待与模型下载。
- `src/page.html` 将模型加载与摄像头轨道解耦：用户首次点击页面后，正常网络在 `requestIdleCallback` 中后台准备手势模型；`saveData`、2g/3g 等慢网跳过自动预热，避免额外流量。
- 开启或重开摄像头时显示真实阶段与进度：请求权限 4%、加载引擎 18%、准备运行环境 30%、下载并初始化模型 56%、模型就绪 94%；GPU 不可用切换 CPU 时显示 76% 阶段。
- 关闭摄像头仍释放模型与轨道；再次开启重新初始化并显示阶段进度。自动测试中无头浏览器预热约 3.9 秒，点开启后直接复用已准备的模型；真实时间取决于设备和网络。
- 验证：`pnpm test` 退出码 0，新增空闲预热与重开进度事件断言，现有预览、照片、发布、HUD、音乐和信封测试全部通过。
- 发布：GitHub Pages 仓库提交 `27d1a310225e15e33f08655a16a7a036eef709ee`，线上首页已切换至 `app.befdf138e5.js`（601,622 字节），首页 185,391 字节。

## 2026-12-24：朋友专属页发布完成态精简

- 目标：制作完成后不再向分享者展示标识、正文、通用主页链接、JSON 导出和发布按钮，只留完成结果与 NFC。
- `src/v2.html`：朋友专属页弹窗拆成制作视图与完成视图；移除原通用主页链接行；完成视图只有「朋友专属页已制作完成」、一个可点击复制的专属链接卡片，以及紧贴下方的「写入 NFC」。
- `src/v2.js`：发布成功后切换完成视图，关闭后再次打开仍显示同一完成链接；点击链接卡片复制完成链接；NFC 写入绑定同一个已完成 URL。保留原有制作表单、发布超时/体积预检和本地 JSON 备份供发布前使用。
- `src/v2.css`：为完成态增加独立视觉层级，链接卡片整块可点击，NFC 为链接下方的全宽主操作；右上角沿用通用关闭按钮。
- 验证：模拟发布成功后，弹窗中可见按钮仅有右上角关闭、完成链接卡片、「写入 NFC」；制作表单及发布/导出按钮全部隐藏；模拟 `NDEFReader.write` 收到的 URL 与页面完成链接完全一致。`pnpm test` 退出码 0。
- 发布：GitHub Pages 提交 `2e9dfe761dd1712a7b8c91eeea090d96c68ab854`，线上首页 187,795 字节并已包含完成视图。
- 追加精简：按反馈彻底删除旧的两个 NFC 按钮、兼容性说明文字以及新完成态中的提示句；完成视图只剩标题、一个链接卡片、链接下方一个「写入 NFC」和右上角关闭。
- 完成记录：发布成功后在 `localStorage` 保存最近一次专属标识与发布时间，365 天内重开制作弹窗仍直接显示完成链接，不回到制作表单。
- 最终验证：完成态可见 NFC 按钮数 = 1，可见说明条数 = 0，兼容性文字不存在；重开弹窗仍为完成态。最终首页 188,355 字节，GitHub Pages 提交 `a86a6d1cd6421149fba4c29b222df300161b7d69`。

## 2026-12-24：移除独立「圣诞设置」入口页

- 流程调整：信封读信后点击「收下祝福，去看圣诞树」或「直接看圣诞树」，都直接进入圣诞树；不再展示「圣诞设置」页面。
- 实现：`src/v2.js` 的信封关闭处理统一调用 `__xmasStartWithoutSetup`；`src/page.html` 的旧 `__xmasShowSetup` / `finishSetupAndReveal` 改为兼容入口并直达场景；`src/v2.css` 强制隐藏原设置页 DOM，仅保留隐藏的 `letter-input` 等数据节点供本地信件存储复用。
- 原有功能：进入树后仍可从底部「＋ 照片」添加照片、从「更多 → 编辑信件祝福语」修改正文；本机已保存的信件与照片仍由 `__xmasMemoryReady` 自动恢复。
- 验证：正常路径实际执行“点击拆信 → 等待阅读态 → 点击收下祝福”，设置页在整个过程中 `display:none`，随后 `xmas-started` 出现并进入场景；原有发布、NFC、摄像头预热、照片、HUD、音乐回归继续通过。
- 发布：GitHub Pages 提交 `8c9c435139922ee9a3cb60d9d5dd98acd9d302f9`，线上首页 186,920 字节并包含强制隐藏设置页样式。

## 2026-12-24：手机端直接分享改为原生网址分享

- 原问题：直接分享优先发送 `.html` 文件，手机浏览器拦截 Blob 下载或不支持文件分享时，用户无法真正发出内容。
- `src/v2.html`：分享弹窗改为展示通用页面 URL，主按钮改为「分享给朋友」；新增「复制链接」；HTML 下载降为桌面端可选备用。
- `src/v2.js`：主按钮优先调用 `navigator.share({title,text,url})`，发送的是网址而非文件；取消分享不报错；Web Share 不可用或失败时自动复制链接。复制优先 Clipboard API，失败后回退临时 textarea + `execCommand('copy')`。
- `src/v2.css`：新增 URL 预览卡片；触屏/窄屏隐藏 HTML 下载按钮，只保留复制和原生分享。
- 验证：模拟原生分享收到目标通用 URL、无 files 字段；模拟不支持 Web Share 时剪贴板收到同一 URL并提示已复制；手机视口 HTML 下载按钮 display=none。`pnpm test` 退出码 0。
- 发布：GitHub Pages 提交 `351455df29259bfee04ad1ed675400acfa043995`，线上首页 187,298 字节。

## 2026-12-24：确定主/备站、隔离本机存储并清除废弃设置页代码

- 站点定位：GitHub Pages `https://swb20500816-debug.github.io/Christmas-Tree-Codex-Preview/` 为唯一主站；Netlify `https://xmas-preview-swb-20261224.netlify.app` 为备用站。两站已部署同一最终构建并在线验收。
- 存储隔离：`src/page.html` 与 `src/v2.js` 改用 `xmas-codex-v1:*` 命名空间，包括信件正文、照片 IndexedDB、专属页缓存/元数据、画质偏好、最近完成专属页。首次升级只读迁移旧 `xmas-v2-*` 数据到新命名空间，之后不再向旧 key/DB 写入，因此不会与同域的 DSH 原站互相覆盖。清除操作写入新 key 的空值哨兵，避免旧数据被再次迁移回来。
- 无用界面清理：彻底移除 `#setup-screen` DOM、`letter-input`、旧图片选择器/开始按钮/设置页摄像头按钮；默认信件改由隐藏的 `xmas-default-letter-data` 数据节点提供，运行时使用 `currentLetterText`。
- 无用脚本清理：删除 `handleSetupFiles`、`clearSetupPhotos`、`finishSetupAndReveal`、`__xmasShowSetup`、`enableCameraFromSetup`、设置页照片 UI/提示函数与旧上传任务。
- 无用样式清理：移除页面内联 Setup CSS、`v2.css` 设置页样式、`ui-polish.css` 第 4 节设置页增强与 `u-field-meta/u-track/u-setup-footer`，并删除旧 `.xmas-share-file`、`.xmas-friend-published`、`.xmas-friend-link-row` 等无引用样式。
- 构建防回归：`scripts/build.mjs` 改为断言 `xmas-default-letter-data` 存在，并把旧 `setup-screen`、`handleSetupFiles`、`u-setup-footer` 列为禁止重新进入构建的标记。
- 体积：首页由 187,298 字节降至 167,966 字节（减少 19,332 字节）；新场景包 `app.247c62f04d.js` 601,735 字节。
- 验证：`pnpm test` 退出码 0；验证新信件 key 生效且旧 key 未被写入，照片以 Blob 存入新 DB，旧 data URL 转换仍通过，信封读完直接进树且页面中不存在 `#setup-screen`；朋友完成态、NFC、手机分享、摄像头预热等原有回归继续通过。
- 发布：主站提交 `eead226e36ca7bf0d561b281a182af33b8937e2e`；备用 Netlify 部署 ID `6b2d2fb8b964ff59ae626ac1`。两端线上 HTML 均 167,966 字节并加载 `app.247c62f04d.js`。

## 2026-12-24：手势识别改为捏合优先、收紧展开并提高帧率

- 原识别冲突：捏合强制要求食指 PIP 角度在 `80°–140°`，自然直指捏合会被拒绝；展开只要三指伸直且拇指估算张开就触发；松开捏合时手型天然张开，会马上被判成展开。
- 捏合优先：只使用拇指尖到食指尖距离 / 掌长，不再受食指角度限制；进入阈值由 `0.30` 放宽到 `0.34`，保持阈值由 `0.42` 放宽到 `0.48`，一旦成立永远优先于展开及其他手势。
- 收紧展开：必须四根非拇指手指均为 `extended=4` 且每根角度 `>150°`，同时拇指相对小指根距离比 `>0.78`、拇指张角 `>105°`，才允许进入 `SCATTER`。三指/四指伸展不再被宽泛算作展开。
- 释放保护：检测到捏合刚松开时立即开启 `900ms` 防误触期并清空候选/锁存；期间忽略所有非 `FOCUS` 手势，重新捏合仍可立即优先接管。无手丢失时也会开启保护。
- 稳定时长：`FOCUS` 需至少 2 帧且 70ms；`SCATTER` 需至少 4 帧且持续 420ms；其他手型 3 帧且 160ms；动作冷却仍为 500ms。
- 帧率：旧采集约束为手机 `ideal 15 / max 20fps`、电脑 `ideal 24 / max 30fps`；旧识别目标初始约 14fps（手机）与 22fps（电脑），最低间隔 70ms/45ms。新采集请求手机 `ideal 24 / max 30fps`、电脑 `ideal 30 / max 30fps`。
- 新识别目标初始 55ms（约 18fps，手机）与 38ms（约 26fps，电脑）；检测够快时可降至 50ms/34ms（约 20fps/29fps）。检测耗时超过 28ms 时仍自适应降速，最高间隔保持 170ms，避免低性能手机卡顿；实际帧率最终由摄像头硬件、浏览器、光照和机型性能决定。
- 验证：合成关键点测试中，食指角度 180° 的直指捏合仍优先判为 `FOCUS` 并进入第 1 张照片；释放后立即出现 `SCATTER` 候选，但 900ms 内保持照片模式，保护期后需继续张开约 420ms 才切到星光云。`pnpm test` 退出码 0。
- 发布：主站提交 `0931221c139f09d43d9f004cfbecb4809850d441`，备用 Netlify 部署 ID `6b2d32bebf1865c01825b8a3`；两端加载 `app.2f410936af.js`（602,304 字节）。

## 2026-12-24：修复清除本机内容后仍返回旧朋友专属链接

- 原因：发布成功后为了重开显示完成态，保存了 `xmas-codex-v1:friend-completed`；但「清除本机保存的照片和信件」只清信件/照片，没有清除 v2 闭包内的 `publishedSlug`、旧 `friendSlug` 值和完成记录，因此下次打开仍展示旧链接。
- `src/page.html`：`__xmasMemoryClear` 清理后派发 `xmas:memory-cleared` 事件。
- `src/v2.js`：监听该事件，立即清空 `publishedSlug`、写入完成记录空哨兵、清空旧标识输入与旧完成链接，并切回制作表单；下一次打开制作弹窗会生成全新随机 `friend-…` 标识。
- 已存在旧记录的处理：完成记录升级为 `version: 2`；旧版只有 `{slug,publishedAt}` 的记录读取时自动废弃，避免用户升级前已经点过“清除”但仍被旧记录锁住。新发布写入 version 2。
- 验证：先模拟发布并重新打开为完成态，再调用清除本机内容；确认完成 key 变空、弹窗立即回到制作态，重新打开后的标识不再是旧的 `preview-timeout-test` 而是新的 `friend-…` 标识。`pnpm test` 退出码 0。
- 发布：最终主站提交 `e71226cc5958956d774e92bceebdad61a0a66638`，备用 Netlify 部署 ID `6b2d345c52cf1bda92254da2`；两端线上 HTML 168,339 字节，加载 `app.2f410936af.js`。

## 2026-12-24：新增当前照片的逐张与全部删除

- 原有“清除本机保存的照片和信件”只清持久化数据，明确不改变当前画面，因此此前确实没有从圣诞树删除照片的入口。
- `src/page.html`：新增 `__xmasRemovePhotoAt / __xmasRemovePhotosAt / __xmasRemoveAllPhotos`，删除 Three 场景节点、几何体/材质/低高清纹理、缓存占用与 Object URL，并同步 `particleSystem/photoGroups`；若正在聚焦被删照片会先退出聚焦，否则重新计算当前聚焦索引，随后派发照片数量与聚焦 HUD 事件并保存剩余照片到本机。
- `src/v2.html`：更多菜单新增「管理 / 删除照片」，增加照片管理弹窗，展示每张缩略图和单独「删除」，底部提供「删除全部照片」。
- `src/v2.js / v2.css / ui-polish.css`：管理弹窗支持逐张删除、二次确认全部删除、空列表状态、Esc/背景关闭；删除全部只移除照片并保留信件。朋友专属固定页隐藏该入口；已发布到后端的专属页不会被改动。
- 验证：两张照片时管理列表显示 2 项；删一张后场景数与角标均变 1、新 IndexedDB 记录为 1；删除全部后变 0、空状态出现、清空按钮禁用、IndexedDB 为空，信件 key 保持新内容不变。`pnpm test` 退出码 0。
- 发布：主站提交 `e2758b5b2638b348a7020e478435862a8fafd1ef`，备用 Netlify 部署 ID `6b2d35eded449621cbf0c2d1`；两端线上 HTML 175,065 字节，加载 `app.b5a18e9f66.js`（604,237 字节）。
- 说明：Netlify 直传包是已构建的 `public/`，未上传源码、测试或 `node_modules`；`netlify.toml` 供以后连接 Git 自动构建时使用。
