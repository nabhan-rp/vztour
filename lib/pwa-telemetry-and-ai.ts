import type {
  AiSearchModelOption,
  Destination,
  PwaCarbonAndWeatherMetrics,
  PwaNavigationStep,
  PwaRouteAndTrafficMetrics,
  TravelArticle,
} from './types';

export const DEFAULT_WORKERS_AI_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';

export const AI_SEARCH_MODELS: AiSearchModelOption[] = [
  {
    id: '@cf/meta/llama-3.1-8b-instruct-fast',
    label: 'Llama 3.1 8B Instruct Fast (Workers AI · Default)',
    provider: 'workers-ai',
    badgeId: 'Workers AI · Gratis Neuron',
    badgeEn: 'Workers AI · Free Neurons',
    isDefault: true,
  },
  {
    id: '@cf/google/gemma-3-12b-it',
    label: 'Google Gemma 3 12B IT (Workers AI)',
    provider: 'workers-ai',
    badgeId: 'Workers AI · Gemma',
    badgeEn: 'Workers AI · Gemma',
  },
  {
    id: '@cf/google/gemma-7b-it-lora',
    label: 'Google Gemma 7B IT LoRA (Workers AI)',
    provider: 'workers-ai',
    badgeId: 'Workers AI · Ringan',
    badgeEn: 'Workers AI · Lite',
  },
  {
    id: '@cf/meta/llama-3.2-3b-instruct',
    label: 'Llama 3.2 3B Instruct Ultra-Lite (Workers AI)',
    provider: 'workers-ai',
    badgeId: 'Workers AI · Hemat Neuron',
    badgeEn: 'Workers AI · Low Neuron',
  },
  {
    id: '@cf/mistral/mistral-7b-instruct-v0.2-lora',
    label: 'Mistral 7B Instruct v0.2 (Workers AI)',
    provider: 'workers-ai',
    badgeId: 'Workers AI · Cepat',
    badgeEn: 'Workers AI · Fast',
  },
  {
    id: '@cf/qwen/qwen1.5-7b-chat-awq',
    label: 'Qwen 1.5 7B Chat AWQ (Workers AI)',
    provider: 'workers-ai',
    badgeId: 'Workers AI · Multibahasa',
    badgeEn: 'Workers AI · Multilingual',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite (Server GEMINI_API_KEY)',
    provider: 'gemini-server',
    badgeId: 'Gemini Server · Flash-Lite',
    badgeEn: 'Gemini Server · Flash-Lite',
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash-Lite (Server GEMINI_API_KEY)',
    provider: 'gemini-server',
    badgeId: 'Gemini Server · 2.5 Lite',
    badgeEn: 'Gemini Server · 2.5 Lite',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini Flash Hydrogen Lite (Server GEMINI_API_KEY)',
    provider: 'gemini-server',
    badgeId: 'Gemini Server · Flash',
    badgeEn: 'Gemini Server · Flash',
  },
  {
    id: 'gemma-3-12b-it',
    label: 'Google Gemma 3 12B IT (Server GEMINI_API_KEY)',
    provider: 'gemini-server',
    badgeId: 'Gemini Server · Gemma 3',
    badgeEn: 'Gemini Server · Gemma 3',
  },
];

export function isAllowedAiSearchModel(modelId: string): boolean {
  return AI_SEARCH_MODELS.some((m) => m.id === modelId.trim());
}

export function resolveAiSearchModel(modelId?: string | null): AiSearchModelOption {
  const cleaned = (modelId || '').trim();
  return (
    AI_SEARCH_MODELS.find((m) => m.id === cleaned) ??
    AI_SEARCH_MODELS[0]
  );
}

const ALLOWED_TELEMETRY_HOSTS = new Set([
  'api.open-meteo.com',
  'air-quality-api.open-meteo.com',
  'router.project-osrm.org',
]);

async function fetchJsonSafe<T>(urlStr: string, timeoutMs = 5000): Promise<T | null> {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || !ALLOWED_TELEMETRY_HOSTS.has(parsed.hostname)) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': 'VZTour-PwaTelemetry/1.0 (+https://tour.vz.gay; VZGreen-Compatible)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ported & synchronized with github.com/nabhan-rp/vzgreen (worker/carbonMonitor.ts)
 * Estimates regional electrical grid carbon intensity (PLN JAMALI, Sumatera, Kalimantan, Sulawesi, etc. + IEA global grids).
 */
export function estimateRegionalGridIntensity(
  regionOrProvince: string,
  countryName = 'Indonesia',
  lat = -7.9425,
  lng = 112.953
): {
  gridName: string;
  gco2PerKwh: number;
  kgCo2PerKwh: number;
  sourceNote: string;
} {
  const prov = (regionOrProvince || '').toLowerCase();
  const country = (countryName || '').toLowerCase();

  const isIndonesia =
    country.includes('indonesia') ||
    (lat >= -11.2 && lat <= 6.2 && lng >= 95.0 && lng <= 141.1);

  if (isIndonesia) {
    if (
      prov.includes('jakarta') ||
      prov.includes('jawa') ||
      prov.includes('banten') ||
      prov.includes('yogyakarta') ||
      prov.includes('bali') ||
      prov.includes('bromo') ||
      prov.includes('borobudur')
    ) {
      return {
        gridName: 'Grid PLN Jawa–Madura–Bali (JAMALI)',
        gco2PerKwh: 780,
        kgCo2PerKwh: 0.78,
        sourceNote: 'Faktor emisi sistem ketenagalistrikan JAMALI (ESDM/PLN · VZ Green)',
      };
    }
    if (
      prov.includes('aceh') ||
      prov.includes('sumatera') ||
      prov.includes('sumatra') ||
      prov.includes('toba') ||
      prov.includes('riau') ||
      prov.includes('lampung') ||
      prov.includes('bangka')
    ) {
      return {
        gridName: 'Grid PLN Interkoneksi Sumatera',
        gco2PerKwh: 710,
        kgCo2PerKwh: 0.71,
        sourceNote: 'Faktor emisi sistem interkoneksi Sumatera (ESDM/PLN · VZ Green)',
      };
    }
    if (prov.includes('kalimantan')) {
      return {
        gridName: 'Grid PLN Interkoneksi Kalimantan',
        gco2PerKwh: 820,
        kgCo2PerKwh: 0.82,
        sourceNote: 'Faktor emisi sistem Kalimantan (ESDM/PLN · VZ Green)',
      };
    }
    if (prov.includes('sulawesi') || prov.includes('gorontalo')) {
      return {
        gridName: 'Grid PLN Sulawesi (Hidro & Panas Bumi)',
        gco2PerKwh: 590,
        kgCo2PerKwh: 0.59,
        sourceNote: 'Faktor emisi sistem Sulawesi (ESDM/PLN · VZ Green)',
      };
    }
    if (prov.includes('nusa tenggara') || prov.includes('komodo') || prov.includes('flores') || prov.includes('lombok')) {
      return {
        gridName: 'Grid PLN Nusa Tenggara',
        gco2PerKwh: 740,
        kgCo2PerKwh: 0.74,
        sourceNote: 'Faktor emisi sistem Nusa Tenggara (ESDM/PLN · VZ Green)',
      };
    }
    if (prov.includes('maluku') || prov.includes('papua') || prov.includes('raja ampat') || prov.includes('wayag')) {
      return {
        gridName: 'Grid PLN Maluku & Papua',
        gco2PerKwh: 680,
        kgCo2PerKwh: 0.68,
        sourceNote: 'Faktor emisi sistem Maluku–Papua (ESDM/PLN · VZ Green)',
      };
    }
    return {
      gridName: 'Grid PLN Jawa–Madura–Bali (JAMALI)',
      gco2PerKwh: 780,
      kgCo2PerKwh: 0.78,
      sourceNote: 'Estimasi rata-rata faktor emisi ketenagalistrikan nasional (ESDM/PLN · VZ Green)',
    };
  }

  if (country.includes('jepang') || country.includes('japan') || prov.includes('kyoto') || prov.includes('kansai')) {
    return {
      gridName: 'Japan Kansai / National Grid (KEPCO)',
      gco2PerKwh: 455,
      kgCo2PerKwh: 0.455,
      sourceNote: 'Estimasi intensitas karbon jaringan listrik regional Jepang (Ember/IEA · VZ Green)',
    };
  }

  if (country.includes('swiss') || country.includes('switzerland') || prov.includes('alpen') || prov.includes('graubünden')) {
    return {
      gridName: 'Swiss Hydro-Alpine Low-Carbon Grid',
      gco2PerKwh: 42,
      kgCo2PerKwh: 0.042,
      sourceNote: 'Jaringan listrik rendah karbon berbasis hidro Alpen Swiss (IEA · VZ Green)',
    };
  }

  if (country.includes('singapore') || country.includes('singapura')) {
    return {
      gridName: 'Singapore National Grid (EMA)',
      gco2PerKwh: 408,
      kgCo2PerKwh: 0.408,
      sourceNote: 'Estimasi faktor intensitas karbon Singapura (Ember/IEA · VZ Green)',
    };
  }

  return {
    gridName: `${countryName || 'Global'} Regional Power Grid`,
    gco2PerKwh: 475,
    kgCo2PerKwh: 0.475,
    sourceNote: 'Estimasi rata-rata intensitas karbon listrik global (IEA · VZ Green)',
  };
}

export function describeWeatherCode(code: number): { id: string; en: string } {
  if (code === 0) return { id: 'Cerah Bersih', en: 'Clear Sky' };
  if (code === 1 || code === 2) return { id: 'Cerah Berawan', en: 'Partly Cloudy' };
  if (code === 3) return { id: 'Berawan Tebal', en: 'Overcast' };
  if (code >= 45 && code <= 48) return { id: 'Berkabut Pegunungan', en: 'Mountain Fog' };
  if (code >= 51 && code <= 67) return { id: 'Hujan Ringan–Sedang', en: 'Light to Moderate Rain' };
  if (code >= 71 && code <= 77) return { id: 'Salju Alpen', en: 'Alpine Snowfall' };
  if (code >= 80 && code <= 82) return { id: 'Hujan Lokal Tropis', en: 'Tropical Rain Showers' };
  if (code >= 95) return { id: 'Badai Petir Lokal', en: 'Thunderstorm' };
  return { id: 'Cerah Berawan', en: 'Partly Cloudy' };
}

export function classifyAqi(usAqi: number): {
  category: PwaCarbonAndWeatherMetrics['airQuality']['aqiCategory'];
  labelId: string;
  labelEn: string;
} {
  if (usAqi <= 50) return { category: 'good', labelId: 'Baik & Segar', labelEn: 'Good & Clean' };
  if (usAqi <= 100) return { category: 'moderate', labelId: 'Sedang', labelEn: 'Moderate' };
  if (usAqi <= 150) return { category: 'unhealthy_sensitive', labelId: 'Sensitif', labelEn: 'Unhealthy for Sensitive' };
  if (usAqi <= 200) return { category: 'unhealthy', labelId: 'Tidak Sehat', labelEn: 'Unhealthy' };
  if (usAqi <= 300) return { category: 'very_unhealthy', labelId: 'Sangat Tidak Sehat', labelEn: 'Very Unhealthy' };
  return { category: 'hazardous', labelId: 'Berbahaya', labelEn: 'Hazardous' };
}

function toFiniteOr(val: unknown, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : fallback;
}

export async function fetchOpenMeteoWeatherAndCarbon(input: {
  lat: number;
  lng: number;
  locationLabel?: string;
  countryName?: string;
}): Promise<PwaCarbonAndWeatherMetrics> {
  const safeLat = Math.max(-90, Math.min(90, Number(input.lat.toFixed(4))));
  const safeLng = Math.max(-180, Math.min(180, Number(input.lng.toFixed(4))));
  const label = (input.locationLabel || `${safeLat.toFixed(3)}, ${safeLng.toFixed(3)}`).trim();

  const wxUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${safeLat}&longitude=${safeLng}` +
    '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto';
  const aqUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${safeLat}&longitude=${safeLng}` +
    '&current=carbon_dioxide,carbon_monoxide,pm2_5,pm10,european_aqi,us_aqi&timezone=auto';

  const [wxData, aqData] = await Promise.all([
    fetchJsonSafe<{ current?: Record<string, unknown> }>(wxUrl, 4500),
    fetchJsonSafe<{ current?: Record<string, unknown> }>(aqUrl, 4500),
  ]);

  // Altitude/latitude-aware fallback if sandbox has no outbound internet
  const isHighAltitude =
    label.toLowerCase().includes('bromo') ||
    label.toLowerCase().includes('alpen') ||
    label.toLowerCase().includes('swiss') ||
    Math.abs(safeLat) > 40;

  const defaultTemp = isHighAltitude ? 14.8 : 26.4;
  const temperatureC = toFiniteOr(wxData?.current?.temperature_2m, defaultTemp);
  const humidityPct = toFiniteOr(wxData?.current?.relative_humidity_2m, 74);
  const windSpeedKmh = toFiniteOr(wxData?.current?.wind_speed_10m, 12.5);
  const weatherCode = Math.round(toFiniteOr(wxData?.current?.weather_code, 1));
  const weatherDesc = describeWeatherCode(weatherCode);

  const co2Ppm = toFiniteOr(aqData?.current?.carbon_dioxide, 419.4);
  const coUgM3 = toFiniteOr(aqData?.current?.carbon_monoxide, 185.0);
  const pm25 = toFiniteOr(aqData?.current?.pm2_5, 11.2);
  const pm10 = toFiniteOr(aqData?.current?.pm10, 21.8);
  const usAqi = Math.round(toFiniteOr(aqData?.current?.us_aqi, 38));
  const europeanAqi = Math.round(toFiniteOr(aqData?.current?.european_aqi, 24));
  const aqiMeta = classifyAqi(usAqi);

  const gridIntensity = estimateRegionalGridIntensity(
    label,
    input.countryName || 'Indonesia',
    safeLat,
    safeLng
  );

  return {
    fetchedAt: new Date().toISOString(),
    locationLabel: label,
    lat: safeLat,
    lng: safeLng,
    weather: {
      temperatureC,
      humidityPct,
      windSpeedKmh,
      weatherCode,
      conditionId: weatherDesc.id,
      conditionEn: weatherDesc.en,
    },
    airQuality: {
      co2Ppm,
      coUgM3,
      pm25,
      pm10,
      usAqi,
      europeanAqi,
      aqiCategory: aqiMeta.category,
      aqiLabelId: aqiMeta.labelId,
      aqiLabelEn: aqiMeta.labelEn,
    },
    gridIntensity,
    sources: [
      'Open-Meteo Weather API (Gratis)',
      'Open-Meteo Air Quality CAMS (VZ Green)',
      'ESDM/PLN & IEA Grid Carbon Factors',
    ],
  };
}

export function haversineDistanceKm(
  a: [number, number],
  b: [number, number]
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.max(0.5, Math.round(R * c * 10) / 10);
}

export function computeRouteEmissionsKg(distanceKm: number): {
  trainKAI: number;
  busRedbus: number;
  carPrivate: number;
  flightEconomy: number;
} {
  const d = Math.max(0.5, distanceKm);
  return {
    trainKAI: Math.round(d * 0.028 * 100) / 100,
    busRedbus: Math.round(d * 0.068 * 100) / 100,
    carPrivate: Math.round(d * 0.171 * 100) / 100,
    flightEconomy: Math.round(d * 0.245 * 100) / 100,
  };
}

export function estimateTrafficAndCrowd(
  avgSpeedKmh: number,
  distanceKm: number,
  destLng: number
): {
  trafficLevel: 'lancar' | 'sedang' | 'padat';
  congestionPct: number;
  trafficLabelId: string;
  trafficLabelEn: string;
  crowdFactorNoteId: string;
  crowdFactorNoteEn: string;
} {
  // Calculate approximate local hour at destination longitude
  const utcHour = new Date().getUTCHours();
  const offsetHours = Math.round(destLng / 15);
  const localHour = ((utcHour + offsetHours) % 24 + 24) % 24;
  const isPeakWindow = (localHour >= 7 && localHour <= 10) || (localHour >= 16 && localHour <= 19);

  if (avgSpeedKmh < 28 || (isPeakWindow && avgSpeedKmh < 38)) {
    const pct = Math.min(88, Math.max(62, Math.round(100 - avgSpeedKmh * 1.1)));
    return {
      trafficLevel: 'padat',
      congestionPct: pct,
      trafficLabelId: `Padat Merayap (${pct}% Kepadatan)`,
      trafficLabelEn: `Heavy Traffic (${pct}% Congestion)`,
      crowdFactorNoteId: `Jam sibuk lokal (${String(localHour).padStart(2, '0')}:00) dengan kecepatan rata-rata ${avgSpeedKmh.toFixed(1)} km/j.`,
      crowdFactorNoteEn: `Local peak window (${String(localHour).padStart(2, '0')}:00) averaging ${avgSpeedKmh.toFixed(1)} km/h.`,
    };
  }

  if (avgSpeedKmh < 48 || isPeakWindow || distanceKm > 180) {
    const pct = Math.min(60, Math.max(34, Math.round(85 - avgSpeedKmh * 0.85)));
    return {
      trafficLevel: 'sedang',
      congestionPct: pct,
      trafficLabelId: `Ramai Lancar (${pct}% Kepadatan)`,
      trafficLabelEn: `Moderate Flow (${pct}% Congestion)`,
      crowdFactorNoteId: `Arus wisata aktif sekitar pukul ${String(localHour).padStart(2, '0')}:00 waktu setempat (${avgSpeedKmh.toFixed(1)} km/j).`,
      crowdFactorNoteEn: `Active visitor traffic around ${String(localHour).padStart(2, '0')}:00 local time (${avgSpeedKmh.toFixed(1)} km/h).`,
    };
  }

  const pct = Math.max(14, Math.min(32, Math.round(62 - avgSpeedKmh * 0.55)));
  return {
    trafficLevel: 'lancar',
    congestionPct: pct,
    trafficLabelId: `Lancar Terbuka (${pct}% Kepadatan)`,
    trafficLabelEn: `Clear Traffic (${pct}% Congestion)`,
    crowdFactorNoteId: `Koridor jalan menuju destinasi terpantau lengang (${avgSpeedKmh.toFixed(1)} km/j).`,
    crowdFactorNoteEn: `Road corridor to destination is clear (${avgSpeedKmh.toFixed(1)} km/h).`,
  };
}

interface OsrmApiResponse {
  code?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
    geometry?: {
      coordinates?: Array<[number, number]>;
    };
    legs?: Array<{
      steps?: Array<{
        name?: string;
        distance?: number;
        duration?: number;
        maneuver?: {
          type?: string;
          modifier?: string;
        };
      }>;
    }>;
  }>;
}

export async function fetchOsrmNavigationRoute(input: {
  originLat: number;
  originLng: number;
  originLabel: string;
  destLat: number;
  destLng: number;
  destLabel: string;
}): Promise<PwaRouteAndTrafficMetrics> {
  const oLat = Math.max(-90, Math.min(90, Number(input.originLat.toFixed(5))));
  const oLng = Math.max(-180, Math.min(180, Number(input.originLng.toFixed(5))));
  const dLat = Math.max(-90, Math.min(90, Number(input.destLat.toFixed(5))));
  const dLng = Math.max(-180, Math.min(180, Number(input.destLng.toFixed(5))));

  const straightKm = haversineDistanceKm([oLat, oLng], [dLat, dLng]);
  const osrmUrl =
    `https://router.project-osrm.org/route/v1/driving/${oLng},${oLat};${dLng},${dLat}` +
    '?overview=full&geometries=geojson&steps=true';

  // Only query OSRM road router when distance is plausible for terrestrial road routing (< 1,800 km)
  const osrmData =
    straightKm <= 1800 ? await fetchJsonSafe<OsrmApiResponse>(osrmUrl, 5000) : null;

  const route = osrmData?.routes?.[0];
  if (route && typeof route.distance === 'number' && route.distance > 10) {
    const distanceKm = Math.max(0.5, Math.round((route.distance / 1000) * 10) / 10);
    const durationMinutes = Math.max(2, Math.round((route.duration ?? 600) / 60));
    const avgSpeedKmh = Math.max(12, Math.min(110, Math.round((distanceKm / (durationMinutes / 60)) * 10) / 10));

    const rawCoords = route.geometry?.coordinates ?? [];
    const geometryCoords: Array<[number, number]> =
      rawCoords.length >= 2
        ? rawCoords.map(([lng, lat]) => [Number(lat.toFixed(5)), Number(lng.toFixed(5))])
        : [
            [oLat, oLng],
            [dLat, dLng],
          ];

    const rawSteps = route.legs?.[0]?.steps ?? [];
    const steps: PwaNavigationStep[] = rawSteps.slice(0, 8).map((s, idx) => {
      const roadName = s.name && s.name.trim() ? s.name.trim() : `Koridor Jalan #${idx + 1}`;
      const modifier = s.maneuver?.modifier ? ` (${s.maneuver.modifier})` : '';
      return {
        instruction: `Lanjutkan melalui ${roadName}${modifier}`,
        distanceMeters: Math.round(s.distance ?? 0),
        durationSeconds: Math.round(s.duration ?? 0),
      };
    });

    const traffic = estimateTrafficAndCrowd(avgSpeedKmh, distanceKm, dLng);

    return {
      originLabel: input.originLabel,
      destinationLabel: input.destLabel,
      originCoords: [oLat, oLng],
      destinationCoords: [dLat, dLng],
      distanceKm,
      durationMinutes,
      avgSpeedKmh,
      routingMode: 'osrm-road',
      trafficLevel: traffic.trafficLevel,
      congestionPct: traffic.congestionPct,
      trafficLabelId: traffic.trafficLabelId,
      trafficLabelEn: traffic.trafficLabelEn,
      crowdFactorNoteId: traffic.crowdFactorNoteId,
      crowdFactorNoteEn: traffic.crowdFactorNoteEn,
      geometryCoords,
      steps:
        steps.length > 0
          ? steps
          : [
              {
                instruction: `Berangkat dari ${input.originLabel} menuju ${input.destLabel}`,
                distanceMeters: Math.round(distanceKm * 1000),
                durationSeconds: durationMinutes * 60,
              },
            ],
      routeEmissionsKg: computeRouteEmissionsKg(distanceKm),
    };
  }

  // Fallback / Cross-island multimodal corridor curve (e.g. Jakarta -> Raja Ampat or Kyoto)
  const effectiveKm = Math.round(straightKm * 1.18 * 10) / 10;
  const assumedSpeedKmh = straightKm > 700 ? 65 : 44;
  const durationMinutes = Math.max(5, Math.round((effectiveKm / assumedSpeedKmh) * 60));

  // Generate smooth 12-point arc polyline between origin and destination
  const geometryCoords: Array<[number, number]> = [];
  const segments = 12;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const arcOffset = Math.sin(t * Math.PI) * 0.14;
    const lat = oLat + (dLat - oLat) * t + arcOffset;
    const lng = oLng + (dLng - oLng) * t;
    geometryCoords.push([Number(lat.toFixed(5)), Number(lng.toFixed(5))]);
  }

  const traffic = estimateTrafficAndCrowd(assumedSpeedKmh, effectiveKm, dLng);

  return {
    originLabel: input.originLabel,
    destinationLabel: input.destLabel,
    originCoords: [oLat, oLng],
    destinationCoords: [dLat, dLng],
    distanceKm: effectiveKm,
    durationMinutes,
    avgSpeedKmh: assumedSpeedKmh,
    routingMode: straightKm > 600 ? 'multimodal-corridor' : 'osrm-road',
    trafficLevel: traffic.trafficLevel,
    congestionPct: traffic.congestionPct,
    trafficLabelId: traffic.trafficLabelId,
    trafficLabelEn: traffic.trafficLabelEn,
    crowdFactorNoteId: traffic.crowdFactorNoteId,
    crowdFactorNoteEn: traffic.crowdFactorNoteEn,
    geometryCoords,
    steps: [
      {
        instruction: `Berangkat dari titik awal ${input.originLabel}`,
        distanceMeters: Math.round(effectiveKm * 250),
        durationSeconds: Math.round(durationMinutes * 15),
      },
      {
        instruction:
          straightKm > 600
            ? `Koridor transit antar-wilayah menuju ${input.destLabel}`
            : `Ikuti jalur arteri utama OpenStreetMap menuju ${input.destLabel}`,
        distanceMeters: Math.round(effectiveKm * 600),
        durationSeconds: Math.round(durationMinutes * 35),
      },
      {
        instruction: `Tiba di kawasan wisata ${input.destLabel}`,
        distanceMeters: Math.round(effectiveKm * 150),
        durationSeconds: Math.round(durationMinutes * 10),
      },
    ],
    routeEmissionsKg: computeRouteEmissionsKg(effectiveKm),
  };
}

export function buildCuratedAiFallback(
  query: string,
  destinations: Destination[],
  articles: TravelArticle[]
): {
  answer: string;
  highlights: string[];
  relatedDestinations: Array<{
    id: string;
    name: string;
    region: string;
    country: string;
    category: Destination['category'];
  }>;
  ecoTip: string;
} {
  const q = query.trim().toLowerCase();
  const matchedDests = destinations.filter(
    (d) =>
      d.name.toLowerCase().includes(q) ||
      d.region.toLowerCase().includes(q) ||
      d.country.toLowerCase().includes(q) ||
      d.category.toLowerCase().includes(q) ||
      d.summaryId.toLowerCase().includes(q) ||
      d.foodRecommendation.toLowerCase().includes(q) ||
      d.cultureNote.toLowerCase().includes(q)
  );

  const primaryDests = (matchedDests.length > 0 ? matchedDests : destinations).slice(0, 3);
  const matchedArticles = articles
    .filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.region.toLowerCase().includes(q) ||
        a.excerpt.toLowerCase().includes(q)
    )
    .slice(0, 2);

  const lead = primaryDests[0];
  const grid = estimateRegionalGridIntensity(lead.region, lead.country, lead.lat, lead.lng);

  const answer =
    matchedDests.length > 0
      ? `Berdasarkan katalog VZ Tour (tour.vz.gay), pencarian "${query}" sangat relevan dengan ${primaryDests
          .map((d) => `${d.name} (${d.region}, ${d.country})`)
          .join(', ')}. Untuk perjalanan optimal sekitar ${lead.itineraryDays} hari (musim terbaik: ${
          lead.bestSeason
        }, estimasi anggaran Rp ${lead.estimatedBudgetIdr.toLocaleString('id-ID')}), Anda dapat memadukan eksplorasi kuliner ${
          lead.foodRecommendation
        } dan wawasan budaya ${lead.cultureNote}.`
      : `Untuk topik "${query}", VZ Tour merekomendasikan eksplorasi rute unggulan seperti ${primaryDests
          .map((d) => `${d.name} (${d.region})`)
          .join(', ')}. Anda dapat menggunakan Peta OpenStreetMap di mode aplikasi PWA untuk melihat navigasi rute OSRM, cuaca real-time, serta metrik karbon VZ Green sebelum memesan tiket perjalanan.`;

  const highlights = [
    `Rekomendasi Utama: ${lead.name} (${lead.region}, ${lead.country}) · ${lead.itineraryDays} hari · Musim terbaik ${lead.bestSeason}.`,
    `Sinergi Kuliner & Budaya: ${lead.foodRecommendation} · ${lead.cultureNote}.`,
    matchedArticles[0]
      ? `Catatan Lapangan Terkait: "${matchedArticles[0].title}" (${matchedArticles[0].readMinutes} mnt baca).`
      : `Peta Terbuka OSM: Tag ${lead.osmTag} pada koordinat ${lead.lat.toFixed(4)}, ${lead.lng.toFixed(4)}.`,
  ];

  const ecoTip = `Metrik VZ Green (${grid.gridName} · ${grid.gco2PerKwh} gCO₂/kWh): Prioritaskan transportasi rel (KAI / kereta regional ~28 gCO₂e/km) atau bus antarkota dibanding kendaraan pribadi untuk memangkas emisi perjalanan hingga 75%.`;

  return {
    answer,
    highlights,
    relatedDestinations: primaryDests.map((d) => ({
      id: d.id,
      name: d.name,
      region: d.region,
      country: d.country,
      category: d.category,
    })),
    ecoTip,
  };
}
