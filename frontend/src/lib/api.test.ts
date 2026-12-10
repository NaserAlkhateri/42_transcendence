import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ApiError, api, apiResponse, errorMessage, http, serverFieldErrors, setForbiddenHandler, setUnauthorizedHandler,
  uploadWithProgress,
} from './api'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** What the API sends when the request asked for soft errors: 200, the real status in X-Sijil-Status. */
function softResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'X-Sijil-Status': String(status), ...headers },
  })
}

function sentHeaders(init: RequestInit | undefined): Record<string, string> {
  return init?.headers as Record<string, string>
}

describe('api client', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
    setUnauthorizedHandler(undefined)
  })

  it('prefixes /api/v1 and sends cookies on GET without a CSRF header', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ok: true }))
    await expect(api<{ ok: boolean }>('/me')).resolves.toEqual({ ok: true })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/me')
    expect(init?.credentials).toBe('same-origin')
    expect((init?.headers as Record<string, string>)['X-CSRF-Token']).toBeUndefined()
  })

  it('retries once with a new CSRF token when the API answers csrf_failed', async () => {
    const csrfFailed = { error: { code: 'csrf_failed', message: 'Missing or invalid CSRF token.' } }
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'old' }))
      .mockResolvedValueOnce(jsonResponse(403, csrfFailed))
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'new' }))
      .mockResolvedValueOnce(jsonResponse(201, { id: 7 }))
    await expect(http.post('/watchlist', { vin: 'JTMHX01J5M4012345' })).resolves.toEqual({ id: 7 })
    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/auth/csrf')
    expect((fetchMock.mock.calls[1][1]?.headers as Record<string, string>)['X-CSRF-Token']).toBe('old')
    expect((fetchMock.mock.calls[3][1]?.headers as Record<string, string>)['X-CSRF-Token']).toBe('new')
  })

  it('gives up after one retry and explains what to do', async () => {
    const csrfFailed = { error: { code: 'csrf_failed', message: 'Missing or invalid CSRF token.' } }
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'a' }))
      .mockResolvedValueOnce(jsonResponse(403, csrfFailed))
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'b' }))
      .mockResolvedValueOnce(jsonResponse(403, csrfFailed))
    const error = await http.delete('/watchlist/1').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).code).toBe('csrf_failed')
    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(errorMessage(error)).toBe('The secure session expired. Reload the page and try again.')
  })

  it('does not retry other 403 answers', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'a' }))
      .mockResolvedValueOnce(jsonResponse(403, { error: { code: 'forbidden', message: 'No.' } }))
    await expect(http.post('/admin/users', {})).rejects.toMatchObject({ code: 'forbidden' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('fetches a CSRF token before a state-changing call and sends it as a header', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'tok123' }))
      .mockResolvedValueOnce(jsonResponse(200, { id: 1 }))
    await http.post('/auth/login', { email: 'a@example.ae', password: 'x' })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/auth/csrf')
    const [, init] = fetchMock.mock.calls[1]
    expect(init?.method).toBe('POST')
    expect((init?.headers as Record<string, string>)['X-CSRF-Token']).toBe('tok123')
    expect(init?.body).toBe(JSON.stringify({ email: 'a@example.ae', password: 'x' }))
  })

  it('sends a raw body as is, with its own Content-Type and the CSRF header', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'tok123' }))
      .mockResolvedValueOnce(jsonResponse(200, { total_rows: 1 }))
    const file = new Blob(['vin,service_date\n'], { type: 'application/vnd.ms-excel' })
    await expect(api('/upload', { method: 'POST', rawBody: { data: file, contentType: 'text/csv' } }))
      .resolves.toEqual({ total_rows: 1 })
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe('/api/v1/upload')
    const headers = init?.headers as Record<string, string>
    expect(headers['Content-Type']).toBe('text/csv')
    expect(headers['X-CSRF-Token']).toBe('tok123')
    expect(init?.body).toBe(file)
  })

  it('still sends JSON with a JSON Content-Type when no raw body is given', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'tok123' }))
      .mockResolvedValueOnce(jsonResponse(200, {}))
    await http.put('/me', { full_name: 'Mariam Al Hashimi' })
    const [, init] = fetchMock.mock.calls[1]
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json')
    expect(init?.body).toBe(JSON.stringify({ full_name: 'Mariam Al Hashimi' }))
  })

  it('returns the Response itself for downloads and throws ApiError on failure', async () => {
    fetchMock.mockResolvedValueOnce(new Response('a,b\n', { status: 200, headers: { 'Content-Type': 'text/csv' } }))
    const response = await apiResponse('/export')
    await expect(response.text()).resolves.toBe('a,b\n')

    fetchMock.mockResolvedValueOnce(jsonResponse(422, { error: { code: 'export_too_large', message: 'Narrow the filters.' } }))
    const error = (await apiResponse('/export').catch((e: unknown) => e)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.code).toBe('export_too_large')
    expect(error.message).toBe('Narrow the filters.')
  })

  it('turns the error envelope into an ApiError with field details', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(422, {
        error: { code: 'validation_error', message: 'Invalid input', details: [{ loc: ['body', 'full_name'], message: 'Too long' }] },
      }),
    )
    const error = await api('/me').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(422)
    expect((error as ApiError).code).toBe('validation_error')
    expect(serverFieldErrors(error, { full_name: 'fullName' })).toEqual({ fullName: 'Too long' })
  })

  it('returns undefined for 204 responses', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(api('/x')).resolves.toBeUndefined()
  })

  it('maps network failures to ApiError status 0', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const error = (await api('/me').catch((e: unknown) => e)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(0)
    expect(error.code).toBe('network_error')
  })

  it('calls the unauthorized handler on 401 unless silenced', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetchMock.mockResolvedValue(jsonResponse(401, { error: { code: 'not_authenticated', message: 'Sign in' } }))
    await api('/admin/users').catch(() => undefined)
    expect(handler).toHaveBeenCalledTimes(1)
    await api('/me', { silent401: true }).catch(() => undefined)
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('reports a timeout distinctly', async () => {
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    )
    const error = (await api('/slow', { timeoutMs: 5 }).catch((e: unknown) => e)) as ApiError
    expect(error.code).toBe('timeout')
  })
})

describe('soft error statuses', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
    setUnauthorizedHandler(undefined)
    setForbiddenHandler(undefined)
  })

  it('asks for soft errors on every call, the CSRF token fetch included', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'tok' }))
      .mockResolvedValueOnce(jsonResponse(201, { id: 1 }))
    await http.post('/watchlist', { vin: 'JTMHX01J5M4012345' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    for (const [, init] of fetchMock.mock.calls) expect(sentHeaders(init)['X-Sijil-Soft-Errors']).toBe('1')
  })

  it('treats a soft 401 as a 401: ApiError and the session-expired handler', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetchMock.mockImplementation(async () => softResponse(401, { error: { code: 'not_authenticated', message: 'Sign in to continue.' } }))
    const error = (await api('/me').catch((e: unknown) => e)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect([error.status, error.code, error.message]).toEqual([401, 'not_authenticated', 'Sign in to continue.'])
    expect(handler).toHaveBeenCalledTimes(1)

    await api('/auth/login', { silent401: true }).catch(() => undefined) // a wrong password is not an expired session
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('keeps the details of a soft 422 and the code of a soft 429', async () => {
    fetchMock.mockResolvedValueOnce(softResponse(422, {
      error: { code: 'validation_error', message: 'Request validation failed', details: [{ loc: ['body', 'email'], message: 'Not an email' }] },
    }))
    const invalid = await api('/me').catch((e: unknown) => e)
    expect((invalid as ApiError).status).toBe(422)
    expect(serverFieldErrors(invalid, { email: 'email' })).toEqual({ email: 'Not an email' })

    fetchMock.mockResolvedValueOnce(softResponse(429, { error: { code: 'rate_limited', message: 'Too many attempts.' } }, { 'Retry-After': '60' }))
    await expect(api('/me')).rejects.toMatchObject({ status: 429, code: 'rate_limited' })
  })

  it('retries a soft 403 csrf_failed once with a new token', async () => {
    const csrfFailed = { error: { code: 'csrf_failed', message: 'Missing or invalid CSRF token.' } }
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'old' }))
      .mockResolvedValueOnce(softResponse(403, csrfFailed))
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'new' }))
      .mockResolvedValueOnce(jsonResponse(201, { id: 7 }))
    await expect(http.post('/watchlist', { vin: 'JTMHX01J5M4012345' })).resolves.toEqual({ id: 7 })
    expect(sentHeaders(fetchMock.mock.calls[3][1])['X-CSRF-Token']).toBe('new')
  })

  it('runs the forbidden handler on a soft 403 forbidden without retrying', async () => {
    const forbidden = vi.fn()
    setForbiddenHandler(forbidden)
    fetchMock.mockResolvedValueOnce(softResponse(403, { error: { code: 'forbidden', message: 'No.' } }))
    await expect(api('/admin/users')).rejects.toMatchObject({ status: 403, code: 'forbidden' })
    expect(forbidden).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('still handles real 4xx answers from a server that ignores the header', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { error: { code: 'not_authenticated', message: 'Sign in' } }))
    await expect(api('/me')).rejects.toMatchObject({ status: 401, code: 'not_authenticated' })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('ignores a malformed X-Sijil-Status', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"ok":true}', { status: 200, headers: { 'X-Sijil-Status': 'abc' } }))
    await expect(api('/me')).resolves.toEqual({ ok: true })
  })

  it('fails the CSRF token fetch on a soft error', async () => {
    fetchMock.mockResolvedValueOnce(softResponse(429, { error: { code: 'rate_limited', message: 'Slow down.' } }))
    await expect(http.post('/watchlist', {})).rejects.toMatchObject({ status: 429, code: 'csrf_unavailable' })
  })
})

/** Just enough of XMLHttpRequest for uploadWithProgress: each send() answers with the next queued response. */
class FakeXhr {
  static sent: FakeXhr[] = []
  static answers: { status: number; body: unknown; headers?: Record<string, string> }[] = []
  readonly upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null }
  readonly requestHeaders: Record<string, string> = {}
  status = 0
  response: unknown = null
  timeout = 0
  responseType = ''
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  ontimeout: (() => void) | null = null
  private responseHeaders: Record<string, string> = {}

  open(): void {}

  setRequestHeader(name: string, value: string): void {
    this.requestHeaders[name] = value
  }

  getResponseHeader(name: string): string | null {
    return this.responseHeaders[name.toLowerCase()] ?? null
  }

  send(): void {
    FakeXhr.sent.push(this)
    const answer = FakeXhr.answers.shift()
    if (!answer) throw new Error('no queued answer')
    this.status = answer.status
    this.response = answer.body
    for (const [name, value] of Object.entries(answer.headers ?? {})) this.responseHeaders[name.toLowerCase()] = value
    queueMicrotask(() => this.onload?.())
  }
}

describe('uploadWithProgress with soft errors', () => {
  const fetchMock = vi.fn<typeof fetch>()
  const file = new File(['%PDF-1.7'], 'licence.pdf', { type: 'application/pdf' })

  beforeEach(() => {
    FakeXhr.sent = []
    FakeXhr.answers = []
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    fetchMock.mockImplementation(async () => jsonResponse(200, { csrf_token: `tok${fetchMock.mock.calls.length}` }))
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
  })

  it('asks for soft errors and retries a soft 403 csrf_failed once', async () => {
    FakeXhr.answers.push(
      { status: 200, body: { error: { code: 'csrf_failed', message: 'Missing or invalid CSRF token.' } }, headers: { 'X-Sijil-Status': '403' } },
      { status: 201, body: { id: 'doc-1' } },
    )
    await expect(uploadWithProgress('/organizations/org-1/documents', file, () => {})).resolves.toBeUndefined()
    expect(FakeXhr.sent).toHaveLength(2)
    expect(FakeXhr.sent.map((xhr) => xhr.requestHeaders['X-Sijil-Soft-Errors'])).toEqual(['1', '1'])
    expect(FakeXhr.sent.map((xhr) => xhr.requestHeaders['X-CSRF-Token'])).toEqual(['tok1', 'tok2'])
  })

  it('rejects a soft error with its real status', async () => {
    FakeXhr.answers.push({
      status: 200, body: { error: { code: 'document_limit', message: 'Ten documents at most.' } }, headers: { 'X-Sijil-Status': '409' },
    })
    await expect(uploadWithProgress('/organizations/org-1/documents', file, () => {}))
      .rejects.toMatchObject({ status: 409, code: 'document_limit', message: 'Ten documents at most.' })
  })

  it('does not take a plain 200 for a created document', async () => {
    FakeXhr.answers.push({ status: 200, body: null })
    await expect(uploadWithProgress('/organizations/org-1/documents', file, () => {})).rejects.toBeInstanceOf(ApiError)
  })
})
