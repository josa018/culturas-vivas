import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudioEngine } from "../../src/experience/audio/audio-engine";
import { AudioPreferencesStore } from "../../src/experience/audio/audio-preferences-store";
import { normalizeAudioBufferInPlace } from "../../src/experience/audio/buffer-normalizer";
import { CardboardStereoSession } from "../../src/experience/cardboard-stereo-session";
import {
  PERFORMANCE_MODE,
  PLAYER_RIG_TOKENS,
  VR_PRESENTATION_MODE,
} from "../../src/experience/constants";
import { PerformancePreferencesStore } from "../../src/experience/performance-preferences-store";
import { ExhibitRoomBuilder } from "../../src/experience/room-builder";
import { RoomId } from "../../src/experience/types";
import { NavigationAction, ViewMode } from "../../src/navigation/index";
import type { OfflinePrepControllerPort } from "../../src/pwa/offline-prep-widget";
import { UI_TEXT } from "../../src/screens/constants";
import {
  ExperienceCameraRig,
  type AFrameSceneElement,
} from "../../src/screens/experience-camera-rig";
import { ExperienceSettingsModal } from "../../src/screens/experience-settings-modal";
import { ExperienceVrPresentation } from "../../src/screens/experience-vr-presentation";
import { LandscapeOrientationController } from "../../src/screens/landscape-orientation-controller";
import { createPerformanceSwitchRow } from "../../src/screens/performance-switch";

function createMockAudioBuffer(channels: number[][]): AudioBuffer {
  const data = channels.map((ch) => new Float32Array(ch));
  return {
    numberOfChannels: data.length,
    getChannelData: (index: number) => data[index],
  } as unknown as AudioBuffer;
}

function createMockScene(): AFrameSceneElement {
  const scene = document.createElement("a-scene") as AFrameSceneElement;
  const activeStates = new Set<string>(["vr-mode", "ar-mode"]);
  scene.is = (state: string) => activeStates.has(state);
  scene.removeState = vi.fn((state: string) => {
    activeStates.delete(state);
  });
  scene.resize = vi.fn();
  scene.enterVR = vi.fn(async () => {});
  scene.exitVR = vi.fn(async () => {});
  scene.checkHeadsetConnected = vi.fn(() => true);
  scene.object3D = {};
  scene.renderer = {
    xr: {
      enabled: true,
      isPresenting: true,
      updateCamera: vi.fn(),
    },
  };
  scene.camera = {
    fov: 80,
    matrixAutoUpdate: false,
    rotation: { y: 0 },
    updateProjectionMatrix: vi.fn(),
  };

  const rig = document.createElement("a-entity");
  rig.id = PLAYER_RIG_TOKENS.CAMERA_RIG_ID;
  (rig as unknown as Record<string, unknown>).object3D = {
    rotation: { x: 0.2, y: 0.5, z: 0.1 },
    updateMatrix: vi.fn(),
    updateMatrixWorld: vi.fn(),
  };

  const cam = document.createElement("a-camera");
  (cam as unknown as Record<string, unknown>).object3D = {
    matrixAutoUpdate: false,
    rotation: { x: 0.3, y: 0.4, z: 0 },
    updateMatrix: vi.fn(),
  };
  (cam as unknown as Record<string, unknown>).components = {
    "look-controls": {
      touchStarted: true,
      mouseDown: true,
      data: { touchEnabled: false, enabled: false },
      yawObject: { rotation: { y: 0.7 } },
      pitchObject: { rotation: { x: 0.2 } },
      magicWindowDeltaEuler: { set: vi.fn() },
      magicWindowAbsoluteEuler: { set: vi.fn() },
      previousMagicWindowYaw: 1.2,
      addEventListeners: vi.fn(),
    },
  };

  rig.appendChild(cam);
  scene.appendChild(rig);
  return scene;
}

function createOfflinePrepStub(): OfflinePrepControllerPort & {
  unsubscribeSpy: ReturnType<typeof vi.fn>;
} {
  const unsubscribeSpy = vi.fn();
  const snapshot = {
    status: "idle" as const,
    totalItems: 0,
    completedItems: 0,
    failedItems: 0,
    skippedHeavyItems: 0,
    quotaExceeded: false,
    lastSyncedAt: null,
  };
  return {
    unsubscribeSpy,
    getSnapshot: () => snapshot,
    subscribe: () => unsubscribeSpy,
    syncAll: vi.fn(async () => snapshot),
    cancel: vi.fn(),
    clearMediaCache: vi.fn(async () => {}),
  };
}

describe("ExperienceCameraRig", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("sanitizes residual VR state in 2D mode and resets camera/rig orientation cleanly", () => {
    const orientationController = new LandscapeOrientationController({
      getDimensions: () => ({ width: 844, height: 390 }),
    });
    const rig = new ExperienceCameraRig({
      getViewMode: () => ViewMode.TOUCH_2D,
      orientationController,
    });
    const scene = createMockScene();
    document.body.appendChild(scene);

    rig.sanitize2DViewport(scene);

    expect(scene.removeState).toHaveBeenCalledWith("vr-mode");
    expect(scene.removeState).toHaveBeenCalledWith("ar-mode");
    expect(scene.renderer?.xr?.enabled).toBe(false);
    expect(scene.camera?.matrixAutoUpdate).toBe(true);
    expect(scene.camera?.updateProjectionMatrix).toHaveBeenCalled();

    const cam = scene.querySelector("a-camera") as unknown as {
      object3D: { matrixAutoUpdate: boolean };
      components: {
        "look-controls": {
          touchStarted: boolean;
          mouseDown: boolean;
          data: { touchEnabled: boolean; enabled: boolean };
          addEventListeners: ReturnType<typeof vi.fn>;
        };
      };
    };
    expect(cam.object3D.matrixAutoUpdate).toBe(true);
    expect(cam.components["look-controls"].touchStarted).toBe(false);
    expect(cam.components["look-controls"].mouseDown).toBe(false);
    expect(cam.components["look-controls"].data.touchEnabled).toBe(true);
    expect(cam.components["look-controls"].addEventListeners).toHaveBeenCalledTimes(1);

    rig.applyRigYawRad(scene, Math.PI / 2);
    const rigEl = scene.querySelector(`#${PLAYER_RIG_TOKENS.CAMERA_RIG_ID}`)!;
    expect(rigEl.getAttribute("rotation")).toBe("0 90 0");

    rig.resetCameraAndRigOrientation(scene);
    expect(rigEl.getAttribute("rotation")).toBe("0 0 0");
    expect(scene.querySelector("a-camera")!.getAttribute("rotation")).toBe("0 0 0");
  });

  it("aligns delayed first WebXR pose via scene.object3D.onBeforeRender and restores the prior hook", () => {
    const orientationController = new LandscapeOrientationController({
      getDimensions: () => ({ width: 844, height: 390 }),
    });
    const rig = new ExperienceCameraRig({
      getViewMode: () => ViewMode.VR,
      orientationController,
    });
    const scene = createMockScene();
    ExhibitRoomBuilder.mountRoom(scene, RoomId.LOBBY);
    const priorHook = vi.fn();
    scene.object3D = { onBeforeRender: priorHook };
    const camObj = (scene.querySelector("a-camera") as unknown as {
      object3D: { rotation: { y: number } };
    }).object3D;
    camObj.rotation.y = 0;

    rig.alignInitialLobbyVrSpawn(scene);
    expect(scene.object3D.onBeforeRender).not.toBe(priorHook);

    // Deliver delayed HMD yaw on next frame -> hook compensates and restores priorHook
    camObj.rotation.y = 0.5;
    scene.object3D.onBeforeRender?.();
    expect(priorHook).toHaveBeenCalledTimes(1);
    expect(scene.object3D.onBeforeRender).toBe(priorHook);
  });
});

describe("ExperienceSettingsModal & createPerformanceSwitchRow", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("opens/closes modal, updates audio volume bars, confirms performance mode switch, and cleans up on teardown", () => {
    const audioPrefs = new AudioPreferencesStore();
    const perfPrefs = new PerformancePreferencesStore();
    const audioEngine = new AudioEngine({ preferencesStore: audioPrefs });
    const offlineStub = createOfflinePrepStub();
    const onPerfConfirmed = vi.fn();

    const modal = new ExperienceSettingsModal({
      audioPreferencesStore: audioPrefs,
      performancePreferencesStore: perfPrefs,
      audioEngine,
      offlineMediaSyncController: offlineStub,
      onPerformanceModeConfirmed: onPerfConfirmed,
    });

    const triggerBtn = document.createElement("button");
    modal.bindTriggerButton(triggerBtn);
    const settingsEl = modal.buildSettingsModal();
    const perfConfirmEl = modal.buildPerfConfirmModal();
    document.body.append(triggerBtn, settingsEl, perfConfirmEl);

    expect(modal.isOpen()).toBe(false);
    modal.toggle();
    expect(modal.isOpen()).toBe(true);
    expect(triggerBtn.getAttribute("aria-expanded")).toBe("true");

    // Step music volume up
    const beforeMusic = audioPrefs.getPreferences().musicVolume;
    const musicUpBtn = settingsEl.querySelector<HTMLButtonElement>(
      '[data-volume-channel="music"] [data-volume-step="up"]',
    )!;
    musicUpBtn.click();
    expect(audioPrefs.getPreferences().musicVolume).toBeGreaterThanOrEqual(beforeMusic);

    // Click performance switch -> opens confirm dialog, does not mutate store until confirmed
    const perfSwitchBtn = settingsEl.querySelector<HTMLButtonElement>(
      '[data-action="toggle-performance"]',
    )!;
    perfSwitchBtn.click();
    expect(perfConfirmEl.hidden).toBe(false);
    expect(perfPrefs.isPerformanceMode()).toBe(false);

    perfConfirmEl
      .querySelector<HTMLButtonElement>('[data-action="confirm-performance"]')!
      .click();
    expect(perfConfirmEl.hidden).toBe(true);
    expect(perfPrefs.isPerformanceMode()).toBe(true);
    expect(onPerfConfirmed).toHaveBeenCalledTimes(1);

    modal.close();
    expect(modal.isOpen()).toBe(false);
    expect(triggerBtn.getAttribute("aria-expanded")).toBe("false");
    expect(settingsEl.querySelector('[data-offline-prep="true"]')).toBeNull();

    modal.teardown();
  });

  it("toggles PerformancePreferencesStore directly when onRequestToggle is omitted", () => {
    const perfPrefs = new PerformancePreferencesStore();
    const onToggle = vi.fn();
    const handle = createPerformanceSwitchRow({
      idPrefix: "cv-welcome-perf",
      store: perfPrefs,
      onToggle,
    });

    expect(handle.switchBtn.getAttribute("aria-checked")).toBe("false");
    handle.switchBtn.click();
    expect(perfPrefs.isPerformanceMode()).toBe(true);
    expect(handle.switchBtn.getAttribute("aria-checked")).toBe("true");
    expect(onToggle).toHaveBeenCalledWith(PERFORMANCE_MODE.PERFORMANCE);
  });
});

describe("ExperienceVrPresentation", () => {
  it("manages Portrait Guard copy, Cardboard overlay visibility, fallback orientation, and safe programmatic exit", () => {
    const dispatch = vi.fn();
    const onFallback = vi.fn();
    let currentMode: string = ViewMode.TOUCH_2D;

    const orientationController = new LandscapeOrientationController({
      getDimensions: () => ({ width: 844, height: 390 }),
    });
    const cardboardStereoSession = new CardboardStereoSession();

    const vrPresentation = new ExperienceVrPresentation({
      dispatch,
      orientationController,
      cardboardStereoSession,
      vrPresentationResolver: () => VR_PRESENTATION_MODE.UNSUPPORTED_INSECURE,
      getViewMode: () => currentMode,
      isExperienceActive: () => true,
      onEnterVrFallbackOrientation: onFallback,
    });

    const guardEl = vrPresentation.buildPortraitGuard();
    const overlayEl = vrPresentation.buildCardboardOverlay();
    document.body.append(guardEl, overlayEl);

    vrPresentation.setPortraitGuardVisible(true);
    expect(guardEl.hidden).toBe(false);
    vrPresentation.syncPortraitGuardCopy();
    expect(guardEl.textContent).toContain(UI_TEXT.PORTRAIT_GUARD_TITLE);

    currentMode = ViewMode.VR;
    vrPresentation.syncPortraitGuardCopy();
    expect(guardEl.textContent).toContain(UI_TEXT.PORTRAIT_GUARD_VR_TITLE);

    guardEl.querySelector<HTMLButtonElement>('[data-action="portrait-guard-exit"]')!.click();
    expect(dispatch).toHaveBeenCalledWith(NavigationAction.REQUEST_EXIT);

    const scene = createMockScene();
    vrPresentation.activateVrPresentation(scene);
    expect(onFallback).toHaveBeenCalledWith(scene);

    const onComplete = vi.fn();
    vrPresentation.safeProgrammaticExitVR(scene, onComplete);
    expect(scene.exitVR).toHaveBeenCalledTimes(1);

    vrPresentation.teardown();
  });
});

describe("normalizeAudioBufferInPlace", () => {
  beforeEach(() => {
    // Pure audio math; no DOM required
  });

  it("amplifies quiet buffers within maxGain ceiling without clipping", () => {
    const buf = createMockAudioBuffer([
      [0.1, -0.2, 0.05],
      [0.15, -0.1, 0.2],
    ]);
    const gain = normalizeAudioBufferInPlace(buf, 0.8, 3.0);

    // targetPeak / peak = 0.8 / 0.2 = 4.0 -> clamped to maxGain = 3.0
    expect(gain).toBeCloseTo(3.0, 5);
    expect(buf.getChannelData(0)[1]).toBeCloseTo(-0.6, 5);
    expect(buf.getChannelData(1)[2]).toBeCloseTo(0.6, 5);
  });

  it("leaves all-zero silent buffers and already-loud buffers untouched with zero NaN/Infinity", () => {
    const silent = createMockAudioBuffer([[0, 0, 0, 0]]);
    expect(normalizeAudioBufferInPlace(silent, 0.8, 4.0)).toBe(1);
    for (const sample of silent.getChannelData(0)) {
      expect(Number.isFinite(sample)).toBe(true);
      expect(sample).toBe(0);
    }

    const loud = createMockAudioBuffer([[0.9, -0.85]]);
    expect(normalizeAudioBufferInPlace(loud, 0.9, 4.0)).toBe(1);
    expect(loud.getChannelData(0)[0]).toBeCloseTo(0.9, 5);

    expect(normalizeAudioBufferInPlace(null, 0.8, 4.0)).toBe(1);
    expect(normalizeAudioBufferInPlace(undefined, 0.8, 4.0)).toBe(1);
  });
});
