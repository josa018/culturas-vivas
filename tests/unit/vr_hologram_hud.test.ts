import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  DEFAULT_ROOM_ID,
  InspectionState,
  ROOM_DEFINITIONS,
  ROOM_PORTAL_ACCENTS,
  VR_HUD_ANIMATION_DURATION_MS,
  VR_HUD_DICTIONARY,
  VR_HUD_ELEMENT_IDS,
  VR_HUD_GEOMETRY,
} from "../../src/experience/constants";
import {
  renderFajaBorderPattern,
  renderHudIconGlyph,
  type FajaCanvasContextLike,
} from "../../src/experience/faja-pattern-renderer";
import { RoomId } from "../../src/experience/types";
import {
  VR_HUD_RETURN_LOBBY_EVENT,
  calculateHudWorldTransform,
  computeCurvedHudStripTransform,
  createVrHologramHudComponentDefinition,
  ensureVrHologramHud,
  readCameraPoseFromScene,
  registerVrHologramHudComponent,
  type VrHologramHudComponentInstance,
  type VrHologramHudEntity,
} from "../../src/experience/components/vr-hologram-hud";
import {
  VR_TAP_HUD_TOGGLE_EVENT,
  VR_TAP_OUTSIDE_HUD_EVENT,
  computeDragDistancePx,
  createVrTapTriggerComponentDefinition,
  ensureVrTapTrigger,
  evaluateCursorTap,
  registerVrTapTriggerComponent,
  type AFrameCursorElement,
  type VrTapTriggerComponentInstance,
  type VrTapTriggerEntity,
} from "../../src/experience/components/vr-tap-trigger";
import {
  getSharedInspectionController,
  setSharedInspectionController,
} from "../../src/experience/components/inspectable";
import { ExhibitRoomBuilder } from "../../src/experience/room-builder";
import { ExperienceScreenView } from "../../src/screens/screen-experience";
import {
  NavigationAction,
  NavigationStateMachine,
  ScreenId,
  SessionStore,
  ViewMode,
  type StorageAdapter,
} from "../../src/navigation/index";

function createMockHudInstance(
  el: VrHologramHudEntity,
): VrHologramHudComponentInstance {
  const def = createVrHologramHudComponentDefinition();
  const instance: VrHologramHudComponentInstance = {
    el,
    isOpen: false,
    enabled: true,
    callbacks: {},
    init: function (this: VrHologramHudComponentInstance) {
      def.init.call(this);
    },
    setCallbacks: function (
      this: VrHologramHudComponentInstance,
      callbacks,
    ) {
      def.setCallbacks.call(this, callbacks);
    },
    setEnabled: function (
      this: VrHologramHudComponentInstance,
      enabled: boolean,
    ) {
      def.setEnabled.call(this, enabled);
    },
    summon: function (this: VrHologramHudComponentInstance, pose) {
      def.summon.call(this, pose);
    },
    dismiss: function (this: VrHologramHudComponentInstance) {
      def.dismiss.call(this);
    },
    remove: function (this: VrHologramHudComponentInstance) {
      def.remove.call(this);
    },
  };
  return instance;
}

function createMockTapTriggerInstance(
  el: VrTapTriggerEntity,
): VrTapTriggerComponentInstance {
  const def = createVrTapTriggerComponentDefinition();
  const instance: VrTapTriggerComponentInstance = {
    el,
    hudToggleEnabled: true,
    isTransitionIdle: true,
    downEl: null,
    downPoint: null,
    lastActivationTimestampMs: -Infinity,
    cursorEl: null,
    cursorDownHandler: null,
    cursorUpHandler: null,
    cursorClickHandler: null,
    init: function (this: VrTapTriggerComponentInstance) {
      def.init.call(this);
    },
    update: function (this: VrTapTriggerComponentInstance) {
      def.update.call(this);
    },
    setHudToggleEnabled: function (
      this: VrTapTriggerComponentInstance,
      enabled: boolean,
    ) {
      def.setHudToggleEnabled.call(this, enabled);
    },
    setTransitionIdle: function (
      this: VrTapTriggerComponentInstance,
      isIdle: boolean,
    ) {
      def.setTransitionIdle.call(this, isIdle);
    },
    handleCursorDown: function (
      this: VrTapTriggerComponentInstance,
      evt: Event,
    ) {
      def.handleCursorDown.call(this, evt);
    },
    handleCursorUp: function (
      this: VrTapTriggerComponentInstance,
      evt: Event,
      nowMs?: number,
    ) {
      return def.handleCursorUp.call(this, evt, nowMs);
    },
    attachCursorListeners: function (
      this: VrTapTriggerComponentInstance,
      cursorEl: AFrameCursorElement | null,
    ) {
      def.attachCursorListeners.call(this, cursorEl);
    },
    detachCursorListeners: function (this: VrTapTriggerComponentInstance) {
      def.detachCursorListeners.call(this);
    },
    remove: function (this: VrTapTriggerComponentInstance) {
      def.remove.call(this);
    },
  };
  return instance;
}

describe("VR Hologram HUD Component", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.useRealTimers();
    const resetScene = document.createElement("a-scene");
    ExhibitRoomBuilder.mountRoom(resetScene, RoomId.LOBBY);
    setSharedInspectionController(null);
    delete (globalThis as unknown as { AFRAME?: unknown }).AFRAME;
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("registers cv-vr-hologram-hud and creates idempotent scene-root HUD entity", () => {
    const registered: Record<string, unknown> = {};
    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {
      registerComponent: (name: string, def: unknown) => {
        registered[name] = def;
      },
    };

    registerVrHologramHudComponent();
    expect(registered["cv-vr-hologram-hud"]).toBeDefined();

    const scene = document.createElement("a-scene");
    const hud1 = ensureVrHologramHud(scene);
    const hud2 = ensureVrHologramHud(scene);

    expect(hud1).toBe(hud2);
    expect(hud1.getAttribute("id")).toBe(VR_HUD_ELEMENT_IDS.HUD_ROOT);
    expect(hud1.getAttribute("visible")).toBe("false");
  });

  it("computes world-space transform 1.55m ahead of gaze azimuth and -0.10m elevation", () => {
    const forward = calculateHudWorldTransform({
      position: { x: 0, y: 1.6, z: 0 },
      yawRad: 0,
    });
    expect(forward.position.x).toBeCloseTo(0, 3);
    expect(forward.position.y).toBeCloseTo(1.5, 3);
    expect(forward.position.z).toBeCloseTo(-1.55, 3);
    expect(forward.rotationDeg.y).toBeCloseTo(0, 3);

    const left = calculateHudWorldTransform({
      position: { x: 0, y: 1.6, z: 0 },
      yawRad: Math.PI / 2,
    });
    expect(left.position.x).toBeCloseTo(-1.55, 3);
    expect(left.position.z).toBeCloseTo(0, 3);
    expect(left.rotationDeg.y).toBeCloseTo(90, 2);
  });

  it("readCameraPoseFromScene extracts camera object3D pose including rig elevation or returns 1.65m fallback", () => {
    expect(readCameraPoseFromScene(null)).toEqual({
      position: { x: 0, y: 1.65, z: 0 },
      yawRad: 0,
    });

    const scene = document.createElement("a-scene");
    const rig = document.createElement("a-entity");
    rig.setAttribute("id", "cv-camera-rig");
    rig.setAttribute("position", "0 1.65 0");
    const camera = document.createElement("a-camera") as HTMLElement & {
      object3D?: { position: { x: number; y: number; z: number }; rotation: { y: number } };
    };
    camera.object3D = { position: { x: 1.2, y: 0.05, z: -0.5 }, rotation: { y: 0.75 } };
    rig.appendChild(camera);
    scene.appendChild(rig);

    expect(readCameraPoseFromScene(scene)).toEqual({
      position: { x: 1.2, y: 1.7, z: -0.5 },
      yawRad: 0.75,
    });

    // Summing #cv-camera-rig Y-rotation (via object3D or rotation attribute fallback) + child camera yaw
    (rig as HTMLElement & { object3D?: { rotation: { y: number } } }).object3D = {
      rotation: { y: Math.PI },
    };
    camera.object3D = { position: { x: 0, y: 0, z: 0 }, rotation: { y: 0.2 } };
    const rotatedPose = readCameraPoseFromScene(scene);
    expect(rotatedPose.yawRad).toBeCloseTo(Math.PI + 0.2, 5);

    const hudEl = document.createElement("a-entity") as VrHologramHudEntity;
    const hudInstance = createMockHudInstance(hudEl);
    hudInstance.init();
    hudInstance.summon(rotatedPose);
    const [, , hudZ] = (hudEl.getAttribute("position") ?? "0 0 0")
      .split(/\s+/)
      .map(Number);
    // Facing ~180 deg (+Z) must anchor the HUD in +Z ahead of gaze, not at -Z behind visitor
    expect(hudZ).toBeGreaterThan(1.0);
  });

  it("readCameraPoseFromScene extracts live WebXR HMD world position and gaze azimuth when xr.isPresenting is true and look-controls zeroes local rotation", () => {
    const xrCamera = {
      getWorldPosition: (out: { x: number; y: number; z: number; set?: (x: number, y: number, z: number) => unknown }) => {
        out.x = 0.2;
        out.y = 1.68;
        out.z = -0.4;
        return out;
      },
      getWorldDirection: (out: { x: number; y: number; z: number; set?: (x: number, y: number, z: number) => unknown }) => {
        // Looking along -X (+90 deg yaw: yawRad = Math.PI / 2)
        out.x = -1;
        out.y = 0;
        out.z = 0;
        return out;
      },
    };

    const scene = document.createElement("a-scene") as HTMLElement & {
      renderer?: { xr?: { isPresenting?: boolean; getCamera?: () => unknown } };
      camera?: unknown;
    };
    scene.renderer = {
      xr: {
        isPresenting: true,
        getCamera: () => xrCamera,
      },
    };

    const rig = document.createElement("a-entity");
    rig.setAttribute("id", "cv-camera-rig");
    const camera = document.createElement("a-camera") as HTMLElement & {
      object3D?: { position: { x: number; y: number; z: number }; rotation: { y: number } };
    };
    // A-Frame look-controls zeroes and freezes local rotation upon entering WebXR
    camera.object3D = { position: { x: 0, y: 0, z: 0 }, rotation: { y: 0 } };
    rig.appendChild(camera);
    scene.appendChild(rig);

    const xrPose = readCameraPoseFromScene(scene);
    expect(xrPose.position).toEqual({ x: 0.2, y: 1.68, z: -0.4 });
    expect(xrPose.yawRad).toBeCloseTo(Math.PI / 2, 3);

    const hudEl = document.createElement("a-entity") as VrHologramHudEntity;
    const hudInstance = createMockHudInstance(hudEl);
    hudInstance.init();
    hudInstance.summon(xrPose);
    const [hudX, hudY, hudZ] = (hudEl.getAttribute("position") ?? "0 0 0")
      .split(/\s+/)
      .map(Number);
    expect(hudX).toBeCloseTo(-1.35, 2);
    expect(hudY).toBeCloseTo(1.58, 2);
    expect(hudZ).toBeCloseTo(-0.4, 2);
  });

  it("summons HUD, aborts active inspection, omits ROOM_CHIP and RETURN_LOBBY_BTN, dismisses, and respects setEnabled(false)", () => {
    const el = document.createElement("a-entity") as VrHologramHudEntity;
    el.object3D = {
      visible: false,
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    };

    const instance = createMockHudInstance(el);
    instance.init();

    expect(el.querySelector(`#${VR_HUD_ELEMENT_IDS.PANEL_BACKDROP}`)?.tagName.toLowerCase()).toBe("a-cylinder");
    expect(el.querySelector("#cv-vr-hud-room-chip")).toBeNull();
    expect(el.querySelector("#cv-vr-hud-return-lobby")).toBeNull();

    const controller = getSharedInspectionController();
    controller.setExhibits(ROOM_DEFINITIONS[RoomId.WIXARIKA].exhibits);
    controller.focus("exhibit-wixarika-artifact");
    expect(controller.getState()).toBe(InspectionState.FOCUSING);

    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    expect(instance.isOpen).toBe(true);
    expect(el.getAttribute("visible")).toBe("true");
    expect(el.getAttribute("position")).toBe("0 1.5 -1.55");
    expect(controller.getState()).toBe(InspectionState.IDLE);

    expect(el.querySelector("#cv-vr-hud-room-chip")).toBeNull();
    expect(el.querySelector("#cv-vr-hud-return-lobby")).toBeNull();

    el.querySelector(`#${VR_HUD_ELEMENT_IDS.DISMISS_BTN}`)?.dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );
    expect(instance.isOpen).toBe(false);
    expect(el.getAttribute("visible")).toBe("false");

    instance.setEnabled(false);
    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    expect(instance.isOpen).toBe(false);
  });

  it("animates HUD dismiss with AFRAME animationcomplete and timeout fallback", () => {
    (globalThis as unknown as { AFRAME: unknown }).AFRAME = {};
    const el = document.createElement("a-entity") as VrHologramHudEntity;
    const instance = createMockHudInstance(el);
    instance.init();

    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    expect(el.getAttribute("animation__hud_in")).toContain("to: 1 1 1");

    instance.dismiss();
    expect(instance.isOpen).toBe(false);
    expect(el.getAttribute("animation__hud_out")).toContain("to: 0.001 0.001 0.001");
    expect(el.getAttribute("visible")).toBe("true");

    vi.advanceTimersByTime(VR_HUD_ANIMATION_DURATION_MS + 30);
    expect(el.getAttribute("visible")).toBe("false");
  });

  it("cancels pending dismissTimer/hud_out listener on rapid re-summon and gates .clickable on HUD controls", () => {
    (globalThis as unknown as { AFRAME: unknown }).AFRAME = {};
    const el = document.createElement("a-entity") as VrHologramHudEntity;
    const instance = createMockHudInstance(el);
    instance.init();

    const interactiveIds = [
      VR_HUD_ELEMENT_IDS.PANEL_BACKDROP,
      VR_HUD_ELEMENT_IDS.SOUND_TOGGLE_BTN,
      VR_HUD_ELEMENT_IDS.DISMISS_BTN,
    ];
    for (const id of interactiveIds) {
      expect(el.querySelector(`#${id}`)?.classList.contains("clickable")).toBe(
        false,
      );
    }

    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    for (const id of interactiveIds) {
      expect(el.querySelector(`#${id}`)?.classList.contains("clickable")).toBe(
        true,
      );
    }

    // Dismiss at t = 0ms -> controls immediately drop .clickable
    instance.dismiss();
    for (const id of interactiveIds) {
      expect(el.querySelector(`#${id}`)?.classList.contains("clickable")).toBe(
        false,
      );
    }

    // Re-summon at t = 100ms (< 280ms) and advance past dismiss buffer
    vi.advanceTimersByTime(100);
    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    vi.advanceTimersByTime(VR_HUD_ANIMATION_DURATION_MS + 50);
    el.dispatchEvent(new Event("animationcomplete__hud_out"));

    expect(instance.isOpen).toBe(true);
    expect(el.getAttribute("visible")).toBe("true");
    for (const id of interactiveIds) {
      expect(el.querySelector(`#${id}`)?.classList.contains("clickable")).toBe(
        true,
      );
    }

    // Clean up timers on remove()
    instance.dismiss();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    instance.remove();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("automatically dismisses an open HUD when ExhibitInspectionController focuses an exhibit and unsubscribes on remove()", () => {
    const controller = getSharedInspectionController();
    controller.setExhibits(ROOM_DEFINITIONS[RoomId.WIXARIKA].exhibits);

    const el = document.createElement("a-entity") as VrHologramHudEntity;
    const instance = createMockHudInstance(el);
    instance.init();

    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    expect(instance.isOpen).toBe(true);
    expect(
      el.querySelector(`#${VR_HUD_ELEMENT_IDS.PANEL_BACKDROP}`)?.classList.contains("clickable"),
    ).toBe(true);

    // Focusing an exhibit (via gaze-fuse or tap) must auto-dismiss the open HUD
    controller.focus("exhibit-wixarika-artifact");
    expect(instance.isOpen).toBe(false);
    expect(el.getAttribute("visible")).toBe("false");
    expect(
      el.querySelector(`#${VR_HUD_ELEMENT_IDS.PANEL_BACKDROP}`)?.classList.contains("clickable"),
    ).toBe(false);

    // Re-summon, remove(), and verify subsequent focus does not invoke dismiss() on torn-down instance
    controller.abortActiveInspection();
    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    const dismissSpy = vi.spyOn(instance, "dismiss");
    instance.remove();
    controller.focus("exhibit-wixarika-artifact");
    expect(dismissSpy).not.toHaveBeenCalled();
  });

  it("omits return-to-lobby, switch-to-2D, and exit buttons from VR HUD while keeping native exit-vr wired to REQUEST_EXIT", () => {
    const dispatched: NavigationAction[] = [];
    const scene = document.createElement("a-scene");
    const appRoot = document.createElement("div");
    document.body.append(scene, appRoot);

    const screen = new ExperienceScreenView((action) => {
      dispatched.push(action);
    }, ViewMode.VR);
    screen.mount(appRoot);
    screen.show();

    const hudEl = scene.querySelector(`#${VR_HUD_ELEMENT_IDS.HUD_ROOT}`)!;
    expect(hudEl.querySelector("#cv-vr-hud-return-lobby")).toBeNull();
    expect(hudEl.querySelector("#cv-vr-hud-switch-2d")).toBeNull();
    expect(hudEl.querySelector("#cv-vr-hud-exit")).toBeNull();
    expect(hudEl.querySelector('[data-action="return-lobby"]')).toBeNull();
    expect(hudEl.querySelector('[data-action="switch-to-touch"]')).toBeNull();
    expect(hudEl.querySelector('[data-action="request-exit"]')).toBeNull();

    scene.dispatchEvent(new Event("exit-vr"));
    expect(dispatched).toEqual([NavigationAction.REQUEST_EXIT]);

    screen.unmount();
  });
});

describe("VR Tap Trigger Pure Helpers & Component", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as unknown as { AFRAME?: unknown }).AFRAME;
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("computeDragDistancePx computes Euclidean distance or 0 when coordinates are missing", () => {
    expect(computeDragDistancePx({ x: 100, y: 100 }, { x: 103, y: 104 })).toBeCloseTo(5, 3);
    expect(computeDragDistancePx(null, { x: 10, y: 10 })).toBe(0);
    expect(computeDragDistancePx({ x: 10, y: 10 }, null)).toBe(0);
  });

  const dummyTarget = document.createElement("a-entity");
  it.each([
    {
      label: "matching clickable target",
      input: {
        downEl: dummyTarget,
        upEl: dummyTarget,
        dragDistancePx: 2,
        elapsedSinceLastTapMs: 500,
        hudToggleEnabled: true,
        isTransitionIdle: true,
      },
      expected: "ACTIVATE_ENTITY",
    },
    {
      label: "empty space in VR mode when idle (HUD toggle moved to physical pedestal)",
      input: {
        downEl: null,
        upEl: null,
        dragDistancePx: 0,
        elapsedSinceLastTapMs: 500,
        hudToggleEnabled: true,
        isTransitionIdle: true,
      },
      expected: "IGNORE",
    },
    {
      label: "drag exceeding 12px threshold",
      input: {
        downEl: null,
        upEl: null,
        dragDistancePx: 20,
        elapsedSinceLastTapMs: 500,
        hudToggleEnabled: true,
        isTransitionIdle: true,
      },
      expected: "IGNORE",
    },
    {
      label: "tap inside 350ms debounce window",
      input: {
        downEl: null,
        upEl: null,
        dragDistancePx: 0,
        elapsedSinceLastTapMs: 100,
        hudToggleEnabled: true,
        isTransitionIdle: true,
      },
      expected: "IGNORE",
    },
    {
      label: "empty space when HUD toggle disabled (2D mode)",
      input: {
        downEl: null,
        upEl: null,
        dragDistancePx: 0,
        elapsedSinceLastTapMs: 500,
        hudToggleEnabled: false,
        isTransitionIdle: true,
      },
      expected: "IGNORE",
    },
    {
      label: "empty space while room transition is active",
      input: {
        downEl: null,
        upEl: null,
        dragDistancePx: 0,
        elapsedSinceLastTapMs: 500,
        hudToggleEnabled: true,
        isTransitionIdle: false,
      },
      expected: "IGNORE",
    },
  ])("evaluateCursorTap returns $expected for $label", ({ input, expected }) => {
    expect(evaluateCursorTap(input)).toBe(expected);
  });

  function setupTapScene(cursorData: { fuse: boolean; rayOrigin: string } = { fuse: true, rayOrigin: "entity" }) {
    const scene = document.createElement("a-scene");
    const camera = document.createElement("a-camera");
    const cursor = document.createElement("a-cursor") as AFrameCursorElement;
    const target = document.createElement("a-entity");
    const removedStates: string[] = [];
    let fuseFired = false;
    const pendingFuse = setTimeout(() => {
      fuseFired = true;
    }, 50);

    cursor.removeState = (state: string) => {
      removedStates.push(state);
    };
    cursor.components = {
      cursor: {
        fuseTimeout: pendingFuse,
        intersectedEl: target,
        data: cursorData,
      },
    };

    camera.appendChild(cursor);
    scene.append(camera, target);
    document.body.appendChild(scene);

    const triggerEl = ensureVrTapTrigger(scene) as VrTapTriggerEntity;
    const tapTrigger = createMockTapTriggerInstance(triggerEl);
    tapTrigger.init();

    return {
      scene,
      cursor,
      target,
      triggerEl,
      tapTrigger,
      removedStates,
      didFuseFire: () => fuseFired,
    };
  }

  it("registers cv-vr-tap-trigger and ensures idempotent entity", () => {
    const registered: Record<string, unknown> = {};
    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {
      registerComponent: (name: string, def: unknown) => {
        registered[name] = def;
      },
    };
    registerVrTapTriggerComponent();
    expect(registered["cv-vr-tap-trigger"]).toBeDefined();

    const scene = document.createElement("a-scene");
    const t1 = ensureVrTapTrigger(scene);
    const t2 = ensureVrTapTrigger(scene);
    expect(t1).toBe(t2);
  });

  it("tap on .clickable cancels fuseTimeout, clears cursor-fusing state, and dispatches click", () => {
    const { cursor, target, removedStates, didFuseFire } = setupTapScene();
    let clickCount = 0;
    target.addEventListener("click", () => {
      clickCount++;
    });

    vi.spyOn(Date, "now").mockReturnValue(1000);
    cursor.dispatchEvent(
      new CustomEvent("mousedown", {
        detail: { intersectedEl: target, mouseEvent: { clientX: 50, clientY: 50 } },
      }),
    );
    cursor.dispatchEvent(
      new CustomEvent("mouseup", {
        detail: { intersectedEl: target, mouseEvent: { clientX: 52, clientY: 51 } },
      }),
    );

    expect(clickCount).toBe(1);
    expect(removedStates).toContain("cursor-fusing");
    expect(cursor.components?.cursor?.fuseTimeout).toBeUndefined();
    vi.advanceTimersByTime(100);
    expect(didFuseFire()).toBe(false);
  });

  it("does not emit duplicate synthetic click when cursor handles click natively (fuse=false / rayOrigin=mouse)", () => {
    const { cursor, target } = setupTapScene({ fuse: false, rayOrigin: "mouse" });
    let clickCount = 0;
    target.addEventListener("click", () => {
      clickCount++;
    });

    vi.spyOn(Date, "now").mockReturnValue(1000);
    cursor.dispatchEvent(new CustomEvent("mousedown", { detail: { intersectedEl: target } }));
    cursor.dispatchEvent(new CustomEvent("mouseup", { detail: { intersectedEl: target } }));

    expect(clickCount).toBe(0);
  });

  it("suppresses empty-space HUD toggle, enforces debounce/drag thresholds, and detaches listeners on remove()", () => {
    const { scene, cursor, target, tapTrigger } = setupTapScene();
    let hudToggleCount = 0;
    scene.addEventListener(VR_TAP_HUD_TOGGLE_EVENT, () => {
      hudToggleCount++;
    });

    // Empty-space tap in VR does NOT toggle HUD anymore
    vi.spyOn(Date, "now").mockReturnValue(1000);
    cursor.dispatchEvent(
      new CustomEvent("mousedown", {
        detail: { intersectedEl: null, touchEvent: { touches: [{ clientX: 100, clientY: 100 }] } },
      }),
    );
    cursor.dispatchEvent(
      new CustomEvent("mouseup", {
        detail: { intersectedEl: null, touchEvent: { changedTouches: [{ clientX: 103, clientY: 104 }] } },
      }),
    );
    expect(hudToggleCount).toBe(0);

    // Debounce (< 350ms) ignored even on clickable target
    let targetClicks = 0;
    target.addEventListener("click", () => {
      targetClicks++;
    });
    vi.spyOn(Date, "now").mockReturnValue(1500);
    cursor.dispatchEvent(new CustomEvent("mousedown", { detail: { intersectedEl: target } }));
    cursor.dispatchEvent(new CustomEvent("mouseup", { detail: { intersectedEl: target } }));
    expect(targetClicks).toBe(1);

    vi.spyOn(Date, "now").mockReturnValue(1600);
    cursor.dispatchEvent(new CustomEvent("mousedown", { detail: { intersectedEl: target } }));
    cursor.dispatchEvent(new CustomEvent("mouseup", { detail: { intersectedEl: target } }));
    expect(targetClicks).toBe(1);

    // Drag (> 12px) ignored
    vi.spyOn(Date, "now").mockReturnValue(2000);
    cursor.dispatchEvent(
      new CustomEvent("mousedown", {
        detail: { intersectedEl: target, touchEvent: { touches: [{ clientX: 100, clientY: 100 }] } },
      }),
    );
    cursor.dispatchEvent(
      new CustomEvent("mouseup", {
        detail: { intersectedEl: target, touchEvent: { changedTouches: [{ clientX: 140, clientY: 100 }] } },
      }),
    );
    expect(targetClicks).toBe(1);

    // remove() detaches cursor listeners completely
    tapTrigger.remove();
    vi.spyOn(Date, "now").mockReturnValue(3000);
    cursor.dispatchEvent(new CustomEvent("mousedown", { detail: { intersectedEl: target } }));
    cursor.dispatchEvent(new CustomEvent("mouseup", { detail: { intersectedEl: target } }));
    expect(targetClicks).toBe(1);
    expect(hudToggleCount).toBe(0);
  });

  it("emits cv-stand-media-wake when tapping dimmed stand media in VR without toggling VR HUD", () => {
    const { scene, cursor } = setupTapScene();
    const stand = document.createElement("a-entity");
    stand.setAttribute("data-controls-dimmed", "true");
    const mediaPlane = document.createElement("a-plane") as HTMLElement & {
      object3D?: { el?: Element };
    };
    mediaPlane.setAttribute("data-stand-media-wake", "true");
    mediaPlane.object3D = { el: mediaPlane };
    stand.appendChild(mediaPlane);
    scene.appendChild(stand);

    let raycastHits: Array<{ object?: unknown }> = [{ object: mediaPlane.object3D }];
    (
      cursor as unknown as {
        components?: {
          raycaster?: {
            raycaster?: {
              intersectObjects: (objs: unknown[], recursive?: boolean) => Array<{ object?: unknown }>;
            };
          };
        };
      }
    ).components!.raycaster = {
      raycaster: {
        intersectObjects: () => raycastHits,
      },
    };

    let mediaWakeCount = 0;
    let hudToggleCount = 0;
    stand.addEventListener("cv-stand-media-wake", () => {
      mediaWakeCount++;
    });
    scene.addEventListener(VR_TAP_HUD_TOGGLE_EVENT, () => {
      hudToggleCount++;
    });

    // Tapping empty-space cursor over dimmed media wakes stand controls without toggling HUD
    vi.spyOn(Date, "now").mockReturnValue(1000);
    cursor.dispatchEvent(new CustomEvent("mousedown", { detail: { intersectedEl: null } }));
    cursor.dispatchEvent(new CustomEvent("mouseup", { detail: { intersectedEl: null } }));
    expect(mediaWakeCount).toBe(1);
    expect(hudToggleCount).toBe(0);

    // Once controls are awake (data-controls-dimmed="false"), empty-space tap still does NOT toggle HUD
    stand.setAttribute("data-controls-dimmed", "false");
    vi.spyOn(Date, "now").mockReturnValue(1500);
    cursor.dispatchEvent(new CustomEvent("mousedown", { detail: { intersectedEl: null } }));
    cursor.dispatchEvent(new CustomEvent("mouseup", { detail: { intersectedEl: null } }));
    expect(mediaWakeCount).toBe(1);
    expect(hudToggleCount).toBe(0);

    // Miss raycast also emits zero VR_TAP_HUD_TOGGLE_EVENT
    stand.setAttribute("data-controls-dimmed", "true");
    raycastHits = [];
    vi.spyOn(Date, "now").mockReturnValue(2000);
    cursor.dispatchEvent(new CustomEvent("mousedown", { detail: { intersectedEl: null } }));
    cursor.dispatchEvent(new CustomEvent("mouseup", { detail: { intersectedEl: null } }));
    expect(hudToggleCount).toBe(0);
  });

  it("records gaze-fuse cursor click timestamp to debounce immediate follow-up tap and detaches click listener on remove()", () => {
    const { scene, cursor, target, tapTrigger } = setupTapScene();
    let targetClicks = 0;
    let hudToggleCount = 0;
    target.addEventListener("click", () => {
      targetClicks++;
    });
    scene.addEventListener(VR_TAP_HUD_TOGGLE_EVENT, () => {
      hudToggleCount++;
    });

    // Gaze-fuse click fires on cursor at t0 = 1000
    vi.spyOn(Date, "now").mockReturnValue(1000);
    cursor.dispatchEvent(new CustomEvent("click", { detail: { intersectedEl: target } }));
    expect(tapTrigger.lastActivationTimestampMs).toBe(1000);

    // Follow-up tap within 350ms (at t = 1120) must be suppressed as IGNORE
    vi.spyOn(Date, "now").mockReturnValue(1120);
    cursor.dispatchEvent(new CustomEvent("mousedown", { detail: { intersectedEl: target } }));
    cursor.dispatchEvent(new CustomEvent("mouseup", { detail: { intersectedEl: target } }));
    expect(targetClicks).toBe(0);
    expect(hudToggleCount).toBe(0);

    // Tap after debounce window (>= 350ms) succeeds
    vi.spyOn(Date, "now").mockReturnValue(1400);
    cursor.dispatchEvent(new CustomEvent("mousedown", { detail: { intersectedEl: target } }));
    cursor.dispatchEvent(new CustomEvent("mouseup", { detail: { intersectedEl: target } }));
    expect(targetClicks).toBe(1);

    // remove() detaches click listener so cursor clicks no longer mutate lastActivationTimestampMs
    tapTrigger.remove();
    vi.spyOn(Date, "now").mockReturnValue(5000);
    cursor.dispatchEvent(new CustomEvent("click", { detail: { intersectedEl: target } }));
    expect(tapTrigger.lastActivationTimestampMs).toBe(1400);
  });

  it("synchronizes hudToggleEnabled in update() and ignores stale pointer drag on clickable activation when WebXR is presenting", () => {
    const { scene, cursor, target, tapTrigger } = setupTapScene();
    const xrScene = scene as HTMLElement & {
      renderer?: { xr?: { isPresenting?: boolean } };
    };
    let hudToggleCount = 0;
    let targetClicks = 0;
    scene.addEventListener(VR_TAP_HUD_TOGGLE_EVENT, () => {
      hudToggleCount++;
    });
    target.addEventListener("click", () => {
      targetClicks++;
    });

    // Simulate A-Frame schema attribute toggle via update() lifecycle
    tapTrigger.data = { hudToggleEnabled: false };
    (tapTrigger as VrTapTriggerComponentInstance & { update?: () => void }).update?.();
    expect(tapTrigger.hudToggleEnabled).toBe(false);

    tapTrigger.data = { hudToggleEnabled: true };
    (tapTrigger as VrTapTriggerComponentInstance & { update?: () => void }).update?.();
    expect(tapTrigger.hudToggleEnabled).toBe(true);

    // Simulate WebXR active presentation where reused A-Frame cursor detail carries stale pointer coords
    xrScene.renderer = { xr: { isPresenting: true } };
    vi.spyOn(Date, "now").mockReturnValue(2000);
    cursor.dispatchEvent(
      new CustomEvent("mousedown", {
        detail: { intersectedEl: target, touchEvent: { touches: [{ clientX: 10, clientY: 10 }] } },
      }),
    );
    cursor.dispatchEvent(
      new CustomEvent("mouseup", {
        detail: { intersectedEl: target, touchEvent: { changedTouches: [{ clientX: 180, clientY: 10 }] } },
      }),
    );
    expect(targetClicks).toBe(1);
    expect(hudToggleCount).toBe(0);
  });

  it("synchronizes 2D DOM HUD vs physical pedestal-toggled HUD in ExperienceScreenView across rooms and view modes", async () => {
    const { VR_MENU_PEDESTAL_ACTIVATED_EVENT } = await import(
      "../../src/experience/components/vr-menu-pedestal"
    );
    const { VR_MENU_PEDESTAL_TOKENS } = await import(
      "../../src/experience/constants"
    );
    const scene = document.createElement("a-scene");
    const camera = document.createElement("a-camera");
    const cursor = document.createElement("a-cursor") as AFrameCursorElement;
    cursor.setAttribute("raycaster", "objects: .clickable");
    const sky = document.createElement("a-sky");
    camera.appendChild(cursor);
    scene.append(camera, sky);
    document.body.appendChild(scene);

    const appRoot = document.createElement("div");
    document.body.appendChild(appRoot);

    const dispatched: NavigationAction[] = [];
    const screen = new ExperienceScreenView((action) => {
      dispatched.push(action);
    }, ViewMode.VR);

    screen.mount(appRoot);
    screen.show();

    const topBar = appRoot.querySelector(".cv-hud-topbar") as HTMLElement;
    expect(topBar.classList.contains("cv-hud-topbar--hidden")).toBe(true);

    const hudEl = scene.querySelector(`#${VR_HUD_ELEMENT_IDS.HUD_ROOT}`) as VrHologramHudEntity;
    const tapEl = scene.querySelector(`#${VR_HUD_ELEMENT_IDS.TAP_TRIGGER}`) as VrTapTriggerEntity;
    expect(hudEl.closest(`#${ExhibitRoomBuilder.ROOM_CONTAINER_ID}`)).toBeNull();
    expect(tapEl.closest(`#${ExhibitRoomBuilder.ROOM_CONTAINER_ID}`)).toBeNull();

    const hudInstance = createMockHudInstance(hudEl);
    hudInstance.init();
    const tapInstance = createMockTapTriggerInstance(tapEl);
    tapInstance.init();
    (hudEl as unknown as { components?: Record<string, VrHologramHudComponentInstance> }).components = {
      "cv-vr-hologram-hud": hudInstance,
    };
    (tapEl as unknown as { components?: Record<string, VrTapTriggerComponentInstance> }).components = {
      "cv-vr-tap-trigger": tapInstance,
    };

    // Empty-space tap event does NOT open HUD; physical pedestal event toggles it open & closed
    tapEl.dispatchEvent(new CustomEvent(VR_TAP_HUD_TOGGLE_EVENT, { bubbles: true }));
    expect(hudInstance.isOpen).toBe(false);

    const pedestalBtn = scene.querySelector(
      `#${VR_MENU_PEDESTAL_TOKENS.BUTTON_ID}`,
    ) as HTMLElement;
    expect(pedestalBtn).not.toBeNull();
    expect(pedestalBtn.classList.contains("clickable")).toBe(true);

    pedestalBtn.dispatchEvent(
      new CustomEvent(VR_MENU_PEDESTAL_ACTIVATED_EVENT, { bubbles: true }),
    );
    expect(hudInstance.isOpen).toBe(true);

    pedestalBtn.dispatchEvent(
      new CustomEvent(VR_MENU_PEDESTAL_ACTIVATED_EVENT, { bubbles: true }),
    );
    expect(hudInstance.isOpen).toBe(false);

    pedestalBtn.dispatchEvent(
      new CustomEvent(VR_MENU_PEDESTAL_ACTIVATED_EVENT, { bubbles: true }),
    );
    expect(screen.transitionToRoom(RoomId.WIXARIKA)).toBe(true);
    expect(hudInstance.isOpen).toBe(false);
    expect(tapInstance.isTransitionIdle).toBe(true);
    expect(scene.querySelector(`#${VR_HUD_ELEMENT_IDS.HUD_ROOT}`)).toBe(hudEl);
    expect(appRoot.querySelector(".cv-badge")).toBeNull();
    expect(
      scene.querySelector(`#${VR_MENU_PEDESTAL_TOKENS.CONTAINER_ID}`),
    ).toBeNull();
    expect(
      scene.querySelector(`#${VR_MENU_PEDESTAL_TOKENS.BUTTON_ID}`),
    ).toBeNull();

    // Returning to LOBBY restores the physical pedestal; 2D mode hides it without .clickable
    expect(screen.transitionToRoom(RoomId.LOBBY)).toBe(true);
    expect(
      scene.querySelector(`#${VR_MENU_PEDESTAL_TOKENS.BUTTON_ID}`)?.classList.contains("clickable"),
    ).toBe(true);

    scene.dispatchEvent(new Event("exit-vr"));
    expect(dispatched).toEqual([NavigationAction.REQUEST_EXIT]);

    screen.setViewMode(ViewMode.TOUCH_2D);
    screen.show();
    expect(topBar.classList.contains("cv-hud-topbar--hidden")).toBe(false);
    expect(tapInstance.hudToggleEnabled).toBe(false);
    expect(hudInstance.enabled).toBe(false);
    expect(
      scene.querySelector(`#${VR_MENU_PEDESTAL_TOKENS.CONTAINER_ID}`)?.getAttribute("visible"),
    ).toBe("false");
    expect(
      scene.querySelector(`#${VR_MENU_PEDESTAL_TOKENS.BUTTON_ID}`)?.classList.contains("clickable"),
    ).toBe(false);

    screen.unmount();
  });

  it("synchronizes cv-gaze-reticle, a-cursor raycaster, cv-vr-tap-trigger, and cv-touch-raycaster across VR and 2D view modes", () => {
    const scene = document.createElement("a-scene");
    const camera = document.createElement("a-camera");
    const cursor = document.createElement("a-cursor") as AFrameCursorElement;
    cursor.setAttribute("raycaster", "objects: .clickable");
    cursor.setAttribute("fuse", "true");
    const reticleSetViewModeSpy = vi.fn();
    (cursor as unknown as {
      components?: Record<string, unknown>;
    }).components = {
      cursor: { data: { fuse: true, rayOrigin: "entity" } },
      "cv-gaze-reticle": { setViewMode: reticleSetViewModeSpy },
    };
    const sky = document.createElement("a-sky");
    camera.appendChild(cursor);
    scene.append(camera, sky);
    document.body.appendChild(scene);

    const appRoot = document.createElement("div");
    document.body.appendChild(appRoot);

    const screen = new ExperienceScreenView(() => {}, ViewMode.VR);
    screen.mount(appRoot);
    screen.show();

    const touchEl = scene.querySelector("#cv-touch-raycaster");
    expect(touchEl).not.toBeNull();
    expect(touchEl?.getAttribute("cv-touch-raycaster")).toBe("enabled: false");
    expect(cursor.getAttribute("raycaster")).toBe("objects: .clickable");
    expect(reticleSetViewModeSpy).toHaveBeenCalledWith(ViewMode.VR);

    const touchSetEnabledSpy = vi.fn();
    (touchEl as unknown as {
      components?: Record<string, { setEnabled?: (enabled: boolean) => void }>;
    }).components = {
      "cv-touch-raycaster": { setEnabled: touchSetEnabledSpy },
    };

    screen.setViewMode(ViewMode.TOUCH_2D);
    expect(cursor.getAttribute("raycaster")).toBe("objects: none");
    expect(cursor.getAttribute("fuse")).toBe("false");
    expect(reticleSetViewModeSpy).toHaveBeenLastCalledWith(ViewMode.TOUCH_2D);
    expect(touchEl?.getAttribute("cv-touch-raycaster")).toBe("enabled: true");
    expect(touchSetEnabledSpy).toHaveBeenCalledWith(true);
    expect(
      scene.querySelector("#cv-vr-tap-trigger")?.getAttribute("cv-vr-tap-trigger"),
    ).toContain("hudToggleEnabled: false");

    screen.setViewMode(ViewMode.VR);
    expect(cursor.getAttribute("raycaster")).toBe("objects: .clickable");
    expect(cursor.getAttribute("fuse")).toBe("true");
    expect(reticleSetViewModeSpy).toHaveBeenLastCalledWith(ViewMode.VR);
    expect(touchSetEnabledSpy).toHaveBeenLastCalledWith(false);

    screen.unmount();
  });

  it("dismisses open 3D HUD when tapping a .clickable target outside HUD_ROOT, while keeping HUD open when tapping PANEL_BACKDROP", () => {
    const scene = document.createElement("a-scene");
    const camera = document.createElement("a-camera");
    const cursor = document.createElement("a-cursor") as AFrameCursorElement;
    cursor.setAttribute("raycaster", "objects: .clickable");
    cursor.components = {
      cursor: {
        data: { fuse: true, rayOrigin: "entity" },
      },
    };
    const sky = document.createElement("a-sky");
    const externalTarget = document.createElement("a-entity");
    externalTarget.setAttribute("class", "clickable");
    camera.appendChild(cursor);
    scene.append(camera, sky, externalTarget);
    document.body.appendChild(scene);

    const appRoot = document.createElement("div");
    document.body.appendChild(appRoot);

    const screen = new ExperienceScreenView(() => {}, ViewMode.VR);
    screen.mount(appRoot);
    screen.show();

    const hudEl = scene.querySelector(`#${VR_HUD_ELEMENT_IDS.HUD_ROOT}`) as VrHologramHudEntity;
    const tapEl = scene.querySelector(`#${VR_HUD_ELEMENT_IDS.TAP_TRIGGER}`) as VrTapTriggerEntity;
    const hudInstance = createMockHudInstance(hudEl);
    hudInstance.init();
    const tapInstance = createMockTapTriggerInstance(tapEl);
    tapInstance.init();
    (hudEl as unknown as { components?: Record<string, VrHologramHudComponentInstance> }).components = {
      "cv-vr-hologram-hud": hudInstance,
    };
    (tapEl as unknown as { components?: Record<string, VrTapTriggerComponentInstance> }).components = {
      "cv-vr-tap-trigger": tapInstance,
    };

    let outsideHudEvents = 0;
    scene.addEventListener(VR_TAP_OUTSIDE_HUD_EVENT, () => {
      outsideHudEvents++;
    });

    // Summon HUD
    hudInstance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    expect(hudInstance.isOpen).toBe(true);

    // Tapping PANEL_BACKDROP inside HUD_ROOT must NOT emit outside-HUD dismiss or close HUD
    const backdropEl = hudEl.querySelector(`#${VR_HUD_ELEMENT_IDS.PANEL_BACKDROP}`) as Element;
    vi.spyOn(Date, "now").mockReturnValue(1000);
    cursor.dispatchEvent(new CustomEvent("mousedown", { detail: { intersectedEl: backdropEl } }));
    cursor.dispatchEvent(new CustomEvent("mouseup", { detail: { intersectedEl: backdropEl } }));
    expect(outsideHudEvents).toBe(0);
    expect(hudInstance.isOpen).toBe(true);

    // Tapping external .clickable target outside HUD_ROOT must emit event, deliver click, and dismiss HUD
    let externalClicks = 0;
    externalTarget.addEventListener("click", () => {
      externalClicks++;
    });
    vi.spyOn(Date, "now").mockReturnValue(2000);
    cursor.dispatchEvent(new CustomEvent("mousedown", { detail: { intersectedEl: externalTarget } }));
    cursor.dispatchEvent(new CustomEvent("mouseup", { detail: { intersectedEl: externalTarget } }));

    expect(externalClicks).toBe(1);
    expect(outsideHudEvents).toBe(1);
    expect(hudInstance.isOpen).toBe(false);

    screen.unmount();
  });

  it("uses cv-canvas-text with 1:1 canvas-to-plane aspect parity and zero ASCII a-text across all HUD labels", () => {
    const el = document.createElement("a-entity") as VrHologramHudEntity;
    const instance = createMockHudInstance(el);
    instance.init();

    const textPlanes = Array.from(el.querySelectorAll("[cv-canvas-text]"));
    expect(textPlanes.length).toBeGreaterThanOrEqual(8);
    expect(el.querySelector("a-text")).toBeNull();
    expect(el.querySelector("#cv-vr-hud-room-chip")).toBeNull();

    for (const plane of textPlanes) {
      const planeW = Number(plane.getAttribute("width"));
      const planeH = Number(plane.getAttribute("height"));
      const attr = plane.getAttribute("cv-canvas-text") ?? "";
      const cwMatch = /canvasWidth:\s*(\d+)/.exec(attr);
      const chMatch = /canvasHeight:\s*(\d+)/.exec(attr);
      expect(cwMatch).not.toBeNull();
      expect(chMatch).not.toBeNull();
      const canvasW = Number(cwMatch![1]);
      const canvasH = Number(chMatch![1]);
      expect(canvasH).toBeGreaterThanOrEqual(128);
      const planeRatio = planeW / planeH;
      const canvasRatio = canvasW / canvasH;
      expect(Math.abs(canvasRatio - planeRatio) / planeRatio).toBeLessThanOrEqual(0.01);
    }

    const dismissLabel = el.querySelector(
      `#${VR_HUD_ELEMENT_IDS.DISMISS_BTN} [cv-canvas-text]`,
    );
    expect(dismissLabel?.getAttribute("value")).toBe(
      VR_HUD_DICTIONARY.DISMISS_LABEL,
    );
  });

  it("renders procedural faja borders, icon glyphs, non-clipping curved HUD trim, 3D depth buttons, and vertical rise animation", () => {
    const fillRectCalls: Array<[number, number, number, number]> = [];
    const mockCtx: FajaCanvasContextLike = {
      fillStyle: "#000000",
      strokeStyle: "#ffffff",
      lineWidth: 1,
      clearRect: vi.fn(),
      fillRect: vi.fn((x, y, w, h) => fillRectCalls.push([x, y, w, h])),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
    };

    renderFajaBorderPattern(mockCtx, 512, 32);
    expect(fillRectCalls.length).toBeGreaterThan(0);
    expect(mockCtx.beginPath).toHaveBeenCalled();

    renderHudIconGlyph(mockCtx, "touch", "#008F85", 64);
    renderHudIconGlyph(mockCtx, "lobby", "#D99B26", 64);
    renderHudIconGlyph(mockCtx, "exit", "#B83A2C", 64);
    renderHudIconGlyph(mockCtx, "sound_on", "#D99B26", 64);
    renderHudIconGlyph(mockCtx, "sound_off", "#D99B26", 64);
    expect(mockCtx.arc).toHaveBeenCalled();
    expect(mockCtx.stroke).toHaveBeenCalled();

    (globalThis as unknown as { AFRAME: unknown }).AFRAME = {};
    const el = document.createElement("a-entity") as VrHologramHudEntity;
    const instance = createMockHudInstance(el);
    instance.init();

    expect(computeCurvedHudStripTransform(2.4, 0.01, 32)).toEqual({
      radius: 2.39,
      thetaStart: 164,
      thetaLength: 32,
      centerZ: 2.4,
    });

    const fajaTrims = Array.from(el.querySelectorAll(".cv-hud-faja-trim"));
    const sideRails = Array.from(el.querySelectorAll(".cv-hud-side-rail"));
    expect(fajaTrims).toHaveLength(2);
    expect(sideRails).toHaveLength(2);
    for (const strip of [...fajaTrims, ...sideRails]) {
      expect(strip.tagName.toLowerCase()).toBe("a-cylinder");
      expect(strip.getAttribute("radius")).toBe("2.39");
      expect(strip.getAttribute("open-ended")).toBe("true");
    }

    expect(el.querySelector("#cv-vr-hud-eyebrow")).toBeNull();
    expect(el.querySelector("#cv-vr-hud-room-chip")).toBeNull();
    expect(el.querySelector("#cv-vr-hud-return-lobby")).toBeNull();

    for (const id of [VR_HUD_ELEMENT_IDS.SOUND_TOGGLE_BTN]) {
      const btn = el.querySelector(`#${id}`);
      expect(btn?.getAttribute("geometry")).toContain("primitive: box");
      expect(btn?.getAttribute("geometry")).toContain(
        `depth: ${VR_HUD_GEOMETRY.BUTTON_DEPTH_M}`,
      );
      expect(btn?.getAttribute("material")).toContain("shader: lambert");
      expect(btn?.hasAttribute("cv-interactive-feedback")).toBe(true);
      expect(btn?.querySelector("[cv-canvas-text]")?.getAttribute("material")).toContain(
        "shader: flat",
      );
    }
    expect(
      el.querySelector(`#${VR_HUD_ELEMENT_IDS.SOUND_TOGGLE_BTN} .cv-hud-btn-icon`),
    ).toBeNull();
    expect(
      el.querySelector(
        `#${VR_HUD_ELEMENT_IDS.PERFORMANCE_TOGGLE_BTN} .cv-hud-btn-icon`,
      ),
    ).toBeNull();

    const dismissBtn = el.querySelector(`#${VR_HUD_ELEMENT_IDS.DISMISS_BTN}`);
    expect(dismissBtn?.getAttribute("geometry")).toContain("segments: 48");
    expect(dismissBtn?.hasAttribute("cv-interactive-feedback")).toBe(true);
    expect(
      dismissBtn?.querySelector("[cv-canvas-text]")?.getAttribute("cv-canvas-text"),
    ).toContain("fontSizePx: 88");

    expect(VR_HUD_GEOMETRY.PANEL_HEIGHT_M).toBe(1.04);
    expect(
      el.querySelector(`#${VR_HUD_ELEMENT_IDS.PANEL_BACKDROP}`)?.getAttribute("height"),
    ).toBe("1.04");

    // Combined scale + 0.05m vertical rise on summon and sink on dismiss
    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    expect(el.getAttribute("animation__hud_in")).toContain("to: 1 1 1");
    expect(el.getAttribute("animation__hud_rise")).toContain("from: 0 1.45 -1.55");
    expect(el.getAttribute("animation__hud_rise")).toContain("to: 0 1.5 -1.55");

    instance.dismiss();
    expect(el.getAttribute("animation__hud_out")).toContain(
      "to: 0.001 0.001 0.001",
    );
    expect(el.getAttribute("animation__hud_sink")).toContain("to: 0 1.45 -1.55");

    instance.remove();
  });

  it("renders SOUND_TOGGLE_BTN, toggles Master sound without dismissing HUD, and syncs .clickable and labels", async () => {
    const { AudioPreferencesStore } = await import(
      "../../src/experience/audio/audio-preferences-store"
    );
    const { AudioEngine } = await import(
      "../../src/experience/audio/audio-engine"
    );
    const { VR_HUD_SOUND_TOGGLE_EVENT } = await import(
      "../../src/experience/components/vr-hologram-hud"
    );

    const map = new Map<string, string>();
    const prefs = new AudioPreferencesStore({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    });
    const audioEngine = new AudioEngine({
      preferencesStore: prefs,
      createAudioContext: () => null,
    });
    const unlockSpy = vi
      .spyOn(audioEngine, "unlockFromUserGesture")
      .mockResolvedValue(true);

    const def = createVrHologramHudComponentDefinition({
      audioPreferencesStore: prefs,
      audioEngine,
    });
    const el = document.createElement("a-entity") as VrHologramHudEntity;
    const instance: VrHologramHudComponentInstance = {
      el,
      isOpen: false,
      enabled: true,
      callbacks: {},
      init: function () {
        def.init.call(this);
      },
      setCallbacks: function (c) {
        def.setCallbacks.call(this, c);
      },
      setEnabled: function (e) {
        def.setEnabled.call(this, e);
      },
      summon: function (p) {
        def.summon.call(this, p);
      },
      dismiss: function () {
        def.dismiss.call(this);
      },
      remove: function () {
        def.remove.call(this);
      },
    };
    instance.init();

    const soundBtn = el.querySelector(`#${VR_HUD_ELEMENT_IDS.SOUND_TOGGLE_BTN}`);
    expect(soundBtn).toBeTruthy();
    expect(soundBtn?.classList.contains("clickable")).toBe(false);

    const emitted: string[] = [];
    el.addEventListener(VR_HUD_SOUND_TOGGLE_EVENT, () => {
      emitted.push(VR_HUD_SOUND_TOGGLE_EVENT);
    });

    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    expect(soundBtn?.classList.contains("clickable")).toBe(true);
    expect(
      soundBtn?.querySelector("[cv-canvas-text]")?.getAttribute("value"),
    ).toBe("Sonido: Apagado");

    soundBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(emitted).toEqual([VR_HUD_SOUND_TOGGLE_EVENT]);
    expect(prefs.getPreferences().masterEnabled).toBe(true);
    expect(unlockSpy).toHaveBeenCalledTimes(1);
    expect(instance.isOpen).toBe(true);
    expect(
      soundBtn?.querySelector("[cv-canvas-text]")?.getAttribute("value"),
    ).toBe("Sonido: Encendido");

    instance.dismiss();
    expect(soundBtn?.classList.contains("clickable")).toBe(false);
    instance.remove();
  });

  it("renders 5 uniform vertical clickable volume bars per channel in VR HUD, adjusts volumes on bar or +/- clicks, and gates .clickable", async () => {
    const { AudioPreferencesStore } = await import(
      "../../src/experience/audio/audio-preferences-store"
    );
    const { AudioEngine } = await import(
      "../../src/experience/audio/audio-engine"
    );
    const { VR_HUD_VOLUME_CHANGE_EVENT } = await import(
      "../../src/experience/components/vr-hologram-hud"
    );

    const map = new Map<string, string>();
    const prefs = new AudioPreferencesStore({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    });
    const audioEngine = new AudioEngine({
      preferencesStore: prefs,
      createAudioContext: () => null,
    });

    const def = createVrHologramHudComponentDefinition({
      audioPreferencesStore: prefs,
      audioEngine,
    });
    const el = document.createElement("a-entity") as VrHologramHudEntity;
    const instance: VrHologramHudComponentInstance = {
      el,
      isOpen: false,
      enabled: true,
      callbacks: {},
      init: function () {
        def.init.call(this);
      },
      setCallbacks: function (c) {
        def.setCallbacks.call(this, c);
      },
      setEnabled: function (e) {
        def.setEnabled.call(this, e);
      },
      summon: function (p) {
        def.summon.call(this, p);
      },
      dismiss: function () {
        def.dismiss.call(this);
      },
      remove: function () {
        def.remove.call(this);
      },
    };
    instance.init();

    const musicGroup = el.querySelector(
      `#${VR_HUD_ELEMENT_IDS.MUSIC_SLIDER_GROUP}`,
    )!;
    const effectsGroup = el.querySelector(
      `#${VR_HUD_ELEMENT_IDS.EFFECTS_SLIDER_GROUP}`,
    )!;
    const musicUpBtn = el.querySelector(
      `#${VR_HUD_ELEMENT_IDS.MUSIC_SLIDER_UP_BTN}`,
    )!;
    const musicDownBtn = el.querySelector(
      `#${VR_HUD_ELEMENT_IDS.MUSIC_SLIDER_DOWN_BTN}`,
    )!;
    const effectsDownBtn = el.querySelector(
      `#${VR_HUD_ELEMENT_IDS.EFFECTS_SLIDER_DOWN_BTN}`,
    )!;
    const effectsUpBtn = el.querySelector(
      `#${VR_HUD_ELEMENT_IDS.EFFECTS_SLIDER_UP_BTN}`,
    )!;

    const musicBars = Array.from(
      musicGroup.querySelectorAll('[data-volume-bar]'),
    );
    const effectsBars = Array.from(
      effectsGroup.querySelectorAll('[data-volume-bar]'),
    );
    expect(musicBars).toHaveLength(5);
    expect(effectsBars).toHaveLength(5);

    // Uniform horizontal-bar dimensions (width > height) across all 5 bars
    const geometries = musicBars.map((bar) => bar.getAttribute("geometry") ?? "");
    expect(new Set(geometries).size).toBe(1);
    const wMatch = /width:\s*([\d.]+)/.exec(geometries[0]!);
    const hMatch = /height:\s*([\d.]+)/.exec(geometries[0]!);
    expect(Number(wMatch?.[1])).toBeGreaterThan(Number(hMatch?.[1]));

    // Hidden HUD gates .clickable off all 14 volume entities
    for (const ctrl of [
      musicUpBtn,
      musicDownBtn,
      effectsUpBtn,
      effectsDownBtn,
      ...musicBars,
      ...effectsBars,
    ]) {
      expect(ctrl.classList.contains("clickable")).toBe(false);
    }

    const events: Array<{ channel: string; volume: number }> = [];
    el.addEventListener(VR_HUD_VOLUME_CHANGE_EVENT, (evt: Event) => {
      events.push(
        (evt as CustomEvent<{ channel: string; volume: number }>).detail,
      );
    });

    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    for (const ctrl of [
      musicUpBtn,
      musicDownBtn,
      effectsUpBtn,
      effectsDownBtn,
      ...musicBars,
      ...effectsBars,
    ]) {
      expect(ctrl.classList.contains("clickable")).toBe(true);
    }

    // Click Music bar 5 -> 1.0 (100%), Effects '-' -> 0.6 (60%), Music bar 1 -> 0.2 (20%), Music '-' -> 0 (0%)
    musicBars[4].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    effectsDownBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    musicBars[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    musicDownBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(prefs.getPreferences().musicVolume).toBeCloseTo(0);
    expect(prefs.getPreferences().effectsVolume).toBeCloseTo(0.6);
    expect(instance.isOpen).toBe(true);
    expect(events).toEqual([
      { channel: "music", volume: 1 },
      { channel: "effects", volume: 0.6 },
      { channel: "music", volume: 0.2 },
      { channel: "music", volume: 0 },
    ]);

    const musicLabel = musicGroup.querySelector("[cv-canvas-text]");
    expect(musicLabel?.getAttribute("value")).toContain("0%");

    // External update reflects immediately in VR HUD label and active bar states
    prefs.setMusicVolume(0.6);
    expect(musicLabel?.getAttribute("value")).toContain("60%");
    expect(
      musicBars.map((bar) => bar.getAttribute("data-bar-active")),
    ).toEqual(["true", "true", "true", "false", "false"]);

    instance.dismiss();
    for (const ctrl of [
      musicUpBtn,
      musicDownBtn,
      effectsUpBtn,
      effectsDownBtn,
      ...musicBars,
      ...effectsBars,
    ]) {
      expect(ctrl.classList.contains("clickable")).toBe(false);
    }
    instance.remove();
  });

  it("switches between Audio and Reticula tabs inside cv-vr-hologram-hud with strict per-tab .clickable and visible gating", () => {
    const el = document.createElement("a-entity") as VrHologramHudEntity;
    const instance = createMockHudInstance(el);
    instance.init();

    const ids = VR_HUD_ELEMENT_IDS as Record<string, string>;
    const audioTabBtn = el.querySelector(`#${ids.TAB_AUDIO_BTN}`);
    const reticleTabBtn = el.querySelector(`#${ids.TAB_RETICLE_BTN}`);
    const audioGroup = el.querySelector(`#${ids.AUDIO_GROUP}`);
    const reticleGroup = el.querySelector(`#${ids.RETICLE_GROUP}`);
    const soundBtn = el.querySelector(`#${VR_HUD_ELEMENT_IDS.SOUND_TOGGLE_BTN}`);
    const fuseBar1 = el.querySelector(`#${ids.RETICLE_FUSE_BAR_PREFIX}1`);
    const sizeBar1 = el.querySelector(`#${ids.RETICLE_SIZE_BAR_PREFIX}1`);
    const dismissBtn = el.querySelector(`#${VR_HUD_ELEMENT_IDS.DISMISS_BTN}`);
    const backdrop = el.querySelector(`#${VR_HUD_ELEMENT_IDS.PANEL_BACKDROP}`);

    expect(audioTabBtn).toBeTruthy();
    expect(reticleTabBtn).toBeTruthy();
    expect(audioGroup?.getAttribute("visible")).toBe("true");
    expect(reticleGroup?.getAttribute("visible")).toBe("false");
    expect(el.querySelector("#cv-vr-hud-reticle-idle-group")).toBeNull();
    expect(el.querySelector("#cv-vr-hud-reticle-idle-hide")).toBeNull();
    expect(el.querySelector("#cv-vr-hud-reticle-idle-dim")).toBeNull();

    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    expect(audioTabBtn?.classList.contains("clickable")).toBe(true);
    expect(reticleTabBtn?.classList.contains("clickable")).toBe(true);
    expect(soundBtn?.classList.contains("clickable")).toBe(true);
    expect(fuseBar1?.classList.contains("clickable")).toBe(false);
    expect(sizeBar1?.classList.contains("clickable")).toBe(false);

    // Switch to Reticle tab -> audio controls hide & lose .clickable; reticle controls show & gain .clickable
    reticleTabBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(instance.isOpen).toBe(true);
    expect(audioGroup?.getAttribute("visible")).toBe("false");
    expect(reticleGroup?.getAttribute("visible")).toBe("true");
    expect(soundBtn?.classList.contains("clickable")).toBe(false);
    expect(fuseBar1?.classList.contains("clickable")).toBe(true);
    expect(sizeBar1?.classList.contains("clickable")).toBe(true);
    expect(backdrop?.classList.contains("clickable")).toBe(true);
    expect(dismissBtn?.classList.contains("clickable")).toBe(true);

    // Dismissing while on Reticle tab strips .clickable from everything
    instance.dismiss();
    expect(audioTabBtn?.classList.contains("clickable")).toBe(false);
    expect(reticleTabBtn?.classList.contains("clickable")).toBe(false);
    expect(fuseBar1?.classList.contains("clickable")).toBe(false);
    expect(sizeBar1?.classList.contains("clickable")).toBe(false);
    expect(dismissBtn?.classList.contains("clickable")).toBe(false);

    // Switch back to Audio tab after re-summon
    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    audioTabBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(audioGroup?.getAttribute("visible")).toBe("true");
    expect(reticleGroup?.getAttribute("visible")).toBe("false");
    expect(soundBtn?.classList.contains("clickable")).toBe(true);
    expect(fuseBar1?.classList.contains("clickable")).toBe(false);

    instance.remove();
  });

  it("updates ReticlePreferencesStore via 5-bar horizontal sliders and idle toggle in VR HUD Reticula tab without dismissing HUD", async () => {
    const { ReticlePreferencesStore } = await import(
      "../../src/experience/reticle-preferences-store"
    );
    const { VR_HUD_RETICLE_PREFS_EVENT } = await import(
      "../../src/experience/components/vr-hologram-hud"
    );

    const map = new Map<string, string>();
    const reticlePrefs = new ReticlePreferencesStore({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    });

    const def = createVrHologramHudComponentDefinition({
      reticlePreferencesStore: reticlePrefs,
    });
    const el = document.createElement("a-entity") as VrHologramHudEntity;
    const instance: VrHologramHudComponentInstance = {
      el,
      isOpen: false,
      enabled: true,
      callbacks: {},
      init: function () {
        def.init.call(this);
      },
      setCallbacks: function (c) {
        def.setCallbacks.call(this, c);
      },
      setEnabled: function (e) {
        def.setEnabled.call(this, e);
      },
      summon: function (p) {
        def.summon.call(this, p);
      },
      dismiss: function () {
        def.dismiss.call(this);
      },
      remove: function () {
        def.remove.call(this);
      },
    };
    instance.init();
    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });

    const reticleTabBtn = el.querySelector(`#${VR_HUD_ELEMENT_IDS.TAB_RETICLE_BTN}`);
    reticleTabBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    const fuseGroup = el.querySelector(`#${VR_HUD_ELEMENT_IDS.RETICLE_FUSE_SLIDER_GROUP}`)!;
    const fuseDownBtn = el.querySelector(`#${VR_HUD_ELEMENT_IDS.RETICLE_FUSE_DOWN_BTN}`)!;
    const fuseUpBtn = el.querySelector(`#${VR_HUD_ELEMENT_IDS.RETICLE_FUSE_UP_BTN}`)!;
    const fuseBars = Array.from(fuseGroup.querySelectorAll("[data-slider-bar]"));

    const sizeGroup = el.querySelector(`#${VR_HUD_ELEMENT_IDS.RETICLE_SIZE_SLIDER_GROUP}`)!;
    const sizeDownBtn = el.querySelector(`#${VR_HUD_ELEMENT_IDS.RETICLE_SIZE_DOWN_BTN}`)!;
    const sizeUpBtn = el.querySelector(`#${VR_HUD_ELEMENT_IDS.RETICLE_SIZE_UP_BTN}`)!;
    const sizeBars = Array.from(sizeGroup.querySelectorAll("[data-slider-bar]"));

    expect(el.querySelector("#cv-vr-hud-reticle-idle-group")).toBeNull();
    expect(el.querySelector("#cv-vr-hud-reticle-idle-hide")).toBeNull();
    expect(el.querySelector("#cv-vr-hud-reticle-idle-dim")).toBeNull();

    expect(fuseBars).toHaveLength(5);
    expect(sizeBars).toHaveLength(5);
    for (const bar of [...fuseBars, ...sizeBars]) {
      const geom = bar.getAttribute("geometry") ?? "";
      const w = Number(/width:\s*([\d.]+)/.exec(geom)?.[1]);
      const h = Number(/height:\s*([\d.]+)/.exec(geom)?.[1]);
      expect(w).toBeGreaterThan(h);
    }

    // Default: 2000 ms (3 bars), 1.00 (3 bars)
    expect(fuseBars.map((b) => b.getAttribute("data-bar-active"))).toEqual([
      "true",
      "true",
      "true",
      "false",
      "false",
    ]);
    expect(sizeBars.map((b) => b.getAttribute("data-bar-active"))).toEqual([
      "true",
      "true",
      "true",
      "false",
      "false",
    ]);
    expect(fuseGroup.querySelector("[cv-canvas-text]")?.getAttribute("value")).toBe(
      "Fijación de retícula: 2.0 s",
    );
    expect(sizeGroup.querySelector("[cv-canvas-text]")?.getAttribute("value")).toBe(
      "Tamaño de retícula: 100%",
    );

    const events: unknown[] = [];
    el.addEventListener(VR_HUD_RETICLE_PREFS_EVENT, (evt: Event) => {
      events.push((evt as CustomEvent).detail);
    });

    // Click Fuse bar 5 (3000 ms), Fuse [-] (2500 ms), Size bar 2 (0.85)
    fuseBars[4]!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    fuseDownBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    sizeBars[1]!.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(reticlePrefs.getPreferences()).toEqual({
      fuseTimeoutMs: 2500,
      sizeMultiplier: 0.85,
      idleBehavior: "DIM",
    });
    expect(fuseBars.map((b) => b.getAttribute("data-bar-active"))).toEqual([
      "true",
      "true",
      "true",
      "true",
      "false",
    ]);
    expect(sizeBars.map((b) => b.getAttribute("data-bar-active"))).toEqual([
      "true",
      "true",
      "false",
      "false",
      "false",
    ]);
    expect(fuseGroup.querySelector("[cv-canvas-text]")?.getAttribute("value")).toBe(
      "Fijación de retícula: 2.5 s",
    );
    expect(sizeGroup.querySelector("[cv-canvas-text]")?.getAttribute("value")).toBe(
      "Tamaño de retícula: 85%",
    );
    expect(events).toHaveLength(3);
    expect(instance.isOpen).toBe(true);

    // Also verify Fuse [+] and Size [+] / [-] step controls work
    fuseUpBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    sizeUpBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    sizeDownBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(reticlePrefs.getPreferences().fuseTimeoutMs).toBe(3000);
    expect(reticlePrefs.getPreferences().sizeMultiplier).toBe(0.85);

    instance.remove();
    reticlePrefs.setSizeMultiplier(0.7);
    expect(sizeBars[1]!.getAttribute("data-bar-active")).toBe("true");
  });

  it("resets ReticlePreferencesStore and host cursor fuse-timeout in resetExperience() while keeping 2D Settings modal audio-only", async () => {
    const {
      DEFAULT_RETICLE_PREFERENCES,
      INSPECTION_TIMINGS,
      RETICLE_TOKENS,
    } = await import("../../src/experience/constants");
    const { ReticlePreferencesStore } = await import(
      "../../src/experience/reticle-preferences-store"
    );
    const { createGazeReticleComponentDefinition } = await import(
      "../../src/experience/components/gaze-reticle"
    );

    const map = new Map<string, string>();
    const storage: StorageAdapter = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    };
    const reticlePrefs = new ReticlePreferencesStore(storage);

    const scene = document.createElement("a-scene");
    const camera = document.createElement("a-camera");
    const cursor = document.createElement("a-cursor") as AFrameCursorElement;
    cursor.setAttribute("fuse", "true");
    cursor.setAttribute("fuse-timeout", "2000");
    camera.appendChild(cursor);
    scene.appendChild(camera);
    document.body.appendChild(scene);

    const reticleDef = createGazeReticleComponentDefinition({
      reticlePreferencesStore: reticlePrefs,
    });
    const reticleInstance = Object.create(reticleDef);
    reticleInstance.el = cursor;
    reticleInstance.data = {
      fuseTimeout: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      accentColor: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
    };
    reticleInstance.init();

    reticlePrefs.setSizeMultiplier(1.3);
    reticlePrefs.setFuseTimeoutMs(2500);
    reticlePrefs.setIdleBehavior("DIM");
    expect(cursor.getAttribute("fuse-timeout")).toBe("2500");

    const appRoot = document.createElement("div");
    document.body.appendChild(appRoot);

    const screen = new ExperienceScreenView(
      vi.fn(),
      ViewMode.TOUCH_2D,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      reticlePrefs,
    );

    screen.mount(appRoot);
    const settingsModal = appRoot.querySelector('[data-settings-modal="true"]')!;
    expect(settingsModal.querySelector('[data-sound-toggle="master"]')).not.toBeNull();
    expect(settingsModal.querySelector('[data-volume-channel="music"]')).not.toBeNull();
    expect(settingsModal.querySelector('[data-volume-channel="effects"]')).not.toBeNull();
    expect(settingsModal.textContent).not.toContain("Retícula");
    expect(settingsModal.textContent).not.toContain("Fijación");

    screen.resetExperience();
    expect(reticlePrefs.getPreferences()).toEqual(DEFAULT_RETICLE_PREFERENCES);
    expect(cursor.getAttribute("fuse-timeout")).toBe("2000");

    reticleInstance.remove();
    screen.unmount();
  });
});

describe("HUD Stepped Bar Slider & 1:1 Text Aspect Helpers (Task 2.1)", () => {
  it("projects 5-step bars and steps values across Audio, Fuse, and Size ranges", async () => {
    const {
      computeSteppedBarState,
      stepSteppedRangeValue,
      computeAspectMatchedCanvasHeight,
    } = await import("../../src/experience/hud-bar-slider");
    const { RETICLE_SLIDER_TOKENS } = await import(
      "../../src/experience/constants"
    );

    const fuseRange = {
      min: RETICLE_SLIDER_TOKENS.FUSE_MIN_MS,
      max: RETICLE_SLIDER_TOKENS.FUSE_MAX_MS,
      step: RETICLE_SLIDER_TOKENS.FUSE_STEP_MS,
      count: RETICLE_SLIDER_TOKENS.BAR_COUNT,
      decimals: 0,
    };
    const fuseState = computeSteppedBarState(2000, fuseRange);
    expect(fuseState.activeCount).toBe(3);
    expect(fuseState.bars.map((b) => b.targetValue)).toEqual([
      1000, 1500, 2000, 2500, 3000,
    ]);
    expect(fuseState.bars.map((b) => b.active)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(stepSteppedRangeValue(2000, 500, fuseRange)).toBe(2500);
    expect(stepSteppedRangeValue(3000, 500, fuseRange)).toBe(3000);
    expect(stepSteppedRangeValue(1000, -500, fuseRange)).toBe(1000);

    const sizeRange = {
      min: RETICLE_SLIDER_TOKENS.SIZE_MIN_MULTIPLIER,
      max: RETICLE_SLIDER_TOKENS.SIZE_MAX_MULTIPLIER,
      step: RETICLE_SLIDER_TOKENS.SIZE_STEP_MULTIPLIER,
      count: RETICLE_SLIDER_TOKENS.BAR_COUNT,
      decimals: 2,
    };
    const sizeState = computeSteppedBarState(0.85, sizeRange);
    expect(sizeState.activeCount).toBe(2);
    expect(sizeState.bars.map((b) => b.targetValue)).toEqual([
      0.7, 0.85, 1.0, 1.15, 1.3,
    ]);
    expect(stepSteppedRangeValue(0.85, 0.15, sizeRange)).toBe(1.0);

    expect(computeAspectMatchedCanvasHeight(0.88, 0.088, 1280)).toBe(128);
    expect(computeAspectMatchedCanvasHeight(0.66, 0.11, 768)).toBe(128);
  });

  it("exposes shallow curved HUD geometry and positive Z clearance across full slider width", async () => {
    const { computeCurvedHudElementTransform } = await import(
      "../../src/experience/components/vr-hologram-hud"
    );
    expect(VR_HUD_GEOMETRY.CURVED_RADIUS_M).toBe(2.4);
    expect(VR_HUD_GEOMETRY.THETA_LENGTH_DEG).toBe(34);
    expect(VR_HUD_GEOMETRY.PANEL_HEIGHT_M).toBe(1.04);
    expect(VR_HUD_GEOMETRY.UI_RADIAL_CLEARANCE_M).toBe(0.09);

    const { VR_HUD_TYPOGRAPHY } = await import(
      "../../src/experience/constants"
    );
    expect(VR_HUD_TYPOGRAPHY.TAB_FONT_PX).toBeGreaterThanOrEqual(80);
    expect(VR_HUD_TYPOGRAPHY.PRIMARY_BTN_FONT_PX).toBeGreaterThanOrEqual(70);
    expect(VR_HUD_TYPOGRAPHY.SLIDER_HEADER_FONT_PX).toBeGreaterThanOrEqual(70);
    expect(VR_HUD_TYPOGRAPHY.STEP_GLYPH_FONT_PX).toBeGreaterThanOrEqual(84);
    expect(VR_HUD_TYPOGRAPHY.DISMISS_GLYPH_FONT_PX).toBeGreaterThanOrEqual(84);

    for (const x of [-0.46, -0.25, 0, 0.25, 0.46]) {
      const tf = computeCurvedHudElementTransform(x, 0);
      const [, , z] = tf.position.split(/\s+/).map(Number);
      const backdropZ =
        VR_HUD_GEOMETRY.CURVED_RADIUS_M -
        Math.sqrt(VR_HUD_GEOMETRY.CURVED_RADIUS_M ** 2 - x ** 2);
      expect(z - backdropZ).toBeGreaterThan(0.04);
    }
  });

  it("keeps all HUD control backing surfaces strictly opaque with emissive fill and high-contrast hover/selected states", async () => {
    const { VR_HUD_COLORS } = await import("../../src/experience/constants");
    const el = document.createElement("a-entity") as VrHologramHudEntity;
    const instance = createMockHudInstance(el);
    instance.init();
    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });

    const backdrop = el.querySelector(`#${VR_HUD_ELEMENT_IDS.PANEL_BACKDROP}`)!;
    expect(backdrop.getAttribute("material")).toContain("depthWrite: false");

    const audioTab = el.querySelector(`#${VR_HUD_ELEMENT_IDS.TAB_AUDIO_BTN}`)!;
    const reticleTab = el.querySelector(`#${VR_HUD_ELEMENT_IDS.TAB_RETICLE_BTN}`)!;
    const soundBtn = el.querySelector(`#${VR_HUD_ELEMENT_IDS.SOUND_TOGGLE_BTN}`)!;
    const dismissBtn = el.querySelector(`#${VR_HUD_ELEMENT_IDS.DISMISS_BTN}`)!;
    const tabIndicators = Array.from(el.querySelectorAll(".cv-hud-tab-indicator"));
    const stepBtns = [
      el.querySelector(`#${VR_HUD_ELEMENT_IDS.MUSIC_SLIDER_DOWN_BTN}`)!,
      el.querySelector(`#${VR_HUD_ELEMENT_IDS.MUSIC_SLIDER_UP_BTN}`)!,
      el.querySelector(`#${VR_HUD_ELEMENT_IDS.RETICLE_FUSE_DOWN_BTN}`)!,
      el.querySelector(`#${VR_HUD_ELEMENT_IDS.RETICLE_FUSE_UP_BTN}`)!,
    ];
    const sliderBars = Array.from(el.querySelectorAll("[data-slider-bar]"));

    for (const surface of [
      audioTab,
      reticleTab,
      soundBtn,
      ...tabIndicators,
      ...stepBtns,
      ...sliderBars,
    ]) {
      const mat = surface.getAttribute("material") ?? "";
      expect(mat).not.toContain("transparent: true");
      expect(mat).not.toContain("opacity:");
    }

    // Lambert 3D controls carry emissive fill so they stay visible regardless of directional light angle
    for (const lambertCtrl of [soundBtn, ...stepBtns, ...sliderBars]) {
      const mat = lambertCtrl.getAttribute("material") ?? "";
      expect(mat).toContain("shader: lambert");
      expect(mat).toContain("emissive:");
    }

    // Active Audio tab vs Inactive Reticula tab contrast & hover highlight without state clobber
    expect(
      audioTab.querySelector("[cv-canvas-text]")?.getAttribute("cv-canvas-text"),
    ).toContain(VR_HUD_COLORS.TEXT_BONE);
    expect(
      reticleTab.querySelector("[cv-canvas-text]")?.getAttribute("cv-canvas-text"),
    ).toContain(VR_HUD_COLORS.TAB_INACTIVE_TEXT);

    reticleTab.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
    expect(reticleTab.getAttribute("material")).not.toContain("transparent: true");
    const hoveredReticleMat = reticleTab.getAttribute("material") ?? "";
    expect(hoveredReticleMat).not.toContain(VR_HUD_COLORS.TAB_INACTIVE_SURFACE);

    // Clicking Reticula tab while hovered updates active color immediately and mouseleave restores active color (not inactive!)
    reticleTab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    reticleTab.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
    expect(reticleTab.getAttribute("data-selected")).toBe("true");
    expect(reticleTab.getAttribute("material")).not.toContain(
      VR_HUD_COLORS.TAB_INACTIVE_SURFACE,
    );
    expect(
      reticleTab.querySelector("[cv-canvas-text]")?.getAttribute("cv-canvas-text"),
    ).toContain(VR_HUD_COLORS.TEXT_BONE);

    // Dismiss button highlights on hover and restores on leave
    const dismissBaseMat = dismissBtn.getAttribute("material") ?? "";
    dismissBtn.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
    expect(dismissBtn.getAttribute("material")).not.toBe(dismissBaseMat);
    dismissBtn.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
    expect(dismissBtn.getAttribute("material")).toBe(dismissBaseMat);

    instance.remove();
  });

  it("exposes Modo ligero toggle inside Visual tab, syncs with PerformancePreferencesStore, gates .clickable, and invokes onTogglePerformance cleanly", async () => {
    const {
      PERFORMANCE_MODE,
      VR_HUD_COLORS,
    } = await import("../../src/experience/constants");
    const { PerformancePreferencesStore } = await import(
      "../../src/experience/performance-preferences-store"
    );
    const { VR_HUD_PERFORMANCE_TOGGLE_EVENT } = await import(
      "../../src/experience/components/vr-hologram-hud"
    );

    const map = new Map<string, string>();
    const perfStore = new PerformancePreferencesStore({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    });

    const def = createVrHologramHudComponentDefinition({
      performancePreferencesStore: perfStore,
    });
    const el = document.createElement("a-entity") as VrHologramHudEntity;
    const instance: VrHologramHudComponentInstance = {
      el,
      isOpen: false,
      enabled: true,
      callbacks: {},
      init: function () {
        def.init.call(this);
      },
      setCallbacks: function (c) {
        def.setCallbacks.call(this, c);
      },
      setEnabled: function (e) {
        def.setEnabled.call(this, e);
      },
      setRoomTitle: function (r) {
        def.setRoomTitle.call(this, r);
      },
      setPerformanceModeEnabled: function (enabled) {
        def.setPerformanceModeEnabled.call(this, enabled);
      },
      summon: function (p) {
        def.summon.call(this, p);
      },
      dismiss: function () {
        def.dismiss.call(this);
      },
      remove: function () {
        def.remove.call(this);
      },
    };
    instance.init();

    const ids = VR_HUD_ELEMENT_IDS as Record<string, string>;
    const dict = VR_HUD_DICTIONARY as Record<string, string>;
    const geom = VR_HUD_GEOMETRY as Record<string, number>;

    expect(dict.TAB_RETICLE_LABEL).toBe("Visual");
    expect(geom.RETICLE_PERFORMANCE_Y_M).toBe(geom.AUDIO_SOUND_Y_M);

    const reticleTab = el.querySelector(`#${ids.TAB_RETICLE_BTN}`)!;
    const audioTab = el.querySelector(`#${ids.TAB_AUDIO_BTN}`)!;
    const reticleGroup = el.querySelector(`#${ids.RETICLE_GROUP}`)!;
    const perfBtn = reticleGroup.querySelector(
      `#${ids.PERFORMANCE_TOGGLE_BTN}`,
    ) as HTMLElement | null;
    const confirmGroup = el.querySelector(
      `#${ids.PERF_CONFIRM_GROUP}`,
    ) as HTMLElement | null;
    const confirmBtn = el.querySelector(
      `#${ids.PERF_CONFIRM_BTN}`,
    ) as HTMLElement | null;
    const cancelBtn = el.querySelector(
      `#${ids.PERF_CANCEL_BTN}`,
    ) as HTMLElement | null;

    expect(reticleGroup.querySelector("#cv-vr-hud-performance-label")).toBeNull();
    expect(perfBtn).not.toBeNull();
    expect(perfBtn?.getAttribute("geometry")).toContain(
      `width: ${VR_HUD_GEOMETRY.BUTTON_WIDTH_M}`,
    );
    expect(perfBtn?.getAttribute("material")).toContain("shader: lambert");
    expect(perfBtn?.getAttribute("material")).toContain("emissive:");
    expect(perfBtn?.getAttribute("material")).not.toContain("transparent: true");
    expect(perfBtn?.getAttribute("data-selected")).toBe("false");
    expect(perfBtn?.querySelector(".cv-hud-btn-icon")).toBeNull();
    expect(dict.PERFORMANCE_OFF_LABEL).toBe("Modo ligero: Desactivado");
    expect(dict.PERFORMANCE_ON_LABEL).toBe("Modo ligero: Activado");
    expect(
      perfBtn?.querySelector("[cv-canvas-text]")?.getAttribute("value"),
    ).toBe(dict.PERFORMANCE_OFF_LABEL);

    expect(confirmGroup?.getAttribute("visible")).toBe("false");
    expect(confirmBtn?.classList.contains("clickable")).toBe(false);
    expect(cancelBtn?.classList.contains("clickable")).toBe(false);

    // Closed or on Audio tab -> perfBtn is NOT clickable
    expect(perfBtn?.classList.contains("clickable")).toBe(false);
    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    expect(perfBtn?.classList.contains("clickable")).toBe(false);

    // Switch to Visual tab -> perfBtn becomes clickable
    reticleTab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(perfBtn?.classList.contains("clickable")).toBe(true);

    // First click on perfBtn opens confirmation panel WITHOUT mutating store yet
    const events: string[] = [];
    el.addEventListener(VR_HUD_PERFORMANCE_TOGGLE_EVENT, () => {
      events.push(VR_HUD_PERFORMANCE_TOGGLE_EVENT);
    });
    perfBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.NORMAL);
    expect(events).toEqual([]);
    expect(confirmGroup?.getAttribute("visible")).toBe("true");
    expect(reticleGroup.getAttribute("visible")).toBe("false");
    expect(reticleTab.classList.contains("clickable")).toBe(false);
    expect(perfBtn?.classList.contains("clickable")).toBe(false);
    expect(confirmBtn?.classList.contains("clickable")).toBe(true);
    expect(cancelBtn?.classList.contains("clickable")).toBe(true);
    expect(confirmGroup?.textContent ?? "").not.toBeNull();
    expect(
      confirmGroup?.querySelector(`#${ids.PERF_CONFIRM_BODY}`)?.getAttribute("value"),
    ).toContain("recargará");

    // Cancel returns smoothly to Visual tab without changing store
    cancelBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(confirmGroup?.getAttribute("visible")).toBe("false");
    expect(reticleGroup.getAttribute("visible")).toBe("true");
    expect(perfBtn?.classList.contains("clickable")).toBe(true);
    expect(confirmBtn?.classList.contains("clickable")).toBe(false);
    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.NORMAL);

    // Confirm toggles store, emits event, updates label/accent, and restores Visual tab
    perfBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    confirmBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.PERFORMANCE);
    expect(events).toEqual([VR_HUD_PERFORMANCE_TOGGLE_EVENT]);
    expect(instance.isOpen).toBe(true);
    expect(confirmGroup?.getAttribute("visible")).toBe("false");
    expect(perfBtn?.getAttribute("data-selected")).toBe("true");
    expect(
      perfBtn?.querySelector("[cv-canvas-text]")?.getAttribute("value"),
    ).toBe(dict.PERFORMANCE_ON_LABEL);
    expect(
      perfBtn?.querySelector(".cv-hud-btn-accent")?.getAttribute("color"),
    ).toBe(VR_HUD_COLORS.ACCENT_TURQUESA_BRIGHT);

    // External callback override & dismiss clears confirmation state
    let callbackCount = 0;
    instance.setCallbacks({
      onTogglePerformance: () => {
        callbackCount++;
      },
    });
    perfBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(confirmGroup?.getAttribute("visible")).toBe("true");
    confirmBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(callbackCount).toBe(1);
    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.PERFORMANCE);

    // Dismissing while confirming clears pending confirm state
    perfBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(confirmGroup?.getAttribute("visible")).toBe("true");
    instance.dismiss();
    instance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    expect(confirmGroup?.getAttribute("visible")).toBe("false");

    // Back to Audio tab strips clickable from perfBtn
    audioTab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(perfBtn?.classList.contains("clickable")).toBe(false);

    instance.remove();
    perfStore.setMode(PERFORMANCE_MODE.NORMAL);
    expect(perfBtn?.getAttribute("data-selected")).toBe("true");
  });

  it("wires ExperienceScreenView VR HUD onTogglePerformance to dismiss HUD and fade-remount active room", async () => {
    const { ExperienceScreenView } = await import(
      "../../src/screens/screen-experience"
    );
    const { ViewMode } = await import("../../src/navigation/types");
    const { PERFORMANCE_MODE } = await import("../../src/experience/constants");
    const { PerformancePreferencesStore } = await import(
      "../../src/experience/performance-preferences-store"
    );

    const map = new Map<string, string>();
    const perfStore = new PerformancePreferencesStore({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    });

    const scene = document.createElement("a-scene");
    const camera = document.createElement("a-camera");
    const cursor = document.createElement("a-cursor") as AFrameCursorElement;
    cursor.setAttribute("raycaster", "objects: .clickable");
    const sky = document.createElement("a-sky");
    const curtainEl = document.createElement("a-plane");
    curtainEl.setAttribute("id", "cv-camera-curtain");
    const fadeOutSpy = vi.fn((cb?: () => void) => cb?.());
    const fadeInSpy = vi.fn((cb?: () => void) => cb?.());
    (curtainEl as unknown as { components?: Record<string, unknown> }).components = {
      "cv-camera-curtain": {
        setOpacity: vi.fn(),
        fadeOut: fadeOutSpy,
        fadeIn: fadeInSpy,
      },
    };
    camera.append(cursor, curtainEl);
    scene.append(camera, sky);
    document.body.appendChild(scene);

    const appRoot = document.createElement("div");
    document.body.appendChild(appRoot);

    const mountSpy = vi.spyOn(ExhibitRoomBuilder, "mountRoom");
    const screen = new ExperienceScreenView(
      vi.fn(),
      ViewMode.VR,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      perfStore,
    );
    screen.mount(appRoot);
    screen.show();

    const hudEl = scene.querySelector(
      `#${VR_HUD_ELEMENT_IDS.HUD_ROOT}`,
    ) as VrHologramHudEntity;
    const hudDef = createVrHologramHudComponentDefinition({
      performancePreferencesStore: perfStore,
    });
    const hudInstance: VrHologramHudComponentInstance = {
      el: hudEl,
      isOpen: false,
      enabled: true,
      callbacks: {},
      init: function () {
        hudDef.init.call(this);
      },
      setCallbacks: function (c) {
        hudDef.setCallbacks.call(this, c);
      },
      setEnabled: function (e) {
        hudDef.setEnabled.call(this, e);
      },
      setSoundEnabled: function (enabled) {
        hudDef.setSoundEnabled?.call(this, enabled);
      },
      setPerformanceModeEnabled: function (enabled) {
        hudDef.setPerformanceModeEnabled.call(this, enabled);
      },
      summon: function (p) {
        hudDef.summon.call(this, p);
      },
      dismiss: function () {
        hudDef.dismiss.call(this);
      },
      remove: function () {
        hudDef.remove.call(this);
      },
    };
    hudInstance.init();
    (hudEl as unknown as { components?: Record<string, VrHologramHudComponentInstance> }).components = {
      "cv-vr-hologram-hud": hudInstance,
    };

    // Re-sync after attaching mock HUD component and move into a culture room
    screen.setViewMode(ViewMode.VR);
    expect(screen.transitionToRoom(RoomId.WIXARIKA)).toBe(true);
    await vi.waitFor(() => {
      expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(RoomId.WIXARIKA);
    });
    mountSpy.mockClear();
    fadeOutSpy.mockClear();
    fadeInSpy.mockClear();

    hudInstance.summon({ position: { x: 0, y: 1.6, z: 0 }, yawRad: 0 });
    expect(hudInstance.isOpen).toBe(true);

    const reticleTab = hudEl.querySelector(`#${VR_HUD_ELEMENT_IDS.TAB_RETICLE_BTN}`)!;
    reticleTab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const ids = VR_HUD_ELEMENT_IDS as Record<string, string>;
    const perfBtn = hudEl.querySelector(`#${ids.PERFORMANCE_TOGGLE_BTN}`)!;
    perfBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    // Clicking toggle shows VR confirm prompt before reloading
    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.NORMAL);
    expect(fadeOutSpy).not.toHaveBeenCalled();
    expect(mountSpy).not.toHaveBeenCalled();

    const confirmBtn = hudEl.querySelector(`#${ids.PERF_CONFIRM_BTN}`)!;
    confirmBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(perfStore.getPreferences().mode).toBe(PERFORMANCE_MODE.PERFORMANCE);
    expect(hudInstance.isOpen).toBe(false);
    expect(fadeOutSpy).toHaveBeenCalledTimes(1);
    expect(mountSpy).toHaveBeenCalledWith(
      scene,
      RoomId.WIXARIKA,
      ViewMode.VR,
      expect.anything(),
    );
    expect(fadeInSpy).toHaveBeenCalledTimes(1);

    mountSpy.mockRestore();
    hudInstance.remove();
    screen.unmount();
  });

  it("activates clickable target on Homido Grab capacitive pad release in iOS Cardboard vr-mode despite pad slide", () => {
    const scene = document.createElement("a-scene") as unknown as HTMLElement & {
      renderer?: { xr?: { isPresenting?: boolean } };
      is?: (state: string) => boolean;
    };
    scene.renderer = { xr: { isPresenting: false } };
    scene.is = (state: string) => state === "vr-mode";

    const cursorEl = document.createElement("a-cursor") as AFrameCursorElement;
    const targetEl = document.createElement("a-entity");
    targetEl.classList.add("clickable");
    const clickSpy = vi.fn();
    targetEl.addEventListener("click", clickSpy);

    const fuseTimeout = setTimeout(() => {}, 2000);
    cursorEl.components = {
      cursor: {
        fuseTimeout,
        intersectedEl: targetEl,
        data: { fuse: true, rayOrigin: "entity" },
      },
    };
    scene.appendChild(cursorEl);
    scene.appendChild(targetEl);

    const tapEntity = document.createElement(
      "a-entity",
    ) as unknown as VrTapTriggerEntity;
    tapEntity.sceneEl = scene;
    scene.appendChild(tapEntity);
    document.body.appendChild(scene);

    const tapInstance = createMockTapTriggerInstance(tapEntity);
    tapInstance.init();

    // Simulate Homido Grab capacitive pad pressing at (420, 40) and sliding to (445, 58) (~30.8 px > VR_HUD_MAX_TAP_DRAG_PX)
    tapInstance.handleCursorDown(
      new CustomEvent("mousedown", {
        detail: {
          intersectedEl: targetEl,
          touchEvent: { touches: [{ clientX: 420, clientY: 40 }] },
        },
      }),
    );
    const outcome = tapInstance.handleCursorUp(
      new CustomEvent("mouseup", {
        detail: {
          intersectedEl: targetEl,
          touchEvent: { changedTouches: [{ clientX: 445, clientY: 58 }] },
        },
      }),
      5000,
    );

    expect(outcome).toBe("ACTIVATE_ENTITY");
    expect(clickSpy).toHaveBeenCalledTimes(1);

    clearTimeout(fuseTimeout);
    tapInstance.remove();
  });

  it("detaches all object3dset listeners on remove(), disposes prior toggle CanvasTexture, and prunes dead HUD symbols", async () => {
    const hudModule = await import(
      "../../src/experience/components/vr-hologram-hud"
    );
    expect("VR_HUD_RETURN_LOBBY_EVENT" in hudModule).toBe(true);
    expect("VR_HUD_DISMISS_EVENT" in hudModule).toBe(false);

    const prevThree = (globalThis as unknown as { THREE?: unknown }).THREE;
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const createdTextures: Array<{ dispose: ReturnType<typeof vi.fn> }> = [];
    class FakeCanvasTexture {
      public needsUpdate = false;
      public dispose = vi.fn();
      constructor() {
        createdTextures.push(this);
      }
    }
    (globalThis as unknown as { THREE?: unknown }).THREE = {
      CanvasTexture: FakeCanvasTexture,
      SRGBColorSpace: "srgb",
    };
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    try {
      const el = document.createElement("a-entity") as VrHologramHudEntity;
      const instance = createMockHudInstance(el);
      instance.init();

      expect("roomChipEl" in instance).toBe(false);
      expect("setRoomTitle" in instance).toBe(false);
      expect("sharedInteractiveEls" in instance).toBe(false);
      expect(createdTextures.length).toBeGreaterThan(0);

      // Track object3dset listeners on child planes that received procedural textures (faja trim)
      const fajaTrim = el.querySelector(".cv-hud-faja-trim") as HTMLElement & {
        object3D?: { traverse: (cb: (node: unknown) => void) => void };
      };
      expect(fajaTrim).not.toBeNull();
      const traverseSpy = vi.fn();
      fajaTrim.object3D = { traverse: traverseSpy };

      fajaTrim.dispatchEvent(new Event("object3dset"));
      expect(traverseSpy).toHaveBeenCalledTimes(1);

      // Rebinding a procedural CanvasTexture on an icon plane must dispose the previous texture and detach its listener
      const iconPlane = document.createElement("a-plane");
      const ownedTextures: Array<{ dispose: () => void }> = [];
      const cleanups: Array<() => void> = [];
      const tex1 = { dispose: vi.fn() };
      const tex2 = { dispose: vi.fn() };
      hudModule.bindProceduralTexture(iconPlane, tex1, ownedTextures, cleanups);
      hudModule.bindProceduralTexture(iconPlane, tex2, ownedTextures, cleanups);
      expect(tex1.dispose).toHaveBeenCalledTimes(1);
      expect(tex2.dispose).not.toHaveBeenCalled();
      expect(ownedTextures).toEqual([tex2]);

      // Remove must detach all object3dset listeners and dispose owned textures
      instance.remove();
      fajaTrim.dispatchEvent(new Event("object3dset"));
      expect(traverseSpy).toHaveBeenCalledTimes(1);
      for (const tex of createdTextures) {
        expect(tex.dispose).toHaveBeenCalledTimes(1);
      }
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
      if (prevThree === undefined) {
        delete (globalThis as unknown as { THREE?: unknown }).THREE;
      } else {
        (globalThis as unknown as { THREE?: unknown }).THREE = prevThree;
      }
    }
  });
});
