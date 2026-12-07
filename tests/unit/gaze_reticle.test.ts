import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, vi, afterEach } from "vitest";
import {
  CURTAIN_RENDER_ORDER,
  INSPECTION_TIMINGS,
  InspectionState,
  RETICLE_SLIDER_TOKENS,
  RETICLE_TOKENS,
} from "../../src/experience/constants";
import {
  computeReticleDepthTransform,
  computeReticleProgress,
  evaluateReticleVisibilityMode,
} from "../../src/experience/gaze-reticle-state";
import {
  createGazeReticleComponentDefinition,
  registerGazeReticleComponent,
  type GazeReticleComponentInstance,
  type GazeReticleEntity,
} from "../../src/experience/components/gaze-reticle";
import { ReticlePreferencesStore } from "../../src/experience/reticle-preferences-store";
import type { StorageAdapter } from "../../src/navigation/session-store";

describe("Gaze-Fuse Radial Progress Reticle (cv-gaze-reticle)", () => {
  afterEach(() => {
    delete (globalThis as unknown as { AFRAME?: unknown }).AFRAME;
    delete (globalThis as unknown as { THREE?: unknown }).THREE;
    vi.restoreAllMocks();
  });

  it("computes clamped normalized dwell fraction across boundary elapsed times", () => {
    const fuseMs = INSPECTION_TIMINGS.FUSE_TIMEOUT_MS;
    expect(fuseMs).toBe(2000);
    expect(computeReticleProgress(0, fuseMs)).toBe(0);
    expect(computeReticleProgress(1000, fuseMs)).toBe(0.5);
    expect(computeReticleProgress(2200, fuseMs)).toBe(1);
    expect(computeReticleProgress(-50, fuseMs)).toBe(0);
    expect(computeReticleProgress(500, 0)).toBe(1);
  });

  it("fills radial arc across fuse dwell, enforces renderOrder 9999, and resets immediately on state-removed or mouseleave", () => {
    const registered: Record<string, unknown> = {};
    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {
      registerComponent: (name: string, def: unknown) => {
        registered[name] = def;
      },
      components: {},
    };

    registerGazeReticleComponent();
    expect(registered["cv-gaze-reticle"]).toBeDefined();

    let now = 1000;
    const cursorEl = document.createElement("a-cursor") as unknown as GazeReticleEntity;
    const def = createGazeReticleComponentDefinition({
      nowMs: () => now,
    });

    const instance = Object.create(def) as GazeReticleComponentInstance;
    instance.el = cursorEl;
    instance.data = {
      fuseTimeout: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      accentColor: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
    };

    // Attach mock object3D children to verify renderOrder propagation on object3dset
    const mockChildNode = { renderOrder: 0 };
    cursorEl.object3D = {
      renderOrder: 0,
      traverse: (cb: (node: unknown) => void) => {
        cb(cursorEl.object3D);
        cb(mockChildNode);
      },
    };

    instance.init();

    expect(RETICLE_TOKENS.RENDER_ORDER).toBe(9999);
    expect(RETICLE_TOKENS.RENDER_ORDER).toBeLessThan(CURTAIN_RENDER_ORDER);
    expect(instance.progressRingEl).not.toBeNull();
    expect(cursorEl.object3D.renderOrder).toBe(RETICLE_TOKENS.RENDER_ORDER);
    expect(mockChildNode.renderOrder).toBe(RETICLE_TOKENS.RENDER_ORDER);
    expect(instance.progressRingEl?.getAttribute("material")).toContain(
      "depthTest: false",
    );

    cursorEl.dispatchEvent(new Event("fusing"));
    expect(instance.reticleState.isFusing).toBe(true);

    now = 2000;
    instance.tick();
    expect(instance.progressRingEl?.getAttribute("geometry")).toContain(
      "thetaLength: 180",
    );
    expect(instance.progressRingEl?.getAttribute("visible")).toBe("true");

    // Simulate fast tap cancellation from cv-vr-tap-trigger removing cursor-fusing state
    cursorEl.dispatchEvent(
      new CustomEvent("state-removed", { detail: { state: "cursor-fusing" } }),
    );
    expect(instance.reticleState.isFusing).toBe(false);
    expect(instance.progressRingEl?.getAttribute("geometry")).toContain(
      "thetaLength: 0",
    );
    expect(instance.progressRingEl?.getAttribute("visible")).toBe("false");

    // Re-fuse then leave target
    now = 2000;
    cursorEl.dispatchEvent(new Event("fusing"));
    now = 2500;
    instance.tick();
    expect(instance.progressRingEl?.getAttribute("geometry")).toContain(
      "thetaLength: 90",
    );
    cursorEl.dispatchEvent(new Event("mouseleave"));
    expect(instance.reticleState.isFusing).toBe(false);
    expect(instance.progressRingEl?.getAttribute("geometry")).toContain(
      "thetaLength: 0",
    );

    instance.remove();
  });

  it("updates room accent color via setAccentColor and triggers click confirmation pulse without hover SFX", async () => {
    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {
      registerComponent: vi.fn(),
      components: {},
    };
    const cursorEl = document.createElement("a-cursor") as unknown as GazeReticleEntity;
    const def = createGazeReticleComponentDefinition();
    const instance = Object.create(def) as GazeReticleComponentInstance;
    instance.el = cursorEl;
    instance.data = {
      fuseTimeout: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      accentColor: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
    };
    instance.init();

    instance.setAccentColor("#D99B26");
    expect(instance.progressRingEl?.getAttribute("material")).toContain(
      "color: #D99B26",
    );
    expect(instance.confirmRingEl?.getAttribute("material")).toContain(
      "color: #D99B26",
    );

    const { getSharedSfxPlayer } = await import(
      "../../src/experience/audio/sfx-player"
    );
    const { SfxId } = await import("../../src/experience/audio/audio-constants");
    const sfxSpy = vi.spyOn(getSharedSfxPlayer(), "play");

    cursorEl.dispatchEvent(new Event("fusing"));
    expect(sfxSpy).not.toHaveBeenCalledWith(SfxId.RETICLE_HOVER);
    cursorEl.dispatchEvent(new Event("click"));
    expect(sfxSpy).toHaveBeenCalledWith(SfxId.RETICLE_FUSE);
    expect(instance.reticleState.isFusing).toBe(false);
    expect(instance.confirmRingEl?.getAttribute("animation__reticle_pulse")).toContain(
      `dur: ${RETICLE_TOKENS.CONFIRM_PULSE_MS}`,
    );

    instance.remove();
  });

  it("index.html attaches cv-gaze-reticle to a-cursor with origin position 0 0 0 and 2000 ms fuse-timeout", () => {
    const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
    expect(html).toContain("cv-gaze-reticle");
    expect(html).toMatch(/<a-cursor[^>]*position="0 0 0"/);
    expect(html).toMatch(/<a-cursor[^>]*fuse-timeout="2000"/);
  });

  it("updates reticle group depth/scale dynamically and applies Cinema Mode auto-hide and wake transitions in tick()", () => {
    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {
      registerComponent: vi.fn(),
      components: {},
    };
    let now = 1000;
    let inspectionState: InspectionState = InspectionState.IDLE;
    let clickableDistance: number | null = 1.43;
    let wakeDistance: number | null = null;

    const cursorEl = document.createElement("a-cursor") as unknown as GazeReticleEntity;
    const def = createGazeReticleComponentDefinition({
      nowMs: () => now,
      getInspectionState: () => inspectionState,
      getRaycasterIntersection: () => clickableDistance,
      getWakeIntersection: () => wakeDistance,
    });
    const instance = Object.create(def) as GazeReticleComponentInstance;
    instance.el = cursorEl;
    instance.data = {
      fuseTimeout: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      accentColor: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
    };
    instance.init();

    // Gallery surface hit -> 1.43 - 0.02 = 1.41 m
    instance.tick();
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");
    expect(instance.containerEl?.getAttribute("position")).toBe("0 0 -1.41");
    expect(instance.containerEl?.getAttribute("scale")).toBe("1.41 1.41 1.41");

    // Enter inspection over video without hitting clickable or wake zone
    inspectionState = InspectionState.INSPECTING;
    clickableDistance = null;
    wakeDistance = null;
    now = 1100;
    instance.tick();
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");
    expect(instance.containerEl?.getAttribute("position")).toBe(
      `0 0 -${RETICLE_TOKENS.REST_DEPTH_M}`,
    );

    // After 300ms -> Always transitions to semi-transparent CINEMA_DIM
    now = 1400;
    instance.tick();
    expect(instance.visibilityMode).toBe("CINEMA_DIM");
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");
    expect(instance.idleDotEl?.getAttribute("material")).toContain(
      `opacity: ${RETICLE_TOKENS.DIM_OPACITY}`,
    );

    // Hover wake band near control bar -> immediately wakes as GUIDE
    wakeDistance = 1.47;
    now = 1450;
    instance.tick();
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");
    expect(instance.containerEl?.getAttribute("position")).toBe("0 0 -1.45");
    expect(instance.idleDotEl?.getAttribute("material")).toContain(
      `opacity: ${RETICLE_TOKENS.GUIDE_OPACITY}`,
    );

    // Hover actual button -> ACTIVE full opacity
    clickableDistance = 1.44;
    wakeDistance = null;
    now = 1500;
    instance.tick();
    expect(instance.idleDotEl?.getAttribute("material")).toContain("opacity: 0.95");

    // Switching to 2D hides reticle immediately
    instance.setViewMode("2d");
    expect(instance.containerEl?.getAttribute("visible")).toBe("false");

    instance.remove();
  });

  it("auto-hides reticle globally during InspectionState.IDLE after 300ms and wakes on wake zones and clickables", () => {
    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {
      registerComponent: vi.fn(),
      components: {},
    };
    let now = 1000;
    let clickableDistance: number | null = null;
    let wakeDistance: number | null = null;

    const cursorEl = document.createElement("a-cursor") as unknown as GazeReticleEntity;
    const def = createGazeReticleComponentDefinition({
      nowMs: () => now,
      getInspectionState: () => InspectionState.IDLE,
      getRaycasterIntersection: () => clickableDistance,
      getWakeIntersection: () => wakeDistance,
    });
    const instance = Object.create(def) as GazeReticleComponentInstance;
    instance.el = cursorEl;
    instance.data = {
      fuseTimeout: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      accentColor: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
    };
    instance.init();

    // Looking at empty space in IDLE starts grace delay in GUIDE
    instance.tick();
    expect(instance.visibilityMode).toBe("GUIDE");
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");
    expect(instance.idleDotEl?.getAttribute("material")).toContain(
      `opacity: ${RETICLE_TOKENS.GUIDE_OPACITY}`,
    );

    // After 300ms on empty space while IDLE -> transitions to CINEMA_DIM
    now = 1300;
    instance.tick();
    expect(instance.visibilityMode).toBe("CINEMA_DIM");
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");
    expect(instance.idleDotEl?.getAttribute("material")).toContain(
      `opacity: ${RETICLE_TOKENS.DIM_OPACITY}`,
    );

    // Looking at a wake zone while IDLE wakes reticle as GUIDE
    wakeDistance = 2.0;
    now = 1350;
    instance.tick();
    expect(instance.visibilityMode).toBe("GUIDE");
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");
    expect(instance.containerEl?.getAttribute("position")).toBe("0 0 -1.98");

    // Looking at a clickable portal/exhibit/button wakes full ACTIVE opacity
    clickableDistance = 1.5;
    wakeDistance = null;
    now = 1400;
    instance.tick();
    expect(instance.visibilityMode).toBe("ACTIVE");
    expect(instance.idleDotEl?.getAttribute("material")).toContain("opacity: 0.95");

    instance.remove();
  });

  it("computes surface-conforming reticle depth, negative z offset, and constant angular scale", () => {
    expect(computeReticleDepthTransform(1.43)).toEqual({
      depthM: 1.41,
      z: -1.41,
      scale: 1.41,
    });
    expect(computeReticleDepthTransform(null)).toEqual({
      depthM: RETICLE_TOKENS.REST_DEPTH_M,
      z: -RETICLE_TOKENS.REST_DEPTH_M,
      scale: RETICLE_TOKENS.REST_DEPTH_M,
    });
    expect(computeReticleDepthTransform(0.3)).toEqual({
      depthM: RETICLE_TOKENS.MIN_DEPTH_M,
      z: -RETICLE_TOKENS.MIN_DEPTH_M,
      scale: RETICLE_TOKENS.MIN_DEPTH_M,
    });
    expect(computeReticleDepthTransform(8.2)).toEqual({
      depthM: RETICLE_TOKENS.MAX_DEPTH_M,
      z: -RETICLE_TOKENS.MAX_DEPTH_M,
      scale: RETICLE_TOKENS.MAX_DEPTH_M,
    });
  });

  it("evaluates global auto-hide visibility states across 2D, clickable/wake zones, and 300ms delay for both browsing and inspection", () => {
    expect(
      evaluateReticleVisibilityMode({
        viewMode: "2d",
        isInspecting: false,
        hasClickableHit: true,
        hasWakeZoneHit: false,
        isFusing: false,
        nonInteractiveSinceMs: null,
        nowMs: 1000,
      }),
    ).toBe("HIDDEN");

    // Browsing (isInspecting: false): grace window stays GUIDE < 300ms and hides at >= 300ms
    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: false,
        hasClickableHit: false,
        hasWakeZoneHit: false,
        isFusing: false,
        nonInteractiveSinceMs: 1000,
        nowMs: 1200,
      }),
    ).toBe("GUIDE");

    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: false,
        hasClickableHit: false,
        hasWakeZoneHit: false,
        isFusing: false,
        nonInteractiveSinceMs: 1000,
        nowMs: 1300,
      }),
    ).toBe("CINEMA_DIM");

    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: false,
        hasClickableHit: false,
        hasWakeZoneHit: false,
        isFusing: false,
        nonInteractiveSinceMs: 1000,
        nowMs: 1300,
        idleBehavior: "DIM",
      }),
    ).toBe("CINEMA_DIM");

    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: false,
        hasClickableHit: false,
        hasWakeZoneHit: true,
        isFusing: false,
        nonInteractiveSinceMs: 500,
        nowMs: 1500,
      }),
    ).toBe("GUIDE");

    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: false,
        hasClickableHit: true,
        hasWakeZoneHit: false,
        isFusing: false,
        nonInteractiveSinceMs: 500,
        nowMs: 1500,
      }),
    ).toBe("ACTIVE");

    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: true,
        hasClickableHit: true,
        hasWakeZoneHit: false,
        isFusing: false,
        nonInteractiveSinceMs: 500,
        nowMs: 1500,
      }),
    ).toBe("ACTIVE");

    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: true,
        hasClickableHit: false,
        hasWakeZoneHit: true,
        isFusing: false,
        nonInteractiveSinceMs: 500,
        nowMs: 1500,
      }),
    ).toBe("GUIDE");

    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: true,
        hasClickableHit: false,
        hasWakeZoneHit: false,
        isFusing: false,
        nonInteractiveSinceMs: 1000,
        nowMs: 1200,
      }),
    ).toBe("GUIDE");

    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: true,
        hasClickableHit: false,
        hasWakeZoneHit: false,
        isFusing: false,
        nonInteractiveSinceMs: 1000,
        nowMs: 1300,
      }),
    ).toBe("CINEMA_DIM");
  });

  it("enables StereoTextureMapper.THREE_LAYER_LEFT on cursor raycaster during init and componentchanged without per-frame tick mutation", async () => {
    const { StereoTextureMapper } = await import(
      "../../src/experience/stereo-mapper"
    );
    const enableLayer = vi.fn();
    const cursorEl = document.createElement("a-cursor") as unknown as GazeReticleEntity;
    cursorEl.components = {
      raycaster: {
        raycaster: {
          layers: {
            enable: enableLayer,
          },
        },
      },
    };

    const def = createGazeReticleComponentDefinition({
      getInspectionState: () => InspectionState.IDLE,
    });
    const instance = Object.create(def) as GazeReticleComponentInstance;
    instance.el = cursorEl;
    instance.data = {
      fuseTimeout: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      accentColor: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
    };
    instance.init();
    expect(enableLayer).toHaveBeenCalledWith(StereoTextureMapper.THREE_LAYER_LEFT);

    enableLayer.mockClear();
    cursorEl.dispatchEvent(
      new CustomEvent("componentchanged", { detail: { name: "raycaster" } }),
    );
    expect(enableLayer).toHaveBeenCalledWith(StereoTextureMapper.THREE_LAYER_LEFT);

    enableLayer.mockClear();
    instance.tick();
    expect(enableLayer).not.toHaveBeenCalled();

    instance.remove();
  });

  it("scales reticle depth transform by sizeMultiplier and evaluates CINEMA_DIM when idleBehavior is DIM", () => {
    expect(
      computeReticleDepthTransform(1.43, RETICLE_SLIDER_TOKENS.SIZE_MIN_MULTIPLIER),
    ).toEqual({
      depthM: 1.41,
      z: -1.41,
      scale: 0.987,
    });
    expect(
      computeReticleDepthTransform(1.43, RETICLE_SLIDER_TOKENS.SIZE_MAX_MULTIPLIER),
    ).toEqual({
      depthM: 1.41,
      z: -1.41,
      scale: 1.833,
    });

    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: false,
        hasClickableHit: false,
        hasWakeZoneHit: false,
        isFusing: false,
        nonInteractiveSinceMs: 1000,
        nowMs: 1200,
        idleBehavior: "DIM",
      }),
    ).toBe("GUIDE");

    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: false,
        hasClickableHit: false,
        hasWakeZoneHit: false,
        isFusing: false,
        nonInteractiveSinceMs: 1000,
        nowMs: 1300,
        idleBehavior: "DIM",
      }),
    ).toBe("CINEMA_DIM");
  });

  it("synchronizes ReticlePreferencesStore size, fuse-timeout on host cursor, and CINEMA_DIM visibility in cv-gaze-reticle", () => {
    const map = new Map<string, string>();
    const storage: StorageAdapter = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    };
    const prefsStore = new ReticlePreferencesStore(storage);

    let now = 1000;
    let clickableDistance: number | null = null;
    const cursorEl = document.createElement("a-cursor") as unknown as GazeReticleEntity;
    cursorEl.setAttribute("fuse", "true");
    cursorEl.setAttribute("fuse-timeout", "2000");

    const def = createGazeReticleComponentDefinition({
      nowMs: () => now,
      getInspectionState: () => InspectionState.IDLE,
      getRaycasterIntersection: () => clickableDistance,
      getWakeIntersection: () => null,
      reticlePreferencesStore: prefsStore,
    });

    const instance = Object.create(def) as GazeReticleComponentInstance;
    instance.el = cursorEl;
    instance.data = {
      fuseTimeout: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      accentColor: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
    };
    instance.init();

    prefsStore.setSizeMultiplier(0.7);
    prefsStore.setFuseTimeoutMs(1000);

    expect(cursorEl.getAttribute("fuse-timeout")).toBe("1000");
    expect(instance.data.fuseTimeout).toBe(1000);

    // Idle behavior is always DIM (semi-transparent) after 300ms
    now = 1350;
    instance.tick();
    expect(instance.visibilityMode).toBe("CINEMA_DIM");
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");
    expect(instance.containerEl?.getAttribute("scale")).toBe("1.96 1.96 1.96");
    expect(instance.idleDotEl?.getAttribute("material")).toContain(
      `opacity: ${RETICLE_TOKENS.DIM_OPACITY}`,
    );

    // Fuse timing reflects 1000 ms
    clickableDistance = 1.5;
    now = 2000;
    instance.tick();
    cursorEl.dispatchEvent(new Event("fusing"));
    now = 2500;
    instance.tick();
    expect(instance.progressRingEl?.getAttribute("geometry")).toContain(
      "thetaLength: 180",
    );

    instance.remove();
    prefsStore.setFuseTimeoutMs(3000);
    expect(cursorEl.getAttribute("fuse-timeout")).toBe("1000");
  });

  it("dispatches cv-stand-controls-wake on passive [data-reticle-wake] enter/leave without starting fuse", async () => {
    const { evaluateWakeZoneHover } = await import(
      "../../src/experience/gaze-reticle-state"
    );
    const wakeLeft = document.createElement("a-plane");
    wakeLeft.setAttribute("data-reticle-wake", "true");
    const wakeRight = document.createElement("a-plane");
    wakeRight.setAttribute("data-reticle-wake", "true");

    expect(evaluateWakeZoneHover(null, wakeLeft)).toEqual({
      leaveTarget: null,
      enterTarget: wakeLeft,
    });
    expect(evaluateWakeZoneHover(wakeLeft, wakeLeft)).toEqual({
      leaveTarget: null,
      enterTarget: null,
    });
    expect(evaluateWakeZoneHover(wakeLeft, wakeRight)).toEqual({
      leaveTarget: wakeLeft,
      enterTarget: wakeRight,
    });

    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {
      registerComponent: vi.fn(),
      components: {},
    };
    let activeWakeTarget: Element | null = null;
    const events: Array<{ target: Element; active: boolean }> = [];
    wakeLeft.addEventListener("cv-stand-controls-wake", (evt) => {
      events.push({
        target: wakeLeft,
        active: Boolean((evt as CustomEvent<{ active?: boolean }>).detail?.active),
      });
    });
    wakeRight.addEventListener("cv-stand-controls-wake", (evt) => {
      events.push({
        target: wakeRight,
        active: Boolean((evt as CustomEvent<{ active?: boolean }>).detail?.active),
      });
    });

    const cursorEl = document.createElement("a-cursor") as unknown as GazeReticleEntity;
    const def = createGazeReticleComponentDefinition({
      nowMs: () => 1000,
      getInspectionState: () => InspectionState.INSPECTING,
      getRaycasterIntersection: () => null,
      getWakeHit: () =>
        activeWakeTarget ? { distance: 1.4, target: activeWakeTarget } : null,
    });
    const instance = Object.create(def) as GazeReticleComponentInstance;
    instance.el = cursorEl;
    instance.data = {
      fuseTimeout: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      accentColor: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
    };
    instance.init();

    // Enter wakeLeft in GUIDE without starting fuse
    activeWakeTarget = wakeLeft;
    instance.tick();
    expect(instance.visibilityMode).toBe("GUIDE");
    expect(instance.reticleState.isFusing).toBe(false);
    expect(events).toEqual([{ target: wakeLeft, active: true }]);

    // Switch directly to wakeRight
    activeWakeTarget = wakeRight;
    instance.tick();
    expect(events).toEqual([
      { target: wakeLeft, active: true },
      { target: wakeLeft, active: false },
      { target: wakeRight, active: true },
    ]);

    // Leave wakeRight
    activeWakeTarget = null;
    instance.tick();
    expect(events).toEqual([
      { target: wakeLeft, active: true },
      { target: wakeLeft, active: false },
      { target: wakeRight, active: true },
      { target: wakeRight, active: false },
    ]);

    instance.remove();
  });

  it("fades reticle out smoothly over stand media strictly during InspectionState.INSPECTING and fades back in smoothly on leave", async () => {
    const {
      computeReticleMediaReturnFadeFactor,
      createInitialReticleMediaFadeState,
      stepReticleMediaFadeState,
    } = await import("../../src/experience/gaze-reticle-state");
    expect(computeReticleMediaReturnFadeFactor(null, 1000, 300)).toBe(1);
    expect(computeReticleMediaReturnFadeFactor(1000, 1000, 300)).toBe(0);
    expect(computeReticleMediaReturnFadeFactor(1000, 1150, 300)).toBeCloseTo(
      0.875,
      3,
    );
    expect(computeReticleMediaReturnFadeFactor(1000, 1300, 300)).toBe(1);

    // Pure fade state seam: supports smooth 1 -> 0 fade-out, 0 -> 1 fade-in, and mid-fade reversal
    let fade = createInitialReticleMediaFadeState();
    fade = stepReticleMediaFadeState(fade, "GUIDE", 1000, 300, 300);
    expect(fade.currentAlpha).toBe(1);
    fade = stepReticleMediaFadeState(fade, "MEDIA_HIDDEN", 1100, 300, 300);
    expect(fade.direction).toBe("OUT");
    expect(fade.currentAlpha).toBe(1);
    fade = stepReticleMediaFadeState(fade, "MEDIA_HIDDEN", 1250, 300, 300);
    expect(fade.currentAlpha).toBeGreaterThan(0.05);
    expect(fade.currentAlpha).toBeLessThan(0.5);
    const midOutAlpha = fade.currentAlpha;
    // Leaving MEDIA_HIDDEN mid-fade reverses smoothly from midOutAlpha instead of snapping to 0
    fade = stepReticleMediaFadeState(fade, "GUIDE", 1250, 300, 300);
    expect(fade.direction).toBe("IN");
    expect(fade.currentAlpha).toBeCloseTo(midOutAlpha, 3);
    fade = stepReticleMediaFadeState(fade, "GUIDE", 1550, 300, 300);
    expect(fade.currentAlpha).toBe(1);

    // Pure state seam: MEDIA_HIDDEN applies only when VR + isInspecting + hasMediaHit without clickable/wake hits
    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: false,
        hasClickableHit: false,
        hasWakeZoneHit: false,
        hasMediaHit: true,
        isFusing: false,
        nonInteractiveSinceMs: null,
        nowMs: 1000,
      }),
    ).toBe("GUIDE");
    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: true,
        hasClickableHit: false,
        hasWakeZoneHit: false,
        hasMediaHit: true,
        isFusing: false,
        nonInteractiveSinceMs: null,
        nowMs: 1000,
      }),
    ).toBe("MEDIA_HIDDEN");
    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: true,
        hasClickableHit: false,
        hasWakeZoneHit: true,
        hasMediaHit: true,
        isFusing: false,
        nonInteractiveSinceMs: null,
        nowMs: 1000,
      }),
    ).toBe("GUIDE");
    expect(
      evaluateReticleVisibilityMode({
        viewMode: "vr",
        isInspecting: true,
        hasClickableHit: true,
        hasWakeZoneHit: false,
        hasMediaHit: true,
        isFusing: false,
        nonInteractiveSinceMs: null,
        nowMs: 1000,
      }),
    ).toBe("ACTIVE");

    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {
      registerComponent: vi.fn(),
      components: {},
    };
    let now = 1000;
    let inspectionState = InspectionState.IDLE;
    let clickableDistance: number | null = null;
    let wakeDistance: number | null = null;
    let mediaDistance: number | null = 1.5;

    const cursorEl = document.createElement("a-cursor") as unknown as GazeReticleEntity;
    const def = createGazeReticleComponentDefinition({
      nowMs: () => now,
      getInspectionState: () => inspectionState,
      getRaycasterIntersection: () => clickableDistance,
      getWakeIntersection: () => wakeDistance,
      getMediaHit: () => mediaDistance,
    });
    const instance = Object.create(def) as GazeReticleComponentInstance;
    instance.el = cursorEl;
    instance.data = {
      fuseTimeout: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      accentColor: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
    };
    instance.init();

    // In IDLE, even if mediaDistance is non-null, reticle must NOT hide as MEDIA_HIDDEN
    instance.tick();
    expect(instance.visibilityMode).toBe("GUIDE");
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");

    // In INSPECTING over media, reticle starts smooth fade-out before becoming invisible
    inspectionState = InspectionState.INSPECTING;
    now = 1100;
    instance.tick();
    expect(instance.visibilityMode).toBe("MEDIA_HIDDEN");
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");
    expect(instance.idleDotEl?.getAttribute("material")).toContain(
      `opacity: ${RETICLE_TOKENS.GUIDE_OPACITY}`,
    );

    // Midway through fade-out: container remains visible with reduced opacity
    now = 1250;
    instance.tick();
    const fadeOutMidMat = instance.idleDotEl?.getAttribute("material") ?? "";
    const fadeOutMidOpacity = Number(
      /opacity:\s*([\d.]+)/.exec(fadeOutMidMat)?.[1] ?? NaN,
    );
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");
    expect(fadeOutMidOpacity).toBeGreaterThan(0);
    expect(fadeOutMidOpacity).toBeLessThan(RETICLE_TOKENS.GUIDE_OPACITY);

    // After fade-out completes (300ms): container hides cleanly at opacity 0
    now = 1400;
    instance.tick();
    expect(instance.visibilityMode).toBe("MEDIA_HIDDEN");
    expect(instance.containerEl?.getAttribute("visible")).toBe("false");
    expect(instance.idleDotEl?.getAttribute("material")).toContain("opacity: 0;");

    // Moving pointer off media starts smooth fade-in from 0 -> target opacity
    mediaDistance = null;
    now = 1500;
    instance.tick();
    expect(instance.visibilityMode).toBe("GUIDE");
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");
    expect(instance.idleDotEl?.getAttribute("material")).toContain("opacity: 0;");

    // Halfway through fade-in (150ms of 300ms): partial smooth opacity
    now = 1650;
    instance.tick();
    const midMat = instance.idleDotEl?.getAttribute("material") ?? "";
    const midOpacity = Number(/opacity:\s*([\d.]+)/.exec(midMat)?.[1] ?? NaN);
    expect(midOpacity).toBeGreaterThan(0.1);
    expect(midOpacity).toBeLessThan(RETICLE_TOKENS.GUIDE_OPACITY);

    // At 300ms+ (and after CINEMA_HIDE_DELAY_MS), full target opacity is reached
    now = 1850;
    instance.tick();
    expect(instance.visibilityMode).toBe("CINEMA_DIM");
    expect(instance.idleDotEl?.getAttribute("material")).toContain(
      `opacity: ${RETICLE_TOKENS.DIM_OPACITY}`,
    );

    instance.remove();
  });

  it("wakes reticle smoothly when approaching any edge of inspected media via worldToLocal edge band with hysteresis", async () => {
    const { evaluateMediaEdgeWake } = await import(
      "../../src/experience/gaze-reticle-state"
    );

    // 1.64m x 1.04m Lobby-sized media: center stays hidden, <=0.16m from any edge wakes, >=0.21m re-hides
    expect(
      evaluateMediaEdgeWake({
        localX: 0,
        localY: 0,
        widthM: 1.64,
        heightM: 1.04,
        wasNearEdge: false,
      }),
    ).toBe(false);
    // Approaching top-right corner toward X button (0.72, 0.42 -> 0.10m from top & right edges) wakes early
    expect(
      evaluateMediaEdgeWake({
        localX: 0.72,
        localY: 0.42,
        widthM: 1.64,
        heightM: 1.04,
        wasNearEdge: false,
      }),
    ).toBe(true);
    // Hysteresis deadband (0.18m from edge): stays awake if already woken, stays hidden if entering from center
    expect(
      evaluateMediaEdgeWake({
        localX: 0.64,
        localY: 0.1,
        widthM: 1.64,
        heightM: 1.04,
        wasNearEdge: true,
      }),
    ).toBe(true);
    expect(
      evaluateMediaEdgeWake({
        localX: 0.64,
        localY: 0.1,
        widthM: 1.64,
        heightM: 1.04,
        wasNearEdge: false,
      }),
    ).toBe(false);
    // Moving back deep into center (>=0.21m from all edges) allows hiding again
    expect(
      evaluateMediaEdgeWake({
        localX: 0.5,
        localY: 0.25,
        widthM: 1.64,
        heightM: 1.04,
        wasNearEdge: true,
      }),
    ).toBe(false);
    // Narrow portrait image (0.40m wide): band caps at 25% (0.10m) so center 50% stays clear
    expect(
      evaluateMediaEdgeWake({
        localX: 0.05,
        localY: 0,
        widthM: 0.4,
        heightM: 1.0,
        wasNearEdge: false,
      }),
    ).toBe(false);

    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {
      registerComponent: vi.fn(),
      components: {},
    };
    const scene = document.createElement("a-scene");
    document.body.appendChild(scene);

    const mediaPlane = document.createElement("a-plane") as GazeReticleEntity;
    mediaPlane.setAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR, "true");
    mediaPlane.setAttribute("width", "1.64");
    mediaPlane.setAttribute("height", "1.04");
    const mockMesh = { type: "Mesh", el: mediaPlane };
    let localHitPoint = { x: 0, y: 0, z: 0 };
    (
      mediaPlane as unknown as {
        object3D: {
          visible: boolean;
          worldToLocal: (pt: { x: number; y: number; z: number }) => {
            x: number;
            y: number;
            z: number;
          };
        };
      }
    ).object3D = {
      visible: true,
      worldToLocal: (pt) => {
        pt.x = localHitPoint.x;
        pt.y = localHitPoint.y;
        pt.z = localHitPoint.z;
        return pt;
      },
    };
    scene.appendChild(mediaPlane);

    const cursorEl = document.createElement("a-cursor") as GazeReticleEntity;
    let worldHitPoint: { x: number; y: number; z: number } | null = {
      x: 0,
      y: 0,
      z: -1.8,
    };
    cursorEl.sceneEl = scene;
    cursorEl.components = {
      raycaster: {
        intersections: [],
        raycaster: {
          intersectObjects: () =>
            worldHitPoint
              ? [{ distance: 1.8, object: mockMesh, point: worldHitPoint }]
              : [],
        },
      },
    };
    scene.appendChild(cursorEl);

    let now = 1000;
    const def = createGazeReticleComponentDefinition({
      nowMs: () => now,
      getInspectionState: () => InspectionState.INSPECTING,
    });
    const instance = Object.create(def) as GazeReticleComponentInstance;
    instance.el = cursorEl;
    instance.data = {
      fuseTimeout: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      accentColor: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
    };
    instance.init();

    // Looking at center of inspected media hides reticle smoothly
    instance.tick();
    expect(instance.visibilityMode).toBe("MEDIA_HIDDEN");
    now = 1400;
    instance.tick();
    expect(instance.containerEl?.getAttribute("visible")).toBe("false");

    // Moving gaze toward upper-right edge approaching X wakes reticle cleanly BEFORE leaving plane
    localHitPoint = { x: 0.72, y: 0.44, z: 0 };
    now = 1500;
    instance.tick();
    expect(instance.visibilityMode).toBe("GUIDE");
    expect(instance.containerEl?.getAttribute("visible")).toBe("true");
    // Depth conforms stereoscopically to inspected media surface at 1.8m while edge-woken
    expect(instance.containerEl?.getAttribute("position")).toBe("0 0 -1.78");

    now = 1650;
    instance.tick();
    const edgeMidMat = instance.idleDotEl?.getAttribute("material") ?? "";
    const edgeMidOpacity = Number(
      /opacity:\s*([\d.]+)/.exec(edgeMidMat)?.[1] ?? NaN,
    );
    expect(edgeMidOpacity).toBeGreaterThan(0.1);

    instance.remove();
    scene.remove();
  });

  it("caches wake/media-hide DOM queries across ticks and skips redundant containerEl setAttribute writes", () => {
    const scene = document.createElement("a-scene");
    const wakeEl = document.createElement("a-plane");
    wakeEl.setAttribute("data-reticle-wake", "true");
    (wakeEl as unknown as { object3D?: unknown }).object3D = {};
    scene.appendChild(wakeEl);

    const querySpy = vi.spyOn(scene, "querySelectorAll");
    const cursorEl = document.createElement("a-cursor") as GazeReticleEntity;
    cursorEl.sceneEl = scene;
    cursorEl.components = {
      raycaster: {
        intersections: [{ distance: 1.43 }],
        raycaster: { intersectObjects: () => [] },
      },
    };
    scene.appendChild(cursorEl);

    let now = 1000;
    const def = createGazeReticleComponentDefinition({
      nowMs: () => now,
    });
    const instance = Object.create(def) as GazeReticleComponentInstance;
    instance.el = cursorEl;
    instance.data = {
      fuseTimeout: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      accentColor: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
    };
    instance.init();

    const containerSetAttrSpy = vi.spyOn(instance.containerEl!, "setAttribute");

    // First tick with clickable hit distance 1.43 -> updates transform and caches wake query
    instance.tick();
    expect(querySpy).toHaveBeenCalledTimes(1);
    expect(containerSetAttrSpy).toHaveBeenCalledWith("position", "0 0 -1.41");
    expect(containerSetAttrSpy).toHaveBeenCalledWith("scale", "1.41 1.41 1.41");

    containerSetAttrSpy.mockClear();
    now = 1016;
    // Second tick at identical hit distance -> skips position/scale setAttribute and reuses cached wake nodes
    instance.tick();
    expect(querySpy).toHaveBeenCalledTimes(1);
    expect(containerSetAttrSpy).not.toHaveBeenCalledWith(
      "position",
      expect.any(String),
    );
    expect(containerSetAttrSpy).not.toHaveBeenCalledWith(
      "scale",
      expect.any(String),
    );

    instance.remove();
    scene.remove();
  });

  it("syncs raycaster stereo layer during init() and componentchanged rather than mutating layers inside tick()", () => {
    const enableSpy = vi.fn();
    const cursorEl = document.createElement("a-cursor") as GazeReticleEntity;
    cursorEl.components = {
      raycaster: {
        intersections: [],
        raycaster: {
          layers: { enable: enableSpy },
          intersectObjects: () => [],
        },
      },
    };

    const def = createGazeReticleComponentDefinition({
      nowMs: () => 1000,
    });
    const instance = Object.create(def) as GazeReticleComponentInstance;
    instance.el = cursorEl;
    instance.data = {
      fuseTimeout: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      accentColor: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
    };

    instance.init();
    expect(enableSpy).toHaveBeenCalledTimes(1);

    enableSpy.mockClear();
    for (let i = 0; i < 10; i += 1) {
      instance.tick();
    }
    expect(enableSpy).not.toHaveBeenCalled();

    cursorEl.dispatchEvent(
      new CustomEvent("componentchanged", { detail: { name: "raycaster" } }),
    );
    expect(enableSpy).toHaveBeenCalledTimes(1);

    instance.remove();
  });
});
