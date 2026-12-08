import {
  SEED_ANALYTICS_EVENTS,
  SEED_ARTICLES,
  SEED_DESTINATIONS,
  SEED_OSM_CONTRIBUTIONS,
  SEED_USERS,
} from './seed-data';
import type {
  AnalyticsEvent,
  AnalyticsEventType,
  AnalyticsSnapshot,
  Destination,
  ManagedUser,
  OsmContribution,
  TravelArticle,
  UserRole,
} from './types';

interface RuntimeStore {
  destinations: Destination[];
  articles: TravelArticle[];
  osmContributions: OsmContribution[];
  users: ManagedUser[];
  events: AnalyticsEvent[];
  counters: {
    totalViews: number;
    activeSessions: number;
    ticketRedirects: number;
    mapContributions: number;
    osmUpstreamSynced: number;
    apiRequests: number;
  };
  partnerClicks: Record<string, number>;
  claimedAdminHash: string | null;
}

const globalStore = globalThis as unknown as { __vzTourStore?: RuntimeStore };

function createInitialStore(): RuntimeStore {
  return {
    destinations: [...SEED_DESTINATIONS],
    articles: [...SEED_ARTICLES],
    osmContributions: [...SEED_OSM_CONTRIBUTIONS],
    users: [...SEED_USERS],
    events: [...SEED_ANALYTICS_EVENTS],
    counters: {
      totalViews: 4890,
      activeSessions: 18,
      ticketRedirects: 312,
      mapContributions: SEED_OSM_CONTRIBUTIONS.length + 24,
      osmUpstreamSynced: 19,
      apiRequests: 642,
    },
    partnerClicks: {
      Traveloka: 124,
      'KAI Access': 78,
      redBus: 46,
      RedDoorz: 38,
      'Tiket.com': 26,
    },
    claimedAdminHash: null,
  };
}

export function getStore(): RuntimeStore {
  if (!globalStore.__vzTourStore) {
    globalStore.__vzTourStore = createInitialStore();
  }
  return globalStore.__vzTourStore;
}

export function recordAnalyticsEvent(
  type: AnalyticsEventType,
  label: string,
  path: string,
  actorRole: UserRole | 'guest' = 'guest',
  meta?: Record<string, string | number>
): AnalyticsEvent {
  const store = getStore();
  const event: AnalyticsEvent = {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    label: label.slice(0, 140),
    path: path.slice(0, 120),
    actorRole,
    timestamp: new Date().toISOString(),
    meta,
  };

  store.events.unshift(event);
  if (store.events.length > 60) {
    store.events.length = 60;
  }

  switch (type) {
    case 'page_view':
    case 'article_read':
      store.counters.totalViews += 1;
      break;
    case 'ticket_redirect': {
      store.counters.ticketRedirects += 1;
      const provider = typeof meta?.provider === 'string' ? meta.provider : 'Lainnya';
      store.partnerClicks[provider] = (store.partnerClicks[provider] ?? 0) + 1;
      break;
    }
    case 'map_pin_add':
      store.counters.mapContributions += 1;
      break;
    case 'osm_upstream_push':
      store.counters.mapContributions += 1;
      store.counters.osmUpstreamSynced += 1;
      break;
    case 'api_request':
      store.counters.apiRequests += 1;
      break;
    default:
      break;
  }

  return event;
}

export function getAnalyticsSnapshot(): AnalyticsSnapshot {
  const store = getStore();
  const liveBoostViews = Math.max(0, store.counters.totalViews - 4890);
  const liveBoostTickets = Math.max(0, store.counters.ticketRedirects - 312);
  const liveBoostMap = Math.max(0, store.counters.mapContributions - 26);

  const series = [
    { slot: '00:00', views: 410, tickets: 24, mapActions: 3 },
    { slot: '04:00', views: 520, tickets: 31, mapActions: 4 },
    { slot: '08:00', views: 890, tickets: 62, mapActions: 6 },
    { slot: '12:00', views: 1120, tickets: 79, mapActions: 5 },
    { slot: '16:00', views: 1030, tickets: 68, mapActions: 4 },
    {
      slot: 'Sekarang',
      views: 920 + liveBoostViews * 12,
      tickets: 48 + liveBoostTickets * 4,
      mapActions: 4 + liveBoostMap * 3,
    },
  ];

  const partnerClicks = Object.entries(store.partnerClicks)
    .map(([provider, clicks]) => ({ provider, clicks }))
    .sort((a, b) => b.clicks - a.clicks);

  return {
    totalViews: store.counters.totalViews,
    activeSessions: store.counters.activeSessions + Math.min(12, Math.floor(liveBoostViews / 2)),
    ticketRedirects: store.counters.ticketRedirects,
    mapContributions: store.counters.mapContributions,
    osmUpstreamSynced: store.counters.osmUpstreamSynced,
    publishedArticles: store.articles.filter((a) => a.status === 'published').length,
    apiRequests: store.counters.apiRequests,
    series,
    partnerClicks,
    recentEvents: store.events.slice(0, 15),
  };
}
