import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareEnv } from '@/lib/d1-router';
import { getUserTourSummaryReadOnly } from '@/lib/tour-repository';
import { verifyInternalRpcSecret } from '@/lib/vz-oidc';

export const dynamic = 'force-dynamic';

/**
 * Internal Worker-to-Worker Read-Only User Summary RPC for myaccount.vz.gay (vzdashboard).
 *
 * Security Guarantees:
 * 1. Constant-time verification of `X-VZ-Internal-Secret` against `env.INTERNAL_RPC_SECRET`.
 * 2. Dual-identity lookup via `X-VZ-User-Sub`, `X-VZ-Legacy-Sub`, `X-VZ-User-Email`, `X-VZ-Mail`
 *    (plus `X-VZ-User-VzMail` compatibility alias).
 * 3. Strictly READ-ONLY parameterized D1 `SELECT ... WHERE` queries (zero mutations / zero DDL).
 */
export async function GET(req: NextRequest) {
  const cfEnv = getCloudflareEnv();
  const expectedSecret = (
    cfEnv.INTERNAL_RPC_SECRET ||
    process.env['INTERNAL_RPC_SECRET'] ||
    ''
  ).trim();

  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: 'INTERNAL_RPC_NOT_CONFIGURED' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const providedSecret = req.headers.get('x-vz-internal-secret');
  if (!verifyInternalRpcSecret(providedSecret, expectedSecret)) {
    return NextResponse.json(
      { ok: false, error: 'UNAUTHORIZED_INTERNAL_RPC' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const vzSub = req.headers.get('x-vz-user-sub')?.trim() || null;
  const legacyAuth0Sub = req.headers.get('x-vz-legacy-sub')?.trim() || null;
  const primaryEmail = req.headers.get('x-vz-user-email')?.trim() || null;
  const vzMail =
    req.headers.get('x-vz-mail')?.trim() ||
    req.headers.get('x-vz-user-vzmail')?.trim() ||
    null;

  if (!vzSub && !legacyAuth0Sub && !primaryEmail && !vzMail) {
    return NextResponse.json(
      { ok: false, error: 'MISSING_USER_IDENTITY_HEADERS' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const summary = await getUserTourSummaryReadOnly(
    {
      vzSub,
      legacyAuth0Sub,
      primaryEmail,
      vzMail,
    },
    cfEnv
  );

  return NextResponse.json(summary, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}
