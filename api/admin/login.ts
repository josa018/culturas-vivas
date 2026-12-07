import type { Client } from "@libsql/client";
import { getDb } from "../_db.js";
import {
  API_HTTP_STATUS,
  logApiError,
  parseJsonObjectBody,
  setNoStoreHeader,
  type ServerlessRequest,
  type ServerlessResponse,
} from "../_http.js";
import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_TARGET_TYPES,
  recordAuditLog,
} from "../_audit.js";
import { AUTH_CONFIG, signAdminToken, verifyPassword } from "../_auth.js";
import { parsePermissionsJson } from "../../src/shared/admin-permissions.js";

export const LOGIN_SECURITY_CONFIG = {
  MAX_USERNAME_LENGTH: 64,
  MAX_PASSWORD_BYTES: 72,
  MAX_FAILED_ATTEMPTS: 10,
  WINDOW_MINUTES: 15,
  RETRY_AFTER_SECONDS: 900,
  // Valid bcrypt cost-10 hash used for constant-time unknown-username verification
  DUMMY_BCRYPT_HASH:
    "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy",
} as const;

export interface AdminLoginHandlerDeps {
  readonly resolveDb?: () => Client;
  readonly signToken?: (user: {
    id: string | number;
    username: string;
    role: string;
    tokenVersion?: number;
  }) => Promise<string>;
}

/**
 * Authenticates admin/librarian credentials against `users_admin`, enforces brute-force
 * throttling and constant-time unknown-user checks, and issues a signed HS256 JWT.
 */
export function createAdminLoginHandler(deps: AdminLoginHandlerDeps = {}) {
  const resolveDb = deps.resolveDb ?? getDb;
  const signToken = deps.signToken ?? ((u) => signAdminToken(u));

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

    if (username.length > LOGIN_SECURITY_CONFIG.MAX_USERNAME_LENGTH) {
      res.status(API_HTTP_STATUS.BAD_REQUEST).json({
        error: `username must not exceed ${LOGIN_SECURITY_CONFIG.MAX_USERNAME_LENGTH} characters.`,
      });
      return;
    }

    if (
      Buffer.byteLength(password, "utf8") >
      LOGIN_SECURITY_CONFIG.MAX_PASSWORD_BYTES
    ) {
      res.status(API_HTTP_STATUS.BAD_REQUEST).json({
        error: `password must not exceed ${LOGIN_SECURITY_CONFIG.MAX_PASSWORD_BYTES} bytes.`,
      });
      return;
    }

    try {
      const db = resolveDb();

      const recentFailuresRes = await db.execute({
        sql: `SELECT COUNT(*) AS failureCount
              FROM admin_audit_logs
              WHERE action = ?
                AND actor_username = ?
                AND created_at >= datetime('now', ?)`,
        args: [
          ADMIN_AUDIT_ACTIONS.LOGIN_FAILED,
          username,
          `-${LOGIN_SECURITY_CONFIG.WINDOW_MINUTES} minutes`,
        ],
      });
      const recentFailures = Number(
        recentFailuresRes.rows[0]?.failureCount ?? 0,
      );
      if (recentFailures >= LOGIN_SECURITY_CONFIG.MAX_FAILED_ATTEMPTS) {
        res.setHeader?.(
          "Retry-After",
          String(LOGIN_SECURITY_CONFIG.RETRY_AFTER_SECONDS),
        );
        res.status(API_HTTP_STATUS.TOO_MANY_REQUESTS).json({
          error: "Too many failed login attempts. Please try again later.",
        });
        return;
      }

      const result = await db.execute({
        sql: `SELECT id, username, password_hash, role, is_active, permissions_json, token_version
              FROM users_admin
              WHERE username = ?
              LIMIT 1`,
        args: [username],
      });

      if (result.rows.length === 0) {
        await verifyPassword(password, LOGIN_SECURITY_CONFIG.DUMMY_BCRYPT_HASH);
        await recordAuditLog({
          db,
          actorUserId: null,
          actorUsername: username.slice(
            0,
            LOGIN_SECURITY_CONFIG.MAX_USERNAME_LENGTH,
          ),
          action: ADMIN_AUDIT_ACTIONS.LOGIN_FAILED,
          targetType: ADMIN_AUDIT_TARGET_TYPES.ADMIN_USER,
          details: { reason: "unknown_user" },
        });
        res
          .status(API_HTTP_STATUS.UNAUTHORIZED)
          .json({ error: "Invalid credentials." });
        return;
      }

      const row = result.rows[0];
      const userId = Number(row.id);
      const dbUsername = String(row.username);
      const role = String(row.role);
      const isActive = Number(row.is_active ?? 1) === 1;
      const passwordHash = String(row.password_hash ?? "");
      const tokenVersion = Number(
        row.token_version ?? AUTH_CONFIG.DEFAULT_TOKEN_VERSION,
      );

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
        res
          .status(API_HTTP_STATUS.UNAUTHORIZED)
          .json({ error: "Invalid credentials." });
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
        tokenVersion,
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
    } catch (error) {
      logApiError("/api/admin/login", error);
      res.status(API_HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        error: "Authentication service failed.",
      });
    }
  };
}

export default createAdminLoginHandler();
