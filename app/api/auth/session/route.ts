import { NextRequest, NextResponse } from 'next/server';
import {
  checkApiRateLimit,
  purgeServerTokenCache,
  validateApiRequestSecurity,
  VZ_CLIENT_HEADER_NAME,
} from '@/lib/auth0-config';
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
 * Server-side Auth0 SSO (accounts.vz.gay) & RBAC Bearer session verifier.
 * Verifies cryptographic RS256 JWKS (or /userinfo) and resolves the authoritative
 * user role from Cloudflare D1 (DB_TOUR_OPS).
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

  const actor = await verifyRequestActor(req.headers.get('authorization'));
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
  return NextResponse.json({ purged: true }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
