import { useId, type HTMLAttributes, type ReactNode } from 'react'
import { cx } from './cx'

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** The card's h2; it also names the section (aria-labelledby). */
  title?: string
  /** Buttons or links at the inline end of the title row. */
  actions?: ReactNode
  /** One line under the title, in secondary text. */
  description?: ReactNode
}

/** A flat white section: 1px ink-200 edge, no shadow (only overlays float). Titled cards are named regions. */
export function Card({ title, actions, description, children, className, ...rest }: CardProps) {
  const id = useId()
  return (
    <section {...rest} aria-labelledby={title ? id : undefined} className={cx('rounded-card border border-ink-200 bg-white p-5 sm:p-6', className)}>
      {(title || actions) && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            {title && <h2 id={id} className="text-lg leading-7">{title}</h2>}
            {description && <p className="mt-1 text-sm text-ink-600">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {!title && !actions && description && <p className="mb-4 text-sm text-ink-600">{description}</p>}
      {children}
    </section>
  )
}
