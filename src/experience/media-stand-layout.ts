import {
  ExhibitMediaType,
  INSPECTION_TARGET_TOKENS,
  STAND_DIMENSIONS,
  type Vector3D,
} from "./constants";

export interface StandFrameLayout {
  readonly maxMediaWidth: number;
  readonly maxMediaHeight: number;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly frameCenterY: number;
  readonly cavityTopY: number;
  readonly cavityBottomY: number;
}

/**
 * Computes shadowbox frame bounds, vertical center, and inner cavity Y limits
 * so non-static stands expand upward while keeping the lower bevel stationary at -0.555 m.
 */
export function computeStandFrameLayout(staticSingle: boolean): StandFrameLayout {
  const maxMediaWidth = staticSingle
    ? STAND_DIMENSIONS.STATIC_MAX_MEDIA_WIDTH_M
    : STAND_DIMENSIONS.MAX_MEDIA_WIDTH_M;
  const maxMediaHeight = staticSingle
    ? STAND_DIMENSIONS.STATIC_MAX_MEDIA_HEIGHT_M
    : STAND_DIMENSIONS.MAX_MEDIA_HEIGHT_M;
  const frameWidth = Number(
    (maxMediaWidth + STAND_DIMENSIONS.FRAME_PADDING_M * 2).toFixed(3),
  );
  const frameHeight = Number(
    (maxMediaHeight + STAND_DIMENSIONS.FRAME_PADDING_M * 2).toFixed(3),
  );
  const frameCenterY = staticSingle
    ? STAND_DIMENSIONS.STATIC_FRAME_OFFSET_Y_M
    : STAND_DIMENSIONS.FRAME_OFFSET_Y_M;
  const cavityTopY = Number((frameCenterY + frameHeight / 2).toFixed(3));
  const cavityBottomY = Number((frameCenterY - frameHeight / 2).toFixed(3));

  return {
    maxMediaWidth,
    maxMediaHeight,
    frameWidth,
    frameHeight,
    frameCenterY,
    cavityTopY,
    cavityBottomY,
  };
}

/**
 * Computes stand-local media center Y centered vertically inside the inner frame cavity.
 */
export function computeCenteredMediaCenterY(
  cavityTopY: number,
  cavityBottomY: number,
): number {
  if (!Number.isFinite(cavityTopY) || !Number.isFinite(cavityBottomY)) {
    return STAND_DIMENSIONS.FRAME_OFFSET_Y_M;
  }
  return Number(((cavityTopY + cavityBottomY) / 2).toFixed(3));
}

export interface SplitControlBarLayout {
  readonly showArrows: boolean;
  readonly showRightCluster: boolean;
  readonly counterX: number;
  readonly leftBackdropX: number;
  readonly leftBackdropWidth: number;
  readonly rightBackdropX: number;
  readonly rightBackdropWidth: number;
}

/**
 * Computes edge-pinned left pagination and right video cluster geometry, compacting
 * the left cluster backdrop and counter inward when a stand holds a single item.
 */
export function computeSplitControlBarLayout(
  showArrows: boolean,
  isInspectingVideo: boolean,
): SplitControlBarLayout {
  return {
    showArrows,
    showRightCluster: isInspectingVideo,
    counterX: showArrows
      ? STAND_DIMENSIONS.COUNTER_MULTI_X_M
      : STAND_DIMENSIONS.COUNTER_SINGLE_X_M,
    leftBackdropX: showArrows
      ? STAND_DIMENSIONS.OVERLAY_LEFT_MULTI_X_M
      : STAND_DIMENSIONS.OVERLAY_LEFT_SINGLE_X_M,
    leftBackdropWidth: showArrows
      ? STAND_DIMENSIONS.OVERLAY_LEFT_MULTI_WIDTH_M
      : STAND_DIMENSIONS.OVERLAY_LEFT_SINGLE_WIDTH_M,
    rightBackdropX: STAND_DIMENSIONS.OVERLAY_RIGHT_X_M,
    rightBackdropWidth: STAND_DIMENSIONS.OVERLAY_RIGHT_WIDTH_M,
  };
}

/**
 * Computes top-right badge coordinates inset cleanly inside the active media plane bounds
 * with positive Z clearance ahead of stereoscopic planes to prevent coplanar Z-fighting.
 */
export function computeVideoBadgePosition(
  mediaWidth: number,
  mediaHeight: number,
): Vector3D {
  const safeW =
    Number.isFinite(mediaWidth) && mediaWidth > 0
      ? mediaWidth
      : STAND_DIMENSIONS.MAX_MEDIA_WIDTH_M;
  const safeH =
    Number.isFinite(mediaHeight) && mediaHeight > 0
      ? mediaHeight
      : STAND_DIMENSIONS.MAX_MEDIA_HEIGHT_M;

  const rawX =
    safeW / 2 -
    STAND_DIMENSIONS.VIDEO_BADGE_WIDTH_M / 2 -
    STAND_DIMENSIONS.VIDEO_BADGE_MARGIN_M;
  const rawY =
    safeH / 2 -
    STAND_DIMENSIONS.VIDEO_BADGE_HEIGHT_M / 2 -
    STAND_DIMENSIONS.VIDEO_BADGE_MARGIN_M;

  return {
    x: Number(Math.max(0, rawX).toFixed(3)),
    y: Number(Math.max(0, rawY).toFixed(3)),
    z: STAND_DIMENSIONS.VIDEO_BADGE_Z_OFFSET_M,
  };
}

/**
 * Computes top-right stand close button coordinates for carousel stands (header corner)
 * and static-single vestibule frames (upper-right frame corner).
 */
export function computeStandCloseButtonPosition(
  staticSingle: boolean,
): Vector3D {
  return {
    x: staticSingle
      ? STAND_DIMENSIONS.STATIC_CLOSE_BTN_X_M
      : STAND_DIMENSIONS.CLOSE_BTN_X_M,
    y: staticSingle
      ? STAND_DIMENSIONS.STATIC_CLOSE_BTN_Y_M
      : STAND_DIMENSIONS.CLOSE_BTN_Y_M,
    z: staticSingle
      ? STAND_DIMENSIONS.STATIC_CLOSE_BTN_Z_OFFSET_M
      : STAND_DIMENSIONS.CLOSE_BTN_Z_OFFSET_M,
  };
}

/**
 * Computes the top-edge Y anchor for inspectable exhibit billboards so 3D models
 * (normalized with minY = 0) position their card directly beneath the sculpture.
 */
export function computeExhibitBillboardTopY(mediaType: string): number {
  return mediaType === ExhibitMediaType.MODEL_3D
    ? INSPECTION_TARGET_TOKENS.MODEL_BILLBOARD_TOP_Y_M
    : INSPECTION_TARGET_TOKENS.PLANE_BILLBOARD_TOP_Y_M;
}
