-- FLEXDraftWeb Cloudflare D1 Schema (TEXT DATA ONLY — zero images/media stored in cloud)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT 'SCREENPLAY',
  aspect_ratio TEXT NOT NULL DEFAULT 'RATIO_16_9',
  author_name TEXT NOT NULL DEFAULT '',
  -- Free-text credits asked for alongside the project name (Genre, Team / Production)
  genre TEXT NOT NULL DEFAULT '',
  team TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS script_elements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  order_index INTEGER NOT NULL,
  type TEXT NOT NULL,
  content TEXT NOT NULL,
  scene_number INTEGER,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS storyboard_panels (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  linked_scene_id TEXT,
  order_index INTEGER NOT NULL,
  shot_type TEXT NOT NULL DEFAULT 'MEDIUM',
  camera_movement TEXT NOT NULL DEFAULT 'Static',
  -- Local media filename reference ONLY (images stay on the user's phone/PC)
  image_ref TEXT,
  description TEXT NOT NULL DEFAULT '',
  duration_sec INTEGER NOT NULL DEFAULT 3,
  is_completed INTEGER NOT NULL DEFAULT 0,
  canvas_x REAL,
  canvas_y REAL,
  -- Editable Storyboard Builder frame elements (JSON text, no image bytes)
  scene_data TEXT,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS production_entities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  -- Local media filename reference ONLY (photos stay on the user's phone/PC)
  image_ref TEXT,
  tts_voice_name TEXT,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS script_tags (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  element_id TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  tagged_text TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS media_objects (
  user_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  image_ref TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  content_type TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, image_ref),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_elements_project ON script_elements(project_id, order_index ASC);
CREATE INDEX IF NOT EXISTS idx_panels_project ON storyboard_panels(project_id, order_index ASC);
CREATE INDEX IF NOT EXISTS idx_entities_project ON production_entities(project_id, category ASC, name ASC);
CREATE INDEX IF NOT EXISTS idx_tags_project ON script_tags(project_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_media_user_project ON media_objects(user_id, project_id);
CREATE INDEX IF NOT EXISTS idx_media_user_sha ON media_objects(user_id, sha256);
CREATE INDEX IF NOT EXISTS idx_media_r2_key ON media_objects(r2_key);
