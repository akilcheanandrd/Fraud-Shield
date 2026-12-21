import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'An unexpected rendering error occurred.';
    try {
      const parsed = JSON.parse(message) as { error?: string; path?: string; operationType?: string };
      if (parsed.error && parsed.operationType) {
        message = `Security / Data error (${parsed.operationType} on ${parsed.path || 'unknown'}): ${parsed.error}`;
      }
    } catch {
      // plain error message
    }
    return { hasError: true, message };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('FraudShield UI Boundary:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-white">
          <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center gap-3 text-rose-400">
              <ShieldAlert className="h-6 w-6" />
              <h2 className="text-lg font-bold">Workspace Error Caught</h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95"
            >
              <RotateCcw className="h-4 w-4" />
              Reload FraudShield
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
