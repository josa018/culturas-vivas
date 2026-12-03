ALTER TABLE users_admin
  ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1));

ALTER TABLE users_admin
  ADD COLUMN permissions_json TEXT NOT NULL DEFAULT '["telemetry","media","audio"]';

ALTER TABLE users_admin
  ADD COLUMN last_login_at TEXT;

ALTER TABLE users_admin
  ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';

UPDATE users_admin
SET permissions_json = '["telemetry","media","audio","users"]'
WHERE role = 'admin';

UPDATE users_admin
SET permissions_json = '["telemetry","media","audio"]'
WHERE role = 'librarian';

UPDATE users_admin
SET updated_at = COALESCE(NULLIF(updated_at, ''), created_at, datetime('now'));

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER REFERENCES users_admin(id),
  actor_username TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  details_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_created
  ON admin_audit_logs (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_actor
  ON admin_audit_logs (actor_user_id, created_at DESC);
