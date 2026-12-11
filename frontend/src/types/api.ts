export type DependencyConnectionStatus = 'connected' | 'unreachable';

export interface DependencyHealth {
  status: DependencyConnectionStatus | string;
  latency_ms?: number | null;
  error?: string | null;
}

export interface HealthDependencies {
  postgres?: DependencyHealth;
  mongodb?: DependencyHealth;
  redis?: DependencyHealth;
  [key: string]: DependencyHealth | undefined;
}

export interface HealthResponse {
  status: 'healthy' | 'degraded' | string;
  app: string;
  version: string;
  environment: string;
  timestamp: string;
  dependencies?: HealthDependencies;
}

export interface ProviderBreakdown {
  provider: string;
  amount: number;
  share_percent: number;
}

export interface KpiSummary {
  organization_id: string;
  organization_name: string;
  total_net_spend: number;
  mtd_spend: number;
  monthly_budget: number;
  burn_rate_percent: number;
  budget_exceeded: boolean;
  projected_budget_variance: number;
  projected_monthly_spend: number;
  trend_direction: string;
  blended_gross_margin_percent: number;
  active_anomalies_count: number;
  critical_anomalies_count: number;
  total_anomalous_impact: number;
  total_records_ingested: number;
  providers_breakdown: ProviderBreakdown[];
  reconciliation_delta: string;
  is_reconciled: boolean;
  persisted_to_db?: boolean;
  alert_threshold_percent?: number;
  budget_persisted_to_db?: boolean;
}

export interface DailySpendPoint {
  date: string;
  total: number;
  AWS: number;
  GCP: number;
  Azure: number;
}

export interface BillingRecordItem {
  billing_date: string;
  cloud_provider: string;
  service_id: string;
  service_name: string;
  resource_id: string;
  workload_id?: string;
  product_feature_id?: string;
  billing_amount: number;
  is_credit: boolean;
  tags?: Record<string, any>;
}

export interface CostExplorerResponse {
  total_items: number;
  page: number;
  limit: number;
  total_pages: number;
  items: BillingRecordItem[];
  daily_time_series: DailySpendPoint[];
}

export interface FeatureAttributionItem {
  feature_id: string;
  feature_name: string;
  allocated_amount: number;
  share_percent: number;
}

export interface CostAttributionSummary {
  organization_id: string;
  total_source_amount: number;
  total_allocated_amount: number;
  total_unallocated_amount: number;
  reconciliation_delta: string;
  is_reconciled: boolean;
  allocated_items_count: number;
  unallocated_items_count: number;
  by_feature: FeatureAttributionItem[];
  algorithm: string;
  audit_guarantee: string;
}

export interface UnitCostDriver {
  id?: string;
  product_feature_id?: string;
  feature_id?: string;
  feature_name?: string;
  metric_type: string;
  unit_name: string;
  total_allocated_cost?: number;
  total_usage_units?: number;
  total_cost_usd?: number;
  total_volume?: number;
  unit_cost?: number;
  cost_per_thousand?: number;
  cost_per_million?: number;
  scaling_factor?: number;
  scaled_units?: number;
  status: string;
}

export interface FeatureGrossMargin {
  product_feature_id?: string;
  feature_id?: string;
  feature_name: string;
  feature_slug: string;
  tier: string;
  cogs_cost?: number;
  revenue?: number;
  gross_profit?: number;
  total_cost_usd?: number;
  total_revenue_usd?: number;
  gross_profit_usd?: number;
  target_gross_margin_percent?: number;
  actual_gross_margin_percent?: number;
  margin_delta_percent?: number;
  status: 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'NEGATIVE' | 'NO_REVENUE';
}

export interface UnitEconomicsReport {
  organization_id: string;
  generated_at: string;
  total_attributed_cost: number;
  total_revenue: number;
  overall_gross_margin_percent?: number;
  total_requests: number;
  total_tokens: number;
  metrics: UnitCostDriver[];
  margins: FeatureGrossMargin[];
}

export interface DetectedAnomaly {
  id: string;
  organization_id: string;
  anomaly_type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: string;
  title: string;
  description: string;
  cloud_provider: string;
  service_id: string;
  resource_id?: string;
  workload_id?: string;
  product_feature_id?: string;
  detected_date: string;
  start_date: string;
  end_date?: string;
  actual_cost: number | string;
  expected_baseline_cost: number | string;
  cost_impact: number | string;
  z_score?: number;
  percentage_increase?: number;
  evidence: Record<string, any>;
  root_cause_hint?: string;
}

export interface AnomalyDetectionSummary {
  organization_id: string;
  evaluated_records_count: number;
  evaluated_days_count: number;
  anomalies_detected_count: number;
  total_cost_impact: number | string;
  by_severity: Record<string, number>;
  by_type: Record<string, number>;
  anomalies: DetectedAnomaly[];
}

export interface ScenarioMatchResult {
  scenario_id: string;
  scenario_type: string;
  title: string;
  target_service: string;
  target_resource_id: string;
  is_detected: boolean;
  matched_anomaly?: DetectedAnomaly;
  expected_impact?: number | string;
  detected_impact?: number | string;
}

export interface BenchmarkReport {
  total_ground_truth_scenarios: number;
  true_positives: number;
  false_positives: number;
  false_negatives: number;
  precision: number;
  recall: number;
  f1_score: number;
  scenario_results: ScenarioMatchResult[];
}

export interface ForecastDataPoint {
  forecast_date: string;
  predicted_amount: number | string;
  lower_bound_80: number | string;
  upper_bound_80: number | string;
  lower_bound_95: number | string;
  upper_bound_95: number | string;
}

export interface SpendForecastReport {
  organization_id: string;
  service_id?: string;
  historical_days_evaluated: number;
  historical_daily_average: number | string;
  forecast_days: number;
  projected_total_spend: number | string;
  daily_burn_rate: number | string;
  trend_slope: number | string;
  trend_direction: string;
  budget_limit?: number | string;
  budget_exceeded: boolean;
  projected_budget_variance?: number | string;
  forecast_points: ForecastDataPoint[];
}

export interface EvidenceItem {
  id: string;
  evidence_type: string;
  source_system: string;
  metric_name: string;
  metric_value: any;
  observed_date?: string;
  citation_ref: string;
}

export interface Hypothesis {
  hypothesis_id: string;
  title: string;
  description: string;
  confidence_score: number;
  is_primary: boolean;
  supporting_evidence: string[];
}

export interface OptimizationOption {
  option_id: string;
  action_type: string;
  title: string;
  description: string;
  estimated_monthly_savings_usd: number | string;
  implementation_effort: string;
  risk_assessment: string;
  trade_offs: Record<string, any>;
  is_recommended: boolean;
}

export interface ApprovalActionCard {
  id: string;
  investigation_id: string;
  organization_id: string;
  selected_option_id: string;
  status: 'pending_approval' | 'approved' | 'rejected' | 'dismissed';
  reviewed_by?: string;
  reviewed_at?: string;
  review_notes?: string;
  audit_hash: string;
}

export interface InvestigationReport {
  id: string;
  organization_id: string;
  anomaly_id: string;
  anomaly_title: string;
  anomaly_type: string;
  status: 'triggered' | 'gathering_evidence' | 'analyzing' | 'pending_approval' | 'approved' | 'rejected' | 'dismissed';
  started_at: string;
  completed_at?: string;
  executive_summary: string;
  primary_root_cause: string;
  evidence: EvidenceItem[];
  hypotheses: Hypothesis[];
  options: OptimizationOption[];
  approval_card?: ApprovalActionCard;
}

export type UserRole = 'FINOPS_ADMIN' | 'FINOPS_ENGINEER' | 'FINANCE_VIEWER';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  organization_id: string;
  is_active: boolean;
  created_at?: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in_seconds: number;
  user: UserProfile;
}

export interface TokenUsageAudit {
  model_name: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated_cost_usd: number;
  latency_ms: number;
}

export interface RAGCitation {
  chunk_id: string;
  category?: string;
  title: string;
  source: string;
  content?: string;
  similarity_score: number;
}

export interface CronJobStatus {
  job_id: string;
  name: string;
  cron_expression: string;
  description: string;
  is_enabled: boolean;
  last_run_at?: string;
  next_run_at?: string;
  last_status: string;
  execution_count: number;
  last_duration_ms: number;
  last_result_summary: Record<string, any>;
}

export interface TelemetryAnnotation {
  id: string;
  organization_id: string;
  service_name: string;
  severity: 'info' | 'warning' | 'critical';
  note: string;
  author_email: string;
  resolved: boolean;
  created_at: string;
  updated_at: string;
}

export interface BillingPlan {
  plan_id: string;
  name: string;
  monthly_price_usd: number;
  included_cloud_accounts: number;
  features: string[];
}

export interface SubscriptionStatus {
  organization_id: string;
  plan: BillingPlan;
  status: string;
  last_payment_session_id: string;
  updated_at: string;
  persisted_to_db?: boolean;
  alert_threshold_percent?: number;
  budget_persisted_to_db?: boolean;
}

export interface CacheStats {
  redis_connected: boolean;
  active_tier: string;
  l1_hits: number;
  l2_hits: number;
  misses: number;
  total_hits: number;
  hit_rate_percent: number;
  sets: number;
  invalidations: number;
  l1_cached_keys: number;
}

export interface LedgerAnalyticsRow {
  feature_name: string;
  tier: string;
  service_id: string;
  record_count: number;
  total_spend: number;
}

export interface LedgerAnalyticsResponse {
  organization_id: string;
  join_strategy: string;
  execution_source?: string;
  rows_count: number;
  rows: LedgerAnalyticsRow[];
}

export interface SlackAlertResult {
  dispatched: boolean;
  mode: 'dry_run' | 'live_webhook';
  webhook_configured: boolean;
  status_code: number;
  payload: Record<string, any>;
}

export interface RAGRetrievalResult {
  query: string;
  total_retrieved: number;
  chunks: Array<{
    chunk_id: string;
    category: string;
    title: string;
    source: string;
    content: string;
    similarity_score: number;
  }>;
}

export interface ToolSchemaDefinition {
  type: string;
  function: {
    name: string;
    description: string;
    parameters: {
      type: string;
      properties: Record<string, { type: string; description?: string; enum?: string[] }>;
      required?: string[];
    };
  };
}

export interface BudgetConfig {
  organization_id: string;
  name: string;
  monthly_limit_usd: number;
  alert_threshold_percent: number;
  mtd_spend_usd: number;
  burn_rate_percent: number;
  budget_exceeded: boolean;
  period: string;
  persisted_to_db: boolean;
}

export interface ImportBatchRecord {
  id: string;
  source_filename: string;
  file_hash: string;
  status: string;
  valid_rows: number;
  invalid_rows: number;
  net_billing_amount: number;
  currency: string;
  persisted_to_db: boolean;
  created_at: string;
}

export interface ImportBatchesResponse {
  organization_id: string;
  total_batches: number;
  batches: ImportBatchRecord[];
}

export interface CloudConnector {
  id: string;
  organization_id: string;
  name: string;
  provider: 'AWS' | 'GCP' | 'AZURE';
  account_identifier: string;
  environment: 'production' | 'staging' | 'sandbox';
  role_arn_or_dataset: string;
  bucket_or_export_path?: string;
  status: string;
  sync_mode: string;
  last_synced_at: string | null;
  last_sync_amount_usd?: number;
  persisted_to_db: boolean;
}

export interface CloudConnectorsResponse {
  organization_id: string;
  plan_id: string;
  quota: {
    used: number;
    limit: number;
    remaining: number;
  };
  connectors: CloudConnector[];
}

export interface GitOpsPrResult {
  mode: string;
  repository: string;
  branch: string;
  file_path: string;
  pr_title: string;
  patch_content: string;
  pr_url: string | null;
  pr_number?: number;
  message: string;
}
