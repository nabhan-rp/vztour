import { verifyAuth0BearerToken } from './auth0-config';
import { ensureTourShardSchema, type VzTourCloudflareEnv } from './d1-router';
import { verifySessionToken } from './rbac-auth';
import { SEED_ARTICLES, SEED_DESTINATIONS, SEED_OSM_CONTRIBUTIONS, SEED_USERS } from './seed-data';
import { getAnalyticsSnapshot, getStore, recordAnalyticsEvent } from './server-store';
import type {
  AnalyticsEvent,
  AnalyticsEventType,
  AnalyticsSnapshot,
  Destination,
  ManagedUser,
  MediaObjectMeta,
  OsmContribution,
  TravelArticle,
  UserRole,
} from './types';

export interface VerifiedActor {
  id: string;
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  authMethod: 'local_hmac' | 'auth0_jwks' | 'auth0_userinfo';
}

interface DestinationRow {
  id: string;
  slug: string;
  name: string;
  region: string;
  country: string;
  scope: Destination['scope'];
  category: Destination['category'];
  lat: number;
  lng: number;
  summary_id: string;
  summary_en: string;
  itinerary_days: number;
  best_season: string;
  estimated_budget_idr: number;
  image_url: string | null;
  osm_tag: string;
  osm_url: string;
  food_recommendation: string;
  culture_note: string;
  contributor: string;
  verified: number;
}

interface ArticleRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  author_name: string;
  author_handle: string;
  author_role: UserRole;
  category: TravelArticle['category'];
  region: string;
  read_minutes: number;
  published_at: string;
  source_type: TravelArticle['sourceType'];
  cover_image: string | null;
  views: number;
  status: TravelArticle['status'];
}

interface OsmRow {
  id: string;
  name: string;
  category: OsmContribution['category'];
  osm_tag: string;
  lat: number;
  lng: number;
  description: string;
  region: string;
  contributor_name: string;
  photo_url: string | null;
  upstream_status: OsmContribution['upstreamStatus'];
  osm_endpoint: string | null;
  osm_note_id: number | null;
  osm_note_url: string | null;
  osm_id_editor_url: string;
  created_at: string;
}

interface UserRow {
  id: string;
  auth0_sub: string | null;
  name: string;
  email: string;
  handle: string;
  role: UserRole;
  status: ManagedUser['status'];
  articles_count: number;
  map_contributions_count: number;
  sso_provider: ManagedUser['ssoProvider'];
  last_active_at: string;
}

interface AnalyticsRow {
  id: string;
  type: AnalyticsEventType;
  label: string;
  path: string;
  actor_role: UserRole | 'guest';
  meta_json: string | null;
  created_at: string;
}

function mapDestinationRow(row: DestinationRow): Destination {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    region: row.region,
    country: row.country,
    scope: row.scope,
    category: row.category,
    lat: row.lat,
    lng: row.lng,
    summaryId: row.summary_id,
    summaryEn: row.summary_en,
    itineraryDays: row.itinerary_days,
    bestSeason: row.best_season,
    estimatedBudgetIdr: row.estimated_budget_idr,
    imageUrl: row.image_url ?? undefined,
    osmTag: row.osm_tag,
    osmUrl: row.osm_url,
    foodRecommendation: row.food_recommendation,
    cultureNote: row.culture_note,
    contributor: row.contributor,
    verified: Boolean(row.verified),
  };
}

function mapArticleRow(row: ArticleRow): TravelArticle {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    body: row.body,
    authorName: row.author_name,
    authorHandle: row.author_handle,
    authorRole: row.author_role,
    category: row.category,
    region: row.region,
    readMinutes: row.read_minutes,
    publishedAt: row.published_at,
    sourceType: row.source_type,
    coverImage: row.cover_image ?? undefined,
    views: row.views,
    status: row.status,
  };
}

function mapOsmRow(row: OsmRow): OsmContribution {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    osmTag: row.osm_tag,
    lat: row.lat,
    lng: row.lng,
    description: row.description,
    region: row.region,
    contributorName: row.contributor_name,
    photoUrl: row.photo_url ?? undefined,
    upstreamStatus: row.upstream_status,
    osmEndpoint: row.osm_endpoint ?? undefined,
    osmNoteId: row.osm_note_id ?? undefined,
    osmNoteUrl: row.osm_note_url ?? undefined,
    osmIdEditorUrl: row.osm_id_editor_url,
    createdAt: row.created_at,
  };
}

function mapUserRow(row: UserRow): ManagedUser {
  return {
    id: row.id,
    auth0Sub: row.auth0_sub ?? undefined,
    name: row.name,
    email: row.email,
    handle: row.handle,
    role: row.role,
    status: row.status,
    articlesCount: row.articles_count,
    mapContributionsCount: row.map_contributions_count,
    ssoProvider: row.sso_provider,
    lastActiveAt: row.last_active_at,
  };
}

export async function listDestinationsPersistent(
  overrideEnv?: VzTourCloudflareEnv
): Promise<{ items: Destination[]; storage: 'd1' | 'preview-memory' }> {
  const { db } = await ensureTourShardSchema('catalog', overrideEnv);
  if (!db) {
    return { items: getStore().destinations, storage: 'preview-memory' };
  }

  const existing = await db
    .prepare('SELECT * FROM destinations ORDER BY created_at DESC')
    .all<DestinationRow>();
  const rows = existing.results ?? [];

  if (rows.length === 0) {
    for (const d of SEED_DESTINATIONS) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO destinations (
            id, slug, name, region, country, scope, category, lat, lng,
            summary_id, summary_en, itinerary_days, best_season, estimated_budget_idr,
            image_url, osm_tag, osm_url, food_recommendation, culture_note, contributor, verified
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          d.id,
          d.slug,
          d.name,
          d.region,
          d.country,
          d.scope,
          d.category,
          d.lat,
          d.lng,
          d.summaryId,
          d.summaryEn,
          d.itineraryDays,
          d.bestSeason,
          d.estimatedBudgetIdr,
          d.imageUrl ?? null,
          d.osmTag,
          d.osmUrl,
          d.foodRecommendation,
          d.cultureNote,
          d.contributor,
          d.verified ? 1 : 0
        )
        .run();
    }
    return { items: [...SEED_DESTINATIONS], storage: 'd1' };
  }

  return { items: rows.map(mapDestinationRow), storage: 'd1' };
}

export async function listArticlesPersistent(
  overrideEnv?: VzTourCloudflareEnv
): Promise<{ items: TravelArticle[]; storage: 'd1' | 'preview-memory' }> {
  const { db } = await ensureTourShardSchema('community', overrideEnv);
  if (!db) {
    return { items: getStore().articles, storage: 'preview-memory' };
  }

  const res = await db
    .prepare('SELECT * FROM tour_articles ORDER BY published_at DESC LIMIT 80')
    .all<ArticleRow>();
  const rows = res.results ?? [];

  if (rows.length === 0) {
    for (const a of SEED_ARTICLES) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO tour_articles (
            id, slug, title, excerpt, body, author_name, author_handle, author_role,
            category, region, read_minutes, published_at, source_type, cover_image, views, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          a.id,
          a.slug,
          a.title,
          a.excerpt,
          a.body,
          a.authorName,
          a.authorHandle,
          a.authorRole,
          a.category,
          a.region,
          a.readMinutes,
          a.publishedAt,
          a.sourceType,
          a.coverImage ?? null,
          a.views,
          a.status
        )
        .run();
    }
    return { items: [...SEED_ARTICLES], storage: 'd1' };
  }

  return { items: rows.map(mapArticleRow), storage: 'd1' };
}

export async function createArticlePersistent(
  article: TravelArticle,
  actorSub?: string,
  overrideEnv?: VzTourCloudflareEnv
): Promise<'d1' | 'preview-memory'> {
  const { db } = await ensureTourShardSchema('community', overrideEnv);
  if (db) {
    await db
      .prepare(
        `INSERT INTO tour_articles (
          id, slug, title, excerpt, body, author_name, author_handle, author_role,
          category, region, read_minutes, published_at, source_type, cover_image, views, status, actor_sub
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        article.id,
        article.slug,
        article.title,
        article.excerpt,
        article.body,
        article.authorName,
        article.authorHandle,
        article.authorRole,
        article.category,
        article.region,
        article.readMinutes,
        article.publishedAt,
        article.sourceType,
        article.coverImage ?? null,
        article.views,
        article.status,
        actorSub ?? null
      )
      .run();
    return 'd1';
  }

  const store = getStore();
  store.articles.unshift(article);
  return 'preview-memory';
}

export async function listOsmContributionsPersistent(
  overrideEnv?: VzTourCloudflareEnv
): Promise<{ items: OsmContribution[]; storage: 'd1' | 'preview-memory' }> {
  const { db } = await ensureTourShardSchema('community', overrideEnv);
  if (!db) {
    return { items: getStore().osmContributions, storage: 'preview-memory' };
  }

  const res = await db
    .prepare('SELECT * FROM osm_contributions ORDER BY created_at DESC LIMIT 80')
    .all<OsmRow>();
  const rows = res.results ?? [];

  if (rows.length === 0) {
    for (const c of SEED_OSM_CONTRIBUTIONS) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO osm_contributions (
            id, name, category, osm_tag, lat, lng, description, region, contributor_name,
            photo_url, upstream_status, osm_endpoint, osm_note_id, osm_note_url, osm_id_editor_url, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          c.id,
          c.name,
          c.category,
          c.osmTag,
          c.lat,
          c.lng,
          c.description,
          c.region,
          c.contributorName,
          c.photoUrl ?? null,
          c.upstreamStatus,
          c.osmEndpoint ?? null,
          c.osmNoteId ?? null,
          c.osmNoteUrl ?? null,
          c.osmIdEditorUrl,
          c.createdAt
        )
        .run();
    }
    return { items: [...SEED_OSM_CONTRIBUTIONS], storage: 'd1' };
  }

  return { items: rows.map(mapOsmRow), storage: 'd1' };
}

export async function createOsmContributionPersistent(
  contribution: OsmContribution,
  actorSub?: string,
  overrideEnv?: VzTourCloudflareEnv
): Promise<'d1' | 'preview-memory'> {
  const { db } = await ensureTourShardSchema('community', overrideEnv);
  if (db) {
    await db
      .prepare(
        `INSERT INTO osm_contributions (
          id, name, category, osm_tag, lat, lng, description, region, contributor_name,
          actor_sub, photo_url, upstream_status, osm_endpoint, osm_note_id, osm_note_url, osm_id_editor_url, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        contribution.id,
        contribution.name,
        contribution.category,
        contribution.osmTag,
        contribution.lat,
        contribution.lng,
        contribution.description,
        contribution.region,
        contribution.contributorName,
        actorSub ?? null,
        contribution.photoUrl ?? null,
        contribution.upstreamStatus,
        contribution.osmEndpoint ?? null,
        contribution.osmNoteId ?? null,
        contribution.osmNoteUrl ?? null,
        contribution.osmIdEditorUrl,
        contribution.createdAt
      )
      .run();
    return 'd1';
  }

  const store = getStore();
  store.osmContributions.unshift(contribution);
  return 'preview-memory';
}

export async function recordMediaObjectMetaPersistent(
  meta: MediaObjectMeta,
  overrideEnv?: VzTourCloudflareEnv
): Promise<void> {
  const { db } = await ensureTourShardSchema('community', overrideEnv);
  if (!db) return;
  await db
    .prepare(
      `INSERT OR REPLACE INTO media_objects (
        object_key, original_name, content_type, size_bytes, scope, uploaded_by, storage_backend, public_url, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      meta.objectKey,
      meta.originalName,
      meta.contentType,
      meta.sizeBytes,
      meta.scope,
      meta.uploadedBy,
      meta.storageBackend,
      meta.publicUrl,
      meta.createdAt
    )
    .run();
}

export async function listManagedUsersPersistent(
  overrideEnv?: VzTourCloudflareEnv
): Promise<{ items: ManagedUser[]; storage: 'd1' | 'preview-memory' }> {
  const { db } = await ensureTourShardSchema('ops', overrideEnv);
  if (!db) {
    return { items: getStore().users, storage: 'preview-memory' };
  }

  const res = await db
    .prepare('SELECT * FROM rbac_users ORDER BY created_at DESC')
    .all<UserRow>();
  const rows = res.results ?? [];

  if (rows.length === 0) {
    for (const u of SEED_USERS) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO rbac_users (
            id, auth0_sub, name, email, handle, role, status,
            articles_count, map_contributions_count, sso_provider, last_active_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          u.id,
          u.auth0Sub ?? null,
          u.name,
          u.email,
          u.handle,
          u.role,
          u.status,
          u.articlesCount,
          u.mapContributionsCount,
          u.ssoProvider,
          u.lastActiveAt
        )
        .run();
    }
    return { items: [...SEED_USERS], storage: 'd1' };
  }

  return { items: rows.map(mapUserRow), storage: 'd1' };
}

export async function findOrProvisionSsoUserPersistent(
  params: { sub: string; email?: string; name?: string },
  overrideEnv?: VzTourCloudflareEnv
): Promise<ManagedUser> {
  const normalizedEmail = (params.email || `${params.sub.replace(/[^a-z0-9]/gi, '')}@accounts.vz.gay`)
    .trim()
    .toLowerCase();
  const displayName = (params.name || normalizedEmail.split('@')[0] || 'Pengguna VZ').trim().slice(0, 80);
  const handle = `@${normalizedEmail.split('@')[0].replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'vztour'}`;
  const nowIso = new Date().toISOString();

  const { db } = await ensureTourShardSchema('ops', overrideEnv);
  if (db) {
    // Ensure seed accounts exist so admin role lookup works consistently
    await listManagedUsersPersistent(overrideEnv);

    const existing = await db
      .prepare('SELECT * FROM rbac_users WHERE auth0_sub = ? OR LOWER(email) = ? LIMIT 1')
      .bind(params.sub, normalizedEmail)
      .first<UserRow>();

    if (existing) {
      await db
        .prepare('UPDATE rbac_users SET auth0_sub = ?, last_active_at = ? WHERE id = ?')
        .bind(params.sub, nowIso, existing.id)
        .run();
      return { ...mapUserRow(existing), auth0Sub: params.sub, lastActiveAt: nowIso };
    }

    const newUser: ManagedUser = {
      id: `usr-${Date.now()}`,
      auth0Sub: params.sub,
      name: displayName,
      email: normalizedEmail,
      handle,
      role: 'contributor',
      status: 'active',
      articlesCount: 0,
      mapContributionsCount: 0,
      ssoProvider: 'vz-sso',
      lastActiveAt: nowIso,
    };

    await db
      .prepare(
        `INSERT INTO rbac_users (
          id, auth0_sub, name, email, handle, role, status,
          articles_count, map_contributions_count, sso_provider, last_active_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        newUser.id,
        newUser.auth0Sub ?? null,
        newUser.name,
        newUser.email,
        newUser.handle,
        newUser.role,
        newUser.status,
        0,
        0,
        newUser.ssoProvider,
        newUser.lastActiveAt
      )
      .run();
    return newUser;
  }

  const store = getStore();
  const found = store.users.find(
    (u) => u.auth0Sub === params.sub || u.email.toLowerCase() === normalizedEmail
  );
  if (found) {
    found.auth0Sub = params.sub;
    found.lastActiveAt = nowIso;
    return found;
  }

  const created: ManagedUser = {
    id: `usr-${Date.now()}`,
    auth0Sub: params.sub,
    name: displayName,
    email: normalizedEmail,
    handle,
    role: 'contributor',
    status: 'active',
    articlesCount: 0,
    mapContributionsCount: 0,
    ssoProvider: 'vz-sso',
    lastActiveAt: nowIso,
  };
  store.users.unshift(created);
  return created;
}

export async function createManagedUserPersistent(
  user: ManagedUser,
  overrideEnv?: VzTourCloudflareEnv
): Promise<'d1' | 'preview-memory'> {
  const { db } = await ensureTourShardSchema('ops', overrideEnv);
  if (db) {
    await db
      .prepare(
        `INSERT INTO rbac_users (
          id, auth0_sub, name, email, handle, role, status,
          articles_count, map_contributions_count, sso_provider, last_active_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        user.id,
        user.auth0Sub ?? null,
        user.name,
        user.email,
        user.handle,
        user.role,
        user.status,
        user.articlesCount,
        user.mapContributionsCount,
        user.ssoProvider,
        user.lastActiveAt
      )
      .run();
    return 'd1';
  }

  getStore().users.unshift(user);
  return 'preview-memory';
}

export async function updateManagedUserPersistent(
  userId: string,
  updates: { role?: UserRole; status?: ManagedUser['status'] },
  overrideEnv?: VzTourCloudflareEnv
): Promise<ManagedUser | null> {
  const { db } = await ensureTourShardSchema('ops', overrideEnv);
  const nowIso = new Date().toISOString();

  if (db) {
    const existing = await db
      .prepare('SELECT * FROM rbac_users WHERE id = ? LIMIT 1')
      .bind(userId)
      .first<UserRow>();
    if (!existing) return null;

    const nextRole = updates.role ?? existing.role;
    const nextStatus = updates.status ?? existing.status;

    await db
      .prepare('UPDATE rbac_users SET role = ?, status = ?, last_active_at = ? WHERE id = ?')
      .bind(nextRole, nextStatus, nowIso, userId)
      .run();

    return {
      ...mapUserRow(existing),
      role: nextRole,
      status: nextStatus,
      lastActiveAt: nowIso,
    };
  }

  const store = getStore();
  const target = store.users.find((u) => u.id === userId);
  if (!target) return null;
  if (updates.role) target.role = updates.role;
  if (updates.status) target.status = updates.status;
  target.lastActiveAt = nowIso;
  return target;
}

export async function getClaimedAdminHashPersistent(
  overrideEnv?: VzTourCloudflareEnv
): Promise<string | null> {
  const { db } = await ensureTourShardSchema('ops', overrideEnv);
  if (db) {
    const row = await db
      .prepare('SELECT passcode_hash FROM admin_bootstrap_state WHERE id = ? LIMIT 1')
      .bind('primary')
      .first<{ passcode_hash: string }>();
    return row?.passcode_hash ?? null;
  }
  return getStore().claimedAdminHash;
}

export async function saveClaimedAdminHashPersistent(
  hash: string,
  email: string,
  overrideEnv?: VzTourCloudflareEnv
): Promise<boolean> {
  const { db } = await ensureTourShardSchema('ops', overrideEnv);
  if (db) {
    const existing = await db
      .prepare('SELECT id FROM admin_bootstrap_state WHERE id = ? LIMIT 1')
      .bind('primary')
      .first<{ id: string }>();
    if (existing) return false;
    await db
      .prepare(
        'INSERT INTO admin_bootstrap_state (id, passcode_hash, claimed_by_email, claimed_at) VALUES (?, ?, ?, ?)'
      )
      .bind('primary', hash, email, new Date().toISOString())
      .run();
    return true;
  }

  const store = getStore();
  if (store.claimedAdminHash) return false;
  store.claimedAdminHash = hash;
  return true;
}

export async function recordAnalyticsEventPersistent(
  type: AnalyticsEventType,
  label: string,
  path: string,
  actorRole: UserRole | 'guest' = 'guest',
  meta?: Record<string, string | number>,
  overrideEnv?: VzTourCloudflareEnv
): Promise<AnalyticsEvent> {
  const event = recordAnalyticsEvent(type, label, path, actorRole, meta);
  const { db } = await ensureTourShardSchema('ops', overrideEnv);
  if (db) {
    try {
      await db
        .prepare(
          `INSERT INTO analytics_events (id, type, label, path, actor_role, meta_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          event.id,
          event.type,
          event.label,
          event.path,
          event.actorRole,
          meta ? JSON.stringify(meta) : null,
          event.timestamp
        )
        .run();
    } catch {
      // Keep non-blocking analytics resilience
    }
  }
  return event;
}

export async function getAnalyticsSnapshotPersistent(
  overrideEnv?: VzTourCloudflareEnv
): Promise<AnalyticsSnapshot> {
  const base = getAnalyticsSnapshot();
  const { db } = await ensureTourShardSchema('ops', overrideEnv);
  if (!db) return base;

  try {
    const recentRes = await db
      .prepare('SELECT * FROM analytics_events ORDER BY created_at DESC LIMIT 15')
      .all<AnalyticsRow>();
    const countsRes = await db
      .prepare('SELECT type, COUNT(*) as cnt FROM analytics_events GROUP BY type')
      .all<{ type: AnalyticsEventType; cnt: number }>();

    const counts = new Map<string, number>();
    for (const r of countsRes.results ?? []) {
      counts.set(r.type, Number(r.cnt) || 0);
    }

    const recentEvents: AnalyticsEvent[] = (recentRes.results ?? []).map((r) => ({
      id: r.id,
      type: r.type,
      label: r.label,
      path: r.path,
      actorRole: r.actor_role,
      timestamp: r.created_at,
      meta: r.meta_json ? (JSON.parse(r.meta_json) as Record<string, string | number>) : undefined,
    }));

    return {
      ...base,
      totalViews: base.totalViews + (counts.get('page_view') ?? 0) + (counts.get('article_read') ?? 0),
      ticketRedirects: base.ticketRedirects + (counts.get('ticket_redirect') ?? 0),
      mapContributions:
        base.mapContributions + (counts.get('map_pin_add') ?? 0) + (counts.get('osm_upstream_push') ?? 0),
      osmUpstreamSynced: base.osmUpstreamSynced + (counts.get('osm_upstream_push') ?? 0),
      apiRequests: base.apiRequests + (counts.get('api_request') ?? 0),
      recentEvents: recentEvents.length > 0 ? recentEvents : base.recentEvents,
    };
  } catch {
    return base;
  }
}

/**
 * Verifies the caller's Bearer token from either:
 *  1. Server-signed RBAC session token (HMAC-SHA256)
 *  2. Auth0 SSO token issued by accounts.vz.gay (RS256 JWKS or /userinfo)
 * Resolves the authoritative role from DB_TOUR_OPS (never trusting client claims).
 */
export async function verifyRequestActor(
  authorizationHeader: string | null,
  overrideEnv?: VzTourCloudflareEnv
): Promise<VerifiedActor | null> {
  if (!authorizationHeader?.startsWith('Bearer ')) return null;
  const rawToken = authorizationHeader.slice(7).trim();
  if (!rawToken) return null;

  // 1. Check local HMAC-SHA256 server session token first
  const localSession = verifySessionToken(rawToken);
  if (localSession) {
    return {
      id: localSession.sub,
      sub: localSession.sub,
      email: localSession.email,
      name: localSession.name,
      role: localSession.role,
      authMethod: 'local_hmac',
    };
  }

  // 2. Check Auth0 SSO Bearer token (accounts.vz.gay)
  const auth0Session = await verifyAuth0BearerToken(authorizationHeader);
  if (!auth0Session) return null;

  const user = await findOrProvisionSsoUserPersistent(
    {
      sub: auth0Session.sub,
      email: auth0Session.email,
      name: auth0Session.name,
    },
    overrideEnv
  );

  if (user.status === 'suspended') return null;

  return {
    id: user.id,
    sub: auth0Session.sub,
    email: user.email,
    name: user.name,
    role: user.role,
    authMethod: auth0Session.verificationMethod,
  };
}
