import { NextRequest, NextResponse } from 'next/server';
import { resolvePublicBaseUrl } from '@/lib/crawler-response';
import { recordAnalyticsEventPersistent } from '@/lib/tour-repository';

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
  const baseUrl = resolvePublicBaseUrl(req.url);
  await recordAnalyticsEventPersistent('api_request', 'GET /api/v1', '/api/v1', 'guest');

  return NextResponse.json(
    {
      service: 'VZ Tour Public API',
      domain: 'tour.vz.gay',
      ecosystemGateway: 'platform.vz.gay',
      status: 'ready',
      endpoints: {
        destinations: `${baseUrl}/api/v1/destinations`,
        articles: `${baseUrl}/api/v1/articles`,
        tickets: `${baseUrl}/api/v1/tickets`,
        tourismRssFeed: `${baseUrl}/api/rss-feed`,
        mediaUpload: `${baseUrl}/api/media/upload`,
        authSession: `${baseUrl}/api/auth/session`,
        outboundRssXml: `${baseUrl}/rss.xml`,
        sitemapXml: `${baseUrl}/sitemap.xml`,
        llmsTxt: `${baseUrl}/llms.txt`,
        llmsFullTxt: `${baseUrl}/llms-full.txt`,
      },
      relatedServices: {
        portal: 'https://vz.gay',
        foods: 'https://foods.vz.gay',
        culture: 'https://culture.vz.gay',
        platform: 'https://platform.vz.gay',
      },
    },
    { status: 200, headers: PUBLIC_CORS }
  );
}
