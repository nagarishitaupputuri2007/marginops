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
} from 'lucide-react';
import { AuthModal } from '@/components/AuthModal';
import type { UserProfile } from '@/types/api';

export const RootLayout: React.FC = () => {
  const location = useLocation();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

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
    healthy: 'bg-emerald-500',
    degraded: 'bg-amber-500',
    error: 'bg-rose-500',
    neutral: 'bg-slate-400',
  };

  const STATUS_PILL_STYLES: Record<HealthTone, string> = {
    healthy: 'text-emerald-700 bg-emerald-50 border-emerald-200/80',
    degraded: 'text-amber-700 bg-amber-50 border-amber-200/80',
    error: 'text-rose-700 bg-rose-50 border-rose-200/80',
    neutral: 'text-slate-600 bg-slate-100 border-slate-200',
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
    <div className="flex flex-col h-full bg-white border-r border-slate-200/90 select-none">
      {/* Brand Header */}
      <div className="h-14 flex items-center justify-between px-4 border-b border-slate-200/80">
        <Link to="/" className="flex items-center gap-2.5 group">
          <div className="h-7 w-7 rounded-md bg-slate-900 flex items-center justify-center shadow-xs">
            <span className="text-xs font-bold tracking-tight text-emerald-400 font-mono">M</span>
          </div>
          <div className="flex flex-col leading-tight">
            <span className="font-semibold text-sm tracking-tight text-slate-900">MarginOps</span>
            <span className="text-[10px] text-slate-500 font-medium">Cloud Margin Ledger</span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1 rounded-md text-slate-500 hover:bg-slate-100"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary Navigation */}
      <div className="px-3 pt-4 pb-2 flex-1 overflow-y-auto">
        <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
          Workspace
        </p>
        <nav className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors ${
                  isActive
                    ? 'bg-slate-100 text-slate-950 font-semibold'
                    : 'text-slate-600 font-medium hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    isActive ? 'text-emerald-700' : 'text-slate-400 group-hover:text-slate-700'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Tenant Context & Session Footer */}
      <div className="p-3 border-t border-slate-200/80 space-y-2.5 bg-slate-50/60">
        <div className="bg-white border border-slate-200/90 rounded-lg p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500 font-medium">Ledger Audit</span>
            <span
              className={`inline-flex items-center gap-1 font-mono font-semibold ${
                reconciliation.tone === 'healthy'
                  ? 'text-emerald-700'
                  : reconciliation.tone === 'error'
                  ? 'text-rose-700'
                  : 'text-slate-600'
              }`}
            >
              {reconciliation.tone === 'healthy' ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : reconciliation.tone !== 'neutral' ? (
                <AlertTriangle className="h-3 w-3" />
              ) : null}
              {reconciliation.label}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
            <span className="truncate font-medium text-slate-700">
              {kpi?.organization_name || 'Acme Cloud AI'}
            </span>
            <span className="font-mono text-[10px] text-slate-400">AWS · GCP · AZ</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-white border border-transparent hover:border-slate-200 text-xs transition text-left group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-7 w-7 rounded-full bg-slate-900 flex items-center justify-center text-white font-semibold text-[11px] shrink-0">
              {currentUser
                ? currentUser.full_name
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                : 'NR'}
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-semibold text-slate-800 truncate">
                {currentUser ? currentUser.full_name : 'Naga Rishita'}
              </span>
              <span className="text-[10px] text-slate-500 truncate font-mono">
                {currentUser ? currentUser.role : 'Sign In / Switch Role'}
              </span>
            </div>
          </div>
          <KeyRound className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-700 shrink-0" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-[#F6F7F9] text-slate-900 overflow-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-xs"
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
        <header className="h-14 border-b border-slate-200/80 px-4 sm:px-8 flex items-center justify-between bg-white/90 backdrop-blur-sm shrink-0">
          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-medium hidden sm:inline">MarginOps</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-800 text-[13px]">{currentRoute.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
              <span className={`h-1.5 w-1.5 rounded-full ${DOT_COLORS[engineStream.tone]}`} />
              <span className="font-medium">{engineStream.label}</span>
            </div>
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono font-medium ${STATUS_PILL_STYLES[reconciliation.tone]}`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>
                {reconciliation.tone === 'healthy'
                  ? `Reconciled (${reconciliation.label})`
                  : reconciliation.label}
              </span>
            </div>
          </div>
        </header>

        {/* Scrollable Page Viewport */}
        <main className="flex-1 p-5 sm:p-8 overflow-y-auto">
          <Suspense
            fallback={
              <div className="flex items-center justify-center h-64 text-xs font-mono text-slate-500">
                Loading view...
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
    </div>
  );
};
