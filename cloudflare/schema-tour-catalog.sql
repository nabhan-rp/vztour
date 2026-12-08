-- VZ Tour (tour.vz.gay) — Shard 1: Catalog & Saved RSS Bookmarks
-- Binding: DB_TOUR_CATALOG | Database: vz_tour_catalog_db (APAC, 10 GB)

CREATE TABLE IF NOT EXISTS destinations (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  region TEXT NOT NULL,
  country TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('national', 'international')),
  category TEXT NOT NULL CHECK (category IN ('alam', 'budaya', 'kota', 'sejarah', 'bahari')),
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  summary_id TEXT NOT NULL,
  summary_en TEXT NOT NULL,
  itinerary_days INTEGER NOT NULL DEFAULT 3,
  best_season TEXT NOT NULL,
  estimated_budget_idr INTEGER NOT NULL DEFAULT 0,
  image_url TEXT,
  osm_tag TEXT NOT NULL DEFAULT 'tourism=attraction',
  osm_url TEXT NOT NULL,
  food_recommendation TEXT NOT NULL DEFAULT '',
  culture_note TEXT NOT NULL DEFAULT '',
  contributor TEXT NOT NULL DEFAULT 'Redaksi VZ Tour',
  verified INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_destinations_scope_category
  ON destinations(scope, category);

CREATE INDEX IF NOT EXISTS idx_destinations_verified
  ON destinations(verified, created_at DESC);

CREATE TABLE IF NOT EXISTS saved_rss_bookmarks (
  actor_key TEXT NOT NULL,
  item_id TEXT NOT NULL,
  title TEXT NOT NULL,
  link TEXT NOT NULL,
  source_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Umum',
  saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (actor_key, item_id)
);

CREATE INDEX IF NOT EXISTS idx_saved_rss_actor
  ON saved_rss_bookmarks(actor_key, saved_at DESC);
