import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PWA_SHELL_TOKENS } from "../../src/pwa/constants";
import { registerPwaServiceWorker } from "../../src/pwa/register-sw";

describe("PWA shell metadata & ServiceWorkerRegistrar", () => {
  it("registers public/sw.js with root scope when supported and returns null gracefully when unsupported", async () => {
    const registration = { scope: "/" };
    const register = vi.fn().mockResolvedValue(registration);

    const result = await registerPwaServiceWorker({ register });
    expect(register).toHaveBeenCalledWith(
      PWA_SHELL_TOKENS.SERVICE_WORKER_PATH,
      { scope: PWA_SHELL_TOKENS.SERVICE_WORKER_SCOPE },
    );
    expect(result).toBe(registration);

    const unsupported = await registerPwaServiceWorker(undefined);
    expect(unsupported).toBeNull();

    const failing = await registerPwaServiceWorker({
      register: vi.fn().mockRejectedValue(new Error("SW blocked")),
    });
    expect(failing).toBeNull();
  });

  it("ships valid standalone manifest.webmanifest, PNG icons, base sw.js, and iOS standalone meta tags in index.html", () => {
    const rootDir = process.cwd();
    const manifestPath = path.resolve(rootDir, "public/manifest.webmanifest");
    expect(fs.existsSync(manifestPath)).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
      display: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string; purpose?: string }>;
    };
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe(PWA_SHELL_TOKENS.THEME_COLOR);
    expect(manifest.background_color).toBe(PWA_SHELL_TOKENS.THEME_COLOR);
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
    for (const icon of manifest.icons) {
      expect(
        fs.existsSync(
          path.resolve(rootDir, "public", icon.src.replace(/^\//, "")),
        ),
      ).toBe(true);
    }

    expect(
      fs.existsSync(
        path.resolve(rootDir, "public/assets/icons/pwa/apple-touch-icon.png"),
      ),
    ).toBe(true);
    expect(fs.existsSync(path.resolve(rootDir, "src/pwa/sw.ts"))).toBe(true);
    expect(fs.existsSync(path.resolve(rootDir, "public/sw.js"))).toBe(false);

    const indexHtml = fs.readFileSync(
      path.resolve(rootDir, "index.html"),
      "utf8",
    );
    expect(indexHtml).toContain('rel="manifest"');
    expect(indexHtml).toContain('href="/manifest.webmanifest"');
    expect(indexHtml).toContain('rel="apple-touch-icon"');
    expect(indexHtml).toContain('name="apple-mobile-web-app-capable"');
    expect(indexHtml).toContain('name="theme-color"');
  });
});
