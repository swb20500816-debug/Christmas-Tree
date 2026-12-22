/* 合并版交互层：信封衔接、散开/聚拢按钮、运行时加照片、祝福语/音乐/全屏/隐藏界面、提示 */
(function () {
  'use strict';
  var docEl = document.documentElement;
  var toastTimer = 0;

  function toast(message) {
    var el = document.getElementById('xmas-toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2800);
  }
  window.XmasToast = toast;

  /* ---------- 1. 信封与设置页衔接 ---------- */
  var env = document.getElementById('xmas-envelope');
  var skipRequested = false;
  var skipBtn = env && env.querySelector('[data-envelope-skip]');
  if (skipBtn) {
    skipBtn.addEventListener('click', function () { skipRequested = true; }, true);
  }
  document.addEventListener('xmas:envelope-closed', function () {
    docEl.classList.remove('xmas-envelope-locked');
    if (skipRequested) {
      skipRequested = false;
      if (window.__xmasStartWithoutSetup) window.__xmasStartWithoutSetup();
    } else if (window.__xmasShowSetup) {
      window.__xmasShowSetup();
    }
  });
  if (window.__xmasDemo) {
    if (env) { env.hidden = true; env.style.display = 'none'; }
    docEl.classList.remove('xmas-envelope-locked');
    docEl.classList.add('xmas-started');
  }
  window.addEventListener('load', function () {
    setTimeout(function () {
      if (env && !window.__xmasEnvelopeReady && !window.__xmasDemo && window.__xmasShowSetup) {
        window.__xmasShowSetup();
      }
    }, 1600);
  });

  /* ---------- 2. 散开 / 聚拢按钮 ---------- */
  var toggleBtn = document.getElementById('xmas-toggle');
  function syncMode(mode) {
    if (!toggleBtn) return;
    var m = mode || (window.__xmasGetMode ? window.__xmasGetMode() : 'TREE');
    toggleBtn.textContent = m === 'TREE' ? '✦ 散开' : '✦ 聚拢';
    toggleBtn.setAttribute('aria-label', m === 'TREE' ? '让圣诞树散开' : '让星光聚成圣诞树');
  }
  if (toggleBtn) {
    toggleBtn.addEventListener('click', function () {
      if (window.__xmasToggleMode) window.__xmasToggleMode();
      else toast('圣诞树还在加载，请稍等一下');
    });
  }
  window.addEventListener('xmas:mode', function (e) { syncMode(e.detail); });
  setTimeout(function () { syncMode(); }, 1400);

  /* ---------- 3. 更多菜单 ---------- */
  var moreBtn = document.getElementById('xmas-more');
  var menu = document.getElementById('xmas-menu');
  function syncCameraPreviewText() {
    var action = menu && menu.querySelector('[data-xmas-action="camera-preview"]');
    if (!action) return;
    action.textContent = docEl.classList.contains('xmas-cam-hidden') ? '显示摄像头预览' : '隐藏摄像头预览';
  }
  function syncMenuTexts() {
    if (!menu) return;
    syncCameraPreviewText();
    if (typeof syncCameraMenuItem === 'function') syncCameraMenuItem();
  }
  function setMenu(open) {
    if (!menu) return;
    menu.hidden = !open;
    if (moreBtn) moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  if (moreBtn && menu) {
    moreBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var willOpen = menu.hidden;
      if (willOpen) syncMenuTexts();
      setMenu(willOpen);
    });
    document.addEventListener('click', function (e) {
      if (menu.hidden) return;
      var t = e.target;
      if ((menu.contains && menu.contains(t)) || (moreBtn.contains && moreBtn.contains(t))) return;
      setMenu(false);
    });
  }

  /* ---------- 4. 文件：加照片 / 换音乐 ---------- */
  var photoInput = document.getElementById('live-photo-input');
  var photoBtn = document.getElementById('xmas-photo');
  var photoBusy = false;
  function photoMax() { return window.XMAS_MAX_PHOTOS || 20; }
  function photoCount() { return window.__xmasPhotoCount ? window.__xmasPhotoCount() : 0; }
  if (photoBtn && photoInput) {
    photoBtn.addEventListener('click', function () {
      if (photoBusy) { toast('正在处理上一批照片…'); return; }
      var max = photoMax();
      if (photoCount() >= max) { toast('最多挂 ' + max + ' 张照片'); return; }
      photoInput.click();
    });
    photoInput.addEventListener('change', function () {
      var files = photoInput.files ? Array.prototype.slice.call(photoInput.files) : [];
      photoInput.value = '';
      if (!files.length) return;
      var max = photoMax();
      var room = Math.max(0, max - photoCount());
      if (!room) { toast('最多挂 ' + max + ' 张照片'); return; }
      var picked = files.slice(0, room);
      photoBusy = true;
      toast('正在处理 ' + picked.length + ' 张照片…');
      (async function () {
        var prepared = [];
        for (var i = 0; i < picked.length; i++) {
          try {
            if (window.XmasPreparePhoto) prepared.push(await window.XmasPreparePhoto(picked[i]));
          } catch (err) { /* 跳过无法解码的图片 */ }
        }
        if (prepared.length && window.addPhotosToRunningScene) {
          window.addPhotosToRunningScene(prepared);
          toast('已挂上 ' + prepared.length + ' 张照片');
          syncMenuTexts();
        } else if (picked.length) {
          toast('这些图片无法读取，换几张试试');
        }
        if (files.length > picked.length) {
          setTimeout(function () { toast('最多挂 ' + max + ' 张照片'); }, 1600);
        }
        photoBusy = false;
      })();
    });
  }

  var musicInput = document.getElementById('live-music-input');
  if (musicInput) {
    musicInput.addEventListener('change', function () {
      var file = musicInput.files && musicInput.files[0];
      musicInput.value = '';
      if (!file) return;
      if (window.XmasSetMusic) {
        window.XmasSetMusic(file);
        toast('已切换为自定义音乐（单曲循环）');
      }
    });
  }

  /* ---------- 5. 编辑祝福语弹窗 ---------- */
  var modal = document.getElementById('xmas-modal');
  var greetingEdit = document.getElementById('xmas-greeting-edit');
  var mainTitle = document.getElementById('main-title');
  function openGreetingModal() {
    if (!modal || !greetingEdit) return;
    greetingEdit.value = (mainTitle && mainTitle.textContent.trim()) || 'Merry Christmas';
    modal.hidden = false;
    setTimeout(function () { greetingEdit.focus(); if (greetingEdit.select) greetingEdit.select(); }, 60);
  }
  function closeGreetingModal() {
    if (modal) modal.hidden = true;
  }
  function saveGreeting() {
    if (!greetingEdit) return;
    var value = (greetingEdit.value || '').trim().slice(0, 25);
    if (!value) value = 'Merry Christmas';
    if (mainTitle) mainTitle.textContent = value;
    if (window.XmasSaveGreeting) window.XmasSaveGreeting(value);
    closeGreetingModal();
    toast('祝福语已更新');
  }
  var editSave = document.getElementById('xmas-edit-save');
  var editCancel = document.getElementById('xmas-edit-cancel');
  if (editSave) editSave.addEventListener('click', saveGreeting);
  if (editCancel) editCancel.addEventListener('click', closeGreetingModal);
  if (modal) {
    modal.addEventListener('click', function (e) { if (e.target === modal) closeGreetingModal(); });
  }
  if (greetingEdit) {
    greetingEdit.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); saveGreeting(); }
    });
  }

  /* ---------- 6. 全屏 / 摄像头 / 隐藏界面 ---------- */
  function toggleFullscreen() {
    var active = document.fullscreenElement || document.webkitFullscreenElement;
    if (active) {
      var exit = document.exitFullscreen || document.webkitExitFullscreen || document.webkitCancelFullScreen;
      if (exit) { try { exit.call(document); } catch (e) {} }
      return;
    }
    var req = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
    if (!req) { toast('当前浏览器不支持网页全屏，可用「隐藏界面」'); return; }
    try {
      var p = req.call(docEl);
      if (p && p.catch) p.catch(function () { toast('当前浏览器不允许全屏'); });
    } catch (e) { toast('当前浏览器不支持网页全屏，可用「隐藏界面」'); }
  }
  function syncCameraMenuItem() {
    var cameraAction = menu && menu.querySelector('[data-xmas-action="camera"]');
    if (!cameraAction) return;
    var ready = window.__xmasCamReady ? window.__xmasCamReady() : false;
    cameraAction.textContent = ready ? '摄像头手势已开启' : '开启摄像头手势';
  }
  function enableCameraFromMenu() {
    if (window.__xmasCamReady && window.__xmasCamReady()) { toast('摄像头手势已开启'); return; }
    if (!window.__xmasEnableCamera) { toast('当前环境不支持摄像头'); return; }
    toast('正在请求摄像头权限…');
    window.__xmasEnableCamera().then(function () {
      var wrap = document.getElementById('webcam-wrapper');
      if (wrap) wrap.style.opacity = '0.65';
      syncCameraMenuItem();
      syncCameraPreviewText();
      toast('手势已开启：张手散开、握拳聚拢、捏合看照片');
    }).catch(function (err) {
      toast('未开启手势：' + (err && err.message ? err.message : '权限被拒绝'));
    });
  }
  function toggleCameraPreview() {
    if (!(window.__xmasCamReady && window.__xmasCamReady())) { toast('请先开启摄像头手势'); return; }
    var hidden = docEl.classList.toggle('xmas-cam-hidden');
    syncCameraPreviewText();
    toast(hidden ? '摄像头预览已隐藏，手势仍可识别' : '摄像头预览已显示');
  }
  function setUiHidden(hidden) {
    if (hidden) docEl.classList.add('xmas-ui-hidden');
    else docEl.classList.remove('xmas-ui-hidden');
    setMenu(false);
    closeGreetingModal();
  }
  var restoreBtn = document.getElementById('xmas-restore');
  if (restoreBtn) restoreBtn.addEventListener('click', function () { setUiHidden(false); });
  if (menu) {
    menu.addEventListener('click', function (e) {
      var actionEl = e.target && e.target.closest ? e.target.closest('[data-xmas-action]') : null;
      if (!actionEl) return;
      var action = actionEl.getAttribute('data-xmas-action');
      setMenu(false);
      if (action === 'edit-greeting') openGreetingModal();
      else if (action === 'music') { var mi = document.getElementById('live-music-input'); if (mi) mi.click(); }
      else if (action === 'music-default') {
        if (window.XmasUseDefaultMusic) {
          window.XmasUseDefaultMusic();
          toast('已恢复默认双曲循环');
        } else {
          toast('当前环境不支持切换音乐');
        }
      }
      else if (action === 'clear-memory') {
        if (window.confirm && !window.confirm('清除本机保存的照片和祝福语？当前画面不会改变，下次打开不再自动恢复。')) return;
        if (window.__xmasMemoryClear) {
          window.__xmasMemoryClear().then(function () { toast('已清除本机保存的照片和祝福语'); });
        } else {
          toast('当前环境不支持清除本机记录');
        }
      }
      else if (action === 'camera') enableCameraFromMenu();
      else if (action === 'camera-preview') toggleCameraPreview();
      else if (action === 'fullscreen') toggleFullscreen();
      else if (action === 'hide') setUiHidden(true);
    });
  }
  window.addEventListener('keydown', function (e) {
    if (e.defaultPrevented) return;
    var tag = (e.target && e.target.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
    if (e.key === 'Escape') {
      if (modal && !modal.hidden) closeGreetingModal();
      else if (menu && !menu.hidden) setMenu(false);
    }
    if (e.key === 'h' || e.key === 'H') {
      setUiHidden(!docEl.classList.contains('xmas-ui-hidden'));
    }
  });
})();
