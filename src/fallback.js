// 轻量圣诞树回退：当 WebGL2 场景不可用或迟迟没有就绪时，用 Canvas 2D 画一棵粒子树，
// 并把照片继续挂在树上。整个文件保持 ES5 语法，兼容小米 / vivo 等内置浏览器的旧内核。
(function () {
  'use strict';
  var tree = document.querySelector('xmas-tree');
  if (!tree) return;

  var DB = 'xmas-tree';
  var PHOTOS = 'photos';
  var MUSIC = 'music';
  var GREETING = 'xmas-greeting';
  var PHOTO_LIMIT = 24;
  var GREETING_LIMIT = 30;
  var ua = navigator.userAgent || '';
  var wantsWebgl = /[?&]webgl=1(?:&|$)/.test(location.search || '');
  // 小米官方浏览器此前出现过 WebGL 初始化成功但画面不显示的问题，默认直接走轻量树。
  // 想在这类浏览器里强制尝试原 WebGL 树，可加 ?webgl=1。
  var force = /[?&](?:fallback|light)=1(?:&|$)/.test(location.search || '') ||
    (!wantsWebgl && /MiuiBrowser|XiaoMi\/MiuiBrowser/i.test(ua));

  // 强制轻量模式时主动让 WebGL2 拿不到上下文，走同一条降级路径。
  if (force) {
    try {
      var originalGetContext = HTMLCanvasElement.prototype.getContext;
      if (originalGetContext) {
        HTMLCanvasElement.prototype.getContext = function (type) {
          if (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl') return null;
          return originalGetContext.apply(this, arguments);
        };
      }
    } catch (e) {}
  }

  var active = false;
  var broken = false;
  var selfFallback = false;
  var layer = null;
  var canvas = null;
  var cardsEl = null;
  var ctx = null;
  var storedRecords = [];
  var photoUrls = {};
  var urls = [];
  var bound = [];
  var observer = null;
  var resizeTimer = 0;
  var toastTimer = 0;
  var errorTimer = 0;
  var lightbox = null;
  var raf = 0;
  var lastTime = 0;
  var clock = 0;
  var reduceMotion = false;
  var paletteColors = ['#ff6aa8', '#ffa25a', '#ffe8c8', '#dfb97a', '#ffd27a'];
  var scene = { W: 0, H: 0, narrow: false, cx: 0, top: 0, bottom: 0, radius: 100, points: [], snow: [], gifts: [], sprites: [], glow: null, dpr: 1 };

  var requestFrame = window.requestAnimationFrame ? function (fn) { return window.requestAnimationFrame(fn); } : function (fn) { return setTimeout(function () { fn(Date.now()); }, 33); };
  var cancelFrame = window.cancelAnimationFrame ? function (id) { window.cancelAnimationFrame(id); } : function (id) { clearTimeout(id); };

  function closest(node, selector) {
    if (!node) return null;
    if (node.closest) {
      try { return node.closest(selector); } catch (e) {}
    }
    while (node && node.nodeType === 1) {
      if (node.matches) {
        try { if (node.matches(selector)) return node; } catch (e) {}
      }
      node = node.parentNode;
    }
    return null;
  }

  function closestWithClass(node, name) {
    while (node && node.nodeType === 1) {
      var value = node.className;
      if (typeof value === 'string') {
        if ((' ' + value + ' ').indexOf(' ' + name + ' ') >= 0) return node;
      } else if (value && value.baseVal) {
        if ((' ' + value.baseVal + ' ').indexOf(' ' + name + ' ') >= 0) return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function actionOf(node) {
    var el = closest(node, '[data-action]');
    return el ? el.getAttribute('data-action') : null;
  }

  function recall(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function remember(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) {}
  }

  function tidyGreeting(text) {
    return typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, GREETING_LIMIT) : '';
  }

  function on(target, type, fn, options) {
    if (!target || !target.addEventListener) return;
    target.addEventListener(type, fn, options || false);
    bound.push({ target: target, type: type, fn: fn, options: options || false });
  }
  function unbindAll() {
    for (var i = bound.length - 1; i >= 0; i--) {
      var item = bound[i];
      try { item.target.removeEventListener(item.type, item.fn, item.options); } catch (e) {}
    }
    bound = [];
  }

  function toast(text) {
    var node = tree.querySelector('[data-toast]');
    if (!node) return;
    node.textContent = text;
    tree.setAttribute('data-notice', '');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastTimer = 0;
      tree.removeAttribute('data-notice');
    }, 3400);
  }

  function parseColor(value) {
    if (!value) return null;
    var text = String(value).replace(/^\s+|\s+$/g, '');
    var m = /^#([0-9a-f]{3})$/i.exec(text);
    if (m) {
      var h = m[1];
      return { r: parseInt(h.charAt(0) + h.charAt(0), 16), g: parseInt(h.charAt(1) + h.charAt(1), 16), b: parseInt(h.charAt(2) + h.charAt(2), 16) };
    }
    m = /^#([0-9a-f]{6})$/i.exec(text);
    if (m) {
      return { r: parseInt(m[1].slice(0, 2), 16), g: parseInt(m[1].slice(2, 4), 16), b: parseInt(m[1].slice(4, 6), 16) };
    }
    m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(text);
    if (m) return { r: parseInt(m[1], 10), g: parseInt(m[2], 10), b: parseInt(m[3], 10) };
    return null;
  }

  function makeSprite(color) {
    var c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    var x = c.getContext('2d');
    if (!x) return c;
    var rgb = parseColor(color) || { r: 255, g: 220, b: 180 };
    var g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,0.98)');
    g.addColorStop(0.18, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',1)');
    g.addColorStop(0.48, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.5)');
    g.addColorStop(0.78, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.12)');
    g.addColorStop(1, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 32, 32);
    return c;
  }

  function rebuildPalette() {
    var theme = tree.getAttribute('data-theme') || 'rose';
    var presets = {
      rose: ['#ff6aa8', '#ffa25a', '#ffe8c8', '#dfb97a', '#ffd27a'],
      pine: ['#37c281', '#ff8a4c', '#f5ecd8', '#e35a57', '#ffd27a'],
      frost: ['#79b8ff', '#c6e2ff', '#eef7ff', '#d8bd8a', '#ffd88a'],
      dream: ['#b08cff', '#ff8fd6', '#f4eaff', '#8fa8ff', '#ffd6a3'],
      champagne: ['#ffb65c', '#ffd58c', '#fff3dc', '#e8a04a', '#ffe2a0']
    };
    var p = presets[theme] || presets.rose;
    if (theme === 'custom') {
      var raw = tree.getAttribute('data-palette');
      if (raw) {
        var arr = raw.split(',');
        if (arr.length >= 4) {
          // 顺序：树、灯光、点缀、天空；灯光和点缀拿来点亮粒子，树的颜色留给树身。
          p = [arr[1] || arr[0], arr[2] || arr[1], arr[0] || '#ffe8c8', arr[2] || arr[1], arr[1] || '#ffd27a'];
        }
      }
    }
    paletteColors = p;
    scene.sprites = [makeSprite(p[0]), makeSprite(p[1]), makeSprite(p[2]), makeSprite(p[3]), makeSprite('#fff4dc'), makeSprite(p[4])];
    if (ctx) {
      var rgb = parseColor(p[1]) || { r: 255, g: 160, b: 100 };
      var glow = ctx.createRadialGradient(scene.cx, scene.bottom * 0.84, 2, scene.cx, scene.bottom * 0.84, Math.max(scene.W, scene.H) * 0.58);
      glow.addColorStop(0, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.16)');
      glow.addColorStop(0.55, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.045)');
      glow.addColorStop(1, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0)');
      scene.glow = glow;
    }
  }

  function makeGifts() {
    return [
      { x: -0.56, y: 0.02, w: 0.22, h: 0.14, rot: -0.08, ci: 0 },
      { x: -0.22, y: 0.06, w: 0.17, h: 0.12, rot: 0.05, ci: 2 },
      { x: 0.12, y: 0.04, w: 0.22, h: 0.15, rot: -0.04, ci: 0 },
      { x: 0.46, y: 0.07, w: 0.16, h: 0.11, rot: 0.08, ci: 2 },
      { x: 0.68, y: 0.02, w: 0.13, h: 0.10, rot: 0.02, ci: 0 }
    ];
  }

  function buildScene() {
    var W = scene.W;
    var H = scene.H;
    var narrow = W <= 640;
    var top = narrow ? Math.max(H * 0.27, 176) : H * 0.085;
    var bottom = narrow ? H * 0.745 : H * 0.80;
    if (H < 480) { top = H * 0.14; bottom = H * 0.76; }
    var cx = W * 0.5;
    var radius = Math.min(W * (narrow ? 0.36 : 0.20), (bottom - top) * 0.40);
    if (radius < 30) radius = 30;
    scene.narrow = narrow;
    scene.cx = cx;
    scene.top = top;
    scene.bottom = bottom;
    scene.radius = radius;

    var pts = [];
    var count = narrow ? 760 : 980;
    var i;
    for (i = 0; i < count; i++) {
      var p = Math.pow(Math.random(), 0.72);
      var f = 0.24 + 0.76 * Math.sqrt(Math.random());
      var kind = Math.random() < 0.86 ? 0 : 1;
      var ci;
      if (kind === 0) {
        var r = Math.random();
        ci = r < 0.40 ? 0 : r < 0.70 ? 1 : r < 0.88 ? 2 : r < 0.96 ? 4 : 3;
      } else {
        var r2 = Math.random();
        ci = r2 < 0.5 ? 2 : r2 < 0.78 ? 3 : r2 < 0.92 ? 0 : 1;
      }
      pts.push({
        p: p, f: f, ang: Math.random() * Math.PI * 2, kind: kind, ci: ci,
        size: kind ? (3.0 + Math.random() * 3.2) : (1.15 + Math.random() * 1.65),
        phase: Math.random() * Math.PI * 2, speed: 0.5 + Math.random() * 1.6
      });
    }
    for (i = 0; i < 150; i++) {
      var t = i / 149;
      pts.push({ p: 0.06 + t * 0.9, f: 1.015 + 0.02 * Math.sin(t * 50), ang: t * Math.PI * 10.5 + 0.8, kind: 2, ci: 4, size: 1.7 + Math.random() * 1.0, phase: t * 12, speed: 1.1 });
    }
    for (i = 0; i < 52; i++) {
      var pp = 0.08 + Math.random() * 0.88;
      pts.push({ p: pp, f: 0.88 + Math.random() * 0.14, ang: Math.random() * Math.PI * 2, kind: 1, ci: i % 7 === 0 ? 3 : (i % 3 === 0 ? 1 : 2), size: 2.8 + Math.random() * 2.8, phase: Math.random() * Math.PI * 2, speed: 0.7 + Math.random() * 0.8 });
    }
    scene.points = pts;

    var snow = [];
    for (i = 0; i < (narrow ? 42 : 64); i++) {
      snow.push({ x: Math.random() * W, y: Math.random() * H, s: 0.7 + Math.random() * 1.8, speed: 5 + Math.random() * 12, phase: Math.random() * Math.PI * 2 });
    }
    scene.snow = snow;
    scene.gifts = makeGifts();
  }

  function fillRoundRect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
    c.fill();
  }

  function drawSnow(t) {
    var f = scene.snow;
    var W = scene.W;
    var H = scene.H;
    var white = scene.sprites[4] || scene.sprites[2];
    if (!white) return;
    ctx.globalCompositeOperation = 'source-over';
    for (var i = 0; i < f.length; i++) {
      var flake = f[i];
      var y = (flake.y + t * flake.speed) % (H + 20);
      var x = flake.x + Math.sin(t * 0.5 + flake.phase) * 12;
      var size = flake.s * 4.6;
      ctx.globalAlpha = 0.2 + 0.14 * Math.abs(Math.sin(t * 0.8 + flake.phase));
      ctx.drawImage(white, x - size / 2, y - size / 2, size, size);
    }
  }

  function drawStar(t) {
    var x = scene.cx;
    var y = scene.top - Math.max(8, scene.radius * 0.06);
    var size = Math.max(10, scene.radius * 0.16);
    var pulse = 0.72 + 0.28 * Math.sin(t * 2.0);
    var white = scene.sprites[4] || scene.sprites[2];
    if (!white) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.55 * pulse;
    ctx.drawImage(white, x - size * 3, y - size * 3, size * 6, size * 6);
    ctx.globalAlpha = 0.9 * pulse;
    ctx.strokeStyle = 'rgba(255,244,214,0.95)';
    ctx.lineWidth = 1;
    var rays = [
      [0, -1, size * 2.3], [0, 1, size * 1.7], [-1, 0, size * 1.7], [1, 0, size * 1.7],
      [-0.7, -0.7, size * 0.9], [0.7, -0.7, size * 0.9], [-0.7, 0.7, size * 0.7], [0.7, 0.7, size * 0.7]
    ];
    ctx.beginPath();
    for (var i = 0; i < rays.length; i++) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + rays[i][0] * rays[i][2], y + rays[i][1] * rays[i][2]);
    }
    ctx.stroke();
    ctx.globalAlpha = pulse;
    ctx.drawImage(white, x - size * 0.55, y - size * 0.55, size * 1.1, size * 1.1);
  }

  function drawGifts() {
    var gifts = scene.gifts;
    if (!gifts) return;
    ctx.globalCompositeOperation = 'source-over';
    for (var i = 0; i < gifts.length; i++) {
      var g = gifts[i];
      var gw = g.w * scene.radius;
      var gh = g.h * scene.radius;
      var gx = scene.cx + g.x * scene.radius;
      var gy = scene.bottom + g.y * scene.radius;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(g.rot);
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      fillRoundRect(ctx, -gw / 2 - 1, -gh / 2 + 3, gw + 2, gh, Math.min(4, gh * 0.12));
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = g.ci === 0 ? paletteColors[2] : g.ci === 1 ? paletteColors[0] : paletteColors[3];
      fillRoundRect(ctx, -gw / 2, -gh / 2, gw, gh, Math.min(3, gh * 0.1));
      ctx.fillStyle = 'rgba(255,236,196,0.86)';
      ctx.fillRect(-gw * 0.07, -gh / 2, gw * 0.14, gh);
      ctx.fillRect(-gw / 2, -gh * 0.1, gw, gh * 0.16);
      ctx.fillStyle = 'rgba(255,246,220,0.92)';
      ctx.beginPath();
      ctx.arc(-gw * 0.1, -gh / 2, Math.max(2, gw * 0.06), 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(gw * 0.1, -gh / 2, Math.max(2, gw * 0.06), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawFrame(t) {
    if (!ctx) return;
    var W = scene.W;
    var H = scene.H;
    ctx.clearRect(0, 0, W, H);
    if (scene.glow) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = scene.glow;
      ctx.fillRect(0, 0, W, H);
    }
    drawSnow(t);
    ctx.globalCompositeOperation = 'lighter';
    var rot = t * 0.10 + Math.sin(t * 0.35) * 0.03;
    var pts = scene.points;
    var sprites = scene.sprites;
    var cx = scene.cx;
    var top = scene.top;
    var bottom = scene.bottom;
    var radius = scene.radius || 1;
    for (var i = 0; i < pts.length; i++) {
      var pt = pts[i];
      var R = radius * (0.04 + 0.96 * pt.p);
      var rad = R * pt.f;
      var ang = pt.ang + rot;
      var px = Math.cos(ang) * rad;
      var pz = Math.sin(ang) * rad;
      var x = cx + px;
      var y = top + (bottom - top) * pt.p - pz * 0.055;
      var depth = (pz / radius + 1) * 0.5;
      if (depth < 0) depth = 0;
      if (depth > 1) depth = 1;
      var den = 0.42 + 0.58 * depth;
      var sprite = sprites[pt.ci] || sprites[4];
      if (!sprite) continue;
      if (pt.kind === 0) {
        var twinkle = 0.62 + 0.38 * Math.sin(t * pt.speed * 2.1 + pt.phase);
        var a = den * (0.45 + 0.55 * twinkle);
        if (a < 0.08) continue;
        var sz = pt.size * (0.86 + 0.42 * depth);
        ctx.globalAlpha = a;
        ctx.drawImage(sprite, x - sz * 2, y - sz * 2, sz * 4, sz * 4);
      } else if (pt.kind === 1) {
        var tw = 0.75 + 0.25 * Math.sin(t * pt.speed * 1.4 + pt.phase);
        var sz2 = pt.size * (0.9 + 0.35 * depth);
        ctx.globalAlpha = (0.5 + 0.5 * depth) * 0.85 * tw;
        ctx.drawImage(sprite, x - sz2 * 2.4, y - sz2 * 2.4, sz2 * 4.8, sz2 * 4.8);
        ctx.globalAlpha = (0.45 + 0.55 * depth) * 0.9;
        ctx.fillStyle = 'rgba(255,250,235,0.92)';
        ctx.beginPath();
        ctx.arc(x, y, sz2 * 0.42, 0, Math.PI * 2);
        ctx.fill();
      } else {
        var sz3 = pt.size * (0.85 + 0.3 * depth);
        ctx.globalAlpha = (0.35 + 0.5 * depth) * (0.65 + 0.35 * Math.sin(t * 1.5 + pt.phase));
        ctx.drawImage(sprite, x - sz3 * 2, y - sz3 * 2, sz3 * 4, sz3 * 4);
      }
    }
    drawStar(t);
    drawGifts();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  function resizeCanvas() {
    if (!canvas) return;
    var w = window.innerWidth || document.documentElement.clientWidth || 360;
    var h = window.innerHeight || document.documentElement.clientHeight || 640;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    scene.W = w;
    scene.H = h;
    scene.dpr = dpr;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function startLoop() {
    if (raf) cancelFrame(raf);
    raf = 0;
    lastTime = 0;
    if (reduceMotion) {
      drawFrame(0);
      return;
    }
    var step = function (now) {
      raf = 0;
      if (!active) return;
      raf = requestFrame(step);
      if (document.hidden) return;
      if (lastTime && now - lastTime < 32) return;
      var dt = lastTime ? Math.min(0.06, (now - lastTime) / 1000) : 0.016;
      lastTime = now;
      clock += dt;
      drawFrame(clock);
    };
    raf = requestFrame(step);
  }

  function createLayer() {
    layer = document.createElement('div');
    layer.className = 'xmas-fallback-layer';
    layer.setAttribute('data-fallback-layer', '');
    canvas = document.createElement('canvas');
    canvas.className = 'xmas-fallback-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    cardsEl = document.createElement('div');
    cardsEl.className = 'xmas-fallback-cards';
    layer.appendChild(canvas);
    layer.appendChild(cardsEl);
    var frame = null;
    for (var i = 0; i < tree.children.length; i++) {
      var child = tree.children[i];
      if (child && child.className && typeof child.className === 'string' && (' ' + child.className + ' ').indexOf(' frame ') >= 0) { frame = child; break; }
    }
    if (frame && frame.parentNode) frame.parentNode.insertBefore(layer, frame.nextSibling);
    else tree.appendChild(layer);
  }

  function anchorSet(narrow) {
    if (narrow) {
      return [
        [15, 33, -8], [85, 32, 7], [9, 46, 5], [91, 45, -6],
        [17, 59, -4], [83, 58, 5], [31, 28, 4], [69, 27, -5],
        [12, 70, 3], [88, 69, -4], [33, 48, 3], [67, 47, -4]
      ];
    }
    return [
      [26, 30, -8], [74, 29, 7], [21, 45, 5], [79, 44, -6],
      [29, 59, -4], [71, 58, 4], [38, 21, 4], [62, 20, -5],
      [34, 48, 3], [66, 47, -4], [40, 62, 2], [60, 61, -3]
    ];
  }

  function revokeUrls() {
    for (var i = 0; i < urls.length; i++) {
      try { URL.revokeObjectURL(urls[i]); } catch (e) {}
    }
    urls = [];
    photoUrls = {};
  }

  function renderPhotos() {
    closeLightbox();
    revokeUrls();
    if (!cardsEl) return;
    while (cardsEl.firstChild) cardsEl.removeChild(cardsEl.firstChild);
    var images = [];
    var i;
    for (i = 0; i < storedRecords.length; i++) {
      var rec = storedRecords[i];
      if (rec && rec.blob && /^image\//.test(rec.blob.type || '')) images.push(rec);
    }
    var anchors = anchorSet(scene.narrow);
    for (i = 0; i < images.length && i < PHOTO_LIMIT; i++) {
      rec = images[i];
      var url;
      try { url = URL.createObjectURL(rec.blob); } catch (e) { continue; }
      var id = String(rec.id);
      photoUrls[id] = url;
      urls.push(url);
      var card = document.createElement('div');
      card.className = 'xmas-fallback-card';
      card.setAttribute('data-photo-id', id);
      var base = anchors[i % anchors.length];
      var round = Math.floor(i / anchors.length);
      var dx = round ? (base[0] < 50 ? 5 : -5) : 0;
      var dy = round ? 5 : 0;
      card.style.left = (base[0] + dx) + '%';
      card.style.top = (base[1] + dy) + '%';
      card.style.setProperty('--rot', (base[2] + (round ? (i % 2 ? 3 : -3) : 0)) + 'deg');
      card.style.setProperty('--scale', round ? '0.82' : '1');
      card.style.zIndex = String(2 + i);
      var photo = document.createElement('div');
      photo.className = 'xmas-fallback-photo';
      var img = document.createElement('img');
      img.alt = rec.caption || '挂在圣诞树上的照片';
      img.src = url;
      img.draggable = false;
      photo.appendChild(img);
      card.appendChild(photo);
      if (rec.caption) {
        var cap = document.createElement('p');
        cap.className = 'xmas-fallback-caption';
        cap.textContent = rec.caption;
        card.appendChild(cap);
      }
      var rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'xmas-fallback-remove';
      rm.setAttribute('aria-label', '取下这张照片');
      rm.title = '取下这张照片';
      rm.textContent = '×';
      card.appendChild(rm);
      cardsEl.appendChild(card);
    }
  }

  function findRecord(id) {
    for (var i = 0; i < storedRecords.length; i++) {
      if (String(storedRecords[i].id) === String(id)) return storedRecords[i];
    }
    return null;
  }

  function openLightbox(rec) {
    closeLightbox();
    var url = photoUrls[String(rec.id)];
    if (!url) return;
    lightbox = document.createElement('div');
    lightbox.className = 'xmas-fallback-lightbox';
    lightbox.setAttribute('role', 'dialog');
    lightbox.setAttribute('aria-label', '查看照片');
    var img = document.createElement('img');
    img.src = url;
    img.alt = rec.caption || '挂在圣诞树上的照片';
    var cap = document.createElement('p');
    cap.className = 'xmas-fallback-lightbox-caption';
    cap.textContent = rec.caption || '';
    if (!rec.caption) cap.style.display = 'none';
    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'xmas-fallback-lightbox-close';
    close.setAttribute('aria-label', '关闭');
    close.textContent = '×';
    lightbox.appendChild(img);
    lightbox.appendChild(cap);
    lightbox.appendChild(close);
    lightbox.addEventListener('click', function (event) {
      if (event) {
        if (event.preventDefault) event.preventDefault();
        if (event.stopPropagation) event.stopPropagation();
      }
      closeLightbox();
    }, false);
    document.body.appendChild(lightbox);
  }

  function closeLightbox() {
    if (lightbox && lightbox.parentNode) lightbox.parentNode.removeChild(lightbox);
    lightbox = null;
  }

  function openWriter() {
    if (!active) return;
    tree.setAttribute('data-writing', '');
    var input = tree.querySelector('[data-greeting-input]');
    if (input) {
      input.value = tidyGreeting(recall(GREETING));
      try { input.focus(); } catch (e) {}
    }
    var pops = tree.querySelectorAll('[popover]');
    for (var i = 0; i < pops.length; i++) {
      try {
        if (pops[i].matches && pops[i].matches(':popover-open') && pops[i].hidePopover) pops[i].hidePopover();
      } catch (e) {}
    }
  }
  function closeWriter() {
    tree.removeAttribute('data-writing');
    var input = tree.querySelector('[data-greeting-input]');
    if (input) { try { input.blur(); } catch (e) {} }
  }

  function readGreeting() {
    var g = tree.querySelector('[data-greeting]');
    if (!g) return;
    var text = tidyGreeting(recall(GREETING));
    g.textContent = text;
    g.hidden = !text;
  }

  function toggleClean() {
    if (!active) return;
    var open = !tree.hasAttribute('data-clean');
    if (open) tree.setAttribute('data-clean', ''); else tree.removeAttribute('data-clean');
    var buttons = tree.querySelectorAll('[data-action="clean"]');
    for (var i = 0; i < buttons.length; i++) buttons[i].setAttribute('aria-pressed', String(open));
  }

  function updateFullscreenButton() {
    var full = document.fullscreenElement || document.webkitFullscreenElement || null;
    var buttons = tree.querySelectorAll('[data-action="fullscreen"]');
    for (var i = 0; i < buttons.length; i++) buttons[i].setAttribute('aria-pressed', String(!!full));
  }

  function toggleFullscreen() {
    if (!active) return;
    var doc = document.documentElement;
    var full = document.fullscreenElement || document.webkitFullscreenElement || null;
    try {
      if (full) {
        var exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) {
          var p = exit.call(document);
          if (p && p.catch) p.catch(function () {});
        }
      } else {
        var request = doc.requestFullscreen || doc.webkitRequestFullscreen;
        if (!request) { toast('这个浏览器不支持全屏'); return; }
        var p2 = request.call(doc);
        if (p2 && p2.catch) p2.catch(function () { toast('这个浏览器不让全屏'); });
      }
    } catch (e) { toast('这个浏览器不支持全屏'); }
    setTimeout(updateFullscreenButton, 160);
  }

  function onDocumentKey(event) {
    if (event && event.key === 'Escape' && lightbox) {
      closeLightbox();
    }
  }

  function onTreeClick(event) {
    if (!active) return;
    var action = actionOf(event.target);
    if (action === 'upload') {
      var input = tree.querySelector('[data-upload-input]');
      if (input) {
        if (event.preventDefault) event.preventDefault();
        try { input.click(); } catch (e) {}
      }
      return;
    }
    if (action === 'fullscreen') {
      if (event.preventDefault) event.preventDefault();
      toggleFullscreen();
      return;
    }
    if (action === 'clean') {
      if (event.preventDefault) event.preventDefault();
      toggleClean();
      return;
    }
    if (action === 'greeting') {
      if (!window.__xmasGiftReady) openWriter();
      return;
    }
    if (action === 'greeting-done') {
      if (!window.__xmasGiftReady) closeWriter();
      return;
    }
    if (action === 'export' && !window.__xmasGiftReady) {
      toast('当前浏览器版本较低，换新版浏览器再导出');
    }
  }

  function onGreetingInput(event) {
    var text = tidyGreeting(event.target.value);
    remember(GREETING, text);
    var g = tree.querySelector('[data-greeting]');
    if (g) {
      g.textContent = text;
      g.hidden = !text;
      g.setAttribute('data-live', '');
    }
  }

  function onGreetingKey(event) {
    if (event.key === 'Enter' || event.key === 'Escape') {
      if (event.preventDefault) event.preventDefault();
      closeWriter();
    }
  }

  function onCardsClick(event) {
    if (!active) return;
    var target = event.target;
    var rm = closestWithClass(target, 'xmas-fallback-remove');
    if (rm) {
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      var card = closestWithClass(rm, 'xmas-fallback-card');
      if (card) removeRecord(card.getAttribute('data-photo-id'));
      return;
    }
    var card2 = closestWithClass(target, 'xmas-fallback-card');
    if (card2) {
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      var rec = findRecord(card2.getAttribute('data-photo-id'));
      if (rec) openLightbox(rec);
    }
  }

  function onResize() {
    if (!active) return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = 0;
      if (!active) return;
      resizeCanvas();
      if (!ctx) return;
      buildScene();
      rebuildPalette();
      closeLightbox();
      renderPhotos();
      if (reduceMotion) drawFrame(0);
      else if (!raf) startLoop();
    }, 180);
  }

  function bindEvents() {
    on(tree, 'click', onTreeClick, false);
    on(window, 'resize', onResize, false);
    on(window, 'orientationchange', onResize, false);
    on(document, 'fullscreenchange', updateFullscreenButton, false);
    on(document, 'webkitfullscreenchange', updateFullscreenButton, false);
    on(document, 'keydown', onDocumentKey, false);
    var upload = tree.querySelector('[data-upload-input]');
    if (upload) on(upload, 'change', onChangeUpload, false);
    var greetingInput = tree.querySelector('[data-greeting-input]');
    if (greetingInput) {
      on(greetingInput, 'input', onGreetingInput, false);
      on(greetingInput, 'keydown', onGreetingKey, false);
    }
    if (cardsEl) on(cardsEl, 'click', onCardsClick, false);
  }

  // ---------- 照片仓库（与 runtime.js / 原树共用 IndexedDB） ----------
  function openDB(done) {
    if (!window.indexedDB) return done(null);
    var request;
    try { request = window.indexedDB.open(DB, 2); } catch (e) { return done(null); }
    request.onupgradeneeded = function () {
      var db = request.result;
      try {
        if (!db.objectStoreNames.contains(PHOTOS)) db.createObjectStore(PHOTOS, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(MUSIC)) db.createObjectStore(MUSIC);
      } catch (e) {}
    };
    request.onsuccess = function () { done(request.result); };
    request.onerror = function () { done(null); };
  }

  function readStoredPhotos(done) {
    openDB(function (db) {
      if (!db) return done([]);
      var finished = false;
      function finish(records) {
        if (finished) return;
        finished = true;
        try { db.close(); } catch (e) {}
        done(records || []);
      }
      try {
        var store = db.transaction(PHOTOS, 'readonly').objectStore(PHOTOS);
        var request;
        if (store.getAll) {
          request = store.getAll();
          request.onsuccess = function () { finish(request.result || []); };
          request.onerror = function () { finish([]); };
        } else {
          var items = [];
          request = store.openCursor();
          request.onsuccess = function () {
            var cursor = request.result;
            if (cursor) { items.push(cursor.value); cursor.continue(); }
            else finish(items);
          };
          request.onerror = function () { finish([]); };
        }
      } catch (e) { finish([]); }
    });
  }

  function storePhotos(records, done) {
    openDB(function (db) {
      if (!db) return done(false);
      var finished = false;
      function finish(ok) {
        if (finished) return;
        finished = true;
        try { db.close(); } catch (e) {}
        done(ok);
      }
      try {
        var tx = db.transaction(PHOTOS, 'readwrite');
        var store = tx.objectStore(PHOTOS);
        for (var i = 0; i < records.length; i++) store.put(records[i]);
        tx.oncomplete = function () { finish(true); };
        tx.onerror = function () { finish(false); };
        tx.onabort = function () { finish(false); };
      } catch (e) { finish(false); }
    });
  }

  function deleteStoredPhoto(id, done) {
    openDB(function (db) {
      if (!db) return done(false);
      var finished = false;
      function finish(ok) {
        if (finished) return;
        finished = true;
        try { db.close(); } catch (e) {}
        done(ok);
      }
      try {
        var tx = db.transaction(PHOTOS, 'readwrite');
        tx.objectStore(PHOTOS).delete(id);
        tx.oncomplete = function () { finish(true); };
        tx.onerror = function () { finish(false); };
        tx.onabort = function () { finish(false); };
      } catch (e) { finish(false); }
    });
  }

  function refreshPhotos() {
    readStoredPhotos(function (records) {
      if (!active) return;
      records.sort(function (a, b) { return (a.added || 0) - (b.added || 0); });
      storedRecords = records;
      renderPhotos();
    });
  }

  function whenGiftReady(fn) {
    var promise = window.__xmasGiftReady;
    if (promise && typeof promise.then === 'function') {
      promise.then(fn, fn);
      return;
    }
    fn();
  }

  function dataURLtoBlob(data) {
    var parts = data.split(',');
    var bin = atob(parts[1]);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: 'image/jpeg' });
  }

  function prepareImage(file, done) {
    if (!file || !/^image\//.test(file.type || '')) return done(null);
    if (file.size <= 1.2 * 1024 * 1024) return done(file);
    var url;
    try { url = URL.createObjectURL(file); } catch (e) { return done(file); }
    var img = new Image();
    var finished = false;
    var timer = setTimeout(function () { finish(file); }, 15000);
    function finish(blob) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try { URL.revokeObjectURL(url); } catch (e) {}
      done(blob || null);
    }
    img.onload = function () {
      try {
        var iw = img.naturalWidth || img.width;
        var ih = img.naturalHeight || img.height;
        if (!iw || !ih) return finish(file);
        var max = 1600;
        var scale = Math.min(1, max / Math.max(iw, ih));
        var w = Math.max(1, Math.round(iw * scale));
        var h = Math.max(1, Math.round(ih * scale));
        var c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        var x = c.getContext('2d');
        if (!x) return finish(file);
        x.fillStyle = '#0b0a0d';
        x.fillRect(0, 0, w, h);
        x.drawImage(img, 0, 0, w, h);
        if (c.toBlob) {
          c.toBlob(function (blob) { finish(blob || file); }, 'image/jpeg', 0.86);
        } else {
          try { finish(dataURLtoBlob(c.toDataURL('image/jpeg', 0.86))); } catch (e) { finish(file); }
        }
      } catch (e) { finish(file); }
    };
    img.onerror = function () { finish(file); };
    img.src = url;
  }

  function newId() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function handleFiles(files) {
    var images = [];
    var i;
    for (i = 0; i < files.length; i++) {
      if (files[i] && /^image\//.test(files[i].type || '')) images.push(files[i]);
    }
    if (!images.length) {
      toast('轻量模式先支持照片，视频和音乐请换新版浏览器');
      return;
    }
    var room = PHOTO_LIMIT - storedRecords.length;
    if (room <= 0) {
      toast('最多挂 ' + PHOTO_LIMIT + ' 张照片');
      return;
    }
    var take = images.slice(0, room);
    var records = [];
    var failed = 0;
    var pending = take.length;
    toast('正在挂照片…');
    function doneOne() {
      pending -= 1;
      if (pending > 0) return;
      if (!records.length) {
        toast('照片读不出来，换一张试试');
        return;
      }
      storePhotos(records, function (ok) {
        if (!active) return;
        if (ok) {
          refreshPhotos();
        } else {
          storedRecords = storedRecords.concat(records);
          if (storedRecords.length > PHOTO_LIMIT) storedRecords = storedRecords.slice(0, PHOTO_LIMIT);
          renderPhotos();
        }
        var parts = [ok ? ('已挂上 ' + records.length + ' 张照片') : '照片挂上了，但浏览器没能保存'];
        if (failed) parts.push(failed + ' 张读不出来');
        if (images.length > take.length) parts.push('最多 ' + PHOTO_LIMIT + ' 张');
        toast(parts.join('，'));
      });
    }
    for (i = 0; i < take.length; i++) {
      (function (file, index) {
        prepareImage(file, function (blob) {
          if (!blob) { failed += 1; doneOne(); return; }
          records.push({ id: newId() + index, kind: 'photo', caption: '', added: Date.now() + index, blob: blob });
          doneOne();
        });
      })(take[i], i);
    }
  }

  function onChangeUpload(event) {
    var input = event.target;
    var files = [];
    if (input && input.files) {
      for (var i = 0; i < input.files.length; i++) files.push(input.files[i]);
    }
    try { input.value = ''; } catch (e) {}
    if (files.length) handleFiles(files);
  }

  function removeRecord(id) {
    deleteStoredPhoto(id, function (ok) {
      if (!active) return;
      if (ok) {
        refreshPhotos();
      } else {
        var next = [];
        for (var i = 0; i < storedRecords.length; i++) {
          if (String(storedRecords[i].id) !== String(id)) next.push(storedRecords[i]);
        }
        storedRecords = next;
        renderPhotos();
      }
      toast('照片已取下');
    });
  }

  // ---------- 激活与恢复 ----------
  function maybeAnnounce() {
    try {
      if (window.sessionStorage && sessionStorage.getItem('xmas-fallback-seen')) return;
      if (window.sessionStorage) sessionStorage.setItem('xmas-fallback-seen', '1');
    } catch (e) {}
    setTimeout(function () { if (active) toast('已切换到轻量圣诞树，点「上传」挂照片'); }, 500);
  }

  function activate(reason) {
    if (active || broken) return;
    active = true;
    selfFallback = false;
    if (!tree.hasAttribute('data-fallback')) {
      selfFallback = true;
      tree.setAttribute('data-fallback', '');
    }
    tree.setAttribute('data-fallback-tree', '');
    try {
      reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { reduceMotion = false; }
    createLayer();
    resizeCanvas();
    if (!ctx) {
      broken = true;
      active = false;
      tree.removeAttribute('data-fallback-tree');
      tree.removeAttribute('data-fallback-engine');
      if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
      layer = canvas = cardsEl = ctx = null;
      return;
    }
    buildScene();
    rebuildPalette();
    bindEvents();
    readGreeting();
    refreshPhotos();
    whenGiftReady(function () {
      setTimeout(function () {
        if (!active) return;
        readGreeting();
        refreshPhotos();
        rebuildPalette();
        if (reduceMotion) drawFrame(0);
      }, 80);
    });
    tree.setAttribute('data-fallback-engine', 'canvas2d');
    if (reduceMotion) drawFrame(0);
    else startLoop();
    if (reason !== 'forced') maybeAnnounce();
  }

  function deactivate() {
    if (!active) return;
    active = false;
    if (raf) { cancelFrame(raf); raf = 0; }
    if (resizeTimer) { clearTimeout(resizeTimer); resizeTimer = 0; }
    unbindAll();
    closeLightbox();
    revokeUrls();
    if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
    layer = null;
    canvas = null;
    cardsEl = null;
    ctx = null;
    storedRecords = [];
    tree.removeAttribute('data-fallback-tree');
    tree.removeAttribute('data-fallback-engine');
    if (selfFallback && tree.hasAttribute('data-fallback')) tree.removeAttribute('data-fallback');
    selfFallback = false;
  }

  function checkTree() {
    if (broken || active) return;
    if (document.readyState === 'loading') {
      setTimeout(checkTree, 500);
      return;
    }
    if (tree.hasAttribute('data-ready')) return;
    if (tree.hasAttribute('data-fallback')) { activate('fallback'); return; }
    activate('timeout');
  }

  function setupObserver() {
    if (!window.MutationObserver) return;
    observer = new MutationObserver(function (mutations) {
      var themeChanged = false;
      for (var i = 0; i < mutations.length; i++) {
        var name = mutations[i].attributeName;
        if (name === 'data-theme' || name === 'data-palette') themeChanged = true;
      }
      if (themeChanged && active) {
        rebuildPalette();
        if (reduceMotion) drawFrame(0);
      }
      var ready = tree.hasAttribute('data-ready');
      var failed = tree.hasAttribute('data-fallback');
      if (ready) {
        if (active && !force) deactivate();
      } else if (failed && !active && !broken) {
        activate('fallback');
      }
    });
    observer.observe(tree, { attributes: true, attributeFilter: ['data-ready', 'data-fallback', 'data-theme', 'data-palette'] });
  }

  function onGlobalError() {
    if (active || broken || tree.hasAttribute('data-ready') || tree.hasAttribute('data-fallback')) return;
    if (errorTimer) clearTimeout(errorTimer);
    errorTimer = setTimeout(function () {
      errorTimer = 0;
      if (active || broken || tree.hasAttribute('data-ready') || tree.hasAttribute('data-fallback')) return;
      activate('error');
    }, 2200);
  }

  function onRejection() {
    onGlobalError();
  }

  function afterReady(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { setTimeout(fn, 0); }, false);
    } else {
      setTimeout(fn, 0);
    }
  }

  function init() {
    try {
      reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { reduceMotion = false; }
    setupObserver();
    var glCanvas = tree.querySelector('[data-tree-canvas]');
    if (glCanvas && glCanvas.addEventListener) {
      glCanvas.addEventListener('webglcontextlost', function () {
        if (tree.hasAttribute('data-ready')) tree.removeAttribute('data-ready');
        if (!tree.hasAttribute('data-fallback')) tree.setAttribute('data-fallback', '');
        if (!active && !broken) {
          if (document.readyState === 'loading') afterReady(function () { if (!active && !broken) activate('lost'); });
          else activate('lost');
        }
      }, false);
    }
    window.addEventListener('error', onGlobalError, true);
    if (window.addEventListener) window.addEventListener('unhandledrejection', onRejection, false);
    setTimeout(checkTree, 9000);
    if (tree.hasAttribute('data-fallback') && !tree.hasAttribute('data-ready')) {
      afterReady(function () { if (!active && !broken && !tree.hasAttribute('data-ready')) activate('fallback'); });
    }
    if (force) {
      afterReady(function () {
        setTimeout(function () {
          if (!active && !broken) activate('forced');
        }, 900);
      });
    }
  }

  init();
})();
