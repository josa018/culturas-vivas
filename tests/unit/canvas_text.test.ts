import { describe, it, expect, vi } from "vitest";
import {
  wrapCanvasTextLines,
  measureAndDrawBillboard,
  estimateBillboardContentHeightPx,
  type CanvasContext2DLike,
} from "../../src/experience/canvas-text-renderer";
import {
  createCanvasTextComponentDefinition,
  createCanvasTextPlane,
  type DisposableCanvasTextureLike,
} from "../../src/experience/components/canvas-text";
import {
  EXHIBIT_DICTIONARY,
  RENDERER_QUALITY_TOKENS,
} from "../../src/experience/constants";

function createMockContext2D(): {
  ctx: CanvasContext2DLike;
  fillTextCalls: Array<{
    text: string;
    x: number;
    y: number;
    font: string;
    fillStyle: string;
  }>;
} {
  const fillTextCalls: Array<{
    text: string;
    x: number;
    y: number;
    font: string;
    fillStyle: string;
  }> = [];

  const ctx: CanvasContext2DLike = {
    font: "400 32px sans-serif",
    fillStyle: "#ffffff",
    textAlign: "left",
    textBaseline: "top",
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn((text: string, x: number, y: number) => {
      fillTextCalls.push({ text, x, y, font: ctx.font, fillStyle: ctx.fillStyle });
    }),
    measureText: vi.fn((text: string) => ({
      // Deterministic ~14px glyph metric scaled slightly for bold headers
      width: text.length * (ctx.font.includes("700") ? 18 : 14),
    })),
  };

  return { ctx, fillTextCalls };
}

describe("Canvas Text Renderer & cv-canvas-text Component", () => {
  it("preserves Spanish diacritics and UI glyphs while wrapping without dropping characters", () => {
    const { ctx } = createMockContext2D();

    const unicodePhrases = [
      "Contenido próximamente",
      "Cosmovisión y Tradición",
      "Cultura Náayeri",
      "¿Cómo se elabora? ¡Único!",
      "◀ ▶ ⏸ 🔇 🔊 ✕",
    ];

    for (const phrase of unicodePhrases) {
      const result = wrapCanvasTextLines({
        ctx,
        text: phrase,
        maxWidthPx: 1000,
      });
      expect(result.lines.join(" ")).toBe(phrase);
      expect(result.truncated).toBe(false);
    }

    const wrapped = wrapCanvasTextLines({
      ctx,
      text: "Arte tradicional indígena con chaquira ceremonial de colores vibrantes",
      maxWidthPx: 260,
      maxLines: 2,
    });
    expect(wrapped.lines.length).toBe(2);
    expect(wrapped.truncated).toBe(true);
    expect(wrapped.lines[1]?.endsWith("…")).toBe(true);
  });

  it("measureAndDrawBillboard orders Title -> Description -> Creator with hierarchical colors and reserves creator budget cleanly", () => {
    const { ctx, fillTextCalls } = createMockContext2D();
    const longTitle =
      "Obra Ceremonial Wixárika de Cosmovisión Ancestral Nayarita Edición Conmemorativa";
    const longCreator =
      "Colectivo de Maestras y Maestros Artesanos de Santa Catarina Cuexcomatitlán NY";
    const longDescription =
      "Pieza representativa elaborada con chaquira de vidrio adherida mediante cera sobre jícara ceremonial, narrando el peregrinar sagrado hacia Wirikuta, la armonía del maíz, el venado azul y el abuelo fuego en la tradición viva.";

    expect(longTitle.length).toBeLessThanOrEqual(80);
    expect(longCreator.length).toBeLessThanOrEqual(80);
    expect(longDescription.length).toBeLessThanOrEqual(240);

    const layout = measureAndDrawBillboard({
      ctx,
      canvasWidth: 1560,
      canvasHeight: 680,
      title: longTitle,
      creatorName: longCreator,
      description: longDescription,
      backgroundColor: "#0f172a",
    });

    expect(layout.titleY).toBeGreaterThanOrEqual(0);
    expect(layout.contentHeightPx).toBeGreaterThan(260);
    expect(layout.contentHeightPx).toBeLessThanOrEqual(680);
    expect(layout.truncated).toBe(false);

    // Short metadata yields a tighter fitted contentHeightPx without dead trailing space
    const shortMock = createMockContext2D();
    const shortLayout = measureAndDrawBillboard({
      ctx: shortMock.ctx,
      canvasWidth: 1560,
      canvasHeight: 680,
      title: "Título breve",
      creatorName: "Autor",
      description: "Descripción corta.",
    });
    expect(shortLayout.contentHeightPx).toBeLessThan(layout.contentHeightPx);
    expect(shortLayout.contentHeightPx).toBeGreaterThanOrEqual(180);

    const estimatedShort = estimateBillboardContentHeightPx({
      canvasWidth: 1560,
      maxCanvasHeight: 680,
      title: "Título breve",
      creatorName: "Autor",
      description: "Descripción corta.",
    });
    const estimatedLong = estimateBillboardContentHeightPx({
      canvasWidth: 1560,
      maxCanvasHeight: 680,
      title: longTitle,
      creatorName: longCreator,
      description: longDescription,
    });
    expect(estimatedShort).toBeLessThan(estimatedLong);
    expect(estimatedLong).toBeLessThanOrEqual(680);
    expect(layout.descriptionLines.length).toBeGreaterThanOrEqual(2);
    expect(layout.creatorLines.length).toBeGreaterThanOrEqual(1);
    expect(layout.creatorY).not.toBeNull();
    expect(layout.descriptionY).toBeGreaterThan(layout.titleY);
    expect(layout.creatorY!).toBeGreaterThan(layout.descriptionY);

    const titleCall = fillTextCalls.find((c) => c.text === layout.titleLines[0]);
    const descCall = fillTextCalls.find((c) => c.text === layout.descriptionLines[0]);
    const creatorCall = fillTextCalls.find((c) => c.text === layout.creatorLines[0]);
    expect(titleCall?.font).toContain("55px");
    expect(descCall?.font).toContain("41px");
    expect(creatorCall?.font).toContain("36px");
    expect(titleCall?.fillStyle).toBe("#FDE68A");
    expect(descCall?.fillStyle).toBe("#EDE8DF");
    expect(descCall?.font).toContain("500");
    expect(creatorCall?.fillStyle).toBe("#CBD5E1");

    const renderedText = fillTextCalls.map((c) => c.text).join(" ");
    expect(renderedText).toContain("Wixárika");
    expect(renderedText).toContain("Santa Catarina");
    expect(renderedText).toContain(EXHIBIT_DICTIONARY.CREATOR_PREFIX);

    // Monotonic Y coordinates across every drawn fillText line (no vertical collision)
    for (let i = 1; i < fillTextCalls.length; i++) {
      expect(fillTextCalls[i]!.y).toBeGreaterThan(fillTextCalls[i - 1]!.y);
    }

    // Empty creator omits creator block cleanly
    const noCreatorMock = createMockContext2D();
    const noCreatorLayout = measureAndDrawBillboard({
      ctx: noCreatorMock.ctx,
      canvasWidth: 1560,
      canvasHeight: 540,
      title: "Título breve",
      creatorName: "   ",
      description: "Descripción corta.",
    });
    expect(noCreatorLayout.creatorY).toBeNull();
    expect(noCreatorLayout.creatorLines).toEqual([]);

    // Legacy over-limit text overflows gracefully with "…" instead of throwing
    const oversizedLayout = measureAndDrawBillboard({
      ctx,
      canvasWidth: 720,
      canvasHeight: 260,
      title: longTitle,
      creatorName: longCreator,
      description: `${longDescription} `.repeat(3),
    });
    expect(oversizedLayout.truncated).toBe(true);
    expect(
      oversizedLayout.descriptionLines[
        oversizedLayout.descriptionLines.length - 1
      ]?.endsWith("…"),
    ).toBe(true);
  });

  it("cv-canvas-text renders diacritics onto THREE.CanvasTexture and disposes textures on update and remove", () => {
    const { ctx, fillTextCalls } = createMockContext2D();
    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx),
    } as unknown as HTMLCanvasElement;

    const createdTextures: Array<{
      needsUpdate: boolean;
      colorSpace?: string;
      anisotropy?: number;
      generateMipmaps?: boolean;
      minFilter?: number;
      magFilter?: number;
      dispose: ReturnType<typeof vi.fn>;
    }> = [];

    (globalThis as unknown as { THREE?: unknown }).THREE = {
      LinearMipmapLinearFilter: 1008,
      LinearFilter: 1006,
    };

    const createTexture = vi.fn((): DisposableCanvasTextureLike => {
      const texture = {
        needsUpdate: false,
        colorSpace: "",
        anisotropy: 1,
        generateMipmaps: false,
        minFilter: 0,
        magFilter: 0,
        dispose: vi.fn(),
      };
      createdTextures.push(texture);
      return texture;
    });

    const def = createCanvasTextComponentDefinition({
      createCanvas: () => mockCanvas,
      createTexture,
    });

    const mockMaterial = {
      map: null as unknown,
      transparent: false,
      opacity: 1,
      toneMapped: true,
      needsUpdate: false,
    };

    const el = createCanvasTextPlane({
      width: 1.4,
      height: 0.25,
      value: "Contenido próximamente",
      color: "#EDE8DF",
      align: "center",
      fontSizePx: 42,
    }) as HTMLElement & {
      getObject3D?: (name: string) => unknown;
    };
    el.setAttribute("data-opacity", "0.25");
    expect(el.getAttribute("material")).toContain("toneMapped: false");
    let meshReady = false;
    el.getObject3D = vi.fn((name: string) =>
      name === "mesh" && meshReady ? { material: mockMaterial } : null,
    );

    const instance = Object.create(def);
    instance.el = el;
    instance.data = {
      value: "Contenido próximamente",
      color: "#EDE8DF",
      align: "center",
      baseline: "middle",
      fontSizePx: 42,
      fontWeight: "600",
      canvasWidth: 1024,
      canvasHeight: 192,
      maxLines: 2,
      backgroundColor: "",
      paddingX: 24,
      paddingY: 16,
      mode: "label",
      creatorName: "",
      description: "",
    };

    instance.init();
    expect(el.getAttribute("value")).toBe("Contenido próximamente");
    expect(fillTextCalls.map((c) => c.text)).toContain("Contenido próximamente");
    expect(createdTextures.length).toBe(1);
    expect(createdTextures[0]!.needsUpdate).toBe(true);
    expect(createdTextures[0]!.anisotropy).toBe(
      RENDERER_QUALITY_TOKENS.TEXTURE_ANISOTROPY,
    );
    expect(createdTextures[0]!.generateMipmaps).toBe(true);
    expect(createdTextures[0]!.minFilter).toBe(1008);
    expect(createdTextures[0]!.magFilter).toBe(1006);
    // Firing object3dset after init binds texture and honors data-opacity
    meshReady = true;
    el.dispatchEvent(new CustomEvent("object3dset", { detail: { type: "mesh" } }));
    expect(mockMaterial.map).toBe(createdTextures[0]);
    expect(mockMaterial.transparent).toBe(true);
    expect(mockMaterial.opacity).toBe(0.25);
    expect(mockMaterial.toneMapped).toBe(false);
    delete (globalThis as unknown as { THREE?: unknown }).THREE;

    // Update with another diacritic string disposes first texture and binds replacement
    instance.data = {
      ...instance.data,
      value: "Cosmovisión y Tradición",
    };
    instance.update();
    expect(createdTextures[0]!.dispose).toHaveBeenCalledTimes(1);
    expect(createdTextures.length).toBe(2);
    expect(mockMaterial.map).toBe(createdTextures[1]);
    expect(el.getAttribute("value")).toBe("Cosmovisión y Tradición");
    expect(fillTextCalls.map((c) => c.text)).toContain("Cosmovisión y Tradición");

    // Removal disposes current texture and clears mesh material map
    instance.remove();
    expect(createdTextures[1]!.dispose).toHaveBeenCalledTimes(1);
    expect(mockMaterial.map).toBeNull();
  });

  it("autoHeight billboard mode resizes canvas, plane height, and dispatches cv-billboard-resized", () => {
    const { ctx } = createMockContext2D();
    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx),
    } as unknown as HTMLCanvasElement;
    const createTexture = vi.fn((): DisposableCanvasTextureLike => ({
      needsUpdate: false,
      dispose: vi.fn(),
    }));
    const def = createCanvasTextComponentDefinition({
      createCanvas: () => mockCanvas,
      createTexture,
    });
    const el = createCanvasTextPlane({
      mode: "billboard",
      width: 1.56,
      height: 0.54,
      canvasWidth: 1560,
      canvasHeight: 540,
      value: "Pieza corta",
      creatorName: "",
      description: "Una sola línea.",
      autoHeight: true,
    });
    const resizedEvents: Array<{ width: number; height: number; contentHeightPx: number }> = [];
    el.addEventListener("cv-billboard-resized", (evt) => {
      resizedEvents.push(
        (evt as CustomEvent<{ width: number; height: number; contentHeightPx: number }>).detail,
      );
    });

    const instance = Object.create(def);
    instance.el = el;
    instance.data = {
      mode: "billboard",
      value: "Pieza corta",
      creatorName: "",
      description: "Una sola línea.",
      color: "#FDE68A",
      align: "left",
      baseline: "top",
      fontSizePx: 44,
      fontWeight: "600",
      canvasWidth: 1560,
      canvasHeight: 540,
      maxLines: 2,
      backgroundColor: "#0f172a",
      paddingX: 44,
      paddingY: 30,
      titleRightReservePx: 0,
      autoHeight: true,
    };

    instance.init();
    expect(mockCanvas.height).toBeLessThan(260);
    expect(mockCanvas.height).toBeGreaterThanOrEqual(180);
    const expectedWorldHeight = Number(
      (1.56 * (mockCanvas.height / 1560)).toFixed(3),
    );
    expect(Number(el.getAttribute("height"))).toBeCloseTo(
      expectedWorldHeight,
      3,
    );
    expect(el.getAttribute("geometry")).toContain(
      `height: ${expectedWorldHeight}`,
    );
    expect(resizedEvents.length).toBe(1);
    expect(resizedEvents[0]!.contentHeightPx).toBe(mockCanvas.height);
  });

  it("preserves full 1.0x text canvas dimensions and uses TEXT_TEXTURE_ANISOTROPY = 2 in Performance Mode", async () => {
    const {
      CANVAS_TEXT_DEFAULTS,
      PERFORMANCE_MODE,
      PERFORMANCE_RENDERER_TOKENS,
    } = await import("../../src/experience/constants");
    const { PerformancePreferencesStore } = await import(
      "../../src/experience/performance-preferences-store"
    );
    const map = new Map<string, string>();
    const perfStore = new PerformancePreferencesStore({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    });
    perfStore.setMode(PERFORMANCE_MODE.PERFORMANCE);

    const { ctx } = createMockContext2D();
    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ ...ctx, scale: vi.fn(), save: vi.fn(), restore: vi.fn() })),
    } as unknown as HTMLCanvasElement;
    const createdTextures: DisposableCanvasTextureLike[] = [];
    const def = createCanvasTextComponentDefinition({
      createCanvas: () => mockCanvas,
      createTexture: () => {
        const tex: DisposableCanvasTextureLike = {
          needsUpdate: false,
          anisotropy: 4,
          dispose: vi.fn(),
        };
        createdTextures.push(tex);
        return tex;
      },
      performancePreferencesStore: perfStore,
    });

    const el = createCanvasTextPlane({
      width: 1.4,
      height: 0.25,
      value: "Cultura Wixárika",
      canvasWidth: 1024,
      canvasHeight: 192,
    });
    const instance = Object.create(def);
    instance.el = el;
    instance.data = {
      mode: "label",
      value: "Cultura Wixárika",
      color: "#EDE8DF",
      align: "center",
      baseline: "middle",
      fontSizePx: 42,
      fontWeight: "600",
      canvasWidth: 1024,
      canvasHeight: 192,
      maxLines: 2,
      backgroundColor: "",
      paddingX: 24,
      paddingY: 16,
      creatorName: "",
      description: "",
      titleRightReservePx: 0,
      autoHeight: false,
    };

    instance.init();
    expect(mockCanvas.width).toBe(1024);
    expect(mockCanvas.height).toBe(192);
    expect(createdTextures[0]!.anisotropy).toBe(
      PERFORMANCE_RENDERER_TOKENS.TEXT_TEXTURE_ANISOTROPY,
    );

    const billboardEl = createCanvasTextPlane({
      mode: "billboard",
      width: 1.56,
      height: 0.68,
      value: "Pieza Wixárika",
      description: "Descripción cultural legible en modo ligero.",
      canvasWidth: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_WIDTH,
      canvasHeight: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_HEIGHT,
      autoHeight: true,
    });
    const billboardInstance = Object.create(def);
    billboardInstance.el = billboardEl;
    billboardInstance.data = {
      mode: "billboard",
      value: "Pieza Wixárika",
      creatorName: "",
      description: "Descripción cultural legible en modo ligero.",
      color: CANVAS_TEXT_DEFAULTS.BILLBOARD_TITLE_COLOR,
      align: "center",
      baseline: "middle",
      fontSizePx: CANVAS_TEXT_DEFAULTS.BILLBOARD_TITLE_FONT_PX,
      fontWeight: "700",
      canvasWidth: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_WIDTH,
      canvasHeight: CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_HEIGHT,
      maxLines: 4,
      backgroundColor: CANVAS_TEXT_DEFAULTS.BILLBOARD_BG_COLOR,
      paddingX: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_X_PX,
      paddingY: CANVAS_TEXT_DEFAULTS.BILLBOARD_PADDING_Y_PX,
      titleRightReservePx: 0,
      autoHeight: true,
    };

    billboardInstance.init();
    expect(mockCanvas.width).toBe(CANVAS_TEXT_DEFAULTS.BILLBOARD_CANVAS_WIDTH);
    expect(createdTextures[1]!.anisotropy).toBe(
      PERFORMANCE_RENDERER_TOKENS.TEXT_TEXTURE_ANISOTROPY,
    );
  });
});
