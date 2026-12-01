import type { StorageAdapter } from "../navigation/session-store";
import {
  DEFAULT_RETICLE_PREFERENCES,
  LEGACY_RETICLE_FUSE_PRESET_MAP,
  LEGACY_RETICLE_SIZE_PRESET_MAP,
  RETICLE_IDLE_BEHAVIOR,
  RETICLE_SLIDER_TOKENS,
  RETICLE_STORAGE_KEYS,
  type ReticleIdleBehavior,
  type ReticlePreferences,
} from "./constants";

export type { ReticleIdleBehavior, ReticlePreferences };

export interface ResolvedReticleConfig {
  readonly sizeMultiplier: number;
  readonly fuseTimeoutMs: number;
  readonly idleBehavior: ReticleIdleBehavior;
}

export type ReticlePreferencesAction =
  | { readonly type: "SET_SIZE_MULTIPLIER"; readonly sizeMultiplier: number }
  | { readonly type: "SET_FUSE_TIMEOUT_MS"; readonly fuseTimeoutMs: number }
  | {
      readonly type: "SET_IDLE_BEHAVIOR";
      readonly idleBehavior: ReticleIdleBehavior;
    }
  | { readonly type: "TOGGLE_IDLE_BEHAVIOR" };

export type ReticlePreferencesListener = (
  prefs: ReticlePreferences,
  resolved: ResolvedReticleConfig,
) => void;

class InMemoryReticleStorage implements StorageAdapter {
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
      const probeKey = "__cv_reticle_storage_probe__";
      window.sessionStorage.setItem(probeKey, "1");
      window.sessionStorage.removeItem(probeKey);
      return window.sessionStorage;
    }
  } catch {
    // Fallback to memory storage when sessionStorage is blocked
  }
  return new InMemoryReticleStorage();
}

function quantizeSteppedScalar(
  value: number,
  min: number,
  max: number,
  step: number,
  decimals: number,
): number {
  const clamped = Math.max(min, Math.min(max, value));
  const stepIndex = Math.round((clamped - min) / step);
  const snapped = min + stepIndex * step;
  return Number(Math.max(min, Math.min(max, snapped)).toFixed(decimals));
}

/**
 * Clamps and quantizes a reticle size multiplier to the 5-step slider grid [0.70..1.30].
 */
export function quantizeReticleSizeMultiplier(value: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_RETICLE_PREFERENCES.sizeMultiplier;
  }
  return quantizeSteppedScalar(
    value,
    RETICLE_SLIDER_TOKENS.SIZE_MIN_MULTIPLIER,
    RETICLE_SLIDER_TOKENS.SIZE_MAX_MULTIPLIER,
    RETICLE_SLIDER_TOKENS.SIZE_STEP_MULTIPLIER,
    2,
  );
}

/**
 * Clamps and quantizes a gaze-fuse timeout in ms to the 5-step slider grid [1000..3000].
 */
export function quantizeReticleFuseTimeoutMs(value: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_RETICLE_PREFERENCES.fuseTimeoutMs;
  }
  return quantizeSteppedScalar(
    value,
    RETICLE_SLIDER_TOKENS.FUSE_MIN_MS,
    RETICLE_SLIDER_TOKENS.FUSE_MAX_MS,
    RETICLE_SLIDER_TOKENS.FUSE_STEP_MS,
    0,
  );
}

function isValidIdleBehavior(value: unknown): value is ReticleIdleBehavior {
  return (
    value === RETICLE_IDLE_BEHAVIOR.AUTO_HIDE ||
    value === RETICLE_IDLE_BEHAVIOR.DIM
  );
}

/**
 * Pure reducer updating VR reticle slider values with strict range quantization.
 */
export function reduceReticlePreferencesState(
  state: ReticlePreferences,
  action: ReticlePreferencesAction,
): ReticlePreferences {
  switch (action.type) {
    case "SET_SIZE_MULTIPLIER":
      return typeof action.sizeMultiplier === "number" &&
        Number.isFinite(action.sizeMultiplier)
        ? {
            ...state,
            sizeMultiplier: quantizeReticleSizeMultiplier(action.sizeMultiplier),
          }
        : state;
    case "SET_FUSE_TIMEOUT_MS":
      return typeof action.fuseTimeoutMs === "number" &&
        Number.isFinite(action.fuseTimeoutMs)
        ? {
            ...state,
            fuseTimeoutMs: quantizeReticleFuseTimeoutMs(action.fuseTimeoutMs),
          }
        : state;
    case "SET_IDLE_BEHAVIOR":
      return isValidIdleBehavior(action.idleBehavior)
        ? { ...state, idleBehavior: action.idleBehavior }
        : state;
    case "TOGGLE_IDLE_BEHAVIOR":
      return {
        ...state,
        idleBehavior:
          state.idleBehavior === RETICLE_IDLE_BEHAVIOR.AUTO_HIDE
            ? RETICLE_IDLE_BEHAVIOR.DIM
            : RETICLE_IDLE_BEHAVIOR.AUTO_HIDE,
      };
  }
}

export function resolveReticleConfig(
  prefs: ReticlePreferences,
): ResolvedReticleConfig {
  return {
    sizeMultiplier: prefs.sizeMultiplier,
    fuseTimeoutMs: prefs.fuseTimeoutMs,
    idleBehavior: prefs.idleBehavior,
  };
}

interface LegacyReticlePreferencesPayload {
  sizeMultiplier?: unknown;
  fuseTimeoutMs?: unknown;
  sizePreset?: unknown;
  fusePreset?: unknown;
  idleBehavior?: unknown;
}

function parsePersistedReticlePreferences(
  raw: string | null,
): ReticlePreferences {
  if (!raw) {
    return { ...DEFAULT_RETICLE_PREFERENCES };
  }
  try {
    const parsed = JSON.parse(raw) as LegacyReticlePreferencesPayload;
    const sizeMultiplier =
      typeof parsed.sizeMultiplier === "number" &&
      Number.isFinite(parsed.sizeMultiplier)
        ? quantizeReticleSizeMultiplier(parsed.sizeMultiplier)
        : typeof parsed.sizePreset === "string" &&
            Object.prototype.hasOwnProperty.call(
              LEGACY_RETICLE_SIZE_PRESET_MAP,
              parsed.sizePreset,
            )
          ? LEGACY_RETICLE_SIZE_PRESET_MAP[
              parsed.sizePreset as keyof typeof LEGACY_RETICLE_SIZE_PRESET_MAP
            ]
          : DEFAULT_RETICLE_PREFERENCES.sizeMultiplier;

    const fuseTimeoutMs =
      typeof parsed.fuseTimeoutMs === "number" &&
      Number.isFinite(parsed.fuseTimeoutMs)
        ? quantizeReticleFuseTimeoutMs(parsed.fuseTimeoutMs)
        : typeof parsed.fusePreset === "string" &&
            Object.prototype.hasOwnProperty.call(
              LEGACY_RETICLE_FUSE_PRESET_MAP,
              parsed.fusePreset,
            )
          ? LEGACY_RETICLE_FUSE_PRESET_MAP[
              parsed.fusePreset as keyof typeof LEGACY_RETICLE_FUSE_PRESET_MAP
            ]
          : DEFAULT_RETICLE_PREFERENCES.fuseTimeoutMs;

    return {
      sizeMultiplier,
      fuseTimeoutMs,
      idleBehavior: isValidIdleBehavior(parsed.idleBehavior)
        ? parsed.idleBehavior
        : DEFAULT_RETICLE_PREFERENCES.idleBehavior,
    };
  } catch {
    return { ...DEFAULT_RETICLE_PREFERENCES };
  }
}

/**
 * Session-scoped store managing VR reticle preferences over an injected StorageAdapter.
 */
export class ReticlePreferencesStore {
  private readonly storage: StorageAdapter;
  private readonly listeners = new Set<ReticlePreferencesListener>();
  private preferences: ReticlePreferences;

  constructor(storageAdapter?: StorageAdapter) {
    this.storage = storageAdapter ?? resolveDefaultSessionStorage();
    this.preferences = parsePersistedReticlePreferences(
      this.storage.getItem(RETICLE_STORAGE_KEYS.PREFERENCES),
    );
  }

  public getPreferences(): ReticlePreferences {
    return this.preferences;
  }

  public getResolvedConfig(): ResolvedReticleConfig {
    return resolveReticleConfig(this.preferences);
  }

  public dispatch(action: ReticlePreferencesAction): ReticlePreferences {
    const next = reduceReticlePreferencesState(this.preferences, action);
    const unchanged =
      next.sizeMultiplier === this.preferences.sizeMultiplier &&
      next.fuseTimeoutMs === this.preferences.fuseTimeoutMs &&
      next.idleBehavior === this.preferences.idleBehavior;

    this.preferences = next;
    this.persist();
    if (!unchanged) {
      this.notify();
    }
    return this.preferences;
  }

  public setSizeMultiplier(sizeMultiplier: number): ReticlePreferences {
    return this.dispatch({ type: "SET_SIZE_MULTIPLIER", sizeMultiplier });
  }

  public setFuseTimeoutMs(fuseTimeoutMs: number): ReticlePreferences {
    return this.dispatch({ type: "SET_FUSE_TIMEOUT_MS", fuseTimeoutMs });
  }

  public setIdleBehavior(
    idleBehavior: ReticleIdleBehavior,
  ): ReticlePreferences {
    return this.dispatch({ type: "SET_IDLE_BEHAVIOR", idleBehavior });
  }

  public toggleIdleBehavior(): ReticlePreferences {
    return this.dispatch({ type: "TOGGLE_IDLE_BEHAVIOR" });
  }

  public subscribe(listener: ReticlePreferencesListener): () => void {
    this.listeners.add(listener);
    listener(this.preferences, this.getResolvedConfig());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public reset(): void {
    this.preferences = { ...DEFAULT_RETICLE_PREFERENCES };
    try {
      this.storage.removeItem(RETICLE_STORAGE_KEYS.PREFERENCES);
    } catch {
      // Ignore storage clear errors
    }
    this.notify();
  }

  private persist(): void {
    try {
      this.storage.setItem(
        RETICLE_STORAGE_KEYS.PREFERENCES,
        JSON.stringify(this.preferences),
      );
    } catch {
      // Ignore storage write errors
    }
  }

  private notify(): void {
    const resolved = this.getResolvedConfig();
    for (const listener of this.listeners) {
      listener(this.preferences, resolved);
    }
  }
}

let sharedReticlePreferencesStore = new ReticlePreferencesStore();

export function getSharedReticlePreferencesStore(): ReticlePreferencesStore {
  return sharedReticlePreferencesStore;
}

export function setSharedReticlePreferencesStore(
  store: ReticlePreferencesStore | null,
): void {
  sharedReticlePreferencesStore = store ?? new ReticlePreferencesStore();
}
