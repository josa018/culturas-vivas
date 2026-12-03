import {
  DEFAULT_ROOM_ID,
  ROOM_CATALOG,
  type RoomId,
} from "../shared/room-catalog";
import { ExhibitMediaType } from "./constants";
import {
  emptyRoomMediaProvider,
  isVideoMediaType,
  type RoomMediaProvider,
} from "./media-types";

export const ROOM_ASSET_CACHE_DEFAULTS = {
  LOAD_TIMEOUT_MS: 8000,
} as const;

export type RoomImagePreloader = (url: string) => Promise<boolean>;

export interface RoomAssetCacheOptions {
  readonly timeoutMs?: number;
  readonly preloadImage?: RoomImagePreloader;
}

function defaultPreloadImage(url: string, timeoutMs: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
    }, timeoutMs);

    const finish = (ok: boolean): void => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      }
    };

    if (
      typeof window !== "undefined" &&
      typeof (window as unknown as { Image?: unknown }).Image !== "undefined"
    ) {
      const ImgCtor = (window as unknown as { Image: new () => HTMLImageElement })
        .Image;
      const img = new ImgCtor();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (typeof img.decode === "function") {
          img
            .decode()
            .then(() => finish(true))
            .catch(() => finish(true));
        } else {
          finish(true);
        }
      };
      img.onerror = () => finish(false);
      img.src = url;
      return;
    }

    if (typeof fetch === "function") {
      fetch(url)
        .then((res) => finish(res.ok))
        .catch(() => finish(false));
      return;
    }

    finish(true);
  });
}

/**
 * Caches decoded stand cover assets across room transitions to avoid duplicate downloads.
 */
export class RoomAssetCache {
  private readonly loadedUrls = new Set<string>();
  private readonly inFlight = new Map<string, Promise<boolean>>();
  private readonly timeoutMs: number;
  private readonly preloadImage: RoomImagePreloader;

  constructor(options: RoomAssetCacheOptions = {}) {
    this.timeoutMs =
      options.timeoutMs ?? ROOM_ASSET_CACHE_DEFAULTS.LOAD_TIMEOUT_MS;
    this.preloadImage =
      options.preloadImage ??
      ((url: string) => defaultPreloadImage(url, this.timeoutMs));
  }

  public hasLoaded(url: string): boolean {
    return this.loadedUrls.has(url);
  }

  public markLoaded(url: string): void {
    this.loadedUrls.add(url);
  }

  public clear(): void {
    this.loadedUrls.clear();
    this.inFlight.clear();
  }

  public async ensureAsset(url: string): Promise<boolean> {
    if (this.loadedUrls.has(url)) {
      return true;
    }

    const pending = this.inFlight.get(url);
    if (pending) {
      return pending;
    }

    const loadPromise = new Promise<boolean>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.inFlight.delete(url);
          resolve(false);
        }
      }, this.timeoutMs);

      this.preloadImage(url)
        .then((ok) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            this.inFlight.delete(url);
            if (ok) {
              this.loadedUrls.add(url);
            }
            resolve(ok);
          }
        })
        .catch(() => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            this.inFlight.delete(url);
            resolve(false);
          }
        });
    });

    this.inFlight.set(url, loadPromise);
    return loadPromise;
  }

  public async ensureRoomAssets(
    roomId: RoomId,
    mediaProvider: RoomMediaProvider = emptyRoomMediaProvider,
  ): Promise<boolean> {
    const entry = ROOM_CATALOG[roomId] ?? ROOM_CATALOG[DEFAULT_ROOM_ID];
    const uniqueUrls: string[] = [];
    const seen = new Set<string>();
    const addUrl = (url: string | undefined) => {
      const trimmed = (url ?? "").trim();
      if (trimmed.length > 0 && !seen.has(trimmed)) {
        seen.add(trimmed);
        uniqueUrls.push(trimmed);
      }
    };

    for (const stand of entry.stands) {
      try {
        const items = mediaProvider.getStandItems(entry.id, stand.standId);
        const firstItem = items[0];
        if (!firstItem) {
          continue;
        }
        const coverUrl = isVideoMediaType(
          firstItem.mediaType as ExhibitMediaType,
        )
          ? firstItem.posterUrl
          : firstItem.mediaUrl;
        addUrl(coverUrl);
      } catch {
        // Stand cover lookup failures must not abort destination room entry
      }
    }

    for (const portal of entry.portals) {
      try {
        const coverUrl = mediaProvider.getPortalCoverUrl?.(portal.targetRoomId);
        if (typeof coverUrl === "string") {
          addUrl(coverUrl);
        }
      } catch {
        // Portal cover lookup failures must not abort destination room entry
      }
    }

    if (uniqueUrls.length === 0) {
      return true;
    }

    const results = await Promise.all(
      uniqueUrls.map((url) => this.ensureAsset(url)),
    );
    return results.every(Boolean);
  }
}
