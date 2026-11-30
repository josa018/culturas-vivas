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

  it("throws a descriptive error when dbUrl is missing", async () => {
    await expect(
      runMigrations({ dbUrl: undefined, log: () => {} }),
    ).rejects.toThrow("Missing TURSO_DATABASE_URL");
  });
});
