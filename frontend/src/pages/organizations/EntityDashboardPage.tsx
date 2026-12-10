import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import {
  Alert, Avatar, Badge, Button, EmptyState, Icon, PageHeader, Pagination, Select, Spinner, StatCard, Table, TextField, Toolbar, VinPlate,
  buttonClass, type IconName, type TableColumn,
} from '../../components/ui'
import { cx } from '../../components/ui/cx'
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
import { KIND_LABELS, STATUS_BADGE, STATUS_LABELS, emirateLabel } from '../../lib/organizations'
import { describeRange, type RecordSearchItem, type RecordSearchResults } from '../../lib/recordSearch'
import { ROLE_LABELS } from '../../lib/roles'
import { CATEGORY_LABELS, describeVehicle, formatOdometer, formatTableDate, type RecordCategory } from '../../lib/timeline'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { t as translate } from '../../i18n/core'
import { useT } from '../../i18n/context'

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
          ? translate('dash.noAccess')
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
  const t = useT()
  const target = user ? defaultDashboard(user) : undefined
  if (target) return <Navigate replace to={target} />
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader title={t('dash.title')} />
      <Alert variant="info">{t('dash.notMember')}</Alert>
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
  const t = useT()
  const summary = useLoad<EntityDashboard>(`/organizations/${id}/dashboard`)
  const dashboard = summary.current && 'data' in summary.current ? summary.current.data : undefined
  useDocumentTitle(dashboard ? t('dash.docTitle', { name: dashboard.organization.name }) : t('dash.title'))
  const organizations = user ? dashboardOrganizations(user) : []

  let body: ReactNode
  if (!summary.current) {
    body = <div className="flex justify-center py-16 text-ink-600"><Spinner size="lg" label={t('dash.loading')} /></div>
  } else if ('error' in summary.current) {
    body = <Alert variant="danger" title={t('dash.failed')}>{summary.current.error}</Alert>
  } else {
    body = <Dashboard key={id} dashboard={summary.current.data} />
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <PageHeader
        title={dashboard ? dashboard.organization.name : t('dash.title')}
        meta={dashboard ? (
          <Badge dot variant={STATUS_BADGE[dashboard.organization.status]}>{STATUS_LABELS[dashboard.organization.status]}</Badge>
        ) : null}
        description={t('dash.intro')}
        actions={organizations.length > 1 ? (
          <Select label={t('dash.organisation')} className="w-full sm:w-72" value={id}
            options={organizations.map((m) => ({ value: m.organization_id, label: m.organization_name }))}
            onChange={(event) => navigate(`/organizations/${event.target.value}/dashboard`)} />
        ) : null}
      />
      {body}
    </section>
  )
}

function Dashboard({ dashboard }: { dashboard: EntityDashboard }) {
  const { organization, totals, mine, viewer_role: viewerRole } = dashboard
  const reviewer = viewerRole !== 'entity_staff'
  const t = useT()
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
        <Alert variant="info" title={t('dash.notApproved')}>
          {t('dash.notApprovedBody')}
        </Alert>
      ) : null}
      <Section title={t('dash.overview')}
        aside={(
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Fact icon="mapPin" label={t('dash.emirate')}>{organization.emirate ? emirateLabel(organization.emirate) : '—'}</Fact>
            <Fact icon="building" label={t('dash.type')}>{KIND_LABELS[organization.kind]}</Fact>
            <Fact icon="clock" label={t('dash.lastAdded')}>{lastAdded(totals)}</Fact>
          </dl>
        )}>
        {/* Two per row even on a phone (the icon moves above the label there), three from lg: six figures, two rows. */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          <StatCard className={STAT} icon="records" tone="brand" label={t('dash.records')} value={formatCount(totals.originals)} />
          <StatCard className={STAT} icon="edit" label={t('dash.corrections')} value={formatCount(totals.corrections)} />
          <StatCard className={STAT} icon="flag" tone={totals.mileage_flags > 0 ? 'warning' : 'neutral'} label={t('dash.flags')} value={formatCount(totals.mileage_flags)} />
          <StatCard className={STAT} icon="car" label={t('dash.vehicles')} value={formatCount(totals.vehicles)} />
          <StatCard className={STAT} icon="calendar" label={t('dash.last30')} value={formatCount(totals.submitted_last_30_days)} />
          <StatCard className={STAT} icon="users" label={t('dash.activeMembers')} value={formatCount(totals.active_members)} />
        </div>
      </Section>
      {mine ? <YourSubmissions counts={mine} /> : null}
      {reviewer ? (
        <Section title={t('dash.staffActivity')} description={t('dash.staffHint')}>
          {!activity.current ? (
            <Spinner label={t('dash.loadingActivity')} />
          ) : 'error' in activity.current ? (
            <Alert variant="danger">{activity.current.error}</Alert>
          ) : (
            <StaffTable rows={activity.current.data.items} filters={filters} onShow={(row) => apply(staffFilter(row))} />
          )}
        </Section>
      ) : null}
      <OrganizationRecords organizationId={organization.id} filters={filters} staff={staff} viewerRole={viewerRole}
        onFilters={apply} onPage={(page) => setSearchParams(dashboardFiltersToParams({ ...filters, page }))} />
    </>
  )
}

/** StatCard on a phone: icon above the label, a little less padding, so two fit side by side. */
const STAT = 'max-sm:flex-col max-sm:gap-3 max-sm:p-4'

/** A titled part of the dashboard in the page flow (its own cards and tables carry the borders). The h2 names the
 *  region; `aside` sits at the inline end of the heading, `actions` too. */
function Section({ title, description, aside, children }: { title: string; description?: string; aside?: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h2 id={id} className="text-lg leading-7">{title}</h2>
          {description ? <p className="mt-0.5 text-sm text-ink-600">{description}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  )
}

/** "Emirate Dubai": a fact about the organisation next to the Overview heading. */
function Fact({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <dt className="flex items-center gap-1.5 text-ink-600"><Icon name={icon} size={16} className="shrink-0 text-ink-500" />{label}</dt>
      <dd className="font-semibold text-ink-900 tabular-nums">{children}</dd>
    </div>
  )
}

/** The viewer's own totals, one compact band under the organisation's figures. */
function YourSubmissions({ counts }: { counts: SubmissionCounts }) {
  const t = useT()
  const id = useId()
  // "None yet" is a note, not a figure: it reads in body text so it does not break up like a large number would.
  const items: { label: string; value: ReactNode; note?: boolean }[] = [
    { label: t('dash.records'), value: formatCount(counts.originals) },
    { label: t('dash.corrections'), value: formatCount(counts.corrections) },
    { label: t('dash.flags'), value: formatCount(counts.mileage_flags) },
    { label: t('dash.lastAdded'), value: lastAdded(counts), note: !counts.last_submitted_at },
  ]
  return (
    <section aria-labelledby={id} className="rounded-card border border-ink-200 bg-white p-5 sm:p-6">
      {/* Side by side only when the content column is wide enough for four figures next to the heading. */}
      <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:gap-8">
        <div className="flex items-start gap-3 xl:w-60 xl:shrink-0">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-700">
            <Icon name="user" size={20} />
          </span>
          <div className="min-w-0">
            <h2 id={id} className="text-lg leading-7">{t('dash.yours')}</h2>
            <p className="text-sm text-ink-600">{t('dash.yoursHint')}</p>
          </div>
        </div>
        <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          {items.map((item) => (
            <div key={item.label} className="flex flex-col gap-0.5 border-s border-ink-200 ps-4">
              <dt className="text-sm text-ink-600">{item.label}</dt>
              <dd className={cx('leading-8', item.note ? 'text-base text-ink-600' : 'text-xl font-bold text-ink-900 tabular-nums')}>{item.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

function lastAdded(counts: SubmissionCounts): ReactNode {
  return counts.last_submitted_at
    ? <time dateTime={counts.last_submitted_at}>{formatTableDate(counts.last_submitted_at)}</time>
    : translate('dash.noneYet')
}

function staffLabel(row: StaffActivity): string {
  if (!row.staff_id) return translate('dash.accountDeleted')
  if (!row.role) return translate('dash.formerMember')
  return row.member_status === 'inactive' ? translate('dash.inactiveRole', { role: ROLE_LABELS[row.role] }) : ROLE_LABELS[row.role]
}

function StaffTable({ rows, filters, onShow }: {
  rows: StaffActivity[]; filters: DashboardFilters; onShow: (row: StaffActivity) => void
}) {
  const t = useT()
  if (rows.length === 0) {
    return <div className="rounded-card border border-ink-200 bg-white"><EmptyState icon="users" title={t('dash.noStaff')} description={t('dash.noStaffBody')} /></div>
  }
  const columns: TableColumn<StaffActivity>[] = [
    {
      key: 'name', header: t('dash.staffMember'), className: 'min-w-40',
      render: (r) => (
        <div className="flex items-center gap-3">
          <Avatar name={r.full_name} className={r.staff_id && r.member_status === 'active' ? undefined : '!bg-ink-100 !text-ink-600'} />
          <div className="flex min-w-0 flex-col">
            <span className="font-medium text-ink-900">{r.full_name}</span>
            <span className="text-[0.8125rem] text-ink-600">{staffLabel(r)}</span>
          </div>
        </div>
      ),
    },
    { key: 'records', header: t('dash.records'), numeric: true, render: (r) => formatCount(r.originals) },
    { key: 'corrections', header: t('dash.corrections'), numeric: true, render: (r) => formatCount(r.corrections) },
    {
      key: 'flags', header: t('dash.flags'), numeric: true,
      render: (r) => r.mileage_flags > 0 ? <Badge dot variant="warning">{formatCount(r.mileage_flags)}</Badge> : formatCount(0),
    },
    {
      key: 'last', header: t('dash.lastActivity'),
      render: (r) => r.last_submitted_at
        ? <time dateTime={r.last_submitted_at} className="whitespace-nowrap">{formatTableDate(r.last_submitted_at)}</time>
        : <span className="text-ink-600">{t('dash.noneYet')}</span>,
    },
    {
      key: 'show', header: <span className="sr-only">{t('dash.records')}</span>,
      render: (r) => {
        const selected = isSelectedStaff(r, filters)
        const label = t('dash.showBy', { name: r.full_name })
        // Below xl the table is narrower than its columns: the button shrinks to a 40px icon square (the aria-label
        // and tooltip name it), so the row's only action stays in view.
        return (
          <Button variant={selected ? 'primary' : 'secondary'} size="sm" aria-pressed={selected} icon={selected ? 'check' : 'filter'}
            className="whitespace-nowrap max-xl:size-10 max-xl:!px-0"
            aria-label={label} title={label} disabled={r.records === 0} onClick={() => onShow(r)}>
            <span className="max-xl:sr-only">{selected ? t('dash.showing') : t('dash.show')}</span>
          </Button>
        )
      },
    },
  ]
  return <Table caption={t('dash.activityCaption')} rows={rows} rowKey={(r) => r.staff_id ?? `deleted:${r.full_name}`} columns={columns} />
}

// Built on each render so the labels follow the language.
const recordTypes = () => [
  { value: 'original', label: translate('search.originals') },
  { value: 'correction', label: translate('search.corrections') },
]
const flagOptions = () => [{ value: 'true', label: translate('search.flagged') }, { value: 'false', label: translate('search.notFlagged') }]
const categoryOptions = () => (Object.keys(CATEGORY_LABELS) as RecordCategory[]).map((value) => ({ value, label: CATEGORY_LABELS[value] }))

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
  const t = useT()
  const rangeError = dateRangeError(filters)
  const records = useLoad<RecordSearchResults>(rangeError ? undefined : dashboardRecordsPath(organizationId, filters))
  const shown = records.current ?? records.last

  // Staff filter: admins pick anyone from the activity list; staff choose between everyone and themselves.
  const staffOptions = staff
    ? staff.filter((r) => r.records > 0 || r.staff_id === filters.staffId).map((r) => ({
        value: r.staff_id ?? `name:${r.full_name}`, label: r.staff_id ? r.full_name : t('dash.deletedSuffix', { name: r.full_name }),
      }))
    : viewerRole === 'entity_staff' && user ? [{ value: user.id, label: t('dash.mine') }] : []
  const staffValue = filters.staffId || (filters.staff ? `name:${filters.staff}` : '')
  if (staffValue && !staffOptions.some((o) => o.value === staffValue)) {
    staffOptions.push({ value: staffValue, label: filters.staff || t('dash.selectedStaff') })
  }

  const panel = 'rounded-card border border-ink-200 bg-white'
  let results: ReactNode
  if (rangeError) {
    results = <p className="flex items-center gap-2 text-sm text-ink-600"><Icon name="info" size={16} className="shrink-0 text-ink-500" />{t('dash.fixDates')}</p>
  } else if (!shown || (records.loading && ('error' in shown || shown.data.total === 0))) {
    results = <div className="flex justify-center py-10 text-ink-600"><Spinner label={t('search.loading')} /></div>
  } else if ('error' in shown) {
    results = <Alert variant="danger" title={t('dash.recordsFailed')}>{shown.error}</Alert>
  } else if (shown.data.total === 0) {
    results = hasDashboardFilters(filters) ? (
      <div className={panel}>
        <EmptyState icon="filter" title={t('search.noMatch')} description={t('dash.noMatchBody')}
          action={<Button variant="secondary" onClick={() => onFilters(EMPTY_DASHBOARD_FILTERS)}>{t('search.clearFilters')}</Button>} />
      </div>
    ) : (
      <div className={panel}><EmptyState icon="records" title={t('search.none')} description={t('search.noneOrg')} /></div>
    )
  } else {
    const { data } = shown
    results = (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-sm text-ink-600 tabular-nums">
          {describeRange(data.page, data.page_size, data.total, data.items.length)}
          {records.loading ? <Spinner size="sm" label={t('search.loading')} /> : null}
        </p>
        <div aria-busy={records.loading || undefined} className={records.loading ? 'opacity-60 transition-opacity' : undefined}>
          <RecordsTable rows={data.items} />
        </div>
        <Pagination total={data.total} pageSize={DASHBOARD_PAGE_SIZE} page={data.page} onPageChange={onPage} />
      </div>
    )
  }

  return (
    <Section title={t('dash.orgRecords')} description={t('dash.orgRecordsHint')}
      aside={viewerRole === 'platform_admin' ? undefined : (
        <Link to={`/workshop/records?org=${organizationId}`} className={cx(buttonClass({ variant: 'secondary', size: 'sm' }), 'max-sm:h-10')}>
          <Icon name="search" size={16} />
          {t('dash.advanced')}
        </Link>
      )}>
      <FilterForm filters={filters} staffOptions={staffOptions} staffValue={staffValue} rangeError={rangeError}
        onApply={onFilters} />
      {results}
    </Section>
  )
}

function FilterForm({ filters, staffOptions, staffValue, rangeError, onApply }: {
  filters: DashboardFilters
  staffOptions: { value: string; label: string }[]
  staffValue: string
  rangeError?: string
  onApply: (filters: Partial<DashboardFilters>) => void
}) {
  const t = useT()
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
    <Toolbar aria-label={t('dash.filter')} noValidate onSubmit={onSubmit}
      actions={<>
        <Button variant="ghost" onClick={() => onApply(EMPTY_DASHBOARD_FILTERS)}>{t('search.clearFilters')}</Button>
        <Button type="submit" variant="secondary" icon="calendar">{t('dash.applyDates')}</Button>
      </>}>
        <Select label={t('dash.staffMember')} placeholder={t('dash.allStaff')} value={staffValue} options={staffOptions}
          onChange={(event) => onStaff(event.target.value)} />
        <Select label={t('search.recordType')} placeholder={t('search.allRecords')} value={filters.recordType} options={recordTypes()}
          onChange={(event) => onApply({ recordType: event.target.value as DashboardFilters['recordType'] })} />
        <Select label={t('search.flag')} placeholder={t('search.any')} value={filters.flagged} options={flagOptions()}
          onChange={(event) => onApply({ flagged: event.target.value as DashboardFilters['flagged'] })} />
        <Select label={t('search.category')} placeholder={t('search.allCategories')} value={filters.category} options={categoryOptions()}
          onChange={(event) => onApply({ category: event.target.value as DashboardFilters['category'] })} />
        <TextField label={t('search.dateFrom')} type="date" value={dates.dateFrom} max={dates.dateTo || undefined}
          onChange={(event) => setDates((value) => ({ ...value, dateFrom: event.target.value }))} />
        <TextField label={t('search.dateTo')} type="date" value={dates.dateTo} min={dates.dateFrom || undefined}
          error={rangeError} onChange={(event) => setDates((value) => ({ ...value, dateTo: event.target.value }))} />
    </Toolbar>
  )
}

/** Below xl the records table packs its columns a little tighter, so it fits the content column next to the sidebar. */
const DENSE = 'max-xl:px-3'

function RecordsTable({ rows }: { rows: RecordSearchItem[] }) {
  const t = useT()
  // Ordered by what a reviewer scans for: when, which car, whether it was flagged; then the reading and the work.
  // The vehicle rides under its plate, and below xl the person who added the record rides under the date (its own
  // column comes back when there is room), so the flag stays in view on a laptop.
  const columns: TableColumn<RecordSearchItem>[] = [
    {
      key: 'service_date', header: t('search.serviceDate'), className: DENSE,
      render: (r) => (
        <div className="flex flex-col items-start gap-0.5">
          <time dateTime={r.service_date} className="whitespace-nowrap">{formatTableDate(r.service_date)}</time>
          <span className="text-[0.8125rem] text-ink-600 xl:hidden">{r.staff_name}</span>
        </div>
      ),
    },
    {
      key: 'vin', header: t('search.vinShort'), className: DENSE,
      // The plate is the link: it darkens on hover and takes the focus ring. Its hit area reaches 42px tall (the
      // pseudo-element) without making the plate itself any bigger.
      render: (r) => {
        const vehicle = describeVehicle(r)
        return (
          <div className="flex flex-col items-start gap-1">
            <Link to={`/vehicles/${r.vin}`}
              className="group relative inline-flex rounded-plate after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-['']">
              <VinPlate vin={r.vin} size="sm" className="transition-colors group-hover:border-sand-700 group-hover:bg-sand-100" />
            </Link>
            {vehicle ? <span className="text-[0.8125rem] text-ink-600">{vehicle}</span> : null}
          </div>
        )
      },
    },
    {
      key: 'status', header: t('search.status'), className: DENSE,
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          {r.is_mileage_flagged ? <Badge dot variant="warning" className="whitespace-nowrap">{t('search.mileageFlagged')}</Badge> : null}
          {r.corrects_record_id ? <Badge dot variant="info">{t('search.correction')}</Badge> : null}
          {r.corrected_by_id ? <Badge dot>{t('search.corrected')}</Badge> : null}
        </div>
      ),
    },
    {
      key: 'odometer', header: t('search.odometer'), numeric: true, className: DENSE,
      render: (r) => <bdi dir="ltr">{formatOdometer(r.odometer_km)}</bdi>,
    },
    { key: 'category', header: t('search.category'), className: DENSE, render: (r) => CATEGORY_LABELS[r.category] },
    { key: 'staff', header: t('search.staffCol'), className: 'whitespace-nowrap max-xl:hidden', render: (r) => r.staff_name },
  ]
  return <Table<RecordSearchItem> caption={t('dash.orgCaption')} rows={rows} rowKey={(r) => r.id} columns={columns} />
}
