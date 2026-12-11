import { NextRequest, NextResponse } from 'next/server';
import { OIDC_SESSION_COOKIE_NAME } from '@/lib/vz-oidc';
import {
  getAnalyticsSnapshotPersistent,
  recordAnalyticsEventPersistent,
  verifyRequestActor,
} from '@/lib/tour-repository';
import type { AnalyticsEventType, UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ALLOWED_EVENTS = new Set<AnalyticsEventType>([
  'page_view',
  'article_read',
  'article_publish',
  'map_pin_add',
  'osm_upstream_push',
  'ticket_redirect',
  'rss_refresh',
  'api_request',
]);

export async function GET() {
  const snapshot = await getAnalyticsSnapshotPersistent();
  return NextResponse.json(
    {
      ok: true,
      timestamp: new Date().toISOString(),
      data: snapshot,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Payload tidak valid.' }, { status: 400 });
  }

  const rawType = typeof body.type === 'string' ? (body.type as AnalyticsEventType) : 'page_view';
  if (!ALLOWED_EVENTS.has(rawType)) {
    return NextResponse.json({ ok: false, error: 'Tipe analitik tidak dikenali.' }, { status: 400 });
  }

  const label = typeof body.label === 'string' ? body.label.trim() : rawType;
  const path = typeof body.path === 'string' ? body.path.trim() : '/';
  const actor = await verifyRequestActor(
    req.headers.get('authorization'),
    undefined,
    req.cookies.get(OIDC_SESSION_COOKIE_NAME)?.value
  );
  const actorRole: UserRole | 'guest' = actor?.role ?? 'guest';

  const meta: Record<string, string | number> = {};
  if (body.meta && typeof body.meta === 'object') {
    for (const [k, v] of Object.entries(body.meta as Record<string, unknown>)) {
      if (typeof v === 'string' || typeof v === 'number') {
        meta[k.slice(0, 32)] = typeof v === 'string' ? v.slice(0, 64) : v;
      }
    }
  }

  const recorded = await recordAnalyticsEventPersistent(rawType, label, path, actorRole, meta);
  const snapshot = await getAnalyticsSnapshotPersistent();
  return NextResponse.json({ ok: true, event: recorded, snapshot });
}
