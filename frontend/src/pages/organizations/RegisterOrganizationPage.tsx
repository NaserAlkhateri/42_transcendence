import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { useAuth, type User } from '../../auth/auth-context'
import { LegalNotice } from '../../components/LegalNotice'
import { DocumentPicker, DocumentProgress } from '../../components/LicenceDocuments'
import { OrganizationFields } from '../../components/OrganizationFields'
import { Alert, Button, FormAlert, PageHeader, useFocusFirstInvalid } from '../../components/ui'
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
      <section className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <PageHeader title={t('org.registerTitle')} />
        <Alert variant="info">
          {t('org.adminsAddBefore')}<Link className="font-semibold underline" to="/admin/organizations">{t('org.adminsAddLink')}</Link>{t('org.adminsAddAfter')}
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
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <PageHeader title={t('org.registerTitle')} description={t('org.registerIntro')} />
      {/* The steps sit beside the form only from xl (next to the sidebar, narrower screens leave the form too little
          room); the form's own layout follows its width, not the window's. */}
      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_17rem]">
        <form ref={formRef} noValidate onSubmit={onSubmit} className="@container min-w-0 rounded-card border border-ink-200 bg-white">
          {alert ? <div className="px-5 pt-5 sm:px-8 sm:pt-7"><FormAlert message={alert} /></div> : null}
          <FormSection title={t('org.aboutBusiness')} hint={t('org.aboutBusinessHint')}>
            <div className="grid gap-x-4 gap-y-5 @[34rem]:grid-cols-2">
              <OrganizationFields form={form} errors={errors} onChange={setForm} />
            </div>
          </FormSection>
          <FormSection title={t('org.supportingDocs')} hint={t('org.supportingDocsHint')} divided>
            <div className="flex flex-col gap-4">
              <DocumentPicker files={files} onChange={setFiles} disabled={busy} />
              <DocumentProgress percent={progress} />
            </div>
          </FormSection>
          <div className="flex flex-col gap-4 rounded-b-card border-t border-ink-200 bg-ink-50 px-5 py-5 sm:px-8 @[40rem]:flex-row @[40rem]:items-center @[40rem]:justify-between @[40rem]:gap-6">
            <div className="min-w-0 max-w-md flex-1"><LegalNotice action={t('org.registering')} /></div>
            <Button type="submit" size="lg" loading={busy} className="shrink-0 @max-[40rem]:w-full">{t('org.submit')}</Button>
          </div>
        </form>
        <NextSteps />
      </div>
    </section>
  )
}

/** One part of the registration form: an h2 with a line of guidance, then its fields. */
function FormSection({ title, hint, divided = false, children }: { title: string; hint: string; divided?: boolean; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={divided ? 'border-t border-ink-100 px-5 py-6 sm:px-8 sm:py-7' : 'px-5 py-6 sm:px-8 sm:py-7'}>
      <h2 id={id} className="text-lg leading-7">{title}</h2>
      <p className="mt-1 text-sm text-ink-600">{hint}</p>
      <div className="mt-5">{children}</div>
    </section>
  )
}

/** What happens after "Submit for review": three real steps, so they are numbered. */
function NextSteps() {
  const t = useT()
  const id = useId()
  const steps = [
    { title: t('org.step1'), body: t('org.step1Body') },
    { title: t('org.step2'), body: t('org.step2Body') },
    { title: t('org.step3'), body: t('org.step3Body') },
  ]
  return (
    <aside aria-labelledby={id} className="xl:sticky xl:top-24 xl:pt-2">
      <h2 id={id} className="text-base leading-6">{t('org.nextSteps')}</h2>
      <ol className="mt-4 flex flex-col">
        {steps.map((step, index) => (
          <li key={step.title} className="relative flex gap-3 pb-6 last:pb-0">
            {index < steps.length - 1 ? <span aria-hidden="true" className="absolute start-3.5 top-8 bottom-1 w-px bg-ink-300" /> : null}
            <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-800 ring-1 ring-inset ring-brand-200 tabular-nums">
              {index + 1}
            </span>
            <div className="min-w-0 pt-0.5">
              <p className="text-sm font-semibold text-ink-900">{step.title}</p>
              <p className="mt-0.5 text-sm text-ink-600">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </aside>
  )
}
