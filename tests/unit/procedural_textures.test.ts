import { describe, it, expect, vi } from "vitest";
import {
  DISPOSABLE_TEXTURE_SLOTS,
  PROCEDURAL_TEXTURE_TOKENS,
} from "../../src/experience/constants";
import {
  PROCEDURAL_TEXTURE_KIND,
  createLandscapeTextureSet,
  createProceduralTexture,
  createRoomTextureSet,
  type ProceduralCanvasContext2DLike,
  type ProceduralTextureLike,
} from "../../src/experience/procedural-textures";
import {
  ROOM_ENVIRONMENT_PRESETS,
  getRoomEnvironmentPreset,
} from "../../src/experience/room-environment-presets";
import { disposeObject3DResources } from "../../src/experience/three-disposal";
import { RoomId } from "../../src/shared/room-catalog";

function createMockTextureDeps() {
  const createdCanvases: Array<{ width: number; height: number }> = [];
  const createdTextures: Array<
    ProceduralTextureLike & { dispose: ReturnType<typeof vi.fn> }
  > = [];

  const lineWidthsOnStroke: number[] = [];
  const mockCtx: ProceduralCanvasContext2DLike = {
    fillStyle: "#000000",
    strokeStyle: "#ffffff",
    lineWidth: 1,
    globalAlpha: 1,
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(() => {
      lineWidthsOnStroke.push(mockCtx.lineWidth);
    }),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    createLinearGradient: vi.fn(() => ({
      addColorStop: vi.fn(),
    })),
    createRadialGradient: vi.fn(() => ({
      addColorStop: vi.fn(),
    })),
  };

  const deps = {
    createCanvas: (width: number, height: number) => {
      createdCanvases.push({ width, height });
      return {
        width,
        height,
        getContext: () => mockCtx,
      } as unknown as HTMLCanvasElement;
    },
    createTexture: (canvas: HTMLCanvasElement): ProceduralTextureLike => {
      const tex: ProceduralTextureLike & {
        dispose: ReturnType<typeof vi.fn>;
        minFilter?: number;
        magFilter?: number;
      } = {
        image: { width: canvas.width, height: canvas.height },
        wrapS: 0,
        wrapT: 0,
        repeat: { set: vi.fn() },
        anisotropy: 1,
        generateMipmaps: false,
        minFilter: 0,
        magFilter: 0,
        needsUpdate: false,
        colorSpace: "",
        dispose: vi.fn(),
      };
      createdTextures.push(tex);
      return tex;
    },
    repeatWrapping: 1000,
    clampToEdgeWrapping: 1001,
    linearMipmapLinearFilter: 1008,
    linearFilter: 1006,
    srgbColorSpace: "srgb",
  };

  return { deps, createdCanvases, createdTextures, mockCtx, lineWidthsOnStroke };
}

describe("Procedural Canvas Textures & Room Environment Presets", () => {
  it("generates all 8 procedural texture kinds within <= 512px bounds, anisotropy 4, proper wrapping, and clean disposal", () => {
    const { deps, createdCanvases, createdTextures, mockCtx } =
      createMockTextureDeps();

    const kinds = [
      PROCEDURAL_TEXTURE_KIND.STONE_BASALT,
      PROCEDURAL_TEXTURE_KIND.TERRACOTTA_FLAGSTONE,
      PROCEDURAL_TEXTURE_KIND.ADOBE_PLASTER,
      PROCEDURAL_TEXTURE_KIND.PINE_TIMBER,
      PROCEDURAL_TEXTURE_KIND.WATER_SHIMMER,
      PROCEDURAL_TEXTURE_KIND.WOVEN_FAJA,
      PROCEDURAL_TEXTURE_KIND.PETATE_REED,
      PROCEDURAL_TEXTURE_KIND.CONTACT_SHADOW,
    ];

    for (const kind of kinds) {
      const texture = createProceduralTexture(kind, "#D99B26", deps);
      expect(texture).not.toBeNull();
      expect(texture!.anisotropy).toBe(PROCEDURAL_TEXTURE_TOKENS.ANISOTROPY);
      expect(texture!.anisotropy).toBe(4);
      expect(texture!.generateMipmaps).toBe(true);
      expect(texture!.needsUpdate).toBe(true);
      if (kind === PROCEDURAL_TEXTURE_KIND.CONTACT_SHADOW) {
        expect(texture!.wrapS).toBe(deps.clampToEdgeWrapping);
        expect(texture!.wrapT).toBe(deps.clampToEdgeWrapping);
      } else {
        expect(texture!.wrapS).toBe(deps.repeatWrapping);
        expect(texture!.wrapT).toBe(deps.repeatWrapping);
      }
    }

    expect(createdCanvases).toHaveLength(8);
    for (const canvas of createdCanvases) {
      expect(canvas.width).toBeLessThanOrEqual(
        PROCEDURAL_TEXTURE_TOKENS.MAX_DIMENSION_PX,
      );
      expect(canvas.height).toBeLessThanOrEqual(
        PROCEDURAL_TEXTURE_TOKENS.MAX_DIMENSION_PX,
      );
    }
    expect(mockCtx.createRadialGradient).toHaveBeenCalled();

    // Verify clean disposal through disposeObject3DResources
    const mockNode = {
      material: {
        [DISPOSABLE_TEXTURE_SLOTS[0]]: createdTextures[0],
        dispose: vi.fn(),
      },
      traverse: (cb: (n: unknown) => void) => cb(mockNode),
    };
    const stats = disposeObject3DResources(mockNode);
    expect(stats.texturesDisposed).toBe(1);
    expect(createdTextures[0]!.dispose).toHaveBeenCalledTimes(1);
  });

  it("defines distinct declarative cultural environment presets for all 5 rooms and builds room texture sets", () => {
    const { deps, createdTextures } = createMockTextureDeps();
    const skyTops = new Set<string>();
    const fogColors = new Set<string>();

    for (const roomId of Object.values(RoomId)) {
      const preset = getRoomEnvironmentPreset(roomId);
      expect(preset).toBe(ROOM_ENVIRONMENT_PRESETS[roomId]);
      expect(preset.roomId).toBe(roomId);
      expect(preset.particleCount).toBeGreaterThanOrEqual(40);
      expect(preset.particleCount).toBeLessThanOrEqual(60);
      expect((preset as unknown as Record<string, unknown>).daisTexture).toBeUndefined();
      expect((preset as unknown as Record<string, unknown>).inlayTexture).toBeUndefined();
      skyTops.add(preset.skyGradient.horizonColor);
      fogColors.add(preset.fog.color);

      const textures = createRoomTextureSet(preset, deps);
      expect(textures.floor).not.toBeNull();
      expect(textures.column).not.toBeNull();
      expect(textures.trim).not.toBeNull();
      expect((textures as unknown as Record<string, unknown>).dais).toBeUndefined();
      expect((textures as unknown as Record<string, unknown>).inlay).toBeUndefined();
      expect(textures.contactShadow).not.toBeNull();
    }

    expect(skyTops.size).toBe(5);
    expect(fogColors.size).toBe(5);
    expect(createdTextures.length).toBe(20);
  });

  it("fills WOVEN_FAJA across full tile height, enforces trilinear mipmap filters, and widens grout strokes", () => {
    const { deps, mockCtx, lineWidthsOnStroke } = createMockTextureDeps();

    const fajaTex = createProceduralTexture(
      PROCEDURAL_TEXTURE_KIND.WOVEN_FAJA,
      "#D99B26",
      deps,
    ) as ProceduralTextureLike & { minFilter?: number; magFilter?: number };
    expect(mockCtx.fillRect).toHaveBeenCalledWith(
      0,
      0,
      PROCEDURAL_TEXTURE_TOKENS.TILE_SIZE_PX,
      PROCEDURAL_TEXTURE_TOKENS.TILE_SIZE_PX,
    );
    expect(fajaTex.minFilter).toBe(1008);
    expect(fajaTex.magFilter).toBe(1006);

    lineWidthsOnStroke.length = 0;
    createProceduralTexture(PROCEDURAL_TEXTURE_KIND.STONE_BASALT, "#D99B26", deps);
    expect(lineWidthsOnStroke.length).toBeGreaterThan(0);
    for (const lw of lineWidthsOnStroke) {
      expect(lw).toBeGreaterThanOrEqual(
        PROCEDURAL_TEXTURE_TOKENS.MIN_GROUT_LINE_WIDTH_PX,
      );
    }
  });

  it("enforces high-contrast sculpted lighting across all 5 room environment presets", () => {
    for (const roomId of Object.values(RoomId)) {
      const preset = getRoomEnvironmentPreset(roomId);
      expect(preset.lighting.hemisphereIntensity).toBeLessThanOrEqual(0.5);
      expect(preset.lighting.directionalIntensity).toBeGreaterThanOrEqual(1.15);
    }
  });

  it("generates neutral-luminance landscape relief textures with bumpMap deduplicated disposal", () => {
    const { deps, mockCtx } = createMockTextureDeps();
    const drawnColors: string[] = [];
    const origFillRect = mockCtx.fillRect;
    mockCtx.fillRect = vi.fn((...args: [number, number, number, number]) => {
      drawnColors.push(mockCtx.fillStyle);
      (origFillRect as (...a: number[]) => void)(...args);
    });

    const reliefKinds = [
      PROCEDURAL_TEXTURE_KIND.GROUND_GRAIN,
      PROCEDURAL_TEXTURE_KIND.ROCK_STRATA,
      PROCEDURAL_TEXTURE_KIND.FOLIAGE_GRAIN,
    ];
    for (const kind of reliefKinds) {
      drawnColors.length = 0;
      const tex = createProceduralTexture(kind, "#D99B26", deps) as ProceduralTextureLike & {
        minFilter?: number;
        magFilter?: number;
      };
      expect(tex).not.toBeNull();
      expect(tex.image).toEqual({ width: 256, height: 256 });
      expect(tex.wrapS).toBe(deps.repeatWrapping);
      expect(tex.wrapT).toBe(deps.repeatWrapping);
      expect(tex.minFilter).toBe(1008);
      expect(tex.magFilter).toBe(1006);
      expect(tex.anisotropy).toBe(4);
      expect(drawnColors.length).toBeGreaterThan(0);

      for (const colorStr of drawnColors) {
        const rgbMatch = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(colorStr);
        const hexMatch = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(colorStr);
        if (rgbMatch) {
          expect(Number(rgbMatch[1])).toBeGreaterThanOrEqual(
            PROCEDURAL_TEXTURE_TOKENS.NEUTRAL_MIN_LUMA,
          );
          expect(Number(rgbMatch[2])).toBeGreaterThanOrEqual(
            PROCEDURAL_TEXTURE_TOKENS.NEUTRAL_MIN_LUMA,
          );
          expect(Number(rgbMatch[3])).toBeGreaterThanOrEqual(
            PROCEDURAL_TEXTURE_TOKENS.NEUTRAL_MIN_LUMA,
          );
        } else if (hexMatch) {
          expect(parseInt(hexMatch[1]!, 16)).toBeGreaterThanOrEqual(
            PROCEDURAL_TEXTURE_TOKENS.NEUTRAL_MIN_LUMA,
          );
          expect(parseInt(hexMatch[2]!, 16)).toBeGreaterThanOrEqual(
            PROCEDURAL_TEXTURE_TOKENS.NEUTRAL_MIN_LUMA,
          );
          expect(parseInt(hexMatch[3]!, 16)).toBeGreaterThanOrEqual(
            PROCEDURAL_TEXTURE_TOKENS.NEUTRAL_MIN_LUMA,
          );
        } else {
          throw new Error(`Unexpected non-RGB/Hex relief draw color: ${colorStr}`);
        }
      }
    }

    const landscapeSet = createLandscapeTextureSet(deps);
    expect(landscapeSet.groundGrain).not.toBeNull();
    expect(landscapeSet.rockStrata).not.toBeNull();
    expect(landscapeSet.foliageGrain).not.toBeNull();

    const mockNode = {
      material: {
        map: landscapeSet.groundGrain,
        bumpMap: landscapeSet.groundGrain,
        dispose: vi.fn(),
      },
      traverse: (cb: (n: unknown) => void) => cb(mockNode),
    };
    const stats = disposeObject3DResources(mockNode);
    expect(stats.texturesDisposed).toBe(1);
    expect(landscapeSet.groundGrain!.dispose).toHaveBeenCalledTimes(1);
  });

  it("clamps anisotropy to 1 and halves procedural canvas size in Performance Mode", async () => {
    const { PERFORMANCE_MODE, PERFORMANCE_RENDERER_TOKENS } = await import(
      "../../src/experience/constants"
    );
    const { deps } = createMockTextureDeps();
    const tex = createProceduralTexture(
      PROCEDURAL_TEXTURE_KIND.STONE_BASALT,
      "#D99B26",
      {
        ...deps,
        performanceMode: PERFORMANCE_MODE.PERFORMANCE,
      },
    );
    expect(tex).not.toBeNull();
    expect(tex!.anisotropy).toBe(PERFORMANCE_RENDERER_TOKENS.TEXTURE_ANISOTROPY);
    expect(tex!.image).toEqual({
      width:
        PROCEDURAL_TEXTURE_TOKENS.TILE_SIZE_PX *
        PERFORMANCE_RENDERER_TOKENS.CANVAS_SCALE_FACTOR,
      height:
        PROCEDURAL_TEXTURE_TOKENS.TILE_SIZE_PX *
        PERFORMANCE_RENDERER_TOKENS.CANVAS_SCALE_FACTOR,
    });
  });
});
