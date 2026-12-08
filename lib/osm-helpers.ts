import type { DestinationCategory } from './types';

export interface OsmContributionInput {
  name: string;
  category: DestinationCategory;
  lat: number;
  lng: number;
  description: string;
  region: string;
  contributorName: string;
  osmTag?: string;
}

const CATEGORY_TO_DEFAULT_OSM_TAG: Record<DestinationCategory, string> = {
  alam: 'tourism=viewpoint',
  budaya: 'tourism=museum',
  kota: 'tourism=attraction',
  sejarah: 'historic=monument',
  bahari: 'natural=beach',
};

const VALID_OSM_TAG_REGEX = /^[a-z_]{2,30}=[a-z0-9_]{2,40}$/;

export function normalizeOsmTag(category: DestinationCategory, requestedTag?: string): string {
  const trimmed = (requestedTag ?? '').trim().toLowerCase();
  if (VALID_OSM_TAG_REGEX.test(trimmed)) {
    return trimmed;
  }
  return CATEGORY_TO_DEFAULT_OSM_TAG[category] ?? 'tourism=attraction';
}

export function validateOsmContribution(input: OsmContributionInput): { valid: boolean; error?: string } {
  const name = input.name.trim();
  const description = input.description.trim();
  if (name.length < 3 || name.length > 120) {
    return { valid: false, error: 'Nama lokasi harus antara 3 hingga 120 karakter.' };
  }
  if (description.length < 10 || description.length > 600) {
    return { valid: false, error: 'Deskripsi lokasi harus antara 10 hingga 600 karakter.' };
  }
  if (!Number.isFinite(input.lat) || input.lat < -90 || input.lat > 90) {
    return { valid: false, error: 'Koordinat lintang (latitude) tidak valid (-90 sampai 90).' };
  }
  if (!Number.isFinite(input.lng) || input.lng < -180 || input.lng > 180) {
    return { valid: false, error: 'Koordinat bujur (longitude) tidak valid (-180 sampai 180).' };
  }
  return { valid: true };
}

export function buildOsmIdEditorUrl(lat: number, lng: number, name: string, osmTag: string): string {
  const fixedLat = lat.toFixed(6);
  const fixedLng = lng.toFixed(6);
  const params = new URLSearchParams({
    editor: 'id',
    note: `${name} (${osmTag}) via VZ Tour (tour.vz.gay)`,
  });
  return `https://www.openstreetmap.org/edit?${params.toString()}#map=17/${fixedLat}/${fixedLng}`;
}

export function buildOsmNoteText(input: OsmContributionInput, osmTag: string): string {
  return [
    `[VZ Tour / tour.vz.gay — Kontribusi Titik Wisata]`,
    `Nama: ${input.name.trim()}`,
    `Wilayah: ${input.region.trim() || 'Indonesia'}`,
    `Usulan Tag OSM: ${osmTag}`,
    `Catatan: ${input.description.trim()}`,
    `Kontributor: ${input.contributorName.trim() || 'Komunitas VZ Tour'}`,
  ].join('\n');
}

export function getOsmNotesApiEndpoint(mode?: string): string {
  if (mode === 'production') {
    return 'https://api.openstreetmap.org/api/0.6/notes.json';
  }
  return 'https://master.apis.dev.openstreetmap.org/api/0.6/notes.json';
}
