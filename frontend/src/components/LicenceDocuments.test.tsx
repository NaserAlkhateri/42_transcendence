// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EntityDocuments } from './LicenceDocuments'
import type { LicenceDocument } from '../lib/licenceDocuments'

const LICENCE: LicenceDocument = {
  id: 'doc-1', file_name: 'trade-licence.pdf', content_type: 'application/pdf', size_bytes: 2048,
  created_at: '2026-04-11T08:00:00Z', deleted_at: null, removal_pending: false,
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serve() {
  const calls: { method: string; path: string }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const path = String(input)
    calls.push({ method, path })
    if (path === '/api/v1/auth/csrf') return json({ csrf_token: 'token' })
    if (method === 'GET' && path === '/api/v1/organizations/org-1/documents') return json([LICENCE])
    if (method === 'DELETE' && path === '/api/v1/organizations/org-1/documents/doc-1') {
      return json({ ...LICENCE, deleted_at: '2026-04-12T08:00:00Z' })
    }
    return json({ error: { code: 'not_found', message: 'Not found' } }, 404)
  }))
  return calls
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('entity licence documents', () => {
  it('lets the entity admin remove an uploaded file while the business is under review', async () => {
    const calls = serve()
    render(<EntityDocuments id="org-1" canRemove />)
    expect(await screen.findByText('trade-licence.pdf')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remove document' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove licence document?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove document' }))

    expect(await screen.findByText('Document removed')).toBeInTheDocument()
    await waitFor(() => expect(calls.some((call) => call.method === 'DELETE'
      && call.path === '/api/v1/organizations/org-1/documents/doc-1')).toBe(true))
    expect(screen.queryByRole('button', { name: 'Remove document' })).not.toBeInTheDocument()
  })

  it('keeps an approved business’s files and says who can remove them', async () => {
    serve()
    render(<EntityDocuments id="org-1" canRemove={false} />)
    expect(await screen.findByText('trade-licence.pdf')).toBeInTheDocument()
    expect(screen.getByText(/To remove one, ask a platform admin/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove document' })).not.toBeInTheDocument()
  })
})
