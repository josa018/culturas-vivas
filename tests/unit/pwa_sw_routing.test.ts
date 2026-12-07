import { describe, expect, it, vi } from "vitest";
import { PWA_CACHE_TOKENS, SW_ROUTE_STRATEGY } from "../../src/pwa/constants";
import { handleSwActivate, handleSwFetch } from "../../src/pwa/sw";
import { classifySwRequest } from "../../src/pwa/sw-routing";

const APP_ORIGIN = "https://culturasvivas.mx";
const R2_ORIGIN = "https://media.culturasvivas.mx";

describe("PWA Service Worker pure request routing classifier", () => {
  it("enforces NETWORK_ONLY on non-GET, /admin, /api/admin/*, /api/session/*, and /api/survey/*", () => {
    expect(
      classifySwRequest({
        url: `${APP_ORIGIN}/admin`,
        method: "GET",
        origin: APP_ORIGIN,
        pathname: "/admin",
        destination: "document",
        knownMediaOrigins: [R2_ORIGIN],
      }),
    ).toBe(SW_ROUTE_STRATEGY.NETWORK_ONLY);

    expect(
      classifySwRequest({
        url: `${APP_ORIGIN}/admin/login`,
        method: "GET",
        origin: APP_ORIGIN,
        pathname: "/admin/login",
        destination: "document",
        knownMediaOrigins: [R2_ORIGIN],
      }),
    ).toBe(SW_ROUTE_STRATEGY.NETWORK_ONLY);

    expect(
      classifySwRequest({
        url: `${APP_ORIGIN}/api/admin/stats`,
        method: "GET",
        origin: APP_ORIGIN,
        pathname: "/api/admin/stats",
        destination: "",
        knownMediaOrigins: [R2_ORIGIN],
      }),
    ).toBe(SW_ROUTE_STRATEGY.NETWORK_ONLY);

    expect(
      classifySwRequest({
        url: `${APP_ORIGIN}/api/session/start`,
        method: "POST",
        origin: APP_ORIGIN,
        pathname: "/api/session/start",
        destination: "",
        knownMediaOrigins: [R2_ORIGIN],
      }),
    ).toBe(SW_ROUTE_STRATEGY.NETWORK_ONLY);

    expect(
      classifySwRequest({
        url: `${APP_ORIGIN}/api/survey/submit`,
        method: "POST",
        origin: APP_ORIGIN,
        pathname: "/api/survey/submit",
        destination: "",
        knownMediaOrigins: [R2_ORIGIN],
      }),
    ).toBe(SW_ROUTE_STRATEGY.NETWORK_ONLY);

    expect(
      classifySwRequest({
        url: `${APP_ORIGIN}/api/media`,
        method: "POST",
        origin: APP_ORIGIN,
        pathname: "/api/media",
        destination: "",
        knownMediaOrigins: [R2_ORIGIN],
      }),
    ).toBe(SW_ROUTE_STRATEGY.NETWORK_ONLY);
  });

  it("routes /api/media and /api/audio GET requests to API_NETWORK_FIRST", () => {
    expect(
      classifySwRequest({
        url: `${APP_ORIGIN}/api/media`,
        method: "GET",
        origin: APP_ORIGIN,
        pathname: "/api/media",
        destination: "",
        knownMediaOrigins: [R2_ORIGIN],
      }),
    ).toBe(SW_ROUTE_STRATEGY.API_NETWORK_FIRST);

    expect(
      classifySwRequest({
        url: `${APP_ORIGIN}/api/audio?roomId=wixarika`,
        method: "GET",
        origin: APP_ORIGIN,
        pathname: "/api/audio",
        destination: "",
        knownMediaOrigins: [R2_ORIGIN],
      }),
    ).toBe(SW_ROUTE_STRATEGY.API_NETWORK_FIRST);
  });

  it("routes same-origin app shell & static assets to PRECACHE_FIRST", () => {
    expect(
      classifySwRequest({
        url: `${APP_ORIGIN}/`,
        method: "GET",
        origin: APP_ORIGIN,
        pathname: "/",
        destination: "document",
        knownMediaOrigins: [R2_ORIGIN],
      }),
    ).toBe(SW_ROUTE_STRATEGY.PRECACHE_FIRST);

    expect(
      classifySwRequest({
        url: `${APP_ORIGIN}/models/wixarika-artifact.glb`,
        method: "GET",
        origin: APP_ORIGIN,
        pathname: "/models/wixarika-artifact.glb",
        destination: "",
        knownMediaOrigins: [R2_ORIGIN],
      }),
    ).toBe(SW_ROUTE_STRATEGY.PRECACHE_FIRST);
  });

  it("routes cross-origin R2 media and media-like extensions to MEDIA_CACHE_FIRST_RANGE", () => {
    expect(
      classifySwRequest({
        url: `${R2_ORIGIN}/rooms/wixarika/arte/clip.mp4`,
        method: "GET",
        origin: APP_ORIGIN,
        pathname: "/rooms/wixarika/arte/clip.mp4",
        destination: "video",
        knownMediaOrigins: [R2_ORIGIN],
      }),
    ).toBe(SW_ROUTE_STRATEGY.MEDIA_CACHE_FIRST_RANGE);

    expect(
      classifySwRequest({
        url: "https://pub-abc123.r2.dev/rooms/wixarika/audio/track.mp3",
        method: "GET",
        origin: APP_ORIGIN,
        pathname: "/rooms/wixarika/audio/track.mp3",
        destination: "audio",
        knownMediaOrigins: [],
      }),
    ).toBe(SW_ROUTE_STRATEGY.MEDIA_CACHE_FIRST_RANGE);

    expect(
      classifySwRequest({
        url: "https://pub-abc123.r2.dev/rooms/wixarika/posters/cover.webp",
        method: "GET",
        origin: APP_ORIGIN,
        pathname: "/rooms/wixarika/posters/cover.webp",
        destination: "image",
        knownMediaOrigins: [],
      }),
    ).toBe(SW_ROUTE_STRATEGY.MEDIA_CACHE_FIRST_RANGE);
  });

  it("serves cached /api/media offline, slices cached R2 MP4 with HTTP 206, and prunes obsolete caches on activate", async () => {
    const stores = new Map<string, Map<string, Response>>();
    const cacheStorage = {
      open: vi.fn(async (name: string) => {
        let map = stores.get(name);
        if (!map) {
          map = new Map<string, Response>();
          stores.set(name, map);
        }
        return {
          match: vi.fn(async (req: RequestInfo | URL) => {
            const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
            return map.get(key)?.clone();
          }),
          put: vi.fn(async (req: RequestInfo | URL, res: Response) => {
            const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
            map.set(key, res.clone());
          }),
        };
      }),
      keys: vi.fn(async () => Array.from(stores.keys())),
      delete: vi.fn(async (name: string) => stores.delete(name)),
    };

    // Seed obsolete cache + cached /api/media + cached R2 video
    stores.set("cv-app-shell-v0", new Map());
    stores.set("unrelated-cache", new Map());
    const apiCache = await cacheStorage.open(PWA_CACHE_TOKENS.API_CATALOG_CACHE);
    await apiCache.put(
      `${APP_ORIGIN}/api/media`,
      new Response(JSON.stringify({ wixarika: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const videoBytes = new Uint8Array([10, 20, 30, 40, 50]);
    const mediaCache = await cacheStorage.open(PWA_CACHE_TOKENS.MEDIA_OFFLINE_CACHE);
    await mediaCache.put(
      `${R2_ORIGIN}/rooms/wixarika/clip.mp4`,
      new Response(new Blob([videoBytes], { type: "video/mp4" }), {
        status: 200,
        headers: { "Content-Type": "video/mp4" },
      }),
    );

    // 1. Activate prunes obsolete cv- cache only
    await handleSwActivate({ cacheStorage });
    expect(stores.has("cv-app-shell-v0")).toBe(false);
    expect(stores.has("unrelated-cache")).toBe(true);

    // 2. Offline /api/media falls back to cached response
    const offlineFetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const apiRes = await handleSwFetch(new Request(`${APP_ORIGIN}/api/media`), {
      origin: APP_ORIGIN,
      cacheStorage,
      fetchImpl: offlineFetch,
    });
    expect(apiRes?.status).toBe(200);
    expect(await apiRes?.json()).toEqual({ wixarika: {} });

    // 3. Cached R2 MP4 Range probe returns 206 Partial Content without hitting network
    const rangeRes = await handleSwFetch(
      new Request(`${R2_ORIGIN}/rooms/wixarika/clip.mp4`, {
        headers: { Range: "bytes=0-1" },
      }),
      {
        origin: APP_ORIGIN,
        cacheStorage,
        fetchImpl: offlineFetch,
      },
    );
    expect(rangeRes?.status).toBe(206);
    expect(rangeRes?.headers.get("Content-Range")).toBe("bytes 0-1/5");
    expect(Array.from(new Uint8Array(await rangeRes!.arrayBuffer()))).toEqual([10, 20]);

    // 4. /admin returns undefined (NETWORK_ONLY bypass)
    const adminRes = await handleSwFetch(new Request(`${APP_ORIGIN}/admin`), {
      origin: APP_ORIGIN,
      cacheStorage,
      fetchImpl: offlineFetch,
    });
    expect(adminRes).toBeUndefined();
  });
});
