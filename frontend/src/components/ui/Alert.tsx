import type { ReactNode } from 'react'
import { cx } from './cx'
import { Icon, type IconName } from './Icon'
import { IconButton } from './Button'
import { useT } from '../../i18n/context'
export type AlertVariant = 'info' | 'success' | 'warning' | 'danger'
const styles: Record<AlertVariant, string> = {
  info: 'border-info-200 bg-info-50 text-info-700',
  success: 'border-success-200 bg-success-50 text-success-700',
  warning: 'border-warning-200 bg-warning-50 text-warning-700',
  danger: 'border-danger-200 bg-danger-50 text-danger-700',
}
const icons: Record<AlertVariant, IconName> = { info: 'info', success: 'check', warning: 'alert', danger: 'alert' }

/** A message about the page or a form: an icon and text in the variant colour (all pairs reach 4.5:1). Danger is
 *  announced at once (role="alert"); the others politely (role="status"). */
export function Alert({ variant = 'info', title, children, onDismiss, className }: { variant?: AlertVariant; title?: string; children: ReactNode; onDismiss?: () => void; className?: string }) {
  const t = useT()
  return (
    <div role={variant === 'danger' ? 'alert' : 'status'} className={cx('flex items-start gap-3 rounded-card border px-4 py-3 text-sm leading-6', styles[variant], className)}>
      <Icon name={icons[variant]} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
      {onDismiss && <IconButton icon="close" label={t('ui.dismissAlert')} size="sm" onClick={onDismiss} className="-my-1 -me-2" />}
    </div>
  )
}
export function FormAlert({ message }: { message?: string }) { return message ? <Alert variant="danger">{message}</Alert> : null }
