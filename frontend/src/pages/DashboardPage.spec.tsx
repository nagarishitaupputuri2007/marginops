import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { DashboardPage } from './DashboardPage';

const apiMocks = vi.hoisted(() => ({
  fetchKpiSummary: vi.fn(),
  fetchHealth: vi.fn(),
  fetchSpendForecast: vi.fn(),
  fetchCostExplorer: vi.fn(),
  fetchUnitEconomics: vi.fn(),
  fetchAnomalies: vi.fn(),
  fetchCloudConnectors: vi.fn(),
  updateMonthlyBudget: vi.fn(),
}));

vi.mock('@/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api')>();
  return {
    ...actual,
    ...apiMocks,
  };
});

function renderDashboard() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.fetchHealth.mockResolvedValue({
      status: 'healthy',
      app: 'MarginOps',
      version: '1.0.0',
      environment: 'test',
      timestamp: '2026-08-01T00:00:00Z',
      dependencies: {
        postgres: { status: 'connected', latency_ms: 2.1 },
        mongodb: { status: 'connected', latency_ms: 3.4 },
        redis: { status: 'connected', latency_ms: 0.9 },
      },
    });
    apiMocks.fetchSpendForecast.mockResolvedValue({
      historical: [],
      forecast: [],
      forecast_total_14d: 4200,
      model_name: 'Holt Linear',
    });
    apiMocks.fetchCostExplorer.mockResolvedValue({
      total_items: 0,
      page: 1,
      limit: 20,
      total_pages: 1,
      items: [],
      daily_time_series: [],
    });
    apiMocks.fetchUnitEconomics.mockResolvedValue({
      features: [],
      summary: { total_revenue: 10000, total_cogs: 3000, blended_margin_percent: 70 },
    });
    apiMocks.fetchAnomalies.mockResolvedValue({
      anomalies_detected_count: 1,
      total_cost_impact: 320,
      anomalies: [],
    });
    apiMocks.fetchCloudConnectors.mockResolvedValue({
      connectors: [{ id: 'conn-1', provider: 'AWS', name: 'Prod AWS' }],
      plan_id: 'enterprise',
      account_limit: 50,
    });
  });

  it('renders KPI summary metrics and reconciliation delta', async () => {
    apiMocks.fetchKpiSummary.mockResolvedValue({
      organization_id: 'org-1',
      organization_name: 'Acme Cloud AI',
      total_net_spend: 13095.41,
      mtd_spend: 6500,
      monthly_budget: 15000,
      burn_rate_percent: 43.3,
      budget_exceeded: false,
      projected_budget_variance: -1200,
      projected_monthly_spend: 13800,
      trend_direction: 'up',
      blended_gross_margin_percent: 72.4,
      active_anomalies_count: 2,
      critical_anomalies_count: 1,
      total_anomalous_impact: 450,
      total_records_ingested: 1200,
      providers_breakdown: [
        { provider: 'AWS', amount: 8000, share_percent: 61.1 },
        { provider: 'GCP', amount: 3095.41, share_percent: 23.6 },
        { provider: 'Azure', amount: 2000, share_percent: 15.3 },
      ],
      reconciliation_delta: '$0.0000',
      is_reconciled: true,
    });

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText(/\$13,095\.41/)).toBeInTheDocument();
    });
    expect(screen.getByText(/1,200 reconciled items/i)).toBeInTheDocument();
    expect(screen.getByTestId('health-header-badge')).toHaveTextContent('Live Sync');
  });

  it('renders an error alert when KPI summary fails to load', async () => {
    apiMocks.fetchKpiSummary.mockRejectedValue(new Error('Network error'));

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText(/Retry/i)).toBeInTheDocument();
    });
  });
});
