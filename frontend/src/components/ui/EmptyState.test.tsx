// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
afterEach(cleanup)
import { EmptyState } from './EmptyState'
it('renders an empty-state explanation and optional action', () => {
 render(<EmptyState title="No records" description="Try another search" action={<button>Reset</button>} />)
 expect(screen.getByRole('heading', {name:'No records', level: 3})).toBeInTheDocument()
 expect(screen.getByText('Try another search')).toBeInTheDocument()
 expect(screen.getByRole('button', {name:'Reset'})).toBeInTheDocument()
})
it('takes the heading level of its context, or none inside an already labelled table', () => {
 const {rerender} = render(<EmptyState title="No service history yet" headingLevel={2} />)
 expect(screen.getByRole('heading', {name:'No service history yet', level: 2})).toBeInTheDocument()
 rerender(<EmptyState title="No staff yet" headingLevel={4} />)
 expect(screen.getByRole('heading', {name:'No staff yet', level: 4})).toBeInTheDocument()
 rerender(<EmptyState title="No results" headingLevel="none" />)
 expect(screen.queryByRole('heading')).toBeNull()
 expect(screen.getByText('No results').tagName).toBe('P')
})
