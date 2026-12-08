import type { Client } from "@libsql/client";
import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_TARGET_TYPES,
  recordAuditLog,
} from "./_audit.js";
import type { AuthorizedAdminActor } from "./_auth.js";
import {
  API_HTTP_STATUS,
  extractQueryParam,
  isUniqueConstraintError,
  logApiError,
  parseJsonObjectBody,
  type ServerlessRequest,
  type ServerlessResponse,
} from "./_http.js";
import {
  fetchCombinedStorageUsageBytes,
  serializeMediaRow,
  serializePortalCoverRow,
  type MediaCatalogRow,
  type PortalCoverRow,
} from "./_media-catalog.js";
import {
  isSafeRoomObjectKey,
  isStandMediaKind,
  isVideoMediaKind,
  MEDIA_REORDER_LIMITS,
  MEDIA_STORAGE_LIMITS,
  validateMediaRecordCreate,
  validatePortalCoverUpsert,
  validateQuotaCapacity,
} from "./_media-validation.js";
import type { MediaStorageProvider } from "./_storage.js";
import {
  isCultureRoom,
  isEditableMediaStand,
  isValidRoomId,
  PORTAL_COVER_ASSET_KIND,
  type RoomId,
  type StandId,
} from "../src/shared/room-catalog.js";

const MAX_ITEM_ID_LENGTH = 64;

export interface AdminMediaMutationContext {
  readonly resolveDb: () => Client;
  readonly resolveStorage: () => MediaStorageProvider;
  readonly resolvePublicBaseUrl: () => string | undefined;
  readonly now: () => number;
  readonly generateId: () => string;
}

function resolveCreateRecordId(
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

async function deleteObjectBestEffort(
  storage: MediaStorageProvider,
  objectKey: string,
  scope: string,
): Promise<void> {
  try {
    await storage.deleteObject(objectKey);
  } catch (error) {
    logApiError(scope, error, { objectKey, phase: "r2_cleanup" });
  }
}

/**
 * Handles `POST /api/admin/media` for both portal cover upserts and stand media item creation.
 */
export async function handleAdminMediaPost(
  req: ServerlessRequest,
  res: ServerlessResponse,
  actor: AuthorizedAdminActor,
  ctx: AdminMediaMutationContext,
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
      res.status(coverValidation.status).json({ error: coverValidation.error });
      return;
    }

    const v = coverValidation.value;
    const db = ctx.resolveDb();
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

    const currentUsage = await fetchCombinedStorageUsageBytes(db);
    const quota = validateQuotaCapacity(
      Math.max(0, currentUsage - existingSize),
      v.fileSizeBytes,
    );
    if (!quota.ok) {
      res.status(quota.status).json({ error: quota.error });
      return;
    }

    const timestampMs = ctx.now();
    const storage = ctx.resolveStorage();
    const storageProvider = storage.getProviderId();

    try {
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
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        res.status(API_HTTP_STATUS.CONFLICT).json({
          error: "Portal cover image key is already in use.",
        });
        return;
      }
      throw error;
    }

    if (existingKey && existingKey !== v.imageKey) {
      await deleteObjectBestEffort(
        storage,
        existingKey,
        "/api/admin/media#portal-cover-replace",
      );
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
      portalCover: serializePortalCoverRow(
        savedRow,
        ctx.resolvePublicBaseUrl(),
      ),
      storageUsageBytes:
        Math.max(0, currentUsage - existingSize) + v.fileSizeBytes,
      maxStorageBytes: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
    });
    return;
  }

  const id = resolveCreateRecordId(body.id, ctx.generateId);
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
  const db = ctx.resolveDb();
  const currentUsage = await fetchCombinedStorageUsageBytes(db);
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

  const timestampMs = ctx.now();
  const storageProvider = ctx.resolveStorage().getProviderId();

  try {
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
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      res.status(API_HTTP_STATUS.CONFLICT).json({
        error: "Media record ID or storage object key already exists.",
      });
      return;
    }
    throw error;
  }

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
    item: serializeMediaRow(createdRow, ctx.resolvePublicBaseUrl()),
    storageUsageBytes: currentUsage + v.fileSizeBytes,
    maxStorageBytes: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
  });
}

/**
 * Handles `PATCH /api/admin/media` for stand reordering (`orderedIds[]`) and metadata/poster edits.
 */
export async function handleAdminMediaPatch(
  req: ServerlessRequest,
  res: ServerlessResponse,
  actor: AuthorizedAdminActor,
  ctx: AdminMediaMutationContext,
): Promise<void> {
  const body = parseJsonObjectBody(req.body);
  if (!body) {
    res.status(API_HTTP_STATUS.BAD_REQUEST).json({
      error: "Request body must be a JSON object.",
    });
    return;
  }

  const db = ctx.resolveDb();
  const timestampMs = ctx.now();

  // Mode A: Atomic stand reorder via orderedIds[]
  if (Array.isArray(body.orderedIds)) {
    if (
      typeof body.roomId !== "string" ||
      typeof body.standId !== "string" ||
      !isEditableMediaStand(body.roomId, body.standId)
    ) {
      res.status(API_HTTP_STATUS.BAD_REQUEST).json({
        error: "Invalid or non-editable roomId and standId for reorder.",
      });
      return;
    }

    if (body.orderedIds.length > MEDIA_REORDER_LIMITS.MAX_ITEMS_PER_STAND) {
      res.status(API_HTTP_STATUS.BAD_REQUEST).json({
        error: `orderedIds exceeds maximum of ${MEDIA_REORDER_LIMITS.MAX_ITEMS_PER_STAND} items.`,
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

    // Verify all orderedIds belong to the target (room_id, stand_id)
    const existingStandRows = await db.execute({
      sql: "SELECT id FROM room_media_items WHERE room_id = ? AND stand_id = ?",
      args: [body.roomId, body.standId],
    });
    const standIdSet = new Set(
      existingStandRows.rows.map((row) => String(row.id)),
    );
    if (orderedIds.some((itemId) => !standIdSet.has(itemId))) {
      res.status(API_HTTP_STATUS.BAD_REQUEST).json({
        error: "orderedIds contains items that do not belong to this stand.",
      });
      return;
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

  // Mode B: Single-item metadata & video poster update
  const id =
    extractQueryParam(req, "id") ??
    (typeof body.id === "string" ? body.id.trim() : "");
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
    if (
      typeof body.posterKey !== "string" ||
      body.posterKey.trim().length === 0
    ) {
      res
        .status(API_HTTP_STATUS.BAD_REQUEST)
        .json({ error: "Invalid posterKey." });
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

  try {
    await db.execute({
      sql: `UPDATE room_media_items
            SET title = ?, creator_name = ?, description = ?, media_kind = ?, poster_key = ?, updated_at = ?
            WHERE id = ?`,
      args: [
        title,
        creatorName,
        description,
        mediaKind,
        posterKey,
        timestampMs,
        id,
      ],
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      res.status(API_HTTP_STATUS.CONFLICT).json({
        error: "posterKey is already in use by another item.",
      });
      return;
    }
    throw error;
  }

  if (existing.poster_key && posterKey && existing.poster_key !== posterKey) {
    await deleteObjectBestEffort(
      ctx.resolveStorage(),
      existing.poster_key,
      "/api/admin/media#poster-replace",
    );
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
    item: serializeMediaRow(updatedRow, ctx.resolvePublicBaseUrl()),
  });
}

/**
 * Handles `DELETE /api/admin/media` for portal covers and stand media items.
 * Removes database rows first, then performs best-effort R2 object cleanup.
 */
export async function handleAdminMediaDelete(
  req: ServerlessRequest,
  res: ServerlessResponse,
  actor: AuthorizedAdminActor,
  ctx: AdminMediaMutationContext,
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

    const db = ctx.resolveDb();
    const existingRes = await db.execute({
      sql: "SELECT image_key FROM room_portal_covers WHERE room_id = ?",
      args: [cleanRoomId],
    });
    const existingKey = existingRes.rows[0]?.image_key
      ? String(existingRes.rows[0].image_key)
      : null;

    await db.execute({
      sql: "DELETE FROM room_portal_covers WHERE room_id = ?",
      args: [cleanRoomId],
    });

    if (existingKey) {
      await deleteObjectBestEffort(
        ctx.resolveStorage(),
        existingKey,
        "/api/admin/media#portal-cover-delete",
      );
    }

    await recordAuditLog({
      db,
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: ADMIN_AUDIT_ACTIONS.PORTAL_COVER_DELETE,
      targetType: ADMIN_AUDIT_TARGET_TYPES.ROOM_PORTAL_COVER,
      targetId: cleanRoomId,
    });

    const storageUsageBytes = await fetchCombinedStorageUsageBytes(db);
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

  const db = ctx.resolveDb();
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

  // Delete DB row first so storage cleanup failures never leave broken DB pointers
  await db.execute({
    sql: "DELETE FROM room_media_items WHERE id = ?",
    args: [id],
  });

  const storage = ctx.resolveStorage();
  if (mediaKey) {
    await deleteObjectBestEffort(storage, mediaKey, "/api/admin/media#delete");
  }
  if (posterKey) {
    await deleteObjectBestEffort(
      storage,
      posterKey,
      "/api/admin/media#delete-poster",
    );
  }

  await recordAuditLog({
    db,
    actorUserId: actor.id,
    actorUsername: actor.username,
    action: ADMIN_AUDIT_ACTIONS.MEDIA_DELETE,
    targetType: ADMIN_AUDIT_TARGET_TYPES.MEDIA_ITEM,
    targetId: id,
  });

  const storageUsageBytes = await fetchCombinedStorageUsageBytes(db);
  res.status(API_HTTP_STATUS.OK).json({
    ok: true,
    id,
    storageUsageBytes,
    maxStorageBytes: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
  });
}
