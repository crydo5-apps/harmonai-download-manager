-- HarmonAI Download Manager SQLite Migration 001

CREATE TABLE IF NOT EXISTS downloads (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  final_url TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  category TEXT NOT NULL,
  total_bytes INTEGER NOT NULL DEFAULT 0,
  downloaded_bytes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal',
  queue_order INTEGER NOT NULL DEFAULT 0,
  supports_range INTEGER NOT NULL DEFAULT 0,
  connections INTEGER NOT NULL DEFAULT 1,
  segments_json TEXT NOT NULL DEFAULT '[]',
  speed_bps INTEGER NOT NULL DEFAULT 0,
  avg_speed_bps INTEGER NOT NULL DEFAULT 0,
  eta_seconds INTEGER,
  error_message TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 3,
  sha256_actual TEXT,
  etag TEXT,
  last_modified TEXT,
  destination_dir TEXT NOT NULL,
  file_path TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  folder_name TEXT NOT NULL,
  extensions_json TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS schedules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  days_json TEXT NOT NULL,
  action TEXT NOT NULL,
  daily INTEGER NOT NULL DEFAULT 1,
  last_triggered_date TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);
