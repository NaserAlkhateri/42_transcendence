import { useId, type ReactNode } from 'react'

import { cx } from './cx'
import { Icon } from './Icon'

export interface FieldRenderProps {
  id: string
  'aria-invalid'?: true
  'aria-describedby'?: string
}

interface FieldProps {
  id?: string
  label: string
  error?: string
  hint?: string
  /** Always shown under the control, next to the hint or error (e.g. a character count "12/500"). */
  counter?: string
  required?: boolean
  /** Visually hide the label (it stays available to screen readers). */
  hideLabel?: boolean
  className?: string
  children: (props: FieldRenderProps) => ReactNode
}

/** Label + control + hint/error wiring shared by every form control. The error replaces the hint and is linked with
 *  aria-describedby and aria-invalid, so a screen reader reads it when the field gets focus (see useFocusFirstInvalid).
 *  The error also carries an icon, so it never depends on colour alone. */
export function Field({ id: suppliedId, label, error, hint, counter, required, hideLabel, className, children }: FieldProps) {
  const generatedId = useId()
  const id = suppliedId ?? generatedId
  const message = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  const describedBy = [message, counter ? `${id}-count` : undefined].filter(Boolean).join(' ') || undefined
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className={cx('text-sm font-semibold text-ink-800', hideLabel && 'sr-only')}>
        {label}
        {required ? <span aria-hidden="true" className="text-danger-600"> *</span> : null}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {error || hint || counter ? (
        <div className="flex items-start justify-between gap-3 text-sm">
          {error ? (
            <p id={`${id}-error`} className="flex items-start gap-1.5 text-danger-700">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
              {error}
            </p>
          ) : hint ? (
            <p id={`${id}-hint`} className="text-ink-600">
              {hint}
            </p>
          ) : null}
          {counter ? (
            <p id={`${id}-count`} className="ms-auto shrink-0 text-ink-500 tabular-nums">
              {counter}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
