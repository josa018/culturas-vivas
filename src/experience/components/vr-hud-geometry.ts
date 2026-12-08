import { resolveThreeRuntime } from "../aframe-runtime";
import {
  PLAYER_RIG_TOKENS,
  VR_HUD_FOCAL_DISTANCE_M,
  VR_HUD_FOCAL_ELEVATION_OFFSET_M,
  VR_HUD_GEOMETRY,
  type Vector3D,
} from "../constants";
import type { ProceduralHudTexture } from "../faja-pattern-renderer";

export interface VrHudCameraPose {
  readonly position: Vector3D;
  readonly yawRad: number;
}

export interface VrHudWorldTransform {
  readonly position: Vector3D;
  readonly rotationDeg: Vector3D;
}

export interface CurvedHudStripTransform {
  readonly radius: number;
  readonly thetaStart: number;
  readonly thetaLength: number;
  readonly centerZ: number;
}

export interface CurvedHudElementTransform {
  readonly position: string;
  readonly rotation: string;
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
  const threeVec = resolveThreeRuntime<{ Vector3?: new () => Vector3Scratch }>()?.Vector3;
  if (threeVec) {
    return new threeVec();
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

interface BoundProceduralTextureEntry {
  texture: ProceduralHudTexture;
  detach: () => void;
}

const boundProceduralTextures = new WeakMap<
  HTMLElement,
  BoundProceduralTextureEntry
>();

/**
 * Binds a procedural CanvasTexture onto a HUD plane, disposing any prior texture
 * and detaching its previous `object3dset` listener before attaching the new one.
 */
export function bindProceduralTexture(
  plane: HTMLElement,
  texture: ProceduralHudTexture | null,
  ownedTextures: ProceduralHudTexture[],
  listenerCleanups?: Array<() => void>,
): void {
  if (!texture) {
    return;
  }
  const previous = boundProceduralTextures.get(plane);
  if (previous) {
    previous.detach();
    const prevIdx = ownedTextures.indexOf(previous.texture);
    if (prevIdx !== -1) {
      ownedTextures.splice(prevIdx, 1);
    }
    previous.texture.dispose();
    boundProceduralTextures.delete(plane);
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
  let detached = false;
  const detach = () => {
    if (detached) {
      return;
    }
    detached = true;
    plane.removeEventListener?.("object3dset", attach);
  };
  boundProceduralTextures.set(plane, { texture, detach });
  listenerCleanups?.push(detach);
}
