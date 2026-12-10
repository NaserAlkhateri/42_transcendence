import { useEffect, useState } from 'react'
import { Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom'

import { VinSearchForm } from '../components/VinSearchForm'
import { WatchVinButton } from '../components/WatchVinButton'
import { Alert, Badge, Button, Card, Checkbox, EmptyState, Icon, Select, Spinner, TextField, buttonClass } from '../components/ui'
import { errorMessage, http } from '../lib/api'
import {
  CATEGORY_LABELS,
  CORRECTION_REASON_LABELS,
  describeVehicle,
  filtersFromParams,
  filtersToParams,
  formatOdometer,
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
import { LtrText } from '../i18n/LtrText'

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
      <section className="mx-auto flex w-full max-w-4xl flex-col gap-6">
        <h1>{t('timeline.lookup')}</h1>
        <Alert variant="danger">{parsed.error}</Alert>
        <VinSearchForm />
      </section>
    )
  }
  return <Timeline key={parsed.vin} vin={parsed.vin} />
}

type LoadState = { query: string; data: VehicleTimeline } | { query: string; error: string }

function Timeline({ vin }: { vin: string }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const t = useT()
  const filters = filtersFromParams(searchParams)
  const query = filtersToParams(filters).toString()
  const rangeError = filters.from && filters.to && filters.from > filters.to ? t('timeline.rangeError') : undefined
  const [state, setState] = useState<LoadState>()
  const [enriched, setEnriched] = useState<VinDecode>()
  const revision = useTimelineRevision(vin)
  const liveStatus = useLiveStatus()

  useEffect(() => {
    if (rangeError) return
    const controller = new AbortController()
    http
      .get<VehicleTimeline>(`/vehicles/${vin}/timeline${query ? `?${query}` : ''}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setState({ query, data }) })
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

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <VinSearchForm />

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1>{describeVehicle(summary) ?? t('timeline.heading')}</h1>
          <p className="text-ink-600">
            {t('timeline.vin')} <bdi dir="ltr" className="font-mono font-semibold text-ink-800">{vin}</bdi>
          </p>
          {usesDecodedDetails ? (
            <p className="text-sm text-ink-600">
              {decoded?.source === 'vpic' ? t('timeline.decodedVpic') : t('timeline.decodedEstimate')}
            </p>
          ) : null}
          {possibleYears.length > 0 ? (
            <p className="text-sm text-ink-600">
              {t('timeline.possibleYears', { count: possibleYears.length, years: possibleYears.map(String).join(t('timeline.yearsOr')) })}
            </p>
          ) : null}
          {liveStatus === 'live' || liveStatus === 'reconnecting' ? (
            <p role="status" className="text-sm text-ink-600">{liveStatus === 'live' ? t('timeline.live') : t('timeline.reconnecting')}</p>
          ) : null}
        </div>
        {vehicle ? (
          <div className="flex flex-wrap items-start gap-3">
            {/* Watch works for any VIN, not only one without history (HA-04). */}
            <WatchVinButton vin={vin} />
            {/* The report always covers the full history in English and Arabic, whatever filters are set here. */}
            <a href={`/api/v1/vehicles/${vin}/report.pdf`} download className={buttonClass({ variant: 'secondary' })}>
              <Icon name="document" className="me-2" />
              {t('timeline.report')}
            </a>
          </div>
        ) : null}
      </header>

      <form aria-label={t('timeline.filter')} onSubmit={(event) => event.preventDefault()} className="flex flex-wrap items-start gap-3">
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
        <Checkbox
          label={t('timeline.flaggedOnly')}
          checked={filters.flaggedOnly}
          onChange={(event) => update({ flaggedOnly: event.target.checked })}
          className="sm:mt-8"
        />
      </form>

      {rangeError ? null : !current ? (
        <div className="flex justify-center text-ink-600"><Spinner label={t('timeline.loading')} /></div>
      ) : 'error' in current ? (
        <Alert variant="danger">{current.error}</Alert>
      ) : current.data.records.length > 0 ? (
        <RecordList records={current.data.records} />
      ) : query ? (
        <EmptyState
          headingLevel={2}
          title={t('timeline.noMatch')}
          action={<Button variant="secondary" onClick={() => setSearchParams({}, { replace: true })}>{t('timeline.clear')}</Button>}
        />
      ) : (
        <EmptyState
          headingLevel={2}
          title={t('timeline.noHistory')}
          description={t('timeline.noHistoryBody', { vin: ltr(vin) })}
          action={<WatchVinButton vin={vin} />}
        />
      )}
    </section>
  )
}

function RecordList({ records }: { records: TimelineRecord[] }) {
  const { label } = useWorkCodes()
  const t = useT()
  const byId = new Map(records.map((record) => [record.id, record]))
  const corrected = new Set(records.map((record) => record.corrects_record_id).filter(Boolean))

  return (
    <ol aria-label={t('timeline.list')} className="flex flex-col gap-4">
      {orderWithCorrections(records).map((record) => {
        const original = record.corrects_record_id ? byId.get(record.corrects_record_id) : undefined
        return (
          <li key={record.id} id={`record-${record.id}`} className="scroll-mt-6">
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-ink-900">
                  <time dateTime={record.service_date}>{formatServiceDate(record.service_date)}</time>
                </p>
                <div className="flex flex-wrap gap-2">
                  <Badge variant={record.category === 'repair' ? 'info' : 'brand'}>{CATEGORY_LABELS[record.category]}</Badge>
                  {record.is_mileage_flagged ? <Badge variant="warning">{t('timeline.mileageWarning')}</Badge> : null}
                  {record.corrects_record_id ? <Badge variant="info">{t('timeline.correction')}</Badge> : null}
                  {corrected.has(record.id) ? <Badge>{t('timeline.corrected')}</Badge> : null}
                </div>
              </div>

              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-ink-500">{t('timeline.odometer')}</dt>
                  <dd className="font-semibold text-ink-900"><LtrText>{formatOdometer(record.odometer_km)}</LtrText></dd>
                </div>
                <div>
                  <dt className="text-ink-500">{t('timeline.workshop')}</dt>
                  <dd className="text-ink-800">{record.organization_name}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">{t('timeline.workDone')}</dt>
                  <dd className="text-ink-800">{record.work_codes.map(label).join(t('list.separator'))}</dd>
                </div>
              </dl>

              {record.is_mileage_flagged ? (
                <p className="mt-3 text-sm text-warning-700">
                  {t('timeline.flagNote')}
                </p>
              ) : null}
              {record.corrects_record_id ? (
                <p className="mt-3 text-sm text-ink-600">
                  {original ? (
                    <>{t('timeline.correctsBefore')}<a href={`#record-${original.id}`} className="font-medium text-brand-700 underline">{t('timeline.correctsLink', { date: formatServiceDate(original.service_date) })}</a>{t('timeline.correctsAfter')}</>
                  ) : (
                    t('timeline.correctsHidden')
                  )}
                  {record.correction_reason ? <>{t('timeline.reason', { reason: CORRECTION_REASON_LABELS[record.correction_reason] })}</> : null}
                </p>
              ) : null}
            </Card>
          </li>
        )
      })}
    </ol>
  )
}
