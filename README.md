

# 圣诞树 · GitHub Pages 部署版

**在线地址：** https://swb20500816-debug.github.io/Christmas-Tree/

本项目基于 [Octy-10/xmas](https://github.com/Octy-10/xmas)（MIT）部署：打开站点先看到一封圣诞信，拆开信封会展开一段祝福语；随后是一棵会发光的粒子圣诞树，点工具栏的「上传」挂上照片/视频，点「更多」→「祝福语」写祝福语，点「分享文件」可导出一份内嵌照片与祝福的离线单文件 HTML。上游限制：祝福语最多 30 字，照片说明最多 20 字。

## 打开时的圣诞信

- 每次打开站点（包括导出后的离线分享文件）都会先显示信封，点击信封后翻盖、抽出信纸并展示完整的一段话；也可以点「直接看圣诞树」或按 Esc 跳过，阅读时按 Esc 或点信纸外可收起。
- 信封文案集中在 `src/letter.json`：`eyebrow`（信封上方小字）、`kicker`（信纸顶部小字）、`title`（标题）、`salutation`（称呼）、`paragraphs`（正文段落数组）、`signature`（署名）、`date`（日期）、`hint`（信封下方提示）、`enter`（去看圣诞树的按钮）、`skip`（跳过按钮）。改完运行 `node scripts/build.mjs` 重新构建即可。
- 信封样式与交互在 `src/envelope.css`、`src/envelope.js`、`src/envelope.html`；构建脚本 `scripts/build.mjs` 的 `withEnvelope()` 会把它们注入三个输出页面，不会改写 `src/page.html`。

## 浏览器适配（小米 / vivo 优先）

- 目标内核：小米官方浏览器（Chromium 122/135）、vivo 浏览器（Chromium 114/115）；同时尽量兼容 vivo 兼容模式（Chromium 96）与旧版 Chromium 87。更老的内核没有完整转译，会显示升级浏览器或换 Chrome 的提示。
- 构建时做了旧内核兼容转换：移除 `import map` 并把模块资源地址直接写进脚本（模块脚本门槛从 Chromium 89 降到约 85/87，实际代码仍含 `??=` 等 Chrome 85+ 语法）；展开 `@layer`；把 `width <= …` 这类范围媒体查询转成 `max-width` / `min-width`。
- `src/compat.js` + `src/compat.css` 在浏览器不支持原生 Popover、`color-mix()`、`.at()` 时提供回退（菜单定位、主题面板、面板打开状态、颜色降级）；缺少 ES Module 或可选链/空值合并时，页面会显示明确的不支持提示。原生支持 Popover 的浏览器不会启用回退。
- **轻量圣诞树回退**：当浏览器没有 WebGL2、WebGL 初始化报错、9 秒内没有渲染完成，或 WebGL 上下文丢失时，`src/fallback.js` 会自动启用 Canvas2D 粒子圣诞树，而不是停在空白或“无法显示”提示上。轻量模式保留照片上传（最多 24 张，仅图片）、照片卡与删图、祝福语、主题换色、全屏、隐藏界面、更多菜单和打开信封；照片仍写入同一个 IndexedDB，切回支持 WebGL 的浏览器后原来的照片和祝福语仍会出现。轻量模式暂不支持视频和音乐上传。
- 小米官方浏览器（UA 含 `MiuiBrowser`）默认直接启用轻量圣诞树，避免出现 WebGL 看似初始化成功但树不显示的情况；在这类浏览器里想强制尝试原 WebGL 树可加 `?webgl=1`。其他设备想强制预览回退效果，可给网址加上 `?fallback=1`，例如 `https://swb20500816-debug.github.io/Christmas-Tree/?fallback=1`。
- 信封适配了 `viewport-fit=cover` 与安全区、`-webkit-clip-path` / `backface-visibility`、触控 44px 点击目标、键盘 Tab 焦点循环，以及 Android 返回键（在浏览器支持 History API 时，返回键先收起信封而不是离开页面）。
- `diagnose.html` 会在 10 秒后显示诊断面板，列出浏览器标识、ES Module、现代 JS 语法、WebGL2、popover 原生/回退、color-mix、inert 等状态，方便在真机上排查。
- 说明：当前环境无法在真实小米 / vivo 手机上逐台测试；兼容性按上述内核版本和 Chromium 语法特性实现，并经过 Chromium/Edge 与 Node 模拟测试。更老的 MIUI Browser 10（Chromium 60/70）不在完整支持范围内。

## GitHub Pages 部署说明

- 本仓库 `gh-pages` 分支存放构建产物，由 GitHub Pages 提供静态访问；`main` 分支存放源码。
- 为适配项目页子路径 `/Christmas-Tree/`，构建脚本把资源路径从 `/assets/...` 改为 `./assets/...`，`runtime.js` 读取离线底稿的地址也改为 `./offline.html`。
- GitHub Pages 没有后端，无法使用上游的「分享链接」（`/api/share` 需要 Cloudflare R2 或 `server/server.mjs`），因此本部署版隐藏了该按钮，只保留「分享文件」。
- 需要在线「分享链接」时：按下方「部署到自己的 Cloudflare」或「部署到自己的服务器」部署后端，然后把 `scripts/build.mjs` 顶部的 `HIDE_SHARE` 改为 `false` 并重新构建。源文件 `src/page.html` 已保留「分享链接」按钮，静态托管构建时才会隐藏它。
- 本地构建（只需 Node，无需安装依赖）：

  ```bash
  node scripts/build.mjs
  ```

  产物在 `public/`。把 `public/` 的内容发布到 `gh-pages` 根目录即可（本项目没有使用 GitHub Actions）。

## 用 NFC 分享写好的圣诞树

NFC 标签里只能写网址，而 GitHub Pages 是纯静态托管，不能把照片和祝福存到服务器：

1. 打开在线地址，挂好照片、写好祝福语。
2. 点「分享文件」，得到一份已内嵌照片和祝福的离线 HTML。
3. 把这份 HTML 上传到一个稳定可访问的地址，再把这个地址写入 NFC 标签。一种做法是把它放到本仓库 `gh-pages` 分支的 `gifts/` 目录下，地址形如 `https://swb20500816-debug.github.io/Christmas-Tree/gifts/你的文件名.html`。
4. 如果更想要「分享链接」的用法，需要按上方说明自建后端；上游的在线分享默认 30 天后自动删除，不适合长期写入 NFC。

---

## 上游 README

一棵会发光的粒子圣诞树。挂上你的照片和视频，换上你的音乐，点一下树顶的星星洒下金粉，再把整棵树分享给别人

在线体验：https://xmas.heyoct.com

## 功能

- WebGL 粒子光雕树，散开成一朵定格的烟花，拖动旋转、滚轮或双指缩放
- 照片和视频挂成拍立得卡片，卡片下面可以写一行字
- 片头：粒子聚成树后停在微光里，标题和祝福语在画面中间写出来，再滑回角落，树随之点亮；点一下屏幕跳过
- 在「更多」里写一句祝福语，显示在标题下面
- 主题：在「更多」里打开，进入后只留配色面板，放在树下方居中，点完成或按 Esc 回去。五套预设（玫瑰金、松林、霜雪、星梦、香槟），也能自己挑树、灯光、点缀、天空四个主色，其余配色按规则推出来，树身、灯光、球饰、极光、夜空、礼物、贺卡与标题整套协调换色，切换时平滑过渡
- 默认是八音盒编配的公有领域圣诞曲，现场合成；也能换成自己的音乐
- 音效与八音盒同调：星星洒金粉、散开聚合的风声、拿起放下卡片的相纸声，不开音乐也能听到
- 手势操作：握拳聚合、张开散开、捏住拿起照片（摄像头画面只在本机处理，识别在后台线程里跑，不拖慢画面）
- 分享链接：照片、视频、字、祝福语、主题和音乐存到服务器上，对方点开就能看到，30 天后自动删除。送礼人开着音乐，对方点一下屏幕就会放；散开与否等状态不带过去，每个人第一次打开都看默认的出场
- 分享文件：打包成一个能离线双击打开的 HTML，不经过服务器

## 目录

- `src/page.html`：页面源头，样式、脚本、字体、手势模型全部内联成一个文件，本身就能离线双击打开
- `src/runtime.js`：分享文件、分享链接、按链接或内嵌数据读取礼物，构建时内联进页面
- `src/letter.json`：打开站点时那封圣诞信的文案（改完重新构建生效）
- `src/envelope.html`、`src/envelope.css`、`src/envelope.js`：圣诞信封的结构、样式与翻盖/读信交互
- `src/compat.js`、`src/compat.css`：小米 / vivo 等旧内核浏览器的 Popover、CSS 与语法回退
- `src/fallback.js`、`src/fallback.css`：WebGL2 不可用或初始化失败时的 Canvas2D 轻量圣诞树、照片卡与祝福语兜底
- `src/diagnose.js`：诊断面板，打开 10 秒后在顶部显示浏览器标识、特性支持与报错，用来排查内置浏览器的兼容问题
- `src/_headers`：`assets/` 下的文件名带内容哈希，缓存一年
- `scripts/build.mjs`：由 `src/page.html` 生成 `public/`（不进 git）
  - `index.html`：网页版，首屏约 0.2 MB。字体按字分片下载，手势的 wasm 与模型（约 8 MB）点开手势时才下载
  - `offline.html`：完整单文件，网页版的「分享文件」以它为底打包
  - `diagnose.html`：网页版加诊断面板
- `functions/api/share.js`：`POST /api/share`，收下礼物存进 R2，返回编号
- `functions/api/share/[id].js`：`GET /api/share/<编号>`，取回礼物
- `lib/gift.js`：礼物的大小上限（30 MB）、条数上限（24）与字段校验
- `server/server.mjs`：在自己的服务器上跑上面两个接口，与 Cloudflare 共用同一份处理函数，礼物存在本地磁盘
- `server/nginx.conf`：自己服务器上的 nginx 站点配置：静态文件、缓存、限流、转发接口
- `scripts/deploy-server.sh`：部署到自己的服务器

## 命令

- `npm install`：安装 wrangler
- `npm run build`：生成 `public/`
- `npm run dev`：构建并本机运行，R2 用本地模拟，http://localhost:8788
- `npm run deploy`：部署到 Cloudflare Pages
- `npm run serve`：只跑分享接口，http://localhost:8787
- `npm run deploy:server`：部署到自己的服务器

## 部署到自己的服务器

xmas.heyoct.com 部署在首尔的服务器上，国内访问比 Cloudflare 免费版快得多。服务器上需要 docker、nginx 和 HTTPS 证书，登录账号能免密 sudo

```
XMAS_HOST=用户@服务器 npm run deploy:server
```

脚本会构建并把页面与接口代码传到 `/srv/xmas/releases/<时间>`，切换 `/srv/xmas/current` 到新版本，起一个只听本机 8787 端口的 `node:22-alpine` 容器跑 `server/server.mjs`，并装一条每天清理 30 天前礼物的定时任务。礼物存在 `/srv/xmas/data/shares/<编号>.json`，发现违规内容按编号删除即可

首次部署后，把 `server/nginx.conf` 里的域名和证书路径改成自己的，放进 nginx：

```
sudo cp server/nginx.conf /etc/nginx/sites-available/xmas
sudo ln -s /etc/nginx/sites-available/xmas /etc/nginx/sites-enabled/xmas
sudo nginx -t && sudo systemctl reload nginx
```

最后把域名的 A 记录指向服务器

## 部署到自己的 Cloudflare

先在 Cloudflare 后台开通 R2，然后：

```
npx wrangler login
npx wrangler r2 bucket create xmas-gifts
npx wrangler r2 bucket lifecycle add xmas-gifts expire-shares shares/ --expire-days 30 --force
npx wrangler pages project create xmas --production-branch main
npm run deploy
```

再到 Workers & Pages → xmas → Custom domains 绑定自己的域名

上线后建议：

- 在域名的 Security → WAF → Rate limiting rules 加一条：路径等于 `/api/share` 且方法为 POST 时，同一 IP 每 10 分钟最多 10 次，防止被刷存储
- 访客上传的内容存在你的账号下，发现违规内容在 R2 的 `xmas-gifts` 桶里按编号删除 `shares/<编号>.json`

## 第三方资源

页面里内联了以下资源，各自沿用原许可：

- [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 的 wasm 与 Hand Landmarker 模型：Apache License 2.0
- [Long Cang](https://fonts.google.com/specimen/Long+Cang)、[Pinyon Script](https://fonts.google.com/specimen/Pinyon+Script)、[Archivo](https://fonts.google.com/specimen/Archivo)、[Noto Sans SC](https://fonts.google.com/noto/specimen/Noto+Sans+SC)（子集）：SIL Open Font License 1.1

其余代码以 MIT 许可开源，见 [LICENSE](LICENSE)
