// Shared building blocks of the platform-admin review pages (HA-05): filters kept in the address, a filter form,
// and the loading / error / empty / paged results states.

import { useState, type FormEvent, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'

import {
  REVIEW_PAGE_SIZE,
  describeShown,
  emptyFilters,
  validateReviewFilters,
  type FilterSpec,
  type Filters,
  type ReviewFieldErrors,
  type ReviewPage,
} from '../lib/adminReview'
import { Alert, Button, Card, EmptyState, Pagination, Spinner } from './ui'
import { useT } from '../i18n/context'

export function FilterForm<S extends FilterSpec>({ label, spec, applied, appliedErrors, onApply, children }: {
  label: string
  spec: S
  applied: Filters<S>
  /** Errors of the filters in the address, until the user submits. */
  appliedErrors: ReviewFieldErrors
  onApply: (filters: Filters<S>) => void
  children: (draft: Filters<S>, set: (patch: Partial<Filters<S>>) => void, errors: ReviewFieldErrors) => ReactNode
}) {
  const t = useT()
  const [draft, setDraft] = useState(applied)
  const [errors, setErrors] = useState<ReviewFieldErrors>()
  const set = (patch: Partial<Filters<S>>) => setDraft((value) => ({ ...value, ...patch }))

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    const found = validateReviewFilters(draft)
    setErrors(found)
    if (Object.keys(found).length === 0) onApply(draft)
  }

  return (
    <Card>
      <form role="search" aria-label={label} noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{children(draft, set, errors ?? appliedErrors)}</div>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" icon="search">{t('review.applyFilters')}</Button>
          <Button variant="secondary" onClick={() => onApply(emptyFilters(spec))}>{t('review.clear')}</Button>
        </div>
      </form>
    </Card>
  )
}

export function ReviewResults<T>({
  what, blocked, data, error, loading, filtered, emptyTitle, emptyDescription, onClear, page, pageSearch, onPage,
  children,
}: {
  /** Translated plural noun for messages: "flagged readings". */
  what: string
  blocked: boolean
  data?: ReviewPage<T>
  error?: string
  loading: boolean
  filtered: boolean
  emptyTitle: string
  emptyDescription: string
  onClear: () => void
  page: number
  pageSearch: (page: number) => string
  onPage: (page: number) => void
  children: (rows: T[]) => ReactNode
}) {
  const t = useT()
  if (blocked) return <p className="text-sm text-ink-600">{t('review.blocked')}</p>
  if (error) return <Alert variant="danger" title={t('review.loadFailed', { what })}>{error}</Alert>
  if (!data) return <div className="flex justify-center text-ink-600"><Spinner label={t('review.loading', { what })} /></div>
  const lastPage = Math.max(1, Math.ceil(data.total / data.page_size))
  if (!loading && data.items.length === 0 && data.total > 0 && page > lastPage) {
    // A shared link can point past the last page: show the last page instead.
    return <Navigate replace to={{ search: pageSearch(lastPage) }} />
  }
  if (data.total === 0) {
    return filtered ? (
      <EmptyState headingLevel={2} title={t('review.noMatch', { what })} description={t('review.noMatchBody')}
        action={<Button variant="secondary" onClick={onClear}>{t('review.clearFilters')}</Button>} />
    ) : (
      <EmptyState headingLevel={2} title={emptyTitle} description={emptyDescription} icon="check" />
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-2 text-sm text-ink-700">
        {describeShown(data.page, data.page_size, data.total, data.items.length, what)}
        {loading ? <Spinner size="sm" label={t('review.loading', { what })} /> : null}
      </p>
      <div aria-busy={loading || undefined} className={loading ? 'opacity-60' : undefined}>{children(data.items)}</div>
      <Pagination total={data.total} pageSize={REVIEW_PAGE_SIZE} page={data.page} onPageChange={onPage} />
    </div>
  )
}
