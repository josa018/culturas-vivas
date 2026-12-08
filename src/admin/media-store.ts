import {
  isHalfSbsMediaType,
  isVideoMediaType,
  type StandMediaItem,
  type StandMediaType,
} from "../experience/media-types";
import {
  CULTURE_ROOM_IDS,
  MEDIA_DIRTY_VERSION_STORAGE_KEY,
  ROOM_CATALOG,
  RoomId,
  StandId,
  isCultureRoom,
} from "../shared/room-catalog";
import { AdminFeedbackTimer } from "./admin-feedback-timer";
import {
  computeReorderedIds,
  requireAdminAuthHeaders,
  resolveAdminApiError,
} from "./admin-store-helpers";
import {
  createDefaultAdminFetcher,
  type AdminNetworkFetcher,
  type UploadProgressState,
} from "./admin-http-client";
import {
  ADMIN_MEDIA_ENDPOINTS,
  ADMIN_MEDIA_LIMITS,
  ADMIN_UI_TEXT,
} from "./constants";
import {
  createDefaultAdminDownloadTrigger,
  type AdminDownloadTrigger,
} from "./download-trigger";
import { AdminMediaProcessor } from "./media-processor";
import {
  deletePortalCoverOp,
  replaceVideoPosterOp,
  uploadPortalCoverOp,
  type MediaStoreOpsContext,
} from "./media-portal-cover-ops";

export interface AdminMediaItemRecord extends StandMediaItem {
  readonly mediaKey?: string;
  readonly posterKey?: string | null;
  readonly fileSizeBytes?: number;
}

export interface AdminPortalCoverRecord {
  readonly roomId: RoomId;
  readonly imageKey: string;
  readonly imageUrl: string;
  readonly mimeType: string;
  readonly fileSizeBytes: number;
  readonly width?: number;
  readonly height?: number;
  readonly updatedAt: number;
}

export type { UploadProgressState };

export interface ItemSuccessFeedback {
  readonly itemId: string;
  readonly message: string;
}

export interface AdminMediaState {
  readonly items: readonly AdminMediaItemRecord[];
  readonly portalCovers: readonly AdminPortalCoverRecord[];
  readonly isLoading: boolean;
  readonly isUploading: boolean;
  readonly uploadProgress: UploadProgressState | null;
  readonly error: string | null;
  readonly successMessage: string | null;
  readonly itemSuccess: ItemSuccessFeedback | null;
  readonly selectedRoomId: RoomId;
  readonly selectedStandId: StandId;
  readonly storageUsageBytes: number;
  readonly maxStorageBytes: number;
}

export interface UploadMediaInput {
  readonly roomId: RoomId;
  readonly standId: StandId;
  readonly file: Blob;
  readonly customPosterFile?: Blob | null;
  readonly posterSeekSeconds?: number;
  readonly mediaKind: StandMediaType;
  readonly title: string;
  readonly creatorName: string;
  readonly description: string;
}

export interface UpdateMediaMetadataInput {
  readonly id: string;
  readonly title?: string;
  readonly creatorName?: string;
  readonly description?: string;
  readonly mediaKind?: StandMediaType;
  readonly posterKey?: string;
}

export interface AdminMediaStoreOptions {
  readonly getToken: () => string | null;
  readonly onUnauthorized: () => void;
  readonly fetcher?: AdminNetworkFetcher;
  readonly processor?: AdminMediaProcessor;
  readonly downloadTrigger?: AdminDownloadTrigger;
}

interface MediaDownloadResponsePayload {
  readonly downloadUrl?: string;
  readonly filename?: string;
}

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

interface MediaCatalogResponsePayload {
  readonly items?: AdminMediaItemRecord[];
  readonly portalCovers?: AdminPortalCoverRecord[];
  readonly storageUsageBytes?: number;
  readonly maxStorageBytes?: number;
}

interface MediaCreateResponsePayload {
  readonly item: AdminMediaItemRecord;
  readonly storageUsageBytes?: number;
  readonly maxStorageBytes?: number;
}

interface MediaDeleteResponsePayload {
  readonly storageUsageBytes?: number;
  readonly maxStorageBytes?: number;
}

export type AdminMediaListener = (state: AdminMediaState) => void;

const DEFAULT_EDITABLE_MEDIA_ROOM_ID: RoomId =
  CULTURE_ROOM_IDS[0] ?? RoomId.WIXARIKA;

function getDefaultStandForRoom(roomId: RoomId): StandId {
  return ROOM_CATALOG[roomId].stands[0]?.standId ?? StandId.COSMOVISION;
}

export class AdminMediaStore {
  private readonly fetcher: AdminNetworkFetcher;
  private readonly processor: AdminMediaProcessor;
  private readonly downloadTrigger: AdminDownloadTrigger;
  private readonly getToken: () => string | null;
  private readonly onUnauthorized: () => void;
  private readonly listeners = new Set<AdminMediaListener>();
  private readonly successTimer: AdminFeedbackTimer;

  private state: AdminMediaState = {
    items: [],
    portalCovers: [],
    isLoading: false,
    isUploading: false,
    uploadProgress: null,
    error: null,
    successMessage: null,
    itemSuccess: null,
    selectedRoomId: DEFAULT_EDITABLE_MEDIA_ROOM_ID,
    selectedStandId: getDefaultStandForRoom(DEFAULT_EDITABLE_MEDIA_ROOM_ID),
    storageUsageBytes: 0,
    maxStorageBytes: ADMIN_MEDIA_LIMITS.MAX_TOTAL_BYTES,
  };

  constructor(options: AdminMediaStoreOptions) {
    this.getToken = options.getToken;
    this.onUnauthorized = options.onUnauthorized;
    this.fetcher = options.fetcher ?? createDefaultAdminFetcher();
    this.processor = options.processor ?? new AdminMediaProcessor();
    this.downloadTrigger =
      options.downloadTrigger ?? createDefaultAdminDownloadTrigger();
    this.successTimer = new AdminFeedbackTimer(
      ADMIN_MEDIA_LIMITS.SUCCESS_AUTO_DISMISS_MS,
      () => {
        this.updateState({ successMessage: null, itemSuccess: null });
      },
    );
  }

  public getState(): AdminMediaState {
    return this.state;
  }

  public subscribe(listener: AdminMediaListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setSelection(roomId: RoomId, standId?: StandId): void {
    if (!isCultureRoom(roomId)) {
      return;
    }
    const validStandIds = ROOM_CATALOG[roomId].stands.map((s) => s.standId);
    const resolvedStandId =
      standId && validStandIds.includes(standId)
        ? standId
        : getDefaultStandForRoom(roomId);
    this.updateState({
      selectedRoomId: roomId,
      selectedStandId: resolvedStandId,
      error: null,
      successMessage: null,
    });
  }

  public setValidationError(message: string): void {
    this.updateState({ error: message, successMessage: null });
  }

  public clearFeedback(): void {
    if (!this.state.error && !this.state.successMessage && !this.state.itemSuccess) {
      return;
    }
    this.updateState({ error: null, successMessage: null, itemSuccess: null });
  }

  public dispose(): void {
    this.successTimer.clear();
    this.listeners.clear();
  }

  public getSelectedItems(): AdminMediaItemRecord[] {
    return this.state.items
      .filter(
        (item) =>
          item.roomId === this.state.selectedRoomId &&
          item.standId === this.state.selectedStandId,
      )
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  public async fetchCatalog(): Promise<void> {
    const headers = this.buildAuthHeaders();
    if (!headers) {
      return;
    }

    this.updateState({ isLoading: true, error: null, successMessage: null });
    try {
      const payload = await this.fetcher.get<MediaCatalogResponsePayload>(
        ADMIN_MEDIA_ENDPOINTS.MEDIA,
        headers,
      );
      this.updateState({
        items: Array.isArray(payload.items) ? payload.items : [],
        portalCovers: Array.isArray(payload.portalCovers)
          ? payload.portalCovers
          : [],
        storageUsageBytes: payload.storageUsageBytes ?? 0,
        maxStorageBytes:
          payload.maxStorageBytes ?? ADMIN_MEDIA_LIMITS.MAX_TOTAL_BYTES,
        isLoading: false,
      });
    } catch (error) {
      this.handleApiError(error, ADMIN_UI_TEXT.MEDIA_ERROR_CATALOG_LOAD, {
        isLoading: false,
      });
    }
  }

  public async uploadMedia(input: UploadMediaInput): Promise<void> {
    const headers = this.buildAuthHeaders();
    if (!headers || !this.fetcher.putBinary) {
      return;
    }

    this.updateState({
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
      this.updateState({
        uploadProgress: {
          percent: scaled,
          stageLabel: ADMIN_UI_TEXT.UPLOAD_STAGE_UPLOADING,
        },
      });
    };
    try {
      const isVideo = isVideoMediaType(input.mediaKind);

      if (isVideo) {
        const preparedVideo =
          typeof this.processor.prepareMp4ForUpload === "function"
            ? (await this.processor.prepareMp4ForUpload(input.file)).file
            : input.file;

        let posterBlob: Blob;
        let posterMimeType: typeof ADMIN_MEDIA_LIMITS.OUTPUT_IMAGE_MIME;
        let videoWidth: number;
        let videoHeight: number;

        const isHalfSbs = isHalfSbsMediaType(input.mediaKind);

        if (input.customPosterFile) {
          if (typeof this.processor.optimizePosterImage === "function") {
            const customPoster = await this.processor.optimizePosterImage(
              input.customPosterFile,
            );
            posterBlob = customPoster.posterBlob;
            posterMimeType = customPoster.posterMimeType;
          } else {
            const customImg = await this.processor.optimizeImage(
              input.customPosterFile,
            );
            posterBlob = customImg.blob;
            posterMimeType = customImg.mimeType;
          }
          const extractedDims = await this.processor.extractVideoPoster(
            preparedVideo,
            input.posterSeekSeconds,
            { cropHalfSbsLeft: isHalfSbs },
          );
          videoWidth = extractedDims.videoWidth;
          videoHeight = extractedDims.videoHeight;
        } else {
          const extracted = await this.processor.extractVideoPoster(
            preparedVideo,
            input.posterSeekSeconds,
            { cropHalfSbsLeft: isHalfSbs },
          );
          posterBlob = extracted.posterBlob;
          posterMimeType = extracted.posterMimeType;
          videoWidth = extracted.videoWidth;
          videoHeight = extracted.videoHeight;
        }

        const presign = await this.fetcher.post<PresignResponsePayload>(
          ADMIN_MEDIA_ENDPOINTS.PRESIGN,
          {
            roomId: input.roomId,
            standId: input.standId,
            mediaKind: input.mediaKind,
            mimeType: "video/mp4",
            fileSizeBytes: preparedVideo.size,
            posterMimeType,
            posterSizeBytes: posterBlob.size,
          },
          headers,
        );

        emitUploadPercent(0);
        await this.fetcher.putBinary(
          presign.media.uploadUrl,
          preparedVideo,
          presign.media.headers,
          (progress) => emitUploadPercent(progress.percent),
        );
        this.updateState({
          uploadProgress: {
            percent: 96,
            stageLabel: ADMIN_UI_TEXT.UPLOAD_STAGE_SAVING,
          },
        });
        if (presign.poster) {
          await this.fetcher.putBinary(
            presign.poster.uploadUrl,
            posterBlob,
            presign.poster.headers,
          );
        }

        const created = await this.fetcher.post<MediaCreateResponsePayload>(
          ADMIN_MEDIA_ENDPOINTS.MEDIA,
          {
            roomId: input.roomId,
            standId: input.standId,
            mediaKind: input.mediaKind,
            title: input.title,
            creatorName: input.creatorName,
            description: input.description,
            mediaKey: presign.media.key,
            posterKey: presign.poster?.key ?? null,
            mimeType: "video/mp4",
            fileSizeBytes: preparedVideo.size,
            width: videoWidth,
            height: videoHeight,
          },
          headers,
        );

        this.markCatalogDirty();
        this.updateState({
          items: [...this.state.items, created.item],
          storageUsageBytes:
            created.storageUsageBytes ??
            this.state.storageUsageBytes + preparedVideo.size,
          maxStorageBytes:
            created.maxStorageBytes ?? this.state.maxStorageBytes,
          isUploading: false,
          uploadProgress: null,
          successMessage: ADMIN_UI_TEXT.MEDIA_SUCCESS_UPLOAD,
        });
        return;
      }

      const optimized = await this.processor.optimizeImage(input.file);
      const presign = await this.fetcher.post<PresignResponsePayload>(
        ADMIN_MEDIA_ENDPOINTS.PRESIGN,
        {
          roomId: input.roomId,
          standId: input.standId,
          mediaKind: input.mediaKind,
          mimeType: optimized.mimeType,
          fileSizeBytes: optimized.blob.size,
        },
        headers,
      );

      emitUploadPercent(0);
      await this.fetcher.putBinary(
        presign.media.uploadUrl,
        optimized.blob,
        presign.media.headers,
        (progress) => emitUploadPercent(progress.percent),
      );

      this.updateState({
        uploadProgress: {
          percent: 96,
          stageLabel: ADMIN_UI_TEXT.UPLOAD_STAGE_SAVING,
        },
      });
      const created = await this.fetcher.post<MediaCreateResponsePayload>(
        ADMIN_MEDIA_ENDPOINTS.MEDIA,
        {
          roomId: input.roomId,
          standId: input.standId,
          mediaKind: input.mediaKind,
          title: input.title,
          creatorName: input.creatorName,
          description: input.description,
          mediaKey: presign.media.key,
          mimeType: optimized.mimeType,
          fileSizeBytes: optimized.blob.size,
          width: optimized.width,
          height: optimized.height,
        },
        headers,
      );

      this.markCatalogDirty();
      this.updateState({
        items: [...this.state.items, created.item],
        storageUsageBytes:
          created.storageUsageBytes ??
          this.state.storageUsageBytes + optimized.blob.size,
        maxStorageBytes: created.maxStorageBytes ?? this.state.maxStorageBytes,
        isUploading: false,
        uploadProgress: null,
        successMessage: ADMIN_UI_TEXT.MEDIA_SUCCESS_UPLOAD,
      });
    } catch (error) {
      this.handleApiError(error, ADMIN_UI_TEXT.MEDIA_ERROR_UPLOAD_GENERIC, {
        isUploading: false,
        uploadProgress: null,
      });
    }
  }

  public async previewVideoPoster(
    file: Blob,
    seekSeconds?: number,
    isHalfSbs = false,
  ): Promise<Blob | null> {
    if (typeof this.processor.extractVideoPoster !== "function") {
      return null;
    }
    const extracted = await this.processor.extractVideoPoster(file, seekSeconds, {
      cropHalfSbsLeft: isHalfSbs,
    });
    return extracted.posterBlob;
  }

  public async replaceVideoPoster(id: string, posterFile: Blob): Promise<boolean> {
    return replaceVideoPosterOp(this.createOpsContext(), id, posterFile);
  }

  public async updateItemMetadata(
    input: UpdateMediaMetadataInput,
  ): Promise<boolean> {
    const headers = this.buildAuthHeaders();
    if (!headers || !this.fetcher.patch) {
      return false;
    }

    try {
      const response = await this.fetcher.patch<{ item: AdminMediaItemRecord }>(
        ADMIN_MEDIA_ENDPOINTS.MEDIA,
        input,
        headers,
      );
      if (response?.item) {
        this.markCatalogDirty();
        this.updateState({
          items: this.state.items.map((item) =>
            item.id === input.id ? response.item : item,
          ),
          error: null,
          successMessage: null,
          itemSuccess: {
            itemId: input.id,
            message: ADMIN_UI_TEXT.MEDIA_SUCCESS_EDIT,
          },
        });
        return true;
      }
      return false;
    } catch (error) {
      this.handleApiError(error, "No se pudo actualizar el elemento.");
      return false;
    }
  }

  public async moveItem(id: string, direction: "up" | "down"): Promise<void> {
    const orderedIds = computeReorderedIds(
      this.getSelectedItems(),
      id,
      direction,
    );
    if (!orderedIds) {
      return;
    }

    await this.reorderItems(
      this.state.selectedRoomId,
      this.state.selectedStandId,
      orderedIds,
    );
  }

  public async reorderItems(
    roomId: RoomId,
    standId: StandId,
    orderedIds: readonly string[],
  ): Promise<void> {
    const headers = this.buildAuthHeaders();
    if (!headers || !this.fetcher.patch) {
      return;
    }

    try {
      await this.fetcher.patch(
        ADMIN_MEDIA_ENDPOINTS.MEDIA,
        { roomId, standId, orderedIds },
        headers,
      );
      const orderLookup = new Map(orderedIds.map((id, idx) => [id, idx]));
      this.markCatalogDirty();
      this.updateState({
        items: this.state.items.map((item) => {
          if (item.roomId === roomId && item.standId === standId) {
            const nextOrder = orderLookup.get(item.id);
            if (nextOrder !== undefined) {
              return { ...item, sortOrder: nextOrder };
            }
          }
          return item;
        }),
        error: null,
        successMessage: ADMIN_UI_TEXT.MEDIA_SUCCESS_REORDER,
      });
    } catch (error) {
      this.handleApiError(error, "No se pudo reordenar el stand.");
    }
  }

  public async deleteItem(id: string): Promise<void> {
    const headers = this.buildAuthHeaders();
    if (!headers || !this.fetcher.delete) {
      return;
    }

    try {
      const response = await this.fetcher.delete<MediaDeleteResponsePayload>(
        `${ADMIN_MEDIA_ENDPOINTS.MEDIA}?id=${encodeURIComponent(id)}`,
        headers,
      );
      this.markCatalogDirty();
      this.updateState({
        items: this.state.items.filter((item) => item.id !== id),
        storageUsageBytes:
          response?.storageUsageBytes ?? this.state.storageUsageBytes,
        maxStorageBytes:
          response?.maxStorageBytes ?? this.state.maxStorageBytes,
        error: null,
        successMessage: ADMIN_UI_TEXT.MEDIA_SUCCESS_DELETE,
      });
    } catch (error) {
      this.handleApiError(error, "No se pudo eliminar el elemento.");
    }
  }

  public async requestDownload(id: string): Promise<void> {
    const headers = this.buildAuthHeaders();
    if (!headers) {
      return;
    }

    this.updateState({ error: null, successMessage: null });
    try {
      const payload = await this.fetcher.get<MediaDownloadResponsePayload>(
        `${ADMIN_MEDIA_ENDPOINTS.MEDIA}?downloadId=${encodeURIComponent(id)}`,
        headers,
      );
      if (!payload?.downloadUrl) {
        throw new Error(ADMIN_UI_TEXT.MEDIA_ERROR_DOWNLOAD);
      }
      this.downloadTrigger(payload.downloadUrl, payload.filename ?? "archivo");
      this.updateState({
        error: null,
        successMessage: ADMIN_UI_TEXT.MEDIA_SUCCESS_DOWNLOAD,
      });
    } catch (error) {
      this.handleApiError(error, ADMIN_UI_TEXT.MEDIA_ERROR_DOWNLOAD);
    }
  }

  public async uploadPortalCover(roomId: RoomId, file: Blob): Promise<void> {
    await uploadPortalCoverOp(this.createOpsContext(), roomId, file);
  }

  public async deletePortalCover(roomId: RoomId): Promise<void> {
    await deletePortalCoverOp(this.createOpsContext(), roomId);
  }

  private createOpsContext(): MediaStoreOpsContext {
    return {
      fetcher: this.fetcher,
      processor: this.processor,
      getState: () => this.state,
      buildAuthHeaders: () => this.buildAuthHeaders(),
      updateState: (patch) => this.updateState(patch),
      handleApiError: (error, fallback, extra) =>
        this.handleApiError(error, fallback, extra),
      markCatalogDirty: () => this.markCatalogDirty(),
    };
  }

  private markCatalogDirty(): void {
    try {
      if (typeof globalThis.sessionStorage !== "undefined") {
        globalThis.sessionStorage.setItem(
          MEDIA_DIRTY_VERSION_STORAGE_KEY,
          String(Date.now()),
        );
      }
    } catch {
      // Storage may be disabled in private browsing contexts
    }
  }

  private buildAuthHeaders(): Record<string, string> | null {
    return requireAdminAuthHeaders(this.getToken, this.onUnauthorized);
  }

  private handleApiError(
    error: unknown,
    fallbackMessage: string,
    extraPatch: Partial<AdminMediaState> = {},
  ): void {
    const resolved = resolveAdminApiError(
      error,
      fallbackMessage,
      this.onUnauthorized,
    );
    this.updateState({
      ...extraPatch,
      error: resolved.isUnauthorized ? null : resolved.message,
      successMessage: null,
      itemSuccess: null,
    });
  }

  private updateState(patch: Partial<AdminMediaState>): void {
    const touchesFeedback =
      patch.successMessage !== undefined ||
      patch.itemSuccess !== undefined ||
      patch.error !== undefined;
    const nextPatch: Partial<AdminMediaState> =
      patch.successMessage && patch.itemSuccess === undefined
        ? { ...patch, itemSuccess: null }
        : patch;

    this.state = { ...this.state, ...nextPatch };

    if (touchesFeedback) {
      this.successTimer.clear();
      if (this.state.successMessage || this.state.itemSuccess) {
        this.successTimer.schedule();
      }
    }

    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}
