import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from './cx'
import { EmptyState } from './EmptyState'
import { useT } from '../../i18n/context'

export interface TableColumn<T> {
  key: string
  header: ReactNode
  render: (row: T) => ReactNode
  /** Set on the column the rows are sorted by (aria-sort on its heading). */
  sort?: 'ascending' | 'descending'
  /** Counts, km and other compared numbers: aligned to the inline end, tabular digits, kept on one line. */
  numeric?: boolean
  /** Extra classes for this column's heading and cells (widths, wrapping). */
  className?: string
}

export interface TableProps<T> {
  caption: string
  columns: TableColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string
  emptyMessage?: string
}

/** A data table in its own bordered, horizontally scrolling box: a light header row, row hover, and the caption for
 *  screen readers. Every digit is tabular so columns of numbers line up. */
export function Table<T>({ caption, columns, rows, rowKey, emptyMessage }: TableProps<T>) {
  const t = useT()
  const scroller = useRef<HTMLDivElement>(null)
  const [scrolls, setScrolls] = useState(false)
  // While the table is wider than its box (phones, long values), the box takes keyboard focus so the arrow keys can
  // scroll it. The observer follows the box and the table, so new rows or a resized window update it.
  useEffect(() => {
    const box = scroller.current
    if (!box) return
    const update = () => setScrolls(box.scrollWidth > box.clientWidth + 1)
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(box)
    const table = box.querySelector('table')
    if (table) observer.observe(table)
    return () => observer.disconnect()
  }, [])
  // `relative`: an absolutely positioned child (an sr-only header) must be clipped by this scroller, not widen the page.
  return (
    <div ref={scroller} tabIndex={scrolls ? 0 : undefined} className="relative overflow-x-auto rounded-card border border-ink-200 bg-white">
      <table className="w-full text-start text-sm tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-ink-50 text-ink-600">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" aria-sort={c.sort}
                className={cx('border-b border-ink-200 px-4 py-3 text-[0.8125rem] font-semibold leading-5', c.numeric ? 'whitespace-nowrap text-end' : 'text-start', c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {rows.map((row) => (
            <tr key={rowKey(row)} className="transition-colors hover:bg-ink-50">
              {columns.map((c) => (
                <td key={c.key} className={cx('px-4 py-3 align-middle', c.numeric && 'whitespace-nowrap text-end', c.className)}>{c.render(row)}</td>
              ))}
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={columns.length}>
                <EmptyState headingLevel="none" title={emptyMessage ?? t('ui.noResults')} />
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
