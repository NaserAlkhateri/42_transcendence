import { Component, type ErrorInfo, type ReactNode } from 'react'

import { Button, Icon } from './ui'
import { t } from '../i18n/core'

interface Props {
  children: ReactNode
}

interface State {
  error?: Error
}

/** A rendering bug shows a recoverable message instead of a blank page. The app has one around everything and one
 *  around each page inside the layout (keyed by the path), so the navigation stays usable. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = {}

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Logged for developers; users see the fallback below.
    console.error('Unhandled UI error', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <section role="alert" className="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center">
        <span aria-hidden="true" className="mb-5 flex size-14 items-center justify-center rounded-full bg-danger-50 text-danger-700 ring-8 ring-danger-50/60">
          <Icon name="alert" size={26} />
        </span>
        <h1 className="mb-2">{t('error.title')}</h1>
        <p className="mb-6 text-ink-600">{t('error.body')}</p>
        <Button
          onClick={() => window.location.reload()}
        >
          {t('error.reload')}
        </Button>
      </section>
    )
  }
}
