import { NextRequest, NextResponse } from 'next/server';
import {
  checkApiRateLimit,
  OIDC_SESSION_COOKIE_NAME,
  validateApiRequestSecurity,
  VZ_CLIENT_HEADER_NAME,
} from '@/lib/vz-oidc';
import { isValidMediaObjectKey } from '@/lib/d1-router';
import {
  createArticlePersistent,
  listArticlesPersistent,
  recordAnalyticsEventPersistent,
  verifyRequestActor,
} from '@/lib/tour-repository';
import type { DestinationCategory, TravelArticle } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ALLOWED_CATEGORIES = new Set(['alam', 'budaya', 'kota', 'sejarah', 'bahari', 'itinerary', 'tips']);

function sanitizeCoverImage(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/api/media/')) {
    const key = trimmed.slice('/api/media/'.length);
    return isValidMediaObjectKey(key) ? trimmed : undefined;
  }
  if (trimmed.startsWith('/images/') && !trimmed.includes('..')) {
    return trimmed;
  }
  return undefined;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const sourceType = searchParams.get('sourceType')?.trim().toLowerCase();
  const category = searchParams.get('category')?.trim().toLowerCase();

  const { items: allArticles } = await listArticlesPersistent();
  let items = allArticles;

  if (sourceType === 'editorial' || sourceType === 'ugc') {
    items = items.filter((a) => a.sourceType === sourceType);
  }
  if (category && category !== 'all') {
    items = items.filter((a) => a.category === category);
  }

  return NextResponse.json({
    ok: true,
    total: items.length,
    data: items,
  });
}

export async function POST(req: NextRequest) {
  const clientIp =
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local';
  const rate = checkApiRateLimit(`articles_post:${clientIp}`, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Terlalu banyak kiriman artikel dalam 1 menit.' },
      { status: 429 }
    );
  }

  const security = validateApiRequestSecurity({
    method: 'POST',
    originHeader: req.headers.get('origin'),
    hostHeader: req.headers.get('x-forwarded-host') || req.headers.get('host'),
    requestedWithHeader: req.headers.get(VZ_CLIENT_HEADER_NAME),
    requireCustomHeader: false,
  });
  if (!security.ok) {
    return NextResponse.json({ ok: false, error: security.reason || 'Forbidden' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Format payload JSON tidak valid.' }, { status: 400 });
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const excerpt = typeof body.excerpt === 'string' ? body.excerpt.trim() : '';
  const content = typeof body.body === 'string' ? body.body.trim() : '';
  const region = typeof body.region === 'string' ? body.region.trim() : '';
  const authorName = typeof body.authorName === 'string' ? body.authorName.trim() : '';
  const rawCategory = typeof body.category === 'string' ? body.category.trim().toLowerCase() : 'itinerary';
  const coverImage = sanitizeCoverImage(body.coverImage);

  if (title.length < 6 || title.length > 160) {
    return NextResponse.json({ ok: false, error: 'Judul artikel harus 6–160 karakter.' }, { status: 400 });
  }
  if (content.length < 30 || content.length > 8000) {
    return NextResponse.json({ ok: false, error: 'Isi artikel minimal 30 karakter.' }, { status: 400 });
  }
  if (!region || region.length > 80) {
    return NextResponse.json(
      { ok: false, error: 'Wilayah/destinasi wajib diisi (maks 80 karakter).' },
      { status: 400 }
    );
  }

  const actor = await verifyRequestActor(
    req.headers.get('authorization'),
    undefined,
    req.cookies.get(OIDC_SESSION_COOKIE_NAME)?.value
  );
  const isEditorial = actor && (actor.role === 'super_admin' || actor.role === 'editor');
  const safeCategory = (ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : 'itinerary') as
    | DestinationCategory
    | 'itinerary'
    | 'tips';

  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .slice(0, 64) +
    '-' +
    Date.now().toString(36);

  const wordCount = content.split(/\s+/).filter(Boolean).length;
  const readMinutes = Math.max(1, Math.min(20, Math.ceil(wordCount / 180)));

  const resolvedAuthor = actor?.name || authorName || 'Kontributor Komunitas';
  const resolvedHandle = `@${resolvedAuthor.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18) || 'vztour'}`;

  const article: TravelArticle = {
    id: `art-${Date.now().toString(36)}`,
    slug,
    title,
    excerpt: excerpt || `${content.slice(0, 150)}${content.length > 150 ? '…' : ''}`,
    body: content,
    authorName: resolvedAuthor.slice(0, 60),
    authorHandle: resolvedHandle,
    authorRole: actor?.role ?? 'contributor',
    category: safeCategory,
    region,
    readMinutes,
    publishedAt: new Date().toISOString(),
    sourceType: isEditorial ? 'editorial' : 'ugc',
    coverImage,
    views: 1,
    status: 'published',
  };

  await createArticlePersistent(article, actor?.sub);
  await recordAnalyticsEventPersistent(
    'article_publish',
    `Terbit: ${article.title}`,
    '/blog',
    actor?.role ?? 'contributor'
  );

  return NextResponse.json({ ok: true, data: article }, { status: 201 });
}
