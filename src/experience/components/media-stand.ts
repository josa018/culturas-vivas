import { computeContainDimensions } from "../aspect-ratio";
import { estimateBillboardContentHeightPx } from "../canvas-text-renderer";
import {
  computeCenteredMediaCenterY,
  computeSplitControlBarLayout,
  computeStandCloseButtonPosition,
  computeStandFrameLayout,
  computeVideoBadgePosition,
} from "../media-stand-layout";
import {
  CANVAS_TEXT_DEFAULTS,
  EXHIBIT_DICTIONARY,
  INSPECTION_TARGET_TOKENS,
  INSPECTION_TIMINGS,
  InspectionState,
  RETICLE_TOKENS,
  ROOM_CENTER_COORDINATE,
  ROOM_LAYOUT_TOKENS,
  STAND_ANIMATION_TOKENS,
  STAND_CONTROLS_WAKE_EVENT,
  STAND_DICTIONARY,
  STAND_DIMENSIONS,
  STAND_MEDIA_WAKE_EVENT,
  STATION_ARCHITECTURE_TOKENS,
  type Vector3D,
} from "../constants";
import { type ExhibitInspectionController } from "../inspection-controller";
import { MediaCarouselController } from "../media-carousel-controller";
import type { StandMediaItem } from "../media-types";
import { resolveStandItemMediaUrl } from "../../shared/room-catalog";
import {
  getSharedVideoController,
  type DisposableVideoTexture,
  type SharedVideoController,
} from "../shared-video-controller";
import {
  getSharedSpatialMediaAudio,
  type SpatialMediaAudio,
} from "../audio/spatial-media-audio";
import { SfxId } from "../audio/audio-constants";
import { getSharedSfxPlayer } from "../audio/sfx-player";
import { createCanvasTextPlane, setCanvasTextElement } from "./canvas-text";
import { getSharedInspectionController } from "./inspectable";
import { createContactShadowDecal } from "../shadow-baker";

const STAND_VISUAL_TOKENS = {
  SURFACE_COLOR: "#0f172a",
  MEDIA_ACTIVE_COLOR: "#ffffff",
  MEDIA_ACTIVE_MATERIAL: "shader: flat; color: #ffffff; src: ",
  MEDIA_PLANE_GEOMETRY_PRIMITIVE: "plane",
  MEDIA_PLANE_SKIP_CACHE: true,
  VR_MODE_VALUE: "vr",
  SPINNER_Z_OFFSET: 0.03,
  SPINNER_BACKDROP_RADIUS: 0.11,
  SPINNER_BACKDROP_OPACITY: 0.72,
  SPINNER_RING_RADIUS_INNER: 0.055,
  SPINNER_RING_RADIUS_OUTER: 0.075,
  SPINNER_RING_THETA_LENGTH_DEG: 270,
  SPINNER_RING_SEGMENTS: 32,
  SPINNER_ROTATE_DUR_MS: 900,
  HEADER_BG_COLOR: "#1e293b",
  HEADER_TITLE_COLOR: "#EDE8DF",
  MEDIA_TITLE_COLOR: "#FDE68A",
  TEXT_PRIMARY: "#EDE8DF",
  TEXT_MUTED: "#CBD5E1",
  OVERLAY_BG_COLOR: "#0B0F17",
  OVERLAY_BG_OPACITY: 0.78,
  CONTROLS_DIM_OPACITY: 0.25,
  CLOSE_BG_COLOR: "#ef4444",
  CONTROL_BG_COLOR: "#283548",
  CONTROL_TEXT_COLOR: "#f8fafc",
  COUNTER_TEXT_COLOR: "#EDE8DF",
  HEADER_TEXT_WIDTH_M: 1.2,
  HEADER_TEXT_HEIGHT_M: 0.168,
  HEADER_TEXT_FONT_PX: 82,
  HEADER_TEXT_POS: `0 ${STAND_DIMENSIONS.HEADER_OFFSET_Y_M} 0.03`,
  BUTTON_GLYPH_FONT_PX: 76,
  EMPTY_PLACEHOLDER_WIDTH_M: 1.4,
  EMPTY_PLACEHOLDER_HEIGHT_M: 0.312,
  EMPTY_PLACEHOLDER_FONT_PX: 77,
  EMPTY_PLACEHOLDER_CANVAS_WIDTH: 896,
  EMPTY_PLACEHOLDER_CANVAS_HEIGHT: 200,
  COUNTER_WIDTH_M: 0.28,
  COUNTER_HEIGHT_M: 0.12,
  COUNTER_FONT_PX: 64,
  COUNTER_CANVAS_WIDTH: 280,
  COUNTER_CANVAS_HEIGHT: 120,
  PREV_BTN_X: -0.68,
  COUNTER_X: STAND_DIMENSIONS.COUNTER_MULTI_X_M,
  NEXT_BTN_X: -0.24,
  PLAY_BTN_X: 0.51,
  MUTE_BTN_X: 0.68,
  MEDIA_GROUP_POS: `0 0 ${STAND_ANIMATION_TOKENS.MEDIA_RECESS_Z_M}`,
  ROTATION_RAD_TO_DEG: 180 / Math.PI,
} as const;

export interface MediaStandComponentData {
  roomId: string;
  standId: string;
  label: string;
  accentColor: string;
  viewMode: string;
  galleryPosition: Vector3D;
  galleryRotation: Vector3D;
  itemsJson: string;
}

export interface MediaStandEntity extends HTMLElement {
  standItems?: StandMediaItem[];
  setAttribute(name: string, value: unknown, ...rest: unknown[]): void;
}

export interface MediaStandDependencies {
  readonly getInspectionController?: () => ExhibitInspectionController;
  readonly getVideoController?: () => SharedVideoController;
  readonly getSpatialMediaAudio?: () => SpatialMediaAudio;
  readonly prefetchImage?: (url: string) => void;
}

export interface MediaStandComponentInstance {
  el: MediaStandEntity;
  data: MediaStandComponentData;
  exhibitId: string;
  carousel: MediaCarouselController;
  localState: InspectionState;
  ownsActiveVideo: boolean;
  isLoadingVideo: boolean;
  isPlayingLiveVideo: boolean;
  inspectionTargetPosition?: Vector3D | null;
  unsubscribeInspection: (() => void) | null;
  cleanupListeners: Array<() => void>;
  elements: StandDomElements | null;
  transitionEpoch: number;
  panelDelayTimer: ReturnType<typeof setTimeout> | null;
  panelSettleTimer: ReturnType<typeof setTimeout> | null;
  hidePanelTimer: ReturnType<typeof setTimeout> | null;
  controlsDimTimer: ReturnType<typeof setTimeout> | null;
  isControlsDimmed: boolean;
  isHoveringControls: boolean;
  panelInCompleteHandler: (() => void) | null;
  panelOutCompleteHandler: (() => void) | null;
  resolvedBillboardContentKey: string | null;
  resolvedBillboardHeightM: number | null;
  init: () => void;
  update: (oldData: Partial<MediaStandComponentData>) => void;
  remove: () => void;
  getLocalState: () => InspectionState;
  inspect: () => Promise<void>;
  returnToGallery: () => void;
  nextSlide: () => Promise<void>;
  prevSlide: () => Promise<void>;
  togglePlay: () => Promise<void>;
  toggleMute: () => void;
}

interface StandDomElements {
  frame: HTMLElement;
  headerBg: HTMLElement | null;
  headerText: HTMLElement | null;
  mediaGroup: HTMLElement;
  loadingSpinner: HTMLElement;
  videoBadge: HTMLElement;
  emptyPlaceholder: HTMLElement;
  leftPlane: HTMLElement;
  rightPlane: HTMLElement;
  controlBarLeft: HTMLElement;
  overlayBackdropLeft: HTMLElement;
  reticleWakeLeft: HTMLElement;
  controlBarRight: HTMLElement;
  overlayBackdropRight: HTMLElement;
  reticleWakeRight: HTMLElement;
  prevBtn: HTMLElement;
  counterText: HTMLElement;
  nextBtn: HTMLElement;
  playBtn: HTMLElement;
  muteBtn: HTMLElement;
  closeBtn: HTMLElement;
  billboard: HTMLElement;
  billboardBg: HTMLElement;
  billboardContent: HTMLElement;
}

function defaultPrefetchImage(url: string): void {
  if (typeof Image === "undefined" || !url) {
    return;
  }
  const preloader = new Image();
  preloader.crossOrigin = "anonymous";
  preloader.src = url;
}

function isStaticSingleStand(instance: MediaStandComponentInstance): boolean {
  return (
    instance.carousel.getCount() === 1 &&
    instance.carousel.getCurrentItem()?.presentationMode === "STATIC_SINGLE"
  );
}

function setToggleClass(el: Element, className: string, enabled: boolean): void {
  if (enabled) {
    el.classList.add(className);
  } else {
    el.classList.remove(className);
  }
}

function parseStandItems(el: MediaStandEntity, itemsJson: string): StandMediaItem[] {
  if (Array.isArray(el.standItems)) {
    return [...el.standItems];
  }
  if (!itemsJson || itemsJson === "[]") {
    return [];
  }
  try {
    const parsed = JSON.parse(itemsJson);
    return Array.isArray(parsed) ? (parsed as StandMediaItem[]) : [];
  } catch {
    return [];
  }
}

function createControlButton(
  className: string,
  iconText: string,
  x: number,
  bgColor: string,
  textColor: string,
): HTMLElement {
  const btn = document.createElement("a-entity");
  btn.setAttribute("class", className);
  btn.setAttribute("cv-interactive-feedback", "");
  btn.setAttribute("position", `${x} 0 0.02`);
  btn.setAttribute("visible", "false");
  btn.setAttribute(
    "geometry",
    `primitive: box; width: ${STAND_DIMENSIONS.CONTROL_BTN_SIZE_M}; height: ${STAND_DIMENSIONS.CONTROL_BTN_SIZE_M}; depth: ${STAND_ANIMATION_TOKENS.CONTROL_BTN_DEPTH_M}`,
  );
  btn.setAttribute("material", `shader: lambert; color: ${bgColor}`);

  const label = createCanvasTextPlane({
    className: `${className}-label`,
    value: iconText,
    color: textColor,
    align: "center",
    baseline: "middle",
    width: STAND_DIMENSIONS.CONTROL_BTN_SIZE_M * 0.85,
    height: STAND_DIMENSIONS.CONTROL_BTN_SIZE_M * 0.85,
    fontSizePx: STAND_VISUAL_TOKENS.BUTTON_GLYPH_FONT_PX,
    fontWeight: "700",
    canvasWidth: 128,
    canvasHeight: 128,
    maxLines: 1,
    position: `0 0 ${Number((STAND_ANIMATION_TOKENS.CONTROL_BTN_DEPTH_M / 2 + 0.004).toFixed(3))}`,
  });

  btn.appendChild(label);
  return btn;
}

function buildMediaPlaneGeometryAttr(width: number, height: number): string {
  return `primitive: ${STAND_VISUAL_TOKENS.MEDIA_PLANE_GEOMETRY_PRIMITIVE}; width: ${width}; height: ${height}; skipCache: ${STAND_VISUAL_TOKENS.MEDIA_PLANE_SKIP_CACHE}`;
}

/**
 * Updates both direct non-cached A-Frame geometry and mapped width/height attributes synchronously.
 */
function applyMediaPlaneGeometry(
  plane: HTMLElement,
  width: number,
  height: number,
): void {
  plane.setAttribute("geometry", buildMediaPlaneGeometryAttr(width, height));
  plane.setAttribute("width", String(width));
  plane.setAttribute("height", String(height));
}

function createMediaEyePlane(className: string): HTMLElement {
  const plane = document.createElement("a-plane");
  plane.setAttribute("class", className);
  applyMediaPlaneGeometry(
    plane,
    STAND_DIMENSIONS.MAX_MEDIA_WIDTH_M,
    STAND_DIMENSIONS.MAX_MEDIA_HEIGHT_M,
  );
  plane.setAttribute("position", "0 0 0");
  plane.setAttribute("color", STAND_VISUAL_TOKENS.SURFACE_COLOR);
  plane.setAttribute(
    "material",
    `shader: flat; color: ${STAND_VISUAL_TOKENS.SURFACE_COLOR}`,
  );
  plane.setAttribute("visible", "false");
  return plane;
}

function createMediaSpinner(accentColor: string): HTMLElement {
  const spinner = document.createElement("a-entity");
  spinner.setAttribute("class", "cv-stand-loading-spinner");
  spinner.setAttribute("position", `0 0 ${STAND_VISUAL_TOKENS.SPINNER_Z_OFFSET}`);
  spinner.setAttribute("visible", "false");

  const backdrop = document.createElement("a-circle");
  backdrop.setAttribute("radius", String(STAND_VISUAL_TOKENS.SPINNER_BACKDROP_RADIUS));
  backdrop.setAttribute("segments", String(STAND_VISUAL_TOKENS.SPINNER_RING_SEGMENTS));
  backdrop.setAttribute(
    "material",
    `shader: flat; color: ${STAND_VISUAL_TOKENS.SURFACE_COLOR}; opacity: ${STAND_VISUAL_TOKENS.SPINNER_BACKDROP_OPACITY}; transparent: true; depthWrite: false`,
  );

  const ring = document.createElement("a-ring");
  ring.setAttribute("class", "cv-stand-loading-spinner-ring");
  ring.setAttribute("position", "0 0 0.002");
  ring.setAttribute("radius-inner", String(STAND_VISUAL_TOKENS.SPINNER_RING_RADIUS_INNER));
  ring.setAttribute("radius-outer", String(STAND_VISUAL_TOKENS.SPINNER_RING_RADIUS_OUTER));
  ring.setAttribute("theta-length", String(STAND_VISUAL_TOKENS.SPINNER_RING_THETA_LENGTH_DEG));
  ring.setAttribute("segments-theta", String(STAND_VISUAL_TOKENS.SPINNER_RING_SEGMENTS));
  ring.setAttribute("material", `shader: flat; color: ${accentColor}; side: double`);

  spinner.append(backdrop, ring);
  return spinner;
}

function setSpinnerVisible(spinnerEl: HTMLElement, visible: boolean): void {
  spinnerEl.setAttribute("visible", String(visible));
  const ring =
    spinnerEl.querySelector(".cv-stand-loading-spinner-ring") ??
    spinnerEl.querySelector("a-ring");
  if (!ring) {
    return;
  }
  if (visible) {
    if (!ring.getAttribute("animation__spinner_rotate")) {
      ring.setAttribute(
        "animation__spinner_rotate",
        `property: rotation; from: 0 0 0; to: 0 0 -360; loop: true; dur: ${STAND_VISUAL_TOKENS.SPINNER_ROTATE_DUR_MS}; easing: linear`,
      );
    }
  } else {
    ring.removeAttribute("animation__spinner_rotate");
  }
}

function buildStandDom(
  root: HTMLElement,
  accentColor: string,
  categoryLabel: string,
  staticSingle: boolean = false,
): StandDomElements {
  const frameLayout = computeStandFrameLayout(staticSingle);
  const { maxMediaWidth, maxMediaHeight, frameWidth, frameHeight } = frameLayout;
  const frameOffsetY = frameLayout.frameCenterY;

  const frame = document.createElement("a-box");
  frame.setAttribute("class", "cv-stand-frame");
  frame.setAttribute("width", String(frameWidth));
  frame.setAttribute("height", String(frameHeight));
  frame.setAttribute("depth", String(STAND_ANIMATION_TOKENS.FRAME_BACKING_DEPTH_M));
  frame.setAttribute(
    "position",
    `0 ${frameOffsetY} ${STAND_ANIMATION_TOKENS.FRAME_BACKING_Z_M}`,
  );
  frame.setAttribute("color", STAND_VISUAL_TOKENS.SURFACE_COLOR);
  frame.setAttribute("material", "shader: lambert");

  const railThickness = STAND_ANIMATION_TOKENS.RAIL_THICKNESS_M;
  const railDepth = STAND_ANIMATION_TOKENS.FRAME_DEPTH_M;
  const railCenterZ = STAND_ANIMATION_TOKENS.RAIL_CENTER_Z_M;
  const halfW = frameWidth / 2;
  const halfH = frameHeight / 2;

  const createBevelRail = (w: number, h: number, pos: string): HTMLElement => {
    const rail = document.createElement("a-box");
    rail.setAttribute("class", "cv-stand-bevel-rail");
    rail.setAttribute("width", String(Number(w.toFixed(3))));
    rail.setAttribute("height", String(Number(h.toFixed(3))));
    rail.setAttribute("depth", String(railDepth));
    rail.setAttribute("position", pos);
    rail.setAttribute("color", STAND_VISUAL_TOKENS.HEADER_BG_COLOR);
    rail.setAttribute("material", "shader: lambert");
    return rail;
  };

  const topRail = createBevelRail(
    frameWidth + railThickness * 2,
    railThickness,
    `0 ${Number((frameOffsetY + halfH + railThickness / 2).toFixed(3))} ${railCenterZ}`,
  );
  const bottomRail = createBevelRail(
    frameWidth + railThickness * 2,
    railThickness,
    `0 ${Number((frameOffsetY - halfH - railThickness / 2).toFixed(3))} ${railCenterZ}`,
  );
  const leftRail = createBevelRail(
    railThickness,
    frameHeight,
    `${Number((-halfW - railThickness / 2).toFixed(3))} ${frameOffsetY} ${railCenterZ}`,
  );
  const rightRail = createBevelRail(
    railThickness,
    frameHeight,
    `${Number((halfW + railThickness / 2).toFixed(3))} ${frameOffsetY} ${railCenterZ}`,
  );

  const cornerSize = STAND_ANIMATION_TOKENS.CORNER_ACCENT_SIZE_M;
  const cornerThick = STAND_ANIMATION_TOKENS.CORNER_ACCENT_THICKNESS_M;
  const cornerOffsets: Array<[number, number]> = [
    [-halfW - railThickness / 2, frameOffsetY + halfH + railThickness / 2],
    [halfW + railThickness / 2, frameOffsetY + halfH + railThickness / 2],
    [-halfW - railThickness / 2, frameOffsetY - halfH - railThickness / 2],
    [halfW + railThickness / 2, frameOffsetY - halfH - railThickness / 2],
  ];
  const cornerAccents = cornerOffsets.map(([cx, cy]) => {
    const accent = document.createElement("a-box");
    accent.setAttribute("class", "cv-stand-corner-accent");
    accent.setAttribute("width", String(cornerSize));
    accent.setAttribute("height", String(cornerThick));
    accent.setAttribute("depth", String(railDepth + 0.01));
    accent.setAttribute(
      "position",
      `${Number(cx.toFixed(3))} ${Number(cy.toFixed(3))} ${STAND_ANIMATION_TOKENS.CORNER_ACCENT_Z_M}`,
    );
    accent.setAttribute("color", accentColor);
    accent.setAttribute("material", "shader: lambert");
    return accent;
  });

  let headerBg: HTMLElement | null = null;
  let headerText: HTMLElement | null = null;
  if (!staticSingle) {
    headerBg = document.createElement("a-plane");
    headerBg.setAttribute("class", "cv-stand-header-bg");
    headerBg.setAttribute("width", String(frameWidth));
    headerBg.setAttribute("height", String(STAND_DIMENSIONS.HEADER_HEIGHT_M));
    headerBg.setAttribute(
      "position",
      `0 ${STAND_DIMENSIONS.HEADER_OFFSET_Y_M} 0`,
    );
    headerBg.setAttribute("color", STAND_VISUAL_TOKENS.HEADER_BG_COLOR);
    headerBg.setAttribute("material", "shader: flat; toneMapped: false");

    headerText = createCanvasTextPlane({
      className: "cv-stand-header",
      value: categoryLabel,
      align: "center",
      baseline: "middle",
      color: STAND_VISUAL_TOKENS.HEADER_TITLE_COLOR,
      width: STAND_VISUAL_TOKENS.HEADER_TEXT_WIDTH_M,
      height: STAND_VISUAL_TOKENS.HEADER_TEXT_HEIGHT_M,
      fontSizePx: STAND_VISUAL_TOKENS.HEADER_TEXT_FONT_PX,
      fontWeight: "700",
      canvasWidth: CANVAS_TEXT_DEFAULTS.HEADER_CANVAS_WIDTH,
      canvasHeight: CANVAS_TEXT_DEFAULTS.HEADER_CANVAS_HEIGHT,
      maxLines: 1,
      paddingX: 16,
      paddingY: 12,
      position: STAND_VISUAL_TOKENS.HEADER_TEXT_POS,
    });
  }

  const initialBadgePos = computeVideoBadgePosition(
    maxMediaWidth,
    maxMediaHeight,
  );
  const videoBadge = createCanvasTextPlane({
    className: "cv-stand-video-badge",
    value: STAND_DICTIONARY.VIDEO_BADGE,
    align: "center",
    baseline: "middle",
    color: accentColor,
    backgroundColor: STAND_VISUAL_TOKENS.SURFACE_COLOR,
    width: STAND_DIMENSIONS.VIDEO_BADGE_WIDTH_M,
    height: STAND_DIMENSIONS.VIDEO_BADGE_HEIGHT_M,
    fontSizePx: 40,
    fontWeight: "700",
    canvasWidth: 224,
    canvasHeight: 68,
    maxLines: 1,
    paddingY: 6,
    position: `${initialBadgePos.x} ${initialBadgePos.y} ${initialBadgePos.z}`,
    visible: "false",
  });

  const emptyPlaceholder = createCanvasTextPlane({
    className: "cv-stand-empty-placeholder",
    value: STAND_DICTIONARY.EMPTY_PLACEHOLDER,
    align: "center",
    baseline: "middle",
    color: STAND_VISUAL_TOKENS.TEXT_PRIMARY,
    width: STAND_VISUAL_TOKENS.EMPTY_PLACEHOLDER_WIDTH_M,
    height: STAND_VISUAL_TOKENS.EMPTY_PLACEHOLDER_HEIGHT_M,
    fontSizePx: STAND_VISUAL_TOKENS.EMPTY_PLACEHOLDER_FONT_PX,
    fontWeight: "600",
    canvasWidth: STAND_VISUAL_TOKENS.EMPTY_PLACEHOLDER_CANVAS_WIDTH,
    canvasHeight: STAND_VISUAL_TOKENS.EMPTY_PLACEHOLDER_CANVAS_HEIGHT,
    maxLines: 2,
    position: `0 ${frameOffsetY} 0.03`,
    visible: "false",
  });

  const mediaGroup = document.createElement("a-entity");
  mediaGroup.setAttribute("class", "cv-stand-media-group");
  mediaGroup.setAttribute(
    "position",
    `0 ${staticSingle ? frameOffsetY : 0} ${STAND_ANIMATION_TOKENS.MEDIA_RECESS_Z_M}`,
  );
  mediaGroup.setAttribute("cv-interactive-feedback", "hoverScale: 1.03; hoverZLift: 0.02");

  const leftPlane = createMediaEyePlane("cv-stand-left-plane");
  const rightPlane = createMediaEyePlane("cv-stand-right-plane");
  const loadingSpinner = createMediaSpinner(accentColor);

  mediaGroup.append(leftPlane, rightPlane, loadingSpinner, videoBadge);

  const createOverlayBackdropPlane = (
    className: string,
    widthM: number,
    centerX: number,
  ): HTMLElement => {
    const backdrop = document.createElement("a-plane");
    backdrop.setAttribute("class", className);
    backdrop.setAttribute("width", String(widthM));
    backdrop.setAttribute("height", String(STAND_DIMENSIONS.OVERLAY_BACKDROP_HEIGHT_M));
    backdrop.setAttribute(
      "geometry",
      `primitive: plane; width: ${widthM}; height: ${STAND_DIMENSIONS.OVERLAY_BACKDROP_HEIGHT_M}`,
    );
    backdrop.setAttribute("position", `${centerX} 0 -0.01`);
    backdrop.setAttribute(
      "material",
      `shader: flat; color: ${STAND_VISUAL_TOKENS.OVERLAY_BG_COLOR}; opacity: ${STAND_VISUAL_TOKENS.OVERLAY_BG_OPACITY}; transparent: true; depthWrite: false; toneMapped: false`,
    );
    return backdrop;
  };

  const createReticleWakePlane = (
    className: string,
    widthM: number,
    centerX: number,
  ): HTMLElement => {
    const wakePlane = document.createElement("a-plane");
    wakePlane.setAttribute("class", className);
    wakePlane.setAttribute("data-reticle-wake", "true");
    wakePlane.setAttribute("width", String(widthM));
    wakePlane.setAttribute("height", String(STAND_DIMENSIONS.RETICLE_WAKE_HEIGHT_M));
    wakePlane.setAttribute(
      "geometry",
      `primitive: plane; width: ${widthM}; height: ${STAND_DIMENSIONS.RETICLE_WAKE_HEIGHT_M}`,
    );
    wakePlane.setAttribute(
      "position",
      `${centerX} 0 ${STAND_DIMENSIONS.RETICLE_WAKE_Z_OFFSET_M}`,
    );
    wakePlane.setAttribute(
      "material",
      "shader: flat; opacity: 0; transparent: true; depthWrite: false",
    );
    return wakePlane;
  };

  const controlBarLeft = document.createElement("a-entity");
  controlBarLeft.setAttribute("class", "cv-stand-control-bar-left");
  controlBarLeft.setAttribute(
    "position",
    `0 ${STAND_DIMENSIONS.CONTROL_BAR_OFFSET_Y} ${STAND_DIMENSIONS.CONTROL_BAR_Z_OFFSET_M}`,
  );
  controlBarLeft.setAttribute("visible", "false");

  const overlayBackdropLeft = createOverlayBackdropPlane(
    "cv-stand-overlay-backdrop-left",
    STAND_DIMENSIONS.OVERLAY_LEFT_MULTI_WIDTH_M,
    STAND_DIMENSIONS.OVERLAY_LEFT_MULTI_X_M,
  );
  const reticleWakeLeft = createReticleWakePlane(
    "cv-stand-reticle-wake-left",
    Number(
      (
        STAND_DIMENSIONS.OVERLAY_LEFT_MULTI_WIDTH_M +
        STAND_DIMENSIONS.RETICLE_WAKE_PAD_X_M
      ).toFixed(3),
    ),
    STAND_DIMENSIONS.OVERLAY_LEFT_MULTI_X_M,
  );

  const prevBtn = createControlButton(
    "cv-stand-prev-btn",
    STAND_DICTIONARY.PREV_ICON,
    STAND_VISUAL_TOKENS.PREV_BTN_X,
    STAND_VISUAL_TOKENS.CONTROL_BG_COLOR,
    STAND_VISUAL_TOKENS.CONTROL_TEXT_COLOR,
  );
  const counterText = createCanvasTextPlane({
    className: "cv-stand-counter",
    value: "0 / 0",
    align: "center",
    baseline: "middle",
    color: STAND_VISUAL_TOKENS.COUNTER_TEXT_COLOR,
    width: STAND_VISUAL_TOKENS.COUNTER_WIDTH_M,
    height: STAND_VISUAL_TOKENS.COUNTER_HEIGHT_M,
    fontSizePx: STAND_VISUAL_TOKENS.COUNTER_FONT_PX,
    fontWeight: "700",
    canvasWidth: STAND_VISUAL_TOKENS.COUNTER_CANVAS_WIDTH,
    canvasHeight: STAND_VISUAL_TOKENS.COUNTER_CANVAS_HEIGHT,
    maxLines: 1,
    position: `${STAND_VISUAL_TOKENS.COUNTER_X} 0 0.02`,
  });

  const nextBtn = createControlButton(
    "cv-stand-next-btn",
    STAND_DICTIONARY.NEXT_ICON,
    STAND_VISUAL_TOKENS.NEXT_BTN_X,
    STAND_VISUAL_TOKENS.CONTROL_BG_COLOR,
    STAND_VISUAL_TOKENS.CONTROL_TEXT_COLOR,
  );

  controlBarLeft.append(
    reticleWakeLeft,
    overlayBackdropLeft,
    prevBtn,
    counterText,
    nextBtn,
  );

  const controlBarRight = document.createElement("a-entity");
  controlBarRight.setAttribute("class", "cv-stand-control-bar-right");
  controlBarRight.setAttribute(
    "position",
    `0 ${STAND_DIMENSIONS.CONTROL_BAR_OFFSET_Y} ${STAND_DIMENSIONS.CONTROL_BAR_Z_OFFSET_M}`,
  );
  controlBarRight.setAttribute("visible", "false");

  const overlayBackdropRight = createOverlayBackdropPlane(
    "cv-stand-overlay-backdrop-right",
    STAND_DIMENSIONS.OVERLAY_RIGHT_WIDTH_M,
    STAND_DIMENSIONS.OVERLAY_RIGHT_X_M,
  );
  overlayBackdropRight.setAttribute("visible", "false");
  const reticleWakeRight = createReticleWakePlane(
    "cv-stand-reticle-wake-right",
    Number(
      (
        STAND_DIMENSIONS.OVERLAY_RIGHT_WIDTH_M +
        STAND_DIMENSIONS.RETICLE_WAKE_PAD_X_M
      ).toFixed(3),
    ),
    STAND_DIMENSIONS.OVERLAY_RIGHT_X_M,
  );

  const playBtn = createControlButton(
    "cv-stand-play-btn",
    STAND_DICTIONARY.PAUSE_ICON,
    STAND_VISUAL_TOKENS.PLAY_BTN_X,
    STAND_VISUAL_TOKENS.CONTROL_BG_COLOR,
    STAND_VISUAL_TOKENS.CONTROL_TEXT_COLOR,
  );
  const muteBtn = createControlButton(
    "cv-stand-mute-btn",
    STAND_DICTIONARY.UNMUTE_ICON,
    STAND_VISUAL_TOKENS.MUTE_BTN_X,
    STAND_VISUAL_TOKENS.CONTROL_BG_COLOR,
    STAND_VISUAL_TOKENS.CONTROL_TEXT_COLOR,
  );

  const closePos = computeStandCloseButtonPosition(staticSingle);
  const closeBtn = createControlButton(
    "cv-stand-close-btn",
    EXHIBIT_DICTIONARY.CLOSE_ICON,
    closePos.x,
    STAND_VISUAL_TOKENS.CLOSE_BG_COLOR,
    STAND_VISUAL_TOKENS.CONTROL_TEXT_COLOR,
  );
  closeBtn.setAttribute("position", `${closePos.x} ${closePos.y} ${closePos.z}`);

  controlBarRight.append(
    reticleWakeRight,
    overlayBackdropRight,
    playBtn,
    muteBtn,
  );

  const billboard = document.createElement("a-entity");
  billboard.setAttribute("class", "cv-stand-billboard");
  billboard.setAttribute("position", `0 ${STAND_DIMENSIONS.BILLBOARD_OFFSET_Y} 0.06`);
  billboard.setAttribute(
    "rotation",
    `${INSPECTION_TARGET_TOKENS.BILLBOARD_TILT_X_DEG} 0 0`,
  );
  billboard.setAttribute("visible", "false");

  const billboardBg = document.createElement("a-plane");
  billboardBg.setAttribute("width", String(frameWidth));
  billboardBg.setAttribute("height", String(STAND_DIMENSIONS.BILLBOARD_HEIGHT_M));
  billboardBg.setAttribute("color", STAND_VISUAL_TOKENS.SURFACE_COLOR);
  billboardBg.setAttribute("material", "shader: flat; side: double; toneMapped: false");

  const billboardContent = createCanvasTextPlane({
    className: "cv-stand-billboard-content",
    mode: "billboard",
    value: "",
    creatorName: "",
    description: "",
    color: STAND_VISUAL_TOKENS.MEDIA_TITLE_COLOR,
    backgroundColor: CANVAS_TEXT_DEFAULTS.BILLBOARD_BG_COLOR,
    width: STAND_DIMENSIONS.BILLBOARD_CONTENT_WIDTH_M,
    height: STAND_DIMENSIONS.BILLBOARD_CONTENT_HEIGHT_M,
    canvasWidth: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_WIDTH,
    canvasHeight: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_HEIGHT,
    paddingX: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_X_PX,
    paddingY: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_Y_PX,
    autoHeight: true,
    position: "0 0 0.03",
  });

  billboard.append(billboardBg, billboardContent);

  const contactShadow = createContactShadowDecal({
    width: 1.35,
    depth: 0.72,
    yOffset: Number(
      (
        -(
          ROOM_LAYOUT_TOKENS.STAND_ELEVATION_M -
          STATION_ARCHITECTURE_TOKENS.CONTACT_SHADOW_CLEARANCE_M
        )
      ).toFixed(2),
    ),
  });

  const rootChildren: HTMLElement[] = [
    frame,
    topRail,
    bottomRail,
    leftRail,
    rightRail,
    ...cornerAccents,
  ];
  if (headerBg && headerText) {
    rootChildren.push(headerBg, headerText);
  }
  rootChildren.push(
    closeBtn,
    emptyPlaceholder,
    mediaGroup,
    controlBarLeft,
    controlBarRight,
    billboard,
    contactShadow,
  );
  root.replaceChildren(...rootChildren);

  return {
    frame,
    headerBg,
    headerText,
    mediaGroup,
    loadingSpinner,
    videoBadge,
    emptyPlaceholder,
    leftPlane,
    rightPlane,
    controlBarLeft,
    overlayBackdropLeft,
    reticleWakeLeft,
    controlBarRight,
    overlayBackdropRight,
    reticleWakeRight,
    prevBtn,
    counterText,
    nextBtn,
    playBtn,
    muteBtn,
    closeBtn,
    billboard,
    billboardBg,
    billboardContent,
  };
}

function applyMaterialTexture(
  plane: HTMLElement,
  texture: DisposableVideoTexture | null,
  fallbackSrc: string,
): void {
  const prevSrc = plane.getAttribute("src") ?? "";
  if (texture) {
    plane.setAttribute("color", STAND_VISUAL_TOKENS.MEDIA_ACTIVE_COLOR);
    // Clear map src synchronously inside material so MutationObserver does not fire setMap(null) after VideoTexture assignment
    plane.setAttribute("material", STAND_VISUAL_TOKENS.MEDIA_ACTIVE_MATERIAL);
  } else {
    if (fallbackSrc.length === 0 || prevSrc !== fallbackSrc) {
      plane.setAttribute("color", STAND_VISUAL_TOKENS.SURFACE_COLOR);
      plane.setAttribute(
        "material",
        `shader: flat; color: ${STAND_VISUAL_TOKENS.SURFACE_COLOR}`,
      );
    }
    plane.setAttribute("src", fallbackSrc);
  }
  const obj3D = (plane as unknown as {
    object3D?: {
      traverse?: (cb: (node: unknown) => void) => void;
    };
  }).object3D;

  if (texture && obj3D && typeof obj3D.traverse === "function") {
    obj3D.traverse((node: unknown) => {
      const material = (node as { material?: { map?: unknown; needsUpdate?: boolean } })
        ?.material;
      if (material) {
        material.map = texture;
        material.needsUpdate = true;
      }
    });
  }
}

export function createMediaStandComponentDefinition(
  deps: MediaStandDependencies = {},
) {
  const resolveInspectionController = () =>
    deps.getInspectionController?.() ?? getSharedInspectionController();
  const resolveVideoController = () =>
    deps.getVideoController?.() ?? getSharedVideoController();
  const resolveSpatialMediaAudio = () =>
    deps.getSpatialMediaAudio?.() ?? getSharedSpatialMediaAudio();
  const prefetchImage = deps.prefetchImage ?? defaultPrefetchImage;

  function resolveStandWorldPosition(el: HTMLElement): {
    x: number;
    y: number;
    z: number;
  } {
    const obj3d = (
      el as unknown as {
        object3D?: {
          position?: { x: number; y: number; z: number };
          getWorldPosition?: (target: { x: number; y: number; z: number }) => unknown;
        };
      }
    ).object3D;
    const threeVecCtor = (
      globalThis as unknown as {
        AFRAME?: { THREE?: { Vector3?: new () => { x: number; y: number; z: number } } };
        THREE?: { Vector3?: new () => { x: number; y: number; z: number } };
      }
    ).AFRAME?.THREE?.Vector3 ??
      (
        globalThis as unknown as {
          THREE?: { Vector3?: new () => { x: number; y: number; z: number } };
        }
      ).THREE?.Vector3;
    if (obj3d && typeof obj3d.getWorldPosition === "function" && threeVecCtor) {
      const worldOut = new threeVecCtor();
      obj3d.getWorldPosition(worldOut);
      if (
        Number.isFinite(worldOut.x) &&
        Number.isFinite(worldOut.y) &&
        Number.isFinite(worldOut.z)
      ) {
        return { x: worldOut.x, y: worldOut.y, z: worldOut.z };
      }
    }
    const objPos = obj3d?.position;
    if (
      objPos &&
      Number.isFinite(objPos.x) &&
      Number.isFinite(objPos.y) &&
      Number.isFinite(objPos.z)
    ) {
      return { x: objPos.x, y: objPos.y, z: objPos.z };
    }
    const rawPos = el.getAttribute("position");
    if (typeof rawPos === "string") {
      const parts = rawPos.trim().split(/\s+/).map(Number);
      if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
        return { x: parts[0], y: parts[1], z: parts[2] };
      }
    }
    return { x: 0, y: ROOM_LAYOUT_TOKENS.STAND_ELEVATION_M, z: -ROOM_LAYOUT_TOKENS.RING_RADIUS_M };
  }

  function applyStandBillboardHeight(
    els: StandDomElements,
    contentHeightM: number,
  ): void {
    const safeContentH = Number.isFinite(contentHeightM) && contentHeightM > 0
      ? contentHeightM
      : STAND_DIMENSIONS.BILLBOARD_CONTENT_HEIGHT_M;
    const cardHeight = Number(
      Math.min(
        STAND_DIMENSIONS.BILLBOARD_HEIGHT_M,
        Math.max(0.22, safeContentH + STAND_DIMENSIONS.BILLBOARD_FRAME_PAD_M),
      ).toFixed(3),
    );
    const innerHeight = Number(
      Math.max(0.18, cardHeight - STAND_DIMENSIONS.BILLBOARD_FRAME_PAD_M).toFixed(3),
    );
    const centerY = Number(
      (STAND_DIMENSIONS.BILLBOARD_TOP_Y_M - cardHeight / 2).toFixed(4),
    );
    // Sync both geometry and mapped height attribute immediately so repeated updates never lag via MutationObserver.
    const bgWidthAttr = Number(els.billboardBg.getAttribute("width"));
    const bgWidth =
      Number.isFinite(bgWidthAttr) && bgWidthAttr > 0
        ? bgWidthAttr
        : STAND_DIMENSIONS.MAX_MEDIA_WIDTH_M + STAND_DIMENSIONS.FRAME_PADDING_M * 2;
    els.billboardBg.setAttribute(
      "geometry",
      `primitive: plane; width: ${bgWidth}; height: ${cardHeight}`,
    );
    els.billboardBg.setAttribute("height", String(cardHeight));
    els.billboardContent.setAttribute(
      "geometry",
      `primitive: plane; width: ${STAND_DIMENSIONS.BILLBOARD_CONTENT_WIDTH_M}; height: ${innerHeight}`,
    );
    els.billboardContent.setAttribute("height", String(innerHeight));
    els.billboard.setAttribute("position", `0 ${centerY} 0.06`);
  }

  function renderCarouselSlide(instance: MediaStandComponentInstance): void {
    const els = instance.elements;
    if (!els) {
      return;
    }

    const isEmpty = instance.carousel.isEmpty();
    const isInspecting = instance.localState === InspectionState.INSPECTING;
    const item = instance.carousel.getCurrentItem();

    if (isEmpty || !item) {
      els.emptyPlaceholder.setAttribute("visible", "true");
      els.videoBadge.setAttribute("visible", "false");
      setSpinnerVisible(els.loadingSpinner, false);
      els.leftPlane.setAttribute("visible", "false");
      els.rightPlane.setAttribute("visible", "false");
      els.leftPlane.removeAttribute("data-stand-media-wake");
      els.rightPlane.removeAttribute("data-stand-media-wake");
      els.leftPlane.removeAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR);
      els.rightPlane.removeAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR);
      setToggleClass(els.leftPlane, "clickable", false);
      setToggleClass(els.controlBarLeft, "clickable", false);
      setToggleClass(els.controlBarRight, "clickable", false);
      els.controlBarLeft.setAttribute("visible", "false");
      els.overlayBackdropLeft.setAttribute("visible", "false");
      els.controlBarRight.setAttribute("visible", "false");
      els.overlayBackdropRight.setAttribute("visible", "false");
      els.billboard.setAttribute("visible", "false");

      for (const btn of [
        els.prevBtn,
        els.nextBtn,
        els.playBtn,
        els.muteBtn,
        els.closeBtn,
      ]) {
        btn.setAttribute("visible", "false");
        setToggleClass(btn, "clickable", false);
      }
      return;
    }

    const staticSingle = isStaticSingleStand(instance);

    els.emptyPlaceholder.setAttribute("visible", "false");

    const isVideo = instance.carousel.isCurrentVideo();
    const isHalfSBS = instance.carousel.isCurrentHalfSBS();
    const effectiveHalfSBS = isHalfSBS && (!isVideo || instance.isPlayingLiveVideo);
    const isVR =
      instance.data.viewMode.toLowerCase() === STAND_VISUAL_TOKENS.VR_MODE_VALUE;

    els.videoBadge.setAttribute("visible", String(!isInspecting && isVideo));
    setSpinnerVisible(
      els.loadingSpinner,
      isInspecting && isVideo && instance.isLoadingVideo,
    );

    const frameLayout = computeStandFrameLayout(staticSingle);
    const dims = computeContainDimensions(
      item.width ?? 0,
      item.height ?? 0,
      frameLayout.maxMediaWidth,
      frameLayout.maxMediaHeight,
    );
    const mediaCenterY = staticSingle
      ? 0
      : computeCenteredMediaCenterY(
          frameLayout.cavityTopY,
          frameLayout.cavityBottomY,
        );

    els.loadingSpinner.setAttribute(
      "position",
      `0 ${mediaCenterY} ${STAND_VISUAL_TOKENS.SPINNER_Z_OFFSET}`,
    );

    const badgePos = computeVideoBadgePosition(dims.width, dims.height);
    els.videoBadge.setAttribute(
      "position",
      `${badgePos.x} ${Number((mediaCenterY + badgePos.y).toFixed(3))} ${badgePos.z}`,
    );

    const stereoLeft = `eye: LEFT; isHalfSBS: ${effectiveHalfSBS}; viewMode: ${instance.data.viewMode}`;
    const stereoRight = `eye: RIGHT; isHalfSBS: ${effectiveHalfSBS}; viewMode: ${instance.data.viewMode}`;

    applyMediaPlaneGeometry(els.leftPlane, dims.width, dims.height);
    els.leftPlane.setAttribute("position", `0 ${mediaCenterY} 0`);
    els.leftPlane.setAttribute("cv-stereo-media", stereoLeft);
    els.leftPlane.setAttribute("visible", "true");
    setToggleClass(els.leftPlane, "clickable", !isInspecting);
    if (isInspecting) {
      els.leftPlane.setAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR, "true");
      els.rightPlane.setAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR, "true");
    } else {
      els.leftPlane.removeAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR);
      els.rightPlane.removeAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR);
    }
    if (isInspecting && !staticSingle) {
      els.leftPlane.setAttribute("data-stand-media-wake", "true");
      els.rightPlane.setAttribute("data-stand-media-wake", "true");
    } else {
      els.leftPlane.removeAttribute("data-stand-media-wake");
      els.rightPlane.removeAttribute("data-stand-media-wake");
    }

    const showRightPlane = effectiveHalfSBS && isVR;
    applyMediaPlaneGeometry(els.rightPlane, dims.width, dims.height);
    els.rightPlane.setAttribute("position", `0 ${mediaCenterY} 0`);
    els.rightPlane.setAttribute("cv-stereo-media", stereoRight);
    els.rightPlane.setAttribute("visible", String(showRightPlane));

    if (!isInspecting || !isVideo || !instance.isPlayingLiveVideo) {
      const staticSrc = isVideo
        ? (item.posterUrl ?? "")
        : resolveStandItemMediaUrl(item, instance.data.viewMode);
      applyMaterialTexture(els.leftPlane, null, staticSrc);
      applyMaterialTexture(els.rightPlane, null, staticSrc);
    }

    const showOverlayBar = !staticSingle;
    const showCarouselArrows = showOverlayBar && instance.carousel.getCount() > 1;
    const showVideoControls = isInspecting && isVideo && !staticSingle;
    const splitLayout = computeSplitControlBarLayout(
      showCarouselArrows,
      showVideoControls,
    );

    els.controlBarLeft.setAttribute("visible", String(showOverlayBar));
    els.overlayBackdropLeft.setAttribute("visible", String(showOverlayBar));
    if (showOverlayBar) {
      els.controlBarLeft.setAttribute("scale", INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE);
      els.overlayBackdropLeft.setAttribute("width", String(splitLayout.leftBackdropWidth));
      els.overlayBackdropLeft.setAttribute(
        "geometry",
        `primitive: plane; width: ${splitLayout.leftBackdropWidth}; height: ${STAND_DIMENSIONS.OVERLAY_BACKDROP_HEIGHT_M}`,
      );
      els.overlayBackdropLeft.setAttribute(
        "position",
        `${splitLayout.leftBackdropX} 0 -0.01`,
      );
      const wakeLeftWidth = Number(
        (splitLayout.leftBackdropWidth + STAND_DIMENSIONS.RETICLE_WAKE_PAD_X_M).toFixed(3),
      );
      els.reticleWakeLeft.setAttribute("width", String(wakeLeftWidth));
      els.reticleWakeLeft.setAttribute(
        "geometry",
        `primitive: plane; width: ${wakeLeftWidth}; height: ${STAND_DIMENSIONS.RETICLE_WAKE_HEIGHT_M}`,
      );
      els.reticleWakeLeft.setAttribute(
        "position",
        `${splitLayout.leftBackdropX} 0 ${STAND_DIMENSIONS.RETICLE_WAKE_Z_OFFSET_M}`,
      );
    }
    els.counterText.setAttribute("visible", String(showOverlayBar));
    if (showOverlayBar) {
      els.counterText.setAttribute("position", `${splitLayout.counterX} 0 0.02`);
      setCanvasTextElement(els.counterText, {
        mode: "label",
        value: instance.carousel.getCounterLabel(),
        align: "center",
        baseline: "middle",
        color: STAND_VISUAL_TOKENS.COUNTER_TEXT_COLOR,
        fontSizePx: STAND_VISUAL_TOKENS.COUNTER_FONT_PX,
        fontWeight: "700",
        canvasWidth: STAND_VISUAL_TOKENS.COUNTER_CANVAS_WIDTH,
        canvasHeight: STAND_VISUAL_TOKENS.COUNTER_CANVAS_HEIGHT,
        maxLines: 1,
      });
    }
    els.prevBtn.setAttribute("visible", String(showCarouselArrows));
    els.nextBtn.setAttribute("visible", String(showCarouselArrows));
    const closePos = computeStandCloseButtonPosition(staticSingle);
    els.closeBtn.setAttribute(
      "position",
      `${closePos.x} ${closePos.y} ${closePos.z}`,
    );
    els.closeBtn.setAttribute("visible", String(isInspecting));
    setToggleClass(els.prevBtn, "clickable", isInspecting && showCarouselArrows);
    setToggleClass(els.nextBtn, "clickable", isInspecting && showCarouselArrows);
    setToggleClass(els.closeBtn, "clickable", isInspecting);

    els.controlBarRight.setAttribute("visible", String(splitLayout.showRightCluster));
    els.overlayBackdropRight.setAttribute("visible", String(splitLayout.showRightCluster));
    if (splitLayout.showRightCluster) {
      els.controlBarRight.setAttribute("scale", INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE);
    }
    els.playBtn.setAttribute("visible", String(splitLayout.showRightCluster));
    els.muteBtn.setAttribute("visible", String(splitLayout.showRightCluster));
    setToggleClass(els.playBtn, "clickable", splitLayout.showRightCluster);
    setToggleClass(els.muteBtn, "clickable", splitLayout.showRightCluster);

    const playLabelEl = els.playBtn.querySelector<HTMLElement>(
      ".cv-stand-play-btn-label",
    );
    if (playLabelEl) {
      setCanvasTextElement(playLabelEl, {
        mode: "label",
        value: instance.carousel.isPlaying()
          ? STAND_DICTIONARY.PAUSE_ICON
          : STAND_DICTIONARY.PLAY_ICON,
        align: "center",
        baseline: "middle",
        color: STAND_VISUAL_TOKENS.CONTROL_TEXT_COLOR,
        fontSizePx: STAND_VISUAL_TOKENS.BUTTON_GLYPH_FONT_PX,
        fontWeight: "700",
        canvasWidth: 128,
        canvasHeight: 128,
        maxLines: 1,
      });
    }
    const muteLabelEl = els.muteBtn.querySelector<HTMLElement>(
      ".cv-stand-mute-btn-label",
    );
    if (muteLabelEl) {
      setCanvasTextElement(muteLabelEl, {
        mode: "label",
        value: instance.carousel.isMuted()
          ? STAND_DICTIONARY.MUTE_ICON
          : STAND_DICTIONARY.UNMUTE_ICON,
        align: "center",
        baseline: "middle",
        color: STAND_VISUAL_TOKENS.CONTROL_TEXT_COLOR,
        fontSizePx: STAND_VISUAL_TOKENS.BUTTON_GLYPH_FONT_PX,
        fontWeight: "700",
        canvasWidth: 128,
        canvasHeight: 128,
        maxLines: 1,
      });
    }

    const showBillboard = isInspecting && !staticSingle;
    els.billboard.setAttribute("visible", String(showBillboard));
    if (!showBillboard) {
      return;
    }
    const cleanCreator = item.creatorName.trim();
    const estimatedPx = estimateBillboardContentHeightPx({
      canvasWidth: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_WIDTH,
      maxCanvasHeight: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_HEIGHT,
      title: item.title,
      creatorName: cleanCreator,
      description: item.description,
      paddingX: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_X_PX,
      paddingY: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_Y_PX,
    });
    const estimatedContentH = Number(
      (
        STAND_DIMENSIONS.BILLBOARD_CONTENT_WIDTH_M *
        (estimatedPx / CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_WIDTH)
      ).toFixed(3),
    );
    setCanvasTextElement(els.billboardContent, {
      mode: "billboard",
      value: item.title,
      creatorName: cleanCreator,
      description: item.description,
      color: STAND_VISUAL_TOKENS.MEDIA_TITLE_COLOR,
      backgroundColor: CANVAS_TEXT_DEFAULTS.BILLBOARD_BG_COLOR,
      canvasWidth: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_WIDTH,
      canvasHeight: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_HEIGHT,
      paddingX: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_X_PX,
      paddingY: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_Y_PX,
      autoHeight: true,
    });
    // Preserve runtime Canvas2D height measured via cv-billboard-resized across duplicate re-renders (e.g. syncSlideMediaPlayback).
    const activeBillboardKey = els.billboardContent.getAttribute("cv-canvas-text");
    if (
      activeBillboardKey &&
      instance.resolvedBillboardContentKey === activeBillboardKey &&
      instance.resolvedBillboardHeightM !== null
    ) {
      applyStandBillboardHeight(els, instance.resolvedBillboardHeightM);
    } else {
      instance.resolvedBillboardContentKey = null;
      instance.resolvedBillboardHeightM = null;
      applyStandBillboardHeight(els, estimatedContentH);
    }
  }

  async function syncSlideMediaPlayback(
    instance: MediaStandComponentInstance,
  ): Promise<void> {
    const videoController = resolveVideoController();
    const item = instance.carousel.getCurrentItem();

    if (
      instance.localState !== InspectionState.INSPECTING ||
      !item ||
      !instance.carousel.isCurrentVideo()
    ) {
      if (instance.ownsActiveVideo) {
        videoController.stopAndRelease();
        instance.ownsActiveVideo = false;
      }
      instance.isLoadingVideo = false;
      instance.isPlayingLiveVideo = false;
      instance.carousel.setPlaying(false);
      renderCarouselSlide(instance);
      return;
    }

    const activeSlideId = item.id;
    const epoch = instance.transitionEpoch;
    instance.ownsActiveVideo = true;
    instance.isLoadingVideo = true;
    instance.isPlayingLiveVideo = false;
    renderCarouselSlide(instance);
    resolveSpatialMediaAudio().setStandWorldPosition(
      instance.inspectionTargetPosition ?? resolveStandWorldPosition(instance.el),
    );
    const texture = await videoController.playVideo(item.mediaUrl);

    if (
      instance.transitionEpoch !== epoch ||
      instance.localState !== InspectionState.INSPECTING ||
      instance.carousel.getCurrentItem()?.id !== activeSlideId
    ) {
      return;
    }

    instance.isLoadingVideo = false;
    instance.isPlayingLiveVideo = Boolean(texture);
    instance.carousel.setPlaying(videoController.isPlaying());
    instance.carousel.setMuted(videoController.isMuted());

    if (instance.elements) {
      const isHalfSBS = instance.carousel.isCurrentHalfSBS();
      const isVR =
        instance.data.viewMode.toLowerCase() === STAND_VISUAL_TOKENS.VR_MODE_VALUE;
      const fallbackPoster = item.posterUrl ?? "";
      applyMaterialTexture(instance.elements.leftPlane, texture, fallbackPoster);
      if (isHalfSBS && isVR && texture) {
        applyMaterialTexture(instance.elements.rightPlane, texture, fallbackPoster);
      } else {
        applyMaterialTexture(instance.elements.rightPlane, null, "");
      }
    }
    renderCarouselSlide(instance);
  }

  function prefetchNextSlideAsset(instance: MediaStandComponentInstance): void {
    const nextUrl = instance.carousel.getNextPrefetchUrl();
    if (nextUrl) {
      prefetchImage(nextUrl);
    }
  }

  function isAFrameActive(): boolean {
    return (
      typeof globalThis !== "undefined" &&
      Boolean((globalThis as unknown as { AFRAME?: unknown }).AFRAME)
    );
  }

  function clearControlsDimTimer(instance: MediaStandComponentInstance): void {
    if (instance.controlsDimTimer !== null) {
      clearTimeout(instance.controlsDimTimer);
      instance.controlsDimTimer = null;
    }
  }

  function applyCanvasLabelOpacity(labelEl: Element | null, opacity: number): void {
    if (!labelEl) {
      return;
    }
    // Store opacity in data-opacity + Three.js mesh material instead of rewriting A-Frame `material` string,
    // because updating `material` without `src` clears cv-canvas-text's CanvasTexture map (white/grey solid quad).
    labelEl.setAttribute("data-opacity", String(opacity));
    const mesh = (
      labelEl as unknown as {
        getObject3D?: (type: string) => {
          material?: {
            opacity?: number;
            transparent?: boolean;
            toneMapped?: boolean;
            needsUpdate?: boolean;
          };
        } | null;
      }
    ).getObject3D?.("mesh");
    if (mesh?.material) {
      mesh.material.opacity = opacity;
      mesh.material.transparent = true;
      mesh.material.toneMapped = false;
      mesh.material.needsUpdate = true;
    }
  }

  function applyOverlaidControlsDimState(
    instance: MediaStandComponentInstance,
    dimmed: boolean,
  ): void {
    instance.isControlsDimmed = dimmed;
    instance.el.setAttribute("data-controls-dimmed", String(dimmed));
    const els = instance.elements;
    if (!els) {
      return;
    }
    const opacity = dimmed ? STAND_VISUAL_TOKENS.CONTROLS_DIM_OPACITY : 1;
    const isTransparent = opacity < 1;
    const backdropOpacity = Number(
      (STAND_VISUAL_TOKENS.OVERLAY_BG_OPACITY * opacity).toFixed(3),
    );
    for (const backdrop of [els.overlayBackdropLeft, els.overlayBackdropRight]) {
      backdrop.setAttribute(
        "material",
        `shader: flat; color: ${STAND_VISUAL_TOKENS.OVERLAY_BG_COLOR}; opacity: ${backdropOpacity}; transparent: true; depthWrite: false; toneMapped: false`,
      );
    }
    const btnMaterial = `shader: lambert; color: ${STAND_VISUAL_TOKENS.CONTROL_BG_COLOR}; opacity: ${opacity}; transparent: ${isTransparent}; depthWrite: ${!isTransparent}`;
    for (const btn of [els.prevBtn, els.nextBtn, els.playBtn, els.muteBtn]) {
      btn.setAttribute("material", btnMaterial);
      const mesh = (
        btn as unknown as {
          getObject3D?: (type: string) => {
            material?: {
              opacity?: number;
              transparent?: boolean;
              depthWrite?: boolean;
              needsUpdate?: boolean;
            };
          } | null;
        }
      ).getObject3D?.("mesh");
      if (mesh?.material) {
        mesh.material.opacity = opacity;
        mesh.material.transparent = isTransparent;
        mesh.material.depthWrite = !isTransparent;
        mesh.material.needsUpdate = true;
      }
      applyCanvasLabelOpacity(btn.querySelector("[cv-canvas-text]"), opacity);
    }
    applyCanvasLabelOpacity(els.counterText, opacity);
  }

  function scheduleControlsDim(
    instance: MediaStandComponentInstance,
    epoch: number,
  ): void {
    clearControlsDimTimer(instance);
    if (
      instance.localState !== InspectionState.INSPECTING ||
      isStaticSingleStand(instance) ||
      instance.isHoveringControls
    ) {
      return;
    }
    instance.controlsDimTimer = setTimeout(() => {
      instance.controlsDimTimer = null;
      if (
        instance.transitionEpoch !== epoch ||
        instance.localState !== InspectionState.INSPECTING ||
        instance.isHoveringControls ||
        !instance.elements
      ) {
        return;
      }
      applyOverlaidControlsDimState(instance, true);
    }, STAND_ANIMATION_TOKENS.CONTROLS_DIM_DELAY_MS);
  }

  function wakeStandControls(
    instance: MediaStandComponentInstance,
    restartTimer: boolean,
  ): void {
    applyOverlaidControlsDimState(instance, false);
    clearControlsDimTimer(instance);
    if (restartTimer) {
      scheduleControlsDim(instance, instance.transitionEpoch);
    }
  }

  function clearPendingStandTransitions(
    instance: MediaStandComponentInstance,
  ): void {
    clearControlsDimTimer(instance);
    if (instance.panelDelayTimer !== null) {
      clearTimeout(instance.panelDelayTimer);
      instance.panelDelayTimer = null;
    }
    if (instance.panelSettleTimer !== null) {
      clearTimeout(instance.panelSettleTimer);
      instance.panelSettleTimer = null;
    }
    if (instance.hidePanelTimer !== null) {
      clearTimeout(instance.hidePanelTimer);
      instance.hidePanelTimer = null;
    }
    if (instance.elements && instance.panelInCompleteHandler) {
      for (const panel of [
        instance.elements.closeBtn,
        instance.elements.billboard,
      ]) {
        panel.removeEventListener?.(
          "animationcomplete__panel_in",
          instance.panelInCompleteHandler,
        );
      }
      instance.panelInCompleteHandler = null;
    }
    if (instance.elements && instance.panelOutCompleteHandler) {
      for (const panel of [
        instance.elements.closeBtn,
        instance.elements.billboard,
      ]) {
        panel.removeEventListener?.(
          "animationcomplete__panel_out",
          instance.panelOutCompleteHandler,
        );
      }
      instance.panelOutCompleteHandler = null;
    }
  }

  function applyTransform(
    el: HTMLElement,
    pos: Vector3D,
    rot: Vector3D,
  ): void {
    el.setAttribute("position", `${pos.x} ${pos.y} ${pos.z}`);
    el.setAttribute("rotation", `${rot.x} ${rot.y} ${rot.z}`);
  }

  function moveStandToInspectionCenter(
    instance: MediaStandComponentInstance,
    controller: ExhibitInspectionController,
  ): Vector3D {
    const target = controller.calculateErgonomicInspectionTarget(
      instance.data.galleryPosition,
      ROOM_CENTER_COORDINATE,
      INSPECTION_TARGET_TOKENS.STAND_FOCAL_DISTANCE_M,
      INSPECTION_TARGET_TOKENS.STAND_INSPECTION_Y_M,
    );
    instance.inspectionTargetPosition = target;
    const dx = -target.x;
    const dz = -target.z;
    const yawDeg = Number(
      (Math.atan2(dx, dz) * STAND_VISUAL_TOKENS.ROTATION_RAD_TO_DEG).toFixed(3),
    );
    const targetRot: Vector3D = { x: 0, y: yawDeg, z: 0 };

    if (!isAFrameActive()) {
      applyTransform(instance.el, target, targetRot);
      return target;
    }

    const fromPos = `${instance.data.galleryPosition.x} ${instance.data.galleryPosition.y} ${instance.data.galleryPosition.z}`;
    const toPos = `${target.x} ${target.y} ${target.z}`;
    const fromRot = `${instance.data.galleryRotation.x} ${instance.data.galleryRotation.y} ${instance.data.galleryRotation.z}`;
    const toRot = `${targetRot.x} ${targetRot.y} ${targetRot.z}`;

    instance.el.removeAttribute("animation__stand_return");
    instance.el.removeAttribute("animation__stand_rot_return");
    instance.el.setAttribute(
      "animation__stand_inspect",
      `property: position; from: ${fromPos}; to: ${toPos}; dur: ${INSPECTION_TIMINGS.ANIMATION_DURATION_MS}; easing: ${INSPECTION_TIMINGS.ANIMATION_EASING}`,
    );
    instance.el.setAttribute(
      "animation__stand_rot_inspect",
      `property: rotation; from: ${fromRot}; to: ${toRot}; dur: ${INSPECTION_TIMINGS.ANIMATION_DURATION_MS}; easing: ${INSPECTION_TIMINGS.ANIMATION_EASING}`,
    );
    return target;
  }

  function restoreGalleryTransform(instance: MediaStandComponentInstance): void {
    if (!isAFrameActive()) {
      applyTransform(
        instance.el,
        instance.data.galleryPosition,
        instance.data.galleryRotation,
      );
      return;
    }

    const toPos = `${instance.data.galleryPosition.x} ${instance.data.galleryPosition.y} ${instance.data.galleryPosition.z}`;
    const toRot = `${instance.data.galleryRotation.x} ${instance.data.galleryRotation.y} ${instance.data.galleryRotation.z}`;
    instance.el.removeAttribute("animation__stand_inspect");
    instance.el.removeAttribute("animation__stand_rot_inspect");
    instance.el.setAttribute(
      "animation__stand_return",
      `property: position; to: ${toPos}; dur: ${INSPECTION_TIMINGS.ANIMATION_DURATION_MS}; easing: ${INSPECTION_TIMINGS.ANIMATION_EASING}`,
    );
    instance.el.setAttribute(
      "animation__stand_rot_return",
      `property: rotation; to: ${toRot}; dur: ${INSPECTION_TIMINGS.ANIMATION_DURATION_MS}; easing: ${INSPECTION_TIMINGS.ANIMATION_EASING}`,
    );
  }

  function animatePanelsEntrance(
    instance: MediaStandComponentInstance,
    epoch: number,
  ): void {
    const els = instance.elements;
    if (!els) {
      return;
    }
    const staticSingle = isStaticSingleStand(instance);
    const panels = staticSingle ? [els.closeBtn] : [els.closeBtn, els.billboard];
    if (staticSingle) {
      els.billboard.removeAttribute("animation__panel_in");
      els.billboard.removeAttribute("animation__panel_out");
      els.billboard.setAttribute("visible", "false");
    } else {
      els.controlBarLeft.setAttribute("scale", INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE);
      els.controlBarLeft.setAttribute("visible", "true");
    }
    if (!isAFrameActive()) {
      for (const panel of panels) {
        panel.setAttribute("scale", INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE);
      }
      return;
    }

    const panelInAttr = `property: scale; from: ${INSPECTION_TIMINGS.PANEL_HIDDEN_SCALE}; to: ${INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE}; dur: ${INSPECTION_TIMINGS.PANEL_ANIMATION_DURATION_MS}; easing: ${INSPECTION_TIMINGS.PANEL_ANIMATION_EASING}`;
    for (const panel of panels) {
      panel.removeAttribute("animation__panel_out");
      panel.setAttribute("scale", INSPECTION_TIMINGS.PANEL_HIDDEN_SCALE);
      panel.setAttribute("visible", "true");
    }

    const settleVisible = () => {
      if (
        instance.transitionEpoch !== epoch ||
        instance.localState !== InspectionState.INSPECTING ||
        !instance.elements
      ) {
        return;
      }
      if (instance.panelSettleTimer !== null) {
        clearTimeout(instance.panelSettleTimer);
        instance.panelSettleTimer = null;
      }
      instance.panelInCompleteHandler = null;
      for (const panel of panels) {
        panel.setAttribute("scale", INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE);
      }
    };

    const listenerTarget = staticSingle ? els.closeBtn : els.billboard;
    instance.panelInCompleteHandler = settleVisible;
    listenerTarget.addEventListener?.("animationcomplete__panel_in", settleVisible, {
      once: true,
    });

    instance.panelDelayTimer = setTimeout(() => {
      instance.panelDelayTimer = null;
      if (
        instance.transitionEpoch !== epoch ||
        instance.localState !== InspectionState.INSPECTING ||
        !instance.elements
      ) {
        return;
      }
      for (const panel of panels) {
        panel.setAttribute("animation__panel_in", panelInAttr);
      }

      instance.panelSettleTimer = setTimeout(
        settleVisible,
        INSPECTION_TIMINGS.PANEL_ANIMATION_DURATION_MS +
          INSPECTION_TIMINGS.PANEL_EXIT_TIMEOUT_BUFFER_MS,
      );
    }, INSPECTION_TIMINGS.PANEL_ENTRANCE_DELAY_MS);
  }

  function animatePanelsExit(
    instance: MediaStandComponentInstance,
    epoch: number,
  ): void {
    const els = instance.elements;
    if (!els || !isAFrameActive()) {
      return;
    }

    const staticSingle = isStaticSingleStand(instance);
    const panels = staticSingle ? [els.closeBtn] : [els.closeBtn, els.billboard];
    if (staticSingle) {
      els.billboard.removeAttribute("animation__panel_in");
      els.billboard.removeAttribute("animation__panel_out");
      els.billboard.setAttribute("visible", "false");
    } else if (!instance.carousel.isEmpty()) {
      els.controlBarLeft.setAttribute("scale", INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE);
      els.controlBarLeft.setAttribute("visible", "true");
    }

    const panelOutAttr = `property: scale; from: ${INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE}; to: ${INSPECTION_TIMINGS.PANEL_HIDDEN_SCALE}; dur: ${INSPECTION_TIMINGS.PANEL_EXIT_DURATION_MS}; easing: ${INSPECTION_TIMINGS.PANEL_EXIT_EASING}`;
    for (const panel of panels) {
      panel.removeAttribute("animation__panel_in");
      panel.setAttribute("visible", "true");
      panel.setAttribute("animation__panel_out", panelOutAttr);
    }

    const hidePanels = () => {
      if (
        instance.transitionEpoch !== epoch ||
        instance.localState === InspectionState.INSPECTING ||
        !instance.elements
      ) {
        return;
      }
      if (instance.hidePanelTimer !== null) {
        clearTimeout(instance.hidePanelTimer);
        instance.hidePanelTimer = null;
      }
      if (instance.panelOutCompleteHandler) {
        for (const panel of [
          instance.elements.closeBtn,
          instance.elements.billboard,
        ]) {
          panel.removeEventListener?.(
            "animationcomplete__panel_out",
            instance.panelOutCompleteHandler,
          );
        }
        instance.panelOutCompleteHandler = null;
      }
      for (const panel of panels) {
        panel.setAttribute("scale", INSPECTION_TIMINGS.PANEL_HIDDEN_SCALE);
        panel.setAttribute("visible", "false");
      }
    };

    const listenerTarget = staticSingle ? els.closeBtn : els.billboard;
    instance.panelOutCompleteHandler = hidePanels;
    listenerTarget.addEventListener?.("animationcomplete__panel_out", hidePanels, {
      once: true,
    });
    instance.hidePanelTimer = setTimeout(
      hidePanels,
      INSPECTION_TIMINGS.PANEL_EXIT_DURATION_MS +
        INSPECTION_TIMINGS.PANEL_EXIT_TIMEOUT_BUFFER_MS,
    );
  }

  function triggerSlidePulse(instance: MediaStandComponentInstance): void {
    if (!isAFrameActive() || !instance.elements) {
      return;
    }
    const pulseAttr = `property: scale; from: ${STAND_ANIMATION_TOKENS.SLIDE_PULSE_FROM_SCALE}; to: ${STAND_ANIMATION_TOKENS.SLIDE_PULSE_TO_SCALE}; dur: ${STAND_ANIMATION_TOKENS.SLIDE_PULSE_MS}; easing: easeOutCubic`;
    instance.elements.leftPlane.removeAttribute("animation__slide_pulse");
    instance.elements.leftPlane.setAttribute("animation__slide_pulse", pulseAttr);
    if (instance.elements.rightPlane.getAttribute("visible") === "true") {
      instance.elements.rightPlane.removeAttribute("animation__slide_pulse");
      instance.elements.rightPlane.setAttribute("animation__slide_pulse", pulseAttr);
    }
  }

  return {
    schema: {
      roomId: { type: "string", default: "" },
      standId: { type: "string", default: "" },
      label: { type: "string", default: "" },
      accentColor: { type: "string", default: "#D99B26" },
      viewMode: { type: "string", default: "vr" },
      galleryPosition: { type: "vec3", default: { x: 0, y: 0, z: 0 } },
      galleryRotation: { type: "vec3", default: { x: 0, y: 0, z: 0 } },
      itemsJson: { type: "string", default: "[]" },
    },

    init: function (this: MediaStandComponentInstance) {
      this.exhibitId = `${this.data.roomId}:${this.data.standId}`;
      this.carousel = new MediaCarouselController(
        parseStandItems(this.el, this.data.itemsJson),
      );
      this.localState = InspectionState.IDLE;
      this.ownsActiveVideo = false;
      this.isLoadingVideo = false;
      this.isPlayingLiveVideo = false;
      this.cleanupListeners = [];
      this.transitionEpoch = 0;
      this.panelDelayTimer = null;
      this.panelSettleTimer = null;
      this.hidePanelTimer = null;
      this.controlsDimTimer = null;
      this.isControlsDimmed = false;
      this.isHoveringControls = false;
      this.panelInCompleteHandler = null;
      this.panelOutCompleteHandler = null;
      this.resolvedBillboardContentKey = null;
      this.resolvedBillboardHeightM = null;

      this.elements = buildStandDom(
        this.el,
        this.data.accentColor,
        this.data.label,
        isStaticSingleStand(this),
      );
      applyOverlaidControlsDimState(this, false);

      const bindClick = (el: HTMLElement, handler: () => void) => {
        const listener = (evt: Event) => {
          evt.stopPropagation();
          handler();
        };
        el.addEventListener("click", listener);
        this.cleanupListeners.push(() => el.removeEventListener("click", listener));
      };

      const bindTextureReady = (plane: HTMLElement) => {
        const readyListener = () => {
          plane.setAttribute("color", "#ffffff");
          plane.setAttribute("material", "shader: flat; color: #ffffff");
        };
        plane.addEventListener("materialtextureloaded", readyListener);
        this.cleanupListeners.push(() =>
          plane.removeEventListener("materialtextureloaded", readyListener),
        );
      };

      bindTextureReady(this.elements.leftPlane);
      bindTextureReady(this.elements.rightPlane);

      bindClick(this.elements.leftPlane, () => {
        if (this.localState === InspectionState.IDLE && !this.carousel.isEmpty()) {
          void this.inspect();
        }
      });
      bindClick(this.elements.prevBtn, () => {
        if (this.localState === InspectionState.INSPECTING) {
          void this.prevSlide();
        }
      });
      bindClick(this.elements.nextBtn, () => {
        if (this.localState === InspectionState.INSPECTING) {
          void this.nextSlide();
        }
      });
      bindClick(this.elements.playBtn, () => {
        if (this.localState === InspectionState.INSPECTING) {
          void this.togglePlay();
        }
      });
      bindClick(this.elements.muteBtn, () => {
        if (this.localState === InspectionState.INSPECTING) {
          this.toggleMute();
        }
      });
      bindClick(this.elements.closeBtn, () => {
        if (this.localState === InspectionState.INSPECTING) {
          this.returnToGallery();
        }
      });

      const onControlsWakeEvent = (evt: Event) => {
        if (this.localState !== InspectionState.INSPECTING) {
          return;
        }
        const active = Boolean(
          (evt as CustomEvent<{ active?: boolean }>).detail?.active,
        );
        this.isHoveringControls = active;
        if (active) {
          wakeStandControls(this, false);
        } else {
          scheduleControlsDim(this, this.transitionEpoch);
        }
      };
      for (const bar of [
        this.elements.controlBarLeft,
        this.elements.controlBarRight,
      ]) {
        bar.addEventListener(STAND_CONTROLS_WAKE_EVENT, onControlsWakeEvent);
        this.cleanupListeners.push(() =>
          bar.removeEventListener(STAND_CONTROLS_WAKE_EVENT, onControlsWakeEvent),
        );
      }

      const onHoverEnter = () => {
        if (this.localState !== InspectionState.INSPECTING) {
          return;
        }
        this.isHoveringControls = true;
        wakeStandControls(this, false);
      };
      const onHoverLeave = () => {
        if (this.localState !== InspectionState.INSPECTING) {
          return;
        }
        this.isHoveringControls = false;
        scheduleControlsDim(this, this.transitionEpoch);
      };
      for (const hoverEl of [
        this.elements.prevBtn,
        this.elements.nextBtn,
        this.elements.playBtn,
        this.elements.muteBtn,
        this.elements.overlayBackdropLeft,
        this.elements.overlayBackdropRight,
        this.elements.reticleWakeLeft,
        this.elements.reticleWakeRight,
      ]) {
        hoverEl.addEventListener("mouseenter", onHoverEnter);
        hoverEl.addEventListener("mouseleave", onHoverLeave);
        this.cleanupListeners.push(() => {
          hoverEl.removeEventListener("mouseenter", onHoverEnter);
          hoverEl.removeEventListener("mouseleave", onHoverLeave);
        });
      }

      const onMediaWake = (evt: Event) => {
        if (this.localState !== InspectionState.INSPECTING) {
          return;
        }
        evt.stopPropagation();
        wakeStandControls(this, true);
      };
      for (const plane of [
        this.elements.leftPlane,
        this.elements.rightPlane,
      ]) {
        plane.addEventListener(STAND_MEDIA_WAKE_EVENT, onMediaWake);
        this.cleanupListeners.push(() =>
          plane.removeEventListener(STAND_MEDIA_WAKE_EVENT, onMediaWake),
        );
      }

      const billboardResizeListener = (evt: Event) => {
        const detail = (evt as CustomEvent<{ height?: number }>).detail;
        if (this.elements && typeof detail?.height === "number" && Number.isFinite(detail.height) && detail.height > 0) {
          this.resolvedBillboardContentKey =
            this.elements.billboardContent.getAttribute("cv-canvas-text");
          this.resolvedBillboardHeightM = detail.height;
          applyStandBillboardHeight(this.elements, detail.height);
        }
      };
      this.elements.billboardContent.addEventListener(
        "cv-billboard-resized",
        billboardResizeListener,
      );
      this.cleanupListeners.push(() =>
        this.elements?.billboardContent.removeEventListener(
          "cv-billboard-resized",
          billboardResizeListener,
        ),
      );

      const controller = resolveInspectionController();
      this.unsubscribeInspection = controller.subscribe((_state, activeExhibit) => {
        if (
          activeExhibit?.id !== this.exhibitId &&
          this.localState !== InspectionState.IDLE
        ) {
          clearPendingStandTransitions(this);
          const epoch = ++this.transitionEpoch;
          if (this.ownsActiveVideo) {
            resolveVideoController().stopAndRelease();
            this.ownsActiveVideo = false;
          }
          this.isLoadingVideo = false;
          this.isPlayingLiveVideo = false;
          this.isHoveringControls = false;
          this.carousel.reset();
          this.localState = InspectionState.IDLE;
          restoreGalleryTransform(this);
          renderCarouselSlide(this);
          applyOverlaidControlsDimState(this, false);
          animatePanelsExit(this, epoch);
        }
      });

      const videoCtrl = resolveVideoController();
      const unsubscribeVideoState = videoCtrl.subscribeStateChange?.(() => {
        if (
          this.localState === InspectionState.INSPECTING &&
          this.carousel.isCurrentVideo()
        ) {
          this.carousel.setMuted(videoCtrl.isMuted());
          renderCarouselSlide(this);
          applyOverlaidControlsDimState(this, this.isControlsDimmed);
        }
      });
      if (unsubscribeVideoState) {
        this.cleanupListeners.push(unsubscribeVideoState);
      }

      renderCarouselSlide(this);
    },

    update: function (
      this: MediaStandComponentInstance,
      oldData: Partial<MediaStandComponentData>,
    ) {
      if (oldData.viewMode !== undefined && oldData.viewMode !== this.data.viewMode) {
        renderCarouselSlide(this);
      }
      if (oldData.itemsJson !== undefined && oldData.itemsJson !== this.data.itemsJson) {
        this.carousel = new MediaCarouselController(
          parseStandItems(this.el, this.data.itemsJson),
        );
        renderCarouselSlide(this);
      }
    },

    remove: function (this: MediaStandComponentInstance) {
      this.transitionEpoch++;
      clearPendingStandTransitions(this);
      for (const cleanup of this.cleanupListeners) {
        cleanup();
      }
      this.cleanupListeners = [];
      this.unsubscribeInspection?.();
      this.unsubscribeInspection = null;

      if (this.ownsActiveVideo) {
        resolveVideoController().stopAndRelease();
        this.ownsActiveVideo = false;
      }
      this.isLoadingVideo = false;
      this.isPlayingLiveVideo = false;
    },

    getLocalState: function (this: MediaStandComponentInstance) {
      return this.localState;
    },

    inspect: async function (this: MediaStandComponentInstance) {
      if (this.carousel.isEmpty() || this.localState === InspectionState.INSPECTING) {
        return;
      }

      const controller = resolveInspectionController();
      if (!controller.focus(this.exhibitId)) {
        return;
      }

      clearPendingStandTransitions(this);
      const epoch = ++this.transitionEpoch;
      this.localState = InspectionState.INSPECTING;
      this.isHoveringControls = false;
      controller.completeFocus();
      getSharedSfxPlayer().play(SfxId.STAND_OPEN);
      moveStandToInspectionCenter(this, controller);
      renderCarouselSlide(this);
      wakeStandControls(this, true);
      animatePanelsEntrance(this, epoch);
      prefetchNextSlideAsset(this);
      await syncSlideMediaPlayback(this);
    },

    returnToGallery: function (this: MediaStandComponentInstance) {
      if (this.localState === InspectionState.IDLE) {
        return;
      }

      clearPendingStandTransitions(this);
      const epoch = ++this.transitionEpoch;
      const controller = resolveInspectionController();
      controller.return();
      controller.completeReturn();

      if (this.ownsActiveVideo) {
        resolveVideoController().stopAndRelease();
        this.ownsActiveVideo = false;
      }

      this.isLoadingVideo = false;
      this.isPlayingLiveVideo = false;
      this.isHoveringControls = false;
      this.carousel.reset();
      this.inspectionTargetPosition = null;
      this.localState = InspectionState.IDLE;
      getSharedSfxPlayer().play(SfxId.STAND_CLOSE);
      restoreGalleryTransform(this);
      renderCarouselSlide(this);
      applyOverlaidControlsDimState(this, false);
      animatePanelsExit(this, epoch);
    },

    nextSlide: async function (this: MediaStandComponentInstance) {
      if (this.carousel.isEmpty() || this.localState !== InspectionState.INSPECTING) {
        return;
      }
      this.isLoadingVideo = false;
      this.isPlayingLiveVideo = false;
      this.carousel.next();
      getSharedSfxPlayer().play(SfxId.CAROUSEL_STEP);
      renderCarouselSlide(this);
      wakeStandControls(this, true);
      triggerSlidePulse(this);
      prefetchNextSlideAsset(this);
      await syncSlideMediaPlayback(this);
    },

    prevSlide: async function (this: MediaStandComponentInstance) {
      if (this.carousel.isEmpty() || this.localState !== InspectionState.INSPECTING) {
        return;
      }
      this.isLoadingVideo = false;
      this.isPlayingLiveVideo = false;
      this.carousel.prev();
      getSharedSfxPlayer().play(SfxId.CAROUSEL_STEP);
      renderCarouselSlide(this);
      wakeStandControls(this, true);
      triggerSlidePulse(this);
      prefetchNextSlideAsset(this);
      await syncSlideMediaPlayback(this);
    },

    togglePlay: async function (this: MediaStandComponentInstance) {
      if (!this.carousel.isCurrentVideo() || this.localState !== InspectionState.INSPECTING) {
        return;
      }
      const videoController = resolveVideoController();
      const nowPlaying = await videoController.togglePause();
      this.carousel.setPlaying(nowPlaying);
      this.carousel.setMuted(videoController.isMuted());
      renderCarouselSlide(this);
      wakeStandControls(this, true);
    },

    toggleMute: function (this: MediaStandComponentInstance) {
      if (!this.carousel.isCurrentVideo() || this.localState !== InspectionState.INSPECTING) {
        return;
      }
      const videoController = resolveVideoController();
      const nowMuted = videoController.toggleMute();
      this.carousel.setMuted(nowMuted);
      renderCarouselSlide(this);
      wakeStandControls(this, true);
    },
  };
}

export function registerMediaStandComponent(): void {
  const globalAframe = (
    globalThis as {
      AFRAME?: {
        registerComponent: (name: string, def: unknown) => void;
        components?: Record<string, unknown>;
      };
    }
  ).AFRAME;

  if (globalAframe && !globalAframe.components?.["cv-media-stand"]) {
    globalAframe.registerComponent(
      "cv-media-stand",
      createMediaStandComponentDefinition(),
    );
  }
}

registerMediaStandComponent();
export { INSPECTION_TIMINGS };
