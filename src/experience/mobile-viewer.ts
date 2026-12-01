import type { WebGLRenderer } from "three";

// A-Frame 1.8 no longer provides Cardboard rendering without WebXR.
// Keep the same scene/camera and eye layers, but render two views on phones.
type RendererPort = Pick<WebGLRenderer,
  "render" | "getSize" | "getViewport" | "getScissor" | "getScissorTest" |
  "setViewport" | "setScissor" | "setScissorTest" | "setSize" | "xr">;
export interface MobileViewerScene extends HTMLElement {
  renderer: RendererPort;
  camera?: import("three").PerspectiveCamera;
  components: Record<string, { permissionGranted?: boolean }>;
  enterVR: () => Promise<unknown>;
  exitVR: () => Promise<unknown>;
  checkHeadsetConnected: () => boolean;
  addState: (state: string) => void;
  removeState: (state: string) => void;
  emit: (event: string) => void;
  resize: () => void;
  addFullScreenStyles: () => void;
  removeFullScreenStyles: () => void;
}
type ThreePort = Pick<typeof import("three"), "StereoCamera" | "Vector2" | "Vector4">;

export function isViewerPhone(): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Must be called synchronously from the start/retry button, before any await. */
export async function requestViewerMotion(
  scene: MobileViewerScene,
  isActive: () => boolean = () => true,
): Promise<boolean> {
  const status = document.getElementById("vr-status-message");
  const orientation = (window as unknown as {
    DeviceOrientationEvent?: { requestPermission?: () => Promise<string> };
  }).DeviceOrientationEvent;
  let granted = false;
  try {
    if (!window.isSecureContext) {
      throw new Error("Abre el sitio con HTTPS para permitir los sensores.");
    }
    if (!orientation) {
      throw new Error("Este navegador no ofrece sensores de orientación.");
    }
    granted = !orientation.requestPermission ||
      await orientation.requestPermission() === "granted";
    if (!granted) {
      throw new Error("Permiso de movimiento denegado. Permítelo en Safari y vuelve a intentar, o usa el modo táctil.");
    }
    const permission = scene.components["device-orientation-permission-ui"];
    if (permission) permission.permissionGranted = true;
    scene.emit("deviceorientationpermissiongranted");
    if (status && isActive()) status.style.display = "none";
  } catch (error) {
    if (status && isActive()) {
      status.textContent = error instanceof Error ? error.message :
        "No se pudo activar el movimiento. Puedes usar el modo táctil.";
      status.style.display = "block";
    }
  }
  return granted;
}

export function installMobileViewer(
  scene: MobileViewerScene,
  three: ThreePort,
  supportsNativeVr: () => boolean = () => scene.checkHeadsetConnected(),
): () => void {
  const originalEnter = scene.enterVR;
  const originalExit = scene.exitVR;
  const originalResize = scene.resize;
  const originalHeadsetCheck = scene.checkHeadsetConnected;
  let restoreRender: (() => void) | undefined;
  let controls: HTMLElement | undefined;
  let session = 0;
  let ownsFullscreen = false;
  const onFullscreenChange = () => {
    if (ownsFullscreen && !document.fullscreenElement && restoreRender) {
      void scene.exitVR();
    }
  };
  document.addEventListener("fullscreenchange", onFullscreenChange);

  scene.enterVR = function () {
    if (!isViewerPhone() || supportsNativeVr()) {
      return originalEnter.call(scene);
    }
    if (restoreRender) return Promise.resolve();

    // Initiate the iOS prompt in the original click stack, not in enter-vr.
    const currentSession = ++session;
    const isActive = () => session === currentSession;
    void requestViewerMotion(scene, isActive);
    const renderer = scene.renderer;
    const originalRender = renderer.render;
    const xrEnabled = renderer.xr.enabled;
    const stereo = new three.StereoCamera();
    const size = new three.Vector2();
    const viewport = new three.Vector4();
    const scissor = new three.Vector4();
    stereo.aspect = 0.5;
    renderer.xr.enabled = false;
    // AR-only phones are not VR headsets. Keep look-controls using the gyro.
    scene.checkHeadsetConnected = () => false;
    renderer.render = function (world, camera) {
      // Update parent rig transforms before deriving the two eye matrices.
      world.updateMatrixWorld();
      camera.updateMatrixWorld();
      stereo.update(camera as import("three").PerspectiveCamera);
      renderer.getSize(size);
      renderer.getViewport(viewport);
      renderer.getScissor(scissor);
      const scissorTest = renderer.getScissorTest();
      const half = size.x / 2;
      try {
        renderer.setScissorTest(true);
        renderer.setScissor(0, 0, half, size.y);
        renderer.setViewport(0, 0, half, size.y);
        originalRender.call(renderer, world, stereo.cameraL);
        renderer.setScissor(half, 0, half, size.y);
        renderer.setViewport(half, 0, half, size.y);
        originalRender.call(renderer, world, stereo.cameraR);
      } finally {
        renderer.setViewport(viewport);
        renderer.setScissor(scissor);
        renderer.setScissorTest(scissorTest);
      }
    };
    restoreRender = () => {
      renderer.render = originalRender;
      renderer.xr.enabled = xrEnabled;
      scene.resize = originalResize;
    };
    // A-Frame skips mobile resize in vr-mode, assuming WebXR owns the canvas.
    // Cardboard must instead follow Safari's viewport after rotation/fullscreen.
    scene.resize = () => {
      if (!scene.camera) return;
      const width = window.innerWidth;
      const height = window.innerHeight;
      scene.camera.aspect = width / height;
      scene.camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      scene.emit("rendererresize");
    };

    controls = document.createElement("div");
    controls.className = "cv-mobile-viewer-controls";
    const hint = document.createElement("span");
    hint.className = "cv-mobile-viewer-rotate";
    hint.textContent = "Gira el iPhone o celular horizontalmente y colócalo en el visor.";
    const retry = document.createElement("button");
    retry.textContent = "Activar movimiento";
    retry.onclick = (event) => {
      event.stopPropagation();
      void requestViewerMotion(scene, isActive);
    };
    const exit = document.createElement("button");
    exit.textContent = "Salir / modo táctil";
    exit.onclick = (event) => {
      event.stopPropagation();
      void scene.exitVR();
    };
    controls.append(hint, retry, exit);
    document.body.appendChild(controls);
    scene.addState("vr-mode");
    scene.addFullScreenStyles();
    scene.emit("enter-vr");
    scene.resize();

    // Fullscreen/orientation lock are optional: iPhone Safari may reject both.
    const fullscreen = document.fullscreenElement ? undefined :
      document.documentElement.requestFullscreen?.();
    void fullscreen?.then(() => {
      if (!isActive()) {
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        return;
      }
      ownsFullscreen = true;
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
      };
      return orientation?.lock?.("landscape");
    }).catch(() => {});
    return Promise.resolve();
  };

  scene.exitVR = function () {
    if (!restoreRender) return originalExit.call(scene);
    restoreRender();
    restoreRender = undefined;
    session++;
    controls?.remove();
    controls = undefined;
    const status = document.getElementById("vr-status-message");
    if (status) status.style.display = "none";
    scene.removeState("vr-mode");
    scene.removeFullScreenStyles();
    scene.resize();
    scene.emit("exit-vr");
    scene.checkHeadsetConnected = originalHeadsetCheck;
    screen.orientation?.unlock?.();
    if (ownsFullscreen && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    ownsFullscreen = false;
    return Promise.resolve();
  };

  return () => {
    if (restoreRender) void scene.exitVR();
    scene.enterVR = originalEnter;
    scene.exitVR = originalExit;
    document.removeEventListener("fullscreenchange", onFullscreenChange);
  };
}
