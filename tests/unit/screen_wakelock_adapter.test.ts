import { describe, expect, it, vi } from "vitest";
import {
  neutralizeLegacyAFrameWakeLock,
  ScreenWakeLockAdapter,
} from "../../src/experience/screen-wakelock-adapter";

describe("ScreenWakeLockAdapter & legacy A-Frame iOSWakeLock neutralization", () => {
  it("replaces legacy scene.wakelock, acquires/releases Screen Wake Lock, and re-acquires on visibilitychange", async () => {
    const legacyRequest = vi.fn();
    const legacyRelease = vi.fn();
    const sceneEl = {
      wakelock: {
        request: legacyRequest,
        release: legacyRelease,
      },
    };

    const releaseSentinel = vi.fn().mockResolvedValue(undefined);
    const requestWakeLock = vi.fn().mockResolvedValue({
      released: false,
      release: releaseSentinel,
    });

    let visibilityHandler: (() => void) | null = null;
    const visibilityState = { current: "visible" as DocumentVisibilityState };

    const adapter = new ScreenWakeLockAdapter({
      wakeLock: { request: requestWakeLock },
      getVisibilityState: () => visibilityState.current,
      addVisibilityListener: (handler) => {
        visibilityHandler = handler;
        return () => {
          visibilityHandler = null;
        };
      },
    });

    neutralizeLegacyAFrameWakeLock(sceneEl, adapter);
    expect(legacyRelease).toHaveBeenCalledTimes(1);

    await sceneEl.wakelock.request();
    expect(legacyRequest).not.toHaveBeenCalled();
    expect(requestWakeLock).toHaveBeenCalledWith("screen");

    // Simulate returning from background tab while VR is active
    visibilityState.current = "visible";
    visibilityHandler?.();
    await Promise.resolve();
    expect(requestWakeLock).toHaveBeenCalledTimes(2);

    await sceneEl.wakelock.release();
    expect(releaseSentinel).toHaveBeenCalled();
  });

  it("degrades to a silent no-op when navigator.wakeLock is unavailable", async () => {
    const adapter = new ScreenWakeLockAdapter({
      wakeLock: undefined,
    });

    await expect(adapter.request()).resolves.toBeUndefined();
    await expect(adapter.release()).resolves.toBeUndefined();
  });
});
