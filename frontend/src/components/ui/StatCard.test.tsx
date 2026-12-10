// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
afterEach(cleanup)
import { StatCard } from './StatCard'
it('shows the label with the value as its next sibling, in tabular digits', () => {
 render(<StatCard label="Records" value="1,320" hint="In the last 30 days" />)
 const value = screen.getByText('Records').nextElementSibling
 expect(value).toHaveTextContent('1,320')
 expect(value).toHaveClass('tabular-nums')
 expect(screen.getByText('In the last 30 days')).toBeInTheDocument()
})
it('tints a decorative icon tile by tone and keeps it out of the accessibility tree', () => {
 const { container, rerender } = render(<StatCard label="Mileage flags" value={2} icon="flag" tone="warning" />)
 const tile = container.querySelector('span[aria-hidden="true"]')
 expect(tile).toHaveClass('bg-warning-50', 'text-warning-700')
 expect(screen.queryByRole('img')).toBeNull()
 rerender(<StatCard label="Records" value={9} />)
 expect(container.querySelector('svg')).toBeNull()
})
