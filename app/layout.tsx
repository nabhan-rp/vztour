import type { Metadata, Viewport } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { resolvePublicBaseUrl } from '@/lib/crawler-response';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const baseUrl = resolvePublicBaseUrl();

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#090b10' },
    { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: 'VZ Tour — Eksplorasi Tempat Wisata & Kepariwisatan',
  description:
    'Portal eksplorasi tempat wisata nasional hingga internasional di tour.vz.gay: blog perjalanan UGC, peta OpenStreetMap kontributif, warta RSS wisata, agregator tiket perjalanan, serta dasbor analitik dan RBAC.',
  applicationName: 'VZ Tour',
  keywords: [
    'VZ Tour',
    'tour.vz.gay',
    'vz.gay',
    'wisata Indonesia',
    'pariwisata internasional',
    'peta wisata OpenStreetMap',
    'itinerary perjalanan',
    'tiket KAI Traveloka RedBus RedDoorz',
  ],
  authors: [{ name: 'PT Galeri Langkah Bahagia Yuwana (galbay)', url: 'https://vz.gay' }],
  creator: 'VZ Ecosystem',
  publisher: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
  alternates: {
    canonical: baseUrl,
    types: {
      'application/rss+xml': `${baseUrl}/rss.xml`,
    },
  },
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    alternateLocale: ['en_US'],
    url: baseUrl,
    siteName: 'VZ Tour (tour.vz.gay)',
    title: 'VZ Tour — Eksplorasi Tempat Wisata & Kepariwisatan',
    description:
      'Portal eksplorasi tempat wisata nasional hingga internasional di tour.vz.gay: blog perjalanan UGC, peta OpenStreetMap kontributif, warta RSS wisata, agregator tiket perjalanan, serta dasbor analitik dan RBAC.',
    images: [
      {
        url: '/images/hero-bromo.jpg',
        width: 1200,
        height: 675,
        alt: 'Panorama Gunung Bromo — VZ Tour (tour.vz.gay)',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VZ Tour — Eksplorasi Tempat Wisata & Kepariwisatan',
    description:
      'Portal eksplorasi tempat wisata nasional hingga internasional di tour.vz.gay: blog perjalanan UGC, peta OpenStreetMap kontributif, warta RSS wisata, agregator tiket perjalanan, serta dasbor analitik dan RBAC.',
    images: ['/images/hero-bromo.jpg'],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'VZ Tour',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon.ico', sizes: 'any' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    shortcut: ['/favicon.ico'],
  },
  robots: {
    index: true,
    follow: true,
  },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'VZ Tour',
  alternateName: 'tour.vz.gay',
  url: baseUrl,
  applicationCategory: 'TravelApplication',
  operatingSystem: 'All',
  inLanguage: ['id', 'en'],
  description:
    'Portal eksplorasi tempat wisata dan kepariwisatan nasional hingga internasional dalam ekosistem vz.gay.',
  publisher: {
    '@type': 'Organization',
    name: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
    url: 'https://vz.gay',
  },
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'IDR',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="id"
      className={`dark ${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <link rel="alternate" type="application/rss+xml" title="VZ Tour RSS Feed" href="/rss.xml" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body
        className="min-h-screen bg-slate-50 text-slate-900 antialiased transition-colors duration-200 dark:bg-[#090b10] dark:text-slate-100"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
