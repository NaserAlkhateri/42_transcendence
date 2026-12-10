import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { errorMessage, http } from '../lib/api'
import type { LiveEvent } from '../lib/liveSocket'
import { useLiveEvents } from '../live/live-context'
import { Button, FormAlert, Pagination } from './ui'
import { formatDate, ltr, t } from '../i18n/core'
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

  return <div className="relative flex items-center gap-2" onKeyDown={(event) => {
    if (event.key === 'Escape' && open) closePanel()
  }}>
    <Button ref={toggle} variant="ghost" size="sm" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => {
      if (!open) { setIncoming(undefined); void refresh() }
      setOpen((value) => !value)
    }}>{inbox?.unread_count ? t('notice.buttonCount', { count: inbox.unread_count }) : t('notice.button')}</Button>
    {!open && incoming ? (
      <div className="absolute end-0 top-full z-20 mt-2 w-56 max-w-[68vw] rounded-card border border-brand-300 bg-white p-3 shadow-overlay">
        <p role="status">{description(incoming)}</p>
        {incoming.vin ? <Link className="text-brand-800 underline" to={`/vehicles/${incoming.vin}`} onClick={() => setIncoming(undefined)}>{t('notice.viewTimeline')}</Link> : null}
        <Button variant="ghost" size="sm" onClick={() => setIncoming(undefined)}>{t('notice.dismiss')}</Button>
      </div>
    ) : null}
    {open ? (
      <section id={panelId} aria-label={t('notice.button')} className="absolute end-0 top-full z-20 mt-2 w-80 max-w-[70vw] rounded-card border border-ink-200 bg-white p-3 shadow-overlay">
        <div className="mb-2 flex flex-wrap items-center gap-1">
          <Button size="sm" variant="ghost" aria-pressed={!view.unread} onClick={() => choose({ unread: false, page: 1 })}>{t('notice.all')}</Button>
          <Button size="sm" variant="ghost" aria-pressed={view.unread} onClick={() => choose({ unread: true, page: 1 })}>{t('notice.unread')}</Button>
          <Button size="sm" variant="ghost" disabled={busy || !inbox?.unread_count}
            onClick={() => void mutate(() => http.post('/notifications/read-all'))}>{t('notice.markAll')}</Button>
        </div>
        <FormAlert message={issue} />
        {loadingPage || !inbox ? !issue && <p role="status">{t('notice.loading')}</p> : inbox.items.length === 0 ? (
          <p>{view.unread ? t('notice.noneUnread') : t('notice.none')}</p>
        ) : (
          <ul className="max-h-72 divide-y divide-ink-200 overflow-y-auto">
            {inbox.items.map((notice) => <li key={notice.id} className="py-2">
              <p className={notice.read_at ? '' : 'font-semibold'}>{description(notice)}</p>
              <p className="text-xs text-ink-600"><time dateTime={notice.created_at}>{formatDate(notice.created_at, 'notice')}</time>
                {notice.read_at === null ? t('notice.unreadSuffix') : ''}</p>
              <div className="flex flex-wrap items-center gap-1">
                {notice.vin ? <Link to={`/vehicles/${notice.vin}${notice.record_id ? `#record-${notice.record_id}` : ''}`}
                  className="text-sm text-brand-800 underline" onClick={closePanel}>{t('notice.viewTimeline')}</Link> : null}
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => void mutate(() =>
                  http.patch(`/notifications/${notice.id}`, { read: notice.read_at === null }))}>
                  {notice.read_at === null ? t('notice.markRead') : t('notice.markUnread')}
                </Button>
              </div>
            </li>)}
          </ul>
        )}
        {inbox && inbox.total > PAGE_SIZE ? <Pagination total={inbox.total} pageSize={PAGE_SIZE} page={view.page}
          onPageChange={(page) => choose({ ...view, page })} /> : null}
      </section>
    ) : null}
  </div>
}
