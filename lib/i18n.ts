import type { Locale } from './types';

export const DICTIONARY: Record<
  Locale,
  {
    nav: {
      home: string;
      blog: string;
      map: string;
      tickets: string;
      dashboard: string;
      account: string;
    };
    hero: {
      kicker: string;
      title: string;
      subtitle: string;
      searchPlaceholder: string;
      searchBtn: string;
      primaryCta: string;
      secondaryCta: string;
    };
    sections: {
      destinationsTitle: string;
      destinationsSubtitle: string;
      all: string;
      national: string;
      international: string;
      ecosystemTitle: string;
      ecosystemSubtitle: string;
      rssPreviewTitle: string;
      blogPreviewTitle: string;
      viewAll: string;
    };
    theme: {
      system: string;
      light: string;
      dark: string;
    };
    pwa: {
      install: string;
      installGuideTitle: string;
      installed: string;
      offlineBanner: string;
    };
  }
> = {
  id: {
    nav: {
      home: 'Beranda',
      blog: 'Blog & RSS',
      map: 'Peta OSM',
      tickets: 'Tiket',
      dashboard: 'Dasbor',
      account: 'Akun',
    },
    hero: {
      kicker: 'Ekosistem vz.gay · tour.vz.gay · Kepariwisatan Nasional–Internasional',
      title: 'Eksplorasi Destinasi Nusantara & Dunia dalam Satu Peta Terbuka',
      subtitle:
        'Panduan destinasi alam, budaya, dan sejarah, artikel perjalanan komunitas (UGC), peta kontributif terhubung OpenStreetMap, warta RSS wisata, serta pencarian tiket perjalanan lintas mitra.',
      searchPlaceholder: 'Cari destinasi, wilayah, atau negara (misal: Bromo, Raja Ampat, Kyoto, Swiss)...',
      searchBtn: 'Cari',
      primaryCta: 'Jelajahi Peta Wisata',
      secondaryCta: 'Bandingkan Tiket',
    },
    sections: {
      destinationsTitle: 'Kurasi Destinasi Nasional & Mancanegara',
      destinationsSubtitle:
        'Terhubung langsung dengan referensi kuliner VZ Foods (foods.vz.gay) dan edukasi warisan VZ Culture (culture.vz.gay).',
      all: 'Semua',
      national: 'Nasional',
      international: 'Internasional',
      ecosystemTitle: 'Sinergi Ekosistem & API Publik Terbuka',
      ecosystemSubtitle:
        'Endpoint JSON publik, umpan RSS keluar, sitemap, dan indeks AI Crawler siap terhubung ke gerbang platform.vz.gay.',
      rssPreviewTitle: 'Warta Wisata Eksternal (RSS)',
      blogPreviewTitle: 'Blog & Catatan Lapangan (UGC)',
      viewAll: 'Buka Semua',
    },
    theme: {
      system: 'Sistem',
      light: 'Terang',
      dark: 'Gelap',
    },
    pwa: {
      install: 'Pasang App',
      installGuideTitle: 'Pasang VZ Tour sebagai Aplikasi (PWA)',
      installed: 'Terpasang',
      offlineBanner: 'Mode Luring — Menampilkan data tersimpan di perangkat.',
    },
  },
  en: {
    nav: {
      home: 'Home',
      blog: 'Blog & RSS',
      map: 'OSM Map',
      tickets: 'Tickets',
      dashboard: 'Dashboard',
      account: 'Account',
    },
    hero: {
      kicker: 'vz.gay Ecosystem · tour.vz.gay · National & International Tourism',
      title: 'Explore Nusantara & Global Destinations on One Open Map',
      subtitle:
        'Curated nature, heritage, and city guides, community travel articles (UGC), collaborative OpenStreetMap pins that contribute upstream, live tourism RSS feeds, and multi-partner ticket redirects.',
      searchPlaceholder: 'Search destinations, regions, or countries (e.g. Bromo, Raja Ampat, Kyoto, Alps)...',
      searchBtn: 'Search',
      primaryCta: 'Explore Open Map',
      secondaryCta: 'Compare Tickets',
    },
    sections: {
      destinationsTitle: 'Curated National & International Destinations',
      destinationsSubtitle:
        'Cross-linked with culinary discovery on VZ Foods (foods.vz.gay) and cultural heritage on VZ Culture (culture.vz.gay).',
      all: 'All',
      national: 'National',
      international: 'International',
      ecosystemTitle: 'Ecosystem Synergy & Open Public API',
      ecosystemSubtitle:
        'Public JSON endpoints, outbound RSS 2.0 feed, XML sitemap, and AI crawler indexes prepared for platform.vz.gay.',
      rssPreviewTitle: 'External Tourism News (RSS)',
      blogPreviewTitle: 'VZ Tour Blog & Field Notes (UGC)',
      viewAll: 'View All',
    },
    theme: {
      system: 'System',
      light: 'Light',
      dark: 'Dark',
    },
    pwa: {
      install: 'Install App',
      installGuideTitle: 'Install VZ Tour as a Web App (PWA)',
      installed: 'Installed',
      offlineBanner: 'Offline Mode — Using cached local travel data.',
    },
  },
};

export function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}
