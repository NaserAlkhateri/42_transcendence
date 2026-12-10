import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useLocation, useParams } from 'react-router-dom'

import { useAuth, type User } from '../../auth/auth-context'
import { EntityDocuments } from '../../components/LicenceDocuments'
import { MembersPanel } from '../../components/MembersPanel'
import { OrganizationFields } from '../../components/OrganizationFields'
import { Alert, Badge, Button, Card, FormAlert, Spinner, useFocusFirstInvalid } from '../../components/ui'
import { ApiError, errorMessage, http, serverFieldErrors } from '../../lib/api'
import {
  KIND_LABELS,
  emirateLabel,
  ORGANIZATION_SERVER_FIELDS,
  STATUS_BADGE,
  STATUS_LABELS,
  formFromOrganization,
  formatDay,
  organizationPayload,
  validateOrganization,
  type Organization,
  type OrganizationField,
} from '../../lib/organizations'
import { ROLE_LABELS } from '../../lib/roles'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import type { FieldErrors } from '../../lib/validation'
import { t as translate } from '../../i18n/core'
import { useT } from '../../i18n/context'
import { LtrText } from '../../i18n/LtrText'

/** /organizations/:id: members see their organisation's status; its entity admins keep the details current
 * and resubmit after a rejection. */
export function OrganizationPage() {
  const { id = '' } = useParams()
  const { state } = useLocation()
  const { user } = useAuth()
  const t = useT()
  const [organization, setOrganization] = useState<Organization>()
  const [loadError, setLoadError] = useState<string>()
  useDocumentTitle(organization?.name ?? t('org.title'))

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setOrganization(await http.get<Organization>(`/organizations/${id}`, { signal }))
      setLoadError(undefined)
    } catch (error) {
      if (signal?.aborted) return
      setLoadError(
        error instanceof ApiError && (error.status === 403 || error.status === 404)
          ? translate('org.notFound')
          : errorMessage(error),
      )
    }
  }, [id])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  if (loadError) {
    return <section className="mx-auto w-full max-w-2xl"><h1 className="mb-4">{t('org.title')}</h1><Alert variant="danger">{loadError}</Alert></section>
  }
  if (!organization || !user) {
    return <div className="flex justify-center text-ink-600"><Spinner label={t('org.loading')} /></div>
  }

  const membership = user.memberships.find((m) => m.organization_id === organization.id && m.status === 'active')
  const isEntityAdmin = membership?.role === 'entity_admin'

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1>{organization.name}</h1>
        <Badge variant={STATUS_BADGE[organization.status]}>{STATUS_LABELS[organization.status]}</Badge>
      </div>

      <StatusNotice organization={organization} />
      {state?.documentUploadIssue ? <Alert variant="warning">{state.documentUploadIssue}</Alert> : null}

      <Card title={t('org.details')}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-ink-500">{t('org.type')}</dt><dd>{KIND_LABELS[organization.kind]}</dd>
          <dt className="text-ink-500">{t('org.tradeLicence')}</dt><dd className="font-mono"><LtrText>{organization.registration_number}</LtrText></dd>
          <dt className="text-ink-500">{t('org.emirate')}</dt><dd>{organization.emirate ? emirateLabel(organization.emirate) : '—'}</dd>
          <dt className="text-ink-500">{t('org.registered')}</dt><dd>{formatDay(organization.created_at)}</dd>
          {organization.approved_at ? <><dt className="text-ink-500">{t('org.approved')}</dt><dd>{formatDay(organization.approved_at)}</dd></> : null}
          {membership ? <><dt className="text-ink-500">{t('org.yourRole')}</dt><dd>{ROLE_LABELS[membership.role]}</dd></> : null}
        </dl>
      </Card>

      {isEntityAdmin ? (
        <EditOrganization key={organization.updated_at} organization={organization} onSaved={setOrganization} />
      ) : null}
      {isEntityAdmin ? <EntityDocuments key={organization.id} id={organization.id} canRemove={organization.status !== 'approved'} /> : null}

      {isEntityAdmin && organization.status === 'approved' ? <MembersPanel organizationId={organization.id} /> : null}
      {isEntityAdmin && organization.status !== 'approved' ? (
        <Alert variant="info">{t('org.addTeamLater')}</Alert>
      ) : null}
    </section>
  )
}

function StatusNotice({ organization }: { organization: Organization }) {
  const t = useT()
  if (organization.status === 'pending') {
    return (
      <Alert variant="warning" title={t('org.awaiting')}>
        {t('org.awaitingBody')}
      </Alert>
    )
  }
  if (organization.status === 'rejected') {
    return (
      <Alert variant="danger" title={t('org.rejected')}>
        <p>{organization.rejection_reason}</p>
        <p className="mt-1">{t('org.rejectedBody')}</p>
      </Alert>
    )
  }
  return null
}

function EditOrganization({ organization, onSaved }: { organization: Organization; onSaved: (o: Organization) => void }) {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const { setUser } = useAuth()
  const t = useT()
  const [form, setForm] = useState(formFromOrganization(organization))
  const [errors, setErrors] = useState<FieldErrors<OrganizationField>>({})
  const [alert, setAlert] = useState<string>()
  const [status, setStatus] = useState<string>()
  const [busy, setBusy] = useState(false)
  const isRejected = organization.status === 'rejected'

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setAlert(undefined)
    setStatus(undefined)
    const clientErrors = validateOrganization(form)
    setErrors(clientErrors)
    focusInvalid()
    if (Object.keys(clientErrors).length) return

    setBusy(true)
    try {
      const changes = organizationPayload(form, organization)
      let saved = organization
      if (Object.keys(changes).length) saved = await http.patch<Organization>(`/organizations/${organization.id}`, changes)
      if (isRejected) saved = await http.post<Organization>(`/organizations/${organization.id}/resubmit`)
      setUser(await http.get<User>('/me'))  // organisation name/status also show in the nav and profile
      onSaved(saved)
      setStatus(isRejected ? t('org.resubmitted') : t('org.saved'))
    } catch (error) {
      setErrors(serverFieldErrors(error, ORGANIZATION_SERVER_FIELDS))
      focusInvalid()
      setAlert(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={isRejected ? t('org.fixTitle') : t('org.editTitle')}>
      <form ref={formRef} noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormAlert message={alert} />
        <OrganizationFields form={form} errors={errors} onChange={setForm}
          licenceLocked={organization.status === 'approved'} />
        {status ? <Alert variant="success">{status}</Alert> : null}
        <Button type="submit" loading={busy}>{isRejected ? t('org.saveResubmit') : t('org.saveChanges')}</Button>
      </form>
    </Card>
  )
}
