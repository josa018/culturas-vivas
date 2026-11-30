import type { PartnerLogoAsset } from "../screens/constants";
import {
  ROOM_SIGNAGE_TOKENS,
  VESTIBULE_CANOPY_TOKENS,
  VR_HUD_COLORS,
} from "./constants";
import { createCanvasTextPlane } from "./components/canvas-text";
import { PROCEDURAL_TEXTURE_KIND } from "./procedural-textures";
import type { RoomEnvironmentPreset } from "./room-environment-presets";

interface SuspendedCanopyFrameOptions {
  readonly id: string;
  readonly className: string;
  readonly position: string;
  readonly rotation: string;
  readonly widthM: number;
  readonly heightM: number;
  readonly depthM: number;
  readonly trimHeightM: number;
  readonly trimDepthM: number;
  readonly panelColor: string;
  readonly panelOpacity: number;
  readonly rodXOffsetM: number;
  readonly rodHeightM: number;
  readonly rodRadiusM: number;
  readonly accentColor: string;
  readonly rodColor: string;
}

function createSuspendedCanopyFrame(opts: SuspendedCanopyFrameOptions): HTMLElement {
  const canopyRoot = document.createElement("a-entity");
  canopyRoot.setAttribute("id", opts.id);
  canopyRoot.setAttribute("class", opts.className);
  canopyRoot.setAttribute("position", opts.position);
  canopyRoot.setAttribute("rotation", opts.rotation);

  const backing = document.createElement("a-box");
  backing.setAttribute("class", "cv-vestibule-canopy-backing");
  backing.setAttribute("width", String(opts.widthM));
  backing.setAttribute("height", String(opts.heightM));
  backing.setAttribute("depth", String(opts.depthM));
  backing.setAttribute("position", "0 0 0");
  backing.setAttribute("color", opts.panelColor);
  backing.setAttribute(
    "material",
    `shader: flat; color: ${opts.panelColor}; opacity: ${opts.panelOpacity}; transparent: true`,
  );
  canopyRoot.appendChild(backing);

  const trimY = Number((opts.heightM / 2 + opts.trimHeightM / 2).toFixed(3));
  for (const [suffix, yPos] of [
    ["top", trimY],
    ["bottom", -trimY],
  ] as const) {
    const trim = document.createElement("a-box");
    trim.setAttribute("class", `cv-vestibule-canopy-trim cv-vestibule-canopy-trim--${suffix}`);
    trim.setAttribute("width", String(opts.widthM + 0.06));
    trim.setAttribute("height", String(opts.trimHeightM));
    trim.setAttribute("depth", String(opts.trimDepthM));
    trim.setAttribute("position", `0 ${yPos} 0`);
    trim.setAttribute("color", opts.accentColor);
    trim.setAttribute("material", "shader: lambert; color: #e2e8f0");
    trim.setAttribute(
      "cv-procedural-surface",
      `kind: ${PROCEDURAL_TEXTURE_KIND.WOVEN_FAJA}; accentColor: ${opts.accentColor}; repeatCount: 3`,
    );
    canopyRoot.appendChild(trim);
  }

  for (const xOffset of [-opts.rodXOffsetM, opts.rodXOffsetM]) {
    const rod = document.createElement("a-cylinder");
    rod.setAttribute("class", "cv-vestibule-canopy-rod");
    rod.setAttribute("radius", String(opts.rodRadiusM));
    rod.setAttribute("height", String(opts.rodHeightM));
    rod.setAttribute("segments-radial", "8");
    rod.setAttribute(
      "position",
      `${xOffset} ${Number((trimY + opts.rodHeightM / 2).toFixed(3))} 0`,
    );
    rod.setAttribute("color", opts.rodColor);
    rod.setAttribute("material", `shader: lambert; color: ${opts.rodColor}`);
    canopyRoot.appendChild(rod);
  }

  return canopyRoot;
}

export interface SuspendedTextCanopyOptions {
  readonly id: string;
  readonly className: string;
  readonly title: string;
  readonly elevationYM: number;
  readonly offsetZM: number;
  readonly tiltXDeg: number;
  readonly yawYDeg: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly depthM: number;
  readonly trimHeightM: number;
  readonly trimDepthM: number;
  readonly panelColor: string;
  readonly panelOpacity: number;
  readonly textColor: string;
  readonly textZOffsetM: number;
  readonly fontSizePx: number;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly rodXOffsetM: number;
  readonly rodHeightM: number;
  readonly rodRadiusM: number;
  readonly accentColor: string;
  readonly rodColor: string;
}

/**
 * Composes a non-interactive suspended text canopy for room/portal identification.
 */
export function createSuspendedTextCanopyEntity(
  opts: SuspendedTextCanopyOptions,
): HTMLElement {
  const canopyRoot = createSuspendedCanopyFrame({
    id: opts.id,
    className: opts.className,
    position: `0 ${opts.elevationYM} ${opts.offsetZM}`,
    rotation: `${opts.tiltXDeg} ${opts.yawYDeg} 0`,
    widthM: opts.widthM,
    heightM: opts.heightM,
    depthM: opts.depthM,
    trimHeightM: opts.trimHeightM,
    trimDepthM: opts.trimDepthM,
    panelColor: opts.panelColor,
    panelOpacity: opts.panelOpacity,
    rodXOffsetM: opts.rodXOffsetM,
    rodHeightM: opts.rodHeightM,
    rodRadiusM: opts.rodRadiusM,
    accentColor: opts.accentColor,
    rodColor: opts.rodColor,
  });

  const textPlane = createCanvasTextPlane({
    className: "cv-room-signage-text",
    value: opts.title,
    color: opts.textColor,
    align: "center",
    baseline: "middle",
    width: Number((opts.widthM - 0.16).toFixed(3)),
    height: Number((opts.heightM - 0.1).toFixed(3)),
    fontSizePx: opts.fontSizePx,
    fontWeight: "700",
    canvasWidth: opts.canvasWidth,
    canvasHeight: opts.canvasHeight,
    maxLines: 1,
    position: `0 0 ${opts.textZOffsetM}`,
  });
  canopyRoot.appendChild(textPlane);

  return canopyRoot;
}

/**
 * Composes the non-interactive overhead portal zone heading canopy mounted in the Vestibule.
 */
export function createVestibulePortalsHeadingCanopyEntity(
  preset: RoomEnvironmentPreset,
): HTMLElement {
  const tokens = ROOM_SIGNAGE_TOKENS.VESTIBULE_PORTALS;
  return createSuspendedTextCanopyEntity({
    id: tokens.CONTAINER_ID,
    className: "cv-vestibule-portals-canopy",
    title: tokens.TITLE,
    elevationYM: tokens.ELEVATION_Y_M,
    offsetZM: tokens.OFFSET_Z_M,
    tiltXDeg: tokens.TILT_X_DEG,
    yawYDeg: tokens.YAW_Y_DEG,
    widthM: tokens.WIDTH_M,
    heightM: tokens.HEIGHT_M,
    depthM: tokens.DEPTH_M,
    trimHeightM: tokens.TRIM_HEIGHT_M,
    trimDepthM: tokens.TRIM_DEPTH_M,
    panelColor: tokens.PANEL_COLOR,
    panelOpacity: tokens.PANEL_OPACITY,
    textColor: tokens.TEXT_COLOR,
    textZOffsetM: tokens.TEXT_Z_OFFSET_M,
    fontSizePx: tokens.FONT_SIZE_PX,
    canvasWidth: tokens.CANVAS_WIDTH,
    canvasHeight: tokens.CANVAS_HEIGHT,
    rodXOffsetM: tokens.SUSPENSION_ROD_X_M,
    rodHeightM: tokens.SUSPENSION_ROD_HEIGHT_M,
    rodRadiusM: tokens.SUSPENSION_ROD_RADIUS_M,
    accentColor: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
    rodColor: preset.propPrimaryColor,
  });
}

/**
 * Composes the non-interactive overhead entrance confirmation canopy mounted in each cultural room.
 */
export function createCultureRoomEntranceCanopyEntity(
  roomTitle: string,
  preset: RoomEnvironmentPreset,
): HTMLElement {
  const tokens = ROOM_SIGNAGE_TOKENS.CULTURE_ENTRANCE;
  return createSuspendedTextCanopyEntity({
    id: tokens.CONTAINER_ID,
    className: "cv-room-entrance-canopy",
    title: roomTitle,
    elevationYM: tokens.ELEVATION_Y_M,
    offsetZM: tokens.OFFSET_Z_M,
    tiltXDeg: tokens.TILT_X_DEG,
    yawYDeg: tokens.YAW_Y_DEG,
    widthM: tokens.WIDTH_M,
    heightM: tokens.HEIGHT_M,
    depthM: tokens.DEPTH_M,
    trimHeightM: tokens.TRIM_HEIGHT_M,
    trimDepthM: tokens.TRIM_DEPTH_M,
    panelColor: tokens.PANEL_COLOR,
    panelOpacity: tokens.PANEL_OPACITY,
    textColor: tokens.TEXT_COLOR,
    textZOffsetM: tokens.TEXT_Z_OFFSET_M,
    fontSizePx: tokens.FONT_SIZE_PX,
    canvasWidth: tokens.CANVAS_WIDTH,
    canvasHeight: tokens.CANVAS_HEIGHT,
    rodXOffsetM: tokens.SUSPENSION_ROD_X_M,
    rodHeightM: tokens.SUSPENSION_ROD_HEIGHT_M,
    rodRadiusM: tokens.SUSPENSION_ROD_RADIUS_M,
    accentColor: preset.accentColor,
    rodColor: preset.propPrimaryColor,
  });
}

function createSoftRadialHaloDataUrl(): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx || typeof ctx.createRadialGradient !== "function") {
    return null;
  }
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, "rgba(237, 232, 223, 0.36)");
  grad.addColorStop(0.55, "rgba(203, 213, 225, 0.16)");
  grad.addColorStop(1, "rgba(203, 213, 225, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return typeof canvas.toDataURL === "function" ? canvas.toDataURL("image/png") : null;
}

/**
 * Composes the non-interactive overhead institutional partner canopy mounted
 * strictly inside the Vestibule above the entry spawn sightline.
 */
export function createVestibulePartnerCanopyEntity(
  logos: readonly PartnerLogoAsset[],
  preset: RoomEnvironmentPreset,
): HTMLElement {
  const canopyRoot = createSuspendedCanopyFrame({
    id: VESTIBULE_CANOPY_TOKENS.CONTAINER_ID,
    className: "cv-vestibule-partner-canopy",
    position: `0 ${VESTIBULE_CANOPY_TOKENS.ELEVATION_Y_M} ${VESTIBULE_CANOPY_TOKENS.OFFSET_Z_M}`,
    rotation: `${VESTIBULE_CANOPY_TOKENS.TILT_X_DEG} ${VESTIBULE_CANOPY_TOKENS.YAW_Y_DEG} 0`,
    widthM: VESTIBULE_CANOPY_TOKENS.WIDTH_M,
    heightM: VESTIBULE_CANOPY_TOKENS.HEIGHT_M,
    depthM: VESTIBULE_CANOPY_TOKENS.DEPTH_M,
    trimHeightM: VESTIBULE_CANOPY_TOKENS.TRIM_HEIGHT_M,
    trimDepthM: VESTIBULE_CANOPY_TOKENS.TRIM_DEPTH_M,
    panelColor: VESTIBULE_CANOPY_TOKENS.PANEL_COLOR,
    panelOpacity: VESTIBULE_CANOPY_TOKENS.PANEL_OPACITY,
    rodXOffsetM: VESTIBULE_CANOPY_TOKENS.SUSPENSION_ROD_X_M,
    rodHeightM: VESTIBULE_CANOPY_TOKENS.SUSPENSION_ROD_HEIGHT_M,
    rodRadiusM: VESTIBULE_CANOPY_TOKENS.SUSPENSION_ROD_RADIUS_M,
    accentColor: preset.accentColor,
    rodColor: preset.propPrimaryColor,
  });

  for (const partner of logos) {
    const slot = VESTIBULE_CANOPY_TOKENS.LOGO_SLOTS[partner.variant];

    if (partner.variant === "emblem") {
      const halo = document.createElement("a-circle");
      halo.setAttribute("class", "cv-vestibule-partner-emblem-halo");
      halo.setAttribute("radius", String(VESTIBULE_CANOPY_TOKENS.EMBLEM_HALO_RADIUS_M));
      halo.setAttribute("segments", "32");
      halo.setAttribute(
        "position",
        `${slot.x} ${slot.y} ${VESTIBULE_CANOPY_TOKENS.HALO_Z_OFFSET_M}`,
      );
      const haloDataUrl = createSoftRadialHaloDataUrl();
      if (haloDataUrl) {
        halo.setAttribute("src", haloDataUrl);
        halo.setAttribute(
          "material",
          "shader: flat; transparent: true; depthWrite: false",
        );
      } else {
        halo.setAttribute(
          "material",
          `shader: flat; color: ${VESTIBULE_CANOPY_TOKENS.EMBLEM_HALO_COLOR}; opacity: ${VESTIBULE_CANOPY_TOKENS.EMBLEM_HALO_OPACITY}; transparent: true; depthWrite: false`,
        );
      }
      canopyRoot.appendChild(halo);
    }

    const plane = document.createElement("a-plane");
    plane.setAttribute("class", "cv-vestibule-partner-logo");
    plane.setAttribute("data-partner-id", partner.id);
    plane.setAttribute("width", String(slot.width));
    plane.setAttribute("height", String(slot.height));
    plane.setAttribute(
      "position",
      `${slot.x} ${slot.y} ${VESTIBULE_CANOPY_TOKENS.LOGO_Z_OFFSET_M}`,
    );
    plane.setAttribute("src", partner.src);
    plane.setAttribute("material", "shader: flat; transparent: true; alphaTest: 0.05");
    canopyRoot.appendChild(plane);
  }

  return canopyRoot;
}
