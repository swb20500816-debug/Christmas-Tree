(function () {
  'use strict';
  var out = [];
  var fails = 0;
  function log(name, ok, detail) {
    if (!ok) fails++;
    out.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + detail : ''));
    render();
  }
  function render() {
    var el = document.getElementById('__test_panel');
    if (!el) { el = document.createElement('pre'); el.id = '__test_panel'; el.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99999;margin:0;padding:8px 10px;max-width:92vw;max-height:60vh;overflow:hidden;border-radius:8px;background:rgba(0,0,0,.78);color:#fff;font:11px/1.45 monospace;white-space:pre-wrap;'; document.body.appendChild(el); }
    el.textContent = out.join('\n');
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function waitFor(fn, ms) {
    var t0 = Date.now();
    while (Date.now() - t0 < (ms || 10000)) {
      try { if (fn()) return true; } catch (e) {}
      await wait(150);
    }
    return false;
  }
  async function makePhoto(label, c1, c2) {
    var c = document.createElement('canvas'); c.width = 480; c.height = 360;
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 480, 360); g.addColorStop(0, c1); g.addColorStop(1, c2);
    x.fillStyle = g; x.fillRect(0, 0, 480, 360);
    x.fillStyle = 'rgba(255,255,255,.95)'; x.font = 'bold 120px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(label, 240, 185);
    x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 14; x.strokeRect(7, 7, 466, 346);
    var blob = await new Promise(function (r) { c.toBlob(r, 'image/jpeg', 0.85); });
    return new File([blob], 'photo-' + label + '.jpg', { type: 'image/jpeg' });
  }
  (async function () {
    try {
      var ready = await waitFor(function () { return window.__xmasEnvelopeReady && window.__xmasGetMode && window.addPhotosToRunningScene; }, 30000);
      log('engine+envelope ready', ready, 'mode=' + (window.__xmasGetMode ? window.__xmasGetMode() : 'n/a'));
      var env = document.getElementById('xmas-envelope');
      log('envelope visible', !!env && !env.hidden && env.getBoundingClientRect().width > 0);
      document.querySelector('[data-envelope-open]').click();
      await wait(1600);
      var reading = document.querySelector('[data-envelope-reading]');
      log('letter opens', !!reading && !reading.hidden && reading.classList.contains('is-shown'));
      document.querySelector('[data-envelope-enter]').click();
      var setupShown = await waitFor(function () { var s = document.getElementById('setup-screen'); return s && getComputedStyle(s).display !== 'none' && parseFloat(getComputedStyle(s).opacity) > 0.5; }, 8000);
      log('setup appears after letter', setupShown);
      var g = document.getElementById('greeting-input'); g.value = '圣诞快乐万事胜意'; g.dispatchEvent(new Event('input', { bubbles: true }));
      var dt = new DataTransfer();
      dt.items.add(await makePhoto('A', '#ff7b7b', '#7b2d5e'));
      dt.items.add(await makePhoto('B', '#7bd8ff', '#1b3a7a'));
      var input = document.getElementById('photo-input'); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
      var photoQueued = await waitFor(function () { return /已选 2 张/.test(document.getElementById('photo-btn').innerText); }, 10000);
      log('2 photos queued in setup', photoQueued, document.getElementById('photo-btn').innerText.trim());
      document.getElementById('start-btn').click();
      var started = await waitFor(function () { return document.documentElement.classList.contains('xmas-started'); }, 5000);
      await wait(1700);
      var count = window.__xmasPhotoCount ? window.__xmasPhotoCount() : -1;
      log('photos attached to tree', count === 2, 'count=' + count);
      var title = document.getElementById('main-title').textContent.trim();
      log('greeting applied', title === '圣诞快乐万事胜意', title);
      log('tree mode after start', window.__xmasGetMode() === 'TREE', window.__xmasGetMode());
      var setupHidden = getComputedStyle(document.getElementById('setup-screen')).display === 'none';
      log('setup hidden after start', setupHidden);
      var dockVisible = ['xmas-toggle','xmas-photo','xmas-more'].every(function (id) { var el = document.getElementById(id); var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      log('dock actions visible', dockVisible);
      document.getElementById('xmas-toggle').click();
      var scattered = await waitFor(function () { return window.__xmasGetMode() === 'SCATTER'; }, 4000);
      await wait(1200);
      log('scatter button works', scattered, 'mode=' + window.__xmasGetMode());
      log('toggle label becomes gather', /聚拢/.test(document.getElementById('xmas-toggle').textContent), document.getElementById('xmas-toggle').textContent.trim());
      if (location.hash !== '#keepscatter') {
        document.getElementById('xmas-toggle').click();
        var back = await waitFor(function () { return window.__xmasGetMode() === 'TREE'; }, 4000);
        await wait(1000);
        log('gather button returns to tree', back, 'mode=' + window.__xmasGetMode());
        window.dispatchEvent(new MouseEvent('mousedown', { clientX: innerWidth * 0.5, clientY: innerHeight * 0.55, bubbles: true }));
        var tapScatter = await waitFor(function () { return window.__xmasGetMode() === 'SCATTER'; }, 4000);
        log('screen tap scatters', tapScatter, 'mode=' + window.__xmasGetMode());
      }
      document.title = 'TEST_DONE fails=' + fails;
      window.__TEST_DONE = true; window.__TEST_RESULT = out.slice();
    } catch (e) {
      log('exception', false, String(e && e.stack ? e.stack.split('\n')[0] : e));
      window.__TEST_DONE = true; window.__TEST_RESULT = out.slice();
    }
  })();
})();