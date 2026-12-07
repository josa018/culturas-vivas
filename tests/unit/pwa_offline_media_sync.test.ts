import { describe, expect, it, vi } from "vitest";
import { ExhibitMediaType } from "../../src/experience/constants";
import type { StandMediaItem } from "../../src/experience/media-types";
import { PWA_CACHE_TOKENS } from "../../src/pwa/constants";
import {
  OfflineMediaSyncController,
  type OfflineSyncSnapshot,
} from "../../src/pwa/offline-media-sync";
import { RoomId, StandId } from "../../src/shared/room-catalog";

function makeItem(overrides: Partial<StandMediaItem>): StandMediaItem {
  return {
    id: overrides.id ?? "item-1",
    roomId: overrides.roomId ?? RoomId.WIXARIKA,
    standId: overrides.standId ?? StandId.ARTE,
    mediaType: overrides.mediaType ?? ExhibitMediaType.IMAGE_2D,
    title: overrides.title ?? "Obra",
    creatorName: "",
    description: "",
    mediaUrl: overrides.mediaUrl ?? "https://media.culturasvivas.mx/a.webp",
    posterUrl: overrides.posterUrl,
    sortOrder: 0,
  };
}

describe("OfflineMediaSyncController", () => {
  it("deduplicates room media/covers/playlists, requests persist(), bounds concurrency to 2, and never auto-starts", async () => {
    const duplicateUrl = "https://media.culturasvivas.mx/shared.webp";
    const videoUrl = "https://media.culturasvivas.mx/clip.mp4";
    const audioUrl = "https://media.culturasvivas.mx/track.mp3";

    const mediaCatalogClient = {
      load: vi.fn().mockResolvedValue(undefined),
      getStandItems: vi.fn((roomId: RoomId, standId: StandId) => {
        if (roomId === RoomId.WIXARIKA && standId === StandId.ARTE) {
          return [
            makeItem({ id: "1", mediaUrl: duplicateUrl }),
            makeItem({
              id: "2",
              mediaType: ExhibitMediaType.VIDEO_STEREO_SBS,
              mediaUrl: videoUrl,
              posterUrl: duplicateUrl,
            }),
          ];
        }
        return [];
      }),
      getPortalCoverUrl: vi.fn((roomId: RoomId) =>
        roomId === RoomId.WIXARIKA ? duplicateUrl : null,
      ),
    };

    const playlistClient = {
      fetchRoomPlaylist: vi.fn(async (roomId: RoomId) => ({
        roomId,
        resolvedFromRoomId: roomId,
        playbackMode: "SEQUENTIAL" as const,
        tracks:
          roomId === RoomId.WIXARIKA
            ? [
                {
                  id: "t1",
                  roomId,
                  title: "Són",
                  artistCredit: "",
                  licenseNote: "",
                  mediaKey: "k1",
                  mediaUrl: audioUrl,
                  mimeType: "audio/mpeg",
                  fileSizeBytes: 1024,
                  durationMs: 1000,
                  sortOrder: 0,
                  createdAt: 0,
                  updatedAt: 0,
                },
              ]
            : [],
      })),
    };

    const cached = new Map<string, Response>();
    const cachePut = vi.fn(async (url: RequestInfo | URL, res: Response) => {
      cached.set(String(url), res);
    });
    const cacheMatch = vi.fn(async (url: RequestInfo | URL) =>
      cached.get(String(url)),
    );
    const cacheStorage = {
      open: vi.fn(async () => ({ match: cacheMatch, put: cachePut })),
      delete: vi.fn(async () => {
        cached.clear();
        return true;
      }),
    };
    const storageManager = {
      persist: vi.fn().mockResolvedValue(true),
      estimate: vi.fn().mockResolvedValue({ usage: 2048, quota: 100_000 }),
    };

    let activeFetches = 0;
    let maxActiveFetches = 0;
    const fetchImpl = vi.fn(async () => {
      activeFetches += 1;
      maxActiveFetches = Math.max(maxActiveFetches, activeFetches);
      await new Promise((resolve) => setTimeout(resolve, 10));
      activeFetches -= 1;
      return new Response(new Blob(["ok"]), { status: 200 });
    }) as unknown as typeof fetch;

    const controller = new OfflineMediaSyncController({
      mediaCatalogClient,
      playlistClient,
      cacheStorage,
      storageManager,
      fetchImpl,
      nowMs: () => 123456,
    });

    // Must never auto-start on construction
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(storageManager.persist).not.toHaveBeenCalled();
    expect(controller.getSnapshot().status).toBe("IDLE");

    const snapshots: OfflineSyncSnapshot[] = [];
    const unsubscribe = controller.subscribe((snap) => snapshots.push(snap));

    const result = await controller.syncAll({ includeVideos: true });
    unsubscribe();

    expect(storageManager.persist).toHaveBeenCalledTimes(1);
    expect(cacheStorage.open).toHaveBeenCalledWith(
      PWA_CACHE_TOKENS.MEDIA_OFFLINE_CACHE,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(maxActiveFetches).toBeLessThanOrEqual(
      PWA_CACHE_TOKENS.MEDIA_SYNC_CONCURRENCY,
    );
    expect(result.status).toBe("COMPLETED");
    expect(result.completed).toBe(3);
    expect(result.total).toBe(3);
    expect(result.quotaExceeded).toBe(false);
    expect(result.persisted).toBe(true);
    expect(snapshots.some((s) => s.status === "SYNCING")).toBe(true);

    // Clear removes offline cache cleanly
    await controller.clearMediaCache();
    expect(cacheStorage.delete).toHaveBeenCalledWith(
      PWA_CACHE_TOKENS.MEDIA_OFFLINE_CACHE,
    );
    expect(controller.getSnapshot().status).toBe("IDLE");
    expect(controller.getSnapshot().completed).toBe(0);
  });

  it("handles QuotaExceededError cleanly without throwing unhandled rejections", async () => {
    const quotaError = new DOMException("Storage full", "QuotaExceededError");
    const mediaCatalogClient = {
      load: vi.fn().mockResolvedValue(undefined),
      getStandItems: vi.fn((roomId: RoomId, standId: StandId) =>
        roomId === RoomId.LOBBY && standId === StandId.BIENVENIDA
          ? [makeItem({ id: "q1", mediaUrl: "https://media.culturasvivas.mx/huge.mp4" })]
          : [],
      ),
      getPortalCoverUrl: vi.fn(() => null),
    };
    const playlistClient = {
      fetchRoomPlaylist: vi.fn(async (roomId: RoomId) => ({
        roomId,
        resolvedFromRoomId: roomId,
        playbackMode: "SEQUENTIAL" as const,
        tracks: [],
      })),
    };
    const cacheStorage = {
      open: vi.fn(async () => ({
        match: vi.fn().mockResolvedValue(undefined),
        put: vi.fn().mockRejectedValue(quotaError),
      })),
      delete: vi.fn().mockResolvedValue(true),
    };
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(new Blob(["big"]), { status: 200 }),
    ) as unknown as typeof fetch;

    const controller = new OfflineMediaSyncController({
      mediaCatalogClient,
      playlistClient,
      cacheStorage,
      storageManager: {
        persist: vi.fn().mockResolvedValue(false),
        estimate: vi.fn().mockResolvedValue({ usage: 99, quota: 100 }),
      },
      fetchImpl,
    });

    const snapshot = await controller.syncAll({ includeVideos: true });
    expect(snapshot.quotaExceeded).toBe(true);
    expect(snapshot.status).toBe("ERROR");
  });
});
