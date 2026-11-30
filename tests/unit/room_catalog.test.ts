import { describe, it, expect } from "vitest";
import {
  DEFAULT_ROOM_ID,
  ROOM_CATALOG,
  ROOM_LAYOUT_TOKENS,
  ROOM_PORTAL_ACCENTS,
  ROOM_TITLES,
  RoomEnvironmentId,
  RoomId,
  STAND_LABELS,
  StandId,
  VESTIBULE_STATIC_ASSETS,
  computeRingTransform,
  getLobbyReturnTarget,
  getStaticStandItems,
  isEditableMediaStand,
  isValidRoomStand,
  resolveStandItemMediaUrl,
} from "../../src/shared/room-catalog";
import { ROOM_DEFINITIONS } from "../../src/experience/constants";

describe("Culture Room Catalog & Polar Layout", () => {
  it("defines LOBBY as DEFAULT_ROOM_ID plus all four Nayarit cultural rooms with bidirectional portals", () => {
    expect(DEFAULT_ROOM_ID).toBe(RoomId.LOBBY);
    expect(ROOM_TITLES[RoomId.LOBBY]).toBe("Vestíbulo Cultural");
    expect(ROOM_TITLES[RoomId.WIXARIKA]).toBe("Cultura Wixárika");
    expect(ROOM_TITLES[RoomId.NAAYERI]).toBe("Cultura Náayeri");
    expect(ROOM_TITLES[RoomId.ODAM]).toBe("Cultura O'dam");
    expect(ROOM_TITLES[RoomId.MEXICANERO]).toBe("Cultura Mexikan");
    expect(getLobbyReturnTarget()).toBe(RoomId.LOBBY);

    const lobby = ROOM_CATALOG[RoomId.LOBBY];
    expect(lobby.portals).toHaveLength(4);
    expect(lobby.portals.map((p) => p.targetRoomId)).toEqual([
      RoomId.WIXARIKA,
      RoomId.NAAYERI,
      RoomId.ODAM,
      RoomId.MEXICANERO,
    ]);
    expect(lobby.portals.map((p) => p.title)).toEqual([
      "Cultura Wixárika",
      "Cultura Náayeri",
      "Cultura O'dam",
      "Cultura Mexikan",
    ]);

    for (const cultureId of [
      RoomId.WIXARIKA,
      RoomId.NAAYERI,
      RoomId.ODAM,
      RoomId.MEXICANERO,
    ]) {
      const room = ROOM_CATALOG[cultureId];
      expect(room.portals).toHaveLength(1);
      expect(room.portals[0].targetRoomId).toBe(RoomId.LOBBY);
      expect(room.portals[0].title).toBe("Volver al Vestíbulo");
      expect(ROOM_PORTAL_ACCENTS[cultureId]).toBeTruthy();
    }
  });

  it("validates Lobby and cultural stand slots via isValidRoomStand", () => {
    expect(STAND_LABELS[StandId.BIENVENIDA]).toBe("Bienvenida");
    expect(STAND_LABELS[StandId.NAYARIT]).toBe("Pueblos de Nayarit");
    expect(STAND_LABELS[StandId.COSMOVISION]).toBe("Cosmovisión y Tradición");
    expect(STAND_LABELS[StandId.ARTE]).toBe("Arte y Artesanías");
    expect(STAND_LABELS[StandId.VESTIMENTA]).toBe("Vestimenta");
    expect(STAND_LABELS[StandId.GASTRONOMIA]).toBe("Gastronomía");
    expect(STAND_LABELS[StandId.VIVIENDA]).toBe("Vivienda");

    expect(isValidRoomStand(RoomId.WIXARIKA, StandId.VESTIMENTA)).toBe(true);
    expect(isValidRoomStand(RoomId.LOBBY, StandId.BIENVENIDA)).toBe(true);
    expect(isValidRoomStand(RoomId.LOBBY, StandId.VESTIMENTA)).toBe(false);
    expect(isValidRoomStand(RoomId.NAAYERI, StandId.BIENVENIDA)).toBe(false);
    expect(isValidRoomStand("UNKNOWN_ROOM", StandId.ARTE)).toBe(false);
  });

  it("computes inward-facing polar ring transforms at cardinal azimuths", () => {
    const north = computeRingTransform(
      0,
      ROOM_LAYOUT_TOKENS.RING_RADIUS_M,
      ROOM_LAYOUT_TOKENS.EYE_HEIGHT_M,
    );
    expect(north).toEqual({
      position: { x: 0, y: 1.6, z: -3.2 },
      rotation: { x: 0, y: 0, z: 0 },
    });

    const east = computeRingTransform(
      90,
      ROOM_LAYOUT_TOKENS.RING_RADIUS_M,
      ROOM_LAYOUT_TOKENS.EYE_HEIGHT_M,
    );
    expect(east).toEqual({
      position: { x: 3.2, y: 1.6, z: 0 },
      rotation: { x: 0, y: -90, z: 0 },
    });

    const south = computeRingTransform(
      180,
      ROOM_LAYOUT_TOKENS.RING_RADIUS_M,
      ROOM_LAYOUT_TOKENS.EYE_HEIGHT_M,
    );
    expect(south).toEqual({
      position: { x: 0, y: 1.6, z: 3.2 },
      rotation: { x: 0, y: 180, z: 0 },
    });
  });

  it("enforces minimum 45 deg separation and >= 2.45m chord across all 7 Wixárika stations", () => {
    const wixarika = ROOM_CATALOG[RoomId.WIXARIKA];
    expect(wixarika.model3d).not.toBeNull();
    expect(wixarika.stands).toHaveLength(5);
    expect(wixarika.portals).toHaveLength(1);

    const angles = [
      wixarika.model3d!.angleDeg,
      ...wixarika.stands.map((s) => s.angleDeg),
      ...wixarika.portals.map((p) => p.angleDeg),
    ];
    expect(angles).toHaveLength(7);

    const normalizeAngle = (a: number) => ((a % 360) + 360) % 360;
    const sorted = angles.map(normalizeAngle).sort((a, b) => a - b);

    let minDiffDeg = 360;
    for (let i = 0; i < sorted.length; i++) {
      const next = i === sorted.length - 1 ? sorted[0] + 360 : sorted[i + 1];
      const diff = next - sorted[i];
      if (diff < minDiffDeg) {
        minDiffDeg = diff;
      }
    }

    const minChordM =
      2 *
      ROOM_LAYOUT_TOKENS.RING_RADIUS_M *
      Math.sin((minDiffDeg * Math.PI) / 360);

    expect(minDiffDeg).toBeGreaterThanOrEqual(45);
    expect(Number(minChordM.toFixed(2))).toBeGreaterThanOrEqual(2.45);
  });

  it("maps all five rooms to RoomEnvironmentId presets without equirectangular skybox paths and grounds pedestal height to 1.2m", () => {
    expect(ROOM_LAYOUT_TOKENS.MODEL_PEDESTAL_HEIGHT_M).toBe(
      ROOM_LAYOUT_TOKENS.PEDESTAL_ELEVATION_M,
    );
    expect(ROOM_LAYOUT_TOKENS.MODEL_PEDESTAL_HEIGHT_M).toBe(1.2);
    expect(ROOM_LAYOUT_TOKENS.DEFAULT_MODEL_ROTATION_SPEED).toBe(0.35);

    const expectedPresets: Record<RoomId, RoomEnvironmentId> = {
      [RoomId.LOBBY]: RoomEnvironmentId.LOBBY,
      [RoomId.WIXARIKA]: RoomEnvironmentId.WIXARIKA,
      [RoomId.NAAYERI]: RoomEnvironmentId.NAAYERI,
      [RoomId.ODAM]: RoomEnvironmentId.ODAM,
      [RoomId.MEXICANERO]: RoomEnvironmentId.MEXICANERO,
    };

    for (const roomId of Object.values(RoomId)) {
      const entry = ROOM_CATALOG[roomId] as unknown as Record<string, unknown>;
      expect(entry.environmentPresetId).toBe(expectedPresets[roomId]);
      expect(entry.skyboxUrl).toBeUndefined();
      expect(entry.skyboxAssetId).toBeUndefined();
    }
  });

  it("elevates stand slots to STAND_ELEVATION_M (1.76m) while keeping portals at EYE_HEIGHT_M (1.6m)", () => {
    expect((ROOM_LAYOUT_TOKENS as Record<string, unknown>).STAND_ELEVATION_M).toBe(1.76);
    for (const roomDef of Object.values(ROOM_DEFINITIONS)) {
      for (const stand of roomDef.stands) {
        expect(stand.position.y).toBe(1.76);
      }
      for (const portal of roomDef.portals) {
        expect(portal.position.y).toBe(1.6);
      }
    }
  });

  it("locks Vestibule stands from CMS editing via isEditableMediaStand while allowing cultural stands", () => {
    expect(isEditableMediaStand(RoomId.WIXARIKA, StandId.VESTIMENTA)).toBe(true);
    expect(isEditableMediaStand(RoomId.NAAYERI, StandId.COSMOVISION)).toBe(true);
    expect(isEditableMediaStand(RoomId.LOBBY, StandId.BIENVENIDA)).toBe(false);
    expect(isEditableMediaStand(RoomId.LOBBY, StandId.NAYARIT)).toBe(false);
    expect(isEditableMediaStand(RoomId.LOBBY, StandId.VESTIMENTA)).toBe(false);
    expect(isEditableMediaStand("UNKNOWN_ROOM", StandId.ARTE)).toBe(false);
  });

  it("resolves static mode-adaptive Vestibule stand items via getStaticStandItems and resolveStandItemMediaUrl", () => {
    const vrBienvenida = getStaticStandItems(RoomId.LOBBY, StandId.BIENVENIDA, "vr");
    expect(vrBienvenida).toHaveLength(1);
    expect(vrBienvenida[0].presentationMode).toBe("STATIC_SINGLE");
    expect(vrBienvenida[0].mediaUrl).toBe(VESTIBULE_STATIC_ASSETS.BIENVENIDA_VR);
    expect(resolveStandItemMediaUrl(vrBienvenida[0], "vr")).toBe(
      VESTIBULE_STATIC_ASSETS.BIENVENIDA_VR,
    );
    expect(resolveStandItemMediaUrl(vrBienvenida[0], "2d")).toBe(
      VESTIBULE_STATIC_ASSETS.BIENVENIDA_2D,
    );

    const touchBienvenida = getStaticStandItems(RoomId.LOBBY, StandId.BIENVENIDA, "2d");
    expect(touchBienvenida).toHaveLength(1);
    expect(touchBienvenida[0].mediaUrl).toBe(VESTIBULE_STATIC_ASSETS.BIENVENIDA_2D);

    const nayaritItems = getStaticStandItems(RoomId.LOBBY, StandId.NAYARIT, "vr");
    expect(nayaritItems).toHaveLength(1);
    expect(nayaritItems[0].presentationMode).toBe("STATIC_SINGLE");
    expect(nayaritItems[0].mediaUrl).toBe(VESTIBULE_STATIC_ASSETS.NAYARIT_CULTURES);

    expect(getStaticStandItems(RoomId.WIXARIKA, StandId.ARTE, "vr")).toEqual([]);
  });
});
