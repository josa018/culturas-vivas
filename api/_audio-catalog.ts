import type { Client } from "@libsql/client";
import type { RoomId } from "../src/shared/room-catalog.js";
import {
  isAudioPlaybackMode,
  type AudioPlaybackMode,
} from "./_audio-validation.js";
import { resolvePublicMediaUrl } from "./_storage.js";

export interface AudioTrackRow {
  readonly id: string;
  readonly room_id: string;
  readonly title: string;
  readonly artist_credit: string;
  readonly license_note: string;
  readonly storage_provider: string;
  readonly media_key: string;
  readonly mime_type: string;
  readonly file_size_bytes: number;
  readonly duration_ms: number | null;
  readonly sort_order: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface SerializedRoomAudioTrack {
  readonly id: string;
  readonly roomId: string;
  readonly title: string;
  readonly artistCredit: string;
  readonly licenseNote: string;
  readonly mediaKey: string;
  readonly mediaUrl: string;
  readonly mimeType: string;
  readonly fileSizeBytes: number;
  readonly durationMs: number | null;
  readonly sortOrder: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export function serializeAudioTrackRow(
  row: AudioTrackRow,
  publicBaseUrl: string | undefined,
): SerializedRoomAudioTrack {
  return {
    id: String(row.id),
    roomId: String(row.room_id),
    title: String(row.title),
    artistCredit: String(row.artist_credit ?? ""),
    licenseNote: String(row.license_note ?? ""),
    mediaKey: String(row.media_key),
    mediaUrl: resolvePublicMediaUrl(publicBaseUrl, String(row.media_key)) ?? "",
    mimeType: String(row.mime_type),
    fileSizeBytes: Number(row.file_size_bytes),
    durationMs:
      row.duration_ms !== null && row.duration_ms !== undefined
        ? Number(row.duration_ms)
        : null,
    sortOrder: Number(row.sort_order),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export async function fetchRoomPlaybackMode(
  db: Client,
  roomId: RoomId,
): Promise<AudioPlaybackMode> {
  const modeRes = await db.execute({
    sql: "SELECT playback_mode FROM room_playlist_settings WHERE room_id = ?",
    args: [roomId],
  });
  const rawMode = modeRes.rows[0]?.playback_mode;
  return isAudioPlaybackMode(rawMode) ? rawMode : "SEQUENTIAL";
}

export async function fetchRoomAudioTracks(
  db: Client,
  roomId: RoomId,
  publicBaseUrl: string | undefined,
): Promise<SerializedRoomAudioTrack[]> {
  const rowsRes = await db.execute({
    sql: `SELECT id, room_id, title, artist_credit, license_note, storage_provider,
            media_key, mime_type, file_size_bytes, duration_ms, sort_order, created_at, updated_at
          FROM room_audio_tracks
          WHERE room_id = ?
          ORDER BY sort_order ASC, created_at ASC`,
    args: [roomId],
  });
  return rowsRes.rows.map((row) =>
    serializeAudioTrackRow(row as unknown as AudioTrackRow, publicBaseUrl),
  );
}
