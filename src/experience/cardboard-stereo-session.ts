import {
  createDefaultCardboardDistortionPipeline,
  type CardboardDistortionPipelinePort,
} from "./cardboard-distortion-pipeline";
import { CARDBOARD_STEREO_TOKENS } from "./constants";
import { computeHomidoOpticalViewport } from "./homido-grab-optics";
import {
  neutralizeLegacyAFrameWakeLock,
  ScreenWakeLockAdapter,
  type SceneWakeLockHost,
} from "./screen-wakelock-adapter";

const LOOK_CONTROLS_SELECTOR = "[look-controls], a-camera";
const LOOK_CONTROLS_COMPONENT = "look-controls";
const TOUCH_ENABLED_PROP = "touchEnabled";

export interface CardboardSizeVector {
  x: number;
  y: number;
  set?: (x: number, y: number) => CardboardSizeVector;
}

export interface CardboardStereoCameraLike {
  aspect: number;
  eyeSep: number;
  cameraL: unknown;
  cameraR: unknown;
  update(camera: unknown): void;
}

export interface CardboardRendererLike {
  autoClear?: boolean;
  xr?: {
    enabled?: boolean;
  };
  render: (scene: unknown, camera: unknown) => void;
  setRenderTarget?: (target: unknown | null) => void;
  setScissorTest?: (enable: boolean) => void;
  setScissor?: (x: number, y: number, width: number, height: number) => void;
  setViewport?: (x: number, y: number, width: number, height: number) => void;
  clear?: () => void;
  getSize?: (target: CardboardSizeVector) => CardboardSizeVector;
  getPixelRatio?: () => number;
}

export interface CardboardStereoSceneLike extends SceneWakeLockHost {
  renderer?: CardboardRendererLike;
  object3D?: {
    updateMatrixWorld?: (force?: boolean) => void;
  };
  camera?: {
    parent?: unknown;
    aspect?: number;
    updateMatrixWorld?: (force?: boolean) => void;
  };
  querySelector?: (selector: string) => Element | null;
  addState?: (state: string) => void;
  removeState?: (state: string) => void;
  is?: (state: string) => boolean;
  emit?: (eventName: string, detail?: unknown, bubbles?: boolean) => void;
  dispatchEvent?: (event: Event) => boolean;
  enterVR?: () => Promise<void> | void;
  exitVR?: () => Promise<void> | void;
}

export interface CameraTouchLockPort {
  getTouchEnabled(): boolean;
  setTouchEnabled(enabled: boolean): void;
}

export interface CardboardStereoSessionOptions {
  readonly createStereoCamera?: () => CardboardStereoCameraLike | null;
  readonly createDistortionPipeline?: () => CardboardDistortionPipelinePort | null;
  readonly resolveCameraTouchLockPort?: (
    scene: CardboardStereoSceneLike,
  ) => CameraTouchLockPort | null;
  readonly wakeLockAdapter?: ScreenWakeLockAdapter;
}

function createDefaultStereoCamera(): CardboardStereoCameraLike | null {
  const g = globalThis as unknown as {
    AFRAME?: {
      THREE?: { StereoCamera?: new () => CardboardStereoCameraLike };
    };
    THREE?: { StereoCamera?: new () => CardboardStereoCameraLike };
  };
  const StereoCameraCtor =
    g.AFRAME?.THREE?.StereoCamera ?? g.THREE?.StereoCamera;
  return StereoCameraCtor ? new StereoCameraCtor() : null;
}

function resolveDefaultCameraTouchLockPort(
  scene: CardboardStereoSceneLike,
): CameraTouchLockPort | null {
  if (typeof scene.querySelector !== "function") {
    return null;
  }
  const cameraEl = scene.querySelector(LOOK_CONTROLS_SELECTOR) as
    | (Element & {
        components?: Record<
          string,
          { data?: { touchEnabled?: boolean } } | undefined
        >;
        setAttribute?: (
          name: string,
          propOrVal: string,
          val?: unknown,
        ) => void;
      })
    | null;
  if (!cameraEl) {
    return null;
  }
  const comp = cameraEl.components?.[LOOK_CONTROLS_COMPONENT];
  if (!comp?.data || typeof comp.data.touchEnabled !== "boolean") {
    return null;
  }
  return {
    getTouchEnabled: () => Boolean(comp.data?.touchEnabled),
    setTouchEnabled: (enabled: boolean) => {
      if (comp.data) {
        comp.data.touchEnabled = enabled;
      }
      try {
        cameraEl.setAttribute?.(
          LOOK_CONTROLS_COMPONENT,
          TOUCH_ENABLED_PROP,
          enabled,
        );
      } catch {
        // Ignore DOM attribute update failures on synthetic test elements
      }
    },
  };
}

function createScratchSizeVector(): CardboardSizeVector {
  const g = globalThis as unknown as {
    AFRAME?: { THREE?: { Vector2?: new () => CardboardSizeVector } };
    THREE?: { Vector2?: new () => CardboardSizeVector };
  };
  const Vector2Ctor = g.AFRAME?.THREE?.Vector2 ?? g.THREE?.Vector2;
  if (Vector2Ctor) {
    return new Vector2Ctor();
  }
  const vec: CardboardSizeVector = {
    x: 0,
    y: 0,
    set(x: number, y: number) {
      vec.x = x;
      vec.y = y;
      return vec;
    },
  };
  return vec;
}

function emitSceneEvent(
  scene: CardboardStereoSceneLike,
  eventName: string,
): void {
  if (typeof scene.emit === "function") {
    scene.emit(eventName);
    return;
  }
  if (
    typeof scene.dispatchEvent === "function" &&
    typeof Event !== "undefined"
  ) {
    scene.dispatchEvent(new Event(eventName));
  }
}

/**
 * Compositional Cardboard stereo session calibrated to the Homido Grab viewer
 * (60 mm IPD, centered 16:9 optical viewport, Brown-Conrady barrel-distortion pass
 * with centered-scissor fallback, and camera touch-look lock).
 */
export class CardboardStereoSession {
  private readonly createStereoCamera: () => CardboardStereoCameraLike | null;
  private readonly createDistortionPipeline: () => CardboardDistortionPipelinePort | null;
  private readonly resolveCameraTouchLockPort: (
    scene: CardboardStereoSceneLike,
  ) => CameraTouchLockPort | null;
  private readonly wakeLockAdapter: ScreenWakeLockAdapter;

  private active = false;
  private activeScene: CardboardStereoSceneLike | null = null;
  private originalRender: ((scene: unknown, camera: unknown) => void) | null =
    null;
  private stereoCamera: CardboardStereoCameraLike | null = null;
  private distortionPipeline: CardboardDistortionPipelinePort | null = null;
  private touchLockPort: CameraTouchLockPort | null = null;
  private savedTouchEnabled: boolean | null = null;
  private readonly sizeScratch: CardboardSizeVector = createScratchSizeVector();

  constructor(options: CardboardStereoSessionOptions = {}) {
    this.createStereoCamera =
      options.createStereoCamera ?? createDefaultStereoCamera;
    this.createDistortionPipeline =
      options.createDistortionPipeline ??
      createDefaultCardboardDistortionPipeline;
    this.resolveCameraTouchLockPort =
      options.resolveCameraTouchLockPort ?? resolveDefaultCameraTouchLockPort;
    this.wakeLockAdapter =
      options.wakeLockAdapter ?? new ScreenWakeLockAdapter();
  }

  public isActive(): boolean {
    return this.active;
  }

  public enter(scene: CardboardStereoSceneLike): boolean {
    if (this.active) {
      return true;
    }
    const renderer = scene.renderer;
    if (!renderer || typeof renderer.render !== "function") {
      return false;
    }
    const stereoCamera = this.createStereoCamera();
    if (!stereoCamera) {
      return false;
    }

    neutralizeLegacyAFrameWakeLock(scene, this.wakeLockAdapter);

    if (renderer.xr) {
      renderer.xr.enabled = false;
    }

    let pipeline: CardboardDistortionPipelinePort | null = null;
    try {
      pipeline = this.createDistortionPipeline();
    } catch {
      pipeline = null;
    }

    const touchPort = this.resolveCameraTouchLockPort(scene);
    if (touchPort) {
      this.savedTouchEnabled = touchPort.getTouchEnabled();
      touchPort.setTouchEnabled(false);
      this.touchLockPort = touchPort;
    }

    stereoCamera.aspect = CARDBOARD_STEREO_TOKENS.STEREO_CAMERA_ASPECT;
    stereoCamera.eyeSep = CARDBOARD_STEREO_TOKENS.EYE_SEPARATION_M;

    const originalRender = renderer.render;
    const rawRenderPass = (s: unknown, c: unknown): void => {
      originalRender.call(renderer, s, c);
    };
    let inStereoPass = false;

    renderer.render = (worldScene: unknown, mainCamera: unknown) => {
      if (inStereoPass || !this.active) {
        originalRender.call(renderer, worldScene, mainCamera);
        return;
      }

      inStereoPass = true;
      const prevAutoClear = renderer.autoClear !== false;

      try {
        const size = renderer.getSize
          ? renderer.getSize(this.sizeScratch)
          : this.sizeScratch;
        const width = size.x;
        const height = size.y;

        if (width <= 0 || height <= 0) {
          originalRender.call(renderer, worldScene, mainCamera);
          return;
        }

        const opticalViewport = computeHomidoOpticalViewport(width, height);

        const sceneObj = worldScene as {
          updateMatrixWorld?: (force?: boolean) => void;
        } | null;
        const camObj = mainCamera as {
          parent?: unknown;
          aspect?: number;
          updateMatrixWorld?: (force?: boolean) => void;
        } | null;

        if (sceneObj && typeof sceneObj.updateMatrixWorld === "function") {
          sceneObj.updateMatrixWorld();
        } else if (
          camObj &&
          camObj.parent === null &&
          typeof camObj.updateMatrixWorld === "function"
        ) {
          camObj.updateMatrixWorld();
        }

        const mainAspect =
          typeof camObj?.aspect === "number" && camObj.aspect > 0
            ? camObj.aspect
            : width / height;
        stereoCamera.aspect =
          mainAspect > 0
            ? opticalViewport.eyeAspect / mainAspect
            : CARDBOARD_STEREO_TOKENS.STEREO_CAMERA_ASPECT;
        stereoCamera.update(mainCamera);

        renderer.autoClear = false;

        if (this.distortionPipeline) {
          this.distortionPipeline.renderStereoViewsToTarget(
            renderer,
            worldScene,
            stereoCamera,
            opticalViewport,
            rawRenderPass,
          );
          this.distortionPipeline.renderDistortedToScreen(
            renderer,
            opticalViewport,
            width,
            height,
            rawRenderPass,
          );
          return;
        }

        // Centered 16:9 dual-scissor fallback (black side margins on > 16:9 phones)
        renderer.setScissorTest?.(false);
        renderer.setViewport?.(0, 0, width, height);
        if (prevAutoClear) {
          renderer.clear?.();
        }

        renderer.setScissorTest?.(true);

        const leftX = opticalViewport.offsetX;
        const rightX = opticalViewport.offsetX + opticalViewport.eyeWidth;
        const eyeW = opticalViewport.eyeWidth;
        const eyeH = opticalViewport.eyeHeight;

        renderer.setScissor?.(leftX, 0, eyeW, eyeH);
        renderer.setViewport?.(leftX, 0, eyeW, eyeH);
        originalRender.call(renderer, worldScene, stereoCamera.cameraL);

        renderer.setScissor?.(rightX, 0, eyeW, eyeH);
        renderer.setViewport?.(rightX, 0, eyeW, eyeH);
        originalRender.call(renderer, worldScene, stereoCamera.cameraR);

        renderer.setScissorTest?.(false);
        renderer.setViewport?.(0, 0, width, height);
      } finally {
        renderer.autoClear = prevAutoClear;
        inStereoPass = false;
      }
    };

    this.active = true;
    this.activeScene = scene;
    this.originalRender = originalRender;
    this.stereoCamera = stereoCamera;
    this.distortionPipeline = pipeline;

    scene.addState?.(CARDBOARD_STEREO_TOKENS.VR_MODE_STATE);
    emitSceneEvent(scene, CARDBOARD_STEREO_TOKENS.ENTER_VR_EVENT);
    return true;
  }

  public exit(): boolean {
    if (!this.active || !this.activeScene) {
      return false;
    }

    const scene = this.activeScene;
    const renderer = scene.renderer;
    const originalRender = this.originalRender;
    const pipeline = this.distortionPipeline;
    const touchPort = this.touchLockPort;
    const savedTouch = this.savedTouchEnabled;

    this.active = false;
    this.activeScene = null;
    this.originalRender = null;
    this.stereoCamera = null;
    this.distortionPipeline = null;
    this.touchLockPort = null;
    this.savedTouchEnabled = null;

    if (pipeline) {
      pipeline.dispose();
    }

    if (touchPort && savedTouch !== null) {
      touchPort.setTouchEnabled(savedTouch);
    }

    if (renderer && originalRender) {
      renderer.render = originalRender;
      renderer.setRenderTarget?.(null);
      const size = renderer.getSize
        ? renderer.getSize(this.sizeScratch)
        : this.sizeScratch;
      renderer.setScissorTest?.(false);
      if (size.x > 0 && size.y > 0) {
        renderer.setViewport?.(0, 0, size.x, size.y);
      }
    }

    scene.removeState?.(CARDBOARD_STEREO_TOKENS.VR_MODE_STATE);
    emitSceneEvent(scene, CARDBOARD_STEREO_TOKENS.EXIT_VR_EVENT);
    return true;
  }
}
