// Typed fetch wrapper for /api/v1.
// - Sends the session cookie and adds the CSRF header to state-changing calls.
// - Turns the backend's {"error": {code, message, details}} envelope into an ApiError.
// - Network failures and timeouts also become ApiError (status 0) so callers handle one error type.
// - A 401 on any call except the initial session probe notifies the auth layer (session expired).
// - Asks for "soft" error statuses (X-Sijil-Soft-Errors): the API then answers an expected 4xx (wrong password,
//   taken email, validation...) as 200 with the real status in X-Sijil-Status, so Chrome does not print a red
//   "Failed to load resource" line for an answer the page handles. Everything here works on the real status.

import { getLanguage, hasMessage, t } from '../i18n/core'

const API_PREFIX = '/api/v1'
const CSRF_COOKIE = 'sijil_csrf'
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const DEFAULT_TIMEOUT_MS = 15_000
const SOFT_ERRORS_HEADER = 'X-Sijil-Soft-Errors'
const STATUS_HEADER = 'X-Sijil-Status'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface FieldIssue {
  loc: (string | number)[]
  message: string
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: FieldIssue[]

  constructor(status: number, code: string, message: string, details: FieldIssue[] = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export interface ApiOptions {
  method?: HttpMethod
  body?: unknown
  /** Send a file as the body as is, with its own Content-Type, instead of JSON (AG-07 import). */
  rawBody?: { data: Blob | string; contentType: string }
  signal?: AbortSignal
  /** Milliseconds before the request is aborted. Default 15 s. */
  timeoutMs?: number
  /** Skip the global 401 handler (used by the initial session probe). */
  silent401?: boolean
}

let onUnauthorized: (() => void) | undefined

/** Register the callback run when the API answers 401 (the auth provider signs the user out). */
export function setUnauthorizedHandler(handler: (() => void) | undefined): void {
  onUnauthorized = handler
}

let onForbidden: (() => void) | undefined

/** Register the callback run when the API answers 403 `forbidden`: the user's role may have changed since
 * the page loaded (e.g. an admin was demoted), so the auth provider re-reads the session. */
export function setForbiddenHandler(handler: (() => void) | undefined): void {
  onForbidden = handler
}

/** Map backend 422 details (loc: ["body", "full_name"]) onto form field keys. */
export function serverFieldErrors<K extends string>(error: unknown, fields: Record<string, K>): Partial<Record<K, string>> {
  if (!(error instanceof ApiError)) return {}
  const result: Partial<Record<K, string>> = {}
  for (const issue of error.details) {
    const field = fields[String(issue.loc[issue.loc.length - 1])]
    if (field && !result[field]) result[field] = issue.message
  }
  return result
}

export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return t('api.unreachable')
  if (error.code === 'validation_error') {
    // "Request validation failed" means nothing to a user; say what was wrong instead.
    const first = error.details[0]?.message
    return first ? t('api.checkDetailsWith', { detail: first.replace(/^Value error, /, '') }) : t('api.checkDetails')
  }
  // Still failing after the automatic retry with a new token: say what to do in plain words, not the API's text.
  if (error.code === 'csrf_failed') return t('apiError.csrf_failed')
  // The API writes its messages in English. In Arabic, known error codes have their own text (i18n/messages/apiErrors).
  const key = `apiError.${error.code}`
  if (getLanguage() === 'ar' && hasMessage(key)) return t(key)
  return error.message
}

/** The status the API meant: X-Sijil-Status when it softened a 4xx into a 200, otherwise the HTTP status. */
function realStatus(httpStatus: number, statusHeader: string | null): number {
  if (statusHeader === null) return httpStatus
  const status = Number(statusHeader)
  return Number.isInteger(status) && status >= 100 && status <= 599 ? status : httpStatus
}

function statusOf(response: Response): number {
  return realStatus(response.status, response.headers.get(STATUS_HEADER))
}

function isOk(status: number): boolean {
  return status >= 200 && status < 400
}

function readCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined
  return document.cookie
    .split('; ')
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)
}

/** The token from the CSRF cookie, or a new one from the API. `fresh` skips the cookie (after a csrf_failed answer). */
async function csrfToken(signal: AbortSignal, fresh = false): Promise<string> {
  const existing = fresh ? undefined : readCookie(CSRF_COOKIE)
  if (existing) return existing
  const response = await fetch(`${API_PREFIX}/auth/csrf`, {
    headers: { [SOFT_ERRORS_HEADER]: '1' },
    credentials: 'same-origin',
    signal,
  })
  const status = statusOf(response)
  if (!isOk(status)) throw new ApiError(status, 'csrf_unavailable', t('api.csrf'))
  const body = (await response.json()) as { csrf_token: string }
  return body.csrf_token
}

function errorCode(payload: unknown): string | undefined {
  return (payload as { error?: { code?: string } } | null)?.error?.code
}

function responseError(status: number, payload: unknown, silent401 = false): ApiError {
  if (status === 401 && !silent401) onUnauthorized?.()
  const error = (payload as { error?: { code: string; message: string; details?: FieldIssue[] } } | null)?.error
  if (status === 403 && error?.code === 'forbidden') onForbidden?.()
  return new ApiError(status, error?.code ?? 'http_error', error?.message ?? t('api.generic'), error?.details)
}

/** XMLHttpRequest exposes upload progress while using the same session and CSRF rules as fetch. */
export async function uploadWithProgress(path: string, file: File, onProgress: (fraction: number) => void, retried = false): Promise<void> {
  const token = await csrfToken(AbortSignal.timeout(DEFAULT_TIMEOUT_MS), retried)
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.upload.onprogress = (event) => onProgress(event.loaded / (event.lengthComputable ? event.total : file.size))
    request.open('POST', `${API_PREFIX}${path}`)
    request.timeout = 120_000
    request.responseType = 'json'
    request.setRequestHeader('Content-Type', file.type)
    request.setRequestHeader('X-File-Name', encodeURIComponent(file.name))
    request.setRequestHeader('X-CSRF-Token', token)
    request.setRequestHeader(SOFT_ERRORS_HEADER, '1')
    request.onload = () => {
      const status = realStatus(request.status, request.getResponseHeader(STATUS_HEADER))
      if (status === 201) resolve()
      else if (status === 403 && !retried && errorCode(request.response) === 'csrf_failed') {
        // The CSRF cookie expired or was cleared: send the file once more with a new token.
        uploadWithProgress(path, file, onProgress, true).then(resolve, reject)
      } else reject(responseError(status, request.response))
    }
    request.onerror = () => reject(new ApiError(0, 'network_error', t('api.unreachable')))
    request.ontimeout = () => reject(new ApiError(0, 'timeout', t('api.uploadTimeout')))
    request.send(file)
  })
}

/** Combine the caller's signal with a timeout. */
function withTimeout(outer: AbortSignal | undefined, timeoutMs: number) {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const forward = () => controller.abort()
  if (outer) {
    if (outer.aborted) forward()
    else outer.addEventListener('abort', forward, { once: true })
  }
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    cancel: () => {
      clearTimeout(timer)
      outer?.removeEventListener('abort', forward)
    },
  }
}

/** The successful Response itself, for callers that read something other than JSON (a file download).
 *  Failures throw ApiError exactly like `api`. */
export async function apiResponse(path: string, options: ApiOptions = {}): Promise<Response> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json', [SOFT_ERRORS_HEADER]: '1' }
  if (options.rawBody) headers['Content-Type'] = options.rawBody.contentType
  else if (options.body !== undefined) headers['Content-Type'] = 'application/json'

  let response = await send(path, method, headers, options, false)
  let status = statusOf(response)
  if (!isOk(status)) {
    let payload: unknown = await response.json().catch(() => null)
    if (status === 403 && !SAFE_METHODS.has(method) && errorCode(payload) === 'csrf_failed') {
      // The CSRF cookie expired or was cleared (cookies deleted, another tab signed out): retry once with a new token.
      response = await send(path, method, headers, options, true)
      status = statusOf(response)
      if (isOk(status)) return response
      payload = await response.json().catch(() => null)
    }
    throw responseError(status, payload, options.silent401)
  }
  return response
}

/** One HTTP attempt with the timeout and the CSRF header. Network failures and timeouts throw ApiError. */
async function send(path: string, method: string, baseHeaders: Record<string, string>, options: ApiOptions, freshToken: boolean): Promise<Response> {
  const timeout = withTimeout(options.signal, options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const headers = { ...baseHeaders }
  try {
    if (!SAFE_METHODS.has(method)) headers['X-CSRF-Token'] = await csrfToken(timeout.signal, freshToken)
    return await fetch(`${API_PREFIX}${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: options.rawBody ? options.rawBody.data : options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: timeout.signal,
    })
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (options.signal?.aborted) throw error // cancelled by the caller (e.g. unmount): let it be ignored
    const timedOut = timeout.timedOut()
    throw new ApiError(
      0,
      timedOut ? 'timeout' : 'network_error',
      timedOut ? t('api.timeout') : t('api.unreachable'),
    )
  } finally {
    timeout.cancel()
  }
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const response = await apiResponse(path, options)
  if (response.status === 204) return undefined as T
  return (await response.json().catch(() => null)) as T
}

type Opts = Omit<ApiOptions, 'method' | 'body' | 'rawBody'>

/** Shorthands so call sites read as intent. */
export const http = {
  get: <T>(path: string, options?: Opts) => api<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: Opts) => api<T>(path, { ...options, method: 'POST', body }),
  patch: <T>(path: string, body?: unknown, options?: Opts) => api<T>(path, { ...options, method: 'PATCH', body }),
  put: <T>(path: string, body?: unknown, options?: Opts) => api<T>(path, { ...options, method: 'PUT', body }),
  delete: <T = void>(path: string, options?: Opts) => api<T>(path, { ...options, method: 'DELETE' }),
}
