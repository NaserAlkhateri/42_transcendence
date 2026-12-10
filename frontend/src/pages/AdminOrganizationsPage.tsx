import { useCallback, useEffect, useState, type FormEvent } from 'react'

import { MembersPanel } from '../components/MembersPanel'
import { DocumentList } from '../components/LicenceDocuments'
import { OrganizationFields } from '../components/OrganizationFields'
import { Alert, Badge, Button, Card, FormAlert, Modal, Pagination, Select, Table, Textarea, TextField, useFocusFirstInvalid } from '../components/ui'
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

  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>{t('adminOrg.title')}</h1>
        <Button onClick={() => setCreating(true)}>{t('adminOrg.add')}</Button>
      </div>

      <form role="search" onSubmit={onSearch} className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <TextField label={t('adminOrg.search')} type="search" maxLength={200}
            value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} />
        </div>
        <Select label={t('adminOrg.status')} placeholder={t('adminOrg.anyStatus')} value={draft.status}
          options={(Object.keys(STATUS_LABELS) as OrganizationStatus[]).map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
          onChange={(event) => setDraft({ ...draft, status: event.target.value as Filters['status'] })} />
        <Select label={t('adminOrg.type')} placeholder={t('adminOrg.anyType')} value={draft.kind}
          options={(Object.keys(KIND_LABELS) as OrganizationKind[]).map((k) => ({ value: k, label: KIND_LABELS[k] }))}
          onChange={(event) => setDraft({ ...draft, kind: event.target.value as Filters['kind'] })} />
        <Select label={t('adminOrg.emirate')} placeholder={t('adminOrg.anyEmirate')} value={draft.emirate}
          options={emirateOptions()}
          onChange={(event) => setDraft({ ...draft, emirate: event.target.value as Filters['emirate'] })} />
        <Button type="submit">{t('adminOrg.searchButton')}</Button>
      </form>

      <FormAlert message={loadError} />
      {pendingOnPage > 0 ? (
        <Alert variant="warning">{t('adminOrg.pending', { count: pendingOnPage })}</Alert>
      ) : null}

      <Table<AdminOrganization> caption={t('adminOrg.caption')} rows={data?.items ?? []}
        rowKey={(item) => item.id}
        emptyMessage={data ? t('adminOrg.noMatch') : loadError ? t('adminOrg.loadFailed') : t('adminOrg.loading')}
        columns={[
          { key: 'name', header: t('adminOrg.name'), render: (item) => item.name },
          { key: 'licence', header: t('adminOrg.licence'), render: (item) => <LtrText className="font-mono">{item.registration_number}</LtrText> },
          { key: 'emirate', header: t('adminOrg.emirate'), render: (item) => (item.emirate ? emirateLabel(item.emirate) : '—') },
          { key: 'kind', header: t('adminOrg.type'), render: (item) => KIND_LABELS[item.kind] },
          { key: 'status', header: t('adminOrg.status'), render: (item) => <Badge variant={STATUS_BADGE[item.status]}>{STATUS_LABELS[item.status]}</Badge> },
          { key: 'members', header: t('adminOrg.members'), render: (item) => formatNumber(item.member_count) },
          { key: 'records', header: t('adminOrg.records'), render: (item) => formatNumber(item.record_count) },
          {
            key: 'actions', header: t('adminOrg.actions'),
            render: (item) => (
              <Button variant="ghost" size="sm" onClick={() => setSelectedId(item.id)}
                aria-label={item.status === 'pending' ? t('adminOrg.reviewName', { name: item.name }) : t('adminOrg.manageName', { name: item.name })}>
                {item.status === 'pending' ? t('adminOrg.review') : t('adminOrg.manage')}
              </Button>
            ),
          },
        ]} />
      {data && <Pagination total={data.total} pageSize={data.page_size} page={page} onPageChange={setPage} />}

      {selectedId ? (
        <ManageOrganization key={selectedId} id={selectedId} onClose={() => setSelectedId(undefined)} onChanged={load} />
      ) : null}

      <CreateOrganization open={creating} onClose={() => setCreating(false)}
        onCreated={async (created) => { setCreating(false); setSelectedId(created.id); await load() }} />
    </section>
  )
}

function ManageOrganization({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => Promise<void> }) {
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

  if (!organization) {
    return <Card title={t('adminOrg.organisation')}>{alert ? <Alert variant="danger">{alert}</Alert> : <p className="text-ink-600">{t('adminOrg.loadingShort')}</p>}</Card>
  }

  return (
    <Card title={t('adminOrg.manageName', { name: organization.name })}
      actions={<Button variant="ghost" size="sm" onClick={onClose}>{t('adminOrg.close')}</Button>}>
      <div className="flex flex-col gap-6">
        <FormAlert message={alert} />

        <div className="flex flex-wrap items-center gap-3">
          <Badge variant={STATUS_BADGE[organization.status]}>{STATUS_LABELS[organization.status]}</Badge>
          <span className="text-sm text-ink-600">
            {t('adminOrg.registered', { date: formatDay(organization.created_at) })}
            {organization.reviewed_at ? t('adminOrg.lastReviewed', { date: formatDay(organization.reviewed_at) }) : ''}
          </span>
        </div>
        {organization.status === 'rejected' ? (
          <Alert variant="danger" title={t('adminOrg.rejectionReason')}>{organization.rejection_reason}</Alert>
        ) : null}

        <section aria-labelledby="review-heading" className="flex flex-col gap-3">
          <h3 id="review-heading">{t('adminOrg.reviewHeading')}</h3>
          <p className="text-sm text-ink-600">
            {t('adminOrg.reviewBody')}
          </p>
          <div className="flex flex-wrap gap-3">
            {organization.status !== 'approved' ? (
              <Button loading={busy}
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

        <section aria-labelledby="licence-documents-heading" className="flex flex-col gap-2">
          <h3 id="licence-documents-heading">{t('adminOrg.documents')}</h3>
          <DocumentList documents={organization.documents} path={documentsPath(organization.id, true)}
            onRemoved={(removed) => setOrganization((current) => current ? {
              ...current, documents: current.documents.map((file) => file.id === removed.id ? removed : file),
            } : current)} />
        </section>

        <EditDetails key={organization.updated_at} organization={organization}
          onSave={(changes) => act(() => http.patch<AdminOrganizationDetail>(`/admin/organizations/${organization.id}`, changes))} />

        <MembersPanel organizationId={organization.id} onChanged={() => void onChanged()} />

        <div className="border-t border-ink-200 pt-4">
          <Button variant="danger" disabled={organization.documents.some((file) => !file.deleted_at || file.removal_pending)}
            onClick={() => setDeleting(true)}>{t('adminOrg.delete')}</Button>
          {organization.documents.some((file) => !file.deleted_at || file.removal_pending) ? (
            <p className="mt-2 text-sm text-ink-600">{t('adminOrg.removeDocsFirst')}</p>
          ) : null}
        </div>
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
              onClose()
            }).catch(() => setDeleting(false))}>{t('adminOrg.deletePermanently')}</Button>
          </>
        }>
        <p>
          {t('adminOrg.deleteMembers', { count: organization.member_count })}
          {t('adminOrg.deleteRecords', { count: organization.record_count, name: organization.name })}
        </p>
      </Modal>
    </Card>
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
      <h3 id="details-heading" className="mb-2">{t('adminOrg.details')}</h3>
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
