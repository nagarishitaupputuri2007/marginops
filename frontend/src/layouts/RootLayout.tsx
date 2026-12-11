import React, { Suspense, useEffect, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import {
  buildEngineStreamBadge,
  buildInfrastructureSnapshot,
  buildReconciliationStatus,
  type HealthTone,
} from '@/utils/healthStatus';
import { useQuery } from '@tanstack/react-query';
import {
  fetchCurrentUser,
  fetchHealth,
  fetchKpiSummary,
  getStoredToken,
  getTelemetryWebSocketUrl,
} from '@/services/api';
import {
  LayoutDashboard,
  BarChart3,
  TrendingUp,
  AlertCircle,
  Bot,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  KeyRound,
  Menu,
  X,
  Moon,
  Sun,
  Search,
} from 'lucide-react';
import { AuthModal } from '@/components/AuthModal';
import { CommandPalette } from '@/components/CommandPalette';
import { useTheme } from '@/utils/theme';
import type { UserProfile } from '@/types/api';

export const RootLayout: React.FC = () => {
  const location = useLocation();
  const { theme, isDark, toggleTheme } = useTheme();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (getStoredToken()) {
      fetchCurrentUser()
        .then(setCurrentUser)
        .catch(() => setCurrentUser(null));
    }
  }, []);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const wsUrl = getTelemetryWebSocketUrl();
    let socket: WebSocket | null = null;
    try {
      socket = new WebSocket(wsUrl);
      socket.onopen = () => setWsConnected(true);
      socket.onclose = () => setWsConnected(false);
      socket.onerror = () => setWsConnected(false);
    } catch {
      setWsConnected(false);
    }
    return () => {
      socket?.close();
    };
  }, []);

  const {
    data: health,
    isLoading: healthLoading,
    isError: healthError,
  } = useQuery({
    queryKey: ['system-health'],
    queryFn: fetchHealth,
    refetchInterval: 15000,
  });

  const {
    data: kpi,
    isLoading: kpiLoading,
    isError: kpiError,
  } = useQuery({
    queryKey: ['kpi-summary'],
    queryFn: fetchKpiSummary,
    refetchInterval: 15000,
  });

  const infra = buildInfrastructureSnapshot({
    data: health,
    isLoading: healthLoading,
    isError: healthError,
    persistedToDb: kpi?.persisted_to_db,
  });
  const engineStream = buildEngineStreamBadge(infra, wsConnected);
  const reconciliation = buildReconciliationStatus({
    isReconciled: kpi?.is_reconciled,
    delta: kpi?.reconciliation_delta,
    isLoading: kpiLoading,
    isError: kpiError,
  });

  const DOT_COLORS: Record<HealthTone, string> = {
    healthy: 'bg-teal-500',
    degraded: 'bg-amber-500',
    error: 'bg-rose-500',
    neutral: 'bg-zinc-400',
  };

  const STATUS_PILL_STYLES: Record<HealthTone, string> = {
    healthy:
      'text-teal-700 bg-teal-50/80 border-teal-200/80 dark:text-teal-300 dark:bg-teal-950/50 dark:border-teal-800/60',
    degraded:
      'text-amber-700 bg-amber-50/80 border-amber-200/80 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-800/60',
    error:
      'text-rose-700 bg-rose-50/80 border-rose-200/80 dark:text-rose-300 dark:bg-rose-950/50 dark:border-rose-800/60',
    neutral:
      'text-zinc-600 bg-zinc-100 border-zinc-200/80 dark:text-zinc-300 dark:bg-zinc-800/80 dark:border-zinc-700',
  };

  const navItems = [
    { label: 'Overview', path: '/', icon: LayoutDashboard },
    { label: 'Cost Explorer', path: '/explorer', icon: BarChart3 },
    { label: 'Unit Economics', path: '/unit-economics', icon: TrendingUp },
    { label: 'Anomalies & Forecast', path: '/anomalies', icon: AlertCircle },
    { label: 'AI Investigator', path: '/investigator', icon: Bot },
    { label: 'Operations & Billing', path: '/operations', icon: Sliders },
  ];

  const currentRoute = navItems.find((item) => item.path === location.pathname) || navItems[0];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#111114] border-r border-zinc-200/80 dark:border-zinc-800/90 select-none transition-colors duration-200">
      {/* Brand Header */}
      <div className="h-14 flex items-center justify-between px-4 border-b border-zinc-200/70 dark:border-zinc-800/80">
        <Link to="/" className="flex items-center gap-2.5 group">
          <div className="h-7 w-7 rounded-lg bg-zinc-950 dark:bg-zinc-900 flex items-center justify-center shadow-xs ring-1 ring-zinc-900/10 dark:ring-white/10">
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M3.5 14.5V5.5L8.25 10.5L12 6.5L16.5 11.5V14.5"
                stroke="#2DD4BF"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="16.5" cy="5.5" r="1.75" fill="#14B8A6" />
            </svg>
          </div>
          <div className="flex flex-col leading-tight">
            <span className="font-semibold text-[13px] tracking-tight text-zinc-950 dark:text-zinc-50">
              MarginOps
            </span>
            <span className="text-[10px] text-zinc-400 dark:text-zinc-500 font-medium">
              FinOps Intelligence
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1 rounded-md text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary Navigation */}
      <div className="px-3 pt-4 pb-2 flex-1 overflow-y-auto">
        <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-2">
          Platform
        </p>
        <nav className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`group relative flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors ${
                  isActive
                    ? 'bg-zinc-100/90 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-50 font-semibold'
                    : 'text-zinc-600 dark:text-zinc-400 font-medium hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                }`}
              >
                {isActive && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-teal-600 dark:bg-teal-400" />
                )}
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    isActive
                      ? 'text-teal-600 dark:text-teal-400'
                      : 'text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-700 dark:group-hover:text-zinc-200'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Tenant Context & Session Footer */}
      <div className="p-3 border-t border-zinc-200/70 dark:border-zinc-800/80 space-y-2 bg-zinc-50/50 dark:bg-zinc-900/40">
        <div className="px-2.5 py-2 rounded-lg bg-white dark:bg-zinc-900/90 border border-zinc-200/70 dark:border-zinc-800 space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-500 dark:text-zinc-400 font-medium truncate">
              {kpi?.organization_name || 'Acme Cloud AI'}
            </span>
            <span
              className={`inline-flex items-center gap-1 font-mono text-[10px] font-medium ${
                reconciliation.tone === 'healthy'
                  ? 'text-teal-700 dark:text-teal-400'
                  : reconciliation.tone === 'error'
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {reconciliation.tone === 'healthy' ? (
                <CheckCircle2 className="h-2.5 w-2.5" />
              ) : reconciliation.tone !== 'neutral' ? (
                <AlertTriangle className="h-2.5 w-2.5" />
              ) : null}
              {reconciliation.label}
            </span>
          </div>
          <div className="flex items-center justify-between text-[10px] text-zinc-400 dark:text-zinc-500 font-mono">
            <span>Multi-cloud ledger</span>
            <span>AWS · GCP · AZ</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-white dark:hover:bg-zinc-800/70 border border-transparent hover:border-zinc-200/80 dark:hover:border-zinc-700/80 text-xs transition text-left group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-7 w-7 rounded-full bg-zinc-900 dark:bg-zinc-800 flex items-center justify-center text-white font-semibold text-[11px] shrink-0 ring-1 ring-white/10">
              {currentUser
                ? currentUser.full_name
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                : 'NR'}
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {currentUser ? currentUser.full_name : 'Workspace Admin'}
              </span>
              <span className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate font-mono">
                {currentUser ? currentUser.role : 'Sign in or switch role'}
              </span>
            </div>
          </div>
          <KeyRound className="h-3.5 w-3.5 text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 shrink-0" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-[#f7f8fa] dark:bg-[#09090b] text-zinc-950 dark:text-zinc-50 overflow-hidden transition-colors duration-200">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-zinc-950/30 dark:bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] h-full shadow-xl z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Top Utility Header */}
        <header className="h-14 border-b border-zinc-200/75 dark:border-zinc-800/80 px-4 sm:px-8 flex items-center justify-between bg-white/90 dark:bg-[#111114]/90 backdrop-blur-sm shrink-0 transition-colors duration-200">
          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2">
              <span className="text-zinc-400 dark:text-zinc-500 font-medium hidden sm:inline">
                MarginOps
              </span>
              <span className="text-zinc-300 dark:text-zinc-700 hidden sm:inline">/</span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-[13px]">
                {currentRoute.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400 transition"
              title="Quick jump (Ctrl/Cmd + K)"
            >
              <Search className="h-3 w-3" />
              <span>Quick jump</span>
              <kbd className="px-1 py-0.2 rounded bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[9px] text-zinc-400">
                ⌘K
              </kbd>
            </button>

            <div
              title={engineStream.label}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-300"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${DOT_COLORS[engineStream.tone]}`} />
              <span className="font-medium">{engineStream.label}</span>
            </div>
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono font-medium ${STATUS_PILL_STYLES[reconciliation.tone]}`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>
                {reconciliation.tone === 'healthy'
                  ? `Reconciled (${reconciliation.label})`
                  : reconciliation.label}
              </span>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to daylight mode' : 'Switch to night mode'}
              title={isDark ? 'Switch to Daylight Mode' : 'Switch to Night Mode'}
              className="p-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 transition"
            >
              {isDark ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-zinc-600" />
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Page Viewport */}
        <main className="flex-1 p-5 sm:p-8 overflow-y-auto">
          <Suspense
            fallback={
              <div className="max-w-6xl mx-auto space-y-5 pt-2">
                <div className="mo-skeleton h-7 w-48" />
                <div className="mo-skeleton h-28 w-full rounded-xl" />
                <div className="mo-skeleton h-72 w-full rounded-xl" />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        currentUser={currentUser}
        onAuthenticated={setCurrentUser}
      />

      <CommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenAuth={() => setAuthModalOpen(true)}
      />
    </div>
  );
};
