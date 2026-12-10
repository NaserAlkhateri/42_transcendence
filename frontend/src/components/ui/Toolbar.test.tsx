// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
afterEach(cleanup)
import { Toolbar } from './Toolbar'
import { TextField } from './TextField'
it('is a filter form: fields in a responsive grid, actions at the end, submit passed through', () => {
 const submit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault())
 render(<Toolbar aria-label="Filters" onSubmit={submit} actions={<button type="submit">Apply filters</button>}>
  <TextField label="VIN" />
 </Toolbar>)
 const form = screen.getByRole('form', { name: 'Filters' })
 expect(screen.getByLabelText('VIN').closest('.grid')).toHaveClass('@lg:grid-cols-2', '@4xl:grid-cols-4')
 fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
 expect(submit).toHaveBeenCalledOnce()
 expect(form).toHaveClass('rounded-card', 'border-ink-200', 'bg-white')
})
it('can be a plain container for fields that act on their own', () => {
 const { container } = render(<Toolbar as="div"><TextField label="Name" /></Toolbar>)
 expect(container.querySelector('form')).toBeNull()
 expect(screen.getByLabelText('Name')).toBeInTheDocument()
})
