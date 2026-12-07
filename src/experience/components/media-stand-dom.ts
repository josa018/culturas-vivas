import {
  CANVAS_TEXT_DEFAULTS,
  EXHIBIT_DICTIONARY,
  INSPECTION_TARGET_TOKENS,
  InspectionState,
  ROOM_LAYOUT_TOKENS,
  STAND_ANIMATION_TOKENS,
  STAND_DICTIONARY,
  STAND_DIMENSIONS,
  STATION_ARCHITECTURE_TOKENS,
  type Vector3D,
} from "../constants";
import type { ExhibitInspectionController } from "../inspection-controller";
import type { MediaCarouselController } from "../media-carousel-controller";
import type { StandMediaItem } from "../media-types";
import type {
  DisposableVideoTexture,
  SharedVideoController,
} from "../shared-video-controller";
import type { SpatialMediaAudio } from "../audio/spatial-media-audio";
import { createCanvasTextPlane } from "./canvas-text";
import { createContactShadowDecal } from "../shadow-baker";

export const STAND_VISUAL_TOKENS = {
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

export interface StandDomElements {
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

import {
  computeStandCloseButtonPosition,
  computeStandFrameLayout,
  computeVideoBadgePosition,
} from "../media-stand-layout";

export function isStaticSingleStand(
  instance: MediaStandComponentInstance,
): boolean {
  return (
    instance.carousel.getCount() === 1 &&
    instance.carousel.getCurrentItem()?.presentationMode === "STATIC_SINGLE"
  );
}

export function setToggleClass(
  el: Element,
  className: string,
  enabled: boolean,
): void {
  if (enabled) {
    el.classList.add(className);
  } else {
    el.classList.remove(className);
  }
}

export function parseStandItems(
  el: MediaStandEntity,
  itemsJson: string,
): StandMediaItem[] {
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

export function createControlButton(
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

export function buildMediaPlaneGeometryAttr(
  width: number,
  height: number,
): string {
  return `primitive: ${STAND_VISUAL_TOKENS.MEDIA_PLANE_GEOMETRY_PRIMITIVE}; width: ${width}; height: ${height}; skipCache: ${STAND_VISUAL_TOKENS.MEDIA_PLANE_SKIP_CACHE}`;
}

/**
 * Updates both direct non-cached A-Frame geometry and mapped width/height attributes synchronously.
 */
export function applyMediaPlaneGeometry(
  plane: HTMLElement,
  width: number,
  height: number,
): void {
  plane.setAttribute("geometry", buildMediaPlaneGeometryAttr(width, height));
  plane.setAttribute("width", String(width));
  plane.setAttribute("height", String(height));
}

export function createMediaEyePlane(className: string): HTMLElement {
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

export function createMediaSpinner(accentColor: string): HTMLElement {
  const spinner = document.createElement("a-entity");
  spinner.setAttribute("class", "cv-stand-loading-spinner");
  spinner.setAttribute("position", `0 0 ${STAND_VISUAL_TOKENS.SPINNER_Z_OFFSET}`);
  spinner.setAttribute("visible", "false");

  const backdrop = document.createElement("a-circle");
  backdrop.setAttribute(
    "radius",
    String(STAND_VISUAL_TOKENS.SPINNER_BACKDROP_RADIUS),
  );
  backdrop.setAttribute(
    "segments",
    String(STAND_VISUAL_TOKENS.SPINNER_RING_SEGMENTS),
  );
  backdrop.setAttribute(
    "material",
    `shader: flat; color: ${STAND_VISUAL_TOKENS.SURFACE_COLOR}; opacity: ${STAND_VISUAL_TOKENS.SPINNER_BACKDROP_OPACITY}; transparent: true; depthWrite: false`,
  );

  const ring = document.createElement("a-ring");
  ring.setAttribute("class", "cv-stand-loading-spinner-ring");
  ring.setAttribute("position", "0 0 0.002");
  ring.setAttribute(
    "radius-inner",
    String(STAND_VISUAL_TOKENS.SPINNER_RING_RADIUS_INNER),
  );
  ring.setAttribute(
    "radius-outer",
    String(STAND_VISUAL_TOKENS.SPINNER_RING_RADIUS_OUTER),
  );
  ring.setAttribute(
    "theta-length",
    String(STAND_VISUAL_TOKENS.SPINNER_RING_THETA_LENGTH_DEG),
  );
  ring.setAttribute(
    "segments-theta",
    String(STAND_VISUAL_TOKENS.SPINNER_RING_SEGMENTS),
  );
  ring.setAttribute("material", `shader: flat; color: ${accentColor}; side: double`);

  spinner.append(backdrop, ring);
  return spinner;
}

export function setSpinnerVisible(
  spinnerEl: HTMLElement,
  visible: boolean,
): void {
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

export function buildStandDom(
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
  frame.setAttribute(
    "depth",
    String(STAND_ANIMATION_TOKENS.FRAME_BACKING_DEPTH_M),
  );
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
  mediaGroup.setAttribute(
    "cv-interactive-feedback",
    "hoverScale: 1.03; hoverZLift: 0.02",
  );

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
    backdrop.setAttribute(
      "height",
      String(STAND_DIMENSIONS.OVERLAY_BACKDROP_HEIGHT_M),
    );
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
    wakePlane.setAttribute(
      "height",
      String(STAND_DIMENSIONS.RETICLE_WAKE_HEIGHT_M),
    );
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
  closeBtn.setAttribute(
    "position",
    `${closePos.x} ${closePos.y} ${closePos.z}`,
  );

  controlBarRight.append(
    reticleWakeRight,
    overlayBackdropRight,
    playBtn,
    muteBtn,
  );

  const billboard = document.createElement("a-entity");
  billboard.setAttribute("class", "cv-stand-billboard");
  billboard.setAttribute(
    "position",
    `0 ${STAND_DIMENSIONS.BILLBOARD_OFFSET_Y} 0.06`,
  );
  billboard.setAttribute(
    "rotation",
    `${INSPECTION_TARGET_TOKENS.BILLBOARD_TILT_X_DEG} 0 0`,
  );
  billboard.setAttribute("visible", "false");

  const billboardBg = document.createElement("a-plane");
  billboardBg.setAttribute("width", String(frameWidth));
  billboardBg.setAttribute("height", String(STAND_DIMENSIONS.BILLBOARD_HEIGHT_M));
  billboardBg.setAttribute("color", STAND_VISUAL_TOKENS.SURFACE_COLOR);
  billboardBg.setAttribute(
    "material",
    "shader: flat; side: double; toneMapped: false",
  );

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

export function applyMaterialTexture(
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
  const obj3D = (
    plane as unknown as {
      object3D?: {
        traverse?: (cb: (node: unknown) => void) => void;
      };
    }
  ).object3D;

  if (texture && obj3D && typeof obj3D.traverse === "function") {
    obj3D.traverse((node: unknown) => {
      const material = (
        node as { material?: { map?: unknown; needsUpdate?: boolean } }
      )?.material;
      if (material) {
        material.map = texture;
        material.needsUpdate = true;
      }
    });
  }
}
