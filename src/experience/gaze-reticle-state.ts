import { ViewMode } from "../navigation/types";
import {
  RETICLE_TOKENS,
  type ReticleIdleBehavior,
} from "./constants";

export type ReticleVisibilityMode =
  | "HIDDEN"
  | "ACTIVE"
  | "GUIDE"
  | "CINEMA_DIM"
  | "MEDIA_HIDDEN";

export interface ReticleDepthTransform {
  readonly depthM: number;
  readonly z: number;
  readonly scale: number;
}

export interface ReticleVisibilityInput {
  readonly viewMode: string | ViewMode | null | undefined;
  readonly isInspecting?: boolean;
  readonly hasClickableHit: boolean;
  readonly hasWakeZoneHit: boolean;
  readonly hasMediaHit?: boolean;
  readonly isFusing: boolean;
  readonly nonInteractiveSinceMs: number | null;
  readonly nowMs: number;
  readonly idleBehavior?: ReticleIdleBehavior;
}

export interface GazeReticleState {
  readonly isFusing: boolean;
  readonly fuseStartMs: number;
  readonly lastProgress: number;
}

export interface WakeZoneHoverTransition {
  readonly leaveTarget: Element | null;
  readonly enterTarget: Element | null;
}

/**
 * Computes passive [data-reticle-wake] enter/leave transitions without initiating gaze fuse.
 */
export function evaluateWakeZoneHover(
  previousTarget: Element | null,
  nextTarget: Element | null,
): WakeZoneHoverTransition {
  if (previousTarget === nextTarget) {
    return { leaveTarget: null, enterTarget: null };
  }
  return {
    leaveTarget: previousTarget,
    enterTarget: nextTarget,
  };
}

/**
 * Computes normalized gaze-fuse progress in [0, 1].
 */
export function computeReticleProgress(
  elapsedMs: number,
  fuseTimeoutMs: number,
): number {
  if (!Number.isFinite(fuseTimeoutMs) || fuseTimeoutMs <= 0) {
    return 1;
  }
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return 0;
  }
  return Math.min(1, elapsedMs / fuseTimeoutMs);
}

export function createInitialGazeReticleState(): GazeReticleState {
  return {
    isFusing: false,
    fuseStartMs: 0,
    lastProgress: 0,
  };
}

export function startGazeReticleFuse(nowMs: number): GazeReticleState {
  return {
    isFusing: true,
    fuseStartMs: nowMs,
    lastProgress: 0,
  };
}

export function resetGazeReticleFuse(): GazeReticleState {
  return {
    isFusing: false,
    fuseStartMs: 0,
    lastProgress: 0,
  };
}

export function computeThetaLengthDeg(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress));
  return Number((clamped * RETICLE_TOKENS.FULL_CIRCLE_DEG).toFixed(1));
}

/**
 * Computes surface-conforming reticle depth, negative camera-space Z offset,
 * and constant-angular-size scale factor for comfortable stereoscopic vergence.
 */
export function computeReticleDepthTransform(
  hitDistanceM: number | null,
  sizeMultiplier: number = 1,
): ReticleDepthTransform {
  const rawDepthM =
    hitDistanceM !== null && Number.isFinite(hitDistanceM) && hitDistanceM > 0
      ? hitDistanceM - RETICLE_TOKENS.SURFACE_BIAS_M
      : RETICLE_TOKENS.REST_DEPTH_M;
  const clampedDepthM = Math.min(
    RETICLE_TOKENS.MAX_DEPTH_M,
    Math.max(RETICLE_TOKENS.MIN_DEPTH_M, rawDepthM),
  );
  const resolvedMultiplier =
    Number.isFinite(sizeMultiplier) && sizeMultiplier > 0 ? sizeMultiplier : 1;
  const depthM = Number(clampedDepthM.toFixed(4));
  const z = Number((-depthM).toFixed(4));
  const scale = Number(
    ((depthM / RETICLE_TOKENS.REFERENCE_DEPTH_M) * resolvedMultiplier).toFixed(
      4,
    ),
  );
  return { depthM, z, scale };
}

export type ReticleVisibleMode = "ACTIVE" | "GUIDE" | "CINEMA_DIM";

export interface ReticleMediaFadeState {
  direction: "IDLE" | "OUT" | "IN";
  startAlpha: number;
  targetAlpha: number;
  startMs: number | null;
  currentAlpha: number;
  lastVisibleMode: ReticleVisibleMode;
}

/**
 * Creates the initial steady-state media fade tracker (fully visible).
 */
export function createInitialReticleMediaFadeState(): ReticleMediaFadeState {
  return {
    direction: "IDLE",
    startAlpha: 1,
    targetAlpha: 1,
    startMs: null,
    currentAlpha: 1,
    lastVisibleMode: "GUIDE",
  };
}

function easeOutCubic(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress));
  return 1 - Math.pow(1 - clamped, 3);
}

/**
 * Computes ease-out cubic fade multiplier in [0, 1] when returning from media-hidden reticle state.
 */
export function computeReticleMediaReturnFadeFactor(
  fadeStartMs: number | null,
  nowMs: number,
  durationMs: number = RETICLE_TOKENS.MEDIA_RETURN_FADE_MS,
): number {
  if (
    fadeStartMs === null ||
    !Number.isFinite(fadeStartMs) ||
    !Number.isFinite(durationMs) ||
    durationMs <= 0
  ) {
    return 1;
  }
  const elapsedMs = Math.max(0, nowMs - fadeStartMs);
  const progress = Math.min(1, elapsedMs / durationMs);
  return Number(easeOutCubic(progress).toFixed(4));
}

/**
 * Advances continuous fade-out / fade-in alpha across MEDIA_HIDDEN transitions,
 * preserving intermediate alpha when pointer focus reverses mid-transition.
 */
export function stepReticleMediaFadeState(
  prev: ReticleMediaFadeState,
  nextMode: ReticleVisibilityMode,
  nowMs: number,
  fadeOutMs: number = RETICLE_TOKENS.MEDIA_HIDE_FADE_MS,
  fadeInMs: number = RETICLE_TOKENS.MEDIA_RETURN_FADE_MS,
  wasHidden: boolean = false,
): ReticleMediaFadeState {
  if (nextMode === "HIDDEN") {
    return {
      direction: "IDLE",
      startAlpha: 0,
      targetAlpha: 0,
      startMs: null,
      currentAlpha: 0,
      lastVisibleMode: prev.lastVisibleMode,
    };
  }

  const targetAlpha = nextMode === "MEDIA_HIDDEN" ? 0 : 1;
  const resolvedVisibleMode: ReticleVisibleMode =
    nextMode === "MEDIA_HIDDEN" ? prev.lastVisibleMode : nextMode;

  if (wasHidden && targetAlpha === 1) {
    return {
      direction: "IDLE",
      startAlpha: 1,
      targetAlpha: 1,
      startMs: null,
      currentAlpha: 1,
      lastVisibleMode: resolvedVisibleMode,
    };
  }

  let evaluatedAlpha = prev.currentAlpha;
  let completed = prev.startMs === null;
  if (prev.startMs !== null) {
    const activeDurationMs = prev.direction === "OUT" ? fadeOutMs : fadeInMs;
    if (!Number.isFinite(activeDurationMs) || activeDurationMs <= 0) {
      evaluatedAlpha = prev.targetAlpha;
      completed = true;
    } else {
      const elapsedMs = Math.max(0, nowMs - prev.startMs);
      const progress = Math.min(1, elapsedMs / activeDurationMs);
      const interpolated =
        prev.startAlpha +
        (prev.targetAlpha - prev.startAlpha) * easeOutCubic(progress);
      evaluatedAlpha = Number(
        Math.max(0, Math.min(1, interpolated)).toFixed(4),
      );
      completed = progress >= 1;
    }
  }

  if (targetAlpha === prev.targetAlpha) {
    if (completed) {
      return {
        direction: "IDLE",
        startAlpha: targetAlpha,
        targetAlpha,
        startMs: null,
        currentAlpha: targetAlpha,
        lastVisibleMode: resolvedVisibleMode,
      };
    }
    return {
      ...prev,
      currentAlpha: evaluatedAlpha,
      lastVisibleMode: resolvedVisibleMode,
    };
  }

  const anchorAlpha = wasHidden ? 1 : evaluatedAlpha;
  const newDurationMs = targetAlpha === 0 ? fadeOutMs : fadeInMs;
  if (!Number.isFinite(newDurationMs) || newDurationMs <= 0) {
    return {
      direction: "IDLE",
      startAlpha: targetAlpha,
      targetAlpha,
      startMs: null,
      currentAlpha: targetAlpha,
      lastVisibleMode: resolvedVisibleMode,
    };
  }

  return {
    direction: targetAlpha === 0 ? "OUT" : "IN",
    startAlpha: anchorAlpha,
    targetAlpha,
    startMs: nowMs,
    currentAlpha: anchorAlpha,
    lastVisibleMode: resolvedVisibleMode,
  };
}

export interface MediaEdgeWakeInput {
  readonly localX: number;
  readonly localY: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly wasNearEdge: boolean;
}

/**
 * Evaluates whether a local-space hit point on an inspected media plane lies inside the
 * perimeter wake band, using spatial hysteresis to avoid VR head-jitter flicker.
 */
export function evaluateMediaEdgeWake(input: MediaEdgeWakeInput): boolean {
  if (
    !Number.isFinite(input.localX) ||
    !Number.isFinite(input.localY) ||
    !Number.isFinite(input.widthM) ||
    !Number.isFinite(input.heightM) ||
    input.widthM <= 0 ||
    input.heightM <= 0
  ) {
    return false;
  }
  const distX = Math.max(0, input.widthM / 2 - Math.abs(input.localX));
  const distY = Math.max(0, input.heightM / 2 - Math.abs(input.localY));
  const enterBandX = Math.min(
    RETICLE_TOKENS.MEDIA_EDGE_WAKE_ENTER_M,
    input.widthM * RETICLE_TOKENS.MEDIA_EDGE_WAKE_MAX_FRACTION,
  );
  const enterBandY = Math.min(
    RETICLE_TOKENS.MEDIA_EDGE_WAKE_ENTER_M,
    input.heightM * RETICLE_TOKENS.MEDIA_EDGE_WAKE_MAX_FRACTION,
  );
  if (distX <= enterBandX || distY <= enterBandY) {
    return true;
  }
  if (!input.wasNearEdge) {
    return false;
  }
  const exitBandX = Math.min(
    RETICLE_TOKENS.MEDIA_EDGE_WAKE_EXIT_M,
    input.widthM * RETICLE_TOKENS.MEDIA_EDGE_WAKE_EXIT_MAX_FRACTION,
  );
  const exitBandY = Math.min(
    RETICLE_TOKENS.MEDIA_EDGE_WAKE_EXIT_M,
    input.heightM * RETICLE_TOKENS.MEDIA_EDGE_WAKE_EXIT_MAX_FRACTION,
  );
  return distX < exitBandX || distY < exitBandY;
}

/**
 * Resolves reticle visibility across ViewMode.VR using clickable, wake zone, inspected media, and dim idle rules.
 */
export function evaluateReticleVisibilityMode(
  input: ReticleVisibilityInput,
): ReticleVisibilityMode {
  if (input.viewMode !== ViewMode.VR) {
    return "HIDDEN";
  }
  if (input.hasClickableHit || input.isFusing) {
    return "ACTIVE";
  }
  if (input.hasWakeZoneHit) {
    return "GUIDE";
  }
  if (input.isInspecting && input.hasMediaHit) {
    return "MEDIA_HIDDEN";
  }
  if (
    input.nonInteractiveSinceMs !== null &&
    input.nowMs - input.nonInteractiveSinceMs >= RETICLE_TOKENS.CINEMA_HIDE_DELAY_MS
  ) {
    return "CINEMA_DIM";
  }
  return "GUIDE";
}
