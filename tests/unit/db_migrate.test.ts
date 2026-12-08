import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
// @ts-expect-error ESM utility script without generated .d.ts
import { runMigrations } from "../../scripts/db-migrate.mjs";

describe("scripts/db-migrate.mjs", () => {
  let tmpDir: string;
  let dbUrl: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cv-migrate-test-"));
    dbUrl = pathToFileURL(path.join(tmpDir, "test.db")).href;
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 50,
      });
    } catch {
      // Windows @libsql/client native handle may linger until process exit
    }
  });

  it("reports pending migrations in dry-run without mutating the database", async () => {
    const logs: string[] = [];
    const dryResult = await runMigrations({
      dbUrl,
      dryRun: true,
      log: (msg: string) => logs.push(msg),
    });

    expect(dryResult.appliedCount).toBe(0);
    expect(dryResult.tables).toEqual([]);
    expect(dryResult.pending).toContain(
      "005_align_surveys_single_question.sql",
    );
    expect(logs.some((line) => line.includes("DRY RUN"))).toBe(true);
  });

  it("applies all migrations once and skips already-applied files on re-run", async () => {
    const firstLogs: string[] = [];
    const first = await runMigrations({
      dbUrl,
      log: (msg: string) => firstLogs.push(msg),
    });

    expect(first.appliedCount).toBeGreaterThanOrEqual(8);
    expect(first.skippedCount).toBe(0);
    expect(first.tables).toContain("_migrations");
    expect(first.tables).toContain("visitor_sessions");
    expect(first.tables).toContain("surveys");
    expect(first.tables).toContain("room_media_items");
    expect(first.tables).toContain("room_audio_tracks");
    expect(first.tables).toContain("room_playlist_settings");
    expect(first.tables).toContain("room_portal_covers");

    const checkClient = createClient({ url: dbUrl });
    try {
      const idxResult = await checkClient.execute({
        sql: "SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?",
        args: ["idx_room_audio_room_order"],
      });
      expect(idxResult.rows).toHaveLength(1);

      await checkClient.execute({
        sql: `INSERT INTO room_audio_tracks (
          id, room_id, title, artist_credit, license_note, storage_provider, media_key,
          mime_type, file_size_bytes, duration_ms, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'r2', ?, ?, ?, ?, 0, 1000, 1000)`,
        args: [
          "track-1",
          "LOBBY",
          "Entrada",
          "Ensamble",
          "CC0",
          "audio/lobby/track-1.m4a",
          "audio/mp4",
          1024,
          120000,
        ],
      });

      await expect(
        checkClient.execute({
          sql: `INSERT INTO room_audio_tracks (
            id, room_id, title, artist_credit, license_note, storage_provider, media_key,
            mime_type, file_size_bytes, sort_order, created_at, updated_at
          ) VALUES ('bad', 'LOBBY', 'Bad', '', '', 'r2', 'audio/lobby/bad.ogg', 'audio/ogg', 100, 0, 1, 1)`,
          args: [],
        }),
      ).rejects.toThrow();

      await checkClient.execute({
        sql: `INSERT INTO room_playlist_settings (room_id, playback_mode, updated_at)
              VALUES ('LOBBY', 'SHUFFLE', 1000)`,
        args: [],
      });

      await expect(
        checkClient.execute({
          sql: `INSERT INTO room_playlist_settings (room_id, playback_mode, updated_at)
                VALUES ('WIXARIKA', 'RANDOM', 1000)`,
          args: [],
        }),
      ).rejects.toThrow();

      await checkClient.execute({
        sql: `INSERT INTO room_portal_covers (
          room_id, storage_provider, image_key, mime_type, file_size_bytes, width, height, updated_at
        ) VALUES ('WIXARIKA', 'r2', 'portals/wixarika/cover.webp', 'image/webp', 120000, 720, 1476, 1000)`,
        args: [],
      });

      await expect(
        checkClient.execute({
          sql: `INSERT INTO room_portal_covers (
            room_id, storage_provider, image_key, mime_type, file_size_bytes, updated_at
          ) VALUES ('NAAYERI', 'r2', 'portals/naayeri/bad.webp', 'image/webp', 0, 1000)`,
          args: [],
        }),
      ).rejects.toThrow();

      await checkClient.execute({
        sql: `INSERT INTO users_admin (username, password_hash, role)
              VALUES ('post_librarian', 'hash_l', 'librarian')`,
        args: [],
      });
      const seededUsers = await checkClient.execute({
        sql: "SELECT id, username, role, is_active, permissions_json FROM users_admin WHERE username = 'post_librarian'",
        args: [],
      });
      expect(seededUsers.rows).toHaveLength(1);
      expect(seededUsers.rows[0].is_active).toBe(1);
      expect(JSON.parse(String(seededUsers.rows[0].permissions_json))).toEqual([
        "telemetry",
        "media",
        "audio",
      ]);

      await expect(
        checkClient.execute({
          sql: `INSERT INTO users_admin (username, password_hash, role, is_active)
                VALUES ('invalid_state', 'hash_x', 'librarian', 2)`,
          args: [],
        }),
      ).rejects.toThrow();

      await checkClient.execute({
        sql: `INSERT INTO admin_audit_logs (actor_user_id, actor_username, action, target_type, target_id, details_json)
              VALUES (?, 'post_librarian', 'USER_CREATE', 'admin_user', '2', '{"role":"librarian"}')`,
        args: [seededUsers.rows[0].id],
      });
      const auditIdxRes = await checkClient.execute({
        sql: "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'admin_audit_logs'",
        args: [],
      });
      const auditIdxNames = auditIdxRes.rows.map((r) => String(r.name));
      expect(auditIdxNames).toContain("idx_admin_audit_created");
      expect(auditIdxNames).toContain("idx_admin_audit_actor");
    } finally {
      checkClient.close();
    }

    const secondLogs: string[] = [];
    const second = await runMigrations({
      dbUrl,
      log: (msg: string) => secondLogs.push(msg),
    });

    expect(second.appliedCount).toBe(0);
    expect(second.skippedCount).toBe(first.appliedCount);
    expect(secondLogs.some((line) => line.includes("(already applied)"))).toBe(
      true,
    );

    const dryAfter = await runMigrations({
      dbUrl,
      dryRun: true,
      log: () => {},
    });
    expect(dryAfter.pending).toEqual([]);
  });

  it("backfills permissions_json and active flags for pre-existing users in 010 migration", async () => {
    const backfillUrl = pathToFileURL(path.join(tmpDir, "backfill.db")).href;
    const client = createClient({ url: backfillUrl });
    try {
      const m001 = fs.readFileSync(
        path.resolve(process.cwd(), "db/migrations/001_users_admin.sql"),
        "utf8",
      );
      const m010 = fs.readFileSync(
        path.resolve(
          process.cwd(),
          "db/migrations/010_admin_users_permissions_and_audit.sql",
        ),
        "utf8",
      );
      await client.executeMultiple(m001);
      await client.execute({
        sql: `INSERT INTO users_admin (username, password_hash, role)
              VALUES ('legacy_admin', 'hash_a', 'admin'),
                     ('legacy_librarian', 'hash_l', 'librarian')`,
        args: [],
      });
      await client.executeMultiple(m010);

      const res = await client.execute({
        sql: "SELECT username, role, is_active, permissions_json, updated_at FROM users_admin ORDER BY username ASC",
        args: [],
      });
      expect(res.rows).toHaveLength(2);
      expect(res.rows[0].is_active).toBe(1);
      expect(JSON.parse(String(res.rows[0].permissions_json))).toEqual([
        "telemetry",
        "media",
        "audio",
        "users",
      ]);
      expect(String(res.rows[0].updated_at).length).toBeGreaterThan(0);

      expect(res.rows[1].is_active).toBe(1);
      expect(JSON.parse(String(res.rows[1].permissions_json))).toEqual([
        "telemetry",
        "media",
        "audio",
      ]);
    } finally {
      client.close();
    }
  });

  it("throws a descriptive error when dbUrl is missing", async () => {
    await expect(
      runMigrations({ dbUrl: undefined, log: () => {} }),
    ).rejects.toThrow("Missing TURSO_DATABASE_URL");
  });

  it("applies 011 migration: adds token_version, drops orphan sessions, enforces unique R2 keys, and adds audit indexes", async () => {
    const result = await runMigrations({ dbUrl, log: () => {} });
    expect(result.tables).not.toContain("sessions");

    const client = createClient({ url: dbUrl });
    try {
      await client.execute({
        sql: `INSERT INTO users_admin (username, password_hash, role) VALUES ('v_admin', 'hash', 'admin')`,
        args: [],
      });
      const userRes = await client.execute(
        "SELECT token_version FROM users_admin WHERE username = 'v_admin'",
      );
      expect(userRes.rows[0].token_version).toBe(1);

      const redundantIdx = await client.execute(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_access_logs_session_uuid'",
      );
      expect(redundantIdx.rows).toHaveLength(0);

      const auditIdx = await client.execute(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name IN ('idx_admin_audit_action_created', 'idx_admin_audit_id_desc')",
      );
      expect(auditIdx.rows).toHaveLength(2);

      // Unique media_key enforcement
      await client.execute({
        sql: `INSERT INTO room_media_items (id, room_id, stand_id, media_kind, title, creator_name, description, storage_provider, media_key, poster_key, mime_type, file_size_bytes, sort_order, created_at, updated_at)
              VALUES ('m1', 'WIXARIKA', 'arte', 'IMAGE_2D', 'A', '', '', 'r2', 'rooms/wixarika/arte/dup.webp', NULL, 'image/webp', 100, 0, 1, 1)`,
        args: [],
      });
      await expect(
        client.execute({
          sql: `INSERT INTO room_media_items (id, room_id, stand_id, media_kind, title, creator_name, description, storage_provider, media_key, poster_key, mime_type, file_size_bytes, sort_order, created_at, updated_at)
                VALUES ('m2', 'WIXARIKA', 'arte', 'IMAGE_2D', 'B', '', '', 'r2', 'rooms/wixarika/arte/dup.webp', NULL, 'image/webp', 100, 1, 1, 1)`,
          args: [],
        }),
      ).rejects.toThrow();
    } finally {
      client.close();
    }
  });

  it("rolls back a failing migration atomically without recording it in _migrations", async () => {
    const customDir = fs.mkdtempSync(path.join(os.tmpdir(), "cv-mig-atomic-"));
    try {
      fs.writeFileSync(
        path.join(customDir, "001_broken.sql"),
        "CREATE TABLE partial_table (id INTEGER PRIMARY KEY);\nINSERT INTO nonexistent_table VALUES (1);\n",
        "utf8",
      );

      await expect(
        runMigrations({ dbUrl, migrationsDir: customDir, log: () => {} }),
      ).rejects.toThrow();

      const client = createClient({ url: dbUrl });
      try {
        const tbl = await client.execute(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'partial_table'",
        );
        expect(tbl.rows).toHaveLength(0);

        const mig = await client.execute(
          "SELECT name FROM _migrations WHERE name = '001_broken.sql'",
        );
        expect(mig.rows).toHaveLength(0);
      } finally {
        client.close();
      }
    } finally {
      fs.rmSync(customDir, { recursive: true, force: true });
    }
  });
});
