import {
  GLB_FALLBACK_COLORS,
  PERFORMANCE_BUDGET_TOKENS,
  ROOM_LAYOUT_TOKENS,
} from "../constants";
import {
  computeModelNormalizationTransform,
  measureLocalObjectBounds,
  type Box3Constructor,
} from "../model-normalizer";
import {
  getSharedPerformancePreferencesStore,
  type PerformancePreferencesStore,
} from "../performance-preferences-store";

export interface GlbModelComponentDependencies {
  readonly performancePreferencesStore?: PerformancePreferencesStore;
}

export interface GlbModelComponentData {
  readonly src: string;
  readonly maxExtent: number;
}

interface ThreeLikeObject3D {
  scale?: { set?: (x: number, y: number, z: number) => void };
  position?: { set?: (x: number, y: number, z: number) => void };
  updateMatrixWorld?: (force?: boolean) => void;
}

export interface NormalizeLoadedMeshDependencies {
  readonly Box3?: Box3Constructor;
}

export interface GlbModelEntity extends HTMLElement {
  getObject3D?: (type: string) => unknown;
}

export interface GlbModelComponentInstance {
  el: GlbModelEntity;
  data: GlbModelComponentData;
  modelChild: GlbModelEntity | null;
  hitboxEl: HTMLElement | null;
  fallbackGroup: HTMLElement | null;
  modelLoadedHandler: ((evt: Event) => void) | null;
  modelErrorHandler: (() => void) | null;
  init: () => void;
  mountFallback: () => void;
  remove: () => void;
}

function createGlbHitboxProxy(maxExtent: number): HTMLElement {
  const extent = Math.max(
    PERFORMANCE_BUDGET_TOKENS.GLB_HITBOX_MIN_EXTENT_M,
    maxExtent || ROOM_LAYOUT_TOKENS.MODEL_MAX_EXTENT_M,
  );
  const hitbox = document.createElement("a-box");
  hitbox.setAttribute("class", "cv-glb-hitbox clickable");
  hitbox.setAttribute("width", String(extent));
  hitbox.setAttribute("height", String(extent));
  hitbox.setAttribute("depth", String(extent));
  hitbox.setAttribute("position", `0 ${Number((extent / 2).toFixed(4))} 0`);
  hitbox.setAttribute(
    "material",
    "shader: flat; opacity: 0; transparent: true; depthWrite: false",
  );
  return hitbox;
}

function syncHitboxToNormalizedBounds(
  hitboxEl: HTMLElement | null,
  rootObj: unknown,
  maxExtent: number,
): void {
  if (!hitboxEl) {
    return;
  }
  const globalThree = globalThis as unknown as {
    AFRAME?: { THREE?: { Box3?: Box3Constructor } };
    THREE?: { Box3?: Box3Constructor };
  };
  const box3Ctor = globalThree.AFRAME?.THREE?.Box3 ?? globalThree.THREE?.Box3;
  const bounds = measureLocalObjectBounds(rootObj, box3Ctor);
  if (!bounds) {
    return;
  }
  const spanX = Math.abs(bounds.max.x - bounds.min.x);
  const spanY = Math.abs(bounds.max.y - bounds.min.y);
  const spanZ = Math.abs(bounds.max.z - bounds.min.z);
  const longest = Math.max(spanX, spanY, spanZ);
  if (!Number.isFinite(longest) || longest <= 0) {
    return;
  }
  const scale = maxExtent / longest;
  const minSize = PERFORMANCE_BUDGET_TOKENS.GLB_HITBOX_MIN_EXTENT_M;
  const w = Number(Math.max(minSize, spanX * scale).toFixed(4));
  const h = Number(Math.max(minSize, spanY * scale).toFixed(4));
  const d = Number(Math.max(minSize, spanZ * scale).toFixed(4));
  hitboxEl.setAttribute("width", String(w));
  hitboxEl.setAttribute("height", String(h));
  hitboxEl.setAttribute("depth", String(d));
  hitboxEl.setAttribute("position", `0 ${Number(((spanY * scale) / 2).toFixed(4))} 0`);
}

function createFallbackSculpture(): HTMLElement {
  const group = document.createElement("a-entity");
  group.setAttribute("class", "cv-glb-fallback clickable");
  group.setAttribute("position", "0 0.1 0");

  const sphere = document.createElement("a-sphere");
  sphere.setAttribute("radius", "0.25");
  sphere.setAttribute("position", "0 0.25 0");
  sphere.setAttribute("color", GLB_FALLBACK_COLORS.PRIMARY);
  sphere.setAttribute("material", "shader: lambert");

  const cone = document.createElement("a-cone");
  cone.setAttribute("radius-bottom", "0.28");
  cone.setAttribute("radius-top", "0.1");
  cone.setAttribute("height", "0.4");
  cone.setAttribute("position", "0 -0.05 0");
  cone.setAttribute("color", GLB_FALLBACK_COLORS.SECONDARY);
  cone.setAttribute("material", "shader: lambert");

  const ring = document.createElement("a-ring");
  ring.setAttribute("radius-inner", "0.28");
  ring.setAttribute("radius-outer", "0.34");
  ring.setAttribute("position", "0 0.1 0");
  ring.setAttribute("rotation", "90 0 0");
  ring.setAttribute("color", GLB_FALLBACK_COLORS.RING);
  ring.setAttribute("material", "shader: lambert; side: double");

  group.append(sphere, cone, ring);
  return group;
}

export function normalizeLoadedMesh(
  rootObj: unknown,
  maxExtent: number,
  deps: NormalizeLoadedMeshDependencies = {},
): void {
  const globalThree = globalThis as unknown as {
    AFRAME?: { THREE?: { Box3?: Box3Constructor } };
    THREE?: { Box3?: Box3Constructor };
  };
  const box3Ctor =
    deps.Box3 ?? globalThree.AFRAME?.THREE?.Box3 ?? globalThree.THREE?.Box3;

  const bounds = measureLocalObjectBounds(rootObj, box3Ctor);
  if (!bounds) {
    return;
  }

  const transform = computeModelNormalizationTransform(
    bounds.min,
    bounds.max,
    maxExtent,
  );
  const obj3D = rootObj as ThreeLikeObject3D;
  obj3D.scale?.set?.(transform.scale, transform.scale, transform.scale);
  obj3D.position?.set?.(
    transform.offset.x,
    transform.offset.y,
    transform.offset.z,
  );
  obj3D.updateMatrixWorld?.(true);
}

interface DisposableMapLike {
  dispose?: () => void;
}

interface PbrMaterialLike extends Record<string, unknown> {
  isMeshStandardMaterial?: boolean;
  isMeshPhysicalMaterial?: boolean;
  isMeshLambertMaterial?: boolean;
  color?: unknown;
  map?: DisposableMapLike | null;
  emissive?: unknown;
  emissiveIntensity?: number;
  emissiveMap?: DisposableMapLike | null;
  alphaMap?: DisposableMapLike | null;
  normalMap?: DisposableMapLike | null;
  roughnessMap?: DisposableMapLike | null;
  metalnessMap?: DisposableMapLike | null;
  aoMap?: DisposableMapLike | null;
  bumpMap?: DisposableMapLike | null;
  transparent?: boolean;
  opacity?: number;
  side?: unknown;
  alphaTest?: number;
  dispose?: () => void;
}

const PBR_ONLY_TEXTURE_SLOTS = [
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "aoMap",
  "bumpMap",
] as const;

/**
 * Downgrades PBR MeshStandardMaterial instances on a loaded GLB hierarchy to
 * MeshLambertMaterial while preserving baseColorTexture and disposing unused PBR maps.
 */
export function downgradeGlbMaterialsToLambert(
  rootObj: unknown,
  threeOverride?: { MeshLambertMaterial?: new (params: Record<string, unknown>) => unknown },
): void {
  if (!rootObj || typeof rootObj !== "object") {
    return;
  }
  const globalThree = globalThis as unknown as {
    AFRAME?: {
      THREE?: {
        MeshLambertMaterial?: new (params: Record<string, unknown>) => unknown;
      };
    };
    THREE?: {
      MeshLambertMaterial?: new (params: Record<string, unknown>) => unknown;
    };
  };
  const LambertCtor =
    threeOverride?.MeshLambertMaterial ??
    globalThree.AFRAME?.THREE?.MeshLambertMaterial ??
    globalThree.THREE?.MeshLambertMaterial;
  if (typeof LambertCtor !== "function") {
    return;
  }

  const convertSingle = (mat: unknown): unknown => {
    if (!mat || typeof mat !== "object") {
      return mat;
    }
    const pbr = mat as PbrMaterialLike;
    if (pbr.isMeshLambertMaterial) {
      return mat;
    }
    const isPbr =
      Boolean(pbr.isMeshStandardMaterial) ||
      Boolean(pbr.isMeshPhysicalMaterial) ||
      "roughness" in pbr ||
      "metalness" in pbr ||
      "normalMap" in pbr;
    if (!isPbr) {
      return mat;
    }

    const params: Record<string, unknown> = {
      map: pbr.map ?? null,
      transparent: Boolean(pbr.transparent),
      opacity: typeof pbr.opacity === "number" ? pbr.opacity : 1,
    };
    if (pbr.color !== undefined) params.color = pbr.color;
    if (pbr.emissive !== undefined) params.emissive = pbr.emissive;
    if (typeof pbr.emissiveIntensity === "number") {
      params.emissiveIntensity = pbr.emissiveIntensity;
    }
    if (pbr.emissiveMap) params.emissiveMap = pbr.emissiveMap;
    if (pbr.alphaMap) params.alphaMap = pbr.alphaMap;
    if (pbr.side !== undefined) params.side = pbr.side;
    if (typeof pbr.alphaTest === "number") params.alphaTest = pbr.alphaTest;

    const lambert = new LambertCtor(params);
    const preserved = new Set<unknown>(
      [pbr.map, pbr.emissiveMap, pbr.alphaMap].filter(Boolean),
    );
    for (const slot of PBR_ONLY_TEXTURE_SLOTS) {
      const tex = pbr[slot];
      if (tex && !preserved.has(tex) && typeof tex.dispose === "function") {
        tex.dispose();
      }
    }
    pbr.dispose?.();
    return lambert;
  };

  const visit = (node: unknown): void => {
    if (!node || typeof node !== "object") {
      return;
    }
    const mesh = node as { material?: unknown };
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(convertSingle);
    } else if (mesh.material) {
      mesh.material = convertSingle(mesh.material);
    }
  };

  const traversable = rootObj as {
    traverse?: (cb: (node: unknown) => void) => void;
  };
  if (typeof traversable.traverse === "function") {
    traversable.traverse(visit);
  } else {
    visit(rootObj);
  }
}

export function createGlbModelComponentDefinition(
  deps: GlbModelComponentDependencies = {},
) {
  const resolvePerfStore = () =>
    deps.performancePreferencesStore ?? getSharedPerformancePreferencesStore();

  return {
    schema: {
      src: { type: "string", default: "" },
      maxExtent: {
        type: "number",
        default: ROOM_LAYOUT_TOKENS.MODEL_MAX_EXTENT_M,
      },
    },

    init: function (this: GlbModelComponentInstance) {
      this.modelChild = null;
      this.hitboxEl = null;
      this.fallbackGroup = null;
      this.modelLoadedHandler = null;
      this.modelErrorHandler = null;

      if (!this.data?.src) {
        this.mountFallback();
        return;
      }

      const maxExtent =
        this.data.maxExtent || ROOM_LAYOUT_TOKENS.MODEL_MAX_EXTENT_M;
      const modelEl = document.createElement("a-entity") as GlbModelEntity;
      modelEl.setAttribute("gltf-model", this.data.src);

      const hitbox = createGlbHitboxProxy(maxExtent);

      this.modelLoadedHandler = (evt: Event) => {
        const detail = (evt as CustomEvent<{ model?: unknown }>).detail;
        const targetObj =
          detail?.model ??
          modelEl.getObject3D?.("mesh") ??
          this.el.getObject3D?.("mesh");
        if (resolvePerfStore().getResolvedProfile().glbLambertDowngrade) {
          downgradeGlbMaterialsToLambert(targetObj);
        }
        syncHitboxToNormalizedBounds(this.hitboxEl, targetObj, maxExtent);
        normalizeLoadedMesh(targetObj, maxExtent);
      };

      this.modelErrorHandler = () => {
        this.mountFallback();
      };

      modelEl.addEventListener?.("model-loaded", this.modelLoadedHandler);
      modelEl.addEventListener?.("model-error", this.modelErrorHandler);

      this.modelChild = modelEl;
      this.hitboxEl = hitbox;
      this.el.append(modelEl, hitbox);
    },

    mountFallback: function (this: GlbModelComponentInstance) {
      if (this.hitboxEl) {
        this.hitboxEl.remove();
        this.hitboxEl = null;
      }
      if (this.modelChild) {
        if (this.modelLoadedHandler) {
          this.modelChild.removeEventListener?.(
            "model-loaded",
            this.modelLoadedHandler,
          );
        }
        if (this.modelErrorHandler) {
          this.modelChild.removeEventListener?.(
            "model-error",
            this.modelErrorHandler,
          );
        }
        this.modelChild.remove();
        this.modelChild = null;
      }

      if (!this.fallbackGroup) {
        this.fallbackGroup = createFallbackSculpture();
        this.el.appendChild(this.fallbackGroup);
      }
    },

    remove: function (this: GlbModelComponentInstance) {
      if (this.hitboxEl) {
        this.hitboxEl.remove();
        this.hitboxEl = null;
      }
      if (this.modelChild) {
        if (this.modelLoadedHandler) {
          this.modelChild.removeEventListener?.(
            "model-loaded",
            this.modelLoadedHandler,
          );
        }
        if (this.modelErrorHandler) {
          this.modelChild.removeEventListener?.(
            "model-error",
            this.modelErrorHandler,
          );
        }
        this.modelChild.remove();
        this.modelChild = null;
      }
      if (this.fallbackGroup) {
        this.fallbackGroup.remove();
        this.fallbackGroup = null;
      }
      this.modelLoadedHandler = null;
      this.modelErrorHandler = null;
    },
  };
}

export function registerGlbModelComponent(): void {
  const globalAframe = (
    globalThis as unknown as {
      AFRAME?: { registerComponent: (name: string, def: unknown) => void };
    }
  ).AFRAME;
  if (globalAframe && typeof globalAframe.registerComponent === "function") {
    globalAframe.registerComponent(
      "cv-glb-model",
      createGlbModelComponentDefinition(),
    );
  }
}

if (typeof globalThis !== "undefined") {
  registerGlbModelComponent();
}
