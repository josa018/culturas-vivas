import { HOMIDO_GRAB_OPTICS_TOKENS } from "./constants";

const EVEN_DIVISOR = 2;
const MIN_PIXEL_DIMENSION = 2;

export interface HomidoOpticalViewport {
  readonly activeWidth: number;
  readonly activeHeight: number;
  readonly offsetX: number;
  readonly eyeWidth: number;
  readonly eyeHeight: number;
  readonly eyeAspect: number;
}

/**
 * Clamps ultrawide mobile screens (> 16:9) to a centered even-pixel stereo region
 * so left/right optical centers align with the Homido Grab's fixed 60 mm lenses.
 */
export function computeHomidoOpticalViewport(
  screenWidth: number,
  screenHeight: number,
  maxStereoAspect: number = HOMIDO_GRAB_OPTICS_TOKENS.TARGET_STEREO_ASPECT,
): HomidoOpticalViewport {
  const safeHeight = Math.max(1, Math.floor(screenHeight));
  const safeWidth = Math.max(MIN_PIXEL_DIMENSION, Math.floor(screenWidth));
  const clampedTargetWidth = Math.min(
    safeWidth,
    Math.floor(safeHeight * maxStereoAspect),
  );
  const evenActiveWidth = Math.max(
    MIN_PIXEL_DIMENSION,
    Math.floor(clampedTargetWidth / EVEN_DIVISOR) * EVEN_DIVISOR,
  );
  const offsetX = Math.max(
    0,
    Math.floor((safeWidth - evenActiveWidth) / EVEN_DIVISOR),
  );
  const eyeWidth = evenActiveWidth / EVEN_DIVISOR;

  return {
    activeWidth: evenActiveWidth,
    activeHeight: safeHeight,
    offsetX,
    eyeWidth,
    eyeHeight: safeHeight,
    eyeAspect: eyeWidth / safeHeight,
  };
}

/**
 * Evaluates the radial Brown-Conrady barrel-distortion factor 1 + k1*r^2 + k2*r^4.
 */
export function computeBarrelDistortionFactor(
  r2: number,
  k1: number = HOMIDO_GRAB_OPTICS_TOKENS.DISTORTION_K1,
  k2: number = HOMIDO_GRAB_OPTICS_TOKENS.DISTORTION_K2,
): number {
  return 1 + k1 * r2 + k2 * r2 * r2;
}
