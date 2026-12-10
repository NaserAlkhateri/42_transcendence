import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'

import { useAuth, type Membership, type User } from '../../auth/auth-context'
import { EntityDocuments } from '../../components/LicenceDocuments'
import { MembersPanel } from '../../components/MembersPanel'
import { OrganizationFields } from '../../components/OrganizationFields'
import {
  Alert, Badge, Button, Card, FormAlert, Icon, PageHeader, Spinner, buttonClass, useFocusFirstInvalid, type IconName,
} from '../../components/ui'
import { cx } from '../../components/ui/cx'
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
  type OrganizationStatus,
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
    return (
      <section className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <PageHeader title={t('org.title')} />
        <Alert variant="danger">{loadError}</Alert>
      </section>
    )
  }
  if (!organization || !user) {
    return <div className="flex justify-center py-16 text-ink-600"><Spinner size="lg" label={t('org.loading')} /></div>
  }

  const membership = user.memberships.find((m) => m.organization_id === organization.id && m.status === 'active')
  const isEntityAdmin = membership?.role === 'entity_admin'
  const approved = organization.status === 'approved'

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        title={organization.name}
        meta={<Badge dot variant={STATUS_BADGE[organization.status]}>{STATUS_LABELS[organization.status]}</Badge>}
        actions={approved && membership ? (
          <Link to={`/organizations/${organization.id}/dashboard`} className={buttonClass({ variant: 'secondary' })}>
            <Icon name="dashboard" size={18} />
            {t('org.openDashboard')}
          </Link>
        ) : null}
      />

      <StatusPanel organization={organization} />
      {state?.documentUploadIssue ? <Alert variant="warning">{state.documentUploadIssue}</Alert> : null}

      {isEntityAdmin ? (
        // Entity admins: the forms in the main column, the summary of the record beside them (first for screen readers).
        // Two columns only from xl: next to the sidebar a narrower screen leaves the forms too little room.
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="xl:sticky xl:top-24 xl:col-start-2 xl:row-start-1">
            <DetailsCard organization={organization} membership={membership} />
          </div>
          <div className="flex min-w-0 flex-col gap-6 xl:col-start-1 xl:row-start-1">
            <EditOrganization key={organization.updated_at} organization={organization} onSaved={setOrganization} />
            <EntityDocuments key={organization.id} id={organization.id} canRemove={!approved} />
            {!approved ? <Alert variant="info">{t('org.addTeamLater')}</Alert> : null}
          </div>
        </div>
      ) : (
        <div className="w-full max-w-3xl">
          <DetailsCard organization={organization} membership={membership} readOnly />
        </div>
      )}

      {isEntityAdmin && approved ? <MembersPanel organizationId={organization.id} /> : null}
    </section>
  )
}

/** Where the registration stands: the review notice (with the admin's reason after a rejection) and the three steps
 *  from application to a working team. Approved organisations need no notice: the badge says it. */
function StatusPanel({ organization }: { organization: Organization }) {
  const t = useT()
  if (organization.status === 'approved') return null
  const rejected = organization.status === 'rejected'
  return (
    // Same announcement as the Alert it replaces: a rejection at once, the pending notice politely.
    <div role={rejected ? 'alert' : 'status'}
      className={cx('overflow-hidden rounded-card border', rejected ? 'border-danger-200 bg-danger-50' : 'border-warning-200 bg-warning-50')}>
      <div className="p-5 sm:px-6">
        <div className="flex items-start gap-4">
          <span aria-hidden="true" className={cx('flex size-10 shrink-0 items-center justify-center rounded-full bg-white ring-1 ring-inset',
            rejected ? 'text-danger-700 ring-danger-200' : 'text-warning-700 ring-warning-200')}>
            <Icon name={rejected ? 'alert' : 'clock'} size={20} />
          </span>
          <div className="min-w-0 flex-1 pt-1.5">
            <p className={cx('font-semibold leading-6', rejected ? 'text-danger-700' : 'text-warning-700')}>
              {rejected ? t('org.rejected') : t('org.awaiting')}
            </p>
            {rejected ? null : <p className="mt-1 max-w-[72ch] text-sm text-ink-700">{t('org.awaitingBody')}</p>}
          </div>
        </div>
        {rejected ? (
          // Under the title column from sm; the full width on a phone, where the reason needs the room.
          <div className="mt-3 sm:ms-14">
            <figure className="rounded-control bg-white px-4 py-3 ring-1 ring-inset ring-danger-200">
              <figcaption className="text-sm font-semibold text-ink-600">{t('org.reason')}</figcaption>
              {/* The admin's own words, in whichever language they wrote: the paragraph takes its direction from them. */}
              <blockquote className="mt-1 text-ink-900"><p dir="auto" className="text-start">{organization.rejection_reason}</p></blockquote>
            </figure>
            <p className="mt-3 text-sm text-ink-700">{t('org.rejectedBody')}</p>
          </div>
        ) : null}
      </div>
      <div className={cx('border-t bg-white/70 px-5 py-4 sm:px-6', rejected ? 'border-danger-200' : 'border-warning-200')}>
        <RegistrationSteps status={organization.status} />
      </div>
    </div>
  )
}

type StepState = 'done' | 'current' | 'failed' | 'upcoming'

const MARKERS: Record<StepState, string> = {
  done: 'bg-brand-600 text-white',
  current: 'bg-white text-warning-700 ring-2 ring-inset ring-warning-700',
  failed: 'bg-danger-600 text-white',
  upcoming: 'bg-white text-ink-600 ring-1 ring-inset ring-ink-400',
}

/** Application sent, licence check, team can add records: a real sequence, so the markers carry state and numbers. */
function RegistrationSteps({ status }: { status: OrganizationStatus }) {
  const t = useT()
  const steps: { label: string; state: StepState }[] = [
    { label: t('org.step1'), state: 'done' },
    { label: t('org.step2'), state: status === 'rejected' ? 'failed' : status === 'approved' ? 'done' : 'current' },
    { label: t('org.step3'), state: status === 'approved' ? 'done' : 'upcoming' },
  ]
  const stateText: Record<StepState, string> = {
    done: t('org.stepDone'), current: t('org.stepCurrent'), failed: t('org.stepFailed'), upcoming: '',
  }
  return (
    <ol aria-label={t('org.progress')} className="grid grid-cols-3 gap-2">
      {steps.map((step, index) => (
        <li key={step.label} aria-current={step.state === 'current' ? 'step' : undefined} className="relative flex flex-col items-start gap-2">
          {index < steps.length - 1 ? (
            <span aria-hidden="true" className={cx('absolute start-9 end-0 top-3 h-0.5 rounded-full', step.state === 'done' ? 'bg-brand-600' : 'bg-ink-200')} />
          ) : null}
          <span aria-hidden="true" className={cx('flex size-6 items-center justify-center rounded-full text-xs font-bold tabular-nums', MARKERS[step.state])}>
            {step.state === 'done' ? <Icon name="check" size={14} />
              : step.state === 'failed' ? <Icon name="close" size={14} />
                : step.state === 'current' ? <span className="size-2 rounded-full bg-current" />
                  : index + 1}
          </span>
          <span className={cx('text-sm leading-5', step.state === 'upcoming' ? 'text-ink-600' : 'font-semibold text-ink-900')}>
            {step.label}
            {stateText[step.state] ? <span className="sr-only"> {stateText[step.state]}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  )
}

/** The organisation as recorded: each fact with its icon. In the side column it is one list; wider, two columns. */
function DetailsCard({ organization, membership, readOnly = false }: { organization: Organization; membership?: Membership; readOnly?: boolean }) {
  const t = useT()
  return (
    <Card title={t('org.details')} description={readOnly ? t('org.adminOnlyNote') : undefined} className="@container">
      {/* One list in the side column; two columns once the card is wider (a phone already is), three when roomy. */}
      <dl className="grid gap-x-6 gap-y-4 @[18.5rem]:grid-cols-2 @2xl:grid-cols-3">
        <Detail icon="building" label={t('org.type')}>{KIND_LABELS[organization.kind]}</Detail>
        <Detail icon="idCard" label={t('org.tradeLicence')}>
          <LtrText className="rounded-plate bg-ink-100 px-1.5 py-0.5 font-mono text-sm">{organization.registration_number}</LtrText>
        </Detail>
        <Detail icon="mapPin" label={t('org.emirate')}>{organization.emirate ? emirateLabel(organization.emirate) : '—'}</Detail>
        <Detail icon="calendar" label={t('org.registered')}>{formatDay(organization.created_at)}</Detail>
        {organization.approved_at ? <Detail icon="check" label={t('org.approved')}>{formatDay(organization.approved_at)}</Detail> : null}
        {membership ? <Detail icon="user" label={t('org.yourRole')}>{ROLE_LABELS[membership.role]}</Detail> : null}
      </dl>
    </Card>
  )
}

function Detail({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="flex items-center gap-2 text-sm text-ink-600">
        <Icon name={icon} size={16} className="shrink-0 text-ink-500" />
        {label}
      </dt>
      <dd className="ps-6 font-medium text-ink-900">{children}</dd>
    </div>
  )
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
      {/* The fields pair up when the card (not the window) is wide enough for two readable inputs. */}
      <form ref={formRef} noValidate onSubmit={onSubmit} className="@container flex flex-col gap-5">
        <FormAlert message={alert} />
        <div className="grid gap-x-4 gap-y-5 @[32rem]:grid-cols-2">
          <OrganizationFields form={form} errors={errors} onChange={setForm}
            licenceLocked={organization.status === 'approved'} />
        </div>
        {status ? <Alert variant="success">{status}</Alert> : null}
        <div className="flex justify-end border-t border-ink-100 pt-5">
          <Button type="submit" loading={busy} className="max-sm:w-full">{isRejected ? t('org.saveResubmit') : t('org.saveChanges')}</Button>
        </div>
      </form>
    </Card>
  )
}
