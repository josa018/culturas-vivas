import { isValidRoomId, type RoomId } from "../src/shared/room-catalog.js";
import { isPositiveInteger, isSafeObjectKey } from "./_http.js";
import {
  MEDIA_STORAGE_LIMITS,
  type ValidationResult,
} from "./_media-validation.js";

export const AUDIO_PRESIGN_ASSET_KIND = "ROOM_AUDIO" as const;

export const ALLOWED_AUDIO_MIMES = ["audio/mpeg", "audio/mp4"] as const;

export const AUDIO_MIME_TO_EXTENSION: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
} as const;

export const AudioPlaybackModeValues = ["SEQUENTIAL", "SHUFFLE"] as const;

export type AudioPlaybackMode = (typeof AudioPlaybackModeValues)[number];

export const AUDIO_STORAGE_LIMITS = {
  MAX_AUDIO_BYTES: 20_971_520, // 20 MiB per track
  MAX_TITLE_LENGTH: 80,
  MAX_CREDIT_LENGTH: 80,
  MAX_LICENSE_LENGTH: 240,
  PRESIGN_TTL_SECONDS: MEDIA_STORAGE_LIMITS.PRESIGN_TTL_SECONDS,
  MAX_TOTAL_BYTES: MEDIA_STORAGE_LIMITS.MAX_TOTAL_BYTES,
} as const;

export interface AudioPresignRequestInput {
  readonly roomId: unknown;
  readonly mimeType: unknown;
  readonly fileSizeBytes: unknown;
}

export interface ValidatedAudioPresignRequest {
  readonly roomId: RoomId;
  readonly mimeType: string;
  readonly fileSizeBytes: number;
}

export interface AudioTrackCreateInput {
  readonly roomId: unknown;
  readonly title: unknown;
  readonly artistCredit?: unknown;
  readonly licenseNote?: unknown;
  readonly mediaKey: unknown;
  readonly mimeType: unknown;
  readonly fileSizeBytes: unknown;
  readonly durationMs?: unknown;
}

export interface ValidatedAudioTrackCreate {
  readonly roomId: RoomId;
  readonly title: string;
  readonly artistCredit: string;
  readonly licenseNote: string;
  readonly mediaKey: string;
  readonly mimeType: string;
  readonly fileSizeBytes: number;
  readonly durationMs: number | null;
}

export interface ValidatedAudioTrackMetadataPatch {
  readonly id: string;
  readonly title?: string;
  readonly artistCredit?: string;
  readonly licenseNote?: string;
}

export interface ValidatedAudioReorderPatch {
  readonly roomId: RoomId;
  readonly orderedIds: readonly string[];
}

export function isAllowedAudioMime(mime: unknown): mime is string {
  return (
    typeof mime === "string" &&
    (ALLOWED_AUDIO_MIMES as readonly string[]).includes(mime)
  );
}

export function isAudioPlaybackMode(value: unknown): value is AudioPlaybackMode {
  return (
    typeof value === "string" &&
    (AudioPlaybackModeValues as readonly string[]).includes(value)
  );
}

export function buildAudioKeyPrefix(roomId: RoomId): string {
  return `audio/${roomId.toLowerCase()}/`;
}

export function isSafeAudioObjectKey(key: string, roomId: RoomId): boolean {
  return isSafeObjectKey(key, buildAudioKeyPrefix(roomId));
}

export function validateAudioPresignRequest(
  input: AudioPresignRequestInput,
): ValidationResult<ValidatedAudioPresignRequest> {
  if (typeof input.roomId !== "string" || !isValidRoomId(input.roomId)) {
    return {
      ok: false,
      status: 400,
      error: "Invalid roomId target.",
    };
  }
  if (!isAllowedAudioMime(input.mimeType)) {
    return {
      ok: false,
      status: 400,
      error: "Unsupported audio MIME type.",
    };
  }
  if (!isPositiveInteger(input.fileSizeBytes)) {
    return {
      ok: false,
      status: 400,
      error: "fileSizeBytes must be a positive integer.",
    };
  }
  if (input.fileSizeBytes > AUDIO_STORAGE_LIMITS.MAX_AUDIO_BYTES) {
    return {
      ok: false,
      status: 413,
      error: "Audio exceeds maximum 20 MiB limit.",
    };
  }

  return {
    ok: true,
    value: {
      roomId: input.roomId,
      mimeType: input.mimeType,
      fileSizeBytes: input.fileSizeBytes,
    },
  };
}

export function validateAudioTrackCreate(
  input: Record<string, unknown> | AudioTrackCreateInput,
): ValidationResult<ValidatedAudioTrackCreate> {
  if (typeof input.roomId !== "string" || !isValidRoomId(input.roomId)) {
    return {
      ok: false,
      status: 400,
      error: "Invalid roomId target.",
    };
  }
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (
    title.length === 0 ||
    title.length > AUDIO_STORAGE_LIMITS.MAX_TITLE_LENGTH
  ) {
    return {
      ok: false,
      status: 400,
      error: `Title must be between 1 and ${AUDIO_STORAGE_LIMITS.MAX_TITLE_LENGTH} characters.`,
    };
  }

  const artistCredit =
    typeof input.artistCredit === "string" ? input.artistCredit.trim() : "";
  if (artistCredit.length > AUDIO_STORAGE_LIMITS.MAX_CREDIT_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: `artistCredit exceeds ${AUDIO_STORAGE_LIMITS.MAX_CREDIT_LENGTH} characters.`,
    };
  }

  const licenseNote =
    typeof input.licenseNote === "string" ? input.licenseNote.trim() : "";
  if (licenseNote.length > AUDIO_STORAGE_LIMITS.MAX_LICENSE_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: `licenseNote exceeds ${AUDIO_STORAGE_LIMITS.MAX_LICENSE_LENGTH} characters.`,
    };
  }

  if (
    typeof input.mediaKey !== "string" ||
    !isSafeAudioObjectKey(input.mediaKey.trim(), input.roomId)
  ) {
    return {
      ok: false,
      status: 400,
      error: "mediaKey does not match the target room audio prefix.",
    };
  }
  const mediaKey = input.mediaKey.trim();

  if (!isAllowedAudioMime(input.mimeType)) {
    return {
      ok: false,
      status: 400,
      error: "Unsupported audio MIME type.",
    };
  }

  if (!isPositiveInteger(input.fileSizeBytes)) {
    return {
      ok: false,
      status: 400,
      error: "fileSizeBytes must be a positive integer.",
    };
  }

  if (input.fileSizeBytes > AUDIO_STORAGE_LIMITS.MAX_AUDIO_BYTES) {
    return {
      ok: false,
      status: 413,
      error: "Audio exceeds maximum 20 MiB limit.",
    };
  }

  let durationMs: number | null = null;
  if (input.durationMs !== undefined && input.durationMs !== null) {
    if (!isPositiveInteger(input.durationMs)) {
      return {
        ok: false,
        status: 400,
        error: "durationMs must be a positive integer when provided.",
      };
    }
    durationMs = input.durationMs;
  }

  return {
    ok: true,
    value: {
      roomId: input.roomId,
      title,
      artistCredit,
      licenseNote,
      mediaKey,
      mimeType: input.mimeType,
      fileSizeBytes: input.fileSizeBytes,
      durationMs,
    },
  };
}

export function validateAudioTrackMetadataPatch(
  body: Record<string, unknown>,
): ValidationResult<ValidatedAudioTrackMetadataPatch> {
  if (typeof body.id !== "string" || body.id.trim().length === 0) {
    return {
      ok: false,
      status: 400,
      error: "Track id is required.",
    };
  }
  const patch: {
    id: string;
    title?: string;
    artistCredit?: string;
    licenseNote?: string;
  } = { id: body.id.trim() };

  if (body.title !== undefined) {
    if (typeof body.title !== "string") {
      return { ok: false, status: 400, error: "Title must be a string." };
    }
    const title = body.title.trim();
    if (
      title.length === 0 ||
      title.length > AUDIO_STORAGE_LIMITS.MAX_TITLE_LENGTH
    ) {
      return {
        ok: false,
        status: 400,
        error: `Title must be between 1 and ${AUDIO_STORAGE_LIMITS.MAX_TITLE_LENGTH} characters.`,
      };
    }
    patch.title = title;
  }

  if (body.artistCredit !== undefined) {
    if (typeof body.artistCredit !== "string") {
      return {
        ok: false,
        status: 400,
        error: "artistCredit must be a string.",
      };
    }
    const artistCredit = body.artistCredit.trim();
    if (artistCredit.length > AUDIO_STORAGE_LIMITS.MAX_CREDIT_LENGTH) {
      return {
        ok: false,
        status: 400,
        error: `artistCredit exceeds ${AUDIO_STORAGE_LIMITS.MAX_CREDIT_LENGTH} characters.`,
      };
    }
    patch.artistCredit = artistCredit;
  }

  if (body.licenseNote !== undefined) {
    if (typeof body.licenseNote !== "string") {
      return {
        ok: false,
        status: 400,
        error: "licenseNote must be a string.",
      };
    }
    const licenseNote = body.licenseNote.trim();
    if (licenseNote.length > AUDIO_STORAGE_LIMITS.MAX_LICENSE_LENGTH) {
      return {
        ok: false,
        status: 400,
        error: `licenseNote exceeds ${AUDIO_STORAGE_LIMITS.MAX_LICENSE_LENGTH} characters.`,
      };
    }
    patch.licenseNote = licenseNote;
  }

  if (
    patch.title === undefined &&
    patch.artistCredit === undefined &&
    patch.licenseNote === undefined
  ) {
    return {
      ok: false,
      status: 400,
      error: "At least one metadata field must be provided.",
    };
  }

  return { ok: true, value: patch };
}

export function validateAudioReorderPatch(
  body: Record<string, unknown>,
): ValidationResult<ValidatedAudioReorderPatch> {
  if (typeof body.roomId !== "string" || !isValidRoomId(body.roomId)) {
    return {
      ok: false,
      status: 400,
      error: "Invalid roomId for reorder.",
    };
  }
  if (
    !Array.isArray(body.orderedIds) ||
    body.orderedIds.length === 0 ||
    !body.orderedIds.every(
      (id) => typeof id === "string" && id.trim().length > 0,
    )
  ) {
    return {
      ok: false,
      status: 400,
      error: "orderedIds must be a non-empty array of track IDs.",
    };
  }

  const trimmed = body.orderedIds.map((id) => (id as string).trim());
  if (new Set(trimmed).size !== trimmed.length) {
    return {
      ok: false,
      status: 400,
      error: "orderedIds must not contain duplicates.",
    };
  }

  return {
    ok: true,
    value: {
      roomId: body.roomId,
      orderedIds: trimmed,
    },
  };
}

export function validateAudioPlaybackModeUpdate(
  body: Record<string, unknown>,
): ValidationResult<{
  readonly roomId: RoomId;
  readonly playbackMode: AudioPlaybackMode;
}> {
  if (typeof body.roomId !== "string" || !isValidRoomId(body.roomId)) {
    return {
      ok: false,
      status: 400,
      error: "Invalid roomId target.",
    };
  }
  if (!isAudioPlaybackMode(body.playbackMode)) {
    return {
      ok: false,
      status: 400,
      error: "playbackMode must be SEQUENTIAL or SHUFFLE.",
    };
  }
  return {
    ok: true,
    value: {
      roomId: body.roomId,
      playbackMode: body.playbackMode,
    },
  };
}
