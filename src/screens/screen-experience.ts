import { ScreenId, NavigationAction } from "../navigation/index";
import { ViewMode } from "../navigation/types";
import type { ScreenView, NavigationDispatcher } from "./base-screen";
import { UI_CLASSES, UI_TEXT } from "./constants";
import {
  ExperienceCameraRig,
  type AFrameSceneElement,
} from "./experience-camera-rig";
import { ExperienceSettingsModal } from "./experience-settings-modal";
import {
  ExperienceVrPresentation,
  type VrPresentationResolverFn,
} from "./experience-vr-presentation";
import { LandscapeOrientationController } from "./landscape-orientation-controller";
import { isAFrameActive } from "../experience/aframe-runtime";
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
  RETICLE_TOKENS,
  ROOM_PORTAL_ACCENTS,
  VR_HUD_ELEMENT_IDS,
} from "../experience/constants";
import { CardboardStereoSession } from "../experience/cardboard-stereo-session";
import { IosOrientationSync } from "../experience/ios-orientation-sync";
import { getSharedOfflineMediaSyncController } from "../pwa/offline-media-sync";
import { type OfflinePrepControllerPort } from "../pwa/offline-prep-widget";
import { LOBBY_ENTRY_YAW_RAD } from "../experience/camera-orientation";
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
import { SfxId } from "../experience/audio/audio-constants";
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

export type { VrPresentationResolverFn };

export type ExperienceVideoControllerPort = Pick<
  SharedVideoController,
  "pauseIfPlaying" | "stopAndRelease"
>;

export class ExperienceScreenView implements ScreenView {
  public readonly id = ScreenId.EXPERIENCE_3D;
  private container: HTMLElement | null = null;
  private topBarEl: HTMLElement | null = null;
  private readonly dispatch: NavigationDispatcher;
  private viewMode: string = ViewMode.VR;
  private enterVRHandler: (() => void) | null = null;
  private orientationPermissionHandler: (() => void) | null = null;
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
  private hasActiveExperienceSession = false;
  private unsubscribeOrientation: (() => void) | null = null;
  private readonly orientationController: LandscapeOrientationController;
  private readonly cardboardStereoSession: CardboardStereoSession;
  private readonly settingsModal: ExperienceSettingsModal;
  private readonly cameraRig: ExperienceCameraRig;
  private readonly vrPresentation: ExperienceVrPresentation;
  private perfTransitionEpoch = 0;

  constructor(
    dispatch: NavigationDispatcher,
    viewMode: string = ViewMode.VR,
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
    this.cardboardStereoSession =
      cardboardStereoSession ?? new CardboardStereoSession();

    const offlineController =
      offlineMediaSyncController ?? getSharedOfflineMediaSyncController();

    this.settingsModal = new ExperienceSettingsModal({
      audioPreferencesStore: this.audioPreferencesStore,
      performancePreferencesStore: this.performancePreferencesStore,
      audioEngine: this.audioEngine,
      offlineMediaSyncController: offlineController,
      onPerformanceModeConfirmed: () => {
        this.applyPerformanceModeTransition();
      },
    });

    this.cameraRig = new ExperienceCameraRig({
      getViewMode: () => this.viewMode,
      orientationController: this.orientationController,
    });

    this.vrPresentation = new ExperienceVrPresentation({
      dispatch: this.dispatch,
      orientationController: this.orientationController,
      cardboardStereoSession: this.cardboardStereoSession,
      iosOrientationSync: iosOrientationSync ?? null,
      vrPresentationResolver,
      getViewMode: () => this.viewMode,
      isExperienceActive: () => this.hasActiveExperienceSession,
      onEnterVrFallbackOrientation: (scene) => {
        this.cameraRig.handleEnterVrFallbackOrientation(scene);
      },
    });
  }

  public getTransitionStateMachine(): RoomTransitionStateMachine {
    return this.transitionStateMachine;
  }

  public setViewMode(viewMode: string): void {
    if (this.viewMode === viewMode) {
      return;
    }
    this.viewMode = viewMode;
    this.synchronizeDomHud();
    if (
      typeof document !== "undefined" &&
      this.container?.classList.contains(UI_CLASSES.SCREEN_ACTIVE)
    ) {
      const scene = document.querySelector<AFrameSceneElement>("a-scene");
      if (this.viewMode === ViewMode.TOUCH_2D) {
        this.cameraRig.recordSyncedViewportSize();
        void this.orientationController.activate2D();
      } else {
        this.cameraRig.clearLastSyncedViewportSize();
        void this.orientationController.deactivate();
      }
      if (scene) {
        this.cameraRig.synchronizeCameraFov(scene);
        this.synchronizeSpatialHud(scene);
      }
    }
  }

  public synchronizeRoomPresentation(roomId: RoomId): void {
    if (typeof document !== "undefined") {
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
    topBar.className = UI_CLASSES.HUD_TOPBAR;

    const actionsGroup = document.createElement("div");
    actionsGroup.className = UI_CLASSES.HUD_TOPBAR_ACTIONS;

    const settingsButton = document.createElement("button");
    settingsButton.type = "button";
    settingsButton.className = `${UI_CLASSES.BUTTON_OUTLINE} ${UI_CLASSES.HUD_SETTINGS_BTN}`;
    settingsButton.setAttribute("data-action", "open-settings");
    settingsButton.setAttribute("aria-expanded", "false");
    settingsButton.setAttribute(
      "aria-label",
      UI_TEXT.EXPERIENCE_SETTINGS_BTN_ARIA,
    );
    settingsButton.textContent = UI_TEXT.EXPERIENCE_SETTINGS_BTN;
    settingsButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.settingsModal.open();
    });
    this.settingsModal.bindTriggerButton(settingsButton);

    this.synchronizeRoomPresentation(
      ExhibitRoomBuilder.getActiveRoomId() ?? DEFAULT_ROOM_ID,
    );

    const exitButton = document.createElement("button");
    exitButton.type = "button";
    exitButton.className = `${UI_CLASSES.BUTTON_OUTLINE} ${UI_CLASSES.HUD_EXIT_BTN}`;
    exitButton.setAttribute("data-action", "request-exit");

    const exitLabel = document.createElement("span");
    exitLabel.textContent = `${UI_TEXT.SETTINGS_MODAL_CLOSE_GLYPH} ${UI_TEXT.EXPERIENCE_EXIT_HUD}`;
    exitButton.appendChild(exitLabel);

    exitButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.dispatch(NavigationAction.REQUEST_EXIT);
    });

    actionsGroup.append(settingsButton, exitButton);
    topBar.append(actionsGroup);

    const settingsModalEl = this.settingsModal.buildSettingsModal();
    const perfConfirmModalEl = this.settingsModal.buildPerfConfirmModal();
    const portraitGuardEl = this.vrPresentation.buildPortraitGuard();
    const cardboardOverlayEl = this.vrPresentation.buildCardboardOverlay();
    hudOverlay.append(
      topBar,
      settingsModalEl,
      perfConfirmModalEl,
      portraitGuardEl,
      cardboardOverlayEl,
    );

    parent.appendChild(hudOverlay);
    this.container = hudOverlay;
    this.topBarEl = topBar;
    this.unsubscribeOrientation = this.orientationController.subscribe(
      (snapshot, previousGuardVisible) => {
        this.vrPresentation.setPortraitGuardVisible(
          snapshot.shouldShowPortraitGuard,
        );
        this.vrPresentation.syncCardboardOverlayVisibility(snapshot);
        if (snapshot.active && typeof document !== "undefined") {
          const scene = document.querySelector<AFrameSceneElement>("a-scene");
          if (scene) {
            this.cameraRig.synchronizeCameraFov(scene, snapshot);
            const hasDims =
              typeof snapshot.width === "number" &&
              typeof snapshot.height === "number" &&
              snapshot.width > 0 &&
              snapshot.height > 0;
            const lastSynced = this.cameraRig.getLastSyncedViewportSize();
            const dimsChanged =
              hasDims &&
              (lastSynced === null ||
                lastSynced.width !== snapshot.width ||
                lastSynced.height !== snapshot.height);
            if (
              (previousGuardVisible && !snapshot.shouldShowPortraitGuard) ||
              dimsChanged
            ) {
              if (hasDims) {
                this.cameraRig.setLastSyncedViewportSize({
                  width: snapshot.width!,
                  height: snapshot.height!,
                });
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
              this.cameraRig.applyRendererPixelRatio(scene);
            }
          }
        }
      },
    );
    this.synchronizeDomHud();
    this.setupSceneListeners();
  }

  public unmount(): void {
    this.perfTransitionEpoch += 1;
    this.vrPresentation.teardown();
    this.unsubscribeOrientation?.();
    this.unsubscribeOrientation = null;
    this.cameraRig.cancelPendingViewportSync();
    this.cameraRig.clearLastSyncedViewportSize();
    void this.orientationController.deactivate();
    this.teardownSceneListeners();
    this.settingsModal.teardown();
    this.cameraRig.resetVisitState();
    this.topBarEl = null;
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
  }

  public show(): void {
    this.vrPresentation.setProgrammaticExit(false);
    this.hasActiveExperienceSession = true;
    if (this.container) {
      this.container.classList.add(UI_CLASSES.SCREEN_ACTIVE);
      this.container.classList.remove(UI_CLASSES.SCREEN_HIDDEN);
    }
    const activeRoomId =
      ExhibitRoomBuilder.getActiveRoomId() ?? DEFAULT_ROOM_ID;
    this.synchronizeRoomPresentation(activeRoomId);
    this.synchronizeDomHud();
    this.vrPresentation.syncPortraitGuardCopy();
    if (this.viewMode === ViewMode.TOUCH_2D) {
      this.cameraRig.recordSyncedViewportSize();
      void this.orientationController.activate2D();
    } else {
      this.cameraRig.clearLastSyncedViewportSize();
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
        this.cameraRig.synchronizeCameraFov(scene);
        ensureSpatialAudioListener(scene);
        this.synchronizeSpatialHud(scene);
      }
    }
  }

  public retainBackground(): void {
    this.settingsModal.close();
    this.cameraRig.clearLastSyncedViewportSize();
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
    this.vrPresentation.safeProgrammaticExitVR(scene, () => {
      this.cameraRig.sanitize2DViewport(scene);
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
    this.settingsModal.close();
    this.cameraRig.cancelPendingViewportSync();
    this.cameraRig.clearLastSyncedViewportSize();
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
   * Fully tears down the active experience session, restoring default room,
   * camera/rig orientation, media decoder release, audio suspension, and
   * default audio preferences before next entry.
   */
  public resetExperience(): void {
    this.perfTransitionEpoch += 1;
    this.hasActiveExperienceSession = false;
    this.settingsModal.close();
    this.cameraRig.cancelPendingViewportSync();
    this.cameraRig.clearLastSyncedViewportSize();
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
      this.cameraRig.resetCameraAndRigOrientation(scene);
    } else {
      ExhibitRoomBuilder.resetToDefaultRoom(null);
    }

    this.transitionStateMachine.reset(DEFAULT_ROOM_ID);
    this.cameraRig.resetVisitState();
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

        curtain.fadeIn(() => {
          this.transitionStateMachine.notifyFadeInComplete();
          tapComp?.setTransitionIdle(true);
          this.synchronizePointerMode(scene);
        });
      };

      curtain.fadeOut(() => {
        this.transitionStateMachine.notifyFadeOutComplete();

        const performSwap = () => {
          const roomGroup = ExhibitRoomBuilder.mountRoom(
            scene,
            targetRoomId,
            this.viewMode,
            this.mediaProvider,
          );
          this.cameraRig.applyContextualCameraOrientation(
            scene,
            targetRoomId,
            sourceRoomId,
          );
          const skyEl = scene.querySelector("a-sky");

          if (isAFrameActive()) {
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
      this.audioEngine.notifyCurtainFadeOut();
      this.transitionStateMachine.notifyFadeOutComplete();
      ExhibitRoomBuilder.mountRoom(
        scene,
        targetRoomId,
        this.viewMode,
        this.mediaProvider,
      );
      this.cameraRig.applyContextualCameraOrientation(
        scene,
        targetRoomId,
        sourceRoomId,
      );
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
      const activeRoomId =
        ExhibitRoomBuilder.getActiveRoomId() ?? DEFAULT_ROOM_ID;
      if (
        !this.cameraRig.hasAlreadyVisitedLobby() &&
        activeRoomId === RoomId.LOBBY
      ) {
        this.cameraRig.applyContextualCameraOrientation(
          scene,
          RoomId.LOBBY,
          null,
        );
      }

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

          if (isAFrameActive()) {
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
      if (this.viewMode === ViewMode.VR) {
        this.vrPresentation.activateVrPresentation(scene);
      } else {
        this.vrPresentation.safeProgrammaticExitVR(scene, () => {
          this.cameraRig.sanitize2DViewport(scene);
        });
      }
      if (this.viewMode === ViewMode.TOUCH_2D) {
        this.cameraRig.synchronizeViewport(scene);
      }
    } else {
      this.vrPresentation.safeProgrammaticExitVR(scene);
      scene.style.display = "none";
      if (scene.classList && typeof scene.classList.remove === "function") {
        scene.classList.remove(UI_CLASSES.SCENE_ACTIVE);
      }
      if (typeof scene.pause === "function") {
        scene.pause();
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
        this.cameraRig.handleEnterVrEvent(scene);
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
        this.cameraRig.resetLocalLookControlsAndCamera(cameraEl);
        this.cameraRig.applyRigYawRad(scene, LOBBY_ENTRY_YAW_RAD);
      };
      scene.addEventListener(
        "deviceorientationpermissiongranted",
        this.orientationPermissionHandler,
      );
    }

    if (!this.exitVRHandler) {
      this.exitVRHandler = () => {
        if (this.vrPresentation.isProgrammaticExit()) {
          return;
        }
        if (this.viewMode === ViewMode.VR) {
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
          this.viewMode !== ViewMode.VR ||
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
        if (this.viewMode !== ViewMode.VR) {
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

    this.cameraRig.clearXrSpawnCleanup();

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
    if (this.viewMode === ViewMode.VR) {
      this.settingsModal.close();
      this.topBarEl.classList.add(UI_CLASSES.HUD_TOPBAR_HIDDEN);
      this.topBarEl.setAttribute("aria-hidden", "true");
    } else {
      this.topBarEl.classList.remove(UI_CLASSES.HUD_TOPBAR_HIDDEN);
      this.topBarEl.removeAttribute("aria-hidden");
    }
  }

  private applyPerformanceModeTransition(): void {
    this.settingsModal.close();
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
        if (isAFrameActive()) {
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

  private synchronizeSpatialHud(scene: AFrameSceneElement): void {
    const isVr = this.viewMode === ViewMode.VR;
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
}
