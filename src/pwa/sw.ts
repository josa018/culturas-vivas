import { PWA_CACHE_TOKENS, SW_ROUTE_STRATEGY } from "./constants";
import { buildPartialContentResponse } from "./range-response";
import { classifySwRequest } from "./sw-routing";

const SW_RUNTIME_TOKENS = {
  ROOT_INDEX_PATH: "/index.html",
  HEADER_RANGE: "Range",
  NAVIGATE_MODE: "navigate",
  STATUS_SERVICE_UNAVAILABLE: 503,
  CONTENT_TYPE_JSON: "application/json; charset=utf-8",
  OFFLINE_CATALOG_ERROR_JSON: JSON.stringify({
    error: "Offline and no cached catalog available.",
  }),
} as const;

export interface SwCacheLike {
  match(request: RequestInfo | URL): Promise<Response | undefined>;
  put(request: RequestInfo | URL, response: Response): Promise<void>;
}

export interface SwCacheStorageLike {
  open(cacheName: string): Promise<SwCacheLike>;
  keys(): Promise<string[]>;
  delete(cacheName: string): Promise<boolean>;
}

export interface SwInstallDeps {
  readonly cacheStorage: SwCacheStorageLike;
  readonly fetchImpl: typeof fetch;
}

export interface SwActivateDeps {
  readonly cacheStorage: SwCacheStorageLike;
}

export interface SwFetchDeps {
  readonly origin: string;
  readonly cacheStorage: SwCacheStorageLike;
  readonly fetchImpl: typeof fetch;
  readonly knownMediaOrigins?: readonly string[];
}

interface PrecacheManifestPayload {
  readonly assets?: readonly string[];
}

const ACTIVE_CACHE_NAMES = new Set<string>([
  PWA_CACHE_TOKENS.APP_SHELL_CACHE,
  PWA_CACHE_TOKENS.API_CATALOG_CACHE,
  PWA_CACHE_TOKENS.MEDIA_OFFLINE_CACHE,
]);

/**
 * Precaches versioned app-shell assets from precache-manifest.json on SW install.
 */
export async function handleSwInstall(deps: SwInstallDeps): Promise<void> {
  const cache = await deps.cacheStorage.open(PWA_CACHE_TOKENS.APP_SHELL_CACHE);
  try {
    const manifestResponse = await deps.fetchImpl(
      PWA_CACHE_TOKENS.PRECACHE_MANIFEST_URL,
      { cache: "no-store" },
    );
    if (!manifestResponse.ok) {
      return;
    }
    const payload = (await manifestResponse.json()) as PrecacheManifestPayload;
    const assets = Array.isArray(payload.assets) ? payload.assets : [];
    for (const assetPath of assets) {
      try {
        const assetResponse = await deps.fetchImpl(assetPath);
        if (assetResponse.ok) {
          await cache.put(assetPath, assetResponse);
        }
      } catch {
        // Skip individual asset failure so one transient hiccup does not brick SW installation
      }
    }
  } catch {
    // Graceful degradation when manifest is unavailable (e.g., dev server)
  }
}

/**
 * Prunes obsolete Culturas Vivas caches while leaving unrelated origin caches untouched.
 */
export async function handleSwActivate(deps: SwActivateDeps): Promise<void> {
  const existingKeys = await deps.cacheStorage.keys();
  const obsoleteKeys = existingKeys.filter(
    (key) =>
      key.startsWith(PWA_CACHE_TOKENS.CACHE_PREFIX) &&
      !ACTIVE_CACHE_NAMES.has(key),
  );
  await Promise.all(obsoleteKeys.map((key) => deps.cacheStorage.delete(key)));
}

/**
 * Routes incoming fetch requests according to classifySwRequest().
 * Returns undefined for NETWORK_ONLY requests so the browser handles them directly.
 */
export async function handleSwFetch(
  request: Request,
  deps: SwFetchDeps,
): Promise<Response | undefined> {
  let pathname = "/";
  try {
    pathname = new URL(request.url, deps.origin).pathname;
  } catch {
    return undefined;
  }

  const strategy = classifySwRequest({
    url: request.url,
    method: request.method,
    origin: deps.origin,
    pathname,
    destination: request.destination,
    knownMediaOrigins: deps.knownMediaOrigins,
  });

  if (strategy === SW_ROUTE_STRATEGY.NETWORK_ONLY) {
    return undefined;
  }

  if (strategy === SW_ROUTE_STRATEGY.API_NETWORK_FIRST) {
    const apiCache = await deps.cacheStorage.open(
      PWA_CACHE_TOKENS.API_CATALOG_CACHE,
    );
    try {
      const networkResponse = await deps.fetchImpl(request);
      if (networkResponse.ok) {
        await apiCache.put(request.url, networkResponse.clone());
      }
      return networkResponse;
    } catch {
      const cached = await apiCache.match(request.url);
      if (cached) {
        return cached;
      }
      return new Response(SW_RUNTIME_TOKENS.OFFLINE_CATALOG_ERROR_JSON, {
        status: SW_RUNTIME_TOKENS.STATUS_SERVICE_UNAVAILABLE,
        headers: { "Content-Type": SW_RUNTIME_TOKENS.CONTENT_TYPE_JSON },
      });
    }
  }

  if (strategy === SW_ROUTE_STRATEGY.MEDIA_CACHE_FIRST_RANGE) {
    const mediaCache = await deps.cacheStorage.open(
      PWA_CACHE_TOKENS.MEDIA_OFFLINE_CACHE,
    );
    const cachedMedia = await mediaCache.match(request.url);
    if (cachedMedia) {
      const rangeHeader = request.headers.get(SW_RUNTIME_TOKENS.HEADER_RANGE);
      return buildPartialContentResponse(cachedMedia, rangeHeader);
    }
    // Never auto-cache large R2 videos during casual visitor browsing
    return deps.fetchImpl(request);
  }

  // PRECACHE_FIRST for same-origin app shell & static assets
  const shellCache = await deps.cacheStorage.open(
    PWA_CACHE_TOKENS.APP_SHELL_CACHE,
  );
  const cachedShell = await shellCache.match(request.url);
  if (cachedShell) {
    return cachedShell;
  }

  try {
    const networkResponse = await deps.fetchImpl(request);
    if (networkResponse.ok && networkResponse.type === "basic") {
      await shellCache.put(request.url, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    if (request.mode === SW_RUNTIME_TOKENS.NAVIGATE_MODE) {
      const fallbackIndex = await shellCache.match(
        `${deps.origin}${SW_RUNTIME_TOKENS.ROOT_INDEX_PATH}`,
      );
      if (fallbackIndex) {
        return fallbackIndex;
      }
      const relativeIndex = await shellCache.match(
        SW_RUNTIME_TOKENS.ROOT_INDEX_PATH,
      );
      if (relativeIndex) {
        return relativeIndex;
      }
    }
    throw new TypeError("Offline and asset not found in cache");
  }
}

interface ServiceWorkerGlobalLike {
  readonly location: { readonly origin: string };
  readonly clients?: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: string, listener: (event: unknown) => void): void;
}

interface ExtendableEventLike {
  waitUntil(promise: Promise<unknown>): void;
}

interface FetchEventLike {
  readonly request: Request;
  respondWith(response: Promise<Response> | Response): void;
}

function attachServiceWorkerListeners(): void {
  const swSelf = globalThis as unknown as Partial<ServiceWorkerGlobalLike>;
  if (
    typeof swSelf.addEventListener !== "function" ||
    typeof swSelf.skipWaiting !== "function" ||
    typeof caches === "undefined"
  ) {
    return;
  }

  swSelf.addEventListener("install", (rawEvent: unknown) => {
    const event = rawEvent as ExtendableEventLike;
    event.waitUntil(
      handleSwInstall({
        cacheStorage: caches,
        fetchImpl: fetch.bind(globalThis),
      }).then(() => swSelf.skipWaiting?.()),
    );
  });

  swSelf.addEventListener("activate", (rawEvent: unknown) => {
    const event = rawEvent as ExtendableEventLike;
    event.waitUntil(
      handleSwActivate({ cacheStorage: caches }).then(() =>
        swSelf.clients?.claim(),
      ),
    );
  });

  swSelf.addEventListener("fetch", (rawEvent: unknown) => {
    const event = rawEvent as FetchEventLike;
    const origin = swSelf.location?.origin ?? "";
    let pathname = "/";
    try {
      pathname = new URL(event.request.url, origin).pathname;
    } catch {
      return;
    }

    const strategy = classifySwRequest({
      url: event.request.url,
      method: event.request.method,
      origin,
      pathname,
      destination: event.request.destination,
    });
    if (strategy === SW_ROUTE_STRATEGY.NETWORK_ONLY) {
      return;
    }

    event.respondWith(
      handleSwFetch(event.request, {
        origin,
        cacheStorage: caches,
        fetchImpl: fetch.bind(globalThis),
      }).then((response) => response ?? fetch(event.request)),
    );
  });
}

attachServiceWorkerListeners();
