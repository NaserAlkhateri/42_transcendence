import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'

import { parseVin } from '../lib/vin'
import { Button, TextField } from './ui'
import { useT } from '../i18n/context'

/** VIN lookup: normalizes what was typed (case, spaces, dashes, Arabic digits) and opens that vehicle's timeline. */
export function VinSearchForm() {
  const navigate = useNavigate()
  const t = useT()
  const [value, setValue] = useState('')
  const [error, setError] = useState<string>()

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    const result = parseVin(value)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError(undefined)
    navigate(`/vehicles/${result.vin}`)
  }

  return (
    <form role="search" aria-label={t('vin.lookup')} noValidate onSubmit={onSubmit} className="flex w-full flex-wrap items-start gap-3">
      <TextField
        label={t('vin.label')}
        hint={t('vin.hint')}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        error={error}
        autoComplete="off"
        spellCheck={false}
        dir="ltr"
        maxLength={40}
        className="min-w-64 flex-1 text-start"
      />
      <Button type="submit" icon="search" className="sm:mt-6.5">
        {t('vin.submit')}
      </Button>
    </form>
  )
}
