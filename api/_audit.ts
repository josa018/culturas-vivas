import type { Client } from "@libsql/client";

export const ADMIN_AUDIT_ACTIONS = {
  LOGIN_SUCCESS: "LOGIN_SUCCESS",
  LOGIN_FAILED: "LOGIN_FAILED",
  USER_CREATE: "USER_CREATE",
  USER_PERMISSIONS_UPDATE: "USER_PERMISSIONS_UPDATE",
  USER_PASSWORD_RESET: "USER_PASSWORD_RESET",
  USER_STATUS_CHANGE: "USER_STATUS_CHANGE",
  MEDIA_CREATE: "MEDIA_CREATE",
  MEDIA_UPDATE: "MEDIA_UPDATE",
  MEDIA_DELETE: "MEDIA_DELETE",
  PORTAL_COVER_UPSERT: "PORTAL_COVER_UPSERT",
  PORTAL_COVER_DELETE: "PORTAL_COVER_DELETE",
  AUDIO_TRACK_CREATE: "AUDIO_TRACK_CREATE",
  AUDIO_TRACK_UPDATE: "AUDIO_TRACK_UPDATE",
  AUDIO_TRACK_DELETE: "AUDIO_TRACK_DELETE",
  AUDIO_PLAYLIST_UPDATE: "AUDIO_PLAYLIST_UPDATE",
} as const;

export type AdminAuditAction =
  (typeof ADMIN_AUDIT_ACTIONS)[keyof typeof ADMIN_AUDIT_ACTIONS];

export const ADMIN_AUDIT_TARGET_TYPES = {
  ADMIN_USER: "admin_user",
  MEDIA_ITEM: "media_item",
  ROOM_PORTAL_COVER: "room_portal_cover",
  AUDIO_TRACK: "audio_track",
  ROOM_PLAYLIST: "room_playlist",
} as const;

export type AdminAuditTargetType =
  (typeof ADMIN_AUDIT_TARGET_TYPES)[keyof typeof ADMIN_AUDIT_TARGET_TYPES];

export interface RecordAuditLogInput {
  readonly db: Client;
  readonly actorUserId?: number | null;
  readonly actorUsername: string;
  readonly action: AdminAuditAction;
  readonly targetType?: AdminAuditTargetType | null;
  readonly targetId?: string | number | null;
  readonly details?: Record<string, unknown> | null;
}

const MAX_SANITIZE_DEPTH = 6;

const SENSITIVE_DETAIL_KEYS = new Set([
  "password",
  "passwordhash",
  "password_hash",
  "token",
  "jwt",
  "secret",
  "authorization",
]);

function sanitizeAuditValue(value: unknown, depth: number): unknown {
  if (depth >= MAX_SANITIZE_DEPTH || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const safeObj: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_DETAIL_KEYS.has(key.toLowerCase())) {
        continue;
      }
      safeObj[key] = sanitizeAuditValue(entry, depth + 1);
    }
    return safeObj;
  }
  return value;
}

function sanitizeAuditDetails(
  details: Record<string, unknown> | null | undefined,
): string | null {
  if (!details) {
    return null;
  }
  const safeEntries = sanitizeAuditValue(details, 0) as Record<string, unknown>;
  return Object.keys(safeEntries).length > 0
    ? JSON.stringify(safeEntries)
    : null;
}

/**
 * Appends an immutable entry to `admin_audit_logs`, recursively stripping sensitive credential keys.
 */
export async function recordAuditLog(input: RecordAuditLogInput): Promise<void> {
  const targetId =
    input.targetId === undefined || input.targetId === null
      ? null
      : String(input.targetId);
  const detailsJson = sanitizeAuditDetails(input.details);

  const normalizedActorUserId =
    typeof input.actorUserId === "number" &&
    Number.isInteger(input.actorUserId) &&
    input.actorUserId > 0
      ? input.actorUserId
      : null;

  await input.db.execute({
    sql: `INSERT INTO admin_audit_logs (
            actor_user_id, actor_username, action, target_type, target_id, details_json
          ) VALUES (?, ?, ?, ?, ?, ?)`,
    args: [
      normalizedActorUserId,
      input.actorUsername,
      input.action,
      input.targetType ?? null,
      targetId,
      detailsJson,
    ],
  });
}
