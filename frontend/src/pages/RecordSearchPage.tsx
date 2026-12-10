import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'

import { useAuth, type Membership } from '../auth/auth-context'
import { WorkCodeOption } from '../components/RecordFieldset'
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Icon,
  PageHeader,
  Pagination,
  Select,
  Spinner,
  Table,
  TextField,
  Toolbar,
  VinPlate,
  controlClass,
  type TableColumn,
} from '../components/ui'
import { cx } from '../components/ui/cx'
import { errorMessage, http } from '../lib/api'
import { downloadFile } from '../lib/download'
import { submittingOrganizations } from '../lib/records'
import {
  EMPTY_FILTERS,
  PAGE_SIZES,
  describeRange,
  exportApiPath,
  hasActiveFilters,
  nextSort,
  normalizeFilters,
  searchApiPath,
  searchFromParams,
  searchToParams,
  validateFilters,
  type ExportFormat,
  type RecordSearchItem,
  type RecordSearchResults,
  type SearchField,
  type SearchFilters,
  type SearchScope,
  type SearchState,
  type SortKey,
  type SortOrder,
} from '../lib/recordSearch'
import { CATEGORY_LABELS, describeVehicle, formatOdometer, formatTableDate, type RecordCategory } from '../lib/timeline'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import type { FieldErrors } from '../lib/validation'
import { useWorkCodes, workCodeLabel } from '../lib/workCodes'
import { formatNumber, ltr } from '../i18n/core'
import { useLanguage, useT } from '../i18n/context'
import { AwaitingApproval, OrganizationLine, OrganizationPicker, ResultsView } from './workshop/NewRecordPage'

// Which of the user's organisations to search, when they belong to more than one.
const ORGANIZATION_PARAM = 'org'
// An export of up to 5,000 records is built before the first byte arrives: allow more than the usual 15 s.
const EXPORT_TIMEOUT_MS = 60_000
// The results have many columns: a little less room around each cell lets them fit a laptop screen without scrolling.
const DENSE = '!px-3'
// Small buttons grow to a 40px touch target on phones.
const PHONE_TARGET = 'max-sm:h-10'

/** /workshop/records (scope "organization") and /admin/records (scope "admin"): advanced record search (AG-06)
 *  with CSV/JSON export of the whole search or of selected rows (AG-07). */
export function RecordSearchPage({ scope }: { scope: SearchScope }) {
  const admin = scope === 'admin'
  const t = useT()
  const title = admin ? t('search.titleAdmin') : t('search.title')
  useDocumentTitle(title)
  const { user } = useAuth()
  const organizations = user && !admin ? submittingOrganizations(user) : []

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader title={title} description={admin ? t('search.introAdmin') : t('search.intro')}
        meta={organizations.length === 1 ? <OrganizationLine name={organizations[0].organization_name} /> : undefined} />
      {admin ? (
        <RecordSearch scope="admin" organizations={[]} />
      ) : organizations.length > 0 ? (
        <RecordSearch scope="organization" organizations={organizations} />
      ) : (
        <AwaitingApproval />
      )}
    </section>
  )
}

type LoadResult = { key: string; data: RecordSearchResults } | { key: string; error: string }

function RecordSearch({ scope, organizations }: { scope: SearchScope; organizations: Membership[] }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const t = useT()
  const search = searchFromParams(searchParams, scope)
  const requested = searchParams.get(ORGANIZATION_PARAM)
  const organizationId =
    organizations.find((m) => m.organization_id === requested)?.organization_id ?? organizations[0]?.organization_id
  // The applied filters as a value that only changes with the filters: the form (memo) then skips the re-render
  // that a new page or sort causes, which keeps paging, Back and Forward quick.
  const filtersKey = JSON.stringify(search.filters)
  const applied = useMemo(() => JSON.parse(filtersKey) as SearchFilters, [filtersKey])
  const urlErrors = useMemo(() => validateFilters(applied), [applied])
  const blocked = Object.keys(urlErrors).length > 0
  const path = blocked ? undefined : searchApiPath(scope, search, organizationId)

  // Searching again with the same filters re-runs the query (e.g. to see records added since).
  const [reload, setReload] = useState(0)
  const [result, setResult] = useState<LoadResult>()
  const requestKey = path ? `${reload}:${path}` : undefined

  useEffect(() => {
    if (!path) return
    const key = `${reload}:${path}`
    const controller = new AbortController()
    http
      .get<RecordSearchResults>(path, { signal: controller.signal })
      .then((data) => setResult({ key, data }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ key, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [path, reload])

  const current = result?.key === requestKey ? result : undefined
  const loading = !!requestKey && !current

  // Selected rows and export errors belong to one result set: a new search, sort or page starts empty, and so
  // does coming back to an earlier one, whose rows may have changed since.
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [exporting, setExporting] = useState<string>()
  // Keyed, so an export that fails after the user moved on is not reported on the new results.
  const [exportError, setExportError] = useState<{ key: string; message: string }>()
  const [resultKey, setResultKey] = useState(requestKey)
  if (resultKey !== requestKey) {
    setResultKey(requestKey)
    setSelectedIds([])
    setExportError(undefined)
  }

  async function exportRecords(format: ExportFormat, ids: string[] = []) {
    const key = requestKey ?? ''
    setExporting(`${ids.length > 0 ? 'selected' : 'all'}:${format}`)
    setExportError(undefined)
    try {
      await downloadFile(exportApiPath(scope, search, format, organizationId, ids), {
        fallbackName: `sijil-records.${format}`,
        timeoutMs: EXPORT_TIMEOUT_MS,
      })
    } catch (error) {
      setExportError({ key, message: errorMessage(error) })
    } finally {
      setExporting(undefined)
    }
  }

  function paramsFor(next: Partial<SearchState>, organization = organizationId): URLSearchParams {
    const params = searchToParams({ ...search, ...next }, scope)
    if (organization && organizations.length > 1 && organization !== organizations[0].organization_id) {
      params.set(ORGANIZATION_PARAM, organization)
    }
    return params
  }

  function go(next: Partial<SearchState>, organization = organizationId) {
    const params = paramsFor(next, organization)
    // Compare the request, not the address: an address that spells out defaults (?page=1) is tidied
    // but asks for the same search, which still has to run again.
    if (searchApiPath(scope, searchFromParams(params, scope), organization) === path) setReload((value) => value + 1)
    if (params.toString() !== searchParams.toString()) setSearchParams(params)
  }

  // The form's callbacks keep one identity and call the latest go(), so they do not defeat the memo.
  const latestGo = useRef(go)
  useLayoutEffect(() => {
    latestGo.current = go
  })
  const onSearch = useCallback((filters: SearchFilters) => latestGo.current({ filters, page: 1 }), [])
  const clear = useCallback(() => latestGo.current({ filters: EMPTY_FILTERS, page: 1 }), [])

  // A shared link or a shrinking result set can point past the last page: show the last page instead.
  if (current && 'data' in current) {
    const { items, total, page_size: pageSize } = current.data
    const lastPage = Math.max(1, Math.ceil(total / pageSize))
    if (items.length === 0 && total > 0 && search.page > lastPage) {
      return <Navigate replace to={{ search: `?${paramsFor({ page: lastPage })}` }} />
    }
  }

  const shown = current ?? result // keep the previous rows on screen while the next page loads
  let results: ReactNode
  if (blocked) {
    results = (
      <p className="flex items-start gap-2 rounded-card border border-ink-200 bg-white px-4 py-3 text-sm text-ink-600">
        <Icon name="info" size={18} className="mt-px shrink-0 text-ink-500" />
        {t('search.blocked')}
      </p>
    )
  } else if (!shown || (loading && ('error' in shown || shown.data.total === 0))) {
    results = <div className="flex justify-center py-10 text-ink-600"><Spinner size="lg" label={t('search.loading')} /></div>
  } else if ('error' in shown) {
    results = <Alert variant="danger" title={t('search.failed')}>{shown.error}</Alert>
  } else if (shown.data.total === 0) {
    results = (
      <div className="rounded-card border border-ink-200 bg-white">
        {hasActiveFilters(search.filters, scope) ? (
          <EmptyState
            headingLevel={2}
            icon="filter"
            title={t('search.noMatch')}
            description={t('search.noMatchBody')}
            action={<Button variant="secondary" onClick={clear}>{t('search.clearFilters')}</Button>}
          />
        ) : (
          <EmptyState
            headingLevel={2}
            icon="records"
            title={t('search.none')}
            description={scope === 'admin' ? t('search.noneAdmin') : t('search.noneOrg')}
          />
        )}
      </div>
    )
  } else {
    const exportBusy = exporting !== undefined
    results = (
      <ResultsTable
        scope={scope}
        search={search}
        data={shown.data}
        loading={loading}
        selected={selectedIds}
        onSelect={setSelectedIds}
        actions={
          <ExportBar
            selected={selectedIds.length}
            exporting={exporting}
            disabled={exportBusy || loading}
            error={exportError && exportError.key === requestKey ? exportError.message : undefined}
            onDismissError={() => setExportError(undefined)}
            onExport={(format) => void exportRecords(format)}
            onExportSelected={(format) => void exportRecords(format, selectedIds)}
            onClearSelection={() => setSelectedIds([])}
          />
        }
        onSort={(key) => go({ ...nextSort(search, key), page: 1 })}
        onOrder={(order) => go({ order, page: 1 })}
        onPage={(page) => go({ page })}
        onPageSize={(pageSize) => go({ pageSize, page: 1 })}
      />
    )
  }

  return (
    <>
      {scope === 'organization' ? (
        <OrganizationPicker organizations={organizations} value={organizationId ?? ''} className="sm:max-w-xs"
          onChange={(id) => id && go({ page: 1 }, id)} />
      ) : null}
      <SearchForm scope={scope} applied={applied} appliedErrors={urlErrors} onSearch={onSearch} onClear={clear} />
      {results}
    </>
  )
}

/** How many of the filters behind "More filters" are set: a closed panel still says that it narrows the search. */
function advancedCount(filters: SearchFilters, scope: SearchScope): number {
  const text = [filters.category, filters.corrected, filters.staff, filters.dateFrom, filters.dateTo, filters.odometerMin,
    filters.odometerMax, filters.yearFrom, filters.yearTo, scope === 'admin' ? filters.organization : '']
  return text.filter((value) => value.trim() !== '').length
    + (filters.recordType !== 'all' ? 1 : 0)
    + (filters.workCodes.length > 0 ? 1 : 0)
}

/** Every filter field but the VIN lives behind "More filters". */
function hasAdvancedError(errors: FieldErrors<SearchField>): boolean {
  return Object.keys(errors).some((field) => field !== 'vin')
}

// Memo: paging and sorting leave the filters as they are, so the many fields and work codes need not render again.
const SearchForm = memo(function SearchForm({ scope, applied, appliedErrors, onSearch, onClear }: {
  scope: SearchScope
  applied: SearchFilters
  appliedErrors: FieldErrors<SearchField>
  onSearch: (filters: SearchFilters) => void
  onClear: () => void
}) {
  const { codes, error: codesError } = useWorkCodes()
  const t = useT()
  const { language } = useLanguage()
  const panelId = useId()
  const ANY_YES_NO = [{ value: 'true', label: t('search.yes') }, { value: 'false', label: t('search.no') }]
  const [draft, setDraft] = useState(applied)
  // undefined until the user submits: until then show the errors of the search in the address.
  const [errors, setErrors] = useState<FieldErrors<SearchField>>()
  const shownErrors = errors ?? appliedErrors
  // The everyday filters stay in view; the rest open on demand, and open by themselves when a search (a shared
  // link, Back) uses them or one of them needs fixing.
  const [expanded, setExpanded] = useState(() => advancedCount(applied, scope) > 0 || hasAdvancedError(appliedErrors))

  // Back/forward and Clear change the address: show its filters in the form again.
  const appliedKey = JSON.stringify(applied)
  const [syncedKey, setSyncedKey] = useState(appliedKey)
  if (syncedKey !== appliedKey) {
    setSyncedKey(appliedKey)
    setDraft(applied)
    setErrors(undefined)
    if (advancedCount(applied, scope) > 0) setExpanded(true)
  }

  const update = (patch: Partial<SearchFilters>) => setDraft((value) => ({ ...value, ...patch }))
  const text = (key: 'vin' | 'make' | 'model' | 'staff' | 'organization' | 'yearFrom' | 'yearTo' | 'dateFrom' | 'dateTo' | 'odometerMin' | 'odometerMax') => ({
    value: draft[key],
    onChange: (event: ChangeEvent<HTMLInputElement>) => update({ [key]: event.target.value }),
  })

  function toggleCode(code: string, checked: boolean) {
    setDraft((value) => ({
      ...value,
      workCodes: checked ? [...value.workCodes, code] : value.workCodes.filter((item) => item !== code),
    }))
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    const filters = normalizeFilters(draft)
    const found = validateFilters(filters)
    if (Object.keys(found).length > 0) {
      setErrors(found)
      if (hasAdvancedError(found)) setExpanded(true)
      return
    }
    setErrors(undefined)
    setDraft(filters)
    onSearch(filters)
  }

  function onClearClick() {
    setDraft(EMPTY_FILTERS)
    setErrors(undefined)
    onClear()
  }

  const active = advancedCount(draft, scope)
  // Four columns only from xl: beside the sidebar a 1024px screen leaves about 700px, where four columns would
  // wrap the labels and set the inputs of one row at different heights.
  const row = 'grid gap-4 sm:grid-cols-2 xl:grid-cols-4'

  return (
    <Toolbar role="search" aria-label={t('search.form')} noValidate onSubmit={onSubmit}
      className="lg:[&>div:first-child]:grid-cols-2 xl:[&>div:first-child]:grid-cols-4"
      actions={
        <>
          <Button variant="secondary" onClick={onClearClick}>{t('search.clear')}</Button>
          <Button type="submit" icon="search">{t('search.search')}</Button>
        </>
      }>
      <TextField label={t('search.vin')} hint={t('search.vinHint')} dir="ltr" autoComplete="off"
        spellCheck={false} maxLength={40} error={shownErrors.vin} {...text('vin')} />
      <TextField label={t('search.make')} maxLength={64} autoComplete="off" {...text('make')} />
      <TextField label={t('search.model')} maxLength={64} autoComplete="off" {...text('model')} />
      <Select label={t('search.flag')} placeholder={t('search.any')} value={draft.flagged}
        options={[{ value: 'true', label: t('search.flagged') }, { value: 'false', label: t('search.notFlagged') }]}
        onChange={(event) => update({ flagged: event.target.value as SearchFilters['flagged'] })} />

      <div className="col-span-full">
        <button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded((open) => !open)}
          className="-ms-2 inline-flex h-10 items-center gap-2 rounded-control px-2 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 hover:text-brand-800">
          <Icon name="filter" size={16} />
          {t('search.moreFilters')}
          {active > 0 ? <Badge variant="brand">{t('search.activeFilters', { count: active })}</Badge> : null}
          <Icon name="chevronDown" size={16} className={cx('transition-transform duration-150', expanded && 'rotate-180')} />
        </button>

        <div id={panelId} hidden={!expanded} className="mt-3 flex flex-col gap-5 border-t border-ink-100 pt-5">
          <div className={row}>
            <Select label={t('search.category')} placeholder={t('search.allCategories')} value={draft.category}
              options={(Object.keys(CATEGORY_LABELS) as RecordCategory[]).map((value) => ({ value, label: CATEGORY_LABELS[value] }))}
              onChange={(event) => update({ category: event.target.value as SearchFilters['category'] })} />
            <Select label={t('search.recordType')} value={draft.recordType}
              options={[
                { value: 'all', label: t('search.allRecords') },
                { value: 'original', label: t('search.originals') },
                { value: 'correction', label: t('search.corrections') },
              ]}
              onChange={(event) => update({ recordType: event.target.value as SearchFilters['recordType'] })} />
            <Select label={t('search.correctedLater')} placeholder={t('search.any')} value={draft.corrected} options={ANY_YES_NO}
              onChange={(event) => update({ corrected: event.target.value as SearchFilters['corrected'] })} />
            <TextField label={t('search.staff')} maxLength={120} autoComplete="off" {...text('staff')} />
          </div>
          <div className={row}>
            {/* The browser draws a date field in its own language (mm/dd/yyyy in an English browser): the hint
                says what the letters mean in the page's language. */}
            <TextField label={t('search.dateFrom')} type="date" hint={t('search.dateHint')} max={draft.dateTo || undefined}
              {...text('dateFrom')} />
            <TextField label={t('search.dateTo')} type="date" hint={t('search.dateHint')} min={draft.dateFrom || undefined}
              error={shownErrors.dateTo} {...text('dateTo')} />
            <TextField label={t('search.kmMin')} inputMode="numeric" dir="ltr" autoComplete="off" maxLength={9}
              error={shownErrors.odometerMin} {...text('odometerMin')} />
            <TextField label={t('search.kmMax')} inputMode="numeric" dir="ltr" autoComplete="off" maxLength={9}
              error={shownErrors.odometerMax} {...text('odometerMax')} />
          </div>
          <div className={row}>
            <TextField label={t('search.yearFrom')} inputMode="numeric" dir="ltr" autoComplete="off" maxLength={4}
              error={shownErrors.yearFrom} {...text('yearFrom')} />
            <TextField label={t('search.yearTo')} inputMode="numeric" dir="ltr" autoComplete="off" maxLength={4}
              error={shownErrors.yearTo} {...text('yearTo')} />
            {scope === 'admin' ? (
              <TextField label={t('search.organisation')} maxLength={200} autoComplete="off" className="sm:col-span-2"
                {...text('organization')} />
            ) : null}
          </div>

          <fieldset>
            <legend className="text-sm font-semibold text-ink-800">{t('search.workDone')}</legend>
            <p className="mb-3 mt-0.5 text-sm text-ink-600">{t('search.workHint')}</p>
            {codes ? (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {codes.map((code) => (
                  <WorkCodeOption key={code.code} label={workCodeLabel(code, language) ?? code.code} checked={draft.workCodes.includes(code.code)}
                    onChange={(checked) => toggleCode(code.code, checked)} />
                ))}
              </div>
            ) : codesError ? (
              <Alert variant="danger">{codesError}</Alert>
            ) : (
              <Spinner label={t('search.loadingCodes')} className="text-ink-600" />
            )}
          </fieldset>
        </div>
      </div>
    </Toolbar>
  )
})

function ResultsTable({ scope, search, data, loading, selected, onSelect, actions, onSort, onOrder, onPage, onPageSize }: {
  scope: SearchScope
  search: SearchState
  data: RecordSearchResults
  loading: boolean
  /** Ids of the selected rows on this page. */
  selected: string[]
  onSelect: (ids: string[]) => void
  actions: ReactNode
  onSort: (key: SortKey) => void
  onOrder: (order: SortOrder) => void
  onPage: (page: number) => void
  onPageSize: (pageSize: number) => void
}) {
  const { label } = useWorkCodes()
  const t = useT()
  const perPageId = useId()
  const pageIds = data.items.map((r) => r.id)
  const selectedOnPage = pageIds.filter((id) => selected.includes(id)).length
  const toggle = (id: string, checked: boolean) =>
    onSelect(checked ? [...selected, id] : selected.filter((item) => item !== id))
  const allChecked = pageIds.length > 0 && selectedOnPage === pageIds.length
  const someChecked = selectedOnPage > 0 && selectedOnPage < pageIds.length
  const rowLabel = (r: RecordSearchItem) =>
    t('search.selectOne', { vin: ltr(r.vin), date: formatTableDate(r.service_date), km: ltr(formatOdometer(r.odometer_km)) })
  // Make, model and year are Latin in most records: isolated, "2019 Nissan Patrol" keeps its order in Arabic.
  const vehicle = (r: RecordSearchItem) => {
    const text = describeVehicle(r)
    return text ? <bdi dir="auto">{text}</bdi> : '—'
  }
  const who = (r: RecordSearchItem) => (scope === 'admin' ? (
    <>
      <bdi dir="auto">{r.organization_name}</bdi>
      {r.organization_id ? null : <span className="text-ink-500">{t('search.deleted')}</span>}
    </>
  ) : <bdi dir="auto">{r.staff_name}</bdi>)
  const badges = (r: RecordSearchItem) => (
    <>
      {r.is_mileage_flagged ? <Badge variant="warning" dot className="whitespace-nowrap">{t('search.mileageFlagged')}</Badge> : null}
      {r.corrects_record_id ? <Badge variant="info" dot>{t('search.correction')}</Badge> : null}
      {r.corrected_by_id ? <Badge dot>{t('search.corrected')}</Badge> : null}
    </>
  )
  const plate = (r: RecordSearchItem) => (
    // The plate is the link: it leads to the vehicle's history. Its name is the VIN alone.
    // The ::after layer makes the link a 40px-tall target on phones without moving the plate or its focus ring.
    <Link to={`/vehicles/${r.vin}`} dir="ltr" className="group relative inline-flex rounded-plate after:absolute after:inset-x-0 after:-inset-y-2.5">
      <VinPlate vin={r.vin} size="sm" className="transition-colors group-hover:border-sand-700 group-hover:bg-sand-100" />
    </Link>
  )
  const sortLabels: Record<SortKey, string> = {
    service_date: t('search.serviceDate'),
    vin: t('search.vinShort'),
    make: t('search.vehicle'),
    odometer_km: t('search.odometer'),
    organization_name: t('search.orgCol'),
    created_at: t('search.recorded'),
  }
  const sortKeys: SortKey[] = ['service_date', 'vin', 'make', 'odometer_km', ...(scope === 'admin' ? ['organization_name' as const] : []), 'created_at']

  function sortable(key: SortKey, text: string): Pick<TableColumn<RecordSearchItem>, 'header' | 'sort'> {
    const active = search.sort === key
    return {
      header: (
        <button type="button" onClick={() => onSort(key)}
          className={cx('-mx-1.5 -my-2.5 inline-flex items-center gap-1.5 whitespace-nowrap rounded-control px-1.5 py-2.5 hover:text-ink-900',
            active && 'text-ink-900')}>
          {text}
          <SortIndicator order={active ? search.order : undefined} />
        </button>
      ),
      sort: active ? (search.order === 'asc' ? 'ascending' : 'descending') : undefined,
    }
  }

  const columns: TableColumn<RecordSearchItem>[] = [
    {
      key: 'select', className: cx(DENSE, 'w-px'),
      header: (
        <SelectBox label={t('search.selectAll')} disabled={loading} checked={allChecked} indeterminate={someChecked}
          onChange={(checked) => onSelect(checked ? pageIds : [])} />
      ),
      render: (r) => (
        <SelectBox label={rowLabel(r)} disabled={loading} checked={selected.includes(r.id)} onChange={(checked) => toggle(r.id, checked)} />
      ),
    },
    {
      key: 'service_date', ...sortable('service_date', sortLabels.service_date), className: DENSE,
      render: (r) => <time dateTime={r.service_date} className="whitespace-nowrap font-medium text-ink-900">{formatTableDate(r.service_date)}</time>,
    },
    { key: 'vin', ...sortable('vin', sortLabels.vin), className: DENSE, render: plate },
    { key: 'vehicle', ...sortable('make', sortLabels.make), className: cx(DENSE, 'min-w-28'), render: vehicle },
    {
      key: 'work', header: t('search.workDone'), className: cx(DENSE, 'min-w-36'),
      render: (r) => (
        <>
          <span className="block text-ink-900">{r.work_codes.map(label).join(t('list.separator'))}</span>
          <span className="block text-xs text-ink-600">{CATEGORY_LABELS[r.category]}</span>
        </>
      ),
    },
    {
      key: 'odometer', ...sortable('odometer_km', sortLabels.odometer_km), numeric: true, className: DENSE,
      render: (r) => <bdi dir="ltr" className="font-medium text-ink-900">{formatOdometer(r.odometer_km)}</bdi>,
    },
    scope === 'admin'
      ? { key: 'organization', ...sortable('organization_name', sortLabels.organization_name), className: cx(DENSE, 'min-w-32'), render: who }
      : { key: 'staff', header: t('search.staffCol'), className: cx(DENSE, 'whitespace-nowrap'), render: who },
    {
      key: 'created_at', ...sortable('created_at', sortLabels.created_at), className: DENSE,
      render: (r) => <time dateTime={r.created_at} className="whitespace-nowrap text-ink-600">{formatTableDate(r.created_at)}</time>,
    },
    {
      key: 'status', header: t('search.status'), className: DENSE,
      render: (r) => <div className="flex flex-col items-start gap-1">{badges(r)}</div>,
    },
  ]

  // Below xl: one card per record, and the sort the column headings offer as two selects.
  const list = () => (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 rounded-card border border-ink-200 bg-white p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
        <SelectBox label={t('search.selectAll')} disabled={loading} checked={allChecked} indeterminate={someChecked}
          onChange={(checked) => onSelect(checked ? pageIds : [])}>
          {t('search.selectAll')}
        </SelectBox>
        <div className="grid grid-cols-2 gap-3 sm:contents">
          <Select label={t('search.sortBy')} value={search.sort}
            options={sortKeys.map((key) => ({ value: key, label: sortLabels[key] }))}
            onChange={(event) => onSort(event.target.value as SortKey)} />
          <Select label={t('search.sortOrder')} value={search.order}
            options={[{ value: 'asc', label: t('search.ascending') }, { value: 'desc', label: t('search.descending') }]}
            onChange={(event) => onOrder(event.target.value as SortOrder)} />
        </div>
      </div>
      <ul aria-label={t('search.caption')} className="grid gap-3 lg:grid-cols-2">
        {data.items.map((r) => {
          const flags = r.is_mileage_flagged || r.corrects_record_id || r.corrected_by_id
          return (
            <li key={r.id} className="flex items-start gap-3 rounded-card border border-ink-200 bg-white p-4">
              <div className="shrink-0 pt-1">
                <SelectBox label={rowLabel(r)} disabled={loading} checked={selected.includes(r.id)} onChange={(checked) => toggle(r.id, checked)} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                  {plate(r)}
                  <time dateTime={r.service_date} className="text-sm font-semibold text-ink-900">{formatTableDate(r.service_date)}</time>
                </div>
                {/* A vehicle the registry knows only by its VIN has no line here, rather than a lone dash. */}
                {describeVehicle(r) ? <p className="mt-2 font-semibold text-ink-900">{vehicle(r)}</p> : null}
                <p className="mt-2 text-sm text-ink-800">{r.work_codes.map(label).join(t('list.separator'))}</p>
                <p className="text-xs text-ink-600">{CATEGORY_LABELS[r.category]}</p>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3 lg:grid-cols-2">
                  <div>
                    <dt className="text-xs text-ink-600">{sortLabels.odometer_km}</dt>
                    <dd className="font-medium text-ink-900 tabular-nums"><bdi dir="ltr">{formatOdometer(r.odometer_km)}</bdi></dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-600">{sortLabels.created_at}</dt>
                    <dd className="text-ink-800 tabular-nums"><time dateTime={r.created_at}>{formatTableDate(r.created_at)}</time></dd>
                  </div>
                  <div className="col-span-2 sm:col-span-1 lg:col-span-2">
                    <dt className="text-xs text-ink-600">{scope === 'admin' ? t('search.orgCol') : t('search.staffCol')}</dt>
                    <dd className="text-ink-800">{who(r)}</dd>
                  </div>
                </dl>
                {flags ? <div className="mt-3 flex flex-wrap gap-1.5">{badges(r)}</div> : null}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink-800 tabular-nums">
          {describeRange(data.page, data.page_size, data.total, data.items.length)}
          {loading ? <Spinner size="sm" label={t('search.loading')} className="font-normal text-ink-600" /> : null}
        </p>
        {actions}
      </div>
      <div aria-busy={loading || undefined} className={cx('transition-opacity', loading && 'opacity-60')}>
        <ResultsView list={list} compactBelow="xl"
          table={() => <Table<RecordSearchItem> caption={t('search.caption')} rows={data.items} rowKey={(r) => r.id} columns={columns} />} />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex shrink-0 items-center gap-2 text-sm text-ink-600">
          <label htmlFor={perPageId}>{t('search.perPage')}</label>
          <div className="relative">
            <select id={perPageId} value={String(search.pageSize)} onChange={(event) => onPageSize(Number(event.target.value))}
              className={controlClass(false, 'h-8 w-20 cursor-pointer appearance-none !py-0 pe-8 text-sm tabular-nums max-sm:h-10')}>
              {PAGE_SIZES.map((size) => <option key={size} value={String(size)}>{formatNumber(size)}</option>)}
            </select>
            <Icon name="chevronDown" size={14} className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-ink-600" />
          </div>
        </div>
        {/* Previous and Next grow to a 40px touch target on phones. */}
        <div className="min-w-0 flex-1 max-sm:[&_button]:h-10">
          <Pagination total={data.total} pageSize={data.page_size} page={data.page} onPageChange={onPage} />
        </div>
      </div>
    </div>
  )
}

/** Up and down chevrons after a sortable heading: both muted when the column is not the sort, the current direction
 *  in brand when it is. Decorative: the heading's aria-sort says the same. */
function SortIndicator({ order }: { order?: 'asc' | 'desc' }) {
  const tone = (direction: 'asc' | 'desc') => (order === direction ? 'text-brand-700' : order ? 'text-ink-300' : 'text-ink-400')
  return (
    <span aria-hidden="true" className="inline-flex flex-col">
      <Icon name="chevronUp" size={12} className={cx('-mb-[3px]', tone('asc'))} strokeWidth={2.5} />
      <Icon name="chevronDown" size={12} className={cx('-mt-[3px]', tone('desc'))} strokeWidth={2.5} />
    </span>
  )
}

/** A record checkbox. In a table cell or a card the box stands alone, so `label` is for screen readers only; with
 *  children (the "select all" of the card list) the children are its visible label instead. */
function SelectBox({ label, checked, indeterminate = false, disabled, onChange, children }: {
  label: string
  checked: boolean
  /** Some but not all rows selected (the header box). */
  indeterminate?: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  children?: ReactNode
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate
  }, [indeterminate])
  const box = (
    <input ref={ref} type="checkbox" aria-label={children ? undefined : label} checked={checked} disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
      className="size-4 shrink-0 cursor-pointer rounded border-ink-400 accent-brand-700 disabled:cursor-not-allowed" />
  )
  if (children) {
    return (
      <label className="flex min-h-10 cursor-pointer items-center gap-3 px-1 text-sm font-semibold text-ink-800 has-disabled:cursor-not-allowed">
        {box}
        {children}
      </label>
    )
  }
  // The label around the box is a 40px target that the cell's padding absorbs, so the rows keep their height.
  return (
    <label className="-m-3 inline-flex size-10 cursor-pointer items-center justify-center align-middle has-disabled:cursor-not-allowed">
      {box}
    </label>
  )
}

/** Export the whole search (every page) or the selected rows of this page, as CSV or JSON (AG-07). */
function ExportBar({ selected, exporting, disabled, error, onDismissError, onExport, onExportSelected, onClearSelection }: {
  selected: number
  /** "all:csv", "selected:json"… while a download runs. */
  exporting?: string
  disabled: boolean
  error?: string
  onDismissError: () => void
  onExport: (format: ExportFormat) => void
  onExportSelected: (format: ExportFormat) => void
  onClearSelection: () => void
}) {
  const selectedLabel = useId()
  const noteId = useId()
  const t = useT()
  const exportCsv = useRef<HTMLButtonElement>(null)
  function clearSelection() {
    onClearSelection()
    exportCsv.current?.focus() // the focused Clear selection button is about to go
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p id={noteId} className="text-sm text-ink-600">{t('search.exportNote')}</p>
        <div role="group" aria-label={t('search.exportGroup')} aria-describedby={noteId} className="flex flex-wrap gap-2">
          <Button ref={exportCsv} variant="secondary" size="sm" icon="download" loading={exporting === 'all:csv'}
            disabled={disabled} onClick={() => onExport('csv')} className={PHONE_TARGET}>{t('search.exportCsv')}</Button>
          <Button variant="secondary" size="sm" icon="download" loading={exporting === 'all:json'} disabled={disabled}
            onClick={() => onExport('json')} className={PHONE_TARGET}>{t('search.exportJson')}</Button>
        </div>
      </div>
      {/* Full width, so they wrap under the count line and the export buttons, right above the table. */}
      {selected > 0 ? (
        <div role="group" aria-labelledby={selectedLabel}
          className="flex w-full flex-wrap items-center gap-2 rounded-control border border-brand-200 bg-brand-50 px-3 py-2">
          <span id={selectedLabel} className="me-1 flex items-center gap-2 text-sm font-semibold text-brand-800">
            <Icon name="check" size={16} />
            {t('search.exportSelected', { count: selected })}
          </span>
          <Button variant="secondary" size="sm" loading={exporting === 'selected:csv'} disabled={disabled}
            onClick={() => onExportSelected('csv')} className={PHONE_TARGET}>CSV</Button>
          <Button variant="secondary" size="sm" loading={exporting === 'selected:json'} disabled={disabled}
            onClick={() => onExportSelected('json')} className={PHONE_TARGET}>JSON</Button>
          <Button variant="ghost" size="sm" disabled={disabled} onClick={clearSelection} className={cx('ms-auto', PHONE_TARGET)}>{t('search.clearSelection')}</Button>
        </div>
      ) : null}
      {error ? (
        <Alert variant="danger" title={t('search.exportFailed')} onDismiss={onDismissError} className="w-full">{error}</Alert>
      ) : null}
    </>
  )
}
