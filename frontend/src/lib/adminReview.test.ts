import { describe, expect, it } from 'vitest'

import {
  AUDIT_FILTERS,
  FLAG_FILTERS,
  auditDetailLines,
  describeShown,
  filtersFromParams,
  filtersToParams,
  formatDateTime,
  hasFilters,
  pageFromParams,
  reviewApiPath,
  validateReviewFilters,
} from './adminReview'

describe('admin review filters in the address', () => {
  it('keeps valid values and drops ones that can never be valid', () => {
    const params = new URLSearchParams(
      'vin=jn8&emirate=Texas&date_from=2026-04-11&date_to=11/04/2026&flag_type=rollback&corrected=maybe&page=2',
    )
    expect(filtersFromParams(FLAG_FILTERS, params)).toEqual({
      vin: 'jn8', organization: '', emirate: '', date_from: '2026-04-11', date_to: '', flag_type: 'rollback',
      corrected: '', record_type: '', order: '',
    })
    expect(filtersFromParams(FLAG_FILTERS, new URLSearchParams('emirate=Ras Al Khaimah')).emirate).toBe('Ras Al Khaimah')
  })

  it('reads the page and ignores nonsense', () => {
    expect(pageFromParams(new URLSearchParams('page=3'))).toBe(3)
    for (const value of ['0', '-1', '1.5', 'abc', '100001']) expect(pageFromParams(new URLSearchParams(`page=${value}`))).toBe(1)
  })

  it('writes only the filters in use, and the page after the first', () => {
    expect(filtersToParams({ q: ' approved ', actor: '', action: '' }).toString()).toBe('q=approved')
    expect(filtersToParams({ q: '' }, 2).toString()).toBe('page=2')
    expect(reviewApiPath('/admin/audit-events', { q: 'gulf', actor: '' }, 3))
      .toBe('/admin/audit-events?q=gulf&page=3&page_size=20')
  })

  it('treats the sort order as a view setting, not a filter', () => {
    expect(hasFilters({ order: 'asc', vin: '' })).toBe(false)
    expect(hasFilters({ order: '', vin: 'JN8' })).toBe(true)
    expect(Object.keys(AUDIT_FILTERS)).toEqual(['q', 'actor', 'action', 'target_type', 'date_from', 'date_to'])
  })

  it('checks the VIN and the date range before asking the server', () => {
    expect(validateReviewFilters({ vin: 'JN8 AY2' })).toEqual({})
    expect(validateReviewFilters({ vin: 'OOO' }).vin).toMatch(/never contains I, O or Q/)
    expect(validateReviewFilters({ date_from: '2026-04-12', date_to: '2026-04-11' }).date_to)
      .toBe('Choose a date on or after the start date.')
    expect(validateReviewFilters({ date_from: '2026-04-11', date_to: '2026-04-11' })).toEqual({})
  })
})

describe('admin review formats', () => {
  it('shows times in the UAE, day before month', () => {
    expect(formatDateTime('2026-04-10T21:05:00Z')).toBe('11/04/2026, 01:05')
  })

  it('describes the rows shown', () => {
    expect(describeShown(1, 20, 1, 1, 'audit events')).toBe('Showing 1 of 1 audit events')
    expect(describeShown(2, 20, 1234, 20, 'audit events')).toBe('Showing 21–40 of 1,234 audit events')
  })

  it('lists audit details one line per field, with changes as old → new', () => {
    expect(auditDetailLines({
      changes: { status: ['pending', 'approved'], full_name: ['Mariam', 'Mariam Al Hashimi'] },
      reason: 'Trade licence expired',
      count: 3,
      memberships: [{ role: 'entity_admin' }],
      key_prefix: null,
    })).toEqual([
      ['status', 'pending → approved'],
      ['full_name', 'Mariam → Mariam Al Hashimi'],
      ['reason', 'Trade licence expired'],
      ['count', '3'],
      ['memberships', '[{"role":"entity_admin"}]'],
      ['key_prefix', '—'],
    ])
  })
})
