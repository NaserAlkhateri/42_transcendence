// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from '../App'
import type { User } from '../auth/auth-context'
import type { AuditEvent } from '../lib/adminReview'

const ADMIN: User = {
  id: 'admin', email: 'admin@sijil.demo', full_name: 'Mariam Al Hashimi', role: 'platform_admin',
  effective_role: 'platform_admin', must_change_password: false, created_at: '2026-04-01T08:00:00Z', memberships: [],
}

const EVENTS: AuditEvent[] = [
  {
    id: 'e2', created_at: '2026-04-10T21:05:00Z', actor_id: 'admin', actor_label: 'admin@sijil.demo',
    action: 'organization.rejected', target_type: 'organization', target_id: '7d9f1c1e-0000-4000-8000-000000000001',
    details: { changes: { status: ['pending', 'rejected'] }, reason: 'Trade licence has expired.' },
  },
  {
    id: 'e1', created_at: '2026-04-09T08:00:00Z', actor_id: null, actor_label: 'khalid@sijil.demo',
    action: 'user.password_reset', target_type: 'user', target_id: 'u1', details: { email: 'fatima@sijil.demo' },
  },
]

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stubApi(user: User, events: (url: URL) => Response) {
  const calls: { method: string; url: URL }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost')
    if (url.pathname === '/api/v1/auth/session') return json({ user })
    if (url.pathname === '/api/v1/notifications') return json({ items: [], total: 0, unread_count: 0, page: 1, page_size: 20 })
    const method = init?.method ?? 'GET'
    calls.push({ method, url })
    if (method === 'GET' && url.pathname === '/api/v1/admin/audit-events') return events(url)
    if (method === 'GET' && url.pathname === '/api/v1/admin/audit-events/options') {
      return json({ actions: ['organization.rejected', 'user.password_reset'], target_types: ['organization', 'user'] })
    }
    throw new Error(`unexpected request ${method} ${url.pathname}`)
  }))
  return calls
}

function open(path = '/admin/audit') {
  window.history.replaceState(null, '', path)
  render(<App />)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('admin: audit log', () => {
  it('lists events newest first with readable details', async () => {
    stubApi(ADMIN, () => json({ items: EVENTS, total: 2, page: 1, page_size: 20 }))
    open()

    const table = await screen.findByRole('table', { name: 'Audit events, newest first' })
    const [first, second] = within(table).getAllByRole('row').slice(1)
    expect(first).toHaveTextContent('11/04/2026, 01:05') // UAE time, day before month
    expect(first).toHaveTextContent('organization.rejected')
    expect(first).toHaveTextContent('status')
    expect(first).toHaveTextContent('pending → rejected')
    expect(first).toHaveTextContent('Trade licence has expired.')
    expect(second).toHaveTextContent('khalid@sijil.demo (account deleted)')
    expect(screen.getByText('Showing 1–2 of 2 audit events')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Audit log' })).toHaveAttribute('aria-current', 'page')
    // Read-only: no buttons to change or remove an entry.
    expect(within(table).queryByRole('button')).not.toBeInTheDocument()
  })

  it('filters by action, actor, text and date, through the address', async () => {
    const calls = stubApi(ADMIN, (url) => json({ items: url.searchParams.get('action') ? [EVENTS[1]] : EVENTS, total: 2, page: 1, page_size: 20 }))
    open('/admin/audit?q=licence')
    await screen.findByRole('table')
    const list = () => calls.filter((call) => call.url.pathname === '/api/v1/admin/audit-events')
    expect(list()[0].url.searchParams.get('q')).toBe('licence')
    expect(screen.getByLabelText(/^Search/)).toHaveValue('licence')

    const action = screen.getByLabelText('Action')
    await waitFor(() => expect(within(action).getByRole('option', { name: 'user.password_reset' })).toBeInTheDocument())
    fireEvent.change(action, { target: { value: 'user.password_reset' } })
    fireEvent.change(screen.getByLabelText('Actor email'), { target: { value: 'khalid' } })
    fireEvent.change(screen.getByLabelText(/^From/), { target: { value: '2026-04-09' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))

    await waitFor(() => expect(list()).toHaveLength(2))
    expect(Object.fromEntries(list()[1].url.searchParams)).toEqual({
      q: 'licence', actor: 'khalid', action: 'user.password_reset', date_from: '2026-04-09', page: '1', page_size: '20',
    })
    expect(window.location.search).toBe('?q=licence&actor=khalid&action=user.password_reset&date_from=2026-04-09')
    expect(calls.every((call) => call.method === 'GET')).toBe(true)
  })

  it('shows empty and error states', async () => {
    stubApi(ADMIN, () => json({ items: [], total: 0, page: 1, page_size: 20 }))
    open()
    expect(await screen.findByText('No audit events yet')).toBeInTheDocument()
    cleanup()

    stubApi(ADMIN, () => json({ error: { code: 'internal_error', message: 'Something went wrong. Please try again.' } }, 500))
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent('The audit events could not be loaded')
  })

  it('is for platform admins only', async () => {
    const calls = stubApi({ ...ADMIN, role: 'consumer', effective_role: 'consumer' }, () => json({}))
    open()
    expect(await screen.findByText('Access denied')).toBeInTheDocument()
    expect(calls).toEqual([])
  })
})
