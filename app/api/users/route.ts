import { NextRequest, NextResponse } from 'next/server';
import {
  checkApiRateLimit,
  OIDC_SESSION_COOKIE_NAME,
  validateApiRequestSecurity,
  VZ_CLIENT_HEADER_NAME,
} from '@/lib/vz-oidc';
import { getRolePermissions } from '@/lib/rbac-auth';
import {
  createManagedUserPersistent,
  listManagedUsersPersistent,
  updateManagedUserPersistent,
  verifyRequestActor,
} from '@/lib/tour-repository';
import type { ManagedUser, UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

const VALID_ROLES = new Set<UserRole>(['super_admin', 'editor', 'contributor', 'member']);
const VALID_STATUSES = new Set<ManagedUser['status']>(['active', 'invited', 'suspended']);

function extractClientIp(req: NextRequest): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local'
  );
}

export async function GET(req: NextRequest) {
  const actor = await verifyRequestActor(
    req.headers.get('authorization'),
    undefined,
    req.cookies.get(OIDC_SESSION_COOKIE_NAME)?.value
  );
  const canSeeEmails = actor ? getRolePermissions(actor.role).canManageUsers : false;
  const { items } = await listManagedUsersPersistent();

  // Mask user emails for non-admin callers to protect PII
  const users = items.map((u) => ({
    ...u,
    email: canSeeEmails ? u.email : `${u.handle}@vz.gay`,
  }));

  return NextResponse.json(
    {
      ok: true,
      total: users.length,
      canManage: canSeeEmails,
      data: users,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rate = checkApiRateLimit(`users_patch:${clientIp}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: 'Batas permintaan terlampaui.' }, { status: 429 });
  }

  const security = validateApiRequestSecurity({
    method: 'PATCH',
    originHeader: req.headers.get('origin'),
    hostHeader: req.headers.get('x-forwarded-host') || req.headers.get('host'),
    requestedWithHeader: req.headers.get(VZ_CLIENT_HEADER_NAME),
    requireCustomHeader: false,
  });
  if (!security.ok) {
    return NextResponse.json({ ok: false, error: security.reason || 'Forbidden' }, { status: 403 });
  }

  const actor = await verifyRequestActor(
    req.headers.get('authorization'),
    undefined,
    req.cookies.get(OIDC_SESSION_COOKIE_NAME)?.value
  );
  if (!actor || !getRolePermissions(actor.role).canManageUsers) {
    return NextResponse.json(
      { ok: false, error: 'Hanya Super Admin terautentikasi yang dapat mengubah peran pengguna.' },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
  const role = typeof body.role === 'string' ? (body.role as UserRole) : undefined;
  const status = typeof body.status === 'string' ? (body.status as ManagedUser['status']) : undefined;

  if (role && !VALID_ROLES.has(role)) {
    return NextResponse.json({ ok: false, error: 'Peran tidak valid.' }, { status: 400 });
  }
  if (status && !VALID_STATUSES.has(status)) {
    return NextResponse.json({ ok: false, error: 'Status pengguna tidak valid.' }, { status: 400 });
  }

  const updated = await updateManagedUserPersistent(userId, { role, status });
  if (!updated) {
    return NextResponse.json({ ok: false, error: 'Pengguna tidak ditemukan.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, data: updated }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rate = checkApiRateLimit(`users_post:${clientIp}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: 'Batas permintaan terlampaui.' }, { status: 429 });
  }

  const security = validateApiRequestSecurity({
    method: 'POST',
    originHeader: req.headers.get('origin'),
    hostHeader: req.headers.get('x-forwarded-host') || req.headers.get('host'),
    requestedWithHeader: req.headers.get(VZ_CLIENT_HEADER_NAME),
    requireCustomHeader: false,
  });
  if (!security.ok) {
    return NextResponse.json({ ok: false, error: security.reason || 'Forbidden' }, { status: 403 });
  }

  const actor = await verifyRequestActor(
    req.headers.get('authorization'),
    undefined,
    req.cookies.get(OIDC_SESSION_COOKIE_NAME)?.value
  );
  if (!actor || !getRolePermissions(actor.role).canManageUsers) {
    return NextResponse.json(
      { ok: false, error: 'Hanya Super Admin terautentikasi yang dapat mengundang pengguna baru.' },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const role = typeof body.role === 'string' ? (body.role as UserRole) : 'contributor';

  if (name.length < 2 || name.length > 60) {
    return NextResponse.json({ ok: false, error: 'Nama pengguna harus 2–60 karakter.' }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ ok: false, error: 'Format alamat email tidak valid.' }, { status: 400 });
  }
  if (!VALID_ROLES.has(role)) {
    return NextResponse.json({ ok: false, error: 'Peran pengguna tidak valid.' }, { status: 400 });
  }

  const { items: existingUsers } = await listManagedUsersPersistent();
  if (existingUsers.some((u) => u.email.toLowerCase() === email)) {
    return NextResponse.json({ ok: false, error: 'Email tersebut sudah terdaftar.' }, { status: 409 });
  }

  const newUser: ManagedUser = {
    id: `usr-${Date.now().toString(36)}`,
    name,
    email,
    handle: `@${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) || 'member'}`,
    role,
    status: 'invited',
    articlesCount: 0,
    mapContributionsCount: 0,
    lastActiveAt: new Date().toISOString(),
    ssoProvider: 'vz-accounts',
  };

  await createManagedUserPersistent(newUser);
  return NextResponse.json(
    { ok: true, data: newUser },
    { status: 201, headers: { 'Cache-Control': 'no-store' } }
  );
}
