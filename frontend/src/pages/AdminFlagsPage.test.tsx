// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from '../App'
import type { User } from '../auth/auth-context'
import type { CorrectionItem, FlaggedRecord, ReviewPage } from '../lib/adminReview'

const ADMIN: User = {
  id: 'admin', email: 'admin@sijil.demo', full_name: 'Mariam Al Hashimi', role: 'platform_admin',
  effective_role: 'platform_admin', must_change_password: false, created_at: '2026-04-01T08:00:00Z', memberships: [],
}

function flagged(overrides: Partial<FlaggedRecord> = {}): FlaggedRecord {
  return {
    id: 'r1', vin: 'JN8AY2NY4K9012345', make: 'Nissan', model: 'Patrol', model_year: 2019,
    service_date: '2026-02-10', created_at: '2026-02-10T08:00:00Z', category: 'maintenance', work_codes: ['OIL_CHANGE'],
    odometer_km: 40_000, organization_id: 'o1', organization_name: 'Falcon Bay Auto Care', emirate: 'Dubai',
    staff_name: 'Arjun Nair', notes: null, corrects_record_id: null, correction_reason: null,
    earlier_max_km: 88_300, later_min_km: null, flag_reasons: ['rollback'], corrected_by: null,
    ...overrides,
  }
}

function correction(): CorrectionItem {
  return {
    id: 'c1', vin: 'JTNBK3EK6N3012345', make: 'Toyota', model: 'Camry', model_year: 2022,
    organization_id: null, organization_name: 'Oasis Line Motors', emirate: null, correction_reason: 'odometer',
    created_at: '2026-04-11T08:00:00Z', corrected_by_id: null,
    original: {
      id: 'r2', service_date: '2026-02-01', category: 'maintenance', work_codes: ['OIL_CHANGE'], odometer_km: 35_000,
      is_mileage_flagged: true, created_at: '2026-04-10T08:00:00Z', staff_name: 'Joseph Santos',
    },
    correction: {
      id: 'c1', service_date: '2026-02-01', category: 'maintenance', work_codes: ['OIL_CHANGE'], odometer_km: 25_000,
      is_mileage_flagged: false, created_at: '2026-04-11T08:00:00Z', staff_name: 'Joseph Santos',
    },
  }
}

function page<T>(items: T[], total = items.length, pageNumber = 1): ReviewPage<T> {
  return { items, total, page: pageNumber, page_size: 20 }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** Every API call the page makes, with its query string. Anything but the two review lists fails the test. */
function stubApi(user: User, routes: Record<string, (url: URL) => Response>) {
  const calls: { method: string; url: URL }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost')
    if (url.pathname === '/api/v1/auth/session') return json({ user })
    if (url.pathname === '/api/v1/notifications') return json({ items: [], total: 0, unread_count: 0, page: 1, page_size: 20 })
    const method = init?.method ?? 'GET'
    calls.push({ method, url })
    const handler = routes[url.pathname]
    if (method === 'GET' && handler) return handler(url)
    throw new Error(`unexpected request ${method} ${url.pathname}`)
  }))
  return calls
}

const FLAGS_API = '/api/v1/admin/review/flagged-records'
const CORRECTIONS_API = '/api/v1/admin/review/corrections'

function open(path: string) {
  window.history.replaceState(null, '', path)
  render(<App />)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('admin: flagged readings', () => {
  it('lists flagged records with why they were flagged and a link to the vehicle history', async () => {
    stubApi(ADMIN, {
      [FLAGS_API]: () => json(page([
        flagged(),
        flagged({
          id: 'r2', vin: 'JTNBK3EK6N3012345', make: 'Toyota', model: 'Camry', model_year: 2022, odometer_km: 35_000,
          organization_name: 'Oasis Line Motors', emirate: 'Abu Dhabi', earlier_max_km: null, later_min_km: 30_000,
          flag_reasons: ['backdated'],
          corrected_by: {
            id: 'c1', service_date: '2026-02-01', odometer_km: 25_000, correction_reason: 'odometer',
            is_mileage_flagged: false, created_at: '2026-04-11T08:00:00Z',
          },
        }),
      ])),
    })
    open('/admin/flags')

    const table = await screen.findByRole('table', { name: 'Mileage-flagged service records' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByRole('link', { name: 'Vehicle history for JN8AY2NY4K9012345' }))
      .toHaveAttribute('href', '/vehicles/JN8AY2NY4K9012345')
    expect(rows[0]).toHaveTextContent('Lower than an earlier reading: 88,300 km')
    expect(rows[0]).toHaveTextContent('40,000 km')
    expect(rows[0]).toHaveTextContent('on 10/02/2026')
    expect(rows[0]).toHaveTextContent('Dubai · Arjun Nair')
    expect(rows[0]).toHaveTextContent('Not corrected')
    expect(rows[1]).toHaveTextContent('Higher than a later reading: 30,000 km')
    expect(rows[1]).toHaveTextContent('Corrected')
    expect(rows[1]).toHaveTextContent('Odometer reading: 25,000 km on 01/02/2026')
    expect(screen.getByText('Showing 1–2 of 2 flagged readings')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Flags' })).toHaveAttribute('aria-current', 'page')
    expect(document.title).toContain('Flagged readings')
  })

  it('keeps the filters in the address and sends them to the API', async () => {
    const calls = stubApi(ADMIN, { [FLAGS_API]: () => json(page([flagged()], 45, 1)) })
    open('/admin/flags?emirate=Dubai&page=2')

    await screen.findByRole('table')
    expect(calls[0].url.searchParams.get('emirate')).toBe('Dubai')
    expect(calls[0].url.searchParams.get('page')).toBe('2')
    expect(screen.getByLabelText('Emirate')).toHaveValue('Dubai')

    fireEvent.change(screen.getByLabelText(/^VIN/), { target: { value: 'jn8ay2' } })
    fireEvent.change(screen.getByLabelText('Correction status'), { target: { value: 'false' } })
    fireEvent.change(screen.getByLabelText('Why flagged'), { target: { value: 'rollback' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))

    await waitFor(() => expect(calls).toHaveLength(2))
    const sent = calls[1].url.searchParams
    expect(Object.fromEntries(sent)).toEqual({
      vin: 'jn8ay2', emirate: 'Dubai', flag_type: 'rollback', corrected: 'false', page: '1', page_size: '20',
    })
    expect(window.location.search).toBe('?vin=jn8ay2&emirate=Dubai&flag_type=rollback&corrected=false')
    expect(calls.every((call) => call.method === 'GET')).toBe(true)
  })

  it('pages through the queue', async () => {
    const calls = stubApi(ADMIN, {
      [FLAGS_API]: (url) => json(page([flagged({ id: `r${url.searchParams.get('page')}` })], 45, Number(url.searchParams.get('page')))),
    })
    open('/admin/flags')
    await screen.findByText('Showing 1 of 45 flagged readings')
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await screen.findByText('Showing 21 of 45 flagged readings')
    expect(calls[calls.length - 1].url.searchParams.get('page')).toBe('2')
    expect(window.location.search).toBe('?page=2')
  })

  it('checks the date range before asking the server', async () => {
    const calls = stubApi(ADMIN, { [FLAGS_API]: () => json(page([flagged()])) })
    open('/admin/flags')
    await screen.findByRole('table')
    fireEvent.change(screen.getByLabelText('Service date from'), { target: { value: '2026-04-12' } })
    fireEvent.change(screen.getByLabelText('Service date to'), { target: { value: '2026-04-11' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    expect(await screen.findByText('Choose a date on or after the start date.')).toBeInTheDocument()
    expect(calls).toHaveLength(1)
  })

  it('shows empty, filtered-empty and error states', async () => {
    stubApi(ADMIN, { [FLAGS_API]: () => json(page([])) })
    open('/admin/flags')
    expect(await screen.findByText('No flagged readings')).toBeInTheDocument()
    cleanup()

    stubApi(ADMIN, { [FLAGS_API]: () => json(page([])) })
    open('/admin/flags?emirate=Fujairah')
    expect(await screen.findByText('No flagged readings match these filters')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(window.location.search).toBe(''))
    cleanup()

    stubApi(ADMIN, {
      [FLAGS_API]: () => json({ error: { code: 'invalid_vin_query', message: 'Enter up to 17 letters or digits of the VIN.' } }, 422),
    })
    open('/admin/flags')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The flagged readings could not be loaded')
    expect(alert).toHaveTextContent('Enter up to 17 letters or digits of the VIN.')
  })

  it('is for platform admins only', async () => {
    const calls = stubApi({ ...ADMIN, role: 'consumer', effective_role: 'entity_admin' }, {})
    open('/admin/flags')
    expect(await screen.findByText('Access denied')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Flags' })).not.toBeInTheDocument()
    expect(calls.filter((call) => call.url.pathname.startsWith('/api/v1/admin'))).toEqual([])
  })
})

describe('admin: corrections (dispute trail)', () => {
  it('shows each original next to its correction', async () => {
    const calls = stubApi(ADMIN, { [CORRECTIONS_API]: () => json(page([correction()])) })
    open('/admin/flags?view=corrections')

    expect(await screen.findByText(/Sijil has no separate dispute process/)).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: 'Corrections with the original records they replace' })
    const [row] = within(table).getAllByRole('row').slice(1)
    const cells = within(row).getAllByRole('cell')
    expect(cells[0]).toHaveTextContent('11/04/2026')
    expect(within(cells[1]).getByRole('link')).toHaveAttribute('href', '/vehicles/JTNBK3EK6N3012345')
    expect(cells[2]).toHaveTextContent('Odometer reading')
    expect(cells[3]).toHaveTextContent('35,000 km')
    expect(cells[3]).toHaveTextContent('Mileage flagged')
    expect(cells[4]).toHaveTextContent('25,000 km')
    expect(cells[4]).not.toHaveTextContent('Mileage flagged')
    expect(cells[5]).toHaveTextContent('Oasis Line Motors (deleted)')
    expect(cells[6]).toHaveTextContent('Current')
    expect(screen.getByRole('link', { name: 'Corrections' })).toHaveAttribute('aria-current', 'page')

    fireEvent.change(screen.getByLabelText('What was corrected'), { target: { value: 'service_date' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1].url.searchParams.get('reason')).toBe('service_date')
    expect(window.location.search).toBe('?view=corrections&reason=service_date')
  })
})
