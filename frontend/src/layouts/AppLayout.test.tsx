// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthState, type User } from '../auth/auth-context'
import { navItemsFor } from '../lib/roles'
import { AppLayout } from './AppLayout'

afterEach(() => { cleanup(); document.body.style.overflow = '' })

const STAFF: User = {
  id: 'u1', email: 'arjun@sijil.demo', full_name: 'Arjun Nair', role: 'consumer', effective_role: 'entity_staff',
  must_change_password: false, created_at: '2026-04-01T08:00:00Z',
  memberships: [{ id: 'm1', organization_id: 'org-1', organization_name: 'Falcon Bay Auto Care', organization_status: 'approved',
    role: 'entity_staff', status: 'active' }],
}

function Page() {
  const { pathname } = useLocation()
  return <h1>Page {pathname}</h1>
}

function renderShell(user: User | null | undefined, path = '/', logout = vi.fn(async () => undefined)) {
  const state = { user, logout, sessionExpired: false, dismissSessionExpired: vi.fn() } as unknown as AuthState
  render(
    <AuthContext.Provider value={state}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="*" element={<Page />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
  return { logout, nav: () => screen.getByRole('navigation', { name: 'Main' }) }
}

describe('signed-in shell', () => {
  it('puts every nav link, the menu button, the inbox, the language switch and Log out in the "Main" navigation', () => {
    const { nav } = renderShell(STAFF, '/watchlist')
    const main = within(nav())
    for (const item of navItemsFor(STAFF)) expect(main.getByRole('link', { name: item.label })).toHaveAttribute('href', item.to)
    expect(main.getByRole('link', { name: 'Look up a vehicle' })).toHaveAttribute('href', '/')
    expect(main.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
    expect(main.getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
    expect(main.getByRole('button', { name: 'العربية' })).toHaveAttribute('lang', 'ar')
    expect(main.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false')
    // Group labels name their lists; the signed-in person is printed with their role.
    expect(main.getByRole('list', { name: 'Service records' })).toBeInTheDocument()
    expect(main.getByText('Arjun Nair')).toBeInTheDocument()
    expect(main.getByText('Entity staff')).toBeInTheDocument()
    // One main region the skip link points at, and the Legal links in the footer.
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1')
    const legal = within(screen.getByRole('navigation', { name: 'Legal' }))
    expect(legal.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy')
    expect(legal.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute('href', '/terms')
  })

  it('marks only the current page with aria-current, and keeps Dashboard lit on the organisation dashboard', () => {
    const { nav } = renderShell(STAFF, '/workshop/records/new')
    const main = within(nav())
    expect(main.getByRole('link', { name: 'Add record' })).toHaveAttribute('aria-current', 'page')
    expect(main.getByRole('link', { name: 'Search records' })).not.toHaveAttribute('aria-current')
    cleanup()
    renderShell(STAFF, '/organizations/org-1/dashboard')
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Organisation' })).not.toHaveAttribute('aria-current')
  })

  it('opens the drawer: focus moves in, the page behind is inert and does not scroll; Escape closes it', () => {
    const { nav } = renderShell(STAFF, '/profile')
    const toggle = within(nav()).getByRole('button', { name: 'Open menu' })
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const close = within(nav()).getByRole('button', { name: 'Close menu' })
    expect(close).toHaveAttribute('aria-expanded', 'true')
    expect(close).toHaveAttribute('aria-controls', toggle.getAttribute('aria-controls'))
    expect(close).toHaveFocus()
    expect(document.body.style.overflow).toBe('hidden')
    expect(screen.getByRole('main').closest('[inert]')).not.toBeNull()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(within(nav()).queryByRole('button', { name: 'Close menu' })).toBeNull()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
    expect(document.body.style.overflow).toBe('')
    expect(screen.getByRole('main').closest('[inert]')).toBeNull()
  })

  it('closes the drawer from its close button, the backdrop and any navigation', () => {
    const { nav } = renderShell(STAFF, '/profile')
    const toggle = within(nav()).getByRole('button', { name: 'Open menu' })
    fireEvent.click(toggle)
    fireEvent.click(within(nav()).getByRole('button', { name: 'Close menu' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(toggle)
    const backdrop = nav().querySelector<HTMLElement>('div[aria-hidden="true"].fixed.inset-0')
    expect(backdrop).not.toBeNull()
    fireEvent.click(backdrop!)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(toggle)
    fireEvent.click(within(nav()).getByRole('link', { name: 'Watchlist' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Page /watchlist' })).toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
  })

  it('keeps Tab inside the open drawer', () => {
    const { nav } = renderShell(STAFF, '/profile')
    fireEvent.click(within(nav()).getByRole('button', { name: 'Open menu' }))
    const logout = within(nav()).getByRole('button', { name: 'Log out' })
    logout.focus()
    fireEvent.keyDown(logout, { key: 'Tab' })
    const first = within(nav()).getAllByRole('link', { name: 'Sijil' })[0]
    expect(first).toHaveFocus()
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
    expect(logout).toHaveFocus()
  })

  it('limits a temporary-password account to Profile and leaves the inbox out', () => {
    renderShell({ ...STAFF, must_change_password: true }, '/profile')
    const main = within(screen.getByRole('navigation', { name: 'Main' }))
    const links = main.getAllByRole('link').filter((link) => link.textContent !== 'Sijil')
    expect(links.map((link) => link.textContent)).toEqual(['Profile'])
    expect(main.queryByRole('button', { name: /^Notifications/ })).toBeNull()
    expect(main.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
  })

  it('logs out, and says why when it fails', async () => {
    const logout = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    renderShell(STAFF, '/profile', logout)
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not log out')
    expect(logout).toHaveBeenCalledOnce()
  })
})

describe('guest shell', () => {
  it('offers Log in and Sign up in the "Main" navigation and a phone menu that names its state', () => {
    const { nav } = renderShell(null, '/')
    const main = within(nav())
    expect(main.getAllByRole('link', { name: 'Log in' })[0]).toHaveAttribute('href', '/login')
    expect(main.getAllByRole('link', { name: 'Sign up' })[0]).toHaveAttribute('href', '/signup')
    expect(main.getByRole('button', { name: 'العربية' })).toBeInTheDocument()
    expect(main.queryByRole('button', { name: 'Log out' })).toBeNull()

    const toggle = main.getByRole('button', { name: 'Open menu' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    const closeToggle = main.getByRole('button', { name: 'Close menu' })
    expect(closeToggle).toHaveAttribute('aria-expanded', 'true')
    const menu = document.getElementById(closeToggle.getAttribute('aria-controls')!)
    expect(within(menu!).getByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(within(menu!).getByRole('link', { name: 'Sign up' })).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(main.getByRole('button', { name: 'Open menu' })).toHaveFocus()
    expect(document.getElementById(closeToggle.getAttribute('aria-controls') ?? 'none')).toBeNull()
  })

  it('closes the phone menu on a press outside and on navigation', () => {
    const { nav } = renderShell(null, '/')
    fireEvent.click(within(nav()).getByRole('button', { name: 'Open menu' }))
    fireEvent.pointerDown(screen.getByRole('main'))
    expect(within(nav()).getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(within(nav()).getByRole('button', { name: 'Open menu' }))
    const menu = document.getElementById(within(nav()).getByRole('button', { name: 'Close menu' }).getAttribute('aria-controls')!)
    fireEvent.click(within(menu!).getByRole('link', { name: 'Sign up' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Page /signup' })).toBeInTheDocument()
    expect(within(nav()).getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows only the logo and the language switch while the session is still loading', () => {
    renderShell(undefined, '/')
    // No "Main" landmark yet: a signed-in user's sidebar replaces this header a moment later.
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull()
    const header = within(screen.getByRole('banner'))
    expect(header.getByRole('link', { name: 'Sijil' })).toHaveAttribute('href', '/')
    expect(header.getByRole('button', { name: 'العربية' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Log in' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Open menu' })).toBeNull()
  })
})
