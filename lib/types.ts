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
  vzSub?: string;
  legacyAuth0Sub?: string;
  auth0Sub?: string;
  vzMail?: string;
  name: string;
  email: string;
  handle: string;
  role: UserRole;
  status: 'active' | 'invited' | 'suspended';
  articlesCount: number;
  mapContributionsCount: number;
  lastActiveAt: string;
  ssoProvider: 'vz-accounts' | 'vz-sso' | 'google' | 'local';
}

export interface UserTourSummaryHighlight {
  label: string;
  labelId: string;
  labelEn: string;
  value: string;
}

export interface UserTourSummaryPayload {
  ok: true;
  serviceId: 'vztour';
  status: 'active';
  hasActivity: boolean;
  headline: string;
  summaryId: string;
  summaryEn: string;
  itemCount: number;
  lastActivityAt: string | null;
  highlights: UserTourSummaryHighlight[];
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

export type AiModelProvider = 'workers-ai' | 'gemini-server';

export interface AiSearchModelOption {
  id: string;
  label: string;
  provider: AiModelProvider;
  badgeId: string;
  badgeEn: string;
  isDefault?: boolean;
}

export interface AiSearchResponsePayload {
  ok: boolean;
  query: string;
  modelId: string;
  modelLabel: string;
  provider: AiModelProvider;
  executionMode: 'workers-ai-binding' | 'workers-ai-rest' | 'gemini-server-sdk' | 'edge-synthesized';
  cached: boolean;
  answer: string;
  highlights: string[];
  relatedDestinations: Array<{
    id: string;
    name: string;
    region: string;
    country: string;
    category: DestinationCategory;
  }>;
  ecoTip: string;
  generatedAt: string;
}

export interface PwaCarbonAndWeatherMetrics {
  fetchedAt: string;
  locationLabel: string;
  lat: number;
  lng: number;
  weather: {
    temperatureC: number;
    humidityPct: number;
    windSpeedKmh: number;
    weatherCode: number;
    conditionId: string;
    conditionEn: string;
  };
  airQuality: {
    co2Ppm: number;
    coUgM3: number;
    pm25: number;
    pm10: number;
    usAqi: number;
    europeanAqi: number;
    aqiCategory: 'good' | 'moderate' | 'unhealthy_sensitive' | 'unhealthy' | 'very_unhealthy' | 'hazardous';
    aqiLabelId: string;
    aqiLabelEn: string;
  };
  gridIntensity: {
    gridName: string;
    gco2PerKwh: number;
    kgCo2PerKwh: number;
    sourceNote: string;
  };
  sources: string[];
}

export interface PwaNavigationStep {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
}

export interface PwaRouteAndTrafficMetrics {
  originLabel: string;
  destinationLabel: string;
  originCoords: [number, number];
  destinationCoords: [number, number];
  distanceKm: number;
  durationMinutes: number;
  avgSpeedKmh: number;
  routingMode: 'osrm-road' | 'multimodal-corridor';
  trafficLevel: 'lancar' | 'sedang' | 'padat';
  congestionPct: number;
  trafficLabelId: string;
  trafficLabelEn: string;
  crowdFactorNoteId: string;
  crowdFactorNoteEn: string;
  geometryCoords: Array<[number, number]>;
  steps: PwaNavigationStep[];
  routeEmissionsKg: {
    trainKAI: number;
    busRedbus: number;
    carPrivate: number;
    flightEconomy: number;
  };
}

export interface PwaMapTelemetryPayload {
  ok: boolean;
  cached: boolean;
  environment: PwaCarbonAndWeatherMetrics;
  navigation: PwaRouteAndTrafficMetrics | null;
}

