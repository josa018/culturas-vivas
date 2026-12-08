import { describe, it, expect, vi } from "vitest";

describe("Vitest global network isolation guard", () => {
  it("rejects unmocked fetch calls immediately with a deterministic error referencing the URL", async () => {
    await expect(fetch("/api/media")).rejects.toThrow(/Unmocked fetch blocked in test:.*\/api\/media/);
  });

  it("allows per-test fetch stubs and restores the default guard afterwards", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );

    const response = await fetch("/api/media");
    expect(response.status).toBe(200);
    sessionStorage.setItem("cv_test_leak_key", "leaked");
    localStorage.setItem("cv_test_leak_key", "leaked");
  });

  it("clears browser storage and unstubs globals between tests", async () => {
    expect(sessionStorage.getItem("cv_test_leak_key")).toBeNull();
    expect(localStorage.getItem("cv_test_leak_key")).toBeNull();
    await expect(fetch("/api/session/access")).rejects.toThrow(
      /Unmocked fetch blocked in test:.*\/api\/session\/access/,
    );
  });
});
