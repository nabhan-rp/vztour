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

CREATE TABLE IF NOT EXISTS travel_itineraries (
  id TEXT PRIMARY KEY,
  owner_sub TEXT,
  legacy_auth0_sub TEXT,
  owner_email TEXT,
  owner_vz_mail TEXT,
  title TEXT NOT NULL,
  destination_slug TEXT,
  start_date TEXT,
  end_date TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_itineraries_owner_sub
  ON travel_itineraries(owner_sub, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_itineraries_legacy_sub
  ON travel_itineraries(legacy_auth0_sub, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_itineraries_owner_email
  ON travel_itineraries(owner_email, updated_at DESC);

CREATE TABLE IF NOT EXISTS saved_destinations (
  id TEXT PRIMARY KEY,
  owner_sub TEXT,
  legacy_auth0_sub TEXT,
  owner_email TEXT,
  owner_vz_mail TEXT,
  destination_id TEXT NOT NULL,
  destination_name TEXT NOT NULL,
  region TEXT NOT NULL DEFAULT '',
  saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_saved_dest_owner_sub
  ON saved_destinations(owner_sub, saved_at DESC);

CREATE INDEX IF NOT EXISTS idx_saved_dest_legacy_sub
  ON saved_destinations(legacy_auth0_sub, saved_at DESC);

CREATE TABLE IF NOT EXISTS travel_bookings (
  id TEXT PRIMARY KEY,
  owner_sub TEXT,
  legacy_auth0_sub TEXT,
  owner_email TEXT,
  owner_vz_mail TEXT,
  partner_name TEXT NOT NULL,
  route_label TEXT NOT NULL,
  booking_ref TEXT,
  status TEXT NOT NULL DEFAULT 'planned',
  travel_date TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bookings_owner_sub
  ON travel_bookings(owner_sub, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_bookings_legacy_sub
  ON travel_bookings(legacy_auth0_sub, updated_at DESC);
