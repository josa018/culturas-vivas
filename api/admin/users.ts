import type { Client } from "@libsql/client";
import {
  createAdminAuditLogsHandler,
  executeAuditLogsQuery,
  type AdminAuditLogDto,
  type AdminAuditLogsHandlerDeps,
} from "../_admin-audit-logs.js";
import {
  handleCreateAdminUser,
  handlePatchAdminUser,
  serializeAdminUserRow,
  type AdminUserDto,
} from "../_admin-users-mutations.js";
import { authorizeAdminRequest, type AdminTokenClaims } from "../_auth.js";
import { getDb } from "../_db.js";
import {
  API_HTTP_STATUS,
  extractQueryParam,
  logApiError,
  parseJsonObjectBody,
  setNoStoreHeader,
  type ServerlessRequest,
  type ServerlessResponse,
} from "../_http.js";

export type { AdminAuditLogDto, AdminAuditLogsHandlerDeps, AdminUserDto };
export { createAdminAuditLogsHandler };

export interface AdminUsersHandlerDeps {
  readonly resolveDb?: () => Client;
  readonly verifyToken?: (
    headers?: Record<string, string | string[] | undefined>,
  ) => Promise<AdminTokenClaims | null>;
  readonly secretOverride?: string;
}

/**
 * Manages admin & curator accounts (`GET`/`POST`/`PATCH`) and audit log queries (`?resource=audit-logs`).
 */
export function createAdminUsersHandler(deps: AdminUsersHandlerDeps = {}) {
  const resolveDb = deps.resolveDb ?? getDb;

  return async function handler(
    req: ServerlessRequest,
    res: ServerlessResponse,
  ): Promise<void> {
    setNoStoreHeader(res);

    if (
      req.method !== "GET" &&
      req.method !== "POST" &&
      req.method !== "PATCH"
    ) {
      res.status(API_HTTP_STATUS.METHOD_NOT_ALLOWED).json({
        error: "Method not allowed. Use GET, POST, or PATCH.",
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

      const db = resolveDb();

      if (req.method === "GET") {
        if (extractQueryParam(req, "resource") === "audit-logs") {
          await executeAuditLogsQuery(req, res, db);
          return;
        }
        const result = await db.execute({
          sql: `SELECT id, username, role, is_active, permissions_json, created_at, last_login_at, updated_at
                FROM users_admin
                ORDER BY id ASC`,
          args: [],
        });
        const users = result.rows.map((row) =>
          serializeAdminUserRow(row as Record<string, unknown>),
        );
        res.status(API_HTTP_STATUS.OK).json({ users });
        return;
      }

      const body = parseJsonObjectBody(req.body);
      if (!body) {
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: "Invalid JSON body. Expected an object.",
        });
        return;
      }

      if (req.method === "POST") {
        await handleCreateAdminUser(body, res, db, auth.actor);
        return;
      }

      await handlePatchAdminUser(body, res, db, auth.actor);
    } catch (error) {
      logApiError("/api/admin/users", error);
      res.status(API_HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        error: "Failed to process user management request.",
      });
    }
  };
}

export default createAdminUsersHandler();
