import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Mail,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Smartphone,
  X,
  XCircle,
} from 'lucide-react';
import type { AiAnalysis, TransactionRecord } from '../types.ts';
import {
  formatDateTime,
  getRiskBarColor,
  getRiskTextColor,
  getStatusStyle,
} from '../utils/format.ts';
import { useCurrency } from '../context/CurrencyContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { DecisionTriageCard } from './DecisionTriageCard.tsx';

interface TransactionDrawerProps {
  transaction: TransactionRecord | null;
  onClose: () => void;
  onTransactionUpdated: (tx: TransactionRecord) => void;
  onReviewSubmitted: (tx: TransactionRecord) => void;
  onSendEmailAlert?: (tx: TransactionRecord) => Promise<{ ok: boolean; error?: string }>;
}

export function TransactionDrawer({
  transaction,
  onClose,
  onTransactionUpdated,
  onReviewSubmitted,
  onSendEmailAlert,
}: TransactionDrawerProps) {
  const { formatMoney } = useCurrency();
  const { user, syncDecisionToCloud } = useAuth();
  const [aiLoading, setAiLoading] = useState(false);
  const [emailSending, setEmailSending] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiReport, setAiReport] = useState<AiAnalysis | null>(null);

  const [adminName, setAdminName] = useState('A. Krishnan (Lead Analyst)');
  const [reviewNotes, setReviewNotes] = useState('');
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const [reviewMessage, setReviewMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    setAiReport(transaction?.aiAnalysis ?? null);
    setAiError(null);
    setReviewMessage(null);
    setEmailFeedback(null);
    setReviewNotes('');
  }, [transaction?.id]);

  useEffect(() => {
    if (!transaction) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [transaction, onClose]);

  if (!transaction) return null;

  const statusMeta = getStatusStyle(transaction.status);

  async function runGeminiAnalysis(force = false) {
    if (!transaction) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch(`/api/transactions/${encodeURIComponent(transaction.id)}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI analysis failed.');
      }
      setAiReport(data.analysis);
      onTransactionUpdated({ ...transaction, aiAnalysis: data.analysis });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI fraud analysis service.');
    } finally {
      setAiLoading(false);
    }
  }

  async function submitDecision(
    action: 'Approve' | 'Reject' | 'Mark Legitimate' | 'Mark Fraudulent'
  ) {
    if (!transaction) return;
    setSubmittingAction(action);
    setReviewMessage(null);
    try {
      const res = await fetch(`/api/transactions/${encodeURIComponent(transaction.id)}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          adminName: adminName.trim() || 'Banking Admin',
          notes: reviewNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not record decision.');
      onReviewSubmitted(data.transaction);
      if (user) {
        void syncDecisionToCloud({
          transaction: data.transaction,
          action,
          status: data.transaction.status,
          notes: reviewNotes.trim(),
        }).catch((err) => console.warn('Cloud decision sync skipped:', err));
      }
      setReviewNotes('');
      setReviewMessage({
        type: 'ok',
        text: user
          ? `Decision recorded: ${action} → ${data.transaction.status}. Synced to SQLite & Firestore.`
          : `Decision recorded: ${action} → ${data.transaction.status}. Audit log updated.`,
      });
    } catch (err) {
      setReviewMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save administrator decision.',
      });
    } finally {
      setSubmittingAction(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Transaction Details">
      <button
        type="button"
        aria-label="Close drawer backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-[#071222]/45 backdrop-blur-[1px]"
      />
      <aside className="animate-slide-in relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-4 border-b border-indigo-400/20 bg-gradient-to-r from-indigo-950 via-violet-900 to-cyan-900 px-6 py-5 text-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className="font-mono">{transaction.id}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{transaction.customerId}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDateTime(transaction.timestamp)}</span>
            </div>
            <h2 className="mt-1.5 truncate text-lg font-semibold">
              {transaction.merchant} — {formatMoney(transaction.amount)}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span>{transaction.category}</span>
              <span aria-hidden="true">·</span>
              <span>{transaction.paymentMethod}</span>
              <span aria-hidden="true">·</span>
              <span className="text-white font-medium">{statusMeta.label}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="scroll-subtle flex-1 space-y-6 overflow-y-auto px-6 py-6">
          {/* Top Risk Score Summary */}
          <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-xs font-medium text-slate-500">Fraud Risk Score</div>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className="font-mono text-3xl font-semibold text-[#0F1E33] tabular-nums">
                  {transaction.riskScore}
                </span>
                <span className="text-sm text-slate-400">/ 100</span>
                <span className={`text-sm font-semibold ${getRiskTextColor(transaction.riskLevel)}`}>
                  {transaction.riskLevel}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Model: {transaction.mlModelVersion}
              </div>
            </div>

            <div className="w-full sm:w-56">
              <div className="mb-1.5 flex justify-between text-[11px] text-slate-500">
                <span>Low</span>
                <span>Medium</span>
                <span>High</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${transaction.riskScore}%`,
                    backgroundColor: getRiskBarColor(transaction.riskScore),
                  }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                Human approval is required before final blocking.
              </p>
              {onSendEmailAlert && (
                <button
                  type="button"
                  disabled={emailSending}
                  onClick={async () => {
                    setEmailSending(true);
                    setEmailFeedback(null);
                    const res = await onSendEmailAlert(transaction);
                    setEmailSending(false);
                    setEmailFeedback(
                      res.ok
                        ? { type: 'ok', text: 'Alert email sent with flagged reasons.' }
                        : { type: 'err', text: res.error || 'Could not send email.' }
                    );
                  }}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-rose-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs hover:opacity-95 disabled:opacity-60"
                >
                  <Mail className="h-3.5 w-3.5" />
                  {emailSending ? 'Sending Email…' : 'Email Fraud Alert'}
                </button>
              )}
              {emailFeedback && (
                <p
                  className={`mt-1 text-[11px] font-semibold ${
                    emailFeedback.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {emailFeedback.text}
                </p>
              )}
            </div>
          </div>

          {/* Behavioral Signal Telemetry */}
          <section>
            <h3 className="mb-3 text-sm font-semibold text-[#0F1E33]">Transaction Signals</h3>
            <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-y border-slate-200 py-4 text-xs sm:grid-cols-3">
              <div>
                <div className="text-slate-500">Amount vs. Avg</div>
                <div className="mt-0.5 font-mono font-medium text-[#0F1E33] tabular-nums">
                  {formatMoney(transaction.amount)} / {formatMoney(transaction.avgCustomerSpend)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Hourly Frequency</div>
                <div className="mt-0.5 font-mono font-medium text-[#0F1E33] tabular-nums">
                  {transaction.txFrequency1h} tx / 1h
                </div>
              </div>
              <div>
                <div className="text-slate-500">Rapid Burst (5m)</div>
                <div
                  className={`mt-0.5 font-mono font-medium tabular-nums ${
                    transaction.rapidBurst5m >= 3 ? 'text-[#B91C1C]' : 'text-[#0F1E33]'
                  }`}
                >
                  {transaction.rapidBurst5m} tx / 5m
                </div>
              </div>
              <div>
                <div className="flex items-center gap-1 text-slate-500">
                  <MapPin className="h-3.5 w-3.5" />
                  Location
                </div>
                <div className="mt-0.5 font-medium text-[#0F1E33]">
                  {transaction.location}, {transaction.country}
                  <span className="ml-1 font-mono font-normal text-slate-500">
                    ({transaction.distanceFromHomeKm} km)
                  </span>
                </div>
              </div>
              <div>
                <div className="flex items-center gap-1 text-slate-500">
                  <Smartphone className="h-3.5 w-3.5" />
                  Device Fingerprint
                </div>
                <div className="mt-0.5 font-mono font-medium text-[#0F1E33]">
                  {transaction.deviceId}
                  <span
                    className={`ml-1.5 font-sans font-medium ${
                      transaction.isNewDevice ? 'text-[#B45309]' : 'text-[#15803D]'
                    }`}
                  >
                    {transaction.isNewDevice ? 'New' : 'Trusted'}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-slate-500">IP / Proxy Risk</div>
                <div
                  className={`mt-0.5 font-mono font-medium tabular-nums ${
                    transaction.ipRisk >= 60 ? 'text-[#B91C1C]' : 'text-[#0F1E33]'
                  }`}
                >
                  {transaction.ipRisk} / 100
                </div>
              </div>
            </div>
          </section>

          {/* ML Feature Contributions */}
          <section>
            <h3 className="mb-3 text-sm font-semibold text-[#0F1E33]">
              Explainable Model Breakdown
            </h3>
            <div className="space-y-3">
              {transaction.featureContributions.map((fc) => (
                <div key={fc.feature} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-[#0F1E33]">{fc.label}</span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums">
                      {fc.signalValue} · +{fc.contribution.toFixed(1)} pts
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(4, Math.min(100, fc.normalizedValue * 100))}%`,
                        backgroundColor:
                          fc.severity === 'high'
                            ? '#DC2626'
                            : fc.severity === 'elevated'
                              ? '#D97706'
                              : '#1E3A5F',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
              {transaction.flaggedReasons.map((reason) => (
                <li key={reason} className="flex items-start gap-2">
                  <AlertTriangle
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      transaction.riskLevel === 'High Risk'
                        ? 'text-[#DC2626]'
                        : transaction.riskLevel === 'Medium Risk'
                          ? 'text-[#D97706]'
                          : 'text-[#16A34A]'
                    }`}
                  />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Gemini Decision 2 Calibrated Triage */}
          <DecisionTriageCard transaction={transaction} />

          {/* Google Gemini AI Fraud Investigation */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0F1E33]">
                  <Sparkles className="h-4 w-4 text-[#1D4ED8]" />
                  AI Fraud Investigation Briefing
                </h3>
                <p className="text-xs text-slate-500">
                  Powered by Google Gemini API · Evidence-grounded explanation for analysts
                </p>
              </div>
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => runGeminiAnalysis(Boolean(aiReport))}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0B192C] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1A365D] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {aiLoading ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    Analyzing…
                  </>
                ) : aiReport ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Re-run Analysis
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Analyze with AI
                  </>
                )}
              </button>
            </div>

            {aiError && (
              <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800">
                {aiError}
              </div>
            )}

            {aiReport ? (
              <div className="mt-4 space-y-4 border-t border-slate-100 pt-4 text-xs text-slate-700">
                <div>
                  <div className="mb-1 font-semibold text-[#0F1E33]">Executive Summary</div>
                  <p className="leading-relaxed text-slate-700">{aiReport.summary}</p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1.5 font-semibold text-[#0F1E33]">Why Flagged</div>
                    <ul className="space-y-1 text-slate-600">
                      {aiReport.whyFlagged.map((item, i) => (
                        <li key={i} className="leading-relaxed">
                          • {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="mb-1.5 font-semibold text-[#0F1E33]">Unusual Patterns</div>
                    <ul className="space-y-1 text-slate-600">
                      {aiReport.unusualPatterns.map((item, i) => (
                        <li key={i} className="leading-relaxed">
                          • {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#0F1E33]">
                      Suggested Action: {aiReport.recommendation.action}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Confidence: {aiReport.recommendation.confidence} · Advisory only
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">{aiReport.recommendation.rationale}</p>
                </div>

                <div>
                  <div className="mb-1.5 font-semibold text-[#0F1E33]">Verification Checklist</div>
                  <ol className="list-decimal space-y-1 pl-4 text-slate-600">
                    {aiReport.investigationSteps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>

                <div className="text-[11px] text-slate-400">
                  Generated {formatDateTime(aiReport.analyzedAt)} · Synthetic data demonstration
                </div>
              </div>
            ) : (
              !aiLoading &&
              !aiError && (
                <p className="mt-3 text-xs text-slate-500">
                  Click &ldquo;Analyze with AI&rdquo; to generate a structured fraud investigation
                  summary, anomaly explanation, and recommended analyst action.
                </p>
              )
            )}
          </section>

          {/* Human-in-the-Loop Admin Decision Panel */}
          <section className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4">
            <h3 className="text-sm font-semibold text-[#0F1E33]">Administrator Decision</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              All consequential actions require explicit human review and are recorded in the Audit Log.
            </p>

            {transaction.reviewedBy && (
              <div className="mt-2.5 text-xs text-slate-600">
                Last reviewed by <span className="font-medium text-[#0F1E33]">{transaction.reviewedBy}</span>
                {transaction.reviewedAt ? ` · ${formatDateTime(transaction.reviewedAt)}` : ''}
              </div>
            )}

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="mb-1 block font-medium text-slate-600">Reviewer Name</span>
                <input
                  type="text"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F1E33] focus:border-[#0B192C] focus:outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="mb-1 block font-medium text-slate-600">Investigation Notes</span>
                <input
                  type="text"
                  placeholder="Optional reason or verification result"
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F1E33] focus:border-[#0B192C] focus:outline-none"
                />
              </label>
            </div>

            {reviewMessage && (
              <div
                className={`mt-3 rounded-md px-3 py-2 text-xs ${
                  reviewMessage.type === 'ok'
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border border-red-200 bg-red-50 text-red-800'
                }`}
              >
                {reviewMessage.text}
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <button
                type="button"
                disabled={submittingAction !== null}
                onClick={() => submitDecision('Approve')}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-blue-200 bg-white px-3 py-2 text-xs font-medium text-[#1E40AF] transition-colors hover:bg-blue-50 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Approve
              </button>
              <button
                type="button"
                disabled={submittingAction !== null}
                onClick={() => submitDecision('Mark Legitimate')}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-[#166534] transition-colors hover:bg-emerald-50 disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Legitimate
              </button>
              <button
                type="button"
                disabled={submittingAction !== null}
                onClick={() => submitDecision('Reject')}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-amber-200 bg-white px-3 py-2 text-xs font-medium text-[#92400E] transition-colors hover:bg-amber-50 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                Reject
              </button>
              <button
                type="button"
                disabled={submittingAction !== null}
                onClick={() => submitDecision('Mark Fraudulent')}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#B91C1C] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#991B1B] disabled:opacity-50"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Block Fraud
              </button>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}
