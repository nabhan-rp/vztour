'use client';

import { useCallback, useEffect, useState } from 'react';
import { Menu, UserCheck, X } from 'lucide-react';
import { DICTIONARY } from '@/lib/i18n';
import type {
  AnalyticsSnapshot,
  Destination,
  DestinationCategory,
  Locale,
  OsmContribution,
  RssFeedItem,
  ThemePreference,
  TicketPartnerOffer,
  TravelArticle,
} from '@/lib/types';
import { AnalyticsRbacDashboard, type AuthSessionUser } from './AnalyticsRbacDashboard';
import { BlogAndRssSection } from './BlogAndRssSection';
import { BrandMark } from './BrandMark';
import { InteractiveMapSection } from './InteractiveMapSection';
import { LandingSection } from './LandingSection';
import { OfflineBanner } from './PWAInstallButton';
import { TicketAggregatorSection } from './TicketAggregatorSection';

type ActiveSection = 'home' | 'blog' | 'rss' | 'map' | 'tickets' | 'dashboard';

interface VzTourAppProps {
  initialDestinations: Destination[];
  initialArticles: TravelArticle[];
  initialRssItems: RssFeedItem[];
  initialContributions: OsmContribution[];
  initialAnalytics: AnalyticsSnapshot;
}

const STORAGE_ARTICLES_KEY = 'vztour_ugc_articles_v1';
const STORAGE_OSM_KEY = 'vztour_osm_pins_v1';
const STORAGE_PREFS_KEY = 'vztour_prefs_v1';

export function VzTourApp({
  initialDestinations,
  initialArticles,
  initialRssItems,
  initialContributions,
  initialAnalytics,
}: VzTourAppProps) {
  const [section, setSection] = useState<ActiveSection>('home');
  const [locale, setLocale] = useState<Locale>('id');
  const [theme, setTheme] = useState<ThemePreference>('dark');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [destinations] = useState<Destination[]>(initialDestinations);
  const [articles, setArticles] = useState<TravelArticle[]>(initialArticles);
  const [rssItems, setRssItems] = useState<RssFeedItem[]>(initialRssItems);
  const [rssMode, setRssMode] = useState<'live' | 'curated-fallback'>('curated-fallback');
  const [rssLoading, setRssLoading] = useState(false);
  const [contributions, setContributions] = useState<OsmContribution[]>(initialContributions);
  const [analytics, setAnalytics] = useState<AnalyticsSnapshot>(initialAnalytics);

  const [focusDestId, setFocusDestId] = useState<string | undefined>(undefined);
  const [focusArticleId, setFocusArticleId] = useState<string | undefined>(undefined);
  const [ticketPresetDestination, setTicketPresetDestination] = useState<string | undefined>(undefined);

  // Auth token strictly in React memory (never persisted to localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [sessionUser, setSessionUser] = useState<AuthSessionUser | null>(null);
  const [needsAdminClaim, setNeedsAdminClaim] = useState<boolean>(true);

  const t = DICTIONARY[locale];

  // Hydrate theme, locale, URL section, and local UGC/OSM additions
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const savedPrefs = localStorage.getItem(STORAGE_PREFS_KEY);
        if (savedPrefs) {
          const parsed = JSON.parse(savedPrefs) as { locale?: Locale; theme?: ThemePreference };
          if (parsed.locale === 'id' || parsed.locale === 'en') setLocale(parsed.locale);
          if (parsed.theme === 'system' || parsed.theme === 'light' || parsed.theme === 'dark') {
            setTheme(parsed.theme);
          }
        }

        const savedArticles = localStorage.getItem(STORAGE_ARTICLES_KEY);
        if (savedArticles) {
          const localArticles = JSON.parse(savedArticles) as TravelArticle[];
          if (Array.isArray(localArticles) && localArticles.length > 0) {
            setArticles((prev) => {
              const existingIds = new Set(prev.map((a) => a.id));
              const uniqueLocal = localArticles.filter((a) => !existingIds.has(a.id));
              return [...uniqueLocal, ...prev];
            });
          }
        }

        const savedPins = localStorage.getItem(STORAGE_OSM_KEY);
        if (savedPins) {
          const localPins = JSON.parse(savedPins) as OsmContribution[];
          if (Array.isArray(localPins) && localPins.length > 0) {
            setContributions((prev) => {
              const existingIds = new Set(prev.map((p) => p.id));
              const uniqueLocal = localPins.filter((p) => !existingIds.has(p.id));
              return [...uniqueLocal, ...prev];
            });
          }
        }
      } catch {
        // ignore storage errors
      }

      const params = new URLSearchParams(window.location.search);
      const sec = params.get('section');
      if (sec === 'blog' || sec === 'rss' || sec === 'map' || sec === 'tickets' || sec === 'dashboard') {
        setSection(sec);
      }
    });

    fetch('/api/auth')
      .then((r) => r.json())
      .then((json: { ok?: boolean; needsAdminClaim?: boolean }) => {
        if (active && json.ok && typeof json.needsAdminClaim === 'boolean') {
          setNeedsAdminClaim(json.needsAdminClaim);
        }
      })
      .catch(() => undefined);

    // Handle Auth0 SSO redirect callback from accounts.vz.gay (holds token strictly in React memory)
    const search = new URLSearchParams(window.location.search);
    if (search.has('code') && search.has('state')) {
      import('@auth0/auth0-spa-js')
        .then(async ({ createAuth0Client }) => {
          const domain = process.env.NEXT_PUBLIC_AUTH0_DOMAIN || 'accounts.vz.gay';
          const clientId = process.env.NEXT_PUBLIC_AUTH0_CLIENT_ID || 'PqjsixbM2v5m1x9BWakveyXx8GuXj0Im';
          const client = await createAuth0Client({
            domain,
            clientId,
            authorizationParams: {
              redirect_uri: `${window.location.origin}/?section=dashboard`,
            },
            cacheLocation: 'memory',
          });
          await client.handleRedirectCallback();
          const token = await client.getTokenSilently();
          if (!token || !active) return;

          const verifyRes = await fetch('/api/auth/session', {
            headers: {
              Authorization: `Bearer ${token}`,
              'X-Requested-With': 'VZ-Tour-Client',
            },
          });
          const verifyJson = (await verifyRes.json()) as {
            authenticated?: boolean;
            user?: AuthSessionUser;
          };
          if (active && verifyRes.ok && verifyJson.authenticated && verifyJson.user) {
            setAuthToken(token);
            setSessionUser(verifyJson.user);
            setSection('dashboard');
          }
          const cleanUrl = new URL(window.location.href);
          cleanUrl.searchParams.delete('code');
          cleanUrl.searchParams.delete('state');
          window.history.replaceState({}, '', cleanUrl.toString());
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
    };
  }, []);

  // Apply light/dark/system theme cleanly to <html>
  useEffect(() => {
    const root = document.documentElement;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const shouldBeDark = theme === 'dark' || (theme === 'system' && mediaQuery.matches);
      root.classList.toggle('dark', shouldBeDark);
    };

    applyTheme();
    mediaQuery.addEventListener('change', applyTheme);
    try {
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify({ locale, theme }));
    } catch {
      // ignore
    }
    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [theme, locale]);

  const refreshRss = useCallback(async () => {
    setRssLoading(true);
    try {
      const res = await fetch('/api/rss-feed?refresh=1');
      const json = (await res.json()) as {
        ok: boolean;
        mode?: 'live' | 'curated-fallback';
        data?: RssFeedItem[];
      };
      if (json.ok && json.data) {
        setRssItems(json.data);
        if (json.mode) setRssMode(json.mode);
      }
    } catch {
      // keep existing items
    } finally {
      setRssLoading(false);
    }
  }, []);

  const refreshAnalytics = useCallback(async () => {
    try {
      const res = await fetch('/api/analytics');
      const json = (await res.json()) as { ok: boolean; data?: AnalyticsSnapshot };
      if (json.ok && json.data) {
        setAnalytics(json.data);
      }
    } catch {
      // ignore offline
    }
  }, []);

  // Fetch fresh RSS once on client mount
  useEffect(() => {
    let active = true;
    fetch('/api/rss-feed')
      .then((r) => r.json())
      .then(
        (json: { ok: boolean; mode?: 'live' | 'curated-fallback'; data?: RssFeedItem[] }) => {
          if (!active) return;
          if (json.ok && json.data) {
            setRssItems(json.data);
            if (json.mode) setRssMode(json.mode);
          }
        }
      )
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const currentActorRole = sessionUser?.role ?? 'guest';

  const trackEvent = useCallback(
    async (
      type:
        | 'page_view'
        | 'article_read'
        | 'article_publish'
        | 'map_pin_add'
        | 'osm_upstream_push'
        | 'ticket_redirect',
      label: string,
      path: string,
      meta?: Record<string, string | number>
    ) => {
      try {
        const res = await fetch('/api/analytics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type,
            label,
            path,
            actorRole: currentActorRole,
            meta,
          }),
        });
        const json = (await res.json()) as { ok: boolean; snapshot?: AnalyticsSnapshot };
        if (json.ok && json.snapshot) {
          setAnalytics(json.snapshot);
        }
      } catch {
        // ignore offline
      }
    },
    [currentActorRole]
  );

  const handleNavigate = (next: ActiveSection, focusId?: string) => {
    setSection(next);
    setMobileNavOpen(false);
    if (next === 'map') setFocusDestId(focusId);
    if (next === 'blog') setFocusArticleId(focusId);

    const url = new URL(window.location.href);
    if (next === 'home') {
      url.searchParams.delete('section');
    } else {
      url.searchParams.set('section', next);
    }
    window.history.replaceState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
    trackEvent('page_view', `Navigasi: ${next}`, next === 'home' ? '/' : `/${next}`);
  };

  const handlePublishArticle = async (payload: {
    title: string;
    region: string;
    category: DestinationCategory | 'itinerary' | 'tips';
    authorName: string;
    excerpt: string;
    body: string;
    coverImage?: string;
  }) => {
    try {
      const headers: HeadersInit = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'VZ-Tour-Client',
      };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/v1/articles', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok: boolean; data?: TravelArticle; error?: string };
      if (!res.ok || !json.ok || !json.data) {
        return { ok: false, error: json.error ?? 'Gagal menerbitkan artikel.' };
      }

      const created = json.data;
      setArticles((prev) => [created, ...prev]);
      try {
        const existing = JSON.parse(localStorage.getItem(STORAGE_ARTICLES_KEY) || '[]') as TravelArticle[];
        localStorage.setItem(STORAGE_ARTICLES_KEY, JSON.stringify([created, ...existing].slice(0, 20)));
      } catch {
        // ignore
      }
      refreshAnalytics();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal menghubungi server.' };
    }
  };

  const handleAddOsmContribution = async (payload: {
    name: string;
    category: DestinationCategory;
    osmTag: string;
    lat: number;
    lng: number;
    description: string;
    region: string;
    contributorName: string;
    pushToOsm: boolean;
    photoUrl?: string;
  }) => {
    try {
      const headers: HeadersInit = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'VZ-Tour-Client',
      };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/osm/contribute', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok: boolean; data?: OsmContribution; error?: string };
      if (!res.ok || !json.ok || !json.data) {
        return { ok: false, error: json.error ?? 'Gagal menyimpan kontribusi lokasi.' };
      }
      const created = json.data;
      setContributions((prev) => [created, ...prev]);
      try {
        const existing = JSON.parse(localStorage.getItem(STORAGE_OSM_KEY) || '[]') as OsmContribution[];
        localStorage.setItem(STORAGE_OSM_KEY, JSON.stringify([created, ...existing].slice(0, 30)));
      } catch {
        // ignore
      }
      refreshAnalytics();
      return { ok: true, data: created };
    } catch {
      return { ok: false, error: 'Gagal menghubungi layanan peta.' };
    }
  };

  const handleTrackTicketRedirect = (offer: TicketPartnerOffer, origin: string, dest: string) => {
    trackEvent('ticket_redirect', `${offer.provider} — ${origin} ke ${dest}`, '/tiket', {
      provider: offer.provider,
    });
  };

  const handleArticleRead = (article: TravelArticle) => {
    setArticles((prev) => prev.map((a) => (a.id === article.id ? { ...a, views: a.views + 1 } : a)));
    trackEvent('article_read', article.title, `/blog/${article.slug}`);
  };

  const navItems: Array<{ id: ActiveSection; label: string }> = [
    { id: 'home', label: t.nav.home },
    { id: 'blog', label: t.nav.blog },
    { id: 'map', label: t.nav.map },
    { id: 'tickets', label: t.nav.tickets },
    { id: 'dashboard', label: t.nav.dashboard },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top Bar Contract: Strict 3 zones (Brand Wordmark — 5 Nav Links — 1 Primary Action) */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-[#1f2430] dark:bg-[#090b10]/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-element Brand Lockup */}
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            <BrandMark size={28} />
            <span>VZ Tour</span>
          </button>

          {/* Zone 2: 5 Single-Line Navigation Links */}
          <nav aria-label="Navigasi Utama" className="hidden md:flex items-center gap-7">
            {navItems.map((item) => {
              const active = section === item.id || (item.id === 'blog' && section === 'rss');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[21px] h-0.5 bg-blue-600 dark:bg-blue-400" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action + Mobile Menu Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate('dashboard')}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <UserCheck className="h-3.5 w-3.5" />
              {sessionUser ? sessionUser.name.split(' ')[0] : t.nav.account}
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((open) => !open)}
              aria-label={mobileNavOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={mobileNavOpen}
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 md:hidden dark:border-[#242936] dark:text-slate-200"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <nav
            aria-label="Navigasi Seluler"
            className="border-t border-slate-200 bg-white px-4 py-3 md:hidden dark:border-[#1f2430] dark:bg-[#0d1017]"
          >
            <div className="flex flex-col gap-1">
              {navItems.map((item) => {
                const active = section === item.id || (item.id === 'blog' && section === 'rss');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                      active
                        ? 'bg-blue-600/10 text-blue-600 dark:text-blue-400'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#171c28]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {section === 'home' && (
          <LandingSection
            locale={locale}
            onLocaleChange={setLocale}
            theme={theme}
            onThemeChange={setTheme}
            destinations={destinations}
            articles={articles}
            rssItems={rssItems}
            onNavigate={handleNavigate}
            onOpenDestinationTicket={(destName) => {
              setTicketPresetDestination(destName);
              handleNavigate('tickets');
            }}
          />
        )}

        {(section === 'blog' || section === 'rss') && (
          <BlogAndRssSection
            key={section}
            locale={locale}
            initialSubTab={section === 'rss' ? 'rss' : 'blog'}
            articles={articles}
            rssItems={rssItems}
            rssMode={rssMode}
            rssLoading={rssLoading}
            onRefreshRss={refreshRss}
            onPublishArticle={handlePublishArticle}
            onArticleRead={handleArticleRead}
            defaultAuthorName={sessionUser?.name}
            authToken={authToken}
            initialArticleId={focusArticleId}
          />
        )}

        {section === 'map' && (
          <InteractiveMapSection
            locale={locale}
            destinations={destinations}
            contributions={contributions}
            initialFocusDestinationId={focusDestId}
            onAddContribution={handleAddOsmContribution}
            defaultContributorName={sessionUser?.name}
            authToken={authToken}
          />
        )}

        {section === 'tickets' && (
          <TicketAggregatorSection
            key={ticketPresetDestination ?? 'default'}
            locale={locale}
            initialDestination={ticketPresetDestination}
            onTrackTicketRedirect={handleTrackTicketRedirect}
          />
        )}

        {section === 'dashboard' && (
          <AnalyticsRbacDashboard
            locale={locale}
            analytics={analytics}
            onRefreshAnalytics={refreshAnalytics}
            sessionUser={sessionUser}
            authToken={authToken}
            needsAdminClaim={needsAdminClaim}
            onAuthUpdated={(token, user, claimed) => {
              setAuthToken(token);
              setSessionUser(user);
              if (claimed) setNeedsAdminClaim(false);
            }}
          />
        )}
      </main>

      {/* Authentic vz.gay Ecosystem Footer */}
      <footer className="mt-16 border-t border-slate-200 bg-white dark:border-[#1f2430] dark:bg-[#0b0e14]">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <BrandMark size={24} />
                <span className="text-sm font-bold text-slate-900 dark:text-white">VZ Tour</span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">· tour.vz.gay</span>
              </div>
              <p className="max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Bagian dari ekosistem layanan <a href="https://vz.gay" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline dark:text-blue-400">vz.gay</a> &amp; jajanserver.com di bawah naungan PT Galeri Langkah Bahagia Yuwana (galbay).
              </p>
            </div>

            <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
              <a href="https://vz.gay" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900 dark:hover:text-white">
                Portal vz.gay
              </a>
              <a href="https://foods.vz.gay" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900 dark:hover:text-white">
                VZ Foods
              </a>
              <a href="https://culture.vz.gay" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900 dark:hover:text-white">
                VZ Culture
              </a>
              <a href="https://platform.vz.gay" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900 dark:hover:text-white">
                VZ Platform API
              </a>
              <a href="/rss.xml" className="hover:text-slate-900 dark:hover:text-white">
                RSS Feed
              </a>
              <a href="/sitemap.xml" className="hover:text-slate-900 dark:hover:text-white">
                Sitemap
              </a>
              <a href="/llms.txt" className="hover:text-slate-900 dark:hover:text-white">
                llms.txt
              </a>
              <a href="/api/v1" className="hover:text-slate-900 dark:hover:text-white">
                Public API
              </a>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 text-xs text-slate-500 dark:border-[#1c212c] dark:text-slate-500">
            <p>© {new Date().getFullYear()} VZ Tour · PT Galeri Langkah Bahagia Yuwana (galbay).</p>
            <div className="flex flex-wrap gap-4">
              <a href="https://vz.gay" target="_blank" rel="noopener noreferrer" className="hover:text-slate-700 dark:hover:text-slate-300">
                MyAccount
              </a>
              <a href="https://jajanserver.com" target="_blank" rel="noopener noreferrer" className="hover:text-slate-700 dark:hover:text-slate-300">
                jajanserver.com
              </a>
              <a href="https://nabhanrp.me" target="_blank" rel="noopener noreferrer" className="hover:text-slate-700 dark:hover:text-slate-300">
                nabhanrp.me
              </a>
            </div>
          </div>
        </div>
      </footer>

      <OfflineBanner locale={locale} />
    </div>
  );
}
