import {
  getSharedPerformancePreferencesStore,
  type PerformancePreferencesStore,
} from "../performance-preferences-store";
import {
  computeClampedPixelRatio,
  computeXrFramebufferScaleFactor,
  isMobileUserAgent,
} from "../renderer-quality";
import { bakeRoomShadowMap, type ShadowMapTarget } from "../shadow-baker";

export interface ToneMappingConstants {
  readonly NoToneMapping?: number;
  readonly ACESFilmicToneMapping?: number;
}

export interface RendererQualityDependencies {
  readonly getDevicePixelRatio?: () => number;
  readonly isMobileDevice?: () => boolean;
  readonly performancePreferencesStore?: PerformancePreferencesStore;
  readonly toneMappingConstants?: ToneMappingConstants;
}

export interface RendererQualitySceneElement extends HTMLElement {
  renderer?: {
    toneMapping?: number;
    shadowMap?: ShadowMapTarget;
    setPixelRatio?: (pixelRatio: number) => void;
    xr?: {
      setFramebufferScaleFactor?: (scale: number) => void;
    };
  };
}

export interface RendererQualityComponentInstance {
  el: RendererQualitySceneElement;
  renderStartHandler: (() => void) | null;
  enterVrHandler: (() => void) | null;
  exitVrHandler: (() => void) | null;
  unsubscribePerformance?: (() => void) | null;
  init: () => void;
  applyPixelRatio: () => void;
  applyXrFramebufferScale: () => void;
  applyToneMapping: () => void;
  remove: () => void;
}

function resolveToneMappingConstants(
  override?: ToneMappingConstants,
): ToneMappingConstants {
  if (override) {
    return override;
  }
  const g = globalThis as unknown as {
    AFRAME?: { THREE?: ToneMappingConstants };
    THREE?: ToneMappingConstants;
  };
  return g.AFRAME?.THREE ?? g.THREE ?? {};
}

/**
 * Composable A-Frame scene component that clamps WebGL pixel ratio, WebXR
 * framebuffer scale, and tone mapping across 2D, VR, and Performance Mode lifecycles.
 */
export function createRendererQualityComponentDefinition(
  deps: RendererQualityDependencies = {},
) {
  const resolveDpr =
    deps.getDevicePixelRatio ??
    (() =>
      typeof window !== "undefined" && typeof window.devicePixelRatio === "number"
        ? window.devicePixelRatio
        : 1);
  const resolveMobile =
    deps.isMobileDevice ?? (() => isMobileUserAgent());
  const resolvePerfStore = () =>
    deps.performancePreferencesStore ?? getSharedPerformancePreferencesStore();

  return {
    init: function (this: RendererQualityComponentInstance) {
      const applyShadows = () => {
        bakeRoomShadowMap(this.el, {
          performanceMode: resolvePerfStore().getPreferences().mode,
        });
      };

      this.renderStartHandler = () => {
        this.applyPixelRatio();
        this.applyToneMapping();
        applyShadows();
      };
      this.enterVrHandler = () => {
        this.applyXrFramebufferScale();
        this.applyToneMapping();
        applyShadows();
      };
      this.exitVrHandler = () => {
        this.applyPixelRatio();
        this.applyToneMapping();
        applyShadows();
      };
      this.applyPixelRatio();
      this.applyToneMapping();
      applyShadows();
      this.el.addEventListener?.("renderstart", this.renderStartHandler);
      this.el.addEventListener?.("enter-vr", this.enterVrHandler);
      this.el.addEventListener?.("exit-vr", this.exitVrHandler);

      let isFirstSync = true;
      this.unsubscribePerformance = resolvePerfStore().subscribe(() => {
        if (isFirstSync) {
          isFirstSync = false;
          return;
        }
        this.applyPixelRatio();
        this.applyXrFramebufferScale();
        this.applyToneMapping();
        applyShadows();
      });
    },

    applyPixelRatio: function (this: RendererQualityComponentInstance) {
      const mode = resolvePerfStore().getPreferences().mode;
      const targetDpr = computeClampedPixelRatio(
        resolveDpr(),
        resolveMobile(),
        mode,
      );
      this.el.renderer?.setPixelRatio?.(targetDpr);
    },

    applyXrFramebufferScale: function (this: RendererQualityComponentInstance) {
      const mode = resolvePerfStore().getPreferences().mode;
      const targetScale = computeXrFramebufferScaleFactor(
        resolveDpr(),
        resolveMobile(),
        mode,
      );
      this.el.renderer?.xr?.setFramebufferScaleFactor?.(targetScale);
    },

    applyToneMapping: function (this: RendererQualityComponentInstance) {
      if (!this.el.renderer || !("toneMapping" in this.el.renderer)) {
        return;
      }
      const profile = resolvePerfStore().getResolvedProfile();
      const constants = resolveToneMappingConstants(deps.toneMappingConstants);
      const target = profile.useACESFilmicToneMapping
        ? constants.ACESFilmicToneMapping
        : constants.NoToneMapping;
      if (typeof target === "number") {
        this.el.renderer.toneMapping = target;
      }
    },

    remove: function (this: RendererQualityComponentInstance) {
      this.unsubscribePerformance?.();
      this.unsubscribePerformance = null;
      if (this.renderStartHandler) {
        this.el.removeEventListener?.("renderstart", this.renderStartHandler);
        this.renderStartHandler = null;
      }
      if (this.enterVrHandler) {
        this.el.removeEventListener?.("enter-vr", this.enterVrHandler);
        this.enterVrHandler = null;
      }
      if (this.exitVrHandler) {
        this.el.removeEventListener?.("exit-vr", this.exitVrHandler);
        this.exitVrHandler = null;
      }
    },
  };
}

export function registerRendererQualityComponent(
  deps?: RendererQualityDependencies,
): void {
  const globalAFrame = (
    globalThis as unknown as {
      AFRAME?: {
        components?: Record<string, unknown>;
        registerComponent: (name: string, def: unknown) => void;
      };
    }
  ).AFRAME;

  if (
    globalAFrame &&
    typeof globalAFrame.registerComponent === "function" &&
    !globalAFrame.components?.["cv-renderer-quality"]
  ) {
    globalAFrame.registerComponent(
      "cv-renderer-quality",
      createRendererQualityComponentDefinition(deps),
    );
  }
}

if (typeof globalThis !== "undefined") {
  registerRendererQualityComponent();
}
