import { NextRequest } from 'next/server';
import { createCrawlerTextResponse } from '@/lib/crawler-response';

export async function GET(req: NextRequest) {
  return createCrawlerTextResponse(req.url, 'summary');
}
