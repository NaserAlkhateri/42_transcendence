// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from '../App'
import type { User } from '../auth/auth-context'

// Made at run time, so no password-like value is written into the repository.
const TEMP_PASSWORD = `Tmp-${crypto.randomUUID()}`

const ADMIN: User = {
  id: 'admin', email: 'admin@sijil.demo', full_name: 'Platform Admin', role: 'platform_admin',
  effective_role: 'platform_admin', must_change_password: false, created_at: '2026-04-01T08:00:00Z', memberships: [],
}

function adminRow(user: User) {
  return { ...user, status: 'active', updated_at: '2026-04-01T08:00:00Z' }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

interface Call { method: string; path: string; body: unknown }

function stubApi(routes: Record<string, (body: unknown) => Response> = {}) {
  const calls: Call[] = []
  const users = [adminRow(ADMIN)]
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost')
    const method = init?.method ?? 'GET'
    if (url.pathname === '/api/v1/auth/session') return json({ user: ADMIN })
    if (url.pathname === '/api/v1/auth/csrf') return json({ csrf_token: 'token' })
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path: url.pathname, body })
    const key = `${method} ${url.pathname}`
    if (routes[key]) return routes[key](body)
    if (key === 'GET /api/v1/admin/users') return json({ items: users, total: users.length, page: 1, page_size: 20 })
    throw new Error(`unexpected request ${key}`)
  }))
  return calls
}

function open() {
  window.history.replaceState(null, '', '/admin/users')
  render(<App />)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('admin: users', () => {
  it('creates a user and shows the temporary password once', async () => {
    const created: User = {
      id: 'new', email: 'mariam@example.ae', full_name: 'Mariam Al Nuaimi', role: 'consumer', effective_role: 'consumer',
      must_change_password: true, created_at: '2026-04-02T08:00:00Z', memberships: [],
    }
    const calls = stubApi({
      'POST /api/v1/admin/users': () => json({ user: adminRow(created), temporary_password: TEMP_PASSWORD }, 201),
    })
    open()

    fireEvent.click(await screen.findByRole('button', { name: 'Create user' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create a user' })
    fireEvent.change(within(dialog).getByLabelText(/Full name/), { target: { value: ' Mariam Al Nuaimi ' } })
    fireEvent.change(within(dialog).getByLabelText(/Email/), { target: { value: 'mariam@example.ae' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create user' }))

    expect(await screen.findByTestId('created-temporary-password')).toHaveTextContent(TEMP_PASSWORD)
    expect(screen.getByText('Account created for mariam@example.ae')).toBeInTheDocument()
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      full_name: 'Mariam Al Nuaimi', email: 'mariam@example.ae', role: 'consumer',
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('checks the fields before calling the API and shows a taken email from the server', async () => {
    const calls = stubApi({
      'POST /api/v1/admin/users': () => json({ error: { code: 'email_taken', message: 'An account with this email already exists.' } }, 409),
    })
    open()

    fireEvent.click(await screen.findByRole('button', { name: 'Create user' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create a user' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create user' }))
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
    expect(within(dialog).getAllByText(/./, { selector: '[id$="-error"]' }).length).toBeGreaterThan(0)
    // Focus moves to the first invalid field, so keyboard and screen-reader users land on what needs fixing.
    await waitFor(() => expect(within(dialog).getByLabelText(/Full name/)).toHaveFocus())

    fireEvent.change(within(dialog).getByLabelText(/Full name/), { target: { value: 'Copy' } })
    fireEvent.change(within(dialog).getByLabelText(/Email/), { target: { value: 'admin@sijil.demo' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create user' }))
    expect(await within(dialog).findByText('An account with this email already exists.')).toBeInTheDocument()
  })
})
