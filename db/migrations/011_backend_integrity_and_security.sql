-- Add token_version to support immediate JWT revocation on password reset, role change, or deactivation
ALTER TABLE users_admin ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1;

-- Remove obsolete Sprint-2 sessions table superseded by visitor_sessions (migration 005)
DROP INDEX IF EXISTS idx_sessions_uuid;
DROP TABLE IF EXISTS sessions;

-- Drop redundant access_logs index superseded by idx_access_logs_session_id (migration 006)
DROP INDEX IF EXISTS idx_access_logs_session_uuid;

-- Enforce object-key uniqueness across R2-backed tables to prevent cross-item asset hijacking
CREATE UNIQUE INDEX IF NOT EXISTS ux_room_media_media_key
  ON room_media_items(media_key);
CREATE UNIQUE INDEX IF NOT EXISTS ux_room_media_poster_key
  ON room_media_items(poster_key)
  WHERE poster_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_room_audio_media_key
  ON room_audio_tracks(media_key);
CREATE UNIQUE INDEX IF NOT EXISTS ux_room_portal_covers_image_key
  ON room_portal_covers(image_key);

-- Align admin_audit_logs indexes with login rate-limit and paginated ID-desc queries
CREATE INDEX IF NOT EXISTS idx_admin_audit_action_created
  ON admin_audit_logs(action, actor_username, created_at);
CREATE INDEX IF NOT EXISTS idx_admin_audit_id_desc
  ON admin_audit_logs(id DESC);
