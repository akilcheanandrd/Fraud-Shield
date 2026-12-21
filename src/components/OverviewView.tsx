import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  CheckCircle2,
  Mic,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { AlertItem, DashboardMetrics, RiskLevel, TransactionRecord } from '../types.ts';
import {
  formatDateTime,
  formatRelativeTime,
  getRiskBarColor,
  getRiskTextColor,
  getStatusStyle,
} from '../utils/format.ts';
import { useCurrency } from '../context/CurrencyContext.tsx';
import {
  LocationRiskChart,
  RiskDistributionChart,
  ScoreHistogramChart,
  VolumeTrendChart,
} from './AnalyticsCharts.tsx';
import { FraudGlobe3D } from './FraudGlobe3D.tsx';

interface OverviewViewProps {
  metrics: DashboardMetrics;
  recentTransactions: TransactionRecord[];
  alerts: AlertItem[];
  highlightedTxId: string | null;
  liveStreaming: boolean;
  onSelectTransaction: (tx: TransactionRecord) => void;
  onSelectTransactionById: (id: string) => void;
  onAcknowledgeAlert: (alertId: number) => void;
  onAcknowledgeAll: () => void;
  onSimulateFraud: () => void;
  onNavigate: (
    view: 'transactions' | 'review' | 'simulator' | 'audit' | 'voice',
    riskFilter?: RiskLevel
  ) => void;
}

export function OverviewView({
  metrics,
  recentTransactions,
  alerts,
  highlightedTxId,
  liveStreaming,
  onSelectTransaction,
  onSelectTransactionById,
  onAcknowledgeAlert,
  onAcknowledgeAll,
  onSimulateFraud,
  onNavigate,
}: OverviewViewProps) {
  const { formatMoney, formatCompactMoney } = useCurrency();
  const safeTotal = Math.max(1, metrics.totalTransactions);
  const blockedTotal = metrics.blockedCount + metrics.rejectedCount;

  const kpis = [
    {
      label: 'Total Transactions',
      value: metrics.totalTransactions.toLocaleString(),
      sub: `${formatCompactMoney(metrics.totalVolume)} monitored`,
      pct: 100,
      gradient: 'from-indigo-500 to-cyan-500',
      tint: 'from-indigo-50 via-white to-cyan-50/70',
      border: 'border-indigo-200/70',
      icon: TrendingUp,
      iconBg: 'bg-gradient-to-br from-indigo-600 to-cyan-500 text-white shadow-sm shadow-indigo-300',
      onClick: () => onNavigate('transactions'),
    },
    {
      label: 'Legitimate',
      value: metrics.legitimateCount.toLocaleString(),
      sub: `${((metrics.legitimateCount / safeTotal) * 100).toFixed(1)}% cleared`,
      pct: (metrics.legitimateCount / safeTotal) * 100,
      gradient: 'from-emerald-500 to-teal-500',
      tint: 'from-emerald-50 via-white to-teal-50/70',
      border: 'border-emerald-200/70',
      icon: CheckCircle2,
      iconBg: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-300',
      onClick: () => onNavigate('transactions', 'Low Risk'),
    },
    {
      label: 'Suspicious',
      value: metrics.suspiciousCount.toLocaleString(),
      sub: 'Awaiting human review',
      pct: (metrics.suspiciousCount / safeTotal) * 100,
      gradient: 'from-amber-400 to-orange-500',
      tint: 'from-amber-50 via-white to-orange-50/70',
      border: 'border-amber-200/80',
      icon: AlertTriangle,
      iconBg: 'bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm shadow-amber-300',
      onClick: () => onNavigate('review'),
    },
    {
      label: 'Blocked & Rejected',
      value: blockedTotal.toLocaleString(),
      sub: `${formatCompactMoney(metrics.atRiskVolume)} protected`,
      pct: (blockedTotal / safeTotal) * 100,
      gradient: 'from-rose-500 to-pink-600',
      tint: 'from-rose-50 via-white to-pink-50/70',
      border: 'border-rose-200/80',
      icon: ShieldBan,
      iconBg: 'bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-sm shadow-rose-300',
      onClick: () => onNavigate('transactions', 'High Risk'),
    },
    {
      label: 'Fraud Detection Rate',
      value: `${metrics.fraudDetectionRate.toFixed(1)}%`,
      sub: `Avg ML score ${metrics.avgRiskScore}/100`,
      pct: Math.min(100, metrics.fraudDetectionRate * 2.2),
      gradient: 'from-violet-600 to-fuchsia-500',
      tint: 'from-violet-50 via-white to-fuchsia-50/70',
      border: 'border-violet-200/80',
      icon: ShieldCheck,
      iconBg: 'bg-gradient-to-br from-violet-600 to-fuchsia-500 text-white shadow-sm shadow-violet-300',
      onClick: () => onNavigate('simulator'),
    },
  ];

  const activeAlerts = alerts.filter((a) => !a.acknowledged).slice(0, 6);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Vibrant Gradient Command Hero Banner */}
      <section className="fs-hero-gradient relative overflow-hidden rounded-2xl text-white shadow-xl">
        <img
          src="/src/assets/images/fraudshield_hero_bg.jpg"
          alt=""
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-35 mix-blend-luminosity"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 80% 20%, rgba(34,211,238,0.28) 0%, transparent 45%), radial-gradient(circle at 18% 90%, rgba(236,72,153,0.24) 0%, transparent 42%)',
          }}
        />
        <div className="relative z-10 flex flex-col justify-between gap-6 px-6 py-7 sm:px-8 sm:py-8 lg:flex-row lg:items-end">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-cyan-200">
              {liveStreaming ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-300">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                  Live stream active
                </span>
              ) : (
                <span>Banking Risk Command Center</span>
              )}
              <span aria-hidden="true">·</span>
              <span className="text-white/90">
                {metrics.pendingReviewCount} pending human review
              </span>
            </div>
            <h2
              className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-[30px]"
              style={{ textWrap: 'balance' }}
            >
              Real-time fraud intelligence with human-in-the-loop control
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-indigo-100 sm:text-[13px]">
              Monitoring{' '}
              <span className="font-mono font-bold text-cyan-200 tabular-nums">
                {formatCompactMoney(metrics.totalVolume)}
              </span>{' '}
              in synthetic banking volume across global corridors with explainable ML, calibrated
              Decision 2 triage, 3D visualization, and Gemini live voice support.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('review')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-indigo-950 shadow-md transition-all hover:bg-cyan-50 whitespace-nowrap"
            >
              Review Flagged ({metrics.pendingReviewCount})
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onSimulateFraud}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-rose-500 px-3.5 py-2.5 text-xs font-bold text-white shadow-md transition-all hover:opacity-95 whitespace-nowrap"
            >
              <Zap className="h-3.5 w-3.5" />
              Trigger Fraud Alert
            </button>
            <button
              type="button"
              onClick={() => onNavigate('voice')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/15 px-3.5 py-2.5 text-xs font-semibold text-white backdrop-blur-sm transition-all hover:bg-white/25 whitespace-nowrap"
            >
              <Mic className="h-3.5 w-3.5 text-cyan-200" />
              Live Voice
            </button>
            <button
              type="button"
              onClick={() => onNavigate('simulator')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-white transition-all hover:bg-white/20 whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Risk Lab
            </button>
          </div>
        </div>
      </section>

      {/* Jewel-Toned Colorful KPI Strip */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={kpi.onClick}
              className={`fs-card-hover group flex flex-col justify-between rounded-2xl border bg-gradient-to-br ${kpi.tint} ${kpi.border} px-5 py-4 text-left shadow-sm`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">{kpi.label}</span>
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${kpi.iconBg}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 font-mono text-[27px] leading-none font-extrabold tracking-tight text-slate-900 tabular-nums">
                {kpi.value}
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/80 ring-1 ring-slate-200/60">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${kpi.gradient} transition-all duration-300`}
                    style={{
                      width: `${Math.max(5, Math.min(100, kpi.pct))}%`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                  <span className="truncate">{kpi.sub}</span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-indigo-600 opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Interactive 3D Global Fraud Risk Corridor Globe */}
      <section>
        <FraudGlobe3D
          transactions={recentTransactions}
          onSelectTransaction={onSelectTransaction}
          heightClass="h-[400px]"
        />
      </section>

      {/* Primary Charts Row */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="fs-surface rounded-2xl p-5 sm:p-6 lg:col-span-8">
          <VolumeTrendChart metrics={metrics} />
        </div>
        <div className="fs-surface rounded-2xl p-5 sm:p-6 lg:col-span-4">
          <RiskDistributionChart
            metrics={metrics}
            onSelectRiskTier={(tier) => onNavigate('transactions', tier)}
          />
        </div>
      </section>

      {/* Secondary Analytics Row */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="fs-surface rounded-2xl p-5 sm:p-6 lg:col-span-6">
          <ScoreHistogramChart metrics={metrics} />
        </div>
        <div className="fs-surface rounded-2xl p-5 sm:p-6 lg:col-span-6">
          <LocationRiskChart metrics={metrics} />
        </div>
      </section>

      {/* Live Transaction Stream & Fraud Alerts */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="fs-surface overflow-hidden rounded-2xl xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100/70 px-5 py-4 sm:px-6">
            <div>
              <h3 className="text-[15px] font-bold tracking-tight text-slate-900">
                Live Transaction Monitoring
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Click any row for ML breakdown, Decision 2 triage &amp; Gemini investigation
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition-colors hover:bg-indigo-100 whitespace-nowrap shrink-0"
            >
              View All
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-gradient-to-r from-indigo-50/60 to-cyan-50/50 text-[11px] font-bold text-slate-600">
                  <th className="px-6 py-2.5">Transaction</th>
                  <th className="px-3 py-2.5">Location</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5">Risk Score</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-6 py-2.5 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentTransactions.slice(0, 8).map((tx) => {
                  const statusMeta = getStatusStyle(tx.status);
                  const isNew = highlightedTxId === tx.id;
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => onSelectTransaction(tx)}
                      className={`group cursor-pointer transition-colors hover:bg-indigo-50/50 ${
                        isNew ? 'animate-row-flash' : ''
                      }`}
                    >
                      <td className="px-6 py-3.5">
                        <div className="font-mono font-bold text-slate-900 group-hover:text-indigo-700">
                          {tx.id}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {tx.customerId} · {tx.merchant}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-slate-700">
                        <div className="font-semibold">{tx.location}</div>
                        <div className="text-[11px] text-slate-400">{tx.country}</div>
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {formatMoney(tx.amount)}
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-6 font-mono font-bold tabular-nums ${getRiskTextColor(tx.riskLevel)}`}
                          >
                            {tx.riskScore}
                          </span>
                          <div className="h-2 w-14 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${tx.riskScore}%`,
                                backgroundColor: getRiskBarColor(tx.riskScore),
                              }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className={`px-3 py-3.5 font-semibold ${statusMeta.text}`}>{statusMeta.label}</td>
                      <td className="px-6 py-3.5 text-right font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTime(tx.timestamp)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Active Fraud Alerts */}
        <div className="fs-surface flex flex-col overflow-hidden rounded-2xl xl:col-span-4">
          <div className="flex items-center justify-between gap-2 border-b border-indigo-100/70 px-5 py-4">
            <div>
              <h3 className="text-[15px] font-bold tracking-tight text-slate-900">
                Active Fraud Alerts
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {activeAlerts.length} unacknowledged alert{activeAlerts.length === 1 ? '' : 's'}
              </p>
            </div>
            {activeAlerts.length > 0 && (
              <button
                type="button"
                onClick={onAcknowledgeAll}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-indigo-600 transition-colors hover:bg-indigo-50 whitespace-nowrap shrink-0"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Clear all
              </button>
            )}
          </div>

          <div className="flex-1 divide-y divide-slate-100">
            {activeAlerts.length === 0 ? (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center px-6 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-100 to-teal-100 text-emerald-700">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <p className="text-sm font-bold text-slate-900">All alerts reviewed</p>
                <p className="mt-1 text-xs text-slate-500">
                  Trigger a synthetic fraud scenario to inspect live alerting and AI triage.
                </p>
                <button
                  type="button"
                  onClick={onSimulateFraud}
                  className="mt-4 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95"
                >
                  Trigger Sample Alert
                </button>
              </div>
            ) : (
              activeAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="px-5 py-3.5 transition-colors hover:bg-indigo-50/40"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => onSelectTransactionById(alert.transactionId)}
                      className="flex min-w-0 items-start gap-2.5 text-left"
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white shadow-xs ${
                          alert.severity === 'critical'
                            ? 'bg-gradient-to-br from-rose-500 to-pink-600'
                            : 'bg-gradient-to-br from-amber-400 to-orange-500'
                        }`}
                      >
                        {alert.severity === 'critical' ? (
                          <ShieldAlert className="h-4 w-4" />
                        ) : (
                          <AlertTriangle className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900">{alert.title}</div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-600">
                          {alert.message}
                        </p>
                        <div className="mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
                          {alert.transactionId} · {formatMoney(alert.amount)} · {alert.location}{' '}
                          · {formatRelativeTime(alert.createdAt)}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAcknowledgeAlert(alert.id)}
                      className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
