import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";

interface VercelRewriteRule {
  readonly source: string;
  readonly destination: string;
}

interface VercelHeaderEntry {
  readonly key: string;
  readonly value: string;
}

interface VercelHeaderRule {
  readonly source: string;
  readonly headers: readonly VercelHeaderEntry[];
}

interface VercelConfig {
  readonly $schema?: string;
  readonly rewrites?: readonly VercelRewriteRule[];
  readonly headers?: readonly VercelHeaderRule[];
}

const TEST_CONFIG = {
  VERCEL_CONFIG_FILE: "vercel.json",
  EXPECTED_AUDIT_LOGS_SOURCE: "/api/admin/audit-logs",
  EXPECTED_AUDIT_LOGS_DESTINATION: "/api/admin/users?resource=audit-logs",
  EXPECTED_API_SOURCE: "/api/:path*",
  EXPECTED_API_DESTINATION: "/api/:path*",
  EXPECTED_SPA_SOURCE: "/((?!api/).*)",
  EXPECTED_SPA_DESTINATION: "/index.html",
  SPA_PATHS: ["/admin", "/admin/", "/", "/survey", "/tutorial"],
  API_PATHS: [
    "/api/admin/audit-logs",
    "/api/admin/stats",
    "/api/session/start",
    "/api/session/ping",
    "/api/health",
  ],
} as const;

describe("Vercel SPA Routing Configuration", () => {
  const configPath = path.resolve(process.cwd(), TEST_CONFIG.VERCEL_CONFIG_FILE);

  it("verifies vercel.json structure and rules array", () => {
    expect(fs.existsSync(configPath)).toBe(true);

    const rawContent = fs.readFileSync(configPath, "utf-8");
    const parsed: VercelConfig = JSON.parse(rawContent);

    expect(Array.isArray(parsed.rewrites)).toBe(true);
    expect((parsed.rewrites ?? []).length).toBeGreaterThanOrEqual(3);

    const rewrites = parsed.rewrites!;
    const auditLogsIndex = rewrites.findIndex(
      (rule) => rule.source === TEST_CONFIG.EXPECTED_AUDIT_LOGS_SOURCE,
    );
    const apiRuleIndex = rewrites.findIndex(
      (rule) => rule.source === TEST_CONFIG.EXPECTED_API_SOURCE,
    );
    const spaRule = rewrites[rewrites.length - 1]!;

    expect(auditLogsIndex).toBeGreaterThanOrEqual(0);
    expect(apiRuleIndex).toBeGreaterThan(auditLogsIndex);
    expect(rewrites[auditLogsIndex]!.destination).toBe(
      TEST_CONFIG.EXPECTED_AUDIT_LOGS_DESTINATION,
    );
    expect(rewrites[apiRuleIndex]!.destination).toBe(
      TEST_CONFIG.EXPECTED_API_DESTINATION,
    );
    expect(spaRule.source).toBe(TEST_CONFIG.EXPECTED_SPA_SOURCE);
    expect(spaRule.destination).toBe(TEST_CONFIG.EXPECTED_SPA_DESTINATION);
  });

  it("matches SPA and API routes against rewrite pattern regex", () => {
    const rawContent = fs.readFileSync(configPath, "utf-8");
    const parsed: VercelConfig = JSON.parse(rawContent);
    const spaRule = parsed.rewrites!.find(
      (rule) => rule.source === TEST_CONFIG.EXPECTED_SPA_SOURCE,
    )!;
    const regex = new RegExp(`^${spaRule.source}$`);

    for (const spaPath of TEST_CONFIG.SPA_PATHS) {
      expect(regex.test(spaPath)).toBe(true);
    }

    for (const apiPath of TEST_CONFIG.API_PATHS) {
      expect(regex.test(apiPath)).toBe(false);
    }
  });

  it("declares HTTP security headers and no-cache rules for SW and PWA manifests", () => {
    const rawContent = fs.readFileSync(configPath, "utf-8");
    const parsed: VercelConfig = JSON.parse(rawContent);

    expect(Array.isArray(parsed.headers)).toBe(true);
    const rules = parsed.headers ?? [];

    const globalRule = rules.find((r) => r.source === "/(.*)");
    expect(globalRule).toBeDefined();
    const globalHeaderMap = new Map(
      (globalRule?.headers ?? []).map((h) => [h.key, h.value]),
    );
    expect(globalHeaderMap.get("X-Content-Type-Options")).toBe("nosniff");
    expect(globalHeaderMap.get("X-Frame-Options")).toBe("DENY");
    expect(globalHeaderMap.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(globalHeaderMap.get("Strict-Transport-Security")).toContain(
      "max-age=31536000",
    );
    expect(globalHeaderMap.get("Permissions-Policy")).toBeDefined();

    for (const noCachePath of [
      "/sw.js",
      "/precache-manifest.json",
      "/manifest.webmanifest",
    ]) {
      const rule = rules.find((r) => r.source === noCachePath);
      expect(rule).toBeDefined();
      const cacheControl = rule?.headers.find(
        (h) => h.key.toLowerCase() === "cache-control",
      )?.value;
      expect(cacheControl).toBe("no-cache, must-revalidate");
    }
  });
});
