import { ViewMode } from "../navigation/types";
import { CAMERA_FOV_TOKENS } from "./constants";

const HALF_ANGLE_DIVISOR = 2;
const STRAIGHT_ANGLE_DEG = 180;

export interface CameraFovInput {
  readonly viewMode: string;
  readonly viewportWidth?: number;
  readonly viewportHeight?: number;
}

/**
 * Computes vertical camera FOV in degrees so 2D touch mode preserves
 * VR-comparable horizontal framing across landscape viewports.
 */
export function computeAdaptiveCameraFovDeg(input: CameraFovInput): number {
  if (input.viewMode === ViewMode.VR) {
    return CAMERA_FOV_TOKENS.VR_DEFAULT_VFOV_DEG;
  }

  const width = input.viewportWidth;
  const height = input.viewportHeight;
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return CAMERA_FOV_TOKENS.TOUCH_2D_FALLBACK_VFOV_DEG;
  }

  const aspect = width / height;
  const targetHalfHorizontalRad =
    ((CAMERA_FOV_TOKENS.TOUCH_2D_TARGET_HFOV_DEG / HALF_ANGLE_DIVISOR) *
      Math.PI) /
    STRAIGHT_ANGLE_DEG;
  const verticalRad =
    HALF_ANGLE_DIVISOR *
    Math.atan(Math.tan(targetHalfHorizontalRad) / aspect);
  const verticalDeg = (verticalRad * STRAIGHT_ANGLE_DEG) / Math.PI;
  const clamped = Math.max(
    CAMERA_FOV_TOKENS.TOUCH_2D_MIN_VFOV_DEG,
    Math.min(CAMERA_FOV_TOKENS.TOUCH_2D_MAX_VFOV_DEG, verticalDeg),
  );

  return Number(clamped.toFixed(CAMERA_FOV_TOKENS.FOV_DECIMAL_PLACES));
}
