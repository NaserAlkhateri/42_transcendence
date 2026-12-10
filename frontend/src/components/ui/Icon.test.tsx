// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
afterEach(cleanup)
import { DIRECTIONAL_ICONS, Icon, ICON_NAMES } from './Icon'
it('offers the icons the navigation and pages use', () => {
 for (const name of ['home', 'dashboard', 'records', 'upload', 'download', 'edit', 'building', 'key', 'flag', 'history', 'globe', 'calendar', 'star', 'inbox', 'idCard', 'chevronDown'] as const) {
  expect(ICON_NAMES).toContain(name)
 }
})
it('is decorative by default and named when labelled', () => {
 const { container, rerender } = render(<Icon name="flag" />)
 expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
 rerender(<Icon name="flag" label="Mileage flag" />)
 expect(screen.getByRole('img', { name: 'Mileage flag' })).toBeInTheDocument()
})
it('mirrors only icons that point along the reading direction', () => {
 const { container, rerender } = render(<Icon name="records" />)
 expect(DIRECTIONAL_ICONS.has('records')).toBe(true)
 expect(container.querySelector('svg')).toHaveClass('rtl:-scale-x-100')
 for (const name of ['history', 'clock', 'upload', 'globe'] as const) {
  rerender(<Icon name={name} />)
  expect(container.querySelector('svg')?.getAttribute('class') ?? '').not.toContain('rtl:')
 }
})
