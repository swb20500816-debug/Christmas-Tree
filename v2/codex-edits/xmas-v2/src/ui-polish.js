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
  var toggleBtn = doc.getElementById('xmas-toggle');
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
      insertBeforeAction('music-toggle', el('div', 'u-menu-sep'));
      insertBeforeAction('music-toggle', el('div', 'u-menu-label', '背景音乐'));
      insertBeforeAction('gesture-guide', el('div', 'u-menu-sep'));
      insertBeforeAction('gesture-guide', el('div', 'u-menu-label', '手势与显示'));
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
      var show = !menu.hidden && root.classList.contains('xmas-started');
      scrim.classList.toggle('show', show);
      if (!dock) return;
      if (show) setDockActive(moreBtn);
      else if (dockActive === moreBtn) setDockActive(toggleBtn);
    }
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(syncMenuScrim).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
      new MutationObserver(syncMenuScrim).observe(root, { attributes: true, attributeFilter: ['class'] });
    }
    syncMenuScrim();
  }

  /* ---------- 2. 弹窗：右上角关闭按钮 ---------- */
  [['xmas-modal', 'xmas-modal-title'], ['xmas-friend-modal', 'xmas-friend-title'], ['xmas-share-modal', 'xmas-share-title']].forEach(function (pair) {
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
          musicNote.appendChild(el('div', 'u-music-hint', '进入后自动循环播放，可在圣诞树界面「更多」中开启或关闭背景音乐。'));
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
  window.addEventListener('xmas:focuschange', function (e) {
    var detail = (e && e.detail) || {};
    window.XmasFocusHud(detail.index || 0, detail.total || 0, !!detail.visible);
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
    // 照片数量变化由场景在新增/恢复后派发事件，不再每 400ms 轮询。
    window.addEventListener('xmas:photoschange', syncPhotoBadge);
    window.addEventListener('xmas:mode', syncPhotoBadge);
  }

  /* ---------- 8. 底部操作栏：黄色选中胶囊滑动跟随 + 按压与状态动效 ---------- */
  var dock = doc.getElementById('xmas-dock');
  var dockIndicator = null;
  var dockActive = null;
  var dockPhotoResetTimer = 0;
  var dockBumpTimer = 0;
  var dockReduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function ensureDockIndicator() {
    if (!dock || dockIndicator) return;
    dockIndicator = el('span', 'u-dock-indicator');
    dockIndicator.setAttribute('aria-hidden', 'true');
    dock.insertBefore(dockIndicator, dock.firstChild);
  }
  function positionDockIndicator(btn) {
    if (!dock || !dockIndicator || !btn) return;
    var dockRect = dock.getBoundingClientRect();
    var btnRect = btn.getBoundingClientRect();
    if (btnRect.width <= 0 || dockRect.width <= 0) return;
    dockIndicator.style.width = btnRect.width + 'px';
    dockIndicator.style.transform = 'translateX(' + (btnRect.left - dockRect.left) + 'px)';
  }
  function refreshDockIndicator() {
    if (!dock || !dockIndicator) return;
    if (!dockActive || !dockActive.isConnected) dockActive = toggleBtn;
    positionDockIndicator(dockActive);
  }
  function setDockActive(btn, instant) {
    if (!dock || !btn) return;
    dockActive = btn;
    var btns = dock.querySelectorAll('.xmas-dock-btn');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i] === btn;
      btns[i].classList.toggle('is-dock-active', on);
      if (on) btns[i].setAttribute('aria-current', 'true');
      else btns[i].removeAttribute('aria-current');
    }
    ensureDockIndicator();
    if (instant && dockIndicator) {
      var prev = dockIndicator.style.transition;
      dockIndicator.style.transition = 'none';
      positionDockIndicator(btn);
      void dockIndicator.offsetWidth;
      dockIndicator.style.transition = prev;
    } else {
      positionDockIndicator(btn);
    }
  }
  function resetDockToToggle(delay) {
    clearTimeout(dockPhotoResetTimer);
    dockPhotoResetTimer = setTimeout(function () {
      if (dockActive === photoBtn && !(menu && !menu.hidden)) setDockActive(toggleBtn);
    }, delay);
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
    ensureDockIndicator();
    var dockBtns = dock.querySelectorAll('.xmas-dock-btn');
    for (var di = 0; di < dockBtns.length; di++) {
      (function (btn) {
        btn.addEventListener('pointerdown', function () {
          btn.classList.add('is-touched');
          clearTimeout(dockPhotoResetTimer);
          setDockActive(btn);
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (evt) {
          btn.addEventListener(evt, function () { btn.classList.remove('is-touched'); });
        });
      })(dockBtns[di]);
    }
    if (photoBtn) {
      photoBtn.addEventListener('click', function () {
        setDockActive(photoBtn);
        clearTimeout(dockPhotoResetTimer);
        dockPhotoResetTimer = setTimeout(function () {
          if (dockActive === photoBtn && !(menu && !menu.hidden)) setDockActive(toggleBtn);
        }, 1600);
      });
    }
    var livePhotoInput = doc.getElementById('live-photo-input');
    if (livePhotoInput) {
      livePhotoInput.addEventListener('change', function () {
        if (dockActive === photoBtn) resetDockToToggle(650);
      });
    }
    window.addEventListener('focus', function () {
      if (dockActive === photoBtn) resetDockToToggle(600);
    });
    window.addEventListener('resize', refreshDockIndicator);
    window.addEventListener('xmas:mode', refreshDockIndicator);
    window.addEventListener('xmas:shape', refreshDockIndicator);
    window.addEventListener('orientationchange', function () {
      refreshDockIndicator();
      setTimeout(refreshDockIndicator, 180);
      setTimeout(refreshDockIndicator, 480);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', refreshDockIndicator);
      window.visualViewport.addEventListener('scroll', refreshDockIndicator);
    }
    if (typeof ResizeObserver !== 'undefined') {
      try {
        var dockRO = new ResizeObserver(function () { refreshDockIndicator(); });
        dockRO.observe(dock);
        for (var ri = 0; ri < dockBtns.length; ri++) dockRO.observe(dockBtns[ri]);
      } catch (e) {}
    }
    if (doc.fonts && doc.fonts.ready && doc.fonts.ready.then) {
      doc.fonts.ready.then(function () { refreshDockIndicator(); });
    }
    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () {
        clearTimeout(dockPhotoResetTimer);
        setDockActive(toggleBtn);
      });
      var lastToggleText = (toggleBtn.textContent || '').trim();
      var syncToggleMotion = function () {
        var txt = (toggleBtn.textContent || '').replace(/^[\s✦]+/, '').trim();
        if (!txt || txt === lastToggleText) return;
        lastToggleText = txt;
        dock.setAttribute('data-dock-mode', txt === '聚拢' ? 'scatter' : 'tree');
        toggleBtn.classList.remove('u-icon-pop');
        void toggleBtn.offsetWidth;
        toggleBtn.classList.add('u-icon-pop');
        refreshDockIndicator();
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(refreshDockIndicator);
        bumpDock();
        setTimeout(function () { toggleBtn.classList.remove('u-icon-pop'); }, 620);
      };
      if (typeof MutationObserver !== 'undefined') {
        new MutationObserver(syncToggleMotion).observe(toggleBtn, { childList: true, characterData: true, subtree: true });
      }
    }
    setDockActive(toggleBtn, true);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { refreshDockIndicator(); });
    setTimeout(refreshDockIndicator, 400);
    setTimeout(refreshDockIndicator, 1600);
  }
})();
