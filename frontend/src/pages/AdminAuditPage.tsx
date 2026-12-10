import { EmailAddress, FilterForm, Labelled, ResponsiveTable, ReviewResults, STACK_CELL } from '../components/AdminReview'
import { Avatar, PageHeader, Select, Table, TextField } from '../components/ui'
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
      <PageHeader title={t('audit.title')} description={t('audit.intro')} />
      <FilterForm key={formKey} label={t('audit.filter')} spec={AUDIT_FILTERS} applied={filters} appliedErrors={errors}
        columns={3} onApply={(next) => go(next)}>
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
        emptyTitle={t('audit.empty')} emptyDescription={t('audit.emptyBody')} emptyIcon="history"
        onClear={() => go(emptyFilters(AUDIT_FILTERS))} page={page} pageSearch={pageSearch}
        onPage={(next) => go(filters, next)}>
        {(rows) => (
          // Five wide columns: a table from xl, a card per event under it.
          <ResponsiveTable stackBelow="xl">
            <Table<AuditEvent> caption={t('audit.caption')} rows={rows} rowKey={(e) => e.id} columns={[
              {
                key: 'when', header: t('audit.when'), className: STACK_CELL.detail,
                render: (e) => (
                  <Labelled label={t('audit.when')}>
                    <time dateTime={e.created_at} className="whitespace-nowrap text-ink-700">{formatDateTime(e.created_at)}</time>
                  </Labelled>
                ),
              },
              { key: 'actor', header: t('audit.actor'), className: STACK_CELL.pair, render: (e) => <Labelled label={t('audit.actor')}><Actor event={e} /></Labelled> },
              { key: 'action', header: t('audit.action'), className: STACK_CELL.detail, render: (e) => <Labelled label={t('audit.action')}><ActionCode action={e.action} /></Labelled> },
              { key: 'target', header: t('audit.target'), className: STACK_CELL.pair, render: (e) => <Labelled label={t('audit.target')}><Target event={e} /></Labelled> },
              { key: 'details', header: t('audit.details'), className: STACK_CELL.wide, render: (e) => <Labelled above label={t('audit.details')}><Details details={e.details} /></Labelled> },
            ]} />
          </ResponsiveTable>
        )}
      </ReviewResults>
    </section>
  )
}

/** Who did it: initials and the email the log recorded (kept even after the account is deleted). */
function Actor({ event }: { event: AuditEvent }) {
  const t = useT()
  return (
    // From xl the column is wide enough for a usual address on one line; a long one wraps before its "@".
    <div className="flex items-center gap-2.5 xl:min-w-[14rem]">
      <Avatar name={event.actor_label} size="sm" />
      <span className="min-w-0">
        <EmailAddress value={event.actor_label} className="text-ink-900" />
        {event.actor_id ? null : <span className="text-ink-600">{t('audit.accountDeleted')}</span>}
      </span>
    </div>
  )
}

/** The action code as the API records it (deliberately untranslated, HA-05), on a chip: the area in grey, the verb
 *  in bold, so "organization.approved" and "organization.rejected" tell apart at a glance. */
function ActionCode({ action }: { action: string }) {
  const split = action.lastIndexOf('.') + 1
  return (
    // The two parts may wrap onto two lines in a narrow card; neither breaks inside.
    <code dir="ltr" className="inline-flex flex-wrap rounded-md bg-ink-100 px-2 py-0.5 font-mono text-xs leading-5 text-ink-900 ring-1 ring-inset ring-ink-200">
      {split > 0 ? <span className="text-ink-600">{action.slice(0, split)}</span> : null}
      <span className="font-semibold">{action.slice(split)}</span>
    </code>
  )
}

function Target({ event }: { event: AuditEvent }) {
  return (
    <div className="flex flex-col items-start gap-0.5 2xl:min-w-[10rem]">
      <bdi dir="ltr" className="font-medium text-ink-900">{event.target_type}</bdi>
      <bdi dir="ltr" className="break-all font-mono text-xs text-ink-600">{event.target_id}</bdi>
    </div>
  )
}

/** The event's details as a key/value list; codes and values stay as recorded, isolated so they keep their order. */
function Details({ details }: { details: Record<string, unknown> }) {
  const lines = auditDetailLines(details)
  if (lines.length === 0) return <span className="text-ink-500">—</span>
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs leading-5 xl:min-w-[10rem] 2xl:min-w-[14rem]">
      {lines.map(([key, value], index) => (
        <div key={`${key}-${index}`} className="contents">
          <dt className="font-mono text-ink-600"><bdi dir="ltr">{key}</bdi></dt>
          <dd className="wrap-anywhere text-ink-900"><bdi>{value}</bdi></dd>
        </div>
      ))}
    </dl>
  )
}
