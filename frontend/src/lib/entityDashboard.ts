// Entity dashboard (HA-06): types for backend/app/schemas/entity_dashboard.py and the records-list filters.
// The records list is the AG-06 search (`/organizations/{id}/records/search`); its query parameters are used in the
// page URL as well, so refresh and shared links keep the filters. The backend stays authoritative.

import type { MemberRole, Membership, User } from '../auth/auth-context'
import type { OrganizationKind, OrganizationStatus } from './organizations'
import type { RecordCategory } from './timeline'

export type ViewerRole = MemberRole | 'platform_admin'

export interface SubmissionCounts {
  /** Every row: originals + corrections. */
  records: number
  originals: number
  corrections: number
  mileage_flags: number
  last_submitted_at: string | null
}

export interface OrganizationTotals extends SubmissionCounts {
  vehicles: number
  submitted_last_30_days: number
  active_members: number
}

export interface EntityDashboard {
  organization: { id: string; name: string; kind: OrganizationKind; emirate: string | null; status: OrganizationStatus }
  viewer_role: ViewerRole
  totals: OrganizationTotals
  /** The viewer's own submissions; null for platform admins. */
  mine: SubmissionCounts | null
}

export interface StaffActivity extends SubmissionCounts {
  /** null once the account is deleted: full_name is then the name the records were submitted with. */
  staff_id: string | null
  full_name: string
  /** null: no longer a member of the organisation. */
  role: MemberRole | null
  member_status: 'active' | 'inactive' | null
}

/** '' means any. */
export interface DashboardFilters {
  staffId: string
  /** Staff name, for submissions by a deleted account (they have no id any more). */
  staff: string
  recordType: '' | 'original' | 'correction'
  flagged: '' | 'true' | 'false'
  category: RecordCategory | ''
  dateFrom: string
  dateTo: string
  page: number
}

export const EMPTY_DASHBOARD_FILTERS: DashboardFilters = {
  staffId: '', staff: '', recordType: '', flagged: '', category: '', dateFrom: '', dateTo: '', page: 1,
}

export const DASHBOARD_PAGE_SIZE = 20
const MAX_PAGE = 100_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Organisations whose dashboard the user can open: every active membership (a pending organisation shows its status). */
export function dashboardOrganizations(user: User): Membership[] {
  return user.memberships.filter((m) => m.status === 'active')
}

/** Where /dashboard goes: the first approved organisation, else the first one at all. */
export function defaultDashboard(user: User): string | undefined {
  const organizations = dashboardOrganizations(user)
  const chosen = organizations.find((m) => m.organization_status === 'approved') ?? organizations[0]
  return chosen ? `/organizations/${chosen.organization_id}/dashboard` : undefined
}

/** Read the filters from the page URL; values the page could never have written fall back to "any". */
export function dashboardFiltersFromParams(params: URLSearchParams): DashboardFilters {
  const staffId = params.get('staff_id') ?? ''
  const recordType = params.get('record_type')
  const flagged = params.get('flagged')
  const category = params.get('category')
  const date = (key: string) => {
    const value = params.get(key) ?? ''
    return ISO_DATE.test(value) ? value : ''
  }
  const page = Number(params.get('page'))
  return {
    staffId: UUID.test(staffId) ? staffId : '',
    staff: (params.get('staff') ?? '').trim().slice(0, 120),
    recordType: recordType === 'original' || recordType === 'correction' ? recordType : '',
    flagged: flagged === 'true' || flagged === 'false' ? flagged : '',
    category: category === 'maintenance' || category === 'repair' ? category : '',
    dateFrom: date('date_from'),
    dateTo: date('date_to'),
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1,
  }
}

/** The page URL's query: only the filters that are set. */
export function dashboardFiltersToParams(filters: DashboardFilters): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.staffId) params.set('staff_id', filters.staffId)
  else if (filters.staff) params.set('staff', filters.staff)
  if (filters.recordType) params.set('record_type', filters.recordType)
  if (filters.flagged) params.set('flagged', filters.flagged)
  if (filters.category) params.set('category', filters.category)
  if (filters.dateFrom) params.set('date_from', filters.dateFrom)
  if (filters.dateTo) params.set('date_to', filters.dateTo)
  if (filters.page > 1) params.set('page', String(filters.page))
  return params
}

/** The records-list request: newest service date first, one page. */
export function dashboardRecordsPath(organizationId: string, filters: DashboardFilters): string {
  const params = dashboardFiltersToParams({ ...filters, page: 1 })
  params.set('sort', 'service_date')
  params.set('order', 'desc')
  params.set('page', String(filters.page))
  params.set('page_size', String(DASHBOARD_PAGE_SIZE))
  return `/organizations/${organizationId}/records/search?${params}`
}

export function hasDashboardFilters(filters: DashboardFilters): boolean {
  return dashboardFiltersToParams({ ...filters, page: 1 }).toString() !== ''
}

/** A date range the API would refuse (422): checked first so the user sees why. */
export function dateRangeError(filters: Pick<DashboardFilters, 'dateFrom' | 'dateTo'>): string | undefined {
  return filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo
    ? "Choose a date on or after the 'from' date."
    : undefined
}

/** The staff-activity row a filter points at, so the list can say whose records it shows. */
export function isSelectedStaff(row: StaffActivity, filters: Pick<DashboardFilters, 'staffId' | 'staff'>): boolean {
  return row.staff_id ? row.staff_id === filters.staffId : !filters.staffId && row.full_name === filters.staff
}

/** Filters that show one person's records: by id, or by name for a deleted account. */
export function staffFilter(row: Pick<StaffActivity, 'staff_id' | 'full_name'>): Pick<DashboardFilters, 'staffId' | 'staff'> {
  return row.staff_id ? { staffId: row.staff_id, staff: '' } : { staffId: '', staff: row.full_name }
}

const count = new Intl.NumberFormat('en-GB')

export function formatCount(value: number): string {
  return count.format(value)
}
