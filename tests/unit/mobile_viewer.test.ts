import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as three from "three";
import {
  installMobileViewer,
  isViewerPhone,
  requestViewerMotion,
  type MobileViewerScene,
} from "../../src/experience/mobile-viewer";

function createScene() {
  const scene = document.createElement("a-scene") as MobileViewerScene;
  scene.components = { "device-orientation-permission-ui": {} };
  scene.enterVR = vi.fn().mockResolvedValue(undefined);
  scene.exitVR = vi.fn().mockResolvedValue(undefined);
  scene.checkHeadsetConnected = vi.fn(() => false);
  scene.addState = vi.fn();
  scene.removeState = vi.fn();
  scene.emit = vi.fn();
  scene.resize = vi.fn();
  scene.addFullScreenStyles = vi.fn();
  scene.removeFullScreenStyles = vi.fn();
  scene.camera = new three.PerspectiveCamera(80, 1, 0.1, 80);
  scene.play = vi.fn();
  scene.renderer = {
    render: vi.fn(),
    getDrawingBufferSize: vi.fn((size) => Object.assign(size, { x: 1688, y: 780 })),
    getRenderTarget: vi.fn(() => null),
    getViewport: vi.fn(),
    getScissor: vi.fn(),
    getScissorTest: vi.fn(() => false),
    setViewport: vi.fn(),
    setScissor: vi.fn(),
    setScissorTest: vi.fn(),
    setSize: vi.fn(),
    xr: { enabled: true },
  } as unknown as MobileViewerScene["renderer"];
  document.body.appendChild(scene);
  return scene;
}

describe("mobile Cardboard viewer", () => {
  let cleanup: (() => void) | undefined;
  beforeEach(() => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone Mobile Safari");
    vi.stubGlobal("isSecureContext", true);
    vi.stubGlobal("DeviceOrientationEvent", { requestPermission: vi.fn().mockResolvedValue("granted") });
    document.body.innerHTML = '<div id="vr-status-message" style="display:none"></div>';
  });
  afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("requests iOS permission synchronously, then notifies A-Frame look-controls", async () => {
    const scene = createScene();
    const pending = requestViewerMotion(scene);
    expect((window.DeviceOrientationEvent as unknown as { requestPermission: ReturnType<typeof vi.fn> }).requestPermission)
      .toHaveBeenCalledTimes(1);
    expect(await pending).toBe(true);
    expect(scene.components["device-orientation-permission-ui"].permissionGranted).toBe(true);
    expect(scene.emit).toHaveBeenCalledWith("deviceorientationpermissiongranted");
  });

  it.each(["denied", "rejected"])("handles %s permission with actionable feedback", async (result) => {
    vi.stubGlobal("DeviceOrientationEvent", { requestPermission: result === "denied"
      ? vi.fn().mockResolvedValue("denied") : vi.fn().mockRejectedValue(new Error("Permission blocked")) });
    const scene = createScene();
    expect(await requestViewerMotion(scene)).toBe(false);
    expect(scene.emit).not.toHaveBeenCalled();
    expect(document.getElementById("vr-status-message")?.style.display).toBe("block");
  });

  it("supports Android orientation without a permission API", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android Mobile Chrome");
    vi.stubGlobal("DeviceOrientationEvent", {});
    expect(await requestViewerMotion(createScene())).toBe(true);
  });

  it("handles missing sensors and insecure HTTP without referencing an undefined constructor", async () => {
    vi.stubGlobal("DeviceOrientationEvent", undefined);
    expect(await requestViewerMotion(createScene())).toBe(false);
    vi.stubGlobal("isSecureContext", false);
    expect(await requestViewerMotion(createScene())).toBe(false);
    expect(document.getElementById("vr-status-message")?.textContent).toContain("HTTPS");
  });

  it("renders both eye cameras and restores viewport, scissor, XR and renderer on exit", async () => {
    const scene = createScene();
    const originalRender = scene.renderer.render;
    const originalEnter = scene.enterVR;
    cleanup = installMobileViewer(scene, three);
    await scene.enterVR();
    expect(originalEnter).not.toHaveBeenCalled();
    expect(scene.renderer.xr.enabled).toBe(false);
    expect(scene.addState).toHaveBeenCalledWith("vr-mode");
    const world = new three.Scene();
    scene.camera!.position.set(0, 1.65, 2);
    world.add(scene.camera!);
    scene.renderer.render(world, scene.camera!);
    expect(originalRender).toHaveBeenCalledTimes(1);
    const arrayCamera = vi.mocked(originalRender).mock.calls[0][1] as three.ArrayCamera;
    expect(arrayCamera.isArrayCamera).toBe(true);
    expect(arrayCamera.cameras).toHaveLength(2);
    expect(arrayCamera.cameras[0].viewport.toArray()).toEqual([0, 0, 844, 780]);
    expect(arrayCamera.cameras[1].viewport.toArray()).toEqual([844, 0, 844, 780]);
    expect(arrayCamera.cameras[0].matrixWorldInverse.elements[13]).toBeCloseTo(-1.65);
    expect(arrayCamera.cameras[1].matrixWorldInverse.elements[13]).toBeCloseTo(-1.65);
    expect(arrayCamera.cameras[0].layers.isEnabled(1)).toBe(true);
    expect(arrayCamera.cameras[0].layers.isEnabled(2)).toBe(false);
    expect(arrayCamera.cameras[1].layers.isEnabled(2)).toBe(true);
    expect(scene.renderer.setScissorTest).toHaveBeenLastCalledWith(false);
    await scene.exitVR();
    expect(scene.renderer.render).toBe(originalRender);
    expect(scene.renderer.xr.enabled).toBe(true);
    expect(scene.emit).toHaveBeenCalledWith("exit-vr");
    expect(document.querySelector(".cv-mobile-viewer-controls")).toBeNull();
  });

  it("does not stack render wrappers or controls on repeated entry", async () => {
    const scene = createScene();
    cleanup = installMobileViewer(scene, three);
    await scene.enterVR();
    const render = scene.renderer.render;
    await scene.enterVR();
    expect(scene.renderer.render).toBe(render);
    expect(document.querySelectorAll(".cv-mobile-viewer-controls")).toHaveLength(1);
    await scene.exitVR();
    await scene.enterVR();
    expect(document.querySelectorAll(".cv-mobile-viewer-controls")).toHaveLength(1);
  });

  it("resizes both views after rotating the phone and restores A-Frame resize on exit", async () => {
    const scene = createScene();
    const originalResize = scene.resize;
    cleanup = installMobileViewer(scene, three);
    await scene.enterVR();
    vi.stubGlobal("innerWidth", 844);
    vi.stubGlobal("innerHeight", 390);
    scene.resize();
    expect(scene.camera?.aspect).toBe(844 / 390);
    expect(scene.renderer.setSize).toHaveBeenLastCalledWith(844, 390, false);
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("innerHeight", 844);
    scene.resize();
    expect(scene.camera?.aspect).toBe(390 / 844);
    expect(scene.renderer.setSize).toHaveBeenLastCalledWith(390, 844, false);
    await scene.exitVR();
    expect(scene.resize).toBe(originalResize);
  });

  it("does not request fullscreen on iPhone after the motion permission sheet", async () => {
    const fullscreen = vi.fn().mockRejectedValue(new Error("Fullscreen unsupported"));
    Object.defineProperty(document.documentElement, "requestFullscreen", { configurable: true, value: fullscreen });
    const scene = createScene();
    cleanup = installMobileViewer(scene, three);
    await scene.enterVR();
    await Promise.resolve();
    expect(fullscreen).not.toHaveBeenCalled();
    expect(document.querySelector(".cv-mobile-viewer-controls")).not.toBeNull();
    await scene.exitVR();
    Reflect.deleteProperty(document.documentElement, "requestFullscreen");
  });

  it("restores renderer state even when an eye render fails", async () => {
    const scene = createScene();
    vi.mocked(scene.renderer.render).mockImplementation(() => { throw new Error("WebGL error"); });
    cleanup = installMobileViewer(scene, three);
    await scene.enterVR();
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => scene.renderer.render(new three.Scene(), scene.camera!)).not.toThrow();
    expect(scene.renderer.setScissorTest).toHaveBeenLastCalledWith(false);
    expect(scene.renderer.setViewport).toHaveBeenLastCalledWith(expect.anything());
    await Promise.resolve();
    expect(scene.emit).toHaveBeenCalledWith("exit-vr");
    expect(document.getElementById("vr-status-message")?.textContent).toContain("sin recargar");
  });

  it("preserves native WebXR headsets and desktop behavior", async () => {
    const scene = createScene();
    const enter = scene.enterVR;
    const exit = scene.exitVR;
    scene.checkHeadsetConnected = () => true;
    cleanup = installMobileViewer(scene, three);
    await scene.enterVR();
    await scene.exitVR();
    expect(enter).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
    scene.checkHeadsetConnected = () => false;
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Desktop Chrome");
    await scene.enterVR();
    expect(enter).toHaveBeenCalledTimes(2);
    expect(document.querySelector(".cv-mobile-viewer-controls")).toBeNull();
  });

  it("detects iPadOS requesting a desktop site", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Macintosh Safari");
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    vi.spyOn(navigator, "maxTouchPoints", "get").mockReturnValue(5);
    expect(isViewerPhone()).toBe(true);
  });

  it("uses Cardboard on AR-only Android phones rather than requesting immersive-vr", async () => {
    const scene = createScene();
    scene.checkHeadsetConnected = () => true;
    const originalCheck = scene.checkHeadsetConnected;
    const nativeEnter = scene.enterVR;
    cleanup = installMobileViewer(scene, three, () => false);
    await scene.enterVR();
    expect(nativeEnter).not.toHaveBeenCalled();
    expect(scene.checkHeadsetConnected()).toBe(false);
    await scene.exitVR();
    expect(scene.checkHeadsetConnected).toBe(originalCheck);
  });

  it("does not show a stale denial after leaving the viewer", async () => {
    let resolve!: (value: string) => void;
    vi.stubGlobal("DeviceOrientationEvent", { requestPermission: () => new Promise<string>((r) => { resolve = r; }) });
    const scene = createScene();
    cleanup = installMobileViewer(scene, three);
    const pending = scene.enterVR();
    await scene.exitVR();
    resolve("denied");
    await pending;
    expect(document.getElementById("vr-status-message")?.style.display).toBe("none");
  });

  it("waits for the iOS permission sheet before changing renderer and VR state", async () => {
    let resolve!: (value: string) => void;
    vi.stubGlobal("DeviceOrientationEvent", { requestPermission: () => new Promise<string>((r) => { resolve = r; }) });
    const scene = createScene();
    const originalRender = scene.renderer.render;
    cleanup = installMobileViewer(scene, three);
    const pending = scene.enterVR();
    expect(scene.renderer.render).toBe(originalRender);
    expect(scene.addState).not.toHaveBeenCalled();
    resolve("granted");
    await pending;
    expect(scene.renderer.render).not.toBe(originalRender);
    expect(scene.addState).toHaveBeenCalledWith("vr-mode");
  });

  it("passes internal render targets and orthographic cameras straight through", async () => {
    const scene = createScene();
    const render = scene.renderer.render;
    cleanup = installMobileViewer(scene, three);
    await scene.enterVR();
    const world = new three.Scene();
    const ortho = new three.OrthographicCamera();
    scene.renderer.render(world, ortho);
    expect(render).toHaveBeenLastCalledWith(world, ortho);
    vi.mocked(scene.renderer.getRenderTarget).mockReturnValue({} as never);
    scene.renderer.render(world, scene.camera!);
    expect(render).toHaveBeenLastCalledWith(world, scene.camera);
  });

  it("does not recursively stereo-wrap a postprocessing render inside the main render", async () => {
    const scene = createScene();
    const render = vi.mocked(scene.renderer.render);
    const quad = new three.Mesh();
    const ortho = new three.OrthographicCamera();
    render.mockImplementation((_world, camera) => {
      if ((camera as three.ArrayCamera).isArrayCamera) scene.renderer.render(quad, ortho);
    });
    cleanup = installMobileViewer(scene, three);
    await scene.enterVR();
    scene.renderer.render(new three.Scene(), scene.camera!);
    expect(render).toHaveBeenCalledTimes(2);
    expect(render).toHaveBeenLastCalledWith(quad, ortho);
  });

  it("deduplicates entry while a permission prompt is pending", async () => {
    let resolve!: (value: string) => void;
    const requestPermission = vi.fn(() => new Promise<string>((r) => { resolve = r; }));
    vi.stubGlobal("DeviceOrientationEvent", { requestPermission });
    const scene = createScene();
    cleanup = installMobileViewer(scene, three);
    const first = scene.enterVR();
    const second = scene.enterVR();
    expect(first).toBe(second);
    expect(requestPermission).toHaveBeenCalledTimes(1);
    resolve("granted");
    await first;
    expect(document.querySelectorAll(".cv-mobile-viewer-controls")).toHaveLength(1);
  });

  it("recovers rendering after Safari context restoration and visibility changes", async () => {
    const scene = createScene();
    cleanup = installMobileViewer(scene, three);
    await scene.enterVR();
    const canvas = document.createElement("canvas");
    scene.appendChild(canvas);
    const lost = new Event("webglcontextlost", { cancelable: true });
    canvas.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(document.getElementById("vr-status-message")?.textContent).toContain("Recuperando");
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(scene.play).toHaveBeenCalled();
    expect(document.getElementById("vr-status-message")?.style.display).toBe("none");
    vi.mocked(scene.play!).mockClear();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(scene.play).toHaveBeenCalled();
  });

  it("offers a user-gesture retry and an exit to the touch-mode selector", async () => {
    const requestPermission = vi.fn().mockResolvedValue("denied");
    vi.stubGlobal("DeviceOrientationEvent", { requestPermission });
    const scene = createScene();
    cleanup = installMobileViewer(scene, three);
    await scene.enterVR();
    requestPermission.mockResolvedValue("granted");
    const buttons = document.querySelectorAll<HTMLButtonElement>(".cv-mobile-viewer-controls button");
    buttons[0].click();
    expect(requestPermission).toHaveBeenCalledTimes(2);
    await Promise.resolve();
    expect(document.getElementById("vr-status-message")?.style.display).toBe("none");
    buttons[1].click();
    expect(scene.emit).toHaveBeenCalledWith("exit-vr");
  });
});
