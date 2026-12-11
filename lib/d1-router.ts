import crypto from 'node:crypto';

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  run(): Promise<unknown>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  exec?(query: string): Promise<unknown>;
}

export interface KvNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface R2ObjectBodyLike {
  body?: ReadableStream | null;
  arrayBuffer(): Promise<ArrayBuffer>;
  httpMetadata?: { contentType?: string; cacheControl?: string };
  size?: number;
  etag?: string;
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array | string,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string }; customMetadata?: Record<string, string> }
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  delete(key: string): Promise<void>;
}

export interface ServiceBindingLike {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface WorkersAiBindingLike {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

export interface VzTourCloudflareEnv {
  DB_TOUR_CATALOG?: D1DatabaseLike;
  DB_TOUR_COMMUNITY?: D1DatabaseLike;
  DB_TOUR_OPS?: D1DatabaseLike;
  TOUR_MEDIA_R2?: R2BucketLike;
  TOUR_CACHE_KV?: KvNamespaceLike;
  AI?: WorkersAiBindingLike;
  WORKER_SELF_REFERENCE?: ServiceBindingLike;
  VZACCOUNTS?: ServiceBindingLike;
  VZCULTURE_SERVICE?: ServiceBindingLike;
  VZLIBRARY_SERVICE?: ServiceBindingLike;
  VZBUILDER_SERVICE?: ServiceBindingLike;
  VZDESK_SERVICE?: ServiceBindingLike;
  VZLINKS_SERVICE?: ServiceBindingLike;
  APP_URL?: string;
  VZ_ACCOUNTS_ISSUER?: string;
  VZ_ACCOUNTS_CLIENT_ID?: string;
  VZ_ACCOUNTS_CLIENT_SECRET?: string;
  VZ_MYACCOUNT_URL?: string;
  INTERNAL_RPC_SECRET?: string;
  R2_PUBLIC_CDN_BASE_URL?: string;
  VZ_TOUR_ADMIN_PASSCODE?: string;
  VZ_TOUR_SESSION_SECRET?: string;
  VAULT_MASTER_KEY?: string;
  OSM_CONTRIBUTE_MODE?: string;
  WORKERS_AI_MODEL?: string;
  CF_ACCOUNT_ID?: string;
  CF_AI_TOKEN?: string;
  CF_API_TOKEN?: string;
  GEMINI_API_KEY?: string;
}

export type TourD1Shard = 'catalog' | 'community' | 'ops';

export interface ResolvedTourD1 {
  shard: TourD1Shard;
  bindingName: 'DB_TOUR_CATALOG' | 'DB_TOUR_COMMUNITY' | 'DB_TOUR_OPS';
  databaseName: 'vz_tour_catalog_db' | 'vz_tour_community_db' | 'vz_tour_ops_db';
  db: D1DatabaseLike | null;
}

const CATALOG_AUTO_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS destinations (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    region TEXT NOT NULL,
    country TEXT NOT NULL,
    scope TEXT NOT NULL,
    category TEXT NOT NULL,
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_destinations_scope_category ON destinations(scope, category)`,
  `CREATE TABLE IF NOT EXISTS saved_rss_bookmarks (
    actor_key TEXT NOT NULL,
    item_id TEXT NOT NULL,
    title TEXT NOT NULL,
    link TEXT NOT NULL,
    source_name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Umum',
    saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (actor_key, item_id)
  )`,
  `CREATE TABLE IF NOT EXISTS travel_itineraries (
    id TEXT PRIMARY KEY,
    owner_sub TEXT,
    legacy_auth0_sub TEXT,
    owner_email TEXT,
    owner_vz_mail TEXT,
    title TEXT NOT NULL,
    destination_id TEXT,
    start_date TEXT,
    end_date TEXT,
    status TEXT NOT NULL DEFAULT 'planned',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_travel_itineraries_owner ON travel_itineraries(owner_sub, legacy_auth0_sub, owner_email)`,
  `CREATE TABLE IF NOT EXISTS saved_destinations (
    id TEXT PRIMARY KEY,
    owner_sub TEXT,
    legacy_auth0_sub TEXT,
    owner_email TEXT,
    owner_vz_mail TEXT,
    destination_id TEXT NOT NULL,
    destination_name TEXT NOT NULL,
    saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_saved_destinations_owner ON saved_destinations(owner_sub, legacy_auth0_sub, owner_email)`,
  `CREATE TABLE IF NOT EXISTS travel_bookings (
    id TEXT PRIMARY KEY,
    owner_sub TEXT,
    legacy_auth0_sub TEXT,
    owner_email TEXT,
    owner_vz_mail TEXT,
    provider TEXT NOT NULL,
    route_label TEXT NOT NULL,
    booking_status TEXT NOT NULL DEFAULT 'confirmed',
    booked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_travel_bookings_owner ON travel_bookings(owner_sub, legacy_auth0_sub, owner_email)`,
];

const COMMUNITY_AUTO_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS tour_articles (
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
    source_type TEXT NOT NULL DEFAULT 'ugc',
    cover_image TEXT,
    views INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'published',
    actor_sub TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tour_articles_status_published ON tour_articles(status, published_at DESC)`,
  `CREATE TABLE IF NOT EXISTS osm_contributions (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_osm_contributions_created ON osm_contributions(created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS media_objects (
    object_key TEXT PRIMARY KEY,
    original_name TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    scope TEXT NOT NULL DEFAULT 'ugc',
    uploaded_by TEXT NOT NULL,
    storage_backend TEXT NOT NULL DEFAULT 'r2',
    public_url TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
];

const OPS_AUTO_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS rbac_users (
    id TEXT PRIMARY KEY,
    vz_sub TEXT UNIQUE,
    legacy_auth0_sub TEXT,
    auth0_sub TEXT UNIQUE,
    vz_mail TEXT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    handle TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    status TEXT NOT NULL DEFAULT 'active',
    articles_count INTEGER NOT NULL DEFAULT 0,
    map_contributions_count INTEGER NOT NULL DEFAULT 0,
    sso_provider TEXT NOT NULL DEFAULT 'vz-accounts',
    last_active_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS admin_bootstrap_state (
    id TEXT PRIMARY KEY,
    passcode_hash TEXT NOT NULL,
    claimed_by_email TEXT,
    claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS analytics_events (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    label TEXT NOT NULL,
    path TEXT NOT NULL,
    actor_role TEXT NOT NULL DEFAULT 'guest',
    meta_json TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON analytics_events(created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS partner_connector_secrets (
    actor_key TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    var_key TEXT NOT NULL,
    ciphertext_b64 TEXT NOT NULL,
    iv_b64 TEXT NOT NULL,
    masked_preview TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (actor_key, provider_id, var_key)
  )`,
];

const SHARD_DDL_MAP: Record<TourD1Shard, string[]> = {
  catalog: CATALOG_AUTO_DDL,
  community: COMMUNITY_AUTO_DDL,
  ops: OPS_AUTO_DDL,
};

const initializedShards = new WeakSet<D1DatabaseLike>();

const globalCf = globalThis as unknown as {
  __VZ_CF_ENV__?: VzTourCloudflareEnv;
  __vzTourKvFallback?: Map<string, { value: string; expiresAt: number }>;
  __vzTourMediaFallback?: Map<string, { bytes: Uint8Array; contentType: string; createdAt: string }>;
};

export function getCloudflareEnv(overrideEnv?: VzTourCloudflareEnv): VzTourCloudflareEnv {
  if (overrideEnv) return overrideEnv;
  if (globalCf.__VZ_CF_ENV__) return globalCf.__VZ_CF_ENV__;
  return {};
}

export function resolveTourD1(shard: TourD1Shard, overrideEnv?: VzTourCloudflareEnv): ResolvedTourD1 {
  const env = getCloudflareEnv(overrideEnv);
  if (shard === 'catalog') {
    return {
      shard,
      bindingName: 'DB_TOUR_CATALOG',
      databaseName: 'vz_tour_catalog_db',
      db: env.DB_TOUR_CATALOG ?? null,
    };
  }
  if (shard === 'community') {
    return {
      shard,
      bindingName: 'DB_TOUR_COMMUNITY',
      databaseName: 'vz_tour_community_db',
      db: env.DB_TOUR_COMMUNITY ?? null,
    };
  }
  return {
    shard,
    bindingName: 'DB_TOUR_OPS',
    databaseName: 'vz_tour_ops_db',
    db: env.DB_TOUR_OPS ?? null,
  };
}

export async function ensureTourShardSchema(
  shard: TourD1Shard,
  overrideEnv?: VzTourCloudflareEnv
): Promise<ResolvedTourD1> {
  const resolved = resolveTourD1(shard, overrideEnv);
  if (!resolved.db) return resolved;
  if (initializedShards.has(resolved.db)) return resolved;

  const statements = SHARD_DDL_MAP[shard];
  for (const sql of statements) {
    await resolved.db.prepare(sql).run();
  }
  if (shard === 'ops') {
    const migrations = [
      'ALTER TABLE rbac_users ADD COLUMN vz_sub TEXT',
      'ALTER TABLE rbac_users ADD COLUMN legacy_auth0_sub TEXT',
      'ALTER TABLE rbac_users ADD COLUMN vz_mail TEXT',
    ];
    for (const alterSql of migrations) {
      try {
        await resolved.db.prepare(alterSql).run();
      } catch {
        // Column already exists on fresh or migrated D1 instances
      }
    }
  }
  initializedShards.add(resolved.db);
  return resolved;
}

function getKvFallbackStore(): Map<string, { value: string; expiresAt: number }> {
  if (!globalCf.__vzTourKvFallback) {
    globalCf.__vzTourKvFallback = new Map();
  }
  return globalCf.__vzTourKvFallback;
}

export async function readEdgeKvJson<T>(
  key: string,
  overrideEnv?: VzTourCloudflareEnv
): Promise<{ data: T | null; layer: 'kv' | 'memory-fallback' | 'miss' }> {
  const env = getCloudflareEnv(overrideEnv);
  if (env.TOUR_CACHE_KV) {
    try {
      const raw = await env.TOUR_CACHE_KV.get(key);
      if (raw) {
        return { data: JSON.parse(raw) as T, layer: 'kv' };
      }
      return { data: null, layer: 'miss' };
    } catch {
      return { data: null, layer: 'miss' };
    }
  }

  const fallback = getKvFallbackStore().get(key);
  if (fallback && fallback.expiresAt > Date.now()) {
    try {
      return { data: JSON.parse(fallback.value) as T, layer: 'memory-fallback' };
    } catch {
      return { data: null, layer: 'miss' };
    }
  }
  return { data: null, layer: 'miss' };
}

export async function writeEdgeKvJson<T>(
  key: string,
  value: T,
  ttlSeconds = 900,
  overrideEnv?: VzTourCloudflareEnv
): Promise<'kv' | 'memory-fallback'> {
  const serialized = JSON.stringify(value);
  const env = getCloudflareEnv(overrideEnv);
  if (env.TOUR_CACHE_KV) {
    try {
      await env.TOUR_CACHE_KV.put(key, serialized, { expirationTtl: Math.max(60, ttlSeconds) });
      return 'kv';
    } catch {
      // Fall through to in-memory fallback if KV write fails transiently
    }
  }

  const store = getKvFallbackStore();
  if (store.size > 120) {
    const firstKey = store.keys().next().value;
    if (firstKey) store.delete(firstKey);
  }
  store.set(key, { value: serialized, expiresAt: Date.now() + ttlSeconds * 1000 });
  return 'memory-fallback';
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export interface ValidatedImagePayload {
  ok: true;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
  sizeBytes: number;
}

export interface InvalidImagePayload {
  ok: false;
  error: string;
}

export function detectImageMagicType(
  bytes: Uint8Array
): { contentType: 'image/jpeg' | 'image/png' | 'image/webp'; extension: 'jpg' | 'png' | 'webp' } | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { contentType: 'image/png', extension: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { contentType: 'image/webp', extension: 'webp' };
  }

  return null;
}

export function validateImageUpload(
  bytes: Uint8Array,
  declaredMimeType: string
): ValidatedImagePayload | InvalidImagePayload {
  if (!bytes || bytes.length === 0) {
    return { ok: false, error: 'Berkas foto kosong.' };
  }
  if (bytes.length > MAX_UPLOAD_BYTES) {
    return { ok: false, error: 'Ukuran foto melebihi batas maksimal 5 MB.' };
  }

  const detected = detectImageMagicType(bytes);
  if (!detected) {
    return {
      ok: false,
      error: 'Format foto tidak didukung. Unggah gambar JPEG, PNG, atau WebP yang valid.',
    };
  }

  const normalizedMime = declaredMimeType.trim().toLowerCase();
  const allowedDeclared = new Set(['', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
  if (!allowedDeclared.has(normalizedMime)) {
    return {
      ok: false,
      error: 'Tipe MIME berkas tidak diizinkan (hanya JPEG, PNG, WebP).',
    };
  }

  return {
    ok: true,
    contentType: detected.contentType,
    extension: detected.extension,
    sizeBytes: bytes.length,
  };
}

const SAFE_OBJECT_KEY_PATTERN = /^(ugc|osm|destination)\/\d{4}\/\d{2}\/[a-z0-9-]{8,64}\.(jpg|png|webp)$/;

export function isValidMediaObjectKey(key: string): boolean {
  if (!key || key.includes('..') || key.startsWith('/') || key.includes('\\')) {
    return false;
  }
  return SAFE_OBJECT_KEY_PATTERN.test(key);
}

export function buildSafeMediaObjectKey(
  scope: 'ugc' | 'osm' | 'destination',
  extension: 'jpg' | 'png' | 'webp'
): string {
  const now = new Date();
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const id = crypto.randomUUID().toLowerCase();
  return `${scope}/${year}/${month}/${id}.${extension}`;
}

function getMediaFallbackStore(): Map<
  string,
  { bytes: Uint8Array; contentType: string; createdAt: string }
> {
  if (!globalCf.__vzTourMediaFallback) {
    globalCf.__vzTourMediaFallback = new Map();
  }
  return globalCf.__vzTourMediaFallback;
}

export async function storeTourMediaObject(params: {
  objectKey: string;
  bytes: Uint8Array;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  uploadedBy: string;
  overrideEnv?: VzTourCloudflareEnv;
}): Promise<{ storageBackend: 'r2' | 'preview-memory'; publicUrl: string }> {
  const env = getCloudflareEnv(params.overrideEnv);
  const cdnBase = (env.R2_PUBLIC_CDN_BASE_URL || process.env.R2_PUBLIC_CDN_BASE_URL || '')
    .trim()
    .replace(/\/+$/, '');

  if (env.TOUR_MEDIA_R2) {
    await env.TOUR_MEDIA_R2.put(params.objectKey, params.bytes, {
      httpMetadata: {
        contentType: params.contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
      customMetadata: {
        uploadedBy: params.uploadedBy.slice(0, 80),
      },
    });
    const publicUrl = cdnBase
      ? `${cdnBase}/${params.objectKey}`
      : `/api/media/${params.objectKey}`;
    return { storageBackend: 'r2', publicUrl };
  }

  const fallback = getMediaFallbackStore();
  if (fallback.size > 40) {
    const oldestKey = fallback.keys().next().value;
    if (oldestKey) fallback.delete(oldestKey);
  }
  fallback.set(params.objectKey, {
    bytes: params.bytes,
    contentType: params.contentType,
    createdAt: new Date().toISOString(),
  });
  return {
    storageBackend: 'preview-memory',
    publicUrl: `/api/media/${params.objectKey}`,
  };
}

export async function readTourMediaObject(
  objectKey: string,
  overrideEnv?: VzTourCloudflareEnv
): Promise<{ bytes: Uint8Array; contentType: string; storageBackend: 'r2' | 'preview-memory' } | null> {
  if (!isValidMediaObjectKey(objectKey)) return null;

  const env = getCloudflareEnv(overrideEnv);
  if (env.TOUR_MEDIA_R2) {
    const obj = await env.TOUR_MEDIA_R2.get(objectKey);
    if (!obj) return null;
    const buffer = await obj.arrayBuffer();
    return {
      bytes: new Uint8Array(buffer),
      contentType: obj.httpMetadata?.contentType || 'application/octet-stream',
      storageBackend: 'r2',
    };
  }

  const fallback = getMediaFallbackStore().get(objectKey);
  if (!fallback) return null;
  return {
    bytes: fallback.bytes,
    contentType: fallback.contentType,
    storageBackend: 'preview-memory',
  };
}
