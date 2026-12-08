import { NextRequest, NextResponse } from 'next/server';
import { recordAnalyticsEvent } from '@/lib/server-store';
import { buildTicketOffers } from '@/lib/ticket-engine';
import type { TicketCategory } from '@/lib/types';

const VALID_CATEGORIES = new Set<TicketCategory>(['flight', 'train', 'bus', 'hotel', 'attraction']);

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
  const rawCat = (searchParams.get('category') ?? 'train').toLowerCase() as TicketCategory;
  const category: TicketCategory = VALID_CATEGORIES.has(rawCat) ? rawCat : 'train';
  const origin = searchParams.get('origin') ?? 'Jakarta';
  const destination = searchParams.get('destination') ?? 'Malang';
  const date = searchParams.get('date') ?? new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const guests = Number(searchParams.get('guests') ?? '1');

  const offers = buildTicketOffers({ category, origin, destination, date, guests });
  recordAnalyticsEvent('api_request', `Ticket search: ${category} ${origin}→${destination}`, '/api/v1/tickets', 'guest');

  return NextResponse.json(
    {
      ok: true,
      query: { category, origin, destination, date, guests: Number.isFinite(guests) ? guests : 1 },
      total: offers.length,
      data: offers,
    },
    { status: 200, headers: PUBLIC_CORS }
  );
}
