import type { Client } from "@libsql/client";
import { authorizeAdminRequest, type AdminTokenClaims } from "./_auth.js";
import { getDb } from "./_db.js";
import {
  API_HTTP_STATUS,
  extractQueryParam,
  logApiError,
  parsePositiveInt,
  setNoStoreHeader,
  type ServerlessRequest,
  type ServerlessResponse,
} from "./_http.js";

export const AUDIT_LOGS_QUERY_CONFIG = {
  DEFAULT_PAGE: 1,
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 50,
} as const;

export interface AdminAuditLogDto {
  readonly id: number;
  readonly actorUserId: number | null;
  readonly actorUsername: string;
  readonly action: string;
  readonly targetType: string | null;
  readonly targetId: string | null;
  readonly details: Record<string, unknown> | null;
  readonly createdAt: string;
}

export interface AdminAuditLogsHandlerDeps {
  readonly resolveDb?: () => Client;
  readonly verifyToken?: (
    headers?: Record<string, string | string[] | undefined>,
  ) => Promise<AdminTokenClaims | null>;
  readonly secretOverride?: string;
}

function parseDetailsJson(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Escapes SQL `LIKE` wildcard characters (`\`, `%`, `_`) for use with `ESCAPE '\'`.
 */
export function escapeSqlLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export async function executeAuditLogsQuery(
  req: ServerlessRequest,
  res: ServerlessResponse,
  db: Client,
): Promise<void> {
  const actorFilter = extractQueryParam(req, "actor");
  const actionFilter = extractQueryParam(req, "action");
  const requestedPage = parsePositiveInt(
    extractQueryParam(req, "page"),
    AUDIT_LOGS_QUERY_CONFIG.DEFAULT_PAGE,
  );
  const pageSize = parsePositiveInt(
    extractQueryParam(req, "pageSize"),
    AUDIT_LOGS_QUERY_CONFIG.DEFAULT_PAGE_SIZE,
    AUDIT_LOGS_QUERY_CONFIG.MAX_PAGE_SIZE,
  );

  const conditions: string[] = [];
  const whereArgs: Array<string | number> = [];

  if (actorFilter) {
    conditions.push("LOWER(actor_username) LIKE LOWER(?) ESCAPE '\\'");
    whereArgs.push(`%${escapeSqlLikePattern(actorFilter)}%`);
  }
  if (actionFilter) {
    conditions.push("action = ?");
    whereArgs.push(actionFilter);
  }

  const whereSql =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const countRes = await db.execute({
    sql: `SELECT COUNT(*) AS totalItems FROM admin_audit_logs ${whereSql}`,
    args: whereArgs,
  });
  const totalItems = Number(countRes.rows[0]?.totalItems ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const effectivePage = Math.min(requestedPage, totalPages);
  const offset = (effectivePage - 1) * pageSize;

  const rowsRes = await db.execute({
    sql: `SELECT id, actor_user_id, actor_username, action, target_type, target_id, details_json, created_at
          FROM admin_audit_logs
          ${whereSql}
          ORDER BY id DESC
          LIMIT ? OFFSET ?`,
    args: [...whereArgs, pageSize, offset],
  });

  const logs: AdminAuditLogDto[] = rowsRes.rows.map((raw) => {
    const row = raw as Record<string, unknown>;
    return {
      id: Number(row.id),
      actorUserId:
        row.actor_user_id === null || row.actor_user_id === undefined
          ? null
          : Number(row.actor_user_id),
      actorUsername: String(row.actor_username ?? ""),
      action: String(row.action ?? ""),
      targetType:
        row.target_type === null || row.target_type === undefined
          ? null
          : String(row.target_type),
      targetId:
        row.target_id === null || row.target_id === undefined
          ? null
          : String(row.target_id),
      details: parseDetailsJson(row.details_json),
      createdAt: String(row.created_at ?? ""),
    };
  });

  res.status(API_HTTP_STATUS.OK).json({
    logs,
    pagination: {
      page: effectivePage,
      pageSize,
      totalItems,
      totalPages,
    },
  });
}

/**
 * Direct handler factory for paginated administrative audit log retrieval (`users` permission).
 */
export function createAdminAuditLogsHandler(
  deps: AdminAuditLogsHandlerDeps = {},
) {
  const resolveDb = deps.resolveDb ?? getDb;
  return async function auditLogsHandler(
    req: ServerlessRequest,
    res: ServerlessResponse,
  ): Promise<void> {
    setNoStoreHeader(res);
    if (req.method !== "GET") {
      res.status(API_HTTP_STATUS.METHOD_NOT_ALLOWED).json({
        error: "Method not allowed. Use GET.",
      });
      return;
    }

    try {
      const auth = await authorizeAdminRequest({
        headers: req.headers,
        requiredPermission: "users",
        resolveDb,
        verifyToken: deps.verifyToken,
        secretOverride: deps.secretOverride,
      });
      if (!auth.ok) {
        res.status(auth.status).json({ error: auth.error });
        return;
      }

      await executeAuditLogsQuery(req, res, resolveDb());
    } catch (error) {
      logApiError("/api/admin/audit-logs", error);
      res.status(API_HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        error: "Could not retrieve administrative audit logs.",
      });
    }
  };
}
