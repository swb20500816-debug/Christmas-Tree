// 合并版构建：starlit dream-gold 主场景 + 现有火漆信封/长信 + 手机操作栏
// 输出 public/index.html、app.<hash>.js（three + addons + 场景打包压缩）、sw.js、vendor/、assets/、licenses/、friends/、.nojekyll
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { build as esbuildBuild, transform as esbuildTransform } from 'esbuild';

const root = join(import.meta.dirname, '..');
const here = (name) => join(root, 'src', name);
const upstream = (name) => join(root, 'upstream', name);
const OUT = join(root, 'public');
const read = (path) => readFileSync(path, 'utf8');
const mb = (text) => `${(Buffer.byteLength(text) / 1024 / 1024).toFixed(2)} MB`;
const gz = (text) => `${(gzipSync(Buffer.from(text)).length / 1024).toFixed(1)} KB gzip`;
const escapeHtml = (text) => text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const inlineSafe = (code, name) => {
  if (/<\/script/i.test(code)) throw new Error(`${name} 里不能出现 </script`);
  return code;
};
function replaceOnce(html, pattern, replace, label) {
  let hits = 0;
  const out = html.replace(pattern, (...args) => (hits++, typeof replace === 'function' ? replace(...args) : replace));
  if (hits !== 1) throw new Error(`${label} 应该匹配一次，实际 ${hits} 次`);
  return out;
}
function renderEnvelope() {
  const letter = JSON.parse(read(here('letter.json')));
  const text = (value, key) => {
    if (typeof value !== 'string' || !value.trim()) throw new Error(`letter.json 的 ${key} 需要是非空字符串`);
    return escapeHtml(value);
  };
  const paragraphs = (Array.isArray(letter.paragraphs) ? letter.paragraphs : [])
    .map((paragraph) => `<p>${text(paragraph, 'paragraphs')}</p>`)
    .join('');
  if (!paragraphs) throw new Error('letter.json 的 paragraphs 至少需要一段');
  const values = {
    eyebrow: text(letter.eyebrow, 'eyebrow'),
    kicker: text(letter.kicker, 'kicker'),
    title: text(letter.title, 'title'),
    salutation: text(letter.salutation, 'salutation'),
    paragraphs,
    signature: text(letter.signature, 'signature'),
    date: text(letter.date, 'date'),
    hint: text(letter.hint, 'hint'),
    enter: text(letter.enter, 'enter'),
    skip: text(letter.skip, 'skip'),
  };
  return read(here('envelope.html')).replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`envelope.html 里有未知占位符 {{${key}}}`);
    return values[key];
  });
}
function defaultLetterText() {
  const letter = JSON.parse(read(here('letter.json')));
  const paragraphs = (Array.isArray(letter.paragraphs) ? letter.paragraphs : [])
    .filter((value) => typeof value === 'string' && value.trim());
  if (!paragraphs.length) throw new Error('letter.json 的 paragraphs 至少需要一段');
  return paragraphs.join('\n\n');
}
// 经典内联脚本：只压缩空白/语法，不改标识符名（内联 onclick 等仍按原名引用）
async function minifyClassic(code, name) {
  const result = await esbuildTransform(code, {
    loader: 'js',
    target: ['es2020'],
    minifyWhitespace: true,
    minifySyntax: true,
    minifyIdentifiers: false,
    legalComments: 'none',
  });
  return inlineSafe(result.code, name);
}
async function minifyCss(code, name) {
  if (/<\/style/i.test(code)) throw new Error(`${name} 里不能出现 </style`);
  const result = await esbuildTransform(code, { loader: 'css', target: ['es2020'], minify: true, legalComments: 'none' });
  return result.code;
}
async function minifyStyleBlocks(html) {
  const pattern = /<style([^>]*)>([\s\S]*?)<\/style>/gi;
  const matches = [...html.matchAll(pattern)];
  if (!matches.length) return html;
  let out = '';
  let last = 0;
  let index = 0;
  for (const match of matches) {
    out += html.slice(last, match.index);
    const css = match[2];
    if (css.trim()) {
      const min = await minifyCss(css, `style ${index}`);
      out += `<style${match[1]}>${min}</style>`;
    } else {
      out += match[0];
    }
    index += 1;
    last = match.index + match[0].length;
  }
  return out + html.slice(last);
}
async function minifyBareScripts(html) {
  const pattern = /<script(\s*)>([\s\S]*?)<\/script>/gi;
  const matches = [...html.matchAll(pattern)];
  if (!matches.length) return html;
  let out = '';
  let last = 0;
  let index = 0;
  for (const match of matches) {
    out += html.slice(last, match.index);
    const code = match[2];
    if (code.trim()) {
      const min = await minifyClassic(code, `inline script ${index}`);
      out += `<script${match[1]}>${min}</script>`;
    } else {
      out += match[0];
    }
    index += 1;
    last = match.index + match[0].length;
  }
  return out + html.slice(last);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, '.nojekyll'), '\n');

// 1) 静态资源与许可
cpSync(upstream('vendor'), join(OUT, 'vendor'), { recursive: true });
cpSync(join(root, 'assets'), join(OUT, 'assets'), { recursive: true });
for (const track of ['last-christmas.mp3', 'all-i-want-for-christmas-is-you.mp3']) {
  if (!existsSync(join(OUT, 'assets', track))) throw new Error('缺少默认音乐 assets/' + track);
}
mkdirSync(join(OUT, 'licenses'), { recursive: true });
copyFileSync(upstream('LICENSE'), join(OUT, 'licenses', 'starlit-LICENSE'));
copyFileSync(upstream('NOTICE'), join(OUT, 'licenses', 'starlit-NOTICE'));
copyFileSync(upstream('UPSTREAM-README.md'), join(OUT, 'licenses', 'starlit-README.md'));
copyFileSync(upstream('vendor/three/LICENSE'), join(OUT, 'licenses', 'three-LICENSE'));
const friendsDir = join(root, 'friends');
if (existsSync(friendsDir)) cpSync(friendsDir, join(OUT, 'friends'), { recursive: true });

// 2) 主页面：注入信封 + 合并版样式/结构/脚本（只改内存，不回写源文件）
let page = read(here('page.html'));
page = replaceOnce(page, /\{\{default_letter\}\}/, () => escapeHtml(defaultLetterText()), '默认信件正文占位符');
const envCss = await minifyCss(read(here('envelope.css')), 'envelope.css');
const v2Css = await minifyCss(read(here('v2.css')), 'v2.css');
const polishCss = await minifyCss(read(here('ui-polish.css')), 'ui-polish.css');
const envJs = await minifyClassic(read(here('envelope.js')), 'envelope.js');
const photoPipelineJs = await minifyClassic(read(here('photo-pipeline.js')), 'photo-pipeline.js');
const v2Js = await minifyClassic(read(here('v2.js')), 'v2.js');
const polishJs = await minifyClassic(read(here('ui-polish.js')), 'ui-polish.js');
const envMarkup = renderEnvelope();

page = replaceOnce(page, /<\/head>/i, () => `<style id="xmas-envelope-style">${envCss}</style><style id="xmas-v2-style">${v2Css}</style><style id="xmas-ui-polish-style">${polishCss}</style></head>`, '样式插入点');
page = replaceOnce(page, /<body>/, () => `<body>\n${envMarkup}`, '信封结构插入点');
page = replaceOnce(page, /<script type="module">/, () => `${read(here('v2.html'))}\n<script type="module">`, '操作栏插入点');
page = replaceOnce(page, /<\/body>/i, () => `<script id="xmas-envelope-script">${envJs}</script><script id="xmas-photo-pipeline-script">${photoPipelineJs}</script><script id="xmas-v2-script">${v2Js}</script><script id="xmas-ui-polish-script">${polishJs}</script></body>`, '脚本插入点');

// 3) 将内联 module 脚本（three + addons + 场景）打包成带内容 hash 的外部 ESM，并行请求/长期缓存
const moduleOpen = '<script type="module">';
const moduleStart = page.indexOf(moduleOpen);
if (moduleStart < 0) throw new Error('找不到 module 脚本入口');
if (page.indexOf(moduleOpen, moduleStart + moduleOpen.length) >= 0) throw new Error('page.html 中应只有一个内联 module 脚本');
const moduleEnd = page.indexOf('</script>', moduleStart + moduleOpen.length);
if (moduleEnd < 0) throw new Error('module 脚本缺少结束标签');
const moduleCode = page.slice(moduleStart + moduleOpen.length, moduleEnd);
const bundled = await esbuildBuild({
  stdin: { contents: moduleCode, resolveDir: OUT, sourcefile: 'app.js', loader: 'js' },
  bundle: true,
  format: 'esm',
  target: ['es2020'],
  minify: true,
  charset: 'utf8',
  legalComments: 'none',
  treeShaking: true,
  write: false,
  outfile: 'app.js',
  plugins: [{
    name: 'external-mediapipe',
    setup(build) {
      build.onResolve({ filter: /^\.\/vendor\/mediapipe\// }, (args) => ({ path: args.path, external: true }));
    },
  }],
});
const appCode = bundled.outputFiles && bundled.outputFiles[0] && bundled.outputFiles[0].text;
if (!appCode) throw new Error('esbuild 没有产出 app 脚本');
const appHash = createHash('sha256').update(appCode).digest('hex').slice(0, 10);
const appFile = `app.${appHash}.js`;
writeFileSync(join(OUT, appFile), appCode);
// three 与 addons 已打进 app.<hash>.js，不再单独部署源码（省约 1.4MB，许可仍保留在 licenses/）
rmSync(join(OUT, 'vendor', 'three'), { recursive: true, force: true });
page = page.slice(0, moduleStart) + `<script type="module" src="./${appFile}"></script>` + page.slice(moduleEnd + '</script>'.length);

// 4) 压缩内联样式与经典脚本，并预加载字体和 module
page = await minifyStyleBlocks(page);
page = await minifyBareScripts(page);
page = replaceOnce(page, /<\/head>/i, () => `<link rel="preload" href="./vendor/fonts/cinzel.woff2" as="font" type="font/woff2" crossorigin><link rel="modulepreload" href="./${appFile}"></head>`, '预加载插入点');

// 5) Service Worker：HTML network-first，静态资源 cache-first（不拦截 /friends/、/assets/、Range）
const buildVersion = createHash('sha256').update(appCode).update(page).digest('hex').slice(0, 10);
const precache = ['./index.html', './' + appFile, './vendor/fonts/cinzel.woff2'];
const swSource = [
  `const VERSION = ${JSON.stringify(buildVersion)};`,
  "const CACHE = 'xmas-v2-' + VERSION;",
  `const PRECACHE = ${JSON.stringify(precache)};`,
  "self.addEventListener('install', (event) => {",
  "  self.skipWaiting();",
  "  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).catch(() => {}));",
  "});",
  "self.addEventListener('activate', (event) => {",
  "  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('xmas-v2-') && key !== CACHE).map((key) => caches.delete(key)))));",
  "});",
  "self.addEventListener('fetch', (event) => {",
  "  const request = event.request;",
  "  if (request.method !== 'GET') return;",
  "  const url = new URL(request.url);",
  "  if (url.origin !== self.location.origin) return;",
  "  if (request.mode === 'navigate') {",
  "    event.respondWith(fetch(request).then((response) => {",
  "      if (response && response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put('./index.html', copy)); }",
  "      return response;",
  "    }).catch(() => caches.match('./index.html')));",
  "    return;",
  "  }",
  "  if (request.headers.has('range')) return;",
  "  if (url.pathname.includes('/friends/') || url.pathname.includes('/assets/') || url.pathname.endsWith('/sw.js')) return;",
  "  event.respondWith(caches.open(CACHE).then((cache) => cache.match(request).then((hit) => {",
  "    if (hit) return hit;",
  "    return fetch(request).then((response) => {",
  "      if (response && response.ok) cache.put(request, response.clone());",
  "      return response;",
  "    });",
  "  })).catch(() => fetch(request)));",
  "});",
].join('\n');
writeFileSync(join(OUT, 'sw.js'), swSource);

// 6) 静态断言（DOM 在 index.html，场景/业务逻辑在 app 脚本中）
const allCode = page + '\n' + appCode + '\n' + envJs + '\n' + photoPipelineJs + '\n' + v2Js + '\n' + polishJs;
const envPos = page.indexOf('<script id="xmas-envelope-script">');
const v2Pos = page.indexOf('<script id="xmas-v2-script">');
const polishPos = page.indexOf('<script id="xmas-ui-polish-script">');
if (envPos < 0 || v2Pos < 0 || polishPos < 0 || envPos > v2Pos || v2Pos > polishPos) throw new Error('脚本顺序应为 信封 -> v2 -> UI 增强');
for (const [label, needle] of [
  ['信封结构', 'id="xmas-envelope"'],
  ['操作栏', 'id="xmas-dock"'],
  ['散开按钮', 'id="xmas-toggle"'],
  ['照片输入', 'id="live-photo-input"'],
  ['照片管理入口', 'data-xmas-action="manage-photos"'],
  ['照片管理弹窗', 'id="xmas-photo-manager-modal"'],
  ['祝福语弹窗', 'id="xmas-modal"'],
  ['摄像头预览', 'id="webcam-preview"'],
  ['开场动画', 'xmas-intro'],
  ['默认音乐 1', './assets/last-christmas.mp3'],
  ['默认音乐 2', './assets/all-i-want-for-christmas-is-you.mp3'],
  ['默认双曲说明', 'All I Want for Christmas Is You'],
  ['背景音乐开关', 'data-xmas-action="music-toggle"'],
  ['手势指南', 'id="xmas-gesture-modal"'],
  ['本机保存重试入口', 'id="xmas-retry-memory"'],
  ['独立照片管线脚本', 'id="xmas-photo-pipeline-script"'],
  ['高清照片', 'XMAS_PHOTO_HD_MAX_SIDE=1920'],
  ['默认信件数据源', 'id="xmas-default-letter-data"'],
  ['朋友专属页菜单', 'data-xmas-action="friend-export"'],
  ['直接分享菜单', 'data-xmas-action="share-generic"'],
  ['直接分享弹窗', 'id="xmas-share-modal"'],
  ['通用页复制链接入口', 'id="xmas-share-copy"'],
  ['移动端系统分享', 'navigator.share'],
  ['朋友专属完成态', 'id="xmas-friend-success-view"'],
  ['朋友专属完成链接', 'id="xmas-friend-final-link"'],
  ['朋友专属 NFC 写入', 'id="xmas-friend-success-nfc"'],
  ['朋友专属发布按钮', 'id="xmas-friend-publish"'],
  ['发布服务配置位', '<meta name="xmas-profile-api"'],
  ['固定标题', 'id="main-title"'],
  ['外部模块脚本', `src="./${appFile}"`],
  ['Service Worker 注册', 'serviceWorker'],
  ['UI 增强样式', 'id="xmas-ui-polish-style"'],
  ['UI 增强脚本', 'id="xmas-ui-polish-script"'],
  ['UI 增强菜单标题', 'u-menu-head'],
]) {
  if (!allCode.includes(needle)) throw new Error(`缺少 ${label}：${needle}`);
}
for (const [label, needle] of [
  ['旧返回按钮', 'id="back-menu"'],
  ['旧初始化按钮', 'id="init-btn"'],
  ['未替换占位符', '{{'],
  ['经典版链接', 'classic.html'],
  ['经典版文案', '经典版'],
  ['旧照片查看器', 'xmas-viewer'],
  ['自动跳转经典版', "location.replace('./classic"],
  ['旧圣诞设置页', 'id="setup-screen"'],
  ['旧设置页上传脚本', 'handleSetupFiles'],
  ['旧设置页增强样式', 'u-setup-footer'],
]) {
  if (allCode.includes(needle)) throw new Error(`仍包含 ${label}：${needle}`);
}
writeFileSync(join(OUT, 'index.html'), page);

const indexSize = statSync(join(OUT, 'index.html')).size;
let files = 0, total = 0;
(function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else { files += 1; total += statSync(full).size; }
  }
})(OUT);

console.log(`构建完成：public/index.html ${indexSize} 字节（${mb(page)}，${gz(page)}）`);
console.log(`module 打包：public/${appFile} ${Buffer.byteLength(appCode)} 字节（${gz(appCode)}）`);
console.log(`public 共 ${files} 个文件，${(total / 1024 / 1024).toFixed(2)} MB`);
console.log('vendor / licenses / sw.js / .nojekyll 已写入');
