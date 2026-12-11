import { NextRequest, NextResponse } from 'next/server';
import {
  checkApiRateLimit,
  OIDC_SESSION_COOKIE_NAME,
  validateApiRequestSecurity,
  VZ_CLIENT_HEADER_NAME,
} from '@/lib/vz-oidc';
import { getCloudflareEnv, isValidMediaObjectKey } from '@/lib/d1-router';
import {
  buildOsmIdEditorUrl,
  buildOsmNoteText,
  getOsmNotesApiEndpoint,
  normalizeOsmTag,
  validateOsmContribution,
} from '@/lib/osm-helpers';
import {
  createOsmContributionPersistent,
  listOsmContributionsPersistent,
  recordAnalyticsEventPersistent,
  verifyRequestActor,
} from '@/lib/tour-repository';
import type { DestinationCategory, OsmContribution } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ALLOWED_CATEGORIES = new Set<DestinationCategory>(['alam', 'budaya', 'kota', 'sejarah', 'bahari']);

function sanitizeOptionalPhotoUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/api/media/')) {
    const key = trimmed.slice('/api/media/'.length);
    return isValidMediaObjectKey(key) ? trimmed : undefined;
  }
  return undefined;
}

export async function GET() {
  const cfEnv = getCloudflareEnv();
  const osmMode = (cfEnv.OSM_CONTRIBUTE_MODE || process.env.OSM_CONTRIBUTE_MODE) === 'production'
    ? 'production'
    : 'sandbox';
  const { items } = await listOsmContributionsPersistent();
  return NextResponse.json({
    ok: true,
    total: items.length,
    osmMode,
    data: items,
  });
}

export async function POST(req: NextRequest) {
  const clientIp =
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local';
  const rate = checkApiRateLimit(`osm_post:${clientIp}`, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Terlalu banyak kiriman lokasi dalam 1 menit.' },
      { status: 429 }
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
    return NextResponse.json({ ok: false, error: security.reason || 'Forbidden' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const actor = await verifyRequestActor(
    req.headers.get('authorization'),
    undefined,
    req.cookies.get(OIDC_SESSION_COOKIE_NAME)?.value
  );
  const rawCategory =
    typeof body.category === 'string' ? (body.category.toLowerCase() as DestinationCategory) : 'alam';
  const category: DestinationCategory = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : 'alam';

  const input = {
    name: typeof body.name === 'string' ? body.name.trim() : '',
    category,
    lat: Number(body.lat),
    lng: Number(body.lng),
    description: typeof body.description === 'string' ? body.description.trim() : '',
    region: typeof body.region === 'string' ? body.region.trim().slice(0, 80) : 'Indonesia',
    contributorName:
      actor?.name ||
      (typeof body.contributorName === 'string' ? body.contributorName.trim().slice(0, 60) : 'Kontributor VZ Tour'),
    osmTag: typeof body.osmTag === 'string' ? body.osmTag : undefined,
  };

  const validation = validateOsmContribution(input);
  if (!validation.valid) {
    return NextResponse.json({ ok: false, error: validation.error }, { status: 400 });
  }

  const photoUrl = sanitizeOptionalPhotoUrl(body.photoUrl);
  const osmTag = normalizeOsmTag(category, input.osmTag);
  const osmIdEditorUrl = buildOsmIdEditorUrl(input.lat, input.lng, input.name, osmTag);
  const pushToOsm = body.pushToOsm !== false;

  const cfEnv = getCloudflareEnv();
  const osmModeRaw = cfEnv.OSM_CONTRIBUTE_MODE || process.env.OSM_CONTRIBUTE_MODE;
  const osmEndpoint = getOsmNotesApiEndpoint(osmModeRaw);

  let upstreamStatus: OsmContribution['upstreamStatus'] = 'id-editor-ready';
  let osmNoteId: number | undefined;
  let osmNoteUrl: string | undefined;

  if (pushToOsm) {
    try {
      const noteText = buildOsmNoteText(input, osmTag);
      const formParams = new URLSearchParams({
        lat: input.lat.toFixed(6),
        lon: input.lng.toFixed(6),
        text: noteText,
      });

      const upstreamRes = await fetch(osmEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'VZTourContributor/1.0 (+https://tour.vz.gay)',
        },
        body: formParams.toString(),
        signal: AbortSignal.timeout(5000),
      });

      if (upstreamRes.ok) {
        const osmJson = (await upstreamRes.json()) as { properties?: { id?: number } };
        osmNoteId = osmJson?.properties?.id;
        const baseHost =
          osmModeRaw === 'production'
            ? 'https://www.openstreetmap.org'
            : 'https://master.apis.dev.openstreetmap.org';
        osmNoteUrl = osmNoteId ? `${baseHost}/note/${osmNoteId}` : `${baseHost}/?mlat=${input.lat}&mlon=${input.lng}`;
        upstreamStatus = 'submitted-osm-note';
      }
    } catch {
      upstreamStatus = 'id-editor-ready';
    }
  } else {
    upstreamStatus = 'local-saved';
  }

  const contribution: OsmContribution = {
    id: `osm-${Date.now().toString(36)}`,
    name: input.name,
    category,
    osmTag,
    lat: Number(input.lat.toFixed(6)),
    lng: Number(input.lng.toFixed(6)),
    description: input.description,
    region: input.region || 'Indonesia',
    contributorName: input.contributorName || 'Kontributor VZ Tour',
    photoUrl,
    createdAt: new Date().toISOString(),
    upstreamStatus,
    osmEndpoint,
    osmNoteId,
    osmNoteUrl,
    osmIdEditorUrl,
  };

  await createOsmContributionPersistent(contribution, actor?.sub);
  await recordAnalyticsEventPersistent(
    upstreamStatus === 'submitted-osm-note' ? 'osm_upstream_push' : 'map_pin_add',
    `Peta: ${contribution.name} (${contribution.osmTag})`,
    '/peta',
    actor?.role ?? 'contributor'
  );

  return NextResponse.json({ ok: true, data: contribution }, { status: 201 });
}
