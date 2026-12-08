-- VZ Tour (tour.vz.gay) — Shard 2: Community UGC, OSM Contributions & R2 Media Index
-- Binding: DB_TOUR_COMMUNITY | Database: vz_tour_community_db (APAC, 10 GB)

CREATE TABLE IF NOT EXISTS tour_articles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  body TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_handle TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT 'contributor',
  category TEXT NOT NULL,
  region TEXT NOT NULL,
  read_minutes INTEGER NOT NULL DEFAULT 3,
  published_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  source_type TEXT NOT NULL DEFAULT 'ugc' CHECK (source_type IN ('editorial', 'ugc')),
  cover_image TEXT,
  views INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'review', 'draft')),
  actor_sub TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tour_articles_status_published
  ON tour_articles(status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_tour_articles_source_type
  ON tour_articles(source_type, published_at DESC);

CREATE TABLE IF NOT EXISTS osm_contributions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  osm_tag TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  description TEXT NOT NULL,
  region TEXT NOT NULL,
  contributor_name TEXT NOT NULL,
  actor_sub TEXT,
  photo_url TEXT,
  upstream_status TEXT NOT NULL DEFAULT 'local-saved',
  osm_endpoint TEXT,
  osm_note_id INTEGER,
  osm_note_url TEXT,
  osm_id_editor_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_osm_contributions_created
  ON osm_contributions(created_at DESC);

CREATE TABLE IF NOT EXISTS media_objects (
  object_key TEXT PRIMARY KEY,
  original_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  scope TEXT NOT NULL DEFAULT 'ugc' CHECK (scope IN ('ugc', 'osm', 'destination')),
  uploaded_by TEXT NOT NULL,
  storage_backend TEXT NOT NULL DEFAULT 'r2' CHECK (storage_backend IN ('r2', 'preview-memory')),
  public_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_media_objects_scope_created
  ON media_objects(scope, created_at DESC);
