import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { AiAnalysis, TransactionRecord } from '../types.ts';
import {
  formatDateTime,
  getRiskBarColor,
  getRiskTextColor,
} from '../utils/format.ts';
import { useCurrency } from '../context/CurrencyContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { DecisionTriageCard } from './DecisionTriageCard.tsx';

interface ReviewQueueViewProps {
  refreshToken: number;
  onReviewCompleted: (tx: TransactionRecord) => void;
  onSimulateFraud: () => void;
}

export function ReviewQueueView({
  refreshToken,
  onReviewCompleted,
  onSimulateFraud,
}: ReviewQueueViewProps) {
  const { formatMoney } = useCurrency();
  const { user, syncDecisionToCloud } = useAuth();
  const [queue, setQueue] = useState<TransactionRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [adminName, setAdminName] = useState('A. Krishnan (Lead Analyst)');
  const [notes, setNotes] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch('/api/transactions?status=Suspicious&sortBy=riskScore&sortDir=desc&limit=100');
        const data = await res.json();
        if (active && res.ok) {
          const rows: TransactionRecord[] = data.items || [];
          setQueue(rows);
          setSelectedId((prev) => (prev && rows.some((r) => r.id === prev) ? prev : rows[0]?.id ?? null));
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [refreshToken]);

  const selected = queue.find((t) => t.id === selectedId) || null;

  useEffect(() => {
    setNotes('');
    setAiError(null);
  }, [selectedId]);

  async function runAiAnalysis(tx: TransactionRecord, force = false) {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch(`/api/transactions/${encodeURIComponent(tx.id)}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI analysis failed.');
      const analysis: AiAnalysis = data.analysis;
      setQueue((prev) =>
        prev.map((item) => (item.id === tx.id ? { ...item, aiAnalysis: analysis } : item))
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to complete AI analysis.');
    } finally {
      setAiLoading(false);
    }
  }

  async function submitDecision(
    action: 'Approve' | 'Reject' | 'Mark Legitimate' | 'Mark Fraudulent'
  ) {
    if (!selected) return;
    setBusyAction(action);
    setFeedback(null);
    try {
      const res = await fetch(`/api/transactions/${encodeURIComponent(selected.id)}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          adminName: adminName.trim() || 'Banking Admin',
          notes: notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not record decision.');

      const remaining = queue.filter((t) => t.id !== selected.id);
      setQueue(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      if (user) {
        void syncDecisionToCloud({
          transaction: data.transaction,
          action,
          status: data.transaction.status,
          notes: notes.trim(),
        }).catch((err) => console.warn('Cloud decision sync skipped:', err));
      }
      setNotes('');
      setFeedback({
        type: 'ok',
        text: user
          ? `${selected.id}: ${action} recorded as ${data.transaction.status}. Synced to SQLite & Firestore.`
          : `${selected.id}: ${action} recorded as ${data.transaction.status}. Logged in Audit History.`,
      });
      onReviewCompleted(data.transaction);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save decision.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-4 animate-fade-in">
      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Pane: Pending Suspicious Cases */}
        <section className="flex flex-col fs-surface rounded-xl lg:col-span-4">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-[15px] font-semibold text-[#0F1E33]">Suspicious Review Queue</h2>
            <p className="text-xs text-slate-500">
              {queue.length} transaction{queue.length === 1 ? '' : 's'} awaiting human approval
            </p>
          </div>

          <div className="scroll-subtle max-h-[640px] flex-1 divide-y divide-slate-100 overflow-y-auto">
            {loading && queue.length === 0 ? (
              <div className="space-y-3 p-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-14 animate-pulse rounded bg-slate-100" />
                ))}
              </div>
            ) : queue.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <p className="text-sm font-medium text-[#0F1E33]">Review queue is clear</p>
                <p className="mt-1 text-xs text-slate-500">
                  Every suspicious transaction has been reviewed by an administrator.
                </p>
                <button
                  type="button"
                  onClick={onSimulateFraud}
                  className="mt-4 rounded-md bg-[#0B192C] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1A365D]"
                >
                  Simulate Flagged Case
                </button>
              </div>
            ) : (
              queue.map((tx) => {
                const isSelected = tx.id === selectedId;
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => setSelectedId(tx.id)}
                    className={`block w-full px-5 py-3.5 text-left transition-colors ${
                      isSelected ? 'bg-[#EEF3FA]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#0F1E33]">{tx.id}</span>
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${getRiskTextColor(tx.riskLevel)}`}
                      >
                        {tx.riskScore}/100
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-slate-700">{tx.merchant}</span>
                      <span className="shrink-0 font-mono text-[#0F1E33] tabular-nums">
                        {formatMoney(tx.amount)}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {tx.location} · {tx.customerId} · {formatDateTime(tx.timestamp)}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Pane: Active Investigation Workbench */}
        <section className="fs-surface rounded-xl lg:col-span-8">
          {!selected ? (
            <div className="flex h-full min-h-[360px] items-center justify-center p-8 text-sm text-slate-500">
              Select a suspicious transaction from the queue to inspect risk signals and record an
              administrator decision.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {/* Header with Risk Ring */}
              <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-[#F8FAFC] to-white px-6 py-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500">
                    <span className="font-semibold text-[#0B192C]">{selected.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selected.customerId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateTime(selected.timestamp)}</span>
                  </div>
                  <h3 className="mt-1 text-xl font-bold tracking-tight text-[#0F1E33]">
                    {selected.merchant} — {formatMoney(selected.amount)}
                  </h3>
                  <div className="mt-1 text-xs text-slate-600">
                    {selected.location}, {selected.country} ({selected.distanceFromHomeKm} km from
                    home) · {selected.category} · {selected.paymentMethod}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-[11px] font-medium text-slate-500">ML Assessment</div>
                    <div className={`text-xs font-bold ${getRiskTextColor(selected.riskLevel)}`}>
                      {selected.riskLevel}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                      {(selected.amount / Math.max(1, selected.avgCustomerSpend)).toFixed(1)}× avg spend
                    </div>
                  </div>
                  <div className="relative h-16 w-16 shrink-0">
                    <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
                      <circle cx="32" cy="32" r="26" fill="none" stroke="#E2E8F0" strokeWidth="6" />
                      <circle
                        cx="32"
                        cy="32"
                        r="26"
                        fill="none"
                        stroke={getRiskBarColor(selected.riskScore)}
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeDasharray={`${(selected.riskScore / 100) * (2 * Math.PI * 26)} ${2 * Math.PI * 26}`}
                      />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center font-mono text-base font-bold text-[#0F1E33] tabular-nums">
                      {selected.riskScore}
                    </div>
                  </div>
                </div>
              </div>

              {/* Signals & Reasons */}
              <div className="grid gap-6 px-6 py-5 md:grid-cols-2">
                <div>
                  <h4 className="mb-3 text-xs font-semibold text-[#0F1E33]">
                    Behavioral Anomaly Breakdown
                  </h4>
                  <div className="space-y-2.5">
                    {selected.featureContributions.slice(0, 6).map((fc) => (
                      <div key={fc.feature}>
                        <div className="mb-1 flex justify-between gap-2 text-xs">
                          <span className="text-slate-700">{fc.label}</span>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            +{fc.contribution.toFixed(1)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(4, Math.min(100, fc.normalizedValue * 100))}%`,
                              backgroundColor: getRiskBarColor(fc.normalizedValue * 100),
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h4 className="mb-3 text-xs font-semibold text-[#0F1E33]">Primary Risk Triggers</h4>
                  <ul className="space-y-2 text-xs text-slate-600">
                    {selected.flaggedReasons.map((r) => (
                      <li key={r} className="leading-relaxed">
                        • {r}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs">
                    <div>
                      <span className="text-slate-500">Customer Avg</span>
                      <div className="font-mono font-medium text-[#0F1E33] tabular-nums">
                        {formatMoney(selected.avgCustomerSpend)}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Velocity (1h / 5m)</span>
                      <div className="font-mono font-medium text-[#0F1E33] tabular-nums">
                        {selected.txFrequency1h} / {selected.rapidBurst5m}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Device</span>
                      <div className="font-medium text-[#0F1E33]">
                        {selected.isNewDevice ? 'New Unrecognized' : 'Trusted Device'}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">IP Risk Score</span>
                      <div className="font-mono font-medium text-[#0F1E33] tabular-nums">
                        {selected.ipRisk}/100
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Gemini Decision 2 Calibrated Triage */}
              <div className="px-6 pt-5">
                <DecisionTriageCard transaction={selected} />
              </div>

              {/* Gemini AI Section */}
              <div className="px-6 py-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[#0F1E33]">
                      <Sparkles className="h-4 w-4 text-[#1D4ED8]" />
                      Gemini AI Investigation Summary
                    </h4>
                    <p className="text-xs text-slate-500">
                      Generates plain-language reasoning and recommended next steps
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => runAiAnalysis(selected, Boolean(selected.aiAnalysis))}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0B192C] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1A365D] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {aiLoading ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        Analyzing…
                      </>
                    ) : selected.aiAnalysis ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5" />
                        Refresh Briefing
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        Run AI Analysis
                      </>
                    )}
                  </button>
                </div>

                {aiError && (
                  <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    {aiError}
                  </div>
                )}

                {selected.aiAnalysis && (
                  <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 text-xs">
                    <p className="leading-relaxed text-slate-700">{selected.aiAnalysis.summary}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5">
                      <span className="font-semibold text-[#0F1E33]">
                        Recommendation: {selected.aiAnalysis.recommendation.action}
                      </span>
                      <span className="text-slate-500">
                        Confidence: {selected.aiAnalysis.recommendation.confidence} · Human decision
                        required
                      </span>
                    </div>
                    <p className="text-slate-600">{selected.aiAnalysis.recommendation.rationale}</p>
                  </div>
                )}
              </div>

              {/* Decision Controls */}
              <div className="bg-[#F8FAFC] px-6 py-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-600">Administrator</span>
                    <input
                      type="text"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F1E33] focus:border-[#0B192C] focus:outline-none"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-slate-600">Decision Notes</span>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Customer outreach outcome, verification reference…"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F1E33] focus:border-[#0B192C] focus:outline-none"
                    />
                  </label>
                </div>

                <div className="mt-4 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => submitDecision('Approve')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-white px-4 py-2 text-xs font-medium text-[#1E40AF] hover:bg-blue-50 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve Transaction
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => submitDecision('Mark Legitimate')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-white px-4 py-2 text-xs font-medium text-[#166534] hover:bg-emerald-50 disabled:opacity-50"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Mark Legitimate
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => submitDecision('Reject')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-white px-4 py-2 text-xs font-medium text-[#92400E] hover:bg-amber-50 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject Transaction
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => submitDecision('Mark Fraudulent')}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#B91C1C] px-4 py-2 text-xs font-medium text-white hover:bg-[#991B1B] disabled:opacity-50"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Mark Fraudulent (Block)
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
