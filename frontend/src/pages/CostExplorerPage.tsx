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
  GitMerge,
} from 'lucide-react';

export const CostExplorerPage: React.FC = () => {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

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
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Cost Explorer</h1>
          <p className="text-slate-500 text-xs mt-1">
            Line-item multi-cloud ledger, feature allocation breakdown, and idempotent CSV ingestion.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              setUploadResult(null);
              setShowUploadModal(true);
            }}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-medium text-white flex items-center gap-2 transition shadow-2xs"
          >
            <UploadCloud className="h-3.5 w-3.5" />
            Import Billing CSV
          </button>

          <button
            onClick={() => handleExport('csv')}
            disabled={isExporting}
            className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 flex items-center gap-2 transition disabled:opacity-50 shadow-2xs"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            Export CSV
          </button>

          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
            <span className="font-mono text-[11px] text-emerald-800 font-semibold">
              Delta $0.0000
            </span>
          </div>
        </div>
      </div>

      {/* Upload Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-5 shadow-xl relative">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-5 w-5 text-slate-700" />
                <h3 className="text-sm font-semibold text-slate-900">Import Billing CSV</h3>
              </div>
              <button
                onClick={() => setShowUploadModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Upload FOCUS 1.0, AWS CUR, GCP Billing, or Azure Cost Management CSV exports. Each file is SHA-256 hashed to prevent duplicate imports.
            </p>

            <div
              onClick={() => fileInputRef.current?.click()}
              className="border border-dashed border-slate-300 hover:border-slate-500 rounded-lg p-8 text-center cursor-pointer bg-slate-50/60 hover:bg-slate-50 transition space-y-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleFileUpload}
                className="hidden"
              />
              <FileText className="h-7 w-7 text-slate-400 mx-auto" />
              <div>
                <span className="text-xs font-semibold text-slate-800 block">
                  Select a CSV billing file
                </span>
                <span className="text-[11px] text-slate-500 mt-1 block">
                  Validates rows, runs attribution, and updates anomalies
                </span>
              </div>
            </div>

            {uploadMutation.isPending && (
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                Ingesting records and reconciling attribution...
              </div>
            )}

            {uploadMutation.isError && (
              <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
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
              <div className="p-4 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs space-y-2">
                <div className="flex items-center gap-2 text-emerald-800 font-semibold">
                  <CheckCircle2 className="h-4 w-4" />
                  Dataset Imported &amp; Reconciled
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-700 pt-1">
                  <div>
                    Valid Rows: <span className="text-slate-900 font-semibold">{uploadResult.valid_rows}</span>
                  </div>
                  <div>
                    Anomalies: <span className="text-amber-700 font-semibold">{uploadResult.anomalies_detected}</span>
                  </div>
                  <div>
                    Charges: <span className="text-slate-900">${uploadResult.positive_charges.toFixed(2)}</span>
                  </div>
                  <div>
                    Credits: <span className="text-slate-900">${uploadResult.credits.toFixed(2)}</span>
                  </div>
                </div>
                <div className="text-[10px] font-mono text-slate-500 pt-1 truncate">
                  SHA-256: {uploadResult.sha256_checksum}
                </div>
              </div>
            )}

            <div className="pt-1 flex justify-end">
              <button
                onClick={() => setShowUploadModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-800 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Feature Allocation Strip */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-6 space-y-4 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Cost Allocation by Feature</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Hare-Niemeyer attribution across product features with zero penny leakage.
            </p>
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums">
            Total Allocated: ${attribution?.total_source_amount.toFixed(2)} USD
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {attribution?.by_feature.map((feat) => (
            <div
              key={feat.feature_id}
              className="p-4 rounded-lg bg-slate-50/80 border border-slate-200/80 flex flex-col justify-between"
            >
              <div>
                <span className="text-xs text-slate-500 font-medium block truncate">
                  {feat.feature_name}
                </span>
                <span className="text-xl font-semibold tracking-tight text-slate-900 mt-1 block tabular-nums">
                  ${feat.allocated_amount.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              </div>
              <div className="mt-3">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>Share</span>
                  <span className="text-slate-800 font-semibold font-mono tabular-nums">
                    {feat.share_percent}%
                  </span>
                </div>
                <div className="w-full bg-slate-200/80 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-slate-900 h-full rounded-full"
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
          <Filter className="h-4 w-4 text-slate-400" />
          <div className="flex gap-1 bg-white p-1 rounded-lg border border-slate-200 shadow-2xs">
            {providers.map((p) => (
              <button
                key={p}
                onClick={() => {
                  setSelectedProvider(p);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1 rounded-md text-xs font-medium transition ${
                  selectedProvider === p
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {p === '' ? 'All Providers' : p}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Filter by service (e.g. Bedrock, EC2)..."
            className="w-full sm:w-72 pl-9 pr-3.5 py-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-900 shadow-2xs"
          />
        </div>
      </div>

      {/* Daily Spend Breakdown Chart */}
      {explorer && explorer.daily_time_series.length > 0 && (
        <div className="rounded-xl border border-slate-200/90 bg-white p-6 space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900">
              Daily Spend Trend (Last {Math.min(40, explorer.daily_time_series.length)} Days)
            </span>
            <div className="flex items-center gap-4 text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-500" /> AWS
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-sky-500" /> GCP
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-indigo-500" /> Azure
              </span>
            </div>
          </div>
          <div className="h-28 flex items-end gap-1.5 pt-4 overflow-x-auto">
            {(() => {
              const recentSeries = explorer.daily_time_series.slice(-40);
              const maxDaily = Math.max(
                ...recentSeries.map((d) => Math.max(0, d.AWS + d.GCP + d.Azure, d.total)),
                1
              );
              return recentSeries.map((pt) => {
                const awsH = Math.max(0, (Math.max(0, pt.AWS) / maxDaily) * 100);
                const gcpH = Math.max(0, (Math.max(0, pt.GCP) / maxDaily) * 100);
                const azH = Math.max(0, (Math.max(0, pt.Azure) / maxDaily) * 100);
                const totalH = Math.max(4, Math.min(100, awsH + gcpH + azH));
                return (
                  <div
                    key={pt.date}
                    className="flex-1 h-full flex flex-col justify-end items-center group relative cursor-pointer min-w-[14px]"
                  >
                    <div
                      className="w-full flex flex-col justify-end rounded-t overflow-hidden transition-opacity group-hover:opacity-85"
                      style={{ height: `${totalH}%` }}
                    >
                      {azH > 0 && (
                        <div className="w-full bg-indigo-500" style={{ height: `${(azH / totalH) * 100}%` }} />
                      )}
                      {gcpH > 0 && (
                        <div className="w-full bg-sky-500" style={{ height: `${(gcpH / totalH) * 100}%` }} />
                      )}
                      {awsH > 0 && (
                        <div className="w-full bg-amber-500" style={{ height: `${(awsH / totalH) * 100}%` }} />
                      )}
                    </div>
                    <div className="hidden group-hover:block absolute bottom-full mb-2 bg-slate-900 text-white px-2.5 py-1.5 rounded shadow-lg text-[10px] whitespace-nowrap z-20 font-mono">
                      <div className="font-semibold text-slate-200">{pt.date}</div>
                      <div>Total: ${pt.total.toFixed(2)}</div>
                      <div className="text-slate-300">
                        AWS ${pt.AWS.toFixed(0)} · GCP ${pt.GCP.toFixed(0)} · AZ ${pt.Azure.toFixed(0)}
                      </div>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {/* Normalized Records Table */}
      <div className="rounded-xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-900">
            Billing Line Items ({explorer?.total_items.toLocaleString()} records)
          </span>
          <span className="text-xs text-slate-500 font-mono">
            Page {explorer?.page} of {explorer?.total_pages}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold text-[11px]">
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
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500 font-sans">
                    Loading billing records...
                  </td>
                </tr>
              ) : explorer?.items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500 font-sans">
                    No matching billing records found.
                  </td>
                </tr>
              ) : (
                explorer?.items.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/80 transition">
                    <td className="px-5 py-3 text-slate-500">{item.billing_date}</td>
                    <td className="px-4 py-3 font-sans">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          item.cloud_provider === 'AWS'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : item.cloud_provider === 'GCP'
                            ? 'bg-sky-50 text-sky-800 border-sky-200'
                            : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                        }`}
                      >
                        {item.cloud_provider}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-sans font-medium text-slate-900">
                      {item.service_name}
                    </td>
                    <td
                      className="px-4 py-3 text-slate-500 text-[11px] truncate max-w-[200px]"
                      title={item.resource_id}
                    >
                      {item.resource_id}
                    </td>
                    <td className="px-4 py-3 font-sans text-slate-500 text-[11px]">
                      {item.workload_id || 'unassigned'}
                    </td>
                    <td className="px-4 py-3 font-sans text-slate-700 text-[11px]">
                      {item.product_feature_id || 'shared'}
                    </td>
                    <td className="px-5 py-3 text-right font-semibold">
                      {item.is_credit ? (
                        <span className="text-emerald-700">
                          -${Math.abs(item.billing_amount).toFixed(4)}
                        </span>
                      ) : (
                        <span className="text-slate-900">${item.billing_amount.toFixed(4)}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 flex items-center justify-between text-xs bg-slate-50/50">
          <button
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 transition"
          >
            <ChevronLeft className="h-4 w-4" /> Previous
          </button>
          <span className="text-slate-500 font-mono">
            Page {currentPage} of {explorer?.total_pages || 1}
          </span>
          <button
            disabled={!explorer || currentPage >= explorer.total_pages}
            onClick={() => setCurrentPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 transition"
          >
            Next <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Relational SQL JOIN Rollup & Ingestion Batches Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {ledgerAnalytics && ledgerAnalytics.rows.length > 0 && (
          <div className="rounded-xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <GitMerge className="h-3.5 w-3.5 text-slate-400" />
                  Feature &amp; Service Spend Rollup
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5 font-mono truncate max-w-[260px]">
                  {ledgerAnalytics.join_strategy}
                </p>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                  ledgerAnalytics.execution_source === 'postgresql_sql_join'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {ledgerAnalytics.execution_source === 'postgresql_sql_join'
                  ? 'PostgreSQL JOIN'
                  : 'In-Memory'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold text-[10px]">
                  <tr>
                    <th className="px-4 py-2.5">Feature</th>
                    <th className="px-4 py-2.5">Service</th>
                    <th className="px-4 py-2.5 text-right">Rows</th>
                    <th className="px-4 py-2.5 text-right">Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {ledgerAnalytics.rows.slice(0, 8).map((row) => (
                    <tr key={`${row.feature_name}-${row.service_id}`} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-sans font-medium text-slate-900">
                        {row.feature_name}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{row.service_id}</td>
                      <td className="px-4 py-2.5 text-right text-slate-500">{row.record_count}</td>
                      <td className="px-4 py-2.5 text-right text-slate-900 font-semibold">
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
          </div>
        )}

        {importBatches && importBatches.batches.length > 0 && (
          <div className="rounded-xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <FileSpreadsheet className="h-3.5 w-3.5 text-slate-400" />
                Ingestion Batch History ({importBatches.total_batches})
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                SHA-256 checksums enforce idempotent CSV ingestion.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold text-[10px]">
                  <tr>
                    <th className="px-4 py-2.5">File</th>
                    <th className="px-4 py-2.5">Checksum</th>
                    <th className="px-4 py-2.5">Storage</th>
                    <th className="px-4 py-2.5 text-right">Net USD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {importBatches.batches.slice(0, 8).map((batch) => (
                    <tr key={batch.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-sans font-medium text-slate-900">
                        {batch.source_filename}
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-slate-500">
                        {batch.file_hash.slice(0, 12)}…
                      </td>
                      <td className="px-4 py-2.5 font-sans">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] border ${
                            batch.persisted_to_db
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {batch.persisted_to_db ? 'PostgreSQL' : 'Baseline'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-900 font-semibold">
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
          </div>
        )}
      </div>
    </div>
  );
};
