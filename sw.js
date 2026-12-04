/* global OFFLINE_BUILD, OFFLINE_FILES */
importScripts('offline-files.js');

const scope = self.registration.scope;
const prefix = 'shangkai-review:' + scope + ':';
const cacheName = prefix + OFFLINE_BUILD;
const assets = new Set(OFFLINE_FILES.map(file => new URL(file, scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(OFFLINE_FILES.map(file => new Request(new URL(file, scope), { cache: 'reload' })))
  ).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)))
  ).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (event.request.mode === 'navigate' && (url.href === scope || url.href === scope + 'index.html')) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      await cache.match(scope + 'index.html') || fetch(event.request)
    ));
  } else if (assets.has(url.href)) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      await cache.match(event.request) || fetch(event.request)
    ));
  }
});
