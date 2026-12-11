'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  CreditCard,
  ExternalLink,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  UserCircle2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsSnapshot, Locale, ManagedUser, UserRole } from '@/lib/types';

export interface AuthSessionUser {
  id: string;
  email: string;
  vzMail?: string;
  name: string;
  role: UserRole;
  permissions: {
    canManageUsers: boolean;
    canPublishEditorial: boolean;
    canSubmitUgc: boolean;
    canModerateMap: boolean;
    canViewFullAnalytics: boolean;
  };
}

interface AnalyticsRbacDashboardProps {
  locale: Locale;
  analytics: AnalyticsSnapshot;
  onRefreshAnalytics: () => Promise<void>;
  sessionUser: AuthSessionUser | null;
  authToken: string | null;
  needsAdminClaim: boolean;
  onAuthUpdated: (token: string | null, user: AuthSessionUser | null, claimed?: boolean) => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  editor: 'Editor Redaksi',
  contributor: 'Kontributor UGC',
  member: 'Anggota',
};

const PROVIDER_LABELS: Record<ManagedUser['ssoProvider'], string> = {
  'vz-accounts': 'Akun VZ',
  'vz-sso': 'Akun VZ',
  google: 'Google',
  local: 'Lokal',
};

const MYACCOUNT_URL = 'https://myaccount.vz.gay';

export function AnalyticsRbacDashboard({
  locale,
  analytics,
  onRefreshAnalytics,
  sessionUser,
  authToken,
  needsAdminClaim,
  onAuthUpdated,
}: AnalyticsRbacDashboardProps) {
  const [liveSync, setLiveSync] = useState(true);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [rbacMessage, setRbacMessage] = useState('');
  const [rbacError, setRbacError] = useState('');

  // Admin Claim / Login state
  const [adminPasscode, setAdminPasscode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  // Invite user state
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('contributor');

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // Live polling for real-time analytics while viewing Dashboard
  useEffect(() => {
    if (!liveSync) return;
    const timer = window.setInterval(() => {
      onRefreshAnalytics().catch(() => undefined);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [liveSync, onRefreshAnalytics]);

  const fetchUsers = useCallback(
    async (tokenOverride?: string | null) => {
      setLoadingUsers(true);
      try {
        const activeToken = tokenOverride !== undefined ? tokenOverride : authToken;
        const headers: HeadersInit = activeToken ? { Authorization: `Bearer ${activeToken}` } : {};
        const res = await fetch('/api/users', { credentials: 'include', headers });
        const json = (await res.json()) as { ok: boolean; data?: ManagedUser[]; canManage?: boolean };
        if (json.ok && json.data) {
          setUsers(json.data);
          setCanManage(Boolean(json.canManage));
        }
      } catch {
        // ignore offline
      } finally {
        setLoadingUsers(false);
      }
    },
    [authToken]
  );

  useEffect(() => {
    let active = true;
    const headers: HeadersInit = authToken ? { Authorization: `Bearer ${authToken}` } : {};
    fetch('/api/users', { credentials: 'include', headers })
      .then((res) => res.json())
      .then((json: { ok: boolean; data?: ManagedUser[]; canManage?: boolean }) => {
        if (!active) return;
        if (json.ok && json.data) {
          setUsers(json.data);
          setCanManage(Boolean(json.canManage));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [authToken, sessionUser?.id]);

  // Listen for Akun VZ OIDC popup completion from /auth/callback
  useEffect(() => {
    const syncOidcStatus = async () => {
      try {
        const res = await fetch('/api/auth/oidc/status', { credentials: 'include' });
        const json = (await res.json()) as {
          ok?: boolean;
          authenticated?: boolean;
          user?: AuthSessionUser | null;
        };
        if (json.ok && json.authenticated && json.user) {
          onAuthUpdated(null, json.user);
          await fetchUsers(null);
          setRbacMessage(`Berhasil masuk dengan Akun VZ sebagai ${json.user.name}.`);
        }
      } catch {
        // ignore network hiccup
      } finally {
        setAuthBusy(false);
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const data = event.data as { type?: string; message?: string } | null;
      if (!data || typeof data.type !== 'string') return;

      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      popupRef.current = null;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        void syncOidcStatus();
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        setAuthError(data.message || 'Autentikasi Akun VZ dibatalkan atau gagal.');
        setAuthBusy(false);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [fetchUsers, onAuthUpdated]);

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (adminPasscode.trim().length < 8) {
      setAuthError('Masukkan sandi minimal 8 karakter.');
      return;
    }

    setAuthBusy(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'VZ-Tour-Client',
        },
        body: JSON.stringify({
          action: needsAdminClaim ? 'claim_admin' : 'admin_login',
          passcode: adminPasscode.trim(),
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        token?: string;
        user?: AuthSessionUser;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.token || !json.user) {
        setAuthError(json.error ?? 'Autentikasi Super Admin gagal.');
        return;
      }
      setAdminPasscode('');
      onAuthUpdated(json.token, json.user, true);
      await fetchUsers(json.token);
      setRbacMessage('Sesi Super Admin aktif. Anda dapat mengelola peran dan undangan pengguna.');
    } catch {
      setAuthError('Gagal terhubung ke server autentikasi.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVzAccountsSignIn = async () => {
    setAuthError('');
    setRbacMessage('');
    setAuthBusy(true);
    try {
      const res = await fetch('/api/auth/oidc/url', { credentials: 'include' });
      const json = (await res.json()) as { ok?: boolean; url?: string; error?: string };
      if (!res.ok || !json.ok || !json.url) {
        setAuthError(json.error || 'Gagal menyiapkan gerbang masuk Akun VZ.');
        setAuthBusy(false);
        return;
      }

      const popup = window.open(
        json.url,
        'vz_oidc_popup',
        'width=560,height=720,scrollbars=yes,resizable=yes'
      );
      if (!popup) {
        setAuthError('Jendela masuk diblokir oleh peramban. Mohon izinkan pop-up untuk tour.vz.gay lalu coba lagi.');
        setAuthBusy(false);
        return;
      }

      popupRef.current = popup;
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
      }
      pollTimerRef.current = window.setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          if (pollTimerRef.current) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          popupRef.current = null;
          fetch('/api/auth/oidc/status', { credentials: 'include' })
            .then((r) => r.json())
            .then((statusJson: { ok?: boolean; authenticated?: boolean; user?: AuthSessionUser | null }) => {
              if (statusJson.ok && statusJson.authenticated && statusJson.user) {
                onAuthUpdated(null, statusJson.user);
                void fetchUsers(null);
              }
            })
            .catch(() => undefined)
            .finally(() => setAuthBusy(false));
        }
      }, 500);
    } catch {
      setAuthError('Gagal membuka jendela masuk Akun VZ (accounts.vz.gay).');
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError('');
    try {
      await fetch('/api/auth/oidc/logout', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'VZ-Tour-Client',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
      });
    } catch {
      // still clear local state
    }
    onAuthUpdated(null, null);
    setCanManage(false);
    setRbacMessage('Sesi Anda telah ditutup.');
  };

  const handlePreviewRoleSignIn = async (role: 'editor' | 'contributor' | 'member') => {
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'VZ-Tour-Client',
        },
        body: JSON.stringify({ action: 'sso_preview', role }),
      });
      const json = (await res.json()) as { ok: boolean; token?: string; user?: AuthSessionUser; error?: string };
      if (!res.ok || !json.ok || !json.token || !json.user) {
        setAuthError(json.error ?? 'Gagal masuk akun peran.');
        return;
      }
      onAuthUpdated(json.token, json.user);
      await fetchUsers(json.token);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRoleChange = async (userId: string, nextRole: UserRole) => {
    setRbacError('');
    setRbacMessage('');
    if (!canManage) {
      setRbacError('Silakan masuk sebagai Super Admin terlebih dahulu untuk mengubah peran.');
      return;
    }

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'VZ-Tour-Client',
    };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    const res = await fetch('/api/users', {
      method: 'PATCH',
      credentials: 'include',
      headers,
      body: JSON.stringify({ userId, role: nextRole }),
    });
    const json = (await res.json()) as { ok: boolean; data?: ManagedUser; error?: string };
    if (!res.ok || !json.ok || !json.data) {
      setRbacError(json.error ?? 'Perubahan peran tidak dapat diproses.');
      return;
    }
    setUsers((prev) => prev.map((u) => (u.id === userId ? json.data! : u)));
    setRbacMessage(`Peran ${json.data.name} diperbarui menjadi ${ROLE_LABELS[nextRole]}.`);
  };

  const handleStatusChange = async (userId: string, nextStatus: ManagedUser['status']) => {
    setRbacError('');
    setRbacMessage('');
    if (!canManage) {
      setRbacError('Akses pengelola diperlukan.');
      return;
    }

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'VZ-Tour-Client',
    };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    const res = await fetch('/api/users', {
      method: 'PATCH',
      credentials: 'include',
      headers,
      body: JSON.stringify({ userId, status: nextStatus }),
    });
    const json = (await res.json()) as { ok: boolean; data?: ManagedUser; error?: string };
    if (!res.ok || !json.ok || !json.data) {
      setRbacError(json.error ?? 'Gagal memperbarui status.');
      return;
    }
    setUsers((prev) => prev.map((u) => (u.id === userId ? json.data! : u)));
    setRbacMessage(`Status akun ${json.data.name} diubah ke ${nextStatus}.`);
  };

  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setRbacError('');
    setRbacMessage('');
    if (!canManage) {
      setRbacError('Akses pengelola diperlukan untuk mengundang anggota.');
      return;
    }

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'VZ-Tour-Client',
    };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    const res = await fetch('/api/users', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        name: inviteName.trim(),
        email: inviteEmail.trim(),
        role: inviteRole,
      }),
    });
    const json = (await res.json()) as { ok: boolean; data?: ManagedUser; error?: string };
    if (!res.ok || !json.ok || !json.data) {
      setRbacError(json.error ?? 'Gagal mengundang pengguna baru.');
      return;
    }
    setUsers((prev) => [json.data!, ...prev]);
    setInviteName('');
    setInviteEmail('');
    setRbacMessage(`Undangan dikirim ke ${json.data.email} (${ROLE_LABELS[json.data.role]}).`);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-end md:justify-between dark:border-[#242936]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {locale === 'id'
              ? 'Dasbor Analitik & Kelola Akun VZ Tour'
              : 'Analytics Dashboard & Account Center'}
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
            {locale === 'id'
              ? 'Pantau tayangan destinasi, klik mitra pemesanan tiket, kontribusi OpenStreetMap, serta kelola profil Akun VZ, pembayaran perjalanan, dan peran tim.'
              : 'Monitor destination views, ticket partner redirects, OpenStreetMap contributions, and manage your VZ Account profile, travel payments, and team roles.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setLiveSync((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              liveSync
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-600 dark:border-[#242936] dark:bg-[#12151d] dark:text-slate-300'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            {liveSync ? 'Real-Time Aktif (8 dtk)' : 'Real-Time Dijeda'}
          </button>
          <button
            type="button"
            onClick={() => onRefreshAnalytics()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#242936] dark:bg-[#12151d] dark:text-slate-200 dark:hover:bg-[#1b202d] whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Segarkan
          </button>
        </div>
      </div>

      {/* Real-Time KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          {
            label: 'Total Tayangan',
            value: analytics.totalViews.toLocaleString('id-ID'),
            sub: `${analytics.activeSessions} sesi aktif saat ini`,
          },
          {
            label: 'Klik Mitra Tiket',
            value: analytics.ticketRedirects.toLocaleString('id-ID'),
            sub: 'Traveloka · KAI · redBus · RedDoorz',
          },
          {
            label: 'Kontribusi Peta OSM',
            value: analytics.mapContributions.toLocaleString('id-ID'),
            sub: `${analytics.osmUpstreamSynced} tersinkron ke OSM Notes`,
          },
          {
            label: 'Artikel & API Publik',
            value: `${analytics.publishedArticles} · ${analytics.apiRequests}`,
            sub: 'Artikel terbit · Permintaan /api/v1',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#242936] dark:bg-[#12151d]"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#242936] dark:bg-[#12151d] lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Trafik Kunjungan & Pengalihan Tiket (Real-Time)
            </h2>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">24 jam terakhir</span>
          </div>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics.series} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="vzViewsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="vzTicketsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#14b8a6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="slot" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#12151d',
                    borderColor: '#262b36',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="views"
                  name="Tayangan"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  fill="url(#vzViewsGrad)"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="tickets"
                  name="Klik Tiket"
                  stroke="#14b8a6"
                  strokeWidth={2}
                  fill="url(#vzTicketsGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#242936] dark:bg-[#12151d] lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <BarChart3 className="h-4 w-4 text-blue-500" />
              Distribusi Klik Mitra Tiket
            </h2>
          </div>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.partnerClicks} layout="vertical" margin={{ top: 4, right: 16, left: 12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="provider"
                  width={84}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#12151d',
                    borderColor: '#262b36',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Bar
                  dataKey="clicks"
                  name="Pengalihan"
                  fill="#3b82f6"
                  radius={[0, 6, 6, 0]}
                  barSize={20}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Live Activity Stream */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#242936] dark:bg-[#12151d]">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Aliran Aktivitas Real-Time ({analytics.recentEvents.length})
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-[#242936] dark:text-slate-400">
                <th className="py-2 pr-4 font-medium">Waktu</th>
                <th className="py-2 pr-4 font-medium">Jenis</th>
                <th className="py-2 pr-4 font-medium">Aktivitas</th>
                <th className="py-2 pr-4 font-medium">Jalur</th>
                <th className="py-2 font-medium text-right">Peran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1f2430]">
              {analytics.recentEvents.slice(0, 8).map((ev) => (
                <tr key={ev.id} className="hover:bg-slate-50 dark:hover:bg-[#161a24]">
                  <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {new Date(ev.timestamp).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                    {ev.type}
                  </td>
                  <td className="py-2.5 pr-4 font-medium text-slate-800 dark:text-slate-200">{ev.label}</td>
                  <td className="py-2.5 pr-4 font-mono text-slate-500 dark:text-slate-400">{ev.path}</td>
                  <td className="py-2.5 text-right text-slate-600 dark:text-slate-300 capitalize">{ev.actorRole}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Account, Profile, VZ Pay & Team Permissions Section */}
      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-[#242936] dark:bg-[#12151d]">
        <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 md:flex-row md:items-center md:justify-between dark:border-[#242936]">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {locale === 'id' ? 'Akun VZ, Profil & Pengelolaan Tim' : 'VZ Account, Profile & Team Roles'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {sessionUser
                  ? `Masuk sebagai ${sessionUser.name}${sessionUser.vzMail ? ` (${sessionUser.vzMail})` : ''} · Peran aktif: ${ROLE_LABELS[sessionUser.role]}`
                  : 'Masuk dengan Akun VZ untuk menyimpan rencana perjalanan, ulasan, dan menyinkronkan profil Anda.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={MYACCOUNT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-slate-200 dark:hover:bg-[#1a2030] whitespace-nowrap shrink-0"
            >
              <UserCircle2 className="h-3.5 w-3.5 text-blue-500" />
              {locale === 'id' ? 'Kelola Profil (MyAccount)' : 'Manage Profile (MyAccount)'}
              <ExternalLink className="h-3 w-3 opacity-70" />
            </a>
            <a
              href={MYACCOUNT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-500/15 dark:text-indigo-300 whitespace-nowrap shrink-0"
            >
              <CreditCard className="h-3.5 w-3.5" />
              {locale === 'id' ? 'Pengaturan Pembayaran (VZ Pay)' : 'Travel Payments (VZ Pay)'}
              <ExternalLink className="h-3 w-3 opacity-70" />
            </a>
            {sessionUser && (
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:text-slate-200 dark:hover:bg-[#1c2230] whitespace-nowrap shrink-0"
              >
                Keluar Sesi
              </button>
            )}
          </div>
        </div>

        {/* Akun VZ Sign-In + Admin Claim / Login */}
        {!canManage && (
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 lg:grid-cols-2 dark:border-[#242936] dark:bg-[#0d1017]">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-indigo-500" />
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  {locale === 'id' ? 'Masuk dengan Akun VZ (accounts.vz.gay)' : 'Sign in with VZ Account (accounts.vz.gay)'}
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {locale === 'id'
                  ? 'Gunakan satu Akun VZ untuk mengakses rencana perjalanan, destinasi tersimpan, ulasan lama Anda, serta sinkronisasi profil & pembayaran di MyAccount.'
                  : 'Use one VZ Account to access your itineraries, saved destinations, past reviews, and sync your profile & payments on MyAccount.'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleVzAccountsSignIn}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {locale === 'id' ? 'Masuk dengan Akun VZ' : 'Sign in with VZ Account'}
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {locale === 'id' ? 'atau pratinjau peran:' : 'or preview role:'}
                </span>
                {(['editor', 'contributor', 'member'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    disabled={authBusy}
                    onClick={() => handlePreviewRoleSignIn(r)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2a3142] dark:bg-[#12151d] dark:text-slate-200 dark:hover:bg-[#1a2030]"
                  >
                    {ROLE_LABELS[r]}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleAdminAuth}
              className="space-y-3 border-t border-slate-200 pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0 dark:border-[#242936]"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-blue-500" />
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  {needsAdminClaim
                    ? 'Pengaturan Pertama: Klaim Akses Pengelola'
                    : 'Masuk Pengelola Utama'}
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {needsAdminClaim
                  ? 'Tetapkan sandi pengelola pertama untuk membuka kendali penuh perubahan peran anggota dan undangan tim redaksi.'
                  : 'Masukkan sandi pengelola untuk membuka kontrol penuh perubahan peran dan undangan pengguna.'}
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={adminPasscode}
                  onChange={(e) => setAdminPasscode(e.target.value)}
                  placeholder="Minimal 8 karakter..."
                  aria-label="Sandi Pengelola"
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#12151d] dark:text-white"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {needsAdminClaim ? 'Klaim Akses' : 'Masuk'}
                </button>
              </div>
              {authError && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {authError}
                </p>
              )}
            </form>
          </div>
        )}

        {/* Role Permission Summary */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { role: 'Super Admin', perms: 'Kelola peran tim · Moderasi peta · Terbit editorial · Analitik penuh' },
            { role: 'Editor Redaksi', perms: 'Terbit artikel editorial · Moderasi kontribusi OSM · Analitik' },
            { role: 'Kontributor UGC', perms: 'Tulis artikel UGC · Tambah lokasi OSM · Baca analitik ringkas' },
            { role: 'Anggota', perms: 'Jelajah peta & tiket · Simpan destinasi · Kirim catatan lapangan' },
          ].map((item) => (
            <div
              key={item.role}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-[#242936] dark:bg-[#0d1017]"
            >
              <p className="text-xs font-semibold text-slate-900 dark:text-white">{item.role}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{item.perms}</p>
            </div>
          ))}
        </div>

        {rbacMessage && (
          <p
            role="status"
            className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
          >
            {rbacMessage}
          </p>
        )}
        {rbacError && (
          <p
            role="alert"
            className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300"
          >
            {rbacError}
          </p>
        )}

        {/* User Directory Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-[#242936] dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Pengguna</th>
                <th className="py-2.5 pr-4 font-medium">Akun</th>
                <th className="py-2.5 pr-4 font-medium">Peran</th>
                <th className="py-2.5 pr-4 font-medium">Status</th>
                <th className="py-2.5 text-right font-medium">Kontribusi (Artikel / OSM)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1f2430]">
              {loadingUsers ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    Memuat direktori pengguna...
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-[#161a24]">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-slate-900 dark:text-white">{u.name}</p>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{u.email}</p>
                    </td>
                    <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">
                      {PROVIDER_LABELS[u.ssoProvider] ?? 'Akun VZ'}
                    </td>
                    <td className="py-3 pr-4">
                      {canManage ? (
                        <select
                          aria-label={`Ubah peran ${u.name}`}
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
                        >
                          <option value="super_admin">Super Admin</option>
                          <option value="editor">Editor Redaksi</option>
                          <option value="contributor">Kontributor UGC</option>
                          <option value="member">Anggota</option>
                        </select>
                      ) : (
                        <span className="font-medium text-indigo-600 dark:text-indigo-400">
                          {ROLE_LABELS[u.role]}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {canManage ? (
                        <select
                          aria-label={`Ubah status ${u.name}`}
                          value={u.status}
                          onChange={(e) => handleStatusChange(u.id, e.target.value as ManagedUser['status'])}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-slate-200"
                        >
                          <option value="active">active</option>
                          <option value="invited">invited</option>
                          <option value="suspended">suspended</option>
                        </select>
                      ) : (
                        <span
                          className={
                            u.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : u.status === 'suspended'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {u.status}
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {u.articlesCount} / {u.mapContributionsCount}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Invite New User Form (Super Admin Only) */}
        {canManage && (
          <form
            onSubmit={handleInviteUser}
            className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-5 sm:grid-cols-4 dark:border-[#242936]"
          >
            <input
              type="text"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Nama lengkap anggota baru"
              aria-label="Nama anggota baru"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
            />
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="email@vz.gay"
              aria-label="Email anggota baru"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
            />
            <select
              aria-label="Peran anggota baru"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as UserRole)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2a3142] dark:bg-[#0d1017] dark:text-white"
            >
              <option value="editor">Editor Redaksi</option>
              <option value="contributor">Kontributor UGC</option>
              <option value="member">Anggota</option>
              <option value="super_admin">Super Admin</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Undang Anggota
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
