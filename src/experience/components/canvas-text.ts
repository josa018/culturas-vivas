import {
  drawMeasuredBillboard,
  measureBillboardLayout,
  renderCanvasTextBlock,
  type CanvasContext2DLike,
} from "../canvas-text-renderer";
import {
  CANVAS_TEXT_DEFAULTS,
  RENDERER_QUALITY_TOKENS,
} from "../constants";
import {
  getSharedPerformancePreferencesStore,
  type PerformancePreferencesStore,
} from "../performance-preferences-store";

export interface CanvasTextComponentData {
  mode: "label" | "billboard";
  value: string;
  creatorName: string;
  description: string;
  color: string;
  align: "left" | "center" | "right";
  baseline: "top" | "middle" | "bottom";
  fontSizePx: number;
  fontWeight: string;
  canvasWidth: number;
  canvasHeight: number;
  maxLines: number;
  backgroundColor: string;
  paddingX: number;
  paddingY: number;
  titleRightReservePx: number;
  autoHeight: boolean;
}

export interface DisposableCanvasTextureLike {
  needsUpdate: boolean;
  colorSpace?: string;
  anisotropy?: number;
  generateMipmaps?: boolean;
  minFilter?: number;
  magFilter?: number;
  dispose: () => void;
}

export interface CanvasTextComponentDependencies {
  readonly createCanvas?: (
    width: number,
    height: number,
  ) => HTMLCanvasElement | null;
  readonly createTexture?: (
    canvas: HTMLCanvasElement,
  ) => DisposableCanvasTextureLike | null;
  readonly performancePreferencesStore?: PerformancePreferencesStore;
}

export interface CanvasTextElement extends HTMLElement {
  getObject3D?: (type: string) => {
    material?: {
      map?: unknown;
      transparent?: boolean;
      depthWrite?: boolean;
      opacity?: number;
      toneMapped?: boolean;
      needsUpdate?: boolean;
    };
  } | null;
}

export interface CanvasTextComponentInstance {
  el: CanvasTextElement;
  data: CanvasTextComponentData;
  currentTexture: DisposableCanvasTextureLike | null;
  object3dSetHandler?: ((evt?: Event) => void) | null;
  init: () => void;
  update: () => void;
  remove: () => void;
}

function defaultCreateCanvas(
  width: number,
  height: number,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function defaultCreateTexture(
  canvas: HTMLCanvasElement,
): DisposableCanvasTextureLike | null {
  const threeGlobal = (
    globalThis as unknown as {
      THREE?: {
        CanvasTexture?: new (c: HTMLCanvasElement) => DisposableCanvasTextureLike;
        SRGBColorSpace?: string;
      };
    }
  ).THREE;

  if (!threeGlobal?.CanvasTexture) {
    return null;
  }

  const texture = new threeGlobal.CanvasTexture(canvas);
  if (threeGlobal.SRGBColorSpace && "colorSpace" in texture) {
    texture.colorSpace = threeGlobal.SRGBColorSpace;
  }
  return texture;
}

function resolveElementOpacity(el: HTMLElement): number {
  const raw = el.getAttribute("data-opacity");
  if (raw === null || raw === "") {
    return 1;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : 1;
}

function syncCanvasTextMeshMaterial(instance: CanvasTextComponentInstance): void {
  const mesh = instance.el.getObject3D?.("mesh");
  if (!mesh?.material || !instance.currentTexture) {
    return;
  }
  mesh.material.map = instance.currentTexture;
  mesh.material.transparent = true;
  if (!instance.data?.backgroundColor?.trim()) {
    mesh.material.depthWrite = false;
  }
  mesh.material.opacity = resolveElementOpacity(instance.el);
  mesh.material.toneMapped = false;
  mesh.material.needsUpdate = true;
}

function disposeActiveTexture(instance: CanvasTextComponentInstance): void {
  if (instance.currentTexture) {
    instance.currentTexture.dispose();
    instance.currentTexture = null;
  }
  const mesh = instance.el.getObject3D?.("mesh");
  if (mesh?.material) {
    mesh.material.map = null;
    mesh.material.needsUpdate = true;
  }
}

function serializeComponentAttr(
  options: Partial<CanvasTextComponentData>,
): string {
  const entries: string[] = [];
  for (const [key, val] of Object.entries(options)) {
    if (val === undefined) {
      continue;
    }
    const sanitized = String(val).replace(/;/g, ",").replace(/:/g, " ");
    if (key === "value" || key === "creatorName" || key === "description") {
      entries.push(`${key}: ${String(val).replace(/;/g, ",")}`);
    } else {
      entries.push(`${key}: ${sanitized}`);
    }
  }
  return entries.join("; ");
}

export function setCanvasTextElement(
  el: HTMLElement,
  options: Partial<CanvasTextComponentData>,
): void {
  if (typeof options.value === "string") {
    el.setAttribute("value", options.value);
  }
  const serialized = serializeComponentAttr(options);
  if (serialized.length > 0) {
    el.setAttribute("cv-canvas-text", serialized);
  }
}

export interface CreateCanvasTextPlaneOptions
  extends Partial<CanvasTextComponentData> {
  readonly width: number;
  readonly height: number;
  readonly position?: string;
  readonly className?: string;
  readonly id?: string;
  readonly visible?: string;
}

export function createCanvasTextPlane(
  options: CreateCanvasTextPlaneOptions,
): HTMLElement {
  const plane = document.createElement("a-plane");
  plane.setAttribute("width", String(options.width));
  plane.setAttribute("height", String(options.height));
  const hasOpaqueBg = Boolean(options.backgroundColor?.trim());
  plane.setAttribute(
    "material",
    hasOpaqueBg
      ? "shader: flat; transparent: true; side: double; toneMapped: false"
      : "shader: flat; transparent: true; depthWrite: false; side: double; toneMapped: false",
  );
  if (options.position) {
    plane.setAttribute("position", options.position);
  }
  if (options.className) {
    plane.setAttribute("class", options.className);
  }
  if (options.id) {
    plane.setAttribute("id", options.id);
  }
  if (options.visible) {
    plane.setAttribute("visible", options.visible);
  }

  const componentOptions: Partial<CanvasTextComponentData> = {
    mode: options.mode ?? "label",
    value: options.value ?? "",
    creatorName: options.creatorName ?? "",
    description: options.description ?? "",
    color: options.color ?? "#ffffff",
    align: options.align ?? "center",
    baseline: options.baseline ?? "middle",
    fontSizePx: options.fontSizePx ?? CANVAS_TEXT_DEFAULTS.DEFAULT_FONT_SIZE_PX,
    fontWeight: options.fontWeight ?? CANVAS_TEXT_DEFAULTS.DEFAULT_FONT_WEIGHT,
    canvasWidth: options.canvasWidth ?? CANVAS_TEXT_DEFAULTS.DEFAULT_CANVAS_WIDTH,
    canvasHeight:
      options.canvasHeight ?? CANVAS_TEXT_DEFAULTS.DEFAULT_CANVAS_HEIGHT,
    maxLines: options.maxLines ?? 2,
    backgroundColor: options.backgroundColor ?? "",
    paddingX: options.paddingX ?? CANVAS_TEXT_DEFAULTS.DEFAULT_PADDING_X_PX,
    paddingY: options.paddingY ?? CANVAS_TEXT_DEFAULTS.DEFAULT_PADDING_Y_PX,
    titleRightReservePx: options.titleRightReservePx ?? 0,
    autoHeight: options.autoHeight ?? false,
  };

  setCanvasTextElement(plane, componentOptions);
  return plane;
}

export function createCanvasTextComponentDefinition(
  deps: CanvasTextComponentDependencies = {},
) {
  const createCanvas = deps.createCanvas ?? defaultCreateCanvas;
  const createTexture = deps.createTexture ?? defaultCreateTexture;

  return {
    dependencies: ["geometry", "material"],
    schema: {
      mode: { type: "string", default: "label" },
      value: { type: "string", default: "" },
      creatorName: { type: "string", default: "" },
      description: { type: "string", default: "" },
      color: { type: "string", default: "#ffffff" },
      align: { type: "string", default: "center" },
      baseline: { type: "string", default: "middle" },
      fontSizePx: {
        type: "number",
        default: CANVAS_TEXT_DEFAULTS.DEFAULT_FONT_SIZE_PX,
      },
      fontWeight: {
        type: "string",
        default: CANVAS_TEXT_DEFAULTS.DEFAULT_FONT_WEIGHT,
      },
      canvasWidth: {
        type: "number",
        default: CANVAS_TEXT_DEFAULTS.DEFAULT_CANVAS_WIDTH,
      },
      canvasHeight: {
        type: "number",
        default: CANVAS_TEXT_DEFAULTS.DEFAULT_CANVAS_HEIGHT,
      },
      maxLines: { type: "number", default: 2 },
      backgroundColor: { type: "string", default: "" },
      paddingX: {
        type: "number",
        default: CANVAS_TEXT_DEFAULTS.DEFAULT_PADDING_X_PX,
      },
      paddingY: {
        type: "number",
        default: CANVAS_TEXT_DEFAULTS.DEFAULT_PADDING_Y_PX,
      },
      titleRightReservePx: {
        type: "number",
        default: 0,
      },
      autoHeight: {
        type: "boolean",
        default: false,
      },
    },

    init: function (this: CanvasTextComponentInstance) {
      this.currentTexture = null;
      const onObject3dSet = () => {
        syncCanvasTextMeshMaterial(this);
      };
      this.object3dSetHandler = onObject3dSet;
      this.el.addEventListener?.("object3dset", onObject3dSet);
      this.update();
    },

    update: function (this: CanvasTextComponentInstance) {
      const value = this.data.value ?? "";
      this.el.setAttribute("value", value);

      disposeActiveTexture(this);

      const profile = (
        deps.performancePreferencesStore ??
        getSharedPerformancePreferencesStore()
      ).getResolvedProfile();
      const canvasScale = profile.textCanvasScaleFactor;

      const width = Math.max(
        64,
        Math.round(
          this.data.canvasWidth || CANVAS_TEXT_DEFAULTS.DEFAULT_CANVAS_WIDTH,
        ),
      );
      const height = Math.max(
        32,
        Math.round(
          this.data.canvasHeight || CANVAS_TEXT_DEFAULTS.DEFAULT_CANVAS_HEIGHT,
        ),
      );
      const scaledWidth = Math.max(64, Math.round(width * canvasScale));
      const scaledHeight = Math.max(32, Math.round(height * canvasScale));

      const canvas = createCanvas(scaledWidth, scaledHeight);
      if (!canvas) {
        return;
      }
      canvas.width = scaledWidth;
      canvas.height = scaledHeight;

      const ctx = canvas.getContext("2d") as unknown as
        | (CanvasContext2DLike & {
            save?: () => void;
            restore?: () => void;
            scale?: (sx: number, sy: number) => void;
          })
        | null;
      if (!ctx) {
        return;
      }

      if (this.data.mode === "billboard") {
        const billboardConfig = {
          ctx,
          canvasWidth: width,
          canvasHeight: height,
          title: value,
          creatorName: this.data.creatorName ?? "",
          description: this.data.description ?? "",
          titleColor: this.data.color || CANVAS_TEXT_DEFAULTS.BILLBOARD_TITLE_COLOR,
          backgroundColor: this.data.backgroundColor ?? "",
          paddingX: this.data.paddingX,
          paddingY: this.data.paddingY,
          titleRightReservePx: this.data.titleRightReservePx ?? 0,
        };
        const layout = measureBillboardLayout(billboardConfig);
        const finalCanvasHeight = this.data.autoHeight
          ? layout.contentHeightPx
          : height;
        const scaledFinalHeight = Math.max(
          32,
          Math.round(finalCanvasHeight * canvasScale),
        );
        if (canvas.height !== scaledFinalHeight) {
          canvas.height = scaledFinalHeight;
        }
        if (canvasScale !== 1 && typeof ctx.scale === "function") {
          ctx.save?.();
          ctx.scale(canvasScale, canvasScale);
          drawMeasuredBillboard(billboardConfig, layout, finalCanvasHeight);
          ctx.restore?.();
        } else {
          drawMeasuredBillboard(billboardConfig, layout, finalCanvasHeight);
        }
        if (this.data.autoHeight) {
          const planeWidth = Number(this.el.getAttribute("width"));
          if (Number.isFinite(planeWidth) && planeWidth > 0) {
            const worldHeight = Number(
              (planeWidth * (finalCanvasHeight / width)).toFixed(3),
            );
            // Sync geometry immediately so A-Frame Three.js mesh does not wait for MutationObserver.
            this.el.setAttribute(
              "geometry",
              `primitive: plane; width: ${planeWidth}; height: ${worldHeight}`,
            );
            this.el.setAttribute("height", String(worldHeight));
            const resizeEvt =
              typeof CustomEvent !== "undefined"
                ? new CustomEvent("cv-billboard-resized", {
                    detail: {
                      width: planeWidth,
                      height: worldHeight,
                      contentHeightPx: finalCanvasHeight,
                    },
                    bubbles: true,
                  })
                : ({
                    type: "cv-billboard-resized",
                    detail: {
                      width: planeWidth,
                      height: worldHeight,
                      contentHeightPx: finalCanvasHeight,
                    },
                    bubbles: true,
                  } as unknown as Event);
            this.el.dispatchEvent(resizeEvt);
          }
        }
      } else {
        if (canvasScale !== 1 && typeof ctx.scale === "function") {
          ctx.save?.();
          ctx.scale(canvasScale, canvasScale);
        }
        renderCanvasTextBlock({
          ctx,
          canvasWidth: width,
          canvasHeight: height,
          value,
          color: this.data.color || "#ffffff",
          align: this.data.align || "center",
          baseline: this.data.baseline || "middle",
          fontSizePx:
            this.data.fontSizePx || CANVAS_TEXT_DEFAULTS.DEFAULT_FONT_SIZE_PX,
          fontWeight:
            this.data.fontWeight || CANVAS_TEXT_DEFAULTS.DEFAULT_FONT_WEIGHT,
          maxLines: this.data.maxLines,
          backgroundColor: this.data.backgroundColor ?? "",
          paddingX: this.data.paddingX,
          paddingY: this.data.paddingY,
        });
        if (canvasScale !== 1 && typeof ctx.scale === "function") {
          ctx.restore?.();
        }
      }

      const texture = createTexture(canvas);
      if (!texture) {
        return;
      }
      const threeGlobal = (
        globalThis as unknown as {
          THREE?: {
            LinearMipmapLinearFilter?: number;
            LinearFilter?: number;
          };
        }
      ).THREE;
      texture.anisotropy = profile.textTextureAnisotropy;
      texture.generateMipmaps = true;
      if (typeof threeGlobal?.LinearMipmapLinearFilter === "number") {
        texture.minFilter = threeGlobal.LinearMipmapLinearFilter;
      }
      if (typeof threeGlobal?.LinearFilter === "number") {
        texture.magFilter = threeGlobal.LinearFilter;
      }
      texture.needsUpdate = true;
      this.currentTexture = texture;
      syncCanvasTextMeshMaterial(this);
    },

    remove: function (this: CanvasTextComponentInstance) {
      if (this.object3dSetHandler) {
        this.el.removeEventListener?.("object3dset", this.object3dSetHandler);
        this.object3dSetHandler = null;
      }
      disposeActiveTexture(this);
    },
  };
}

export function registerCanvasTextComponent(
  deps?: CanvasTextComponentDependencies,
): void {
  const globalAFrame = (
    globalThis as unknown as {
      AFRAME?: {
        components: Record<string, unknown>;
        registerComponent: (name: string, def: unknown) => void;
      };
    }
  ).AFRAME;

  if (globalAFrame && !globalAFrame.components["cv-canvas-text"]) {
    globalAFrame.registerComponent(
      "cv-canvas-text",
      createCanvasTextComponentDefinition(deps),
    );
  }
}

registerCanvasTextComponent();
