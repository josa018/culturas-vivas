import "aframe";
import "./experience/components/lambert-shader";
import "./experience/components/canvas-text";
import "./experience/components/gaze-reticle";
import "./experience/components/glb-model";
import "./experience/components/inspectable";
import "./experience/components/interactive-feedback";
import "./experience/components/media-stand";
import "./experience/components/renderer-quality";
import "./experience/components/room-environment";
import "./experience/components/spatial-audio-listener";
import "./experience/components/stereo-media";
import "./experience/components/touch-raycaster";
import "./experience/components/vr-hologram-hud";
import "./experience/components/vr-tap-trigger";
import "./style.css";
import { AppRouter } from "./app";
import { AppRoute, RouteMatcher } from "./navigation/route-matcher";
import { AdminController } from "./admin/index";
import { VisitorSessionManager } from "./session/visitor-session-manager";
import {
  neutralizeLegacyAFrameWakeLock,
  type SceneWakeLockHost,
} from "./experience/screen-wakelock-adapter";
import { registerPwaServiceWorker } from "./pwa/register-sw";
import { SurveySubmissionService } from "./survey/survey-submission-service";

// Defensive runtime guard for A-Frame look-controls on mobile devices
if (
  typeof AFRAME !== "undefined" &&
  AFRAME.components &&
  AFRAME.components["look-controls"]
) {
  const lookControlsProto = AFRAME.components["look-controls"].Component
    .prototype as {
    setupMagicWindowControls?: () => void;
  };
  const originalSetupMagicWindowControls =
    lookControlsProto.setupMagicWindowControls;
  if (typeof originalSetupMagicWindowControls === "function") {
    lookControlsProto.setupMagicWindowControls = function (this: {
      el?: {
        sceneEl?: {
          components?: Record<
            string,
            { permissionGranted?: boolean; updateProperties?: () => void }
          >;
        };
      };
    }) {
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

  interface LookControlsInstance {
    el?: {
      object3D?: {
        matrixAutoUpdate?: boolean;
        updateMatrix?: () => void;
      };
      sceneEl?: {
        components?: Record<
          string,
          { permissionGranted?: boolean; updateProperties?: () => void }
        >;
      };
    };
    hasSavedPose?: boolean;
    restoreCameraPose?: () => void;
    previousHMDPosition?: { set: (x: number, y: number, z: number) => void };
  }

  const originalOnExitVR = (lookControlsProto as { onExitVR?: () => void })
    .onExitVR;
  (lookControlsProto as { onExitVR?: () => void }).onExitVR = function (
    this: LookControlsInstance,
  ) {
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

function neutralizeSceneWakeLock(): void {
  const sceneEl = document.querySelector("a-scene") as
    | (HTMLElement & SceneWakeLockHost)
    | null;
  if (!sceneEl) {
    return;
  }
  const apply = () => {
    neutralizeLegacyAFrameWakeLock(sceneEl);
  };
  apply();
  sceneEl.addEventListener("loaded", apply, { once: true });
}

function bootstrap(): void {
  neutralizeSceneWakeLock();
  if (import.meta.env.PROD) {
    void registerPwaServiceWorker();
  }
  const root = document.getElementById("app");
  if (!root) {
    throw new Error(
      "[Culturas Vivas] Root mounting container #app not found in document.",
    );
  }

  const currentRoute = RouteMatcher.getCurrentRoute();
  if (currentRoute === AppRoute.ADMIN) {
    const admin = new AdminController(root);
    (window as unknown as { __CV_ADMIN__?: AdminController }).__CV_ADMIN__ =
      admin;
  } else {
    const router = new AppRouter(root);
    (window as unknown as { __CV_ROUTER__?: AppRouter }).__CV_ROUTER__ = router;

    const sessionManager = new VisitorSessionManager();
    void sessionManager.start();
    (
      window as unknown as { __CV_SESSION__?: VisitorSessionManager }
    ).__CV_SESSION__ = sessionManager;

    const surveySubmissionService = new SurveySubmissionService();
    void surveySubmissionService.flushPending();
    window.addEventListener("online", () => {
      void surveySubmissionService.flushPending();
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
