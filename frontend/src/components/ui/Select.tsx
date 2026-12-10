import type { SelectHTMLAttributes } from 'react'

import { Field } from './Field'
import { Icon } from './Icon'
import { controlClass } from './control-styles'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  label: string
  options: SelectOption[]
  /** Optional first option with an empty value ("All roles", "Choose…"). */
  placeholder?: string
  error?: string
  hint?: string
  hideLabel?: boolean
}

/** Native select (keyboard and screen-reader friendly) styled with the design tokens. The browser arrow is replaced by
 *  the icon-set chevron, placed at the inline end so it moves to the left in Arabic. */
export function Select({ id, label, options, placeholder, error, hint, hideLabel, required, className, ...rest }: SelectProps) {
  return (
    <Field id={id} label={label} error={error} hint={hint} required={required} hideLabel={hideLabel} className={className}>
      {(a11y) => (
        <div className="relative">
          <select {...a11y} required={required} className={controlClass(!!error, 'h-10 cursor-pointer appearance-none pe-9 disabled:cursor-not-allowed')} {...rest}>
            {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
            {options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
          </select>
          <Icon name="chevronDown" size={16} className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-ink-600" />
        </div>
      )}
    </Field>
  )
}
