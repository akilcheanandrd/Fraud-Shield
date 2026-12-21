import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  Download,
  History,
  LayoutDashboard,
  ListOrdered,
  LogIn,
  LogOut,
  Mail,
  Menu,
  Mic,
  Pause,
  Play,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import type {
  AlertItem,
  CustomerProfile,
  DashboardMetrics,
  EmailAlertSettings,
  ModelMetadata,
  RiskLevel,
  TransactionRecord,
} from './types.ts';
import { OverviewView } from './components/OverviewView.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { ReviewQueueView } from './components/ReviewQueueView.tsx';
import { SimulatorView } from './components/SimulatorView.tsx';
import { CustomersView } from './components/CustomersView.tsx';
import { AuditLogView } from './components/AuditLogView.tsx';
import { VoiceStudioView } from './components/VoiceStudioView.tsx';
import { EmailAlertsView } from './components/EmailAlertsView.tsx';
import { TransactionDrawer } from './components/TransactionDrawer.tsx';
import { AlertsDrawer } from './components/AlertsDrawer.tsx';
import { CommandPalette, type PaletteViewKey } from './components/CommandPalette.tsx';
import { LoginPage } from './components/LoginPage.tsx';
import { CurrencySelector } from './components/CurrencySelector.tsx';
import { useCurrency } from './context/CurrencyContext.tsx';
import { useAuth } from './context/AuthContext.tsx';
import { getRiskTextColor, triggerCsvDownload } from './utils/format.ts';
import {
  isValidEmailAddress,
  logEmailAlertDelivery,
  sendSuspiciousAlertEmail,
} from './utils/gmailAlert.ts';

type ViewKey = PaletteViewKey;

interface ToastState {
  message: string;
  tx?: TransactionRecord;
}

const VIEW_LABELS: Record<ViewKey, { title: string; subtitle: string }> = {
  overview: {
    title: 'Overview',
    subtitle: 'Real-time command center, 3D corridors & fraud analytics',
  },
  transactions: {
    title: 'Transactions',
    subtitle: 'Search, filter, sort, and inspect scored transactions',
  },
  review: {
    title: 'Review Queue',
    subtitle: 'Human-in-the-loop decisions & Decision 2 triage for flagged activity',
  },
  customers: {
    title: 'Customers',
    subtitle: 'Synthetic customer risk baselines, devices & flagged history',
  },
  simulator: {
    title: 'Risk Simulator',
    subtitle: 'Test synthetic scenarios & save configurations to Firestore',
  },
  emailAlerts: {
    title: 'Email Alerts',
    subtitle: 'Automatic Gmail notifications with reasons for suspicious activity',
  },
  voice: {
    title: 'Voice & Translate',
    subtitle: 'Real-time Gemini 4 Live analyst voice & speech-to-speech translation',
  },
  audit: {
    title: 'Audit Log',
    subtitle: 'System audit history & personal Firestore cloud decisions',
  },
};

const GUEST_STORAGE_KEY = 'fraudshield_guest_session';
const EMAIL_SETTINGS_KEY = 'fraudshield_email_alert_settings';

function readEmailSettings(): EmailAlertSettings {
  try {
    const raw = window.localStorage.getItem(EMAIL_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<EmailAlertSettings>;
      return {
        enabled: parsed.enabled !== false,
        recipientEmail: typeof parsed.recipientEmail === 'string' ? parsed.recipientEmail : '',
        triggerMode:
          parsed.triggerMode === 'high_risk_only' ? 'high_risk_only' : 'suspicious_and_high',
        minRiskScore:
          typeof parsed.minRiskScore === 'number' && Number.isFinite(parsed.minRiskScore)
            ? Math.max(30, Math.min(95, Math.round(parsed.minRiskScore)))
            : 45,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    enabled: true,
    recipientEmail: '',
    triggerMode: 'suspicious_and_high',
    minRiskScore: 45,
  };
}

export default function App() {
  const { currency, csvQueryParams, formatMoney } = useCurrency();
  const {
    user,
    authReady,
    signingIn,
    isAdmin,
    gmailAccessToken,
    clearGmailToken,
    signInWithGoogle,
    signOut,
    syncCurrencyPreference,
  } = useAuth();

  const [emailSettings, setEmailSettings] = useState<EmailAlertSettings>(readEmailSettings);
  const [emailLogRefreshToken, setEmailLogRefreshToken] = useState(0);
  const sentEmailIdsRef = useRef<Set<string>>(new Set());
  const emailSettingsRef = useRef(emailSettings);
  const gmailTokenRef = useRef(gmailAccessToken);

  useEffect(() => {
    emailSettingsRef.current = emailSettings;
    try {
      window.localStorage.setItem(EMAIL_SETTINGS_KEY, JSON.stringify(emailSettings));
    } catch {
      // ignore storage errors
    }
  }, [emailSettings]);

  useEffect(() => {
    gmailTokenRef.current = gmailAccessToken;
  }, [gmailAccessToken]);

  useEffect(() => {
    if (user?.email && !emailSettings.recipientEmail) {
      setEmailSettings((prev) => ({ ...prev, recipientEmail: user.email || '' }));
    }
  }, [user?.email, emailSettings.recipientEmail]);

  const [guestMode, setGuestMode] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(GUEST_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [activeView, setActiveView] = useState<ViewKey>('overview');
  const [txRiskFilter, setTxRiskFilter] = useState<string>('All');
  const [txSearchSeed, setTxSearchSeed] = useState<string>('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [alertsDrawerOpen, setAlertsDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [recentTransactions, setRecentTransactions] = useState<TransactionRecord[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [modelMeta, setModelMeta] = useState<ModelMetadata | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const [selectedTx, setSelectedTx] = useState<TransactionRecord | null>(null);
  const [highlightedTxId, setHighlightedTxId] = useState<string | null>(null);
  const [liveStreaming, setLiveStreaming] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const streamTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSyncedCurrencyRef = useRef<string>(currency.code);

  const enterGuestMode = () => {
    setGuestMode(true);
    try {
      window.sessionStorage.setItem(GUEST_STORAGE_KEY, '1');
    } catch {
      // ignore storage restriction
    }
  };

  const exitToLogin = async () => {
    setGuestMode(false);
    try {
      window.sessionStorage.removeItem(GUEST_STORAGE_KEY);
    } catch {
      // ignore
    }
    if (user) {
      await signOut();
    }
  };

  // Global Cmd/Ctrl+K shortcut for Quick Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Sync currency selection changes to Firestore when signed in
  useEffect(() => {
    if (!user || lastSyncedCurrencyRef.current === currency.code) return;
    lastSyncedCurrencyRef.current = currency.code;
    void syncCurrencyPreference(currency.code).catch(() => {
      // Non-fatal preference sync error
    });
  }, [currency.code, syncCurrencyPreference, user]);

  const showToast = useCallback((message: string, tx?: TransactionRecord) => {
    setToast({ message, tx });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!highlightedTxId) return;
    const t = setTimeout(() => setHighlightedTxId(null), 2400);
    return () => clearTimeout(t);
  }, [highlightedTxId]);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [mRes, tRes, aRes, cRes, modRes] = await Promise.all([
        fetch('/api/metrics'),
        fetch('/api/transactions?limit=100&sortBy=timestamp&sortDir=desc'),
        fetch('/api/alerts'),
        fetch('/api/customers'),
        fetch('/api/model'),
      ]);
      if (!mRes.ok || !tRes.ok) {
        throw new Error('Failed to load FraudShield backend data.');
      }
      const [mData, tData, aData, cData, modData] = await Promise.all([
        mRes.json(),
        tRes.json(),
        aRes.json(),
        cRes.json(),
        modRes.json(),
      ]);
      setMetrics(mData);
      setRecentTransactions(tData.items || []);
      setAlerts(aData.alerts || []);
      setCustomers(cData.customers || []);
      setModelMeta(modData);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to connect to FraudShield server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const dispatchEmailAlert = useCallback(
    async (
      tx: TransactionRecord,
      recipientOverride?: string,
      isAuto = false
    ): Promise<{ ok: boolean; error?: string }> => {
      const targetEmail = (
        recipientOverride ||
        emailSettingsRef.current.recipientEmail ||
        user?.email ||
        ''
      ).trim();
      const token = gmailTokenRef.current;

      if (!isValidEmailAddress(targetEmail)) {
        return { ok: false, error: 'Please set a valid recipient email in Email Alerts.' };
      }
      if (!token) {
        return {
          ok: false,
          error: 'Connect Gmail in Email Alerts so FraudShield has permission to send emails.',
        };
      }

      const reasons =
        tx.flaggedReasons.length > 0
          ? tx.flaggedReasons
          : [`Risk score ${tx.riskScore}/100 exceeded alert threshold.`];

      const res = await sendSuspiciousAlertEmail({
        accessToken: token,
        recipientEmail: targetEmail,
        transaction: tx,
        formattedAmount: formatMoney(tx.amount),
        formattedAvgSpend: formatMoney(tx.avgCustomerSpend),
      });

      if (res.isAuthExpired) {
        clearGmailToken();
      }

      await logEmailAlertDelivery({
        transactionId: tx.id,
        recipientEmail: targetEmail,
        riskScore: tx.riskScore,
        riskLevel: tx.riskLevel,
        reasons,
        status: res.ok ? 'sent' : 'failed',
        errorMessage: res.ok ? null : res.error || null,
      });
      setEmailLogRefreshToken((n) => n + 1);

      if (res.ok && isAuto) {
        showToast(`Email alert sent to ${targetEmail} for ${tx.id}`, tx);
      } else if (!res.ok && isAuto) {
        showToast(`Auto-email failed for ${tx.id}: ${res.error || 'Check Email Alerts'}`, tx);
      }
      return { ok: res.ok, error: res.error };
    },
    [clearGmailToken, formatMoney, showToast, user?.email]
  );

  // Connect to server-sent events for instant dashboard updates
  useEffect(() => {
    const es = new EventSource('/api/stream');

    es.addEventListener('transaction', (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data) as {
          transaction: TransactionRecord;
          alert: AlertItem | null;
          metrics: DashboardMetrics;
        };
        const tx = payload.transaction;
        setMetrics(payload.metrics);
        setHighlightedTxId(tx.id);
        setRecentTransactions((prev) => {
          if (prev.some((t) => t.id === tx.id)) return prev;
          return [tx, ...prev].slice(0, 100);
        });
        if (payload.alert) {
          setAlerts((prev) => [payload.alert!, ...prev].slice(0, 40));
        }
        setRefreshToken((n) => n + 1);

        // Automatically email user when a new suspicious transaction arrives
        const cfg = emailSettingsRef.current;
        const meetsPolicy =
          cfg.triggerMode === 'high_risk_only'
            ? tx.riskLevel === 'High Risk'
            : tx.status === 'Suspicious' || tx.riskScore >= cfg.minRiskScore;

        if (
          cfg.enabled &&
          meetsPolicy &&
          isValidEmailAddress(cfg.recipientEmail) &&
          gmailTokenRef.current &&
          !sentEmailIdsRef.current.has(tx.id)
        ) {
          sentEmailIdsRef.current.add(tx.id);
          void dispatchEmailAlert(tx, cfg.recipientEmail, true);
        }
      } catch {
        // Ignore malformed SSE event
      }
    });

    es.addEventListener('review', (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data) as {
          transaction: TransactionRecord;
          metrics: DashboardMetrics;
        };
        setMetrics(payload.metrics);
        setRecentTransactions((prev) =>
          prev.map((t) => (t.id === payload.transaction.id ? payload.transaction : t))
        );
        setAlerts((prev) =>
          prev.map((a) =>
            a.transactionId === payload.transaction.id ? { ...a, acknowledged: true } : a
          )
        );
        setRefreshToken((n) => n + 1);
      } catch {
        // Ignore malformed SSE event
      }
    });

    return () => {
      es.close();
    };
  }, [dispatchEmailAlert]);

  const simulateOneTransaction = useCallback(
    async (
      scenario: 'auto' | 'normal' | 'medium_anomaly' | 'high_fraud' = 'auto',
      silent = false
    ) => {
      setSimulating(true);
      try {
        const res = await fetch('/api/transactions/simulate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scenario }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Simulation failed.');
        if (!silent) {
          const tx = data.transaction as TransactionRecord;
          showToast(
            `${tx.id} · ${tx.riskScore}/100 (${tx.riskLevel}) · ${tx.location}`,
            tx
          );
        }
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Unable to simulate transaction.');
        }
      } finally {
        setSimulating(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (liveStreaming) {
      simulateOneTransaction('auto', true);
      streamTimerRef.current = setInterval(() => {
        simulateOneTransaction('auto', true);
      }, 3800);
    } else if (streamTimerRef.current) {
      clearInterval(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    return () => {
      if (streamTimerRef.current) {
        clearInterval(streamTimerRef.current);
        streamTimerRef.current = null;
      }
    };
  }, [liveStreaming, simulateOneTransaction]);

  function handleNavigate(view: ViewKey, riskFilter?: RiskLevel, searchSeed?: string) {
    if (view === 'transactions') {
      setTxRiskFilter(riskFilter || 'All');
      setTxSearchSeed(searchSeed || '');
    }
    setActiveView(view);
    setMobileNavOpen(false);
  }

  async function openTransactionById(id: string) {
    const existing = recentTransactions.find((t) => t.id === id);
    if (existing) {
      setSelectedTx(existing);
      return;
    }
    try {
      const res = await fetch(`/api/transactions/${encodeURIComponent(id)}`);
      if (!res.ok) return;
      const data: TransactionRecord = await res.json();
      setSelectedTx(data);
    } catch {
      showToast('Could not load transaction details.');
    }
  }

  async function handleAcknowledgeAlert(alertId: number) {
    try {
      const res = await fetch(`/api/alerts/${alertId}/acknowledge`, { method: 'POST' });
      if (!res.ok) return;
      const data = await res.json();
      setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a)));
      if (data.metrics) setMetrics(data.metrics);
    } catch {
      // ignore transient error
    }
  }

  async function handleAcknowledgeAll() {
    try {
      const res = await fetch('/api/alerts/acknowledge-all', { method: 'POST' });
      if (!res.ok) return;
      const data = await res.json();
      setAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })));
      if (data.metrics) setMetrics(data.metrics);
    } catch {
      // ignore transient error
    }
  }

  function handleTransactionUpdated(updated: TransactionRecord) {
    setSelectedTx(updated);
    setRecentTransactions((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }

  function handleReviewSubmitted(updated: TransactionRecord) {
    setSelectedTx(updated);
    setRecentTransactions((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setRefreshToken((n) => n + 1);
  }

  // Wait briefly for Firebase Auth state before deciding whether to show LoginPage
  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060d24] text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-cyan-400 shadow-lg">
            <Shield className="h-6 w-6 animate-pulse text-white" />
          </div>
          <p className="text-xs font-semibold tracking-wider text-indigo-200 uppercase">
            Initializing FraudShield…
          </p>
        </div>
      </div>
    );
  }

  // Dedicated Full-Screen Login Page
  if (!user && !guestMode) {
    return <LoginPage onContinueAsGuest={enterGuestMode} />;
  }

  const unreadAlertsCount = alerts.filter((a) => !a.acknowledged).length;

  const navItems: Array<{
    key: ViewKey;
    label: string;
    icon: typeof LayoutDashboard;
    activeGrad: string;
    count?: number;
  }> = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard, activeGrad: 'from-indigo-500 to-cyan-500' },
    { key: 'transactions', label: 'Transactions', icon: ListOrdered, activeGrad: 'from-cyan-500 to-emerald-500' },
    { key: 'review', label: 'Review Queue', icon: ShieldCheck, activeGrad: 'from-amber-500 to-orange-500', count: metrics?.pendingReviewCount || 0 },
    { key: 'customers', label: 'Customers', icon: Users, activeGrad: 'from-sky-500 to-indigo-500' },
    { key: 'simulator', label: 'Risk Simulator', icon: SlidersHorizontal, activeGrad: 'from-violet-500 to-fuchsia-500' },
    { key: 'emailAlerts', label: 'Email Alerts', icon: Mail, activeGrad: 'from-rose-500 to-amber-500' },
    { key: 'voice', label: 'Voice & Translate', icon: Mic, activeGrad: 'from-pink-500 to-indigo-500' },
    { key: 'audit', label: 'Audit Log', icon: History, activeGrad: 'from-emerald-500 to-teal-500' },
  ];

  const currentViewMeta = VIEW_LABELS[activeView];

  const renderSidebarContent = () => (
    <div className="fs-sidebar-gradient flex h-full flex-col text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
        <button
          type="button"
          onClick={() => handleNavigate('overview')}
          className="flex items-center gap-3 text-left"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 text-white shadow-lg shadow-indigo-950/60">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-[18px] font-extrabold tracking-tight whitespace-nowrap">
              FraudShield
            </span>
            <span className="block text-[10px] font-semibold tracking-wider text-cyan-300/90 uppercase">
              AI Risk Command
            </span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="rounded-md p-1 text-slate-300 hover:bg-white/10 lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav
        className="scroll-subtle-dark flex-1 space-y-1.5 overflow-y-auto px-3 py-5"
        aria-label="Main navigation"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleNavigate(item.key)}
              className={`group flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-[13px] font-semibold transition-all whitespace-nowrap ${
                active
                  ? `bg-gradient-to-r ${item.activeGrad} text-white shadow-md shadow-indigo-950/40`
                  : 'text-indigo-100/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 transition-colors ${
                    active ? 'text-white' : 'text-indigo-300 group-hover:text-cyan-200'
                  }`}
                />
                {item.label}
              </span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span
                  className={`font-mono text-[11px] font-bold tabular-nums ${
                    active ? 'text-white' : 'text-amber-300'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Account Panel */}
      <div className="border-t border-white/10 p-4">
        {user ? (
          <div className="space-y-2.5 rounded-xl bg-white/10 p-3">
            <div className="flex items-center gap-2.5">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Analyst'}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-cyan-300/60"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-indigo-500 text-xs font-bold text-white">
                  {(user.displayName || 'A').slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-white">
                  {user.displayName || 'Fraud Analyst'}
                </div>
                <div className="truncate text-[10px] font-medium text-cyan-200">
                  {isAdmin ? 'Admin · Cloud Synced' : 'Analyst · Cloud Synced'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void exitToLogin()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-100 transition-colors hover:bg-white/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center gap-3 rounded-xl bg-white/8 px-3 py-2.5">
              {!avatarError ? (
                <img
                  src="/src/assets/images/avatar_lead_analyst.jpg"
                  alt="Demo Guest Analyst"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarError(true)}
                  className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-cyan-300/40"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-xs font-bold text-white">
                  DG
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">Demo Guest</div>
                <div className="truncate text-[11px] text-indigo-200/80">Local Preview Mode</div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 px-2 py-2 text-[11px] font-bold text-slate-950 shadow-sm hover:opacity-95 disabled:opacity-60"
              >
                <LogIn className="h-3 w-3" />
                Google
              </button>
              <button
                type="button"
                onClick={() => void exitToLogin()}
                className="rounded-xl bg-white/10 px-2 py-2 text-[11px] font-semibold text-indigo-100 hover:bg-white/20"
              >
                Login Page
              </button>
            </div>
          </div>
        )}
        <p className="mt-3 px-1 text-[10px] leading-relaxed text-indigo-200/75">
          Synthetic demo dataset only · Human approval required before blocking.
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen text-slate-900">
      <aside className="hidden w-[258px] shrink-0 shadow-2xl lg:sticky lg:top-0 lg:block lg:h-screen">
        {renderSidebarContent()}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation backdrop"
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 bg-indigo-950/60 backdrop-blur-[2px]"
          />
          <aside className="relative z-10 h-full w-[268px] shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-indigo-200/60 bg-white/90 px-4 py-3.5 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg p-2 text-indigo-700 hover:bg-indigo-50 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-[17px] font-extrabold tracking-tight text-slate-900">
                {currentViewMeta.title}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block">
                {currentViewMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Quick Command Palette Trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 px-3 py-2 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-100/70 xl:inline-flex"
              title="Open Quick Command Palette (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Quick jump</span>
              <kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-600 shadow-2xs">
                ⌘K
              </kbd>
            </button>

            <CurrencySelector />

            {/* Notification Bell Drawer Trigger */}
            <button
              type="button"
              onClick={() => setAlertsDrawerOpen(true)}
              className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-white text-indigo-800 transition-colors hover:bg-indigo-50"
              aria-label="Open live alerts center"
              title="Open Alerts Center"
            >
              <Bell className="h-4 w-4" />
              {unreadAlertsCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-gradient-to-r from-rose-500 to-pink-600 px-1 font-mono text-[10px] font-bold text-white shadow-xs tabular-nums">
                  {unreadAlertsCount > 9 ? '9+' : unreadAlertsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setLiveStreaming((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                liveStreaming
                  ? 'border-emerald-600 bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-sm'
                  : 'border-indigo-200 bg-white text-indigo-900 hover:border-indigo-400 hover:bg-indigo-50'
              }`}
            >
              {liveStreaming ? (
                <>
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                  <Pause className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Stop</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="hidden sm:inline">Stream</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={simulating}
              onClick={() => simulateOneTransaction('auto')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-all hover:opacity-95 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Simulate</span>
            </button>

            <button
              type="button"
              onClick={() => triggerCsvDownload(`/api/transactions/export?${csvQueryParams()}`)}
              className="hidden items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-900 transition-colors hover:bg-indigo-50 sm:inline-flex whitespace-nowrap shrink-0"
              title="Download CSV report"
            >
              <Download className="h-3.5 w-3.5 text-indigo-600" />
              CSV
            </button>
          </div>
        </header>

        {toast && (
          <div className="animate-toast-in fixed right-5 bottom-5 z-40 flex max-w-sm items-center gap-3 rounded-2xl border border-indigo-400/30 bg-gradient-to-r from-indigo-950 to-slate-900 px-4 py-3 text-xs text-white shadow-2xl">
            <Activity className="h-4 w-4 shrink-0 text-cyan-300" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{toast.message}</div>
              {toast.tx && (
                <div
                  className={`mt-0.5 text-[11px] font-semibold ${getRiskTextColor(toast.tx.riskLevel)
                    .replace('text-[#B91C1C]', 'text-rose-300')
                    .replace('text-[#B45309]', 'text-amber-300')
                    .replace('text-[#15803D]', 'text-emerald-300')}`}
                >
                  {toast.tx.status === 'Suspicious' ? 'Held for human review' : 'Auto-cleared'}
                </div>
              )}
            </div>
            {toast.tx && (
              <button
                type="button"
                onClick={() => {
                  setSelectedTx(toast.tx!);
                  setToast(null);
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-gradient-to-r from-cyan-500 to-indigo-500 px-2.5 py-1.5 text-[11px] font-bold text-white transition-opacity hover:opacity-90"
              >
                Inspect
                <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
        )}

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {loading && !metrics ? (
            <div className="space-y-6">
              <div className="h-44 animate-pulse rounded-2xl bg-indigo-100/70" />
              <div className="grid grid-cols-2 gap-4 xl:grid-cols-5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-28 animate-pulse rounded-2xl bg-white" />
                ))}
              </div>
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="h-80 animate-pulse rounded-2xl bg-white lg:col-span-8" />
                <div className="h-80 animate-pulse rounded-2xl bg-white lg:col-span-4" />
              </div>
            </div>
          ) : loadError ? (
            <div className="fs-surface rounded-2xl p-8 text-center">
              <p className="text-sm font-semibold text-rose-800">{loadError}</p>
              <button
                type="button"
                onClick={loadInitialData}
                className="mt-4 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2 text-xs font-bold text-white hover:opacity-95"
              >
                Retry Connection
              </button>
            </div>
          ) : activeView === 'overview' && metrics ? (
            <OverviewView
              metrics={metrics}
              recentTransactions={recentTransactions}
              alerts={alerts}
              highlightedTxId={highlightedTxId}
              liveStreaming={liveStreaming}
              onSelectTransaction={setSelectedTx}
              onSelectTransactionById={openTransactionById}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onAcknowledgeAll={handleAcknowledgeAll}
              onSimulateFraud={() => simulateOneTransaction('high_fraud')}
              onNavigate={handleNavigate}
            />
          ) : activeView === 'transactions' ? (
            <TransactionsView
              refreshToken={refreshToken}
              initialRiskFilter={txRiskFilter}
              initialSearch={txSearchSeed}
              onSelectTransaction={setSelectedTx}
            />
          ) : activeView === 'review' ? (
            <ReviewQueueView
              refreshToken={refreshToken}
              onReviewCompleted={handleReviewSubmitted}
              onSimulateFraud={() => simulateOneTransaction('high_fraud')}
            />
          ) : activeView === 'customers' ? (
            <CustomersView
              customers={customers}
              transactions={recentTransactions}
              onFilterCustomerTransactions={(custId) =>
                handleNavigate('transactions', undefined, custId)
              }
              onSelectTransaction={setSelectedTx}
            />
          ) : activeView === 'simulator' ? (
            <SimulatorView
              customers={customers}
              modelMeta={modelMeta}
              onTransactionSaved={(tx) => {
                setRefreshToken((n) => n + 1);
                showToast(`Saved ${tx.id} (${tx.riskScore}/100) to SQLite`, tx);
              }}
              onInspectTransaction={setSelectedTx}
            />
          ) : activeView === 'emailAlerts' ? (
            <EmailAlertsView
              settings={emailSettings}
              onUpdateSettings={setEmailSettings}
              recentTransactions={recentTransactions}
              onSendManualAlert={(tx, recipientOverride) =>
                dispatchEmailAlert(tx, recipientOverride, false)
              }
              onSelectTransactionById={openTransactionById}
              logRefreshToken={emailLogRefreshToken}
            />
          ) : activeView === 'voice' ? (
            <VoiceStudioView />
          ) : (
            <AuditLogView
              refreshToken={refreshToken}
              onSelectTransactionById={openTransactionById}
            />
          )}
        </main>

        <footer className="border-t border-indigo-100/80 bg-white/80 px-4 py-3 text-[11px] text-slate-500 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
            <span>FraudShield · Synthetic Banking &amp; FinTech Demonstration Platform</span>
            <span>All transactions and customer profiles are synthetic · Human approval required</span>
          </div>
        </footer>
      </div>

      <TransactionDrawer
        transaction={selectedTx}
        onClose={() => setSelectedTx(null)}
        onTransactionUpdated={handleTransactionUpdated}
        onReviewSubmitted={handleReviewSubmitted}
        onSendEmailAlert={(tx) => dispatchEmailAlert(tx, undefined, false)}
      />

      <AlertsDrawer
        open={alertsDrawerOpen}
        alerts={alerts}
        onClose={() => setAlertsDrawerOpen(false)}
        onSelectTransactionById={openTransactionById}
        onAcknowledgeAlert={handleAcknowledgeAlert}
        onAcknowledgeAll={handleAcknowledgeAll}
      />

      <CommandPalette
        open={paletteOpen}
        transactions={recentTransactions}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(v) => handleNavigate(v)}
        onSimulateFraud={() => simulateOneTransaction('high_fraud')}
        onToggleStream={() => setLiveStreaming((prev) => !prev)}
        onOpenAlerts={() => setAlertsDrawerOpen(true)}
        onSelectTransaction={setSelectedTx}
      />
    </div>
  );
}
