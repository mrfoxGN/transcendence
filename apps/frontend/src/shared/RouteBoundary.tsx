import { Component, type ReactNode } from 'react';
import { i18nText } from './i18n/ui';

/** A failed lazy chunk needs a recovery action rather than a blank screen. */
export class RouteBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <main id="main" tabIndex={-1} className="wu-route-loading">
          <div>
            <p role="alert">{i18nText('Could not load this page.')}</p>
            <button type="button" onClick={() => window.location.reload()}>
              {i18nText('Try again')}
            </button>
          </div>
        </main>
      );
    return this.props.children;
  }
}
