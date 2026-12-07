import type { StorageAdapter } from "../navigation/session-store";
import {
  DEFAULT_PERFORMANCE_PREFERENCES,
  PERFORMANCE_MODE,
  PERFORMANCE_RENDERER_TOKENS,
  PERFORMANCE_STORAGE_KEYS,
  RENDERER_QUALITY_TOKENS,
  type PerformanceMode,
  type PerformancePreferences,
} from "./constants";

export type { PerformanceMode, PerformancePreferences };

export interface ResolvedPerformanceProfile {
  readonly mode: PerformanceMode;
  readonly maxMobilePixelRatio: number;
  readonly maxDesktopPixelRatio: number;
  readonly xrMobileFramebufferScale: number;
  readonly xrDesktopFramebufferScale: number;
  readonly useACESFilmicToneMapping: boolean;
  readonly shadowsEnabled: boolean;
  readonly bumpMapsEnabled: boolean;
  readonly textureAnisotropy: number;
  readonly canvasScaleFactor: number;
  readonly textCanvasScaleFactor: number;
  readonly textTextureAnisotropy: number;
  readonly floraDensityFactor: number;
  readonly particleScaleFactor: number;
  readonly faunaScaleFactor: number;
  readonly cloudScaleFactor: number;
  readonly portalAnimationsEnabled: boolean;
  readonly glbLambertDowngrade: boolean;
}

export type PerformancePreferencesAction =
  | { readonly type: "SET_MODE"; readonly mode: PerformanceMode }
  | { readonly type: "TOGGLE_MODE" };

export type PerformancePreferencesListener = (
  prefs: PerformancePreferences,
  profile: ResolvedPerformanceProfile,
) => void;

class InMemoryPerformanceStorage implements StorageAdapter {
  private readonly map = new Map<string, string>();

  public getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  public setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  public removeItem(key: string): void {
    this.map.delete(key);
  }
}

function resolveDefaultSessionStorage(): StorageAdapter {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      const probeKey = "__cv_performance_storage_probe__";
      window.sessionStorage.setItem(probeKey, "1");
      window.sessionStorage.removeItem(probeKey);
      return window.sessionStorage;
    }
  } catch {
    // Fallback to memory storage when sessionStorage is blocked
  }
  return new InMemoryPerformanceStorage();
}

function isValidPerformanceMode(value: unknown): value is PerformanceMode {
  return (
    value === PERFORMANCE_MODE.NORMAL || value === PERFORMANCE_MODE.PERFORMANCE
  );
}

/**
 * Pure reducer transitioning session performance mode preferences.
 */
export function reducePerformancePreferencesState(
  state: PerformancePreferences,
  action: PerformancePreferencesAction,
): PerformancePreferences {
  switch (action.type) {
    case "SET_MODE":
      return isValidPerformanceMode(action.mode)
        ? { mode: action.mode }
        : state;
    case "TOGGLE_MODE":
      return {
        mode:
          state.mode === PERFORMANCE_MODE.PERFORMANCE
            ? PERFORMANCE_MODE.NORMAL
            : PERFORMANCE_MODE.PERFORMANCE,
      };
  }
}

/**
 * Resolves concrete rendering, shadow, texture, and scene budgets for a mode.
 */
export function resolvePerformanceProfile(
  mode: PerformanceMode,
): ResolvedPerformanceProfile {
  if (mode === PERFORMANCE_MODE.PERFORMANCE) {
    return {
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
    };
  }

  return {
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
  };
}

function parsePersistedPerformancePreferences(
  raw: string | null,
): PerformancePreferences {
  if (!raw) {
    return { ...DEFAULT_PERFORMANCE_PREFERENCES };
  }
  try {
    const parsed = JSON.parse(raw) as { mode?: unknown };
    return isValidPerformanceMode(parsed.mode)
      ? { mode: parsed.mode }
      : { ...DEFAULT_PERFORMANCE_PREFERENCES };
  } catch {
    return { ...DEFAULT_PERFORMANCE_PREFERENCES };
  }
}

/**
 * Session-scoped store managing VR/3D Performance Mode over an injected StorageAdapter.
 */
export class PerformancePreferencesStore {
  private readonly storage: StorageAdapter;
  private readonly listeners = new Set<PerformancePreferencesListener>();
  private preferences: PerformancePreferences;

  constructor(storageAdapter?: StorageAdapter) {
    this.storage = storageAdapter ?? resolveDefaultSessionStorage();
    this.preferences = parsePersistedPerformancePreferences(
      this.storage.getItem(PERFORMANCE_STORAGE_KEYS.PREFERENCES),
    );
  }

  public getPreferences(): PerformancePreferences {
    return this.preferences;
  }

  public getResolvedProfile(): ResolvedPerformanceProfile {
    return resolvePerformanceProfile(this.preferences.mode);
  }

  public isPerformanceMode(): boolean {
    return this.preferences.mode === PERFORMANCE_MODE.PERFORMANCE;
  }

  public dispatch(
    action: PerformancePreferencesAction,
  ): PerformancePreferences {
    const next = reducePerformancePreferencesState(this.preferences, action);
    const unchanged = next.mode === this.preferences.mode;
    this.preferences = next;
    this.persist();
    if (!unchanged) {
      this.notify();
    }
    return this.preferences;
  }

  public setMode(mode: PerformanceMode): PerformancePreferences {
    return this.dispatch({ type: "SET_MODE", mode });
  }

  public toggleMode(): PerformancePreferences {
    return this.dispatch({ type: "TOGGLE_MODE" });
  }

  public subscribe(listener: PerformancePreferencesListener): () => void {
    this.listeners.add(listener);
    listener(this.preferences, this.getResolvedProfile());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public reset(): void {
    const unchanged =
      this.preferences.mode === DEFAULT_PERFORMANCE_PREFERENCES.mode;
    this.preferences = { ...DEFAULT_PERFORMANCE_PREFERENCES };
    try {
      this.storage.removeItem(PERFORMANCE_STORAGE_KEYS.PREFERENCES);
    } catch {
      // Ignore storage clear errors
    }
    if (!unchanged) {
      this.notify();
    }
  }

  private persist(): void {
    try {
      this.storage.setItem(
        PERFORMANCE_STORAGE_KEYS.PREFERENCES,
        JSON.stringify(this.preferences),
      );
    } catch {
      // Ignore storage write errors
    }
  }

  private notify(): void {
    const profile = this.getResolvedProfile();
    for (const listener of this.listeners) {
      listener(this.preferences, profile);
    }
  }
}

let sharedPerformancePreferencesStore = new PerformancePreferencesStore();

export function getSharedPerformancePreferencesStore(): PerformancePreferencesStore {
  return sharedPerformancePreferencesStore;
}

export function setSharedPerformancePreferencesStore(
  store: PerformancePreferencesStore | null,
): void {
  sharedPerformancePreferencesStore =
    store ?? new PerformancePreferencesStore();
}
