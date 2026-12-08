import "aframe";
import { registerLambertShaderAndSurface } from "./components/lambert-shader";
import { registerCameraCurtainComponent } from "./components/camera-curtain";
import { registerCanvasTextComponent } from "./components/canvas-text";
import { registerGazeReticleComponent } from "./components/gaze-reticle";
import { registerGlbModelComponent } from "./components/glb-model";
import { registerInspectableComponent } from "./components/inspectable";
import { registerInteractiveFeedbackComponent } from "./components/interactive-feedback";
import { registerMediaStandComponent } from "./components/media-stand";
import { registerPortalComponent } from "./components/portal-waypoint";
import { registerRendererQualityComponent } from "./components/renderer-quality";
import { registerRoomEnvironmentComponent } from "./components/room-environment";
import { registerSpatialAudioListenerComponent } from "./components/spatial-audio-listener";
import { registerStereoMediaComponent } from "./components/stereo-media";
import { registerTouchRaycasterComponent } from "./components/touch-raycaster";
import { registerVrHologramHudComponent } from "./components/vr-hologram-hud";
import { registerVrMenuPedestalComponent } from "./components/vr-menu-pedestal";
import { registerVrTapTriggerComponent } from "./components/vr-tap-trigger";

interface LookControlsSceneLike {
  components?: Record<
    string,
    { permissionGranted?: boolean; updateProperties?: () => void }
  >;
}

interface LookControlsInstance {
  el?: {
    object3D?: {
      matrixAutoUpdate?: boolean;
      updateMatrix?: () => void;
    };
    sceneEl?: LookControlsSceneLike;
  };
  hasSavedPose?: boolean;
  restoreCameraPose?: () => void;
  previousHMDPosition?: { set: (x: number, y: number, z: number) => void };
}

interface LookControlsPrototypeLike {
  setupMagicWindowControls?: (this: LookControlsInstance) => void;
  onExitVR?: (this: LookControlsInstance) => void;
}

export interface AFrameLookControlsRuntime {
  components?: {
    "look-controls"?: {
      Component?: {
        prototype?: LookControlsPrototypeLike;
      };
    };
  };
}

const patchedLookControlsPrototypes = new WeakSet<LookControlsPrototypeLike>();

/**
 * Patches two A-Frame 1.8 `look-controls` runtime edge cases idempotently:
 * 1. `setupMagicWindowControls`: When `<a-scene>` disables or omits
 *    `device-orientation-permission-ui`, A-Frame 1.8 dereferences that component
 *    unconditionally on mobile; a scoped temporary shim prevents initialization crashes.
 * 2. `onExitVR`: Exiting WebXR can leave `object3D.matrixAutoUpdate = false` and a
 *    non-zero `previousHMDPosition`, locking 2D camera rotation; restoring matrix auto-update,
 *    saved camera pose, and zeroed HMD delta guarantees clean return to 2D/touch mode.
 */
export function applyAFrameLookControlsGuard(
  runtime: AFrameLookControlsRuntime | undefined = (
    globalThis as unknown as { AFRAME?: AFrameLookControlsRuntime }
  ).AFRAME,
): void {
  const lookControlsProto =
    runtime?.components?.["look-controls"]?.Component?.prototype;
  if (!lookControlsProto || patchedLookControlsPrototypes.has(lookControlsProto)) {
    return;
  }
  patchedLookControlsPrototypes.add(lookControlsProto);

  const originalSetupMagicWindowControls =
    lookControlsProto.setupMagicWindowControls;
  if (typeof originalSetupMagicWindowControls === "function") {
    lookControlsProto.setupMagicWindowControls = function (
      this: LookControlsInstance,
    ) {
      const scene = this.el?.sceneEl;
      let mockInjected = false;
      if (scene) {
        scene.components = scene.components || {};
        if (!scene.components["device-orientation-permission-ui"]) {
          scene.components["device-orientation-permission-ui"] = {
            permissionGranted: false,
            updateProperties: () => {},
          };
          mockInjected = true;
        }
      }
      try {
        originalSetupMagicWindowControls.call(this);
      } catch (err: unknown) {
        console.warn(
          "[LookControls] Handled setupMagicWindowControls error:",
          err,
        );
      } finally {
        if (mockInjected && scene?.components) {
          delete scene.components["device-orientation-permission-ui"];
        }
      }
    };
  }

  const originalOnExitVR = lookControlsProto.onExitVR;
  lookControlsProto.onExitVR = function (this: LookControlsInstance) {
    if (this.el?.object3D) {
      this.el.object3D.matrixAutoUpdate = true;
    }
    if (typeof originalOnExitVR === "function") {
      try {
        originalOnExitVR.call(this);
      } catch (err: unknown) {
        console.warn("[LookControls] Handled onExitVR error:", err);
      }
    }
    if (typeof this.restoreCameraPose === "function" && this.hasSavedPose) {
      try {
        this.restoreCameraPose();
      } catch (err: unknown) {
        console.warn("[LookControls] Handled restoreCameraPose error:", err);
      }
    }
    if (
      this.previousHMDPosition &&
      typeof this.previousHMDPosition.set === "function"
    ) {
      this.previousHMDPosition.set(0, 0, 0);
    }
    if (this.el?.object3D) {
      this.el.object3D.matrixAutoUpdate = true;
      if (typeof this.el.object3D.updateMatrix === "function") {
        this.el.object3D.updateMatrix();
      }
    }
  };
}

/**
 * Explicitly registers all custom A-Frame shaders and components after `aframe`
 * has initialized `globalThis.AFRAME`.
 *
 * Production bundlers (Vite/Rolldown) hoist shared component modules into vendor
 * chunks that evaluate BEFORE `import "aframe"` runs inside this chunk, so
 * relying on module-evaluation side effects leaves components unregistered in
 * production builds. Calling each registration function explicitly here guarantees
 * deterministic registration in both dev and split production bundles.
 */
export function registerAllExperienceComponents(): void {
  registerLambertShaderAndSurface();
  registerCameraCurtainComponent();
  registerCanvasTextComponent();
  registerGazeReticleComponent();
  registerGlbModelComponent();
  registerInspectableComponent();
  registerInteractiveFeedbackComponent();
  registerMediaStandComponent();
  registerPortalComponent();
  registerRendererQualityComponent();
  registerRoomEnvironmentComponent();
  registerSpatialAudioListenerComponent();
  registerStereoMediaComponent();
  registerTouchRaycasterComponent();
  registerVrHologramHudComponent();
  registerVrMenuPedestalComponent();
  registerVrTapTriggerComponent();
  applyAFrameLookControlsGuard();

  // If <a-scene> or <a-cursor> in index.html upgraded during `import "aframe"`
  // before our custom components were registered above, ensure they initialize.
  if (typeof document !== "undefined") {
    const sceneEl = document.querySelector("a-scene") as
      | (HTMLElement & { components?: Record<string, unknown> })
      | null;
    if (
      sceneEl?.hasAttribute("cv-renderer-quality") &&
      !sceneEl.components?.["cv-renderer-quality"]
    ) {
      sceneEl.setAttribute("cv-renderer-quality", "");
    }
    const cursorEl = sceneEl?.querySelector("a-cursor") as
      | (HTMLElement & { components?: Record<string, unknown> })
      | null;
    if (
      cursorEl?.hasAttribute("cv-gaze-reticle") &&
      !cursorEl.components?.["cv-gaze-reticle"]
    ) {
      cursorEl.setAttribute("cv-gaze-reticle", "");
    }
  }
}

registerAllExperienceComponents();
