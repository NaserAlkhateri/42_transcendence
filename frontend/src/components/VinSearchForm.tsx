import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'

import { parseVin } from '../lib/vin'
import { Button, Field, useFocusFirstInvalid } from './ui'
import { cx } from './ui/cx'
import { useT } from '../i18n/context'

export type VinSearchSize = 'md' | 'lg'

/**
 * VIN lookup: normalizes what was typed (case, spaces, dashes, Arabic digits) and opens that vehicle's timeline.
 * The input is drawn like the stamped chassis plate (VinPlate): monospace, letter-spaced, upper case while typing,
 * always left to right. `md` (default) sits in a page next to its button; `lg` is the home page centrepiece, stacked
 * with a full-width button so it fits a card at any width. A rejected VIN moves focus back to the field (as on the
 * login form), so a screen reader reads its label, "invalid" and the error.
 */
export function VinSearchForm({ size = 'md' }: { size?: VinSearchSize }) {
  const navigate = useNavigate()
  const t = useT()
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const [value, setValue] = useState('')
  const [error, setError] = useState<string>()
  const large = size === 'lg'

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    const result = parseVin(value)
    if (!result.ok) {
      setError(result.error)
      focusInvalid()
      return
    }
    setError(undefined)
    navigate(`/vehicles/${result.vin}`)
  }

  return (
    <form ref={formRef} role="search" aria-label={t('vin.lookup')} noValidate onSubmit={onSubmit}
      className={cx('flex w-full flex-col gap-4', !large && 'sm:flex-row sm:items-start sm:gap-3')}>
      <Field label={t('vin.label')} hint={t('vin.hint')} error={error} className="min-w-0 flex-1 text-start">
        {(a11y) => (
          <div className="relative">
            {/* The plate's two rivets; the text field itself is the plate. */}
            <span aria-hidden="true" className={cx('pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-full bg-sand-300', large ? 'start-3 size-1.5 sm:start-3.5' : 'start-2.5 size-1')} />
            <input
              {...a11y}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              dir="ltr"
              maxLength={40}
              className={cx(
                'w-full rounded-plate border bg-sand-50 font-mono font-semibold uppercase tracking-[0.12em] text-ink-900',
                // Inner hairline, as on VinPlate: a riveted double edge. The outer border keeps the 3:1 control contrast.
                'shadow-[inset_0_0_0_2px_var(--color-sand-50),inset_0_0_0_3px_var(--color-sand-200)]',
                'transition-[border-color,box-shadow] duration-150 focus:outline-none focus:ring-2 focus:ring-brand-600',
                error ? 'border-danger-600' : 'border-ink-400 hover:border-ink-600 focus:border-brand-600',
                large ? 'h-12 px-7 text-base sm:h-14 sm:px-8 sm:text-xl' : 'h-10 px-6 text-base',
              )}
            />
            <span aria-hidden="true" className={cx('pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-full bg-sand-300', large ? 'end-3 size-1.5 sm:end-3.5' : 'end-2.5 size-1')} />
          </div>
        )}
      </Field>
      <Button type="submit" icon="search" size={large ? 'lg' : 'md'} block={large}
        className={large ? undefined : 'w-full sm:mt-6.5 sm:w-auto'}>
        {t('vin.submit')}
      </Button>
    </form>
  )
}
