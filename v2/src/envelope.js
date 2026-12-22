(function () {
  'use strict';

  var root = document.getElementById('xmas-envelope');
  if (!root) return;

  var stage = root.querySelector('[data-envelope-stage]');
  var openButton = root.querySelector('[data-envelope-open]');
  var skipButton = root.querySelector('[data-envelope-skip]');
  var reading = root.querySelector('[data-envelope-reading]');
  var paper = root.querySelector('[data-envelope-paper]');
  var closeButton = root.querySelector('[data-envelope-close]');
  var enterButton = root.querySelector('[data-envelope-enter]');

  var state = 'closed';
  var timers = [];
  var lockClass = 'xmas-envelope-locked';
  var pushed = false;

  function prefersReduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function getTree() {
    return document.querySelector('xmas-tree');
  }
  function setTreeBlocked(blocked) {
    var tree = getTree();
    if (!tree) return;
    setInert(tree, blocked);
    if (blocked) tree.setAttribute('aria-hidden', 'true');
    else if (tree.getAttribute('aria-hidden') === 'true') tree.removeAttribute('aria-hidden');
  }
  function setInert(element, value) {
    if (!element) return;
    if ('inert' in element) element.inert = value;
    if (value) element.setAttribute('data-xmas-inert', '');
    else if (element.getAttribute('data-xmas-inert') !== null) element.removeAttribute('data-xmas-inert');
  }
  function later(ms, fn) {
    var id = window.setTimeout(fn, ms);
    timers.push(id);
    return id;
  }
  function clearTimers() {
    for (var i = 0; i < timers.length; i += 1) window.clearTimeout(timers[i]);
    timers = [];
  }
  function pushHistory() {
    if (pushed) return;
    try {
      if (window.history && typeof window.history.pushState === 'function') {
        window.history.pushState({ xmasEnvelope: true }, '');
        pushed = true;
      }
    } catch (ignored) {}
  }
  function popHistory() {
    if (!pushed) return;
    pushed = false;
    try {
      if (window.history && typeof window.history.back === 'function') window.history.back();
    } catch (ignored) {}
  }
  function focusQuietly(element) {
    if (!element) return;
    try {
      element.focus({ preventScroll: true });
    } catch (error) {
      try { element.focus(); } catch (ignored) {}
    }
  }

  function showReading() {
    if (state !== 'opening') return;
    state = 'reading';
    root.dataset.state = 'reading';
    setInert(stage, true);
    reading.hidden = false;
    window.requestAnimationFrame(function () {
      if (state !== 'reading') return;
      reading.classList.add('is-shown');
      focusQuietly(paper || enterButton);
    });
  }

  function beginOpen() {
    if (state !== 'closed') return;
    state = 'opening';
    root.classList.add('is-open');
    setTreeBlocked(true);
    pushHistory();
    later(prefersReduced() ? 40 : 880, showReading);
  }
  var pendingOpen = false;
  var openHint = root.querySelector('.xmas-envelope__hint');
  var openHintText = openHint ? openHint.textContent : '';
  function openEnvelope() {
    if (state !== 'closed' || pendingOpen) return;
    var ready = window.__xmasMemoryReady;
    if (ready && typeof ready.then === 'function') {
      pendingOpen = true;
      root.classList.add('is-loading');
      openButton.setAttribute('aria-busy', 'true');
      if (openHint) openHint.textContent = '正在打开这封圣诞信…';
      var unlock = function () {
        pendingOpen = false;
        root.classList.remove('is-loading');
        openButton.removeAttribute('aria-busy');
        if (openHint) openHint.textContent = openHintText;
      };
      ready.then(function () { unlock(); beginOpen(); }, function () { unlock(); beginOpen(); });
      return;
    }
    beginOpen();
  }

  function finishClose() {
    if (document.activeElement && root.contains(document.activeElement)) {
      try { document.activeElement.blur(); } catch (ignored) {}
    }
    reading.classList.remove('is-shown');
    reading.hidden = true;
    root.hidden = true;
    root.dataset.state = 'closed';
    root.classList.remove('is-open', 'is-leaving');
    setInert(stage, false);
    setInert(reading, false);
    document.documentElement.classList.remove(lockClass);
    state = 'closed';
    pushed = false;
    try {
      var closedEvent;
      if (typeof window.CustomEvent === 'function') {
        closedEvent = new window.CustomEvent('xmas:envelope-closed');
      } else {
        closedEvent = document.createEvent('Event');
        closedEvent.initEvent('xmas:envelope-closed', true, false);
      }
      document.dispatchEvent(closedEvent);
    } catch (ignored) {}
  }

  function closeEnvelope(skipHistory) {
    if (state === 'closing') return;
    if (root.hidden) return;
    clearTimers();
    state = 'closing';
    root.dataset.state = 'closing';
    root.classList.add('is-leaving');
    reading.classList.remove('is-shown');
    setInert(stage, true);
    setInert(reading, true);
    setTreeBlocked(false);
    if (!skipHistory) popHistory();
    later(prefersReduced() ? 30 : 520, finishClose);
  }

  function onPopState() {
    if (state === 'opening' || state === 'reading') {
      pushed = false;
      closeEnvelope(true);
    }
  }
  function keepFocusInside(event) {
    if (state === 'closing' || root.hidden) return;
    var target = event.target;
    if (target && root.contains(target)) return;
    if (event.stopPropagation) event.stopPropagation();
    if (state === 'reading') focusQuietly(paper || closeButton || enterButton);
    else focusQuietly(openButton);
  }
  function onKeyDown(event) {
    if (event.key === 'Escape' && (state === 'reading' || state === 'opening')) {
      event.preventDefault();
      closeEnvelope();
      return;
    }
    if (event.key !== 'Tab' || state !== 'reading') return;
    var focusables = [];
    try {
      if (typeof reading.querySelectorAll === 'function') {
        var nodes = reading.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        for (var i = 0; i < nodes.length; i += 1) {
          var el = nodes[i];
          if (el.disabled || el.tabIndex === -1 || el.hidden) continue;
          if (typeof el.getClientRects === 'function' && !el.getClientRects().length) continue;
          focusables.push(el);
        }
      }
    } catch (ignored) {}
    if (!focusables.length) {
      event.preventDefault();
      focusQuietly(paper);
      return;
    }
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    var active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || active === paper || !reading.contains(active)) {
        event.preventDefault();
        focusQuietly(last);
      }
    } else if (active === last || !reading.contains(active)) {
      event.preventDefault();
      focusQuietly(first);
    }
  }

  // 信纸正文可以在运行时更新：设置页/「更多」编辑的就是这里的内容。
  function getLetterBody() {
    return root.querySelector('.xmas-envelope__letter-body');
  }
  function splitLetterLines(text) {
    var normalized = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    var raw = normalized.split(/\n+/);
    var lines = [];
    for (var i = 0; i < raw.length; i += 1) {
      var line = raw[i].replace(/^\s+|\s+$/g, '');
      if (line) lines.push(line);
    }
    return lines;
  }
  window.XmasGetLetter = function () {
    var body = getLetterBody();
    if (!body) return '';
    try {
      var ps = typeof body.querySelectorAll === 'function' ? body.querySelectorAll('p') : null;
      if (ps && ps.length) {
        var out = [];
        for (var i = 0; i < ps.length; i += 1) {
          var t = ps[i].textContent == null ? '' : String(ps[i].textContent).trim();
          if (t) out.push(t);
        }
        if (out.length) return out.join('\n\n');
      }
      return body.textContent == null ? '' : String(body.textContent).trim();
    } catch (ignored) {
      return '';
    }
  };
  window.XmasSetLetter = function (text) {
    var body = getLetterBody();
    if (!body) return false;
    var lines = splitLetterLines(text);
    if (!lines.length) return false;
    try {
      while (body.firstChild) body.removeChild(body.firstChild);
      for (var i = 0; i < lines.length; i += 1) {
        var p = document.createElement('p');
        p.textContent = lines[i];
        body.appendChild(p);
      }
      return true;
    } catch (ignored) {
      return false;
    }
  };

  openButton.addEventListener('click', openEnvelope);
  skipButton.addEventListener('click', function () { closeEnvelope(); });
  closeButton.addEventListener('click', function () { closeEnvelope(); });
  enterButton.addEventListener('click', function () { closeEnvelope(); });
  reading.addEventListener('click', function (event) {
    if (event.target === reading && state === 'reading') closeEnvelope();
  });
  root.addEventListener('click', function (event) {
    if (event.target === root && state === 'reading') closeEnvelope();
  });
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('focusin', keepFocusInside, true);
  if (window.addEventListener) window.addEventListener('popstate', onPopState);

  document.documentElement.classList.add(lockClass);
  setTreeBlocked(true);
  window.__xmasEnvelopeReady = true;
  later(120, function () {
    if (state !== 'closed') return;
    var active = document.activeElement;
    if (!active || active === document.body) focusQuietly(openButton);
  });
}());
