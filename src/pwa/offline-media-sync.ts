import {
  getSharedRoomPlaylistClient,
  type RoomPlaylistPayload,
} from "../experience/audio/room-playlist-client";
import { ExhibitMediaType } from "../experience/constants";
import { getSharedMediaCatalogClient } from "../experience/media-catalog-client";
import type { StandMediaItem } from "../experience/media-types";
import {
  CULTURAL_STAND_IDS,
  CULTURE_ROOM_IDS,
  LOBBY_STAND_IDS,
  RoomId,
  type StandId,
} from "../shared/room-catalog";
import { PWA_CACHE_TOKENS } from "./constants";

const OFFLINE_SYNC_ERROR_NAMES = {
  QUOTA_EXCEEDED: "QuotaExceededError",
  ABORT_ERROR: "AbortError",
} as const;

export const OFFLINE_SYNC_STATUS = {
  IDLE: "IDLE",
  SYNCING: "SYNCING",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
  ERROR: "ERROR",
} as const;

export type OfflineSyncStatus =
  (typeof OFFLINE_SYNC_STATUS)[keyof typeof OFFLINE_SYNC_STATUS];

export interface OfflineSyncSnapshot {
  readonly status: OfflineSyncStatus;
  readonly completed: number;
  readonly total: number;
  readonly failed: number;
  readonly quotaExceeded: boolean;
  readonly persisted: boolean | null;
  readonly usageBytes: number | null;
  readonly quotaBytes: number | null;
  readonly lastSyncedAtMs: number | null;
}

export interface OfflineSyncOptions {
  readonly includeVideos?: boolean;
}

export interface OfflineMediaCatalogAdapter {
  load(): Promise<void>;
  getStandItems(roomId: RoomId, standId: StandId): readonly StandMediaItem[];
  getPortalCoverUrl(roomId: RoomId): string | null;
}

export interface OfflinePlaylistAdapter {
  fetchRoomPlaylist(roomId: RoomId): Promise<RoomPlaylistPayload>;
}

export interface OfflineCacheLike {
  match(request: RequestInfo | URL): Promise<Response | undefined>;
  put(request: RequestInfo | URL, response: Response): Promise<void>;
}

export interface OfflineCacheStorageAdapter {
  open(cacheName: string): Promise<OfflineCacheLike>;
  delete(cacheName: string): Promise<boolean>;
}

export interface OfflineStorageManagerAdapter {
  persist?(): Promise<boolean>;
  estimate?(): Promise<{ usage?: number; quota?: number }>;
}

export interface OfflineMediaSyncDeps {
  readonly mediaCatalogClient?: OfflineMediaCatalogAdapter;
  readonly playlistClient?: OfflinePlaylistAdapter;
  readonly cacheStorage?: OfflineCacheStorageAdapter | null;
  readonly storageManager?: OfflineStorageManagerAdapter | null;
  readonly fetchImpl?: typeof fetch | null;
  readonly concurrency?: number;
  readonly nowMs?: () => number;
}

export type OfflineSyncListener = (snapshot: OfflineSyncSnapshot) => void;

function isVideoMediaType(mediaType: string): boolean {
  return (
    mediaType === ExhibitMediaType.VIDEO_2D ||
    mediaType === ExhibitMediaType.VIDEO_STEREO_SBS
  );
}

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const name = (err as { name?: unknown }).name;
  return name === OFFLINE_SYNC_ERROR_NAMES.QUOTA_EXCEEDED;
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const name = (err as { name?: unknown }).name;
  return name === OFFLINE_SYNC_ERROR_NAMES.ABORT_ERROR;
}

function resolveDefaultCacheStorage(): OfflineCacheStorageAdapter | null {
  return typeof caches !== "undefined" ? caches : null;
}

function resolveDefaultStorageManager(): OfflineStorageManagerAdapter | null {
  if (typeof navigator === "undefined" || !navigator.storage) {
    return null;
  }
  return navigator.storage;
}

function resolveDefaultFetch(): typeof fetch | null {
  return typeof fetch === "function" ? fetch.bind(globalThis) : null;
}

function createInitialSnapshot(): OfflineSyncSnapshot {
  return {
    status: OFFLINE_SYNC_STATUS.IDLE,
    completed: 0,
    total: 0,
    failed: 0,
    quotaExceeded: false,
    persisted: null,
    usageBytes: null,
    quotaBytes: null,
    lastSyncedAtMs: null,
  };
}

/**
 * Composable explicit offline sync controller for dedicated library devices.
 * Never starts automatically; only downloads R2 exhibit media when syncAll() is invoked.
 */
export class OfflineMediaSyncController {
  private readonly mediaCatalogClient: OfflineMediaCatalogAdapter;
  private readonly playlistClient: OfflinePlaylistAdapter;
  private readonly cacheStorage: OfflineCacheStorageAdapter | null;
  private readonly storageManager: OfflineStorageManagerAdapter | null;
  private readonly fetchImpl: typeof fetch | null;
  private readonly concurrency: number;
  private readonly nowMs: () => number;

  private readonly listeners = new Set<OfflineSyncListener>();
  private snapshot: OfflineSyncSnapshot = createInitialSnapshot();
  private activeAbortController: AbortController | null = null;

  constructor(deps: OfflineMediaSyncDeps = {}) {
    this.mediaCatalogClient =
      deps.mediaCatalogClient ?? getSharedMediaCatalogClient();
    this.playlistClient = deps.playlistClient ?? getSharedRoomPlaylistClient();
    this.cacheStorage =
      deps.cacheStorage !== undefined
        ? deps.cacheStorage
        : resolveDefaultCacheStorage();
    this.storageManager =
      deps.storageManager !== undefined
        ? deps.storageManager
        : resolveDefaultStorageManager();
    this.fetchImpl =
      deps.fetchImpl !== undefined ? deps.fetchImpl : resolveDefaultFetch();
    this.concurrency = Math.max(
      1,
      deps.concurrency ?? PWA_CACHE_TOKENS.MEDIA_SYNC_CONCURRENCY,
    );
    this.nowMs = deps.nowMs ?? (() => Date.now());
  }

  public getSnapshot(): OfflineSyncSnapshot {
    return this.snapshot;
  }

  public subscribe(listener: OfflineSyncListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private updateSnapshot(partial: Partial<OfflineSyncSnapshot>): void {
    this.snapshot = {
      ...this.snapshot,
      ...partial,
    };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  public async collectTargetUrls(
    options: OfflineSyncOptions = {},
  ): Promise<string[]> {
    const includeVideos = options.includeVideos !== false;
    await this.mediaCatalogClient.load();

    const urls = new Set<string>();
    const addIfPresent = (raw: string | null | undefined): void => {
      if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (trimmed.length > 0) {
          urls.add(trimmed);
        }
      }
    };

    const collectRoomStands = (
      roomId: RoomId,
      standIds: readonly StandId[],
    ): void => {
      addIfPresent(this.mediaCatalogClient.getPortalCoverUrl(roomId));
      for (const standId of standIds) {
        const items = this.mediaCatalogClient.getStandItems(roomId, standId);
        for (const item of items) {
          addIfPresent(item.posterUrl);
          if (includeVideos || !isVideoMediaType(item.mediaType)) {
            addIfPresent(item.mediaUrl);
          }
        }
      }
    };

    collectRoomStands(RoomId.LOBBY, LOBBY_STAND_IDS);
    for (const cultureRoomId of CULTURE_ROOM_IDS) {
      collectRoomStands(cultureRoomId, CULTURAL_STAND_IDS);
    }

    const allRooms: readonly RoomId[] = [RoomId.LOBBY, ...CULTURE_ROOM_IDS];
    for (const roomId of allRooms) {
      const playlist = await this.playlistClient.fetchRoomPlaylist(roomId);
      for (const track of playlist.tracks) {
        addIfPresent(track.mediaUrl);
      }
    }

    return Array.from(urls);
  }

  public cancel(): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    if (this.snapshot.status === OFFLINE_SYNC_STATUS.SYNCING) {
      this.updateSnapshot({ status: OFFLINE_SYNC_STATUS.CANCELLED });
    }
  }

  public async clearMediaCache(): Promise<void> {
    this.cancel();
    if (this.cacheStorage) {
      try {
        await this.cacheStorage.delete(PWA_CACHE_TOKENS.MEDIA_OFFLINE_CACHE);
      } catch {
        // Ignore cache delete error gracefully
      }
    }
    const estimate = await this.readStorageEstimate();
    this.updateSnapshot({
      status: OFFLINE_SYNC_STATUS.IDLE,
      completed: 0,
      total: 0,
      failed: 0,
      quotaExceeded: false,
      usageBytes: estimate.usageBytes,
      quotaBytes: estimate.quotaBytes,
      lastSyncedAtMs: null,
    });
  }

  public async syncAll(
    options: OfflineSyncOptions = {},
  ): Promise<OfflineSyncSnapshot> {
    if (this.snapshot.status === OFFLINE_SYNC_STATUS.SYNCING) {
      return this.snapshot;
    }

    if (!this.cacheStorage || !this.fetchImpl) {
      this.updateSnapshot({
        status: OFFLINE_SYNC_STATUS.ERROR,
      });
      return this.snapshot;
    }

    const abortController = new AbortController();
    this.activeAbortController = abortController;

    let persisted: boolean | null = this.snapshot.persisted;
    if (this.storageManager?.persist) {
      try {
        persisted = await this.storageManager.persist();
      } catch {
        persisted = false;
      }
    }

    this.updateSnapshot({
      status: OFFLINE_SYNC_STATUS.SYNCING,
      completed: 0,
      total: 0,
      failed: 0,
      quotaExceeded: false,
      persisted,
    });

    let targetUrls: string[];
    try {
      targetUrls = await this.collectTargetUrls(options);
    } catch {
      this.activeAbortController = null;
      this.updateSnapshot({ status: OFFLINE_SYNC_STATUS.ERROR });
      return this.snapshot;
    }

    this.updateSnapshot({ total: targetUrls.length });

    let cache: OfflineCacheLike;
    try {
      cache = await this.cacheStorage.open(
        PWA_CACHE_TOKENS.MEDIA_OFFLINE_CACHE,
      );
    } catch (err) {
      this.activeAbortController = null;
      this.updateSnapshot({
        status: OFFLINE_SYNC_STATUS.ERROR,
        quotaExceeded: isQuotaExceededError(err),
      });
      return this.snapshot;
    }

    let nextIndex = 0;
    let completed = 0;
    let failed = 0;
    let quotaExceeded = false;

    const worker = async (): Promise<void> => {
      while (nextIndex < targetUrls.length) {
        if (abortController.signal.aborted || quotaExceeded) {
          return;
        }
        const currentIndex = nextIndex;
        nextIndex += 1;
        const url = targetUrls[currentIndex];

        try {
          const existing = await cache.match(url);
          if (existing) {
            completed += 1;
            this.updateSnapshot({ completed });
            continue;
          }

          const response = await this.fetchImpl!(url, {
            mode: "cors",
            signal: abortController.signal,
          });
          if (!response.ok || response.type === "opaque") {
            failed += 1;
            this.updateSnapshot({ failed });
            continue;
          }

          await cache.put(url, response);
          completed += 1;
          this.updateSnapshot({ completed });
        } catch (err) {
          if (isQuotaExceededError(err)) {
            quotaExceeded = true;
            abortController.abort();
            this.updateSnapshot({ quotaExceeded: true });
            return;
          }
          if (isAbortError(err) || abortController.signal.aborted) {
            return;
          }
          failed += 1;
          this.updateSnapshot({ failed });
        }
      }
    };

    const workerCount = Math.min(
      this.concurrency,
      Math.max(1, targetUrls.length),
    );
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    const wasCancelled =
      !quotaExceeded &&
      (abortController.signal.aborted ||
        this.snapshot.status === OFFLINE_SYNC_STATUS.CANCELLED);
    this.activeAbortController = null;

    const estimate = await this.readStorageEstimate();

    if (quotaExceeded) {
      this.updateSnapshot({
        status: OFFLINE_SYNC_STATUS.ERROR,
        quotaExceeded: true,
        usageBytes: estimate.usageBytes,
        quotaBytes: estimate.quotaBytes,
      });
      return this.snapshot;
    }

    if (wasCancelled) {
      this.updateSnapshot({
        status: OFFLINE_SYNC_STATUS.CANCELLED,
        usageBytes: estimate.usageBytes,
        quotaBytes: estimate.quotaBytes,
      });
      return this.snapshot;
    }

    this.updateSnapshot({
      status: OFFLINE_SYNC_STATUS.COMPLETED,
      completed,
      failed,
      total: targetUrls.length,
      usageBytes: estimate.usageBytes,
      quotaBytes: estimate.quotaBytes,
      lastSyncedAtMs: this.nowMs(),
    });
    return this.snapshot;
  }

  private async readStorageEstimate(): Promise<{
    usageBytes: number | null;
    quotaBytes: number | null;
  }> {
    if (!this.storageManager?.estimate) {
      return { usageBytes: null, quotaBytes: null };
    }
    try {
      const result = await this.storageManager.estimate();
      return {
        usageBytes:
          typeof result.usage === "number" ? result.usage : null,
        quotaBytes:
          typeof result.quota === "number" ? result.quota : null,
      };
    } catch {
      return { usageBytes: null, quotaBytes: null };
    }
  }
}

let sharedOfflineMediaSyncController: OfflineMediaSyncController | null = null;

export function getSharedOfflineMediaSyncController(): OfflineMediaSyncController {
  if (!sharedOfflineMediaSyncController) {
    sharedOfflineMediaSyncController = new OfflineMediaSyncController();
  }
  return sharedOfflineMediaSyncController;
}
