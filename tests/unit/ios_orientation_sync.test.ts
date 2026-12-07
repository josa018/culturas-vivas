import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CARDBOARD_STEREO_TOKENS } from "../../src/experience/constants";
import {
  IosOrientationSync,
  resolveSafeScreenOrientationAngle,
} from "../../src/experience/ios-orientation-sync";

describe("IosOrientationSync & resolveSafeScreenOrientationAngle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("recovers landscape angle when iOS Safari reports stale 0 mid-transition and preserves 270", () => {
    expect(
      resolveSafeScreenOrientationAngle({
        screenOrientationAngle: 0,
        windowOrientation: 0,
        viewportWidth: 844,
        viewportHeight: 390,
      }),
    ).toBe(CARDBOARD_STEREO_TOKENS.DEFAULT_LANDSCAPE_ANGLE_DEG);

    expect(
      resolveSafeScreenOrientationAngle({
        screenOrientationAngle: 270,
        windowOrientation: -90,
        viewportWidth: 844,
        viewportHeight: 390,
      }),
    ).toBe(270);

    expect(
      resolveSafeScreenOrientationAngle({
        screenOrientationAngle: undefined,
        windowOrientation: -90,
        viewportWidth: 844,
        viewportHeight: 390,
      }),
    ).toBe(-90);

    expect(
      resolveSafeScreenOrientationAngle({
        screenOrientationAngle: 0,
        windowOrientation: 0,
        viewportWidth: 390,
        viewportHeight: 844,
      }),
    ).toBe(CARDBOARD_STEREO_TOKENS.DEFAULT_PORTRAIT_ANGLE_DEG);
  });

  it("debounces magicWindowControls.screenOrientation and scene.resize by 200 ms on orientationchange", () => {
    const listeners = new Map<string, Set<() => void>>();
    const addListener = (event: string, fn: () => void) => {
      const set = listeners.get(event) ?? new Set();
      set.add(fn);
      listeners.set(event, set);
      return () => set.delete(fn);
    };

    const magicWindowControls = { screenOrientation: 0, update: vi.fn() };
    const resize = vi.fn();
    const sync = new IosOrientationSync({
      readAngle: () => 90,
      getMagicWindowControls: () => magicWindowControls,
      resizeScene: resize,
      subscribeEvent: addListener,
    });

    sync.start();
    listeners.get("orientationchange")?.forEach((fn) => fn());
    listeners.get("resize")?.forEach((fn) => fn());

    expect(resize).not.toHaveBeenCalled();

    vi.advanceTimersByTime(CARDBOARD_STEREO_TOKENS.ORIENTATION_RESYNC_DELAY_MS);
    expect(magicWindowControls.screenOrientation).toBe(90);
    expect(magicWindowControls.update).toHaveBeenCalledTimes(1);
    expect(resize).toHaveBeenCalledTimes(1);

    sync.stop();
    listeners.get("orientationchange")?.forEach((fn) => fn());
    vi.advanceTimersByTime(CARDBOARD_STEREO_TOKENS.ORIENTATION_RESYNC_DELAY_MS);
    expect(resize).toHaveBeenCalledTimes(1);
  });
});
