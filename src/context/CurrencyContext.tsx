import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { getCurrencyByCode, type CurrencyDef } from '../utils/currencies.ts';

const STORAGE_KEY = 'fraudshield_currency';

interface CurrencyContextValue {
  currency: CurrencyDef;
  setCurrencyCode: (code: string) => void;
  convertFromUsd: (usdAmount: number) => number;
  convertToUsd: (localAmount: number) => number;
  formatMoney: (usdAmount: number, options?: { exact?: boolean }) => string;
  formatCompactMoney: (usdAmount: number) => string;
  csvQueryParams: () => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

function readInitialCode(): string {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) return getCurrencyByCode(saved).code;
  } catch {
    // Ignore storage access restrictions
  }
  return 'USD';
}

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [code, setCode] = useState<string>(readInitialCode);

  const currency = useMemo(() => getCurrencyByCode(code), [code]);

  const setCurrencyCode = useCallback((nextCode: string) => {
    const valid = getCurrencyByCode(nextCode);
    setCode(valid.code);
    try {
      window.localStorage.setItem(STORAGE_KEY, valid.code);
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const convertFromUsd = useCallback(
    (usdAmount: number) => usdAmount * currency.rateFromUsd,
    [currency.rateFromUsd]
  );

  const convertToUsd = useCallback(
    (localAmount: number) => localAmount / Math.max(0.00001, currency.rateFromUsd),
    [currency.rateFromUsd]
  );

  const formatMoney = useCallback(
    (usdAmount: number, options?: { exact?: boolean }) => {
      const converted = usdAmount * currency.rateFromUsd;
      const decimals = currency.decimals ?? 2;
      const minFrac = options?.exact ? decimals : converted % 1 === 0 ? 0 : decimals;
      try {
        return new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: currency.code,
          currencyDisplay: 'narrowSymbol',
          minimumFractionDigits: Math.min(minFrac, decimals),
          maximumFractionDigits: decimals,
        }).format(converted);
      } catch {
        return `${currency.symbol}${converted.toLocaleString('en-US', {
          minimumFractionDigits: Math.min(minFrac, decimals),
          maximumFractionDigits: decimals,
        })}`;
      }
    },
    [currency]
  );

  const formatCompactMoney = useCallback(
    (usdAmount: number) => {
      const converted = usdAmount * currency.rateFromUsd;
      const abs = Math.abs(converted);
      const sym = currency.symbol.length <= 2 ? currency.symbol : `${currency.code} `;
      if (abs >= 1_000_000_000) return `${sym}${(converted / 1_000_000_000).toFixed(2)}B`;
      if (abs >= 1_000_000) return `${sym}${(converted / 1_000_000).toFixed(2)}M`;
      if (abs >= 1_000) return `${sym}${(converted / 1_000).toFixed(1)}K`;
      return formatMoney(usdAmount);
    },
    [currency, formatMoney]
  );

  const csvQueryParams = useCallback(
    () => `currency=${encodeURIComponent(currency.code)}&rate=${encodeURIComponent(String(currency.rateFromUsd))}`,
    [currency.code, currency.rateFromUsd]
  );

  const value = useMemo(
    () => ({
      currency,
      setCurrencyCode,
      convertFromUsd,
      convertToUsd,
      formatMoney,
      formatCompactMoney,
      csvQueryParams,
    }),
    [currency, setCurrencyCode, convertFromUsd, convertToUsd, formatMoney, formatCompactMoney, csvQueryParams]
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyContextValue {
  const ctx = useContext(CurrencyContext);
  if (!ctx) {
    throw new Error('useCurrency must be used within a CurrencyProvider');
  }
  return ctx;
}
