import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Mail,
  MailCheck,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { EmailAlertLogEntry, EmailAlertSettings, TransactionRecord } from '../types.ts';
import { formatDateTime } from '../utils/format.ts';
import { isValidEmailAddress } from '../utils/gmailAlert.ts';
import { useAuth } from '../context/AuthContext.tsx';

interface EmailAlertsViewProps {
  settings: EmailAlertSettings;
  onUpdateSettings: (next: EmailAlertSettings) => void;
  recentTransactions: TransactionRecord[];
  onSendManualAlert: (tx: TransactionRecord, recipientOverride?: string) => Promise<{ ok: boolean; error?: string }>;
  onSelectTransactionById: (id: string) => void;
  logRefreshToken: number;
}

export function EmailAlertsView({
  settings,
  onUpdateSettings,
  recentTransactions,
  onSendManualAlert,
  onSelectTransactionById,
  logRefreshToken,
}: EmailAlertsViewProps) {
  const { user, gmailAccessToken, signingIn, signInWithGoogle } = useAuth();
  const [recipientDraft, setRecipientDraft] = useState(settings.recipientEmail || user?.email || '');
  const [saveMessage, setSaveMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [logs, setLogs] = useState<EmailAlertLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);

  useEffect(() => {
    if (!recipientDraft && user?.email) {
      setRecipientDraft(user.email);
    }
  }, [user?.email, recipientDraft]);

  const loadLogs = async () => {
    setLogsLoading(true);
    try {
      const res = await fetch('/api/email-alerts');
      const data = await res.json();
      if (res.ok) setLogs(data.logs || []);
    } finally {
      setLogsLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [logRefreshToken]);

  function handleSaveRecipient() {
    const trimmed = recipientDraft.trim();
    if (!isValidEmailAddress(trimmed)) {
      setSaveMessage({ type: 'err', text: 'Please enter a valid email address (e.g., analyst@bank.com).' });
      return;
    }
    onUpdateSettings({ ...settings, recipientEmail: trimmed });
    setSaveMessage({ type: 'ok', text: `Alert recipient saved: ${trimmed}` });
  }

  async function handleSendTestEmail() {
    setTestFeedback(null);
    const targetEmail = (recipientDraft.trim() || settings.recipientEmail.trim());
    if (!isValidEmailAddress(targetEmail)) {
      setTestFeedback({ type: 'err', text: 'Enter and save a valid recipient email address first.' });
      return;
    }
    const sampleTx =
      recentTransactions.find((t) => t.status === 'Suspicious' || t.riskLevel === 'High Risk') ||
      recentTransactions[0];
    if (!sampleTx) {
      setTestFeedback({ type: 'err', text: 'No transactions available yet. Simulate one first.' });
      return;
    }
    setTestBusy(true);
    const res = await onSendManualAlert(sampleTx, targetEmail);
    setTestBusy(false);
    if (res.ok) {
      setTestFeedback({
        type: 'ok',
        text: `Test alert sent to ${targetEmail} for ${sampleTx.id} with full fraud reasons!`,
      });
      void loadLogs();
    } else {
      setTestFeedback({ type: 'err', text: res.error || 'Could not send email alert.' });
      void loadLogs();
    }
  }

  const sentCount = logs.filter((l) => l.status === 'sent').length;
  const failedCount = logs.filter((l) => l.status === 'failed').length;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Banner */}
      <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-900 via-rose-800 to-amber-700 p-6 text-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              <Mail className="h-4 w-4" />
              Automated Gmail Fraud Notifications
            </div>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight">
              Email Alert Rules &amp; Delivery Log
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-rose-50 sm:text-[13px]">
              Whenever a new suspicious transaction is detected, FraudShield automatically emails
              your configured address with the risk score, transaction details, and every reason it
              was flagged.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <div className="rounded-xl bg-white/15 px-4 py-2.5 text-center backdrop-blur-sm">
              <div className="font-mono text-xl font-extrabold text-white tabular-nums">{sentCount}</div>
              <div className="text-[11px] text-amber-100">Sent</div>
            </div>
            <div className="rounded-xl bg-white/15 px-4 py-2.5 text-center backdrop-blur-sm">
              <div className="font-mono text-xl font-extrabold text-rose-200 tabular-nums">{failedCount}</div>
              <div className="text-[11px] text-rose-100">Failed</div>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Gmail Connection & Alert Settings */}
        <section className="fs-surface space-y-5 rounded-2xl p-6 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-indigo-100 pb-3.5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <MailCheck className="h-4 w-4 text-indigo-600" />
              Gmail Connection
            </h3>
            {gmailAccessToken ? (
              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Connected
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" />
                Needs Permission
              </span>
            )}
          </div>

          <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4 text-xs text-slate-700">
            {gmailAccessToken ? (
              <p className="leading-relaxed">
                Gmail sending is active for <strong className="text-indigo-950">{user?.email || 'your Google account'}</strong>.
                Permission stays strictly in memory for security and clears when you sign out.
              </p>
            ) : (
              <div className="space-y-3">
                <p className="leading-relaxed">
                  Connect Google with Gmail permission so FraudShield can automatically deliver real
                  fraud alert emails whenever suspicious activity is detected.
                </p>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void signInWithGoogle()}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
                >
                  <Mail className="h-3.5 w-3.5" />
                  {signingIn ? 'Connecting…' : 'Connect Gmail with Google'}
                </button>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  Auto-send alert emails on suspicious transactions
                </div>
                <div className="text-[11px] text-slate-500">
                  Fires automatically during live streams, simulations, and risk scoring saves
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => onUpdateSettings({ ...settings, enabled: e.target.checked })}
                className="h-5 w-5 accent-indigo-600"
              />
            </label>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-800">
                Recipient Email Address
              </label>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={recipientDraft}
                  onChange={(e) => setRecipientDraft(e.target.value)}
                  placeholder="Enter email address for fraud alerts…"
                  className="flex-1 rounded-xl border border-indigo-200 bg-white px-3.5 py-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveRecipient}
                  className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-bold text-white hover:opacity-95 whitespace-nowrap"
                >
                  Save Email
                </button>
              </div>
              {saveMessage && (
                <p
                  className={`mt-1.5 text-[11px] font-medium ${
                    saveMessage.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {saveMessage.text}
                </p>
              )}
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-bold text-slate-800">Trigger Policy</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      triggerMode: 'suspicious_and_high',
                      minRiskScore: 45,
                    })
                  }
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs transition-all ${
                    settings.triggerMode === 'suspicious_and_high'
                      ? 'border-indigo-500 bg-indigo-50 font-bold text-indigo-950'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-200'
                  }`}
                >
                  <div>Suspicious &amp; High Risk</div>
                  <div className="mt-0.5 text-[10px] font-normal text-slate-500">
                    All held alerts (Score ≥ 45)
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      triggerMode: 'high_risk_only',
                      minRiskScore: 70,
                    })
                  }
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs transition-all ${
                    settings.triggerMode === 'high_risk_only'
                      ? 'border-rose-500 bg-rose-50 font-bold text-rose-950'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200'
                  }`}
                >
                  <div>High Risk Only</div>
                  <div className="mt-0.5 text-[10px] font-normal text-slate-500">
                    Critical threats only (Score ≥ 70)
                  </div>
                </button>
              </div>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-bold text-slate-800">Minimum Risk Score Threshold</span>
                <span className="font-mono font-extrabold text-indigo-700 tabular-nums">
                  {settings.minRiskScore} / 100
                </span>
              </div>
              <input
                type="range"
                min={30}
                max={95}
                value={settings.minRiskScore}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, minRiskScore: Number(e.target.value) })
                }
                className="w-full accent-indigo-600"
              />
            </div>

            <div className="border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={testBusy || !gmailAccessToken}
                onClick={() => void handleSendTestEmail()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 via-pink-600 to-amber-500 px-4 py-3 text-xs font-bold text-white shadow-md hover:opacity-95 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {testBusy ? 'Sending Test Fraud Alert…' : 'Send Test Suspicious Alert Email'}
              </button>
              {testFeedback && (
                <div
                  className={`mt-2.5 rounded-xl px-3.5 py-2 text-xs font-medium ${
                    testFeedback.type === 'ok'
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {testFeedback.text}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Email Preview & Reasons Explanation */}
        <section className="fs-surface flex flex-col justify-between rounded-2xl p-6 lg:col-span-6">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldAlert className="h-4 w-4 text-rose-600" />
              What Each Alert Email Includes
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Every automated alert uses a clear, human-readable HTML report:
            </p>

            <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="bg-gradient-to-r from-indigo-950 via-indigo-700 to-cyan-700 px-5 py-4 text-white">
                <div className="text-[10px] font-bold tracking-wider text-cyan-200 uppercase">
                  FraudShield Real-Time Alert
                </div>
                <div className="mt-1 text-base font-extrabold">Suspicious Transaction Detected</div>
              </div>
              <div className="space-y-3 p-5 text-xs">
                <div className="inline-block rounded-full bg-rose-600 px-3 py-1 text-[11px] font-bold text-white">
                  High Risk · Score 86/100
                </div>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-[11px]">
                  <div>
                    <span className="text-slate-500">Transaction</span>
                    <div className="font-mono font-bold text-slate-900">TXN-100XX</div>
                  </div>
                  <div>
                    <span className="text-slate-500">Recipient</span>
                    <div className="truncate font-semibold text-indigo-700">
                      {settings.recipientEmail || 'you@example.com'}
                    </div>
                  </div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                  <div className="font-bold text-rose-900">Why this transaction is suspicious:</div>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-rose-800">
                    <li>Transaction amount far exceeds customer baseline spending average</li>
                    <li>Cross-border corridor distance / elevated geographic risk</li>
                    <li>Unrecognized new device fingerprint combined with elevated IP risk</li>
                    <li>Multiple rapid transactions detected within a 5-minute window</li>
                  </ul>
                </div>
                <p className="text-[11px] text-slate-500">
                  Explicit reminder that human administrator approval is required before blocking.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Sent securely directly from your browser via Gmail API — zero passwords or SMTP keys
              stored on the server.
            </span>
          </div>
        </section>
      </div>

      {/* Email Delivery Log Table */}
      <section className="fs-surface overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-indigo-100 px-6 py-4">
          <div>
            <h3 className="text-[15px] font-bold text-slate-900">Email Alert Delivery History</h3>
            <p className="text-xs text-slate-500">
              Recorded in SQLite with exact delivery status and flagged reasons
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-indigo-50/50 text-[11px] font-bold text-slate-600">
                <th className="px-6 py-2.5">Sent At</th>
                <th className="px-3 py-2.5">Transaction</th>
                <th className="px-3 py-2.5">Recipient</th>
                <th className="px-3 py-2.5">Risk</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-6 py-2.5">Reasons Included</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logsLoading && logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    Loading email alert history…
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                    No email alerts sent yet. Connect Gmail above and trigger a suspicious
                    transaction or send a test email.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-indigo-50/30">
                    <td className="px-6 py-3 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(entry.sentAt)}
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
                    <td className="px-3 py-3 font-medium text-slate-800">{entry.recipientEmail}</td>
                    <td className="px-3 py-3 font-mono font-bold tabular-nums text-rose-700">
                      {entry.riskScore}/100
                    </td>
                    <td className="px-3 py-3">
                      {entry.status === 'sent' ? (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Sent
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 font-bold text-rose-700"
                          title={entry.errorMessage || ''}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Failed
                        </span>
                      )}
                    </td>
                    <td className="max-w-md px-6 py-3 text-[11px] text-slate-600">
                      {entry.status === 'failed' && entry.errorMessage ? (
                        <span className="text-rose-700">{entry.errorMessage}</span>
                      ) : (
                        entry.reasons.join(' · ') || '—'
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
