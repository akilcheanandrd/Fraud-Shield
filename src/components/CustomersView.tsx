import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  MapPin,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import type { CustomerProfile, TransactionRecord } from '../types.ts';
import { useCurrency } from '../context/CurrencyContext.tsx';
import { getRiskBarColor } from '../utils/format.ts';

interface CustomersViewProps {
  customers: CustomerProfile[];
  transactions: TransactionRecord[];
  onFilterCustomerTransactions: (customerId: string) => void;
  onSelectTransaction: (tx: TransactionRecord) => void;
}

export function CustomersView({
  customers,
  transactions,
  onFilterCustomerTransactions,
  onSelectTransaction,
}: CustomersViewProps) {
  const { formatMoney } = useCurrency();
  const [search, setSearch] = useState('');
  const [segmentFilter, setSegmentFilter] = useState('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const segments = useMemo(() => {
    const uniq = Array.from(new Set(customers.map((c) => c.segment))).sort();
    return ['All', ...uniq];
  }, [customers]);

  const enriched = useMemo(() => {
    const txByCustomer = new Map<string, TransactionRecord[]>();
    for (const tx of transactions) {
      const list = txByCustomer.get(tx.customerId) || [];
      list.push(tx);
      txByCustomer.set(tx.customerId, list);
    }

    return customers.map((profile) => {
      const txs = (txByCustomer.get(profile.customerId) || []).sort((a, b) =>
        b.timestamp.localeCompare(a.timestamp)
      );
      const flagged = txs.filter((t) => t.status === 'Suspicious' || t.status === 'Blocked' || t.status === 'Rejected').length;
      const maxRisk = txs.reduce((m, t) => Math.max(m, t.riskScore), 0);
      const totalSpend = txs.reduce((s, t) => s + t.amount, 0);
      const avgRisk = txs.length > 0 ? Math.round(txs.reduce((s, t) => s + t.riskScore, 0) / txs.length) : 0;
      return {
        profile,
        txs,
        flagged,
        maxRisk,
        avgRisk,
        totalSpend,
      };
    });
  }, [customers, transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched
      .filter((item) => {
        if (segmentFilter !== 'All' && item.profile.segment !== segmentFilter) return false;
        if (!q) return true;
        return (
          item.profile.customerId.toLowerCase().includes(q) ||
          item.profile.homeLocation.toLowerCase().includes(q) ||
          item.profile.homeCountry.toLowerCase().includes(q) ||
          item.profile.segment.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.maxRisk - a.maxRisk);
  }, [enriched, search, segmentFilter]);

  const activeItem = filtered.find((i) => i.profile.customerId === selectedId) || filtered[0] || null;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Banner */}
      <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-cyan-900 via-indigo-900 to-violet-900 p-6 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
              <Users className="h-4 w-4" />
              Synthetic Customer Intelligence
            </div>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight">
              Customer Profiles &amp; Risk Directory
            </h2>
            <p className="mt-1 text-xs text-indigo-100 sm:text-[13px]">
              Inspect baseline spending, trusted devices, home hubs, and flagged history across{' '}
              {customers.length} synthetic banking profiles.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <div className="rounded-xl bg-white/10 px-4 py-2.5 text-center backdrop-blur-sm">
              <div className="font-mono text-xl font-extrabold text-white tabular-nums">
                {customers.length}
              </div>
              <div className="text-[11px] text-cyan-200">Profiles</div>
            </div>
            <div className="rounded-xl bg-white/10 px-4 py-2.5 text-center backdrop-blur-sm">
              <div className="font-mono text-xl font-extrabold text-amber-300 tabular-nums">
                {enriched.filter((i) => i.flagged > 0).length}
              </div>
              <div className="text-[11px] text-indigo-200">With Flags</div>
            </div>
          </div>
        </div>
      </section>

      {/* Search & Segment Filter */}
      <div className="fs-surface flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer ID, city, or segment…"
            className="w-full rounded-xl border border-indigo-200 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {segments.map((seg) => (
            <button
              key={seg}
              type="button"
              onClick={() => setSegmentFilter(seg)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                segmentFilter === seg
                  ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-800'
              }`}
            >
              {seg}
            </button>
          ))}
        </div>
      </div>

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:col-span-7">
          {filtered.map((item) => {
            const { profile, txs, flagged, maxRisk, totalSpend } = item;
            const isActive = activeItem?.profile.customerId === profile.customerId;
            return (
              <button
                key={profile.customerId}
                type="button"
                onClick={() => setSelectedId(profile.customerId)}
                className={`fs-card-hover flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                  isActive
                    ? 'border-indigo-500 bg-gradient-to-br from-indigo-50 via-white to-cyan-50 shadow-md'
                    : 'border-slate-200/80 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-sm font-extrabold text-slate-900">
                      {profile.customerId}
                    </div>
                    <div className="text-[11px] font-medium text-indigo-700">{profile.segment}</div>
                  </div>
                  <span
                    className={`rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                      maxRisk >= 70
                        ? 'bg-rose-100 text-rose-700'
                        : maxRisk >= 40
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    Peak {maxRisk}
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-600">
                  <MapPin className="h-3.5 w-3.5 text-cyan-600" />
                  <span>
                    {profile.homeLocation}, {profile.homeCountry}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-2.5 text-[11px]">
                  <div>
                    <div className="text-slate-400">Baseline</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatMoney(profile.avgAmount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Recent Vol</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatMoney(totalSpend)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Flags / Tx</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums">
                      <span className={flagged > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                        {flagged}
                      </span>
                      /{txs.length}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Customer Inspector */}
        <aside className="xl:col-span-5">
          {activeItem ? (
            <div className="fs-surface sticky top-20 space-y-5 rounded-2xl p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-lg font-extrabold text-slate-900">
                    {activeItem.profile.customerId}
                  </div>
                  <div className="text-xs font-semibold text-indigo-700">
                    {activeItem.profile.segment} · Account age {activeItem.profile.accountAgeDays}{' '}
                    days
                  </div>
                </div>
                {activeItem.flagged > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-700">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {activeItem.flagged} Flagged
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Clean
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 text-xs">
                <div>
                  <div className="text-slate-500">Home Region</div>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    {activeItem.profile.homeLocation}, {activeItem.profile.homeCountry}
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-1 text-slate-500">
                    <Smartphone className="h-3.5 w-3.5" />
                    Trusted Device
                  </div>
                  <div className="mt-0.5 font-mono font-semibold text-slate-900">
                    {activeItem.profile.trustedDeviceId}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Average Spend</div>
                  <div className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">
                    {formatMoney(activeItem.profile.avgAmount)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Spend Volatility (σ)</div>
                  <div className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">
                    ±{formatMoney(activeItem.profile.stdAmount)}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-2 text-xs font-bold text-slate-800">Preferred Categories</div>
                <div className="flex flex-wrap gap-1.5">
                  {activeItem.profile.preferredCategories.map((cat) => (
                    <span
                      key={cat}
                      className="rounded-lg border border-cyan-200 bg-cyan-50 px-2.5 py-1 text-[11px] font-semibold text-cyan-800"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Activity className="h-3.5 w-3.5 text-indigo-600" />
                    Recent Activity ({activeItem.txs.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onFilterCustomerTransactions(activeItem.profile.customerId)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline"
                  >
                    Open in Table
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>

                {activeItem.txs.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
                    No transactions loaded in the current monitoring window.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeItem.txs.slice(0, 5).map((tx) => (
                      <button
                        key={tx.id}
                        type="button"
                        onClick={() => onSelectTransaction(tx)}
                        className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 text-left text-xs transition-colors hover:border-indigo-200 hover:bg-indigo-50/60"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-slate-900">{tx.id}</div>
                          <div className="truncate text-[11px] text-slate-500">
                            {tx.merchant} · {tx.location}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="font-mono font-bold text-slate-900 tabular-nums">
                            {formatMoney(tx.amount)}
                          </div>
                          <div
                            className="font-mono text-[10px] font-bold tabular-nums"
                            style={{ color: getRiskBarColor(tx.riskScore) }}
                          >
                            Risk {tx.riskScore}/100
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="fs-surface rounded-2xl p-8 text-center text-sm text-slate-500">
              No customers match your filter.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
