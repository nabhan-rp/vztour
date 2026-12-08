import { NextRequest, NextResponse } from 'next/server';

interface NominatimItem {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
  class?: string;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q')?.trim() ?? '';

  if (q.length < 2 || q.length > 100) {
    return NextResponse.json(
      { ok: false, error: 'Kata kunci pencarian peta harus 2–100 karakter.' },
      { status: 400 }
    );
  }

  try {
    const nominatimUrl = new URL('https://nominatim.openstreetmap.org/search');
    nominatimUrl.searchParams.set('q', q);
    nominatimUrl.searchParams.set('format', 'jsonv2');
    nominatimUrl.searchParams.set('limit', '6');
    nominatimUrl.searchParams.set('addressdetails', '1');

    const res = await fetch(nominatimUrl.toString(), {
      headers: {
        'User-Agent': 'VZTourMap/1.0 (+https://tour.vz.gay)',
        'Accept-Language': 'id,en;q=0.8',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return NextResponse.json({ ok: true, data: [], notice: 'Nominatim sedang sibuk.' });
    }

    const raw = (await res.json()) as NominatimItem[];
    const places = raw.map((item) => ({
      id: String(item.place_id),
      displayName: item.display_name,
      lat: Number(item.lat),
      lng: Number(item.lon),
      osmClass: item.class ?? 'place',
      osmType: item.type ?? 'attraction',
    }));

    return NextResponse.json({ ok: true, total: places.length, data: places });
  } catch {
    return NextResponse.json({ ok: true, data: [], notice: 'Gagal menghubungi Nominatim OpenStreetMap.' });
  }
}
