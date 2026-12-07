import { describe, expect, it } from "vitest";
import { computeAdaptiveCameraFovDeg } from "../../src/experience/camera-fov";
import { CAMERA_FOV_TOKENS } from "../../src/experience/constants";
import { ViewMode } from "../../src/navigation/types";

describe("computeAdaptiveCameraFovDeg", () => {
  it("returns VR default vertical FOV when viewMode is VR regardless of viewport dimensions", () => {
    expect(
      computeAdaptiveCameraFovDeg({
        viewMode: ViewMode.VR,
        viewportWidth: 844,
        viewportHeight: 390,
      }),
    ).toBe(CAMERA_FOV_TOKENS.VR_DEFAULT_VFOV_DEG);
  });

  it("maps wide mobile landscape, 16:9, 4:3, portrait, and invalid 2D viewports deterministically", () => {
    expect(
      computeAdaptiveCameraFovDeg({
        viewMode: ViewMode.TOUCH_2D,
        viewportWidth: 844,
        viewportHeight: 390,
      }),
    ).toBe(50);

    expect(
      computeAdaptiveCameraFovDeg({
        viewMode: ViewMode.TOUCH_2D,
        viewportWidth: 800,
        viewportHeight: 360,
      }),
    ).toBe(50);

    expect(
      computeAdaptiveCameraFovDeg({
        viewMode: ViewMode.TOUCH_2D,
        viewportWidth: 1280,
        viewportHeight: 720,
      }),
    ).toBe(57);

    expect(
      computeAdaptiveCameraFovDeg({
        viewMode: ViewMode.TOUCH_2D,
        viewportWidth: 1024,
        viewportHeight: 768,
      }),
    ).toBe(71.8);

    expect(
      computeAdaptiveCameraFovDeg({
        viewMode: ViewMode.TOUCH_2D,
        viewportWidth: 390,
        viewportHeight: 844,
      }),
    ).toBe(80);

    expect(
      computeAdaptiveCameraFovDeg({
        viewMode: ViewMode.TOUCH_2D,
        viewportWidth: 0,
        viewportHeight: 0,
      }),
    ).toBe(CAMERA_FOV_TOKENS.TOUCH_2D_FALLBACK_VFOV_DEG);

    expect(
      computeAdaptiveCameraFovDeg({
        viewMode: ViewMode.TOUCH_2D,
        viewportWidth: Number.NaN,
        viewportHeight: 390,
      }),
    ).toBe(CAMERA_FOV_TOKENS.TOUCH_2D_FALLBACK_VFOV_DEG);
  });
});
