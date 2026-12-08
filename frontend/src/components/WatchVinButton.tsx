import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { errorMessage } from '../lib/api'
import { getWatchStatus, unwatchVin, watchVin } from '../lib/watchlist'
import { Alert, Button, Spinner, buttonClass } from './ui'
import { ltr } from '../i18n/core'
import { useT } from '../i18n/context'

type State = { status: 'loading' } | { status: 'ready'; watching: boolean } | { status: 'failed'; message: string }

/** Watch/unwatch one VIN (HA-04). Works for any VIN, including one with no history yet; guests are sent
 *  to log in and brought back here. The live region announces the result so it is not a visual-only change. */
export function WatchVinButton({ vin }: { vin: string }) {
  const { user } = useAuth()
  const t = useT()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!user) return
    const controller = new AbortController()
    setState({ status: 'loading' })
    getWatchStatus(vin, controller.signal)
      .then((status) => setState({ status: 'ready', watching: status.watching }))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'failed', message: errorMessage(cause) })
      })
    return () => controller.abort()
  }, [vin, user])

  if (!user) {
    return (
      <Link to="/login" state={{ from: `/vehicles/${vin}` }} className={buttonClass()}>
        {t('watch.loginToWatch')}
      </Link>
    )
  }

  async function toggle(watching: boolean) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (watching) await unwatchVin(vin)
      else await watchVin(vin)
      if (!mounted.current) return
      setState({ status: 'ready', watching: !watching })
      setMessage(watching ? t('watch.stopped', { vin: ltr(vin) }) : t('watch.started', { vin: ltr(vin) }))
    } catch (cause: unknown) {
      if (mounted.current) setError(errorMessage(cause))
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {state.status === 'loading' ? (
        <Spinner label={t('watch.checking')} />
      ) : state.status === 'failed' ? (
        <Alert variant="danger">{state.message}</Alert>
      ) : (
        <Button
          icon="eye"
          variant={state.watching ? 'secondary' : 'primary'}
          loading={busy}
          onClick={() => void toggle(state.watching)}
        >
          {state.watching ? t('watch.stop') : t('watch.watch')}
        </Button>
      )}
      {state.status === 'ready' && state.watching ? (
        <p className="text-sm text-ink-600">
          {t('watch.onListBefore')}
          <Link to="/watchlist" className="text-brand-800 underline">
            {t('watch.onListLink')}
          </Link>
          {t('watch.onListAfter')}
        </p>
      ) : null}
      {error ? <Alert variant="danger">{error}</Alert> : null}
      <p aria-live="polite" className="text-sm text-ink-600">
        {message}
      </p>
    </div>
  )
}
