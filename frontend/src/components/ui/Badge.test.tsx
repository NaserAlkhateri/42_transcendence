// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
afterEach(cleanup)
import { Badge } from './Badge'
it('renders status as text as well as color', () => {
 render(<Badge variant="success">Approved</Badge>)
 expect(screen.getByText('Approved')).toHaveClass('text-success-700')
})
it('adds an optional decorative status dot in the badge colour', () => {
 const { container, rerender } = render(<Badge variant="warning" dot>Pending</Badge>)
 const dot = container.querySelector('[aria-hidden="true"]')
 expect(dot).toHaveClass('rounded-full', 'bg-current')
 expect(screen.getByText('Pending')).toHaveClass('text-warning-700')
 rerender(<Badge variant="warning">Pending</Badge>)
 expect(container.querySelector('[aria-hidden="true"]')).toBeNull()
})
