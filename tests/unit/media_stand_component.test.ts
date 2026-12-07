import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  createMediaStandComponentDefinition,
  type MediaStandComponentInstance,
  type MediaStandEntity,
} from "../../src/experience/components/media-stand";
import {
  ExhibitMediaType,
  INSPECTION_TIMINGS,
  InspectionState,
  STAND_ANIMATION_TOKENS,
  STAND_DICTIONARY,
  STAND_DIMENSIONS,
} from "../../src/experience/constants";
import { ExhibitInspectionController } from "../../src/experience/inspection-controller";
import type { StandMediaItem } from "../../src/experience/media-types";
import {
  SharedVideoController,
  type DisposableVideoTexture,
  type VideoElementLike,
} from "../../src/experience/shared-video-controller";
import {
  RoomId,
  StandId,
  VESTIBULE_STATIC_ASSETS,
  getStaticStandItems,
} from "../../src/shared/room-catalog";
import {
  computeCenteredMediaCenterY,
  computeSplitControlBarLayout,
  computeStandCloseButtonPosition,
  computeStandFrameLayout,
  computeVideoBadgePosition,
} from "../../src/experience/media-stand-layout";

function createMockVideoController() {
  const attributes = new Map<string, string>();
  const video: VideoElementLike = {
    id: "",
    src: "",
    muted: false,
    paused: true,
    loop: false,
    playsInline: false,
    crossOrigin: null,
    preload: "",
    style: {},
    setAttribute: vi.fn((k: string, v: string) => {
      attributes.set(k, v);
    }),
    removeAttribute: vi.fn((k: string) => {
      attributes.delete(k);
      if (k === "src") {
        video.src = "";
      }
    }),
    play: vi.fn(async () => {
      video.paused = false;
    }),
    pause: vi.fn(() => {
      video.paused = true;
    }),
    load: vi.fn(),
  };

  const texture: DisposableVideoTexture = {
    needsUpdate: false,
    dispose: vi.fn(),
  };

  const controller = new SharedVideoController({
    createVideoElement: () => video,
    createVideoTexture: () => texture,
  });

  vi.spyOn(controller, "playVideo");
  vi.spyOn(controller, "stopAndRelease");
  vi.spyOn(controller, "togglePause");
  vi.spyOn(controller, "toggleMute");

  return { controller, video, texture };
}

function createStandHost(
  items: readonly StandMediaItem[],
  standId: StandId = StandId.ARTE,
  roomId: RoomId = RoomId.WIXARIKA,
  options: {
    inspectionController?: ExhibitInspectionController;
    videoController?: SharedVideoController;
    prefetchUrl?: (url: string) => void;
  } = {},
) {
  const def = createMediaStandComponentDefinition({
    getInspectionController: options.inspectionController
      ? () => options.inspectionController!
      : undefined,
    getVideoController: options.videoController
      ? () => options.videoController!
      : undefined,
    prefetchImage: options.prefetchUrl,
  });

  const el = document.createElement("a-entity") as unknown as MediaStandEntity;
  el.standItems = [...items];

  const instance: MediaStandComponentInstance = Object.create(def);
  instance.el = el;
  instance.data = {
    roomId,
    standId,
    label: "Arte",
    accentColor: "#D99B26",
    viewMode: "vr",
    galleryPosition: { x: 0, y: 1.76, z: -3.2 },
    galleryRotation: { x: 0, y: 0, z: 0 },
    itemsJson: "[]",
  };
  instance.init();

  return { el, instance };
}

describe("cv-media-stand A-Frame Component", () => {
  let inspectionController: ExhibitInspectionController;

  beforeEach(() => {
    vi.useFakeTimers();
    inspectionController = new ExhibitInspectionController();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as unknown as { AFRAME?: unknown }).AFRAME;
  });

  it("renders 'Contenido próximamente' with hidden non-clickable controls for empty stands", async () => {
    const { controller: videoController } = createMockVideoController();
    const { el, instance } = createStandHost([], StandId.VESTIMENTA, RoomId.ODAM, {
      inspectionController,
      videoController,
    });

    const placeholder = el.querySelector(".cv-stand-empty-placeholder");
    const countBadge = el.querySelector(".cv-stand-count-badge");
    const prevBtn = el.querySelector(".cv-stand-prev-btn");
    const nextBtn = el.querySelector(".cv-stand-next-btn");
    const playBtn = el.querySelector(".cv-stand-play-btn");
    const muteBtn = el.querySelector(".cv-stand-mute-btn");

    expect(placeholder?.getAttribute("visible")).toBe("true");
    expect(placeholder?.getAttribute("value")).toBe(STAND_DICTIONARY.EMPTY_PLACEHOLDER);
    expect(countBadge).toBeNull();
    expect(el.querySelector(".cv-stand-control-bar-left")?.getAttribute("visible")).toBe("false");
    expect(el.querySelector(".cv-stand-control-bar-right")?.getAttribute("visible")).toBe("false");
    expect(prevBtn?.getAttribute("visible")).toBe("false");
    expect(prevBtn?.classList.contains("clickable")).toBe(false);
    expect(nextBtn?.getAttribute("visible")).toBe("false");
    expect(nextBtn?.classList.contains("clickable")).toBe(false);
    expect(playBtn?.getAttribute("visible")).toBe("false");
    expect(playBtn?.classList.contains("clickable")).toBe(false);
    expect(muteBtn?.getAttribute("visible")).toBe("false");
    expect(muteBtn?.classList.contains("clickable")).toBe(false);
    expect(el.querySelector(".cv-stand-close-btn")?.getAttribute("visible")).toBe("false");
    expect(el.querySelector(".cv-stand-close-btn")?.classList.contains("clickable")).toBe(false);

    // Attempting to inspect an empty stand must remain a no-op
    await instance.inspect();
    expect(instance.getLocalState()).toBe(InspectionState.IDLE);
    expect(videoController.playVideo).not.toHaveBeenCalled();
  });

  it("reveals inspection-scoped carousel controls, video actions, creator credit, and prefetches next asset", async () => {
    const items: StandMediaItem[] = [
      {
        id: "art-1",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Cuadro de Estambre",
        creatorName: "María López",
        description: "Obra artesanal con estambre.",
        mediaUrl: "https://cdn.example.com/art-1.jpg",
        width: 1920,
        height: 1080,
        sortOrder: 0,
      },
      {
        id: "art-2",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.VIDEO_2D,
        title: "Tejido Ceremonial",
        creatorName: "",
        description: "Proceso textil tradicional.",
        mediaUrl: "https://cdn.example.com/art-2.mp4",
        posterUrl: "https://cdn.example.com/art-2-poster.jpg",
        width: 1080,
        height: 1920,
        sortOrder: 1,
      },
    ];

    inspectionController.setExhibits([
      {
        id: `${RoomId.WIXARIKA}:${StandId.ARTE}`,
        title: "Arte",
        description: "Colección Arte",
        mediaType: ExhibitMediaType.IMAGE_2D,
        galleryPosition: { x: 0, y: 1.6, z: -3.2 },
        galleryRotation: { x: 0, y: 0, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const { controller: videoController } = createMockVideoController();
    const prefetched: string[] = [];
    const { el, instance } = createStandHost(items, StandId.ARTE, RoomId.WIXARIKA, {
      inspectionController,
      videoController,
      prefetchUrl: (url) => prefetched.push(url),
    });

    const leftPlane = el.querySelector(".cv-stand-left-plane")!;
    const rightPlane = el.querySelector(".cv-stand-right-plane")!;
    const prevBtn = el.querySelector(".cv-stand-prev-btn")!;
    const nextBtn = el.querySelector(".cv-stand-next-btn")!;
    const playBtn = el.querySelector(".cv-stand-play-btn")!;
    const muteBtn = el.querySelector(".cv-stand-mute-btn")!;
    const closeBtn = el.querySelector(".cv-stand-close-btn")!;
    const counter = el.querySelector(".cv-stand-counter")!;
    const controlBarLeft = el.querySelector(".cv-stand-control-bar-left")!;
    const controlBarRight = el.querySelector(".cv-stand-control-bar-right")!;
    const backdropLeft = el.querySelector(".cv-stand-overlay-backdrop-left")!;
    const backdropRight = el.querySelector(".cv-stand-overlay-backdrop-right")!;
    const billboardContent = el.querySelector(".cv-stand-billboard-content")!;

    // IDLE assertions: countBadge removed, left pagination visible at first glance, right video cluster hidden
    expect(el.querySelector(".cv-stand-count-badge")).toBeNull();
    expect(leftPlane.getAttribute("width")).toBe("1.5");
    expect(leftPlane.getAttribute("height")).toBe("0.844");
    expect(leftPlane.getAttribute("position")).toBe("0 0.06 0");
    expect(rightPlane.getAttribute("visible")).toBe("false");
    expect(controlBarLeft.getAttribute("visible")).toBe("true");
    expect(backdropLeft.getAttribute("width")).toBe("0.62");
    expect(backdropLeft.getAttribute("position")).toBe("-0.46 0 -0.01");
    expect(controlBarRight.getAttribute("visible")).toBe("false");
    expect(backdropRight.getAttribute("visible")).toBe("false");
    expect(counter.getAttribute("visible")).toBe("true");
    expect(counter.getAttribute("value")).toBe("1 / 2");
    expect(counter.getAttribute("width")).toBe("0.28");
    expect(counter.getAttribute("height")).toBe("0.12");
    expect(counter.getAttribute("cv-canvas-text")).toContain("fontSizePx: 64");
    expect(counter.getAttribute("cv-canvas-text")).toContain("canvasWidth: 280");
    expect(counter.getAttribute("cv-canvas-text")).toContain("canvasHeight: 120");
    expect(prevBtn.getAttribute("visible")).toBe("true");
    expect(prevBtn.classList.contains("clickable")).toBe(false);
    expect(nextBtn.getAttribute("visible")).toBe("true");
    expect(nextBtn.classList.contains("clickable")).toBe(false);
    expect(closeBtn.getAttribute("visible")).toBe("false");
    expect(videoController.playVideo).not.toHaveBeenCalled();

    // Enter INSPECTING on image item 0
    await instance.inspect();
    expect(instance.getLocalState()).toBe(InspectionState.INSPECTING);
    expect(prevBtn.getAttribute("visible")).toBe("true");
    expect(prevBtn.classList.contains("clickable")).toBe(true);
    expect(nextBtn.getAttribute("visible")).toBe("true");
    expect(nextBtn.classList.contains("clickable")).toBe(true);
    expect(closeBtn.getAttribute("visible")).toBe("true");
    expect(closeBtn.classList.contains("clickable")).toBe(true);
    expect(controlBarRight.getAttribute("visible")).toBe("false");
    expect(backdropRight.getAttribute("visible")).toBe("false");
    expect(playBtn.getAttribute("visible")).toBe("false");
    expect(muteBtn.getAttribute("visible")).toBe("false");
    expect(counter.getAttribute("value")).toBe("1 / 2");
    expect(billboardContent.getAttribute("cv-canvas-text")).toContain("mode: billboard");
    expect(billboardContent.getAttribute("cv-canvas-text")).toContain("color: #FDE68A");
    expect(billboardContent.getAttribute("cv-canvas-text")).toContain("creatorName: María López");
    expect(prefetched).toEqual(["https://cdn.example.com/art-2-poster.jpg"]);

    // Advance to item 1 (VIDEO_2D with empty creatorName)
    await instance.nextSlide();
    expect(counter.getAttribute("value")).toBe("2 / 2");
    expect(controlBarRight.getAttribute("visible")).toBe("true");
    expect(backdropRight.getAttribute("visible")).toBe("true");
    expect(backdropRight.getAttribute("width")).toBe("0.36");
    expect(backdropRight.getAttribute("position")).toBe("0.595 0 -0.01");
    expect(playBtn.getAttribute("visible")).toBe("true");
    expect(playBtn.classList.contains("clickable")).toBe(true);
    expect(muteBtn.getAttribute("visible")).toBe("true");
    expect(muteBtn.classList.contains("clickable")).toBe(true);
    expect(billboardContent.getAttribute("cv-canvas-text")).toContain("creatorName: ;");
    expect(leftPlane.getAttribute("width")).toBe("0.602");
    expect(leftPlane.getAttribute("height")).toBe("1.07");
    expect(leftPlane.getAttribute("position")).toBe("0 0.06 0");
    expect(el.querySelector(".cv-stand-video-badge")?.getAttribute("position")).toBe("0.091 0.503 0.025");
    expect(videoController.playVideo).toHaveBeenCalledWith("https://cdn.example.com/art-2.mp4");
    expect(prefetched).toEqual([
      "https://cdn.example.com/art-2-poster.jpg",
      "https://cdn.example.com/art-1.jpg",
    ]);

    // Toggle play/mute via controller seam
    await instance.togglePlay();
    expect(videoController.togglePause).toHaveBeenCalledTimes(1);
    instance.toggleMute();
    expect(videoController.toggleMute).toHaveBeenCalledTimes(1);

    // Return to gallery stops video, keeps left pagination visible at first glance, and hides right cluster + inspection controls
    instance.returnToGallery();
    expect(instance.getLocalState()).toBe(InspectionState.IDLE);
    expect(videoController.stopAndRelease).toHaveBeenCalled();
    expect(controlBarLeft.getAttribute("visible")).toBe("true");
    expect(controlBarRight.getAttribute("visible")).toBe("false");
    expect(backdropRight.getAttribute("visible")).toBe("false");
    expect(counter.getAttribute("value")).toBe("1 / 2");
    expect(prevBtn.getAttribute("visible")).toBe("true");
    expect(prevBtn.classList.contains("clickable")).toBe(false);
    expect(nextBtn.getAttribute("visible")).toBe("true");
    expect(nextBtn.classList.contains("clickable")).toBe(false);
    expect(playBtn.getAttribute("visible")).toBe("false");
    expect(playBtn.classList.contains("clickable")).toBe(false);
  });

  it("displays 1 / 1 counter without navigation arrows on single non-static stand item", async () => {
    const items: StandMediaItem[] = [
      {
        id: "single-1",
        roomId: RoomId.NAAYERI,
        standId: StandId.GASTRONOMIA,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Platillo Tradicional",
        creatorName: "",
        description: "Cocina ceremonial.",
        mediaUrl: "https://cdn.example.com/food.jpg",
        sortOrder: 0,
      },
    ];
    const { el, instance } = createStandHost(items, StandId.GASTRONOMIA, RoomId.NAAYERI, {
      inspectionController,
    });
    expect(el.querySelector(".cv-stand-control-bar-left")?.getAttribute("visible")).toBe("true");
    expect(el.querySelector(".cv-stand-control-bar-right")?.getAttribute("visible")).toBe("false");
    expect(el.querySelector(".cv-stand-overlay-backdrop-left")?.getAttribute("width")).toBe("0.32");
    expect(el.querySelector(".cv-stand-overlay-backdrop-left")?.getAttribute("position")).toBe("-0.61 0 -0.01");
    expect(el.querySelector(".cv-stand-counter")?.getAttribute("position")).toBe("-0.61 0 0.02");
    expect(el.querySelector(".cv-stand-counter")?.getAttribute("visible")).toBe("true");
    expect(el.querySelector(".cv-stand-counter")?.getAttribute("value")).toBe("1 / 1");
    expect(el.querySelector(".cv-stand-prev-btn")?.getAttribute("visible")).toBe("false");
    expect(el.querySelector(".cv-stand-next-btn")?.getAttribute("visible")).toBe("false");
    expect(el.querySelector(".cv-stand-prev-btn")?.classList.contains("clickable")).toBe(false);
    expect(el.querySelector(".cv-stand-next-btn")?.classList.contains("clickable")).toBe(false);
    instance.remove();
  });

  it("stops video cleanly when switching from a video item back to an image item", async () => {
    const items: StandMediaItem[] = [
      {
        id: "vid-1",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.VIDEO_STEREO_SBS,
        title: "Danza SBS",
        creatorName: "Pedro",
        description: "Video Half-SBS.",
        mediaUrl: "https://cdn.example.com/dance-sbs.mp4",
        posterUrl: "https://cdn.example.com/dance-poster.jpg",
        sortOrder: 0,
      },
      {
        id: "img-2",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Mapa Cultural",
        creatorName: "Ana",
        description: "Mapa plano 2D.",
        mediaUrl: "https://cdn.example.com/map.jpg",
        sortOrder: 1,
      },
    ];

    inspectionController.setExhibits([
      {
        id: `${RoomId.WIXARIKA}:${StandId.ARTE}`,
        title: "Arte",
        description: "Colección Arte",
        mediaType: ExhibitMediaType.VIDEO_STEREO_SBS,
        galleryPosition: { x: 0, y: 1.6, z: -3.2 },
        galleryRotation: { x: 0, y: 0, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const { controller: videoController } = createMockVideoController();
    const { el, instance } = createStandHost(items, StandId.ARTE, RoomId.WIXARIKA, {
      inspectionController,
      videoController,
    });

    await instance.inspect();
    expect(videoController.playVideo).toHaveBeenCalledWith(
      "https://cdn.example.com/dance-sbs.mp4",
    );
    expect(el.querySelector(".cv-stand-left-plane")?.getAttribute("cv-stereo-media")).toContain(
      "isHalfSBS: true",
    );
    expect(el.querySelector(".cv-stand-right-plane")?.getAttribute("visible")).toBe("true");

    await instance.nextSlide();
    expect(videoController.stopAndRelease).toHaveBeenCalledTimes(1);
    expect(el.querySelector(".cv-stand-left-plane")?.getAttribute("cv-stereo-media")).toContain(
      "isHalfSBS: false",
    );
    expect(el.querySelector(".cv-stand-right-plane")?.getAttribute("visible")).toBe("false");
  });

  it("renders centered two-row header, dark anti-flash media surfaces, Unicode cv-canvas-text, and direct-mesh clickable buttons", () => {
    const items: StandMediaItem[] = [
      {
        id: "img-1",
        roomId: RoomId.NAAYERI,
        standId: StandId.COSMOVISION,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Cosmovisión y Tradición",
        creatorName: "Artesana Náayeri",
        description: "Texto con diacrí­ticos.",
        mediaUrl: "https://cdn.example.com/cosmo.jpg",
        sortOrder: 0,
      },
    ];

    const { el } = createStandHost(items, StandId.COSMOVISION, RoomId.NAAYERI, {
      inspectionController,
    });

    // Zero ASCII <a-text> nodes remain anywhere inside the stand
    expect(el.querySelector("a-text")).toBeNull();
    expect(el.querySelectorAll("[cv-canvas-text]").length).toBeGreaterThanOrEqual(8);

    // Single-row centered header unified to #EDE8DF across all rooms while corner accents retain room accentColor
    const header = el.querySelector(".cv-stand-header");
    const parseY = (pos: string | null | undefined) => Number((pos ?? "0 0 0").split(/\s+/)[1]);
    const parseX = (pos: string | null | undefined) => Number((pos ?? "0 0 0").split(/\s+/)[0]);

    expect(el.querySelector(".cv-stand-count-badge")).toBeNull();
    expect(header?.hasAttribute("cv-canvas-text")).toBe(true);
    expect(parseX(header?.getAttribute("position"))).toBe(0);
    expect(header?.getAttribute("cv-canvas-text")).toContain("color: #EDE8DF");
    expect(header?.getAttribute("width")).toBe("1.2");
    expect(header?.getAttribute("height")).toBe("0.168");
    expect(header?.getAttribute("cv-canvas-text")).toContain("fontSizePx: 82");
    expect(header?.getAttribute("cv-canvas-text")).toContain("canvasWidth: 1080");
    expect(header?.getAttribute("cv-canvas-text")).toContain("canvasHeight: 152");

    // Planes initialize with dark surface color (#0f172a) so they never flash white
    const leftPlane = el.querySelector(".cv-stand-left-plane");
    const rightPlane = el.querySelector(".cv-stand-right-plane");
    expect(leftPlane?.getAttribute("color")).toBe("#0f172a");
    expect(leftPlane?.getAttribute("material")).toContain("#0f172a");
    expect(rightPlane?.getAttribute("color")).toBe("#0f172a");
    expect(rightPlane?.getAttribute("material")).toContain("#0f172a");

    // Control buttons must use lit 3D boxes while keeping labels flat
    for (const selector of [
      ".cv-stand-prev-btn",
      ".cv-stand-next-btn",
      ".cv-stand-play-btn",
      ".cv-stand-mute-btn",
      ".cv-stand-close-btn",
    ]) {
      const btn = el.querySelector(selector);
      expect(btn).not.toBeNull();
      expect(btn?.getAttribute("geometry")).toContain("primitive: box");
      expect(btn?.getAttribute("geometry")).toContain(
        `depth: ${STAND_ANIMATION_TOKENS.CONTROL_BTN_DEPTH_M}`,
      );
      expect(btn?.getAttribute("material")).toContain("shader: lambert");
      const label = btn?.querySelector("[cv-canvas-text]");
      expect(label?.getAttribute("value")).toBeTruthy();
      expect(label?.getAttribute("material")).toContain("shader: flat");
    }

    // Deep 0.12m shadowbox frame + beveled rails + corner accents on shader: lambert recess mediaGroup
    expect(STAND_ANIMATION_TOKENS.FRAME_DEPTH_M).toBe(0.12);
    const frame = el.querySelector(".cv-stand-frame");
    expect(frame?.tagName.toLowerCase()).toBe("a-box");
    expect(frame?.getAttribute("material")).toContain("shader: lambert");
    expect(el.querySelector(".cv-stand-bevel-rail")?.getAttribute("depth")).toBe("0.12");
    expect(el.querySelector(".cv-stand-bevel-rail")?.getAttribute("material")).toContain(
      "shader: lambert",
    );
    expect(el.querySelector(".cv-stand-corner-accent")?.getAttribute("material")).toContain(
      "shader: lambert",
    );
    const mediaGroup = el.querySelector(".cv-stand-media-group");
    const parseZ = (node: Element | null) =>
      Number((node?.getAttribute("position") ?? "0 0 0").split(/\s+/)[2]);
    const railFrontZ =
      parseZ(el.querySelector(".cv-stand-bevel-rail")) +
      STAND_ANIMATION_TOKENS.FRAME_DEPTH_M / 2;
    expect(parseZ(mediaGroup)).toBeLessThan(railFrontZ);
    expect(leftPlane?.getAttribute("material")).toContain("shader: flat");
    expect(rightPlane?.getAttribute("material")).toContain("shader: flat");
  });

  it("keeps billboard title, credits, and description well-spaced inside card bounds even on maximum-length entries", async () => {
    const items: StandMediaItem[] = [
      {
        id: "long-item",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Título extenso de dos líneas para verificar separación vertical en el visor VR",
        creatorName: "Colectivo de Maestras y Maestros Artesanos de Santa Catarina Nayarit",
        description:
          "Descripción larga de prueba para comprobar que el texto completo cabe cómodamente dentro de la tarjeta sin encimarse con los créditos ni salirse del borde inferior del card.",
        mediaUrl: "https://cdn.example.com/long.jpg",
        sortOrder: 0,
      },
    ];

    inspectionController.setExhibits([
      {
        id: `${RoomId.WIXARIKA}:${StandId.ARTE}`,
        title: "Arte",
        description: "Colección Arte",
        mediaType: ExhibitMediaType.IMAGE_2D,
        galleryPosition: { x: 0, y: 1.6, z: -3.2 },
        galleryRotation: { x: 0, y: 0, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const { el, instance } = createStandHost(items, StandId.ARTE, RoomId.WIXARIKA, {
      inspectionController,
    });
    await instance.inspect();

    const billboard = el.querySelector(".cv-stand-billboard")!;
    const bgPlane = billboard.querySelector("a-plane")!;
    const contentPlane = billboard.querySelector(".cv-stand-billboard-content")!;

    const parseY = (node: Element) =>
      Number((node.getAttribute("position") ?? "0 0 0").split(/\s+/)[1]);
    const parseH = (node: Element) => Number(node.getAttribute("height") ?? 0);

    expect(contentPlane.getAttribute("width")).toBe(
      String(STAND_DIMENSIONS.BILLBOARD_CONTENT_WIDTH_M),
    );
    expect(Number(contentPlane.getAttribute("height"))).toBeGreaterThanOrEqual(0.18);
    expect(Number(contentPlane.getAttribute("height"))).toBeLessThanOrEqual(
      STAND_DIMENSIONS.BILLBOARD_CONTENT_HEIGHT_M,
    );
    expect(contentPlane.getAttribute("cv-canvas-text")).toContain("mode: billboard");
    expect(contentPlane.getAttribute("cv-canvas-text")).toContain("color: #FDE68A");
    expect(contentPlane.getAttribute("cv-canvas-text")).toContain("backgroundColor: #0f172a");
    expect(contentPlane.getAttribute("cv-canvas-text")).toContain("canvasWidth: 1560");
    expect(contentPlane.getAttribute("cv-canvas-text")).toContain("canvasHeight: 680");
    expect(contentPlane.getAttribute("cv-canvas-text")).toContain(
      "Colectivo de Maestras y Maestros Artesanos",
    );
    expect(contentPlane.getAttribute("cv-canvas-text")).toContain(
      "Descripción larga de prueba",
    );

    const billboardTop = parseY(billboard) + parseH(bgPlane) / 2;
    expect(billboardTop).toBeCloseTo(STAND_DIMENSIONS.BILLBOARD_TOP_Y_M, 3);
    expect(billboardTop).toBeLessThan(-0.591);
    expect(contentPlane.getAttribute("cv-canvas-text")).toContain("autoHeight: true");

    // Runtime cv-billboard-resized compacts card height while keeping top edge pinned at BILLBOARD_TOP_Y_M
    contentPlane.dispatchEvent(
      new CustomEvent("cv-billboard-resized", {
        detail: { width: 1.56, height: 0.24, contentHeightPx: 240 },
        bubbles: true,
      }),
    );
    expect(parseH(bgPlane)).toBeCloseTo(0.28, 3);
    expect(parseY(billboard) + parseH(bgPlane) / 2).toBeCloseTo(
      STAND_DIMENSIONS.BILLBOARD_TOP_Y_M,
      3,
    );
  });

  it("tags stand media planes for reticle hiding strictly during InspectionState.INSPECTING", async () => {
    const items: StandMediaItem[] = [
      {
        id: "img-1",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Pieza de chaquira",
        creatorName: "",
        description: "Arte tradicional",
        mediaUrl: "https://cdn.example.com/art.webp",
        width: 1200,
        height: 800,
        sortOrder: 0,
      },
      {
        id: "vid-1",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.VIDEO_2D,
        title: "Danza ceremonial",
        creatorName: "",
        description: "Registro en video",
        mediaUrl: "https://cdn.example.com/dance.mp4",
        posterUrl: "https://cdn.example.com/dance-poster.webp",
        width: 1280,
        height: 720,
        sortOrder: 1,
      },
    ];

    inspectionController.setExhibits([
      {
        id: `${RoomId.WIXARIKA}:${StandId.ARTE}`,
        title: "Arte",
        description: "Colección Arte",
        mediaType: ExhibitMediaType.IMAGE_2D,
        galleryPosition: { x: 0, y: 1.6, z: -3.2 },
        galleryRotation: { x: 0, y: 0, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const { el, instance } = createStandHost(items, StandId.ARTE, RoomId.WIXARIKA, {
      inspectionController,
    });
    const leftPlane = el.querySelector(".cv-stand-left-plane")!;
    const rightPlane = el.querySelector(".cv-stand-right-plane")!;

    expect(leftPlane.getAttribute("data-reticle-media-hide")).toBeNull();
    expect(rightPlane.getAttribute("data-reticle-media-hide")).toBeNull();

    await instance.inspect();
    expect(leftPlane.getAttribute("data-reticle-media-hide")).toBe("true");
    expect(rightPlane.getAttribute("data-reticle-media-hide")).toBe("true");

    await instance.nextSlide();
    expect(leftPlane.getAttribute("data-reticle-media-hide")).toBe("true");
    expect(rightPlane.getAttribute("data-reticle-media-hide")).toBe("true");

    instance.returnToGallery();
    expect(leftPlane.getAttribute("data-reticle-media-hide")).toBeNull();
    expect(rightPlane.getAttribute("data-reticle-media-hide")).toBeNull();
  });

  it("preserves cv-billboard-resized runtime height across duplicate renderCarouselSlide calls when estimator overestimates lines (Huarache de cuero regression)", async () => {
    const items: StandMediaItem[] = [
      {
        id: "vest-3",
        roomId: RoomId.WIXARIKA,
        standId: StandId.VESTIMENTA,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Corona cenital de sombrero ceremonial",
        creatorName: "Museo de los 5 pueblos",
        description:
          "Sombrero de palma adornado con plumas, flores silvestres y cruces bordadas usado por autoridades tradicionales y cantadores mara'akate.",
        mediaUrl: "https://cdn.example.com/vest-3.jpg",
        sortOrder: 2,
      },
      {
        id: "vest-4",
        roomId: RoomId.WIXARIKA,
        standId: StandId.VESTIMENTA,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Huarache de cuero",
        creatorName: "Museo de los 5 pueblos",
        description:
          "Detalle de huarache tradicional de piel y bastilla bordada con venados y grecas de agua.",
        mediaUrl: "https://cdn.example.com/vest-4.jpg",
        sortOrder: 3,
      },
      {
        id: "vest-4b",
        roomId: RoomId.WIXARIKA,
        standId: StandId.VESTIMENTA,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Huarache fino",
        creatorName: "Museo de los 5 pueblos",
        description:
          "Detalle de huarache tradicional de piel fina y bastilla bordada con tiras de lilas y líneas finas.",
        mediaUrl: "https://cdn.example.com/vest-4b.jpg",
        sortOrder: 4,
      },
      {
        id: "vest-5",
        roomId: RoomId.WIXARIKA,
        standId: StandId.VESTIMENTA,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Huaraches tejidos",
        creatorName: "Museo de los 5 pueblos",
        description: "Calzado tradicional con tejido bicolor blanco y turquesa.",
        mediaUrl: "https://cdn.example.com/vest-5.jpg",
        sortOrder: 5,
      },
    ];

    const { controller: videoController } = createMockVideoController();
    inspectionController.setExhibits([
      {
        id: `${RoomId.WIXARIKA}:${StandId.VESTIMENTA}`,
        title: "Vestimenta",
        description: "",
        mediaType: ExhibitMediaType.IMAGE_2D,
        galleryPosition: { x: 0, y: 1.76, z: -3.2 },
        galleryRotation: { x: 0, y: 0, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const { el, instance } = createStandHost(items, StandId.VESTIMENTA, RoomId.WIXARIKA, {
      inspectionController,
      videoController,
    });

    const billboard = el.querySelector(".cv-stand-billboard") as HTMLElement;
    const bgPlane = billboard.querySelector("a-plane") as HTMLElement;
    const contentPlane = el.querySelector(".cv-stand-billboard-content") as HTMLElement;

    // Simulate real A-Frame component update behavior: cv-canvas-text.update() only runs when the
    // serialized attribute value actually changes, and dispatches cv-billboard-resized with the
    // Canvas2D measured height (0.206m = 1 description line for vest-4, vs estimator's 0.25m).
    const origSetAttr = contentPlane.setAttribute.bind(contentPlane);
    contentPlane.setAttribute = function (name: string, value: string) {
      const prev = contentPlane.getAttribute(name);
      origSetAttr(name, value);
      if (name === "cv-canvas-text" && value !== prev) {
        const isTwoLines = value.includes("Corona cenital");
        const measuredHeight = isTwoLines ? 0.25 : 0.206;
        contentPlane.dispatchEvent(
          new CustomEvent("cv-billboard-resized", {
            detail: {
              width: STAND_DIMENSIONS.BILLBOARD_CONTENT_WIDTH_M,
              height: measuredHeight,
              contentHeightPx: Math.round(measuredHeight * 1000),
            },
            bubbles: true,
          }),
        );
      }
    };

    await instance.inspect();
    expect(Number(contentPlane.getAttribute("height"))).toBeCloseTo(0.25, 3);
    expect(Number(bgPlane.getAttribute("height"))).toBeCloseTo(0.29, 3);

    // Advance to Slide 4 (Huarache de cuero): syncSlideMediaPlayback calls renderCarouselSlide
    // a second time with identical cv-canvas-text payload; measured 1-line height must survive.
    await instance.nextSlide();
    expect(Number(contentPlane.getAttribute("height"))).toBeCloseTo(0.206, 3);
    expect(Number(bgPlane.getAttribute("height"))).toBeCloseTo(0.246, 3);
    expect(contentPlane.getAttribute("geometry")).toContain("height: 0.206");
    expect(bgPlane.getAttribute("geometry")).toContain("width: 1.66");
    expect(bgPlane.getAttribute("geometry")).toContain("height: 0.246");

    // Advance to Slide 4b (99 narrow chars where estimator still predicts 2 lines, Canvas2D measures 1 line)
    await instance.nextSlide();
    expect(Number(contentPlane.getAttribute("height"))).toBeCloseTo(0.206, 3);
    expect(Number(bgPlane.getAttribute("height"))).toBeCloseTo(0.246, 3);
    expect(contentPlane.getAttribute("geometry")).toContain("height: 0.206");
    expect(bgPlane.getAttribute("geometry")).toContain("width: 1.66");
    expect(bgPlane.getAttribute("geometry")).toContain("height: 0.246");

    // Advance to Slide 5 and return to Slide 4b: height remains synced to 1 line without stretch.
    await instance.nextSlide();
    await instance.prevSlide();
    expect(Number(contentPlane.getAttribute("height"))).toBeCloseTo(0.206, 3);
    expect(Number(bgPlane.getAttribute("height"))).toBeCloseTo(0.246, 3);
  });

  it("animates radial glide, staggered control/billboard panels, slide pulse, Nierika frame accents, and cancels stale hide timers via transitionEpoch", async () => {
    (globalThis as unknown as { AFRAME: unknown }).AFRAME = {};

    const items: StandMediaItem[] = [
      {
        id: "s-1",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Pieza 1",
        creatorName: "Artesano",
        description: "Desc 1",
        mediaUrl: "https://cdn.example.com/s1.jpg",
        sortOrder: 0,
      },
      {
        id: "s-2",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Pieza 2",
        creatorName: "Artesano",
        description: "Desc 2",
        mediaUrl: "https://cdn.example.com/s2.jpg",
        sortOrder: 1,
      },
    ];

    inspectionController.setExhibits([
      {
        id: `${RoomId.WIXARIKA}:${StandId.ARTE}`,
        title: "Arte",
        description: "Colección",
        mediaType: ExhibitMediaType.IMAGE_2D,
        galleryPosition: { x: 3.2, y: 1.76, z: 0 },
        galleryRotation: { x: 0, y: -90, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const def = createMediaStandComponentDefinition({
      getInspectionController: () => inspectionController,
      prefetchImage: vi.fn(),
    });
    const el = document.createElement("a-entity") as unknown as MediaStandEntity;
    el.standItems = items;
    const instance: MediaStandComponentInstance = Object.create(def);
    instance.el = el;
    instance.data = {
      roomId: RoomId.WIXARIKA,
      standId: StandId.ARTE,
      label: "Arte",
      accentColor: "#D99B26",
      viewMode: "vr",
      galleryPosition: { x: 3.2, y: 1.76, z: 0 },
      galleryRotation: { x: 0, y: -90, z: 0 },
      itemsJson: "[]",
    };
    instance.init();

    // Beveled frame rails + Nierika corner accents + cv-interactive-feedback on shared media group & controls
    const mediaGroup = el.querySelector(".cv-stand-media-group");
    expect(mediaGroup).not.toBeNull();
    expect(mediaGroup?.hasAttribute("cv-interactive-feedback")).toBe(true);
    expect(mediaGroup?.querySelector(".cv-stand-left-plane")).not.toBeNull();
    expect(mediaGroup?.querySelector(".cv-stand-right-plane")).not.toBeNull();
    expect(mediaGroup?.querySelector(".cv-stand-video-badge")).not.toBeNull();
    expect(el.querySelector(".cv-stand-left-plane")?.hasAttribute("cv-interactive-feedback")).toBe(false);

    const topRail = el.querySelectorAll(".cv-stand-bevel-rail")[0]!;
    const bottomRail = el.querySelectorAll(".cv-stand-bevel-rail")[1]!;
    const headerBg = el.querySelector(".cv-stand-header-bg")!;
    const headerLabel = el.querySelector(".cv-stand-header")!;
    const closeBtn = el.querySelector(".cv-stand-close-btn")!;
    const parsePosX = (node: Element) => Number((node.getAttribute("position") ?? "0 0 0").split(/\s+/)[0]);
    const parsePosY = (node: Element) => Number((node.getAttribute("position") ?? "0 0 0").split(/\s+/)[1]);
    const parsePosZ = (node: Element) => Number((node.getAttribute("position") ?? "0 0 0").split(/\s+/)[2]);
    const parseHeight = (node: Element) => Number(node.getAttribute("height") ?? 0);
    expect(el.querySelector(".cv-stand-count-badge")).toBeNull();
    expect(parsePosX(el.querySelector(".cv-stand-prev-btn")!)).toBeCloseTo(-0.68, 5);
    expect(parsePosX(el.querySelector(".cv-stand-counter")!)).toBeCloseTo(-0.46, 5);
    expect(parsePosX(el.querySelector(".cv-stand-next-btn")!)).toBeCloseTo(-0.24, 5);
    expect(parsePosX(el.querySelector(".cv-stand-play-btn")!)).toBeCloseTo(0.51, 5);
    expect(parsePosX(el.querySelector(".cv-stand-mute-btn")!)).toBeCloseTo(0.68, 5);
    expect(el.querySelector(".cv-stand-prev-btn [cv-canvas-text]")?.getAttribute("cv-canvas-text")).toContain(
      "fontSizePx: 76",
    );
    expect(closeBtn.parentElement).toBe(el);
    expect(parsePosX(closeBtn)).toBeCloseTo(0.72, 5);
    expect(parsePosY(closeBtn)).toBeCloseTo(0.818, 5);
    expect(parsePosZ(closeBtn)).toBeCloseTo(0.03, 5);

    const topRailTopEdge = parsePosY(topRail) + parseHeight(topRail) / 2;
    const bottomRailTopEdge = parsePosY(bottomRail) + parseHeight(bottomRail) / 2;
    const bottomRailBottomEdge = parsePosY(bottomRail) - parseHeight(bottomRail) / 2;
    const headerBottomEdge = parsePosY(headerBg) - parseHeight(headerBg) / 2;
    expect(bottomRailTopEdge).toBeCloseTo(-0.555, 5);
    expect(topRailTopEdge).toBeCloseTo(0.711, 5);
    expect(parseHeight(headerBg)).toBeCloseTo(0.195, 5);
    expect(parsePosY(headerBg)).toBeCloseTo(0.818, 5);
    expect(headerBottomEdge).toBeGreaterThan(topRailTopEdge);
    expect(parsePosY(headerLabel)).toBeCloseTo(0.818, 5);
    expect(parseHeight(headerLabel)).toBeCloseTo(0.168, 5);
    expect(headerLabel.getAttribute("cv-canvas-text")).toContain("fontSizePx: 82");
    expect(headerLabel.getAttribute("cv-canvas-text")).toContain("canvasWidth: 1080");
    expect(headerLabel.getAttribute("cv-canvas-text")).toContain("canvasHeight: 152");

    expect(el.querySelectorAll(".cv-stand-bevel-rail").length).toBeGreaterThanOrEqual(4);
    expect(el.querySelectorAll(".cv-stand-corner-accent").length).toBe(4);
    for (const sel of [
      ".cv-stand-prev-btn",
      ".cv-stand-next-btn",
      ".cv-stand-play-btn",
      ".cv-stand-mute-btn",
      ".cv-stand-close-btn",
    ]) {
      expect(el.querySelector(sel)?.hasAttribute("cv-interactive-feedback")).toBe(true);
    }

    await instance.inspect();
    expect(el.getAttribute("animation__stand_inspect")).toContain(
      `dur: ${INSPECTION_TIMINGS.ANIMATION_DURATION_MS}`,
    );
    expect(el.getAttribute("animation__stand_inspect")).toContain(
      `easing: ${INSPECTION_TIMINGS.ANIMATION_EASING}`,
    );
    expect(el.getAttribute("animation__stand_inspect")).toContain("to: 1.45 1.65 0");

    const controlBarLeft = el.querySelector(".cv-stand-control-bar-left")!;
    const controlBarRight = el.querySelector(".cv-stand-control-bar-right")!;
    const overlayBackdropLeft = controlBarLeft.querySelector(".cv-stand-overlay-backdrop-left")!;
    const billboard = el.querySelector(".cv-stand-billboard")!;
    const overlayBottomEdge = parsePosY(controlBarLeft) - parseHeight(overlayBackdropLeft) / 2;
    const billboardPlane = billboard.querySelector("a-plane")!;
    const billboardTopEdge = parsePosY(billboard) + parseHeight(billboardPlane) / 2;
    expect(parsePosY(controlBarLeft)).toBeCloseTo(-0.46, 5);
    expect(parsePosZ(controlBarLeft)).toBeCloseTo(0.03, 5);
    expect(parsePosY(controlBarRight)).toBeCloseTo(-0.46, 5);
    expect(parsePosZ(controlBarRight)).toBeCloseTo(0.03, 5);
    expect(overlayBottomEdge).toBeCloseTo(-0.545, 5);
    expect(overlayBottomEdge).toBeGreaterThan(bottomRailTopEdge);
    expect(billboard.getAttribute("rotation")).toBe("-12 0 0");
    expect(parsePosY(billboard) + parseHeight(billboardPlane) / 2).toBeCloseTo(
      STAND_DIMENSIONS.BILLBOARD_TOP_Y_M,
      3,
    );
    expect(parseHeight(billboardPlane)).toBeLessThanOrEqual(
      STAND_DIMENSIONS.BILLBOARD_HEIGHT_M,
    );
    expect(billboardTopEdge).toBeLessThan(bottomRailBottomEdge);

    await vi.advanceTimersByTimeAsync(INSPECTION_TIMINGS.PANEL_ENTRANCE_DELAY_MS + 10);
    expect(closeBtn.getAttribute("animation__panel_in")).toContain(
      `dur: ${INSPECTION_TIMINGS.PANEL_ANIMATION_DURATION_MS}`,
    );
    expect(billboard.getAttribute("animation__panel_in")).toContain(
      `dur: ${INSPECTION_TIMINGS.PANEL_ANIMATION_DURATION_MS}`,
    );

    // Slide pulse on nextSlide
    await instance.nextSlide();
    expect(el.querySelector(".cv-stand-left-plane")?.getAttribute("animation__slide_pulse")).toContain(
      `dur: ${STAND_ANIMATION_TOKENS.SLIDE_PULSE_MS}`,
    );

    // Return at t = 0 -> plays 250ms exit and hides after 260ms, then rapid re-inspect at t = 100ms cancels stale hide timer
    instance.returnToGallery();
    expect(el.getAttribute("animation__stand_return")).toContain("to: 3.2 1.76 0");
    expect(billboard.getAttribute("animation__panel_out")).toContain(
      `dur: ${INSPECTION_TIMINGS.PANEL_EXIT_DURATION_MS}`,
    );
    expect(billboard.getAttribute("visible")).toBe("true");

    await vi.advanceTimersByTimeAsync(100);
    await instance.inspect();
    await vi.advanceTimersByTimeAsync(470);
    billboard.dispatchEvent(new Event("animationcomplete__panel_in"));
    billboard.dispatchEvent(new Event("animationcomplete__panel_out"));

    expect(instance.getLocalState()).toBe(InspectionState.INSPECTING);
    expect(billboard.getAttribute("visible")).toBe("true");
    expect(billboard.getAttribute("scale")).toBe("1 1 1");
    expect(controlBarLeft.getAttribute("visible")).toBe("true");
    expect(controlBarLeft.getAttribute("scale")).toBe("1 1 1");
    expect(closeBtn.getAttribute("visible")).toBe("true");
    expect(closeBtn.getAttribute("scale")).toBe("1 1 1");
    expect(el.querySelector(".cv-stand-next-btn")?.classList.contains("clickable")).toBe(true);

    expect(el.querySelector(".cv-stand-left-plane")?.getAttribute("material")).toContain(
      "shader: flat",
    );
    expect(el.querySelector(".cv-stand-right-plane")?.getAttribute("material")).toContain(
      "shader: flat",
    );
    expect(el.querySelector("[cv-canvas-text]")?.getAttribute("material")).toContain(
      "shader: flat",
    );

    // Normal full return completes hide after 260ms for billboard and closeBtn while keeping overlaid left pagination visible
    instance.returnToGallery();
    await vi.advanceTimersByTimeAsync(270);
    expect(billboard.getAttribute("visible")).toBe("false");
    expect(closeBtn.getAttribute("visible")).toBe("false");
    expect(controlBarLeft.getAttribute("visible")).toBe("true");
    expect(controlBarLeft.getAttribute("scale")).toBe("1 1 1");

    instance.remove();
  });

  it("computes top-right close button positions, upward-expanded stand frame layout, and top-aligned media coordinates", () => {
    expect(computeStandCloseButtonPosition(false)).toEqual({
      x: 0.72,
      y: 0.818,
      z: 0.03,
    });
    expect(computeStandCloseButtonPosition(true)).toEqual({
      x: 0.85,
      y: 0.55,
      z: 0.085,
    });
    expect(computeStandFrameLayout(false)).toEqual({
      maxMediaWidth: 1.5,
      maxMediaHeight: 1.07,
      frameWidth: 1.66,
      frameHeight: 1.23,
      frameCenterY: 0.06,
      cavityTopY: 0.675,
      cavityBottomY: -0.555,
    });
    expect(computeStandFrameLayout(true)).toEqual({
      maxMediaWidth: 1.64,
      maxMediaHeight: 1.04,
      frameWidth: 1.8,
      frameHeight: 1.2,
      frameCenterY: 0,
      cavityTopY: 0.6,
      cavityBottomY: -0.6,
    });
    expect(computeCenteredMediaCenterY(0.675, -0.555)).toBe(0.06);
    expect(computeCenteredMediaCenterY(0.6, -0.6)).toBe(0);
    expect(computeSplitControlBarLayout(true, false)).toEqual({
      showArrows: true,
      showRightCluster: false,
      counterX: -0.46,
      leftBackdropX: -0.46,
      leftBackdropWidth: 0.62,
      rightBackdropX: 0.595,
      rightBackdropWidth: 0.36,
    });
    expect(computeSplitControlBarLayout(false, true)).toEqual({
      showArrows: false,
      showRightCluster: true,
      counterX: -0.61,
      leftBackdropX: -0.61,
      leftBackdropWidth: 0.32,
      rightBackdropX: 0.595,
      rightBackdropWidth: 0.36,
    });
    expect(STAND_DIMENSIONS.MAX_MEDIA_HEIGHT_M).toBe(1.07);
    expect(STAND_DIMENSIONS.HEADER_HEIGHT_M).toBe(0.195);
    expect(STAND_DIMENSIONS.HEADER_OFFSET_Y_M).toBe(0.818);
    expect(STAND_DIMENSIONS.CONTROL_BAR_OFFSET_Y).toBe(-0.46);
    expect(STAND_DIMENSIONS.BILLBOARD_OFFSET_Y).toBe(-0.93);
    expect(STAND_DIMENSIONS.BILLBOARD_HEIGHT_M).toBe(0.72);
  });

  it("computes aspect-aware VIDEO badge positions inside media plane bounds", () => {
    expect(computeVideoBadgePosition(1.5, 0.844)).toEqual({
      x: 0.54,
      y: 0.33,
      z: 0.025,
    });
    expect(computeVideoBadgePosition(0.602, 1.07)).toEqual({
      x: 0.091,
      y: 0.443,
      z: 0.025,
    });
    expect(computeVideoBadgePosition(1.07, 1.07)).toEqual({
      x: 0.325,
      y: 0.443,
      z: 0.025,
    });
  });

  it("mounts non-clickable reticle wake zone inside control bar", () => {
    const items: StandMediaItem[] = [
      {
        id: "img-wake",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Pieza",
        creatorName: "Autor",
        description: "Desc",
        mediaUrl: "https://cdn.example.com/wake.jpg",
        sortOrder: 0,
      },
    ];
    const { el, instance } = createStandHost(items, StandId.ARTE, RoomId.WIXARIKA, {
      inspectionController,
    });
    const wakeLeft = el.querySelector(".cv-stand-control-bar-left .cv-stand-reticle-wake-left");
    const wakeRight = el.querySelector(".cv-stand-control-bar-right .cv-stand-reticle-wake-right");
    expect(wakeLeft).not.toBeNull();
    expect(wakeLeft?.getAttribute("data-reticle-wake")).toBe("true");
    expect(wakeLeft?.classList.contains("clickable")).toBe(false);
    expect(wakeLeft?.getAttribute("material")).toContain("opacity: 0");
    expect(wakeLeft?.getAttribute("material")).toContain("depthWrite: false");
    expect(wakeRight).not.toBeNull();
    expect(wakeRight?.getAttribute("data-reticle-wake")).toBe("true");
    expect(wakeRight?.classList.contains("clickable")).toBe(false);
    expect(wakeRight?.getAttribute("material")).toContain("opacity: 0");
    expect(wakeRight?.getAttribute("material")).toContain("depthWrite: false");
    instance.remove();
  });

  it("positions SpatialMediaAudio at stand coordinates and syncs mute button icon when Master toggles OFF", async () => {
    const { AudioPreferencesStore } = await import(
      "../../src/experience/audio/audio-preferences-store"
    );
    const { AudioEngine } = await import(
      "../../src/experience/audio/audio-engine"
    );
    const { SpatialMediaAudio } = await import(
      "../../src/experience/audio/spatial-media-audio"
    );

    const map = new Map<string, string>();
    const prefs = new AudioPreferencesStore({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    });
    const engine = new AudioEngine({
      preferencesStore: prefs,
      createAudioContext: () => null,
    });
    const spatial = new SpatialMediaAudio({ audioEngine: engine });
    const posSpy = vi.spyOn(spatial, "setStandWorldPosition");

    const videoEl = {
      id: "",
      src: "",
      muted: true,
      paused: true,
      loop: false,
      playsInline: true,
      crossOrigin: null,
      preload: "metadata",
      style: {},
      setAttribute: vi.fn(),
      removeAttribute: vi.fn(),
      play: vi.fn(async () => {}),
      pause: vi.fn(),
      load: vi.fn(),
    };
    const videoController = new SharedVideoController({
      createVideoElement: () => videoEl,
      createVideoTexture: () => ({ needsUpdate: false, dispose: vi.fn() }),
      preferencesStore: prefs,
      audioEngine: engine,
      spatialMediaAudio: spatial,
    });

    const items: StandMediaItem[] = [
      {
        id: "vid-spatial",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.VIDEO_2D,
        title: "Danza",
        creatorName: "",
        description: "Desc",
        mediaUrl: "https://cdn.example.com/dance.mp4",
        posterUrl: "https://cdn.example.com/dance-poster.jpg",
        sortOrder: 0,
      },
    ];

    inspectionController.setExhibits([
      {
        id: `${RoomId.WIXARIKA}:${StandId.ARTE}`,
        title: "Arte",
        description: "Desc",
        mediaType: ExhibitMediaType.VIDEO_2D,
        galleryPosition: { x: -3.2, y: 1.76, z: 0 },
        galleryRotation: { x: 0, y: 90, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const def = createMediaStandComponentDefinition({
      getInspectionController: () => inspectionController,
      getVideoController: () => videoController,
      getSpatialMediaAudio: () => spatial,
    });
    const el = document.createElement("a-entity") as unknown as MediaStandEntity;
    el.standItems = items;
    el.setAttribute("position", "-3.2 1.76 0");

    const instance: MediaStandComponentInstance = Object.create(def);
    instance.el = el;
    instance.data = {
      roomId: RoomId.WIXARIKA,
      standId: StandId.ARTE,
      label: "Arte y Artesanías",
      accentColor: "#D99B26",
      viewMode: "vr",
      galleryPosition: { x: -3.2, y: 1.76, z: 0 },
      galleryRotation: { x: 0, y: 90, z: 0 },
      itemsJson: "[]",
    };
    instance.init();

    await instance.inspect();
    expect(posSpy).toHaveBeenCalledWith({ x: -1.45, y: 1.65, z: 0 });

    const muteBtn = el.querySelector(".cv-stand-mute-btn");
    const muteBtnText = () =>
      muteBtn?.querySelector("[cv-canvas-text]")?.getAttribute("value") ??
      muteBtn?.getAttribute("value");

    expect(muteBtnText()).toBe(STAND_DICTIONARY.MUTE_ICON);
    prefs.activateSound();
    expect(muteBtnText()).toBe(STAND_DICTIONARY.UNMUTE_ICON);
    prefs.toggleMaster(); // OFF
    expect(muteBtnText()).toBe(STAND_DICTIONARY.MUTE_ICON);

    instance.remove();
  });

  it("configures non-cached plane geometry and binds sRGB VideoTexture directly across 2D to Half-SBS transitions", async () => {
    const tex0: DisposableVideoTexture = {
      colorSpace: "srgb",
      needsUpdate: true,
      dispose: vi.fn(),
    };
    const tex1: DisposableVideoTexture = {
      colorSpace: "srgb",
      needsUpdate: true,
      dispose: vi.fn(),
    };
    const textureFactory = vi
      .fn<() => DisposableVideoTexture>()
      .mockReturnValueOnce(tex0)
      .mockReturnValueOnce(tex1);

    const attributes = new Map<string, string>();
    const video: VideoElementLike = {
      id: "",
      src: "",
      muted: true,
      paused: true,
      loop: false,
      playsInline: true,
      crossOrigin: null,
      preload: "metadata",
      style: {},
      setAttribute: vi.fn((k: string, v: string) => {
        attributes.set(k, v);
      }),
      removeAttribute: vi.fn((k: string) => {
        attributes.delete(k);
        if (k === "src") {
          video.src = "";
        }
      }),
      play: vi.fn(async () => {
        video.paused = false;
      }),
      pause: vi.fn(() => {
        video.paused = true;
      }),
      load: vi.fn(),
    };
    const videoController = new SharedVideoController({
      createVideoElement: () => video,
      createVideoTexture: textureFactory,
    });

    const items: StandMediaItem[] = [
      {
        id: "vid-2d",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.VIDEO_2D,
        title: "Video 2D",
        creatorName: "",
        description: "Desc 2D",
        mediaUrl: "https://cdn.example.com/2d.mp4",
        posterUrl: "https://cdn.example.com/p0.webp",
        width: 1920,
        height: 1080,
        sortOrder: 0,
      },
      {
        id: "vid-sbs",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.VIDEO_STEREO_SBS,
        title: "Video Half-SBS",
        creatorName: "",
        description: "Desc SBS",
        mediaUrl: "https://cdn.example.com/sbs.mp4",
        posterUrl: "https://cdn.example.com/p1.webp",
        width: 1080,
        height: 1920,
        sortOrder: 1,
      },
    ];

    inspectionController.setExhibits([
      {
        id: `${RoomId.WIXARIKA}:${StandId.ARTE}`,
        title: "Arte",
        description: "Desc",
        mediaType: ExhibitMediaType.VIDEO_2D,
        galleryPosition: { x: 0, y: 1.76, z: -3.2 },
        galleryRotation: { x: 0, y: 0, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const { el, instance } = createStandHost(items, StandId.ARTE, RoomId.WIXARIKA, {
      inspectionController,
      videoController,
    });
    inspectionController.setExhibits([
      {
        id: `${RoomId.WIXARIKA}:${StandId.ARTE}`,
        title: "Arte",
        description: "Desc",
        mediaType: ExhibitMediaType.VIDEO_2D,
        galleryPosition: { x: 0, y: 1.76, z: -3.2 },
        galleryRotation: { x: 0, y: 0, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const leftPlane = el.querySelector(".cv-stand-left-plane") as HTMLElement & {
      object3D?: { traverse?: (cb: (node: unknown) => void) => void };
    };
    const rightPlane = el.querySelector(".cv-stand-right-plane") as HTMLElement & {
      object3D?: { traverse?: (cb: (node: unknown) => void) => void };
    };

    const leftMaterial = { map: null as unknown, needsUpdate: false };
    const rightMaterial = { map: null as unknown, needsUpdate: false };
    leftPlane.object3D = {
      traverse: (cb) => cb({ material: leftMaterial }),
    };
    rightPlane.object3D = {
      traverse: (cb) => cb({ material: rightMaterial }),
    };

    // (a) Initial IDLE geometry includes skipCache: true with 16:9 dimensions
    expect(leftPlane.getAttribute("geometry")).toContain("primitive: plane");
    expect(leftPlane.getAttribute("geometry")).toContain("width: 1.5");
    expect(leftPlane.getAttribute("geometry")).toContain("height: 0.844");
    expect(leftPlane.getAttribute("geometry")).toContain("skipCache: true");
    expect(rightPlane.getAttribute("geometry")).toContain("skipCache: true");

    // (b) Inspecting VIDEO_2D binds tex0 directly on leftPlane via synchronous material src clear
    const leftSetAttrSpy = vi.spyOn(leftPlane, "setAttribute");
    const rightSetAttrSpy = vi.spyOn(rightPlane, "setAttribute");
    await instance.inspect();
    expect(leftSetAttrSpy).not.toHaveBeenCalledWith("src", "");
    expect(leftPlane.getAttribute("material")).toContain("shader: flat; color: #ffffff; src: ");
    expect(leftMaterial.map).toBe(tex0);
    expect(leftMaterial.needsUpdate).toBe(true);
    expect(rightPlane.getAttribute("visible")).toBe("false");
    expect(rightMaterial.map).toBeNull();

    // (c) Advancing to VIDEO_STEREO_SBS updates geometry with skipCache and binds tex1 on both eyes
    leftSetAttrSpy.mockClear();
    rightSetAttrSpy.mockClear();
    await instance.nextSlide();
    expect(leftPlane.getAttribute("geometry")).toContain("width: 0.602");
    expect(leftPlane.getAttribute("geometry")).toContain("height: 1.07");
    expect(leftPlane.getAttribute("geometry")).toContain("skipCache: true");
    expect(rightPlane.getAttribute("geometry")).toContain("width: 0.602");
    expect(rightPlane.getAttribute("geometry")).toContain("height: 1.07");
    expect(rightPlane.getAttribute("geometry")).toContain("skipCache: true");
    expect(rightPlane.getAttribute("visible")).toBe("true");
    expect(leftSetAttrSpy).not.toHaveBeenCalledWith("src", "");
    expect(rightSetAttrSpy).not.toHaveBeenCalledWith("src", "");
    expect(leftPlane.getAttribute("material")).toContain("shader: flat; color: #ffffff; src: ");
    expect(rightPlane.getAttribute("material")).toContain("shader: flat; color: #ffffff; src: ");
    expect(leftMaterial.map).toBe(tex1);
    expect(rightMaterial.map).toBe(tex1);
    expect((leftMaterial.map as DisposableVideoTexture).colorSpace).toBe("srgb");
    expect(leftMaterial.needsUpdate).toBe(true);
    expect(rightMaterial.needsUpdate).toBe(true);

    instance.remove();
  });

  it("renders Half-SBS video poster in 2D mode and toggles loading spinner while playVideo is pending", async () => {
    let resolvePlay!: (tex: DisposableVideoTexture | null) => void;
    const deferredTex: DisposableVideoTexture = {
      colorSpace: "srgb",
      needsUpdate: true,
      dispose: vi.fn(),
    };
    const playVideoMock = vi.fn(
      () =>
        new Promise<DisposableVideoTexture | null>((resolve) => {
          resolvePlay = resolve;
        }),
    );

    const mockVideoController = {
      playVideo: playVideoMock,
      stopAndRelease: vi.fn(),
      togglePause: vi.fn(async () => false),
      toggleMute: vi.fn(() => true),
      isPlaying: vi.fn(() => true),
      isMuted: vi.fn(() => true),
      subscribeStateChange: vi.fn(() => () => {}),
    } as unknown as SharedVideoController;

    const items: StandMediaItem[] = [
      {
        id: "vid-sbs-loading",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.VIDEO_STEREO_SBS,
        title: "Danza SBS",
        creatorName: "",
        description: "Desc",
        mediaUrl: "https://cdn.example.com/sbs.mp4",
        posterUrl: "https://cdn.example.com/sbs-poster.webp",
        width: 1920,
        height: 1080,
        sortOrder: 0,
      },
    ];

    inspectionController.setExhibits([
      {
        id: `${RoomId.WIXARIKA}:${StandId.ARTE}`,
        title: "Arte",
        description: "Desc",
        mediaType: ExhibitMediaType.VIDEO_2D,
        galleryPosition: { x: 0, y: 1.76, z: -3.2 },
        galleryRotation: { x: 0, y: 0, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const { el, instance } = createStandHost(items, StandId.ARTE, RoomId.WIXARIKA, {
      inspectionController,
      videoController: mockVideoController,
    });
    inspectionController.setExhibits([
      {
        id: `${RoomId.WIXARIKA}:${StandId.ARTE}`,
        title: "Arte",
        description: "Desc",
        mediaType: ExhibitMediaType.VIDEO_STEREO_SBS,
        galleryPosition: { x: 0, y: 1.76, z: -3.2 },
        galleryRotation: { x: 0, y: 0, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const leftPlane = el.querySelector(".cv-stand-left-plane")!;
    const rightPlane = el.querySelector(".cv-stand-right-plane")!;
    const spinner = el.querySelector(".cv-stand-loading-spinner");

    // (a) IDLE shows 2D poster and hidden spinner without active rotation loop
    expect(spinner).not.toBeNull();
    expect(spinner?.getAttribute("visible")).toBe("false");
    const spinnerRing = spinner?.querySelector("a-ring");
    expect(spinnerRing?.getAttribute("animation__spinner_rotate")).toBeNull();
    expect(leftPlane.getAttribute("src")).toBe("https://cdn.example.com/sbs-poster.webp");
    expect(leftPlane.getAttribute("cv-stereo-media")).toContain("isHalfSBS: false");
    expect(rightPlane.getAttribute("visible")).toBe("false");

    // (b) Pending playVideo shows spinner over 2D poster and enables rotation animation
    const inspectPromise = instance.inspect();
    await Promise.resolve();
    expect(spinner?.getAttribute("visible")).toBe("true");
    expect(spinnerRing?.getAttribute("animation__spinner_rotate")).toContain("loop: true");
    expect(leftPlane.getAttribute("cv-stereo-media")).toContain("isHalfSBS: false");
    expect(rightPlane.getAttribute("visible")).toBe("false");

    // (c) Resolving playVideo hides spinner and removes rotation animation
    resolvePlay(deferredTex);
    await inspectPromise;
    expect(spinner?.getAttribute("visible")).toBe("false");
    expect(spinnerRing?.getAttribute("animation__spinner_rotate")).toBeNull();
    expect(leftPlane.getAttribute("cv-stereo-media")).toContain("isHalfSBS: true");
    expect(rightPlane.getAttribute("visible")).toBe("true");

    // Re-inspect while pending then returnToGallery clears spinner immediately
    instance.returnToGallery();
    const secondInspect = instance.inspect();
    await Promise.resolve();
    expect(spinner?.getAttribute("visible")).toBe("true");
    instance.returnToGallery();
    expect(spinner?.getAttribute("visible")).toBe("false");
    resolvePlay(deferredTex);
    await secondInspect;
    expect(spinner?.getAttribute("visible")).toBe("false");

    instance.remove();
  });

  it("renders STATIC_SINGLE Vestibule stand without countBadge, billboard, or paginator, centers close button, and swaps texture on viewMode update", async () => {
    (globalThis as unknown as { AFRAME?: unknown }).AFRAME = {};
    const inspectionController = new ExhibitInspectionController();
    const { controller: mockVideoController } = createMockVideoController();

    const staticItems = getStaticStandItems(
      RoomId.LOBBY,
      StandId.BIENVENIDA,
      "vr",
    ) as unknown as readonly StandMediaItem[];

    const { el, instance } = createStandHost(
      staticItems,
      StandId.BIENVENIDA,
      RoomId.LOBBY,
      {
        inspectionController,
        videoController: mockVideoController,
      },
    );
    inspectionController.setExhibits([
      {
        id: `${RoomId.LOBBY}:${StandId.BIENVENIDA}`,
        title: "Bienvenida",
        description: "",
        mediaType: ExhibitMediaType.IMAGE_2D,
        galleryPosition: { x: -1.835, y: 1.76, z: 2.621 },
        galleryRotation: { x: 0, y: 145, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const leftPlane = el.querySelector(".cv-stand-left-plane")!;
    const frame = el.querySelector(".cv-stand-frame")!;
    const billboard = el.querySelector(".cv-stand-billboard")!;
    const controlBarLeft = el.querySelector(".cv-stand-control-bar-left")!;
    const controlBarRight = el.querySelector(".cv-stand-control-bar-right")!;
    const prevBtn = el.querySelector(".cv-stand-prev-btn")!;
    const nextBtn = el.querySelector(".cv-stand-next-btn")!;
    const counterText = el.querySelector(".cv-stand-counter")!;
    const playBtn = el.querySelector(".cv-stand-play-btn")!;
    const muteBtn = el.querySelector(".cv-stand-mute-btn")!;
    const closeBtn = el.querySelector(".cv-stand-close-btn")!;

    // IDLE: no header planes, no countBadge, enlarged frame/media bounds, VR guide image bound
    expect(el.querySelector(".cv-stand-header")).toBeNull();
    expect(el.querySelector(".cv-stand-header-bg")).toBeNull();
    expect(el.querySelector(".cv-stand-count-badge")).toBeNull();
    expect(controlBarLeft.getAttribute("visible")).toBe("false");
    expect(controlBarRight.getAttribute("visible")).toBe("false");
    expect(Number(frame.getAttribute("width"))).toBeCloseTo(1.8, 2);
    expect(Number(frame.getAttribute("height"))).toBeCloseTo(1.2, 2);
    expect(Number(leftPlane.getAttribute("width"))).toBeCloseTo(1.64, 3);
    expect(Number(leftPlane.getAttribute("height"))).toBeCloseTo(1.039, 3);
    expect(leftPlane.getAttribute("src")).toBe(
      VESTIBULE_STATIC_ASSETS.BIENVENIDA_VR,
    );
    expect(leftPlane.classList.contains("clickable")).toBe(true);

    // Live viewMode switch while IDLE updates image to 2D guide
    instance.data.viewMode = "2d";
    instance.update({ viewMode: "vr" });
    expect(leftPlane.getAttribute("src")).toBe(
      VESTIBULE_STATIC_ASSETS.BIENVENIDA_2D,
    );

    // INSPECTING: billboard & controlBar clusters stay hidden, closeBtn at top-right frame corner
    await instance.inspect();
    expect(billboard.getAttribute("visible")).toBe("false");
    expect(billboard.getAttribute("animation__panel_in")).toBeNull();
    expect(controlBarLeft.getAttribute("visible")).toBe("false");
    expect(controlBarRight.getAttribute("visible")).toBe("false");
    expect(prevBtn.getAttribute("visible")).toBe("false");
    expect(nextBtn.getAttribute("visible")).toBe("false");
    expect(counterText.getAttribute("visible")).toBe("false");
    expect(playBtn.getAttribute("visible")).toBe("false");
    expect(muteBtn.getAttribute("visible")).toBe("false");
    expect(prevBtn.classList.contains("clickable")).toBe(false);
    expect(nextBtn.classList.contains("clickable")).toBe(false);
    expect(closeBtn.getAttribute("visible")).toBe("true");
    expect(closeBtn.classList.contains("clickable")).toBe(true);
    expect(closeBtn.getAttribute("position")).toBe("0.85 0.55 0.085");

    instance.returnToGallery();
    expect(billboard.getAttribute("visible")).toBe("false");
    instance.remove();
  });

  it("auto-dims overlaid controls after 3000ms INSPECTING inactivity and wakes on media tap or hover without dimming IDLE or close button", async () => {
    vi.useFakeTimers();
    const { controller: videoController } = createMockVideoController();
    const items: StandMediaItem[] = [
      {
        id: "dim-vid",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.VIDEO_2D,
        title: "Danza",
        creatorName: "Artista",
        description: "Desc",
        mediaUrl: "https://cdn.example.com/dance.mp4",
        posterUrl: "https://cdn.example.com/dance-poster.jpg",
        sortOrder: 0,
      },
      {
        id: "dim-img",
        roomId: RoomId.WIXARIKA,
        standId: StandId.ARTE,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Foto",
        creatorName: "Artista",
        description: "Desc 2",
        mediaUrl: "https://cdn.example.com/photo.jpg",
        sortOrder: 1,
      },
    ];

    inspectionController.setExhibits([
      {
        id: `${RoomId.WIXARIKA}:${StandId.ARTE}`,
        title: "Arte",
        description: "Desc",
        mediaType: ExhibitMediaType.VIDEO_2D,
        galleryPosition: { x: 0, y: 1.76, z: -3.2 },
        galleryRotation: { x: 0, y: 0, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const { el, instance } = createStandHost(items, StandId.ARTE, RoomId.WIXARIKA, {
      inspectionController,
      videoController,
    });

    const leftPlane = el.querySelector(".cv-stand-left-plane")!;
    const prevBtn = el.querySelector(".cv-stand-prev-btn")!;
    const playBtn = el.querySelector(".cv-stand-play-btn")!;
    const closeBtn = el.querySelector(".cv-stand-close-btn")!;
    const counter = el.querySelector(".cv-stand-counter")! as HTMLElement & {
      getObject3D?: (type: string) => { material: { map: unknown; opacity: number; transparent: boolean; needsUpdate: boolean } } | null;
    };
    const prevLabel = prevBtn.querySelector("[cv-canvas-text]")! as HTMLElement & {
      getObject3D?: (type: string) => { material: { map: unknown; opacity: number; transparent: boolean; needsUpdate: boolean } } | null;
    };
    const mockCounterTex = { id: "counter-tex" };
    const mockPrevTex = { id: "prev-tex" };
    const counterMat = { map: mockCounterTex, opacity: 1, transparent: true, needsUpdate: false };
    const prevLabelMat = { map: mockPrevTex, opacity: 1, transparent: true, needsUpdate: false };
    counter.getObject3D = (t) => (t === "mesh" ? { material: counterMat } : null);
    prevLabel.getObject3D = (t) => (t === "mesh" ? { material: prevLabelMat } : null);
    const counterMatAttrBefore = counter.getAttribute("material");
    const prevLabelMatAttrBefore = prevLabel.getAttribute("material");
    const backdropLeft = el.querySelector(".cv-stand-overlay-backdrop-left")!;
    const wakeRight = el.querySelector(".cv-stand-reticle-wake-right")!;

    // IDLE never starts dim timer and leftPlane has no passive wake attribute
    expect(el.getAttribute("data-controls-dimmed")).toBe("false");
    expect(leftPlane.hasAttribute("data-stand-media-wake")).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(el.getAttribute("data-controls-dimmed")).toBe("false");
    expect(prevBtn.getAttribute("material")).not.toContain("opacity: 0.25");

    // Enter INSPECTING -> leftPlane gains data-stand-media-wake="true", full opacity initially
    await instance.inspect();
    expect(leftPlane.getAttribute("data-stand-media-wake")).toBe("true");
    expect(el.getAttribute("data-controls-dimmed")).toBe("false");
    expect(counterMat.map).toBe(mockCounterTex);
    expect(prevLabelMat.map).toBe(mockPrevTex);

    // Advance 3000ms -> overlaid controls dim semi-transparently (0.25) WITHOUT wiping canvas-text material/map
    await vi.advanceTimersByTimeAsync(STAND_ANIMATION_TOKENS.CONTROLS_DIM_DELAY_MS);
    expect(el.getAttribute("data-controls-dimmed")).toBe("true");
    expect(prevBtn.getAttribute("material")).toContain("opacity: 0.25");
    expect(prevBtn.getAttribute("material")).toContain("transparent: true");
    expect(prevBtn.getAttribute("material")).toContain("depthWrite: false");
    expect(playBtn.getAttribute("material")).toContain("opacity: 0.25");
    expect(counter.getAttribute("data-opacity")).toBe("0.25");
    expect(prevLabel.getAttribute("data-opacity")).toBe("0.25");
    expect(counterMat.opacity).toBe(0.25);
    expect(prevLabelMat.opacity).toBe(0.25);
    expect(counterMat.map).toBe(mockCounterTex);
    expect(prevLabelMat.map).toBe(mockPrevTex);
    expect(counter.getAttribute("material")).toBe(counterMatAttrBefore);
    expect(prevLabel.getAttribute("material")).toBe(prevLabelMatAttrBefore);
    expect(backdropLeft.getAttribute("material")).toContain("opacity: 0.195");
    expect(closeBtn.getAttribute("material")).not.toContain("opacity: 0.25");

    // Passive media tap wake restores 1.0 (preserving canvas textures) and restarts 3000ms timer
    leftPlane.dispatchEvent(new CustomEvent("cv-stand-media-wake", { bubbles: true }));
    expect(el.getAttribute("data-controls-dimmed")).toBe("false");
    expect(prevBtn.getAttribute("material")).toContain("opacity: 1");
    expect(prevBtn.getAttribute("material")).toContain("transparent: false");
    expect(prevBtn.getAttribute("material")).toContain("depthWrite: true");
    expect(counter.getAttribute("data-opacity")).toBe("1");
    expect(counterMat.opacity).toBe(1);
    expect(prevLabelMat.opacity).toBe(1);
    expect(counterMat.map).toBe(mockCounterTex);
    expect(prevLabelMat.map).toBe(mockPrevTex);
    expect(backdropLeft.getAttribute("material")).toContain("opacity: 0.78");

    // Wait 3000ms to dim again, then test reticle hover wake pausing timer
    await vi.advanceTimersByTimeAsync(STAND_ANIMATION_TOKENS.CONTROLS_DIM_DELAY_MS);
    expect(el.getAttribute("data-controls-dimmed")).toBe("true");
    wakeRight.dispatchEvent(
      new CustomEvent("cv-stand-controls-wake", {
        detail: { active: true },
        bubbles: true,
      }),
    );
    expect(el.getAttribute("data-controls-dimmed")).toBe("false");
    await vi.advanceTimersByTimeAsync(4000);
    expect(el.getAttribute("data-controls-dimmed")).toBe("false");

    // Leaving wake zone resumes 3000ms inactivity timer
    wakeRight.dispatchEvent(
      new CustomEvent("cv-stand-controls-wake", {
        detail: { active: false },
        bubbles: true,
      }),
    );
    await vi.advanceTimersByTimeAsync(STAND_ANIMATION_TOKENS.CONTROLS_DIM_DELAY_MS);
    expect(el.getAttribute("data-controls-dimmed")).toBe("true");

    // Mouse hover on button wakes and pauses until mouseleave
    playBtn.dispatchEvent(new Event("mouseenter"));
    expect(el.getAttribute("data-controls-dimmed")).toBe("false");
    await vi.advanceTimersByTimeAsync(4000);
    expect(el.getAttribute("data-controls-dimmed")).toBe("false");
    playBtn.dispatchEvent(new Event("mouseleave"));

    // Returning to gallery clears pending dim timer, removes wake attribute, and restores IDLE opacity 1.0
    instance.returnToGallery();
    expect(leftPlane.hasAttribute("data-stand-media-wake")).toBe(false);
    expect(el.getAttribute("data-controls-dimmed")).toBe("false");
    await vi.advanceTimersByTimeAsync(4000);
    expect(el.getAttribute("data-controls-dimmed")).toBe("false");

    instance.remove();
  });

  it("tags STATIC_SINGLE Lobby panels (Bienvenida / Pueblos de Nayarit) for reticle hiding strictly during InspectionState.INSPECTING", async () => {
    const lobbyItems: StandMediaItem[] = [
      {
        id: "static-lobby-bienvenida",
        roomId: RoomId.LOBBY,
        standId: StandId.BIENVENIDA,
        mediaType: ExhibitMediaType.IMAGE_2D,
        title: "Bienvenida",
        creatorName: "",
        description: "",
        mediaUrl: "/assets/vestibule/bienvenida-vr.webp",
        presentationMode: "STATIC_SINGLE",
        width: 1600,
        height: 1014,
        sortOrder: 0,
      },
    ];

    inspectionController.setExhibits([
      {
        id: `${RoomId.LOBBY}:${StandId.BIENVENIDA}`,
        title: "Bienvenida",
        description: "Panel de bienvenida",
        mediaType: ExhibitMediaType.IMAGE_2D,
        galleryPosition: { x: -2.2, y: 1.6, z: 3.1 },
        galleryRotation: { x: 0, y: 145, z: 0 },
        autoRotate: false,
        rotationSpeed: 0,
      },
    ]);

    const { el, instance } = createStandHost(
      lobbyItems,
      StandId.BIENVENIDA,
      RoomId.LOBBY,
      { inspectionController },
    );
    const leftPlane = el.querySelector(".cv-stand-left-plane")!;
    const rightPlane = el.querySelector(".cv-stand-right-plane")!;
    const controlBarLeft = el.querySelector(".cv-stand-control-bar-left")!;
    const controlBarRight = el.querySelector(".cv-stand-control-bar-right")!;

    expect(leftPlane.getAttribute("data-reticle-media-hide")).toBeNull();
    expect(leftPlane.classList.contains("clickable")).toBe(true);
    expect(controlBarLeft.getAttribute("visible")).toBe("false");
    expect(controlBarRight.getAttribute("visible")).toBe("false");

    await instance.inspect();
    expect(leftPlane.getAttribute("data-reticle-media-hide")).toBe("true");
    expect(rightPlane.getAttribute("data-reticle-media-hide")).toBe("true");
    expect(leftPlane.classList.contains("clickable")).toBe(false);
    expect(leftPlane.hasAttribute("data-stand-media-wake")).toBe(false);
    expect(controlBarLeft.getAttribute("visible")).toBe("false");
    expect(controlBarRight.getAttribute("visible")).toBe("false");

    instance.returnToGallery();
    expect(leftPlane.getAttribute("data-reticle-media-hide")).toBeNull();
    expect(rightPlane.getAttribute("data-reticle-media-hide")).toBeNull();
    expect(leftPlane.classList.contains("clickable")).toBe(true);

    instance.remove();
  });
});
