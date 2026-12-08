import type { Destination, RssFeedItem, TravelArticle } from './types';

export interface CuratedRssSource {
  id: string;
  name: string;
  domain: string;
  url: string;
  category: string;
}

// Strict SSRF allowlist of trusted public tourism RSS feeds (vzgreen / vzfithealth aggregator pattern)
export const CURATED_TOURISM_RSS_SOURCES: CuratedRssSource[] = [
  {
    id: 'src-nomadicmatt',
    name: 'Nomadic Matt',
    domain: 'nomadicmatt.com',
    url: 'https://www.nomadicmatt.com/travel-blog/feed/',
    category: 'Tips Perjalanan',
  },
  {
    id: 'src-guardian-travel',
    name: 'The Guardian Travel',
    domain: 'theguardian.com',
    url: 'https://www.theguardian.com/uk/travel/rss',
    category: 'Internasional',
  },
  {
    id: 'src-antaranews-wisata',
    name: 'ANTARA Wisata',
    domain: 'antaranews.com',
    url: 'https://www.antaranews.com/rss/lifestyle-wisata.xml',
    category: 'Nasional',
  },
  {
    id: 'src-detik-travel',
    name: 'detikTravel',
    domain: 'travel.detik.com',
    url: 'https://travel.detik.com/rss',
    category: 'Nasional',
  },
];

const ALLOWED_RSS_HOSTS = new Set(CURATED_TOURISM_RSS_SOURCES.map((s) => new URL(s.url).hostname));

export function isAllowedRssUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_RSS_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(regex);
  return match ? decodeXmlEntities(match[1]) : '';
}

function extractAtomLink(block: string): string {
  const hrefMatch = block.match(/<link[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>/i);
  if (hrefMatch) return hrefMatch[1];
  return extractTag(block, 'link');
}

export function parseRssXml(xml: string, source: CuratedRssSource, maxItems = 8): RssFeedItem[] {
  const items: RssFeedItem[] = [];
  const itemMatches = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  const entryMatches = itemMatches.length > 0 ? itemMatches : xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];

  for (let i = 0; i < entryMatches.length && items.length < maxItems; i++) {
    const block = entryMatches[i];
    const title = extractTag(block, 'title');
    const rawLink = extractAtomLink(block);
    const pubDateRaw = extractTag(block, 'pubDate') || extractTag(block, 'published') || extractTag(block, 'updated');
    const summaryRaw = extractTag(block, 'description') || extractTag(block, 'summary') || extractTag(block, 'content');

    if (!title || !rawLink) continue;
    let safeLink = '';
    try {
      const parsed = new URL(rawLink);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
      safeLink = parsed.toString();
    } catch {
      continue;
    }

    const parsedDate = pubDateRaw && !Number.isNaN(Date.parse(pubDateRaw))
      ? new Date(pubDateRaw).toISOString()
      : new Date().toISOString();

    items.push({
      id: `${source.id}-${i}-${title.slice(0, 16).replace(/[^a-z0-9]/gi, '').toLowerCase()}`,
      title: title.slice(0, 180),
      link: safeLink,
      sourceName: source.name,
      sourceDomain: source.domain,
      publishedAt: parsedDate,
      summary: (summaryRaw || title).slice(0, 240),
      category: source.category,
    });
  }

  return items;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildInternalRssXml(
  baseUrl: string,
  articles: TravelArticle[],
  destinations: Destination[]
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const nowRfc = new Date().toUTCString();

  const articleItems = articles
    .filter((a) => a.status === 'published')
    .map((article) => {
      const link = `${cleanBase}/?section=blog&article=${encodeURIComponent(article.slug)}`;
      const pubDate = new Date(article.publishedAt).toUTCString();
      return [
        '    <item>',
        `      <title>${escapeXml(article.title)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
        `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
        `      <category>${escapeXml(article.category)}</category>`,
        `      <description>${escapeXml(article.excerpt)}</description>`,
        '    </item>',
      ].join('\n');
    });

  const destItems = destinations.slice(0, 8).map((dest) => {
    const link = `${cleanBase}/?section=map&dest=${encodeURIComponent(dest.slug)}`;
    return [
      '    <item>',
      `      <title>${escapeXml(`Destinasi: ${dest.name} (${dest.region}, ${dest.country})`)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `      <pubDate>${escapeXml(nowRfc)}</pubDate>`,
      `      <category>${escapeXml(dest.category)}</category>`,
      `      <description>${escapeXml(dest.summaryId)}</description>`,
      '    </item>',
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>VZ Tour — Eksplorasi Tempat Wisata &amp; Kepariwisatan</title>',
    `    <link>${escapeXml(cleanBase)}</link>`,
    `    <atom:link href="${escapeXml(`${cleanBase}/rss.xml`)}" rel="self" type="application/rss+xml" />`,
    '    <description>Artikel perjalanan UGC, panduan destinasi nasional hingga internasional, dan pembaruan peta wisata dari tour.vz.gay.</description>',
    '    <language>id-ID</language>',
    `    <lastBuildDate>${escapeXml(nowRfc)}</lastBuildDate>`,
    ...articleItems,
    ...destItems,
    '  </channel>',
    '</rss>',
  ].join('\n');
}

export function buildLlmsDocument(
  baseUrl: string,
  variant: 'summary' | 'full',
  destinations: Destination[],
  articles: TravelArticle[]
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const header = [
    '# VZ Tour (tour.vz.gay)',
    '',
    '> Portal eksplorasi tempat wisata dan wawasan kepariwisatan nasional hingga internasional dalam ekosistem vz.gay (PT Galeri Langkah Bahagia Yuwana / galbay). Terhubung dengan VZ Foods (foods.vz.gay), VZ Culture (culture.vz.gay), dan VZ Platform API (platform.vz.gay).',
    '',
    '## Core Public Capabilities',
    `- [Landing & Destination Directory](${cleanBase}/): Kurasi destinasi wisata alam, bahari, budaya, sejarah, dan kota nasional–internasional.`,
    `- [Blog & Artikel UGC VZ Tour](${cleanBase}/?section=blog): Panduan itinerary dan catatan lapangan internal maupun kontribusi komunitas.`,
    `- [Peta OpenStreetMap Kontributif](${cleanBase}/?section=map): Peta interaktif gratis berbasis OpenStreetMap yang meneruskan kontribusi titik wisata ke ekosistem OSM (Notes API & iD Editor).`,
    `- [Warta Wisata RSS](${cleanBase}/?section=rss): Agregator berita kepariwisatan eksternal lintas sumber tepercaya.`,
    `- [Agregator Tiket Perjalanan](${cleanBase}/?section=tickets): Pencarian dan pengarahan pemesanan tiket ke Traveloka, KAI, redBus, RedDoorz, Tiket.com, Booking.com, Klook, dan Rome2Rio.`,
    '',
    '## Machine-Readable Endpoints',
    `- Public REST API Index: ${cleanBase}/api/v1`,
    `- Destinations JSON: ${cleanBase}/api/v1/destinations`,
    `- Articles JSON: ${cleanBase}/api/v1/articles`,
    `- Ticket Redirect Builder JSON: ${cleanBase}/api/v1/tickets`,
    `- Outbound RSS 2.0 Feed: ${cleanBase}/rss.xml`,
    `- XML Sitemap: ${cleanBase}/sitemap.xml`,
    '',
  ];

  if (variant === 'summary') {
    return header.join('\n');
  }

  const destLines = [
    '## Featured Destinations Catalog',
    ...destinations.map(
      (d) =>
        `- **${d.name}** (${d.region}, ${d.country}) [${d.scope} · ${d.category}] — Koordinat: ${d.lat}, ${d.lng}. Estimasi ${d.itineraryDays} hari, musim terbaik ${d.bestSeason}. ${d.summaryId}`
    ),
    '',
    '## Published Travel Guides & UGC Articles',
    ...articles
      .filter((a) => a.status === 'published')
      .map(
        (a) =>
          `- **${a.title}** oleh ${a.authorName} (${a.sourceType.toUpperCase()}, ${a.region}, ${a.readMinutes} menit baca): ${a.excerpt}`
      ),
    '',
    '## Ecosystem Links',
    '- Portal Utama: https://vz.gay',
    '- Kuliner Nusantara & Global: https://foods.vz.gay',
    '- Edukasi Budaya Global: https://culture.vz.gay',
    '- Gerbang API Ekosistem: https://platform.vz.gay',
    '- Naungan: PT Galeri Langkah Bahagia Yuwana (galbay) · jajanserver.com',
  ];

  return [...header, ...destLines].join('\n');
}
