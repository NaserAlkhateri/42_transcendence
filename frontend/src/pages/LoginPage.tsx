import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { FormAlert, TextField, Button, useFocusFirstInvalid } from '../components/ui'
import { errorMessage, serverFieldErrors } from '../lib/api'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { safeRedirect } from '../lib/redirect'
import { validateLogin, type FieldErrors } from '../lib/validation'
import { useT } from '../i18n/context'

type Field = 'email' | 'password'

export function LoginPage() {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const t = useT()
  useDocumentTitle(t('auth.loginTitle'))
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTo = safeRedirect((location.state as { from?: unknown } | null)?.from)
  const [form, setForm] = useState({ email: '', password: '' })
  const [errors, setErrors] = useState<FieldErrors<Field>>({})
  const [alert, setAlert] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setAlert(undefined)
    const clientErrors = validateLogin(form)
    setErrors(clientErrors)
    focusInvalid()
    if (Object.keys(clientErrors).length) return

    setBusy(true)
    try {
      await login({ email: form.email.trim(), password: form.password })
      navigate(redirectTo, { replace: true })
    } catch (error) {
      setErrors(serverFieldErrors(error, { email: 'email', password: 'password' }))
      focusInvalid()
      setAlert(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const update = (field: Field) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }))

  return (
    <section className="mx-auto w-full max-w-md">
      <h1 className="mb-6">{t('auth.loginTitle')}</h1>
      <form ref={formRef} noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormAlert message={alert} />
        <TextField label={t('auth.email')} type="email" dir="ltr" autoComplete="email" required
          value={form.email} onChange={update('email')} error={errors.email} />
        <TextField label={t('auth.password')} type="password" autoComplete="current-password" required
          value={form.password} onChange={update('password')} error={errors.password} />
        <Button type="submit" loading={busy}>{t('auth.loginButton')}</Button>
      </form>
      <p className="mt-4 text-sm text-ink-600">
        {t('auth.newHere')} <Link className="text-brand-800 underline" to="/signup">{t('auth.createLink')}</Link>
      </p>
    </section>
  )
}
