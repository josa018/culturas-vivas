import { isAFrameActive } from "../aframe-runtime";
import {
  INSPECTION_TARGET_TOKENS,
  INSPECTION_TIMINGS,
  InspectionState,
  ROOM_CENTER_COORDINATE,
  STAND_ANIMATION_TOKENS,
  type Vector3D,
} from "../constants";
import type { ExhibitInspectionController } from "../inspection-controller";
import {
  isStaticSingleStand,
  STAND_VISUAL_TOKENS,
  type MediaStandComponentInstance,
} from "./media-stand-dom";

export function clearControlsDimTimer(
  instance: MediaStandComponentInstance,
): void {
  if (instance.controlsDimTimer !== null) {
    clearTimeout(instance.controlsDimTimer);
    instance.controlsDimTimer = null;
  }
}

export function applyCanvasLabelOpacity(
  labelEl: Element | null,
  opacity: number,
): void {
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

export function applyOverlaidControlsDimState(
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

export function scheduleControlsDim(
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

export function wakeStandControls(
  instance: MediaStandComponentInstance,
  restartTimer: boolean,
): void {
  applyOverlaidControlsDimState(instance, false);
  clearControlsDimTimer(instance);
  if (restartTimer) {
    scheduleControlsDim(instance, instance.transitionEpoch);
  }
}

export function clearPendingStandTransitions(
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

export function applyTransform(
  el: HTMLElement,
  pos: Vector3D,
  rot: Vector3D,
): void {
  el.setAttribute("position", `${pos.x} ${pos.y} ${pos.z}`);
  el.setAttribute("rotation", `${rot.x} ${rot.y} ${rot.z}`);
}

export function moveStandToInspectionCenter(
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

export function restoreGalleryTransform(
  instance: MediaStandComponentInstance,
): void {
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

export function animatePanelsEntrance(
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
    els.controlBarLeft.setAttribute(
      "scale",
      INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE,
    );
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
  listenerTarget.addEventListener?.(
    "animationcomplete__panel_in",
    settleVisible,
    {
      once: true,
    },
  );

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

export function animatePanelsExit(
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
    els.controlBarLeft.setAttribute(
      "scale",
      INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE,
    );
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

export function triggerSlidePulse(instance: MediaStandComponentInstance): void {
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
