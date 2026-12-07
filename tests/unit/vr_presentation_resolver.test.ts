import { describe, expect, it, vi } from "vitest";
import { VR_PRESENTATION_MODE } from "../../src/experience/constants";
import {
  detectVrPresentationMode,
  resolveVrPresentationMode,
} from "../../src/experience/vr-presentation-resolver";

describe("VR presentation resolver", () => {
  it("classifies Android/Quest/Vision Pro, iPhone HTTPS, mobile without immersive-vr, HTTP mobile, and desktop deterministically", () => {
    expect(
      resolveVrPresentationMode({
        hasNavigatorXr: true,
        supportsImmersiveVr: true,
        isMobile: true,
        isSecureContext: true,
      }),
    ).toBe(VR_PRESENTATION_MODE.NATIVE_WEBXR);

    expect(
      resolveVrPresentationMode({
        hasNavigatorXr: true,
        supportsImmersiveVr: true,
        isMobile: false,
        isSecureContext: true,
      }),
    ).toBe(VR_PRESENTATION_MODE.NATIVE_WEBXR);

    expect(
      resolveVrPresentationMode({
        hasNavigatorXr: false,
        supportsImmersiveVr: false,
        isMobile: true,
        isSecureContext: true,
      }),
    ).toBe(VR_PRESENTATION_MODE.CARDBOARD_STEREO);

    expect(
      resolveVrPresentationMode({
        hasNavigatorXr: true,
        supportsImmersiveVr: false,
        isMobile: true,
        isSecureContext: true,
      }),
    ).toBe(VR_PRESENTATION_MODE.CARDBOARD_STEREO);

    expect(
      resolveVrPresentationMode({
        hasNavigatorXr: false,
        supportsImmersiveVr: false,
        isMobile: true,
        isSecureContext: false,
      }),
    ).toBe(VR_PRESENTATION_MODE.UNSUPPORTED_INSECURE);

    expect(
      resolveVrPresentationMode({
        hasNavigatorXr: false,
        supportsImmersiveVr: false,
        isMobile: false,
        isSecureContext: true,
      }),
    ).toBe(VR_PRESENTATION_MODE.DESKTOP_FULLSCREEN);
  });

  it("detectVrPresentationMode probes navigator.xr.isSessionSupported safely and falls back on errors", async () => {
    const isSessionSupported = vi.fn().mockResolvedValue(true);
    const nativeMode = await detectVrPresentationMode({
      xr: { isSessionSupported },
      isMobile: true,
      isSecureContext: true,
    });
    expect(isSessionSupported).toHaveBeenCalledWith("immersive-vr");
    expect(nativeMode).toBe(VR_PRESENTATION_MODE.NATIVE_WEBXR);

    const cardboardMode = await detectVrPresentationMode({
      xr: undefined,
      isMobile: true,
      isSecureContext: true,
    });
    expect(cardboardMode).toBe(VR_PRESENTATION_MODE.CARDBOARD_STEREO);

    const rejectingXrMode = await detectVrPresentationMode({
      xr: {
        isSessionSupported: vi.fn().mockRejectedValue(new Error("XR blocked")),
      },
      isMobile: true,
      isSecureContext: true,
    });
    expect(rejectingXrMode).toBe(VR_PRESENTATION_MODE.CARDBOARD_STEREO);
  });
});
