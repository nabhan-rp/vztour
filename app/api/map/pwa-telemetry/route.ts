import { NextRequest, NextResponse } from 'next/server';
import { checkApiRateLimit } from '@/lib/auth0-config';
import { readEdgeKvJson, writeEdgeKvJson } from '@/lib/d1-router';
import {
  fetchOpenMeteoWeatherAndCarbon,
  fetchOsrmNavigationRoute,
} from '@/lib/pwa-telemetry-and-ai';
import { recordAnalyticsEventPersistent } from '@/lib/tour-repository';
import type { PwaMapTelemetryPayload } from '@/lib/types';

export async function GET(request: NextRequest) {
  const ip =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local';
  const rate = checkApiRateLimit(`pwa_telemetry:${ip}`, 45, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Terlalu banyak permintaan telemetri peta. Silakan coba sesaat lagi.' },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get('lat') ?? '-7.9425');
  const lng = Number(searchParams.get('lng') ?? '112.9530');
  const label = (searchParams.get('label') ?? 'Gunung Bromo, Jawa Timur').slice(0, 100);
  const country = (searchParams.get('country') ?? 'Indonesia').slice(0, 60);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return NextResponse.json(
      { ok: false, error: 'Koordinat latitude atau longitude tidak valid.' },
      { status: 400 }
    );
  }

  const hasOrigin =
    searchParams.has('originLat') &&
    searchParams.has('originLng') &&
    searchParams.has('destLat') &&
    searchParams.has('destLng');

  const originLat = Number(searchParams.get('originLat') ?? '-6.2088');
  const originLng = Number(searchParams.get('originLng') ?? '106.8456');
  const originLabel = (searchParams.get('originLabel') ?? 'Jakarta Pusat').slice(0, 80);
  const destLat = Number(searchParams.get('destLat') ?? String(lat));
  const destLng = Number(searchParams.get('destLng') ?? String(lng));
  const destLabel = (searchParams.get('destLabel') ?? label).slice(0, 80);

  const cacheKey = `pwa:telemetry:v1:${lat.toFixed(3)}:${lng.toFixed(3)}:${
    hasOrigin
      ? `${originLat.toFixed(3)}:${originLng.toFixed(3)}:${destLat.toFixed(3)}:${destLng.toFixed(3)}`
      : 'noroute'
  }`;

  const cachedRes = await readEdgeKvJson<PwaMapTelemetryPayload>(cacheKey);
  if (cachedRes.data && cachedRes.data.ok) {
    return NextResponse.json({ ...cachedRes.data, cached: true });
  }

  const [environment, navigation] = await Promise.all([
    fetchOpenMeteoWeatherAndCarbon({
      lat,
      lng,
      locationLabel: label,
      countryName: country,
    }),
    hasOrigin &&
    Number.isFinite(originLat) &&
    Number.isFinite(originLng) &&
    Number.isFinite(destLat) &&
    Number.isFinite(destLng)
      ? fetchOsrmNavigationRoute({
          originLat,
          originLng,
          originLabel,
          destLat,
          destLng,
          destLabel,
        })
      : Promise.resolve(null),
  ]);

  const payload: PwaMapTelemetryPayload = {
    ok: true,
    cached: false,
    environment,
    navigation,
  };

  await writeEdgeKvJson(cacheKey, payload, 600);
  await recordAnalyticsEventPersistent(
    'api_request',
    `Telemetri Peta PWA (${label})`,
    '/api/map/pwa-telemetry',
    'guest'
  );

  return NextResponse.json(payload);
}
