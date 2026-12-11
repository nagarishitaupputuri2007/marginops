import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  API_BASE_URL,
  fetchAnomalies,
  fetchCostExplorer,
  fetchHealth,
  fetchKpiSummary,
  fetchSpendForecast,
  fetchUnitEconomics,
  updateMonthlyBudget,
} from '@/services/api';
import {
  buildInfrastructureSnapshot,
  type HealthTone,
} from '@/utils/healthStatus';
import { SpendTrendChart } from '@/components/charts/SpendTrendChart';
import {
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Pencil,
  RefreshCw,
  TrendingDown,
} from 'lucide-react';

const BADGE_STYLES: Record<HealthTone, string> = {
  healthy: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  degraded: 'bg-slate-100 text-slate-600 border-slate-200',
  error: 'bg-rose-50 text-rose-700 border-rose-200',
  neutral: 'bg-slate-100 text-slate-500 border-slate-200',
};

export const DashboardPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [rangeDays, setRangeDays] = useState<30 | 60 | 120>(60);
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

  const { data: explorer } = useQuery({
    queryKey: ['overview-daily-series'],
    queryFn: () => fetchCostExplorer({ page: 1, limit: 1 }),
  });

  const { data: unitEcon } = useQuery({
    queryKey: ['unit-economics-report'],
    queryFn: fetchUnitEconomics,
  });

  const { data: anomalies } = useQuery({
    queryKey: ['anomalies-active'],
    queryFn: fetchAnomalies,
  });

  const infra = buildInfrastructureSnapshot({
    data: health,
    isLoading: healthLoading,
    isError: healthError,
    persistedToDb: kpi?.persisted_to_db,
  });

  const chartSeries = useMemo(() => {
    const raw = explorer?.daily_time_series || [];
    return raw.slice(-rangeDays);
  }, [explorer, rangeDays]);

  const alertPct = kpi?.alert_threshold_percent ?? 80;
  const burnTone =
    kpi && (kpi.burn_rate_percent >= 100 || kpi.budget_exceeded)
      ? 'over'
      : kpi && kpi.burn_rate_percent >= alertPct
      ? 'warn'
      : 'ok';

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Executive Workspace Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
              Financial Overview
            </h1>
            <span
              data-testid="health-header-badge"
              className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${BADGE_STYLES[infra.headerBadge.tone]}`}
            >
              {infra.headerBadge.tone === 'healthy' ? 'Live Sync' : infra.headerBadge.label}
            </span>
          </div>
          <p className="text-slate-500 text-xs mt-1">
            {kpi?.organization_name || 'Acme Cloud AI Inc.'} · Cloud expenditure, gross margin health, and active spend risks
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/explorer"
            className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 transition shadow-2xs"
          >
            Explore Ledger
          </Link>
          <a
            href={`${API_BASE_URL}/report`}
            target="_blank"
            rel="noreferrer"
            title="Open printable audit brief"
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 transition shadow-2xs"
          >
            Executive Report
            <ExternalLink className="h-3 w-3 text-slate-300" />
          </a>
        </div>
      </div>

      {/* API Error Banner */}
      {(kpiError || healthError) && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-800"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
            <span>Unable to refresh live workspace metrics right now.</span>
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
            <RefreshCw className="h-3 w-3" /> Retry
          </button>
        </div>
      )}

      {/* Unified 4-KPI Ledger Strip */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-2xs grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200/80">
        <div className="p-5">
          <span className="text-xs font-medium text-slate-500">Total Cloud Spend</span>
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
            {!kpiError && kpi && <span className="text-xs text-slate-400">120d</span>}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            {kpi ? `${kpi.total_records_ingested.toLocaleString('en-US')} reconciled items` : 'Pending'}
          </p>
        </div>

        {/* Monthly Budget Burn */}
        <div className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Monthly Budget</span>
            {kpi && (
              <button
                type="button"
                onClick={() => {
                  setBudgetDraft(String(kpi.monthly_budget));
                  setEditingBudget((prev) => !prev);
                }}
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
                {budgetMutation.isPending ? '...' : 'Save'}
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
            <span className="tabular-nums">{kpi ? `${kpi.burn_rate_percent}% used` : '—'}</span>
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
                  ? 'Near Limit'
                  : 'On Track'}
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
                  : 'bg-teal-700'
              }`}
              style={{ width: `${kpi ? Math.min(kpi.burn_rate_percent, 100) : 0}%` }}
            />
          </div>
        </div>

        {/* Blended Margin */}
        <div className="p-5">
          <span className="text-xs font-medium text-slate-500">Product Gross Margin</span>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {kpiLoading
                ? '...'
                : kpiError || !kpi
                ? 'Unavailable'
                : `${kpi.blended_gross_margin_percent.toFixed(1)}%`}
            </span>
            {!kpiError && kpi && <span className="text-xs text-slate-400">target 70%</span>}
          </div>
          <p
            className={`mt-2 text-[11px] font-medium ${
              kpi && kpi.blended_gross_margin_percent < 70 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {kpi
              ? kpi.blended_gross_margin_percent < 70
                ? 'Needs margin review'
                : 'Healthy across portfolio'
              : 'Unavailable'}
          </p>
        </div>

        {/* Active Alerts */}
        <div className="p-5">
          <span className="text-xs font-medium text-slate-500">Open Cost Alerts</span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {kpiLoading ? '...' : kpiError || !kpi ? 'Unavailable' : kpi.active_anomalies_count}
            </span>
            {!kpiError && kpi && (
              <span className="text-xs text-amber-700 font-medium">
                {kpi.critical_anomalies_count} high priority
              </span>
            )}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Estimated exposure:{' '}
            <span className="text-slate-900 font-mono font-semibold">
              {kpi ? `$${kpi.total_anomalous_impact.toFixed(2)}` : '—'}
            </span>
          </p>
        </div>
      </div>

      {/* Primary Visualization Bento */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Interactive Daily Spend Area Chart */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Daily Cloud Spend Trend</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hover over any day to inspect AWS, GCP, and Azure spend distribution.
              </p>
            </div>
            <div className="flex gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200/70 text-[11px]">
              {([30, 60, 120] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRangeDays(days)}
                  className={`px-2.5 py-1 rounded-md font-medium transition ${
                    rangeDays === days
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {days === 120 ? 'All 120d' : `${days}d`}
                </button>
              ))}
            </div>
          </div>

          <SpendTrendChart data={chartSeries} height={225} />
        </div>

        {/* Provider Split + Next 30d Projection */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 flex flex-col justify-between shadow-2xs space-y-5">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900">Spend by Provider</h2>
              <Link
                to="/explorer"
                className="text-xs font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1"
              >
                Details <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="space-y-3.5">
              {kpi?.providers_breakdown.map((p) => (
                <div key={p.provider} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{p.provider}</span>
                    <span className="font-mono text-slate-700 tabular-nums">
                      ${p.amount.toLocaleString('en-US', {
                        minimumFractionDigits: 0,
                        maximumFractionDigits: 0,
                      })}{' '}
                      <span className="text-slate-400">({p.share_percent}%)</span>
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        p.amount < 0
                          ? 'bg-emerald-500'
                          : p.provider === 'AWS'
                          ? 'bg-amber-500'
                          : p.provider === 'GCP'
                          ? 'bg-sky-500'
                          : 'bg-indigo-500'
                      }`}
                      style={{ width: `${Math.max(2, Math.abs(p.share_percent))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Next 30d Projection</span>
              <span className="text-xs font-mono font-semibold text-slate-900 tabular-nums">
                {forecastLoading
                  ? '...'
                  : forecastError || !forecast
                  ? '—'
                  : `$${Number(forecast.projected_total_spend).toLocaleString('en-US', {
                      maximumFractionDigits: 0,
                    })}`}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 flex items-center gap-1">
                <TrendingDown className="h-3 w-3 text-teal-700" />
                {forecast?.budget_exceeded ? 'Above monthly cap' : 'Pacing under budget'}
              </span>
              <span className="font-mono text-slate-600">
                ${Number(forecast?.daily_burn_rate || 0).toFixed(0)}/day
              </span>
            </div>
            <Link
              to="/anomalies"
              className="mt-1 w-full py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
            >
              View Forecast Model <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
            </Link>
          </div>
        </div>
      </div>

      {/* Actionable Customer Tables: Margin Health + Priority Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Product Margin Health */}
        <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Product Margin Health</h2>
              <p className="text-xs text-slate-500 mt-0.5">Live COGS vs revenue margin per feature</p>
            </div>
            <Link
              to="/unit-economics"
              className="text-xs font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1"
            >
              Unit Economics <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {unitEcon?.margins?.slice(0, 5).map((m, idx) => {
              const actual =
                m.actual_gross_margin_percent !== undefined
                  ? Number(m.actual_gross_margin_percent)
                  : null;
              return (
                <div
                  key={m.product_feature_id || m.feature_id || idx}
                  className="px-5 py-3 flex items-center justify-between text-xs hover:bg-slate-50/70 transition"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{m.feature_name}</div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      COGS ${Number(m.cogs_cost ?? 0).toFixed(0)} · Rev ${Number(m.revenue ?? 0).toFixed(0)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-semibold text-slate-800 tabular-nums">
                      {actual !== null ? `${actual.toFixed(1)}%` : 'Internal'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        m.status === 'HEALTHY'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : m.status === 'WARNING'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : m.status === 'CRITICAL' || m.status === 'NEGATIVE'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {m.status === 'NO_REVENUE' ? 'OVERHEAD' : m.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Priority Alerts Queue */}
        <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Priority Spend Alerts</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Anomalies flagged for review or remediation
              </p>
            </div>
            <Link
              to="/investigator"
              className="text-xs font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1"
            >
              Review in AI Studio <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {anomalies?.anomalies?.slice(0, 5).map((a) => (
              <Link
                key={a.id}
                to="/investigator"
                className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70 transition block"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        a.severity === 'critical'
                          ? 'bg-rose-500'
                          : a.severity === 'high'
                          ? 'bg-amber-500'
                          : 'bg-slate-400'
                      }`}
                    />
                    <span className="font-semibold text-slate-900 truncate">{a.title}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono mt-0.5 pl-4">
                    {a.cloud_provider} · {a.service_id} · {a.detected_date}
                  </div>
                </div>
                <span className="font-mono font-semibold text-rose-700 shrink-0 tabular-nums">
                  +${Number(a.cost_impact).toFixed(2)}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
