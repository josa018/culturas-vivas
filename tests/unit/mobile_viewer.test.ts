import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  scene.camera = { aspect: 1, updateProjectionMatrix: vi.fn() } as never;
  scene.renderer = {
    render: vi.fn(),
    getSize: vi.fn((size) => Object.assign(size, { x: 844, y: 390 })),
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

class FakeStereoCamera {
  aspect = 1;
  // Three.js StereoCamera uses default layer 0 plus layers 1 / 2 per eye.
  cameraL = { eye: "left" };
  cameraR = { eye: "right" };
  update = vi.fn();
}
const three = {
  StereoCamera: FakeStereoCamera,
  Vector2: class { x = 0; y = 0; },
  Vector4: class {},
} as unknown as Parameters<typeof installMobileViewer>[1];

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
    const world = { updateMatrixWorld: vi.fn() };
    const camera = { updateMatrixWorld: vi.fn() };
    scene.renderer.render(world as never, camera as never);
    expect(originalRender).toHaveBeenNthCalledWith(1, world, expect.objectContaining({ eye: "left" }));
    expect(originalRender).toHaveBeenNthCalledWith(2, world, expect.objectContaining({ eye: "right" }));
    expect(scene.renderer.setViewport).toHaveBeenCalledWith(0, 0, 422, 390);
    expect(scene.renderer.setViewport).toHaveBeenCalledWith(422, 0, 422, 390);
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

  it("keeps split view when iPhone rejects optional fullscreen", async () => {
    const fullscreen = vi.fn().mockRejectedValue(new Error("Fullscreen unsupported"));
    Object.defineProperty(document.documentElement, "requestFullscreen", { configurable: true, value: fullscreen });
    const scene = createScene();
    cleanup = installMobileViewer(scene, three);
    await scene.enterVR();
    await Promise.resolve();
    expect(fullscreen).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".cv-mobile-viewer-controls")).not.toBeNull();
    await scene.exitVR();
    Reflect.deleteProperty(document.documentElement, "requestFullscreen");
  });

  it("restores renderer state even when an eye render fails", async () => {
    const scene = createScene();
    vi.mocked(scene.renderer.render).mockImplementation(() => { throw new Error("WebGL error"); });
    cleanup = installMobileViewer(scene, three);
    await scene.enterVR();
    const world = { updateMatrixWorld: vi.fn() };
    const camera = { updateMatrixWorld: vi.fn() };
    expect(() => scene.renderer.render(world as never, camera as never)).toThrow("WebGL error");
    expect(scene.renderer.setScissorTest).toHaveBeenLastCalledWith(false);
    expect(scene.renderer.setViewport).toHaveBeenLastCalledWith(expect.anything());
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
    await scene.enterVR();
    await scene.exitVR();
    resolve("denied");
    await Promise.resolve();
    expect(document.getElementById("vr-status-message")?.style.display).toBe("none");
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
