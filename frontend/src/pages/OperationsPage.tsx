import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Clock,
  Play,
  Database,
  Plus,
  Trash2,
  CheckCircle2,
  CreditCard,
  Activity,
  Zap,
  RefreshCw,
} from 'lucide-react';
import {
  fetchScheduledJobs,
  runScheduledJob,
  fetchTelemetryAnnotations,
  createTelemetryAnnotation,
  updateTelemetryAnnotation,
  deleteTelemetryAnnotation,
  fetchTelemetryAggregation,
  fetchBillingPlans,
  fetchSubscription,
  createBillingCheckout,
  fetchCacheStats,
  invalidateCostsCache,
} from '@/services/api';

export const OperationsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [serviceName, setServiceName] = useState('AmazonBedrock');
  const [severity, setSeverity] = useState<'info' | 'warning' | 'critical'>('warning');
  const [note, setNote] = useState('');
  const [checkoutBanner, setCheckoutBanner] = useState<string | null>(null);

  const { data: jobs, isLoading: jobsLoading } = useQuery({
    queryKey: ['scheduled-jobs'],
    queryFn: fetchScheduledJobs,
  });

  const { data: annotations, isLoading: annotationsLoading } = useQuery({
    queryKey: ['telemetry-annotations'],
    queryFn: fetchTelemetryAnnotations,
  });

  const { data: aggregation } = useQuery({
    queryKey: ['telemetry-aggregation'],
    queryFn: fetchTelemetryAggregation,
  });

  const { data: plans } = useQuery({
    queryKey: ['billing-plans'],
    queryFn: fetchBillingPlans,
  });

  const { data: subscription } = useQuery({
    queryKey: ['billing-subscription'],
    queryFn: fetchSubscription,
  });

  const { data: cacheStats } = useQuery({
    queryKey: ['cache-stats'],
    queryFn: fetchCacheStats,
    refetchInterval: 15000,
  });

  const flushCacheMutation = useMutation({
    mutationFn: invalidateCostsCache,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cache-stats'] });
      queryClient.invalidateQueries({ queryKey: ['kpi-summary'] });
    },
  });

  const runJobMutation = useMutation({
    mutationFn: (jobId: string) => runScheduledJob(jobId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['scheduled-jobs'] }),
  });

  const createAnnotationMutation = useMutation({
    mutationFn: createTelemetryAnnotation,
    onSuccess: () => {
      setNote('');
      queryClient.invalidateQueries({ queryKey: ['telemetry-annotations'] });
    },
  });

  const toggleResolveMutation = useMutation({
    mutationFn: ({ id, resolved }: { id: string; resolved: boolean }) =>
      updateTelemetryAnnotation(id, { resolved }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['telemetry-annotations'] }),
  });

  const deleteAnnotationMutation = useMutation({
    mutationFn: (id: string) => deleteTelemetryAnnotation(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['telemetry-annotations'] }),
  });

  const checkoutMutation = useMutation({
    mutationFn: (planId: string) => createBillingCheckout(planId, 'admin@acme.com'),
    onSuccess: (session) => {
      setCheckoutBanner(
        `Checkout session ${session.session_id} ready ($${(session.amount_cents / 100).toLocaleString()}/mo)`
      );
      queryClient.invalidateQueries({ queryKey: ['billing-subscription'] });
    },
  });

  const handleCreateAnnotation = (e: React.FormEvent) => {
    e.preventDefault();
    if (note.trim().length < 3) return;
    createAnnotationMutation.mutate({
      service_name: serviceName,
      severity,
      note: note.trim(),
      author_email: 'admin@acme.com',
    });
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Operations &amp; Billing
          </h1>
          <p className="text-slate-500 text-xs mt-1">
            Automated background schedules, telemetry notes, cache telemetry, and workspace plan tier.
          </p>
        </div>

        {subscription && (
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-2 text-xs flex items-center gap-3 shadow-2xs">
            <CreditCard className="h-4 w-4 text-emerald-700" />
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Current Plan:</span>
              <span className="text-slate-900 font-semibold">{subscription.plan.name}</span>
              {typeof subscription.persisted_to_db === 'boolean' && (
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                    subscription.persisted_to_db
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {subscription.persisted_to_db ? 'PostgreSQL' : 'Demo Runtime'}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Scheduled Jobs */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-6 space-y-4 shadow-2xs">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Clock className="h-4 w-4 text-slate-400" />
            Automated Background Schedules
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Periodic ledger reconciliation, hourly Z-score sweeps, and cache pre-warming.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {jobsLoading ? (
            <div className="text-xs text-slate-500">Loading scheduled jobs...</div>
          ) : (
            jobs?.map((job) => (
              <div
                key={job.job_id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between space-y-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white text-slate-700 border border-slate-200">
                      {job.cron_expression}
                    </span>
                    <span className="text-[11px] font-mono text-emerald-700 font-medium">
                      {job.execution_count} runs
                    </span>
                  </div>
                  <h3 className="text-xs font-semibold text-slate-900">{job.name}</h3>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{job.description}</p>
                </div>

                <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 font-mono">
                    Status: <span className="text-slate-800 font-medium">{job.last_status}</span>
                  </span>
                  <button
                    onClick={() => runJobMutation.mutate(job.job_id)}
                    disabled={runJobMutation.isPending}
                    className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 font-medium inline-flex items-center gap-1 transition disabled:opacity-50"
                  >
                    <Play className="h-3 w-3" /> Run
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Telemetry Incident Annotations + Aggregation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200/90 bg-white p-6 space-y-4 shadow-2xs">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Database className="h-4 w-4 text-slate-400" />
              Telemetry Incident Annotations
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Attach operational notes to cloud telemetry streams (
              <code className="font-mono text-slate-700">telemetry_annotations</code>).
            </p>
          </div>

          <form onSubmit={handleCreateAnnotation} className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
            <select
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
              className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-800 focus:outline-none focus:border-slate-900"
            >
              <option value="AmazonBedrock">AmazonBedrock</option>
              <option value="AmazonEC2">AmazonEC2</option>
              <option value="AmazonS3">AmazonS3</option>
              <option value="AmazonRDS">AmazonRDS</option>
              <option value="AzureOpenAI">AzureOpenAI</option>
            </select>

            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as any)}
              className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-800 focus:outline-none focus:border-slate-900"
            >
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Document telemetry incident cause or remediation..."
              className="md:col-span-2 px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-900"
            />

            <button
              type="submit"
              disabled={createAnnotationMutation.isPending || note.trim().length < 3}
              className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" /> Add Note
            </button>
          </form>

          <div className="space-y-2.5">
            {annotationsLoading ? (
              <div className="text-xs text-slate-500">Loading annotations...</div>
            ) : (
              annotations?.map((ann) => (
                <div
                  key={ann.id}
                  className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 flex items-start justify-between gap-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">{ann.service_name}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase border ${
                          ann.severity === 'critical'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : ann.severity === 'warning'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {ann.severity}
                      </span>
                      {ann.resolved && (
                        <span className="text-[10px] text-emerald-700 font-semibold inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Resolved
                        </span>
                      )}
                    </div>
                    <p className={`text-slate-700 ${ann.resolved ? 'line-through opacity-60' : ''}`}>
                      {ann.note}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() =>
                        toggleResolveMutation.mutate({ id: ann.id, resolved: !ann.resolved })
                      }
                      className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-medium transition"
                    >
                      {ann.resolved ? 'Reopen' : 'Resolve'}
                    </button>
                    <button
                      onClick={() => deleteAnnotationMutation.mutate(ann.id)}
                      className="p-1.5 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 transition"
                      aria-label="Delete annotation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* MongoDB Aggregation Summary */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-6 space-y-4 shadow-2xs">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Activity className="h-4 w-4 text-slate-400" />
              Telemetry Pipeline
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">$match → $group → $sort → $project</p>
          </div>

          <div className="space-y-2.5">
            {aggregation?.results?.map((row: any) => (
              <div
                key={row.service}
                className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 text-xs space-y-1 font-mono"
              >
                <div className="flex items-center justify-between">
                  <span className="text-slate-900 font-semibold uppercase">{row.service}</span>
                  <span className="text-emerald-700 font-semibold">
                    ${Number(row.max_cost_usd).toFixed(4)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>{Number(row.total_tokens).toLocaleString()} tokens</span>
                  <span>{row.avg_latency_ms} ms avg</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tiered Cache Telemetry */}
      {cacheStats && (
        <div className="rounded-xl border border-slate-200/90 bg-white p-6 space-y-4 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Zap className="h-4 w-4 text-slate-400" />
                Cache Acceleration ({cacheStats.active_tier})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Cache-aside KPI lookup acceleration with L1 memory and Redis L2 support.
              </p>
            </div>
            <button
              type="button"
              onClick={() => flushCacheMutation.mutate()}
              disabled={flushCacheMutation.isPending}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition disabled:opacity-50 self-start sm:self-auto"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${flushCacheMutation.isPending ? 'animate-spin' : ''}`}
              />
              Flush Costs Cache
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-slate-200 border border-slate-200 rounded-lg bg-slate-50/50 text-xs font-mono tabular-nums">
            <div className="p-3.5">
              <div className="text-[11px] font-sans text-slate-500">Hit Rate</div>
              <div className="text-lg font-semibold text-emerald-700 mt-1">
                {cacheStats.hit_rate_percent.toFixed(1)}%
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-sans text-slate-500">L1 / L2 Hits</div>
              <div className="text-lg font-semibold text-slate-900 mt-1">
                {cacheStats.l1_hits} / {cacheStats.l2_hits}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-sans text-slate-500">Misses</div>
              <div className="text-lg font-semibold text-slate-900 mt-1">{cacheStats.misses}</div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-sans text-slate-500">Active Keys</div>
              <div className="text-lg font-semibold text-slate-900 mt-1">
                {cacheStats.l1_cached_keys}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-sans text-slate-500">Invalidations</div>
              <div className="text-lg font-semibold text-slate-900 mt-1">
                {cacheStats.invalidations}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SaaS Subscription Plans */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-6 space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-slate-400" />
              Workspace Subscription Tiers
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Stripe-compatible checkout sessions paired with HMAC-SHA256 webhook signature verification.
            </p>
          </div>
          {checkoutBanner && (
            <span className="text-xs font-mono text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-md">
              {checkoutBanner}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans?.map((plan) => {
            const isCurrent = subscription?.plan?.plan_id === plan.plan_id;
            return (
              <div
                key={plan.plan_id}
                className={`p-5 rounded-xl border flex flex-col justify-between space-y-4 ${
                  isCurrent
                    ? 'bg-slate-50 border-slate-900/40'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">{plan.name}</span>
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    ${plan.monthly_price_usd}
                    <span className="text-xs text-slate-500 font-sans font-normal">/mo</span>
                  </div>
                  <ul className="space-y-1.5 pt-2 text-[11px] text-slate-600">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  onClick={() => checkoutMutation.mutate(plan.plan_id)}
                  disabled={checkoutMutation.isPending || isCurrent}
                  className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition disabled:bg-slate-100 disabled:text-slate-400"
                >
                  {isCurrent ? 'Current Plan' : 'Start Checkout Session'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
