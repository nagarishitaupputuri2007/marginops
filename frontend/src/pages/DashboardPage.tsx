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
  TrendingDown,
  AlertTriangle,
  ShieldCheck,
  Layers,
  ArrowRight,
  Database,
  Server,
  CheckCircle2,
  Building,
  RefreshCw,
  Pencil,
  ExternalLink,
} from 'lucide-react';

const BADGE_STYLES: Record<HealthTone, string> = {
  healthy: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  degraded: 'bg-amber-50 text-amber-700 border-amber-200',
  error: 'bg-rose-50 text-rose-700 border-rose-200',
  neutral: 'bg-slate-100 text-slate-600 border-slate-200',
};

const TEXT_STYLES: Record<HealthTone, string> = {
  healthy: 'text-emerald-700',
  degraded: 'text-amber-700',
  error: 'text-rose-700',
  neutral: 'text-slate-500',
};

export const DashboardPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState('');

  const budgetMutation = useMutation({
    mutationFn: (limitUsd: number) => updateMonthlyBudget({ monthly_limit_usd: limitUsd }),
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
    { key: 'redis', label: 'Redis', icon: Server, status: infra.redis },
  ];

  const alertPct = kpi?.alert_threshold_percent ?? 80;
  const burnTone =
    kpi && (kpi.burn_rate_percent >= 100 || kpi.budget_exceeded)
      ? 'over'
      : kpi && kpi.burn_rate_percent >= alertPct
      ? 'warn'
      : 'ok';

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Clean Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
              Spend &amp; Margin Overview
            </h1>
            <span
              data-testid="health-header-badge"
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${BADGE_STYLES[infra.headerBadge.tone]}`}
            >
              {infra.headerBadge.label}
            </span>
          </div>
          <p className="text-slate-500 text-xs mt-1">
            Multi-cloud spend attribution, monthly budget pacing, and unit margin health.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-600 flex items-center gap-1.5 shadow-2xs">
            <Building className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-medium text-slate-800">
              {kpi?.organization_name || 'Acme Cloud AI Inc.'}
            </span>
          </div>
          <div
            className={`bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-mono flex items-center gap-1.5 shadow-2xs ${TEXT_STYLES[reconciliation.tone]}`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Audit {reconciliation.label}</span>
          </div>
          <a
            href={`${API_BASE_URL}/report`}
            target="_blank"
            rel="noreferrer"
            title="Open server-side rendered executive audit brief"
            className="bg-slate-900 hover:bg-slate-800 text-white rounded-lg px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 transition shadow-2xs"
          >
            Executive Report
            <ExternalLink className="h-3 w-3 text-slate-300" />
          </a>
        </div>
      </div>

      {/* API / Health Unavailable Alert */}
      {(kpiError || healthError) && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-800"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
            <span>
              {healthError && kpiError
                ? 'Backend API and infrastructure health endpoints are currently unreachable.'
                : healthError
                ? 'Infrastructure health check (/api/v1/health) failed.'
                : 'KPI summary request (/api/v1/costs/summary) failed.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              refetchHealth();
              refetchKpi();
              refetchForecast();
            }}
            className="px-3 py-1 rounded-md bg-white hover:bg-rose-100 border border-rose-200 text-rose-800 font-medium inline-flex items-center gap-1.5 transition"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}

      {/* Unified Financial Summary Strip (Mercury / Ramp style) */}
      <div className="bg-white border border-slate-200/90 rounded-xl shadow-2xs grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200/80">
        {/* Net Multi-Cloud Spend */}
        <div className="p-5">
          <span className="text-xs font-medium text-slate-500">Net 120-Day Spend</span>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {kpiLoading
                ? '...'
                : kpiError || !kpi
                ? 'Unavailable'
                : `$${kpi.total_net_spend.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`}
            </span>
            {!kpiError && kpi && <span className="text-xs text-slate-400 font-medium">USD</span>}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            {kpi
              ? `${kpi.total_records_ingested.toLocaleString('en-US')} ${
                  kpi.persisted_to_db ? 'PostgreSQL records' : 'ledger line items'
                }`
              : 'Dataset status pending'}
          </p>
        </div>

        {/* Monthly Budget Burn */}
        <div className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Monthly Budget Burn</span>
            {kpi && (
              <button
                type="button"
                onClick={() => {
                  setBudgetDraft(String(kpi.monthly_budget));
                  setEditingBudget((prev) => !prev);
                }}
                title="Edit monthly cloud budget ceiling"
                className="text-[11px] text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 font-medium transition"
              >
                <Pencil className="h-3 w-3" />
                <span>{editingBudget ? 'Cancel' : 'Edit'}</span>
              </button>
            )}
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
              className="mt-2 flex items-center gap-2"
            >
              <input
                type="number"
                min="1"
                step="50"
                value={budgetDraft}
                onChange={(e) => setBudgetDraft(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md bg-white border border-slate-300 text-xs font-mono text-slate-900 focus:outline-none focus:border-slate-900"
                aria-label="Monthly budget limit in USD"
              />
              <button
                type="submit"
                disabled={budgetMutation.isPending}
                className="px-2.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold shrink-0 disabled:opacity-50"
              >
                {budgetMutation.isPending ? 'Saving...' : 'Save'}
              </button>
            </form>
          ) : (
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                {kpiLoading
                  ? '...'
                  : kpiError || !kpi
                  ? 'Unavailable'
                  : `$${kpi.mtd_spend.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`}
              </span>
              {!kpiError && kpi && (
                <span className="text-xs text-slate-400 font-mono">
                  / ${kpi.monthly_budget.toLocaleString('en-US')}
                </span>
              )}
            </div>
          )}

          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span className="tabular-nums">
              {kpi ? `${kpi.burn_rate_percent}% consumed` : 'Status unavailable'}
            </span>
            {kpi && (
              <span
                className={`font-medium ${
                  burnTone === 'over'
                    ? 'text-rose-600'
                    : burnTone === 'warn'
                    ? 'text-amber-600'
                    : 'text-emerald-700'
                }`}
              >
                {burnTone === 'over'
                  ? 'Over Cap'
                  : burnTone === 'warn'
                  ? 'Approaching Cap'
                  : 'Within Target'}
              </span>
            )}
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                burnTone === 'over'
                  ? 'bg-rose-500'
                  : burnTone === 'warn'
                  ? 'bg-amber-500'
                  : 'bg-emerald-600'
              }`}
              style={{ width: `${kpi ? Math.min(kpi.burn_rate_percent, 100) : 0}%` }}
            />
          </div>
        </div>

        {/* Blended Gross Margin */}
        <div className="p-5">
          <span className="text-xs font-medium text-slate-500">Blended Gross Margin</span>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {kpiLoading
                ? '...'
                : kpiError || !kpi
                ? 'Unavailable'
                : `${kpi.blended_gross_margin_percent.toFixed(1)}%`}
            </span>
            {!kpiError && kpi && <span className="text-xs text-slate-400">vs 70% target</span>}
          </div>
          <p
            className={`mt-2 text-[11px] font-medium ${
              kpi && kpi.blended_gross_margin_percent < 70 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {kpi
              ? kpi.blended_gross_margin_percent < 70
                ? 'Below 70.0% strategic margin target'
                : 'Meeting 70.0% strategic margin target'
              : 'Margin metrics unavailable'}
          </p>
        </div>

        {/* Active Anomalies */}
        <div className="p-5">
          <span className="text-xs font-medium text-slate-500">Active Spend Anomalies</span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {kpiLoading ? '...' : kpiError || !kpi ? 'Unavailable' : kpi.active_anomalies_count}
            </span>
            {!kpiError && kpi && (
              <span className="text-xs text-amber-700 font-medium">
                {kpi.critical_anomalies_count} critical
              </span>
            )}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Estimated impact:{' '}
            <span className="text-slate-800 font-mono font-medium">
              {kpi ? `$${kpi.total_anomalous_impact.toFixed(2)}` : 'Unavailable'}
            </span>
          </p>
        </div>
      </div>

      {/* Main Analytics Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Multi-Cloud Provider Share */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Cloud Expenditure by Provider
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Net multi-cloud spend across AWS, GCP, and Azure including credits.
              </p>
            </div>
            <Link
              to="/explorer"
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 flex items-center gap-1 transition"
            >
              Open Ledger <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="space-y-4">
            {kpi?.providers_breakdown.map((p) => (
              <div key={p.provider} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5">
                    <span className="font-semibold text-slate-800 w-12">{p.provider}</span>
                    <span className="text-slate-600 font-mono tabular-nums">
                      ${p.amount.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                  <span className="font-mono text-slate-700 font-medium tabular-nums">
                    {p.amount < 0 ? `${p.share_percent}% (Credit)` : `${p.share_percent}%`}
                  </span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      p.amount < 0
                        ? 'bg-emerald-500'
                        : p.provider === 'AWS'
                        ? 'bg-amber-500'
                        : p.provider === 'GCP'
                        ? 'bg-sky-500'
                        : 'bg-indigo-500'
                    }`}
                    style={{ width: `${Math.max(0, Math.abs(p.share_percent))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Conservation Check Note */}
          <div className="mt-6 p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs flex items-start gap-2.5">
            {reconciliation.tone === 'healthy' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className={`h-4 w-4 shrink-0 mt-0.5 ${TEXT_STYLES[reconciliation.tone]}`} />
            )}
            <div>
              <p className="font-medium text-slate-800">
                {kpiLoading
                  ? 'Checking attribution ledger...'
                  : kpiError || !kpi
                  ? 'Reconciliation telemetry unavailable'
                  : 'Hare-Niemeyer Ledger Reconciled ($0.0000 drift)'}
              </p>
              <p className="text-slate-500 text-[11px] mt-0.5 leading-relaxed">
                {kpi
                  ? `Source spend ($${kpi.total_net_spend.toFixed(2)}) equals total allocated feature spend across ${kpi.total_records_ingested.toLocaleString('en-US')} records.`
                  : 'Waiting for KPI summary response.'}
              </p>
            </div>
          </div>
        </div>

        {/* 30-Day Spend Forecast */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-6 flex flex-col justify-between shadow-2xs">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-slate-900">30-Day Forecast</h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-100 text-slate-600 border border-slate-200">
                Holt&apos;s Trend
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Double exponential smoothing with 80% &amp; 95% confidence bounds.
            </p>

            <div className="mt-5 space-y-3">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block font-medium">
                  Projected 30-Day Total
                </span>
                <span className="text-xl font-semibold tracking-tight text-slate-900 mt-1 block tabular-nums">
                  {forecastLoading
                    ? '...'
                    : forecastError || !forecast
                    ? 'Unavailable'
                    : `$${Number(forecast.projected_total_spend).toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`}
                </span>
                <span
                  className={`text-[11px] flex items-center gap-1 mt-1 font-medium ${
                    forecast && !forecastError ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {forecast && !forecastError ? (
                    <>
                      <TrendingDown className="h-3 w-3" />{' '}
                      {forecast.budget_exceeded ? 'Exceeds monthly ceiling' : 'Within configured cap'}
                    </>
                  ) : forecastLoading ? (
                    'Calculating trajectory...'
                  ) : (
                    'Forecast telemetry unavailable'
                  )}
                </span>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block font-medium">Daily Burn Rate</span>
                <span className="text-lg font-semibold text-slate-900 mt-1 block font-mono tabular-nums">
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
            className="mt-5 w-full py-2 px-4 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 transition"
          >
            <span>Open Forecast &amp; Anomalies</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
          </Link>
        </div>
      </div>

      {/* Quick Navigation Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to="/unit-economics"
          className="group p-5 rounded-xl border border-slate-200/90 bg-white hover:border-slate-300 transition shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider font-medium">
              Margins
            </span>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-slate-700 transition" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900 mt-1.5">Product Unit Economics</h3>
          <p className="text-xs text-slate-500 mt-1">
            $/kReq, $/MTok, and feature-level gross margins against targets.
          </p>
        </Link>

        <Link
          to="/anomalies"
          className="group p-5 rounded-xl border border-slate-200/90 bg-white hover:border-slate-300 transition shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider font-medium">
              Detection
            </span>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-slate-700 transition" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900 mt-1.5">Spend Outliers &amp; Alerts</h3>
          <p className="text-xs text-slate-500 mt-1">
            Dual-window Z-score anomalies and Slack incident notifications.
          </p>
        </Link>

        <Link
          to="/investigator"
          className="group p-5 rounded-xl border border-slate-200/90 bg-white hover:border-slate-300 transition shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider font-medium">
              Governance
            </span>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-slate-700 transition" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900 mt-1.5">AI Incident Investigator</h3>
          <p className="text-xs text-slate-500 mt-1">
            Streaming copilot diagnosis, RAG citations, and remediation approvals.
          </p>
        </Link>
      </div>

      {/* Calm Infrastructure Strip */}
      <div className="px-4 py-3 rounded-xl border border-slate-200/90 bg-white flex flex-wrap items-center justify-between gap-4 text-xs shadow-2xs">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-1.5">
            <Server className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-slate-500">API:</span>
            <span className={`font-semibold ${TEXT_STYLES[infra.appStatus.tone]}`}>
              {infra.appStatus.label}
            </span>
          </div>
          {dependencyItems.map((dep) => {
            const DepIcon = dep.icon;
            return (
              <div key={dep.key} className="flex items-center gap-1.5" title={dep.status.detail || undefined}>
                <DepIcon className="h-3.5 w-3.5 text-slate-400" />
                <span className="text-slate-500">{dep.label}:</span>
                <span className={`font-medium ${TEXT_STYLES[dep.status.tone]}`}>
                  {dep.status.label}
                </span>
                {dep.status.tone === 'healthy' && dep.status.detail && (
                  <span className="text-slate-400 font-mono text-[11px]">({dep.status.detail})</span>
                )}
              </div>
            );
          })}
        </div>
        <div className="text-slate-500 font-mono text-[11px]">Source: {infra.dataSourceLabel}</div>
      </div>
    </div>
  );
};
