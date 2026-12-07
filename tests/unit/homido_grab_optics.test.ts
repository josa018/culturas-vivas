import { describe, expect, it } from "vitest";
import {
  CARDBOARD_STEREO_TOKENS,
  HOMIDO_GRAB_OPTICS_TOKENS,
} from "../../src/experience/constants";
import {
  computeBarrelDistortionFactor,
  computeHomidoOpticalViewport,
} from "../../src/experience/homido-grab-optics";

describe("Homido Grab optical viewport & Brown-Conrady distortion math", () => {
  it("exposes official Homido Grab optical tokens and aligns Cardboard eye separation to 60 mm", () => {
    expect(HOMIDO_GRAB_OPTICS_TOKENS.INTER_LENS_DISTANCE_M).toBe(0.06);
    expect(HOMIDO_GRAB_OPTICS_TOKENS.SCREEN_TO_LENS_DISTANCE_M).toBe(0.04);
    expect(HOMIDO_GRAB_OPTICS_TOKENS.FOV_DEG).toBe(100);
    expect(HOMIDO_GRAB_OPTICS_TOKENS.DISTORTION_K1).toBe(0.34);
    expect(HOMIDO_GRAB_OPTICS_TOKENS.DISTORTION_K2).toBe(0.1);
    expect(CARDBOARD_STEREO_TOKENS.EYE_SEPARATION_M).toBe(
      HOMIDO_GRAB_OPTICS_TOKENS.INTER_LENS_DISTANCE_M,
    );
  });

  it("clamps ultrawide 19.5:9 screens to a centered even-pixel 16:9 stereo viewport and preserves 16:9 screens", () => {
    const iphoneViewport = computeHomidoOpticalViewport(844, 390, 16 / 9);
    expect(iphoneViewport).toEqual({
      activeWidth: 692,
      activeHeight: 390,
      offsetX: 76,
      eyeWidth: 346,
      eyeHeight: 390,
      eyeAspect: 346 / 390,
    });

    const widescreenViewport = computeHomidoOpticalViewport(640, 360, 16 / 9);
    expect(widescreenViewport).toEqual({
      activeWidth: 640,
      activeHeight: 360,
      offsetX: 0,
      eyeWidth: 320,
      eyeHeight: 360,
      eyeAspect: 320 / 360,
    });
  });

  it("evaluates radial Brown-Conrady distortion factors deterministically", () => {
    expect(computeBarrelDistortionFactor(0, 0.34, 0.1)).toBe(1);
    expect(computeBarrelDistortionFactor(0.5, 0.34, 0.1)).toBeCloseTo(
      1.195,
      6,
    );
    expect(computeBarrelDistortionFactor(1, 0.34, 0.1)).toBeCloseTo(1.44, 6);
  });
});
