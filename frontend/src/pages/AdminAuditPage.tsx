import { FilterForm, ReviewResults } from '../components/AdminReview'
import { Select, Table, TextField } from '../components/ui'
import {
  AUDIT_FILTERS,
  auditDetailLines,
  emptyFilters,
  formatDateTime,
  hasFilters,
  reviewApiPath,
  useAddressFilters,
  useAdminGet,
  type AuditEvent,
  type AuditOptions,
  type ReviewPage,
} from '../lib/adminReview'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useT } from '../i18n/context'

/** /admin/audit: the platform audit log, newest first, with filters (HA-05). Read-only: entries cannot be changed. */
export function AdminAuditPage() {
  const t = useT()
  useDocumentTitle(t('audit.title'))
  const { filters, page, errors, blocked, go, formKey, pageSearch } = useAddressFilters(AUDIT_FILTERS)
  const { data, error, loading } = useAdminGet<ReviewPage<AuditEvent>>(
    blocked ? undefined : reviewApiPath('/admin/audit-events', filters, page),
  )
  // The menus list what occurs in the log; while they load, or if they fail, the current value is still offered.
  const { data: options } = useAdminGet<AuditOptions>('/admin/audit-events/options')
  const menu = (values: string[] | undefined, current: string) =>
    [...new Set([...(values ?? []), ...(current ? [current] : [])])].map((value) => ({ value, label: value }))

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1>{t('audit.title')}</h1>
        <p className="text-ink-600">
          {t('audit.intro')}
        </p>
      </header>
      <FilterForm key={formKey} label={t('audit.filter')} spec={AUDIT_FILTERS} applied={filters} appliedErrors={errors}
        onApply={(next) => go(next)}>
        {(draft, set, fieldErrors) => (
          <>
            <TextField label={t('audit.search')} type="search" hint={t('audit.searchHint')} maxLength={200}
              autoComplete="off" value={draft.q} onChange={(e) => set({ q: e.target.value })} />
            <TextField label={t('audit.actorEmail')} maxLength={320} autoComplete="off" dir="ltr" value={draft.actor}
              onChange={(e) => set({ actor: e.target.value })} />
            <Select label={t('audit.action')} placeholder={t('audit.allActions')} options={menu(options?.actions, draft.action)}
              value={draft.action} onChange={(e) => set({ action: e.target.value })} />
            <Select label={t('audit.targetType')} placeholder={t('audit.allTargets')} options={menu(options?.target_types, draft.target_type)}
              value={draft.target_type} onChange={(e) => set({ target_type: e.target.value })} />
            <TextField label={t('audit.from')} type="date" hint={t('audit.uaeTime')} max={draft.date_to || undefined} value={draft.date_from}
              onChange={(e) => set({ date_from: e.target.value })} />
            <TextField label={t('audit.to')} type="date" hint={t('audit.uaeTime')} min={draft.date_from || undefined} error={fieldErrors.date_to}
              value={draft.date_to} onChange={(e) => set({ date_to: e.target.value })} />
          </>
        )}
      </FilterForm>
      <ReviewResults
        what={t('audit.what')} blocked={blocked} data={data} error={error} loading={loading} filtered={hasFilters(filters)}
        emptyTitle={t('audit.empty')} emptyDescription={t('audit.emptyBody')}
        onClear={() => go(emptyFilters(AUDIT_FILTERS))} page={page} pageSearch={pageSearch}
        onPage={(next) => go(filters, next)}>
        {(rows) => (
          <Table<AuditEvent> caption={t('audit.caption')} rows={rows} rowKey={(e) => e.id} columns={[
            {
              key: 'when', header: t('audit.when'),
              render: (e) => <time dateTime={e.created_at} className="whitespace-nowrap">{formatDateTime(e.created_at)}</time>,
            },
            {
              key: 'actor', header: t('audit.actor'),
              render: (e) => (
                <span dir="ltr" className="break-words">
                  {e.actor_label}
                  {e.actor_id ? null : <span className="text-ink-500">{t('audit.accountDeleted')}</span>}
                </span>
              ),
            },
            { key: 'action', header: t('audit.action'), render: (e) => <code dir="ltr" className="whitespace-nowrap font-mono">{e.action}</code> },
            { key: 'target', header: t('audit.target'), render: (e) => <Target event={e} /> },
            { key: 'details', header: t('audit.details'), render: (e) => <Details details={e.details} /> },
          ]} />
        )}
      </ReviewResults>
    </section>
  )
}

function Target({ event }: { event: AuditEvent }) {
  return (
    <div className="flex flex-col">
      <bdi dir="ltr">{event.target_type}</bdi>
      <span dir="ltr" className="break-all font-mono text-xs text-ink-600">{event.target_id}</span>
    </div>
  )
}

function Details({ details }: { details: Record<string, unknown> }) {
  const lines = auditDetailLines(details)
  if (lines.length === 0) return <span className="text-ink-500">—</span>
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs">
      {lines.map(([key, value], index) => (
        <div key={`${key}-${index}`} className="contents">
          <dt dir="ltr" className="font-medium text-ink-700">{key}</dt>
          <dd dir="auto" className="break-words text-ink-600">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
