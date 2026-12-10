import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { useAuth, type Membership, type User } from '../auth/auth-context'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  FormAlert,
  Icon,
  TextField,
  PageHeader,
  useFocusFirstInvalid,
  type BadgeVariant,
  type IconName,
} from '../components/ui'
import { cx } from '../components/ui/cx'
import { api, errorMessage, serverFieldErrors } from '../lib/api'
import { STATUS_LABELS } from '../lib/organizations'
import { ROLE_LABELS } from '../lib/roles'
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  validateFullName,
  validatePasswordChange,
  type FieldErrors,
} from '../lib/validation'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { formatDate } from '../i18n/core'
import { useT } from '../i18n/context'
import { LtrText } from '../i18n/LtrText'

/** /profile: who you are (identity and organisations) beside the two things you can change (name, password). */
export function ProfilePage({ user }: { user: User }) {
  const t = useT()
  useDocumentTitle(t('profile.title'))
  // On a temporary password the only task is the password form, so it comes first in reading order (and so first on
  // phones, straight under the notice); from 1024px it keeps its column beside the identity. The order is fixed when
  // the page opens, so the form and its "Password changed" message do not jump away once the task is done.
  const [passwordFirst] = useState(user.must_change_password)
  const identity = (
    <div className={cx('flex flex-col gap-6', passwordFirst && 'lg:col-start-1 lg:row-start-1')}>
      <IdentityCard user={user} />
      {user.memberships.length ? <OrganisationsCard memberships={user.memberships} /> : null}
    </div>
  )
  const settings = (
    <div className={cx('flex flex-col gap-6', passwordFirst && 'lg:col-start-2 lg:row-start-1')}>
      {user.must_change_password ? null : <NameForm user={user} />}
      <PasswordForm />
    </div>
  )
  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader title={t('profile.title')} description={t('profile.description')} className="mb-2" />
      {/* A required step, not an error: the warning tone, announced politely. */}
      {user.must_change_password ? <Alert variant="warning">{t('profile.tempPassword')}</Alert> : null}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        {passwordFirst ? <>{settings}{identity}</> : <>{identity}{settings}</>}
      </div>
    </section>
  )
}

/** The account at a glance: initials, name and email, then the facts that cannot be edited here. */
function IdentityCard({ user }: { user: User }) {
  const t = useT()
  const nameId = useId()
  return (
    <section aria-labelledby={nameId} className="rounded-card border border-ink-200 bg-white p-5 sm:p-6">
      <div className="flex items-center gap-4">
        <Avatar name={user.full_name} size="lg" />
        <div className="min-w-0">
          <h2 id={nameId} className="text-lg leading-7 wrap-anywhere">{user.full_name}</h2>
          <p className="text-sm text-ink-600 wrap-anywhere">
            <span className="sr-only">{t('profile.email')} </span>
            <LtrText>{user.email}</LtrText>
          </p>
        </div>
      </div>
      <dl className="mt-5 border-t border-ink-100 text-sm">
        <Fact icon="shield" term={t('profile.accountType')}>
          <Badge variant="brand">{ROLE_LABELS[user.effective_role]}</Badge>
        </Fact>
        <Fact icon="calendar" term={t('profile.memberSince')}>
          <time dateTime={user.created_at} className="font-medium text-ink-900 tabular-nums">{formatDate(user.created_at, 'day')}</time>
        </Fact>
      </dl>
    </section>
  )
}

function Fact({ icon, term, children }: { icon: IconName; term: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-ink-100 py-3 last:border-b-0 last:pb-0">
      <dt className="flex items-center gap-2 text-ink-600">
        <Icon name={icon} size={16} className="shrink-0 text-ink-500" />
        {term}
      </dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  )
}

const ORG_STATUS_BADGE: Record<Membership['organization_status'], BadgeVariant> = {
  approved: 'success',
  pending: 'warning',
  rejected: 'danger',
}

/** Each organisation this account belongs to, with the role held there and anything that limits it. */
function OrganisationsCard({ memberships }: { memberships: Membership[] }) {
  const t = useT()
  return (
    <Card title={t('profile.organisations')}>
      <ul className="-my-3 divide-y divide-ink-100">
        {memberships.map((membership) => (
          <li key={membership.id} className="flex items-start gap-3 py-3">
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-control bg-ink-100 text-ink-700">
              <Icon name="building" size={18} />
            </span>
            <div className="min-w-0 flex-1">
              {/* The vertical padding (cancelled by the negative margin) grows the tap area to 44px without moving
                  anything; `relative` keeps that area above the role line under it. */}
              <Link
                to={`/organizations/${membership.organization_id}`}
                className="relative -my-2.5 inline-block py-2.5 font-semibold text-brand-800 underline decoration-brand-300 underline-offset-4 wrap-anywhere hover:decoration-brand-800"
              >
                {membership.organization_name}
              </Link>
              <p className="text-sm text-ink-600">{ROLE_LABELS[membership.role]}</p>
              {membership.organization_status !== 'approved' || membership.status === 'inactive' ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {membership.organization_status !== 'approved' ? (
                    <Badge dot variant={ORG_STATUS_BADGE[membership.organization_status]}>
                      {STATUS_LABELS[membership.organization_status]}
                    </Badge>
                  ) : null}
                  {membership.status === 'inactive' ? <Badge dot>{t('profile.membershipInactive')}</Badge> : null}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** The bottom of a settings card: the confirmation (always present, so screen readers hear it) and the action. */
function FormFooter({ status, children }: { status?: string; children: ReactNode }) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-end gap-x-4 gap-y-3 border-t border-ink-100 pt-5">
      <p role="status" className="me-auto flex items-center gap-1.5 text-sm font-medium text-success-700">
        {status ? <><Icon name="check" size={16} className="shrink-0" />{status}</> : null}
      </p>
      {children}
    </div>
  )
}

function NameForm({ user }: { user: User }) {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const { setUser } = useAuth()
  const t = useT()
  const [fullName, setFullName] = useState(user.full_name)
  const [error, setError] = useState<string>()
  const [status, setStatus] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setStatus(undefined)
    const clientError = validateFullName(fullName)
    setError(clientError)
    focusInvalid()
    if (clientError) return

    setBusy(true)
    try {
      setUser(await api<User>('/me', { method: 'PATCH', body: { full_name: fullName.trim() } }))
      setStatus(t('profile.nameSaved'))
    } catch (failure) {
      setError(serverFieldErrors(failure, { full_name: 'fullName' }).fullName ?? errorMessage(failure))
      focusInvalid()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={t('profile.details')} description={t('profile.detailsHelp')}>
      <form ref={formRef} noValidate onSubmit={onSubmit} className="@container">
        <div className="grid gap-4 @lg:grid-cols-2">
          <TextField label={t('profile.fullName')} autoComplete="name" maxLength={120} required
            value={fullName} onChange={(event) => setFullName(event.target.value)} error={error} />
        </div>
        <FormFooter status={status}>
          <Button type="submit" loading={busy} className="max-sm:w-full">{t('profile.saveName')}</Button>
        </FormFooter>
      </form>
    </Card>
  )
}

type PasswordField = 'current' | 'next' | 'confirm'

function PasswordForm() {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const { setUser } = useAuth()
  const t = useT()
  const [form, setForm] = useState({ current: '', next: '', confirm: '' })
  const [errors, setErrors] = useState<FieldErrors<PasswordField>>({})
  const [alert, setAlert] = useState<string>()
  const [status, setStatus] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setAlert(undefined)
    setStatus(undefined)
    const clientErrors = validatePasswordChange(form)
    setErrors(clientErrors)
    focusInvalid()
    if (Object.keys(clientErrors).length) return

    setBusy(true)
    try {
      await api<void>('/me/password', {
        method: 'POST',
        body: { current_password: form.current, new_password: form.next },
      })
      setForm({ current: '', next: '', confirm: '' })
      setStatus(t('profile.passwordChanged'))
      setUser(await api<User>('/me'))
    } catch (failure) {
      setErrors(serverFieldErrors(failure, { current_password: 'current', new_password: 'next' }))
      focusInvalid()
      setAlert(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const update = (field: PasswordField) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }))

  return (
    <Card title={t('profile.changePassword')} description={t('profile.passwordHelp')}>
      <form ref={formRef} noValidate onSubmit={onSubmit} className="@container">
        <FormAlert message={alert} />
        <div className={alert ? 'mt-4 grid gap-4 @lg:grid-cols-2' : 'grid gap-4 @lg:grid-cols-2'}>
          <TextField label={t('profile.current')} type="password" autoComplete="current-password" required
            value={form.current} onChange={update('current')} error={errors.current} className="@lg:col-start-1" />
          <TextField label={t('profile.new')} type="password" autoComplete="new-password" required
            minLength={PASSWORD_MIN_LENGTH} maxLength={PASSWORD_MAX_LENGTH}
            hint={t('auth.passwordHint', { count: PASSWORD_MIN_LENGTH })}
            value={form.next} onChange={update('next')} error={errors.next} className="@lg:col-start-1" />
          <TextField label={t('profile.confirm')} type="password" autoComplete="new-password" required
            value={form.confirm} onChange={update('confirm')} error={errors.confirm} />
        </div>
        <FormFooter status={status}>
          <Button type="submit" loading={busy} className="max-sm:w-full">{t('profile.changePassword')}</Button>
        </FormFooter>
      </form>
    </Card>
  )
}
