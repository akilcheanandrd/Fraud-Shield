import { useEffect, useMemo, useState } from 'react';
import { Cloud, Database, Download, RefreshCw, Search } from 'lucide-react';
import type { AuditLogEntry } from '../types.ts';
import {
  formatDateTime,
  getStatusStyle,
  triggerCsvDownload,
} from '../utils/format.ts';
import { useCurrency } from '../context/CurrencyContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';

interface AuditLogViewProps {
  refreshToken: number;
  onSelectTransactionById: (id: string) => void;
}

const ACTION_FILTERS = ['All', 'Approve', 'Mark Legitimate', 'Reject', 'Mark Fraudulent'] as const;

export function AuditLogView({ refreshToken, onSelectTransactionById }: AuditLogViewProps) {
  const { formatMoney, currency, csvQueryParams } = useCurrency();
  const { user, syncedDecisions, refreshCloudRecords, signInWithGoogle } = useAuth();
  const [sourceTab, setSourceTab] = useState<'system' | 'cloud'>('system');
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('All');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch('/api/audit-logs');
        const data = await res.json();
        if (active && res.ok) setLogs(data.logs || []);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [refreshToken]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (actionFilter !== 'All' && entry.action !== actionFilter) return false;
      if (!q) return true;
      return (
        entry.transactionId.toLowerCase().includes(q) ||
        entry.adminName.toLowerCase().includes(q) ||
        entry.notes.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q)
      );
    });
  }, [logs, search, actionFilter]);

  const summary = useMemo(() => {
    let approved = 0;
    let blocked = 0;
    let rejected = 0;
    for (const l of logs) {
      if (l.action === 'Approve' || l.action === 'Mark Legitimate') approved++;
      else if (l.action === 'Mark Fraudulent') blocked++;
      else rejected++;
    }
    return { total: logs.length, approved, blocked, rejected };
  }, [logs]);

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Jewel-Toned KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50 via-white to-cyan-50/70 px-5 py-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">Total Decisions</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-indigo-950 tabular-nums">
            {summary.total}
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50 via-white to-teal-50/70 px-5 py-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">Approved / Legitimate</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-700 tabular-nums">
            {summary.approved}
          </div>
        </div>
        <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50 via-white to-orange-50/70 px-5 py-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">Rejected</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-amber-700 tabular-nums">
            {summary.rejected}
          </div>
        </div>
        <div className="rounded-2xl border border-rose-200/80 bg-gradient-to-br from-rose-50 via-white to-pink-50/70 px-5 py-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">Marked Fraudulent</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-rose-700 tabular-nums">
            {summary.blocked}
          </div>
        </div>
      </div>

      {/* Source Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5 rounded-xl bg-white p-1 shadow-xs ring-1 ring-indigo-100">
          <button
            type="button"
            onClick={() => setSourceTab('system')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
              sourceTab === 'system'
                ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            System Audit Log ({logs.length})
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('cloud')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
              sourceTab === 'cloud'
                ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" />
            My Cloud Decisions ({syncedDecisions.length})
          </button>
        </div>

        {sourceTab === 'cloud' && user && (
          <button
            type="button"
            onClick={() => void refreshCloudRecords()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Cloud
          </button>
        )}
      </div>

      {sourceTab === 'system' ? (
        <>
          <div className="fs-surface rounded-2xl p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 sm:max-w-sm">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search transaction ID, analyst, or notes…"
                  className="w-full rounded-xl border border-indigo-200 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => triggerCsvDownload(`/api/audit-logs/export?${csvQueryParams()}`)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-xs font-bold text-indigo-900 hover:bg-indigo-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5 text-indigo-600" />
                Export Audit CSV
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
              {ACTION_FILTERS.map((act) => (
                <button
                  key={act}
                  type="button"
                  onClick={() => setActionFilter(act)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                    actionFilter === act
                      ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-indigo-50 hover:text-indigo-900'
                  }`}
                >
                  {act}
                </button>
              ))}
            </div>
          </div>

          <div className="fs-surface overflow-hidden rounded-2xl">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-gradient-to-r from-indigo-50/70 to-cyan-50/50 text-[11px] font-bold text-slate-600">
                    <th className="px-5 py-3">Timestamp</th>
                    <th className="px-3 py-3">Transaction</th>
                    <th className="px-3 py-3">Administrator</th>
                    <th className="px-3 py-3">Decision</th>
                    <th className="px-3 py-3">Status Change</th>
                    <th className="px-3 py-3 text-right">Amount ({currency.code})</th>
                    <th className="px-5 py-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && logs.length === 0 ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i}>
                        <td colSpan={7} className="px-5 py-3">
                          <div className="h-4 animate-pulse rounded bg-slate-100" />
                        </td>
                      </tr>
                    ))
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-500">
                        No administrator audit entries match your current filter.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((entry) => {
                      const prevMeta = getStatusStyle(entry.previousStatus);
                      const nextMeta = getStatusStyle(entry.newStatus);
                      return (
                        <tr key={entry.id} className="transition-colors hover:bg-indigo-50/40">
                          <td className="px-5 py-3 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                            {formatDateTime(entry.createdAt)}
                          </td>
                          <td className="px-3 py-3">
                            <button
                              type="button"
                              onClick={() => onSelectTransactionById(entry.transactionId)}
                              className="font-mono font-bold text-indigo-700 hover:underline"
                            >
                              {entry.transactionId}
                            </button>
                          </td>
                          <td className="px-3 py-3 font-semibold text-slate-900">{entry.adminName}</td>
                          <td className="px-3 py-3 font-semibold text-slate-900">{entry.action}</td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className="text-slate-500">{prevMeta.label}</span>
                            <span className="mx-1.5 text-slate-300">→</span>
                            <span className={`font-semibold ${nextMeta.text}`}>{nextMeta.label}</span>
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                            {formatMoney(entry.amount)}
                          </td>
                          <td className="max-w-xs truncate px-5 py-3 text-slate-600">
                            {entry.notes || '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : !user ? (
        <div className="fs-surface rounded-2xl p-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-100 to-fuchsia-100 text-violet-700">
            <Cloud className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">Sign in to view Cloud Decisions</h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            Human-in-the-loop decisions recorded while signed in with Google are safely persisted to
            your personal Firestore workspace.
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="mt-5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95"
          >
            Sign in with Google
          </button>
        </div>
      ) : (
        <div className="fs-surface overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-gradient-to-r from-violet-50/70 to-fuchsia-50/50 text-[11px] font-bold text-slate-600">
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-3 py-3">Transaction</th>
                  <th className="px-3 py-3">Reviewer</th>
                  <th className="px-3 py-3">Decision</th>
                  <th className="px-3 py-3">Outcome</th>
                  <th className="px-3 py-3 text-right">Amount ({currency.code})</th>
                  <th className="px-5 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {syncedDecisions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-500">
                      No decisions synced to your Firestore account yet. Review a flagged transaction
                      to see it appear here.
                    </td>
                  </tr>
                ) : (
                  syncedDecisions.map((dec) => {
                    const meta = getStatusStyle(dec.status);
                    return (
                      <tr key={dec.id} className="transition-colors hover:bg-violet-50/40">
                        <td className="px-5 py-3 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                          {formatDateTime(dec.createdAtLabel)}
                        </td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => onSelectTransactionById(dec.transactionId)}
                            className="font-mono font-bold text-violet-700 hover:underline"
                          >
                            {dec.transactionId}
                          </button>
                        </td>
                        <td className="px-3 py-3 font-semibold text-slate-900">
                          {dec.reviewerName}
                        </td>
                        <td className="px-3 py-3 font-semibold text-slate-900">{dec.action}</td>
                        <td className={`px-3 py-3 font-semibold ${meta.text}`}>{meta.label}</td>
                        <td className="px-3 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatMoney(dec.amountUsd)}
                        </td>
                        <td className="max-w-xs truncate px-5 py-3 text-slate-600">
                          {dec.notes || '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
