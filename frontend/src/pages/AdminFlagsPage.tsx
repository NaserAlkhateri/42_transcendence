import { Link, useSearchParams } from 'react-router-dom'

import { FilterForm, ReviewResults } from '../components/AdminReview'
import { Alert, Badge, Select, Table, TextField } from '../components/ui'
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
import { EMIRATES } from '../lib/organizations'
import { CORRECTION_REASON_LABELS, describeVehicle, formatOdometer, formatTableDate } from '../lib/timeline'
import { useDocumentTitle } from '../lib/useDocumentTitle'

type View = 'flags' | 'corrections'

const VIEWS: { view: View; label: string }[] = [
  { view: 'flags', label: 'Flagged readings' },
  { view: 'corrections', label: 'Corrections' },
]

const EMIRATE_OPTIONS = EMIRATES.map((value) => ({ value, label: value }))

/** /admin/flags: mileage-flagged service records and the corrections that dispute them (HA-05). Read-only. */
export function AdminFlagsPage() {
  const [searchParams] = useSearchParams()
  const view: View = searchParams.get('view') === 'corrections' ? 'corrections' : 'flags'
  useDocumentTitle(view === 'flags' ? 'Flagged readings' : 'Corrections')

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1>Flags and corrections</h1>
        <p className="text-ink-600">
          Review odometer readings that do not fit a vehicle’s history, and the corrections workshops and dealerships
          have added. Service history cannot be changed here.
        </p>
      </header>
      <nav aria-label="Review lists" className="flex flex-wrap gap-2">
        {VIEWS.map((item) => (
          <Link key={item.view} to={item.view === 'flags' ? '/admin/flags' : '/admin/flags?view=corrections'}
            aria-current={item.view === view ? 'page' : undefined}
            className={
              'rounded-control border px-3 py-2 text-sm font-medium ' +
              (item.view === view
                ? 'border-brand-700 bg-brand-700 text-white'
                : 'border-ink-300 bg-white text-ink-700 hover:bg-ink-100')
            }>
            {item.label}
          </Link>
        ))}
      </nav>
      {view === 'flags' ? <FlaggedRecords /> : <Corrections />}
    </section>
  )
}

function FlaggedRecords() {
  const { filters, page, errors, blocked, go, formKey, pageSearch } = useAddressFilters(FLAG_FILTERS)
  const { data, error, loading } = useAdminGet<ReviewPage<FlaggedRecord>>(
    blocked ? undefined : reviewApiPath('/admin/review/flagged-records', filters, page),
  )

  return (
    <>
      <FilterForm key={formKey} label="Filter flagged readings" spec={FLAG_FILTERS} applied={filters} appliedErrors={errors}
        onApply={(next) => go(next)}>
        {(draft, set, fieldErrors) => (
          <>
            <TextField label="VIN (chassis number)" hint="Part of the VIN is enough." dir="ltr" autoComplete="off"
              spellCheck={false} maxLength={40} error={fieldErrors.vin} value={draft.vin} onChange={(e) => set({ vin: e.target.value })} />
            <TextField label="Organisation name" maxLength={200} autoComplete="off" value={draft.organization}
              onChange={(e) => set({ organization: e.target.value })} />
            <Select label="Emirate" placeholder="All emirates" options={EMIRATE_OPTIONS} value={draft.emirate}
              onChange={(e) => set({ emirate: e.target.value })} />
            <Select label="Why flagged" placeholder="Any reason" value={draft.flag_type}
              options={(['rollback', 'backdated'] as const).map((value) => ({ value, label: FLAG_TYPE_LABELS[value] }))}
              onChange={(e) => set({ flag_type: e.target.value })} />
            <TextField label="Service date from" type="date" max={draft.date_to || undefined} value={draft.date_from}
              onChange={(e) => set({ date_from: e.target.value })} />
            <TextField label="Service date to" type="date" min={draft.date_from || undefined} error={fieldErrors.date_to}
              value={draft.date_to} onChange={(e) => set({ date_to: e.target.value })} />
            <Select label="Correction status" placeholder="Any" value={draft.corrected}
              options={[{ value: 'false', label: 'Not corrected yet' }, { value: 'true', label: 'Corrected' }]}
              onChange={(e) => set({ corrected: e.target.value })} />
            <Select label="Record type" placeholder="All records" value={draft.record_type}
              options={[{ value: 'original', label: 'Originals only' }, { value: 'correction', label: 'Corrections only' }]}
              onChange={(e) => set({ record_type: e.target.value })} />
            <Select label="Order" value={draft.order}
              options={[{ value: '', label: 'Newest first' }, { value: 'asc', label: 'Oldest first' }]}
              onChange={(e) => set({ order: e.target.value })} />
          </>
        )}
      </FilterForm>
      <ReviewResults
        what="flagged readings" blocked={blocked} data={data} error={error} loading={loading} filtered={hasFilters(filters)}
        emptyTitle="No flagged readings" emptyDescription="Every odometer reading fits its vehicle’s history."
        onClear={() => go(emptyFilters(FLAG_FILTERS))} page={page} pageSearch={pageSearch} onPage={(next) => go(filters, next)}>
        {(rows) => (
          <Table<FlaggedRecord> caption="Mileage-flagged service records" rows={rows} rowKey={(r) => r.id} columns={[
            { key: 'created_at', header: 'Added', render: (r) => <DateCell value={r.created_at} /> },
            { key: 'vin', header: 'VIN', render: (r) => <VehicleCell vin={r.vin} vehicle={r} /> },
            {
              key: 'reading', header: 'Reading',
              render: (r) => (
                <div className="flex flex-col">
                  <span dir="ltr" className="whitespace-nowrap font-medium">{formatOdometer(r.odometer_km)}</span>
                  <span className="whitespace-nowrap text-ink-600">on <DateCell value={r.service_date} /></span>
                </div>
              ),
            },
            { key: 'why', header: 'Why flagged', render: (r) => <FlagReasons record={r} /> },
            { key: 'organization', header: 'Organisation', render: (r) => <OrganizationCell item={r} detail={r.staff_name} /> },
            { key: 'status', header: 'Status', render: (r) => <FlagStatus record={r} /> },
          ]} />
        )}
      </ReviewResults>
    </>
  )
}

function Corrections() {
  const { filters, page, errors, blocked, go, formKey, pageSearch } = useAddressFilters(CORRECTION_FILTERS, { view: 'corrections' })
  const { data, error, loading } = useAdminGet<ReviewPage<CorrectionItem>>(
    blocked ? undefined : reviewApiPath('/admin/review/corrections', filters, page),
  )

  return (
    <>
      <Alert variant="info">
        Sijil has no separate dispute process. A workshop or dealership that finds a mistake in its own record adds a
        correction, and both versions stay in the history. This list is that trail.
      </Alert>
      <FilterForm key={formKey} label="Filter corrections" spec={CORRECTION_FILTERS} applied={filters} appliedErrors={errors}
        onApply={(next) => go(next)}>
        {(draft, set, fieldErrors) => (
          <>
            <TextField label="VIN (chassis number)" hint="Part of the VIN is enough." dir="ltr" autoComplete="off"
              spellCheck={false} maxLength={40} error={fieldErrors.vin} value={draft.vin} onChange={(e) => set({ vin: e.target.value })} />
            <TextField label="Organisation name" maxLength={200} autoComplete="off" value={draft.organization}
              onChange={(e) => set({ organization: e.target.value })} />
            <Select label="Emirate" placeholder="All emirates" options={EMIRATE_OPTIONS} value={draft.emirate}
              onChange={(e) => set({ emirate: e.target.value })} />
            <Select label="What was corrected" placeholder="Any" value={draft.reason}
              options={Object.entries(CORRECTION_REASON_LABELS).map(([value, label]) => ({ value, label }))}
              onChange={(e) => set({ reason: e.target.value })} />
            <TextField label="Corrected from" type="date" max={draft.date_to || undefined} value={draft.date_from}
              onChange={(e) => set({ date_from: e.target.value })} />
            <TextField label="Corrected to" type="date" min={draft.date_from || undefined} error={fieldErrors.date_to}
              value={draft.date_to} onChange={(e) => set({ date_to: e.target.value })} />
            <Select label="Original reading flagged" placeholder="Any" value={draft.original_flagged}
              options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]}
              onChange={(e) => set({ original_flagged: e.target.value })} />
          </>
        )}
      </FilterForm>
      <ReviewResults
        what="corrections" blocked={blocked} data={data} error={error} loading={loading} filtered={hasFilters(filters)}
        emptyTitle="No corrections yet" emptyDescription="Corrections that workshops and dealerships add will appear here."
        onClear={() => go(emptyFilters(CORRECTION_FILTERS))} page={page} pageSearch={pageSearch} onPage={(next) => go(filters, next)}>
        {(rows) => (
          <Table<CorrectionItem> caption="Corrections with the original records they replace" rows={rows} rowKey={(r) => r.id} columns={[
            { key: 'created_at', header: 'Corrected', render: (r) => <DateCell value={r.created_at} /> },
            { key: 'vin', header: 'VIN', render: (r) => <VehicleCell vin={r.vin} vehicle={r} /> },
            { key: 'reason', header: 'What was corrected', render: (r) => CORRECTION_REASON_LABELS[r.correction_reason] },
            { key: 'original', header: 'Original', render: (r) => <Version version={r.original} /> },
            { key: 'correction', header: 'Correction', render: (r) => <Version version={r.correction} /> },
            { key: 'organization', header: 'Organisation', render: (r) => <OrganizationCell item={r} detail={r.correction.staff_name} /> },
            {
              key: 'status', header: 'Status',
              render: (r) => (r.corrected_by_id ? <Badge>Corrected again</Badge> : <Badge variant="success">Current</Badge>),
            },
          ]} />
        )}
      </ReviewResults>
    </>
  )
}

function DateCell({ value }: { value: string }) {
  return <time dateTime={value} className="whitespace-nowrap">{formatTableDate(value)}</time>
}

function VehicleCell({ vin, vehicle }: { vin: string; vehicle: Parameters<typeof describeVehicle>[0] }) {
  return (
    <div className="flex flex-col">
      <Link to={`/vehicles/${vin}`} dir="ltr" className="font-mono font-medium text-brand-700 underline"
        aria-label={`Vehicle history for ${vin}`}>{vin}</Link>
      <span className="text-ink-600">{describeVehicle(vehicle) ?? '—'}</span>
    </div>
  )
}

function OrganizationCell({ item, detail }: {
  item: { organization_id: string | null; organization_name: string; emirate: string | null }
  detail: string
}) {
  return (
    <div className="flex flex-col">
      <span>
        {item.organization_name}
        {item.organization_id ? null : <span className="text-ink-500"> (deleted)</span>}
      </span>
      <span className="text-ink-600">{[item.emirate, detail].filter(Boolean).join(' · ')}</span>
    </div>
  )
}

function FlagReasons({ record }: { record: FlaggedRecord }) {
  if (record.flag_reasons.length === 0) {
    return <span className="text-ink-600">Fits the current history (later records or corrections changed it).</span>
  }
  return (
    <ul className="flex flex-col gap-1">
      {record.flag_reasons.includes('rollback') && record.earlier_max_km !== null ? (
        <li>{FLAG_TYPE_LABELS.rollback}: <span dir="ltr" className="whitespace-nowrap">{formatOdometer(record.earlier_max_km)}</span></li>
      ) : null}
      {record.flag_reasons.includes('backdated') && record.later_min_km !== null ? (
        <li>{FLAG_TYPE_LABELS.backdated}: <span dir="ltr" className="whitespace-nowrap">{formatOdometer(record.later_min_km)}</span></li>
      ) : null}
    </ul>
  )
}

function FlagStatus({ record }: { record: FlaggedRecord }) {
  const fix = record.corrected_by
  return (
    <div className="flex flex-col items-start gap-1.5">
      <Badge variant="warning" className="whitespace-nowrap">Mileage flagged</Badge>
      {record.corrects_record_id ? <Badge variant="info">Correction</Badge> : null}
      {fix ? (
        <>
          <Badge variant="success">Corrected</Badge>
          <span className="text-sm text-ink-600">
            {CORRECTION_REASON_LABELS[fix.correction_reason]}: <span dir="ltr" className="whitespace-nowrap">{formatOdometer(fix.odometer_km)}</span>{' '}
            on <DateCell value={fix.service_date} />
          </span>
        </>
      ) : (
        <Badge>Not corrected</Badge>
      )}
    </div>
  )
}

function Version({ version }: { version: RecordVersion }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <span dir="ltr" className="whitespace-nowrap font-medium">{formatOdometer(version.odometer_km)}</span>
      <span className="whitespace-nowrap text-ink-600">on <DateCell value={version.service_date} /></span>
      {version.is_mileage_flagged ? <Badge variant="warning" className="whitespace-nowrap">Mileage flagged</Badge> : null}
    </div>
  )
}
