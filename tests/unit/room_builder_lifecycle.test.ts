import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { ExhibitRoomBuilder } from "../../src/experience/room-builder";
import { RoomId } from "../../src/experience/types";
import {
  DEFAULT_ROOM_ID,
  DISPOSABLE_TEXTURE_SLOTS,
  ExhibitMediaType,
  InspectionState,
  ROOM_DEFINITIONS,
  ROOM_PORTAL_ACCENTS,
  ROOM_SIGNAGE_TOKENS,
  VESTIBULE_CANOPY_TOKENS,
} from "../../src/experience/constants";
import { PARTNER_LOGOS } from "../../src/screens/constants";
import { StandId, VESTIBULE_STATIC_ASSETS } from "../../src/shared/room-catalog";
import type { RoomMediaProvider, StandMediaItem } from "../../src/experience/media-types";
import {
  getSharedVideoController,
  setSharedVideoController,
  SharedVideoController,
} from "../../src/experience/shared-video-controller";
import {
  getSharedInspectionController,
  setSharedInspectionController,
} from "../../src/experience/components/inspectable";

class MockPbrObject3D {
  public geometryDisposed = false;
  public materialDisposed = false;
  public readonly slotDisposals: Record<string, boolean> = {};

  public geometry = {
    dispose: () => {
      this.geometryDisposed = true;
    },
  };

  public material: Record<string, unknown>;

  constructor() {
    const mat: Record<string, unknown> = {
      dispose: () => {
        this.materialDisposed = true;
      },
    };
    for (const slot of DISPOSABLE_TEXTURE_SLOTS) {
      this.slotDisposals[slot] = false;
      mat[slot] = {
        dispose: () => {
          this.slotDisposals[slot] = true;
        },
      };
    }
    this.material = mat;
  }

  public traverse(cb: (node: unknown) => void): void {
    cb(this);
  }
}

describe("ExhibitRoomBuilder Lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    const resetScene = document.createElement("a-scene");
    ExhibitRoomBuilder.mountRoom(resetScene, RoomId.LOBBY);
    setSharedInspectionController(null);
    setSharedVideoController(new SharedVideoController());
    delete (globalThis as unknown as { AFRAME?: unknown }).AFRAME;
  });

  it("mountRoom renders LOBBY with 4 cultural portals, accent colors, 2 stands, and procedural preset without legacy skybox src", () => {
    const scene = document.createElement("a-scene");
    const sky = document.createElement("a-sky");
    scene.appendChild(sky);

    const roomEl = ExhibitRoomBuilder.mountRoom(scene, RoomId.LOBBY);
    expect(roomEl.getAttribute("id")).toBe(ExhibitRoomBuilder.ROOM_CONTAINER_ID);
    expect(roomEl.getAttribute("data-room-id")).toBe(RoomId.LOBBY);
    expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(RoomId.LOBBY);

    expect(sky.getAttribute("src")).toBeNull();

    const wixarikaPortal = roomEl.querySelector("#portal-lobby-to-wixarika");
    expect(wixarikaPortal).not.toBeNull();
    expect(roomEl.querySelector("#portal-lobby-to-naayeri")).not.toBeNull();
    expect(roomEl.querySelector("#portal-lobby-to-odam")).not.toBeNull();
    expect(roomEl.querySelector("#portal-lobby-to-mexicanero")).not.toBeNull();

    const portalPillars = wixarikaPortal?.querySelectorAll("a-box");
    expect(portalPillars?.[0]?.getAttribute("color")).toBe(
      ROOM_PORTAL_ACCENTS[RoomId.WIXARIKA],
    );

    expect(roomEl.querySelector("#stand-lobby-bienvenida")).not.toBeNull();
    expect(roomEl.querySelector("#stand-lobby-nayarit")).not.toBeNull();
  });

  it("disposes all PBR texture channels across single/array materials when swapping from LOBBY to WIXARIKA", () => {
    const scene = document.createElement("a-scene");
    const sky = document.createElement("a-sky");
    scene.appendChild(sky);

    const room1 = ExhibitRoomBuilder.mountRoom(scene, RoomId.LOBBY);
    const mockObj3D = new MockPbrObject3D();
    (room1 as unknown as { object3D: MockPbrObject3D }).object3D = mockObj3D;

    let arrayMatDisposed = false;
    let arrayNormalDisposed = false;
    const childWithArrayMat = document.createElement("a-entity");
    (childWithArrayMat as unknown as { object3D: unknown }).object3D = {
      traverse: (cb: (n: unknown) => void) =>
        cb({
          material: [
            {
              dispose: () => {
                arrayMatDisposed = true;
              },
              normalMap: {
                dispose: () => {
                  arrayNormalDisposed = true;
                },
              },
            },
          ],
        }),
    };
    room1.appendChild(childWithArrayMat);

    const room2 = ExhibitRoomBuilder.mountRoom(scene, RoomId.WIXARIKA);
    expect(room2).not.toBe(room1);
    expect(room2.getAttribute("data-room-id")).toBe(RoomId.WIXARIKA);
    expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(RoomId.WIXARIKA);

    expect(mockObj3D.geometryDisposed).toBe(true);
    expect(mockObj3D.materialDisposed).toBe(true);
    for (const slot of DISPOSABLE_TEXTURE_SLOTS) {
      expect(mockObj3D.slotDisposals[slot]).toBe(true);
    }
    expect(arrayMatDisposed).toBe(true);
    expect(arrayNormalDisposed).toBe(true);

    expect(room2.querySelector("#portal-wixarika-to-lobby")).not.toBeNull();
    expect(room2.querySelector("#exhibit-wixarika-artifact")).not.toBeNull();
    expect(room2.querySelector("#stand-wixarika-vestimenta")).not.toBeNull();
    expect(getSharedInspectionController().getAllExhibits()).toHaveLength(
      ROOM_DEFINITIONS[RoomId.WIXARIKA].exhibits.length,
    );
  });

  it("ensureRoom reuses existing room without duplicating DOM", () => {
    const scene = document.createElement("a-scene");
    const room1 = ExhibitRoomBuilder.ensureRoom(scene, "vr");
    const room2 = ExhibitRoomBuilder.ensureRoom(scene, "2d");

    expect(room2).toBe(room1);
  });

  it("teardownRoom removes room container from scene", () => {
    const scene = document.createElement("a-scene");
    ExhibitRoomBuilder.mountRoom(scene, RoomId.LOBBY);
    expect(
      scene.querySelector(`#${ExhibitRoomBuilder.ROOM_CONTAINER_ID}`),
    ).not.toBeNull();

    ExhibitRoomBuilder.teardownRoom(scene);
    expect(
      scene.querySelector(`#${ExhibitRoomBuilder.ROOM_CONTAINER_ID}`),
    ).toBeNull();
  });

  it("waitForRoomReady resolves on room loaded and double rAF without waiting for a-sky materialtextureloaded", async () => {
    expect(await ExhibitRoomBuilder.waitForRoomReady(null, null)).toBe(true);

    (globalThis as unknown as { AFRAME: unknown }).AFRAME = {};

    const roomGroup = document.createElement("a-entity") as HTMLElement & {
      hasLoaded: boolean;
    };
    roomGroup.hasLoaded = false;
    const stalledSky = document.createElement("a-sky");

    const promise = ExhibitRoomBuilder.waitForRoomReady(roomGroup, stalledSky, 5000);
    roomGroup.dispatchEvent(new Event("loaded"));
    await vi.runAllTimersAsync();

    expect(await promise).toBe(true);
  });

  it("mounts cv-media-stand entities from injected RoomMediaProvider and releases SharedVideoController on teardown", () => {
    const sampleItems: StandMediaItem[] = [
      {
        id: "gastro-1",
        roomId: RoomId.NAAYERI,
        standId: StandId.GASTRONOMIA,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Platillo Tradicional",
        creatorName: "Elena",
        description: "Gastronomía Náayeri.",
        mediaUrl: "https://cdn.example.com/gastro-1.jpg",
        sortOrder: 0,
      },
      {
        id: "gastro-2",
        roomId: RoomId.NAAYERI,
        standId: StandId.GASTRONOMIA,
        mediaType: ExhibitMediaType.VIDEO_2D,
        title: "Preparación",
        creatorName: "Elena",
        description: "Video de preparación.",
        mediaUrl: "https://cdn.example.com/gastro-2.mp4",
        posterUrl: "https://cdn.example.com/gastro-2.jpg",
        sortOrder: 1,
      },
    ];

    const mediaProvider: RoomMediaProvider = {
      getStandItems: (roomId, standId) =>
        roomId === RoomId.NAAYERI && standId === StandId.GASTRONOMIA ? sampleItems : [],
    };

    const videoController = new SharedVideoController();
    const stopSpy = vi.spyOn(videoController, "stopAndRelease");
    setSharedVideoController(videoController);

    const scene = document.createElement("a-scene");
    const roomEl = (ExhibitRoomBuilder.mountRoom as unknown as (
      sceneEl: HTMLElement,
      roomId: RoomId,
      viewMode: string,
      provider: RoomMediaProvider,
    ) => HTMLElement)(scene, RoomId.NAAYERI, "vr", mediaProvider);

    const standNodes = roomEl.querySelectorAll("[cv-media-stand]");
    expect(standNodes).toHaveLength(5);

    const gastroStand = roomEl.querySelector("#stand-naayeri-gastronomia") as
      | (HTMLElement & { standItems?: StandMediaItem[] })
      | null;
    const arteStand = roomEl.querySelector("#stand-naayeri-arte") as
      | (HTMLElement & { standItems?: StandMediaItem[] })
      | null;

    expect(gastroStand?.standItems).toHaveLength(2);
    expect(arteStand?.standItems).toEqual([]);
    expect(getSharedInspectionController().getAllExhibits()).toHaveLength(
      ROOM_DEFINITIONS[RoomId.NAAYERI].exhibits.length + 1,
    );

    const envEl = roomEl.querySelector("[cv-room-environment]");
    expect(envEl).not.toBeNull();
    expect(envEl?.getAttribute("cv-room-environment")).toContain(RoomId.NAAYERI);

    const instancedDispose = vi.fn();
    const envGeoDispose = vi.fn();
    const envTexDispose = vi.fn();
    const envMatDispose = vi.fn();
    (roomEl as unknown as { object3D?: unknown }).object3D = {
      traverse: (cb: (node: unknown) => void) => {
        cb({
          geometry: envGeoDispose ? { dispose: envGeoDispose } : undefined,
          material: { dispose: envMatDispose, map: { dispose: envTexDispose } },
          dispose: instancedDispose,
        });
      },
    };

    ExhibitRoomBuilder.teardownRoom(scene);
    expect(instancedDispose).toHaveBeenCalledTimes(1);
    expect(envGeoDispose).toHaveBeenCalledTimes(1);
    expect(envMatDispose).toHaveBeenCalledTimes(1);
    expect(envTexDispose).toHaveBeenCalledTimes(1);
    expect(stopSpy).toHaveBeenCalled();
    expect(getSharedVideoController()).toBe(videoController);
  });

  it("removes legacy <a-sky> and fallback <a-light> elements from index.html", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const html = fs.readFileSync(
      path.resolve(process.cwd(), "index.html"),
      "utf-8",
    );
    expect(html).not.toMatch(/<a-sky\b/i);
    expect(html).not.toMatch(/<a-light\b/i);
  });

  it("bakes room PCF shadow map once on waitForRoomReady and attaches .cv-contact-shadow decals to movable stands and models", async () => {
    const shadowMap = {
      enabled: false,
      type: 0,
      autoUpdate: true,
      needsUpdate: false,
    };
    const scene = document.createElement("a-scene") as HTMLElement & {
      renderer?: unknown;
    };
    scene.renderer = { shadowMap };

    const roomEl = ExhibitRoomBuilder.mountRoom(scene, RoomId.WIXARIKA, "vr");

    expect(roomEl.querySelector(".cv-contact-shadow")).not.toBeNull();

    await ExhibitRoomBuilder.waitForRoomReady(roomEl, 100);

    expect(shadowMap.enabled).toBe(true);
    expect(shadowMap.autoUpdate).toBe(false);
    expect(shadowMap.needsUpdate).toBe(true);

    // Triggering async model-loaded re-bakes shadows cleanly without enabling autoUpdate
    shadowMap.needsUpdate = false;
    roomEl.dispatchEvent(new CustomEvent("model-loaded", { bubbles: true }));
    expect(shadowMap.needsUpdate).toBe(true);
    expect(shadowMap.autoUpdate).toBe(false);

    ExhibitRoomBuilder.teardownRoom(scene);
  });

  it("renders MODEL_3D fallback geometric sculptures in ExhibitRoomBuilder and cv-glb-model using lit shader: lambert", async () => {
    const { createGlbModelComponentDefinition } = await import(
      "../../src/experience/components/glb-model"
    );

    const glbEl = document.createElement("a-entity");
    const glbDef = createGlbModelComponentDefinition();
    const glbInstance = Object.create(glbDef);
    glbInstance.el = glbEl;
    glbInstance.data = { src: "", maxExtent: 1.05 };
    glbInstance.init();

    for (const tag of ["a-sphere", "a-cone", "a-ring"]) {
      expect(glbEl.querySelector(tag)?.getAttribute("material")).toContain(
        "shader: lambert",
      );
    }
    glbInstance.remove();

    const exhibitEl = ExhibitRoomBuilder.createExhibitEntity(
      {
        id: "test-fallback-sculpture",
        title: "Escultura",
        description: "Fallback 3D",
        mediaType: ExhibitMediaType.MODEL_3D,
        galleryPosition: { x: 0, y: 1.2, z: -2.8 },
        galleryRotation: { x: 0, y: 0, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
      "vr",
    );
    const modelContainer = exhibitEl.querySelector(".cv-inspectable-model");
    expect(modelContainer).not.toBeNull();
    expect(modelContainer?.classList.contains("clickable")).toBe(true);
    expect(modelContainer?.querySelector(".cv-model-pedestal")).toBeNull();
    const fallbackModelSphere = modelContainer?.querySelector("a-sphere");
    const fallbackModelCone = modelContainer?.querySelector("a-cone");
    const fallbackModelRing = modelContainer?.querySelector("a-ring");
    expect(fallbackModelSphere?.getAttribute("material")).toContain("shader: lambert");
    expect(fallbackModelCone?.getAttribute("material")).toContain("shader: lambert");
    expect(fallbackModelRing?.getAttribute("material")).toContain("shader: lambert");
  });

  it("resetToDefaultRoom tears down active room, aborts active inspection, and resets activeRoomId to DEFAULT_ROOM_ID", () => {
    const scene = document.createElement("a-scene");
    ExhibitRoomBuilder.mountRoom(scene, RoomId.WIXARIKA, "vr");
    expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(RoomId.WIXARIKA);

    const inspection = getSharedInspectionController();
    inspection.focus("exhibit-wixarika-artifact");
    expect(inspection.getState()).toBe(InspectionState.FOCUSING);

    ExhibitRoomBuilder.resetToDefaultRoom(scene);

    expect(scene.querySelector(`#${ExhibitRoomBuilder.ROOM_CONTAINER_ID}`)).toBeNull();
    expect(inspection.getState()).toBe(InspectionState.IDLE);
    expect(inspection.getActiveExhibit()).toBeNull();
    expect(ExhibitRoomBuilder.getActiveRoomId()).toBe(DEFAULT_ROOM_ID);
  });

  it("mounts static Vestibule stands with mode-specific assets regardless of dynamic RoomMediaProvider overrides", () => {
    const scene = document.createElement("a-scene");
    const overridingProvider: RoomMediaProvider = {
      getStandItems: () => [
        {
          id: "override-1",
          roomId: RoomId.LOBBY,
          standId: StandId.BIENVENIDA,
          mediaType: ExhibitMediaType.IMAGE_2D,
          title: "Override",
          creatorName: "Admin",
          description: "Should be ignored",
          mediaUrl: "https://cdn.example.com/override.webp",
          sortOrder: 0,
        },
      ],
    };

    const vrRoom = ExhibitRoomBuilder.mountRoom(
      scene,
      RoomId.LOBBY,
      "vr",
      overridingProvider,
    );
    const vrBienvenida = vrRoom.querySelector("#stand-lobby-bienvenida") as
      | (HTMLElement & { standItems?: StandMediaItem[] })
      | null;
    const vrNayarit = vrRoom.querySelector("#stand-lobby-nayarit") as
      | (HTMLElement & { standItems?: StandMediaItem[] })
      | null;

    expect(vrBienvenida?.standItems).toHaveLength(1);
    expect(vrBienvenida?.standItems?.[0]?.presentationMode).toBe("STATIC_SINGLE");
    expect(vrBienvenida?.standItems?.[0]?.mediaUrl).toBe(
      VESTIBULE_STATIC_ASSETS.BIENVENIDA_VR,
    );
    expect(vrNayarit?.standItems).toHaveLength(1);
    expect(vrNayarit?.standItems?.[0]?.mediaUrl).toBe(
      VESTIBULE_STATIC_ASSETS.NAYARIT_CULTURES,
    );

    const touchRoom = ExhibitRoomBuilder.mountRoom(
      scene,
      RoomId.LOBBY,
      "2d",
      overridingProvider,
    );
    const touchBienvenida = touchRoom.querySelector("#stand-lobby-bienvenida") as
      | (HTMLElement & { standItems?: StandMediaItem[] })
      | null;
    expect(touchBienvenida?.standItems?.[0]?.mediaUrl).toBe(
      VESTIBULE_STATIC_ASSETS.BIENVENIDA_2D,
    );
  });

  it("mounts non-clickable suspended institutional partner canopy overhead in LOBBY only and omits it in cultural rooms", () => {
    const scene = document.createElement("a-scene");
    const lobbyRoom = ExhibitRoomBuilder.mountRoom(scene, RoomId.LOBBY, "vr");

    const canopy = lobbyRoom.querySelector("#cv-vestibule-partner-canopy");
    expect(canopy).not.toBeNull();
    expect(canopy?.getAttribute("position")).toBe(
      `0 ${VESTIBULE_CANOPY_TOKENS.ELEVATION_Y_M} ${VESTIBULE_CANOPY_TOKENS.OFFSET_Z_M}`,
    );
    expect(VESTIBULE_CANOPY_TOKENS.OFFSET_Z_M).toBeGreaterThan(0);
    expect(canopy?.classList.contains("clickable")).toBe(false);
    expect(canopy?.querySelectorAll(".clickable")).toHaveLength(0);

    const logoPlanes = Array.from(
      canopy?.querySelectorAll(".cv-vestibule-partner-logo") ?? [],
    );
    expect(logoPlanes).toHaveLength(PARTNER_LOGOS.length);
    const renderedSrcs = logoPlanes.map((el) => el.getAttribute("src"));
    for (const partner of PARTNER_LOGOS) {
      expect(renderedSrcs).toContain(partner.src);
    }

    const cecanPlane = canopy?.querySelector('[data-partner-id="cecan-nayarit"]');
    const solonPlane = canopy?.querySelector('[data-partner-id="solon-arguello"]');
    const ittepicPlane = canopy?.querySelector('[data-partner-id="ittepic"]');
    const getPosX = (el: Element | null | undefined) =>
      Number((el?.getAttribute("position") ?? "0 0 0").split(" ")[0]);
    expect(getPosX(cecanPlane)).toBeLessThan(getPosX(solonPlane));
    expect(getPosX(solonPlane)).toBeLessThan(getPosX(ittepicPlane));

    const emblemHalo = canopy?.querySelector(".cv-vestibule-partner-emblem-halo");
    expect(emblemHalo).not.toBeNull();
    expect(VESTIBULE_CANOPY_TOKENS.EMBLEM_HALO_OPACITY).toBeLessThanOrEqual(0.3);

    const wixarikaRoom = ExhibitRoomBuilder.mountRoom(scene, RoomId.WIXARIKA, "vr");
    expect(wixarikaRoom.querySelector("#cv-vestibule-partner-canopy")).toBeNull();
  });

  it("mounts non-clickable 'Culturas Vivas de Nayarit' heading canopy overhead in LOBBY -Z portal arc only", () => {
    const scene = document.createElement("a-scene");
    const lobbyRoom = ExhibitRoomBuilder.mountRoom(scene, RoomId.LOBBY, "vr");

    const portalsCanopy = lobbyRoom.querySelector("#cv-vestibule-portals-canopy");
    expect(portalsCanopy).not.toBeNull();
    const posParts = (portalsCanopy?.getAttribute("position") ?? "0 0 0")
      .split(/\s+/)
      .map(Number);
    expect(posParts[1]).toBeGreaterThan(3.16);
    expect(posParts[2]).toBeLessThan(0);
    const rotParts = (portalsCanopy?.getAttribute("rotation") ?? "0 0 0")
      .split(/\s+/)
      .map(Number);
    expect(rotParts[0]).toBeGreaterThan(0);
    expect(rotParts[1]).toBe(0);
    expect(portalsCanopy?.classList.contains("clickable")).toBe(false);
    expect(portalsCanopy?.querySelectorAll(".clickable")).toHaveLength(0);

    const headingText = portalsCanopy?.querySelector("[cv-canvas-text]");
    expect(headingText).not.toBeNull();
    expect(headingText?.getAttribute("value")).toBe("Culturas Vivas de Nayarit");
    expect(ROOM_SIGNAGE_TOKENS.VESTIBULE_PORTALS.ELEVATION_Y_M).toBe(3.55);
    expect(ROOM_SIGNAGE_TOKENS.VESTIBULE_PORTALS.HEIGHT_M).toBe(0.67);
    expect(ROOM_SIGNAGE_TOKENS.VESTIBULE_PORTALS.FONT_SIZE_PX).toBe(91);
    expect(ROOM_SIGNAGE_TOKENS.VESTIBULE_PORTALS.CANVAS_HEIGHT).toBe(268);

    const wixarikaRoom = ExhibitRoomBuilder.mountRoom(scene, RoomId.WIXARIKA, "vr");
    expect(wixarikaRoom.querySelector("#cv-vestibule-portals-canopy")).toBeNull();
  });

  it("mounts non-clickable room entrance confirmation canopy overhead in cultural rooms -Z sightline and omits in LOBBY", () => {
    const scene = document.createElement("a-scene");
    const lobbyRoom = ExhibitRoomBuilder.mountRoom(scene, RoomId.LOBBY, "vr");
    expect(lobbyRoom.querySelector("#cv-room-entrance-canopy")).toBeNull();

    for (const [roomId, expectedTitle] of [
      [RoomId.WIXARIKA, "Cultura Wixárika"],
      [RoomId.NAAYERI, "Cultura Náayeri"],
      [RoomId.ODAM, "Cultura O'dam"],
      [RoomId.MEXICANERO, "Cultura Mexhikan"],
    ] as const) {
      const cultureRoom = ExhibitRoomBuilder.mountRoom(scene, roomId, "vr");
      const canopy = cultureRoom.querySelector("#cv-room-entrance-canopy");
      expect(canopy).not.toBeNull();
      expect(canopy?.getAttribute("position")).toBe("0 2.9 -2.25");
      expect(canopy?.getAttribute("rotation")).toBe("30 0 0");
      expect(ROOM_SIGNAGE_TOKENS.CULTURE_ENTRANCE.ELEVATION_Y_M).toBe(2.9);
      expect(ROOM_SIGNAGE_TOKENS.CULTURE_ENTRANCE.HEIGHT_M).toBe(0.72);
      expect(ROOM_SIGNAGE_TOKENS.CULTURE_ENTRANCE.FONT_SIZE_PX).toBe(91);
      expect(ROOM_SIGNAGE_TOKENS.CULTURE_ENTRANCE.CANVAS_HEIGHT).toBe(268);
      expect(ROOM_SIGNAGE_TOKENS.CULTURE_ENTRANCE.SUSPENSION_ROD_HEIGHT_M).toBe(1.4);
      expect(canopy?.classList.contains("clickable")).toBe(false);
      expect(canopy?.querySelectorAll(".clickable")).toHaveLength(0);
      expect(canopy?.querySelector("[cv-canvas-text]")?.getAttribute("value")).toBe(
        expectedTitle,
      );
      expect(
        canopy?.querySelector("[cv-canvas-text]")?.getAttribute("cv-canvas-text"),
      ).toContain("fontSizePx: 91");
    }
  });

  it("wires RoomMediaProvider.getPortalCoverUrl into LOBBY portal entities", () => {
    const scene = document.createElement("a-scene");
    const mediaProvider: RoomMediaProvider = {
      getStandItems: () => [],
      getPortalCoverUrl: (roomId) =>
        roomId === RoomId.WIXARIKA
          ? "https://cdn.example.com/portals/wixarika.webp"
          : null,
    } as RoomMediaProvider & { getPortalCoverUrl: (r: RoomId) => string | null };

    const lobbyRoom = ExhibitRoomBuilder.mountRoom(
      scene,
      RoomId.LOBBY,
      "vr",
      mediaProvider,
    );

    const wixarikaPortal = lobbyRoom.querySelector("#portal-lobby-to-wixarika");
    const odamPortal = lobbyRoom.querySelector("#portal-lobby-to-odam");
    expect(
      wixarikaPortal?.querySelector(".cv-portal-cover-image")?.getAttribute("src"),
    ).toBe("https://cdn.example.com/portals/wixarika.webp");
    expect(odamPortal?.querySelector(".cv-portal-cover-image")).toBeNull();
  });

  it("waitForRoomReady awaits portal cover materialtextureloaded before resolving", async () => {
    (globalThis as unknown as { AFRAME: unknown }).AFRAME = {};
    const roomGroup = document.createElement("a-entity") as HTMLElement & {
      hasLoaded: boolean;
    };
    roomGroup.hasLoaded = true;

    const coverPlane = document.createElement("a-plane");
    coverPlane.setAttribute("class", "cv-portal-cover-image");
    coverPlane.setAttribute("src", "https://cdn.example.com/portals/wixarika.webp");
    roomGroup.appendChild(coverPlane);

    let resolved = false;
    const readyPromise = ExhibitRoomBuilder.waitForRoomReady(roomGroup, null, 2000).then(
      (res) => {
        resolved = true;
        return res;
      },
    );

    await vi.advanceTimersByTimeAsync(100);
    expect(resolved).toBe(false);

    coverPlane.dispatchEvent(new Event("materialtextureloaded"));
    await vi.runAllTimersAsync();
    expect(await readyPromise).toBe(true);
    expect(resolved).toBe(true);
  });

  it("mounts physical VR menu pedestal in LOBBY ahead of initial spawn and in cultural rooms beside return portal synced to viewMode", async () => {
    const { ROOM_LAYOUT_TOKENS, VR_MENU_PEDESTAL_TOKENS } = await import(
      "../../src/experience/constants"
    );
    const {
      resolveVrMenuPedestalPlacement,
      VR_MENU_PEDESTAL_ACTIVATED_EVENT,
      createVrMenuPedestalComponentDefinition,
    } = await import("../../src/experience/components/vr-menu-pedestal");

    expect(VR_MENU_PEDESTAL_TOKENS.LOBBY_RADIUS_M).toBe(
      ROOM_LAYOUT_TOKENS.RING_RADIUS_M,
    );
    expect(resolveVrMenuPedestalPlacement(RoomId.LOBBY)).toEqual({
      position: { x: 0, y: 0, z: ROOM_LAYOUT_TOKENS.RING_RADIUS_M },
      rotation: { x: 0, y: 180, z: 0 },
    });

    const scene = document.createElement("a-scene");
    const lobbyVr = ExhibitRoomBuilder.mountRoom(scene, RoomId.LOBBY, "vr");
    const lobbyPedestal = lobbyVr.querySelector(
      `#${VR_MENU_PEDESTAL_TOKENS.CONTAINER_ID}`,
    );
    const lobbyBtn = lobbyVr.querySelector(
      `#${VR_MENU_PEDESTAL_TOKENS.BUTTON_ID}`,
    );
    expect(lobbyPedestal).not.toBeNull();
    expect(lobbyPedestal?.getAttribute("visible")).toBe("true");
    expect(lobbyPedestal?.getAttribute("position")).toBe(
      `0 0 ${VR_MENU_PEDESTAL_TOKENS.LOBBY_RADIUS_M}`,
    );
    expect(lobbyBtn?.classList.contains("clickable")).toBe(true);
    expect(lobbyBtn?.getAttribute("material")).not.toContain("opacity:");
    expect(lobbyBtn?.getAttribute("material")).toContain("emissive:");
    const lobbyLabel = lobbyBtn?.querySelector("[cv-canvas-text]");
    expect(lobbyLabel?.getAttribute("value")).toBe("Ajustes");
    expect(lobbyLabel?.getAttribute("material")).toContain("depthWrite: false");

    // Pedestal blocks and contact shadow are removed, leaving only the enlarged floating button
    expect(lobbyPedestal?.querySelector(".cv-vr-menu-pedestal-base")).toBeNull();
    expect(lobbyPedestal?.querySelector(".cv-vr-menu-pedestal-shaft")).toBeNull();
    expect(lobbyPedestal?.querySelector(".cv-vr-menu-pedestal-cap")).toBeNull();
    expect(lobbyPedestal?.querySelector(".cv-vr-menu-pedestal-riser")).toBeNull();
    expect(lobbyPedestal?.querySelector(".cv-contact-shadow")).toBeNull();
    expect(VR_MENU_PEDESTAL_TOKENS.BUTTON_WIDTH_M).toBeGreaterThanOrEqual(0.6);
    expect(VR_MENU_PEDESTAL_TOKENS.BUTTON_HEIGHT_M).toBeGreaterThanOrEqual(0.26);

    // Component click on Lobby pedestal button emits VR_MENU_PEDESTAL_ACTIVATED_EVENT
    const def = createVrMenuPedestalComponentDefinition();
    const compInstance = Object.create(def);
    compInstance.el = lobbyBtn as HTMLElement;
    compInstance.init();
    const basePedestalMat = lobbyBtn?.getAttribute("material") ?? "";
    lobbyBtn?.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
    expect(lobbyBtn?.getAttribute("material")).not.toBe(basePedestalMat);
    lobbyBtn?.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
    expect(lobbyBtn?.getAttribute("material")).toBe(basePedestalMat);
    let activatedCount = 0;
    lobbyVr.addEventListener(VR_MENU_PEDESTAL_ACTIVATED_EVENT, () => {
      activatedCount += 1;
    });
    lobbyBtn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(activatedCount).toBe(1);
    compInstance.remove();

    // Cultural rooms omit the 3D physical Ajustes pedestal completely
    for (const cultureRoomId of [
      RoomId.WIXARIKA,
      RoomId.NAAYERI,
      RoomId.ODAM,
      RoomId.MEXICANERO,
    ]) {
      const cultureVr = ExhibitRoomBuilder.mountRoom(scene, cultureRoomId, "vr");
      expect(
        cultureVr.querySelector(`#${VR_MENU_PEDESTAL_TOKENS.CONTAINER_ID}`),
      ).toBeNull();
      expect(
        cultureVr.querySelector(`#${VR_MENU_PEDESTAL_TOKENS.BUTTON_ID}`),
      ).toBeNull();
    }

    // 2D mode hides pedestal and removes .clickable
    const lobby2d = ExhibitRoomBuilder.mountRoom(scene, RoomId.LOBBY, "2d");
    const pedestal2d = lobby2d.querySelector(
      `#${VR_MENU_PEDESTAL_TOKENS.CONTAINER_ID}`,
    );
    const btn2d = lobby2d.querySelector(`#${VR_MENU_PEDESTAL_TOKENS.BUTTON_ID}`);
    expect(pedestal2d?.getAttribute("visible")).toBe("false");
    expect(btn2d?.classList.contains("clickable")).toBe(false);
  });

  it("selects optional performanceModelUrl in Performance Mode and falls back to primary modelUrl when absent", async () => {
    const { PERFORMANCE_MODE } = await import("../../src/experience/constants");
    const {
      PerformancePreferencesStore,
      setSharedPerformancePreferencesStore,
    } = await import("../../src/experience/performance-preferences-store");

    const map = new Map<string, string>();
    const perfStore = new PerformancePreferencesStore({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    });
    setSharedPerformancePreferencesStore(perfStore);

    try {
      perfStore.setMode(PERFORMANCE_MODE.PERFORMANCE);
      const withLod = ExhibitRoomBuilder.createExhibitEntity(
        {
          id: "lod-test",
          title: "Artefacto",
          description: "Desc",
          mediaType: ExhibitMediaType.MODEL_3D,
          galleryPosition: { x: 0, y: 1.2, z: -3.2 },
          galleryRotation: { x: 0, y: 0, z: 0 },
          autoRotate: true,
          rotationSpeed: 0.35,
          modelUrl: "/models/wixarika-artifact.glb",
          performanceModelUrl: "/models/wixarika-artifact-low.glb",
        },
        "vr",
      );
      expect(
        withLod.querySelector("[cv-glb-model]")?.getAttribute("cv-glb-model"),
      ).toContain("src: /models/wixarika-artifact-low.glb");

      const withoutLod = ExhibitRoomBuilder.createExhibitEntity(
        {
          id: "no-lod-test",
          title: "Artefacto",
          description: "Desc",
          mediaType: ExhibitMediaType.MODEL_3D,
          galleryPosition: { x: 0, y: 1.2, z: -3.2 },
          galleryRotation: { x: 0, y: 0, z: 0 },
          autoRotate: true,
          rotationSpeed: 0.35,
          modelUrl: "/models/wixarika-artifact.glb",
        },
        "vr",
      );
      expect(
        withoutLod
          .querySelector("[cv-glb-model]")
          ?.getAttribute("cv-glb-model"),
      ).toContain("src: /models/wixarika-artifact.glb");
    } finally {
      setSharedPerformancePreferencesStore(null);
    }
  });
});
