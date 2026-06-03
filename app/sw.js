// LM App v0.2 service worker (simple, versioned)
const CACHE_NAME = "lm-app-v0.2-cache-3";
const ASSETS = [
  "./index.html",
  "./styles.css",
  "./app.js",
  "./vault.js",
  "./manifest.webmanifest"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map(k => (k !== CACHE_NAME ? caches.delete(k) : Promise.resolve())));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Don't cache cross-origin or non-http(s) requests (e.g., browser extensions)
  if (url.origin !== self.location.origin || (url.protocol !== "http:" && url.protocol !== "https:")) {
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req, { ignoreSearch: true });
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok) cache.put(req, fresh.clone());
      return fresh;
    } catch (e) {
      return cached || new Response("Offline", { status: 503 });
    }
  })());
});