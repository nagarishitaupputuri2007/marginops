import React, { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchInvestigations,
  fetchInvestigationToolSchemas,
  approveInvestigation,
  rejectInvestigation,
  dismissInvestigation,
  retrieveRagKnowledge,
  streamCopilotQuery,
} from '@/services/api';
import type { RAGCitation, RAGRetrievalResult, TokenUsageAudit } from '@/types/api';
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
} from 'lucide-react';

export const InvestigatorPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string>('');
  const [reviewerEmail, setReviewerEmail] = useState<string>('finops-lead@acme.com');
  const [reviewNotes, setReviewNotes] = useState<string>(
    'Approved per infrastructure optimization policy'
  );

  // Streaming Copilot State
  const [copilotQuery, setCopilotQuery] = useState<string>(
    'Why did AmazonBedrock inference cost spike and what FinOps standard applies?'
  );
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
  const streamAbortRef = useRef<AbortController | null>(null);

  // Collapsible RAG Vector Search & Function-Calling Inspector
  const [showInspector, setShowInspector] = useState<boolean>(false);
  const [ragQuery, setRagQuery] = useState<string>(
    'S3 lifecycle storage expiration and Glacier rules'
  );
  const [ragResults, setRagResults] = useState<RAGRetrievalResult | null>(null);
  const [ragLoading, setRagLoading] = useState<boolean>(false);

  const quickPrompts = [
    'Why did AmazonBedrock inference cost spike and what FinOps standard applies?',
    'How should we optimize S3 lifecycle tiers to eliminate telemetry storage waste?',
    'Detect idle RDS read replicas and recommend Aurora Serverless scaling thresholds.',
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

  const handleApprove = () => {
    if (!activeReport) return;
    approveMutation.mutate({
      id: activeReport.id,
      email: reviewerEmail,
      notes: reviewNotes,
    });
  };

  const handleReject = () => {
    if (!activeReport) return;
    rejectMutation.mutate({
      id: activeReport.id,
      email: reviewerEmail,
      notes: reviewNotes,
    });
  };

  const handleDismiss = () => {
    if (!activeReport) return;
    dismissMutation.mutate({
      id: activeReport.id,
      email: reviewerEmail,
      notes: reviewNotes,
    });
  };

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
            setCopilotPhase('Stream Completed');
          },
        },
        controller.signal
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setCopilotPhase('Stream stopped by operator');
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
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            AI Incident Investigator
          </h1>
          <p className="text-slate-500 text-xs mt-1">
            Root-cause analysis using read-only ledger inspection tools, RAG grounding, and human approval gates.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs shadow-2xs">
          <Lock className="h-3.5 w-3.5 text-slate-500" />
          <span className="text-slate-600">
            Policy: <span className="font-semibold text-slate-900">Human Approval Required</span>
          </span>
        </div>
      </div>

      {/* Streaming Copilot Console */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-700" />
              FinOps Investigator Copilot
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Incremental SSE diagnosis grounded with FinOps playbooks and prompt-injection checks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {copilotAudit && (
              <div className="px-3 py-1 rounded-md bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-700">
                {copilotAudit.total_tokens} tok · ${copilotAudit.estimated_cost_usd.toFixed(5)} ·{' '}
                {copilotAudit.model_name}
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowInspector((prev) => !prev)}
              className="px-3 py-1.5 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1.5 transition"
            >
              <Wrench className="h-3 w-3 text-slate-500" />
              RAG &amp; Tool Inspector
              {showInspector ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>
        </div>

        <form onSubmit={handleStreamCopilot} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={copilotQuery}
            onChange={(e) => setCopilotQuery(e.target.value)}
            placeholder="Ask about Bedrock token surges, S3 lifecycle rules, or idle RDS waste..."
            className="flex-1 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-900"
          />
          <button
            type="submit"
            disabled={isStreaming || copilotQuery.trim().length < 2}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            {isStreaming ? 'Streaming...' : 'Analyze'}
          </button>
          {isStreaming && (
            <button
              type="button"
              onClick={handleStopStream}
              className="px-3.5 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition shrink-0"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          )}
        </form>

        <div className="flex flex-wrap gap-2">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={isStreaming}
              onClick={() => setCopilotQuery(prompt)}
              className="px-2.5 py-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[11px] text-slate-600 hover:text-slate-900 transition disabled:opacity-40 text-left"
            >
              {prompt}
            </button>
          ))}
        </div>

        {copilotError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{copilotError}</span>
          </div>
        )}

        {(copilotPhase || copilotStreamText) && (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {copilotPhase && (
                <div className="text-[11px] font-mono text-slate-500">{copilotPhase}</div>
              )}
              {copilotProvider && (
                <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700">
                  {copilotProvider.provider} · {copilotProvider.stream_mode}
                </span>
              )}
            </div>
            {copilotStreamText && (
              <p className="text-slate-800 leading-relaxed">
                {copilotStreamText}
                {isStreaming && (
                  <span className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-emerald-600 animate-pulse" />
                )}
              </p>
            )}
            {(copilotCitations.length > 0 || copilotTools.length > 0) && (
              <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-2">
                {copilotTools.map((toolName) => (
                  <span
                    key={toolName}
                    className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 font-mono text-[10px] text-emerald-800"
                  >
                    tool: {toolName}()
                  </span>
                ))}
                {copilotCitations.map((cite) => (
                  <span
                    key={cite.chunk_id}
                    className="px-2.5 py-1 rounded-md bg-white border border-slate-200 font-mono text-[10px] text-slate-700"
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
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                <Search className="h-3.5 w-3.5 text-slate-500" />
                FinOps Vector Retrieval (Cosine Similarity)
              </div>
              <form onSubmit={handleRunRagSearch} className="flex gap-2">
                <input
                  type="text"
                  value={ragQuery}
                  onChange={(e) => setRagQuery(e.target.value)}
                  className="flex-1 px-3 py-1.5 rounded-md bg-white border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-slate-900"
                  placeholder="Search FinOps standards..."
                />
                <button
                  type="submit"
                  disabled={ragLoading}
                  className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-xs font-medium text-white transition disabled:opacity-50"
                >
                  {ragLoading ? 'Searching...' : 'Retrieve'}
                </button>
              </form>
              {ragResults && (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {ragResults.chunks.map((chunk) => (
                    <div
                      key={chunk.chunk_id}
                      className="p-2.5 rounded-md bg-white border border-slate-200 text-[11px] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono">
                        <span className="text-slate-900 font-semibold">{chunk.chunk_id}</span>
                        <span className="text-emerald-700 font-semibold">
                          {(chunk.similarity_score * 100).toFixed(1)}% match
                        </span>
                      </div>
                      <div className="text-slate-800 font-medium">{chunk.title}</div>
                      <p className="text-slate-500 line-clamp-2">{chunk.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                <Wrench className="h-3.5 w-3.5 text-slate-500" />
                Allowlisted Read-Only Tools ({toolSchemas?.tools.length || 0})
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {toolSchemas?.tools.map((tool) => (
                  <div
                    key={tool.function.name}
                    className="p-2.5 rounded-md bg-white border border-slate-200 text-[11px] space-y-1"
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span className="text-emerald-700 font-semibold">{tool.function.name}()</span>
                      <span className="text-[10px] text-slate-400">read-only</span>
                    </div>
                    <p className="text-slate-600 leading-snug">{tool.function.description}</p>
                    <div className="flex flex-wrap gap-1 pt-1 font-mono text-[10px] text-slate-700">
                      {Object.keys(tool.function.parameters.properties || {}).map((param) => (
                        <span
                          key={param}
                          className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200"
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

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Incident Queue */}
        <div className="lg:col-span-1 space-y-2.5">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Incident Queue ({investigations?.length || 0})
          </span>

          <div className="space-y-2">
            {isLoading ? (
              <div className="text-xs text-slate-500 p-4">Loading reports...</div>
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
                        ? 'bg-white border-slate-900 shadow-xs'
                        : 'bg-white border-slate-200/90 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="font-mono text-slate-500 uppercase text-[10px]">
                          {inv.anomaly_type}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                            status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : status === 'rejected'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {status.toUpperCase()}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-slate-900 line-clamp-2">
                        {inv.anomaly_title}
                      </span>
                      <div className="text-[10px] font-mono text-slate-400 mt-1">
                        {inv.evidence[0]?.observed_date || inv.started_at.slice(0, 10)} ·{' '}
                        {inv.evidence[0]?.citation_ref?.split(':')[1] || inv.anomaly_type}
                      </div>
                    </div>

                    <div className="text-[10px] font-mono text-slate-500 flex items-center justify-between pt-1.5 border-t border-slate-100">
                      <span>{inv.evidence.length} Evidence</span>
                      <span>{inv.options.length} Actions</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Investigation Detail View */}
        <div className="lg:col-span-3 space-y-5">
          {activeReport ? (
            <>
              <div className="p-6 rounded-xl border border-slate-200/90 bg-white space-y-4 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-mono text-slate-600 uppercase tracking-wider font-semibold flex items-center gap-1.5">
                    <Bot className="h-4 w-4 text-slate-500" />
                    Root Cause · {activeReport.anomaly_type}
                  </span>
                  <div className="text-xs text-slate-500 flex items-center gap-1.5 font-mono">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    <span>{activeReport.started_at.slice(0, 10)}</span>
                  </div>
                </div>

                <h2 className="text-base font-semibold text-slate-900">{activeReport.anomaly_title}</h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {activeReport.executive_summary}
                </p>

                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  <span className="text-slate-500 font-medium block mb-1">
                    Confirmed Primary Root Cause:
                  </span>
                  <span className="text-slate-900 font-mono text-xs font-medium">
                    {activeReport.primary_root_cause}
                  </span>
                </div>
              </div>

              {/* 5-Step Protocol */}
              <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs">
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-3">
                  Diagnostic Workflow
                </span>
                <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="font-mono text-slate-400 text-[10px]">STEP 01</span>
                    <div className="font-semibold text-slate-800 mt-1">Trigger</div>
                    <div className="text-emerald-700 text-[11px] mt-1 font-medium">Confirmed</div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="font-mono text-slate-400 text-[10px]">STEP 02</span>
                    <div className="font-semibold text-slate-800 mt-1">Evidence</div>
                    <div className="text-slate-600 text-[11px] mt-1">
                      {activeReport.evidence.length} Queries
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="font-mono text-slate-400 text-[10px]">STEP 03</span>
                    <div className="font-semibold text-slate-800 mt-1">Hypotheses</div>
                    <div className="text-slate-600 text-[11px] mt-1">
                      {activeReport.hypotheses.length} Ranked
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="font-mono text-slate-400 text-[10px]">STEP 04</span>
                    <div className="font-semibold text-slate-800 mt-1">Options</div>
                    <div className="text-slate-600 text-[11px] mt-1">
                      {activeReport.options.length} Proposed
                    </div>
                  </div>
                  <div
                    className={`p-3 rounded-lg border ${
                      activeReport.approval_card?.status === 'approved'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-slate-500">STEP 05</span>
                    <div className="font-semibold mt-1">Human Gate</div>
                    <div className="text-[11px] mt-1 font-mono font-semibold">
                      {activeReport.approval_card?.status.toUpperCase() || 'PENDING'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Evidence Citations */}
              <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-3 shadow-2xs">
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                  Forensic Citations ({activeReport.evidence.length} Records)
                </span>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {activeReport.evidence.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs font-mono space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-slate-500 text-[10px]">
                        <span>{ev.source_system}</span>
                        <span className="text-slate-700 font-semibold">{ev.evidence_type}</span>
                      </div>
                      <div className="text-slate-700 break-words">
                        <span className="text-slate-500">{ev.metric_name}: </span>
                        <span className="text-slate-900 font-semibold">
                          {typeof ev.metric_value === 'object' && ev.metric_value !== null
                            ? Object.entries(ev.metric_value)
                                .map(
                                  ([k, v]) =>
                                    `${k}: ${typeof v === 'number' ? v.toLocaleString() : String(v)}`
                                )
                                .join(' · ')
                            : String(ev.metric_value)}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 truncate" title={ev.citation_ref}>
                        Ref: {ev.citation_ref}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Competing Hypotheses */}
              <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-3 shadow-2xs">
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                  Diagnostic Hypotheses &amp; Confidence Calibration
                </span>
                <div className="space-y-2.5">
                  {activeReport.hypotheses.map((h) => (
                    <div
                      key={h.hypothesis_id}
                      className={`p-4 rounded-lg border text-xs space-y-1.5 ${
                        h.is_primary
                          ? 'bg-slate-50 border-slate-300'
                          : 'bg-slate-50/50 border-slate-200/80 opacity-80'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white text-slate-700 font-semibold border border-slate-200">
                            {h.hypothesis_id}
                          </span>
                          <span className="font-semibold text-slate-900">{h.title}</span>
                          {h.is_primary && (
                            <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                              Primary Root Cause
                            </span>
                          )}
                        </div>
                        <span className="font-mono font-semibold text-slate-700">
                          {(h.confidence_score * 100).toFixed(0)}% Confidence
                        </span>
                      </div>
                      <p className="text-slate-600 leading-relaxed">{h.description}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Formulated Remediation Choices */}
              <div className="rounded-xl border border-slate-200/90 bg-white p-5 space-y-3 shadow-2xs">
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                  Remediation Options
                </span>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeReport.options.map((opt) => (
                    <div
                      key={opt.option_id}
                      className={`p-4 rounded-xl border flex flex-col justify-between space-y-3 ${
                        opt.is_recommended
                          ? 'bg-slate-50 border-slate-300'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="font-mono text-slate-500 text-[10px]">{opt.option_id}</span>
                          {opt.is_recommended && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Recommended
                            </span>
                          )}
                        </div>
                        <h4 className="text-xs font-semibold text-slate-900">{opt.title}</h4>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          {opt.description}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-200/80 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between font-mono tabular-nums">
                          <span className="text-slate-500">Est. Savings:</span>
                          <span className="font-semibold text-emerald-700">
                            +${Number(opt.estimated_monthly_savings_usd).toFixed(2)}/mo
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500">Effort:</span>
                          <span className="font-medium text-slate-800">{opt.implementation_effort}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Approval Gate */}
              <div className="p-6 rounded-xl border border-slate-200 bg-white space-y-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <ShieldCheck className="h-5 w-5 text-slate-700" />
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Human Approval Gate</h3>
                      <p className="text-xs text-slate-500">
                        Requires explicit reviewer identity and audit signature before execution.
                      </p>
                    </div>
                  </div>

                  <span
                    className={`px-3 py-1 rounded-md text-xs font-mono font-semibold uppercase tracking-wider border ${
                      activeReport.approval_card?.status === 'approved'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : activeReport.approval_card?.status === 'rejected'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {activeReport.approval_card?.status || 'PENDING_APPROVAL'}
                  </span>
                </div>

                {activeReport.approval_card?.status === 'approved' ? (
                  <div className="p-4 rounded-lg bg-emerald-50/50 border border-emerald-200 space-y-3 text-xs">
                    <div className="flex items-center gap-2 text-emerald-800 font-semibold">
                      <CheckCircle2 className="h-4 w-4" />
                      Remediation Approved &amp; Audit-Sealed
                    </div>
                    <div className="text-slate-700">
                      Approved by:{' '}
                      <span className="font-mono text-slate-900 font-semibold">
                        {activeReport.approval_card.reviewed_by}
                      </span>
                    </div>
                    {activeReport.approval_card.review_notes && (
                      <div className="text-slate-600">
                        Notes: <i>&quot;{activeReport.approval_card.review_notes}&quot;</i>
                      </div>
                    )}
                    <div className="pt-2 border-t border-emerald-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-mono text-[11px] text-slate-600">
                      <span className="flex items-center gap-1.5">
                        <Fingerprint className="h-4 w-4 text-emerald-700" />
                        SHA-256 Audit Seal:
                      </span>
                      <span className="text-slate-900 break-all select-all font-medium">
                        {activeReport.approval_card.audit_hash}
                      </span>
                    </div>

                    <div className="pt-3 border-t border-emerald-200/80 space-y-2">
                      <div className="flex items-center justify-between text-slate-800 font-semibold">
                        <span className="flex items-center gap-1.5 text-xs">
                          <Terminal className="h-3.5 w-3.5 text-slate-500" />
                          Remediation Runbook / IaC Patch
                        </span>
                        <span className="text-[10px] text-emerald-700 font-mono">Ready</span>
                      </div>
                      <div className="p-3.5 rounded-lg bg-slate-900 text-slate-200 font-mono text-[11px] overflow-x-auto leading-relaxed">
                        {activeReport.anomaly_type === 'compute_spike' ? (
                          <div>
                            <div className="text-slate-400"># 1. Update AWS Auto-Scaling Group ceiling</div>
                            <div>aws autoscaling update-auto-scaling-group \</div>
                            <div className="pl-4 text-slate-300">--auto-scaling-group-name data-pipeline-worker-asg \</div>
                            <div className="pl-4 text-slate-300">--max-size 8 --desired-capacity 3 --region us-east-1</div>
                            <div className="text-slate-400 mt-2"># 2. Terminate runaway worker instance gracefully</div>
                            <div>aws autoscaling terminate-instance-in-auto-scaling-group \</div>
                            <div className="pl-4 text-slate-300">--instance-id i-worker-pipeline-runaway \</div>
                            <div className="pl-4 text-slate-300">--should-decrement-desired-capacity</div>
                          </div>
                        ) : activeReport.anomaly_type === 'storage_leak' ? (
                          <div>
                            <div className="text-slate-400"># Terraform: Apply 30-day lifecycle expiration rule</div>
                            <div>resource &quot;aws_s3_bucket_lifecycle_configuration&quot; &quot;telemetry_exp&quot; &#123;</div>
                            <div className="pl-4 text-slate-300">bucket = &quot;marginops-prod-raw-telemetry&quot;</div>
                            <div className="pl-4 text-slate-300">rule &#123;</div>
                            <div className="pl-8 text-slate-300">id = &quot;auto-expire-raw-after-30-days&quot;</div>
                            <div className="pl-8 text-slate-300">status = &quot;Enabled&quot;</div>
                            <div className="pl-8 text-slate-300">expiration &#123; days = 30 &#125;</div>
                            <div className="pl-4 text-slate-300">&#125;</div>
                            <div>&#125;</div>
                          </div>
                        ) : activeReport.anomaly_type === 'ai_token_surge' ? (
                          <div>
                            <div className="text-slate-400"># AI Gateway Policy: Apply reasoning depth cap &amp; prompt caching</div>
                            <div>PATCH /api/v1/agent-gateway/policy</div>
                            <div className="text-slate-300">&#123;</div>
                            <div className="pl-4 text-slate-300">&quot;max_reasoning_steps&quot;: 4,</div>
                            <div className="pl-4 text-slate-300">&quot;prompt_caching_enabled&quot;: true,</div>
                            <div className="pl-4 text-slate-300">&quot;fallback_model&quot;: &quot;anthropic.claude-3-5-haiku&quot;</div>
                            <div className="text-slate-300">&#125;</div>
                          </div>
                        ) : (
                          <div>
                            <div className="text-slate-400"># Terminate orphaned idle staging database</div>
                            <div>aws rds delete-db-instance \</div>
                            <div className="pl-4 text-slate-300">--db-instance-identifier db-marginops-staging-replica-orphaned \</div>
                            <div className="pl-4 text-slate-300">--skip-final-snapshot</div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Reviewer Email
                        </label>
                        <input
                          type="email"
                          value={reviewerEmail}
                          onChange={(e) => setReviewerEmail(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-900 font-mono"
                          placeholder="engineer@acme.com"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Decision Notes
                        </label>
                        <input
                          type="text"
                          value={reviewNotes}
                          onChange={(e) => setReviewNotes(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-900"
                          placeholder="e.g. Approved per FinOps runbook"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        onClick={handleApprove}
                        disabled={approveMutation.isPending}
                        className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 transition disabled:opacity-50"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        {approveMutation.isPending ? 'Sealing...' : 'Approve & Seal'}
                      </button>

                      <button
                        onClick={handleReject}
                        disabled={rejectMutation.isPending}
                        className="px-3.5 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-medium flex items-center gap-1.5 transition disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject
                      </button>

                      <button
                        onClick={handleDismiss}
                        disabled={dismissMutation.isPending}
                        className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition disabled:opacity-50"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="p-12 text-center text-slate-500">No incident selected.</div>
          )}
        </div>
      </div>
    </div>
  );
};
