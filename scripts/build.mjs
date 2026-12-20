// 由单文件源 src/page.html 生成 public/：
// - offline.html：完整单文件，本地双击与「分享文件」都用它
// - index.html：网页版，字体、手势资源与按需脚本拆进 assets/，文件名带内容哈希，长期缓存
// - diagnose.html：网页版加诊断面板，用来排查内置浏览器的兼容问题
// 三个页面都会在打开时先显示一封圣诞信（文案在 src/letter.json）。
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const src = (name) => join(root, 'src', name);
const OUT = join(root, 'public');
const ASSETS = join(OUT, 'assets');
// GitHub Pages 是纯静态托管，没有 /api/share 后端，输出时隐藏“分享链接”按钮；
// 自建后端后把这里改成 false 并重新构建即可恢复。
const HIDE_SHARE = true;

const read = (path) => readFileSync(path, 'utf8');
const mb = (text) => `${(Buffer.byteLength(text) / 1024 / 1024).toFixed(2)} MB`;
const escapeHtml = (text) => text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const inlineSafe = (code, name) => {
  if (/<\/script|<!--/i.test(code)) throw new Error(`${name} 里不能出现 </script 或 <!--`);
  return code;
};

function replaceOnce(html, pattern, replace, label) {
  let hits = 0;
  const out = html.replace(pattern, (...args) => (hits++, typeof replace === 'function' ? replace(...args) : replace));
  if (hits !== 1) throw new Error(`${label} 应该匹配一次，实际 ${hits} 次`);
  return out;
}

/** 把 src/runtime.js 内联进单文件，并统一「更多」菜单里的「分享文件」按钮文案。可重复执行 */
function withRuntime(html) {
  const OPEN = '<script id="xmas-gift-runtime">';
  const EXPORT = /<button type="button" class="pill" data-action="export" data-astro-cid-h63hbiql>(?:导出|导出文件|分享文件)<\/button>/;

  const start = html.indexOf(OPEN);
  if (start < 0) throw new Error('page.html 里没找到礼物脚本');
  html = html.slice(0, start) + OPEN + inlineSafe(read(src('runtime.js')), 'runtime.js') + html.slice(html.indexOf('</script>', start));

  const exportButton = html.match(EXPORT);
  if (!exportButton) throw new Error('page.html 里没找到分享文件按钮');
  const buttons = exportButton[0].replace(/>[^<]+</, '>分享文件<');
  html = html.replace(EXPORT, () => buttons);
  return html.replace(/<!-- 不常用的操作：[^>]*-->/, '<!-- 不常用的操作：分享链接、分享文件、主题、祝福语、全屏、隐藏界面 -->');
}

/** 纯静态托管输出：移除依赖 /api/share 后端的“分享链接”，保留“分享文件”。 */
function hideShare(html) {
  const removed = html.replace(/<button[^>]*data-action="share"[^>]*>[^<]*<\/button>/, '');
  if (removed === html) throw new Error('page.html 里没找到分享链接按钮');
  return removed.replace(/<!-- 不常用的操作：[^>]*-->/, '<!-- 不常用的操作：分享文件、主题、祝福语、全屏、隐藏界面 -->');
}

/** 把 src/letter.json 的文案填进 src/envelope.html，返回打开时显示的信封结构。 */
function renderEnvelope() {
  const letter = JSON.parse(read(src('letter.json')));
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
  return read(src('envelope.html')).replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`envelope.html 里有未知占位符 {{${key}}}`);
    return values[key];
  });
}

/** 在页面里注入信封样式、结构与交互脚本。只改内存中的页面，不回写 src/page.html。 */
function withEnvelope(html) {
  const style = read(src('envelope.css'));
  if (/<\/style/i.test(style)) throw new Error('envelope.css 里不能出现 </style');
  const script = inlineSafe(read(src('envelope.js')), 'envelope.js');
  const markup = renderEnvelope();
  html = replaceOnce(html, /<\/head>/i, () => `<style id="xmas-envelope-style">\n${style}\n</style>\n</head>`, '信封样式插入点');
  html = replaceOnce(html, /<body>/, () => `<body>\n${markup}`, '信封结构插入点');
  // 信封脚本必须排在礼物运行时之前：本地单文件启动时运行时会用当时的 DOM 作为分享底稿，
  // 这样导出的离线文件才带信封脚本，不会出现“有信封样式却点不开”的页面。
  const runtimeTag = '<script id="xmas-gift-runtime">';
  const runtimeAt = html.indexOf(runtimeTag);
  if (runtimeAt < 0) throw new Error('信封脚本插入点：没找到礼物脚本');
  html = html.slice(0, runtimeAt) + `<script id="xmas-envelope-script">\n${script}\n</script>\n` + html.slice(runtimeAt);
  return html;
}

/** 写进 assets/，返回站内地址。同样的内容得到同样的文件名 */
function emit(name, extension, bytes) {
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 10);
  const file = `${name}.${hash}${extension}`;
  writeFileSync(join(ASSETS, file), bytes);
  // 相对路径，保证项目页（https://<user>.github.io/<repo>/）下资源也能加载
  return `./assets/${file}`;
}

/** 单文件拆成网页版：页面只留结构、样式与入口脚本，大件按需从 assets/ 取 */
function split(html) {
  // 手势的 wasm、加载器与模型：原来藏在页尾，改成开启手势时再下载，交给 Worker 解压
  const lazy = {};
  html = html.replace(/<script type="text\/plain" id="(xmas-asset-\d+)">([^<]*)<\/script>/g, (_, id, data) => {
    lazy[id] = emit(id, '.lzma', Buffer.from(data, 'base64'));
    return '';
  });
  if (Object.keys(lazy).length !== 3) throw new Error('手势资源应该有 3 份');
  html = replaceOnce(
    html,
    /globalThis\.__xmasRaw=[^<]*?(?=<\/script>)/,
    () =>
      `const __xmasLazy=${JSON.stringify(lazy)};globalThis.__xmasRaw=ids=>Promise.all(ids.map(async id=>{const r=await fetch(__xmasLazy[id]);if(!r.ok)throw new Error("手势资源加载失败 "+r.status);return r.arrayBuffer()}));`,
    '手势解压入口',
  );

  // 字体：Long Cang 按字分片，拆开后只下载用到的分片
  html = html.replace(/url\(data:font\/(woff2|woff);base64,([A-Za-z0-9+/=]+)\)/g, (_, format, data) => `url(${emit('font', `.${format}`, Buffer.from(data, 'base64'))})`);

  // 脚本分块：import map 从 data URL 改指向文件，手势分块只在开启手势时下载
  html = replaceOnce(
    html,
    /<script type="importmap">([^<]*)<\/script>/,
    (_, json) => {
      const map = JSON.parse(json);
      for (const [name, url] of Object.entries(map.imports)) {
        const code = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
        map.imports[name] = emit(name.replace('@xmas/', '').split('.')[0], '.js', code);
      }
      return `<script type="importmap">${JSON.stringify(map)}</script>`;
    },
    'import map',
  );

  if (/data:font\/|id="xmas-asset-|data:text\/javascript/.test(html)) throw new Error('网页版里还有没拆出去的大件');
  return html;
}

// 源文件保留上游的分享链接功能，构建只做运行时内联并写回；
// 输出页面再按 HIDE_SHARE 决定是否对静态站隐藏分享链接。
const source = withRuntime(read(src('page.html')));
writeFileSync(src('page.html'), source);
const page = withEnvelope(HIDE_SHARE ? hideShare(source) : source);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(ASSETS, { recursive: true });
// GitHub Pages 默认会走 Jekyll；保留 .nojekyll，确保带下划线等特殊命名的文件不被忽略。
writeFileSync(join(OUT, '.nojekyll'), '\n');

const site = split(page);
const diagnose = replaceOnce(site, '<meta charset="utf-8">', () => `<meta charset="utf-8"><script>${inlineSafe(read(src('diagnose.js')), 'diagnose.js')}</script>`, '诊断脚本插入点');

writeFileSync(join(OUT, 'offline.html'), page);
writeFileSync(join(OUT, 'index.html'), site);
writeFileSync(join(OUT, 'diagnose.html'), diagnose);
copyFileSync(src('_headers'), join(OUT, '_headers'));

console.log(`offline.html ${mb(page)}，index.html ${mb(site)}，diagnose.html ${mb(diagnose)}`);
