import { cx } from './cx'
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 active:bg-brand-900',
  secondary: 'border border-ink-400 bg-white text-ink-800 hover:border-ink-500 hover:bg-ink-50 active:bg-ink-100',
  ghost: 'text-ink-700 hover:bg-ink-100 hover:text-ink-900 active:bg-ink-200',
  danger: 'bg-danger-600 text-white hover:bg-danger-700',
}

const SIZES: Record<ButtonSize, string> = {
  // 40px tall on phones (touch target), the compact 32px from sm up.
  sm: 'h-10 gap-1.5 px-3 text-sm sm:h-8',
  md: 'h-10 gap-2 px-4 text-sm',
  lg: 'h-12 gap-2 px-5 text-base',
}

/** Shared look for <Button> and link-styled buttons (e.g. a router <Link className={buttonClass()}>). */
export function buttonClass({ variant = 'primary', size = 'md', block = false }: { variant?: ButtonVariant; size?: ButtonSize; block?: boolean } = {}) {
  return cx(
    'inline-flex select-none items-center justify-center rounded-control font-semibold',
    'transition-[color,background-color,border-color,transform] duration-150 active:translate-y-px',
    'disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-y-0',
    VARIANTS[variant],
    SIZES[size],
    block && 'w-full',
  )
}
