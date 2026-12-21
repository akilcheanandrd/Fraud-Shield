import { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AlertItem } from '../types.ts';
import { formatRelativeTime } from '../utils/format.ts';
import { useCurrency } from '../context/CurrencyContext.tsx';

interface AlertsDrawerProps {
  open: boolean;
  alerts: AlertItem[];
  onClose: () => void;
  onSelectTransactionById: (id: string) => void;
  onAcknowledgeAlert: (alertId: number) => void;
  onAcknowledgeAll: () => void;
}

export function AlertsDrawer({
  open,
  alerts,
  onClose,
  onSelectTransactionById,
  onAcknowledgeAlert,
  onAcknowledgeAll,
}: AlertsDrawerProps) {
  const { formatMoney } = useCurrency();
  const [filter, setFilter] = useState<'unread' | 'critical' | 'all'>('unread');

  if (!open) return null;

  const filtered = alerts.filter((a) => {
    if (filter === 'unread') return !a.acknowledged;
    if (filter === 'critical') return a.severity === 'critical';
    return true;
  });

  const unreadCount = alerts.filter((a) => !a.acknowledged).length;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Live Alerts Center"
    >
      <button
        type="button"
        aria-label="Close alerts center"
        onClick={onClose}
        className="fixed inset-0 bg-indigo-950/45 backdrop-blur-[1px]"
      />
      <aside className="animate-slide-in relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-indigo-400/20 bg-gradient-to-r from-indigo-950 via-violet-900 to-rose-900 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Bell className="h-5 w-5 text-amber-300" />
            <div>
              <h2 className="text-sm font-bold">Alerts Center</h2>
              <p className="text-[11px] text-indigo-100/80">
                {unreadCount} unacknowledged fraud signal{unreadCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-indigo-100 hover:bg-white/10"
            aria-label="Close drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
          <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
            {(['unread', 'critical', 'all'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-md px-2.5 py-1 font-semibold capitalize transition-colors ${
                  filter === key
                    ? 'bg-white text-indigo-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {key}
              </button>
            ))}
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onAcknowledgeAll}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          )}
        </div>

        <div className="scroll-subtle flex-1 divide-y divide-slate-100 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center px-6 text-center">
              <ShieldCheck className="h-10 w-10 text-emerald-500" />
              <p className="mt-2 text-sm font-bold text-slate-900">All caught up</p>
              <p className="mt-1 text-xs text-slate-500">
                No fraud alerts match this filter right now.
              </p>
            </div>
          ) : (
            filtered.map((alert) => (
              <div
                key={alert.id}
                className={`px-5 py-3.5 transition-colors hover:bg-indigo-50/40 ${
                  alert.acknowledged ? 'opacity-65' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTransactionById(alert.transactionId);
                      onClose();
                    }}
                    className="flex min-w-0 items-start gap-2.5 text-left"
                  >
                    <span
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white ${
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
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                        {alert.message}
                      </p>
                      <div className="mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
                        {alert.transactionId} · {formatMoney(alert.amount)} · {alert.location} ·{' '}
                        {formatRelativeTime(alert.createdAt)}
                      </div>
                    </div>
                  </button>
                  {!alert.acknowledged && (
                    <button
                      type="button"
                      onClick={() => onAcknowledgeAlert(alert.id)}
                      className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-slate-400 hover:bg-slate-200 hover:text-slate-900"
                    >
                      Dismiss
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
