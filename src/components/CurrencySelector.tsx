import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Search, X } from 'lucide-react';
import {
  POPULAR_CURRENCIES,
  WORLD_CURRENCIES,
  type CurrencyDef,
} from '../utils/currencies.ts';
import { useCurrency } from '../context/CurrencyContext.tsx';

export function CurrencySelector() {
  const { currency, setCurrencyCode } = useCurrency();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 20);

    function handleOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return WORLD_CURRENCIES;
    return WORLD_CURRENCIES.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q)
    );
  }, [query]);

  function selectCurrency(item: CurrencyDef) {
    setCurrencyCode(item.code);
    setOpen(false);
    setQuery('');
  }

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Select currency, current is ${currency.code} ${currency.name}`}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-[#0F1E33] transition-all hover:border-slate-400 hover:bg-slate-50 whitespace-nowrap shrink-0"
      >
        <Globe className="h-3.5 w-3.5 text-slate-500 sm:hidden" />
        <span className="hidden text-sm leading-none sm:inline" aria-hidden="true">
          {currency.flag}
        </span>
        <span className="font-mono font-semibold">{currency.code}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Global currency selector"
          className="animate-fade-in absolute right-0 z-50 mt-2 w-[310px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl sm:w-[340px]"
        >
          {/* Search Header */}
          <div className="border-b border-slate-100 bg-[#F8FAFC] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0F1E33]">Display Currency</span>
              <span className="text-[10px] text-slate-500">
                {WORLD_CURRENCIES.length} world currencies
              </span>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search code, currency, or country…"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-8 pl-8 text-xs text-[#0F1E33] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="scroll-subtle max-h-[340px] overflow-y-auto p-2">
            {/* Popular quick grid when not searching */}
            {!query.trim() && (
              <div className="mb-2.5 border-b border-slate-100 pb-2.5">
                <div className="px-2 pb-1.5 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
                  Popular
                </div>
                <div className="grid grid-cols-3 gap-1.5 px-1">
                  {POPULAR_CURRENCIES.slice(0, 9).map((item) => {
                    const active = item.code === currency.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => selectCurrency(item)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition-all ${
                          active
                            ? 'border-[#0B192C] bg-[#0B192C] font-semibold text-white'
                            : 'border-slate-200 bg-white text-[#0F1E33] hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <span className="text-sm leading-none" aria-hidden="true">
                          {item.flag}
                        </span>
                        <span className="font-mono text-[11px] font-semibold">{item.code}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Full searchable currency list */}
            <div className="px-2 pb-1 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
              {query.trim() ? `Results (${filtered.length})` : 'All World Currencies'}
            </div>

            {filtered.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-slate-500">
                No currency matches &ldquo;{query}&rdquo;.
              </div>
            ) : (
              <div className="space-y-0.5">
                {filtered.map((item) => {
                  const active = item.code === currency.code;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => selectCurrency(item)}
                      className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                        active
                          ? 'bg-blue-50 text-[#0B192C]'
                          : 'text-[#0F1E33] hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="text-base leading-none" aria-hidden="true">
                          {item.flag}
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-baseline gap-1.5">
                            <span className="font-mono font-semibold">{item.code}</span>
                            <span className="truncate font-medium text-slate-700">{item.name}</span>
                          </span>
                          <span className="block truncate text-[10px] text-slate-400">
                            {item.country} · Symbol: {item.symbol}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                          {item.code === 'USD'
                            ? 'Base'
                            : `${item.rateFromUsd >= 100 ? item.rateFromUsd.toFixed(0) : item.rateFromUsd.toFixed(2)}/USD`}
                        </span>
                        {active && <Check className="h-3.5 w-3.5 text-[#1D4ED8]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 bg-[#F8FAFC] px-3 py-2 text-[10px] text-slate-500">
            Indicative reference rates for synthetic demo conversion (base: USD).
          </div>
        </div>
      )}
    </div>
  );
}
