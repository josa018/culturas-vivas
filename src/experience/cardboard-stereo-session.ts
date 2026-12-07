import { CARDBOARD_STEREO_TOKENS } from "./constants";
import {
  neutralizeLegacyAFrameWakeLock,
  ScreenWakeLockAdapter,
  type SceneWakeLockHost,
} from "./screen-wakelock-adapter";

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
  setScissorTest?: (enable: boolean) => void;
  setScissor?: (x: number, y: number, width: number, height: number) => void;
  setViewport?: (x: number, y: number, width: number, height: number) => void;
  clear?: () => void;
  getSize?: (target: CardboardSizeVector) => CardboardSizeVector;
}

export interface CardboardStereoSceneLike extends SceneWakeLockHost {
  renderer?: CardboardRendererLike;
  object3D?: {
    updateMatrixWorld?: (force?: boolean) => void;
  };
  camera?: {
    parent?: unknown;
    updateMatrixWorld?: (force?: boolean) => void;
  };
  addState?: (state: string) => void;
  removeState?: (state: string) => void;
  is?: (state: string) => boolean;
  emit?: (eventName: string, detail?: unknown, bubbles?: boolean) => void;
  dispatchEvent?: (event: Event) => boolean;
  enterVR?: () => Promise<void> | void;
  exitVR?: () => Promise<void> | void;
}

export interface CardboardStereoSessionOptions {
  readonly createStereoCamera?: () => CardboardStereoCameraLike | null;
  readonly wakeLockAdapter?: ScreenWakeLockAdapter;
}

function createDefaultStereoCamera(): CardboardStereoCameraLike | null {
  const g = globalThis as unknown as {
    AFRAME?: { THREE?: { StereoCamera?: new () => CardboardStereoCameraLike } };
    THREE?: { StereoCamera?: new () => CardboardStereoCameraLike };
  };
  const StereoCameraCtor =
    g.AFRAME?.THREE?.StereoCamera ?? g.THREE?.StereoCamera;
  return StereoCameraCtor ? new StereoCameraCtor() : null;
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
  if (typeof scene.dispatchEvent === "function" && typeof Event !== "undefined") {
    scene.dispatchEvent(new Event(eventName));
  }
}

/**
 * Zero-dependency compositional Cardboard stereo session over Three.js StereoCamera.
 * Renders left eye (Layers 0 + 1) and right eye (Layers 0 + 2) via scissor viewports
 * without allocating extra WebGLRenderTarget buffers.
 */
export class CardboardStereoSession {
  private readonly createStereoCamera: () => CardboardStereoCameraLike | null;
  private readonly wakeLockAdapter: ScreenWakeLockAdapter;
  private active = false;
  private activeScene: CardboardStereoSceneLike | null = null;
  private originalRender: ((scene: unknown, camera: unknown) => void) | null =
    null;
  private stereoCamera: CardboardStereoCameraLike | null = null;
  private readonly sizeScratch: CardboardSizeVector = createScratchSizeVector();

  constructor(options: CardboardStereoSessionOptions = {}) {
    this.createStereoCamera =
      options.createStereoCamera ?? createDefaultStereoCamera;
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

    stereoCamera.aspect = CARDBOARD_STEREO_TOKENS.STEREO_CAMERA_ASPECT;
    stereoCamera.eyeSep = CARDBOARD_STEREO_TOKENS.EYE_SEPARATION_M;

    const originalRender = renderer.render;
    let inStereoPass = false;

    renderer.render = (worldScene: unknown, mainCamera: unknown) => {
      if (inStereoPass || !this.active) {
        originalRender.call(renderer, worldScene, mainCamera);
        return;
      }

      inStereoPass = true;
      const prevAutoClear = renderer.autoClear !== false;

      try {
        const sceneObj = worldScene as {
          updateMatrixWorld?: (force?: boolean) => void;
        } | null;
        const camObj = mainCamera as {
          parent?: unknown;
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

        stereoCamera.update(mainCamera);

        const size = renderer.getSize
          ? renderer.getSize(this.sizeScratch)
          : this.sizeScratch;
        const width = size.x;
        const height = size.y;
        const halfWidth = width / 2;

        if (width <= 0 || height <= 0) {
          originalRender.call(renderer, worldScene, mainCamera);
          return;
        }

        renderer.setScissorTest?.(true);
        renderer.autoClear = false;
        if (prevAutoClear) {
          renderer.clear?.();
        }

        // Left eye viewport (Layer 0 + Layer 1)
        renderer.setScissor?.(0, 0, halfWidth, height);
        renderer.setViewport?.(0, 0, halfWidth, height);
        originalRender.call(renderer, worldScene, stereoCamera.cameraL);

        // Right eye viewport (Layer 0 + Layer 2)
        renderer.setScissor?.(halfWidth, 0, halfWidth, height);
        renderer.setViewport?.(halfWidth, 0, halfWidth, height);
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

    this.active = false;
    this.activeScene = null;
    this.originalRender = null;
    this.stereoCamera = null;

    if (renderer && originalRender) {
      renderer.render = originalRender;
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
