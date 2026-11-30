import type { PartnerLogoAsset } from "../screens/constants";
import { VESTIBULE_CANOPY_TOKENS, VR_HUD_COLORS } from "./constants";
import { PROCEDURAL_TEXTURE_KIND } from "./procedural-textures";
import type { RoomEnvironmentPreset } from "./room-environment-presets";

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
  const canopyRoot = document.createElement("a-entity");
  canopyRoot.setAttribute("id", VESTIBULE_CANOPY_TOKENS.CONTAINER_ID);
  canopyRoot.setAttribute("class", "cv-vestibule-partner-canopy");
  canopyRoot.setAttribute(
    "position",
    `0 ${VESTIBULE_CANOPY_TOKENS.ELEVATION_Y_M} ${VESTIBULE_CANOPY_TOKENS.OFFSET_Z_M}`,
  );
  canopyRoot.setAttribute(
    "rotation",
    `${VESTIBULE_CANOPY_TOKENS.TILT_X_DEG} ${VESTIBULE_CANOPY_TOKENS.YAW_Y_DEG} 0`,
  );

  const backing = document.createElement("a-box");
  backing.setAttribute("class", "cv-vestibule-canopy-backing");
  backing.setAttribute("width", String(VESTIBULE_CANOPY_TOKENS.WIDTH_M));
  backing.setAttribute("height", String(VESTIBULE_CANOPY_TOKENS.HEIGHT_M));
  backing.setAttribute("depth", String(VESTIBULE_CANOPY_TOKENS.DEPTH_M));
  backing.setAttribute("position", "0 0 0");
  backing.setAttribute("color", VESTIBULE_CANOPY_TOKENS.PANEL_COLOR);
  backing.setAttribute(
    "material",
    `shader: flat; color: ${VESTIBULE_CANOPY_TOKENS.PANEL_COLOR}; opacity: ${VESTIBULE_CANOPY_TOKENS.PANEL_OPACITY}; transparent: true`,
  );
  canopyRoot.appendChild(backing);

  const trimY = Number(
    (
      VESTIBULE_CANOPY_TOKENS.HEIGHT_M / 2 +
      VESTIBULE_CANOPY_TOKENS.TRIM_HEIGHT_M / 2
    ).toFixed(3),
  );
  for (const [suffix, yPos] of [
    ["top", trimY],
    ["bottom", -trimY],
  ] as const) {
    const trim = document.createElement("a-box");
    trim.setAttribute("class", `cv-vestibule-canopy-trim cv-vestibule-canopy-trim--${suffix}`);
    trim.setAttribute("width", String(VESTIBULE_CANOPY_TOKENS.WIDTH_M + 0.06));
    trim.setAttribute("height", String(VESTIBULE_CANOPY_TOKENS.TRIM_HEIGHT_M));
    trim.setAttribute("depth", String(VESTIBULE_CANOPY_TOKENS.TRIM_DEPTH_M));
    trim.setAttribute("position", `0 ${yPos} 0`);
    trim.setAttribute("color", VR_HUD_COLORS.ACCENT_CEMPASUCHIL);
    trim.setAttribute("material", "shader: lambert; color: #e2e8f0");
    trim.setAttribute(
      "cv-procedural-surface",
      `kind: ${PROCEDURAL_TEXTURE_KIND.WOVEN_FAJA}; accentColor: ${preset.accentColor}; repeatCount: 3`,
    );
    canopyRoot.appendChild(trim);
  }

  for (const xOffset of [
    -VESTIBULE_CANOPY_TOKENS.SUSPENSION_ROD_X_M,
    VESTIBULE_CANOPY_TOKENS.SUSPENSION_ROD_X_M,
  ]) {
    const rod = document.createElement("a-cylinder");
    rod.setAttribute("class", "cv-vestibule-canopy-rod");
    rod.setAttribute("radius", String(VESTIBULE_CANOPY_TOKENS.SUSPENSION_ROD_RADIUS_M));
    rod.setAttribute("height", String(VESTIBULE_CANOPY_TOKENS.SUSPENSION_ROD_HEIGHT_M));
    rod.setAttribute("segments-radial", "8");
    rod.setAttribute(
      "position",
      `${xOffset} ${Number((trimY + VESTIBULE_CANOPY_TOKENS.SUSPENSION_ROD_HEIGHT_M / 2).toFixed(3))} 0`,
    );
    rod.setAttribute("color", preset.propPrimaryColor);
    rod.setAttribute("material", `shader: lambert; color: ${preset.propPrimaryColor}`);
    canopyRoot.appendChild(rod);
  }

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
