// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
afterEach(cleanup)
import { VinPlate } from './VinPlate'
import { setCurrentLanguage, applyDocumentLanguage } from '../../i18n/core'
it('prints the VIN alone, left to right and not translated, with decorative rivets', () => {
 const { container } = render(<VinPlate vin="JTMHX01J5M4012345" />)
 const plate = container.firstElementChild as HTMLElement
 expect(plate).toHaveAttribute('dir', 'ltr')
 expect(plate).toHaveAttribute('translate', 'no')
 expect(plate).toHaveTextContent(/^JTMHX01J5M4012345$/)
 expect(screen.getByText('JTMHX01J5M4012345')).toHaveClass('tracking-[0.12em]')
 expect(plate.querySelectorAll('[aria-hidden="true"]')).toHaveLength(2)
 expect(plate).toHaveClass('font-mono', 'uppercase', 'rounded-plate', 'bg-sand-50')
})
it('stays left to right inside an Arabic page and takes a size', () => {
 setCurrentLanguage('ar'); applyDocumentLanguage('ar')
 const { container } = render(<VinPlate vin="JN8AY2NY4K9012345" size="lg" />)
 expect(container.firstElementChild).toHaveAttribute('dir', 'ltr')
 expect(container.firstElementChild).toHaveClass('text-base')
})
