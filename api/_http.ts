export interface ServerlessRequest {
  method?: string;
  url?: string;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

export interface ServerlessResponse {
  setHeader?: (name: string, value: string) => void;
  status: (statusCode: number) => {
    json: (body: unknown) => void;
  };
}

export const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const HTTP_LOCAL_BASE_ORIGIN = "http://localhost";

/**
 * Safe relative object key characters after prefix: non-empty segments without
 * path traversal, backslashes, query/fragment delimiters, or ASCII control chars.
 */
const UNSAFE_OBJECT_KEY_CHARS = /[\\?#\u0000-\u001f\u007f]/;

export const API_HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
} as const;

export const API_CACHE_HEADERS = {
  NO_STORE: "no-store",
} as const;

export function setNoStoreHeader(res: ServerlessResponse): void {
  res.setHeader?.("Cache-Control", API_CACHE_HEADERS.NO_STORE);
}

/**
 * Emits a structured server-side error log without leaking internals to HTTP callers.
 */
export function logApiError(
  scope: string,
  error: unknown,
  context?: Record<string, unknown>,
): void {
  const message = error instanceof Error ? error.message : String(error);
  const entry = {
    level: "error",
    scope,
    message,
    ...(context ? { context } : {}),
  };
  console.error(JSON.stringify(entry));
}

export function extractQueryParam(
  req: ServerlessRequest,
  key: string,
): string | null {
  const fromQuery = req.query?.[key];
  if (typeof fromQuery === "string" && fromQuery.trim().length > 0) {
    return fromQuery.trim();
  }
  if (Array.isArray(fromQuery) && typeof fromQuery[0] === "string") {
    const trimmed = fromQuery[0].trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }
  if (typeof req.url === "string" && req.url.includes("?")) {
    try {
      const parsed = new URL(req.url, HTTP_LOCAL_BASE_ORIGIN);
      const val = parsed.searchParams.get(key);
      if (val && val.trim().length > 0) {
        return val.trim();
      }
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Parses a positive integer query value with fallback and optional upper cap.
 */
export function parsePositiveInt(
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

export function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/**
 * Resolves a string record identifier from query parameters (`?id=`) or JSON body (`{ id }`).
 */
export function resolveRecordId(
  req: ServerlessRequest,
  body: Record<string, unknown> | null,
): string | null {
  const fromQuery = extractQueryParam(req, "id");
  if (fromQuery) {
    return fromQuery;
  }
  if (typeof body?.id === "string" && body.id.trim().length > 0) {
    return body.id.trim();
  }
  return null;
}

/**
 * Validates that an R2/storage object key starts with `requiredPrefix`, has a non-empty
 * trailing filename, and contains no traversal, backslash, query, fragment, or control chars.
 */
export function isSafeObjectKey(key: string, requiredPrefix: string): boolean {
  if (
    key.startsWith("/") ||
    key.includes("..") ||
    UNSAFE_OBJECT_KEY_CHARS.test(key)
  ) {
    return false;
  }
  if (!key.startsWith(requiredPrefix)) {
    return false;
  }
  const suffix = key.slice(requiredPrefix.length);
  return suffix.length > 0 && !suffix.endsWith("/") && !suffix.startsWith("/");
}

/**
 * Parses a serverless request body into a plain JSON object, rejecting arrays and primitives.
 */
export function parseJsonObjectBody(
  body: unknown,
): Record<string, unknown> | null {
  let candidate: unknown = body;

  if (typeof body === "string") {
    try {
      candidate = JSON.parse(body);
    } catch {
      return null;
    }
  }

  if (
    typeof candidate === "object" &&
    candidate !== null &&
    !Array.isArray(candidate)
  ) {
    return candidate as Record<string, unknown>;
  }

  return null;
}

/**
 * Extracts, trims, lowercases, and validates a UUID v4 string.
 */
export function normalizeUuid(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  return UUID_V4_PATTERN.test(normalized) ? normalized : null;
}

/**
 * Checks whether a SQLite/libSQL error represents a UNIQUE constraint violation.
 */
export function isUniqueConstraintError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const record = error as { code?: unknown; message?: unknown };
  if (
    typeof record.code === "string" &&
    (record.code === "SQLITE_CONSTRAINT_UNIQUE" ||
      record.code === "SQLITE_CONSTRAINT_PRIMARYKEY")
  ) {
    return true;
  }

  if (error instanceof Error) {
    return (
      error.message.includes("UNIQUE constraint failed") ||
      error.message.includes("SQLITE_CONSTRAINT_UNIQUE")
    );
  }

  return false;
}
