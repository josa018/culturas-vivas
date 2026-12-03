import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_TARGET_TYPES,
  recordAuditLog,
} from "../_audit.js";
import {
  authorizeAdminRequest,
  type AdminTokenClaims,
  type AuthorizedAdminActor,
} from "../_auth.js";
import { getDb } from "../_db.js";
import {
  API_HTTP_STATUS,
  extractQueryParam,
  parseJsonObjectBody,
  type ServerlessRequest,
  type ServerlessResponse,
} from "../_http.js";
import {
  isSafeRoomObjectKey,
  isStandMediaKind,
  isVideoMediaKind,
  MEDIA_STORAGE_LIMITS,
  MIME_TO_EXTENSION,
  validateMediaRecordCreate,
  validatePortalCoverUpsert,
  validateQuotaCapacity,
} from "../_media-validation.js";
import { fetchCombinedStorageUsageBytes } from "../_audio-validation.js";
import {
  buildSafeDownloadFilename,
  createMediaStorageProviderFromEnv,
  resolveDownloadTargetPayload,
  type MediaStorageProvider,
} from "../_storage.js";
import {
  PORTAL_COVER_ASSET_KIND,
  isCultureRoom,
  isValidRoomId,
  isValidRoomStand,
  type RoomId,
  type StandId,
} from "../../src/shared/room-catalog.js";
import {
  serializeMediaRow,
  serializePortalCoverRow,
  type MediaCatalogRow,
  type PortalCoverRow,
} from "../media.js";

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

const MAX_ITEM_ID_LENGTH = 64;

function resolveRecordId(
  rawId: unknown,
  generateId: () => string,
): string | null {
  if (rawId === undefined || rawId === null || rawId === "") {
    return generateId();
  }
  if (typeof rawId !== "string") {
    return null;
  }
  const trimmed = rawId.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > MAX_ITEM_ID_LENGTH ||
    /[\s/\\]/.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

async function fetchStorageUsageBytes(db: Client): Promise<number> {
  return fetchCombinedStorageUsageBytes(db);
}

export function createAdminMediaHandler(deps: AdminMediaHandlerDeps = {}) {
  const resolveDb = deps.resolveDb ?? getDb;
  const resolveStorage =
    deps.resolveStorage ?? (() => createMediaStorageProviderFromEnv());
  const resolvePublicBaseUrl =
    deps.resolvePublicBaseUrl ?? (() => process.env.MEDIA_PUBLIC_BASE_URL);
  const now = deps.now ?? (() => Date.now());
  const generateId = deps.generateId ?? (() => randomUUID());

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
      const ext = MIME_TO_EXTENSION[mimeType] ?? "bin";
      const filename = buildSafeDownloadFilename(
        String(row.title ?? ""),
        ext,
        "archivo",
      );
      const payload = await resolveDownloadTargetPayload({
        storage: resolveStorage(),
        objectKey: String(row.media_key ?? ""),
        filename,
        publicBaseUrl: resolvePublicBaseUrl(),
        expiresInSeconds: MEDIA_STORAGE_LIMITS.PRESIGN_TTL_SECONDS,
      });

      res.setHeader?.("Cache-Control", "no-store");
      res.status(API_HTTP_STATUS.OK).json(payload);
      return;
    }

    const rowsRes = await db.execute(
      `SELECT
         id, room_id, stand_id, media_kind, title, creator_name, description,
         storage_provider, media_key, poster_key, mime_type, file_size_bytes,
         width, height, sort_order, created_at, updated_at
       FROM room_media_items
       ORDER BY room_id ASC, stand_id ASC, sort_order ASC, created_at ASC`,
    );
    const baseUrl = resolvePublicBaseUrl();
    let storageUsageBytes = 0;
    const items = rowsRes.rows.map((raw) => {
      const row = raw as unknown as MediaCatalogRow;
      storageUsageBytes += Number(row.file_size_bytes ?? 0);
      return serializeMediaRow(row, baseUrl);
    });

    const coversRes = await db.execute(
      `SELECT
         room_id, storage_provider, image_key, mime_type,
         file_size_bytes, width, height, updated_at
       FROM room_portal_covers
       ORDER BY room_id ASC`,
    );
    const portalCovers = coversRes.rows.map((raw) => {
      const row = raw as unknown as PortalCoverRow;
      storageUsageBytes += Number(row.file_size_bytes ?? 0);
      return serializePortalCoverRow(row, baseUrl);
    });

    res.setHeader?.("Cache-Control", "no-store");
    res.status(API_HTTP_STATUS.OK).json({
      items,
      portalCovers,
      storageUsageBytes,
      maxStorageBytes: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
    });
  }

  async function handlePost(
    req: ServerlessRequest,
    res: ServerlessResponse,
    actor: AuthorizedAdminActor,
  ): Promise<void> {
    const body = parseJsonObjectBody(req.body);
    if (!body) {
      res.status(API_HTTP_STATUS.BAD_REQUEST).json({
        error: "Request body must be a JSON object.",
      });
      return;
    }

    if (body.assetKind === PORTAL_COVER_ASSET_KIND) {
      const coverValidation = validatePortalCoverUpsert({
        roomId: body.roomId,
        imageKey: body.imageKey,
        mimeType: body.mimeType,
        fileSizeBytes: body.fileSizeBytes,
        width: body.width,
        height: body.height,
      });
      if (!coverValidation.ok) {
        res
          .status(coverValidation.status)
          .json({ error: coverValidation.error });
        return;
      }

      const v = coverValidation.value;
      const db = resolveDb();
      const existingCoverRes = await db.execute({
        sql: "SELECT image_key, file_size_bytes FROM room_portal_covers WHERE room_id = ?",
        args: [v.roomId],
      });
      const existingKey = existingCoverRes.rows[0]?.image_key
        ? String(existingCoverRes.rows[0].image_key)
        : null;
      const existingSize = Number(
        existingCoverRes.rows[0]?.file_size_bytes ?? 0,
      );

      const currentUsage = await fetchStorageUsageBytes(db);
      const quota = validateQuotaCapacity(
        Math.max(0, currentUsage - existingSize),
        v.fileSizeBytes,
      );
      if (!quota.ok) {
        res.status(quota.status).json({ error: quota.error });
        return;
      }

      const timestampMs = now();
      const storageProvider = resolveStorage().getProviderId();

      await db.execute({
        sql: `INSERT INTO room_portal_covers (
                room_id, storage_provider, image_key, mime_type,
                file_size_bytes, width, height, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(room_id) DO UPDATE SET
                storage_provider = excluded.storage_provider,
                image_key = excluded.image_key,
                mime_type = excluded.mime_type,
                file_size_bytes = excluded.file_size_bytes,
                width = excluded.width,
                height = excluded.height,
                updated_at = excluded.updated_at`,
        args: [
          v.roomId,
          storageProvider,
          v.imageKey,
          v.mimeType,
          v.fileSizeBytes,
          v.width,
          v.height,
          timestampMs,
        ],
      });

      if (existingKey && existingKey !== v.imageKey) {
        await resolveStorage().deleteObject(existingKey);
      }

      const savedRow: PortalCoverRow = {
        room_id: v.roomId,
        storage_provider: storageProvider,
        image_key: v.imageKey,
        mime_type: v.mimeType,
        file_size_bytes: v.fileSizeBytes,
        width: v.width,
        height: v.height,
        updated_at: timestampMs,
      };

      await recordAuditLog({
        db,
        actorUserId: actor.id,
        actorUsername: actor.username,
        action: ADMIN_AUDIT_ACTIONS.PORTAL_COVER_UPSERT,
        targetType: ADMIN_AUDIT_TARGET_TYPES.ROOM_PORTAL_COVER,
        targetId: v.roomId,
        details: { imageKey: v.imageKey, mimeType: v.mimeType },
      });

      res.status(API_HTTP_STATUS.CREATED).json({
        portalCover: serializePortalCoverRow(savedRow, resolvePublicBaseUrl()),
        storageUsageBytes:
          Math.max(0, currentUsage - existingSize) + v.fileSizeBytes,
        maxStorageBytes: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
      });
      return;
    }

    const id = resolveRecordId(body.id, generateId);
    if (!id) {
      res
        .status(API_HTTP_STATUS.BAD_REQUEST)
        .json({ error: "Invalid item id." });
      return;
    }

    const validation = validateMediaRecordCreate({
      roomId: body.roomId,
      standId: body.standId,
      mediaKind: body.mediaKind,
      title: body.title,
      creatorName: body.creatorName,
      description: body.description,
      mediaKey: body.mediaKey,
      posterKey: body.posterKey,
      mimeType: body.mimeType,
      fileSizeBytes: body.fileSizeBytes,
      width: body.width,
      height: body.height,
    });

    if (!validation.ok) {
      res.status(validation.status).json({ error: validation.error });
      return;
    }

    const v = validation.value;
    const db = resolveDb();
    const currentUsage = await fetchStorageUsageBytes(db);
    const quota = validateQuotaCapacity(currentUsage, v.fileSizeBytes);
    if (!quota.ok) {
      res.status(quota.status).json({ error: quota.error });
      return;
    }

    const nextOrderRes = await db.execute({
      sql: `SELECT COALESCE(MAX(sort_order), -1) + 1 AS nextOrder
            FROM room_media_items
            WHERE room_id = ? AND stand_id = ?`,
      args: [v.roomId, v.standId],
    });
    const sortOrder =
      typeof body.sortOrder === "number" &&
      Number.isInteger(body.sortOrder) &&
      body.sortOrder >= 0
        ? body.sortOrder
        : Number(nextOrderRes.rows[0]?.nextOrder ?? 0);

    const timestampMs = now();
    const storageProvider = resolveStorage().getProviderId();

    await db.execute({
      sql: `INSERT INTO room_media_items (
              id, room_id, stand_id, media_kind, title, creator_name, description,
              storage_provider, media_key, poster_key, mime_type, file_size_bytes,
              width, height, sort_order, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        id,
        v.roomId,
        v.standId,
        v.mediaKind,
        v.title,
        v.creatorName,
        v.description,
        storageProvider,
        v.mediaKey,
        v.posterKey,
        v.mimeType,
        v.fileSizeBytes,
        v.width,
        v.height,
        sortOrder,
        timestampMs,
        timestampMs,
      ],
    });

    const createdRow: MediaCatalogRow = {
      id,
      room_id: v.roomId,
      stand_id: v.standId,
      media_kind: v.mediaKind,
      title: v.title,
      creator_name: v.creatorName,
      description: v.description,
      storage_provider: storageProvider,
      media_key: v.mediaKey,
      poster_key: v.posterKey,
      mime_type: v.mimeType,
      file_size_bytes: v.fileSizeBytes,
      width: v.width,
      height: v.height,
      sort_order: sortOrder,
      created_at: timestampMs,
      updated_at: timestampMs,
    };

    await recordAuditLog({
      db,
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: ADMIN_AUDIT_ACTIONS.MEDIA_CREATE,
      targetType: ADMIN_AUDIT_TARGET_TYPES.MEDIA_ITEM,
      targetId: id,
      details: { roomId: v.roomId, standId: v.standId, mediaKind: v.mediaKind },
    });

    res.status(API_HTTP_STATUS.CREATED).json({
      item: serializeMediaRow(createdRow, resolvePublicBaseUrl()),
      storageUsageBytes: currentUsage + v.fileSizeBytes,
      maxStorageBytes: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
    });
  }

  async function handlePatch(
    req: ServerlessRequest,
    res: ServerlessResponse,
    actor: AuthorizedAdminActor,
  ): Promise<void> {
    const body = parseJsonObjectBody(req.body);
    if (!body) {
      res.status(API_HTTP_STATUS.BAD_REQUEST).json({
        error: "Request body must be a JSON object.",
      });
      return;
    }

    const db = resolveDb();
    const timestampMs = now();

    // Mode A: Atomic stand reorder via orderedIds[]
    if (Array.isArray(body.orderedIds)) {
      if (
        typeof body.roomId !== "string" ||
        typeof body.standId !== "string" ||
        !isValidRoomStand(body.roomId, body.standId)
      ) {
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: "Invalid roomId and standId for reorder.",
        });
        return;
      }

      const orderedIds: string[] = [];
      const seen = new Set<string>();
      for (const rawId of body.orderedIds) {
        if (
          typeof rawId !== "string" ||
          rawId.trim().length === 0 ||
          seen.has(rawId.trim())
        ) {
          res.status(API_HTTP_STATUS.BAD_REQUEST).json({
            error: "orderedIds must contain unique non-empty strings.",
          });
          return;
        }
        seen.add(rawId.trim());
        orderedIds.push(rawId.trim());
      }

      const statements = orderedIds.map((itemId, index) => ({
        sql: `UPDATE room_media_items
              SET sort_order = ?, updated_at = ?
              WHERE id = ? AND room_id = ? AND stand_id = ?`,
        args: [
          index,
          timestampMs,
          itemId,
          body.roomId as string,
          body.standId as string,
        ],
      }));

      if (statements.length > 0) {
        await db.batch(statements, "write");
      }

      await recordAuditLog({
        db,
        actorUserId: actor.id,
        actorUsername: actor.username,
        action: ADMIN_AUDIT_ACTIONS.MEDIA_UPDATE,
        targetType: ADMIN_AUDIT_TARGET_TYPES.MEDIA_ITEM,
        targetId: `${body.roomId}:${body.standId}`,
        details: { reorderCount: orderedIds.length },
      });

      res.status(API_HTTP_STATUS.OK).json({ ok: true, orderedIds });
      return;
    }

    // Mode B: Single-item metadata edit
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) {
      res
        .status(API_HTTP_STATUS.BAD_REQUEST)
        .json({ error: "Missing item id." });
      return;
    }

    const existingRes = await db.execute({
      sql: `SELECT
              id, room_id, stand_id, media_kind, title, creator_name, description,
              storage_provider, media_key, poster_key, mime_type, file_size_bytes,
              width, height, sort_order, created_at, updated_at
            FROM room_media_items
            WHERE id = ?`,
      args: [id],
    });

    if (existingRes.rows.length === 0) {
      res
        .status(API_HTTP_STATUS.NOT_FOUND)
        .json({ error: "Media item not found." });
      return;
    }

    const existing = existingRes.rows[0] as unknown as MediaCatalogRow;

    let title = existing.title;
    if (body.title !== undefined) {
      if (typeof body.title !== "string") {
        res
          .status(API_HTTP_STATUS.BAD_REQUEST)
          .json({ error: "Invalid title." });
        return;
      }
      const trimmedTitle = body.title.trim();
      if (
        trimmedTitle.length === 0 ||
        trimmedTitle.length > MEDIA_STORAGE_LIMITS.MAX_TITLE_LENGTH
      ) {
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: `Title must be between 1 and ${MEDIA_STORAGE_LIMITS.MAX_TITLE_LENGTH} characters.`,
        });
        return;
      }
      title = trimmedTitle;
    }

    let creatorName = existing.creator_name;
    if (body.creatorName !== undefined) {
      if (typeof body.creatorName !== "string") {
        res
          .status(API_HTTP_STATUS.BAD_REQUEST)
          .json({ error: "Invalid creatorName." });
        return;
      }
      const trimmedCreator = body.creatorName.trim();
      if (trimmedCreator.length > MEDIA_STORAGE_LIMITS.MAX_CREATOR_LENGTH) {
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: `creatorName exceeds ${MEDIA_STORAGE_LIMITS.MAX_CREATOR_LENGTH} characters.`,
        });
        return;
      }
      creatorName = trimmedCreator;
    }

    let description = existing.description;
    if (body.description !== undefined) {
      if (typeof body.description !== "string") {
        res
          .status(API_HTTP_STATUS.BAD_REQUEST)
          .json({ error: "Invalid description." });
        return;
      }
      const trimmedDesc = body.description.trim();
      if (trimmedDesc.length > MEDIA_STORAGE_LIMITS.MAX_DESCRIPTION_LENGTH) {
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: `description exceeds ${MEDIA_STORAGE_LIMITS.MAX_DESCRIPTION_LENGTH} characters.`,
        });
        return;
      }
      description = trimmedDesc;
    }

    let mediaKind = existing.media_kind;
    if (body.mediaKind !== undefined) {
      if (!isStandMediaKind(body.mediaKind)) {
        res
          .status(API_HTTP_STATUS.BAD_REQUEST)
          .json({ error: "Invalid mediaKind." });
        return;
      }
      const wasVideo = isStandMediaKind(existing.media_kind)
        ? isVideoMediaKind(existing.media_kind)
        : false;
      if (wasVideo !== isVideoMediaKind(body.mediaKind)) {
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: "Cannot convert between image and video mediaKind.",
        });
        return;
      }
      mediaKind = body.mediaKind;
    }

    let posterKey = existing.poster_key;
    if (body.posterKey !== undefined) {
      const targetIsVideo = isStandMediaKind(mediaKind)
        ? isVideoMediaKind(mediaKind)
        : false;
      if (!targetIsVideo) {
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: "posterKey can only be updated on video items.",
        });
        return;
      }
      if (typeof body.posterKey !== "string" || body.posterKey.trim().length === 0) {
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: "Invalid posterKey.",
        });
        return;
      }
      const trimmedPosterKey = body.posterKey.trim();
      if (
        !isSafeRoomObjectKey(
          trimmedPosterKey,
          existing.room_id as RoomId,
          existing.stand_id as StandId,
        )
      ) {
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: "posterKey does not match the target room and stand prefix.",
        });
        return;
      }
      posterKey = trimmedPosterKey;
    }

    await db.execute({
      sql: `UPDATE room_media_items
            SET title = ?, creator_name = ?, description = ?, media_kind = ?, poster_key = ?, updated_at = ?
            WHERE id = ?`,
      args: [title, creatorName, description, mediaKind, posterKey, timestampMs, id],
    });

    if (
      existing.poster_key &&
      posterKey &&
      existing.poster_key !== posterKey
    ) {
      await resolveStorage().deleteObject(existing.poster_key);
    }

    const updatedRow: MediaCatalogRow = {
      ...existing,
      title,
      creator_name: creatorName,
      description,
      media_kind: mediaKind,
      poster_key: posterKey,
      updated_at: timestampMs,
    };

    await recordAuditLog({
      db,
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: ADMIN_AUDIT_ACTIONS.MEDIA_UPDATE,
      targetType: ADMIN_AUDIT_TARGET_TYPES.MEDIA_ITEM,
      targetId: id,
      details: { roomId: existing.room_id, standId: existing.stand_id },
    });

    res.status(API_HTTP_STATUS.OK).json({
      item: serializeMediaRow(updatedRow, resolvePublicBaseUrl()),
    });
  }

  async function handleDelete(
    req: ServerlessRequest,
    res: ServerlessResponse,
    actor: AuthorizedAdminActor,
  ): Promise<void> {
    const portalRoomId = extractQueryParam(req, "portalRoomId");
    if (portalRoomId !== null) {
      const cleanRoomId = portalRoomId.trim();
      if (!isValidRoomId(cleanRoomId) || !isCultureRoom(cleanRoomId)) {
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: "Invalid cultural roomId for portal cover delete.",
        });
        return;
      }

      const db = resolveDb();
      const existingRes = await db.execute({
        sql: "SELECT image_key FROM room_portal_covers WHERE room_id = ?",
        args: [cleanRoomId],
      });
      const existingKey = existingRes.rows[0]?.image_key
        ? String(existingRes.rows[0].image_key)
        : null;
      if (existingKey) {
        await resolveStorage().deleteObject(existingKey);
      }
      await db.execute({
        sql: "DELETE FROM room_portal_covers WHERE room_id = ?",
        args: [cleanRoomId],
      });

      await recordAuditLog({
        db,
        actorUserId: actor.id,
        actorUsername: actor.username,
        action: ADMIN_AUDIT_ACTIONS.PORTAL_COVER_DELETE,
        targetType: ADMIN_AUDIT_TARGET_TYPES.ROOM_PORTAL_COVER,
        targetId: cleanRoomId,
      });

      const storageUsageBytes = await fetchStorageUsageBytes(db);
      res.status(API_HTTP_STATUS.OK).json({
        ok: true,
        roomId: cleanRoomId,
        storageUsageBytes,
        maxStorageBytes: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
      });
      return;
    }

    const queryId = extractQueryParam(req, "id");
    const bodyObj = !queryId ? parseJsonObjectBody(req.body) : null;
    const id =
      queryId ?? (typeof bodyObj?.id === "string" ? bodyObj.id.trim() : "");

    if (!id) {
      res
        .status(API_HTTP_STATUS.BAD_REQUEST)
        .json({ error: "Missing item id." });
      return;
    }

    const db = resolveDb();
    const rowRes = await db.execute({
      sql: "SELECT media_key, poster_key FROM room_media_items WHERE id = ?",
      args: [id],
    });

    if (rowRes.rows.length === 0) {
      res
        .status(API_HTTP_STATUS.NOT_FOUND)
        .json({ error: "Media item not found." });
      return;
    }

    const mediaKey = String(rowRes.rows[0]?.media_key ?? "");
    const posterKey = rowRes.rows[0]?.poster_key
      ? String(rowRes.rows[0].poster_key)
      : null;

    const storage = resolveStorage();
    if (mediaKey) {
      await storage.deleteObject(mediaKey);
    }
    if (posterKey) {
      await storage.deleteObject(posterKey);
    }

    await db.execute({
      sql: "DELETE FROM room_media_items WHERE id = ?",
      args: [id],
    });

    await recordAuditLog({
      db,
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: ADMIN_AUDIT_ACTIONS.MEDIA_DELETE,
      targetType: ADMIN_AUDIT_TARGET_TYPES.MEDIA_ITEM,
      targetId: id,
    });

    const storageUsageBytes = await fetchStorageUsageBytes(db);
    res.status(API_HTTP_STATUS.OK).json({
      ok: true,
      id,
      storageUsageBytes,
      maxStorageBytes: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
    });
  }

  return async function handler(
    req: ServerlessRequest,
    res: ServerlessResponse,
  ): Promise<void> {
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

    try {
      switch (req.method) {
        case "GET":
          await handleGet(req, res);
          return;
        case "POST":
          await handlePost(req, res, auth.actor);
          return;
        case "PATCH":
          await handlePatch(req, res, auth.actor);
          return;
        case "DELETE":
          await handleDelete(req, res, auth.actor);
          return;
        default:
          res.status(API_HTTP_STATUS.METHOD_NOT_ALLOWED).json({
            error: "Method not allowed.",
          });
      }
    } catch (error) {
      console.error("[/api/admin/media] Error:", error);
      res.status(API_HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        error: "Failed to process media request.",
      });
    }
  };
}

export default createAdminMediaHandler();
