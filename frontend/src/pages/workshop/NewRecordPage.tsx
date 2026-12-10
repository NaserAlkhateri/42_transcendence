import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import { useAuth, type Membership } from '../../auth/auth-context'
import { RecordFieldset } from '../../components/RecordFieldset'
import { Alert, Button, Card, FormAlert, Select, TextField, useFocusFirstInvalid } from '../../components/ui'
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
import { useT } from '../../i18n/context'

/** /workshop/records/new: entity staff and admins append a service record for their approved organization. */
export function NewRecordPage() {
  const t = useT()
  useDocumentTitle(t('record.newTitle'))
  const { user } = useAuth()
  const organizations = user ? submittingOrganizations(user) : []

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1>{t('record.newTitle')}</h1>
        <p className="text-ink-600">
          {t('record.newIntro')}
        </p>
      </header>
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

/** Shown only when the user can submit for more than one organization. */
export function OrganizationPicker({ organizations, value, onChange, error, disabled }: {
  organizations: Membership[]; value: string; onChange: (id: string) => void; error?: string; disabled?: boolean
}) {
  const t = useT()
  if (organizations.length === 1) {
    return (
      <p className="text-sm text-ink-600">
        {t('record.organisationLine')} <span className="font-semibold text-ink-900">{organizations[0].organization_name}</span>
      </p>
    )
  }
  return (
    <Select label={t('record.organisation')} required placeholder={t('org.choose')} value={value} error={error} disabled={disabled}
      options={organizations.map((m) => ({ value: m.organization_id, label: m.organization_name }))}
      onChange={(event) => onChange(event.target.value)} />
  )
}

/** Success notice after a record or correction is saved, with the mileage-warning explanation when flagged. */
export function SavedNotice({ record, message, onDismiss }: { record: OrgRecord; message: string; onDismiss: () => void }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-3">
      <Alert variant="success" onDismiss={onDismiss}>
        {message} <bdi dir="ltr" className="font-mono">{record.vin}</bdi>.{' '}
        <Link to={`/vehicles/${record.vin}`} className="font-medium underline">{t('record.viewHistory')}</Link>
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
        <div className="mb-5"><SavedNotice record={saved} message={t('record.savedFor')} onDismiss={() => setSaved(undefined)} /></div>
      ) : null}
      <form ref={formRef} noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
        <FormAlert message={alert} />
        <OrganizationPicker organizations={organizations} value={organizationId} onChange={setOrganizationId} error={errors.organization} />
        <TextField label={t('vin.label')} required hint={t('record.vinHint')} dir="ltr"
          autoComplete="off" spellCheck={false} maxLength={40} value={vin} error={errors.vin}
          onChange={(event) => setVin(event.target.value)} />
        <RecordFieldset value={fields} onChange={setFields} errors={errors} today={today} />
        <Button type="submit" loading={busy} className="self-start">{t('record.save')}</Button>
      </form>
    </Card>
  )
}
