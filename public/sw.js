/*
 * RBD Farm and Resort service worker.
 * - Pages always come from the network. Offline, visitors see /offline.
 * - Only build files and pictures are cached. Bookings, prices, sign-in and
 *   admin responses are never stored, and bookings are never queued offline.
 */
const VERSION = "v2";
const SHELL = `rbd-shell-${VERSION}`;
const FILES = `rbd-files-${VERSION}`;
const MAX_FILES = 160;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL);
      await shell.addAll(["/offline", "/icons/icon-192.png", "/images/facilities/sunset.webp"].map((u) => new Request(u, { cache: "reload" })));
      // The offline page needs its own styles and scripts, or its button would do nothing.
      const html = await (await shell.match("/offline")).text();
      await shell.addAll([...new Set(html.match(/\/_next\/static\/[^"'\\\s)]+\.(?:css|js|woff2)/g) || [])]);
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = [SHELL, FILES];
      await Promise.all((await caches.keys()).filter((k) => k.startsWith("rbd-") && !keep.includes(k)).map((k) => caches.delete(k)));
      await self.registration.navigationPreload?.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

async function store(request, response) {
  const cache = await caches.open(FILES);
  await cache.put(request, response);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_FILES)).map((k) => cache.delete(k)));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return (await event.preloadResponse) || (await fetch(request));
        } catch {
          return (await caches.match("/offline")) || Response.error();
        }
      })(),
    );
    return;
  }

  // Hashed build files never change: cache first.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok) event.waitUntil(store(request, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }

  // Site pictures: show the saved copy at once and refresh it in the background.
  const picture = url.pathname.startsWith("/images/") || url.pathname.startsWith("/icons/") || (url.pathname === "/_next/image" && (url.searchParams.get("url") || "").startsWith("/images/"));
  if (picture) {
    event.respondWith(
      caches.match(request).then((hit) => {
        const fresh = fetch(request).then((res) => {
          if (res.ok) event.waitUntil(store(request, res.clone()));
          return res;
        });
        if (!hit) return fresh;
        event.waitUntil(fresh.catch(() => undefined));
        return hit;
      }),
    );
  }
});
