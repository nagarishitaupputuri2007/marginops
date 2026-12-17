import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { CostExplorerPage } from './CostExplorerPage';

const apiMocks = vi.hoisted(() => ({
  fetchCostAttribution: vi.fn(),
  fetchCostExplorer: vi.fn(),
  fetchImportBatches: vi.fn(),
  fetchLedgerAnalytics: vi.fn(),
  uploadBillingFile: vi.fn(),
  downloadAuditExport: vi.fn(),
}));

vi.mock('@/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api')>();
  return {
    ...actual,
    ...apiMocks,
  };
});

function renderExplorer() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CostExplorerPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('CostExplorerPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.fetchCostAttribution.mockResolvedValue({
      total_source_amount: 125.5,
      total_allocated_amount: 125.5,
      unallocated_amount: 0,
      reconciliation_delta: '$0.0000',
      is_reconciled: true,
      by_feature: [
        {
          feature_id: 'feat-copilot',
          feature_name: 'AI Copilot',
          allocated_amount: 125.5,
          share_percent: 100,
        },
      ],
    });
    apiMocks.fetchLedgerAnalytics.mockResolvedValue({
      join_strategy: 'INNER JOIN',
      rows_count: 1,
      rows: [],
    });
    apiMocks.fetchImportBatches.mockResolvedValue({
      batches: [
        {
          id: 'batch-1',
          source_filename: 'aws_cur_aug.csv',
          file_hash: 'sha256_abc123def4567890',
          persisted_to_db: false,
          total_rows: 10,
          valid_rows: 10,
          net_billing_amount: 125.5,
        },
      ],
    });
    apiMocks.fetchCostExplorer.mockResolvedValue({
      total_items: 1,
      page: 1,
      limit: 20,
      total_pages: 1,
      items: [
        {
          billing_date: '2026-08-01',
          cloud_provider: 'AWS',
          service_id: 'AmazonBedrock',
          service_name: 'Amazon Bedrock',
          resource_id: 'bedrock-claude-3',
          workload_id: 'workload-ai',
          product_feature_id: 'feat-copilot',
          billing_amount: 125.5,
          is_credit: false,
        },
      ],
      daily_time_series: [
        { date: '2026-08-01', total: 125.5, AWS: 125.5, GCP: 0, Azure: 0 },
      ],
    });
  });

  it('renders billing line items and switches to import batches tab', async () => {
    renderExplorer();

    await waitFor(() => {
      expect(screen.getByText('Amazon Bedrock')).toBeInTheDocument();
    });

    const importsTab = screen.getByRole('button', { name: /Import History/i });
    fireEvent.click(importsTab);

    await waitFor(() => {
      expect(screen.getByText('aws_cur_aug.csv')).toBeInTheDocument();
    });
  });
});
