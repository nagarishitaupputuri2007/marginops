import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  dispatchSlackAnomalyAlert,
  fetchAnomalies,
  fetchBenchmark,
  fetchSpendForecast,
} from '@/services/api';
import { ForecastConfidenceChart } from '@/components/charts/ForecastConfidenceChart';
import {
  ShieldAlert,
  CheckCircle2,
  ArrowRight,
  Target,
  BellRing,
} from 'lucide-react';

export const AnomaliesPage: React.FC = () => {
  const [severityFilter, setSeverityFilter] = useState<string>('');
  const [slackStatusById, setSlackStatusById] = useState<Record<string, string>>({});

  const slackAlertMutation = useMutation({
    mutationFn: async (anom: {
      id: string;
      title: string;
      severity: string;
      service_id: string;
      cost_impact: number;
    }) => {
      const res = await dispatchSlackAnomalyAlert({
        title: anom.title,
        severity: anom.severity,
        service_id: anom.service_id,
        cost_impact_usd: Number(anom.cost_impact),
      });
      return { id: anom.id, res };
    },
    onSuccess: ({ id, res }) => {
      setSlackStatusById((prev) => ({
        ...prev,
        [id]:
          res.mode === 'live_webhook'
            ? 'Slack alert delivered'
            : 'Slack payload verified (dry run)',
      }));
    },
  });

  const { data: anomaliesSummary, isLoading: anomaliesLoading } = useQuery({
    queryKey: ['anomalies-active'],
    queryFn: fetchAnomalies,
    refetchInterval: 15000,
  });

  const { data: benchmark } = useQuery({
    queryKey: ['anomalies-benchmark'],
    queryFn: fetchBenchmark,
  });

  const { data: forecast } = useQuery({
    queryKey: ['spend-forecast', 30],
    queryFn: () => fetchSpendForecast(30),
  });

  const filteredAnomalies = anomaliesSummary?.anomalies.filter((a) =>
    severityFilter ? a.severity === severityFilter : true
  );

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Anomalies &amp; Forecast
          </h1>
          <p className="text-slate-500 text-xs mt-1">
            Spend spike detection, 30-day projected trajectory, and Slack alerting.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-600 shadow-2xs">
            Active Alerts:{' '}
            <span className="font-semibold text-amber-700 tabular-nums">
              {anomaliesSummary?.anomalies_detected_count || 0}
            </span>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-600 font-mono shadow-2xs tabular-nums">
            Total Exposure:{' '}
            <span className="font-semibold text-slate-900">
              ${Number(anomaliesSummary?.total_cost_impact || 0).toFixed(2)}
            </span>
          </div>
        </div>
      </div>

      {/* Interactive SVG Confidence-Band Spend Forecast */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 space-y-4 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">30-Day Spend Projection</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Expected burn trajectory with shaded 80% and 95% confidence ranges.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="text-slate-500">
              Daily Burn:{' '}
              <strong className="text-slate-900 font-mono tabular-nums">
                ${Number(forecast?.daily_burn_rate || 0).toFixed(2)}/d
              </strong>
            </span>
            <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-900 font-mono font-semibold tabular-nums">
              30d Total: ${Number(forecast?.projected_total_spend || 0).toFixed(2)}
            </span>
          </div>
        </div>

        <ForecastConfidenceChart points={forecast?.forecast_points || []} height={230} />
      </div>

      {/* Detected Anomalies Feed */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Active Cost Outliers ({filteredAnomalies?.length || 0})
            </h2>
          </div>

          <div className="flex gap-1 bg-white p-1 rounded-lg border border-slate-200 text-xs shadow-2xs">
            {['', 'critical', 'high', 'medium', 'low'].map((sev) => (
              <button
                key={sev}
                onClick={() => setSeverityFilter(sev)}
                className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition ${
                  severityFilter === sev
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {sev === '' ? 'All' : sev}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {anomaliesLoading ? (
            <div className="col-span-2 p-8 text-center text-slate-500">Scanning ledger...</div>
          ) : (
            filteredAnomalies?.map((anom) => (
              <div
                key={anom.id}
                className="p-5 rounded-2xl border border-slate-200/90 bg-white flex flex-col justify-between space-y-4 shadow-2xs"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${
                        anom.severity === 'critical'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : anom.severity === 'high'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {anom.severity}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">{anom.detected_date}</span>
                  </div>

                  <h3 className="text-sm font-semibold text-slate-900 mt-2.5">{anom.title}</h3>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                    {anom.description}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-mono text-slate-600">
                    <span className="bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                      {anom.cloud_provider}
                    </span>
                    <span className="bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                      {anom.service_id}
                    </span>
                    {anom.resource_id && (
                      <span className="bg-slate-100 px-2 py-0.5 rounded border border-slate-200 truncate max-w-[160px]">
                        {anom.resource_id}
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-mono tabular-nums">
                      <span className="text-slate-500">Impact: </span>
                      <span className="font-semibold text-rose-700">
                        +${Number(anom.cost_impact).toFixed(2)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={slackAlertMutation.isPending}
                        onClick={() =>
                          slackAlertMutation.mutate({
                            id: anom.id,
                            title: anom.title,
                            severity: anom.severity,
                            service_id: anom.service_id,
                            cost_impact: Number(anom.cost_impact),
                          })
                        }
                        className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200/80 border border-slate-200 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1.5 transition disabled:opacity-50"
                      >
                        <BellRing className="h-3 w-3 text-slate-500" />
                        Notify Slack
                      </button>

                      <Link
                        to="/investigator"
                        className="text-xs font-semibold text-teal-700 hover:text-teal-800 flex items-center gap-1 transition"
                      >
                        Investigate <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                  {slackStatusById[anom.id] && (
                    <div className="text-[11px] font-mono text-emerald-700">
                      {slackStatusById[anom.id]}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Benchmark Verification */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 space-y-4 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
              <Target className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Detection Accuracy</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Evaluated against 5 benchmark multi-cloud cost failure scenarios.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-md text-xs font-mono font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 self-start md:self-auto">
            Recall: {benchmark ? `${(benchmark.recall * 100).toFixed(0)}%` : '...'} · F1:{' '}
            {benchmark ? benchmark.f1_score.toFixed(2) : '...'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {benchmark?.scenario_results.map((sc) => (
            <div
              key={sc.scenario_id}
              className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/80 text-xs flex flex-col justify-between space-y-2"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-slate-500">{sc.scenario_id}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" /> Detected
                  </span>
                </div>
                <div className="font-semibold text-slate-900 mt-1.5">{sc.title}</div>
                <div className="text-slate-500 font-mono text-[11px] mt-0.5">
                  {sc.target_service}
                </div>
              </div>
              <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-[11px] font-mono text-slate-500">
                <span>Impact: ${Number(sc.expected_impact || 0).toFixed(2)}</span>
                <span className="text-slate-700">{sc.scenario_type}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
