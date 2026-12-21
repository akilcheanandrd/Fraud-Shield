import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Cloud, Play, Save, Sparkles, Trash2 } from 'lucide-react';
import type {
  CustomerProfile,
  ModelMetadata,
  PaymentMethod,
  ScorePreviewResult,
  TransactionRecord,
} from '../types.ts';
import {
  getRiskBarColor,
  getRiskTextColor,
} from '../utils/format.ts';
import { useCurrency } from '../context/CurrencyContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';

interface SimulatorViewProps {
  customers: CustomerProfile[];
  modelMeta: ModelMetadata | null;
  onTransactionSaved: (tx: TransactionRecord) => void;
  onInspectTransaction: (tx: TransactionRecord) => void;
}

const CITY_OPTIONS = [
  { label: 'New York, NY (USA)', city: 'New York, NY', country: 'USA' },
  { label: 'Chicago, IL (USA)', city: 'Chicago, IL', country: 'USA' },
  { label: 'San Francisco, CA (USA)', city: 'San Francisco, CA', country: 'USA' },
  { label: 'London (UK)', city: 'London', country: 'UK' },
  { label: 'Singapore (Singapore)', city: 'Singapore', country: 'Singapore' },
  { label: 'Tokyo (Japan)', city: 'Tokyo', country: 'Japan' },
  { label: 'Dubai (UAE — Elevated)', city: 'Dubai', country: 'UAE' },
  { label: 'Lagos (Nigeria — Elevated)', city: 'Lagos', country: 'Nigeria' },
  { label: 'Bucharest (Romania — Elevated)', city: 'Bucharest', country: 'Romania' },
  { label: 'São Paulo (Brazil — Elevated)', city: 'São Paulo', country: 'Brazil' },
];

const CATEGORIES = [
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

const PAYMENT_METHODS: PaymentMethod[] = [
  'Credit Card',
  'Debit Card',
  'Wire Transfer',
  'Digital Wallet',
  'ACH Transfer',
];

export function SimulatorView({
  customers,
  modelMeta,
  onTransactionSaved,
  onInspectTransaction,
}: SimulatorViewProps) {
  const { currency, convertFromUsd, convertToUsd, formatMoney } = useCurrency();
  const { user, savedScenarios, saveScenarioToCloud, deleteScenarioFromCloud, signInWithGoogle } =
    useAuth();
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMsg, setCloudMsg] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState(customers[0]?.customerId || 'CUST-1001');
  const [merchant, setMerchant] = useState('BitVault Exchange');
  const [category, setCategory] = useState('Crypto');
  const [usdAmount, setUsdAmount] = useState(4200);
  const [amountInput, setAmountInput] = useState(() =>
    String(Math.round(4200 * currency.rateFromUsd))
  );
  const [locationIdx, setLocationIdx] = useState(7); // Lagos
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Wire Transfer');
  const [txFrequency1h, setTxFrequency1h] = useState(6);
  const [rapidBurst5m, setRapidBurst5m] = useState(3);
  const [isNewDevice, setIsNewDevice] = useState(true);
  const [ipRisk, setIpRisk] = useState(78);
  const [hourOfDay, setHourOfDay] = useState(2);

  // Sync displayed amount input whenever the user switches global currency
  useEffect(() => {
    const dec = currency.decimals ?? 2;
    const converted = convertFromUsd(usdAmount);
    setAmountInput(dec === 0 ? String(Math.round(converted)) : String(Number(converted.toFixed(dec))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currency.code]);

  const [result, setResult] = useState<ScorePreviewResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (customers.length > 0 && !customers.some((c) => c.customerId === customerId)) {
      setCustomerId(customers[0].customerId);
    }
  }, [customers, customerId]);

  const selectedCustomer = customers.find((c) => c.customerId === customerId);

  function setPresetAmountUsd(targetUsd: number) {
    setUsdAmount(targetUsd);
    const dec = currency.decimals ?? 2;
    const converted = convertFromUsd(targetUsd);
    setAmountInput(dec === 0 ? String(Math.round(converted)) : String(Number(converted.toFixed(dec))));
  }

  function applyPreset(preset: 'normal' | 'medium' | 'fraud') {
    if (preset === 'normal') {
      const homeIdx = CITY_OPTIONS.findIndex(
        (c) => selectedCustomer && c.city === selectedCustomer.homeLocation
      );
      setMerchant('Harbor Fresh Market');
      setCategory('Groceries');
      setPresetAmountUsd(Math.round(selectedCustomer?.avgAmount || 120));
      setLocationIdx(homeIdx >= 0 ? homeIdx : 0);
      setPaymentMethod('Debit Card');
      setTxFrequency1h(1);
      setRapidBurst5m(1);
      setIsNewDevice(false);
      setIpRisk(12);
      setHourOfDay(14);
    } else if (preset === 'medium') {
      setMerchant('Apex Digital Hub');
      setCategory('Electronics');
      setPresetAmountUsd(Math.round((selectedCustomer?.avgAmount || 180) * 3.1));
      setLocationIdx(3); // London
      setPaymentMethod('Credit Card');
      setTxFrequency1h(4);
      setRapidBurst5m(2);
      setIsNewDevice(true);
      setIpRisk(46);
      setHourOfDay(22);
    } else {
      setMerchant('BitVault Exchange');
      setCategory('Crypto');
      setPresetAmountUsd(Math.round((selectedCustomer?.avgAmount || 200) * 9.5));
      setLocationIdx(7); // Lagos
      setPaymentMethod('Wire Transfer');
      setTxFrequency1h(8);
      setRapidBurst5m(4);
      setIsNewDevice(true);
      setIpRisk(88);
      setHourOfDay(3);
    }
    setResult(null);
  }

  async function runScore(saveToDb: boolean) {
    setLoading(true);
    setError(null);
    const city = CITY_OPTIONS[locationIdx] || CITY_OPTIONS[0];
    try {
      const res = await fetch('/api/transactions/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
          merchant,
          category,
          amount: Number(usdAmount),
          location: city.city,
          country: city.country,
          paymentMethod,
          txFrequency1h,
          rapidBurst5m,
          isNewDevice,
          ipRisk,
          hourOfDay,
          saveToDb,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to score transaction.');
      setResult(data);
      if (saveToDb && data.savedTransaction) {
        onTransactionSaved(data.savedTransaction);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to score transaction.');
    } finally {
      setLoading(false);
    }
  }

  // Automatically preview live risk score smoothly as the user tweaks parameters
  useEffect(() => {
    if (!Number.isFinite(usdAmount) || usdAmount <= 0) return;
    const timer = setTimeout(() => {
      runScore(false);
    }, 180);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId, usdAmount, category, locationIdx, paymentMethod, txFrequency1h, rapidBurst5m, isNewDevice, ipRisk, hourOfDay]);

  const gaugePct = result ? result.riskScore : 0;
  const gaugeColor = result ? getRiskBarColor(result.riskScore) : '#CBD5E1';
  const radius = 64;
  const halfCirc = Math.PI * radius;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Model Evaluation Strip */}
      {modelMeta && (
        <section className="fs-surface rounded-xl px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-[15px] font-semibold text-[#0F1E33]">{modelMeta.name}</h2>
              <p className="text-xs text-slate-500">
                {modelMeta.algorithm} · {modelMeta.trainingSamples.toLocaleString()} synthetic
                training samples
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-6 text-xs">
              <div>
                <div className="text-slate-500">Accuracy</div>
                <div className="font-mono font-semibold text-[#0F1E33] tabular-nums">
                  {(modelMeta.accuracy * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-slate-500">Precision</div>
                <div className="font-mono font-semibold text-[#0F1E33] tabular-nums">
                  {(modelMeta.precision * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-slate-500">Recall</div>
                <div className="font-mono font-semibold text-[#0F1E33] tabular-nums">
                  {(modelMeta.recall * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-slate-500">ROC-AUC</div>
                <div className="font-mono font-semibold text-[#0F1E33] tabular-nums">
                  {modelMeta.rocAuc.toFixed(3)}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Input Scenario Builder */}
        <section className="fs-surface rounded-xl p-6 lg:col-span-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[#0F1E33]">
                Test Synthetic Transaction
              </h3>
              <p className="text-xs text-slate-500">
                Adjust behavioral signals to observe real-time risk scoring
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset('normal')}
                className="rounded-md border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                Normal Spend
              </button>
              <button
                type="button"
                onClick={() => applyPreset('medium')}
                className="rounded-md border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                Elevated Risk
              </button>
              <button
                type="button"
                onClick={() => applyPreset('fraud')}
                className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-800 hover:bg-red-100"
              >
                High-Risk Fraud
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs">
              <span className="mb-1 block font-medium text-slate-600">Synthetic Customer</span>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F1E33] focus:border-[#0B192C] focus:outline-none"
              >
                {customers.map((c) => (
                  <option key={c.customerId} value={c.customerId}>
                    {c.customerId} · {c.homeLocation} (avg {formatMoney(c.avgAmount)})
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs">
              <span className="mb-1 block font-medium text-slate-600">
                Transaction Amount ({currency.code} · {currency.symbol})
              </span>
              <input
                type="number"
                min="1"
                step={currency.decimals === 0 ? '1' : '0.01'}
                value={amountInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setAmountInput(val);
                  const n = Number(val);
                  if (Number.isFinite(n) && n > 0) {
                    setUsdAmount(convertToUsd(n));
                  }
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-[#0F1E33] focus:border-[#0B192C] focus:outline-none"
              />
            </label>

            <label className="text-xs">
              <span className="mb-1 block font-medium text-slate-600">Merchant Name</span>
              <input
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F1E33] focus:border-[#0B192C] focus:outline-none"
              />
            </label>

            <label className="text-xs">
              <span className="mb-1 block font-medium text-slate-600">Merchant Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F1E33] focus:border-[#0B192C] focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs">
              <span className="mb-1 block font-medium text-slate-600">Transaction Location</span>
              <select
                value={locationIdx}
                onChange={(e) => setLocationIdx(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F1E33] focus:border-[#0B192C] focus:outline-none"
              >
                {CITY_OPTIONS.map((city, idx) => (
                  <option key={city.city} value={idx}>
                    {city.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs">
              <span className="mb-1 block font-medium text-slate-600">Payment Method</span>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F1E33] focus:border-[#0B192C] focus:outline-none"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-5 space-y-4 border-t border-slate-100 pt-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-xs">
                <div className="mb-1 flex justify-between">
                  <span className="font-medium text-slate-600">Hourly Frequency (1h)</span>
                  <span className="font-mono font-semibold text-[#0F1E33] tabular-nums">
                    {txFrequency1h} tx
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={15}
                  value={txFrequency1h}
                  onChange={(e) => setTxFrequency1h(Number(e.target.value))}
                  className="w-full accent-[#0B192C]"
                />
              </label>

              <label className="text-xs">
                <div className="mb-1 flex justify-between">
                  <span className="font-medium text-slate-600">Rapid Burst (5 min)</span>
                  <span className="font-mono font-semibold text-[#0F1E33] tabular-nums">
                    {rapidBurst5m} tx
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={8}
                  value={rapidBurst5m}
                  onChange={(e) => setRapidBurst5m(Number(e.target.value))}
                  className="w-full accent-[#0B192C]"
                />
              </label>

              <label className="text-xs">
                <div className="mb-1 flex justify-between">
                  <span className="font-medium text-slate-600">IP / Proxy Risk Score</span>
                  <span className="font-mono font-semibold text-[#0F1E33] tabular-nums">
                    {ipRisk} / 100
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={ipRisk}
                  onChange={(e) => setIpRisk(Number(e.target.value))}
                  className="w-full accent-[#0B192C]"
                />
              </label>

              <label className="text-xs">
                <div className="mb-1 flex justify-between">
                  <span className="font-medium text-slate-600">Hour of Day (UTC)</span>
                  <span className="font-mono font-semibold text-[#0F1E33] tabular-nums">
                    {String(hourOfDay).padStart(2, '0')}:00
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={23}
                  value={hourOfDay}
                  onChange={(e) => setHourOfDay(Number(e.target.value))}
                  className="w-full accent-[#0B192C]"
                />
              </label>
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={isNewDevice}
                onChange={(e) => setIsNewDevice(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-[#0B192C]"
              />
              Unrecognized / new device fingerprint
            </label>
          </div>

          {error && (
            <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => runScore(false)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-[#0F1E33] hover:bg-slate-50 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              Calculate Risk Score
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => runScore(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0B192C] px-4 py-2 text-xs font-medium text-white hover:bg-[#1A365D] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              Save to Database &amp; Queue
            </button>
          </div>
        </section>

        {/* Right: Live Risk Gauge & Factor Explanation */}
        <section className="fs-surface rounded-xl p-6 lg:col-span-5">
          <h3 className="text-[15px] font-semibold text-[#0F1E33]">Predicted Risk Score</h3>
          <p className="text-xs text-slate-500">Real-time output from the scoring engine</p>

          <div className="mt-4 flex flex-col items-center">
            <svg viewBox="0 0 180 105" className="h-32 w-56" role="img" aria-label="Fraud risk score gauge">
              <path
                d="M 26 92 A 64 64 0 0 1 154 92"
                fill="none"
                stroke="#E2E8F0"
                strokeWidth="14"
                strokeLinecap="round"
              />
              <path
                d="M 26 92 A 64 64 0 0 1 154 92"
                fill="none"
                stroke={gaugeColor}
                strokeWidth="14"
                strokeLinecap="round"
                strokeDasharray={`${(gaugePct / 100) * halfCirc} ${halfCirc}`}
                className="transition-all duration-300"
              />
              <text
                x="90"
                y="78"
                textAnchor="middle"
                className="fill-[#0F1E33] font-mono text-[32px] font-semibold"
              >
                {result ? result.riskScore : '—'}
              </text>
              <text
                x="90"
                y="96"
                textAnchor="middle"
                className="fill-slate-500 text-[11px] font-medium"
              >
                {result ? result.riskLevel : 'Awaiting calculation'}
              </text>
            </svg>

            {result && (
              <div className="mt-2 text-center text-xs text-slate-600">
                Routing Status:{' '}
                <span className={`font-semibold ${getRiskTextColor(result.riskLevel)}`}>
                  {result.suggestedStatus === 'Suspicious'
                    ? 'Held as Suspicious (Human Review)'
                    : 'Cleared as Legitimate'}
                </span>
              </div>
            )}
          </div>

          {result && (
            <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
              <div className="space-y-2.5">
                {result.featureContributions.map((fc) => (
                  <div key={fc.feature}>
                    <div className="mb-1 flex justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-[#0F1E33]">{fc.label}</span>
                      <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                        +{fc.contribution.toFixed(1)} pts
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(4, Math.min(100, fc.normalizedValue * 100))}%`,
                          backgroundColor: getRiskBarColor(fc.normalizedValue * 100),
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                {result.flaggedReasons.map((reason) => (
                  <div key={reason} className="flex items-start gap-2">
                    <AlertTriangle
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        result.riskLevel === 'High Risk'
                          ? 'text-[#DC2626]'
                          : result.riskLevel === 'Medium Risk'
                            ? 'text-[#D97706]'
                            : 'text-[#16A34A]'
                      }`}
                    />
                    <span>{reason}</span>
                  </div>
                ))}
              </div>

              {result.savedTransaction && (
                <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                    Saved as <span className="font-mono font-semibold">{result.savedTransaction.id}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onInspectTransaction(result.savedTransaction!)}
                    className="inline-flex items-center gap-1 font-medium text-[#0B192C] underline underline-offset-2 whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Inspect with AI
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Saved Cloud Scenarios (Firestore) */}
      <section className="fs-surface rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 pb-4">
          <div>
            <h3 className="flex items-center gap-2 text-[15px] font-bold text-slate-900">
              <Cloud className="h-4 w-4 text-violet-600" />
              Saved Cloud Scenarios (Firestore)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Save test configurations to your Google-synced workspace and reload them anytime.
            </p>
          </div>
          {user ? (
            <button
              type="button"
              disabled={!result || cloudBusy}
              onClick={async () => {
                if (!result) return;
                setCloudBusy(true);
                setCloudMsg(null);
                try {
                  const city = CITY_OPTIONS[locationIdx] || CITY_OPTIONS[0];
                  await saveScenarioToCloud({
                    title: `${category} · ${city.city}`,
                    category,
                    amountUsd: usdAmount,
                    location: city.city,
                    riskScore: result.riskScore,
                    riskLevel: result.riskLevel,
                  });
                  setCloudMsg('Scenario saved to your Firestore workspace.');
                } catch (err) {
                  setCloudMsg(err instanceof Error ? err.message : 'Unable to save scenario.');
                } finally {
                  setCloudBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
            >
              <Cloud className="h-3.5 w-3.5" />
              {cloudBusy ? 'Saving…' : 'Save Current Scenario'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
            >
              Sign in with Google to Save
            </button>
          )}
        </div>

        {cloudMsg && (
          <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-medium text-violet-900">
            {cloudMsg}
          </div>
        )}

        {savedScenarios.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">
            {user
              ? 'No saved scenarios yet. Adjust the sliders above and click "Save Current Scenario".'
              : 'Sign in with Google to store and sync personal fraud test scenarios across devices.'}
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {savedScenarios.map((scn) => (
              <div
                key={scn.id}
                className="flex flex-col justify-between rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/40 via-white to-violet-50/40 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-xs text-slate-900">{scn.title}</div>
                    <span
                      className={`font-mono text-xs font-extrabold tabular-nums ${getRiskTextColor(scn.riskLevel)}`}
                    >
                      {scn.riskScore}/100
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {scn.location} · {formatMoney(scn.amountUsd)}
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCategory(CATEGORIES.includes(scn.category) ? scn.category : 'Electronics');
                      setPresetAmountUsd(scn.amountUsd);
                      const idx = CITY_OPTIONS.findIndex((c) => c.city === scn.location);
                      if (idx >= 0) setLocationIdx(idx);
                    }}
                    className="text-[11px] font-bold text-indigo-700 hover:underline"
                  >
                    Load Scenario
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteScenarioFromCloud(scn.id)}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Delete scenario"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
