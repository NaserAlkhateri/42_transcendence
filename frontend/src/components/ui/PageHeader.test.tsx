// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
afterEach(cleanup)
import { Badge } from './Badge'
import { PageHeader } from './PageHeader'
it('renders the single h1 with its description, meta row and actions', () => {
 render(<PageHeader title="Users" description="Everyone with an account." meta={<Badge>12 accounts</Badge>} actions={<button>Create user</button>} />)
 const headings = screen.getAllByRole('heading')
 expect(headings).toHaveLength(1)
 expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
 expect(screen.getByText('Everyone with an account.')).toHaveClass('text-ink-600')
 expect(screen.getByText('12 accounts')).toBeInTheDocument()
 expect(screen.getByRole('button', { name: 'Create user' })).toBeInTheDocument()
})
it('leaves out the optional parts and is not a banner landmark', () => {
 const { container } = render(<PageHeader title="Profile" />)
 expect(screen.getByRole('heading', { level: 1, name: 'Profile' })).toBeInTheDocument()
 expect(container.querySelectorAll('p')).toHaveLength(0)
 expect(screen.queryByRole('banner')).toBeNull()
 expect(screen.queryByRole('button')).toBeNull()
})
