import type { WebGLRenderer } from "three";

// A-Frame 1.8 no longer provides Cardboard rendering without WebXR.
// Keep the same scene/camera and eye layers, but render two views on phones.
type RendererPort = Pick<WebGLRenderer,
  "render" | "getDrawingBufferSize" | "getRenderTarget" | "getViewport" | "getScissor" | "getScissorTest" |
  "setViewport" | "setScissor" | "setScissorTest" | "setSize" | "xr">;
export interface MobileViewerScene extends HTMLElement {
  renderer: RendererPort;
  camera?: import("three").PerspectiveCamera;
  canvas?: HTMLCanvasElement;
  play?: () => void;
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
type ThreePort = Pick<typeof import("three"), "StereoCamera" | "ArrayCamera" | "Vector2" | "Vector4">;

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
  let pendingEntry: Promise<unknown> | undefined;
  const showStatus = (message: string) => {
    const status = document.getElementById("vr-status-message");
    if (status) {
      status.textContent = message;
      status.style.display = "block";
    }
  };
  const resumeViewer = () => {
    if (!restoreRender || document.visibilityState === "hidden") return;
    scene.resize();
    scene.play?.();
  };
  const onContextLost = (event: Event) => {
    // Safari can suspend WebGL while displaying a system permission dialog.
    // Opt into restoration instead of leaving a permanently black canvas.
    event.preventDefault();
    if (restoreRender) showStatus("El navegador pausó los gráficos. Recuperando el visor…");
  };
  const onContextRestored = () => {
    if (!restoreRender) return;
    resumeViewer();
    const status = document.getElementById("vr-status-message");
    if (status) status.style.display = "none";
  };
  const onFullscreenChange = () => {
    if (ownsFullscreen && !document.fullscreenElement && restoreRender) {
      void scene.exitVR();
    }
  };
  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("visibilitychange", resumeViewer);
  window.addEventListener("pageshow", resumeViewer);
  window.addEventListener("resize", resumeViewer);
  window.addEventListener("orientationchange", resumeViewer);
  // Capture also works if A-Frame injects its canvas after component init.
  scene.addEventListener("webglcontextlost", onContextLost, true);
  scene.addEventListener("webglcontextrestored", onContextRestored, true);

  const enterCardboard = (currentSession: number) => {
    const isActive = () => session === currentSession;
    const renderer = scene.renderer;
    const originalRender = renderer.render;
    const xrEnabled = renderer.xr.enabled;
    const stereo = new three.StereoCamera();
    const cameraArray = new three.ArrayCamera([stereo.cameraL, stereo.cameraR]);
    const leftViewport = new three.Vector4();
    const rightViewport = new three.Vector4();
    Object.assign(stereo.cameraL, { viewport: leftViewport });
    Object.assign(stereo.cameraR, { viewport: rightViewport });
    const size = new three.Vector2();
    const viewport = new three.Vector4();
    const scissor = new three.Vector4();
    stereo.aspect = 0.5;
    renderer.xr.enabled = false;
    // AR-only phones are not VR headsets. Keep look-controls using the gyro.
    scene.checkHeadsetConnected = () => false;
    renderer.render = function (world, camera) {
      // Internal render-to-texture / postprocessing calls must not be stereo
      // wrapped recursively (they can use orthographic or temporary cameras).
      if (camera !== scene.camera || renderer.getRenderTarget() !== null) {
        originalRender.call(renderer, world, camera);
        return;
      }
      // Update parent rig transforms before deriving the two eye matrices.
      world.updateMatrixWorld();
      camera.updateMatrixWorld();
      const perspective = camera as import("three").PerspectiveCamera;
      stereo.update(perspective);
      for (const eye of cameraArray.cameras) {
        eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
        eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
        eye.near = perspective.near;
        eye.far = perspective.far;
      }
      cameraArray.copy(perspective, false);
      cameraArray.layers.enable(1);
      cameraArray.layers.enable(2);
      cameraArray.matrixAutoUpdate = false;
      cameraArray.matrixWorldAutoUpdate = false;
      // Three.js ArrayCamera viewports use drawing-buffer pixels, not CSS px.
      renderer.getDrawingBufferSize(size);
      renderer.getViewport(viewport);
      renderer.getScissor(scissor);
      const scissorTest = renderer.getScissorTest();
      const half = Math.floor(size.x / 2);
      leftViewport.set(0, 0, half, size.y);
      rightViewport.set(half, 0, size.x - half, size.y);
      try {
        // A single render clears/bakes shadows once, then draws both eyes,
        // without interleaving two independent clear/scissor-state lifecycles.
        renderer.setScissorTest(false);
        originalRender.call(renderer, world, cameraArray);
      } catch (error) {
        console.error("[MobileViewer] Stereo rendering failed:", error);
        // Restore the original renderer immediately; exit on the next microtask
        // so navigation cannot mutate the scene during the current render.
        renderer.render = originalRender;
        queueMicrotask(() => {
          if (!isActive()) return;
          void scene.exitVR();
          showStatus("No se pudo dibujar el visor. Puedes continuar en modo táctil desde el menú, sin recargar.");
        });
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

    // Avoid a second system transition after the iOS motion sheet. Safari on
    // iPhone does not need fullscreen for Cardboard; use the normal viewport.
    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const fullscreen = isIOS || document.fullscreenElement ? undefined :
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
  };

  scene.enterVR = function () {
    if (restoreRender) return Promise.resolve();
    if (pendingEntry) return pendingEntry;
    if (!isViewerPhone() || supportsNativeVr()) {
      return originalEnter.call(scene);
    }

    // Initiate the iOS prompt in the original click stack, not in enter-vr.
    const currentSession = ++session;
    const isActive = () => session === currentSession;
    const permission = requestViewerMotion(scene, isActive);
    // Do not replace the renderer / resize the drawing buffer underneath iOS's
    // permission sheet. Activate only after it has closed, including denial.
    pendingEntry = permission.then(() => {
      if (isActive()) enterCardboard(currentSession);
    }).finally(() => {
      if (isActive()) pendingEntry = undefined;
    });
    return pendingEntry;
  };

  scene.exitVR = function () {
    if (pendingEntry && !restoreRender) {
      session++;
      pendingEntry = undefined;
      return Promise.resolve();
    }
    if (!restoreRender) return originalExit.call(scene);
    restoreRender();
    restoreRender = undefined;
    session++;
    pendingEntry = undefined;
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
    if (restoreRender || pendingEntry) void scene.exitVR();
    scene.enterVR = originalEnter;
    scene.exitVR = originalExit;
    document.removeEventListener("fullscreenchange", onFullscreenChange);
    document.removeEventListener("visibilitychange", resumeViewer);
    window.removeEventListener("pageshow", resumeViewer);
    window.removeEventListener("resize", resumeViewer);
    window.removeEventListener("orientationchange", resumeViewer);
    scene.removeEventListener("webglcontextlost", onContextLost, true);
    scene.removeEventListener("webglcontextrestored", onContextRestored, true);
  };
}
