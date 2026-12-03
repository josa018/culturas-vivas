import { ViewMode } from "../navigation/types";
import { RoomId } from "./types";

export const LOBBY_ENTRY_YAW_RAD = Math.PI;

export interface CameraOrientationInput {
  readonly targetRoomId: RoomId;
  readonly sourceRoomId: RoomId | null;
  readonly hasVisitedLobby: boolean;
  readonly viewMode: ViewMode;
  readonly currentCameraLocalYawRad: number;
}

export interface CameraOrientationResult {
  readonly rigYawRad: number | null;
  readonly resetLocalLookControls: boolean;
}

export interface CameraObjectYawSource {
  readonly rotation?: { y?: number };
  readonly quaternion?: { x: number; y: number; z: number; w: number };
}

/**
 * Extracts horizontal world/local yaw around +Y from a Three.js Object3D quaternion
 * (projection of local -Z forward onto XZ), falling back to Euler rotation.y.
 */
export function extractLocalYawRadFromObject3D(
  object3D: CameraObjectYawSource | null | undefined,
  fallbackYawRad: number = 0,
): number {
  const q = object3D?.quaternion;
  if (
    q &&
    Number.isFinite(q.x) &&
    Number.isFinite(q.y) &&
    Number.isFinite(q.z) &&
    Number.isFinite(q.w)
  ) {
    const isIdentity = q.x === 0 && q.y === 0 && q.z === 0 && q.w === 1;
    if (!isIdentity) {
      const fx = -2 * (q.x * q.z + q.w * q.y);
      const fz = 2 * (q.x * q.x + q.y * q.y) - 1;
      if (Math.hypot(fx, fz) > 1e-4) {
        return Math.atan2(-fx, -fz);
      }
    }
  }
  const rotY = object3D?.rotation?.y;
  if (typeof rotY === "number" && Number.isFinite(rotY) && rotY !== 0) {
    return rotY;
  }
  return Number.isFinite(fallbackYawRad) ? fallbackYawRad : 0;
}

/**
 * Compensates #cv-camera-rig yaw during initial mobile/WebXR VR entry so world gaze aligns at PI rad (+Z).
 */
export function computeInitialLobbyVrRigYawRad(
  cameraLocalYawRad: number,
): number {
  const safeYaw = Number.isFinite(cameraLocalYawRad) ? cameraLocalYawRad : 0;
  return LOBBY_ENTRY_YAW_RAD - safeYaw;
}

/**
 * Pure domain seam resolving target #cv-camera-rig Y-rotation and local look-controls
 * reset policy across initial Lobby spawns and subsequent room returns.
 */
export function computeRigTargetYawRad(
  input: CameraOrientationInput,
): CameraOrientationResult {
  if (input.targetRoomId !== RoomId.LOBBY) {
    return { rigYawRad: null, resetLocalLookControls: false };
  }

  // First arrival faces +Z (180 deg) toward Bienvenida (-145 deg) and Nayarit (+145 deg) stands
  if (!input.hasVisitedLobby) {
    return { rigYawRad: LOBBY_ENTRY_YAW_RAD, resetLocalLookControls: true };
  }

  // Returning to Lobby from another room aligns gaze toward 0 deg (-Z) cultural portals
  if (input.viewMode === ViewMode.VR) {
    const yawCompensation = -input.currentCameraLocalYawRad;
    return {
      rigYawRad: yawCompensation === 0 ? 0 : yawCompensation,
      resetLocalLookControls: false,
    };
  }

  return { rigYawRad: 0, resetLocalLookControls: true };
}
