/* sw.js — keeps the app working offline. Bump VERSION on every release. */
const VERSION = "raven2fa-v1.0.0";
const FILES = [
  "./", "index.html", "manifest.webmanifest", "css/style.css",
  "js/otp.js", "js/vault.js", "js/qr.js", "js/sites.js", "js/i18n.js", "js/app.js",
  "data/sites.js", "data/sites-full.js", "vendor/jsQR.js",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png",
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // never touch other sites
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
