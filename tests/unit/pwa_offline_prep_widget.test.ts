import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  OFFLINE_SYNC_STATUS,
  type OfflineSyncListener,
  type OfflineSyncSnapshot,
} from "../../src/pwa/offline-media-sync";
import {
  createOfflinePrepPanel,
  type OfflinePrepControllerPort,
} from "../../src/pwa/offline-prep-widget";
import { UI_TEXT } from "../../src/screens/constants";
import { ExperienceScreenView } from "../../src/screens/screen-experience";

function createSpyController(
  initial: Partial<OfflineSyncSnapshot> = {},
): OfflinePrepControllerPort & {
  emit: (next: Partial<OfflineSyncSnapshot>) => void;
} {
  let snapshot: OfflineSyncSnapshot = {
    status: OFFLINE_SYNC_STATUS.IDLE,
    completed: 0,
    total: 0,
    failed: 0,
    quotaExceeded: false,
    persisted: null,
    usageBytes: null,
    quotaBytes: null,
    lastSyncedAtMs: null,
    ...initial,
  };
  const listeners = new Set<OfflineSyncListener>();

  return {
    getSnapshot: vi.fn(() => snapshot),
    subscribe: vi.fn((listener: OfflineSyncListener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }),
    syncAll: vi.fn(async () => snapshot),
    cancel: vi.fn(),
    clearMediaCache: vi.fn(async () => undefined),
    emit(next: Partial<OfflineSyncSnapshot>) {
      snapshot = { ...snapshot, ...next };
      for (const listener of listeners) {
        listener(snapshot);
      }
    },
  };
}

describe("Offline preparation panel widget & Settings modal integration", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("renders offline controls without auto-syncing, dispatches start/cancel/clear clicks, and reflects controller snapshots", () => {
    const controller = createSpyController();
    const { panelEl, dispose } = createOfflinePrepPanel(controller);
    document.body.appendChild(panelEl);

    expect(panelEl.getAttribute("data-offline-prep")).toBe("true");
    expect(controller.syncAll).not.toHaveBeenCalled();

    const startBtn = panelEl.querySelector<HTMLButtonElement>(
      '[data-action="offline-sync-start"]',
    );
    const cancelBtn = panelEl.querySelector<HTMLButtonElement>(
      '[data-action="offline-sync-cancel"]',
    );
    const clearBtn = panelEl.querySelector<HTMLButtonElement>(
      '[data-action="offline-sync-clear"]',
    );
    const statusEl = panelEl.querySelector<HTMLElement>(
      '[data-offline-status="true"]',
    );

    expect(startBtn).not.toBeNull();
    expect(cancelBtn).not.toBeNull();
    expect(clearBtn).not.toBeNull();
    expect(statusEl).not.toBeNull();

    startBtn!.click();
    expect(controller.syncAll).toHaveBeenCalledTimes(1);

    controller.emit({
      status: OFFLINE_SYNC_STATUS.SYNCING,
      completed: 2,
      total: 5,
    });
    expect(statusEl!.textContent).toContain("2/5");
    expect(cancelBtn!.hidden).toBe(false);

    cancelBtn!.click();
    expect(controller.cancel).toHaveBeenCalledTimes(1);

    controller.emit({
      status: OFFLINE_SYNC_STATUS.COMPLETED,
      completed: 5,
      total: 5,
    });
    expect(statusEl!.textContent).toContain(
      UI_TEXT.SETTINGS_OFFLINE_STATUS_READY,
    );

    controller.emit({
      status: OFFLINE_SYNC_STATUS.ERROR,
      quotaExceeded: true,
    });
    expect(statusEl!.textContent).toContain(
      UI_TEXT.SETTINGS_OFFLINE_STATUS_QUOTA,
    );

    clearBtn!.click();
    expect(controller.clearMediaCache).toHaveBeenCalledTimes(1);

    dispose();
  });

  it("mounts inside ExperienceScreenView 2D Ajustes modal and invokes sync/clear only on user click", () => {
    const controller = createSpyController();
    const view = new ExperienceScreenView(
      vi.fn(),
      "touch_2d",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      controller,
    );

    const host = document.createElement("div");
    document.body.appendChild(host);
    view.mount(host);

    const modal = host.querySelector<HTMLElement>('[data-settings-modal="true"]');
    expect(modal).not.toBeNull();
    const panel = modal!.querySelector<HTMLElement>('[data-offline-prep="true"]');
    expect(panel).not.toBeNull();
    expect(controller.syncAll).not.toHaveBeenCalled();

    panel!
      .querySelector<HTMLButtonElement>('[data-action="offline-sync-start"]')!
      .click();
    expect(controller.syncAll).toHaveBeenCalledTimes(1);

    panel!
      .querySelector<HTMLButtonElement>('[data-action="offline-sync-clear"]')!
      .click();
    expect(controller.clearMediaCache).toHaveBeenCalledTimes(1);

    view.unmount();
  });
});
