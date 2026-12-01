import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application ErrorBoundary caught error:', error, info);
  }

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let parsedDetail: string | null = null;
    try {
      const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error && parsed.operationType) {
        parsedDetail = `Firestore ${parsed.operationType} on "${parsed.path ?? 'unknown'}": ${parsed.error}`;
      }
    } catch {
      parsedDetail = null;
    }

    return (
      <div className="min-h-screen bg-[#080D18] text-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-xl border border-[#EF4444]/40 bg-[#141F30] p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-[#F8FAFC]">
                DeepGuard AI Encountered an Error
              </h1>
              <p className="text-xs text-[#94A3B8]">
                Protected session boundary prevented an unhandled crash.
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#080D18] p-3.5 font-mono text-xs text-[#FCA5A5] break-words">
            {parsedDetail || this.state.message}
          </div>

          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              window.location.reload();
            }}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#080D18] hover:bg-[#34D399]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reload Application
          </button>
        </div>
      </div>
    );
  }
}
