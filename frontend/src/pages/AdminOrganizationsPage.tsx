import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'

import { FilterToggle, Labelled, ResponsiveTable, STACK_CELL } from '../components/AdminReview'
import { MembersPanel } from '../components/MembersPanel'
import { DocumentList } from '../components/LicenceDocuments'
import { OrganizationFields } from '../components/OrganizationFields'
import { Alert, Badge, Button, FormAlert, Icon, Modal, PageHeader, Pagination, Select, Spinner, Table, Textarea, TextField, Toolbar, useFocusFirstInvalid } from '../components/ui'
import { cx } from '../components/ui/cx'
import { errorMessage, http, serverFieldErrors } from '../lib/api'
import { documentsPath } from '../lib/licenceDocuments'
import {
  EMPTY_ORGANIZATION_FORM,
  emirateLabel,
  emirateOptions,
  KIND_LABELS,
  ORGANIZATION_SERVER_FIELDS,
  REASON_MAX_LENGTH,
  STATUS_BADGE,
  STATUS_LABELS,
  formFromOrganization,
  formatDay,
  organizationPayload,
  validateOrganization,
  validateRejectionReason,
  type AdminOrganization,
  type AdminOrganizationDetail,
  type Emirate,
  type OrganizationField,
  type OrganizationKind,
  type OrganizationPage,
  type OrganizationStatus,
} from '../lib/organizations'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import type { FieldErrors } from '../lib/validation'
import { formatNumber } from '../i18n/core'
import { useT } from '../i18n/context'
import { LtrText } from '../i18n/LtrText'

interface Filters {
  q: string
  status: OrganizationStatus | ''
  kind: OrganizationKind | ''
  emirate: Emirate | ''
}

const PAGE_SIZE = 20

/** /admin/organizations: the registration review queue (pending first) and organisation CRUD. */
export function AdminOrganizationsPage() {
  const t = useT()
  useDocumentTitle(t('adminOrg.title'))
  const [draft, setDraft] = useState<Filters>({ q: '', status: '', kind: '', emirate: '' })
  const [filters, setFilters] = useState<Filters>(draft)
  const [page, setPage] = useState(1)
  const [data, setData] = useState<OrganizationPage>()
  const [loadError, setLoadError] = useState<string>()
  const [selectedId, setSelectedId] = useState<string>()
  const [creating, setCreating] = useState(false)

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) })
    if (filters.q.trim()) params.set('q', filters.q.trim())
    if (filters.status) params.set('status', filters.status)
    if (filters.kind) params.set('kind', filters.kind)
    if (filters.emirate) params.set('emirate', filters.emirate)
    try {
      setData(await http.get<OrganizationPage>(`/admin/organizations?${params}`))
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

  const pendingOnPage = data?.items.filter((item) => item.status === 'pending').length ?? 0
  // On phones the status, type and emirate menus fold behind a "Filters" button; the search field stays.
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filterFieldsId = useId()

  // The panel opens under the list: bring it into view (at once when the user prefers reduced motion) and move focus
  // to its heading, so keyboard and screen-reader users land in it. Closing it returns focus to the button that
  // opened it, or to the main content when the organisation was deleted.
  const panelRef = useRef<HTMLDivElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const focusAfterClose = useRef<'opener' | 'main' | null>(null)
  const revealPanel = useCallback(() => {
    const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    panelRef.current?.scrollIntoView?.({ behavior: still ? 'auto' : 'smooth', block: 'start' })
  }, [])
  useEffect(() => {
    if (!selectedId) {
      const target = focusAfterClose.current
      focusAfterClose.current = null
      if (target === 'opener' && opener.current?.isConnected) opener.current.focus()
      else if (target) document.getElementById('main')?.focus()
      return
    }
    revealPanel()
    panelRef.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
  }, [selectedId, revealPanel])

  function closePanel(deleted = false) {
    focusAfterClose.current = deleted ? 'main' : 'opener'
    setSelectedId(undefined)
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader title={t('adminOrg.title')} description={t('adminOrg.intro')}
        actions={<Button ref={addButton} icon="plus" onClick={() => setCreating(true)}>{t('adminOrg.add')}</Button>} />

      <Toolbar role="search" onSubmit={onSearch}
        actions={<Button type="submit" icon="search">{t('adminOrg.searchButton')}</Button>}>
        <TextField label={t('adminOrg.search')} type="search" maxLength={200}
          value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} />
        <FilterToggle open={filtersOpen} active={[filters.status, filters.kind, filters.emirate].filter(Boolean).length}
          controls={filterFieldsId} onToggle={() => setFiltersOpen(!filtersOpen)} />
        {/* `contents`: the menus stay cells of the toolbar's grid; on phones the whole group folds away. */}
        <div id={filterFieldsId} className={filtersOpen ? 'contents' : 'contents max-sm:hidden'}>
          <Select label={t('adminOrg.status')} placeholder={t('adminOrg.anyStatus')} value={draft.status}
            options={(Object.keys(STATUS_LABELS) as OrganizationStatus[]).map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
            onChange={(event) => setDraft({ ...draft, status: event.target.value as Filters['status'] })} />
          <Select label={t('adminOrg.type')} placeholder={t('adminOrg.anyType')} value={draft.kind}
            options={(Object.keys(KIND_LABELS) as OrganizationKind[]).map((k) => ({ value: k, label: KIND_LABELS[k] }))}
            onChange={(event) => setDraft({ ...draft, kind: event.target.value as Filters['kind'] })} />
          <Select label={t('adminOrg.emirate')} placeholder={t('adminOrg.anyEmirate')} value={draft.emirate}
            options={emirateOptions()}
            onChange={(event) => setDraft({ ...draft, emirate: event.target.value as Filters['emirate'] })} />
        </div>
      </Toolbar>

      <FormAlert message={loadError} />
      {pendingOnPage > 0 ? (
        <Alert variant="warning">{t('adminOrg.pending', { count: pendingOnPage })}</Alert>
      ) : null}

      <div className="flex flex-col gap-3">
        {/* A table from lg (the trade licence only from xl), a card per organisation under it. The kind is the tile's
            icon (named for screen readers) and the emirate sits under the name. */}
        <ResponsiveTable>
          <Table<AdminOrganization> caption={t('adminOrg.caption')} rows={data?.items ?? []}
            rowKey={(item) => item.id}
            emptyMessage={data ? t('adminOrg.noMatch') : loadError ? t('adminOrg.loadFailed') : t('adminOrg.loading')}
            columns={[
              {
                key: 'name', header: t('adminOrg.name'), className: STACK_CELL.title,
                render: (item) => (
                  <div className="flex items-center gap-3 lg:min-w-[12rem]">
                    <KindTile kind={item.kind} />
                    <div className="min-w-0">
                      <div className="break-words font-medium text-ink-900">{item.name}</div>
                      {item.emirate ? <div className="text-ink-600">{emirateLabel(item.emirate)}</div> : null}
                    </div>
                  </div>
                ),
              },
              {
                key: 'licence', header: t('adminOrg.licence'), className: cx(STACK_CELL.pair, 'lg:max-xl:hidden'),
                render: (item) => (
                  <Labelled label={t('adminOrg.licence')}>
                    <LtrText className="font-mono text-[0.8125rem] text-ink-700 wrap-anywhere">{item.registration_number}</LtrText>
                  </Labelled>
                ),
              },
              { key: 'status', header: t('adminOrg.status'), className: STACK_CELL.detail, render: (item) => <Labelled label={t('adminOrg.status')}><StatusBadge status={item.status} /></Labelled> },
              {
                key: 'members', header: t('adminOrg.members'), numeric: true, className: STACK_CELL.detail,
                render: (item) => <Labelled label={t('adminOrg.members')}>{formatNumber(item.member_count)}</Labelled>,
              },
              {
                key: 'records', header: t('adminOrg.records'), numeric: true, className: STACK_CELL.detail,
                render: (item) => <Labelled label={t('adminOrg.records')}>{formatNumber(item.record_count)}</Labelled>,
              },
              {
                // Row actions sit at the inline end, like the numbers; 40px tall where the rows are cards (touch).
                // Pending registrations ask for a review.
                key: 'actions', header: t('adminOrg.actions'), numeric: true, className: STACK_CELL.action,
                render: (item) => (
                  <Button variant="secondary" size="sm" className="max-lg:h-10"
                    onClick={(event) => { opener.current = event.currentTarget; setSelectedId(item.id) }}
                    aria-label={item.status === 'pending' ? t('adminOrg.reviewName', { name: item.name }) : t('adminOrg.manageName', { name: item.name })}>
                    {item.status === 'pending' ? t('adminOrg.review') : t('adminOrg.manage')}
                  </Button>
                ),
              },
            ]} />
        </ResponsiveTable>
        {data && <Pagination total={data.total} pageSize={data.page_size} page={page} onPageChange={setPage} />}
      </div>

      {selectedId ? (
        <div ref={panelRef} className="scroll-mt-20">
          <ManageOrganization key={selectedId} id={selectedId} onClose={closePanel} onChanged={load} onLoaded={revealPanel} />
        </div>
      ) : null}

      <CreateOrganization open={creating} onClose={() => setCreating(false)}
        onCreated={async (created) => { opener.current = addButton.current; setCreating(false); setSelectedId(created.id); await load() }} />
    </section>
  )
}

function StatusBadge({ status }: { status: OrganizationStatus }) {
  return <Badge dot variant={STATUS_BADGE[status]} className="whitespace-nowrap">{STATUS_LABELS[status]}</Badge>
}

/** A small tile with the kind's icon (a wrench for a workshop, a car for a dealership), so the list scans by kind.
 *  It is the only place the list shows the kind, so it is named ("Workshop") for screen readers and on hover. */
function KindTile({ kind, large = false, className }: { kind: OrganizationKind; large?: boolean; className?: string }) {
  return (
    <span role="img" aria-label={KIND_LABELS[kind]} title={KIND_LABELS[kind]}
      className={cx('flex shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-700', large ? 'size-12' : 'size-8', className)}>
      <Icon name={kind === 'dealership' ? 'car' : 'wrench'} size={large ? 22 : 16} />
    </span>
  )
}

function ManageOrganization({ id, onClose, onChanged, onLoaded }: {
  id: string
  /** `deleted`: the organisation is gone, so focus cannot return to its row. */
  onClose: (deleted?: boolean) => void
  onChanged: () => Promise<void>
  /** Once the details are shown: the page scrolls the panel into view again, now that it is taller than the
   *  loading card (near the end of the page, the first scroll could not reach it). */
  onLoaded: () => void
}) {
  const t = useT()
  const [organization, setOrganization] = useState<AdminOrganizationDetail>()
  const [alert, setAlert] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    http.get<AdminOrganizationDetail>(`/admin/organizations/${id}`, { signal: controller.signal })
      .then(setOrganization)
      .catch((error: unknown) => { if (!controller.signal.aborted) setAlert(errorMessage(error)) })
    return () => controller.abort()
  }, [id])

  const loaded = organization !== undefined
  useEffect(() => {
    if (loaded) onLoaded()
  }, [loaded, onLoaded])

  async function act(request: () => Promise<AdminOrganizationDetail | void>) {
    setAlert(undefined)
    setBusy(true)
    try {
      const updated = await request()
      if (updated) setOrganization(updated)
      await onChanged()
    } catch (error) {
      setAlert(errorMessage(error))
      throw error
    } finally {
      setBusy(false)
    }
  }

  const headingId = useId()

  // Files still on record (or whose removal must be retried) keep the organisation from being deleted.
  const documentsLeft = organization?.documents.some((file) => !file.deleted_at || file.removal_pending) ?? false

  // One header while loading and once loaded: the heading is the same element, so focus placed on it when the panel
  // opens stays there when the details arrive.
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <div className="rounded-card border border-ink-200 bg-white">
        <div className="flex items-start justify-between gap-3 border-b border-ink-200 px-5 py-5 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            {organization ? <KindTile kind={organization.kind} large className="max-sm:hidden" /> : null}
            <div className="min-w-0">
              {/* Focus lands here when the panel opens (tabIndex -1: reachable by script, not by Tab). */}
              <h2 id={headingId} tabIndex={-1} className="break-words">
                {organization ? t('adminOrg.manageName', { name: organization.name }) : t('adminOrg.organisation')}
              </h2>
              {organization ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-ink-600">
                  <StatusBadge status={organization.status} />
                  <span>
                    {t('adminOrg.registered', { date: formatDay(organization.created_at) })}
                    {organization.reviewed_at ? t('adminOrg.lastReviewed', { date: formatDay(organization.reviewed_at) }) : ''}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
          <Button variant="ghost" size="sm" icon="close" onClick={() => onClose()} className="shrink-0 max-sm:h-10">{t('adminOrg.close')}</Button>
        </div>

        {!organization ? (
          <div className="px-5 py-6 sm:px-6">
            {alert ? <Alert variant="danger">{alert}</Alert> : (
              <p className="flex items-center gap-2.5 text-ink-600"><Spinner size="sm" label={t('adminOrg.loadingShort')} /><span aria-hidden="true">{t('adminOrg.loadingShort')}</span></p>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-6 px-5 py-6 sm:px-6">
            <FormAlert message={alert} />

            {/* The decision, tinted while the registration waits for it: what to check, then the buttons at the end. */}
            <section aria-labelledby="review-heading"
              className={cx('flex flex-col gap-4 rounded-control p-4 ring-1 ring-inset sm:p-5 lg:flex-row lg:items-start lg:justify-between lg:gap-8',
                organization.status === 'pending' ? 'bg-warning-50 ring-warning-200' : 'bg-ink-50 ring-ink-200')}>
              <div className="flex min-w-0 max-w-[72ch] flex-col gap-2">
                <h3 id="review-heading">{t('adminOrg.reviewHeading')}</h3>
                <p className="text-sm text-ink-700">{t('adminOrg.reviewBody')}</p>
                {organization.status === 'rejected' ? (
                  <Alert variant="danger" title={t('adminOrg.rejectionReason')} className="mt-1">{organization.rejection_reason}</Alert>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-wrap gap-3">
                {organization.status !== 'approved' ? (
                  <Button icon="check" loading={busy}
                    onClick={() => void act(() => http.post<AdminOrganizationDetail>(`/admin/organizations/${organization.id}/approve`)).catch(() => {})}>
                    {t('adminOrg.approve')}
                  </Button>
                ) : null}
                {organization.status !== 'rejected' ? (
                  <Button variant="secondary" onClick={() => setRejecting(true)}>
                    {organization.status === 'approved' ? t('adminOrg.withdraw') : t('adminOrg.reject')}
                  </Button>
                ) : null}
              </div>
            </section>

            <section aria-labelledby="licence-documents-heading" className="flex flex-col gap-3">
              <h3 id="licence-documents-heading" className="flex items-center gap-2">
                <Icon name="document" size={18} className="text-ink-500" />
                {t('adminOrg.documents')}
              </h3>
              <DocumentList documents={organization.documents} path={documentsPath(organization.id, true)}
                onRemoved={(removed) => setOrganization((current) => current ? {
                  ...current, documents: current.documents.map((file) => file.id === removed.id ? removed : file),
                } : current)} />
            </section>

            <div className="border-t border-ink-200 pt-6">
              <EditDetails key={organization.updated_at} organization={organization}
                onSave={(changes) => act(() => http.patch<AdminOrganizationDetail>(`/admin/organizations/${organization.id}`, changes))} />
            </div>
          </div>
        )}
      </div>

      {organization ? (
        <>
        <MembersPanel organizationId={organization.id} onChanged={() => void onChanged()} />

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-danger-200 bg-white px-5 py-4 sm:px-6">
          <p className="max-w-[60ch] text-sm text-ink-600">{documentsLeft ? t('adminOrg.removeDocsFirst') : t('adminOrg.deleteNote')}</p>
          <Button variant="danger" icon="trash" disabled={documentsLeft} onClick={() => setDeleting(true)}>{t('adminOrg.delete')}</Button>
        </div>

        <RejectModal open={rejecting} organizationName={organization.name} busy={busy}
          onClose={() => setRejecting(false)}
          onReject={async (reason) => {
            await act(() => http.post<AdminOrganizationDetail>(`/admin/organizations/${organization.id}/reject`, { reason }))
            setRejecting(false)
          }} />

        <Modal open={deleting} title={t('adminOrg.deleteTitle', { name: organization.name })} onClose={() => setDeleting(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDeleting(false)}>{t('ui.cancel')}</Button>
              <Button variant="danger" loading={busy} onClick={() => void act(async () => {
                await http.delete(`/admin/organizations/${organization.id}`)
                setDeleting(false)
                onClose(true)
              }).catch(() => setDeleting(false))}>{t('adminOrg.deletePermanently')}</Button>
            </>
          }>
          <p>
            {t('adminOrg.deleteMembers', { count: organization.member_count })}
            {t('adminOrg.deleteRecords', { count: organization.record_count, name: organization.name })}
          </p>
        </Modal>
        </>
      ) : null}
    </section>
  )
}

function EditDetails({ organization, onSave }: {
  organization: AdminOrganizationDetail
  onSave: (changes: Record<string, string>) => Promise<void>
}) {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const t = useT()
  const [form, setForm] = useState(formFromOrganization(organization))
  const [errors, setErrors] = useState<FieldErrors<OrganizationField>>({})

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const clientErrors = validateOrganization(form)
    setErrors(clientErrors)
    focusInvalid()
    if (Object.keys(clientErrors).length) return
    const changes = organizationPayload(form, organization)
    if (!Object.keys(changes).length) return
    try {
      await onSave(changes)
    } catch (error) {
      setErrors(serverFieldErrors(error, ORGANIZATION_SERVER_FIELDS))
      focusInvalid()
    }
  }

  return (
    <section aria-labelledby="details-heading">
      <h3 id="details-heading" className="mb-4">{t('adminOrg.details')}</h3>
      <form ref={formRef} noValidate onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
        <OrganizationFields form={form} errors={errors} onChange={setForm} />
        <div className="sm:col-span-2"><Button type="submit" variant="secondary">{t('adminOrg.saveDetails')}</Button></div>
      </form>
    </section>
  )
}

function RejectModal({ open, organizationName, busy, onClose, onReject }: {
  open: boolean
  organizationName: string
  busy: boolean
  onClose: () => void
  onReject: (reason: string) => Promise<void>
}) {
  const t = useT()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string>()

  async function submit() {
    const problem = validateRejectionReason(reason)
    setError(problem)
    if (problem) return
    try {
      await onReject(reason.trim())
      setReason('')
    } catch (failure) {
      setError(serverFieldErrors(failure, { reason: 'reason' as const }).reason ?? errorMessage(failure))
    }
  }

  return (
    <Modal open={open} title={t('adminOrg.rejectTitle', { name: organizationName })} onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="danger" loading={busy} onClick={() => void submit()}>{t('adminOrg.reject')}</Button>
        </>
      }>
      <Textarea label={t('adminOrg.reasonLabel')} required maxLength={REASON_MAX_LENGTH} value={reason} error={error}
        onChange={(event) => setReason(event.target.value)}
        hint={t('adminOrg.reasonHint')} />
    </Modal>
  )
}

function CreateOrganization({ open, onClose, onCreated }: {
  open: boolean
  onClose: () => void
  onCreated: (organization: AdminOrganizationDetail) => Promise<void>
}) {
  const t = useT()
  const [form, setForm] = useState(EMPTY_ORGANIZATION_FORM)
  const [errors, setErrors] = useState<FieldErrors<OrganizationField>>({})
  const [alert, setAlert] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit() {
    setAlert(undefined)
    const clientErrors = validateOrganization(form)
    setErrors(clientErrors)
    if (Object.keys(clientErrors).length) return
    setBusy(true)
    try {
      const created = await http.post<AdminOrganizationDetail>('/admin/organizations', organizationPayload(form))
      setForm(EMPTY_ORGANIZATION_FORM)
      await onCreated(created)
    } catch (error) {
      setErrors(serverFieldErrors(error, ORGANIZATION_SERVER_FIELDS))
      setAlert(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} title={t('adminOrg.addTitle')} onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('ui.cancel')}</Button>
          <Button loading={busy} onClick={() => void submit()}>{t('adminOrg.addApprove')}</Button>
        </>
      }>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-600">{t('adminOrg.addNote')}</p>
        <FormAlert message={alert} />
        <OrganizationFields form={form} errors={errors} onChange={setForm} />
      </div>
    </Modal>
  )
}
