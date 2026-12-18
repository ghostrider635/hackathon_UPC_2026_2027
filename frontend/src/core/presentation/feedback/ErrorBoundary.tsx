import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '../ui/Button';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}
interface State {
  error: Error | null;
}

export type ErrorReporter = (name: string, componentStack: string) => void;
let reporter: ErrorReporter = () => undefined;

/** Branché par le composition root (app/) : le design system ne dépend pas de l'infrastructure. */
export function setErrorReporter(next: ErrorReporter): void {
  reporter = next;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Journalisation sans données sensibles : nom de l'erreur et pile de composants.
    reporter(error.name, info.componentStack?.slice(0, 500) ?? '');
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="m-4 rounded-card border border-danger/40 bg-ink-900 p-6 text-center">
        <p className="font-semibold">{this.props.fallbackTitle ?? 'Cet écran a rencontré un problème.'}</p>
        <p className="mt-1 text-sm text-muted">Vos fonds et vos données ne sont pas affectés.</p>
        <Button className="mt-4" variant="secondary" onClick={() => this.setState({ error: null })}>
          Réessayer
        </Button>
      </div>
    );
  }
}
