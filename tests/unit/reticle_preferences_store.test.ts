import { describe, it, expect, beforeEach } from "vitest";
import type { StorageAdapter } from "../../src/navigation/session-store";
import {
  DEFAULT_RETICLE_PREFERENCES,
  INSPECTION_TIMINGS,
  RETICLE_SLIDER_TOKENS,
  RETICLE_STORAGE_KEYS,
  RETICLE_TOKENS,
  TRANSITION_TIMINGS,
} from "../../src/experience/constants";
import {
  ReticlePreferencesStore,
  getSharedReticlePreferencesStore,
  quantizeReticleFuseTimeoutMs,
  quantizeReticleSizeMultiplier,
  reduceReticlePreferencesState,
  setSharedReticlePreferencesStore,
  type ReticlePreferences,
} from "../../src/experience/reticle-preferences-store";

class InMemoryTestStorage implements StorageAdapter {
  public readonly data = new Map<string, string>();

  public getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  public setItem(key: string, value: string): void {
    this.data.set(key, value);
  }

  public removeItem(key: string): void {
    this.data.delete(key);
  }
}

describe("ReticlePreferencesStore (Session-Scoped Reticle Preferences)", () => {
  beforeEach(() => {
    setSharedReticlePreferencesStore(null);
  });

  it("exposes 2000 ms default fuse, 5-step slider tokens, and falls back safely on corrupt JSON", () => {
    expect(RETICLE_STORAGE_KEYS.PREFERENCES).toBe("cv_reticle_preferences");
    expect(INSPECTION_TIMINGS.FUSE_TIMEOUT_MS).toBe(2000);
    expect(TRANSITION_TIMINGS.PORTAL_FUSE_TIMEOUT_MS).toBe(2000);
    expect(RETICLE_SLIDER_TOKENS).toEqual({
      BAR_COUNT: 5,
      FUSE_MIN_MS: 1000,
      FUSE_MAX_MS: 3000,
      FUSE_STEP_MS: 500,
      FUSE_DEFAULT_MS: 2000,
      SIZE_MIN_MULTIPLIER: 0.7,
      SIZE_MAX_MULTIPLIER: 1.3,
      SIZE_STEP_MULTIPLIER: 0.15,
      SIZE_DEFAULT_MULTIPLIER: 1.0,
    });
    expect(RETICLE_TOKENS.DIM_OPACITY).toBe(0.25);

    const storage = new InMemoryTestStorage();
    storage.setItem(RETICLE_STORAGE_KEYS.PREFERENCES, "{corrupt-json");

    const store = new ReticlePreferencesStore(storage);
    expect(store.getPreferences()).toEqual(DEFAULT_RETICLE_PREFERENCES);
    expect(store.getResolvedConfig()).toEqual({
      sizeMultiplier: 1.0,
      fuseTimeoutMs: 2000,
      idleBehavior: "DIM",
    });
  });

  it("quantizes 5-step fuse and size inputs, notifies subscribers, hydrates a second instance, and resets cleanly", () => {
    expect(quantizeReticleFuseTimeoutMs(2600)).toBe(2500);
    expect(quantizeReticleFuseTimeoutMs(500)).toBe(1000);
    expect(quantizeReticleFuseTimeoutMs(4200)).toBe(3000);
    expect(quantizeReticleSizeMultiplier(0.84)).toBe(0.85);
    expect(quantizeReticleSizeMultiplier(0.2)).toBe(0.7);
    expect(quantizeReticleSizeMultiplier(2.0)).toBe(1.3);

    const storage = new InMemoryTestStorage();
    const store = new ReticlePreferencesStore(storage);
    const seen: ReticlePreferences[] = [];

    const unsubscribe = store.subscribe((prefs) => {
      seen.push(prefs);
    });

    expect(seen).toEqual([
      { sizeMultiplier: 1.0, fuseTimeoutMs: 2000, idleBehavior: "DIM" },
    ]);

    store.setSizeMultiplier(1.3);
    store.setFuseTimeoutMs(1100);
    store.setIdleBehavior("AUTO_HIDE");

    expect(store.getPreferences()).toEqual({
      sizeMultiplier: 1.3,
      fuseTimeoutMs: 1000,
      idleBehavior: "AUTO_HIDE",
    });
    expect(store.getResolvedConfig()).toEqual({
      sizeMultiplier: 1.3,
      fuseTimeoutMs: 1000,
      idleBehavior: "AUTO_HIDE",
    });
    expect(seen).toHaveLength(4);

    const hydrated = new ReticlePreferencesStore(storage);
    expect(hydrated.getPreferences()).toEqual({
      sizeMultiplier: 1.3,
      fuseTimeoutMs: 1000,
      idleBehavior: "AUTO_HIDE",
    });

    hydrated.toggleIdleBehavior();
    expect(hydrated.getPreferences().idleBehavior).toBe("DIM");

    store.reset();
    expect(store.getPreferences()).toEqual(DEFAULT_RETICLE_PREFERENCES);
    expect(storage.getItem(RETICLE_STORAGE_KEYS.PREFERENCES)).toBeNull();

    unsubscribe();
    store.setSizeMultiplier(0.7);
    expect(seen).toHaveLength(5);
  });

  it("migrates legacy preset payloads, rejects non-finite reducer inputs, and hydrates partial numeric storage", () => {
    const next = reduceReticlePreferencesState(DEFAULT_RETICLE_PREFERENCES, {
      type: "SET_SIZE_MULTIPLIER",
      sizeMultiplier: Number.NaN,
    });
    expect(next).toEqual(DEFAULT_RETICLE_PREFERENCES);

    const legacyStorage = new InMemoryTestStorage();
    legacyStorage.setItem(
      RETICLE_STORAGE_KEYS.PREFERENCES,
      JSON.stringify({
        sizePreset: "LARGE",
        fusePreset: "FAST",
        idleBehavior: "AUTO_HIDE",
      }),
    );
    const migratedStore = new ReticlePreferencesStore(legacyStorage);
    expect(migratedStore.getPreferences()).toEqual({
      sizeMultiplier: 1.3,
      fuseTimeoutMs: 1000,
      idleBehavior: "AUTO_HIDE",
    });

    const partialStorage = new InMemoryTestStorage();
    partialStorage.setItem(
      RETICLE_STORAGE_KEYS.PREFERENCES,
      JSON.stringify({
        sizeMultiplier: 0.7,
        fuseTimeoutMs: "BOGUS",
        idleBehavior: "DIM",
      }),
    );
    const partialStore = new ReticlePreferencesStore(partialStorage);
    expect(partialStore.getPreferences()).toEqual({
      sizeMultiplier: 0.7,
      fuseTimeoutMs: 2000,
      idleBehavior: "DIM",
    });

    const shared = getSharedReticlePreferencesStore();
    expect(shared.getPreferences()).toEqual(DEFAULT_RETICLE_PREFERENCES);
  });
});
