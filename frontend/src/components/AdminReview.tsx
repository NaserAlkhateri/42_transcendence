// Shared building blocks of the platform-admin pages (HA-05): filters kept in the address, a filter form that folds
// away on phones, tables that turn into cards on narrow screens, and the loading / error / empty / paged results states.

import { Fragment, useId, useState, type FormEvent, type ReactNode } from 'react'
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
import { Alert, Button, EmptyState, Icon, Pagination, Spinner, Toolbar, buttonClass, type IconName } from './ui'
import { cx } from './ui/cx'
import { formatNumber } from '../i18n/core'
import { useT } from '../i18n/context'

// --- tables that stack on narrow screens ------------------------------------------------------------------------------

/* Below the breakpoint the shared <Table> is restyled from outside (its markup, caption and header cells stay, so
   screen readers and tests still see a table): the header row is visually hidden and each row becomes a card, a grid
   with the first cell as the title, the row's action at its inline end and the other cells as labelled lines under it
   (on phones: the title beside the action, then a line per value with its label beside it; from sm: three equal
   columns, the title across two, the action at the end of the third, the values three to a row with their labels
   above). Written out in full for Tailwind. */
const STACKED = {
  lg: cx(
    'max-lg:[&_table]:block max-lg:[&_tbody]:block max-lg:[&_thead]:sr-only',
    'max-lg:[&_tbody>tr]:grid max-lg:[&_tbody>tr]:items-start max-lg:[&_tbody>tr]:gap-x-4 max-lg:[&_tbody>tr]:p-4',
    'max-sm:[&_tbody>tr]:grid-cols-[minmax(0,1fr)_auto] max-sm:[&_tbody>tr]:gap-y-2.5',
    'sm:max-lg:[&_tbody>tr]:grid-cols-3 sm:max-lg:[&_tbody>tr]:gap-y-4',
    'max-lg:[&_td]:block max-lg:[&_td]:p-0 max-lg:[&_td]:text-start',
    'lg:[&_[data-stack-label]]:hidden',
  ),
  xl: cx(
    'max-xl:[&_table]:block max-xl:[&_tbody]:block max-xl:[&_thead]:sr-only',
    'max-xl:[&_tbody>tr]:grid max-xl:[&_tbody>tr]:items-start max-xl:[&_tbody>tr]:gap-x-4 max-xl:[&_tbody>tr]:p-4',
    'max-sm:[&_tbody>tr]:grid-cols-[minmax(0,1fr)_auto] max-sm:[&_tbody>tr]:gap-y-2.5',
    'sm:max-xl:[&_tbody>tr]:grid-cols-3 sm:max-xl:[&_tbody>tr]:gap-y-4',
    'max-xl:[&_td]:block max-xl:[&_td]:p-0 max-xl:[&_td]:text-start',
    'xl:[&_[data-stack-label]]:hidden',
  ),
}

/** Where a column's cells go while its table is stacked: put one in the column's `className`. They are grid
 *  placements, so the real table layout ignores them. */
export const STACK_CELL = {
  /** The row's name: first line, beside the action. */
  title: 'sm:col-span-2',
  /** The row's button, at the inline end of the title line. */
  action: 'col-start-2 row-start-1 self-center justify-self-end sm:col-start-3',
  /** A labelled value: a line of its own on phones, one of three side by side from sm. */
  detail: 'max-sm:col-span-2',
  /** A labelled value that needs two of the three columns. */
  pair: 'col-span-2',
  /** A labelled value across the whole card. */
  wide: 'max-sm:col-span-2 sm:col-span-3',
} as const

/**
 * Wraps a <Table> of an admin page: a table from `stackBelow` up, a list of cards under it (see STACK_CELL and
 * Labelled). If the table is still wider than its box (a very long value), the shared Table makes its scroller
 * focusable while it overflows, so keyboard users can scroll it with the arrow keys.
 */
export function ResponsiveTable({ stackBelow = 'lg', children }: { stackBelow?: 'lg' | 'xl'; children: ReactNode }) {
  return <div className={STACKED[stackBelow]}>{children}</div>
}

/** A cell's value with its column name, shown only while the table is stacked (its header row is hidden then): beside
 *  the value on phones, above it from sm; `above` keeps it above on phones too, for long values. The name is hidden
 *  from screen readers, which still get the table's header cells. */
export function Labelled({ label, above = false, className, children }: { label: string; above?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={cx(!above && 'max-sm:flex max-sm:items-baseline max-sm:gap-3', className)}>
      <span data-stack-label="" aria-hidden="true"
        className={cx('text-xs font-medium leading-5 text-ink-600', above ? 'mb-1 block' : 'max-sm:w-24 max-sm:shrink-0 sm:mb-1 sm:block')}>
        {label}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/** An email address, left to right. When it must wrap it breaks before the "@", then after a dot of the name part
 *  ("first.last"), and only mid-word as a last resort (a name part longer than the whole line). */
export function EmailAddress({ value, className }: { value: string; className?: string }) {
  const at = value.lastIndexOf('@')
  const parts = at > 0 ? value.slice(0, at).split('.') : []
  return (
    <bdi dir="ltr" className={cx('break-words', className)}>
      {at > 0 ? (
        <>
          {parts.map((part, index) => (
            <Fragment key={index}>{part}{index < parts.length - 1 ? <>.<wbr /></> : null}</Fragment>
          ))}
          <wbr />{value.slice(at)}
        </>
      ) : value}
    </bdi>
  )
}

// --- filters --------------------------------------------------------------------------------------------------------

/** On phones the filter fields fold behind this button, "Filters (2)" when some are set, so the results start on the
 *  first screen. From sm up it is hidden and the fields always show; they stay in the page either way. */
export function FilterToggle({ open, active, controls, onToggle }: { open: boolean; active: number; controls: string; onToggle: () => void }) {
  const t = useT()
  return (
    <button type="button" aria-expanded={open} aria-controls={controls} onClick={onToggle}
      className={cx(buttonClass({ variant: 'secondary', block: true }), 'col-span-full sm:hidden')}>
      <Icon name="filter" size={18} className="text-ink-600" />
      <span className="flex-1 text-start">{active ? t('review.filtersActive', { count: formatNumber(active) }) : t('review.filters')}</span>
      <Icon name="chevronDown" size={18} className={cx('text-ink-600 transition-transform duration-150', open && 'rotate-180')} />
    </button>
  )
}

/** The filter card of a review page (the Toolbar pattern). `columns` 3 suits six or nine fields, 4 the others, so the
 *  last row is never a lone field. On phones the fields and buttons fold behind a FilterToggle (open while the address
 *  holds filters that need correcting). */
export function FilterForm<S extends FilterSpec>({ label, spec, applied, appliedErrors, onApply, columns = 4, children }: {
  label: string
  spec: S
  applied: Filters<S>
  /** Errors of the filters in the address, until the user submits. */
  appliedErrors: ReviewFieldErrors
  onApply: (filters: Filters<S>) => void
  columns?: 3 | 4
  children: (draft: Filters<S>, set: (patch: Partial<Filters<S>>) => void, errors: ReviewFieldErrors) => ReactNode
}) {
  const t = useT()
  const [draft, setDraft] = useState(applied)
  const [errors, setErrors] = useState<ReviewFieldErrors>()
  const [open, setOpen] = useState(() => Object.keys(appliedErrors).length > 0)
  const fieldsId = useId()
  const set = (patch: Partial<Filters<S>>) => setDraft((value) => ({ ...value, ...patch }))
  // The order of the list is not a filter (hasFilters ignores it too).
  const active = Object.entries(applied).filter(([key, value]) => key !== 'order' && value.trim() !== '').length

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    const found = validateReviewFilters(draft)
    setErrors(found)
    if (Object.keys(found).length === 0) onApply(draft)
  }

  return (
    // Folded on phones: the toolbar's last child (the Clear / Apply row) goes with the fields.
    <Toolbar role="search" aria-label={label} noValidate onSubmit={onSubmit} className={open ? undefined : 'max-sm:[&>div:last-child]:hidden'}
      actions={
        <>
          <Button variant="secondary" onClick={() => onApply(emptyFilters(spec))}>{t('review.clear')}</Button>
          <Button type="submit" icon="search">{t('review.applyFilters')}</Button>
        </>
      }>
      <FilterToggle open={open} active={active} controls={fieldsId} onToggle={() => setOpen(!open)} />
      {/* Spans the toolbar's grid and lays the fields out on its own, three or four to a row from lg. */}
      <div id={fieldsId} className={cx('col-span-full grid gap-4 sm:grid-cols-2', columns === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4', !open && 'max-sm:hidden')}>
        {children(draft, set, errors ?? appliedErrors)}
      </div>
    </Toolbar>
  )
}

/** A white panel for the states that replace the results table (loading, nothing found), so the page keeps its shape. */
function ResultsPanel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-card border border-ink-200 bg-white', className)}>{children}</div>
}

export function ReviewResults<T>({
  what, blocked, data, error, loading, filtered, emptyTitle, emptyDescription, emptyIcon = 'check', onClear, page,
  pageSearch, onPage, children,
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
  /** Icon of the "nothing here yet" state (a check: nothing needs attention). */
  emptyIcon?: IconName
  onClear: () => void
  page: number
  pageSearch: (page: number) => string
  onPage: (page: number) => void
  children: (rows: T[]) => ReactNode
}) {
  const t = useT()
  if (blocked) return <Alert variant="warning">{t('review.blocked')}</Alert>
  if (error) return <Alert variant="danger" title={t('review.loadFailed', { what })}>{error}</Alert>
  if (!data) {
    return (
      <ResultsPanel className="flex justify-center px-4 py-16 text-ink-600">
        <Spinner label={t('review.loading', { what })} />
      </ResultsPanel>
    )
  }
  const lastPage = Math.max(1, Math.ceil(data.total / data.page_size))
  if (!loading && data.items.length === 0 && data.total > 0 && page > lastPage) {
    // A shared link can point past the last page: show the last page instead.
    return <Navigate replace to={{ search: pageSearch(lastPage) }} />
  }
  if (data.total === 0) {
    return (
      <ResultsPanel>
        {filtered ? (
          <EmptyState headingLevel={2} icon="filter" title={t('review.noMatch', { what })} description={t('review.noMatchBody')}
            action={<Button variant="secondary" onClick={onClear}>{t('review.clearFilters')}</Button>} />
        ) : (
          <EmptyState headingLevel={2} title={emptyTitle} description={emptyDescription} icon={emptyIcon} />
        )}
      </ResultsPanel>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="flex min-h-6 items-center gap-2 text-sm text-ink-600 tabular-nums">
        {describeShown(data.page, data.page_size, data.total, data.items.length, what)}
        {loading ? <Spinner size="sm" label={t('review.loading', { what })} /> : null}
      </p>
      <div aria-busy={loading || undefined} className={cx('transition-opacity duration-150', loading && 'opacity-60')}>
        {children(data.items)}
      </div>
      <div className="pt-1">
        <Pagination total={data.total} pageSize={REVIEW_PAGE_SIZE} page={data.page} onPageChange={onPage} />
      </div>
    </div>
  )
}
