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

/** /admin/audit: the platform audit log, newest first, with filters (HA-05). Read-only: entries cannot be changed. */
export function AdminAuditPage() {
  useDocumentTitle('Audit log')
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
        <h1>Audit log</h1>
        <p className="text-ink-600">
          Every change to accounts, organisations, members, licence documents and API keys, and every record import
          and export. Entries cannot be edited or deleted.
        </p>
      </header>
      <FilterForm key={formKey} label="Filter audit events" spec={AUDIT_FILTERS} applied={filters} appliedErrors={errors}
        onApply={(next) => go(next)}>
        {(draft, set, fieldErrors) => (
          <>
            <TextField label="Search" type="search" hint="Text in the action, actor, target or details." maxLength={200}
              autoComplete="off" value={draft.q} onChange={(e) => set({ q: e.target.value })} />
            <TextField label="Actor email" maxLength={320} autoComplete="off" dir="ltr" value={draft.actor}
              onChange={(e) => set({ actor: e.target.value })} />
            <Select label="Action" placeholder="All actions" options={menu(options?.actions, draft.action)}
              value={draft.action} onChange={(e) => set({ action: e.target.value })} />
            <Select label="Target type" placeholder="All targets" options={menu(options?.target_types, draft.target_type)}
              value={draft.target_type} onChange={(e) => set({ target_type: e.target.value })} />
            <TextField label="From" type="date" hint="UAE time" max={draft.date_to || undefined} value={draft.date_from}
              onChange={(e) => set({ date_from: e.target.value })} />
            <TextField label="To" type="date" hint="UAE time" min={draft.date_from || undefined} error={fieldErrors.date_to}
              value={draft.date_to} onChange={(e) => set({ date_to: e.target.value })} />
          </>
        )}
      </FilterForm>
      <ReviewResults
        what="audit events" blocked={blocked} data={data} error={error} loading={loading} filtered={hasFilters(filters)}
        emptyTitle="No audit events yet" emptyDescription="Administrative changes will be listed here."
        onClear={() => go(emptyFilters(AUDIT_FILTERS))} page={page} pageSearch={pageSearch}
        onPage={(next) => go(filters, next)}>
        {(rows) => (
          <Table<AuditEvent> caption="Audit events, newest first" rows={rows} rowKey={(e) => e.id} columns={[
            {
              key: 'when', header: 'When (UAE)',
              render: (e) => <time dateTime={e.created_at} className="whitespace-nowrap">{formatDateTime(e.created_at)}</time>,
            },
            {
              key: 'actor', header: 'Actor',
              render: (e) => (
                <span dir="ltr" className="break-words">
                  {e.actor_label}
                  {e.actor_id ? null : <span className="text-ink-500"> (account deleted)</span>}
                </span>
              ),
            },
            { key: 'action', header: 'Action', render: (e) => <code className="whitespace-nowrap font-mono">{e.action}</code> },
            { key: 'target', header: 'Target', render: (e) => <Target event={e} /> },
            { key: 'details', header: 'Details', render: (e) => <Details details={e.details} /> },
          ]} />
        )}
      </ReviewResults>
    </section>
  )
}

function Target({ event }: { event: AuditEvent }) {
  return (
    <div className="flex flex-col">
      <span>{event.target_type}</span>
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
          <dt className="font-medium text-ink-700">{key}</dt>
          <dd className="break-words text-ink-600">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
