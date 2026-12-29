const CACHE_NAME = 'drakonia-v2';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-64.png',
  './art/title_banner.webp',
  './art/citadel_panorama.webp',
  './art/arena_ash_plains.webp',
  './art/arena_volcanic_siege.webp',
  './art/hero_aldric.webp',
  './art/hero_kaelen.webp',
  './art/hero_vaelora.webp',
  './art/hero_ignis_rex.webp',
  './art/unit_kobold.webp',
  './art/unit_ember_archer.webp',
  './art/unit_ash_drake.webp',
  './art/unit_draconid_knight.webp',
  './art/unit_flame_priestess.webp',
  './art/unit_ancient_dragon.webp',
  './art/enemy_goblin_raider.webp',
  './art/enemy_obsidian_golem.webp',
  './art/enemy_bone_wyvern.webp',
  './art/enemy_dread_lord.webp',
  './art/relic_wyrm_crown.webp',
  './art/relic_ember_blade.webp',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        PRECACHE_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined),
        ),
      ),
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const cloneReq = response.clone();
            const cloneIdx = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, cloneReq);
              cache.put('./index.html', cloneIdx);
            });
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match('./index.html'))
            .then((fallback) => fallback || Response.error()),
        ),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => {
          if (request.destination === 'document') {
            return caches.match('./index.html').then((fallback) => fallback || Response.error());
          }
          return Response.error();
        });
    }),
  );
});
