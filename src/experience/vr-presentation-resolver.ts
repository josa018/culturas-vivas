import {
  CARDBOARD_STEREO_TOKENS,
  VR_PRESENTATION_MODE,
  type VrPresentationMode,
} from "./constants";
import { isMobileUserAgent } from "./renderer-quality";

export interface VrPresentationCapabilityInput {
  readonly hasNavigatorXr: boolean;
  readonly supportsImmersiveVr: boolean;
  readonly isMobile: boolean;
  readonly isSecureContext: boolean;
}

export interface NavigatorXrPort {
  readonly isSessionSupported?: (mode: string) => Promise<boolean>;
}

export interface VrPresentationEnvironment {
  readonly xr?: NavigatorXrPort | null;
  readonly isMobile?: boolean;
  readonly isSecureContext?: boolean;
}

/**
 * Pure strategy resolver selecting native WebXR, iOS/mobile Cardboard stereo fallback,
 * desktop fullscreen, or insecure-context rejection without browser global dependencies.
 */
export function resolveVrPresentationMode(
  input: VrPresentationCapabilityInput,
): VrPresentationMode {
  if (input.hasNavigatorXr && input.supportsImmersiveVr) {
    return VR_PRESENTATION_MODE.NATIVE_WEBXR;
  }

  if (input.isMobile) {
    return input.isSecureContext
      ? VR_PRESENTATION_MODE.CARDBOARD_STEREO
      : VR_PRESENTATION_MODE.UNSUPPORTED_INSECURE;
  }

  return VR_PRESENTATION_MODE.DESKTOP_FULLSCREEN;
}

function readDefaultNavigatorXr(): NavigatorXrPort | undefined {
  if (typeof navigator === "undefined") {
    return undefined;
  }
  return (navigator as Navigator & { xr?: NavigatorXrPort }).xr;
}

function readDefaultSecureContext(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  return window.isSecureContext !== false;
}

function readDefaultMobileDevice(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const ua = navigator.userAgent ?? "";
  const isTouchMac =
    typeof navigator.maxTouchPoints === "number" &&
    navigator.maxTouchPoints > 1 &&
    /Macintosh/i.test(ua);
  return isMobileUserAgent(ua) || isTouchMac;
}

/**
 * Probes runtime WebXR support asynchronously and delegates classification to resolveVrPresentationMode.
 */
export async function detectVrPresentationMode(
  env: VrPresentationEnvironment = {},
): Promise<VrPresentationMode> {
  const xr = "xr" in env ? env.xr : readDefaultNavigatorXr();
  const isMobile =
    typeof env.isMobile === "boolean" ? env.isMobile : readDefaultMobileDevice();
  const isSecureContext =
    typeof env.isSecureContext === "boolean"
      ? env.isSecureContext
      : readDefaultSecureContext();

  const hasNavigatorXr = Boolean(xr);
  let supportsImmersiveVr = false;

  if (xr && typeof xr.isSessionSupported === "function") {
    try {
      supportsImmersiveVr = Boolean(
        await xr.isSessionSupported(
          CARDBOARD_STEREO_TOKENS.IMMERSIVE_VR_SESSION_MODE,
        ),
      );
    } catch {
      supportsImmersiveVr = false;
    }
  }

  return resolveVrPresentationMode({
    hasNavigatorXr,
    supportsImmersiveVr,
    isMobile,
    isSecureContext,
  });
}
