'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, Download, MonitorSmartphone, Share, WifiOff, X } from 'lucide-react';
import type { Locale } from '@/lib/types';
import { DICTIONARY } from '@/lib/i18n';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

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
  const [isInstalled, setIsInstalled] = useState(false);
  const [platformHint, setPlatformHint] = useState<'ios' | 'android' | 'desktop'>('desktop');

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(standalone);

      const ua = window.navigator.userAgent.toLowerCase();
      if (/iphone|ipad|ipod/.test(ua)) {
        setPlatformHint('ios');
      } else if (/android/.test(ua)) {
        setPlatformHint('android');
      } else {
        setPlatformHint('desktop');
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
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      active = false;
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    platformHint,
    install,
  };
}

export function PWAInstallButton({ locale }: { locale: Locale }) {
  const { isInstallable, isInstalled, platformHint, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const t = DICTIONARY[locale].pwa;

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
        <Check className="h-3.5 w-3.5" />
        {t.installed}
      </span>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:border-[#2a3142] dark:bg-[#141822] dark:text-slate-100 dark:hover:bg-[#1c2230] whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
        {t.install}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#262b36] dark:bg-[#12151d]">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <MonitorSmartphone className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h3 id="pwa-guide-title" className="text-base font-semibold text-slate-900 dark:text-white">
                  {t.installGuideTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan instalasi"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#1d2230]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-300">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {locale === 'id'
                  ? 'Mendukung Windows, macOS, Linux, Android, dan iOS / iPadOS (Chrome, Edge, Safari, Brave, Firefox).'
                  : 'Supports Windows, macOS, Linux, Android, and iOS / iPadOS (Chrome, Edge, Safari, Brave, Firefox).'}
              </p>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-[#242936] dark:bg-[#0d1017]">
                <p className="font-medium text-slate-900 dark:text-white">
                  {platformHint === 'ios' ? 'iPhone / iPad (Safari)' : 'Chrome / Edge / Brave (Desktop & Android)'}
                </p>
                {platformHint === 'ios' ? (
                  <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs">
                    <li className="flex items-center gap-1.5">
                      <span>Ketuk tombol Bagikan</span>
                      <Share className="inline h-3.5 w-3.5 text-blue-500" />
                      <span>di bilah Safari.</span>
                    </li>
                    <li>Pilih &ldquo;Tambahkan ke Layar Utama&rdquo; (Add to Home Screen).</li>
                    <li>Konfirmasi nama &ldquo;VZ Tour&rdquo; lalu ketuk Tambah.</li>
                  </ol>
                ) : (
                  <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs">
                    <li>Klik ikon pasang aplikasi (Install) di bilah alamat browser, atau buka menu titik tiga.</li>
                    <li>Pilih &ldquo;Pasang VZ Tour&rdquo; / &ldquo;Install App&rdquo; (atau &ldquo;Add to Home Screen&rdquo; di Firefox/Safari).</li>
                    <li>VZ Tour berjalan dalam mode standalone dengan dukungan cache luring.</li>
                  </ol>
                )}
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                {locale === 'id' ? 'Mengerti' : 'Got it'}
              </button>
            </div>
          </div>
        </div>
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
