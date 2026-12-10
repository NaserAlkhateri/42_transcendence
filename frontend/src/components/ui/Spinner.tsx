import { useT } from '../../i18n/context'
import { cx } from './cx'

/** Indeterminate progress. Announces `label` to screen readers. With prefers-reduced-motion it does not spin: the
 *  ring stays still (index.css also stops any infinite animation, so nothing flickers). */
export function Spinner({ label, size = 'md', className }: { label?: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const t = useT()
  const dims = { sm: 'h-4 w-4 border-2', md: 'h-6 w-6 border-2', lg: 'h-10 w-10 border-[3px]' }[size]
  return (
    <span role="status" className={cx('inline-flex items-center gap-2', className)}>
      <span aria-hidden="true" className={cx('motion-safe:animate-spin rounded-full border-current border-e-transparent', dims)} />
      <span className="sr-only">{label ?? t('ui.loading')}</span>
    </span>
  )
}
