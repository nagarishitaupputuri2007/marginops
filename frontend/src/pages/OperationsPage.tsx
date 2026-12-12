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
  Server,
  Cloud,
  AlertCircle,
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
  fetchHealth,
  fetchKpiSummary,
  fetchCloudConnectors,
  createCloudConnector,
  syncCloudConnector,
  deleteCloudConnector,
} from '@/services/api';
import { buildInfrastructureSnapshot } from '@/utils/healthStatus';

export const OperationsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'connectors' | 'billing' | 'notes' | 'system'>('connectors');
  const [connProvider, setConnProvider] = useState<'AWS' | 'GCP' | 'AZURE'>('AWS');
  const [connName, setConnName] = useState('');
  const [connAccount, setConnAccount] = useState('');
  const [connRoleOrDataset, setConnRoleOrDataset] = useState('');
  const [connEnv, setConnEnv] = useState<'production' | 'staging' | 'sandbox'>('production');
  const [connError, setConnError] = useState<string | null>(null);
  const [connBanner, setConnBanner] = useState<string | null>(null);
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

  const { data: health, isLoading: healthLoading, isError: healthError } = useQuery({
    queryKey: ['system-health'],
    queryFn: fetchHealth,
    refetchInterval: 15000,
  });

  const { data: kpi } = useQuery({
    queryKey: ['kpi-summary'],
    queryFn: fetchKpiSummary,
  });

  const { data: connectorsData, isLoading: connectorsLoading } = useQuery({
    queryKey: ['cloud-connectors'],
    queryFn: fetchCloudConnectors,
  });

  const createConnectorMutation = useMutation({
    mutationFn: createCloudConnector,
    onSuccess: (created) => {
      setConnError(null);
      setConnBanner(`Linked ${created.provider} connector '${created.name}'`);
      setConnName('');
      setConnAccount('');
      setConnRoleOrDataset('');
      queryClient.invalidateQueries({ queryKey: ['cloud-connectors'] });
    },
    onError: (err: any) => {
      setConnBanner(null);
      setConnError(err?.response?.data?.detail || err?.message || 'Failed to add cloud connector.');
    },
  });

  const syncConnectorMutation = useMutation({
    mutationFn: (id: string) => syncCloudConnector(id),
    onSuccess: (res) => {
      setConnError(null);
      setConnBanner(
        `Synced ${res.connector.name}: +$${res.ingested_amount_usd.toFixed(2)} reconciled`
      );
      queryClient.invalidateQueries({ queryKey: ['cloud-connectors'] });
      queryClient.invalidateQueries({ queryKey: ['kpi-summary'] });
      queryClient.invalidateQueries({ queryKey: ['cost-explorer'] });
    },
  });

  const deleteConnectorMutation = useMutation({
    mutationFn: (id: string) => deleteCloudConnector(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cloud-connectors'] });
    },
  });

  const infra = buildInfrastructureSnapshot({
    data: health,
    isLoading: healthLoading,
    isError: healthError,
    persistedToDb: kpi?.persisted_to_db,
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
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header + Segmented Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
            Operations &amp; Billing
          </h1>
          <p className="text-zinc-500 dark:text-zinc-400 text-xs mt-1">
            Manage workspace billing tier, incident annotations, background jobs, and cache health.
          </p>
        </div>

        {subscription && (
          <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-2 text-xs flex items-center gap-2.5 shadow-2xs">
            <CreditCard className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <span className="text-zinc-500 dark:text-zinc-400">Plan:</span>
            <span className="text-zinc-900 dark:text-zinc-100 font-semibold">{subscription.plan.name}</span>
          </div>
        )}
      </div>

      {/* Tab Navigation */}
      <div className="border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-6 text-xs font-medium">
        {[
          {
            key: 'connectors',
            label: `Cloud Connectors (${connectorsData?.quota?.used ?? 0}/${connectorsData?.quota?.limit ?? 1})`,
          },
          { key: 'billing', label: 'Plans & Billing' },
          { key: 'notes', label: `Incident Notes (${annotations?.length || 0})` },
          { key: 'system', label: 'System, Schedules & Cache' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key as any)}
            className={`pb-3 border-b-2 transition ${
              activeTab === tab.key
                ? 'border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-zinc-100 font-semibold'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 0: Multi-Cloud Connectors & Quota */}
      {activeTab === 'connectors' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="mo-card rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Cloud className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                Link Billing Source
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Connect read-only AWS IAM Role CUR, GCP BigQuery export, or Azure Cost container.
              </p>
            </div>

            {connectorsData && (
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 text-xs space-y-1.5">
                <div className="flex justify-between font-mono">
                  <span className="text-zinc-500 dark:text-zinc-400">Plan Account Quota</span>
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {connectorsData.quota.used} / {connectorsData.quota.limit} ({connectorsData.plan_id})
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-teal-600 dark:bg-teal-400 rounded-full"
                    style={{
                      width: `${Math.min(
                        100,
                        (connectorsData.quota.used / Math.max(connectorsData.quota.limit, 1)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {connError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-400 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>{connError}</p>
                  {connError.toLowerCase().includes('upgrade') && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('billing')}
                      className="underline font-semibold text-rose-800 dark:text-rose-300"
                    >
                      Upgrade Plan →
                    </button>
                  )}
                </div>
              </div>
            )}

            {connBanner && (
              <div className="p-3 rounded-lg bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/60 text-xs font-mono text-teal-800 dark:text-teal-300">
                {connBanner}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createConnectorMutation.mutate({
                  provider: connProvider,
                  name: connName.trim(),
                  account_identifier: connAccount.trim(),
                  environment: connEnv,
                  role_arn_or_dataset: connRoleOrDataset.trim(),
                });
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Provider
                  </label>
                  <select
                    value={connProvider}
                    onChange={(e) => setConnProvider(e.target.value as any)}
                    className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="AWS">AWS · CUR</option>
                    <option value="GCP">GCP · BigQuery</option>
                    <option value="AZURE">Azure · Export</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Environment
                  </label>
                  <select
                    value={connEnv}
                    onChange={(e) => setConnEnv(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="production">Production</option>
                    <option value="staging">Staging</option>
                    <option value="sandbox">Sandbox</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Connection Label
                </label>
                <input
                  type="text"
                  required
                  value={connName}
                  onChange={(e) => setConnName(e.target.value)}
                  placeholder="e.g. AWS Production Master"
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  {connProvider === 'AWS'
                    ? 'AWS Account ID'
                    : connProvider === 'GCP'
                    ? 'GCP Project ID'
                    : 'Azure Subscription ID'}
                </label>
                <input
                  type="text"
                  required
                  value={connAccount}
                  onChange={(e) => setConnAccount(e.target.value)}
                  placeholder={
                    connProvider === 'AWS'
                      ? '123456789012'
                      : connProvider === 'GCP'
                      ? 'proj-finops-prod'
                      : 'sub-azure-finops'
                  }
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 font-mono"
                />
              </div>

              <div>
                <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  {connProvider === 'AWS'
                    ? 'Cross-Account IAM Role ARN'
                    : connProvider === 'GCP'
                    ? 'BigQuery Export Dataset'
                    : 'Storage Container URI'}
                </label>
                <input
                  type="text"
                  required
                  value={connRoleOrDataset}
                  onChange={(e) => setConnRoleOrDataset(e.target.value)}
                  placeholder={
                    connProvider === 'AWS'
                      ? 'arn:aws:iam::123456789012:role/MarginOpsReadOnly'
                      : connProvider === 'GCP'
                      ? 'proj-finops-prod.billing_export'
                      : 'https://acct.blob.core.windows.net/cost-exports'
                  }
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 font-mono"
                />
              </div>

              <button
                type="submit"
                disabled={createConnectorMutation.isPending}
                className="w-full py-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {createConnectorMutation.isPending ? 'Connecting...' : 'Connect Cloud Source'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 mo-card rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Connected Cloud Accounts
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Automated read-only billing sync into the reconciled ledger.
                </p>
              </div>
            </div>

            {connectorsLoading ? (
              <div className="mo-skeleton h-28 w-full" />
            ) : !connectorsData?.connectors?.length ? (
              <div className="p-8 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-center space-y-2">
                <Cloud className="h-6 w-6 text-zinc-400 mx-auto" />
                <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  No automated cloud connectors linked yet
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                  Link an AWS IAM Role ARN, GCP BigQuery billing table, or Azure export on the left
                  to pull cloud usage automatically without uploading CSVs manually.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {connectorsData.connectors.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded font-mono text-[10px] font-semibold bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200">
                          {c.provider}
                        </span>
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {c.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border border-teal-200 dark:border-teal-800/60 font-medium">
                          {c.status}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {c.account_identifier} · {c.role_arn_or_dataset}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                        {c.last_synced_at
                          ? `Last synced ${new Date(c.last_synced_at).toLocaleString()}`
                          : 'Awaiting first sync'}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => syncConnectorMutation.mutate(c.id)}
                        disabled={syncConnectorMutation.isPending}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#111114] hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 transition"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Sync Now
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteConnectorMutation.mutate(c.id)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition"
                        title="Disconnect source"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 1: Plans & Billing */}
      {activeTab === 'billing' && (
        <div className="mo-card rounded-xl p-6 space-y-5 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Workspace Subscription</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Stripe-compatible checkout sessions paired with signed webhook state updates.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {typeof subscription?.persisted_to_db === 'boolean' && (
                <span
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono border ${
                    subscription.persisted_to_db
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border-teal-200 dark:border-teal-800/60'
                      : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  {subscription.persisted_to_db ? 'PostgreSQL Synced' : 'Runtime Mode'}
                </span>
              )}
              {checkoutBanner && (
                <span className="text-xs font-mono text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/60 px-3 py-1 rounded-md">
                  {checkoutBanner}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {plans?.map((plan) => {
              const isCurrent = subscription?.plan?.plan_id === plan.plan_id;
              return (
                <div
                  key={plan.plan_id}
                  className={`p-5 rounded-xl border flex flex-col justify-between space-y-4 ${
                    isCurrent
                      ? 'bg-zinc-50 dark:bg-zinc-900/70 border-zinc-900/40 dark:border-teal-500/50'
                      : 'bg-white dark:bg-[#111114] border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{plan.name}</span>
                      {isCurrent && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border border-teal-200 dark:border-teal-800/60">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100 font-mono tabular-nums">
                      ${plan.monthly_price_usd}
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 font-sans font-normal">/mo</span>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Up to {plan.included_cloud_accounts} cloud accounts
                    </p>
                    <ul className="space-y-1.5 pt-2 text-[11px] text-zinc-600 dark:text-zinc-300">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-center gap-1.5">
                          <CheckCircle2 className="h-3 w-3 text-teal-600 shrink-0" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    onClick={() => checkoutMutation.mutate(plan.plan_id)}
                    disabled={checkoutMutation.isPending || isCurrent}
                    className="w-full py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 text-xs font-medium transition disabled:bg-zinc-100 dark:disabled:bg-zinc-800/80 disabled:text-zinc-400 dark:disabled:text-zinc-500"
                  >
                    {isCurrent ? 'Current Plan' : 'Select Plan'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 2: Incident Notes & Service Rollup */}
      {activeTab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 mo-card rounded-xl p-6 space-y-4 shadow-2xs">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Database className="h-4 w-4 text-zinc-400 dark:text-zinc-500" />
                Operational Incident Log
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Track root causes, scaling changes, and resolutions per cloud service.
              </p>
            </div>

            <form onSubmit={handleCreateAnnotation} className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
              <select
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                className="px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400"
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
                className="px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400"
              >
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical</option>
              </select>

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add incident note..."
                className="md:col-span-2 px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400"
              />

              <button
                type="submit"
                disabled={createAnnotationMutation.isPending || note.trim().length < 3}
                className="px-3 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" /> Add Note
              </button>
            </form>

            <div className="space-y-2.5">
              {annotationsLoading ? (
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Loading annotations...</div>
              ) : (
                annotations?.map((ann) => (
                  <div
                    key={ann.id}
                    className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/60 flex items-start justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                          {ann.service_name}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase border ${
                            ann.severity === 'critical'
                              ? 'bg-rose-50 dark:bg-rose-950/45 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/60'
                              : ann.severity === 'warning'
                              ? 'bg-amber-50 dark:bg-amber-950/45 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/60'
                              : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                          }`}
                        >
                          {ann.severity}
                        </span>
                        {ann.resolved && (
                          <span className="text-[10px] text-teal-700 dark:text-teal-400 font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> Resolved
                          </span>
                        )}
                      </div>
                      <p className={`text-zinc-700 dark:text-zinc-300 ${ann.resolved ? 'line-through opacity-60' : ''}`}>
                        {ann.note}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() =>
                          toggleResolveMutation.mutate({ id: ann.id, resolved: !ann.resolved })
                        }
                        className="px-2.5 py-1 rounded-md bg-white dark:bg-[#111114] hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 text-[11px] font-medium transition"
                      >
                        {ann.resolved ? 'Reopen' : 'Resolve'}
                      </button>
                      <button
                        onClick={() => deleteAnnotationMutation.mutate(ann.id)}
                        className="p-1.5 rounded-md bg-rose-50 dark:bg-rose-950/45 hover:bg-rose-100 border border-rose-200 dark:border-rose-800/60 text-rose-600 transition"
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

          <div className="mo-card rounded-xl p-6 space-y-4 shadow-2xs">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Activity className="h-4 w-4 text-zinc-400 dark:text-zinc-500" />
                Service Telemetry Summary
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">Aggregated model latency and cost</p>
            </div>

            <div className="space-y-2.5">
              {aggregation?.results?.map((row: any) => (
                <div
                  key={row.service}
                  className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800/90 text-xs space-y-1 font-mono"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-900 dark:text-zinc-100 font-semibold uppercase">{row.service}</span>
                    <span className="text-teal-700 dark:text-teal-400 font-semibold">
                      ${Number(row.max_cost_usd).toFixed(4)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>{Number(row.total_tokens).toLocaleString()} tokens</span>
                    <span>{row.avg_latency_ms} ms avg</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: System Health, Schedules & Cache */}
      {activeTab === 'system' && (
        <div className="space-y-6">
          {/* Truthful Infrastructure Status */}
          <div className="mo-card rounded-xl p-6 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Server className="h-4 w-4 text-zinc-400 dark:text-zinc-500" />
                  Backend Infrastructure Diagnostics
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Live dependency connectivity and active runtime persistence mode.
                </p>
              </div>
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                Source: {infra.dataSourceLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              {[
                { label: 'FastAPI API', status: infra.appStatus },
                { label: 'PostgreSQL', status: infra.postgres },
                { label: 'MongoDB', status: infra.mongodb },
                { label: 'Redis', status: infra.redis },
              ].map((item) => (
                <div
                  key={item.label}
                  className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800/90"
                >
                  <div className="text-zinc-500 dark:text-zinc-400 font-medium">{item.label}</div>
                  <div
                    className={`mt-1 font-semibold ${
                      item.status.tone === 'healthy'
                        ? 'text-teal-700 dark:text-teal-400'
                        : item.status.tone === 'degraded'
                        ? 'text-amber-700 dark:text-amber-400'
                        : item.status.tone === 'error'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {item.status.label}
                  </div>
                  {item.status.detail && (
                    <div className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500 mt-0.5">
                      {item.status.detail}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Background Schedules */}
          <div className="mo-card rounded-xl p-6 space-y-4 shadow-2xs">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Clock className="h-4 w-4 text-zinc-400 dark:text-zinc-500" />
                Automated Background Schedules
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Recurring ledger reconciliation, anomaly detection sweeps, and cache warming.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {jobsLoading ? (
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Loading scheduled jobs...</div>
              ) : (
                jobs?.map((job) => (
                  <div
                    key={job.job_id}
                    className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/60 flex flex-col justify-between space-y-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white dark:bg-[#111114] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800">
                          {job.cron_expression}
                        </span>
                        <span className="text-[11px] font-mono text-teal-700 dark:text-teal-400 font-medium">
                          {job.execution_count} runs
                        </span>
                      </div>
                      <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{job.name}</h3>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">{job.description}</p>
                    </div>

                    <div className="pt-3 border-t border-zinc-200/80 dark:border-zinc-800/90 flex items-center justify-between text-[11px]">
                      <span className="text-zinc-500 dark:text-zinc-400 font-mono">
                        Status: <span className="text-zinc-800 dark:text-zinc-200 font-medium">{job.last_status}</span>
                      </span>
                      <button
                        onClick={() => runJobMutation.mutate(job.job_id)}
                        disabled={runJobMutation.isPending}
                        className="px-2.5 py-1 rounded-md bg-white dark:bg-[#111114] hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 font-medium inline-flex items-center gap-1 transition disabled:opacity-50"
                      >
                        <Play className="h-3 w-3" /> Run
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Cache Telemetry */}
          {cacheStats && (
            <div className="mo-card rounded-xl p-6 space-y-4 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <Zap className="h-4 w-4 text-zinc-400 dark:text-zinc-500" />
                    Cache Telemetry ({cacheStats.active_tier})
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    L1 memory and Redis L2 acceleration hit/miss counters.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => flushCacheMutation.mutate()}
                  disabled={flushCacheMutation.isPending}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#111114] hover:bg-zinc-50 dark:hover:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5 transition disabled:opacity-50 self-start sm:self-auto"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${flushCacheMutation.isPending ? 'animate-spin' : ''}`}
                  />
                  Flush Costs Cache
                </button>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-zinc-50/50 dark:bg-zinc-900/40 text-xs font-mono tabular-nums">
                <div className="p-3.5">
                  <div className="text-[11px] font-sans text-zinc-500 dark:text-zinc-400">Hit Rate</div>
                  <div className="text-lg font-semibold text-teal-700 dark:text-teal-400 mt-1">
                    {cacheStats.hit_rate_percent.toFixed(1)}%
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-[11px] font-sans text-zinc-500 dark:text-zinc-400">L1 / L2 Hits</div>
                  <div className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                    {cacheStats.l1_hits} / {cacheStats.l2_hits}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-[11px] font-sans text-zinc-500 dark:text-zinc-400">Misses</div>
                  <div className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mt-1">{cacheStats.misses}</div>
                </div>
                <div className="p-3.5">
                  <div className="text-[11px] font-sans text-zinc-500 dark:text-zinc-400">Active Keys</div>
                  <div className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                    {cacheStats.l1_cached_keys}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-[11px] font-sans text-zinc-500 dark:text-zinc-400">Invalidations</div>
                  <div className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                    {cacheStats.invalidations}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
