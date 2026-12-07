import { ScreenId, NavigationAction } from "../navigation/index";
import { ViewMode } from "../navigation/types";
import type { ScreenView, NavigationDispatcher } from "./base-screen";
import { CULTURAL_ASSETS, UI_CLASSES, UI_TEXT } from "./constants";
import { createPerformanceSwitchRow } from "./performance-switch";
import {
  LandscapeOrientationController,
  type LandscapeGuardSnapshot,
} from "./landscape-orientation-controller";
import { computeAdaptiveCameraFovDeg } from "../experience/camera-fov";
import { ExhibitRoomBuilder } from "../experience/room-builder";
import { RoomTransitionStateMachine } from "../experience/room-transition-state-machine";
import { RoomId, RoomTransitionState } from "../experience/types";
import {
  ensureCameraCurtain,
  type CameraCurtainComponentInstance,
} from "../experience/components/camera-curtain";
import {
  PORTAL_ACTIVATED_EVENT,
  type PortalActivatedEventDetail,
} from "../experience/components/portal-waypoint";
import {
  CARDBOARD_STEREO_TOKENS,
  DEFAULT_ROOM_ID,
  PERFORMANCE_MODE,
  PLAYER_RIG_TOKENS,
  RETICLE_TOKENS,
  ROOM_PORTAL_ACCENTS,
  VR_HUD_ELEMENT_IDS,
  VR_PRESENTATION_MODE,
  type PerformanceMode,
  type VrPresentationMode,
} from "../experience/constants";
import {
  CardboardStereoSession,
  type CardboardStereoSceneLike,
} from "../experience/cardboard-stereo-session";
import {
  IosOrientationSync,
  type MagicWindowControlsLike,
} from "../experience/ios-orientation-sync";
import { getSharedOfflineMediaSyncController } from "../pwa/offline-media-sync";
import {
  createOfflinePrepPanel,
  type OfflinePrepControllerPort,
  type OfflinePrepPanelHandle,
} from "../pwa/offline-prep-widget";
import { isMobileUserAgent } from "../experience/renderer-quality";
import {
  detectVrPresentationMode,
  resolveVrPresentationMode,
} from "../experience/vr-presentation-resolver";
import {
  LOBBY_ENTRY_YAW_RAD,
  computeInitialLobbyVrRigYawRad,
  computeRigTargetYawRad,
  extractLocalYawRadFromObject3D,
} from "../experience/camera-orientation";
import type { GazeReticleComponentInstance } from "../experience/components/gaze-reticle";
import {
  ensureTouchRaycaster,
  type TouchRaycasterComponentInstance,
} from "../experience/components/touch-raycaster";
import { ensureSpatialAudioListener } from "../experience/components/spatial-audio-listener";
import { getSharedInspectionController } from "../experience/components/inspectable";
import {
  ensureVrHologramHud,
  type VrHologramHudComponentInstance,
} from "../experience/components/vr-hologram-hud";
import {
  VR_MENU_PEDESTAL_ACTIVATED_EVENT,
  setVrMenuPedestalViewMode,
} from "../experience/components/vr-menu-pedestal";
import {
  ensureVrTapTrigger,
  VR_TAP_OUTSIDE_HUD_EVENT,
  type VrTapTriggerComponentInstance,
} from "../experience/components/vr-tap-trigger";
import { RoomAssetCache } from "../experience/room-asset-cache";
import { getSharedMediaCatalogClient } from "../experience/media-catalog-client";
import type { RoomMediaProvider } from "../experience/media-types";
import {
  AudioPreferencesStore,
  getSharedAudioPreferencesStore,
} from "../experience/audio/audio-preferences-store";
import {
  AudioEngine,
  getSharedAudioEngine,
} from "../experience/audio/audio-engine";
import {
  AUDIO_TOKENS,
  SfxId,
} from "../experience/audio/audio-constants";
import { getSharedSfxPlayer } from "../experience/audio/sfx-player";
import { getSharedAmbiencePlayer } from "../experience/audio/ambience-player";
import { getSharedMusicPlayer } from "../experience/audio/music-player";
import {
  getSharedVideoController,
  type SharedVideoController,
} from "../experience/shared-video-controller";
import {
  ReticlePreferencesStore,
  getSharedReticlePreferencesStore,
} from "../experience/reticle-preferences-store";
import {
  PerformancePreferencesStore,
  getSharedPerformancePreferencesStore,
} from "../experience/performance-preferences-store";
import {
  computeVolumeBarState,
  quantizeVolumeStep,
} from "../experience/audio/volume-bars";

const ZERO_ROTATION_ATTR = "0 0 0";
const XR_POSE_ALIGN_MAX_FRAMES = 30;
const XR_POSE_YAW_EPSILON_RAD = 0.02;

export type ExperienceVideoControllerPort = Pick<
  SharedVideoController,
  "pauseIfPlaying" | "stopAndRelease"
>;

interface AFrameSceneElement extends HTMLElement {
  play?: () => void;
  pause?: () => void;
  resize?: () => void;
  enterVR?: () => Promise<void> | void;
  exitVR?: () => Promise<void> | void;
  checkHeadsetConnected?: () => boolean;
  is?: (state: string) => boolean;
  removeState?: (state: string) => void;
  object3D?: {
    onBeforeRender?: (...args: unknown[]) => void;
  };
  renderer?: {
    xr?: {
      enabled?: boolean;
      isPresenting?: boolean;
      updateCamera?: (camera: unknown) => void;
    };
  };
  components?: Record<
    string,
    {
      applyPixelRatio?: () => void;
    }
  >;
  camera?: {
    el?: HTMLElement;
    fov?: number;
    matrixAutoUpdate?: boolean;
    rotation?: { y?: number };
    quaternion?: { x: number; y: number; z: number; w: number };
    updateMatrixWorld?: (force?: boolean) => void;
    updateProjectionMatrix?: () => void;
  };
}

export type VrPresentationResolverFn = () =>
  | VrPresentationMode
  | Promise<VrPresentationMode>;

export class ExperienceScreenView implements ScreenView {
  public readonly id = ScreenId.EXPERIENCE_3D;
  private container: HTMLElement | null = null;
  private topBarEl: HTMLElement | null = null;
  private readonly dispatch: NavigationDispatcher;
  private viewMode: string = "vr";
  private hasVisitedLobby: boolean = false;
  private pendingInitialLobbyVrAlign: boolean = false;
  private isProgrammaticExit: boolean = false;
  private enterVRHandler: (() => void) | null = null;
  private orientationPermissionHandler: (() => void) | null = null;
  private xrSpawnCleanup: (() => void) | null = null;
  private exitVRHandler: (() => void) | null = null;
  private portalHandler: ((evt: Event) => void) | null = null;
  private menuPedestalHandler: (() => void) | null = null;
  private tapOutsideHudHandler: (() => void) | null = null;
  private readonly transitionStateMachine: RoomTransitionStateMachine;
  private readonly roomAssetCache: RoomAssetCache;
  private readonly mediaProvider: RoomMediaProvider;
  private readonly audioPreferencesStore: AudioPreferencesStore;
  private readonly reticlePreferencesStore: ReticlePreferencesStore;
  private readonly performancePreferencesStore: PerformancePreferencesStore;
  private readonly audioEngine: AudioEngine;
  private readonly videoController: ExperienceVideoControllerPort;
  private hasActiveExperienceSession: boolean = false;
  private settingsBtnEl: HTMLButtonElement | null = null;
  private settingsModalEl: HTMLElement | null = null;
  private settingsMusicBars: HTMLButtonElement[] = [];
  private settingsMusicValueEl: HTMLElement | null = null;
  private settingsEffectsBars: HTMLButtonElement[] = [];
  private settingsEffectsValueEl: HTMLElement | null = null;
  private settingsMasterBtnEl: HTMLButtonElement | null = null;
  private perfConfirmModalEl: HTMLElement | null = null;
  private perfConfirmTitleEl: HTMLElement | null = null;
  private portraitGuardEl: HTMLElement | null = null;
  private portraitGuardTitleEl: HTMLElement | null = null;
  private portraitGuardDescEl: HTMLElement | null = null;
  private cardboardOverlayEl: HTMLElement | null = null;
  private pendingPerfMode: PerformanceMode | null = null;
  private unsubscribeAudioPrefs: (() => void) | null = null;
  private unsubscribePerfPrefs: (() => void) | null = null;
  private unsubscribeOrientation: (() => void) | null = null;
  private readonly orientationController: LandscapeOrientationController;
  private readonly vrPresentationResolver?: VrPresentationResolverFn;
  private readonly cardboardStereoSession: CardboardStereoSession;
  private iosOrientationSync: IosOrientationSync | null = null;
  private readonly offlineMediaSyncController: OfflinePrepControllerPort;
  private offlinePrepPanelHandle: OfflinePrepPanelHandle | null = null;
  private lastSyncedViewportSize: { width: number; height: number } | null = null;
  private perfTransitionEpoch = 0;

  constructor(
    dispatch: NavigationDispatcher,
    viewMode: string = "vr",
    transitionStateMachine?: RoomTransitionStateMachine,
    roomAssetCache?: RoomAssetCache,
    mediaProvider?: RoomMediaProvider,
    audioPreferencesStore?: AudioPreferencesStore,
    audioEngine?: AudioEngine,
    videoController?: ExperienceVideoControllerPort,
    reticlePreferencesStore?: ReticlePreferencesStore,
    performancePreferencesStore?: PerformancePreferencesStore,
    orientationController?: LandscapeOrientationController,
    vrPresentationResolver?: VrPresentationResolverFn,
    cardboardStereoSession?: CardboardStereoSession,
    iosOrientationSync?: IosOrientationSync,
    offlineMediaSyncController?: OfflinePrepControllerPort,
  ) {
    this.dispatch = dispatch;
    this.viewMode = viewMode;
    this.transitionStateMachine =
      transitionStateMachine ?? new RoomTransitionStateMachine();
    this.roomAssetCache = roomAssetCache ?? new RoomAssetCache();
    this.mediaProvider = mediaProvider ?? getSharedMediaCatalogClient();
    this.audioPreferencesStore =
      audioPreferencesStore ?? getSharedAudioPreferencesStore();
    this.reticlePreferencesStore =
      reticlePreferencesStore ?? getSharedReticlePreferencesStore();
    this.performancePreferencesStore =
      performancePreferencesStore ?? getSharedPerformancePreferencesStore();
    this.audioEngine = audioEngine ?? getSharedAudioEngine();
    this.videoController = videoController ?? getSharedVideoController();
    this.orientationController =
      orientationController ?? new LandscapeOrientationController();
    this.vrPresentationResolver = vrPresentationResolver;
    this.cardboardStereoSession =
      cardboardStereoSession ?? new CardboardStereoSession();
    this.iosOrientationSync = iosOrientationSync ?? null;
    this.offlineMediaSyncController =
      offlineMediaSyncController ?? getSharedOfflineMediaSyncController();
  }

  public getTransitionStateMachine(): RoomTransitionStateMachine {
    return this.transitionStateMachine;
  }

  public setViewMode(viewMode: string): void {
    this.viewMode = viewMode;
    this.synchronizeDomHud();
    if (
      typeof document !== "undefined" &&
      this.container?.classList.contains(UI_CLASSES.SCREEN_ACTIVE)
    ) {
      const scene = document.querySelector<AFrameSceneElement>("a-scene");
      if (this.viewMode === ViewMode.TOUCH_2D) {
        this.recordSyncedViewportSize();
        void this.orientationController.activate2D();
      } else {
        this.lastSyncedViewportSize = null;
        void this.orientationController.deactivate();
      }
      if (scene) {
        this.synchronizeCameraFov(scene);
        this.synchronizeSpatialHud(scene);
      }
    }
  }

  public synchronizeRoomPresentation(roomId: RoomId): void {
    if (typeof document !== "undefined") {
      const hudEl = document.getElementById(VR_HUD_ELEMENT_IDS.HUD_ROOT);
      if (hudEl) {
        const hudComp = (
          hudEl as unknown as {
            components?: Record<string, VrHologramHudComponentInstance>;
          }
        ).components?.["cv-vr-hologram-hud"];
        if (hudComp && typeof hudComp.setRoomTitle === "function") {
          hudComp.setRoomTitle(roomId);
        }
      }

      const cursorEl = document.querySelector("a-cursor");
      const reticleComp = (
        cursorEl as unknown as {
          components?: Record<
            string,
            { setAccentColor?: (color: string) => void }
          >;
        } | null
      )?.components?.["cv-gaze-reticle"];
      const accentColor =
        ROOM_PORTAL_ACCENTS[roomId] ?? ROOM_PORTAL_ACCENTS[DEFAULT_ROOM_ID];
      if (reticleComp && typeof reticleComp.setAccentColor === "function") {
        reticleComp.setAccentColor(accentColor);
      }
    }
  }

  public mount(parent: HTMLElement): void {
    if (this.container) {
      return;
    }

    const hudOverlay = document.createElement("div");
    hudOverlay.className = `${UI_CLASSES.SCREEN_CONTAINER} cv-screen--experience`;
    hudOverlay.setAttribute("data-screen-id", this.id);

    const topBar = document.createElement("div");
    topBar.className = "cv-hud-topbar";

    const actionsGroup = document.createElement("div");
    actionsGroup.className = "cv-hud-topbar-actions";

    const settingsButton = document.createElement("button");
    settingsButton.type = "button";
    settingsButton.className = `${UI_CLASSES.BUTTON_OUTLINE} ${UI_CLASSES.HUD_SETTINGS_BTN}`;
    settingsButton.setAttribute("data-action", "open-settings");
    settingsButton.setAttribute("aria-expanded", "false");
    settingsButton.setAttribute("aria-label", UI_TEXT.EXPERIENCE_SETTINGS_BTN_ARIA);
    settingsButton.textContent = UI_TEXT.EXPERIENCE_SETTINGS_BTN;
    settingsButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.openSettingsModal();
    });
    this.settingsBtnEl = settingsButton;

    this.synchronizeRoomPresentation(
      ExhibitRoomBuilder.getActiveRoomId() ?? DEFAULT_ROOM_ID,
    );

    const exitButton = document.createElement("button");
    exitButton.type = "button";
    exitButton.className = `${UI_CLASSES.BUTTON_OUTLINE} cv-hud-exit-btn`;
    exitButton.setAttribute("data-action", "request-exit");

    const exitLabel = document.createElement("span");
    exitLabel.textContent = `✕ ${UI_TEXT.EXPERIENCE_EXIT_HUD}`;
    exitButton.appendChild(exitLabel);

    exitButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.dispatch(NavigationAction.REQUEST_EXIT);
    });

    actionsGroup.append(settingsButton, exitButton);
    topBar.append(actionsGroup);

    const settingsModal = this.buildSettingsModal();
    const perfConfirmModal = this.buildPerfConfirmModal();
    const portraitGuard = this.buildPortraitGuard();
    const cardboardOverlay = this.buildCardboardOverlay();
    hudOverlay.append(
      topBar,
      settingsModal,
      perfConfirmModal,
      portraitGuard,
      cardboardOverlay,
    );

    parent.appendChild(hudOverlay);
    this.container = hudOverlay;
    this.topBarEl = topBar;
    this.portraitGuardEl = portraitGuard;
    this.cardboardOverlayEl = cardboardOverlay;
    this.unsubscribeOrientation = this.orientationController.subscribe(
      (snapshot, previousGuardVisible) => {
        if (this.portraitGuardEl) {
          this.portraitGuardEl.hidden = !snapshot.shouldShowPortraitGuard;
        }
        this.syncCardboardOverlayVisibility(snapshot);
        if (snapshot.active && typeof document !== "undefined") {
          const scene = document.querySelector<AFrameSceneElement>("a-scene");
          if (scene) {
            this.synchronizeCameraFov(scene, snapshot);
            const hasDims =
              typeof snapshot.width === "number" &&
              typeof snapshot.height === "number" &&
              snapshot.width > 0 &&
              snapshot.height > 0;
            const dimsChanged =
              hasDims &&
              (this.lastSyncedViewportSize === null ||
                this.lastSyncedViewportSize.width !== snapshot.width ||
                this.lastSyncedViewportSize.height !== snapshot.height);
            if (
              (previousGuardVisible && !snapshot.shouldShowPortraitGuard) ||
              dimsChanged
            ) {
              if (hasDims) {
                this.lastSyncedViewportSize = {
                  width: snapshot.width!,
                  height: snapshot.height!,
                };
              }
              if (
                previousGuardVisible &&
                !snapshot.shouldShowPortraitGuard &&
                this.cardboardStereoSession.isActive() &&
                typeof window !== "undefined" &&
                typeof window.scrollTo === "function"
              ) {
                window.scrollTo(
                  0,
                  CARDBOARD_STEREO_TOKENS.SAFARI_SCROLL_NUDGE_Y_PX,
                );
              }
              if (typeof scene.resize === "function") {
                scene.resize();
              }
              this.applyRendererPixelRatio(scene);
            }
          }
        }
      },
    );
    this.synchronizeDomHud();
    this.setupSceneListeners();
  }

  private buildPortraitGuard(): HTMLElement {
    const backdrop = document.createElement("div");
    backdrop.className = UI_CLASSES.PORTRAIT_GUARD_BACKDROP;
    backdrop.setAttribute("data-portrait-guard", "true");
    backdrop.setAttribute("role", "alertdialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.hidden = true;

    const card = document.createElement("div");
    card.className = `${UI_CLASSES.NIERIKA_DIALOG} ${UI_CLASSES.PORTRAIT_GUARD_CARD}`;

    const icon = document.createElement("img");
    icon.className = UI_CLASSES.PORTRAIT_GUARD_ICON;
    icon.src = CULTURAL_ASSETS.PORTRAIT_ROTATE_ICON;
    icon.alt = UI_TEXT.PORTRAIT_GUARD_ICON_ALT;

    const title = document.createElement("h2");
    title.className = `cv-title ${UI_CLASSES.PORTRAIT_GUARD_TITLE}`;
    title.textContent = UI_TEXT.PORTRAIT_GUARD_TITLE;
    this.portraitGuardTitleEl = title;

    const desc = document.createElement("p");
    desc.className = `cv-description ${UI_CLASSES.PORTRAIT_GUARD_DESC}`;
    desc.textContent = UI_TEXT.PORTRAIT_GUARD_DESC;
    this.portraitGuardDescEl = desc;

    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.className = `${UI_CLASSES.BUTTON_OUTLINE} ${UI_CLASSES.PORTRAIT_GUARD_EXIT_BTN}`;
    exitBtn.setAttribute("data-action", "portrait-guard-exit");
    exitBtn.textContent = UI_TEXT.PORTRAIT_GUARD_EXIT_BTN;
    exitBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      this.dispatch(NavigationAction.REQUEST_EXIT);
    });

    card.append(icon, title, desc, exitBtn);
    backdrop.appendChild(card);
    return backdrop;
  }

  private buildCardboardOverlay(): HTMLElement {
    const overlay = document.createElement("div");
    overlay.className = UI_CLASSES.CARDBOARD_OVERLAY;
    overlay.setAttribute("data-cardboard-overlay", "true");
    overlay.hidden = true;

    const divider = document.createElement("div");
    divider.className = UI_CLASSES.CARDBOARD_DIVIDER;
    divider.setAttribute("aria-hidden", "true");

    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.className = UI_CLASSES.CARDBOARD_EXIT_BTN;
    exitBtn.setAttribute("data-action", "cardboard-exit-vr");
    exitBtn.setAttribute("aria-label", UI_TEXT.CARDBOARD_EXIT_ARIA);
    exitBtn.textContent = UI_TEXT.SETTINGS_MODAL_CLOSE_GLYPH;
    exitBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      this.isProgrammaticExit = false;
      this.iosOrientationSync?.stop();
      if (this.cardboardOverlayEl) {
        this.cardboardOverlayEl.hidden = true;
      }
      if (!this.cardboardStereoSession.exit()) {
        this.dispatch(NavigationAction.REQUEST_EXIT);
      }
    });

    overlay.append(divider, exitBtn);
    return overlay;
  }

  private syncPortraitGuardCopy(): void {
    const isVr = this.viewMode === ViewMode.VR;
    if (this.portraitGuardTitleEl) {
      this.portraitGuardTitleEl.textContent = isVr
        ? UI_TEXT.PORTRAIT_GUARD_VR_TITLE
        : UI_TEXT.PORTRAIT_GUARD_TITLE;
    }
    if (this.portraitGuardDescEl) {
      this.portraitGuardDescEl.textContent = isVr
        ? UI_TEXT.PORTRAIT_GUARD_VR_DESC
        : UI_TEXT.PORTRAIT_GUARD_DESC;
    }
  }

  private syncCardboardOverlayVisibility(
    snapshot?: LandscapeGuardSnapshot,
  ): void {
    if (!this.cardboardOverlayEl) {
      return;
    }
    const activeSnapshot = snapshot ?? this.orientationController.getSnapshot();
    const shouldShow =
      this.cardboardStereoSession.isActive() &&
      !activeSnapshot.shouldShowPortraitGuard;
    this.cardboardOverlayEl.hidden = !shouldShow;
  }

  public unmount(): void {
    this.iosOrientationSync?.stop();
    this.unsubscribeOrientation?.();
    this.unsubscribeOrientation = null;
    this.lastSyncedViewportSize = null;
    void this.orientationController.deactivate();
    this.portraitGuardEl = null;
    this.portraitGuardTitleEl = null;
    this.portraitGuardDescEl = null;
    this.cardboardOverlayEl = null;
    this.teardownSceneListeners();
    this.teardownSettingsModal();
    this.hasVisitedLobby = false;
    this.pendingInitialLobbyVrAlign = false;
    this.topBarEl = null;
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
  }

  public show(): void {
    this.isProgrammaticExit = false;
    this.hasActiveExperienceSession = true;
    if (this.container) {
      this.container.classList.add(UI_CLASSES.SCREEN_ACTIVE);
      this.container.classList.remove(UI_CLASSES.SCREEN_HIDDEN);
    }
    const activeRoomId =
      ExhibitRoomBuilder.getActiveRoomId() ?? DEFAULT_ROOM_ID;
    this.synchronizeRoomPresentation(activeRoomId);
    this.synchronizeDomHud();
    this.syncPortraitGuardCopy();
    if (this.viewMode === ViewMode.TOUCH_2D) {
      this.recordSyncedViewportSize();
      void this.orientationController.activate2D();
    } else {
      this.lastSyncedViewportSize = null;
      void this.orientationController.deactivate();
    }
    this.setupSceneListeners();
    this.toggleSceneLifecycle(true);
    if (this.audioEngine === getSharedAudioEngine()) {
      getSharedAmbiencePlayer();
      getSharedMusicPlayer();
    }
    this.audioEngine.activateExperience(activeRoomId);
    void getSharedSfxPlayer().preloadAll();
    if (typeof document !== "undefined") {
      const scene = document.querySelector<AFrameSceneElement>("a-scene");
      if (scene) {
        this.synchronizeCameraFov(scene);
        ensureSpatialAudioListener(scene);
        this.synchronizeSpatialHud(scene);
      }
    }
  }

  public retainBackground(): void {
    this.closeSettingsModal();
    this.lastSyncedViewportSize = null;
    void this.orientationController.deactivate();
    this.audioEngine.deactivateExperience();
    this.videoController.pauseIfPlaying();
    if (this.container) {
      this.container.classList.remove(UI_CLASSES.SCREEN_ACTIVE);
      this.container.classList.add(UI_CLASSES.SCREEN_HIDDEN);
    }
    if (typeof document === "undefined") {
      return;
    }
    const scene = document.querySelector<AFrameSceneElement>("a-scene");
    if (!scene) {
      return;
    }

    this.disableSpatialHud(scene);
    scene.style.display = "block";
    if (scene.classList && typeof scene.classList.add === "function") {
      scene.classList.add(UI_CLASSES.SCENE_ACTIVE);
    }
    ExhibitRoomBuilder.ensureRoom(scene, this.viewMode, this.mediaProvider);
    this.safeProgrammaticExitVR(scene, () => {
      this.sanitize2DViewport(scene);
      if (typeof scene.pause === "function") {
        scene.pause();
      }
    });
  }

  public hide(): void {
    if (this.hasActiveExperienceSession) {
      this.resetExperience();
      return;
    }
    this.closeSettingsModal();
    this.lastSyncedViewportSize = null;
    void this.orientationController.deactivate();
    this.audioEngine.deactivateExperience();
    if (this.container) {
      this.container.classList.remove(UI_CLASSES.SCREEN_ACTIVE);
      this.container.classList.add(UI_CLASSES.SCREEN_HIDDEN);
    }
    if (typeof document !== "undefined") {
      const scene = document.querySelector<AFrameSceneElement>("a-scene");
      if (scene) {
        this.disableSpatialHud(scene);
      }
    }
    this.toggleSceneLifecycle(false);
  }

  /**
   * Fully tears down the active experience session, restoring default room, camera/rig orientation,
   * media decoder release, audio suspension, and default audio preferences before next entry.
   */
  public resetExperience(): void {
    this.perfTransitionEpoch += 1;
    this.hasActiveExperienceSession = false;
    this.closeSettingsModal();
    this.lastSyncedViewportSize = null;
    void this.orientationController.deactivate();
    this.audioEngine.deactivateExperience();
    this.videoController.stopAndRelease();
    this.audioPreferencesStore.reset();
    this.reticlePreferencesStore.reset();
    this.performancePreferencesStore.reset();
    this.teardownSceneListeners();

    if (this.container) {
      this.container.classList.remove(UI_CLASSES.SCREEN_ACTIVE);
      this.container.classList.add(UI_CLASSES.SCREEN_HIDDEN);
    }

    const scene =
      typeof document !== "undefined"
        ? document.querySelector<AFrameSceneElement>("a-scene")
        : null;
    if (scene) {
      this.disableSpatialHud(scene);
      ExhibitRoomBuilder.resetToDefaultRoom(scene);
      this.resetCameraAndRigOrientation(scene);
    } else {
      ExhibitRoomBuilder.resetToDefaultRoom(null);
    }

    this.transitionStateMachine.reset(DEFAULT_ROOM_ID);
    this.hasVisitedLobby = false;
    this.pendingInitialLobbyVrAlign = false;
    this.synchronizeRoomPresentation(DEFAULT_ROOM_ID);
    this.toggleSceneLifecycle(false);
  }

  public getElement(): HTMLElement | null {
    return this.container;
  }

  public transitionToRoom(targetRoomId: RoomId): boolean {
    if (typeof document === "undefined") {
      return false;
    }
    const scene = document.querySelector<AFrameSceneElement>("a-scene");
    if (!scene) {
      return false;
    }

    const sourceRoomId = this.transitionStateMachine.getActiveRoomId();
    const started = this.transitionStateMachine.triggerTransition(targetRoomId);
    if (!started) {
      return false;
    }
    getSharedSfxPlayer().play(SfxId.PORTAL_WHOOSH);

    // 1. Abort any active exhibit inspection and dismiss any open 3D HUD
    getSharedInspectionController().abortActiveInspection();
    const hudEl = scene.querySelector(`#${VR_HUD_ELEMENT_IDS.HUD_ROOT}`);
    if (hudEl) {
      const hudComp = (
        hudEl as unknown as {
          components?: Record<string, VrHologramHudComponentInstance>;
        }
      ).components?.["cv-vr-hologram-hud"];
      hudComp?.dismiss();
    }
    const tapEl = scene.querySelector(`#${VR_HUD_ELEMENT_IDS.TAP_TRIGGER}`);
    const tapComp = (
      tapEl as unknown as {
        components?: Record<string, VrTapTriggerComponentInstance>;
      } | null
    )?.components?.["cv-vr-tap-trigger"];
    tapComp?.setTransitionIdle(false);

    // 2. Lock gaze & touch raycasters during transition to prevent interaction glitches
    const cursor = scene.querySelector("a-cursor");
    if (cursor) {
      cursor.setAttribute("raycaster", "objects: none");
    }
    const touchEl = scene.querySelector(`#${RETICLE_TOKENS.TOUCH_RAYCASTER_ID}`);
    if (touchEl) {
      touchEl.setAttribute("cv-touch-raycaster", "enabled: false");
      const touchComp = (
        touchEl as unknown as {
          components?: Record<string, TouchRaycasterComponentInstance>;
        }
      ).components?.["cv-touch-raycaster"];
      touchComp?.setEnabled(false);
    }

    // 3. Ensure camera curtain exists on active camera
    const cameraEl =
      scene.querySelector("a-camera") || scene.querySelector("[camera]");
    const curtainEl = cameraEl ? ensureCameraCurtain(cameraEl) : null;
    const aframeCurtain = curtainEl as unknown as {
      components?: Record<string, CameraCurtainComponentInstance>;
    };
    const curtain = aframeCurtain?.components?.["cv-camera-curtain"];

    if (curtain && typeof curtain.fadeOut === "function") {
      this.audioEngine.notifyCurtainFadeOut();
      const finishSwap = () => {
        this.synchronizeRoomPresentation(targetRoomId);
        this.transitionStateMachine.notifyRoomReady();
        this.audioEngine.notifyCurtainFadeIn(targetRoomId);

        // 5. Fade curtain back in to reveal target room
        curtain.fadeIn(() => {
          this.transitionStateMachine.notifyFadeInComplete();
          tapComp?.setTransitionIdle(true);
          this.synchronizePointerMode(scene);
        });
      };

      curtain.fadeOut(() => {
        this.transitionStateMachine.notifyFadeOutComplete();

        const performSwap = () => {
          // 4. Mount target room and orient camera rig under blackout before curtain opens
          const roomGroup = ExhibitRoomBuilder.mountRoom(
            scene,
            targetRoomId,
            this.viewMode,
            this.mediaProvider,
          );
          this.applyContextualCameraOrientation(
            scene,
            targetRoomId,
            sourceRoomId,
          );
          const skyEl = scene.querySelector("a-sky");

          const hasAFrame =
            typeof globalThis !== "undefined" &&
            Boolean((globalThis as unknown as { AFRAME?: unknown }).AFRAME);

          if (hasAFrame) {
            void ExhibitRoomBuilder.waitForRoomReady(roomGroup, skyEl).then(
              finishSwap,
            );
          } else {
            finishSwap();
          }
        };

        void this.roomAssetCache
          .ensureRoomAssets(targetRoomId, this.mediaProvider)
          .finally(performSwap);
      });
    } else {
      // Direct synchronous execution fallback (headless or no animation support)
      this.audioEngine.notifyCurtainFadeOut();
      this.transitionStateMachine.notifyFadeOutComplete();
      ExhibitRoomBuilder.mountRoom(
        scene,
        targetRoomId,
        this.viewMode,
        this.mediaProvider,
      );
      this.applyContextualCameraOrientation(scene, targetRoomId, sourceRoomId);
      this.synchronizeRoomPresentation(targetRoomId);
      this.transitionStateMachine.notifyRoomReady();
      this.audioEngine.notifyCurtainFadeIn(targetRoomId);
      this.transitionStateMachine.notifyFadeInComplete();
      tapComp?.setTransitionIdle(true);
      this.synchronizePointerMode(scene);
    }

    return true;
  }

  private toggleSceneLifecycle(active: boolean): void {
    if (typeof document === "undefined") {
      return;
    }
    const scene = document.querySelector<AFrameSceneElement>("a-scene");
    if (!scene) {
      return;
    }

    if (active) {
      scene.style.display = "block";
      if (scene.classList && typeof scene.classList.add === "function") {
        scene.classList.add(UI_CLASSES.SCENE_ACTIVE);
      }
      const roomGroup = ExhibitRoomBuilder.ensureRoom(
        scene,
        this.viewMode,
        this.mediaProvider,
      );
      const activeRoomId = ExhibitRoomBuilder.getActiveRoomId() ?? DEFAULT_ROOM_ID;
      if (!this.hasVisitedLobby && activeRoomId === RoomId.LOBBY) {
        this.applyContextualCameraOrientation(scene, RoomId.LOBBY, null);
      }

      // Attach curtain to camera on scene activation and fade in smoothly
      const cameraEl =
        scene.querySelector("a-camera") || scene.querySelector("[camera]");
      if (cameraEl) {
        const curtainEl = ensureCameraCurtain(cameraEl);
        const aframeCurtain = curtainEl as unknown as {
          components?: Record<string, CameraCurtainComponentInstance>;
        };
        const curtain = aframeCurtain?.components?.["cv-camera-curtain"];
        if (curtain && typeof curtain.fadeIn === "function") {
          curtain.setOpacity(1);
          curtainEl.setAttribute("visible", "true");
          const skyEl = scene.querySelector("a-sky");
          const hasAFrame =
            typeof globalThis !== "undefined" &&
            Boolean((globalThis as unknown as { AFRAME?: unknown }).AFRAME);

          if (hasAFrame) {
            void ExhibitRoomBuilder.waitForRoomReady(roomGroup, skyEl).then(
              () => {
                curtain.fadeIn();
              },
            );
          } else {
            curtain.fadeIn();
          }
        }
      }

      if (typeof scene.play === "function") {
        scene.play();
      }
      if (this.viewMode === "vr") {
        this.activateVrPresentation(scene);
      } else {
        this.safeProgrammaticExitVR(scene, () => {
          this.sanitize2DViewport(scene);
        });
      }
      if (this.viewMode === "2d") {
        this.synchronizeViewport(scene);
      }
    } else {
      this.safeProgrammaticExitVR(scene);
      scene.style.display = "none";
      if (scene.classList && typeof scene.classList.remove === "function") {
        scene.classList.remove(UI_CLASSES.SCENE_ACTIVE);
      }
      if (typeof scene.pause === "function") {
        scene.pause();
      }
    }
  }

  private activateVrPresentation(scene: AFrameSceneElement): void {
    if (this.vrPresentationResolver) {
      const resolved = this.vrPresentationResolver();
      if (typeof resolved === "string") {
        this.applyResolvedVrMode(scene, resolved);
      } else {
        void resolved.then((mode) => {
          if (
            !this.hasActiveExperienceSession ||
            this.viewMode !== ViewMode.VR
          ) {
            return;
          }
          this.applyResolvedVrMode(scene, mode);
        });
      }
      return;
    }

    const hasXr =
      typeof navigator !== "undefined" &&
      Boolean((navigator as Navigator & { xr?: unknown }).xr);
    const ua = typeof navigator !== "undefined" ? (navigator.userAgent ?? "") : "";
    const isTouchMac =
      typeof navigator !== "undefined" &&
      typeof navigator.maxTouchPoints === "number" &&
      navigator.maxTouchPoints > 1 &&
      /Macintosh/i.test(ua);
    const isMobile = isMobileUserAgent(ua) || isTouchMac;

    if (!hasXr && isMobile) {
      const mode = resolveVrPresentationMode({
        hasNavigatorXr: false,
        supportsImmersiveVr: false,
        isMobile: true,
        isSecureContext:
          typeof window === "undefined" || window.isSecureContext !== false,
      });
      this.applyResolvedVrMode(scene, mode);
      return;
    }

    this.invokeNativeEnterVR(scene, isMobile);
  }

  private applyResolvedVrMode(
    scene: AFrameSceneElement,
    mode: VrPresentationMode,
  ): void {
    if (mode === VR_PRESENTATION_MODE.CARDBOARD_STEREO) {
      this.enterCardboardStereo(scene);
      return;
    }
    if (mode === VR_PRESENTATION_MODE.UNSUPPORTED_INSECURE) {
      this.handleEnterVrFallbackOrientation(scene);
      return;
    }
    this.invokeNativeEnterVR(scene, false);
  }

  private enterCardboardStereo(scene: AFrameSceneElement): void {
    const entered = this.cardboardStereoSession.enter(
      scene as unknown as CardboardStereoSceneLike,
    );
    if (!entered) {
      this.handleEnterVrFallbackOrientation(scene);
      return;
    }
    this.syncPortraitGuardCopy();
    this.orientationController.activateVrFallback();
    this.syncCardboardOverlayVisibility();
    this.startIosOrientationSync(scene);
  }

  private startIosOrientationSync(scene: AFrameSceneElement): void {
    if (!this.iosOrientationSync) {
      this.iosOrientationSync = new IosOrientationSync({
        getMagicWindowControls: () => {
          const cameraEl =
            scene.querySelector("a-camera") || scene.querySelector("[camera]");
          const lookControls = (
            cameraEl as unknown as {
              components?: Record<
                string,
                { magicWindowControls?: MagicWindowControlsLike }
              >;
            } | null
          )?.components?.["look-controls"];
          return lookControls?.magicWindowControls ?? null;
        },
        resizeScene: () => {
          scene.resize?.();
        },
      });
    }
    this.iosOrientationSync.start();
  }

  private invokeNativeEnterVR(
    scene: AFrameSceneElement,
    allowMobileCardboardFallback: boolean,
  ): void {
    if (typeof scene.enterVR !== "function") {
      return;
    }
    try {
      const result = scene.enterVR();
      if (result && typeof (result as Promise<void>).catch === "function") {
        (result as Promise<void>).catch((err: unknown) => {
          console.warn("[ExperienceScreenView] enterVR rejected:", err);
          if (allowMobileCardboardFallback) {
            void detectVrPresentationMode().then((mode) => {
              if (
                this.hasActiveExperienceSession &&
                this.viewMode === ViewMode.VR &&
                mode === VR_PRESENTATION_MODE.CARDBOARD_STEREO
              ) {
                this.enterCardboardStereo(scene);
              } else {
                this.handleEnterVrFallbackOrientation(scene);
              }
            });
            return;
          }
          this.handleEnterVrFallbackOrientation(scene);
        });
      }
    } catch (err: unknown) {
      console.warn("[ExperienceScreenView] enterVR error:", err);
      if (allowMobileCardboardFallback) {
        this.enterCardboardStereo(scene);
        return;
      }
      this.handleEnterVrFallbackOrientation(scene);
    }
  }

  private safeProgrammaticExitVR(
    scene: AFrameSceneElement,
    onComplete?: () => void,
  ): void {
    this.iosOrientationSync?.stop();
    if (this.cardboardOverlayEl) {
      this.cardboardOverlayEl.hidden = true;
    }
    if (this.cardboardStereoSession.isActive()) {
      this.isProgrammaticExit = true;
      try {
        this.cardboardStereoSession.exit();
      } finally {
        this.isProgrammaticExit = false;
      }
      if (onComplete) {
        onComplete();
      }
      return;
    }
    if (
      typeof scene.exitVR !== "function" ||
      (typeof scene.is === "function" && !scene.is("vr-mode"))
    ) {
      if (onComplete) {
        onComplete();
      }
      return;
    }
    this.isProgrammaticExit = true;
    try {
      const result = scene.exitVR();
      if (result && typeof (result as Promise<void>).then === "function") {
        (result as Promise<void>)
          .catch((err: unknown) => {
            console.warn("[ExperienceScreenView] exitVR rejected:", err);
          })
          .finally(() => {
            this.isProgrammaticExit = false;
            if (onComplete) {
              onComplete();
            }
          });
      } else {
        this.isProgrammaticExit = false;
        if (onComplete) {
          onComplete();
        }
      }
    } catch {
      this.isProgrammaticExit = false;
      if (onComplete) {
        onComplete();
      }
    }
  }

  private setupSceneListeners(): void {
    if (typeof document === "undefined") {
      return;
    }
    const scene = document.querySelector<AFrameSceneElement>("a-scene");
    if (!scene || typeof scene.addEventListener !== "function") {
      return;
    }

    if (!this.enterVRHandler) {
      this.enterVRHandler = () => {
        if (!this.pendingInitialLobbyVrAlign) {
          return;
        }
        const activeRoomId =
          ExhibitRoomBuilder.getActiveRoomId() ?? DEFAULT_ROOM_ID;
        if (activeRoomId !== RoomId.LOBBY) {
          this.pendingInitialLobbyVrAlign = false;
          return;
        }
        this.pendingInitialLobbyVrAlign = false;
        this.alignInitialLobbyVrSpawn(scene);
      };
      scene.addEventListener("enter-vr", this.enterVRHandler);
    }

    if (!this.orientationPermissionHandler) {
      this.orientationPermissionHandler = () => {
        const activeRoomId =
          ExhibitRoomBuilder.getActiveRoomId() ?? DEFAULT_ROOM_ID;
        if (activeRoomId !== RoomId.LOBBY || this.viewMode !== ViewMode.VR) {
          return;
        }
        const cameraEl =
          scene.querySelector("a-camera") || scene.querySelector("[camera]");
        this.resetLocalLookControlsAndCamera(cameraEl);
        this.applyRigYawRad(scene, LOBBY_ENTRY_YAW_RAD);
      };
      scene.addEventListener(
        "deviceorientationpermissiongranted",
        this.orientationPermissionHandler,
      );
    }

    if (!this.exitVRHandler) {
      this.exitVRHandler = () => {
        if (this.isProgrammaticExit) {
          return;
        }
        if (this.viewMode === "vr") {
          this.dispatch(NavigationAction.REQUEST_EXIT);
        }
      };
      scene.addEventListener("exit-vr", this.exitVRHandler);
    }

    if (!this.portalHandler) {
      this.portalHandler = (evt: Event) => {
        const detail = (evt as CustomEvent<PortalActivatedEventDetail>).detail;
        if (detail?.targetRoomId) {
          this.transitionToRoom(detail.targetRoomId);
        }
      };
      scene.addEventListener(PORTAL_ACTIVATED_EVENT, this.portalHandler);
    }

    if (!this.menuPedestalHandler) {
      this.menuPedestalHandler = () => {
        if (
          this.viewMode !== "vr" ||
          this.transitionStateMachine.getState() !== RoomTransitionState.IDLE
        ) {
          return;
        }
        const hudEl = ensureVrHologramHud(scene);
        const hudComp = (
          hudEl as unknown as {
            components?: Record<string, VrHologramHudComponentInstance>;
          }
        ).components?.["cv-vr-hologram-hud"];
        if (hudComp) {
          if (hudComp.isOpen) {
            hudComp.dismiss();
          } else {
            hudComp.summon();
          }
        } else {
          const isVisible = hudEl.getAttribute("visible") === "true";
          hudEl.setAttribute("visible", isVisible ? "false" : "true");
        }
      };
      scene.addEventListener(
        VR_MENU_PEDESTAL_ACTIVATED_EVENT,
        this.menuPedestalHandler,
      );
    }

    if (!this.tapOutsideHudHandler) {
      this.tapOutsideHudHandler = () => {
        if (this.viewMode !== "vr") {
          return;
        }
        const hudEl = scene.querySelector(`#${VR_HUD_ELEMENT_IDS.HUD_ROOT}`);
        const hudComp = (
          hudEl as unknown as {
            components?: Record<string, VrHologramHudComponentInstance>;
          } | null
        )?.components?.["cv-vr-hologram-hud"];
        if (hudComp?.isOpen) {
          hudComp.dismiss();
        }
      };
      scene.addEventListener(
        VR_TAP_OUTSIDE_HUD_EVENT,
        this.tapOutsideHudHandler,
      );
    }
  }

  private teardownSceneListeners(): void {
    if (typeof document === "undefined") {
      return;
    }
    const scene = document.querySelector<AFrameSceneElement>("a-scene");
    if (!scene || typeof scene.removeEventListener !== "function") {
      return;
    }

    this.clearXrSpawnCleanup();

    if (this.enterVRHandler) {
      scene.removeEventListener("enter-vr", this.enterVRHandler);
      this.enterVRHandler = null;
    }

    if (this.orientationPermissionHandler) {
      scene.removeEventListener(
        "deviceorientationpermissiongranted",
        this.orientationPermissionHandler,
      );
      this.orientationPermissionHandler = null;
    }

    if (this.exitVRHandler) {
      scene.removeEventListener("exit-vr", this.exitVRHandler);
      this.exitVRHandler = null;
    }

    if (this.portalHandler) {
      scene.removeEventListener(PORTAL_ACTIVATED_EVENT, this.portalHandler);
      this.portalHandler = null;
    }

    if (this.menuPedestalHandler) {
      scene.removeEventListener(
        VR_MENU_PEDESTAL_ACTIVATED_EVENT,
        this.menuPedestalHandler,
      );
      this.menuPedestalHandler = null;
    }

    if (this.tapOutsideHudHandler) {
      scene.removeEventListener(
        VR_TAP_OUTSIDE_HUD_EVENT,
        this.tapOutsideHudHandler,
      );
      this.tapOutsideHudHandler = null;
    }
  }

  private synchronizeDomHud(): void {
    if (!this.topBarEl) {
      return;
    }
    if (this.viewMode === "vr") {
      this.closePerfConfirmModal();
      this.closeSettingsModal();
      this.topBarEl.classList.add("cv-hud-topbar--hidden");
      this.topBarEl.setAttribute("aria-hidden", "true");
    } else {
      this.topBarEl.classList.remove("cv-hud-topbar--hidden");
      this.topBarEl.removeAttribute("aria-hidden");
    }
  }

  private buildSettingsModal(): HTMLElement {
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
      this.closeSettingsModal();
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
      const next = this.audioPreferencesStore.toggleMaster();
      if (next.masterEnabled) {
        void this.audioEngine.unlockFromUserGesture().then((unlocked) => {
          if (unlocked && this.audioPreferencesStore.getPreferences().masterEnabled) {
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
      if (this.audioPreferencesStore.getPreferences().masterEnabled) {
        void this.audioEngine.unlockFromUserGesture();
      }
      if (channel === "music") {
        this.audioPreferencesStore.setMusicVolume(nextVolume);
      } else {
        this.audioPreferencesStore.setEffectsVolume(nextVolume);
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
        const current = this.audioPreferencesStore.getPreferences();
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
        const current = this.audioPreferencesStore.getPreferences();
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
      store: this.performancePreferencesStore,
      onRequestToggle: (nextMode) => {
        this.openPerfConfirmModal(nextMode);
      },
    });

    const offlinePrepPanel = createOfflinePrepPanel(
      this.offlineMediaSyncController,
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
      this.closeSettingsModal();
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

    this.unsubscribeAudioPrefs = this.audioPreferencesStore.subscribe(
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

    this.unsubscribePerfPrefs = this.performancePreferencesStore.subscribe(
      () => {
        perfRow.sync();
      },
    );

    return backdrop;
  }

  private buildPerfConfirmModal(): HTMLElement {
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
        this.performancePreferencesStore.setMode(targetMode);
      } else {
        this.performancePreferencesStore.toggleMode();
      }
      this.applyPerformanceModeTransition();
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

  private openPerfConfirmModal(nextMode: PerformanceMode): void {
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

  private closePerfConfirmModal(): void {
    this.pendingPerfMode = null;
    if (this.perfConfirmModalEl) {
      this.perfConfirmModalEl.hidden = true;
    }
  }

  private applyPerformanceModeTransition(): void {
    this.closePerfConfirmModal();
    this.closeSettingsModal();
    if (typeof document === "undefined") {
      return;
    }
    const hudEl = document.getElementById(VR_HUD_ELEMENT_IDS.HUD_ROOT);
    const hudComp = (
      hudEl as unknown as {
        components?: Record<string, VrHologramHudComponentInstance>;
      } | null
    )?.components?.["cv-vr-hologram-hud"];
    if (hudComp) {
      hudComp.setPerformanceModeEnabled?.(
        this.performancePreferencesStore.isPerformanceMode(),
      );
      if (hudComp.isOpen) {
        hudComp.dismiss();
      }
    }
    const scene = document.querySelector<AFrameSceneElement>("a-scene");
    if (!scene) {
      return;
    }

    const activeRoomId =
      ExhibitRoomBuilder.getActiveRoomId() ?? DEFAULT_ROOM_ID;
    const epoch = ++this.perfTransitionEpoch;
    getSharedInspectionController().abortActiveInspection();

    const cameraEl =
      scene.querySelector("a-camera") || scene.querySelector("[camera]");
    const curtainEl = cameraEl ? ensureCameraCurtain(cameraEl) : null;
    const curtain = (
      curtainEl as unknown as {
        components?: Record<string, CameraCurtainComponentInstance>;
      } | null
    )?.components?.["cv-camera-curtain"];

    if (curtain && typeof curtain.fadeOut === "function") {
      this.disablePointerMode(scene);
      curtain.fadeOut(() => {
        if (this.perfTransitionEpoch !== epoch) {
          return;
        }
        const roomGroup = ExhibitRoomBuilder.mountRoom(
          scene,
          activeRoomId,
          this.viewMode,
          this.mediaProvider,
        );
        const reveal = () => {
          if (this.perfTransitionEpoch !== epoch) {
            return;
          }
          this.synchronizeRoomPresentation(activeRoomId);
          curtain.fadeIn(() => {
            if (this.perfTransitionEpoch !== epoch) {
              return;
            }
            this.synchronizePointerMode(scene);
          });
        };
        const hasAFrame =
          typeof globalThis !== "undefined" &&
          Boolean((globalThis as unknown as { AFRAME?: unknown }).AFRAME);
        if (hasAFrame) {
          void ExhibitRoomBuilder.waitForRoomReady(
            roomGroup,
            scene.querySelector("a-sky"),
          ).then(reveal);
        } else {
          reveal();
        }
      });
      return;
    }

    ExhibitRoomBuilder.mountRoom(
      scene,
      activeRoomId,
      this.viewMode,
      this.mediaProvider,
    );
    this.synchronizeRoomPresentation(activeRoomId);
    this.synchronizePointerMode(scene);
  }

  private openSettingsModal(): void {
    if (this.settingsModalEl) {
      this.settingsModalEl.hidden = false;
    }
    if (this.settingsBtnEl) {
      this.settingsBtnEl.setAttribute("aria-expanded", "true");
    }
  }

  private closeSettingsModal(): void {
    this.closePerfConfirmModal();
    if (this.settingsModalEl) {
      this.settingsModalEl.hidden = true;
    }
    if (this.settingsBtnEl) {
      this.settingsBtnEl.setAttribute("aria-expanded", "false");
    }
  }

  private teardownSettingsModal(): void {
    this.perfTransitionEpoch += 1;
    this.closePerfConfirmModal();
    this.unsubscribeAudioPrefs?.();
    this.unsubscribeAudioPrefs = null;
    this.unsubscribePerfPrefs?.();
    this.unsubscribePerfPrefs = null;
    this.offlinePrepPanelHandle?.dispose();
    this.offlinePrepPanelHandle = null;
    this.settingsBtnEl = null;
    this.settingsModalEl = null;
    this.perfConfirmModalEl = null;
    this.perfConfirmTitleEl = null;
    this.settingsMusicBars = [];
    this.settingsMusicValueEl = null;
    this.settingsEffectsBars = [];
    this.settingsEffectsValueEl = null;
    this.settingsMasterBtnEl = null;
  }

  private synchronizeSpatialHud(scene: AFrameSceneElement): void {
    const isVr = this.viewMode === "vr";
    const activeRoomId =
      ExhibitRoomBuilder.getActiveRoomId() ?? DEFAULT_ROOM_ID;

    const hudEl = ensureVrHologramHud(scene);
    hudEl.setAttribute(
      "cv-vr-hologram-hud",
      `enabled: ${isVr}; roomId: ${activeRoomId}`,
    );
    const hudComp = (
      hudEl as unknown as {
        components?: Record<string, VrHologramHudComponentInstance>;
      }
    ).components?.["cv-vr-hologram-hud"];
    if (hudComp) {
      hudComp.setEnabled(isVr);
      hudComp.setRoomTitle(activeRoomId);
      hudComp.setCallbacks({
        ...(hudComp.callbacks ?? {}),
        onToggleSound: () => {
          void this.audioEngine.unlockFromUserGesture();
          this.audioPreferencesStore.toggleMaster();
        },
        onTogglePerformance: () => {
          void this.audioEngine.unlockFromUserGesture();
          this.performancePreferencesStore.toggleMode();
          this.applyPerformanceModeTransition();
        },
      });
      hudComp.setSoundEnabled?.(
        this.audioPreferencesStore.getPreferences().masterEnabled,
      );
      hudComp.setPerformanceModeEnabled?.(
        this.performancePreferencesStore.isPerformanceMode(),
      );
    } else if (!isVr) {
      hudEl.setAttribute("visible", "false");
    }

    const tapEl = ensureVrTapTrigger(scene);
    tapEl.setAttribute("cv-vr-tap-trigger", `hudToggleEnabled: ${isVr}`);
    const tapComp = (
      tapEl as unknown as {
        components?: Record<string, VrTapTriggerComponentInstance>;
      }
    ).components?.["cv-vr-tap-trigger"];
    if (tapComp) {
      tapComp.setHudToggleEnabled(isVr);
      tapComp.setTransitionIdle(
        this.transitionStateMachine.getState() === RoomTransitionState.IDLE,
      );
    }

    this.synchronizePointerMode(scene);
  }

  private synchronizePointerMode(scene: AFrameSceneElement): void {
    const isVr = this.viewMode === ViewMode.VR;
    const isTransitionIdle =
      this.transitionStateMachine.getState() === RoomTransitionState.IDLE;

    const cursor = scene.querySelector("a-cursor");
    if (cursor) {
      cursor.setAttribute(
        "raycaster",
        isVr && isTransitionIdle ? "objects: .clickable" : "objects: none",
      );
      cursor.setAttribute("fuse", isVr ? "true" : "false");
      const reticleComp = (
        cursor as unknown as {
          components?: Record<string, GazeReticleComponentInstance>;
        }
      ).components?.["cv-gaze-reticle"];
      reticleComp?.setViewMode?.(this.viewMode);
    }

    const touchEl = ensureTouchRaycaster(scene);
    if (touchEl) {
      const enableTouch = !isVr && isTransitionIdle;
      touchEl.setAttribute("cv-touch-raycaster", `enabled: ${enableTouch}`);
      const touchComp = (
        touchEl as unknown as {
          components?: Record<string, TouchRaycasterComponentInstance>;
        }
      ).components?.["cv-touch-raycaster"];
      touchComp?.setEnabled(enableTouch);
    }

    setVrMenuPedestalViewMode(scene, isVr ? ViewMode.VR : ViewMode.TOUCH_2D);
  }

  private disablePointerMode(scene: AFrameSceneElement): void {
    setVrMenuPedestalViewMode(scene, ViewMode.TOUCH_2D);
    const cursor = scene.querySelector("a-cursor");
    if (cursor) {
      cursor.setAttribute("raycaster", "objects: none");
      cursor.setAttribute("fuse", "false");
      const reticleComp = (
        cursor as unknown as {
          components?: Record<string, GazeReticleComponentInstance>;
        }
      ).components?.["cv-gaze-reticle"];
      reticleComp?.setViewMode?.(ViewMode.TOUCH_2D);
    }

    const touchEl = scene.querySelector(`#${RETICLE_TOKENS.TOUCH_RAYCASTER_ID}`);
    if (touchEl) {
      touchEl.setAttribute("cv-touch-raycaster", "enabled: false");
      const touchComp = (
        touchEl as unknown as {
          components?: Record<string, TouchRaycasterComponentInstance>;
        }
      ).components?.["cv-touch-raycaster"];
      touchComp?.setEnabled(false);
    }
  }

  private disableSpatialHud(scene: AFrameSceneElement): void {
    const hudEl = scene.querySelector(`#${VR_HUD_ELEMENT_IDS.HUD_ROOT}`);
    if (hudEl) {
      hudEl.setAttribute("cv-vr-hologram-hud", "enabled: false");
      const hudComp = (
        hudEl as unknown as {
          components?: Record<string, VrHologramHudComponentInstance>;
        }
      ).components?.["cv-vr-hologram-hud"];
      if (hudComp) {
        hudComp.setEnabled(false);
      } else {
        hudEl.setAttribute("visible", "false");
      }
    }

    const tapEl = scene.querySelector(`#${VR_HUD_ELEMENT_IDS.TAP_TRIGGER}`);
    if (tapEl) {
      tapEl.setAttribute("cv-vr-tap-trigger", "hudToggleEnabled: false");
      const tapComp = (
        tapEl as unknown as {
          components?: Record<string, VrTapTriggerComponentInstance>;
        }
      ).components?.["cv-vr-tap-trigger"];
      tapComp?.setHudToggleEnabled(false);
    }

    this.disablePointerMode(scene);
  }

  private clearXrSpawnCleanup(): void {
    if (this.xrSpawnCleanup) {
      this.xrSpawnCleanup();
      this.xrSpawnCleanup = null;
    }
  }

  private handleEnterVrFallbackOrientation(scene: AFrameSceneElement): void {
    if (!this.pendingInitialLobbyVrAlign) {
      return;
    }
    this.pendingInitialLobbyVrAlign = false;
    const activeRoomId =
      ExhibitRoomBuilder.getActiveRoomId() ?? DEFAULT_ROOM_ID;
    if (activeRoomId !== RoomId.LOBBY) {
      return;
    }
    const cameraEl =
      scene.querySelector("a-camera") || scene.querySelector("[camera]");
    this.resetLocalLookControlsAndCamera(cameraEl);
    this.applyRigYawRad(scene, LOBBY_ENTRY_YAW_RAD);
  }

  private applyRigYawRad(scene: AFrameSceneElement, rigYawRad: number): void {
    const rigEl = scene.querySelector(`#${PLAYER_RIG_TOKENS.CAMERA_RIG_ID}`);
    if (!rigEl) {
      return;
    }
    const rigYawDeg =
      Number((rigYawRad * (180 / Math.PI)).toFixed(4)) || 0;
    rigEl.setAttribute("rotation", `0 ${rigYawDeg} 0`);
    const rigObj = (
      rigEl as unknown as {
        object3D?: {
          rotation?: { y: number };
          updateMatrix?: () => void;
          updateMatrixWorld?: (force?: boolean) => void;
        };
      }
    ).object3D;
    if (rigObj?.rotation) {
      rigObj.rotation.y = rigYawRad;
      rigObj.updateMatrix?.();
      rigObj.updateMatrixWorld?.(true);
    }
    if (
      scene.renderer?.xr?.isPresenting &&
      typeof scene.renderer.xr.updateCamera === "function" &&
      scene.camera
    ) {
      scene.renderer.xr.updateCamera(scene.camera);
    }
  }

  private resetLocalLookControlsAndCamera(cameraEl: Element | null): void {
    if (!cameraEl) {
      return;
    }
    const aframeCamera = cameraEl as unknown as {
      object3D?: {
        rotation?: { x?: number; y?: number; z?: number };
        updateMatrix?: () => void;
      };
      components?: Record<
        string,
        {
          yawObject?: { rotation?: { y?: number } };
          pitchObject?: { rotation?: { x?: number } };
          magicWindowDeltaEuler?: {
            x?: number;
            y?: number;
            z?: number;
            set?: (x: number, y: number, z: number) => void;
          };
          magicWindowAbsoluteEuler?: {
            x?: number;
            y?: number;
            z?: number;
            set?: (x: number, y: number, z: number) => void;
          };
          previousMagicWindowYaw?: number;
        }
      >;
    };
    const lookControls = aframeCamera.components?.["look-controls"];
    if (lookControls) {
      if (lookControls.yawObject?.rotation) {
        lookControls.yawObject.rotation.y = 0;
      }
      if (lookControls.pitchObject?.rotation) {
        lookControls.pitchObject.rotation.x = 0;
      }
      if (lookControls.magicWindowDeltaEuler) {
        if (typeof lookControls.magicWindowDeltaEuler.set === "function") {
          lookControls.magicWindowDeltaEuler.set(0, 0, 0);
        } else {
          lookControls.magicWindowDeltaEuler.x = 0;
          lookControls.magicWindowDeltaEuler.y = 0;
          lookControls.magicWindowDeltaEuler.z = 0;
        }
      }
      if (lookControls.magicWindowAbsoluteEuler) {
        if (typeof lookControls.magicWindowAbsoluteEuler.set === "function") {
          lookControls.magicWindowAbsoluteEuler.set(0, 0, 0);
        } else {
          lookControls.magicWindowAbsoluteEuler.x = 0;
          lookControls.magicWindowAbsoluteEuler.y = 0;
          lookControls.magicWindowAbsoluteEuler.z = 0;
        }
      }
      lookControls.previousMagicWindowYaw = undefined;
    }
    const cameraObj = aframeCamera.object3D;
    if (cameraObj?.rotation) {
      cameraObj.rotation.x = 0;
      cameraObj.rotation.y = 0;
      cameraObj.rotation.z = 0;
      cameraObj.updateMatrix?.();
    }
    cameraEl.setAttribute("rotation", ZERO_ROTATION_ATTR);
  }

  private alignInitialLobbyVrSpawn(scene: AFrameSceneElement): void {
    this.clearXrSpawnCleanup();
    const cameraEl =
      scene.querySelector("a-camera") || scene.querySelector("[camera]");
    const cameraObj = (
      cameraEl as unknown as {
        object3D?: {
          rotation?: { y?: number };
          quaternion?: { x: number; y: number; z: number; w: number };
        };
      } | null
    )?.object3D;

    const readXrYaw = (): number => {
      const fromCameraEl = extractLocalYawRadFromObject3D(cameraObj, 0);
      if (fromCameraEl !== 0) {
        return fromCameraEl;
      }
      return extractLocalYawRadFromObject3D(scene.camera, 0);
    };

    const isXrCapable =
      (typeof scene.checkHeadsetConnected === "function" &&
        scene.checkHeadsetConnected()) ||
      Boolean(scene.renderer?.xr?.isPresenting);

    if (isXrCapable) {
      const localYawRad = readXrYaw();
      this.applyRigYawRad(scene, computeInitialLobbyVrRigYawRad(localYawRad));
      if (Math.abs(localYawRad) <= XR_POSE_YAW_EPSILON_RAD && scene.object3D) {
        const sceneObj = scene.object3D;
        const priorBeforeRender = sceneObj.onBeforeRender;
        let framesWatched = 0;
        const restoreBeforeRender = () => {
          if (sceneObj.onBeforeRender === wrappedBeforeRender) {
            sceneObj.onBeforeRender = priorBeforeRender;
          }
        };
        const wrappedBeforeRender = (...args: unknown[]) => {
          if (typeof priorBeforeRender === "function") {
            priorBeforeRender.apply(sceneObj, args);
          }
          framesWatched += 1;
          if (
            (ExhibitRoomBuilder.getActiveRoomId() ?? DEFAULT_ROOM_ID) !==
            RoomId.LOBBY
          ) {
            this.clearXrSpawnCleanup();
            return;
          }
          const xrYaw = readXrYaw();
          if (Math.abs(xrYaw) > XR_POSE_YAW_EPSILON_RAD) {
            this.clearXrSpawnCleanup();
            this.applyRigYawRad(scene, computeInitialLobbyVrRigYawRad(xrYaw));
            return;
          }
          if (framesWatched >= XR_POSE_ALIGN_MAX_FRAMES) {
            this.clearXrSpawnCleanup();
          }
        };
        sceneObj.onBeforeRender = wrappedBeforeRender;
        this.xrSpawnCleanup = restoreBeforeRender;
      }
      return;
    }

    this.resetLocalLookControlsAndCamera(cameraEl);
    this.applyRigYawRad(scene, LOBBY_ENTRY_YAW_RAD);
  }

  private applyContextualCameraOrientation(
    scene: AFrameSceneElement,
    targetRoomId: RoomId,
    sourceRoomId: RoomId | null,
  ): void {
    const cameraEl =
      scene.querySelector("a-camera") || scene.querySelector("[camera]");
    const cameraObj = (
      cameraEl as unknown as {
        object3D?: {
          rotation?: { x?: number; y?: number };
          quaternion?: { x: number; y: number; z: number; w: number };
          updateMatrix?: () => void;
        };
      } | null
    )?.object3D;
    const lookControls = (
      cameraEl as unknown as {
        components?: Record<
          string,
          {
            yawObject?: { rotation?: { y?: number } };
            pitchObject?: { rotation?: { x?: number } };
          }
        >;
      } | null
    )?.components?.["look-controls"];

    const localLookYaw =
      lookControls?.yawObject?.rotation &&
      Number.isFinite(lookControls.yawObject.rotation.y)
        ? Number(lookControls.yawObject.rotation.y)
        : 0;
    const currentCameraLocalYawRad = extractLocalYawRadFromObject3D(
      cameraObj,
      localLookYaw,
    );

    const orientation = computeRigTargetYawRad({
      targetRoomId,
      sourceRoomId,
      hasVisitedLobby: this.hasVisitedLobby,
      viewMode: this.viewMode as ViewMode,
      currentCameraLocalYawRad,
    });

    if (orientation.resetLocalLookControls) {
      this.resetLocalLookControlsAndCamera(cameraEl);
    }

    if (orientation.rigYawRad !== null) {
      this.applyRigYawRad(scene, orientation.rigYawRad);
    }

    if (targetRoomId === RoomId.LOBBY) {
      if (!this.hasVisitedLobby && this.viewMode === ViewMode.VR) {
        this.pendingInitialLobbyVrAlign = true;
      }
      this.hasVisitedLobby = true;
    } else {
      this.pendingInitialLobbyVrAlign = false;
      this.clearXrSpawnCleanup();
    }
  }

  private resetCameraAndRigOrientation(scene: AFrameSceneElement): void {
    const cameraEl =
      scene.querySelector("a-camera") || scene.querySelector("[camera]");
    this.resetLocalLookControlsAndCamera(cameraEl);

    const rigEl = scene.querySelector(`#${PLAYER_RIG_TOKENS.CAMERA_RIG_ID}`);
    if (rigEl) {
      rigEl.setAttribute("rotation", ZERO_ROTATION_ATTR);
      const rigObj = (
        rigEl as unknown as {
          object3D?: {
            rotation?: { x?: number; y?: number; z?: number };
            updateMatrix?: () => void;
          };
        }
      ).object3D;
      if (rigObj?.rotation) {
        rigObj.rotation.x = 0;
        rigObj.rotation.y = 0;
        rigObj.rotation.z = 0;
        rigObj.updateMatrix?.();
      }
    }
  }

  private sanitize2DViewport(scene: AFrameSceneElement): void {
    if (typeof scene.removeState === "function") {
      if (typeof scene.is === "function" && scene.is("vr-mode")) {
        scene.removeState("vr-mode");
      }
      if (typeof scene.is === "function" && scene.is("ar-mode")) {
        scene.removeState("ar-mode");
      }
    }

    if (scene.renderer?.xr) {
      scene.renderer.xr.enabled = false;
    }

    const cameraEl =
      scene.querySelector("a-camera") || scene.querySelector("[camera]");
    if (cameraEl) {
      const obj3D = (
        cameraEl as unknown as {
          object3D?: {
            matrixAutoUpdate?: boolean;
            updateMatrix?: () => void;
          };
        }
      ).object3D;
      if (obj3D) {
        obj3D.matrixAutoUpdate = true;
        if (typeof obj3D.updateMatrix === "function") {
          obj3D.updateMatrix();
        }
      }

      const aframeEl = cameraEl as unknown as {
        components?: Record<
          string,
          {
            touchStarted?: boolean;
            mouseDown?: boolean;
            data?: { touchEnabled?: boolean; enabled?: boolean };
            addEventListeners?: () => void;
          }
        >;
      };
      const lookControls = aframeEl.components?.["look-controls"];
      if (lookControls) {
        lookControls.touchStarted = false;
        lookControls.mouseDown = false;
        if (lookControls.data) {
          lookControls.data.touchEnabled = true;
          lookControls.data.enabled = true;
        }
        if (typeof lookControls.addEventListeners === "function") {
          lookControls.addEventListeners();
        }
      }
    }

    if (scene.camera) {
      scene.camera.matrixAutoUpdate = true;
      if (typeof scene.camera.updateProjectionMatrix === "function") {
        scene.camera.updateProjectionMatrix();
      }
    }
    this.synchronizeCameraFov(scene);
  }

  private readCurrentViewportDimensions(
    snapshot?: LandscapeGuardSnapshot,
  ): { width: number | undefined; height: number | undefined } {
    const activeSnapshot = snapshot ?? this.orientationController.getSnapshot();
    const width =
      typeof activeSnapshot.width === "number" && activeSnapshot.width > 0
        ? activeSnapshot.width
        : typeof window !== "undefined"
          ? window.innerWidth
          : undefined;
    const height =
      typeof activeSnapshot.height === "number" && activeSnapshot.height > 0
        ? activeSnapshot.height
        : typeof window !== "undefined"
          ? window.innerHeight
          : undefined;
    return { width, height };
  }

  private recordSyncedViewportSize(snapshot?: LandscapeGuardSnapshot): void {
    const { width, height } = this.readCurrentViewportDimensions(snapshot);
    if (
      typeof width === "number" &&
      typeof height === "number" &&
      width > 0 &&
      height > 0
    ) {
      this.lastSyncedViewportSize = { width, height };
    }
  }

  private applyRendererPixelRatio(scene: AFrameSceneElement): void {
    scene.components?.["cv-renderer-quality"]?.applyPixelRatio?.();
  }

  private synchronizeCameraFov(
    scene: AFrameSceneElement,
    snapshot?: LandscapeGuardSnapshot,
  ): void {
    const { width, height } = this.readCurrentViewportDimensions(snapshot);
    const targetFov = computeAdaptiveCameraFovDeg({
      viewMode: this.viewMode,
      viewportWidth: width,
      viewportHeight: height,
    });
    const cameraEl =
      scene.querySelector("a-camera") || scene.querySelector("[camera]");
    if (cameraEl && (this.viewMode !== ViewMode.VR || cameraEl.hasAttribute("fov"))) {
      cameraEl.setAttribute("fov", String(targetFov));
    }
    if (
      scene.camera &&
      (this.viewMode !== ViewMode.VR || typeof scene.camera.fov === "number")
    ) {
      scene.camera.fov = targetFov;
      if (typeof scene.camera.updateProjectionMatrix === "function") {
        scene.camera.updateProjectionMatrix();
      }
    }
  }

  private synchronizeViewport(scene: AFrameSceneElement): void {
    this.sanitize2DViewport(scene);
    const triggerResize = () => {
      this.synchronizeCameraFov(scene);
      this.recordSyncedViewportSize();
      if (typeof scene.resize === "function") {
        scene.resize();
      }
      this.applyRendererPixelRatio(scene);
      if (
        typeof window !== "undefined" &&
        typeof window.dispatchEvent === "function"
      ) {
        try {
          window.dispatchEvent(new Event("resize"));
        } catch {
          // Gracefully ignore in non-browser testing contexts
        }
      }
    };

    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(triggerResize);
    } else {
      triggerResize();
    }
  }
}
