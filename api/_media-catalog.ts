import type { Client } from "@libsql/client";
import { resolvePublicMediaUrl } from "./_storage.js";

export interface MediaCatalogRow {
  readonly id: string;
  readonly room_id: string;
  readonly stand_id: string;
  readonly media_kind: string;
  readonly title: string;
  readonly creator_name: string;
  readonly description: string;
  readonly storage_provider: string;
  readonly media_key: string;
  readonly poster_key: string | null;
  readonly mime_type: string;
  readonly file_size_bytes: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly sort_order: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface SerializedStandMediaItem {
  readonly id: string;
  readonly roomId: string;
  readonly standId: string;
  readonly mediaType: string;
  readonly title: string;
  readonly creatorName: string;
  readonly description: string;
  readonly mediaKey: string;
  readonly posterKey: string | null;
  readonly mediaUrl: string;
  readonly posterUrl?: string;
  readonly mimeType: string;
  readonly fileSizeBytes: number;
  readonly width?: number;
  readonly height?: number;
  readonly sortOrder: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface PortalCoverRow {
  readonly room_id: string;
  readonly storage_provider: string;
  readonly image_key: string;
  readonly mime_type: string;
  readonly file_size_bytes: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly updated_at: number;
}

export interface SerializedPortalCover {
  readonly roomId: string;
  readonly imageKey: string;
  readonly imageUrl: string;
  readonly mimeType: string;
  readonly fileSizeBytes: number;
  readonly width?: number;
  readonly height?: number;
  readonly updatedAt: number;
}

export interface MediaCatalogSnapshot {
  readonly items: SerializedStandMediaItem[];
  readonly portalCovers: SerializedPortalCover[];
  readonly storageUsageBytes: number;
}

export function serializePortalCoverRow(
  row: PortalCoverRow,
  publicBaseUrl: string | undefined,
): SerializedPortalCover {
  return {
    roomId: row.room_id,
    imageKey: row.image_key,
    imageUrl: resolvePublicMediaUrl(publicBaseUrl, row.image_key) ?? "",
    mimeType: row.mime_type,
    fileSizeBytes: Number(row.file_size_bytes),
    ...(row.width !== null && row.width !== undefined
      ? { width: Number(row.width) }
      : {}),
    ...(row.height !== null && row.height !== undefined
      ? { height: Number(row.height) }
      : {}),
    updatedAt: Number(row.updated_at),
  };
}

export function serializeMediaRow(
  row: MediaCatalogRow,
  publicBaseUrl: string | undefined,
): SerializedStandMediaItem {
  const mediaUrl = resolvePublicMediaUrl(publicBaseUrl, row.media_key) ?? "";
  const posterUrl = resolvePublicMediaUrl(publicBaseUrl, row.poster_key);
  return {
    id: row.id,
    roomId: row.room_id,
    standId: row.stand_id,
    mediaType: row.media_kind,
    title: row.title,
    creatorName: row.creator_name,
    description: row.description,
    mediaKey: row.media_key,
    posterKey: row.poster_key,
    mediaUrl,
    ...(posterUrl ? { posterUrl } : {}),
    mimeType: row.mime_type,
    fileSizeBytes: Number(row.file_size_bytes),
    ...(row.width !== null && row.width !== undefined
      ? { width: Number(row.width) }
      : {}),
    ...(row.height !== null && row.height !== undefined
      ? { height: Number(row.height) }
      : {}),
    sortOrder: Number(row.sort_order),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

/**
 * Computes combined R2 storage consumption across all three media tables
 * (`room_media_items`, `room_audio_tracks`, `room_portal_covers`).
 */
export async function fetchCombinedStorageUsageBytes(
  db: Client,
): Promise<number> {
  const res = await db.execute(
    `SELECT (
       (SELECT COALESCE(SUM(file_size_bytes), 0) FROM room_media_items) +
       (SELECT COALESCE(SUM(file_size_bytes), 0) FROM room_audio_tracks) +
       (SELECT COALESCE(SUM(file_size_bytes), 0) FROM room_portal_covers)
     ) AS usedBytes`,
  );
  return Number(res.rows[0]?.usedBytes ?? 0);
}

/**
 * Loads ordered stand media items, portal covers, and unified three-table storage usage.
 */
export async function fetchMediaCatalogSnapshot(
  db: Client,
  publicBaseUrl: string | undefined,
): Promise<MediaCatalogSnapshot> {
  const [itemsRes, coversRes, storageUsageBytes] = await Promise.all([
    db.execute(
      `SELECT
         id, room_id, stand_id, media_kind, title, creator_name, description,
         storage_provider, media_key, poster_key, mime_type, file_size_bytes,
         width, height, sort_order, created_at, updated_at
       FROM room_media_items
       ORDER BY room_id ASC, stand_id ASC, sort_order ASC, created_at ASC`,
    ),
    db.execute(
      `SELECT
         room_id, storage_provider, image_key, mime_type,
         file_size_bytes, width, height, updated_at
       FROM room_portal_covers
       ORDER BY room_id ASC`,
    ),
    fetchCombinedStorageUsageBytes(db),
  ]);

  const items = itemsRes.rows.map((raw) =>
    serializeMediaRow(raw as unknown as MediaCatalogRow, publicBaseUrl),
  );
  const portalCovers = coversRes.rows.map((raw) =>
    serializePortalCoverRow(raw as unknown as PortalCoverRow, publicBaseUrl),
  );

  return {
    items,
    portalCovers,
    storageUsageBytes,
  };
}
