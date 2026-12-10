import type { FormHTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'

export interface ToolbarProps extends Omit<FormHTMLAttributes<HTMLFormElement>, 'children'> {
  /** 'form' (default) for filters that apply on submit; 'div' when the fields act on their own. */
  as?: 'form' | 'div'
  /** Apply / Clear buttons, aligned to the inline end under the fields. */
  actions?: ReactNode
  children: ReactNode
}

/**
 * The filter area of a list page: a white bordered card holding a responsive grid of fields and the actions at the
 * inline end. The columns follow the card's own width (a container query), not the window's, so the sidebar never
 * squeezes four fields into a narrow card: one column under 32rem, two from 32rem, four from 56rem. Pass form props
 * (onSubmit, noValidate, aria-label) straight through.
 */
export function Toolbar({ as = 'form', actions, children, className, ...rest }: ToolbarProps) {
  const body = (
    <>
      <div className="grid gap-4 @lg:grid-cols-2 @4xl:grid-cols-4">{children}</div>
      {actions && <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-ink-100 pt-4">{actions}</div>}
    </>
  )
  const classes = cx('@container rounded-card border border-ink-200 bg-white p-4 sm:p-5', className)
  if (as === 'div') return <div className={classes} aria-label={rest['aria-label']} role={rest.role}>{body}</div>
  return <form {...rest} className={classes}>{body}</form>
}
