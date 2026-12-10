import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { errorMessage, http } from '../lib/api'
import type { LiveEvent } from '../lib/liveSocket'
import { useLiveEvents } from '../live/live-context'
import { Button, EmptyState, FormAlert, Icon, Pagination } from './ui'
import { cx } from './ui/cx'
import { formatDate, formatNumber, ltr, t } from '../i18n/core'
import { useLanguage } from '../i18n/context'

interface Notice {
  id: string
  event_type: string
  created_at: string
  read_at: string | null
  vin: string | null
  record_id: string | null
  organization_name: string | null
  status: string | null
}

interface Inbox { items: Notice[]; total: number; unread_count: number }
const PAGE_SIZE = 10

function description(notice: Notice): string {
  const org = notice.organization_name ?? t('notice.yourOrg')
  switch (notice.event_type) {
    case 'record.added': return t('notice.record.added', { vin: ltr(notice.vin ?? '') })
    case 'membership.added': return t('notice.membership.added', { org })
    case 'membership.updated': return t('notice.membership.updated', { org })
    case 'membership.removed': return t('notice.membership.removed', { org })
    case 'organization.registered': return t('notice.organization.registered', { org })
    case 'organization.resubmitted': return t('notice.organization.resubmitted', { org })
    case 'organization.reviewed': return notice.status === 'approved' ? t('notice.organization.approved', { org }) : t('notice.organization.rejected', { org })
    case 'organization.updated': return t('notice.organization.updated', { org })
    case 'organization.deleted': return t('notice.organization.deleted', { org })
    case 'account.updated': return t('notice.account.updated')
    case 'account.password_reset': return t('notice.account.password_reset')
    default: return t('notice.default')
  }
}

export function LiveNotifications() {
  const panelId = useId()
  // Re-render on a language switch: the texts below are read through t().
  useLanguage()
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [inbox, setInbox] = useState<Inbox>()
  const [incoming, setIncoming] = useState<Notice>()
  const [issue, setIssue] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [loadingPage, setLoadingPage] = useState(false)
  const request = useRef<AbortController>(undefined)
  const pendingNotice = useRef<string>(undefined)
  const debounce = useRef<ReturnType<typeof setTimeout>>(undefined)
  const selection = useRef({ unread: false, page: 1 })
  const [view, setView] = useState(selection.current)

  const refresh = useCallback(async (target = selection.current) => {
    request.current?.abort()
    const next = new AbortController()
    request.current = next
    const query = (page: number, unread: boolean) => `/notifications?page_size=${PAGE_SIZE}&page=${page}&unread=${unread}`
    try {
      // When browsing older pages, also fetch the newest page to resolve the latest live alert.
      const pending = pendingNotice.current
      const [result, latest] = await Promise.all([
        http.get<Inbox>(query(target.page, target.unread), { signal: next.signal }),
        pending && (target.page > 1 || target.unread)
          ? http.get<Inbox>(query(1, false), { signal: next.signal }) : undefined,
      ])
      if (next.signal.aborted) return
      const lastPage = Math.max(1, Math.ceil(result.total / PAGE_SIZE))
      const actual = { ...target, page: Math.min(target.page, lastPage) }
      const current = actual.page === target.page ? result
        : await http.get<Inbox>(query(actual.page, actual.unread), { signal: next.signal })
      if (next.signal.aborted) return
      selection.current = actual
      setView(actual)
      setInbox(current)
      setIssue(undefined)
      if (pending && pendingNotice.current === pending) {
        const notice = (latest ?? result).items.find(({ id }) => id === pending)
        if (notice && notice.read_at === null) setIncoming(notice)
        pendingNotice.current = undefined
      }
    } catch (error) {
      if (!next.signal.aborted) setIssue(errorMessage(error))
    } finally {
      if (!next.signal.aborted) setLoadingPage(false)
    }
  }, [])

  useEffect(() => () => { request.current?.abort(); clearTimeout(debounce.current) }, [])
  useLiveEvents(useCallback((event: LiveEvent) => {
    if (event.type === 'notification.created') pendingNotice.current = event.notificationId
    else if (event.type === 'notification.read_state_changed') setIncoming(undefined)
    else if (event.type !== 'connection.ready') return
    if (debounce.current === undefined) {
      debounce.current = setTimeout(() => { debounce.current = undefined; void refresh() }, 50)
    }
  }, [refresh]))

  function choose(next: typeof view) {
    selection.current = next
    setView(next)
    setLoadingPage(true)
    void refresh(next)
  }

  async function mutate(change: () => Promise<unknown>) {
    setBusy(true)
    setIssue(undefined)
    try { await change(); await refresh() }
    catch (error) { setIssue(errorMessage(error)) }
    finally { setBusy(false) }
  }

  function closePanel() { setOpen(false); toggle.current?.focus() }

  // A press outside the bell and its panel closes the panel (focus stays where the user pressed).
  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const unread = inbox?.unread_count ?? 0
  const label = unread ? t('notice.buttonCount', { count: unread }) : t('notice.button')
  // Phones: a full-width sheet under the top bar. From sm: a popover hanging from the bell's inline-end edge.
  const overlay = 'fixed inset-x-3 top-16 z-40 rounded-card border border-ink-200 bg-white shadow-overlay sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2'

  return <div ref={root} className="relative flex items-center" onKeyDown={(event) => {
    if (event.key === 'Escape' && open) closePanel()
  }}>
    <Button ref={toggle} variant="ghost" aria-label={label} title={label} aria-expanded={open} aria-controls={open ? panelId : undefined}
      className={cx('relative h-10 w-10 !px-0', open && 'bg-ink-100')} onClick={() => {
        if (!open) { setIncoming(undefined); void refresh() }
        setOpen((value) => !value)
      }}>
      {/* The count hangs off the bell's top corner (inline end), clear of the bell itself. */}
      <span className="relative inline-flex">
        <Icon name="bell" size={20} />
        {unread ? (
          <span aria-hidden="true" className="absolute -top-2 -end-3 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-danger-600 px-1 text-[0.6875rem] font-bold leading-none text-white tabular-nums ring-2 ring-white">
            {unread > 99 ? '99+' : formatNumber(unread)}
          </span>
        ) : null}
      </span>
    </Button>
    {!open && incoming ? (
      <div className={cx(overlay, 'p-4 sm:w-80')}>
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
            <Icon name="bell" size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <p role="status" className="text-sm font-semibold text-ink-900">{description(incoming)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              {incoming.vin ? <Link className="text-sm font-semibold text-brand-700 hover:underline" to={`/vehicles/${incoming.vin}`} onClick={() => setIncoming(undefined)}>{t('notice.viewTimeline')}</Link> : null}
              <Button variant="ghost" size="sm" className="-ms-2" onClick={() => setIncoming(undefined)}>{t('notice.dismiss')}</Button>
            </div>
          </div>
        </div>
      </div>
    ) : null}
    {open ? (
      <section id={panelId} aria-label={t('notice.button')} className={cx(overlay, 'flex max-h-[calc(100dvh-5rem)] flex-col sm:max-h-[min(36rem,calc(100dvh-6rem))] sm:w-96')}>
        <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-4 py-3">
          <p className="font-semibold text-ink-900">{t('notice.button')}</p>
          <Button size="sm" variant="ghost" className="-me-2" disabled={busy || !inbox?.unread_count}
            onClick={() => void mutate(() => http.post('/notifications/read-all'))}>{t('notice.markAll')}</Button>
        </div>
        <div className="px-4 pt-3">
          <div className="inline-flex rounded-control bg-ink-100 p-0.5">
            {([[false, t('notice.all')], [true, t('notice.unread')]] as const).map(([onlyUnread, text]) => (
              <button key={String(onlyUnread)} type="button" aria-pressed={view.unread === onlyUnread}
                onClick={() => choose({ unread: onlyUnread, page: 1 })}
                className={cx('h-8 rounded-[0.375rem] px-3 text-sm font-semibold transition-colors',
                  view.unread === onlyUnread ? 'bg-white text-ink-900 shadow-card' : 'text-ink-600 hover:text-ink-900')}>
                {text}
              </button>
            ))}
          </div>
        </div>
        {issue ? <div className="px-4 pt-3"><FormAlert message={issue} /></div> : null}
        {loadingPage || !inbox ? !issue && <p role="status" className="px-4 py-8 text-center text-sm text-ink-600">{t('notice.loading')}</p> : inbox.items.length === 0 ? (
          <EmptyState icon="inbox" headingLevel="none" title={view.unread ? t('notice.noneUnread') : t('notice.none')} />
        ) : (
          <ul className="mt-2 min-h-0 flex-1 divide-y divide-ink-100 overflow-y-auto overscroll-contain px-4">
            {inbox.items.map((notice) => <li key={notice.id} className="flex gap-3 py-3">
              <span aria-hidden="true" className={cx('mt-2 size-2 shrink-0 rounded-full', notice.read_at === null ? 'bg-brand-600' : 'bg-ink-200')} />
              <div className="min-w-0 flex-1">
                <p className={cx('text-sm', notice.read_at ? 'text-ink-700' : 'font-semibold text-ink-900')}>{description(notice)}</p>
                <p className="mt-0.5 text-xs text-ink-600"><time dateTime={notice.created_at}>{formatDate(notice.created_at, 'notice')}</time>
                  {notice.read_at === null ? t('notice.unreadSuffix') : ''}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3">
                  {notice.vin ? <Link to={`/vehicles/${notice.vin}${notice.record_id ? `#record-${notice.record_id}` : ''}`}
                    className="text-sm font-semibold text-brand-700 hover:underline" onClick={closePanel}>{t('notice.viewTimeline')}</Link> : null}
                  <Button variant="ghost" size="sm" className={notice.vin ? '' : '-ms-3'} disabled={busy} onClick={() => void mutate(() =>
                    http.patch(`/notifications/${notice.id}`, { read: notice.read_at === null }))}>
                    {notice.read_at === null ? t('notice.markRead') : t('notice.markUnread')}
                  </Button>
                </div>
              </div>
            </li>)}
          </ul>
        )}
        {inbox && inbox.total > PAGE_SIZE ? <div className="border-t border-ink-100 px-4 py-3"><Pagination total={inbox.total} pageSize={PAGE_SIZE} page={view.page}
          onPageChange={(page) => choose({ ...view, page })} /></div> : null}
      </section>
    ) : null}
  </div>
}
