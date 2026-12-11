import axios from 'axios';
import { retryWithBackoff, yieldToEventLoop } from '@/utils/asyncRuntime';
import type {
  AnomalyDetectionSummary,
  ApprovalActionCard,
  BenchmarkReport,
  BillingPlan,
  BudgetConfig,
  CacheStats,
  CloudConnector,
  CloudConnectorsResponse,
  CostAttributionSummary,
  CostExplorerResponse,
  CronJobStatus,
  GitOpsPrResult,
  HealthResponse,
  ImportBatchesResponse,
  InvestigationReport,
  KpiSummary,
  LedgerAnalyticsResponse,
  RAGCitation,
  RAGRetrievalResult,
  SlackAlertResult,
  SpendForecastReport,
  SubscriptionStatus,
  TelemetryAnnotation,
  TokenResponse,
  TokenUsageAudit,
  ToolSchemaDefinition,
  UnitEconomicsReport,
  UserProfile,
} from '@/types/api';

function resolveApiBaseUrl(): string {
  const raw = (import.meta.env.VITE_API_URL || '').trim();
  if (!raw) return '/api/v1';
  const trimmed = raw.replace(/\/+$/, '');
  return trimmed.endsWith('/api/v1') ? trimmed : `${trimmed}/api/v1`;
}

export const API_BASE_URL = resolveApiBaseUrl();

export function getTelemetryWebSocketUrl(): string {
  if (API_BASE_URL.startsWith('http://') || API_BASE_URL.startsWith('https://')) {
    const url = new URL(API_BASE_URL);
    const wsProto = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${url.host}${url.pathname.replace(/\/+$/, '')}/ws/telemetry`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${protocol}://${window.location.host}/api/v1/ws/telemetry`;
}
const AUTH_TOKEN_KEY = 'marginops_access_token';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attach JWT Bearer token to outbound API requests when authenticated
apiClient.interceptors.request.use((config) => {
  const token = window.localStorage.getItem(AUTH_TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getStoredToken(): string | null {
  return window.localStorage.getItem(AUTH_TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
  }
}

// Health check
export async function fetchHealth(): Promise<HealthResponse> {
  const response = await apiClient.get<HealthResponse>('/health');
  const data = response.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid health response payload');
  }
  return {
    ...data,
    dependencies:
      data.dependencies && typeof data.dependencies === 'object' && !Array.isArray(data.dependencies)
        ? data.dependencies
        : {},
  };
}

// Cost Intelligence
export async function fetchKpiSummary(): Promise<KpiSummary> {
  return retryWithBackoff(async () => {
    const response = await apiClient.get<KpiSummary>('/costs/summary');
    return response.data;
  });
}

export async function fetchCostExplorer(params?: {
  provider?: string;
  service?: string;
  workload?: string;
  page?: number;
  limit?: number;
}): Promise<CostExplorerResponse> {
  const response = await apiClient.get<CostExplorerResponse>('/costs/explorer', { params });
  return response.data;
}

export async function fetchCostAttribution(): Promise<CostAttributionSummary> {
  const response = await apiClient.get<CostAttributionSummary>('/costs/attribution');
  return response.data;
}

export async function uploadBillingFile(file: File): Promise<any> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await apiClient.post('/costs/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
}

export async function downloadAuditExport(format: 'json' | 'csv' = 'csv'): Promise<void> {
  const response = await apiClient.get('/costs/export', {
    params: { format },
    responseType: format === 'csv' ? 'blob' : 'json',
  });

  if (format === 'csv') {
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'marginops_reconciliation_audit.csv');
    document.body.appendChild(link);
    link.click();
    link.remove();
  } else {
    const blob = new Blob([JSON.stringify(response.data, null, 2)], { type: 'application/json' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'marginops_reconciliation_audit.json');
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}

// Unit Economics & Telemetry Fusion
export async function fetchUnitEconomics(): Promise<UnitEconomicsReport> {
  const response = await apiClient.get<UnitEconomicsReport>('/unit-economics/report');
  return response.data;
}

// Anomaly Detection & Benchmark
export async function fetchAnomalies(): Promise<AnomalyDetectionSummary> {
  const response = await apiClient.get<AnomalyDetectionSummary>('/anomalies');
  return response.data;
}

export async function fetchBenchmark(): Promise<BenchmarkReport> {
  const response = await apiClient.get<BenchmarkReport>('/anomalies/benchmark');
  return response.data;
}

// Spend Forecasting
export async function fetchSpendForecast(days: number = 30): Promise<SpendForecastReport> {
  const response = await apiClient.get<SpendForecastReport>('/forecasting/spend', {
    params: { days },
  });
  return response.data;
}

// AI Investigator & Governed Human Approval Gate
export async function fetchInvestigations(): Promise<InvestigationReport[]> {
  const response = await apiClient.get<InvestigationReport[]>('/investigations');
  return response.data;
}

export async function fetchInvestigation(id: string): Promise<InvestigationReport> {
  const response = await apiClient.get<InvestigationReport>(`/investigations/${id}`);
  return response.data;
}

export async function approveInvestigation(
  id: string,
  reviewerEmail: string,
  notes?: string
): Promise<ApprovalActionCard> {
  const response = await apiClient.post<ApprovalActionCard>(`/investigations/${id}/approve`, {
    reviewer_email: reviewerEmail,
    notes,
  });
  return response.data;
}

export async function rejectInvestigation(
  id: string,
  reviewerEmail: string,
  notes?: string
): Promise<ApprovalActionCard> {
  const response = await apiClient.post<ApprovalActionCard>(`/investigations/${id}/reject`, {
    reviewer_email: reviewerEmail,
    notes,
  });
  return response.data;
}

export async function dismissInvestigation(
  id: string,
  reviewerEmail: string,
  notes?: string
): Promise<ApprovalActionCard> {
  const response = await apiClient.post<ApprovalActionCard>(`/investigations/${id}/dismiss`, {
    reviewer_email: reviewerEmail,
    notes,
  });
  return response.data;
}

// Auth & RBAC
export async function loginWithPassword(email: string, password: string): Promise<TokenResponse> {
  const response = await apiClient.post<TokenResponse>('/auth/login', { email, password });
  setStoredToken(response.data.access_token);
  return response.data;
}

export async function registerUserAccount(payload: {
  email: string;
  password: string;
  full_name: string;
  role?: 'FINOPS_ADMIN' | 'FINOPS_ENGINEER' | 'FINANCE_VIEWER';
  organization_name?: string;
}): Promise<UserProfile> {
  const response = await apiClient.post<UserProfile>('/auth/register', payload);
  return response.data;
}

export async function loginWithOAuth(provider: 'google' | 'github'): Promise<TokenResponse> {
  const authCode = `${provider}_sso_grant_${Date.now().toString(36)}`;
  const response = await apiClient.post<TokenResponse>('/auth/oauth/login', {
    provider,
    auth_code: authCode,
  });
  setStoredToken(response.data.access_token);
  return response.data;
}

export async function fetchCurrentUser(): Promise<UserProfile> {
  const response = await apiClient.get<UserProfile>('/auth/me');
  return response.data;
}

// Streaming AI Copilot & RAG
export async function streamCopilotQuery(
  query: string,
  handlers: {
    onPhase?: (message: string) => void;
    onProvider?: (info: { provider: string; stream_mode: string }) => void;
    onTools?: (tools: string[]) => void;
    onCitations?: (citations: RAGCitation[]) => void;
    onToken: (token: string) => void;
    onAudit?: (audit: TokenUsageAudit) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL}/investigations/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query }),
    signal,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      detail = errBody.detail || detail;
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(detail);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('Streaming response body unavailable');
  }

  const handleSseEvent = async (rawEvent: string): Promise<boolean> => {
    const line = rawEvent.trim();
    if (!line.startsWith('data:')) return false;
    const dataStr = line.slice(5).trim();
    if (dataStr === '[DONE]') return true;

    try {
      const parsed = JSON.parse(dataStr);
      if (parsed.phase === 'inspect' && parsed.message) handlers.onPhase?.(parsed.message);
      if (parsed.phase === 'provider' && parsed.provider) {
        handlers.onProvider?.({
          provider: parsed.provider,
          stream_mode: parsed.stream_mode || 'grounded_fallback',
        });
      }
      if (parsed.phase === 'tools' && parsed.tools_invoked) handlers.onTools?.(parsed.tools_invoked);
      if (parsed.phase === 'citations' && parsed.citations) handlers.onCitations?.(parsed.citations);
      if (parsed.phase === 'token' && typeof parsed.token === 'string') {
        handlers.onToken(parsed.token);
        await yieldToEventLoop();
      }
      if (parsed.phase === 'audit' && parsed.token_usage) handlers.onAudit?.(parsed.token_usage);
    } catch {
      // skip partial SSE frame
    }
    return false;
  };

  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const events = buffer.split('\n\n');
      buffer = events.pop() || '';

      for (const rawEvent of events) {
        if (await handleSseEvent(rawEvent)) return;
      }
    }

    if (buffer.trim()) {
      await handleSseEvent(buffer);
    }
  } finally {
    reader.releaseLock();
  }
}

// Scheduled Cron Jobs
export async function fetchScheduledJobs(): Promise<CronJobStatus[]> {
  const response = await apiClient.get<CronJobStatus[]>('/scheduler/jobs');
  return response.data;
}

export async function runScheduledJob(jobId: string): Promise<any> {
  const response = await apiClient.post(`/scheduler/jobs/${jobId}/run`);
  return response.data;
}

// MongoDB Telemetry Annotations CRUD & Aggregations
export async function fetchTelemetryAnnotations(): Promise<TelemetryAnnotation[]> {
  const response = await apiClient.get<TelemetryAnnotation[]>('/telemetry/annotations');
  return response.data;
}

export async function createTelemetryAnnotation(payload: {
  service_name: string;
  severity: 'info' | 'warning' | 'critical';
  note: string;
  author_email?: string;
}): Promise<TelemetryAnnotation> {
  const response = await apiClient.post<TelemetryAnnotation>('/telemetry/annotations', payload);
  return response.data;
}

export async function updateTelemetryAnnotation(
  id: string,
  payload: { resolved?: boolean; severity?: 'info' | 'warning' | 'critical'; note?: string }
): Promise<TelemetryAnnotation> {
  const response = await apiClient.patch<TelemetryAnnotation>(`/telemetry/annotations/${id}`, payload);
  return response.data;
}

export async function deleteTelemetryAnnotation(id: string): Promise<void> {
  await apiClient.delete(`/telemetry/annotations/${id}`);
}

export async function fetchTelemetryAggregation(): Promise<any> {
  const response = await apiClient.get('/telemetry/aggregation');
  return response.data;
}

// Billing & SaaS Subscription
export async function fetchBillingPlans(): Promise<BillingPlan[]> {
  const response = await apiClient.get<BillingPlan[]>('/billing/plans');
  return response.data;
}

export async function fetchSubscription(): Promise<SubscriptionStatus> {
  const response = await apiClient.get<SubscriptionStatus>('/billing/subscription');
  return response.data;
}

export async function createBillingCheckout(planId: string, customerEmail: string): Promise<any> {
  const response = await apiClient.post('/billing/checkout', {
    plan_id: planId,
    customer_email: customerEmail,
  });
  return response.data;
}

// Redis Cache Telemetry & Relational Ledger JOINs
export async function fetchCacheStats(): Promise<CacheStats> {
  const response = await apiClient.get<CacheStats>('/costs/cache/stats');
  return response.data;
}

export async function invalidateCostsCache(): Promise<{
  namespace: string;
  invalidated_keys: number;
  stats: CacheStats;
}> {
  const response = await apiClient.post('/costs/cache/invalidate');
  return response.data;
}

export async function fetchLedgerAnalytics(): Promise<LedgerAnalyticsResponse> {
  const response = await apiClient.get<LedgerAnalyticsResponse>('/costs/ledger-analytics');
  return response.data;
}

export async function dispatchSlackAnomalyAlert(payload: {
  title: string;
  severity: string;
  service_id: string;
  cost_impact_usd: number;
}): Promise<SlackAlertResult> {
  const response = await apiClient.post<SlackAlertResult>('/telemetry/alerts/slack', payload);
  return response.data;
}

export async function retrieveRagKnowledge(
  query: string,
  topK: number = 3
): Promise<RAGRetrievalResult> {
  const response = await apiClient.post<RAGRetrievalResult>('/investigations/rag/retrieve', {
    query,
    top_k: topK,
  });
  return response.data;
}

export async function fetchInvestigationToolSchemas(): Promise<{ tools: ToolSchemaDefinition[] }> {
  const response = await apiClient.get<{ tools: ToolSchemaDefinition[] }>('/investigations/tools/schemas');
  return response.data;
}

export async function updateMonthlyBudget(payload: {
  monthly_limit_usd: number;
  alert_threshold_percent?: number;
  name?: string;
}): Promise<BudgetConfig> {
  const response = await apiClient.put<BudgetConfig>('/costs/budget', payload);
  return response.data;
}

export async function fetchImportBatches(): Promise<ImportBatchesResponse> {
  const response = await apiClient.get<ImportBatchesResponse>('/costs/batches');
  return response.data;
}

// Multi-Cloud Billing Connectors & GitOps PR Dispatch
export async function fetchCloudConnectors(): Promise<CloudConnectorsResponse> {
  const response = await apiClient.get<CloudConnectorsResponse>('/connectors');
  return response.data;
}

export async function createCloudConnector(payload: {
  provider: 'AWS' | 'GCP' | 'AZURE';
  name: string;
  account_identifier: string;
  environment?: 'production' | 'staging' | 'sandbox';
  role_arn_or_dataset: string;
  bucket_or_export_path?: string;
}): Promise<CloudConnector> {
  const response = await apiClient.post<CloudConnector>('/connectors', payload);
  return response.data;
}

export async function syncCloudConnector(connectorId: string): Promise<{
  connector: CloudConnector;
  synced_rows: number;
  ingested_amount_usd: number;
  reconciled: boolean;
}> {
  const response = await apiClient.post(`/connectors/${connectorId}/sync`);
  return response.data;
}

export async function deleteCloudConnector(connectorId: string): Promise<void> {
  await apiClient.delete(`/connectors/${connectorId}`);
}

export async function dispatchInvestigationPr(investigationId: string): Promise<GitOpsPrResult> {
  const response = await apiClient.post<GitOpsPrResult>(
    `/investigations/${investigationId}/dispatch-pr`
  );
  return response.data;
}
