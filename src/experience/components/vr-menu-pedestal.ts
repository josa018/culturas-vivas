import { ViewMode } from "../../navigation/types";
import {
  computeRingTransform,
  RoomId,
  type RingTransform,
} from "../../shared/room-catalog";
import { SfxId } from "../audio/audio-constants";
import { getSharedSfxPlayer } from "../audio/sfx-player";
import {
  VR_HUD_COLORS,
  VR_MENU_PEDESTAL_TOKENS,
} from "../constants";
import { computeAspectMatchedCanvasHeight } from "../hud-bar-slider";
import { PROCEDURAL_TEXTURE_KIND } from "../procedural-textures";
import type { RoomEnvironmentPreset } from "../room-environment-presets";
import { createContactShadowDecal } from "../shadow-baker";
import { createCanvasTextPlane } from "./canvas-text";

export const VR_MENU_PEDESTAL_ACTIVATED_EVENT = "cv-vr-menu-activated";

export interface VrMenuPedestalComponentInstance {
  el: HTMLElement;
  clickHandler?: ((evt?: Event) => void) | null;
  init: () => void;
  remove: () => void;
}

/**
 * Computes collision-free world placement for the physical VR menu pedestal:
 * straight ahead of initial +Z spawn in Lobby, or beside the 180 deg return portal in cultural rooms.
 */
export function resolveVrMenuPedestalPlacement(roomId: RoomId): RingTransform {
  const isLobby = roomId === RoomId.LOBBY;
  const angleDeg = isLobby
    ? VR_MENU_PEDESTAL_TOKENS.LOBBY_ANGLE_DEG
    : VR_MENU_PEDESTAL_TOKENS.CULTURE_ANGLE_DEG;
  const radiusM = isLobby
    ? VR_MENU_PEDESTAL_TOKENS.LOBBY_RADIUS_M
    : VR_MENU_PEDESTAL_TOKENS.CULTURE_RADIUS_M;
  return computeRingTransform(angleDeg, radiusM, 0);
}

/**
 * Synchronizes physical VR menu pedestal visibility and .clickable gating with active viewMode.
 */
export function setVrMenuPedestalViewMode(
  rootEl: ParentNode | null | undefined,
  viewMode: string,
): void {
  if (!rootEl || typeof rootEl.querySelector !== "function") {
    return;
  }
  const pedestalEl = rootEl.querySelector(
    `#${VR_MENU_PEDESTAL_TOKENS.CONTAINER_ID}`,
  ) as HTMLElement | null;
  const buttonEl = rootEl.querySelector(
    `#${VR_MENU_PEDESTAL_TOKENS.BUTTON_ID}`,
  ) as HTMLElement | null;
  const isVr = viewMode === ViewMode.VR;

  if (pedestalEl) {
    pedestalEl.setAttribute("visible", isVr ? "true" : "false");
    const obj3D = (pedestalEl as unknown as { object3D?: { visible?: boolean } })
      .object3D;
    if (obj3D) {
      obj3D.visible = isVr;
    }
  }
  if (buttonEl) {
    buttonEl.setAttribute(
      "class",
      isVr ? "cv-vr-menu-pedestal-btn clickable" : "cv-vr-menu-pedestal-btn",
    );
  }
}

export function createVrMenuPedestalComponentDefinition() {
  return {
    init: function (this: VrMenuPedestalComponentInstance) {
      const onClick = (evt?: Event) => {
        evt?.stopPropagation?.();
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
        const event =
          typeof CustomEvent !== "undefined"
            ? new CustomEvent(VR_MENU_PEDESTAL_ACTIVATED_EVENT, { bubbles: true })
            : ({
                type: VR_MENU_PEDESTAL_ACTIVATED_EVENT,
                bubbles: true,
              } as unknown as Event);
        this.el.dispatchEvent(event);
      };
      this.clickHandler = onClick;
      this.el.addEventListener("click", onClick);
    },

    remove: function (this: VrMenuPedestalComponentInstance) {
      if (this.clickHandler) {
        this.el.removeEventListener("click", this.clickHandler);
        this.clickHandler = null;
      }
    },
  };
}

export function registerVrMenuPedestalComponent(): void {
  const globalAframe = (
    globalThis as unknown as {
      AFRAME?: {
        components?: Record<string, unknown>;
        registerComponent: (name: string, def: unknown) => void;
      };
    }
  ).AFRAME;
  if (
    globalAframe &&
    typeof globalAframe.registerComponent === "function" &&
    !globalAframe.components?.["cv-vr-menu-pedestal"]
  ) {
    globalAframe.registerComponent(
      "cv-vr-menu-pedestal",
      createVrMenuPedestalComponentDefinition(),
    );
  }
}

function createPedestalBlock(opts: {
  className: string;
  width: number;
  height: number;
  depth: number;
  yCenter: number;
  zCenter?: number;
  color: string;
  textureKind: string;
  accentColor: string;
}): HTMLElement {
  const box = document.createElement("a-box");
  box.setAttribute("class", opts.className);
  box.setAttribute("width", String(opts.width));
  box.setAttribute("height", String(opts.height));
  box.setAttribute("depth", String(opts.depth));
  box.setAttribute(
    "position",
    `0 ${Number(opts.yCenter.toFixed(3))} ${Number((opts.zCenter ?? 0).toFixed(3))}`,
  );
  box.setAttribute("color", opts.color);
  box.setAttribute("material", "shader: lambert; color: #e2e8f0");
  box.setAttribute("shadow", "cast: true; receive: true");
  box.setAttribute(
    "cv-procedural-surface",
    `kind: ${opts.textureKind}; accentColor: ${opts.accentColor}; repeatCount: 2`,
  );
  return box;
}

/**
 * Composes a grounded physical VR menu pedestal with an angled .clickable 3D button.
 */
export function createVrMenuPedestalEntity(
  roomId: RoomId,
  preset: RoomEnvironmentPreset,
  viewMode: string = ViewMode.VR,
): HTMLElement {
  const placement = resolveVrMenuPedestalPlacement(roomId);
  const isVr = viewMode === ViewMode.VR;

  const root = document.createElement("a-entity");
  root.setAttribute("id", VR_MENU_PEDESTAL_TOKENS.CONTAINER_ID);
  root.setAttribute("class", "cv-vr-menu-pedestal");
  root.setAttribute(
    "position",
    `${placement.position.x} ${placement.position.y} ${placement.position.z}`,
  );
  root.setAttribute(
    "rotation",
    `${placement.rotation.x} ${placement.rotation.y} ${placement.rotation.z}`,
  );
  root.setAttribute("visible", isVr ? "true" : "false");

  const baseH = VR_MENU_PEDESTAL_TOKENS.BASE_HEIGHT_M;
  const shaftH = VR_MENU_PEDESTAL_TOKENS.SHAFT_HEIGHT_M;
  const capH = VR_MENU_PEDESTAL_TOKENS.CAP_HEIGHT_M;

  const base = createPedestalBlock({
    className: "cv-vr-menu-pedestal-base",
    width: VR_MENU_PEDESTAL_TOKENS.BASE_WIDTH_M,
    height: baseH,
    depth: VR_MENU_PEDESTAL_TOKENS.BASE_DEPTH_M,
    yCenter: baseH / 2,
    color: preset.floorColor,
    textureKind: preset.floorTexture,
    accentColor: preset.accentColor,
  });

  const shaft = createPedestalBlock({
    className: "cv-vr-menu-pedestal-shaft",
    width: VR_MENU_PEDESTAL_TOKENS.SHAFT_WIDTH_M,
    height: shaftH,
    depth: VR_MENU_PEDESTAL_TOKENS.SHAFT_DEPTH_M,
    yCenter: baseH + shaftH / 2,
    color: preset.columnColor,
    textureKind: preset.columnTexture,
    accentColor: preset.accentColor,
  });

  const cap = createPedestalBlock({
    className: "cv-vr-menu-pedestal-cap",
    width: VR_MENU_PEDESTAL_TOKENS.CAP_WIDTH_M,
    height: capH,
    depth: VR_MENU_PEDESTAL_TOKENS.CAP_DEPTH_M,
    yCenter: baseH + shaftH + capH / 2,
    color: preset.accentColor,
    textureKind: PROCEDURAL_TEXTURE_KIND.WOVEN_FAJA,
    accentColor: preset.accentColor,
  });

  const capTopY = baseH + shaftH + capH;

  // Support neck resting directly on the cap so the tilted console button sits above it without clipping
  const riser = createPedestalBlock({
    className: "cv-vr-menu-pedestal-riser",
    width: VR_MENU_PEDESTAL_TOKENS.RISER_WIDTH_M,
    height: VR_MENU_PEDESTAL_TOKENS.RISER_HEIGHT_M,
    depth: VR_MENU_PEDESTAL_TOKENS.RISER_DEPTH_M,
    yCenter: capTopY + VR_MENU_PEDESTAL_TOKENS.RISER_HEIGHT_M / 2,
    zCenter: VR_MENU_PEDESTAL_TOKENS.RISER_Z_M,
    color: preset.columnColor,
    textureKind: preset.columnTexture,
    accentColor: preset.accentColor,
  });

  const consoleHolder = document.createElement("a-entity");
  consoleHolder.setAttribute("class", "cv-vr-menu-pedestal-console");
  consoleHolder.setAttribute(
    "position",
    `0 ${VR_MENU_PEDESTAL_TOKENS.CONSOLE_Y_M} ${VR_MENU_PEDESTAL_TOKENS.CONSOLE_Z_M}`,
  );
  consoleHolder.setAttribute(
    "rotation",
    `${VR_MENU_PEDESTAL_TOKENS.CONSOLE_TILT_X_DEG} 0 0`,
  );

  const button = document.createElement("a-entity");
  button.setAttribute("id", VR_MENU_PEDESTAL_TOKENS.BUTTON_ID);
  button.setAttribute(
    "class",
    isVr ? "cv-vr-menu-pedestal-btn clickable" : "cv-vr-menu-pedestal-btn",
  );
  button.setAttribute("cv-vr-menu-pedestal", "");
  button.setAttribute("cv-interactive-feedback", "");
  button.setAttribute("data-action", "open-vr-menu");
  button.setAttribute(
    "geometry",
    `primitive: box; width: ${VR_MENU_PEDESTAL_TOKENS.BUTTON_WIDTH_M}; height: ${VR_MENU_PEDESTAL_TOKENS.BUTTON_HEIGHT_M}; depth: ${VR_MENU_PEDESTAL_TOKENS.BUTTON_DEPTH_M}`,
  );
  button.setAttribute(
    "material",
    `shader: lambert; color: ${VR_HUD_COLORS.BUTTON_SURFACE}; opacity: 0.98`,
  );

  const accentColor =
    roomId === RoomId.LOBBY
      ? VR_HUD_COLORS.ACCENT_CEMPASUCHIL
      : preset.accentColor;

  const topAccent = document.createElement("a-plane");
  topAccent.setAttribute("width", String(VR_MENU_PEDESTAL_TOKENS.BUTTON_WIDTH_M));
  topAccent.setAttribute("height", "0.018");
  topAccent.setAttribute(
    "position",
    `0 ${Number((VR_MENU_PEDESTAL_TOKENS.BUTTON_HEIGHT_M / 2 - 0.009).toFixed(4))} ${VR_MENU_PEDESTAL_TOKENS.BUTTON_DEPTH_M / 2 + 0.004}`,
  );
  topAccent.setAttribute("color", accentColor);
  topAccent.setAttribute("material", "shader: flat");

  const labelCanvasHeight = computeAspectMatchedCanvasHeight(
    VR_MENU_PEDESTAL_TOKENS.LABEL_WIDTH_M,
    VR_MENU_PEDESTAL_TOKENS.LABEL_HEIGHT_M,
    VR_MENU_PEDESTAL_TOKENS.LABEL_CANVAS_WIDTH,
    128,
  );
  const label = createCanvasTextPlane({
    value: VR_MENU_PEDESTAL_TOKENS.LABEL_TEXT,
    align: "center",
    baseline: "middle",
    color: VR_HUD_COLORS.TEXT_BONE,
    width: VR_MENU_PEDESTAL_TOKENS.LABEL_WIDTH_M,
    height: VR_MENU_PEDESTAL_TOKENS.LABEL_HEIGHT_M,
    fontSizePx: VR_MENU_PEDESTAL_TOKENS.LABEL_FONT_PX,
    fontWeight: "700",
    canvasWidth: VR_MENU_PEDESTAL_TOKENS.LABEL_CANVAS_WIDTH,
    canvasHeight: labelCanvasHeight,
    paddingX: 16,
    paddingY: 10,
    maxLines: 1,
    position: `0 0 ${VR_MENU_PEDESTAL_TOKENS.BUTTON_DEPTH_M / 2 + 0.006}`,
  });

  button.append(topAccent, label);
  consoleHolder.appendChild(button);

  const shadow = createContactShadowDecal({
    width: 0.72,
    depth: 0.62,
    yOffset: 0.02,
  });

  root.append(base, shaft, cap, riser, consoleHolder, shadow);
  return root;
}

if (typeof globalThis !== "undefined") {
  registerVrMenuPedestalComponent();
}
