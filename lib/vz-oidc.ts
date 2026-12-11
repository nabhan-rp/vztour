import crypto from 'node:crypto';
import type { ServiceBindingLike, VzTourCloudflareEnv } from './d1-router';

export const DEFAULT_VZ_ACCOUNTS_ISSUER = 'https://accounts.vz.gay';
export const DEFAULT_VZ_ACCOUNTS_CLIENT_ID = 'vztour';
export const DEFAULT_VZ_MYACCOUNT_URL = 'https://myaccount.vz.gay';
export const VZ_CLIENT_HEADER_NAME = 'x-requested-with';
export const VZ_CLIENT_HEADER_VALUE = 'VZ-Tour-Client';

export const OIDC_STATE_COOKIE_NAME = 'vztour_oidc_state_nonce';
export const OIDC_SESSION_COOKIE_NAME = 'vztour_oidc_session';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export interface PublicVzOidcConfig {
  issuer: string;
  clientId: string;
  myAccountUrl: string;
  scopes: string;
  enabled: boolean;
}

export interface VerifiedVzIdentity {
  sub: string;
  legacyAuth0Sub?: string;
  email?: string;
  vzMail?: string;
  name?: string;
  preferredUsername?: string;
  verificationMethod: 'vzaccounts_jwks' | 'vzaccounts_binding' | 'vzaccounts_userinfo';
  issuedAt: number;
  expiresAt: number;
}

export interface UserIdentityInput {
  vzSub?: string | null;
  legacyAuth0Sub?: string | null;
  primaryEmail?: string | null;
  vzMail?: string | null;
}

export interface NormalizedUserIdentityCandidates {
  vzSub: string | null;
  legacyAuth0Sub: string | null;
  primaryEmail: string | null;
  vzMail: string | null;
  subCandidates: string[];
  emailCandidates: string[];
  allCandidates: string[];
}

export interface PendingOidcStateEntry {
  nonceHash: string;
  codeVerifier: string;
  oidcNonce: string;
  redirectUri: string;
  expiresAt: number;
}

export interface OidcSessionRecord {
  accessToken: string;
  idToken?: string;
  identity: VerifiedVzIdentity;
  expiresAt: number;
}

interface JwkKey {
  kid?: string;
  kty?: string;
  crv?: string;
  x?: string;
  y?: string;
  n?: string;
  e?: string;
  alg?: string;
  use?: string;
}

interface CachedJwks {
  keys: JwkKey[];
  expiresAt: number;
}

interface RateWindow {
  count: number;
  resetAt: number;
}

const globalAuthStore = globalThis as typeof globalThis & {
  __vztourOidcPendingStates?: Map<string, PendingOidcStateEntry>;
  __vztourOidcSessions?: Map<string, OidcSessionRecord>;
  __vztourJwksCache?: Map<string, CachedJwks>;
  __vztourVerifiedTokenCache?: Map<string, VerifiedVzIdentity>;
  __vztourRateWindows?: Map<string, RateWindow>;
};

const pendingStates = (globalAuthStore.__vztourOidcPendingStates ??= new Map());
const oidcSessions = (globalAuthStore.__vztourOidcSessions ??= new Map());
const jwksCache = (globalAuthStore.__vztourJwksCache ??= new Map());
const verifiedTokenCache = (globalAuthStore.__vztourVerifiedTokenCache ??= new Map());
const ipRateWindows = (globalAuthStore.__vztourRateWindows ??= new Map());

export function getVzAccountsIssuer(overrideEnv?: VzTourCloudflareEnv): string {
  const raw =
    overrideEnv?.VZ_ACCOUNTS_ISSUER ||
    process.env['VZ_ACCOUNTS_ISSUER'] ||
    process.env['NEXT_PUBLIC_VZ_ACCOUNTS_ISSUER'] ||
    DEFAULT_VZ_ACCOUNTS_ISSUER;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(trimmed)) {
    return DEFAULT_VZ_ACCOUNTS_ISSUER;
  }
  return trimmed;
}

export function getVzAccountsClientId(overrideEnv?: VzTourCloudflareEnv): string {
  const raw =
    overrideEnv?.VZ_ACCOUNTS_CLIENT_ID ||
    process.env['VZ_ACCOUNTS_CLIENT_ID'] ||
    process.env['NEXT_PUBLIC_VZ_ACCOUNTS_CLIENT_ID'] ||
    DEFAULT_VZ_ACCOUNTS_CLIENT_ID;
  return raw.trim() || DEFAULT_VZ_ACCOUNTS_CLIENT_ID;
}

export function getVzAccountsClientSecret(overrideEnv?: VzTourCloudflareEnv): string {
  return (overrideEnv?.VZ_ACCOUNTS_CLIENT_SECRET || process.env['VZ_ACCOUNTS_CLIENT_SECRET'] || '').trim();
}

export function getVzMyAccountUrl(overrideEnv?: VzTourCloudflareEnv): string {
  const raw =
    overrideEnv?.VZ_MYACCOUNT_URL ||
    process.env['NEXT_PUBLIC_VZ_MYACCOUNT_URL'] ||
    process.env['VZ_MYACCOUNT_URL'] ||
    DEFAULT_VZ_MYACCOUNT_URL;
  return raw.trim().replace(/\/+$/, '') || DEFAULT_VZ_MYACCOUNT_URL;
}

export function getPublicVzOidcConfig(overrideEnv?: VzTourCloudflareEnv): PublicVzOidcConfig {
  const issuer = getVzAccountsIssuer(overrideEnv);
  const clientId = getVzAccountsClientId(overrideEnv);
  return {
    issuer,
    clientId,
    myAccountUrl: getVzMyAccountUrl(overrideEnv),
    scopes: 'openid profile email',
    enabled: Boolean(issuer && clientId),
  };
}

export function getAppUrl(overrideEnv?: VzTourCloudflareEnv): string {
  const raw = overrideEnv?.APP_URL || process.env['APP_URL'] || 'http://localhost:3000';
  return raw.trim().replace(/\/+$/, '');
}

export function getOidcRedirectUri(callbackPath = '/auth/callback', overrideEnv?: VzTourCloudflareEnv): string {
  return `${getAppUrl(overrideEnv)}${callbackPath}`;
}

export function getExpectedAppOrigin(overrideEnv?: VzTourCloudflareEnv): string {
  try {
    return new URL(getAppUrl(overrideEnv)).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

function sha256HexSync(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string; method: 'S256' } {
  const codeVerifier = toBase64Url(crypto.randomBytes(48));
  const digest = crypto.createHash('sha256').update(codeVerifier, 'utf8').digest();
  const codeChallenge = toBase64Url(digest);
  return { codeVerifier, codeChallenge, method: 'S256' };
}

export function computePkceChallengeS256(codeVerifier: string): string {
  const digest = crypto.createHash('sha256').update(codeVerifier, 'utf8').digest();
  return toBase64Url(digest);
}

export function createOidcAuthState(redirectUri: string): {
  state: string;
  cookieNonce: string;
  oidcNonce: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const cookieNonce = crypto.randomBytes(32).toString('hex');
  const oidcNonce = toBase64Url(crypto.randomBytes(24));
  const pkce = generatePkcePair();

  pendingStates.set(state, {
    nonceHash: sha256HexSync(cookieNonce),
    codeVerifier: pkce.codeVerifier,
    oidcNonce,
    redirectUri,
    expiresAt: now + STATE_TTL_MS,
  });

  return {
    state,
    cookieNonce,
    oidcNonce,
    codeVerifier: pkce.codeVerifier,
    codeChallenge: pkce.codeChallenge,
  };
}

export function consumeOidcAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): PendingOidcStateEntry | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256HexSync(cookieNonce), 'utf8');
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return null;
  }
  return entry;
}

export function buildVzAccountsAuthorizeUrl(params: {
  issuer?: string;
  clientId?: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  oidcNonce: string;
  scope?: string;
}): string {
  const issuer = (params.issuer || getVzAccountsIssuer()).replace(/\/+$/, '');
  const clientId = params.clientId || getVzAccountsClientId();
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: params.redirectUri,
    scope: params.scope || 'openid profile email',
    state: params.state,
    nonce: params.oidcNonce,
    code_challenge: params.codeChallenge,
    code_challenge_method: 'S256',
  });
  return `${issuer}/oauth/authorize?${query.toString()}`;
}

export function saveOidcSession(
  accessToken: string,
  identity: VerifiedVzIdentity,
  idToken?: string
): string {
  const now = Date.now();
  for (const [key, entry] of oidcSessions.entries()) {
    if (entry.expiresAt <= now) oidcSessions.delete(key);
  }
  while (oidcSessions.size >= MAX_SESSIONS) {
    const oldestKey = oidcSessions.keys().next().value;
    if (!oldestKey) break;
    oidcSessions.delete(oldestKey);
  }
  const sessionId = crypto.randomBytes(32).toString('hex');
  oidcSessions.set(sessionId, {
    accessToken,
    idToken,
    identity,
    expiresAt: now + SESSION_TTL_MS,
  });
  return sessionId;
}

export function getOidcSession(sessionId: string | undefined): OidcSessionRecord | null {
  if (!sessionId) return null;
  const entry = oidcSessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    oidcSessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteOidcSession(sessionId: string | undefined): void {
  if (sessionId) oidcSessions.delete(sessionId);
}

export function renderOidcCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Autentikasi Akun VZ gagal.' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Masuk dengan Akun VZ berhasil. Jendela ini akan tertutup otomatis.'
    : 'Autentikasi Akun VZ dibatalkan atau gagal. Anda dapat menutup jendela ini dan mencoba lagi.';

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>VZ Tour — Akun VZ</title>
  </head>
  <body style="font-family:system-ui,-apple-system,sans-serif;background:#090b10;color:#e2e8f0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/?section=dashboard';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

export function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) return null;
  const trimmed = authorizationHeader.trim();
  if (!trimmed.toLowerCase().startsWith('bearer ')) return null;
  const token = trimmed.slice(7).trim();
  return token.length >= 16 ? token : null;
}

function decodeBase64UrlToBytes(input: string): Uint8Array {
  const padded =
    input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(padded, 'base64'));
  }
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const bytes = decodeBase64UrlToBytes(segment);
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

async function hashTokenSha256(token: string): Promise<string> {
  const encoded = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function fetchJwksForIssuer(
  issuer: string,
  vzAccountsBinding?: ServiceBindingLike
): Promise<{ keys: JwkKey[]; source: 'vzaccounts_binding' | 'vzaccounts_jwks' } | null> {
  const now = Date.now();
  const cacheKey = `${vzAccountsBinding ? 'binding:' : 'https:'}${issuer}`;
  const cached = jwksCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return {
      keys: cached.keys,
      source: vzAccountsBinding ? 'vzaccounts_binding' : 'vzaccounts_jwks',
    };
  }

  try {
    const res = vzAccountsBinding
      ? await vzAccountsBinding.fetch('https://vzaccounts.internal/.well-known/jwks.json', {
          method: 'GET',
          headers: { Accept: 'application/json' },
        })
      : await fetch(`${issuer}/.well-known/jwks.json`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal: AbortSignal.timeout(5000),
        });
    if (!res.ok) return null;
    const data = (await res.json()) as { keys?: JwkKey[] };
    if (!Array.isArray(data.keys)) return null;
    jwksCache.set(cacheKey, { keys: data.keys, expiresAt: now + 15 * 60 * 1000 });
    return {
      keys: data.keys,
      source: vzAccountsBinding ? 'vzaccounts_binding' : 'vzaccounts_jwks',
    };
  } catch {
    return null;
  }
}

export async function verifyVzJwtWithKeys(
  token: string,
  keys: JwkKey[],
  issuer: string,
  source: 'vzaccounts_jwks' | 'vzaccounts_binding' = 'vzaccounts_jwks',
  expectedAudience?: string
): Promise<VerifiedVzIdentity | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerSeg, payloadSeg, sigSeg] = parts;

  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerSeg);
  const payload = decodeBase64UrlJson<{
    sub?: string;
    legacy_auth0_sub?: string;
    iss?: string;
    aud?: string | string[];
    exp?: number;
    nbf?: number;
    iat?: number;
    email?: string;
    vz_mail?: string;
    name?: string;
    preferred_username?: string;
  }>(payloadSeg);

  if (!header || !payload || !payload.sub) return null;
  if (header.alg !== 'ES256' && header.alg !== 'RS256') return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 30) return null;

  const cleanIssuer = issuer.replace(/\/+$/, '');
  if (payload.iss !== cleanIssuer && payload.iss !== `${cleanIssuer}/`) {
    return null;
  }

  if (expectedAudience) {
    const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audList.includes(expectedAudience)) return null;
  }

  const sigBytes = decodeBase64UrlToBytes(sigSeg);
  const sigBuffer = sigBytes.buffer.slice(
    sigBytes.byteOffset,
    sigBytes.byteOffset + sigBytes.byteLength
  ) as ArrayBuffer;
  const dataBytes = new TextEncoder().encode(`${headerSeg}.${payloadSeg}`);

  try {
    let valid = false;

    if (header.alg === 'ES256') {
      const jwk = keys.find(
        (k) => k.kty === 'EC' && k.crv === 'P-256' && (!header.kid || k.kid === header.kid)
      );
      if (!jwk || !jwk.x || !jwk.y) return null;
      const cryptoKey = await crypto.subtle.importKey(
        'jwk',
        { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true },
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );
      valid = await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        cryptoKey,
        sigBuffer,
        dataBytes
      );
    } else if (header.alg === 'RS256') {
      const jwk = keys.find((k) => k.kty === 'RSA' && (!header.kid || k.kid === header.kid));
      if (!jwk || !jwk.n || !jwk.e) return null;
      const cryptoKey = await crypto.subtle.importKey(
        'jwk',
        { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sigBuffer, dataBytes);
    }

    if (!valid) return null;

    const nowMs = Date.now();
    return {
      sub: payload.sub.trim(),
      legacyAuth0Sub:
        typeof payload.legacy_auth0_sub === 'string' && payload.legacy_auth0_sub.trim()
          ? payload.legacy_auth0_sub.trim()
          : undefined,
      email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : undefined,
      vzMail: typeof payload.vz_mail === 'string' ? payload.vz_mail.trim().toLowerCase() : undefined,
      name: typeof payload.name === 'string' ? payload.name.trim() : undefined,
      preferredUsername:
        typeof payload.preferred_username === 'string'
          ? payload.preferred_username.trim()
          : undefined,
      verificationMethod: source,
      issuedAt: (payload.iat ?? nowSec) * 1000,
      expiresAt: Math.min(payload.exp * 1000, nowMs + 5 * 60 * 1000),
    };
  } catch {
    return null;
  }
}

export async function verifyVzAccountsBearerToken(
  authorizationHeader: string | null,
  overrideEnv?: VzTourCloudflareEnv
): Promise<VerifiedVzIdentity | null> {
  const token = extractBearerToken(authorizationHeader);
  if (!token) return null;

  const now = Date.now();
  const tokenHash = await hashTokenSha256(token);
  const cached = verifiedTokenCache.get(tokenHash);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const issuer = getVzAccountsIssuer(overrideEnv);
  const vzAccountsBinding = overrideEnv?.VZACCOUNTS;

  // 1. Verify JWT cryptographically via JWKS (Service Binding VZACCOUNTS or https://accounts.vz.gay/.well-known/jwks.json)
  if (token.split('.').length === 3) {
    const jwksResult = await fetchJwksForIssuer(issuer, vzAccountsBinding);
    if (jwksResult) {
      const verified = await verifyVzJwtWithKeys(
        token,
        jwksResult.keys,
        issuer,
        jwksResult.source
      );
      if (verified) {
        verifiedTokenCache.set(tokenHash, verified);
        return verified;
      }
    }
  }

  // 2. Fallback to /oauth/userinfo via Service Binding VZACCOUNTS or HTTPS
  try {
    const res = vzAccountsBinding
      ? await vzAccountsBinding.fetch('https://vzaccounts.internal/oauth/userinfo', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        })
      : await fetch(`${issuer}/oauth/userinfo`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          cache: 'no-store',
          signal: AbortSignal.timeout(5000),
        });
    if (!res.ok) return null;

    const payload = (await res.json()) as {
      sub?: unknown;
      legacy_auth0_sub?: unknown;
      email?: unknown;
      vz_mail?: unknown;
      name?: unknown;
      preferred_username?: unknown;
    };
    if (typeof payload.sub !== 'string' || !payload.sub.trim()) return null;

    const verified: VerifiedVzIdentity = {
      sub: payload.sub.trim(),
      legacyAuth0Sub:
        typeof payload.legacy_auth0_sub === 'string' && payload.legacy_auth0_sub.trim()
          ? payload.legacy_auth0_sub.trim()
          : undefined,
      email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : undefined,
      vzMail: typeof payload.vz_mail === 'string' ? payload.vz_mail.trim().toLowerCase() : undefined,
      name: typeof payload.name === 'string' ? payload.name.trim() : undefined,
      preferredUsername:
        typeof payload.preferred_username === 'string'
          ? payload.preferred_username.trim()
          : undefined,
      verificationMethod: vzAccountsBinding ? 'vzaccounts_binding' : 'vzaccounts_userinfo',
      issuedAt: now,
      expiresAt: now + 5 * 60 * 1000,
    };
    verifiedTokenCache.set(tokenHash, verified);
    return verified;
  } catch {
    return null;
  }
}

export async function exchangeVzOidcCode(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  overrideEnv?: VzTourCloudflareEnv;
}): Promise<{
  ok: true;
  accessToken: string;
  idToken?: string;
  identity: VerifiedVzIdentity;
} | { ok: false; error: string }> {
  const issuer = getVzAccountsIssuer(params.overrideEnv);
  const clientId = getVzAccountsClientId(params.overrideEnv);
  const clientSecret = getVzAccountsClientSecret(params.overrideEnv);
  const vzAccountsBinding = params.overrideEnv?.VZACCOUNTS;

  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: clientId,
    code: params.code,
    redirect_uri: params.redirectUri,
    code_verifier: params.codeVerifier,
  });
  if (clientSecret) {
    form.set('client_secret', clientSecret);
  }

  try {
    const tokenRes = vzAccountsBinding
      ? await vzAccountsBinding.fetch('https://vzaccounts.internal/oauth/token', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        })
      : await fetch(`${issuer}/oauth/token`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          cache: 'no-store',
          signal: AbortSignal.timeout(7000),
        });

    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      id_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenJson.access_token) {
      return {
        ok: false,
        error: tokenJson.error_description || tokenJson.error || 'Pertukaran token Akun VZ gagal.',
      };
    }

    // Verify id_token first (carries email, vz_mail, name, preferred_username) or fallback to access_token + /oauth/userinfo
    let identity: VerifiedVzIdentity | null = null;
    if (tokenJson.id_token) {
      identity = await verifyVzAccountsBearerToken(`Bearer ${tokenJson.id_token}`, params.overrideEnv);
    }
    if (!identity) {
      identity = await verifyVzAccountsBearerToken(`Bearer ${tokenJson.access_token}`, params.overrideEnv);
    }

    if (!identity) {
      return { ok: false, error: 'Gagal memverifikasi identitas token dari Akun VZ.' };
    }

    return {
      ok: true,
      accessToken: tokenJson.access_token,
      idToken: tokenJson.id_token,
      identity,
    };
  } catch {
    return { ok: false, error: 'Layanan Akun VZ belum dapat dijangkau saat pertukaran token.' };
  }
}

export async function purgeServerTokenCache(authorizationHeader: string | null): Promise<void> {
  const token = extractBearerToken(authorizationHeader);
  if (!token) return;
  const tokenHash = await hashTokenSha256(token);
  verifiedTokenCache.delete(tokenHash);
}

/**
 * Dual-identity candidate resolver supporting seamless continuity for legacy Auth0 users
 * migrating to Akun VZ (accounts.vz.gay): vzSub, legacyAuth0Sub, primaryEmail, vzMail.
 */
export function buildUserIdentityCandidates(input: UserIdentityInput): NormalizedUserIdentityCandidates {
  const vzSub = input.vzSub?.trim() || null;
  const legacyAuth0Sub = input.legacyAuth0Sub?.trim() || null;
  const primaryEmail = input.primaryEmail?.trim().toLowerCase() || null;
  const vzMail = input.vzMail?.trim().toLowerCase() || null;

  const subSet = new Set<string>();
  if (vzSub) subSet.add(vzSub);
  if (legacyAuth0Sub) subSet.add(legacyAuth0Sub);

  const emailSet = new Set<string>();
  if (primaryEmail) emailSet.add(primaryEmail);
  if (vzMail) emailSet.add(vzMail);

  const allSet = new Set<string>([...subSet, ...emailSet]);

  return {
    vzSub,
    legacyAuth0Sub,
    primaryEmail,
    vzMail,
    subCandidates: Array.from(subSet),
    emailCandidates: Array.from(emailSet),
    allCandidates: Array.from(allSet),
  };
}

/**
 * Constant-time verification of `X-VZ-Internal-Secret` against `env.INTERNAL_RPC_SECRET`.
 * Compares SHA-256 digests so timing leaks neither secret length nor prefix bytes.
 */
export function verifyInternalRpcSecret(
  providedSecret: string | null | undefined,
  expectedSecret: string | null | undefined
): boolean {
  const provided = (providedSecret ?? '').trim();
  const expected = (expectedSecret ?? '').trim();
  if (!provided || !expected) return false;
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Strict SQL safety guard for internal read-only D1 summary queries.
 * Ensures single SELECT statement with parameterized WHERE clause and zero mutations.
 */
export function assertReadOnlyUserSelectSql(sql: string): void {
  const normalized = sql.trim();
  if (!/^SELECT\s+/i.test(normalized)) {
    throw new Error('READ_ONLY_GUARD: Only SELECT queries are permitted.');
  }
  if (normalized.includes(';')) {
    throw new Error('READ_ONLY_GUARD: Multi-statement SQL is forbidden.');
  }
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|REPLACE|PRAGMA|CREATE|ATTACH|DETACH|VACUUM|REINDEX)\b/i.test(normalized)) {
    throw new Error('READ_ONLY_GUARD: Mutating or administrative SQL keyword detected.');
  }
  if (!/\bWHERE\b/i.test(normalized) || !normalized.includes('?')) {
    throw new Error('READ_ONLY_GUARD: User-scoped parameterized WHERE clause is required.');
  }
}

export type EcosystemServiceBindingKey =
  | 'VZACCOUNTS'
  | 'VZCULTURE_SERVICE'
  | 'VZLIBRARY_SERVICE'
  | 'VZBUILDER_SERVICE'
  | 'VZDESK_SERVICE'
  | 'VZLINKS_SERVICE';

/**
 * Forwards authenticated internal RPC requests across preserved Cloudflare Service Bindings
 * (`VZCULTURE_SERVICE`, `VZLIBRARY_SERVICE`, `VZBUILDER_SERVICE`, `VZDESK_SERVICE`,
 * `VZLINKS_SERVICE`, `VZACCOUNTS`) with `X-VZ-Internal-Secret` and dual-identity headers.
 */
export async function forwardEcosystemServiceRequest(params: {
  env: VzTourCloudflareEnv;
  binding: EcosystemServiceBindingKey;
  path: string;
  method?: 'GET' | 'POST';
  identity: UserIdentityInput;
  body?: string;
}): Promise<Response | null> {
  const fetcher = params.env[params.binding];
  const internalSecret = (params.env.INTERNAL_RPC_SECRET || process.env['INTERNAL_RPC_SECRET'] || '').trim();
  if (!fetcher || !internalSecret) return null;

  const safePath = params.path.startsWith('/') ? params.path : `/${params.path}`;
  const candidates = buildUserIdentityCandidates(params.identity);
  const headers = new Headers({
    Accept: 'application/json',
    'X-VZ-Internal-Secret': internalSecret,
  });

  if (candidates.vzSub) headers.set('X-VZ-User-Sub', candidates.vzSub);
  if (candidates.legacyAuth0Sub) headers.set('X-VZ-Legacy-Sub', candidates.legacyAuth0Sub);
  if (candidates.primaryEmail) headers.set('X-VZ-User-Email', candidates.primaryEmail);
  if (candidates.vzMail) {
    headers.set('X-VZ-Mail', candidates.vzMail);
    headers.set('X-VZ-User-VzMail', candidates.vzMail);
  }
  if (params.body) {
    headers.set('Content-Type', 'application/json');
  }

  return fetcher.fetch(`https://internal.vz.gay${safePath}`, {
    method: params.method ?? 'GET',
    headers,
    body: params.body,
  });
}

export function checkApiRateLimit(
  clientKey: string,
  limit = 45,
  windowMs = 60_000
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const safeKey = (clientKey || 'anon').slice(0, 96);
  const existing = ipRateWindows.get(safeKey);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    ipRateWindows.set(safeKey, { count: 1, resetAt });
    return { allowed: true, remaining: limit - 1, resetAt };
  }
  if (existing.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: existing.resetAt };
  }
  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    resetAt: existing.resetAt,
  };
}

export function validateApiRequestSecurity(params: {
  method: string;
  originHeader: string | null;
  hostHeader: string | null;
  requestedWithHeader: string | null;
  requireCustomHeader?: boolean;
}): { ok: boolean; reason?: string } {
  if (params.requireCustomHeader) {
    const rw = (params.requestedWithHeader ?? '').trim();
    if (rw !== VZ_CLIENT_HEADER_VALUE) {
      return { ok: false, reason: 'Missing or invalid X-Requested-With client header' };
    }
  }

  const origin = (params.originHeader ?? '').trim();
  if (origin) {
    try {
      const parsedOrigin = new URL(origin);
      const originHost = parsedOrigin.hostname.toLowerCase();
      const requestHost = (params.hostHeader ?? '')
        .split(',')[0]
        .trim()
        .replace(/:\d+$/, '')
        .toLowerCase();

      const isAllowedVzOrigin =
        originHost === 'tour.vz.gay' ||
        originHost === 'vz.gay' ||
        originHost.endsWith('.vz.gay') ||
        originHost === 'localhost' ||
        originHost === '127.0.0.1' ||
        originHost.endsWith('.run.app') ||
        originHost.endsWith('.workers.dev') ||
        (Boolean(requestHost) && originHost === requestHost);

      if (!isAllowedVzOrigin) {
        return { ok: false, reason: 'Untrusted request Origin' };
      }
    } catch {
      return { ok: false, reason: 'Malformed Origin header' };
    }
  } else if (params.method.toUpperCase() !== 'GET' && params.method.toUpperCase() !== 'HEAD') {
    if ((params.requestedWithHeader ?? '').trim() !== VZ_CLIENT_HEADER_VALUE) {
      return { ok: false, reason: 'Missing Origin and X-Requested-With on mutation request' };
    }
  }

  return { ok: true };
}
