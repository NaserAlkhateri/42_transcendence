// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
afterEach(cleanup)
import { OdometerReadout } from './OdometerReadout'
import { setCurrentLanguage } from '../../i18n/core'
it('reads the same "88,300 km" as formatOdometer and draws digits and unit apart', () => {
 const { container } = render(<OdometerReadout km={88300} />)
 const readout = container.firstElementChild as HTMLElement
 expect(readout).toHaveAttribute('dir', 'ltr')
 expect(readout).toHaveClass('bg-gulf-900', 'text-sand-100', 'tabular-nums')
 expect(screen.getByText('88,300 km')).toHaveClass('sr-only')
 const drawn = readout.querySelectorAll('[aria-hidden="true"]')
 expect([...drawn].map(node => node.textContent)).toEqual(['88,300', 'km'])
})
it('shows a label above the readout and the Arabic unit with Western digits', () => {
 setCurrentLanguage('ar')
 render(<OdometerReadout km={1200} label="آخر قراءة" />)
 expect(screen.getByText('آخر قراءة')).toBeInTheDocument()
 expect(screen.getByText('1,200 كم')).toHaveClass('sr-only')
 expect(screen.getByText('كم')).toBeInTheDocument()
 setCurrentLanguage('en')
})
