import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorState } from '../ui/feedback';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page failed to render', error.message, info.componentStack);
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return <ErrorState className="py-24" title="This page ran into a problem" message="Your work is saved in the workspace. Try the page again, or open another one from the navigation." onRetry={() => this.setState({ error: null })} />;
  }
}
