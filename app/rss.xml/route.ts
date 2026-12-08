import { NextRequest, NextResponse } from 'next/server';
import { resolvePublicBaseUrl } from '@/lib/crawler-response';
import { buildInternalRssXml } from '@/lib/rss-parser';
import { listArticlesPersistent, listDestinationsPersistent } from '@/lib/tour-repository';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const [articlesRes, destinationsRes] = await Promise.all([
    listArticlesPersistent(),
    listDestinationsPersistent(),
  ]);
  const baseUrl = resolvePublicBaseUrl(req.url);
  const xml = buildInternalRssXml(baseUrl, articlesRes.items, destinationsRes.items);

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
    },
  });
}
