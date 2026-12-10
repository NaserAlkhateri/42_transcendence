// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Modal } from './Modal'
afterEach(cleanup)

const INSIDE = {clientX:120, clientY:120}
const OUTSIDE = {clientX:20, clientY:20}

function renderModal() {
 const close = vi.fn()
 render(<Modal open title="Confirm" onClose={close}><input aria-label="Reason" /></Modal>)
 const dialog = screen.getByRole('dialog')
 vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({left:100, right:500, top:100, bottom:400, x:100, y:100, width:400, height:300, toJSON:()=>({})})
 return {close, dialog}
}

it('ignores empty panel clicks but closes on a true backdrop click', () => {
 const {close, dialog} = renderModal()
 fireEvent.pointerDown(dialog, INSIDE)
 fireEvent.click(dialog, INSIDE)
 expect(close).not.toHaveBeenCalled()
 fireEvent.pointerDown(dialog, OUTSIDE)
 fireEvent.click(dialog, OUTSIDE)
 expect(close).toHaveBeenCalledOnce()
})
it('stays open when a drag that started inside the dialog ends on the backdrop', () => {
 const {close, dialog} = renderModal()
 // Selecting text in the field and releasing outside the panel: the click lands on the dialog with backdrop coordinates.
 fireEvent.pointerDown(screen.getByRole('textbox', {name:'Reason'}), INSIDE)
 fireEvent.click(dialog, OUTSIDE)
 expect(close).not.toHaveBeenCalled()
 // Same for a press on the panel's padding that ends outside.
 fireEvent.pointerDown(dialog, INSIDE)
 fireEvent.click(dialog, OUTSIDE)
 expect(close).not.toHaveBeenCalled()
 // A press that starts on the backdrop but is released inside the panel does not close it either.
 fireEvent.pointerDown(dialog, OUTSIDE)
 fireEvent.click(dialog, INSIDE)
 expect(close).not.toHaveBeenCalled()
 // A click without a press (keyboard activation, synthetic events) never closes through the backdrop path.
 fireEvent.click(dialog, OUTSIDE)
 expect(close).not.toHaveBeenCalled()
})
it('opens a labelled modal and closes through cancel or close button', () => {
 const close = vi.fn()
 const {rerender} = render(<Modal open title="Confirm" onClose={close}>Body</Modal>)
 const dialog = screen.getByRole('dialog', {name:'Confirm'})
 expect(dialog).toHaveAttribute('aria-modal','true')
 fireEvent(dialog, new Event('cancel', {bubbles:true, cancelable:true}))
 expect(close).toHaveBeenCalledOnce()
 fireEvent.click(screen.getByRole('button', {name:'Close dialog'}))
 expect(close).toHaveBeenCalledTimes(2)
 rerender(<Modal open={false} title="Confirm" onClose={close}>Body</Modal>)
 expect(screen.queryByRole('dialog')).toBeNull()
})
