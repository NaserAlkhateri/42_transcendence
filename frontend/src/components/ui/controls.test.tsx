// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { TextField } from './TextField'
import { Textarea } from './Textarea'
import { Select } from './Select'
import { Checkbox } from './Checkbox'
afterEach(cleanup)
it('keeps explicit ids associated with all control labels and hints', () => {
  render(<><TextField id="email" label="Email" hint="Work email" /><Textarea id="notes" label="Notes" hint="Optional" /><Select id="role" label="Role" options={[]} hint="Choose" /><Checkbox id="consent" label="Consent" description="Required" /></>)
  for (const [label, id] of [['Email', 'email'], ['Notes', 'notes'], ['Role', 'role'], ['Consent', 'consent']]) {
    const control = screen.getByLabelText(label)
    expect(control).toHaveAttribute('id', id)
    expect(document.getElementById(control.getAttribute('aria-describedby')!)).not.toBeNull()
  }
})
it('marks an invalid control and links its error', () => {
  render(<TextField id="email" label="Email" hint="Work email" error="Enter a valid email address." />)
  const input = screen.getByLabelText('Email')
  expect(input).toHaveAttribute('aria-invalid', 'true')
  expect(input).toHaveAccessibleDescription('Enter a valid email address.')
  expect(screen.queryByText('Work email')).toBeNull()
})
it('keeps the textarea character count visible next to a hint or an error', () => {
  const { rerender } = render(<Textarea id="notes" label="Notes" hint="Only your workshop sees notes." maxLength={500} value="A/C service" onChange={() => undefined} />)
  const notes = screen.getByLabelText('Notes')
  expect(screen.getByText('Only your workshop sees notes.')).toBeInTheDocument()
  expect(screen.getByText('11/500')).toBeInTheDocument()
  expect(notes).toHaveAccessibleDescription('Only your workshop sees notes. 11/500')

  rerender(<Textarea id="notes" label="Notes" hint="Only your workshop sees notes." error="Notes are too long." maxLength={500} value="A/C service" onChange={() => undefined} />)
  expect(screen.getByText('Notes are too long.')).toBeInTheDocument()
  expect(screen.getByText('11/500')).toBeInTheDocument()
  expect(notes).toHaveAttribute('aria-invalid', 'true')
  expect(notes).toHaveAccessibleDescription('Notes are too long. 11/500')

  rerender(<Textarea id="notes" label="Notes" maxLength={500} value="" onChange={() => undefined} />)
  expect(screen.getByText('0/500')).toBeInTheDocument()
  expect(notes).toHaveAttribute('aria-describedby', 'notes-count')
})
it('draws the select chevron at the inline end and keeps it out of the accessibility tree', () => {
  render(<Select id="emirate" label="Emirate" options={[{ value: 'Dubai', label: 'Dubai' }]} />)
  const select = screen.getByLabelText('Emirate')
  const chevron = select.parentElement?.querySelector('svg')
  expect(chevron).toHaveAttribute('aria-hidden', 'true')
  expect(chevron).toHaveClass('end-3', 'pointer-events-none')
  expect(select).toHaveClass('appearance-none', 'pe-9')
})
it('shows an error with an icon, so it never depends on colour alone', () => {
  render(<TextField id="vin" label="VIN" error="Enter a VIN." />)
  const error = screen.getByText('Enter a VIN.')
  expect(error.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  expect(screen.getByLabelText('VIN')).toHaveAccessibleDescription('Enter a VIN.')
})
