import { describe, expect, it, vi } from "vitest";
import {
  CARDBOARD_STEREO_TOKENS,
  HOMIDO_GRAB_OPTICS_TOKENS,
} from "../../src/experience/constants";
import type { CardboardDistortionPipelinePort } from "../../src/experience/cardboard-distortion-pipeline";
import {
  CardboardStereoSession,
  type CardboardStereoCameraLike,
  type CardboardStereoSceneLike,
} from "../../src/experience/cardboard-stereo-session";

describe("CardboardStereoSession", () => {
  it("falls back to centered 16:9 Homido Grab scissor viewports when distortion pipeline is absent, locks touch-look, and restores monoscopic render on exit", () => {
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

    let touchEnabled = true;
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
      createDistortionPipeline: () => null,
      resolveCameraTouchLockPort: () => ({
        getTouchEnabled: () => touchEnabled,
        setTouchEnabled: (next: boolean) => {
          touchEnabled = next;
        },
      }),
    });

    expect(session.enter(scene)).toBe(true);
    expect(session.isActive()).toBe(true);
    expect(touchEnabled).toBe(false);
    expect(renderer.xr.enabled).toBe(false);
    expect(stereoCamera.eyeSep).toBe(
      HOMIDO_GRAB_OPTICS_TOKENS.INTER_LENS_DISTANCE_M,
    );
    expect(addState).toHaveBeenCalledWith(
      CARDBOARD_STEREO_TOKENS.VR_MODE_STATE,
    );
    expect(emit).toHaveBeenCalledWith(CARDBOARD_STEREO_TOKENS.ENTER_VR_EVENT);
    expect(enterVR).not.toHaveBeenCalled();

    const worldScene = { updateMatrixWorld };
    const mainCam = { parent: worldScene, aspect: 844 / 390 };
    renderer.render(worldScene, mainCam);

    expect(stereoCamera.update).toHaveBeenCalledWith(mainCam);
    expect(stereoCamera.aspect).toBeCloseTo(346 / 844, 6);
    expect(setScissorTest).toHaveBeenNthCalledWith(1, false);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(setScissor).toHaveBeenNthCalledWith(1, 76, 0, 346, 390);
    expect(setViewport).toHaveBeenCalledWith(76, 0, 346, 390);
    expect(originalRender).toHaveBeenNthCalledWith(1, worldScene, cameraL);
    expect(setScissor).toHaveBeenNthCalledWith(2, 422, 0, 346, 390);
    expect(setViewport).toHaveBeenCalledWith(422, 0, 346, 390);
    expect(originalRender).toHaveBeenNthCalledWith(2, worldScene, cameraR);
    expect(setScissorTest).toHaveBeenLastCalledWith(false);
    expect(setViewport).toHaveBeenLastCalledWith(0, 0, 844, 390);

    expect(session.exit()).toBe(true);
    expect(session.isActive()).toBe(false);
    expect(touchEnabled).toBe(true);
    expect(renderer.render).toBe(originalRender);
    expect(removeState).toHaveBeenCalledWith(
      CARDBOARD_STEREO_TOKENS.VR_MODE_STATE,
    );
    expect(emit).toHaveBeenCalledWith(CARDBOARD_STEREO_TOKENS.EXIT_VR_EVENT);
    expect(exitVR).not.toHaveBeenCalled();
    expect(session.exit()).toBe(false);
  });

  it("executes Homido Grab barrel-distortion pipeline when available and disposes GPU buffers on exit", () => {
    const originalRender = vi.fn();
    const setRenderTarget = vi.fn();
    const getSize = vi.fn((out: { x: number; y: number }) => {
      out.x = 844;
      out.y = 390;
      return out;
    });
    const renderer = {
      autoClear: true,
      xr: { enabled: true },
      render: originalRender,
      setRenderTarget,
      getSize,
    };
    const scene: CardboardStereoSceneLike = {
      renderer,
      object3D: { updateMatrixWorld: vi.fn() },
      addState: vi.fn(),
      removeState: vi.fn(),
      emit: vi.fn(),
    };

    const cameraL = { name: "camL" };
    const cameraR = { name: "camR" };
    const stereoCamera: CardboardStereoCameraLike = {
      aspect: 1,
      eyeSep: 0,
      cameraL,
      cameraR,
      update: vi.fn(),
    };

    const pipeline: CardboardDistortionPipelinePort = {
      renderStereoViewsToTarget: vi.fn(),
      renderDistortedToScreen: vi.fn(),
      dispose: vi.fn(),
    };

    const session = new CardboardStereoSession({
      createStereoCamera: () => stereoCamera,
      createDistortionPipeline: () => pipeline,
    });

    expect(session.enter(scene)).toBe(true);
    expect(stereoCamera.eyeSep).toBe(0.06);

    const worldScene = { updateMatrixWorld: vi.fn() };
    const mainCam = { parent: worldScene, aspect: 844 / 390 };
    renderer.render(worldScene, mainCam);

    expect(pipeline.renderStereoViewsToTarget).toHaveBeenCalledTimes(1);
    expect(pipeline.renderDistortedToScreen).toHaveBeenCalledTimes(1);
    expect(pipeline.renderDistortedToScreen).toHaveBeenCalledWith(
      renderer,
      expect.objectContaining({
        offsetX: 76,
        activeWidth: 692,
        activeHeight: 390,
      }),
      844,
      390,
      expect.any(Function),
    );

    expect(session.exit()).toBe(true);
    expect(pipeline.dispose).toHaveBeenCalledTimes(1);
    expect(setRenderTarget).toHaveBeenCalledWith(null);
  });
});
