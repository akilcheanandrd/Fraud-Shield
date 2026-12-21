import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  History,
  LayoutDashboard,
  ListOrdered,
  Mail,
  Mic,
  Play,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Zap,
} from 'lucide-react';
import type { TransactionRecord } from '../types.ts';
import { useCurrency } from '../context/CurrencyContext.tsx';

export type PaletteViewKey =
  | 'overview'
  | 'transactions'
  | 'review'
  | 'customers'
  | 'simulator'
  | 'emailAlerts'
  | 'voice'
  | 'audit';

interface CommandPaletteProps {
  open: boolean;
  transactions: TransactionRecord[];
  onClose: () => void;
  onNavigate: (view: PaletteViewKey) => void;
  onSimulateFraud: () => void;
  onToggleStream: () => void;
  onOpenAlerts: () => void;
  onSelectTransaction: (tx: TransactionRecord) => void;
}

export function CommandPalette({
  open,
  transactions,
  onClose,
  onNavigate,
  onSimulateFraud,
  onToggleStream,
  onOpenAlerts,
  onSelectTransaction,
}: CommandPaletteProps) {
  const { formatMoney } = useCurrency();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const commands = useMemo(
    () => [
      { id: 'nav-overview', label: 'Go to Overview & 3D Globe', group: 'Navigation', icon: LayoutDashboard, run: () => onNavigate('overview') },
      { id: 'nav-tx', label: 'Go to Transactions Table', group: 'Navigation', icon: ListOrdered, run: () => onNavigate('transactions') },
      { id: 'nav-review', label: 'Go to Review Queue', group: 'Navigation', icon: ShieldCheck, run: () => onNavigate('review') },
      { id: 'nav-customers', label: 'Go to Customer Directory', group: 'Navigation', icon: Users, run: () => onNavigate('customers') },
      { id: 'nav-sim', label: 'Go to Risk Simulator Lab', group: 'Navigation', icon: SlidersHorizontal, run: () => onNavigate('simulator') },
      { id: 'nav-email', label: 'Go to Email Alerts (Gmail)', group: 'Navigation', icon: Mail, run: () => onNavigate('emailAlerts') },
      { id: 'nav-voice', label: 'Go to Voice & Live Translate', group: 'Navigation', icon: Mic, run: () => onNavigate('voice') },
      { id: 'nav-audit', label: 'Go to Audit Log', group: 'Navigation', icon: History, run: () => onNavigate('audit') },
      { id: 'act-fraud', label: 'Trigger High-Risk Fraud Simulation', group: 'Actions', icon: Zap, run: onSimulateFraud },
      { id: 'act-stream', label: 'Toggle Live Transaction Stream', group: 'Actions', icon: Play, run: onToggleStream },
      { id: 'act-alerts', label: 'Open Live Alerts Center', group: 'Actions', icon: Bell, run: onOpenAlerts },
    ],
    [onNavigate, onOpenAlerts, onSimulateFraud, onToggleStream]
  );

  const q = query.trim().toLowerCase();
  const matchedCommands = commands.filter((c) => !q || c.label.toLowerCase().includes(q));
  const matchedTx = q
    ? transactions
        .filter(
          (t) =>
            t.id.toLowerCase().includes(q) ||
            t.customerId.toLowerCase().includes(q) ||
            t.merchant.toLowerCase().includes(q) ||
            t.location.toLowerCase().includes(q)
        )
        .slice(0, 5)
    : [];

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-20"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Command Palette"
    >
      <button
        type="button"
        aria-label="Close palette"
        onClick={onClose}
        className="fixed inset-0 bg-indigo-950/50 backdrop-blur-[2px]"
      />
      <div className="animate-fade-in relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-indigo-200 bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
          <Search className="h-4 w-4 text-indigo-500" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to view, trigger action, or search TXN ID…"
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
          />
          <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500">
            ESC
          </kbd>
        </div>

        <div className="scroll-subtle max-h-80 overflow-y-auto p-2">
          {matchedCommands.map((cmd) => {
            const Icon = cmd.icon;
            return (
              <button
                key={cmd.id}
                type="button"
                onClick={() => {
                  cmd.run();
                  onClose();
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-800 transition-colors hover:bg-indigo-50 hover:text-indigo-900"
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 text-indigo-500" />
                  {cmd.label}
                </span>
                <span className="text-[10px] font-medium text-slate-400">{cmd.group}</span>
              </button>
            );
          })}

          {matchedTx.length > 0 && (
            <div className="mt-2 border-t border-slate-100 pt-2">
              <div className="px-3 py-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                Matching Transactions
              </div>
              {matchedTx.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => {
                    onSelectTransaction(tx);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors hover:bg-cyan-50"
                >
                  <div>
                    <span className="font-mono font-bold text-slate-900">{tx.id}</span>
                    <span className="ml-2 text-slate-500">
                      {tx.merchant} · {tx.location}
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-indigo-700 tabular-nums">
                    {formatMoney(tx.amount)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {matchedCommands.length === 0 && matchedTx.length === 0 && (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              No matching commands or transactions.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
