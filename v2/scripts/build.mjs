// 合并版构建：starlit dream-gold 主场景 + 现有火漆信封/长信 + 手机操作栏
// 输出 public/index.html（单页全部内联接线）、vendor/、assets/、licenses/、.nojekyll（不再输出经典版）
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const here = (name) => join(root, 'src', name);
const upstream = (name) => join(root, 'upstream', name);
const OUT = join(root, 'public');
const read = (path) => readFileSync(path, 'utf8');
const mb = (text) => `${(Buffer.byteLength(text) / 1024 / 1024).toFixed(2)} MB`;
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
const envCss = read(here('envelope.css'));
const v2Css = read(here('v2.css'));
if (/<\/style/i.test(envCss) || /<\/style/i.test(v2Css)) throw new Error('CSS 里不能出现 </style');
const envJs = inlineSafe(read(here('envelope.js')), 'envelope.js');
const v2Js = inlineSafe(read(here('v2.js')), 'v2.js');
const envMarkup = renderEnvelope();

page = replaceOnce(page, /<\/head>/i, () =>
  `<style id="xmas-envelope-style">\n${envCss}\n</style>\n<style id="xmas-v2-style">\n${v2Css}\n</style>\n</head>`, '样式插入点');
page = replaceOnce(page, /<body>/, () => `<body>\n${envMarkup}`, '信封结构插入点');
page = replaceOnce(page, /<script type="module">/, () => `${read(here('v2.html'))}\n<script type="module">`, '操作栏插入点');
page = replaceOnce(page, /<\/body>/i, () =>
  `<script id="xmas-envelope-script">\n${envJs}\n</script>\n<script id="xmas-v2-script">\n${v2Js}\n</script>\n</body>`, '脚本插入点');

// 3) 静态断言
const envPos = page.indexOf('<script id="xmas-envelope-script">');
const v2Pos = page.indexOf('<script id="xmas-v2-script">');
if (envPos < 0 || v2Pos < 0 || envPos > v2Pos) throw new Error('信封脚本应在 v2 脚本之前');
for (const [label, needle] of [
  ['信封结构', 'id="xmas-envelope"'],
  ['操作栏', 'id="xmas-dock"'],
  ['散开按钮', 'id="xmas-toggle"'],
  ['照片输入', 'id="live-photo-input"'],
  ['祝福语弹窗', 'id="xmas-modal"'],
  ['摄像头预览', 'id="webcam-preview"'],
  ['开场动画', 'xmas-intro'],
  ['默认音乐 1', './assets/last-christmas.mp3'],
  ['默认音乐 2', './assets/all-i-want-for-christmas-is-you.mp3'],
  ['默认双曲说明', 'All I Want for Christmas Is You'],
  ['恢复默认双曲循环', 'data-xmas-action="music-default"'],
  ['信件正文输入', 'id="letter-input"'],
  ['朋友专属页菜单', 'data-xmas-action="friend-export"'],
  ['朋友专属链接', 'id="xmas-friend-link"'],
  ['固定标题', 'id="main-title"'],
]) {
  if (!page.includes(needle)) throw new Error(`缺少 ${label}：${needle}`);
}
for (const [label, needle] of [
  ['旧返回按钮', 'id="back-menu"'],
  ['旧初始化按钮', 'id="init-btn"'],
  ['未替换占位符', '{{'],
  ['经典版链接', 'classic.html'],
  ['经典版文案', '经典版'],
  ['旧照片查看器', 'xmas-viewer'],
  ['自动跳转经典版', "location.replace('./classic"],
]) {
  if (page.includes(needle)) throw new Error(`仍包含 ${label}：${needle}`);
}
writeFileSync(join(OUT, 'index.html'), page);

const indexSize = statSync(join(OUT, 'index.html')).size;
import { readdirSync } from 'node:fs';
let files = 0, total = 0;
(function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else { files += 1; total += statSync(full).size; }
  }
})(OUT);

console.log(`构建完成：public/index.html ${indexSize} 字节（${mb(page)}）`);
console.log(`public 共 ${files} 个文件，${(total / 1024 / 1024).toFixed(2)} MB`);
console.log('vendor / licenses 已复制，.nojekyll 已写入');
