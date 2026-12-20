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

  function prefersReduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function getTree() {
    return document.querySelector('xmas-tree');
  }
  function setTreeBlocked(blocked) {
    var tree = getTree();
    if (!tree) return;
    if ('inert' in tree) tree.inert = blocked;
    if (blocked) tree.setAttribute('aria-hidden', 'true');
    else if (tree.getAttribute('aria-hidden') === 'true') tree.removeAttribute('aria-hidden');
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
    if (stage && 'inert' in stage) stage.inert = true;
    reading.hidden = false;
    window.requestAnimationFrame(function () {
      if (state !== 'reading') return;
      reading.classList.add('is-shown');
      focusQuietly(paper || enterButton);
    });
  }

  function openEnvelope() {
    if (state !== 'closed') return;
    state = 'opening';
    root.classList.add('is-open');
    setTreeBlocked(true);
    later(prefersReduced() ? 40 : 880, showReading);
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
    if (stage) {
      if ('inert' in stage) stage.inert = false;
      if ('inert' in reading) reading.inert = false;
    }
    document.documentElement.classList.remove(lockClass);
    state = 'closed';
  }

  function closeEnvelope() {
    if (state === 'closing') return;
    if (root.hidden) return;
    clearTimers();
    state = 'closing';
    root.dataset.state = 'closing';
    root.classList.add('is-leaving');
    reading.classList.remove('is-shown');
    if (stage && 'inert' in stage) stage.inert = true;
    if ('inert' in reading) reading.inert = true;
    setTreeBlocked(false);
    later(prefersReduced() ? 30 : 520, finishClose);
  }

  openButton.addEventListener('click', openEnvelope);
  skipButton.addEventListener('click', closeEnvelope);
  closeButton.addEventListener('click', closeEnvelope);
  enterButton.addEventListener('click', closeEnvelope);
  reading.addEventListener('click', function (event) {
    if (event.target === reading && state === 'reading') closeEnvelope();
  });
  root.addEventListener('click', function (event) {
    if (event.target === root && state === 'reading') closeEnvelope();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && (state === 'reading' || state === 'opening')) {
      event.preventDefault();
      closeEnvelope();
    }
  });

  document.documentElement.classList.add(lockClass);
  setTreeBlocked(true);
  later(120, function () {
    if (state !== 'closed') return;
    var active = document.activeElement;
    if (!active || active === document.body) focusQuietly(openButton);
  });
}());
