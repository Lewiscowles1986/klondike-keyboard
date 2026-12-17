/* Klondike Keyboard service worker: build-time placeholders become the real precache list and its hash (D25). */

const CACHE = 'klondike-keyboard-__CACHE_VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL = __SHELL__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // `addAll` is atomic: a failure leaves the previous worker active rather than a half-usable cache.
      await cache.addAll(PRECACHE);
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)));

      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only same-origin GETs are intercepted.
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          const cache = await caches.open(CACHE);
          cache.put(SHELL, response.clone());
          return response;
        } catch {
          // `ignoreVary` is required for the reason in `sw/README.md`, not an optimisation (D26).
          const cached = await caches.match(SHELL, { ignoreVary: true });
          if (cached) return cached;
          throw new Error('Offline and the app shell is not cached');
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      // `Vary: Origin` would otherwise stop a precached asset matching the real request (D26).
      const cached = await caches.match(request, { ignoreVary: true });
      if (cached) return cached;

      const response = await fetch(request);
      // Stored against the URL alone, so the `ignoreVary` match above can find it.
      if (response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE);
        cache.put(new Request(request.url), response.clone());
      }
      return response;
    })()
  );
});
