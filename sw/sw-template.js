/*
 * Klondike Keyboard service worker.
 *
 * Generated at build time: the precache placeholder below becomes the list of
 * files this build actually produced, and the version placeholder a hash of
 * them. Nothing here is fetched lazily, so once install finishes the game is
 * playable with no network.
 *
 * Strategy:
 *  - navigation: network first, so a new deployment is picked up, falling back
 *    to the cached shell when offline;
 *  - other same-origin GETs: cache first, because build filenames are hashed and
 *    therefore immutable.
 */

const CACHE = 'klondike-keyboard-__CACHE_VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL = __SHELL__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // `addAll` is atomic: if any file fails, install fails and the previous
      // worker stays active rather than leaving a half-usable cache.
      await cache.addAll(PRECACHE);
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Drop caches from older builds; the active worker's cache is kept.
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)));

      // Take over open tabs immediately so the very next request is cached.
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only same-origin GETs are cached or intercepted; anything else (and every
  // non-GET) goes straight to the network untouched.
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          // Keep the shell fresh for the next offline start.
          const cache = await caches.open(CACHE);
          cache.put(SHELL, response.clone());
          return response;
        } catch {
          // `ignoreVary` is required, not an optimisation. Vite serves assets
          // with `Vary: Origin`, and the built HTML asks for the script with
          // `crossorigin`, so the parser's request carries an `Origin` header
          // while the precached copy does not. Honouring `Vary` makes the stored
          // response not match its own URL, and the game would fail to load
          // offline even though every file is present in the cache.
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
      // See the navigation handler: `Vary: Origin` would otherwise stop a
      // precached asset from matching the request the browser actually makes.
      const cached = await caches.match(request, { ignoreVary: true });
      if (cached) return cached;

      const response = await fetch(request);
      // A same-origin asset that was not precached (for example one added by a
      // later deploy) is stored, so the next offline visit still works.
      if (response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE);
        // Stored against the URL alone, so `ignoreVary` above can find it.
        cache.put(new Request(request.url), response.clone());
      }
      return response;
    })()
  );
});
