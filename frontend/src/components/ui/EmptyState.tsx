import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

/** Heading level of the title: one below the heading of the section it sits in (2 under a page's h1, 3 inside a Card).
 *  'none' renders a plain paragraph, for places that already have their own label, such as an empty table. */
export type EmptyStateLevel = 2 | 3 | 4 | 'none'

export function EmptyState({title, description, icon = 'search', action, headingLevel = 3}: {title: string; description?: string; icon?: IconName; action?: ReactNode; headingLevel?: EmptyStateLevel}) {
 const Title = headingLevel === 'none' ? 'p' : (`h${headingLevel}` as const)
 // The level is for the document outline only: every level looks like the h3 size so the empty state reads the same.
 return <div className="flex flex-col items-center gap-3 px-4 py-10 text-center"><Icon name={icon} size={32} className="text-ink-500" /><Title className="text-[1.0625rem] leading-6 font-semibold text-ink-900">{title}</Title>{description && <p className="max-w-md text-sm text-ink-600">{description}</p>}{action}</div>
}
