import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { useAuth, type User } from '../../auth/auth-context'
import { LegalNotice } from '../../components/LegalNotice'
import { DocumentPicker, DocumentProgress } from '../../components/LicenceDocuments'
import { OrganizationFields } from '../../components/OrganizationFields'
import { Alert, Button, Card, FormAlert, useFocusFirstInvalid } from '../../components/ui'
import { errorMessage, http, serverFieldErrors } from '../../lib/api'
import { uploadDocuments, validateDocuments } from '../../lib/licenceDocuments'
import {
  EMPTY_ORGANIZATION_FORM,
  ORGANIZATION_SERVER_FIELDS,
  organizationPayload,
  validateOrganization,
  type Organization,
  type OrganizationField,
} from '../../lib/organizations'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import type { FieldErrors } from '../../lib/validation'
import { useT } from '../../i18n/context'

/** /organizations/register: a workshop or dealership applies to join. It stays pending until reviewed. */
export function RegisterOrganizationPage() {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const t = useT()
  useDocumentTitle(t('org.registerTitle'))
  const { user, setUser } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState(EMPTY_ORGANIZATION_FORM)
  const [errors, setErrors] = useState<FieldErrors<OrganizationField>>({})
  const [alert, setAlert] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [progress, setProgress] = useState<number>()

  if (user?.role === 'platform_admin') {
    return (
      <section className="mx-auto flex w-full max-w-xl flex-col gap-4">
        <h1>{t('org.registerTitle')}</h1>
        <Alert variant="info">
          {t('org.adminsAddBefore')}<Link className="underline" to="/admin/organizations">{t('org.adminsAddLink')}</Link>{t('org.adminsAddAfter')}
        </Alert>
      </section>
    )
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setAlert(undefined)
    const clientErrors = validateOrganization(form)
    setErrors(clientErrors)
    focusInvalid()
    if (Object.keys(clientErrors).length) return

    setBusy(true)
    try {
      const fileIssue = await validateDocuments(files)
      if (fileIssue) { setAlert(fileIssue); return }
      const organization = await http.post<Organization>('/organizations', organizationPayload(form))
      let documentUploadIssue: string | undefined
      try {
        if (files.length) {
          setProgress(0)
          await uploadDocuments(organization.id, files, setProgress)
        }
      } catch (error) {
        documentUploadIssue = t('org.uploadIssue', { error: errorMessage(error) })
      }
      // A saved registration must lead to its organisation even if upload or profile refresh fails.
      await http.get<User>('/me').then(setUser).catch(() => {})
      navigate(`/organizations/${organization.id}`, { replace: true, state: { documentUploadIssue } })
    } catch (error) {
      setErrors(serverFieldErrors(error, ORGANIZATION_SERVER_FIELDS))
      focusInvalid()
      setAlert(errorMessage(error))
    } finally {
      setBusy(false)
      setProgress(undefined)
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <div>
        <h1>{t('org.registerTitle')}</h1>
        <p className="mt-2 text-ink-600">
          {t('org.registerIntro')}
        </p>
      </div>
      <Card>
        <form ref={formRef} noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          <FormAlert message={alert} />
          <OrganizationFields form={form} errors={errors} onChange={setForm} />
          <DocumentPicker files={files} onChange={setFiles} disabled={busy} />
          <DocumentProgress percent={progress} />
          <LegalNotice action={t('org.registering')} />
          <Button type="submit" loading={busy}>{t('org.submit')}</Button>
        </form>
      </Card>
    </section>
  )
}
