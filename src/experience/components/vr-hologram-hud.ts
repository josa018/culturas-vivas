import {
  DEFAULT_ROOM_ID,
  InspectionState,
  PERFORMANCE_MODE,
  PLAYER_RIG_TOKENS,
  RETICLE_SLIDER_TOKENS,
  VR_HUD_ANIMATION_DURATION_MS,
  VR_HUD_COLORS,
  VR_HUD_DICTIONARY,
  VR_HUD_DISMISS_BUFFER_MS,
  VR_HUD_ELEMENT_IDS,
  VR_HUD_FOCAL_DISTANCE_M,
  VR_HUD_FOCAL_ELEVATION_OFFSET_M,
  VR_HUD_GEOMETRY,
  VR_HUD_HIDDEN_SCALE,
  VR_HUD_TYPOGRAPHY,
  VR_HUD_VISIBLE_SCALE,
  type Vector3D,
} from "../constants";
import {
  createCanvasTextureFromDrawer,
  renderFajaBorderPattern,
  renderHudIconGlyph,
  type HudIconId,
  type ProceduralHudTexture,
} from "../faja-pattern-renderer";
import {
  computeAspectMatchedCanvasHeight,
  computeSteppedBarState,
  stepSteppedRangeValue,
  type SteppedBarRangeConfig,
} from "../hud-bar-slider";
import { RoomId } from "../types";
import { createCanvasTextPlane, setCanvasTextElement } from "./canvas-text";
import { getSharedInspectionController } from "./inspectable";
import {
  AudioPreferencesStore,
  getSharedAudioPreferencesStore,
} from "../audio/audio-preferences-store";
import { AudioEngine, getSharedAudioEngine } from "../audio/audio-engine";
import { AUDIO_TOKENS, SfxId } from "../audio/audio-constants";
import { getSharedSfxPlayer } from "../audio/sfx-player";
import {
  ReticlePreferencesStore,
  getSharedReticlePreferencesStore,
} from "../reticle-preferences-store";
import {
  PerformancePreferencesStore,
  getSharedPerformancePreferencesStore,
} from "../performance-preferences-store";

export const VR_HUD_RETURN_LOBBY_EVENT = "cv-vr-hud-return-lobby";
export const VR_HUD_DISMISS_EVENT = "cv-vr-hud-dismiss";
export const VR_HUD_SOUND_TOGGLE_EVENT = "cv-vr-hud-sound-toggle";
export const VR_HUD_VOLUME_CHANGE_EVENT = "cv-vr-hud-volume-change";
export const VR_HUD_RETICLE_PREFS_EVENT = "cv-vr-hud-reticle-prefs";
export const VR_HUD_PERFORMANCE_TOGGLE_EVENT = "cv-vr-hud-performance-toggle";

export type VrHudTab = "AUDIO" | "RETICLE";

const AUDIO_SLIDER_RANGE: SteppedBarRangeConfig = {
  min: AUDIO_TOKENS.VOLUME_MIN,
  max: AUDIO_TOKENS.VOLUME_MAX,
  step: VR_HUD_GEOMETRY.VOLUME_BAR_STEP,
  count: VR_HUD_GEOMETRY.SLIDER_BAR_COUNT,
  decimals: 2,
};

const RETICLE_FUSE_RANGE: SteppedBarRangeConfig = {
  min: RETICLE_SLIDER_TOKENS.FUSE_MIN_MS,
  max: RETICLE_SLIDER_TOKENS.FUSE_MAX_MS,
  step: RETICLE_SLIDER_TOKENS.FUSE_STEP_MS,
  count: RETICLE_SLIDER_TOKENS.BAR_COUNT,
  decimals: 0,
};

const RETICLE_SIZE_RANGE: SteppedBarRangeConfig = {
  min: RETICLE_SLIDER_TOKENS.SIZE_MIN_MULTIPLIER,
  max: RETICLE_SLIDER_TOKENS.SIZE_MAX_MULTIPLIER,
  step: RETICLE_SLIDER_TOKENS.SIZE_STEP_MULTIPLIER,
  count: RETICLE_SLIDER_TOKENS.BAR_COUNT,
  decimals: 2,
};

export interface VrHudActionCallbacks {
  readonly onDismiss?: () => void;
  readonly onToggleSound?: () => void;
  readonly onTogglePerformance?: () => void;
}

export interface VrHologramHudDeps {
  readonly audioPreferencesStore?: AudioPreferencesStore;
  readonly audioEngine?: Pick<AudioEngine, "unlockFromUserGesture">;
  readonly reticlePreferencesStore?: ReticlePreferencesStore;
  readonly performancePreferencesStore?: PerformancePreferencesStore;
}

export interface VrHudCameraPose {
  readonly position: Vector3D;
  readonly yawRad: number;
}

export interface VrHudWorldTransform {
  readonly position: Vector3D;
  readonly rotationDeg: Vector3D;
}

export interface VrHologramHudEntity extends HTMLElement {
  object3D?: {
    visible?: boolean;
    position?: { x: number; y: number; z: number };
    rotation?: { x: number; y: number; z: number };
  };
  sceneEl?: HTMLElement;
}

export interface VrHologramHudComponentInstance {
  el: VrHologramHudEntity;
  data?: {
    enabled?: boolean;
    roomId?: string;
  };
  isOpen: boolean;
  enabled: boolean;
  activeRoomId: RoomId;
  callbacks: VrHudActionCallbacks;
  roomChipEl: HTMLElement | null;
  soundBtnEl?: HTMLElement | null;
  perfBtnEl?: HTMLElement | null;
  activeTab?: VrHudTab;
  isConfirmingPerformance?: boolean;
  audioGroupEl?: HTMLElement | null;
  reticleGroupEl?: HTMLElement | null;
  perfConfirmGroupEl?: HTMLElement | null;
  perfConfirmTitleEl?: HTMLElement | null;
  tabTrackDividerEl?: HTMLElement | null;
  audioTabBtnEl?: HTMLElement | null;
  reticleTabBtnEl?: HTMLElement | null;
  hudEpoch?: number;
  dismissTimer?: ReturnType<typeof setTimeout> | null;
  hudOutCompleteHandler?: (() => void) | null;
  interactiveEls?: HTMLElement[];
  chromeInteractiveEls?: HTMLElement[];
  tabInteractiveEls?: HTMLElement[];
  audioInteractiveEls?: HTMLElement[];
  reticleInteractiveEls?: HTMLElement[];
  confirmInteractiveEls?: HTMLElement[];
  sharedInteractiveEls?: HTMLElement[];
  ownedTextures?: ProceduralHudTexture[];
  lastTransform?: VrHudWorldTransform | null;
  unsubscribeInspection?: (() => void) | null;
  unsubscribeAudioPrefs?: (() => void) | null;
  unsubscribeReticlePrefs?: (() => void) | null;
  unsubscribePerfPrefs?: (() => void) | null;
  init: () => void;
  setCallbacks: (callbacks: VrHudActionCallbacks) => void;
  setEnabled: (enabled: boolean) => void;
  setRoomTitle: (roomId: RoomId) => void;
  setSoundEnabled?: (enabled: boolean) => void;
  setPerformanceModeEnabled?: (enabled: boolean) => void;
  summon: (pose?: VrHudCameraPose) => void;
  dismiss: () => void;
  remove: () => void;
}

function setElementClickable(el: HTMLElement, enabled: boolean): void {
  const current = el.getAttribute("class") ?? "";
  const filtered = current
    .split(/\s+/)
    .filter((cls) => cls.length > 0 && cls !== "clickable");
  if (enabled) {
    filtered.push("clickable");
  }
  el.setAttribute("class", filtered.join(" "));
}

function setHudInteractiveClickable(
  instance: VrHologramHudComponentInstance,
  enabled: boolean,
): void {
  const activeTab: VrHudTab = instance.activeTab ?? "AUDIO";
  const confirming = Boolean(instance.isConfirmingPerformance);

  const chrome =
    instance.chromeInteractiveEls ??
    instance.sharedInteractiveEls ??
    instance.interactiveEls ??
    [];
  for (const el of chrome) {
    setElementClickable(el, enabled);
  }
  for (const el of instance.tabInteractiveEls ?? []) {
    setElementClickable(el, enabled && !confirming);
  }
  for (const el of instance.audioInteractiveEls ?? []) {
    setElementClickable(el, enabled && !confirming && activeTab === "AUDIO");
  }
  for (const el of instance.reticleInteractiveEls ?? []) {
    setElementClickable(el, enabled && !confirming && activeTab === "RETICLE");
  }
  for (const el of instance.confirmInteractiveEls ?? []) {
    setElementClickable(el, enabled && confirming);
  }
}

function clearPendingHudDismiss(
  instance: VrHologramHudComponentInstance,
): void {
  if (instance.dismissTimer !== null && instance.dismissTimer !== undefined) {
    clearTimeout(instance.dismissTimer);
    instance.dismissTimer = null;
  }
  if (instance.hudOutCompleteHandler) {
    instance.el.removeEventListener?.(
      "animationcomplete__hud_out",
      instance.hudOutCompleteHandler,
    );
    instance.hudOutCompleteHandler = null;
  }
}

export interface CurvedHudStripTransform {
  readonly radius: number;
  readonly thetaStart: number;
  readonly thetaLength: number;
  readonly centerZ: number;
}

/**
 * Computes cylindrical arc parameters inset radially inside the curved HUD backdrop.
 */
export function computeCurvedHudStripTransform(
  radiusM: number,
  radialInsetM: number,
  thetaLengthDeg: number,
  thetaOffsetDeg: number = 0,
): CurvedHudStripTransform {
  return {
    radius: Number((radiusM - radialInsetM).toFixed(4)),
    thetaStart: Number((180 - thetaLengthDeg / 2 + thetaOffsetDeg).toFixed(4)),
    thetaLength: Number(thetaLengthDeg.toFixed(4)),
    centerZ: Number(radiusM.toFixed(4)),
  };
}

export interface CurvedHudElementTransform {
  readonly position: string;
  readonly rotation: string;
}

/**
 * Places a HUD element along a concentric cylindrical arc strictly in front of the curved backdrop.
 */
export function computeCurvedHudElementTransform(
  arcOffsetX: number,
  yPos: number,
  clearanceM: number = VR_HUD_GEOMETRY.UI_RADIAL_CLEARANCE_M,
): CurvedHudElementTransform {
  const backdropRadius = VR_HUD_GEOMETRY.CURVED_RADIUS_M;
  const uiRadius = backdropRadius - clearanceM;
  const thetaRad = uiRadius > 0 ? arcOffsetX / uiRadius : 0;
  const x = Number((uiRadius * Math.sin(thetaRad)).toFixed(4));
  const y = Number(yPos.toFixed(4));
  const z = Number((backdropRadius - uiRadius * Math.cos(thetaRad)).toFixed(4));
  const yawDeg = Number(((-thetaRad * 180) / Math.PI).toFixed(3));
  return {
    position: `${x} ${y} ${z}`,
    rotation: `0 ${yawDeg} 0`,
  };
}

/**
 * Computes world-space position and Y-rotation for the HUD panel
 * placed at focal distance ahead of the camera along its gaze azimuth.
 */
export function calculateHudWorldTransform(
  pose: VrHudCameraPose,
): VrHudWorldTransform {
  const forwardX = -Math.sin(pose.yawRad);
  const forwardZ = -Math.cos(pose.yawRad);

  const posX = Number(
    (pose.position.x + forwardX * VR_HUD_FOCAL_DISTANCE_M).toFixed(4),
  );
  const posY = Number(
    (pose.position.y + VR_HUD_FOCAL_ELEVATION_OFFSET_M).toFixed(4),
  );
  const posZ = Number(
    (pose.position.z + forwardZ * VR_HUD_FOCAL_DISTANCE_M).toFixed(4),
  );

  const yawDeg = Number(((pose.yawRad * 180) / Math.PI).toFixed(3));

  return {
    position: { x: posX, y: posY, z: posZ },
    rotationDeg: { x: 0, y: yawDeg, z: 0 },
  };
}

function readAncestorYawRad(cameraEl: Element, sceneEl: HTMLElement): number {
  let totalRad = 0;
  let ancestor = cameraEl.parentElement;
  while (ancestor && ancestor !== sceneEl) {
    const parentRot = (
      ancestor as unknown as {
        object3D?: { rotation?: { y?: number } };
      }
    ).object3D?.rotation;
    if (parentRot && typeof parentRot.y === "number") {
      totalRad += parentRot.y;
    } else {
      const rotAttr = ancestor.getAttribute("rotation");
      if (typeof rotAttr === "string") {
        const parts = rotAttr.trim().split(/\s+/).map(Number);
        if (Number.isFinite(parts[1])) {
          totalRad += (parts[1] * Math.PI) / 180;
        }
      }
    }
    ancestor = ancestor.parentElement;
  }
  return totalRad;
}

interface Vector3Scratch {
  x: number;
  y: number;
  z: number;
  set: (x: number, y: number, z: number) => Vector3Scratch;
  setFromMatrixPosition: (matrix: { elements?: ArrayLike<number> }) => Vector3Scratch;
  normalize: () => Vector3Scratch;
  negate: () => Vector3Scratch;
}

interface PoseReadableCamera {
  getWorldPosition?: (out: Vector3Scratch) => unknown;
  getWorldDirection?: (out: Vector3Scratch) => unknown;
}

function createScratchVector3(): Vector3Scratch {
  const GlobalThree = (
    globalThis as unknown as {
      THREE?: { Vector3?: new () => Vector3Scratch };
    }
  ).THREE;
  if (GlobalThree?.Vector3) {
    return new GlobalThree.Vector3();
  }
  const vec: Vector3Scratch = {
    x: 0,
    y: 0,
    z: 0,
    set(x: number, y: number, z: number) {
      this.x = x;
      this.y = y;
      this.z = z;
      return this;
    },
    setFromMatrixPosition(matrix: { elements?: ArrayLike<number> }) {
      const e = matrix?.elements;
      if (e && e.length >= 15) {
        this.x = e[12];
        this.y = e[13];
        this.z = e[14];
      }
      return this;
    },
    normalize() {
      const len = Math.hypot(this.x, this.y, this.z);
      if (len > 0) {
        this.x /= len;
        this.y /= len;
        this.z /= len;
      }
      return this;
    },
    negate() {
      this.x = -this.x;
      this.y = -this.y;
      this.z = -this.z;
      return this;
    },
  };
  return vec;
}

function readPoseFromThreeCamera(
  cam: PoseReadableCamera | null | undefined,
): VrHudCameraPose | null {
  if (
    !cam ||
    typeof cam.getWorldPosition !== "function" ||
    typeof cam.getWorldDirection !== "function"
  ) {
    return null;
  }
  const pos = createScratchVector3();
  const forward = createScratchVector3();
  cam.getWorldPosition(pos);
  cam.getWorldDirection(forward);
  if (
    !Number.isFinite(pos.x) ||
    !Number.isFinite(pos.y) ||
    !Number.isFinite(pos.z) ||
    !Number.isFinite(forward.x) ||
    !Number.isFinite(forward.z)
  ) {
    return null;
  }
  return {
    position: { x: pos.x, y: pos.y, z: pos.z },
    yawRad: Math.atan2(-forward.x, -forward.z),
  };
}

/**
 * Extracts world position and yaw (radians) from the active scene camera.
 */
export function readCameraPoseFromScene(
  sceneEl: HTMLElement | null | undefined,
): VrHudCameraPose {
  const fallback: VrHudCameraPose = {
    position: { x: 0, y: PLAYER_RIG_TOKENS.EYE_HEIGHT_M, z: 0 },
    yawRad: 0,
  };
  if (!sceneEl) {
    return fallback;
  }

  const xrManager = (
    sceneEl as unknown as {
      renderer?: {
        xr?: {
          isPresenting?: boolean;
          getCamera?: () => PoseReadableCamera | null | undefined;
        };
      };
      camera?: PoseReadableCamera | null | undefined;
    }
  ).renderer?.xr;

  if (xrManager?.isPresenting) {
    const xrPose =
      readPoseFromThreeCamera(xrManager.getCamera?.()) ??
      readPoseFromThreeCamera(
        (sceneEl as unknown as { camera?: PoseReadableCamera }).camera,
      );
    if (xrPose) {
      return xrPose;
    }
  }

  const sceneCameraPose = readPoseFromThreeCamera(
    (sceneEl as unknown as { camera?: PoseReadableCamera }).camera,
  );
  if (sceneCameraPose) {
    return sceneCameraPose;
  }

  const cameraEl =
    sceneEl.querySelector("a-camera") || sceneEl.querySelector("[camera]");
  if (!cameraEl) {
    return fallback;
  }

  const obj3D = (
    cameraEl as unknown as {
      object3D?: {
        position?: { x: number; y: number; z: number };
        rotation?: { y: number };
        getWorldPosition?: (out: Vector3Scratch) => unknown;
      };
    }
  ).object3D;

  const localYawRad = typeof obj3D?.rotation?.y === "number" ? obj3D.rotation.y : 0;
  const yawRad = localYawRad + readAncestorYawRad(cameraEl, sceneEl);

  if (obj3D && typeof obj3D.getWorldPosition === "function") {
    const worldPos = createScratchVector3();
    obj3D.getWorldPosition(worldPos);
    return {
      position: { x: worldPos.x, y: worldPos.y, z: worldPos.z },
      yawRad,
    };
  }

  const pos = obj3D?.position;
  if (!pos) {
    return { position: fallback.position, yawRad };
  }

  let worldX = typeof pos.x === "number" ? pos.x : 0;
  let worldY = typeof pos.y === "number" ? pos.y : 0;
  let worldZ = typeof pos.z === "number" ? pos.z : 0;
  let ancestor = cameraEl.parentElement;
  while (ancestor && ancestor !== sceneEl) {
    const parentPos = (
      ancestor as unknown as {
        object3D?: { position?: { x?: number; y?: number; z?: number } };
      }
    ).object3D?.position;
    if (parentPos) {
      worldX += typeof parentPos.x === "number" ? parentPos.x : 0;
      worldY += typeof parentPos.y === "number" ? parentPos.y : 0;
      worldZ += typeof parentPos.z === "number" ? parentPos.z : 0;
    } else {
      const posAttr = ancestor.getAttribute("position");
      if (typeof posAttr === "string") {
        const parts = posAttr.trim().split(/\s+/).map(Number);
        worldX += Number.isFinite(parts[0]) ? parts[0] : 0;
        worldY += Number.isFinite(parts[1]) ? parts[1] : 0;
        worldZ += Number.isFinite(parts[2]) ? parts[2] : 0;
      }
    }
    ancestor = ancestor.parentElement;
  }

  return {
    position: { x: worldX, y: worldY, z: worldZ },
    yawRad,
  };
}

function bindProceduralTexture(
  plane: HTMLElement,
  texture: ProceduralHudTexture | null,
  ownedTextures: ProceduralHudTexture[],
): void {
  if (!texture) {
    return;
  }
  ownedTextures.push(texture);
  const attach = () => {
    const obj3D = (
      plane as unknown as {
        object3D?: {
          traverse?: (cb: (node: unknown) => void) => void;
        };
      }
    ).object3D;
    obj3D?.traverse?.((node: unknown) => {
      const mat = (
        node as {
          material?: { map?: unknown; transparent?: boolean; needsUpdate?: boolean };
        }
      )?.material;
      if (mat) {
        mat.map = texture;
        mat.transparent = true;
        mat.needsUpdate = true;
      }
    });
  };
  attach();
  plane.addEventListener?.("object3dset", attach);
}

function createAspectMatchedTextPlane(options: {
  id?: string;
  value: string;
  color: string;
  width: number;
  height: number;
  fontSizePx: number;
  canvasWidth: number;
  fontWeight?: string;
  align?: "left" | "center" | "right";
  maxLines?: number;
  position?: string;
  paddingX?: number;
  paddingY?: number;
}): HTMLElement {
  const canvasHeight = computeAspectMatchedCanvasHeight(
    options.width,
    options.height,
    options.canvasWidth,
    128,
  );
  return createCanvasTextPlane({
    id: options.id,
    value: options.value,
    align: options.align ?? "center",
    baseline: "middle",
    color: options.color,
    width: options.width,
    height: options.height,
    fontSizePx: options.fontSizePx,
    fontWeight: options.fontWeight ?? "600",
    canvasWidth: options.canvasWidth,
    canvasHeight,
    paddingX: options.paddingX ?? 16,
    paddingY: options.paddingY ?? 10,
    maxLines: options.maxLines ?? 1,
    position: options.position,
  });
}

function buildOpaqueSurfaceMaterial(
  shader: "flat" | "lambert",
  color: string,
): string {
  if (shader === "flat") {
    return `shader: flat; color: ${color}`;
  }
  return `shader: lambert; color: ${color}; emissive: ${color}; emissiveIntensity: ${VR_HUD_COLORS.LAMBERT_EMISSIVE_INTENSITY}`;
}

function syncHudSurfaceMaterial(el: HTMLElement): void {
  const shader =
    el.getAttribute("data-surface-shader") === "flat" ? "flat" : "lambert";
  const baseColor =
    el.getAttribute("data-surface-color") ?? VR_HUD_COLORS.BUTTON_SURFACE;
  const hoverColor = el.getAttribute("data-hover-color") ?? baseColor;
  const isHovered = el.getAttribute("data-hovered") === "true";
  el.setAttribute(
    "material",
    buildOpaqueSurfaceMaterial(shader, isHovered ? hoverColor : baseColor),
  );
}

function setHudSurfaceColors(
  el: HTMLElement,
  options: {
    readonly shader: "flat" | "lambert";
    readonly color: string;
    readonly hoverColor: string;
  },
): void {
  el.setAttribute("data-surface-shader", options.shader);
  el.setAttribute("data-surface-color", options.color);
  el.setAttribute("data-hover-color", options.hoverColor);
  syncHudSurfaceMaterial(el);
}

function bindHudHoverHighlight(el: HTMLElement): void {
  if (el.getAttribute("data-hover-bound") === "true") {
    return;
  }
  el.setAttribute("data-hover-bound", "true");
  el.setAttribute("data-hovered", "false");
  el.addEventListener?.("mouseenter", () => {
    el.setAttribute("data-hovered", "true");
    syncHudSurfaceMaterial(el);
  });
  el.addEventListener?.("mouseleave", () => {
    el.setAttribute("data-hovered", "false");
    syncHudSurfaceMaterial(el);
  });
}

function createHudButtonEntity(options: {
  id: string;
  action: string;
  label: string;
  iconId?: HudIconId;
  position: string;
  rotation?: string;
  backgroundColor: string;
  hoverColor?: string;
  borderColor: string;
  ownedTextures: ProceduralHudTexture[];
  width?: number;
  height?: number;
  labelWidth?: number;
  labelHeight?: number;
  labelFontSizePx?: number;
  labelCanvasWidth?: number;
}): HTMLElement {
  const width = options.width ?? VR_HUD_GEOMETRY.BUTTON_WIDTH_M;
  const height = options.height ?? VR_HUD_GEOMETRY.BUTTON_HEIGHT_M;
  const labelWidth =
    options.labelWidth ?? VR_HUD_TYPOGRAPHY.PRIMARY_BTN_LABEL_WIDTH_M;
  const labelHeight =
    options.labelHeight ?? VR_HUD_TYPOGRAPHY.PRIMARY_BTN_LABEL_HEIGHT_M;
  const labelFontSizePx =
    options.labelFontSizePx ?? VR_HUD_TYPOGRAPHY.PRIMARY_BTN_FONT_PX;
  const labelCanvasWidth =
    options.labelCanvasWidth ?? VR_HUD_TYPOGRAPHY.PRIMARY_BTN_CANVAS_WIDTH;
  const depth = VR_HUD_GEOMETRY.BUTTON_DEPTH_M;

  const btn = document.createElement("a-entity");
  btn.setAttribute("id", options.id);
  btn.setAttribute("class", "cv-hud-control");
  btn.setAttribute("cv-interactive-feedback", "");
  btn.setAttribute("data-action", options.action);
  btn.setAttribute("position", options.position);
  if (options.rotation) {
    btn.setAttribute("rotation", options.rotation);
  }
  btn.setAttribute(
    "geometry",
    `primitive: box; width: ${width}; height: ${height}; depth: ${depth}`,
  );
  // Keep button strictly opaque with emissive fill so transparent text planes never depth-cull
  setHudSurfaceColors(btn, {
    shader: "lambert",
    color: options.backgroundColor,
    hoverColor: options.hoverColor ?? VR_HUD_COLORS.BUTTON_HOVER_SURFACE,
  });
  bindHudHoverHighlight(btn);

  const accentBar = document.createElement("a-plane");
  accentBar.setAttribute("class", "cv-hud-btn-accent");
  accentBar.setAttribute("width", String(width));
  accentBar.setAttribute("height", "0.014");
  accentBar.setAttribute(
    "position",
    `0 ${Number((height / 2 - 0.007).toFixed(4))} ${depth / 2 + 0.004}`,
  );
  accentBar.setAttribute("color", options.borderColor);
  accentBar.setAttribute("material", "shader: flat");

  if (options.iconId) {
    const iconSize = Number((height * 0.54).toFixed(3));
    const iconEl = document.createElement("a-plane");
    iconEl.setAttribute("class", "cv-hud-btn-icon");
    iconEl.setAttribute("width", String(iconSize));
    iconEl.setAttribute("height", String(iconSize));
    iconEl.setAttribute(
      "position",
      `${Number((-width / 2 + iconSize * 1.1).toFixed(4))} 0 ${depth / 2 + 0.006}`,
    );
    iconEl.setAttribute(
      "material",
      `shader: flat; transparent: true; color: ${options.borderColor}`,
    );
    const iconTex = createCanvasTextureFromDrawer(96, 96, (ctx) =>
      renderHudIconGlyph(ctx, options.iconId!, options.borderColor, 96),
    );
    bindProceduralTexture(iconEl, iconTex, options.ownedTextures);

    const labelEl = createAspectMatchedTextPlane({
      value: options.label,
      color: VR_HUD_COLORS.TEXT_BONE,
      width: labelWidth,
      height: labelHeight,
      fontSizePx: labelFontSizePx,
      fontWeight: "600",
      canvasWidth: labelCanvasWidth,
      position: `${Number((iconSize * 0.45).toFixed(4))} 0 ${depth / 2 + 0.009}`,
    });

    btn.append(accentBar, iconEl, labelEl);
  } else {
    const labelEl = createAspectMatchedTextPlane({
      value: options.label,
      color: VR_HUD_COLORS.TEXT_BONE,
      width: labelWidth,
      height: labelHeight,
      fontSizePx: labelFontSizePx,
      fontWeight: "600",
      canvasWidth: labelCanvasWidth,
      position: `0 0 ${depth / 2 + 0.009}`,
    });

    btn.append(accentBar, labelEl);
  }

  return btn;
}

function createHudTabButton(options: {
  id: string;
  action: string;
  label: string;
  arcOffsetX: number;
  yPos: number;
  width: number;
  height: number;
}): HTMLElement {
  const transform = computeCurvedHudElementTransform(
    options.arcOffsetX,
    options.yPos,
  );
  const tab = document.createElement("a-entity");
  tab.setAttribute("id", options.id);
  tab.setAttribute("class", "cv-hud-control cv-hud-tab");
  tab.setAttribute("cv-interactive-feedback", "");
  tab.setAttribute("data-hud-role", "tab");
  tab.setAttribute("data-action", options.action);
  tab.setAttribute("data-selected", "false");
  tab.setAttribute("position", transform.position);
  tab.setAttribute("rotation", transform.rotation);
  tab.setAttribute(
    "geometry",
    `primitive: plane; width: ${options.width}; height: ${options.height}`,
  );
  setHudSurfaceColors(tab, {
    shader: "flat",
    color: VR_HUD_COLORS.TAB_INACTIVE_SURFACE,
    hoverColor: VR_HUD_COLORS.TAB_INACTIVE_HOVER_SURFACE,
  });
  bindHudHoverHighlight(tab);

  const bottomIndicator = document.createElement("a-plane");
  bottomIndicator.setAttribute("class", "cv-hud-tab-indicator");
  bottomIndicator.setAttribute("width", String(options.width));
  bottomIndicator.setAttribute("height", "0.014");
  bottomIndicator.setAttribute(
    "position",
    `0 ${Number((-options.height / 2 + 0.007).toFixed(4))} 0.004`,
  );
  bottomIndicator.setAttribute("color", VR_HUD_COLORS.VOLUME_BAR_INACTIVE);
  bottomIndicator.setAttribute("material", "shader: flat");

  const labelEl = createAspectMatchedTextPlane({
    value: options.label,
    color: VR_HUD_COLORS.TAB_INACTIVE_TEXT,
    width: VR_HUD_TYPOGRAPHY.TAB_LABEL_WIDTH_M,
    height: VR_HUD_TYPOGRAPHY.TAB_LABEL_HEIGHT_M,
    fontSizePx: VR_HUD_TYPOGRAPHY.TAB_FONT_PX,
    fontWeight: "700",
    canvasWidth: VR_HUD_TYPOGRAPHY.TAB_CANVAS_WIDTH,
    position: "0 0.004 0.01",
  });

  tab.append(bottomIndicator, labelEl);
  return tab;
}

function setTabButtonSelected(
  tab: HTMLElement | null | undefined,
  selected: boolean,
  activeSurfaceColor: string,
  activeHoverColor: string,
  activeIndicatorColor: string,
): void {
  if (!tab) {
    return;
  }
  tab.setAttribute("data-selected", selected ? "true" : "false");
  setHudSurfaceColors(tab, {
    shader: "flat",
    color: selected ? activeSurfaceColor : VR_HUD_COLORS.TAB_INACTIVE_SURFACE,
    hoverColor: selected
      ? activeHoverColor
      : VR_HUD_COLORS.TAB_INACTIVE_HOVER_SURFACE,
  });

  const indicator = tab.querySelector(".cv-hud-tab-indicator");
  indicator?.setAttribute(
    "color",
    selected ? activeIndicatorColor : VR_HUD_COLORS.VOLUME_BAR_INACTIVE,
  );
  indicator?.setAttribute("material", "shader: flat");

  const labelEl = tab.querySelector("[cv-canvas-text]") as HTMLElement | null;
  if (labelEl) {
    const labelValue = labelEl.getAttribute("value") ?? "";
    const canvasHeight = computeAspectMatchedCanvasHeight(
      VR_HUD_TYPOGRAPHY.TAB_LABEL_WIDTH_M,
      VR_HUD_TYPOGRAPHY.TAB_LABEL_HEIGHT_M,
      VR_HUD_TYPOGRAPHY.TAB_CANVAS_WIDTH,
      128,
    );
    setCanvasTextElement(labelEl, {
      mode: "label",
      value: labelValue,
      align: "center",
      baseline: "middle",
      color: selected
        ? VR_HUD_COLORS.TEXT_BONE
        : VR_HUD_COLORS.TAB_INACTIVE_TEXT,
      fontSizePx: VR_HUD_TYPOGRAPHY.TAB_FONT_PX,
      fontWeight: "700",
      canvasWidth: VR_HUD_TYPOGRAPHY.TAB_CANVAS_WIDTH,
      canvasHeight,
      paddingX: 16,
      paddingY: 10,
      maxLines: 1,
    });
  }
}

function setToggleButtonStyle(
  btn: HTMLElement | null | undefined,
  active: boolean,
  activeBorderColor: string,
  inactiveBorderColor: string,
  activeSurfaceColor: string = VR_HUD_COLORS.BUTTON_ACTIVE_SURFACE,
  activeHoverColor: string = VR_HUD_COLORS.BUTTON_ACTIVE_HOVER_SURFACE,
): void {
  if (!btn) {
    return;
  }
  btn.setAttribute("data-selected", active ? "true" : "false");
  setHudSurfaceColors(btn, {
    shader: "lambert",
    color: active ? activeSurfaceColor : VR_HUD_COLORS.BUTTON_SURFACE,
    hoverColor: active
      ? activeHoverColor
      : VR_HUD_COLORS.BUTTON_HOVER_SURFACE,
  });
  const accent = btn.querySelector(".cv-hud-btn-accent");
  accent?.setAttribute("color", active ? activeBorderColor : inactiveBorderColor);
}

function setAspectMatchedButtonLabel(
  btn: HTMLElement | null | undefined,
  label: string,
  width: number,
  height: number,
  fontSizePx: number,
  canvasWidth: number,
  textColor: string = VR_HUD_COLORS.TEXT_BONE,
  fontWeight: string = "600",
): void {
  const labelEl = btn?.querySelector("[cv-canvas-text]") as HTMLElement | null;
  if (!labelEl) {
    return;
  }
  const canvasHeight = computeAspectMatchedCanvasHeight(
    width,
    height,
    canvasWidth,
    128,
  );
  labelEl.setAttribute("value", label);
  setCanvasTextElement(labelEl, {
    mode: "label",
    value: label,
    align: "center",
    baseline: "middle",
    color: textColor,
    fontSizePx,
    fontWeight,
    canvasWidth,
    canvasHeight,
    paddingX: 16,
    paddingY: 10,
    maxLines: 1,
  });
}

function applyActiveTabState(
  instance: VrHologramHudComponentInstance,
  tab: VrHudTab,
): void {
  instance.activeTab = tab;
  instance.isConfirmingPerformance = false;
  const isAudio = tab === "AUDIO";
  instance.audioTabBtnEl?.setAttribute("visible", "true");
  instance.reticleTabBtnEl?.setAttribute("visible", "true");
  instance.tabTrackDividerEl?.setAttribute("visible", "true");
  instance.perfConfirmGroupEl?.setAttribute("visible", "false");
  instance.audioGroupEl?.setAttribute("visible", isAudio ? "true" : "false");
  instance.reticleGroupEl?.setAttribute("visible", isAudio ? "false" : "true");
  setTabButtonSelected(
    instance.audioTabBtnEl,
    isAudio,
    VR_HUD_COLORS.TAB_ACTIVE_SURFACE,
    VR_HUD_COLORS.TAB_AUDIO_ACTIVE_HOVER_SURFACE,
    VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
  );
  setTabButtonSelected(
    instance.reticleTabBtnEl,
    !isAudio,
    VR_HUD_COLORS.TAB_RETICLE_ACTIVE_SURFACE,
    VR_HUD_COLORS.TAB_RETICLE_ACTIVE_HOVER_SURFACE,
    VR_HUD_COLORS.ACCENT_TURQUESA_BRIGHT,
  );
  setHudInteractiveClickable(instance, instance.isOpen);
}

function setPerformanceConfirmationState(
  instance: VrHologramHudComponentInstance,
  confirming: boolean,
): void {
  instance.isConfirmingPerformance = confirming;
  if (!confirming) {
    applyActiveTabState(instance, instance.activeTab ?? "AUDIO");
    return;
  }

  const isCurrentlyPerf =
    instance.perfBtnEl?.getAttribute("data-selected") === "true";
  const nextTitle = isCurrentlyPerf
    ? VR_HUD_DICTIONARY.PERF_CONFIRM_DEACTIVATE_TITLE
    : VR_HUD_DICTIONARY.PERF_CONFIRM_ACTIVATE_TITLE;
  if (instance.perfConfirmTitleEl) {
    const titleHeight = computeAspectMatchedCanvasHeight(
      VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_WIDTH_M,
      VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_HEIGHT_M,
      VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_CANVAS_WIDTH,
      128,
    );
    setCanvasTextElement(instance.perfConfirmTitleEl, {
      mode: "label",
      value: nextTitle,
      align: "center",
      baseline: "middle",
      color: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
      fontSizePx: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_FONT_PX,
      fontWeight: "700",
      canvasWidth: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_CANVAS_WIDTH,
      canvasHeight: titleHeight,
      paddingX: 16,
      paddingY: 10,
      maxLines: 1,
    });
  }

  instance.audioTabBtnEl?.setAttribute("visible", "false");
  instance.reticleTabBtnEl?.setAttribute("visible", "false");
  instance.tabTrackDividerEl?.setAttribute("visible", "false");
  instance.audioGroupEl?.setAttribute("visible", "false");
  instance.reticleGroupEl?.setAttribute("visible", "false");
  instance.perfConfirmGroupEl?.setAttribute("visible", "true");
  setHudInteractiveClickable(instance, instance.isOpen);
}

interface HudBarSliderHandle {
  readonly groupEl: HTMLElement;
  readonly downBtn: HTMLElement;
  readonly upBtn: HTMLElement;
  readonly barEls: readonly HTMLElement[];
  readonly updateVisual: (value: number) => void;
}

function createHudStepButton(options: {
  id: string;
  action: string;
  glyph: string;
  arcOffsetX: number;
  borderColor: string;
}): HTMLElement {
  const size = VR_HUD_GEOMETRY.SLIDER_STEP_BTN_SIZE_M;
  const depth = VR_HUD_GEOMETRY.BUTTON_DEPTH_M;
  const tf = computeCurvedHudElementTransform(options.arcOffsetX, 0);

  const btn = document.createElement("a-entity");
  btn.setAttribute("id", options.id);
  btn.setAttribute("class", "cv-hud-control");
  btn.setAttribute("cv-interactive-feedback", "");
  btn.setAttribute("data-action", options.action);
  btn.setAttribute("position", tf.position);
  btn.setAttribute("rotation", tf.rotation);
  btn.setAttribute(
    "geometry",
    `primitive: box; width: ${size}; height: ${size}; depth: ${depth}`,
  );
  setHudSurfaceColors(btn, {
    shader: "lambert",
    color: VR_HUD_COLORS.BUTTON_SURFACE,
    hoverColor: VR_HUD_COLORS.BUTTON_HOVER_SURFACE,
  });
  bindHudHoverHighlight(btn);

  const border = document.createElement("a-plane");
  border.setAttribute("width", String(size));
  border.setAttribute("height", "0.012");
  border.setAttribute(
    "position",
    `0 ${Number((size / 2 - 0.006).toFixed(4))} ${depth / 2 + 0.004}`,
  );
  border.setAttribute("color", options.borderColor);
  border.setAttribute("material", "shader: flat");

  const glyphEl = createAspectMatchedTextPlane({
    value: options.glyph,
    color: VR_HUD_COLORS.TEXT_BONE,
    width: VR_HUD_TYPOGRAPHY.STEP_GLYPH_SIZE_M,
    height: VR_HUD_TYPOGRAPHY.STEP_GLYPH_SIZE_M,
    fontSizePx: VR_HUD_TYPOGRAPHY.STEP_GLYPH_FONT_PX,
    fontWeight: "700",
    canvasWidth: 128,
    paddingX: 8,
    paddingY: 8,
    position: `0 0 ${depth / 2 + 0.009}`,
  });

  btn.append(border, glyphEl);
  return btn;
}

function createHudBarSliderGroup(options: {
  groupId: string;
  downId: string;
  upId: string;
  barIdPrefix: string;
  actionPrefix: string;
  volumeChannel?: "music" | "effects";
  yPos: number;
  accentColor: string;
  range: SteppedBarRangeConfig;
  initialValue: number;
  formatLabel: (value: number) => string;
  onSelectValue: (value: number) => void;
  onStep: (delta: number) => void;
}): HudBarSliderHandle {
  const groupEl = document.createElement("a-entity");
  groupEl.setAttribute("id", options.groupId);
  groupEl.setAttribute("position", `0 ${options.yPos} 0`);

  const initialState = computeSteppedBarState(options.initialValue, options.range);

  const titleEl = createAspectMatchedTextPlane({
    value: options.formatLabel(initialState.value),
    color: VR_HUD_COLORS.TEXT_BONE,
    width: VR_HUD_TYPOGRAPHY.SLIDER_HEADER_WIDTH_M,
    height: VR_HUD_TYPOGRAPHY.SLIDER_HEADER_HEIGHT_M,
    fontSizePx: VR_HUD_TYPOGRAPHY.SLIDER_HEADER_FONT_PX,
    fontWeight: "600",
    canvasWidth: VR_HUD_TYPOGRAPHY.SLIDER_HEADER_CANVAS_WIDTH,
    position: `0 ${VR_HUD_TYPOGRAPHY.SLIDER_HEADER_Y_M} ${VR_HUD_GEOMETRY.UI_RADIAL_CLEARANCE_M + 0.01}`,
  });

  const barCount = options.range.count;
  const barWidth = VR_HUD_GEOMETRY.SLIDER_BAR_WIDTH_M;
  const barHeight = VR_HUD_GEOMETRY.SLIDER_BAR_HEIGHT_M;
  const barDepth = VR_HUD_GEOMETRY.SLIDER_BAR_DEPTH_M;
  const barGap = VR_HUD_GEOMETRY.SLIDER_BAR_GAP_M;
  const totalBarsWidth = barCount * barWidth + (barCount - 1) * barGap;

  const barEls: HTMLElement[] = [];
  for (let idx = 0; idx < barCount; idx += 1) {
    const barIndex = idx + 1;
    const xPos = Number(
      (-totalBarsWidth / 2 + barWidth / 2 + idx * (barWidth + barGap)).toFixed(
        4,
      ),
    );
    const barTf = computeCurvedHudElementTransform(xPos, 0);
    const barItem = initialState.bars[idx]!;
    const barEl = document.createElement("a-entity");
    barEl.setAttribute("id", `${options.barIdPrefix}${barIndex}`);
    barEl.setAttribute("class", "cv-hud-control");
    barEl.setAttribute("cv-interactive-feedback", "");
    barEl.setAttribute("data-slider-bar", String(barIndex));
    if (options.volumeChannel) {
      barEl.setAttribute("data-volume-bar", String(barIndex));
      barEl.setAttribute("data-bar-channel", options.volumeChannel);
    }
    barEl.setAttribute("position", barTf.position);
    barEl.setAttribute("rotation", barTf.rotation);
    barEl.setAttribute(
      "geometry",
      `primitive: box; width: ${barWidth}; height: ${barHeight}; depth: ${barDepth}`,
    );
    bindHudHoverHighlight(barEl);
    barEl.addEventListener?.("click", (evt) => {
      evt?.stopPropagation?.();
      options.onSelectValue(barItem.targetValue);
    });
    barEls.push(barEl);
  }

  const stepOffset =
    totalBarsWidth / 2 +
    VR_HUD_GEOMETRY.SLIDER_STEP_BTN_SIZE_M / 2 +
    VR_HUD_GEOMETRY.SLIDER_STEP_BTN_GAP_M;

  const downBtn = createHudStepButton({
    id: options.downId,
    action: `${options.actionPrefix}-down`,
    glyph: VR_HUD_DICTIONARY.SLIDER_DECREASE_ICON,
    arcOffsetX: -Number(stepOffset.toFixed(4)),
    borderColor: options.accentColor,
  });
  downBtn.addEventListener?.("click", (evt) => {
    evt?.stopPropagation?.();
    options.onStep(-options.range.step);
  });

  const upBtn = createHudStepButton({
    id: options.upId,
    action: `${options.actionPrefix}-up`,
    glyph: VR_HUD_DICTIONARY.SLIDER_INCREASE_ICON,
    arcOffsetX: Number(stepOffset.toFixed(4)),
    borderColor: options.accentColor,
  });
  upBtn.addEventListener?.("click", (evt) => {
    evt?.stopPropagation?.();
    options.onStep(options.range.step);
  });

  const activeBarHoverColor =
    options.accentColor === VR_HUD_COLORS.ACCENT_CEMPASUCHIL
      ? VR_HUD_COLORS.ACCENT_CEMPASUCHIL_HOVER
      : VR_HUD_COLORS.ACCENT_TURQUESA_BRIGHT;

  const updateVisual = (value: number): void => {
    const state = computeSteppedBarState(value, options.range);
    for (let idx = 0; idx < barEls.length; idx += 1) {
      const barEl = barEls[idx]!;
      const barState = state.bars[idx]!;
      barEl.setAttribute("data-bar-active", String(barState.active));
      setHudSurfaceColors(barEl, {
        shader: "lambert",
        color: barState.active
          ? options.accentColor
          : VR_HUD_COLORS.VOLUME_BAR_INACTIVE,
        hoverColor: barState.active
          ? activeBarHoverColor
          : VR_HUD_COLORS.VOLUME_BAR_INACTIVE_HOVER,
      });
    }

    const formatted = options.formatLabel(state.value);
    titleEl.setAttribute("value", formatted);
    setCanvasTextElement(titleEl, {
      mode: "label",
      value: formatted,
      align: "center",
      baseline: "middle",
      color: VR_HUD_COLORS.TEXT_BONE,
      fontSizePx: VR_HUD_TYPOGRAPHY.SLIDER_HEADER_FONT_PX,
      fontWeight: "600",
      canvasWidth: VR_HUD_TYPOGRAPHY.SLIDER_HEADER_CANVAS_WIDTH,
      canvasHeight: VR_HUD_TYPOGRAPHY.SLIDER_HEADER_CANVAS_HEIGHT,
      paddingX: 16,
      paddingY: 10,
      maxLines: 1,
    });
  };

  updateVisual(options.initialValue);
  groupEl.append(titleEl, downBtn, ...barEls, upBtn);

  return { groupEl, downBtn, upBtn, barEls, updateVisual };
}

interface HudToggleButtonVisualSpec {
  readonly onLabel: string;
  readonly offLabel: string;
  readonly onIcon?: HudIconId;
  readonly offIcon?: HudIconId;
  readonly activeBorderColor: string;
  readonly activeSurfaceColor?: string;
  readonly activeHoverColor?: string;
  readonly labelWidth?: number;
  readonly labelHeight?: number;
  readonly fontSizePx?: number;
  readonly canvasWidth?: number;
}

function updateToggleButtonVisual(
  btn: HTMLElement | null | undefined,
  enabled: boolean,
  spec: HudToggleButtonVisualSpec,
  ownedTextures: ProceduralHudTexture[],
): void {
  if (!btn) {
    return;
  }
  const nextLabel = enabled ? spec.onLabel : spec.offLabel;
  setToggleButtonStyle(
    btn,
    enabled,
    spec.activeBorderColor,
    VR_HUD_COLORS.VOLUME_BAR_INACTIVE,
    spec.activeSurfaceColor,
    spec.activeHoverColor,
  );
  setAspectMatchedButtonLabel(
    btn,
    nextLabel,
    spec.labelWidth ?? VR_HUD_TYPOGRAPHY.PRIMARY_BTN_LABEL_WIDTH_M,
    spec.labelHeight ?? VR_HUD_TYPOGRAPHY.PRIMARY_BTN_LABEL_HEIGHT_M,
    spec.fontSizePx ?? VR_HUD_TYPOGRAPHY.PRIMARY_BTN_FONT_PX,
    spec.canvasWidth ?? VR_HUD_TYPOGRAPHY.PRIMARY_BTN_CANVAS_WIDTH,
    enabled ? VR_HUD_COLORS.TEXT_BONE : VR_HUD_COLORS.TAB_INACTIVE_TEXT,
    enabled ? "700" : "600",
  );
  const iconEl = btn.querySelector(".cv-hud-btn-icon") as HTMLElement | null;
  const iconId = enabled ? spec.onIcon : spec.offIcon;
  if (iconEl && iconId) {
    const iconColor = enabled
      ? spec.activeBorderColor
      : VR_HUD_COLORS.TAB_INACTIVE_TEXT;
    const nextTex = createCanvasTextureFromDrawer(96, 96, (ctx) =>
      renderHudIconGlyph(ctx, iconId, iconColor, 96),
    );
    bindProceduralTexture(iconEl, nextTex, ownedTextures);
  }
}

function updateSoundButtonVisual(
  instance: VrHologramHudComponentInstance,
  enabled: boolean,
): void {
  updateToggleButtonVisual(
    instance.soundBtnEl,
    enabled,
    {
      onLabel: VR_HUD_DICTIONARY.SOUND_ON_LABEL,
      offLabel: VR_HUD_DICTIONARY.SOUND_OFF_LABEL,
      onIcon: "sound_on",
      offIcon: "sound_off",
      activeBorderColor: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
    },
    instance.ownedTextures ?? [],
  );
}

function updatePerformanceButtonVisual(
  instance: VrHologramHudComponentInstance,
  enabled: boolean,
): void {
  updateToggleButtonVisual(
    instance.perfBtnEl,
    enabled,
    {
      onLabel: VR_HUD_DICTIONARY.PERFORMANCE_ON_LABEL,
      offLabel: VR_HUD_DICTIONARY.PERFORMANCE_OFF_LABEL,
      activeBorderColor: VR_HUD_COLORS.ACCENT_TURQUESA_BRIGHT,
      activeSurfaceColor: VR_HUD_COLORS.TAB_RETICLE_ACTIVE_SURFACE,
      activeHoverColor: VR_HUD_COLORS.TAB_RETICLE_ACTIVE_HOVER_SURFACE,
      labelWidth: VR_HUD_TYPOGRAPHY.COMPACT_BTN_LABEL_WIDTH_M,
      labelHeight: VR_HUD_TYPOGRAPHY.COMPACT_BTN_LABEL_HEIGHT_M,
      fontSizePx: VR_HUD_TYPOGRAPHY.COMPACT_BTN_FONT_PX,
      canvasWidth: VR_HUD_TYPOGRAPHY.COMPACT_BTN_CANVAS_WIDTH,
    },
    instance.ownedTextures ?? [],
  );
}

export function createVrHologramHudComponentDefinition(
  deps: VrHologramHudDeps = {},
) {
  const resolveAudioPrefs = () =>
    deps.audioPreferencesStore ?? getSharedAudioPreferencesStore();
  const resolveAudioEngine = () => deps.audioEngine ?? getSharedAudioEngine();
  const resolveReticlePrefs = () =>
    deps.reticlePreferencesStore ?? getSharedReticlePreferencesStore();
  const resolvePerformancePrefs = () =>
    deps.performancePreferencesStore ?? getSharedPerformancePreferencesStore();

  return {
    schema: {
      enabled: { type: "boolean", default: true },
      roomId: { type: "string", default: DEFAULT_ROOM_ID },
    },

    init: function (this: VrHologramHudComponentInstance) {
      this.isOpen = false;
      this.enabled = this.data?.enabled ?? true;
      this.activeRoomId = (this.data?.roomId as RoomId) || DEFAULT_ROOM_ID;
      this.callbacks = this.callbacks ?? {};
      this.roomChipEl = null;
      this.hudEpoch = 0;
      this.dismissTimer = null;
      this.hudOutCompleteHandler = null;
      this.ownedTextures = [];
      this.lastTransform = null;

      this.el.setAttribute("visible", "false");
      this.el.setAttribute("scale", VR_HUD_HIDDEN_SCALE);
      if (this.el.object3D) {
        this.el.object3D.visible = false;
      }

      // Build shallow curved obsidian Nierika backdrop centered in front of the viewer
      const thetaStart = 180 - VR_HUD_GEOMETRY.THETA_LENGTH_DEG / 2;
      const backdrop = document.createElement("a-cylinder");
      backdrop.setAttribute("id", VR_HUD_ELEMENT_IDS.PANEL_BACKDROP);
      backdrop.setAttribute("class", "cv-hud-backdrop");
      backdrop.setAttribute("radius", String(VR_HUD_GEOMETRY.CURVED_RADIUS_M));
      backdrop.setAttribute("height", String(VR_HUD_GEOMETRY.PANEL_HEIGHT_M));
      backdrop.setAttribute("theta-start", String(thetaStart));
      backdrop.setAttribute(
        "theta-length",
        String(VR_HUD_GEOMETRY.THETA_LENGTH_DEG),
      );
      backdrop.setAttribute("open-ended", "true");
      backdrop.setAttribute(
        "position",
        `0 0 ${VR_HUD_GEOMETRY.CURVED_RADIUS_M}`,
      );
      backdrop.setAttribute(
        "material",
        `shader: flat; side: back; color: ${VR_HUD_COLORS.SURFACE_OBSIDIAN}; transparent: true; opacity: ${VR_HUD_COLORS.SURFACE_OPACITY}; depthWrite: false`,
      );
      backdrop.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
      });

      const trimArc = computeCurvedHudStripTransform(
        VR_HUD_GEOMETRY.CURVED_RADIUS_M,
        VR_HUD_GEOMETRY.TRIM_RADIAL_INSET_M,
        VR_HUD_GEOMETRY.TRIM_ARC_THETA_DEG,
      );
      const createFajaTrim = (yPos: number): HTMLElement => {
        const trim = document.createElement("a-cylinder");
        trim.setAttribute("class", "cv-hud-faja-trim");
        trim.setAttribute("radius", String(trimArc.radius));
        trim.setAttribute("height", String(VR_HUD_GEOMETRY.FAJA_HEIGHT_M));
        trim.setAttribute("theta-start", String(trimArc.thetaStart));
        trim.setAttribute("theta-length", String(trimArc.thetaLength));
        trim.setAttribute("open-ended", "true");
        trim.setAttribute(
          "position",
          `0 ${Number(yPos.toFixed(4))} ${trimArc.centerZ}`,
        );
        trim.setAttribute(
          "material",
          "shader: flat; side: double; color: #ffffff; transparent: true",
        );
        const fajaTex = createCanvasTextureFromDrawer(512, 32, (ctx) =>
          renderFajaBorderPattern(ctx, 512, 32),
        );
        bindProceduralTexture(trim, fajaTex, this.ownedTextures ?? []);
        return trim;
      };

      const topFajaTrim = createFajaTrim(
        VR_HUD_GEOMETRY.PANEL_HEIGHT_M / 2 -
          VR_HUD_GEOMETRY.FAJA_HEIGHT_M / 2 -
          0.008,
      );
      const bottomFajaTrim = createFajaTrim(
        -VR_HUD_GEOMETRY.PANEL_HEIGHT_M / 2 +
          VR_HUD_GEOMETRY.FAJA_HEIGHT_M / 2 +
          0.008,
      );

      const createSideRail = (thetaOffsetDeg: number): HTMLElement => {
        const railArc = computeCurvedHudStripTransform(
          VR_HUD_GEOMETRY.CURVED_RADIUS_M,
          VR_HUD_GEOMETRY.TRIM_RADIAL_INSET_M,
          VR_HUD_GEOMETRY.SIDE_RAIL_ARC_THETA_DEG,
          thetaOffsetDeg,
        );
        const rail = document.createElement("a-cylinder");
        rail.setAttribute("class", "cv-hud-side-rail");
        rail.setAttribute("radius", String(railArc.radius));
        rail.setAttribute(
          "height",
          String(VR_HUD_GEOMETRY.PANEL_HEIGHT_M - 0.04),
        );
        rail.setAttribute("theta-start", String(railArc.thetaStart));
        rail.setAttribute("theta-length", String(railArc.thetaLength));
        rail.setAttribute("open-ended", "true");
        rail.setAttribute("position", `0 0 ${railArc.centerZ}`);
        rail.setAttribute("color", VR_HUD_COLORS.ACCENT_CEMPASUCHIL);
        rail.setAttribute("material", "shader: lambert; side: double");
        return rail;
      };
      const leftRail = createSideRail(-(VR_HUD_GEOMETRY.TRIM_ARC_THETA_DEG / 2));
      const rightRail = createSideRail(VR_HUD_GEOMETRY.TRIM_ARC_THETA_DEG / 2);

      this.activeTab = "AUDIO";

      const audioTabBtn = createHudTabButton({
        id: VR_HUD_ELEMENT_IDS.TAB_AUDIO_BTN,
        action: "tab-audio",
        label: VR_HUD_DICTIONARY.TAB_AUDIO_LABEL,
        arcOffsetX: VR_HUD_GEOMETRY.TAB_AUDIO_X_M,
        yPos: VR_HUD_GEOMETRY.TAB_ROW_Y_M,
        width: VR_HUD_GEOMETRY.TAB_BTN_WIDTH_M,
        height: VR_HUD_GEOMETRY.TAB_BTN_HEIGHT_M,
      });
      const reticleTabBtn = createHudTabButton({
        id: VR_HUD_ELEMENT_IDS.TAB_RETICLE_BTN,
        action: "tab-reticle",
        label: VR_HUD_DICTIONARY.TAB_RETICLE_LABEL,
        arcOffsetX: VR_HUD_GEOMETRY.TAB_RETICLE_X_M,
        yPos: VR_HUD_GEOMETRY.TAB_ROW_Y_M,
        width: VR_HUD_GEOMETRY.TAB_BTN_WIDTH_M,
        height: VR_HUD_GEOMETRY.TAB_BTN_HEIGHT_M,
      });
      const tabTrackDivider = document.createElement("a-plane");
      tabTrackDivider.setAttribute("class", "cv-hud-tab-track");
      tabTrackDivider.setAttribute(
        "width",
        String(VR_HUD_GEOMETRY.TAB_TRACK_WIDTH_M),
      );
      tabTrackDivider.setAttribute("height", "0.005");
      tabTrackDivider.setAttribute(
        "position",
        `0 ${VR_HUD_GEOMETRY.TAB_TRACK_Y_M} ${VR_HUD_GEOMETRY.UI_RADIAL_CLEARANCE_M}`,
      );
      tabTrackDivider.setAttribute(
        "material",
        `shader: flat; color: ${VR_HUD_COLORS.VOLUME_BAR_INACTIVE}`,
      );
      this.audioTabBtnEl = audioTabBtn;
      this.reticleTabBtnEl = reticleTabBtn;
      this.tabTrackDividerEl = tabTrackDivider;

      audioTabBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        applyActiveTabState(this, "AUDIO");
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
      });
      reticleTabBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        applyActiveTabState(this, "RETICLE");
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
      });

      const audioGroupEl = document.createElement("a-entity");
      audioGroupEl.setAttribute("id", VR_HUD_ELEMENT_IDS.AUDIO_GROUP);
      audioGroupEl.setAttribute("visible", "true");
      this.audioGroupEl = audioGroupEl;

      const initialAudioPrefs = resolveAudioPrefs().getPreferences();
      const initialSoundOn = initialAudioPrefs.masterEnabled;
      const soundToggleBtn = createHudButtonEntity({
        id: VR_HUD_ELEMENT_IDS.SOUND_TOGGLE_BTN,
        action: "toggle-sound",
        iconId: initialSoundOn ? "sound_on" : "sound_off",
        label: initialSoundOn
          ? VR_HUD_DICTIONARY.SOUND_ON_LABEL
          : VR_HUD_DICTIONARY.SOUND_OFF_LABEL,
        position: `0 ${VR_HUD_GEOMETRY.AUDIO_SOUND_Y_M} ${VR_HUD_GEOMETRY.UI_RADIAL_CLEARANCE_M}`,
        backgroundColor: VR_HUD_COLORS.BUTTON_SURFACE,
        borderColor: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
        ownedTextures: this.ownedTextures ?? [],
      });
      this.soundBtnEl = soundToggleBtn;

      soundToggleBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        if (this.callbacks.onToggleSound) {
          this.callbacks.onToggleSound();
        } else {
          void resolveAudioEngine().unlockFromUserGesture();
          resolveAudioPrefs().toggleMaster();
        }
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
        this.el.dispatchEvent?.(
          new CustomEvent(VR_HUD_SOUND_TOGGLE_EVENT, { bubbles: true }),
        );
      });

      const applyChannelVolume = (
        channel: "music" | "effects",
        nextVolume: number,
      ): void => {
        const prefsStore = resolveAudioPrefs();
        if (prefsStore.getPreferences().masterEnabled) {
          void resolveAudioEngine().unlockFromUserGesture();
        }
        if (channel === "music") {
          prefsStore.setMusicVolume(nextVolume);
        } else {
          prefsStore.setEffectsVolume(nextVolume);
        }
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
        this.el.dispatchEvent?.(
          new CustomEvent(VR_HUD_VOLUME_CHANGE_EVENT, {
            bubbles: true,
            detail: { channel, volume: nextVolume },
          }),
        );
      };

      const stepChannelVolume = (
        channel: "music" | "effects",
        delta: number,
      ): void => {
        const current = resolveAudioPrefs().getPreferences();
        const base =
          channel === "music" ? current.musicVolume : current.effectsVolume;
        applyChannelVolume(
          channel,
          stepSteppedRangeValue(base, delta, AUDIO_SLIDER_RANGE),
        );
      };

      const formatAudioLabel = (label: string, volume: number): string =>
        `${label}: ${Math.round(volume * AUDIO_TOKENS.PERCENT_MULTIPLIER)}${VR_HUD_DICTIONARY.SLIDER_PERCENT_SUFFIX}`;

      const musicBars = createHudBarSliderGroup({
        groupId: VR_HUD_ELEMENT_IDS.MUSIC_SLIDER_GROUP,
        downId: VR_HUD_ELEMENT_IDS.MUSIC_SLIDER_DOWN_BTN,
        upId: VR_HUD_ELEMENT_IDS.MUSIC_SLIDER_UP_BTN,
        barIdPrefix: VR_HUD_ELEMENT_IDS.MUSIC_BAR_PREFIX,
        actionPrefix: "music-volume",
        volumeChannel: "music",
        yPos: VR_HUD_GEOMETRY.AUDIO_MUSIC_Y_M,
        accentColor: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
        range: AUDIO_SLIDER_RANGE,
        initialValue: initialAudioPrefs.musicVolume,
        formatLabel: (v) =>
          formatAudioLabel(VR_HUD_DICTIONARY.MUSIC_SLIDER_LABEL, v),
        onSelectValue: (v) => applyChannelVolume("music", v),
        onStep: (delta) => stepChannelVolume("music", delta),
      });

      const effectsBars = createHudBarSliderGroup({
        groupId: VR_HUD_ELEMENT_IDS.EFFECTS_SLIDER_GROUP,
        downId: VR_HUD_ELEMENT_IDS.EFFECTS_SLIDER_DOWN_BTN,
        upId: VR_HUD_ELEMENT_IDS.EFFECTS_SLIDER_UP_BTN,
        barIdPrefix: VR_HUD_ELEMENT_IDS.EFFECTS_BAR_PREFIX,
        actionPrefix: "effects-volume",
        volumeChannel: "effects",
        yPos: VR_HUD_GEOMETRY.AUDIO_EFFECTS_Y_M,
        accentColor: VR_HUD_COLORS.ACCENT_TURQUESA,
        range: AUDIO_SLIDER_RANGE,
        initialValue: initialAudioPrefs.effectsVolume,
        formatLabel: (v) =>
          formatAudioLabel(VR_HUD_DICTIONARY.EFFECTS_SLIDER_LABEL, v),
        onSelectValue: (v) => applyChannelVolume("effects", v),
        onStep: (delta) => stepChannelVolume("effects", delta),
      });

      audioGroupEl.append(soundToggleBtn, musicBars.groupEl, effectsBars.groupEl);

      // Reticle tab group using identical stacked 5-bar horizontal sliders
      const reticleGroupEl = document.createElement("a-entity");
      reticleGroupEl.setAttribute("id", VR_HUD_ELEMENT_IDS.RETICLE_GROUP);
      reticleGroupEl.setAttribute("visible", "false");
      this.reticleGroupEl = reticleGroupEl;

      const emitReticlePrefsUpdate = (): void => {
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
        this.el.dispatchEvent?.(
          new CustomEvent(VR_HUD_RETICLE_PREFS_EVENT, {
            bubbles: true,
            detail: resolveReticlePrefs().getPreferences(),
          }),
        );
      };

      const initialPerfOn =
        resolvePerformancePrefs().getPreferences().mode ===
        PERFORMANCE_MODE.PERFORMANCE;
      const perfLabelTf = computeCurvedHudElementTransform(
        VR_HUD_GEOMETRY.PERF_LABEL_X_M,
        VR_HUD_GEOMETRY.RETICLE_PERFORMANCE_Y_M,
      );
      const perfRowLabelGroup = document.createElement("a-entity");
      perfRowLabelGroup.setAttribute("id", VR_HUD_ELEMENT_IDS.PERFORMANCE_ROW_LABEL);
      perfRowLabelGroup.setAttribute("position", perfLabelTf.position);
      perfRowLabelGroup.setAttribute("rotation", perfLabelTf.rotation);

      const perfIconEl = document.createElement("a-plane");
      perfIconEl.setAttribute("class", "cv-hud-btn-icon");
      perfIconEl.setAttribute("width", "0.082");
      perfIconEl.setAttribute("height", "0.082");
      perfIconEl.setAttribute("position", "-0.175 0 0.006");
      perfIconEl.setAttribute(
        "material",
        `shader: flat; transparent: true; color: ${VR_HUD_COLORS.ACCENT_TURQUESA_BRIGHT}`,
      );
      const perfIconTex = createCanvasTextureFromDrawer(96, 96, (ctx) =>
        renderHudIconGlyph(
          ctx,
          "performance",
          VR_HUD_COLORS.ACCENT_TURQUESA_BRIGHT,
          96,
        ),
      );
      bindProceduralTexture(perfIconEl, perfIconTex, this.ownedTextures ?? []);

      const perfLabelTextEl = createAspectMatchedTextPlane({
        value: VR_HUD_DICTIONARY.PERFORMANCE_ROW_LABEL,
        color: VR_HUD_COLORS.TEXT_BONE,
        width: VR_HUD_TYPOGRAPHY.PERF_ROW_LABEL_WIDTH_M,
        height: VR_HUD_TYPOGRAPHY.PERF_ROW_LABEL_HEIGHT_M,
        fontSizePx: VR_HUD_TYPOGRAPHY.PERF_ROW_LABEL_FONT_PX,
        fontWeight: "600",
        canvasWidth: VR_HUD_TYPOGRAPHY.PERF_ROW_LABEL_CANVAS_WIDTH,
        align: "left",
        position: "0.06 0 0.009",
      });
      perfRowLabelGroup.append(perfIconEl, perfLabelTextEl);

      const perfBtnTf = computeCurvedHudElementTransform(
        VR_HUD_GEOMETRY.PERF_BTN_X_M,
        VR_HUD_GEOMETRY.RETICLE_PERFORMANCE_Y_M,
      );
      const perfToggleBtn = createHudButtonEntity({
        id: VR_HUD_ELEMENT_IDS.PERFORMANCE_TOGGLE_BTN,
        action: "toggle-performance",
        label: initialPerfOn
          ? VR_HUD_DICTIONARY.PERFORMANCE_ON_LABEL
          : VR_HUD_DICTIONARY.PERFORMANCE_OFF_LABEL,
        position: perfBtnTf.position,
        rotation: perfBtnTf.rotation,
        width: VR_HUD_GEOMETRY.PERF_BTN_WIDTH_M,
        height: VR_HUD_GEOMETRY.PERF_BTN_HEIGHT_M,
        labelWidth: VR_HUD_TYPOGRAPHY.COMPACT_BTN_LABEL_WIDTH_M,
        labelHeight: VR_HUD_TYPOGRAPHY.COMPACT_BTN_LABEL_HEIGHT_M,
        labelFontSizePx: VR_HUD_TYPOGRAPHY.COMPACT_BTN_FONT_PX,
        labelCanvasWidth: VR_HUD_TYPOGRAPHY.COMPACT_BTN_CANVAS_WIDTH,
        backgroundColor: VR_HUD_COLORS.BUTTON_SURFACE,
        borderColor: VR_HUD_COLORS.ACCENT_TURQUESA_BRIGHT,
        ownedTextures: this.ownedTextures ?? [],
      });
      this.perfBtnEl = perfToggleBtn;
      updatePerformanceButtonVisual(this, initialPerfOn);

      perfToggleBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        setPerformanceConfirmationState(this, true);
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
      });

      const initialReticlePrefs = resolveReticlePrefs().getPreferences();

      const fuseSlider = createHudBarSliderGroup({
        groupId: VR_HUD_ELEMENT_IDS.RETICLE_FUSE_SLIDER_GROUP,
        downId: VR_HUD_ELEMENT_IDS.RETICLE_FUSE_DOWN_BTN,
        upId: VR_HUD_ELEMENT_IDS.RETICLE_FUSE_UP_BTN,
        barIdPrefix: VR_HUD_ELEMENT_IDS.RETICLE_FUSE_BAR_PREFIX,
        actionPrefix: "reticle-fuse",
        yPos: VR_HUD_GEOMETRY.RETICLE_FUSE_Y_M,
        accentColor: VR_HUD_COLORS.ACCENT_TURQUESA,
        range: RETICLE_FUSE_RANGE,
        initialValue: initialReticlePrefs.fuseTimeoutMs,
        formatLabel: (ms) =>
          `${VR_HUD_DICTIONARY.RETICLE_FUSE_LABEL}: ${(ms / 1000).toFixed(1)}${VR_HUD_DICTIONARY.SLIDER_SECONDS_SUFFIX}`,
        onSelectValue: (ms) => {
          resolveReticlePrefs().setFuseTimeoutMs(ms);
          emitReticlePrefsUpdate();
        },
        onStep: (delta) => {
          const current = resolveReticlePrefs().getPreferences().fuseTimeoutMs;
          const next = stepSteppedRangeValue(current, delta, RETICLE_FUSE_RANGE);
          resolveReticlePrefs().setFuseTimeoutMs(next);
          emitReticlePrefsUpdate();
        },
      });

      const sizeSlider = createHudBarSliderGroup({
        groupId: VR_HUD_ELEMENT_IDS.RETICLE_SIZE_SLIDER_GROUP,
        downId: VR_HUD_ELEMENT_IDS.RETICLE_SIZE_DOWN_BTN,
        upId: VR_HUD_ELEMENT_IDS.RETICLE_SIZE_UP_BTN,
        barIdPrefix: VR_HUD_ELEMENT_IDS.RETICLE_SIZE_BAR_PREFIX,
        actionPrefix: "reticle-size",
        yPos: VR_HUD_GEOMETRY.RETICLE_SIZE_Y_M,
        accentColor: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
        range: RETICLE_SIZE_RANGE,
        initialValue: initialReticlePrefs.sizeMultiplier,
        formatLabel: (mult) =>
          `${VR_HUD_DICTIONARY.RETICLE_SIZE_LABEL}: ${Math.round(mult * 100)}${VR_HUD_DICTIONARY.SLIDER_PERCENT_SUFFIX}`,
        onSelectValue: (mult) => {
          resolveReticlePrefs().setSizeMultiplier(mult);
          emitReticlePrefsUpdate();
        },
        onStep: (delta) => {
          const current = resolveReticlePrefs().getPreferences().sizeMultiplier;
          const next = stepSteppedRangeValue(current, delta, RETICLE_SIZE_RANGE);
          resolveReticlePrefs().setSizeMultiplier(next);
          emitReticlePrefsUpdate();
        },
      });

      reticleGroupEl.append(
        perfRowLabelGroup,
        perfToggleBtn,
        fuseSlider.groupEl,
        sizeSlider.groupEl,
      );

      // In-HUD confirmation sub-panel before reloading active room on Modo ligero change
      const perfConfirmGroupEl = document.createElement("a-entity");
      perfConfirmGroupEl.setAttribute("id", VR_HUD_ELEMENT_IDS.PERF_CONFIRM_GROUP);
      perfConfirmGroupEl.setAttribute("visible", "false");
      this.perfConfirmGroupEl = perfConfirmGroupEl;

      const confirmTitleEl = createAspectMatchedTextPlane({
        id: VR_HUD_ELEMENT_IDS.PERF_CONFIRM_TITLE,
        value: VR_HUD_DICTIONARY.PERF_CONFIRM_ACTIVATE_TITLE,
        color: VR_HUD_COLORS.ACCENT_CEMPASUCHIL,
        width: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_WIDTH_M,
        height: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_HEIGHT_M,
        fontSizePx: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_FONT_PX,
        fontWeight: "700",
        canvasWidth: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_TITLE_CANVAS_WIDTH,
        position: `0 ${VR_HUD_GEOMETRY.PERF_CONFIRM_TITLE_Y_M} ${VR_HUD_GEOMETRY.UI_RADIAL_CLEARANCE_M}`,
      });
      this.perfConfirmTitleEl = confirmTitleEl;

      const confirmBodyEl = createAspectMatchedTextPlane({
        id: VR_HUD_ELEMENT_IDS.PERF_CONFIRM_BODY,
        value: VR_HUD_DICTIONARY.PERF_CONFIRM_BODY,
        color: VR_HUD_COLORS.TEXT_BONE,
        width: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_BODY_WIDTH_M,
        height: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_BODY_HEIGHT_M,
        fontSizePx: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_BODY_FONT_PX,
        fontWeight: "500",
        canvasWidth: VR_HUD_TYPOGRAPHY.PERF_CONFIRM_BODY_CANVAS_WIDTH,
        maxLines: 3,
        position: `0 ${VR_HUD_GEOMETRY.PERF_CONFIRM_BODY_Y_M} ${VR_HUD_GEOMETRY.UI_RADIAL_CLEARANCE_M}`,
      });

      const confirmBtnTf = computeCurvedHudElementTransform(
        VR_HUD_GEOMETRY.PERF_CONFIRM_BTN_X_M,
        VR_HUD_GEOMETRY.PERF_CONFIRM_BTNS_Y_M,
      );
      const confirmBtn = createHudButtonEntity({
        id: VR_HUD_ELEMENT_IDS.PERF_CONFIRM_BTN,
        action: "confirm-performance",
        label: VR_HUD_DICTIONARY.PERF_CONFIRM_ACTION_LABEL,
        position: confirmBtnTf.position,
        rotation: confirmBtnTf.rotation,
        width: VR_HUD_GEOMETRY.PERF_CONFIRM_BTN_WIDTH_M,
        height: VR_HUD_GEOMETRY.PERF_CONFIRM_BTN_HEIGHT_M,
        labelWidth: VR_HUD_TYPOGRAPHY.COMPACT_BTN_LABEL_WIDTH_M,
        labelHeight: VR_HUD_TYPOGRAPHY.COMPACT_BTN_LABEL_HEIGHT_M,
        labelFontSizePx: VR_HUD_TYPOGRAPHY.COMPACT_BTN_FONT_PX,
        labelCanvasWidth: VR_HUD_TYPOGRAPHY.COMPACT_BTN_CANVAS_WIDTH,
        backgroundColor: VR_HUD_COLORS.TAB_RETICLE_ACTIVE_SURFACE,
        hoverColor: VR_HUD_COLORS.TAB_RETICLE_ACTIVE_HOVER_SURFACE,
        borderColor: VR_HUD_COLORS.ACCENT_TURQUESA_BRIGHT,
        ownedTextures: this.ownedTextures ?? [],
      });

      const cancelBtnTf = computeCurvedHudElementTransform(
        VR_HUD_GEOMETRY.PERF_CANCEL_BTN_X_M,
        VR_HUD_GEOMETRY.PERF_CONFIRM_BTNS_Y_M,
      );
      const cancelBtn = createHudButtonEntity({
        id: VR_HUD_ELEMENT_IDS.PERF_CANCEL_BTN,
        action: "cancel-performance",
        label: VR_HUD_DICTIONARY.PERF_CANCEL_ACTION_LABEL,
        position: cancelBtnTf.position,
        rotation: cancelBtnTf.rotation,
        width: VR_HUD_GEOMETRY.PERF_CONFIRM_BTN_WIDTH_M,
        height: VR_HUD_GEOMETRY.PERF_CONFIRM_BTN_HEIGHT_M,
        labelWidth: VR_HUD_TYPOGRAPHY.COMPACT_BTN_LABEL_WIDTH_M,
        labelHeight: VR_HUD_TYPOGRAPHY.COMPACT_BTN_LABEL_HEIGHT_M,
        labelFontSizePx: VR_HUD_TYPOGRAPHY.COMPACT_BTN_FONT_PX,
        labelCanvasWidth: VR_HUD_TYPOGRAPHY.COMPACT_BTN_CANVAS_WIDTH,
        backgroundColor: VR_HUD_COLORS.BUTTON_SURFACE,
        borderColor: VR_HUD_COLORS.ACCENT_COCHINILLA,
        ownedTextures: this.ownedTextures ?? [],
      });

      confirmBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        setPerformanceConfirmationState(this, false);
        if (this.callbacks.onTogglePerformance) {
          this.callbacks.onTogglePerformance();
        } else {
          resolvePerformancePrefs().toggleMode();
        }
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
        this.el.dispatchEvent?.(
          new CustomEvent(VR_HUD_PERFORMANCE_TOGGLE_EVENT, { bubbles: true }),
        );
      });

      cancelBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        setPerformanceConfirmationState(this, false);
        getSharedSfxPlayer().play(SfxId.TOGGLE_CLICK);
      });

      perfConfirmGroupEl.append(
        confirmTitleEl,
        confirmBodyEl,
        confirmBtn,
        cancelBtn,
      );

      this.unsubscribePerfPrefs?.();
      this.unsubscribePerfPrefs = resolvePerformancePrefs().subscribe((prefs) => {
        updatePerformanceButtonVisual(
          this,
          prefs.mode === PERFORMANCE_MODE.PERFORMANCE,
        );
      });

      this.unsubscribeReticlePrefs?.();
      this.unsubscribeReticlePrefs = resolveReticlePrefs().subscribe((prefs) => {
        fuseSlider.updateVisual(prefs.fuseTimeoutMs);
        sizeSlider.updateVisual(prefs.sizeMultiplier);
      });

      // Top-right circular dismiss medallion
      const dismissArc = computeCurvedHudElementTransform(
        VR_HUD_TYPOGRAPHY.DISMISS_ARC_X_M,
        VR_HUD_TYPOGRAPHY.DISMISS_ARC_Y_M,
        VR_HUD_TYPOGRAPHY.DISMISS_ARC_Z_M,
      );
      const dismissBtn = document.createElement("a-entity");
      dismissBtn.setAttribute("id", VR_HUD_ELEMENT_IDS.DISMISS_BTN);
      dismissBtn.setAttribute("class", "cv-hud-control");
      dismissBtn.setAttribute("cv-interactive-feedback", "");
      dismissBtn.setAttribute("data-action", "dismiss-hud");
      dismissBtn.setAttribute("position", dismissArc.position);
      dismissBtn.setAttribute("rotation", dismissArc.rotation);
      dismissBtn.setAttribute(
        "geometry",
        `primitive: circle; radius: ${VR_HUD_GEOMETRY.DISMISS_RADIUS_M}; segments: ${VR_HUD_GEOMETRY.DISMISS_SEGMENTS}`,
      );
      setHudSurfaceColors(dismissBtn, {
        shader: "flat",
        color: VR_HUD_COLORS.ACCENT_COCHINILLA,
        hoverColor: VR_HUD_COLORS.ACCENT_COCHINILLA_HOVER,
      });
      bindHudHoverHighlight(dismissBtn);

      const dismissOuterRing = document.createElement("a-ring");
      dismissOuterRing.setAttribute(
        "radius-inner",
        String(VR_HUD_GEOMETRY.DISMISS_RADIUS_M + 0.002),
      );
      dismissOuterRing.setAttribute(
        "radius-outer",
        String(VR_HUD_GEOMETRY.DISMISS_RADIUS_M + 0.009),
      );
      dismissOuterRing.setAttribute(
        "segments-theta",
        String(VR_HUD_GEOMETRY.DISMISS_SEGMENTS),
      );
      dismissOuterRing.setAttribute("position", "0 0 -0.002");
      dismissOuterRing.setAttribute("color", VR_HUD_COLORS.ACCENT_CEMPASUCHIL);
      dismissOuterRing.setAttribute("material", "shader: flat");

      const dismissLabel = createAspectMatchedTextPlane({
        value: VR_HUD_DICTIONARY.DISMISS_LABEL,
        color: VR_HUD_COLORS.TEXT_BONE,
        width: VR_HUD_TYPOGRAPHY.DISMISS_GLYPH_SIZE_M,
        height: VR_HUD_TYPOGRAPHY.DISMISS_GLYPH_SIZE_M,
        fontSizePx: VR_HUD_TYPOGRAPHY.DISMISS_GLYPH_FONT_PX,
        fontWeight: "700",
        canvasWidth: 128,
        paddingX: 8,
        paddingY: 8,
        position: "0 0 0.01",
      });
      dismissBtn.append(dismissOuterRing, dismissLabel);

      dismissBtn.addEventListener?.("click", (evt) => {
        evt?.stopPropagation?.();
        this.dismiss();
      });

      this.chromeInteractiveEls = [backdrop, dismissBtn];
      this.tabInteractiveEls = [audioTabBtn, reticleTabBtn];
      this.sharedInteractiveEls = [
        backdrop,
        audioTabBtn,
        reticleTabBtn,
        dismissBtn,
      ];
      this.audioInteractiveEls = [
        soundToggleBtn,
        musicBars.downBtn,
        ...musicBars.barEls,
        musicBars.upBtn,
        effectsBars.downBtn,
        ...effectsBars.barEls,
        effectsBars.upBtn,
      ];
      this.reticleInteractiveEls = [
        perfToggleBtn,
        fuseSlider.downBtn,
        ...fuseSlider.barEls,
        fuseSlider.upBtn,
        sizeSlider.downBtn,
        ...sizeSlider.barEls,
        sizeSlider.upBtn,
      ];
      this.confirmInteractiveEls = [confirmBtn, cancelBtn];
      this.interactiveEls = [
        ...this.sharedInteractiveEls,
        ...this.audioInteractiveEls,
        ...this.reticleInteractiveEls,
        ...this.confirmInteractiveEls,
      ];
      this.el.append(
        backdrop,
        topFajaTrim,
        bottomFajaTrim,
        leftRail,
        rightRail,
        audioTabBtn,
        reticleTabBtn,
        tabTrackDivider,
        audioGroupEl,
        reticleGroupEl,
        perfConfirmGroupEl,
        dismissBtn,
      );
      applyActiveTabState(this, "AUDIO");

      this.unsubscribeAudioPrefs?.();
      this.unsubscribeAudioPrefs = resolveAudioPrefs().subscribe((prefs) => {
        updateSoundButtonVisual(this, prefs.masterEnabled);
        musicBars.updateVisual(prefs.musicVolume);
        effectsBars.updateVisual(prefs.effectsVolume);
      });

      this.unsubscribeInspection?.();
      this.unsubscribeInspection = getSharedInspectionController().subscribe(
        (state) => {
          if (
            this.isOpen &&
            (state === InspectionState.FOCUSING ||
              state === InspectionState.INSPECTING)
          ) {
            this.dismiss();
          }
        },
      );
    },

    setCallbacks: function (
      this: VrHologramHudComponentInstance,
      callbacks: VrHudActionCallbacks,
    ) {
      this.callbacks = callbacks;
    },

    setEnabled: function (
      this: VrHologramHudComponentInstance,
      enabled: boolean,
    ) {
      this.enabled = enabled;
      if (!enabled && this.isOpen) {
        this.dismiss();
      }
    },

    setRoomTitle: function (
      this: VrHologramHudComponentInstance,
      roomId: RoomId,
    ) {
      this.activeRoomId = roomId;
    },

    setSoundEnabled: function (
      this: VrHologramHudComponentInstance,
      enabled: boolean,
    ) {
      updateSoundButtonVisual(this, enabled);
    },

    setPerformanceModeEnabled: function (
      this: VrHologramHudComponentInstance,
      enabled: boolean,
    ) {
      updatePerformanceButtonVisual(this, enabled);
    },

    summon: function (
      this: VrHologramHudComponentInstance,
      pose?: VrHudCameraPose,
    ) {
      if (!this.enabled) {
        return;
      }

      clearPendingHudDismiss(this);
      this.hudEpoch = (this.hudEpoch ?? 0) + 1;

      getSharedInspectionController().abortActiveInspection();

      const resolvedPose =
        pose ??
        readCameraPoseFromScene(
          this.el.sceneEl ??
            (typeof document !== "undefined"
              ? document.querySelector<HTMLElement>("a-scene")
              : null),
        );
      const transform = calculateHudWorldTransform(resolvedPose);
      this.lastTransform = transform;

      const posAttr = `${transform.position.x} ${transform.position.y} ${transform.position.z}`;
      const rotAttr = `${transform.rotationDeg.x} ${transform.rotationDeg.y} ${transform.rotationDeg.z}`;

      this.el.setAttribute("position", posAttr);
      this.el.setAttribute("rotation", rotAttr);
      if (this.el.object3D?.position) {
        this.el.object3D.position.x = transform.position.x;
        this.el.object3D.position.y = transform.position.y;
        this.el.object3D.position.z = transform.position.z;
      }
      if (this.el.object3D?.rotation) {
        this.el.object3D.rotation.x = 0;
        this.el.object3D.rotation.y = resolvedPose.yawRad;
        this.el.object3D.rotation.z = 0;
      }

      this.el.removeAttribute("animation__hud_out");
      this.el.removeAttribute("animation__hud_sink");
      this.el.setAttribute("visible", "true");
      if (this.el.object3D) {
        this.el.object3D.visible = true;
      }
      this.isOpen = true;
      setPerformanceConfirmationState(this, false);
      getSharedSfxPlayer().play(SfxId.HUD_OPEN);

      const hasAFrame =
        typeof globalThis !== "undefined" &&
        Boolean((globalThis as unknown as { AFRAME?: unknown }).AFRAME);

      if (!hasAFrame) {
        this.el.setAttribute("scale", VR_HUD_VISIBLE_SCALE);
      } else {
        const startY = Number(
          (transform.position.y - VR_HUD_GEOMETRY.ELEVATION_DELTA_M).toFixed(4),
        );
        const startPosAttr = `${transform.position.x} ${startY} ${transform.position.z}`;
        this.el.setAttribute("scale", VR_HUD_HIDDEN_SCALE);
        this.el.setAttribute(
          "animation__hud_in",
          `property: scale; from: ${VR_HUD_HIDDEN_SCALE}; to: ${VR_HUD_VISIBLE_SCALE}; dur: ${VR_HUD_ANIMATION_DURATION_MS}; easing: easeOutCubic`,
        );
        this.el.setAttribute(
          "animation__hud_rise",
          `property: position; from: ${startPosAttr}; to: ${posAttr}; dur: ${VR_HUD_ANIMATION_DURATION_MS}; easing: easeOutCubic`,
        );
      }
    },

    dismiss: function (this: VrHologramHudComponentInstance) {
      const wasOpen = this.isOpen;
      this.isOpen = false;
      setPerformanceConfirmationState(this, false);
      if (!wasOpen) {
        this.el.setAttribute("visible", "false");
        if (this.el.object3D) {
          this.el.object3D.visible = false;
        }
        return;
      }

      clearPendingHudDismiss(this);
      const epoch = (this.hudEpoch ?? 0) + 1;
      this.hudEpoch = epoch;
      this.isOpen = false;
      getSharedSfxPlayer().play(SfxId.HUD_CLOSE);
      this.el.removeAttribute("animation__hud_in");
      this.el.removeAttribute("animation__hud_rise");

      const hasAFrame =
        typeof globalThis !== "undefined" &&
        Boolean((globalThis as unknown as { AFRAME?: unknown }).AFRAME);

      const finalizeHide = () => {
        if (this.hudEpoch !== epoch || this.isOpen) {
          return;
        }
        clearPendingHudDismiss(this);
        this.el.setAttribute("scale", VR_HUD_HIDDEN_SCALE);
        this.el.setAttribute("visible", "false");
        if (this.el.object3D) {
          this.el.object3D.visible = false;
        }
      };

      if (!hasAFrame) {
        finalizeHide();
      } else {
        this.el.setAttribute(
          "animation__hud_out",
          `property: scale; from: ${VR_HUD_VISIBLE_SCALE}; to: ${VR_HUD_HIDDEN_SCALE}; dur: ${VR_HUD_ANIMATION_DURATION_MS}; easing: easeInCubic`,
        );
        if (this.lastTransform) {
          const sinkY = Number(
            (
              this.lastTransform.position.y - VR_HUD_GEOMETRY.ELEVATION_DELTA_M
            ).toFixed(4),
          );
          const sinkPos = `${this.lastTransform.position.x} ${sinkY} ${this.lastTransform.position.z}`;
          this.el.setAttribute(
            "animation__hud_sink",
            `property: position; to: ${sinkPos}; dur: ${VR_HUD_ANIMATION_DURATION_MS}; easing: easeInCubic`,
          );
        }
        if (typeof this.el.addEventListener === "function") {
          this.hudOutCompleteHandler = finalizeHide;
          this.el.addEventListener("animationcomplete__hud_out", finalizeHide, {
            once: true,
          });
        }
        this.dismissTimer = setTimeout(
          finalizeHide,
          VR_HUD_ANIMATION_DURATION_MS + VR_HUD_DISMISS_BUFFER_MS,
        );
      }

      if (this.callbacks.onDismiss) {
        this.callbacks.onDismiss();
      }
      this.el.dispatchEvent?.(
        new CustomEvent(VR_HUD_DISMISS_EVENT, { bubbles: true }),
      );
    },

    remove: function (this: VrHologramHudComponentInstance) {
      this.hudEpoch = (this.hudEpoch ?? 0) + 1;
      clearPendingHudDismiss(this);
      this.unsubscribeInspection?.();
      this.unsubscribeInspection = null;
      this.unsubscribeAudioPrefs?.();
      this.unsubscribeAudioPrefs = null;
      this.unsubscribeReticlePrefs?.();
      this.unsubscribeReticlePrefs = null;
      this.unsubscribePerfPrefs?.();
      this.unsubscribePerfPrefs = null;
      setHudInteractiveClickable(this, false);
      if (this.ownedTextures) {
        for (const tex of this.ownedTextures) {
          tex.dispose();
        }
        this.ownedTextures = [];
      }
      this.lastTransform = null;
      this.isOpen = false;
      this.isConfirmingPerformance = false;
      this.roomChipEl = null;
      this.soundBtnEl = null;
      this.perfBtnEl = null;
      this.audioGroupEl = null;
      this.reticleGroupEl = null;
      this.perfConfirmGroupEl = null;
      this.perfConfirmTitleEl = null;
      this.tabTrackDividerEl = null;
      this.audioTabBtnEl = null;
      this.reticleTabBtnEl = null;
      this.interactiveEls = [];
      this.chromeInteractiveEls = [];
      this.tabInteractiveEls = [];
      this.audioInteractiveEls = [];
      this.reticleInteractiveEls = [];
      this.confirmInteractiveEls = [];
      this.sharedInteractiveEls = [];
    },
  };
}

export function registerVrHologramHudComponent(): void {
  const globalAframe = (
    globalThis as unknown as {
      AFRAME?: { registerComponent: (name: string, def: unknown) => void };
    }
  ).AFRAME;
  if (globalAframe && typeof globalAframe.registerComponent === "function") {
    globalAframe.registerComponent(
      "cv-vr-hologram-hud",
      createVrHologramHudComponentDefinition(),
    );
  }
}

export function ensureVrHologramHud(sceneEl: HTMLElement): HTMLElement {
  let hudEl = sceneEl.querySelector(
    `#${VR_HUD_ELEMENT_IDS.HUD_ROOT}`,
  ) as HTMLElement | null;
  if (hudEl) {
    return hudEl;
  }

  hudEl = document.createElement("a-entity");
  hudEl.setAttribute("id", VR_HUD_ELEMENT_IDS.HUD_ROOT);
  hudEl.setAttribute("visible", "false");
  hudEl.setAttribute("cv-vr-hologram-hud", "");
  sceneEl.appendChild(hudEl);
  return hudEl;
}

if (typeof globalThis !== "undefined") {
  registerVrHologramHudComponent();
}
