// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
afterEach(cleanup)
import { Avatar } from './Avatar'
import { initialsOf } from './initials'
describe('initialsOf', () => {
 it('takes the first letters of the first and last words', () => {
  expect(initialsOf('Mariam Al Hashimi')).toBe('MH')
  expect(initialsOf('  arjun   nair ')).toBe('AN')
  expect(initialsOf('Khalid')).toBe('K')
  expect(initialsOf('')).toBe('?')
 })
 it('skips the Arabic article and keeps Arabic initials apart', () => {
  expect(initialsOf('خالد المنصوري')).toBe('خ\u200Cم')
  expect(initialsOf('مريم')).toBe('م')
 })
})
it('is decorative: hidden from assistive technology, the name is printed next to it', () => {
 const { container } = render(<Avatar name="Fatima Al Zaabi" size="lg" />)
 const avatar = container.firstElementChild as HTMLElement
 expect(avatar).toHaveAttribute('aria-hidden', 'true')
 expect(avatar).toHaveTextContent('FZ')
 expect(avatar).toHaveClass('rounded-full', 'bg-brand-100', 'text-brand-800', 'size-12')
})
