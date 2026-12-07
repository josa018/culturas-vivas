import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import { getDb, ensureSessionsTable } from "../_db.js";
import {
  API_HTTP_STATUS,
  logApiError,
  type ServerlessRequest,
  type ServerlessResponse,
} from "../_http.js";

export type { ServerlessRequest, ServerlessResponse };

export interface SessionStartHandlerDeps {
  readonly resolveDb?: () => Client;
  readonly ensureTable?: (db?: Client) => Promise<void>;
  readonly now?: () => number;
  readonly generateId?: () => string;
}

/**
 * Creates a new anonymous visitor session row in `visitor_sessions` and returns its UUID v4.
 */
export function createSessionStartHandler(deps: SessionStartHandlerDeps = {}) {
  const resolveDb = deps.resolveDb ?? getDb;
  const ensureTable =
    deps.ensureTable ??
    (deps.resolveDb ? undefined : () => ensureSessionsTable());
  const now = deps.now ?? (() => Date.now());
  const generateId = deps.generateId ?? (() => randomUUID());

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

    try {
      const db = resolveDb();
      if (ensureTable) {
        await ensureTable(db);
      }
      const sessionId = generateId().toLowerCase();
      const timestamp = now();

      await db.execute({
        sql: "INSERT INTO visitor_sessions (id, created_at, last_ping, ping_count) VALUES (?, ?, ?, 0)",
        args: [sessionId, timestamp, timestamp],
      });

      res.status(API_HTTP_STATUS.CREATED).json({ sessionId });
    } catch (error) {
      logApiError("/api/session/start", error);
      res.status(API_HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        error: "Failed to initialize visitor session.",
      });
    }
  };
}

export default createSessionStartHandler();
