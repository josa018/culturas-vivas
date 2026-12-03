import type { Client } from "@libsql/client";
import { getDb } from "../_db.js";
import {
  API_HTTP_STATUS,
  parseJsonObjectBody,
  type ServerlessRequest,
  type ServerlessResponse,
} from "../_http.js";
import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_TARGET_TYPES,
  recordAuditLog,
} from "../_audit.js";
import { signAdminToken, verifyPassword } from "../_auth.js";
import { parsePermissionsJson } from "../../src/shared/admin-permissions.js";

export interface AdminLoginHandlerDeps {
  readonly resolveDb?: () => Client;
  readonly signToken?: (user: {
    id: string | number;
    username: string;
    role: string;
  }) => Promise<string>;
}

/**
 * Authenticates admin/librarian credentials against `users_admin` and issues a signed JWT.
 */
export function createAdminLoginHandler(deps: AdminLoginHandlerDeps = {}) {
  const resolveDb = deps.resolveDb ?? getDb;
  const signToken = deps.signToken ?? ((u) => signAdminToken(u));

  return async function handler(
    req: ServerlessRequest,
    res: ServerlessResponse,
  ): Promise<void> {
    if (req.method !== "POST") {
      res.status(API_HTTP_STATUS.METHOD_NOT_ALLOWED).json({
        error: "Method not allowed. Use POST.",
      });
      return;
    }

    const body = parseJsonObjectBody(req.body);
    if (!body) {
      res.status(API_HTTP_STATUS.BAD_REQUEST).json({
        error: "Invalid JSON body. Expected an object.",
      });
      return;
    }

    const username =
      typeof body.username === "string" ? body.username.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!username || !password) {
      res.status(API_HTTP_STATUS.BAD_REQUEST).json({
        error: "username and password are required.",
      });
      return;
    }

    try {
      const db = resolveDb();
      const result = await db.execute({
        sql: `SELECT id, username, password_hash, role, is_active, permissions_json
              FROM users_admin
              WHERE username = ?
              LIMIT 1`,
        args: [username],
      });

      if (result.rows.length === 0) {
        await recordAuditLog({
          db,
          actorUserId: null,
          actorUsername: username,
          action: ADMIN_AUDIT_ACTIONS.LOGIN_FAILED,
          targetType: ADMIN_AUDIT_TARGET_TYPES.ADMIN_USER,
          details: { reason: "unknown_user" },
        });
        res.status(401).json({ error: "Invalid credentials." });
        return;
      }

      const row = result.rows[0];
      const userId = Number(row.id);
      const dbUsername = String(row.username);
      const role = String(row.role);
      const isActive = Number(row.is_active ?? 1) === 1;
      const passwordHash = String(row.password_hash ?? "");

      const isValid = await verifyPassword(password, passwordHash);

      if (!isValid) {
        await recordAuditLog({
          db,
          actorUserId: userId,
          actorUsername: dbUsername,
          action: ADMIN_AUDIT_ACTIONS.LOGIN_FAILED,
          targetType: ADMIN_AUDIT_TARGET_TYPES.ADMIN_USER,
          targetId: userId,
          details: { reason: "invalid_password" },
        });
        res.status(API_HTTP_STATUS.UNAUTHORIZED).json({ error: "Invalid credentials." });
        return;
      }

      if (!isActive) {
        await recordAuditLog({
          db,
          actorUserId: userId,
          actorUsername: dbUsername,
          action: ADMIN_AUDIT_ACTIONS.LOGIN_FAILED,
          targetType: ADMIN_AUDIT_TARGET_TYPES.ADMIN_USER,
          targetId: userId,
          details: { reason: "account_inactive" },
        });
        res.status(API_HTTP_STATUS.FORBIDDEN).json({
          error: "Account is disabled.",
        });
        return;
      }

      const permissions = parsePermissionsJson(
        row.permissions_json == null ? null : String(row.permissions_json),
        role,
      );

      await db.execute({
        sql: "UPDATE users_admin SET last_login_at = datetime('now') WHERE id = ?",
        args: [userId],
      });

      const user = {
        id: userId,
        username: dbUsername,
        role,
        permissions,
      };
      const token = await signToken({
        id: user.id,
        username: user.username,
        role: user.role,
      });

      await recordAuditLog({
        db,
        actorUserId: user.id,
        actorUsername: user.username,
        action: ADMIN_AUDIT_ACTIONS.LOGIN_SUCCESS,
        targetType: ADMIN_AUDIT_TARGET_TYPES.ADMIN_USER,
        targetId: user.id,
        details: { role: user.role },
      });

      res.status(API_HTTP_STATUS.OK).json({
        token,
        user,
      });
    } catch {
      res.status(API_HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        error: "Authentication service failed.",
      });
    }
  };
}

export default createAdminLoginHandler();
