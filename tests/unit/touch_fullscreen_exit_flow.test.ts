import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRouter } from "../../src/app";
import { ExhibitRoomBuilder } from "../../src/experience/room-builder";
import { RoomId } from "../../src/experience/types";
import {
  LandscapeOrientationController,
  type ViewportOrientationState,
} from "../../src/screens/landscape-orientation-controller";

describe("Touch mode fullscreen & orientation exit flow", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true, items: [], tracks: [] }), { status: 200 })),
    );
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("aborts pending requestFullscreen cleanly if deactivate() runs before the promise resolves", async () => {
    let resolveFullscreen!: () => void;
    let fullscreenActive = false;

    const requestFullscreen = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveFullscreen = () => {
            fullscreenActive = true;
            resolve();
          };
        }),
    );
    const exitFullscreen = vi.fn(async () => {
      fullscreenActive = false;
    });
    const lockLandscape = vi.fn(async () => {});
    const unlock = vi.fn();

    const controller = new LandscapeOrientationController({
      fullscreen: {
        requestFullscreen,
        exitFullscreen,
        isFullscreen: () => fullscreenActive,
      },
      orientation: { lockLandscape, unlock },
      viewport: {
        getState: () => ({ isPortrait: true, isTouchViewport: true, width: 390, height: 844 }),
        subscribe: () => () => {},
      },
    });

    const activatePromise = controller.activate2D();
    await controller.deactivate();

    // Now the in-flight fullscreen promise resolves AFTER deactivate()
    resolveFullscreen();
    await activatePromise;

    expect(lockLandscape).not.toHaveBeenCalled();
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
    expect(unlock).toHaveBeenCalled();
    expect(fullscreenActive).toBe(false);
  });

  it("always exits fullscreen on deactivate() even if active was already false", async () => {
    let fullscreenActive = true;
    const exitFullscreen = vi.fn(async () => {
      fullscreenActive = false;
    });
    const unlock = vi.fn();

    const controller = new LandscapeOrientationController({
      fullscreen: {
        requestFullscreen: vi.fn(),
        exitFullscreen,
        isFullscreen: () => fullscreenActive,
      },
      orientation: { lockLandscape: vi.fn(), unlock },
      viewport: {
        getState: () => ({ isPortrait: false, isTouchViewport: true, width: 844, height: 390 }),
        subscribe: () => () => {},
      },
    });

    await controller.deactivate();
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
    expect(unlock).toHaveBeenCalledTimes(1);
    expect(fullscreenActive).toBe(false);
  });

  it("does not re-enter fullscreen when pressing Salir from Portrait Guard and exits cleanly to Survey", async () => {
    let fullscreenActive = false;
    const requestFullscreen = vi.fn(async () => {
      fullscreenActive = true;
    });
    const exitFullscreen = vi.fn(async () => {
      fullscreenActive = false;
    });

    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: requestFullscreen,
    });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value: exitFullscreen,
    });
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => (fullscreenActive ? document.documentElement : null),
    });

    const scene = document.createElement("a-scene") as HTMLElement & {
      play: () => void;
      pause: () => void;
      isPlaying: boolean;
    };
    scene.isPlaying = false;
    scene.play = () => {
      scene.isPlaying = true;
    };
    scene.pause = () => {
      scene.isPlaying = false;
    };
    const root = document.createElement("div");
    root.id = "app";
    document.body.append(scene, root);

    const router = new AppRouter(root);

    // Splash -> Welcome -> Touch 2D -> Tutorial -> Experience 3D
    root.querySelector<HTMLElement>('[data-action="enter"]')!.click();
    root.querySelector<HTMLElement>('[data-action="2d"]')!.click();
    root.querySelector<HTMLElement>('[data-action="confirm-insertion"]')!.click();
    await Promise.resolve();

    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    expect(fullscreenActive).toBe(true);

    // Simulate user swiping edge of phone to exit fullscreen and rotating to portrait
    fullscreenActive = false;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    document.dispatchEvent(new Event("fullscreenchange"));
    window.dispatchEvent(new Event("resize"));

    const portraitGuard = root.querySelector<HTMLElement>('[data-portrait-guard="true"]')!;
    expect(portraitGuard.hidden).toBe(false);

    // Click "Salir" on Portrait Guard -> opens EXIT_MODAL without re-entering fullscreen
    portraitGuard.querySelector<HTMLButtonElement>('[data-action="portrait-guard-exit"]')!.click();
    await Promise.resolve();

    const exitModal = root.querySelector<HTMLElement>('[data-screen-id="EXIT_MODAL"]')!;
    expect(exitModal.classList.contains("cv-screen--active")).toBe(true);
    expect(portraitGuard.hidden).toBe(true);
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    expect(fullscreenActive).toBe(false);

    // Confirm exit -> transitions to SURVEY without fullscreen
    exitModal.querySelector<HTMLButtonElement>('[data-action="confirm-exit"]')!.click();
    await Promise.resolve();

    const survey = root.querySelector<HTMLElement>('[data-screen-id="SURVEY"]')!;
    expect(survey.classList.contains("cv-screen--active")).toBe(true);
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    expect(fullscreenActive).toBe(false);

    ExhibitRoomBuilder.mountRoom(scene, RoomId.LOBBY);
    router.destroy();
  });
});
