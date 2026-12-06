/* global __CORE__ */
/* Scarcies Studio offline service worker (web build only; the Windows app never registers it).
 * Built by scripts/vite-offline.ts: __VERSION__ and __CORE__ are filled in at build time.
 *
 * - Install: the app's core files go into this version's cache. Files the previous
 *   version already had (same name = same content, names carry a hash) are copied
 *   across instead of downloaded again, so an update only costs the changed files.
 * - Fetch: anything from this site is answered from the cache first, so the app opens
 *   with no signal; files not cached yet (the 3D mirror, the mannequins) are fetched
 *   once and kept.
 * - Activate: older versions' caches are removed. A new version is used from the next
 *   time the app is opened, never in the middle of work.
 */
const VERSION = '__VERSION__';
const CORE = __CORE__;
const CACHE = `scarcies-${VERSION}`;

async function fromOldCaches(url) {
  for (const name of await caches.keys()) {
    if (name === CACHE || !name.startsWith('scarcies-')) continue;
    const hit = await (await caches.open(name)).match(url);
    if (hit) return hit;
  }
  return null;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const path of CORE) {
        const url = new URL(path, self.registration.scope).href;
        const hashed = /\/assets\//.test(url);
        const old = hashed ? await fromOldCaches(url) : null;
        if (old) await cache.put(url, old);
        // hashed files never change, so the browser's own copy from loading the page is
        // as good as a fresh one (no second download); pages are always fetched fresh
        else await cache.add(new Request(url, { cache: hashed ? 'default' : 'reload' }));
      }
      // carry over the lazily loaded chunks the last version kept (mannequins, 3D mirror)
      for (const name of await caches.keys()) {
        if (name === CACHE || !name.startsWith('scarcies-')) continue;
        const old = await caches.open(name);
        for (const req of await old.keys()) {
          if (/\/assets\//.test(req.url) && !(await cache.match(req))) await cache.put(req, await old.match(req));
        }
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('scarcies-') && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // opening a page gets this version's copy of it (the studio or the tutorials);
      // any other address of the site gets the studio
      if (req.mode === 'navigate') {
        const page = (await cache.match(url.origin + url.pathname, { ignoreSearch: true })) ?? (await cache.match(new URL('./', self.registration.scope).href));
        if (page) return page;
      }
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && /\/assets\//.test(url.pathname)) await cache.put(req, res.clone());
      return res;
    })(),
  );
});
