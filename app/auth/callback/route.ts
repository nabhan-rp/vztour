import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareEnv } from '@/lib/d1-router';
import { findOrProvisionSsoUserPersistent } from '@/lib/tour-repository';
import {
  consumeOidcAuthState,
  exchangeVzOidcCode,
  OIDC_SESSION_COOKIE_NAME,
  OIDC_STATE_COOKIE_NAME,
  renderOidcCallbackHtml,
  saveOidcSession,
} from '@/lib/vz-oidc';

export const dynamic = 'force-dynamic';

function clearStateCookie(resp: NextResponse): NextResponse {
  resp.cookies.set(OIDC_STATE_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: 0,
  });
  return resp;
}

/**
 * OIDC Authorization Code + PKCE (S256) callback handler for Akun VZ (accounts.vz.gay).
 * Exchanges authorization code + code_verifier via Service Binding VZACCOUNTS or HTTPS,
 * verifies token via JWKS / userinfo, links dual-identity user in D1, and stores session server-side.
 */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code') ?? undefined;
  const state = req.nextUrl.searchParams.get('state') ?? undefined;
  const error = req.nextUrl.searchParams.get('error') ?? undefined;
  const errorDescription = req.nextUrl.searchParams.get('error_description') ?? undefined;
  const stateNonce = req.cookies.get(OIDC_STATE_COOKIE_NAME)?.value;

  if (error) {
    return clearStateCookie(
      new NextResponse(renderOidcCallbackHtml(false, errorDescription || error), {
        status: 400,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      })
    );
  }

  const pending = consumeOidcAuthState(state, stateNonce);
  if (!code || !pending) {
    return clearStateCookie(
      new NextResponse(renderOidcCallbackHtml(false, 'Sesi autentikasi tidak valid atau kedaluwarsa.'), {
        status: 400,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      })
    );
  }

  try {
    const cfEnv = getCloudflareEnv();
    const exchange = await exchangeVzOidcCode({
      code,
      codeVerifier: pending.codeVerifier,
      redirectUri: pending.redirectUri,
      overrideEnv: cfEnv,
    });

    if (!exchange.ok) {
      return clearStateCookie(
        new NextResponse(renderOidcCallbackHtml(false, exchange.error), {
          status: 400,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        })
      );
    }

    const user = await findOrProvisionSsoUserPersistent(
      {
        sub: exchange.identity.sub,
        legacyAuth0Sub: exchange.identity.legacyAuth0Sub,
        email: exchange.identity.email,
        vzMail: exchange.identity.vzMail,
        name: exchange.identity.name,
      },
      cfEnv
    );

    if (user.status === 'suspended') {
      return clearStateCookie(
        new NextResponse(renderOidcCallbackHtml(false, 'Akun Anda sedang ditangguhkan.'), {
          status: 403,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        })
      );
    }

    const sessionId = saveOidcSession(exchange.accessToken, exchange.identity, exchange.idToken);
    const response = new NextResponse(renderOidcCallbackHtml(true), {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });

    response.cookies.set(OIDC_SESSION_COOKIE_NAME, sessionId, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return clearStateCookie(response);
  } catch {
    // Avoid 502/503/504 status codes so reverse proxies never intercept callback HTML
    return clearStateCookie(
      new NextResponse(
        renderOidcCallbackHtml(false, 'Pertukaran token Akun VZ mengalami kendala sementara.'),
        {
          status: 500,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        }
      )
    );
  }
}
