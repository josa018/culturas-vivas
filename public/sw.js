const NETWORK_ONLY_PREFIXES = ["/admin", "/api/"];

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }
  const url = new URL(request.url);
  if (
    url.origin === self.location.origin &&
    NETWORK_ONLY_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))
  ) {
    return;
  }
  // Base installable pass-through handler; full offline precache & Range 206 added in pwa-offline-library-mode.
});
