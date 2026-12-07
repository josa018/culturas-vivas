import { ViewMode } from "../../navigation/types";
import {
  DEFAULT_RETICLE_PREFERENCES,
  INSPECTION_TIMINGS,
  InspectionState,
  RENDERER_QUALITY_TOKENS,
  RETICLE_TOKENS,
  STAND_CONTROLS_WAKE_EVENT,
  type ReticleIdleBehavior,
} from "../constants";
import {
  computeReticleDepthTransform,
  computeReticleProgress,
  computeThetaLengthDeg,
  createInitialGazeReticleState,
  createInitialReticleMediaFadeState,
  evaluateMediaEdgeWake,
  evaluateReticleVisibilityMode,
  evaluateWakeZoneHover,
  resetGazeReticleFuse,
  startGazeReticleFuse,
  stepReticleMediaFadeState,
  type GazeReticleState,
  type ReticleMediaFadeState,
  type ReticleVisibilityMode,
  type ReticleVisibleMode,
} from "../gaze-reticle-state";
import { findMatchingElementFromThreeObject } from "../touch-raycaster";
import {
  getSharedReticlePreferencesStore,
  type ReticlePreferencesStore,
} from "../reticle-preferences-store";
import { getSharedInspectionController } from "./inspectable";
import { SfxId } from "../audio/audio-constants";
import { getSharedSfxPlayer } from "../audio/sfx-player";
import { StereoTextureMapper } from "../stereo-mapper";

const RAYCASTER_COMPONENT_NAME = "raycaster";
const COMPONENT_CHANGED_EVENT = "componentchanged";

export interface Vector3PointLike {
  x: number;
  y: number;
  z: number;
  clone?: () => Vector3PointLike;
}

export interface WakeZoneHit {
  readonly distance: number;
  readonly target: Element | null;
  readonly point?: Vector3PointLike | null;
}

export interface MediaHitResult {
  readonly distance: number;
  readonly nearEdge: boolean;
}

export interface GazeReticleDependencies {
  readonly nowMs?: () => number;
  readonly getViewMode?: () => string;
  readonly getInspectionState?: () => InspectionState;
  readonly getRaycasterIntersection?: () => number | null;
  readonly getWakeIntersection?: () => number | null;
  readonly getWakeHit?: () => WakeZoneHit | null;
  readonly getMediaHit?: () => number | null;
  readonly reticlePreferencesStore?: ReticlePreferencesStore;
}

export interface GazeReticleComponentData {
  fuseTimeout: number;
  accentColor: string;
}

interface RaycasterComponentLike {
  data?: {
    interval?: number;
  };
  intersections?: Array<{ distance?: number }>;
  raycaster?: {
    layers?: {
      enable?: (channel: number) => void;
    };
    intersectObjects?: (
      objects: unknown[],
      recursive?: boolean,
    ) => Array<{ distance?: number; object?: unknown; point?: Vector3PointLike }>;
  };
}

export interface GazeReticleEntity extends HTMLElement {
  object3D?: {
    renderOrder?: number;
    traverse?: (cb: (node: unknown) => void) => void;
    worldToLocal?: (vector: Vector3PointLike) => Vector3PointLike;
  };
  sceneEl?: HTMLElement | null;
  components?: {
    raycaster?: RaycasterComponentLike;
  };
}

export interface GazeReticleComponentInstance {
  el: GazeReticleEntity;
  data: GazeReticleComponentData;
  reticleState: GazeReticleState;
  accentColor: string;
  viewMode: string;
  visibilityMode: ReticleVisibilityMode;
  sizeMultiplier: number;
  idleBehavior: ReticleIdleBehavior;
  nonInteractiveSinceMs: number | null;
  mediaFadeState: ReticleMediaFadeState;
  lastAppliedFadeFactor: number;
  isNearMediaEdge: boolean;
  hoveredWakeTarget: Element | null;
  containerEl: HTMLElement | null;
  idleDotEl: HTMLElement | null;
  idleHaloEl: HTMLElement | null;
  progressRingEl: HTMLElement | null;
  confirmRingEl: HTMLElement | null;
  confirmResetTimer: ReturnType<typeof setTimeout> | null;
  unsubscribeReticlePrefs: (() => void) | null;
  cleanupListeners: Array<() => void>;
  taggedNodeCache?: Map<string, GazeReticleEntity[]>;
  cachedCacheRoot?: ParentNode | null;
  cacheObserver?: MutationObserver | null;
  cacheRoomListenerCleanup?: (() => void) | null;
  lastAppliedZ?: number;
  lastAppliedScale?: number;
  init: () => void;
  tick: () => void;
  setViewMode: (viewMode: string) => void;
  setAccentColor: (color: string) => void;
  resetFuse: () => void;
  remove: () => void;
}

/**
 * Ensures the VR gaze raycaster tests left-eye stereo meshes placed on WebXR layer 1.
 */
function syncRaycasterStereoLayer(el: GazeReticleEntity): void {
  const raycasterComp = el.components?.raycaster;
  if (raycasterComp?.data) {
    raycasterComp.data.interval =
      RENDERER_QUALITY_TOKENS.CURSOR_RAYCAST_INTERVAL_MS;
  }
  raycasterComp?.raycaster?.layers?.enable?.(
    StereoTextureMapper.THREE_LAYER_LEFT,
  );
}

function applyRenderOrderToEntity(el: GazeReticleEntity): void {
  if (!el.object3D) {
    return;
  }
  el.object3D.renderOrder = RETICLE_TOKENS.RENDER_ORDER;
  if (typeof el.object3D.traverse === "function") {
    el.object3D.traverse((node: unknown) => {
      if (node && typeof node === "object") {
        (node as { renderOrder?: number }).renderOrder =
          RETICLE_TOKENS.RENDER_ORDER;
      }
    });
  }
}

function buildProgressGeometryAttr(thetaLengthDeg: number): string {
  return `primitive: ring; radiusInner: ${RETICLE_TOKENS.PROGRESS_RING_RADIUS_INNER}; radiusOuter: ${RETICLE_TOKENS.PROGRESS_RING_RADIUS_OUTER}; segmentsTheta: ${RENDERER_QUALITY_TOKENS.CIRCLE_SEGMENTS}; thetaStart: ${RETICLE_TOKENS.PROGRESS_THETA_START_DEG}; thetaLength: ${thetaLengthDeg}`;
}

function isElementAncestorVisible(el: HTMLElement): boolean {
  let current: HTMLElement | null = el;
  while (current) {
    if (current.getAttribute("visible") === "false") {
      return false;
    }
    const obj = (current as unknown as { object3D?: { visible?: boolean } }).object3D;
    if (obj && obj.visible === false) {
      return false;
    }
    current = current.parentElement;
  }
  return true;
}

function readDefaultClickableDistance(el: GazeReticleEntity): number | null {
  const dist = el.components?.raycaster?.intersections?.[0]?.distance;
  return typeof dist === "number" && Number.isFinite(dist) && dist > 0 ? dist : null;
}

function ensureTaggedCacheRoot(
  instance: GazeReticleComponentInstance,
  root: ParentNode,
): Map<string, GazeReticleEntity[]> {
  if (instance.cachedCacheRoot !== root || !instance.taggedNodeCache) {
    instance.cacheObserver?.disconnect();
    instance.cacheObserver = null;
    instance.cacheRoomListenerCleanup?.();
    instance.cacheRoomListenerCleanup = null;
    instance.cachedCacheRoot = root;
    instance.taggedNodeCache = new Map<string, GazeReticleEntity[]>();

    const invalidate = () => {
      instance.taggedNodeCache?.clear();
    };
    if (typeof MutationObserver === "function" && "nodeType" in root) {
      const observer = new MutationObserver(invalidate);
      observer.observe(root as Node, { childList: true, subtree: true });
      instance.cacheObserver = observer;
    }
    if (typeof (root as EventTarget).addEventListener === "function") {
      (root as EventTarget).addEventListener("cv-room-changed", invalidate);
      instance.cacheRoomListenerCleanup = () => {
        (root as EventTarget).removeEventListener("cv-room-changed", invalidate);
      };
    }
  }
  return instance.taggedNodeCache;
}

function readClosestTaggedHit(
  el: GazeReticleEntity,
  attrName: string,
  instance?: GazeReticleComponentInstance,
): WakeZoneHit | null {
  const threeRaycaster = el.components?.raycaster?.raycaster;
  const root: ParentNode | null =
    el.sceneEl ?? (typeof document !== "undefined" ? document : null);
  if (
    !threeRaycaster ||
    typeof threeRaycaster.intersectObjects !== "function" ||
    !root
  ) {
    return null;
  }
  const selector = `[${attrName}='true']`;
  let taggedNodes: GazeReticleEntity[];
  if (instance) {
    const cache = ensureTaggedCacheRoot(instance, root);
    const cached = cache.get(attrName);
    if (cached) {
      taggedNodes = cached;
    } else {
      taggedNodes = Array.from(
        root.querySelectorAll(selector),
      ) as GazeReticleEntity[];
      cache.set(attrName, taggedNodes);
    }
  } else {
    taggedNodes = Array.from(
      root.querySelectorAll(selector),
    ) as GazeReticleEntity[];
  }
  const taggedObjects: unknown[] = [];
  for (const node of taggedNodes) {
    if (node.object3D && isElementAncestorVisible(node)) {
      taggedObjects.push(node.object3D);
    }
  }
  if (taggedObjects.length === 0) {
    return null;
  }
  const hits = threeRaycaster.intersectObjects(taggedObjects, true);
  const firstHit = hits?.[0];
  const dist = firstHit?.distance;
  if (typeof dist !== "number" || !Number.isFinite(dist) || dist <= 0) {
    return null;
  }
  const target = firstHit?.object
    ? findMatchingElementFromThreeObject(firstHit.object, (node) =>
        node.getAttribute(attrName) === "true" ? node : node.closest(selector),
      )
    : null;
  return { distance: dist, target, point: firstHit?.point ?? null };
}

function readDefaultWakeHit(
  el: GazeReticleEntity,
  instance?: GazeReticleComponentInstance,
): WakeZoneHit | null {
  return readClosestTaggedHit(el, "data-reticle-wake", instance);
}

function readDefaultMediaHit(
  el: GazeReticleEntity,
  wasNearEdge: boolean,
  instance?: GazeReticleComponentInstance,
): MediaHitResult | null {
  const hit = readClosestTaggedHit(el, RETICLE_TOKENS.MEDIA_HIDE_ATTR, instance);
  if (!hit) {
    return null;
  }
  const target = hit.target as GazeReticleEntity | null;
  const worldToLocal = target?.object3D?.worldToLocal;
  const point = hit.point;
  if (!target || typeof worldToLocal !== "function" || !point) {
    return { distance: hit.distance, nearEdge: false };
  }
  const widthM = Number(target.getAttribute("width"));
  const heightM = Number(target.getAttribute("height"));
  const localInput: Vector3PointLike =
    typeof point.clone === "function"
      ? point.clone()
      : { x: point.x, y: point.y, z: point.z };
  const localPt = worldToLocal.call(target.object3D, localInput);
  return {
    distance: hit.distance,
    nearEdge: evaluateMediaEdgeWake({
      localX: localPt.x,
      localY: localPt.y,
      widthM,
      heightM,
      wasNearEdge,
    }),
  };
}

function dispatchControlsWakeEvent(target: Element, active: boolean): void {
  target.dispatchEvent(
    new CustomEvent(STAND_CONTROLS_WAKE_EVENT, {
      detail: { active },
      bubbles: true,
    }),
  );
}

function applyVisibilityStyle(
  instance: GazeReticleComponentInstance,
  mode: ReticleVisibilityMode,
  fadeFactor: number = 1,
  fallbackVisibleMode: ReticleVisibleMode = "GUIDE",
): void {
  const clampedFade = Math.max(0, Math.min(1, fadeFactor));
  const isVisible =
    mode === "ACTIVE" ||
    mode === "GUIDE" ||
    mode === "CINEMA_DIM" ||
    (mode === "MEDIA_HIDDEN" && clampedFade > 0);
  instance.containerEl?.setAttribute("visible", isVisible ? "true" : "false");
  if (!isVisible) {
    instance.idleDotEl?.setAttribute(
      "material",
      `shader: flat; color: ${RETICLE_TOKENS.IDLE_DOT_COLOR}; opacity: 0; transparent: true; depthTest: false`,
    );
    instance.idleHaloEl?.setAttribute(
      "material",
      `shader: flat; color: ${RETICLE_TOKENS.IDLE_HALO_COLOR}; opacity: 0; transparent: true; depthTest: false`,
    );
    return;
  }
  const effectiveMode: ReticleVisibleMode =
    mode === "MEDIA_HIDDEN" ? fallbackVisibleMode : mode;
  const opacityFactor =
    effectiveMode === "GUIDE"
      ? RETICLE_TOKENS.GUIDE_OPACITY
      : effectiveMode === "CINEMA_DIM"
        ? RETICLE_TOKENS.DIM_OPACITY
        : null;
  const baseDotOpacity =
    opacityFactor !== null ? opacityFactor : RETICLE_TOKENS.ACTIVE_DOT_OPACITY;
  const baseHaloOpacity =
    opacityFactor !== null
      ? Number((RETICLE_TOKENS.IDLE_HALO_OPACITY * opacityFactor).toFixed(2))
      : RETICLE_TOKENS.IDLE_HALO_OPACITY;
  const dotOpacity = Number((baseDotOpacity * clampedFade).toFixed(3));
  const haloOpacity = Number((baseHaloOpacity * clampedFade).toFixed(3));
  instance.idleDotEl?.setAttribute(
    "material",
    `shader: flat; color: ${RETICLE_TOKENS.IDLE_DOT_COLOR}; opacity: ${dotOpacity}; transparent: true; depthTest: false`,
  );
  instance.idleHaloEl?.setAttribute(
    "material",
    `shader: flat; color: ${RETICLE_TOKENS.IDLE_HALO_COLOR}; opacity: ${haloOpacity}; transparent: true; depthTest: false`,
  );
}

export function createGazeReticleComponentDefinition(
  deps: GazeReticleDependencies = {},
) {
  const resolveNowMs = deps.nowMs ?? (() => Date.now());
  const resolveInspectionState =
    deps.getInspectionState ?? (() => getSharedInspectionController().getState());
  const resolveReticlePrefs = () =>
    deps.reticlePreferencesStore ?? getSharedReticlePreferencesStore();

  return {
    schema: {
      fuseTimeout: {
        type: "number",
        default: INSPECTION_TIMINGS.FUSE_TIMEOUT_MS,
      },
      accentColor: {
        type: "string",
        default: RETICLE_TOKENS.DEFAULT_ACCENT_COLOR,
      },
    },

    init: function (this: GazeReticleComponentInstance) {
      this.reticleState = createInitialGazeReticleState();
      this.accentColor =
        this.data?.accentColor || RETICLE_TOKENS.DEFAULT_ACCENT_COLOR;
      this.viewMode = deps.getViewMode ? deps.getViewMode() : ViewMode.VR;
      this.visibilityMode =
        this.viewMode === ViewMode.VR ? "GUIDE" : "HIDDEN";
      const reticleStore = resolveReticlePrefs();
      const initialResolved = reticleStore.getResolvedConfig();
      this.sizeMultiplier = initialResolved.sizeMultiplier;
      this.idleBehavior = initialResolved.idleBehavior ?? DEFAULT_RETICLE_PREFERENCES.idleBehavior;
      this.nonInteractiveSinceMs =
        this.viewMode === ViewMode.VR ? resolveNowMs() : null;
      this.mediaFadeState = createInitialReticleMediaFadeState();
      this.lastAppliedFadeFactor = 1;
      this.isNearMediaEdge = false;
      this.hoveredWakeTarget = null;
      this.confirmResetTimer = null;
      this.unsubscribeReticlePrefs = null;
      this.cleanupListeners = [];
      this.taggedNodeCache = new Map<string, GazeReticleEntity[]>();
      this.cachedCacheRoot = null;
      this.cacheObserver = null;
      this.cacheRoomListenerCleanup = null;

      const initialTransform = computeReticleDepthTransform(
        null,
        this.sizeMultiplier,
      );
      this.lastAppliedZ = initialTransform.z;
      this.lastAppliedScale = initialTransform.scale;
      const container = document.createElement(
        "a-entity",
      ) as unknown as GazeReticleEntity;
      container.setAttribute("class", "cv-gaze-reticle-group");
      container.setAttribute("position", `0 0 ${initialTransform.z}`);
      container.setAttribute(
        "scale",
        `${initialTransform.scale} ${initialTransform.scale} ${initialTransform.scale}`,
      );
      container.setAttribute("visible", "false");

      const idleHalo = document.createElement(
        "a-entity",
      ) as unknown as GazeReticleEntity;
      idleHalo.setAttribute("class", "cv-reticle-halo");
      idleHalo.setAttribute(
        "geometry",
        `primitive: ring; radiusInner: ${RETICLE_TOKENS.IDLE_HALO_RADIUS_INNER}; radiusOuter: ${RETICLE_TOKENS.IDLE_HALO_RADIUS_OUTER}; segmentsTheta: ${RENDERER_QUALITY_TOKENS.CIRCLE_SEGMENTS}`,
      );
      idleHalo.setAttribute(
        "material",
        `shader: flat; color: ${RETICLE_TOKENS.IDLE_HALO_COLOR}; opacity: ${RETICLE_TOKENS.IDLE_HALO_OPACITY}; transparent: true; depthTest: false`,
      );

      const idleDot = document.createElement(
        "a-entity",
      ) as unknown as GazeReticleEntity;
      idleDot.setAttribute("class", "cv-reticle-dot");
      idleDot.setAttribute(
        "geometry",
        `primitive: circle; radius: ${RETICLE_TOKENS.IDLE_DOT_RADIUS}; segments: ${RENDERER_QUALITY_TOKENS.CIRCLE_SEGMENTS}`,
      );
      idleDot.setAttribute(
        "material",
        `shader: flat; color: ${RETICLE_TOKENS.IDLE_DOT_COLOR}; opacity: 0.95; transparent: true; depthTest: false`,
      );

      const progressRing = document.createElement(
        "a-entity",
      ) as unknown as GazeReticleEntity;
      progressRing.setAttribute("class", "cv-reticle-progress");
      progressRing.setAttribute("visible", "false");
      progressRing.setAttribute("geometry", buildProgressGeometryAttr(0));
      progressRing.setAttribute(
        "material",
        `shader: flat; color: ${this.accentColor}; opacity: 0.95; transparent: true; depthTest: false; side: double`,
      );

      const confirmRing = document.createElement(
        "a-entity",
      ) as unknown as GazeReticleEntity;
      confirmRing.setAttribute("class", "cv-reticle-confirm");
      confirmRing.setAttribute("visible", "false");
      confirmRing.setAttribute("scale", RETICLE_TOKENS.BASE_SCALE);
      confirmRing.setAttribute(
        "geometry",
        `primitive: ring; radiusInner: ${RETICLE_TOKENS.CONFIRM_RING_RADIUS_INNER}; radiusOuter: ${RETICLE_TOKENS.CONFIRM_RING_RADIUS_OUTER}; segmentsTheta: ${RENDERER_QUALITY_TOKENS.CIRCLE_SEGMENTS}`,
      );
      confirmRing.setAttribute(
        "material",
        `shader: flat; color: ${this.accentColor}; opacity: 0.9; transparent: true; depthTest: false`,
      );

      container.append(idleHalo, idleDot, progressRing, confirmRing);
      this.el.appendChild(container);

      this.containerEl = container;
      this.idleHaloEl = idleHalo;
      this.idleDotEl = idleDot;
      this.progressRingEl = progressRing;
      this.confirmRingEl = confirmRing;
      applyVisibilityStyle(this, this.visibilityMode);

      const enforceOrder = () => {
        applyRenderOrderToEntity(this.el);
        applyRenderOrderToEntity(container);
        applyRenderOrderToEntity(idleHalo);
        applyRenderOrderToEntity(idleDot);
        applyRenderOrderToEntity(progressRing);
        applyRenderOrderToEntity(confirmRing);
        syncRaycasterStereoLayer(this.el);
      };
      enforceOrder();

      const bind = (
        target: EventTarget,
        eventName: string,
        handler: EventListener,
      ) => {
        target.addEventListener(eventName, handler);
        this.cleanupListeners.push(() =>
          target.removeEventListener(eventName, handler),
        );
      };

      bind(this.el, "object3dset", enforceOrder);
      bind(container, "object3dset", enforceOrder);
      bind(this.el, COMPONENT_CHANGED_EVENT, (evt: Event) => {
        const changedName = (evt as CustomEvent<{ name?: string }>).detail?.name;
        if (changedName === RAYCASTER_COMPONENT_NAME) {
          syncRaycasterStereoLayer(this.el);
        }
      });

      bind(this.el, "fusing", () => {
        this.reticleState = startGazeReticleFuse(resolveNowMs());
        this.progressRingEl?.setAttribute("geometry", buildProgressGeometryAttr(0));
        this.progressRingEl?.setAttribute("visible", "true");
      });

      bind(this.el, "mouseleave", () => {
        this.resetFuse();
      });

      bind(this.el, "state-removed", (evt: Event) => {
        const detail = (evt as CustomEvent<{ state?: string } | string>).detail;
        const removedState =
          typeof detail === "string" ? detail : detail?.state;
        if (removedState === "cursor-fusing") {
          this.resetFuse();
        }
      });

      bind(this.el, "click", () => {
        getSharedSfxPlayer().play(SfxId.RETICLE_FUSE);
        this.resetFuse();
        if (this.confirmResetTimer !== null) {
          clearTimeout(this.confirmResetTimer);
          this.confirmResetTimer = null;
        }
        if (this.confirmRingEl) {
          this.confirmRingEl.setAttribute("visible", "true");
          this.confirmRingEl.removeAttribute("animation__reticle_pulse");
          this.confirmRingEl.setAttribute(
            "animation__reticle_pulse",
            `property: scale; from: ${RETICLE_TOKENS.BASE_SCALE}; to: ${RETICLE_TOKENS.CONFIRM_PULSE_SCALE}; dur: ${RETICLE_TOKENS.CONFIRM_PULSE_MS}; easing: easeOutCubic`,
          );
          this.confirmResetTimer = setTimeout(() => {
            this.confirmResetTimer = null;
            this.confirmRingEl?.setAttribute("visible", "false");
            this.confirmRingEl?.setAttribute("scale", RETICLE_TOKENS.BASE_SCALE);
          }, RETICLE_TOKENS.CONFIRM_PULSE_MS + 10);
        }
      });

      this.unsubscribeReticlePrefs = reticleStore.subscribe((_prefs, resolved) => {
        const fuseChanged = this.data?.fuseTimeout !== resolved.fuseTimeoutMs;
        this.sizeMultiplier = resolved.sizeMultiplier;
        this.idleBehavior = resolved.idleBehavior;
        if (this.data) {
          this.data.fuseTimeout = resolved.fuseTimeoutMs;
        }
        this.el.setAttribute("fuse-timeout", String(resolved.fuseTimeoutMs));
        if (fuseChanged && this.reticleState.isFusing) {
          this.resetFuse();
        }
      });
    },

    resetFuse: function (this: GazeReticleComponentInstance) {
      if (!this.reticleState.isFusing && this.reticleState.lastProgress === 0) {
        this.progressRingEl?.setAttribute("visible", "false");
        return;
      }
      this.reticleState = resetGazeReticleFuse();
      this.progressRingEl?.setAttribute("geometry", buildProgressGeometryAttr(0));
      this.progressRingEl?.setAttribute("visible", "false");
    },

    setAccentColor: function (
      this: GazeReticleComponentInstance,
      color: string,
    ) {
      const resolvedColor = color || RETICLE_TOKENS.DEFAULT_ACCENT_COLOR;
      this.accentColor = resolvedColor;
      this.progressRingEl?.setAttribute(
        "material",
        `shader: flat; color: ${resolvedColor}; opacity: 0.95; transparent: true; depthTest: false; side: double`,
      );
      this.confirmRingEl?.setAttribute(
        "material",
        `shader: flat; color: ${resolvedColor}; opacity: 0.9; transparent: true; depthTest: false`,
      );
    },

    setViewMode: function (
      this: GazeReticleComponentInstance,
      viewMode: string,
    ) {
      this.viewMode = viewMode;
      if (viewMode !== ViewMode.VR) {
        if (this.hoveredWakeTarget) {
          dispatchControlsWakeEvent(this.hoveredWakeTarget, false);
          this.hoveredWakeTarget = null;
        }
        this.nonInteractiveSinceMs = null;
        this.mediaFadeState = createInitialReticleMediaFadeState();
        this.lastAppliedFadeFactor = 1;
        this.isNearMediaEdge = false;
        this.resetFuse();
        this.visibilityMode = "HIDDEN";
        applyVisibilityStyle(this, "HIDDEN");
        return;
      }
      this.nonInteractiveSinceMs = resolveNowMs();
      this.mediaFadeState = createInitialReticleMediaFadeState();
      this.lastAppliedFadeFactor = 1;
      this.isNearMediaEdge = false;
      this.visibilityMode = "GUIDE";
      applyVisibilityStyle(this, "GUIDE");
    },

    tick: function (this: GazeReticleComponentInstance) {
      syncRaycasterStereoLayer(this.el);
      const now = resolveNowMs();
      const activeViewMode = deps.getViewMode ? deps.getViewMode() : this.viewMode;
      const isInspecting =
        resolveInspectionState() === InspectionState.INSPECTING;

      const clickableDist = deps.getRaycasterIntersection
        ? deps.getRaycasterIntersection()
        : readDefaultClickableDistance(this.el);
      const hasClickableHit = clickableDist !== null;

      const wakeHit: WakeZoneHit | null =
        activeViewMode === ViewMode.VR
          ? deps.getWakeHit
            ? deps.getWakeHit()
            : deps.getWakeIntersection
              ? (() => {
                  const d = deps.getWakeIntersection();
                  return d !== null ? { distance: d, target: null } : null;
                })()
              : readDefaultWakeHit(this.el, this)
          : null;
      const wakeDist = !hasClickableHit && wakeHit ? wakeHit.distance : null;
      const hasWakeZoneHit = wakeDist !== null;
      const nextWakeTarget =
        activeViewMode === ViewMode.VR && wakeHit ? wakeHit.target : null;
      const wakeTransition = evaluateWakeZoneHover(
        this.hoveredWakeTarget,
        nextWakeTarget,
      );
      if (wakeTransition.leaveTarget) {
        dispatchControlsWakeEvent(wakeTransition.leaveTarget, false);
      }
      if (wakeTransition.enterTarget) {
        dispatchControlsWakeEvent(wakeTransition.enterTarget, true);
      }
      this.hoveredWakeTarget = nextWakeTarget;

      const mediaHitResult: MediaHitResult | null =
        activeViewMode === ViewMode.VR &&
        isInspecting &&
        !hasClickableHit &&
        !hasWakeZoneHit
          ? deps.getMediaHit
            ? (() => {
                const dist = deps.getMediaHit();
                return dist !== null ? { distance: dist, nearEdge: false } : null;
              })()
            : readDefaultMediaHit(this.el, this.isNearMediaEdge, this)
          : null;
      const mediaDist = mediaHitResult?.distance ?? null;
      const hasMediaHit = mediaDist !== null;
      this.isNearMediaEdge = mediaHitResult?.nearEdge ?? false;
      const effectiveWakeZoneHit = hasWakeZoneHit || this.isNearMediaEdge;

      if (
        activeViewMode === ViewMode.VR &&
        !hasClickableHit &&
        !effectiveWakeZoneHit &&
        !hasMediaHit &&
        !this.reticleState.isFusing
      ) {
        if (this.nonInteractiveSinceMs === null) {
          this.nonInteractiveSinceMs = now;
        }
      } else {
        this.nonInteractiveSinceMs = null;
      }

      const previousVisibilityMode = this.visibilityMode;
      const nextVisibilityMode = evaluateReticleVisibilityMode({
        viewMode: activeViewMode,
        isInspecting,
        hasClickableHit,
        hasWakeZoneHit: effectiveWakeZoneHit,
        hasMediaHit,
        isFusing: this.reticleState.isFusing,
        nonInteractiveSinceMs: this.nonInteractiveSinceMs,
        nowMs: now,
        idleBehavior: this.idleBehavior,
      });

      this.mediaFadeState = stepReticleMediaFadeState(
        this.mediaFadeState,
        nextVisibilityMode,
        now,
        RETICLE_TOKENS.MEDIA_HIDE_FADE_MS,
        RETICLE_TOKENS.MEDIA_RETURN_FADE_MS,
        previousVisibilityMode === "HIDDEN",
      );
      const fadeFactor = this.mediaFadeState.currentAlpha;

      if (
        nextVisibilityMode !== previousVisibilityMode ||
        fadeFactor !== this.lastAppliedFadeFactor
      ) {
        this.visibilityMode = nextVisibilityMode;
        this.lastAppliedFadeFactor = fadeFactor;
        applyVisibilityStyle(
          this,
          nextVisibilityMode,
          fadeFactor,
          this.mediaFadeState.lastVisibleMode,
        );
      }

      if (this.containerEl) {
        const hitDist = hasClickableHit
          ? clickableDist
          : wakeDist ?? (this.isNearMediaEdge ? mediaDist : null);
        const depthTransform = computeReticleDepthTransform(
          hitDist,
          this.sizeMultiplier,
        );
        if (this.lastAppliedZ !== depthTransform.z) {
          this.lastAppliedZ = depthTransform.z;
          this.containerEl.setAttribute("position", `0 0 ${depthTransform.z}`);
        }
        if (this.lastAppliedScale !== depthTransform.scale) {
          this.lastAppliedScale = depthTransform.scale;
          this.containerEl.setAttribute(
            "scale",
            `${depthTransform.scale} ${depthTransform.scale} ${depthTransform.scale}`,
          );
        }
      }

      if (!this.reticleState.isFusing || !this.progressRingEl) {
        return;
      }
      const fuseTimeoutMs =
        this.data?.fuseTimeout || INSPECTION_TIMINGS.FUSE_TIMEOUT_MS;
      const elapsedMs = now - this.reticleState.fuseStartMs;
      const progress = computeReticleProgress(elapsedMs, fuseTimeoutMs);
      if (
        Math.abs(progress - this.reticleState.lastProgress) <
          RETICLE_TOKENS.MIN_PROGRESS_EPSILON &&
        progress < 1
      ) {
        return;
      }
      this.reticleState = {
        ...this.reticleState,
        lastProgress: progress,
      };
      this.progressRingEl.setAttribute(
        "geometry",
        buildProgressGeometryAttr(computeThetaLengthDeg(progress)),
      );
    },

    remove: function (this: GazeReticleComponentInstance) {
      if (this.hoveredWakeTarget) {
        dispatchControlsWakeEvent(this.hoveredWakeTarget, false);
        this.hoveredWakeTarget = null;
      }
      if (this.confirmResetTimer !== null) {
        clearTimeout(this.confirmResetTimer);
        this.confirmResetTimer = null;
      }
      this.unsubscribeReticlePrefs?.();
      this.unsubscribeReticlePrefs = null;
      this.cacheObserver?.disconnect();
      this.cacheObserver = null;
      this.cacheRoomListenerCleanup?.();
      this.cacheRoomListenerCleanup = null;
      this.taggedNodeCache?.clear();
      this.cachedCacheRoot = null;
      for (const cleanup of this.cleanupListeners) {
        cleanup();
      }
      this.cleanupListeners = [];
      this.containerEl?.remove();
      this.containerEl = null;
      this.idleDotEl = null;
      this.idleHaloEl = null;
      this.progressRingEl = null;
      this.confirmRingEl = null;
    },
  };
}

export function registerGazeReticleComponent(
  deps?: GazeReticleDependencies,
): void {
  const globalAFrame = (
    globalThis as unknown as {
      AFRAME?: {
        components?: Record<string, unknown>;
        registerComponent: (name: string, def: unknown) => void;
      };
    }
  ).AFRAME;

  if (
    globalAFrame &&
    typeof globalAFrame.registerComponent === "function" &&
    !globalAFrame.components?.["cv-gaze-reticle"]
  ) {
    globalAFrame.registerComponent(
      "cv-gaze-reticle",
      createGazeReticleComponentDefinition(deps),
    );
  }
}

if (typeof globalThis !== "undefined") {
  registerGazeReticleComponent();
}
