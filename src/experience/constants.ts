import {
  DEFAULT_ROOM_ID,
  MEDIA_DIRTY_VERSION_STORAGE_KEY,
  ROOM_CATALOG,
  ROOM_LAYOUT_TOKENS,
  ROOM_PORTAL_ACCENTS,
  ROOM_TITLES,
  RoomId,
  STAND_LABELS,
  StandId,
  computeRingTransform,
  type RoomCatalogEntry,
} from "../shared/room-catalog";
import type { RoomDefinition } from "./types";

export {
  DEFAULT_ROOM_ID,
  ROOM_CATALOG,
  ROOM_LAYOUT_TOKENS,
  ROOM_PORTAL_ACCENTS,
  ROOM_TITLES,
  STAND_LABELS,
  StandId,
};

export const ExhibitMediaType = {
  IMAGE_2D: "IMAGE_2D",
  IMAGE_STEREO_SBS: "IMAGE_STEREO_SBS",
  VIDEO_2D: "VIDEO_2D",
  VIDEO_STEREO_SBS: "VIDEO_STEREO_SBS",
  MODEL_3D: "MODEL_3D",
} as const;
export type ExhibitMediaType =
  (typeof ExhibitMediaType)[keyof typeof ExhibitMediaType];

export const InspectionState = {
  IDLE: "IDLE",
  FOCUSING: "FOCUSING",
  INSPECTING: "INSPECTING",
  RETURNING: "RETURNING",
} as const;
export type InspectionState =
  (typeof InspectionState)[keyof typeof InspectionState];

export interface Vector3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ExhibitItemConfig {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly creatorName?: string;
  readonly mediaType: ExhibitMediaType;
  readonly galleryPosition: Vector3D;
  readonly galleryRotation: Vector3D;
  readonly autoRotate: boolean;
  readonly rotationSpeed: number;
  readonly mediaUrl?: string;
  readonly posterUrl?: string;
  readonly modelUrl?: string;
  readonly performanceModelUrl?: string;
}

export const PLAYER_RIG_TOKENS = {
  CAMERA_RIG_ID: "cv-camera-rig",
  STATURE_M: 1.7,
  EYE_HEIGHT_M: 1.65,
} as const;

export const ROOM_CENTER_COORDINATE: Vector3D = {
  x: 0,
  y: PLAYER_RIG_TOKENS.EYE_HEIGHT_M,
  z: 0,
} as const;

export const FOCAL_INSPECTION_OFFSET: Vector3D = {
  x: 0,
  y: -0.1,
  z: -1.2,
} as const;

export const FOCAL_INSPECTION_DISTANCE = 1.3;

export const INSPECTION_TARGET_TOKENS = {
  STAND_FOCAL_DISTANCE_M: 1.45,
  STAND_INSPECTION_Y_M: PLAYER_RIG_TOKENS.EYE_HEIGHT_M,
  MODEL_FOCAL_DISTANCE_M: 1.4,
  MODEL_INSPECTION_Y_M: 1.4,
  BILLBOARD_TILT_X_DEG: -12,
  MODEL_BILLBOARD_TOP_Y_M: -0.08,
  PLANE_BILLBOARD_TOP_Y_M: -0.56,
  MODEL_BILLBOARD_OFFSET_Y: -0.9,
  MODEL_BILLBOARD_OFFSET_Z: 0.08,
} as const;

export const METADATA_BILLBOARD_OFFSET: Vector3D = {
  x: 0,
  y: INSPECTION_TARGET_TOKENS.MODEL_BILLBOARD_OFFSET_Y,
  z: INSPECTION_TARGET_TOKENS.MODEL_BILLBOARD_OFFSET_Z,
} as const;

export const INSPECTION_TIMINGS = {
  LERP_DURATION_MS: 600,
  ANIMATION_DURATION_MS: 600,
  ANIMATION_EASING: "easeInOutCubic",
  PANEL_ANIMATION_DURATION_MS: 300,
  PANEL_ANIMATION_EASING: "easeOutCubic",
  PANEL_ENTRANCE_DELAY_MS: 150,
  PANEL_EXIT_DURATION_MS: 250,
  PANEL_EXIT_TIMEOUT_BUFFER_MS: 10,
  PANEL_EXIT_EASING: "easeInCubic",
  PANEL_HIDDEN_SCALE: "0.001 0.001 0.001",
  PANEL_VISIBLE_SCALE: "1 1 1",
  FUSE_TIMEOUT_MS: 2000,
  DEFAULT_ROTATION_SPEED: ROOM_LAYOUT_TOKENS.DEFAULT_MODEL_ROTATION_SPEED,
  MODEL_ROTATION_MAX_STEP_MS: 50,
} as const;

export const EXHIBIT_DIMENSIONS = {
  PLANE_WIDTH: 1.6,
  PLANE_HEIGHT: 1.0,
  BILLBOARD_WIDTH: 1.6,
  BILLBOARD_HEIGHT: 0.76,
  BILLBOARD_CONTENT_WIDTH: 1.48,
  BILLBOARD_CONTENT_HEIGHT: 0.68,
  BILLBOARD_TITLE_RIGHT_RESERVE_PX: 140,
  BILLBOARD_BG_COLOR: "#0f172a",
  BILLBOARD_TITLE_COLOR: "#FDE68A",
  BILLBOARD_FRAME_PAD: 0.04,
  BILLBOARD_RETURN_BTN_TOP_INSET: 0.1,
  BILLBOARD_TITLE_WIDTH: 1.25,
  BILLBOARD_TITLE_WRAP_COUNT: 24,
  CLOSE_BUTTON_RADIUS: 0.06,
  PEDESTAL_RADIUS: 0.4,
  PEDESTAL_HEIGHT: ROOM_LAYOUT_TOKENS.MODEL_PEDESTAL_HEIGHT_M,
} as const;

export const EXHIBIT_ASSET_IDS = {
  PAINTING_2D: "asset-painting-2d",
  PHOTO_STEREO: "asset-photo-stereo",
  VIDEO_2D: "asset-video-2d",
  VIDEO_STEREO_SBS: "asset-video-stereo-sbs",
} as const;

export const EXHIBIT_DICTIONARY = {
  RETURN_BUTTON_LABEL: "Volver",
  INSPECT_BUTTON_LABEL: "Inspeccionar",
  CLOSE_ICON: "✕",
  CREATOR_PREFIX: "Crédito: ",
  STAND_PLACEHOLDER_DESC:
    "Espacio reservado para colección cultural interactiva.",
  MODEL_3D_TITLE: "Modelo 3D Interactivo",
  MODEL_3D_DESC:
    "Objeto tridimensional con soporte para rotacion axial automatica o manual. Ideal para esculturas, vasijas e instrumentos.",
  IMAGE_2D_TITLE: "Imagen / Fotografia 2D",
  IMAGE_2D_DESC:
    "Formato plano monocanal estandar. Optimizado para cuadros, pinturas, ilustraciones y fotografias historicas de alta resolucion.",
  IMAGE_STEREO_TITLE: "Fotografia Estereoscopica Half-SBS",
  IMAGE_STEREO_DESC:
    "Imagen con doble canal (ojo izquierdo y derecho) que genera percepcion de relieve y profundidad real en visores VR.",
  VIDEO_2D_TITLE: "Video 2D Estandar",
  VIDEO_2D_DESC:
    "Contenido audiovisual plano monocanal. Permanece pausado en reposo y activa su reproduccion al enfocarlo e inspeccionarlo.",
  VIDEO_STEREO_TITLE: "Video Estereoscopico Half-SBS",
  VIDEO_STEREO_DESC:
    "Secuencia de video con doble flujo Side-By-Side. Ofrece sensacion inmersiva de presencia en VR y recorte monoscopico en 2D.",
} as const;

export const SHARED_VIDEO_ELEMENT_ID = "cv-shared-stand-video";

export const MEDIA_CLIENT_CONSTANTS = {
  CATALOG_ENDPOINT: "/api/media",
  FETCH_TIMEOUT_MS: 3000,
  DIRTY_VERSION_STORAGE_KEY: MEDIA_DIRTY_VERSION_STORAGE_KEY,
} as const;

export const STAND_DIMENSIONS = {
  MAX_MEDIA_WIDTH_M: 1.5,
  MAX_MEDIA_HEIGHT_M: 1.07,
  STATIC_MAX_MEDIA_WIDTH_M: 1.64,
  STATIC_MAX_MEDIA_HEIGHT_M: 1.04,
  FRAME_OFFSET_Y_M: 0.06,
  STATIC_FRAME_OFFSET_Y_M: 0,
  FRAME_PADDING_M: 0.08,
  HEADER_HEIGHT_M: 0.195,
  HEADER_OFFSET_Y_M: 0.818,
  CONTROL_BTN_SIZE_M: 0.14,
  CONTROL_BAR_OFFSET_Y: -0.46,
  CONTROL_BAR_Z_OFFSET_M: 0.03,
  OVERLAY_BACKDROP_WIDTH_M: 1.38,
  OVERLAY_BACKDROP_HEIGHT_M: 0.17,
  OVERLAY_LEFT_MULTI_WIDTH_M: 0.62,
  OVERLAY_LEFT_MULTI_X_M: -0.46,
  OVERLAY_LEFT_SINGLE_WIDTH_M: 0.32,
  OVERLAY_LEFT_SINGLE_X_M: -0.61,
  OVERLAY_RIGHT_WIDTH_M: 0.36,
  OVERLAY_RIGHT_X_M: 0.595,
  COUNTER_MULTI_X_M: -0.46,
  COUNTER_SINGLE_X_M: -0.61,
  CLOSE_BTN_X_M: 0.72,
  CLOSE_BTN_Y_M: 0.818,
  STATIC_CLOSE_BTN_X_M: 0.85,
  STATIC_CLOSE_BTN_Y_M: 0.55,
  STATIC_CLOSE_BTN_Z_OFFSET_M: 0.085,
  CLOSE_BTN_Z_OFFSET_M: 0.03,
  BILLBOARD_TOP_Y_M: -0.64,
  BILLBOARD_FRAME_PAD_M: 0.04,
  BILLBOARD_OFFSET_Y: -0.93,
  BILLBOARD_HEIGHT_M: 0.72,
  BILLBOARD_CONTENT_WIDTH_M: 1.56,
  BILLBOARD_CONTENT_HEIGHT_M: 0.68,
  VIDEO_BADGE_WIDTH_M: 0.34,
  VIDEO_BADGE_HEIGHT_M: 0.105,
  VIDEO_BADGE_MARGIN_M: 0.04,
  VIDEO_BADGE_Z_OFFSET_M: 0.025,
  RETICLE_WAKE_PAD_X_M: 0.12,
  RETICLE_WAKE_HEIGHT_M: 0.22,
  RETICLE_WAKE_Z_OFFSET_M: -0.02,
} as const;

export const STAND_DICTIONARY = {
  EMPTY_PLACEHOLDER: "Contenido próximamente",
  ITEM_COUNT_SINGULAR: "elemento",
  ITEM_COUNT_PLURAL: "elementos",
  PREV_ICON: "◀",
  NEXT_ICON: "▶",
  PLAY_ICON: "▶",
  PAUSE_ICON: "⏸",
  MUTE_ICON: "🔇",
  UNMUTE_ICON: "🔊",
  VIDEO_BADGE: "VIDEO",
  COUNTER_SEPARATOR: " / ",
} as const;

export const STAND_CONTROLS_WAKE_EVENT = "cv-stand-controls-wake";
export const STAND_MEDIA_WAKE_EVENT = "cv-stand-media-wake";

export const GLB_FALLBACK_COLORS = {
  PEDESTAL: "#334155",
  PRIMARY: "#D99B26",
  SECONDARY: "#B83A2C",
  RING: "#fbbf24",
} as const;

export const DISPOSABLE_TEXTURE_SLOTS = [
  "map",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "emissiveMap",
  "aoMap",
  "bumpMap",
  "alphaMap",
] as const;

export const PROTOTYPE_EXHIBITS: readonly ExhibitItemConfig[] = [
  {
    id: "exhibit-statue-3d",
    title: EXHIBIT_DICTIONARY.MODEL_3D_TITLE,
    description: EXHIBIT_DICTIONARY.MODEL_3D_DESC,
    mediaType: ExhibitMediaType.MODEL_3D,
    galleryPosition: { x: 0, y: 1.4, z: -2.8 },
    galleryRotation: { x: 0, y: 0, z: 0 },
    autoRotate: true,
    rotationSpeed: INSPECTION_TIMINGS.DEFAULT_ROTATION_SPEED,
  },
  {
    id: "exhibit-painting-2d",
    title: EXHIBIT_DICTIONARY.IMAGE_2D_TITLE,
    description: EXHIBIT_DICTIONARY.IMAGE_2D_DESC,
    mediaType: ExhibitMediaType.IMAGE_2D,
    galleryPosition: { x: 2.0, y: 1.6, z: -2.0 },
    galleryRotation: { x: 0, y: -45, z: 0 },
    autoRotate: false,
    rotationSpeed: 0,
  },
  {
    id: "exhibit-photo-stereo",
    title: EXHIBIT_DICTIONARY.IMAGE_STEREO_TITLE,
    description: EXHIBIT_DICTIONARY.IMAGE_STEREO_DESC,
    mediaType: ExhibitMediaType.IMAGE_STEREO_SBS,
    galleryPosition: { x: 2.0, y: 1.6, z: 2.0 },
    galleryRotation: { x: 0, y: -135, z: 0 },
    autoRotate: false,
    rotationSpeed: 0,
  },
  {
    id: "exhibit-video-2d",
    title: EXHIBIT_DICTIONARY.VIDEO_2D_TITLE,
    description: EXHIBIT_DICTIONARY.VIDEO_2D_DESC,
    mediaType: ExhibitMediaType.VIDEO_2D,
    galleryPosition: { x: -2.0, y: 1.6, z: 2.0 },
    galleryRotation: { x: 0, y: 135, z: 0 },
    autoRotate: false,
    rotationSpeed: 0,
  },
  {
    id: "exhibit-video-stereo",
    title: EXHIBIT_DICTIONARY.VIDEO_STEREO_TITLE,
    description: EXHIBIT_DICTIONARY.VIDEO_STEREO_DESC,
    mediaType: ExhibitMediaType.VIDEO_STEREO_SBS,
    galleryPosition: { x: -2.0, y: 1.6, z: -2.0 },
    galleryRotation: { x: 0, y: 45, z: 0 },
    autoRotate: false,
    rotationSpeed: 0,
  },
] as const;

export const TRANSITION_TIMINGS = {
  FADE_DURATION_MS: 400,
  CURTAIN_FALLBACK_BUFFER_MS: 50,
  FADE_EASING: "easeInOutQuad",
  PORTAL_FUSE_TIMEOUT_MS: 2000,
} as const;

export const CURTAIN_RENDER_ORDER = 99999;

export const CAMERA_CURTAIN_RADIUS_M = 0.5;

export const PORTAL_DIMENSIONS = {
  FRAME_WIDTH: 1.2,
  FRAME_HEIGHT: 2.0,
  APERTURE_HEIGHT_M: 2.46,
  APERTURE_CENTER_Y: -0.23,
  BORDER_THICKNESS: 0.05,
  LABEL_OFFSET_Y: 1.38,
  LABEL_WIDTH: 1.8,
  LABEL_HEIGHT: 0.42,
  LABEL_PLATE_HEIGHT: 0.38,
  LABEL_FONT_PX: 62,
  LABEL_CANVAS_WIDTH: 1024,
  LABEL_CANVAS_HEIGHT: 240,
  FUSE_RING_RADIUS: 0.1,
  INNER_BORDER_THICKNESS_M: 0.025,
  INNER_BORDER_OPACITY: 0.58,
  PULSE_RING_INNER_RADIUS_M: 0.22,
  PULSE_RING_OUTER_RADIUS_M: 0.255,
  COVER_OPACITY: 0.48,
  APERTURE_Z_M: 0.01,
  COVER_Z_M: 0.012,
  VIGNETTE_Z_M: 0.014,
  GLOW_RING_Z_M: 0.015,
  INNER_BORDER_Z_M: 0.024,
  PULSE_CHEVRON_Z_M: 0.026,
  APERTURE_HOVER_SCALE: 1,
  APERTURE_HOVER_Z_LIFT_M: 0,
} as const;

export const PORTAL_COVER_VIGNETTE_TOKENS = {
  WIDTH_PX: 128,
  HEIGHT_PX: 256,
  EDGE_FADE_X_RATIO: 0.2,
  EDGE_FADE_Y_RATIO: 0.12,
  MAX_EDGE_ALPHA: 0.78,
  CORNER_ALPHA_CAP: 0.9,
  FALLBACK_OPACITY: 0.25,
  TEXTURE_WAIT_MAX_MS: 1200,
} as const;

export const PORTAL_COLORS = {
  FRAME: "#38bdf8",
  HOVER_GLOW: "#0284c7",
  PORTAL_BG: "#090d16",
  PORTAL_INNER: "#1e293b",
  TEXT: "#f8fafc",
} as const;

function buildRoomDefinition(entry: RoomCatalogEntry): RoomDefinition {
  const exhibits: ExhibitItemConfig[] = [];

  if (entry.model3d) {
    const transform = computeRingTransform(
      entry.model3d.angleDeg,
      ROOM_LAYOUT_TOKENS.RING_RADIUS_M,
      ROOM_LAYOUT_TOKENS.PEDESTAL_ELEVATION_M,
    );
    exhibits.push({
      id: entry.model3d.id,
      title: entry.model3d.title,
      description: entry.model3d.description,
      creatorName: entry.model3d.creatorName,
      mediaType: ExhibitMediaType.MODEL_3D,
      galleryPosition: transform.position,
      galleryRotation: transform.rotation,
      autoRotate: entry.model3d.autoRotate,
      rotationSpeed: entry.model3d.rotationSpeed,
      modelUrl: entry.model3d.modelUrl,
      performanceModelUrl: entry.model3d.performanceModelUrl,
    });
  }

  const stands = entry.stands.map((slot) => {
    const transform = computeRingTransform(
      slot.angleDeg,
      ROOM_LAYOUT_TOKENS.RING_RADIUS_M,
      ROOM_LAYOUT_TOKENS.STAND_ELEVATION_M,
    );
    return {
      id: `stand-${entry.id.toLowerCase()}-${slot.standId}`,
      roomId: entry.id,
      standId: slot.standId,
      label: slot.label,
      position: transform.position,
      rotation: transform.rotation,
    };
  });

  const portals = entry.portals.map((portal) => {
    const transform = computeRingTransform(
      portal.angleDeg,
      ROOM_LAYOUT_TOKENS.RING_RADIUS_M,
      ROOM_LAYOUT_TOKENS.EYE_HEIGHT_M,
    );
    return {
      id: portal.id,
      targetRoomId: portal.targetRoomId,
      title: portal.title,
      position: transform.position,
      rotation: transform.rotation,
      accentColor: portal.accentColor,
    };
  });

  return {
    id: entry.id,
    title: entry.title,
    environmentPresetId: entry.environmentPresetId,
    accentColor: entry.accentColor,
    exhibits,
    stands,
    portals,
  };
}

export const ROOM_DEFINITIONS: Record<RoomId, RoomDefinition> = {
  [RoomId.LOBBY]: buildRoomDefinition(ROOM_CATALOG[RoomId.LOBBY]),
  [RoomId.WIXARIKA]: buildRoomDefinition(ROOM_CATALOG[RoomId.WIXARIKA]),
  [RoomId.NAAYERI]: buildRoomDefinition(ROOM_CATALOG[RoomId.NAAYERI]),
  [RoomId.ODAM]: buildRoomDefinition(ROOM_CATALOG[RoomId.ODAM]),
  [RoomId.MEXICANERO]: buildRoomDefinition(ROOM_CATALOG[RoomId.MEXICANERO]),
};

export const VR_HUD_FOCAL_DISTANCE_M = 1.55;
export const VR_HUD_FOCAL_ELEVATION_OFFSET_M = -0.1;
export const VR_HUD_ANIMATION_DURATION_MS = 250;
export const VR_HUD_DISMISS_BUFFER_MS = 30;
export const VR_HUD_HIDDEN_SCALE = "0.001 0.001 0.001";
export const VR_HUD_VISIBLE_SCALE = "1 1 1";
export const VR_HUD_TAP_DEBOUNCE_MS = 350;
export const VR_HUD_MAX_TAP_DRAG_PX = 12;

export const VR_HUD_GEOMETRY = {
  CURVED_RADIUS_M: 2.4,
  THETA_LENGTH_DEG: 34,
  PANEL_HEIGHT_M: 1.04,
  PANEL_WIDTH_M: 1.38,
  BUTTON_WIDTH_M: 0.96,
  BUTTON_HEIGHT_M: 0.165,
  BUTTON_DEPTH_M: 0.024,
  DISMISS_RADIUS_M: 0.068,
  DISMISS_SEGMENTS: 48,
  FAJA_HEIGHT_M: 0.036,
  SIDE_RAIL_WIDTH_M: 0.014,
  ELEVATION_DELTA_M: 0.05,
  TRIM_RADIAL_INSET_M: 0.01,
  TRIM_ARC_THETA_DEG: 32,
  SIDE_RAIL_ARC_THETA_DEG: 0.55,
  UI_RADIAL_CLEARANCE_M: 0.09,
  SLIDER_BAR_COUNT: 5,
  VOLUME_BAR_COUNT: 5,
  VOLUME_BAR_STEP: 0.2,
  SLIDER_BAR_WIDTH_M: 0.105,
  SLIDER_BAR_HEIGHT_M: 0.056,
  SLIDER_BAR_DEPTH_M: 0.024,
  SLIDER_BAR_GAP_M: 0.024,
  SLIDER_STEP_BTN_SIZE_M: 0.115,
  SLIDER_STEP_BTN_GAP_M: 0.036,
  TAB_ROW_Y_M: 0.345,
  TAB_TRACK_Y_M: 0.275,
  TAB_TRACK_WIDTH_M: 0.96,
  TAB_BTN_WIDTH_M: 0.44,
  TAB_BTN_HEIGHT_M: 0.12,
  TAB_AUDIO_X_M: -0.23,
  TAB_RETICLE_X_M: 0.23,
  AUDIO_SOUND_Y_M: 0.155,
  AUDIO_MUSIC_Y_M: -0.085,
  AUDIO_EFFECTS_Y_M: -0.325,
  RETICLE_PERFORMANCE_Y_M: 0.155,
  RETICLE_FUSE_Y_M: -0.085,
  RETICLE_SIZE_Y_M: -0.325,
  PERF_CONFIRM_TITLE_Y_M: 0.21,
  PERF_CONFIRM_BODY_Y_M: -0.02,
  PERF_CONFIRM_BTNS_Y_M: -0.27,
  PERF_CONFIRM_BTN_X_M: -0.24,
  PERF_CANCEL_BTN_X_M: 0.24,
  PERF_CONFIRM_BTN_WIDTH_M: 0.44,
  PERF_CONFIRM_BTN_HEIGHT_M: 0.16,
} as const;

export const VR_HUD_TYPOGRAPHY = {
  PRIMARY_BTN_LABEL_WIDTH_M: 0.88,
  PRIMARY_BTN_LABEL_HEIGHT_M: 0.13,
  PRIMARY_BTN_FONT_PX: 74,
  PRIMARY_BTN_CANVAS_WIDTH: 1024,
  PRIMARY_BTN_CANVAS_HEIGHT: 151,
  COMPACT_BTN_LABEL_WIDTH_M: 0.38,
  COMPACT_BTN_LABEL_HEIGHT_M: 0.105,
  COMPACT_BTN_FONT_PX: 64,
  COMPACT_BTN_CANVAS_WIDTH: 520,
  PERF_CONFIRM_TITLE_WIDTH_M: 1.08,
  PERF_CONFIRM_TITLE_HEIGHT_M: 0.13,
  PERF_CONFIRM_TITLE_FONT_PX: 72,
  PERF_CONFIRM_TITLE_CANVAS_WIDTH: 1080,
  PERF_CONFIRM_BODY_WIDTH_M: 1.08,
  PERF_CONFIRM_BODY_HEIGHT_M: 0.26,
  PERF_CONFIRM_BODY_FONT_PX: 48,
  PERF_CONFIRM_BODY_CANVAS_WIDTH: 980,
  TAB_LABEL_WIDTH_M: 0.4,
  TAB_LABEL_HEIGHT_M: 0.1,
  TAB_FONT_PX: 84,
  TAB_CANVAS_WIDTH: 533,
  TAB_CANVAS_HEIGHT: 133,
  SLIDER_HEADER_WIDTH_M: 1.04,
  SLIDER_HEADER_HEIGHT_M: 0.115,
  SLIDER_HEADER_FONT_PX: 76,
  SLIDER_HEADER_CANVAS_WIDTH: 1240,
  SLIDER_HEADER_CANVAS_HEIGHT: 137,
  SLIDER_HEADER_Y_M: 0.096,
  STEP_GLYPH_SIZE_M: 0.1,
  STEP_GLYPH_FONT_PX: 88,
  DISMISS_GLYPH_SIZE_M: 0.115,
  DISMISS_GLYPH_FONT_PX: 88,
  DISMISS_ARC_X_M: 0.56,
  DISMISS_ARC_Y_M: 0.39,
  DISMISS_ARC_Z_M: 0.095,
} as const;

export const VR_HUD_COLORS = {
  SURFACE_OBSIDIAN: "#0B0F17",
  BUTTON_SURFACE: "#1E293B",
  BUTTON_HOVER_SURFACE: "#2D3E57",
  BUTTON_ACTIVE_SURFACE: "#332814",
  BUTTON_ACTIVE_HOVER_SURFACE: "#44361C",
  TAB_ACTIVE_SURFACE: "#332814",
  TAB_AUDIO_ACTIVE_HOVER_SURFACE: "#44361C",
  TAB_RETICLE_ACTIVE_SURFACE: "#123438",
  TAB_RETICLE_ACTIVE_HOVER_SURFACE: "#19474D",
  TAB_INACTIVE_SURFACE: "#182234",
  TAB_INACTIVE_HOVER_SURFACE: "#24344D",
  TAB_INACTIVE_TEXT: "#CBD5E1",
  SEGMENT_TRACK_SURFACE: "#101827",
  SEGMENT_ACTIVE_SURFACE: "#124044",
  SEGMENT_ACTIVE_HOVER_SURFACE: "#185459",
  SEGMENT_INACTIVE_SURFACE: "#1E293B",
  SEGMENT_INACTIVE_HOVER_SURFACE: "#2D3E57",
  VOLUME_BAR_INACTIVE: "#3B4C66",
  VOLUME_BAR_INACTIVE_HOVER: "#4D6282",
  LAMBERT_EMISSIVE_INTENSITY: 0.78,
  SURFACE_OPACITY: 0.9,
  ACCENT_CEMPASUCHIL: "#D99B26",
  ACCENT_CEMPASUCHIL_HOVER: "#EBB038",
  ACCENT_TURQUESA: "#008F85",
  ACCENT_TURQUESA_BRIGHT: "#14B8A6",
  ACCENT_COCHINILLA: "#B83A2C",
  ACCENT_COCHINILLA_HOVER: "#D94B3B",
  TEXT_BONE: "#F5F0E6",
} as const;

export const VR_HUD_ELEMENT_IDS = {
  HUD_ROOT: "cv-vr-hologram-hud",
  PANEL_BACKDROP: "cv-vr-hud-panel",
  TAB_AUDIO_BTN: "cv-vr-hud-tab-audio",
  TAB_RETICLE_BTN: "cv-vr-hud-tab-reticle",
  AUDIO_GROUP: "cv-vr-hud-audio-group",
  RETICLE_GROUP: "cv-vr-hud-reticle-group",
  SOUND_TOGGLE_BTN: "cv-vr-hud-sound-toggle",
  MUSIC_SLIDER_GROUP: "cv-vr-hud-music-slider",
  MUSIC_SLIDER_DOWN_BTN: "cv-vr-hud-music-down",
  MUSIC_SLIDER_UP_BTN: "cv-vr-hud-music-up",
  MUSIC_BAR_PREFIX: "cv-vr-hud-music-bar-",
  EFFECTS_SLIDER_GROUP: "cv-vr-hud-effects-slider",
  EFFECTS_SLIDER_DOWN_BTN: "cv-vr-hud-effects-down",
  EFFECTS_SLIDER_UP_BTN: "cv-vr-hud-effects-up",
  EFFECTS_BAR_PREFIX: "cv-vr-hud-effects-bar-",
  RETICLE_FUSE_SLIDER_GROUP: "cv-vr-hud-reticle-fuse-slider",
  RETICLE_FUSE_DOWN_BTN: "cv-vr-hud-reticle-fuse-down",
  RETICLE_FUSE_UP_BTN: "cv-vr-hud-reticle-fuse-up",
  RETICLE_FUSE_BAR_PREFIX: "cv-vr-hud-reticle-fuse-bar-",
  RETICLE_SIZE_SLIDER_GROUP: "cv-vr-hud-reticle-size-slider",
  RETICLE_SIZE_DOWN_BTN: "cv-vr-hud-reticle-size-down",
  RETICLE_SIZE_UP_BTN: "cv-vr-hud-reticle-size-up",
  RETICLE_SIZE_BAR_PREFIX: "cv-vr-hud-reticle-size-bar-",
  PERFORMANCE_TOGGLE_BTN: "cv-vr-hud-performance-toggle",
  PERF_CONFIRM_GROUP: "cv-vr-hud-perf-confirm-group",
  PERF_CONFIRM_TITLE: "cv-vr-hud-perf-confirm-title",
  PERF_CONFIRM_BODY: "cv-vr-hud-perf-confirm-body",
  PERF_CONFIRM_BTN: "cv-vr-hud-perf-confirm",
  PERF_CANCEL_BTN: "cv-vr-hud-perf-cancel",
  DISMISS_BTN: "cv-vr-hud-dismiss",
  TAP_TRIGGER: "cv-vr-tap-trigger",
} as const;

export const VR_HUD_DICTIONARY = {
  TAB_AUDIO_LABEL: "Audio",
  TAB_RETICLE_LABEL: "Visual",
  SOUND_ON_LABEL: "Sonido: Encendido",
  SOUND_OFF_LABEL: "Sonido: Apagado",
  PERFORMANCE_ON_LABEL: "Modo ligero: Activado",
  PERFORMANCE_OFF_LABEL: "Modo ligero: Desactivado",
  PERF_CONFIRM_ACTIVATE_TITLE: "¿Activar Modo ligero?",
  PERF_CONFIRM_DEACTIVATE_TITLE: "¿Desactivar Modo ligero?",
  PERF_CONFIRM_BODY:
    "Se recargará la sala actual y la vista se oscurecerá unos segundos para aplicar el cambio.",
  PERF_CONFIRM_ACTION_LABEL: "Confirmar",
  PERF_CANCEL_ACTION_LABEL: "Cancelar",
  MUSIC_SLIDER_LABEL: "Música",
  EFFECTS_SLIDER_LABEL: "Efectos",
  SLIDER_DECREASE_ICON: "−",
  SLIDER_INCREASE_ICON: "+",
  SLIDER_PERCENT_SUFFIX: "%",
  SLIDER_SECONDS_SUFFIX: " s",
  RETICLE_SIZE_LABEL: "Tamaño de retícula",
  RETICLE_FUSE_LABEL: "Fijación de retícula",
  DISMISS_LABEL: "✕",
} as const;

export const CANVAS_TEXT_DEFAULTS = {
  FONT_FAMILY: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  BILLBOARD_CANVAS_WIDTH: 1560,
  BILLBOARD_CANVAS_HEIGHT: 680,
  BILLBOARD_MIN_CANVAS_HEIGHT_PX: 180,
  EXHIBIT_BILLBOARD_CANVAS_WIDTH: 1480,
  EXHIBIT_BILLBOARD_CANVAS_HEIGHT: 680,
  HEADER_CANVAS_WIDTH: 1080,
  HEADER_CANVAS_HEIGHT: 152,
  BUTTON_CANVAS_SIZE: 128,
  DEFAULT_CANVAS_WIDTH: 1024,
  DEFAULT_CANVAS_HEIGHT: 192,
  DEFAULT_FONT_SIZE_PX: 44,
  DEFAULT_FONT_WEIGHT: "600",
  DEFAULT_PADDING_X_PX: 24,
  DEFAULT_PADDING_Y_PX: 16,
  ELLIPSIS: "…",
  BILLBOARD_TITLE_FONT_PX: 55,
  BILLBOARD_DESCRIPTION_FONT_PX: 41,
  BILLBOARD_DESCRIPTION_FONT_WEIGHT: "500",
  BILLBOARD_CREATOR_FONT_PX: 36,
  BILLBOARD_LINE_GAP_PX: 12,
  BILLBOARD_SECTION_GAP_PX: 22,
  BILLBOARD_PADDING_X_PX: 48,
  BILLBOARD_PADDING_Y_PX: 34,
  BILLBOARD_TITLE_COLOR: "#FDE68A",
  BILLBOARD_DESCRIPTION_COLOR: "#EDE8DF",
  BILLBOARD_CREATOR_COLOR: "#CBD5E1",
  BILLBOARD_BG_COLOR: "#0f172a",
} as const;

export const RENDERER_QUALITY_TOKENS = {
  MOBILE_MAX_PIXEL_RATIO: 2,
  DESKTOP_MAX_PIXEL_RATIO: 2,
  MIN_PIXEL_RATIO: 1,
  XR_MOBILE_MAX_FRAMEBUFFER_SCALE: 1.35,
  XR_DESKTOP_MAX_FRAMEBUFFER_SCALE: 1.25,
  MIN_XR_FRAMEBUFFER_SCALE: 1,
  DEFAULT_LINEAR_MIPMAP_LINEAR_FILTER: 1008,
  DEFAULT_LINEAR_FILTER: 1006,
  TEXTURE_ANISOTROPY: 4,
  CIRCLE_SEGMENTS: 48,
  SCENE_EXPOSURE: 1.05,
  CURSOR_RAYCAST_INTERVAL_MS: 60,
} as const;

export const CAMERA_FOV_TOKENS = {
  VR_DEFAULT_VFOV_DEG: 80,
  TOUCH_2D_TARGET_HFOV_DEG: 88,
  TOUCH_2D_MIN_VFOV_DEG: 50,
  TOUCH_2D_MAX_VFOV_DEG: 80,
  TOUCH_2D_FALLBACK_VFOV_DEG: 55,
  FOV_DECIMAL_PLACES: 1,
} as const;

export const PERFORMANCE_MODE = {
  NORMAL: "NORMAL",
  PERFORMANCE: "PERFORMANCE",
} as const;
export type PerformanceMode =
  (typeof PERFORMANCE_MODE)[keyof typeof PERFORMANCE_MODE];

export const PERFORMANCE_STORAGE_KEYS = {
  PREFERENCES: "cv_performance_preferences",
} as const;

export interface PerformancePreferences {
  readonly mode: PerformanceMode;
}

export const DEFAULT_PERFORMANCE_PREFERENCES: PerformancePreferences = {
  mode: PERFORMANCE_MODE.NORMAL,
} as const;

export const PERFORMANCE_RENDERER_TOKENS = {
  MAX_PIXEL_RATIO: 2,
  XR_FRAMEBUFFER_SCALE: 0.8,
  TEXTURE_ANISOTROPY: 1,
  CANVAS_SCALE_FACTOR: 0.5,
  TEXT_CANVAS_SCALE_FACTOR: 1,
  TEXT_TEXTURE_ANISOTROPY: 2,
  FLORA_DENSITY_FACTOR: 0.45,
  PARTICLE_SCALE: 0.4,
  FAUNA_SCALE: 0.4,
  CLOUD_SCALE: 0.5,
} as const;

export const PERFORMANCE_BUDGET_TOKENS = {
  ENV_ANIMATION_STEP_MS: 33,
  GLB_HITBOX_MIN_EXTENT_M: 0.25,
  POSE_EPSILON: 0.001,
} as const;

export const RETICLE_TOKENS = {
  RENDER_ORDER: 9999,
  DEFAULT_ACCENT_COLOR: "#38bdf8",
  IDLE_DOT_COLOR: "#EDE8DF",
  IDLE_HALO_COLOR: "#0B0F17",
  IDLE_HALO_OPACITY: 0.72,
  IDLE_DOT_RADIUS: 0.0035,
  IDLE_HALO_RADIUS_INNER: 0.0085,
  IDLE_HALO_RADIUS_OUTER: 0.0115,
  PROGRESS_RING_RADIUS_INNER: 0.013,
  PROGRESS_RING_RADIUS_OUTER: 0.018,
  CONFIRM_RING_RADIUS_INNER: 0.019,
  CONFIRM_RING_RADIUS_OUTER: 0.0225,
  PROGRESS_THETA_START_DEG: 90,
  FULL_CIRCLE_DEG: 360,
  CONFIRM_PULSE_MS: 180,
  CONFIRM_PULSE_SCALE: "1.35 1.35 1.35",
  BASE_SCALE: "1 1 1",
  MIN_PROGRESS_EPSILON: 0.005,
  RING_Z_OFFSET: -0.95,
  SURFACE_BIAS_M: 0.02,
  MIN_DEPTH_M: 0.55,
  MAX_DEPTH_M: 4.5,
  REST_DEPTH_M: 2.8,
  REFERENCE_DEPTH_M: 1.0,
  CINEMA_HIDE_DELAY_MS: 300,
  MEDIA_HIDE_FADE_MS: 300,
  MEDIA_RETURN_FADE_MS: 300,
  MEDIA_EDGE_WAKE_ENTER_M: 0.16,
  MEDIA_EDGE_WAKE_EXIT_M: 0.21,
  MEDIA_EDGE_WAKE_MAX_FRACTION: 0.25,
  MEDIA_EDGE_WAKE_EXIT_MAX_FRACTION: 0.3,
  ACTIVE_DOT_OPACITY: 0.95,
  GUIDE_OPACITY: 0.55,
  DIM_OPACITY: 0.25,
  MEDIA_HIDE_ATTR: "data-reticle-media-hide",
  TOUCH_RAYCASTER_ID: "cv-touch-raycaster",
} as const;

export const RETICLE_STORAGE_KEYS = {
  PREFERENCES: "cv_reticle_preferences",
} as const;

export const RETICLE_SLIDER_TOKENS = {
  BAR_COUNT: 5,
  FUSE_MIN_MS: 1000,
  FUSE_MAX_MS: 3000,
  FUSE_STEP_MS: 500,
  FUSE_DEFAULT_MS: 2000,
  SIZE_MIN_MULTIPLIER: 0.7,
  SIZE_MAX_MULTIPLIER: 1.3,
  SIZE_STEP_MULTIPLIER: 0.15,
  SIZE_DEFAULT_MULTIPLIER: 1.0,
} as const;

export const LEGACY_RETICLE_SIZE_PRESET_MAP = {
  SMALL: 0.7,
  NORMAL: 1.0,
  LARGE: 1.3,
} as const;

export const LEGACY_RETICLE_FUSE_PRESET_MAP = {
  FAST: 1000,
  NORMAL: 2000,
  SLOW: 3000,
} as const;

export const RETICLE_IDLE_BEHAVIOR = {
  DIM: "DIM",
} as const;
export type ReticleIdleBehavior =
  (typeof RETICLE_IDLE_BEHAVIOR)[keyof typeof RETICLE_IDLE_BEHAVIOR];

export interface ReticlePreferences {
  readonly sizeMultiplier: number;
  readonly fuseTimeoutMs: number;
  readonly idleBehavior: ReticleIdleBehavior;
}

export const DEFAULT_RETICLE_PREFERENCES: ReticlePreferences = {
  sizeMultiplier: RETICLE_SLIDER_TOKENS.SIZE_DEFAULT_MULTIPLIER,
  fuseTimeoutMs: RETICLE_SLIDER_TOKENS.FUSE_DEFAULT_MS,
  idleBehavior: RETICLE_IDLE_BEHAVIOR.DIM,
} as const;

export const INTERACTION_ANIMATION_TOKENS = {
  HOVER_SCALE: 1.08,
  HOVER_Z_LIFT_M: 0.02,
  HOVER_DURATION_MS: 180,
  HOVER_EASING: "easeOutCubic",
  PRESS_SCALE: 0.92,
  PRESS_DURATION_MS: 140,
  PRESS_EASING: "easeOutQuad",
} as const;

export const STAND_ANIMATION_TOKENS = {
  SLIDE_PULSE_MS: 180,
  SLIDE_PULSE_FROM_SCALE: "0.96 0.96 0.96",
  SLIDE_PULSE_TO_SCALE: "1 1 1",
  FRAME_DEPTH_M: 0.12,
  FRAME_BACKING_DEPTH_M: 0.04,
  FRAME_BACKING_Z_M: -0.055,
  RAIL_THICKNESS_M: 0.036,
  RAIL_CENTER_Z_M: -0.01,
  CORNER_ACCENT_SIZE_M: 0.14,
  CORNER_ACCENT_THICKNESS_M: 0.024,
  CORNER_ACCENT_Z_M: -0.01,
  MEDIA_RECESS_Z_M: -0.015,
  CONTROL_BTN_DEPTH_M: 0.024,
  CONTROLS_DIM_DELAY_MS: 3000,
} as const;

export const PORTAL_ANIMATION_TOKENS = {
  AMBIENT_PULSE_MS: 2400,
  INNER_RING_OPACITY_MIN: 0.16,
  INNER_RING_OPACITY_MAX: 0.38,
  BEACON_PULSE_MS: 1800,
  BEACON_OPACITY_MIN: 0.22,
  BEACON_OPACITY_MAX: 0.62,
  BEACON_SCALE_FROM: "0.94 0.94 1",
  BEACON_SCALE_TO: "1.08 1.08 1",
} as const;

export const PROCEDURAL_TEXTURE_TOKENS = {
  MAX_DIMENSION_PX: 512,
  TILE_SIZE_PX: 256,
  CONTACT_SHADOW_SIZE_PX: 128,
  ANISOTROPY: 4,
  DEFAULT_FLOOR_REPEAT: 6,
  MIN_GROUT_LINE_WIDTH_PX: 3,
  NEUTRAL_MIN_LUMA: 178,
} as const;

export const ENVIRONMENT_BUDGET_TOKENS = {
  MIN_PARTICLES: 40,
  MAX_PARTICLES: 60,
  SKY_DOME_RADIUS_M: 42,
  FLOOR_RADIUS_M: 5.4,
  OUTER_GROUND_RADIUS_M: 24,
  LANDSCAPE_INNER_RADIUS_M: 8.5,
  LANDSCAPE_OUTER_RADIUS_M: 22,
  COLUMN_RING_RADIUS_M: 5.2,
  DAIS_RADIUS_M: 1.75,
  DAIS_HEIGHT_M: 0.045,
  WALKWAY_COUNT: 6,
  LANTERN_RING_RADIUS_M: 4.3,
  PARTICLE_SIZE_M: 0.08,
  PARTICLE_RADIUS_M: 0.036,
  PARTICLE_MIN_RADIUS_M: 1.8,
  PARTICLE_MAX_RADIUS_M: 5.0,
  PARTICLE_MIN_HEIGHT_M: 0.65,
  PARTICLE_MAX_HEIGHT_M: 3.6,
  PARTICLE_INSPECTION_CONE_COS: 0.85,
  PARTICLE_INSPECTION_ATTENUATED_SCALE: 0.35,
  SKY_GRADIENT_SIZE_PX: 512,
  MIN_SKY_STAR_RADIUS_PX: 1.8,
} as const;

export const LANDSCAPE_TOKENS = {
  MAX_TRIANGLES: 28000,
  MAX_DRAW_CALLS: 36,
  TERRAIN_RINGS: 10,
  TERRAIN_SEGMENTS: 48,
  TERRAIN_FLAT_Y_M: -0.15,
  GROUND_TILE_M: 4.5,
  RIDGE_SEGMENTS: 64,
  RIDGE_RADII_M: [27, 32, 37] as const,
  RIDGE_BASE_Y_M: -1.5,
  RIDGE_HEIGHTS_M: [6.5, 9.5, 13.0] as const,
  RIDGE_AMPLITUDES_M: [2.2, 3.4, 4.6] as const,
  RIDGE_FOG_BLEND_WEIGHTS: [0.25, 0.5, 0.75] as const,
  SKY_UPPER_HORIZON_STOP: 0.45,
  SKY_HORIZON_BAND_STOP: 0.58,
  BUMP_SCALE: 0.035,
  AO_BASE_BRIGHTNESS: 0.55,
  WALKWAY_CORRIDOR_HALF_ANGLE_RAD: 0.22,
  FLORA_TINT_SPREAD: 0.14,
  WATER_SCROLL_SPEED: 0.04,
  FAUNA_BIRD_COUNT: 9,
  FAUNA_FIREFLY_COUNT: 24,
  FAUNA_BIRD_RADIUS_MIN_M: 14,
  FAUNA_BIRD_RADIUS_MAX_M: 18,
  FAUNA_BIRD_HEIGHT_MIN_M: 9,
  FAUNA_BIRD_HEIGHT_MAX_M: 13,
  FAUNA_FIREFLY_RADIUS_MIN_M: 9,
  FAUNA_FIREFLY_RADIUS_MAX_M: 14,
  FAUNA_FIREFLY_HEIGHT_MIN_M: 0.4,
  FAUNA_FIREFLY_HEIGHT_MAX_M: 2.0,
  CLOUD_COUNT: 10,
  CLOUD_RADIUS_MIN_M: 24,
  CLOUD_RADIUS_MAX_M: 34,
  CLOUD_HEIGHT_MIN_M: 14,
  CLOUD_HEIGHT_MAX_M: 20,
  CLOUD_DRIFT_SPEED: 0.015,
  SCATTER_MAX_ATTEMPTS: 96,
  SPECIES_FOOTPRINT_RADIUS_M: {
    PINE: 1.05,
    BROADLEAF: 1.05,
    AGAVE: 0.62,
    NOPAL: 0.62,
    ROCK: 0.85,
    CANYON_MESA: 1.5,
    SHRUB: 0.72,
    GRASS_TUFT: 0.4,
    WILDFLOWER: 0.42,
    CLOUD: 2.2,
  },
} as const;

export const SHADOW_CONFIG_TOKENS = {
  SHADOW_TYPE: "pcf",
  AUTO_UPDATE: false,
  MAP_SIZE_PX: 1024,
  FRUSTUM_HALF_EXTENT_M: 8,
  CAMERA_NEAR_M: 0.5,
  CAMERA_FAR_M: 28,
  SHADOW_BIAS: -0.0005,
} as const;

export const STATION_ARCHITECTURE_TOKENS = {
  PLINTH_HEIGHT_M: 1.16,
  PLINTH_WIDTH_M: 0.92,
  PLINTH_DEPTH_M: 0.36,
  PLINTH_BASE_HEIGHT_M: 0.16,
  PLINTH_CAP_HEIGHT_M: 0.11,
  PEDESTAL_TOTAL_HEIGHT_M: 1.2,
  PEDESTAL_REST_Y: 0,
  PEDESTAL_BASE_OFFSET_Y: -1.2,
  PORTAL_THRESHOLD_HEIGHT_M: 0.14,
  PORTAL_PILLAR_GROUND_DROP_Y: -1.6,
  PORTAL_FLUTED_SEGMENTS: 12,
  CONTACT_SHADOW_CLEARANCE_M: 0.02,
} as const;

export const VESTIBULE_CANOPY_TOKENS = {
  CONTAINER_ID: "cv-vestibule-partner-canopy",
  ELEVATION_Y_M: 3.45,
  OFFSET_Z_M: 2.25,
  TILT_X_DEG: 30,
  YAW_Y_DEG: 180,
  WIDTH_M: 2.95,
  HEIGHT_M: 0.78,
  DEPTH_M: 0.06,
  TRIM_HEIGHT_M: 0.055,
  TRIM_DEPTH_M: 0.075,
  PANEL_COLOR: "#0B0F17",
  PANEL_OPACITY: 0.92,
  EMBLEM_HALO_RADIUS_M: 0.27,
  EMBLEM_HALO_COLOR: "#CBD5E1",
  EMBLEM_HALO_OPACITY: 0.22,
  LOGO_Z_OFFSET_M: 0.04,
  HALO_Z_OFFSET_M: 0.035,
  SUSPENSION_ROD_HEIGHT_M: 0.85,
  SUSPENSION_ROD_RADIUS_M: 0.015,
  SUSPENSION_ROD_X_M: 1.2,
  LOGO_SLOTS: {
    wide: { x: -0.7, y: 0, width: 1.16, height: 0.2 },
    horizontal: { x: 0.32, y: 0, width: 0.68, height: 0.27 },
    emblem: { x: 1.02, y: 0, width: 0.4, height: 0.4 },
  },
} as const;

export const ROOM_SIGNAGE_TOKENS = {
  VESTIBULE_PORTALS: {
    CONTAINER_ID: "cv-vestibule-portals-canopy",
    TITLE: "Culturas Vivas de Nayarit",
    ELEVATION_Y_M: 3.55,
    OFFSET_Z_M: -2.45,
    TILT_X_DEG: 26,
    YAW_Y_DEG: 0,
    WIDTH_M: 3.2,
    HEIGHT_M: 0.67,
    DEPTH_M: 0.06,
    TRIM_HEIGHT_M: 0.055,
    TRIM_DEPTH_M: 0.075,
    PANEL_COLOR: "#0B0F17",
    PANEL_OPACITY: 0.92,
    TEXT_COLOR: "#EDE8DF",
    TEXT_Z_OFFSET_M: 0.04,
    FONT_SIZE_PX: 91,
    CANVAS_WIDTH: 1280,
    CANVAS_HEIGHT: 268,
    SUSPENSION_ROD_HEIGHT_M: 0.85,
    SUSPENSION_ROD_RADIUS_M: 0.015,
    SUSPENSION_ROD_X_M: 1.3,
  },
  CULTURE_ENTRANCE: {
    CONTAINER_ID: "cv-room-entrance-canopy",
    ELEVATION_Y_M: 2.9,
    OFFSET_Z_M: -2.25,
    TILT_X_DEG: 30,
    YAW_Y_DEG: 0,
    WIDTH_M: 2.65,
    HEIGHT_M: 0.72,
    DEPTH_M: 0.06,
    TRIM_HEIGHT_M: 0.055,
    TRIM_DEPTH_M: 0.075,
    PANEL_COLOR: "#0B0F17",
    PANEL_OPACITY: 0.92,
    TEXT_COLOR: "#EDE8DF",
    TEXT_Z_OFFSET_M: 0.04,
    FONT_SIZE_PX: 91,
    CANVAS_WIDTH: 1024,
    CANVAS_HEIGHT: 268,
    SUSPENSION_ROD_HEIGHT_M: 1.4,
    SUSPENSION_ROD_RADIUS_M: 0.015,
    SUSPENSION_ROD_X_M: 1.05,
  },
} as const;

export const VR_MENU_PEDESTAL_TOKENS = {
  CONTAINER_ID: "cv-vr-menu-pedestal",
  BUTTON_ID: "cv-vr-menu-pedestal-btn",
  LOBBY_ANGLE_DEG: 180,
  LOBBY_RADIUS_M: ROOM_LAYOUT_TOKENS.RING_RADIUS_M,
  CONSOLE_Y_M: 1.24,
  CONSOLE_Z_M: 0,
  CONSOLE_TILT_X_DEG: -20,
  BUTTON_WIDTH_M: 0.64,
  BUTTON_HEIGHT_M: 0.28,
  BUTTON_DEPTH_M: 0.05,
  TOP_ACCENT_HEIGHT_M: 0.022,
  LABEL_TEXT: "Ajustes",
  LABEL_WIDTH_M: 0.54,
  LABEL_HEIGHT_M: 0.16,
  LABEL_CANVAS_WIDTH: 512,
  LABEL_FONT_PX: 78,
} as const;

export const VR_PRESENTATION_MODE = {
  NATIVE_WEBXR: "NATIVE_WEBXR",
  CARDBOARD_STEREO: "CARDBOARD_STEREO",
  DESKTOP_FULLSCREEN: "DESKTOP_FULLSCREEN",
  UNSUPPORTED_INSECURE: "UNSUPPORTED_INSECURE",
} as const;
export type VrPresentationMode =
  (typeof VR_PRESENTATION_MODE)[keyof typeof VR_PRESENTATION_MODE];

export const MOTION_PERMISSION_STATE = {
  GRANTED: "GRANTED",
  DENIED: "DENIED",
  NOT_REQUIRED: "NOT_REQUIRED",
  INSECURE_CONTEXT: "INSECURE_CONTEXT",
  ERROR: "ERROR",
} as const;
export type MotionPermissionState =
  (typeof MOTION_PERMISSION_STATE)[keyof typeof MOTION_PERMISSION_STATE];

export const HOMIDO_GRAB_OPTICS_TOKENS = {
  INTER_LENS_DISTANCE_M: 0.06,
  SCREEN_TO_LENS_DISTANCE_M: 0.04,
  FOV_DEG: 100,
  DISTORTION_K1: 0.34,
  DISTORTION_K2: 0.1,
  TARGET_STEREO_ASPECT: 16 / 9,
  MAX_RENDER_TARGET_DPR: 1.5,
  LENS_EDGE_SMOOTH_INNER: 0.985,
  LENS_EDGE_SMOOTH_OUTER: 1.0,
} as const;

export const CARDBOARD_STEREO_TOKENS = {
  EYE_SEPARATION_M: HOMIDO_GRAB_OPTICS_TOKENS.INTER_LENS_DISTANCE_M,
  STEREO_CAMERA_ASPECT: 0.5,
  ORIENTATION_RESYNC_DELAY_MS: 200,
  SAFARI_SCROLL_NUDGE_Y_PX: 1,
  DEFAULT_LANDSCAPE_ANGLE_DEG: 90,
  DEFAULT_PORTRAIT_ANGLE_DEG: 0,
  IMMERSIVE_VR_SESSION_MODE: "immersive-vr",
  VR_MODE_STATE: "vr-mode",
  ENTER_VR_EVENT: "enter-vr",
  EXIT_VR_EVENT: "exit-vr",
  DEVICE_ORIENTATION_GRANTED_EVENT: "deviceorientationpermissiongranted",
} as const;
