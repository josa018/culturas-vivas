import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authorizeAdminRequest,
  hashPassword,
  signAdminToken,
  verifyPassword,
} from "../../api/_auth";
import { ADMIN_AUDIT_ACTIONS, recordAuditLog } from "../../api/_audit";
import { createAdminLoginHandler } from "../../api/admin/login";
import { createAdminStatsHandler } from "../../api/admin/stats";
import {
  createAdminAuditLogsHandler,
  createAdminUsersHandler,
} from "../../api/admin/users";
import {
  ROLE_DEFAULT_PERMISSIONS,
  type AdminPermission,
} from "../../src/shared/admin-permissions";

const TEST_JWT_SECRET = "test-secret-minimum-32-bytes-long-for-hs256";

async function applyAllMigrations(client: Client): Promise<void> {
  await client.execute("PRAGMA foreign_keys = ON;");
  const migrationsDir = path.resolve(process.cwd(), "db/migrations");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
    await client.executeMultiple(sql);
  }
}

function createMockResponse() {
  let statusCode = 0;
  let body: unknown = null;
  const headers: Record<string, string> = {};
  return {
    res: {
      setHeader: (name: string, value: string) => {
        headers[name.toLowerCase()] = value;
      },
      status: (code: number) => {
        statusCode = code;
        return {
          json: (payload: unknown) => {
            body = payload;
          },
        };
      },
    },
    getStatus: () => statusCode,
    getBody: () => body as Record<string, unknown>,
    getHeader: (name: string) => headers[name.toLowerCase()],
  };
}

async function seedTestUser(
  db: Client,
  params: {
    username: string;
    password: string;
    role: "admin" | "librarian";
    isActive?: 0 | 1;
    permissions?: readonly AdminPermission[];
  },
): Promise<number> {
  const hash = await hashPassword(params.password);
  const perms =
    params.permissions ?? [...ROLE_DEFAULT_PERMISSIONS[params.role]];
  const res = await db.execute({
    sql: `INSERT INTO users_admin (username, password_hash, role, is_active, permissions_json, updated_at)
          VALUES (?, ?, ?, ?, ?, datetime('now'))
          RETURNING id`,
    args: [
      params.username,
      hash,
      params.role,
      params.isActive ?? 1,
      JSON.stringify(perms),
    ],
  });
  return Number(res.rows[0].id);
}

describe("Task 2.1: DB-backed Authorization & Login Audit", () => {
  let db: Client;

  beforeEach(async () => {
    db = createClient({ url: ":memory:" });
    await applyAllMigrations(db);
  });

  afterEach(() => {
    db.close();
  });

  it("POST /api/admin/login returns user id and permissions, updates last_login_at, and records LOGIN_SUCCESS without leaking secrets", async () => {
    const userId = await seedTestUser(db, {
      username: "director",
      password: "secure_password_123",
      role: "admin",
    });

    const loginHandler = createAdminLoginHandler({
      resolveDb: () => db,
      signToken: (u) => signAdminToken(u, TEST_JWT_SECRET),
    });

    const { res, getStatus, getBody } = createMockResponse();
    await loginHandler(
      {
        method: "POST",
        body: {
          username: "director",
          password: "secure_password_123",
        },
      },
      res,
    );

    expect(getStatus()).toBe(200);
    const payload = getBody();
    expect(typeof payload.token).toBe("string");
    expect(payload.user).toEqual({
      id: userId,
      username: "director",
      role: "admin",
      permissions: [...ROLE_DEFAULT_PERMISSIONS.admin],
    });

    const userRow = await db.execute({
      sql: "SELECT last_login_at FROM users_admin WHERE id = ?",
      args: [userId],
    });
    expect(typeof userRow.rows[0].last_login_at).toBe("string");
    expect(String(userRow.rows[0].last_login_at).length).toBeGreaterThan(0);

    const auditRows = await db.execute({
      sql: "SELECT actor_user_id, actor_username, action, target_type, target_id, details_json FROM admin_audit_logs",
      args: [],
    });
    expect(auditRows.rows).toHaveLength(1);
    expect(auditRows.rows[0]).toMatchObject({
      actor_user_id: userId,
      actor_username: "director",
      action: ADMIN_AUDIT_ACTIONS.LOGIN_SUCCESS,
      target_type: "admin_user",
      target_id: String(userId),
    });
    const rawAudit = JSON.stringify(auditRows.rows[0]);
    expect(rawAudit).not.toContain("secure_password_123");
    expect(rawAudit).not.toContain(String(payload.token));
  });

  it("POST /api/admin/login records LOGIN_FAILED without password on wrong password and rejects inactive user with 403", async () => {
    const inactiveId = await seedTestUser(db, {
      username: "suspended_librarian",
      password: "secret_password_99",
      role: "librarian",
      isActive: 0,
    });

    const loginHandler = createAdminLoginHandler({
      resolveDb: () => db,
      signToken: (u) => signAdminToken(u, TEST_JWT_SECRET),
    });

    const wrongAttempt = createMockResponse();
    await loginHandler(
      {
        method: "POST",
        body: {
          username: "suspended_librarian",
          password: "wrong_password_attempt",
        },
      },
      wrongAttempt.res,
    );
    expect(wrongAttempt.getStatus()).toBe(401);

    const inactiveAttempt = createMockResponse();
    await loginHandler(
      {
        method: "POST",
        body: {
          username: "suspended_librarian",
          password: "secret_password_99",
        },
      },
      inactiveAttempt.res,
    );
    expect(inactiveAttempt.getStatus()).toBe(403);

    const auditRows = await db.execute({
      sql: "SELECT actor_user_id, actor_username, action, details_json FROM admin_audit_logs ORDER BY id ASC",
      args: [],
    });
    expect(auditRows.rows).toHaveLength(2);
    expect(auditRows.rows[0].action).toBe(ADMIN_AUDIT_ACTIONS.LOGIN_FAILED);
    expect(auditRows.rows[1].action).toBe(ADMIN_AUDIT_ACTIONS.LOGIN_FAILED);
    expect(auditRows.rows[1].actor_user_id).toBe(inactiveId);
    const dumped = JSON.stringify(auditRows.rows);
    expect(dumped).not.toContain("wrong_password_attempt");
    expect(dumped).not.toContain("secret_password_99");
  });

  it("authorizeAdminRequest returns 401 on invalid JWT and 403 when inactive or lacking required permission in DB", async () => {
    const librarianId = await seedTestUser(db, {
      username: "curador",
      password: "curador_password_1",
      role: "librarian",
      permissions: ["telemetry", "media"],
    });
    const token = await signAdminToken(
      { id: librarianId, username: "curador", role: "librarian" },
      TEST_JWT_SECRET,
    );

    const invalidAuth = await authorizeAdminRequest({
      headers: { authorization: "Bearer not-a-jwt" },
      db,
      secretOverride: TEST_JWT_SECRET,
      requiredPermission: "telemetry",
    });
    expect(invalidAuth).toMatchObject({ ok: false, status: 401 });

    const allowedTelemetry = await authorizeAdminRequest({
      headers: { authorization: `Bearer ${token}` },
      db,
      secretOverride: TEST_JWT_SECRET,
      requiredPermission: "telemetry",
    });
    expect(allowedTelemetry.ok).toBe(true);
    if (allowedTelemetry.ok) {
      expect(allowedTelemetry.actor.id).toBe(librarianId);
      expect(allowedTelemetry.actor.permissions).toEqual(["telemetry", "media"]);
    }

    const forbiddenUsers = await authorizeAdminRequest({
      headers: { authorization: `Bearer ${token}` },
      db,
      secretOverride: TEST_JWT_SECRET,
      requiredPermission: "users",
    });
    expect(forbiddenUsers).toMatchObject({ ok: false, status: 403 });

    const forbiddenMedia = await authorizeAdminRequest({
      headers: { authorization: `Bearer ${token}` },
      db,
      secretOverride: TEST_JWT_SECRET,
      requiredPermission: "audio",
    });
    expect(forbiddenMedia).toMatchObject({ ok: false, status: 403 });

    await db.execute({
      sql: "UPDATE users_admin SET is_active = 0 WHERE id = ?",
      args: [librarianId],
    });
    const deactivatedAuth = await authorizeAdminRequest({
      headers: { authorization: `Bearer ${token}` },
      db,
      secretOverride: TEST_JWT_SECRET,
      requiredPermission: "telemetry",
    });
    expect(deactivatedAuth).toMatchObject({ ok: false, status: 403 });
  });
});

describe("Tasks 3.1 & 3.2: Admin Users CRUD & Audit Logs API", () => {
  let db: Client;

  beforeEach(async () => {
    db = createClient({ url: ":memory:" });
    await applyAllMigrations(db);
  });

  afterEach(() => {
    db.close();
  });

  it("GET/POST/PATCH /api/admin/users manages users, rejects non-users callers, and enforces anti-lockout guardrails", async () => {
    const adminId = await seedTestUser(db, {
      username: "root_admin",
      password: "root_password_123",
      role: "admin",
      permissions: [...ROLE_DEFAULT_PERMISSIONS.admin],
    });
    const librarianId = await seedTestUser(db, {
      username: "curador_media",
      password: "curator_password_123",
      role: "librarian",
      permissions: ["telemetry", "media"],
    });

    const adminToken = await signAdminToken(
      { id: adminId, username: "root_admin", role: "admin" },
      TEST_JWT_SECRET,
    );
    const librarianToken = await signAdminToken(
      { id: librarianId, username: "curador_media", role: "librarian" },
      TEST_JWT_SECRET,
    );

    const handler = createAdminUsersHandler({
      resolveDb: () => db,
      secretOverride: TEST_JWT_SECRET,
    });

    // Non-users caller -> 403
    const forbiddenList = createMockResponse();
    await handler(
      {
        method: "GET",
        headers: { authorization: `Bearer ${librarianToken}` },
      },
      forbiddenList.res,
    );
    expect(forbiddenList.getStatus()).toBe(403);

    // GET /api/admin/users lists sanitized user rows without password hashes
    const listRes = createMockResponse();
    await handler(
      {
        method: "GET",
        headers: { authorization: `Bearer ${adminToken}` },
      },
      listRes.res,
    );
    expect(listRes.getStatus()).toBe(200);
    expect(listRes.getHeader("cache-control")).toBe("no-store");
    const listedUsers = listRes.getBody().users as Array<Record<string, unknown>>;
    expect(listedUsers).toHaveLength(2);
    expect(JSON.stringify(listedUsers)).not.toContain("password_hash");
    expect(JSON.stringify(listedUsers)).not.toContain("passwordHash");

    // POST validation errors & creation
    const shortPassRes = createMockResponse();
    await handler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          username: "nuevo_mod",
          password: "123",
          role: "librarian",
          permissions: ["telemetry", "audio"],
        },
      },
      shortPassRes.res,
    );
    expect(shortPassRes.getStatus()).toBe(400);

    const createRes = createMockResponse();
    await handler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          username: "nuevo_mod",
          password: "mod_password_123",
          permissions: ["telemetry", "audio"],
        },
      },
      createRes.res,
    );
    expect(createRes.getStatus()).toBe(201);
    const createdUser = createRes.getBody().user as {
      id: number;
      username: string;
      role: string;
      permissions: string[];
      isActive: boolean;
    };
    expect(createdUser.username).toBe("nuevo_mod");
    expect(createdUser.role).toBe("librarian");
    expect(createdUser.permissions).toEqual(["telemetry", "audio"]);
    expect(createdUser.isActive).toBe(true);
    expect(JSON.stringify(createRes.getBody())).not.toContain("mod_password_123");

    // Duplicate username -> 409
    const dupRes = createMockResponse();
    await handler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          username: "nuevo_mod",
          password: "mod_password_999",
          role: "librarian",
          permissions: ["telemetry"],
        },
      },
      dupRes.res,
    );
    expect(dupRes.getStatus()).toBe(409);

    // Self-protection & last-users anti-lockout -> 409
    const selfDeactivate = createMockResponse();
    await handler(
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${adminToken}` },
        body: { id: adminId, isActive: false },
      },
      selfDeactivate.res,
    );
    expect(selfDeactivate.getStatus()).toBe(409);

    const selfStripUsers = createMockResponse();
    await handler(
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${adminToken}` },
        body: { id: adminId, permissions: ["telemetry", "media"] },
      },
      selfStripUsers.res,
    );
    expect(selfStripUsers.getStatus()).toBe(409);

    // Create second admin so admin1 can test removing users from admin2 vs last active
    const admin2Res = createMockResponse();
    await handler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          username: "second_admin",
          password: "second_password_123",
          role: "admin",
          permissions: [...ROLE_DEFAULT_PERMISSIONS.admin],
        },
      },
      admin2Res.res,
    );
    expect(admin2Res.getStatus()).toBe(201);
    const admin2Id = (admin2Res.getBody().user as { id: number }).id;

    // Update nuevo_mod permissions, reset password, and deactivate
    const patchPerms = createMockResponse();
    await handler(
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          id: createdUser.id,
          permissions: ["telemetry", "media", "audio"],
        },
      },
      patchPerms.res,
    );
    expect(patchPerms.getStatus()).toBe(200);
    expect((patchPerms.getBody().user as { permissions: string[] }).permissions).toEqual([
      "telemetry",
      "media",
      "audio",
    ]);

    const patchPassword = createMockResponse();
    await handler(
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          id: createdUser.id,
          password: "rotated_mod_password_456",
        },
      },
      patchPassword.res,
    );
    expect(patchPassword.getStatus()).toBe(200);
    const passCheck = await db.execute({
      sql: "SELECT password_hash FROM users_admin WHERE id = ?",
      args: [createdUser.id],
    });
    expect(
      await verifyPassword(
        "rotated_mod_password_456",
        String(passCheck.rows[0].password_hash),
      ),
    ).toBe(true);

    const patchStatus = createMockResponse();
    await handler(
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${adminToken}` },
        body: { id: createdUser.id, isActive: false },
      },
      patchStatus.res,
    );
    expect(patchStatus.getStatus()).toBe(200);
    expect((patchStatus.getBody().user as { isActive: boolean }).isActive).toBe(false);

    // Strip users from second_admin succeeds while root_admin remains active with users
    const stripSecondAdmin = createMockResponse();
    await handler(
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${adminToken}` },
        body: { id: admin2Id, permissions: ["telemetry"] },
      },
      stripSecondAdmin.res,
    );
    expect(stripSecondAdmin.getStatus()).toBe(200);

    // Verify audit actions captured without passwords
    const auditLogs = await db.execute({
      sql: "SELECT action, details_json FROM admin_audit_logs ORDER BY id ASC",
      args: [],
    });
    expect(auditLogs.rows.map((r) => String(r.action))).toEqual([
      ADMIN_AUDIT_ACTIONS.USER_CREATE,
      ADMIN_AUDIT_ACTIONS.USER_CREATE,
      ADMIN_AUDIT_ACTIONS.USER_PERMISSIONS_UPDATE,
      ADMIN_AUDIT_ACTIONS.USER_PASSWORD_RESET,
      ADMIN_AUDIT_ACTIONS.USER_STATUS_CHANGE,
      ADMIN_AUDIT_ACTIONS.USER_PERMISSIONS_UPDATE,
    ]);
    expect(JSON.stringify(auditLogs.rows)).not.toContain("rotated_mod_password_456");
  });

  it("PATCH rejects deactivating or stripping 'users' from the last active users-permitted admin even by another caller", async () => {
    const onlyAdminId = await seedTestUser(db, {
      username: "sole_user_mgr",
      password: "sole_password_123",
      role: "admin",
      permissions: ["users", "telemetry"],
    });
    const handler = createAdminUsersHandler({
      resolveDb: () => db,
      verifyToken: async () => ({
        id: 999,
        username: "external_actor",
        role: "admin",
      }),
    });

    const res = createMockResponse();
    await handler(
      {
        method: "PATCH",
        headers: {},
        body: { id: onlyAdminId, isActive: false },
      },
      res.res,
    );
    expect(res.getStatus()).toBe(409);
  });

  it("GET /api/admin/audit-logs requires 'users' permission, filters by actor and action, and paginates", async () => {
    const adminId = await seedTestUser(db, {
      username: "auditor_admin",
      password: "auditor_password_123",
      role: "admin",
    });
    const mediaUserId = await seedTestUser(db, {
      username: "curador_no_users",
      password: "curator_password_123",
      role: "librarian",
      permissions: ["media"],
    });
    const adminToken = await signAdminToken(
      { id: adminId, username: "auditor_admin", role: "admin" },
      TEST_JWT_SECRET,
    );
    const mediaToken = await signAdminToken(
      { id: mediaUserId, username: "curador_no_users", role: "librarian" },
      TEST_JWT_SECRET,
    );

    for (let i = 1; i <= 5; i += 1) {
      await db.execute({
        sql: `INSERT INTO admin_audit_logs (actor_user_id, actor_username, action, target_type, target_id, details_json)
              VALUES (?, ?, ?, 'media_item', ?, '{}')`,
        args: [
          i % 2 === 0 ? adminId : mediaUserId,
          i % 2 === 0 ? "auditor_admin" : "curador_no_users",
          i <= 3 ? ADMIN_AUDIT_ACTIONS.MEDIA_CREATE : ADMIN_AUDIT_ACTIONS.MEDIA_DELETE,
          `item-${i}`,
        ],
      });
    }

    const auditHandler = createAdminAuditLogsHandler({
      resolveDb: () => db,
      secretOverride: TEST_JWT_SECRET,
    });
    const usersHandler = createAdminUsersHandler({
      resolveDb: () => db,
      secretOverride: TEST_JWT_SECRET,
    });

    const forbidden = createMockResponse();
    await auditHandler(
      {
        method: "GET",
        headers: { authorization: `Bearer ${mediaToken}` },
      },
      forbidden.res,
    );
    expect(forbidden.getStatus()).toBe(403);

    const filtered = createMockResponse();
    await usersHandler(
      {
        method: "GET",
        url: "/api/admin/users?resource=audit-logs&actor=auditor_admin&action=MEDIA_DELETE&page=1&pageSize=2",
        headers: { authorization: `Bearer ${adminToken}` },
      },
      filtered.res,
    );
    expect(filtered.getStatus()).toBe(200);
    expect(filtered.getHeader("cache-control")).toBe("no-store");
    const body = filtered.getBody() as {
      logs: Array<{ actorUsername: string; action: string; targetId: string }>;
      pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
    };
    expect(body.logs).toHaveLength(1);
    expect(body.logs[0].actorUsername).toBe("auditor_admin");
    expect(body.logs[0].action).toBe(ADMIN_AUDIT_ACTIONS.MEDIA_DELETE);
    expect(body.pagination).toEqual({
      page: 1,
      pageSize: 2,
      totalItems: 1,
      totalPages: 1,
    });
  });

  it("handles DB failure during authorizeAdminRequest cleanly with HTTP 500 JSON", async () => {
    const token = await signAdminToken(
      { id: 1, username: "root", role: "admin" },
      TEST_JWT_SECRET,
    );
    const brokenDb = () => {
      throw new Error("ECONNREFUSED turso.io");
    };
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const usersHandler = createAdminUsersHandler({
        resolveDb: brokenDb,
        secretOverride: TEST_JWT_SECRET,
      });
      const usersRes = createMockResponse();
      await usersHandler(
        { method: "GET", headers: { authorization: `Bearer ${token}` } },
        usersRes.res,
      );
      expect(usersRes.getStatus()).toBe(500);
      expect(JSON.stringify(usersRes.getBody())).not.toContain("turso.io");

      const statsHandler = createAdminStatsHandler({
        resolveDb: brokenDb,
      });
      const prevSecret = process.env.ADMIN_JWT_SECRET;
      process.env.ADMIN_JWT_SECRET = TEST_JWT_SECRET;
      try {
        const statsRes = createMockResponse();
        await statsHandler(
          { method: "GET", headers: { authorization: `Bearer ${token}` } },
          statsRes.res,
        );
        expect(statsRes.getStatus()).toBe(500);
        expect(JSON.stringify(statsRes.getBody())).not.toContain("turso.io");
      } finally {
        if (prevSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
        else process.env.ADMIN_JWT_SECRET = prevSecret;
      }
    } finally {
      errSpy.mockRestore();
    }
  });

  it("enforces login rate limiting (429), 72-byte password cap, no-store headers, and token_version revocation on password reset", async () => {
    const adminId = await seedTestUser(db, {
      username: "boss_admin",
      password: "BossPassword123",
      role: "admin",
      permissions: [...ROLE_DEFAULT_PERMISSIONS.admin],
    });
    const curadorId = await seedTestUser(db, {
      username: "curador_rev",
      password: "CuradorPassword123",
      role: "librarian",
      permissions: ["telemetry", "media"],
    });

    const loginHandler = createAdminLoginHandler({
      resolveDb: () => db,
      signToken: (u) => signAdminToken(u, TEST_JWT_SECRET),
    });

    // 73-byte password rejected with 400
    const longPwRes = createMockResponse();
    await loginHandler(
      {
        method: "POST",
        body: { username: "curador_rev", password: "a".repeat(73) },
      },
      longPwRes.res,
    );
    expect(longPwRes.getStatus()).toBe(400);
    expect(longPwRes.getHeader("cache-control")).toBe("no-store");

    // Successful login returns no-store and valid token
    const okLogin = createMockResponse();
    await loginHandler(
      {
        method: "POST",
        body: { username: "curador_rev", password: "CuradorPassword123" },
      },
      okLogin.res,
    );
    expect(okLogin.getStatus()).toBe(200);
    expect(okLogin.getHeader("cache-control")).toBe("no-store");
    const oldToken = (okLogin.getBody() as { token: string }).token;

    // Reset password via PATCH /api/admin/users -> revokes oldToken
    const bossToken = await signAdminToken(
      { id: adminId, username: "boss_admin", role: "admin" },
      TEST_JWT_SECRET,
    );
    const usersHandler = createAdminUsersHandler({
      resolveDb: () => db,
      secretOverride: TEST_JWT_SECRET,
    });
    const resetRes = createMockResponse();
    await usersHandler(
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${bossToken}` },
        body: { id: curadorId, password: "NewCuradorPassword456" },
      },
      resetRes.res,
    );
    expect(resetRes.getStatus()).toBe(200);

    const authCheck = await authorizeAdminRequest({
      headers: { authorization: `Bearer ${oldToken}` },
      db,
      secretOverride: TEST_JWT_SECRET,
    });
    expect(authCheck.ok).toBe(false);
    if (!authCheck.ok) {
      expect(authCheck.status).toBe(401);
    }

    // Seed 10 recent LOGIN_FAILED rows -> 11th login returns 429
    for (let i = 0; i < 10; i += 1) {
      await db.execute({
        sql: `INSERT INTO admin_audit_logs (actor_user_id, actor_username, action, target_type, target_id, details_json)
              VALUES (?, 'curador_rev', 'LOGIN_FAILED', 'admin_user', ?, '{"reason":"invalid_password"}')`,
        args: [curadorId, String(curadorId)],
      });
    }
    const throttledRes = createMockResponse();
    await loginHandler(
      {
        method: "POST",
        body: { username: "curador_rev", password: "NewCuradorPassword456" },
      },
      throttledRes.res,
    );
    expect(throttledRes.getStatus()).toBe(429);
    expect(throttledRes.getHeader("cache-control")).toBe("no-store");
  });

  it("recursively strips nested sensitive audit keys and escapes SQL LIKE wildcards in actor filter", async () => {
    const adminId = await seedTestUser(db, {
      username: "100%_admin",
      password: "Password1234",
      role: "admin",
      permissions: [...ROLE_DEFAULT_PERMISSIONS.admin],
    });
    const adminToken = await signAdminToken(
      { id: adminId, username: "100%_admin", role: "admin" },
      TEST_JWT_SECRET,
    );

    await recordAuditLog({
      db,
      actorUserId: adminId,
      actorUsername: "100%_admin",
      action: ADMIN_AUDIT_ACTIONS.MEDIA_UPDATE,
      details: {
        note: "safe",
        nested: { token: "leaked-jwt", password: "secret", ok: true },
      },
    });
    await recordAuditLog({
      db,
      actorUserId: null,
      actorUsername: "1000Xadmin",
      action: ADMIN_AUDIT_ACTIONS.MEDIA_UPDATE,
      details: { note: "other" },
    });

    const usersHandler = createAdminUsersHandler({
      resolveDb: () => db,
      secretOverride: TEST_JWT_SECRET,
    });
    const res = createMockResponse();
    await usersHandler(
      {
        method: "GET",
        url: "/api/admin/users?resource=audit-logs&actor=100%25_admin",
        headers: { authorization: `Bearer ${adminToken}` },
      },
      res.res,
    );
    expect(res.getStatus()).toBe(200);
    const body = res.getBody() as {
      logs: Array<{ actorUsername: string; details: Record<string, unknown> }>;
    };
    expect(body.logs).toHaveLength(1);
    expect(body.logs[0].actorUsername).toBe("100%_admin");
    expect(body.logs[0].details).toEqual({
      note: "safe",
      nested: { ok: true },
    });
  });
});
