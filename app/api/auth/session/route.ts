import { NextRequest, NextResponse } from 'next/server';
import {
  checkApiRateLimit,
  deleteOidcSession,
  OIDC_SESSION_COOKIE_NAME,
  purgeServerTokenCache,
  validateApiRequestSecurity,
  VZ_CLIENT_HEADER_NAME,
} from '@/lib/vz-oidc';
import { getRolePermissions } from '@/lib/rbac-auth';
import { verifyRequestActor } from '@/lib/tour-repository';

export const dynamic = 'force-dynamic';

function extractClientIp(req: NextRequest): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local'
  );
}

/**
 * Server-side Akun VZ OIDC (accounts.vz.gay) & RBAC Bearer/Cookie session verifier.
 * Verifies cryptographic ES256/RS256 JWKS (or VZACCOUNTS Service Binding / /oauth/userinfo)
 * and resolves the authoritative user role via dual-identity lookup in DB_TOUR_OPS.
 */
export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rate = checkApiRateLimit(`session_get:${clientIp}`, 45, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { authenticated: false, error: 'Terlalu banyak permintaan verifikasi sesi.' },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(Math.ceil((rate.resetAt - Date.now()) / 1000)),
        },
      }
    );
  }

  const security = validateApiRequestSecurity({
    method: 'GET',
    originHeader: req.headers.get('origin'),
    hostHeader: req.headers.get('x-forwarded-host') || req.headers.get('host'),
    requestedWithHeader: req.headers.get(VZ_CLIENT_HEADER_NAME),
    requireCustomHeader: false,
  });
  if (!security.ok) {
    return NextResponse.json(
      { authenticated: false, error: security.reason || 'Origin permintaan tidak diizinkan.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const actor = await verifyRequestActor(
    req.headers.get('authorization'),
    undefined,
    req.cookies.get(OIDC_SESSION_COOKIE_NAME)?.value
  );
  if (!actor) {
    return NextResponse.json(
      { authenticated: false, error: 'Sesi tidak valid atau belum masuk.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    {
      authenticated: true,
      user: {
        id: actor.id,
        sub: actor.sub,
        email: actor.email,
        vzMail: actor.vzMail,
        name: actor.name,
        role: actor.role,
        authMethod: actor.authMethod,
        permissions: getRolePermissions(actor.role),
      },
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function DELETE(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rate = checkApiRateLimit(`session_del:${clientIp}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { purged: false, error: 'Batas permintaan terlampaui.' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const security = validateApiRequestSecurity({
    method: 'DELETE',
    originHeader: req.headers.get('origin'),
    hostHeader: req.headers.get('x-forwarded-host') || req.headers.get('host'),
    requestedWithHeader: req.headers.get(VZ_CLIENT_HEADER_NAME),
    requireCustomHeader: false,
  });
  if (!security.ok) {
    return NextResponse.json(
      { purged: false, error: security.reason || 'Origin tidak diizinkan.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  await purgeServerTokenCache(req.headers.get('authorization'));
  const sessionId = req.cookies.get(OIDC_SESSION_COOKIE_NAME)?.value;
  if (sessionId) {
    deleteOidcSession(sessionId);
  }
  const response = NextResponse.json(
    { purged: true },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
  response.cookies.set(OIDC_SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: 0,
  });
  return response;
}
