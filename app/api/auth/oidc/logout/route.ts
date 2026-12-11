import { NextRequest, NextResponse } from 'next/server';
import {
  deleteOidcSession,
  OIDC_SESSION_COOKIE_NAME,
  purgeServerTokenCache,
  validateApiRequestSecurity,
  VZ_CLIENT_HEADER_NAME,
} from '@/lib/vz-oidc';

export const dynamic = 'force-dynamic';

/**
 * Logs out the current Akun VZ OIDC session with strict Origin verification
 * (required for SameSite=None cookie mutations).
 */
export async function POST(req: NextRequest) {
  const security = validateApiRequestSecurity({
    method: 'POST',
    originHeader: req.headers.get('origin'),
    hostHeader: req.headers.get('x-forwarded-host') || req.headers.get('host'),
    requestedWithHeader: req.headers.get(VZ_CLIENT_HEADER_NAME),
    requireCustomHeader: false,
  });

  if (!security.ok) {
    return NextResponse.json(
      { ok: false, error: security.reason || 'Origin tidak diizinkan.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const oidcSessionId = req.cookies.get(OIDC_SESSION_COOKIE_NAME)?.value;
  deleteOidcSession(oidcSessionId);
  await purgeServerTokenCache(req.headers.get('authorization'));

  const response = NextResponse.json(
    { ok: true },
    { headers: { 'Cache-Control': 'no-store' } }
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
