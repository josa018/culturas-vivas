import { PERFORMANCE_MODE, type PerformanceMode } from "../experience/constants";
import type { PerformancePreferencesStore } from "../experience/performance-preferences-store";
import { UI_CLASSES, UI_TEXT } from "./constants";

export interface PerformanceSwitchRowOptions {
  readonly idPrefix: string;
  readonly store: PerformancePreferencesStore;
  readonly onToggle?: (nextMode: PerformanceMode) => void;
  readonly onRequestToggle?: (nextMode: PerformanceMode) => void;
}

export interface PerformanceSwitchRowHandle {
  readonly rowEl: HTMLElement;
  readonly switchBtn: HTMLButtonElement;
  readonly sync: () => void;
}

/**
 * Builds a compact, WCAG-accessible binary switch row controlling Performance Mode.
 */
export function createPerformanceSwitchRow(
  options: PerformanceSwitchRowOptions,
): PerformanceSwitchRowHandle {
  const { idPrefix, store, onToggle, onRequestToggle } = options;

  const rowEl = document.createElement("div");
  rowEl.className = UI_CLASSES.PERF_SWITCH_ROW;

  const infoEl = document.createElement("div");
  infoEl.className = UI_CLASSES.PERF_SWITCH_INFO;

  const titleEl = document.createElement("span");
  titleEl.id = `${idPrefix}-title`;
  titleEl.className = UI_CLASSES.PERF_SWITCH_TITLE;
  titleEl.textContent = UI_TEXT.PERFORMANCE_MODE_TITLE;

  const descEl = document.createElement("span");
  descEl.id = `${idPrefix}-desc`;
  descEl.className = UI_CLASSES.PERF_SWITCH_DESC;
  descEl.textContent = UI_TEXT.PERFORMANCE_MODE_HINT;

  infoEl.append(titleEl, descEl);

  const switchBtn = document.createElement("button");
  switchBtn.type = "button";
  switchBtn.className = UI_CLASSES.PERF_SWITCH_CONTROL;
  switchBtn.setAttribute("role", "switch");
  switchBtn.setAttribute("data-action", "toggle-performance");
  switchBtn.setAttribute("aria-labelledby", titleEl.id);
  switchBtn.setAttribute("aria-describedby", descEl.id);

  const trackEl = document.createElement("span");
  trackEl.className = UI_CLASSES.PERF_SWITCH_TRACK;
  trackEl.setAttribute("aria-hidden", "true");

  const thumbEl = document.createElement("span");
  thumbEl.className = UI_CLASSES.PERF_SWITCH_THUMB;
  trackEl.appendChild(thumbEl);
  switchBtn.appendChild(trackEl);

  const sync = (): void => {
    const isPerf = store.isPerformanceMode();
    switchBtn.setAttribute("aria-checked", String(isPerf));
    switchBtn.classList.toggle(UI_CLASSES.PERF_SWITCH_ACTIVE, isPerf);
    rowEl.classList.toggle(UI_CLASSES.PERF_SWITCH_ROW_ACTIVE, isPerf);
  };

  const toggle = (): void => {
    const nextMode: PerformanceMode = store.isPerformanceMode()
      ? PERFORMANCE_MODE.NORMAL
      : PERFORMANCE_MODE.PERFORMANCE;
    if (onRequestToggle) {
      onRequestToggle(nextMode);
      return;
    }
    store.setMode(nextMode);
    sync();
    onToggle?.(nextMode);
  };

  switchBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    toggle();
  });

  rowEl.addEventListener("click", (event) => {
    event.stopPropagation();
    toggle();
  });

  rowEl.append(infoEl, switchBtn);
  sync();

  return { rowEl, switchBtn, sync };
}
