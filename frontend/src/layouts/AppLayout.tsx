import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

import { useAuth, type User } from '../auth/auth-context'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { LiveNotifications } from '../components/LiveNotifications'
import { Alert, Avatar, Icon, IconButton, buttonClass } from '../components/ui'
import { cx } from '../components/ui/cx'
import { errorMessage } from '../lib/api'
import { ROLE_LABELS, isNavItemActive, navGroupsFor, type NavGroup } from '../lib/roles'
import { useLanguage, useT } from '../i18n/context'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'

/** Tailwind's md breakpoint: from here the sidebar is always shown and the drawer has no reason to stay open. */
const DESKTOP = '(min-width: 48rem)'

/**
 * App shell. Signed-in users get the dark sidebar (a drawer below 768px) next to a white top bar; guests get a white
 * header. Both keep the skip link, one <main id="main">, a per-route error boundary and the footer with the Legal
 * links. The "Main" navigation landmark holds every nav link, the menu button and the Log out / Log in / Sign up
 * controls (e2e/support/fixtures.ts mainNav relies on it).
 */
export function AppLayout() {
  const { user } = useAuth()
  // Re-render the shell (nav labels, footer) when the language changes.
  useLanguage()
  return user ? <SignedInShell user={user} /> : <GuestShell sessionKnown={user === null} />
}

function SignedInShell({ user }: { user: User }) {
  const t = useT()
  const { logout } = useAuth()
  const { pathname } = useLocation()
  const drawerId = useId()
  const [logoutError, setLogoutError] = useState<string>()
  // The drawer is open on the page it was opened on: navigating anywhere (a link in it, Back) closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  if (openOn !== null && openOn !== pathname) setOpenOn(null)
  const open = openOn !== null
  const close = useCallback(() => setOpenOn(null), [])

  const toggleRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)

  // Focus moves into the drawer when it opens and back to the menu button when it closes.
  useEffect(() => {
    if (open) closeRef.current?.focus()
    else if (wasOpen.current) toggleRef.current?.focus()
    wasOpen.current = open
  }, [open])

  // While open: Escape closes it, the page behind does not scroll, and widening to the desktop layout closes it.
  useEffect(() => {
    if (!open) return
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); close() }
    }
    document.addEventListener('keydown', onKeyDown)
    const { body } = document
    const overflow = body.style.overflow
    body.style.overflow = 'hidden'
    const desktop = typeof window.matchMedia === 'function' ? window.matchMedia(DESKTOP) : undefined
    const onResize = () => { if (desktop?.matches) close() }
    desktop?.addEventListener('change', onResize)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      body.style.overflow = overflow
      desktop?.removeEventListener('change', onResize)
    }
  }, [open, close])

  async function onLogout() {
    try {
      await logout()
      setLogoutError(undefined)
    } catch (error) {
      setLogoutError(errorMessage(error))
    }
  }

  /** Keep Tab inside the open drawer (the page behind is inert, but Tab could still leave for the browser chrome). */
  function trapFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (!open || event.key !== 'Tab') return
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'))
    const first = items[0]
    const last = items[items.length - 1]
    if (!first || !last) return
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }

  const groups = navGroupsFor(user)

  return (
    <div className="min-h-dvh bg-ink-50 text-ink-900">
      <SkipLink inert={open} />
      <nav aria-label={t('layout.mainNav')} className="sticky top-0 z-30 print:hidden">
        <div
          id={drawerId}
          onKeyDown={trapFocus}
          className={cx(
            // Focus rings in sand on the dark sidebar: brand-600 would not reach 3:1 against gulf-900.
            'fixed inset-y-0 start-0 z-20 flex w-64 flex-col bg-gulf-900 text-gulf-100 [&_:focus-visible]:outline-sand-300',
            'max-md:w-[min(18rem,calc(100vw-3rem))] max-md:shadow-overlay max-md:duration-200 max-md:ease-out',
            // Opening shows it at once (so focus can move in) and slides it in; closing keeps it visible until the
            // slide-out ends, then hides it from the keyboard and screen readers.
            open
              ? 'max-md:visible max-md:translate-x-0 max-md:transition-[translate]'
              : 'max-md:invisible max-md:-translate-x-full max-md:transition-[translate,visibility] max-md:rtl:translate-x-full',
          )}
        >
          <div className="flex h-14 shrink-0 items-center justify-between gap-2 px-4 md:h-16 md:px-5">
            <Logo tone="dark" />
            {open ? (
              <button ref={closeRef} type="button" aria-label={t('layout.closeMenu')} title={t('layout.closeMenu')} aria-expanded={true}
                aria-controls={drawerId} onClick={close}
                className="-me-1 flex size-10 items-center justify-center rounded-control text-gulf-100 transition-colors hover:bg-gulf-800 hover:text-white active:bg-gulf-700 md:hidden">
                <Icon name="close" size={20} />
              </button>
            ) : null}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6 pt-3">
            {groups.map((group) => <NavSection key={group.id} group={group} pathname={pathname} />)}
          </div>
          <div className="shrink-0 border-t border-gulf-800 p-3">
            <div className="flex items-center gap-3 px-2 py-2">
              <Avatar name={user.full_name} />
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-sm font-semibold text-white">
                  <span className="sr-only">{t('layout.signedInAs')} </span>{user.full_name}
                </p>
                <p className="mt-0.5 truncate text-xs text-gulf-300">{ROLE_LABELS[user.effective_role]}</p>
              </div>
            </div>
            <button type="button" onClick={() => void onLogout()}
              className="mt-1 flex h-10 w-full items-center gap-3 rounded-control px-3 text-sm text-gulf-100 transition-colors hover:bg-gulf-800 hover:text-white active:bg-gulf-700">
              <Icon name="logout" size={18} className="text-gulf-300" />
              {t('layout.logout')}
            </button>
          </div>
        </div>
        <div aria-hidden="true" onClick={close}
          className={cx('fixed inset-0 z-10 bg-gulf-950/60 transition-opacity duration-200 md:hidden', open ? 'opacity-100' : 'pointer-events-none opacity-0')} />
        <div inert={open} className="flex h-14 items-center gap-1 border-b border-ink-200 bg-white px-2 sm:px-4 md:ms-64 md:h-16 md:px-6 lg:px-8">
          <IconButton ref={toggleRef} icon="menu" label={t('layout.openMenu')} aria-expanded={open} aria-controls={drawerId}
            onClick={() => setOpenOn(pathname)} className="md:hidden" />
          <Logo className="ms-1 md:hidden" />
          <div className="ms-auto flex items-center gap-1">
            {/* Once, and not before a temporary password is changed (the inbox needs a full session). */}
            {!user.must_change_password ? <LiveNotifications key={user.id} /> : null}
            <LanguageSwitcher />
          </div>
        </div>
      </nav>
      <div inert={open} className="flex min-h-[calc(100dvh-3.5rem)] flex-col md:min-h-[calc(100dvh-4rem)] md:ps-64 print:ps-0">
        <SessionNotice />
        {logoutError ? (
          <div className="px-4 pt-4 sm:px-6 lg:px-8">
            <Alert variant="danger" title={t('layout.logoutFailed')} onDismiss={() => setLogoutError(undefined)} className="mx-auto w-full max-w-6xl">{logoutError}</Alert>
          </div>
        ) : null}
        <PageMain pathname={pathname} />
        <Footer />
      </div>
    </div>
  )
}

function NavSection({ group, pathname }: { group: NavGroup; pathname: string }) {
  const labelId = useId()
  return (
    <div className="mt-6 first:mt-0">
      <p id={labelId} className="mb-1.5 px-3 text-xs font-semibold text-gulf-300">{group.label}</p>
      <ul aria-labelledby={labelId} className="flex flex-col gap-0.5">
        {group.items.map((item) => {
          const active = isNavItemActive(item, pathname)
          return (
            <li key={item.to}>
              <Link to={item.to} aria-current={active ? 'page' : undefined}
                className={cx(
                  'relative flex h-10 items-center gap-3 rounded-control px-3 text-sm transition-colors',
                  active ? 'bg-brand-600 font-semibold text-white' : 'text-gulf-100 hover:bg-gulf-800 hover:text-white',
                )}>
                {/* The sand bar on the inline-start edge of the sidebar marks the current page. */}
                {active ? <span aria-hidden="true" className="absolute inset-y-2 -start-3 w-[3px] rounded-e-full bg-sand-300" /> : null}
                <Icon name={item.icon} size={18} className={active ? 'shrink-0 text-white' : 'shrink-0 text-gulf-300'} />
                <span className="truncate">{item.label}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function GuestShell({ sessionKnown }: { sessionKnown: boolean }) {
  const t = useT()
  const { pathname } = useLocation()
  const menuId = useId()
  const [openOn, setOpenOn] = useState<string | null>(null)
  if (openOn !== null && openOn !== pathname) setOpenOn(null)
  const open = openOn !== null
  const navRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)

  // The phone menu closes on Escape (focus back on the menu button) and on a press outside the header.
  useEffect(() => {
    if (!open) return
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') { setOpenOn(null); toggleRef.current?.focus() }
    }
    function onPointerDown(event: PointerEvent) {
      if (!navRef.current?.contains(event.target as Node)) setOpenOn(null)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open])

  const login = (block: boolean) => (
    <NavLink to="/login" className={cx(buttonClass({ variant: block ? 'secondary' : 'ghost', block }), 'aria-[current=page]:bg-ink-100')}>
      {t('layout.login')}
    </NavLink>
  )
  const signup = (block: boolean) => (
    <NavLink to="/signup" className={buttonClass({ block })}>{t('layout.signup')}</NavLink>
  )

  const bar = 'relative mx-auto flex h-16 w-full max-w-6xl items-center gap-2 px-4 sm:px-6 lg:px-8'

  return (
    <div className="flex min-h-dvh flex-col bg-ink-50 text-ink-900">
      <SkipLink />
      <header className="sticky top-0 z-30 border-b border-ink-200 bg-white print:hidden">
        {sessionKnown ? (
          <nav ref={navRef} aria-label={t('layout.mainNav')} className={bar}>
            <Logo />
            <div className="ms-auto flex items-center gap-1 sm:gap-2">
              <div className="hidden items-center gap-2 md:flex">{login(false)}{signup(false)}</div>
              <LanguageSwitcher />
              <IconButton ref={toggleRef} icon={open ? 'close' : 'menu'} label={open ? t('layout.closeMenu') : t('layout.openMenu')}
                aria-expanded={open} aria-controls={open ? menuId : undefined} className="md:hidden"
                onClick={() => setOpenOn(open ? null : pathname)} />
            </div>
            {open ? (
              <div id={menuId} className="absolute inset-x-0 top-full border-b border-ink-200 bg-white px-4 pb-4 pt-3 shadow-overlay md:hidden">
                <div className="flex flex-col gap-2">{login(true)}{signup(true)}</div>
              </div>
            ) : null}
          </nav>
        ) : (
          // Waiting for the session probe: no navigation yet, so no "Main" landmark that would vanish a moment later
          // when a signed-in user's sidebar replaces it.
          <div className={bar}>
            <Logo />
            <div className="ms-auto flex items-center"><LanguageSwitcher /></div>
          </div>
        )}
      </header>
      <SessionNotice />
      <PageMain pathname={pathname} />
      <Footer />
    </div>
  )
}

/** The page itself. Per-route boundary: a rendering bug on one page keeps the navigation and footer usable, and
 *  navigating to another page (a new key) clears it. */
function PageMain({ pathname }: { pathname: string }) {
  return (
    <main id="main" tabIndex={-1} className="flex-1 px-4 py-8 outline-none sm:px-6 lg:px-8 lg:py-10">
      <ErrorBoundary key={pathname}>
        <Outlet />
      </ErrorBoundary>
    </main>
  )
}

function SkipLink({ inert }: { inert?: boolean }) {
  const t = useT()
  return (
    <a href="#main" inert={inert}
      className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:rounded-control focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-brand-800 focus:shadow-overlay">
      {t('layout.skip')}
    </a>
  )
}

/** The wordmark: a brand tile with the car and the name. Its accessible name is the app name alone. */
function Logo({ tone = 'light', className }: { tone?: 'light' | 'dark'; className?: string }) {
  const t = useT()
  return (
    <Link to="/" className={cx('flex shrink-0 items-center gap-2.5 rounded-control text-lg font-bold tracking-tight', tone === 'dark' ? 'text-white' : 'text-ink-900', className)}>
      <span aria-hidden="true" className={cx('flex size-8 items-center justify-center rounded-control bg-brand-600 text-white', tone === 'dark' && 'ring-1 ring-inset ring-brand-400/40')}>
        <Icon name="car" size={18} />
      </span>
      {t('app.name')}
    </Link>
  )
}

function SessionNotice() {
  const { sessionExpired, dismissSessionExpired } = useAuth()
  const t = useT()
  if (!sessionExpired) return null
  return (
    <div className="px-4 pt-4 sm:px-6 lg:px-8">
      <Alert variant="warning" onDismiss={dismissSessionExpired} className="mx-auto w-full max-w-6xl">{t('layout.sessionEnded')}</Alert>
    </div>
  )
}

function Footer() {
  const t = useT()
  const link = 'rounded-control hover:text-ink-900 hover:underline'
  return (
    <footer className="border-t border-ink-200 print:hidden">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-ink-600 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <p>{t('layout.footerNote', { year: String(new Date().getFullYear()) })}</p>
        <nav aria-label={t('layout.legalNav')} className="flex flex-wrap gap-x-5 gap-y-2">
          <Link to="/design-system" className={link}>{t('layout.designSystem')}</Link>
          <Link to="/privacy" className={link}>{t('layout.privacy')}</Link>
          <Link to="/terms" className={link}>{t('layout.terms')}</Link>
        </nav>
      </div>
    </footer>
  )
}
