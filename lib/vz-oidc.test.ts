import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import type { D1DatabaseLike, ServiceBindingLike, VzTourCloudflareEnv } from './d1-router';
import { getUserTourSummaryReadOnly } from './tour-repository';
import {
  assertReadOnlyUserSelectSql,
  buildUserIdentityCandidates,
  buildVzAccountsAuthorizeUrl,
  computePkceChallengeS256,
  consumeOidcAuthState,
  createOidcAuthState,
  forwardEcosystemServiceRequest,
  generatePkcePair,
  verifyInternalRpcSecret,
  verifyVzAccountsBearerToken,
  verifyVzJwtWithKeys,
} from './vz-oidc';

function b64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

test('PKCE S256 pair computes matching code_challenge and builds accounts.vz.gay authorize URL', () => {
  const pair = generatePkcePair();
  assert.equal(pair.method, 'S256');
  assert.ok(pair.codeVerifier.length >= 43);
  assert.equal(pair.codeChallenge, computePkceChallengeS256(pair.codeVerifier));

  const authUrl = buildVzAccountsAuthorizeUrl({
    state: 'state_123',
    codeChallenge: pair.codeChallenge,
    oidcNonce: 'nonce_456',
    redirectUri: 'https://tour.vz.gay/auth/callback',
  });
  const parsed = new URL(authUrl);
  assert.equal(parsed.origin, 'https://accounts.vz.gay');
  assert.equal(parsed.pathname, '/oauth/authorize');
  assert.equal(parsed.searchParams.get('response_type'), 'code');
  assert.equal(parsed.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(parsed.searchParams.get('code_challenge'), pair.codeChallenge);
  assert.equal(parsed.searchParams.get('redirect_uri'), 'https://tour.vz.gay/auth/callback');
});

test('Browser-bound OIDC state is single-use and rejects mismatched nonce or replay', () => {
  const created = createOidcAuthState('https://tour.vz.gay/auth/callback');
  // Wrong nonce fails and burns state
  const created2 = createOidcAuthState('https://tour.vz.gay/auth/callback');
  assert.equal(consumeOidcAuthState(created2.state, 'wrong-nonce'), null);
  assert.equal(consumeOidcAuthState(created2.state, created2.cookieNonce), null);

  // Correct nonce succeeds once, replay fails
  const ok = consumeOidcAuthState(created.state, created.cookieNonce);
  assert.ok(ok);
  assert.equal(ok.codeVerifier, created.codeVerifier);
  assert.equal(consumeOidcAuthState(created.state, created.cookieNonce), null);
});

test('JWKS verification supports ES256 (accounts.vz.gay P-256) and RS256 including VZACCOUNTS Service Binding', async () => {
  // 1. ES256 (ECDSA P-256 — used by accounts.vz.gay)
  const ecPair = await crypto.webcrypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const ecPublicJwk = await crypto.webcrypto.subtle.exportKey('jwk', ecPair.publicKey);
  const nowSec = Math.floor(Date.now() / 1000);

  const ecHeader = b64url(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: 'vzaccounts-es256-test' }));
  const ecPayload = b64url(
    JSON.stringify({
      iss: 'https://accounts.vz.gay',
      sub: 'vz_usr_001',
      legacy_auth0_sub: 'auth0|legacy_001',
      email: 'traveler@example.com',
      vz_mail: 'traveler@vz.gay',
      name: 'Nadia Jelajah',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const ecSigningInput = `${ecHeader}.${ecPayload}`;
  const ecSig = await crypto.webcrypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    ecPair.privateKey,
    new TextEncoder().encode(ecSigningInput)
  );
  const ecJwt = `${ecSigningInput}.${b64url(Buffer.from(ecSig))}`;

  const verifiedEc = await verifyVzJwtWithKeys(
    ecJwt,
    [{ ...ecPublicJwk, kid: 'vzaccounts-es256-test', alg: 'ES256', use: 'sig' }],
    'https://accounts.vz.gay'
  );
  assert.ok(verifiedEc);
  assert.equal(verifiedEc.sub, 'vz_usr_001');
  assert.equal(verifiedEc.legacyAuth0Sub, 'auth0|legacy_001');
  assert.equal(verifiedEc.vzMail, 'traveler@vz.gay');

  // Verify through VZACCOUNTS Service Binding
  let fetchedJwksUrl = '';
  const mockVzAccounts: ServiceBindingLike = {
    async fetch(input) {
      fetchedJwksUrl = String(input);
      return new Response(
        JSON.stringify({ keys: [{ ...ecPublicJwk, kid: 'vzaccounts-es256-test', alg: 'ES256', use: 'sig' }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  };
  const verifiedViaBinding = await verifyVzAccountsBearerToken(`Bearer ${ecJwt}`, {
    VZACCOUNTS: mockVzAccounts,
    VZ_ACCOUNTS_ISSUER: 'https://accounts.vz.gay',
  });
  assert.ok(verifiedViaBinding);
  assert.equal(verifiedViaBinding.sub, 'vz_usr_001');
  assert.equal(verifiedViaBinding.verificationMethod, 'vzaccounts_binding');
  assert.ok(fetchedJwksUrl.includes('/.well-known/jwks.json'));

  // 2. RS256 compatibility check
  const rsaPair = await crypto.webcrypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );
  const rsaPublicJwk = await crypto.webcrypto.subtle.exportKey('jwk', rsaPair.publicKey);
  const rsaHeader = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'vzaccounts-rs256-test' }));
  const rsaPayload = b64url(
    JSON.stringify({
      iss: 'https://accounts.vz.gay',
      sub: 'vz_usr_rsa',
      email: 'rsa@vz.gay',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const rsaInput = `${rsaHeader}.${rsaPayload}`;
  const rsaSig = await crypto.webcrypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    rsaPair.privateKey,
    new TextEncoder().encode(rsaInput)
  );
  const rsaJwt = `${rsaInput}.${b64url(Buffer.from(rsaSig))}`;

  const verifiedRsa = await verifyVzJwtWithKeys(
    rsaJwt,
    [{ ...rsaPublicJwk, kid: 'vzaccounts-rs256-test', alg: 'RS256', use: 'sig' }],
    'https://accounts.vz.gay'
  );
  assert.ok(verifiedRsa);
  assert.equal(verifiedRsa.sub, 'vz_usr_rsa');
});

test('Constant-time internal secret verification and read-only SQL guard enforce strict security', () => {
  assert.equal(verifyInternalRpcSecret('super-secret-rpc-key-123', 'super-secret-rpc-key-123'), true);
  assert.equal(verifyInternalRpcSecret('super-secret-rpc-key-124', 'super-secret-rpc-key-123'), false);
  assert.equal(verifyInternalRpcSecret('short', 'super-secret-rpc-key-123'), false);
  assert.equal(verifyInternalRpcSecret('', 'super-secret-rpc-key-123'), false);
  assert.equal(verifyInternalRpcSecret('abc', ''), false);

  // Valid read-only parameterized SELECT
  assert.doesNotThrow(() =>
    assertReadOnlyUserSelectSql('SELECT COUNT(*) AS cnt FROM travel_itineraries WHERE owner_sub IN (?)')
  );

  // Mutating / DDL / multi-statement / unscoped SQL must throw
  assert.throws(() => assertReadOnlyUserSelectSql('DELETE FROM travel_itineraries WHERE id = ?'));
  assert.throws(() => assertReadOnlyUserSelectSql('UPDATE travel_itineraries SET title = ? WHERE id = ?'));
  assert.throws(() => assertReadOnlyUserSelectSql('INSERT INTO travel_itineraries VALUES (?)'));
  assert.throws(() => assertReadOnlyUserSelectSql('SELECT * FROM travel_itineraries'));
  assert.throws(() =>
    assertReadOnlyUserSelectSql('SELECT * FROM travel_itineraries WHERE id = ?; DROP TABLE travel_itineraries')
  );
});

test('Dual-identity candidate normalization and Service Binding forwarding preserve all headers', async () => {
  const candidates = buildUserIdentityCandidates({
    vzSub: 'vz_sub_99',
    legacyAuth0Sub: 'auth0|old_99',
    primaryEmail: 'User@Example.com',
    vzMail: 'user@vz.gay',
  });
  assert.deepEqual(candidates.subCandidates, ['vz_sub_99', 'auth0|old_99']);
  assert.deepEqual(candidates.emailCandidates, ['user@example.com', 'user@vz.gay']);

  let capturedHeaders: Headers | null = null;
  let capturedUrl = '';
  const mockCulture: ServiceBindingLike = {
    async fetch(input, init) {
      capturedUrl = String(input);
      capturedHeaders = new Headers(init?.headers);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  };

  const env: VzTourCloudflareEnv = {
    VZCULTURE_SERVICE: mockCulture,
    INTERNAL_RPC_SECRET: 'internal-secret-xyz',
  };

  const res = await forwardEcosystemServiceRequest({
    env,
    binding: 'VZCULTURE_SERVICE',
    path: '/internal/v1/user-summary',
    identity: {
      vzSub: 'vz_sub_99',
      legacyAuth0Sub: 'auth0|old_99',
      primaryEmail: 'User@Example.com',
      vzMail: 'user@vz.gay',
    },
  });
  assert.ok(res && res.ok);
  assert.equal(capturedUrl, 'https://internal.vz.gay/internal/v1/user-summary');
  assert.equal(capturedHeaders?.get('X-VZ-Internal-Secret'), 'internal-secret-xyz');
  assert.equal(capturedHeaders?.get('X-VZ-User-Sub'), 'vz_sub_99');
  assert.equal(capturedHeaders?.get('X-VZ-Legacy-Sub'), 'auth0|old_99');
  assert.equal(capturedHeaders?.get('X-VZ-User-Email'), 'user@example.com');
  assert.equal(capturedHeaders?.get('X-VZ-Mail'), 'user@vz.gay');
  assert.equal(capturedHeaders?.get('X-VZ-User-VzMail'), 'user@vz.gay');
});

test('getUserTourSummaryReadOnly runs strictly read-only SELECT queries with dual-identity lookup', async () => {
  const executedSql: string[] = [];
  let writeAttempted = false;

  const createReadOnlyMockD1 = (countsByTable: Record<string, { cnt: number; last_at: string | null }>): D1DatabaseLike => ({
    prepare(query: string) {
      executedSql.push(query);
      if (!/^SELECT\s+/i.test(query.trim())) {
        writeAttempted = true;
      }
      return {
        bind(...values: unknown[]) {
          return {
            async first<T>() {
              const hasLegacy = values.includes('auth0|legacy_traveler');
              const tableKey = Object.keys(countsByTable).find((t) => query.includes(t));
              if (hasLegacy && tableKey) {
                return countsByTable[tableKey] as T;
              }
              return { cnt: 0, last_at: null } as T;
            },
            async all<T>() {
              return { results: [] as T[] };
            },
            async run() {
              writeAttempted = true;
              return { success: false };
            },
          };
        },
        async first<T>() {
          return null as T;
        },
        async all<T>() {
          return { results: [] as T[] };
        },
        async run() {
          writeAttempted = true;
          return { success: false };
        },
      };
    },
    async exec() {
      writeAttempted = true;
      return {};
    },
  });

  const mockEnv: VzTourCloudflareEnv = {
    DB_TOUR_CATALOG: createReadOnlyMockD1({
      travel_itineraries: { cnt: 3, last_at: '2026-08-10T10:00:00.000Z' },
      saved_destinations: { cnt: 7, last_at: '2026-08-11T12:30:00.000Z' },
      saved_rss_bookmarks: { cnt: 2, last_at: '2026-08-09T09:00:00.000Z' },
      travel_bookings: { cnt: 1, last_at: '2026-08-12T08:15:00.000Z' },
    }),
    DB_TOUR_COMMUNITY: createReadOnlyMockD1({
      articles: { cnt: 1, last_at: '2026-08-08T07:00:00.000Z' },
      osm_contributions: { cnt: 0, last_at: null },
    }),
  };

  const summary = await getUserTourSummaryReadOnly(
    {
      vzSub: 'vz_new_007',
      legacyAuth0Sub: 'auth0|legacy_traveler',
      primaryEmail: 'legacy@example.com',
      vzMail: 'legacy@vz.gay',
    },
    mockEnv
  );

  assert.equal(writeAttempted, false, 'Internal summary endpoint must NEVER write or run DDL');
  assert.ok(executedSql.length >= 4);
  for (const sql of executedSql) {
    assert.doesNotThrow(() => assertReadOnlyUserSelectSql(sql));
  }

  assert.equal(summary.serviceId, 'vztour');
  assert.equal(summary.status, 'active');
  assert.equal(summary.itemCount, 14); // 4 itineraries (3+1) + 9 saved (7+2) + 1 booking
  assert.equal(summary.headline, '4 rencana perjalanan, 9 tempat tersimpan & 1 pemesanan');
  assert.equal(summary.lastActivityAt, '2026-08-12T08:15:00.000Z');
  assert.equal(summary.highlights[0].label, 'Rencana perjalanan');
  assert.equal(summary.highlights[0].value, '4');
  assert.equal(summary.highlights[1].label, 'Destinasi tersimpan');
  assert.equal(summary.highlights[1].value, '9');
  assert.equal(summary.highlights[2].label, 'Pemesanan perjalanan');
  assert.equal(summary.highlights[2].value, '1');
});
