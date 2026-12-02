// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from '../App'
import type { User } from '../auth/auth-context'
import type { WatchlistItem } from '../lib/watchlist'

const CONSUMER: User = {
  id: 'u1', email: 'mariam@sijil.demo', full_name: 'Mariam Al Suwaidi', role: 'consumer',
  effective_role: 'consumer', must_change_password: false, created_at: '2026-04-01T08:00:00Z', memberships: [],
}

// The demo VIN with no history (doc/UAE_MARKET.md): a 2023 Nissan Sunny.
const SUNNY_VIN = 'MDHBN7AD0P0012345'
const CRUISER_VIN = 'JTEBU29J100000001'

function item(overrides: Partial<WatchlistItem> = {}): WatchlistItem {
  return {
    id: 'w1', vin: CRUISER_VIN, created_at: '2026-04-01T08:00:00Z', notifications_enabled: true,
    make: 'Toyota', model: 'Land Cruiser', model_year: 2021, record_count: 3,
    latest_service_date: '2026-04-11', new_record_count: 0, ...overrides,
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

interface Call { method: string; path: string; body: unknown }

/** Stubs fetch; `routes` keys are "METHOD /path". Session, CSRF and work codes are answered for free. */
function stubApi(user: User | null, routes: Record<string, (body: unknown) => Response>) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost')
    const method = init?.method ?? 'GET'
    if (url.pathname === '/api/v1/auth/session') return json({ user })
    if (url.pathname === '/api/v1/auth/csrf') return json({ csrf_token: 'token' })
    if (url.pathname === '/api/v1/work-codes') return json([])
    if (url.pathname === '/api/v1/notifications') return json({ items: [], total: 0, unread_count: 0 })
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path: url.pathname, body })
    const route = routes[`${method} ${url.pathname}`]
    if (route) return route(body)
    throw new Error(`unexpected request ${method} ${url.pathname}`)
  }))
  return calls
}

function open(path: string) {
  window.history.replaceState(null, '', path)
  render(<App />)
}

const EMPTY_TIMELINE = { vin: SUNNY_VIN, vehicle: null, records: [] }

/** Stands in for the browser WebSocket so a test can push live events (see lib/liveSocket.test.ts). */
class FakeWebSocket {
  static readonly OPEN = 1
  static instances: FakeWebSocket[] = []
  readyState = 1
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  constructor() { FakeWebSocket.instances.push(this) }
  send() {}
  close() { this.readyState = 3 }
  receive(type: string, data: object) {
    this.onmessage?.({ data: JSON.stringify({ v: 1, type, data }) })
  }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  FakeWebSocket.instances = []
})

describe('watch button on a VIN with no history', () => {
  it('sends a guest to log in and back to the VIN', async () => {
    stubApi(null, { [`GET /api/v1/vehicles/${SUNNY_VIN}/timeline`]: () => json(EMPTY_TIMELINE) })
    open(`/vehicles/${SUNNY_VIN}`)

    const link = await screen.findByRole('link', { name: 'Log in to watch this VIN' })
    expect(link).toHaveAttribute('href', '/login')
  })

  it('watches the VIN and says so', async () => {
    const calls = stubApi(CONSUMER, {
      [`GET /api/v1/vehicles/${SUNNY_VIN}/timeline`]: () => json(EMPTY_TIMELINE),
      [`GET /api/v1/me/watchlist/${SUNNY_VIN}`]: () => json({ vin: SUNNY_VIN, watching: false, notifications_enabled: true }),
      'POST /api/v1/me/watchlist': () => json(item({ vin: SUNNY_VIN }), 201),
    })
    open(`/vehicles/${SUNNY_VIN}`)

    fireEvent.click(await screen.findByRole('button', { name: /Watch this VIN/ }))

    expect(await screen.findByRole('button', { name: /Stop watching/ })).toBeInTheDocument()
    expect(await screen.findByText(`Watching ${SUNNY_VIN}. You will get an alert when a new record is added.`)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'watchlist' })).toHaveAttribute('href', '/watchlist')
    const post = calls.find((call) => call.method === 'POST')
    expect(post?.body).toEqual({ vin: SUNNY_VIN })
  })

  it('offers "Stop watching" straight away for a VIN already on the watchlist, and unwatches it', async () => {
    const calls = stubApi(CONSUMER, {
      [`GET /api/v1/vehicles/${SUNNY_VIN}/timeline`]: () => json(EMPTY_TIMELINE),
      [`GET /api/v1/me/watchlist/${SUNNY_VIN}`]: () => json({ vin: SUNNY_VIN, watching: true, notifications_enabled: true }),
      [`DELETE /api/v1/me/watchlist/${SUNNY_VIN}`]: () => new Response(null, { status: 204 }),
    })
    open(`/vehicles/${SUNNY_VIN}`)

    fireEvent.click(await screen.findByRole('button', { name: /Stop watching/ }))

    expect(await screen.findByRole('button', { name: /Watch this VIN/ })).toBeInTheDocument()
    expect(await screen.findByText(`Stopped watching ${SUNNY_VIN}.`)).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'DELETE')).toBe(true)
  })

  it('reports a failure instead of pretending the VIN is watched', async () => {
    stubApi(CONSUMER, {
      [`GET /api/v1/vehicles/${SUNNY_VIN}/timeline`]: () => json(EMPTY_TIMELINE),
      [`GET /api/v1/me/watchlist/${SUNNY_VIN}`]: () => json({ vin: SUNNY_VIN, watching: false, notifications_enabled: true }),
      'POST /api/v1/me/watchlist': () =>
        json({ error: { code: 'watch_limit_reached', message: 'You can watch up to 100 VINs. Remove one to add another.' } }, 409),
    })
    open(`/vehicles/${SUNNY_VIN}`)

    fireEvent.click(await screen.findByRole('button', { name: /Watch this VIN/ }))

    expect(await screen.findByText(/You can watch up to 100 VINs/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Watch this VIN/ })).toBeInTheDocument()
  })
})

describe('watchlist page', () => {
  it('lists watched VINs with their vehicle, record count and latest service', async () => {
    stubApi(CONSUMER, {
      'GET /api/v1/me/watchlist': () =>
        json({ items: [item(), item({ id: 'w2', vin: SUNNY_VIN, make: null, model: null, model_year: null, record_count: 0, latest_service_date: null, new_record_count: 0 })], total: 2 }),
    })
    open('/watchlist')

    await screen.findByText(CRUISER_VIN) // wait for the list, not the "Loading…" row
    const rows = screen.getAllByRole('row')
    const cruiser = rows.find((row) => row.textContent?.includes(CRUISER_VIN))!
    expect(within(cruiser).getByRole('link', { name: '2021 Toyota Land Cruiser' })).toHaveAttribute('href', `/vehicles/${CRUISER_VIN}`)
    expect(cruiser).toHaveTextContent('11 Apr 2026') // day before month, per doc/UAE_MARKET.md

    const sunny = rows.find((row) => row.textContent?.includes(SUNNY_VIN))!
    // No decoded facts yet, so the VIN itself is the link text, and there is no service date to show.
    expect(within(sunny).getByRole('link', { name: SUNNY_VIN })).toBeInTheDocument()
    expect(sunny).toHaveTextContent('No history yet')
  })

  it('badges VINs that gained records since they were watched', async () => {
    stubApi(CONSUMER, {
      'GET /api/v1/me/watchlist': () => json({ items: [item({ new_record_count: 2 })], total: 1 }),
    })
    open('/watchlist')

    expect(await screen.findByText('2 new')).toBeInTheDocument()
  })

  it('unwatches from the list and reloads it', async () => {
    let listed = [item()]
    const calls = stubApi(CONSUMER, {
      'GET /api/v1/me/watchlist': () => json({ items: listed, total: listed.length }),
      [`DELETE /api/v1/me/watchlist/${CRUISER_VIN}`]: () => {
        listed = []
        return new Response(null, { status: 204 })
      },
    })
    open('/watchlist')

    fireEvent.click(await screen.findByRole('button', { name: `Stop watching ${CRUISER_VIN}` }))

    expect(await screen.findByText('You are not watching any VINs yet.')).toBeInTheDocument()
    expect(calls.filter((call) => call.method === 'GET' && call.path === '/api/v1/me/watchlist')).toHaveLength(2)
  })

  it('switches alerts off for one VIN and keeps it on the list', async () => {
    let listed = [item()]
    const calls = stubApi(CONSUMER, {
      'GET /api/v1/me/watchlist': () => json({ items: listed, total: listed.length }),
      [`PATCH /api/v1/me/watchlist/${CRUISER_VIN}`]: (body) => {
        listed = [item({ notifications_enabled: (body as { notifications_enabled: boolean }).notifications_enabled })]
        return json(listed[0])
      },
    })
    open('/watchlist')

    const alerts = await screen.findByRole('checkbox', { name: `Alerts for ${CRUISER_VIN}` })
    expect(alerts).toBeChecked()
    fireEvent.click(alerts)

    await waitFor(() => expect(screen.getByRole('checkbox', { name: `Alerts for ${CRUISER_VIN}` })).not.toBeChecked())
    expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({ notifications_enabled: false })
    expect(await screen.findByText(`Alerts are off for ${CRUISER_VIN}. It stays on your watchlist.`)).toBeInTheDocument()
    expect(screen.getByText(CRUISER_VIN)).toBeInTheDocument()
  })

  it('watches a VIN typed on the page, normalised before it is sent', async () => {
    let listed: WatchlistItem[] = []
    const calls = stubApi(CONSUMER, {
      'GET /api/v1/me/watchlist': () => json({ items: listed, total: listed.length }),
      'POST /api/v1/me/watchlist': () => {
        listed = [item({ id: 'w2', vin: SUNNY_VIN, make: null, model: null, model_year: null, record_count: 0, latest_service_date: null })]
        return json(listed[0], 201)
      },
    })
    open('/watchlist')

    await screen.findByText('You are not watching any VINs yet.')
    fireEvent.change(screen.getByRole('textbox', { name: /VIN \(chassis number\)/ }), { target: { value: 'mdhbn7ad0p 0012345' } })
    fireEvent.click(screen.getByRole('button', { name: 'Watch' }))

    expect(await screen.findByRole('link', { name: SUNNY_VIN })).toHaveAttribute('href', `/vehicles/${SUNNY_VIN}`)
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({ vin: SUNNY_VIN })
  })

  it('checks the VIN format before sending it', async () => {
    const calls = stubApi(CONSUMER, { 'GET /api/v1/me/watchlist': () => json({ items: [], total: 0 }) })
    open('/watchlist')

    await screen.findByText('You are not watching any VINs yet.')
    fireEvent.change(screen.getByRole('textbox', { name: /VIN \(chassis number\)/ }), { target: { value: 'NOT-A-VIN' } })
    fireEvent.click(screen.getByRole('button', { name: 'Watch' }))

    expect(await screen.findByText(/A VIN has exactly 17 letters or digits/)).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('refreshes when a new alert arrives, so the new record shows up', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    let listed = [item()]
    stubApi(CONSUMER, { 'GET /api/v1/me/watchlist': () => json({ items: listed, total: listed.length }) })
    open('/watchlist')

    await screen.findByText(CRUISER_VIN)
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    const socket = FakeWebSocket.instances[0]
    socket.receive('connection.ready', { heartbeat_seconds: 25 })
    listed = [item({ record_count: 4, new_record_count: 1 })]
    socket.receive('notification.created', { notification_id: 'n1', event_type: 'record.added' })

    expect(await screen.findByText('1 new')).toBeInTheDocument()
  })

  it('says so when the list cannot be loaded, instead of looking empty', async () => {
    stubApi(CONSUMER, {
      'GET /api/v1/me/watchlist': () => json({ error: { code: 'server_error', message: 'Something went wrong.' } }, 500),
    })
    open('/watchlist')

    expect(await screen.findByText('Your watchlist could not be loaded.')).toBeInTheDocument()
  })

  it('is behind a sign-in', async () => {
    stubApi(null, {})
    open('/watchlist')

    await waitFor(() => expect(window.location.pathname).toBe('/login'))
  })
})
