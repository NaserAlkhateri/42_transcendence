import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { Alert, Badge, Button, Card, EmptyState, Pagination, Select, Spinner, Table, TextField, type TableColumn } from '../../components/ui'
import { ApiError, errorMessage, http } from '../../lib/api'
import {
  DASHBOARD_PAGE_SIZE,
  EMPTY_DASHBOARD_FILTERS,
  dashboardFiltersFromParams,
  dashboardFiltersToParams,
  dashboardOrganizations,
  dashboardRecordsPath,
  dateRangeError,
  defaultDashboard,
  formatCount,
  hasDashboardFilters,
  isSelectedStaff,
  staffFilter,
  type DashboardFilters,
  type EntityDashboard,
  type StaffActivity,
  type SubmissionCounts,
} from '../../lib/entityDashboard'
import { KIND_LABELS, STATUS_BADGE, STATUS_LABELS } from '../../lib/organizations'
import { describeRange, type RecordSearchItem, type RecordSearchResults } from '../../lib/recordSearch'
import { ROLE_LABELS } from '../../lib/roles'
import { CATEGORY_LABELS, describeVehicle, formatOdometer, formatTableDate, type RecordCategory } from '../../lib/timeline'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

type Loaded<T> = { key: string; data: T } | { key: string; error: string }

/** GET `path` whenever it changes; undefined `path` loads nothing. Keeps the last answer for its key. */
function useLoad<T>(path: string | undefined): { current?: Loaded<T>; last?: Loaded<T>; loading: boolean } {
  const [result, setResult] = useState<Loaded<T>>()
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    http
      .get<T>(path, { signal: controller.signal })
      .then((data) => setResult({ key: path, data }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const message = error instanceof ApiError && (error.status === 403 || error.status === 404)
          ? 'This organisation does not exist or you do not have access to its dashboard.'
          : errorMessage(error)
        setResult({ key: path, error: message })
      })
    return () => controller.abort()
  }, [path])
  const current = result?.key === path ? result : undefined
  return { current, last: result, loading: !!path && !current }
}

/** /dashboard: an entity user's own organisation dashboard (the first approved one when they have several). */
export function DashboardRedirect() {
  const { user } = useAuth()
  const target = user ? defaultDashboard(user) : undefined
  if (target) return <Navigate replace to={target} />
  return (
    <section className="mx-auto max-w-2xl">
      <h1 className="mb-4">Organisation dashboard</h1>
      <Alert variant="info">You are not an active member of any organisation.</Alert>
    </section>
  )
}

/** /organizations/:id/dashboard (HA-06): the organisation's submissions at a glance. Entity staff see every record of
 *  their organisation and their own totals; entity admins (and platform admins) also review activity per staff member
 *  and filter the records by person. The API scopes everything to this organisation. */
export function EntityDashboardPage() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const summary = useLoad<EntityDashboard>(`/organizations/${id}/dashboard`)
  const dashboard = summary.current && 'data' in summary.current ? summary.current.data : undefined
  useDocumentTitle(dashboard ? `${dashboard.organization.name} dashboard` : 'Organisation dashboard')
  const organizations = user ? dashboardOrganizations(user) : []

  let body: ReactNode
  if (!summary.current) {
    body = <div className="flex justify-center text-ink-600"><Spinner label="Loading dashboard" /></div>
  } else if ('error' in summary.current) {
    body = <Alert variant="danger" title="The dashboard could not be loaded">{summary.current.error}</Alert>
  } else {
    body = <Dashboard key={id} dashboard={summary.current.data} />
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1>{dashboard ? dashboard.organization.name : 'Organisation dashboard'}</h1>
          {dashboard ? (
            <Badge variant={STATUS_BADGE[dashboard.organization.status]}>{STATUS_LABELS[dashboard.organization.status]}</Badge>
          ) : null}
        </div>
        <p className="text-ink-600">Service records your organisation has added, and who added them.</p>
        {organizations.length > 1 ? (
          <Select label="Organisation" className="max-w-sm" value={id}
            options={organizations.map((m) => ({ value: m.organization_id, label: m.organization_name }))}
            onChange={(event) => navigate(`/organizations/${event.target.value}/dashboard`)} />
        ) : null}
      </header>
      {body}
    </section>
  )
}

function Dashboard({ dashboard }: { dashboard: EntityDashboard }) {
  const { organization, totals, mine, viewer_role: viewerRole } = dashboard
  const reviewer = viewerRole !== 'entity_staff'
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = dashboardFiltersFromParams(searchParams)
  const activity = useLoad<{ items: StaffActivity[] }>(reviewer ? `/organizations/${organization.id}/staff-activity` : undefined)
  const staff = activity.current && 'data' in activity.current ? activity.current.data.items : undefined

  function apply(next: Partial<DashboardFilters>) {
    setSearchParams(dashboardFiltersToParams({ ...filters, page: 1, ...next }))
  }

  return (
    <>
      {organization.status !== 'approved' ? (
        <Alert variant="info" title="Your organisation is not approved yet">
          Records can be added once a platform admin approves the organisation. Its status is shown above.
        </Alert>
      ) : null}
      <Card title="Overview">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Emirate" value={organization.emirate ?? '—'} />
          <Stat label="Type" value={KIND_LABELS[organization.kind]} />
          <Stat label="Records" value={formatCount(totals.originals)} />
          <Stat label="Corrections" value={formatCount(totals.corrections)} />
          <Stat label="Mileage flags" value={formatCount(totals.mileage_flags)} />
          <Stat label="Vehicles serviced" value={formatCount(totals.vehicles)} />
          <Stat label="Added in the last 30 days" value={formatCount(totals.submitted_last_30_days)} />
          <Stat label="Active members" value={formatCount(totals.active_members)} />
          <Stat label="Last record added" value={lastAdded(totals)} />
        </dl>
      </Card>
      {mine ? (
        <Card title="Your submissions">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Records" value={formatCount(mine.originals)} />
            <Stat label="Corrections" value={formatCount(mine.corrections)} />
            <Stat label="Mileage flags" value={formatCount(mine.mileage_flags)} />
            <Stat label="Last record added" value={lastAdded(mine)} />
          </dl>
        </Card>
      ) : null}
      {reviewer ? (
        <Card title="Staff activity">
          {!activity.current ? (
            <Spinner label="Loading staff activity" />
          ) : 'error' in activity.current ? (
            <Alert variant="danger">{activity.current.error}</Alert>
          ) : (
            <StaffTable rows={activity.current.data.items} filters={filters} onShow={(row) => apply(staffFilter(row))} />
          )}
        </Card>
      ) : null}
      <OrganizationRecords organizationId={organization.id} filters={filters} staff={staff} viewerRole={viewerRole}
        onFilters={apply} onPage={(page) => setSearchParams(dashboardFiltersToParams({ ...filters, page }))} />
    </>
  )
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-ink-500">{label}</dt>
      <dd className="text-lg font-semibold text-ink-900">{value}</dd>
    </div>
  )
}

function lastAdded(counts: SubmissionCounts): ReactNode {
  return counts.last_submitted_at
    ? <time dateTime={counts.last_submitted_at}>{formatTableDate(counts.last_submitted_at)}</time>
    : 'None yet'
}

function staffLabel(row: StaffActivity): string {
  if (!row.staff_id) return 'Account deleted'
  if (!row.role) return 'Former member'
  return row.member_status === 'inactive' ? `${ROLE_LABELS[row.role]} (inactive)` : ROLE_LABELS[row.role]
}

function StaffTable({ rows, filters, onShow }: {
  rows: StaffActivity[]; filters: DashboardFilters; onShow: (row: StaffActivity) => void
}) {
  if (rows.length === 0) return <EmptyState title="No staff yet" description="Members and their submissions will appear here." />
  const columns: TableColumn<StaffActivity>[] = [
    {
      key: 'name', header: 'Staff member',
      render: (r) => (
        <div className="flex flex-col">
          <span className="font-medium">{r.full_name}</span>
          <span className="text-xs text-ink-500">{staffLabel(r)}</span>
        </div>
      ),
    },
    { key: 'records', header: 'Records', render: (r) => formatCount(r.originals) },
    { key: 'corrections', header: 'Corrections', render: (r) => formatCount(r.corrections) },
    {
      key: 'flags', header: 'Mileage flags',
      render: (r) => r.mileage_flags > 0 ? <Badge variant="warning">{formatCount(r.mileage_flags)}</Badge> : '0',
    },
    {
      key: 'last', header: 'Last activity',
      render: (r) => r.last_submitted_at
        ? <time dateTime={r.last_submitted_at} className="whitespace-nowrap">{formatTableDate(r.last_submitted_at)}</time>
        : 'None yet',
    },
    {
      key: 'show', header: <span className="sr-only">Records</span>,
      render: (r) => {
        const selected = isSelectedStaff(r, filters)
        return (
          <Button variant={selected ? 'primary' : 'secondary'} size="sm" aria-pressed={selected}
            aria-label={`Show records by ${r.full_name}`} disabled={r.records === 0} onClick={() => onShow(r)}>
            {selected ? 'Showing' : 'Show records'}
          </Button>
        )
      },
    },
  ]
  return <Table caption="Activity per staff member" rows={rows} rowKey={(r) => r.staff_id ?? `deleted:${r.full_name}`} columns={columns} />
}

const RECORD_TYPES = [
  { value: 'original', label: 'Originals only' },
  { value: 'correction', label: 'Corrections only' },
]
const FLAG_OPTIONS = [{ value: 'true', label: 'Flagged' }, { value: 'false', label: 'Not flagged' }]
const CATEGORY_OPTIONS = (Object.keys(CATEGORY_LABELS) as RecordCategory[]).map((value) => ({ value, label: CATEGORY_LABELS[value] }))

function OrganizationRecords({ organizationId, filters, staff, viewerRole, onFilters, onPage }: {
  organizationId: string
  filters: DashboardFilters
  /** Staff-activity rows (admins), to offer every person in the staff filter. */
  staff?: StaffActivity[]
  viewerRole: EntityDashboard['viewer_role']
  onFilters: (filters: Partial<DashboardFilters>) => void
  onPage: (page: number) => void
}) {
  const { user } = useAuth()
  const rangeError = dateRangeError(filters)
  const records = useLoad<RecordSearchResults>(rangeError ? undefined : dashboardRecordsPath(organizationId, filters))
  const shown = records.current ?? records.last

  // Staff filter: admins pick anyone from the activity list; staff choose between everyone and themselves.
  const staffOptions = staff
    ? staff.filter((r) => r.records > 0 || r.staff_id === filters.staffId).map((r) => ({
        value: r.staff_id ?? `name:${r.full_name}`, label: r.staff_id ? r.full_name : `${r.full_name} (account deleted)`,
      }))
    : viewerRole === 'entity_staff' && user ? [{ value: user.id, label: 'My submissions' }] : []
  const staffValue = filters.staffId || (filters.staff ? `name:${filters.staff}` : '')
  if (staffValue && !staffOptions.some((o) => o.value === staffValue)) {
    staffOptions.push({ value: staffValue, label: filters.staff || 'Selected staff member' })
  }

  let results: ReactNode
  if (rangeError) {
    results = <p className="text-sm text-ink-600">Correct the service dates, then the records will show.</p>
  } else if (!shown || (records.loading && ('error' in shown || shown.data.total === 0))) {
    results = <div className="flex justify-center text-ink-600"><Spinner label="Loading records" /></div>
  } else if ('error' in shown) {
    results = <Alert variant="danger" title="The records could not be loaded">{shown.error}</Alert>
  } else if (shown.data.total === 0) {
    results = hasDashboardFilters(filters) ? (
      <EmptyState title="No records match these filters" description="Try fewer filters or a wider date range."
        action={<Button variant="secondary" onClick={() => onFilters(EMPTY_DASHBOARD_FILTERS)}>Clear filters</Button>} />
    ) : (
      <EmptyState title="No service records yet" description="Records your organisation adds will appear here." />
    )
  } else {
    const { data } = shown
    results = (
      <div className="flex flex-col gap-4">
        <p className="flex items-center gap-2 text-sm text-ink-700">
          {describeRange(data.page, data.page_size, data.total, data.items.length)}
          {records.loading ? <Spinner size="sm" label="Loading records" /> : null}
        </p>
        <div aria-busy={records.loading || undefined} className={records.loading ? 'opacity-60' : undefined}>
          <RecordsTable rows={data.items} />
        </div>
        <Pagination total={data.total} pageSize={DASHBOARD_PAGE_SIZE} page={data.page} onPageChange={onPage} />
      </div>
    )
  }

  return (
    <Card title="Organisation records"
      actions={viewerRole === 'platform_admin' ? undefined : (
        <Link to={`/workshop/records?org=${organizationId}`} className="text-sm font-medium text-brand-700 underline">Advanced search</Link>
      )}>
      <div className="flex flex-col gap-5">
        <FilterForm filters={filters} staffOptions={staffOptions} staffValue={staffValue} rangeError={rangeError}
          onApply={onFilters} />
        {results}
      </div>
    </Card>
  )
}

function FilterForm({ filters, staffOptions, staffValue, rangeError, onApply }: {
  filters: DashboardFilters
  staffOptions: { value: string; label: string }[]
  staffValue: string
  rangeError?: string
  onApply: (filters: Partial<DashboardFilters>) => void
}) {
  // Dates are applied with the button, so a half-typed date does not reload the list; selects apply at once.
  const [dates, setDates] = useState({ dateFrom: filters.dateFrom, dateTo: filters.dateTo })
  const appliedKey = `${filters.dateFrom}|${filters.dateTo}`
  const [syncedKey, setSyncedKey] = useState(appliedKey)
  if (syncedKey !== appliedKey) {
    setSyncedKey(appliedKey)
    setDates({ dateFrom: filters.dateFrom, dateTo: filters.dateTo })
  }

  function onStaff(value: string) {
    onApply(value.startsWith('name:') ? { staffId: '', staff: value.slice(5) } : { staffId: value, staff: '' })
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    onApply(dates)
  }

  return (
    <form aria-label="Filter records" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Select label="Staff member" placeholder="All staff" value={staffValue} options={staffOptions}
          onChange={(event) => onStaff(event.target.value)} />
        <Select label="Record type" placeholder="All records" value={filters.recordType} options={RECORD_TYPES}
          onChange={(event) => onApply({ recordType: event.target.value as DashboardFilters['recordType'] })} />
        <Select label="Mileage flag" placeholder="Any" value={filters.flagged} options={FLAG_OPTIONS}
          onChange={(event) => onApply({ flagged: event.target.value as DashboardFilters['flagged'] })} />
        <Select label="Category" placeholder="All categories" value={filters.category} options={CATEGORY_OPTIONS}
          onChange={(event) => onApply({ category: event.target.value as DashboardFilters['category'] })} />
        <TextField label="Service date from" type="date" value={dates.dateFrom} max={dates.dateTo || undefined}
          onChange={(event) => setDates((value) => ({ ...value, dateFrom: event.target.value }))} />
        <TextField label="Service date to" type="date" value={dates.dateTo} min={dates.dateFrom || undefined}
          error={rangeError} onChange={(event) => setDates((value) => ({ ...value, dateTo: event.target.value }))} />
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="secondary">Apply dates</Button>
        <Button variant="ghost" onClick={() => onApply(EMPTY_DASHBOARD_FILTERS)}>Clear filters</Button>
      </div>
    </form>
  )
}

function RecordsTable({ rows }: { rows: RecordSearchItem[] }) {
  const columns: TableColumn<RecordSearchItem>[] = [
    {
      key: 'service_date', header: 'Service date',
      render: (r) => <time dateTime={r.service_date} className="whitespace-nowrap">{formatTableDate(r.service_date)}</time>,
    },
    {
      key: 'vin', header: 'VIN',
      render: (r) => <Link to={`/vehicles/${r.vin}`} dir="ltr" className="font-mono font-medium text-brand-700 underline">{r.vin}</Link>,
    },
    { key: 'vehicle', header: 'Vehicle', render: (r) => describeVehicle(r) ?? '—' },
    {
      key: 'odometer', header: 'Odometer',
      render: (r) => <span dir="ltr" className="whitespace-nowrap">{formatOdometer(r.odometer_km)}</span>,
    },
    { key: 'category', header: 'Category', render: (r) => CATEGORY_LABELS[r.category] },
    { key: 'staff', header: 'Staff', render: (r) => r.staff_name },
    {
      key: 'status', header: 'Status',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          {r.is_mileage_flagged ? <Badge variant="warning" className="whitespace-nowrap">Mileage flagged</Badge> : null}
          {r.corrects_record_id ? <Badge variant="info">Correction</Badge> : null}
          {r.corrected_by_id ? <Badge>Corrected</Badge> : null}
        </div>
      ),
    },
  ]
  return <Table<RecordSearchItem> caption="Organisation service records" rows={rows} rowKey={(r) => r.id} columns={columns} />
}
