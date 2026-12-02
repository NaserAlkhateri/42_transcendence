// Platform-admin review (HA-05): the mileage-flagged records queue, the corrections (dispute) trail and the audit
// log. Types mirror backend/app/schemas/admin_review.py; the backend stays authoritative. Every screen here only
// reads history: nothing in this module sends a change.

import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { errorMessage, http } from './api'
import { EMIRATES } from './organizations'
import type { CorrectionReason, RecordCategory } from './timeline'
import { parseVinFragment } from './vin'

export const REVIEW_PAGE_SIZE = 20

export type FlagType = 'rollback' | 'backdated'

export interface FlagCorrection {
  id: string
  service_date: string
  odometer_km: number
  correction_reason: CorrectionReason
  is_mileage_flagged: boolean
  created_at: string
}

export interface FlaggedRecord {
  id: string
  vin: string
  make: string | null
  model: string | null
  model_year: number | null
  service_date: string
  created_at: string
  category: RecordCategory
  work_codes: string[]
  odometer_km: number
  organization_id: string | null
  organization_name: string
  emirate: string | null
  staff_name: string
  notes: string | null
  corrects_record_id: string | null
  correction_reason: CorrectionReason | null
  earlier_max_km: number | null
  later_min_km: number | null
  flag_reasons: FlagType[]
  corrected_by: FlagCorrection | null
}

export interface RecordVersion {
  id: string
  service_date: string
  category: RecordCategory
  work_codes: string[]
  odometer_km: number
  is_mileage_flagged: boolean
  created_at: string
  staff_name: string
}

export interface CorrectionItem {
  id: string
  vin: string
  make: string | null
  model: string | null
  model_year: number | null
  organization_id: string | null
  organization_name: string
  emirate: string | null
  correction_reason: CorrectionReason
  created_at: string
  corrected_by_id: string | null
  original: RecordVersion
  correction: RecordVersion
}

export interface AuditEvent {
  id: string
  created_at: string
  actor_id: string | null
  actor_label: string
  action: string
  target_type: string
  target_id: string
  details: Record<string, unknown>
}

export interface AuditOptions {
  actions: string[]
  target_types: string[]
}

export interface ReviewPage<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

export const FLAG_TYPE_LABELS: Record<FlagType, string> = {
  rollback: 'Lower than an earlier reading',
  backdated: 'Higher than a later reading',
}

// --- filters in the address ---------------------------------------------------------------------------------------

/** How each filter is read from the address: free text, a date, or one of a fixed list. URL and API share names. */
export type FilterSpec = Record<string, 'text' | 'date' | readonly string[]>

export type Filters<S extends FilterSpec> = Record<keyof S & string, string>

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export const FLAG_FILTERS = {
  vin: 'text',
  organization: 'text',
  emirate: EMIRATES,
  date_from: 'date',
  date_to: 'date',
  flag_type: ['rollback', 'backdated'],
  corrected: ['true', 'false'],
  record_type: ['original', 'correction'],
  order: ['asc'],
} as const satisfies FilterSpec

export const CORRECTION_FILTERS = {
  vin: 'text',
  organization: 'text',
  emirate: EMIRATES,
  date_from: 'date',
  date_to: 'date',
  reason: ['odometer', 'service_date', 'work_done', 'category', 'other'],
  original_flagged: ['true', 'false'],
} as const satisfies FilterSpec

export const AUDIT_FILTERS = {
  q: 'text',
  actor: 'text',
  action: 'text',
  target_type: 'text',
  date_from: 'date',
  date_to: 'date',
} as const satisfies FilterSpec

export function emptyFilters<S extends FilterSpec>(spec: S): Filters<S> {
  return Object.fromEntries(Object.keys(spec).map((key) => [key, ''])) as Filters<S>
}

/** Filters from the address. Values that could never be valid (an unknown emirate, a malformed date) are dropped,
 *  so a hand-edited link shows the unfiltered list instead of an error. */
export function filtersFromParams<S extends FilterSpec>(spec: S, params: URLSearchParams): Filters<S> {
  const filters = emptyFilters(spec)
  for (const [key, kind] of Object.entries(spec)) {
    const value = (params.get(key) ?? '').trim()
    const ok = kind === 'text' ? true : kind === 'date' ? ISO_DATE.test(value) : kind.includes(value)
    filters[key as keyof S & string] = ok ? value : ''
  }
  return filters
}

export function pageFromParams(params: URLSearchParams): number {
  const page = Number(params.get('page'))
  return Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1
}

/** Only non-empty filters, and the page when it is not the first, so the unfiltered list has a clean address. */
export function filtersToParams(filters: Record<string, string>, page = 1): URLSearchParams {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (value.trim()) params.set(key, value.trim())
  if (page > 1) params.set('page', String(page))
  return params
}

export function reviewApiPath(base: string, filters: Record<string, string>, page: number): string {
  const params = filtersToParams(filters)
  params.set('page', String(page))
  params.set('page_size', String(REVIEW_PAGE_SIZE))
  return `${base}?${params}`
}

export function hasFilters(filters: Record<string, string>): boolean {
  return Object.entries(filters).some(([key, value]) => key !== 'order' && value.trim() !== '')
}

export type ReviewFieldErrors = Partial<Record<'vin' | 'date_to', string>>

/** The checks the browser can make before asking the server, which repeats them. */
export function validateReviewFilters(filters: Record<string, string>): ReviewFieldErrors {
  const errors: ReviewFieldErrors = {}
  if (filters.vin?.trim()) {
    const vin = parseVinFragment(filters.vin)
    if (!vin.ok) errors.vin = vin.error
  }
  if (filters.date_from && filters.date_to && filters.date_from > filters.date_to) {
    errors.date_to = 'Choose a date on or after the start date.'
  }
  return errors
}

// --- formats --------------------------------------------------------------------------------------------------------

/** 11/04/2026, 13:05 in UAE time: the table date format of doc/UAE_MARKET.md plus a 24-hour time. */
export function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
    timeZone: 'Asia/Dubai',
  })
}

/** A short, readable rendering of one audit detail value. */
export function formatDetailValue(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'string') return value
  if (Array.isArray(value) && value.length === 2 && value.every((item) => typeof item !== 'object' || item === null)) {
    return `${String(value[0])} → ${String(value[1])}` // the [old, new] pairs of a "changes" entry
  }
  return JSON.stringify(value)
}

/** "changes": {...} reads better as one line per changed field. */
export function auditDetailLines(details: Record<string, unknown>): [string, string][] {
  const lines: [string, string][] = []
  for (const [key, value] of Object.entries(details)) {
    if (key === 'changes' && value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [field, change] of Object.entries(value)) lines.push([field, formatDetailValue(change)])
    } else {
      lines.push([key, formatDetailValue(value)])
    }
  }
  return lines
}

const count = new Intl.NumberFormat('en-GB')

export function describeShown(page: number, pageSize: number, total: number, shown: number, what: string): string {
  const first = (page - 1) * pageSize + 1
  const range = shown <= 1 ? count.format(first) : `${count.format(first)}–${count.format(first + shown - 1)}`
  return `Showing ${range} of ${count.format(total)} ${what}`
}

// --- loading --------------------------------------------------------------------------------------------------------

type Loaded<T> = { key: string; data: T } | { key: string; error: string }

/** GET `path` (undefined: don't load). Keeps the previous answer on screen while the next one loads. */
export function useAdminGet<T>(path: string | undefined): {
  data?: T
  error?: string
  loading: boolean
  reload: () => void
} {
  const [reloads, setReloads] = useState(0)
  const [result, setResult] = useState<Loaded<T>>()
  const key = path ? `${reloads}:${path}` : undefined

  useEffect(() => {
    if (!path) return
    const requestKey = `${reloads}:${path}`
    const controller = new AbortController()
    http
      .get<T>(path, { signal: controller.signal })
      .then((data) => setResult({ key: requestKey, data }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ key: requestKey, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [path, reloads])

  const current = result?.key === key ? result : undefined
  const shown = current ?? result
  return {
    data: shown && 'data' in shown ? shown.data : undefined,
    error: current && 'error' in current ? current.error : undefined,
    loading: !!key && !current,
    reload: () => setReloads((value) => value + 1),
  }
}

/** The filters and page live in the address, so a filtered list can be bookmarked, shared and revisited.
 *  `fixed` parameters (such as the view) are kept whatever the filters. */
export function useAddressFilters<S extends FilterSpec>(spec: S, fixed: Record<string, string> = {}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = filtersFromParams(spec, searchParams)
  const page = pageFromParams(searchParams)
  const errors = validateReviewFilters(filters)
  const search = (next: Filters<S>, nextPage = 1) => filtersToParams({ ...fixed, ...next }, nextPage)
  return {
    filters,
    page,
    errors,
    blocked: Object.keys(errors).length > 0,
    /** Remount key for the filter form: back/forward and Clear show the address's filters again. */
    formKey: searchParams.toString(),
    go: (next: Filters<S>, nextPage = 1) => setSearchParams(search(next, nextPage)),
    pageSearch: (nextPage: number) => `?${search(filters, nextPage)}`,
  }
}
