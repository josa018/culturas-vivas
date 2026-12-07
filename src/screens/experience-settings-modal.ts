import { AUDIO_TOKENS, SfxId } from "../experience/audio/audio-constants";
import type { AudioEngine } from "../experience/audio/audio-engine";
import type { AudioPreferencesStore } from "../experience/audio/audio-preferences-store";
import { getSharedSfxPlayer } from "../experience/audio/sfx-player";
import {
  computeVolumeBarState,
  quantizeVolumeStep,
} from "../experience/audio/volume-bars";
import { PERFORMANCE_MODE, type PerformanceMode } from "../experience/constants";
import type { PerformancePreferencesStore } from "../experience/performance-preferences-store";
import type {
  OfflinePrepControllerPort,
  OfflinePrepPanelHandle,
} from "../pwa/offline-prep-widget";
import { createOfflinePrepPanel } from "../pwa/offline-prep-widget";
import { UI_CLASSES, UI_TEXT } from "./constants";
import { createPerformanceSwitchRow } from "./performance-switch";

export interface ExperienceSettingsModalDeps {
  readonly audioPreferencesStore: AudioPreferencesStore;
  readonly performancePreferencesStore: PerformancePreferencesStore;
  readonly audioEngine: AudioEngine;
  readonly offlineMediaSyncController: OfflinePrepControllerPort;
  readonly onPerformanceModeConfirmed: () => void;
}

/**
 * Composable controller owning the 2D Experience Settings modal (master sound,
 * 5-step music/effects bars, Performance Mode confirmation dialog, and offline
 * library preparation panel).
 */
export class ExperienceSettingsModal {
  private readonly deps: ExperienceSettingsModalDeps;
  private triggerBtnEl: HTMLButtonElement | null = null;
  private settingsModalEl: HTMLElement | null = null;
  private settingsMusicBars: HTMLButtonElement[] = [];
  private settingsMusicValueEl: HTMLElement | null = null;
  private settingsEffectsBars: HTMLButtonElement[] = [];
  private settingsEffectsValueEl: HTMLElement | null = null;
  private settingsMasterBtnEl: HTMLButtonElement | null = null;
  private perfConfirmModalEl: HTMLElement | null = null;
  private perfConfirmTitleEl: HTMLElement | null = null;
  private pendingPerfMode: PerformanceMode | null = null;
  private unsubscribeAudioPrefs: (() => void) | null = null;
  private unsubscribePerfPrefs: (() => void) | null = null;
  private offlinePrepPanelHandle: OfflinePrepPanelHandle | null = null;

  constructor(deps: ExperienceSettingsModalDeps) {
    this.deps = deps;
  }

  public bindTriggerButton(btn: HTMLButtonElement | null): void {
    this.triggerBtnEl = btn;
  }

  public isOpen(): boolean {
    return this.settingsModalEl !== null && !this.settingsModalEl.hidden;
  }

  public toggle(): void {
    if (this.isOpen()) {
      this.close();
    } else {
      this.open();
    }
  }

  public open(): void {
    if (this.settingsModalEl) {
      this.settingsModalEl.hidden = false;
    }
    if (this.triggerBtnEl) {
      this.triggerBtnEl.setAttribute("aria-expanded", "true");
    }
  }

  public close(): void {
    this.closePerfConfirmModal();
    if (this.settingsModalEl) {
      this.settingsModalEl.hidden = true;
    }
    if (this.triggerBtnEl) {
      this.triggerBtnEl.setAttribute("aria-expanded", "false");
    }
  }

  public buildSettingsModal(): HTMLElement {
    const backdrop = document.createElement("div");
    backdrop.className = `${UI_CLASSES.MODAL_BACKDROP} ${UI_CLASSES.SETTINGS_MODAL_BACKDROP}`;
    backdrop.setAttribute("data-settings-modal", "true");
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.hidden = true;

    const card = document.createElement("div");
    card.className = `${UI_CLASSES.MODAL_CARD} ${UI_CLASSES.NIERIKA_DIALOG} ${UI_CLASSES.SETTINGS_MODAL_CARD}`;
    card.addEventListener("click", (event) => {
      event.stopPropagation();
    });

    const header = document.createElement("div");
    header.className = UI_CLASSES.SETTINGS_MODAL_HEADER;

    const title = document.createElement("h2");
    title.className = "cv-title";
    title.textContent = UI_TEXT.SETTINGS_MODAL_TITLE;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = `${UI_CLASSES.BUTTON_OUTLINE} ${UI_CLASSES.SETTINGS_MODAL_CLOSE_BTN}`;
    closeBtn.setAttribute("data-action", "close-settings");
    closeBtn.setAttribute("aria-label", UI_TEXT.SETTINGS_MODAL_CLOSE_ARIA);
    closeBtn.textContent = UI_TEXT.SETTINGS_MODAL_CLOSE_GLYPH;
    closeBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      this.close();
    });

    header.append(title, closeBtn);

    const masterBtn = document.createElement("button");
    masterBtn.type = "button";
    masterBtn.className = `${UI_CLASSES.BUTTON_OUTLINE} ${UI_CLASSES.SETTINGS_SOUND_BTN}`;
    masterBtn.setAttribute("data-sound-toggle", "master");
    masterBtn.setAttribute("aria-pressed", "false");
    masterBtn.textContent = UI_TEXT.SETTINGS_SOUND_OFF_LABEL;
    masterBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      const next = this.deps.audioPreferencesStore.toggleMaster();
      if (next.masterEnabled) {
        void this.deps.audioEngine.unlockFromUserGesture().then((unlocked) => {
          if (
            unlocked &&
            this.deps.audioPreferencesStore.getPreferences().masterEnabled
          ) {
            void getSharedSfxPlayer()
              .preloadAll()
              .then(() => {
                getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
              });
          }
        });
      }
    });

    const applyChannelVolume = (
      channel: "music" | "effects",
      nextVolume: number,
    ): void => {
      if (this.deps.audioPreferencesStore.getPreferences().masterEnabled) {
        void this.deps.audioEngine.unlockFromUserGesture();
      }
      if (channel === "music") {
        this.deps.audioPreferencesStore.setMusicVolume(nextVolume);
      } else {
        this.deps.audioPreferencesStore.setEffectsVolume(nextVolume);
      }
      getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
    };

    const makeVolumeBarsGroup = (
      channel: "music" | "effects",
      labelText: string,
    ): {
      groupEl: HTMLElement;
      valueEl: HTMLElement;
      barEls: HTMLButtonElement[];
    } => {
      const groupEl = document.createElement("div");
      groupEl.className = UI_CLASSES.SETTINGS_VOLUME_GROUP;
      groupEl.setAttribute("data-volume-channel", channel);

      const rowHeader = document.createElement("div");
      rowHeader.className = UI_CLASSES.SETTINGS_VOLUME_HEADER;

      const labelEl = document.createElement("span");
      labelEl.textContent = labelText;

      const valueEl = document.createElement("span");
      valueEl.className = UI_CLASSES.SETTINGS_VOLUME_VALUE;
      valueEl.setAttribute("data-sound-value", channel);

      rowHeader.append(labelEl, valueEl);

      const controlsRow = document.createElement("div");
      controlsRow.className = UI_CLASSES.VOLUME_BARS_ROW;

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = `${UI_CLASSES.BUTTON_OUTLINE} ${UI_CLASSES.VOLUME_STEP_BTN}`;
      downBtn.setAttribute("data-volume-step", "down");
      downBtn.setAttribute("aria-label", `${labelText} -`);
      downBtn.textContent = UI_TEXT.SETTINGS_VOLUME_DECREASE;
      downBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        const current = this.deps.audioPreferencesStore.getPreferences();
        const base =
          channel === "music" ? current.musicVolume : current.effectsVolume;
        const next = quantizeVolumeStep(
          base,
          -AUDIO_TOKENS.VOLUME_BAR_STEP,
          AUDIO_TOKENS.VOLUME_BAR_STEP,
        );
        applyChannelVolume(channel, next);
      });

      const barsTrack = document.createElement("div");
      barsTrack.className = UI_CLASSES.VOLUME_BARS_TRACK;

      const barEls: HTMLButtonElement[] = [];
      const initialBars = computeVolumeBarState(
        0,
        AUDIO_TOKENS.VOLUME_BAR_COUNT,
      ).bars;
      for (const item of initialBars) {
        const barBtn = document.createElement("button");
        barBtn.type = "button";
        barBtn.className = UI_CLASSES.VOLUME_BAR_BTN;
        barBtn.setAttribute("data-volume-bar", String(item.index));
        barBtn.setAttribute("data-bar-active", "false");
        barBtn.setAttribute(
          "aria-label",
          `${labelText} ${Math.round(item.targetVolume * AUDIO_TOKENS.PERCENT_MULTIPLIER)}${UI_TEXT.EXPERIENCE_SOUND_PERCENT_SUFFIX}`,
        );
        barBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          applyChannelVolume(channel, item.targetVolume);
        });
        barsTrack.appendChild(barBtn);
        barEls.push(barBtn);
      }

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = `${UI_CLASSES.BUTTON_OUTLINE} ${UI_CLASSES.VOLUME_STEP_BTN}`;
      upBtn.setAttribute("data-volume-step", "up");
      upBtn.setAttribute("aria-label", `${labelText} +`);
      upBtn.textContent = UI_TEXT.SETTINGS_VOLUME_INCREASE;
      upBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        const current = this.deps.audioPreferencesStore.getPreferences();
        const base =
          channel === "music" ? current.musicVolume : current.effectsVolume;
        const next = quantizeVolumeStep(
          base,
          AUDIO_TOKENS.VOLUME_BAR_STEP,
          AUDIO_TOKENS.VOLUME_BAR_STEP,
        );
        applyChannelVolume(channel, next);
      });

      controlsRow.append(downBtn, barsTrack, upBtn);
      groupEl.append(rowHeader, controlsRow);
      return { groupEl, valueEl, barEls };
    };

    const musicGroup = makeVolumeBarsGroup(
      "music",
      UI_TEXT.EXPERIENCE_SOUND_MUSIC,
    );
    const effectsGroup = makeVolumeBarsGroup(
      "effects",
      UI_TEXT.EXPERIENCE_SOUND_EFFECTS,
    );

    const perfRow = createPerformanceSwitchRow({
      idPrefix: "cv-settings-perf",
      store: this.deps.performancePreferencesStore,
      onRequestToggle: (nextMode) => {
        this.openPerfConfirmModal(nextMode);
      },
    });

    const offlinePrepPanel = createOfflinePrepPanel(
      this.deps.offlineMediaSyncController,
    );
    this.offlinePrepPanelHandle = offlinePrepPanel;

    card.append(
      header,
      masterBtn,
      musicGroup.groupEl,
      effectsGroup.groupEl,
      perfRow.rowEl,
      offlinePrepPanel.panelEl,
    );
    backdrop.appendChild(card);

    backdrop.addEventListener("click", () => {
      this.close();
    });

    this.settingsModalEl = backdrop;
    this.settingsMusicBars = musicGroup.barEls;
    this.settingsMusicValueEl = musicGroup.valueEl;
    this.settingsEffectsBars = effectsGroup.barEls;
    this.settingsEffectsValueEl = effectsGroup.valueEl;
    this.settingsMasterBtnEl = masterBtn;

    const syncChannelBars = (
      barEls: readonly HTMLButtonElement[],
      valueEl: HTMLElement | null,
      volume: number,
    ): void => {
      const state = computeVolumeBarState(
        volume,
        AUDIO_TOKENS.VOLUME_BAR_COUNT,
      );
      if (valueEl) {
        valueEl.textContent = `${state.percent}${UI_TEXT.EXPERIENCE_SOUND_PERCENT_SUFFIX}`;
      }
      for (let idx = 0; idx < barEls.length; idx += 1) {
        const barBtn = barEls[idx]!;
        const active = state.bars[idx]?.active ?? false;
        barBtn.setAttribute("data-bar-active", String(active));
        barBtn.classList.toggle(UI_CLASSES.VOLUME_BAR_ACTIVE, active);
      }
    };

    this.unsubscribeAudioPrefs = this.deps.audioPreferencesStore.subscribe(
      (prefs) => {
        syncChannelBars(
          this.settingsMusicBars,
          this.settingsMusicValueEl,
          prefs.musicVolume,
        );
        syncChannelBars(
          this.settingsEffectsBars,
          this.settingsEffectsValueEl,
          prefs.effectsVolume,
        );
        if (this.settingsMasterBtnEl) {
          this.settingsMasterBtnEl.textContent = prefs.masterEnabled
            ? UI_TEXT.SETTINGS_SOUND_ON_LABEL
            : UI_TEXT.SETTINGS_SOUND_OFF_LABEL;
          this.settingsMasterBtnEl.setAttribute(
            "aria-pressed",
            String(prefs.masterEnabled),
          );
          this.settingsMasterBtnEl.classList.toggle(
            UI_CLASSES.SETTINGS_SOUND_BTN_ACTIVE,
            prefs.masterEnabled,
          );
        }
      },
    );

    this.unsubscribePerfPrefs =
      this.deps.performancePreferencesStore.subscribe(() => {
        perfRow.sync();
      });

    return backdrop;
  }

  public buildPerfConfirmModal(): HTMLElement {
    const backdrop = document.createElement("div");
    backdrop.className = `${UI_CLASSES.MODAL_BACKDROP} ${UI_CLASSES.PERF_CONFIRM_BACKDROP}`;
    backdrop.setAttribute("data-perf-confirm-modal", "true");
    backdrop.setAttribute("role", "alertdialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.hidden = true;

    const card = document.createElement("div");
    card.className = `${UI_CLASSES.MODAL_CARD} ${UI_CLASSES.NIERIKA_DIALOG} ${UI_CLASSES.PERF_CONFIRM_CARD}`;
    card.addEventListener("click", (event) => {
      event.stopPropagation();
    });

    const title = document.createElement("h2");
    title.className = "cv-title";
    title.textContent = UI_TEXT.PERF_CONFIRM_ACTIVATE_TITLE;
    this.perfConfirmTitleEl = title;

    const body = document.createElement("p");
    body.className = UI_CLASSES.PERF_CONFIRM_TEXT;
    body.textContent = UI_TEXT.PERF_CONFIRM_BODY;

    const actions = document.createElement("div");
    actions.className = UI_CLASSES.PERF_CONFIRM_ACTIONS;

    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = UI_CLASSES.BUTTON_PRIMARY;
    confirmBtn.setAttribute("data-action", "confirm-performance");
    confirmBtn.textContent = UI_TEXT.PERF_CONFIRM_BTN;
    confirmBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      const targetMode = this.pendingPerfMode;
      this.closePerfConfirmModal();
      if (targetMode) {
        this.deps.performancePreferencesStore.setMode(targetMode);
      } else {
        this.deps.performancePreferencesStore.toggleMode();
      }
      this.deps.onPerformanceModeConfirmed();
    });

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = UI_CLASSES.BUTTON_OUTLINE;
    cancelBtn.setAttribute("data-action", "cancel-performance");
    cancelBtn.textContent = UI_TEXT.PERF_CANCEL_BTN;
    cancelBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      this.closePerfConfirmModal();
    });

    actions.append(confirmBtn, cancelBtn);
    card.append(title, body, actions);
    backdrop.appendChild(card);

    backdrop.addEventListener("click", () => {
      this.closePerfConfirmModal();
    });

    this.perfConfirmModalEl = backdrop;
    return backdrop;
  }

  public openPerfConfirmModal(nextMode: PerformanceMode): void {
    this.pendingPerfMode = nextMode;
    if (this.perfConfirmTitleEl) {
      this.perfConfirmTitleEl.textContent =
        nextMode === PERFORMANCE_MODE.PERFORMANCE
          ? UI_TEXT.PERF_CONFIRM_ACTIVATE_TITLE
          : UI_TEXT.PERF_CONFIRM_DEACTIVATE_TITLE;
    }
    if (this.perfConfirmModalEl) {
      this.perfConfirmModalEl.hidden = false;
    }
  }

  public closePerfConfirmModal(): void {
    this.pendingPerfMode = null;
    if (this.perfConfirmModalEl) {
      this.perfConfirmModalEl.hidden = true;
    }
  }

  public teardown(): void {
    this.closePerfConfirmModal();
    this.unsubscribeAudioPrefs?.();
    this.unsubscribeAudioPrefs = null;
    this.unsubscribePerfPrefs?.();
    this.unsubscribePerfPrefs = null;
    this.offlinePrepPanelHandle?.dispose();
    this.offlinePrepPanelHandle = null;
    this.triggerBtnEl = null;
    this.settingsModalEl = null;
    this.perfConfirmModalEl = null;
    this.perfConfirmTitleEl = null;
    this.settingsMusicBars = [];
    this.settingsMusicValueEl = null;
    this.settingsEffectsBars = [];
    this.settingsEffectsValueEl = null;
    this.settingsMasterBtnEl = null;
  }
}
