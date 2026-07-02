CREATE TABLE IF NOT EXISTS businesses (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  template TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS waitlist (
  email TEXT PRIMARY KEY,
  source TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
