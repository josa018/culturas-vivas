import { UI_CLASSES, UI_TEXT } from "../screens/constants";
import {
  OFFLINE_SYNC_STATUS,
  type OfflineSyncListener,
  type OfflineSyncOptions,
  type OfflineSyncSnapshot,
} from "./offline-media-sync";

const OFFLINE_WIDGET_ATTRS = {
  ROOT: "data-offline-prep",
  STATUS: "data-offline-status",
  ACTION_START: "offline-sync-start",
  ACTION_CANCEL: "offline-sync-cancel",
  ACTION_CLEAR: "offline-sync-clear",
} as const;

export interface OfflinePrepControllerPort {
  getSnapshot(): OfflineSyncSnapshot;
  subscribe(listener: OfflineSyncListener): () => void;
  syncAll(options?: OfflineSyncOptions): Promise<OfflineSyncSnapshot>;
  cancel(): void;
  clearMediaCache(): Promise<void>;
}

export interface OfflinePrepPanelHandle {
  readonly panelEl: HTMLElement;
  readonly dispose: () => void;
}

function formatStatusText(snapshot: OfflineSyncSnapshot): string {
  if (snapshot.quotaExceeded) {
    return UI_TEXT.SETTINGS_OFFLINE_STATUS_QUOTA;
  }
  switch (snapshot.status) {
    case OFFLINE_SYNC_STATUS.SYNCING:
      return `${UI_TEXT.SETTINGS_OFFLINE_STATUS_SYNCING_PREFIX} ${snapshot.completed}/${snapshot.total}`;
    case OFFLINE_SYNC_STATUS.COMPLETED:
      return `${UI_TEXT.SETTINGS_OFFLINE_STATUS_READY} (${snapshot.completed}/${snapshot.total})`;
    case OFFLINE_SYNC_STATUS.CANCELLED:
      return UI_TEXT.SETTINGS_OFFLINE_STATUS_CANCELLED;
    case OFFLINE_SYNC_STATUS.ERROR:
      return UI_TEXT.SETTINGS_OFFLINE_STATUS_ERROR;
    default:
      return UI_TEXT.SETTINGS_OFFLINE_STATUS_IDLE;
  }
}

/**
 * Creates the explicit library offline preparation panel mounted inside the 2D Ajustes modal.
 */
export function createOfflinePrepPanel(
  controller: OfflinePrepControllerPort,
): OfflinePrepPanelHandle {
  const panelEl = document.createElement("section");
  panelEl.className = UI_CLASSES.OFFLINE_PREP_PANEL;
  panelEl.setAttribute(OFFLINE_WIDGET_ATTRS.ROOT, "true");

  const titleEl = document.createElement("h3");
  titleEl.className = UI_CLASSES.OFFLINE_PREP_TITLE;
  titleEl.textContent = UI_TEXT.SETTINGS_OFFLINE_TITLE;

  const descEl = document.createElement("p");
  descEl.className = UI_CLASSES.OFFLINE_PREP_DESC;
  descEl.textContent = UI_TEXT.SETTINGS_OFFLINE_DESC;

  const progressTrackEl = document.createElement("div");
  progressTrackEl.className = UI_CLASSES.OFFLINE_PREP_PROGRESS_TRACK;
  progressTrackEl.setAttribute("aria-hidden", "true");

  const progressBarEl = document.createElement("div");
  progressBarEl.className = UI_CLASSES.OFFLINE_PREP_PROGRESS_BAR;
  progressTrackEl.appendChild(progressBarEl);

  const statusEl = document.createElement("p");
  statusEl.className = UI_CLASSES.OFFLINE_PREP_STATUS;
  statusEl.setAttribute(OFFLINE_WIDGET_ATTRS.STATUS, "true");
  statusEl.setAttribute("role", "status");
  statusEl.setAttribute("aria-live", "polite");

  const actionsEl = document.createElement("div");
  actionsEl.className = UI_CLASSES.OFFLINE_PREP_ACTIONS;

  const startBtn = document.createElement("button");
  startBtn.type = "button";
  startBtn.className = UI_CLASSES.BUTTON_PRIMARY;
  startBtn.setAttribute("data-action", OFFLINE_WIDGET_ATTRS.ACTION_START);
  startBtn.textContent = UI_TEXT.SETTINGS_OFFLINE_BTN_PREPARE;
  startBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    void controller.syncAll({ includeVideos: true });
  });

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = UI_CLASSES.BUTTON_OUTLINE;
  cancelBtn.setAttribute("data-action", OFFLINE_WIDGET_ATTRS.ACTION_CANCEL);
  cancelBtn.textContent = UI_TEXT.SETTINGS_OFFLINE_BTN_CANCEL;
  cancelBtn.hidden = true;
  cancelBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    controller.cancel();
  });

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = UI_CLASSES.BUTTON_OUTLINE;
  clearBtn.setAttribute("data-action", OFFLINE_WIDGET_ATTRS.ACTION_CLEAR);
  clearBtn.textContent = UI_TEXT.SETTINGS_OFFLINE_BTN_CLEAR;
  clearBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    void controller.clearMediaCache();
  });

  actionsEl.append(startBtn, cancelBtn, clearBtn);
  panelEl.append(titleEl, descEl, progressTrackEl, statusEl, actionsEl);

  const renderSnapshot = (snapshot: OfflineSyncSnapshot): void => {
    const isSyncing = snapshot.status === OFFLINE_SYNC_STATUS.SYNCING;
    statusEl.textContent = formatStatusText(snapshot);
    startBtn.disabled = isSyncing;
    cancelBtn.hidden = !isSyncing;
    clearBtn.disabled = isSyncing;
    const ratio =
      snapshot.total > 0
        ? Math.min(100, Math.round((snapshot.completed / snapshot.total) * 100))
        : snapshot.status === OFFLINE_SYNC_STATUS.COMPLETED
          ? 100
          : 0;
    progressBarEl.style.width = `${ratio}%`;
  };

  renderSnapshot(controller.getSnapshot());
  const unsubscribe = controller.subscribe(renderSnapshot);

  return {
    panelEl,
    dispose: () => {
      unsubscribe();
    },
  };
}
