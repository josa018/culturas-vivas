import { mapAdminErrorMessage } from "./admin-error-mapper";
import { AdminHttpError } from "./admin-http-client";

const HTTP_STATUS_UNAUTHORIZED = 401;
const BYTES_PER_MIB = 1_048_576;
const PERCENT_MIN = 0;
const PERCENT_MAX = 100;

export interface ResolvedAdminApiError {
  readonly isUnauthorized: boolean;
  readonly message: string | null;
}

/**
 * Resolves Bearer authorization headers for admin API requests.
 * Triggers `onUnauthorized` and returns `null` when no active token exists.
 */
export function requireAdminAuthHeaders(
  getToken: () => string | null,
  onUnauthorized?: () => void,
): Record<string, string> | null {
  const token = getToken();
  if (!token) {
    onUnauthorized?.();
    return null;
  }
  return { Authorization: `Bearer ${token}` };
}

/**
 * Classifies an admin API error, invoking `onUnauthorized` on HTTP 401
 * or mapping non-401 failures into a user-facing Spanish error message.
 */
export function resolveAdminApiError(
  error: unknown,
  fallbackMessage: string,
  onUnauthorized?: () => void,
): ResolvedAdminApiError {
  if (
    error instanceof AdminHttpError &&
    error.status === HTTP_STATUS_UNAUTHORIZED
  ) {
    onUnauthorized?.();
    return { isUnauthorized: true, message: null };
  }
  return {
    isUnauthorized: false,
    message: mapAdminErrorMessage(error, fallbackMessage),
  };
}

/**
 * Computes a new ordered ID array after moving `id` one slot `"up"` or `"down"`.
 * Returns `null` when `id` is not found or the move is out of bounds.
 */
export function computeReorderedIds<T extends { readonly id: string }>(
  items: readonly T[],
  id: string,
  direction: "up" | "down",
): string[] | null {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) {
    return null;
  }
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= items.length) {
    return null;
  }
  const reordered = [...items];
  const [moved] = reordered.splice(index, 1);
  if (!moved) {
    return null;
  }
  reordered.splice(targetIndex, 0, moved);
  return reordered.map((item) => item.id);
}

/**
 * Rounds a byte count to whole mebibytes for admin storage quota labels.
 */
export function formatAdminMegabytes(bytes: number): number {
  return Math.round(bytes / BYTES_PER_MIB);
}

/**
 * Computes a clamped `[0, 100]` storage utilization percentage.
 * Returns `0` when `maxBytes` is zero or non-positive.
 */
export function clampQuotaPercent(usedBytes: number, maxBytes: number): number {
  if (!Number.isFinite(maxBytes) || maxBytes <= 0 || !Number.isFinite(usedBytes)) {
    return PERCENT_MIN;
  }
  return Math.min(
    PERCENT_MAX,
    Math.max(PERCENT_MIN, Math.round((usedBytes / maxBytes) * PERCENT_MAX)),
  );
}
