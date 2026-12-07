import { createClient, type Client } from "@libsql/client";

const REMOTE_LIBSQL_SCHEME = /^(libsql|https?|wss?):\/\//i;

let dbInstance: Client | null = null;

/**
 * Returns the lazily initialized singleton libSQL client from environment configuration.
 */
export function getDb(): Client {
  if (dbInstance) {
    return dbInstance;
  }

  const url = process.env.TURSO_DATABASE_URL?.trim();
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();

  if (!url) {
    throw new Error("TURSO_DATABASE_URL is not defined in environment variables");
  }

  if (REMOTE_LIBSQL_SCHEME.test(url) && !authToken) {
    throw new Error(
      "TURSO_AUTH_TOKEN is required when TURSO_DATABASE_URL points to a remote database",
    );
  }

  dbInstance = createClient({
    url,
    authToken,
  });

  return dbInstance;
}

let initPromise: Promise<void> | null = null;

/**
 * Ensures the `visitor_sessions` table exists once per cold start (deduplicated across concurrent calls).
 * Production environments manage schema via `npm run db:migrate`; this helper is kept as a safe bootstrap guard.
 */
export async function ensureSessionsTable(
  clientOverride?: Client,
): Promise<void> {
  if (clientOverride) {
    await clientOverride.execute("PRAGMA foreign_keys = ON;");
    await clientOverride.execute(`CREATE TABLE IF NOT EXISTS visitor_sessions (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  last_ping INTEGER NOT NULL,
  ping_count INTEGER NOT NULL DEFAULT 0
)`);
    return;
  }

  if (!initPromise) {
    initPromise = (async () => {
      const db = getDb();
      await db.execute("PRAGMA foreign_keys = ON;");
      await db.execute(`CREATE TABLE IF NOT EXISTS visitor_sessions (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  last_ping INTEGER NOT NULL,
  ping_count INTEGER NOT NULL DEFAULT 0
)`);
    })().catch((error) => {
      initPromise = null;
      throw error;
    });
  }

  return initPromise;
}
