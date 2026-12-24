const VERSION = "0711561c41";
const CACHE = 'xmas-v2-' + VERSION;
const PRECACHE = ["./index.html","./app.befdf138e5.js","./vendor/fonts/cinzel.woff2"];
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).catch(() => {}));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('xmas-v2-') && key !== CACHE).map((key) => caches.delete(key)))));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      if (response && response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put('./index.html', copy)); }
      return response;
    }).catch(() => caches.match('./index.html')));
    return;
  }
  if (request.headers.has('range')) return;
  if (url.pathname.includes('/friends/') || url.pathname.includes('/assets/') || url.pathname.endsWith('/sw.js')) return;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(request).then((hit) => {
    if (hit) return hit;
    return fetch(request).then((response) => {
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    });
  })).catch(() => fetch(request)));
});