/* ==========================================================================
   WorkBuddy UI/UX 体验优化增强脚本（ui-polish.js）
   依赖：ui-polish.css；在 v2.js 之后注入 </body> 前。
   纯增量：只新增元素/包装提示 API、监听现成事件，不替换任何带监听器的原按钮，
           不改动 3D 场景、核心流程、文案语义与许可声明。
   ========================================================================== */
(function () {
  'use strict';
  var doc = document;
  var root = doc.documentElement;
  var created = [];

  function el(tag, cls, text) {
    var node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function append(parent, node) {
    if (!parent || !node) return null;
    parent.appendChild(node);
    created.push(node);
    return node;
  }

  /* ---------- 0. 底部操作栏：去掉原文字里的装饰字符，统一由 CSS 图标呈现 ---------- */
  function cleanDockGlyph(btn, re) {
    if (!btn) return;
    function fix() {
      var first = btn.firstChild;
      if (first && first.nodeType === 3) {
        var next = first.nodeValue.replace(re, '');
        if (next !== first.nodeValue) first.nodeValue = next;
      } else if (btn.textContent) {
        btn.textContent = btn.textContent.replace(re, '');
      }
    }
    fix();
    // v2.js 切换「散开/聚拢」时会重写 textContent，这里持续去掉前导 ✦，避免与 CSS 图标重复
    if (btn.id === 'xmas-toggle' && typeof MutationObserver !== 'undefined') {
      var busy = false;
      new MutationObserver(function () {
        if (busy) return;
        busy = true;
        fix();
        busy = false;
      }).observe(btn, { childList: true, characterData: true, subtree: true });
    }
  }
  cleanDockGlyph(doc.getElementById('xmas-toggle'), /^[\s✦]+/);
  cleanDockGlyph(doc.getElementById('xmas-photo'), /^[\s＋+]+/);
  cleanDockGlyph(doc.getElementById('xmas-more'), /^[\s⋯…]+/);

  /* ---------- 1. 更多菜单：标题栏 / 分组 / 关闭 / 遮罩 ---------- */
  var moreBtn = doc.getElementById('xmas-more');
  var menu = doc.getElementById('xmas-menu');
  if (menu) {
    var firstBtn = menu.querySelector('button, a');
    if (firstBtn && !menu.querySelector('.u-menu-head')) {
      var head = el('div', 'u-menu-head');
      head.appendChild(el('span', 'u-menu-head-title', 'MORE'));
      var close = el('button', 'u-menu-close', '×');
      close.type = 'button';
      close.setAttribute('aria-label', '关闭菜单');
      close.addEventListener('click', function () {
        menu.hidden = true;
        if (moreBtn) moreBtn.setAttribute('aria-expanded', 'false');
      });
      head.appendChild(close);
      menu.insertBefore(head, firstBtn);
      created.push(head);

      function insertBeforeAction(action, node) {
        var target = menu.querySelector('[data-xmas-action="' + action + '"]');
        if (target && !target.previousElementSibling.classList.contains('u-menu-label') &&
            !target.previousElementSibling.classList.contains('u-menu-sep')) {
          menu.insertBefore(node, target);
          created.push(node);
        }
      }
      insertBeforeAction('edit-letter', el('div', 'u-menu-label u-menu-label--content', '内容与分享'));
      insertBeforeAction('music', el('div', 'u-menu-sep'));
      insertBeforeAction('music', el('div', 'u-menu-label', '背景音乐'));
      insertBeforeAction('camera', el('div', 'u-menu-sep'));
      insertBeforeAction('camera', el('div', 'u-menu-label', '手势与显示'));
      // 清除本机记录属于破坏性操作，单独沉底并加分隔线
      var clearBtn = menu.querySelector('[data-xmas-action="clear-memory"]');
      if (clearBtn) {
        var sep = el('div', 'u-menu-sep');
        menu.appendChild(clearBtn);
        menu.insertBefore(sep, clearBtn);
        created.push(sep);
      }
      if (root.classList.contains('xmas-fixed-profile')) {
        var cl = menu.querySelector('.u-menu-label--content');
        if (cl) cl.remove();
      }
    }
    var scrim = append(doc.body, el('div', '', ''));
    scrim.id = 'u-menu-scrim';
    scrim.setAttribute('aria-hidden', 'true');
    scrim.addEventListener('click', function () {
      menu.hidden = true;
      if (moreBtn) moreBtn.setAttribute('aria-expanded', 'false');
    });
    function syncMenuScrim() {
      scrim.classList.toggle('show', !menu.hidden && root.classList.contains('xmas-started'));
    }
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(syncMenuScrim).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
      new MutationObserver(syncMenuScrim).observe(root, { attributes: true, attributeFilter: ['class'] });
    }
    syncMenuScrim();
  }

  /* ---------- 2. 弹窗：右上角关闭按钮 ---------- */
  [['xmas-modal', 'xmas-modal-title'], ['xmas-friend-modal', 'xmas-friend-title']].forEach(function (pair) {
    var overlay = doc.getElementById(pair[0]);
    if (!overlay) return;
    var card = overlay.querySelector('.xmas-modal-card');
    if (!card || card.querySelector('.u-modal-close')) return;
    var x = el('button', 'u-modal-close', '×');
    x.type = 'button';
    x.setAttribute('aria-label', '关闭弹窗');
    x.addEventListener('click', function () { overlay.hidden = true; });
    card.insertBefore(x, card.firstChild);
    created.push(x);
  });

  /* ---------- 3. 设置页：字数统计 / 音乐卡片化 ---------- */
  var letterInput = doc.getElementById('letter-input');
  if (letterInput) {
    var meta = el('div', 'u-field-meta');
    letterInput.insertAdjacentElement('afterend', meta);
    created.push(meta);
    function syncLetterCount() {
      var n = (letterInput.value || '').trim().length;
      meta.textContent = n + ' / 800 字';
      meta.classList.toggle('is-full', n >= 800);
    }
    letterInput.addEventListener('input', syncLetterCount);
    syncLetterCount();
  }
  var startBtn = doc.getElementById('start-btn');
  var setupOptional = doc.querySelector('#setup-screen .setup-optional');
  if (startBtn && setupOptional && !doc.querySelector('.u-setup-footer')) {
    var footer = el('div', 'u-setup-footer');
    startBtn.parentNode.insertBefore(footer, startBtn);
    footer.appendChild(startBtn);
    footer.appendChild(setupOptional);
    created.push(footer);
  }
  var musicNote = doc.querySelector('#setup-screen .setup-music-note');
  if (musicNote && !musicNote.querySelector('.u-track')) {
    musicNote.textContent = '';
    musicNote.appendChild(el('div', 'u-track', '《Last Christmas》'));
    musicNote.appendChild(el('div', 'u-track', '《All I Want for Christmas Is You》'));
    musicNote.appendChild(el('div', 'u-music-hint', '进入后自动循环播放，可在圣诞树界面「更多」中更换自定义音频。'));
  }

  /* ---------- 4. 加载页：阶段进度 ---------- */
  var loader = doc.getElementById('system-loader');
  if (loader && !loader.querySelector('.u-loader-steps')) {
    var steps = append(loader, el('div', 'u-loader-steps'));
    ['点亮星光与灯串', '准备信件与照片', '开启圣诞乐章'].forEach(function (label, i) {
      var step = el('div', 'u-loader-step' + (i === 0 ? ' active' : ''), label);
      steps.appendChild(step);
    });
  }
  window.XmasLoaderStep = function (index, state) {
    var nodes = loader && loader.querySelectorAll('.u-loader-step');
    if (!nodes || !nodes[index]) return;
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].classList.remove('active', 'done');
      if (i < index) nodes[i].classList.add('done');
    }
    nodes[index].classList.add(state || 'active');
    if (state === 'done') for (var j = 0; j <= index; j++) nodes[j].classList.add('done');
  };
  window.addEventListener('xmas:intro-done', function () { window.XmasLoaderStep(2, 'done'); });

  /* ---------- 5. 轻提示：兼容包装 + 进度反馈 ---------- */
  var toastEl = doc.getElementById('xmas-toast');
  var baseToast = window.XmasToast;
  var toastTimer = 0;
  window.XmasToast = function (message, opts) {
    opts = opts || {};
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.remove('u-toast-progress', 'u-toast-error');
    toastEl.style.removeProperty('--u-progress');
    if (opts.progress != null) {
      toastEl.classList.add('u-toast-progress');
      toastEl.style.setProperty('--u-progress', Math.max(0, Math.min(1, opts.progress)));
    }
    if (opts.error) toastEl.classList.add('u-toast-error');
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, opts.duration || 2800);
    if (typeof opts.busy === 'boolean') root.classList.toggle('u-photo-busy', opts.busy);
    else if (/正在处理|正在请求|正在打开/.test(message)) root.classList.add('u-photo-busy');
    else root.classList.remove('u-photo-busy');
    return toastEl;
  };
  window.XmasProgress = function (progress, message) {
    return window.XmasToast(message || '正在处理照片…', { progress: progress, duration: 4000, busy: true });
  };

  /* ---------- 6. 照片聚焦 HUD ---------- */
  var hud = append(doc.body, el('div', '', ''));
  hud.id = 'u-focus-hud';
  hud.setAttribute('aria-live', 'polite');
  var hudIndex = el('span', 'u-focus-index', '照片聚焦');
  var hudTip = el('span', 'u-focus-tip', '轻触空白处返回 · 点击其他照片切换');
  hud.appendChild(hudIndex);
  hud.appendChild(hudTip);
  window.XmasFocusHud = function (index, total, visible) {
    hudIndex.textContent = (index && total) ? ('第 ' + index + ' / ' + total + ' 张') : '照片聚焦';
    hud.classList.toggle('show', visible !== false);
  };
  window.addEventListener('xmas:mode', function (e) {
    var isFocus = e && e.detail === 'FOCUS';
    var total = window.__xmasPhotoCount ? window.__xmasPhotoCount() : 0;
    window.XmasFocusHud(isFocus ? 1 : 0, total, isFocus);
  });

  /* ---------- 7. 照片数量角标 ---------- */
  var photoBtn = doc.getElementById('xmas-photo');
  var lastPhotoCount = null;
  function syncPhotoBadge() {
    if (!photoBtn) return;
    var count = 0, known = false;
    try {
      if (window.__xmasPhotoCount) { count = window.__xmasPhotoCount(); known = true; }
    } catch (e) {}
    if (!known) {
      var setupBtn = doc.getElementById('photo-btn');
      var m = setupBtn && /已选\s*(\d+)/.exec(setupBtn.textContent || '');
      if (m) { count = parseInt(m[1], 10) || 0; known = true; }
    }
    if (known || !photoBtn.hasAttribute('data-photo-count')) {
      photoBtn.setAttribute('data-photo-count', String(count));
    }
    if (known) {
      if (lastPhotoCount !== null && count !== lastPhotoCount) {
        bumpDock();
        photoBtn.classList.remove('u-badge-pop');
        void photoBtn.offsetWidth;
        photoBtn.classList.add('u-badge-pop');
        setTimeout(function () { photoBtn.classList.remove('u-badge-pop'); }, 460);
      }
      lastPhotoCount = count;
    }
  }
  if (photoBtn) {
    syncPhotoBadge();
    setInterval(syncPhotoBadge, 1200);
    window.addEventListener('xmas:mode', syncPhotoBadge);
  }

  /* ---------- 8. 底部操作栏：跟随手指/指针 + 按压与状态动效 ---------- */
  var dock = doc.getElementById('xmas-dock');
  var dockX = 0, dockY = 0, dockTargetX = 0, dockTargetY = 0, dockRaf = 0, dockBumpTimer = 0;
  var dockReduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function applyDockOffset() {
    if (!dock) return;
    dock.style.setProperty('--u-dock-x', dockX.toFixed(2) + 'px');
    dock.style.setProperty('--u-dock-y', dockY.toFixed(2) + 'px');
  }
  function stepDock() {
    dockX += (dockTargetX - dockX) * 0.18;
    dockY += (dockTargetY - dockY) * 0.18;
    if (Math.abs(dockTargetX - dockX) < 0.04 && Math.abs(dockTargetY - dockY) < 0.04) {
      dockX = dockTargetX;
      dockY = dockTargetY;
      applyDockOffset();
      dockRaf = 0;
      return;
    }
    applyDockOffset();
    dockRaf = window.requestAnimationFrame(stepDock);
  }
  function kickDock() {
    if (!dock || dockReduceMotion) return;
    if (!dockRaf) dockRaf = window.requestAnimationFrame(stepDock);
  }
  function aimDock(e) {
    if (!dock || dockReduceMotion || !e) return;
    var w = window.innerWidth || 390, h = window.innerHeight || 844;
    var nx = (e.clientX / w - 0.5) * 2, ny = (e.clientY / h - 0.5) * 2;
    dockTargetX = Math.max(-8, Math.min(8, nx * 8));
    dockTargetY = Math.max(-4.5, Math.min(4.5, ny * 4.5));
    kickDock();
  }
  function releaseDock() {
    if (!dock || dockReduceMotion) return;
    dockTargetX = 0;
    dockTargetY = 0;
    kickDock();
  }
  function bumpDock() {
    if (!dock) return;
    dock.classList.remove('u-dock-bump');
    void dock.offsetWidth;
    dock.classList.add('u-dock-bump');
    clearTimeout(dockBumpTimer);
    dockBumpTimer = setTimeout(function () { dock.classList.remove('u-dock-bump'); }, 720);
  }
  if (dock) {
    window.addEventListener('pointermove', aimDock, { passive: true });
    window.addEventListener('pointerdown', aimDock, { passive: true });
    window.addEventListener('pointerup', releaseDock, { passive: true });
    window.addEventListener('pointercancel', releaseDock, { passive: true });
    window.addEventListener('blur', releaseDock);
    doc.addEventListener('pointerleave', releaseDock, { passive: true });
    var dockBtns = dock.querySelectorAll('.xmas-dock-btn');
    for (var di = 0; di < dockBtns.length; di++) {
      (function (btn) {
        btn.addEventListener('pointerdown', function () { btn.classList.add('is-touched'); });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (evt) {
          btn.addEventListener(evt, function () { btn.classList.remove('is-touched'); });
        });
      })(dockBtns[di]);
    }
    var toggleBtn = doc.getElementById('xmas-toggle');
    if (toggleBtn) {
      var lastToggleText = (toggleBtn.textContent || '').trim();
      var syncToggleMotion = function () {
        var txt = (toggleBtn.textContent || '').replace(/^[\s✦]+/, '').trim();
        if (!txt || txt === lastToggleText) return;
        lastToggleText = txt;
        dock.setAttribute('data-dock-mode', txt === '聚拢' ? 'scatter' : 'tree');
        toggleBtn.classList.remove('u-icon-pop');
        void toggleBtn.offsetWidth;
        toggleBtn.classList.add('u-icon-pop');
        bumpDock();
        setTimeout(function () { toggleBtn.classList.remove('u-icon-pop'); }, 620);
      };
      if (typeof MutationObserver !== 'undefined') {
        new MutationObserver(syncToggleMotion).observe(toggleBtn, { childList: true, characterData: true, subtree: true });
      }
    }
  }
})();
