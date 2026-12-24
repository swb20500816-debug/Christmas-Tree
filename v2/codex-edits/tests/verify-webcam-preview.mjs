// Isolated browser check for the mobile hand-gesture preview.
// Uses Edge/Chromium's fake camera with generated portrait and landscape Y4M clips.
import { spawn, spawnSync } from 'node:child_process';
import { createServer, get as httpGet } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const editsDir = resolve(here, '..');
const projectDir = join(editsDir, 'xmas-v2');
const publicDir = join(projectDir, 'public');
const previewDir = join(editsDir, 'previews');
const tmpDir = join(editsDir, '.test-tmp');
const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

mkdirSync(previewDir, { recursive: true });
mkdirSync(tmpDir, { recursive: true });

const sleep = (ms) => new Promise((resolveTimer) => setTimeout(resolveTimer, ms));

function fetchJson(url) {
  return new Promise((resolveJson, reject) => {
    const req = httpGet(url, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => { try { resolveJson(JSON.parse(body)); } catch (error) { reject(error); } });
    });
    req.on('error', reject);
    req.setTimeout(1000, () => req.destroy(new Error('request timeout')));
  });
}

function yuvFromRgb(r, g, b) {
  return [
    Math.round(16 + 0.257 * r + 0.504 * g + 0.098 * b),
    Math.round(128 - 0.148 * r - 0.291 * g + 0.439 * b),
    Math.round(128 + 0.439 * r - 0.368 * g - 0.071 * b),
  ].map((v) => Math.max(0, Math.min(255, v)));
}

function makeFakeCameraY4m(file, width, height) {
  const frames = 3;
  const chunks = [Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420jpeg\n`)];
  const pixels = new Uint8Array(width * height * 3);
  for (let frame = 0; frame < frames; frame++) {
    // A warm room backdrop with a grid and a circular calibration target. The circle
    // makes horizontal/vertical stretching obvious in the saved screenshots.
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const nx = x / width, ny = y / height;
        let r = 15 + 24 * ny + 5 * frame, g = 34 + 32 * (1 - ny), b = 39 + 30 * (1 - ny);
        const grid = (Math.round(x) % Math.max(24, Math.round(width / 10)) === 0) ||
          (Math.round(y) % Math.max(24, Math.round(height / 14)) === 0);
        if (grid) { r += 24; g += 28; b += 24; }
        const cx = width * 0.5, cy = height * 0.48;
        const dx = x - cx, dy = y - cy;
        const radius = Math.min(width, height) * 0.24;
        const dist = Math.hypot(dx, dy);
        if (dist < radius) {
          const edge = dist > radius - Math.max(7, radius * 0.075);
          if (edge) { r = 255; g = 221; b = 150; }
          else {
            const light = 1 - dist / radius * 0.25;
            r = 242 * light; g = 177 * light; b = 132 * light;
          }
        }
        // Crosshair through the circle.
        if ((Math.abs(dx) < 1.2 && Math.abs(dy) < radius * 1.3) ||
            (Math.abs(dy) < 1.2 && Math.abs(dx) < radius * 1.3)) {
          r = 255; g = 241; b = 202;
        }
        const p = (y * width + x) * 3;
        pixels[p] = Math.max(0, Math.min(255, r));
        pixels[p + 1] = Math.max(0, Math.min(255, g));
        pixels[p + 2] = Math.max(0, Math.min(255, b));
      }
    }
    const yPlane = Buffer.alloc(width * height);
    const uPlane = Buffer.alloc(Math.ceil(width / 2) * Math.ceil(height / 2));
    const vPlane = Buffer.alloc(uPlane.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = (y * width + x) * 3;
        yPlane[y * width + x] = yuvFromRgb(pixels[p], pixels[p + 1], pixels[p + 2])[0];
      }
    }
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        let r = 0, g = 0, b = 0, n = 0;
        for (let oy = 0; oy < 2 && y + oy < height; oy++) for (let ox = 0; ox < 2 && x + ox < width; ox++) {
          const p = ((y + oy) * width + x + ox) * 3;
          r += pixels[p]; g += pixels[p + 1]; b += pixels[p + 2]; n++;
        }
        const [, u, v] = yuvFromRgb(r / n, g / n, b / n);
        const ci = Math.floor(y / 2) * Math.ceil(width / 2) + Math.floor(x / 2);
        uPlane[ci] = u; vPlane[ci] = v;
      }
    }
    chunks.push(Buffer.from('FRAME\n'), yPlane, uPlane, vPlane);
  }
  writeFileSync(file, Buffer.concat(chunks));
}

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png',
};
function startStaticServer() {
  return new Promise((resolveServer, reject) => {
    const server = createServer((req, res) => {
      try {
        const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const file = normalize(join(publicDir, relative));
        if (!file.startsWith(publicDir + sep) || !existsSync(file) || !statSync(file).isFile()) {
          res.writeHead(404); res.end('not found'); return;
        }
        res.writeHead(200, {
          'Content-Type': mime[extname(file).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        res.end(readFileSync(file));
      } catch (error) { res.writeHead(500); res.end(String(error)); }
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolveServer(server));
  });
}

class Cdp {
  constructor(url) { this.url = url; this.id = 0; this.pending = new Map(); }
  connect() {
    return new Promise((resolveOpen, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = () => resolveOpen();
      this.ws.onerror = (event) => reject(new Error('CDP WebSocket error: ' + (event.message || 'unknown')));
      this.ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (!msg.id) return;
        const pending = this.pending.get(msg.id);
        if (!pending) return;
        this.pending.delete(msg.id);
        if (msg.error) pending.reject(new Error(msg.error.message)); else pending.resolve(msg.result);
      };
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolveSend, reject) => {
      this.pending.set(id, { resolve: resolveSend, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async value(expression) {
    const out = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text);
    return out.result.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

async function waitForDebugger(profile) {
  let lastError = null;
  for (let i = 0; i < 100; i++) {
    const portFile = join(profile, 'DevToolsActivePort');
    if (!existsSync(portFile)) { await sleep(150); continue; }
    const port = Number(readFileSync(portFile, 'utf8').split(/\r?\n/)[0]);
    try {
      const list = await fetchJson(`http://127.0.0.1:${port}/json/list`);
      const page = list.find((item) => item.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
      lastError = new Error('No page target yet: ' + JSON.stringify(list.map((item) => item.type)));
    } catch (error) { lastError = error; }
    await sleep(150);
  }
  throw new Error('Edge DevTools endpoint did not become ready: ' + (lastError && lastError.message));
}

async function runRuntimeChecks(cdp) {
  return await cdp.value(`(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const until = async (fn, limit = 160, step = 100) => {
      for (let i = 0; i < limit; i++) { if (fn()) return true; await wait(step); }
      return false;
    };
    const out = {};
    const cameraButton = () => document.querySelector('#xmas-menu [data-xmas-action="camera"]');

    // Camera off/on lifecycle through the existing More menu action.
    out.cameraBefore = { ready: window.__xmasCamReady(), state: window.__xmasCameraState(), menuText: cameraButton().textContent, modelState: window.__xmasGestureModelState() };
    cameraButton().click();
    await wait(380);
    const video = document.getElementById('webcam');
    out.cameraClosed = {
      ready: window.__xmasCamReady(), state: window.__xmasCameraState(), model: window.__xmasDiag().model,
      videoSrcNull: video.srcObject === null, wrapperOpacity: getComputedStyle(document.getElementById('webcam-wrapper')).opacity,
      menuText: cameraButton().textContent,
    };
    const progressEvents = [];
    const nativeProgress = window.__xmasCameraProgress;
    window.__xmasCameraProgress = function (message, ratio) { progressEvents.push({ message: message, ratio: ratio }); return nativeProgress.call(window, message, ratio); };
    cameraButton().click();
    await until(() => window.__xmasCamReady(), 220, 100);
    await wait(250);
    const closeGuide = document.getElementById('xmas-gesture-close');
    if (closeGuide) closeGuide.click();
    window.__xmasCameraProgress = nativeProgress;
    out.cameraReopened = { ready: window.__xmasCamReady(), state: window.__xmasCameraState(), model: window.__xmasDiag().model, menuText: cameraButton().textContent, progressEvents: progressEvents };

    // New photo pipeline: File -> ImageBitmap/OffscreenCanvas -> JPEG Blobs + runtime object URLs.
    const sourceCanvas = document.createElement('canvas');
    sourceCanvas.width = 1200; sourceCanvas.height = 1600;
    const sourceCtx = sourceCanvas.getContext('2d');
    const gradient = sourceCtx.createLinearGradient(0, 0, 1200, 1600);
    gradient.addColorStop(0, '#f3c37b'); gradient.addColorStop(0.5, '#a64d79'); gradient.addColorStop(1, '#174b63');
    sourceCtx.fillStyle = gradient; sourceCtx.fillRect(0, 0, 1200, 1600);
    sourceCtx.fillStyle = '#fff4d6'; sourceCtx.beginPath(); sourceCtx.arc(600, 720, 330, 0, Math.PI * 2); sourceCtx.fill();
    const sourceBlob = await new Promise((resolve) => sourceCanvas.toBlob(resolve, 'image/png'));
    const file = new File([sourceBlob], 'portrait-source.png', { type: 'image/png' });
    const prepared = await window.XmasPreparePhoto(file);
    out.prepared = {
      aspect: prepared.aspect, blobType: prepared.blob.type, blobSize: prepared.blob.size,
      hdBlobType: prepared.hdBlob && prepared.hdBlob.type, hdBlobSize: prepared.hdBlob && prepared.hdBlob.size,
      srcObjectUrl: typeof prepared.src === 'string' && prepared.src.startsWith('blob:'),
      hdObjectUrl: typeof prepared.hd === 'string' && prepared.hd.startsWith('blob:'),
      srcIsDataUrl: typeof prepared.src === 'string' && prepared.src.startsWith('data:'),
    };

    const added = window.addPhotosToRunningScene([prepared, prepared]);
    const saveFirst = await window.XmasSyncMemoryPhotos();
    const rawStored = await new Promise((resolve, reject) => {
      const open = indexedDB.open('xmas-codex-v1:memory', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const get = db.transaction('photos', 'readonly').objectStore('photos').get('last');
        get.onerror = () => { db.close(); reject(get.error); };
        get.onsuccess = () => { const value = get.result || []; db.close(); resolve(value); };
      };
    });
    const memoryCopy = await window.__xmasMemoryGet();
    const transferPhotos = await window.XmasPhotosForTransfer();
    out.storage = {
      added, saveOk: !!(saveFirst && saveFirst.ok), sceneCount: window.__xmasPhotoCount(),
      badge: document.getElementById('xmas-photo').getAttribute('data-photo-count'),
      storedCount: rawStored.length, storedKeys: rawStored[0] ? Object.keys(rawStored[0]).sort() : [],
      storedBlob: !!(rawStored[0] && rawStored[0].blob instanceof Blob), storedHdBlob: !!(rawStored[0] && rawStored[0].hdBlob instanceof Blob),
      storedHasDataUrlField: !!(rawStored[0] && Object.prototype.hasOwnProperty.call(rawStored[0], 'src')),
      restoredBlob: !!(memoryCopy.photos[0] && memoryCopy.photos[0].blob instanceof Blob), restoredObjectUrl: !!(memoryCopy.photos[0] && memoryCopy.photos[0].src.startsWith('blob:')),
      transferCount: transferPhotos.length, transferIsJpegDataUrl: !!(transferPhotos[0] && transferPhotos[0].src.startsWith('data:image/jpeg;base64,')),
    };
    window.XmasSaveLetter('命名空间隔离测试');
    out.storage.namespacedLetter = localStorage.getItem('xmas-codex-v1:memory-letter') === '命名空间隔离测试';
    out.storage.legacyLetterKeyUntouched = localStorage.getItem('xmas-v2-memory-letter-v1') === null;
    const legacyHdDataUrl = await blobToDataUrl(prepared.hdBlob);
    const legacyHydrated = await hydrateStoredPhotos([{ src: transferPhotos[0].src, hd: legacyHdDataUrl, aspect: prepared.aspect }]);
    const legacySerialized = await serializePhotosForStorage(legacyHydrated);
    out.legacyMigration = {
      runtimeObjectUrl: !!(legacyHydrated[0] && legacyHydrated[0].src.startsWith('blob:')),
      lowBlob: !!(legacyHydrated[0] && legacyHydrated[0].blob instanceof Blob),
      hdBlob: !!(legacyHydrated[0] && legacyHydrated[0].hdBlob instanceof Blob),
      writesBinaryBlobs: !!(legacySerialized[0] && legacySerialized[0].blob instanceof Blob && legacySerialized[0].hdBlob instanceof Blob && !Object.prototype.hasOwnProperty.call(legacySerialized[0], 'src')),
    };

    // Simulate a full browser quota, verify visible error/retry entry, then restore native IDB and retry.
    const idbProto = IDBObjectStore.prototype;
    const nativePut = idbProto.put;
    let failed;
    try {
      idbProto.put = function () { throw new DOMException('Storage quota exceeded', 'QuotaExceededError'); };
      failed = await window.XmasSyncMemoryPhotos();
    } finally { idbProto.put = nativePut; }
    const retry = document.getElementById('xmas-retry-memory');
    out.quotaFailure = {
      ok: failed && failed.ok, errorName: failed && failed.error && failed.error.name,
      message: window.__xmasMemorySaveError, retryVisible: !!retry && !retry.hidden,
      toast: document.getElementById('xmas-toast').textContent, toastIsError: document.getElementById('xmas-toast').classList.contains('u-toast-error'),
    };
    retry.click();
    await until(() => window.__xmasMemorySaveError === '' && retry.hidden, 50, 80);
    out.retry = { errorCleared: window.__xmasMemorySaveError === '', hidden: retry.hidden, toast: document.getElementById('xmas-toast').textContent };

    // Focus HUD must update when pinch advances to the next photo while mode stays FOCUS.
    const firePinch = (base) => { for (let i = 0; i < 3; i++) window.__xmasGestureHandle('FOCUS', base + i * 80); };
    window.__xmasGestureReset(); firePinch(performance.now() + 10000); await wait(60);
    const hud = document.getElementById('u-focus-hud');
    const hudIndex = hud.querySelector('.u-focus-index');
    out.hud = { first: hudIndex.textContent, firstVisible: hud.classList.contains('show'), firstMode: window.__xmasGetMode() };
    window.__xmasGestureReset(); firePinch(performance.now() + 20000); await wait(60);
    out.hud.second = hudIndex.textContent; out.hud.secondVisible = hud.classList.contains('show');
    window.__xmasSetShape('tree'); await wait(40);
    out.hud.hiddenAfterExit = !hud.classList.contains('show');

    // Tuned gesture classifier: pinch dominates even with a straight index; scatter needs a clear open palm;
    // releasing a pinch cannot trigger scatter during the protection window.
    function syntheticHand(thumbTip) {
      const p = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.9, z: 0 }));
      p[0] = { x: 0.5, y: 0.9, z: 0 };
      p[5] = { x: 0.4, y: 0.6, z: 0 }; p[6] = { x: 0.4, y: 0.5, z: 0 }; p[8] = { x: 0.4, y: 0.4, z: 0 };
      p[9] = { x: 0.5, y: 0.6, z: 0 }; p[10] = { x: 0.5, y: 0.48, z: 0 }; p[12] = { x: 0.5, y: 0.36, z: 0 };
      p[13] = { x: 0.56, y: 0.62, z: 0 }; p[14] = { x: 0.56, y: 0.5, z: 0 }; p[16] = { x: 0.56, y: 0.38, z: 0 };
      p[17] = { x: 0.62, y: 0.66, z: 0 }; p[18] = { x: 0.62, y: 0.56, z: 0 }; p[20] = { x: 0.62, y: 0.46, z: 0 };
      p[4] = { x: thumbTip.x, y: thumbTip.y, z: 0 };
      return p;
    }
    const clearOpenHand = syntheticHand({ x: 0.25, y: 0.45 });
    const straightIndexPinch = syntheticHand({ x: 0.4, y: 0.4 });
    window.__xmasGestureReset();
    const openBeforePinch = window.__xmasGestureClassify(clearOpenHand, 1);
    const pinchWithStraightIndex = window.__xmasGestureClassify(straightIndexPinch, 1);
    const tuneNow = performance.now() + 50000;
    window.__xmasGestureHandle('FOCUS', tuneNow);
    window.__xmasGestureHandle('FOCUS', tuneNow + 90);
    const focusedByStraightPinch = window.__xmasGetMode() === 'FOCUS';
    const heldPinch = window.__xmasGestureClassify(straightIndexPinch, 1);
    const releasedAsOpen = window.__xmasGestureClassify(clearOpenHand, 1);
    const justReleasedFlag = window.__xmasGestureState().pinchJustReleased;
    window.__xmasGestureHandle(releasedAsOpen.gesture, tuneNow + 300);
    const shieldUntil = window.__xmasGestureState().pinchReleaseShieldUntil;
    for (let t = 400; t <= 1100; t += 100) window.__xmasGestureHandle('SCATTER', tuneNow + t);
    const protectedAfterRelease = window.__xmasGetMode() === 'FOCUS';
    for (let t = 1200; t <= 1600; t += 100) window.__xmasGestureHandle('SCATTER', tuneNow + t);
    const stillFocusedBeforeOpenHoldEnds = window.__xmasGetMode() === 'FOCUS';
    window.__xmasGestureHandle('SCATTER', tuneNow + 1700);
    const scatteredAfterDeliberateHold = window.__xmasGetMode() === 'SCATTER';
    const gesturePerf = window.__xmasPerf();
    out.gestureTune = {
      openBeforePinch: openBeforePinch.gesture, clearsOpenThresholds: openBeforePinch.allFourClearlyOpen && openBeforePinch.thumbClearlyOpen,
      pinchWithStraightIndex: pinchWithStraightIndex.gesture, straightIndexAngle: pinchWithStraightIndex.angles[0],
      focusedByStraightPinch, heldPinch: heldPinch.gesture, releasedGesture: releasedAsOpen.gesture, justReleasedFlag,
      shieldDuration: shieldUntil - (tuneNow + 300), protectedAfterRelease, stillFocusedBeforeOpenHoldEnds, scatteredAfterDeliberateHold,
      detectIntervalMs: gesturePerf.detectInterval,
    };
    window.__xmasGestureReset(); window.__xmasSetShape('tree');

    // Save-Data: normal connection preloads next track; turning music off clears it; turning on under Save-Data does not preload next.
    const connection = window.__testConnection;
    const musicBefore = window.__xmasMusicState();
    connection.saveData = true; connection.effectiveType = '2g';
    const enabledAfterOff = window.XmasMusicToggle();
    const musicOff = window.__xmasMusicState();
    const enabledAfterOn = window.XmasMusicToggle();
    await wait(80);
    const musicOnSlow = window.__xmasMusicState();
    connection.saveData = false; connection.effectiveType = '4g';
    out.music = { beforePreloads: musicBefore.preloads.slice(), enabledAfterOff, offPreloads: musicOff.preloads.slice(), enabledAfterOn, slowPreloads: musicOnSlow.preloads.slice() };

    // Publish timeout + button recovery via a hanging fetch that rejects only when AbortController fires.
    document.querySelector('#xmas-menu [data-xmas-action="friend-export"]').click();
    await wait(80);
    const slugInput = document.getElementById('xmas-friend-slug');
    const publishBtn = document.getElementById('xmas-friend-publish');
    slugInput.value = 'preview-timeout-test'; slugInput.dispatchEvent(new Event('input', { bubbles: true }));
    const realFetch = window.fetch.bind(window);
    let publishFetches = 0;
    window.fetch = function (url, options) {
      if (String(url).includes('/api/publish')) {
        publishFetches++;
        return new Promise((resolve, reject) => {
          if (options && options.signal) options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
        });
      }
      return realFetch(url, options);
    };
    window.__xmasPublishTimeoutMs = 160;
    publishBtn.click();
    await until(() => publishFetches > 0 && !publishBtn.disabled, 80, 80);
    out.publishTimeout = { fetches: publishFetches, buttonDisabled: publishBtn.disabled, buttonText: publishBtn.textContent, toast: document.getElementById('xmas-toast').textContent, toastIsError: document.getElementById('xmas-toast').classList.contains('u-toast-error') };

    // Oversize preflight must reject locally without issuing another network request.
    const transferBeforeOversize = window.XmasPhotosForTransfer;
    window.XmasPhotosForTransfer = async () => [{ src: 'data:image/jpeg;base64,' + 'A'.repeat(5500001), aspect: 1 }];
    const fetchesBeforeOversize = publishFetches;
    publishBtn.click();
    await until(() => !publishBtn.disabled && document.getElementById('xmas-toast').textContent.includes('5.5 MB'), 100, 80);
    out.publishOversize = { fetchesBefore: fetchesBeforeOversize, fetchesAfter: publishFetches, buttonDisabled: publishBtn.disabled, buttonText: publishBtn.textContent, toast: document.getElementById('xmas-toast').textContent };
    window.XmasPhotosForTransfer = transferBeforeOversize;

    // Successful publish collapses the creation form to one completed link + NFC below it.
    window.fetch = async function () { return { ok: true, status: 200, json: async function () { return { ok: true }; } }; };
    window.__xmasPublishTimeoutMs = 2000;
    publishBtn.click();
    const successView = document.getElementById('xmas-friend-success-view');
    await until(() => !successView.hidden, 120, 80);
    const modalRoot = document.getElementById('xmas-friend-modal');
    const visibleButtons = Array.from(modalRoot.querySelectorAll('button')).filter((b) => b.getClientRects().length > 0).map((b) => b.id || b.textContent.trim());
    const completedLinkText = document.getElementById('xmas-friend-final-link').textContent;
    class MockNfc { write(payload) { window.__previewNfcPayload = payload; return Promise.resolve(); } }
    const nativeNfc = window.NDEFReader;
    window.NDEFReader = MockNfc;
    const successNfc = document.getElementById('xmas-friend-success-nfc');
    successNfc.click();
    await until(() => !!window.__previewNfcPayload, 40, 50);
    out.publishSuccess = {
      successVisible: !successView.hidden, formHidden: document.getElementById('xmas-friend-form-view').hidden,
      title: document.getElementById('xmas-friend-title').textContent, completedLink: completedLinkText,
      linkClickableCard: document.getElementById('xmas-friend-success-copy').tagName === 'BUTTON',
      nfcBelowLink: !!(successNfc.compareDocumentPosition(document.getElementById('xmas-friend-success-copy')) & Node.DOCUMENT_POSITION_PRECEDING),
      nfcText: successNfc.textContent, visibleButtons: visibleButtons,
      visibleNfcButtons: Array.from(modalRoot.querySelectorAll('button')).filter((b) => b.getClientRects().length > 0 && b.textContent.includes('NFC')).length,
      visibleHintCount: Array.from(modalRoot.querySelectorAll('.xmas-friend-nfc-hint')).filter((n) => n.getClientRects().length > 0).length,
      hasCompatibilityText: successView.textContent.includes('安卓 Chrome'),
      storedRecord: JSON.parse(localStorage.getItem('xmas-codex-v1:friend-completed') || 'null'),
      legacyCompletedKeyUntouched: localStorage.getItem('xmas-v2-friend-completed-v1') === null,
      nfcRecord: window.__previewNfcPayload && window.__previewNfcPayload.records && window.__previewNfcPayload.records[0],
    };
    if (nativeNfc === undefined) delete window.NDEFReader; else window.NDEFReader = nativeNfc;
    delete window.__previewNfcPayload;
    window.fetch = realFetch;
    document.getElementById('xmas-friend-cancel').click();
    await wait(40);
    document.querySelector('#xmas-menu [data-xmas-action="friend-export"]').click();
    await wait(80);
    out.publishSuccess.reopenedSuccess = !successView.hidden && document.getElementById('xmas-friend-title').textContent.includes('制作完成') && document.getElementById('xmas-friend-final-link').textContent === completedLinkText;
    await window.__xmasMemoryClear();
    await wait(60);
    const completedResetImmediately = localStorage.getItem('xmas-codex-v1:friend-completed') === '' && !document.getElementById('xmas-friend-form-view').hidden && successView.hidden && document.getElementById('xmas-friend-title').textContent.includes('制作朋友');
    document.getElementById('xmas-friend-cancel').click();
    await wait(40);
    document.querySelector('#xmas-menu [data-xmas-action="friend-export"]').click();
    await wait(80);
    const newSlugAfterClear = document.getElementById('xmas-friend-slug').value;
    out.publishSuccess.resetAfterClear = completedResetImmediately && !document.getElementById('xmas-friend-form-view').hidden && successView.hidden && newSlugAfterClear !== 'preview-timeout-test' && newSlugAfterClear.startsWith('friend-') && document.getElementById('xmas-friend-final-link').textContent === '—';
    document.getElementById('xmas-friend-cancel').click();

    // Direct share on mobile: native URL share first, clipboard fallback, no HTML download dependency.
    document.querySelector('#xmas-menu [data-xmas-action="share-generic"]').click();
    await wait(80);
    const shareButton = document.getElementById('xmas-share-wechat');
    const expectedShareUrl = new URL('./', location.href).href;
    const shared = {};
    Object.defineProperty(navigator, 'share', { configurable: true, value: async function (data) { Object.assign(shared, data); } });
    shareButton.click();
    await until(() => !!shared.url, 40, 50);
    out.directShare = {
      displayedUrl: document.getElementById('xmas-share-url').textContent, expectedUrl: expectedShareUrl,
      primaryText: shareButton.textContent, htmlButtonDisplay: getComputedStyle(document.getElementById('xmas-share-save')).display,
      nativeUrl: shared.url || '', nativeHasFiles: Object.prototype.hasOwnProperty.call(shared, 'files'),
      nativeTitle: shared.title || '',
    };
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async function (text) { window.__previewCopiedUrl = text; } } });
    shareButton.click();
    await until(() => !!window.__previewCopiedUrl, 40, 50);
    out.directShare.fallbackCopiedUrl = window.__previewCopiedUrl || '';
    out.directShare.fallbackToast = document.getElementById('xmas-toast').textContent;
    delete window.__previewCopiedUrl;
    document.getElementById('xmas-share-cancel').click();

    // Photo manager: delete one from the running tree + memory, then delete all while keeping the letter.
    window.XmasSaveLetter('删除照片后保留的信件');
    document.querySelector('#xmas-menu [data-xmas-action="manage-photos"]').click();
    await wait(80);
    const manager = document.getElementById('xmas-photo-manager-modal');
    const managerList = document.getElementById('xmas-photo-manager-list');
    const readSavedCount = async () => new Promise((resolve, reject) => {
      const open = indexedDB.open('xmas-codex-v1:memory', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => { const db = open.result; const get = db.transaction('photos', 'readonly').objectStore('photos').get('last'); get.onerror = () => { db.close(); reject(get.error); }; get.onsuccess = () => { const value = get.result || []; db.close(); resolve(value.length); }; };
    });
    const managerInitialRows = managerList.querySelectorAll('.xmas-photo-manager-item').length;
    managerList.querySelector('[data-photo-delete-index]').click();
    await wait(80);
    await window.__xmasMemoryFlush();
    const afterOne = { rows: managerList.querySelectorAll('.xmas-photo-manager-item').length, count: window.__xmasPhotoCount(), badge: document.getElementById('xmas-photo').getAttribute('data-photo-count'), stored: await readSavedCount(), toast: document.getElementById('xmas-toast').textContent };
    const nativeConfirm = window.confirm;
    window.confirm = () => true;
    document.getElementById('xmas-photo-manager-clear').click();
    await wait(80);
    await window.__xmasMemoryFlush();
    window.confirm = nativeConfirm;
    const afterAll = { rows: managerList.querySelectorAll('.xmas-photo-manager-item').length, emptyVisible: !!managerList.querySelector('.xmas-photo-manager-empty'), count: window.__xmasPhotoCount(), badge: document.getElementById('xmas-photo').getAttribute('data-photo-count'), stored: await readSavedCount(), clearDisabled: document.getElementById('xmas-photo-manager-clear').disabled, toast: document.getElementById('xmas-toast').textContent, letterKept: localStorage.getItem('xmas-codex-v1:memory-letter') === '删除照片后保留的信件' };
    out.photoDeletion = { managerVisible: !manager.hidden, managerInitialRows, afterOne, afterAll };
    document.getElementById('xmas-photo-manager-close').click();
    return out;
  })()`);
}

async function runEnvelopeCheck(cdp, webPort) {
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${webPort}/?intro=0&sw=0` });
  return await cdp.value(`(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    for (let i = 0; i < 200; i++) {
      if (window.__xmasEnvelopeReady && document.documentElement.classList.contains('xmas-envelope-locked')) break;
      await wait(100);
    }
    const dock = document.getElementById('xmas-dock');
    const canvas = document.getElementById('canvas-container');
    const layers = document.getElementById('ui-layer');
    const locked = {
      envelopeLocked: document.documentElement.classList.contains('xmas-envelope-locked'),
      dockInert: dock.inert === true, canvasInert: canvas.inert === true, uiInert: layers.inert === true,
      inertCount: document.querySelectorAll('[data-xmas-inert]').length,
      setupAbsent: !document.getElementById('setup-screen'),
    };
    // Exercise the normal reading path: open letter -> accept blessing -> straight to tree, no setup page.
    document.querySelector('#xmas-envelope [data-envelope-open]').click();
    for (let i = 0; i < 40 && document.getElementById('xmas-envelope').dataset.state !== 'reading'; i++) await wait(80);
    document.querySelector('#xmas-envelope [data-envelope-enter]').click();
    for (let i = 0; i < 80; i++) {
      if (!document.documentElement.classList.contains('xmas-envelope-locked') && document.documentElement.classList.contains('xmas-started')) break;
      await wait(100);
    }
    await wait(120);
    return {
      locked,
      released: {
        envelopeHidden: document.getElementById('xmas-envelope').hidden,
        lockClassRemoved: !document.documentElement.classList.contains('xmas-envelope-locked'),
        dockInert: dock.inert === true, canvasInert: canvas.inert === true, uiInert: layers.inert === true,
        inertCount: document.querySelectorAll('[data-xmas-inert]').length,
        setupAbsent: !document.getElementById('setup-screen'),
        sceneStarted: document.documentElement.classList.contains('xmas-started'),
      },
    };
  })()`);
}

async function inspectCase({ name, width, height, runtime = false, envelope = false }) {
  const y4m = join(tmpDir, `${name}.y4m`);
  makeFakeCameraY4m(y4m, width, height);
  const server = await startStaticServer();
  const webPort = server.address().port;
  const profile = join(tmpDir, `profile-${name}`);
  rmSync(profile, { recursive: true, force: true });
  mkdirSync(profile, { recursive: true });
  const browser = spawn(edge, [
    '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-sync', '--disable-component-update', '--mute-audio',
    '--hide-scrollbars', '--disable-gpu', '--no-sandbox',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-video-capture=${y4m}`, '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  let cdp;
  try {
    const wsUrl = await waitForDebugger(profile);
    cdp = new Cdp(wsUrl);
    await cdp.connect();
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
      screenWidth: 390, screenHeight: 844,
    });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await cdp.send('Network.setUserAgentOverride', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    });
    // Some phone cameras ignore landscape size hints and return a portrait frame.
    // The fake-device capture would otherwise rescale it to the app's 320x240 hint,
    // so the test asks the same fake camera for its native frame dimensions.
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const media = navigator.mediaDevices;
      if (!media || !media.getUserMedia) return;
      const original = media.getUserMedia.bind(media);
      media.getUserMedia = (constraints) => original({ video: true, audio: false });
      const testConnection = { saveData: false, effectiveType: '4g' };
      try { Object.defineProperty(navigator, 'connection', { configurable: true, get: () => testConnection }); window.__testConnection = testConnection; } catch (e) {}
    })();` });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${webPort}/?demo=1&intro=0` });
    const booted = await cdp.value(`(async () => {
      for (let i = 0; i < 240; i++) {
        if (typeof window.__xmasEnableCamera === 'function' && typeof window.initMediaPipeModule === 'function' && document.readyState === 'complete') return true;
        await new Promise(r => setTimeout(r, 100));
      }
      return { url: location.href, ready: document.readyState, enable: typeof window.__xmasEnableCamera, init: typeof window.initMediaPipeModule };
    })()`);
    if (booted !== true) throw new Error('Page did not boot: ' + JSON.stringify(booted));
    let warmup = null;
    if (runtime) {
      warmup = await cdp.value(`(async () => {
        const startedAt = performance.now();
        window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        for (let i = 0; i < 320; i++) {
          const state = window.__xmasGestureModelState();
          if (state.ready) return Object.assign({ elapsedMs: Math.round(performance.now() - startedAt) }, state);
          await new Promise((r) => setTimeout(r, 100));
        }
        return Object.assign({ elapsedMs: Math.round(performance.now() - startedAt) }, window.__xmasGestureModelState());
      })()`);
      if (!warmup.ready) throw new Error('Gesture warmup did not finish: ' + JSON.stringify(warmup));
    }
    const camera = await cdp.value(`(async () => {
      try {
        await window.__xmasEnableCamera();
        const wrap = document.getElementById('webcam-wrapper');
        if (wrap) wrap.style.opacity = '0.78';
        return { ok: window.__xmasCamReady(), diag: window.__xmasDiag() };
      } catch (error) { return { ok: false, error: String(error && error.stack || error) }; }
    })()`);
    if (!camera.ok) throw new Error('Camera did not initialize: ' + JSON.stringify(camera));
    let metrics;
    for (let i = 0; i < 120; i++) {
      metrics = await cdp.value(`(() => {
        const video = document.getElementById('webcam');
        const canvas = document.getElementById('webcam-preview');
        const wrap = document.getElementById('webcam-wrapper');
        const vr = video.getBoundingClientRect(), cr = canvas.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
        const perf = window.__xmasPerf ? window.__xmasPerf() : {};
        return {
          videoPixels: [video.videoWidth, video.videoHeight], videoReady: video.readyState,
          sourceAspect: video.videoWidth / video.videoHeight,
          wrapperCss: [+(wr.width).toFixed(2), +(wr.height).toFixed(2)], wrapperInner: [wrap.clientWidth, wrap.clientHeight],
          canvasCss: [+(cr.width).toFixed(2), +(cr.height).toFixed(2)], canvasPixels: [canvas.width, canvas.height],
          canvasAspect: cr.width / cr.height, opacity: getComputedStyle(wrap).opacity,
          previewDrawn: perf.previewDrawn || 0, diag: window.__xmasDiag(),
        };
      })()`);
      if (metrics.videoReady >= 2 && metrics.previewDrawn >= 8 && metrics.diag.model.includes('就绪')) break;
      await sleep(150);
    }
    if (!(metrics.videoReady >= 2 && metrics.previewDrawn >= 8)) throw new Error('Preview did not render: ' + JSON.stringify(metrics));
    await sleep(450);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const screenshotPath = join(previewDir, `${name}-mobile.png`);
    writeFileSync(screenshotPath, Buffer.from(shot.data, 'base64'));
    const result = {
      case: name, viewport: '390x844 @2x', input: `${width}x${height}`,
      videoPixels: metrics.videoPixels, canvasPixels: metrics.canvasPixels,
      wrapperInnerCss: metrics.wrapperInner, canvasCss: metrics.canvasCss,
      sourceAspect: +metrics.sourceAspect.toFixed(4), displayedAspect: +metrics.canvasAspect.toFixed(4),
      aspectErrorPercent: +(Math.abs(metrics.canvasAspect / metrics.sourceAspect - 1) * 100).toFixed(2),
      previewDrawn: metrics.previewDrawn, model: metrics.diag.model, screenshot: screenshotPath,
    };
    if (runtime) { result.warmup = warmup; result.runtime = await runRuntimeChecks(cdp); }
    if (envelope) result.envelope = await runEnvelopeCheck(cdp, webPort);
    return result;
  } finally {
    if (cdp) cdp.close();
    try { spawnSync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch {}
    try { browser.kill(); } catch {}
    await new Promise((resolveClose) => { if (browser.exitCode !== null) resolveClose(); else { browser.once('exit', resolveClose); setTimeout(resolveClose, 1500); } });
    server.close();
  }
}

if (!existsSync(edge)) throw new Error('Microsoft Edge is required at ' + edge);
if (!existsSync(join(publicDir, 'index.html'))) throw new Error('Run pnpm build in the isolated working copy first');
const results = [];
results.push(await inspectCase({ name: 'portrait-9x16', width: 360, height: 640, runtime: true }));
results.push(await inspectCase({ name: 'landscape-16x9', width: 640, height: 360, envelope: true }));
writeFileSync(join(previewDir, 'webcam-preview-metrics.json'), JSON.stringify(results, null, 2) + '\n');
console.log(JSON.stringify(results, null, 2));
for (const result of results) if (result.aspectErrorPercent > 1.5) throw new Error(`${result.case} aspect error ${result.aspectErrorPercent}% exceeds tolerance`);
const runtime = results.find((result) => result.runtime)?.runtime;
const warmup = results.find((result) => result.warmup)?.warmup;
const envelope = results.find((result) => result.envelope)?.envelope;
if (envelope) {
  const locked = envelope.locked, released = envelope.released;
  if (!(locked.envelopeLocked && locked.dockInert && locked.canvasInert && locked.uiInert && locked.inertCount >= 3 && locked.setupAbsent && released.envelopeHidden && released.lockClassRemoved && !released.dockInert && !released.canvasInert && !released.uiInert && released.inertCount === 0 && released.setupAbsent && released.sceneStarted)) {
    throw new Error('Envelope inert/lifecycle check failed: ' + JSON.stringify(envelope));
  }
}
if (runtime) {
  writeFileSync(join(previewDir, 'runtime-regression-metrics.json'), JSON.stringify(runtime, null, 2) + '\n');
  const checks = [
    ['idle gesture warmup', !!warmup && warmup.ready && warmup.warmupStarted && !warmup.loading],
    ['camera closed', runtime.cameraClosed.ready === false && runtime.cameraClosed.state.tracks.length === 0 && runtime.cameraClosed.videoSrcNull && runtime.cameraClosed.wrapperOpacity === '0' && runtime.cameraClosed.menuText.includes('开启')],
    ['camera reopened with progress', runtime.cameraReopened.ready === true && runtime.cameraReopened.state.tracks.some((track) => track.kind === 'video' && track.readyState === 'live') && runtime.cameraReopened.menuText.includes('关闭') && runtime.cameraReopened.progressEvents.length >= 2 && runtime.cameraReopened.progressEvents.some((event) => event.ratio >= 0.9)],
    ['async Blob encoding', runtime.prepared.blobType === 'image/jpeg' && runtime.prepared.hdBlobType === 'image/jpeg' && runtime.prepared.srcObjectUrl && runtime.prepared.hdObjectUrl && !runtime.prepared.srcIsDataUrl],
    ['Blob IndexedDB storage in isolated namespace', runtime.storage.added === 2 && runtime.storage.saveOk && runtime.storage.storedCount === 2 && runtime.storage.storedBlob && runtime.storage.storedHdBlob && !runtime.storage.storedHasDataUrlField && runtime.storage.namespacedLetter && runtime.storage.legacyLetterKeyUntouched],
    ['restore and transfer', runtime.storage.restoredBlob && runtime.storage.restoredObjectUrl && runtime.storage.transferCount === 2 && runtime.storage.transferIsJpegDataUrl],
    ['legacy data URL migration', runtime.legacyMigration.runtimeObjectUrl && runtime.legacyMigration.lowBlob && runtime.legacyMigration.hdBlob && runtime.legacyMigration.writesBinaryBlobs],
    ['event-driven badge', runtime.storage.badge === '2'],
    ['quota error surfaced', runtime.quotaFailure.ok === false && runtime.quotaFailure.errorName === 'QuotaExceededError' && runtime.quotaFailure.retryVisible && runtime.quotaFailure.toastIsError],
    ['retry save', runtime.retry.errorCleared && runtime.retry.hidden],
    ['focus HUD', runtime.hud.first === '第 1 / 2 张' && runtime.hud.firstVisible && runtime.hud.second === '第 2 / 2 张' && runtime.hud.secondVisible && runtime.hud.hiddenAfterExit],
    ['pinch priority and release protection', runtime.gestureTune.openBeforePinch === 'SCATTER' && runtime.gestureTune.clearsOpenThresholds && runtime.gestureTune.pinchWithStraightIndex === 'FOCUS' && runtime.gestureTune.straightIndexAngle > 150 && runtime.gestureTune.focusedByStraightPinch && runtime.gestureTune.heldPinch === 'FOCUS' && runtime.gestureTune.justReleasedFlag && runtime.gestureTune.shieldDuration === 900 && runtime.gestureTune.protectedAfterRelease && runtime.gestureTune.stillFocusedBeforeOpenHoldEnds && runtime.gestureTune.scatteredAfterDeliberateHold],
    ['music preload policy', runtime.music.beforePreloads.includes('1') && runtime.music.offPreloads.length === 0 && runtime.music.slowPreloads.length === 0],
    ['publish timeout', runtime.publishTimeout.fetches === 1 && !runtime.publishTimeout.buttonDisabled && runtime.publishTimeout.buttonText.includes('发布') && runtime.publishTimeout.toast.includes('超时') && runtime.publishTimeout.toastIsError],
    ['publish oversize preflight', runtime.publishOversize.fetchesBefore === runtime.publishOversize.fetchesAfter && !runtime.publishOversize.buttonDisabled && runtime.publishOversize.toast.includes('5.5 MB')],
    ['completed friend share view', runtime.publishSuccess.successVisible && runtime.publishSuccess.formHidden && runtime.publishSuccess.title.includes('制作完成') && runtime.publishSuccess.completedLink.includes('?to=preview-timeout-test') && runtime.publishSuccess.linkClickableCard && runtime.publishSuccess.nfcBelowLink && runtime.publishSuccess.nfcText.includes('写入 NFC') && runtime.publishSuccess.visibleButtons.includes('xmas-friend-success-copy') && runtime.publishSuccess.visibleButtons.includes('xmas-friend-success-nfc') && !runtime.publishSuccess.visibleButtons.includes('xmas-friend-publish') && !runtime.publishSuccess.visibleButtons.includes('xmas-friend-export') && runtime.publishSuccess.visibleNfcButtons === 1 && runtime.publishSuccess.visibleHintCount === 0 && !runtime.publishSuccess.hasCompatibilityText && runtime.publishSuccess.storedRecord && runtime.publishSuccess.storedRecord.version === 2 && runtime.publishSuccess.storedRecord.slug === 'preview-timeout-test' && runtime.publishSuccess.legacyCompletedKeyUntouched && runtime.publishSuccess.reopenedSuccess && runtime.publishSuccess.resetAfterClear && runtime.publishSuccess.nfcRecord && runtime.publishSuccess.nfcRecord.recordType === 'url' && runtime.publishSuccess.nfcRecord.data === runtime.publishSuccess.completedLink],
    ['mobile direct URL share', runtime.directShare.displayedUrl === runtime.directShare.expectedUrl && runtime.directShare.primaryText.includes('分享给朋友') && runtime.directShare.htmlButtonDisplay === 'none' && runtime.directShare.nativeUrl === runtime.directShare.expectedUrl && !runtime.directShare.nativeHasFiles && runtime.directShare.nativeTitle.includes('通用页面') && runtime.directShare.fallbackCopiedUrl === runtime.directShare.expectedUrl && runtime.directShare.fallbackToast.includes('已复制通用链接')],
    ['delete individual and all photos', runtime.photoDeletion.managerVisible && runtime.photoDeletion.managerInitialRows === 2 && runtime.photoDeletion.afterOne.rows === 1 && runtime.photoDeletion.afterOne.count === 1 && runtime.photoDeletion.afterOne.badge === '1' && runtime.photoDeletion.afterOne.stored === 1 && runtime.photoDeletion.afterOne.toast.includes('已删除这张照片') && runtime.photoDeletion.afterAll.rows === 0 && runtime.photoDeletion.afterAll.emptyVisible && runtime.photoDeletion.afterAll.count === 0 && runtime.photoDeletion.afterAll.badge === '0' && runtime.photoDeletion.afterAll.stored === 0 && runtime.photoDeletion.afterAll.clearDisabled && runtime.photoDeletion.afterAll.toast.includes('已删除全部 1 张照片') && runtime.photoDeletion.afterAll.letterKept],
  ];
  const failed = checks.filter(([, ok]) => !ok).map(([name]) => name);
  if (failed.length) throw new Error('Runtime regression checks failed: ' + failed.join(', '));
}
rmSync(tmpDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
