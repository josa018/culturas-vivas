import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PERFORMANCE_PREFERENCES,
  PERFORMANCE_MODE,
  PERFORMANCE_RENDERER_TOKENS,
  PERFORMANCE_STORAGE_KEYS,
  RENDERER_QUALITY_TOKENS,
} from "../../src/experience/constants";
import {
  PerformancePreferencesStore,
  getSharedPerformancePreferencesStore,
  reducePerformancePreferencesState,
  resolvePerformanceProfile,
  setSharedPerformancePreferencesStore,
} from "../../src/experience/performance-preferences-store";
import type { StorageAdapter } from "../../src/navigation/session-store";

class InMemoryStorage implements StorageAdapter {
  private readonly store = new Map<string, string>();

  public getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  public setItem(key: string, value: string): void {
    this.store.set(key, value);
  }

  public removeItem(key: string): void {
    this.store.delete(key);
  }
}

describe("PerformancePreferencesStore", () => {
  it("defaults to NORMAL mode, persists to injected StorageAdapter, and resolves quality profiles", () => {
    const storage = new InMemoryStorage();
    const store = new PerformancePreferencesStore(storage);

    expect(store.getPreferences()).toEqual(DEFAULT_PERFORMANCE_PREFERENCES);
    expect(store.getPreferences().mode).toBe(PERFORMANCE_MODE.NORMAL);

    const normalProfile = resolvePerformanceProfile(PERFORMANCE_MODE.NORMAL);
    expect(normalProfile).toEqual({
      mode: PERFORMANCE_MODE.NORMAL,
      maxMobilePixelRatio: RENDERER_QUALITY_TOKENS.MOBILE_MAX_PIXEL_RATIO,
      maxDesktopPixelRatio: RENDERER_QUALITY_TOKENS.DESKTOP_MAX_PIXEL_RATIO,
      xrMobileFramebufferScale:
        RENDERER_QUALITY_TOKENS.XR_MOBILE_MAX_FRAMEBUFFER_SCALE,
      xrDesktopFramebufferScale:
        RENDERER_QUALITY_TOKENS.XR_DESKTOP_MAX_FRAMEBUFFER_SCALE,
      useACESFilmicToneMapping: true,
      shadowsEnabled: true,
      bumpMapsEnabled: true,
      textureAnisotropy: RENDERER_QUALITY_TOKENS.TEXTURE_ANISOTROPY,
      canvasScaleFactor: 1,
      textCanvasScaleFactor: 1,
      textTextureAnisotropy: RENDERER_QUALITY_TOKENS.TEXTURE_ANISOTROPY,
      floraDensityFactor: 1,
      particleScaleFactor: 1,
      faunaScaleFactor: 1,
      cloudScaleFactor: 1,
      portalAnimationsEnabled: true,
      glbLambertDowngrade: false,
    });

    const listener = vi.fn();
    const unsub = store.subscribe(listener);
    expect(listener).toHaveBeenCalledTimes(1);

    store.setMode(PERFORMANCE_MODE.PERFORMANCE);
    expect(store.getPreferences().mode).toBe(PERFORMANCE_MODE.PERFORMANCE);
    expect(storage.getItem(PERFORMANCE_STORAGE_KEYS.PREFERENCES)).toBe(
      JSON.stringify({ mode: PERFORMANCE_MODE.PERFORMANCE }),
    );
    expect(listener).toHaveBeenCalledTimes(2);

    const perfProfile = store.getResolvedProfile();
    expect(perfProfile.maxMobilePixelRatio).toBe(2);
    expect(perfProfile.maxDesktopPixelRatio).toBe(2);
    expect(perfProfile).toEqual({
      mode: PERFORMANCE_MODE.PERFORMANCE,
      maxMobilePixelRatio: PERFORMANCE_RENDERER_TOKENS.MAX_PIXEL_RATIO,
      maxDesktopPixelRatio: PERFORMANCE_RENDERER_TOKENS.MAX_PIXEL_RATIO,
      xrMobileFramebufferScale:
        PERFORMANCE_RENDERER_TOKENS.XR_FRAMEBUFFER_SCALE,
      xrDesktopFramebufferScale:
        PERFORMANCE_RENDERER_TOKENS.XR_FRAMEBUFFER_SCALE,
      useACESFilmicToneMapping: false,
      shadowsEnabled: false,
      bumpMapsEnabled: false,
      textureAnisotropy: PERFORMANCE_RENDERER_TOKENS.TEXTURE_ANISOTROPY,
      canvasScaleFactor: PERFORMANCE_RENDERER_TOKENS.CANVAS_SCALE_FACTOR,
      textCanvasScaleFactor:
        PERFORMANCE_RENDERER_TOKENS.TEXT_CANVAS_SCALE_FACTOR,
      textTextureAnisotropy:
        PERFORMANCE_RENDERER_TOKENS.TEXT_TEXTURE_ANISOTROPY,
      floraDensityFactor: PERFORMANCE_RENDERER_TOKENS.FLORA_DENSITY_FACTOR,
      particleScaleFactor: PERFORMANCE_RENDERER_TOKENS.PARTICLE_SCALE,
      faunaScaleFactor: PERFORMANCE_RENDERER_TOKENS.FAUNA_SCALE,
      cloudScaleFactor: PERFORMANCE_RENDERER_TOKENS.CLOUD_SCALE,
      portalAnimationsEnabled: false,
      glbLambertDowngrade: true,
    });

    // Duplicate mode update does not re-notify
    store.setMode(PERFORMANCE_MODE.PERFORMANCE);
    expect(listener).toHaveBeenCalledTimes(2);

    // Rehydrates from storage
    const rehydrated = new PerformancePreferencesStore(storage);
    expect(rehydrated.getPreferences().mode).toBe(PERFORMANCE_MODE.PERFORMANCE);

    // Resets cleanly back to NORMAL and clears storage
    store.reset();
    expect(store.getPreferences().mode).toBe(PERFORMANCE_MODE.NORMAL);
    expect(storage.getItem(PERFORMANCE_STORAGE_KEYS.PREFERENCES)).toBeNull();
    expect(listener).toHaveBeenCalledTimes(3);

    unsub();
  });

  it("handles corrupt persisted payloads and pure reducer transitions safely", () => {
    const storage = new InMemoryStorage();
    storage.setItem(PERFORMANCE_STORAGE_KEYS.PREFERENCES, "{bad-json");
    const store = new PerformancePreferencesStore(storage);
    expect(store.getPreferences()).toEqual(DEFAULT_PERFORMANCE_PREFERENCES);

    expect(
      reducePerformancePreferencesState(DEFAULT_PERFORMANCE_PREFERENCES, {
        type: "TOGGLE_MODE",
      }).mode,
    ).toBe(PERFORMANCE_MODE.PERFORMANCE);
    expect(
      reducePerformancePreferencesState(
        { mode: PERFORMANCE_MODE.PERFORMANCE },
        { type: "TOGGLE_MODE" },
      ).mode,
    ).toBe(PERFORMANCE_MODE.NORMAL);

    const custom = new PerformancePreferencesStore(new InMemoryStorage());
    setSharedPerformancePreferencesStore(custom);
    expect(getSharedPerformancePreferencesStore()).toBe(custom);
    setSharedPerformancePreferencesStore(null);
    expect(getSharedPerformancePreferencesStore()).not.toBe(custom);
  });
});
