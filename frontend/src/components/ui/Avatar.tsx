import { cx } from './cx'
import { initialsOf } from './initials'

export type AvatarSize = 'sm' | 'md' | 'lg'

const SIZES: Record<AvatarSize, string> = {
  sm: 'size-7 text-[0.6875rem]',
  md: 'size-9 text-sm',
  lg: 'size-12 text-base',
}

/** A person's initials in a circle. Decorative (aria-hidden): the full name is always printed next to it. */
export function Avatar({ name, size = 'md', className }: { name: string; size?: AvatarSize; className?: string }) {
  return (
    <span aria-hidden="true" className={cx('inline-flex shrink-0 select-none items-center justify-center rounded-full bg-brand-100 font-bold leading-none text-brand-800', SIZES[size], className)}>
      {initialsOf(name)}
    </span>
  )
}
