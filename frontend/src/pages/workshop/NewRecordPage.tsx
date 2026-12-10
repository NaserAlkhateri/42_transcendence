import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { useAuth, type Membership } from '../../auth/auth-context'
import { FormSection, RecordFieldset } from '../../components/RecordFieldset'
import {
  Alert,
  Button,
  Card,
  FormAlert,
  Icon,
  PageHeader,
  Select,
  TextField,
  VinPlate,
  useFocusFirstInvalid,
} from '../../components/ui'
import { errorMessage, http } from '../../lib/api'
import {
  blankRecordFields,
  recordFieldErrors,
  recordFieldsBody,
  submittingOrganizations,
  uaeToday,
  validateRecordForm,
  type OrgRecord,
  type RecordField,
  type RecordSubmission,
} from '../../lib/records'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import type { FieldErrors } from '../../lib/validation'
import { parseVin } from '../../lib/vin'
import { useT } from '../../i18n/context'

/** /workshop/records/new: entity staff and admins append a service record for their approved organization. */
export function NewRecordPage() {
  const t = useT()
  useDocumentTitle(t('record.newTitle'))
  const { user } = useAuth()
  const organizations = user ? submittingOrganizations(user) : []

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader title={t('record.newTitle')} description={t('record.newIntro')}
        meta={organizations.length === 1 ? <OrganizationLine name={organizations[0].organization_name} /> : undefined} />
      {organizations.length > 0 ? <RecordFormCard organizations={organizations} /> : <AwaitingApproval />}
    </section>
  )
}

export function AwaitingApproval() {
  const t = useT()
  return (
    <Alert variant="info" title={t('record.awaitingTitle')}>
      {t('record.awaitingBody')}
    </Alert>
  )
}

/** "Organisation: Falcon Bay Auto Care" as a quiet chip: who the work is recorded for, when there is no choice. */
export function OrganizationLine({ name }: { name: string }) {
  const t = useT()
  return (
    <p className="inline-flex max-w-full items-center gap-2 rounded-full border border-ink-200 bg-white py-1 pe-3 ps-1 text-sm text-ink-600">
      <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
        <Icon name="building" size={14} />
      </span>
      {t('record.organisationLine')} <span className="min-w-0 truncate font-semibold text-ink-900">{name}</span>
    </p>
  )
}

/** The organisation choice, shown only when the user can submit for more than one. With exactly one, the page
 *  header shows it as context instead (OrganizationLine). */
export function OrganizationPicker({ organizations, value, onChange, error, disabled, className }: {
  organizations: Membership[]; value: string; onChange: (id: string) => void; error?: string; disabled?: boolean; className?: string
}) {
  const t = useT()
  if (organizations.length < 2) return null
  return (
    <Select label={t('record.organisation')} required placeholder={t('org.choose')} value={value} error={error} disabled={disabled}
      className={className}
      options={organizations.map((m) => ({ value: m.organization_id, label: m.organization_name }))}
      onChange={(event) => onChange(event.target.value)} />
  )
}

/** The viewport widths below which a result set shows as cards. Below lg the content column is at most ~720px (a
 *  phone, or a tablet beside the sidebar), too narrow for a results table, which would hide its last columns behind
 *  a sideways scroll. A table with many columns (the record search) needs xl. */
const COMPACT_BELOW = { lg: '(width < 64rem)', xl: '(width < 80rem)' } as const
type CompactBelow = keyof typeof COMPACT_BELOW

function mediaStore(query: string) {
  return {
    subscribe(onChange: () => void): () => void {
      if (typeof window.matchMedia !== 'function') return () => undefined
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    matches: () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
  }
}

const COMPACT_STORES = { lg: mediaStore(COMPACT_BELOW.lg), xl: mediaStore(COMPACT_BELOW.xl) }

// A shadow at each edge that still has columns to scroll to. The two white "covers" scroll with the table
// (background-attachment: local) and hide a shadow once its edge is reached, so it works in both directions.
// [&>div] is the Table's own scroll box. One literal, so Tailwind finds the whole class.
const SCROLL_SHADOWS = '[&>div]:[background:linear-gradient(90deg,var(--color-white)_40%,transparent)_0_0/3rem_100%_no-repeat_local,linear-gradient(270deg,var(--color-white)_40%,transparent)_100%_0/3rem_100%_no-repeat_local,radial-gradient(farthest-side_at_0_50%,color-mix(in_oklab,var(--color-ink-900)_32%,transparent),transparent)_0_0/1.25rem_100%_no-repeat_scroll,radial-gradient(farthest-side_at_100%_50%,color-mix(in_oklab,var(--color-ink-900)_32%,transparent),transparent)_100%_0/1.25rem_100%_no-repeat_scroll,var(--color-white)]'

/** A result set as a table on wide screens and as a stacked list of cards below `compactBelow`. Only one of them is
 *  rendered, so each row's controls exist once. Where the table is still wider than its box, edge shadows show that
 *  it scrolls. Without matchMedia (tests) it is the table. */
export function ResultsView({ table, list, compactBelow = 'lg' }: {
  table: () => ReactNode
  list: () => ReactNode
  compactBelow?: CompactBelow
}) {
  const store = COMPACT_STORES[compactBelow]
  const compact = useSyncExternalStore(store.subscribe, store.matches, () => false)
  return compact ? <>{list()}</> : <div className={SCROLL_SHADOWS}>{table()}</div>
}

/** Success notice after a record or correction is saved, with the mileage-warning explanation when flagged. It takes
 *  the focus when it appears: the Save button is at the bottom of a long form, so this brings the answer into view
 *  and has it read out. */
export function SavedNotice({ record, message, onDismiss }: { record: OrgRecord; message: string; onDismiss: () => void }) {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.focus()
  }, [record])
  return (
    <div ref={ref} tabIndex={-1} className="flex flex-col gap-3 outline-none">
      <Alert variant="success" onDismiss={onDismiss}>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {message} <VinPlate vin={record.vin} size="sm" />
        </p>
        <Link to={`/vehicles/${record.vin}`} className="mt-1.5 inline-block font-semibold underline underline-offset-2 hover:text-success-700">
          {t('record.viewHistory')}
        </Link>
      </Alert>
      {record.is_mileage_flagged ? (
        <Alert variant="warning">
          {t('record.flagged')}
        </Alert>
      ) : null}
    </div>
  )
}

function RecordFormCard({ organizations }: { organizations: Membership[] }) {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const t = useT()
  const [organizationId, setOrganizationId] = useState(organizations.length === 1 ? organizations[0].organization_id : '')
  const [vin, setVin] = useState('')
  const [fields, setFields] = useState(() => blankRecordFields(uaeToday()))
  const [errors, setErrors] = useState<FieldErrors<RecordField | 'notes' | 'organization'>>({})
  const [alert, setAlert] = useState<string>()
  const [saved, setSaved] = useState<OrgRecord>()
  const [busy, setBusy] = useState(false)
  const today = uaeToday()
  // The VIN as it will be stored (separators removed, upper case), once it is a valid one.
  const preview = parseVin(vin)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setAlert(undefined)
    const checked = validateRecordForm({ ...fields, vin }, today)
    const clientErrors = { ...checked.errors, ...(organizationId ? {} : { organization: t('record.chooseOrg') }) }
    setErrors(clientErrors)
    focusInvalid()
    if (Object.keys(clientErrors).length > 0 || !checked.vin) return

    const body: RecordSubmission = { vin: checked.vin, ...recordFieldsBody(fields) }
    setBusy(true)
    try {
      setSaved(await http.post<OrgRecord>(`/organizations/${organizationId}/records`, body))
      setVin('')
      setFields(blankRecordFields(fields.serviceDate))
    } catch (failure) {
      const fieldErrors = recordFieldErrors(failure)
      setErrors(fieldErrors)
      focusInvalid()
      if (Object.keys(fieldErrors).length === 0) setAlert(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      {saved ? (
        <div className="mb-6"><SavedNotice record={saved} message={t('record.savedFor')} onDismiss={() => setSaved(undefined)} /></div>
      ) : null}
      <form ref={formRef} noValidate onSubmit={onSubmit}>
        {alert ? <div className="mb-6"><FormAlert message={alert} /></div> : null}
        <div className="divide-y divide-ink-100">
          {organizations.length > 1 ? (
            <div className="pb-6">
              <OrganizationPicker organizations={organizations} value={organizationId} onChange={setOrganizationId}
                error={errors.organization} className="sm:max-w-sm" />
            </div>
          ) : null}
          <FormSection title={t('record.sectionVehicle')} icon="car" level={2}>
            <div className="flex flex-col gap-3 sm:max-w-md">
              <TextField label={t('vin.label')} required hint={t('record.vinHint')} dir="ltr"
                autoComplete="off" spellCheck={false} maxLength={40} value={vin} error={errors.vin}
                onChange={(event) => {
                  setVin(event.target.value)
                  // A fixed VIN drops its old error at once: it must not sit above "Will be saved as".
                  if (errors.vin && parseVin(event.target.value).ok) {
                    setErrors((current) => {
                      const next = { ...current }
                      delete next.vin
                      return next
                    })
                  }
                }} />
              {preview.ok ? (
                <p className="flex flex-wrap items-center gap-2 text-sm text-ink-600">
                  {t('record.vinPreview')} <VinPlate vin={preview.vin} size="sm" />
                </p>
              ) : null}
            </div>
          </FormSection>
          <RecordFieldset value={fields} onChange={setFields} errors={errors} today={today} />
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-ink-100 pt-5">
          <Button type="submit" loading={busy}>{t('record.save')}</Button>
        </div>
      </form>
    </Card>
  )
}
