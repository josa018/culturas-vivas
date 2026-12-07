export const PWA_SHELL_TOKENS = {
  MANIFEST_PATH: "/manifest.webmanifest",
  SERVICE_WORKER_PATH: "/sw.js",
  SERVICE_WORKER_SCOPE: "/",
  THEME_COLOR: "#0B0F17",
  APP_NAME: "Culturas Vivas",
  APP_SHORT_NAME: "Culturas Vivas",
} as const;

export const PWA_CACHE_TOKENS = {
  APP_SHELL_CACHE: "cv-app-shell-v1",
  API_CATALOG_CACHE: "cv-api-catalog-v1",
  MEDIA_OFFLINE_CACHE: "cv-media-offline-v1",
  CACHE_PREFIX: "cv-",
  PRECACHE_MANIFEST_URL: "/precache-manifest.json",
  MEDIA_SYNC_CONCURRENCY: 2,
  MEDIA_FETCH_TIMEOUT_MS: 30000,
  NETWORK_ONLY_PREFIXES: [
    "/admin",
    "/api/admin",
    "/api/session",
    "/api/survey",
  ] as readonly string[],
  API_NETWORK_FIRST_PATHS: ["/api/media", "/api/audio"] as readonly string[],
  MEDIA_FILE_EXTENSIONS: [
    ".mp4",
    ".webm",
    ".mp3",
    ".m4a",
    ".ogg",
    ".wav",
    ".webp",
    ".jpg",
    ".jpeg",
    ".png",
    ".avif",
  ] as readonly string[],
  MEDIA_DESTINATIONS: ["video", "audio", "image"] as readonly string[],
} as const;

export const SW_ROUTE_STRATEGY = {
  NETWORK_ONLY: "NETWORK_ONLY",
  API_NETWORK_FIRST: "API_NETWORK_FIRST",
  PRECACHE_FIRST: "PRECACHE_FIRST",
  MEDIA_CACHE_FIRST_RANGE: "MEDIA_CACHE_FIRST_RANGE",
} as const;

export type SwRouteStrategy =
  (typeof SW_ROUTE_STRATEGY)[keyof typeof SW_ROUTE_STRATEGY];

