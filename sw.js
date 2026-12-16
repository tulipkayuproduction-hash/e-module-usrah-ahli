/* Service Worker - E-Modul Usrah Ahli
   Naikkan VERSION setiap kali anda mengemas kini kandungan supaya pengguna mendapat versi baharu. */
const VERSION = "emodul-v4.0.0";
const ASSETS = [
  "./", "./index.html", "./manifest.webmanifest",
  "./css/style.css",
  "./js/config.js", "./js/auth.js", "./js/vendor/firebase-app-compat.js", "./js/vendor/firebase-auth-compat.js", "./js/content-1-3.js", "./js/content-4-6.js", "./js/app.js",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png", "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // Jangan cache panggilan ke Google Apps Script / API luaran
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Stale-while-revalidate untuk fail aplikasi
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(e.request, { ignoreSearch: true });
      const network = fetch(e.request).then((res) => {
        if (res && res.ok) cache.put(e.request, res.clone());
        return res;
      }).catch(() => cached || cache.match("./index.html"));
      return cached || network;
    })
  );
});
