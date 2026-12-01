import { describe, expect, it } from 'vitest'

import type { Membership, User } from '../auth/auth-context'
import {
  EMPTY_DASHBOARD_FILTERS,
  dashboardFiltersFromParams,
  dashboardFiltersToParams,
  dashboardRecordsPath,
  dateRangeError,
  defaultDashboard,
  hasDashboardFilters,
  isSelectedStaff,
  staffFilter,
  type StaffActivity,
} from './entityDashboard'

const ARJUN_ID = '0b6f8a52-3c1d-4e8f-9a7b-1c2d3e4f5a6b'

function membership(overrides: Partial<Membership>): Membership {
  return {
    id: 'm', organization_id: 'org-falcon', organization_name: 'Falcon Bay Auto Care', organization_status: 'approved',
    role: 'entity_staff', status: 'active', ...overrides,
  }
}

function user(memberships: Membership[]): User {
  return {
    id: 'u', email: 'arjun@sijil.demo', full_name: 'Arjun Nair', role: 'consumer', effective_role: 'entity_staff',
    must_change_password: false, created_at: '2026-10-12T08:00:00Z', memberships,
  }
}

function activity(overrides: Partial<StaffActivity>): StaffActivity {
  return {
    staff_id: ARJUN_ID, full_name: 'Arjun Nair', role: 'entity_staff', member_status: 'active', records: 3, originals: 2,
    corrections: 1, mileage_flags: 1, last_submitted_at: '2026-11-20T08:00:00Z', ...overrides,
  }
}

describe('defaultDashboard', () => {
  it('opens the first approved organisation, else the first active one', () => {
    const pending = membership({ organization_id: 'org-sand', organization_status: 'pending' })
    expect(defaultDashboard(user([pending, membership({})]))).toBe('/organizations/org-falcon/dashboard')
    expect(defaultDashboard(user([pending]))).toBe('/organizations/org-sand/dashboard')
    expect(defaultDashboard(user([membership({ status: 'inactive' })]))).toBeUndefined()
  })
})

describe('dashboard filters in the URL', () => {
  it('round-trips the filters it writes', () => {
    const filters = {
      ...EMPTY_DASHBOARD_FILTERS, staffId: ARJUN_ID, recordType: 'correction' as const, flagged: 'true' as const,
      category: 'repair' as const, dateFrom: '2026-01-01', dateTo: '2026-11-30', page: 3,
    }
    expect(dashboardFiltersFromParams(dashboardFiltersToParams(filters))).toEqual(filters)
  })

  it('ignores values the page never writes', () => {
    const params = new URLSearchParams(
      'staff_id=not-a-uuid&record_type=deleted&flagged=maybe&category=paint&date_from=11/04/2026&page=-2',
    )
    expect(dashboardFiltersFromParams(params)).toEqual(EMPTY_DASHBOARD_FILTERS)
    expect(dashboardFiltersFromParams(new URLSearchParams('page=999999999')).page).toBe(100_000)
  })

  it('asks the AG-06 search for one page, newest service first', () => {
    const path = dashboardRecordsPath('org-falcon', { ...EMPTY_DASHBOARD_FILTERS, staffId: ARJUN_ID, page: 2 })
    expect(path).toBe(
      `/organizations/org-falcon/records/search?staff_id=${ARJUN_ID}&sort=service_date&order=desc&page=2&page_size=20`,
    )
  })

  it('knows when a filter is set and when the date range is reversed', () => {
    expect(hasDashboardFilters({ ...EMPTY_DASHBOARD_FILTERS, page: 4 })).toBe(false)
    expect(hasDashboardFilters({ ...EMPTY_DASHBOARD_FILTERS, flagged: 'false' })).toBe(true)
    expect(dateRangeError({ dateFrom: '2026-05-01', dateTo: '2026-04-01' })).toMatch(/on or after/)
    expect(dateRangeError({ dateFrom: '2026-04-01', dateTo: '2026-04-01' })).toBeUndefined()
  })
})

describe('staff filter', () => {
  it('filters live accounts by id and deleted accounts by their name snapshot', () => {
    expect(staffFilter(activity({}))).toEqual({ staffId: ARJUN_ID, staff: '' })
    const deleted = activity({ staff_id: null, full_name: 'Khalid Al Mansoori', role: null, member_status: null })
    expect(staffFilter(deleted)).toEqual({ staffId: '', staff: 'Khalid Al Mansoori' })
    expect(isSelectedStaff(deleted, staffFilter(deleted))).toBe(true)
    expect(isSelectedStaff(activity({}), staffFilter(deleted))).toBe(false)
    expect(isSelectedStaff(deleted, staffFilter(activity({})))).toBe(false)
  })
})
