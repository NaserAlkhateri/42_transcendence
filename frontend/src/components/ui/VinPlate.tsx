import { cx } from './cx'

export type VinPlateSize = 'sm' | 'md' | 'lg'

const SIZES: Record<VinPlateSize, string> = {
  sm: 'gap-1.5 px-2 py-0.5 text-xs',
  md: 'gap-2 px-3 py-1 text-sm',
  lg: 'gap-2.5 px-3.5 py-1.5 text-base sm:gap-3 sm:px-4 sm:py-2 sm:text-lg',
}

/**
 * The signature element: a VIN shown like the stamped chassis plate. Left to right in every language, monospace,
 * upper case and letter-spaced, on sand with a riveted double edge. The accessible text is the VIN alone; the rivets
 * are decorative. Wrap it in a link when it leads to the vehicle page.
 */
export function VinPlate({ vin, size = 'md', className }: { vin: string; size?: VinPlateSize; className?: string }) {
  return (
    <span
      dir="ltr"
      translate="no"
      className={cx(
        'inline-flex max-w-full items-center rounded-plate border border-sand-300 bg-sand-50 font-mono font-semibold uppercase text-ink-900',
        'shadow-[inset_0_0_0_2px_var(--color-sand-50),inset_0_0_0_3px_var(--color-sand-200)]',
        SIZES[size],
        className,
      )}
    >
      <span aria-hidden="true" className="size-1 shrink-0 rounded-full bg-sand-300" />
      <span className="-me-[0.12em] whitespace-nowrap font-mono tracking-[0.12em]">{vin}</span>
      <span aria-hidden="true" className="size-1 shrink-0 rounded-full bg-sand-300" />
    </span>
  )
}
