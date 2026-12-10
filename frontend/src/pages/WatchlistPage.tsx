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
import { formatNumber, ltr } from '../i18n/core'
import { useT } from '../i18n/context'
import { LtrText } from '../i18n/LtrText'

/** /watchlist — the VINs this user watches (HA-04): add one, switch its alerts on or off, or stop watching.
 *  Alerts themselves arrive through the notification centre (VE-05); a new alert refreshes this list. */
export function WatchlistPage() {
  const t = useT()
  useDocumentTitle(t('watchlist.title'))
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
      <h1>{t('watchlist.title')}</h1>
      <p className="text-ink-600">
        {t('watchlist.intro')}
      </p>

      <WatchForm onWatched={async (vin) => { await load(); setStatus(t('watchlist.watchedOn', { vin: ltr(vin) })) }} />

      <FormAlert message={loadError ?? actionError} />
      <p role="status" className="sr-only">{status}</p>

      <Table<WatchlistItem>
        caption={t('watchlist.caption')}
        rows={items ?? []}
        rowKey={(item) => item.vin}
        emptyMessage={
          items ? t('watchlist.empty') : loadError ? t('watchlist.loadFailed') : t('watchlist.loading')
        }
        columns={[
          {
            key: 'vehicle',
            header: t('watchlist.vehicle'),
            render: (item) => (
              <Link to={`/vehicles/${item.vin}`} className="font-medium text-brand-800 underline">
                {describeWatch(item) === item.vin ? <LtrText>{item.vin}</LtrText> : describeWatch(item)}
              </Link>
            ),
          },
          { key: 'vin', header: t('watchlist.vin'), render: (item) => <bdi dir="ltr" className="font-mono">{item.vin}</bdi> },
          {
            key: 'records',
            header: t('watchlist.records'),
            render: (item) => (
              <span className="flex flex-wrap items-center gap-2">
                {formatNumber(item.record_count)}
                {item.new_record_count > 0 ? <Badge variant="info">{t('watchlist.new', { count: item.new_record_count })}</Badge> : null}
              </span>
            ),
          },
          {
            key: 'latest',
            header: t('watchlist.latest'),
            render: (item) => (item.latest_service_date ? formatServiceDate(item.latest_service_date) : t('watchlist.noHistory')),
          },
          { key: 'added', header: t('watchlist.since'), render: (item) => formatDay(item.created_at) },
          {
            key: 'alerts',
            header: t('watchlist.alerts'),
            render: (item) => (
              <Checkbox
                label={item.notifications_enabled ? t('watchlist.on') : t('watchlist.off')}
                aria-label={t('watchlist.alertsFor', { vin: ltr(item.vin) })}
                checked={item.notifications_enabled}
                disabled={busyVin === item.vin}
                onChange={(event) => {
                  const enabled = event.target.checked
                  void act(
                    item.vin,
                    () => setWatchAlerts(item.vin, enabled),
                    enabled ? t('watchlist.alertsOn', { vin: ltr(item.vin) }) : t('watchlist.alertsOff', { vin: ltr(item.vin) }),
                  )
                }}
              />
            ),
          },
          {
            key: 'actions',
            header: t('watchlist.actions'),
            render: (item) => (
              <Button
                variant="ghost"
                size="sm"
                loading={busyVin === item.vin}
                aria-label={t('watchlist.stopFor', { vin: ltr(item.vin) })}
                onClick={() => void act(item.vin, () => unwatchVin(item.vin), t('watch.stopped', { vin: ltr(item.vin) }))}
              >
                {t('watchlist.unwatch')}
              </Button>
            ),
          },
        ]}
      />

      {items?.length === 0 ? (
        <Alert variant="info">
          {t('watchlist.tip')}
        </Alert>
      ) : null}
    </section>
  )
}

/** Watch a VIN straight from the list. The format check is only a hint; the server validates and normalises. */
function WatchForm({ onWatched }: { onWatched: (vin: string) => Promise<void> }) {
  const t = useT()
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
    <form aria-label={t('watchlist.formLabel')} noValidate onSubmit={(event) => void onSubmit(event)} className="flex w-full flex-wrap items-start gap-3">
      <TextField
        label={t('vin.label')}
        hint={t('vin.hint')}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        error={error}
        autoComplete="off"
        spellCheck={false}
        dir="ltr"
        maxLength={40}
        className="min-w-64 flex-1 text-start"
      />
      <Button type="submit" icon="eye" loading={busy} className="sm:mt-6.5">
        {t('watchlist.watch')}
      </Button>
    </form>
  )
}
