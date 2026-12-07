import { isVideoMediaType } from "../experience/media-types";
import {
  PORTAL_COVER_ASSET_KIND,
  RoomId,
  isCultureRoom,
} from "../shared/room-catalog";
import type { AdminNetworkFetcher } from "./admin-http-client";
import {
  ADMIN_MEDIA_ENDPOINTS,
  ADMIN_MEDIA_LIMITS,
  ADMIN_UI_TEXT,
} from "./constants";
import type { AdminMediaProcessor } from "./media-processor";
import type {
  AdminMediaItemRecord,
  AdminMediaState,
  AdminPortalCoverRecord,
} from "./media-store";

interface PresignTargetPayload {
  readonly key: string;
  readonly uploadUrl: string;
  readonly headers: Record<string, string>;
}

interface PresignResponsePayload {
  readonly media: PresignTargetPayload;
  readonly poster?: PresignTargetPayload;
  readonly storageUsageBytes: number;
  readonly maxStorageBytes: number;
}

interface PortalCoverUpsertResponsePayload {
  readonly portalCover: AdminPortalCoverRecord;
  readonly storageUsageBytes?: number;
  readonly maxStorageBytes?: number;
}

interface MediaDeleteResponsePayload {
  readonly storageUsageBytes?: number;
  readonly maxStorageBytes?: number;
}

export interface MediaStoreOpsContext {
  readonly fetcher: AdminNetworkFetcher;
  readonly processor: AdminMediaProcessor;
  readonly getState: () => AdminMediaState;
  readonly buildAuthHeaders: () => Record<string, string> | null;
  readonly updateState: (patch: Partial<AdminMediaState>) => void;
  readonly handleApiError: (
    error: unknown,
    fallbackMessage: string,
    extraPatch?: Partial<AdminMediaState>,
  ) => void;
  readonly markCatalogDirty: () => void;
}

export async function replaceVideoPosterOp(
  ctx: MediaStoreOpsContext,
  id: string,
  posterFile: Blob,
): Promise<boolean> {
  const headers = ctx.buildAuthHeaders();
  if (!headers || !ctx.fetcher.putBinary || !ctx.fetcher.patch) {
    return false;
  }
  const targetItem = ctx.getState().items.find((item) => item.id === id);
  if (!targetItem || !isVideoMediaType(targetItem.mediaType)) {
    ctx.updateState({
      error: ADMIN_UI_TEXT.MEDIA_ERROR_POSTER_VIDEO_ONLY,
    });
    return false;
  }

  ctx.updateState({
    isUploading: true,
    error: null,
    successMessage: null,
    itemSuccess: null,
  });
  try {
    let posterBlob: Blob;
    let posterMimeType: typeof ADMIN_MEDIA_LIMITS.OUTPUT_IMAGE_MIME;
    if (typeof ctx.processor.optimizePosterImage === "function") {
      const optimizedPoster =
        await ctx.processor.optimizePosterImage(posterFile);
      posterBlob = optimizedPoster.posterBlob;
      posterMimeType = optimizedPoster.posterMimeType;
    } else {
      const optimizedImg = await ctx.processor.optimizeImage(posterFile);
      posterBlob = optimizedImg.blob;
      posterMimeType = optimizedImg.mimeType;
    }

    const presign = await ctx.fetcher.post<{
      poster?: PresignTargetPayload;
    }>(
      ADMIN_MEDIA_ENDPOINTS.PRESIGN,
      {
        posterOnly: true,
        roomId: targetItem.roomId,
        standId: targetItem.standId,
        posterMimeType,
        posterSizeBytes: posterBlob.size,
      },
      headers,
    );

    if (!presign.poster) {
      throw new Error(ADMIN_UI_TEXT.MEDIA_ERROR_POSTER_PRESIGN);
    }

    await ctx.fetcher.putBinary(
      presign.poster.uploadUrl,
      posterBlob,
      presign.poster.headers,
    );

    const response = await ctx.fetcher.patch<{ item: AdminMediaItemRecord }>(
      ADMIN_MEDIA_ENDPOINTS.MEDIA,
      {
        id,
        posterKey: presign.poster.key,
      },
      headers,
    );

    ctx.markCatalogDirty();
    ctx.updateState({
      items: ctx.getState().items.map((item) =>
        item.id === id && response?.item ? response.item : item,
      ),
      isUploading: false,
      successMessage: null,
      itemSuccess: {
        itemId: id,
        message: ADMIN_UI_TEXT.MEDIA_SUCCESS_POSTER,
      },
    });
    return true;
  } catch (error) {
    ctx.handleApiError(error, ADMIN_UI_TEXT.MEDIA_ERROR_POSTER_UPDATE, {
      isUploading: false,
    });
    return false;
  }
}

export async function uploadPortalCoverOp(
  ctx: MediaStoreOpsContext,
  roomId: RoomId,
  file: Blob,
): Promise<void> {
  if (!isCultureRoom(roomId)) {
    return;
  }
  const headers = ctx.buildAuthHeaders();
  if (!headers || !ctx.fetcher.putBinary) {
    return;
  }

  ctx.updateState({
    isUploading: true,
    uploadProgress: {
      percent: 5,
      stageLabel: ADMIN_UI_TEXT.UPLOAD_STAGE_PREPARING,
    },
    error: null,
    successMessage: null,
  });
  const emitUploadPercent = (rawPercent: number) => {
    const scaled = Math.min(
      95,
      Math.max(10, Math.round(10 + (rawPercent * 85) / 100)),
    );
    ctx.updateState({
      uploadProgress: {
        percent: scaled,
        stageLabel: ADMIN_UI_TEXT.UPLOAD_STAGE_UPLOADING,
      },
    });
  };

  try {
    const optimized =
      typeof ctx.processor.optimizePortalCoverImage === "function"
        ? await ctx.processor.optimizePortalCoverImage(file)
        : await ctx.processor.optimizeImage(file);

    const presign = await ctx.fetcher.post<PresignResponsePayload>(
      ADMIN_MEDIA_ENDPOINTS.PRESIGN,
      {
        assetKind: PORTAL_COVER_ASSET_KIND,
        roomId,
        mimeType: optimized.mimeType,
        fileSizeBytes: optimized.blob.size,
      },
      headers,
    );

    emitUploadPercent(0);
    await ctx.fetcher.putBinary(
      presign.media.uploadUrl,
      optimized.blob,
      presign.media.headers,
      (progress) => emitUploadPercent(progress.percent),
    );

    ctx.updateState({
      uploadProgress: {
        percent: 96,
        stageLabel: ADMIN_UI_TEXT.UPLOAD_STAGE_SAVING,
      },
    });
    const saved = await ctx.fetcher.post<PortalCoverUpsertResponsePayload>(
      ADMIN_MEDIA_ENDPOINTS.MEDIA,
      {
        assetKind: PORTAL_COVER_ASSET_KIND,
        roomId,
        imageKey: presign.media.key,
        mimeType: optimized.mimeType,
        fileSizeBytes: optimized.blob.size,
        width: optimized.width,
        height: optimized.height,
      },
      headers,
    );

    const current = ctx.getState();
    const remaining = current.portalCovers.filter(
      (cover) => cover.roomId !== roomId,
    );
    ctx.markCatalogDirty();
    ctx.updateState({
      portalCovers: [...remaining, saved.portalCover],
      storageUsageBytes: saved.storageUsageBytes ?? current.storageUsageBytes,
      maxStorageBytes: saved.maxStorageBytes ?? current.maxStorageBytes,
      isUploading: false,
      uploadProgress: null,
      successMessage: ADMIN_UI_TEXT.PORTAL_COVER_SUCCESS_UPLOAD,
    });
  } catch (error) {
    ctx.handleApiError(error, ADMIN_UI_TEXT.PORTAL_COVER_ERROR_UPLOAD, {
      isUploading: false,
      uploadProgress: null,
    });
  }
}

export async function deletePortalCoverOp(
  ctx: MediaStoreOpsContext,
  roomId: RoomId,
): Promise<void> {
  if (!isCultureRoom(roomId)) {
    return;
  }
  const headers = ctx.buildAuthHeaders();
  if (!headers || !ctx.fetcher.delete) {
    return;
  }

  try {
    const response = await ctx.fetcher.delete<MediaDeleteResponsePayload>(
      `${ADMIN_MEDIA_ENDPOINTS.MEDIA}?portalRoomId=${encodeURIComponent(roomId)}`,
      headers,
    );
    const current = ctx.getState();
    ctx.markCatalogDirty();
    ctx.updateState({
      portalCovers: current.portalCovers.filter(
        (cover) => cover.roomId !== roomId,
      ),
      storageUsageBytes:
        response?.storageUsageBytes ?? current.storageUsageBytes,
      maxStorageBytes: response?.maxStorageBytes ?? current.maxStorageBytes,
      error: null,
      successMessage: ADMIN_UI_TEXT.PORTAL_COVER_SUCCESS_DELETE,
    });
  } catch (error) {
    ctx.handleApiError(error, ADMIN_UI_TEXT.PORTAL_COVER_ERROR_DELETE);
  }
}
