'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Activity,
  CheckCircle2,
  CloudSun,
  Crosshair,
  ExternalLink,
  ImagePlus,
  Leaf,
  MapPin,
  Navigation,
  PlusCircle,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Wind,
  Zap,
} from 'lucide-react';
import type {
  Destination,
  DestinationCategory,
  Locale,
  OsmContribution,
  PwaMapTelemetryPayload,
} from '@/lib/types';
import { usePWAInstall } from './PWAInstallButton';

const OsmLeafletCanvas = dynamic(() => import('./OsmLeafletCanvas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[460px] w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-xs text-slate-500 dark:border-[#242936] dark:bg-[#12151d] dark:text-slate-400 lg:h-[560px]">
      Memuat peta OpenStreetMap...
    </div>
  ),
});

interface NominatimPlace {
  id: string;
  displayName: string;
  lat: number;
  lng: number;
  osmClass: string;
  osmType: string;
}

interface OriginPreset {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

const ORIGIN_PRESETS: OriginPreset[] = [
  { id: 'origin-surabaya', label: 'Surabaya (Stasiun Gubeng)', lat: -7.2654, lng: 112.7519 },
  { id: 'origin-jakarta', label: 'Jakarta Pusat (Stasiun Gambir)', lat: -6.1767, lng: 106.8306 },
  { id: 'origin-yogya', label: 'Yogyakarta (Malioboro / Tugu)', lat: -7.7893, lng: 110.3631 },
  { id: 'origin-malang', label: 'Kota Malang (Stasiun Malang)', lat: -7.9772, lng: 112.637 },
  { id: 'origin-medan', label: 'Medan (Sumatera Utara)', lat: 3.5952, lng: 98.6722 },
  { id: 'origin-osaka', label: 'Osaka Station (Kansai, Jepang)', lat: 34.7025, lng: 135.4959 },
  { id: 'origin-zurich', label: 'Zürich HB (Swiss)', lat: 47.3779, lng: 8.5403 },
];

interface InteractiveMapSectionProps {
  locale: Locale;
  destinations: Destination[];
  contributions: OsmContribution[];
  initialFocusDestinationId?: string;
  onAddContribution: (payload: {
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
  }) => Promise<{ ok: boolean; data?: OsmContribution; error?: string }>;
  defaultContributorName?: string;
  authToken?: string | null;
}

export function InteractiveMapSection({
  locale,
  destinations,
  contributions,
  initialFocusDestinationId,
  onAddContribution,
  defaultContributorName = '',
  authToken = null,
}: InteractiveMapSectionProps) {
  const { isPwaActive } = usePWAInstall();
  const isId = locale === 'id';

  const initialDest = destinations.find((d) => d.id === initialFocusDestinationId) ?? destinations[0];

  const [center, setCenter] = useState<[number, number]>(
    initialDest ? [initialDest.lat, initialDest.lng] : [-2.5489, 118.0149]
  );
  const [zoom, setZoom] = useState<number>(initialDest ? 10 : 5);
  const [pickedPoint, setPickedPoint] = useState<[number, number] | null>(
    initialDest ? [initialDest.lat, initialDest.lng] : null
  );

  // PWA-Exclusive Navigation, Traffic, Weather & VZ Green Carbon State
  const [originPresetId, setOriginPresetId] = useState<string>(ORIGIN_PRESETS[0].id);
  const [customOriginCoords, setCustomOriginCoords] = useState<[number, number] | null>(null);
  const [customOriginLabel, setCustomOriginLabel] = useState<string>('');
  const [targetDestId, setTargetDestId] = useState<string>(initialDest?.id ?? 'dest-bromo');
  const [pwaTelemetry, setPwaTelemetry] = useState<PwaMapTelemetryPayload | null>(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState<boolean>(false);
  const [showRouteSteps, setShowRouteSteps] = useState<boolean>(false);

  // Nominatim Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<NominatimPlace[]>([]);
  const [searching, setSearching] = useState(false);

  // Contribution Form State
  const [name, setName] = useState('');
  const [region, setRegion] = useState('');
  const [category, setCategory] = useState<DestinationCategory>('alam');
  const [osmTag, setOsmTag] = useState('tourism=viewpoint');
  const [latInput, setLatInput] = useState(initialDest ? String(initialDest.lat) : '-7.79558');
  const [lngInput, setLngInput] = useState(initialDest ? String(initialDest.lng) : '110.36949');
  const [description, setDescription] = useState('');
  const [contributorName, setContributorName] = useState(defaultContributorName);
  const [photoUrl, setPhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [pushToOsm, setPushToOsm] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [lastSubmitted, setLastSubmitted] = useState<OsmContribution | null>(null);

  const loadPwaTelemetry = useCallback(
    async (
      oLat: number,
      oLng: number,
      oLabel: string,
      dLat: number,
      dLng: number,
      dLabel: string,
      dCountry: string
    ) => {
      setLoadingTelemetry(true);
      try {
        const params = new URLSearchParams({
          lat: String(dLat),
          lng: String(dLng),
          label: dLabel,
          country: dCountry,
          originLat: String(oLat),
          originLng: String(oLng),
          originLabel: oLabel,
          destLat: String(dLat),
          destLng: String(dLng),
          destLabel: dLabel,
        });
        const res = await fetch(`/api/map/pwa-telemetry?${params.toString()}`);
        const json = (await res.json()) as PwaMapTelemetryPayload;
        if (res.ok && json.ok) {
          setPwaTelemetry(json);
        }
      } catch {
        // ignore offline telemetry fetch error
      } finally {
        setLoadingTelemetry(false);
      }
    },
    []
  );

  // Automatically fetch PWA telemetry when running inside PWA mode
  useEffect(() => {
    if (!isPwaActive) return;

    const targetDest =
      destinations.find((d) => d.id === targetDestId) ?? destinations[0];
    if (!targetDest) return;

    const presetOrigin =
      ORIGIN_PRESETS.find((o) => o.id === originPresetId) ?? ORIGIN_PRESETS[0];
    const oLat = customOriginCoords ? customOriginCoords[0] : presetOrigin.lat;
    const oLng = customOriginCoords ? customOriginCoords[1] : presetOrigin.lng;
    const oLabel = customOriginLabel || presetOrigin.label;

    let active = true;
    const params = new URLSearchParams({
      lat: String(targetDest.lat),
      lng: String(targetDest.lng),
      label: `${targetDest.name} (${targetDest.region})`,
      country: targetDest.country,
      originLat: String(oLat),
      originLng: String(oLng),
      originLabel: oLabel,
      destLat: String(targetDest.lat),
      destLng: String(targetDest.lng),
      destLabel: `${targetDest.name} (${targetDest.region})`,
    });

    fetch(`/api/map/pwa-telemetry?${params.toString()}`)
      .then((r) => r.json())
      .then((json: PwaMapTelemetryPayload) => {
        if (active && json.ok) {
          setPwaTelemetry(json);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [
    isPwaActive,
    targetDestId,
    originPresetId,
    customOriginCoords,
    customOriginLabel,
    destinations,
  ]);

  const handleUseMyGpsOrigin = () => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setCustomOriginCoords([lat, lng]);
        setCustomOriginLabel(isId ? `Lokasi GPS Saya (${lat.toFixed(3)}, ${lng.toFixed(3)})` : `My GPS (${lat.toFixed(3)}, ${lng.toFixed(3)})`);
      },
      () => {
        // If geolocation permission denied in sandbox, use Jakarta Gambir preset
        setCustomOriginCoords([-6.1767, 106.8306]);
        setCustomOriginLabel('Lokasi GPS (Jakarta Pusat)');
      },
      { timeout: 4000 }
    );
  };

  const handleSearchOsm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/osm/search?q=${encodeURIComponent(searchQuery.trim())}`);
      const json = (await res.json()) as { ok: boolean; data?: NominatimPlace[] };
      setSearchResults(json.data ?? []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSelectSearchPlace = (place: NominatimPlace) => {
    setCenter([place.lat, place.lng]);
    setZoom(14);
    setPickedPoint([place.lat, place.lng]);
    setLatInput(place.lat.toFixed(6));
    setLngInput(place.lng.toFixed(6));
    if (!name.trim()) {
      setName(place.displayName.split(',')[0].trim());
    }
    setSearchResults([]);
    if (isPwaActive) {
      const presetOrigin =
        ORIGIN_PRESETS.find((o) => o.id === originPresetId) ?? ORIGIN_PRESETS[0];
      const oLat = customOriginCoords ? customOriginCoords[0] : presetOrigin.lat;
      const oLng = customOriginCoords ? customOriginCoords[1] : presetOrigin.lng;
      const oLabel = customOriginLabel || presetOrigin.label;
      loadPwaTelemetry(
        oLat,
        oLng,
        oLabel,
        place.lat,
        place.lng,
        place.displayName.split(',').slice(0, 2).join(',').trim(),
        'Indonesia'
      );
    }
  };

  const handleMapClick = (lat: number, lng: number) => {
    setPickedPoint([lat, lng]);
    setLatInput(lat.toFixed(6));
    setLngInput(lng.toFixed(6));
  };

  const handleUploadLocationPhoto = async (file: File | null) => {
    if (!file) return;
    setFormError('');
    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('scope', 'osm');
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
        setFormError(json.error ?? 'Gagal mengunggah foto lokasi.');
        return;
      }
      setPhotoUrl(json.media.publicUrl);
    } catch {
      setFormError('Gagal mengunggah foto ke penyimpanan media.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setLastSubmitted(null);

    const parsedLat = Number(latInput);
    const parsedLng = Number(lngInput);
    if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
      setFormError('Koordinat latitude harus angka antara -90 hingga 90.');
      return;
    }
    if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
      setFormError('Koordinat longitude harus angka antara -180 hingga 180.');
      return;
    }
    if (name.trim().length < 3) {
      setFormError('Nama tempat wisata minimal 3 karakter.');
      return;
    }
    if (description.trim().length < 10) {
      setFormError('Deskripsi lokasi minimal 10 karakter agar bermanfaat bagi pemeta OpenStreetMap.');
      return;
    }

    setSubmitting(true);
    const result = await onAddContribution({
      name: name.trim(),
      category,
      osmTag,
      lat: parsedLat,
      lng: parsedLng,
      description: description.trim(),
      region: region.trim() || 'Indonesia',
      contributorName: contributorName.trim() || defaultContributorName || 'Komunitas VZ Tour',
      pushToOsm,
      photoUrl: photoUrl || undefined,
    });
    setSubmitting(false);

    if (!result.ok || !result.data) {
      setFormError(result.error ?? 'Gagal menyimpan lokasi wisata.');
      return;
    }

    setLastSubmitted(result.data);
    setCenter([result.data.lat, result.data.lng]);
    setZoom(14);
    setPickedPoint([result.data.lat, result.data.lng]);
    setName('');
    setRegion('');
    setDescription('');
    setPhotoUrl('');
  };

  const activeRouteGeometry =
    isPwaActive && pwaTelemetry?.navigation?.geometryCoords
      ? pwaTelemetry.navigation.geometryCoords
      : undefined;

  const activeOriginPoint =
    isPwaActive && pwaTelemetry?.navigation?.originCoords
      ? pwaTelemetry.navigation.originCoords
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 md:flex-row md:items-end md:justify-between dark:border-[#242936]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isId
              ? 'Peta Wisata OpenStreetMap & Kontribusi Upstream'
              : 'Interactive OpenStreetMap & Upstream Contributions'}
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
            {isId
              ? 'Berbasis peta gratis OpenStreetMap (Leaflet + Nominatim). Setiap lokasi wisata baru yang Anda tambahkan tersimpan di VZ Tour sekaligus diteruskan langsung ke OpenStreetMap Notes API dan siap disunting melalui OSM iD Editor.'
              : 'Powered by free OpenStreetMap (Leaflet + Nominatim). New locations are saved in VZ Tour and pushed directly to OpenStreetMap Notes API plus prefilled OSM iD Editor links.'}
          </p>
        </div>

        {/* Quick Destination Focus Presets */}
        <div className="flex flex-wrap items-center gap-2">
          {destinations.slice(0, 5).map((d) => {
            const shortLabel =
              d.id === 'dest-bromo'
                ? 'Gunung Bromo'
                : d.id === 'dest-raja-ampat'
                  ? 'Raja Ampat'
                  : d.id === 'dest-borobudur'
                    ? 'Borobudur'
                    : d.id === 'dest-kyoto'
                      ? 'Kyoto'
                      : d.id === 'dest-swiss-alps'
                        ? 'Alpen Swiss'
                        : d.region;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setTargetDestId(d.id);
                  setCenter([d.lat, d.lng]);
                  setZoom(11);
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-500/50 dark:border-[#242936] dark:bg-[#12151d] dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                {shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* PWA-EXCLUSIVE TELEMETRY & NAVIGATION INSTRUMENT PANEL (Completely hidden when !isPwaActive) */}
      {isPwaActive && (
        <section
          aria-label={isId ? 'Instrumen Navigasi & Telemetri Peta Mode PWA' : 'PWA Map Navigation & Telemetry Instruments'}
          data-testid="pwa-exclusive-map-panel"
          className="space-y-4 overflow-hidden rounded-xl border border-slate-200 bg-white p-5 dark:border-[#242936] dark:bg-[#12151d]"
        >
          <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#242936]">
            <div>
              <p className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                Mode Aplikasi PWA Aktif · Telemetri Lapangan Terbuka (OSRM · Open-Meteo · VZ Green)
              </p>
              <h2 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-white">
                {isId
                  ? 'Navigasi Rute, Keramaian Lalu Lintas, Cuaca & Metrik Peta Karbon'
                  : 'Route Navigation, Traffic Congestion, Weather & Carbon Map Metrics'}
              </h2>
            </div>

            {/* Route Origin & Destination Selector Controls */}
            <div className="flex flex-wrap items-center gap-2 max-w-full">
              <select
                aria-label={isId ? 'Titik Keberangkatan' : 'Origin Point'}
                value={originPresetId}
                onChange={(e) => {
                  setOriginPresetId(e.target.value);
                  setCustomOriginCoords(null);
                  setCustomOriginLabel('');
                }}
                className="w-full max-w-full truncate rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none sm:w-auto dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
              >
                {ORIGIN_PRESETS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {isId ? 'Asal: ' : 'From: '}
                    {o.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleUseMyGpsOrigin}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-slate-200 dark:hover:bg-[#191f2d] whitespace-nowrap shrink-0"
              >
                <Crosshair className="h-3.5 w-3.5 text-blue-500" />
                {isId ? 'GPS Saya' : 'My GPS'}
              </button>

              <select
                aria-label={isId ? 'Tujuan Wisata' : 'Target Destination'}
                value={targetDestId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setTargetDestId(nextId);
                  const found = destinations.find((d) => d.id === nextId);
                  if (found) {
                    setCenter([found.lat, found.lng]);
                    setZoom(10);
                  }
                }}
                className="w-full max-w-full truncate rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none sm:w-auto dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
              >
                {destinations.map((d) => (
                  <option key={d.id} value={d.id}>
                    {isId ? 'Tujuan: ' : 'To: '}
                    {d.name} ({d.region})
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={loadingTelemetry}
                onClick={() => {
                  const targetDest =
                    destinations.find((d) => d.id === targetDestId) ?? destinations[0];
                  const presetOrigin =
                    ORIGIN_PRESETS.find((o) => o.id === originPresetId) ?? ORIGIN_PRESETS[0];
                  if (!targetDest) return;
                  loadPwaTelemetry(
                    customOriginCoords ? customOriginCoords[0] : presetOrigin.lat,
                    customOriginCoords ? customOriginCoords[1] : presetOrigin.lng,
                    customOriginLabel || presetOrigin.label,
                    targetDest.lat,
                    targetDest.lng,
                    `${targetDest.name} (${targetDest.region})`,
                    targetDest.country
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingTelemetry ? 'animate-spin' : ''}`} />
                {loadingTelemetry ? (isId ? 'Memuat...' : 'Loading...') : isId ? 'Segarkan Rute' : 'Refresh Route'}
              </button>
            </div>
          </div>

          {pwaTelemetry && (
            <div className="space-y-4">
              {/* 4-Column Tabular Telemetry Grid */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {/* 1. OSRM Navigation */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-[#242936] dark:bg-[#0d1017]">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                      <Navigation className="h-3.5 w-3.5 text-blue-500" />
                      {isId ? 'Navigasi Rute OSRM' : 'OSRM Navigation'}
                    </span>
                    <span className="font-mono text-[11px]">
                      {pwaTelemetry.navigation?.routingMode === 'osrm-road' ? 'OSRM v1' : 'Koridor'}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                    {pwaTelemetry.navigation
                      ? `${pwaTelemetry.navigation.distanceKm} km · ${pwaTelemetry.navigation.durationMinutes} mnt`
                      : '—'}
                  </p>
                  <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-400">
                    {pwaTelemetry.navigation
                      ? `${pwaTelemetry.navigation.originLabel} → ${pwaTelemetry.navigation.destinationLabel}`
                      : ''}
                  </p>
                  {pwaTelemetry.navigation && (
                    <button
                      type="button"
                      onClick={() => setShowRouteSteps((s) => !s)}
                      className="mt-2 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      {showRouteSteps
                        ? isId
                          ? 'Sembunyikan Langkah Jalan'
                          : 'Hide Turn Steps'
                        : isId
                          ? `Lihat ${pwaTelemetry.navigation.steps.length} Langkah Navigasi`
                          : `View ${pwaTelemetry.navigation.steps.length} Turn Steps`}
                    </button>
                  )}
                </div>

                {/* 2. Traffic Crowd & Congestion */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-[#242936] dark:bg-[#0d1017]">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                      <Activity className="h-3.5 w-3.5 text-amber-500" />
                      {isId ? 'Keramaian Lalu Lintas' : 'Traffic Congestion'}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums">
                      {pwaTelemetry.navigation ? `${pwaTelemetry.navigation.avgSpeedKmh} km/j` : ''}
                    </span>
                  </div>
                  <p
                    className={`mt-2 font-mono text-base font-bold tabular-nums ${
                      pwaTelemetry.navigation?.trafficLevel === 'padat'
                        ? 'text-rose-600 dark:text-rose-400'
                        : pwaTelemetry.navigation?.trafficLevel === 'sedang'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {pwaTelemetry.navigation
                      ? isId
                        ? pwaTelemetry.navigation.trafficLabelId
                        : pwaTelemetry.navigation.trafficLabelEn
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {pwaTelemetry.navigation
                      ? isId
                        ? pwaTelemetry.navigation.crowdFactorNoteId
                        : pwaTelemetry.navigation.crowdFactorNoteEn
                      : ''}
                  </p>
                </div>

                {/* 3. Open-Meteo Real-Time Weather & Temperature */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-[#242936] dark:bg-[#0d1017]">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                      <CloudSun className="h-3.5 w-3.5 text-sky-500" />
                      {isId ? 'Cuaca & Suhu Lokasi' : 'Weather & Temperature'}
                    </span>
                    <span className="font-mono text-[11px]">Open-Meteo</span>
                  </div>
                  <p className="mt-2 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                    {pwaTelemetry.environment.weather.temperatureC}°C ·{' '}
                    {isId
                      ? pwaTelemetry.environment.weather.conditionId
                      : pwaTelemetry.environment.weather.conditionEn}
                  </p>
                  <p className="mt-1 flex items-center gap-2 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                    <Wind className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      {isId ? 'Kelembapan' : 'Humidity'} {pwaTelemetry.environment.weather.humidityPct}% ·{' '}
                      {isId ? 'Angin' : 'Wind'} {pwaTelemetry.environment.weather.windSpeedKmh} km/j
                    </span>
                  </p>
                </div>

                {/* 4. VZ Green Carbon Map Metrics (CO2 ppm, AQI, PLN Grid) */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-[#242936] dark:bg-[#0d1017]">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                      <Leaf className="h-3.5 w-3.5 text-emerald-500" />
                      {isId ? 'Metrik Karbon VZ Green' : 'VZ Green Carbon Metrics'}
                    </span>
                    <a
                      href="https://green.vz.gay"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-[11px] text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      green.vz.gay
                    </a>
                  </div>
                  <p className="mt-2 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                    CO₂ {pwaTelemetry.environment.airQuality.co2Ppm} ppm · AQI {pwaTelemetry.environment.airQuality.usAqi}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                    <Zap className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <span className="truncate">
                      {pwaTelemetry.environment.gridIntensity.gridName} ({pwaTelemetry.environment.gridIntensity.gco2PerKwh} gCO₂/kWh)
                    </span>
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    PM2.5: {pwaTelemetry.environment.airQuality.pm25} µg/m³ ·{' '}
                    {isId
                      ? pwaTelemetry.environment.airQuality.aqiLabelId
                      : pwaTelemetry.environment.airQuality.aqiLabelEn}
                  </p>
                </div>
              </div>

              {/* Route Carbon Footprint Comparison Strip (KAI vs redBus vs Car vs Flight) */}
              {pwaTelemetry.navigation && (
                <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-[#242936] dark:bg-[#0d1017]/80">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {isId
                      ? `Perbandingan Jejak Karbon Rute (${pwaTelemetry.navigation.distanceKm} km):`
                      : `Route Carbon Footprint Comparison (${pwaTelemetry.navigation.distanceKm} km):`}
                  </span>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      Kereta KAI: {pwaTelemetry.navigation.routeEmissionsKg.trainKAI} kg CO₂e
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Bus redBus: {pwaTelemetry.navigation.routeEmissionsKg.busRedbus} kg CO₂e</span>
                    <span aria-hidden="true">·</span>
                    <span>Mobil: {pwaTelemetry.navigation.routeEmissionsKg.carPrivate} kg CO₂e</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-600 dark:text-amber-400">
                      Pesawat: {pwaTelemetry.navigation.routeEmissionsKg.flightEconomy} kg CO₂e
                    </span>
                  </div>
                </div>
              )}

              {/* Collapsible Turn-by-Turn Steps */}
              {showRouteSteps && pwaTelemetry.navigation && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-[#242936] dark:bg-[#0d1017]">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {isId ? 'Panduan Langkah Navigasi OSRM:' : 'OSRM Turn-by-Turn Steps:'}
                  </p>
                  <ol className="mt-2 list-decimal space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                    {pwaTelemetry.navigation.steps.map((step, idx) => (
                      <li key={`${step.instruction}-${idx}`} className="flex items-center justify-between gap-3">
                        <span>{step.instruction}</span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-500">
                          {(step.distanceMeters / 1000).toFixed(1)} km
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 7 Columns: Search + OpenStreetMap Canvas + Community Contributions Log */}
        <div className="space-y-4 lg:col-span-7">
          <form onSubmit={handleSearchOsm} className="relative flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isId
                    ? 'Cari lokasi global via OpenStreetMap Nominatim (misal: Danau Kelimutu, Kyoto, Labuan Bajo)...'
                    : 'Search worldwide via OpenStreetMap Nominatim...'
                }
                aria-label="Cari lokasi OpenStreetMap"
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#12151d] dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              {searching ? 'Mencari...' : 'Cari OSM'}
            </button>
          </form>

          {searchResults.length > 0 && (
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-[#242936] dark:border-[#242936] dark:bg-[#12151d]">
              {searchResults.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => handleSelectSearchPlace(place)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-[#1a1f2c]"
                >
                  <span className="truncate font-medium text-slate-800 dark:text-slate-200">{place.displayName}</span>
                  <span className="font-mono text-slate-500 whitespace-nowrap shrink-0">
                    {place.lat.toFixed(4)}, {place.lng.toFixed(4)}
                  </span>
                </button>
              ))}
            </div>
          )}

          <OsmLeafletCanvas
            destinations={destinations}
            contributions={contributions}
            selectedCenter={center}
            selectedZoom={zoom}
            pickedPoint={pickedPoint}
            onMapClick={handleMapClick}
            routeGeometry={activeRouteGeometry}
            originPoint={activeOriginPoint}
          />

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isId
              ? 'Tips: Klik langsung titik mana saja di peta untuk mengisi koordinat latitude & longitude secara otomatis.'
              : 'Tip: Click anywhere on the map to auto-fill latitude and longitude coordinates.'}
          </p>

          {/* Recent Upstream Community Contributions */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#242936] dark:bg-[#12151d]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {isId
                ? `Kontribusi Titik Wisata Terbaru (${contributions.length})`
                : `Recent Community Map Contributions (${contributions.length})`}
            </h2>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-[#1f2430]">
              {contributions.slice(0, 6).map((pin) => (
                <div key={pin.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    {pin.photoUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pin.photoUrl}
                        alt={pin.name}
                        referrerPolicy="no-referrer"
                        className="h-10 w-14 shrink-0 rounded-md border border-slate-200 object-cover dark:border-[#242936]"
                      />
                    )}
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setCenter([pin.lat, pin.lng]);
                          setZoom(15);
                        }}
                        className="text-left text-sm font-semibold text-slate-900 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                      >
                        {pin.name}
                      </button>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{pin.osmTag}</span> · {pin.region} ·{' '}
                        <span className="font-mono tabular-nums">
                          {pin.lat.toFixed(4)}, {pin.lng.toFixed(4)}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      {pin.upstreamStatus === 'submitted-osm-note'
                        ? 'Terkirim ke OSM Notes'
                        : pin.upstreamStatus === 'id-editor-ready'
                          ? 'Siap iD Editor'
                          : 'Tersimpan VZ Tour'}
                    </span>
                    <a
                      href={pin.osmNoteUrl ?? pin.osmIdEditorUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:text-slate-200 dark:hover:bg-[#1c2230]"
                    >
                      OSM
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right 5 Columns: Dual-Sync Contribution Form (VZ Tour + OpenStreetMap Upstream API) */}
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#242936] dark:bg-[#12151d]">
            <div className="flex items-center gap-2">
              <PlusCircle className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {isId ? 'Tambah Lokasi ke VZ Tour & OpenStreetMap' : 'Add Place to VZ Tour & OpenStreetMap'}
              </h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {isId
                ? 'Lokasi yang Anda kirim tidak hanya tersimpan di VZ Tour, tetapi langsung mendorong kontribusi terbuka ke ekosistem OpenStreetMap melalui Notes API 0.6 dan tautan OSM iD Editor.'
                : 'Locations are stored in VZ Tour and simultaneously dispatched upstream to OpenStreetMap Notes API 0.6 plus OSM iD Editor.'}
            </p>

            <form onSubmit={handleSubmitLocation} className="mt-5 space-y-4">
              <div>
                <label htmlFor="osm-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nama Tempat Wisata
                </label>
                <input
                  id="osm-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Pantai Menganti Kebumen"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="osm-lat" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Latitude
                  </label>
                  <input
                    id="osm-lat"
                    type="text"
                    required
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="osm-lng" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Longitude
                  </label>
                  <input
                    id="osm-lng"
                    type="text"
                    required
                    value={lngInput}
                    onChange={(e) => setLngInput(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="osm-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Kategori Wisata
                  </label>
                  <select
                    id="osm-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DestinationCategory)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                  >
                    <option value="alam">Alam</option>
                    <option value="bahari">Bahari</option>
                    <option value="budaya">Budaya</option>
                    <option value="sejarah">Sejarah</option>
                    <option value="kota">Kota & Landmark</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="osm-tag" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Tag OpenStreetMap
                  </label>
                  <select
                    id="osm-tag"
                    value={osmTag}
                    onChange={(e) => setOsmTag(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                  >
                    <option value="tourism=attraction">tourism=attraction</option>
                    <option value="tourism=viewpoint">tourism=viewpoint</option>
                    <option value="tourism=museum">tourism=museum</option>
                    <option value="natural=beach">natural=beach</option>
                    <option value="natural=peak">natural=peak</option>
                    <option value="historic=monument">historic=monument</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="osm-region" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Kota / Wilayah
                  </label>
                  <input
                    id="osm-region"
                    type="text"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    placeholder="Kebumen, Jawa Tengah"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="osm-contributor" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nama Kontributor
                  </label>
                  <input
                    id="osm-contributor"
                    type="text"
                    value={contributorName}
                    onChange={(e) => setContributorName(e.target.value)}
                    placeholder="Nama Anda"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="osm-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Deskripsi Lapangan (untuk VZ Tour & Pemeta OSM)
                </label>
                <textarea
                  id="osm-desc"
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Jelaskan akses jalan, fasilitas parkir, jam buka, atau daya tarik utama lokasi..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="osm-photo-upload" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Foto Lapangan Lokasi (Opsional · JPEG/PNG/WebP maks 5 MB)
                </label>
                <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                  <label
                    htmlFor="osm-photo-upload"
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-slate-200 dark:hover:bg-[#191f2d]"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-blue-500" />
                    {uploadingPhoto ? 'Mengunggah...' : 'Unggah Foto Lokasi'}
                  </label>
                  <input
                    id="osm-photo-upload"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingPhoto}
                    onChange={(e) => handleUploadLocationPhoto(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                  {photoUrl && (
                    <button
                      type="button"
                      onClick={() => setPhotoUrl('')}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-xs text-red-600 hover:bg-red-500/10 dark:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                      Hapus
                    </button>
                  )}
                </div>
                {photoUrl && (
                  <div className="mt-2 overflow-hidden rounded-lg border border-slate-200 dark:border-[#242936]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photoUrl}
                      alt="Pratinjau foto lokasi wisata"
                      referrerPolicy="no-referrer"
                      className="h-28 w-full object-cover"
                    />
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-[#242936] dark:bg-[#0d1017] dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={pushToOsm}
                  onChange={(e) => setPushToOsm(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>
                  Teruskan otomatis ke <strong>OpenStreetMap Notes API (v0.6)</strong> agar lokasi ini menjadi bagian
                  dari kontribusi peta global terbuka, bukan hanya tersimpan di VZ Tour.
                </span>
              </label>

              {formError && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {submitting ? 'Menyimpan & Mengirim ke OSM...' : 'Simpan & Kontribusikan ke OpenStreetMap'}
              </button>
            </form>

            {lastSubmitted && (
              <div
                role="status"
                className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-900 dark:text-emerald-200"
              >
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span>Berhasil ditambahkan: {lastSubmitted.name}</span>
                </div>
                <p className="mt-1.5 leading-relaxed opacity-90">
                  {lastSubmitted.upstreamStatus === 'submitted-osm-note'
                    ? 'Titik wisata tersimpan di VZ Tour dan berhasil dikirim ke OpenStreetMap Notes API.'
                    : 'Titik wisata tersimpan di VZ Tour. Anda dapat langsung membuka OpenStreetMap iD Editor dengan koordinat terisi otomatis.'}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {lastSubmitted.osmNoteUrl && (
                    <a
                      href={lastSubmitted.osmNoteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700"
                    >
                      Lihat OSM Note
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <a
                    href={lastSubmitted.osmIdEditorUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-600/40 px-3 py-1.5 font-medium text-emerald-800 hover:bg-emerald-600/10 dark:text-emerald-200"
                  >
                    <MapPin className="h-3 w-3" />
                    Sunting Langsung di OSM iD Editor
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
