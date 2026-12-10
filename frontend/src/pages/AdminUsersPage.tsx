import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'

import { useAuth, type EffectiveRole, type MemberRole, type Membership, type PlatformRole, type User } from '../auth/auth-context'
import { EmailAddress, FilterToggle, Labelled, ResponsiveTable, STACK_CELL } from '../components/AdminReview'
import { Alert, Avatar, Badge, Button, FormAlert, Icon, Modal, PageHeader, Pagination, Select, Table, TextField, Toolbar, useFocusFirstInvalid } from '../components/ui'
import { cx } from '../components/ui/cx'
import { api, errorMessage, http, serverFieldErrors } from '../lib/api'
import { MEMBER_ROLES, PLATFORM_ROLES, ROLE_LABELS } from '../lib/roles'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { validateEmail, validateFullName, type FieldErrors } from '../lib/validation'
import { useT } from '../i18n/context'

type UserStatus = 'active' | 'disabled'

interface AdminUser extends User {
  status: UserStatus
  updated_at: string
}

interface UserPage {
  items: AdminUser[]
  total: number
  page: number
  page_size: number
}

interface Filters {
  q: string
  role: EffectiveRole | ''
  status: UserStatus | ''
}

const PAGE_SIZE = 20

export function AdminUsersPage() {
  const t = useT()
  useDocumentTitle(t('users.title'))
  const { user: me } = useAuth()
  const [draft, setDraft] = useState<Filters>({ q: '', role: '', status: '' })
  const [filters, setFilters] = useState<Filters>(draft)
  const [page, setPage] = useState(1)
  const [data, setData] = useState<UserPage>()
  const [loadError, setLoadError] = useState<string>()
  const [selectedId, setSelectedId] = useState<string>()
  const [created, setCreated] = useState<{ email: string; password: string }>()

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) })
    if (filters.q.trim()) params.set('q', filters.q.trim())
    if (filters.role) params.set('role', filters.role)
    if (filters.status) params.set('status', filters.status)
    try {
      const result = await api<UserPage>(`/admin/users?${params}`)
      const lastPage = Math.max(1, Math.ceil(result.total / result.page_size))
      if (page > lastPage) {
        setPage(lastPage)  // e.g. the only user on the last page was deleted: show the new last page
        return
      }
      setData(result)
      setLoadError(undefined)
    } catch (error) {
      setLoadError(errorMessage(error))
    }
  }, [filters, page])

  useEffect(() => {
    void load()
  }, [load])

  function onSearch(event: FormEvent) {
    event.preventDefault()
    setPage(1)
    setFilters(draft)
  }

  const selected = data?.items.find((item) => item.id === selectedId)
  // On phones the role and status menus fold behind a "Filters" button; the search field stays.
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filterFieldsId = useId()

  // The panel opens under the list: bring it into view (at once when the user prefers reduced motion) and move focus
  // to its heading, so keyboard and screen-reader users land in it. Closing it returns focus to the row's Manage
  // button, or to the main content when the account was deleted.
  const panelRef = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const focusAfterClose = useRef<'opener' | 'main' | null>(null)
  useEffect(() => {
    if (!selectedId) {
      const target = focusAfterClose.current
      focusAfterClose.current = null
      if (target === 'opener' && opener.current?.isConnected) opener.current.focus()
      else if (target) document.getElementById('main')?.focus()
      return
    }
    const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    panelRef.current?.scrollIntoView?.({ behavior: still ? 'auto' : 'smooth', block: 'start' })
    panelRef.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
  }, [selectedId])

  function closePanel(deleted = false) {
    focusAfterClose.current = deleted ? 'main' : 'opener'
    setSelectedId(undefined)
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader title={t('users.title')} description={t('users.intro')}
        actions={<CreateUser onCreated={async (account) => { setCreated(account); await load() }} />} />

      {created ? (
        <Alert variant="success" title={t('users.createdFor', { email: created.email })} onDismiss={() => setCreated(undefined)}>
          <p>{t('users.tempNote')}</p>
          <TemporaryPassword testId="created-temporary-password" value={created.password} />
        </Alert>
      ) : null}

      <Toolbar role="search" onSubmit={onSearch}
        actions={<Button type="submit" icon="search">{t('users.searchButton')}</Button>}>
        <TextField className="sm:col-span-2" label={t('users.search')} type="search" maxLength={320}
          value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} />
        <FilterToggle open={filtersOpen} active={[filters.role, filters.status].filter(Boolean).length} controls={filterFieldsId}
          onToggle={() => setFiltersOpen(!filtersOpen)} />
        {/* `contents`: the menus stay cells of the toolbar's grid; on phones the whole group folds away. */}
        <div id={filterFieldsId} className={filtersOpen ? 'contents' : 'contents max-sm:hidden'}>
          <Select label={t('users.role')} placeholder={t('users.allRoles')} options={(Object.keys(ROLE_LABELS) as EffectiveRole[]).map(role=>({value:role,label:ROLE_LABELS[role]}))} value={draft.role} onChange={event=>setDraft({...draft,role:event.target.value as Filters['role']})} />
          <Select label={t('users.status')} placeholder={t('users.anyStatus')} options={[{value:'active',label:t('users.active')},{value:'disabled',label:t('users.disabled')}]} value={draft.status} onChange={event=>setDraft({...draft,status:event.target.value as Filters['status']})} />
        </div>
      </Toolbar>

      <FormAlert message={loadError} />

      <div className="flex flex-col gap-3">
        {/* A table from lg (organisations only from xl), a card per user under it. The email sits under the name. */}
        <ResponsiveTable>
          <Table<AdminUser> caption={t('users.caption')} rows={data?.items ?? []} rowKey={item=>item.id} emptyMessage={data ? t('users.noMatch') : loadError ? t('users.loadFailed') : t('users.loading')} columns={[
            {
              key: 'name', header: t('users.name'), className: STACK_CELL.title,
              render: (item) => (
                <div className="flex items-center gap-3 lg:min-w-[14rem]">
                  <Avatar name={item.full_name} size="sm" />
                  <div className="min-w-0">
                    <div className="break-words font-medium text-ink-900">{item.full_name}</div>
                    <EmailAddress value={item.email} className="block text-ink-600" />
                  </div>
                </div>
              ),
            },
            {
              key: 'role', header: t('users.role'), className: STACK_CELL.detail,
              render: (item) => <Labelled label={t('users.role')}><span className="whitespace-nowrap">{ROLE_LABELS[item.effective_role]}</span></Labelled>,
            },
            {
              key: 'organizations', header: t('users.organisations'), className: cx(STACK_CELL.detail, 'lg:max-xl:hidden'),
              render: (item) => (
                <Labelled label={t('users.organisations')}>
                  {item.memberships.length
                    ? <div className="text-ink-700 xl:min-w-[9rem]">{item.memberships.map((m) => m.organization_name).join(t('list.separator'))}</div>
                    : <span className="text-ink-600">—</span>}
                </Labelled>
              ),
            },
            { key: 'status', header: t('users.status'), className: STACK_CELL.detail, render: (item) => <Labelled label={t('users.status')}><StatusBadge status={item.status} /></Labelled> },
            {
              // Row actions sit at the inline end, like the numbers; 40px tall where the rows are cards (touch).
              key: 'actions', header: t('users.actions'), numeric: true, className: STACK_CELL.action,
              render: (item) => (
                <Button variant="secondary" size="sm" className="max-lg:h-10" aria-label={t('users.manageName', { name: item.full_name })}
                  onClick={(event) => { opener.current = event.currentTarget; setSelectedId(item.id) }}>
                  {t('users.manage')}
                </Button>
              ),
            },
          ]} />
        </ResponsiveTable>
        {data && <Pagination total={data.total} pageSize={data.page_size} page={page} onPageChange={setPage} />}
      </div>

      {selected && me ? (
        <div ref={panelRef} className="scroll-mt-20">
          <ManageUser
            key={selected.id + selected.updated_at}
            user={selected}
            isSelf={selected.id === me.id}
            onClose={closePanel}
            onChanged={load}
          />
        </div>
      ) : null}
    </section>
  )
}

function StatusBadge({ status }: { status: UserStatus }) {
  const t = useT()
  return (
    <Badge dot variant={status === 'active' ? 'success' : 'danger'} className="whitespace-nowrap">
      {status === 'active' ? t('users.active') : t('users.disabled')}
    </Badge>
  )
}

/** A temporary password, shown once: monospace, left to right, selected with one click. */
function TemporaryPassword({ value, testId }: { value: string; testId: string }) {
  return (
    <p dir="ltr" className="mt-3 break-all rounded-control border border-success-200 bg-white px-3 py-2 font-mono text-sm text-ink-900 select-all" data-testid={testId}>
      {value}
    </p>
  )
}

type EditField = 'fullName' | 'email'

function ManageUser({ user, isSelf, onClose, onChanged }: {
  user: AdminUser
  isSelf: boolean
  /** `deleted`: the account is gone, so focus cannot return to its row. */
  onClose: (deleted?: boolean) => void
  onChanged: () => Promise<void>
}) {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const t = useT()
  const [form, setForm] = useState({ fullName: user.full_name, email: user.email, role: user.role, status: user.status })
  const [errors, setErrors] = useState<FieldErrors<EditField>>({})
  const [alert, setAlert] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function onSave(event: FormEvent) {
    event.preventDefault()
    setAlert(undefined)
    const clientErrors: FieldErrors<EditField> = {}
    const nameError = validateFullName(form.fullName)
    const emailError = validateEmail(form.email)
    if (nameError) clientErrors.fullName = nameError
    if (emailError) clientErrors.email = emailError
    setErrors(clientErrors)
    focusInvalid()
    if (Object.keys(clientErrors).length) return

    const changes: Record<string, string> = {}
    if (form.fullName.trim() !== user.full_name) changes.full_name = form.fullName.trim()
    if (form.email.trim().toLowerCase() !== user.email) changes.email = form.email.trim()
    if (form.role !== user.role) changes.role = form.role
    if (form.status !== user.status) changes.status = form.status
    if (!Object.keys(changes).length) return

    setBusy(true)
    try {
      await api(`/admin/users/${user.id}`, { method: 'PATCH', body: changes })
      await onChanged()
    } catch (error) {
      setErrors(serverFieldErrors(error, { full_name: 'fullName', email: 'email' }))
      focusInvalid()
      setAlert(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function onDelete() {
    if (!window.confirm(t('users.confirmDelete', { email: user.email }))) {
      return
    }
    try {
      await api(`/admin/users/${user.id}`, { method: 'DELETE' })
      onClose(true)
      await onChanged()
    } catch (error) {
      setAlert(errorMessage(error))
    }
  }

  return (
    <section aria-labelledby="manage-user-heading" className="rounded-card border border-ink-200 bg-white">
      <div className="flex items-start justify-between gap-3 border-b border-ink-200 px-5 py-5 sm:gap-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={user.full_name} size="lg" className="max-sm:hidden" />
          <div className="min-w-0">
            {/* Focus lands here when the panel opens (tabIndex -1: reachable by script, not by Tab). */}
            <h2 id="manage-user-heading" tabIndex={-1} className="break-words">{t('users.manageName', { name: user.full_name })}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-ink-600">
              <EmailAddress value={user.email} className="min-w-0" />
              <StatusBadge status={user.status} />
              <Badge className="whitespace-nowrap">{ROLE_LABELS[user.effective_role]}</Badge>
            </div>
          </div>
        </div>
        <Button variant="ghost" size="sm" icon="close" onClick={() => onClose()} className="shrink-0 max-sm:h-10">{t('users.close')}</Button>
      </div>

      <div className="flex flex-col divide-y divide-ink-200">
        <div className="flex flex-col gap-5 px-5 py-6 sm:px-6">
          <FormAlert message={alert} />
          <form ref={formRef} noValidate onSubmit={onSave} className="grid gap-4 sm:grid-cols-2">
            <TextField label={t('users.fullName')} maxLength={120} required value={form.fullName}
              onChange={(event) => setForm({ ...form, fullName: event.target.value })} error={errors.fullName} />
            <TextField label={t('users.email')} type="email" dir="ltr" maxLength={320} required value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })} error={errors.email} />
            <Select label={t('users.platformRole')} options={PLATFORM_ROLES.map(role=>({value:role,label:ROLE_LABELS[role]}))} value={form.role} disabled={isSelf} onChange={event=>setForm({...form,role:event.target.value as PlatformRole})} />
            <Select label={t('users.accountStatus')} options={[{value:'active',label:t('users.active')},{value:'disabled',label:t('users.disabledSignsOut')}]} value={form.status} disabled={isSelf} onChange={event=>setForm({...form,status:event.target.value as UserStatus})} />
            {isSelf ? (
              <p className="flex items-start gap-2 text-sm text-ink-600 sm:col-span-2">
                <Icon name="info" size={16} className="mt-0.5 shrink-0" />
                {t('users.selfNote')}
              </p>
            ) : null}
            <div className="sm:col-span-2"><Button type="submit" loading={busy}>{t('users.save')}</Button></div>
          </form>
        </div>

        {user.memberships.length ? (
          <div className="px-5 py-6 sm:px-6">
            <h3 className="mb-3">{t('users.orgRoles')}</h3>
            <ul className="flex flex-col divide-y divide-ink-100 rounded-control border border-ink-200">
              {user.memberships.map((membership) => (
                <MembershipRow key={membership.id} userId={user.id} membership={membership}
                  onChanged={onChanged} onError={setAlert} />
              ))}
            </ul>
          </div>
        ) : null}

        {isSelf ? null : (
          <div className="px-5 py-5 sm:px-6">
            <ResetPassword user={user} onError={setAlert}>
              <Button variant="danger" icon="trash" onClick={() => void onDelete()}>
                {t('users.delete')}
              </Button>
            </ResetPassword>
          </div>
        )}
      </div>
    </section>
  )
}

type CreateField = 'fullName' | 'email'

/** A platform admin creates a consumer or another platform admin. Like a staff account or a reset, the
 *  temporary password is shown once and must be replaced at the first sign-in (there is no email delivery). */
function CreateUser({ onCreated }: { onCreated: (account: { email: string; password: string }) => Promise<void> }) {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const t = useT()
  const empty = { fullName: '', email: '', role: 'consumer' as PlatformRole }
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(empty)
  const [errors, setErrors] = useState<FieldErrors<CreateField>>({})
  const [alert, setAlert] = useState<string>()
  const [busy, setBusy] = useState(false)

  function close() {
    setOpen(false)
    setForm(empty)
    setErrors({})
    setAlert(undefined)
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setAlert(undefined)
    const clientErrors: FieldErrors<CreateField> = {}
    const nameError = validateFullName(form.fullName)
    const emailError = validateEmail(form.email)
    if (nameError) clientErrors.fullName = nameError
    if (emailError) clientErrors.email = emailError
    setErrors(clientErrors)
    focusInvalid()
    if (Object.keys(clientErrors).length) return

    setBusy(true)
    try {
      const result = await http.post<{ user: AdminUser; temporary_password: string }>('/admin/users', {
        full_name: form.fullName.trim(), email: form.email.trim(), role: form.role,
      })
      close()
      // The page shows the password once, under its header.
      await onCreated({ email: result.user.email, password: result.temporary_password })
    } catch (error) {
      setErrors(serverFieldErrors(error, { full_name: 'fullName', email: 'email' }))
      focusInvalid()
      setAlert(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button icon="plus" onClick={() => setOpen(true)}>{t('users.create')}</Button>
      <Modal open={open} title={t('users.createTitle')} onClose={close}
        footer={
          <>
            <Button variant="secondary" onClick={close}>{t('ui.cancel')}</Button>
            <Button type="submit" form="create-user-form" loading={busy}>{t('users.create')}</Button>
          </>
        }>
        <form ref={formRef} id="create-user-form" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          <p className="text-sm text-ink-600">{t('users.createBody')}</p>
          <FormAlert message={alert} />
          <TextField label={t('users.fullName')} maxLength={120} required autoComplete="off" value={form.fullName}
            onChange={(event) => setForm({ ...form, fullName: event.target.value })} error={errors.fullName} />
          <TextField label={t('users.email')} type="email" dir="ltr" maxLength={320} required autoComplete="off" value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })} error={errors.email} />
          <Select label={t('users.platformRole')} options={PLATFORM_ROLES.map(role=>({value:role,label:ROLE_LABELS[role]}))}
            value={form.role} onChange={event=>setForm({...form,role:event.target.value as PlatformRole})} />
        </form>
      </Modal>
    </>
  )
}

/** Platform admins give a locked-out user a temporary password (there is no email reset). `children`: the other
 *  account actions, placed at the inline end of the same row. */
function ResetPassword({ user, onError, children }: { user: AdminUser; onError: (message: string) => void; children?: ReactNode }) {
  const t = useT()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [temporary, setTemporary] = useState<string>()

  async function reset() {
    setBusy(true)
    try {
      setTemporary((await http.post<{ temporary_password: string }>(`/admin/users/${user.id}/reset-password`)).temporary_password)
    } catch (error) {
      onError(errorMessage(error))
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {temporary ? (
        <Alert variant="success" title={t('users.tempFor', { email: user.email })} onDismiss={() => setTemporary(undefined)}>
          <p>{t('users.tempNote')}</p>
          <TemporaryPassword testId="reset-temporary-password" value={temporary} />
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="secondary" icon="key" onClick={() => setConfirming(true)}>{t('users.reset')}</Button>
        {children}
      </div>
      <Modal open={confirming} title={t('users.resetTitle', { name: user.full_name })} onClose={() => setConfirming(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>{t('ui.cancel')}</Button>
            <Button loading={busy} onClick={() => void reset()}>{t('users.reset')}</Button>
          </>
        }>
        <p>{t('users.resetBody')}</p>
      </Modal>
    </div>
  )
}

function MembershipRow({ userId, membership, onChanged, onError }: {
  userId: string
  membership: Membership
  onChanged: () => Promise<void>
  onError: (message: string) => void
}) {
  const t = useT()
  async function changeRole(role: MemberRole) {
    try {
      await api(`/admin/users/${userId}/memberships/${membership.id}`, { method: 'PATCH', body: { role } })
      await onChanged()
    } catch (error) {
      onError(errorMessage(error))
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
      <span className="flex min-w-0 items-center gap-3">
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-control bg-ink-100 text-ink-600">
          <Icon name="building" size={16} />
        </span>
        <span className="min-w-0 font-medium text-ink-900">
          {membership.organization_name}
          {membership.status === 'inactive' ? <span className="font-normal text-ink-500">{t('users.inactive')}</span> : null}
        </span>
      </span>
      <Select className="w-full sm:w-52" label={t('users.roleIn', { org: membership.organization_name })} hideLabel options={MEMBER_ROLES.map(role=>({value:role,label:ROLE_LABELS[role]}))} value={membership.role} onChange={event=>void changeRole(event.target.value as MemberRole)} />
    </li>
  )
}
