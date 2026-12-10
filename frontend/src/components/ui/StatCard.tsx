import type { ReactNode } from 'react'
import { cx } from './cx'
import { Icon, type IconName } from './Icon'

export type StatTone = 'neutral' | 'brand' | 'warning' | 'danger'

const TONES: Record<StatTone, string> = {
  neutral: 'bg-ink-100 text-ink-700',
  brand: 'bg-brand-50 text-brand-700',
  warning: 'bg-warning-50 text-warning-700',
  danger: 'bg-danger-50 text-danger-700',
}

export interface StatCardProps {
  label: ReactNode
  value: ReactNode
  icon?: IconName
  /** Colour of the icon tile; the value itself stays ink so the numbers read alike. */
  tone?: StatTone
  /** A short line under the value ("in the last 30 days"). */
  hint?: ReactNode
  className?: string
}

/** One figure on a dashboard. Put several in `grid gap-4 sm:grid-cols-2 lg:grid-cols-4`. The value is the label's
 *  next sibling, so `getByText(label).nextElementSibling` finds it in tests. */
export function StatCard({ label, value, icon, tone = 'neutral', hint, className }: StatCardProps) {
  return (
    <div className={cx('flex items-start gap-4 rounded-card border border-ink-200 bg-white p-5', className)}>
      {icon && (
        <span aria-hidden="true" className={cx('flex size-10 shrink-0 items-center justify-center rounded-control', TONES[tone])}>
          <Icon name={icon} size={20} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm text-ink-600">{label}</p>
        <p className="mt-0.5 text-[1.75rem] font-bold leading-9 tracking-tight text-ink-900 tabular-nums">{value}</p>
        {hint && <p className="mt-1 text-sm text-ink-600">{hint}</p>}
      </div>
    </div>
  )
}
