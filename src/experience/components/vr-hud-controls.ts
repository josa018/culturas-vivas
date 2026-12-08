import {
  VR_HUD_COLORS,
  VR_HUD_DICTIONARY,
  VR_HUD_GEOMETRY,
  VR_HUD_TYPOGRAPHY,
} from "../constants";
import {
  createCanvasTextureFromDrawer,
  renderHudIconGlyph,
  type HudIconId,
  type ProceduralHudTexture,
} from "../faja-pattern-renderer";
import {
  computeAspectMatchedCanvasHeight,
  computeSteppedBarState,
  type SteppedBarRangeConfig,
} from "../hud-bar-slider";
import { createCanvasTextPlane, setCanvasTextElement } from "./canvas-text";
import {
  bindProceduralTexture,
  computeCurvedHudElementTransform,
} from "./vr-hud-geometry";

const HUD_CONTROL_TOKENS = {
  MIN_CANVAS_HEIGHT_PX: 128,
  ICON_CANVAS_SIZE_PX: 96,
  ACCENT_BAR_HEIGHT_M: 0.014,
  STEP_BORDER_HEIGHT_M: 0.012,
  STEP_CANVAS_WIDTH_PX: 128,
  DEFAULT_PADDING_X: 16,
  DEFAULT_PADDING_Y: 10,
  STEP_PADDING_PX: 8,
} as const;

export function createAspectMatchedTextPlane(options: {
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
    HUD_CONTROL_TOKENS.MIN_CANVAS_HEIGHT_PX,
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
    paddingX: options.paddingX ?? HUD_CONTROL_TOKENS.DEFAULT_PADDING_X,
    paddingY: options.paddingY ?? HUD_CONTROL_TOKENS.DEFAULT_PADDING_Y,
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

export function setHudSurfaceColors(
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

export function bindHudHoverHighlight(el: HTMLElement): void {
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

export function createHudButtonEntity(options: {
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
  listenerCleanups?: Array<() => void>;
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
  setHudSurfaceColors(btn, {
    shader: "lambert",
    color: options.backgroundColor,
    hoverColor: options.hoverColor ?? VR_HUD_COLORS.BUTTON_HOVER_SURFACE,
  });
  bindHudHoverHighlight(btn);

  const accentBar = document.createElement("a-plane");
  accentBar.setAttribute("class", "cv-hud-btn-accent");
  accentBar.setAttribute("width", String(width));
  accentBar.setAttribute("height", String(HUD_CONTROL_TOKENS.ACCENT_BAR_HEIGHT_M));
  accentBar.setAttribute(
    "position",
    `0 ${Number((height / 2 - HUD_CONTROL_TOKENS.ACCENT_BAR_HEIGHT_M / 2).toFixed(4))} ${depth / 2 + 0.004}`,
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
    const iconTex = createCanvasTextureFromDrawer(
      HUD_CONTROL_TOKENS.ICON_CANVAS_SIZE_PX,
      HUD_CONTROL_TOKENS.ICON_CANVAS_SIZE_PX,
      (ctx) =>
        renderHudIconGlyph(
          ctx,
          options.iconId!,
          options.borderColor,
          HUD_CONTROL_TOKENS.ICON_CANVAS_SIZE_PX,
        ),
    );
    bindProceduralTexture(
      iconEl,
      iconTex,
      options.ownedTextures,
      options.listenerCleanups,
    );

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

export function createHudTabButton(options: {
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
  bottomIndicator.setAttribute(
    "height",
    String(HUD_CONTROL_TOKENS.ACCENT_BAR_HEIGHT_M),
  );
  bottomIndicator.setAttribute(
    "position",
    `0 ${Number((-options.height / 2 + HUD_CONTROL_TOKENS.ACCENT_BAR_HEIGHT_M / 2).toFixed(4))} 0.004`,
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

export function setTabButtonSelected(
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
      HUD_CONTROL_TOKENS.MIN_CANVAS_HEIGHT_PX,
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
      paddingX: HUD_CONTROL_TOKENS.DEFAULT_PADDING_X,
      paddingY: HUD_CONTROL_TOKENS.DEFAULT_PADDING_Y,
      maxLines: 1,
    });
  }
}

export function setToggleButtonStyle(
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

export function setAspectMatchedButtonLabel(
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
    HUD_CONTROL_TOKENS.MIN_CANVAS_HEIGHT_PX,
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
    paddingX: HUD_CONTROL_TOKENS.DEFAULT_PADDING_X,
    paddingY: HUD_CONTROL_TOKENS.DEFAULT_PADDING_Y,
    maxLines: 1,
  });
}

export interface HudBarSliderHandle {
  readonly groupEl: HTMLElement;
  readonly downBtn: HTMLElement;
  readonly upBtn: HTMLElement;
  readonly barEls: readonly HTMLElement[];
  readonly updateVisual: (value: number) => void;
}

export function createHudStepButton(options: {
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
  border.setAttribute("height", String(HUD_CONTROL_TOKENS.STEP_BORDER_HEIGHT_M));
  border.setAttribute(
    "position",
    `0 ${Number((size / 2 - HUD_CONTROL_TOKENS.STEP_BORDER_HEIGHT_M / 2).toFixed(4))} ${depth / 2 + 0.004}`,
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
    canvasWidth: HUD_CONTROL_TOKENS.STEP_CANVAS_WIDTH_PX,
    paddingX: HUD_CONTROL_TOKENS.STEP_PADDING_PX,
    paddingY: HUD_CONTROL_TOKENS.STEP_PADDING_PX,
    position: `0 0 ${depth / 2 + 0.009}`,
  });

  btn.append(border, glyphEl);
  return btn;
}

export function createHudBarSliderGroup(options: {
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

  const initialState = computeSteppedBarState(
    options.initialValue,
    options.range,
  );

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
      paddingX: HUD_CONTROL_TOKENS.DEFAULT_PADDING_X,
      paddingY: HUD_CONTROL_TOKENS.DEFAULT_PADDING_Y,
      maxLines: 1,
    });
  };

  updateVisual(options.initialValue);
  groupEl.append(titleEl, downBtn, ...barEls, upBtn);

  return { groupEl, downBtn, upBtn, barEls, updateVisual };
}

export interface HudToggleButtonVisualSpec {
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

export function updateToggleButtonVisual(
  btn: HTMLElement | null | undefined,
  enabled: boolean,
  spec: HudToggleButtonVisualSpec,
  ownedTextures: ProceduralHudTexture[],
  listenerCleanups?: Array<() => void>,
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
    const nextTex = createCanvasTextureFromDrawer(
      HUD_CONTROL_TOKENS.ICON_CANVAS_SIZE_PX,
      HUD_CONTROL_TOKENS.ICON_CANVAS_SIZE_PX,
      (ctx) =>
        renderHudIconGlyph(
          ctx,
          iconId,
          iconColor,
          HUD_CONTROL_TOKENS.ICON_CANVAS_SIZE_PX,
        ),
    );
    bindProceduralTexture(iconEl, nextTex, ownedTextures, listenerCleanups);
  }
}
