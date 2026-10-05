/* Service worker PWA — Fourrière Municipale
 * Stratégie :
 *  - App shell (HTML/JS/CSS/icônes) : cache-first avec revalidation.
 *  - Convex HTTPS : network-only (jamais mis en cache — données sensibles).
 *  - WebSocket Convex : ignoré (le SW ne les intercepte pas).
 *  - Navigation hors ligne : fallback sur la page d'accueil en cache.
 */
const VERSION = "v1";
const SHELL_CACHE = `parc-shell-${VERSION}`;
const RUNTIME_CACHE = `parc-runtime-${VERSION}`;

const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/logo.svg",
  "/pwa-icon-192.png",
  "/pwa-icon-512.png",
  "/pwa-icon-maskable-512.png",
  "/apple-touch-icon.png",
  "/favicon-32.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Jamais de cache pour les données Convex (POST/GET API HTTPS)
  if (url.hostname.endsWith(".convex.cloud") || url.hostname.endsWith(".convex.site")) {
    return;
  }

  // Navigations : cache-first avec fallback index.html hors ligne
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then((c) => c.put("/index.html", copy));
          return response;
        })
        .catch(() =>
          caches.match("/index.html").then((r) => r || caches.match("/")),
        ),
    );
    return;
  }

  // Mêmes origines (assets buildés) : stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(RUNTIME_CACHE).then((c) => c.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
  }
});

/* Reçoit le message "SKIP_WAITING" du bouton « Mettre à jour » */
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});
