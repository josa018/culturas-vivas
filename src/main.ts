import "./style.css";
import { AppRoute, RouteMatcher } from "./navigation/route-matcher";
import { VisitorSessionManager } from "./session/visitor-session-manager";
import {
  neutralizeLegacyAFrameWakeLock,
  type SceneWakeLockHost,
} from "./experience/screen-wakelock-adapter";
import { registerPwaServiceWorker } from "./pwa/register-sw";
import { SurveySubmissionService } from "./survey/survey-submission-service";

export interface BootstrapAppOptions {
  readonly root?: HTMLElement | null;
  readonly route?: AppRoute;
  readonly isProd?: boolean;
  readonly loadAdminModule?: () => Promise<{
    AdminController: new (root: HTMLElement) => unknown;
  }>;
  readonly loadVisitorExperience?: () => Promise<unknown>;
  readonly loadAppRouter?: () => Promise<{
    AppRouter: new (root: HTMLElement) => unknown;
  }>;
  readonly createSessionManager?: () => { start: () => Promise<unknown> };
  readonly createSurveySubmissionService?: () => {
    flushPending: () => Promise<void>;
  };
  readonly registerPwa?: () => Promise<unknown> | void;
  readonly neutralizeWakeLock?: () => void;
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

/**
 * Bootstraps either the Admin CMS bundle or the Visitor 3D WebXR bundle using
 * route-level dynamic imports so `/admin` never downloads A-Frame and visitor
 * routes never download Chart.js or admin modules.
 */
export async function bootstrapApp(
  options: BootstrapAppOptions = {},
): Promise<void> {
  const root =
    options.root !== undefined ? options.root : document.getElementById("app");
  if (!root) {
    throw new Error(
      "[Culturas Vivas] Root mounting container #app not found in document.",
    );
  }

  const isProd = options.isProd ?? import.meta.env.PROD;
  const registerPwa = options.registerPwa ?? registerPwaServiceWorker;
  if (isProd) {
    void registerPwa();
  }

  const currentRoute = options.route ?? RouteMatcher.getCurrentRoute();
  if (currentRoute === AppRoute.ADMIN) {
    const loadAdmin =
      options.loadAdminModule ?? (() => import("./admin/index"));
    const { AdminController } = await loadAdmin();
    const admin = new AdminController(root);
    (window as unknown as { __CV_ADMIN__?: unknown }).__CV_ADMIN__ = admin;
    return;
  }

  const neutralizeWakeLock =
    options.neutralizeWakeLock ?? neutralizeSceneWakeLock;
  neutralizeWakeLock();

  const loadVisitorExperience =
    options.loadVisitorExperience ??
    (() => import("./experience/register-components"));
  const loadAppRouter = options.loadAppRouter ?? (() => import("./app"));

  await loadVisitorExperience();
  const { AppRouter } = await loadAppRouter();
  const router = new AppRouter(root);
  (window as unknown as { __CV_ROUTER__?: unknown }).__CV_ROUTER__ = router;

  const sessionManager = (
    options.createSessionManager ?? (() => new VisitorSessionManager())
  )();
  void sessionManager.start();
  (window as unknown as { __CV_SESSION__?: unknown }).__CV_SESSION__ =
    sessionManager;

  const surveySubmissionService = (
    options.createSurveySubmissionService ??
    (() => new SurveySubmissionService())
  )();
  void surveySubmissionService.flushPending();
  window.addEventListener("online", () => {
    void surveySubmissionService.flushPending();
  });
}

if (import.meta.env.MODE !== "test" && typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      void bootstrapApp();
    });
  } else {
    void bootstrapApp();
  }
}
