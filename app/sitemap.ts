import type { MetadataRoute } from 'next';
import { resolvePublicBaseUrl } from '@/lib/crawler-response';
import { getStore } from '@/lib/server-store';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = resolvePublicBaseUrl();
  const store = getStore();
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: `${baseUrl}/?section=blog`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/?section=rss`, lastModified: now, changeFrequency: 'hourly', priority: 0.85 },
    { url: `${baseUrl}/?section=map`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/?section=tickets`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${baseUrl}/rss.xml`, lastModified: now, changeFrequency: 'hourly', priority: 0.7 },
    { url: `${baseUrl}/llms.txt`, lastModified: now, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${baseUrl}/llms-full.txt`, lastModified: now, changeFrequency: 'weekly', priority: 0.6 },
  ];

  const destinationEntries: MetadataRoute.Sitemap = store.destinations.map((dest) => ({
    url: `${baseUrl}/?section=map&dest=${encodeURIComponent(dest.slug)}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.75,
  }));

  const articleEntries: MetadataRoute.Sitemap = store.articles
    .filter((a) => a.status === 'published')
    .map((article) => ({
      url: `${baseUrl}/?section=blog&article=${encodeURIComponent(article.slug)}`,
      lastModified: new Date(article.publishedAt),
      changeFrequency: 'weekly',
      priority: 0.8,
    }));

  return [...staticEntries, ...destinationEntries, ...articleEntries];
}
