import { NavigationAction, ViewMode } from "../navigation/index";
import {
  CardboardStereoSession,
  type CardboardStereoSceneLike,
} from "../experience/cardboard-stereo-session";
import { VR_PRESENTATION_MODE, type VrPresentationMode } from "../experience/constants";
import {
  IosOrientationSync,
  type MagicWindowControlsLike,
} from "../experience/ios-orientation-sync";
import type {
  LandscapeGuardSnapshot,
  LandscapeOrientationController,
} from "./landscape-orientation-controller";
import { isMobileUserAgent } from "../experience/renderer-quality";
import {
  detectVrPresentationMode,
  resolveVrPresentationMode,
} from "../experience/vr-presentation-resolver";
import type { NavigationDispatcher } from "./base-screen";
import { CULTURAL_ASSETS, UI_CLASSES, UI_TEXT } from "./constants";
import type { AFrameSceneElement } from "./experience-camera-rig";

export type VrPresentationResolverFn = () =>
  | VrPresentationMode
  | Promise<VrPresentationMode>;

export interface ExperienceVrPresentationDeps {
  readonly dispatch: NavigationDispatcher;
  readonly orientationController: LandscapeOrientationController;
  readonly cardboardStereoSession: CardboardStereoSession;
  readonly iosOrientationSync?: IosOrientationSync | null;
  readonly vrPresentationResolver?: VrPresentationResolverFn;
  readonly getViewMode: () => string;
  readonly isExperienceActive: () => boolean;
  readonly onEnterVrFallbackOrientation: (scene: AFrameSceneElement) => void;
}

/**
 * Composable controller owning Portrait Guard DOM, Cardboard split-screen
 * overlay/session entry, iOS orientation sync, and native WebXR `enterVR`/`exitVR`
 * presentation lifecycle.
 */
export class ExperienceVrPresentation {
  private readonly deps: ExperienceVrPresentationDeps;
  private portraitGuardEl: HTMLElement | null = null;
  private portraitGuardTitleEl: HTMLElement | null = null;
  private portraitGuardDescEl: HTMLElement | null = null;
  private cardboardOverlayEl: HTMLElement | null = null;
  private iosOrientationSync: IosOrientationSync | null = null;
  private programmaticExit = false;

  constructor(deps: ExperienceVrPresentationDeps) {
    this.deps = deps;
    this.iosOrientationSync = deps.iosOrientationSync ?? null;
  }

  public isProgrammaticExit(): boolean {
    return this.programmaticExit;
  }

  public setProgrammaticExit(value: boolean): void {
    this.programmaticExit = value;
  }

  public setPortraitGuardVisible(visible: boolean): void {
    if (this.portraitGuardEl) {
      this.portraitGuardEl.hidden = !visible;
    }
  }

  public buildPortraitGuard(): HTMLElement {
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
      this.deps.dispatch(NavigationAction.REQUEST_EXIT);
    });

    card.append(icon, title, desc, exitBtn);
    backdrop.appendChild(card);
    this.portraitGuardEl = backdrop;
    return backdrop;
  }

  public buildCardboardOverlay(): HTMLElement {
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
      this.programmaticExit = false;
      this.iosOrientationSync?.stop();
      if (this.cardboardOverlayEl) {
        this.cardboardOverlayEl.hidden = true;
      }
      if (!this.deps.cardboardStereoSession.exit()) {
        this.deps.dispatch(NavigationAction.REQUEST_EXIT);
      }
    });

    overlay.append(divider, exitBtn);
    this.cardboardOverlayEl = overlay;
    return overlay;
  }

  public syncPortraitGuardCopy(): void {
    const isVr = this.deps.getViewMode() === ViewMode.VR;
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

  public syncCardboardOverlayVisibility(
    snapshot?: LandscapeGuardSnapshot,
  ): void {
    if (!this.cardboardOverlayEl) {
      return;
    }
    const activeSnapshot =
      snapshot ?? this.deps.orientationController.getSnapshot();
    const shouldShow =
      this.deps.cardboardStereoSession.isActive() &&
      !activeSnapshot.shouldShowPortraitGuard;
    this.cardboardOverlayEl.hidden = !shouldShow;
  }

  public activateVrPresentation(scene: AFrameSceneElement): void {
    if (this.deps.vrPresentationResolver) {
      const resolved = this.deps.vrPresentationResolver();
      if (typeof resolved === "string") {
        this.applyResolvedVrMode(scene, resolved);
      } else {
        void resolved.then((mode) => {
          if (
            !this.deps.isExperienceActive() ||
            this.deps.getViewMode() !== ViewMode.VR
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
    const ua =
      typeof navigator !== "undefined" ? (navigator.userAgent ?? "") : "";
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

  public safeProgrammaticExitVR(
    scene: AFrameSceneElement,
    onComplete?: () => void,
  ): void {
    this.iosOrientationSync?.stop();
    if (this.cardboardOverlayEl) {
      this.cardboardOverlayEl.hidden = true;
    }
    if (this.deps.cardboardStereoSession.isActive()) {
      this.programmaticExit = true;
      try {
        this.deps.cardboardStereoSession.exit();
      } finally {
        this.programmaticExit = false;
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
    this.programmaticExit = true;
    try {
      const result = scene.exitVR();
      if (result && typeof (result as Promise<void>).then === "function") {
        (result as Promise<void>)
          .catch((err: unknown) => {
            console.warn("[ExperienceScreenView] exitVR rejected:", err);
          })
          .finally(() => {
            this.programmaticExit = false;
            if (onComplete) {
              onComplete();
            }
          });
      } else {
        this.programmaticExit = false;
        if (onComplete) {
          onComplete();
        }
      }
    } catch {
      this.programmaticExit = false;
      if (onComplete) {
        onComplete();
      }
    }
  }

  public stopOrientationSync(): void {
    this.iosOrientationSync?.stop();
  }

  public teardown(): void {
    this.iosOrientationSync?.stop();
    this.portraitGuardEl = null;
    this.portraitGuardTitleEl = null;
    this.portraitGuardDescEl = null;
    this.cardboardOverlayEl = null;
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
      this.deps.onEnterVrFallbackOrientation(scene);
      return;
    }
    this.invokeNativeEnterVR(scene, false);
  }

  private enterCardboardStereo(scene: AFrameSceneElement): void {
    const entered = this.deps.cardboardStereoSession.enter(
      scene as unknown as CardboardStereoSceneLike,
    );
    if (!entered) {
      this.deps.onEnterVrFallbackOrientation(scene);
      return;
    }
    this.syncPortraitGuardCopy();
    this.deps.orientationController.activateVrFallback();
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
                this.deps.isExperienceActive() &&
                this.deps.getViewMode() === ViewMode.VR &&
                mode === VR_PRESENTATION_MODE.CARDBOARD_STEREO
              ) {
                this.enterCardboardStereo(scene);
              } else {
                this.deps.onEnterVrFallbackOrientation(scene);
              }
            });
            return;
          }
          this.deps.onEnterVrFallbackOrientation(scene);
        });
      }
    } catch (err: unknown) {
      console.warn("[ExperienceScreenView] enterVR error:", err);
      if (allowMobileCardboardFallback) {
        this.enterCardboardStereo(scene);
        return;
      }
      this.deps.onEnterVrFallbackOrientation(scene);
    }
  }
}
