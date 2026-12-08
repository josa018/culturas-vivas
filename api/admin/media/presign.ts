import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import { authorizeAdminRequest, type AdminTokenClaims } from "../../_auth.js";
import { getDb } from "../../_db.js";
import {
  API_HTTP_STATUS,
  logApiError,
  parseJsonObjectBody,
  setNoStoreHeader,
  type ServerlessRequest,
  type ServerlessResponse,
} from "../../_http.js";
import {
  AUDIO_MIME_TO_EXTENSION,
  AUDIO_PRESIGN_ASSET_KIND,
  AUDIO_STORAGE_LIMITS,
  buildAudioKeyPrefix,
  validateAudioPresignRequest,
} from "../../_audio-validation.js";
import { fetchCombinedStorageUsageBytes } from "../../_media-catalog.js";
import {
  buildMediaKeyPrefix,
  MEDIA_STORAGE_LIMITS,
  MIME_TO_EXTENSION,
  validatePortalCoverPresignRequest,
  validatePosterPresignRequest,
  validatePresignRequest,
  validateQuotaCapacity,
} from "../../_media-validation.js";
import {
  PORTAL_COVER_ASSET_KIND,
  buildPortalCoverKeyPrefix,
} from "../../../src/shared/room-catalog.js";
import {
  createMediaStorageProviderFromEnv,
  STORAGE_DEFAULTS,
  type MediaStorageProvider,
  type PresignedUploadTarget,
} from "../../_storage.js";

const DEFAULT_IMAGE_EXTENSION = "webp";
const DEFAULT_AUDIO_EXTENSION = "mp3";

export interface PresignMediaHandlerDeps {
  readonly resolveDb?: () => Client;
  readonly resolveStorage?: () => MediaStorageProvider;
  readonly verifyToken?: (
    headers?: Record<string, string | string[] | undefined>,
  ) => Promise<AdminTokenClaims | null>;
  readonly generateId?: () => string;
}

interface PresignJob {
  readonly incomingBytes: number;
  readonly errorScope: string;
  readonly errorMessage: string;
  readonly signTargets: (
    storage: MediaStorageProvider,
    itemId: string,
  ) => Promise<{
    readonly media?: PresignedUploadTarget;
    readonly poster?: PresignedUploadTarget;
  }>;
}

async function executePresignedUpload(
  job: PresignJob,
  res: ServerlessResponse,
  resolveDb: () => Client,
  resolveStorage: () => MediaStorageProvider,
  generateId: () => string,
): Promise<void> {
  try {
    const db = resolveDb();
    const storageUsageBytes = await fetchCombinedStorageUsageBytes(db);
    const quotaCheck = validateQuotaCapacity(
      storageUsageBytes,
      job.incomingBytes,
    );
    if (!quotaCheck.ok) {
      res.status(quotaCheck.status).json({
        error: quotaCheck.error,
        storageUsageBytes,
        maxStorageBytes: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
      });
      return;
    }

    const storage = resolveStorage();
    const itemId = generateId();
    const signed = await job.signTargets(storage, itemId);

    res.status(API_HTTP_STATUS.OK).json({
      itemId,
      storageProvider: storage.getProviderId(),
      ...(signed.media ? { media: signed.media } : {}),
      ...(signed.poster ? { poster: signed.poster } : {}),
      storageUsageBytes,
      maxStorageBytes: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
    });
  } catch (error) {
    logApiError(job.errorScope, error);
    res.status(API_HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      error: job.errorMessage,
    });
  }
}

/**
 * Issues AWS SigV4 presigned R2 upload URLs for stand media, standalone video posters,
 * portal covers (`media` permission), and room audio tracks (`audio` permission).
 */
export function createPresignMediaHandler(deps: PresignMediaHandlerDeps = {}) {
  const resolveDb = deps.resolveDb ?? getDb;
  const resolveStorage =
    deps.resolveStorage ?? (() => createMediaStorageProviderFromEnv());
  const generateId = deps.generateId ?? (() => randomUUID());

  return async function handler(
    req: ServerlessRequest,
    res: ServerlessResponse,
  ): Promise<void> {
    setNoStoreHeader(res);

    if (req.method !== "POST") {
      res.status(API_HTTP_STATUS.METHOD_NOT_ALLOWED).json({
        error: "Method not allowed. Use POST.",
      });
      return;
    }

    let auth;
    try {
      auth = await authorizeAdminRequest({
        headers: req.headers,
        resolveDb,
        verifyToken: deps.verifyToken,
      });
    } catch (error) {
      logApiError("/api/admin/media/presign#auth", error);
      res.status(API_HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        error: "Failed to verify administrative session.",
      });
      return;
    }

    if (!auth.ok) {
      res.status(auth.status).json({ error: auth.error });
      return;
    }

    const hasMedia = auth.actor.permissions.includes("media");
    const hasAudio = auth.actor.permissions.includes("audio");
    if (!hasMedia && !hasAudio) {
      res.status(API_HTTP_STATUS.FORBIDDEN).json({
        error: "Insufficient permissions.",
      });
      return;
    }

    const body = parseJsonObjectBody(req.body);
    if (!body) {
      res.status(API_HTTP_STATUS.BAD_REQUEST).json({
        error: "Request body must be a JSON object.",
      });
      return;
    }

    const requiredPermission =
      body.assetKind === AUDIO_PRESIGN_ASSET_KIND ? "audio" : "media";
    if (!auth.actor.permissions.includes(requiredPermission)) {
      res.status(API_HTTP_STATUS.FORBIDDEN).json({
        error: "Insufficient permissions.",
      });
      return;
    }

    if (body.assetKind === PORTAL_COVER_ASSET_KIND) {
      const coverValidation = validatePortalCoverPresignRequest({
        roomId: body.roomId,
        mimeType: body.mimeType,
        fileSizeBytes: body.fileSizeBytes,
      });
      if (!coverValidation.ok) {
        res
          .status(coverValidation.status)
          .json({ error: coverValidation.error });
        return;
      }
      const v = coverValidation.value;
      await executePresignedUpload(
        {
          incomingBytes: v.fileSizeBytes,
          errorScope: "/api/admin/media/presign#portal-cover",
          errorMessage: "Failed to generate portal cover upload signature.",
          signTargets: async (storage, itemId) => {
            const ext = MIME_TO_EXTENSION[v.mimeType] ?? DEFAULT_IMAGE_EXTENSION;
            const media = await storage.createPresignedUpload({
              objectKey: `${buildPortalCoverKeyPrefix(v.roomId)}${itemId}.${ext}`,
              contentType: v.mimeType,
              contentLength: v.fileSizeBytes,
              expiresInSeconds: MEDIA_STORAGE_LIMITS.PRESIGN_TTL_SECONDS,
            });
            return { media };
          },
        },
        res,
        resolveDb,
        resolveStorage,
        generateId,
      );
      return;
    }

    if (body.assetKind === AUDIO_PRESIGN_ASSET_KIND) {
      const audioValidation = validateAudioPresignRequest({
        roomId: body.roomId,
        mimeType: body.mimeType,
        fileSizeBytes: body.fileSizeBytes,
      });
      if (!audioValidation.ok) {
        res
          .status(audioValidation.status)
          .json({ error: audioValidation.error });
        return;
      }
      const v = audioValidation.value;
      await executePresignedUpload(
        {
          incomingBytes: v.fileSizeBytes,
          errorScope: "/api/admin/media/presign#audio",
          errorMessage: "Failed to generate audio upload signature.",
          signTargets: async (storage, itemId) => {
            const ext =
              AUDIO_MIME_TO_EXTENSION[v.mimeType] ?? DEFAULT_AUDIO_EXTENSION;
            const media = await storage.createPresignedUpload({
              objectKey: `${buildAudioKeyPrefix(v.roomId)}${itemId}.${ext}`,
              contentType: v.mimeType,
              contentLength: v.fileSizeBytes,
              expiresInSeconds: AUDIO_STORAGE_LIMITS.PRESIGN_TTL_SECONDS,
            });
            return { media };
          },
        },
        res,
        resolveDb,
        resolveStorage,
        generateId,
      );
      return;
    }

    if (body.posterOnly === true) {
      const posterValidation = validatePosterPresignRequest({
        roomId: body.roomId,
        standId: body.standId,
        posterMimeType: body.posterMimeType,
        posterSizeBytes: body.posterSizeBytes,
      });
      if (!posterValidation.ok) {
        res
          .status(posterValidation.status)
          .json({ error: posterValidation.error });
        return;
      }
      const v = posterValidation.value;
      await executePresignedUpload(
        {
          incomingBytes: v.posterSizeBytes,
          errorScope: "/api/admin/media/presign#poster-only",
          errorMessage: "Failed to generate poster upload signature.",
          signTargets: async (storage, itemId) => {
            const ext =
              MIME_TO_EXTENSION[v.posterMimeType] ?? DEFAULT_IMAGE_EXTENSION;
            const poster = await storage.createPresignedUpload({
              objectKey: `${buildMediaKeyPrefix(v.roomId, v.standId)}${itemId}-poster.${ext}`,
              contentType: v.posterMimeType,
              contentLength: v.posterSizeBytes,
              expiresInSeconds: MEDIA_STORAGE_LIMITS.PRESIGN_TTL_SECONDS,
            });
            return { poster };
          },
        },
        res,
        resolveDb,
        resolveStorage,
        generateId,
      );
      return;
    }

    const validation = validatePresignRequest({
      roomId: body.roomId,
      standId: body.standId,
      mediaKind: body.mediaKind,
      mimeType: body.mimeType,
      fileSizeBytes: body.fileSizeBytes,
      posterMimeType: body.posterMimeType,
      posterSizeBytes: body.posterSizeBytes,
    });
    if (!validation.ok) {
      res.status(validation.status).json({ error: validation.error });
      return;
    }
    const v = validation.value;
    await executePresignedUpload(
      {
        incomingBytes: v.fileSizeBytes + (v.posterSizeBytes ?? 0),
        errorScope: "/api/admin/media/presign",
        errorMessage: "Failed to generate upload signature.",
        signTargets: async (storage, itemId) => {
          const prefix = buildMediaKeyPrefix(v.roomId, v.standId);
          const mediaExt =
            MIME_TO_EXTENSION[v.mimeType] ??
            STORAGE_DEFAULTS.FALLBACK_EXTENSION;
          const media = await storage.createPresignedUpload({
            objectKey: `${prefix}${itemId}.${mediaExt}`,
            contentType: v.mimeType,
            contentLength: v.fileSizeBytes,
            expiresInSeconds: MEDIA_STORAGE_LIMITS.PRESIGN_TTL_SECONDS,
          });
          let poster: PresignedUploadTarget | undefined;
          if (v.posterMimeType && v.posterSizeBytes) {
            const posterExt =
              MIME_TO_EXTENSION[v.posterMimeType] ?? DEFAULT_IMAGE_EXTENSION;
            poster = await storage.createPresignedUpload({
              objectKey: `${prefix}${itemId}-poster.${posterExt}`,
              contentType: v.posterMimeType,
              contentLength: v.posterSizeBytes,
              expiresInSeconds: MEDIA_STORAGE_LIMITS.PRESIGN_TTL_SECONDS,
            });
          }
          return { media, poster };
        },
      },
      res,
      resolveDb,
      resolveStorage,
      generateId,
    );
  };
}

export default createPresignMediaHandler();
