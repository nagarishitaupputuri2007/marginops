import React, { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchInvestigations,
  fetchInvestigationToolSchemas,
  approveInvestigation,
  rejectInvestigation,
  dismissInvestigation,
  dispatchInvestigationPr,
  retrieveRagKnowledge,
  streamCopilotQuery,
} from '@/services/api';
import type { GitOpsPrResult, RAGCitation, RAGRetrievalResult, TokenUsageAudit } from '@/types/api';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Lock,
  Clock,
  Fingerprint,
  Terminal,
  Bot,
  Send,
  Sparkles,
  AlertTriangle,
  Square,
  Search,
  Wrench,
  ChevronDown,
  ChevronUp,
  GitPullRequest,
  ExternalLink,
} from 'lucide-react';

export const InvestigatorPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string>('');
  const [detailTab, setDetailTab] = useState<'overview' | 'evidence' | 'remediation'>('overview');
  const [reviewerEmail, setReviewerEmail] = useState<string>('');
  const [reviewNotes, setReviewNotes] = useState<string>(
    'Approved per infrastructure optimization policy'
  );

  // Copilot Drawer & Streaming State
  const [showCopilot, setShowCopilot] = useState<boolean>(true);
  const [copilotQuery, setCopilotQuery] = useState<string>('');
  const [copilotStreamText, setCopilotStreamText] = useState<string>('');
  const [copilotPhase, setCopilotPhase] = useState<string>('');
  const [copilotCitations, setCopilotCitations] = useState<RAGCitation[]>([]);
  const [copilotTools, setCopilotTools] = useState<string[]>([]);
  const [copilotAudit, setCopilotAudit] = useState<TokenUsageAudit | null>(null);
  const [copilotProvider, setCopilotProvider] = useState<{
    provider: string;
    stream_mode: string;
  } | null>(null);
  const [copilotError, setCopilotError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [prResultById, setPrResultById] = useState<Record<string, GitOpsPrResult>>({});
  const streamAbortRef = useRef<AbortController | null>(null);

  // Collapsible RAG & Tool Inspector
  const [showInspector, setShowInspector] = useState<boolean>(false);
  const [ragQuery, setRagQuery] = useState<string>('');
  const [ragResults, setRagResults] = useState<RAGRetrievalResult | null>(null);
  const [ragLoading, setRagLoading] = useState<boolean>(false);

  const quickPrompts = [
    {
      label: 'Bedrock spike root cause',
      prompt: 'Why did AmazonBedrock inference cost spike and what FinOps standard applies?',
    },
    {
      label: 'Optimize S3 storage tiers',
      prompt: 'How should we optimize S3 lifecycle tiers to eliminate telemetry storage waste?',
    },
    {
      label: 'Idle RDS read replicas',
      prompt: 'Detect idle RDS read replicas and recommend Aurora Serverless scaling thresholds.',
    },
  ];

  const { data: investigations, isLoading } = useQuery({
    queryKey: ['investigations-list'],
    queryFn: fetchInvestigations,
  });

  const { data: toolSchemas } = useQuery({
    queryKey: ['investigation-tool-schemas'],
    queryFn: fetchInvestigationToolSchemas,
    enabled: showInspector,
  });

  const handleRunRagSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ragQuery.trim().length < 2) return;
    setRagLoading(true);
    try {
      const res = await retrieveRagKnowledge(ragQuery.trim(), 3);
      setRagResults(res);
    } finally {
      setRagLoading(false);
    }
  };

  const activeReport =
    investigations?.find((inv) => (selectedId ? inv.id === selectedId : true)) ||
    investigations?.[0];

  const approveMutation = useMutation({
    mutationFn: ({ id, email, notes }: { id: string; email: string; notes?: string }) =>
      approveInvestigation(id, email, notes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['investigations-list'] });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, email, notes }: { id: string; email: string; notes?: string }) =>
      rejectInvestigation(id, email, notes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['investigations-list'] });
    },
  });

  const dismissMutation = useMutation({
    mutationFn: ({ id, email, notes }: { id: string; email: string; notes?: string }) =>
      dismissInvestigation(id, email, notes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['investigations-list'] });
    },
  });

  const dispatchPrMutation = useMutation({
    mutationFn: (id: string) => dispatchInvestigationPr(id),
    onSuccess: (data, id) => {
      setPrResultById((prev) => ({ ...prev, [id]: data }));
    },
  });

  const handleStopStream = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
  };

  const handleStreamCopilot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (copilotQuery.trim().length < 2 || isStreaming) return;

    const controller = new AbortController();
    streamAbortRef.current = controller;

    setIsStreaming(true);
    setCopilotError(null);
    setCopilotStreamText('');
    setCopilotCitations([]);
    setCopilotTools([]);
    setCopilotAudit(null);
    setCopilotProvider(null);
    setCopilotPhase('Initializing telemetry & RAG stream...');

    try {
      await streamCopilotQuery(
        copilotQuery.trim(),
        {
          onPhase: (msg) => setCopilotPhase(msg),
          onProvider: (info) => setCopilotProvider(info),
          onTools: (tools) => setCopilotTools(tools),
          onCitations: (cites) => setCopilotCitations(cites),
          onToken: (tok) => setCopilotStreamText((prev) => prev + tok),
          onAudit: (audit) => {
            setCopilotAudit(audit);
            setCopilotPhase('Completed');
          },
        },
        controller.signal
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setCopilotPhase('Stopped by operator');
      } else {
        setCopilotError(err?.message || 'Copilot streaming query failed.');
        setCopilotPhase('');
      }
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
      }
      setIsStreaming(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
            AI Incident Investigator
          </h1>
          <p className="text-zinc-500 dark:text-zinc-400 text-xs mt-1">
            Root-cause analysis, FinOps Copilot diagnostics, and governed remediation approvals.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCopilot((p) => !p)}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#111114] hover:bg-zinc-50 dark:hover:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5 shadow-2xs transition"
          >
            <Sparkles className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
            {showCopilot ? 'Hide Copilot' : 'Ask Copilot'}
          </button>
          <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-1.5 flex items-center gap-1.5 text-xs shadow-2xs">
            <Lock className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500" />
            <span className="font-medium text-zinc-700 dark:text-zinc-300">Approval Required</span>
          </div>
        </div>
      </div>

      {/* Collapsible Copilot Console */}
      {showCopilot && (
        <div className="mo-card rounded-xl p-5 space-y-4 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Ask MarginOps Copilot</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {copilotAudit && (
                <div className="px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-800 font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
                  {copilotAudit.total_tokens} tok · ${copilotAudit.estimated_cost_usd.toFixed(5)}
                </div>
              )}
              <button
                type="button"
                onClick={() => setShowInspector((prev) => !prev)}
                className="px-2.5 py-1 rounded-md bg-white dark:bg-[#111114] hover:bg-zinc-50 dark:hover:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 inline-flex items-center gap-1 transition"
              >
                <Wrench className="h-3 w-3 text-zinc-400 dark:text-zinc-500" />
                RAG &amp; Tools
                {showInspector ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
            </div>
          </div>

          <form onSubmit={handleStreamCopilot} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={copilotQuery}
              onChange={(e) => setCopilotQuery(e.target.value)}
              placeholder="Ask about Bedrock token spikes, S3 lifecycle rules, or idle RDS replicas..."
              className="flex-1 px-3.5 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400"
            />
            <button
              type="submit"
              disabled={isStreaming || copilotQuery.trim().length < 2}
              className="px-4 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              {isStreaming ? 'Streaming...' : 'Analyze'}
            </button>
            {isStreaming && (
              <button
                type="button"
                onClick={handleStopStream}
                className="px-3.5 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/45 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-400 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition shrink-0"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </button>
            )}
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 mr-1">Try:</span>
            {quickPrompts.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={isStreaming}
                onClick={() => setCopilotQuery(item.prompt)}
                className="px-2.5 py-1 rounded-full bg-zinc-50 dark:bg-zinc-900/70 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-800/90 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 transition disabled:opacity-40"
              >
                {item.label}
              </button>
            ))}
          </div>

          {copilotError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-400 text-xs flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{copilotError}</span>
            </div>
          )}

          {(copilotPhase || copilotStreamText) && (
            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {copilotPhase && (
                  <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">{copilotPhase}</div>
                )}
                {copilotProvider && (
                  <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 font-mono text-[10px] text-zinc-700 dark:text-zinc-300">
                    {copilotProvider.provider} · {copilotProvider.stream_mode}
                  </span>
                )}
              </div>
              {copilotStreamText && (
                <p className="text-zinc-800 dark:text-zinc-200 leading-relaxed">
                  {copilotStreamText}
                  {isStreaming && (
                    <span className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-teal-700 animate-pulse" />
                  )}
                </p>
              )}
              {(copilotCitations.length > 0 || copilotTools.length > 0) && (
                <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-2">
                  {copilotTools.map((toolName) => (
                    <span
                      key={toolName}
                      className="px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/60 font-mono text-[10px] text-teal-800 dark:text-teal-300"
                    >
                      {toolName}()
                    </span>
                  ))}
                  {copilotCitations.map((cite) => (
                    <span
                      key={cite.chunk_id}
                      className="px-2.5 py-1 rounded-md bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 font-mono text-[10px] text-zinc-700 dark:text-zinc-300"
                      title={cite.source}
                    >
                      {cite.chunk_id} · {cite.title} ({(cite.similarity_score * 100).toFixed(0)}%)
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {showInspector && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Search className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                  FinOps Knowledge Vector Search
                </div>
                <form onSubmit={handleRunRagSearch} className="flex gap-2">
                  <input
                    type="text"
                    value={ragQuery}
                    onChange={(e) => setRagQuery(e.target.value)}
                    className="flex-1 px-3 py-1.5 rounded-md bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400"
                    placeholder="Search FinOps playbooks..."
                  />
                  <button
                    type="submit"
                    disabled={ragLoading}
                    className="px-3 py-1.5 rounded-md bg-zinc-950 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-xs font-medium text-white dark:text-zinc-950 transition disabled:opacity-50"
                  >
                    {ragLoading ? '...' : 'Retrieve'}
                  </button>
                </form>
                {ragResults && (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {ragResults.chunks.map((chunk) => (
                      <div
                        key={chunk.chunk_id}
                        className="p-2.5 rounded-md bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-[11px] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 font-mono">
                          <span className="text-zinc-900 dark:text-zinc-100 font-semibold">{chunk.chunk_id}</span>
                          <span className="text-teal-700 dark:text-teal-400 font-semibold">
                            {(chunk.similarity_score * 100).toFixed(1)}% match
                          </span>
                        </div>
                        <div className="text-zinc-800 dark:text-zinc-200 font-medium">{chunk.title}</div>
                        <p className="text-zinc-500 dark:text-zinc-400 line-clamp-2">{chunk.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Wrench className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                  Read-Only Inspection Tools ({toolSchemas?.tools.length || 0})
                </div>
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {toolSchemas?.tools.map((tool) => (
                    <div
                      key={tool.function.name}
                      className="p-2.5 rounded-md bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-[11px] space-y-1"
                    >
                      <div className="flex items-center justify-between font-mono">
                        <span className="text-teal-700 dark:text-teal-400 font-semibold">{tool.function.name}()</span>
                        <span className="text-[10px] text-zinc-400 dark:text-zinc-500">read-only</span>
                      </div>
                      <p className="text-zinc-600 dark:text-zinc-300 leading-snug">{tool.function.description}</p>
                      <div className="flex flex-wrap gap-1 pt-1 font-mono text-[10px] text-zinc-700 dark:text-zinc-300">
                        {Object.keys(tool.function.parameters.properties || {}).map((param) => (
                          <span
                            key={param}
                            className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-800"
                          >
                            {param}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Master-Detail Investigation Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Incident Queue */}
        <div className="lg:col-span-1 space-y-2.5">
          <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider block">
            Incidents ({investigations?.length || 0})
          </span>

          <div className="space-y-2">
            {isLoading ? (
              <div className="text-xs text-zinc-500 dark:text-zinc-400 p-4">Loading reports...</div>
            ) : (
              investigations?.map((inv) => {
                const isSelected = activeReport?.id === inv.id;
                const status = inv.approval_card?.status || inv.status;
                return (
                  <button
                    key={inv.id}
                    onClick={() => setSelectedId(inv.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition flex flex-col justify-between space-y-2 ${
                      isSelected
                        ? 'bg-white dark:bg-[#111114] border-zinc-900 shadow-xs'
                        : 'bg-white dark:bg-[#111114] border-zinc-200/90 dark:border-zinc-800 hover:border-zinc-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="font-mono text-zinc-400 dark:text-zinc-500 uppercase text-[10px]">
                          {inv.anomaly_type}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                            status === 'approved'
                              ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border-teal-200 dark:border-teal-800/60'
                              : status === 'rejected'
                              ? 'bg-rose-50 dark:bg-rose-950/45 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/60'
                              : 'bg-amber-50 dark:bg-amber-950/45 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/60'
                          }`}
                        >
                          {status.toUpperCase()}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2">
                        {inv.anomaly_title}
                      </span>
                    </div>

                    <div className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500 flex items-center justify-between pt-1.5 border-t border-zinc-100 dark:border-zinc-800/70">
                      <span>{inv.evidence.length} citations</span>
                      <span>{inv.options.length} actions</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Investigation Canvas */}
        <div className="lg:col-span-3 space-y-5">
          {activeReport ? (
            <>
              {/* Top Summary + Detail Tabs */}
              <div className="mo-card rounded-xl overflow-hidden shadow-2xs">
                <div className="p-6 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 uppercase tracking-wider font-semibold flex items-center gap-1.5">
                      <Bot className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                      {activeReport.anomaly_type}
                    </span>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 font-mono">
                      <Clock className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500" />
                      <span>{activeReport.started_at.slice(0, 10)}</span>
                    </div>
                  </div>

                  <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    {activeReport.anomaly_title}
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {activeReport.executive_summary}
                  </p>

                  <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 text-xs">
                    <span className="text-zinc-500 dark:text-zinc-400 font-medium block mb-1">Root Cause:</span>
                    <span className="text-zinc-900 dark:text-zinc-100 font-mono text-xs font-medium">
                      {activeReport.primary_root_cause}
                    </span>
                  </div>
                </div>

                {/* Detail Sub-Tabs */}
                <div className="px-6 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/60 flex gap-6 text-xs font-medium">
                  {[
                    { key: 'overview', label: 'Approval & Remediation' },
                    { key: 'evidence', label: `Evidence & Hypotheses (${activeReport.evidence.length})` },
                    { key: 'remediation', label: `Options (${activeReport.options.length})` },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setDetailTab(tab.key as any)}
                      className={`py-3 border-b-2 transition ${
                        detailTab === tab.key
                          ? 'border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-zinc-100 font-semibold'
                          : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {detailTab === 'evidence' && (
                <div className="space-y-4">
                  <div className="mo-card rounded-xl p-5 space-y-3 shadow-2xs">
                    <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider block">
                      Forensic Citations
                    </span>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {activeReport.evidence.map((ev) => (
                        <div
                          key={ev.id}
                          className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800/90 text-xs font-mono space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400 text-[10px]">
                            <span>{ev.source_system}</span>
                            <span className="text-zinc-700 dark:text-zinc-300 font-semibold">{ev.evidence_type}</span>
                          </div>
                          <div className="text-zinc-700 dark:text-zinc-300 break-words">
                            <span className="text-zinc-500 dark:text-zinc-400">{ev.metric_name}: </span>
                            <span className="text-zinc-900 dark:text-zinc-100 font-semibold">
                              {typeof ev.metric_value === 'object' && ev.metric_value !== null
                                ? Object.entries(ev.metric_value)
                                    .map(
                                      ([k, v]) =>
                                        `${k}: ${
                                          typeof v === 'number' ? v.toLocaleString() : String(v)
                                        }`
                                    )
                                    .join(' · ')
                                : String(ev.metric_value)}
                            </span>
                          </div>
                          <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate" title={ev.citation_ref}>
                            Ref: {ev.citation_ref}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mo-card rounded-xl p-5 space-y-3 shadow-2xs">
                    <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider block">
                      Ranked Hypotheses
                    </span>
                    <div className="space-y-2.5">
                      {activeReport.hypotheses.map((h) => (
                        <div
                          key={h.hypothesis_id}
                          className={`p-4 rounded-xl border text-xs space-y-1.5 ${
                            h.is_primary
                              ? 'bg-zinc-50 dark:bg-zinc-900/70 border-zinc-300 dark:border-zinc-700'
                              : 'bg-zinc-50/50 dark:bg-zinc-900/40 border-zinc-200/80 dark:border-zinc-800/90 opacity-80'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">{h.title}</span>
                              {h.is_primary && (
                                <span className="px-2 py-0.5 rounded text-[10px] bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border border-teal-200 dark:border-teal-800/60 font-semibold">
                                  Primary Cause
                                </span>
                              )}
                            </div>
                            <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                              {(h.confidence_score * 100).toFixed(0)}% Confidence
                            </span>
                          </div>
                          <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">{h.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {detailTab === 'remediation' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeReport.options.map((opt) => (
                    <div
                      key={opt.option_id}
                      className={`p-5 rounded-2xl border flex flex-col justify-between space-y-3 shadow-2xs ${
                        opt.is_recommended ? 'bg-zinc-50 dark:bg-zinc-900/70 border-zinc-300 dark:border-zinc-700' : 'bg-white dark:bg-[#111114] border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="font-mono text-zinc-500 dark:text-zinc-400 text-[10px]">{opt.option_id}</span>
                          {opt.is_recommended && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border border-teal-200 dark:border-teal-800/60">
                              Recommended
                            </span>
                          )}
                        </div>
                        <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{opt.title}</h4>
                        <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-1 leading-relaxed">
                          {opt.description}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-zinc-200/80 dark:border-zinc-800/90 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between font-mono tabular-nums">
                          <span className="text-zinc-500 dark:text-zinc-400">Est. Savings:</span>
                          <span className="font-semibold text-teal-700 dark:text-teal-400">
                            +${Number(opt.estimated_monthly_savings_usd).toFixed(2)}/mo
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-500 dark:text-zinc-400">Effort:</span>
                          <span className="font-medium text-zinc-800 dark:text-zinc-200">{opt.implementation_effort}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {detailTab === 'overview' && (
                <div className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] space-y-5 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <ShieldCheck className="h-5 w-5 text-zinc-700 dark:text-zinc-300" />
                      <div>
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Human Approval Gate</h3>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          Review and seal remediation before applying infrastructure changes.
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-3 py-1 rounded-full text-xs font-mono font-semibold uppercase tracking-wider border ${
                        activeReport.approval_card?.status === 'approved'
                          ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border-teal-200 dark:border-teal-800/60'
                          : activeReport.approval_card?.status === 'rejected'
                          ? 'bg-rose-50 dark:bg-rose-950/45 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/60'
                          : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      {activeReport.approval_card?.status || 'PENDING'}
                    </span>
                  </div>

                  {activeReport.approval_card?.status === 'approved' ? (
                    <div className="p-4 rounded-xl bg-teal-50/60 border border-teal-200 dark:border-teal-800/60 space-y-3 text-xs">
                      <div className="flex items-center gap-2 text-teal-800 dark:text-teal-300 font-semibold">
                        <CheckCircle2 className="h-4 w-4" />
                        Remediation Approved &amp; Sealed
                      </div>
                      <div className="text-zinc-700 dark:text-zinc-300">
                        Approved by:{' '}
                        <span className="font-mono text-zinc-900 dark:text-zinc-100 font-semibold">
                          {activeReport.approval_card.reviewed_by}
                        </span>
                      </div>
                      {activeReport.approval_card.review_notes && (
                        <div className="text-zinc-600 dark:text-zinc-300">
                          Notes: <i>&quot;{activeReport.approval_card.review_notes}&quot;</i>
                        </div>
                      )}
                      <div className="pt-2 border-t border-teal-200/80 dark:border-teal-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-mono text-[11px] text-zinc-600 dark:text-zinc-300">
                        <span className="flex items-center gap-1.5">
                          <Fingerprint className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                          Audit Seal:
                        </span>
                        <span className="text-zinc-900 dark:text-zinc-100 break-all select-all font-medium">
                          {activeReport.approval_card.audit_hash}
                        </span>
                      </div>

                      <div className="pt-3 border-t border-teal-200/80 dark:border-teal-800/60 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-zinc-800 dark:text-zinc-200 font-semibold">
                          <span className="flex items-center gap-1.5 text-xs">
                            <Terminal className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                            CLI / IaC Runbook &amp; GitOps PR
                          </span>
                          <button
                            type="button"
                            onClick={() => dispatchPrMutation.mutate(activeReport.id)}
                            disabled={dispatchPrMutation.isPending}
                            className="px-3 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 text-[11px] font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50"
                          >
                            <GitPullRequest className="h-3.5 w-3.5" />
                            {dispatchPrMutation.isPending ? 'Generating PR...' : 'Create Remediation PR'}
                          </button>
                        </div>

                        {prResultById[activeReport.id] && (
                          <div className="p-3.5 rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 space-y-2 text-[11px]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                {prResultById[activeReport.id].pr_title}
                              </span>
                              <span className="px-2 py-0.5 rounded font-mono text-[10px] bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border border-teal-200 dark:border-teal-800/60">
                                {prResultById[activeReport.id].mode}
                              </span>
                            </div>
                            <div className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                              Branch: {prResultById[activeReport.id].branch} · File:{' '}
                              {prResultById[activeReport.id].file_path}
                            </div>
                            {prResultById[activeReport.id].pr_url && (
                              <a
                                href={prResultById[activeReport.id].pr_url || '#'}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 font-semibold hover:underline"
                              >
                                Open Pull Request #{prResultById[activeReport.id].pr_number}{' '}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                            <pre className="p-2.5 rounded bg-zinc-900 text-zinc-200 font-mono text-[10px] overflow-x-auto">
                              {prResultById[activeReport.id].patch_content}
                            </pre>
                          </div>
                        )}

                        <div className="p-3.5 rounded-lg bg-zinc-900 text-zinc-200 font-mono text-[11px] overflow-x-auto leading-relaxed">
                          {activeReport.anomaly_type === 'compute_spike' ? (
                            <div>
                              <div className="text-zinc-400 dark:text-zinc-500"># Update Auto-Scaling ceiling</div>
                              <div>aws autoscaling update-auto-scaling-group \</div>
                              <div className="pl-4 text-zinc-300">--auto-scaling-group-name data-pipeline-worker-asg \</div>
                              <div className="pl-4 text-zinc-300">--max-size 8 --desired-capacity 3 --region us-east-1</div>
                            </div>
                          ) : activeReport.anomaly_type === 'storage_leak' ? (
                            <div>
                              <div className="text-zinc-400 dark:text-zinc-500"># Apply 30-day S3 expiration rule</div>
                              <div>resource &quot;aws_s3_bucket_lifecycle_configuration&quot; &quot;telemetry_exp&quot; &#123;</div>
                              <div className="pl-4 text-zinc-300">bucket = &quot;marginops-prod-raw-telemetry&quot;</div>
                              <div className="pl-4 text-zinc-300">rule &#123; expiration &#123; days = 30 &#125; &#125;</div>
                              <div>&#125;</div>
                            </div>
                          ) : activeReport.anomaly_type === 'ai_token_surge' ? (
                            <div>
                              <div className="text-zinc-400 dark:text-zinc-500"># Enable prompt caching &amp; reasoning cap</div>
                              <div>PATCH /api/v1/agent-gateway/policy</div>
                              <div className="text-zinc-300">&#123; &quot;max_reasoning_steps&quot;: 4, &quot;prompt_caching_enabled&quot;: true &#125;</div>
                            </div>
                          ) : (
                            <div>
                              <div className="text-zinc-400 dark:text-zinc-500"># Remove idle staging replica</div>
                              <div>aws rds delete-db-instance --db-instance-identifier db-marginops-staging-replica-orphaned --skip-final-snapshot</div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                            Reviewer Email
                          </label>
                          <input
                            type="email"
                            value={reviewerEmail}
                            onChange={(e) => setReviewerEmail(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400 font-mono"
                            placeholder="engineer@acme.com"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                            Decision Notes
                          </label>
                          <input
                            type="text"
                            value={reviewNotes}
                            onChange={(e) => setReviewNotes(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400"
                            placeholder="e.g. Approved per FinOps runbook"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          onClick={() =>
                            approveMutation.mutate({
                              id: activeReport.id,
                              email: reviewerEmail.trim() || 'finops-lead@acme.com',
                              notes: reviewNotes.trim() || 'Approved per FinOps policy',
                            })
                          }
                          disabled={approveMutation.isPending}
                          className="px-4 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 text-xs font-semibold flex items-center gap-2 transition disabled:opacity-50"
                        >
                          <ShieldCheck className="h-4 w-4" />
                          {approveMutation.isPending ? 'Sealing...' : 'Approve & Seal'}
                        </button>

                        <button
                          onClick={() =>
                            rejectMutation.mutate({
                              id: activeReport.id,
                              email: reviewerEmail.trim() || 'finops-lead@acme.com',
                              notes: reviewNotes.trim() || 'Rejected by reviewer',
                            })
                          }
                          disabled={rejectMutation.isPending}
                          className="px-3.5 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/45 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60 text-xs font-medium flex items-center gap-1.5 transition disabled:opacity-50"
                        >
                          <XCircle className="h-4 w-4" />
                          Reject
                        </button>

                        <button
                          onClick={() =>
                            dismissMutation.mutate({
                              id: activeReport.id,
                              email: reviewerEmail.trim() || 'finops-lead@acme.com',
                              notes: reviewNotes.trim() || 'Dismissed by reviewer',
                            })
                          }
                          disabled={dismissMutation.isPending}
                          className="px-3.5 py-2 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-medium transition disabled:opacity-50"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="p-12 text-center text-zinc-500 dark:text-zinc-400">No incident selected.</div>
          )}
        </div>
      </div>
    </div>
  );
};
