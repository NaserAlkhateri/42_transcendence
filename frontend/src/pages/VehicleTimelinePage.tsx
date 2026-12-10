import { useEffect, useId, useState, type ReactNode } from 'react'
import { Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom'

import { VinSearchForm } from '../components/VinSearchForm'
import { WatchVinButton } from '../components/WatchVinButton'
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  Icon,
  OdometerReadout,
  PageHeader,
  Select,
  Spinner,
  TextField,
  Toolbar,
  VinPlate,
  buttonClass,
} from '../components/ui'
import { cx } from '../components/ui/cx'
import { errorMessage, http } from '../lib/api'
import {
  CATEGORY_LABELS,
  CORRECTION_REASON_LABELS,
  describeVehicle,
  filtersFromParams,
  filtersToParams,
  formatServiceDate,
  orderWithCorrections,
  type TimelineFilters,
  type TimelineRecord,
  type VehicleTimeline,
  type VinDecode,
} from '../lib/timeline'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { parseVin } from '../lib/vin'
import { useWorkCodes } from '../lib/workCodes'
import { useLiveStatus, useTimelineRevision } from '../live/live-context'
import { ltr } from '../i18n/core'
import { useT } from '../i18n/context'

/** /vehicles/:vin — public, consumer-safe service history for one VIN. */
export function VehicleTimelinePage() {
  const { vin: raw = '' } = useParams()
  const location = useLocation()
  const t = useT()
  const parsed = parseVin(raw)

  if (parsed.ok && parsed.vin !== raw) {
    return <Navigate to={{ pathname: `/vehicles/${parsed.vin}`, search: location.search }} replace />
  }
  if (!parsed.ok) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <PageHeader title={t('timeline.lookup')} description={t('timeline.lookupIntro')} />
        <div className="flex flex-col gap-6 rounded-card border border-ink-200 bg-white p-5 sm:p-6">
          <Alert variant="danger" title={t('timeline.invalidTitle')}>{parsed.error}</Alert>
          <VinSearchForm />
        </div>
      </div>
    )
  }
  return <Timeline key={parsed.vin} vin={parsed.vin} />
}

type LoadState = { query: string; data: VehicleTimeline } | { query: string; error: string }

function Timeline({ vin }: { vin: string }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const t = useT()
  const historyId = useId()
  const filters = filtersFromParams(searchParams)
  const query = filtersToParams(filters).toString()
  const rangeError = filters.from && filters.to && filters.from > filters.to ? t('timeline.rangeError') : undefined
  const [state, setState] = useState<LoadState>()
  // The whole history, whatever the filters: the figures on the cover describe the car, not the filtered list.
  const [full, setFull] = useState<{ revision: number; data: VehicleTimeline }>()
  const [enriched, setEnriched] = useState<VinDecode>()
  const revision = useTimelineRevision(vin)
  const liveStatus = useLiveStatus()
  const filtered = query !== ''
  const fullIsCurrent = full?.revision === revision

  // Only needed when the page was opened with filters (or a live update arrived while they were set): an unfiltered
  // load below already keeps the whole history. Declared first so the filtered request is the last one sent.
  useEffect(() => {
    if (!filtered || fullIsCurrent) return
    const controller = new AbortController()
    http.get<VehicleTimeline>(`/vehicles/${vin}/timeline`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setFull({ revision, data }) })
      .catch(() => { /* The filtered history is still shown; the cover figures wait for the next update. */ })
    return () => controller.abort()
  }, [vin, filtered, fullIsCurrent, revision])

  useEffect(() => {
    if (rangeError) return
    const controller = new AbortController()
    http
      .get<VehicleTimeline>(`/vehicles/${vin}/timeline${query ? `?${query}` : ''}`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return
        setState({ query, data })
        if (!query) setFull({ revision, data })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState((previous) => previous?.query === query && 'data' in previous
          ? previous : { query, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [vin, query, rangeError, revision])

  const current = state?.query === query ? state : undefined
  const lastTimeline = state && 'data' in state ? state.data : undefined
  const vehicle = lastTimeline?.vehicle
  const canEnrich = Boolean(lastTimeline?.decoded && !(vehicle?.make && vehicle.model && vehicle.model_year))

  useEffect(() => {
    if (!canEnrich) return
    const controller = new AbortController()
    http.get<VinDecode>(`/vehicles/${vin}/decode`, { signal: controller.signal })
      .then((details) => { if (!controller.signal.aborted) setEnriched(details) })
      .catch(() => { /* The history and the local estimate are already shown. */ })
    return () => controller.abort()
  }, [vin, canEnrich])

  const decoded = enriched ?? lastTimeline?.decoded
  const summary = {
    vin,
    make: vehicle?.make ?? decoded?.make ?? null,
    model: vehicle?.model ?? decoded?.model ?? null,
    model_year: vehicle?.model_year ?? decoded?.model_year ?? null,
  }
  const possibleYears = summary.model_year ? [] : decoded?.model_year_candidates ?? []
  const usesDecodedDetails = (!vehicle?.make && decoded?.make) || (!vehicle?.model && decoded?.model) ||
    (!vehicle?.model_year && decoded?.model_year) || possibleYears.length > 0
  useDocumentTitle(t('timeline.docTitle', { vin: ltr(vin) }))

  function update(patch: Partial<TimelineFilters>) {
    setSearchParams(filtersToParams({ ...filters, ...patch }), { replace: true })
  }

  const notes = [
    usesDecodedDetails ? (decoded?.source === 'vpic' ? t('timeline.decodedVpic') : t('timeline.decodedEstimate')) : '',
    possibleYears.length > 0
      ? t('timeline.possibleYears', { count: possibleYears.length, years: possibleYears.map(String).join(t('timeline.yearsOr')) })
      : '',
  ].filter(Boolean)
  const describedVehicle = describeVehicle(summary)
  // Filters only make sense once there is a history to narrow (or a filtered link was opened).
  const showFilters = Boolean(vehicle) || filtered
  const clearFilters = () => setSearchParams({}, { replace: true })
  // The no-match message carries its own Clear button; the toolbar offers it the rest of the time filters are set.
  const noMatch = !rangeError && filtered && current !== undefined && 'data' in current && current.data.records.length === 0

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      {/* The cover of the service book: what the car is, its chassis plate, and the figures a buyer checks first.
          The layout follows the card's own width (a container query), not the viewport: the sidebar takes 16rem of
          it once signed in. Title and actions sit side by side only when both fit; otherwise the actions go under. */}
      <div className="@container overflow-hidden rounded-card border border-ink-200 bg-white">
        <div className="flex flex-col gap-5 p-5 sm:p-6 @3xl:flex-row @3xl:items-start @3xl:gap-8">
          <PageHeader
            className="min-w-0 flex-1"
            // A make and model read left to right inside Arabic too ("2019 Nissan Patrol", not "Nissan Patrol 2019").
            title={describedVehicle ? <bdi>{describedVehicle}</bdi> : t('timeline.heading')}
            meta={
              <>
                <span className="text-sm text-ink-600">{t('timeline.vin')}</span>
                <VinPlate vin={vin} size="lg" />
                {liveStatus === 'live' || liveStatus === 'reconnecting' ? (
                  <Badge role="status" dot variant={liveStatus === 'live' ? 'success' : 'neutral'} className="ms-1">
                    {liveStatus === 'live' ? t('timeline.live') : t('timeline.reconnecting')}
                  </Badge>
                ) : null}
              </>
            }
            description={notes.length > 0 ? (
              <>
                {notes.map((note) => (
                  <span key={note} className="flex items-start gap-1.5 text-sm">
                    <Icon name="info" size={16} className="mt-0.5 shrink-0 text-ink-500" />
                    {note}
                  </span>
                ))}
              </>
            ) : undefined}
          />
          {vehicle ? (
            // Phones: one full-width column, Watch (the primary action) first. Under the title on a mid-width card: a
            // row, the report first and Watch after it, its note using the rest of the row. Beside the title: a column
            // as wide as the widest button (15rem at least, so the note keeps a readable measure), the note under them.
            <div className="flex flex-col gap-2 @md:flex-row @md:flex-wrap @md:items-start @3xl:min-w-60 @3xl:shrink-0 @3xl:flex-col @3xl:flex-nowrap @3xl:items-stretch @3xl:pt-0.5">
              {/* The report always covers the full history in English and Arabic, whatever filters are set here. */}
              <a href={`/api/v1/vehicles/${vin}/report.pdf`} download className={buttonClass({ variant: 'secondary' })}>
                <Icon name="download" size={18} />
                {t('timeline.report')}
              </a>
              {/* Watch works for any VIN, not only one without history (HA-04). */}
              <WatchVinButton vin={vin}
                className="order-first @md:order-none @md:flex-[1_0_auto] @md:items-start @3xl:flex-none @3xl:items-stretch" />
            </div>
          ) : null}
        </div>
        {vehicle && full ? <VehicleFigures records={full.data.records} /> : null}
      </div>

      <section aria-labelledby={historyId} className="flex flex-col gap-4">
        <h2 id={historyId}>{t('timeline.list')}</h2>

        {showFilters ? (
          <Toolbar
            aria-label={t('timeline.filter')}
            onSubmit={(event) => event.preventDefault()}
            actions={
              <>
                {/* A toggle chip as tall as a button. The label's overlay makes the whole chip the hit area, and the
                    chip (not the small box inside it) shows the keyboard focus. */}
                <Checkbox
                  label={t('timeline.flaggedOnly')}
                  checked={filters.flaggedOnly}
                  onChange={(event) => update({ flaggedOnly: event.target.checked })}
                  className={cx(
                    'relative flex h-10 items-center rounded-control border border-ink-200 px-3 transition-colors hover:border-ink-400 max-sm:w-full sm:me-auto',
                    'has-[:checked]:border-warning-200 has-[:checked]:bg-warning-50',
                    "[&_label]:after:absolute [&_label]:after:inset-0 [&_label]:after:rounded-control [&_label]:after:content-['']",
                    '[&_input]:outline-hidden has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600',
                  )}
                />
                {filtered && !noMatch ? (
                  <Button variant="secondary" icon="close" onClick={clearFilters} className="max-sm:w-full">{t('timeline.clear')}</Button>
                ) : null}
              </>
            }
          >
            <Select
              label={t('timeline.category')}
              placeholder={t('timeline.allCategories')}
              options={(Object.keys(CATEGORY_LABELS) as (keyof typeof CATEGORY_LABELS)[]).map((value) => ({ value, label: CATEGORY_LABELS[value] }))}
              value={filters.category}
              onChange={(event) => update({ category: event.target.value as TimelineFilters['category'] })}
            />
            <TextField label={t('timeline.from')} type="date" value={filters.from} max={filters.to || undefined}
              onChange={(event) => update({ from: event.target.value })} />
            <TextField label={t('timeline.to')} type="date" value={filters.to} min={filters.from || undefined} error={rangeError}
              onChange={(event) => update({ to: event.target.value })} />
            <Select
              label={t('timeline.order')}
              options={[{ value: 'desc', label: t('timeline.newest') }, { value: 'asc', label: t('timeline.oldest') }]}
              value={filters.order}
              onChange={(event) => update({ order: event.target.value === 'asc' ? 'asc' : 'desc' })}
            />
          </Toolbar>
        ) : null}

        {rangeError ? null : !current ? (
          <div className="flex justify-center py-16 text-ink-600"><Spinner label={t('timeline.loading')} /></div>
        ) : 'error' in current ? (
          <Alert variant="danger">{current.error}</Alert>
        ) : current.data.records.length > 0 ? (
          <RecordList records={current.data.records} />
        ) : query ? (
          <div className="rounded-card border border-ink-200 bg-white">
            <EmptyState
              icon="filter"
              title={t('timeline.noMatch')}
              description={t('timeline.noMatchBody')}
              action={<Button variant="secondary" onClick={clearFilters}>{t('timeline.clear')}</Button>}
            />
          </div>
        ) : (
          // An empty book, not an error: a dashed page with the one useful next step.
          <div className="rounded-card border border-dashed border-ink-300 bg-white sm:py-4">
            <EmptyState
              icon="history"
              title={t('timeline.noHistory')}
              description={t('timeline.noHistoryBody', { vin: ltr(vin) })}
              action={<WatchVinButton vin={vin} align="center" />}
            />
          </div>
        )}
      </section>

      <Card title={t('timeline.lookupAnother')}>
        <VinSearchForm />
      </Card>
    </div>
  )
}

/** The latest reading that still stands: corrected originals are replaced by their correction. */
function latestReading(records: TimelineRecord[]): TimelineRecord | undefined {
  const replaced = new Set(records.map((record) => record.corrects_record_id).filter(Boolean))
  let latest: TimelineRecord | undefined
  for (const record of records) {
    if (replaced.has(record.id)) continue
    if (!latest || record.service_date > latest.service_date ||
      (record.service_date === latest.service_date && record.created_at > latest.created_at)) latest = record
  }
  return latest
}

/** The figures strip under the vehicle header: latest reading, then the counts a buyer looks for. Always computed
 *  from the whole history, so a filter can never make a flagged car read "0 mileage warnings". */
function VehicleFigures({ records }: { records: TimelineRecord[] }) {
  const t = useT()
  const latest = latestReading(records)
  const flags = records.filter((record) => record.is_mileage_flagged).length
  const corrections = records.filter((record) => record.corrects_record_id).length
  const count = 'text-xl font-bold leading-7 text-ink-900 tabular-nums sm:text-2xl sm:leading-8'

  return (
    <div className="border-t border-ink-200">
      {/* The 1px gaps over an ink-200 background draw the hairlines between the cells in every layout. The columns
          follow the card's width (its @container), like the header above. */}
      <dl className="grid gap-px bg-ink-200 @md:grid-cols-2 @3xl:grid-cols-4">
        <Figure label={t('timeline.latest')} stacked>
          {latest ? (
            <span className="flex flex-col items-start gap-1.5">
              <OdometerReadout km={latest.odometer_km} />
              <span className="text-sm text-ink-600">{t('timeline.latestOn', { date: formatServiceDate(latest.service_date) })}</span>
              {latest.is_mileage_flagged ? (
                <span className="flex items-center gap-1.5 text-sm font-semibold text-warning-700">
                  <Icon name="flag" size={16} className="shrink-0" />
                  {t('timeline.latestFlagged')}
                </span>
              ) : null}
            </span>
          ) : (
            <span className={count}><span aria-hidden="true">—</span><span className="sr-only">{t('ui.none')}</span></span>
          )}
        </Figure>
        <Figure label={t('timeline.statRecords')}>
          <span className={count}>{records.length}</span>
        </Figure>
        <Figure label={t('timeline.statFlags')}>
          <span className={cx(count, 'inline-flex items-center gap-2', flags > 0 && 'text-warning-700')}>
            {flags > 0 ? <Icon name="flag" size={20} className="shrink-0" /> : null}
            {flags}
          </span>
        </Figure>
        <Figure label={t('timeline.statCorrections')}>
          <span className={count}>{corrections}</span>
        </Figure>
      </dl>
    </div>
  )
}

/** One cell of the figures strip: label and value side by side on a narrow card (a short list of counts), stacked
 *  once the cells sit in columns. `stacked` keeps a richer value (the readout and its notes) under its label always. */
function Figure({ label, stacked = false, children }: { label: string; stacked?: boolean; children: ReactNode }) {
  return (
    <div className={cx(
      'flex gap-4 bg-white px-5 sm:px-6 @md:flex-col @md:items-start @md:justify-start @md:gap-2 @md:py-5',
      stacked ? 'flex-col items-start gap-2 py-4' : 'items-center justify-between py-3.5',
    )}>
      <dt className="text-sm text-ink-600">{label}</dt>
      <dd className={stacked ? undefined : 'text-end @md:text-start'}>{children}</dd>
    </div>
  )
}

function RecordList({ records }: { records: TimelineRecord[] }) {
  const { label } = useWorkCodes()
  const t = useT()
  const byId = new Map(records.map((record) => [record.id, record]))
  const corrected = new Set(records.map((record) => record.corrects_record_id).filter(Boolean))
  const ordered = orderWithCorrections(records)

  return (
    <ol aria-label={t('timeline.list')} className="flex flex-col">
      {ordered.map((record, index) => {
        const original = record.corrects_record_id ? byId.get(record.corrects_record_id) : undefined
        const last = index === ordered.length - 1
        // orderWithCorrections puts each original right under its correction: the rail between the two is drawn
        // dashed in the correction colour, so the pair reads as one story.
        const linkedAbove = index > 0 && ordered[index - 1].corrects_record_id === record.id
        const linkedBelow = Boolean(original) && ordered[index + 1]?.id === original?.id
        const segment = (hidden: boolean, linked: boolean) =>
          cx('w-0 border-s-2', hidden ? 'border-transparent' : linked ? 'border-dashed border-info-700/50' : 'border-ink-200')
        return (
          <li key={record.id} id={`record-${record.id}`}
            className={cx('grid scroll-mt-4 grid-cols-[1rem_minmax(0,1fr)] gap-x-3 sm:gap-x-4', !last && 'pb-4')}>
            {/* The rail: a segment down to this entry's dot (level with its date), the dot, and on to the next one. */}
            <div aria-hidden="true" className="flex flex-col items-center">
              <span className={cx('h-5 shrink-0 sm:h-6', segment(index === 0, linkedAbove))} />
              <span className={cx('size-4 shrink-0 rounded-full', dotStyle(record, corrected.has(record.id)))} />
              <span className={cx('flex-1', segment(last, linkedBelow))} />
            </div>
            <RecordEntry record={record} original={original} replaced={corrected.has(record.id)}
              workDone={record.work_codes.map(label).join(t('list.separator'))} />
          </li>
        )
      })}
    </ol>
  )
}

function dotStyle(record: TimelineRecord, replaced: boolean): string {
  if (record.is_mileage_flagged) return 'bg-warning-700 ring-4 ring-warning-200'
  if (record.corrects_record_id) return 'bg-info-700 ring-4 ring-info-50'
  if (replaced) return 'border-2 border-dashed border-ink-400 bg-ink-50'
  return 'border-[3px] border-brand-600 bg-white'
}

/** One service: when and what kind (with the correction badges), where and what was done, and the odometer readout.
 *  A lower reading gets the inspector's stamp; a correction says what it fixed and links to the record it replaces. */
function RecordEntry({ record, original, replaced, workDone }: {
  record: TimelineRecord
  original?: TimelineRecord
  replaced: boolean
  workDone: string
}) {
  const t = useT()
  return (
    <div className={cx(
      'min-w-0 rounded-card border bg-white p-4 transition-shadow sm:p-5',
      // Following a "corrects the … record" link lands here: ring the entry it points at.
      '[:target>&]:ring-2 [:target>&]:ring-brand-600/40',
      replaced ? 'border-dashed border-ink-300'
        : record.is_mileage_flagged ? 'border-warning-200'
          : record.corrects_record_id ? 'border-info-200' : 'border-ink-200',
    )}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-3 [grid-template-areas:'when_km'_'what_what'] lg:grid-cols-[13rem_minmax(0,1fr)_auto] lg:[grid-template-areas:'when_what_km']">
        <div className="flex flex-col items-start gap-1.5 [grid-area:when]">
          <p className="font-semibold text-ink-900">
            <time dateTime={record.service_date}>{formatServiceDate(record.service_date)}</time>
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Badge dot variant={record.category === 'repair' ? 'neutral' : 'brand'}>{CATEGORY_LABELS[record.category]}</Badge>
            {record.corrects_record_id ? <Badge variant="info">{t('timeline.correction')}</Badge> : null}
            {replaced ? <Badge>{t('timeline.corrected')}</Badge> : null}
          </div>
        </div>

        <dl className="flex flex-col gap-2 border-t border-ink-100 pt-3 text-sm [grid-area:what] lg:border-t-0 lg:pt-0.5">
          <div className="flex items-start gap-2.5">
            <dt className="mt-0.5 shrink-0 text-ink-500">
              <Icon name="building" size={16} />
              <span className="sr-only">{t('timeline.workshop')}</span>
            </dt>
            <dd className="min-w-0 font-semibold text-ink-900">{record.organization_name}</dd>
          </div>
          <div className="flex items-start gap-2.5">
            <dt className="mt-0.5 shrink-0 text-ink-500">
              <Icon name="wrench" size={16} />
              <span className="sr-only">{t('timeline.workDone')}</span>
            </dt>
            <dd className="min-w-0 text-ink-700">{workDone}</dd>
          </div>
        </dl>

        <p className="justify-self-end [grid-area:km]">
          <span className="sr-only">{t('timeline.odometer')} </span>
          <OdometerReadout km={record.odometer_km} />
        </p>
      </div>

      {record.is_mileage_flagged ? (
        // The inspector's stamp: a framed warning that cannot be missed, with the reading still shown as recorded.
        <div className="mt-4 flex items-start gap-3 rounded-control border-[3px] border-double border-warning-700/60 bg-warning-50 px-4 py-3 text-warning-700">
          <Icon name="flag" size={18} className="mt-0.5 shrink-0" />
          <div className="min-w-0 text-sm">
            <p className="font-bold">{t('timeline.mileageWarning')}</p>
            <p>{t('timeline.flagNote')}</p>
          </div>
        </div>
      ) : null}

      {record.corrects_record_id ? (
        <p className="mt-4 flex items-start gap-2.5 rounded-control bg-info-50 px-4 py-3 text-sm text-info-700">
          <Icon name="edit" size={16} className="mt-0.5 shrink-0" />
          <span className="min-w-0">
            {original ? (
              <>{t('timeline.correctsBefore')}<a href={`#record-${original.id}`} className="font-semibold underline underline-offset-2">{t('timeline.correctsLink', { date: formatServiceDate(original.service_date) })}</a>{t('timeline.correctsAfter')}</>
            ) : (
              t('timeline.correctsHidden')
            )}
            {record.correction_reason ? <>{t('timeline.reason', { reason: CORRECTION_REASON_LABELS[record.correction_reason] })}</> : null}
          </span>
        </p>
      ) : null}

      {replaced ? (
        <p className="mt-4 flex items-start gap-2.5 text-sm text-ink-600">
          <Icon name="history" size={16} className="mt-0.5 shrink-0 text-ink-500" />
          {t('timeline.replacedNote')}
        </p>
      ) : null}
    </div>
  )
}
