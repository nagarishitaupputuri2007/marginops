import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchUnitEconomics } from '@/services/api';
import {
  AlertTriangle,
  CheckCircle2,
  XCircle,
  HelpCircle,
  ArrowRight,
  Zap,
} from 'lucide-react';

export const UnitEconomicsPage: React.FC = () => {
  const { data: unitEcon, isLoading, isError, error } = useQuery({
    queryKey: ['unit-economics-report'],
    queryFn: fetchUnitEconomics,
    refetchInterval: 15000,
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'HEALTHY':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border border-teal-200 dark:border-teal-800/60">
            <CheckCircle2 className="h-3 w-3" /> Healthy
          </span>
        );
      case 'WARNING':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/45 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60">
            <AlertTriangle className="h-3 w-3" /> Warning
          </span>
        );
      case 'CRITICAL':
      case 'NEGATIVE':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 dark:bg-rose-950/45 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60">
            <XCircle className="h-3 w-3" /> Critical
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800">
            <HelpCircle className="h-3 w-3" /> Overhead
          </span>
        );
    }
  };

  if (isError) {
    return (
      <div className="p-8 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/45 text-rose-900 dark:text-rose-200 max-w-xl mx-auto my-12 text-center space-y-3">
        <AlertTriangle className="h-8 w-8 text-rose-600 mx-auto" />
        <h2 className="text-base font-semibold">Failed to load Unit Economics</h2>
        <p className="text-xs text-rose-700 dark:text-rose-400">
          {(error as Error)?.message || 'Unable to reach unit economics endpoint.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">Unit Economics</h1>
          <p className="text-zinc-500 dark:text-zinc-400 text-xs mt-1">
            Feature gross margin profitability paired with API request and token efficiency.
          </p>
        </div>

        <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-2 flex items-center gap-4 text-xs shadow-2xs">
          <div>
            <div className="text-zinc-500 dark:text-zinc-400 text-[11px]">Portfolio Margin</div>
            <div className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 tabular-nums">
              {isLoading ? '...' : `${Number(unitEcon?.overall_gross_margin_percent ?? 0).toFixed(1)}%`}
            </div>
          </div>
          <div className="border-l border-zinc-200 dark:border-zinc-800 pl-4">
            <div className="text-zinc-500 dark:text-zinc-400 text-[11px]">Target</div>
            <div className="text-xs font-semibold text-teal-700 dark:text-teal-400 mt-0.5">70.0% min</div>
          </div>
        </div>
      </div>

      {/* Unified Summary Strip */}
      <div className="bg-white dark:bg-[#111114] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl shadow-2xs grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-zinc-200/80 dark:divide-zinc-800/80">
        <div className="p-5">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Attributed COGS</span>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 tabular-nums">
            ${Number(unitEcon?.total_attributed_cost ?? 0).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">Live attributed cloud spend</p>
        </div>

        <div className="p-5">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">SaaS Revenue</span>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-teal-700 dark:text-teal-400 tabular-nums">
            ${Number(unitEcon?.total_revenue ?? 0).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">Allocated contract value</p>
        </div>

        <div className="p-5">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">API Requests</span>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 font-mono tabular-nums">
            {(unitEcon?.total_requests ?? 0).toLocaleString()}
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">Tracked request throughput</p>
        </div>

        <div className="p-5">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">AI Token Volume</span>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 font-mono tabular-nums">
            {((unitEcon?.total_tokens ?? 0) / 1000000).toFixed(1)}M
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">Bedrock &amp; OpenAI combined</p>
        </div>
      </div>

      {/* Feature Gross Margin Scorecard with Visual Target Bars */}
      <div className="mo-card rounded-xl overflow-hidden shadow-2xs">
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Product Feature Gross Margins</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Actual margin vs target compliance across customer-facing and internal features.
            </p>
          </div>
          <Link
            to="/investigator"
            className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 flex items-center gap-1 transition"
          >
            Investigate Low Margins <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-zinc-700 dark:text-zinc-300">
            <thead className="bg-zinc-50 dark:bg-zinc-900/70 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 uppercase tracking-wider font-semibold text-[11px]">
              <tr>
                <th className="px-5 py-3">Feature</th>
                <th className="px-4 py-3 text-right">COGS</th>
                <th className="px-4 py-3 text-right">Revenue</th>
                <th className="px-4 py-3 text-right">Gross Profit</th>
                <th className="px-4 py-3 w-48">Margin vs Target</th>
                <th className="px-5 py-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 font-mono tabular-nums">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-zinc-500 dark:text-zinc-400 font-sans">
                    Calculating unit margins...
                  </td>
                </tr>
              ) : unitEcon?.margins?.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-zinc-500 dark:text-zinc-400 font-sans">
                    No product feature margins calculated yet.
                  </td>
                </tr>
              ) : (
                unitEcon?.margins?.map((m, idx) => {
                  const cogs = Number(m.cogs_cost ?? m.total_cost_usd ?? 0);
                  const rev = Number(m.revenue ?? m.total_revenue_usd ?? 0);
                  const gp = Number(m.gross_profit ?? m.gross_profit_usd ?? 0);
                  const targetMargin = Number(m.target_gross_margin_percent ?? 70);
                  const actualMargin =
                    m.actual_gross_margin_percent !== undefined
                      ? Number(m.actual_gross_margin_percent)
                      : undefined;

                  return (
                    <tr
                      key={m.product_feature_id || m.feature_id || idx}
                      className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/50 transition"
                    >
                      <td className="px-5 py-3.5 font-sans">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100">{m.feature_name}</div>
                        <span className="text-[10px] text-zinc-400 dark:text-zinc-500 uppercase">{m.tier}</span>
                      </td>
                      <td className="px-4 py-3.5 text-right text-zinc-700 dark:text-zinc-300">${cogs.toFixed(2)}</td>
                      <td className="px-4 py-3.5 text-right text-teal-700 dark:text-teal-400 font-semibold">
                        ${rev.toFixed(2)}
                      </td>
                      <td className="px-4 py-3.5 text-right text-zinc-900 dark:text-zinc-100 font-medium">
                        ${gp.toFixed(2)}
                      </td>
                      <td className="px-4 py-3.5">
                        {actualMargin !== undefined ? (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span
                                className={`font-semibold ${
                                  m.status === 'HEALTHY'
                                    ? 'text-teal-700 dark:text-teal-400'
                                    : m.status === 'WARNING'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-rose-700 dark:text-rose-400'
                                }`}
                              >
                                {actualMargin.toFixed(1)}%
                              </span>
                              <span className="text-zinc-400 dark:text-zinc-500">target {targetMargin.toFixed(0)}%</span>
                            </div>
                            <div className="relative h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800/80 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  m.status === 'HEALTHY'
                                    ? 'bg-teal-600'
                                    : m.status === 'WARNING'
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                                }`}
                                style={{ width: `${Math.max(0, Math.min(100, actualMargin))}%` }}
                              />
                              <div
                                className="absolute top-0 bottom-0 w-0.5 bg-zinc-900/60 dark:bg-zinc-100/75"
                                style={{ left: `${Math.min(100, targetMargin)}%` }}
                                title={`Target ${targetMargin}%`}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-zinc-400 dark:text-zinc-500">Internal Overhead</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-center font-sans">
                        {getStatusBadge(m.status)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Unit Cost Drivers */}
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-3 flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500" />
          Unit Cost Efficiency
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {unitEcon?.metrics?.map((m, idx) => {
            const costVal =
              m.cost_per_thousand !== undefined
                ? `$${Number(m.cost_per_thousand).toFixed(4)}`
                : m.cost_per_million !== undefined
                ? `$${Number(m.cost_per_million).toFixed(2)}`
                : `$${Number(m.unit_cost ?? 0).toFixed(4)}`;
            const totalCost = Number(m.total_allocated_cost ?? m.total_cost_usd ?? 0);
            const totalVol = Number(m.total_usage_units ?? m.total_volume ?? 0);

            return (
              <div
                key={m.id || idx}
                className="p-5 mo-card rounded-xl flex flex-col justify-between shadow-2xs"
              >
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {m.feature_name || 'Service Unit'}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] bg-zinc-100 dark:bg-zinc-800/80 font-mono text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800">
                      {m.metric_type}
                    </span>
                  </div>
                  <div className="mt-3">
                    <span className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 tabular-nums">
                      {costVal}
                    </span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 ml-1.5">
                      / {m.unit_name === '1k_requests' ? '1k reqs' : m.unit_name === '1m_tokens' ? '1M tokens' : m.unit_name}
                    </span>
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-zinc-800/70 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
                  <span>Cost: ${totalCost.toFixed(2)}</span>
                  <span>Volume: {totalVol.toLocaleString()}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
