const CACHE_NAME = 'wukong-pos-2in1-v101';
const CDN_CACHE_NAME = 'wukong-pos-cdn-v101';
const CORE_ASSETS = [
  './pos_2in1_wukong.html',
  './wukong_order_sheet_a4.html',
  './manifest_2in1.json',
  './icon-192.png',
  './icon-512.png'
];
const TRUSTED_CDN_HOSTS = new Set([
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS).catch(() => {}))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => (k.startsWith('wukong-pos-2in1-') && k !== CACHE_NAME) || (k.startsWith('wukong-pos-cdn-') && k !== CDN_CACHE_NAME))
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Cache trusted static CDN libraries (Tailwind, Supabase JS, Google Fonts) for true offline PWA resilience
  if (url.origin !== self.location.origin) {
    if (TRUSTED_CDN_HOSTS.has(url.hostname)) {
      event.respondWith(
        caches.open(CDN_CACHE_NAME).then((cache) =>
          cache.match(req).then((cached) => {
            const net = fetch(req).then((res) => {
              if (res && (res.ok || res.type === 'opaque')) {
                cache.put(req, res.clone()).catch(() => {});
              }
              return res;
            }).catch(() => cached);
            return cached || net;
          })
        )
      );
    }
    return;
  }

  if (url.pathname.endsWith('/sw_2in1.js')) return;

  if (req.mode === 'navigate' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((m) => m || caches.match('./pos_2in1_wukong.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const net = fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || net;
    })
  );
});
