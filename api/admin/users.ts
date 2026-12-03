import type { Client } from "@libsql/client";
import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_TARGET_TYPES,
  recordAuditLog,
} from "../_audit.js";
import {
  authorizeAdminRequest,
  hashPassword,
  type AdminTokenClaims,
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
  isAdminPermission,
  isAdminUserRole,
  normalizePermissionsList,
  parsePermissionsJson,
  ROLE_DEFAULT_PERMISSIONS,
  serializePermissions,
  type AdminPermission,
  type AdminUserRole,
} from "../../src/shared/admin-permissions.js";

const ADMIN_USERS_CONFIG = {
  MIN_USERNAME_LENGTH: 3,
  MAX_USERNAME_LENGTH: 40,
  MIN_PASSWORD_LENGTH: 8,
  MAX_PASSWORD_LENGTH: 128,
  USERNAME_PATTERN: /^[a-zA-Z0-9._-]+$/,
  CACHE_CONTROL: "no-store",
  AUDIT_DEFAULT_PAGE: 1,
  AUDIT_DEFAULT_PAGE_SIZE: 20,
  AUDIT_MAX_PAGE_SIZE: 50,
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

export interface AdminUserDto {
  readonly id: number;
  readonly username: string;
  readonly role: AdminUserRole;
  readonly isActive: boolean;
  readonly permissions: AdminPermission[];
  readonly createdAt: string;
  readonly lastLoginAt: string | null;
  readonly updatedAt: string;
}

export interface AdminUsersHandlerDeps {
  readonly resolveDb?: () => Client;
  readonly verifyToken?: (
    headers?: Record<string, string | string[] | undefined>,
  ) => Promise<AdminTokenClaims | null>;
  readonly secretOverride?: string;
}

function parsePositiveInt(
  raw: string | null,
  fallback: number,
  max?: number,
): number {
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return fallback;
  }
  return max !== undefined ? Math.min(parsed, max) : parsed;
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

async function executeAuditLogsQuery(
  req: ServerlessRequest,
  res: ServerlessResponse,
  db: Client,
): Promise<void> {
  const actorFilter = extractQueryParam(req, "actor");
  const actionFilter = extractQueryParam(req, "action");
  const requestedPage = parsePositiveInt(
    extractQueryParam(req, "page"),
    ADMIN_USERS_CONFIG.AUDIT_DEFAULT_PAGE,
  );
  const pageSize = parsePositiveInt(
    extractQueryParam(req, "pageSize"),
    ADMIN_USERS_CONFIG.AUDIT_DEFAULT_PAGE_SIZE,
    ADMIN_USERS_CONFIG.AUDIT_MAX_PAGE_SIZE,
  );

  const conditions: string[] = [];
  const whereArgs: Array<string | number> = [];

  if (actorFilter) {
    conditions.push("LOWER(actor_username) LIKE LOWER(?)");
    whereArgs.push(`%${actorFilter}%`);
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

function serializeAdminUserRow(row: Record<string, unknown>): AdminUserDto {
  const role: AdminUserRole = isAdminUserRole(row.role)
    ? row.role
    : "librarian";
  return {
    id: Number(row.id),
    username: String(row.username ?? ""),
    role,
    isActive: Number(row.is_active ?? 1) === 1,
    permissions: parsePermissionsJson(
      row.permissions_json == null ? null : String(row.permissions_json),
      role,
    ),
    createdAt: String(row.created_at ?? ""),
    lastLoginAt:
      row.last_login_at === null || row.last_login_at === undefined
        ? null
        : String(row.last_login_at),
    updatedAt: String(row.updated_at ?? ""),
  };
}

function parseValidatedPermissions(
  rawPermissions: unknown,
): { ok: true; value: AdminPermission[] } | { ok: false; error: string } {
  if (!Array.isArray(rawPermissions)) {
    return { ok: false, error: "permissions must be an array." };
  }
  for (const item of rawPermissions) {
    if (!isAdminPermission(item)) {
      return { ok: false, error: "permissions contains an invalid entry." };
    }
  }
  const normalized = normalizePermissionsList(rawPermissions);
  if (normalized.length === 0) {
    return {
      ok: false,
      error: "Select at least one permission for the user.",
    };
  }
  return { ok: true, value: normalized };
}

/**
 * Manages admin & curator accounts with granular permissions and anti-lockout guardrails.
 */
export function createAdminUsersHandler(deps: AdminUsersHandlerDeps = {}) {
  const resolveDb = deps.resolveDb ?? getDb;

  return async function handler(
    req: ServerlessRequest,
    res: ServerlessResponse,
  ): Promise<void> {
    res.setHeader?.("Cache-Control", ADMIN_USERS_CONFIG.CACHE_CONTROL);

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

    try {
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
        const username =
          typeof body.username === "string" ? body.username.trim() : "";
        if (
          username.length < ADMIN_USERS_CONFIG.MIN_USERNAME_LENGTH ||
          username.length > ADMIN_USERS_CONFIG.MAX_USERNAME_LENGTH ||
          !ADMIN_USERS_CONFIG.USERNAME_PATTERN.test(username)
        ) {
          res.status(API_HTTP_STATUS.BAD_REQUEST).json({
            error:
              "username must be 3-40 alphanumeric, dot, underscore, or hyphen characters.",
          });
          return;
        }

        const password = typeof body.password === "string" ? body.password : "";
        if (
          password.length < ADMIN_USERS_CONFIG.MIN_PASSWORD_LENGTH ||
          password.length > ADMIN_USERS_CONFIG.MAX_PASSWORD_LENGTH
        ) {
          res.status(API_HTTP_STATUS.BAD_REQUEST).json({
            error: "password must be between 8 and 128 characters.",
          });
          return;
        }

        if (body.role !== undefined && !isAdminUserRole(body.role)) {
          res.status(API_HTTP_STATUS.BAD_REQUEST).json({
            error: "role must be 'admin' or 'librarian'.",
          });
          return;
        }

        let permissions: AdminPermission[] = isAdminUserRole(body.role)
          ? [...ROLE_DEFAULT_PERMISSIONS[body.role]]
          : ["telemetry", "media", "audio"];
        if (body.permissions !== undefined) {
          const permCheck = parseValidatedPermissions(body.permissions);
          if (!permCheck.ok) {
            res
              .status(API_HTTP_STATUS.BAD_REQUEST)
              .json({ error: permCheck.error });
            return;
          }
          permissions = permCheck.value;
        }
        const role: AdminUserRole = isAdminUserRole(body.role)
          ? body.role
          : permissions.includes("users")
            ? "admin"
            : "librarian";

        const existingRes = await db.execute({
          sql: "SELECT id FROM users_admin WHERE username = ? LIMIT 1",
          args: [username],
        });
        if (existingRes.rows.length > 0) {
          res.status(API_HTTP_STATUS.CONFLICT).json({
            error: "Username already exists.",
          });
          return;
        }

        const passwordHash = await hashPassword(password);
        const permissionsJson = serializePermissions(permissions);

        const inserted = await db.execute({
          sql: `INSERT INTO users_admin (
                  username, password_hash, role, is_active, permissions_json, updated_at
                ) VALUES (?, ?, ?, 1, ?, datetime('now'))
                RETURNING id, username, role, is_active, permissions_json, created_at, last_login_at, updated_at`,
          args: [username, passwordHash, role, permissionsJson],
        });

        const user = serializeAdminUserRow(
          inserted.rows[0] as Record<string, unknown>,
        );

        await recordAuditLog({
          db,
          actorUserId: auth.actor.id,
          actorUsername: auth.actor.username,
          action: ADMIN_AUDIT_ACTIONS.USER_CREATE,
          targetType: ADMIN_AUDIT_TARGET_TYPES.ADMIN_USER,
          targetId: user.id,
          details: {
            username: user.username,
            role: user.role,
            permissions: user.permissions,
          },
        });

        res.status(API_HTTP_STATUS.CREATED).json({ user });
        return;
      }

      // PATCH /api/admin/users
      const targetId = Number(body.id);
      if (!Number.isInteger(targetId) || targetId < 1) {
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: "Valid numeric user id is required.",
        });
        return;
      }

      const targetRes = await db.execute({
        sql: `SELECT id, username, role, is_active, permissions_json, created_at, last_login_at, updated_at
              FROM users_admin
              WHERE id = ?
              LIMIT 1`,
        args: [targetId],
      });
      if (targetRes.rows.length === 0) {
        res.status(API_HTTP_STATUS.NOT_FOUND).json({
          error: "User not found.",
        });
        return;
      }

      const existing = serializeAdminUserRow(
        targetRes.rows[0] as Record<string, unknown>,
      );

      let nextRole: AdminUserRole = existing.role;
      let roleChanged = false;
      if (body.role !== undefined) {
        if (!isAdminUserRole(body.role)) {
          res.status(API_HTTP_STATUS.BAD_REQUEST).json({
            error: "role must be 'admin' or 'librarian'.",
          });
          return;
        }
        nextRole = body.role;
        roleChanged = nextRole !== existing.role;
      }

      let nextPermissions: AdminPermission[] = [...existing.permissions];
      let permissionsChanged = false;
      if (body.permissions !== undefined) {
        const permCheck = parseValidatedPermissions(body.permissions);
        if (!permCheck.ok) {
          res
            .status(API_HTTP_STATUS.BAD_REQUEST)
            .json({ error: permCheck.error });
          return;
        }
        nextPermissions = permCheck.value;
        permissionsChanged =
          serializePermissions(nextPermissions) !==
          serializePermissions(existing.permissions);
      }

      let nextIsActive = existing.isActive;
      let statusChanged = false;
      if (body.isActive !== undefined) {
        if (typeof body.isActive !== "boolean") {
          res.status(API_HTTP_STATUS.BAD_REQUEST).json({
            error: "isActive must be a boolean.",
          });
          return;
        }
        nextIsActive = body.isActive;
        statusChanged = nextIsActive !== existing.isActive;
      }

      let nextPasswordHash: string | null = null;
      if (body.password !== undefined) {
        if (
          typeof body.password !== "string" ||
          body.password.length < ADMIN_USERS_CONFIG.MIN_PASSWORD_LENGTH ||
          body.password.length > ADMIN_USERS_CONFIG.MAX_PASSWORD_LENGTH
        ) {
          res.status(API_HTTP_STATUS.BAD_REQUEST).json({
            error: "password must be between 8 and 128 characters.",
          });
          return;
        }
        nextPasswordHash = await hashPassword(body.password);
      }

      if (
        !roleChanged &&
        body.permissions === undefined &&
        body.isActive === undefined &&
        nextPasswordHash === null
      ) {
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: "At least one updatable field is required.",
        });
        return;
      }

      // Self-protection anti-lockout guardrails
      if (targetId === auth.actor.id) {
        if (!nextIsActive) {
          res.status(API_HTTP_STATUS.CONFLICT).json({
            error: "Cannot deactivate your own account.",
          });
          return;
        }
        if (!nextPermissions.includes("users")) {
          res.status(API_HTTP_STATUS.CONFLICT).json({
            error: "Cannot remove 'users' permission from your own account.",
          });
          return;
        }
      }

      // Last active 'users'-permitted admin guardrail
      const wasActiveUsersHolder =
        existing.isActive && existing.permissions.includes("users");
      const remainsActiveUsersHolder =
        nextIsActive && nextPermissions.includes("users");

      if (wasActiveUsersHolder && !remainsActiveUsersHolder) {
        const otherActiveRes = await db.execute({
          sql: "SELECT id, role, permissions_json FROM users_admin WHERE is_active = 1 AND id != ?",
          args: [targetId],
        });
        const otherUsersCount = otherActiveRes.rows.filter((raw) => {
          const row = raw as Record<string, unknown>;
          const perms = parsePermissionsJson(
            row.permissions_json == null ? null : String(row.permissions_json),
            row.role == null ? null : String(row.role),
          );
          return perms.includes("users");
        }).length;

        if (otherUsersCount === 0) {
          res.status(API_HTTP_STATUS.CONFLICT).json({
            error:
              "Cannot deactivate or remove user management permission from the last active administrator.",
          });
          return;
        }
      }

      const assignments: string[] = [
        "role = ?",
        "is_active = ?",
        "permissions_json = ?",
        "updated_at = datetime('now')",
      ];
      const args: Array<string | number> = [
        nextRole,
        nextIsActive ? 1 : 0,
        serializePermissions(nextPermissions),
      ];
      if (nextPasswordHash !== null) {
        assignments.push("password_hash = ?");
        args.push(nextPasswordHash);
      }
      args.push(targetId);

      const updatedRes = await db.execute({
        sql: `UPDATE users_admin
              SET ${assignments.join(", ")}
              WHERE id = ?
              RETURNING id, username, role, is_active, permissions_json, created_at, last_login_at, updated_at`,
        args,
      });
      const updatedUser = serializeAdminUserRow(
        updatedRes.rows[0] as Record<string, unknown>,
      );

      if (nextPasswordHash !== null) {
        await recordAuditLog({
          db,
          actorUserId: auth.actor.id,
          actorUsername: auth.actor.username,
          action: ADMIN_AUDIT_ACTIONS.USER_PASSWORD_RESET,
          targetType: ADMIN_AUDIT_TARGET_TYPES.ADMIN_USER,
          targetId: updatedUser.id,
          details: { username: updatedUser.username },
        });
      }

      if (permissionsChanged || roleChanged) {
        await recordAuditLog({
          db,
          actorUserId: auth.actor.id,
          actorUsername: auth.actor.username,
          action: ADMIN_AUDIT_ACTIONS.USER_PERMISSIONS_UPDATE,
          targetType: ADMIN_AUDIT_TARGET_TYPES.ADMIN_USER,
          targetId: updatedUser.id,
          details: {
            username: updatedUser.username,
            role: updatedUser.role,
            permissions: updatedUser.permissions,
          },
        });
      }

      if (statusChanged) {
        await recordAuditLog({
          db,
          actorUserId: auth.actor.id,
          actorUsername: auth.actor.username,
          action: ADMIN_AUDIT_ACTIONS.USER_STATUS_CHANGE,
          targetType: ADMIN_AUDIT_TARGET_TYPES.ADMIN_USER,
          targetId: updatedUser.id,
          details: {
            username: updatedUser.username,
            isActive: updatedUser.isActive,
          },
        });
      }

      res.status(API_HTTP_STATUS.OK).json({ user: updatedUser });
    } catch {
      res.status(API_HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        error: "Failed to process user management request.",
      });
    }
  };
}

/**
 * Legacy helper alias for querying audit logs directly with `users` permission.
 */
export function createAdminAuditLogsHandler(deps: AdminUsersHandlerDeps = {}) {
  const resolveDb = deps.resolveDb ?? getDb;
  return async function auditLogsHandler(
    req: ServerlessRequest,
    res: ServerlessResponse,
  ): Promise<void> {
    res.setHeader?.("Cache-Control", ADMIN_USERS_CONFIG.CACHE_CONTROL);
    if (req.method !== "GET") {
      res.status(API_HTTP_STATUS.METHOD_NOT_ALLOWED).json({
        error: "Method not allowed. Use GET.",
      });
      return;
    }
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
    try {
      await executeAuditLogsQuery(req, res, resolveDb());
    } catch {
      res.status(API_HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        error: "Could not retrieve administrative audit logs.",
      });
    }
  };
}

export default createAdminUsersHandler();
