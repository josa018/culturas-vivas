import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AdminHttpError,
  type AdminNetworkFetcher,
} from "../../src/admin/admin-http-client";
import {
  ADMIN_HTTP_ERROR_TEXT,
  ADMIN_MEDIA_ENDPOINTS,
  ADMIN_UI_TEXT,
} from "../../src/admin/constants";
import type { AdminMediaProcessor } from "../../src/admin/media-processor";
import { AdminMediaStore } from "../../src/admin/media-store";
import { ExhibitMediaType } from "../../src/experience/constants";
import { RoomId, StandId } from "../../src/shared/room-catalog";

function createMockFetcher(): AdminNetworkFetcher {
  return {
    get: vi.fn(async () => ({
      items: [],
      storageUsageBytes: 0,
      maxStorageBytes: 8_589_934_592,
    })),
    post: vi.fn(async () => ({})),
    patch: vi.fn(async () => ({})),
    delete: vi.fn(async () => ({ ok: true, storageUsageBytes: 0 })),
    putBinary: vi.fn(async () => {}),
  };
}

describe("AdminMediaStore", () => {
  let fetcher: AdminNetworkFetcher;
  let onUnauthorized: ReturnType<typeof vi.fn>;
  let processor: AdminMediaProcessor;

  beforeEach(() => {
    fetcher = createMockFetcher();
    onUnauthorized = vi.fn();
    processor = {
      optimizeImage: vi.fn(async () => ({
        blob: new Blob(["webp"], { type: "image/webp" }),
        width: 2048,
        height: 1536,
        mimeType: "image/webp" as const,
      })),
      extractVideoPoster: vi.fn(async () => ({
        posterBlob: new Blob(["poster"], { type: "image/webp" }),
        videoWidth: 1920,
        videoHeight: 1080,
        posterWidth: 1024,
        posterHeight: 576,
        posterMimeType: "image/webp" as const,
      })),
    } as unknown as AdminMediaProcessor;
  });

  it("uploads video + extracted poster through presign -> binary PUT -> metadata POST", async () => {
    (fetcher.post as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        media: {
          key: "rooms/wixarika/arte/v1.mp4",
          uploadUrl: "https://r2.example.com/v1.mp4",
          headers: { "Content-Type": "video/mp4", "Content-Length": "9" },
        },
        poster: {
          key: "rooms/wixarika/arte/v1-poster.webp",
          uploadUrl: "https://r2.example.com/v1-poster.webp",
          headers: { "Content-Type": "image/webp", "Content-Length": "6" },
        },
        storageUsageBytes: 0,
        maxStorageBytes: 8_589_934_592,
      })
      .mockResolvedValueOnce({
        item: {
          id: "v1",
          roomId: RoomId.WIXARIKA,
          standId: StandId.ARTE,
          mediaType: ExhibitMediaType.VIDEO_STEREO_SBS,
          title: "Danza",
          creatorName: "Sofía Carrillo",
          description: "Registro SBS.",
          mediaKey: "rooms/wixarika/arte/v1.mp4",
          posterKey: "rooms/wixarika/arte/v1-poster.webp",
          mediaUrl: "https://pub.r2.dev/rooms/wixarika/arte/v1.mp4",
          posterUrl: "https://pub.r2.dev/rooms/wixarika/arte/v1-poster.webp",
          fileSizeBytes: 9,
          width: 1920,
          height: 1080,
          sortOrder: 0,
        },
        storageUsageBytes: 9,
        maxStorageBytes: 8_589_934_592,
      });

    const store = new AdminMediaStore({
      fetcher,
      getToken: () => "jwt-token",
      onUnauthorized,
      processor,
    });

    const videoFile = new File(["123456789"], "danza.mp4", {
      type: "video/mp4",
    });
    await store.uploadMedia({
      roomId: RoomId.WIXARIKA,
      standId: StandId.ARTE,
      file: videoFile,
      mediaKind: ExhibitMediaType.VIDEO_STEREO_SBS,
      title: "Danza",
      creatorName: "Sofía Carrillo",
      description: "Registro SBS.",
    });

    expect(fetcher.post).toHaveBeenNthCalledWith(
      1,
      ADMIN_MEDIA_ENDPOINTS.PRESIGN,
      expect.objectContaining({
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaKind: ExhibitMediaType.VIDEO_STEREO_SBS,
        mimeType: "video/mp4",
        posterMimeType: "image/webp",
      }),
      { Authorization: "Bearer jwt-token" },
    );
    expect(fetcher.putBinary).toHaveBeenCalledWith(
      "https://r2.example.com/v1-poster.webp",
      expect.any(Blob),
      expect.any(Object),
    );
    expect(processor.extractVideoPoster).toHaveBeenCalledWith(
      videoFile,
      undefined,
      { cropHalfSbsLeft: true },
    );
    expect(fetcher.post).toHaveBeenNthCalledWith(
      2,
      ADMIN_MEDIA_ENDPOINTS.MEDIA,
      expect.objectContaining({
        creatorName: "Sofía Carrillo",
        mediaKey: "rooms/wixarika/arte/v1.mp4",
        posterKey: "rooms/wixarika/arte/v1-poster.webp",
      }),
      { Authorization: "Bearer jwt-token" },
    );

    store.setSelection(RoomId.WIXARIKA, StandId.ARTE);
    expect(store.getSelectedItems()).toHaveLength(1);
    expect(store.getState().storageUsageBytes).toBe(9);
  });

  it("handles reordering, editing, deletion, and 401 session expiration cleanly", async () => {
    (fetcher.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      items: [
        {
          id: "m1",
          roomId: RoomId.ODAM,
          standId: StandId.VIVIENDA,
          mediaType: ExhibitMediaType.IMAGE_2D,
          title: "Casa",
          creatorName: "Ana",
          description: "Original",
          mediaUrl: "https://pub.r2.dev/m1.webp",
          sortOrder: 0,
        },
        {
          id: "m2",
          roomId: RoomId.ODAM,
          standId: StandId.VIVIENDA,
          mediaType: ExhibitMediaType.IMAGE_2D,
          title: "Techo",
          creatorName: "",
          description: "Segundo",
          mediaUrl: "https://pub.r2.dev/m2.webp",
          sortOrder: 1,
        },
      ],
      storageUsageBytes: 2048,
      maxStorageBytes: 8_589_934_592,
    });

    const store = new AdminMediaStore({
      fetcher,
      getToken: () => "jwt-token",
      onUnauthorized,
      processor,
    });

    await store.fetchCatalog();
    store.setSelection(RoomId.ODAM, StandId.VIVIENDA);
    expect(store.getSelectedItems().map((i) => i.id)).toEqual(["m1", "m2"]);

    await store.moveItem("m2", "up");
    expect(fetcher.patch).toHaveBeenCalledWith(
      ADMIN_MEDIA_ENDPOINTS.MEDIA,
      {
        roomId: RoomId.ODAM,
        standId: StandId.VIVIENDA,
        orderedIds: ["m2", "m1"],
      },
      { Authorization: "Bearer jwt-token" },
    );
    expect(store.getSelectedItems().map((i) => i.id)).toEqual(["m2", "m1"]);

    (fetcher.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      item: {
        id: "m2",
        roomId: RoomId.ODAM,
        standId: StandId.VIVIENDA,
        mediaType: ExhibitMediaType.IMAGE_STEREO_SBS,
        title: "Techo Actualizado",
        creatorName: "Carlos",
        description: "Editado",
        mediaUrl: "https://pub.r2.dev/m2.webp",
        sortOrder: 0,
      },
    });
    await store.updateItemMetadata({
      id: "m2",
      title: "Techo Actualizado",
      creatorName: "Carlos",
      description: "Editado",
      mediaKind: ExhibitMediaType.IMAGE_STEREO_SBS,
    });
    expect(store.getSelectedItems()[0]?.creatorName).toBe("Carlos");

    await store.deleteItem("m1");
    expect(fetcher.delete).toHaveBeenCalledWith(
      `${ADMIN_MEDIA_ENDPOINTS.MEDIA}?id=m1`,
      { Authorization: "Bearer jwt-token" },
    );
    expect(store.getSelectedItems().map((i) => i.id)).toEqual(["m2"]);

    (fetcher.get as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new AdminHttpError(401, "Unauthorized"),
    );
    await store.fetchCatalog();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("uploads video with custom poster file or seek timestamp and supports replaceVideoPoster(id, file)", async () => {
    const customPosterBlob = new Blob(["custom-webp"], { type: "image/webp" });
    const replacementPosterBlob = new Blob(["new-poster-webp"], {
      type: "image/webp",
    });

    (
      processor as unknown as { optimizePosterImage: ReturnType<typeof vi.fn> }
    ).optimizePosterImage = vi
      .fn()
      .mockResolvedValueOnce({
        posterBlob: customPosterBlob,
        videoWidth: 1280,
        videoHeight: 720,
        posterWidth: 1024,
        posterHeight: 576,
        posterMimeType: "image/webp",
      })
      .mockResolvedValueOnce({
        posterBlob: replacementPosterBlob,
        videoWidth: 1024,
        videoHeight: 576,
        posterWidth: 1024,
        posterHeight: 576,
        posterMimeType: "image/webp",
      });

    (fetcher.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      items: [
        {
          id: "vid-existing",
          roomId: RoomId.WIXARIKA,
          standId: StandId.COSMOVISION,
          mediaType: ExhibitMediaType.VIDEO_2D,
          title: "Canto Ceremonial",
          creatorName: "Marakame",
          description: "Grabación tradicional.",
          mediaKey: "rooms/wixarika/cosmovision/canto.mp4",
          posterKey: "rooms/wixarika/cosmovision/canto-old-poster.webp",
          mediaUrl: "https://pub.r2.dev/rooms/wixarika/cosmovision/canto.mp4",
          posterUrl:
            "https://pub.r2.dev/rooms/wixarika/cosmovision/canto-old-poster.webp",
          sortOrder: 0,
        },
      ],
      storageUsageBytes: 2_000_000,
      maxStorageBytes: 8_589_934_592,
    });

    (fetcher.post as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        media: {
          key: "rooms/wixarika/cosmovision/v2.mp4",
          uploadUrl: "https://r2.example.com/v2.mp4",
          headers: { "Content-Type": "video/mp4" },
        },
        poster: {
          key: "rooms/wixarika/cosmovision/v2-poster.webp",
          uploadUrl: "https://r2.example.com/v2-poster.webp",
          headers: { "Content-Type": "image/webp" },
        },
      })
      .mockResolvedValueOnce({
        item: {
          id: "v2",
          roomId: RoomId.WIXARIKA,
          standId: StandId.COSMOVISION,
          mediaType: ExhibitMediaType.VIDEO_2D,
          title: "Video con portada propia",
          creatorName: "",
          description: "Desc.",
          mediaUrl: "https://pub.r2.dev/rooms/wixarika/cosmovision/v2.mp4",
          posterUrl:
            "https://pub.r2.dev/rooms/wixarika/cosmovision/v2-poster.webp",
          sortOrder: 1,
        },
      })
      .mockResolvedValueOnce({
        poster: {
          key: "rooms/wixarika/cosmovision/canto-new-poster.webp",
          uploadUrl: "https://r2.example.com/canto-new-poster.webp",
          headers: { "Content-Type": "image/webp" },
        },
      });

    (fetcher.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      item: {
        id: "vid-existing",
        roomId: RoomId.WIXARIKA,
        standId: StandId.COSMOVISION,
        mediaType: ExhibitMediaType.VIDEO_2D,
        title: "Canto Ceremonial",
        creatorName: "Marakame",
        description: "Grabación tradicional.",
        mediaKey: "rooms/wixarika/cosmovision/canto.mp4",
        posterKey: "rooms/wixarika/cosmovision/canto-new-poster.webp",
        mediaUrl: "https://pub.r2.dev/rooms/wixarika/cosmovision/canto.mp4",
        posterUrl:
          "https://pub.r2.dev/rooms/wixarika/cosmovision/canto-new-poster.webp",
        sortOrder: 0,
      },
    });

    const store = new AdminMediaStore({
      fetcher,
      getToken: () => "jwt-token",
      onUnauthorized,
      processor,
    });
    await store.fetchCatalog();

    // 1. Upload with customPosterFile bypasses extractVideoPoster and uploads optimized custom poster
    const videoFile = new File(["mp4"], "video.mp4", { type: "video/mp4" });
    const customCoverFile = new File(["png"], "cover.png", {
      type: "image/png",
    });
    await store.uploadMedia({
      roomId: RoomId.WIXARIKA,
      standId: StandId.COSMOVISION,
      file: videoFile,
      customPosterFile: customCoverFile,
      posterSeekSeconds: 3.2,
      mediaKind: ExhibitMediaType.VIDEO_2D,
      title: "Video con portada propia",
      creatorName: "",
      description: "Desc.",
    });

    expect(fetcher.putBinary).toHaveBeenCalledWith(
      "https://r2.example.com/v2-poster.webp",
      customPosterBlob,
      expect.any(Object),
    );

    // 2. replaceVideoPoster runs posterOnly presign -> binary PUT -> PATCH
    const newThumbFile = new File(["jpg"], "thumb.jpg", { type: "image/jpeg" });
    await store.replaceVideoPoster("vid-existing", newThumbFile);

    expect(fetcher.post).toHaveBeenLastCalledWith(
      ADMIN_MEDIA_ENDPOINTS.PRESIGN,
      expect.objectContaining({
        posterOnly: true,
        roomId: RoomId.WIXARIKA,
        standId: StandId.COSMOVISION,
        posterMimeType: "image/webp",
        posterSizeBytes: replacementPosterBlob.size,
      }),
      { Authorization: "Bearer jwt-token" },
    );
    expect(fetcher.putBinary).toHaveBeenLastCalledWith(
      "https://r2.example.com/canto-new-poster.webp",
      replacementPosterBlob,
      { "Content-Type": "image/webp" },
    );
    expect(fetcher.patch).toHaveBeenLastCalledWith(
      ADMIN_MEDIA_ENDPOINTS.MEDIA,
      {
        id: "vid-existing",
        posterKey: "rooms/wixarika/cosmovision/canto-new-poster.webp",
      },
      { Authorization: "Bearer jwt-token" },
    );
    store.setSelection(RoomId.WIXARIKA, StandId.COSMOVISION);
    expect(store.getSelectedItems()[0]?.posterUrl).toContain(
      "canto-new-poster.webp",
    );
  });

  it("forwards cropHalfSbsLeft option in previewVideoPoster()", async () => {
    const store = new AdminMediaStore({
      fetcher,
      getToken: () => "jwt-token",
      onUnauthorized,
      processor,
    });
    const videoFile = new File(["mp4"], "sbs.mp4", { type: "video/mp4" });

    await (
      store as unknown as {
        previewVideoPoster: (
          file: Blob,
          seek?: number,
          isHalfSbs?: boolean,
        ) => Promise<Blob | null>;
      }
    ).previewVideoPoster(videoFile, 2.0, false);
    expect(processor.extractVideoPoster).toHaveBeenLastCalledWith(
      videoFile,
      2.0,
      { cropHalfSbsLeft: false },
    );

    await (
      store as unknown as {
        previewVideoPoster: (
          file: Blob,
          seek?: number,
          isHalfSbs?: boolean,
        ) => Promise<Blob | null>;
      }
    ).previewVideoPoster(videoFile, 2.0, true);
    expect(processor.extractVideoPoster).toHaveBeenLastCalledWith(
      videoFile,
      2.0,
      { cropHalfSbsLeft: true },
    );
  });

  it("maps HTTP errors to plain Spanish and triggers presigned cross-origin downloads via requestDownload", async () => {
    const downloadTrigger = vi.fn();
    (fetcher.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      downloadUrl: "https://r2.example.com/signed-get",
      filename: "estambre.webp",
      expiresInSeconds: 300,
    });

    const store = new AdminMediaStore({
      fetcher,
      getToken: () => "jwt-token",
      onUnauthorized,
      processor,
      downloadTrigger,
    });

    await store.requestDownload("m1");
    expect(fetcher.get).toHaveBeenCalledWith(
      `${ADMIN_MEDIA_ENDPOINTS.MEDIA}?downloadId=m1`,
      { Authorization: "Bearer jwt-token" },
    );
    expect(downloadTrigger).toHaveBeenCalledWith(
      "https://r2.example.com/signed-get",
      "estambre.webp",
    );
    expect(store.getState().successMessage).toBe(
      ADMIN_UI_TEXT.MEDIA_SUCCESS_DOWNLOAD,
    );

    (fetcher.post as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new AdminHttpError(413, "HTTP 413 from /api/admin/media/presign"),
    );
    await store.uploadMedia({
      roomId: RoomId.WIXARIKA,
      standId: StandId.ARTE,
      file: new Blob(["img"], { type: "image/jpeg" }),
      mediaKind: ExhibitMediaType.IMAGE_2D,
      title: "Prueba",
      creatorName: "",
      description: "",
    });
    expect(store.getState().error).toBe(
      ADMIN_HTTP_ERROR_TEXT.PAYLOAD_TOO_LARGE,
    );
    expect(store.getState().error).not.toContain("HTTP 413");
    expect(store.getState().error).not.toContain("/api/");
  });

  it("reports real-time upload progress via XMLHttpRequest putBinary and clears uploadProgress after completion", async () => {
    const { createDefaultAdminFetcher } = await import(
      "../../src/admin/admin-http-client"
    );

    const OriginalXhr = globalThis.XMLHttpRequest;
    const uploadListeners: Record<string, (ev: ProgressEvent) => void> = {};
    const xhrListeners: Record<string, () => void> = {};
    const setHeaders: Record<string, string> = {};
    let sentBlob: Blob | null = null;

    class MockXhr {
      public status = 200;
      public upload = {
        addEventListener: (type: string, cb: (ev: ProgressEvent) => void) => {
          uploadListeners[type] = cb;
        },
      };
      public open = vi.fn();
      public setRequestHeader = (k: string, v: string) => {
        setHeaders[k] = v;
      };
      public addEventListener = (type: string, cb: () => void) => {
        xhrListeners[type] = cb;
      };
      public send = (body: Blob) => {
        sentBlob = body;
        uploadListeners.progress?.({
          lengthComputable: true,
          loaded: 50,
          total: 100,
        } as ProgressEvent);
        uploadListeners.progress?.({
          lengthComputable: true,
          loaded: 100,
          total: 100,
        } as ProgressEvent);
        xhrListeners.load?.();
      };
    }

    globalThis.XMLHttpRequest = MockXhr as unknown as typeof XMLHttpRequest;
    try {
      const realFetcher = createDefaultAdminFetcher();
      const events: number[] = [];
      const blob = new Blob(["abc"], { type: "image/webp" });
      await realFetcher.putBinary!(
        "https://r2.example.com/upload",
        blob,
        { "Content-Type": "image/webp" },
        (p) => events.push(p.percent),
      );
      expect(sentBlob).toBe(blob);
      expect(setHeaders["Content-Type"]).toBe("image/webp");
      expect(events).toEqual([50, 100]);
    } finally {
      globalThis.XMLHttpRequest = OriginalXhr;
    }

    // Store updates uploadProgress from putBinary callback and resets to null at completion
    const observedProgress: Array<{ percent: number; stageLabel: string } | null> =
      [];
    (fetcher.post as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        media: {
          key: "rooms/wixarika/arte/p1.webp",
          uploadUrl: "https://r2.example.com/p1.webp",
          headers: { "Content-Type": "image/webp" },
        },
      })
      .mockResolvedValueOnce({
        item: {
          id: "p1",
          roomId: RoomId.WIXARIKA,
          standId: StandId.ARTE,
          mediaType: ExhibitMediaType.IMAGE_2D,
          title: "Foto Progreso",
          creatorName: "",
          description: "",
          mediaUrl: "https://pub.r2.dev/p1.webp",
          sortOrder: 0,
        },
      });
    (fetcher.putBinary as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (
        _url: string,
        _body: Blob,
        _headers: Record<string, string>,
        onProgress?: (p: { loaded: number; total: number; percent: number }) => void,
      ) => {
        onProgress?.({ loaded: 50, total: 100, percent: 50 });
        onProgress?.({ loaded: 100, total: 100, percent: 100 });
      },
    );

    const store = new AdminMediaStore({
      fetcher,
      getToken: () => "jwt-token",
      onUnauthorized,
      processor,
    });
    const unsub = store.subscribe((s) => observedProgress.push(s.uploadProgress));
    await store.uploadMedia({
      roomId: RoomId.WIXARIKA,
      standId: StandId.ARTE,
      file: new File(["img"], "foto.jpg", { type: "image/jpeg" }),
      mediaKind: ExhibitMediaType.IMAGE_2D,
      title: "Foto Progreso",
      creatorName: "",
      description: "",
    });
    unsub();

    expect(
      observedProgress.some((p) => p !== null && p.percent > 0 && p.percent <= 100),
    ).toBe(true);
    expect(store.getState().uploadProgress).toBeNull();
  });

  it("scopes edit success messages to itemSuccess and auto-dismisses success feedback after timeout", async () => {
    vi.useFakeTimers();
    try {
      (fetcher.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        items: [
          {
            id: "m1",
            roomId: RoomId.WIXARIKA,
            standId: StandId.ARTE,
            mediaType: ExhibitMediaType.IMAGE_2D,
            title: "Original",
            creatorName: "",
            description: "",
            mediaUrl: "https://pub.r2.dev/m1.webp",
            sortOrder: 0,
          },
        ],
        storageUsageBytes: 100,
        maxStorageBytes: 8_589_934_592,
      });
      (fetcher.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        item: {
          id: "m1",
          roomId: RoomId.WIXARIKA,
          standId: StandId.ARTE,
          mediaType: ExhibitMediaType.IMAGE_2D,
          title: "Editado",
          creatorName: "",
          description: "",
          mediaUrl: "https://pub.r2.dev/m1.webp",
          sortOrder: 0,
        },
      });

      const store = new AdminMediaStore({
        fetcher,
        getToken: () => "jwt-token",
        onUnauthorized,
        processor,
      });
      await store.fetchCatalog();

      await store.updateItemMetadata({ id: "m1", title: "Editado" });
      expect(store.getState().successMessage).toBeNull();
      expect(store.getState().itemSuccess).toEqual({
        itemId: "m1",
        message: ADMIN_UI_TEXT.MEDIA_SUCCESS_EDIT,
      });

      await vi.advanceTimersByTimeAsync(4500);
      expect(store.getState().itemSuccess).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("defaults selectedRoomId to WIXARIKA and prevents selecting non-editable LOBBY stands", () => {
    const store = new AdminMediaStore({
      fetcher,
      getToken: () => "jwt-token",
      onUnauthorized,
      processor,
    });

    expect(store.getState().selectedRoomId).toBe(RoomId.WIXARIKA);
    store.setSelection(RoomId.LOBBY, StandId.BIENVENIDA);
    expect(store.getState().selectedRoomId).toBe(RoomId.WIXARIKA);
  });

  it("hydrates, uploads (720x1476), and deletes cultural portalCovers via AdminMediaStore", async () => {
    const portalBlob = new Blob(["portal-cover"], { type: "image/webp" });
    (processor as unknown as { optimizePortalCoverImage?: unknown }).optimizePortalCoverImage =
      vi.fn(async () => ({
        blob: portalBlob,
        width: 720,
        height: 1476,
        mimeType: "image/webp" as const,
      }));

    (fetcher.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      items: [],
      portalCovers: [
        {
          roomId: RoomId.NAAYERI,
          imageKey: "portals/naayeri/old.webp",
          imageUrl: "https://pub.r2.dev/portals/naayeri/old.webp",
          mimeType: "image/webp",
          fileSizeBytes: 50_000,
          width: 720,
          height: 1476,
          updatedAt: 1000,
        },
      ],
      storageUsageBytes: 50_000,
      maxStorageBytes: 8_589_934_592,
    });

    (fetcher.post as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        media: {
          key: "portals/wixarika/cover-1.webp",
          uploadUrl: "https://r2.example.com/portals/wixarika/cover-1.webp",
          headers: { "Content-Type": "image/webp", "Content-Length": "12" },
        },
      })
      .mockResolvedValueOnce({
        portalCover: {
          roomId: RoomId.WIXARIKA,
          imageKey: "portals/wixarika/cover-1.webp",
          imageUrl: "https://pub.r2.dev/portals/wixarika/cover-1.webp",
          mimeType: "image/webp",
          fileSizeBytes: 12,
          width: 720,
          height: 1476,
          updatedAt: 2000,
        },
        storageUsageBytes: 50_012,
      });

    (fetcher.delete as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      roomId: RoomId.WIXARIKA,
      storageUsageBytes: 50_000,
    });

    const store = new AdminMediaStore({
      fetcher,
      getToken: () => "jwt-token",
      onUnauthorized,
      processor,
    });

    await store.fetchCatalog();
    const stateAfterFetch = store.getState() as unknown as {
      portalCovers?: Array<{ roomId: RoomId }>;
    };
    expect(stateAfterFetch.portalCovers).toHaveLength(1);

    const uploadFn = (
      store as unknown as {
        uploadPortalCover?: (roomId: RoomId, file: Blob) => Promise<void>;
      }
    ).uploadPortalCover;
    const deleteFn = (
      store as unknown as {
        deletePortalCover?: (roomId: RoomId) => Promise<void>;
      }
    ).deletePortalCover;

    expect(typeof uploadFn).toBe("function");
    expect(typeof deleteFn).toBe("function");

    await uploadFn!.call(
      store,
      RoomId.WIXARIKA,
      new File(["raw"], "wix.png", { type: "image/png" }),
    );
    expect(fetcher.putBinary).toHaveBeenCalledWith(
      "https://r2.example.com/portals/wixarika/cover-1.webp",
      portalBlob,
      expect.objectContaining({ "Content-Type": "image/webp" }),
      expect.any(Function),
    );
    expect(
      (store.getState() as unknown as { portalCovers: Array<{ roomId: RoomId }> })
        .portalCovers.map((c) => c.roomId),
    ).toContain(RoomId.WIXARIKA);

    await deleteFn!.call(store, RoomId.WIXARIKA);
    expect(fetcher.delete).toHaveBeenCalledWith(
      `${ADMIN_MEDIA_ENDPOINTS.MEDIA}?portalRoomId=${RoomId.WIXARIKA}`,
      { Authorization: "Bearer jwt-token" },
    );
    expect(
      (store.getState() as unknown as { portalCovers: Array<{ roomId: RoomId }> })
        .portalCovers.map((c) => c.roomId),
    ).not.toContain(RoomId.WIXARIKA);
  });
});
