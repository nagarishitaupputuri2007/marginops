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
        `Checkout session ${session.session_id} initialized ($${(session.amount_cents / 100).toLocaleString()}/mo)`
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
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Executive Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-800/80 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">
              Platform Operations, Telemetry Governance & Billing
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium bg-zinc-800 text-zinc-300 border border-zinc-700/60">
              Automation • Telemetry • Billing
            </span>
          </div>
          <p className="text-zinc-400 text-xs mt-1">
            Automated background reconciliation schedules, telemetry incident annotations, and commercial tenant billing.
          </p>
        </div>

        {subscription && (
          <div className="bg-[#12141e] border border-zinc-800 rounded-lg px-4 py-2 text-xs flex items-center gap-3">
            <CreditCard className="h-4 w-4 text-emerald-400" />
            <div className="flex items-center gap-2">
              <span className="text-zinc-400">Active Tier: </span>
              <span className="text-zinc-100 font-semibold">{subscription.plan.name}</span>
              {typeof subscription.persisted_to_db === 'boolean' && (
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                    subscription.persisted_to_db
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                  }`}
                >
                  {subscription.persisted_to_db ? 'PostgreSQL Synced' : 'Demo Runtime'}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Scheduled Cron Jobs Panel */}
      <div className="rounded-xl border border-zinc-800/80 bg-[#0d0e15] p-6 space-y-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Clock className="h-4 w-4 text-zinc-400" />
              Automated Background Schedules
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Periodic ledger reconciliation, hourly Z-score sweeps, and Redis cache pre-warming.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {jobsLoading ? (
            <div className="text-xs text-zinc-500">Loading scheduled jobs...</div>
          ) : (
            jobs?.map((job) => (
              <div
                key={job.job_id}
                className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/50 flex flex-col justify-between space-y-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-800 text-zinc-300 border border-zinc-700/60">
                      {job.cron_expression}
                    </span>
                    <span className="text-[11px] font-mono text-emerald-400">
                      {job.execution_count} runs
                    </span>
                  </div>
                  <h3 className="text-xs font-semibold text-zinc-100">{job.name}</h3>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">{job.description}</p>
                </div>

                <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between text-[11px]">
                  <span className="text-zinc-400 font-mono">
                    Status: <span className="text-zinc-200">{job.last_status}</span>
                  </span>
                  <button
                    onClick={() => runJobMutation.mutate(job.job_id)}
                    disabled={runJobMutation.isPending}
                    className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium inline-flex items-center gap-1 transition disabled:opacity-50"
                  >
                    <Play className="h-3 w-3" /> Run Now
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* MongoDB Telemetry Annotations (Full CRUD) + Aggregation Pipeline */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-zinc-800/80 bg-[#0d0e15] p-6 space-y-4 shadow-sm">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Database className="h-4 w-4 text-zinc-400" />
              Telemetry Incident Annotations
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Attach operational notes to cloud telemetry streams (
              <code className="font-mono text-zinc-300">telemetry_annotations</code> collection).
            </p>
          </div>

          <form onSubmit={handleCreateAnnotation} className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
            <select
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#12141e] border border-zinc-800 text-xs text-zinc-200 focus:outline-none"
            >
              <option value="AmazonBedrock">AmazonBedrock</option>
              <option value="AmazonEC2">AmazonEC2</option>
              <option value="AmazonS3">AmazonS3</option>
              <option value="AmazonRDS">AmazonRDS</option>
              <option value="AzureOpenAI">AzureOpenAI</option>
            </select>

            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as 'info' | 'warning' | 'critical')}
              className="px-3 py-2 rounded-lg bg-[#12141e] border border-zinc-800 text-xs text-zinc-200 focus:outline-none"
            >
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add engineering note..."
              className="md:col-span-2 px-3 py-2 rounded-lg bg-[#12141e] border border-zinc-800 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
            />

            <button
              type="submit"
              disabled={createAnnotationMutation.isPending || note.trim().length < 3}
              className="px-3 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition disabled:bg-zinc-800 disabled:text-zinc-500 disabled:cursor-not-allowed"
            >
              <Plus className="h-3.5 w-3.5" /> Add Note
            </button>
          </form>

          <div className="space-y-2.5">
            {annotationsLoading ? (
              <div className="text-xs text-zinc-500">Loading annotations...</div>
            ) : (
              annotations?.map((ann) => (
                <div
                  key={ann.id}
                  className="p-3.5 rounded-lg border border-zinc-800 bg-zinc-900/40 flex items-start justify-between gap-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-zinc-200">{ann.service_name}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-medium uppercase ${
                          ann.severity === 'critical'
                            ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                            : ann.severity === 'warning'
                            ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                            : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                        }`}
                      >
                        {ann.severity}
                      </span>
                      {ann.resolved && (
                        <span className="text-[10px] text-emerald-400 font-medium inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Resolved
                        </span>
                      )}
                    </div>
                    <p className={`text-zinc-300 ${ann.resolved ? 'line-through opacity-60' : ''}`}>
                      {ann.note}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() =>
                        toggleResolveMutation.mutate({ id: ann.id, resolved: !ann.resolved })
                      }
                      className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] transition"
                    >
                      {ann.resolved ? 'Reopen' : 'Resolve'}
                    </button>
                    <button
                      onClick={() => deleteAnnotationMutation.mutate(ann.id)}
                      className="p-1.5 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition"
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
        <div className="rounded-xl border border-zinc-800/80 bg-[#0d0e15] p-6 space-y-4 shadow-sm">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Activity className="h-4 w-4 text-zinc-400" />
              Telemetry Aggregation Pipeline
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              $match → $group → $sort → $project rollups
            </p>
          </div>

          <div className="space-y-2.5">
            {aggregation?.results?.map((row: any) => (
              <div
                key={row.service}
                className="p-3 rounded-lg bg-zinc-900/50 border border-zinc-800 text-xs space-y-1 font-mono"
              >
                <div className="flex items-center justify-between">
                  <span className="text-zinc-200 font-semibold uppercase">{row.service}</span>
                  <span className="text-emerald-400">${Number(row.max_cost_usd).toFixed(4)}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>{Number(row.total_tokens).toLocaleString()} tokens</span>
                  <span>{row.avg_latency_ms} ms avg</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tiered Cache Telemetry (L1 + Redis L2) */}
      {cacheStats && (
        <div className="rounded-xl border border-zinc-800/80 bg-[#0d0e15] p-6 space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <Zap className="h-4 w-4 text-zinc-400" />
                Cache Acceleration Telemetry ({cacheStats.active_tier})
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Cache-Aside KPI acceleration with sub-millisecond L1 lookups and Redis L2 distribution.
              </p>
            </div>
            <button
              type="button"
              onClick={() => flushCacheMutation.mutate()}
              disabled={flushCacheMutation.isPending}
              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700/60 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition disabled:opacity-50 self-start sm:self-auto"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${flushCacheMutation.isPending ? 'animate-spin' : ''}`} />
              Flush Costs Cache
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs font-mono">
            <div className="p-3 rounded-lg bg-zinc-900/50 border border-zinc-800">
              <div className="text-[11px] font-sans text-zinc-400">Hit Rate</div>
              <div className="text-lg font-semibold text-emerald-400 mt-1">
                {cacheStats.hit_rate_percent.toFixed(1)}%
              </div>
            </div>
            <div className="p-3 rounded-lg bg-zinc-900/50 border border-zinc-800">
              <div className="text-[11px] font-sans text-zinc-400">L1 / L2 Hits</div>
              <div className="text-lg font-semibold text-zinc-100 mt-1">
                {cacheStats.l1_hits} / {cacheStats.l2_hits}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-zinc-900/50 border border-zinc-800">
              <div className="text-[11px] font-sans text-zinc-400">Cache Misses</div>
              <div className="text-lg font-semibold text-zinc-200 mt-1">{cacheStats.misses}</div>
            </div>
            <div className="p-3 rounded-lg bg-zinc-900/50 border border-zinc-800">
              <div className="text-[11px] font-sans text-zinc-400">Active L1 Keys</div>
              <div className="text-lg font-semibold text-zinc-200 mt-1">{cacheStats.l1_cached_keys}</div>
            </div>
            <div className="p-3 rounded-lg bg-zinc-900/50 border border-zinc-800">
              <div className="text-[11px] font-sans text-zinc-400">Invalidations</div>
              <div className="text-lg font-semibold text-zinc-200 mt-1">{cacheStats.invalidations}</div>
            </div>
          </div>
        </div>
      )}

      {/* SaaS Subscription Plans & Checkout */}
      <div className="rounded-xl border border-zinc-800/80 bg-[#0d0e15] p-6 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-zinc-400" />
              Enterprise Billing & Subscription Gateway
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Stripe-compatible checkout sessions paired with HMAC-SHA256 webhook signature validation.
            </p>
          </div>
          {checkoutBanner && (
            <span className="text-xs font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-md">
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
                    ? 'bg-zinc-900/80 border-zinc-600'
                    : 'bg-zinc-900/40 border-zinc-800/80'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-100">{plan.name}</span>
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        Active Plan
                      </span>
                    )}
                  </div>
                  <div className="text-2xl font-semibold text-zinc-100 font-mono">
                    ${plan.monthly_price_usd}
                    <span className="text-xs text-zinc-400 font-sans font-normal">/mo</span>
                  </div>
                  <ul className="space-y-1.5 pt-2 text-[11px] text-zinc-400">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3 w-3 text-emerald-400 shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  onClick={() => checkoutMutation.mutate(plan.plan_id)}
                  disabled={checkoutMutation.isPending || isCurrent}
                  className="w-full py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition disabled:opacity-40"
                >
                  {isCurrent ? 'Current Provisioned Tier' : 'Initialize Checkout Session'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
