import { ViewMode } from "../navigation/types";
import { computeAdaptiveCameraFovDeg } from "../experience/camera-fov";
import {
  computeInitialLobbyVrRigYawRad,
  computeRigTargetYawRad,
  extractLocalYawRadFromObject3D,
  LOBBY_ENTRY_YAW_RAD,
} from "../experience/camera-orientation";
import { DEFAULT_ROOM_ID, PLAYER_RIG_TOKENS } from "../experience/constants";
import type {
  LandscapeGuardSnapshot,
  LandscapeOrientationController,
} from "./landscape-orientation-controller";
import { ExhibitRoomBuilder } from "../experience/room-builder";
import { RoomId } from "../experience/types";

const ZERO_ROTATION_ATTR = "0 0 0";
const XR_POSE_ALIGN_MAX_FRAMES = 30;
const XR_POSE_YAW_EPSILON_RAD = 0.02;

export interface AFrameSceneElement extends HTMLElement {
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

export interface ExperienceCameraRigDeps {
  readonly getViewMode: () => string;
  readonly orientationController: LandscapeOrientationController;
}

/**
 * Composable controller owning camera rig yaw/spawn alignment, WebXR
 * `onBeforeRender` first-pose compensation, 2D viewport sanitization, adaptive
 * FOV/DPR updates, and tracked `requestAnimationFrame` viewport synchronization.
 */
export class ExperienceCameraRig {
  private readonly deps: ExperienceCameraRigDeps;
  private hasVisitedLobby = false;
  private pendingInitialLobbyVrAlign = false;
  private xrSpawnCleanup: (() => void) | null = null;
  private lastSyncedViewportSize: { width: number; height: number } | null = null;
  private pendingViewportSyncRafId: number | null = null;

  constructor(deps: ExperienceCameraRigDeps) {
    this.deps = deps;
  }

  public getLastSyncedViewportSize(): { width: number; height: number } | null {
    return this.lastSyncedViewportSize;
  }

  public hasAlreadyVisitedLobby(): boolean {
    return this.hasVisitedLobby;
  }

  public setLastSyncedViewportSize(
    size: { width: number; height: number } | null,
  ): void {
    this.lastSyncedViewportSize = size;
  }

  public handleEnterVrEvent(scene: AFrameSceneElement): void {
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
  }

  public clearLastSyncedViewportSize(): void {
    this.lastSyncedViewportSize = null;
  }

  public resetVisitState(): void {
    this.hasVisitedLobby = false;
    this.pendingInitialLobbyVrAlign = false;
    this.clearXrSpawnCleanup();
  }

  public clearXrSpawnCleanup(): void {
    if (this.xrSpawnCleanup) {
      this.xrSpawnCleanup();
      this.xrSpawnCleanup = null;
    }
  }

  public handleEnterVrFallbackOrientation(scene: AFrameSceneElement): void {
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

  public applyRigYawRad(scene: AFrameSceneElement, rigYawRad: number): void {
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

  public resetLocalLookControlsAndCamera(cameraEl: Element | null): void {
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

  /**
   * Aligns the initial Lobby VR spawn toward the cultural portals.
   * Because WebXR headsets often report identity yaw (`0`) on the exact `enter-vr`
   * tick before the first HMD pose arrives, hooks `scene.object3D.onBeforeRender`
   * for up to `XR_POSE_ALIGN_MAX_FRAMES` frames and compensates rig yaw once the
   * first non-zero HMD yaw is observed (then restores the prior hook cleanly).
   */
  public alignInitialLobbyVrSpawn(scene: AFrameSceneElement): void {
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

  public applyContextualCameraOrientation(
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

    const viewMode = this.deps.getViewMode();
    const orientation = computeRigTargetYawRad({
      targetRoomId,
      sourceRoomId,
      hasVisitedLobby: this.hasVisitedLobby,
      viewMode: viewMode as ViewMode,
      currentCameraLocalYawRad,
    });

    if (orientation.resetLocalLookControls) {
      this.resetLocalLookControlsAndCamera(cameraEl);
    }

    if (orientation.rigYawRad !== null) {
      this.applyRigYawRad(scene, orientation.rigYawRad);
    }

    if (targetRoomId === RoomId.LOBBY) {
      if (!this.hasVisitedLobby && viewMode === ViewMode.VR) {
        this.pendingInitialLobbyVrAlign = true;
      }
      this.hasVisitedLobby = true;
    } else {
      this.pendingInitialLobbyVrAlign = false;
      this.clearXrSpawnCleanup();
    }
  }

  public resetCameraAndRigOrientation(scene: AFrameSceneElement): void {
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

  /**
   * Clears residual WebXR/VR state when entering or resuming 2D touch mode:
   * strips `vr-mode`/`ar-mode` scene flags, disables `renderer.xr`, unlocks
   * `camera.object3D.matrixAutoUpdate`, resets stuck `look-controls` pointer
   * flags, and reapplies adaptive 2D FOV.
   */
  public sanitize2DViewport(scene: AFrameSceneElement): void {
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

  public readCurrentViewportDimensions(
    snapshot?: LandscapeGuardSnapshot,
  ): { width: number | undefined; height: number | undefined } {
    const activeSnapshot =
      snapshot ?? this.deps.orientationController.getSnapshot();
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

  public recordSyncedViewportSize(snapshot?: LandscapeGuardSnapshot): void {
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

  public applyRendererPixelRatio(scene: AFrameSceneElement): void {
    scene.components?.["cv-renderer-quality"]?.applyPixelRatio?.();
  }

  public synchronizeCameraFov(
    scene: AFrameSceneElement,
    snapshot?: LandscapeGuardSnapshot,
  ): void {
    const viewMode = this.deps.getViewMode();
    const { width, height } = this.readCurrentViewportDimensions(snapshot);
    const targetFov = computeAdaptiveCameraFovDeg({
      viewMode,
      viewportWidth: width,
      viewportHeight: height,
    });
    const cameraEl =
      scene.querySelector("a-camera") || scene.querySelector("[camera]");
    if (cameraEl && (viewMode !== ViewMode.VR || cameraEl.hasAttribute("fov"))) {
      cameraEl.setAttribute("fov", String(targetFov));
    }
    if (
      scene.camera &&
      (viewMode !== ViewMode.VR || typeof scene.camera.fov === "number")
    ) {
      scene.camera.fov = targetFov;
      if (typeof scene.camera.updateProjectionMatrix === "function") {
        scene.camera.updateProjectionMatrix();
      }
    }
  }

  public synchronizeViewport(scene: AFrameSceneElement): void {
    this.sanitize2DViewport(scene);
    const triggerResize = () => {
      this.pendingViewportSyncRafId = null;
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

    this.cancelPendingViewportSync();
    if (typeof requestAnimationFrame === "function") {
      this.pendingViewportSyncRafId = requestAnimationFrame(triggerResize);
    } else {
      triggerResize();
    }
  }

  public cancelPendingViewportSync(): void {
    if (
      this.pendingViewportSyncRafId !== null &&
      typeof cancelAnimationFrame === "function"
    ) {
      cancelAnimationFrame(this.pendingViewportSyncRafId);
    }
    this.pendingViewportSyncRafId = null;
  }
}
