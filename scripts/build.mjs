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

/** 旧版 Chromium（vivo 兼容模式等）不认 @layer 与 range media query，构建时转成普通写法。 */
function flattenLayers(css, label) {
  let out = '';
  let i = 0;
  let count = 0;
  while (i < css.length) {
    const idx = css.indexOf('@layer', i);
    if (idx < 0) {
      out += css.slice(i);
      break;
    }
    const prev = css[idx - 1];
    const match = /^@layer\s+[\w-]+\s*\{/.exec(css.slice(idx));
    if (!match || (prev && /[\w-]/.test(prev))) {
      out += css.slice(i, idx + 6);
      i = idx + 6;
      continue;
    }
    out += css.slice(i, idx);
    let j = idx + match[0].length;
    let depth = 1;
    while (j < css.length && depth > 0) {
      const ch = css[j];
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
      j += 1;
    }
    if (depth !== 0) throw new Error(`${label} 的 @layer 花括号不匹配`);
    out += flattenLayers(css.slice(idx + match[0].length, j - 1), label).css;
    i = j;
    count += 1;
  }
  return { css: out, count };
}

function stepLength(value, direction) {
  const match = /^(-?\d*\.?\d+)(rem|em|px)$/.exec(value);
  if (!match) throw new Error(`不认识的媒体查询断点 ${value}`);
  const step = match[2] === 'px' ? 1 : 0.0625;
  const next = Number(match[1]) + (direction === 'add' ? step : -step);
  return `${Number(next.toFixed(4))}${match[2]}`;
}

function convertMediaRanges(css) {
  return css
    .replace(/\(\s*(width|height)\s*<=\s*([0-9.]+(?:rem|em|px))\s*\)/g, '(max-$1: $2)')
    .replace(/\(\s*(width|height)\s*>=\s*([0-9.]+(?:rem|em|px))\s*\)/g, '(min-$1: $2)')
    .replace(/\(\s*(width|height)\s*>\s*([0-9.]+(?:rem|em|px))\s*\)/g, (_, dim, value) => `(min-${dim}: ${stepLength(value, 'add')})`)
    .replace(/\(\s*(width|height)\s*<\s*([0-9.]+(?:rem|em|px))\s*\)/g, (_, dim, value) => `(max-${dim}: ${stepLength(value, 'sub')})`);
}

/** 把旧浏览器不认识的 CSS 写法（@layer、范围媒体查询）在构建产物里展开。 */
function modernizeCss(html) {
  let layers = 0;
  html = html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (full, open, css, close) => {
    const flat = flattenLayers(css, '页面样式');
    layers += flat.count;
    const converted = convertMediaRanges(flat.css, '页面样式');
    if (/(width|height)\s*[<>]=?\s*[0-9]/.test(converted)) throw new Error('页面样式里还有没转换的范围媒体查询');
    return open + converted + close;
  });
  if (layers !== 4) throw new Error(`页面样式中的 @layer 应该压平 4 个，实际 ${layers}`);
  return html;
}

/** 注入小米 / vivo 内置浏览器需要用到的兼容脚本、样式与移动端 viewport 设置。 */
function withCompat(html) {
  const compatCss = read(src('compat.css'));
  if (/<\/style/i.test(compatCss)) throw new Error('compat.css 里不能出现 </style');
  const compatJs = inlineSafe(read(src('compat.js')), 'compat.js');

  const viewport = /<meta name="viewport" content="width=device-width, initial-scale=1(?:, viewport-fit=cover)?">/;
  if (!viewport.test(html)) throw new Error('页面里没找到 viewport meta');
  html = html.replace(viewport, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">');
  html = replaceOnce(
    html,
    /<meta charset="utf-8">/,
    () => '<meta charset="utf-8"><meta name="color-scheme" content="dark"><meta name="format-detection" content="telephone=no">',
    'charset 插入点',
  );
  html = replaceOnce(
    html,
    /<\/head>/i,
    () => `<style id="xmas-compat-style">\n${compatCss}\n</style>\n<script id="xmas-compat-script">\n${compatJs}\n</script>\n</head>`,
    '兼容脚本插入点',
  );
  return html;
}

/** 注入轻量圣诞树回退：WebGL2 不可用或迟迟未就绪时由它接管，样式与脚本都只改输出页面。 */
function withFallback(html) {
  const fallbackCss = read(src('fallback.css'));
  if (/<\/style/i.test(fallbackCss)) throw new Error('fallback.css 里不能出现 </style');
  const fallbackJs = inlineSafe(read(src('fallback.js')), 'fallback.js');

  html = replaceOnce(
    html,
    /<\/head>/i,
    () => `<style id="xmas-fallback-style">\n${fallbackCss}\n</style>\n</head>`,
    '回退样式插入点',
  );
  const runtimeTag = '<script id="xmas-gift-runtime">';
  const runtimeAt = html.indexOf(runtimeTag);
  if (runtimeAt < 0) throw new Error('回退脚本插入点：没找到礼物脚本');
  html = html.slice(0, runtimeAt) + `<script id="xmas-fallback-script">\n${fallbackJs}\n</script>\n` + html.slice(runtimeAt);
  return html;
}

/** 把模块脚本里的裸模块名换成最终资源地址，去掉旧浏览器不支持的 import map。 */
function rewriteModuleImports(html, imports) {
  let modules = 0;
  html = html.replace(/(<script type="module">)([\s\S]*?)(<\/script>)/g, (full, open, code, close) => {
    modules += 1;
    for (const [specifier, url] of Object.entries(imports)) {
      if (code.includes(specifier)) code = code.split(specifier).join(url);
    }
    return open + code + close;
  });
  if (modules !== 2) throw new Error(`模块脚本应该有 2 个，实际 ${modules} 个`);
  for (const specifier of Object.keys(imports)) {
    if (html.includes(specifier)) throw new Error(`还有没改写的模块标识符：${specifier}`);
  }
  return html;
}

/** 单文件版没有 assets/，把 import map 的 data URL 直接写进模块脚本。 */
function inlineImportMap(html) {
  const match = /<script type="importmap">([^<]*)<\/script>/.exec(html);
  if (!match) throw new Error('单文件里没找到 import map');
  const map = JSON.parse(match[1]);
  html = html.replace(match[0], '');
  return rewriteModuleImports(html, map.imports);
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

  // 脚本分块：import map 从 data URL 改指向文件，随后把模块脚本里的裸模块名直接写成资源地址。
  // 去掉 import map 后，Chromium 80+ 的模块脚本就能加载（import map 需要 Chromium 89+）。
  let imports = null;
  html = replaceOnce(
    html,
    /<script type="importmap">([^<]*)<\/script>/,
    (_, json) => {
      const map = JSON.parse(json);
      imports = {};
      for (const [name, url] of Object.entries(map.imports)) {
        const code = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
        imports[name] = emit(name.replace('@xmas/', '').split('.')[0], '.js', code);
      }
      return '';
    },
    'import map',
  );
  html = rewriteModuleImports(html, imports);

  if (/data:font\/|id="xmas-asset-|data:text\/javascript/.test(html)) throw new Error('网页版里还有没拆出去的大件');
  return html;
}

// 源文件保留上游的分享链接功能，构建只做运行时内联并写回；
// 输出页面再按 HIDE_SHARE 决定是否对静态站隐藏分享链接。
const source = withRuntime(read(src('page.html')));
writeFileSync(src('page.html'), source);
const page = withFallback(withCompat(modernizeCss(withEnvelope(HIDE_SHARE ? hideShare(source) : source))));

rmSync(OUT, { recursive: true, force: true });
mkdirSync(ASSETS, { recursive: true });
// GitHub Pages 默认会走 Jekyll；保留 .nojekyll，确保带下划线等特殊命名的文件不被忽略。
writeFileSync(join(OUT, '.nojekyll'), '\n');

const offline = inlineImportMap(page);
const site = split(page);
const diagnose = replaceOnce(site, '<meta charset="utf-8">', () => `<meta charset="utf-8"><script>${inlineSafe(read(src('diagnose.js')), 'diagnose.js')}</script>`, '诊断脚本插入点');

writeFileSync(join(OUT, 'offline.html'), offline);
writeFileSync(join(OUT, 'index.html'), site);
writeFileSync(join(OUT, 'diagnose.html'), diagnose);
copyFileSync(src('_headers'), join(OUT, '_headers'));

console.log(`offline.html ${mb(offline)}，index.html ${mb(site)}，diagnose.html ${mb(diagnose)}`);
