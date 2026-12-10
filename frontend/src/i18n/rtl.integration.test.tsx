// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from '../App'
import { LANGUAGE_STORAGE_KEY } from './core'

const consumer = {
  id: 'u1', email: 'mariam@sijil.demo', full_name: 'Mariam Al Hashimi', role: 'consumer', effective_role: 'consumer',
  must_change_password: false, created_at: '2026-04-01T08:00:00Z', memberships: [],
}

function stub(user: unknown) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost')
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
    if (url.pathname === '/api/v1/auth/session') return json({ user })
    if (url.pathname === '/api/v1/notifications') return json({ items: [], total: 0, unread_count: 0 })
    return json({})
  }))
  // The live socket is not part of this test.
  vi.stubGlobal('WebSocket', class { close() {} addEventListener() {} removeEventListener() {} })
}

function open(path: string, user: unknown = null) {
  stub(user)
  window.history.replaceState(null, '', path)
  return render(<App />)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

describe('language switcher', () => {
  it('starts in English, left to right', async () => {
    open('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Trusted vehicle service history' })).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('lang', 'en')
    expect(document.documentElement).toHaveAttribute('dir', 'ltr')
  })

  it('flips the whole app to Arabic, right to left, and back, and remembers the choice', async () => {
    open('/', consumer)
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(await within(nav).findAllByRole('link', { name: 'Profile' })).not.toHaveLength(0)

    const toArabic = within(nav).getAllByRole('button', { name: 'العربية' })[0]
    expect(toArabic).toHaveAttribute('lang', 'ar')
    fireEvent.click(toArabic)

    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    expect(document.documentElement).toHaveAttribute('lang', 'ar')
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('ar')
    const arabicNav = screen.getByRole('navigation', { name: 'القائمة الرئيسية' })
    expect(within(arabicNav).getAllByRole('link', { name: 'الملف الشخصي' })).not.toHaveLength(0)
    expect(within(arabicNav).getAllByRole('link', { name: 'قائمة المتابعة' })).not.toHaveLength(0)
    expect(within(arabicNav).getByRole('button', { name: 'تسجيل الخروج' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'سجل صيانة موثوق للمركبات' })).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toHaveTextContent('ليست سجلًا رسميًا')
    expect(document.title).toBe('سجل')

    fireEvent.click(within(arabicNav).getAllByRole('button', { name: 'English' })[0])
    expect(document.documentElement).toHaveAttribute('dir', 'ltr')
    expect(screen.getByRole('heading', { level: 1, name: 'Trusted vehicle service history' })).toBeInTheDocument()
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en')
  })

  it('is offered to signed-out visitors and opens Arabic from a saved choice', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'ar')
    open('/login')
    expect(await screen.findByRole('heading', { level: 1, name: 'تسجيل الدخول' })).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    expect(screen.getAllByRole('button', { name: 'English' }).length).toBeGreaterThan(0)
    expect(screen.getByLabelText(/البريد الإلكتروني/)).toHaveAttribute('dir', 'ltr')
    expect(document.title).toBe('تسجيل الدخول · سجل')
  })

  it('opens Arabic from ?lang=ar and translates validation messages', async () => {
    open('/login?lang=ar')
    const submit = await screen.findByRole('button', { name: 'تسجيل الدخول' })
    fireEvent.click(submit)
    expect(await screen.findByText('البريد الإلكتروني مطلوب.')).toBeInTheDocument()
    expect(screen.getByText('كلمة المرور مطلوبة.')).toBeInTheDocument()
  })

  it('legal pages follow the app-wide language', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'ar')
    open('/privacy')
    const heading = await screen.findByRole('heading', { level: 1, name: 'سياسة الخصوصية' })
    expect(heading.closest('article')).toHaveAttribute('dir', 'rtl')
    // The header switcher changes the legal text too.
    fireEvent.click(screen.getAllByRole('button', { name: 'English' })[0])
    expect(await screen.findByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('dir', 'ltr')
  })
})
