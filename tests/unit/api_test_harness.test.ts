import { afterEach, describe, expect, it } from "vitest";
import type { Client } from "@libsql/client";
import {
  createInMemoryMigratedDb,
  createMockApiResponse,
  createMockStorageProvider,
  seedTestAdminUser,
} from "../helpers/api-test-harness";

describe("Shared SQLite & API Test Harness", () => {
  let db: Client | null = null;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("provisions a migrated in-memory SQLite DB with foreign keys enabled and seeds an active admin user", async () => {
    db = await createInMemoryMigratedDb();

    const fkRow = await db.execute("PRAGMA foreign_keys;");
    expect(Number(fkRow.rows[0].foreign_keys)).toBe(1);

    const userId = await seedTestAdminUser(db, {
      username: "curator",
      role: "admin",
    });
    expect(userId).toBeGreaterThan(0);

    const userRes = await db.execute({
      sql: "SELECT username, role, is_active, permissions_json FROM users_admin WHERE id = ?",
      args: [userId],
    });
    expect(userRes.rows).toHaveLength(1);
    expect(userRes.rows[0].username).toBe("curator");
    expect(userRes.rows[0].role).toBe("admin");
    expect(Number(userRes.rows[0].is_active)).toBe(1);
    expect(JSON.parse(String(userRes.rows[0].permissions_json))).toEqual([
      "telemetry",
      "media",
      "audio",
      "users",
    ]);
  });

  it("captures response status, body, case-insensitive headers, and storage deletedKeys", async () => {
    const mockRes = createMockApiResponse();
    mockRes.res.setHeader("Cache-Control", "no-store");
    mockRes.res.status(201).json({ ok: true });

    expect(mockRes.getStatus()).toBe(201);
    expect(mockRes.getBody()).toEqual({ ok: true });
    expect(mockRes.getHeader("cache-control")).toBe("no-store");

    const storage = createMockStorageProvider();
    const presign = await storage.createPresignedUpload({
      objectKey: "rooms/lobby/bienvenida/demo.webp",
      contentType: "image/webp",
      contentLength: 1024,
    });
    expect(presign.key).toBe("rooms/lobby/bienvenida/demo.webp");

    await storage.deleteObject("rooms/lobby/bienvenida/demo.webp");
    expect(storage.deletedKeys).toEqual(["rooms/lobby/bienvenida/demo.webp"]);
  });
});
