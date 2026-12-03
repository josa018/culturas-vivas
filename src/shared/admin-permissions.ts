export const ADMIN_PERMISSIONS = [
  "telemetry",
  "media",
  "audio",
  "users",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const ADMIN_USER_ROLES = ["admin", "librarian"] as const;

export type AdminUserRole = (typeof ADMIN_USER_ROLES)[number];

export const ROLE_DEFAULT_PERMISSIONS: Readonly<
  Record<AdminUserRole, readonly AdminPermission[]>
> = {
  admin: ADMIN_PERMISSIONS,
  librarian: ["telemetry", "media", "audio"],
};

const VALID_PERMISSION_SET = new Set<string>(ADMIN_PERMISSIONS);

export function isAdminPermission(value: unknown): value is AdminPermission {
  return typeof value === "string" && VALID_PERMISSION_SET.has(value);
}

export function isAdminUserRole(value: unknown): value is AdminUserRole {
  return value === "admin" || value === "librarian";
}

export function normalizePermissionsList(
  values: readonly unknown[],
): AdminPermission[] {
  const seen = new Set<AdminPermission>();
  for (const item of values) {
    if (isAdminPermission(item)) {
      seen.add(item);
    }
  }
  return ADMIN_PERMISSIONS.filter((permission) => seen.has(permission));
}

export function parsePermissionsJson(
  raw: string | null | undefined,
  fallbackRole?: string | null,
): AdminPermission[] {
  if (typeof raw === "string" && raw.trim().length > 0) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return normalizePermissionsList(parsed);
      }
    } catch {
      // Fall back to role defaults when persisted JSON is malformed.
    }
  }
  if (isAdminUserRole(fallbackRole)) {
    return [...ROLE_DEFAULT_PERMISSIONS[fallbackRole]];
  }
  return [];
}

export function serializePermissions(
  permissions: readonly AdminPermission[],
): string {
  return JSON.stringify(normalizePermissionsList(permissions));
}
