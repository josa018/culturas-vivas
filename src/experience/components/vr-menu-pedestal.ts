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
import type { RoomEnvironmentPreset } from "../room-environment-presets";
import { createCanvasTextPlane } from "./canvas-text";

export const VR_MENU_PEDESTAL_ACTIVATED_EVENT = "cv-vr-menu-activated";

export interface VrMenuPedestalComponentInstance {
  el: HTMLElement;
  clickHandler?: ((evt?: Event) => void) | null;
  hoverEnterHandler?: (() => void) | null;
  hoverLeaveHandler?: (() => void) | null;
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

function buildPedestalButtonMaterial(color: string): string {
  return `shader: lambert; color: ${color}; emissive: ${color}; emissiveIntensity: ${VR_HUD_COLORS.LAMBERT_EMISSIVE_INTENSITY}`;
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
      const onHoverEnter = () => {
        this.el.setAttribute(
          "material",
          buildPedestalButtonMaterial(VR_HUD_COLORS.BUTTON_HOVER_SURFACE),
        );
      };
      const onHoverLeave = () => {
        this.el.setAttribute(
          "material",
          buildPedestalButtonMaterial(VR_HUD_COLORS.BUTTON_SURFACE),
        );
      };
      this.clickHandler = onClick;
      this.hoverEnterHandler = onHoverEnter;
      this.hoverLeaveHandler = onHoverLeave;
      this.el.addEventListener("click", onClick);
      this.el.addEventListener("mouseenter", onHoverEnter);
      this.el.addEventListener("mouseleave", onHoverLeave);
    },

    remove: function (this: VrMenuPedestalComponentInstance) {
      if (this.clickHandler) {
        this.el.removeEventListener("click", this.clickHandler);
        this.clickHandler = null;
      }
      if (this.hoverEnterHandler) {
        this.el.removeEventListener("mouseenter", this.hoverEnterHandler);
        this.hoverEnterHandler = null;
      }
      if (this.hoverLeaveHandler) {
        this.el.removeEventListener("mouseleave", this.hoverLeaveHandler);
        this.hoverLeaveHandler = null;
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

/**
 * Composes a floating angled .clickable 3D "Ajustes" button anchored at VR gaze-chest height.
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
  // Keep button strictly opaque with emissive fill so transparent overlays never depth-cull and lighting never blacks it out
  button.setAttribute(
    "material",
    buildPedestalButtonMaterial(VR_HUD_COLORS.BUTTON_SURFACE),
  );

  const accentColor =
    roomId === RoomId.LOBBY
      ? VR_HUD_COLORS.ACCENT_CEMPASUCHIL
      : preset.accentColor;

  const topAccent = document.createElement("a-plane");
  topAccent.setAttribute("width", String(VR_MENU_PEDESTAL_TOKENS.BUTTON_WIDTH_M));
  topAccent.setAttribute("height", String(VR_MENU_PEDESTAL_TOKENS.TOP_ACCENT_HEIGHT_M));
  topAccent.setAttribute(
    "position",
    `0 ${Number((VR_MENU_PEDESTAL_TOKENS.BUTTON_HEIGHT_M / 2 - VR_MENU_PEDESTAL_TOKENS.TOP_ACCENT_HEIGHT_M / 2).toFixed(4))} ${Number((VR_MENU_PEDESTAL_TOKENS.BUTTON_DEPTH_M / 2 + 0.002).toFixed(4))}`,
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
    position: `0 -0.008 ${Number((VR_MENU_PEDESTAL_TOKENS.BUTTON_DEPTH_M / 2 + 0.005).toFixed(4))}`,
  });

  button.append(topAccent, label);
  consoleHolder.appendChild(button);
  root.appendChild(consoleHolder);
  return root;
}

if (typeof globalThis !== "undefined") {
  registerVrMenuPedestalComponent();
}
