import { Component, type ReactNode } from 'react';

interface State { error: Error | null }

export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{
          position: 'fixed', inset: 0, background: '#111', color: '#f87171',
          fontFamily: 'monospace', padding: '2rem', overflow: 'auto',
        }}>
          <h1 style={{ fontSize: '1.2rem', marginBottom: '1rem' }}>
            ⚠ React render error — check message below
          </h1>
          <pre style={{ whiteSpace: 'pre-wrap', color: '#fbbf24' }}>
            {this.state.error.message}
          </pre>
          <pre style={{ whiteSpace: 'pre-wrap', color: '#9ca3af', marginTop: '1rem', fontSize: '0.8rem' }}>
            {this.state.error.stack}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}
