import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Search } from 'lucide-react';
import type { TransactionRecord } from '../types.ts';
import {
  formatDateTime,
  getRiskBarColor,
  getRiskTextColor,
  getStatusStyle,
  triggerCsvDownload,
} from '../utils/format.ts';
import { useCurrency } from '../context/CurrencyContext.tsx';

interface TransactionsViewProps {
  refreshToken: number;
  initialRiskFilter?: string;
  initialSearch?: string;
  onSelectTransaction: (tx: TransactionRecord) => void;
}

const CATEGORIES = [
  'All',
  'Groceries',
  'Dining',
  'Retail',
  'Electronics',
  'Travel',
  'Crypto',
  'Wire Transfer',
  'Luxury',
  'Utilities',
  'Subscriptions',
];

const STATUS_TABS = ['All', 'Suspicious', 'Legitimate', 'Approved', 'Rejected', 'Blocked'] as const;
const RISK_OPTIONS = ['All', 'Low Risk', 'Medium Risk', 'High Risk'] as const;

type SortField = 'timestamp' | 'amount' | 'riskScore' | 'id' | 'customerId' | 'location' | 'status';

export function TransactionsView({
  refreshToken,
  initialRiskFilter,
  initialSearch,
  onSelectTransaction,
}: TransactionsViewProps) {
  const { formatMoney, currency, csvQueryParams } = useCurrency();
  const [search, setSearch] = useState(initialSearch || '');
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch || '');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [riskFilter, setRiskFilter] = useState<string>(initialRiskFilter || 'All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<SortField>('timestamp');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(0);
  const pageSize = 18;

  useEffect(() => {
    if (initialRiskFilter) {
      setRiskFilter(initialRiskFilter);
      setPage(0);
    }
  }, [initialRiskFilter]);

  useEffect(() => {
    if (initialSearch !== undefined) {
      setSearch(initialSearch);
      setDebouncedSearch(initialSearch);
      setPage(0);
    }
  }, [initialSearch]);

  const [items, setItems] = useState<TransactionRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(0);
    }, 220);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
        if (statusFilter !== 'All') params.set('status', statusFilter);
        if (riskFilter !== 'All') params.set('riskLevel', riskFilter);
        if (categoryFilter !== 'All') params.set('category', categoryFilter);
        params.set('sortBy', sortBy);
        params.set('sortDir', sortDir);
        params.set('limit', String(pageSize));
        params.set('offset', String(page * pageSize));

        const res = await fetch(`/api/transactions?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load transactions.');
        if (active) {
          setItems(data.items || []);
          setTotal(data.total || 0);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to fetch transactions.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [debouncedSearch, statusFilter, riskFilter, categoryFilter, sortBy, sortDir, page, refreshToken]);

  function handleSort(field: SortField) {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'id' || field === 'customerId' || field === 'location' ? 'asc' : 'desc');
    }
    setPage(0);
  }

  function renderSortIcon(field: SortField) {
    if (sortBy !== field) return <ArrowUpDown className="h-3 w-3 text-slate-300" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-[#0B192C]" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#0B192C]" />
    );
  }

  function handleExportCsv() {
    const params = new URLSearchParams();
    if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
    if (statusFilter !== 'All') params.set('status', statusFilter);
    if (riskFilter !== 'All') params.set('riskLevel', riskFilter);
    if (categoryFilter !== 'All') params.set('category', categoryFilter);
    params.set('sortBy', sortBy);
    params.set('sortDir', sortDir);
    triggerCsvDownload(`/api/transactions/export?${params.toString()}&${csvQueryParams()}`);
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Toolbar */}
      <div className="fs-surface rounded-xl p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Search */}
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, customer, merchant, location…"
              className="w-full rounded-md border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs text-[#0F1E33] placeholder:text-slate-400 focus:border-[#0B192C] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by risk level"
              value={riskFilter}
              onChange={(e) => {
                setRiskFilter(e.target.value);
                setPage(0);
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F1E33] focus:border-[#0B192C] focus:outline-none"
            >
              {RISK_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === 'All' ? 'All Risk Levels' : opt}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(0);
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F1E33] focus:border-[#0B192C] focus:outline-none"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Categories' : cat}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0F1E33] transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Status Segmented Filter */}
        <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-slate-100 pt-3">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setStatusFilter(tab);
                  setPage(0);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0B192C] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F1E33]'
                }`}
              >
                {tab}
              </button>
            );
          })}
          <span className="ml-auto font-mono text-[11px] text-slate-500 tabular-nums">
            {total.toLocaleString()} matching record{total === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* Data Grid */}
      <div className="fs-surface rounded-xl">
        {error && (
          <div className="border-b border-red-200 bg-red-50 px-5 py-3 text-xs text-red-800">
            {error}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-medium text-slate-500">
                <th className="px-5 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('id')}
                    className="inline-flex items-center gap-1 hover:text-[#0F1E33]"
                  >
                    Transaction ID {renderSortIcon('id')}
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('customerId')}
                    className="inline-flex items-center gap-1 hover:text-[#0F1E33]"
                  >
                    Customer ID {renderSortIcon('customerId')}
                  </button>
                </th>
                <th className="px-3 py-3">Merchant / Category</th>
                <th className="px-3 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('amount')}
                    className="inline-flex items-center gap-1 hover:text-[#0F1E33]"
                  >
                    Amount ({currency.code}) {renderSortIcon('amount')}
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('location')}
                    className="inline-flex items-center gap-1 hover:text-[#0F1E33]"
                  >
                    Location {renderSortIcon('location')}
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('timestamp')}
                    className="inline-flex items-center gap-1 hover:text-[#0F1E33]"
                  >
                    Date &amp; Time {renderSortIcon('timestamp')}
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('riskScore')}
                    className="inline-flex items-center gap-1 hover:text-[#0F1E33]"
                  >
                    Risk Score {renderSortIcon('riskScore')}
                  </button>
                </th>
                <th className="px-5 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-[#0F1E33]"
                  >
                    Status {renderSortIcon('status')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && items.length === 0 ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="px-5 py-3.5">
                      <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-sm text-slate-500">
                    No transactions match the active search or filters.
                  </td>
                </tr>
              ) : (
                items.map((tx) => {
                  const statusMeta = getStatusStyle(tx.status);
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => onSelectTransaction(tx)}
                      className="cursor-pointer transition-colors hover:bg-slate-50"
                    >
                      <td className="px-5 py-3 font-mono font-medium text-[#0F1E33]">{tx.id}</td>
                      <td className="px-3 py-3 font-mono text-slate-600">{tx.customerId}</td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-[#0F1E33]">{tx.merchant}</div>
                        <div className="text-[11px] text-slate-400">
                          {tx.category} · {tx.paymentMethod}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-medium text-[#0F1E33] tabular-nums">
                        {formatMoney(tx.amount)}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        <div>{tx.location}</div>
                        <div className="text-[11px] text-slate-400">{tx.country}</div>
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTime(tx.timestamp)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-7 font-mono font-semibold tabular-nums ${getRiskTextColor(tx.riskLevel)}`}
                          >
                            {tx.riskScore}
                          </span>
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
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
                      <td className={`px-5 py-3 whitespace-nowrap ${statusMeta.text}`}>
                        {statusMeta.label}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
          <span className="font-mono tabular-nums">
            Page {page + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
