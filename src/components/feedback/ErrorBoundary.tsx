import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { toAppError } from '@/utils/errors';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const normalized = toAppError(error);
    return {
      hasError: true,
      errorMessage: normalized.message,
    };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[UBIKA ErrorBoundary]', error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-cloud px-6 py-12">
          <div className="w-full max-w-md rounded-xl border border-border-subtle bg-surface p-6 shadow-[var(--shadow-card)]">
            <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-danger-surface text-danger">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h1 className="font-sans text-lg font-semibold text-navy">
              Se produjo un error en la interfaz
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              {this.state.errorMessage || 'Ocurrió un error inesperado al renderizar la vista.'}
            </p>
            <div className="mt-6 flex items-center gap-3">
              <Button onClick={this.handleReset}>
                <RotateCcw className="h-4 w-4" />
                Reintentar
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
