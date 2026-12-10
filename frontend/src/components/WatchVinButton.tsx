import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { errorMessage } from '../lib/api'
import { getWatchStatus, unwatchVin, watchVin } from '../lib/watchlist'
import { Alert, Button, Icon, Spinner, buttonClass } from './ui'
import { cx } from './ui/cx'
import { ltr } from '../i18n/core'
import { useT } from '../i18n/context'

type State = { status: 'loading' } | { status: 'ready'; watching: boolean } | { status: 'failed'; message: string }

/** Watch/unwatch one VIN (HA-04). Works for any VIN, including one with no history yet; guests are sent
 *  to log in and brought back here. The live region announces the result so it is not a visual-only change.
 *  `align` lines the button and its notes up with where it sits: a header's actions (start) or an empty state (center).
 *  At the start the notes take the width the caller gives the button's column and never widen it, so a long note can
 *  not push the actions next to it away. `className` places that column in the caller's layout (order, flex, and the
 *  alignment of the button in it, which by default fills the width on phones and keeps its own width from sm up). */
export function WatchVinButton({ vin, align = 'start', className }: { vin: string; align?: 'start' | 'center'; className?: string }) {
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

  const root = cx('flex flex-col gap-2', align === 'center' ? cx('items-center', className) : className ?? 'items-stretch sm:items-start')
  if (!user) {
    return (
      <div className={root}>
        <Link to="/login" state={{ from: `/vehicles/${vin}` }} className={buttonClass()}>
          <Icon name="eye" size={18} />
          {t('watch.loginToWatch')}
        </Link>
      </div>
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

  // At the start, `w-0 min-w-full` gives a note (or an error) the column's width without counting towards it: the
  // column is as wide as the button, or as the caller stretches it. Centred under an empty state they stay narrow.
  const fit = align === 'center' ? 'max-w-sm' : 'w-0 min-w-full'
  const note = cx('text-sm text-ink-600', align === 'center' ? 'max-w-xs text-center' : fit)
  return (
    <div className={root}>
      {state.status === 'loading' ? (
        // Same height as the button it stands in for, so the header does not jump when the answer arrives.
        <span className="inline-flex h-10 items-center px-3 text-ink-600">
          <Spinner label={t('watch.checking')} />
        </span>
      ) : state.status === 'failed' ? (
        <Alert variant="danger" className={fit}>{state.message}</Alert>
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
        <p className={note}>
          {t('watch.onListBefore')}
          <Link to="/watchlist" className="font-medium text-brand-800 underline underline-offset-2 hover:text-brand-900">
            {t('watch.onListLink')}
          </Link>
          {t('watch.onListAfter')}
        </p>
      ) : null}
      {error ? <Alert variant="danger" className={fit}>{error}</Alert> : null}
      {/* The live region stays in the page (screen readers only announce changes to a region they already know);
          while it is empty it takes no room, so it adds no gap under the button (and, taken out of the flow, it must
          not keep the column's min-width: that would be the page's width). */}
      <p aria-live="polite" className={cx(note, 'empty:sr-only empty:min-w-0')}>
        {message}
      </p>
    </div>
  )
}
