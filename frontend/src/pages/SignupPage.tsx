import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { LegalNotice } from '../components/LegalNotice'
import { useAuth } from '../auth/auth-context'
import { FormAlert, TextField, Button, PageHeader, useFocusFirstInvalid } from '../components/ui'
import { errorMessage, serverFieldErrors } from '../lib/api'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, validateSignup, type FieldErrors } from '../lib/validation'
import { useT } from '../i18n/context'
import { AUTH_LINK, AuthLayout } from './LoginPage'

type Field = 'email' | 'password' | 'fullName'

export function SignupPage() {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const t = useT()
  useDocumentTitle(t('auth.signupDocTitle'))
  const { signup } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ email: '', password: '', fullName: '' })
  const [errors, setErrors] = useState<FieldErrors<Field>>({})
  const [alert, setAlert] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setAlert(undefined)
    const clientErrors = validateSignup(form)
    setErrors(clientErrors)
    focusInvalid()
    if (Object.keys(clientErrors).length) return

    setBusy(true)
    try {
      await signup({ email: form.email.trim(), password: form.password, full_name: form.fullName.trim() })
      navigate('/profile')
    } catch (error) {
      setErrors(serverFieldErrors(error, { email: 'email', password: 'password', full_name: 'fullName' }))
      focusInvalid()
      setAlert(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const update = (field: Field) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }))

  return (
    <AuthLayout
      footer={<>{t('auth.haveAccount')} <Link className={AUTH_LINK} to="/login">{t('auth.loginLink')}</Link></>}
    >
      <PageHeader title={t('auth.signupTitle')} description={t('auth.signupIntro')} />
      <form ref={formRef} noValidate onSubmit={onSubmit} className="mt-8 flex flex-col gap-5">
        <FormAlert message={alert} />
        <TextField label={t('auth.fullName')} autoComplete="name" maxLength={120} required
          value={form.fullName} onChange={update('fullName')} error={errors.fullName} />
        <TextField label={t('auth.email')} type="email" dir="ltr" autoComplete="email" maxLength={320} required
          value={form.email} onChange={update('email')} error={errors.email} />
        <TextField label={t('auth.password')} type="password" autoComplete="new-password" required
          minLength={PASSWORD_MIN_LENGTH} maxLength={PASSWORD_MAX_LENGTH}
          hint={t('auth.passwordHint', { count: PASSWORD_MIN_LENGTH })}
          value={form.password} onChange={update('password')} error={errors.password} />
        <LegalNotice action={t('auth.creatingAccount')} />
        <Button type="submit" size="lg" block loading={busy}>{t('auth.signupButton')}</Button>
      </form>
    </AuthLayout>
  )
}
