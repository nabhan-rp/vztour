import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareEnv } from '@/lib/d1-router';
import {
  buildVzAccountsAuthorizeUrl,
  checkApiRateLimit,
  createOidcAuthState,
  getOidcRedirectUri,
  getVzAccountsClientId,
  getVzAccountsIssuer,
  OIDC_STATE_COOKIE_NAME,
} from '@/lib/vz-oidc';

export const dynamic = 'force-dynamic';

function extractClientIp(req: NextRequest): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local'
  );
}

/**
 * Generates an OIDC Authorization Code + PKCE (S256) authorization URL for Akun VZ (accounts.vz.gay)
 * and sets a browser-bound HttpOnly state nonce cookie to prevent Login CSRF.
 */
export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rate = checkApiRateLimit(`oidc_url:${clientIp}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Terlalu banyak permintaan autentikasi. Coba lagi sebentar.' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const cfEnv = getCloudflareEnv();
  const issuer = getVzAccountsIssuer(cfEnv);
  const clientId = getVzAccountsClientId(cfEnv);
  const redirectUri = getOidcRedirectUri('/auth/callback', cfEnv);

  const { state, cookieNonce, oidcNonce, codeChallenge } = createOidcAuthState(redirectUri);
  const url = buildVzAccountsAuthorizeUrl({
    issuer,
    clientId,
    redirectUri,
    state,
    codeChallenge,
    oidcNonce,
    scope: 'openid profile email',
  });

  const response = NextResponse.json(
    {
      ok: true,
      url,
      redirectUri,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );

  response.cookies.set(OIDC_STATE_COOKIE_NAME, cookieNonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: 600,
  });

  return response;
}
