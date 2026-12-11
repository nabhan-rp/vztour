-- VZ Tour (tour.vz.gay) — Shard 3: RBAC Users, Admin Bootstrap, Analytics & Partner Vault
-- Binding: DB_TOUR_OPS | Database: vz_tour_ops_db (APAC, 10 GB)

CREATE TABLE IF NOT EXISTS rbac_users (
  id TEXT PRIMARY KEY,
  vz_sub TEXT UNIQUE,
  legacy_auth0_sub TEXT UNIQUE,
  auth0_sub TEXT UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  vz_mail TEXT,
  handle TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('super_admin', 'editor', 'contributor', 'member')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
  articles_count INTEGER NOT NULL DEFAULT 0,
  map_contributions_count INTEGER NOT NULL DEFAULT 0,
  sso_provider TEXT NOT NULL DEFAULT 'vz-accounts' CHECK (sso_provider IN ('vz-accounts', 'vz-sso', 'google', 'local')),
  last_active_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_rbac_users_role_status
  ON rbac_users(role, status);

CREATE INDEX IF NOT EXISTS idx_rbac_users_vz_sub
  ON rbac_users(vz_sub);

CREATE INDEX IF NOT EXISTS idx_rbac_users_legacy_auth0_sub
  ON rbac_users(legacy_auth0_sub);

CREATE INDEX IF NOT EXISTS idx_rbac_users_vz_mail
  ON rbac_users(vz_mail);

CREATE TABLE IF NOT EXISTS admin_bootstrap_state (
  id TEXT PRIMARY KEY CHECK (id = 'primary'),
  passcode_hash TEXT NOT NULL,
  claimed_by_email TEXT,
  claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  label TEXT NOT NULL,
  path TEXT NOT NULL,
  actor_role TEXT NOT NULL DEFAULT 'guest',
  meta_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_created
  ON analytics_events(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_events_type
  ON analytics_events(type, created_at DESC);

CREATE TABLE IF NOT EXISTS partner_connector_secrets (
  actor_key TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  var_key TEXT NOT NULL,
  ciphertext_b64 TEXT NOT NULL,
  iv_b64 TEXT NOT NULL,
  masked_preview TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (actor_key, provider_id, var_key)
);

CREATE INDEX IF NOT EXISTS idx_partner_secrets_actor
  ON partner_connector_secrets(actor_key, provider_id);
