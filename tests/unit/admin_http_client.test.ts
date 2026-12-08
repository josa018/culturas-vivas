import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mapAdminErrorMessage } from "../../src/admin/admin-error-mapper";
import { AdminFeedbackTimer } from "../../src/admin/admin-feedback-timer";
import {
  AdminHttpError,
  createDefaultAdminFetcher,
  type BinaryUploadProgress,
} from "../../src/admin/admin-http-client";
import { ADMIN_HTTP_ERROR_TEXT } from "../../src/admin/constants";

type ListenerMap = Record<string, Array<(event?: unknown) => void>>;

class MockXMLHttpRequest {
  public static lastInstance: MockXMLHttpRequest | null = null;
  public method = "";
  public url = "";
  public headers: Record<string, string> = {};
  public sentBody: unknown = null;
  public status = 200;
  private readonly listeners: ListenerMap = {};
  private readonly uploadListeners: ListenerMap = {};

  public readonly upload = {
    addEventListener: (event: string, cb: (evt?: unknown) => void) => {
      this.uploadListeners[event] = this.uploadListeners[event] ?? [];
      this.uploadListeners[event].push(cb);
    },
  };

  constructor() {
    MockXMLHttpRequest.lastInstance = this;
  }

  public open(method: string, url: string): void {
    this.method = method;
    this.url = url;
  }

  public setRequestHeader(key: string, value: string): void {
    this.headers[key] = value;
  }

  public addEventListener(event: string, cb: (evt?: unknown) => void): void {
    this.listeners[event] = this.listeners[event] ?? [];
    this.listeners[event].push(cb);
  }

  public send(body: unknown): void {
    this.sentBody = body;
  }

  public emitUploadProgress(loaded: number, total: number, lengthComputable = true): void {
    for (const cb of this.uploadListeners.progress ?? []) {
      cb({ loaded, total, lengthComputable });
    }
  }

  public emitEvent(event: "load" | "error" | "abort"): void {
    for (const cb of this.listeners[event] ?? []) {
      cb();
    }
  }
}

describe("createDefaultAdminFetcher & AdminHttpError", () => {
  afterEach(() => {
    MockXMLHttpRequest.lastInstance = null;
  });

  it("sends JSON GET/POST/PATCH/PUT/DELETE with cache: no-store and throws AdminHttpError on non-2xx", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
      }
      return new Response(JSON.stringify({ ok: true, method: init?.method }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const fetcher = createDefaultAdminFetcher();
    const auth = { Authorization: "Bearer tok" };

    expect(await fetcher.get("/api/admin/users", auth)).toEqual({ ok: true, method: "GET" });
    expect(await fetcher.post("/api/admin/users", { username: "a" }, auth)).toEqual({
      ok: true,
      method: "POST",
    });
    expect(await fetcher.patch("/api/admin/users", { id: 1 }, auth)).toEqual({
      ok: true,
      method: "PATCH",
    });
    expect(await fetcher.put("/api/admin/media", { orderedIds: ["1"] }, auth)).toEqual({
      ok: true,
      method: "PUT",
    });

    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.cache).toBe("no-store");
    }
    expect(fetchMock.mock.calls[1][1]?.body).toBe(JSON.stringify({ username: "a" }));

    await expect(fetcher.delete("/api/admin/media?id=1", auth)).rejects.toMatchObject({
      name: "AdminHttpError",
      status: 403,
    });
  });

  it("uploads binary blobs via XMLHttpRequest with clamped progress and handles load/error/abort", async () => {
    vi.stubGlobal("XMLHttpRequest", MockXMLHttpRequest);
    const fetcher = createDefaultAdminFetcher();
    const blob = new Blob(["demo-bytes"], { type: "image/webp" });

    // 1. Success with progress events (clamped 0..100 and ignoring non-computable)
    const progressEvents: BinaryUploadProgress[] = [];
    const okPromise = fetcher.putBinary(
      "https://r2.example/upload",
      blob,
      { "Content-Type": "image/webp" },
      (p) => progressEvents.push(p),
    );
    const xhr1 = MockXMLHttpRequest.lastInstance!;
    expect(xhr1.method).toBe("PUT");
    expect(xhr1.headers["Content-Type"]).toBe("image/webp");
    xhr1.emitUploadProgress(50, 100, false); // ignored
    xhr1.emitUploadProgress(50, 100, true);
    xhr1.emitUploadProgress(150, 100, true); // clamped to 100
    xhr1.status = 200;
    xhr1.emitEvent("load");
    await okPromise;
    expect(progressEvents).toEqual([
      { loaded: 50, total: 100, percent: 50 },
      { loaded: 150, total: 100, percent: 100 },
    ]);

    // 2. Non-2xx status rejects with AdminHttpError
    const forbiddenPromise = fetcher.putBinary("https://r2.example/upload", blob);
    const xhr2 = MockXMLHttpRequest.lastInstance!;
    xhr2.status = 403;
    xhr2.emitEvent("load");
    await expect(forbiddenPromise).rejects.toMatchObject({
      name: "AdminHttpError",
      status: 403,
    });

    // 3. Network error and abort reject with status 0 AdminHttpError
    const errPromise = fetcher.putBinary("https://r2.example/upload", blob);
    MockXMLHttpRequest.lastInstance!.emitEvent("error");
    await expect(errPromise).rejects.toMatchObject({
      name: "AdminHttpError",
      status: 0,
      message: "Binary PUT network error",
    });

    const abortPromise = fetcher.putBinary("https://r2.example/upload", blob);
    MockXMLHttpRequest.lastInstance!.emitEvent("abort");
    await expect(abortPromise).rejects.toMatchObject({
      name: "AdminHttpError",
      status: 0,
      message: "Binary PUT aborted",
    });
  });

  it("falls back to fetch for putBinary when XMLHttpRequest is unavailable", async () => {
    vi.stubGlobal("XMLHttpRequest", undefined);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    const fetcher = createDefaultAdminFetcher();
    const blob = new Blob(["audio"], { type: "audio/mp4" });

    await fetcher.putBinary("https://r2.example/track.m4a", blob, {
      "Content-Type": "audio/mp4",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://r2.example/track.m4a",
      expect.objectContaining({ method: "PUT", body: blob }),
    );

    await expect(fetcher.putBinary("https://r2.example/track.m4a", blob)).rejects.toMatchObject({
      name: "AdminHttpError",
      status: 500,
    });
  });
});

describe("AdminFeedbackTimer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("fires once after delay, resets when rescheduled, and cancels cleanly on clear()", () => {
    const onExpire = vi.fn();
    const timer = new AdminFeedbackTimer(1000, onExpire);

    timer.schedule();
    vi.advanceTimersByTime(600);
    expect(onExpire).not.toHaveBeenCalled();

    // Reschedule resets countdown
    timer.schedule();
    vi.advanceTimersByTime(600);
    expect(onExpire).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(onExpire).toHaveBeenCalledTimes(1);

    // Clear cancels pending execution
    timer.schedule();
    timer.clear();
    vi.advanceTimersByTime(2000);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });
});

describe("mapAdminErrorMessage", () => {
  const FALLBACK = "Error genérico de prueba";

  it("maps HTTP status codes, network TypeErrors, technical Error strings, and fallbacks", () => {
    expect(mapAdminErrorMessage(new AdminHttpError(400, "bad"), FALLBACK)).toBe(
      ADMIN_HTTP_ERROR_TEXT.BAD_REQUEST,
    );
    expect(mapAdminErrorMessage(new AdminHttpError(401, "unauth"), FALLBACK)).toBe(
      ADMIN_HTTP_ERROR_TEXT.FORBIDDEN,
    );
    expect(mapAdminErrorMessage(new AdminHttpError(403, "forbid"), FALLBACK)).toBe(
      ADMIN_HTTP_ERROR_TEXT.FORBIDDEN,
    );
    expect(mapAdminErrorMessage(new AdminHttpError(404, "missing"), FALLBACK)).toBe(
      ADMIN_HTTP_ERROR_TEXT.NOT_FOUND,
    );
    expect(mapAdminErrorMessage(new AdminHttpError(409, "dup"), FALLBACK)).toBe(
      ADMIN_HTTP_ERROR_TEXT.CONFLICT,
    );
    expect(mapAdminErrorMessage(new AdminHttpError(413, "big"), FALLBACK)).toBe(
      ADMIN_HTTP_ERROR_TEXT.PAYLOAD_TOO_LARGE,
    );
    expect(mapAdminErrorMessage(new AdminHttpError(503, "down"), FALLBACK)).toBe(
      ADMIN_HTTP_ERROR_TEXT.SERVER_ERROR,
    );
    expect(mapAdminErrorMessage(new AdminHttpError(418, "teapot"), FALLBACK)).toBe(FALLBACK);

    expect(mapAdminErrorMessage(new TypeError("Failed to fetch"), FALLBACK)).toBe(
      ADMIN_HTTP_ERROR_TEXT.NETWORK_ERROR,
    );
    expect(mapAdminErrorMessage(new Error("HTTP 500 from /api/admin/users"), FALLBACK)).toBe(
      FALLBACK,
    );
    expect(mapAdminErrorMessage(new Error("Mensaje amigable del formulario"), FALLBACK)).toBe(
      "Mensaje amigable del formulario",
    );
    expect(mapAdminErrorMessage("unknown-primitive", FALLBACK)).toBe(FALLBACK);
  });
});
