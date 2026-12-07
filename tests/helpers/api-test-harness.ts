import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { vi } from "vitest";
import { hashPassword } from "../../api/_auth";
import { MEDIA_STORAGE_LIMITS } from "../../api/_media-validation";
import type { MediaStorageProvider } from "../../api/_storage";
import {
  ROLE_DEFAULT_PERMISSIONS,
  type AdminPermission,
} from "../../src/shared/admin-permissions";

export const TEST_JWT_SECRET = "test-secret-minimum-32-bytes-long-for-hs256";
export const TEST_PUBLIC_BASE_URL = "https://pub-test-bucket.r2.dev";

export interface SeedAdminUserInput {
  id?: number;
  username: string;
  password?: string;
  passwordHash?: string;
  role: "admin" | "librarian";
  isActive?: 0 | 1;
  permissions?: readonly AdminPermission[];
}

export interface MockApiResponseHandle<TBody = Record<string, unknown>> {
  res: {
    setHeader: (name: string, value: string) => void;
    status: (code: number) => {
      json: (payload: unknown) => void;
      end: () => void;
    };
    end: () => void;
  };
  getStatus: () => number;
  getBody: () => TBody;
  getHeader: (name: string) => string | undefined;
}

export type MockStorageProvider = MediaStorageProvider & {
  deletedKeys: string[];
  createPresignedUpload: ReturnType<typeof vi.fn>;
  deleteObject: ReturnType<typeof vi.fn>;
};

export async function applyAllMigrations(client: Client): Promise<void> {
  await client.execute("PRAGMA foreign_keys = ON;");
  const migrationsDir = path.resolve(process.cwd(), "db/migrations");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
    await client.executeMultiple(sql);
  }
}

export async function createInMemoryMigratedDb(): Promise<Client> {
  const client = createClient({ url: ":memory:" });
  await applyAllMigrations(client);
  return client;
}

export async function seedTestAdminUser(
  client: Client,
  overrides: Partial<SeedAdminUserInput> = {},
): Promise<number> {
  const username = overrides.username ?? "curator";
  const role = overrides.role ?? "admin";
  const isActive = overrides.isActive ?? 1;
  const permissions = overrides.permissions ?? [...ROLE_DEFAULT_PERMISSIONS[role]];
  const passwordHash =
    overrides.password !== undefined
      ? await hashPassword(overrides.password)
      : (overrides.passwordHash ?? "hash");

  if (overrides.id !== undefined) {
    const res = await client.execute({
      sql: `INSERT INTO users_admin (id, username, password_hash, role, is_active, permissions_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
            RETURNING id`,
      args: [
        overrides.id,
        username,
        passwordHash,
        role,
        isActive,
        JSON.stringify(permissions),
      ],
    });
    return Number(res.rows[0].id);
  }

  const res = await client.execute({
    sql: `INSERT INTO users_admin (username, password_hash, role, is_active, permissions_json, updated_at)
          VALUES (?, ?, ?, ?, ?, datetime('now'))
          RETURNING id`,
    args: [
      username,
      passwordHash,
      role,
      isActive,
      JSON.stringify(permissions),
    ],
  });
  return Number(res.rows[0].id);
}

export function createMockApiResponse<
  TBody = Record<string, unknown>,
>(): MockApiResponseHandle<TBody> {
  let statusCode = 0;
  let body: unknown = null;
  const headers = new Map<string, string>();
  return {
    res: {
      setHeader: (name: string, value: string) => {
        headers.set(name.toLowerCase(), value);
      },
      status: (code: number) => {
        statusCode = code;
        return {
          json: (payload: unknown) => {
            body = payload;
          },
          end: () => {},
        };
      },
      end: () => {},
    },
    getStatus: () => statusCode,
    getBody: () => body as TBody,
    getHeader: (name: string) => headers.get(name.toLowerCase()),
  };
}

export function createMockStorageProvider(): MockStorageProvider {
  const deletedKeys: string[] = [];
  return {
    deletedKeys,
    getProviderId: () => "r2",
    createPresignedUpload: vi.fn(async (input: { objectKey: string; contentType: string; contentLength: number }) => ({
      key: input.objectKey,
      uploadUrl: `https://acct123.r2.cloudflarestorage.com/bucket/${input.objectKey}?X-Amz-Signature=deadbeef`,
      headers: {
        "Content-Type": input.contentType,
        "Content-Length": String(input.contentLength),
      },
      expiresInSeconds: MEDIA_STORAGE_LIMITS.PRESIGN_TTL_SECONDS,
    })),
    deleteObject: vi.fn(async (key: string) => {
      deletedKeys.push(key);
    }),
  };
}
