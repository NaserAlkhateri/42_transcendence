// Types and helpers for GET /api/v1/vehicles/{vin}/timeline (backend/app/api/v1/vehicles.py).

import { formatDate, formatNumber, labels, t } from '../i18n/core'

export type RecordCategory = 'maintenance' | 'repair'
export type TimelineOrder = 'asc' | 'desc'
export type CorrectionReason = 'odometer' | 'service_date' | 'work_done' | 'category' | 'other'

export interface VehicleSummary {
  vin: string
  make: string | null
  model: string | null
  model_year: number | null
}

export interface VinDecode extends VehicleSummary {
  source: 'offline' | 'vpic'
  model_year_candidates: number[]
}

export interface TimelineRecord {
  id: string
  service_date: string
  created_at: string
  category: RecordCategory
  work_codes: string[]
  odometer_km: number
  organization_name: string
  is_mileage_flagged: boolean
  corrects_record_id: string | null
  /** What a correction fixed (null on records that are not corrections). */
  correction_reason: CorrectionReason | null
}

export interface VehicleTimeline {
  vin: string
  /** null: a valid VIN nobody has recorded yet (the page offers "Watch"). */
  vehicle: VehicleSummary | null
  records: TimelineRecord[]
  decoded: VinDecode
}

export const CATEGORY_LABELS: Record<RecordCategory, string> = labels({ maintenance: 'category.maintenance', repair: 'category.repair' })

export const CORRECTION_REASON_LABELS: Record<CorrectionReason, string> = labels({
  odometer: 'reason.odometer',
  service_date: 'reason.service_date',
  work_done: 'reason.work_done',
  category: 'reason.category',
  other: 'reason.other',
})

/** Keep each corrected original directly under the correction that replaces it (a chain stacks newest fix
 *  first), so the pair reads together whatever their dates. Everything else keeps the API's order. */
export function orderWithCorrections(records: TimelineRecord[]): TimelineRecord[] {
  const byId = new Map(records.map((record) => [record.id, record]))
  const correctedHere = new Set(records.map((record) => record.corrects_record_id).filter((id) => id && byId.has(id)))
  const ordered: TimelineRecord[] = []
  const place = (record: TimelineRecord) => {
    ordered.push(record)
    const original = record.corrects_record_id ? byId.get(record.corrects_record_id) : undefined
    if (original) place(original)
  }
  for (const record of records) if (!correctedHere.has(record.id)) place(record)
  return ordered
}

/** The page URL and the API share these query parameters, so a filtered timeline can be bookmarked or shared. */
export interface TimelineFilters {
  category: RecordCategory | ''
  flaggedOnly: boolean
  from: string
  to: string
  order: TimelineOrder
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function filtersFromParams(params: URLSearchParams): TimelineFilters {
  const category = params.get('category')
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  return {
    category: category === 'maintenance' || category === 'repair' ? category : '',
    flaggedOnly: params.get('flagged') === 'true',
    from: ISO_DATE.test(from) ? from : '',
    to: ISO_DATE.test(to) ? to : '',
    order: params.get('order') === 'asc' ? 'asc' : 'desc',
  }
}

/** Only non-default values, so the unfiltered timeline has a clean URL. */
export function filtersToParams(filters: TimelineFilters): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.category) params.set('category', filters.category)
  if (filters.flaggedOnly) params.set('flagged', 'true')
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  if (filters.order === 'asc') params.set('order', 'asc')
  return params
}

export function describeVehicle(vehicle: VehicleSummary | null): string | undefined {
  if (!vehicle) return undefined
  return [vehicle.model_year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || undefined
}

/** Service dates are calendar dates (YYYY-MM-DD): format in UTC so no time zone shifts them by a day. */
export function formatServiceDate(isoDate: string): string {
  return formatDate(isoDate, 'day')
}

/** 11/04/2026, the table format in doc/UAE_MARKET.md. A calendar date (YYYY-MM-DD) is shown as is; a
 *  timestamp is shown as its date in the UAE (UTC+4). */
export function formatTableDate(value: string): string {
  return formatDate(value, 'table', 'Asia/Dubai')
}

export function formatOdometer(km: number): string {
  return t('format.km', { km: formatNumber(km) })
}
