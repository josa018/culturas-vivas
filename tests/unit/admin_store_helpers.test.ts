import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminAuthStore } from "../../src/admin/admin-auth-store";
import { AdminController } from "../../src/admin/admin-controller";
import { AdminDashboardStore } from "../../src/admin/admin-dashboard-store";
import { AdminHttpError, type AdminNetworkFetcher } from "../../src/admin/admin-http-client";
import {
  clampQuotaPercent,
  computeReorderedIds,
  formatAdminMegabytes,
  requireAdminAuthHeaders,
  resolveAdminApiError,
} from "../../src/admin/admin-store-helpers";
import { AdminAudioStore } from "../../src/admin/audio-store";
import { ADMIN_MEDIA_LIMITS, ADMIN_UI_TEXT } from "../../src/admin/constants";
import { AdminMediaStore } from "../../src/admin/media-store";
import {
  formatAuditDetails,
  formatMuseumTimestamp,
} from "../../src/admin/views/audit-logs-panel";
import {
  formatDuration,
  getFriendlyAudioFormatLabel,
} from "../../src/admin/views/playlist-track-card";
import type { StorageAdapter } from "../../src/navigation/index";

class InMemoryStorage implements StorageAdapter {
  private readonly store = new Map<string, string>();
  public getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  public setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  public removeItem(key: string): void {
    this.store.delete(key);
  }
}

describe("admin-store-helpers", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("requireAdminAuthHeaders returns Bearer header or triggers onUnauthorized when missing", () => {
    const onUnauthorized = vi.fn();

    expect(requireAdminAuthHeaders(() => null, onUnauthorized)).toBeNull();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    expect(requireAdminAuthHeaders(() => "tok-1", onUnauthorized)).toEqual({
      Authorization: "Bearer tok-1",
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("resolveAdminApiError flags 401 unauthorized and maps non-401 failures", () => {
    const onUnauthorized = vi.fn();

    const unauth = resolveAdminApiError(
      new AdminHttpError(401, "Unauthorized"),
      "Fallback",
      onUnauthorized,
    );
    expect(unauth).toEqual({ isUnauthorized: true, message: null });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    const serverErr = resolveAdminApiError(
      new AdminHttpError(500, "Boom"),
      "Fallback",
      onUnauthorized,
    );
    expect(serverErr.isUnauthorized).toBe(false);
    expect(serverErr.message).toBeTruthy();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("computeReorderedIds computes adjacent swaps and returns null when out of bounds", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];

    expect(computeReorderedIds(items, "b", "up")).toEqual(["b", "a", "c"]);
    expect(computeReorderedIds(items, "b", "down")).toEqual(["a", "c", "b"]);
    expect(computeReorderedIds(items, "a", "up")).toBeNull();
    expect(computeReorderedIds(items, "c", "down")).toBeNull();
    expect(computeReorderedIds(items, "missing", "up")).toBeNull();
  });

  it("formatAdminMegabytes and clampQuotaPercent compute exact values", () => {
    expect(formatAdminMegabytes(10_485_760)).toBe(10);
    expect(clampQuotaPercent(5_242_880, 10_485_760)).toBe(50);
    expect(clampQuotaPercent(150, 100)).toBe(100);
    expect(clampQuotaPercent(25, 0)).toBe(0);
    expect(clampQuotaPercent(-10, 100)).toBe(0);
  });

  it("AdminController.destroy() disposes mediaStore and audioStore feedback timers", async () => {
    vi.useFakeTimers();

    const fetcher: AdminNetworkFetcher = {
      get: vi.fn(async () => ({ items: [], portalCovers: [], tracks: [] })),
      post: vi.fn(async () => ({})),
      put: vi.fn(async () => ({})),
      delete: vi.fn(async () => ({ storageUsageBytes: 0, maxStorageBytes: 100 })),
    };

    const mediaStore = new AdminMediaStore({
      getToken: () => "tok-1",
      onUnauthorized: vi.fn(),
      fetcher,
    });
    const audioStore = new AdminAudioStore({
      getToken: () => "tok-1",
      onUnauthorized: vi.fn(),
      fetcher,
    });

    const mediaListener = vi.fn();
    const audioListener = vi.fn();
    mediaStore.subscribe(mediaListener);
    audioStore.subscribe(audioListener);

    await mediaStore.deleteItem("item-1");
    await audioStore.deleteTrack("track-1");
    expect(mediaStore.getState().successMessage).toBe(ADMIN_UI_TEXT.MEDIA_SUCCESS_DELETE);
    expect(audioStore.getState().successMessage).toBe(ADMIN_UI_TEXT.AUDIO_SUCCESS_DELETE);

    const mediaCallsBeforeDestroy = mediaListener.mock.calls.length;
    const audioCallsBeforeDestroy = audioListener.mock.calls.length;

    const root = document.createElement("div");
    document.body.appendChild(root);
    const authStore = new AdminAuthStore(new InMemoryStorage(), fetcher);
    const dashboardStore = new AdminDashboardStore({
      getToken: () => null,
      onUnauthorized: vi.fn(),
      fetcher,
    });

    const controller = new AdminController(
      root,
      authStore,
      dashboardStore,
      mediaStore,
      undefined,
      audioStore,
    );
    controller.destroy();

    vi.advanceTimersByTime(ADMIN_MEDIA_LIMITS.SUCCESS_AUTO_DISMISS_MS + 1000);
    expect(mediaListener).toHaveBeenCalledTimes(mediaCallsBeforeDestroy);
    expect(audioListener).toHaveBeenCalledTimes(audioCallsBeforeDestroy);
  });

  it("audit-logs-panel and playlist-track-card pure formatters produce centralized labels", () => {
    expect(formatMuseumTimestamp("2026-06-15 18:30:00")).toBe("15 jun 11:30");
    expect(
      formatAuditDetails({
        id: 1,
        actorUserId: 1,
        actorUsername: "admin",
        action: "LOGIN_FAILED",
        targetType: "admin_user",
        targetId: "1",
        details: { reason: "invalid_password", reorderCount: 3 },
        createdAt: "2026-06-15 18:30:00",
      }),
    ).toContain(ADMIN_UI_TEXT.AUDIT_FAILURE_REASONS.invalid_password);
    expect(
      formatAuditDetails({
        id: 2,
        actorUserId: 1,
        actorUsername: "admin",
        action: "MEDIA_UPDATE",
        targetType: "media_item",
        targetId: "m1",
        details: { reorderCount: 3 },
        createdAt: "2026-06-15 18:30:00",
      }),
    ).toBe("3 elementos");

    expect(formatDuration(95_000)).toBe("1:35");
    expect(formatDuration(0)).toBeNull();
    expect(formatDuration(null)).toBeNull();
    expect(getFriendlyAudioFormatLabel("audio/mp4")).toBe(ADMIN_UI_TEXT.AUDIO_FORMAT_M4A);
    expect(getFriendlyAudioFormatLabel("audio/mpeg")).toBe(ADMIN_UI_TEXT.AUDIO_FORMAT_MP3);
  });
});
