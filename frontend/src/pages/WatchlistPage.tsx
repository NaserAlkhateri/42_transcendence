import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import { Alert, Badge, Button, Checkbox, FormAlert, Table, TextField } from '../components/ui'
import { errorMessage } from '../lib/api'
import type { LiveEvent } from '../lib/liveSocket'
import { formatDay } from '../lib/organizations'
import { formatServiceDate } from '../lib/timeline'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { parseVin } from '../lib/vin'
import { describeWatch, getWatchlist, setWatchAlerts, unwatchVin, watchVin, type WatchlistItem } from '../lib/watchlist'
import { useLiveEvents } from '../live/live-context'

/** /watchlist — the VINs this user watches (HA-04): add one, switch its alerts on or off, or stop watching.
 *  Alerts themselves arrive through the notification centre (VE-05); a new alert refreshes this list. */
export function WatchlistPage() {
  useDocumentTitle('Watchlist')
  const [items, setItems] = useState<WatchlistItem[]>()
  const [loadError, setLoadError] = useState<string>()
  const [actionError, setActionError] = useState<string>()
  const [status, setStatus] = useState('')
  const [busyVin, setBusyVin] = useState<string>()
  const request = useRef<AbortController>(undefined)

  const load = useCallback(async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    try {
      const list = await getWatchlist(controller.signal)
      if (controller.signal.aborted) return
      setItems(list.items)
      setLoadError(undefined)
    } catch (error) {
      if (!controller.signal.aborted) setLoadError(errorMessage(error))
    }
  }, [])

  useEffect(() => {
    void load()
    return () => request.current?.abort()
  }, [load])

  // A watched VIN gained a record (or the socket reconnected): refetch so counts and "new" badges are current.
  useLiveEvents(
    useCallback(
      (event: LiveEvent) => {
        if (event.type === 'notification.created' || event.type === 'connection.ready') void load()
      },
      [load],
    ),
  )

  async function act(vin: string, change: () => Promise<unknown>, done: string) {
    setActionError(undefined)
    setStatus('')
    setBusyVin(vin)
    try {
      await change()
      await load()
      setStatus(done)
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      setBusyVin(undefined)
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <h1>Watchlist</h1>
      <p className="text-ink-600">
        The VINs (chassis numbers) you follow. When an approved workshop or dealership records a service on one of
        them, you get an alert in Notifications. You can watch a VIN that has no history yet.
      </p>

      <WatchForm onWatched={async (vin) => { await load(); setStatus(`Watching ${vin}. Alerts are on.`) }} />

      <FormAlert message={loadError ?? actionError} />
      <p role="status" className="sr-only">{status}</p>

      <Table<WatchlistItem>
        caption="Watched VINs, most recently added first"
        rows={items ?? []}
        rowKey={(item) => item.vin}
        emptyMessage={
          items ? 'You are not watching any VINs yet.' : loadError ? 'Your watchlist could not be loaded.' : 'Loading your watchlist…'
        }
        columns={[
          {
            key: 'vehicle',
            header: 'Vehicle',
            render: (item) => (
              <Link to={`/vehicles/${item.vin}`} className="font-medium text-brand-800 underline">
                {describeWatch(item)}
              </Link>
            ),
          },
          { key: 'vin', header: 'VIN (chassis number)', render: (item) => <span dir="ltr" className="font-mono">{item.vin}</span> },
          {
            key: 'records',
            header: 'Records',
            render: (item) => (
              <span className="flex flex-wrap items-center gap-2">
                {item.record_count}
                {item.new_record_count > 0 ? <Badge variant="info">{item.new_record_count} new</Badge> : null}
              </span>
            ),
          },
          {
            key: 'latest',
            header: 'Latest service',
            render: (item) => (item.latest_service_date ? formatServiceDate(item.latest_service_date) : 'No history yet'),
          },
          { key: 'added', header: 'Watching since', render: (item) => formatDay(item.created_at) },
          {
            key: 'alerts',
            header: 'Alerts',
            render: (item) => (
              <Checkbox
                label={item.notifications_enabled ? 'On' : 'Off'}
                aria-label={`Alerts for ${item.vin}`}
                checked={item.notifications_enabled}
                disabled={busyVin === item.vin}
                onChange={(event) => {
                  const enabled = event.target.checked
                  void act(
                    item.vin,
                    () => setWatchAlerts(item.vin, enabled),
                    enabled ? `Alerts are on for ${item.vin}.` : `Alerts are off for ${item.vin}. It stays on your watchlist.`,
                  )
                }}
              />
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (item) => (
              <Button
                variant="ghost"
                size="sm"
                loading={busyVin === item.vin}
                aria-label={`Stop watching ${item.vin}`}
                onClick={() => void act(item.vin, () => unwatchVin(item.vin), `Stopped watching ${item.vin}.`)}
              >
                Unwatch
              </Button>
            ),
          },
        ]}
      />

      {items?.length === 0 ? (
        <Alert variant="info">
          Enter a VIN above, or look one up from the home page and choose &ldquo;Watch this VIN&rdquo;.
        </Alert>
      ) : null}
    </section>
  )
}

/** Watch a VIN straight from the list. The format check is only a hint; the server validates and normalises. */
function WatchForm({ onWatched }: { onWatched: (vin: string) => Promise<void> }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const result = parseVin(value)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError(undefined)
    setBusy(true)
    try {
      const item = await watchVin(result.vin)
      setValue('')
      await onWatched(item.vin)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form aria-label="Watch a VIN" noValidate onSubmit={(event) => void onSubmit(event)} className="flex w-full flex-wrap items-start gap-3">
      <TextField
        label="VIN (chassis number)"
        hint="17 characters. On your Mulkiya it is the Chassis No."
        value={value}
        onChange={(event) => setValue(event.target.value)}
        error={error}
        autoComplete="off"
        spellCheck={false}
        maxLength={40}
        className="min-w-64 flex-1 text-start"
      />
      <Button type="submit" icon="eye" loading={busy} className="sm:mt-6.5">
        Watch
      </Button>
    </form>
  )
}
