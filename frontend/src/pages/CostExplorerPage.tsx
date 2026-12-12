import React, { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchCostAttribution,
  fetchCostExplorer,
  fetchImportBatches,
  fetchLedgerAnalytics,
  uploadBillingFile,
  downloadAuditExport,
} from '@/services/api';
import { SpendTrendChart } from '@/components/charts/SpendTrendChart';
import {
  ShieldCheck,
  Filter,
  Search,
  ChevronLeft,
  ChevronRight,
  UploadCloud,
  Download,
  CheckCircle2,
  X,
  FileText,
  AlertCircle,
  FileSpreadsheet,
} from 'lucide-react';

export const CostExplorerPage: React.FC = () => {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<'ledger' | 'rollup' | 'imports'>('ledger');
  const [selectedProvider, setSelectedProvider] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [showUploadModal, setShowUploadModal] = useState<boolean>(false);
  const [uploadResult, setUploadResult] = useState<any>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const pageSize = 20;

  const { data: attribution } = useQuery({
    queryKey: ['cost-attribution'],
    queryFn: fetchCostAttribution,
  });

  const { data: ledgerAnalytics } = useQuery({
    queryKey: ['ledger-analytics'],
    queryFn: fetchLedgerAnalytics,
  });

  const { data: importBatches } = useQuery({
    queryKey: ['import-batches'],
    queryFn: fetchImportBatches,
  });

  const { data: explorer, isLoading } = useQuery({
    queryKey: ['cost-explorer', selectedProvider, searchTerm, currentPage],
    queryFn: () =>
      fetchCostExplorer({
        provider: selectedProvider || undefined,
        service: searchTerm || undefined,
        page: currentPage,
        limit: pageSize,
      }),
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => uploadBillingFile(file),
    onSuccess: (data) => {
      setUploadResult(data);
      queryClient.invalidateQueries({ queryKey: ['cost-attribution'] });
      queryClient.invalidateQueries({ queryKey: ['cost-explorer'] });
      queryClient.invalidateQueries({ queryKey: ['overview-daily-series'] });
      queryClient.invalidateQueries({ queryKey: ['import-batches'] });
      queryClient.invalidateQueries({ queryKey: ['ledger-analytics'] });
      queryClient.invalidateQueries({ queryKey: ['unit-economics-report'] });
      queryClient.invalidateQueries({ queryKey: ['kpi-summary'] });
      queryClient.invalidateQueries({ queryKey: ['anomalies-active'] });
    },
  });

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadMutation.mutate(file);
    }
  };

  const handleExport = async (format: 'json' | 'csv') => {
    try {
      setIsExporting(true);
      await downloadAuditExport(format);
    } finally {
      setIsExporting(false);
    }
  };

  const providers = ['', 'AWS', 'GCP', 'Azure'];

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">Cost Explorer</h1>
          <p className="text-zinc-500 dark:text-zinc-400 text-xs mt-1">
            Interactive multi-cloud spend ledger, feature attribution, and billing dataset imports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              setUploadResult(null);
              setShowUploadModal(true);
            }}
            className="px-3.5 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-xs font-medium text-white dark:text-zinc-950 flex items-center gap-2 transition shadow-2xs"
          >
            <UploadCloud className="h-3.5 w-3.5" />
            Import Billing CSV
          </button>

          <button
            onClick={() => handleExport('csv')}
            disabled={isExporting}
            className="px-3.5 py-2 rounded-lg bg-white dark:bg-[#111114] hover:bg-zinc-50 dark:hover:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-2 transition disabled:opacity-50 shadow-2xs"
          >
            <Download className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
            Export CSV
          </button>

          <div className="bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/60 rounded-lg px-3 py-1.5 flex items-center gap-1.5 text-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
            <span className="font-mono text-[11px] text-teal-800 dark:text-teal-300 font-semibold">
              100% Reconciled
            </span>
          </div>
        </div>
      </div>

      {/* Upload Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 bg-zinc-950/40 dark:bg-black/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-xl relative">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-5 w-5 text-zinc-700 dark:text-zinc-300" />
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Import Billing CSV</h3>
              </div>
              <button
                onClick={() => setShowUploadModal(false)}
                className="text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-200 p-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              Upload FOCUS 1.0, AWS CUR, GCP Billing, or Azure Cost Management CSV files. Duplicate files are automatically prevented via SHA-256 checksums.
            </p>

            <div
              onClick={() => fileInputRef.current?.click()}
              className="border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-zinc-500 rounded-xl p-8 text-center cursor-pointer bg-zinc-50/70 dark:bg-zinc-900/50 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition space-y-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleFileUpload}
                className="hidden"
              />
              <FileText className="h-7 w-7 text-zinc-400 dark:text-zinc-500 mx-auto" />
              <div>
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 block">
                  Choose a CSV file to import
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 block">
                  Validates line items, updates margins, and scans for anomalies
                </span>
              </div>
            </div>

            {uploadMutation.isPending && (
              <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-300">
                Processing dataset and updating feature margins...
              </div>
            )}

            {uploadMutation.isError && (
              <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-400 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  Upload failed:{' '}
                  {(uploadMutation.error as any)?.response?.data?.detail ||
                    (uploadMutation.error as Error)?.message ||
                    'Invalid format'}
                </span>
              </div>
            )}

            {uploadResult && (
              <div className="p-4 rounded-lg bg-teal-50/70 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/60 text-xs space-y-2">
                <div className="flex items-center gap-2 text-teal-800 dark:text-teal-300 font-semibold">
                  <CheckCircle2 className="h-4 w-4" />
                  Dataset Imported &amp; Reconciled
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 pt-1">
                  <div>
                    Valid Rows: <span className="text-zinc-900 dark:text-zinc-100 font-semibold">{uploadResult.valid_rows}</span>
                  </div>
                  <div>
                    Anomalies: <span className="text-amber-700 dark:text-amber-400 font-semibold">{uploadResult.anomalies_detected}</span>
                  </div>
                  <div>
                    Charges: <span className="text-zinc-900 dark:text-zinc-100">${uploadResult.positive_charges.toFixed(2)}</span>
                  </div>
                  <div>
                    Credits: <span className="text-zinc-900 dark:text-zinc-100">${uploadResult.credits.toFixed(2)}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="pt-1 flex justify-end">
              <button
                onClick={() => setShowUploadModal(false)}
                className="px-4 py-2 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Allocation Strip */}
      <div className="mo-card rounded-xl p-6 space-y-4 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Allocation by Product Feature</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Zero-leakage cost distribution across tracked product lines.
            </p>
          </div>
          <div className="text-xs text-zinc-600 dark:text-zinc-300 font-mono tabular-nums font-medium">
            Total: ${attribution?.total_source_amount.toFixed(2)} USD
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {attribution?.by_feature.map((feat) => (
            <div
              key={feat.feature_id}
              className="p-4 rounded-xl bg-zinc-50/80 dark:bg-zinc-900/75 border border-zinc-200/80 dark:border-zinc-800/90 flex flex-col justify-between"
            >
              <div>
                <span className="text-xs text-zinc-500 dark:text-zinc-400 font-medium block truncate">
                  {feat.feature_name}
                </span>
                <span className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 mt-1 block tabular-nums">
                  ${feat.allocated_amount.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              </div>
              <div className="mt-3">
                <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-1">
                  <span>Share</span>
                  <span className="text-zinc-800 dark:text-zinc-200 font-semibold font-mono tabular-nums">
                    {feat.share_percent}%
                  </span>
                </div>
                <div className="w-full bg-zinc-200/80 dark:bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-teal-600 dark:bg-teal-400 h-full rounded-full"
                    style={{ width: `${feat.share_percent}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <Filter className="h-4 w-4 text-zinc-400 dark:text-zinc-500" />
          <div className="flex gap-1 bg-white dark:bg-[#111114] p-1 rounded-lg border border-zinc-200 dark:border-zinc-800 shadow-2xs">
            {providers.map((p) => (
              <button
                key={p}
                onClick={() => {
                  setSelectedProvider(p);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1 rounded-md text-xs font-medium transition ${
                  selectedProvider === p
                    ? 'bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                {p === '' ? 'All Providers' : p}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-zinc-400 dark:text-zinc-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Filter by service (e.g. Bedrock, EC2)..."
            className="w-full sm:w-72 pl-9 pr-3.5 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400 shadow-2xs"
          />
        </div>
      </div>

      {/* Interactive SVG Daily Trend */}
      {explorer && explorer.daily_time_series.length > 0 && (
        <div className="mo-card rounded-xl p-6 space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
              Filtered Daily Spend ({explorer.daily_time_series.length} days)
            </span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Hover chart to inspect provider breakdown
            </span>
          </div>
          <SpendTrendChart data={explorer.daily_time_series.slice(-60)} height={210} />
        </div>
      )}

      {/* Segmented View Switcher: Transactions / Service Rollup / Import History */}
      <div className="mo-card rounded-xl overflow-hidden shadow-2xs">
        <div className="px-6 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 bg-zinc-50/50 dark:bg-zinc-900/40">
          <div className="flex gap-1 bg-zinc-200/60 p-1 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className={`px-3 py-1.5 rounded-md font-medium transition ${
                activeTab === 'ledger'
                  ? 'bg-white dark:bg-[#111114] text-zinc-900 dark:text-zinc-100 shadow-2xs'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              Line Items ({explorer?.total_items.toLocaleString() || 0})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rollup')}
              className={`px-3 py-1.5 rounded-md font-medium transition ${
                activeTab === 'rollup'
                  ? 'bg-white dark:bg-[#111114] text-zinc-900 dark:text-zinc-100 shadow-2xs'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              Service Rollup ({ledgerAnalytics?.rows_count || 0})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('imports')}
              className={`px-3 py-1.5 rounded-md font-medium transition ${
                activeTab === 'imports'
                  ? 'bg-white dark:bg-[#111114] text-zinc-900 dark:text-zinc-100 shadow-2xs'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              Import History ({importBatches?.total_batches || 0})
            </button>
          </div>

          {activeTab === 'ledger' && (
            <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
              Page {explorer?.page || 1} of {explorer?.total_pages || 1}
            </span>
          )}
        </div>

        {activeTab === 'ledger' && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-zinc-700 dark:text-zinc-300">
                <thead className="bg-zinc-50 dark:bg-zinc-900/70 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 uppercase tracking-wider font-semibold text-[11px]">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-4 py-3">Provider</th>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">Resource</th>
                    <th className="px-4 py-3">Workload</th>
                    <th className="px-4 py-3">Feature</th>
                    <th className="px-5 py-3 text-right">Amount (USD)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 font-mono tabular-nums">
                  {isLoading ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-zinc-500 dark:text-zinc-400 font-sans">
                        Loading billing records...
                      </td>
                    </tr>
                  ) : explorer?.items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-zinc-500 dark:text-zinc-400 font-sans">
                        No matching billing records found.
                      </td>
                    </tr>
                  ) : (
                    explorer?.items.map((item, idx) => (
                      <tr key={idx} className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/50 transition">
                        <td className="px-5 py-3 text-zinc-500 dark:text-zinc-400">{item.billing_date}</td>
                        <td className="px-4 py-3 font-sans">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              item.cloud_provider === 'AWS'
                                ? 'bg-amber-50 dark:bg-amber-950/45 text-amber-800 border-amber-200 dark:border-amber-800/60'
                                : item.cloud_provider === 'GCP'
                                ? 'bg-sky-50 text-sky-800 border-sky-200'
                                : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                            }`}
                          >
                            {item.cloud_provider}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-sans font-medium text-zinc-900 dark:text-zinc-100">
                          {item.service_name}
                        </td>
                        <td
                          className="px-4 py-3 text-zinc-500 dark:text-zinc-400 text-[11px] truncate max-w-[200px]"
                          title={item.resource_id}
                        >
                          {item.resource_id}
                        </td>
                        <td className="px-4 py-3 font-sans text-zinc-500 dark:text-zinc-400 text-[11px]">
                          {item.workload_id || 'unassigned'}
                        </td>
                        <td className="px-4 py-3 font-sans text-zinc-700 dark:text-zinc-300 text-[11px]">
                          {item.product_feature_id || 'shared'}
                        </td>
                        <td className="px-5 py-3 text-right font-semibold">
                          {item.is_credit ? (
                            <span className="text-teal-700 dark:text-teal-400">
                              -${Math.abs(item.billing_amount).toFixed(4)}
                            </span>
                          ) : (
                            <span className="text-zinc-900 dark:text-zinc-100">${item.billing_amount.toFixed(4)}</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-6 py-3.5 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs bg-zinc-50/50 dark:bg-zinc-900/40">
              <button
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 transition"
              >
                <ChevronLeft className="h-4 w-4" /> Previous
              </button>
              <span className="text-zinc-500 dark:text-zinc-400 font-mono">
                Page {currentPage} of {explorer?.total_pages || 1}
              </span>
              <button
                disabled={!explorer || currentPage >= explorer.total_pages}
                onClick={() => setCurrentPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 transition"
              >
                Next <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </>
        )}

        {activeTab === 'rollup' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-zinc-700 dark:text-zinc-300">
              <thead className="bg-zinc-50 dark:bg-zinc-900/70 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 uppercase tracking-wider font-semibold text-[11px]">
                <tr>
                  <th className="px-5 py-3">Product Feature</th>
                  <th className="px-4 py-3">Tier</th>
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3 text-right">Records</th>
                  <th className="px-5 py-3 text-right">Total Spend (USD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 font-mono tabular-nums">
                {ledgerAnalytics?.rows.map((row) => (
                  <tr
                    key={`${row.feature_name}-${row.service_id}`}
                    className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/50 transition"
                  >
                    <td className="px-5 py-3 font-sans font-semibold text-zinc-900 dark:text-zinc-100">
                      {row.feature_name}
                    </td>
                    <td className="px-4 py-3 font-sans uppercase text-[11px] text-zinc-500 dark:text-zinc-400">
                      {row.tier}
                    </td>
                    <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">{row.service_id}</td>
                    <td className="px-4 py-3 text-right text-zinc-500 dark:text-zinc-400">{row.record_count}</td>
                    <td className="px-5 py-3 text-right text-zinc-900 dark:text-zinc-100 font-semibold">
                      ${row.total_spend.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'imports' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-zinc-700 dark:text-zinc-300">
              <thead className="bg-zinc-50 dark:bg-zinc-900/70 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 uppercase tracking-wider font-semibold text-[11px]">
                <tr>
                  <th className="px-5 py-3">Source File</th>
                  <th className="px-4 py-3">SHA-256 Checksum</th>
                  <th className="px-4 py-3">Storage</th>
                  <th className="px-4 py-3 text-right">Valid Rows</th>
                  <th className="px-5 py-3 text-right">Net Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 font-mono tabular-nums">
                {importBatches?.batches.map((batch) => (
                  <tr key={batch.id} className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/50 transition">
                    <td className="px-5 py-3 font-sans font-semibold text-zinc-900 dark:text-zinc-100">
                      {batch.source_filename}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {batch.file_hash.slice(0, 16)}…
                    </td>
                    <td className="px-4 py-3 font-sans">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] border ${
                          batch.persisted_to_db
                            ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border-teal-200 dark:border-teal-800/60'
                            : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                        }`}
                      >
                        {batch.persisted_to_db ? 'PostgreSQL' : 'Baseline Dataset'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-zinc-600 dark:text-zinc-300">
                      {batch.valid_rows.toLocaleString()}
                    </td>
                    <td className="px-5 py-3 text-right text-zinc-900 dark:text-zinc-100 font-semibold">
                      ${batch.net_billing_amount.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
