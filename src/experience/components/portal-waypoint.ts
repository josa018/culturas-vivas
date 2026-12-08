import {
  PORTAL_ANIMATION_TOKENS,
  PORTAL_COLORS,
  PORTAL_COVER_VIGNETTE_TOKENS,
  PORTAL_DIMENSIONS,
  type PerformanceMode,
} from "../constants";
import {
  getSharedPerformancePreferencesStore,
  resolvePerformanceProfile,
} from "../performance-preferences-store";
import type { RoomEnvironmentPreset } from "../room-environment-presets";
import { createMonumentalPortalParts } from "../station-architecture";
import type { RoomId, RoomPortalConfig } from "../types";
import { registerAFrameComponent } from "../aframe-runtime";
import { createCanvasTextPlane } from "./canvas-text";

export const PORTAL_ACTIVATED_EVENT = "cv-portal-activated";

export interface PortalActivatedEventDetail {
  readonly portalId: string;
  readonly targetRoomId: RoomId;
}

export interface PortalComponentData {
  readonly id: string;
  readonly targetRoomId: string;
  readonly title: string;
}

export interface PortalComponentInstance {
  el: HTMLElement;
  data: PortalComponentData;
  clickHandler?: ((evt?: Event) => void) | null;
  init: () => void;
  trigger: () => void;
  remove: () => void;
}

export function createPortalComponentDefinition() {
  return {
    schema: {
      id: { type: "string", default: "" },
      targetRoomId: { type: "string", default: "" },
      title: { type: "string", default: "" },
    },

    init: function (this: PortalComponentInstance) {
      const clickHandler = (evt?: Event) => {
        if (
          evt &&
          typeof (evt as unknown as { stopPropagation?: () => void })
            .stopPropagation === "function"
        ) {
          (evt as unknown as { stopPropagation: () => void }).stopPropagation();
        }
        this.trigger();
      };

      this.clickHandler = clickHandler;
      this.el.addEventListener("click", clickHandler);
    },

    trigger: function (this: PortalComponentInstance) {
      const target = this.data.targetRoomId as RoomId;
      if (!target) {
        return;
      }

      const event =
        typeof CustomEvent !== "undefined"
          ? new CustomEvent<PortalActivatedEventDetail>(
              PORTAL_ACTIVATED_EVENT,
              {
                detail: {
                  portalId: this.data.id,
                  targetRoomId: target,
                },
                bubbles: true,
              },
            )
          : ({
              type: PORTAL_ACTIVATED_EVENT,
              detail: {
                portalId: this.data.id,
                targetRoomId: target,
              },
              bubbles: true,
            } as unknown as CustomEvent<PortalActivatedEventDetail>);

      this.el.dispatchEvent(event);
    },

    remove: function (this: PortalComponentInstance) {
      if (this.clickHandler) {
        this.el.removeEventListener("click", this.clickHandler);
        this.clickHandler = null;
      }
    },
  };
}

export function registerPortalComponent(): void {
  registerAFrameComponent("cv-portal", createPortalComponentDefinition());
}

let cachedPortalVignetteDataUrl: string | null | undefined;

function smoothstep01(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
}

export interface PortalVignetteDependencies {
  readonly createCanvas?: (
    width: number,
    height: number,
  ) => HTMLCanvasElement | null;
}

export function createPortalVignetteDataUrl(
  deps?: PortalVignetteDependencies,
): string | null {
  const useCache = !deps;
  if (useCache && cachedPortalVignetteDataUrl !== undefined) {
    return cachedPortalVignetteDataUrl;
  }
  const width = PORTAL_COVER_VIGNETTE_TOKENS.WIDTH_PX;
  const height = PORTAL_COVER_VIGNETTE_TOKENS.HEIGHT_PX;
  const canvas = deps?.createCanvas
    ? deps.createCanvas(width, height)
    : typeof document !== "undefined"
      ? Object.assign(document.createElement("canvas"), { width, height })
      : null;
  if (!canvas) {
    if (useCache) {
      cachedPortalVignetteDataUrl = null;
    }
    return null;
  }
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (
    !ctx ||
    typeof ctx.createImageData !== "function" ||
    typeof ctx.putImageData !== "function"
  ) {
    if (useCache) {
      cachedPortalVignetteDataUrl = null;
    }
    return null;
  }

  // Rectangular 4-border fade keeps the central region un-tinted while feathering outer edges
  const imageData = ctx.createImageData(width, height);
  const data = imageData.data;
  const edgeX = PORTAL_COVER_VIGNETTE_TOKENS.EDGE_FADE_X_RATIO;
  const edgeY = PORTAL_COVER_VIGNETTE_TOKENS.EDGE_FADE_Y_RATIO;
  const maxEdgeAlpha = PORTAL_COVER_VIGNETTE_TOKENS.MAX_EDGE_ALPHA;
  const cornerAlphaCap = PORTAL_COVER_VIGNETTE_TOKENS.CORNER_ALPHA_CAP;
  const bgR = 9;
  const bgG = 13;
  const bgB = 22;

  for (let y = 0; y < height; y += 1) {
    const dy = height > 1 ? Math.min(y / (height - 1), 1 - y / (height - 1)) : 0;
    const fy = dy < edgeY ? (1 - smoothstep01(dy / edgeY)) * maxEdgeAlpha : 0;
    for (let x = 0; x < width; x += 1) {
      const dx = width > 1 ? Math.min(x / (width - 1), 1 - x / (width - 1)) : 0;
      const fx = dx < edgeX ? (1 - smoothstep01(dx / edgeX)) * maxEdgeAlpha : 0;
      const combinedAlpha = Math.min(cornerAlphaCap, 1 - (1 - fx) * (1 - fy));
      const offset = (y * width + x) * 4;
      data[offset] = bgR;
      data[offset + 1] = bgG;
      data[offset + 2] = bgB;
      data[offset + 3] = Math.round(combinedAlpha * 255);
    }
  }
  ctx.putImageData(imageData, 0, 0);

  const dataUrl =
    typeof canvas.toDataURL === "function" ? canvas.toDataURL("image/png") : null;
  if (useCache) {
    cachedPortalVignetteDataUrl = dataUrl;
  }
  return dataUrl;
}

export interface CreatePortalEntityOptions {
  readonly performanceMode?: PerformanceMode;
}

export function createPortalEntity(
  config: RoomPortalConfig,
  preset?: RoomEnvironmentPreset,
  options?: CreatePortalEntityOptions,
): HTMLElement {
  const mode =
    options?.performanceMode ??
    getSharedPerformancePreferencesStore().getPreferences().mode;
  const profile = resolvePerformanceProfile(mode);
  const portalRoot = document.createElement("a-entity");
  portalRoot.setAttribute("id", config.id);
  portalRoot.setAttribute("class", "cv-portal clickable");
  portalRoot.setAttribute(
    "position",
    `${config.position.x} ${config.position.y} ${config.position.z}`,
  );
  portalRoot.setAttribute(
    "rotation",
    `${config.rotation.x} ${config.rotation.y} ${config.rotation.z}`,
  );
  portalRoot.setAttribute(
    "cv-portal",
    `id: ${config.id}; targetRoomId: ${config.targetRoomId}; title: ${config.title}`,
  );

  const frameColor = config.accentColor ?? PORTAL_COLORS.FRAME;
  const archwayParts = createMonumentalPortalParts(config, preset);

  // Portal gateway aperture plane (interactive target; stays behind cover layers on hover)
  const aperture = document.createElement("a-plane");
  aperture.setAttribute("class", "clickable");
  aperture.setAttribute(
    "cv-interactive-feedback",
    `hoverScale: ${PORTAL_DIMENSIONS.APERTURE_HOVER_SCALE}; hoverZLift: ${PORTAL_DIMENSIONS.APERTURE_HOVER_Z_LIFT_M}`,
  );
  aperture.setAttribute("width", String(PORTAL_DIMENSIONS.FRAME_WIDTH));
  aperture.setAttribute("height", String(PORTAL_DIMENSIONS.APERTURE_HEIGHT_M));
  aperture.setAttribute(
    "position",
    `0 ${PORTAL_DIMENSIONS.APERTURE_CENTER_Y} ${PORTAL_DIMENSIONS.APERTURE_Z_M}`,
  );
  aperture.setAttribute("color", PORTAL_COLORS.PORTAL_INNER);
  aperture.setAttribute("opacity", "0.85");
  aperture.setAttribute("material", "shader: flat; side: double");

  const coverElements: HTMLElement[] = [];
  const trimmedCoverUrl =
    typeof config.coverImageUrl === "string" ? config.coverImageUrl.trim() : "";
  if (trimmedCoverUrl.length > 0) {
    const coverImg = document.createElement("a-plane");
    coverImg.setAttribute("class", "cv-portal-cover-image");
    coverImg.setAttribute("width", String(PORTAL_DIMENSIONS.FRAME_WIDTH));
    coverImg.setAttribute("height", String(PORTAL_DIMENSIONS.APERTURE_HEIGHT_M));
    coverImg.setAttribute("color", "#ffffff");
    coverImg.setAttribute(
      "position",
      `0 ${PORTAL_DIMENSIONS.APERTURE_CENTER_Y} ${PORTAL_DIMENSIONS.COVER_Z_M}`,
    );
    coverImg.setAttribute(
      "material",
      `shader: flat; color: #ffffff; transparent: true; opacity: ${PORTAL_DIMENSIONS.COVER_OPACITY}; depthWrite: false; side: double`,
    );
    coverImg.setAttribute("src", trimmedCoverUrl);

    const vignette = document.createElement("a-plane");
    vignette.setAttribute("class", "cv-portal-cover-vignette");
    vignette.setAttribute("width", String(PORTAL_DIMENSIONS.FRAME_WIDTH));
    vignette.setAttribute("height", String(PORTAL_DIMENSIONS.APERTURE_HEIGHT_M));
    vignette.setAttribute(
      "position",
      `0 ${PORTAL_DIMENSIONS.APERTURE_CENTER_Y} ${PORTAL_DIMENSIONS.VIGNETTE_Z_M}`,
    );
    const vignetteUrl = createPortalVignetteDataUrl();
    if (vignetteUrl) {
      vignette.setAttribute("src", vignetteUrl);
      vignette.setAttribute(
        "material",
        "shader: flat; transparent: true; depthWrite: false; side: double",
      );
    } else {
      vignette.setAttribute(
        "material",
        `shader: flat; color: ${PORTAL_COLORS.PORTAL_BG}; transparent: true; opacity: ${PORTAL_COVER_VIGNETTE_TOKENS.FALLBACK_OPACITY}; depthWrite: false; side: double`,
      );
    }
    coverElements.push(coverImg, vignette);
  }

  // Inner ambient glowing portal aura (smooth energy veil without wireframe diagonals)
  const glowRing = document.createElement("a-plane");
  glowRing.setAttribute("class", "cv-portal-glow-ring");
  glowRing.setAttribute("width", String(PORTAL_DIMENSIONS.FRAME_WIDTH - 0.12));
  glowRing.setAttribute(
    "height",
    String(PORTAL_DIMENSIONS.APERTURE_HEIGHT_M - 0.12),
  );
  glowRing.setAttribute(
    "position",
    `0 ${PORTAL_DIMENSIONS.APERTURE_CENTER_Y} ${PORTAL_DIMENSIONS.GLOW_RING_Z_M}`,
  );
  glowRing.setAttribute(
    "material",
    `shader: flat; color: ${frameColor}; transparent: true; opacity: ${PORTAL_ANIMATION_TOKENS.INNER_RING_OPACITY_MIN}; side: double; depthWrite: false`,
  );
  if (profile.portalAnimationsEnabled) {
    glowRing.setAttribute(
      "animation__portal_pulse",
      `property: material.opacity; from: ${PORTAL_ANIMATION_TOKENS.INNER_RING_OPACITY_MIN}; to: ${PORTAL_ANIMATION_TOKENS.INNER_RING_OPACITY_MAX}; dir: alternate; loop: true; dur: ${PORTAL_ANIMATION_TOKENS.AMBIENT_PULSE_MS}; easing: easeInOutSine`,
    );
  }

  // Luminous inner doorway trim visible at rest
  const innerBorder = document.createElement("a-entity");
  innerBorder.setAttribute("class", "cv-portal-inner-border");
  const borderHalfW = Number(
    (PORTAL_DIMENSIONS.FRAME_WIDTH / 2 - PORTAL_DIMENSIONS.INNER_BORDER_THICKNESS_M / 2).toFixed(3),
  );
  const borderHalfH = Number(
    (PORTAL_DIMENSIONS.APERTURE_HEIGHT_M / 2 - PORTAL_DIMENSIONS.INNER_BORDER_THICKNESS_M / 2).toFixed(3),
  );
  const borderSpecs = [
    { w: PORTAL_DIMENSIONS.INNER_BORDER_THICKNESS_M, h: PORTAL_DIMENSIONS.APERTURE_HEIGHT_M, x: -borderHalfW, y: PORTAL_DIMENSIONS.APERTURE_CENTER_Y },
    { w: PORTAL_DIMENSIONS.INNER_BORDER_THICKNESS_M, h: PORTAL_DIMENSIONS.APERTURE_HEIGHT_M, x: borderHalfW, y: PORTAL_DIMENSIONS.APERTURE_CENTER_Y },
    { w: PORTAL_DIMENSIONS.FRAME_WIDTH, h: PORTAL_DIMENSIONS.INNER_BORDER_THICKNESS_M, x: 0, y: Number((PORTAL_DIMENSIONS.APERTURE_CENTER_Y + borderHalfH).toFixed(3)) },
    { w: PORTAL_DIMENSIONS.FRAME_WIDTH, h: PORTAL_DIMENSIONS.INNER_BORDER_THICKNESS_M, x: 0, y: Number((PORTAL_DIMENSIONS.APERTURE_CENTER_Y - borderHalfH).toFixed(3)) },
  ];
  for (const seg of borderSpecs) {
    const strip = document.createElement("a-plane");
    strip.setAttribute("width", String(seg.w));
    strip.setAttribute("height", String(seg.h));
    strip.setAttribute("position", `${seg.x} ${seg.y} ${PORTAL_DIMENSIONS.INNER_BORDER_Z_M}`);
    strip.setAttribute(
      "material",
      `shader: flat; color: ${frameColor}; transparent: true; opacity: ${PORTAL_DIMENSIONS.INNER_BORDER_OPACITY}; side: double; depthWrite: false`,
    );
    innerBorder.appendChild(strip);
  }

  // Animated central portal beacon ring communicating active gateway at rest
  const pulseChevron = document.createElement("a-ring");
  pulseChevron.setAttribute("class", "cv-portal-pulse-chevron");
  pulseChevron.setAttribute(
    "radius-inner",
    String(PORTAL_DIMENSIONS.PULSE_RING_INNER_RADIUS_M),
  );
  pulseChevron.setAttribute(
    "radius-outer",
    String(PORTAL_DIMENSIONS.PULSE_RING_OUTER_RADIUS_M),
  );
  pulseChevron.setAttribute("segments-theta", "32");
  pulseChevron.setAttribute(
    "position",
    `0 ${PORTAL_DIMENSIONS.APERTURE_CENTER_Y} ${PORTAL_DIMENSIONS.PULSE_CHEVRON_Z_M}`,
  );
  pulseChevron.setAttribute(
    "material",
    `shader: flat; color: ${frameColor}; transparent: true; opacity: ${PORTAL_ANIMATION_TOKENS.BEACON_OPACITY_MIN}; side: double; depthWrite: false`,
  );
  if (profile.portalAnimationsEnabled) {
    pulseChevron.setAttribute(
      "animation__portal_chevron",
      `property: scale; from: ${PORTAL_ANIMATION_TOKENS.BEACON_SCALE_FROM}; to: ${PORTAL_ANIMATION_TOKENS.BEACON_SCALE_TO}; dir: alternate; loop: true; dur: ${PORTAL_ANIMATION_TOKENS.BEACON_PULSE_MS}; easing: easeInOutSine`,
    );
    pulseChevron.setAttribute(
      "animation__portal_chevron_opacity",
      `property: material.opacity; from: ${PORTAL_ANIMATION_TOKENS.BEACON_OPACITY_MIN}; to: ${PORTAL_ANIMATION_TOKENS.BEACON_OPACITY_MAX}; dir: alternate; loop: true; dur: ${PORTAL_ANIMATION_TOKENS.BEACON_PULSE_MS}; easing: easeInOutSine`,
    );
  }

  // Architectural header nameplate backing & title above the carved lintel frieze
  const labelPlate = document.createElement("a-plane");
  labelPlate.setAttribute("class", "cv-portal-label-plate");
  labelPlate.setAttribute("width", String(PORTAL_DIMENSIONS.LABEL_WIDTH - 0.18));
  labelPlate.setAttribute("height", String(PORTAL_DIMENSIONS.LABEL_PLATE_HEIGHT));
  labelPlate.setAttribute("position", `0 ${PORTAL_DIMENSIONS.LABEL_OFFSET_Y} 0.08`);
  labelPlate.setAttribute(
    "material",
    "shader: flat; color: #0B0F17; opacity: 0.92; transparent: true; side: double",
  );

  // Floating room title billboard
  const labelText = createCanvasTextPlane({
    className: "cv-portal-title",
    value: config.title,
    color: PORTAL_COLORS.TEXT,
    align: "center",
    baseline: "middle",
    width: PORTAL_DIMENSIONS.LABEL_WIDTH,
    height: PORTAL_DIMENSIONS.LABEL_HEIGHT,
    fontSizePx: PORTAL_DIMENSIONS.LABEL_FONT_PX,
    fontWeight: "700",
    canvasWidth: PORTAL_DIMENSIONS.LABEL_CANVAS_WIDTH,
    canvasHeight: PORTAL_DIMENSIONS.LABEL_CANVAS_HEIGHT,
    maxLines: 2,
    position: `0 ${PORTAL_DIMENSIONS.LABEL_OFFSET_Y} 0.1`,
  });

  portalRoot.append(
    ...archwayParts,
    aperture,
    ...coverElements,
    glowRing,
    innerBorder,
    pulseChevron,
    labelPlate,
    labelText,
  );
  return portalRoot;
}

if (typeof globalThis !== "undefined") {
  registerPortalComponent();
}
