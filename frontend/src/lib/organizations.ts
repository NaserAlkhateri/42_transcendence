// Organisation types, labels and client-side checks. They mirror backend/app/schemas/organizations.py;
// the backend stays authoritative. UI copy uses UK spelling (organisation, licence) per doc/UAE_MARKET.md.

import type { BadgeVariant } from '../components/ui'
import type { MemberRole } from '../auth/auth-context'
import type { LicenceDocument } from './licenceDocuments'
import { formatDate, labels, t } from '../i18n/core'
import type { FieldErrors } from './validation'

export type OrganizationKind = 'workshop' | 'dealership'
export type OrganizationStatus = 'pending' | 'approved' | 'rejected'

export const EMIRATES = [
  'Abu Dhabi', 'Dubai', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah',
] as const
export type Emirate = (typeof EMIRATES)[number]

export const KIND_LABELS: Record<OrganizationKind, string> = labels({ workshop: 'kind.workshop', dealership: 'kind.dealership' })

export const STATUS_LABELS: Record<OrganizationStatus, string> = labels({
  pending: 'orgStatus.pending',
  approved: 'orgStatus.approved',
  rejected: 'orgStatus.rejected',
})

/** The emirate's name in the current language. The API value stays the English name. */
export function emirateLabel(emirate: string): string {
  return (EMIRATES as readonly string[]).includes(emirate) ? t(`emirate.${emirate as Emirate}`) : emirate
}

export function emirateOptions(): { value: Emirate; label: string }[] {
  return EMIRATES.map((value) => ({ value, label: emirateLabel(value) }))
}

export const STATUS_BADGE: Record<OrganizationStatus, BadgeVariant> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
}

export interface Organization {
  id: string
  name: string
  kind: OrganizationKind
  registration_number: string
  emirate: Emirate | null
  status: OrganizationStatus
  rejection_reason: string | null
  approved_at: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
}

export interface OrganizationMember {
  membership_id: string
  user_id: string
  full_name: string
  email: string
  role: MemberRole
  status: 'active' | 'inactive'
}

export interface AdminOrganization extends Organization {
  member_count: number
  record_count: number
}

export interface AdminOrganizationDetail extends AdminOrganization {
  members: OrganizationMember[]
  documents: LicenceDocument[]
}

export interface OrganizationPage {
  items: AdminOrganization[]
  total: number
  page: number
  page_size: number
}

export interface OrganizationForm {
  name: string
  kind: OrganizationKind | ''
  registrationNumber: string
  emirate: Emirate | ''
}

export type OrganizationField = keyof OrganizationForm

export const EMPTY_ORGANIZATION_FORM: OrganizationForm = { name: '', kind: '', registrationNumber: '', emirate: '' }

/** Backend field names → form fields, for serverFieldErrors(). */
export const ORGANIZATION_SERVER_FIELDS: Record<string, OrganizationField> = {
  name: 'name',
  kind: 'kind',
  registration_number: 'registrationNumber',
  emirate: 'emirate',
}

const LICENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9/\- ]*$/
export const REASON_MIN_LENGTH = 5
export const REASON_MAX_LENGTH = 500

export function validateOrganization(form: OrganizationForm): FieldErrors<OrganizationField> {
  const errors: FieldErrors<OrganizationField> = {}
  const name = form.name.trim()
  const licence = form.registrationNumber.trim()
  if (name.length < 2) errors.name = t('validation.businessName')
  else if (name.length > 200) errors.name = t('validation.atMost', { count: 200 })
  if (!form.kind) errors.kind = t('validation.kind')
  if (licence.length < 3) errors.registrationNumber = t('validation.licence')
  else if (licence.length > 64) errors.registrationNumber = t('validation.atMost', { count: 64 })
  else if (!LICENCE_PATTERN.test(licence)) errors.registrationNumber = t('validation.licencePattern')
  if (!form.emirate) errors.emirate = t('validation.emirate')
  return errors
}

export function validateRejectionReason(reason: string): string | undefined {
  const value = reason.trim()
  if (value.length < REASON_MIN_LENGTH) return t('validation.reason')
  if (value.length > REASON_MAX_LENGTH) return t('validation.atMost', { count: REASON_MAX_LENGTH })
  return undefined
}

/** Request body for register/create, or only the changed fields for an edit. */
export function organizationPayload(form: OrganizationForm, original?: Organization): Record<string, string> {
  const values: Record<string, string> = {
    name: form.name.trim(),
    kind: form.kind,
    registration_number: form.registrationNumber.trim().toUpperCase(),
    emirate: form.emirate,
  }
  if (!original) return values
  return Object.fromEntries(
    Object.entries(values).filter(([key, value]) => value !== (original[key as keyof Organization] ?? '')),
  )
}

export function formFromOrganization(organization: Organization): OrganizationForm {
  return {
    name: organization.name,
    kind: organization.kind,
    registrationNumber: organization.registration_number,
    emirate: organization.emirate ?? '',
  }
}

/** "11 Apr 2026": day before month, as the UAE market guide asks. */
export function formatDay(iso: string | null): string {
  if (!iso) return '—'
  return formatDate(iso, 'day')
}
