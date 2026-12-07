import { describe, expect, it } from "vitest";
import { buildPrecacheAssetList } from "../../vite.config";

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
});
