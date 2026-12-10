import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'

import { useAuth, type EffectiveRole } from '../auth/auth-context'
import { Alert, Icon, PageHeader, buttonClass } from '../components/ui'
import { hasRole } from '../lib/roles'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { safeRedirect } from '../lib/redirect'
import { useT } from '../i18n/context'

/** Signed-in users only. Remembers where the visitor was going so login can send them back. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return children
}

/** Guests only (login/signup): signed-in users go back where they were heading, or to their profile. */
export function RequireGuest({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const location = useLocation()
  if (user) return <Navigate to={safeRedirect((location.state as { from?: unknown } | null)?.from)} replace />
  return children
}

/** Route guard: the UI hides what a role can't use; the API still enforces every permission. */
export function RequireRole({ roles, children }: { roles: readonly EffectiveRole[]; children: ReactNode }) {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (user.must_change_password) return <Navigate to="/profile" replace />
  if (!hasRole(user, roles)) return <AccessDenied />
  return children
}

/** Shown in place of a page the account's role can't use. It names itself in the browser tab too, explains why in an
 *  alert and offers the way back home. */
function AccessDenied() {
  const t = useT()
  useDocumentTitle(t('guard.deniedTitle'))
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader title={t('guard.deniedTitle')} />
      <Alert variant="danger">{t('guard.deniedBody')}</Alert>
      <div>
        <Link to="/" className={buttonClass({ variant: 'secondary' })}>
          <Icon name="home" size={18} />
          {t('notFound.home')}
        </Link>
      </div>
    </section>
  )
}
