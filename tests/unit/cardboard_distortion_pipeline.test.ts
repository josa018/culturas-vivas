import { describe, expect, it, vi } from "vitest";
import { HOMIDO_GRAB_OPTICS_TOKENS } from "../../src/experience/constants";
import { computeHomidoOpticalViewport } from "../../src/experience/homido-grab-optics";
import {
  CardboardDistortionPipeline,
  type CardboardDistortionMaterialConfig,
  type CardboardRenderTargetLike,
} from "../../src/experience/cardboard-distortion-pipeline";

describe("CardboardDistortionPipeline", () => {
  it("caps renderTarget DPR to 1.5, configures Homido Grab Brown-Conrady shader chunks, renders L/R halves, draws centered pass, and disposes cleanly", () => {
    const targetDispose = vi.fn();
    const targetSetSize = vi.fn(function (
      this: CardboardRenderTargetLike,
      w: number,
      h: number,
    ) {
      this.width = w;
      this.height = h;
    });

    let capturedMaterialConfig: CardboardDistortionMaterialConfig | null = null;
    const quadDispose = vi.fn();
    const quadScene = { name: "post-quad-scene" };
    const quadCamera = { name: "post-ortho-cam" };

    const createRenderTarget = vi.fn(
      (width: number, height: number): CardboardRenderTargetLike => ({
        width,
        height,
        scissorTest: false,
        viewport: {
          x: 0,
          y: 0,
          z: width,
          w: height,
          set(x: number, y: number, z: number, w: number) {
            this.x = x;
            this.y = y;
            this.z = z;
            this.w = w;
          },
        },
        scissor: {
          x: 0,
          y: 0,
          z: width,
          w: height,
          set(x: number, y: number, z: number, w: number) {
            this.x = x;
            this.y = y;
            this.z = z;
            this.w = w;
          },
        },
        texture: { name: "rt-texture" },
        setSize: targetSetSize,
        dispose: targetDispose,
      }),
    );

    const createPostQuad = vi.fn((config: CardboardDistortionMaterialConfig) => {
      capturedMaterialConfig = config;
      return {
        scene: quadScene,
        camera: quadCamera,
        setTexture: vi.fn(),
        dispose: quadDispose,
      };
    });

    const pipeline = new CardboardDistortionPipeline({
      createRenderTarget,
      createPostQuad,
    });

    expect(capturedMaterialConfig).not.toBeNull();
    expect(capturedMaterialConfig!.k1).toBe(
      HOMIDO_GRAB_OPTICS_TOKENS.DISTORTION_K1,
    );
    expect(capturedMaterialConfig!.k2).toBe(
      HOMIDO_GRAB_OPTICS_TOKENS.DISTORTION_K2,
    );
    expect(capturedMaterialConfig!.fragmentShader).toContain(
      "#include <tonemapping_fragment>",
    );
    expect(capturedMaterialConfig!.fragmentShader).toContain(
      "#include <colorspace_fragment>",
    );

    const setRenderTarget = vi.fn();
    const setScissorTest = vi.fn();
    const setViewport = vi.fn();
    const clear = vi.fn();
    const renderPass = vi.fn();
    // Simulate iPhone Retina dpr = 3 -> must clamp to 1.5
    const renderer = {
      getPixelRatio: () => 3,
      setRenderTarget,
      setScissorTest,
      setViewport,
      clear,
    };

    const viewport = computeHomidoOpticalViewport(844, 390);
    // 692 * 1.5 = 1038 (even), 390 * 1.5 = 585
    const worldScene = { name: "world" };
    const cameraL = { name: "camL" };
    const cameraR = { name: "camR" };

    pipeline.renderStereoViewsToTarget(
      renderer,
      worldScene,
      { cameraL, cameraR },
      viewport,
      renderPass,
    );

    expect(createRenderTarget).toHaveBeenCalledWith(1038, 585);
    expect(renderPass).toHaveBeenNthCalledWith(1, worldScene, cameraL);
    expect(renderPass).toHaveBeenNthCalledWith(2, worldScene, cameraR);

    pipeline.renderDistortedToScreen(
      renderer,
      viewport,
      844,
      390,
      renderPass,
    );

    expect(setRenderTarget).toHaveBeenCalledWith(null);
    expect(setViewport).toHaveBeenCalledWith(76, 0, 692, 390);
    expect(renderPass).toHaveBeenCalledWith(quadScene, quadCamera);
    expect(setViewport).toHaveBeenLastCalledWith(0, 0, 844, 390);

    pipeline.dispose();
    expect(targetDispose).toHaveBeenCalledTimes(1);
    expect(quadDispose).toHaveBeenCalledTimes(1);
  });
});
