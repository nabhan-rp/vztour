import { NextRequest, NextResponse } from 'next/server';
import { readEdgeKvJson, writeEdgeKvJson } from '@/lib/d1-router';
import { listDestinationsPersistent, recordAnalyticsEventPersistent } from '@/lib/tour-repository';
import type { Destination } from '@/lib/types';

export const dynamic = 'force-dynamic';

const PUBLIC_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-VZ-Platform-Key',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: PUBLIC_CORS });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const scope = searchParams.get('scope')?.trim().toLowerCase();
  const category = searchParams.get('category')?.trim().toLowerCase();
  const q = searchParams.get('q')?.trim().toLowerCase();
  const forceWarm = searchParams.get('warm') === '1';

  const cacheKey = 'api:v1:destinations:all';
  let allDestinations: Destination[] | null = null;

  if (!forceWarm) {
    const cached = await readEdgeKvJson<Destination[]>(cacheKey);
    if (cached.data && cached.data.length > 0) {
      allDestinations = cached.data;
    }
  }

  if (!allDestinations) {
    const res = await listDestinationsPersistent();
    allDestinations = res.items;
    await writeEdgeKvJson(cacheKey, allDestinations, 900);
  }

  let results = allDestinations;
  if (scope === 'national' || scope === 'international') {
    results = results.filter((d) => d.scope === scope);
  }
  if (category && category !== 'all') {
    results = results.filter((d) => d.category === category);
  }
  if (q) {
    results = results.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.region.toLowerCase().includes(q) ||
        d.country.toLowerCase().includes(q) ||
        d.summaryId.toLowerCase().includes(q)
    );
  }

  await recordAnalyticsEventPersistent(
    'api_request',
    'GET /api/v1/destinations',
    '/api/v1/destinations',
    'guest',
    { count: results.length }
  );

  return NextResponse.json(
    {
      ok: true,
      total: results.length,
      data: results,
    },
    { status: 200, headers: PUBLIC_CORS }
  );
}
