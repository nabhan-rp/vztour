import { NextRequest, NextResponse } from 'next/server';
import { checkApiRateLimit } from '@/lib/auth0-config';
import { readEdgeKvJson, writeEdgeKvJson } from '@/lib/d1-router';
import { CURATED_TOURISM_RSS_SOURCES, isAllowedRssUrl, parseRssXml } from '@/lib/rss-parser';
import { FALLBACK_RSS_ITEMS } from '@/lib/seed-data';
import { recordAnalyticsEventPersistent } from '@/lib/tour-repository';
import type { RssFeedItem } from '@/lib/types';

export const dynamic = 'force-dynamic';

interface CachedRssPayload {
  mode: 'live' | 'curated-fallback';
  cachedAt: string;
  items: RssFeedItem[];
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const sourceFilter = searchParams.get('source')?.trim().toLowerCase() || 'all';
  const forceWarm = searchParams.get('warm') === '1' || searchParams.get('refresh') === '1';

  const clientIp =
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local';
  const rate = checkApiRateLimit(`rss_get:${clientIp}`, 40, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Terlalu banyak permintaan pembaruan RSS. Coba sesaat lagi.' },
      { status: 429 }
    );
  }

  const cacheKey = `rss:tourism:v1:${sourceFilter}`;
  if (!forceWarm) {
    const cached = await readEdgeKvJson<CachedRssPayload>(cacheKey);
    if (cached.data && cached.data.items.length > 0) {
      return NextResponse.json({
        ok: true,
        mode: cached.data.mode,
        cache: cached.layer,
        cachedAt: cached.data.cachedAt,
        sources: CURATED_TOURISM_RSS_SOURCES.map(({ id, name, domain, category }) => ({
          id,
          name,
          domain,
          category,
        })),
        total: cached.data.items.length,
        data: cached.data.items,
      });
    }
  }

  const targetSources =
    sourceFilter !== 'all'
      ? CURATED_TOURISM_RSS_SOURCES.filter((s) => s.id === sourceFilter || s.domain.includes(sourceFilter))
      : CURATED_TOURISM_RSS_SOURCES;

  const fetchedResults = await Promise.allSettled(
    targetSources.map(async (source) => {
      if (!isAllowedRssUrl(source.url)) return [] as RssFeedItem[];
      const res = await fetch(source.url, {
        headers: {
          'User-Agent': 'VZTourRSS/1.0 (+https://tour.vz.gay)',
          Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
        },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return [] as RssFeedItem[];
      const xml = await res.text();
      return parseRssXml(xml, source, 6);
    })
  );

  const liveItems: RssFeedItem[] = [];
  for (const result of fetchedResults) {
    if (result.status === 'fulfilled') {
      liveItems.push(...result.value);
    }
  }

  const mode: 'live' | 'curated-fallback' = liveItems.length > 0 ? 'live' : 'curated-fallback';
  const combined =
    liveItems.length > 0
      ? liveItems.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 18)
      : FALLBACK_RSS_ITEMS;

  const cachedAt = new Date().toISOString();
  const cacheLayer = await writeEdgeKvJson<CachedRssPayload>(
    cacheKey,
    { mode, cachedAt, items: combined },
    900
  );

  await recordAnalyticsEventPersistent(
    'rss_refresh',
    `Warta RSS Wisata (${mode === 'live' ? 'live' : 'cached'})`,
    '/api/rss-feed',
    'guest'
  );

  return NextResponse.json({
    ok: true,
    mode,
    cache: cacheLayer,
    cachedAt,
    sources: CURATED_TOURISM_RSS_SOURCES.map(({ id, name, domain, category }) => ({
      id,
      name,
      domain,
      category,
    })),
    total: combined.length,
    data: combined,
  });
}
