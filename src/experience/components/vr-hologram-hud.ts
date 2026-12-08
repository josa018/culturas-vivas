import {
  DEFAULT_ROOM_ID,
  InspectionState,
  PERFORMANCE_MODE,
  RETICLE_SLIDER_TOKENS,
  VR_HUD_ANIMATION_DURATION_MS,
  VR_HUD_COLORS,
  VR_HUD_DICTIONARY,
  VR_HUD_DISMISS_BUFFER_MS,
  VR_HUD_ELEMENT_IDS,
  VR_HUD_GEOMETRY,
  VR_HUD_HIDDEN_SCALE,
  VR_HUD_TYPOGRAPHY,
  VR_HUD_VISIBLE_SCALE,
} from "../constants";
import {
  createCanvasTextureFromDrawer,
  renderFajaBorderPattern,
  type ProceduralHudTexture,
} from "../faja-pattern-renderer";
import {
  computeAspectMatchedCanvasHeight,
  stepSteppedRangeValue,
  type SteppedBarRangeConfig,
} from "../hud-bar-slider";
import {
  registerAFrameComponent,
  setElementClickable,
} from "../aframe-runtime";
import { setCanvasTextElement } from "./canvas-text";
import { getSharedInspectionController } from "./inspectable";
import {
  bindProceduralTexture,
  calculateHudWorldTransform,
  computeCurvedHudElementTransform,
  computeCurvedHudStripTransform,
  readCameraPoseFromScene,
  type CurvedHudElementTransform,
  type CurvedHudStripTransform,
  type VrHudCameraPose,
  type VrHudWorldTransform,
} from "./vr-hud-geometry";
import {
  bindHudHoverHighlight,
  createAspectMatchedTextPlane,
  createHudBarSliderGroup,
  createHudButtonEntity,
  createHudTabButton,
  setHudSurfaceColors,
  setTabButtonSelected,
  updateToggleButtonVisual,
} from "./vr-hud-controls";
import {
  AudioPreferencesStore,
  getSharedAudioPreferencesStore,
} from "../audio/audio-preferences-store";
import { AudioEngine, getSharedAudioEngine } from "../audio/audio-engine";
import { AUDIO_TOKENS, SfxId } from "../audio/audio-constants";
import { getSharedSfxPlayer } from "../audio/sfx-player";
import {
  ReticlePreferencesStore,
  getSharedReticlePreferencesStore,
} from "../reticle-preferences-store";
import {
  PerformancePreferencesStore,
  getSharedPerformancePreferencesStore,
} from "../performance-preferences-store";

export {
  bindProceduralTexture,
  calculateHudWorldTransform,
  computeCurvedHudElementTransform,
  computeCurvedHudStripTransform,
  readCameraPoseFromScene,
  type CurvedHudElementTransform,
  type CurvedHudStripTransform,
  type VrHudCameraPose,
  type VrHudWorldTransform,
};

export const VR_HUD_RETURN_LOBBY_EVENT = "cv-vr-hud-return-lobby";
export const VR_HUD_SOUND_TOGGLE_EVENT = "cv-vr-hud-sound-toggle";
export const VR_HUD_VOLUME_CHANGE_EVENT = "cv-vr-hud-volume-change";
export const VR_HUD_RETICLE_PREFS_EVENT = "cv-vr-hud-reticle-prefs";
export const VR_HUD_PERFORMANCE_TOGGLE_EVENT = "cv-vr-hud-performance-toggle";

export type VrHudTab = "AUDIO" | "RETICLE";

const AUDIO_SLIDER_RANGE: SteppedBarRangeConfig = {
  min: AUDIO_TOKENS.VOLUME_MIN,
  max: AUDIO_TOKENS.VOLUME_MAX,
  step: VR_HUD_GEOMETRY.VOLUME_BAR_STEP,
  count: VR_HUD_GEOMETRY.SLIDER_BAR_COUNT,
  decimals: 2,
};

const RETICLE_FUSE_RANGE: SteppedBarRangeConfig = {
  min: RETICLE_SLIDER_TOKENS.FUSE_MIN_MS,
  max: RETICLE_SLIDER_TOKENS.FUSE_MAX_MS,
  step: RETICLE_SLIDER_TOKENS.FUSE_STEP_MS,
  count: RETICLE_SLIDER_TOKENS.BAR_COUNT,
  decimals: 0,
};

const RETICLE_SIZE_RANGE: SteppedBarRangeConfig = {
  min: RETICLE_SLIDER_TOKENS.SIZE_MIN_MULTIPLIER,
  max: RETICLE_SLIDER_TOKENS.SIZE_MAX_MULTIPLIER,
  step: RETICLE_SLIDER_TOKENS.SIZE_STEP_MULTIPLIER,
  count: RETICLE_SLIDER_TOKENS.BAR_COUNT,
  decimals: 2,
};

export interface VrHudActionCallbacks {
  readonly onDismiss?: () => void;
  readonly onToggleSound?: () => void;
  readonly onTogglePerformance?: () => void;
}

export interface VrHologramHudDeps {
  readonly audioPreferencesStore?: AudioPreferencesStore;
  readonly audioEngine?: Pick<AudioEngine, "unlockFromUserGesture">;
  readonly reticlePreferencesStore?: ReticlePreferencesStore;
  readonly performancePreferencesStore?: PerformancePreferencesStore;
}

export interface VrHologramHudEntity extends HTMLElement {
  object3D?: {
    visible?: boolean;
    position?: { x: number; y: number; z: number };
    rotation?: { x: number; y: number; z: number };
  };
  sceneEl?: HTMLElement;
}

export interface VrHologramHudComponentInstance {
  el: VrHologramHudEntity;
  data?: {
    enabled?: boolean;
    roomId?: string;
  };
  isOpen: boolean;
  enabled: boolean;
  callbacks: VrHudActionCallbacks;
  soundBtnEl?: HTMLElement | null;
  perfBtnEl?: HTMLElement | null;
  activeTab?: VrHudTab;
  isConfirmingPerformance?: boolean;
  audioGroupEl?: HTMLElement | null;
  reticleGroupEl?: HTMLElement | null;
  perfConfirmGroupEl?: HTMLElement | null;
  perfConfirmTitleEl?: HTMLElement | null;
  tabTrackDividerEl?: HTMLElement | null;
  audioTabBtnEl?: HTMLElement | null;
  reticleTabBtnEl?: HTMLElement | null;
  hudEpoch?: number;
  dismissTimer?: ReturnType<typeof setTimeout> | null;
  hudOutCompleteHandler?: (() => void) | null;
  interactiveEls?: HTMLElement[];
  chromeInteractiveEls?: HTMLElement[];
  tabInteractiveEls?: HTMLElement[];
  audioInteractiveEls?: HTMLElement[];
  reticleInteractiveEls?: HTMLElement[];
  confirmInteractiveEls?: HTMLElement[];
  ownedTextures?: ProceduralHudTexture[];
  textureListenerCleanups?: Array<() => void>;
  lastTransform?: VrHudWorldTransform | null;
  unsubscribeInspection?: (() => void) | null;
  unsubscribeAudioPrefs?: (() => void) | null;
  unsubscribeReticlePrefs?: (() => void) | null;
  unsubscribePerfPrefs?: (() => void) | null;
  init: () => void;
  setCallbacks: (callbacks: VrHudActionCallbacks) => void;
  setEnabled: (enabled: boolean) => void;
  setSoundEnabled?: (enabled: boolean) => void;
  setPerformanceModeEnabled?: (enabled: boolean) => void;
  summon: (pose?: VrHudCameraPose) => void;
  dismiss: () => void;
  remove: () => void;
}

function setHudInteractiveClickable(
  instance: VrHologramHudComponentInstance,
  enabled: boolean,
): void {
  const activeTab: VrHudTab = instance.activeTab ?? "AUDIO";
  const confirming = Boolean(instance.isConfirmingPerformance);

  const chrome =
    instance.chromeInteractiveEls ??
    instance.interactiveEls ??
    [];
  for (const el of chrome) {
    setElementClickable(el, enabled);
  }
  for (const el of instance.tabInteractiveEls ?? []) {
    setElementClickable(el, enabled && !confirming);
  }
  for (const el of instance.audioInteractiveEls ?? []) {
    setElementClickable(el, enabled && !confirming && activeTab === "AUDIO");
  }
  for (const el of instance.reticleInteractiveEls ?? []) {
    setElementClickable(el, enabled && !confirming && activeTab === "RETICLE");
  }
  for (const el of instance.confirmInteractiveEls ?? []) {
    setElementClickable(el, enabled && confirming);
  }
}

function clearPendingHudDismiss(
  instance: VrHologramHudComponentInstance,
): void {
  if (instance.dismissTimer !== null && instance.dismissTimer !== undefined) {
    clearTimeout(instance.dismissTimer);
    instance.dismissTimer = null;
  }
  if (instance.hudOutCompleteHandler) {
    instance.el.removeEventListener?.(
      "animationcomplete__hud_out",
      instance.hudOutCompleteHandler,
    );
    instance.hudOutCompleteHandler = null;
  }
}

function applyActiveTabState(
  instance: VrHologramHudComponentInstance,
  tab: VrHudTab,
): void {
  instance.activeTab = tab;
  instance.isConfirmingPerformance = false;
  const isAudio = tab === "AUDIO";
  instance.audioTabBtnEl?.setAttribute("visible", "true");
  instance.reticleTabBtnEl?.setAttribute("visible", "true");
  instance.tabTrackDividerEl?.setAttribute("visible", "true");
  instance.perfConfirmGroupEl?.setAttribute("visible", "false");
  instance.audioGroupEl?.setAttribute("visible", isAudio ? "true" : "false");
  instance.reticleGroupEl?.setAttribute("visible", isAudio ? "false" : "true");
  setTabButtonSelected(
    instance.audioTabBtnEl,
    isAudio,
    VR_HUD_COLORS.TAB_ACTIVE_SURFACE,
    VR_HUD_COLORS.TAB_AUDIO_ACTIVE_HOVER_SURFACE,
    VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
  );
  setTabButtonSelected(
    instance.reticleTabBtnEl,
    !isAudio,
    VR_HUD_COLORS.TAB_RETICLE_ACTIVE_SURFACE,
    VR_HUD_COLORS.TAB_RETICLE_ACTIVE_HOVER_SURFACE,
    VR_HUD_COLORS.ACCENT_TURQUESA_BRIGHT,
  );
  setHudInteractiveClickable(instance, instance.isOpen);
}

function setPerformanceConfirmationState(
  instance: VrHologramHudComponentInstance,
  confirming: boolean,
): void {
  instance.isConfirmingPerformance = confirming;
  if (!confirming) {
    applyActiveTabState(instance, instance.activeTab ?? "AUDIO");
    return;
  }

  const isCurrentlyPerf =
    instance.perfBtnEl?.getAttribute("data-selected") === "true";
  const nextTitle = isCurrentlyPerf
    ? VR_HUD_DICTIONARY.PERF_CONFIRM_DEACTIVATE_TITLE
    : VR_HUD_DICTIONARY.PERF_CONFIRM_ACTIVATE_TITLE;
  if (instance.perfConfirmTitleEl) {
    const titleHeight = computeAspectMatchedCanvasHeight(
      VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_WIDTH_M,
      VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_HEIGHT_M,
      VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_CANVAS_WIDTH,
      128,
    );
    setCanvasTextElement(instance.perfConfirmTitleEl, {
      mode: "label",
      value: nextTitle,
      align: "center",
      baseline: "middle",
      color: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
      fontSizePx: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_FONT_PX,
      fontWeight: "700",
      canvasWidth: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_CANVAS_WIDTH,
      canvasHeight: titleHeight,
      paddingX: 16,
      paddingY: 10,
      maxLines: 1,
    });
  }

  instance.audioTabBtnEl?.setAttribute("visible", "false");
  instance.reticleTabBtnEl?.setAttribute("visible", "false");
  instance.tabTrackDividerEl?.setAttribute("visible", "false");
  instance.audioGroupEl?.setAttribute("visible", "false");
  instance.reticleGroupEl?.setAttribute("visible", "false");
  instance.perfConfirmGroupEl?.setAttribute("visible", "true");
  setHudInteractiveClickable(instance, instance.isOpen);
}

function updateSoundButtonVisual(
  instance: VrHologramHudComponentInstance,
  enabled: boolean,
): void {
  updateToggleButtonVisual(
    instance.soundBtnEl,
    enabled,
    {
      onLabel: VR_HUD_DICTIONARY.SOUND_ON_LABEL,
      offLabel: VR_HUD_DICTIONARY.SOUND_OFF_LABEL,
      activeBorderColor: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
    },
    instance.ownedTextures ?? [],
    instance.textureListenerCleanups,
  );
}

function updatePerformanceButtonVisual(
  instance: VrHologramHudComponentInstance,
  enabled: boolean,
): void {
  updateToggleButtonVisual(
    instance.perfBtnEl,
    enabled,
    {
      onLabel: VR_HUD_DICTIONARY.PERFORMANCE_ON_LABEL,
      offLabel: VR_HUD_DICTIONARY.PERFORMANCE_OFF_LABEL,
      activeBorderColor: VR_HUD_COLORS.ACCENT_TURQUESA_BRIGHT,
      activeSurfaceColor: VR_HUD_COLORS.TAB_RETICLE_ACTIVE_SURFACE,
      activeHoverColor: VR_HUD_COLORS.TAB_RETICLE_ACTIVE_HOVER_SURFACE,
    },
    instance.ownedTextures ?? [],
    instance.textureListenerCleanups,
  );
}

export function createVrHologramHudComponentDefinition(
  deps: VrHologramHudDeps = {},
) {
  const resolveAudioPrefs = () =>
    deps.audioPreferencesStore ?? getSharedAudioPreferencesStore();
  const resolveAudioEngine = () => deps.audioEngine ?? getSharedAudioEngine();
  const resolveReticlePrefs = () =>
    deps.reticlePreferencesStore ?? getSharedReticlePreferencesStore();
  const resolvePerformancePrefs = () =>
    deps.performancePreferencesStore ?? getSharedPerformancePreferencesStore();

  return {
    schema: {
      enabled: { type: "boolean", default: true },
      roomId: { type: "string", default: DEFAULT_ROOM_ID },
    },

    init: function (this: VrHologramHudComponentInstance) {
      this.isOpen = false;
      this.enabled = this.data?.enabled ?? true;
      this.callbacks = this.callbacks ?? {};
      this.hudEpoch = 0;
      this.dismissTimer = null;
      this.hudOutCompleteHandler = null;
      this.ownedTextures = [];
      this.textureListenerCleanups = [];
      this.lastTransform = null;

      this.el.setAttribute("visible", "false");
      this.el.setAttribute("scale", VR_HUD_HIDDEN_SCALE);
      if (this.el.object3D) {
        this.el.object3D.visible = false;
      }

      // Build shallow curved obsidian Nierika backdrop centered in front of the viewer
      const thetaStart = 180 - VR_HUD_GEOMETRY.THETA_LENGTH_DEG / 2;
      const backdrop = document.createElement("a-cylinder");
      backdrop.setAttribute("id", VR_HUD_ELEMENT_IDS.PANEL_BACKDROP);
      backdrop.setAttribute("class", "cv-hud-backdrop");
      backdrop.setAttribute("radius", String(VR_HUD_GEOMETRY.CURVED_RADIUS_M));
      backdrop.setAttribute("height", String(VR_HUD_GEOMETRY.PANEL_HEIGHT_M));
      backdrop.setAttribute("theta-start", String(thetaStart));
      backdrop.setAttribute(
        "theta-length",
        String(VR_HUD_GEOMETRY.THETA_LENGTH_DEG),
      );
      backdrop.setAttribute("open-ended", "true");
      backdrop.setAttribute(
        "position",
        `0 0 ${VR_HUD_GEOMETRY.CURVED_RADIUS_M}`,
      );
      backdrop.setAttribute(
        "material",
        `shader: flat; side: back; color: ${VR_HUD_COLORS.SURFACE_OBSIDIAN}; transparent: true; opacity: ${VR_HUD_COLORS.SURFACE_OPACITY}; depthWrite: false`,
      );
      backdrop.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
      });

      const trimArc = computeCurvedHudStripTransform(
        VR_HUD_GEOMETRY.CURVED_RADIUS_M,
        VR_HUD_GEOMETRY.TRIM_RADIAL_INSET_M,
        VR_HUD_GEOMETRY.TRIM_ARC_THETA_DEG,
      );
      const createFajaTrim = (yPos: number): HTMLElement => {
        const trim = document.createElement("a-cylinder");
        trim.setAttribute("class", "cv-hud-faja-trim");
        trim.setAttribute("radius", String(trimArc.radius));
        trim.setAttribute("height", String(VR_HUD_GEOMETRY.FAJA_HEIGHT_M));
        trim.setAttribute("theta-start", String(trimArc.thetaStart));
        trim.setAttribute("theta-length", String(trimArc.thetaLength));
        trim.setAttribute("open-ended", "true");
        trim.setAttribute(
          "position",
          `0 ${Number(yPos.toFixed(4))} ${trimArc.centerZ}`,
        );
        trim.setAttribute(
          "material",
          "shader: flat; side: double; color: #ffffff; transparent: true",
        );
        const fajaTex = createCanvasTextureFromDrawer(512, 32, (ctx) =>
          renderFajaBorderPattern(ctx, 512, 32),
        );
        bindProceduralTexture(
          trim,
          fajaTex,
          this.ownedTextures ?? [],
          this.textureListenerCleanups,
        );
        return trim;
      };

      const topFajaTrim = createFajaTrim(
        VR_HUD_GEOMETRY.PANEL_HEIGHT_M / 2 -
          VR_HUD_GEOMETRY.FAJA_HEIGHT_M / 2 -
          0.008,
      );
      const bottomFajaTrim = createFajaTrim(
        -VR_HUD_GEOMETRY.PANEL_HEIGHT_M / 2 +
          VR_HUD_GEOMETRY.FAJA_HEIGHT_M / 2 +
          0.008,
      );

      const createSideRail = (thetaOffsetDeg: number): HTMLElement => {
        const railArc = computeCurvedHudStripTransform(
          VR_HUD_GEOMETRY.CURVED_RADIUS_M,
          VR_HUD_GEOMETRY.TRIM_RADIAL_INSET_M,
          VR_HUD_GEOMETRY.SIDE_RAIL_ARC_THETA_DEG,
          thetaOffsetDeg,
        );
        const rail = document.createElement("a-cylinder");
        rail.setAttribute("class", "cv-hud-side-rail");
        rail.setAttribute("radius", String(railArc.radius));
        rail.setAttribute(
          "height",
          String(VR_HUD_GEOMETRY.PANEL_HEIGHT_M - 0.04),
        );
        rail.setAttribute("theta-start", String(railArc.thetaStart));
        rail.setAttribute("theta-length", String(railArc.thetaLength));
        rail.setAttribute("open-ended", "true");
        rail.setAttribute("position", `0 0 ${railArc.centerZ}`);
        rail.setAttribute("color", VR_HUD_COLORS.ACCENT_CEMPASUCHIL);
        rail.setAttribute("material", "shader: lambert; side: double");
        return rail;
      };
      const leftRail = createSideRail(-(VR_HUD_GEOMETRY.TRIM_ARC_THETA_DEG / 2));
      const rightRail = createSideRail(VR_HUD_GEOMETRY.TRIM_ARC_THETA_DEG / 2);

      this.activeTab = "AUDIO";

      const audioTabBtn = createHudTabButton({
        id: VR_HUD_ELEMENT_IDS.TAB_AUDIO_BTN,
        action: "tab-audio",
        label: VR_HUD_DICTIONARY.TAB_AUDIO_LABEL,
        arcOffsetX: VR_HUD_GEOMETRY.TAB_AUDIO_X_M,
        yPos: VR_HUD_GEOMETRY.TAB_ROW_Y_M,
        width: VR_HUD_GEOMETRY.TAB_BTN_WIDTH_M,
        height: VR_HUD_GEOMETRY.TAB_BTN_HEIGHT_M,
      });
      const reticleTabBtn = createHudTabButton({
        id: VR_HUD_ELEMENT_IDS.TAB_RETICLE_BTN,
        action: "tab-reticle",
        label: VR_HUD_DICTIONARY.TAB_RETICLE_LABEL,
        arcOffsetX: VR_HUD_GEOMETRY.TAB_RETICLE_X_M,
        yPos: VR_HUD_GEOMETRY.TAB_ROW_Y_M,
        width: VR_HUD_GEOMETRY.TAB_BTN_WIDTH_M,
        height: VR_HUD_GEOMETRY.TAB_BTN_HEIGHT_M,
      });
      const tabTrackDivider = document.createElement("a-plane");
      tabTrackDivider.setAttribute("class", "cv-hud-tab-track");
      tabTrackDivider.setAttribute(
        "width",
        String(VR_HUD_GEOMETRY.TAB_TRACK_WIDTH_M),
      );
      tabTrackDivider.setAttribute("height", "0.005");
      tabTrackDivider.setAttribute(
        "position",
        `0 ${VR_HUD_GEOMETRY.TAB_TRACK_Y_M} ${VR_HUD_GEOMETRY.UI_RADIAL_CLEARANCE_M}`,
      );
      tabTrackDivider.setAttribute(
        "material",
        `shader: flat; color: ${VR_HUD_COLORS.VOLUME_BAR_INACTIVE}`,
      );
      this.audioTabBtnEl = audioTabBtn;
      this.reticleTabBtnEl = reticleTabBtn;
      this.tabTrackDividerEl = tabTrackDivider;

      audioTabBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        applyActiveTabState(this, "AUDIO");
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
      });
      reticleTabBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        applyActiveTabState(this, "RETICLE");
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
      });

      const audioGroupEl = document.createElement("a-entity");
      audioGroupEl.setAttribute("id", VR_HUD_ELEMENT_IDS.AUDIO_GROUP);
      audioGroupEl.setAttribute("visible", "true");
      this.audioGroupEl = audioGroupEl;

      const initialAudioPrefs = resolveAudioPrefs().getPreferences();
      const initialSoundOn = initialAudioPrefs.masterEnabled;
      const soundToggleBtn = createHudButtonEntity({
        id: VR_HUD_ELEMENT_IDS.SOUND_TOGGLE_BTN,
        action: "toggle-sound",
        label: initialSoundOn
          ? VR_HUD_DICTIONARY.SOUND_ON_LABEL
          : VR_HUD_DICTIONARY.SOUND_OFF_LABEL,
        position: `0 ${VR_HUD_GEOMETRY.AUDIO_SOUND_Y_M} ${VR_HUD_GEOMETRY.UI_RADIAL_CLEARANCE_M}`,
        backgroundColor: VR_HUD_COLORS.BUTTON_SURFACE,
        borderColor: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
        ownedTextures: this.ownedTextures ?? [],
      });
      this.soundBtnEl = soundToggleBtn;

      soundToggleBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        if (this.callbacks.onToggleSound) {
          this.callbacks.onToggleSound();
        } else {
          void resolveAudioEngine().unlockFromUserGesture();
          resolveAudioPrefs().toggleMaster();
        }
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
        this.el.dispatchEvent?.(
          new CustomEvent(VR_HUD_SOUND_TOGGLE_EVENT, { bubbles: true }),
        );
      });

      const applyChannelVolume = (
        channel: "music" | "effects",
        nextVolume: number,
      ): void => {
        const prefsStore = resolveAudioPrefs();
        if (prefsStore.getPreferences().masterEnabled) {
          void resolveAudioEngine().unlockFromUserGesture();
        }
        if (channel === "music") {
          prefsStore.setMusicVolume(nextVolume);
        } else {
          prefsStore.setEffectsVolume(nextVolume);
        }
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
        this.el.dispatchEvent?.(
          new CustomEvent(VR_HUD_VOLUME_CHANGE_EVENT, {
            bubbles: true,
            detail: { channel, volume: nextVolume },
          }),
        );
      };

      const stepChannelVolume = (
        channel: "music" | "effects",
        delta: number,
      ): void => {
        const current = resolveAudioPrefs().getPreferences();
        const base =
          channel === "music" ? current.musicVolume : current.effectsVolume;
        applyChannelVolume(
          channel,
          stepSteppedRangeValue(base, delta, AUDIO_SLIDER_RANGE),
        );
      };

      const formatAudioLabel = (label: string, volume: number): string =>
        `${label}: ${Math.round(volume * AUDIO_TOKENS.PERCENT_MULTIPLIER)}${VR_HUD_DICTIONARY.SLIDER_PERCENT_SUFFIX}`;

      const musicBars = createHudBarSliderGroup({
        groupId: VR_HUD_ELEMENT_IDS.MUSIC_SLIDER_GROUP,
        downId: VR_HUD_ELEMENT_IDS.MUSIC_SLIDER_DOWN_BTN,
        upId: VR_HUD_ELEMENT_IDS.MUSIC_SLIDER_UP_BTN,
        barIdPrefix: VR_HUD_ELEMENT_IDS.MUSIC_BAR_PREFIX,
        actionPrefix: "music-volume",
        volumeChannel: "music",
        yPos: VR_HUD_GEOMETRY.AUDIO_MUSIC_Y_M,
        accentColor: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
        range: AUDIO_SLIDER_RANGE,
        initialValue: initialAudioPrefs.musicVolume,
        formatLabel: (v) =>
          formatAudioLabel(VR_HUD_DICTIONARY.MUSIC_SLIDER_LABEL, v),
        onSelectValue: (v) => applyChannelVolume("music", v),
        onStep: (delta) => stepChannelVolume("music", delta),
      });

      const effectsBars = createHudBarSliderGroup({
        groupId: VR_HUD_ELEMENT_IDS.EFFECTS_SLIDER_GROUP,
        downId: VR_HUD_ELEMENT_IDS.EFFECTS_SLIDER_DOWN_BTN,
        upId: VR_HUD_ELEMENT_IDS.EFFECTS_SLIDER_UP_BTN,
        barIdPrefix: VR_HUD_ELEMENT_IDS.EFFECTS_BAR_PREFIX,
        actionPrefix: "effects-volume",
        volumeChannel: "effects",
        yPos: VR_HUD_GEOMETRY.AUDIO_EFFECTS_Y_M,
        accentColor: VR_HUD_COLORS.ACCENT_TURQUESA,
        range: AUDIO_SLIDER_RANGE,
        initialValue: initialAudioPrefs.effectsVolume,
        formatLabel: (v) =>
          formatAudioLabel(VR_HUD_DICTIONARY.EFFECTS_SLIDER_LABEL, v),
        onSelectValue: (v) => applyChannelVolume("effects", v),
        onStep: (delta) => stepChannelVolume("effects", delta),
      });

      audioGroupEl.append(soundToggleBtn, musicBars.groupEl, effectsBars.groupEl);

      // Reticle tab group using identical stacked 5-bar horizontal sliders
      const reticleGroupEl = document.createElement("a-entity");
      reticleGroupEl.setAttribute("id", VR_HUD_ELEMENT_IDS.RETICLE_GROUP);
      reticleGroupEl.setAttribute("visible", "false");
      this.reticleGroupEl = reticleGroupEl;

      const emitReticlePrefsUpdate = (): void => {
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
        this.el.dispatchEvent?.(
          new CustomEvent(VR_HUD_RETICLE_PREFS_EVENT, {
            bubbles: true,
            detail: resolveReticlePrefs().getPreferences(),
          }),
        );
      };

      const initialPerfOn =
        resolvePerformancePrefs().getPreferences().mode ===
        PERFORMANCE_MODE.PERFORMANCE;
      const perfToggleBtn = createHudButtonEntity({
        id: VR_HUD_ELEMENT_IDS.PERFORMANCE_TOGGLE_BTN,
        action: "toggle-performance",
        label: initialPerfOn
          ? VR_HUD_DICTIONARY.PERFORMANCE_ON_LABEL
          : VR_HUD_DICTIONARY.PERFORMANCE_OFF_LABEL,
        position: `0 ${VR_HUD_GEOMETRY.RETICLE_PERFORMANCE_Y_M} ${VR_HUD_GEOMETRY.UI_RADIAL_CLEARANCE_M}`,
        backgroundColor: VR_HUD_COLORS.BUTTON_SURFACE,
        borderColor: VR_HUD_COLORS.ACCENT_TURQUESA_BRIGHT,
        ownedTextures: this.ownedTextures ?? [],
      });
      this.perfBtnEl = perfToggleBtn;
      updatePerformanceButtonVisual(this, initialPerfOn);

      perfToggleBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        setPerformanceConfirmationState(this, true);
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
      });

      const initialReticlePrefs = resolveReticlePrefs().getPreferences();

      const fuseSlider = createHudBarSliderGroup({
        groupId: VR_HUD_ELEMENT_IDS.RETICLE_FUSE_SLIDER_GROUP,
        downId: VR_HUD_ELEMENT_IDS.RETICLE_FUSE_DOWN_BTN,
        upId: VR_HUD_ELEMENT_IDS.RETICLE_FUSE_UP_BTN,
        barIdPrefix: VR_HUD_ELEMENT_IDS.RETICLE_FUSE_BAR_PREFIX,
        actionPrefix: "reticle-fuse",
        yPos: VR_HUD_GEOMETRY.RETICLE_FUSE_Y_M,
        accentColor: VR_HUD_COLORS.ACCENT_TURQUESA,
        range: RETICLE_FUSE_RANGE,
        initialValue: initialReticlePrefs.fuseTimeoutMs,
        formatLabel: (ms) =>
          `${VR_HUD_DICTIONARY.RETICLE_FUSE_LABEL}: ${(ms / 1000).toFixed(1)}${VR_HUD_DICTIONARY.SLIDER_SECONDS_SUFFIX}`,
        onSelectValue: (ms) => {
          resolveReticlePrefs().setFuseTimeoutMs(ms);
          emitReticlePrefsUpdate();
        },
        onStep: (delta) => {
          const current = resolveReticlePrefs().getPreferences().fuseTimeoutMs;
          const next = stepSteppedRangeValue(current, delta, RETICLE_FUSE_RANGE);
          resolveReticlePrefs().setFuseTimeoutMs(next);
          emitReticlePrefsUpdate();
        },
      });

      const sizeSlider = createHudBarSliderGroup({
        groupId: VR_HUD_ELEMENT_IDS.RETICLE_SIZE_SLIDER_GROUP,
        downId: VR_HUD_ELEMENT_IDS.RETICLE_SIZE_DOWN_BTN,
        upId: VR_HUD_ELEMENT_IDS.RETICLE_SIZE_UP_BTN,
        barIdPrefix: VR_HUD_ELEMENT_IDS.RETICLE_SIZE_BAR_PREFIX,
        actionPrefix: "reticle-size",
        yPos: VR_HUD_GEOMETRY.RETICLE_SIZE_Y_M,
        accentColor: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
        range: RETICLE_SIZE_RANGE,
        initialValue: initialReticlePrefs.sizeMultiplier,
        formatLabel: (mult) =>
          `${VR_HUD_DICTIONARY.RETICLE_SIZE_LABEL}: ${Math.round(mult * 100)}${VR_HUD_DICTIONARY.SLIDER_PERCENT_SUFFIX}`,
        onSelectValue: (mult) => {
          resolveReticlePrefs().setSizeMultiplier(mult);
          emitReticlePrefsUpdate();
        },
        onStep: (delta) => {
          const current = resolveReticlePrefs().getPreferences().sizeMultiplier;
          const next = stepSteppedRangeValue(current, delta, RETICLE_SIZE_RANGE);
          resolveReticlePrefs().setSizeMultiplier(next);
          emitReticlePrefsUpdate();
        },
      });

      reticleGroupEl.append(
        perfToggleBtn,
        fuseSlider.groupEl,
        sizeSlider.groupEl,
      );

      // In-HUD confirmation sub-panel before reloading active room on Modo ligero change
      const perfConfirmGroupEl = document.createElement("a-entity");
      perfConfirmGroupEl.setAttribute("id", VR_HUD_ELEMENT_IDS.PERF_CONFIRM_GROUP);
      perfConfirmGroupEl.setAttribute("visible", "false");
      this.perfConfirmGroupEl = perfConfirmGroupEl;

      const confirmTitleEl = createAspectMatchedTextPlane({
        id: VR_HUD_ELEMENT_IDS.PERF_CONFIRM_TITLE,
        value: VR_HUD_DICTIONARY.PERF_CONFIRM_ACTIVATE_TITLE,
        color: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
        width: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_WIDTH_M,
        height: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_HEIGHT_M,
        fontSizePx: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_FONT_PX,
        fontWeight: "700",
        canvasWidth: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_CANVAS_WIDTH,
        position: `0 ${VR_HUD_GEOMETRY.PERF_CONFIRM_TITLE_Y_M} ${VR_HUD_GEOMETRY.UI_RADIAL_CLEARANCE_M}`,
      });
      this.perfConfirmTitleEl = confirmTitleEl;

      const confirmBodyEl = createAspectMatchedTextPlane({
        id: VR_HUD_ELEMENT_IDS.PERF_CONFIRM_BODY,
        value: VR_HUD_DICTIONARY.PERF_CONFIRM_BODY,
        color: VR_HUD_COLORS.TEXT_BONE,
        width: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_BODY_WIDTH_M,
        height: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_BODY_HEIGHT_M,
        fontSizePx: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_BODY_FONT_PX,
        fontWeight: "500",
        canvasWidth: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_BODY_CANVAS_WIDTH,
        maxLines: 3,
        position: `0 ${VR_HUD_GEOMETRY.PERF_CONFIRM_BODY_Y_M} ${VR_HUD_GEOMETRY.UI_RADIAL_CLEARANCE_M}`,
      });

      const confirmBtnTf = computeCurvedHudElementTransform(
        VR_HUD_GEOMETRY.PERF_CONFIRM_BTN_X_M,
        VR_HUD_GEOMETRY.PERF_CONFIRM_BTNS_Y_M,
      );
      const confirmBtn = createHudButtonEntity({
        id: VR_HUD_ELEMENT_IDS.PERF_CONFIRM_BTN,
        action: "confirm-performance",
        label: VR_HUD_DICTIONARY.PERF_CONFIRM_ACTION_LABEL,
        position: confirmBtnTf.position,
        rotation: confirmBtnTf.rotation,
        width: VR_HUD_GEOMETRY.PERF_CONFIRM_BTN_WIDTH_M,
        height: VR_HUD_GEOMETRY.PERF_CONFIRM_BTN_HEIGHT_M,
        labelWidth: VR_HUD_TYPOGRAPHY.COMPACT_BTN_LABEL_WIDTH_M,
        labelHeight: VR_HUD_TYPOGRAPHY.COMPACT_BTN_LABEL_HEIGHT_M,
        labelFontSizePx: VR_HUD_TYPOGRAPHY.COMPACT_BTN_FONT_PX,
        labelCanvasWidth: VR_HUD_TYPOGRAPHY.COMPACT_BTN_CANVAS_WIDTH,
        backgroundColor: VR_HUD_COLORS.TAB_RETICLE_ACTIVE_SURFACE,
        hoverColor: VR_HUD_COLORS.TAB_RETICLE_ACTIVE_HOVER_SURFACE,
        borderColor: VR_HUD_COLORS.ACCENT_TURQUESA_BRIGHT,
        ownedTextures: this.ownedTextures ?? [],
      });

      const cancelBtnTf = computeCurvedHudElementTransform(
        VR_HUD_GEOMETRY.PERF_CANCEL_BTN_X_M,
        VR_HUD_GEOMETRY.PERF_CONFIRM_BTNS_Y_M,
      );
      const cancelBtn = createHudButtonEntity({
        id: VR_HUD_ELEMENT_IDS.PERF_CANCEL_BTN,
        action: "cancel-performance",
        label: VR_HUD_DICTIONARY.PERF_CANCEL_ACTION_LABEL,
        position: cancelBtnTf.position,
        rotation: cancelBtnTf.rotation,
        width: VR_HUD_GEOMETRY.PERF_CONFIRM_BTN_WIDTH_M,
        height: VR_HUD_GEOMETRY.PERF_CONFIRM_BTN_HEIGHT_M,
        labelWidth: VR_HUD_TYPOGRAPHY.COMPACT_BTN_LABEL_WIDTH_M,
        labelHeight: VR_HUD_TYPOGRAPHY.COMPACT_BTN_LABEL_HEIGHT_M,
        labelFontSizePx: VR_HUD_TYPOGRAPHY.COMPACT_BTN_FONT_PX,
        labelCanvasWidth: VR_HUD_TYPOGRAPHY.COMPACT_BTN_CANVAS_WIDTH,
        backgroundColor: VR_HUD_COLORS.BUTTON_SURFACE,
        borderColor: VR_HUD_COLORS.ACCENT_COCHINILLA,
        ownedTextures: this.ownedTextures ?? [],
      });

      confirmBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        setPerformanceConfirmationState(this, false);
        if (this.callbacks.onTogglePerformance) {
          this.callbacks.onTogglePerformance();
        } else {
          resolvePerformancePrefs().toggleMode();
        }
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
        this.el.dispatchEvent?.(
          new CustomEvent(VR_HUD_PERFORMANCE_TOGGLE_EVENT, { bubbles: true }),
        );
      });

      cancelBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        setPerformanceConfirmationState(this, false);
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
      });

      perfConfirmGroupEl.append(
        confirmTitleEl,
        confirmBodyEl,
        confirmBtn,
        cancelBtn,
      );

      this.unsubscribePerfPrefs?.();
      this.unsubscribePerfPrefs = resolvePerformancePrefs().subscribe((prefs) => {
        updatePerformanceButtonVisual(
          this,
          prefs.mode === PERFORMANCE_MODE.PERFORMANCE,
        );
      });

      this.unsubscribeReticlePrefs?.();
      this.unsubscribeReticlePrefs = resolveReticlePrefs().subscribe((prefs) => {
        fuseSlider.updateVisual(prefs.fuseTimeoutMs);
        sizeSlider.updateVisual(prefs.sizeMultiplier);
      });

      // Top-right circular dismiss medallion
      const dismissArc = computeCurvedHudElementTransform(
        VR_HUD_TYPOGRAPHY.DISMISS_ARC_X_M,
        VR_HUD_TYPOGRAPHY.DISMISS_ARC_Y_M,
        VR_HUD_TYPOGRAPHY.DISMISS_ARC_Z_M,
      );
      const dismissBtn = document.createElement("a-entity");
      dismissBtn.setAttribute("id", VR_HUD_ELEMENT_IDS.DISMISS_BTN);
      dismissBtn.setAttribute("class", "cv-hud-control");
      dismissBtn.setAttribute("cv-interactive-feedback", "");
      dismissBtn.setAttribute("data-action", "dismiss-hud");
      dismissBtn.setAttribute("position", dismissArc.position);
      dismissBtn.setAttribute("rotation", dismissArc.rotation);
      dismissBtn.setAttribute(
        "geometry",
        `primitive: circle; radius: ${VR_HUD_GEOMETRY.DISMISS_RADIUS_M}; segments: ${VR_HUD_GEOMETRY.DISMISS_SEGMENTS}`,
      );
      setHudSurfaceColors(dismissBtn, {
        shader: "flat",
        color: VR_HUD_COLORS.ACCENT_COCHINILLA,
        hoverColor: VR_HUD_COLORS.ACCENT_COCHINILLA_HOVER,
      });
      bindHudHoverHighlight(dismissBtn);

      const dismissOuterRing = document.createElement("a-ring");
      dismissOuterRing.setAttribute(
        "radius-inner",
        String(VR_HUD_GEOMETRY.DISMISS_RADIUS_M + 0.002),
      );
      dismissOuterRing.setAttribute(
        "radius-outer",
        String(VR_HUD_GEOMETRY.DISMISS_RADIUS_M + 0.009),
      );
      dismissOuterRing.setAttribute(
        "segments-theta",
        String(VR_HUD_GEOMETRY.DISMISS_SEGMENTS),
      );
      dismissOuterRing.setAttribute("position", "0 0 -0.002");
      dismissOuterRing.setAttribute("color", VR_HUD_COLORS.ACCENT_CEMPASUCHIL);
      dismissOuterRing.setAttribute("material", "shader: flat");

      const dismissLabel = createAspectMatchedTextPlane({
        value: VR_HUD_DICTIONARY.DISMISS_LABEL,
        color: VR_HUD_COLORS.TEXT_BONE,
        width: VR_HUD_TYPOGRAPHY.DISMISS_GLYPH_SIZE_M,
        height: VR_HUD_TYPOGRAPHY.DISMISS_GLYPH_SIZE_M,
        fontSizePx: VR_HUD_TYPOGRAPHY.DISMISS_GLYPH_FONT_PX,
        fontWeight: "700",
        canvasWidth: 128,
        paddingX: 8,
        paddingY: 8,
        position: "0 0 0.01",
      });
      dismissBtn.append(dismissOuterRing, dismissLabel);

      dismissBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        this.dismiss();
      });

      this.chromeInteractiveEls = [backdrop, dismissBtn];
      this.tabInteractiveEls = [audioTabBtn, reticleTabBtn];
      this.audioInteractiveEls = [
        soundToggleBtn,
        musicBars.downBtn,
        ...musicBars.barEls,
        musicBars.upBtn,
        effectsBars.downBtn,
        ...effectsBars.barEls,
        effectsBars.upBtn,
      ];
      this.reticleInteractiveEls = [
        perfToggleBtn,
        fuseSlider.downBtn,
        ...fuseSlider.barEls,
        fuseSlider.upBtn,
        sizeSlider.downBtn,
        ...sizeSlider.barEls,
        sizeSlider.upBtn,
      ];
      this.confirmInteractiveEls = [confirmBtn, cancelBtn];
      this.interactiveEls = [
        ...this.chromeInteractiveEls,
        ...this.tabInteractiveEls,
        ...this.audioInteractiveEls,
        ...this.reticleInteractiveEls,
        ...this.confirmInteractiveEls,
      ];
      this.el.append(
        backdrop,
        topFajaTrim,
        bottomFajaTrim,
        leftRail,
        rightRail,
        audioTabBtn,
        reticleTabBtn,
        tabTrackDivider,
        audioGroupEl,
        reticleGroupEl,
        perfConfirmGroupEl,
        dismissBtn,
      );
      applyActiveTabState(this, "AUDIO");

      this.unsubscribeAudioPrefs?.();
      this.unsubscribeAudioPrefs = resolveAudioPrefs().subscribe((prefs) => {
        updateSoundButtonVisual(this, prefs.masterEnabled);
        musicBars.updateVisual(prefs.musicVolume);
        effectsBars.updateVisual(prefs.effectsVolume);
      });

      this.unsubscribeInspection?.();
      this.unsubscribeInspection = getSharedInspectionController().subscribe(
        (state) => {
          if (
            this.isOpen &&
            (state === InspectionState.FOCUSING ||
              state === InspectionState.INSPECTING)
          ) {
            this.dismiss();
          }
        },
      );
    },

    setCallbacks: function (
      this: VrHologramHudComponentInstance,
      callbacks: VrHudActionCallbacks,
    ) {
      this.callbacks = callbacks;
    },

    setEnabled: function (
      this: VrHologramHudComponentInstance,
      enabled: boolean,
    ) {
      this.enabled = enabled;
      if (!enabled && this.isOpen) {
        this.dismiss();
      }
    },

    setSoundEnabled: function (
      this: VrHologramHudComponentInstance,
      enabled: boolean,
    ) {
      updateSoundButtonVisual(this, enabled);
    },

    setPerformanceModeEnabled: function (
      this: VrHologramHudComponentInstance,
      enabled: boolean,
    ) {
      updatePerformanceButtonVisual(this, enabled);
    },

    summon: function (
      this: VrHologramHudComponentInstance,
      pose?: VrHudCameraPose,
    ) {
      if (!this.enabled) {
        return;
      }

      clearPendingHudDismiss(this);
      this.hudEpoch = (this.hudEpoch ?? 0) + 1;

      getSharedInspectionController().abortActiveInspection();

      const resolvedPose =
        pose ??
        readCameraPoseFromScene(
          this.el.sceneEl ??
            (typeof document !== "undefined"
              ? document.querySelector<HTMLElement>("a-scene")
              : null),
        );
      const transform = calculateHudWorldTransform(resolvedPose);
      this.lastTransform = transform;

      const posAttr = `${transform.position.x} ${transform.position.y} ${transform.position.z}`;
      const rotAttr = `${transform.rotationDeg.x} ${transform.rotationDeg.y} ${transform.rotationDeg.z}`;

      this.el.setAttribute("position", posAttr);
      this.el.setAttribute("rotation", rotAttr);
      if (this.el.object3D?.position) {
        this.el.object3D.position.x = transform.position.x;
        this.el.object3D.position.y = transform.position.y;
        this.el.object3D.position.z = transform.position.z;
      }
      if (this.el.object3D?.rotation) {
        this.el.object3D.rotation.x = 0;
        this.el.object3D.rotation.y = resolvedPose.yawRad;
        this.el.object3D.rotation.z = 0;
      }

      this.el.removeAttribute("animation__hud_out");
      this.el.removeAttribute("animation__hud_sink");
      this.el.setAttribute("visible", "true");
      if (this.el.object3D) {
        this.el.object3D.visible = true;
      }
      this.isOpen = true;
      setPerformanceConfirmationState(this, false);
      getSharedSfxPlayer().play(SfxId.HUD_OPEN);

      const hasAFrame =
        typeof globalThis !== "undefined" &&
        Boolean((globalThis as unknown as { AFRAME?: unknown }).AFRAME);

      if (!hasAFrame) {
        this.el.setAttribute("scale", VR_HUD_VISIBLE_SCALE);
      } else {
        const startY = Number(
          (transform.position.y - VR_HUD_GEOMETRY.ELEVATION_DELTA_M).toFixed(4),
        );
        const startPosAttr = `${transform.position.x} ${startY} ${transform.position.z}`;
        this.el.setAttribute("scale", VR_HUD_HIDDEN_SCALE);
        this.el.setAttribute(
          "animation__hud_in",
          `property: scale; from: ${VR_HUD_HIDDEN_SCALE}; to: ${VR_HUD_VISIBLE_SCALE}; dur: ${VR_HUD_ANIMATION_DURATION_MS}; easing: easeOutCubic`,
        );
        this.el.setAttribute(
          "animation__hud_rise",
          `property: position; from: ${startPosAttr}; to: ${posAttr}; dur: ${VR_HUD_ANIMATION_DURATION_MS}; easing: easeOutCubic`,
        );
      }
    },

    dismiss: function (this: VrHologramHudComponentInstance) {
      const wasOpen = this.isOpen;
      this.isOpen = false;
      setPerformanceConfirmationState(this, false);
      if (!wasOpen) {
        this.el.setAttribute("visible", "false");
        if (this.el.object3D) {
          this.el.object3D.visible = false;
        }
        return;
      }

      clearPendingHudDismiss(this);
      const epoch = (this.hudEpoch ?? 0) + 1;
      this.hudEpoch = epoch;
      this.isOpen = false;
      getSharedSfxPlayer().play(SfxId.HUD_CLOSE);
      this.el.removeAttribute("animation__hud_in");
      this.el.removeAttribute("animation__hud_rise");

      const hasAFrame =
        typeof globalThis !== "undefined" &&
        Boolean((globalThis as unknown as { AFRAME?: unknown }).AFRAME);

      const finalizeHide = () => {
        if (this.hudEpoch !== epoch || this.isOpen) {
          return;
        }
        clearPendingHudDismiss(this);
        this.el.setAttribute("scale", VR_HUD_HIDDEN_SCALE);
        this.el.setAttribute("visible", "false");
        if (this.el.object3D) {
          this.el.object3D.visible = false;
        }
      };

      if (!hasAFrame) {
        finalizeHide();
      } else {
        this.el.setAttribute(
          "animation__hud_out",
          `property: scale; from: ${VR_HUD_VISIBLE_SCALE}; to: ${VR_HUD_HIDDEN_SCALE}; dur: ${VR_HUD_ANIMATION_DURATION_MS}; easing: easeInCubic`,
        );
        if (this.lastTransform) {
          const sinkY = Number(
            (
              this.lastTransform.position.y - VR_HUD_GEOMETRY.ELEVATION_DELTA_M
            ).toFixed(4),
          );
          const sinkPos = `${this.lastTransform.position.x} ${sinkY} ${this.lastTransform.position.z}`;
          this.el.setAttribute(
            "animation__hud_sink",
            `property: position; to: ${sinkPos}; dur: ${VR_HUD_ANIMATION_DURATION_MS}; easing: easeInCubic`,
          );
        }
        if (typeof this.el.addEventListener === "function") {
          this.hudOutCompleteHandler = finalizeHide;
          this.el.addEventListener("animationcomplete__hud_out", finalizeHide, {
            once: true,
          });
        }
        this.dismissTimer = setTimeout(
          finalizeHide,
          VR_HUD_ANIMATION_DURATION_MS + VR_HUD_DISMISS_BUFFER_MS,
        );
      }

      if (this.callbacks.onDismiss) {
        this.callbacks.onDismiss();
      }
    },

    remove: function (this: VrHologramHudComponentInstance) {
      this.hudEpoch = (this.hudEpoch ?? 0) + 1;
      clearPendingHudDismiss(this);
      this.unsubscribeInspection?.();
      this.unsubscribeInspection = null;
      this.unsubscribeAudioPrefs?.();
      this.unsubscribeAudioPrefs = null;
      this.unsubscribeReticlePrefs?.();
      this.unsubscribeReticlePrefs = null;
      this.unsubscribePerfPrefs?.();
      this.unsubscribePerfPrefs = null;
      setHudInteractiveClickable(this, false);
      if (this.textureListenerCleanups) {
        for (const detach of this.textureListenerCleanups) {
          detach();
        }
        this.textureListenerCleanups = [];
      }
      if (this.ownedTextures) {
        for (const tex of this.ownedTextures) {
          tex.dispose();
        }
        this.ownedTextures = [];
      }
      this.lastTransform = null;
      this.isOpen = false;
      this.isConfirmingPerformance = false;
      this.soundBtnEl = null;
      this.perfBtnEl = null;
      this.audioGroupEl = null;
      this.reticleGroupEl = null;
      this.perfConfirmGroupEl = null;
      this.perfConfirmTitleEl = null;
      this.tabTrackDividerEl = null;
      this.audioTabBtnEl = null;
      this.reticleTabBtnEl = null;
      this.interactiveEls = [];
      this.chromeInteractiveEls = [];
      this.tabInteractiveEls = [];
      this.audioInteractiveEls = [];
      this.reticleInteractiveEls = [];
      this.confirmInteractiveEls = [];
    },
  };
}

export function registerVrHologramHudComponent(): void {
  registerAFrameComponent(
    "cv-vr-hologram-hud",
    createVrHologramHudComponentDefinition(),
  );
}

export function ensureVrHologramHud(sceneEl: HTMLElement): HTMLElement {
  let hudEl = sceneEl.querySelector(
    `#${VR_HUD_ELEMENT_IDS.HUD_ROOT}`,
  ) as HTMLElement | null;
  if (hudEl) {
    return hudEl;
  }

  hudEl = document.createElement("a-entity");
  hudEl.setAttribute("id", VR_HUD_ELEMENT_IDS.HUD_ROOT);
  hudEl.setAttribute("visible", "false");
  hudEl.setAttribute("cv-vr-hologram-hud", "");
  sceneEl.appendChild(hudEl);
  return hudEl;
}

if (typeof globalThis !== "undefined") {
  registerVrHologramHudComponent();
}
