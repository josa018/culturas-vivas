import type { Client } from "@libsql/client";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { getDb } from "./_db.js";
import { API_HTTP_STATUS } from "./_http.js";
import {
  isAdminUserRole,
  parsePermissionsJson,
  ROLE_DEFAULT_PERMISSIONS,
  type AdminPermission,
  type AdminUserRole,
} from "../src/shared/admin-permissions.js";

export const AUTH_CONFIG = {
  BCRYPT_SALT_ROUNDS: 10,
  JWT_ALGORITHM: "HS256",
  JWT_ISSUER: "culturas-vivas",
  JWT_AUDIENCE: "culturas-vivas-admin",
  JWT_EXPIRATION: "8h",
  MIN_SECRET_BYTES: 32,
  DEFAULT_TOKEN_VERSION: 1,
} as const;

/**
 * Thrown when required server-side authentication configuration (such as `ADMIN_JWT_SECRET`) is invalid.
 */
export class AuthConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthConfigurationError";
  }
}

export interface AdminTokenClaims extends JWTPayload {
  readonly username: string;
  readonly role: string;
  readonly ver?: number;
}

export function getJwtSecretKey(secretOverride?: string): Uint8Array {
  const rawSecret = secretOverride ?? process.env.ADMIN_JWT_SECRET;
  if (!rawSecret || rawSecret.trim().length === 0) {
    throw new AuthConfigurationError(
      "ADMIN_JWT_SECRET is not defined in environment variables.",
    );
  }
  const encoded = new TextEncoder().encode(rawSecret);
  if (encoded.byteLength < AUTH_CONFIG.MIN_SECRET_BYTES) {
    throw new AuthConfigurationError(
      `ADMIN_JWT_SECRET must be at least ${AUTH_CONFIG.MIN_SECRET_BYTES} bytes for HS256.`,
    );
  }
  return encoded;
}

export async function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, AUTH_CONFIG.BCRYPT_SALT_ROUNDS);
}

export async function verifyPassword(
  plainPassword: string,
  passwordHash: string,
): Promise<boolean> {
  return bcrypt.compare(plainPassword, passwordHash);
}

export async function signAdminToken(
  user: {
    readonly id: string | number;
    readonly username: string;
    readonly role: string;
    readonly tokenVersion?: number;
  },
  secretOverride?: string,
): Promise<string> {
  const key = getJwtSecretKey(secretOverride);
  const ver =
    typeof user.tokenVersion === "number" &&
    Number.isInteger(user.tokenVersion) &&
    user.tokenVersion >= 1
      ? user.tokenVersion
      : AUTH_CONFIG.DEFAULT_TOKEN_VERSION;
  return new SignJWT({
    username: user.username,
    role: user.role,
    ver,
  })
    .setProtectedHeader({ alg: AUTH_CONFIG.JWT_ALGORITHM })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setIssuer(AUTH_CONFIG.JWT_ISSUER)
    .setAudience(AUTH_CONFIG.JWT_AUDIENCE)
    .setExpirationTime(AUTH_CONFIG.JWT_EXPIRATION)
    .sign(key);
}

export function extractBearerToken(
  headers?: Record<string, string | string[] | undefined>,
): string | null {
  if (!headers) {
    return null;
  }
  const rawHeader = headers.authorization ?? headers.Authorization;
  const headerValue = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (typeof headerValue !== "string") {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match ? match[1].trim() : null;
}

export async function verifyAdminBearerToken(
  headers?: Record<string, string | string[] | undefined>,
  secretOverride?: string,
): Promise<AdminTokenClaims | null> {
  const token = extractBearerToken(headers);
  if (!token) {
    return null;
  }

  const key = getJwtSecretKey(secretOverride);

  try {
    const { payload } = await jwtVerify<AdminTokenClaims>(token, key, {
      algorithms: [AUTH_CONFIG.JWT_ALGORITHM],
      issuer: AUTH_CONFIG.JWT_ISSUER,
      audience: AUTH_CONFIG.JWT_AUDIENCE,
    });

    if (
      typeof payload.username !== "string" ||
      typeof payload.role !== "string"
    ) {
      return null;
    }

    return payload;
  } catch (error) {
    if (error instanceof AuthConfigurationError) {
      throw error;
    }
    return null;
  }
}

export interface AuthorizedAdminActor {
  readonly id: number;
  readonly username: string;
  readonly role: AdminUserRole;
  readonly permissions: AdminPermission[];
  readonly isActive: boolean;
}

export type AuthorizeAdminResult =
  | { readonly ok: true; readonly actor: AuthorizedAdminActor }
  | {
      readonly ok: false;
      readonly status:
        | typeof API_HTTP_STATUS.UNAUTHORIZED
        | typeof API_HTTP_STATUS.FORBIDDEN;
      readonly error: string;
    };

export interface AuthorizeAdminOptions {
  readonly headers?: Record<string, string | string[] | undefined>;
  readonly requiredPermission?: AdminPermission;
  readonly db?: Client;
  readonly resolveDb?: () => Client;
  readonly verifyToken?: (
    headers?: Record<string, string | string[] | undefined>,
  ) => Promise<AdminTokenClaims | null>;
  readonly secretOverride?: string;
}

/**
 * Test-seam-only fallback used solely when unit tests inject a custom `verifyToken`
 * without seeding a matching `users_admin` row. Never reachable in production routes.
 */
function buildStubActorFromClaims(
  claims: AdminTokenClaims,
): AuthorizedAdminActor {
  const role: AdminUserRole = isAdminUserRole(claims.role)
    ? claims.role
    : "librarian";
  const parsedSub = Number(claims.sub);
  return {
    id: Number.isInteger(parsedSub) && parsedSub > 0 ? parsedSub : 0,
    username: claims.username,
    role,
    permissions: [...ROLE_DEFAULT_PERMISSIONS[role]],
    isActive: true,
  };
}

/**
 * Verifies the Bearer JWT and enforces live DB activation, `token_version` revocation,
 * and granular permission state from `users_admin`.
 */
export async function authorizeAdminRequest(
  options: AuthorizeAdminOptions,
): Promise<AuthorizeAdminResult> {
  const claims = options.verifyToken
    ? await options.verifyToken(options.headers)
    : await verifyAdminBearerToken(options.headers, options.secretOverride);

  if (!claims) {
    return {
      ok: false,
      status: API_HTTP_STATUS.UNAUTHORIZED,
      error: "Unauthorized.",
    };
  }

  const hasCustomVerifyToken = typeof options.verifyToken === "function";
  let db: Client | null = options.db ?? null;
  if (!db) {
    if (options.resolveDb) {
      db = options.resolveDb();
    } else if (!hasCustomVerifyToken) {
      db = getDb();
    } else {
      try {
        db = getDb();
      } catch {
        db = null;
      }
    }
  }

  let row: Record<string, unknown> | undefined;
  if (db) {
    const parsedSub = Number(claims.sub);
    const hasNumericSub = Number.isInteger(parsedSub) && parsedSub > 0;
    try {
      const result = hasNumericSub
        ? await db.execute({
            sql: "SELECT id, username, role, is_active, permissions_json, token_version FROM users_admin WHERE id = ? LIMIT 1",
            args: [parsedSub],
          })
        : await db.execute({
            sql: "SELECT id, username, role, is_active, permissions_json, token_version FROM users_admin WHERE username = ? LIMIT 1",
            args: [claims.username],
          });
      row = result.rows[0] as Record<string, unknown> | undefined;
    } catch (error) {
      if (!hasCustomVerifyToken) {
        throw error;
      }
    }
  }

  let actor: AuthorizedAdminActor;
  if (row) {
    if (Number(row.is_active ?? 1) !== 1) {
      return {
        ok: false,
        status: API_HTTP_STATUS.FORBIDDEN,
        error: "Account is disabled.",
      };
    }

    const dbTokenVersion = Number(
      row.token_version ?? AUTH_CONFIG.DEFAULT_TOKEN_VERSION,
    );
    if (typeof claims.ver === "number" && claims.ver !== dbTokenVersion) {
      return {
        ok: false,
        status: API_HTTP_STATUS.UNAUTHORIZED,
        error: "Session revoked. Please sign in again.",
      };
    }

    const role: AdminUserRole = isAdminUserRole(row.role)
      ? row.role
      : "librarian";
    const permissions = parsePermissionsJson(
      row.permissions_json == null ? null : String(row.permissions_json),
      role,
    );
    actor = {
      id: Number(row.id),
      username: String(row.username),
      role,
      permissions,
      isActive: true,
    };
  } else if (hasCustomVerifyToken) {
    actor = buildStubActorFromClaims(claims);
  } else {
    return {
      ok: false,
      status: API_HTTP_STATUS.FORBIDDEN,
      error: "Account is unavailable or disabled.",
    };
  }

  if (
    options.requiredPermission &&
    !actor.permissions.includes(options.requiredPermission)
  ) {
    return {
      ok: false,
      status: API_HTTP_STATUS.FORBIDDEN,
      error: "Insufficient permissions.",
    };
  }

  return { ok: true, actor };
}
