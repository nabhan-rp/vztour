import type { TicketCategory, TicketPartnerOffer, TicketSearchQuery } from './types';

function sanitizeSegment(input: string, fallback: string): string {
  const cleaned = input
    .trim()
    .replace(/[<>"]/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

function sanitizeDate(input: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return input;
  }
  const now = new Date();
  const nextWeek = new Date(now.getTime() + 7 * 86400000);
  return nextWeek.toISOString().slice(0, 10);
}

export function isSafeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildTicketOffers(rawQuery: TicketSearchQuery): TicketPartnerOffer[] {
  const origin = sanitizeSegment(rawQuery.origin, 'Jakarta');
  const destination = sanitizeSegment(rawQuery.destination, 'Malang');
  const date = sanitizeDate(rawQuery.date);
  const guests = Math.min(9, Math.max(1, Number.isFinite(rawQuery.guests) ? Math.floor(rawQuery.guests) : 1));
  const category: TicketCategory = rawQuery.category;

  const qOrigin = encodeURIComponent(origin);
  const qDest = encodeURIComponent(destination);
  const qDate = encodeURIComponent(date);
  const qGuests = encodeURIComponent(String(guests));

  const allOffers: TicketPartnerOffer[] = [
    {
      id: 'partner-traveloka-flight',
      provider: 'Traveloka',
      domain: 'traveloka.com',
      category: 'flight',
      coverage: 'Nasional & Global',
      integrationMode: 'partner-api-ready',
      estimatedStartIdr: 890000 * guests,
      bookingUrl: `https://www.traveloka.com/id-id/flight/fullsearch?ap=${qOrigin}.${qDest}&dt=${qDate}.NA&ps=${qGuests}.0.0&sc=ECONOMY`,
      noteId: 'Mengarahkan langsung ke pencarian tiket pesawat Traveloka dengan rute & tanggal terpilih.',
      noteEn: 'Redirects directly to Traveloka flight search with your selected route and travel date.',
    },
    {
      id: 'partner-tiketcom-flight',
      provider: 'Tiket.com',
      domain: 'tiket.com',
      category: 'flight',
      coverage: 'Nasional & Global',
      integrationMode: 'deep-link',
      estimatedStartIdr: 925000 * guests,
      bookingUrl: `https://www.tiket.com/pesawat/search?d=${qOrigin}&a=${qDest}&date=${qDate}&adult=${qGuests}&class=economy`,
      noteId: 'Deep-link resmi pencarian maskapai domestik dan mancanegara di Tiket.com.',
      noteEn: 'Direct deep-link to domestic and international airline comparisons on Tiket.com.',
    },
    {
      id: 'partner-kai-train',
      provider: 'KAI (Kereta Api Indonesia)',
      domain: 'booking.kai.id',
      category: 'train',
      coverage: 'Nasional',
      integrationMode: 'deep-link',
      estimatedStartIdr: 245000 * guests,
      bookingUrl: `https://booking.kai.id/?origination=${qOrigin}&destination=${qDest}&tanggal=${qDate}&adult=${qGuests}`,
      noteId: 'Portal resmi pemesanan tiket kereta antarkota & lokal PT KAI (non-public API, direct redirect).',
      noteEn: 'Official PT KAI intercity & regional rail booking portal via direct redirect.',
    },
    {
      id: 'partner-traveloka-train',
      provider: 'Traveloka Kereta Api',
      domain: 'traveloka.com',
      category: 'train',
      coverage: 'Nasional',
      integrationMode: 'partner-api-ready',
      estimatedStartIdr: 255000 * guests,
      bookingUrl: `https://www.traveloka.com/id-id/kereta-api/search?st=${qOrigin}.${qDest}&dt=${qDate}.null&ps=${qGuests}.0`,
      noteId: 'Perbandingan jadwal kereta jarak jauh dan komuter mitra resmi KAI melalui Traveloka.',
      noteEn: 'Intercity rail schedule comparison through Traveloka official KAI partner channel.',
    },
    {
      id: 'partner-redbus',
      provider: 'redBus Indonesia',
      domain: 'redbus.id',
      category: 'bus',
      coverage: 'Nasional & Global',
      integrationMode: 'partner-api-ready',
      estimatedStartIdr: 185000 * guests,
      bookingUrl: `https://www.redbus.id/bus-tickets/${qOrigin.toLowerCase()}-to-${qDest.toLowerCase()}?fromCityName=${qOrigin}&toCityName=${qDest}&onward=${qDate}`,
      noteId: 'Agregator tiket bus AKAP, shuttle travel, dan feri lintas kota via redBus.',
      noteEn: 'Intercity bus, shuttle, and ferry booking aggregator via redBus.',
    },
    {
      id: 'partner-rome2rio',
      provider: 'Rome2Rio Multimoda',
      domain: 'rome2rio.com',
      category: 'bus',
      coverage: 'Internasional',
      integrationMode: 'deep-link',
      estimatedStartIdr: 210000 * guests,
      bookingUrl: `https://www.rome2rio.com/map/${qOrigin}/${qDest}`,
      noteId: 'Perbandingan rute lintas moda (bus, kereta, kapal, pesawat) untuk perjalanan internasional.',
      noteEn: 'Multimodal route finder across bus, rail, ferry, and flights worldwide.',
    },
    {
      id: 'partner-reddoorz',
      provider: 'RedDoorz',
      domain: 'reddoorz.com',
      category: 'hotel',
      coverage: 'Nasional & Global',
      integrationMode: 'deep-link',
      estimatedStartIdr: 220000 * guests,
      bookingUrl: `https://www.reddoorz.com/id-id/hotel/indonesia?search=${qDest}&checkin=${qDate}&guests=${qGuests}`,
      noteId: 'Jaringan penginapan ekonomis dan urban hotel di destinasi wisata Nusantara & Asia Tenggara.',
      noteEn: 'Budget-friendly hotels and urban stays across Indonesia and Southeast Asia.',
    },
    {
      id: 'partner-traveloka-hotel',
      provider: 'Traveloka Hotel',
      domain: 'traveloka.com',
      category: 'hotel',
      coverage: 'Nasional & Global',
      integrationMode: 'partner-api-ready',
      estimatedStartIdr: 480000 * guests,
      bookingUrl: `https://www.traveloka.com/id-id/hotel/search?spec=${qDate}.1.1.HOTEL_GEO.${qDest}.${qGuests}`,
      noteId: 'Direktori hotel, vila, dan homestay wisata terintegrasi ulasan tamu terverifikasi.',
      noteEn: 'Hotels, villas, and tourism homestays with verified traveler reviews.',
    },
    {
      id: 'partner-booking-hotel',
      provider: 'Booking.com',
      domain: 'booking.com',
      category: 'hotel',
      coverage: 'Internasional',
      integrationMode: 'partner-api-ready',
      estimatedStartIdr: 790000 * guests,
      bookingUrl: `https://www.booking.com/searchresults.html?ss=${qDest}&checkin=${qDate}&group_adults=${qGuests}`,
      noteId: 'Inventaris penginapan global untuk rencana perjalanan lintas negara.',
      noteEn: 'Global accommodation inventory for cross-border travel itineraries.',
    },
    {
      id: 'partner-traveloka-xperience',
      provider: 'Traveloka Xperience',
      domain: 'traveloka.com',
      category: 'attraction',
      coverage: 'Nasional & Global',
      integrationMode: 'partner-api-ready',
      estimatedStartIdr: 150000 * guests,
      bookingUrl: `https://www.traveloka.com/id-id/activities/search?st=${qDest}`,
      noteId: 'Tiket masuk taman nasional, tur jeep, museum, dan atraksi wisata lokal.',
      noteEn: 'National park entry passes, jeep tours, museums, and local attraction tickets.',
    },
    {
      id: 'partner-klook-attraction',
      provider: 'Klook Experiences',
      domain: 'klook.com',
      category: 'attraction',
      coverage: 'Internasional',
      integrationMode: 'partner-api-ready',
      estimatedStartIdr: 340000 * guests,
      bookingUrl: `https://www.klook.com/id/search/result/?query=${qDest}`,
      noteId: 'Pass kereta JR/Swiss Travel Pass, tiket atraksi, dan tur harian mancanegara.',
      noteEn: 'Rail passes (JR/Swiss), attraction tickets, and international day tours.',
    },
  ];

  return allOffers
    .filter((offer) => offer.category === category)
    .filter((offer) => isSafeExternalUrl(offer.bookingUrl));
}
