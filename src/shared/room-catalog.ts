export const RoomId = {
  LOBBY: "LOBBY",
  WIXARIKA: "WIXARIKA",
  NAAYERI: "NAAYERI",
  ODAM: "ODAM",
  MEXICANERO: "MEXICANERO",
} as const;
export type RoomId = (typeof RoomId)[keyof typeof RoomId];

export const RoomEnvironmentId = {
  LOBBY: "LOBBY",
  WIXARIKA: "WIXARIKA",
  NAAYERI: "NAAYERI",
  ODAM: "ODAM",
  MEXICANERO: "MEXICANERO",
} as const;
export type RoomEnvironmentId =
  (typeof RoomEnvironmentId)[keyof typeof RoomEnvironmentId];

export const StandId = {
  BIENVENIDA: "bienvenida",
  NAYARIT: "nayarit",
  COSMOVISION: "cosmovision",
  ARTE: "arte",
  VESTIMENTA: "vestimenta",
  GASTRONOMIA: "gastronomia",
  VIVIENDA: "vivienda",
} as const;
export type StandId = (typeof StandId)[keyof typeof StandId];

export const DEFAULT_ROOM_ID: RoomId = RoomId.LOBBY;

export const MEDIA_DIRTY_VERSION_STORAGE_KEY = "cv_media_dirty_ts";

export const CULTURE_ROOM_IDS: readonly RoomId[] = [
  RoomId.WIXARIKA,
  RoomId.NAAYERI,
  RoomId.ODAM,
  RoomId.MEXICANERO,
] as const;

export const LOBBY_STAND_IDS: readonly StandId[] = [
  StandId.BIENVENIDA,
  StandId.NAYARIT,
] as const;

export const CULTURAL_STAND_IDS: readonly StandId[] = [
  StandId.COSMOVISION,
  StandId.ARTE,
  StandId.VESTIMENTA,
  StandId.GASTRONOMIA,
  StandId.VIVIENDA,
] as const;

export const ROOM_TITLES: Record<RoomId, string> = {
  [RoomId.LOBBY]: "Vestíbulo Cultural",
  [RoomId.WIXARIKA]: "Cultura Wixárika",
  [RoomId.NAAYERI]: "Cultura Náayeri",
  [RoomId.ODAM]: "Cultura O'dam",
  [RoomId.MEXICANERO]: "Cultura Mexhikan",
} as const;

export type CultureRoomId = Exclude<RoomId, typeof RoomId.LOBBY>;

export const CULTURE_PORTAL_TITLES: Record<CultureRoomId, string> = {
  [RoomId.WIXARIKA]: "Wixárika",
  [RoomId.NAAYERI]: "Náayeri",
  [RoomId.ODAM]: "O'dam",
  [RoomId.MEXICANERO]: "Mexhikan",
} as const;

export const STAND_LABELS: Record<StandId, string> = {
  [StandId.BIENVENIDA]: "Bienvenida",
  [StandId.NAYARIT]: "Pueblos de Nayarit",
  [StandId.COSMOVISION]: "Cosmovisión y Tradición",
  [StandId.ARTE]: "Arte y Artesanías",
  [StandId.VESTIMENTA]: "Vestimenta",
  [StandId.GASTRONOMIA]: "Gastronomía",
  [StandId.VIVIENDA]: "Vivienda",
} as const;

export const ROOM_ENVIRONMENT_IDS: Record<RoomId, RoomEnvironmentId> = {
  [RoomId.LOBBY]: RoomEnvironmentId.LOBBY,
  [RoomId.WIXARIKA]: RoomEnvironmentId.WIXARIKA,
  [RoomId.NAAYERI]: RoomEnvironmentId.NAAYERI,
  [RoomId.ODAM]: RoomEnvironmentId.ODAM,
  [RoomId.MEXICANERO]: RoomEnvironmentId.MEXICANERO,
} as const;

export const ROOM_PORTAL_ACCENTS: Record<RoomId, string> = {
  [RoomId.LOBBY]: "#38bdf8",
  [RoomId.WIXARIKA]: "#D99B26",
  [RoomId.NAAYERI]: "#008F85",
  [RoomId.ODAM]: "#B83A2C",
  [RoomId.MEXICANERO]: "#EDE8DF",
} as const;

export const ROOM_LAYOUT_TOKENS = {
  RING_RADIUS_M: 3.2,
  EYE_HEIGHT_M: 1.6,
  STAND_ELEVATION_M: 1.76,
  PEDESTAL_ELEVATION_M: 1.2,
  MODEL_MAX_EXTENT_M: 0.72,
  MODEL_PEDESTAL_HEIGHT_M: 1.2,
  DEFAULT_MODEL_ROTATION_SPEED: 0.35,
  PORTAL_RETURN_LABEL: "Volver al Vestíbulo",
} as const;

export interface PolarVector3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface RingTransform {
  readonly position: PolarVector3D;
  readonly rotation: PolarVector3D;
}

export interface RoomPortalCatalogEntry {
  readonly id: string;
  readonly targetRoomId: RoomId;
  readonly title: string;
  readonly angleDeg: number;
  readonly accentColor: string;
}

export interface StandSlotCatalogEntry {
  readonly standId: StandId;
  readonly label: string;
  readonly angleDeg: number;
}

export interface Model3DExhibitConfig {
  readonly id: string;
  readonly roomId: RoomId;
  readonly title: string;
  readonly description: string;
  readonly creatorName: string;
  readonly modelUrl: string;
  readonly performanceModelUrl?: string;
  readonly angleDeg: number;
  readonly autoRotate: boolean;
  readonly rotationSpeed: number;
}

export interface RoomCatalogEntry {
  readonly id: RoomId;
  readonly title: string;
  readonly environmentPresetId: RoomEnvironmentId;
  readonly accentColor: string;
  readonly portals: readonly RoomPortalCatalogEntry[];
  readonly stands: readonly StandSlotCatalogEntry[];
  readonly model3d: Model3DExhibitConfig | null;
}

function normalizeZero(value: number): number {
  const rounded = Number(value.toFixed(3));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function normalizeRotationY(angleDeg: number): number {
  let rotY = normalizeZero(-angleDeg);
  if (rotY <= -180) {
    rotY += 360;
  } else if (rotY > 180) {
    rotY -= 360;
  }
  return normalizeZero(rotY);
}

/**
 * Computes inward-facing world position and Y-rotation on a horizontal ring.
 * Azimuth 0 deg faces -Z (straight ahead) with local +Z facing the center.
 */
export function computeRingTransform(
  angleDeg: number,
  radiusM: number = ROOM_LAYOUT_TOKENS.RING_RADIUS_M,
  elevationY: number = ROOM_LAYOUT_TOKENS.EYE_HEIGHT_M,
): RingTransform {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    position: {
      x: normalizeZero(radiusM * Math.sin(rad)),
      y: normalizeZero(elevationY),
      z: normalizeZero(-radiusM * Math.cos(rad)),
    },
    rotation: {
      x: 0,
      y: normalizeRotationY(angleDeg),
      z: 0,
    },
  };
}

export const STATIC_ROOM_MODELS: Partial<Record<RoomId, Model3DExhibitConfig>> =
  {
    [RoomId.NAAYERI]: {
      id: "exhibit-naayeri-artifact",
      roomId: RoomId.NAAYERI,
      title: "Pipa ritual de cerámica",
      description:
        "Pipa tradicional para tabaco ritual perteneciente a la cosmovisión del pueblo originario Náayeri de Ruiz. Elaborada de forma artesanal con materiales naturales del entorno: tierra arcillosa, tierra magra y arena, quemada con leña y curada con cera de abeja local. Forma parte de los elementos ceremoniales indispensables en las prácticas ancestrales y el ciclo ritual anual de la comunidad",
      creatorName: "",
      modelUrl: "/models/naayeri-artifact.glb",
      angleDeg: 0,
      autoRotate: true,
      rotationSpeed: ROOM_LAYOUT_TOKENS.DEFAULT_MODEL_ROTATION_SPEED,
    },
  };

function buildCultureRoomEntry(
  roomId: RoomId,
  standAngles: Record<StandId, number>,
): RoomCatalogEntry {
  const stands: StandSlotCatalogEntry[] = CULTURAL_STAND_IDS.map((standId) => ({
    standId,
    label: STAND_LABELS[standId],
    angleDeg: standAngles[standId],
  }));

  return {
    id: roomId,
    title: ROOM_TITLES[roomId],
    environmentPresetId: ROOM_ENVIRONMENT_IDS[roomId],
    accentColor: ROOM_PORTAL_ACCENTS[roomId],
    portals: [
      {
        id: `portal-${roomId.toLowerCase()}-to-lobby`,
        targetRoomId: RoomId.LOBBY,
        title: ROOM_LAYOUT_TOKENS.PORTAL_RETURN_LABEL,
        angleDeg: 180,
        accentColor: ROOM_PORTAL_ACCENTS[RoomId.LOBBY],
      },
    ],
    stands,
    model3d: STATIC_ROOM_MODELS[roomId] ?? null,
  };
}

// Layout leaving azimuth 0 free for the centered 3D exhibit (now in NAAYERI).
const MODEL_ROOM_STAND_ANGLES = {
  [StandId.VESTIMENTA]: -45,
  [StandId.ARTE]: -90,
  [StandId.GASTRONOMIA]: -135,
  [StandId.COSMOVISION]: 60,
  [StandId.VIVIENDA]: 120,
} as Record<StandId, number>;

const STANDARD_CULTURE_STAND_ANGLES = {
  [StandId.COSMOVISION]: -120,
  [StandId.ARTE]: -60,
  [StandId.VESTIMENTA]: 0,
  [StandId.GASTRONOMIA]: 60,
  [StandId.VIVIENDA]: 120,
} as Record<StandId, number>;

export const ROOM_CATALOG: Record<RoomId, RoomCatalogEntry> = {
  [RoomId.LOBBY]: {
    id: RoomId.LOBBY,
    title: ROOM_TITLES[RoomId.LOBBY],
    environmentPresetId: ROOM_ENVIRONMENT_IDS[RoomId.LOBBY],
    accentColor: ROOM_PORTAL_ACCENTS[RoomId.LOBBY],
    portals: [
      {
        id: "portal-lobby-to-wixarika",
        targetRoomId: RoomId.WIXARIKA,
        title: CULTURE_PORTAL_TITLES[RoomId.WIXARIKA],
        angleDeg: -54,
        accentColor: ROOM_PORTAL_ACCENTS[RoomId.WIXARIKA],
      },
      {
        id: "portal-lobby-to-naayeri",
        targetRoomId: RoomId.NAAYERI,
        title: CULTURE_PORTAL_TITLES[RoomId.NAAYERI],
        angleDeg: -18,
        accentColor: ROOM_PORTAL_ACCENTS[RoomId.NAAYERI],
      },
      {
        id: "portal-lobby-to-odam",
        targetRoomId: RoomId.ODAM,
        title: CULTURE_PORTAL_TITLES[RoomId.ODAM],
        angleDeg: 18,
        accentColor: ROOM_PORTAL_ACCENTS[RoomId.ODAM],
      },
      {
        id: "portal-lobby-to-mexicanero",
        targetRoomId: RoomId.MEXICANERO,
        title: CULTURE_PORTAL_TITLES[RoomId.MEXICANERO],
        angleDeg: 54,
        accentColor: ROOM_PORTAL_ACCENTS[RoomId.MEXICANERO],
      },
    ],
    stands: [
      {
        standId: StandId.BIENVENIDA,
        label: STAND_LABELS[StandId.BIENVENIDA],
        angleDeg: -145,
      },
      {
        standId: StandId.NAYARIT,
        label: STAND_LABELS[StandId.NAYARIT],
        angleDeg: 145,
      },
    ],
    model3d: null,
  },
  [RoomId.WIXARIKA]: buildCultureRoomEntry(
    RoomId.WIXARIKA,
    STANDARD_CULTURE_STAND_ANGLES,
  ),
  [RoomId.NAAYERI]: buildCultureRoomEntry(
    RoomId.NAAYERI,
    MODEL_ROOM_STAND_ANGLES,
  ),
  [RoomId.ODAM]: buildCultureRoomEntry(
    RoomId.ODAM,
    STANDARD_CULTURE_STAND_ANGLES,
  ),
  [RoomId.MEXICANERO]: buildCultureRoomEntry(
    RoomId.MEXICANERO,
    STANDARD_CULTURE_STAND_ANGLES,
  ),
} as const;

export function isValidRoomId(value: string): value is RoomId {
  return Object.prototype.hasOwnProperty.call(ROOM_CATALOG, value);
}

export function isValidRoomStand(roomId: string, standId: string): boolean {
  if (!isValidRoomId(roomId)) {
    return false;
  }
  return ROOM_CATALOG[roomId].stands.some((slot) => slot.standId === standId);
}

export function getRoomCatalogEntry(roomId: RoomId): RoomCatalogEntry {
  return ROOM_CATALOG[roomId] ?? ROOM_CATALOG[DEFAULT_ROOM_ID];
}

export function getLobbyReturnTarget(): RoomId {
  return RoomId.LOBBY;
}

export function isCultureRoom(roomId: RoomId): boolean {
  return roomId !== RoomId.LOBBY;
}

export const PORTAL_COVER_ASSET_KIND = "PORTAL_COVER" as const;

export const PORTAL_COVER_DIMENSIONS = {
  WIDTH_PX: 720,
  HEIGHT_PX: 1476,
} as const;

export function buildPortalCoverKeyPrefix(roomId: RoomId): string {
  return `portals/${roomId.toLowerCase()}/`;
}

export function isSafePortalCoverObjectKey(
  key: string,
  roomId: RoomId,
): boolean {
  if (
    key.includes("..") ||
    key.startsWith("/") ||
    /[\\?#\u0000-\u001f\u007f]/.test(key)
  ) {
    return false;
  }
  const prefix = buildPortalCoverKeyPrefix(roomId);
  if (!key.startsWith(prefix)) {
    return false;
  }
  const suffix = key.slice(prefix.length);
  return suffix.length > 0 && !suffix.endsWith("/") && !suffix.startsWith("/");
}

export type StandPresentationMode = "CAROUSEL" | "STATIC_SINGLE";
export type StandViewMode = "vr" | "2d";

export const VESTIBULE_STATIC_ASSETS = {
  BIENVENIDA_VR: "/assets/vestibule/bienvenida-vr.webp",
  BIENVENIDA_2D: "/assets/vestibule/bienvenida-2d.webp",
  NAYARIT_CULTURES: "/assets/vestibule/pueblos-nayarit.webp",
} as const;

const VESTIBULE_STATIC_IMAGE_DIMENSIONS = {
  WIDTH_PX: 1600,
  HEIGHT_PX: 1014,
} as const;

export interface StaticVestibuleStandItem {
  readonly id: string;
  readonly roomId: RoomId;
  readonly standId: StandId;
  readonly mediaType: "IMAGE_2D";
  readonly title: string;
  readonly creatorName: string;
  readonly description: string;
  readonly mediaUrl: string;
  readonly mediaUrlByViewMode?: Partial<Record<StandViewMode, string>>;
  readonly presentationMode: StandPresentationMode;
  readonly width: number;
  readonly height: number;
  readonly sortOrder: number;
}

function normalizeStandViewMode(viewMode: string | undefined): StandViewMode {
  return viewMode?.toLowerCase() === "2d" ? "2d" : "vr";
}

/**
 * Returns true only for cultural-room stands editable via the Admin CMS.
 */
export function isEditableMediaStand(roomId: string, standId: string): boolean {
  return roomId !== RoomId.LOBBY && isValidRoomStand(roomId, standId);
}

/**
 * Resolves the active media URL for a stand item according to the current view mode.
 */
export function resolveStandItemMediaUrl(
  item: {
    readonly mediaUrl: string;
    readonly mediaUrlByViewMode?: Partial<Record<StandViewMode, string>>;
  },
  viewMode?: string,
): string {
  const mode = normalizeStandViewMode(viewMode);
  return item.mediaUrlByViewMode?.[mode] ?? item.mediaUrl;
}

const STATIC_VESTIBULE_ITEMS: Partial<
  Record<StandId, Omit<StaticVestibuleStandItem, "mediaUrl">>
> = {
  [StandId.BIENVENIDA]: {
    id: "static-lobby-bienvenida",
    roomId: RoomId.LOBBY,
    standId: StandId.BIENVENIDA,
    mediaType: "IMAGE_2D",
    title: STAND_LABELS[StandId.BIENVENIDA],
    creatorName: "",
    description: "",
    mediaUrlByViewMode: {
      vr: VESTIBULE_STATIC_ASSETS.BIENVENIDA_VR,
      "2d": VESTIBULE_STATIC_ASSETS.BIENVENIDA_2D,
    },
    presentationMode: "STATIC_SINGLE",
    width: VESTIBULE_STATIC_IMAGE_DIMENSIONS.WIDTH_PX,
    height: VESTIBULE_STATIC_IMAGE_DIMENSIONS.HEIGHT_PX,
    sortOrder: 0,
  },
  [StandId.NAYARIT]: {
    id: "static-lobby-nayarit",
    roomId: RoomId.LOBBY,
    standId: StandId.NAYARIT,
    mediaType: "IMAGE_2D",
    title: STAND_LABELS[StandId.NAYARIT],
    creatorName: "",
    description: "",
    mediaUrlByViewMode: {
      vr: VESTIBULE_STATIC_ASSETS.NAYARIT_CULTURES,
      "2d": VESTIBULE_STATIC_ASSETS.NAYARIT_CULTURES,
    },
    presentationMode: "STATIC_SINGLE",
    width: VESTIBULE_STATIC_IMAGE_DIMENSIONS.WIDTH_PX,
    height: VESTIBULE_STATIC_IMAGE_DIMENSIONS.HEIGHT_PX,
    sortOrder: 0,
  },
};

/**
 * Resolves immutable static single-image items for Vestibule stands.
 */
export function getStaticStandItems(
  roomId: RoomId,
  standId: StandId,
  viewMode: string = "vr",
): readonly StaticVestibuleStandItem[] {
  if (roomId !== RoomId.LOBBY) {
    return [];
  }
  const entry = STATIC_VESTIBULE_ITEMS[standId];
  if (!entry) {
    return [];
  }
  const mediaUrl = resolveStandItemMediaUrl(
    {
      mediaUrl: VESTIBULE_STATIC_ASSETS.NAYARIT_CULTURES,
      mediaUrlByViewMode: entry.mediaUrlByViewMode,
    },
    viewMode,
  );
  return [{ ...entry, mediaUrl }];
}
