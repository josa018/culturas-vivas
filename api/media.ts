import type { Client } from "@libsql/client";
import { getDb } from "./_db.js";
import {
  API_HTTP_STATUS,
  logApiError,
  type ServerlessRequest,
  type ServerlessResponse,
} from "./_http.js";
import {
  fetchMediaCatalogSnapshot,
  serializeMediaRow,
  serializePortalCoverRow,
  type MediaCatalogRow,
  type PortalCoverRow,
  type SerializedPortalCover,
  type SerializedStandMediaItem,
} from "./_media-catalog.js";
import { MEDIA_STORAGE_LIMITS } from "./_media-validation.js";

const PUBLIC_MEDIA_CACHE_HEADER =
  "public, max-age=30, stale-while-revalidate=120";

export {
  serializeMediaRow,
  serializePortalCoverRow,
  type MediaCatalogRow,
  type PortalCoverRow,
  type SerializedPortalCover,
  type SerializedStandMediaItem,
};

export interface MediaGetHandlerDeps {
  readonly resolveDb?: () => Client;
  readonly resolvePublicBaseUrl?: () => string | undefined;
}

/**
 * Public read-only stand media catalog, portal covers, and unified three-table storage usage.
 */
export function createMediaGetHandler(deps: MediaGetHandlerDeps = {}) {
  const resolveDb = deps.resolveDb ?? getDb;
  const resolvePublicBaseUrl =
    deps.resolvePublicBaseUrl ?? (() => process.env.MEDIA_PUBLIC_BASE_URL);

  return async function handler(
    req: ServerlessRequest,
    res: ServerlessResponse,
  ): Promise<void> {
    if (req.method !== "GET") {
      res.status(API_HTTP_STATUS.METHOD_NOT_ALLOWED).json({
        error: "Method not allowed. Use GET.",
      });
      return;
    }

    try {
      const db = resolveDb();
      const baseUrl = resolvePublicBaseUrl();
      const { items, portalCovers, storageUsageBytes } =
        await fetchMediaCatalogSnapshot(db, baseUrl);

      res.setHeader?.("Cache-Control", PUBLIC_MEDIA_CACHE_HEADER);
      res.status(API_HTTP_STATUS.OK).json({
        items,
        portalCovers,
        storageUsageBytes,
        maxStorageBytes: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
      });
    } catch (error) {
      logApiError("/api/media", error);
      res.status(API_HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        error: "Failed to load media catalog.",
      });
    }
  };
}

export default createMediaGetHandler();
