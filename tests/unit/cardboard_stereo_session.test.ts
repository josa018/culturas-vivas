import { describe, expect, it, vi } from "vitest";
import { CARDBOARD_STEREO_TOKENS } from "../../src/experience/constants";
import {
  CardboardStereoSession,
  type CardboardStereoCameraLike,
  type CardboardStereoSceneLike,
} from "../../src/experience/cardboard-stereo-session";

describe("CardboardStereoSession", () => {
  it("splits viewport into left and right stereo scissor passes and restores monoscopic render on exit", () => {
    const originalRender = vi.fn();
    const setScissorTest = vi.fn();
    const setScissor = vi.fn();
    const setViewport = vi.fn();
    const clear = vi.fn();
    const getSize = vi.fn((out: { x: number; y: number }) => {
      out.x = 844;
      out.y = 390;
      return out;
    });

    const renderer = {
      autoClear: true,
      xr: { enabled: true },
      render: originalRender,
      setScissorTest,
      setScissor,
      setViewport,
      clear,
      getSize,
    };

    const states = new Set<string>();
    const addState = vi.fn((s: string) => states.add(s));
    const removeState = vi.fn((s: string) => states.delete(s));
    const is = vi.fn((s: string) => states.has(s));
    const emit = vi.fn();
    const enterVR = vi.fn();
    const exitVR = vi.fn();
    const updateMatrixWorld = vi.fn();

    const scene: CardboardStereoSceneLike = {
      renderer,
      object3D: { updateMatrixWorld },
      camera: { parent: {} },
      addState,
      removeState,
      is,
      emit,
      enterVR,
      exitVR,
    };

    const cameraL = { name: "left-eye" };
    const cameraR = { name: "right-eye" };
    const stereoCamera: CardboardStereoCameraLike = {
      aspect: 1,
      eyeSep: 0,
      cameraL,
      cameraR,
      update: vi.fn(),
    };

    const session = new CardboardStereoSession({
      createStereoCamera: () => stereoCamera,
    });

    expect(session.enter(scene)).toBe(true);
    expect(session.isActive()).toBe(true);
    expect(renderer.xr.enabled).toBe(false);
    expect(stereoCamera.aspect).toBe(CARDBOARD_STEREO_TOKENS.STEREO_CAMERA_ASPECT);
    expect(stereoCamera.eyeSep).toBe(CARDBOARD_STEREO_TOKENS.EYE_SEPARATION_M);
    expect(addState).toHaveBeenCalledWith(CARDBOARD_STEREO_TOKENS.VR_MODE_STATE);
    expect(emit).toHaveBeenCalledWith(CARDBOARD_STEREO_TOKENS.ENTER_VR_EVENT);
    expect(enterVR).not.toHaveBeenCalled();

    // Execute one A-Frame render call through the wrapped renderer
    const worldScene = { updateMatrixWorld };
    const mainCam = { parent: worldScene };
    renderer.render(worldScene, mainCam);

    expect(stereoCamera.update).toHaveBeenCalledWith(mainCam);
    expect(setScissorTest).toHaveBeenNthCalledWith(1, true);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(setScissor).toHaveBeenNthCalledWith(1, 0, 0, 422, 390);
    expect(setViewport).toHaveBeenNthCalledWith(1, 0, 0, 422, 390);
    expect(originalRender).toHaveBeenNthCalledWith(1, worldScene, cameraL);
    expect(setScissor).toHaveBeenNthCalledWith(2, 422, 0, 422, 390);
    expect(setViewport).toHaveBeenNthCalledWith(2, 422, 0, 422, 390);
    expect(originalRender).toHaveBeenNthCalledWith(2, worldScene, cameraR);
    expect(setScissorTest).toHaveBeenLastCalledWith(false);
    expect(setViewport).toHaveBeenLastCalledWith(0, 0, 844, 390);

    // Exit restores original renderer and emits exit-vr
    expect(session.exit()).toBe(true);
    expect(session.isActive()).toBe(false);
    expect(renderer.render).toBe(originalRender);
    expect(removeState).toHaveBeenCalledWith(CARDBOARD_STEREO_TOKENS.VR_MODE_STATE);
    expect(emit).toHaveBeenCalledWith(CARDBOARD_STEREO_TOKENS.EXIT_VR_EVENT);
    expect(exitVR).not.toHaveBeenCalled();

    // Idempotent second exit
    expect(session.exit()).toBe(false);
  });
});
