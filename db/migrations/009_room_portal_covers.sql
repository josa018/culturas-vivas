CREATE TABLE IF NOT EXISTS room_portal_covers (
  room_id TEXT PRIMARY KEY,
  storage_provider TEXT NOT NULL DEFAULT 'r2',
  image_key TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
  width INTEGER DEFAULT NULL,
  height INTEGER DEFAULT NULL,
  updated_at INTEGER NOT NULL
);
