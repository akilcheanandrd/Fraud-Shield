import {
  ArrowRight,
  Globe2,
  Gauge,
  Mic,
  Shield,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface LoginPageProps {
  onContinueAsGuest: () => void;
}

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: 'Explainable ML Scoring',
    desc: '6-signal risk engine scoring every synthetic payment from 0–100 with full contribution bars.',
    color: 'from-emerald-400 to-teal-500',
  },
  {
    icon: Gauge,
    title: 'Gemini Decision 2 Triage',
    desc: 'Calibrated yes/no fraud probabilities, routing queues, and 5-level review urgency rubrics.',
    color: 'from-cyan-400 to-indigo-500',
  },
  {
    icon: Globe2,
    title: '3D Risk Corridor Globe',
    desc: 'Interactive Three.js global map connecting hubs with emerald, amber, and crimson arcs.',
    color: 'from-violet-400 to-fuchsia-500',
  },
  {
    icon: Mic,
    title: 'Live Voice & Translation',
    desc: 'Hands-free Gemini 4 Live analyst briefings and real-time speech translation in 20+ languages.',
    color: 'from-amber-400 to-rose-500',
  },
];

export function LoginPage({ onContinueAsGuest }: LoginPageProps) {
  const { signInWithGoogle, signingIn, authError, clearAuthError } = useAuth();

  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-hidden bg-[#060d24] text-white lg:flex-row">
      {/* Vibrant Ambient Gradients */}
      <div
        className="pointer-events-none absolute inset-0 opacity-80"
        style={{
          background:
            'radial-gradient(circle at 15% 20%, rgba(99, 102, 241, 0.35) 0%, transparent 45%), radial-gradient(circle at 80% 15%, rgba(6, 182, 212, 0.28) 0%, transparent 42%), radial-gradient(circle at 60% 85%, rgba(236, 72, 153, 0.22) 0%, transparent 45%)',
        }}
      />

      {/* Left Showcase Panel */}
      <section className="relative flex flex-1 flex-col justify-between overflow-hidden px-7 py-10 sm:px-12 lg:px-16 lg:py-14">
        <img
          src="/src/assets/images/fraudshield_hero_bg.jpg"
          alt=""
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 mix-blend-screen"
        />

        <div className="relative z-10">
          {/* Brand Lockup */}
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 shadow-lg shadow-indigo-900/60">
              <Shield className="h-6 w-6 text-white" />
            </div>
            <div>
              <div className="text-2xl font-extrabold tracking-tight text-white">FraudShield</div>
              <div className="text-[11px] font-semibold tracking-widest text-cyan-300 uppercase">
                Real-Time AI Fraud Detection
              </div>
            </div>
          </div>

          <h1
            className="mt-10 max-w-xl text-3xl leading-tight font-extrabold tracking-tight text-white sm:text-5xl"
            style={{ textWrap: 'balance' }}
          >
            Smarter fraud defense with{' '}
            <span className="bg-gradient-to-r from-cyan-300 via-indigo-300 to-fuchsia-300 bg-clip-text text-transparent">
              human-in-the-loop
            </span>{' '}
            control
          </h1>

          <p className="mt-4 max-w-lg text-sm leading-relaxed text-indigo-100/90 sm:text-base">
            Monitor global payment corridors in real time, inspect explainable ML scores, run
            calibrated AI triage, and collaborate across 140+ currencies with an immutable audit
            trail.
          </p>

          {/* Feature Grid */}
          <div className="mt-9 grid max-w-xl grid-cols-1 gap-3.5 sm:grid-cols-2">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-white/12 bg-white/6 p-4 backdrop-blur-sm transition-colors hover:bg-white/10"
                >
                  <div
                    className={`mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br ${item.color} text-white shadow-sm`}
                  >
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <div className="text-sm font-bold text-white">{item.title}</div>
                  <p className="mt-1 text-xs leading-relaxed text-indigo-100/75">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 mt-10 flex flex-wrap items-center gap-4 border-t border-white/10 pt-5 text-xs text-indigo-200/80">
          <span className="inline-flex items-center gap-1.5">
            <UserCheck className="h-4 w-4 text-emerald-300" />
            Mandatory human approval before blocking
          </span>
          <span aria-hidden="true">·</span>
          <span>100% synthetic demonstration data</span>
        </div>
      </section>

      {/* Right Authentication Card */}
      <section className="relative z-10 flex w-full items-center justify-center px-6 py-10 lg:w-[480px] lg:shrink-0 lg:px-10">
        <div className="w-full max-w-md rounded-3xl border border-white/15 bg-white p-8 text-slate-900 shadow-2xl shadow-indigo-950/60">
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" />
            Analyst Command Portal
          </div>

          <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900">
            Welcome to FraudShield
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Sign in with your Google account to sync currency preferences, saved Risk Simulator
            scenarios, and review decisions to Firestore.
          </p>

          {authError && (
            <div className="mt-4 flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <span>{authError}</span>
              <button
                type="button"
                onClick={clearAuthError}
                className="shrink-0 font-bold text-rose-700 hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void signInWithGoogle()}
              className="flex w-full items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-200 transition-all hover:opacity-95 disabled:opacity-60"
            >
              <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#FFFFFF"
                  d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.24-.94 2.29-2 2.99v2.48h3.23c1.89-1.74 2.98-4.3 2.98-7.35 0-.37-.03-.74-.1-1.1z"
                />
                <path
                  fill="#E0E7FF"
                  d="M12.17 21c2.7 0 4.96-.9 6.61-2.45l-3.23-2.48c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.75-5.59-4.12H3.24v2.58C4.88 18.75 8.26 21 12.17 21z"
                />
                <path
                  fill="#C7D2FE"
                  d="M6.58 12.91c-.2-.6-.31-1.24-.31-1.91s.11-1.31.31-1.91V6.51H3.24A9 9 0 0 0 2.17 11c0 1.61.39 3.13 1.07 4.49l3.34-2.58z"
                />
                <path
                  fill="#FFFFFF"
                  d="M12.17 4.97c1.47 0 2.79.51 3.83 1.5l2.87-2.87C17.12 1.97 14.86 1 12.17 1 8.26 1 4.88 3.25 3.24 6.51l3.34 2.58c.79-2.37 2.99-4.12 5.59-4.12z"
                />
              </svg>
              {signingIn ? 'Signing in with Google…' : 'Continue with Google'}
            </button>

            <div className="relative py-2">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-[11px] font-semibold text-slate-400 uppercase">
                <span className="bg-white px-3">Or preview instantly</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onContinueAsGuest}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/60 px-5 py-3 text-sm font-bold text-indigo-900 transition-colors hover:border-indigo-300 hover:bg-indigo-100/80"
            >
              Explore Demo Workspace
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-6 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-xs text-slate-600">
            <div className="font-bold text-slate-800">Responsible AI &amp; Security</div>
            <ul className="mt-1.5 space-y-1 text-[11px] leading-relaxed">
              <li>• Protected by Firebase Auth &amp; Zero-Trust Firestore rules</li>
              <li>• No real banking credentials or customer PII stored</li>
              <li>• Demo guest mode lets reviewers inspect synthetic telemetry locally</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
