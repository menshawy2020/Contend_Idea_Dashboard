/* Service worker: makes the studio installable and opens fast.
   App files: network first, cached copy if offline. Supabase data is never cached. */
const CACHE = "ccs-shell-v7";
const SHELL = ["./", "index.html", "app.js?v=3", "auth.js?v=6", "auth.css?v=5", "config.js?v=5", "planner.js?v=1", "planner.css?v=1", "publish.js?v=1", "publish.css?v=1",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return; // Supabase, CDN, fonts: straight to network
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: url.pathname.endsWith("/") }).then((r) => r || caches.match("index.html")))
  );
});
