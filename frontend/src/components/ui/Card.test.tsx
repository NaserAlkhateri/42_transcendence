// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
afterEach(cleanup)
import { Card } from './Card'
it('labels repeated and Arabic titles with unique ids', () => {
 render(<><Card title="Details">One</Card><Card title="Details">Two</Card><Card title="تفاصيل">Three</Card></>)
 const cards = screen.getAllByRole('region')
 const ids = cards.map(c => c.getAttribute('aria-labelledby'))
 expect(new Set(ids).size).toBe(3)
 for (const id of ids) expect(document.getElementById(id!)).not.toBeNull()
 expect(screen.getByRole('region', {name: 'تفاصيل'})).toHaveTextContent('Three')
})
it('is flat, and shows an optional description under the title with actions at the end', () => {
 render(<Card title="Members" description="People who can add records." actions={<button>Add member</button>}>Body</Card>)
 const card = screen.getByRole('region', {name: 'Members'})
 expect(card).toHaveClass('border-ink-200')
 expect(card).not.toHaveClass('shadow-card')
 expect(screen.getByText('People who can add records.')).toHaveClass('text-ink-600')
 expect(screen.getByRole('button', {name: 'Add member'})).toBeInTheDocument()
})
