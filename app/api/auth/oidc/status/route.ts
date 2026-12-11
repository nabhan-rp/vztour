import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareEnv } from '@/lib/d1-router';
import { getRolePermissions, signSessionToken } from '@/lib/rbac-auth';
import { verifyRequestActor } from '@/lib/tour-repository';
import { OIDC_SESSION_COOKIE_NAME } from '@/lib/vz-oidc';

export const dynamic = 'force-dynamic';

/**
 * Checks whether the current browser has an active Akun VZ OIDC session cookie
 * (or verified Bearer token) and returns the authoritative user profile and an
 * in-memory API bearer token without exposing upstream OIDC access tokens.
 */
export async function GET(req: NextRequest) {
  const cfEnv = getCloudflareEnv();
  const oidcSessionId = req.cookies.get(OIDC_SESSION_COOKIE_NAME)?.value;
  const actor = await verifyRequestActor(
    req.headers.get('authorization'),
    cfEnv,
    oidcSessionId
  );

  if (!actor) {
    return NextResponse.json(
      { ok: true, authenticated: false, user: null },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const memoryBearerToken = signSessionToken({
    sub: actor.sub,
    email: actor.email,
    name: actor.name,
    role: actor.role,
  });

  return NextResponse.json(
    {
      ok: true,
      authenticated: true,
      token: memoryBearerToken,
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
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
