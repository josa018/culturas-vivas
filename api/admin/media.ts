import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import {
  handleAdminMediaDelete,
  handleAdminMediaPatch,
  handleAdminMediaPost,
} from "../_admin-media-mutations.js";
import { authorizeAdminRequest, type AdminTokenClaims } from "../_auth.js";
import { getDb } from "../_db.js";
import {
  API_HTTP_STATUS,
  extractQueryParam,
  logApiError,
  setNoStoreHeader,
  type ServerlessRequest,
  type ServerlessResponse,
} from "../_http.js";
import { fetchMediaCatalogSnapshot } from "../_media-catalog.js";
import {
  MEDIA_STORAGE_LIMITS,
  MIME_TO_EXTENSION,
} from "../_media-validation.js";
import {
  buildSafeDownloadFilename,
  createMediaStorageProviderFromEnv,
  resolveDownloadTargetPayload,
  STORAGE_DEFAULTS,
  type MediaStorageProvider,
} from "../_storage.js";

export interface AdminMediaHandlerDeps {
  readonly resolveDb?: () => Client;
  readonly resolveStorage?: () => MediaStorageProvider;
  readonly verifyToken?: (
    headers?: Record<string, string | string[] | undefined>,
  ) => Promise<AdminTokenClaims | null>;
  readonly resolvePublicBaseUrl?: () => string | undefined;
  readonly now?: () => number;
  readonly generateId?: () => string;
}

/**
 * Authenticated stand media and portal cover CMS endpoint (`media` permission).
 * Supports catalog listing & presigned downloads (`GET`), stand/portal creation (`POST`),
 * stand reorder & metadata/poster updates (`PATCH`), and DB-first deletion (`DELETE`).
 */
export function createAdminMediaHandler(deps: AdminMediaHandlerDeps = {}) {
  const resolveDb = deps.resolveDb ?? getDb;
  const resolveStorage =
    deps.resolveStorage ?? (() => createMediaStorageProviderFromEnv());
  const resolvePublicBaseUrl =
    deps.resolvePublicBaseUrl ?? (() => process.env.MEDIA_PUBLIC_BASE_URL);
  const now = deps.now ?? (() => Date.now());
  const generateId = deps.generateId ?? (() => randomUUID());

  const mutationCtx = {
    resolveDb,
    resolveStorage,
    resolvePublicBaseUrl,
    now,
    generateId,
  };

  async function handleGet(
    req: ServerlessRequest,
    res: ServerlessResponse,
  ): Promise<void> {
    const downloadId = extractQueryParam(req, "downloadId");
    const db = resolveDb();

    if (downloadId !== null) {
      const cleanId = downloadId.trim();
      if (!cleanId) {
        res
          .status(API_HTTP_STATUS.BAD_REQUEST)
          .json({ error: "Invalid downloadId." });
        return;
      }

      const rowRes = await db.execute({
        sql: "SELECT title, media_key, mime_type FROM room_media_items WHERE id = ?",
        args: [cleanId],
      });
      if (rowRes.rows.length === 0) {
        res
          .status(API_HTTP_STATUS.NOT_FOUND)
          .json({ error: "Media item not found." });
        return;
      }

      const row = rowRes.rows[0] as {
        title?: unknown;
        media_key?: unknown;
        mime_type?: unknown;
      };
      const mimeType = String(row.mime_type ?? "");
      const ext =
        MIME_TO_EXTENSION[mimeType] ?? STORAGE_DEFAULTS.FALLBACK_EXTENSION;
      const filename = buildSafeDownloadFilename(
        String(row.title ?? ""),
        ext,
        STORAGE_DEFAULTS.FALLBACK_FILE_BASE,
      );
      const payload = await resolveDownloadTargetPayload({
        storage: resolveStorage(),
        objectKey: String(row.media_key ?? ""),
        filename,
        publicBaseUrl: resolvePublicBaseUrl(),
        expiresInSeconds: MEDIA_STORAGE_LIMITS.PRESIGN_TTL_SECONDS,
      });

      res.status(API_HTTP_STATUS.OK).json(payload);
      return;
    }

    const { items, portalCovers, storageUsageBytes } =
      await fetchMediaCatalogSnapshot(db, resolvePublicBaseUrl());

    res.status(API_HTTP_STATUS.OK).json({
      items,
      portalCovers,
      storageUsageBytes,
      maxStorageBytes: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
    });
  }

  return async function handler(
    req: ServerlessRequest,
    res: ServerlessResponse,
  ): Promise<void> {
    setNoStoreHeader(res);

    try {
      const auth = await authorizeAdminRequest({
        headers: req.headers,
        requiredPermission: "media",
        resolveDb,
        verifyToken: deps.verifyToken,
      });
      if (!auth.ok) {
        res.status(auth.status).json({ error: auth.error });
        return;
      }

      switch (req.method) {
        case "GET":
          await handleGet(req, res);
          return;
        case "POST":
          await handleAdminMediaPost(req, res, auth.actor, mutationCtx);
          return;
        case "PATCH":
          await handleAdminMediaPatch(req, res, auth.actor, mutationCtx);
          return;
        case "DELETE":
          await handleAdminMediaDelete(req, res, auth.actor, mutationCtx);
          return;
        default:
          res.status(API_HTTP_STATUS.METHOD_NOT_ALLOWED).json({
            error: "Method not allowed.",
          });
      }
    } catch (error) {
      logApiError("/api/admin/media", error);
      res.status(API_HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        error: "Failed to process media request.",
      });
    }
  };
}

export default createAdminMediaHandler();
