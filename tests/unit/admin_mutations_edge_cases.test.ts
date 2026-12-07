import type { Client } from "@libsql/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signAdminToken } from "../../api/_auth";
import { createAdminMediaHandler } from "../../api/admin/media";
import {
  createAdminAuditLogsHandler,
  createAdminUsersHandler,
} from "../../api/admin/users";
import { RoomId, StandId } from "../../src/shared/room-catalog";
import {
  TEST_JWT_SECRET,
  TEST_PUBLIC_BASE_URL,
  createInMemoryMigratedDb,
  createMockApiResponse,
  createMockStorageProvider,
  seedTestAdminUser,
  type MockStorageProvider,
} from "../helpers/api-test-harness";

describe("Admin Media & Users Mutation Defensive Edge Cases", () => {
  let db: Client;
  let storage: MockStorageProvider;
  let adminToken: string;

  beforeEach(async () => {
    process.env.ADMIN_JWT_SECRET = TEST_JWT_SECRET;
    process.env.MEDIA_PUBLIC_BASE_URL = TEST_PUBLIC_BASE_URL;
    db = await createInMemoryMigratedDb();
    storage = createMockStorageProvider();
    await seedTestAdminUser(db, {
      id: 1,
      username: "root_admin",
      password: "RootPassword2026!",
      role: "admin",
    });
    adminToken = await signAdminToken(
      { id: 1, username: "root_admin", role: "admin" },
      TEST_JWT_SECRET,
    );
  });

  afterEach(() => {
    db.close();
  });

  it("rejects malformed JSON bodies and invalid reorder payloads (duplicate/unknown IDs) without mutating sort_order", async () => {
    const handler = createAdminMediaHandler({
      resolveDb: () => db,
      resolveStorage: () => storage,
      resolvePublicBaseUrl: () => TEST_PUBLIC_BASE_URL,
      now: () => 1_700_000_000_000,
      generateId: () => "item-1",
    });

    // Seed two stand items
    for (const [id, order] of [
      ["m-1", 0],
      ["m-2", 1],
    ] as const) {
      await db.execute({
        sql: `INSERT INTO room_media_items (
          id, room_id, stand_id, media_kind, title, media_key, mime_type, file_size_bytes, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, 'IMAGE_2D', ?, ?, 'image/webp', 1024, ?, 1, 1)`,
        args: [
          id,
          RoomId.WIXARIKA,
          StandId.COSMOVISION,
          `Item ${id}`,
          `rooms/wixarika/cosmovision/${id}.webp`,
          order,
        ],
      });
    }

    // Malformed non-object POST body -> 400
    const badPost = createMockApiResponse();
    await handler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${adminToken}` },
        body: "not-a-json-object",
      },
      badPost.res,
    );
    expect(badPost.getStatus()).toBe(400);

    // Duplicate IDs in PATCH reorder -> 400
    const dupReorder = createMockApiResponse();
    await handler(
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          roomId: RoomId.WIXARIKA,
          standId: StandId.COSMOVISION,
          orderedIds: ["m-1", "m-1"],
        },
      },
      dupReorder.res,
    );
    expect(dupReorder.getStatus()).toBe(400);

    // Unknown ID in PATCH reorder -> 400
    const unknownReorder = createMockApiResponse();
    await handler(
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          roomId: RoomId.WIXARIKA,
          standId: StandId.COSMOVISION,
          orderedIds: ["m-1", "does-not-exist"],
        },
      },
      unknownReorder.res,
    );
    expect(unknownReorder.getStatus()).toBe(400);

    // Verify sort_order remained untouched
    const rows = await db.execute(
      "SELECT id, sort_order FROM room_media_items ORDER BY sort_order ASC",
    );
    expect(rows.rows.map((r) => [r.id, Number(r.sort_order)])).toEqual([
      ["m-1", 0],
      ["m-2", 1],
    ]);
  });

  it("completes SQLite deletion cleanly even when R2 deleteObject rejects", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    storage.deleteObject.mockRejectedValueOnce(new Error("R2 transient 503"));

    const handler = createAdminMediaHandler({
      resolveDb: () => db,
      resolveStorage: () => storage,
      resolvePublicBaseUrl: () => TEST_PUBLIC_BASE_URL,
      now: () => 1_700_000_000_000,
    });

    await db.execute({
      sql: `INSERT INTO room_media_items (
        id, room_id, stand_id, media_kind, title, media_key, mime_type, file_size_bytes, sort_order, created_at, updated_at
      ) VALUES ('m-del', 'WIXARIKA', 'HISTORIA', 'IMAGE_2D', 'Foto', 'rooms/wixarika/historia/m-del.webp', 'image/webp', 2048, 0, 1, 1)`,
      args: [],
    });

    const delRes = createMockApiResponse();
    await handler(
      {
        method: "DELETE",
        headers: { authorization: `Bearer ${adminToken}` },
        query: { id: "m-del" },
      },
      delRes.res,
    );

    expect(delRes.getStatus()).toBe(200);
    const remaining = await db.execute("SELECT id FROM room_media_items WHERE id = 'm-del'");
    expect(remaining.rows).toHaveLength(0);
    expect(consoleErrorSpy).toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  it("rejects invalid permission lists, self-deactivation, and last-admin lockout while clamping audit pagination", async () => {
    const usersHandler = createAdminUsersHandler({
      resolveDb: () => db,
      jwtSecret: TEST_JWT_SECRET,
    });
    const auditHandler = createAdminAuditLogsHandler({
      resolveDb: () => db,
      jwtSecret: TEST_JWT_SECRET,
    });

    // 1. Invalid permission array on POST -> 400
    const badPerms = createMockApiResponse();
    await usersHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          username: "nuevo_usuario",
          password: "ValidPassword2026!",
          permissions: ["nonexistent_perm"],
        },
      },
      badPerms.res,
    );
    expect(badPerms.getStatus()).toBe(400);

    // 2. Empty permission array on POST -> 400
    const emptyPerms = createMockApiResponse();
    await usersHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          username: "nuevo_usuario",
          password: "ValidPassword2026!",
          permissions: [],
        },
      },
      emptyPerms.res,
    );
    expect(emptyPerms.getStatus()).toBe(400);

    // 3. Self-deactivation on calling admin -> 409
    const selfDeactivate = createMockApiResponse();
    await usersHandler(
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${adminToken}` },
        body: { id: 1, isActive: false },
      },
      selfDeactivate.res,
    );
    expect([400, 409]).toContain(selfDeactivate.getStatus());

    // 4. Stripping 'users' from the sole active admin -> 409
    const stripUsers = createMockApiResponse();
    await usersHandler(
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${adminToken}` },
        body: { id: 1, permissions: ["telemetry", "media"] },
      },
      stripUsers.res,
    );
    expect([400, 409]).toContain(stripUsers.getStatus());

    // Verify root_admin is still active with 'users' permission
    const rootRow = await db.execute(
      "SELECT is_active, permissions_json FROM users_admin WHERE id = 1",
    );
    expect(Number(rootRow.rows[0].is_active)).toBe(1);
    expect(JSON.parse(String(rootRow.rows[0].permissions_json))).toContain("users");

    // 5. Audit pagination clamping on negative/oversized params
    const clampedAudit = createMockApiResponse();
    await auditHandler(
      {
        method: "GET",
        headers: { authorization: `Bearer ${adminToken}` },
        query: { page: "-5", pageSize: "99999" },
      },
      clampedAudit.res,
    );
    expect(clampedAudit.getStatus()).toBe(200);
    const pagination = clampedAudit.getBody().pagination as {
      page: number;
      pageSize: number;
    };
    expect(pagination.page).toBe(1);
    expect(pagination.pageSize).toBeLessThanOrEqual(100);
  });
});
