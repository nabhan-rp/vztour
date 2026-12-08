'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import { BookOpen, ExternalLink, ImagePlus, PenSquare, RefreshCw, Rss, Trash2, X } from 'lucide-react';
import type { DestinationCategory, Locale, RssFeedItem, TravelArticle } from '@/lib/types';

interface BlogAndRssSectionProps {
  locale: Locale;
  initialSubTab?: 'blog' | 'rss';
  articles: TravelArticle[];
  rssItems: RssFeedItem[];
  rssMode: 'live' | 'curated-fallback';
  rssLoading: boolean;
  onRefreshRss: () => Promise<void>;
  onPublishArticle: (payload: {
    title: string;
    region: string;
    category: DestinationCategory | 'itinerary' | 'tips';
    authorName: string;
    excerpt: string;
    body: string;
    coverImage?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onArticleRead: (article: TravelArticle) => void;
  defaultAuthorName?: string;
  authToken?: string | null;
  initialArticleId?: string;
}

export function BlogAndRssSection({
  locale,
  initialSubTab = 'blog',
  articles,
  rssItems,
  rssMode,
  rssLoading,
  onRefreshRss,
  onPublishArticle,
  onArticleRead,
  defaultAuthorName = '',
  authToken = null,
  initialArticleId,
}: BlogAndRssSectionProps) {
  const [subTab, setSubTab] = useState<'blog' | 'rss'>(initialSubTab);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'editorial' | 'ugc'>('all');
  const [rssSourceFilter, setRssSourceFilter] = useState<string>('all');
  const [activeArticle, setActiveArticle] = useState<TravelArticle | null>(
    () => articles.find((a) => a.id === initialArticleId) ?? null
  );
  const [composerOpen, setComposerOpen] = useState(false);

  // Composer form state
  const [title, setTitle] = useState('');
  const [region, setRegion] = useState('');
  const [category, setCategory] = useState<DestinationCategory | 'itinerary' | 'tips'>('itinerary');
  const [authorName, setAuthorName] = useState(defaultAuthorName);
  const [excerpt, setExcerpt] = useState('');
  const [body, setBody] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [publishNotice, setPublishNotice] = useState('');

  const filteredArticles = useMemo(() => {
    if (sourceFilter === 'all') return articles;
    return articles.filter((a) => a.sourceType === sourceFilter);
  }, [articles, sourceFilter]);

  const rssSources = useMemo(() => {
    const names = Array.from(new Set(rssItems.map((i) => i.sourceName)));
    return names;
  }, [rssItems]);

  const filteredRss = useMemo(() => {
    if (rssSourceFilter === 'all') return rssItems;
    return rssItems.filter((item) => item.sourceName === rssSourceFilter);
  }, [rssItems, rssSourceFilter]);

  const handleOpenArticle = (article: TravelArticle) => {
    setActiveArticle(article);
    onArticleRead(article);
  };

  const handleUploadCoverPhoto = async (file: File | null) => {
    if (!file) return;
    setSubmitError('');
    setUploadingCover(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('scope', 'ugc');
      const headers: HeadersInit = { 'X-Requested-With': 'VZ-Tour-Client' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/media/upload', {
        method: 'POST',
        headers,
        body: formData,
      });
      const json = (await res.json()) as {
        ok: boolean;
        media?: { publicUrl: string };
        error?: string;
      };
      if (!res.ok || !json.ok || !json.media?.publicUrl) {
        setSubmitError(json.error ?? 'Gagal mengunggah foto sampul.');
        return;
      }
      setCoverImageUrl(json.media.publicUrl);
    } catch {
      setSubmitError('Gagal mengunggah foto ke penyimpanan media.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSubmitArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setPublishNotice('');

    if (title.trim().length < 6) {
      setSubmitError(locale === 'id' ? 'Judul artikel minimal 6 karakter.' : 'Title must be at least 6 characters.');
      return;
    }
    if (!region.trim()) {
      setSubmitError(locale === 'id' ? 'Wilayah atau destinasi wajib diisi.' : 'Region or destination is required.');
      return;
    }
    if (body.trim().length < 30) {
      setSubmitError(locale === 'id' ? 'Isi artikel minimal 30 karakter.' : 'Article body must be at least 30 characters.');
      return;
    }

    setSubmitting(true);
    const res = await onPublishArticle({
      title: title.trim(),
      region: region.trim(),
      category,
      authorName: authorName.trim() || defaultAuthorName || 'Kontributor Komunitas',
      excerpt: excerpt.trim(),
      body: body.trim(),
      coverImage: coverImageUrl || undefined,
    });
    setSubmitting(false);

    if (!res.ok) {
      setSubmitError(res.error ?? 'Gagal menerbitkan artikel.');
      return;
    }

    setTitle('');
    setRegion('');
    setExcerpt('');
    setBody('');
    setCoverImageUrl('');
    setComposerOpen(false);
    setPublishNotice(
      locale === 'id'
        ? 'Artikel UGC berhasil diterbitkan ke katalog VZ Tour dan otomatis tersedia di umpan /rss.xml.'
        : 'UGC article published to VZ Tour and syndicated to /rss.xml.'
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-Tab Segmented Switcher */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between dark:border-[#242936]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {subTab === 'blog'
              ? locale === 'id'
                ? 'Blog & Artikel Perjalanan VZ Tour (Internal & UGC)'
                : 'VZ Tour Travel Blog & Community UGC'
              : locale === 'id'
                ? 'Warta Wisata Eksternal (Agregator RSS)'
                : 'External Tourism News (RSS Aggregator)'}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            {subTab === 'blog'
              ? locale === 'id'
                ? 'Ruang redaksi internal VZ Tour dan tulisan kontributor komunitas tentang itinerary, transportasi, serta panduan destinasi. Umpan keluar tersedia di /rss.xml.'
                : 'Internal editorial guides and community UGC stories. Outbound RSS feed available at /rss.xml.'
              : locale === 'id'
                ? 'Pemantauan warta kepariwisatan lintas portal media nasional & internasional secara terpisah dari artikel internal VZ Tour.'
                : 'Live aggregated travel headlines from curated domestic and international RSS sources, strictly separate from VZ Tour UGC.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-[#242936] dark:bg-[#12151d]"
            role="tablist"
            aria-label="Sumber Konten Wisata"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'blog'}
              onClick={() => setSubTab('blog')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'blog'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-blue-600 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              {locale === 'id' ? 'Blog & UGC Internal' : 'Internal & UGC Blog'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'rss'}
              onClick={() => setSubTab('rss')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'rss'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-blue-600 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Rss className="h-3.5 w-3.5" />
              {locale === 'id' ? 'Warta Wisata (RSS)' : 'Tourism RSS Feed'}
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: INTERNAL & UGC BLOG */}
      {subTab === 'blog' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: locale === 'id' ? 'Semua Tulisan' : 'All Posts' },
                  { id: 'editorial', label: locale === 'id' ? 'Redaksi VZ Tour' : 'VZ Editorial' },
                  { id: 'ugc', label: locale === 'id' ? 'Kontribusi UGC' : 'Community UGC' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSourceFilter(item.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    sourceFilter === item.id
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                      : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-[#242936] dark:bg-[#12151d] dark:text-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <a
                href="/rss.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#242936] dark:bg-[#12151d] dark:text-slate-200 dark:hover:bg-[#1b202d] whitespace-nowrap shrink-0"
              >
                <Rss className="h-3.5 w-3.5 text-blue-500" />
                RSS Keluar (/rss.xml)
              </a>
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <PenSquare className="h-3.5 w-3.5" />
                {locale === 'id' ? 'Tulis Artikel UGC' : 'Write UGC Article'}
              </button>
            </div>
          </div>

          {publishNotice && (
            <div
              role="status"
              className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300"
            >
              {publishNotice}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {filteredArticles.map((article) => (
              <article
                key={article.id}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#242936] dark:bg-[#12151d]"
              >
                {article.coverImage && (
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-900">
                    {article.coverImage.startsWith('/api/media/') ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={article.coverImage}
                        alt={article.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Image
                        src={article.coverImage}
                        alt={article.title}
                        fill
                        sizes="(max-width: 768px) 100vw, 50vw"
                        referrerPolicy="no-referrer"
                        className="object-cover"
                      />
                    )}
                  </div>
                )}
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-indigo-600 dark:text-indigo-400">
                      {article.sourceType === 'editorial' ? 'Redaksi VZ Tour' : 'UGC Komunitas'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{article.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{article.region}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{article.readMinutes} mnt</span>
                  </div>

                  <h2 className="mt-2 text-lg font-semibold leading-snug text-slate-900 dark:text-white">
                    {article.title}
                  </h2>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {article.excerpt}
                  </p>

                  <div className="mt-5 flex items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-[#1f2430]">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-800 dark:text-slate-200">{article.authorName}</span>
                      {' · '}
                      <span className="font-mono tabular-nums">{article.views.toLocaleString('id-ID')} tayangan</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenArticle(article)}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0"
                    >
                      {locale === 'id' ? 'Baca Selengkapnya' : 'Read Article'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: EXTERNAL TOURISM RSS FEED */}
      {subTab === 'rss' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setRssSourceFilter('all')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  rssSourceFilter === 'all'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                    : 'border border-slate-200 bg-white text-slate-600 dark:border-[#242936] dark:bg-[#12151d] dark:text-slate-300'
                }`}
              >
                {locale === 'id' ? 'Semua Sumber' : 'All Sources'}
              </button>
              {rssSources.map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setRssSourceFilter(src)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    rssSourceFilter === src
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                      : 'border border-slate-200 bg-white text-slate-600 dark:border-[#242936] dark:bg-[#12151d] dark:text-slate-300'
                  }`}
                >
                  {src}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {rssMode === 'live'
                  ? locale === 'id'
                    ? 'Sumber langsung aktif'
                    : 'Live feeds synced'
                  : locale === 'id'
                    ? 'Arsip kurasi aktif'
                    : 'Curated cache active'}
              </span>
              <button
                type="button"
                onClick={onRefreshRss}
                disabled={rssLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-[#242936] dark:bg-[#12151d] dark:text-slate-200 dark:hover:bg-[#1b202d] whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${rssLoading ? 'animate-spin' : ''}`} />
                {locale === 'id' ? 'Muat Ulang RSS' : 'Refresh RSS'}
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-[#242936] dark:border-[#242936] dark:bg-[#12151d]">
            {filteredRss.map((item) => (
              <div key={item.id} className="p-5 transition-colors hover:bg-slate-50 dark:hover:bg-[#161a24]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-blue-600 dark:text-blue-400">{item.sourceName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{item.sourceDomain}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.category}</span>
                  <span aria-hidden="true">·</span>
                  <time dateTime={item.publishedAt} className="tabular-nums">
                    {new Date(item.publishedAt).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </time>
                </div>
                <a
                  href={item.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1.5 inline-flex items-start gap-2 text-base font-semibold text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400"
                >
                  <span>{item.title}</span>
                  <ExternalLink className="mt-1 h-4 w-4 shrink-0 opacity-60" />
                </a>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {item.summary}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Article Reader Dialog */}
      {activeArticle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="article-reader-title"
        >
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#262b36] dark:bg-[#12151d]">
            <div className="flex items-start justify-between gap-4">
              <div className="text-xs text-slate-500 dark:text-indigo-300">
                {activeArticle.sourceType === 'editorial' ? 'Redaksi VZ Tour' : 'UGC Komunitas'} · {activeArticle.region} ·{' '}
                {activeArticle.readMinutes} mnt
              </div>
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                aria-label="Tutup pembaca artikel"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#1f2534]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <h2 id="article-reader-title" className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
              {activeArticle.title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Oleh {activeArticle.authorName} ({activeArticle.authorHandle}) ·{' '}
              {new Date(activeArticle.publishedAt).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
            {activeArticle.coverImage && (
              <div className="relative mt-4 aspect-[16/9] w-full overflow-hidden rounded-xl bg-slate-900">
                {activeArticle.coverImage.startsWith('/api/media/') ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={activeArticle.coverImage}
                    alt={activeArticle.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Image
                    src={activeArticle.coverImage}
                    alt={activeArticle.title}
                    fill
                    sizes="(max-width: 768px) 100vw, 672px"
                    referrerPolicy="no-referrer"
                    className="object-cover"
                  />
                )}
              </div>
            )}
            <div className="mt-5 space-y-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {activeArticle.body.split('\n\n').map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
            <div className="mt-6 flex justify-end border-t border-slate-200 pt-4 dark:border-[#242936]">
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                {locale === 'id' ? 'Tutup' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UGC Article Composer Dialog */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ugc-composer-title"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#262b36] dark:bg-[#12151d]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="ugc-composer-title" className="text-lg font-semibold text-slate-900 dark:text-white">
                  {locale === 'id' ? 'Tulis Artikel Wisata (UGC VZ Tour)' : 'Publish Travel Article (UGC)'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {locale === 'id'
                    ? 'Bagikan itinerary, catatan lapangan, atau tips destinasi nasional–internasional.'
                    : 'Share itineraries, field notes, or destination guides.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Tutup form artikel"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#1f2534]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitArticle} className="mt-5 space-y-4">
              <div>
                <label htmlFor="ugc-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Judul Artikel
                </label>
                <input
                  id="ugc-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Panduan 2 Hari Menjelajah Dieng Plateau dari Wonosobo"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="ugc-region" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Wilayah / Negara
                  </label>
                  <input
                    id="ugc-region"
                    type="text"
                    required
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    placeholder="Wonosobo, Jawa Tengah"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="ugc-category" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Kategori
                  </label>
                  <select
                    id="ugc-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DestinationCategory | 'itinerary' | 'tips')}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                  >
                    <option value="itinerary">Itinerary</option>
                    <option value="alam">Wisata Alam</option>
                    <option value="bahari">Bahari</option>
                    <option value="budaya">Budaya</option>
                    <option value="sejarah">Sejarah</option>
                    <option value="kota">Kota & Transportasi</option>
                    <option value="tips">Tips Perjalanan</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="ugc-author" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nama Penulis
                </label>
                <input
                  id="ugc-author"
                  type="text"
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="Nama atau nama pena Anda"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="ugc-excerpt" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Ringkasan Singkat (Opsional)
                </label>
                <input
                  id="ugc-excerpt"
                  type="text"
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  placeholder="Ringkasan 1 kalimat untuk pratinjau katalog & RSS"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="ugc-cover-upload" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Foto Sampul Wisata (Opsional · JPEG/PNG/WebP maks 5 MB)
                </label>
                <div className="mt-1.5 flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="ugc-cover-upload"
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-slate-200 dark:hover:bg-[#191f2d]"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-blue-500" />
                    {uploadingCover ? 'Mengunggah foto...' : 'Pilih Foto Wisata'}
                  </label>
                  <input
                    id="ugc-cover-upload"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingCover}
                    onChange={(e) => handleUploadCoverPhoto(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                  {coverImageUrl && (
                    <button
                      type="button"
                      onClick={() => setCoverImageUrl('')}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-500/10 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus Foto
                    </button>
                  )}
                </div>
                {coverImageUrl && (
                  <div className="mt-2.5 overflow-hidden rounded-lg border border-slate-200 dark:border-[#242936]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={coverImageUrl}
                      alt="Pratinjau foto sampul wisata"
                      referrerPolicy="no-referrer"
                      className="h-36 w-full object-cover"
                    />
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="ugc-body" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Isi Artikel (minimal 30 karakter)
                </label>
                <textarea
                  id="ugc-body"
                  required
                  rows={5}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Tuliskan rute perjalanan, jam terbaik berkunjung, estimasi biaya, dan rekomendasi kuliner lokal..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                />
              </div>

              {submitError && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {submitError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:text-slate-300 dark:hover:bg-[#1c2230]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {submitting ? 'Menerbitkan...' : 'Terbitkan Artikel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
