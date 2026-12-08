import { NextResponse } from 'next/server';
import { buildLlmsDocument } from './rss-parser';
import { getStore } from './server-store';

export function resolvePublicBaseUrl(requestUrl?: string): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && !envUrl.includes('MY_APP_URL')) {
    return envUrl.replace(/\/+$/, '');
  }
  if (requestUrl) {
    try {
      return new URL(requestUrl).origin;
    } catch {
      // fall through
    }
  }
  return 'https://tour.vz.gay';
}

export function createCrawlerTextResponse(requestUrl: string, variant: 'summary' | 'full'): NextResponse {
  const store = getStore();
  const baseUrl = resolvePublicBaseUrl(requestUrl);
  const body = buildLlmsDocument(baseUrl, variant, store.destinations, store.articles);
  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
      'X-Robots-Tag': 'all',
    },
  });
}
