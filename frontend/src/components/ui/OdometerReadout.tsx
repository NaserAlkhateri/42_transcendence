import { cx } from './cx'
import { useLanguage } from '../../i18n/context'
import { formatNumber, t } from '../../i18n/core'
import { formatOdometer } from '../../lib/timeline'

export type OdometerSize = 'sm' | 'md' | 'lg'

const SIZES: Record<OdometerSize, { box: string; digits: string; unit: string }> = {
  sm: { box: 'gap-1 px-2 py-0.5', digits: 'text-sm', unit: 'text-[0.6875rem]' },
  md: { box: 'gap-1.5 px-3 py-1', digits: 'text-lg leading-7', unit: 'text-xs' },
  lg: { box: 'gap-2 px-4 py-2', digits: 'text-2xl leading-8 sm:text-[1.75rem] sm:leading-9', unit: 'text-sm' },
}

/**
 * A km reading shown like the instrument readout: sand digits on a dark gulf capsule, tabular so readings line up,
 * always left to right. Screen readers hear the same "88,300 km" text as everywhere else (formatOdometer); the split
 * digits/unit drawing is hidden from them.
 */
export function OdometerReadout({ km, label, size = 'md', className }: { km: number; label?: string; size?: OdometerSize; className?: string }) {
  // Re-render on a language switch: the unit and separators come from the catalog.
  const { language } = useLanguage()
  const style = SIZES[size]
  const unit = t('format.km', { km: '' }, language).trim()
  const readout = (
    <span dir="ltr" className={cx('inline-flex items-baseline rounded-control bg-gulf-900 font-semibold text-sand-100 ring-1 ring-inset ring-gulf-700 tabular-nums', style.box, !label && className)}>
      <span className="sr-only">{formatOdometer(km)}</span>
      <span aria-hidden="true" className={cx('tracking-wide', style.digits)}>{formatNumber(km, language)}</span>
      <span aria-hidden="true" className={cx('font-normal text-gulf-300', style.unit)}>{unit}</span>
    </span>
  )
  if (!label) return readout
  return (
    <span className={cx('inline-flex flex-col items-start gap-1', className)}>
      <span className="text-sm text-ink-600">{label}</span>
      {readout}
    </span>
  )
}
