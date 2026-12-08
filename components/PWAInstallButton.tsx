'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Check,
  CheckCircle2,
  CloudSun,
  Download,
  Laptop,
  Leaf,
  Monitor,
  Navigation,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import type { Locale } from '@/lib/types';
import { DICTIONARY } from '@/lib/i18n';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type DetectedOsTab = 'windows' | 'macos' | 'android' | 'ios';

const PWA_VERIFIED_STORAGE_KEY = 'vztour_pwa_verified_v1';
const PWA_SYNC_EVENT = 'vztour-pwa-mode-changed';

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function getServerOnlineSnapshot() {
  return true;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isNativeStandalone, setIsNativeStandalone] = useState(false);
  const [isManualPwaActivated, setIsManualPwaActivatedState] = useState(false);
  const [detectedOs, setDetectedOs] = useState<DetectedOsTab>('windows');

  useEffect(() => {
    let active = true;

    const readStatus = () => {
      if (!active) return;
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsNativeStandalone(standalone);

      try {
        const saved = localStorage.getItem(PWA_VERIFIED_STORAGE_KEY) === '1';
        setIsManualPwaActivatedState(saved);
      } catch {
        // ignore storage errors
      }
    };

    Promise.resolve().then(() => {
      if (!active) return;
      readStatus();

      const ua = window.navigator.userAgent.toLowerCase();
      if (/iphone|ipad|ipod/.test(ua)) {
        setDetectedOs('ios');
      } else if (/android/.test(ua)) {
        setDetectedOs('android');
      } else if (/macintosh|mac os x/.test(ua)) {
        setDetectedOs('macos');
      } else {
        setDetectedOs('windows');
      }
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setIsNativeStandalone(true);
      setDeferredPrompt(null);
      try {
        localStorage.setItem(PWA_VERIFIED_STORAGE_KEY, '1');
      } catch {
        // ignore
      }
      window.dispatchEvent(new CustomEvent(PWA_SYNC_EVENT));
    };

    const displayModeMq = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => readStatus();
    const handleSyncEvent = () => readStatus();

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    window.addEventListener(PWA_SYNC_EVENT, handleSyncEvent);
    displayModeMq.addEventListener('change', handleDisplayModeChange);

    return () => {
      active = false;
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
      window.removeEventListener(PWA_SYNC_EVENT, handleSyncEvent);
      displayModeMq.removeEventListener('change', handleDisplayModeChange);
    };
  }, []);

  const setManualPwaActivated = useCallback((next: boolean) => {
    setIsManualPwaActivatedState(next);
    try {
      if (next) {
        localStorage.setItem(PWA_VERIFIED_STORAGE_KEY, '1');
      } else {
        localStorage.removeItem(PWA_VERIFIED_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent(PWA_SYNC_EVENT));
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsNativeStandalone(true);
      setDeferredPrompt(null);
      setManualPwaActivated(true);
      return true;
    }
    return false;
  }, [deferredPrompt, setManualPwaActivated]);

  const isPwaActive = isNativeStandalone || isManualPwaActivated;

  return {
    isInstallable: Boolean(deferredPrompt),
    isNativeStandalone,
    isManualPwaActivated,
    isPwaActive,
    isInstalled: isPwaActive,
    detectedOs,
    install,
    setManualPwaActivated,
  };
}

export function PWAInstallButton({
  locale,
  onOpenPwaMap,
}: {
  locale: Locale;
  onOpenPwaMap?: () => void;
}) {
  const {
    isInstallable,
    isNativeStandalone,
    isManualPwaActivated,
    isPwaActive,
    detectedOs,
    install,
    setManualPwaActivated,
  } = usePWAInstall();

  const [showGuide, setShowGuide] = useState(false);
  const [selectedOsTab, setSelectedOsTab] = useState<DetectedOsTab>(detectedOs);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);
  const t = DICTIONARY[locale].pwa;
  const isId = locale === 'id';

  const handleOpenModal = () => {
    setSelectedOsTab(detectedOs);
    setInstallFeedback(null);
    setShowGuide(true);
  };

  const handleOneClickInstall = async () => {
    const accepted = await install();
    if (accepted) {
      setInstallFeedback(
        isId
          ? 'VZ Tour berhasil dipasang sebagai PWA! Fitur Navigasi Rute OSRM, Lalu Lintas, Cuaca, dan Peta Karbon VZ Green kini aktif di Peta OSM.'
          : 'VZ Tour installed as PWA! OSRM Route Navigation, Traffic Index, Weather, and VZ Green Carbon Map metrics are now active in the OSM Map.'
      );
    } else {
      setInstallFeedback(
        isId
          ? 'Ikuti panduan singkat sesuai sistem operasi Anda di bawah, lalu aktifkan verifikasi PWA setelah menambahkannya ke layar utama/dock.'
          : 'Follow the quick guide for your OS below, then enable PWA verification after adding VZ Tour to your home screen or dock.'
      );
    }
  };

  const osTabs: Array<{ id: DetectedOsTab; label: string; icon: typeof Monitor }> = [
    { id: 'windows', label: 'Windows & Linux', icon: Monitor },
    { id: 'macos', label: 'macOS (Mac)', icon: Laptop },
    { id: 'android', label: 'Android', icon: Smartphone },
    { id: 'ios', label: 'iOS / iPadOS', icon: Smartphone },
  ];

  const pwaBenefits = [
    {
      icon: Navigation,
      titleId: 'Navigasi Rute OSRM Turn-by-Turn',
      titleEn: 'OSRM Turn-by-Turn Route Navigation',
      descId: 'Gambar garis jalur jalan di peta OpenStreetMap lengkap dengan jarak (km), waktu tempuh, dan panduan belokan.',
      descEn: 'Draw road polylines on the OpenStreetMap canvas with distance (km), travel duration, and turn steps.',
    },
    {
      icon: Activity,
      titleId: 'Indeks Keramaian Lalu Lintas & Wisata',
      titleEn: 'Live Traffic & Visitor Congestion Index',
      descId: 'Pantau kelancaran jalan sekitar destinasi, kecepatan rata-rata koridor, dan estimasi jam sibuk lokal.',
      descEn: 'Monitor road congestion around destinations, corridor average speed, and local peak-hour crowd estimates.',
    },
    {
      icon: CloudSun,
      titleId: 'Suhu, Cuaca & Angin Real-Time',
      titleEn: 'Real-Time Temperature, Weather & Wind',
      descId: 'Data langsung Open-Meteo untuk suhu (°C), kelembapan (%), kecepatan angin (km/j), dan kondisi langit destinasi.',
      descEn: 'Live Open-Meteo data for temperature (°C), humidity (%), wind speed (km/h), and sky conditions.',
    },
    {
      icon: Leaf,
      titleId: 'Metrik Peta Karbon VZ Green (green.vz.gay)',
      titleEn: 'VZ Green Carbon Map Metrics (green.vz.gay)',
      descId: 'Kadar CO₂ (ppm), PM2.5, US AQI, faktor intensitas karbon Grid PLN regional (gCO₂/kWh), & perbandingan emisi rute.',
      descEn: 'CO₂ (ppm), PM2.5, US AQI, regional PLN power grid carbon intensity (gCO₂/kWh), and route emission comparison.',
    },
  ];

  return (
    <>
      <button
        type="button"
        onClick={handleOpenModal}
        data-testid="pwa-install-trigger"
        className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 whitespace-nowrap shrink-0 ${
          isPwaActive
            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#141822] dark:text-slate-100 dark:hover:bg-[#1c2230]'
        }`}
      >
        {isPwaActive ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-400" />
            <span>{isId ? 'Mode PWA Aktif' : 'PWA Mode Active'}</span>
          </>
        ) : (
          <>
            <Download className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>{t.install}</span>
          </>
        )}
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
            data-testid="vz-pwa-benefit-modal"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowGuide(false);
            }}
          >
            <div className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-slate-200 bg-white text-slate-900 shadow-2xl sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-xl sm:border dark:border-[#242936] dark:bg-[#11141c] dark:text-slate-100">
              {/* Mobile Sheet Handle */}
              <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
                <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
              </div>

              {/* Header (VZ Convert style) */}
              <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-[#232834] dark:bg-[#0d1017]">
                <div className="min-w-0">
                  <p className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                    tour.vz.gay · Progressive Web App &amp; Telemetri Peta Eksklusif
                  </p>
                  <h2 id="pwa-guide-title" className="mt-0.5 truncate text-base font-bold tracking-tight sm:text-lg">
                    {isId
                      ? 'Pasang Aplikasi VZ Tour (PWA) & Buka Fitur Peta Lapangan'
                      : 'Install VZ Tour App (PWA) & Unlock Field Map Telemetry'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label={isId ? 'Tutup panduan PWA' : 'Close PWA guide'}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#1c212b] dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
                {/* Highlighted PWA Benefits Box (modeled on convert.vz.gay SSO/PWA benefit sheet) */}
                <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 p-4 dark:border-blue-500/30 dark:bg-blue-500/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                      {isId
                        ? 'Benefit Eksklusif Mode Aplikasi PWA (Nonaktif di Browser Biasa)'
                        : 'Exclusive Installed PWA Benefits (Disabled in Regular Browser)'}
                    </p>
                    <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      100% Gratis · Open-Meteo · OSRM · VZ Green
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {isId
                      ? 'Saat Anda membuka VZ Tour melalui aplikasi PWA terpasang, Peta OpenStreetMap otomatis membuka 4 instrumen telemetri lapangan berikut yang disembunyikan pada browser biasa:'
                      : 'When you open VZ Tour via the installed PWA app, the OpenStreetMap view unlocks 4 live field instruments hidden in regular browsers:'}
                  </p>

                  <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {pwaBenefits.map((b) => {
                      const Icon = b.icon;
                      return (
                        <div
                          key={b.titleId}
                          className="rounded-lg border border-slate-200/80 bg-white/90 p-3 dark:border-[#242a38] dark:bg-[#0d1017]/90"
                        >
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                            <Icon className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                            <span>{isId ? b.titleId : b.titleEn}</span>
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                            {isId ? b.descId : b.descEn}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Action Strip: 1-Click Install + PWA Verification Toggle (VZ Convert pattern) */}
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      {isInstallable && !isNativeStandalone && (
                        <button
                          type="button"
                          onClick={handleOneClickInstall}
                          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          <Download className="h-3.5 w-3.5" />
                          {isId ? 'Pasang PWA Sekarang (1-Klik)' : 'Install PWA Now (1-Click)'}
                        </button>
                      )}

                      {!isNativeStandalone && (
                        <button
                          type="button"
                          data-testid="toggle-pwa-verified-mode"
                          onClick={() => {
                            const next = !isManualPwaActivated;
                            setManualPwaActivated(next);
                            setInstallFeedback(
                              next
                                ? isId
                                  ? 'Mode PWA Terinstal diaktifkan! Fitur Navigasi OSRM, Lalu Lintas, Cuaca, dan Peta Karbon VZ Green kini terbuka di tab Peta OSM.'
                                  : 'Installed PWA Mode activated! OSRM Navigation, Traffic, Weather, and VZ Green Carbon metrics are now unlocked in the OSM Map tab.'
                                : isId
                                  ? 'Mode PWA dinonaktifkan. Fitur telemetri peta kembali disembunyikan untuk tampilan browser standar.'
                                  : 'PWA mode deactivated. Map telemetry controls are hidden again for standard browser view.'
                            );
                          }}
                          className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                            isManualPwaActivated
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#141822] dark:text-slate-100 dark:hover:bg-[#1d2332]'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {isManualPwaActivated
                            ? isId
                              ? 'Mode PWA Aktif (Klik untuk Nonaktifkan)'
                              : 'PWA Mode Active (Click to Disable)'
                            : isId
                              ? 'Sudah Pasang PWA? Aktifkan Mode PWA'
                              : 'Already Installed? Activate PWA Mode'}
                        </button>
                      )}
                    </div>

                    {isPwaActive && onOpenPwaMap && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowGuide(false);
                          onOpenPwaMap();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        {isId ? 'Buka Peta Telemetri PWA' : 'Open PWA Telemetry Map'}
                      </button>
                    )}
                  </div>

                  {installFeedback && (
                    <p
                      role="status"
                      className="mt-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200"
                    >
                      {installFeedback}
                    </p>
                  )}
                </div>

                {/* Multi-OS Quick Install Guide Tabs */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                      {isId ? 'Panduan Singkat Pemasangan Multi-OS & Multi-Browser' : 'Multi-OS & Multi-Browser Quick Install Guide'}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-[#242936] dark:bg-[#0d1017]">
                      {osTabs.map((tab) => {
                        const Icon = tab.icon;
                        const active = selectedOsTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setSelectedOsTab(tab.id)}
                            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-blue-600 text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                            }`}
                          >
                            <Icon className="h-3 w-3" />
                            <span>{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 dark:border-[#242936] dark:bg-[#0d1017] dark:text-slate-300">
                    {selectedOsTab === 'windows' && (
                      <ol className="list-decimal space-y-1.5 pl-4">
                        <li>
                          <strong>Chrome / Edge / Brave (Windows &amp; Linux):</strong> Klik ikon{' '}
                          <strong>Pasang VZ Tour</strong> di sisi kanan bilah alamat (address bar), lalu pilih{' '}
                          <strong>Install / Pasang</strong>.
                        </li>
                        <li>
                          Aplikasi VZ Tour akan terbuka di jendela mandiri (standalone) dan mengaktifkan fitur Navigasi OSRM,
                          Lalu Lintas, Cuaca, serta Metrik Karbon VZ Green secara otomatis.
                        </li>
                      </ol>
                    )}

                    {selectedOsTab === 'macos' && (
                      <ol className="list-decimal space-y-1.5 pl-4">
                        <li>
                          <strong>Safari macOS Sonoma+:</strong> Klik menu <strong>File → Add to Dock (Tambahkan ke Dock)</strong>{' '}
                          atau klik tombol Bagikan lalu pilih <strong>Add to Dock</strong>.
                        </li>
                        <li>
                          <strong>Chrome / Edge / Arc di Mac:</strong> Klik ikon pasang aplikasi di bilah alamat untuk menambahkan
                          VZ Tour ke folder Applications &amp; Launchpad.
                        </li>
                      </ol>
                    )}

                    {selectedOsTab === 'android' && (
                      <ol className="list-decimal space-y-1.5 pl-4">
                        <li>
                          <strong>Chrome / Edge / Brave / Samsung Internet:</strong> Ketuk tombol{' '}
                          <strong>Pasang PWA Sekarang (1-Klik)</strong> di atas atau buka menu titik tiga browser lalu pilih{' '}
                          <strong>Install App / Tambahkan ke Layar Utama</strong>.
                        </li>
                        <li>
                          Buka ikon <strong>VZ Tour</strong> dari layar utama Android untuk menikmati navigasi peta lapangan dan
                          telemetri cuaca/karbon real-time.
                        </li>
                      </ol>
                    )}

                    {selectedOsTab === 'ios' && (
                      <ol className="list-decimal space-y-1.5 pl-4">
                        <li className="flex flex-wrap items-center gap-1.5">
                          <span>Di Safari iPhone / iPad, ketuk tombol</span>
                          <Share className="inline h-3.5 w-3.5 text-blue-500" />
                          <span>
                            <strong>Bagikan (Share)</strong> pada bilah navigasi Safari.
                          </span>
                        </li>
                        <li>
                          Gulir ke bawah dan pilih <strong>&ldquo;Tambahkan ke Layar Utama&rdquo; (Add to Home Screen)</strong>.
                        </li>
                        <li>
                          Ketuk <strong>Tambah (Add)</strong>, lalu buka VZ Tour langsung dari ikon di layar utama iOS Anda.
                        </li>
                      </ol>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-[#232834] dark:bg-[#0d1017]">
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {isPwaActive
                    ? isId
                      ? 'Status: Mode PWA Terverifikasi (Fitur Peta Eksklusif Aktif)'
                      : 'Status: Verified PWA Mode (Exclusive Map Features Active)'
                    : isId
                      ? 'Status: Mode Browser Standar (Fitur Peta PWA Disembunyikan)'
                      : 'Status: Standard Browser Mode (PWA Map Features Hidden)'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
                >
                  {isId ? 'Selesai' : 'Done'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

export function OfflineBanner({ locale }: { locale: Locale }) {
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getServerOnlineSnapshot
  );

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/95 px-3.5 py-2 text-xs font-medium text-amber-100 shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 text-amber-400" />
      <span>{DICTIONARY[locale].pwa.offlineBanner}</span>
    </div>
  );
}
