import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildPrecacheAssetList,
  resolveApiHandlerFile,
} from "../../vite.config";

describe("Vite PWA precache manifest builder", () => {
  it("includes root, index.html, bundle assets, and public static files while deduplicating and excluding sw.js and precache-manifest.json", () => {
    const bundleFiles = [
      "index.html",
      "assets/index-abc.js",
      "assets/style-def.css",
      "assets/index-abc.js",
    ];
    const publicFiles = [
      "models/wixarika-artifact.glb",
      "manifest.webmanifest",
      "sw.js",
      "precache-manifest.json",
      "assets/icons/pwa/icon-192.png",
    ];

    const list = buildPrecacheAssetList(bundleFiles, publicFiles);

    expect(list).toContain("/");
    expect(list).toContain("/index.html");
    expect(list).toContain("/assets/index-abc.js");
    expect(list).toContain("/assets/style-def.css");
    expect(list).toContain("/models/wixarika-artifact.glb");
    expect(list).toContain("/manifest.webmanifest");
    expect(list).toContain("/assets/icons/pwa/icon-192.png");
    expect(list).not.toContain("/sw.js");
    expect(list).not.toContain("/precache-manifest.json");
    expect(new Set(list).size).toBe(list.length);
  });

  it("excludes source maps (.map) and non-runtime markdown documentation (.md) from precache manifest", () => {
    const bundleFiles = [
      "index.html",
      "assets/index-abc.js",
      "assets/index-abc.js.map",
      "assets/style-def.css",
      "assets/index-abc.js",
    ];
    const publicFiles = [
      "models/wixarika-artifact.glb",
      "manifest.webmanifest",
      "sw.js",
      "precache-manifest.json",
      "assets/audio/ambient/README.md",
      "assets/audio/sfx/README.md",
      "assets/icons/pwa/icon-192.png",
    ];

    const list = buildPrecacheAssetList(bundleFiles, publicFiles);

    expect(list).toEqual([
      "/",
      "/index.html",
      "/assets/index-abc.js",
      "/assets/style-def.css",
      "/models/wixarika-artifact.glb",
      "/manifest.webmanifest",
      "/assets/icons/pwa/icon-192.png",
    ]);
  });
});

describe("Vite local API handler resolver", () => {
  const apiRootDir = path.resolve(process.cwd(), "api");

  it("resolves valid API routes while blocking traversal, internal underscore modules, and non-API paths", () => {
    expect(resolveApiHandlerFile(apiRootDir, "/api/media")).toBe(
      path.resolve(apiRootDir, "media.ts"),
    );
    expect(resolveApiHandlerFile(apiRootDir, "/api/admin/login/")).toBe(
      path.resolve(apiRootDir, "admin/login.ts"),
    );
    expect(resolveApiHandlerFile(apiRootDir, "/api/_auth")).toBeNull();
    expect(resolveApiHandlerFile(apiRootDir, "/api/../package.json")).toBeNull();
    expect(resolveApiHandlerFile(apiRootDir, "/media")).toBeNull();
    expect(resolveApiHandlerFile(apiRootDir, "/api/does-not-exist")).toBeNull();
  });
});
