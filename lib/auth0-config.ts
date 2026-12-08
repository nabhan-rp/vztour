export const DEFAULT_AUTH0_DOMAIN = 'accounts.vz.gay';
export const DEFAULT_AUTH0_CLIENT_ID = 'PqjsixbM2v5m1x9BWakveyXx8GuXj0Im';
export const VZ_CLIENT_HEADER_NAME = 'x-requested-with';
export const VZ_CLIENT_HEADER_VALUE = 'VZ-Tour-Client';

export interface PublicAuth0Config {
  domain: string;
  clientId: string;
  audience?: string;
  enabled: boolean;
}

export function getPublicAuth0Config(): PublicAuth0Config {
  const domain = (process.env.NEXT_PUBLIC_AUTH0_DOMAIN || DEFAULT_AUTH0_DOMAIN)
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
  const clientId = (process.env.NEXT_PUBLIC_AUTH0_CLIENT_ID || DEFAULT_AUTH0_CLIENT_ID).trim();
  const audience = (process.env.NEXT_PUBLIC_AUTH0_AUDIENCE || '').trim() || undefined;
  return {
    domain,
    clientId,
    audience,
    enabled: Boolean(domain && clientId),
  };
}

export interface VerifiedAuth0Session {
  sub: string;
  email?: string;
  name?: string;
  verificationMethod: 'auth0_jwks' | 'auth0_userinfo';
  issuedAt: number;
  expiresAt: number;
}

interface JwkKey {
  kid?: string;
  kty?: string;
  n?: string;
  e?: string;
  alg?: string;
  use?: string;
}

interface CachedJwks {
  keys: JwkKey[];
  expiresAt: number;
}

const jwksCache = new Map<string, CachedJwks>();
const verifiedTokenCache = new Map<string, VerifiedAuth0Session>();

export function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) return null;
  const trimmed = authorizationHeader.trim();
  if (!trimmed.toLowerCase().startsWith('bearer ')) return null;
  const token = trimmed.slice(7).trim();
  return token.length >= 16 ? token : null;
}

function decodeBase64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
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

async function fetchJwksForDomain(safeDomain: string): Promise<JwkKey[] | null> {
  const now = Date.now();
  const cached = jwksCache.get(safeDomain);
  if (cached && cached.expiresAt > now) {
    return cached.keys;
  }

  try {
    const res = await fetch(`https://${safeDomain}/.well-known/jwks.json`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { keys?: JwkKey[] };
    if (!Array.isArray(data.keys)) return null;
    jwksCache.set(safeDomain, { keys: data.keys, expiresAt: now + 15 * 60 * 1000 });
    return data.keys;
  } catch {
    return null;
  }
}

async function verifyJwtWithJwks(
  token: string,
  safeDomain: string,
  expectedAudience?: string
): Promise<VerifiedAuth0Session | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerSeg, payloadSeg, sigSeg] = parts;

  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerSeg);
  const payload = decodeBase64UrlJson<{
    sub?: string;
    iss?: string;
    aud?: string | string[];
    exp?: number;
    nbf?: number;
    iat?: number;
    email?: string;
    name?: string;
  }>(payloadSeg);

  if (!header || !payload || header.alg !== 'RS256' || !payload.sub) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 30) return null;

  const expectedIssuer = `https://${safeDomain}/`;
  if (payload.iss !== expectedIssuer && payload.iss !== `https://${safeDomain}`) {
    return null;
  }

  if (expectedAudience) {
    const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audList.includes(expectedAudience)) return null;
  }

  const keys = await fetchJwksForDomain(safeDomain);
  if (!keys) return null;
  const jwk = keys.find((k) => k.kty === 'RSA' && (!header.kid || k.kid === header.kid));
  if (!jwk || !jwk.n || !jwk.e) return null;

  try {
    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = decodeBase64UrlToBytes(sigSeg);
    const dataBytes = new TextEncoder().encode(`${headerSeg}.${payloadSeg}`);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer,
      dataBytes
    );
    if (!valid) return null;

    const nowMs = Date.now();
    return {
      sub: payload.sub.trim(),
      email: typeof payload.email === 'string' ? payload.email.trim() : undefined,
      name: typeof payload.name === 'string' ? payload.name.trim() : undefined,
      verificationMethod: 'auth0_jwks',
      issuedAt: (payload.iat ?? nowSec) * 1000,
      expiresAt: Math.min(payload.exp * 1000, nowMs + 5 * 60 * 1000),
    };
  } catch {
    return null;
  }
}

export async function verifyAuth0BearerToken(
  authorizationHeader: string | null,
  auth0Domain = process.env.NEXT_PUBLIC_AUTH0_DOMAIN || DEFAULT_AUTH0_DOMAIN
): Promise<VerifiedAuth0Session | null> {
  const token = extractBearerToken(authorizationHeader);
  if (!token) return null;

  const now = Date.now();
  const tokenHash = await hashTokenSha256(token);
  const cached = verifiedTokenCache.get(tokenHash);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const safeDomain = auth0Domain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(safeDomain)) return null;

  if (token.split('.').length === 3) {
    const jwksVerified = await verifyJwtWithJwks(
      token,
      safeDomain,
      process.env.NEXT_PUBLIC_AUTH0_AUDIENCE
    );
    if (jwksVerified) {
      verifiedTokenCache.set(tokenHash, jwksVerified);
      return jwksVerified;
    }
  }

  // Fallback to Auth0 /userinfo endpoint for opaque tokens
  try {
    const res = await fetch(`https://${safeDomain}/userinfo`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { sub?: unknown; email?: unknown; name?: unknown };
    if (typeof payload.sub !== 'string' || !payload.sub.trim()) return null;

    const verified: VerifiedAuth0Session = {
      sub: payload.sub.trim(),
      email: typeof payload.email === 'string' ? payload.email.trim() : undefined,
      name: typeof payload.name === 'string' ? payload.name.trim() : undefined,
      verificationMethod: 'auth0_userinfo',
      issuedAt: now,
      expiresAt: now + 5 * 60 * 1000,
    };
    verifiedTokenCache.set(tokenHash, verified);
    return verified;
  } catch {
    return null;
  }
}

export async function purgeServerTokenCache(authorizationHeader: string | null): Promise<void> {
  const token = extractBearerToken(authorizationHeader);
  if (!token) return;
  const tokenHash = await hashTokenSha256(token);
  verifiedTokenCache.delete(tokenHash);
}

interface RateWindow {
  count: number;
  resetAt: number;
}

const ipRateWindows = new Map<string, RateWindow>();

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
