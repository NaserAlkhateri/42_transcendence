import { Link, useSearchParams } from 'react-router-dom'

import { FilterForm, Labelled, ResponsiveTable, ReviewResults, STACK_CELL } from '../components/AdminReview'
import { Alert, Badge, Icon, OdometerReadout, PageHeader, Select, Table, TextField, VinPlate, type IconName } from '../components/ui'
import { cx } from '../components/ui/cx'
import {
  CORRECTION_FILTERS,
  FLAG_FILTERS,
  FLAG_TYPE_LABELS,
  emptyFilters,
  hasFilters,
  reviewApiPath,
  useAddressFilters,
  useAdminGet,
  type CorrectionItem,
  type FlaggedRecord,
  type RecordVersion,
  type ReviewPage,
} from '../lib/adminReview'
import { emirateLabel, emirateOptions } from '../lib/organizations'
import { CORRECTION_REASON_LABELS, describeVehicle, formatOdometer, formatTableDate } from '../lib/timeline'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { ltr } from '../i18n/core'
import { useT } from '../i18n/context'
import { rich } from '../i18n/rich'

type View = 'flags' | 'corrections'

const VIEWS: { view: View; label: 'flags.views.flags' | 'flags.views.corrections'; icon: IconName }[] = [
  { view: 'flags', label: 'flags.views.flags', icon: 'flag' },
  { view: 'corrections', label: 'flags.views.corrections', icon: 'edit' },
]

/** /admin/flags: mileage-flagged service records and the corrections that dispute them (HA-05). Read-only. */
export function AdminFlagsPage() {
  const [searchParams] = useSearchParams()
  const t = useT()
  const view: View = searchParams.get('view') === 'corrections' ? 'corrections' : 'flags'
  useDocumentTitle(view === 'flags' ? t('flags.views.flags') : t('flags.views.corrections'))

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader title={t('flags.title')} description={t('flags.intro')} />
      {/* The two lists as tabs: links (each view has its own address), the current one marked with aria-current. */}
      <nav aria-label={t('flags.nav')} className="border-b border-ink-200">
        <ul className="-mb-px flex gap-6">
          {VIEWS.map((item) => {
            const current = item.view === view
            return (
              <li key={item.view}>
                <Link to={item.view === 'flags' ? '/admin/flags' : '/admin/flags?view=corrections'}
                  aria-current={current ? 'page' : undefined}
                  className={cx(
                    'flex h-11 items-center gap-2 rounded-t-control border-b-2 px-1 text-sm font-semibold transition-colors',
                    current ? 'border-brand-700 text-brand-800' : 'border-transparent text-ink-600 hover:border-ink-300 hover:text-ink-900',
                  )}>
                  <Icon name={item.icon} size={18} className={current ? 'text-brand-700' : 'text-ink-500'} />
                  {t(item.label)}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
      {view === 'flags' ? <FlaggedRecords /> : <Corrections />}
    </section>
  )
}

function FlaggedRecords() {
  const { filters, page, errors, blocked, go, formKey, pageSearch } = useAddressFilters(FLAG_FILTERS)
  const t = useT()
  const { data, error, loading } = useAdminGet<ReviewPage<FlaggedRecord>>(
    blocked ? undefined : reviewApiPath('/admin/review/flagged-records', filters, page),
  )

  return (
    <>
      <FilterForm key={formKey} label={t('flags.filterFlags')} spec={FLAG_FILTERS} applied={filters} appliedErrors={errors}
        columns={3} onApply={(next) => go(next)}>
        {(draft, set, fieldErrors) => (
          <>
            <TextField label={t('flags.vin')} hint={t('flags.vinHint')} dir="ltr" autoComplete="off"
              spellCheck={false} maxLength={40} error={fieldErrors.vin} value={draft.vin} onChange={(e) => set({ vin: e.target.value })} />
            <TextField label={t('flags.orgName')} maxLength={200} autoComplete="off" value={draft.organization}
              onChange={(e) => set({ organization: e.target.value })} />
            <Select label={t('flags.emirate')} placeholder={t('flags.allEmirates')} options={emirateOptions()} value={draft.emirate}
              onChange={(e) => set({ emirate: e.target.value })} />
            <Select label={t('flags.why')} placeholder={t('flags.anyReason')} value={draft.flag_type}
              options={(['rollback', 'backdated'] as const).map((value) => ({ value, label: FLAG_TYPE_LABELS[value] }))}
              onChange={(e) => set({ flag_type: e.target.value })} />
            <TextField label={t('flags.dateFrom')} type="date" max={draft.date_to || undefined} value={draft.date_from}
              onChange={(e) => set({ date_from: e.target.value })} />
            <TextField label={t('flags.dateTo')} type="date" min={draft.date_from || undefined} error={fieldErrors.date_to}
              value={draft.date_to} onChange={(e) => set({ date_to: e.target.value })} />
            <Select label={t('flags.correctionStatus')} placeholder={t('flags.any')} value={draft.corrected}
              options={[{ value: 'false', label: t('flags.notCorrectedYet') }, { value: 'true', label: t('flags.corrected') }]}
              onChange={(e) => set({ corrected: e.target.value })} />
            <Select label={t('flags.recordType')} placeholder={t('flags.allRecords')} value={draft.record_type}
              options={[{ value: 'original', label: t('flags.originals') }, { value: 'correction', label: t('flags.correctionsOnly') }]}
              onChange={(e) => set({ record_type: e.target.value })} />
            <Select label={t('flags.order')} value={draft.order}
              options={[{ value: '', label: t('flags.newest') }, { value: 'asc', label: t('flags.oldest') }]}
              onChange={(e) => set({ order: e.target.value })} />
          </>
        )}
      </FilterForm>
      <ReviewResults
        what={t('flags.whatFlags')} blocked={blocked} data={data} error={error} loading={loading} filtered={hasFilters(filters)}
        emptyTitle={t('flags.emptyFlags')} emptyDescription={t('flags.emptyFlagsBody')}
        onClear={() => go(emptyFilters(FLAG_FILTERS))} page={page} pageSearch={pageSearch} onPage={(next) => go(filters, next)}>
        {(rows) => (
          // Six wide columns: a table from xl, a card per reading under it.
          <ResponsiveTable stackBelow="xl">
            <Table<FlaggedRecord> caption={t('flags.captionFlags')} rows={rows} rowKey={(r) => r.id} columns={[
              { key: 'created_at', header: t('flags.added'), className: STACK_CELL.detail, render: (r) => <Labelled label={t('flags.added')}><DateCell value={r.created_at} /></Labelled> },
              { key: 'vin', header: t('flags.vinShort'), className: STACK_CELL.pair, render: (r) => <VehicleCell vin={r.vin} vehicle={r} /> },
              { key: 'reading', header: t('flags.reading'), className: STACK_CELL.detail, render: (r) => <Labelled label={t('flags.reading')}><Reading km={r.odometer_km} date={r.service_date} /></Labelled> },
              { key: 'why', header: t('flags.why'), className: STACK_CELL.detail, render: (r) => <Labelled label={t('flags.why')}><FlagReasons record={r} /></Labelled> },
              { key: 'organization', header: t('flags.organisation'), className: STACK_CELL.detail, render: (r) => <Labelled label={t('flags.organisation')}><OrganizationCell item={r} detail={r.staff_name} /></Labelled> },
              { key: 'status', header: t('flags.status'), className: STACK_CELL.detail, render: (r) => <Labelled label={t('flags.status')}><FlagStatus record={r} /></Labelled> },
            ]} />
          </ResponsiveTable>
        )}
      </ReviewResults>
    </>
  )
}

function Corrections() {
  const { filters, page, errors, blocked, go, formKey, pageSearch } = useAddressFilters(CORRECTION_FILTERS, { view: 'corrections' })
  const t = useT()
  const { data, error, loading } = useAdminGet<ReviewPage<CorrectionItem>>(
    blocked ? undefined : reviewApiPath('/admin/review/corrections', filters, page),
  )

  return (
    <>
      <Alert variant="info">
        {t('flags.disputeNote')}
      </Alert>
      <FilterForm key={formKey} label={t('flags.filterCorrections')} spec={CORRECTION_FILTERS} applied={filters} appliedErrors={errors}
        onApply={(next) => go(next)}>
        {(draft, set, fieldErrors) => (
          <>
            <TextField label={t('flags.vin')} hint={t('flags.vinHint')} dir="ltr" autoComplete="off"
              spellCheck={false} maxLength={40} error={fieldErrors.vin} value={draft.vin} onChange={(e) => set({ vin: e.target.value })} />
            <TextField label={t('flags.orgName')} maxLength={200} autoComplete="off" value={draft.organization}
              onChange={(e) => set({ organization: e.target.value })} />
            <Select label={t('flags.emirate')} placeholder={t('flags.allEmirates')} options={emirateOptions()} value={draft.emirate}
              onChange={(e) => set({ emirate: e.target.value })} />
            <Select label={t('flags.whatCorrected')} placeholder={t('flags.any')} value={draft.reason}
              options={Object.entries(CORRECTION_REASON_LABELS).map(([value, label]) => ({ value, label }))}
              onChange={(e) => set({ reason: e.target.value })} />
            <TextField label={t('flags.correctedFrom')} type="date" max={draft.date_to || undefined} value={draft.date_from}
              onChange={(e) => set({ date_from: e.target.value })} />
            <TextField label={t('flags.correctedTo')} type="date" min={draft.date_from || undefined} error={fieldErrors.date_to}
              value={draft.date_to} onChange={(e) => set({ date_to: e.target.value })} />
            <Select label={t('flags.originalFlagged')} placeholder={t('flags.any')} value={draft.original_flagged}
              options={[{ value: 'true', label: t('flags.yes') }, { value: 'false', label: t('flags.no') }]}
              onChange={(e) => set({ original_flagged: e.target.value })} />
          </>
        )}
      </FilterForm>
      <ReviewResults
        what={t('flags.whatCorrections')} blocked={blocked} data={data} error={error} loading={loading} filtered={hasFilters(filters)}
        emptyTitle={t('flags.emptyCorrections')} emptyDescription={t('flags.emptyCorrectionsBody')} emptyIcon="edit"
        onClear={() => go(emptyFilters(CORRECTION_FILTERS))} page={page} pageSearch={pageSearch} onPage={(next) => go(filters, next)}>
        {(rows) => (
          <ResponsiveTable stackBelow="xl">
            <Table<CorrectionItem> caption={t('flags.captionCorrections')} rows={rows} rowKey={(r) => r.id} columns={[
              { key: 'created_at', header: t('flags.correctedCol'), className: STACK_CELL.detail, render: (r) => <Labelled label={t('flags.correctedCol')}><DateCell value={r.created_at} /></Labelled> },
              { key: 'vin', header: t('flags.vinShort'), className: STACK_CELL.pair, render: (r) => <VehicleCell vin={r.vin} vehicle={r} /> },
              {
                key: 'reason', header: t('flags.whatCorrected'), className: STACK_CELL.detail,
                render: (r) => <Labelled label={t('flags.whatCorrected')}><span className="text-ink-900">{CORRECTION_REASON_LABELS[r.correction_reason]}</span></Labelled>,
              },
              { key: 'original', header: t('flags.original'), className: STACK_CELL.detail, render: (r) => <Labelled label={t('flags.original')}><Version version={r.original} /></Labelled> },
              { key: 'correction', header: t('flags.correction'), className: STACK_CELL.detail, render: (r) => <Labelled label={t('flags.correction')}><Version version={r.correction} /></Labelled> },
              {
                key: 'organization', header: t('flags.organisation'), className: STACK_CELL.detail,
                render: (r) => <Labelled label={t('flags.organisation')}><OrganizationCell item={r} detail={r.correction.staff_name} /></Labelled>,
              },
              {
                key: 'status', header: t('flags.status'), className: STACK_CELL.detail,
                render: (r) => (
                  <Labelled label={t('flags.status')}>
                    {r.corrected_by_id
                      ? <Badge dot className="whitespace-nowrap">{t('flags.correctedAgain')}</Badge>
                      : <Badge dot variant="success" className="whitespace-nowrap">{t('flags.current')}</Badge>}
                  </Labelled>
                ),
              },
            ]} />
          </ResponsiveTable>
        )}
      </ReviewResults>
    </>
  )
}

function DateCell({ value }: { value: string }) {
  return <time dateTime={value} className="whitespace-nowrap">{formatTableDate(value)}</time>
}

/** A reading as the instrument readout, with its service date under it. */
function Reading({ km, date }: { km: number; date: string }) {
  const t = useT()
  return (
    <div className="flex flex-col items-start gap-1.5">
      <OdometerReadout km={km} size="sm" />
      <span className="whitespace-nowrap text-ink-600">{rich(t('flags.on'), { date: <DateCell value={date} /> })}</span>
    </div>
  )
}

/** The VIN as its chassis plate, linking to the vehicle history, with the make and model under it. */
function VehicleCell({ vin, vehicle }: { vin: string; vehicle: Parameters<typeof describeVehicle>[0] }) {
  const t = useT()
  return (
    <div className="flex flex-col items-start gap-1.5">
      {/* The padding gives the link a 40px touch target; the negative margin keeps the row as tall as the plate. */}
      <Link to={`/vehicles/${vin}`} className="group -my-2.5 inline-flex max-w-full py-2.5 focus-visible:outline-none"
        aria-label={t('flags.historyFor', { vin: ltr(vin) })}>
        <VinPlate vin={vin} size="sm"
          className="transition-colors group-hover:border-sand-700 group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-brand-600" />
      </Link>
      <span className="text-ink-600">{describeVehicle(vehicle) ?? '—'}</span>
    </div>
  )
}

function OrganizationCell({ item, detail }: {
  item: { organization_id: string | null; organization_name: string; emirate: string | null }
  detail: string
}) {
  const t = useT()
  return (
    <div className="flex flex-col gap-0.5 2xl:min-w-[8rem]">
      <span className="font-medium text-ink-900">
        {item.organization_name}
        {item.organization_id ? null : <span className="font-normal text-ink-500">{t('flags.deleted')}</span>}
      </span>
      <span className="text-ink-600">{[item.emirate ? emirateLabel(item.emirate) : null, detail].filter(Boolean).join(' · ')}</span>
    </div>
  )
}

/** Why the reading was flagged, each reason with the conflicting reading, marked like an inspector's note. */
function FlagReasons({ record }: { record: FlaggedRecord }) {
  const t = useT()
  if (record.flag_reasons.length === 0) {
    return <p className="text-ink-600 2xl:min-w-[11rem]">{t('flags.fitsNow')}</p>
  }
  return (
    <ul className="flex flex-col gap-1.5 2xl:min-w-[11rem]">
      {record.flag_reasons.includes('rollback') && record.earlier_max_km !== null ? (
        <li className="flex items-start gap-2">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-warning-700" />
          <span>{FLAG_TYPE_LABELS.rollback}: <bdi dir="ltr" className="whitespace-nowrap font-semibold">{formatOdometer(record.earlier_max_km)}</bdi></span>
        </li>
      ) : null}
      {record.flag_reasons.includes('backdated') && record.later_min_km !== null ? (
        <li className="flex items-start gap-2">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-warning-700" />
          <span>{FLAG_TYPE_LABELS.backdated}: <bdi dir="ltr" className="whitespace-nowrap font-semibold">{formatOdometer(record.later_min_km)}</bdi></span>
        </li>
      ) : null}
    </ul>
  )
}

function FlagStatus({ record }: { record: FlaggedRecord }) {
  const fix = record.corrected_by
  const t = useT()
  return (
    <div className="flex flex-col items-start gap-1.5 2xl:min-w-[10rem]">
      <div className="flex flex-wrap gap-1.5">
        <Badge dot variant="warning" className="whitespace-nowrap">{t('flags.mileageFlagged')}</Badge>
        {record.corrects_record_id ? <Badge dot variant="info" className="whitespace-nowrap">{t('flags.correction')}</Badge> : null}
        {fix
          ? <Badge dot variant="success" className="whitespace-nowrap">{t('flags.corrected')}</Badge>
          : <Badge dot className="whitespace-nowrap">{t('flags.notCorrected')}</Badge>}
      </div>
      {fix ? (
        <span className="text-ink-600">
          {CORRECTION_REASON_LABELS[fix.correction_reason]}: <bdi dir="ltr" className="whitespace-nowrap">{formatOdometer(fix.odometer_km)}</bdi>{' '}
          {rich(t('flags.on'), { date: <DateCell value={fix.service_date} /> })}
        </span>
      ) : null}
    </div>
  )
}

function Version({ version }: { version: RecordVersion }) {
  const t = useT()
  return (
    <div className="flex flex-col items-start gap-1.5">
      <OdometerReadout km={version.odometer_km} size="sm" />
      <span className="whitespace-nowrap text-ink-600">{rich(t('flags.on'), { date: <DateCell value={version.service_date} /> })}</span>
      {version.is_mileage_flagged ? <Badge dot variant="warning" className="whitespace-nowrap">{t('flags.mileageFlagged')}</Badge> : null}
    </div>
  )
}
