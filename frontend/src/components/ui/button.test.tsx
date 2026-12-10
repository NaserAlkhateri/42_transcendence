// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { IconButton } from './Button'
it('supports loading on icon-only buttons without leaking props', () => {
 render(<IconButton icon="plus" label="Add" loading />)
 const button = screen.getByRole('button', {name: 'Add'})
 expect(button).toBeDisabled()
 expect(button).toHaveAttribute('aria-busy', 'true')
 expect(screen.getByRole('status')).toHaveTextContent('Working')
 expect(button).not.toHaveAttribute('loading')
})
it('forwards a ref from IconButton to the button, so focus can return to it', () => {
 const ref = createRef<HTMLButtonElement>()
 render(<IconButton ref={ref} icon="menu" label="Open menu" />)
 expect(ref.current).toBe(screen.getByRole('button', {name: 'Open menu'}))
 expect(ref.current).toHaveAttribute('title', 'Open menu')
})
