'use client';

import { useEffect, useState } from 'react';
import { BedDouble, Bus, Compass, CreditCard, ExternalLink, Plane, Search, Train } from 'lucide-react';
import { formatIdr } from '@/lib/i18n';
import type { Locale, TicketCategory, TicketPartnerOffer } from '@/lib/types';

interface TicketAggregatorSectionProps {
  locale: Locale;
  initialDestination?: string;
  onTrackTicketRedirect: (offer: TicketPartnerOffer, origin: string, destination: string) => void;
}

const CATEGORY_TABS: Array<{
  id: TicketCategory;
  labelId: string;
  labelEn: string;
  icon: typeof Train;
}> = [
  { id: 'train', labelId: 'Kereta (KAI)', labelEn: 'Rail (KAI)', icon: Train },
  { id: 'flight', labelId: 'Pesawat', labelEn: 'Flights', icon: Plane },
  { id: 'bus', labelId: 'Bus & Travel', labelEn: 'Bus & Shuttle', icon: Bus },
  { id: 'hotel', labelId: 'Hotel & Inap', labelEn: 'Hotels & Stays', icon: BedDouble },
  { id: 'attraction', labelId: 'Atraksi & Tur', labelEn: 'Attractions', icon: Compass },
];

const QUICK_ROUTES: Array<{
  label: string;
  category: TicketCategory;
  origin: string;
  destination: string;
}> = [
  { label: 'Jakarta → Malang (Bromo)', category: 'train', origin: 'Jakarta', destination: 'Malang' },
  { label: 'Jakarta → Sorong (Raja Ampat)', category: 'flight', origin: 'CGK', destination: 'SOQ' },
  { label: 'Bandung → Yogyakarta', category: 'bus', origin: 'Bandung', destination: 'Yogyakarta' },
  { label: 'Menginap di Magelang', category: 'hotel', origin: 'Jakarta', destination: 'Magelang' },
  { label: 'Tur & Pass Kyoto', category: 'attraction', origin: 'Osaka', destination: 'Kyoto' },
];

export function TicketAggregatorSection({
  locale,
  initialDestination,
  onTrackTicketRedirect,
}: TicketAggregatorSectionProps) {
  const [category, setCategory] = useState<TicketCategory>('train');
  const [origin, setOrigin] = useState('Jakarta');
  const [destination, setDestination] = useState(initialDestination || 'Malang');
  const [date, setDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [guests, setGuests] = useState(2);
  const [offers, setOffers] = useState<TicketPartnerOffer[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fetchOffers = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          category,
          origin,
          destination,
          date,
          guests: String(guests),
        });
        const res = await fetch(`/api/v1/tickets?${params.toString()}`);
        const json = (await res.json()) as { ok: boolean; data?: TicketPartnerOffer[] };
        if (!cancelled && json.ok && json.data) {
          setOffers(json.data);
        }
      } catch {
        // retain current offers if offline
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchOffers();
    return () => {
      cancelled = true;
    };
  }, [category, origin, destination, date, guests]);

  const handleQuickRoute = (preset: (typeof QUICK_ROUTES)[number]) => {
    setCategory(preset.category);
    setOrigin(preset.origin);
    setDestination(preset.destination);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-end md:justify-between dark:border-[#242936]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {locale === 'id'
              ? 'Agregator Pemesanan Tiket & Akomodasi Perjalanan'
              : 'Travel Ticket & Accommodation Aggregator'}
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
            {locale === 'id'
              ? 'Bandingkan dan arahkan pemesanan langsung ke mitra resmi seperti Traveloka, KAI (booking.kai.id), redBus, RedDoorz, Tiket.com, Booking.com, Klook, dan Rome2Rio melalui API publik & tautan resmi terverifikasi.'
              : 'Compare and jump directly to official booking partners including Traveloka, KAI, redBus, RedDoorz, Tiket.com, Booking.com, Klook, and Rome2Rio.'}
          </p>
        </div>

        <a
          href="https://myaccount.vz.gay"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/10 px-3.5 py-2 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-500/15 dark:text-indigo-300 whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <CreditCard className="h-3.5 w-3.5" />
          {locale === 'id' ? 'Pengaturan Pembayaran (VZ Pay)' : 'Travel Payments (VZ Pay)'}
          <ExternalLink className="h-3 w-3 opacity-75" />
        </a>
      </div>

      {/* Search Builder Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#242936] dark:bg-[#12151d]">
        {/* Category Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4 dark:border-[#242936]">
          {CATEGORY_TABS.map(({ id, labelId, labelEn, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategory(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                category === id
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#242936] dark:bg-[#0d1017] dark:text-slate-300 dark:hover:bg-[#1a2030]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {locale === 'id' ? labelId : labelEn}
            </button>
          ))}
        </div>

        {/* Inputs Row */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="ticket-origin" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {locale === 'id' ? 'Kota / Stasiun / Bandara Asal' : 'Origin City / Hub'}
            </label>
            <input
              id="ticket-origin"
              type="text"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="ticket-dest" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {locale === 'id' ? 'Tujuan Wisata' : 'Destination'}
            </label>
            <input
              id="ticket-dest"
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="ticket-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {locale === 'id' ? 'Tanggal Berangkat / Check-in' : 'Travel / Check-in Date'}
            </label>
            <input
              id="ticket-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="ticket-guests" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {locale === 'id' ? 'Jumlah Penumpang / Tamu' : 'Passengers / Guests'}
            </label>
            <select
              id="ticket-guests"
              value={guests}
              onChange={(e) => setGuests(Number(e.target.value))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} {locale === 'id' ? 'Orang' : 'Guests'}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Route Presets */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {locale === 'id' ? 'Rute populer:' : 'Quick routes:'}
          </span>
          {QUICK_ROUTES.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => handleQuickRoute(preset)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-500/50 dark:border-[#242936] dark:bg-[#0d1017] dark:text-slate-300 whitespace-nowrap shrink-0"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Partner Redirect Offers */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {locale === 'id'
              ? `Hasil Mitra Pemesanan (${offers.length})`
              : `Partner Redirect Results (${offers.length})`}
          </h2>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            GET /api/v1/tickets?category={category}
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[1, 2].map((k) => (
              <div
                key={k}
                className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-[#242936] dark:bg-[#12151d]"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {offers.map((offer) => (
              <div
                key={offer.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-500/40 dark:border-[#242936] dark:bg-[#12151d]"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {offer.provider}
                    </h3>
                    <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400">
                      {offer.domain}
                    </span>
                  </div>

                  {/* Unboxed metadata line */}
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{offer.coverage}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {offer.integrationMode === 'partner-api-ready'
                        ? locale === 'id'
                          ? 'Siap Partner API & Deep-Link'
                          : 'Partner API Ready & Deep-Link'
                        : locale === 'id'
                          ? 'Pengalihan Situs Resmi (Deep-Link)'
                          : 'Official Portal Deep-Link'}
                    </span>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {locale === 'id' ? offer.noteId : offer.noteEn}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-[#1f2430]">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {locale === 'id' ? `Estimasi mulai (${guests} org)` : `Est. from (${guests} guests)`}
                    </p>
                    <p className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatIdr(offer.estimatedStartIdr)}
                    </p>
                  </div>
                  <a
                    href={offer.bookingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackTicketRedirect(offer, origin, destination)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
                  >
                    {locale === 'id' ? 'Pesan di Mitra' : 'Book on Partner'}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <Search className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
          <p>
            {locale === 'id'
              ? 'Transparansi integrasi: Karena tidak semua penyedia tiket di Indonesia menyediakan Public API terbuka (seperti KAI dan beberapa OTA), VZ Tour menggabungkan endpoint katalog publik /api/v1/tickets dengan deep-link resmi ke situs pemesanan tujuan sambil mencatat analitik klik secara real-time.'
              : 'Integration transparency: Since not all travel providers expose open public APIs, VZ Tour combines its /api/v1/tickets catalog with verified direct deep-links to official booking portals while tracking real-time click analytics.'}
          </p>
        </div>
      </div>
    </div>
  );
}
