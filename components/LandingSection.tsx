'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import {
  ArrowRight,
  Compass,
  Cpu,
  ExternalLink,
  Globe,
  Leaf,
  Loader2,
  MapPin,
  Monitor,
  Moon,
  Rss,
  Search,
  Sun,
  Ticket,
  Utensils,
  X,
} from 'lucide-react';
import { DICTIONARY, formatIdr } from '@/lib/i18n';
import { AI_SEARCH_MODELS, DEFAULT_WORKERS_AI_MODEL } from '@/lib/pwa-telemetry-and-ai';
import type {
  AiSearchResponsePayload,
  Destination,
  DestinationCategory,
  DestinationScope,
  Locale,
  RssFeedItem,
  ThemePreference,
  TravelArticle,
} from '@/lib/types';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingSectionProps {
  locale: Locale;
  onLocaleChange: (next: Locale) => void;
  theme: ThemePreference;
  onThemeChange: (next: ThemePreference) => void;
  destinations: Destination[];
  articles: TravelArticle[];
  rssItems: RssFeedItem[];
  onNavigate: (section: 'home' | 'blog' | 'rss' | 'map' | 'tickets' | 'dashboard', focusId?: string) => void;
  onOpenDestinationTicket: (destinationName: string) => void;
}

const CATEGORIES: Array<{ id: 'all' | DestinationCategory; labelId: string; labelEn: string }> = [
  { id: 'all', labelId: 'Semua Kategori', labelEn: 'All Categories' },
  { id: 'alam', labelId: 'Alam', labelEn: 'Nature' },
  { id: 'bahari', labelId: 'Bahari', labelEn: 'Marine' },
  { id: 'budaya', labelId: 'Budaya', labelEn: 'Culture' },
  { id: 'sejarah', labelId: 'Sejarah', labelEn: 'Heritage' },
  { id: 'kota', labelId: 'Kota & Rel', labelEn: 'City & Rail' },
];

export function LandingSection({
  locale,
  onLocaleChange,
  theme,
  onThemeChange,
  destinations,
  articles,
  rssItems,
  onNavigate,
  onOpenDestinationTicket,
}: LandingSectionProps) {
  const t = DICTIONARY[locale];
  const isId = locale === 'id';
  const [query, setQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | DestinationScope>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | DestinationCategory>('all');

  // Multi-Model AI Search State (Cloudflare Workers AI + Gemini/Gemma Lite Server)
  const [selectedAiModel, setSelectedAiModel] = useState<string>(DEFAULT_WORKERS_AI_MODEL);
  const [aiResult, setAiResult] = useState<AiSearchResponsePayload | null>(null);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const workersAiModels = useMemo(
    () => AI_SEARCH_MODELS.filter((m) => m.provider === 'workers-ai'),
    []
  );
  const geminiLiteModels = useMemo(
    () => AI_SEARCH_MODELS.filter((m) => m.provider === 'gemini-server'),
    []
  );

  const filteredDestinations = useMemo(() => {
    const q = query.trim().toLowerCase();
    return destinations.filter((dest) => {
      if (scopeFilter !== 'all' && dest.scope !== scopeFilter) return false;
      if (categoryFilter !== 'all' && dest.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        dest.name.toLowerCase().includes(q) ||
        dest.region.toLowerCase().includes(q) ||
        dest.country.toLowerCase().includes(q) ||
        dest.summaryId.toLowerCase().includes(q) ||
        dest.summaryEn.toLowerCase().includes(q)
      );
    });
  }, [destinations, query, scopeFilter, categoryFilter]);

  const handleRunAiSearch = async (customQuery?: string) => {
    const effectiveQuery = (customQuery ?? query).trim() || 'Rekomendasi itinerary Bromo, Raja Ampat, dan Kyoto hemat emisi';
    if (!customQuery && !query.trim()) {
      setQuery(effectiveQuery);
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'VZ-Tour-Client',
        },
        body: JSON.stringify({
          query: effectiveQuery,
          model: selectedAiModel,
        }),
      });
      const json = (await res.json()) as AiSearchResponsePayload & { error?: string };
      if (!res.ok || !json.ok) {
        setAiError(json.error || (isId ? 'Gagal menjalankan penelusuran AI.' : 'Failed to run AI search.'));
        return;
      }
      setAiResult(json);
    } catch {
      setAiError(isId ? 'Gagal menghubungi layanan AI.' : 'Failed to reach AI service.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-14">
      {/* Hero Section: Editorial split with full-bleed photographic focal anchor */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-[#242936] dark:bg-[#11151f]">
        <div className="relative min-h-[430px] lg:min-h-[480px] flex flex-col justify-end">
          <Image
            src="/images/hero-bromo.jpg"
            alt="Kaldera Gunung Bromo — VZ Tour"
            fill
            priority
            sizes="100vw"
            referrerPolicy="no-referrer"
            className="object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090b10] via-[#090b10]/70 to-[#090b10]/25" />

          {/* Ecosystem Utility Toolbar inside hero top-right (keeps Top Bar strictly 3-zone) */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-6 pt-5 sm:px-8">
            <p className="text-xs font-medium tracking-wide text-slate-200/90 font-mono">
              tour.vz.gay · {isId ? 'Kepariwisatan Nasional–Internasional' : 'National & Global Tourism'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex items-center rounded-lg border border-white/15 bg-[#0d1017]/80 p-0.5 backdrop-blur-xs"
                role="group"
                aria-label="Bahasa"
              >
                {(['id', 'en'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => onLocaleChange(lang)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      locale === lang
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {lang.toUpperCase()}
                  </button>
                ))}
              </div>

              <div
                className="inline-flex items-center rounded-lg border border-white/15 bg-[#0d1017]/80 p-0.5 backdrop-blur-xs"
                role="group"
                aria-label="Tema tampilan"
              >
                {(
                  [
                    { id: 'system', icon: Monitor, label: t.theme.system },
                    { id: 'light', icon: Sun, label: t.theme.light },
                    { id: 'dark', icon: Moon, label: t.theme.dark },
                  ] as const
                ).map(({ id, icon: Icon, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onThemeChange(id)}
                    aria-label={label}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      theme === id
                        ? 'bg-white/15 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </div>

              <PWAInstallButton locale={locale} onOpenPwaMap={() => onNavigate('map')} />
            </div>
          </div>

          {/* Hero Main Copy & Search */}
          <div className="relative z-10 mt-auto px-6 pb-8 pt-16 sm:px-8 sm:pb-10">
            <h1 className="max-w-3xl text-3xl font-bold leading-tight tracking-tight text-white [text-wrap:balance] sm:text-4xl lg:text-5xl">
              {t.hero.title}
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
              {t.hero.subtitle}
            </p>

            {/* Primary Search & Actions + Multi-Model AI Search Bar (Workers AI + Gemini/Gemma Lite) */}
            <div className="mt-6 space-y-3">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="relative flex-1 max-w-xl">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleRunAiSearch();
                      }
                    }}
                    placeholder={t.hero.searchPlaceholder}
                    aria-label={t.hero.searchPlaceholder}
                    className="w-full rounded-lg border border-white/15 bg-[#0d1017]/90 py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="ai-search-submit"
                    disabled={aiLoading}
                    onClick={() => handleRunAiSearch()}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {aiLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Cpu className="h-4 w-4" />}
                    {isId ? 'Tanya AI Wisata' : 'Ask Travel AI'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('map')}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white backdrop-blur-xs transition-colors hover:bg-white/20 whitespace-nowrap shrink-0"
                  >
                    <Compass className="h-4 w-4" />
                    {t.hero.primaryCta}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('tickets')}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white backdrop-blur-xs transition-colors hover:bg-white/20 whitespace-nowrap shrink-0"
                  >
                    <Ticket className="h-4 w-4" />
                    {t.hero.secondaryCta}
                  </button>
                </div>
              </div>

              {/* Model Selector Strip (Cloudflare Workers AI Free Neurons + Gemini/Gemma Lite Server) */}
              <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-300">
                <label htmlFor="vz-ai-model-select" className="font-mono text-xs text-slate-300">
                  {isId ? 'Model Penelusuran AI:' : 'AI Search Model:'}
                </label>
                <select
                  id="vz-ai-model-select"
                  data-testid="ai-model-selector"
                  value={selectedAiModel}
                  onChange={(e) => setSelectedAiModel(e.target.value)}
                  className="max-w-full rounded-lg border border-white/15 bg-[#0d1017]/90 px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <optgroup label="Cloudflare Workers AI (Termasuk di Workers Paid · Gratis Neuron Harian)">
                    {workersAiModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Google Gemini & Gemma Lite Server (GEMINI_API_KEY · Hemat Kuota)">
                    {geminiLiteModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* AI Search Overview Drawer (when executed) */}
        {(aiResult || aiError) && (
          <div
            data-testid="ai-search-result"
            className="border-t border-slate-200 bg-slate-50/90 px-6 py-5 dark:border-[#242936] dark:bg-[#0d1017]"
          >
            {aiError ? (
              <div className="flex items-center justify-between gap-3 text-xs text-rose-600 dark:text-rose-400">
                <p>{aiError}</p>
                <button
                  type="button"
                  onClick={() => setAiError(null)}
                  className="rounded-md p-1 hover:bg-slate-200 dark:hover:bg-[#1a2030]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              aiResult && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <Cpu className="h-3.5 w-3.5 text-blue-500" />
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {isId ? 'Ringkasan AI Wisata VZ Tour' : 'VZ Tour AI Travel Overview'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-indigo-600 dark:text-indigo-400">{aiResult.modelId}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        {aiResult.provider === 'workers-ai'
                          ? 'Cloudflare Workers AI (Workers Paid)'
                          : 'Google Gemini/Gemma Lite Server'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAiResult(null)}
                      aria-label={isId ? 'Tutup ringkasan AI' : 'Close AI overview'}
                      className="rounded-md p-1 text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-[#1a2030]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">{aiResult.answer}</p>

                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {aiResult.highlights.map((h) => (
                      <li key={h}>• {h}</li>
                    ))}
                  </ul>

                  <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                    <Leaf className="h-3.5 w-3.5 shrink-0" />
                    <span>{aiResult.ecoTip}</span>
                  </p>

                  {aiResult.relatedDestinations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {aiResult.relatedDestinations.map((dest) => (
                        <button
                          key={dest.id}
                          type="button"
                          onClick={() => onNavigate('map', dest.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:border-blue-500 dark:border-[#242936] dark:bg-[#12151d] dark:text-slate-200"
                        >
                          <MapPin className="h-3.5 w-3.5 text-blue-500" />
                          <span>
                            {dest.name} ({dest.region})
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        )}

        {/* Full-Width 4-Column Capability & Metric Strip */}
        <div className="grid grid-cols-2 divide-y divide-slate-200 border-t border-slate-200 sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-[#242936] dark:border-[#242936]">
          {[
            {
              value: `${destinations.length}+`,
              label: isId ? 'Destinasi Kurasi' : 'Curated Destinations',
              detail: isId ? 'Nasional & Mancanegara' : 'Domestic & Global',
            },
            {
              value: 'OSM 0.6',
              label: isId ? 'Peta Terbuka' : 'OpenStreetMap',
              detail: isId ? 'Kontribusi Upstream' : 'Upstream Notes & iD',
            },
            {
              value: '8 Mitra',
              label: isId ? 'Agregator Tiket' : 'Ticket Partners',
              detail: 'KAI · Traveloka · redBus · RedDoorz',
            },
            {
              value: '/api/v1',
              label: isId ? 'API Publik Siap' : 'Public API Ready',
              detail: 'JSON · RSS · Sitemap · llms.txt',
            },
          ].map((item) => (
            <div key={item.label} className="px-5 py-4">
              <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                {item.value}
              </p>
              <p className="mt-0.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                {item.label}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Curated National & International Destinations Directory */}
      <section aria-labelledby="destinations-heading" className="space-y-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 id="destinations-heading" className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {t.sections.destinationsTitle}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              {t.sections.destinationsSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-[#242936] dark:bg-[#12151d]">
              {(
                [
                  { id: 'all', label: t.sections.all },
                  { id: 'national', label: t.sections.national },
                  { id: 'international', label: t.sections.international },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setScopeFilter(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    scopeFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-blue-600 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4 dark:border-[#242936]">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                  : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-[#242936] dark:bg-[#12151d] dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {isId ? cat.labelId : cat.labelEn}
            </button>
          ))}
        </div>

        {/* Destination Cards Grid (Asymmetric lead card + clean editorial grid) */}
        {filteredDestinations.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-[#242936] dark:bg-[#12151d]">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              {isId
                ? 'Tidak ada destinasi yang cocok dengan penyaring saat ini.'
                : 'No destinations match your current search or filters.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setScopeFilter('all');
                setCategoryFilter('all');
              }}
              className="mt-3 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              {isId ? 'Atur Ulang Pencarian' : 'Reset Filters'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filteredDestinations.map((dest, idx) => (
              <article
                key={dest.id}
                className={`group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-slate-300 dark:border-[#242936] dark:bg-[#12151d] dark:hover:border-[#364056] ${
                  idx === 0 && filteredDestinations.length >= 4 ? 'md:col-span-2 lg:col-span-2' : ''
                }`}
              >
                {dest.imageUrl ? (
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
                    <Image
                      src={dest.imageUrl}
                      alt={dest.name}
                      fill
                      sizes="(max-width: 768px) 100vw, (max-width: 1200px) 66vw, 50vw"
                      referrerPolicy="no-referrer"
                      className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 to-transparent" />
                    <p className="absolute bottom-3 left-4 font-mono text-xs text-slate-200">
                      {dest.lat.toFixed(4)}, {dest.lng.toFixed(4)}
                    </p>
                  </div>
                ) : (
                  <div className="flex h-36 flex-col justify-between bg-gradient-to-br from-slate-100 to-slate-200/70 p-5 dark:from-[#151a26] dark:to-[#0f131c]">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{dest.osmTag}</span>
                      <span className="font-mono">
                        {dest.lat.toFixed(3)}, {dest.lng.toFixed(3)}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      {dest.region}, {dest.country}
                    </p>
                  </div>
                )}

                <div className="flex flex-1 flex-col p-5">
                  {/* Unboxed clean metadata (Zero-Pill Discipline) */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-indigo-300/90">
                    <span>{dest.scope === 'national' ? 'Nasional' : 'Internasional'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{dest.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {dest.region}, {dest.country}
                    </span>
                  </div>

                  <h3 className="mt-2 text-lg font-semibold leading-snug text-slate-900 dark:text-white">
                    {dest.name}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {isId ? dest.summaryId : dest.summaryEn}
                  </p>

                  {/* Ecosystem Cross-Links (VZ Foods & VZ Culture) */}
                  <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3.5 text-xs text-slate-500 dark:border-[#1f2430] dark:text-slate-400">
                    <p className="flex items-center gap-2 truncate">
                      <Utensils className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{dest.foodRecommendation}</span>
                    </p>
                    <p className="flex items-center gap-2 truncate">
                      <Globe className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{dest.cultureNote}</span>
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-[#1f2430]">
                    <div className="text-xs">
                      <span className="text-slate-500 dark:text-slate-400">
                        {dest.itineraryDays} {isId ? 'hari' : 'days'} ·{' '}
                      </span>
                      <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                        {formatIdr(dest.estimatedBudgetIdr)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate('map', dest.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:text-slate-200 dark:hover:bg-[#1c2230] whitespace-nowrap shrink-0"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        {isId ? 'Peta' : 'Map'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDestinationTicket(dest.region)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
                      >
                        {isId ? 'Tiket' : 'Tickets'}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Side-by-side Split: Internal UGC Blog vs External Tourism RSS Feed */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Internal & UGC Blog Preview */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#242936] dark:bg-[#12151d]">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#242936]">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {t.sections.blogPreviewTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isId
                  ? 'Artikel editorial internal VZ Tour dan catatan lapangan komunitas'
                  : 'Internal VZ Tour editorial guides and community UGC field notes'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('blog')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0"
            >
              {t.sections.viewAll}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-[#1e2330]">
            {articles.slice(0, 3).map((article) => (
              <div key={article.id} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-indigo-600 dark:text-indigo-400">
                    {article.sourceType === 'editorial' ? 'Redaksi VZ Tour' : 'Kontribusi UGC'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{article.region}</span>
                  <span aria-hidden="true">·</span>
                  <span>{article.readMinutes} mnt</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('blog', article.id)}
                  className="mt-1 text-left text-sm font-semibold text-slate-900 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                >
                  {article.title}
                </button>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {article.excerpt}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* External Tourism RSS Feed Preview */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#242936] dark:bg-[#12151d]">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#242936]">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {t.sections.rssPreviewTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isId
                  ? 'Agregasi umpan RSS kepariwisatan lintas media (terpisah dari Blog UGC)'
                  : 'External tourism RSS aggregation (separate from VZ Tour UGC blog)'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('rss')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0"
            >
              {t.sections.viewAll}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-[#1e2330]">
            {rssItems.slice(0, 3).map((item) => (
              <div key={item.id} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Rss className="h-3 w-3 text-blue-500" />
                  <span className="font-medium text-slate-700 dark:text-slate-200">{item.sourceName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.category}</span>
                </div>
                <a
                  href={item.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-start gap-1.5 text-sm font-semibold text-slate-900 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                >
                  <span>{item.title}</span>
                  <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-60" />
                </a>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {item.summary}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Ecosystem Integration & Public API Readiness Strip (No /docs, no internal kitchen leaks) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#242936] dark:bg-[#12151d]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {t.sections.ecosystemTitle}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {t.sections.ecosystemSubtitle}
            </p>
          </div>
          <a
            href="/api/v1"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
          >
            GET /api/v1
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: 'VZ Foods',
              endpoint: 'foods.vz.gay',
              href: 'https://foods.vz.gay',
              desc: isId ? 'Rekomendasi kuliner daerah di sekitar destinasi wisata.' : 'Regional culinary discovery paired with destinations.',
            },
            {
              title: 'VZ Culture',
              endpoint: 'culture.vz.gay',
              href: 'https://culture.vz.gay',
              desc: isId ? 'Edukasi tradisi, sejarah, dan warisan budaya lintas negara.' : 'Global heritage, history, and cultural context.',
            },
            {
              title: 'VZ Green Carbon',
              endpoint: 'green.vz.gay',
              href: 'https://green.vz.gay',
              desc: isId ? 'Metrik peta karbon, AQI, dan intensitas grid listrik di mode PWA VZ Tour.' : 'Carbon map metrics, AQI, and regional power grid intensity in VZ Tour PWA mode.',
            },
            {
              title: 'RSS & AI Crawler',
              endpoint: '/rss.xml · /llms.txt',
              href: '/rss.xml',
              desc: isId ? 'Umpan RSS keluar, sitemap XML, dan indeks AI Crawler terbuka.' : 'Outbound RSS 2.0, XML sitemap, and open AI crawler index.',
            },
          ].map((card) => (
            <a
              key={card.title}
              href={card.href}
              target={card.href.startsWith('http') ? '_blank' : undefined}
              rel={card.href.startsWith('http') ? 'noopener noreferrer' : undefined}
              className="group rounded-lg border border-slate-200 bg-slate-50/70 p-4 transition-colors hover:border-blue-500/50 dark:border-[#242936] dark:bg-[#0d1017] dark:hover:border-blue-500/40"
            >
              <p className="text-sm font-semibold text-slate-900 group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400">
                {card.title}
              </p>
              <p className="mt-1 font-mono text-xs text-indigo-600 dark:text-indigo-400">{card.endpoint}</p>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{card.desc}</p>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
