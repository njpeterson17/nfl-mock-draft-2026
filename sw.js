/**
 * NockDraft service worker.
 * Pages and data: network first, cached copy when offline.
 * Images: cached copy first, refreshed in the background.
 * Other sites' requests (ads, fonts, CDNs) are left to the browser.
 */
const CACHE = 'nockdraft-v4';
const CORE = ['/', '/2026/', '/404.html', '/favicon.svg', '/manifest.json', '/src/css/nock.css', '/src/css/nock-legacy.css'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // One missing file must not stop the others from being cached
      .then((cache) => Promise.allSettled(CORE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(request.destination === 'image' ? imageFirst(event) : networkFirst(event));
});

async function fetchAndCache(event) {
  const response = await fetch(event.request);
  if (response.status === 200) {
    const copy = response.clone();
    event.waitUntil(caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {}));
  }
  return response;
}

async function imageFirst(event) {
  const cached = await caches.match(event.request);
  const fresh = fetchAndCache(event);
  if (!cached) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return cached;
}

async function networkFirst(event) {
  try {
    return await fetchAndCache(event);
  } catch (error) {
    const cached = await caches.match(event.request, { ignoreSearch: event.request.mode === 'navigate' });
    if (cached) return cached;
    if (event.request.mode === 'navigate') return offlinePage();
    throw error;
  }
}

function offlinePage() {
  return new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Offline | NockDraft</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:12px;padding:24px;background:#0b1f3a;color:#fff;font:18px/1.5 Barlow,system-ui,sans-serif}
h1{margin:0;font:italic 900 3rem/1 "Barlow Condensed","Arial Narrow",sans-serif;text-transform:uppercase}p{margin:0;max-width:36ch}a{color:#fff}</style></head>
<body><h1>You're offline</h1><p>This page hasn't been saved on your device yet. Reconnect and try again, or go to the <a href="/">home page</a>.</p></body></html>`,
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
