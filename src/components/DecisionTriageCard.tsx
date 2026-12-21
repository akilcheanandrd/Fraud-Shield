import { useState } from 'react';
import { Gauge, RefreshCw, ShieldCheck } from 'lucide-react';
import type { DecisionTriageResult, TransactionRecord } from '../types.ts';

interface DecisionTriageCardProps {
  transaction: TransactionRecord;
}

const QUEUE_LABELS: Record<string, { label: string; color: string }> = {
  auto_clear: { label: 'Auto-Clear Queue', color: 'from-emerald-500 to-teal-500' },
  standard_review: { label: 'Standard Analyst Review', color: 'from-amber-400 to-orange-500' },
  urgent_escalation: { label: 'Urgent Escalation', color: 'from-rose-500 to-pink-600' },
  compliance_hold: { label: 'Compliance Hold', color: 'from-purple-600 to-fuchsia-600' },
  other: { label: 'Manual Routing', color: 'from-slate-500 to-slate-600' },
};

export function DecisionTriageCard({ transaction }: DecisionTriageCardProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DecisionTriageResult | null>(null);

  async function runDecisionCheck() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/transactions/${encodeURIComponent(transaction.id)}/decide`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Decision triage call failed.');
      }
      setResult(data.decision as DecisionTriageResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Gemini Decision 2 service.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/80 via-white to-cyan-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-indigo-950">
            <Gauge className="h-4 w-4 text-indigo-600" />
            Calibrated Decision Triage
          </h3>
          <p className="text-xs text-slate-600">
            Zero-token calibrated probabilities &amp; queue routing via Gemini Decision 2
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={runDecisionCheck}
          className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:opacity-95 disabled:opacity-60 whitespace-nowrap"
        >
          {loading ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              Scoring…
            </>
          ) : result ? (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              Re-score Decision
            </>
          ) : (
            <>
              <ShieldCheck className="h-3.5 w-3.5" />
              Run Decision Triage
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}

      {result ? (
        <div className="mt-4 space-y-4 border-t border-indigo-100 pt-4 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-white bg-white/90 p-3 shadow-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span className="font-semibold">Fraud Probability</span>
                <span className="font-mono font-bold text-rose-600 tabular-nums">
                  {(result.isHighRiskFraud.probability * 100).toFixed(1)}%
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-rose-600 transition-all"
                  style={{ width: `${Math.max(2, result.isHighRiskFraud.probability * 100)}%` }}
                />
              </div>
              <div className="mt-1.5 text-[11px] text-slate-500">
                Confidence {(result.isHighRiskFraud.confidence * 100).toFixed(1)}%
              </div>
            </div>

            <div className="rounded-lg border border-white bg-white/90 p-3 shadow-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span className="font-semibold">Velocity Anomaly</span>
                <span className="font-mono font-bold text-violet-700 tabular-nums">
                  {(result.velocityAnomaly.probability * 100).toFixed(1)}%
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-600 transition-all"
                  style={{ width: `${Math.max(2, result.velocityAnomaly.probability * 100)}%` }}
                />
              </div>
              <div className="mt-1.5 text-[11px] text-slate-500">
                Confidence {(result.velocityAnomaly.confidence * 100).toFixed(1)}%
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-white bg-white/90 p-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">Recommended Queue Routing</span>
              <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                {QUEUE_LABELS[result.recommendedQueue.choice]?.label || result.recommendedQueue.choice}
              </span>
            </div>
            <div className="mt-2.5 space-y-1.5">
              {Object.entries(result.recommendedQueue.probabilities)
                .sort(([, a], [, b]) => b - a)
                .map(([key, prob]) => {
                  const meta = QUEUE_LABELS[key] || { label: key, color: 'from-slate-400 to-slate-500' };
                  return (
                    <div key={key} className="space-y-0.5">
                      <div className="flex justify-between text-[11px] text-slate-600">
                        <span>{meta.label}</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {(prob * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${meta.color}`}
                          style={{ width: `${Math.max(1, prob * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          <div className="rounded-lg border border-white bg-white/90 p-3 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">Urgency Rubric Score</span>
              <span className="font-mono font-bold text-indigo-700 tabular-nums">
                {result.urgencyRubric.score.toFixed(2)} / 4.00 · {result.policyVerdict}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-600">{result.urgencyRubric.topLevelLabel}</p>
          </div>
        </div>
      ) : (
        !loading &&
        !error && (
          <p className="mt-2.5 text-xs text-slate-500">
            Score calibrated fraud probability, velocity anomaly likelihood, routing queue, and 5-level review urgency instantly.
          </p>
        )
      )}
    </section>
  );
}
