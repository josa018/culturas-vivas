import type { Client } from "@libsql/client";
import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_TARGET_TYPES,
  recordAuditLog,
} from "./_audit.js";
import { hashPassword, type AuthorizedAdminActor } from "./_auth.js";
import {
  API_HTTP_STATUS,
  isUniqueConstraintError,
  type ServerlessResponse,
} from "./_http.js";
import {
  isAdminPermission,
  isAdminUserRole,
  normalizePermissionsList,
  parsePermissionsJson,
  ROLE_DEFAULT_PERMISSIONS,
  serializePermissions,
  type AdminPermission,
  type AdminUserRole,
} from "../src/shared/admin-permissions.js";

export const ADMIN_USERS_CONFIG = {
  MIN_USERNAME_LENGTH: 3,
  MAX_USERNAME_LENGTH: 40,
  MIN_PASSWORD_LENGTH: 8,
  MAX_PASSWORD_BYTES: 72,
  USERNAME_PATTERN: /^[a-zA-Z0-9._-]+$/,
} as const;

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

export function serializeAdminUserRow(
  row: Record<string, unknown>,
): AdminUserDto {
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

function isValidPasswordLength(password: string): boolean {
  return (
    password.length >= ADMIN_USERS_CONFIG.MIN_PASSWORD_LENGTH &&
    Buffer.byteLength(password, "utf8") <= ADMIN_USERS_CONFIG.MAX_PASSWORD_BYTES
  );
}

/**
 * Handles `POST /api/admin/users`: validates input, hashes password with bcrypt, inserts user, and logs audit.
 */
export async function handleCreateAdminUser(
  body: Record<string, unknown>,
  res: ServerlessResponse,
  db: Client,
  actor: AuthorizedAdminActor,
): Promise<void> {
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
  if (!isValidPasswordLength(password)) {
    res.status(API_HTTP_STATUS.BAD_REQUEST).json({
      error: `password must be between ${ADMIN_USERS_CONFIG.MIN_PASSWORD_LENGTH} characters and ${ADMIN_USERS_CONFIG.MAX_PASSWORD_BYTES} bytes.`,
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
    : [...ROLE_DEFAULT_PERMISSIONS.librarian];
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

  let inserted;
  try {
    inserted = await db.execute({
      sql: `INSERT INTO users_admin (
              username, password_hash, role, is_active, permissions_json, updated_at
            ) VALUES (?, ?, ?, 1, ?, datetime('now'))
            RETURNING id, username, role, is_active, permissions_json, created_at, last_login_at, updated_at`,
      args: [username, passwordHash, role, permissionsJson],
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      res.status(API_HTTP_STATUS.CONFLICT).json({
        error: "Username already exists.",
      });
      return;
    }
    throw error;
  }

  const user = serializeAdminUserRow(
    inserted.rows[0] as Record<string, unknown>,
  );

  await recordAuditLog({
    db,
    actorUserId: actor.id,
    actorUsername: actor.username,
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
}

/**
 * Handles `PATCH /api/admin/users`: atomically enforces anti-lockout guardrails inside a write
 * transaction and increments `token_version` whenever password, role, or deactivation changes.
 */
export async function handlePatchAdminUser(
  body: Record<string, unknown>,
  res: ServerlessResponse,
  db: Client,
  actor: AuthorizedAdminActor,
): Promise<void> {
  const targetId = Number(body.id);
  if (!Number.isInteger(targetId) || targetId < 1) {
    res.status(API_HTTP_STATUS.BAD_REQUEST).json({
      error: "Valid numeric user id is required.",
    });
    return;
  }

  let nextPasswordHash: string | null = null;
  if (body.password !== undefined) {
    if (typeof body.password !== "string" || !isValidPasswordLength(body.password)) {
      res.status(API_HTTP_STATUS.BAD_REQUEST).json({
        error: `password must be between ${ADMIN_USERS_CONFIG.MIN_PASSWORD_LENGTH} characters and ${ADMIN_USERS_CONFIG.MAX_PASSWORD_BYTES} bytes.`,
      });
      return;
    }
    nextPasswordHash = await hashPassword(body.password);
  }

  const tx = await db.transaction("write");
  let updatedUser: AdminUserDto;
  let roleChanged = false;
  let permissionsChanged = false;
  let statusChanged = false;

  try {
    const targetRes = await tx.execute({
      sql: `SELECT id, username, role, is_active, permissions_json, created_at, last_login_at, updated_at
            FROM users_admin
            WHERE id = ?
            LIMIT 1`,
      args: [targetId],
    });
    if (targetRes.rows.length === 0) {
      await tx.rollback();
      res.status(API_HTTP_STATUS.NOT_FOUND).json({
        error: "User not found.",
      });
      return;
    }

    const existing = serializeAdminUserRow(
      targetRes.rows[0] as Record<string, unknown>,
    );

    let nextRole: AdminUserRole = existing.role;
    if (body.role !== undefined) {
      if (!isAdminUserRole(body.role)) {
        await tx.rollback();
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: "role must be 'admin' or 'librarian'.",
        });
        return;
      }
      nextRole = body.role;
      roleChanged = nextRole !== existing.role;
    }

    let nextPermissions: AdminPermission[] = [...existing.permissions];
    if (body.permissions !== undefined) {
      const permCheck = parseValidatedPermissions(body.permissions);
      if (!permCheck.ok) {
        await tx.rollback();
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
    if (body.isActive !== undefined) {
      if (typeof body.isActive !== "boolean") {
        await tx.rollback();
        res.status(API_HTTP_STATUS.BAD_REQUEST).json({
          error: "isActive must be a boolean.",
        });
        return;
      }
      nextIsActive = body.isActive;
      statusChanged = nextIsActive !== existing.isActive;
    }

    if (
      !roleChanged &&
      body.permissions === undefined &&
      body.isActive === undefined &&
      nextPasswordHash === null
    ) {
      await tx.rollback();
      res.status(API_HTTP_STATUS.BAD_REQUEST).json({
        error: "At least one updatable field is required.",
      });
      return;
    }

    // Self-protection anti-lockout guardrails
    if (targetId === actor.id) {
      if (!nextIsActive) {
        await tx.rollback();
        res.status(API_HTTP_STATUS.CONFLICT).json({
          error: "Cannot deactivate your own account.",
        });
        return;
      }
      if (!nextPermissions.includes("users")) {
        await tx.rollback();
        res.status(API_HTTP_STATUS.CONFLICT).json({
          error: "Cannot remove 'users' permission from your own account.",
        });
        return;
      }
    }

    // Atomic last-active-'users'-admin guardrail inside write transaction
    const wasActiveUsersHolder =
      existing.isActive && existing.permissions.includes("users");
    const remainsActiveUsersHolder =
      nextIsActive && nextPermissions.includes("users");

    if (wasActiveUsersHolder && !remainsActiveUsersHolder) {
      const otherActiveRes = await tx.execute({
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
        await tx.rollback();
        res.status(API_HTTP_STATUS.CONFLICT).json({
          error:
            "Cannot deactivate or remove user management permission from the last active administrator.",
        });
        return;
      }
    }

    const shouldRevokeTokens =
      nextPasswordHash !== null ||
      roleChanged ||
      (statusChanged && !nextIsActive);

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
    if (shouldRevokeTokens) {
      assignments.push("token_version = token_version + 1");
    }
    args.push(targetId);

    const updatedRes = await tx.execute({
      sql: `UPDATE users_admin
            SET ${assignments.join(", ")}
            WHERE id = ?
            RETURNING id, username, role, is_active, permissions_json, created_at, last_login_at, updated_at`,
      args,
    });
    updatedUser = serializeAdminUserRow(
      updatedRes.rows[0] as Record<string, unknown>,
    );
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  } finally {
    tx.close();
  }

  if (nextPasswordHash !== null) {
    await recordAuditLog({
      db,
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: ADMIN_AUDIT_ACTIONS.USER_PASSWORD_RESET,
      targetType: ADMIN_AUDIT_TARGET_TYPES.ADMIN_USER,
      targetId: updatedUser.id,
      details: { username: updatedUser.username },
    });
  }

  if (permissionsChanged || roleChanged) {
    await recordAuditLog({
      db,
      actorUserId: actor.id,
      actorUsername: actor.username,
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
      actorUserId: actor.id,
      actorUsername: actor.username,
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
}
