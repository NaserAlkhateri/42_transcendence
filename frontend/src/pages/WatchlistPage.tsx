import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import {
  Badge,
  Button,
  EmptyState,
  Field,
  FormAlert,
  Icon,
  PageHeader,
  Spinner,
  VinPlate,
  buttonClass,
  controlClass,
} from '../components/ui'
import { cx } from '../components/ui/cx'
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

/** /watchlist — the VINs this user watches (HA-04): add one, switch its alerts on or off, or stop watching.
 *  Alerts themselves arrive through the notification centre (VE-05); a new alert refreshes this list. */
export function WatchlistPage() {
  const t = useT()
  useDocumentTitle(t('watchlist.title'))
  const listHeading = useId()
  const [items, setItems] = useState<WatchlistItem[]>()
  const [loadError, setLoadError] = useState<string>()
  const [actionError, setActionError] = useState<string>()
  const [status, setStatus] = useState('')
  const [busyVin, setBusyVin] = useState<string>()
  const [retrying, setRetrying] = useState(false)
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

  async function retry() {
    setRetrying(true)
    await load()
    setRetrying(false)
  }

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
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader title={t('watchlist.title')} description={t('watchlist.description')} className="mb-2" />

      <WatchForm onWatched={async (vin) => { await load(); setStatus(t('watchlist.watchedOn', { vin: ltr(vin) })) }} />

      <p role="status" className="sr-only">{status}</p>

      <section aria-labelledby={listHeading} className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id={listHeading}>{t('watchlist.listTitle')}</h2>
          {items?.length ? (
            <p className="text-sm text-ink-600 tabular-nums">{t('watchlist.count', { count: items.length })}</p>
          ) : null}
        </div>

        {/* A failed first load is explained (with a retry) where the list would be; this alert is for a failed action,
            or a refresh that failed while a list is already on screen. */}
        <FormAlert message={actionError ?? (items ? loadError : undefined)} />

        {items?.length ? (
          <WatchedVins
            items={items}
            busyVin={busyVin}
            onAlerts={(item, enabled) =>
              void act(
                item.vin,
                () => setWatchAlerts(item.vin, enabled),
                enabled ? t('watchlist.alertsOn', { vin: ltr(item.vin) }) : t('watchlist.alertsOff', { vin: ltr(item.vin) }),
              )
            }
            onUnwatch={(item) => void act(item.vin, () => unwatchVin(item.vin), t('watch.stopped', { vin: ltr(item.vin) }))}
          />
        ) : (
          <div className="rounded-card border border-ink-200 bg-white">
            {items ? (
              <EmptyState
                icon="star"
                headingLevel={3}
                title={t('watchlist.empty')}
                description={t('watchlist.tip')}
                action={
                  <Link to="/" className={buttonClass({ variant: 'secondary' })}>
                    <Icon name="search" size={18} />
                    {t('nav.lookUp')}
                  </Link>
                }
              />
            ) : loadError ? (
              // role="alert": announced when it replaces the loading row, as the separate alert used to be.
              <div role="alert">
                <EmptyState
                  icon="alert"
                  headingLevel={3}
                  title={t('watchlist.loadFailed')}
                  description={loadError}
                  action={
                    <Button variant="secondary" loading={retrying} onClick={() => void retry()}>
                      {t('ui.retry')}
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="flex items-center justify-center gap-3 px-4 py-12 text-sm text-ink-600">
                <Spinner size="sm" label={t('watchlist.loading')} />
                <span aria-hidden="true">{t('watchlist.loading')}</span>
              </div>
            )}
          </div>
        )}
      </section>
    </section>
  )
}

const HEAD = 'border-b border-ink-200 px-4 py-3 text-start text-[0.8125rem] font-semibold leading-5 whitespace-nowrap'
const CELL = 'align-middle xl:px-4 xl:py-3.5'

/**
 * The watched VINs as a real table from 1280px up. Below that the content column is too narrow for six columns, so
 * each row is laid out as a card (the vehicle first, the facts in a grid under it, the Unwatch action beside the
 * vehicle once the list is 36rem wide and at the foot of the card below that) and every fact carries its own label.
 * The card layout follows the width of the list (a container query), not of the window, because the sidebar takes
 * 16rem from 768px. Changing the display of table parts can drop their table semantics in some browsers, so the roles
 * are stated explicitly.
 */
function WatchedVins({ items, busyVin, onAlerts, onUnwatch }: {
  items: WatchlistItem[]
  busyVin?: string
  onAlerts: (item: WatchlistItem, enabled: boolean) => void
  onUnwatch: (item: WatchlistItem) => void
}) {
  const t = useT()
  return (
    <div className="@container relative overflow-hidden rounded-card border border-ink-200 bg-white">
      <table role="table" className="w-full text-start text-sm tabular-nums max-xl:block">
        <caption className="sr-only">{t('watchlist.caption')}</caption>
        <thead role="rowgroup" className="bg-ink-50 text-ink-600 max-xl:hidden">
          <tr role="row">
            <th role="columnheader" scope="col" className={HEAD}>{t('watchlist.vehicle')}</th>
            <th role="columnheader" scope="col" className={HEAD}>{t('watchlist.records')}</th>
            <th role="columnheader" scope="col" className={HEAD}>{t('watchlist.latest')}</th>
            <th role="columnheader" scope="col" className={HEAD}>{t('watchlist.since')}</th>
            <th role="columnheader" scope="col" className={HEAD}>{t('watchlist.alerts')}</th>
            <th role="columnheader" scope="col" className={HEAD}><span className="sr-only">{t('watchlist.actions')}</span></th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y divide-ink-100 max-xl:block">
          {items.map((item) => (
            <tr
              key={item.vin}
              role="row"
              className={cx(
                'transition-colors hover:bg-ink-50',
                // Card layout: a narrow list stacks vehicle / 2x2 facts / action; from a 36rem list the action sits
                // beside the vehicle and the four facts share one row (the last column sized to the toggle and button).
                'max-xl:grid max-xl:grid-cols-2 max-xl:gap-x-4 max-xl:gap-y-3 max-xl:p-4',
                '@xl:max-xl:grid-cols-[repeat(3,minmax(0,1fr))_auto] @xl:max-xl:gap-y-4 @xl:max-xl:px-5',
              )}
            >
              <td role="cell" className={cx(CELL, '@max-xl:col-span-2 @xl:max-xl:col-span-3')}>
                <Vehicle item={item} />
              </td>
              <Fact label={t('watchlist.records')}>
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink-900">{formatNumber(item.record_count)}</span>
                  {item.new_record_count > 0 ? (
                    <Badge variant="brand" dot>{t('watchlist.new', { count: item.new_record_count })}</Badge>
                  ) : null}
                </span>
              </Fact>
              <Fact label={t('watchlist.latest')}>
                {item.latest_service_date ? (
                  <time dateTime={item.latest_service_date} className="whitespace-nowrap text-ink-900">{formatServiceDate(item.latest_service_date)}</time>
                ) : (
                  <span className="text-ink-600">{t('watchlist.noHistory')}</span>
                )}
              </Fact>
              <Fact label={t('watchlist.since')}>
                <time dateTime={item.created_at} className="whitespace-nowrap text-ink-700">{formatDay(item.created_at)}</time>
              </Fact>
              <Fact label={t('watchlist.alerts')}>
                {/* The label wraps the box and its state word, so the whole 40px-tall control is one tap target. The
                    name is "Alerts for {vin}"; the checked state says on/off, so the visible word is not read twice. */}
                <label className="-my-2.5 flex min-h-10 w-fit cursor-pointer items-center gap-2.5 has-disabled:cursor-not-allowed">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 cursor-pointer accent-brand-700 disabled:cursor-not-allowed"
                    aria-label={t('watchlist.alertsFor', { vin: ltr(item.vin) })}
                    checked={item.notifications_enabled}
                    disabled={busyVin === item.vin}
                    onChange={(event) => onAlerts(item, event.target.checked)}
                  />
                  <span aria-hidden="true" className="font-medium text-ink-900">
                    {item.notifications_enabled ? t('watchlist.on') : t('watchlist.off')}
                  </span>
                </label>
              </Fact>
              <td
                role="cell"
                className={cx(
                  CELL,
                  'text-end @max-xl:col-span-2 @max-xl:border-t @max-xl:border-ink-100 @max-xl:pt-3',
                  '@xl:max-xl:col-start-4 @xl:max-xl:row-start-1 @xl:max-xl:self-start',
                )}
              >
                <Button
                  variant="secondary"
                  size="sm"
                  className="@max-xl:h-10 @max-xl:px-4"
                  loading={busyVin === item.vin}
                  aria-label={t('watchlist.stopFor', { vin: ltr(item.vin) })}
                  onClick={() => onUnwatch(item)}
                >
                  {t('watchlist.unwatch')}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Make, model and year over the VIN plate. A VIN with no decoded facts yet links from the plate itself, marked as a
 * link by a chevron and the same underline as the vehicle names. Both links get vertical padding cancelled by a negative
 * margin, so the tap area is at least 40px tall without moving anything (`relative` keeps it above the next line).
 */
function Vehicle({ item }: { item: WatchlistItem }) {
  const t = useT()
  const name = describeWatch(item)
  const decoded = name !== item.vin
  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      {decoded ? (
        // dir="auto": "2021 Toyota Land Cruiser" keeps its own word order inside an Arabic page.
        <Link
          to={`/vehicles/${item.vin}`}
          dir="auto"
          className="relative -my-2.5 max-w-full py-2.5 font-semibold text-ink-900 underline decoration-ink-300 underline-offset-4 wrap-anywhere hover:text-brand-800 hover:decoration-brand-700"
        >
          {name}
        </Link>
      ) : (
        <span className="text-ink-600">{t('watchlist.undecoded')}</span>
      )}
      {decoded ? (
        <VinPlate vin={item.vin} />
      ) : (
        <Link to={`/vehicles/${item.vin}`} className="group relative -my-2 inline-flex max-w-full items-center gap-1.5 py-2">
          <VinPlate
            vin={item.vin}
            className="underline decoration-ink-300 underline-offset-[3px] transition-colors group-hover:border-brand-600 group-hover:decoration-brand-700"
          />
          <Icon name="chevronRight" size={16} className="shrink-0 text-ink-500 group-hover:text-brand-700" />
        </Link>
      )}
    </div>
  )
}

/** A table cell that, in the card layout, shows its column name above the value. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <td role="cell" className={cx(CELL, 'xl:whitespace-nowrap')}>
      <span className="mb-1 block text-[0.8125rem] leading-5 text-ink-600 xl:hidden">{label}</span>
      {children}
    </td>
  )
}

/** Watch a VIN straight from the list. The format check is only a hint; the server validates and normalises. */
function WatchForm({ onWatched }: { onWatched: (vin: string) => Promise<void> }) {
  const t = useT()
  const headingId = useId()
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
    <div className="grid gap-5 rounded-card border border-ink-200 bg-white p-5 sm:p-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:gap-10">
      <div>
        <h2 id={headingId} className="text-lg leading-7">{t('watchlist.formLabel')}</h2>
        <p className="mt-1 max-w-[60ch] text-sm text-ink-600">{t('watchlist.formHelp')}</p>
      </div>
      <form
        aria-labelledby={headingId}
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid max-w-2xl gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"
      >
        <Field label={t('vin.label')} hint={t('vin.hint')} error={error}>
          {(a11y) => (
            <input
              {...a11y}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              dir="ltr"
              maxLength={40}
              className={controlClass(!!error, 'h-10 text-start font-mono uppercase tracking-[0.12em]')}
            />
          )}
        </Field>
        <Button type="submit" icon="eye" loading={busy} className="sm:mt-6.5">
          {t('watchlist.watch')}
        </Button>
      </form>
    </div>
  )
}
