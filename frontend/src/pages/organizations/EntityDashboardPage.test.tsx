// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from '../../App'
import type { Membership, User } from '../../auth/auth-context'
import type { EntityDashboard, StaffActivity } from '../../lib/entityDashboard'
import type { RecordSearchItem } from '../../lib/recordSearch'

// Fixtures mirror the seed and doc/UAE_MARKET.md: Falcon Bay Auto Care in Dubai, Oasis Line Motors in Abu Dhabi.
const ARJUN_ID = '0b6f8a52-3c1d-4e8f-9a7b-1c2d3e4f5a6b'
const MARIAM_ID = '7d1e2f3a-4b5c-4d6e-8f9a-0b1c2d3e4f5a'
const FALCON: Membership = {
  id: 'mem-1', organization_id: 'org-falcon', organization_name: 'Falcon Bay Auto Care',
  organization_status: 'approved', role: 'entity_staff', status: 'active',
}
const OASIS: Membership = { ...FALCON, id: 'mem-2', organization_id: 'org-oasis', organization_name: 'Oasis Line Motors' }

function account(overrides: Partial<User>): User {
  return {
    id: ARJUN_ID, email: 'falcon.staff@sijil.demo', full_name: 'Arjun Nair', role: 'consumer',
    effective_role: 'entity_staff', must_change_password: false, created_at: '2026-10-12T08:00:00Z', memberships: [FALCON],
    ...overrides,
  }
}

const STAFF = account({})
const ADMIN = account({
  id: MARIAM_ID, email: 'falcon.admin@sijil.demo', full_name: 'Mariam Al Hashimi', effective_role: 'entity_admin',
  memberships: [{ ...FALCON, role: 'entity_admin' }],
})
const CONSUMER = account({ id: 'omar', full_name: 'Omar Haddad', effective_role: 'consumer', memberships: [] })

const COUNTS = { records: 5, originals: 4, corrections: 1, mileage_flags: 1, last_submitted_at: '2026-11-28T08:00:00Z' }

function dashboard(overrides: Partial<EntityDashboard> = {}): EntityDashboard {
  return {
    organization: { id: 'org-falcon', name: 'Falcon Bay Auto Care', kind: 'workshop', emirate: 'Dubai', status: 'approved' },
    viewer_role: 'entity_staff',
    totals: { ...COUNTS, vehicles: 2, submitted_last_30_days: 2, active_members: 3 },
    mine: { records: 3, originals: 2, corrections: 1, mileage_flags: 1, last_submitted_at: '2026-11-28T08:00:00Z' },
    ...overrides,
  }
}

const ACTIVITY: StaffActivity[] = [
  { staff_id: ARJUN_ID, full_name: 'Arjun Nair', role: 'entity_staff', member_status: 'active', records: 3, originals: 2,
    corrections: 1, mileage_flags: 1, last_submitted_at: '2026-11-28T08:00:00Z' },
  { staff_id: MARIAM_ID, full_name: 'Mariam Al Hashimi', role: 'entity_admin', member_status: 'active', records: 1,
    originals: 1, corrections: 0, mileage_flags: 0, last_submitted_at: '2026-10-20T08:00:00Z' },
  { staff_id: null, full_name: 'Khalid Al Mansoori', role: null, member_status: null, records: 1, originals: 1,
    corrections: 0, mileage_flags: 0, last_submitted_at: '2026-09-01T08:00:00Z' },
  { staff_id: 'joseph', full_name: 'Joseph Santos', role: 'entity_staff', member_status: 'active', records: 0,
    originals: 0, corrections: 0, mileage_flags: 0, last_submitted_at: null },
]

function item(overrides: Partial<RecordSearchItem>): RecordSearchItem {
  return {
    id: 'rec', vin: 'JN8AY2NY4K9012345', make: 'Nissan', model: 'Patrol', model_year: 2019, service_date: '2026-04-11',
    created_at: '2026-04-11T08:00:00Z', category: 'maintenance', work_codes: ['AC_SERVICE'], odometer_km: 88300,
    organization_id: 'org-falcon', organization_name: 'Falcon Bay Auto Care', staff_name: 'Arjun Nair', notes: null,
    is_mileage_flagged: true, corrects_record_id: null, correction_reason: null, corrected_by_id: null, ...overrides,
  }
}

const PATROL = item({ id: 'rec-patrol' })
const CRUISER = item({
  id: 'rec-cruiser', vin: 'JTMHX01J5M4012345', make: 'Toyota', model: 'Land Cruiser', model_year: 2021,
  service_date: '2026-06-01', odometer_km: 45000, is_mileage_flagged: false, staff_name: 'Mariam Al Hashimi',
  corrected_by_id: 'rec-fix', category: 'repair',
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stubApi({ user = STAFF, summary = dashboard(), rows = [PATROL, CRUISER], summaryStatus = 200, activity = ACTIVITY }: {
  user?: User
  summary?: EntityDashboard
  rows?: RecordSearchItem[]
  summaryStatus?: number
  activity?: StaffActivity[]
} = {}) {
  const calls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost')
    if (url.pathname === '/api/v1/auth/session') return json({ user })
    calls.push(`${url.pathname}${url.search}`)
    if (url.pathname.endsWith('/dashboard')) {
      return summaryStatus === 200
        ? json(summary)
        : json({ error: { code: 'forbidden', message: 'You do not have permission for this organization.' } }, summaryStatus)
    }
    if (url.pathname.endsWith('/staff-activity')) return json({ items: activity })
    if (url.pathname.endsWith('/records/search')) {
      const staffId = url.searchParams.get('staff_id')
      const matching = staffId ? rows.filter((r) => (staffId === MARIAM_ID ? r.staff_name === 'Mariam Al Hashimi' : r.staff_name === 'Arjun Nair')) : rows
      return json({ items: matching, total: matching.length, page: Number(url.searchParams.get('page')), page_size: 20 })
    }
    throw new Error(`unexpected request ${url.pathname}`)
  }))
  return calls
}

function open(path: string) {
  window.history.replaceState(null, '', path)
  render(<App />)
}

const RECORDS_TABLE = 'Organisation service records'
const SEARCH = '/api/v1/organizations/org-falcon/records/search'
const DEFAULT_QUERY = 'sort=service_date&order=desc&page=1&page_size=20'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('entity dashboard', () => {
  it('shows staff their organisation: emirate, status, totals, their own work and every record', async () => {
    const calls = stubApi()
    open('/organizations/org-falcon/dashboard')

    expect(await screen.findByRole('heading', { level: 1, name: 'Falcon Bay Auto Care' })).toBeInTheDocument()
    expect(screen.getByText('Approved')).toBeInTheDocument()
    const overview = screen.getByRole('region', { name: 'Overview' })
    expect(within(overview).getByText('Emirate').nextElementSibling).toHaveTextContent('Dubai')
    expect(within(overview).getByText('Records').nextElementSibling).toHaveTextContent('4')
    expect(within(overview).getByText('Last record added').nextElementSibling).toHaveTextContent('28/11/2026')
    const mine = screen.getByRole('region', { name: 'Your submissions' })
    expect(within(mine).getByText('Records').nextElementSibling).toHaveTextContent('2')

    const table = await screen.findByRole('table', { name: RECORDS_TABLE })
    const [patrol, cruiser] = within(table).getAllByRole('row').slice(1)
    expect(patrol).toHaveTextContent('11/04/2026')
    expect(patrol).toHaveTextContent('88,300 km')
    expect(patrol).toHaveTextContent('Arjun Nair')
    expect(within(patrol).getByText('Mileage flagged')).toBeInTheDocument()
    expect(within(patrol).getByRole('link', { name: 'JN8AY2NY4K9012345' })).toHaveAttribute('href', '/vehicles/JN8AY2NY4K9012345')
    expect(cruiser).toHaveTextContent('Mariam Al Hashimi') // staff see colleagues' records too
    expect(within(cruiser).getByText('Corrected')).toBeInTheDocument()

    // Staff never ask for (or see) the per-staff breakdown.
    expect(screen.queryByRole('region', { name: 'Staff activity' })).toBeNull()
    expect(calls).toEqual(['/api/v1/organizations/org-falcon/dashboard', `${SEARCH}?${DEFAULT_QUERY}`])
  })

  it('lets staff narrow the list to their own submissions', async () => {
    const calls = stubApi()
    open('/organizations/org-falcon/dashboard')
    await screen.findByRole('table', { name: RECORDS_TABLE })

    fireEvent.change(screen.getByLabelText('Staff member'), { target: { value: ARJUN_ID } })
    await waitFor(() => expect(calls[calls.length - 1]).toBe(`${SEARCH}?staff_id=${ARJUN_ID}&${DEFAULT_QUERY}`))
    expect(window.location.search).toBe(`?staff_id=${ARJUN_ID}`)
    await waitFor(() => expect(within(screen.getByRole('table', { name: RECORDS_TABLE })).getAllByRole('row')).toHaveLength(2))
  })

  it('gives entity admins activity per staff member that filters the records', async () => {
    const calls = stubApi({ user: ADMIN, summary: dashboard({ viewer_role: 'entity_admin' }) })
    open('/organizations/org-falcon/dashboard')

    const activity = await screen.findByRole('table', { name: 'Activity per staff member' })
    const [arjun, mariam, khalid, joseph] = within(activity).getAllByRole('row').slice(1)
    expect(arjun).toHaveTextContent('Arjun Nair')
    expect(arjun).toHaveTextContent('Entity staff')
    expect(arjun).toHaveTextContent('28/11/2026')
    expect(mariam).toHaveTextContent('Entity admin')
    expect(khalid).toHaveTextContent('Account deleted')
    expect(joseph).toHaveTextContent('None yet')
    expect(within(joseph).getByRole('button', { name: 'Show records by Joseph Santos' })).toBeDisabled()

    fireEvent.click(within(mariam).getByRole('button', { name: 'Show records by Mariam Al Hashimi' }))
    await waitFor(() => expect(calls[calls.length - 1]).toBe(`${SEARCH}?staff_id=${MARIAM_ID}&${DEFAULT_QUERY}`))
    expect(within(mariam).getByRole('button', { name: 'Show records by Mariam Al Hashimi' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Staff member')).toHaveValue(MARIAM_ID)
    await waitFor(() => {
      const rows = within(screen.getByRole('table', { name: RECORDS_TABLE })).getAllByRole('row').slice(1)
      expect(rows).toHaveLength(1)
      expect(rows[0]).toHaveTextContent('Mariam Al Hashimi')
    })

    // A deleted account has no id any more: its records are found by the name they were submitted with.
    fireEvent.click(within(khalid).getByRole('button', { name: 'Show records by Khalid Al Mansoori' }))
    await waitFor(() => expect(calls[calls.length - 1]).toBe(`${SEARCH}?staff=Khalid+Al+Mansoori&${DEFAULT_QUERY}`))
  })

  it('filters by record type and flag, and refuses a reversed date range before asking the API', async () => {
    const calls = stubApi()
    open('/organizations/org-falcon/dashboard?flagged=true')
    await screen.findByRole('table', { name: RECORDS_TABLE })
    expect(calls[calls.length - 1]).toBe(`${SEARCH}?flagged=true&${DEFAULT_QUERY}`)

    fireEvent.change(screen.getByLabelText('Record type'), { target: { value: 'correction' } })
    await waitFor(() => expect(calls[calls.length - 1]).toBe(`${SEARCH}?record_type=correction&flagged=true&${DEFAULT_QUERY}`))

    const before = calls.length
    fireEvent.change(screen.getByLabelText('Service date from'), { target: { value: '2026-05-01' } })
    fireEvent.change(screen.getByLabelText('Service date to'), { target: { value: '2026-04-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply dates' }))
    expect(await screen.findByText("Choose a date on or after the 'from' date.")).toBeInTheDocument()
    expect(calls.length).toBe(before)

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(calls[calls.length - 1]).toBe(`${SEARCH}?${DEFAULT_QUERY}`))
  })

  it('pages through the records', async () => {
    const calls = stubApi({ rows: Array.from({ length: 20 }, (_, index) => item({ id: `rec-${index}` })) })
    vi.mocked(fetch).mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost')
      if (url.pathname === '/api/v1/auth/session') return json({ user: STAFF })
      calls.push(`${url.pathname}${url.search}`)
      if (url.pathname.endsWith('/dashboard')) return json(dashboard())
      const page = Number(url.searchParams.get('page'))
      return json({ items: [item({ id: `rec-${page}` })], total: 45, page, page_size: 20 })
    })
    open('/organizations/org-falcon/dashboard')
    await screen.findByRole('table', { name: RECORDS_TABLE })
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(calls[calls.length - 1]).toBe(`${SEARCH}?sort=service_date&order=desc&page=2&page_size=20`))
    expect(window.location.search).toBe('?page=2')
  })

  it('shows the empty state for an organisation without records', async () => {
    stubApi({ rows: [], summary: dashboard({ totals: { ...dashboard().totals, records: 0, originals: 0, corrections: 0 } }) })
    open('/organizations/org-falcon/dashboard')
    expect(await screen.findByText('No service records yet')).toBeInTheDocument()
  })

  it('explains a refused organisation instead of showing data', async () => {
    stubApi({ summaryStatus: 403 })
    open('/organizations/org-oasis/dashboard')
    expect(await screen.findByText('This organisation does not exist or you do not have access to its dashboard.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('offers an organisation selector to members of several organisations', async () => {
    const calls = stubApi({ user: account({ memberships: [FALCON, OASIS] }) })
    open('/organizations/org-falcon/dashboard')
    await screen.findByRole('table', { name: RECORDS_TABLE })
    fireEvent.change(screen.getByLabelText('Organisation'), { target: { value: 'org-oasis' } })
    await waitFor(() => expect(window.location.pathname).toBe('/organizations/org-oasis/dashboard'))
    await waitFor(() => expect(calls).toContain('/api/v1/organizations/org-oasis/dashboard'))
  })

  it('is linked from the navigation and /dashboard opens the user’s organisation', async () => {
    stubApi()
    open('/')
    // The sidebar's link (the home page also has a "Dashboard" shortcut card).
    fireEvent.click(await within(await screen.findByRole('navigation', { name: 'Main' })).findByRole('link', { name: 'Dashboard' }))
    await waitFor(() => expect(window.location.pathname).toBe('/organizations/org-falcon/dashboard'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Falcon Bay Auto Care' })).toBeInTheDocument()
  })

  it('is not offered to consumers', async () => {
    stubApi({ user: CONSUMER })
    open('/dashboard')
    expect(await screen.findByText('Your account does not have permission to view this page.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Dashboard' })).toBeNull()
  })
})
