import type { ReactNode } from 'react'
import { cx } from './cx'

export interface PageHeaderProps {
  /** The page's single <h1>. */
  title: ReactNode
  /** One line under the title, in secondary text (kept under 72 characters wide). */
  description?: ReactNode
  /** Buttons or links at the inline end of the title; they wrap under it on phones. */
  actions?: ReactNode
  /** A row of badges or facts under the title (status, kind, counts). */
  meta?: ReactNode
  className?: string
}

/** The top of every page: h1, an optional description and meta row, and the page's main actions. */
export function PageHeader({ title, description, actions, meta, className }: PageHeaderProps) {
  return (
    <div className={cx('flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between', className)}>
      <div className="min-w-0 flex-1">
        <h1 className="break-words">{title}</h1>
        {meta && <div className="mt-2.5 flex flex-wrap items-center gap-2">{meta}</div>}
        {description && <p className="mt-2 max-w-[72ch] text-ink-600">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pt-0.5">{actions}</div>}
    </div>
  )
}
