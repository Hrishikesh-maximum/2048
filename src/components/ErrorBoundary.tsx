import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ChunkErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="min-h-dvh flex flex-col items-center justify-center gap-3 p-4 text-center"
          style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
        >
          <div className="surface-card max-w-xs w-full rounded-2xl p-5 space-y-3">
            <p className="text-sm font-semibold">Couldn&apos;t load this view</p>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Check your network connection or return to your active game board.
            </p>
            <button
              type="button"
              onClick={this.handleRetry}
              className="w-full h-10 rounded-lg text-xs font-medium hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
              }}
            >
              Back to Game
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
