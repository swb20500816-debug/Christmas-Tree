(function () {
  'use strict';

  var docEl = document.documentElement;
  var ua = navigator.userAgent || '';
  if (/MiuiBrowser|XiaoMi\/MiuiBrowser/i.test(ua)) docEl.classList.add('xmas-browser-mi');
  if (/VivoBrowser/i.test(ua)) docEl.classList.add('xmas-browser-vivo');

  // Static fallback for browsers older than the page's ES2020 modules. The page itself stays
  // focused on Chromium 96+ (vivo compatibility mode) and Chromium 122/135 (Xiaomi browser).
  function parses(code) {
    try {
      new Function(code);
      return true;
    } catch (error) {
      return !(error && error.name === 'SyntaxError');
    }
  }
  function modernSyntax() {
    if (!('noModule' in document.createElement('script'))) return false;
    return parses('var a = {}; return a?.b ?? 1;') &&
      parses('var a = {}; a.b ??= 1;') &&
      parses('class A { #x = 1; get() { return this.#x; } } return 0;');
  }
  function webgl2() {
    try {
      var canvas = document.createElement('canvas');
      return !!(canvas.getContext('webgl2'));
    } catch (error) {
      return false;
    }
  }
  function showFallback(message) {
    var tree = document.querySelector('xmas-tree');
    if (!tree) return;
    var note = tree.querySelector('.unsupported');
    if (note) note.textContent = message;
    tree.setAttribute('data-fallback', '');
  }
  function checkSupport() {
    if (!modernSyntax()) {
      showFallback('当前浏览器内核较旧，请升级系统自带浏览器到最新版，或用 Chrome 打开');
    } else if (!webgl2()) {
      showFallback('这台设备不支持 WebGL2 渲染，换一台设备或用 Chrome 打开');
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', checkSupport);
  else checkSupport();

  // Array.prototype.at / String.prototype.at (Chromium 92+): a small catch for older vivo builds.
  if (!Array.prototype.at) {
    Object.defineProperty(Array.prototype, 'at', {
      value: function (index) {
        var i = Math.trunc(Number(index)) || 0;
        if (i < 0) i += this.length;
        return i < 0 || i >= this.length ? undefined : this[i];
      },
      writable: true,
      configurable: true,
    });
  }
  if (!String.prototype.at) {
    Object.defineProperty(String.prototype, 'at', {
      value: function (index) {
        var i = Math.trunc(Number(index)) || 0;
        if (i < 0) i += this.length;
        return i < 0 || i >= this.length ? undefined : this.charAt(i);
      },
      writable: true,
      configurable: true,
    });
  }

  // ---------- Popover API fallback ----------
  var hasPopover = typeof HTMLElement !== 'undefined' &&
    'popover' in HTMLElement.prototype &&
    typeof HTMLElement.prototype.showPopover === 'function' &&
    typeof HTMLElement.prototype.hidePopover === 'function';
  if (hasPopover) {
    try {
      hasPopover = document.createElement('div').matches(':popover-open') === false;
    } catch (error) {
      hasPopover = false;
    }
  }
  if (hasPopover) return;

  docEl.classList.add('xmas-popover-fallback');

  function fixSelector(selector) {
    if (typeof selector === 'string' && selector.indexOf(':popover-open') !== -1) {
      return selector.split(':popover-open').join('.xmas-popover-open');
    }
    return selector;
  }
  if (typeof Element !== 'undefined') {
    var origMatches = Element.prototype.matches;
    var origQS = Element.prototype.querySelector;
    var origQSA = Element.prototype.querySelectorAll;
    Element.prototype.matches = function (selector) { return origMatches.call(this, fixSelector(selector)); };
    Element.prototype.querySelector = function (selector) { return origQS.call(this, fixSelector(selector)); };
    Element.prototype.querySelectorAll = function (selector) { return origQSA.call(this, fixSelector(selector)); };
  }
  if (typeof Document !== 'undefined') {
    var docQS = Document.prototype.querySelector;
    var docQSA = Document.prototype.querySelectorAll;
    Document.prototype.querySelector = function (selector) { return docQS.call(this, fixSelector(selector)); };
    Document.prototype.querySelectorAll = function (selector) { return docQSA.call(this, fixSelector(selector)); };
  }

  function isOpen(el) {
    return !!(el && el.classList && el.classList.contains('xmas-popover-open'));
  }
  function dispatchToggle(el, open) {
    var event;
    try {
      event = new Event('toggle');
    } catch (error) {
      event = document.createEvent('Event');
      event.initEvent('toggle', false, false);
    }
    try {
      Object.defineProperty(event, 'newState', { value: open ? 'open' : 'closed', enumerable: true });
    } catch (error) {
      try { event.newState = open ? 'open' : 'closed'; } catch (ignored) {}
    }
    el.dispatchEvent(event);
  }
  function hidePopover(el) {
    if (!isOpen(el)) return;
    el.classList.remove('xmas-popover-open');
    dispatchToggle(el, false);
  }
  function showPopover(el) {
    if (!el || !el.hasAttribute || !el.hasAttribute('popover') || isOpen(el)) return;
    var isAuto = el.getAttribute('popover') !== 'manual';
    if (isAuto) {
      var openEls = document.querySelectorAll('[popover].xmas-popover-open');
      for (var i = 0; i < openEls.length; i += 1) {
        if (openEls[i] !== el && openEls[i].getAttribute('popover') !== 'manual') hidePopover(openEls[i]);
      }
    }
    el.classList.add('xmas-popover-open');
    dispatchToggle(el, true);
    try {
      var focusable = el.querySelector('button:not([disabled]), a[href], input:not([disabled])');
      if (focusable && focusable.focus) focusable.focus({ preventScroll: true });
    } catch (ignored) {}
  }
  function togglePopover(el, force) {
    if (force === true) { showPopover(el); return; }
    if (force === false) { hidePopover(el); return; }
    if (isOpen(el)) hidePopover(el);
    else showPopover(el);
  }

  if (typeof HTMLElement !== 'undefined') {
    HTMLElement.prototype.showPopover = function () { showPopover(this); };
    HTMLElement.prototype.hidePopover = function () { hidePopover(this); };
    HTMLElement.prototype.togglePopover = function (force) { togglePopover(this, force); };
  }

  function onDocumentClick(event) {
    var target = event.target;
    var trigger = target && target.closest ? target.closest('[popovertarget]') : null;
    if (trigger) {
      var targetId = trigger.getAttribute('popovertarget');
      var popup = targetId ? document.getElementById(targetId) : null;
      if (popup) {
        event.preventDefault();
        var action = trigger.getAttribute('popovertargetaction');
        if (action === 'show') showPopover(popup);
        else if (action === 'hide') hidePopover(popup);
        else togglePopover(popup);
      }
      return;
    }
    // Light dismiss: only automatic popovers close when tapping outside, matching the native API.
    var openEls = document.querySelectorAll('[popover].xmas-popover-open');
    for (var i = 0; i < openEls.length; i += 1) {
      var open = openEls[i];
      if (open.getAttribute('popover') === 'manual') continue;
      if (target && open.contains(target)) continue;
      hidePopover(open);
    }
  }
  function onDocumentKeydown(event) {
    if (event.key !== 'Escape' && event.key !== 'Esc') return;
    var openEls = document.querySelectorAll('[popover].xmas-popover-open');
    for (var i = openEls.length - 1; i >= 0; i -= 1) {
      if (openEls[i].getAttribute('popover') !== 'manual') hidePopover(openEls[i]);
    }
  }

  document.addEventListener('click', onDocumentClick, true);
  document.addEventListener('keydown', onDocumentKeydown);
}());
