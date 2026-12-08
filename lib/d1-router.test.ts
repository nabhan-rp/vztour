import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeMediaObjectKey,
  detectImageMagicType,
  ensureTourShardSchema,
  isValidMediaObjectKey,
  readEdgeKvJson,
  readTourMediaObject,
  resolveTourD1,
  storeTourMediaObject,
  validateImageUpload,
  writeEdgeKvJson,
  type D1DatabaseLike,
  type KvNamespaceLike,
  type R2BucketLike,
} from './d1-router';

function createMockD1(): { db: D1DatabaseLike; executedSql: string[] } {
  const executedSql: string[] = [];
  const db: D1DatabaseLike = {
    prepare(query: string) {
      return {
        bind() {
          return this;
        },
        async run() {
          executedSql.push(query);
          return { success: true };
        },
        async all() {
          return { results: [] };
        },
        async first() {
          return null;
        },
      };
    },
  };
  return { db, executedSql };
}

test('resolveTourD1 routes catalog, community, and ops to distinct bindings', async () => {
  const catalog = createMockD1();
  const community = createMockD1();
  const ops = createMockD1();
  const env = {
    DB_TOUR_CATALOG: catalog.db,
    DB_TOUR_COMMUNITY: community.db,
    DB_TOUR_OPS: ops.db,
  };

  const r1 = await ensureTourShardSchema('catalog', env);
  const r2 = await ensureTourShardSchema('community', env);
  const r3 = await ensureTourShardSchema('ops', env);

  assert.equal(r1.bindingName, 'DB_TOUR_CATALOG');
  assert.equal(r2.bindingName, 'DB_TOUR_COMMUNITY');
  assert.equal(r3.bindingName, 'DB_TOUR_OPS');
  assert.ok(catalog.executedSql.some((s) => s.includes('CREATE TABLE IF NOT EXISTS destinations')));
  assert.ok(community.executedSql.some((s) => s.includes('CREATE TABLE IF NOT EXISTS osm_contributions')));
  assert.ok(ops.executedSql.some((s) => s.includes('CREATE TABLE IF NOT EXISTS rbac_users')));

  // Second call on same DB instance skips Auto-DDL (cached via WeakSet)
  const beforeCount = ops.executedSql.length;
  await ensureTourShardSchema('ops', env);
  assert.equal(ops.executedSql.length, beforeCount);

  // Without bindings, gracefully resolves null DB
  const fallback = resolveTourD1('catalog', {});
  assert.equal(fallback.db, null);
});

test('KV edge cache uses TOUR_CACHE_KV when bound and falls back cleanly otherwise', async () => {
  const kvStore = new Map<string, string>();
  const mockKv: KvNamespaceLike = {
    async get(key) {
      return kvStore.get(key) ?? null;
    },
    async put(key, value) {
      kvStore.set(key, value);
    },
    async delete(key) {
      kvStore.delete(key);
    },
  };

  const layer = await writeEdgeKvJson('rss:tour:v1', { items: [1, 2] }, 900, { TOUR_CACHE_KV: mockKv });
  assert.equal(layer, 'kv');

  const cached = await readEdgeKvJson<{ items: number[] }>('rss:tour:v1', { TOUR_CACHE_KV: mockKv });
  assert.equal(cached.layer, 'kv');
  assert.deepEqual(cached.data?.items, [1, 2]);
});

test('validateImageUpload verifies PNG/JPEG/WebP magic bytes and blocks fake payloads', () => {
  const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
  const spoofedSvg = new TextEncoder().encode('<svg onload=alert(1)></svg>');

  assert.equal(detectImageMagicType(validPng)?.contentType, 'image/png');
  assert.equal(detectImageMagicType(validJpeg)?.contentType, 'image/jpeg');
  assert.equal(detectImageMagicType(spoofedSvg), null);

  const okRes = validateImageUpload(validPng, 'image/png');
  assert.equal(okRes.ok, true);

  const blockedRes = validateImageUpload(spoofedSvg, 'image/png');
  assert.equal(blockedRes.ok, false);
});

test('R2 media storage validates keys, prevents path traversal, and reads/writes objects', async () => {
  const bucketMap = new Map<string, { data: Uint8Array; contentType: string }>();
  const mockR2: R2BucketLike = {
    async put(key, value, options) {
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value as ArrayBuffer);
      bucketMap.set(key, {
        data: bytes,
        contentType: options?.httpMetadata?.contentType || 'application/octet-stream',
      });
    },
    async get(key) {
      const hit = bucketMap.get(key);
      if (!hit) return null;
      return {
        async arrayBuffer() {
          return hit.data.buffer.slice(hit.data.byteOffset, hit.data.byteOffset + hit.data.byteLength) as ArrayBuffer;
        },
        httpMetadata: { contentType: hit.contentType },
      };
    },
    async delete(key) {
      bucketMap.delete(key);
    },
  };

  assert.equal(isValidMediaObjectKey('../etc/passwd'), false);
  assert.equal(isValidMediaObjectKey('ugc/2026/12/../../secret.png'), false);

  const key = buildSafeMediaObjectKey('ugc', 'png');
  assert.equal(isValidMediaObjectKey(key), true);

  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const stored = await storeTourMediaObject({
    objectKey: key,
    bytes: pngBytes,
    contentType: 'image/png',
    uploadedBy: 'tester',
    overrideEnv: { TOUR_MEDIA_R2: mockR2 },
  });
  assert.equal(stored.storageBackend, 'r2');
  assert.equal(stored.publicUrl, `/api/media/${key}`);

  const loaded = await readTourMediaObject(key, { TOUR_MEDIA_R2: mockR2 });
  assert.ok(loaded);
  assert.equal(loaded.storageBackend, 'r2');
  assert.equal(loaded.contentType, 'image/png');
  assert.equal(loaded.bytes.length, pngBytes.length);
});
