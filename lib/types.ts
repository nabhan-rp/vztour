export type Locale = 'id' | 'en';
export type ThemePreference = 'system' | 'light' | 'dark';

export type DestinationScope = 'national' | 'international';
export type DestinationCategory = 'alam' | 'budaya' | 'kota' | 'sejarah' | 'bahari';

export interface Destination {
  id: string;
  slug: string;
  name: string;
  region: string;
  country: string;
  scope: DestinationScope;
  category: DestinationCategory;
  lat: number;
  lng: number;
  summaryId: string;
  summaryEn: string;
  itineraryDays: number;
  bestSeason: string;
  estimatedBudgetIdr: number;
  imageUrl?: string;
  osmTag: string;
  osmUrl: string;
  foodRecommendation: string;
  cultureNote: string;
  contributor: string;
  verified: boolean;
}

export type ArticleSourceType = 'editorial' | 'ugc';
export type ArticleStatus = 'published' | 'review' | 'draft';

export interface TravelArticle {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  authorName: string;
  authorHandle: string;
  authorRole: UserRole;
  category: DestinationCategory | 'itinerary' | 'tips';
  region: string;
  readMinutes: number;
  publishedAt: string;
  sourceType: ArticleSourceType;
  coverImage?: string;
  views: number;
  status: ArticleStatus;
}

export interface RssFeedItem {
  id: string;
  title: string;
  link: string;
  sourceName: string;
  sourceDomain: string;
  publishedAt: string;
  summary: string;
  category: string;
}

export type TicketCategory = 'flight' | 'train' | 'bus' | 'hotel' | 'attraction';

export interface TicketSearchQuery {
  category: TicketCategory;
  origin: string;
  destination: string;
  date: string;
  guests: number;
}

export interface TicketPartnerOffer {
  id: string;
  provider: string;
  domain: string;
  category: TicketCategory;
  coverage: 'Nasional' | 'Internasional' | 'Nasional & Global';
  integrationMode: 'deep-link' | 'partner-api-ready';
  estimatedStartIdr: number;
  bookingUrl: string;
  noteId: string;
  noteEn: string;
}

export interface OsmContribution {
  id: string;
  name: string;
  category: DestinationCategory;
  osmTag: string;
  lat: number;
  lng: number;
  description: string;
  region: string;
  contributorName: string;
  createdAt: string;
  upstreamStatus: 'submitted-osm-note' | 'id-editor-ready' | 'local-saved';
  osmEndpoint?: string;
  osmNoteId?: number;
  osmNoteUrl?: string;
  osmIdEditorUrl: string;
  photoUrl?: string;
}

export interface MediaObjectMeta {
  objectKey: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  scope: 'ugc' | 'osm' | 'destination';
  uploadedBy: string;
  storageBackend: 'r2' | 'preview-memory';
  publicUrl: string;
  createdAt: string;
}

export type UserRole = 'super_admin' | 'editor' | 'contributor' | 'member';

export interface ManagedUser {
  id: string;
  auth0Sub?: string;
  name: string;
  email: string;
  handle: string;
  role: UserRole;
  status: 'active' | 'invited' | 'suspended';
  articlesCount: number;
  mapContributionsCount: number;
  lastActiveAt: string;
  ssoProvider: 'vz-sso' | 'google' | 'local';
}

export type AnalyticsEventType =
  | 'page_view'
  | 'article_read'
  | 'article_publish'
  | 'map_pin_add'
  | 'osm_upstream_push'
  | 'ticket_redirect'
  | 'rss_refresh'
  | 'api_request';

export interface AnalyticsEvent {
  id: string;
  type: AnalyticsEventType;
  label: string;
  path: string;
  actorRole: UserRole | 'guest';
  timestamp: string;
  meta?: Record<string, string | number>;
}

export interface AnalyticsSnapshot {
  totalViews: number;
  activeSessions: number;
  ticketRedirects: number;
  mapContributions: number;
  osmUpstreamSynced: number;
  publishedArticles: number;
  apiRequests: number;
  series: Array<{
    slot: string;
    views: number;
    tickets: number;
    mapActions: number;
  }>;
  partnerClicks: Array<{
    provider: string;
    clicks: number;
  }>;
  recentEvents: AnalyticsEvent[];
}
