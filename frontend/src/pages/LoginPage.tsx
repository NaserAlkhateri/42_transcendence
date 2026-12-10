import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { FormAlert, TextField, Button, Icon, OdometerReadout, PageHeader, VinPlate, useFocusFirstInvalid } from '../components/ui'
import { errorMessage, serverFieldErrors } from '../lib/api'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { safeRedirect } from '../lib/redirect'
import { validateLogin, type FieldErrors } from '../lib/validation'
import { useT } from '../i18n/context'
import { DuneContours, SAMPLE_KM, SAMPLE_VIN, TrustPoints } from './HomePage'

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
    <AuthLayout
      footer={<>{t('auth.newHere')} <Link className={AUTH_LINK} to="/signup">{t('auth.createLink')}</Link></>}
    >
      <PageHeader title={t('auth.loginTitle')} description={t('auth.loginIntro')} />
      <form ref={formRef} noValidate onSubmit={onSubmit} className="mt-8 flex flex-col gap-5">
        <FormAlert message={alert} />
        <TextField label={t('auth.email')} type="email" dir="ltr" autoComplete="email" required
          value={form.email} onChange={update('email')} error={errors.email} />
        <TextField label={t('auth.password')} type="password" autoComplete="current-password" required
          value={form.password} onChange={update('password')} error={errors.password} />
        <Button type="submit" size="lg" block loading={busy} className="mt-1">{t('auth.loginButton')}</Button>
      </form>
    </AuthLayout>
  )
}

/** The "other page" link under an auth form (Create an account / Log in). Underlined: colour alone is not enough.
 *  It is the page's second call to action, so it gets a 40px touch target (its line holds only this sentence). */
export const AUTH_LINK = 'inline-flex min-h-10 items-center font-semibold text-brand-800 underline decoration-brand-300 underline-offset-2 hover:decoration-brand-800'

/**
 * Log in and sign up share this frame. From lg it is split: the gulf brand panel (wordmark, the promise, three trust
 * points, the plate and the odometer) at the inline start, the form at the end. Below lg only the form card shows,
 * with the logo tile above the heading. The form comes first in the DOM, so screen readers and Tab reach the h1 and
 * the fields first; the panel holds no controls. Both columns are anchored to the top, not centred: a server error
 * appearing above the fields pushes them down instead of moving the heading the user is reading from.
 */
export function AuthLayout({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-card border border-ink-200 bg-white lg:grid-cols-2">
      <div className="flex flex-col px-5 py-8 sm:px-10 sm:py-12 lg:px-14">
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col">
          <span aria-hidden="true" className="mb-6 flex size-11 items-center justify-center rounded-control bg-brand-600 text-white lg:hidden">
            <Icon name="car" size={22} />
          </span>
          {children}
          <p className="mt-8 border-t border-ink-100 pt-6 text-sm text-ink-600">{footer}</p>
        </div>
      </div>
      <BrandPanel />
    </div>
  )
}

function BrandPanel() {
  const t = useT()
  return (
    <div className="relative isolate hidden flex-col gap-10 overflow-hidden bg-gulf-900 p-12 text-gulf-100 lg:order-first lg:flex">
      <DuneContours />
      <p className="flex items-center gap-2.5 text-lg font-bold text-white">
        <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-control bg-brand-600 text-white ring-1 ring-inset ring-brand-400/40">
          <Icon name="car" size={18} />
        </span>
        {t('app.name')}
      </p>
      <div>
        <p className="max-w-[24ch] text-pretty text-2xl font-bold text-white ltr:leading-snug ltr:tracking-tight rtl:leading-normal">{t('auth.panelTitle')}</p>
        <TrustPoints className="mt-8" />
      </div>
      {/* The two signature elements, as on a vehicle page: decoration here, so hidden from screen readers. A tray a
          shade lighter than the panel and as wide as its content, so the dark odometer capsule reads as an inset
          instrument; it sits at the foot of the panel. */}
      <div aria-hidden="true" className="mt-auto flex w-fit flex-wrap items-center gap-3 rounded-card bg-gulf-800/70 p-4 ring-1 ring-inset ring-gulf-700">
        <VinPlate vin={SAMPLE_VIN} />
        <OdometerReadout km={SAMPLE_KM} />
      </div>
    </div>
  )
}
