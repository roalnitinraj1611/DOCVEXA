import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw, ArrowLeft } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
  resetLabel?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('DOCVEXA boundary caught error:', error, info);
  }

  private handleReset = () => {
    this.setState({ error: null });
    if (this.props.onReset) {
      this.props.onReset();
    } else {
      window.location.reload();
    }
  };

  render() {
    if (this.state.error) {
      const hasCustomReset = Boolean(this.props.onReset);
      return (
        <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[var(--dv-canvas)] px-6 text-center text-[var(--dv-text)]">
          <div className="w-full max-w-md rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-8">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-rose-500/12 text-rose-500">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="font-display text-2xl font-semibold">
              {this.props.fallbackTitle ?? 'Something went wrong'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--dv-text-muted)]">
              {this.state.error.message ||
                'An unexpected error occurred while displaying this view.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={this.handleReset}
                className="flex h-11 items-center gap-2 rounded-xl bg-[var(--dv-accent)] px-5 text-sm font-medium text-white transition-colors hover:bg-[var(--dv-accent-hover)] dark:text-[#041C14]"
              >
                {hasCustomReset ? (
                  <ArrowLeft className="h-4 w-4" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
                {this.props.resetLabel ?? (hasCustomReset ? 'Back to Library' : 'Reload DOCVEXA')}
              </button>
              {hasCustomReset && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="flex h-11 items-center gap-2 rounded-xl border border-[var(--dv-border)] px-4 text-sm font-medium text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]"
                >
                  <RotateCcw className="h-4 w-4" />
                  Reload App
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
