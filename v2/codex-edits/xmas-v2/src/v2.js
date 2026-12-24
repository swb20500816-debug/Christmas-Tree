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

  // 专属页 profile 文件缺失/格式错误时：不要再悄悄回退通用设置页，显示明确提示。
  window.XmasShowFriendError = function (slug) {
    var box = document.getElementById('xmas-profile-error');
    if (!box) return;
    var slugEl = document.getElementById('xmas-profile-error-slug');
    if (slugEl) slugEl.textContent = slug || '—';
    box.hidden = false;
    docEl.classList.add('xmas-profile-error-open');
    var env = document.getElementById('xmas-envelope');
    if (env) env.setAttribute('aria-hidden', 'true');
    var homeBtn = document.getElementById('xmas-profile-error-home');
    if (homeBtn) homeBtn.addEventListener('click', function () {
      window.location.href = new URL('./', window.location.href).href;
    }, { once: true });
    var retryBtn = document.getElementById('xmas-profile-error-retry');
    if (retryBtn) retryBtn.addEventListener('click', function () { window.location.reload(); }, { once: true });
  };

  /* ---------- 1. 信封结束后直接进入圣诞树（不再展示独立设置页） ---------- */
  var env = document.getElementById('xmas-envelope');
  document.addEventListener('xmas:envelope-closed', function () {
    docEl.classList.remove('xmas-envelope-locked');
    if (window.__xmasStartWithoutSetup) window.__xmasStartWithoutSetup();
  });
  if (window.__xmasDemo) {
    if (env) { env.hidden = true; env.style.display = 'none'; }
    docEl.classList.remove('xmas-envelope-locked');
    docEl.classList.add('xmas-started');
  }
  window.addEventListener('load', function () {
    setTimeout(function () {
      if (env && !window.__xmasEnvelopeReady && !window.__xmasDemo && window.__xmasStartWithoutSetup) {
        window.__xmasStartWithoutSetup();
      }
    }, 1600);
  });

  /* ---------- 2. 散开 / 聚拢按钮 ---------- */
  var toggleBtn = document.getElementById('xmas-toggle');
  function syncMode(mode) {
    if (!toggleBtn) return;
    var m = mode || (window.__xmasGetMode ? window.__xmasGetMode() : 'TREE');
    toggleBtn.textContent = m === 'TREE' ? '散开' : '聚拢';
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
  function syncQualityMenuText() {
    var action = menu && menu.querySelector('[data-xmas-action="quality"]');
    if (!action) return;
    var q = typeof window.XmasGetRenderQuality === 'function' ? window.XmasGetRenderQuality() : 'hd';
    action.textContent = '画质：' + (q === 'smooth' ? '流畅' : '高清');
  }
  function syncMenuTexts() {
    if (!menu) return;
    syncCameraPreviewText();
    syncMusicMenuText();
    syncQualityMenuText();
    syncMemoryRetryVisibility();
    if (typeof syncCameraMenuItem === 'function') syncCameraMenuItem();
  }
  function syncMemoryRetryVisibility() {
    var retry = document.getElementById('xmas-retry-memory');
    if (retry) retry.hidden = !window.__xmasMemorySaveError;
  }
  window.addEventListener('xmas:memory-save', syncMemoryRetryVisibility);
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
  setTimeout(function () { syncMenuTexts(); }, 1600);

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
        try {
          for (var i = 0; i < picked.length; i++) {
            try {
              if (window.XmasPreparePhoto) prepared.push(await window.XmasPreparePhoto(picked[i]));
            } catch (err) { /* 跳过无法解码的图片 */ }
            if (typeof window.XmasProgress === 'function') window.XmasProgress((i + 1) / picked.length, '正在处理照片 ' + (i + 1) + '/' + picked.length + '…');
          }
          var notify = window.XmasToast || toast;
          if (prepared.length && window.addPhotosToRunningScene) {
            window.addPhotosToRunningScene(prepared);
            notify('已挂上 ' + prepared.length + ' 张照片', { busy: false });
            syncMenuTexts();
          } else if (picked.length) {
            notify('这些图片无法读取，换几张试试', { error: true, busy: false });
          }
          if (files.length > picked.length) {
            setTimeout(function () { toast('最多挂 ' + max + ' 张照片'); }, 1600);
          }
        } finally {
          photoBusy = false;
        }
      })();
    });
  }

  /* ---------- 4.1 管理 / 删除当前树上的照片 ---------- */
  var photoManagerModal = document.getElementById('xmas-photo-manager-modal');
  var photoManagerList = document.getElementById('xmas-photo-manager-list');
  var photoManagerSummary = document.getElementById('xmas-photo-manager-summary');
  var photoManagerClose = document.getElementById('xmas-photo-manager-close');
  var photoManagerClear = document.getElementById('xmas-photo-manager-clear');
  function closePhotoManager() { if (photoManagerModal) photoManagerModal.hidden = true; }
  function renderPhotoManager() {
    if (!photoManagerList || !photoManagerSummary) return;
    var photos = window.__xmasGetPhotos ? window.__xmasGetPhotos(false) : [];
    photoManagerList.textContent = '';
    photoManagerSummary.textContent = photos.length
      ? '当前树上有 ' + photos.length + ' 张照片。删除后会同时从圣诞树和本机记忆中移除，不影响已经发布的专属页。'
      : '当前树上没有照片。';
    if (photoManagerClear) photoManagerClear.disabled = !photos.length;
    if (!photos.length) {
      var empty = document.createElement('div');
      empty.className = 'xmas-photo-manager-empty';
      empty.textContent = '没有可删除的照片';
      photoManagerList.appendChild(empty);
      return;
    }
    photos.forEach(function (photo, index) {
      var row = document.createElement('div');
      row.className = 'xmas-photo-manager-item';
      var thumb = document.createElement('div'); thumb.className = 'xmas-photo-manager-thumb';
      var img = document.createElement('img'); img.src = photo.src; img.alt = '照片 ' + (index + 1); img.draggable = false; thumb.appendChild(img);
      var meta = document.createElement('div'); meta.className = 'xmas-photo-manager-meta';
      var name = document.createElement('strong'); name.textContent = '照片 ' + (index + 1);
      var hint = document.createElement('small'); hint.textContent = '当前树上 · 本机保存';
      meta.appendChild(name); meta.appendChild(hint);
      var del = document.createElement('button'); del.type = 'button'; del.className = 'xmas-photo-manager-delete'; del.setAttribute('data-photo-delete-index', String(index)); del.setAttribute('aria-label', '删除照片 ' + (index + 1)); del.textContent = '删除';
      row.appendChild(thumb); row.appendChild(meta); row.appendChild(del);
      photoManagerList.appendChild(row);
    });
  }
  function openPhotoManager() {
    if (window.__xmasFriendProfile || !photoManagerModal) return;
    renderPhotoManager();
    photoManagerModal.hidden = false;
    setTimeout(function () { if (photoManagerClose) photoManagerClose.focus(); }, 60);
  }
  if (photoManagerList) {
    photoManagerList.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-photo-delete-index]') : null;
      if (!btn) return;
      var index = parseInt(btn.getAttribute('data-photo-delete-index'), 10);
      var removed = window.__xmasRemovePhotoAt ? window.__xmasRemovePhotoAt(index) : 0;
      if (!removed) return;
      renderPhotoManager();
      var notify = window.XmasToast || toast;
      notify(photoCount() ? '已删除这张照片，还剩 ' + photoCount() + ' 张' : '已删除最后一张照片', { busy: false });
    });
  }
  if (photoManagerClose) photoManagerClose.addEventListener('click', closePhotoManager);
  if (photoManagerModal) photoManagerModal.addEventListener('click', function (e) { if (e.target === photoManagerModal) closePhotoManager(); });
  if (photoManagerClear) {
    photoManagerClear.addEventListener('click', function () {
      if (!photoCount()) return;
      if (window.confirm && !window.confirm('删除当前树上的全部照片？信件会保留，已经发布的专属页不会改变。')) return;
      var removed = window.__xmasRemoveAllPhotos ? window.__xmasRemoveAllPhotos() : 0;
      renderPhotoManager();
      var notify = window.XmasToast || toast;
      if (removed) notify('已删除全部 ' + removed + ' 张照片，信件已保留', { busy: false });
    });
  }

  /* ---------- 5. 编辑信件祝福语 / 朋友专属页弹窗 ---------- */
  var modal = document.getElementById('xmas-modal');
  var letterEdit = document.getElementById('xmas-letter-edit');
  function openLetterModal() {
    if (window.__xmasFriendProfile) return;
    if (!modal || !letterEdit) return;
    var current = window.XmasGetLetter ? window.XmasGetLetter() : '';
    letterEdit.value = current;
    modal.hidden = false;
    setTimeout(function () { letterEdit.focus(); try { letterEdit.setSelectionRange(letterEdit.value.length, letterEdit.value.length); } catch (e) {} }, 60);
  }
  function closeLetterModal() {
    if (modal) modal.hidden = true;
  }
  function saveLetter() {
    if (!letterEdit) return;
    var value = (letterEdit.value || '').trim().slice(0, 800);
    if (!value) { toast('信纸正文不能为空'); return; }
    if (window.XmasSaveLetter) window.XmasSaveLetter(value);
    closeLetterModal();
    toast('信件祝福语已更新');
  }
  var editSave = document.getElementById('xmas-edit-save');
  var editCancel = document.getElementById('xmas-edit-cancel');
  if (editSave) editSave.addEventListener('click', saveLetter);
  if (editCancel) editCancel.addEventListener('click', closeLetterModal);
  if (modal) {
    modal.addEventListener('click', function (e) { if (e.target === modal) closeLetterModal(); });
  }
  if (letterEdit) {
    letterEdit.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveLetter(); }
    });
  }

  // 朋友专属页：把当前信件和照片导出成 <slug>.json；链接为 ?to=<slug>。
  var friendModal = document.getElementById('xmas-friend-modal');
  var friendSlug = document.getElementById('xmas-friend-slug');
  var friendLetter = document.getElementById('xmas-friend-letter');
  var friendNote = document.getElementById('xmas-friend-photos-note');
  var friendExportBtn = document.getElementById('xmas-friend-export');
  var friendPublishBtn = document.getElementById('xmas-friend-publish');
  var friendCancelBtn = document.getElementById('xmas-friend-cancel');
  var friendFormView = document.getElementById('xmas-friend-form-view');
  var friendSuccessView = document.getElementById('xmas-friend-success-view');
  var friendFinalLink = document.getElementById('xmas-friend-final-link');
  var friendSuccessCopy = document.getElementById('xmas-friend-success-copy');
  var friendSuccessNfc = document.getElementById('xmas-friend-success-nfc');
  var friendModalTitle = document.getElementById('xmas-friend-title');
  var FRIEND_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
  var FRIEND_COMPLETED_KEY = 'xmas-codex-v1:friend-completed';
  var LEGACY_FRIEND_COMPLETED_KEY = 'xmas-v2-friend-completed-v1';
  function readCompletedFriendRecord() {
    try {
      var raw = localStorage.getItem(FRIEND_COMPLETED_KEY);
      if (raw === null) {
        raw = localStorage.getItem(LEGACY_FRIEND_COMPLETED_KEY);
        if (raw !== null) localStorage.setItem(FRIEND_COMPLETED_KEY, raw);
      }
      var stored = JSON.parse(raw || 'null');
      if (!stored || !FRIEND_SLUG_RE.test(String(stored.slug || ''))) return null;
      // v1 只有 slug/时间，无法判断内容是否已被清除或改写；一次性废弃，避免旧链接一直锁住制作入口。
      if (stored.version !== 2) {
        localStorage.setItem(FRIEND_COMPLETED_KEY, '');
        return null;
      }
      var publishedAt = Date.parse(stored.publishedAt || '');
      if (!isFinite(publishedAt) || Date.now() - publishedAt > 365 * 86400000) {
        localStorage.setItem(FRIEND_COMPLETED_KEY, '');
        return null;
      }
      return { slug: stored.slug, publishedAt: stored.publishedAt };
    } catch (e) { return null; }
  }
  function rememberCompletedFriend(slug) {
    try { localStorage.setItem(FRIEND_COMPLETED_KEY, JSON.stringify({ version: 2, slug: slug, publishedAt: new Date().toISOString() })); } catch (e) {}
  }
  function forgetCompletedFriend() {
    try { localStorage.setItem(FRIEND_COMPLETED_KEY, ''); } catch (e) {}
  }
  var completedFriendRecord = readCompletedFriendRecord();
  var publishedSlug = completedFriendRecord ? completedFriendRecord.slug : '';
  function profileApiBase() {
    var override = window.XMAS_PROFILE_API_OVERRIDE;
    if (typeof override === 'string') return override.replace(/\/+$/, '');
    var meta = document.querySelector('meta[name="xmas-profile-api"]');
    return meta ? String(meta.getAttribute('content') || '').replace(/\/+$/, '') : '';
  }
  function friendSlugValue() {
    return (friendSlug && friendSlug.value ? friendSlug.value : '').trim();
  }
  function friendLinkUrl() {
    var slug = friendSlugValue();
    if (!FRIEND_SLUG_RE.test(slug)) return '';
    return new URL('./?to=' + encodeURIComponent(slug), location.href).href;
  }
  function updateFriendLinkPreview() {
    var url = friendLinkUrl();
    if (publishedSlug && friendSlugValue() !== publishedSlug) {
      publishedSlug = '';
      forgetCompletedFriend();
    }
    return url;
  }
  if (friendSlug) friendSlug.addEventListener('input', updateFriendLinkPreview);
  function defaultFriendSlug() {
    var d = new Date();
    var mm = String(d.getMonth() + 1);
    var dd = String(d.getDate());
    if (mm.length < 2) mm = '0' + mm;
    if (dd.length < 2) dd = '0' + dd;
    return 'friend-' + String(d.getFullYear()).slice(2) + mm + dd + '-' + Math.random().toString(36).slice(2, 6);
  }
  function showFriendFormView() {
    if (friendFormView) friendFormView.hidden = false;
    if (friendSuccessView) friendSuccessView.hidden = true;
    if (friendModalTitle) friendModalTitle.textContent = '制作朋友专属页';
  }
  function showFriendSuccessView(slug) {
    publishedSlug = slug || friendSlugValue();
    rememberCompletedFriend(publishedSlug);
    var url = friendLinkUrl();
    if (friendFinalLink) friendFinalLink.textContent = url || '—';
    if (friendFormView) friendFormView.hidden = true;
    if (friendSuccessView) friendSuccessView.hidden = false;
    if (friendModalTitle) friendModalTitle.textContent = '朋友专属页已制作完成';
  }
  window.addEventListener('xmas:memory-cleared', function () {
    // 清除本机内容代表准备重新制作：旧完成记录和旧标识必须一并失效，避免再次给出上一个链接。
    publishedSlug = '';
    forgetCompletedFriend();
    if (friendSlug) friendSlug.value = '';
    if (friendFinalLink) friendFinalLink.textContent = '—';
    showFriendFormView();
  });
  function openFriendModal() {
    if (window.__xmasFriendProfile) return;
    if (!friendModal) return;
    if (friendSlug && !friendSlug.value) friendSlug.value = publishedSlug || defaultFriendSlug();
    if (friendLetter) {
      var current = window.XmasGetLetter ? window.XmasGetLetter() : '';
      friendLetter.value = current;
    }
    if (friendNote) {
      var n = window.__xmasPhotoCount ? window.__xmasPhotoCount() : 0;
      friendNote.textContent = n
      ? '将使用当前树上的 ' + n + ' 张照片（已自动压缩）。'
        : '当前树上没有照片：可以只导出文字信件；想要带照片的专属页，请先关闭本窗，点底部「＋ 照片」挂好照片后再导出。';
    }
    updateFriendLinkPreview();
    var completed = !!(publishedSlug && friendSlugValue() === publishedSlug && friendSuccessView);
    if (completed) showFriendSuccessView(publishedSlug);
    else showFriendFormView();
    friendModal.hidden = false;
    setTimeout(function () {
      if (completed && friendSuccessCopy) friendSuccessCopy.focus();
      else if (friendSlug) friendSlug.focus();
    }, 60);
  }
  function closeFriendModal() {
    if (friendModal) friendModal.hidden = true;
  }
  async function exportFriendProfile() {
    if (!friendModal) return;
    var slug = friendSlugValue();
    if (!FRIEND_SLUG_RE.test(slug)) {
      toast('专属标识只能用英文、数字、短横线，且以英文或数字开头');
      return;
    }
    var letter = (friendLetter && friendLetter.value ? friendLetter.value : '').trim().slice(0, 800);
    if (!letter) { toast('请先填写信纸正文'); return; }
    try {
      var photos = window.XmasPhotosForTransfer ? await window.XmasPhotosForTransfer() : [];
      var data = { slug: slug, letter: letter, photos: photos, createdAt: new Date().toISOString() };
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = slug + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
      updateFriendLinkPreview();
      toast('已导出 ' + slug + '.json 备份；发布专属页请点「发布并生成链接」');
    } catch (err) {
      toast('导出失败：照片编码未完成，请重试或减少照片数量');
    }
  }
  if (friendExportBtn) friendExportBtn.addEventListener('click', exportFriendProfile);
  async function publishFriendProfile() {
    if (!friendModal) return;
    var apiBase = profileApiBase();
    if (!apiBase) {
      toast('发布服务还未配置，请先使用「导出 JSON 备份」');
      return;
    }
    var slug = friendSlugValue();
    if (!FRIEND_SLUG_RE.test(slug)) {
      toast('专属标识只能用英文、数字、短横线，且以英文或数字开头');
      return;
    }
    var letter = (friendLetter && friendLetter.value ? friendLetter.value : '').trim().slice(0, 800);
    if (!letter) { toast('请先填写信纸正文'); return; }
    var originalText = friendPublishBtn ? friendPublishBtn.textContent : '发布并生成链接';
    if (friendPublishBtn) { friendPublishBtn.disabled = true; friendPublishBtn.textContent = '正在准备照片…'; }
    function restore() {
      if (friendPublishBtn) { friendPublishBtn.disabled = false; friendPublishBtn.textContent = originalText || '发布并生成链接'; }
    }
    var notify = window.XmasToast || toast;
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timeoutMs = Number(window.__xmasPublishTimeoutMs) > 0 ? Number(window.__xmasPublishTimeoutMs) : 45000;
    var timer = 0, timedOut = false;
    try {
      var photos = window.XmasPhotosForTransfer ? await window.XmasPhotosForTransfer() : [];
      var payload = JSON.stringify({ slug: slug, letter: letter, photos: photos });
      var bytes = typeof TextEncoder === 'function' ? new TextEncoder().encode(payload).length : new Blob([payload]).size;
      if (bytes > 5500000) {
        notify('内容约 ' + (bytes / 1000000).toFixed(1) + ' MB，超过 5.5 MB 发布上限；请减少照片或换更小的图片', { error: true, duration: 5200 });
        return;
      }
      if (friendPublishBtn) friendPublishBtn.textContent = '正在发布…';
      timer = setTimeout(function () { timedOut = true; if (controller) controller.abort(); }, timeoutMs);
      var res = await fetch(apiBase + '/api/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        signal: controller ? controller.signal : undefined
      });
      var data = await res.json().catch(function () { return null; });
      if (res.ok && data && data.ok) {
        showFriendSuccessView(slug);
        notify('专属页已制作完成，可复制链接或写入 NFC');
        return;
      }
      var msg = data && data.message ? data.message : '';
      if (res.status === 409) notify(msg || '这个专属标识已经被使用，请换一个标识再发布', { error: true });
      else if (res.status === 413) notify(msg || '照片或内容过大，请减少照片数量或换小一点的图片', { error: true, duration: 4200 });
      else if (res.status === 400) notify(msg || '请检查专属标识和信件正文', { error: true });
      else if (res.status === 503) notify(msg || '发布空间已满，暂时无法发布新内容', { error: true });
      else notify(msg || ('发布失败（HTTP ' + res.status + '），请稍后重试或先导出 JSON 备份'), { error: true, duration: 4200 });
    } catch (err) {
      if (timedOut || err && err.name === 'AbortError') {
        notify('发布超时，可能是网络较慢；请重试或先导出 JSON 备份', { error: true, duration: 4500 });
      } else {
        notify('发布失败，请检查网络后重试，或先导出 JSON 备份', { error: true, duration: 4200 });
      }
    } finally {
      clearTimeout(timer);
      restore();
    }
  }
  if (friendPublishBtn) friendPublishBtn.addEventListener('click', publishFriendProfile);
  if (friendCancelBtn) friendCancelBtn.addEventListener('click', closeFriendModal);
  if (friendModal) {
    friendModal.addEventListener('click', function (e) { if (e.target === friendModal) closeFriendModal(); });
  }
  if (friendSuccessCopy) {
    friendSuccessCopy.addEventListener('click', function () {
      var link = friendLinkUrl();
      if (!link) { toast('专属标识只能用英文、数字、短横线，且以英文或数字开头'); return; }
      copyLink(link, '朋友专属链接已复制');
    });
  }
  function legacyCopyLink(link) {
    try {
      var input = document.createElement('textarea');
      input.value = link;
      input.setAttribute('readonly', '');
      input.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(input);
      input.focus(); input.select(); input.setSelectionRange(0, input.value.length);
      var ok = document.execCommand && document.execCommand('copy');
      input.remove();
      return !!ok;
    } catch (e) { return false; }
  }
  function copyLink(link, okMessage) {
    var done = function () { toast(okMessage); };
    var fallback = function () {
      if (legacyCopyLink(link)) done();
      else toast('复制失败，请长按链接手动复制');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(done).catch(fallback);
    } else fallback();
  }
  function writeNfcLink(url, btn) {
    if (!url) { toast('请先填写有效的专属标识'); return; }
    if (typeof window.NDEFReader === 'undefined' || !window.isSecureContext) {
      toast('当前浏览器不支持网页写入 NFC：请用安卓 Chrome / Edge 打开，或复制链接后用手机 NFC 工具写入');
      return;
    }
    var originalText = btn ? btn.textContent : '写入 NFC';
    if (btn) { btn.disabled = true; btn.textContent = '请碰一碰…'; }
    function restore() {
      if (btn) { btn.disabled = false; btn.textContent = originalText || '写入 NFC'; }
    }
    function fail(e) {
      var name = e && e.name ? e.name : '';
      if (name === 'NotAllowedError') toast('未获得 NFC 权限，请允许后重试');
      else if (name === 'NotSupportedError') toast('当前设备或浏览器不支持 NFC 写入');
      else if (name === 'NetworkError' || name === 'NotFoundError') toast('未检测到 NFC 标签，请把标签靠近手机后再试');
      else if (name === 'AbortError') toast('NFC 写入已取消');
      else toast('写入 NFC 失败：' + (e && e.message ? e.message : '请重试'));
      restore();
    }
    try {
      var ndef = new window.NDEFReader();
      Promise.resolve(ndef.write({ records: [{ recordType: 'url', data: url }] })).then(function () {
        toast('已写入 NFC 标签，请用手机碰一碰测试');
        restore();
      }).catch(fail);
    } catch (e) {
      toast('当前环境无法写入 NFC：' + (e && e.message ? e.message : '请重试'));
      restore();
    }
  }
  if (friendSuccessNfc) friendSuccessNfc.addEventListener('click', function () {
    writeNfcLink(friendLinkUrl(), friendSuccessNfc);
  });

  // 直接分享给朋友：生成一个通用页面入口 HTML，可在微信里作为文件发给好友。
  var shareModal = document.getElementById('xmas-share-modal');
  var shareCancelBtn = document.getElementById('xmas-share-cancel');
  var shareSaveBtn = document.getElementById('xmas-share-save');
  var shareCopyBtn = document.getElementById('xmas-share-copy');
  var shareUrlEl = document.getElementById('xmas-share-url');
  var shareWechatBtn = document.getElementById('xmas-share-wechat');
  var SHARE_FILE_NAME = '圣诞树.html';
  function sharePageUrl() {
    return new URL('./', location.href).href;
  }
  function buildShareHtml() {
    var url = sharePageUrl();
    var attr = url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return [
      '<!doctype html>',
      '<html lang="zh-CN">',
      '<head>',
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
      '<meta http-equiv="refresh" content="0;url=' + attr + '">',
      '<title>圣诞树 · 点开进入</title>',
      '</head>',
      '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:radial-gradient(120% 90% at 50% 10%,#2a1a0b 0%,#0d0804 55%,#050302 100%);color:#f8ecd6;font:15px/1.7 system-ui,-apple-system,PingFang SC,Microsoft YaHei,sans-serif">',
      '<main style="width:min(420px,100%);box-sizing:border-box;padding:28px 22px 24px;text-align:center;border:1px solid rgba(240,194,122,.34);border-radius:22px;background:linear-gradient(160deg,rgba(40,27,15,.94),rgba(12,8,5,.96));box-shadow:0 24px 70px rgba(0,0,0,.6)">',
      '<div style="font-size:30px;line-height:1;color:#f0c27a;margin-bottom:12px" aria-hidden="true">✦</div>',
      '<h1 style="margin:0 0 8px;font:500 22px/1.4 Georgia,SimSun,serif;letter-spacing:.04em;color:#f6d9a4">你的圣诞树已经准备好了</h1>',
      '<p style="margin:0 0 14px;color:#cdbb9f;font-size:13px">正在为你打开通用圣诞树页面…</p>',
      '<a id="xmas-open" href="' + attr + '" style="display:inline-block;margin:8px 0 16px;padding:12px 28px;border-radius:999px;background:linear-gradient(135deg,#fae0b0,#f0c27a 55%,#e0a85c);color:#2a1708;font-weight:700;text-decoration:none;box-shadow:0 8px 24px rgba(240,194,122,.25)">打开圣诞树</a>',
      '<p style="margin:0;font-size:12px;line-height:1.7;color:#a8967c">如果没有自动跳转，请点上面的按钮。<br>在微信里若只显示预览，请点右上角「···」→「用其他应用打开」。</p>',
      '</main>',
      '</body>',
      '</html>'
    ].join('\n');
  }
  function saveShareFile() {
    var html = buildShareHtml();
    var blob = new Blob([String.fromCharCode(0xFEFF), html], { type: 'text/html;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = SHARE_FILE_NAME;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
  }
  function openShareModal() {
    if (window.__xmasFriendProfile) return;
    if (!shareModal) return;
    if (shareUrlEl) shareUrlEl.textContent = sharePageUrl();
    shareModal.hidden = false;
    setTimeout(function () { if (shareWechatBtn) shareWechatBtn.focus(); else if (shareSaveBtn) shareSaveBtn.focus(); }, 60);
  }
  function closeShareModal() {
    if (shareModal) shareModal.hidden = true;
  }
  if (shareCancelBtn) shareCancelBtn.addEventListener('click', closeShareModal);
  if (shareModal) {
    shareModal.addEventListener('click', function (e) { if (e.target === shareModal) closeShareModal(); });
  }
  function shareGenericPage() {
    var url = sharePageUrl();
    var notify = window.XmasToast || toast;
    var btn = shareWechatBtn;
    if (typeof navigator.share === 'function') {
      if (btn) btn.disabled = true;
      var restore = function () { if (btn) btn.disabled = false; };
      try {
        Promise.resolve(navigator.share({
          title: '圣诞树 · 通用页面',
          text: '点开这棵圣诞树，一起收藏今年的星光与祝福。',
          url: url
        })).then(function () {
          restore();
          notify('已打开发送面板，请选择要分享的朋友');
        }).catch(function (err) {
          restore();
          if (err && err.name === 'AbortError') return;
          copyLink(url, '系统分享不可用，已复制通用链接');
        });
      } catch (err) {
        restore();
        copyLink(url, '系统分享不可用，已复制通用链接');
      }
      return;
    }
    // 微信内置浏览器、部分旧手机没有 Web Share：直接复制网址，不再依赖 HTML 下载。
    copyLink(url, '当前浏览器不支持系统分享，已复制通用链接');
  }
  if (shareWechatBtn) shareWechatBtn.addEventListener('click', shareGenericPage);
  if (shareCopyBtn) shareCopyBtn.addEventListener('click', function () {
    copyLink(sharePageUrl(), '通用页面链接已复制');
  });
  // 桌面浏览器可选备用：下载一个很小的跳转 HTML；手机端 CSS 会隐藏此按钮。
  if (shareSaveBtn) {
    shareSaveBtn.addEventListener('click', function () {
      saveShareFile();
      toast('已下载「' + SHARE_FILE_NAME + '」，可发送给好友');
    });
  }
  /* ---------- 5.1 手势指南弹窗 ---------- */
  var gestureModal = document.getElementById('xmas-gesture-modal');
  var gestureCloseBtn = document.getElementById('xmas-gesture-close');
  var gestureGuideAutoShown = false;
  function openGestureGuide() {
    if (!gestureModal) return;
    setMenu(false);
    gestureModal.hidden = false;
    setTimeout(function () { if (gestureCloseBtn) gestureCloseBtn.focus(); }, 60);
  }
  function closeGestureGuide() {
    if (gestureModal) gestureModal.hidden = true;
  }
  window.XmasOpenGestureGuide = openGestureGuide;
  if (gestureCloseBtn) gestureCloseBtn.addEventListener('click', closeGestureGuide);
  if (gestureModal) {
    gestureModal.addEventListener('click', function (e) { if (e.target === gestureModal) closeGestureGuide(); });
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
    cameraAction.textContent = ready ? '关闭摄像头手势' : '开启摄像头手势';
  }
  function disableCameraFromUi() {
    if (typeof window.__xmasDisableCamera !== 'function') { toast('当前环境无法关闭摄像头'); return; }
    window.__xmasDisableCamera();
    syncCameraMenuItem();
    syncCameraPreviewText();
    toast('摄像头手势已关闭，视频轨道已释放');
  }
  function syncMusicMenuText() {
    var musicAction = menu && menu.querySelector('[data-xmas-action="music-toggle"]');
    if (!musicAction) return;
    var enabled = window.__xmasMusicEnabled ? !!window.__xmasMusicEnabled() : true;
    musicAction.textContent = enabled ? '背景音乐（已开启）' : '背景音乐（已关闭）';
  }
  function enableCameraFromMenu() {
    if (window.__xmasCamReady && window.__xmasCamReady()) {
      disableCameraFromUi();
      return;
    }
    if (!window.__xmasEnableCamera) { toast('当前环境不支持摄像头'); return; }
    var notify = window.XmasToast || toast;
    notify('正在请求摄像头权限…', { progress: 0.04, busy: false, duration: 20000 });
    window.__xmasEnableCamera().then(function (ready) {
      if (ready === false) return;
      docEl.classList.remove('xmas-cam-hidden');
      var wrap = document.getElementById('webcam-wrapper');
      if (wrap) wrap.style.opacity = '0.65';
      syncCameraMenuItem();
      syncCameraPreviewText();
      notify('手势已开启，可查看手势说明');
      if (!gestureGuideAutoShown) {
        gestureGuideAutoShown = true;
        openGestureGuide();
      }
    }).catch(function (err) {
      syncCameraMenuItem();
      syncCameraPreviewText();
      if (!(err && err.name === 'AbortError')) notify('未开启手势：' + (err && err.message ? err.message : '权限被拒绝'), { error: true, busy: false, duration: 4200 });
    });
  }
  window.addEventListener('xmas:camera-state', function () {
    syncCameraMenuItem();
    syncCameraPreviewText();
  });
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
    closeLetterModal();
    closeFriendModal();
    closePhotoManager();
    closeShareModal();
    closeGestureGuide();
  }
  var restoreBtn = document.getElementById('xmas-restore');
  if (restoreBtn) restoreBtn.addEventListener('click', function () { setUiHidden(false); });
  if (menu) {
    menu.addEventListener('click', function (e) {
      var actionEl = e.target && e.target.closest ? e.target.closest('[data-xmas-action]') : null;
      if (!actionEl) return;
      var action = actionEl.getAttribute('data-xmas-action');
      setMenu(false);
      if (action === 'edit-letter') openLetterModal();
      else if (action === 'friend-export') openFriendModal();
      else if (action === 'manage-photos') openPhotoManager();
      else if (action === 'share-generic') openShareModal();
      else if (action === 'music-toggle') {
        if (typeof window.XmasMusicToggle === 'function') {
          var musicEnabled = !!window.XmasMusicToggle();
          syncMusicMenuText();
          toast(musicEnabled ? '背景音乐已开启' : '背景音乐已关闭');
        } else {
          toast('当前环境不支持切换音乐');
        }
      }
      else if (action === 'gesture-guide') openGestureGuide();
      else if (action === 'retry-memory') {
        var memoryNotify = window.XmasToast || toast;
        if (typeof window.XmasRetryMemorySave !== 'function') { memoryNotify('当前环境不支持重试保存', { error: true }); return; }
        memoryNotify('正在重新保存到本机…', { busy: true, duration: 5000 });
        Promise.resolve(window.XmasRetryMemorySave()).then(function (result) {
          syncMemoryRetryVisibility();
          if (result && result.ok) memoryNotify('已重新保存到本机，下次打开可以恢复', { busy: false });
          else memoryNotify(window.__xmasMemorySaveError || '仍未保存成功，请检查浏览器存储空间', { error: true, busy: false, duration: 4500 });
        }).catch(function () {
          memoryNotify(window.__xmasMemorySaveError || '仍未保存成功，请稍后重试', { error: true, busy: false });
        });
      }
      else if (action === 'clear-memory') {
        if (window.__xmasFriendProfile) return;
        if (window.confirm && !window.confirm('清除本机保存的照片和信件祝福语？当前画面不会改变，下次打开不再自动恢复。')) return;
        if (window.__xmasMemoryClear) {
          window.__xmasMemoryClear().then(function () { toast('已清除本机保存的照片和信件'); });
        } else {
          toast('当前环境不支持清除本机记录');
        }
      }
      else if (action === 'camera') enableCameraFromMenu();
      else if (action === 'camera-preview') toggleCameraPreview();
      else if (action === 'quality') {
        if (typeof window.XmasGetRenderQuality === 'function' && typeof window.XmasSetRenderQuality === 'function') {
          var nextQuality = window.XmasGetRenderQuality() === 'smooth' ? 'hd' : 'smooth';
          var appliedQuality = window.XmasSetRenderQuality(nextQuality);
          syncQualityMenuText();
          toast(appliedQuality === 'smooth' ? '已切换为流畅画质（降低渲染分辨率）' : '已切换为高清画质');
        } else {
          toast('当前环境不支持切换画质');
        }
      }
      else if (action === 'fullscreen') toggleFullscreen();
      else if (action === 'hide') setUiHidden(true);
    });
  }
  window.addEventListener('keydown', function (e) {
    if (e.defaultPrevented) return;
    var tag = (e.target && e.target.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
    if (e.key === 'Escape') {
      if (photoManagerModal && !photoManagerModal.hidden) closePhotoManager();
      else if (gestureModal && !gestureModal.hidden) closeGestureGuide();
      else if (shareModal && !shareModal.hidden) closeShareModal();
      else if (friendModal && !friendModal.hidden) closeFriendModal();
      else if (modal && !modal.hidden) closeLetterModal();
      else if (menu && !menu.hidden) setMenu(false);
    }
    if (e.key === 'h' || e.key === 'H') {
      setUiHidden(!docEl.classList.contains('xmas-ui-hidden'));
    }
  });

  // 底部四形态切换栏：圣诞树 / 星光云 / 圣诞花环 / 爱心
  var shapeNav = document.getElementById('xmas-shapes');
  if (shapeNav) {
    shapeNav.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-shape]') : null;
      if (!btn) return;
      var shape = btn.getAttribute('data-shape');
      if (window.__xmasSetShape) window.__xmasSetShape(shape);
    });
  }

  // 专属页加载结果提示（异步 fetch 完成后）
  if (window.__xmasMemoryReady && window.__xmasMemoryReady.then) {
    window.__xmasMemoryReady.then(function () {
      if (window.__xmasFriendProfile) toast('已打开 ' + window.__xmasFriendProfile.slug + ' 的专属圣诞信');
    });
  }

  // 复访/弱网体验：Service Worker 缓存静态资源（HTML network-first，/friends/ 与音频不拦截）。
  try {
    var swEnabled = 'serviceWorker' in navigator
      && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')
      && !/[?&]sw=0(?:&|$)/.test(location.search);
    if (swEnabled) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () {});
      });
    }
  } catch (e) {}
})();
