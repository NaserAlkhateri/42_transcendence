import { useEffect, useId, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { LiveNotifications } from '../components/LiveNotifications'
import { Alert, Button, Icon, IconButton, buttonClass } from '../components/ui'
import { errorMessage } from '../lib/api'
import { navItemsFor } from '../lib/roles'
import { useLanguage, useT } from '../i18n/context'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-control px-3 py-2 text-sm ${isActive ? 'bg-brand-50 font-semibold text-brand-800' : 'text-ink-700 hover:bg-ink-100'}`

/** App shell: skip link, header with role-based nav (collapses on small screens), main outlet, footer. */
export function AppLayout() {
  const t = useT()
  const { pathname } = useLocation()
  return (
    <div className="flex min-h-screen flex-col bg-ink-50 text-ink-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-control focus:bg-white focus:px-3 focus:py-2 focus:shadow"
      >
        {t('layout.skip')}
      </a>
      <Header />
      <SessionNotice />
      <main id="main" tabIndex={-1} className="flex-1 px-4 py-10 outline-none">
        {/* Per-route boundary: a rendering bug on one page keeps the header, navigation and footer usable, and
            navigating to another page (a new key) clears it. */}
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
      <Footer />
    </div>
  )
}

function Header() {
  const { user, logout } = useAuth()
  const t = useT()
  // Re-read the nav labels when the language changes.
  useLanguage()
  const location = useLocation()
  const menuId = useId()
  const [open, setOpen] = useState(false)
  const [logoutError, setLogoutError] = useState<string>()

  async function onLogout() {
    try {
      await logout()
      setLogoutError(undefined)
    } catch (error) {
      setLogoutError(errorMessage(error))
    }
  }

  // Close the mobile menu whenever the route changes.
  useEffect(() => setOpen(false), [location.pathname])

  const items = navItemsFor(user)

  const links = user ? (
    <>
      {items.map((item) => (
        // `end`: /workshop/records must not look active on /workshop/records/new.
        <NavLink key={item.to} to={item.to} end className={navLinkClass}>
          {item.label}
        </NavLink>
      ))}
      <Button variant="ghost" icon="logout" onClick={() => void onLogout()}>
        {t('layout.logout')}
      </Button>
    </>
  ) : user === null ? (
    <>
      <NavLink to="/login" className={navLinkClass}>
        {t('layout.login')}
      </NavLink>
      <Link to="/signup" className={buttonClass({size: 'sm'})}>
        {t('layout.signup')}
      </Link>
    </>
  ) : null

  return (
    <header className="border-b border-ink-200 bg-white">
      <nav aria-label={t('layout.mainNav')} className="mx-auto max-w-5xl px-4">
        <div className="flex items-center justify-between gap-4 py-3">
          <Link to="/" className="text-lg font-bold text-brand-800">
            <Icon name="car" className="inline me-2" />{t('app.name')}
          </Link>
          {user && !user.must_change_password ? <LiveNotifications key={user.id} /> : null}
          <div className="hidden flex-wrap items-center justify-end gap-1 md:flex">{links}<LanguageSwitcher /></div>
          <div className="flex items-center gap-1 md:hidden">
            <LanguageSwitcher />
            {user !== undefined ? (
              <IconButton icon={open ? 'close' : 'menu'} label={open ? t('layout.closeMenu') : t('layout.openMenu')} aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen(value => !value)} />
            ) : null}
          </div>
        </div>
        {open ? (
          <div id={menuId} className="flex flex-col gap-1 border-t border-ink-100 py-3 md:hidden">
            {links}
          </div>
        ) : null}
      </nav>
      {logoutError ? (
        <div className="mx-auto max-w-5xl px-4 pb-3">
          <Alert variant="danger" title={t('layout.logoutFailed')} onDismiss={() => setLogoutError(undefined)}>{logoutError}</Alert>
        </div>
      ) : null}
    </header>
  )
}

function SessionNotice() {
  const { sessionExpired, dismissSessionExpired } = useAuth()
  const t = useT()
  if (!sessionExpired) return null
  return (
    <Alert variant="warning" onDismiss={dismissSessionExpired} className="mx-auto w-full max-w-5xl">{t('layout.sessionEnded')}</Alert>
  )
}

function Footer() {
  const t = useT()
  return (
    <footer className="border-t border-ink-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-6 text-sm text-ink-600 sm:flex-row sm:items-center sm:justify-between">
        <p>{t('layout.footerNote', { year: String(new Date().getFullYear()) })}</p>
        <nav aria-label={t('layout.legalNav')} className="flex flex-wrap gap-4"><Link to="/design-system" className="hover:underline">{t('layout.designSystem')}</Link>
          <Link to="/privacy" className="hover:underline">
            {t('layout.privacy')}
          </Link>
          <Link to="/terms" className="hover:underline">
            {t('layout.terms')}
          </Link>
        </nav>
      </div>
    </footer>
  )
}
