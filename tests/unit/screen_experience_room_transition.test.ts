import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { ExperienceScreenView } from "../../src/screens/screen-experience";
import { RoomId, RoomTransitionState } from "../../src/experience/types";
import { ExhibitRoomBuilder } from "../../src/experience/room-builder";
import {
  PORTAL_ACTIVATED_EVENT,
  type PortalActivatedEventDetail,
} from "../../src/experience/components/portal-waypoint";
import { CAMERA_CURTAIN_ID } from "../../src/experience/components/camera-curtain";
import {
  setSharedInspectionController,
  getSharedInspectionController,
} from "../../src/experience/components/inspectable";
import {
  DEFAULT_ROOM_ID,
  ExhibitMediaType,
  InspectionState,
  ROOM_DEFINITIONS,
  ROOM_PORTAL_ACCENTS,
  VR_HUD_ELEMENT_IDS,
} from "../../src/experience/constants";
import {
  AUDIO_STORAGE_KEYS,
  DEFAULT_AUDIO_PREFERENCES,
} from "../../src/experience/audio/audio-constants";
import { AudioPreferencesStore } from "../../src/experience/audio/audio-preferences-store";
import { AudioEngine } from "../../src/experience/audio/audio-engine";
import type { RoomMediaProvider } from "../../src/experience/media-types";
import {
  VR_HUD_RETURN_LOBBY_EVENT,
} from "../../src/experience/components/vr-hologram-hud";
import { StandId } from "../../src/shared/room-catalog";
import { RoomAssetCache } from "../../src/experience/room-asset-cache";

describe("ExperienceScreenView Room Transition", () => {
  let scene: HTMLElement;
  let camera: HTMLElement;
  let cursor: HTMLElement;
  let container: HTMLElement;
  let screen: ExperienceScreenView;

  beforeEach(() => {
    document.body.innerHTML = "";
    scene = document.createElement("a-scene");
    camera = document.createElement("a-camera");
    cursor = document.createElement("a-cursor");
    cursor.setAttribute("raycaster", "objects: .clickable");
    const sky = document.createElement("a-sky");

    camera.appendChild(cursor);
    scene.append(camera, sky);
    container = document.createElement("div");
    document.body.append(scene, container);

    screen = new ExperienceScreenView(() => {});
  });

  afterEach(() => {
    screen.unmount();
    ExhibitRoomBuilder.mountRoom(scene, RoomId.LOBBY);
    setSharedInspectionController(null);
    document.body.innerHTML = "";
  });

  it("initializes in LOBBY, swaps rooms via portal waypoints, omits 2D topbar Return to Lobby button, and aborts active inspection", () => {
    const setAccentColorSpy = vi.fn();
    (
      cursor as HTMLElement & {
        components?: Record<string, { setAccentColor?: (color: string) => void }>;
      }
    ).components = {
      "cv-gaze-reticle": { setAccentColor: setAccentColorSpy },
    };

    const stateMachine = screen.getTransitionStateMachine();
    expect(stateMachine.getState()).toBe(RoomTransitionState.IDLE);
    expect(stateMachine.getActiveRoomId()).toBe(RoomId.LOBBY);

    screen.mount(container);
    screen.show();

    expect(container.querySelector('[data-action="return-lobby"]')).toBeNull();

    expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(RoomId.LOBBY);
    expect(container.querySelector(".cv-badge")).toBeNull();
    expect(container.querySelector('[data-action="open-settings"]')).toBeTruthy();
    expect(container.querySelector('[data-action="request-exit"]')).toBeTruthy();
    expect(scene.querySelector(`#${VR_HUD_ELEMENT_IDS.HUD_ROOT}`)).toBeTruthy();
    expect(
      scene.querySelector(`#${VR_HUD_ELEMENT_IDS.TAP_TRIGGER}`),
    ).toBeTruthy();

    scene.dispatchEvent(
      new CustomEvent<PortalActivatedEventDetail>(PORTAL_ACTIVATED_EVENT, {
        detail: {
          portalId: "portal-lobby-to-wixarika",
          targetRoomId: RoomId.WIXARIKA,
        },
        bubbles: true,
      }),
    );

    expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(RoomId.WIXARIKA);
    expect(setAccentColorSpy).toHaveBeenCalledWith(
      ROOM_PORTAL_ACCENTS[RoomId.WIXARIKA],
    );
    expect(stateMachine.getActiveRoomId()).toBe(RoomId.WIXARIKA);
    expect(stateMachine.getState()).toBe(RoomTransitionState.IDLE);
    expect(container.querySelector(".cv-badge")).toBeNull();
    expect(container.querySelector('[data-action="open-settings"]')).toBeTruthy();
    expect(container.querySelector('[data-action="return-lobby"]')).toBeNull();
    expect(cursor.getAttribute("raycaster")).toBe("objects: .clickable");

    const inspectionController = getSharedInspectionController();
    inspectionController.focus("exhibit-wixarika-artifact");
    expect(inspectionController.getState()).toBe(InspectionState.FOCUSING);

    scene.dispatchEvent(
      new CustomEvent<PortalActivatedEventDetail>(PORTAL_ACTIVATED_EVENT, {
        detail: {
          portalId: "portal-wixarika-to-lobby",
          targetRoomId: RoomId.LOBBY,
        },
        bubbles: true,
      }),
    );

    expect(inspectionController.getState()).toBe(InspectionState.IDLE);
    expect(inspectionController.getActiveExhibit()).toBeNull();
    expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(RoomId.LOBBY);
    expect(container.querySelector(".cv-badge")).toBeNull();
  });

  it("returns false when <a-scene> is absent from the document", () => {
    scene.remove();
    expect(screen.transitionToRoom(RoomId.WIXARIKA)).toBe(false);
  });

  it("locks cursor, awaits RoomAssetCache during blackout swap, and rejects concurrent triggers", async () => {
    const loadedUrls: string[] = [];
    const assetCache = new RoomAssetCache({
      preloadImage: async (url) => {
        loadedUrls.push(url);
        return true;
      },
    });
    const stubProvider: RoomMediaProvider = {
      getStandItems: vi.fn((roomId, standId) =>
        roomId === RoomId.WIXARIKA && standId === StandId.ARTE
          ? [
              {
                id: "wix-cover",
                roomId,
                standId,
                mediaType: ExhibitMediaType.IMAGE_2D,
                title: "Arte",
                creatorName: "Autor",
                description: "Desc",
                mediaUrl: "https://cdn.example.com/wix-stand-cover.jpg",
                sortOrder: 0,
              },
            ]
          : [],
      ),
    };
    screen.unmount();
    screen = new ExperienceScreenView(
      () => {},
      "vr",
      undefined,
      assetCache,
      stubProvider,
    );
    screen.mount(container);
    screen.show();

    const curtainEl = camera.querySelector(
      `#${CAMERA_CURTAIN_ID}`,
    ) as HTMLElement & {
      components?: Record<
        string,
        {
          fadeOut: (cb?: () => void) => void;
          fadeIn: (cb?: () => void) => void;
        }
      >;
    };
    let finishFadeOut!: () => void;
    let finishFadeIn!: () => void;
    curtainEl.components = {
      "cv-camera-curtain": {
        fadeOut: (cb) => {
          finishFadeOut = cb!;
        },
        fadeIn: (cb) => {
          finishFadeIn = cb!;
        },
      },
    };

    const finishFadeOut_reticleSpy = vi.fn();
    (cursor as unknown as {
      components?: Record<string, { setAccentColor?: (hex: string) => void }>;
    }).components = {
      "cv-gaze-reticle": {
        setAccentColor: finishFadeOut_reticleSpy,
      },
    };

    expect(screen.transitionToRoom(RoomId.WIXARIKA)).toBe(true);
    expect(cursor.getAttribute("raycaster")).toBe("objects: none");
    expect(screen.getTransitionStateMachine().getState()).toBe(
      RoomTransitionState.FADING_OUT,
    );

    // Concurrent trigger while transition is in flight must be rejected
    expect(screen.transitionToRoom(RoomId.NAAYERI)).toBe(false);

    finishFadeOut();
    await vi.waitFor(() => {
      expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(RoomId.WIXARIKA);
    });
    expect(finishFadeOut_reticleSpy).toHaveBeenCalledWith("#D99B26");
    expect(loadedUrls).toEqual([
      "https://cdn.example.com/wix-stand-cover.jpg",
    ]);
    expect(screen.getTransitionStateMachine().getState()).toBe(
      RoomTransitionState.FADING_IN,
    );

    finishFadeIn();
    expect(screen.getTransitionStateMachine().getState()).toBe(
      RoomTransitionState.IDLE,
    );
    expect(cursor.getAttribute("raycaster")).toBe("objects: .clickable");
  });

  it("preserves 2D pointer mode across transitionToRoom fadeIn without re-enabling gaze cursor", async () => {
    screen.setViewMode("2d");
    screen.mount(container);
    screen.show();

    const curtainEl = camera.querySelector(
      `#${CAMERA_CURTAIN_ID}`,
    ) as HTMLElement & {
      components?: Record<
        string,
        {
          fadeOut: (cb?: () => void) => void;
          fadeIn: (cb?: () => void) => void;
        }
      >;
    };
    let finishFadeOut!: () => void;
    let finishFadeIn!: () => void;
    curtainEl.components = {
      "cv-camera-curtain": {
        fadeOut: (cb) => {
          finishFadeOut = cb!;
        },
        fadeIn: (cb) => {
          finishFadeIn = cb!;
        },
      },
    };

    const reticleSetViewMode = vi.fn();
    (cursor as unknown as {
      components?: Record<string, unknown>;
    }).components = {
      "cv-gaze-reticle": {
        setAccentColor: vi.fn(),
        setViewMode: reticleSetViewMode,
      },
    };

    expect(screen.transitionToRoom(RoomId.WIXARIKA)).toBe(true);
    const touchEl = scene.querySelector("#cv-touch-raycaster");
    expect(touchEl?.getAttribute("cv-touch-raycaster")).toBe("enabled: false");

    finishFadeOut();
    await vi.waitFor(() => {
      expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(RoomId.WIXARIKA);
    });

    finishFadeIn();
    expect(screen.getTransitionStateMachine().getState()).toBe(
      RoomTransitionState.IDLE,
    );
    expect(cursor.getAttribute("raycaster")).toBe("objects: none");
    expect(cursor.getAttribute("fuse")).toBe("false");
    expect(reticleSetViewMode).toHaveBeenLastCalledWith("2d");
    expect(touchEl?.getAttribute("cv-touch-raycaster")).toBe("enabled: true");
  });

  it("ignores cv-portal-activated events missing targetRoomId", () => {
    screen.mount(container);
    screen.show();

    scene.dispatchEvent(
      new CustomEvent(PORTAL_ACTIVATED_EVENT, {
        detail: { portalId: "broken-portal" },
        bubbles: true,
      }),
    );

    expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(RoomId.LOBBY);
    expect(screen.getTransitionStateMachine().getState()).toBe(
      RoomTransitionState.IDLE,
    );
  });

  it("orients #cv-camera-rig to 180 deg on first Lobby entry, faces 0 deg portals on return, and resets state on unmount", () => {
    const rig = document.createElement("a-entity");
    rig.setAttribute("id", "cv-camera-rig");
    (rig as HTMLElement & { object3D?: { rotation: { y: number } } }).object3D = {
      rotation: { y: 0 },
    };
    rig.appendChild(camera);
    scene.appendChild(rig);

    screen.mount(container);
    screen.show();

    // First entry into LOBBY faces 180 deg (+Z) toward Bienvenida / Nayarit welcome stands
    expect(rig.getAttribute("rotation")).toBe("0 180 0");
    expect((rig as HTMLElement & { object3D?: { rotation: { y: number } } }).object3D?.rotation.y).toBeCloseTo(
      Math.PI,
      5,
    );

    // Traverse into WIXARIKA, simulate VR head yaw = +45 deg, then return to LOBBY
    expect(screen.transitionToRoom(RoomId.WIXARIKA)).toBe(true);
    (camera as HTMLElement & { object3D?: { rotation: { y: number } } }).object3D = {
      rotation: { y: Math.PI / 4 },
    };
    expect(screen.transitionToRoom(RoomId.LOBBY)).toBe(true);
    expect(rig.getAttribute("rotation")).toBe("0 -45 0");

    // Unmount resets hasVisitedLobby so re-entry again faces 180 deg welcome stands
    screen.unmount();
    ExhibitRoomBuilder.teardownRoom(scene);
    const screenReentered = new ExperienceScreenView(() => {}, "2d");
    const lookControlsMock = {
      touchStarted: false,
      mouseDown: false,
      data: { touchEnabled: true, enabled: true },
      yawObject: { rotation: { y: 0.9 } },
      pitchObject: { rotation: { x: -0.25 } },
    };
    (camera as HTMLElement & { components?: Record<string, unknown> }).components = {
      "look-controls": lookControlsMock,
    };

    screenReentered.mount(container);
    screenReentered.show();
    expect(rig.getAttribute("rotation")).toBe("0 180 0");
    expect(lookControlsMock.yawObject.rotation.y).toBe(0);
    expect(lookControlsMock.pitchObject.rotation.x).toBe(0);

    expect(screenReentered.transitionToRoom(RoomId.ODAM)).toBe(true);
    lookControlsMock.yawObject.rotation.y = 1.1;
    expect(screenReentered.transitionToRoom(RoomId.LOBBY)).toBe(true);
    expect(rig.getAttribute("rotation")).toBe("0 0 0");
    expect(lookControlsMock.yawObject.rotation.y).toBe(0);
    screenReentered.unmount();
  });

  it("retainBackground pauses audio and stand video while preserving active room and preferences", () => {
    const map = new Map<string, string>();
    const prefs = new AudioPreferencesStore({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    });
    prefs.activateSound();

    const audioEngine = new AudioEngine({ preferencesStore: prefs });
    const deactivateSpy = vi.spyOn(audioEngine, "deactivateExperience");
    const videoController = {
      pauseIfPlaying: vi.fn(() => true),
      stopAndRelease: vi.fn(),
    };

    screen.unmount();
    screen = new ExperienceScreenView(
      () => {},
      "2d",
      undefined,
      undefined,
      undefined,
      prefs,
      audioEngine,
      videoController,
    );
    screen.mount(container);
    screen.show();
    screen.transitionToRoom(RoomId.WIXARIKA);

    screen.retainBackground();

    expect(deactivateSpy).toHaveBeenCalled();
    expect(videoController.pauseIfPlaying).toHaveBeenCalledTimes(1);
    expect(videoController.stopAndRelease).not.toHaveBeenCalled();
    expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(RoomId.WIXARIKA);
    expect(prefs.getPreferences().masterEnabled).toBe(true);
  });

  it("hide after an active session resets room, inspection, rig/camera, video, audio prefs, and listeners while pre-session hide preserves prefs", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => map.set(k, v),
      removeItem: (k: string) => map.delete(k),
    };
    const prefs = new AudioPreferencesStore(storage);
    prefs.activateSound();

    const audioEngine = new AudioEngine({ preferencesStore: prefs });
    const deactivateSpy = vi.spyOn(audioEngine, "deactivateExperience");
    const videoController = {
      pauseIfPlaying: vi.fn(() => true),
      stopAndRelease: vi.fn(),
    };

    const rig = document.createElement("a-entity");
    rig.setAttribute("id", "cv-camera-rig");
    (rig as HTMLElement & { object3D?: { rotation: { y: number } } }).object3D = {
      rotation: { y: 0 },
    };
    rig.appendChild(camera);
    scene.appendChild(rig);

    const lookControlsMock = {
      touchStarted: false,
      mouseDown: false,
      data: { touchEnabled: true, enabled: true },
      yawObject: { rotation: { y: 1.25 } },
      pitchObject: { rotation: { x: 0.4 } },
    };
    (camera as HTMLElement & { components?: Record<string, unknown> }).components = {
      "look-controls": lookControlsMock,
    };

    screen.unmount();
    screen = new ExperienceScreenView(
      () => {},
      "2d",
      undefined,
      undefined,
      undefined,
      prefs,
      audioEngine,
      videoController,
    );
    screen.mount(container);

    // Pre-session hide (before show() ever ran) must NOT wipe tutorial audio prefs
    screen.hide();
    expect(prefs.getPreferences().masterEnabled).toBe(true);
    expect(videoController.stopAndRelease).not.toHaveBeenCalled();

    // Start active session, transition to WIXARIKA, inspect exhibit, then hide()
    screen.show();
    expect(screen.transitionToRoom(RoomId.WIXARIKA)).toBe(true);
    const inspection = getSharedInspectionController();
    inspection.focus("exhibit-wixarika-artifact");
    expect(inspection.getState()).toBe(InspectionState.FOCUSING);

    screen.hide();

    expect(deactivateSpy).toHaveBeenCalled();
    expect(videoController.stopAndRelease).toHaveBeenCalledTimes(1);
    expect(prefs.getPreferences()).toEqual(DEFAULT_AUDIO_PREFERENCES);
    expect(storage.getItem(AUDIO_STORAGE_KEYS.PREFERENCES)).toBeNull();
    expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(DEFAULT_ROOM_ID);
    expect(screen.getTransitionStateMachine().getActiveRoomId()).toBe(DEFAULT_ROOM_ID);
    expect(inspection.getState()).toBe(InspectionState.IDLE);
    expect(rig.getAttribute("rotation")).toBe("0 0 0");
    expect(lookControlsMock.yawObject.rotation.y).toBe(0);
    expect(lookControlsMock.pitchObject.rotation.x).toBe(0);
    expect(camera.getAttribute("rotation")).toBe("0 0 0");
    expect(container.querySelector(".cv-badge")).toBeNull();

    // Detached portal listener should not trigger room transition after hide()
    scene.dispatchEvent(
      new CustomEvent<PortalActivatedEventDetail>(PORTAL_ACTIVATED_EVENT, {
        detail: { portalId: "portal-lobby-to-odam", targetRoomId: RoomId.ODAM },
        bubbles: true,
      }),
    );
    expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(DEFAULT_ROOM_ID);
  });

  it("resets mobile magicWindow look-controls deltas on first Lobby spawn and compensates async WebXR enter-vr pose", () => {
    const rig = document.createElement("a-entity");
    rig.setAttribute("id", "cv-camera-rig");
    (rig as HTMLElement & { object3D?: { rotation: { y: number } } }).object3D = {
      rotation: { y: 0 },
    };
    rig.appendChild(camera);
    scene.appendChild(rig);

    let headsetConnected = false;
    (
      scene as unknown as {
        checkHeadsetConnected?: () => boolean;
        enterVR?: () => Promise<void>;
      }
    ).checkHeadsetConnected = () => headsetConnected;
    (
      scene as unknown as { enterVR?: () => Promise<void> }
    ).enterVR = () => Promise.resolve();

    const lookControlsMock = {
      touchStarted: true,
      mouseDown: false,
      data: { touchEnabled: true, enabled: true },
      yawObject: { rotation: { y: 0.7 } },
      pitchObject: { rotation: { x: 0.2 } },
      magicWindowDeltaEuler: { x: 0.15, y: 1.4, z: -0.1 },
      magicWindowAbsoluteEuler: { x: 0.1, y: -2.1, z: 0 },
      previousMagicWindowYaw: -2.1 as number | undefined,
    };
    (camera as HTMLElement & { components?: Record<string, unknown> }).components = {
      "look-controls": lookControlsMock,
    };

    screen.unmount();
    screen = new ExperienceScreenView(() => {}, "vr");
    screen.mount(container);
    screen.show();

    // Mobile magic-window sensor accumulation from before entering Experience is zeroed on first Lobby spawn
    expect(rig.getAttribute("rotation")).toBe("0 180 0");
    expect(lookControlsMock.yawObject.rotation.y).toBe(0);
    expect(lookControlsMock.pitchObject.rotation.x).toBe(0);
    expect(lookControlsMock.magicWindowDeltaEuler.x).toBe(0);
    expect(lookControlsMock.magicWindowDeltaEuler.y).toBe(0);
    expect(lookControlsMock.magicWindowDeltaEuler.z).toBe(0);
    expect(lookControlsMock.previousMagicWindowYaw).toBeUndefined();

    // When async WebXR enter-vr delivers a non-zero initial mobile headset/Cardboard yaw (+60 deg),
    // #cv-camera-rig compensates to 120 deg so total world yaw remains 180 deg (+Z welcome panels)
    headsetConnected = true;
    const xrYaw = Math.PI / 3;
    (
      camera as HTMLElement & {
        object3D?: {
          rotation: { y: number };
          quaternion?: { x: number; y: number; z: number; w: number };
        };
      }
    ).object3D = {
      rotation: { y: 0 },
      quaternion: {
        x: 0,
        y: Math.sin(xrYaw / 2),
        z: 0,
        w: Math.cos(xrYaw / 2),
      },
    };
    scene.dispatchEvent(new CustomEvent("enter-vr", { bubbles: true }));

    expect(
      (rig as HTMLElement & { object3D?: { rotation: { y: number } } }).object3D?.rotation
        .y,
    ).toBeCloseTo((2 * Math.PI) / 3, 4);
    expect(rig.getAttribute("rotation")).toBe("0 120 0");
  });

  it("compensates delayed first WebXR pose delivered on scene.object3D.onBeforeRender and resets magicWindow on enterVR rejection", async () => {
    const rig = document.createElement("a-entity");
    rig.setAttribute("id", "cv-camera-rig");
    const rigUpdateMatrixWorld = vi.fn();
    (
      rig as HTMLElement & {
        object3D?: {
          rotation: { y: number };
          updateMatrix?: () => void;
          updateMatrixWorld?: (force?: boolean) => void;
        };
      }
    ).object3D = {
      rotation: { y: 0 },
      updateMatrix: vi.fn(),
      updateMatrixWorld: rigUpdateMatrixWorld,
    };
    rig.appendChild(camera);
    scene.appendChild(rig);

    const priorBeforeRender = vi.fn();
    const xrUpdateCamera = vi.fn();
    const camObj: {
      rotation: { y: number };
      quaternion: { x: number; y: number; z: number; w: number };
    } = {
      rotation: { y: 0 },
      quaternion: { x: 0, y: 0, z: 0, w: 1 },
    };
    (camera as HTMLElement & { object3D?: unknown }).object3D = camObj;
    (
      scene as unknown as {
        object3D?: { onBeforeRender?: () => void };
        checkHeadsetConnected?: () => boolean;
        enterVR?: () => Promise<void>;
        camera?: unknown;
        renderer?: unknown;
      }
    ).object3D = { onBeforeRender: priorBeforeRender };
    (
      scene as unknown as { checkHeadsetConnected?: () => boolean }
    ).checkHeadsetConnected = () => true;
    (
      scene as unknown as { enterVR?: () => Promise<void> }
    ).enterVR = () => Promise.resolve();
    (scene as unknown as { camera?: unknown }).camera = { id: "persp-cam" };
    (scene as unknown as { renderer?: unknown }).renderer = {
      xr: { isPresenting: true, updateCamera: xrUpdateCamera },
    };

    screen.unmount();
    screen = new ExperienceScreenView(() => {}, "vr");
    screen.mount(container);
    screen.show();

    // WebXR enter-vr fires BEFORE first XRFrame delivers non-zero pose (quaternion still identity)
    scene.dispatchEvent(new CustomEvent("enter-vr", { bubbles: true }));
    expect(rig.getAttribute("rotation")).toBe("0 180 0");

    // XR frame 1 still at 0 yaw; prior onBeforeRender preserved
    const sceneObj = (
      scene as unknown as { object3D: { onBeforeRender: () => void } }
    ).object3D;
    sceneObj.onBeforeRender();
    expect(priorBeforeRender).toHaveBeenCalledTimes(1);
    expect(rig.getAttribute("rotation")).toBe("0 180 0");

    // XR frame 2 delivers initial Cardboard/WebXR +90 deg local yaw: compensates rig to 90 deg and updates matrixWorld
    const xrYaw = Math.PI / 2;
    camObj.quaternion = {
      x: 0,
      y: Math.sin(xrYaw / 2),
      z: 0,
      w: Math.cos(xrYaw / 2),
    };
    sceneObj.onBeforeRender();

    expect(rig.getAttribute("rotation")).toBe("0 90 0");
    expect(rigUpdateMatrixWorld).toHaveBeenCalledWith(true);
    expect(xrUpdateCamera).toHaveBeenCalledWith({ id: "persp-cam" });
    expect(sceneObj.onBeforeRender).toBe(priorBeforeRender);

    // Rejected enterVR fallback also zeroes any magicWindow delta accrued while pending
    screen.unmount();
    const lookControlsMock = {
      yawObject: { rotation: { y: 0.4 } },
      pitchObject: { rotation: { x: 0.1 } },
      magicWindowDeltaEuler: { x: 0, y: 1.2, z: 0 },
      previousMagicWindowYaw: 1.2 as number | undefined,
    };
    (camera as HTMLElement & { components?: Record<string, unknown> }).components = {
      "look-controls": lookControlsMock,
    };
    let rejectEnterVr!: (reason?: unknown) => void;
    (
      scene as unknown as { enterVR?: () => Promise<void> }
    ).enterVR = () =>
      new Promise<void>((_resolve, reject) => {
        rejectEnterVr = reject;
      });
    screen = new ExperienceScreenView(() => {}, "vr");
    screen.mount(container);
    screen.show();
    lookControlsMock.magicWindowDeltaEuler.y = 0.85;
    lookControlsMock.previousMagicWindowYaw = 0.85;
    rejectEnterVr(new Error("WebXR unavailable"));
    await Promise.resolve();
    await Promise.resolve();
    expect(lookControlsMock.magicWindowDeltaEuler.y).toBe(0);
    expect(lookControlsMock.previousMagicWindowYaw).toBeUndefined();
    expect(rig.getAttribute("rotation")).toBe("0 180 0");
  });
});
