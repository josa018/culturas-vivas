import type { Vector3D } from "../constants";
import {
  CANVAS_TEXT_DEFAULTS,
  EXHIBIT_DICTIONARY,
  EXHIBIT_DIMENSIONS,
  INSPECTION_TARGET_TOKENS,
  INSPECTION_TIMINGS,
  InspectionState,
  ExhibitMediaType,
  RENDERER_QUALITY_TOKENS,
  ROOM_CENTER_COORDINATE,
  STATION_ARCHITECTURE_TOKENS,
} from "../constants";
import { estimateBillboardContentHeightPx } from "../canvas-text-renderer";
import {
  isAFrameActive,
  registerAFrameComponent,
  setElementClickable,
} from "../aframe-runtime";
import { ExhibitInspectionController } from "../inspection-controller";
import { computeExhibitBillboardTopY } from "../media-stand-layout";
import { createContactShadowDecal } from "../shadow-baker";
import { createCanvasTextPlane } from "./canvas-text";

const INSPECTABLE_UI_TOKENS = {
  CLOSE_BUTTON_BG_COLOR: "#e11d48",
  CLOSE_BUTTON_TEXT_COLOR: "#ffffff",
  CLOSE_BUTTON_POS_X: 0.68,
  CLOSE_BUTTON_POS_Z: 0.05,
  CLOSE_TEXT_SIZE_M: 0.11,
  CLOSE_TEXT_FONT_SIZE_PX: 76,
  CLOSE_TEXT_CANVAS_PX: 128,
  CLOSE_TEXT_OFFSET_Z: 0.01,
  BILLBOARD_MIN_CARD_HEIGHT_M: 0.24,
  BILLBOARD_MIN_INNER_HEIGHT_M: 0.2,
  BILLBOARD_CONTENT_OFFSET_Z: 0.03,
  CONTACT_SHADOW_WIDTH_M: 0.95,
  CONTACT_SHADOW_DEPTH_M: 0.95,
  CONTACT_SHADOW_Y_OFFSET_M: -1.18,
  LEGACY_PEDESTAL_REST_Y_M: -0.4,
} as const;

let sharedInspectionController: ExhibitInspectionController | null = null;

export function getSharedInspectionController(): ExhibitInspectionController {
  if (!sharedInspectionController) {
    sharedInspectionController = new ExhibitInspectionController();
  }
  return sharedInspectionController;
}

export function setSharedInspectionController(
  controller: ExhibitInspectionController | null,
): void {
  sharedInspectionController = controller;
}

export interface InspectableComponentData {
  id: string;
  focalDistance: number;
  autoRotate: boolean;
  rotationSpeed: number;
  title: string;
  creatorName?: string;
  description: string;
  mediaType: string;
}

export interface InspectableEntity extends HTMLElement {
  object3D: {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number };
  };
  sceneEl?: HTMLElement;
  querySelector: <T extends HTMLElement = HTMLElement>(
    selector: string,
  ) => T | null;
}

export interface InspectableComponentInstance {
  el: InspectableEntity;
  data: InspectableComponentData;
  state: InspectionState;
  galleryPosition: Vector3D;
  galleryRotation: Vector3D;
  billboardEl: HTMLElement | null;
  returnBtnEl: HTMLElement | null;
  modelTargetEl?: {
    object3D?: { rotation?: { y: number } };
    setAttribute?: (name: string, value: string) => void;
  } | null;
  unsubscribeController: (() => void) | null;
  hostClickHandler?: (() => void) | null;
  transitionEpoch: number;
  panelDelayTimer: ReturnType<typeof setTimeout> | null;
  hideBillboardTimer: ReturnType<typeof setTimeout> | null;
  inspectCompleteHandler: (() => void) | null;
  returnCompleteHandler: (() => void) | null;
  pedestalInspectCompleteHandler: (() => void) | null;
  pedestalReturnCompleteHandler: (() => void) | null;
  panelInCompleteHandler: (() => void) | null;
  panelOutCompleteHandler: (() => void) | null;
  init: () => void;
  inspect: () => void;
  returnToGallery: () => void;
  tick: (time: number, timeDelta: number) => void;
  remove: () => void;
}

export function computeModelTurntableDeltaRad(
  timeDeltaMs: number,
  rotationSpeedRadPerSec: number,
  maxStepMs: number = INSPECTION_TIMINGS.MODEL_ROTATION_MAX_STEP_MS,
): number {
  if (
    !Number.isFinite(timeDeltaMs) ||
    timeDeltaMs <= 0 ||
    !Number.isFinite(rotationSpeedRadPerSec) ||
    rotationSpeedRadPerSec === 0
  ) {
    return 0;
  }
  const clampedMs = Math.min(timeDeltaMs, maxStepMs);
  return (clampedMs / 1000) * rotationSpeedRadPerSec;
}

function setClickableState(el: HTMLElement | null, enabled: boolean): void {
  if (!el) {
    return;
  }
  setElementClickable(el, enabled);
}

function sampleEntityPositionAttr(el: HTMLElement, fallback: string): string {
  const objPos = (
    el as unknown as {
      object3D?: { position?: { x?: number; y?: number; z?: number } };
    }
  ).object3D?.position;
  if (
    objPos &&
    typeof objPos.x === "number" &&
    typeof objPos.y === "number" &&
    typeof objPos.z === "number" &&
    Number.isFinite(objPos.x) &&
    Number.isFinite(objPos.y) &&
    Number.isFinite(objPos.z)
  ) {
    return `${Number(objPos.x.toFixed(3))} ${Number(objPos.y.toFixed(3))} ${Number(objPos.z.toFixed(3))}`;
  }
  const attrPos = el.getAttribute("position");
  if (typeof attrPos === "string" && attrPos.trim().length > 0) {
    return attrPos;
  }
  if (attrPos && typeof attrPos === "object") {
    const obj = attrPos as Record<string, number>;
    if (
      Number.isFinite(obj.x) &&
      Number.isFinite(obj.y) &&
      Number.isFinite(obj.z)
    ) {
      return `${Number(obj.x.toFixed(3))} ${Number(obj.y.toFixed(3))} ${Number(obj.z.toFixed(3))}`;
    }
  }
  return fallback;
}

/**
 * Cancels in-flight inspection timers and removes stale animation completion
 * listeners before a new transition epoch starts. Paired with the monotonic
 * `transitionEpoch` counter, this guarantees late `animationcomplete` events
 * from an interrupted inspect/return cycle cannot snap the exhibit or billboard
 * back to an outdated transform.
 */
function clearPendingTimersAndListeners(
  instance: InspectableComponentInstance,
): void {
  if (instance.panelDelayTimer !== null) {
    clearTimeout(instance.panelDelayTimer);
    instance.panelDelayTimer = null;
  }
  if (instance.hideBillboardTimer !== null) {
    clearTimeout(instance.hideBillboardTimer);
    instance.hideBillboardTimer = null;
  }
  if (instance.inspectCompleteHandler) {
    instance.el.removeEventListener?.(
      "animationcomplete__inspect",
      instance.inspectCompleteHandler,
    );
    instance.inspectCompleteHandler = null;
  }
  if (instance.returnCompleteHandler) {
    instance.el.removeEventListener?.(
      "animationcomplete__return",
      instance.returnCompleteHandler,
    );
    instance.returnCompleteHandler = null;
  }
  const pedestal =
    instance.el.querySelector(".cv-model-pedestal") ??
    instance.el.querySelector("a-cylinder");
  if (pedestal && instance.pedestalInspectCompleteHandler) {
    pedestal.removeEventListener?.(
      "animationcomplete__pedestal",
      instance.pedestalInspectCompleteHandler,
    );
    instance.pedestalInspectCompleteHandler = null;
  }
  if (pedestal && instance.pedestalReturnCompleteHandler) {
    pedestal.removeEventListener?.(
      "animationcomplete__pedestal_return",
      instance.pedestalReturnCompleteHandler,
    );
    instance.pedestalReturnCompleteHandler = null;
  }
  if (instance.billboardEl && instance.panelInCompleteHandler) {
    instance.billboardEl.removeEventListener?.(
      "animationcomplete__panel_in",
      instance.panelInCompleteHandler,
    );
    instance.panelInCompleteHandler = null;
  }
  if (instance.billboardEl && instance.panelOutCompleteHandler) {
    instance.billboardEl.removeEventListener?.(
      "animationcomplete__panel_out",
      instance.panelOutCompleteHandler,
    );
    instance.panelOutCompleteHandler = null;
  }
}

export function createInspectableComponentDefinition() {
  return {
    schema: {
      id: { type: "string", default: "" },
      focalDistance: {
        type: "number",
        default: INSPECTION_TARGET_TOKENS.MODEL_FOCAL_DISTANCE_M,
      },
      autoRotate: { type: "boolean", default: false },
      rotationSpeed: {
        type: "number",
        default: INSPECTION_TIMINGS.DEFAULT_ROTATION_SPEED,
      },
      title: { type: "string", default: "" },
      creatorName: { type: "string", default: "" },
      description: { type: "string", default: "" },
      mediaType: { type: "string", default: ExhibitMediaType.IMAGE_2D },
    },

    init: function (this: InspectableComponentInstance) {
      this.state = InspectionState.IDLE;
      this.unsubscribeController = null;
      this.returnBtnEl = null;
      this.modelTargetEl = this.el.querySelector(".cv-inspectable-model") as
        | {
            object3D?: { rotation?: { y: number } };
            setAttribute?: (name: string, value: string) => void;
          }
        | null;
      this.transitionEpoch = 0;
      this.panelDelayTimer = null;
      this.hideBillboardTimer = null;
      this.inspectCompleteHandler = null;
      this.returnCompleteHandler = null;
      this.pedestalInspectCompleteHandler = null;
      this.pedestalReturnCompleteHandler = null;
      this.panelInCompleteHandler = null;
      this.panelOutCompleteHandler = null;
      const initialPos = this.el.getAttribute("position");
      const initialRot = this.el.getAttribute("rotation");

      const parseCoord = (attr: unknown): Vector3D => {
        if (typeof attr === "string") {
          const parts = attr.trim().split(/\s+/).map(Number);
          return { x: parts[0] || 0, y: parts[1] || 0, z: parts[2] || 0 };
        }
        if (attr && typeof attr === "object") {
          const obj = attr as Record<string, number>;
          return { x: obj.x || 0, y: obj.y || 0, z: obj.z || 0 };
        }
        return { x: 0, y: 0, z: 0 };
      };

      this.galleryPosition = parseCoord(initialPos);
      this.galleryRotation = parseCoord(initialRot);

      // Create sub-exhibit in-world 3D billboard entity
      const billboardTopY = computeExhibitBillboardTopY(this.data.mediaType);
      const billboard = document.createElement("a-entity");
      billboard.setAttribute("class", "cv-billboard");
      billboard.setAttribute(
        "rotation",
        `${INSPECTION_TARGET_TOKENS.BILLBOARD_TILT_X_DEG} 0 0`,
      );
      billboard.setAttribute("scale", INSPECTION_TIMINGS.PANEL_HIDDEN_SCALE);
      billboard.setAttribute("visible", "false");

      const plane = document.createElement("a-plane");
      plane.setAttribute("width", String(EXHIBIT_DIMENSIONS.BILLBOARD_WIDTH));
      plane.setAttribute("height", String(EXHIBIT_DIMENSIONS.BILLBOARD_HEIGHT));
      plane.setAttribute("color", EXHIBIT_DIMENSIONS.BILLBOARD_BG_COLOR);
      plane.setAttribute("material", "shader: flat; side: double; toneMapped: false");

      const trimmedCreator = (this.data.creatorName ?? "").trim();

      const contentEl = createCanvasTextPlane({
        className: "cv-billboard-content",
        mode: "billboard",
        value: this.data.title,
        creatorName: trimmedCreator,
        description: this.data.description,
        color: EXHIBIT_DIMENSIONS.BILLBOARD_TITLE_COLOR,
        backgroundColor: EXHIBIT_DIMENSIONS.BILLBOARD_BG_COLOR,
        width: EXHIBIT_DIMENSIONS.BILLBOARD_CONTENT_WIDTH,
        height: EXHIBIT_DIMENSIONS.BILLBOARD_CONTENT_HEIGHT,
        canvasWidth: CANVAS_TEXT_DEFAULTS.EXHIBIT_BILLBOARD_CANVAS_WIDTH,
        canvasHeight: CANVAS_TEXT_DEFAULTS.EXHIBIT_BILLBOARD_CANVAS_HEIGHT,
        paddingX: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_X_PX,
        paddingY: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_Y_PX,
        titleRightReservePx: EXHIBIT_DIMENSIONS.BILLBOARD_TITLE_RIGHT_RESERVE_PX,
        autoHeight: true,
        position: `0 0 ${INSPECTABLE_UI_TOKENS.BILLBOARD_CONTENT_OFFSET_Z}`,
      });

      // Top-right circular close button (becomes .clickable only when billboard is open)
      const returnBtn = document.createElement("a-entity");
      returnBtn.setAttribute("class", "cv-return-btn");
      returnBtn.setAttribute(
        "geometry",
        `primitive: circle; radius: ${EXHIBIT_DIMENSIONS.CLOSE_BUTTON_RADIUS}; segments: ${RENDERER_QUALITY_TOKENS.CIRCLE_SEGMENTS}`,
      );
      returnBtn.setAttribute(
        "material",
        `color: ${INSPECTABLE_UI_TOKENS.CLOSE_BUTTON_BG_COLOR}; shader: flat`,
      );
      returnBtn.setAttribute("data-action", "return-exhibit");

      const applyExhibitBillboardHeight = (contentHeightM: number) => {
        const safeContentH =
          Number.isFinite(contentHeightM) && contentHeightM > 0
            ? contentHeightM
            : EXHIBIT_DIMENSIONS.BILLBOARD_CONTENT_HEIGHT;
        const cardHeight = Number(
          Math.min(
            EXHIBIT_DIMENSIONS.BILLBOARD_HEIGHT,
            Math.max(
              INSPECTABLE_UI_TOKENS.BILLBOARD_MIN_CARD_HEIGHT_M,
              safeContentH + EXHIBIT_DIMENSIONS.BILLBOARD_FRAME_PAD,
            ),
          ).toFixed(3),
        );
        const innerHeight = Number(
          Math.max(
            INSPECTABLE_UI_TOKENS.BILLBOARD_MIN_INNER_HEIGHT_M,
            cardHeight - EXHIBIT_DIMENSIONS.BILLBOARD_FRAME_PAD,
          ).toFixed(3),
        );
        const centerY = Number((billboardTopY - cardHeight / 2).toFixed(3));
        const returnBtnY = Number(
          (cardHeight / 2 - EXHIBIT_DIMENSIONS.BILLBOARD_RETURN_BTN_TOP_INSET).toFixed(3),
        );
        // Sync geometry immediately alongside height so A-Frame Three.js mesh matches synchronously.
        plane.setAttribute(
          "geometry",
          `primitive: plane; width: ${EXHIBIT_DIMENSIONS.BILLBOARD_WIDTH}; height: ${cardHeight}`,
        );
        plane.setAttribute("height", String(cardHeight));
        contentEl.setAttribute(
          "geometry",
          `primitive: plane; width: ${EXHIBIT_DIMENSIONS.BILLBOARD_CONTENT_WIDTH}; height: ${innerHeight}`,
        );
        contentEl.setAttribute("height", String(innerHeight));
        billboard.setAttribute(
          "position",
          `0 ${centerY} ${INSPECTION_TARGET_TOKENS.MODEL_BILLBOARD_OFFSET_Z}`,
        );
        returnBtn.setAttribute(
          "position",
          `${INSPECTABLE_UI_TOKENS.CLOSE_BUTTON_POS_X} ${returnBtnY} ${INSPECTABLE_UI_TOKENS.CLOSE_BUTTON_POS_Z}`,
        );
      };

      const estimatedPx = estimateBillboardContentHeightPx({
        canvasWidth: CANVAS_TEXT_DEFAULTS.EXHIBIT_BILLBOARD_CANVAS_WIDTH,
        maxCanvasHeight: CANVAS_TEXT_DEFAULTS.EXHIBIT_BILLBOARD_CANVAS_HEIGHT,
        title: this.data.title,
        creatorName: trimmedCreator,
        description: this.data.description,
        paddingX: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_X_PX,
        paddingY: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_Y_PX,
        titleRightReservePx: EXHIBIT_DIMENSIONS.BILLBOARD_TITLE_RIGHT_RESERVE_PX,
      });
      const estimatedContentH = Number(
        (
          EXHIBIT_DIMENSIONS.BILLBOARD_CONTENT_WIDTH *
          (estimatedPx / CANVAS_TEXT_DEFAULTS.EXHIBIT_BILLBOARD_CANVAS_WIDTH)
        ).toFixed(3),
      );
      applyExhibitBillboardHeight(estimatedContentH);

      contentEl.addEventListener("cv-billboard-resized", (evt) => {
        const detail = (evt as CustomEvent<{ height?: number }>).detail;
        if (typeof detail?.height === "number") {
          applyExhibitBillboardHeight(detail.height);
        }
      });

      const returnText = createCanvasTextPlane({
        value: EXHIBIT_DICTIONARY.CLOSE_ICON,
        color: INSPECTABLE_UI_TOKENS.CLOSE_BUTTON_TEXT_COLOR,
        align: "center",
        baseline: "middle",
        width: INSPECTABLE_UI_TOKENS.CLOSE_TEXT_SIZE_M,
        height: INSPECTABLE_UI_TOKENS.CLOSE_TEXT_SIZE_M,
        fontSizePx: INSPECTABLE_UI_TOKENS.CLOSE_TEXT_FONT_SIZE_PX,
        fontWeight: "700",
        canvasWidth: INSPECTABLE_UI_TOKENS.CLOSE_TEXT_CANVAS_PX,
        canvasHeight: INSPECTABLE_UI_TOKENS.CLOSE_TEXT_CANVAS_PX,
        maxLines: 1,
        position: `0 0 ${INSPECTABLE_UI_TOKENS.CLOSE_TEXT_OFFSET_Z}`,
      });
      returnBtn.appendChild(returnText);

      returnBtn.addEventListener?.("click", (evt) => {
        if (
          evt &&
          typeof (evt as { stopPropagation?: () => void }).stopPropagation ===
            "function"
        ) {
          (evt as { stopPropagation: () => void }).stopPropagation();
        }
        this.returnToGallery();
      });

      plane.appendChild(contentEl);
      plane.appendChild(returnBtn);
      billboard.appendChild(plane);

      this.el.appendChild(billboard);
      this.billboardEl = billboard;
      this.returnBtnEl = returnBtn;

      if (
        this.data.mediaType === ExhibitMediaType.MODEL_3D &&
        !this.el.querySelector(".cv-contact-shadow")
      ) {
        this.el.appendChild(
          createContactShadowDecal({
            width: INSPECTABLE_UI_TOKENS.CONTACT_SHADOW_WIDTH_M,
            depth: INSPECTABLE_UI_TOKENS.CONTACT_SHADOW_DEPTH_M,
            yOffset: INSPECTABLE_UI_TOKENS.CONTACT_SHADOW_Y_OFFSET_M,
          }),
        );
      }

      // Subscribe to controller for mutual exclusivity / auto-return
      this.unsubscribeController = getSharedInspectionController().subscribe(
        (_state, active) => {
          if (
            (this.state === InspectionState.INSPECTING ||
              this.state === InspectionState.FOCUSING) &&
            active?.id !== this.data.id
          ) {
            this.returnToGallery();
          }
        },
      );

      // Handle focus trigger on exhibit click
      const onHostClick = () => {
        if (this.state === InspectionState.IDLE) {
          this.inspect();
        }
      };
      this.hostClickHandler = onHostClick;
      this.el.addEventListener?.("click", onHostClick);
    },

    inspect: function (this: InspectableComponentInstance) {
      if (this.state !== InspectionState.IDLE) {
        return;
      }
      clearPendingTimersAndListeners(this);
      const epoch = ++this.transitionEpoch;
      this.state = InspectionState.FOCUSING;

      const controller = getSharedInspectionController();
      if (controller.getExhibit(this.data.id)) {
        if (!controller.focus(this.data.id)) {
          this.state = InspectionState.IDLE;
          return;
        }
      } else {
        controller.abortActiveInspection();
      }

      // Compute dynamic ergonomic radial target position
      const targetPos = controller.calculateErgonomicInspectionTarget(
        this.galleryPosition,
        ROOM_CENTER_COORDINATE,
        this.data.focalDistance || INSPECTION_TARGET_TOKENS.MODEL_FOCAL_DISTANCE_M,
        INSPECTION_TARGET_TOKENS.MODEL_INSPECTION_Y_M,
      );

      const curX = this.el.object3D?.position?.x ?? this.galleryPosition.x;
      const curY = this.el.object3D?.position?.y ?? this.galleryPosition.y;
      const curZ = this.el.object3D?.position?.z ?? this.galleryPosition.z;
      const fromPos = `${Number(curX.toFixed(3))} ${Number(curY.toFixed(3))} ${Number(curZ.toFixed(3))}`;
      const toPos = `${targetPos.x} ${targetPos.y} ${targetPos.z}`;

      // Smooth A-Frame animation without synchronous position snapping to prevent flicker
      this.el.removeAttribute("animation__return");
      this.el.setAttribute(
        "animation__inspect",
        `property: position; from: ${fromPos}; to: ${toPos}; dur: ${INSPECTION_TIMINGS.ANIMATION_DURATION_MS}; easing: ${INSPECTION_TIMINGS.ANIMATION_EASING}`,
      );

      const hasAFrame = isAFrameActive();

      if (!hasAFrame) {
        // Direct attribute update for headless test runners where anime.js RAF does not run
        this.el.setAttribute("position", toPos);
      } else if (typeof this.el.addEventListener === "function") {
        const onComplete = () => {
          if (this.transitionEpoch !== epoch) {
            return;
          }
          this.el.setAttribute("position", toPos);
          this.el.removeEventListener?.("animationcomplete__inspect", onComplete);
          this.inspectCompleteHandler = null;
        };
        this.inspectCompleteHandler = onComplete;
        this.el.addEventListener("animationcomplete__inspect", onComplete);
      }

      /**
       * Counter-translate the child pedestal by rotating the negated world-space
       * exhibit delta `(-dx, -dy, -dz)` by `-galleryRotation.y` into the exhibit's
       * local frame (`R_y(-yaw) * (-dx, -dz)`). This keeps the pedestal anchored on
       * the gallery floor while the parent exhibit glides toward the viewer.
       */
      const pedestal =
        this.el.querySelector(".cv-model-pedestal") ??
        this.el.querySelector("a-cylinder");
      if (pedestal) {
        const restY = pedestal.classList.contains("cv-model-pedestal")
          ? STATION_ARCHITECTURE_TOKENS.PEDESTAL_REST_Y
          : INSPECTABLE_UI_TOKENS.LEGACY_PEDESTAL_REST_Y_M;
        const dx = targetPos.x - this.galleryPosition.x;
        const dy = targetPos.y - this.galleryPosition.y;
        const dz = targetPos.z - this.galleryPosition.z;
        const yawRad = (this.galleryRotation.y * Math.PI) / 180;
        const cosY = Math.cos(yawRad);
        const sinY = Math.sin(yawRad);
        const pedX = Number((-dx * cosY + dz * sinY).toFixed(3));
        const pedY = Number((restY - dy).toFixed(3));
        const pedZ = Number((-dx * sinY - dz * cosY).toFixed(3));
        const pedFrom = sampleEntityPositionAttr(pedestal, `0 ${restY} 0`);
        const pedTo = `${pedX} ${pedY} ${pedZ}`;
        pedestal.removeAttribute("animation__pedestal_return");
        pedestal.setAttribute(
          "animation__pedestal",
          `property: position; from: ${pedFrom}; to: ${pedTo}; dur: ${INSPECTION_TIMINGS.ANIMATION_DURATION_MS}; easing: ${INSPECTION_TIMINGS.ANIMATION_EASING}`,
        );
        if (!hasAFrame) {
          pedestal.setAttribute("position", pedTo);
        } else if (typeof pedestal.addEventListener === "function") {
          const onPedestalInspectComplete = () => {
            if (this.transitionEpoch !== epoch) {
              return;
            }
            pedestal.setAttribute("position", pedTo);
            pedestal.removeEventListener?.(
              "animationcomplete__pedestal",
              onPedestalInspectComplete,
            );
            this.pedestalInspectCompleteHandler = null;
          };
          this.pedestalInspectCompleteHandler = onPedestalInspectComplete;
          pedestal.addEventListener(
            "animationcomplete__pedestal",
            onPedestalInspectComplete,
          );
        }
      }

      // Sub-exhibit billboard animated entrance (cancelable delay avoids A-Frame delay timer leak)
      if (this.billboardEl) {
        this.billboardEl.removeAttribute("animation__panel_out");
        this.billboardEl.setAttribute("scale", INSPECTION_TIMINGS.PANEL_HIDDEN_SCALE);
        this.billboardEl.setAttribute("visible", "true");
        setClickableState(this.returnBtnEl, true);

        const panelInAttr = `property: scale; from: ${INSPECTION_TIMINGS.PANEL_HIDDEN_SCALE}; to: ${INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE}; dur: ${INSPECTION_TIMINGS.PANEL_ANIMATION_DURATION_MS}; easing: ${INSPECTION_TIMINGS.PANEL_ANIMATION_EASING}`;

        if (!hasAFrame) {
          // Synchronous fallback for headless test runners
          this.billboardEl.setAttribute("animation__panel_in", panelInAttr);
          this.billboardEl.setAttribute("scale", INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE);
        } else {
          if (typeof this.billboardEl.addEventListener === "function") {
            const onPanelInComplete = () => {
              if (
                this.transitionEpoch === epoch &&
                this.state === InspectionState.INSPECTING
              ) {
                this.billboardEl?.setAttribute(
                  "scale",
                  INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE,
                );
              }
              this.panelInCompleteHandler = null;
            };
            this.panelInCompleteHandler = onPanelInComplete;
            this.billboardEl.addEventListener(
              "animationcomplete__panel_in",
              onPanelInComplete,
              { once: true },
            );
          }

          this.panelDelayTimer = setTimeout(() => {
            this.panelDelayTimer = null;
            if (
              this.transitionEpoch !== epoch ||
              !this.billboardEl ||
              this.state !== InspectionState.INSPECTING
            ) {
              return;
            }
            this.billboardEl.setAttribute("animation__panel_in", panelInAttr);
          }, INSPECTION_TIMINGS.PANEL_ENTRANCE_DELAY_MS);
        }
      }

      // If exhibit has a video element, trigger play
      if (
        this.data.mediaType === ExhibitMediaType.VIDEO_2D ||
        this.data.mediaType === ExhibitMediaType.VIDEO_STEREO_SBS
      ) {
        const video = this.el.querySelector("video") as
          | (HTMLVideoElement & { play?: () => void })
          | null;
        if (video && typeof video.play === "function") {
          video.play();
        }
      }

      this.state = InspectionState.INSPECTING;
      controller.completeFocus();
    },

    returnToGallery: function (this: InspectableComponentInstance) {
      if (this.state === InspectionState.IDLE) {
        return;
      }
      clearPendingTimersAndListeners(this);
      const epoch = ++this.transitionEpoch;
      this.state = InspectionState.RETURNING;
      setClickableState(this.returnBtnEl, false);

      // Animate billboard panel scale out with deferred visibility teardown
      if (this.billboardEl) {
        this.billboardEl.removeAttribute("animation__panel_in");
        this.billboardEl.setAttribute(
          "animation__panel_out",
          `property: scale; from: ${INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE}; to: ${INSPECTION_TIMINGS.PANEL_HIDDEN_SCALE}; dur: ${INSPECTION_TIMINGS.PANEL_EXIT_DURATION_MS}; easing: ${INSPECTION_TIMINGS.PANEL_EXIT_EASING}`,
        );

        const hasAFrame = isAFrameActive();

        if (!hasAFrame) {
          this.billboardEl.setAttribute("scale", INSPECTION_TIMINGS.PANEL_HIDDEN_SCALE);
          this.billboardEl.setAttribute("visible", "false");
        } else {
          const hideBillboard = () => {
            if (this.transitionEpoch !== epoch || !this.billboardEl) {
              return;
            }
            if (this.hideBillboardTimer !== null) {
              clearTimeout(this.hideBillboardTimer);
              this.hideBillboardTimer = null;
            }
            if (this.panelOutCompleteHandler) {
              this.billboardEl.removeEventListener?.(
                "animationcomplete__panel_out",
                this.panelOutCompleteHandler,
              );
              this.panelOutCompleteHandler = null;
            }
            this.billboardEl.setAttribute(
              "scale",
              INSPECTION_TIMINGS.PANEL_HIDDEN_SCALE,
            );
            this.billboardEl.setAttribute("visible", "false");
          };
          if (typeof this.billboardEl.addEventListener === "function") {
            this.panelOutCompleteHandler = hideBillboard;
            this.billboardEl.addEventListener(
              "animationcomplete__panel_out",
              hideBillboard,
              { once: true },
            );
          }
          this.hideBillboardTimer = setTimeout(
            hideBillboard,
            INSPECTION_TIMINGS.PANEL_EXIT_DURATION_MS +
              INSPECTION_TIMINGS.PANEL_EXIT_TIMEOUT_BUFFER_MS,
          );
        }
      }

      // If video, pause
      if (
        this.data.mediaType === ExhibitMediaType.VIDEO_2D ||
        this.data.mediaType === ExhibitMediaType.VIDEO_STEREO_SBS
      ) {
        const video = this.el.querySelector("video") as
          | (HTMLVideoElement & { pause?: () => void })
          | null;
        if (video && typeof video.pause === "function") {
          video.pause();
        }
      }

      // Restore pedestal grounded position without synchronous snap in A-Frame mode
      const pedestal =
        this.el.querySelector(".cv-model-pedestal") ??
        this.el.querySelector("a-cylinder");
      if (pedestal) {
        const restY = pedestal.classList.contains("cv-model-pedestal")
          ? STATION_ARCHITECTURE_TOKENS.PEDESTAL_REST_Y
          : -0.4;
        const restPos = `0 ${restY} 0`;
        const pedFrom = sampleEntityPositionAttr(pedestal, restPos);
        pedestal.removeAttribute("animation__pedestal");
        pedestal.setAttribute(
          "animation__pedestal_return",
          `property: position; from: ${pedFrom}; to: ${restPos}; dur: ${INSPECTION_TIMINGS.ANIMATION_DURATION_MS}; easing: ${INSPECTION_TIMINGS.ANIMATION_EASING}`,
        );
        if (!isAFrameActive()) {
          pedestal.setAttribute("position", restPos);
        } else if (typeof pedestal.addEventListener === "function") {
          const onPedestalReturnComplete = () => {
            if (this.transitionEpoch !== epoch) {
              return;
            }
            pedestal.setAttribute("position", restPos);
            pedestal.removeEventListener?.(
              "animationcomplete__pedestal_return",
              onPedestalReturnComplete,
            );
            this.pedestalReturnCompleteHandler = null;
          };
          this.pedestalReturnCompleteHandler = onPedestalReturnComplete;
          pedestal.addEventListener(
            "animationcomplete__pedestal_return",
            onPedestalReturnComplete,
          );
        }
      }

      // Smooth A-Frame animation back to gallery position sampling live 3D coordinates
      const curX = this.el.object3D?.position?.x;
      const curY = this.el.object3D?.position?.y;
      const curZ = this.el.object3D?.position?.z;
      const fromPos =
        curX !== undefined && curY !== undefined && curZ !== undefined
          ? `${Number(curX.toFixed(3))} ${Number(curY.toFixed(3))} ${Number(curZ.toFixed(3))}`
          : this.el.getAttribute("position") ||
            `${this.galleryPosition.x} ${this.galleryPosition.y} ${this.galleryPosition.z}`;
      const toPos = `${this.galleryPosition.x} ${this.galleryPosition.y} ${this.galleryPosition.z}`;

      this.el.removeAttribute("animation__inspect");
      this.el.setAttribute(
        "animation__return",
        `property: position; from: ${fromPos}; to: ${toPos}; dur: ${INSPECTION_TIMINGS.ANIMATION_DURATION_MS}; easing: ${INSPECTION_TIMINGS.ANIMATION_EASING}`,
      );

      if (!isAFrameActive()) {
        this.el.setAttribute("position", toPos);
      } else if (typeof this.el.addEventListener === "function") {
        const onReturnComplete = () => {
          if (this.transitionEpoch !== epoch) {
            return;
          }
          this.el.setAttribute("position", toPos);
          this.el.removeEventListener?.(
            "animationcomplete__return",
            onReturnComplete,
          );
          this.returnCompleteHandler = null;
        };
        this.returnCompleteHandler = onReturnComplete;
        this.el.addEventListener("animationcomplete__return", onReturnComplete);
      }

      const modelTarget =
        this.modelTargetEl ??
        (this.el.querySelector(".cv-inspectable-model") as
          | {
              object3D?: { rotation?: { y: number } };
              setAttribute?: (name: string, value: string) => void;
            }
          | null);
      if (modelTarget) {
        this.modelTargetEl = modelTarget;
        if (modelTarget.object3D?.rotation) {
          modelTarget.object3D.rotation.y = 0;
        }
        modelTarget.setAttribute?.("rotation", "0 0 0");
      }

      this.el.setAttribute(
        "rotation",
        `${this.galleryRotation.x} ${this.galleryRotation.y} ${this.galleryRotation.z}`,
      );

      this.state = InspectionState.IDLE;
      const controller = getSharedInspectionController();
      if (controller.getActiveExhibit()?.id === this.data.id) {
        controller.return();
        controller.completeReturn();
      }
    },

    tick: function (
      this: InspectableComponentInstance,
      _time: number,
      timeDelta: number,
    ) {
      if (this.state === InspectionState.INSPECTING && this.data.autoRotate) {
        if (!this.modelTargetEl) {
          this.modelTargetEl = this.el.querySelector(".cv-inspectable-model") as
            | {
                object3D?: { rotation?: { y: number } };
                setAttribute?: (name: string, value: string) => void;
              }
            | null;
        }
        if (this.modelTargetEl?.object3D?.rotation) {
          this.modelTargetEl.object3D.rotation.y += computeModelTurntableDeltaRad(
            timeDelta,
            this.data.rotationSpeed,
          );
        }
      }
    },

    remove: function (this: InspectableComponentInstance) {
      this.transitionEpoch++;
      clearPendingTimersAndListeners(this);
      if (this.hostClickHandler) {
        this.el.removeEventListener?.("click", this.hostClickHandler);
        this.hostClickHandler = null;
      }
      if (this.unsubscribeController) {
        this.unsubscribeController();
        this.unsubscribeController = null;
      }
      if (this.billboardEl) {
        this.billboardEl.remove();
        this.billboardEl = null;
      }
      this.returnBtnEl = null;
      this.modelTargetEl = null;
    },
  };
}

export function registerInspectableComponent(): void {
  registerAFrameComponent(
    "cv-inspectable",
    createInspectableComponentDefinition(),
  );
}

// Auto-register if AFRAME is already loaded in the environment
if (typeof globalThis !== "undefined") {
  registerInspectableComponent();
}
