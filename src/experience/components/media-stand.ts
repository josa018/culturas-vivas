import {
  registerAFrameComponent,
  resolveThreeRuntime,
} from "../aframe-runtime";
import { computeContainDimensions } from "../aspect-ratio";
import { estimateBillboardContentHeightPx } from "../canvas-text-renderer";
import {
  computeCenteredMediaCenterY,
  computeSplitControlBarLayout,
  computeStandCloseButtonPosition,
  computeStandFrameLayout,
  computeVideoBadgePosition,
} from "../media-stand-layout";
import {
  CANVAS_TEXT_DEFAULTS,
  INSPECTION_TIMINGS,
  InspectionState,
  RETICLE_TOKENS,
  ROOM_LAYOUT_TOKENS,
  STAND_CONTROLS_WAKE_EVENT,
  STAND_DICTIONARY,
  STAND_DIMENSIONS,
  STAND_MEDIA_WAKE_EVENT,
} from "../constants";
import { MediaCarouselController } from "../media-carousel-controller";
import { resolveStandItemMediaUrl } from "../../shared/room-catalog";
import { getSharedVideoController } from "../shared-video-controller";
import { getSharedSpatialMediaAudio } from "../audio/spatial-media-audio";
import { SfxId } from "../audio/audio-constants";
import { getSharedSfxPlayer } from "../audio/sfx-player";
import { setCanvasTextElement } from "./canvas-text";
import { getSharedInspectionController } from "./inspectable";
import {
  applyMaterialTexture,
  applyMediaPlaneGeometry,
  buildStandDom,
  isStaticSingleStand,
  parseStandItems,
  setSpinnerVisible,
  setToggleClass,
  STAND_VISUAL_TOKENS,
  type MediaStandComponentData,
  type MediaStandComponentInstance,
  type MediaStandDependencies,
  type MediaStandEntity,
  type StandDomElements,
} from "./media-stand-dom";
import {
  animatePanelsEntrance,
  animatePanelsExit,
  applyOverlaidControlsDimState,
  clearPendingStandTransitions,
  moveStandToInspectionCenter,
  restoreGalleryTransform,
  scheduleControlsDim,
  triggerSlidePulse,
  wakeStandControls,
} from "./media-stand-transitions";

export type {
  MediaStandComponentData,
  MediaStandComponentInstance,
  MediaStandDependencies,
  MediaStandEntity,
};

function defaultPrefetchImage(url: string): void {
  if (typeof Image === "undefined" || !url) {
    return;
  }
  const preloader = new Image();
  preloader.crossOrigin = "anonymous";
  preloader.src = url;
}

export function createMediaStandComponentDefinition(
  deps: MediaStandDependencies = {},
) {
  const resolveInspectionController = () =>
    deps.getInspectionController?.() ?? getSharedInspectionController();
  const resolveVideoController = () =>
    deps.getVideoController?.() ?? getSharedVideoController();
  const resolveSpatialMediaAudio = () =>
    deps.getSpatialMediaAudio?.() ?? getSharedSpatialMediaAudio();
  const prefetchImage = deps.prefetchImage ?? defaultPrefetchImage;

  function resolveStandWorldPosition(el: HTMLElement): {
    x: number;
    y: number;
    z: number;
  } {
    const obj3d = (
      el as unknown as {
        object3D?: {
          position?: { x: number; y: number; z: number };
          getWorldPosition?: (target: { x: number; y: number; z: number }) => unknown;
        };
      }
    ).object3D;
    const threeVecCtor = resolveThreeRuntime<{
      Vector3?: new () => { x: number; y: number; z: number };
    }>()?.Vector3;
    if (obj3d && typeof obj3d.getWorldPosition === "function" && threeVecCtor) {
      const worldOut = new threeVecCtor();
      obj3d.getWorldPosition(worldOut);
      if (
        Number.isFinite(worldOut.x) &&
        Number.isFinite(worldOut.y) &&
        Number.isFinite(worldOut.z)
      ) {
        return { x: worldOut.x, y: worldOut.y, z: worldOut.z };
      }
    }
    const objPos = obj3d?.position;
    if (
      objPos &&
      Number.isFinite(objPos.x) &&
      Number.isFinite(objPos.y) &&
      Number.isFinite(objPos.z)
    ) {
      return { x: objPos.x, y: objPos.y, z: objPos.z };
    }
    const rawPos = el.getAttribute("position");
    if (typeof rawPos === "string") {
      const parts = rawPos.trim().split(/\s+/).map(Number);
      if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
        return { x: parts[0], y: parts[1], z: parts[2] };
      }
    }
    return { x: 0, y: ROOM_LAYOUT_TOKENS.STAND_ELEVATION_M, z: -ROOM_LAYOUT_TOKENS.RING_RADIUS_M };
  }

  function applyStandBillboardHeight(
    els: StandDomElements,
    contentHeightM: number,
  ): void {
    const safeContentH = Number.isFinite(contentHeightM) && contentHeightM > 0
      ? contentHeightM
      : STAND_DIMENSIONS.BILLBOARD_CONTENT_HEIGHT_M;
    const cardHeight = Number(
      Math.min(
        STAND_DIMENSIONS.BILLBOARD_HEIGHT_M,
        Math.max(0.22, safeContentH + STAND_DIMENSIONS.BILLBOARD_FRAME_PAD_M),
      ).toFixed(3),
    );
    const innerHeight = Number(
      Math.max(0.18, cardHeight - STAND_DIMENSIONS.BILLBOARD_FRAME_PAD_M).toFixed(3),
    );
    const centerY = Number(
      (STAND_DIMENSIONS.BILLBOARD_TOP_Y_M - cardHeight / 2).toFixed(4),
    );
    // Sync both geometry and mapped height attribute immediately so repeated updates never lag via MutationObserver.
    const bgWidthAttr = Number(els.billboardBg.getAttribute("width"));
    const bgWidth =
      Number.isFinite(bgWidthAttr) && bgWidthAttr > 0
        ? bgWidthAttr
        : STAND_DIMENSIONS.MAX_MEDIA_WIDTH_M + STAND_DIMENSIONS.FRAME_PADDING_M * 2;
    els.billboardBg.setAttribute(
      "geometry",
      `primitive: plane; width: ${bgWidth}; height: ${cardHeight}`,
    );
    els.billboardBg.setAttribute("height", String(cardHeight));
    els.billboardContent.setAttribute(
      "geometry",
      `primitive: plane; width: ${STAND_DIMENSIONS.BILLBOARD_CONTENT_WIDTH_M}; height: ${innerHeight}`,
    );
    els.billboardContent.setAttribute("height", String(innerHeight));
    els.billboard.setAttribute("position", `0 ${centerY} 0.06`);
  }

  function renderCarouselSlide(instance: MediaStandComponentInstance): void {
    const els = instance.elements;
    if (!els) {
      return;
    }

    const isEmpty = instance.carousel.isEmpty();
    const isInspecting = instance.localState === InspectionState.INSPECTING;
    const item = instance.carousel.getCurrentItem();

    if (isEmpty || !item) {
      els.emptyPlaceholder.setAttribute("visible", "true");
      els.videoBadge.setAttribute("visible", "false");
      setSpinnerVisible(els.loadingSpinner, false);
      els.leftPlane.setAttribute("visible", "false");
      els.rightPlane.setAttribute("visible", "false");
      els.leftPlane.removeAttribute("data-stand-media-wake");
      els.rightPlane.removeAttribute("data-stand-media-wake");
      els.leftPlane.removeAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR);
      els.rightPlane.removeAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR);
      setToggleClass(els.leftPlane, "clickable", false);
      setToggleClass(els.controlBarLeft, "clickable", false);
      setToggleClass(els.controlBarRight, "clickable", false);
      els.controlBarLeft.setAttribute("visible", "false");
      els.overlayBackdropLeft.setAttribute("visible", "false");
      els.controlBarRight.setAttribute("visible", "false");
      els.overlayBackdropRight.setAttribute("visible", "false");
      els.billboard.setAttribute("visible", "false");

      for (const btn of [
        els.prevBtn,
        els.nextBtn,
        els.playBtn,
        els.muteBtn,
        els.closeBtn,
      ]) {
        btn.setAttribute("visible", "false");
        setToggleClass(btn, "clickable", false);
      }
      return;
    }

    const staticSingle = isStaticSingleStand(instance);

    els.emptyPlaceholder.setAttribute("visible", "false");

    const isVideo = instance.carousel.isCurrentVideo();
    const isHalfSBS = instance.carousel.isCurrentHalfSBS();
    const effectiveHalfSBS = isHalfSBS && (!isVideo || instance.isPlayingLiveVideo);
    const isVR =
      instance.data.viewMode.toLowerCase() === STAND_VISUAL_TOKENS.VR_MODE_VALUE;

    els.videoBadge.setAttribute("visible", String(!isInspecting && isVideo));
    setSpinnerVisible(
      els.loadingSpinner,
      isInspecting && isVideo && instance.isLoadingVideo,
    );

    const frameLayout = computeStandFrameLayout(staticSingle);
    const dims = computeContainDimensions(
      item.width ?? 0,
      item.height ?? 0,
      frameLayout.maxMediaWidth,
      frameLayout.maxMediaHeight,
    );
    const mediaCenterY = staticSingle
      ? 0
      : computeCenteredMediaCenterY(
          frameLayout.cavityTopY,
          frameLayout.cavityBottomY,
        );

    els.loadingSpinner.setAttribute(
      "position",
      `0 ${mediaCenterY} ${STAND_VISUAL_TOKENS.SPINNER_Z_OFFSET}`,
    );

    const badgePos = computeVideoBadgePosition(dims.width, dims.height);
    els.videoBadge.setAttribute(
      "position",
      `${badgePos.x} ${Number((mediaCenterY + badgePos.y).toFixed(3))} ${badgePos.z}`,
    );

    const stereoLeft = `eye: LEFT; isHalfSBS: ${effectiveHalfSBS}; viewMode: ${instance.data.viewMode}`;
    const stereoRight = `eye: RIGHT; isHalfSBS: ${effectiveHalfSBS}; viewMode: ${instance.data.viewMode}`;

    applyMediaPlaneGeometry(els.leftPlane, dims.width, dims.height);
    els.leftPlane.setAttribute("position", `0 ${mediaCenterY} 0`);
    els.leftPlane.setAttribute("cv-stereo-media", stereoLeft);
    els.leftPlane.setAttribute("visible", "true");
    setToggleClass(els.leftPlane, "clickable", !isInspecting);
    if (isInspecting) {
      els.leftPlane.setAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR, "true");
      els.rightPlane.setAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR, "true");
    } else {
      els.leftPlane.removeAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR);
      els.rightPlane.removeAttribute(RETICLE_TOKENS.MEDIA_HIDE_ATTR);
    }
    if (isInspecting && !staticSingle) {
      els.leftPlane.setAttribute("data-stand-media-wake", "true");
      els.rightPlane.setAttribute("data-stand-media-wake", "true");
    } else {
      els.leftPlane.removeAttribute("data-stand-media-wake");
      els.rightPlane.removeAttribute("data-stand-media-wake");
    }

    const showRightPlane = effectiveHalfSBS && isVR;
    applyMediaPlaneGeometry(els.rightPlane, dims.width, dims.height);
    els.rightPlane.setAttribute("position", `0 ${mediaCenterY} 0`);
    els.rightPlane.setAttribute("cv-stereo-media", stereoRight);
    els.rightPlane.setAttribute("visible", String(showRightPlane));

    if (!isInspecting || !isVideo || !instance.isPlayingLiveVideo) {
      const staticSrc = isVideo
        ? (item.posterUrl ?? "")
        : resolveStandItemMediaUrl(item, instance.data.viewMode);
      applyMaterialTexture(els.leftPlane, null, staticSrc);
      applyMaterialTexture(els.rightPlane, null, staticSrc);
    }

    const showOverlayBar = !staticSingle;
    const showCarouselArrows = showOverlayBar && instance.carousel.getCount() > 1;
    const showVideoControls = isInspecting && isVideo && !staticSingle;
    const splitLayout = computeSplitControlBarLayout(
      showCarouselArrows,
      showVideoControls,
    );

    els.controlBarLeft.setAttribute("visible", String(showOverlayBar));
    els.overlayBackdropLeft.setAttribute("visible", String(showOverlayBar));
    if (showOverlayBar) {
      els.controlBarLeft.setAttribute("scale", INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE);
      els.overlayBackdropLeft.setAttribute("width", String(splitLayout.leftBackdropWidth));
      els.overlayBackdropLeft.setAttribute(
        "geometry",
        `primitive: plane; width: ${splitLayout.leftBackdropWidth}; height: ${STAND_DIMENSIONS.OVERLAY_BACKDROP_HEIGHT_M}`,
      );
      els.overlayBackdropLeft.setAttribute(
        "position",
        `${splitLayout.leftBackdropX} 0 -0.01`,
      );
      const wakeLeftWidth = Number(
        (splitLayout.leftBackdropWidth + STAND_DIMENSIONS.RETICLE_WAKE_PAD_X_M).toFixed(3),
      );
      els.reticleWakeLeft.setAttribute("width", String(wakeLeftWidth));
      els.reticleWakeLeft.setAttribute(
        "geometry",
        `primitive: plane; width: ${wakeLeftWidth}; height: ${STAND_DIMENSIONS.RETICLE_WAKE_HEIGHT_M}`,
      );
      els.reticleWakeLeft.setAttribute(
        "position",
        `${splitLayout.leftBackdropX} 0 ${STAND_DIMENSIONS.RETICLE_WAKE_Z_OFFSET_M}`,
      );
    }
    els.counterText.setAttribute("visible", String(showOverlayBar));
    if (showOverlayBar) {
      els.counterText.setAttribute("position", `${splitLayout.counterX} 0 0.02`);
      setCanvasTextElement(els.counterText, {
        mode: "label",
        value: instance.carousel.getCounterLabel(),
        align: "center",
        baseline: "middle",
        color: STAND_VISUAL_TOKENS.COUNTER_TEXT_COLOR,
        fontSizePx: STAND_VISUAL_TOKENS.COUNTER_FONT_PX,
        fontWeight: "700",
        canvasWidth: STAND_VISUAL_TOKENS.COUNTER_CANVAS_WIDTH,
        canvasHeight: STAND_VISUAL_TOKENS.COUNTER_CANVAS_HEIGHT,
        maxLines: 1,
      });
    }
    els.prevBtn.setAttribute("visible", String(showCarouselArrows));
    els.nextBtn.setAttribute("visible", String(showCarouselArrows));
    const closePos = computeStandCloseButtonPosition(staticSingle);
    els.closeBtn.setAttribute(
      "position",
      `${closePos.x} ${closePos.y} ${closePos.z}`,
    );
    els.closeBtn.setAttribute("visible", String(isInspecting));
    setToggleClass(els.prevBtn, "clickable", isInspecting && showCarouselArrows);
    setToggleClass(els.nextBtn, "clickable", isInspecting && showCarouselArrows);
    setToggleClass(els.closeBtn, "clickable", isInspecting);

    els.controlBarRight.setAttribute("visible", String(splitLayout.showRightCluster));
    els.overlayBackdropRight.setAttribute("visible", String(splitLayout.showRightCluster));
    if (splitLayout.showRightCluster) {
      els.controlBarRight.setAttribute("scale", INSPECTION_TIMINGS.PANEL_VISIBLE_SCALE);
    }
    els.playBtn.setAttribute("visible", String(splitLayout.showRightCluster));
    els.muteBtn.setAttribute("visible", String(splitLayout.showRightCluster));
    setToggleClass(els.playBtn, "clickable", splitLayout.showRightCluster);
    setToggleClass(els.muteBtn, "clickable", splitLayout.showRightCluster);

    const playLabelEl = els.playBtn.querySelector<HTMLElement>(
      ".cv-stand-play-btn-label",
    );
    if (playLabelEl) {
      setCanvasTextElement(playLabelEl, {
        mode: "label",
        value: instance.carousel.isPlaying()
          ? STAND_DICTIONARY.PAUSE_ICON
          : STAND_DICTIONARY.PLAY_ICON,
        align: "center",
        baseline: "middle",
        color: STAND_VISUAL_TOKENS.CONTROL_TEXT_COLOR,
        fontSizePx: STAND_VISUAL_TOKENS.BUTTON_GLYPH_FONT_PX,
        fontWeight: "700",
        canvasWidth: 128,
        canvasHeight: 128,
        maxLines: 1,
      });
    }
    const muteLabelEl = els.muteBtn.querySelector<HTMLElement>(
      ".cv-stand-mute-btn-label",
    );
    if (muteLabelEl) {
      setCanvasTextElement(muteLabelEl, {
        mode: "label",
        value: instance.carousel.isMuted()
          ? STAND_DICTIONARY.MUTE_ICON
          : STAND_DICTIONARY.UNMUTE_ICON,
        align: "center",
        baseline: "middle",
        color: STAND_VISUAL_TOKENS.CONTROL_TEXT_COLOR,
        fontSizePx: STAND_VISUAL_TOKENS.BUTTON_GLYPH_FONT_PX,
        fontWeight: "700",
        canvasWidth: 128,
        canvasHeight: 128,
        maxLines: 1,
      });
    }

    const showBillboard = isInspecting && !staticSingle;
    els.billboard.setAttribute("visible", String(showBillboard));
    if (!showBillboard) {
      return;
    }
    const cleanCreator = item.creatorName.trim();
    const estimatedPx = estimateBillboardContentHeightPx({
      canvasWidth: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_WIDTH,
      maxCanvasHeight: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_HEIGHT,
      title: item.title,
      creatorName: cleanCreator,
      description: item.description,
      paddingX: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_X_PX,
      paddingY: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_Y_PX,
    });
    const estimatedContentH = Number(
      (
        STAND_DIMENSIONS.BILLBOARD_CONTENT_WIDTH_M *
        (estimatedPx / CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_WIDTH)
      ).toFixed(3),
    );
    setCanvasTextElement(els.billboardContent, {
      mode: "billboard",
      value: item.title,
      creatorName: cleanCreator,
      description: item.description,
      color: STAND_VISUAL_TOKENS.MEDIA_TITLE_COLOR,
      backgroundColor: CANVAS_TEXT_DEFAULTS.BILLBOARD_BG_COLOR,
      canvasWidth: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_WIDTH,
      canvasHeight: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_HEIGHT,
      paddingX: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_X_PX,
      paddingY: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_Y_PX,
      autoHeight: true,
    });
    // Preserve runtime Canvas2D height measured via cv-billboard-resized across duplicate re-renders (e.g. syncSlideMediaPlayback).
    const activeBillboardKey = els.billboardContent.getAttribute("cv-canvas-text");
    if (
      activeBillboardKey &&
      instance.resolvedBillboardContentKey === activeBillboardKey &&
      instance.resolvedBillboardHeightM !== null
    ) {
      applyStandBillboardHeight(els, instance.resolvedBillboardHeightM);
    } else {
      instance.resolvedBillboardContentKey = null;
      instance.resolvedBillboardHeightM = null;
      applyStandBillboardHeight(els, estimatedContentH);
    }
  }

  async function syncSlideMediaPlayback(
    instance: MediaStandComponentInstance,
  ): Promise<void> {
    const videoController = resolveVideoController();
    const item = instance.carousel.getCurrentItem();

    if (
      instance.localState !== InspectionState.INSPECTING ||
      !item ||
      !instance.carousel.isCurrentVideo()
    ) {
      if (instance.ownsActiveVideo) {
        videoController.stopAndRelease();
        instance.ownsActiveVideo = false;
      }
      instance.isLoadingVideo = false;
      instance.isPlayingLiveVideo = false;
      instance.carousel.setPlaying(false);
      renderCarouselSlide(instance);
      return;
    }

    const activeSlideId = item.id;
    const epoch = instance.transitionEpoch;
    instance.ownsActiveVideo = true;
    instance.isLoadingVideo = true;
    instance.isPlayingLiveVideo = false;
    renderCarouselSlide(instance);
    resolveSpatialMediaAudio().setStandWorldPosition(
      instance.inspectionTargetPosition ?? resolveStandWorldPosition(instance.el),
    );
    const texture = await videoController.playVideo(item.mediaUrl);

    if (
      instance.transitionEpoch !== epoch ||
      instance.localState !== InspectionState.INSPECTING ||
      instance.carousel.getCurrentItem()?.id !== activeSlideId
    ) {
      return;
    }

    instance.isLoadingVideo = false;
    instance.isPlayingLiveVideo = Boolean(texture);
    instance.carousel.setPlaying(videoController.isPlaying());
    instance.carousel.setMuted(videoController.isMuted());

    if (instance.elements) {
      const isHalfSBS = instance.carousel.isCurrentHalfSBS();
      const isVR =
        instance.data.viewMode.toLowerCase() === STAND_VISUAL_TOKENS.VR_MODE_VALUE;
      const fallbackPoster = item.posterUrl ?? "";
      applyMaterialTexture(instance.elements.leftPlane, texture, fallbackPoster);
      if (isHalfSBS && isVR && texture) {
        applyMaterialTexture(instance.elements.rightPlane, texture, fallbackPoster);
      } else {
        applyMaterialTexture(instance.elements.rightPlane, null, "");
      }
    }
    renderCarouselSlide(instance);
  }

  function prefetchNextSlideAsset(instance: MediaStandComponentInstance): void {
    const nextUrl = instance.carousel.getNextPrefetchUrl();
    if (nextUrl) {
      prefetchImage(nextUrl);
    }
  }

  async function stepSlide(
    instance: MediaStandComponentInstance,
    direction: 1 | -1,
  ): Promise<void> {
    if (
      instance.carousel.isEmpty() ||
      instance.localState !== InspectionState.INSPECTING
    ) {
      return;
    }
    instance.isLoadingVideo = false;
    instance.isPlayingLiveVideo = false;
    if (direction === 1) {
      instance.carousel.next();
    } else {
      instance.carousel.prev();
    }
    getSharedSfxPlayer().play(SfxId.CAROUSEL_STEP);
    renderCarouselSlide(instance);
    wakeStandControls(instance, true);
    triggerSlidePulse(instance);
    prefetchNextSlideAsset(instance);
    await syncSlideMediaPlayback(instance);
  }

  return {
    schema: {
      roomId: { type: "string", default: "" },
      standId: { type: "string", default: "" },
      label: { type: "string", default: "" },
      accentColor: { type: "string", default: "#D99B26" },
      viewMode: { type: "string", default: "vr" },
      galleryPosition: { type: "vec3", default: { x: 0, y: 0, z: 0 } },
      galleryRotation: { type: "vec3", default: { x: 0, y: 0, z: 0 } },
      itemsJson: { type: "string", default: "[]" },
    },

    init: function (this: MediaStandComponentInstance) {
      this.exhibitId = `${this.data.roomId}:${this.data.standId}`;
      this.carousel = new MediaCarouselController(
        parseStandItems(this.el, this.data.itemsJson),
      );
      this.localState = InspectionState.IDLE;
      this.ownsActiveVideo = false;
      this.isLoadingVideo = false;
      this.isPlayingLiveVideo = false;
      this.cleanupListeners = [];
      this.transitionEpoch = 0;
      this.panelDelayTimer = null;
      this.panelSettleTimer = null;
      this.hidePanelTimer = null;
      this.controlsDimTimer = null;
      this.isControlsDimmed = false;
      this.isHoveringControls = false;
      this.panelInCompleteHandler = null;
      this.panelOutCompleteHandler = null;
      this.resolvedBillboardContentKey = null;
      this.resolvedBillboardHeightM = null;

      this.elements = buildStandDom(
        this.el,
        this.data.accentColor,
        this.data.label,
        isStaticSingleStand(this),
      );
      applyOverlaidControlsDimState(this, false);

      const bindClick = (el: HTMLElement, handler: () => void) => {
        const listener = (evt: Event) => {
          evt.stopPropagation();
          handler();
        };
        el.addEventListener("click", listener);
        this.cleanupListeners.push(() => el.removeEventListener("click", listener));
      };

      const bindTextureReady = (plane: HTMLElement) => {
        const readyListener = () => {
          plane.setAttribute("color", "#ffffff");
          plane.setAttribute("material", "shader: flat; color: #ffffff");
        };
        plane.addEventListener("materialtextureloaded", readyListener);
        this.cleanupListeners.push(() =>
          plane.removeEventListener("materialtextureloaded", readyListener),
        );
      };

      bindTextureReady(this.elements.leftPlane);
      bindTextureReady(this.elements.rightPlane);

      bindClick(this.elements.leftPlane, () => {
        if (this.localState === InspectionState.IDLE && !this.carousel.isEmpty()) {
          void this.inspect();
        }
      });
      bindClick(this.elements.prevBtn, () => {
        if (this.localState === InspectionState.INSPECTING) {
          void this.prevSlide();
        }
      });
      bindClick(this.elements.nextBtn, () => {
        if (this.localState === InspectionState.INSPECTING) {
          void this.nextSlide();
        }
      });
      bindClick(this.elements.playBtn, () => {
        if (this.localState === InspectionState.INSPECTING) {
          void this.togglePlay();
        }
      });
      bindClick(this.elements.muteBtn, () => {
        if (this.localState === InspectionState.INSPECTING) {
          this.toggleMute();
        }
      });
      bindClick(this.elements.closeBtn, () => {
        if (this.localState === InspectionState.INSPECTING) {
          this.returnToGallery();
        }
      });

      const onControlsWakeEvent = (evt: Event) => {
        if (this.localState !== InspectionState.INSPECTING) {
          return;
        }
        const active = Boolean(
          (evt as CustomEvent<{ active?: boolean }>).detail?.active,
        );
        this.isHoveringControls = active;
        if (active) {
          wakeStandControls(this, false);
        } else {
          scheduleControlsDim(this, this.transitionEpoch);
        }
      };
      for (const bar of [
        this.elements.controlBarLeft,
        this.elements.controlBarRight,
      ]) {
        bar.addEventListener(STAND_CONTROLS_WAKE_EVENT, onControlsWakeEvent);
        this.cleanupListeners.push(() =>
          bar.removeEventListener(STAND_CONTROLS_WAKE_EVENT, onControlsWakeEvent),
        );
      }

      const onHoverEnter = () => {
        if (this.localState !== InspectionState.INSPECTING) {
          return;
        }
        this.isHoveringControls = true;
        wakeStandControls(this, false);
      };
      const onHoverLeave = () => {
        if (this.localState !== InspectionState.INSPECTING) {
          return;
        }
        this.isHoveringControls = false;
        scheduleControlsDim(this, this.transitionEpoch);
      };
      for (const hoverEl of [
        this.elements.prevBtn,
        this.elements.nextBtn,
        this.elements.playBtn,
        this.elements.muteBtn,
        this.elements.overlayBackdropLeft,
        this.elements.overlayBackdropRight,
        this.elements.reticleWakeLeft,
        this.elements.reticleWakeRight,
      ]) {
        hoverEl.addEventListener("mouseenter", onHoverEnter);
        hoverEl.addEventListener("mouseleave", onHoverLeave);
        this.cleanupListeners.push(() => {
          hoverEl.removeEventListener("mouseenter", onHoverEnter);
          hoverEl.removeEventListener("mouseleave", onHoverLeave);
        });
      }

      const onMediaWake = (evt: Event) => {
        if (this.localState !== InspectionState.INSPECTING) {
          return;
        }
        evt.stopPropagation();
        wakeStandControls(this, true);
      };
      for (const plane of [
        this.elements.leftPlane,
        this.elements.rightPlane,
      ]) {
        plane.addEventListener(STAND_MEDIA_WAKE_EVENT, onMediaWake);
        this.cleanupListeners.push(() =>
          plane.removeEventListener(STAND_MEDIA_WAKE_EVENT, onMediaWake),
        );
      }

      const billboardResizeListener = (evt: Event) => {
        const detail = (evt as CustomEvent<{ height?: number }>).detail;
        if (this.elements && typeof detail?.height === "number" && Number.isFinite(detail.height) && detail.height > 0) {
          this.resolvedBillboardContentKey =
            this.elements.billboardContent.getAttribute("cv-canvas-text");
          this.resolvedBillboardHeightM = detail.height;
          applyStandBillboardHeight(this.elements, detail.height);
        }
      };
      this.elements.billboardContent.addEventListener(
        "cv-billboard-resized",
        billboardResizeListener,
      );
      this.cleanupListeners.push(() =>
        this.elements?.billboardContent.removeEventListener(
          "cv-billboard-resized",
          billboardResizeListener,
        ),
      );

      const controller = resolveInspectionController();
      this.unsubscribeInspection = controller.subscribe((_state, activeExhibit) => {
        if (
          activeExhibit?.id !== this.exhibitId &&
          this.localState !== InspectionState.IDLE
        ) {
          clearPendingStandTransitions(this);
          const epoch = ++this.transitionEpoch;
          if (this.ownsActiveVideo) {
            resolveVideoController().stopAndRelease();
            this.ownsActiveVideo = false;
          }
          this.isLoadingVideo = false;
          this.isPlayingLiveVideo = false;
          this.isHoveringControls = false;
          this.carousel.reset();
          this.localState = InspectionState.IDLE;
          restoreGalleryTransform(this);
          renderCarouselSlide(this);
          applyOverlaidControlsDimState(this, false);
          animatePanelsExit(this, epoch);
        }
      });

      const videoCtrl = resolveVideoController();
      const unsubscribeVideoState = videoCtrl.subscribeStateChange?.(() => {
        if (
          this.localState === InspectionState.INSPECTING &&
          this.carousel.isCurrentVideo()
        ) {
          this.carousel.setMuted(videoCtrl.isMuted());
          renderCarouselSlide(this);
          applyOverlaidControlsDimState(this, this.isControlsDimmed);
        }
      });
      if (unsubscribeVideoState) {
        this.cleanupListeners.push(unsubscribeVideoState);
      }

      renderCarouselSlide(this);
    },

    update: function (
      this: MediaStandComponentInstance,
      oldData: Partial<MediaStandComponentData>,
    ) {
      if (oldData.viewMode !== undefined && oldData.viewMode !== this.data.viewMode) {
        renderCarouselSlide(this);
      }
      if (oldData.itemsJson !== undefined && oldData.itemsJson !== this.data.itemsJson) {
        this.carousel = new MediaCarouselController(
          parseStandItems(this.el, this.data.itemsJson),
        );
        renderCarouselSlide(this);
      }
    },

    remove: function (this: MediaStandComponentInstance) {
      this.transitionEpoch++;
      clearPendingStandTransitions(this);
      for (const cleanup of this.cleanupListeners) {
        cleanup();
      }
      this.cleanupListeners = [];
      this.unsubscribeInspection?.();
      this.unsubscribeInspection = null;

      if (this.ownsActiveVideo) {
        resolveVideoController().stopAndRelease();
        this.ownsActiveVideo = false;
      }
      this.isLoadingVideo = false;
      this.isPlayingLiveVideo = false;
    },

    getLocalState: function (this: MediaStandComponentInstance) {
      return this.localState;
    },

    inspect: async function (this: MediaStandComponentInstance) {
      if (this.carousel.isEmpty() || this.localState === InspectionState.INSPECTING) {
        return;
      }

      const controller = resolveInspectionController();
      if (!controller.focus(this.exhibitId)) {
        return;
      }

      clearPendingStandTransitions(this);
      const epoch = ++this.transitionEpoch;
      this.localState = InspectionState.INSPECTING;
      this.isHoveringControls = false;
      controller.completeFocus();
      getSharedSfxPlayer().play(SfxId.STAND_OPEN);
      moveStandToInspectionCenter(this, controller);
      renderCarouselSlide(this);
      wakeStandControls(this, true);
      animatePanelsEntrance(this, epoch);
      prefetchNextSlideAsset(this);
      await syncSlideMediaPlayback(this);
    },

    returnToGallery: function (this: MediaStandComponentInstance) {
      if (this.localState === InspectionState.IDLE) {
        return;
      }

      clearPendingStandTransitions(this);
      const epoch = ++this.transitionEpoch;
      const controller = resolveInspectionController();
      controller.return();
      controller.completeReturn();

      if (this.ownsActiveVideo) {
        resolveVideoController().stopAndRelease();
        this.ownsActiveVideo = false;
      }

      this.isLoadingVideo = false;
      this.isPlayingLiveVideo = false;
      this.isHoveringControls = false;
      this.carousel.reset();
      this.inspectionTargetPosition = null;
      this.localState = InspectionState.IDLE;
      getSharedSfxPlayer().play(SfxId.STAND_CLOSE);
      restoreGalleryTransform(this);
      renderCarouselSlide(this);
      applyOverlaidControlsDimState(this, false);
      animatePanelsExit(this, epoch);
    },

    nextSlide: async function (this: MediaStandComponentInstance) {
      await stepSlide(this, 1);
    },

    prevSlide: async function (this: MediaStandComponentInstance) {
      await stepSlide(this, -1);
    },

    togglePlay: async function (this: MediaStandComponentInstance) {
      if (!this.carousel.isCurrentVideo() || this.localState !== InspectionState.INSPECTING) {
        return;
      }
      const videoController = resolveVideoController();
      const nowPlaying = await videoController.togglePause();
      this.carousel.setPlaying(nowPlaying);
      this.carousel.setMuted(videoController.isMuted());
      renderCarouselSlide(this);
      wakeStandControls(this, true);
    },

    toggleMute: function (this: MediaStandComponentInstance) {
      if (!this.carousel.isCurrentVideo() || this.localState !== InspectionState.INSPECTING) {
        return;
      }
      const videoController = resolveVideoController();
      const nowMuted = videoController.toggleMute();
      this.carousel.setMuted(nowMuted);
      renderCarouselSlide(this);
      wakeStandControls(this, true);
    },
  };
}

export function registerMediaStandComponent(): void {
  registerAFrameComponent(
    "cv-media-stand",
    createMediaStandComponentDefinition(),
    { skipIfRegistered: true },
  );
}

registerMediaStandComponent();
export { INSPECTION_TIMINGS };
