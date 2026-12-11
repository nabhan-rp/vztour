import {
  assertReadOnlyUserSelectSql,
  buildUserIdentityCandidates,
  getOidcSession,
  verifyVzAccountsBearerToken,
  type UserIdentityInput,
} from './vz-oidc';
import {
  ensureTourShardSchema,
  resolveTourD1,
  type D1DatabaseLike,
  type VzTourCloudflareEnv,
} from './d1-router';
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
  UserTourSummaryPayload,
} from './types';

export interface VerifiedActor {
  id: string;
  sub: string;
  legacyAuth0Sub?: string;
  email: string;
  vzMail?: string;
  name: string;
  role: UserRole;
  authMethod: 'local_hmac' | 'vzaccounts_jwks' | 'vzaccounts_binding' | 'vzaccounts_userinfo' | 'vzaccounts_cookie';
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
  vz_sub?: string | null;
  legacy_auth0_sub?: string | null;
  auth0_sub: string | null;
  vz_mail?: string | null;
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
    vzSub: row.vz_sub ?? undefined,
    legacyAuth0Sub: row.legacy_auth0_sub ?? row.auth0_sub ?? undefined,
    auth0Sub: row.auth0_sub ?? undefined,
    vzMail: row.vz_mail ?? undefined,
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
  params: {
    sub: string;
    legacyAuth0Sub?: string;
    email?: string;
    vzMail?: string;
    name?: string;
  },
  overrideEnv?: VzTourCloudflareEnv
): Promise<ManagedUser> {
  const candidates = buildUserIdentityCandidates({
    vzSub: params.sub,
    legacyAuth0Sub: params.legacyAuth0Sub,
    primaryEmail: params.email,
    vzMail: params.vzMail,
  });

  const normalizedEmail = (
    candidates.primaryEmail ||
    candidates.vzMail ||
    `${params.sub.replace(/[^a-z0-9]/gi, '')}@accounts.vz.gay`
  )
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
      .prepare(
        `SELECT * FROM rbac_users
         WHERE vz_sub = ?
            OR (? IS NOT NULL AND (legacy_auth0_sub = ? OR auth0_sub = ?))
            OR auth0_sub = ?
            OR LOWER(email) = ?
            OR (? IS NOT NULL AND (LOWER(vz_mail) = ? OR LOWER(email) = ?))
         LIMIT 1`
      )
      .bind(
        params.sub,
        candidates.legacyAuth0Sub,
        candidates.legacyAuth0Sub,
        candidates.legacyAuth0Sub,
        params.sub,
        normalizedEmail,
        candidates.vzMail,
        candidates.vzMail,
        candidates.vzMail
      )
      .first<UserRow>();

    if (existing) {
      const preservedLegacy =
        existing.legacy_auth0_sub ?? existing.auth0_sub ?? candidates.legacyAuth0Sub ?? null;
      const resolvedVzMail = candidates.vzMail ?? existing.vz_mail ?? null;
      await db
        .prepare(
          `UPDATE rbac_users
           SET vz_sub = ?, legacy_auth0_sub = COALESCE(legacy_auth0_sub, ?), vz_mail = COALESCE(?, vz_mail),
               sso_provider = 'vz-accounts', last_active_at = ?
           WHERE id = ?`
        )
        .bind(params.sub, preservedLegacy, resolvedVzMail, nowIso, existing.id)
        .run();
      return {
        ...mapUserRow(existing),
        vzSub: params.sub,
        legacyAuth0Sub: preservedLegacy ?? undefined,
        vzMail: resolvedVzMail ?? undefined,
        ssoProvider: 'vz-accounts',
        lastActiveAt: nowIso,
      };
    }

    const newUser: ManagedUser = {
      id: `usr-${Date.now()}`,
      vzSub: params.sub,
      legacyAuth0Sub: candidates.legacyAuth0Sub ?? undefined,
      vzMail: candidates.vzMail ?? undefined,
      name: displayName,
      email: normalizedEmail,
      handle,
      role: 'contributor',
      status: 'active',
      articlesCount: 0,
      mapContributionsCount: 0,
      ssoProvider: 'vz-accounts',
      lastActiveAt: nowIso,
    };

    await db
      .prepare(
        `INSERT INTO rbac_users (
          id, vz_sub, legacy_auth0_sub, auth0_sub, vz_mail, name, email, handle, role, status,
          articles_count, map_contributions_count, sso_provider, last_active_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        newUser.id,
        newUser.vzSub ?? null,
        newUser.legacyAuth0Sub ?? null,
        newUser.legacyAuth0Sub ?? null,
        newUser.vzMail ?? null,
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
  const found = store.users.find((u) => {
    const uEmail = u.email.toLowerCase();
    const uVzMail = u.vzMail?.toLowerCase();
    return (
      u.vzSub === params.sub ||
      u.auth0Sub === params.sub ||
      (candidates.legacyAuth0Sub &&
        (u.legacyAuth0Sub === candidates.legacyAuth0Sub || u.auth0Sub === candidates.legacyAuth0Sub)) ||
      uEmail === normalizedEmail ||
      (candidates.vzMail && (uVzMail === candidates.vzMail || uEmail === candidates.vzMail))
    );
  });
  if (found) {
    found.vzSub = params.sub;
    if (candidates.legacyAuth0Sub && !found.legacyAuth0Sub) {
      found.legacyAuth0Sub = candidates.legacyAuth0Sub;
    }
    if (candidates.vzMail) found.vzMail = candidates.vzMail;
    found.ssoProvider = 'vz-accounts';
    found.lastActiveAt = nowIso;
    return found;
  }

  const created: ManagedUser = {
    id: `usr-${Date.now()}`,
    vzSub: params.sub,
    legacyAuth0Sub: candidates.legacyAuth0Sub ?? undefined,
    vzMail: candidates.vzMail ?? undefined,
    name: displayName,
    email: normalizedEmail,
    handle,
    role: 'contributor',
    status: 'active',
    articlesCount: 0,
    mapContributionsCount: 0,
    ssoProvider: 'vz-accounts',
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
 * Verifies the caller from either:
 *  1. Server-signed RBAC session token (HMAC-SHA256 Bearer)
 *  2. Akun VZ OIDC token (accounts.vz.gay JWKS ES256/RS256, Service Binding VZACCOUNTS, or /oauth/userinfo)
 *  3. HttpOnly OIDC session cookie established via /auth/callback
 * Resolves the authoritative role via dual-identity lookup in DB_TOUR_OPS.
 */
export async function verifyRequestActor(
  authorizationHeader: string | null,
  overrideEnv?: VzTourCloudflareEnv,
  oidcSessionId?: string
): Promise<VerifiedActor | null> {
  if (authorizationHeader?.startsWith('Bearer ')) {
    const rawToken = authorizationHeader.slice(7).trim();
    if (rawToken) {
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

      // 2. Check Akun VZ OIDC Bearer token (JWKS / VZACCOUNTS binding / userinfo)
      const vzIdentity = await verifyVzAccountsBearerToken(authorizationHeader, overrideEnv);
      if (vzIdentity) {
        const user = await findOrProvisionSsoUserPersistent(
          {
            sub: vzIdentity.sub,
            legacyAuth0Sub: vzIdentity.legacyAuth0Sub,
            email: vzIdentity.email,
            vzMail: vzIdentity.vzMail,
            name: vzIdentity.name,
          },
          overrideEnv
        );
        if (user.status === 'suspended') return null;

        return {
          id: user.id,
          sub: vzIdentity.sub,
          legacyAuth0Sub: user.legacyAuth0Sub,
          email: user.email,
          vzMail: user.vzMail,
          name: user.name,
          role: user.role,
          authMethod: vzIdentity.verificationMethod,
        };
      }
    }
  }

  // 3. Check HttpOnly OIDC session cookie if present
  if (oidcSessionId) {
    const session = getOidcSession(oidcSessionId);
    if (session) {
      const user = await findOrProvisionSsoUserPersistent(
        {
          sub: session.identity.sub,
          legacyAuth0Sub: session.identity.legacyAuth0Sub,
          email: session.identity.email,
          vzMail: session.identity.vzMail,
          name: session.identity.name,
        },
        overrideEnv
      );
      if (user.status === 'suspended') return null;
      return {
        id: user.id,
        sub: session.identity.sub,
        legacyAuth0Sub: user.legacyAuth0Sub,
        email: user.email,
        vzMail: user.vzMail,
        name: user.name,
        role: user.role,
        authMethod: 'vzaccounts_cookie',
      };
    }
  }

  return null;
}

async function runReadOnlyCountQuery(
  db: D1DatabaseLike | null,
  sql: string,
  params: unknown[]
): Promise<{ count: number; lastAt: string | null }> {
  if (!db || params.length === 0) return { count: 0, lastAt: null };
  assertReadOnlyUserSelectSql(sql);
  try {
    const row = await db
      .prepare(sql)
      .bind(...params)
      .first<{ cnt?: number | string | null; last_at?: string | null }>();
    return {
      count: Number(row?.cnt ?? 0) || 0,
      lastAt: typeof row?.last_at === 'string' && row.last_at.trim() ? row.last_at : null,
    };
  } catch {
    return { count: 0, lastAt: null };
  }
}

function buildPlaceholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

function pickLatestIso(dates: Array<string | null | undefined>): string | null {
  let latestMs = -1;
  let latestIso: string | null = null;
  for (const d of dates) {
    if (!d) continue;
    const ms = Date.parse(d);
    if (!Number.isNaN(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = new Date(ms).toISOString();
    }
  }
  return latestIso;
}

/**
 * STRICTLY READ-ONLY user summary query for internal RPC (`GET /internal/v1/user-summary`).
 * Uses dual-identity candidates (vzSub, legacyAuth0Sub, primaryEmail, vzMail) across
 * DB_TOUR_CATALOG and DB_TOUR_COMMUNITY with parameterized SELECT WHERE clauses only (zero writes/DDL).
 */
export async function getUserTourSummaryReadOnly(
  identity: UserIdentityInput,
  overrideEnv?: VzTourCloudflareEnv
): Promise<UserTourSummaryPayload> {
  const candidates = buildUserIdentityCandidates(identity);

  if (candidates.allCandidates.length === 0) {
    return {
      ok: true,
      serviceId: 'vztour',
      status: 'active',
      hasActivity: false,
      headline: '0 rencana perjalanan & 0 tempat tersimpan',
      summaryId: '0 rencana perjalanan & 0 tempat tersimpan',
      summaryEn: '0 itineraries & 0 saved destinations',
      itemCount: 0,
      lastActivityAt: null,
      highlights: [
        {
          label: 'Rencana perjalanan',
          labelId: 'Rencana perjalanan',
          labelEn: 'Itineraries',
          value: '0',
        },
        {
          label: 'Destinasi tersimpan',
          labelId: 'Destinasi tersimpan',
          labelEn: 'Saved destinations',
          value: '0',
        },
      ],
    };
  }

  const catalogDb = resolveTourD1('catalog', overrideEnv).db;
  const communityDb = resolveTourD1('community', overrideEnv).db;

  const allPh = buildPlaceholders(candidates.allCandidates.length);
  const subPh =
    candidates.subCandidates.length > 0 ? buildPlaceholders(candidates.subCandidates.length) : null;
  const emailPh =
    candidates.emailCandidates.length > 0
      ? buildPlaceholders(candidates.emailCandidates.length)
      : null;

  const buildOwnerWhere = (): { clause: string; params: string[] } => {
    const parts: string[] = [];
    const params: string[] = [];
    if (subPh) {
      parts.push(`owner_sub IN (${subPh})`, `legacy_auth0_sub IN (${subPh})`);
      params.push(...candidates.subCandidates, ...candidates.subCandidates);
    }
    if (emailPh) {
      parts.push(`LOWER(owner_email) IN (${emailPh})`, `LOWER(owner_vz_mail) IN (${emailPh})`);
      params.push(...candidates.emailCandidates, ...candidates.emailCandidates);
    }
    return { clause: parts.join(' OR '), params };
  };

  const ownerFilter = buildOwnerWhere();

  const [itinerariesRes, savedDestRes, bookingsRes, rssBookmarksRes, ugcArticlesRes, osmPinsRes] =
    await Promise.all([
      runReadOnlyCountQuery(
        catalogDb,
        `SELECT COUNT(*) AS cnt, MAX(updated_at) AS last_at FROM travel_itineraries WHERE ${ownerFilter.clause}`,
        ownerFilter.params
      ),
      runReadOnlyCountQuery(
        catalogDb,
        `SELECT COUNT(*) AS cnt, MAX(saved_at) AS last_at FROM saved_destinations WHERE ${ownerFilter.clause}`,
        ownerFilter.params
      ),
      runReadOnlyCountQuery(
        catalogDb,
        `SELECT COUNT(*) AS cnt, MAX(booked_at) AS last_at FROM travel_bookings WHERE ${ownerFilter.clause}`,
        ownerFilter.params
      ),
      runReadOnlyCountQuery(
        catalogDb,
        `SELECT COUNT(*) AS cnt, MAX(saved_at) AS last_at FROM saved_rss_bookmarks WHERE LOWER(actor_key) IN (${allPh}) OR actor_key IN (${allPh})`,
        [...candidates.allCandidates.map((c) => c.toLowerCase()), ...candidates.allCandidates]
      ),
      runReadOnlyCountQuery(
        communityDb,
        `SELECT COUNT(*) AS cnt, MAX(published_at) AS last_at FROM tour_articles WHERE actor_sub IN (${allPh}) OR LOWER(actor_sub) IN (${allPh})`,
        [...candidates.allCandidates, ...candidates.allCandidates.map((c) => c.toLowerCase())]
      ),
      runReadOnlyCountQuery(
        communityDb,
        `SELECT COUNT(*) AS cnt, MAX(created_at) AS last_at FROM osm_contributions WHERE actor_sub IN (${allPh}) OR LOWER(actor_sub) IN (${allPh})`,
        [...candidates.allCandidates, ...candidates.allCandidates.map((c) => c.toLowerCase())]
      ),
    ]);

  // Fallback preview-memory read-only aggregation when D1 bindings are not attached locally
  let memoryArticlesCount = 0;
  let memoryOsmCount = 0;
  let memoryLastAt: string | null = null;
  if (!catalogDb && !communityDb) {
    const store = getStore();
    const candidateLowerSet = new Set(candidates.allCandidates.map((c) => c.toLowerCase()));
    const matchedUser = store.users.find(
      (u) =>
        (u.vzSub && candidateLowerSet.has(u.vzSub.toLowerCase())) ||
        (u.legacyAuth0Sub && candidateLowerSet.has(u.legacyAuth0Sub.toLowerCase())) ||
        (u.auth0Sub && candidateLowerSet.has(u.auth0Sub.toLowerCase())) ||
        candidateLowerSet.has(u.email.toLowerCase()) ||
        (u.vzMail && candidateLowerSet.has(u.vzMail.toLowerCase()))
    );
    if (matchedUser) {
      memoryArticlesCount = matchedUser.articlesCount;
      memoryOsmCount = matchedUser.mapContributionsCount;
      memoryLastAt = matchedUser.lastActiveAt;
    }
  }

  const itineraryCount = itinerariesRes.count + ugcArticlesRes.count + memoryArticlesCount;
  const savedDestinationCount =
    savedDestRes.count + rssBookmarksRes.count + osmPinsRes.count + memoryOsmCount;
  const bookingCount = bookingsRes.count;
  const itemCount = itineraryCount + savedDestinationCount + bookingCount;

  const lastActivityAt = pickLatestIso([
    itinerariesRes.lastAt,
    savedDestRes.lastAt,
    bookingsRes.lastAt,
    rssBookmarksRes.lastAt,
    ugcArticlesRes.lastAt,
    osmPinsRes.lastAt,
    memoryLastAt,
  ]);

  const headline =
    bookingCount > 0
      ? `${itineraryCount} rencana perjalanan, ${savedDestinationCount} tempat tersimpan & ${bookingCount} pemesanan`
      : `${itineraryCount} rencana perjalanan & ${savedDestinationCount} tempat tersimpan`;
  const summaryEn =
    bookingCount > 0
      ? `${itineraryCount} itineraries, ${savedDestinationCount} saved places & ${bookingCount} bookings`
      : `${itineraryCount} itineraries & ${savedDestinationCount} saved destinations`;

  const highlights: UserTourSummaryPayload['highlights'] = [
    {
      label: 'Rencana perjalanan',
      labelId: 'Rencana perjalanan',
      labelEn: 'Itineraries',
      value: String(itineraryCount),
    },
    {
      label: 'Destinasi tersimpan',
      labelId: 'Destinasi tersimpan',
      labelEn: 'Saved destinations',
      value: String(savedDestinationCount),
    },
  ];
  if (bookingCount > 0) {
    highlights.push({
      label: 'Pemesanan perjalanan',
      labelId: 'Pemesanan perjalanan',
      labelEn: 'Travel bookings',
      value: String(bookingCount),
    });
  }

  return {
    ok: true,
    serviceId: 'vztour',
    status: 'active',
    hasActivity: itemCount > 0,
    headline,
    summaryId: headline,
    summaryEn,
    itemCount,
    lastActivityAt,
    highlights,
  };
}
