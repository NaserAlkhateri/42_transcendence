import { Select, TextField } from './ui'
import {
  KIND_LABELS,
  emirateOptions,
  type Emirate,
  type OrganizationField,
  type OrganizationForm,
  type OrganizationKind,
} from '../lib/organizations'
import type { FieldErrors } from '../lib/validation'
import { useT } from '../i18n/context'

/** The four organisation fields, shared by registration, the member edit form and the admin forms. */
export function OrganizationFields({ form, errors, onChange, licenceLocked = false }: {
  form: OrganizationForm
  errors: FieldErrors<OrganizationField>
  onChange: (form: OrganizationForm) => void
  /** Approved organisations keep the name, type and licence number the admin verified; only the emirate stays
   *  editable for their entity admins. Platform admins edit everything from the admin page. */
  licenceLocked?: boolean
}) {
  const t = useT()
  return (
    <>
      <TextField label={t('org.name')} autoComplete="organization" maxLength={200} required
        value={form.name} error={errors.name} disabled={licenceLocked}
        hint={licenceLocked ? t('org.identityLocked') : undefined}
        onChange={(event) => onChange({ ...form, name: event.target.value })} />
      <Select label={t('org.kind')} required placeholder={t('org.choose')} value={form.kind} error={errors.kind}
        disabled={licenceLocked} hint={licenceLocked ? t('org.identityLocked') : undefined}
        options={(Object.keys(KIND_LABELS) as OrganizationKind[]).map((kind) => ({ value: kind, label: KIND_LABELS[kind] }))}
        onChange={(event) => onChange({ ...form, kind: event.target.value as OrganizationKind })} />
      <TextField label={t('org.licence')} maxLength={64} required spellCheck={false} dir="ltr"
        value={form.registrationNumber} error={errors.registrationNumber} disabled={licenceLocked}
        hint={licenceLocked ? t('org.licenceLocked') : t('org.licenceHint')}
        onChange={(event) => onChange({ ...form, registrationNumber: event.target.value })} />
      <Select label={t('org.emirate')} required placeholder={t('org.choose')} value={form.emirate} error={errors.emirate}
        options={emirateOptions()}
        onChange={(event) => onChange({ ...form, emirate: event.target.value as Emirate })} />
    </>
  )
}
