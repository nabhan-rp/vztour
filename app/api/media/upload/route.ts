import { NextRequest, NextResponse } from 'next/server';
import {
  checkApiRateLimit,
  OIDC_SESSION_COOKIE_NAME,
  validateApiRequestSecurity,
  VZ_CLIENT_HEADER_NAME,
} from '@/lib/vz-oidc';
import {
  buildSafeMediaObjectKey,
  storeTourMediaObject,
  validateImageUpload,
} from '@/lib/d1-router';
import { recordMediaObjectMetaPersistent, verifyRequestActor } from '@/lib/tour-repository';

export const dynamic = 'force-dynamic';

function extractClientIp(req: NextRequest): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local'
  );
}

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rate = checkApiRateLimit(`media_upload:${clientIp}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Terlalu banyak unggahan foto dalam 1 menit. Coba sesaat lagi.' },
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
      { ok: false, error: security.reason || 'Permintaan unggahan ditolak.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Format unggahan multipart/form-data tidak valid.' },
      { status: 400 }
    );
  }

  const fileEntry = formData.get('file');
  if (!(fileEntry instanceof File)) {
    return NextResponse.json({ ok: false, error: 'Berkas foto wajib dilampirkan.' }, { status: 400 });
  }

  const rawScope = String(formData.get('scope') || 'ugc').trim().toLowerCase();
  const scope: 'ugc' | 'osm' | 'destination' =
    rawScope === 'osm' || rawScope === 'destination' ? rawScope : 'ugc';

  const arrayBuffer = await fileEntry.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const validation = validateImageUpload(bytes, fileEntry.type || '');
  if (!validation.ok) {
    return NextResponse.json({ ok: false, error: validation.error }, { status: 400 });
  }

  const actor = await verifyRequestActor(
    req.headers.get('authorization'),
    undefined,
    req.cookies.get(OIDC_SESSION_COOKIE_NAME)?.value
  );
  const uploadedBy = actor ? `${actor.name} (${actor.role})` : 'Kontributor VZ Tour';
  const objectKey = buildSafeMediaObjectKey(scope, validation.extension);

  const stored = await storeTourMediaObject({
    objectKey,
    bytes,
    contentType: validation.contentType,
    uploadedBy,
  });

  const createdAt = new Date().toISOString();
  const sanitizedOriginalName = (fileEntry.name || `photo.${validation.extension}`)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80);

  await recordMediaObjectMetaPersistent({
    objectKey,
    originalName: sanitizedOriginalName,
    contentType: validation.contentType,
    sizeBytes: validation.sizeBytes,
    scope,
    uploadedBy,
    storageBackend: stored.storageBackend,
    publicUrl: stored.publicUrl,
    createdAt,
  });

  return NextResponse.json(
    {
      ok: true,
      media: {
        objectKey,
        originalName: sanitizedOriginalName,
        contentType: validation.contentType,
        sizeBytes: validation.sizeBytes,
        scope,
        storageBackend: stored.storageBackend,
        publicUrl: stored.publicUrl,
        createdAt,
      },
    },
    { status: 201, headers: { 'Cache-Control': 'no-store' } }
  );
}
