import type { MetadataRoute } from 'next';
import { resolvePublicBaseUrl } from '@/lib/crawler-response';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = resolvePublicBaseUrl();
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/rss.xml',
          '/sitemap.xml',
          '/llms',
          '/llms.txt',
          '/llms-full',
          '/llms-full.txt',
          '/llvm',
          '/llvm.txt',
          '/llvm-full',
          '/llvm-full.txt',
          '/api/v1/',
        ],
        disallow: ['/api/auth', '/api/users'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
