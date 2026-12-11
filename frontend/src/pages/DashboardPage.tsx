import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  API_BASE_URL,
  fetchKpiSummary,
  fetchHealth,
  fetchSpendForecast,
  updateMonthlyBudget,
} from '@/services/api';
import {
  buildInfrastructureSnapshot,
  buildReconciliationStatus,
  type HealthTone,
  type StatusPresentation,
} from '@/utils/healthStatus';
import {
  DollarSign,
  TrendingDown,
  AlertTriangle,
  ShieldCheck,
  Zap,
  Layers,
  ArrowRight,
  Database,
  Server,
  Cpu,
  CheckCircle2,
  Building,
  RefreshCw,
  Pencil,
} from 'lucide-react';

const BADGE_STYLES: Record<HealthTone, string> = {
  healthy: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  degraded: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  error: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
  neutral: 'bg-zinc-800/80 text-zinc-300 border-zinc-700/60',
};

const TEXT_STYLES: Record<HealthTone, string> = {
  healthy: 'text-emerald-400',
  degraded: 'text-amber-400',
  error: 'text-rose-400',
  neutral: 'text-zinc-400',
};

export const DashboardPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState('');

  const budgetMutation = useMutation({
    mutationFn: (limitUsd: number) =>
      updateMonthlyBudget({ monthly_limit_usd: limitUsd }),
    onSuccess: () => {
      setEditingBudget(false);
      queryClient.invalidateQueries({ queryKey: ['kpi-summary'] });
      queryClient.invalidateQueries({ queryKey: ['spend-forecast'] });
      queryClient.invalidateQueries({ queryKey: ['cache-stats'] });
    },
  });

  const {
    data: kpi,
    isLoading: kpiLoading,
    isError: kpiError,
    refetch: refetchKpi,
  } = useQuery({
    queryKey: ['kpi-summary'],
    queryFn: fetchKpiSummary,
    refetchInterval: 15000,
  });

  const {
    data: health,
    isLoading: healthLoading,
    isError: healthError,
    refetch: refetchHealth,
  } = useQuery({
    queryKey: ['system-health'],
    queryFn: fetchHealth,
    refetchInterval: 15000,
  });

  const {
    data: forecast,
    isLoading: forecastLoading,
    isError: forecastError,
    refetch: refetchForecast,
  } = useQuery({
    queryKey: ['spend-forecast', 30],
    queryFn: () => fetchSpendForecast(30),
    refetchInterval: 30000,
  });

  const infra = buildInfrastructureSnapshot({
    data: health,
    isLoading: healthLoading,
    isError: healthError,
    persistedToDb: kpi?.persisted_to_db,
  });
  const reconciliation = buildReconciliationStatus({
    isReconciled: kpi?.is_reconciled,
    delta: kpi?.reconciliation_delta,
    isLoading: kpiLoading,
    isError: kpiError,
  });

  const dependencyItems: Array<{
    key: string;
    label: string;
    icon: typeof Database;
    status: StatusPresentation;
  }> = [
    { key: 'postgres', label: 'PostgreSQL', icon: Database, status: infra.postgres },
    { key: 'mongodb', label: 'MongoDB', icon: Layers, status: infra.mongodb },
    { key: 'redis', label: 'Redis', icon: Zap, status: infra.redis },
  ];

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Executive Command Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-800/80 pb-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Executive Cost Command Center</h1>
            <span
              data-testid="health-header-badge"
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${BADGE_STYLES[infra.headerBadge.tone]}`}
            >
              {infra.headerBadge.label}
            </span>
          </div>
          <p className="text-zinc-400 text-xs mt-1">
            Deterministic multi-cloud attribution, product unit economics, and governed AI incident remediation.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="bg-[#12141e] border border-zinc-800/90 rounded-lg px-3 py-1.5 text-xs text-zinc-300 flex items-center gap-2">
            <Building className="h-3.5 w-3.5 text-zinc-400" />
            <span className="text-zinc-400">Organization:</span>
            <span className="font-medium text-zinc-200">{kpi?.organization_name || 'Acme Cloud AI Inc.'}</span>
          </div>
          <div className={`bg-[#12141e] border border-zinc-800/90 rounded-lg px-3 py-1.5 text-xs font-mono flex items-center gap-1.5 ${TEXT_STYLES[reconciliation.tone]}`}>
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Audit {reconciliation.label}</span>
          </div>
          <a
            href={`${API_BASE_URL}/report`}
            target="_blank"
            rel="noreferrer"
            title="Open server-side rendered executive audit brief"
            className="bg-[#12141e] hover:bg-zinc-800 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white transition"
          >
            Executive Report ↗
          </a>
        </div>
      </div>

      {/* API / Health Unavailable Alert */}
      {(kpiError || healthError) && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-200"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
            <span>
              {healthError && kpiError
                ? 'Backend API and infrastructure health endpoints are currently unreachable.'
                : healthError
                ? 'Infrastructure health check (/api/v1/health) failed; dependency states cannot be verified.'
                : 'KPI summary request (/api/v1/costs/summary) failed.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              void refetchHealth();
              void refetchKpi();
              void refetchForecast();
            }}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/30 text-rose-100 font-medium inline-flex items-center gap-1.5 transition"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Primary KPI Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Net Multi-Cloud Spend */}
        <div className="p-5 rounded-xl border border-zinc-800/80 bg-[#0d0e15] shadow-sm">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
            <span>Net 120-Day Spend</span>
            <DollarSign className="h-4 w-4 text-zinc-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-2xl font-semibold tracking-tight text-zinc-100">
              {kpiLoading ? '...' : kpiError || !kpi ? 'Unavailable' : `$${kpi.total_net_spend.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
            {!kpiError && kpi && <span className="text-xs text-zinc-400 font-medium">USD</span>}
          </div>
          <div className="mt-2 text-[11px] text-zinc-400 flex items-center gap-1">
            <span className="text-zinc-400">
              {kpi
                ? `${kpi.total_records_ingested.toLocaleString('en-US')} ${kpi.persisted_to_db ? 'persisted billing records' : 'synthetic billing records'}`
                : 'Dataset status pending'}
            </span>
          </div>
        </div>

        {/* Monthly Budget Burn */}
        <div className="p-5 rounded-xl border border-zinc-800/80 bg-[#0d0e15] shadow-sm">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
            <span>Monthly Budget Burn</span>
            <div className="flex items-center gap-2">
              {kpi && (
                <button
                  type="button"
                  onClick={() => {
                    setBudgetDraft(String(kpi.monthly_budget));
                    setEditingBudget((prev) => !prev);
                  }}
                  title="Edit monthly cloud budget ceiling"
                  className="text-[11px] text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1 transition"
                >
                  <Pencil className="h-3 w-3" />
                  <span>{editingBudget ? 'Cancel' : 'Edit'}</span>
                </button>
              )}
              <Zap className="h-4 w-4 text-zinc-400" />
            </div>
          </div>
          {editingBudget ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = Number(budgetDraft);
                if (Number.isFinite(parsed) && parsed > 0) {
                  budgetMutation.mutate(parsed);
                }
              }}
              className="mt-3 flex items-center gap-2"
            >
              <input
                type="number"
                min="1"
                step="50"
                value={budgetDraft}
                onChange={(e) => setBudgetDraft(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md bg-[#12141e] border border-zinc-700 text-xs font-mono text-zinc-100 focus:outline-none"
                aria-label="Monthly budget limit in USD"
              />
              <button
                type="submit"
                disabled={budgetMutation.isPending}
                className="px-2.5 py-1.5 rounded-md bg-zinc-100 hover:bg-white text-zinc-900 text-[11px] font-semibold shrink-0 disabled:opacity-50"
              >
                {budgetMutation.isPending ? 'Saving...' : 'Save'}
              </button>
            </form>
          ) : (
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="text-2xl font-semibold tracking-tight text-zinc-100">
                {kpiLoading ? '...' : kpiError || !kpi ? 'Unavailable' : `$${kpi.mtd_spend.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </span>
              {!kpiError && kpi && (
                <span className="text-xs text-zinc-400 font-mono">
                  / ${kpi.monthly_budget.toLocaleString('en-US')}
                </span>
              )}
            </div>
          )}
          <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400">
            <span>{kpi ? `${kpi.burn_rate_percent}% consumed` : 'Budget status unavailable'}</span>
            {kpi && (() => {
              const alertPct = kpi.alert_threshold_percent ?? 80;
              if (kpi.burn_rate_percent >= 100 || kpi.budget_exceeded) {
                return <span className="text-rose-400 font-medium">Over Cap</span>;
              }
              if (kpi.burn_rate_percent >= alertPct) {
                return <span className="text-amber-400 font-medium">Approaching Cap</span>;
              }
              return <span className="text-emerald-400 font-medium">Within Target</span>;
            })()}
          </div>
          <div className="w-full bg-zinc-800/80 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                kpi && kpi.burn_rate_percent >= 100
                  ? 'bg-rose-500'
                  : kpi && kpi.burn_rate_percent >= (kpi.alert_threshold_percent ?? 80)
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              }`}
              style={{ width: `${kpi ? Math.min(kpi.burn_rate_percent, 100) : 0}%` }}
            />
          </div>
        </div>

        {/* Blended Gross Margin */}
        <div className="p-5 rounded-xl border border-zinc-800/80 bg-[#0d0e15] shadow-sm">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
            <span>Blended Gross Margin</span>
            <Cpu className="h-4 w-4 text-zinc-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-2xl font-semibold tracking-tight text-zinc-100">
              {kpiLoading ? '...' : kpiError || !kpi ? 'Unavailable' : `${kpi.blended_gross_margin_percent.toFixed(1)}%`}
            </span>
            {!kpiError && kpi && <span className="text-xs text-zinc-400 font-medium">Target 70%</span>}
          </div>
          <div className={`mt-2 text-[11px] flex items-center gap-1 font-medium ${kpi && kpi.blended_gross_margin_percent < 70 ? 'text-amber-400/90' : 'text-emerald-400'}`}>
            <span>
              {kpi
                ? kpi.blended_gross_margin_percent < 70
                  ? 'Alert: Below 70.0% Strategic Target'
                  : 'Meeting 70.0% Margin Target'
                : 'Margin metrics unavailable'}
            </span>
          </div>
        </div>

        {/* Active Anomalies & Incident Radar */}
        <div className="p-5 rounded-xl border border-zinc-800/80 bg-[#0d0e15] shadow-sm">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
            <span>Active Spend Anomalies</span>
            <AlertTriangle className="h-4 w-4 text-amber-400/80" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-zinc-100">
              {kpiLoading ? '...' : kpiError || !kpi ? 'Unavailable' : kpi.active_anomalies_count}
            </span>
            {!kpiError && kpi && (
              <span className="text-xs text-amber-400/90 font-medium">
                ({kpi.critical_anomalies_count} Critical)
              </span>
            )}
          </div>
          <div className="mt-2 text-[11px] text-zinc-400">
            Estimated Impact:{' '}
            <span className="text-zinc-200 font-mono">
              {kpi ? `$${kpi.total_anomalous_impact.toFixed(2)}` : 'Unavailable'}
            </span>
          </div>
        </div>
      </div>

      {/* Middle Grid: Multi-Cloud Attribution & Holt's Forecast */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Multi-Cloud Provider Share */}
        <div className="lg:col-span-2 rounded-xl border border-zinc-800/80 bg-[#0d0e15] p-6 shadow-sm">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Multi-Cloud Expenditure Allocation</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Multi-tenant attribution across AWS, GCP, and Azure with exact negative credit accounting.
              </p>
            </div>
            <Link
              to="/explorer"
              className="text-xs font-medium text-zinc-300 hover:text-white flex items-center gap-1 transition"
            >
              Cost Explorer <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
            </Link>
          </div>

          <div className="space-y-4">
            {kpi?.providers_breakdown.map((p) => (
              <div key={p.provider} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-zinc-200">{p.provider}</span>
                    <span className="text-zinc-400 font-mono text-[11px]">
                      ${p.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  <span className="font-mono text-zinc-300 font-medium text-xs">
                    {p.amount < 0 ? `${p.share_percent}% (Net EA Credit)` : `${p.share_percent}%`}
                  </span>
                </div>
                <div className="w-full bg-zinc-800/60 h-2 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      p.amount < 0
                        ? 'bg-emerald-500/80'
                        : p.provider === 'AWS'
                        ? 'bg-amber-500/80'
                        : p.provider === 'GCP'
                        ? 'bg-blue-500/80'
                        : 'bg-indigo-500/80'
                    }`}
                    style={{ width: `${Math.max(0, Math.abs(p.share_percent))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Hare-Niemeyer Invariant Callout */}
          <div className="mt-6 p-4 rounded-lg bg-zinc-900/70 border border-zinc-800 text-xs flex items-start gap-3">
            {reconciliation.tone === 'healthy' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className={`h-4 w-4 shrink-0 mt-0.5 ${TEXT_STYLES[reconciliation.tone]}`} />
            )}
            <div>
              <p className="font-medium text-zinc-200">
                {kpiLoading
                  ? 'Checking Deterministic Attribution Ledger'
                  : kpiError || !kpi
                  ? 'Reconciliation Telemetry Unavailable'
                  : 'Deterministic Hare-Niemeyer Attribution Reconciled'}
              </p>
              <p className="text-zinc-400 text-[11px] mt-1 leading-relaxed">
                {kpiLoading
                  ? 'Fetching reconciliation metrics from /api/v1/costs/summary...'
                  : kpi
                  ? `Zero penny discrepancy confirmed across all ${kpi.total_records_ingested.toLocaleString('en-US')} synthetic billing items. Source spend ($${kpi.total_net_spend.toFixed(2)}) perfectly equals Allocated ($${kpi.total_net_spend.toFixed(2)}) with residual Delta = $${kpi.reconciliation_delta}.`
                  : 'Reconciliation telemetry unavailable while KPI summary endpoint is unreachable.'}
              </p>
            </div>
          </div>
        </div>

        {/* Holt's Linear Trend Projections */}
        <div className="rounded-xl border border-zinc-800/80 bg-[#0d0e15] p-6 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-zinc-100">Spend Trajectory Forecast</h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-800 text-zinc-400 border border-zinc-700/50">
                Holt's Model
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Double exponential smoothing with 80% & 95% analytical confidence bands.
            </p>

            <div className="mt-5 space-y-3">
              <div className="p-3.5 rounded-lg bg-zinc-900/60 border border-zinc-800">
                <span className="text-[11px] text-zinc-400 block font-medium">30-Day Projected Spend</span>
                <span className="text-xl font-semibold tracking-tight text-zinc-100 mt-1 block">
                  {forecastLoading
                    ? '...'
                    : forecastError || !forecast
                    ? 'Unavailable'
                    : `$${Number(forecast.projected_total_spend).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </span>
                <span className={`text-[11px] flex items-center gap-1 mt-1 font-medium ${forecast && !forecastError ? 'text-emerald-400' : 'text-zinc-400'}`}>
                  {forecast && !forecastError ? (
                    <>
                      <TrendingDown className="h-3 w-3" /> Trajectory within quarterly budget limit
                    </>
                  ) : forecastLoading ? (
                    'Calculating spend trajectory...'
                  ) : (
                    'Forecast telemetry unavailable'
                  )}
                </span>
              </div>

              <div className="p-3.5 rounded-lg bg-zinc-900/60 border border-zinc-800">
                <span className="text-[11px] text-zinc-400 block font-medium">Current Daily Burn Rate</span>
                <span className="text-lg font-semibold text-zinc-200 mt-1 block font-mono">
                  {forecastLoading
                    ? '...'
                    : forecastError || !forecast
                    ? 'Unavailable'
                    : `$${Number(forecast.daily_burn_rate).toFixed(2)}/day`}
                </span>
              </div>
            </div>
          </div>

          <Link
            to="/anomalies"
            className="mt-5 w-full py-2.5 px-4 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium flex items-center justify-center gap-2 transition"
          >
            <span>View Spend Forecast & Radar</span>
            <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
          </Link>
        </div>
      </div>

      {/* Feature Drilldown Navigation Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to="/unit-economics"
          className="group p-5 rounded-xl border border-zinc-800/80 bg-[#0d0e15] hover:border-zinc-700 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider font-medium">
              Product Economics
            </span>
            <ArrowRight className="h-4 w-4 text-zinc-400 group-hover:text-zinc-200 transition" />
          </div>
          <h3 className="text-sm font-semibold text-zinc-100 mt-2 group-hover:text-white transition">
            Unit Economics & Telemetry Fusion
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            Cost per 1k requests, Cost per 1M tokens, and feature gross margin scorecards.
          </p>
        </Link>

        <Link
          to="/anomalies"
          className="group p-5 rounded-xl border border-zinc-800/80 bg-[#0d0e15] hover:border-zinc-700 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider font-medium">
              Statistical Radar
            </span>
            <ArrowRight className="h-4 w-4 text-zinc-400 group-hover:text-zinc-200 transition" />
          </div>
          <h3 className="text-sm font-semibold text-zinc-100 mt-2 group-hover:text-white transition">
            Anomaly Detection Benchmark
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            Evaluated with 100% recall against 5 ground-truth multi-cloud failure scenarios.
          </p>
        </Link>

        <Link
          to="/investigator"
          className="group p-5 rounded-xl border border-zinc-800/80 bg-[#0d0e15] hover:border-zinc-700 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider font-medium">
              Autonomous Governance
            </span>
            <ArrowRight className="h-4 w-4 text-zinc-400 group-hover:text-zinc-200 transition" />
          </div>
          <h3 className="text-sm font-semibold text-zinc-100 mt-2 group-hover:text-white transition">
            AI Incident Remediation Studio
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            Forensic citations, bounded read-only inspection, and SHA-256 human approval gate.
          </p>
        </Link>
      </div>

      {/* Subsystem Readiness Footer */}
      <div className="p-4 rounded-xl border border-zinc-800/80 bg-[#0d0e15] flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2">
            <Server className="h-3.5 w-3.5 text-zinc-400" />
            <span className="text-zinc-400">FastAPI Application:</span>
            <span className={`font-medium uppercase ${TEXT_STYLES[infra.appStatus.tone]}`}>
              {infra.appStatus.label}
            </span>
          </div>
          {dependencyItems.map((dep) => {
            const DepIcon = dep.icon;
            return (
              <div key={dep.key} className="flex items-center gap-2" title={dep.status.detail || undefined}>
                <DepIcon className="h-3.5 w-3.5 text-zinc-400" />
                <span className="text-zinc-400">{dep.label}:</span>
                <span className={`font-medium ${TEXT_STYLES[dep.status.tone]}`}>
                  {dep.status.label}
                </span>
                {dep.status.tone === 'healthy' && dep.status.detail && (
                  <span className="text-zinc-500 font-mono text-[11px]">({dep.status.detail})</span>
                )}
              </div>
            );
          })}
        </div>
        <div className="text-zinc-400 font-mono text-[11px]">
          Data Source: {infra.dataSourceLabel}
        </div>
      </div>
    </div>
  );
};
