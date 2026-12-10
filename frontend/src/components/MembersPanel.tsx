import { useCallback, useEffect, useState, type FormEvent } from 'react'

import { useAuth, type MemberRole, type User } from '../auth/auth-context'
import { Alert, Avatar, Badge, Button, Card, FormAlert, Icon, Modal, Select, Table, TextField, useFocusFirstInvalid, type IconName } from './ui'
import { cx } from './ui/cx'
import { errorMessage, http, serverFieldErrors } from '../lib/api'
import type { OrganizationMember } from '../lib/organizations'
import { MEMBER_ROLES, ROLE_LABELS } from '../lib/roles'
import { validateEmail, validateFullName, type FieldErrors } from '../lib/validation'
import { useT } from '../i18n/context'
import { LtrText } from '../i18n/LtrText'

/** Built on each render so the labels follow the language. */
const roleOptions = () => MEMBER_ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }))

/** A ghost button drawn in the danger colour, for a destructive action that still asks for confirmation. */
const DANGER_GHOST = '!text-danger-700 hover:!bg-danger-50 active:!bg-danger-50'

/** Members of one organisation, for its entity admins and for platform admins (NA-04). The API decides
 * who may do what; it also keeps at least one active entity admin and refuses unapproved organisations. */
export function MembersPanel({ organizationId, onChanged }: { organizationId: string; onChanged?: () => void }) {
  const { user: me, setUser } = useAuth()
  const t = useT()
  const [members, setMembers] = useState<OrganizationMember[]>()
  const [alert, setAlert] = useState<string>()
  const [removing, setRemoving] = useState<OrganizationMember>()
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setMembers(await http.get<OrganizationMember[]>(`/organizations/${organizationId}/members`))
    } catch (error) {
      setAlert(errorMessage(error))
    }
  }, [organizationId])

  useEffect(() => {
    void load()
  }, [load])

  /** Run a change, then refresh the list, the caller, and the signed-in user if their own membership moved. */
  async function change(request: () => Promise<unknown>, affectedUserId?: string) {
    setAlert(undefined)
    setBusy(true)
    try {
      await request()
      await load()
      onChanged?.()
      if (affectedUserId && affectedUserId === me?.id) setUser(await http.get<User>('/me'))
      return true
    } catch (error) {
      setAlert(errorMessage(error))
      return false
    } finally {
      setBusy(false)
    }
  }

  const base = `/organizations/${organizationId}/members`

  return (
    <Card title={t('members.title')} description={t('members.description')}>
      <div className="flex flex-col gap-6">
        <FormAlert message={alert} />
        <Table<OrganizationMember> caption={t('members.caption')} rows={members ?? []} rowKey={(m) => m.membership_id}
          emptyMessage={members ? t('members.empty') : t('members.loading')}
          columns={[
            {
              // The name stays a text node of the cell itself; the avatar floats beside it and the email sits under it.
              // The email line takes the page direction (so it lines up with the name in Arabic) and keeps the
              // avatar's width at its start (ms-12 = 2.25rem avatar + me-3), even when the name wraps past the float.
              key: 'name', header: t('members.name'), className: 'min-w-44',
              render: (m) => <>
                <Avatar name={m.full_name} className="float-start me-3 mt-0.5" />
                {m.full_name}{m.user_id === me?.id ? <span className="text-ink-600">{t('members.you')}</span> : null}
                <span className="ms-12 block break-words text-[0.8125rem] text-ink-600"><Email address={m.email} /></span>
              </>,
            },
            {
              // Wide enough for the longest role name next to the select's chevron, in English and Arabic.
              key: 'role', header: t('members.role'), className: 'min-w-48',
              render: (m) => (
                <Select label={t('members.roleOf', { name: m.full_name })} hideLabel options={roleOptions()} value={m.role} disabled={busy}
                  onChange={(event) => void change(
                    () => http.patch(`${base}/${m.membership_id}`, { role: event.target.value as MemberRole }), m.user_id)} />
              ),
            },
            {
              key: 'status', header: t('members.status'),
              render: (m) => <Badge dot variant={m.status === 'active' ? 'success' : 'neutral'}>{m.status === 'active' ? t('members.active') : t('members.inactive')}</Badge>,
            },
            {
              key: 'actions', header: t('members.actions'),
              render: (m) => (
                // Below xl "Remove" shrinks to its icon (the aria-label and tooltip name it) so both actions fit; on a phone
                // both grow to 40px touch targets.
                <div className="flex flex-nowrap items-center gap-1">
                  <Button variant="ghost" size="sm" disabled={busy} className="whitespace-nowrap max-sm:h-10"
                    aria-label={m.status === 'active' ? t('members.deactivateName', { name: m.full_name }) : t('members.reactivateName', { name: m.full_name })}
                    onClick={() => void change(() => http.patch(`${base}/${m.membership_id}`, {
                      status: m.status === 'active' ? 'inactive' : 'active',
                    }), m.user_id)}>
                    {m.status === 'active' ? t('members.deactivate') : t('members.reactivate')}
                  </Button>
                  <Button variant="ghost" size="sm" icon="trash" disabled={busy} aria-label={t('members.removeName', { name: m.full_name })}
                    title={t('members.removeName', { name: m.full_name })}
                    className={cx('whitespace-nowrap max-xl:w-8 max-xl:!px-0 max-sm:size-10', DANGER_GHOST)} onClick={() => setRemoving(m)}>
                    <span className="max-xl:sr-only">{t('members.remove')}</span>
                  </Button>
                </div>
              ),
            },
          ]} />

        <div className="grid gap-8 border-t border-ink-100 pt-6 md:grid-cols-2 md:gap-0">
          <AddExistingMember base={base} onAdded={() => change(async () => {})} />
          <CreateStaffAccount base={base} onCreated={() => change(async () => {})} />
        </div>
      </div>

      <Modal open={!!removing} title={removing ? t('members.removeTitle', { name: removing.full_name }) : t('members.removeMember')} onClose={() => setRemoving(undefined)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoving(undefined)}>{t('ui.cancel')}</Button>
            <Button variant="danger" loading={busy} onClick={() => {
              const target = removing
              if (!target) return
              void change(() => http.delete(`${base}/${target.membership_id}`), target.user_id).then(() => setRemoving(undefined))
            }}>{t('members.remove')}</Button>
          </>
        }>
        <p className="text-ink-700">
          {t('members.removeBody')}
        </p>
      </Modal>
    </Card>
  )
}

/** An email address, left to right in any language. In a narrow column it wraps before the "@" rather than being
 *  cut off or broken inside a name. */
function Email({ address }: { address: string }) {
  const at = address.lastIndexOf('@')
  return <LtrText>{at > 0 ? <>{address.slice(0, at)}<wbr />{address.slice(at)}</> : address}</LtrText>
}

/** The heading block of one of the two "add a person" forms: an icon tile, the h3 that names the form, one line. */
function FormHeading({ id, icon, title, hint }: { id: string; icon: IconName; title: string; hint: string }) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-700">
        <Icon name={icon} size={18} />
      </span>
      <div className="min-w-0">
        <h3 id={id}>{title}</h3>
        <p className="mt-0.5 text-sm text-ink-600">{hint}</p>
      </div>
    </div>
  )
}

type AddField = 'email'

function AddExistingMember({ base, onAdded }: { base: string; onAdded: () => Promise<boolean> }) {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const t = useT()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<MemberRole>('entity_staff')
  const [errors, setErrors] = useState<FieldErrors<AddField>>({})
  const [alert, setAlert] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setAlert(undefined)
    const problem = validateEmail(email)
    setErrors(problem ? { email: problem } : {})
    focusInvalid()
    if (problem) return
    setBusy(true)
    try {
      await http.post(base, { email: email.trim(), role })
      setEmail('')
      await onAdded()
    } catch (error) {
      setErrors(serverFieldErrors(error, { email: 'email' as const }))
      focusInvalid()
      setAlert(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="flex flex-col gap-4 md:pe-8" aria-labelledby="add-member-heading">
      <FormHeading id="add-member-heading" icon="mail" title={t('members.addHeading')} hint={t('members.addHint')} />
      <FormAlert message={alert} />
      <TextField label={t('members.theirEmail')} type="email" dir="ltr" autoComplete="off" maxLength={320} required
        value={email} error={errors.email} onChange={(event) => setEmail(event.target.value)} />
      <Select label={t('members.theirRole')} options={roleOptions()} value={role} onChange={(event) => setRole(event.target.value as MemberRole)} />
      <div>
        <Button type="submit" variant="secondary" icon="plus" loading={busy}>{t('members.add')}</Button>
      </div>
    </form>
  )
}

type StaffField = 'email' | 'fullName'

interface Created {
  member: OrganizationMember
  temporary_password: string
}

function CreateStaffAccount({ base, onCreated }: { base: string; onCreated: () => Promise<boolean> }) {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const t = useT()
  const [form, setForm] = useState({ fullName: '', email: '', role: 'entity_staff' as MemberRole })
  const [errors, setErrors] = useState<FieldErrors<StaffField>>({})
  const [alert, setAlert] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<Created>()

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setAlert(undefined)
    setCreated(undefined)
    const clientErrors: FieldErrors<StaffField> = {}
    const nameError = validateFullName(form.fullName)
    const emailError = validateEmail(form.email)
    if (nameError) clientErrors.fullName = nameError
    if (emailError) clientErrors.email = emailError
    setErrors(clientErrors)
    focusInvalid()
    if (Object.keys(clientErrors).length) return
    setBusy(true)
    try {
      const result = await http.post<Created>(`${base}/staff-accounts`, {
        full_name: form.fullName.trim(), email: form.email.trim(), role: form.role,
      })
      setCreated(result)
      setForm({ fullName: '', email: '', role: 'entity_staff' })
      await onCreated()
    } catch (error) {
      setErrors(serverFieldErrors(error, { email: 'email', full_name: 'fullName' }))
      focusInvalid()
      setAlert(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="flex flex-col gap-4 md:border-s md:border-ink-100 md:ps-8"
      aria-labelledby="create-staff-heading">
      <FormHeading id="create-staff-heading" icon="idCard" title={t('members.createHeading')} hint={t('members.createHint')} />
      <FormAlert message={alert} />
      {created ? (
        <Alert variant="success" title={t('members.created', { name: created.member.full_name })}>
          <p>{t('members.tempNote')}</p>
          <dl className="mt-3 flex flex-col gap-2 rounded-control bg-white p-3 text-ink-900 ring-1 ring-inset ring-success-200">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <dt className="text-ink-600">{t('members.emailLabel')}</dt>
              <dd className="min-w-0 break-all"><bdi dir="ltr" className="font-mono">{created.member.email}</bdi></dd>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <dt className="text-ink-600">{t('members.tempLabel')}</dt>
              <dd className="min-w-0 break-all">
                <bdi dir="ltr" className="select-all font-mono font-semibold tracking-wide" data-testid="temporary-password">{created.temporary_password}</bdi>
              </dd>
            </div>
          </dl>
        </Alert>
      ) : null}
      <TextField label={t('members.fullName')} autoComplete="off" maxLength={120} required
        value={form.fullName} error={errors.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} />
      <TextField label={t('members.workEmail')} type="email" dir="ltr" autoComplete="off" maxLength={320} required
        value={form.email} error={errors.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
      <Select label={t('members.newRole')} options={roleOptions()} value={form.role}
        onChange={(event) => setForm({ ...form, role: event.target.value as MemberRole })} />
      <div>
        <Button type="submit" variant="secondary" icon="plus" loading={busy}>{t('members.create')}</Button>
      </div>
    </form>
  )
}
