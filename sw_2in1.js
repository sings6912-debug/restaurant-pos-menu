const CACHE_PREFIX = 'wukong-pos-2in1-';
const CACHE_NAME = 'wukong-pos-2in1-v37';
const CORE_ASSETS = [
  './pos_2in1_wukong.html',
  './print_2in1.js',
  './manifest_2in1.json',
  './icon-192.png',
  './icon-512.png'
];

const OPTIONAL_CDN_ASSETS = [
  'https://cdn.tailwindcss.com',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(CORE_ASSETS.map((u) => cache.add(u)));
      await Promise.all(
        OPTIONAL_CDN_ASSETS.map(async (url) => {
          try {
            const res = await fetch(new Request(url, { mode: 'no-cors' }));
            if (res) await cache.put(url, res);
          } catch (_) {}
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys
        .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
        .map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never cache live Supabase API calls, Telegram API, or Local Print Bridge
  if (
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('telegram.org') ||
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1'
  ) {
    return;
  }

  // Only handle HTML navigation for WuKong 2-in-1 (do NOT hijack index.html / menu.html / welcome.html!)
  if (url.pathname.endsWith('.html') || req.mode === 'navigate') {
    const isWuKongPage = url.pathname.endsWith('/pos_2in1_wukong.html') || url.pathname === '/pos_2in1_wukong.html' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
    if (!isWuKongPage) {
      return;
    }
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./pos_2in1_wukong.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('./pos_2in1_wukong.html'))
    );
    return;
  }

  // Only handle WuKong assets & external CDN scripts/fonts
  const isSameOrigin = url.origin === self.location.origin;
  const isWuKongAsset = /\/(print_2in1\.js|manifest_2in1\.json|icon-192\.png|icon-512\.png)$/i.test(url.pathname);
  if (isSameOrigin && !isWuKongAsset) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const net = fetch(req).then((res) => {
        if (res && (res.status === 200 || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || net;
    })
  );
});
