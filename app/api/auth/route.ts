import { NextRequest, NextResponse } from 'next/server';
import {
  checkApiRateLimit,
  getPublicVzOidcConfig,
  OIDC_SESSION_COOKIE_NAME,
  validateApiRequestSecurity,
  VZ_CLIENT_HEADER_NAME,
} from '@/lib/vz-oidc';
import { getCloudflareEnv } from '@/lib/d1-router';
import {
  getRolePermissions,
  hashPassword,
  signSessionToken,
  verifyPassword,
} from '@/lib/rbac-auth';
import {
  getClaimedAdminHashPersistent,
  listManagedUsersPersistent,
  saveClaimedAdminHashPersistent,
  verifyRequestActor,
} from '@/lib/tour-repository';
import type { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

function getEnvAdminPasscode(): string {
  const cfEnv = getCloudflareEnv();
  return (cfEnv.VZ_TOUR_ADMIN_PASSCODE || process.env.VZ_TOUR_ADMIN_PASSCODE || '').trim();
}

function extractClientIp(req: NextRequest): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local'
  );
}

export async function GET(req: NextRequest) {
  const claimedHash = await getClaimedAdminHashPersistent();
  const hasEnvPass = getEnvAdminPasscode().length > 0;
  const actor = await verifyRequestActor(
    req.headers.get('authorization'),
    undefined,
    req.cookies.get(OIDC_SESSION_COOKIE_NAME)?.value
  );
  const oidc = getPublicVzOidcConfig();

  return NextResponse.json(
    {
      ok: true,
      adminConfigured: hasEnvPass || Boolean(claimedHash),
      needsAdminClaim: !hasEnvPass && !claimedHash,
      sso: {
        provider: 'vz-accounts',
        issuer: oidc.issuer,
        myAccountUrl: oidc.myAccountUrl,
        enabled: oidc.enabled,
      },
      session: actor
        ? {
            id: actor.id,
            email: actor.email,
            vzMail: actor.vzMail,
            name: actor.name,
            role: actor.role,
            authMethod: actor.authMethod,
            permissions: getRolePermissions(actor.role),
          }
        : null,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rate = checkApiRateLimit(`auth_post:${clientIp}`, 25, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Terlalu banyak percobaan autentikasi. Coba kembali dalam 1 menit.' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const security = validateApiRequestSecurity({
    method: 'POST',
    originHeader: req.headers.get('origin'),
    hostHeader: req.headers.get('x-forwarded-host') || req.headers.get('host'),
    requestedWithHeader: req.headers.get(VZ_CLIENT_HEADER_NAME),
    requireCustomHeader: false,
  });
  if (!security.ok) {
    return NextResponse.json(
      { ok: false, error: security.reason || 'Origin permintaan tidak valid.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Payload tidak valid.' }, { status: 400 });
  }

  const action = typeof body.action === 'string' ? body.action : 'login';
  const envPass = getEnvAdminPasscode();
  const claimedHash = await getClaimedAdminHashPersistent();
  const { items: users } = await listManagedUsersPersistent();

  // One-time first-run admin setup/claim persisted to DB_TOUR_OPS
  if (action === 'claim_admin') {
    if (envPass || claimedHash) {
      return NextResponse.json(
        { ok: false, error: 'Akses Super Admin sudah dikonfigurasi. Silakan masuk dengan sandi admin.' },
        { status: 409 }
      );
    }

    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (passcode.length < 8 || passcode.length > 128) {
      return NextResponse.json(
        { ok: false, error: 'Sandi klaim Super Admin harus minimal 8 karakter.' },
        { status: 400 }
      );
    }

    const adminUser = users.find((u) => u.role === 'super_admin') ?? users[0];
    const saved = await saveClaimedAdminHashPersistent(hashPassword(passcode), adminUser.email);
    if (!saved) {
      return NextResponse.json(
        { ok: false, error: 'Akses Super Admin sudah diklaim sebelumnya.' },
        { status: 409 }
      );
    }

    const token = signSessionToken({
      sub: adminUser.id,
      email: adminUser.email,
      name: adminUser.name,
      role: 'super_admin',
    });

    return NextResponse.json(
      {
        ok: true,
        token,
        user: {
          id: adminUser.id,
          email: adminUser.email,
          name: adminUser.name,
          role: 'super_admin' as UserRole,
          authMethod: 'local_hmac',
          permissions: getRolePermissions('super_admin'),
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Standard admin passcode login (verifies env passcode or D1 claimed scrypt hash)
  if (action === 'admin_login') {
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (!passcode) {
      return NextResponse.json({ ok: false, error: 'Sandi admin wajib diisi.' }, { status: 400 });
    }

    let valid = false;
    if (envPass) {
      valid = verifyPassword(passcode, hashPassword(envPass));
    } else if (claimedHash) {
      valid = verifyPassword(passcode, claimedHash);
    }

    if (!valid) {
      return NextResponse.json({ ok: false, error: 'Sandi Super Admin tidak cocok.' }, { status: 401 });
    }

    const adminUser = users.find((u) => u.role === 'super_admin') ?? users[0];
    const token = signSessionToken({
      sub: adminUser.id,
      email: adminUser.email,
      name: adminUser.name,
      role: 'super_admin',
    });

    return NextResponse.json(
      {
        ok: true,
        token,
        user: {
          id: adminUser.id,
          email: adminUser.email,
          name: adminUser.name,
          role: 'super_admin' as UserRole,
          authMethod: 'local_hmac',
          permissions: getRolePermissions('super_admin'),
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Non-privileged VZ preview sign-in (strictly restricted to editor/contributor/member, NEVER super_admin)
  if (action === 'sso_preview') {
    const requestedRole = typeof body.role === 'string' ? body.role : 'contributor';
    if (!['editor', 'contributor', 'member'].includes(requestedRole)) {
      return NextResponse.json(
        { ok: false, error: 'Peran Super Admin wajib menggunakan autentikasi sandi admin atau SSO resmi.' },
        { status: 403 }
      );
    }
    const matched =
      users.find((u) => u.role === requestedRole && u.status === 'active') ??
      users.find((u) => u.role === 'contributor');

    if (!matched) {
      return NextResponse.json({ ok: false, error: 'Akun peran tidak tersedia.' }, { status: 404 });
    }

    const token = signSessionToken({
      sub: matched.id,
      email: matched.email,
      name: matched.name,
      role: matched.role,
    });

    return NextResponse.json(
      {
        ok: true,
        token,
        user: {
          id: matched.id,
          email: matched.email,
          name: matched.name,
          role: matched.role,
          authMethod: 'local_hmac',
          permissions: getRolePermissions(matched.role),
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json({ ok: false, error: 'Aksi autentikasi tidak dikenal.' }, { status: 400 });
}
